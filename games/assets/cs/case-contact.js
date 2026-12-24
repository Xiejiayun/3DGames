import * as T from 'three';

const axis=new T.Vector3(),fromAxis=new T.Vector3(),toAxis=new T.Vector3();
const guard=.00035;

// Extent of the complete cylinder along a plane normal. The long axis
// contributes most of it when the open end is pointing into the floor.
function extent(scale,dot) {
  return Math.abs(dot)*scale.z*.5+scale.x*Math.sqrt(Math.max(0,1-dot*dot));
}

// Clip a single 120 Hz flight step against the expanded faces of a
// collider. Keep the entry plane even if the far end of this step is
// already on the other side of a thin sheet.
class Sweep {
  plane(x,y,z,h) {
    const a=this.from,b=this.to;
    const start=x*a.x+y*a.y+z*a.z-h-this.margin-
      extent(this.scale,x*fromAxis.x+y*fromAxis.y+z*fromAxis.z);
    const end=x*b.x+y*b.y+z*b.z-h-this.margin-
      extent(this.scale,x*toAxis.x+y*toAxis.y+z*toAxis.z);
    if(start>0 && end>0) return false;
    if(end>0) this.leave=Math.min(this.leave,start/(start-end));
    const at=start>0 ? start/(start-end) : 0;
    if(at>this.enter || (at===0 && !this.enter && start>this.nearest)) {
      this.enter=at;this.nearest=start;
      this.x=x;this.y=y;this.z=z;this.h=h;
    }
    return this.enter<=this.leave;
  }

  shape(c) {
    this.enter=0;this.leave=1;this.nearest=-Infinity;
    if(!this.plane(0,1,0,c.maxY) || !this.plane(0,-1,0,-c.minY)) return false;
    if(c.round) {
      const x=(c.minX+c.maxX)*.5,z=(c.minZ+c.maxZ)*.5,r=(c.maxX-c.minX)*.5;
      const dx=this.from.x-x,dz=this.from.z-z,tx=this.to.x-x,tz=this.to.z-z;
      const a=Math.hypot(dx,dz),b=Math.hypot(tx,tz);
      if(a>1e-6 && !this.plane(dx/a,0,dz/a,r+(x*dx+z*dz)/a)) return false;
      if(b>1e-6 && !this.plane(tx/b,0,tz/b,r+(x*tx+z*tz)/b)) return false;
    } else {
      if(!this.plane(1,0,0,c.maxX) || !this.plane(-1,0,0,-c.minX) ||
         !this.plane(0,0,1,c.maxZ) || !this.plane(0,0,-1,-c.minZ)) return false;
      if(c.kind===1) {
        const lo=c.axis===0?c.minX:c.minZ,hi=c.axis===0?c.maxX:c.maxZ;
        const slope=c.dir*(c.yHigh-c.yLow)/(hi-lo),k=1/Math.hypot(slope,1);
        const h=(c.yLow-slope*(c.dir>0?lo:hi))*k;
        if(!this.plane(c.axis===0?-slope*k:0,k,c.axis===2?-slope*k:0,h)) return false;
      }
    }
    return this.enter>0 || this.leave===1;
  }

  cast(world,from,to,before,after,scale,margin=guard) {
    const r=scale.z*.5+scale.x+margin;
    const x0=Math.min(from.x,to.x)-r,x1=Math.max(from.x,to.x)+r;
    const z0=Math.min(from.z,to.z)-r,z1=Math.max(from.z,to.z)+r;
    const y0=Math.min(from.y,to.y)-r,y1=Math.max(from.y,to.y)+r;
    const list=world._query(x0,z0,x1,z1);
    this.from=from;this.to=to;this.scale=scale;this.margin=margin;
    this.col=null;this.time=2;
    let setup=false;
    for(const c of list) {
      if(c.noRay || y0>c.maxY || y1<c.minY || x0>c.maxX || x1<c.minX || z0>c.maxZ || z1<c.minZ) continue;
      if(!setup) {
        fromAxis.set(0,0,1).applyQuaternion(before);
        toAxis.set(0,0,1).applyQuaternion(after);
        setup=true;
      }
      if(this.shape(c) && this.enter<this.time) {
        this.time=this.enter;this.col=c;
        this.nx=this.x;this.ny=this.y;this.nz=this.z;this.offset=this.h;
      }
    }
    return this.col ? this : null;
  }
}

// The returned contact is borrowed until the next cast. A replay
// retains plane coefficients and any limit on tilt, never colliders.
const sweep=new Sweep();
export function caseSweep(world,from,to,before,after,scale,margin) {
  return sweep.cast(world,from,to,before,after,scale,margin);
}

