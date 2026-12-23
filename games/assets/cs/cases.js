import * as T from 'three';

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

export class Cases {
  constructor(scene,material) {
    const mesh=this.mesh=new T.InstancedMesh(caseGeometry(),material,capacity);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled=false;
    scene.add(mesh);
    this.pool=Array.from({length:capacity},()=>({
      pos:new T.Vector3(), velocity:new T.Vector3(), spin:new T.Quaternion(), scale:new T.Vector3(),
    }));
    this.dir=new T.Vector3();
    this.normal=new T.Vector3();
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

  eject(origin,orientation,velocity,weapon,audible,elapsed) {
    const c=this.pool[this.next];
    this.next=(this.next+1)%capacity;
    this.ejected=true;
    const pistol=weapon==='pistol', heavy=weapon==='sniper';
    const radius=heavy?.006:pistol?.0049:.0046;
    c.scale.set(radius,radius,heavy?.051:pistol?.019:.041);
    c.pos.copy(origin);
    c.velocity.set(1.45+Math.random()*.75,1.05+Math.random()*.65,.22+Math.random()*.53)
      .applyQuaternion(orientation).add(velocity);
    c.spin.copy(orientation);
    c.rate=18+Math.random()*17;
    c.heavy=heavy; c.audible=audible; c.chimes=0; c.last=-1;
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
    for(const c of this.pool) {
      if(c.age>=lifetime) continue;
      c.track??={keys:[segment(c,this.tick)],scale:c.scale.clone(),end:Infinity,port};
      c.track.last=this.tick;
      list.push(c.track);
    }
  }

  advance(c,map,sound,tick) {
    if (c.rest) {
      if (c.rest.maxY===c.supportHeight) return;
      c.rest=null; // A fuel drum collapsed under the case.
      if(c.track) c.track.keys.push(segment(c,tick-1));
    }
    const p=c.pos,v=c.velocity,d=this.dir, w=map.world;
    const radius=c.scale.x;
    c.spin.multiply(this.turn.setFromAxisAngle(tumble,c.rate*step));
    v.y-=gravity*step*.5;
    const length=v.length()*step;
    d.copy(v).normalize();
    const hit=w.raycast(p.x,p.y,p.z,d.x,d.y,d.z,length+1e-6);
    v.y-=gravity*step*.5;
    if (hit<0) {
      p.addScaledVector(d,length);
      if (p.y<-3) c.age=lifetime;
      return;
    }
    const {nx,ny,nz,col}=w.hit;
    const n=this.normal.set(nx,ny,nz);
    p.addScaledVector(d,hit).addScaledVector(n,radius+.0003);
    const speed=-v.dot(n);
    const mat=map.footMaterial({pos:p,groundCol:col});
    const soft=mat==='snow'||mat==='wood';
    if (c.audible && speed>.7 && c.chimes<2 && c.age-c.last>.08) {
      sound.shell(c.heavy,p,mat,Math.min(1,speed*.29)*(c.chimes?.45:1));
      c.chimes++; c.last=c.age;
    }
    v.addScaledVector(n,1.45*speed).multiplyScalar(soft?.39:.66);
    c.rate*=.55;
    if (ny>.56 && (speed<.85 || soft || c.rate<2)) {
      // Lay the long axis along the supporting face, including on a ramp.
      d.copy(zAxis).applyQuaternion(c.spin).projectOnPlane(n);
      if (d.lengthSq()<1e-6) d.set(1,0,0).projectOnPlane(n);
      c.spin.setFromUnitVectors(zAxis,d.normalize());
      c.rest=col; c.supportHeight=col.maxY;
      v.set(0,0,0);
    }
    if(c.track) c.track.keys.push(segment(c,tick));
  }

  update(dt,map,sound,still) {
    this.remainder+=dt;
    const ticks=Math.floor((this.remainder+1e-8)/step);
    this.remainder-=ticks*step;
    const mesh=this.mesh;
    mesh.count=0;
    for (const c of this.pool) {
      if (c.age>=lifetime) continue;
      // Use only completed ticks since the ejection port opened. Older
      // cases continue to advance on the shared 120 Hz replay clock.
      const start=c.firstStep==null ? 0 : Math.max(0,ticks-Math.floor((c.firstStep+1e-8)/step));
      c.firstStep=null;
      for (let i=start;i<ticks && c.age<lifetime;i++) {
        c.age+=step;
        const tick=this.tick+i+1;
        this.advance(c,map,sound,tick);
        if(c.track && c.age>=lifetime) c.track.end=tick;
      }
      if (still || c.age>=lifetime) continue;
      this.matrix.compose(c.pos,c.spin,c.scale);
      mesh.setMatrixAt(mesh.count++,this.matrix);
    }
    this.tick+=ticks;
    mesh.visible=mesh.count>0;
    if (mesh.visible) mesh.instanceMatrix.needsUpdate=true;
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
  const result={}, arc={...first,pos:port,velocity};
  const at=new T.Vector3(), prev=port.clone();
  if(world.sphereContact(port.x,port.y,port.z,path.scale.x,result)) return first;
  // Parameterise each segment over [0,1]. lineClear's endpoint margin
  // is longer than a typical case step. Keep the live hit record untouched.
  const blocked=(a,b)=>world.raycast(a.x,a.y,a.z,b.x-a.x,b.y-a.y,b.z-a.z,1,null,result)>=0;
  if(blocked(first.pos,port)) return first;
  for(let n=1;n<=ticks;n++) {
    flight(at,arc,n*step);
    if(blocked(prev,at)) return first;
    prev.copy(at);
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
  }

  seek({a,b,t},still,world=null) {
    const {mesh,pos,spin,turn,matrix}=this;
    mesh.count=0;
    mesh.visible=false;
    if(still || !a.brass?.length) return;
    const tick=T.MathUtils.lerp(a.brassTick,b.brassTick,t);
    for(const path of a.brass) {
      if(tick>=path.end) continue;
      const {keys}=path;
      let i=keys.length-1;
      while(i>0 && keys[i].tick>tick) i--;
      let k=keys[i];
      const next=keys[i+1];
      if(world && i===0 && path.port) {
        let entry=this.launches.get(path);
        if(!entry || entry.drums!==a.drums) {
          entry={drums:a.drums,key:worldLaunch(path,world)};
          this.launches.set(path,entry);
        }
        k=entry.key;
      }
      // In the contact tick use the resolved hit, not a full step that
      // could carry a fast casing to the far side of a thin railing.
      const contact=next && tick>next.tick-1;
      const dt=((contact ? next.tick-1 : tick)-k.tick)*step;
      flight(pos,k,dt);
      spin.copy(k.spin);
      if(k.velocity) spin.multiply(turn.setFromAxisAngle(tumble,k.rate*dt));
      if(contact) {
        const blend=tick-next.tick+1;
        pos.lerp(next.pos,blend);
        spin.slerp(next.spin,blend);
      }
      mesh.setMatrixAt(mesh.count++,matrix.compose(pos,spin,path.scale));
    }
    mesh.visible=mesh.count>0;
    if(mesh.visible) mesh.instanceMatrix.needsUpdate=true;
  }
}
