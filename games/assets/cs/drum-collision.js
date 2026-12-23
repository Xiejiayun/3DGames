// The grid still holds axis-aligned bounds. Only barrels request the
// circular footprint inside them. Radius includes the rolled metal lip.
export function overlapsDrum(c,x,z,pad=0) {
  const dx=x-(c.minX+c.maxX)*.5,dz=z-(c.minZ+c.maxZ)*.5;
  const radius=(c.maxX-c.minX)*.5+pad;
  return dx*dx+dz*dz<radius*radius;
}

// Intersect an infinite horizontal line with the footprint. A ray,
// a walking segment and a rain streak use different parameter units.
// The caller clips the interval to the required length and height.
export function drumSpan(c,x,z,dx,dz,pad,out) {
  x-=(c.minX+c.maxX)*.5;
  z-=(c.minZ+c.maxZ)*.5;
  const radius=(c.maxX-c.minX)*.5+pad;
  const speed2=dx*dx+dz*dz;
  if(speed2<1e-20) {
    if(x*x+z*z>radius*radius+1e-12) return false;
    out.entry=-Infinity;out.exit=Infinity;
    return true;
  }
  // A perpendicular distance avoids subtracting squared ranges when
  // a distant shot grazes a small barrel.
  const cross=x*dz-z*dx;
  const chord=radius*radius*speed2-cross*cross;
  if(chord < -1e-12*speed2) return false;
  const half=Math.sqrt(Math.max(0,chord)),centre=-(x*dx+z*dz);
  out.entry=(centre-half)/speed2;
  out.exit=(centre+half)/speed2;
  return true;
}

// A moving sphere can hit the lid, the side or the ring between them.
// Project onto the finite cylinder so an oblique rim strike has both
// horizontal and vertical impulse. Return the deepest contact only.
export function drumContact(c,x,y,z,r,out,deepest) {
  if(y>c.maxY+r || y<c.minY-r) return deepest;
  const dx=x-(c.minX+c.maxX)*.5,dz=z-(c.minZ+c.maxZ)*.5;
  const radius=(c.maxX-c.minX)*.5,d=Math.sqrt(dx*dx+dz*dz);
  const side=d-radius,top=y-c.maxY,base=c.minY-y;
  const above=Math.max(top,base);
  const edge=Math.max(0,side),rise=Math.max(0,above);
  const distance=Math.sqrt(edge*edge+rise*rise);
  const depth=r-(distance>0 ? distance : Math.max(side,above));
  if(depth<=deepest) return deepest;
  const horizontal=distance>0 ? edge/distance : Number(side>above);
  const vertical=distance>0 ? rise/distance : 1-horizontal;
  out.nx=d>0 ? horizontal*dx/d : horizontal;
  out.nz=d>0 ? horizontal*dz/d : 0;
  out.ny=top>=base ? vertical : -vertical;
  out.depth=depth;
  out.col=c;
  return depth;
}

// An end-of-step sample can miss the whole overlap when the combined
// diameters just exceed the slot width. A crossing of the line between
// the two centres must stay on its entry side, even on that fast step.
export function crossedDrumGap(cols,x,y,z,p,r,hit) {
  for(let i=0;i<cols.length;i++) {
    const a=cols[i];
    if(!a.round || a.noRay || p.x<a.minX-r || p.x>a.maxX+r || p.z<a.minZ-r || p.z>a.maxZ+r) continue;
    const ax=(a.minX+a.maxX)*.5,az=(a.minZ+a.maxZ)*.5;
    const u=(a.maxX-a.minX)*.5+r;
    for(let j=0;j<cols.length;j++) {
      const b=cols[j];
      if(b===a || !b.round || b.noRay) continue;
      const dx=(b.minX+b.maxX)*.5-ax,dz=(b.minZ+b.maxZ)*.5-az;
      const v=(b.maxX-b.minX)*.5+r,d2=dx*dx+dz*dz;
      if(d2>=(u+v)**2 || d2<=(u-v)**2) continue;
      const before=(z-az)*dx-(x-ax)*dz,after=(p.z-az)*dx-(p.x-ax)*dz;
      if(before===0 || before*after>0) continue;
      const t=before/(before-after),height=y+t*(p.y-y);
      if(height<Math.max(a.minY,b.minY) || height>Math.min(a.maxY,b.maxY)) continue;
      const along=(x+t*(p.x-x)-ax)*dx+(z+t*(p.z-z)-az)*dz;
      if(along<0 || along>d2) continue;
      const mid=(d2+u*u-v*v)*.5,d=Math.sqrt(d2);
      const sign=Math.sign(before);
      hit.nx=-sign*dz/d;hit.nz=sign*dx/d;hit.ny=0;
      hit.depth=Math.sqrt(Math.max(0,u*u-mid*mid/d2))+Math.abs(after)/d;
      hit.col=along<mid ? a : b;
      return true;
    }
  }
  return false;
}

