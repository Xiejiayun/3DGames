// Only one crate or thin metal panel can be crossed in a shot. Check the
// actual exit face: a narrow railing is not thin along its entire length.
function exitFace(entry,origin,dx,dy,dz,scoped) {
  const c=entry.col;
  if(c.kind!==0 || c.ground || c.round || c.drum) return null;
  if(c.mat!=='wood' && !(scoped && c.mat==='metal')) return null;
  const far=(v,d,lo,hi)=>Math.abs(d)<1e-9 ? Infinity : ((d>0 ? hi : lo)-v)/d;
  const x=far(origin.x,dx,c.minX,c.maxX);
  const y=far(origin.y,dy,c.minY,c.maxY);
  const z=far(origin.z,dz,c.minZ,c.maxZ);
  const t=Math.min(x,y,z);
  if(t-entry.t<1e-5) return null;
  const nx=t===x ? Math.sign(dx) : 0;
  const ny=!nx && t===y ? Math.sign(dy) : 0;
  const nz=!nx && !ny ? Math.sign(dz) : 0;
  if(c.mat==='metal') {
    const thickness=nx ? c.maxX-c.minX : ny ? c.maxY-c.minY : c.maxZ-c.minZ;
    if(thickness>.25 || nx!==-entry.nx || ny!==-entry.ny || nz!==-entry.nz) return null;
  }
  return {t,nx,ny,nz,col:c};
}

// Resolve the whole path before playing effects. A second wall, a fuel
// drum, a person and open air must agree for damage, decals and playback.
export function playerShot(world,actors,origin,dx,dy,dz,scoped,range) {
  const {x,y,z}=origin, first={};
  const front=world.raycast(x,y,z,dx,dy,dz,range,null,first);
  const direct=actors.raycast(x,y,z,dx,dy,dz,front<0 ? range : front);
  if(direct || front<0) return {target:direct,scale:1};
  const exit=exitFace(first,origin,dx,dy,dz,scoped);
  if(!exit || exit.t>=range) return {surface:first,scale:1};
  const last={};
  const back=world.raycast(x,y,z,dx,dy,dz,range,first.col,last);
  if(back>=0 && back<exit.t) return {surface:first,scale:1};
  const target=actors.raycast(x,y,z,dx,dy,dz,back<0 ? range : back);
  if(target && target.t<exit.t) return {surface:first,scale:1};
  const scale=first.col.mat==='wood' ? (scoped ? .8 : .55) : .4;
  return {entry:first,exit,target,surface:(target || back<0) ? null : last,scale};
}
