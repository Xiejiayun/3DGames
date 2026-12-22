import * as T from 'three';
import { CELL, SIDE, HEIGHT, MID, LEVEL, fitSmoke, sampleSpace } from './smoke-space.js';

// A moving canister carries the source with it while the cloud grows.
export const SMOKE=Object.freeze({timeout:5,grow:2.4,life:18,radius:5.8});

// The density tapers quadratically to zero on the ellipsoid. The renderer
// samples it in view-aligned layers. Open space has an exact line integral.
const vertical=1.6, extinction=1.32;
const opaqueDepth=-Math.log(.2);

function coverage(space,x,y,z,scale) {
  return Math.max(0,1-(1-sampleSpace(space,x,y,z))*scale);
}

export function smokeDensity(c,x,y,z) {
  if(c.r<=0) return 0;
  const dx=x-c.x, dy=(y-c.cy)*vertical, dz=z-c.z;
  const density=1-(dx*dx+dy*dy+dz*dz)/(c.r*c.r);
  if(density<=0) return 0;
  return c.space ? density*coverage(c.space,x,y,z,SMOKE.radius/c.r) : density;
}

export function smokeDepth(c, ax, ay, az, bx, by, bz) {
  if(c.r<=0) return 0;
  const dx=bx-ax, dy=by-ay, dz=bz-az;
  const length=Math.hypot(dx,dy,dz);
  if(!length) return 0;
  const x=c.x-ax, y=(c.cy-ay)*vertical, z=c.z-az;
  const sy=dy*vertical, dd=dx*dx+sy*sy+dz*dz;
  const mid=(x*dx+y*sy+z*dz)/dd;
  const r2=c.r*c.r, h2=r2-x*x-y*y-z*z+mid*mid*dd;
  if(h2<=0) return 0;
  const half=Math.sqrt(h2/dd);
  // Clip at both endpoints, including when either observer is inside.
  const a=Math.max(-mid,-half), b=Math.min(1-mid,half);
  if(b<=a) return 0;
  if(!c.space) return extinction*length*(b-a)*(h2-dd*(a*a+a*b+b*b)/3)/r2;
  // Average the quadratic density exactly on each subsegment, weighting
  // it by the same local connectivity field that attenuates the shader.
  const n=Math.max(1,Math.ceil(length*(b-a)/(CELL*.5)-1e-9)), step=(b-a)/n;
  const scale=SMOKE.radius/c.r;
  let sum=0;
  for(let i=0;i<n;i++) {
    const t=a+(i+.5)*step, f=mid+t;
    const weight=coverage(c.space,ax+f*dx,ay+f*dy,az+f*dz,scale);
    sum+=weight*(h2-dd*(t*t+step*step/12));
  }
  return extinction*length*step*sum/r2;
}

export function smokeBlocks(clouds,ax,ay,az,bx,by,bz) {
  let total=0;
  for(const cloud of clouds) {
    total+=smokeDepth(cloud,ax,ay,az,bx,by,bz);
    if(total>=opaqueDepth) return true;
  }
  return false;
}

function noiseVolume() {
  // A repeating lattice, local to the effect. No gameplay randomness and
  // no additional download or simulation when no smoke has been thrown.
  const size=32, data=new Uint8Array(size**3);
  let seed=13591;
  for(let i=0;i<data.length;i++) {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    data[i]=seed>>>24;
  }
  const map=new T.Data3DTexture(data,size,size,size);
  map.format=T.RedFormat;
  map.magFilter=map.minFilter=T.LinearFilter;
  map.wrapS=map.wrapT=map.wrapR=T.RepeatWrapping;
  map.needsUpdate=true;
  return map;
}

const layerCount=quality=>quality==='low'?6:quality==='med'?10:14;

