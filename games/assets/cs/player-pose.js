import * as T from 'three';
import { stepLength } from './gait.js';
import { FallPose } from './fall.js';
import { hitTwist } from './hit-pose.js';
import { clipMuzzle } from './weapon-pose.js';
import { handleReach, poseAction } from './weapon-action.js';
import { mountBoltArm, poseBoltArm } from './bolt-arm.js';
import { THROW } from './throw-pose.js';
import { ThrowArm } from './throw-arm.js';
import { mountBlade, poseBlade, slashArc } from './knife-pose.js';

const {clamp,damp,smoothstep}=T.MathUtils;

// Use the same stride for the eye, hands and third-person rig.
// The camera is placed before the weapon runs, so read the coming phase
// without advancing the body a second time when a grenade is released.
function strideDelta(speed,dt) {
  return speed*dt*Math.PI/stepLength(speed);
}

// The tape addresses joints in traversal order. Keep the same children
// throughout a round, even while switching weapons or throwing from a slot.
function equipment(rig,kit,rifle) {
  const gear=rig.gear={ar:{gun:rig.gun,mag:rig.support.magazine,parts:kit.parts(rifle)}};
  rig.gun.bolt.userData.playerSlide=true;
  for(const id of ['pistol','sniper','knife','frag','smoke']) {
    const parts=kit.parts(id), gun=kit.worldMesh(id);
    if(gun.bolt) gun.bolt.userData.playerSlide=true;
    const mag=parts.mag ? kit.worldMagazine(id) : null;
    if(mag) gun.add(mag);
    gun.position.copy(rig.gun.position);
    gun.scale.copy(rig.gun.scale);
    let rest=null;
    if(id==='pistol') {
      gun.position.set(.07,-.04,-.276);
      rest=new T.Vector3(.014,-.11,-.255);
    } else if(!mag) {
      if(id!=='knife') gun.position.set(.16,-.08,-.31);
      gun.scale.setScalar(id==='knife'?1.08:THROW.scale);
      rest=new T.Vector3(-.19,-.27,-.35);
    }
    gun.visible=false;
    rig.arms.add(gun);
    gear[id]={gun,mag,parts,rest};
  }
  rig.held='ar';
}

function hold(rig,w,alive) {
  const id=w.showingThrow ? w.throwType : w.current;
  const {gun,mag,parts,rest}=rig.gear[id];
  if(id!==rig.held) {
    rig.gear[rig.held].gun.visible=false;
    rig.support.equip(gun,mag,parts,rest);
    rig.held=id;
  }
  poseAction(gun.bolt,parts,w.boltK,w.actionTime);
  // The knife and canisters are children of the separate right forearm.
  // Retire their own visibility with that arm on a fall, including on tape.
  const grenade=id==='smoke' || id==='frag';
  gun.visible=grenade ? alive && (!!w.pendingThrow || !w.showingThrow && w.count(id)>0)
    : id!=='knife' || alive;
}

// A first-person weapon is rendered separately from the world. Give the
// player a full articulated body for incoming rounds, on the same rig as
// everyone else. The movement collider still limits the damageable volume.
export class PlayerPose {
  constructor(player,pose) {
    this.player=player;
    this.pose=pose;
    this.ray=new T.Raycaster();
    this.contact={};
    this.hits=[];
    this.rigs=new Map();
    this.motion={};
  }

  reset() {
    for(const rig of this.rigs.values()) rig.gait.reset();
    this.phase=this.hip=this.viewRate=0;
    this.fall=null;
  }

  viewPhase(dt) {
    const p=this.player;
    if(!dt) return p.bob;
    const speed=p.body.onGround ? p.speed : 0;
    const gap=this.phase+strideDelta(speed,dt)-p.bob;
    // Ease through takeoff and landing. At a sprint the legs travel
    // just under 16 radians per second, allowing a little catch-up.
    const rate=clamp(gap/dt,-18,18);
    this.viewRate+=clamp(rate-this.viewRate,-720*dt,720*dt);
    return p.bob+this.viewRate*dt;
  }

