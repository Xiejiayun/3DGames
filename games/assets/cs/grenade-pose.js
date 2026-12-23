import { MathUtils, Quaternion, Vector3 } from 'three';

const inverse=new Quaternion(), local=new Vector3(), offset=new Vector3();
const body=new Quaternion(), axis=new Vector3(), across=new Vector3();
const planes=[];
const reach=.2, margin=.0002;

// Signed distance from the pivot to the lowest vertex along this normal.
// Include the lever, lip and pull ring as well as the round body.
function extent(attribute,scale,normal) {
  const dir=local.copy(normal).applyQuaternion(body);
  const {x,y,z}=dir, a=attribute.array;
  let min=Infinity;
  for(let i=0;i<a.length;i+=3) min=Math.min(min,a[i]*x+a[i+1]*y+a[i+2]*z);
  return -min*scale;
}

// Project onto the finite ramp, including the nearest point on its
// top and bottom edges. A vertical distance at the rim misses the slope.
function plane(world,c,p,n) {
  const {x,y,z}=p, clamp=MathUtils.clamp;
  let u=clamp(x,c.minX,c.maxX),v=clamp(z,c.minZ,c.maxZ);
  let h=world.hAt(c,u,v);
  if(c.kind===1 && y>h) {
    const a=c.axis===0, lo=a?c.minX:c.minZ, hi=a?c.maxX:c.maxZ;
    const grade=c.dir*(c.yHigh-c.yLow)/(hi-lo);
    const value=lo+((a?x:z)-lo+grade*(y-(c.dir>0?c.yLow:c.yHigh)))/(1+grade*grade);
    if(a) u=clamp(value,lo,hi);
    else v=clamp(value,lo,hi);
    h=world.hAt(c,u,v);
  }
  n.set(x-u,y-clamp(y,c.minY,h),z-v);
  const d=n.length();
  if(d>0) n.multiplyScalar(1/d);
  return d;
}

// A long smoke canister can fit between two rails only at an angle.
// Limit the projection of its long axis using the full height and
// diameter including the pin. Never flatten or shrink the geometry.
function clearSlot(payload,scale,count) {
  const length=.15*scale,width=.074*scale,diagonal=Math.hypot(length,width);
  for(let i=1;i<count;i++) for(let j=0;j<i;j++) {
    const a=planes[i],b=planes[j],room=a.distance+b.distance-2*margin;
    if(room>=diagonal || a.dot(b)>-.9999) continue;
    const angle=Math.asin(Math.max(width,room)/diagonal)-Math.atan2(width,length);
    axis.copy(a).applyQuaternion(body);
    if(Math.abs(axis.y)<=Math.sin(angle)) continue;
    across.set(axis.x,0,axis.z);
    if(across.lengthSq()<1e-10) across.set(1,0,0);
    across.setLength(Math.cos(angle));
    across.y=Math.sign(axis.y)*Math.sin(angle);
    payload.quaternion.multiply(body.setFromUnitVectors(across,axis));
    body.copy(payload.quaternion).invert().multiply(inverse);
  }
}

