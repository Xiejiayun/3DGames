import * as T from 'three';
import { caseSweep, placeCase, casePlane, edgeMotion, guardTurn, settleSeam } from './case-contact.js';
import { BOLT_BEATS } from './weapon-action.js';

const lifetime=5, gravity=9.81, step=1/120, capacity=32;
const zAxis=new T.Vector3(0,0,1);
const tumble=new T.Vector3(.91,.23,.35).normalize();

function caseGeometry() {
  // A recessed mouth and the raised rim above the base catch the light
  // while the case spins. Length and radius are scaled per weapon.
  const profile=[[0,-.5],[1,-.5],[1,-.44],[.84,-.44],[.84,-.38],[1,-.35],
    [.96,.34],[.82,.42],[.82,.5],[.65,.5],[.65,.26],[0,.26]];
  return new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),8).rotateX(Math.PI/2);
}

function sizeCase(scale,weapon) {
  const heavy=weapon==='sniper',pistol=weapon==='pistol';
  const radius=heavy ? .006 : pistol ? .0049 : .0046;
  scale.set(radius,radius,heavy ? .051 : pistol ? .019 : .041);
}

function trackCase(c,tick,port=null) {
  return {keys:[segment(c,tick)],scale:c.scale.clone(),end:Infinity,port};
}

export class Cases {
  constructor(scene,material,geometry=caseGeometry()) {
    const mesh=this.mesh=new T.InstancedMesh(geometry,material,capacity);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled=false;
    scene.add(mesh);
    this.pool=Array.from({length:capacity},()=>({
      pos:new T.Vector3(), velocity:new T.Vector3(), spin:new T.Quaternion(), scale:new T.Vector3(),
    }));
    this.dir=new T.Vector3();
    this.normal=new T.Vector3();
    this.previous=new T.Vector3();
    this.before=new T.Quaternion();
    this.axis=new T.Vector3();
    this.turn=new T.Quaternion();
    this.matrix=new T.Matrix4();
    this.tick=0;
    this.reset();
  }

  reset() {
    this.next=0;
    this.ejected=false;
    this.remainder=0;
    this.mesh.visible=false;
    this.mesh.count=0;
    for (const c of this.pool) { c.age=lifetime; c.rest=null; c.track=null; }
  }

  eject(origin,orientation,velocity,weapon,audible,elapsed,random=Math.random) {
    const c=this.pool[this.next];
    this.next=(this.next+1)%capacity;
    this.ejected=true;
    sizeCase(c.scale,weapon);
    c.field=false;
    c.pos.copy(origin);
    c.velocity.set(1.45+random()*.75,1.05+random()*.65,.22+random()*.53)
      .applyQuaternion(orientation).add(velocity);
    c.spin.copy(orientation);
    c.rate=18+random()*17;
    c.heavy=weapon==='sniper'; c.audible=audible; c.chimes=0; c.last=-1;
    c.firstStep=elapsed;
    c.age=0; c.rest=null; c.track=null;
    return c;
  }

  // Each recording frame owns its list of visible cases. Successive
  // frames share a path until a pool slot is reused or the round resets.
  capture(frame,port=null) {
    this.ejected=false;
    const list=frame.brass??=[];
    list.length=0;
    frame.brassTick=this.tick;
    frame.brassTime=this.tick+Math.max(0,this.remainder)/step;
    for(const c of this.pool) {
      if(c.age>=lifetime) continue;
      c.track??=trackCase(c,this.tick,port);
      c.track.clock??=frame.brassTime;
      c.track.last=this.tick;
      list.push(c.track);
    }
  }

  // The solid pier extends a metre beyond the play area. Only a
  // descending parabola outside that face can enter the harbour.
  sink(c,map,sound,tick,dt,lag) {
    const p=c.pos,v=c.velocity,y=map.water.position.y;
    const fall=p.y-y,down=-v.y;
    if(fall<=0 || fall>dt*(down+.5*gravity*dt)) return false;
    const t=Math.min(dt,2*fall/(Math.sqrt(down*down+2*gravity*fall)+down));
    const z=p.z+v.z*t;
    if(z<=map.bounds.maxZ+1) return false;
    const contact=this.previous.set(p.x+v.x*t,y,z);
    const spin=this.before.copy(c.spin).multiply(this.turn.setFromAxisAngle(tumble,c.rate*t));
    if(caseSweep(map.world,p,contact,c.spin,spin,c.scale)) return false;
    p.copy(contact);c.spin.copy(spin);
    v.y-=gravity*t;
    c.age=lifetime;
    if(c.track) {
      c.track.end=tick+t/step;
      c.track.keys.push({...segment(c,c.track.end),water:true});
    }
    const delay=lag+dt-t;
    this.onWater?.(p,v,c.scale.z,delay);
    if(c.audible) sound.splash(p,false,delay,c.scale.z);
    return true;
  }

