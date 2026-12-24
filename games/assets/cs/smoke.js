import { VolumePool } from './volume-pool.js';
import { CELL, SIDE, HEIGHT, fitSmoke, sampleSpace } from './smoke-space.js';

// A moving canister carries the source with it while the cloud grows.
export const SMOKE=Object.freeze({timeout:5,grow:2.4,life:18,radius:5.8,rise:2.3,screen:.08});

// Forecast only a friendly canister. Both squad decisions and the map
// need its position at full bloom, even when it rolls after opening.
const forecasts=new WeakMap();
export function forecastSmoke(game,gr) {
  if(gr.cloud?.age>=SMOKE.grow) return gr.cloud;
  const {grenades,map,world}=game;
  const drums=map.drumArt?.cover.instanceMatrix.version;
  let c=forecasts.get(gr);
  // The map can collapse a barrel after physics but before orders.
  const dropped=gr.rest && gr.support && gr.support.maxY!==gr.supportHeight;
  if(!c || dropped || c.drums!==drums || c.count!==world.cols.length) {
    const p=gr.rest && !dropped ? gr :
      grenades.destination('smoke',gr.x,gr.y,gr.z,gr.vx,gr.vy,gr.vz,null,gr);
    const opens=gr.cloud ? gr.age-gr.cloud.age : p.opens??gr.age;
    c={x:p.x,y:p.y,z:p.z,cy:p.y+SMOKE.rise,r:p.dead?0:SMOKE.radius,fullAt:opens+SMOKE.grow,
      drums,count:world.cols.length};
    forecasts.set(gr,c);
  }
  if(c.r) fitSmoke(c,world);
  return c;
}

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
  const x=c.x-ax, y=(c.cy-ay)*vertical, z=c.z-az;
  const sy=dy*vertical, dd=dx*dx+sy*sy+dz*dz;
  if(!dd) return 0;
  const mid=(x*dx+y*sy+z*dz)/dd;
  const r2=c.r*c.r, h2=r2-x*x-y*y-z*z+mid*mid*dd;
  if(h2<=0) return 0;
  const half=Math.sqrt(h2/dd);
  // Clip at both endpoints, including when either observer is inside.
  const a=Math.max(-mid,-half), b=Math.min(1-mid,half);
  if(b<=a) return 0;
  // Most light and debris samples miss the cloud. Only segments
  // that cross it need a physical length for the density integral.
  const length=Math.hypot(dx,dy,dz);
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

const layerCount=quality=>quality==='low'?6:quality==='med'?10:14;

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

export class SmokeVolumes extends VolumePool {
  constructor(scene) { super(scene,fragmentShader); }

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
