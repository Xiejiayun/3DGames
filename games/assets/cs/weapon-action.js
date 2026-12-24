import * as T from 'three';
import { RELOAD_BEATS } from './reload-pose.js';

// Time since firing, in seconds. Lifting the handle frees the bolt before
// extraction. It has to slide home before the handle can turn back down.
export const BOLT_BEATS=[.3,.5,.74];
const [lift,extract,seat]=BOLT_BEATS;
const smooth=T.MathUtils.smoothstep;
const cycleTravel=t=>smooth(t,.37,extract)*(1-smooth(t,.56,seat));
const cycleLift=t=>smooth(t,lift,.38)*(1-smooth(t,seat,.8));
export const SLIDE_RATE=16;

// A second shot can replace the sample where the previous slide closed.
// Replay the return spring up to the next shot, including across that gap.
export function slideAt(travel,z,next,elapsed,shot=false) {
  if(z===next && !shot) return z;
  return Math.max(0,z-travel*SLIDE_RATE*elapsed);
}
const knob=new T.Vector3(.066,-.01,.045);
const contact=knob.clone();

// Use the current handle position for each click. Turning, dying or
// stowing the weapon between beats cannot leave a scheduled finish.
export function cycleSounds(actor,rig,elapsed,local=false) {
  const bolt=rig.support.gun.bolt;
  while(actor.cycleStage<BOLT_BEATS.length && elapsed+1e-7>=BOLT_BEATS[actor.cycleStage]) {
    const stage=actor.cycleStage++;
    if(actor.alive!==false && bolt?.parent.visible) {
      if(!local) actor.handleAt=actor.game.time;
      actor.game.sound.boltAction(bolt.localToWorld(contact.copy(knob)),stage,local);
    }
  }
}

// Reuse the extraction time for the action beat during a reload. A
// partially loaded pistol or self-locking rifle already has a closed slide.
export function reloadClock(id,progress,duration,empty) {
  if(!progress || (!empty && (id==='m4' || id==='pistol'))) return -1;
  const t=(progress-RELOAD_BEATS[2])*duration+extract;
  return t<0 || t>=1 ? -1 : t;
}

export function actionTravel(id,t) {
  if(id==='sniper') return cycleTravel(t);
  const pull=id==='ak' ? smooth(t,extract-.08,extract) : 1;
  return pull*(1-smooth(t,extract,extract+1/SLIDE_RATE));
}

export function fieldAction(actor,age,reload,duration) {
  const {gun,support:{parts}}=actor.rig;
  const empty=actor.mag===0, id=parts.id;
  const t=reloadClock(id,reload,duration,empty);
  // A bolt-action rifle can finish locking between two tape frames.
  // Save the clock for that turn, not just the two end orientations.
  const phase=t>=0 ? t : id==='sniper' && age<1 ? age : -1;
  gun.bolt.phase=phase;
  const slide=id==='m4' && empty ? 1 : Math.max(0,1-SLIDE_RATE*age);
  poseAction(gun.bolt,parts,phase>=0 ? actionTravel(id,phase) : slide,phase);
}

// One draw at rest. The two moving ranges borrow the same immutable
// attributes. Never change drawRange on a buffer used by a second actor.
export function actionRanges(whole,parts) {
  const n=whole.attributes.position.count;
  let split=n;
  for(const {g} of parts) split-=g.index?.count ?? g.attributes.position.count;
  const range=(begin,end)=>{
    const geo=new T.BufferGeometry();
    for(const [name,attr] of Object.entries(whole.attributes)) geo.setAttribute(name,attr);
    geo.setDrawRange(begin,end-begin);
    geo.boundingSphere=whole.boundingSphere;
    return geo;
  };
  return {whole,body:range(0,split),moving:range(split,n)};
}

export function attachAction(gun,ranges,parts) {
  const bolt=gun.bolt=new T.Mesh(ranges.moving,gun.material);
  bolt.ranges=ranges;
  bolt.userData.worldBolt=true;
  if(parts.id!=='sniper') bolt.userData.slide=parts.boltTravel;
  bolt.visible=false;
  gun.add(bolt);
}

export function syncAction(bolt) {
  const moving=bolt.position.z>1e-7 || Math.abs(bolt.quaternion.z)>1e-7;
  bolt.visible=moving;
  bolt.parent.geometry=moving ? bolt.ranges.body : bolt.ranges.whole;
}

export function poseAction(bolt,parts,amount,cycle=-1) {
  if(!bolt) return;
  bolt.position.z=parts.boltTravel*amount;
  if(parts.id==='sniper') {
    const angle=.74*(cycle>=0 ? cycleLift(cycle) : amount);
    // Rotate around the receiver axis 12 mm above the model origin.
    bolt.rotation.z=angle;
    bolt.position.x=.012*Math.sin(angle);
    bolt.position.y=.012*(1-Math.cos(angle));
  }
  if(bolt.ranges) syncAction(bolt);
}

