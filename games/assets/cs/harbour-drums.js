import * as T from 'three';
import { registerDrum } from './mark-shape.js';

const yaw=b=>b.c*6;

// Meshopt can round a 90 cm rim to 89.9902 cm. Match the decoded
// bounds to the collision hull once, before sharing them across slots.
function fitShell(geometry,height) {
  const p=geometry.attributes.position;
  let radius2=0,top=0;
  for(let i=0;i<p.count;i++) {
    radius2=Math.max(radius2,p.getX(i)**2+p.getZ(i)**2);
    top=Math.max(top,p.getY(i));
  }
  const size=.3/Math.sqrt(radius2);
  geometry.scale(size,height/top,size);
}

// A turn can hide an entire group without changing the shadows it
// casts on the road. Compact just the colour pass, retaining all the
// authored shapes for the sun. Three tests visibility before uploading
// the instance buffers, independently for the active replay camera.
function visibleBatch(source) {
  const mesh=new T.InstancedMesh(source.geometry,source.material,source.count);
  mesh.name=source.name+'View';
  mesh.receiveShadow=true;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const sphere=new T.Sphere(),matrix=new T.Matrix4(),color=new T.Color();
  source.geometry.computeBoundingSphere();
  let previous=-1,version=-1;
  mesh.intersectsFrustum=frustum=>{
    let mask=0;
    for(let i=0;i<source.count;i++) {
      source.getMatrixAt(i,matrix);
      sphere.copy(source.geometry.boundingSphere).applyMatrix4(matrix).applyMatrix4(mesh.matrixWorld);
      if(frustum.intersectsSphere(sphere)) mask|=1<<i;
    }
    if(mask===previous && version===source.instanceMatrix.version) return mask!==0;
    previous=mask;version=source.instanceMatrix.version;
    mesh.count=0;
    for(let i=0;i<source.count;i++) {
      if(!(mask & (1<<i))) continue;
      source.getMatrixAt(i,matrix);
      mesh.setMatrixAt(mesh.count,matrix);
      if(source.instanceColor) {
        source.getColorAt(i,color);
        mesh.setColorAt(mesh.count,color);
      }
      mesh.count++;
    }
    mesh.instanceMatrix.needsUpdate=true;
    if(mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
    return mesh.count>0;
  };
  return mesh;
}

// Three authored shapes share the same origin at the base. Keep the
// numeric barrel IDs stable even as a replay runs a chain blast backwards.
export class HarbourDrums {
  constructor(scene,root,barrels) {
    this.barrels=barrels;
    const fuel=barrels.filter(b=>b.hot).length;
    const batch=(part,count)=>{
      const source=root.getObjectByName('pier_'+part+'Drum');
      source.removeFromParent();
      fitShell(source.geometry,part==='Spent' ? .42 : .9);
      const mesh=new T.InstancedMesh(source.geometry,source.material,count);
      mesh.name=source.name;
      mesh.castShadow=true;
      // The separate view batch handles colour, even on a frame that
      // also refreshes the sun's depth map.
      mesh.intersectsFrustum=frustum=>frustum===this.sun?.getFrustum();
      scene.add(mesh);
      return mesh;
    };
    this.fuel=batch('Fuel',fuel);
    this.spent=batch('Spent',fuel);
    this.store=batch('Store',barrels.length-fuel);
    this.meshes=[this.fuel,this.spent,this.store];
    for(const b of barrels) if(b.col) {
      registerDrum(b,yaw(b),b.hot?this.fuel.geometry:this.store.geometry,this.spent.geometry);
    }
    this.views=this.meshes.map(visibleBatch);
    scene.add(...this.views);
    // Directional light sees all the detail. Short point-light flashes
    // use a closed 24-sided hull instead of rendering plugs and seams
    // into six cube faces for every nearby shot.
    this.cover=new T.InstancedMesh(new T.CylinderGeometry(.3,.3,1,24),this.fuel.material,barrels.length);
    this.matrix=new T.Matrix4();
  }

  paint(mask) {
    const {matrix,cover}=this;
    for(const mesh of this.meshes) mesh.count=0;
    let spent=0;
    const colors=[0x3d73a1,0x5a646d,0xb5823e],color=new T.Color();
    for(const b of this.barrels) {
      const down=b.hot && (mask==null ? b.done : !!(mask & (1<<b.i)));
      if(down) spent|=1<<b.i;
      const mesh=down ? this.spent : b.hot ? this.fuel : this.store;
      const slot=mesh.count++;
      matrix.makeRotationY(yaw(b)).setPosition(b.x,0,b.z);
      mesh.setMatrixAt(slot,matrix);
      if(!b.hot) mesh.setColorAt(slot,color.setHex(colors[Math.floor(b.c*colors.length)]));
      const h=down ? .42 : .9;
      matrix.elements[5]=h;
      matrix.elements[13]=h*.5;
      cover.setMatrixAt(b.i,matrix);
    }
    for(const mesh of this.meshes) {
      mesh.visible=mesh.count>0;
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
    }
    cover.instanceMatrix.needsUpdate=true;
    return spent;
  }
}
