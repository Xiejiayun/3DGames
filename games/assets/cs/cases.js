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
    this.reset();
  }

  reset() {
    this.next=0;
    this.remainder=0;
    this.mesh.visible=false;
    this.mesh.count=0;
    for (const c of this.pool) { c.age=lifetime; c.rest=null; }
  }

  eject(origin,orientation,velocity,weapon,audible) {
    const c=this.pool[this.next];
    this.next=(this.next+1)%capacity;
    const pistol=weapon==='pistol', heavy=weapon==='sniper';
    const radius=heavy?.006:pistol?.0049:.0046;
    c.scale.set(radius,radius,heavy?.051:pistol?.019:.041);
    c.pos.copy(origin);
    c.velocity.set(1.45+Math.random()*.75,1.05+Math.random()*.65,.22+Math.random()*.53)
      .applyQuaternion(orientation).add(velocity);
    c.spin.copy(orientation);
    c.rate=18+Math.random()*17;
    c.heavy=heavy; c.audible=audible; c.chimes=0; c.last=-1;
    c.age=0; c.rest=null;
    return c;
  }

  advance(c,map,sound) {
    if (c.rest) {
      if (c.rest.maxY===c.supportHeight) return;
      c.rest=null; // A fuel drum collapsed under the case.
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
  }

  update(dt,map,sound,still) {
    this.remainder+=dt;
    const ticks=Math.floor((this.remainder+1e-8)/step);
    this.remainder-=ticks*step;
    const mesh=this.mesh;
    mesh.count=0;
    for (const c of this.pool) {
      if (c.age>=lifetime) continue;
      for (let i=0;i<ticks && c.age<lifetime;i++) {
        c.age+=step;
        this.advance(c,map,sound);
      }
      if (still || c.age>=lifetime) continue;
      this.matrix.compose(c.pos,c.spin,c.scale);
      mesh.setMatrixAt(mesh.count++,this.matrix);
    }
    mesh.visible=mesh.count>0;
    if (mesh.visible) mesh.instanceMatrix.needsUpdate=true;
  }
}
