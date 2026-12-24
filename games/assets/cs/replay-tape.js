import { Quaternion } from 'three';
import { insertEffect } from './effect-time.js';
import { crossesCut } from './replay-tracer.js';
import { STEP_LIFE } from './footstep-cues.js';
import { replayGrips, replayReloads } from './replay-grip.js';
import { HitSamples, replayHits } from './replay-hits.js';
import { ActionSamples, replayAction, slideAt } from './weapon-action.js';
import { watchFeet, recordFeet, replayFeet } from './replay-feet.js';
import { recordAllies, recordLife, trackShield } from './replay-team.js';
import { PatrolNotes } from './replay-patrol.js';
import { displayedHealth } from './vitals.js';
import { RANGE } from './range-rules.js';
import { BEACONS, SIGNAL } from './signal-rules.js';

const seconds=12, fps=20;
const lead=2, burst=4, tail=1.75;
const width=11; // Position, quaternion, scale and visibility.
const from=new Quaternion(), to=new Quaternion();
const surfaceHistory=()=>({decals:[],scratches:[],scorches:[],prints:[],splashes:[],fragments:[],detonations:[]});

// Names can repeat. Only an actual incoming round identifies an actor
// slot, and clip boundaries may exclude events held in the circular buffer.
export function nearestShooter(track,time,preferred=null) {
  const start=track.startTime,end=track.end;
  let selected=null,distance=Infinity;
  for(const e of track.events) {
    if(e.time<start || e.time>end || e.kind!=='hurt' || !Number.isInteger(e.shooter) || e.shooter<0) continue;
    const d=Math.abs(e.time-time);
    // Two attackers can fire in one simulation step. At the bookmarked
    // instant, follow the shot from the selected report row.
    if(e===preferred && d<1e-6) return e;
    if(d<=distance) { selected=e;distance=d; }
  }
  return selected;
}

// Reports link only to events retained in a playable clip. The end of
// the round wins ties so adjacent late shots stay on the same timeline.
export function reviewTargets(tape,key) {
  const targets=new Map();
  if(tape.recording || tape.duration<.5) return targets;
  for(const track of [tape.contact,tape.highlight,tape]) {
    if(!track) continue;
    for(const event of track.events) {
      const id=event[key];
      if(!Number.isInteger(id) || event.time<track.startTime || event.time>track.end) continue;
      const last=targets.get(id);
      if(!last || event.time>=last.event.time) targets.set(id,{event,track});
    }
  }
  return targets;
}

function storePose(node,data,i) {
  node.position.toArray(data,i);
  node.quaternion.toArray(data,i+3);
  node.scale.toArray(data,i+7);
  data[i+10]=+node.visible;
}

// Most local transforms are constant. Store the changed Float32 values
// against the start of this round. Each frame remains independently
// seekable even after the ring wraps underneath a saved highlight.
class PoseStorage {
  constructor(nodes) {
    const n=nodes.length*width;
    this.base=new Float32Array(n);
    for(let i=0;i<nodes.length;i++) storePose(nodes[i],this.base,i*width);
    this.left=new Float32Array(n);
    this.right=new Float32Array(n);
    this.indices=n<=65536 ? new Uint16Array(n) : new Uint32Array(n);
    this.limit=Math.floor(this.base.byteLength/(this.base.BYTES_PER_ELEMENT+this.indices.BYTES_PER_ELEMENT));
  }

  record(frame,nodes,lens) {
    const {base,left,indices}=this;
    // The player's camera is the first node in the pose buffer.
    if(lens) left.set(lens);
    for(let i=lens?1:0;i<nodes.length;i++) storePose(nodes[i],left,i*width);
    let count=0;
    for(let i=0;i<base.length;i++) {
      if(!Object.is(left[i],base[i])) indices[count++]=i;
    }
    // A densely animated rig can be smaller without the indices.
    if(count>this.limit) {
      if(frame.data?.length!==base.length) frame.data=new Float32Array(base.length);
      frame.indices=null;
      frame.data.set(left);
      return;
    }
    // Leave room for short-lived changes such as a blink or a reload.
    if(frame.indices?.constructor!==indices.constructor ||
       frame.data.length<count || frame.data.length>this.limit) {
      const size=Math.min(this.limit,Math.ceil((count*1.1+1)/32)*32);
      frame.data=new Float32Array(size);
      frame.indices=new indices.constructor(size);
    }
    frame.used=count;
    for(let j=0;j<count;j++) {
      const index=indices[j];
      frame.indices[j]=index;
      frame.data[j]=left[index];
    }
  }

