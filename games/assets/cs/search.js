import { Trail, lengthFrom, route } from './rescue.js';

const refresh=7;
const areaColor='#ffbe68';
const cacheColor='#75e6ff';

// Use a walkable junction near the centre of a 16 m grid cell, not the
// actor's live position. Sample infrequently so moving patrols can slip away.
export function searchArea(map,pos) {
  const x=16*Math.floor(pos.x/16)+8, z=16*Math.floor(pos.z/16)+8;
  let score=Infinity, centre=null;
  for(const junction of map.nav.nodes) {
    const height=Math.abs(pos.y-junction.y);
    const d=Math.hypot(pos.x-junction.x,pos.z-junction.z);
    const cost=Math.hypot(x-junction.x,z-junction.z)+6*height+5*Math.max(0,d-14);
    if(cost<score) { score=cost; centre=junction; }
  }
  const distance=Math.hypot(centre.x-pos.x,centre.z-pos.z);
  // Keep the circle on the sampled district. Its centre may be behind
  // a wall or below an inaccessible roof. Direct the player to an open
  // junction instead, using only the snapshot taken during this scan.
  const {x:tx,y:ty,z:tz}=pos;
  const visible=n=>map.world.lineClear(n.x,n.y+1.62,n.z,tx,ty+1.22,tz);
  let approach=centre;
  if(!visible(centre)) {
    let best=Infinity;
    for(const n of map.nav.nodes) {
      const d=Math.hypot(pos.x-n.x,pos.z-n.z);
      if(d>32) continue;
      // Prefer the same level and leave room to look around on arrival.
      const cost=Math.hypot(centre.x-n.x,centre.z-n.z) + 4*Math.abs(pos.y-n.y)
        + 3*Math.max(0,4-d) + 2*Math.max(0,d-14);
      if(cost<best && visible(n)) { best=cost; approach=n; }
    }
  }
  return {centre,approach,visible,floor:ty,radius:Math.max(16,Math.ceil((distance+1)/8)*8)};
}

// When the closest junction is already behind the player, steer into
// the next open part of the lane. Keep the authored waypoints on ramps.
function easeCorner(world,p,path) {
  const [a,b]=path;
  if(!b || p.distanceTo(a)>5 || Math.abs(p.y-a.y)>.1 || Math.abs(a.y-b.y)>.1) return;
  const dx=b.x-a.x,dz=b.z-a.z, span=Math.hypot(dx,dz);
  if(span<1) return;
  const along=((p.x-a.x)*dx+(p.z-a.z)*dz)/span;
  if(along<0) return;
  for(const lead of [3,1.5,.6,0]) {
    const t=(along+lead)/span;
    if(t>=1 || t<.03) continue;
    const pt={x:a.x+t*dx,y:a.y,z:a.z+t*dz};
    if(world.walkableLink(p,pt,.36,1.8) && world.walkableLink(pt,b,.36,1.8)) {
      path[0]=pt;
      break;
    }
  }
}

export class ClassicSearch {
  constructor(game) {
    this.game=game;
    this.trail=new Trail();
    game.scene.add(this.trail.mesh);
    this.reset();
  }

  reset() {
    this.areas=[];
    this.focus=null;
    this.path=[];
    this.cacheRoute=false;
    this.trail.mesh.visible=false;
    this.lastCount=0;
    this.nextScan=0;
    this.replan=0;
  }

  toggleCache() {
    const g=this.game;
    if(g.mode!=='classic' || !g.manifest.target || g.manifest.found) return;
    this.cacheRoute=!this.cacheRoute;
    this.replan=0;
    this.update(0);
    g.ui.helpKey='';
  }

