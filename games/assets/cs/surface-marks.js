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

function footprint(world,c,x,y,z,normal,size,angle,height) {
  const rotation=new T.Quaternion().setFromUnitVectors(forward,normal);
  const cos=Math.cos(angle), sin=Math.sin(angle);
  const right=new T.Vector3(cos,sin,0).applyQuaternion(rotation).multiplyScalar(size);
  const up=new T.Vector3(-sin,cos,0).applyQuaternion(rotation).multiplyScalar(height);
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
  return poly;
}

export class SurfaceMarks {
  constructor(scene,texture,capacity,opacity=1) {
    this.capacity=capacity;
    this.marks=[];
    // Each of the seven clipping planes adds at most one vertex to a
    // convex quad, leaving at most nine triangles in its fan.
    const count=capacity*9*3, geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage));
    geo.setAttribute('uv',new T.BufferAttribute(new Float32Array(count*2),2).setUsage(T.DynamicDrawUsage));
    this.mesh=new T.Mesh(geo,new T.MeshBasicMaterial({
      map:texture,transparent:true,opacity,depthWrite:false,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
    }));
    this.mesh.frustumCulled=false;
    scene.add(this.mesh);
    this.reset();
  }

  reset() {
    this.marks.length=0;
    this.mesh.geometry.setDrawRange(0,0);
    this.mesh.visible=false;
  }

  copyTo(scene) {
    const {map,opacity}=this.mesh.material;
    return new SurfaceMarks(scene,map,this.capacity,opacity);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }

  // Polygons are immutable once clipped. Only rewrite the display copy
  // when a seek crosses a mark, including several faces hit by one shot.
  seek(history,time) {
    let lo=0,hi=history.length;
    while(lo<hi) {
      const mid=(lo+hi)>>1;
      if(history[mid].time<=time+1e-7) lo=mid+1;
      else hi=mid;
    }
    if(!lo) {
      if(this.marks.length) this.reset();
      return;
    }
    if(this.marks.at(-1)===history[lo-1].poly) return;
    this.marks.length=0;
    for(let i=Math.max(0,lo-this.capacity);i<lo;i++) this.marks.push(history[i].poly);
    this.upload();
  }

  add(world,c,x,y,z,nx,ny,nz,size,angle,height=size) {
    // A box used for a round barrel is not a surface to paint on.
    if (!c || c.round || c.noRay) return;
    const normal=new T.Vector3(nx,ny,nz).normalize();
    const poly=footprint(world,c,x,y,z,normal,size,angle,height);
    if (poly.length<3) return;
    for (const p of poly) {
      p.x+=normal.x*.002; p.y+=normal.y*.002; p.z+=normal.z*.002;
    }
    if (this.marks.length===this.capacity) this.marks.shift();
    this.marks.push(poly);
    this.onMark?.(poly);
    this.upload();
  }

  upload() {
    const geo=this.mesh.geometry,{position,uv}=geo.attributes;
    let n=0;
    const write=p=>{
      position.setXYZ(n,p.x,p.y,p.z);
      uv.setXY(n++,p.u,p.v);
    };
    for (const mark of this.marks) {
      for (let i=2;i<mark.length;i++) {
        write(mark[0]); write(mark[i-1]); write(mark[i]);
      }
    }
    position.needsUpdate=uv.needsUpdate=true;
    geo.setDrawRange(0,n);
    this.mesh.visible=true;
  }

  scratch(world,{col,nx,ny,nz},point,orientation) {
    const n=new T.Vector3(nx,ny,nz).normalize();
    const sight=new T.Vector3(0,0,-1).applyQuaternion(orientation);
    const sweep=new T.Vector3(-1,-.29,0).applyQuaternion(orientation);
    // Carry the on-screen stroke onto the surface along the viewing
    // direction. At grazing angles use a normal projection instead.
    const dot=sight.dot(n);
    if(Math.abs(dot)>.12) sweep.addScaledVector(sight,-sweep.dot(n)/dot);
    else sweep.projectOnPlane(n);
    sweep.applyQuaternion(new T.Quaternion().setFromUnitVectors(forward,n).invert());
    const length=col?.mat==='metal' ? .23 : .31;
    this.add(world,col,point.x,point.y,point.z,nx,ny,nz,length,Math.atan2(sweep.y,sweep.x),length*.19);
  }

  scorch(world,x,y,z,skip) {
    const distance=world.raycast(x,y+.25,z,0,-1,0,.95,skip);
    if (distance<0) return;
    const {col,nx,ny,nz}=world.hit;
    this.add(world,col,x,y+.25-distance,z,nx,ny,nz,6.5,Math.random()*Math.PI*2);
  }
}
