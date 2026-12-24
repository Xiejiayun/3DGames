import { MathUtils, Quaternion, Vector3 } from 'three';

const inverse=new Quaternion(), local=new Vector3(), offset=new Vector3();
const body=new Quaternion(), axis=new Vector3(), across=new Vector3();
const planes=[];
const contact={};
const reach=.2, margin=.0002;

// Signed distance from the pivot to the lowest vertex along this normal.
// Include the lever, lip and pull ring as well as the round body.
function extent(attribute,scale,normal,start=0,end=attribute.array.length) {
  const dir=local.copy(normal).applyQuaternion(body);
  const {x,y,z}=dir, a=attribute.array;
  let min=Infinity;
  for(let i=start;i<end;i+=3) min=Math.min(min,a[i]*x+a[i+1]*y+a[i+2]*z);
  return -min*scale;
}

// Upper bounds on axial and radial spans from the canister's bottom
// rim to the lever and pull ring. A single enclosing box would tip it
// too far, amplifying small spins while the long axis faces a drum.
const spans=[[.143,.069],[.148,.062],[.1505,.057]];
function slotAngle(room,scale) {
  let angle=Math.PI*.5;
  for(const [height,width] of spans) {
    const fill=Math.max(width,room/scale)/Math.hypot(height,width);
    // Extend asin along a tangent before its slope becomes vertical.
    const edge=.91;
    const limit=Math.asin(Math.min(fill,edge))+Math.max(0,fill-edge)/Math.sqrt(1-edge*edge);
    angle=Math.min(angle,limit-Math.atan2(width,height));
  }
  return angle;
}
// A long smoke canister can fit between two rails only at an angle.
// Limit the projection of its long axis using the full height and
// diameter including the pin. Never flatten or shrink the geometry.
function clearSlot(payload,scale,count) {
  const length=.15*scale,width=.074*scale,diagonal=Math.hypot(length,width);
  for(let i=1;i<count;i++) for(let j=0;j<i;j++) {
    const a=planes[i],b=planes[j],room=a.distance+b.distance-2*margin;
    const curved=a.surface.round && b.surface.round;
    let angle;
    if(curved) {
      if(room>.28 || a.dot(b)>-.35) continue;
      angle=slotAngle(room,scale);
      if(angle>=Math.PI*.5) continue;
      axis.subVectors(a,b).normalize();
    } else {
      if(room>=diagonal || a.dot(b)>-.9999) continue;
      angle=Math.asin(Math.max(width,room)/diagonal)-Math.atan2(width,length);
      axis.copy(a);
    }
    axis.applyQuaternion(body);
    if(Math.abs(axis.y)<=Math.sin(angle)) continue;
    across.set(axis.x,0,axis.z);
    if(across.lengthSq()<1e-10) across.set(1,0,0);
    across.setLength(Math.cos(angle));
    across.y=Math.sign(axis.y)*Math.sin(angle);
    payload.quaternion.multiply(body.setFromUnitVectors(across,axis));
    body.copy(payload.quaternion).invert().multiply(inverse);
  }
}

// Clip the mesh to a platform lip or a post. Along the contact normal
// the minimum occurs at a retained vertex or an edge crossing a limit.
let clips=new Float64Array(0);
function clippedGap(g,scale,base,lo,hi) {
  const {array:a,count}=g.attributes.position;
  if(clips.length<count*2) clips=new Float64Array(count*2);
  let gap=Infinity;
  for(let i=0;i<count;i++) {
    axis.fromArray(a,i*3);
    const side=clips[i*2]=scale*axis.dot(across);
    const d=clips[i*2+1]=base+scale*axis.dot(local);
    if(side>=lo && side<=hi) gap=Math.min(gap,d);
  }
  const index=g.index?.array;
  for(let i=0;i<(index?.length??count);i++) {
    const j=i%3===2 ? i-2 : i+1;
    const start=2*(index?index[i]:i),end=2*(index?index[j]:j);
    const u=clips[start],v=clips[end];
    if((u<lo)!==(v<lo)) gap=Math.min(gap,MathUtils.lerp(clips[start+1],clips[end+1],(lo-u)/(v-u)));
    if((u>hi)!==(v>hi)) gap=Math.min(gap,MathUtils.lerp(clips[start+1],clips[end+1],(hi-u)/(v-u)));
  }
  return gap;
}

