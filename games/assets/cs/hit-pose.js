import { MathUtils } from 'three';

// Signed distance of the hit from the centre line of the target.
export function hitTwist(center,point,dx,dz) {
  return (point.z-center.z)*dx-(point.x-center.x)*dz;
}

// A near miss must actually pass the shoulders in open space. Neither
// end of a stopped shot nor the section inside a penetrated panel counts.
export function reactToPass(game,actors,origin,dx,dy,dz,end,victim,entry,exit) {
  for(const e of actors) {
    if(e===victim || !e.alive || e.shield>0) continue;
    const p=e.body.pos,shoulder=p.y+1.4-.4*e.kneelK;
    const t=(p.x-origin.x)*dx+(shoulder-origin.y)*dy+(p.z-origin.z)*dz;
    if(t<=0 || t>=end || (entry && t>=entry.t && t<=exit.t)) continue;
    const x=origin.x+dx*t,y=origin.y+dy*t,z=origin.z+dz*t;
    if((p.x-x)**2+(shoulder-y)**2+(p.z-z)**2>=1.1**2) continue;
    if(!game.world.lineClear(x,y,z,p.x,shoulder,p.z)) continue;
    e.flinch=Math.min(1,e.flinch+.3);
    e.hitPose.pass(game.time);
  }
}

const limit=(x,max)=>Math.max(-max,Math.min(max,x));
const pulse=(t,peak,end)=>{
  if(t<=0 || t>=end) return 0;
  const k=t<peak ? t/peak : (end-t)/(end-peak);
  return k*k*(3-2*k);
};

// The AI handles its own aim penalty. Sample impulses by simulation
// time so multiple traces on the same frame see the same body pose.
export class HitPose {
  constructor() {
    this.events=[];
    this.reset();
  }

  reset() {
    this.events.length=0;
    this.near=-1;
    this.last=-1;
  }

  pass(time) {
    this.last=time;
    // Stay low through a burst instead of resetting the neck on every round.
    if(time-this.near>.2) this.near=time;
    else if(time-this.near>.046) this.near=time-.046;
  }

  strike(time,damage,dx=0,dz=0,zone='body',twist=0) {
    if(!(damage>0)) return;
    this.last=time;
    const scale=Math.min(1.25,Math.sqrt(damage/32));
    const length=Math.hypot(dx,dz);
    const k=scale/Math.max(.1,length);
    // Store the impulse in world space. Turning to face the attacker
    // should not carry the direction of the hit around with the chest.
    if(this.events.length===8) this.events.shift();
    this.events.push({time,x:dx*k,z:dz*k,scale,twist:limit(twist,.25)*scale,zone});
  }

  sample(time,reduced) {
    while(this.events.length && time-this.events[0].time>=.36) this.events.shift();
    if(!this.events.length && time-this.near>=.2) return null;
    let x=0,z=0,nx=0,nz=0,twist=0,dip=0;
    for(const ev of this.events) {
      const t=time-ev.time,head=ev.zone==='head',leg=ev.zone==='legs',blast=ev.zone==='blast';
      const bend=pulse(t,blast ? .094 : .067,blast ? .36 : .285);
      const lean=bend*(leg ? .043 : blast ? .132 : .092);
      x+=ev.x*lean; z+=ev.z*lean;
      // A direct helmet hit leads the shoulders. Otherwise the head
      // briefly lags the vest, then catches up during recovery.
      const neck=head ? .147*pulse(t,.046,.23) : .055*(pulse(t,.114,.31)-bend);
      nx+=ev.x*neck; nz+=ev.z*neck;
      twist+=ev.twist*bend*.45;
      if(leg || blast) dip+=(leg ? .056 : .03)*ev.scale*pulse(t,.091,.35);
    }
    const gain=reduced ? .32 : 1;
    const amount=gain/Math.max(1,Math.hypot(x,z)/.155);
    const neck=gain/Math.max(1,Math.hypot(nx,nz)/.18);
    this.x=x*amount;this.z=z*amount;
    this.neckX=nx*neck;this.neckZ=nz*neck;
    this.twist=limit(twist,.125)*gain;
    this.dip=Math.min(.07,dip)*gain;
    this.duck=.045*pulse(time-this.near,.046,.2)*gain;
    return this;
  }

  apply(rig,weight) {
    const {root,hips,spine,arms,head,cover}=rig;
    // Allow just the neck to give when the rifle is braced against
    // cover. A sideways roll otherwise sweeps a raised muzzle into it.
    let gap=Infinity;
    for(let i=0;i<cover.count;i++) gap=Math.min(gap,cover.faces[i].d);
    const free=MathUtils.smoothstep(gap/root.scale.x,.47,1.46);
    const yaw=root.rotation.y+hips.rotation.y+spine.rotation.y;
    const sn=Math.sin(yaw),cs=Math.cos(yaw);
    const pitch=(this.x*sn+this.z*cs-this.duck)*weight;
    const roll=(this.z*sn-this.x*cs)*weight;
    const turn=this.twist*weight*free;
    spine.rotation.x+=pitch*free; spine.rotation.y+=turn; spine.rotation.z+=roll*free;
    head.rotation.x+=(this.neckX*sn+this.neckZ*cs-this.duck)*weight+pitch*(1-free)*.7;
    head.rotation.z+=(this.neckZ*sn-this.neckX*cs)*weight+roll*(1-free)*.7;
    head.rotation.y-=turn*.4;
    // Keep the stock against the shoulder while the hands steady the sights.
    arms.rotation.x-=pitch*.64*free;
    arms.rotation.y-=turn*.65;
    arms.rotation.z-=roll*.42*free;
  }
}
