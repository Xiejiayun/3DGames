import * as T from 'three';
import { BLAST } from './blast-warnings.js';
import { SMOKE } from './smoke.js';
import { THROW_STEP } from './grenade-flight.js';

const {clamp,smoothstep}=T.MathUtils;
const overhead=Math.PI/2-.003, rate=1/THROW_STEP;
const count=21;
const slots=Math.ceil((SMOKE.timeout+SMOKE.grow)*rate)+2;

// Build the same orbit when playing, rewinding, or landing directly
// on a ricochet. Angles depend on the recorded path, never the last frame.
export class FlightCamera {
  constructor() {
    this.view=new T.PerspectiveCamera(62,1,.024,1500);
    this.view.rotation.order='YXZ';
    this.target=new T.Vector3();
    this.samples=[];
    this.contact={};
    this.room=new Float64Array(slots);
    this.pitch=new Float64Array(slots);
    this.raw=new Float64Array(slots);
    this.back=new Uint8Array(slots*count);
    this.cost=new Float64Array(count);
    this.next=new Float64Array(count);
    this.angles=new Float64Array(count);
  }

  // A drag changes the view, never the recorded arc. Cache a small
  // set of candidate colliders for each physics tick until cover changes.
  prepare() {
    for(let i=this.begin;i<=this.end;i++) {
      const sample=this.samples[i]??={pos:new T.Vector3(),near:[],above:[],far:[],upper:[]};
      const {pos,near,above,far,upper}=sample;
      this.flight.position(pos,i/rate);
      const {x,y,z}=pos;
      const t=i/rate;
      const pull=this.smoke ? 4.4*smoothstep(t-(this.flight.opened??SMOKE.timeout),0,SMOKE.grow) :
        1.6*smoothstep(t,BLAST.frag.fuse-.75,BLAST.frag.fuse);
      sample.limit=3.3+pull;
      const reach=sample.limit+.08;
      near.length=above.length=far.length=upper.length=0;
      for(const c of this.world._query(x-reach,z-reach,x+reach,z+reach)) {
        if(c.noRay) continue;
        const dx=Math.max(0,x-c.maxX,c.minX-x),dy=Math.max(0,y-c.maxY,c.minY-y),dz=Math.max(0,z-c.maxZ,c.minZ-z);
        const d2=dx*dx+dy*dy+dz*dz;
        if(d2<.99**2) near.push(c);
        if(d2<reach*reach) far.push(c);
        if(c.maxY<y-.076) continue;
        if(d2<.99**2) above.push(c);
        if(d2<reach*reach) upper.push(c);
      }
    }
  }

  // Overlapping spheres enclose the near plane even on an ultrawide
  // display. The centre of a resting grenade is 8.5 cm off the ground.
  distance(p,pitch,limit,cols) {
    if(cols && !cols.length) return limit;
    const c=Math.cos(pitch),x=this.sx*c,y=Math.sin(pitch),z=this.sz*c;
    for(let d=.1;d<limit+.1;d+=.1) {
      const n=Math.min(limit,d);
      if(!this.world.sphereContact(p.x+n*x,p.y+n*y,p.z+n*z,.076,this.contact,cols)) continue;
      return d-.1;
    }
    return limit;
  }

  elevations(tilt) {
    const {angles,back,samples,raw,begin,end}=this;
    // The preferred path is also the least costly path in open space.
    let i=begin;
    while(i<=end && this.distance(samples[i].pos,tilt,.9,samples[i].above)>=.9) i++;
    if(i>end) {raw.fill(tilt);return;}
    for(let k=0;k<count;k++) angles[k]=(2*k/(count-1)-1)*overhead;
    const normal=Math.round((tilt/overhead+1)*(count-1)*.5);
    angles[normal]=tilt;
    // Choose a continuous sequence of elevations, favouring the user's
    // requested tilt. Only the vertical axis changes near a wall.
    let {cost,next}=this, best=normal;
    cost.fill(0);
    for(let i=begin;i<=end;i++) {
      const {pos,near,above}=samples[i];
      for(let k=0;k<count;k++) {
        const angle=angles[k];
        const d=this.distance(pos,angle,.9,angle>=0?above:near);
        let low=Infinity,parent=k;
        for(let j=0;j<count;j++) {
          const diff=angles[j]-angle;
          const score=cost[j]+210*diff*diff;
          if(score<low) {low=score;parent=j;}
        }
        const penalty=d<.3 ? 1200*(.33-d) : d<.55 ? 50*(.55-d) : (.9-d)*4;
        next[k]=low+penalty+(angle-tilt)**2;
        back[i*count+k]=parent;
        if(k===0 || next[k]<next[best]) best=k;
      }
      const last=cost;cost=next;next=last;
    }
    for(let i=end;i>=begin;i--) {
      raw[i]=angles[best];
      best=back[i*count+best];
    }
  }

