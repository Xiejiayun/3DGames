import * as T from 'three';
import { clearGrip } from './throw-arm.js';

const {smoothstep}=T.MathUtils;
const tip=new T.Vector3(),hand=new T.Vector3(),wrist=new T.Vector3();
const dir=new T.Vector3(),up=new T.Vector3(),side=new T.Vector3(),probe={};
const turn=new T.Quaternion(),basis=new T.Quaternion(),tilt=new T.Euler(0,0,0,'YXZ');

// One motion curve for the viewmodel, wrist and shoulders. Cross the
// centre of the stroke at the same instant the melee test runs.
export const SLASH={hit:.1,duration:.36};
export function slashArc(time) {
  const wind=smoothstep(time,0,.055),cut=smoothstep(time,.017,.183);
  const back=1-smoothstep(time,.19,SLASH.duration);
  return {wind:wind*(1-cut)*back,cut:cut*back,reach:4*cut*(1-cut)*back};
}

// The glove model and the world rig use different origins. Bring the
// actual blade tip to the reticle at contact, including during a sprint.
export function poseBladeView(model,time,still) {
  const {wind,cut,reach}=slashArc(time),k=still ? .62 : 1;
  const {group}=model,p=group.position,r=group.rotation;
  const rest=1-wind-cut;
  const origin=hand.copy(model.tip).applyEuler(r).add(p);
  p.z-=(.065*cut+.09*reach)*k;
  r.y+=(-.46*wind+.85*cut)*k;
  r.z+=(.23*wind+.89*cut)*k;
  r.x+=(.19*wind-.39*cut)*k;
  tip.copy(model.tip).applyEuler(r).add(p);
  // Shape the stroke in lens space so a sideways blade cannot whip
  // past the edge of the screen when its tip comes closer to the eye.
  const x=-tip.z*.38*k*(wind-cut);
  p.x+=origin.x*rest+x-tip.x;
  p.y+=origin.y*rest+.29*x-tip.y;
}

// The blade extends 25 cm from the grip. Its guard and pommel are
// already within the clearance reserved for the closed hand.
function blocked(world,origin,axis) {
  for(let k=0;k<6;k++) {
    tip.copy(origin).addScaledVector(axis,.10+k*.031);
    if(world.sphereContact(tip.x,tip.y,tip.z,.029,probe)) return true;
  }
  return false;
}

// Adjust wrist pitch first, keeping the sweep on the near side of a
// wall. The same test runs between recorded poses during a seek.
export function fitBlade(world,pivot) {
  pivot.getWorldPosition(hand);
  if(!world.sphereContact(hand.x,hand.y,hand.z,.29,probe)) return;
  pivot.getWorldQuaternion(basis);
  dir.set(0,0,-1).applyQuaternion(basis);
  if(!blocked(world,hand,dir)) return;
  up.set(0,1,0).addScaledVector(dir,-dir.y);
  if(up.lengthSq()<1e-6) up.set(0,0,1);
  up.normalize();
  side.crossVectors(dir,up);
  for(let attempt=0;attempt<4;attempt++) {
    const axis=attempt===0 ? up : attempt===1 ? side : attempt===2 ? side.negate() : up.negate();
    let previous=0;
    for(let i=1;i<=12;i++) {
      let angle=i*Math.PI/12;
      wrist.copy(dir).multiplyScalar(Math.cos(angle)).addScaledVector(axis,Math.sin(angle));
      if(blocked(world,hand,wrist)) {previous=angle;continue;}
      for(let j=0;j<5;j++) {
        const a=(previous+angle)*.5;
        wrist.copy(dir).multiplyScalar(Math.cos(a)).addScaledVector(axis,Math.sin(a));
        if(blocked(world,hand,wrist)) previous=a;
        else angle=a;
      }
      wrist.copy(dir).multiplyScalar(Math.cos(angle)).addScaledVector(axis,Math.sin(angle));
      wrist.applyQuaternion(basis.invert());
      turn.setFromUnitVectors(dir.set(0,0,-1),wrist);
      pivot.quaternion.multiply(turn);
      return;
    }
  }
}