function seatAtLip(world,c,p,g,scale) {
  const x=p.x+offset.x,z=p.z+offset.z;
  const left=x-c.minX,right=c.maxX-x,back=z-c.minZ,front=c.maxZ-z;
  const d=Math.min(left,right,back,front);
  if(d<0 || d>.13 || (left<.13)+(right<.13)+(back<.13)+(front<.13)!==1) return;
  across.set(d===left?1:d===right?-1:0,0,d===back?1:d===front?-1:0).applyQuaternion(body);
  const slope=c.kind===1 ? c.dir*(c.yHigh-c.yLow)/(c.axis===0?c.maxX-c.minX:c.maxZ-c.minZ) : 0;
  local.set(c.axis===0?-slope:0,1,c.axis===2?-slope:0).applyQuaternion(body);
  const base=p.y+offset.y-world.hAt(c,x,z);
  const gap=clippedGap(g,scale,base,-d,Infinity);
  if(gap>margin+.0001 && Number.isFinite(gap)) offset.y+=margin-gap;
}

// A lower rail ending behind the upright cannot touch any triangle
// that already clears the post. Its bounding corner would push a long
// lever away even when the lever extends past both pieces of metal.
function behindPost(n,b) {
  const c=n.surface;
  if(c===b || b.kind!==0 || b.round || b.minY<c.minY-margin || b.maxY>c.maxY+margin) return false;
  if(n.x) return b.minZ>=c.minZ && b.maxZ<=c.maxZ && (n.x>0 ? b.maxX<=c.maxX : b.minX>=c.minX);
  return b.minX>=c.minX && b.maxX<=c.maxX && (n.z>0 ? b.maxZ<=c.maxZ : b.minZ>=c.minZ);
}

// Once braced, settle the narrower mesh against the post as well.
// Slide it along the ramp so the floor clearance is unchanged.
function seatAtPost(mesh,support,radius,count,elapsed) {
  const {position:p,payload}=mesh;
  const ease=MathUtils.smoothstep(elapsed,0,.14);
  for(let i=0;i<count;i++) {
    const n=planes[i];
    if(n.y!==0 || n.distance>radius+.0001 || n.gap===-Infinity) continue;
    const dot=support.dot(n);
    if(dot>=0 || dot<=-.9) continue;
    // The spoon can project past the side of a narrow upright.
    // Only triangles spanning the width of the post can stop it.
    const c=n.surface;
    if(!c.round && (Math.abs(n.x)===1 || Math.abs(n.z)===1)) {
      const side=n.x ? p.z+offset.z : p.x+offset.x;
      const lo=(n.x?c.minZ:c.minX)-side,hi=(n.x?c.maxZ:c.maxX)-side;
      across.set(n.z?1:0,0,n.x?1:0).applyQuaternion(body);
      local.copy(n).applyQuaternion(body);
      const gap=clippedGap(payload.geometry,mesh.scale.x,n.distance,lo-margin,hi+margin);
      if(Number.isFinite(gap)) {
        n.gap=margin-gap;
        for(let j=0;j<count;j++) if(behindPost(n,planes[j].surface)) planes[j].gap=-Infinity;
      }
    }
    across.copy(n).addScaledVector(support,-dot);
    offset.addScaledVector(across,ease*(n.gap-n.dot(offset))/(1-dot*dot));
  }
}