  update(dt,kneel=Number(this.player.crouching)) {
    const p=this.player, g=p.game, b=p.body, w=g.weapons;
    let rig=this.rigs.get(g.actorName);
    if(!rig) {
      const rifle=g.faction==='ct'?'m4':'ak';
      rig=g.chars.rig(g.actorName,rifle);
      equipment(rig,g.kit,rifle);
      rig.throwArm=new ThrowArm(rig,g.chars.cast,g.actorName);
      mountBlade(rig);
      mountBoltArm(rig,rig.gear.sniper.gun);
      rig.gait.body=b;
      rig.gait.lowStance=true;
      this.rigs.set(g.actorName,rig);
    }
    this.rig=rig;
    hold(rig,w,p.alive);
    const speed=p.alive && b.onGround ? p.speed : 0;
    const yaw=p.yaw+p.recY;
    const ahead=-Math.sin(yaw)*b.vel.x-Math.cos(yaw)*b.vel.z;
    const side=Math.cos(yaw)*b.vel.x-Math.sin(yaw)*b.vel.z;
    const way=ahead<-.25*speed ? -1 : 1;
    const angle=speed>.5 ? Math.atan2(-side*way,Math.abs(ahead)) : 0;
    this.hip=damp(this.hip,clamp(angle,-1.15,1.15),10,dt);
    // Keep alternating feet through a turn. Reverse the direction of
    // the swing instead of rewinding the half-step already in progress.
    if(dt>0 && speed>0) {
      const gait=rig.gait;
      gait.direction=gait.takeoff>.5 ? damp(gait.direction,way,20,dt) : way;
    }
    this.phase+=strideDelta(speed,dt);
    const m=this.motion;
    m.walk=this.phase;
    m.hip=this.hip;
    m.stride=clamp(speed/3.2,0,1);
    m.run=clamp((speed-3.4)/2.4,0,1);
    m.lean=clamp((speed-2.4)/2.6,0,1);
    m.aim=p.sprinting ? .15 : 1;
    m.pitch=clamp(p.pitch+p.recP,-.9,.9);
    m.kneel=kneel;
    m.kick=clamp(w.kickZ*22,0,1);
    m.impact=p.alive ? p.hitPose.sample(g.time,g.reduceMotion.matches) : null;
    const previousSink=rig.gait.sink;
    let launch=w.tossing ? w.throwPath(w.tossSoft) : null;
    // Shorten the wind-up with the available space in front of the chest.
    m.toss=launch ? (w.tossSoft ? .26 : 1)*launch.reach/THROW.reach*Math.sin(Math.PI*w.throwT/THROW.returnAt) : 0;
    m.reload=p.alive && !w.showingThrow ? w.reloadPose : 0;
    m.reloadWeight=w.reloadWeight;
    m.idle=g.reduceMotion.matches ? 0 : g.time;
    m.speed=speed;
    if(p.alive) rig.gait.advance(dt,speed,this.phase);
    rig.root.position.copy(b.pos);
    rig.root.rotation.set(0,yaw,0);
    this.pose(rig,m,g.world);
    const blade=p.alive && rig.held==='knife' ? slashArc(w.slashPose) : null;
    if(p.alive) {
      const lower=1-smoothstep(w.drawK,0,1);
      const tuck=w.wall*(1-lower)*(1-w.ads);
      rig.arms.rotation.x-=.56*lower+.18*tuck;
      rig.arms.rotation.y+=.55*tuck;
      if(blade) {
        // Turn the torso into the cut without pulling the off hand
        // through the target or turning the head away from the camera.
        const turn=-.12*blade.wind+.19*blade.cut;
        rig.spine.rotation.y+=turn;
        rig.head.rotation.y-=turn;
      }
    }
    if(m.kneel) {
      // The player can use a 1.15 m opening. A standard guard kneel is too
      // tall. Sit back over both heels and keep the sights level.
      rig.spine.rotation.x-=.32*m.kneel;
      rig.arms.rotation.x+=.32*m.kneel;
    }
    if(rig.held==='frag' || rig.held==='smoke') {
      // Keep the ready hand ahead of the vest even while looking down.
      rig.arms.rotation.x=Math.max(-.09+.22*m.kneel,rig.arms.rotation.x);
    } else if(blade) {
      // The chest leans over the knees when looking down. Keep the
      // returning hand above the leading thigh, even on a side step.
      const low=Math.max(-.28,-.54+.44*m.kneel-rig.spine.rotation.x);
      rig.arms.rotation.x=clamp(rig.arms.rotation.x,low,.57+.17*m.kneel);
    } else if(rig.held!=='knife') rig.cover.hold(rig);
    rig.support.pose(m.reload,0,m.reloadWeight,rig.cover);
    if(launch && previousSink!==rig.gait.sink) launch=w.throwPath(w.tossSoft);
    rig.throwArm.blade.visible=!!blade;
    if(blade) poseBlade(rig,g.world,blade);
    else rig.throwArm.pose(rig,g,launch);
    poseBoltArm(rig,rig.held==='sniper' ? handleReach(w.actionTime) : 0);
    if(!p.alive) {
      this.fall??=new FallPose(yaw);
      this.fall.apply(rig,g.world,p.deathT);
    }
    return rig;
  }

  ejectionPort() {
    const {gun,parts}=this.rig.gear[this.player.game.weapons.current];
    return parts.eject ? gun.localToWorld(new T.Vector3(...parts.eject)) : null;
  }

  muzzle(impact) {
    // First-person hands have their own projection. Store the world barrel
    // at the instant of firing so the follow view can use the same impact.
    const g=this.player.game, eye=g.camera.position;
    const {gun,parts}=this.update(0,this.player.crouchBlend).gear[g.weapons.current];
    const point=gun.localToWorld(new T.Vector3(...parts.muzzle));
    return clipMuzzle(g.world,eye.x,eye.y,eye.z,point,impact);
  }

  trace(ox,oy,oz,dx,dy,dz,limit) {
    const p=this.player,b=p.body,q=b.pos;
    const rig=this.update(0), {ray,hits}=this;
    ray.ray.origin.set(ox,oy,oz);
    ray.ray.direction.set(dx,dy,dz);
    ray.far=limit;
    rig.root.updateMatrixWorld(true);
    hits.length=0;
    ray.intersectObjects(rig.damageParts,false,hits);
    let distance=-1;
    for(const hit of hits) {
      const v=hit.point;
      if(hit.distance<limit && v.y>=q.y && v.y<=q.y+b.height &&
          Math.abs(v.x-q.x)<=b.radius && Math.abs(v.z-q.z)<=b.radius) {
        distance=hit.distance;
        const contact=this.contact;
        contact.zone=hit.object.userData.zone;
        contact.dx=dx; contact.dz=dz;
        contact.twist=hitTwist(q,v,dx,dz);
        break;
      }
    }
    hits.length=0;
    return distance;
  }
}