  advance(c,map,sound,tick,lag) {
    if (c.rest) {
      if (c.rest.maxY===c.supportHeight) return;
      c.rest=null; // A fuel drum collapsed under the case.
      if(c.track) c.track.keys.push(segment(c,tick-1));
    }
    const p=c.pos,v=c.velocity,d=this.dir,w=map.world;
    if(p.y<0 && map.key==='pier' && map.water && this.sink(c,map,sound,tick-1,step,lag)) return;
    const from=this.previous.copy(p),before=this.before.copy(c.spin);
    c.spin.multiply(this.turn.setFromAxisAngle(tumble,c.rate*step));
    v.y-=gravity*step*.5;
    p.addScaledVector(v,step);
    v.y-=gravity*step*.5;
    let hit=caseSweep(w,from,p,before,c.spin,c.scale);
    if(!hit) {
      if(p.y<-3) c.age=lifetime;
      return;
    }
    const planes=[];
    let support;
    for(let i=0;hit && i<6;i++) {
      const {nx,ny,nz,col}=hit;
      const n=this.normal.set(nx,ny,nz);
      const speed=Math.max(0,-v.dot(n));
      // A grazing side contact must still let gravity slide the case down.
      if(!i && (ny || speed>.2)) p.lerpVectors(from,p,hit.time);
      const mat=map.footMaterial({pos:p,groundCol:col});
      const soft=mat==='snow'||mat==='wood';
      if(c.audible && speed>.7 && c.chimes<(c.field?1:2) && c.age-c.last>.08) {
        const gain=c.field ? .55 : c.chimes ? .45 : 1;
        sound.shell(c.heavy,p,mat,Math.min(1,speed*.29)*gain,undefined,lag);
        c.chimes++;c.last=c.age;
      }
      v.addScaledVector(n,1.45*speed).multiplyScalar(soft?.39:.66);
      c.rate*=.55;
      const settle=ny>.56 && (speed<.85 || soft || c.rate<2);
      const seam=settle && support && settleSeam(p,c.spin,c.scale,support.plane,hit);
      const edge=settle && !seam && edgeMotion(d,p,col,w,c.spin,c.scale);
      if(edge) c.rest=null;
      if(seam) {
        c.rest=col.kind===1 ? support.col : col;
        c.supportHeight=c.rest.maxY;
        v.set(0,0,0);
      } else if(edge==='slot') {
        // In a very tight channel keep the downward component without
        // kicking the case from one side of the gap to the other.
        v.addScaledVector(d,-v.dot(d));
        v.y=Math.min(0,v.y);
        c.rate=0;
      } else if(edge) {
        // Leave enough tangential speed to roll over a narrow metal lip.
        const slip=Math.max(0,.32-v.dot(d));
        v.addScaledVector(d,slip);
        v.y=Math.max(v.y,.115);
        p.addScaledVector(d,step*slip*.5);
      } else if(settle) {
        d.copy(zAxis).applyQuaternion(c.spin).projectOnPlane(n);
        if(d.lengthSq()<1e-6) d.set(1,0,0).projectOnPlane(n);
        // Only tip the case down onto its support. Rebuilding this
        // orientation from scratch adds an arbitrary twist in slow motion.
        const longAxis=this.axis.copy(zAxis).applyQuaternion(c.spin);
        c.spin.premultiply(this.turn.setFromUnitVectors(longAxis,d.normalize()));
        c.rest=col;c.supportHeight=col.maxY;
        v.set(0,0,0);
      }
      const plane=casePlane(hit,planes,c.scale);
      if(!seam) placeCase(p,c.spin,c.scale,plane,c.rest===col);
      if(ny>.56) support={col,plane};
      planes.push(plane);
      hit=caseSweep(w,from,p,before,c.spin,c.scale,c.rest ? 0 : undefined);
    }
    if(c.track) {
      if(c.rest || planes.length>1 || c.rate<2) guardTurn(w,from,p,before,c.spin,c.scale,planes);
      c.track.keys.push({...segment(c,tick),planes});
    }
  }

  update(dt,map,sound,still) {
    this.simulate(dt,map,sound);
    this.draw(still);
  }