export function mountBlade(rig) {
  const arm=rig.throwArm,gun=rig.gear.knife.gun;
  const pivot=arm.blade=new T.Group();
  arm.forearm.add(pivot);
  pivot.position.copy(arm.grip);
  gun.position.set(0,0,-.061*gun.scale.z);
  gun.quaternion.identity();
  pivot.add(gun);
}

// A thin rail has two sides. Keep the palm on the actor's side for
// the entire stroke, or lift it over the rail when there is headroom.
function approach(rig,p) {
  const {cover,root}=rig,foot=root.position;
  const shoulder=rig.arms.matrixWorld.elements[13];
  for(let i=0;i<cover.count;i++) {
    const {box,x,z,d}=cover.faces[i];
    const gap=d-(p.x-foot.x)*x-(p.z-foot.z)*z;
    // Approach a low lip from above. While the hand descends, draw
    // it back before crossing the height of the obstacle.
    const lift=smoothstep(shoulder-box.maxY,.12,.4)*(1-smoothstep(gap,.18,.78));
    if(box.maxY+.4<cover.ceiling) p.y+=Math.max(0,box.maxY+.25-p.y)*lift;
    if(gap<.15) {
      const above=smoothstep(p.y-box.maxY,.15,.52);
      const below=smoothstep(box.minY-p.y,.32,.66);
      const pull=(gap-.15)*(1-Math.max(above,below));
      p.x+=x*pull;p.z+=z*pull;
    }
  }
  p.y=Math.min(cover.ceiling-.17,p.y);
}

function guard(rig,pivot) {
  const {cover,root}=rig,foot=root.position;
  pivot.getWorldPosition(hand);
  pivot.getWorldQuaternion(basis);
  dir.set(0,0,-1).applyQuaternion(basis);
  const horizontal=Math.hypot(dir.x,dir.z);
  if(horizontal<.001) return;
  const original=Math.atan2(dir.y,horizontal);
  let target=original;
  for(let i=0;i<cover.count;i++) {
    const {box,x,z,d}=cover.faces[i];
    const gap=d-(hand.x-foot.x)*x-(hand.z-foot.z)*z;
    if(gap>.72 || box.maxY<hand.y-.43 || box.minY>hand.y+.68) continue;
    const ahead=(dir.x*x+dir.z*z)/horizontal;
    const near=(1-smoothstep(gap,.15,.71))*smoothstep(ahead,-.96,.36);
    const lift=(1-smoothstep(hand.y-box.maxY,.08,.43))*(1-smoothstep(box.minY-hand.y,.30,.68));
    target=Math.max(target,original+(1.27-original)*near*lift);
  }
  target=Math.min(target,Math.asin(T.MathUtils.clamp((cover.ceiling-.043-hand.y)/.255,0,1)));
  if(target===original) return;
  wrist.copy(dir).multiplyScalar(Math.cos(target)/horizontal);
  wrist.y=Math.sin(target);
  wrist.applyQuaternion(basis.invert());
  pivot.quaternion.multiply(turn.setFromUnitVectors(dir.set(0,0,-1),wrist));
}

export function poseBlade(rig,world,arc) {
  const arm=rig.throwArm,{wind,cut,reach}=arc;
  const pivot=arm.blade;
  arm.show(rig,true);
  const inverse=arm.frame(rig);
  hand.set(.15+.124*wind-.308*cut,-.105+.115*wind-.045*cut+.078*reach,
    -.344+.057*wind-.022*cut-.168*reach);
  hand.applyMatrix4(rig.arms.matrixWorld);
  approach(rig,hand);
  clearGrip(world,rig.root.position,hand,rig.cover.count);
  wrist.copy(hand).applyMatrix4(inverse);
  arm.solve(wrist,false,rig,world);
  tilt.set(.34+.1*wind-.47*cut,.09-.68*wind+.77*cut,-.31-.63*wind-.89*cut);
  pivot.quaternion.copy(arm.forearm.quaternion).invert().multiply(turn.setFromEuler(tilt));
  guard(rig,pivot);
  fitBlade(world,pivot);
}
