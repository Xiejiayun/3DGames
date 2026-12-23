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

// One shared path for all 20 Hz poses of this object. A flight is a
// parabola between 120 Hz contacts. Rotation instead follows the display
// step, whose entire duration uses the spin left after the last impact.
export class GrenadeFlight {
  constructor(gr) {
    this.size=gr.mesh.scale.x;
    this.thrower=gr.owner?.name || '';
    this.end=Infinity;
    this.saved=false;
    this.keys=[];
    this.turns=[];
    this.bounces=[];
    this.contact(gr,0);
    this.spin(gr,0);
  }

  contact(gr,age,resume=false) {
    const {x,y,z,vx,vy,vz,rest}=gr;
    this.keys.push({age,x,y,z,vx,vy,vz,rest:gr.dead || rest,resume});
    // A corner can produce two audible impacts in the same tick.
    for(let i=this.bounces.length-1;i>=0 && this.bounces[i].age==null;i--) this.bounces[i].age=age;
    this.touched=false;
  }

  bounce({x,y,z}) {
    this.bounces.push({x,y,z});
  }

  spin(gr,age) {
    const {sx,sz}=gr,last=this.turns.at(-1);
    if(last && last.sx===sx && last.sz===sz) return;
    const {x,z}=gr.mesh.rotation;
    this.turns.push({age,x,z,sx,sz});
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

  sample(mesh,age) {
    mesh.visible=age+1e-9<this.end;
    if(!mesh.visible) return false;
    const rest=this.position(mesh.position,age), spin=at(this.turns,age);
    mesh.scale.setScalar(this.size);
    const dt=Math.max(0,age-spin.age);
    mesh.rotation.set(spin.x+dt*spin.sx,0,spin.z+dt*spin.sz);
    return rest;
  }
}
