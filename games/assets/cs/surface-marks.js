import * as T from 'three';
import { footprint } from './mark-shape.js';

const forward = new T.Vector3(0,0,1);

function allocate(geo,count) {
  geo.setAttribute('position',new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage));
  geo.setAttribute('uv',new T.BufferAttribute(new Float32Array(count*2),2).setUsage(T.DynamicDrawUsage));
}

export class SurfaceMarks {
  constructor(scene,texture,capacity,opacity=1) {
    this.capacity=capacity;
    this.marks=[];
    this.drums=0;
    // Each of the seven clipping planes adds at most one vertex to a
    // convex quad, leaving at most nine triangles in its fan.
    const count=capacity*9*3, geo=new T.BufferGeometry();
    allocate(geo,count);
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

  add(world,c,x,y,z,nx,ny,nz,size,angle,height=size,lag=0) {
    if(!c || c.noRay) return;
    const normal=new T.Vector3(nx,ny,nz).normalize();
    const poly=footprint(world,c,x,y,z,normal,size,angle,height);
    if(!poly) return;
    if (this.marks.length===this.capacity) this.marks.shift();
    this.marks.push(poly);
    this.onMark?.(poly,lag);
    this.upload();
  }

  // Geometry stays immutable on the tape. A reversal can change
  // the visible shell without crossing the time of a new impact.
  setDrums(mask) {
    const changed=this.drums^mask;
    this.drums=mask;
    if(changed && this.marks.some(mark=>mark.bit&changed)) this.upload();
  }

  upload() {
    const geo=this.mesh.geometry;
    let count=0;
    for(const mark of this.marks) {
      if(mark.bit && !!(this.drums&mark.bit)!==mark.down) continue;
      count+=mark.triangles ? mark.triangles.length/5 : (mark.length-2)*3;
    }
    // The original fixed allocation covers a whole clip of flat marks.
    // A curved scratch can cross dozens of facets. Grow the same batch
    // only on demand and release the old WebGL buffers first.
    if(count>geo.attributes.position.count) {
      geo.dispose();
      allocate(geo,T.MathUtils.ceilPowerOfTwo(count));
    }
    geo.setDrawRange(0,count);
    this.mesh.visible=count>0;
    if(!count) return;
    const {position,uv}=geo.attributes;
    let n=0;
    const write=p=>{
      position.setXYZ(n,p.x,p.y,p.z);
      uv.setXY(n++,p.u,p.v);
    };
    for(const mark of this.marks) {
      if(mark.bit && !!(this.drums&mark.bit)!==mark.down) continue;
      const data=mark.triangles;
      if(data) {
        for(let k=0;k<data.length;k+=5) {
          position.setXYZ(n,data[k],data[k+1],data[k+2]);
          uv.setXY(n++,data[k+3],data[k+4]);
        }
      } else for(let i=2;i<mark.length;i++) {
        write(mark[0]);write(mark[i-1]);write(mark[i]);
      }
    }
    for(const attr of [position,uv]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,n*attr.itemSize);
      attr.needsUpdate=true;
    }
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
    if(col.round) return;
    this.add(world,col,x,y+.25-distance,z,nx,ny,nz,6.5,Math.random()*Math.PI*2);
  }
}