// A tangent at the collision sphere is conservative. The tip of a long
// canister can hang over the rim while its body stays clear of the metal.
// Find a separating plane nearer the payload and close the extra gap.
// Translating up to that plane keeps every vertex outside the cylinder.
const bearing=new Vector3();
function seatOnDrum(p,n,geometry,scale,radius,count) {
  const c=n.surface;
  const x=p.x-(c.minX+c.maxX)*.5,z=p.z-(c.minZ+c.maxZ)*.5;
  const r=(c.maxX-c.minX)*.5;
  if(n.y<0 || (n.y===1 && x*x+z*z<(r-.14)**2)) return;
  const weight=1-MathUtils.smoothstep(n.distance-radius,0,.095);
  if(weight<=0) return;
  const {position}=geometry.attributes,side=Math.atan2(z,x),pitch=Math.asin(MathUtils.clamp(n.y,0,1));
  const rim=p.y>c.maxY-.13;
  const clearance=Math.max(0,offset.dot(n)-n.gap);
  let nearest=Infinity,best,azimuth,slope,lo=0,hi;
  const probe=(a,b)=>{
    const flat=Math.cos(b);
    axis.set(flat*Math.cos(a),Math.sin(b),flat*Math.sin(a));
    const gap=(x+offset.x)*axis.x+(z+offset.z)*axis.z+
      (p.y+offset.y-c.maxY)*axis.y-r*flat-extent(position,scale,axis,lo,hi)-margin;
    if(gap<=best+1e-9) return;
    best=gap;azimuth=a;slope=b;
  };
  // At the lip, a ring or lever can project past the edge while the
  // centre still floats. Keep the separate authored parts in the test
  // even though the renderer draws them together.
  const parts=rim && count===1 && geometry.userData?.contacts;
  for(let i=0;i<(parts ? parts.length : 1);i++) {
    hi=parts ? lo+parts[i] : position.array.length;
    azimuth=side;slope=pitch;best=clearance;
    if(parts) probe(side,pitch);
    if(rim) { probe(side,0); probe(side,Math.PI*.5); }
    for(let step=.23;step>.005 && best<nearest;step*=.5) {
      const a=azimuth,b=slope;
      if(b<Math.PI*.5) { probe(a-step,b);probe(a+step,b); }
      if(rim) {
        // A long flat against a round lip sometimes needs a change in
        // both angles before it clears either end of the canister.
        const low=Math.max(0,b-step*2),high=Math.min(Math.PI*.5,b+step*2);
        if(b>0) probe(azimuth,low);
        if(b<Math.PI*.5) probe(azimuth,high);
        if(parts && best<nearest && a===azimuth && b===slope) {
          if(b>0) { probe(a-step,low);probe(a+step,low); }
          if(high<Math.PI*.5) { probe(a-step,high);probe(a+step,high); }
        }
      }
    }
    if(best<=clearance+1e-6) return;
    if(best<nearest) {
      nearest=best;
      bearing.set(Math.cos(slope)*Math.cos(azimuth),Math.sin(slope),Math.cos(slope)*Math.sin(azimuth));
    }
    lo=hi;
  }
  let shift=(nearest-clearance)*weight;
  if(shift<=1e-6) return;
  for(let i=0;i<count;i++) {
    const other=planes[i],toward=other.dot(bearing);
    if(n!==other && toward>1e-7) shift=Math.min(shift,(other.dot(offset)-other.gap)/toward);
  }
  if(shift>0) {
    n.copy(bearing);
    n.gap=offset.dot(bearing)-nearest;
    offset.addScaledVector(bearing,-shift);
  }
}

// The collision sphere is shared with the throw guide, scoring and AI.
// Only the visible mesh moves inside that frame. Start on the nearest
// support, then slide along it to clear a nearby wall or step.
export function fitGrenade(mesh,world,radius,smoke,depart,elapsed,rest) {
  const {payload,position:p}=mesh;
  if(!payload) return;
  payload.position.set(0,0,0);
  payload.quaternion.identity();
  if(!world) return;
  const {x,y,z}=p;
  let count=0,support=null;
  for(const c of world._query(x-reach,z-reach,x+reach,z+reach)) {
    if(c.noRay) continue;
    const d=reach-world.sphereSurface(c,x,y,z,reach,contact);
    if(d<=0 || d>=reach) continue;
    const n=planes[count]??=new Vector3();
    n.set(contact.nx,contact.ny,contact.nz);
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
    if(rest && support.surface.kind===1) seatAtPost(mesh,support,radius,count,elapsed);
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
  if(count===1 && support && support.distance<=radius+.0001 && !support.surface.ground && !support.surface.round)
    seatAtLip(world,support.surface,p,payload.geometry,mesh.scale.x);
  for(let i=0;i<count;i++) if(planes[i].surface.round)
    seatOnDrum(p,planes[i],payload.geometry,mesh.scale.x,radius,count);
  payload.position.copy(offset).applyQuaternion(inverse).divideScalar(mesh.scale.x);
}
