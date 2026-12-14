import * as T from 'three';
import { person } from './scenes.js';

// Connect moving endpoints to the baked walk graph. A floor test is essential
// here: a straight line can cross the gap between a terrace and a bridge.
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const point = ([x,z,y=0]) => new T.Vector3(x,y,z);
const near = (a,b,r) => Math.abs(a.y-b.y)<.85 && Math.hypot(a.x-b.x,a.z-b.z)<=r;

export function route(map, start, target, radius=.36) {
  const {world,nav} = map, nodes=nav.nodes, n=nodes.length;
  const walk = (a,b) => Math.abs(a.y-b.y)<3 && world.walkableLink(a,b,radius,1.8);
  if (distance(start,target)<.2 || walk(start,target)) return [target];
  const connect = (end,reverse) => {
    const out=[];
    const sorted=nodes.map(p=>[p,distance(p,end)]).sort((a,b)=>a[1]-b[1]);
    for(const [p,d] of sorted) {
      if(out.length===4 || d>28) break;
      if(d<.15 || (reverse?walk(p,end):walk(end,p))) out.push([p.id,d]);
      if(d<.15) break;
    }
    return out;
  };
  const g = new Float32Array(n).fill(Infinity);
  const closed = new Uint8Array(n), prev=new Int16Array(n).fill(-1);
  const exits = new Map(connect(target,true));
  for (const [id,d] of connect(start,false)) g[id]=d;
  let best=-1, total=Infinity;
  for(let j=0;j<n;j++){
    let id=-1, score=Infinity;
    for(let i=0;i<n;i++) if(!closed[i] && g[i]<score){ score=g[i]; id=i; }
    if(id<0 || score>=total) break;
    closed[id]=1;
    if(exits.has(id) && score+exits.get(id)<total) { best=id; total=score+exits.get(id); }
    for(const link of nodes[id].links) {
      const next = score + link.d;
      if(!closed[link.to] && next<g[link.to]) { g[link.to]=next; prev[link.to]=id; }
    }
  }
  if(best===-1) return [];
  const path=[target];
  for(let id=best;id>=0;id=prev[id]) {
    if(distance(nodes[id],path.at(-1))>.12) path.push(nodes[id]);
  }
  return path.reverse();
}

function marker(tf, label, color) {
  const g=new T.Group(), paint=new T.MeshBasicMaterial({color,toneMapped:false,depthWrite:false,transparent:true,opacity:.88});
  const evac=label==='EVAC';
  const ring=new T.Mesh(new T.RingGeometry(evac?3.8:1.05,evac?4:1.14,48),paint);
  ring.rotation.x=-Math.PI/2; ring.position.y=.065; g.add(ring);
  const decal=tf.canvas(128,128), c=decal.getContext('2d');
  c.fillStyle='#081926'; c.strokeStyle=color; c.lineWidth=6;
  c.beginPath(); c.arc(64,64,54,0,Math.PI*2); c.fill(); c.stroke();
  c.fillStyle=color; c.font='bold '+(evac?32:63)+'px sans-serif';
  c.textAlign='center'; c.textBaseline='middle'; c.fillText(label,64,68);
  const sign=new T.Sprite(new T.SpriteMaterial({map:tf.tex(decal,{aniso:false}),toneMapped:false,depthWrite:false}));
  sign.position.y=evac?2.55:2.34; sign.scale.setScalar(evac?1.9:.86); g.add(sign);
  return g;
}