function slices(count) {
  const geometry=new T.BufferGeometry();
  const points=[], indices=[];
  for(let i=0;i<count;i++) {
    const z=(i+.5)/count, j=i*4;
    points.push(-1,-1,z, 1,-1,z, 1,1,z, -1,1,z);
    indices.push(j,j+1,j+2,j,j+2,j+3);
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.setIndex(indices);
  geometry.boundingSphere=new T.Sphere(new T.Vector3(),1);
  return geometry;
}

// Far to near, in a single draw. Every layer tests the opaque world depth,
// so a column or a player standing in front stays sharp. Clip the stack at
// the eye instead of letting billboards disappear as the camera enters.
const vertexShader=`
  uniform float layers;
  varying vec3 offset;
  varying vec3 ray;
  varying float thickness;
  void main(){
    vec3 center=modelViewMatrix[3].xyz;
    float radius=length(modelMatrix[0].xyz);
    float span=clamp(radius-center.z-.07,0.,2.*radius);
    float z=position.z*span-radius;
    vec3 delta=vec3(position.xy*sqrt(max(0.,radius*radius-z*z)),z);
    vec3 point=center+delta;
    offset=transpose(mat3(viewMatrix))*delta/radius;
    ray=point/max(.07,-point.z);
    thickness=span/layers;
    gl_Position=projectionMatrix*vec4(point,1.);
  }`;

const fragmentShader=`
  uniform highp sampler3D billows;
  uniform float age;
  uniform highp sampler3D coverage;
  uniform vec4 grid;
  varying vec3 offset;
  varying vec3 ray;
  varying float thickness;
  void main(){
    vec3 q=offset*vec3(1.,${vertical},1.);
    float d2=dot(q,q);
    if(d2>=1.) discard;
    float weight=1.;
    if(grid.w>0.) {
      vec3 uvw=(grid.xyz+offset*grid.w)/vec3(${SIDE}.,${HEIGHT}.,${SIDE}.);
      float air=texture(coverage,uvw).r;
      weight=max(0.,1.-(1.-air)*${SMOKE.radius}/(grid.w*${CELL}));
      if(weight<=0.) discard;
    }
    vec3 wind=age*vec3(.009,.026,.006);
    float large=texture(billows,offset*.144-wind).r-.5;
    float small=texture(billows,offset*.425-wind*2.1+large*.026).r-.5;
    float noise=large+.48*small;
    float density=weight*max(0.,1.-d2*(1.+.4*noise));
    // The length correction belongs here, not at the corners of the
    // slice, which may be metres off screen while walking through smoke.
    float depth=${extinction}*density*max(.35,1.+noise)*thickness*length(ray);
    vec3 color=vec3(.233,.274,.318)*(.92+.39*q.y+.65*noise);
    gl_FragColor=vec4(color,1.-exp(-depth));
    #include <colorspace_fragment>
  }`;

export class SmokeVolumes {
  constructor(scene) {
    this.scene=scene;
    this.geometries=new Map();
    this.pool=[];
    this.masks=[];
  }

  mesh(i,count) {
    this.noise??=noiseVolume();
    if(!this.geometries.has(count)) this.geometries.set(count,slices(count));
    const geometry=this.geometries.get(count);
    let mesh=this.pool[i];
    if(!mesh) {
      const material=new T.ShaderMaterial({
        vertexShader,fragmentShader,transparent:true,depthWrite:false,toneMapped:false,
        uniforms:{billows:{value:this.noise},age:{value:0},layers:{value:count},
          coverage:{value:this.noise},grid:{value:new T.Vector4(0,0,0,0)}},
      });
      mesh=this.pool[i]=new T.Mesh(geometry,material);
      mesh.visible=false;
      this.scene.add(mesh);
    }
    mesh.geometry=geometry;
    mesh.material.uniforms.layers.value=count;
    return mesh;
  }

  // Queue only once a player or an opponent handles a smoke grenade.
  // If it pops before the callback, the normal draw has already prepared
  // the material and the callback must leave the live cloud alone.
  prepare(renderer,camera,quality) {
    if(this.disposed || this.queued || this.pool.length) return;
    this.queued=true;
    const warm=()=>{
      this.queued=false;
      if(this.disposed || this.pool.length || renderer.getContext().isContextLost()) return;
      const mesh=this.mesh(0,layerCount(quality));
      try {
        renderer.compile(mesh,camera,this.scene);
        renderer.initTexture(this.noise);
      } catch { /* Let the next visible draw initialize the resources. */ }
    };
    if(globalThis.requestIdleCallback) requestIdleCallback(warm,{timeout:300});
    else setTimeout(warm,0);
  }

  dispose() {
    this.disposed=true;
    for(const geometry of this.geometries.values()) geometry.dispose();
    for(const mesh of this.pool) {
      mesh.removeFromParent();
      mesh.material.dispose();
    }
    for(const mask of this.masks) mask?.dispose();
    this.noise?.dispose();
  }

  bindSpace(i,c,uniforms) {
    const space=c.space, grid=uniforms.grid.value;
    if(!space) {
      grid.w=0;
      uniforms.coverage.value=this.noise;
      return;
    }
    let mask=this.masks[i];
    if(!mask) {
      mask=this.masks[i]=new T.Data3DTexture(space.data,SIDE,HEIGHT,SIDE);
      mask.format=T.RedFormat;
      mask.magFilter=mask.minFilter=T.LinearFilter;
      mask.unpackAlignment=1;
      mask.needsUpdate=true;
    } else if(mask.image.data!==space.data) {
      mask.image.data=space.data;
      mask.needsUpdate=true;
    }
    uniforms.coverage.value=mask;
    grid.set(MID+.5+(c.x-space.x)/CELL,LEVEL+.5+(c.cy-space.y)/CELL,
      MID+.5+(c.z-space.z)/CELL,c.r/CELL);
  }

  update(clouds,quality,still,world) {
    const count=layerCount(quality);
    let used=0;
    for(const c of clouds) {
      if(c.r<.01) continue;
      if(world) fitSmoke(c,world);
      const mesh=this.mesh(used,count);
      this.bindSpace(used++,c,mesh.material.uniforms);
      mesh.visible=true;
      mesh.position.set(c.x,c.cy,c.z);
      mesh.scale.setScalar(c.r);
      mesh.material.uniforms.age.value=still?0:c.age;
    }
    for(let i=used;i<this.pool.length;i++) this.pool[i].visible=false;
  }
}
