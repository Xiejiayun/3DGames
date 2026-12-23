import * as T from 'three';
import { upload } from './particle-batch.js';

const sectors=128,reach=7.5,duration=.48;
const angle=Math.PI*2/sectors;
const xDir=new Float32Array(sectors+1),zDir=new Float32Array(sectors+1);
const midX=new Float64Array(sectors),midZ=new Float64Array(sectors);
for(let i=0;i<=sectors;i++) {
  xDir[i]=Math.cos(angle*i);
  zDir[i]=Math.sin(angle*i);
  if(i<sectors) {
    midX[i]=Math.cos(angle*(i+.5));
    midZ[i]=Math.sin(angle*(i+.5));
  }
}
const hit={};

// Bound the entire sector, including obstacles too narrow to hit its
// centre ray. At radius t the range of a coordinate is v*t ± spread*t.
const spread=2*Math.sin(angle/4);
let near,far;
function above(v,min) {
  if(v>0) near=Math.max(near,min/v);
  else if(v<0) far=Math.min(far,min/v);
  else if(min>0) return false;
  return near<=far;
}

function limit(columns,x,y,z,dx,dz,kx,kz,max) {
  const dy=kx*dx+kz*dz,sy=spread*(Math.abs(kx)+Math.abs(kz));
  for(const c of columns) {
    near=0;far=max;
    if(!above(dx+spread,c.minX-x) || !above(-dx+spread,x-c.maxX) ||
       !above(dz+spread,c.minZ-z) || !above(-dz+spread,z-c.maxZ) ||
       !above(dy+sy,c.minY-y) || !above(-dy+sy,y-c.maxY)) continue;
    if(c.kind===1) {
      const xRamp=c.axis===0,lo=xRamp?c.minX:c.minZ,hi=xRamp?c.maxX:c.maxZ;
      const slope=(c.yHigh-c.yLow)*c.dir/(hi-lo);
      const top=c.yLow+slope*((xRamp?x:z)-(slope>0?lo:hi));
      if(!above(slope*(xRamp?dx:dz)-dy+sy+spread*Math.abs(slope),y-top)) continue;
    }
    max=Math.max(0,near-.006);
    if(!max) break;
  }
  return max;
}

// A low dust front only travels over the face below the detonation.
// Keep the clipped rim, not collider references, for a later rewind.
export function pressureFootprint(world,x,y,z,skip) {
  const drop=world.raycast(x,y+.2,z,0,-1,0,1.2,skip,hit);
  if(drop<0 || hit.ny<.5 || hit.col.round) return null;
  const {col:c,nx,ny,nz}=hit,kx=-nx/ny,kz=-nz/ny;
  y+=.23-drop;
  const room=new Float32Array(sectors);
  const columns=world._query(x-reach,z-reach,x+reach,z+reach)
    .filter(b=>b!==c && b!==skip && !b.noRay && b.minX<x+reach && b.maxX>x-reach &&
      b.minZ<z+reach && b.maxZ>z-reach);
  for(let i=0;i<sectors;i++) {
    const dx=midX[i],dz=midZ[i];
    let max=reach;
    if(dx+spread>0) max=Math.min(max,(c.maxX-x)/(dx+spread));
    if(dx-spread<0) max=Math.min(max,(c.minX-x)/(dx-spread));
    if(dz+spread>0) max=Math.min(max,(c.maxZ-z)/(dz+spread));
    if(dz-spread<0) max=Math.min(max,(c.minZ-z)/(dz-spread));
    room[i]=limit(columns,x,y,z,dx,dz,kx,kz,Math.max(0,max));
  }
  return {x,y,z,kx,kz,room};
}

export class PressureFront {
  constructor(scene,capacity) {
    const geo=new T.BufferGeometry(),n=capacity*sectors*6;
    const attr=num=>new T.BufferAttribute(new Float32Array(n*num),num).setUsage(T.DynamicDrawUsage);
    geo.setAttribute('position',this.points=attr(3));
    geo.setAttribute('color',this.colors=attr(4));
    const index=new Uint16Array(n*2);
    for(let j=0;j<n;j+=6) {
      index.set([j,j+1,j+2,j+2,j+1,j+3, j+2,j+3,j+4,j+4,j+3,j+5],j*2);
    }
    geo.setIndex(new T.BufferAttribute(index,1));
    const mat=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
      side:T.DoubleSide,blending:T.AdditiveBlending,toneMapped:false,fog:false});
    mat.forceSinglePass=true;
    this.mesh=new T.Mesh(geo,mat);
    this.mesh.frustumCulled=this.mesh.visible=false;
    this.count=0;
    scene.add(this.mesh);
  }

  add(footprint,age,gain) {
    if(!footprint || age>=duration || !gain) return;
    const {x,y,z,kx,kz,room}=footprint;
    const u=age/duration,radius=.35+(reach-.35)*(1-(1-u)**2),band=.16+.37*u;
    const power=gain*.43*(1-u);
    for(let i=0;i<sectors;i++) {
      const cap=room[i];
      if(cap<=radius-band) continue;
      for(let side=-1;side<=1;side++) {
        const d=Math.min(cap,radius+band*side);
        const alpha=power*Math.max(0,1-Math.abs(radius-d)/band);
        for(let j=i;j<=i+1;j++) {
          const a=d*xDir[j],b=d*zDir[j];
          this.points.setXYZ(this.count,x+a,y+a*kx+b*kz,z+b);
          this.colors.setXYZW(this.count++,1,.78,.49,alpha);
        }
      }
    }
  }

  show() {
    const {mesh,count}=this;
    mesh.visible=count>0;
    mesh.geometry.setDrawRange(0,count*2);
    if(count) {
      upload(this.points,count);
      upload(this.colors,count);
    }
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
