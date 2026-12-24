import * as T from 'three';
import { smokeDepth } from './smoke.js';

const count=32, rings=5, length=7;
const lens=new T.Vector3(), rotation=new T.Matrix3(), slopeNormal=new T.Vector3();
const incident={}, extent=new T.Box3();
const rim=Array.from({length:count},(_,i)=>{
  const angle=2*Math.PI*i/count;
  return new T.Vector3(Math.sin(angle),-Math.cos(angle),-length);
});
const rays=rim.map(()=>new T.Vector3());
const limits=new Float64Array(count);

// Bound the entire strip between the two edge rays. A pin-sized post can
// cross a strip without intersecting either edge. Over the distance t the
// swept interval on each axis is [min(a,b)*t, max(a,b)*t].
let near,far,aboveRamp;
function below(delta,limit) {
  if(delta<0) near=Math.max(near,limit/delta);
  else if(delta>0) far=Math.min(far,limit/delta);
  else if(limit<0) return false;
  return near<=far;
}

function clip(c,i) {
  const next=(i+1)%count,a=rays[i],b=rays[next];
  near=0;far=1;
  if(!below(-Math.max(a.x,b.x),lens.x-c.minX) || !below(Math.min(a.x,b.x),c.maxX-lens.x) ||
     !below(-Math.max(a.z,b.z),lens.z-c.minZ) || !below(Math.min(a.z,b.z),c.maxZ-lens.z) ||
     !below(-Math.max(a.y,b.y),lens.y-c.minY) || !below(Math.min(a.y,b.y),c.maxY-lens.y)) return;
  if(c.kind===1 && !below(Math.min(slopeNormal.dot(a),slopeNormal.dot(b)),aboveRamp)) return;
  const stop=Math.max(0,near-.002);
  limits[i]=Math.min(limits[i],stop);
  limits[next]=Math.min(limits[next],stop);
}

function clipRim(world,gun) {
  extent.makeEmpty().expandByPoint(lens);
  rotation.setFromMatrix4(gun.matrixWorld);
  for(let i=0;i<count;i++) {
    const v=rays[i].copy(rim[i]).applyMatrix3(rotation);
    extent.expandByPoint(point.copy(v).add(lens));
  }
  limits.fill(1);
  const {min,max}=extent;
  for(const c of world._query(min.x,min.z,max.x,max.z)) {
    if(c.noRay || c.minX>max.x || c.maxX<min.x || c.minZ>max.z || c.maxZ<min.z ||
       c.minY>max.y || c.maxY<min.y) continue;
    if(c.kind===1) {
      const x=c.axis===0,span=x?c.maxX-c.minX:c.maxZ-c.minZ;
      const slope=(c.yHigh-c.yLow)*c.dir/span;
      const start=x?(c.dir>0?c.minX:c.maxX):(c.dir>0?c.minZ:c.maxZ);
      slopeNormal.set(x?-slope:0,1,x?0:-slope);
      aboveRamp=c.yLow+slope*((x?lens.x:lens.z)-start)-lens.y;
    }
    for(let i=0;i<count;i++) clip(c,i);
  }
}

const point=new T.Vector3();
function depthTo(clouds,eye,p,limit) {
  let depth=0;
  for(const c of clouds) {
    if(p!==lens) depth+=smokeDepth(c,lens.x,lens.y,lens.z,p.x,p.y,p.z);
    if(depth>=limit) return depth;
    depth+=smokeDepth(c,p.x,p.y,p.z,eye.x,eye.y,eye.z);
    if(depth>=limit) return depth;
  }
  return depth;
}

const opaque=-Math.log(.2),dark=-Math.log(.04);
function gain(depth) {
  return depth>=opaque ? 0 : (Math.exp(-depth)-.2)*1.25;
}

const nearby=[];
// The lens and every sample lie inside the beam's box. Sweep that
// box from the eye, keeping only clouds it can reach at a common t
// on all three axes. This covers both legs of each light path.
function beamClouds(clouds,eye) {
  const {min,max}=extent;
  for(const c of clouds) {
    near=0;far=1;
    const x=c.x-eye.x,y=c.cy-eye.y,z=c.z-eye.z,r=c.r+1e-6;
    if(below(min.x-eye.x,x+r) && below(eye.x-max.x,r-x) &&
       below(min.z-eye.z,z+r) && below(eye.z-max.z,r-z) &&
       below(min.y-eye.y,y+r) && below(eye.y-max.y,r-y)) nearby.push(c);
  }
  return nearby;
}