// In a slot narrower than the sphere, correcting against each drum in
// turn pushes it through the opposite side. Use the nearest intersection
// of the two expanded footprints, on the same side as the approach.
export function clearDrumGap(cols,x,y,z,r,hit) {
  const a=hit.col,ax=(a.minX+a.maxX)*.5,az=(a.minZ+a.maxZ)*.5;
  const u=(a.maxX-a.minX)*.5+r;
  for(const b of cols) {
    if(!b.round || b===a || b.noRay || y<b.minY || y>b.maxY) continue;
    const bx=(b.minX+b.maxX)*.5,bz=(b.minZ+b.maxZ)*.5;
    const v=(b.maxX-b.minX)*.5+r,dx=bx-ax,dz=bz-az,d2=dx*dx+dz*dz;
    if(d2>=(u+v)**2 || d2<=(u-v)**2) continue;
    if((x+hit.nx*hit.depth-bx)**2+(z+hit.nz*hit.depth-bz)**2>=v*v-1e-12) continue;
    const along=(d2+u*u-v*v)/(2*d2);
    const sign=(z-az)*dx-(x-ax)*dz<0 ? -1 : 1;
    const across=sign*Math.sqrt(Math.max(0,u*u/d2-along*along));
    const tx=ax+along*dx-across*dz-x,tz=az+along*dz+across*dx-z;
    const depth=Math.hypot(tx,tz);
    if(depth>1e-9) {
      hit.nx=tx/depth;hit.nz=tz/depth;hit.depth=depth;
    }
    return;
  }
}

// Sweeping X then Z can hit an imaginary intermediate position on a
// diagonal pass. On level ground, slide along the first tangent, then
// test the remaining motion against any other barrel in the group.
// Leave steps, walls and overhangs to the normal height-aware solver.
export function slideDrums(world,body,dt,span) {
  const {pos:p,vel:v,radius:r}=body;
  const reach=r+Math.sqrt(v.x*v.x+v.z*v.z)*dt;
  const cols=world._query(p.x-reach,p.z-reach,p.x+reach,p.z+reach);
  const step=body.onGround ? body.step : body.airStep;
  let nearby=false;
  for(const c of cols) {
    if(c.ground || c.maxY<=p.y+.001 || c.minY>=p.y+body.height-.001 ||
       c.minX>=p.x+reach || c.maxX<=p.x-reach || c.minZ>=p.z+reach || c.maxZ<=p.z-reach) continue;
    if(!c.round || c.maxY<=p.y+step || overlapsDrum(c,p.x,p.z,r-world.EPS)) return false;
    nearby=true;
  }
  if(!nearby) return false;

  for(let bounce=0;bounce<3 && dt>0;bounce++) {
    let first=dt,hit=null;
    for(const c of cols) {
      if(!c.round || c.maxY<=p.y+step || c.minY>=p.y+body.height-.001) continue;
      const x=p.x-(c.minX+c.maxX)*.5,z=p.z-(c.minZ+c.maxZ)*.5;
      if(v.x*x+v.z*z>=-1e-9 || !drumSpan(c,p.x,p.z,v.x,v.z,r+world.EPS,span)) continue;
      if(span.entry<first && span.exit>0) {first=Math.max(0,span.entry);hit=c;}
    }
    p.x+=v.x*first;
    p.z+=v.z*first;
    if(!hit) break;
    dt-=first;
    const nx=p.x-(hit.minX+hit.maxX)*.5,nz=p.z-(hit.minZ+hit.maxZ)*.5;
    const impulse=(nx*v.x+nz*v.z)/(nx*nx+nz*nz);
    v.x-=impulse*nx;v.z-=impulse*nz;
    if(Math.abs(impulse*nx)>1e-9) body.hitX=true;
    if(Math.abs(impulse*nz)>1e-9) body.hitZ=true;
  }
  return true;
}
