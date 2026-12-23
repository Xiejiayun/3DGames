import { MathUtils, Quaternion, Vector3 } from 'three';
import { fitGrenade } from './grenade-pose.js';

export const THROW_STEP=1/120;

// The hot fuse and the replay use the same phase at a half-cycle boundary.
export function grenadeBlink(age,fuse) {
  return (age*(fuse<=1+1e-9?11:4)+1e-8)%1<.5;
}

function at(keys,age) {
  let lo=0,hi=keys.length;
  while(lo+1<hi) {
    const i=(lo+hi)>>1;
    // A support can disappear between two steps. Falling starts after
    // the last displayed resting pose, with that pose as its time origin.
    const key=keys[i];
    if(key.resume ? age>key.age+1e-9 : age+1e-9>=key.age) lo=i;
    else hi=i;
  }
  return keys[lo];
}

const axis=new Vector3(), normal=new Vector3(), delta=new Quaternion();
const down=new Vector3(), foot=new Vector3();

function rotate(out,key,age) {
  const dt=Math.max(0,age-key.age);
  out.copy(key.rotation);
  if(key.settle) return out.slerp(key.settle,MathUtils.smoothstep(dt,0,key.duration));
  const speed=axis.set(key.x,key.y,key.z).length();
  if(speed) out.premultiply(delta.setFromAxisAngle(axis.multiplyScalar(1/speed),speed*dt));
  return out;
}

function face(n,c) {
  if(n.y>.6 && c?.kind===1) {
    const grade=c.dir*(c.yHigh-c.yLow)/(c.axis===0 ? c.maxX-c.minX : c.maxZ-c.minZ);
    n.set(c.axis===0 ? -grade : 0,1,c.axis===2 ? -grade : 0).normalize();
  }
  return n;
}

// Let the canister tip onto its side and leave the spoon and pull ring
// above the supporting face. A round grenade can keep any stable tilt.
function restingPose(rotation,gr) {
  face(down.set(0,1,0),gr.support).negate().applyQuaternion(delta.copy(rotation).invert());
  const angle=Math.atan2(down.z,down.x);
  if(gr.type==='smoke') {
    // The bare side of the cylinder extends from the ring to the lever.
    const a=MathUtils.clamp(angle>2.35 ? angle-2*Math.PI : angle,-2.34,.76);
    foot.set(Math.cos(a),0,Math.sin(a));
  } else {
    if(down.y<=-.63) return null;
    foot.set(.7766*Math.cos(angle),-.63,.7766*Math.sin(angle)).normalize();
  }
  return rotation.clone().multiply(delta.setFromUnitVectors(foot,down));
}

// Position and rotation share the 120 Hz contact clock. Between contacts
// use a parabola for the centre and a constant world-space angular velocity.
export class GrenadeFlight {
  constructor(gr,radius=.085) {
    this.radius=radius;
    this.smoke=gr.type==='smoke';
    this.size=gr.mesh.scale.x;
    this.thrower=gr.owner?.name || '';
    this.end=Infinity;
    this.saved=false;
    this.keys=[];
    this.turns=[];
    this.bounces=[];
    this.contact(gr,0);
  }

  contact(gr,age,resume=false) {
    const {x,y,z,vx,vy,vz,rest}=gr;
    this.keys.push({age,x,y,z,vx,vy,vz,rest:gr.dead || rest,resume});
    this.spin(gr,age,resume);
    // A corner can produce two audible impacts in the same tick.
    for(let i=this.bounces.length-1;i>=0 && this.bounces[i].age==null;i--) this.bounces[i].age=age;
    this.touched=false;
  }

  bounce({x,y,z}) {
    this.bounces.push({x,y,z});
  }

  // The new velocity only applies *after* this tick. Friction spins a
  // sliding object toward the rolling axis n × v, with slip at high speed.
  deflect(gr,c,hard,dt) {
    face(normal.set(c.nx,c.ny,c.nz),c.col);
    axis.set(gr.vx,gr.vy,gr.vz).cross(normal).multiplyScalar(-1/.045).clampLength(0,21);
    const k=hard ? .36 : 1-Math.exp(-16*dt);
    gr.sx+=(axis.x-gr.sx)*k;
    gr.sy=(gr.sy||0)*(1-k)+axis.y*k;
    gr.sz+=(axis.z-gr.sz)*k;
  }

  spin(gr,age,resume) {
    const x=gr.sx||0,y=gr.sy||0,z=gr.sz||0,last=this.turns.at(-1);
    const rest=!!gr.rest;
    if(last && last.x===x && last.y===y && last.z===z && last.rest===rest) return;
    const rotation=last ? rotate(new Quaternion(),last,age).normalize() : gr.mesh.quaternion.clone();
    const key={age,rotation,x,y,z,rest};
    if(resume && gr.mesh.payload) {
      key.depart=gr.mesh.payload.position.clone().multiplyScalar(this.size).applyQuaternion(gr.mesh.quaternion);
    }
    if(rest) {
      key.settle=restingPose(rotation,gr);
      if(key.settle) key.duration=.1+.09*rotation.angleTo(key.settle);
    }
    this.turns.push(key);
  }

  orient(mesh,age,world) {
    const key=at(this.turns,age);
    rotate(mesh.quaternion,key,age);
    fitGrenade(mesh,world,this.radius,this.smoke,key.depart,age-key.age);
  }

  capture(gr) {
    if(!this.saved && gr.rest!==this.keys.at(-1).rest) this.contact(gr,gr.age);
    this.saved=true;
    return {id:gr.mesh.id,type:gr.type,age:gr.age,fuse:gr.fuse,rest:gr.rest,blink:gr.blink?.visible,flight:this};
  }

  position(out,age) {
    const k=at(this.keys,age);
    const elapsed=Math.max(0,age-k.age);
    // Draw the same completed step as the live mesh. Never lerp a path
    // through a thin railing or run the collision solver a second time.
    const t=k.rest ? 0 : Math.floor((elapsed+1e-9)/THROW_STEP)*THROW_STEP;
    out.set(k.x+t*k.vx,k.y+t*(k.vy-10*t),k.z+t*k.vz);
    return k.rest;
  }

  sample(mesh,age,world) {
    mesh.visible=age+1e-9<this.end;
    if(!mesh.visible) return false;
    const rest=this.position(mesh.position,age);
    mesh.scale.setScalar(this.size);
    this.orient(mesh,age,world);
    return rest;
  }
}