  read(frame,buffer) {
    if(!frame.indices) return frame.data;
    buffer.set(this.base);
    for(let j=0;j<frame.used;j++) buffer[frame.indices[j]]=frame.data[j];
    return buffer;
  }
}

function pose(node,a,b,t,i,span,shot) {
  const j=i+10;
  node.visible=!!a[j];
  // The live camera can hide an ally or a covered lamp. Other views
  // still need the ally's position and the current size of the glow.
  const refit=node.userData.replayAlly || node.userData.replayLamp || node.userData.worldBolt;
  if(!node.visible && !refit) return;
  // Never slide across the level when a squad member respawns.
  if((!b[j] && !refit) || Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>3) t=0;
  const p=node.position, s=node.scale;
  p.x=a[i]+(b[i]-a[i])*t; p.y=a[i+1]+(b[i+1]-a[i+1])*t;
  p.z=node.userData.slide ? slideAt(node.userData.slide,a[i+2],b[i+2],t*span,shot && node.userData.playerSlide) : a[i+2]+(b[i+2]-a[i+2])*t;
  node.quaternion.slerpQuaternions(from.fromArray(a,i+3),to.fromArray(b,i+3),t);
  s.x=a[i+7]+(b[i+7]-a[i+7])*t; s.y=a[i+8]+(b[i+8]-a[i+8])*t; s.z=a[i+9]+(b[i+9]-a[i+9])*t;
}

// All timelines sample the same transforms, events and sound cues. Keep
// slot numbers aligned so recording can reuse everything except pinned poses.
class ReplayTrack {
  constructor(span=seconds,extra=0) {
    this.span=span;
    this.extra=extra;
    this.frames=[];
    this.head=this.count=0;
    this.events=[];
    this.sounds=[];
    this.footsteps=[];
    this.surfaces=surfaceHistory();
  }

  get capacity() { return Math.ceil(this.span*fps)+3+this.extra; }
  index(i) { return (this.head-this.count+i+this.capacity)%this.capacity; }
  at(i) { return this.frames[this.index(i)]; }

  sightAt(i,eye,direction) {
    // The camera is always first, including on a pinned pre-recoil pose.
    const lens=this.poses.read(this.at(i),this.poses.left);
    eye.fromArray(lens);
    direction.set(0,0,-1).applyQuaternion(from.fromArray(lens,3)).normalize();
  }

  get end() { return this.count ? this.at(this.count-1).time : 0; }
  get startTime() { return this.count ? Math.max(this.at(0).time,this.end-this.span) : 0; }
  get duration() { return this.end-this.startTime; }

  sample(secondsIn,targets,cover=null) {
    const time=Math.max(this.startTime,Math.min(this.startTime+secondsIn,this.end));
    let lo=0,hi=this.count;
    while(lo+1<hi) {
      const mid=(lo+hi)>>1;
      if(this.at(mid).time<=time+1e-7) lo=mid;
      else hi=mid;
    }
    const a=this.at(lo), b=this.at(Math.min(lo+1,this.count-1));
    const fraction=a===b ? 0 : Math.max(0,(time-a.time)/(b.time-a.time));
    const t=a.life!==b.life || a.alive!==b.alive ? 0 : fraction;
    // Scenery keeps moving across a respawn. Practice also has its own
    // wall clock, which can run faster than capped physics after a stall.
    const clock=a.clock+(b.clock-a.clock)*fraction;
    const poses=this.poses;
    // Supply both orientations even at t=0. Three's slerp can take a
    // different normalization path when its two inputs are identical.
    const left=poses.read(a,poses.left),right=a===b ? left : poses.read(b,poses.right);
    // Freeze just the rigs that change abruptly. Everyone else keeps
    // moving while the player falls or returns to the reinforcement pad.
    let i=0;
    if(b.cuts) for(const {start,end} of b.cuts) {
      if(i>=targets.length) break;
      for(;i<Math.min(start,targets.length);i++) pose(targets[i],left,right,fraction,i*width,b.time-a.time,b.fired);
      for(;i<Math.min(end,targets.length);i++) pose(targets[i],left,right,0,i*width,b.time-a.time,b.fired);
    }
    for(;i<targets.length;i++) pose(targets[i],left,right,fraction,i*width,b.time-a.time,b.fired);
    this.rails?.(targets,time);
    if(b.hits && fraction>0 && fraction<1) replayHits(targets,time,a,b,left,right,width);
    if(a.feet && b.feet && fraction>0 && fraction<1) replayFeet(targets,a,b);
    const held=this.afterBlasts(a,b,time);
    if(a.reloads && b.reloads && fraction>0 && fraction<1)
      replayReloads(targets,a.reloads,b.reloads,fraction,cover?.coverAt(held.drums));
    if(a.hands && b.hands && fraction>0 && fraction<1)
      replayGrips(targets,a.hands,b.hands,fraction,cover?.coverAt(held.drums));
    if(fraction>0 && fraction<1) replayAction(targets,a,b,time);
    return {a:held,b,t,fraction,time,clock};
  }

