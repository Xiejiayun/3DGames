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
  return {centre,radius:Math.max(16,Math.ceil((distance+1)/8)*8)};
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
        if(same) same.radius=Math.max(same.radius,area.radius);
        else this.areas.push(area);
      }
      this.replan=0;
    }
    if(!this.cacheRoute && !this.areas.length) {
      this.focus=null; this.path.length=0; this.trail.mesh.visible=false;
      return;
    }
    this.replan-=dt;
    if(this.replan<=0 && g.player.body.onGround) {
      const options=this.cacheRoute ? [g.manifest.target] : this.areas.map(a=>a.centre);
      let best=Infinity,focus=null,path=[];
      for(const target of options) {
        const candidate=route(g.map,p,target);
        const cost=(candidate.length ? lengthFrom(p,candidate) : 1000+p.distanceTo(target))-(target===this.focus?4:0);
        if(cost<best) { focus=target; path=candidate; best=cost; }
      }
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
    const remaining=via ? lengthFrom(p,this.path) : p.distanceTo(target);
    const close=!this.cacheRoute && remaining<8;
    const height=target.y-p.y;
    const arrow=height>1.6?'↑ ':height< -1.6?'↓ ':'';
    guide.classList.remove('exit');
    guide.classList.toggle('cache',this.cacheRoute);
    ui.$('guide-turn').hidden=close || !via;
    if(via) ui.style('bearing',ui.$('guide-turn'),'transform','rotate('+
      (Math.atan2(via.x-p.x,p.z-via.z)+g.player.yaw).toFixed(2)+'rad)');
    ui.text('target',ui.$('guide-name'),this.cacheRoute ? g.zone(target) : g.translate('guide.search',{zone:g.zone(target)}));
    const metres=this.cacheRoute ? Math.ceil(remaining) : '≈'+5*Math.round(remaining/5);
    ui.text('party',ui.$('guide-party'),close?'':arrow+metres+' m');
  }
}
