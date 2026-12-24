import * as T from 'three';

const center=new T.Vector3();
const standard=T.Mesh.prototype.intersectsFrustum;
const identity=new T.Matrix4();

function solid(mat) {
  return mat.isMeshStandardMaterial && mat.visible && mat.depthTest && mat.depthWrite && mat.colorWrite &&
    !mat.transparent && mat.opacity===1 && !mat.alphaTest && !mat.alphaHash && !mat.wireframe &&
    !mat.displacementMap && !mat.transmission && !mat.polygonOffset && !mat.clippingPlanes;
}

// A single uninterrupted face has to cover the entire part. No joins between
// boxes, collision hulls or depth samples that could bridge doors and cracks.
class Wall {
  constructor(alongX,plane,left,right,bottom,top,normal=0) {
    this.normal=normal; // Zero for a two-sided surface.
    this.alongX=alongX;
    this.plane=plane;
    this.left=left+.04;
    this.right=right-.04;
    this.bottom=bottom+.04;
    this.top=top-.04;
  }

  prepare(eye) {
    this.y=eye.y;
    this.x=this.alongX ? eye.x : eye.z;
    this.z=this.alongX ? eye.z : eye.x;
    const d=this.plane-this.z;
    this.sign=Math.sign(d);
    this.depth=Math.abs(d);
    this.lo=(this.left-this.x)/this.depth;
    this.hi=(this.right-this.x)/this.depth;
    this.floor=(this.bottom-eye.y)/this.depth;
    this.roof=(this.top-eye.y)/this.depth;
    this.l=Math.sqrt(1+this.lo*this.lo);
    this.r=Math.sqrt(1+this.hi*this.hi);
    this.b=Math.sqrt(1+this.floor*this.floor);
    this.t=Math.sqrt(1+this.roof*this.roof);
    const wall=this;
    this.test??=function(frustum) {
      if(!frustum.intersectsObject(this)) return false;
      const sphere=this.geometry.boundingSphere;
      center.copy(sphere.center).applyMatrix4(this.matrixWorld);
      // The longest basis vector times sqrt(3) bounds the stretch even
      // when the heavy suit's scale and joint rotations introduce shear.
      const scale=Math.sqrt(3)*this.matrixWorld.getMaxScaleOnAxis();
      return !wall.covers(center,sphere.radius*scale);
    };
  }

  covers(p,radius) {
    // Signed distances from the wall and the four planes through its
    // edges and the eye. The camera may see over a wall or along its side.
    const z=((this.alongX ? p.z : p.x)-this.z)*this.sign;
    if(z<=this.depth+radius+.15) return false;
    const x=(this.alongX ? p.x : p.z)-this.x, y=p.y-this.y;
    return x-this.lo*z>radius*this.l && this.hi*z-x>radius*this.r &&
      y-this.floor*z>radius*this.b && this.roof*z-y>radius*this.t;
  }
}

export class ActorOcclusion {
  constructor() {
    this.walls=[];
    this.eye=new T.Vector3();
    this.view=new T.Frustum();
    this.matrix=new T.Matrix4();
    this.bounds=new T.Sphere(new T.Vector3(),3);
    this.changed=[];
    this.mask=m=>{
      if(!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || m.castShadow || !m.frustumCulled ||
         m.intersectsFrustum!==standard || m.morphTargetInfluences || m.boundingSphere!==undefined) return;
      const mat=m.material;
      if(!mat.isMeshStandardMaterial || mat.transparent || !mat.depthTest || mat.displacementMap) return;
      this.changed.push(m);
      m.intersectsFrustum=this.wall.test;
    };
  }

  // Container instances use the same BoxGeometry sizes at quarter turns.
  container(c,size) {
    const length=c.len===40 ? size.L40 : size.L20;
    const dx=(c.axis ? size.W : length)/2, dz=(c.axis ? length : size.W)/2;
    for(const s of [-1,1]) {
      this.walls.push(new Wall(true,c.z+s*dz,c.x-dx,c.x+dx,c.y,c.y+size.H,s));
      this.walls.push(new Wall(false,c.x+s*dx,c.z-dz,c.z+dz,c.y,c.y+size.H,s));
    }
  }

