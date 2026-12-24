import * as T from 'three';
import { RELOAD_BEATS } from './reload-pose.js';
import { BOLT_KNOB as knob, watchBoltArm, replayBoltArm } from './bolt-arm.js';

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
const contact=new T.Vector3();
export const handleReach=time=>smooth(time,.095,lift)*(1-smooth(time,.8,1));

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
  const reach=handleReach(time);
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
    this.active=null;
    for(const id of ['ar','pistol','sniper']) {
      const model=game.weapons.models?.[id],gun=game.player.avatar.rig?.gear?.[id]?.gun;
      if(!model?.bolt || !gun?.bolt) continue;
      const {id:key,boltTravel}=model.def;
      this.joints[id]={parts:{id:key,boltTravel},view:nodes.indexOf(model.bolt),field:nodes.indexOf(gun.bolt),
        sleeve:key==='sniper' ? watchBoltArm(nodes,game.player.avatar.rig) : null,
        hand:key==='sniper' ? nodes.indexOf(model.rh) : -1,grip:model.grip};
    }
    this.field=[];
    for(const actor of actors) {
      const bolt=actor.rig?.gun?.bolt;
      if(!bolt) continue;
      const {id,boltTravel}=actor.rig.support.parts;
      const key={parts:{id,boltTravel},field:nodes.indexOf(bolt),sleeve:watchBoltArm(nodes,actor.rig)};
      this.field.push({bolt,key,active:false});
    }
  }

  // Save changes of speed and explicit releases between two poses.
  // A stopped actor and the player's interrupted draw need independent
  // clocks even when they are both cycling the same kind of weapon.
  record(time,w) {
    const phase=w.actionTime??-1;
    const current=phase<0 ? null : this.joints[w.current];
    if(this.active && this.active!==current) this.sample(this.active,time,-1);
    if(current) this.sample(current,time,phase);
    this.active=current;
    for(const slot of this.field) {
      const at=slot.bolt.phase??-1;
      if(at>=0 || slot.active) this.sample(slot.key,time,at);
      slot.active=at>=0;
    }
  }

  sample(key,time,phase) {
    const group=this.pending??=new Map();
    if(!group.has(key)) group.set(key,[]);
    const list=group.get(key),a=list.at(-2),b=list.at(-1);
    if(b?.time===time || (a && phase>=0 && a.phase>=0 && b.phase>=0 &&
        Math.abs((b.phase-a.phase)*(time-a.time)-(phase-a.phase)*(b.time-a.time))<1e-10)) {
      b.time=time;b.phase=phase;
    } else list.push({time,phase});
  }

  take(previous) {
    const group=this.pending;
    this.pending=null;
    if(!previous) return group;
    if(!group) return previous;
    // A pinned shot can replace a regular pose. Its incoming actions
    // still belong to this interval and may already be in a saved clip.
    for(const [key,list] of previous)
      group.set(key,group.has(key) ? list.concat(group.get(key)) : list);
    return group;
  }
}

export function replayAction(targets,a,b,time) {
  if(!b.actions) return;
  for(const [key,list] of b.actions) {
    const {parts,view,field,hand,grip,sleeve}=key;
    if(view==null && b.cuts?.some(r=>r.start<=field && field<r.end)) continue;
    let prev=a.actions?.get(key)?.at(-1),next;
    for(const point of list) {
      if(point.time<=time+1e-7) prev=point;
      else { next=point;break; }
    }
    if(!prev || (prev.phase<0 && !sleeve)) continue;
    const phase=prev.phase>=0 && next?.phase>=0 && (view!=null || next.phase>=prev.phase)
      ? T.MathUtils.lerp(prev.phase,next.phase,(time-prev.time)/(next.time-prev.time)) : prev.phase;
    const amount=actionTravel(parts.id,phase);
    if(view!=null) poseAction(targets[view],parts,amount,phase);
    poseAction(targets[field],parts,amount,phase);
    if(sleeve) replayBoltArm(sleeve,targets,targets[field],handleReach(phase));
    if(targets[hand] && targets[view]) handlePose(targets[hand],grip,targets[view],phase);
  }
}