  // A detonation can occur between 20 Hz poses. Retire its source on
  // the actual blast, including at a hit bookmark. Keep both clips immutable.
  afterBlasts(a,b,time) {
    if(a===b || time<=a.time || (a.drums===b.drums && !a.items)) return a;
    let sample=a;
    for(let i=this.events.length-1;i>=0;i--) {
      const e=this.events[i];
      if(e.time<=a.time) break;
      if(e.kind!=='blast' || e.time>time+1e-7) continue;
      if(sample===a) sample={...a};
      if(e.drum!=null) {
        sample.drums|=1<<e.drum;
        sample.burning=sample.burning?.filter(d=>d.i!==e.drum);
      }
      if(e.item!=null) sample.items=sample.items?.filter(item=>item.id!==e.item);
    }
    return sample;
  }
}

// Combat retains the last twelve seconds, a highlight and, for patrol
// modes, the first contact if neither of those clips contains it.
// Practice retains a single timed run. Its best burst shares the same poses.
export class ReplayTape extends ReplayTrack {
  constructor() {
    super();
    this.clear();
  }

  clear(release=false) {
    if(release) this.frames.length=0;
    this.recording=false;
    this.shotAt=-1;
    this.trigger=null;
    this.handAt=-1;
    this.slash=0;
    this.practice=null;
    this.rails=null;
    this.exchanges=[];
    this.drops=[];
    this.life=0;
    this.highlight=null;
    this.candidate=null;
    this.patrol=this.contact=null;
    this.events=[];
    this.sounds=[];
    this.footsteps=[];
    this.surfaces=surfaceHistory();
    this.roots=[];
    this.fades=[];
    this.poses=null;
    this.actions=null;
    this.hero=null;
    this.mission=null;
    this.lastLead=0;
    this.interruption=null;
    this.nodes=[];
    this.grips=[];
    this.supports=[];
    this.hitSamples=new HitSamples();
    this.feet=[];
    this.squad=[];
    this.activeShields=new Map();
    this.playerRanges=[];
    this.head=this.count=this.next=0;
  }

