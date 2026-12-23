import { Quaternion, Vector3 } from 'three';
import { clearGrip, clearSleeve } from './throw-arm.js';
import { fitBlade } from './knife-pose.js';
import { SupportArm } from './weapon-pose.js';
import { CoverPose } from './cover-pose.js';

const point=new Vector3(),axis=new Vector3(),bend=new Vector3(),elbow=new Vector3();
const from=new Vector3(),to=new Vector3(),turn=new Quaternion();

const supports=new WeakMap(),cover=new CoverPose();
const body={pos:null,height:0};

// Interpolate the clock instead of two separate sleeve and magazine
// transforms. Both remain defined while the magazine is out of view.
export function replayReloads(targets,left,right,t,world) {
  for(const a of left) {
    const k=a.joints,b=right.find(next=>next.joints===k);
    if(!b || b.time<a.time) continue;
    const root=targets[k.root],mag=targets[k.mag];
    if(!mag?.parent.visible || !root.visible) continue;
    let arm=supports.get(mag);
    if(!arm) {
      arm=new SupportArm(targets[k.upper],targets[k.lower],mag.parent,mag,k.parts,k.elbow);
      arm.rest=k.rest;
      supports.set(mag,arm);
    }
    body.pos=root.position;
    body.height=a.height;
    cover.measureAt(world,root,body,root.rotation.y);
    arm.pose(a.time+(b.time-a.time)*t,0,a.weight+(b.weight-a.weight)*t,cover);
  }
}

// Interpolating two rotations independently can sweep the palm through
// a rail, even when both recorded poses are clear. Follow the recorded
// grip in world space and retain the elbow side and roll of the sleeve.
export function replayGrips(targets,left,right,t,world) {
  for(const a of left) {
    const k=a.joints,b=right.find(next=>next.joints===k);
    if(!b || a.blade!==b.blade) continue;
    const lower=targets[k.lower],upper=targets[k.upper];
    if(!lower?.visible) continue;
    const root=upper.position;
    point.lerpVectors(a.point,b.point,t);
    if(world) clearGrip(world,targets[k.root].position,point);
    lower.parent.worldToLocal(point);
    axis.subVectors(point,root);
    const d=axis.length();
    if(d<1e-6) continue;
    axis.divideScalar(d);
    const span=Math.max(Math.abs(k.a-k.b)+.001,Math.min(k.a+k.b-.001,d));
    root.addScaledVector(axis,d-span);
    const along=(k.a*k.a-k.b*k.b+span*span)/(2*span);
    bend.subVectors(lower.position,root);
    bend.addScaledVector(axis,-bend.dot(axis));
    if(bend.lengthSq()<1e-9) bend.crossVectors(axis,from.set(0,0,1));
    elbow.copy(root).addScaledVector(axis,along)
      .addScaledVector(bend.normalize(),Math.sqrt(Math.max(0,k.a*k.a-along*along)));
    lower.position.copy(elbow);
    from.copy(k.grip).applyQuaternion(lower.quaternion).normalize();
    to.subVectors(point,elbow).normalize();
    lower.quaternion.premultiply(turn.setFromUnitVectors(from,to));
    if(world) clearSleeve(world,root,lower,point);
    from.copy(k.upperAxis).applyQuaternion(upper.quaternion).normalize();
    to.subVectors(lower.position,root).normalize();
    upper.quaternion.premultiply(turn.setFromUnitVectors(from,to));
    if(world && a.blade) fitBlade(world,targets[k.blade]);
  }
}
