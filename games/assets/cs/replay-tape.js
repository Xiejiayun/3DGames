import { Quaternion } from 'three';

const seconds=12, fps=20, capacity=seconds*fps+3;
const width=11; // Position, quaternion, scale and visibility.
const from=new Quaternion(), to=new Quaternion();

function storePose(node,data,i) {
  node.position.toArray(data,i);
  node.quaternion.toArray(data,i+3);
  node.scale.toArray(data,i+7);
  data[i+10]=+node.visible;
}

function pose(node,a,b,t,i) {
  const j=i+10;
  node.visible=!!a[j];
  if(!node.visible) return;
  // Never slide across the level when a squad member respawns.
  if(!b[j] || Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>3) t=0;
  const p=node.position, s=node.scale;
  p.x=a[i]+(b[i]-a[i])*t; p.y=a[i+1]+(b[i+1]-a[i+1])*t; p.z=a[i+2]+(b[i+2]-a[i+2])*t;
  node.quaternion.slerpQuaternions(from.fromArray(a,i+3),to.fromArray(b,i+3),t);
  s.x=a[i+7]+(b[i+7]-a[i+7])*t; s.y=a[i+8]+(b[i+8]-a[i+8])*t; s.z=a[i+9]+(b[i+9]-a[i+9])*t;
}

// Keep one bounded, local history. A slot is allocated only when first used
// and reused on wrap and on retries. No rendered pixels or player input.
export class ReplayTape {
  constructor() {
    this.frames=[];
    this.clear();
  }

  clear(release=false) {
    if(release) this.frames.length=0;
    this.recording=false;
    this.events=[];
    this.sounds=[];
    this.roots=[];
    this.hero=null;
    this.nodes=[];
    this.head=this.count=this.next=0;
  }

  start(g) {
    this.clear();
    this.recording=true;
    // Pose nodes in the same traversal order as their playback clones.
    this.roots=[g.camera,g.weapons.root,...g.enemies.list.map(e=>e.group),...g.signal.allies.map(e=>e.group)];
    if(g.rescueMode) this.roots.push(g.rescue.group);
    if(g.signalMode) this.roots.push(g.signal.field.root);
    if(g.manifest.group.visible) this.roots.push(g.manifest.group);
    this.hero=g.player.avatar.update(0).root;
    this.roots.push(this.hero);
    for(const root of this.roots) root.traverse(node=>this.nodes.push(node));
  }

  at(i) { return this.frames[(this.head-this.count+i+capacity)%capacity]; }
  get end() { return this.count ? this.at(this.count-1).time : 0; }
  get startTime() { return this.count ? Math.max(this.at(0).time,this.end-seconds) : 0; }
  get duration() { return this.end-this.startTime; }

  event(time,kind,detail) {
    if(!this.recording) return;
    this.events.push({time,kind,...detail});
    if(this.events.length>1536) this.events.shift();
  }

  sound(time,kind,pos,local,value,amount) {
    if(!this.recording) return;
    // Keep frequent footsteps out of the hit-marker and tracer budget.
    const {x,y,z}=pos;
    this.sounds.push({time,kind,x,y,z,local,value,amount});
    if(this.sounds.length>2048) this.sounds.shift();
  }

  record(g,final=false) {
    const time=g.time;
    if(!this.recording || (!final && time+1e-7<this.next)) return;
    if(final) this.recording=false;
    this.next=Math.max(this.next+1/fps,time);
    const slot=this.count && this.end===time ? (this.head+capacity-1)%capacity : this.head;
    const frame=this.frames[slot]??={};
    if(slot===this.head) {
      this.head=(this.head+1)%capacity;
      this.count=Math.min(this.count+1,capacity);
    }
    const n=this.nodes.length*width;
    if(!frame.data || frame.data.length<n) frame.data=new Float32Array(n);
    for(let i=0;i<this.nodes.length;i++) storePose(this.nodes[i],frame.data,i*width);
    frame.time=time;
    frame.fov=g.camera.fov;
    frame.alive=g.player.alive;
    frame.height=g.player.body.height;
    frame.life=g.signalMode ? g.signal.deaths : 0;
    frame.hp=Math.ceil(g.player.health);
    frame.scope=g.weapons.scopeK;
    frame.flash=g.weapons.vmFlash.intensity;
    if(g.signalMode) frame.color=g.signal.field.glow.color.getHex();
    frame.drums=0;
    for(const d of g.map.drums) if(d.done) frame.drums|=1<<d.i;
    frame.clouds=g.grenades.clouds.length
      ? g.grenades.clouds.map(({x,cy,z,r,age})=>({x,cy,z,r,age})) : null;
    frame.items=g.grenades.list.length
      ? g.grenades.list.map(({mesh,type})=>{const data=new Float32Array(width);storePose(mesh,data,0);return {id:mesh.id,type,data};})
      : null;
    while(this.events.length && this.events[0].time<time-seconds-.5) this.events.shift();
    while(this.sounds.length && this.sounds[0].time<time-seconds-.5) this.sounds.shift();
  }

  sample(secondsIn,targets) {
    const time=Math.max(this.startTime,Math.min(this.startTime+secondsIn,this.end));
    let lo=0,hi=this.count;
    while(lo+1<hi) {
      const mid=(lo+hi)>>1;
      if(this.at(mid).time<=time+1e-7) lo=mid;
      else hi=mid;
    }
    const a=this.at(lo), b=this.at(Math.min(lo+1,this.count-1));
    const t=a===b || a.life!==b.life || a.alive!==b.alive ? 0 : Math.max(0,(time-a.time)/(b.time-a.time));
    for(let i=0;i<targets.length;i++) pose(targets[i],a.data,b.data,t,i*width);
    return {a,b,t,time};
  }

  item(item,mesh,{b,t}) {
    const next=b.items?.find(other=>other.id===item.id);
    pose(mesh,item.data,next?.data||item.data,t,0);
  }
}
