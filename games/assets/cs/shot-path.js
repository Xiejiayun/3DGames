import * as T from 'three';

const forward=new T.Vector3(),side=new T.Vector3(),start=new T.Vector3(),end=new T.Vector3();
const cyan=0x83f4ff,gold=0xffcd6a;

function depth(point,camera) {
  const e=camera.matrixWorldInverse.elements;
  return Math.max(.05,-(point.x*e[2]+point.y*e[6]+point.z*e[10]+e[14]));
}

function point(out,shot,d) {
  return out.set(shot.x,shot.y,shot.z).addScaledVector(forward,d);
}

// A stopped shot shows the *tested ray* from the sight, not the brief
// decorative streak from the barrel. Draw only the two open segments.
// The normal world depth test hides them behind real cover.
export class ShotPath {
  constructor(scene) {
    this.root=new T.Group();
    const ring=new T.RingGeometry(.58,1,24);
    this.materials=[cyan,gold].map(color=>{
      const m=new T.MeshBasicMaterial({color,toneMapped:false,transparent:true,opacity:.95,
        fog:false,side:T.DoubleSide,depthWrite:false});
      m.forceSinglePass=true;
      return m;
    });
    this.lines=this.materials.map(m=>{
      const geometry=new T.BufferGeometry();
      geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(12),3));
      geometry.setIndex([0,1,2,2,1,3]);
      const mesh=new T.Mesh(geometry,m);
      mesh.frustumCulled=false;
      return mesh;
    });
    this.marks=[0,1,1].map(i=>new T.Mesh(ring,this.materials[i]));
    this.root.add(...this.lines,...this.marks);
    scene.add(this.root);
  }

  dispose() {
    this.root.removeFromParent();
    for(const m of this.materials) m.dispose();
    for(const line of this.lines) line.geometry.dispose();
    this.marks[0].geometry.dispose();
  }

  show(shot,view,height) {
    this.root.visible=!!shot;
    if(!shot) return;
    view.updateMatrixWorld();
    const unit=2/(Math.max(1,height)*view.projectionMatrix.elements[5]);
    forward.set(shot.dx,shot.dy,shot.dz);
    side.subVectors(view.position,shot).cross(forward);
    if(side.lengthSq()<1e-10) side.setFromMatrixColumn(view.matrixWorld,0);
    else side.normalize();
    // Taper each edge in world units for a constant screen-space width,
    // including a side view looking from a close wall to the far platform.
    const segment=(line,a,b)=>{
      line.visible=a!=null && b>a;
      if(!line.visible) return;
      const p=line.geometry.attributes.position;
      point(start,shot,a);point(end,shot,b);
      for(let i=0;i<4;i++) {
        const v=i<2?start:end,s=(i%2?1:-1)*unit*depth(v,view)*1.25;
        p.setXYZ(i,v.x+s*side.x,v.y+s*side.y,v.z+s*side.z);
      }
      p.needsUpdate=true;
    };
    const last=shot.distance??420;
    segment(this.lines[0],0,shot.entry??last);
    segment(this.lines[1],shot.exit,last);
    for(const [i,d] of [shot.entry,shot.exit,shot.distance].entries()) {
      const mark=this.marks[i];
      mark.visible=d!=null;
      if(!mark.visible) continue;
      const at=point(mark.position,shot,d);
      mark.quaternion.copy(view.quaternion);
      mark.scale.setScalar(unit*depth(at,view)*(i===2 ? 6 : 4.5));
      // Offset the ring a couple of millimetres from a coplanar face.
      at.lerp(view.position,Math.min(.002,.003/Math.max(.01,at.distanceTo(view.position))));
    }
  }
}
