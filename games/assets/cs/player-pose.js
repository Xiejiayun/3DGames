import * as T from 'three';
import { stepLength } from './gait.js';

const {clamp,damp}=T.MathUtils;

// A first-person weapon is rendered separately from the world. Give the
// player a full articulated body for incoming rounds, on the same rig as
// everyone else. The movement collider still limits the damageable volume.
export class PlayerPose {
  constructor(player,pose) {
    this.player=player;
    this.pose=pose;
    this.ray=new T.Raycaster();
    this.hits=[];
    this.rigs=new Map();
    this.motion={};
  }

  reset() {
    this.phase=this.hip=0;
  }

  update(dt) {
    const p=this.player, g=p.game, b=p.body, w=g.weapons;
    let rig=this.rigs.get(g.actorName);
    if(!rig) {
      rig=g.chars.rig(g.actorName,g.faction==='ct'?'m4':'ak');
      rig.gait.body=b;
      rig.gait.lowStance=true;
      this.rigs.set(g.actorName,rig);
    }
    this.rig=rig;
    const speed=p.alive && b.onGround ? p.speed : 0;
    const yaw=p.yaw+p.recY;
    const ahead=-Math.sin(yaw)*b.vel.x-Math.cos(yaw)*b.vel.z;
    const side=Math.cos(yaw)*b.vel.x-Math.sin(yaw)*b.vel.z;
    const way=ahead<-.25*speed ? -1 : 1;
    const angle=speed>.5 ? Math.atan2(-side*way,Math.abs(ahead)) : 0;
    this.hip=damp(this.hip,clamp(angle,-1.15,1.15),10,dt);
    this.phase+=way*speed*dt*Math.PI/stepLength(speed);
    const m=this.motion;
    m.walk=this.phase;
    m.hip=this.hip;
    m.stride=clamp(speed/3.2,0,1);
    m.run=clamp((speed-3.4)/2.4,0,1);
    m.lean=clamp((speed-2.4)/2.6,0,1);
    m.aim=p.sprinting ? .15 : 1;
    m.pitch=clamp(p.pitch+p.recP,-.9,.9);
    m.kneel=+p.crouching;
    m.kick=clamp(w.kickZ*22,0,1);
    m.flinch=clamp(1-8*p.sinceHit,0,1);
    m.toss=w.throwT>=0 ? Math.sin(w.throwT*2*Math.PI) : 0;
    m.dead=0;
    m.idle=g.reduceMotion.matches ? 0 : g.time;
    m.speed=speed;
    rig.root.position.copy(b.pos);
    rig.root.rotation.y=yaw;
    this.pose(rig,m);
    if(m.kneel) {
      // The player can use a 1.15 m opening. A standard guard kneel is too
      // tall. Sit back over both heels and keep the sights level.
      rig.hips.position.z=.115;
      rig.spine.rotation.x-=.32;
      rig.arms.rotation.x+=.32;
    } else rig.hips.position.z=0;
    return rig;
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
        break;
      }
    }
    hits.length=0;
    return distance;
  }
}
