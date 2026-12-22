import * as T from 'three';
import { Trail } from './rescue.js';
import { SIGNAL, atBeacon } from './signal-rules.js';

export const TINT = {neutral:'#ffd063',home:'#64e5ff',away:'#ff715c',contested:'#ffe9ac'};
export const letter = leg => 'ABC'[leg];

function label(tf,text,tint) {
  const canvas=tf.canvas(128,128), c=canvas.getContext('2d');
  c.fillStyle='#061523'; c.strokeStyle=tint; c.lineWidth=6; c.lineJoin='round';
  c.beginPath(); c.moveTo(64,5); c.lineTo(115,33); c.lineTo(115,92);
  c.lineTo(64,123); c.lineTo(13,92); c.lineTo(13,33); c.closePath(); c.fill(); c.stroke();
  c.fillStyle=tint; c.font='bold 68px sans-serif'; c.textAlign='center'; c.textBaseline='middle';
  c.fillText(text,64,68);
  const sprite=new T.Sprite(new T.SpriteMaterial({
    map:tf.tex(canvas,{aniso:false}),toneMapped:false,depthWrite:false,
  }));
  sprite.scale.setScalar(1);
  return sprite;
}

// Low beacons around the perimeter leave the firing lane through the center
// clear. The floor, rotating ticks and hollow light column are non-solid.
export class SignalField {
  constructor(g) {
    this.game=g;
    const root=this.root=new T.Group();
    const sign=this.sign=new T.Group();
    const glow=this.glow=new T.MeshBasicMaterial({
      transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide,opacity:.88,
    });
    const r=SIGNAL.radius;
    const ring=new T.Mesh(new T.RingGeometry(r-.10,r,72).rotateX(-Math.PI/2),glow);
    ring.position.y=.064;
    const ticks=this.ticks=new T.InstancedMesh(new T.BoxGeometry(.055,.046,.23),glow,48);
    const caps=new T.InstancedMesh(new T.BoxGeometry(.18,.08,.18),glow,8);
    const bases=new T.InstancedMesh(new T.CylinderGeometry(.13,.22,.29,8),
      new T.MeshStandardMaterial({color:0x223749,metalness:.53,roughness:.45}),8);
    const matrix=new T.Matrix4();
    for (let i=0;i<48;i++) {
      const a=i*Math.PI/24, x=Math.sin(a), z=Math.cos(a);
      matrix.makeRotationY(a);
      if (i%6===0) {
        bases.setMatrixAt(i/6,matrix.setPosition(x*r,.145,z*r));
        caps.setMatrixAt(i/6,matrix.setPosition(x*r,.31,z*r));
      }
      ticks.setMatrixAt(i,matrix.setPosition(x*(r-.31),.072,z*(r-.31)));
    }
    const canvas=g.tex.canvas(8,128), c=canvas.getContext('2d');
    const gradient=c.createLinearGradient(0,0,0,128);
    gradient.addColorStop(0,'#ffffff00'); gradient.addColorStop(.82,'#ffffff16'); gradient.addColorStop(1,'#ffffff91');
    c.fillStyle=gradient; c.fillRect(0,0,8,128);
    const wall=new T.Mesh(new T.CylinderGeometry(r,r,1.05,64,1,true),
      new T.MeshBasicMaterial({map:g.tex.tex(canvas),side:T.DoubleSide,transparent:true,depthWrite:false,toneMapped:false}));
    wall.material.color=glow.color;
    wall.position.y=.55;
    const letters=this.letters=[...'ABC'].map(ch=>label(g.tex,ch,'#ffffff'));
    sign.add(ring,ticks,bases,caps,wall,...letters);
    this.trail=new Trail();
    this.allies=['1','2'].map(n=>label(g.tex,n,TINT.home));
    // Keep the shield local to the actor and depth-tested. It should never
    // reveal opponents through a wall, even on the tactical map.
    const shield=new T.CylinderGeometry(.56,.56,1.9,12,1,true);
    const glass=new T.MeshBasicMaterial({
      map:wall.material.map, transparent:true, depthWrite:false, side:T.DoubleSide, toneMapped:false,
    });
    this.shields=Array.from({length:5},()=>new T.Mesh(shield,glass.clone()));
    root.add(sign,this.trail.mesh,...this.allies,...this.shields);
    g.scene.add(root);
    root.visible=false;
  }

