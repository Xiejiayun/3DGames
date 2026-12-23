import * as T from 'three';

// Face winding points outwards. Casting only the back faces prevents a
// lamp grazing a crate from shadowing its own lit side.
const faces=[0,1,2,0,2,3, 4,7,6,4,6,5, 0,4,5,0,5,1,
  1,5,6,1,6,2, 2,6,7,2,7,3, 3,7,4,3,4,0];

function solidBatch(vertices,indices) {
  const g=new T.BufferGeometry();
  const position=new T.BufferAttribute(new Float32Array(vertices*3),3);
  g.setAttribute('position',position.setUsage(T.DynamicDrawUsage));
  const index=vertices>65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  g.setIndex(new T.BufferAttribute(index,1).setUsage(T.DynamicDrawUsage));
  return g;
}

const matrix=new T.Matrix4(),point=new T.Vector3();

function setDrum(position,i,model,slot) {
  const source=model.geometry.attributes.position;
  model.getMatrixAt(slot,matrix);
  for(let j=0;j<source.count;j++) {
    point.fromBufferAttribute(source,j).applyMatrix4(matrix);
    position.setXYZ(i+j,point.x,point.y,point.z);
  }
}

function setBox(position,i,world,c) {
  const {minX:x0,maxX:x1,minY:y,minZ:z0,maxZ:z1}=c;
  const top=(x,z)=>c.kind===1?world.hAt(c,x,z):c.maxY;
  position.setXYZ(i,x0,y,z0);position.setXYZ(i+1,x1,y,z0);
  position.setXYZ(i+2,x1,y,z1);position.setXYZ(i+3,x0,y,z1);
  position.setXYZ(i+4,x0,top(x0,z0),z0);position.setXYZ(i+5,x1,top(x1,z0),z0);
  position.setXYZ(i+6,x1,top(x1,z1),z1);position.setXYZ(i+7,x0,top(x0,z1),z1);
}

// One collision mesh serves all the point lights. Render only the cube
// faces of lamps which have moved or whose surroundings changed. Camera
// motion and fading a flash do not require another depth pass.
export class FlashShadows {
  constructor(sources) {
    this.sources=sources;
    this.scene=new T.Scene();
    this.camera=new T.PerspectiveCamera();
    this.slots=sources.map(source=>{
      const lamp=new T.PointLight(0xffffff,0,24);
      lamp.castShadow=true;
      const shadow=lamp.shadow;
      shadow.mapSize.set(192,192);
      shadow.camera.near=.014;
      shadow.camera.updateProjectionMatrix();
      shadow.bias=-.0000008;
      shadow.normalBias=0;
      shadow.radius=.22;
      shadow.autoUpdate=false;
      source.castShadow=true;
      source.shadow=shadow;
      this.scene.add(lamp);
      return {lamp,revision:-1};
    });
    const mat=new T.MeshBasicMaterial();
    mat.shadowSide=T.BackSide;
    const mesh=this.solid=new T.Mesh(solidBatch(8,36),mat);
    mesh.castShadow=true;
    mesh.intersectsFrustum=frustum=>this.slots.some(s=>s.lamp.shadow.getFrustum()===frustum);
    this.scene.add(mesh);
    this.heights=[];
    this.revision=0;
  }

  setQuality(quality) {
    const size=quality==='high'?256:192;
    if(this.slots[0].lamp.shadow.mapSize.x===size) return;
    this.release();
    for(const {lamp} of this.slots) lamp.shadow.mapSize.set(size,size);
  }

  sync(world,drums) {
    const {cols}=world,heights=this.heights,mesh=this.solid;
    let refresh=this.world!==world || heights.length!==cols.length ||
      this.drums!==drums || this.version!==drums?.instanceMatrix.version;
    if(!refresh) for(let i=0;i<cols.length;i++) {
      const c=cols[i];
      if((c.noRay?null:c.maxY)!==heights[i]) { refresh=true;break; }
    }
    if(!refresh) return;
    const n=cols.length,round=drums?.count||0;
    const vertices=n*8+(round?round*drums.geometry.attributes.position.count:0);
    const indices=n*36+(round?round*drums.geometry.index.count:0);
    if(vertices>mesh.geometry.attributes.position.count || indices>mesh.geometry.index.count) {
      mesh.geometry.dispose();
      mesh.geometry=solidBatch(vertices,indices);
    }
    const {attributes:{position},index}=mesh.geometry;
    let v=0,j=0;
    for(let i=0;i<n;i++) {
      const c=cols[i];
      heights[i]=c.noRay?null:c.maxY;
      if(c.noRay || c.ground) continue;
      // The barrel's collision box stays upright as the drum buckles.
      // Its instance matrix already contains the current replay pose.
      const barrel=c.barrelIndex!=null && c.barrelIndex<round;
      const triangles=barrel?drums.geometry.index.array:faces;
      for(let k=0;k<triangles.length;k++) index.array[j++]=v+triangles[k];
      if(barrel) {
        setDrum(position,v,drums,c.barrelIndex);
        v+=drums.geometry.attributes.position.count;
      } else {
        setBox(position,v,world,c);
        v+=8;
      }
    }
    heights.length=n;
    position.needsUpdate=index.needsUpdate=true;
    mesh.geometry.setDrawRange(0,j);
    this.drums=drums;
    this.version=drums?.instanceMatrix.version;
    this.world=world;
    this.revision++;
  }

  update(renderer,world,drums,sources=this.sources) {
    const pass=renderer.shadowMap;
    if(!pass.enabled || renderer.getContext().isContextLost()) return;
    let active=false,changed=false;
    for(let i=0;i<this.slots.length;i++) {
      const slot=this.slots[i],{lamp}=slot,src=sources[i];
      lamp.visible=false;
      if(!src) continue;
      src.castShadow=true;
      src.shadow=lamp.shadow;
      const lit=src.visible && src.intensity>0;
      if(!lit && lamp.shadow.map) continue;
      if(!active) { this.sync(world,drums);active=true; }
      if(lamp.shadow.map && slot.revision===this.revision &&
          lamp.position.equals(src.position) && lamp.distance===src.distance) continue;
      lamp.position.copy(src.position);
      lamp.distance=src.distance;
      // If rendering is interrupted, the stored position no longer
      // describes the cube. Retry it even when the lamp stays still.
      slot.revision=-1;
      lamp.visible=lamp.shadow.needsUpdate=true;
      changed=true;
    }
    if(!changed) return;
    const dirty=pass.needsUpdate;
    try {
      pass.needsUpdate=true;
      renderer.render(this.scene,this.camera);
      for(const slot of this.slots) if(slot.lamp.visible) slot.revision=this.revision;
    } finally {
      for(const {lamp} of this.slots) lamp.shadow.needsUpdate=false;
      pass.needsUpdate=dirty;
    }
  }

  release() {
    for(const slot of this.slots) {
      const {shadow}=slot.lamp;
      shadow.map?.dispose();
      shadow.map=null;
      slot.revision=-1;
    }
    this.world=this.drums=null;
    this.solid.geometry.dispose();
    this.heights.length=0;
  }
}