  simulate(dt,map,sound) {
    this.remainder+=dt;
    const ticks=Math.floor((this.remainder+1e-8)/step);
    this.remainder-=ticks*step;
    for (const c of this.pool) {
      if (c.age>=lifetime) continue;
      // Use only completed ticks since the ejection port opened. Older
      // cases continue to advance on the shared 120 Hz replay clock.
      const start=c.firstStep==null ? 0 : Math.max(0,ticks-Math.floor((c.firstStep+1e-8)/step));
      c.firstStep=null;
      for (let i=start;i<ticks && c.age<lifetime;i++) {
        c.age+=step;
        const tick=this.tick+i+1;
        // A slow display frame may contain several contact ticks.
        const lag=Math.max(0,(ticks-i-1)*step+this.remainder);
        this.advance(c,map,sound,tick,lag);
        if(c.track && c.age>=lifetime) c.track.end=Math.min(c.track.end,tick);
      }
      // Water contact can fall in the remaining fraction of a tick.
      // Resolve it before the next frame can reuse this pool slot.
      if(this.remainder>0 && c.age<lifetime && !c.rest && c.pos.y<0 && map.key==='pier' && map.water)
        this.sink(c,map,sound,this.tick+ticks,this.remainder,0);
    }
    this.tick+=ticks;
  }

  draw(still) {
    const mesh=this.mesh;
    mesh.count=0;
    if(!still) for(const c of this.pool) {
      if(c.age>=lifetime) continue;
      this.matrix.compose(c.pos,c.spin,c.scale);
      mesh.setMatrixAt(mesh.count++,this.matrix);
    }
    mesh.visible=mesh.count>0;
    if (mesh.visible) mesh.instanceMatrix.needsUpdate=true;
  }
}

// Other weapons use their own pool so a patrol burst cannot evict the
// player's cases. Sample the posed gun after each actor has animated.
export class FieldCases extends Cases {
  constructor(scene,material) {
    super(scene,material);
    this.origin=new T.Vector3();
    this.orientation=new T.Quaternion();
    this.size=new T.Vector3();
    this.random=()=>((this.seed=Math.imul(this.seed,1664525)+1013904223>>>0)/4294967296);
  }

  reset() {
    super.reset();
    this.pending=[];
    this.ejections=new WeakMap();
    this.seed=74659;
  }

  shot(actor,time) {
    const heavy=actor.role==='sniper';
    this.pending.push({actor,heavy,at:time+(heavy ? BOLT_BEATS[1] : 0),audible:heavy || actor.mag%2===0 || actor.mag===1});
  }

  update(dt,map,sound,still,time) {
    // The old cases are still in flight until the new shots arrive.
    this.simulate(dt,map,sound);
    const tick=this.tick,clock=tick+Math.max(0,this.remainder)/step;
    let count=0;
    for(const shot of this.pending) {
      const {actor,heavy,at,audible}=shot;
      if(heavy && !actor.alive) continue;
      if(time<at-1e-7) { this.pending[count++]=shot; continue; }
      const {gun,support}=actor.rig;
      if(!gun.visible || !support.parts.eject) continue;
      const pos=gun.localToWorld(this.origin.fromArray(support.parts.eject));
      const spin=gun.getWorldQuaternion(this.orientation).normalize();
      sizeCase(this.size,heavy ? 'sniper' : 'ar');
      if(caseSweep(map.world,pos,pos,spin,spin,this.size,0)) continue;
      const old=this.pool[this.next];
      if(old.track) old.track.until=time;
      const c=this.eject(pos,spin,actor.body.vel,heavy ? 'sniper' : 'ar',audible,null,this.random);
      this.ejections.set(actor,time);
      c.field=true;
      c.track=trackCase(c,tick);
      c.track.born=time;
      c.track.clock=clock;
    }
    this.pending.length=count;
    this.draw(still);
  }
}

// A flying case follows an exact parabola between 120 Hz contacts. Record
// a new segment only when that motion changes, independent of the 20 Hz
// pose rate. No scene objects or collision handles enter the recording.
function segment(c,tick) {
  return {tick,pos:c.pos.clone(),spin:c.spin.clone(),rate:c.rate,
    velocity:c.rest ? null : c.velocity.clone()};
}

function flight(pos,key,dt) {
  pos.copy(key.pos);
  if(key.velocity) {
    pos.addScaledVector(key.velocity,dt);
    pos.y-=gravity*dt*dt*.5;
  }
}

