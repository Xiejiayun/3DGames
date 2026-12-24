import * as T from 'three';

const forward = new T.Vector3(0,0,1);

// Clip a textured polygon to the positive side of a plane. Interpolate UVs
// along each cut edge so an impact at a corner keeps its original scale.
function clip(vertices, distance) {
  if (!vertices.length) return vertices;
  const result=[];
  let a=vertices.at(-1), da=distance(a);
  for (const b of vertices) {
    const db=distance(b);
    if ((da<0)!==(db<0)) {
      const k=da/(da-db);
      result.push({
        x:a.x+(b.x-a.x)*k, y:a.y+(b.y-a.y)*k, z:a.z+(b.z-a.z)*k,
        u:a.u+(b.u-a.u)*k, v:a.v+(b.v-a.v)*k,
      });
    }
    if (db>=0) result.push(b);
    a=b; da=db;
  }
  return result;
}

// Keep render geometry out of the collision grid and its replay copies.
// The three decoded meshes share one scratch buffer, never a recorded mark.
const skins=new WeakMap();
let projected=new Float32Array(0);
export function registerDrum(barrel,yaw,whole,spent) {
  skins.set(barrel.col,{whole,spent,x:barrel.x,z:barrel.z,cos:Math.cos(yaw),sin:Math.sin(yaw)});
}

function drumMark(c,x,y,z,normal,right,up) {
  const skin=skins.get(c);
  if(!skin) return;
  const down=!!c.drum?.done;
  const geometry=down?skin.spent:skin.whole;
  const pos=geometry.attributes.position,indices=geometry.index?.array;
  const count=indices?.length??pos.count;
  // Put each vertex into decal space once. A narrow depth range
  // includes the folded lid but excludes the back of the cylinder.
  if(projected.length<pos.count*6) projected=new Float32Array(pos.count*6);
  const p=projected,reach=.08;
  right.divideScalar(right.lengthSq());
  up.divideScalar(up.lengthSq());
  for(let i=0,j=0;i<pos.count;i++,j+=6) {
    const lx=pos.getX(i),lz=pos.getZ(i);
    const wx=skin.x+skin.cos*lx+skin.sin*lz,wz=skin.z+skin.cos*lz-skin.sin*lx;
    const dx=wx-x,dy=pos.getY(i)-y,dz=wz-z;
    p[j]=wx;p[j+1]=pos.getY(i);p[j+2]=wz;
    p[j+3]=.5+dx*right.x+dy*right.y+dz*right.z;
    p[j+4]=.5+dx*up.x+dy*up.y+dz*up.z;
    p[j+5]=dx*normal.x+dy*normal.y+dz*normal.z;
  }
  const data=[];
  const vertex=i=>({x:p[i],y:p[i+1],z:p[i+2],u:p[i+3],v:p[i+4]});
  // A cut exactly on the edge can still round to a tiny negative UV.
  const unit=t=>Math.max(0,Math.min(1,t));
  const append=q=>data.push(q.x,q.y,q.z,unit(q.u),unit(q.v));
  const depth=q=>(q.x-x)*normal.x+(q.y-y)*normal.y+(q.z-z)*normal.z+reach;
  for(let i=0;i<count;i+=3) {
    const a=(indices?indices[i]:i)*6,b=(indices?indices[i+1]:i+1)*6,k=(indices?indices[i+2]:i+2)*6;
    if(Math.max(p[a+5],p[b+5],p[k+5])< -reach) continue;
    const u=p[a+3],v=p[a+4],s=p[b+3],t=p[b+4],m=p[k+3],n=p[k+4];
    if(Math.max(u,s,m)<=0 || Math.min(u,s,m)>=1 || Math.max(v,t,n)<=0 || Math.min(v,t,n)>=1) continue;
    // UV winding is positive on faces turned toward the projector.
    if((s-u)*(n-v)-(m-u)*(t-v)<=1e-9) continue;
    let poly=[vertex(a),vertex(b),vertex(k)];
    if(Math.min(p[a+5],p[b+5],p[k+5])< -reach) poly=clip(poly,depth);
    if(Math.min(u,s,m)<0) poly=clip(poly,q=>q.u);
    if(Math.max(u,s,m)>1) poly=clip(poly,q=>1-q.u);
    if(Math.min(v,t,n)<0) poly=clip(poly,q=>q.v);
    if(Math.max(v,t,n)>1) poly=clip(poly,q=>1-q.v);
    for(let j=2;j<poly.length;j++) {
      // Cuts through an exact rim vertex may produce a repeated
      // corner. Drop it before it reaches the GPU or the replay.
      const first=poly[0],prev=poly[j-1],last=poly[j];
      if((prev.u-first.u)*(last.v-first.v)-(prev.v-first.v)*(last.u-first.u)<=1e-7) continue;
      append(first);append(prev);append(last);
    }
  }
  if(!data.length) return;
  return {triangles:new Float32Array(data),bit:c.drum?1<<c.drum.i:0,down};
}

export function footprint(world,c,x,y,z,normal,size,angle,height) {
  const rotation=new T.Quaternion().setFromUnitVectors(forward,normal);
  const cos=Math.cos(angle), sin=Math.sin(angle);
  const right=new T.Vector3(cos,sin,0).applyQuaternion(rotation).multiplyScalar(size);
  const up=new T.Vector3(-sin,cos,0).applyQuaternion(rotation).multiplyScalar(height);
  if(c.round) return drumMark(c,x,y,z,normal,right,up);
  const corner=(u,v)=>({
    x:x+(u-.5)*right.x+(v-.5)*up.x,
    y:y+(u-.5)*right.y+(v-.5)*up.y,
    z:z+(u-.5)*right.z+(v-.5)*up.z,
    u,v,
  });
  let poly=[corner(0,0),corner(1,0),corner(1,1),corner(0,1)];
  // The cast point can lie a few ulps outside the supporting face.
  const eps=1e-6;
  poly=clip(poly,p=>p.x-c.minX+eps);
  poly=clip(poly,p=>c.maxX-p.x+eps);
  poly=clip(poly,p=>p.y-c.minY+eps);
  poly=clip(poly,p=>c.maxY-p.y+eps);
  poly=clip(poly,p=>p.z-c.minZ+eps);
  poly=clip(poly,p=>c.maxZ-p.z+eps);
  if (c.kind===1) poly=clip(poly,p=>world.hAt(c,p.x,p.z)-p.y+eps);
  if(poly.length<3) return;
  for(const p of poly) {
    p.x+=normal.x*.002;p.y+=normal.y*.002;p.z+=normal.z*.002;
  }
  return poly;
}
