import * as T from 'three';

const grade=.14, span=Math.hypot(1,grade), yaw=-Math.atan(grade);
const sag=.00094, wheelBase=.64, radius=.218, ropeRadius=.052;

// The Blender rope consists of 5 m chords. At the middle of a chord a
// parabola can sit almost 6 mm below the actual support.
export function cableHeight(x) {
  const a=Math.floor(x/5)*5;
  return 24.6+sag*(a*a+(2*a+5)*(x-a));
}

function rollerTurn(x) {
  // Signed travel along the hanging cable. Reversal at the terminal
  // reverses the wheel without a special case for scrubbing backwards.
  const slope=2*sag*x;
  const length=.5*(x*Math.hypot(span,slope)+span*span/(2*sag)*Math.asinh(slope/span));
  return -length/radius;
}

// Read the two cable centrelines once. Meshopt rounds the vertices at
// each 5 m joint, especially near the towers. The moving sheaves should
// follow the shipped geometry, not the unrounded design coordinates.
function cableJoints(structure) {
  const rows=[[],[]];
  if(!structure?.parent) return rows;
  const local=new T.Vector3(),relative=new T.Matrix4();
  structure.updateWorldMatrix(true,true);
  const inverse=structure.parent.matrixWorld.clone().invert();
  structure.traverse(mesh=>{
    if(!mesh.isMesh) return;
    const p=mesh.geometry.attributes.position;
    relative.multiplyMatrices(inverse,mesh.matrixWorld);
    for(let i=0;i<p.count;i++) {
      local.fromBufferAttribute(p,i).applyMatrix4(relative);
      const x=Math.round(local.x/5)*5;
      if(Math.abs(x)>90 || Math.abs(local.x-x)>.1 || Math.abs(local.y-cableHeight(x))>.1) continue;
      const z=local.z-25-grade*x;
      if(Math.abs(Math.abs(z)-2.32)>.1) continue;
      const row=rows[Number(z>0)],index=x/5+18;
      (row[index]??=new T.Box3()).expandByPoint(local);
    }
  });
  for(const row of rows) for(let i=0;i<row.length;i++) {
    if(row[i]) row[i]=row[i].getCenter(new T.Vector3());
  }
  return rows;
}

function onWire(out,row,x,side) {
  const index=x/5+18,lo=Math.floor(index);
  if(!row[lo] || !row[lo+1]) return out.set(x,cableHeight(x),25+grade*x+side*2.32);
  return out.lerpVectors(row[lo],row[lo+1],index-lo);
}

function copies(source,count) {
  const mesh=new T.InstancedMesh(source.geometry,source.material,count);
  mesh.name=source.name;
  mesh.receiveShadow=source.receiveShadow;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  source.parent.add(mesh);
  source.removeFromParent();
  return mesh;
}

export class Ropeway {
  constructor(part) {
    this.cabins=[part('CableCar-1'),part('CableCar1')];
    const frame=part('CableCarTruck'),wheel=part('CableCarWheel');
    // The browser may still have the earlier, single-piece cabins.
    if(frame?.isMesh && wheel?.isMesh) {
      this.trucks=copies(frame,2);
      this.wheels=copies(wheel,4);
    }
    this.joints=cableJoints(part('Ropeway'));
    this.left=new T.Vector3();
    this.right=new T.Vector3();
    this.along=new T.Vector3();
    this.across=new T.Vector3();
    this.basis=new T.Matrix4();
    this.spin=new T.Matrix4();
    this.axle=new T.Matrix4();
    this.hanger=new T.Vector3();
    this.normal=new T.Vector3();
    this.center=new T.Vector3();
  }

  sample(time) {
    const {cabins,trucks,wheels,basis,spin,axle,normal,center,hanger}=this;
    const rate=.047,phase=time*rate+.47;
    for(let i=0;i<2;i++) {
      const cab=cabins[i],side=i?1:-1;
      const x=side*86*Math.sin(phase),z=25+grade*x+side*2.32;
      if(!trucks) {
        cab.position.set(x,cableHeight(x)-3.56,z);
        cab.rotation.set(0,yaw,0);
        continue;
      }
      // Place both grooves on the wire, even as the front roller
      // crosses a joint. Only the carriage pitches with the grade.
      const {left,right,along,across}=this;
      let half=wheelBase/Math.hypot(span,2*sag*x);
      for(let pass=0;pass<2;pass++) {
        onWire(left,this.joints[i],x-half,side);
        onWire(right,this.joints[i],x+half,side);
        half*=2*wheelBase/along.subVectors(right,left).length();
      }
      along.normalize();
      across.set(-along.z,0,along.x).normalize();
      normal.crossVectors(across,along);
      basis.makeBasis(along,normal,across);
      center.lerpVectors(left,right,.5).addScaledVector(normal,radius+ropeRadius);
      basis.setPosition(center);
      trucks.setMatrixAt(i,basis);
      for(let j=0;j<2;j++) {
        const offset=j?wheelBase:-wheelBase;
        axle.makeTranslation(offset,0,0).multiply(spin.makeRotationZ(rollerTurn(x)));
        wheels.setMatrixAt(2*i+j,axle.premultiply(basis));
      }
      // The body hangs from the pin under the carriage. Longitudinal
      // acceleration and crosswind swing the cabin around that pin.
      const roll=Math.atan2(rate*rate*x*span,9.81);
      const wind=.019*Math.sin(.93*time+side)+.005*Math.cos(.47*time-i);
      cab.rotation.set(wind,yaw,roll,'YXZ');
      hanger.set(0,3.32,0).applyQuaternion(cab.quaternion);
      cab.position.copy(center).addScaledVector(normal,-.51).sub(hanger);
    }
    if(trucks) {
      trucks.instanceMatrix.needsUpdate=wheels.instanceMatrix.needsUpdate=true;
      trucks.computeBoundingSphere();
      wheels.computeBoundingSphere();
    }
  }
}
