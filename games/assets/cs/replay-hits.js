import { Quaternion } from 'three';
import { slideAt } from './weapon-action.js';

// A hit or a kick can peak between two regular (20 Hz) poses. Keep
// the moving joints at contact, firing and ejection without shortening
// the recording or capturing the whole scene for each shot.
const from=new Quaternion(),to=new Quaternion(),stride=7;

export class HitSamples {
  constructor() {
    this.slots=[];
    this.pending=null;
  }

  watch(actor,rig,nodes,root) {
    if(!actor?.hitPose) return;
    const joints=[rig.hips,rig.spine,rig.head,rig.arms];
    // The gun is rigidly mounted on the arms. Include the shooter's
    // root so a turn or a sidestep doesn't separate it from the case.
    if(actor.rig===rig) joints.unshift(rig.root);
    if(actor.rig===rig && rig.gun?.bolt) joints.push(rig.gun.bolt);
    for(const leg of rig.gait.legs) joints.push(leg.upper,leg.lower,leg.boot);
    const ids=joints.map(joint=>nodes.indexOf(joint,root));
    this.slots.push({actor,joints,ids,previous:-1});
  }

  record(time,ejections) {
    for(const slot of this.slots) {
      const {actor,joints,ids}=slot,at=actor.hitPose.last;
      const firing=actor.lastFire===time || ejections?.get(actor)===time;
      if(time===slot.previous) continue;
      if(!firing && actor.handleAt!==time && (!actor.alive || time-at>.28 || (time!==at && time-slot.previous+1e-7<1/60))) continue;
      slot.previous=time;
      const groups=this.pending??=new Map();
      if(!groups.has(ids)) groups.set(ids,[]);
      const values=new Float32Array(ids.length*stride);
      for(let i=0;i<joints.length;i++) {
        joints[i].position.toArray(values,i*stride);
        joints[i].quaternion.toArray(values,i*stride+3);
      }
      groups.get(ids).push({time,values,firing});
    }
  }

  // Pinning a shot may replace the most recent regular frame. Carry
  // its incoming samples forward without mutating a saved highlight.
  take(previous) {
    const groups=this.pending;
    this.pending=null;
    if(!previous) return groups;
    if(!groups) return previous;
    for(const [ids,frames] of previous) {
      groups.set(ids,groups.has(ids) ? frames.concat(groups.get(ids)) : frames);
    }
    return groups;
  }
}

export function replayHits(targets,time,a,b,left,right,width) {
  for(const [ids,frames] of b.hits) {
    if(b.cuts?.some(r=>r.start<=ids[0] && ids[0]<r.end)) continue;
    let prev,next;
    for(const frame of frames) {
      if(frame.time<=a.time || frame.time>b.time || (frame.time===b.time && !frame.firing)) continue;
      if(frame.time<=time) prev=frame;
      else {next=frame;break;}
    }
    if(!prev && !next) continue;
    const t0=prev?.time??a.time, t1=next?.time??b.time;
    const f=(time-t0)/(t1-t0);
    const l=prev?.values??left,r=next?.values??right;
    for(let i=0;i<ids.length;i++) {
      const index=ids[i],node=targets[index];
      if(!node) continue;
      const h=prev ? i*stride : index*width, k=next ? i*stride : index*width;
      const z=node.userData?.slide ? slideAt(node.userData.slide,l[h+2],r[k+2],time-t0,next?.firing)
        : l[h+2]+(r[k+2]-l[h+2])*f;
      node.position.set(l[h]+(r[k]-l[h])*f,l[h+1]+(r[k+1]-l[h+1])*f,z);
      node.quaternion.slerpQuaternions(from.fromArray(l,h+3),to.fromArray(r,k+3),f);
    }
  }
}