// A fully obscured beam needs no per-vertex smoke integration. Test each
// ring with extra margin below the cutoff, including the edge of the cone.
// Vary the spokes between rings so we also catch a view through a doorway.
function hidden(clouds,eye) {
  for(let j=rings;j>=1;j--) for(let i=j%2*4;i<count;i+=8) {
    point.copy(rays[i]).multiplyScalar(limits[i]*j/rings).add(lens);
    if(depthTo(clouds,eye,point,dark)<dark) return false;
  }
  return true;
}

// Each actor owns one mesh. Keep the same draw call and retain the shaft
// texture's falloff as cover clips just one side of the cone.
export class PatrolBeam extends T.BufferGeometry {
  constructor() {
    super();
    const vertices=count*rings+1,indices=[];
    const p=new T.BufferAttribute(new Float32Array(vertices*3),3);
    this.reach=new Float64Array(count).fill(-1);
    const uv=new T.BufferAttribute(new Float32Array(vertices*2),2);
    const color=new T.BufferAttribute(new Float32Array(vertices*4).fill(1),4);
    // The shared shaft texture fades across a flat strip. Sample its
    // centre line around the whole circumference to avoid a dark seam.
    for(let i=0;i<vertices;i++) uv.setXY(i,.5,1);
    for(let i=0;i<count;i++) for(let j=0;j<rings;j++) {
      const k=1+i*rings+j,next=1+((i+1)%count)*rings+j;
      indices.push(k,next,j?next-1:0);
      if(j) indices.push(k-1,k,next-1);
    }
    this.setIndex(indices);
    this.setAttribute('position',p.setUsage(T.DynamicDrawUsage));
    this.setAttribute('uv',uv.setUsage(T.DynamicDrawUsage));
    this.setAttribute('color',color.setUsage(T.DynamicDrawUsage));
    this.boundingSphere=new T.Sphere(new T.Vector3(0,0,-length/2),Math.hypot(length/2,1));
  }

  fit(world,gun,clouds,eye,depth) {
    clipRim(world,gun);
    if(depth>=dark && hidden(clouds,eye)) return false;
    if(clouds?.length) clouds=beamClouds(clouds,eye);
    const {position,uv,color}=this.attributes;
    const smoke=!!clouds?.length;
    if(smoke) color.setW(0,gain(depth));
    let changed=false;
    for(let i=0;i<count;i++) {
      const resize=this.reach[i]!==limits[i];
      if(!smoke && !resize) continue;
      if(resize) { this.reach[i]=limits[i];changed=true; }
      const v=rim[i];
      for(let j=1;j<=rings;j++) {
        const t=limits[i]*j/rings,k=i*rings+j;
        if(resize) {
          position.setXYZ(k,v.x*t,v.y*t,v.z*t);
          uv.setY(k,1-t);
        }
        if(smoke) color.setW(k,gain(depthTo(clouds,eye,point.copy(rays[i]).multiplyScalar(t).add(lens),opaque)));
      }
    }
    nearby.length=0; // Release references to live or recorded smoke volumes.
    if(!smoke && this.smoke) color.array.fill(1);
    if(smoke || this.smoke) color.needsUpdate=true;
    this.smoke=smoke;
    if(changed) position.needsUpdate=uv.needsUpdate=true;
    return true;
  }
}

const frustum=new T.Frustum(),projection=new T.Matrix4();

// The first-person lens and the replay camera can move independently.
// Build the same clip planes Three uses, once per view and before fitting.
export function lampView(camera) {
  camera.updateMatrixWorld();
  projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  return frustum.setFromProjectionMatrix(projection,camera.coordinateSystem,camera.reversedDepth);
}

export function patrolLamp(world,clouds,eye,body,height,glare,beam,view=null) {
  const gun=glare.parent;
  gun.localToWorld(lens.copy(glare.position));
  // The beam's sphere covers the full unclipped cone. Its sibling
  // sprite can still peek into view beyond the tip.
  if(view && beam.frustumCulled && glare.frustumCulled) {
    beam.updateWorldMatrix(false,false);
    if(!view.intersectsObject(beam)) {
      glare.updateWorldMatrix(false,false);
      if(!view.intersectsSprite(glare)) {
        glare.visible=beam.visible=false;
        return;
      }
    }
  }
  if(!height || world.raycast(body.x,body.y+height,body.z,
      lens.x-body.x,lens.y-body.y-height,lens.z-body.z,1,null,incident)>=0) {
    glare.visible=beam.visible=false;
    return;
  }
  const depth=clouds?.length ? depthTo(clouds,eye,lens,dark) : 0,light=gain(depth);
  glare.visible=light>0 && world.raycast(eye.x,eye.y,eye.z,
    lens.x-eye.x,lens.y-eye.y,lens.z-eye.z,1,null,incident)<0;
  glare.material.color.setHex(glare.userData.tint).multiplyScalar(light);
  beam.visible=beam.geometry.fit(world,gun,clouds,eye,depth);
}