  start(g) {
    this.clear();
    this.recording=true;
    if(g.rescueMode || g.mode==='classic') this.patrol=new PatrolNotes();
    this.practice=g.rangeMode ? g.range.round : null;
    // A final training throw can still be in the hand at 30 s. Keep the
    // wind-up, entire fuse and scoring cue without evicting the first one.
    this.span=this.practice ? RANGE.seconds+(g.throwDrill?5:0) : seconds;
    // Signal can bring an entire squad back on adjacent simulation ticks.
    // Keep one additional slot per computer actor across both tracks.
    const actors=[...g.enemies.list,...g.signal.allies];
    this.extra=g.signalMode ? actors.length : 0;
    if(this.frames.length>this.capacity) this.frames.length=this.capacity;
    this.radius=g.player.body.radius;
    for(const item of g.loot?.items || []) this.drop(0,item);
    // Pose nodes in the same traversal order as their playback clones.
    this.roots=[g.camera,g.weapons.root,...actors.map(e=>e.group)];
    for(const e of g.enemies.list) if(e.glare) this.fades.push(e.glare.material);
    if(g.rescueMode) {
      this.roots.push(g.rescue.group);
      this.mission=g.rescue.snapshot();
    }
    if(g.signalMode) {
      const field=g.signal.field;
      this.roots.push(field.root);
      this.fades.push(field.glow);
      for(const mesh of [...field.shields,...field.letters]) this.fades.push(mesh.material);
    }
    if(g.rangeMode) this.roots.push(g.range.field.root);
    if(g.manifest.group.visible) this.roots.push(g.manifest.group);
    this.hero=g.player.avatar.update(0).root;
    this.roots.push(this.hero);
    for(const [i,root] of this.roots.entries()) {
      const start=this.nodes.length;
      root.traverse(node=>this.nodes.push(node));
      const actor=actors[i-2],range={start,end:this.nodes.length};
      if(g.signalMode && actor) this.squad.push({actor,range,alive:actor.alive});
      if(i<2 || root===this.hero) this.playerRanges.push(range);
      if(root===this.hero) this.heroRange=range;
      const rig=root===this.hero ? g.player.avatar.rig : actor?.rig;
      if(rig) this.hitSamples.watch(root===this.hero ? g.player : actor,rig,this.nodes,start);
      if(rig) watchFeet(this.feet,root===this.hero ? g.player : actor,rig,this.nodes,start);
      if(rig?.support) this.supports.push({arm:rig.support,body:rig.gait.body,root:start});
      const arm=rig?.throwArm;
      if(arm) {
        const joints={root:start,upper:this.nodes.indexOf(arm.upper,start),lower:this.nodes.indexOf(arm.forearm,start),
          blade:arm.blade ? this.nodes.indexOf(arm.blade,start) : -1,
          a:arm.a,b:arm.b,upperAxis:arm.armAxis.clone(),grip:arm.grip.clone()};
        this.grips.push({arm,held:false,joints,range});
      }
    }
    if(g.rescueMode) for(const who of g.rescue.people) {
      const start=this.nodes.indexOf(who.actor?.root);
      if(start>=0) watchFeet(this.feet,who,who.actor,this.nodes,start);
    }
    if(this.practice && g.range.field.rails) {
      const {rails,units}=g.range.field;
      this.rails=rails.track(this.nodes,units,this.practice);
    }
    this.poses=new PoseStorage(this.nodes);
    this.actions=new ActionSamples(this.nodes,g,actors);
  }

  // The firing ray can use a slightly earlier recoil sample than the
  // end of the simulation step. Copy its lens before the kick advances.
  captureShot(time,camera) {
    if(!this.recording) return;
    this.shotAt=time;
    this.trigger=null;
    this.shotFov=camera.fov;
    storePose(camera,this.lens??=new Float32Array(width),0);
  }

  // A long frame caps physical catch-up but not the practice clock.
  // Stamp every cue on the same clock as the report, starting with
  // the trigger itself (wall impacts can precede the first score).
  cueTime(time) {
    if(!this.practice) return time;
    return this.practice.started || time===this.shotAt ? this.practice.elapsed : null;
  }

  event(time,kind,detail) {
    if(!this.recording) return;
    time=this.cueTime(time);
    if(time==null) return;
    const event={time,kind,...detail};
    this.events.push(event);
    if((kind==='hit' || kind==='kill') && event.value>0) {
      event.life=this.life;
      this.exchanges.push(event);
      if(this.exchanges.length>1536) this.exchanges.shift();
    }
    if(kind==='hurt' && event.hp===0) this.life++;
    if(this.events.length>1536) this.events.shift();
    return event;
  }

  sound(time,kind,pos,local,value,amount,foot,lag=0,ear) {
    if(!this.recording) return;
    if(local && (kind==='reload' || kind==='bolt')) this.handAt=time;
    // Keep frequent footsteps out of the hit-marker and tracer budget.
    time=this.cueTime(time);
    if(time==null) return;
    const {x,y,z}=pos;
    insertEffect(this.sounds,{time:Math.max(0,time-lag),kind,x,y,z,local,value,amount,foot,ear});
    if(this.sounds.length>2048) this.sounds.shift();
  }

  footstep(cue,life) {
    if(!this.recording || this.practice) return;
    insertEffect(this.footsteps,{...cue,life},'at');
    if(this.footsteps.length>1024) this.footsteps.shift();
  }

  surface(time,kind,poly,capacity,lag=0) {
    if(!this.recording) return;
    time=this.cueTime(time);
    if(time==null) return;
    if(this.practice && kind==='prints') poly={...poly,time:time-lag};
    const history=this.surfaces[kind];
    insertEffect(history,{time:Math.max(0,time-lag),poly});
    // Retain enough marks to paint the first frame after the ring wraps.
    // Keep this separate from hit markers, even during sustained fire.
    while(history.length>capacity && (history[capacity].time<time-this.span-.5 || history.length>2048)) history.shift();
  }

