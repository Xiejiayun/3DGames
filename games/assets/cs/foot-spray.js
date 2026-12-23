import * as T from 'three';
import { smokeDepth } from './smoke.js';
import { upload } from './particle-batch.js';

const grains=8, life=.43;
const surfaces={
  pier:  {color:0xa8e3ff,radius:.010,stretch:2.4,gravity:9.81,alpha:.84},
  summit:{color:0xf4fbff,radius:.022,stretch:1.35,gravity:7.4,alpha:.85},
  souk:  {color:0xf4bb79,radius:.015,stretch:1.24,gravity:9.81,alpha:.62},
};

// Only planted soles on open ground reach this point. Keep the starting
// points and every flight inside the clearance reserved for this boot.
export function sprayAt(mark,body,landing,room,site) {
  const {x,z}=body.vel,speed=Math.hypot(x,z);
  if(!landing && (speed<4.5 || body.height<1.5)) return;
  const side=mark.weight<0 ? 1 : -1;
  const nx=side*Math.cos(mark.yaw),nz=-side*Math.sin(mark.yaw);
  const power=landing ? Math.min(1,.61+.037*body.landed) : Math.min(.84,.36+.105*(speed-4.5));
  return {site,power,nx,nz,room,
    vx:x/Math.max(speed,2),vz:z/Math.max(speed,2),
    // Independent of time and the weapon's random sequence, even when
    // pre-start prints are moved onto the practice timeline.
    seed:Math.abs(mark.x*17.3+mark.z*4.1+nx*3.7+nz*11.2)%1};
}

// Eight small arcs fan away from the outside edge, biased against the
// direction of travel. Use absolute age for slow motion and reverse seeks.
export function sampleGrain(out,mark,i,age) {
  const {site,power,nx,nz,room,vx,vz,seed}=mark.spray;
  const coat=surfaces[site],q=(seed+i*.618034)%1;
  const flight=(.16+.27*power)*(.65+.35*q);
  if(age<0 || age>=flight) return false;
  const t=age/flight,angle=6.2831853*q;
  const along=Math.sin(angle);
  const dx=nx*(1+.36*Math.cos(angle))-nz*along-vx*.54;
  const dz=nz*(1+.36*Math.cos(angle))+nx*along-vz*.54;
  // The sole edge is within 90 mm of the origin and the largest flake
  // fits within 30 mm. Leave a further 8 mm clear of neighbouring solid.
  const span=Math.min(room-.128,(.09+.21*power)*(.48+.52*((q*3.7)%1)));
  const drift=span/Math.hypot(dx,dz);
  const s=drift*t*(1.4-.4*t),rate=drift*(1.4-.8*t)/flight;
  const radius=coat.radius*(.67+.33*((q*5.3)%1))*(.76+.24*power);
  const extent=radius*coat.stretch;
  const gravity=coat.gravity;
  out.x=mark.x+nx*.073-nz*along*.05+dx*s;
  out.z=mark.z+nz*.073+nx*along*.05+dz*s;
  out.y=extent+.003+.5*gravity*age*(flight-age);
  const up=gravity*(flight*.5-age);
  const k=extent/Math.hypot(dx*rate,up,dz*rate);
  out.ax=dx*rate*k;out.ay=up*k;out.az=dz*rate*k;
  out.radius=radius;
  out.alpha=coat.alpha*(.55+.45*power)*Math.min(1,(1-t)*3.4);
  return true;
}

const vertexShader=`
  #include <fog_pars_vertex>
  attribute vec4 center;
  attribute vec4 axis;
  varying vec4 tint;
  uniform vec3 pigment;
  void main() {
    vec3 y=normalize(axis.xyz);
    vec3 x=normalize(cross(y,abs(y.y)>.97 ? vec3(1.,0.,0.) : vec3(0.,1.,0.)));
    mat3 frame=mat3(x,y,cross(x,y));
    vec3 radii=vec3(axis.w,length(axis.xyz),axis.w);
    vec3 p=center.xyz+frame*(position*radii);
    vec3 n=normalize(frame*(normal/radii));
    float light=.64+.55*dot(n,vec3(.36,.8,.48));
    tint=vec4(pigment*light,center.w);
    vec4 mvPosition=modelViewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }`;
const fragmentShader=`
  #include <fog_pars_fragment>
  varying vec4 tint;
  void main() {
    gl_FragColor=tint;
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

export class FootSpray {
  constructor(parent,capacity) {
    const geometry=new T.InstancedBufferGeometry(),shape=new T.OctahedronGeometry(1);
    for(const key of ['position','normal']) geometry.setAttribute(key,shape.attributes[key]);
    for(const key of ['center','axis']) {
      const attribute=new T.InstancedBufferAttribute(new Float32Array(capacity*grains*4),4);
      geometry.setAttribute(key,attribute.setUsage(T.DynamicDrawUsage));
    }
    const material=new T.ShaderMaterial({
      vertexShader,fragmentShader,fog:true,transparent:true,depthWrite:false,toneMapped:false,
      uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),pigment:{value:new T.Color()}},
    });
    this.point={};
    const mesh=this.mesh=new T.Mesh(geometry,material);
    mesh.frustumCulled=false;
    mesh.renderOrder=1;
    parent.add(mesh);
    this.reset();
  }

  reset() {
    this.mesh.visible=false;
    this.mesh.geometry.instanceCount=0;
  }

  draw(marks,time,still,eye,clouds) {
    const {mesh,point:p}=this;
    this.reset();
    if(still) return;
    const {center,axis}=mesh.geometry.attributes;
    let n=0;
    for(let i=marks.length-1;i>=0;i--) {
      const mark=marks[i],age=time-mark.time;
      if(age>=life) break;
      if(!mark.spray) continue;
      let gain=1;
      if(eye && clouds?.length) for(const c of clouds)
        gain*=Math.exp(-smokeDepth(c,eye.x,eye.y,eye.z,mark.x,.08,mark.z));
      if(gain<.01) continue;
      for(let k=0;k<grains;k++) {
        if(!sampleGrain(p,mark,k,Math.max(0,age))) continue;
        if(!n) mesh.material.uniforms.pigment.value.setHex(surfaces[mark.spray.site].color);
        center.setXYZW(n,p.x,p.y,p.z,p.alpha*gain);
        axis.setXYZW(n++,p.ax,p.ay,p.az,p.radius);
      }
    }
    if(!n) return;
    mesh.visible=true;
    mesh.geometry.instanceCount=n;
    upload(center,n);upload(axis,n);
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
