// Walkable objective zones are vertical cylinders. The painted rim is
// inside, and the upper and lower floor limits are both open.
const floorBand=.85;

export function inZone(p,centre,radius) {
  return Math.abs(p.y-centre.y)<floorBand && Math.hypot(p.x-centre.x,p.z-centre.z)<=radius;
}

// First fraction of the segment inside the circle and on the right floor.
// Both endpoints may lie outside, for instance when cutting a corner.
export function entryAt(a,b,gate,radius) {
  const x=a.x-gate.x,y=a.y-gate.y,z=a.z-gate.z;
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
  const h=dx*dx+dz*dz,k=x*x+z*z-radius*radius;
  let lo=0,hi=1;
  if(h>1e-12) {
    const dot=x*dx+z*dz,disc=dot*dot-h*k;
    if(disc<0) return Infinity;
    const root=Math.sqrt(disc);
    lo=Math.max(0,(-dot-root)/h);
    hi=Math.min(1,(-dot+root)/h);
  } else if(k>0) return Infinity;
  if(Math.abs(dy)>1e-9) {
    const mid=-y/dy,reach=floorBand/Math.abs(dy);
    if(hi<=mid-reach || lo>=mid+reach) return Infinity;
    lo=Math.max(lo,mid-reach);
  } else if(Math.abs(y)>=floorBand) return Infinity;
  return lo<=hi ? lo : Infinity;
}