// At a platform lip the lowest part can extend past the support. On a
// single exposed edge the minimum over a clipped triangle is attained
// either at a surviving vertex or where one of its edges crosses the lip.
let clips=new Float64Array(0);
function seatAtLip(world,c,p,g,scale) {
  const x=p.x+offset.x,z=p.z+offset.z;
  const left=x-c.minX,right=c.maxX-x,back=z-c.minZ,front=c.maxZ-z;
  const d=Math.min(left,right,back,front);
  if(d<0 || d>.13 || (left<.13)+(right<.13)+(back<.13)+(front<.13)!==1) return;
  across.set(d===left?1:d===right?-1:0,0,d===back?1:d===front?-1:0).applyQuaternion(body);
  const slope=c.kind===1 ? c.dir*(c.yHigh-c.yLow)/(c.axis===0?c.maxX-c.minX:c.maxZ-c.minZ) : 0;
  local.set(c.axis===0?-slope:0,1,c.axis===2?-slope:0).applyQuaternion(body);
  const base=p.y+offset.y-world.hAt(c,x,z);
  const {array:a,count}=g.attributes.position;
  if(clips.length<count*2) clips=new Float64Array(count*2);
  let gap=Infinity;
  for(let i=0;i<count;i++) {
    axis.fromArray(a,i*3);
    const room=clips[i*2]=d+scale*axis.dot(across);
    const height=clips[i*2+1]=base+scale*axis.dot(local);
    if(room>=0) gap=Math.min(gap,height);
  }
  if(gap<=margin+.0001) return;
  const index=g.index?.array;
  for(let i=0;i<(index?.length??count);i++) {
    const j=i%3===2 ? i-2 : i+1;
    const start=2*(index?index[i]:i),end=2*(index?index[j]:j);
    const u=clips[start],v=clips[end];
    if((u<0)!==(v<0)) gap=Math.min(gap,MathUtils.lerp(clips[start+1],clips[end+1],u/(u-v)));
  }
  if(Number.isFinite(gap)) offset.y+=margin-gap;
}

// The collision sphere is shared with the throw guide, scoring and AI.
// Only the visible mesh moves inside that frame. Start on the nearest
// support, then slide along it to clear a nearby wall or step.
export function fitGrenade(mesh,world,radius,smoke,depart,elapsed) {
  const {payload,position:p}=mesh;
  if(!payload) return;
  payload.position.set(0,0,0);
  payload.quaternion.identity();
  if(!world) return;
  const {x,y,z}=p;
  let count=0,support=null;
  for(const c of world._query(x-reach,z-reach,x+reach,z+reach)) {
    if(c.noRay || c.minY>y+reach || c.maxY<y-reach) continue;
    const n=planes[count]??=new Vector3();
    const d=plane(world,c,p,n);
    if(d<=0 || d>=reach) continue;
    n.distance=d; n.surface=c;
    count++;
    if(n.y>.6 && (!support || d<support.distance)) support=n;
  }
  if(!count && !depart) return;
  inverse.copy(mesh.quaternion).invert();
  body.copy(inverse);
  if(smoke && count>1) clearSlot(payload,mesh.scale.x,count);
  offset.set(0,0,0);
  if(depart && elapsed<.16) offset.copy(depart).multiplyScalar(1-MathUtils.smoothstep(elapsed,0,.16));
  for(let i=0;i<count;i++) {
    const n=planes[i],d=n.distance;
    const size=extent(payload.geometry.attributes.position,mesh.scale.x,n)+margin;
    n.gap=size-d;
    if(n.y>.6 && n!==support) continue;
    const weight=1-MathUtils.smoothstep(d-radius,0,.095);
    offset.addScaledVector(n,(size-Math.min(d,radius))*weight);
  }
  // The foot of a step lies close to both faces. Keep sideways clearance
  // from lifting the model off the tread underneath it.
  if(support && support.distance<=radius+.0001) {
    offset.addScaledVector(support,support.gap-offset.dot(support));
  }
  for(let pass=0;pass<6;pass++) {
    let changed=false;
    for(let i=0;i<count;i++) {
      const n=planes[i],correction=n.gap-n.dot(offset);
      if(correction<=1e-7) continue;
      const dot=support ? support.dot(n) : 0;
      if(n.y<=.6 && dot>0 && dot<.9 && support.distance<=radius+.0001) {
        across.copy(n).addScaledVector(support,-dot);
        offset.addScaledVector(across,correction/(1-dot*dot));
      } else offset.addScaledVector(n,correction);
      changed=true;
    }
    if(!changed) break;
  }
  if(count===1 && support && support.distance<=radius+.0001 && !support.surface.ground)
    seatAtLip(world,support.surface,p,payload.geometry,mesh.scale.x);
  payload.position.copy(offset).applyQuaternion(inverse).divideScalar(mesh.scale.x);
}