// The palm closes around the knob for the entire stroke. Clear the
// thumbhole stock on the way up and follow the same arc back to the grip.
const palm=new T.Vector3(),ready=new T.Vector3(.116,-.143,-.435);
export function handlePose(hand,grip,bolt,time) {
  const reach=smooth(time,.095,lift)*(1-smooth(time,.8,1));
  if(!reach) {
    hand.position.set(0,0,0);
    hand.quaternion.identity();
    return 0;
  }
  const arc=4*reach*(1-reach);
  hand.rotation.set(.24*reach,.22*reach,.18*cycleLift(time));
  contact.copy(knob).applyQuaternion(bolt.quaternion).add(bolt.position);
  hand.position.copy(grip).lerp(contact,reach);
  hand.position.x+=.067*arc;
  hand.position.y-=.014*arc;
  hand.position.sub(palm.copy(grip).applyQuaternion(hand.quaternion));
  return reach;
}

export function handleView(model,time,weight) {
  const {group,rh,grip,bolt}=model;
  const k=weight*handlePose(rh,grip,bolt,time);
  if(!k) return;
  group.position.lerp(ready,k);
  group.rotation.x-=.035*k;
  group.rotation.z+=.1*k;
}

// A quick throw can pause the hand mid-stroke between two tape
// frames. Keep the corners of the motion curve, independent of frame
// rate. These are times and joint indices, never live scene objects.
export class ActionSamples {
  constructor(nodes,game,actors) {
    this.joints={};
    this.pending=null;
    this.active=false;
    for(const id of ['ar','pistol','sniper']) {
      const model=game.weapons.models?.[id],gun=game.player.avatar.rig?.gear?.[id]?.gun;
      if(!model?.bolt || !gun?.bolt) continue;
      const {id:key,boltTravel}=model.def;
      this.joints[id]={parts:{id:key,boltTravel},view:nodes.indexOf(model.bolt),field:nodes.indexOf(gun.bolt),
        hand:key==='sniper' ? nodes.indexOf(model.rh) : -1,grip:model.grip};
    }
    this.field=[];
    for(const actor of actors) {
      const bolt=actor.rig?.gun?.bolt;
      if(!bolt) continue;
      const {id,boltTravel}=actor.rig.support.parts;
      this.field.push({bolt,key:{parts:{id,boltTravel},index:nodes.indexOf(bolt)}});
    }
  }

  fieldClocks() {
    let active=null;
    for(const {bolt,key} of this.field) if(bolt.phase>=0)
      (active??=new Map()).set(key,bolt.phase);
    return active;
  }

  record(time,w) {
    const phase=w.actionTime??-1;
    const joints=phase<0 ? null : this.joints[w.current];
    if(!joints && !this.active) return;
    this.active=!!joints;
    const list=this.pending??=[],a=list.at(-2),b=list.at(-1);
    if(b?.time===time || (a && a.joints===joints && b.joints===joints &&
        Math.abs((b.phase-a.phase)*(time-a.time)-(phase-a.phase)*(b.time-a.time))<1e-10)) {
      b.time=time;b.phase=phase;b.joints=joints;
    } else list.push({time,phase,joints});
  }

  take(previous) {
    const keys=this.pending;
    this.pending=null;
    if(!previous) return keys;
    return keys ? previous.concat(keys) : previous;
  }
}

export function replayAction(targets,a,b,time) {
  if(a.fieldActions && b.fieldActions) for(const [key,start] of a.fieldActions) {
    const {index,parts}=key,end=b.fieldActions.get(key);
    if(end==null || end<start || b.cuts?.some(r=>r.start<=index && index<r.end)) continue;
    const clock=T.MathUtils.lerp(start,end,(time-a.time)/(b.time-a.time));
    poseAction(targets[index],parts,actionTravel(parts.id,clock),clock);
  }
  if(!b.actions) return;
  let prev=a.actions?.at(-1),next;
  for(const key of b.actions) {
    if(key.time<=time+1e-7) prev=key;
    else { next=key;break; }
  }
  if(!prev?.joints) return;
  const {parts,view,field,hand,grip}=prev.joints;
  const phase=prev.joints===next?.joints
    ? T.MathUtils.lerp(prev.phase,next.phase,(time-prev.time)/(next.time-prev.time)) : prev.phase;
  const amount=actionTravel(parts.id,phase);
  poseAction(targets[view],parts,amount,phase);
  poseAction(targets[field],parts,amount,phase);
  if(targets[hand] && targets[view]) handlePose(targets[hand],grip,targets[view],phase);
}
