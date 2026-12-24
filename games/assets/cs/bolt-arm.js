import * as T from 'three';

// The field mesh uses the pivots from tailoring.sleeve. At rest the
// entire trigger arm is one draw. Both pieces keep the same vertices,
// and rotate about the shoulder and elbow only during a manual cycle.
const shoulder=new T.Vector3(.192,0,.059),elbow=new T.Vector3(.259,-.25,-.048);
const grip=new T.Vector3(.044,-.096,-.281);
const upperAxis=elbow.clone().sub(shoulder),lowerAxis=grip.clone().sub(elbow);
const a=upperAxis.length(),b=lowerAxis.length();
upperAxis.normalize();
lowerAxis.normalize();

const pieces=new WeakMap();
function splitSleeve(rig) {
  const whole=rig.ready.geometry;
  if(pieces.has(whole)) return pieces.get(whole);
  const count=g=>g.index?.count??g.attributes.position.count;
  // Both sleeves use the same tessellation. The support arm is exported
  // as two separate meshes, in the same order as the trigger-arm faces.
  const split=count(rig.support.upper.geometry),n=count(whole);
  if(split+count(rig.support.forearm.geometry)!==n) return null;
  const range=(start,size)=>{
    const geometry=new T.BufferGeometry();
    for(const [name,attr] of Object.entries(whole.attributes)) geometry.setAttribute(name,attr);
    geometry.setIndex(whole.index);
    geometry.setDrawRange(start,size);
    geometry.boundingSphere=whole.boundingSphere;
    geometry.boundingBox=whole.boundingBox;
    return geometry;
  };
  const pair=[range(0,split),range(split,n-split)];
  pieces.set(whole,pair);
  return pair;
}

export function mountBoltArm(rig,gun) {
  const pair=splitSleeve(rig);
  if(!pair) return;
  const {ready,damageParts:rest}=rig;
  const [upper,lower]=pair.map(g=>{
    const part=new T.Mesh(g,ready.material);
    part.receiveShadow=ready.receiveShadow;
    part.userData.zone=ready.userData.zone;
    part.visible=false;
    rig.arms.add(part);
    return part;
  });
  const active=rest.filter(part=>part!==ready).concat(upper,lower);
  rig.boltArm={gun,ready,upper,lower,rest,active};
}

// Both meshes share the moving shoulder frame. The knuckles on
// the inside of the glove close around the handle as it turns.
const axis=new T.Vector3(),pole=new T.Vector3(),hinge=new T.Vector3(),dir=new T.Vector3();
const goal=new T.Vector3();
export const BOLT_KNOB=new T.Vector3(.066,-.01,.045);

export function solveBoltArm(upper,lower,bolt,reach) {
  const gun=bolt.parent;
  goal.copy(BOLT_KNOB).applyQuaternion(bolt.quaternion).add(bolt.position)
    .multiply(gun.scale).applyQuaternion(gun.quaternion).add(gun.position).lerp(grip,1-reach);
  // Swing clear of the stock on the way to and from the knob.
  goal.x+=.04*4*reach*(1-reach);
  const span=axis.subVectors(goal,shoulder).length();
  axis.divideScalar(span);
  const along=(a*a-b*b+span*span)/(2*span);
  pole.copy(upperAxis).addScaledVector(axis,-upperAxis.dot(axis));
  hinge.copy(shoulder).addScaledVector(axis,along)
    .addScaledVector(pole.normalize(),Math.sqrt(Math.max(0,a*a-along*along)));
  upper.quaternion.setFromUnitVectors(upperAxis,dir.subVectors(hinge,shoulder).normalize());
  upper.position.copy(shoulder).applyQuaternion(upper.quaternion).negate().add(shoulder);
  lower.quaternion.setFromUnitVectors(lowerAxis,dir.subVectors(goal,hinge).normalize());
  lower.position.copy(elbow).applyQuaternion(lower.quaternion).negate().add(hinge);
}

// The right arm is also used for the knife and quick throws. Those
// poses own both the visible sleeve and the matching damage surfaces.
export function poseBoltArm(rig,reach) {
  const arm=rig.boltArm;
  if(!arm) return;
  const {ready,upper,lower,rest,active,gun}=arm;
  const busy=rig.throwArm?.forearm.visible;
  const on=!!reach && gun.visible && !busy;
  upper.visible=lower.visible=on;
  if(busy) return;
  ready.visible=!on;
  rig.damageParts=on ? active : rest;
  if(on) solveBoltArm(upper,lower,gun.bolt,reach);
}

export function watchBoltArm(nodes,rig) {
  if(!rig?.boltArm) return;
  const {ready,upper,lower}=rig.boltArm;
  return {ready:nodes.indexOf(ready),upper:nodes.indexOf(upper),lower:nodes.indexOf(lower)};
}

// Fit the glove again after sampling the bolt. Interpolating the
// elbow and hand separately would let go during the fastest turn.
export function replayBoltArm(joints,targets,bolt,reach) {
  if(!joints || !bolt?.parent.visible) return;
  const ready=targets[joints.ready],upper=targets[joints.upper],lower=targets[joints.lower];
  if(!ready.visible && !upper.visible) return;
  upper.visible=lower.visible=!!reach;
  ready.visible=!reach;
  if(reach) solveBoltArm(upper,lower,bolt,reach);
}