const turn=new T.Quaternion(),side=new T.Vector3();
export function placeCase(pos,spin,scale,plane,rest=false) {
  axis.set(0,0,1).applyQuaternion(spin);
  const {nx,ny,nz,offset}=plane;
  if(plane.limit!=null) {
    const dot=nx*axis.x+nz*axis.z;
    if(Math.abs(dot)>plane.limit+1e-9) {
      side.copy(axis);
      side.x-=nx*dot;side.z-=nz*dot;
      if(side.lengthSq()<1e-10) side.set(nz,0,-nx);
      const bound=Math.sign(dot)*plane.limit;
      side.setLength(Math.sqrt(1-bound*bound));
      side.x+=nx*bound;side.z+=nz*bound;
      spin.premultiply(turn.setFromUnitVectors(axis,side));
      axis.copy(side);
    }
  }
  const depth=offset+extent(scale,nx*axis.x+ny*axis.y+nz*axis.z)+(rest ? .00016 : guard+.00012)-
    (nx*pos.x+ny*pos.y+nz*pos.z);
  if(depth>0 || rest) {
    pos.x+=depth*nx;pos.y+=depth*ny;pos.z+=depth*nz;
  }
}

// At the pier a 51 mm case can tumble into a 50 mm gap. Once both
// opposing sides touch, tip it only enough to fit between those planes.
export function casePlane({nx,ny,nz,offset},planes,scale) {
  const plane={nx,ny,nz,offset};
  if(!ny) for(const p of planes) {
    if(p.nx*nx+p.nz*nz>-.999999) continue;
    const half=-(p.offset+offset)*.5-guard-.0002;
    const length=scale.z*.5,r=scale.x,diagonal=Math.hypot(length,r);
    if(half>=r && half<diagonal) {
      plane.limit=Math.sin(Math.asin(half/diagonal)-Math.atan2(r,length));
    }
  }
  return plane;
}

// An end can catch on a ledge while the centre is already beyond it.
// In that case the lip tips the case away from the support.
const nearby={};
export function edgeMotion(d,p,c,world,spin,scale) {
  if(c.round) {
    d.set(p.x-(c.minX+c.maxX)*.5,0,p.z-(c.minZ+c.maxZ)*.5);
    if(d.lengthSq()<=(c.maxX-c.minX)**2*.25) return false;
  } else {
    d.set(p.x-T.MathUtils.clamp(p.x,c.minX,c.maxX),0,p.z-T.MathUtils.clamp(p.z,c.minZ,c.maxZ));
    const overhang=d.length();
    if(overhang<1e-6) return false;
    d.divideScalar(overhang);
    // A tip can be caught between a high wall and a lower ledge.
    // Roll parallel to the lip. If even the diameter won't go through,
    // the wall stops the case on top instead.
    const wall=world.raycast(p.x,p.y,p.z,d.x,0,d.z,scale.z+scale.x,c,nearby);
    if(wall>=0 && !nearby.ny) {
      side.set(d.z,0,-d.x);
      axis.set(0,0,1).applyQuaternion(spin);
      if(axis.dot(side)<0) side.negate();
      spin.premultiply(turn.setFromUnitVectors(axis,side));
      const room=wall+overhang-2*(scale.x+guard+.0002);
      if(room<=0) {
        p.addScaledVector(d,-overhang-.0002);
        return false;
      }
      if(room<.004) {
        p.addScaledVector(d,(wall-overhang)*.5);
        return 'slot';
      }
    }
  }
  d.normalize();
  return 'roll';
}

// A case touching a ramp and its apron lies along their intersection.
// Fit its radius against both planes in one solve, avoiding alternating
// floor and slope corrections on consecutive passes.
export function settleSeam(pos,spin,scale,a,b) {
  const dot=a.nx*b.nx+a.ny*b.ny+a.nz*b.nz,det=1-dot*dot;
  if(det<.001) return false;
  const radius=scale.x+.00016;
  const ha=a.offset+radius-(a.nx*pos.x+a.ny*pos.y+a.nz*pos.z);
  const hb=b.offset+radius-(b.nx*pos.x+b.ny*pos.y+b.nz*pos.z);
  const s=(ha-dot*hb)/det,t=(hb-dot*ha)/det;
  const dx=a.nx*s+b.nx*t,dy=a.ny*s+b.ny*t,dz=a.nz*s+b.nz*t;
  if(dx*dx+dy*dy+dz*dz>scale.z*scale.z) return false;
  side.set(a.ny*b.nz-a.nz*b.ny,a.nz*b.nx-a.nx*b.nz,a.nx*b.ny-a.ny*b.nx).normalize();
  axis.set(0,0,1).applyQuaternion(spin);
  if(axis.dot(side)<0) side.negate();
  spin.premultiply(turn.setFromUnitVectors(axis,side));
  pos.x+=dx;pos.y+=dy;pos.z+=dz;
  return true;
}

const mid=new T.Vector3(),rotation=new T.Quaternion();
// When tipping on a lip or settling on the floor, a side wall can be
// clear at both ends of the tick and still intersect the turning rim.
export function guardTurn(world,from,to,before,after,scale,planes) {
  for(const t of [.25,.5,.75]) {
    mid.lerpVectors(from,to,t);
    rotation.slerpQuaternions(before,after,t);
    for(const plane of planes) placeCase(mid,rotation,scale,plane);
    const touch=caseSweep(world,mid,mid,rotation,rotation,scale,0);
    if(touch) planes.push(casePlane(touch,planes,scale));
  }
}