// The first-person weapon uses its own camera. For a shoulder view, find
// a launch from the posed model to the same first impact at the same time.
// Reject a blocked arc or an implausible correction at very close range.
function worldLaunch(path,world) {
  const {port,keys}=path, [first,hit]=keys;
  if(!port || !first.velocity) return first;
  const ticks=(hit?.tick??path.last)-first.tick;
  const duration=ticks*step, velocity=first.velocity.clone();
  if(hit) {
    if(!ticks) return first;
    velocity.subVectors(hit.pos,port).divideScalar(duration);
    velocity.y+=gravity*duration*.5;
    if(velocity.distanceTo(first.velocity)>3) return first;
  }
  // Check the full turning rim on the corrected arc, including at the
  // shoulder port itself. Do not replace the gameplay world's hit record.
  const arc={...first,pos:port,velocity};
  const at=new T.Vector3(),prev=port.clone();
  const spin=new T.Quaternion(),before=first.spin.clone(),turn=new T.Quaternion();
  if(caseSweep(world,first.pos,port,before,before,path.scale,0)) return first;
  for(let i=1;i<=Math.ceil(ticks);i++) {
    const n=Math.min(i,ticks);
    flight(at,arc,n*step);
    if(hit && n===ticks) spin.copy(hit.spin);
    else spin.copy(first.spin).multiply(turn.setFromAxisAngle(tumble,first.rate*n*step));
    if(caseSweep(world,prev,at,before,spin,path.scale,0)) return first;
    prev.copy(at);before.copy(spin);
  }
  return arc;
}

export class CaseReplay {
  constructor(scene,source) {
    // The live and replay meshes share geometry and material, never matrices.
    this.mesh=new T.InstancedMesh(source.geometry,source.material,capacity);
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.mesh.frustumCulled=false;
    this.mesh.visible=false;
    scene.add(this.mesh);
    this.pos=new T.Vector3();
    this.spin=new T.Quaternion();
    this.turn=new T.Quaternion();
    this.matrix=new T.Matrix4();
    this.launches=new WeakMap();
    this.active=[];
  }

  // A group of actors can fire more often than the recorder samples a
  // pose. Bring in new paths between frames without pinning every shot.
  seekField({a,b,time,fraction},still) {
    const left=a.fieldCases,right=b.fieldCases;
    const paths=this.active;
    paths.length=0;
    if(!still) {
      for(const path of left.brass) if(path.until==null || time<path.until-1e-7) paths.push(path);
      if(a!==b) for(const path of right.brass) {
        if(path.born>a.time+1e-7 && path.born<=time+1e-7) paths.push(path);
      }
    }
    this.seek({a:left,b:right,t:fraction},still,null,paths);
  }

  seek({a,b,t,fraction=t},still,world=null,paths=a.brass) {
    const {mesh,pos,spin,turn,matrix}=this;
    mesh.count=0;
    mesh.visible=false;
    if(still || !paths?.length) return;
    const clock=T.MathUtils.lerp(a.brassTime,b.brassTime,fraction);
    for(const path of paths) {
      if(clock+1e-7>=path.end) continue;
      const {keys}=path;
      let i=keys.length-1;
      while(i>0 && keys[i].tick>clock+1e-7) i--;
      let k=keys[i];
      const next=keys[i+1];
      // Live snapshots show whole ticks, while the chime plays on the
      // precise contact between them. Interpolate up to each bounce and
      // away from it separately, retaining the original sampled poses.
      const start=i===0 ? path.clock??k.tick : k.tick;
      // A water contact ends between ticks. Evaluate its final arc
      // continuously, even across a display sample just before it.
      const water=next?.water;
      const from=water ? start : Math.max(start,a.brassTime);
      const to=next && (water || next.tick<=b.brassTick) ? next.tick : b.brassTime;
      const lo=water ? k.tick : Math.max(a.brassTick,k.tick);
      const hi=water ? next.tick : Math.min(b.brassTick,next?.tick??Infinity);
      const tick=to>from ? T.MathUtils.lerp(lo,hi,T.MathUtils.clamp((clock-from)/(to-from),0,1)) : lo;
      if(world && i===0 && path.port) {
        let entry=this.launches.get(path);
        const end=keys[1]?.tick??path.last;
        if(!entry || entry.drums!==a.drums || entry.end!==end) {
          entry={drums:a.drums,end,key:worldLaunch(path,world)};
          this.launches.set(path,entry);
        }
        k=entry.key;
      }
      // In the contact tick use the resolved hit, not a full step that
      // could carry a fast casing to the far side of a thin railing.
      const contact=next && !next.water && tick>next.tick-1;
      const dt=((contact ? next.tick-1 : tick)-k.tick)*step;
      flight(pos,k,dt);
      spin.copy(k.spin);
      if(k.velocity) spin.multiply(turn.setFromAxisAngle(tumble,k.rate*dt));
      if(contact) {
        const blend=tick-next.tick+1;
        pos.lerp(next.pos,blend);
        spin.slerp(next.spin,blend);
        if(next.planes) for(const plane of next.planes) placeCase(pos,spin,path.scale,plane);
      }
      mesh.setMatrixAt(mesh.count++,matrix.compose(pos,spin,path.scale));
    }
    mesh.visible=mesh.count>0;
    if(mesh.visible) mesh.instanceMatrix.needsUpdate=true;
  }
}