  // A case can predate either clip. Its placement never changes and a
  // wave produces at most one per enemy, so keep one interval per drop.
  drop(time,item) {
    if(this.recording) this.drops.push({item,start:time,end:Infinity});
  }
  collect(time,item) {
    if(!this.recording) return;
    const drop=this.drops.find(entry=>entry.item===item);
    if(drop) drop.end=time;
  }

  // A saved clip borrows the ring slots. Subsequent recordings replace
  // those slots on write, so all clips can share the same pose storage.
  clip(from,until) {
    const clip=new ReplayTrack(this.span,this.extra);
    clip.poses=this.poses;
    clip.rails=this.rails;
    for(let i=0;i<this.count;i++) {
      const frame=this.at(i);
      if(frame.time<from) continue;
      if(frame.time>until) break;
      const slot=this.index(i);
      clip.frames[slot]=frame;
      clip.head=(slot+1)%this.capacity;
      clip.count++;
    }
    const inRange=e=>e.time>=clip.startTime && e.time<=clip.end;
    clip.events=this.events.filter(e=>inRange(e) || crossesCut(e,clip.startTime));
    clip.sounds=this.sounds.filter(inRange);
    // A bearing can still be visible on the first frame of a clip.
    clip.footsteps=this.footsteps.filter(e=>e.at>clip.startTime-STEP_LIFE && e.at<=clip.end+1e-7);
    for(const kind of Object.keys(clip.surfaces))
      clip.surfaces[kind]=this.surfaces[kind].filter(mark=>mark.time<=clip.end);
    return clip;
  }

  preserveContact(time,final) {
    const first=this.patrol.first;
    if(first==null) return;
    // Save at most one approach, after its aftermath is in the buffer.
    if(!this.contact && time>=first+3.25) this.contact=this.clip(first-2,first+3.25);
    if(!final) return;
    const alreadyShown=this.startTime<=first || this.highlight &&
      this.highlight.startTime<=first && this.highlight.end>=first;
    if(alreadyShown || !this.contact?.events.some(e=>e.kind==='notice' && e.time===first))
      this.contact=null;
  }

  // Consider the encounter just before its approach would fall out of
  // the ring. This gives us the full burst and the aftermath, without
  // copying a model on every hit. Only the player's own hits qualify.
  preserveExchange(time,whole=false) {
    const queue=this.exchanges;
    // The newer encounter can replace a different, earlier clip only
    // once its first hit is no longer visible in the normal ending.
    if(this.candidate && this.candidate.first<this.startTime-1e-7) {
      this.highlight=this.candidate;
      this.candidate=null;
    }
    const ready=whole ? time : time-seconds+lead+.25;
    while(queue.length && queue[0].time<=ready) {
      const first=queue[0];
      let kills=0, damage=0, last=first.time;
      for(const e of queue) {
        if(e.time-first.time>burst || e.life!==first.life) break;
        last=e.time;
        if(e.kind==='kill') kills++;
        damage+=e.value;
      }
      queue.shift();
      const best=this.candidate || this.highlight;
      if(best && (kills<best.kills || (kills===best.kills && damage<=best.damage))) continue;

      const clip=this.clip(Math.min(first.time-lead,first.windup??Infinity),last+tail);
      if(clip.duration<.5 || clip.startTime>first.time || clip.end<last) continue;
      this.candidate=Object.assign(clip,{kills,damage,first:first.time});
    }
  }

  // Bookmark the first pose showing a completed action, so a jump to
  // a relay, pickup or handoff never shows its pre-interaction state.
  recordMission(g,frame) {
    const prev=this.mission, op=g.rescue;
    const next=op.snapshot(frame.mission===prev ? undefined : frame.mission);
    this.mission=frame.mission=next;
    const mark=(key,n)=>{
      frame.pinned=true;
      this.event(g.time,'objective',{key,n,total:op.count});
    };
    if(prev.phase==='relay' && next.phase!=='relay') mark('review.linked');
    if(next.linked>prev.linked) mark(op.delivery?'delivery.join':'review.joined',next.linked);
    if(next.evacuated>prev.evacuated) mark('rescue.safe',next.evacuated);
    if(next.manifest && !prev.manifest) mark('manifest.done');
    if(next.complete && !prev.complete) mark(op.delivery?'delivery.complete':'rescue.complete');
  }