  place(point,index) {
    this.sign.position.copy(point);
    this.letters.forEach((s,i)=>{ s.visible=i===index; });
    this.tag=this.letters[index];
    this.trail.mesh.count=0;
  }

  update(match) {
    const g=this.game, {round,point}=match, player=g.player;
    const color=TINT[round.owner];
    this.glow.color.set(color);
    this.tag.material.color.set(color);
    const time=g.reduceMotion.matches ? 0 : g.time;
    this.ticks.rotation.y=time*.25;
    this.glow.opacity=round.owner==='contested'?.7+.26*Math.sin(time*7):.91;
    const d=point.distanceTo(player.body.pos);
    this.tag.position.y=2.9+.085*Math.sin(time*2);
    this.tag.scale.setScalar(Math.min(2.1,.77+d*.022));
    this.tag.material.opacity=d<4 ? .35 : 1;
    this.trail.mesh.visible=player.alive && !atBeacon(player.body.pos,point);
    this.shields.forEach((screen,i)=>{
      const e=match.squad.actors[i];
      screen.visible=e.alive && e.shield>0 && e.group.visible;
      if (!screen.visible) return;
      screen.position.copy(e.body.pos); screen.position.y+=.95;
      screen.material.color.set(TINT[e.team]);
      screen.material.opacity=Math.min(1,e.shield*3);
    });
    this.allies.forEach((pin,i)=>{
      const e=match.allies[i], p=e.body.pos;
      pin.visible=e.alive && e.group.visible;
      pin.position.copy(p); pin.position.y+=2.12-.36*e.kneelK;
      pin.scale.setScalar(Math.min(.95,.32+p.distanceTo(player.eye)*.024));
    });
  }
}

function dot(ctx,project,p,fill,r,text,clip) {
  let {x,y}=project(p.x,p.z);
  if (clip) {
    const {c,range}=clip, dx=x-c, dy=y-c;
    const scale=Math.min(1,range/(Math.hypot(dx,dy)||1));
    x=c+dx*scale; y=c+dy*scale;
  }
  ctx.fillStyle=fill; ctx.strokeStyle='#051423'; ctx.lineWidth=3;
  ctx.beginPath(); ctx.arc(x,y,r,0,2*Math.PI); ctx.fill(); ctx.stroke();
  if (text) {
    ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.font='bold 20px sans-serif';
    ctx.fillStyle='#051423'; ctx.fillText(text,x,y+1);
  }
}

export function plotSignal(match,ctx,project,clip) {
  const {player}=match.game, {round,path,point}=match;
  ctx.save();
  if (!clip) {
    for (const [i,target] of match.beacons.entries()) {
      if (i!==round.leg) dot(ctx,project,target,i<round.leg?'#798891':'#e5dfb6',14,letter(i));
    }
  }
  const start=project(player.body.pos.x,player.body.pos.z);
  ctx.setLineDash([6,6]); ctx.strokeStyle=TINT.neutral; ctx.lineWidth=3;
  ctx.beginPath(); ctx.moveTo(start.x,start.y);
  for (const n of path) {
    const v=project(n.x,n.z);
    ctx.lineTo(v.x,v.y);
  }
  ctx.stroke(); ctx.setLineDash([]);
  dot(ctx,project,point,TINT[round.owner],18,letter(round.leg),clip);
  for (const e of match.allies) if (e.alive) dot(ctx,project,e.body.pos,TINT.home,11,String(e.slot),clip);
  ctx.restore();
}