  plan(tilt) {
    this.elevations(tilt);
    const {samples,raw,pitch,room,begin,end}=this;
    // Round the transitions between adjacent inclines only while
    // there is room. Start pulling in before a low lintel.
    const speed=9/rate;
    for(let i=begin;i<=end;i++) {
      const {pos,limit,far,upper}=samples[i];
      let sum=0,weight=0;
      for(let j=Math.max(begin,i-10);j<=Math.min(end,i+10);j++) {
        const w=11-Math.abs(i-j);
        sum+=raw[j]*w;weight+=w;
      }
      pitch[i]=sum/weight;
      let d=this.distance(pos,pitch[i],limit,pitch[i]>=0 ? upper : far);
      // Shorten the smoothing window gradually if it would cut
      // through a corner between two valid elevations.
      if(d<.55) {
        const wanted=pitch[i];
        for(let j=1;j<=4 && d<.55;j++) {
          const trial=wanted+(raw[i]-wanted)*j/4;
          const clearance=this.distance(pos,trial,limit,far);
          if(clearance>d) {d=clearance;pitch[i]=trial;}
        }
      }
      // A long arm turns a small tilt into a fast sideways camera move.
      if(i>begin) d=Math.min(d,.16/Math.max(.001,Math.abs(pitch[i]-pitch[i-1])));
      room[i]=Math.max(.56,i>begin ? Math.min(d,room[i-1]+speed) : d);
    }
    for(let i=end-1;i>=begin;i--) room[i]=Math.min(room[i],room[i+1]+speed);
  }

  frame(camera,world,{a,time},{projectile,yaw,pitch}) {
    const {flight,launch,stop,type}=projectile;
    const first=flight.keys[0],angle=Math.atan2(-first.vx,-first.vz)+.28+yaw;
    const smoke=type==='smoke';
    const duration=smoke ? (flight.opened??SMOKE.timeout)+SMOKE.grow : BLAST.frag.fuse;
    const age=Math.max(0,Math.min(time,stop)-launch);
    const {view,target}=this;
    const changed=projectile!==this.shot || world!==this.world || a.drums!==this.mask;
    if(changed || angle!==this.angle || pitch!==this.input) {
      this.shot=projectile;
      this.world=world;this.flight=flight;this.angle=angle;
      this.sx=Math.sin(angle);this.sz=Math.cos(angle);
      this.mask=a.drums;this.smoke=smoke;this.input=pitch;
      // Each clip owns its limits even when two clips share one flight.
      const until=(projectile.until??Infinity)-launch;
      this.end=Math.min(slots-1,Math.floor(rate*(Math.min(until,flight.end,duration)+1e-9)));
      this.begin=clamp(Math.floor(rate*((projectile.from??launch)-launch+1e-9)),0,this.end);
      if(changed) this.prepare();
      this.plan(clamp(.46+pitch,.025,1.32));
    }
    const i=clamp(Math.floor((age+1e-9)*rate),this.begin,this.end);
    flight.position(target,age);
    let tilt=this.pitch[i],length=this.distance(target,tilt,this.room[i]);
    if(length<.3) {
      const other=this.distance(target,this.raw[i],.55);
      if(other>length) {tilt=this.raw[i];length=other;}
    }
    if(length<.24 || world.sphereContact(target.x,target.y,target.z,.076,this.contact)) return camera;
    view.aspect=camera.aspect;
    view.near=Math.min(.028,.084/Math.hypot(view.aspect,1));
    view.updateProjectionMatrix();
    const c=Math.cos(tilt);
    view.position.set(this.sx*c,Math.sin(tilt),this.sz*c).multiplyScalar(length).add(target);
    view.lookAt(target);
    view.updateMatrixWorld();
    return view;
  }
}