  // Track the last team in front through a tie, including when its lead
  // predates the clip. A normal scoring tick does not need a bookmark.
  recordSignal(g,frame,previous,final) {
    recordLife(frame,g.player,g.signal.round,g.signal.respawn,this.activeShields);
    const glass=frame.shields??=[];
    for(let i=0;i<g.signal.field.shields.length;i++)
      glass[i]=this.activeShields.get(g.signal.squad.actors[i]);
    const round=g.signal.round;
    const lead=Math.sign(round.home-round.away);
    const reversal=lead && this.lastLead===-lead;
    if(lead) this.lastLead=lead;
    const stop=round.interruption;
    let key,held;
    if(previous) {
      if(final && round.winner && (round.overtime || Math.max(round.home,round.away)===SIGNAL.limit))
        key=round.winner==='draw' ? 'signal.draw' : lead>0 ? 'signal.win' : 'signal.loss';
      else if(round.overtime && !previous.overtime) key='signal.overtime';
      else if(round.leg!==previous.leg) key='review.beacon';
      else if(round.overtime) {
        if(stop && stop!==this.interruption) {
          key=stop.owner==='home'?'review.homeReset':'review.awayReset';
          held=(stop.hundredths/100).toFixed(2);
        }
      } else if(lead!==Math.sign(previous.home-previous.away)) {
        if(!lead) key=previous.home<previous.away?'review.homeTie':'review.awayTie';
        else if(reversal) key=lead>0?'review.homePass':'review.awayPass';
        else key=lead>0?'review.homeLead':'review.awayLead';
      }
    }
    // A shot can replace the previous frame. Read it before recycling
    // that score object and keep the marked pose for the next jump.
    frame.score=round.snapshot(frame.score);
    this.interruption=stop;
    frame.color=g.signal.field.glow.color.getHex();
    if(key) {
      frame.pinned=true;
      this.event(g.time,'objective',{key,tag:BEACONS[round.leg],held});
    }
  }

