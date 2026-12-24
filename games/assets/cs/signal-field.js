import * as T from 'three';
import { Trail } from './rescue.js';
import { BEACONS, SIGNAL, atBeacon } from './signal-rules.js';
import { drawSignalLabels } from './signal-radar.js';

export const TINT = {neutral:'#ffd063',home:'#64e5ff',away:'#ff715c',contested:'#ffe9ac',planned:'#c7a8ff'};
export const letter = leg => BEACONS[leg];
export const allyScale = distance => Math.min(.95,.32+distance*.024);

export function sizeBeacon(tag,distance) {
  tag.scale.setScalar(Math.min(2.1,.77+distance*.022));
  tag.material.opacity=distance<4 ? .35 : 1;
}

export function signalClock(round,tr) {
  return (round.overtime?tr('signal.extra'):letter(round.leg))+' · '+round.seconds+'s';
}

export function pointProgress(round,tr) {
  return tr('signal.progress',{home:(round.homeTenths/10).toFixed(1),away:(round.awayTenths/10).toFixed(1)});
}

export function showSignalPoints(ui,round,prefix) {
  const home=ui.$(prefix+'-home'), away=ui.$(prefix+'-away');
  ui.text(prefix+'Home',home,String(round.home).padStart(2,'0'));
  ui.text(prefix+'Away',away,String(round.away).padStart(2,'0'));
  ui.style(prefix+'HomeBank',home,'--earned',round.homeTenths*10+'%');
  ui.style(prefix+'AwayBank',away,'--earned',round.awayTenths*10+'%');
  ui.cls(prefix+'Extra',ui.$(prefix+'-score'),'overtime',round.overtime);
}
export function signalControl(round,tr,replay=false) {
  if(round.overtime && (round.owner==='home'||round.owner==='away')) {
    const side=tr(round.owner==='home'?'signal.us':'signal.them');
    return side+' '+(round.tenths/10).toFixed(1)+'/'+SIGNAL.decider+'s';
  }
  if(replay && round.owner==='neutral') return tr('review.neutral');
  return tr('signal.'+round.owner);
}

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