// One draw for the next stretch of the route. Sample the supporting floor as
// we go: the station has two different walkable surfaces at the same X/Z.
class Trail {
  constructor() {
    const shape = new T.Shape();
    shape.moveTo(0,.38); shape.lineTo(.47,-.06); shape.lineTo(.47,-.29);
    shape.lineTo(0,.11); shape.lineTo(-.47,-.29); shape.lineTo(-.47,-.06);
    shape.closePath();
    const geo = new T.ShapeGeometry(shape).rotateX(-Math.PI/2);
    const paint = new T.MeshBasicMaterial({
      transparent:true, opacity:.71, depthWrite:false, toneMapped:false, side:T.DoubleSide,
    });
    this.mesh = new T.InstancedMesh(geo,paint,9);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  update(world, start, path, escort) {
    const mesh = this.mesh;
    mesh.material.color.setHex(escort ? 0x69ffb2 : 0xffc553);
    mesh.count = 0;
    const direction = new T.Vector3(), side = new T.Vector3(), up = new T.Vector3();
    const matrix = new T.Matrix4();
    let a = start, y = a.y, until = 1.7;
    for (const b of path) {
      const dx=b.x-a.x, dz=b.z-a.z;
      const len=Math.hypot(dx,dz), steps=Math.ceil(len/.25);
      for (let j=1; j<=steps && mesh.count<9; j++) {
        const x=a.x+dx*j/steps, z=a.z+dz*j/steps;
        const floor=world.groundAt(x,z,.31,y+.55);
        if (Math.abs(y-floor)>.55) break;
        until -= len/steps;
        if (until <= 0) {
          direction.set(-dx,(y-floor)*steps,-dz).normalize();
          side.set(-dz,0,dx).normalize();
          up.crossVectors(direction,side);
          matrix.makeBasis(side,up,direction).setPosition(x,floor+.084,z);
          mesh.setMatrixAt(mesh.count++,matrix);
          until+=2.25;
        }
        y=floor;
      }
      a=b;
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}

class Guest {
  constructor(game, index) {
    this.actor=person(game.assets.cast,index?'Medic':'Pilot');
    const contact = new T.Mesh(new T.CircleGeometry(.35,18), new T.MeshBasicMaterial({
      color:0x051118,transparent:true,opacity:.37,depthWrite:false,
    }));
    contact.rotation.x=-Math.PI/2; contact.position.y=.035;
    this.actor.root.add(contact);
    this.pin=marker(game.tex,String(index+1),'#ffd067');
    this.body={pos:this.actor.root.position, vel:new T.Vector3(),radius:.29,height:1.8,onGround:true,step:.55,airStep:.2,snap:.48};
    this.pos=this.body.pos; this.index=index;
    this.reset();
  }

  reset(at) {
    this.follow=false; this.path=[]; this.travel=0; this.replan=0;
    this.active=!!at;
    this.actor.root.visible=this.pin.visible=this.active;
    if(!at) return;
    this.pos.copy(point(at)); this.pin.position.copy(this.pos);
    this.body.vel.set(0,0,0); this.body.onGround=true;
    this.actor.root.rotation.y=Math.PI;
    this.actor.pose(0,0,0,true);
  }

  move(g,dt,rank) {
    const player=g.player.body.pos, here=this.pos;
    let stride=0;
    if (this.follow) {
      this.replan-=dt;
      if(this.replan<=0 && g.player.body.onGround) {
        this.replan=.34;
        const goal=g.rescue.atExit && g.rescue.exit.visible ? g.rescue.exit.position : player;
        const path=route(g.map,here,goal.clone(),this.body.radius);
        if(path.length) this.path=path;
      }
      while(this.path.length && distance(this.path[0],here)<.23) this.path.shift();
      const target=this.path[0], b=this.body;
      const stop=1.25+rank*.91;
      b.vel.x=b.vel.z=0;
      if(target && !(this.path.length===1 && near(here,target,stop))) {
        const dx=target.x-here.x, dz=target.z-here.z, gap=Math.hypot(dx,dz);
        const speed=Math.min(gap/Math.max(dt,.001),distance(here,player)>7?7.55:4.8);
        if(gap>.03){
          b.vel.x=dx*speed/gap; b.vel.z=dz*speed/gap;
          this.actor.root.rotation.y=Math.atan2(-dx,-dz);
        }
      }
      const x=here.x,z=here.z;
      g.world.moveBody(b,dt);
      const moved=Math.hypot(here.x-x,here.z-z);
      this.travel+=moved*2.45; stride=Math.min(1,moved/Math.max(dt*3.2,.001));
    } else {
      this.actor.root.rotation.y=Math.atan2(here.x-player.x,here.z-player.z);
    }
    // Don't fill the camera with the inside of a face at the interaction pin.
    this.actor.root.visible=distance(here,player)>.34;
    this.actor.pose(this.travel,stride,g.reduceMotion.matches?0:g.time+this.index,!this.follow);
  }
}

export class Rescue {
  constructor(game) {
    this.game=game;
    const group=this.group=new T.Group();
    group.visible=false; game.scene.add(group);
    this.people = [new Guest(game,0),new Guest(game,1)];
    for(const who of this.people) group.add(who.actor.root,who.pin);
    this.trail=new Trail();
    this.exit=marker(game.tex,'EVAC','#79ffba');
    this.relay=marker(game.tex,'E','#ffce65');
    const display = game.tex.canvas(256,128), c = display.getContext('2d');
    c.fillStyle='#152a34'; c.fillRect(0,0,256,128);
    c.fillStyle='#fff'; c.font='bold 23px monospace'; c.fillText('LINK / 02',100,79);
    for(let i=0;i<4;i++) c.fillRect(20+17*i,83-14*i,11,12+14*i);
    this.screen=new T.Mesh(new T.PlaneGeometry(.94,.44),new T.MeshBasicMaterial({
      map:game.tex.tex(display),toneMapped:false,
    }));
    group.add(this.exit,this.relay,this.screen,this.trail.mesh);
    const stripes=new T.MeshBasicMaterial({color:0x83ffb2,toneMapped:false});
    const lights=new T.InstancedMesh(new T.BoxGeometry(.08,.5,.08),stripes,12);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      lights.setMatrixAt(i,new T.Matrix4().makeTranslation(Math.cos(a)*3.9,.25,Math.sin(a)*3.9));
    }
    this.exit.add(lights);
    this.path=[]; this.result=null; this.records={};
    try {
      const records=JSON.parse(localStorage.getItem('midnight-port.extractions'));
      if (records && typeof records==='object' && !Array.isArray(records)) this.records=records;
    } catch {}
    this.reset(false);
  }

  get par() { return {pier:120,souk:160,summit:210}[this.game.map.key]; }
  get recordKey() { return [this.game.map.key,this.game.faction,this.game.difficulty].join('/'); }
  get best() {
    const v=this.records[this.recordKey];
    if([1,2,3].includes(v?.stars) && Number.isFinite(v.seconds) && v.seconds>0) return v;
  }

  reset(enabled) {
    const {plan}=this.game.map;
    this.group.visible=enabled;
    this.count=plan.people.length; this.linked=0; this.inside=0; this.focus=null;
    this.locked=!!plan.relay; this.hold=0; this.extraction=0; this.atExit=false;
    this.path=[]; this.nextGuide=0; this.result=null; this.close=false;
    this.trail.mesh.visible=enabled;
    for(const who of this.people) {
      who.reset(enabled && plan.people[who.index]);
      who.pin.visible=who.active && !this.locked;
    }
    this.exit.visible=false;
    this.exit.position.copy(point(plan.exit));
    this.relay.visible=this.screen.visible=this.locked;
    if(this.locked) this.relay.position.copy(point(plan.relay));
    if(plan.display) this.screen.position.copy(point(plan.display));
    this.screen.material.color.setHex(0xffad38);
    if(enabled) this.guide();
  }

  get phase() {
    if(this.locked) return 'relay';
    if(this.linked<this.count) return 'rescue';
    return this.atExit ? (this.inside===this.count?'extract':'wait') : 'escort';
  }

  get metres() {
    // A relay directly overhead can still be a long walk via a ramp.
    let p=this.game.player.body.pos, length=0;
    if (!this.path.length) return distance(p,this.focus.position);
    for (const v of this.path) { length+=distance(p,v); p=v; }
    return length;
  }

  guide() {
    const g=this.game, p=g.player.body.pos;
    let next=null;
    if(this.locked) next=this.relay;
    else if(this.linked===this.count) next=this.exit;
    else {
      for(const who of this.people){
        if(!who.active || who.follow) continue;
        if(!next || distance(who.pos,p)<distance(next.position,p)) next=who.pin;
      }
    }
    if(this.focus!==next) { this.focus=next; this.hold=0; this.close=false; }
    this.path=route(g.map,p,next.position);
    this.trail.update(g.world,p,this.path,next===this.exit);
    this.nextGuide=.35;
  }

  update(dt) {
    const g=this.game;
    if(!this.group.visible || !g.player.alive || g.endT>0) return;
    const player=g.player.body.pos;
    this.nextGuide-=dt;
    if(this.nextGuide<=0 && g.player.body.onGround) this.guide();
    if(this.focus!==this.exit){
      const target=this.focus.position;
      this.close=near(player,target,2.65) && g.world.lineClear(player.x,player.y+1.05,player.z,target.x,target.y+1.26,target.z);
      if(this.close && g.input.down('KeyE')) this.hold+=dt;
      else this.hold=0;
      if(this.hold>=.68){
        if(this.locked){
          this.locked=false;
          this.relay.visible=false;
          this.screen.material.color.setHex(0x68ffc1);
          for (const who of this.people) who.pin.visible=who.active;
          g.ui.toast(g.translate('rescue.online'),'cash');
        }else{
          const who=this.people.find(p=>p.pin===this.focus);
          who.follow=true; who.pin.visible=false; this.linked++;
          const name=g.translate(who.index ? 'rescue.medic' : 'rescue.pilot');
          g.ui.toast(g.translate('rescue.join',{name,n:this.linked,total:this.count}),'cash');
        }
        g.sound.pickup(); this.guide();
      }
    }
    let rank=0; this.inside=0;
    for(const who of this.people) {
      if(!who.active) continue;
      who.move(g,dt,rank);
      if(who.follow) {
        rank++;
        if(near(who.pos,this.exit.position,4)) this.inside++;
      }
    }
    this.exit.visible=this.linked===this.count;
    this.atExit=near(player,this.exit.position,4);
    this.trail.mesh.visible=!this.close && !(this.atExit && this.exit.visible);
    if(this.exit.visible && this.atExit && this.inside===this.count) {
      this.extraction+=dt;
      if(this.extraction>=1) { g.endWin=true; g.finish(); }
    } else this.extraction=0;
  }

  finish() {
    const g=this.game;
    const stars=1+Number(g.manifest.found)+Number(g.elapsed<=this.par);
    const seconds=Math.max(1,Math.ceil(g.elapsed));
    const prev=this.best;
    const record=!prev || stars>prev.stars || (stars===prev.stars && seconds<prev.seconds);
    this.result={stars,seconds,record,manifest:g.manifest.found,timely:g.elapsed<=this.par};
    if (record) {
      this.records[this.recordKey]={stars,seconds};
      try { localStorage.setItem('midnight-port.extractions',JSON.stringify(this.records)); } catch {}
    }
  }

  // Use the same transform for the minimap and the route sheet on Tab.
  plot(ctx, project, cx, cy, radius) {
    if(!this.group.visible) return;
    const p=this.game.player.body.pos;
    ctx.save(); ctx.strokeStyle=this.exit.visible?'#8dffbe':'#ffdd8c'; ctx.lineWidth=3; ctx.setLineDash([7,5]); ctx.beginPath();
    let a=project(p.x,p.z);ctx.moveTo(a.x,a.y);
    for(const node of this.path){a=project(node.x,node.z);ctx.lineTo(a.x,a.y);}
    ctx.stroke(); ctx.setLineDash([]);
    const dot=(v,label,fill,r)=>{
      const a=project(v.x,v.z);
      let x=a.x,y=a.y;
      const len=Math.hypot(x-cx,y-cy);
      if(len>radius) { x=cx+(x-cx)*radius/len; y=cy+(y-cy)*radius/len; }
      ctx.fillStyle=fill;ctx.strokeStyle='#0c1b25';ctx.lineWidth=3;
      ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.stroke();
      if(label){ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 20px sans-serif';ctx.fillStyle='#081623';ctx.fillText(label,x,y+1);}
    };
    if(this.locked) dot(this.relay.position,'E','#ffcd63',16);
    else {
      for(const w of this.people) if(w.active) dot(w.pos,w.follow?'':String(w.index+1),w.follow?'#98fff1':'#ffce66',w.follow?8:15);
      if(this.exit.visible) dot(this.exit.position,'✓','#7affb4',17);
    }
    ctx.restore();
  }

  sheet(canvas) {
    const {map,player}=this.game, ctx=canvas.getContext('2d');
    const s=canvas.width/map.mapCanvas.width;
    canvas.height=Math.round(map.mapCanvas.height*s);
    ctx.drawImage(map.mapCanvas,0,0,canvas.width,canvas.height);
    const project=(x,z)=>({x:(x-map.mapOrigin.x)*s*map.mapScale,y:(z-map.mapOrigin.z)*s*map.mapScale});
    const {target,found,icon}=this.game.manifest;
    if (target && !found) {
      const a=project(target.x,target.z);
      ctx.drawImage(icon,a.x-21,a.y-21,42,42);
    }
    this.plot(ctx,project,0,0,Infinity);
    const here=project(player.body.pos.x,player.body.pos.z);
    ctx.translate(here.x,here.y);ctx.rotate(-player.yaw);
    ctx.fillStyle='#fff';ctx.beginPath();ctx.moveTo(0,-14);ctx.lineTo(-10,10);ctx.lineTo(0,5);ctx.lineTo(10,10);ctx.fill();
  }
}
