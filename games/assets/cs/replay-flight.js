import * as T from 'three';
import { SMOKE } from './smoke.js';

// Adding the launch time then subtracting it can move a 120 Hz tick
// just below the half-centisecond boundary (for example 0.725 s).
export function flightSeconds(age) {
  return (Math.round(age*100+1e-7)/100).toFixed(2);
}

// Index existing flight paths once per clip. A throw may have begun
// before the oldest retained pose or finish outside the highlight.
export function recordedThrows(track) {
  const entries=[],seen=new Set();
  const begin=track.startTime, end=track.end;
  for(let i=0;i<track.count;i++) {
    const frame=track.at(i);
    if(!frame.items) continue;
    for(const {flight,type,age} of frame.items) {
      if(seen.has(flight)) continue;
      seen.add(flight);
      const launch=frame.time-age;
      // A downward practice toss can peak before the next recorded
      // character pose. Its 120 Hz path starts at the release itself.
      const from=Math.max(begin,flight.training ? launch : frame.time);
      const limit=type==='smoke' ? (flight.opened??SMOKE.timeout)+SMOKE.grow : Infinity;
      const stop=launch+Math.min(flight.end,limit);
      // A lingering cloud can live much longer than its throw.
      if(stop<=from || from>end) continue;
      entries.push({flight,type,launch,from,stop,until:Math.min(stop+.65,end)});
    }
  }
  return entries.sort((a,b)=>a.launch-b.launch);
}

// A short history in world space. Sample only completed ticks, never
// a future bounce or an off-screen section of an earlier replay clip.
export class FlightTrace {
  constructor(scene) {
    const paint=new T.MeshBasicMaterial({transparent:true,opacity:.88,toneMapped:false,depthWrite:false});
    this.mesh=new T.InstancedMesh(new T.SphereGeometry(1,7,5),paint,32);
    this.mesh.visible=false;
    this.mesh.frustumCulled=false;
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.matrix=new T.Matrix4();
    this.cursor=new T.Vector3();
    this.last=new T.Vector3();
    scene.add(this.mesh);
  }

  dot(p,scale) {
    if(this.mesh.count>=this.mesh.instanceMatrix.count) return;
    this.mesh.setMatrixAt(this.mesh.count++,this.matrix.makeScale(scale,scale,scale).setPosition(p.x,p.y,p.z));
  }

  practice(item,delta,eye) {
    if(!item?.flight.training || item.age+delta>=item.flight.end-1e-9) {
      this.mesh.visible=false;
      return;
    }
    this.show({flight:item.flight,type:item.type,launch:0,from:0,stop:item.flight.end},item.age+delta,eye);
  }

  show({flight,launch,from,stop,type},time,eye) {
    const {mesh,cursor,last}=this;
    const age=time-launch, limit=Math.min(stop,time)-launch;
    const begin=Math.max(from-launch,age-.5);
    mesh.count=0;
    mesh.material.color.setHex(flight.training?0x8bf6ff:type==='smoke'?0x68e8ff:0xffd273);
    flight.position(last,limit);
    for(let i=Math.floor((limit+1e-9)*30);i/30>=begin;i--) {
      const t=i/30;
      flight.position(cursor,t);
      if(last.distanceToSquared(cursor)<.16**2) continue;
      const size=Math.min(flight.training?.095:.032,.005*cursor.distanceTo(eye));
      this.dot(cursor,size*(1-1.7*(age-t)));
      last.copy(cursor);
    }
    for(const point of flight.bounces) {
      if(point.age<begin || point.age>limit+1e-9) continue;
      this.dot(point,Math.min(flight.training?.14:.052,.012*eye.distanceTo(point)));
    }
    mesh.visible=mesh.count>0;
    if(mesh.visible) mesh.instanceMatrix.needsUpdate=true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}

// Use the clock, never the direction of playback, to pick a canister.
// An explicit selection takes precedence while two flights overlap.
export class ThrowTrack {
  constructor(track) {
    this.entries=recordedThrows(track);
    this.picked=null;
  }

  at(time) {
    const inFlight=it=>it.from<=time+1e-7 && it.until>=time-1e-7;
    if(this.picked && inFlight(this.picked)) return this.picked;
    return this.entries.findLast(inFlight);
  }

  step(time,sign) {
    const list=this.entries, active=this.at(time);
    // Two opponents can throw on the same tick. Leave both available
    // even when the timeline has to draw one mark over the other.
    if(active) {
      if(sign<0 && time>active.from+.001) return active;
      return list[list.indexOf(active)+sign];
    }
    if(sign>0) return list.find(it=>it.from>time+.001);
    return list.findLast(it=>it.from<time-.001);
  }
}