  update(dt) {
    const g=this.game,p=g.player.body.pos;
    if(!g.player.alive || g.endT>0) { this.trail.mesh.visible=false; return; }
    const count=g.enemies.aliveCount;
    if(this.cacheRoute && g.manifest.found) { this.cacheRoute=false; this.replan=0; }
    this.nextScan-=dt;
    if(this.lastCount!==count || (count<=2 && this.nextScan<=0)) {
      this.lastCount=count;
      this.nextScan=refresh;
      this.areas=[];
      if(count<=2) for(const e of g.enemies.list) if(e.alive) {
        const area=searchArea(g.map,e.body.pos);
        const same=this.areas.find(a=>a.centre===area.centre);
        if(same) {
          same.radius=Math.max(same.radius,area.radius);
          if(Math.abs(same.floor-area.floor)>1.6) same.floor=null;
        } else this.areas.push(area);
      }
      this.replan=0;
    }
    if(!this.cacheRoute && !this.areas.length) {
      this.focus=null; this.path.length=0; this.trail.mesh.visible=false;
      return;
    }
    this.replan-=dt;
    if(this.replan<=0 && g.player.body.onGround) {
      const options=this.cacheRoute ? [{centre:g.manifest.target}] : this.areas;
      let best=Infinity,focus=null,path=[];
      for(const {centre,approach=centre} of options) {
        const candidate=route(g.map,p,approach);
        const cost=(candidate.length ? lengthFrom(p,candidate) : 1000+p.distanceTo(approach))-(centre===this.focus?4:0);
        if(cost<best) { focus=centre; path=candidate; best=cost; }
      }
      easeCorner(g.world,p,path);
      this.path=path; this.focus=focus;
      this.replan=.38;
      if(this.cacheRoute) this.trail.update(g.world,p,path,0x69e5ff);
    }
    while(this.path.length>1 && p.distanceTo(this.path[0])<.55) this.path.shift();
    this.trail.mesh.visible=this.cacheRoute && this.path.length>0;
  }

  draw(ctx,project,scale) {
    if(!this.areas.length && !this.path.length) return;
    const here=this.game.player.body.pos;
    ctx.save();
    ctx.setLineDash([8,7]);
    ctx.lineWidth=3;
    ctx.fillStyle='#ffac4825';
    ctx.strokeStyle=areaColor;
    for(const {centre,radius} of this.areas) {
      const c=project(centre.x,centre.z);
      ctx.beginPath();ctx.arc(c.x,c.y,radius*scale,0,2*Math.PI);ctx.fill();ctx.stroke();
    }
    if(this.focus && this.path.length) {
      const start=project(here.x,here.z);
      ctx.strokeStyle=this.cacheRoute ? cacheColor : areaColor;
      ctx.beginPath();ctx.moveTo(start.x,start.y);
      for(const step of this.path) {
        const p=project(step.x,step.z);
        ctx.lineTo(p.x,p.y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  showHud(ui) {
    const guide=ui.$('obj-guide'), g=this.game;
    guide.hidden=!this.focus || !g.player.alive || g.endT>0;
    if(guide.hidden) return;
    const p=g.player.body.pos, target=this.focus, via=this.path[0];
    const area=!this.cacheRoute && this.areas.find(a=>a.centre===target);
    const end=area ? area.approach : target;
    const remaining=via ? lengthFrom(p,this.path) : p.distanceTo(end);
    const close=area && remaining<8 && (remaining<.2 || area.visible(p));
    const height=end.y-p.y;
    const arrow=height>1.6?'↑ ':height< -1.6?'↓ ':'';
    guide.classList.remove('exit');
    guide.classList.toggle('cache',this.cacheRoute);
    ui.$('guide-turn').hidden=close || !via;
    if(via) ui.style('bearing',ui.$('guide-turn'),'transform','rotate('+
      (Math.atan2(via.x-p.x,p.z-via.z)+g.player.yaw).toFixed(2)+'rad)');
    const level=close && area.floor!=null ? area.floor-p.y : 0;
    const label=level>1.6?'guide.above':level< -1.6?'guide.below':'guide.search';
    ui.text('target',ui.$('guide-name'),this.cacheRoute ? g.zone(target) : g.translate(label,{zone:g.zone(target)}));
    const metres=this.cacheRoute ? Math.ceil(remaining) : remaining<5 ? '<5' : '≈'+5*Math.round(remaining/5);
    ui.text('party',ui.$('guide-party'),close?'':arrow+metres+' m');
  }
}