  // Static district meshes use world coordinates and two-sided materials.
  // Admit only two whole triangles ABC, ACD with four exact rectangle corners.
  scan(mesh) {
    const mat=mesh.material,g=mesh.geometry;
    if(!mesh.castShadow || !solid(mat) || mat.side!==T.DoubleSide || !g.index ||
       g.drawRange.start || g.drawRange.count<g.index.count || mesh.isInstancedMesh ||
       mesh.isSkinnedMesh || mesh.morphTargetInfluences || !mesh.matrixWorld.equals(identity)) return;
    const p=g.attributes.position,idx=g.index.array;
    const a=new T.Vector3(), b=new T.Vector3(), c=new T.Vector3(), d=new T.Vector3();
    for(let i=0;i+5<idx.length;i+=3) {
      if(idx[i]!==idx[i+3] || idx[i+2]!==idx[i+4]) continue;
      a.fromBufferAttribute(p,idx[i]);
      c.fromBufferAttribute(p,idx[i+2]);
      if(Math.abs(c.y-a.y)<1.4 || (a.x!==c.x && a.z!==c.z)) continue;
      const wide=a.z===c.z;
      const left=wide ? a.x : a.z,right=wide ? c.x : c.z;
      if(Math.abs(right-left)<1.4) continue;
      const same=p.getY(idx[i+1])===a.y;
      b.fromBufferAttribute(p,idx[i+(same ? 1 : 5)]);
      d.fromBufferAttribute(p,idx[i+(same ? 5 : 1)]);
      if(b.y!==a.y || d.y!==c.y || b.x!==c.x || b.z!==c.z || d.x!==a.x || d.z!==a.z) continue;
      this.walls.push(new Wall(wide,wide ? a.z : a.x,Math.min(left,right),Math.max(left,right),Math.min(a.y,c.y),Math.max(a.y,c.y)));
      i+=3;
    }
  }

  async build(map,size) {
    this.walls.length=0;
    for(const c of map.conts) {
      const mat=map.M.cont[c.col];
      if(solid(mat) && mat.side===T.FrontSide) this.container(c,size);
    }
    const meshes=[];
    map.model.updateWorldMatrix(true,true);
    map.model.traverseVisible(m=>{ if(m.isMesh && m.castShadow) meshes.push(m); });
    for(const m of meshes) {
      this.scan(m);
      await map.yieldIfBusy();
    }
  }

  use(root) {
    if(!root.visible) return;
    this.bounds.center.copy(root.position).y+=1;
    if(!this.view.intersectsSphere(this.bounds)) return;
    const eye=this.eye, p=root.position,dx=p.x-eye.x,dy=p.y+1-eye.y,dz=p.z-eye.z;
    let best=null,margin=0;
    // The torso ray only picks a candidate. Each mesh still needs its
    // own proof after Three updates the rig and any active detail level.
    for(const face of this.walls) {
      const distance=face.plane-(face.alongX ? eye.z : eye.x);
      if(Math.abs(distance)<=this.near || distance*face.normal>0) continue;
      const t=distance/(face.alongX ? dz : dx);
      if(t<=0 || t>=1) continue;
      const u=face.alongX ? eye.x+t*dx : eye.z+t*dz;
      if(u<=face.left || u>=face.right) continue;
      const v=eye.y+t*dy;
      const gap=Math.min(u-face.left,face.right-u,v-face.bottom,face.top-v)/t;
      if(gap>margin) {
        best=face;
        margin=gap;
        if(gap>2.5) break;
      }
    }
    if(!best) return;
    this.wall=best;
    best.prepare(eye);
    root.traverseVisible(this.mask);
  }

  begin(g,camera=g.camera,actors=null) {
    if(g.state==='menu' || !camera.isPerspectiveCamera) return;
    camera.updateMatrixWorld();
    this.view.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const e=camera.projectionMatrix.elements;
    // Avoid faces that might be cut open by a corner of the near plane.
    this.near=camera.near*Math.hypot(1,(1+Math.abs(e[8]))/e[0],(1+Math.abs(e[9]))/e[5])+.1;
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    if(actors) {
      for(const root of actors) this.use(root);
      return;
    }
    for(const e of g.enemies.list) this.use(e.group);
    for(const e of g.signal.allies) this.use(e.group);
    if(g.rescueMode) for(const who of g.rescue.people) this.use(who.actor.root);
  }

  end() {
    for(const m of this.changed) m.intersectsFrustum=standard;
    this.changed.length=0;
  }
}