  record(g,final=false) {
    if(!this.recording) return;
    if(this.practice && !this.practice.started && !final) return;
    const time=this.practice?.elapsed ?? g.time, shot=this.shotAt===g.time;
    const notice=this.patrol?.sample(time,g.enemies.list,g.player);
    if(notice) this.event(time,'notice',notice);
    // Capture a patrol drawing a grenade, or abandoning it to dodge,
    // on the actual step. Pin the start, contact and end of a cut too.
    const slash=g.weapons.slashT>=0 ? (g.weapons.slashHit ? 2 : 1) : 0;
    const confirmation=g.ui?.confirmation;
    // A buffered jump may leave just one grounded pose between
    // flights. Keep the moment the boots and the landing sound meet.
    const landed=g.player.landedAt===g.time;
    let pin=landed || !!notice || slash!==this.slash || shot || confirmation?.time===time ||
      this.practice?.last?.at===time || this.handAt===g.time || !!g.weapons.cases?.ejected ||
      g.grenades.list.some(gr=>!gr.flight.saved);
    this.slash=slash;
    let cuts=null;
    for(const grip of this.grips) {
      const {items,forearm}=grip.arm;
      // An empty throwing hand is still on screen after release. Pin
      // its return to the gun separately from the projectile's departure.
      const held=forearm.visible && (grip.arm.blade?.visible ? 'knife' :
        items.frag.visible ? 'frag' : items.smoke.visible ? 'smoke' : null);
      if(grip.held && (!forearm.visible || (held && held!==grip.held))) (cuts??=[]).push(grip.range);
      if(held!==grip.held) { grip.held=held;pin=true; }
    }
    // A returning squad member can be just a few steps from the spawn.
    // Cut the entire rig, including its arms, even when the root barely moves.
    for(const slot of this.squad) {
      trackShield(this.activeShields,slot.actor,time);
      if(slot.alive===slot.actor.alive) continue;
      slot.alive=slot.actor.alive;
      if(slot.alive) (cuts??=[]).push(slot.range);
      pin=true;
    }
    const prev=this.count ? this.at(this.count-1) : null;
    if(g.signalMode) {
      trackShield(this.activeShields,g.player,time);
      const stop=g.signal.round.interruption;
      if(stop && stop!==this.interruption) pin=true;
    }
    // A chain reaction can light or shorten a fuse just before another
    // protected pose. Keep that first warning if the deadline moved up.
    if(prev && !pin) for(const d of g.map.drums) {
      if(d.done || !(d.fuse>0)) continue;
      const old=prev.burning?.find(source=>source.i===d.i);
      if(!old || time+d.fuse<prev.time+old.fuse-1e-7) {
        pin=true;
        break;
      }
    }
    const life=g.signalMode ? g.signal.deaths : 0;
    const lowRoof=g.player.headroom?.kneel>0 || !!g.player.headroom?.tight;
    if(prev && (prev.alive!==g.player.alive || prev.life!==life)) {
      (cuts??=[]).push(...this.playerRanges);
      pin=true;
    } else if(prev && g.player.alive && prev.height!==g.player.body.height && (lowRoof || prev.lowRoof)) {
      // Crossing a beam switches between holding the gun below it and
      // tucking it to the chest. Keep that transition out of the roof,
      // without skipping the eye or spending the tape on repeated toggles.
      (cuts??=[]).push(this.heroRange);
      if(time>=this.next-1/fps) pin=true;
    }
    if(cuts?.length>1) cuts.sort((a,b)=>a.start-b.start);
    // Pinned samples can push the next regular pose into the future.
    // Leave space for one more 40 ms simulation step before the gap
    // reaches 100 ms. A following event can still replace this pose.
    const due=time+1e-7>=this.next || (prev && time-prev.time+1e-7>=2/fps-.04);
    this.hitSamples.record(time,g.fx?.fieldCases?.ejections);
    this.actions.record(time,g.weapons);
    if(!due && !final && !pin) return;
    // Move the nearest 20 Hz sample without replacing earlier shots,
    // the first pose, objective changes or respawn boundaries.
    const replace=prev && (prev.time===time || (!due && pin && this.count>1 &&
      !prev.pinned && prev.alive===g.player.alive && prev.life===life &&
      time-this.at(this.count-2).time<=2/fps+1e-7 &&
      time-prev.time<=this.next-time+1e-7));
    if(!replace) this.next=Math.max(this.next+1/fps,time);
    const slot=replace ? (this.head+this.capacity-1)%this.capacity : this.head;
    // Replace a protected slot only when the regular recording wraps.
    // No synchronous deep copy or per-frame allocation on the common path.
    let frame=this.frames[slot];
    if(!frame || frame===this.highlight?.frames[slot] || frame===this.candidate?.frames[slot] ||
        frame===this.contact?.frames[slot]) {
      frame=this.frames[slot]={};
    }
    if(slot===this.head) {
      this.head=(this.head+1)%this.capacity;
      this.count=Math.min(this.count+1,this.capacity);
    }
    frame.cuts=cuts || (prev?.time===time ? prev.cuts : null);
    frame.hits=this.hitSamples.take(replace && prev.hits);
    frame.actions=this.actions.take(replace && prev.actions);
    recordFeet(this.feet,frame);
    frame.hands=null;
    frame.reloads=null;
    for(const slot of this.supports) {
      const {arm,root}=slot;
      if(!arm.reloadTime || !arm.magazine) continue;
      if(slot.magazine!==arm.magazine) {
        slot.magazine=arm.magazine;
        slot.joints={root,upper:this.nodes.indexOf(arm.upper,root),lower:this.nodes.indexOf(arm.forearm,root),
          mag:this.nodes.indexOf(arm.magazine,root),parts:arm.parts,elbow:arm.elbow,rest:arm.rest};
      }
      (frame.reloads??=[]).push({joints:slot.joints,time:arm.reloadTime,weight:arm.reloadWeight,height:slot.body.height});
    }
    for(const {arm,joints} of this.grips) {
      if(!arm.forearm.visible) continue;
      const point=arm.forearm.localToWorld(joints.grip.clone());
      (frame.hands??=[]).push({joints,point,blade:!!arm.blade?.visible});
    }
    this.poses.record(frame,this.nodes,shot ? this.lens : null);
    // The actor root supplies heading and position. Capture the aim pitch
    // separately from the swaying weapon. A zero eye height marks a fallen actor.
    const foes=g.enemies.list, count=foes.length+g.signal.allies.length;
    if(!frame.sights || frame.sights.length!==2*count) frame.sights=new Float32Array(2*count);
    for(let i=0;i<count;i++) {
      const e=foes[i]??g.signal.allies[i-foes.length];
      frame.sights[2*i]=e.alive ? (g.signalMode ? 1.45-e.kneelK*.34 : 1.5-e.kneelK*.4) : 0;
      frame.sights[2*i+1]=e.alive ? e.aimPitch : 0;
    }
    frame.time=time;
    frame.clock=g.clock??time;
    frame.pinned=pin;
    frame.fov=shot ? this.shotFov : g.camera.fov;
    frame.trigger=shot ? this.trigger : null;
    frame.fired=shot;
    frame.alive=g.player.alive;
    frame.height=g.player.body.height;
    frame.lowRoof=lowRoof;
    frame.yaw=g.player.yaw;
    frame.life=life;
    frame.hp=displayedHealth(g.player.health);
    frame.rangePoints=g.rangeMode ? g.range.round.points : undefined;
    frame.plateMarks=g.rangeMode ? g.range.field.paint?.marks : null;
    frame.plateTime=g.rangeMode ? g.range.round.elapsed : 0;
    frame.scope=g.weapons.scopeK;
    frame.aiming=g.weapons.ads>.5;
    frame.zooming=g.weapons.ads>.1;
    frame.reload=g.weapons.reloadCue??-1;
    g.ui?.reticle?.capture(frame);
    frame.confirmation=confirmation;
    const brass=g.weapons.cases;
    brass?.capture(frame,brass.ejected && frame.alive ? g.player.avatar.ejectionPort() : null);
    g.fx?.fieldCases?.capture(frame.fieldCases??={});
    // Shots pin a pose. Retain the remaining time (including a partial
    // automatic-fire step) so the lamp can fade between the 20 Hz poses.
    frame.flashT=g.weapons.flashT||0;
    if(frame.flashT>0) {
      frame.flashPower=g.weapons.flashPower;
      frame.flashPeak=g.weapons.flashPeak;
      g.weapons.vmFlash.position.toArray(frame.flashPos??=[]);
      frame.flashAngle=g.weapons.models[g.weapons.current].flash?.material.rotation??0;
    }
    // Opacity is not part of a node transform. Sample only the few
    // materials that fade, keeping all other level materials shared.
    if(frame.fades?.length!==this.fades.length) frame.fades=new Float32Array(this.fades.length);
    for(let i=0;i<this.fades.length;i++) frame.fades[i]=this.fades[i].opacity;
    if(this.mission) this.recordMission(g,frame);
    else frame.mission=undefined;
    if(g.signalMode) {
      recordAllies(this,g.signal,frame,prev);
      this.recordSignal(g,frame,prev?.score,final);
    } else {
      frame.allies=undefined;
      frame.color=g.rescueMode ? g.rescue.screen.material.color.getHex() : undefined;
      frame.score=undefined;
    }
    if(final) this.recording=false;
    frame.drums=0;
    frame.burning=null;
    for(const d of g.map.drums) {
      if(d.done) frame.drums|=1<<d.i;
      else if(d.fuse>0) (frame.burning??=[]).push({i:d.i,fuse:d.fuse});
    }
    // Sample the small subset of active fuel flames. A replay can seek
    // in either direction without running a particle simulation or RNG.
    frame.flames=g.fx?.flames?.length ? g.fx.flames.map(s=>({
      id:s.id,x:s.position.x,y:s.position.y,z:s.position.z,size:s.scale.x,
      color:s.material.color.getHex(),opacity:s.material.opacity,spin:s.material.rotation,
    })) : null;
    frame.dim=!!frame.flames && g.reduceMotion.matches;
    frame.clouds=g.grenades.clouds.length
      ? g.grenades.clouds.map(({x,cy,z,r,age,space})=>({x,cy,z,r,age,space})) : null;
    frame.items=g.grenades.list.length ? g.grenades.list.map(gr=>gr.flight.capture(gr)) : null;
    if(!g.rangeMode) this.preserveExchange(time);
    else if(final) {
      // All scoring runs, including a late rally, can win the highlight.
      this.preserveExchange(time,true);
      if(this.candidate?.duration<this.duration-.5) this.highlight=this.candidate;
    }
    if(this.patrol) this.preserveContact(time,final);
    if(final) {
      this.candidate=null;
      this.exchanges.length=0;
    }
    const start=time-this.span;
    while(this.events.length && this.events[0].time<start-.5) {
      if(crossesCut(this.events[0],start)) break;
      this.events.shift();
    }
    while(this.sounds.length && this.sounds[0].time<time-this.span-.5) this.sounds.shift();
    while(this.footsteps.length && this.footsteps[0].at<time-this.span-STEP_LIFE) this.footsteps.shift();
  }
}