// Repeat the active side's gauge in four arcs so it can be read from
// any approach. Grow each mark inward from its fixed outer end.
const tickLength=.23, tickMatrix=new T.Matrix4(), tickSize=new T.Vector3(1,1,1);
export function beaconTicks(mesh,round,still) {
  if(still) mesh.rotation.y=0;
  const scoring=round.owner==='home' || round.owner==='away';
  const tenths=round.overtime ? round.tenths/SIGNAL.decider :
    round.owner==='home' ? round.homeTenths : round.awayTenths;
  const arc=mesh.count/4;
  const filled=still || !scoring || round.home===SIGNAL.limit || round.away===SIGNAL.limit
    ? arc : arc*tenths/10;
  if(mesh.userData.filled===filled) return;
  mesh.userData.filled=filled;
  for(let i=0;i<mesh.count;i++) {
    const a=i*2*Math.PI/mesh.count;
    tickSize.z=.3+.7*T.MathUtils.clamp(filled-(i%arc),0,1);
    const r=SIGNAL.radius-.31+tickLength*(1-tickSize.z)/2;
    tickMatrix.makeRotationY(a).scale(tickSize).setPosition(Math.sin(a)*r,.072,Math.cos(a)*r);
    mesh.setMatrixAt(i,tickMatrix);
  }
  mesh.instanceMatrix.needsUpdate=true;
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
    const ticks=this.ticks=new T.InstancedMesh(new T.BoxGeometry(.055,.046,tickLength),glow,48);
    const caps=new T.InstancedMesh(new T.BoxGeometry(.18,.08,.18),glow,8);
    const bases=new T.InstancedMesh(new T.CylinderGeometry(.13,.22,.29,8),
      new T.MeshStandardMaterial({color:0x223749,metalness:.53,roughness:.45}),8);
    const matrix=new T.Matrix4();
    for (let i=0;i<8;i++) {
      const a=i*Math.PI/4, x=Math.sin(a)*r, z=Math.cos(a)*r;
      matrix.makeRotationY(a);
      bases.setMatrixAt(i,matrix.setPosition(x,.145,z));
      caps.setMatrixAt(i,matrix.setPosition(x,.31,z));
    }
    beaconTicks(ticks,g.signal.round,true);
    const canvas=g.tex.canvas(8,128), c=canvas.getContext('2d');
    const gradient=c.createLinearGradient(0,0,0,128);
    gradient.addColorStop(0,'#ffffff00'); gradient.addColorStop(.82,'#ffffff16'); gradient.addColorStop(1,'#ffffff91');
    c.fillStyle=gradient; c.fillRect(0,0,8,128);
    const wall=new T.Mesh(new T.CylinderGeometry(r,r,1.05,64,1,true),
      new T.MeshBasicMaterial({map:g.tex.tex(canvas),side:T.DoubleSide,transparent:true,depthWrite:false,toneMapped:false}));
    wall.material.color=glow.color;
    wall.position.y=.55;
    const letters=this.letters=[...BEACONS].map(ch=>label(g.tex,ch,'#ffffff'));
    sign.add(ring,ticks,bases,caps,wall,...letters);
    this.trail=new Trail();
    // A dashed floor outline is distinct from the scoring ring, even
    // without colour. It has no pillars, scoring volume or collision.
    const preview=this.preview=new T.Group();
    const dashes=new T.InstancedMesh(new T.BoxGeometry(.61,.025,.1),
      new T.MeshBasicMaterial({color:TINT.planned,toneMapped:false}),18);
    for(let i=0;i<dashes.count;i++) {
      const a=i*Math.PI*2/dashes.count;
      dashes.setMatrixAt(i,matrix.makeRotationY(a).setPosition((r-.05)*Math.sin(a),.066,(r-.05)*Math.cos(a)));
    }
    this.upcoming=[...BEACONS.slice(1)].map(ch=>label(g.tex,ch,TINT.planned));
    preview.add(dashes,...this.upcoming);
    preview.visible=false;
    this.allies=['1','2'].map(n=>label(g.tex,n,TINT.home));
    // Keep the shield local to the actor and depth-tested. It should never
    // reveal opponents through a wall, even on the tactical map.
    const shield=new T.CylinderGeometry(.56,.56,1.9,12,1,true);
    const glass=new T.MeshBasicMaterial({
      map:wall.material.map, transparent:true, depthWrite:false, side:T.DoubleSide, toneMapped:false,
    });
    this.shields=Array.from({length:5},()=>new T.Mesh(shield,glass.clone()));
    root.add(sign,preview,this.trail.mesh,...this.allies,...this.shields);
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
    beaconTicks(this.ticks,round,g.reduceMotion.matches);
    this.glow.opacity=round.owner==='contested'?.7+.26*Math.sin(time*7):.91;
    const d=point.distanceTo(player.body.pos);
    this.tag.position.y=2.9+.085*Math.sin(time*2);
    sizeBeacon(this.tag,d);
    this.trail.mesh.visible=player.alive && !atBeacon(player.body.pos,match.destination);
    this.preview.visible=match.ahead;
    if(match.ahead) {
      this.preview.position.copy(match.next);
      const range=match.next.distanceTo(player.body.pos);
      this.upcoming.forEach((pin,index)=>{
        pin.visible=index===round.leg && range>3;
        pin.position.y=2.55;
        pin.scale.setScalar(Math.min(1.85,.68+range*.023));
      });
    }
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
      pin.scale.setScalar(allyScale(p.distanceTo(player.eye)));
    });
  }
}

export function plotSignal(match,plot,pins,ahead) {
  const {round,path,point,next}=match;
  if(match.game.player.alive) plot.route(path,ahead?TINT.planned:TINT.neutral);
  if(plot.clip) {
    const labels=[], small=plot.clip.compact;
    // Keep the original clipping radius even when the lettering grows.
    const add=(target,padding,tag)=>{
      labels.push({...plot.radarPoint(target,padding),delta:target.y-plot.player.y,...tag});
    };
    add(point,18,{text:letter(round.leg),color:TINT[round.owner],radius:small?23:18});
    if(next && ahead) add(next,17,{text:letter(round.leg+1),color:TINT.planned,radius:small?22:17,future:true});
    for(const e of match.allies) if(e.alive) {
      add(e.body.pos,12,{text:String(e.slot),color:TINT.home,radius:small?20:14,ally:true});
    }
    drawSignalLabels(plot,labels,match.radarLabels);
    return;
  }
  const active=plot.pin(point,letter(round.leg),TINT[round.owner],18,!ahead);
  if(next) {
    const planned=plot.pin(next,letter(round.leg+1),ahead||match.scout?TINT.planned:'#e5dfb6',ahead?17:14,ahead);
    if(pins) pins.push({...active,ahead:false},{...planned,ahead:true});
  }
  for(const [i,target] of match.beacons.entries()) {
    if(target===point || target===next) continue;
    plot.pin(target,letter(i),i<round.leg?'#798891':'#e5dfb6',14);
  }
  for (const e of match.allies) if (e.alive) plot.pin(e.body.pos,String(e.slot),TINT.home,12);
}
