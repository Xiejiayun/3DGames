import { PATROL_THROW } from './patrol-throw.js';
import { SMOKE, smokeBlocks, smokeDensity } from './smoke.js';
import { fitSmoke } from './smoke-space.js';
import { lengthFrom } from './rescue.js';

const delay=6.5;
const {duration,recovery}=PATROL_THROW;

// Walk back from the beacon along this actor's route. Only use information
// shared by both teams, never a defender's position or a hidden sighting.
export function screenPoint(world,actor,point) {
  const {body,path}=actor,p=body.pos;
  const distance=p.distanceTo(point);
  if(distance<14 || distance>30 || !path.length || lengthFrom(p,path)>distance+6) return null;
  const mark=point.clone();
  let left=8;
  for(let i=path.length-1;i>=-1;i--) {
    const q=i<0 ? p : path[i],d=mark.distanceTo(q);
    if(d>=left) {
      mark.lerp(q,left/d);
      break;
    }
    left-=d;mark.copy(q);
  }
  const y=world.groundAt(mark.x,mark.z,.09,mark.y+.4);
  if(Math.abs(y-mark.y)>.48 || Math.hypot(mark.x-point.x,mark.z-point.z)<6.4) return null;
  mark.y=y+.16;
  const dx=mark.x-p.x,dz=mark.z-p.z,range=Math.hypot(dx,dz);
  if(range<8 || range>23 || -Math.sin(actor.yaw)*dx-Math.cos(actor.yaw)*dz<.48*range) return null;
  return mark;
}

// A bounce down a ramp may uncover the lane or blind the entire circle.
// Check again when the hand opens, with the actual launch point and spread.
export function coversRoute(world,mark,point,end) {
  if(end.dead || end.opens>2 || Math.abs(end.y-mark.y)>1.05 ||
      Math.hypot(end.x-mark.x,end.z-mark.z)>2.5 ||
      Math.hypot(end.x-point.x,end.z-point.z)<SMOKE.radius+.3) return false;
  return world.lineClear(mark.x,mark.y+1.12,mark.z,end.x,end.y+1.25,end.z);
}

export class SmokeSupport {
  constructor(match) {
    this.match=match;
    this.reset();
  }

  reset() {
    this.held=0;
    this.owner=null;
    this.next=0;
    this.job=null;
    this.calls=new WeakMap();
  }

  available(actor) {
    const m=this.match;
    return actor.alive && actor.smokes>0 && actor.body.onGround && !actor.shield && !actor.dodge &&
      actor.reloadT<=0 && actor.burst<=0 && actor!==m.scout && !(actor.team==='home' && m.follow) &&
      (actor.team==='home' ? this.owner==='away' : this.owner==='home') &&
      this.held>=delay && !m.round.overtime && m.round.left>7;
  }

  // A squadmate knows where a called throw should open. Use the same
  // rebounds, remaining growth time and cover as a live smoke grenade.
  friendlySmoke(gr) {
    if(gr.cloud?.age>=SMOKE.grow) return gr.cloud;
    const {grenades,map,world}=this.match.game;
    const drums=map.drumArt?.cover.instanceMatrix.version;
    let c=this.calls.get(gr);
    // The map can collapse a barrel after physics but before orders.
    const dropped=gr.rest && gr.support && gr.support.maxY!==gr.supportHeight;
    if(!c || dropped || c.drums!==drums || c.count!==world.cols.length) {
      const p=gr.rest && !dropped ? gr :
        grenades.destination('smoke',gr.x,gr.y,gr.z,gr.vx,gr.vy,gr.vz,null,gr);
      c={x:p.x,y:p.y,z:p.z,cy:p.y+SMOKE.rise,r:p.dead?0:SMOKE.radius,drums,count:world.cols.length};
      this.calls.set(gr,c);
    }
    return c;
  }

  covered(actor,mark) {
    const {game:g,point}=this.match,p=actor.body.pos;
    if(!g.grenades.list.length && !g.grenades.clouds.length) return false;
    const incoming=[];
    // Teammates can call their own throw before it lands. A rival's
    // unseen canister must never give away the play.
    for(const gr of g.grenades.list) {
      if(gr.type!=='smoke' || (gr.owner?.team??'home')!==actor.team) continue;
      if(gr.popped && gr.life<2) continue;
      const c=this.friendlySmoke(gr);
      if(!c.r) continue;
      if(c!==gr.cloud) {
        fitSmoke(c,g.world);
        incoming.push(c);
      }
      if(smokeDensity(c,mark.x,mark.y+1.3,mark.z)>.08) return true;
    }
    if(!incoming.length && !g.grenades.clouds.length) return false;
    const eye=p.y+1.45;
    for(const q of [mark,point]) {
      const y=q.y+1.3;
      if(!g.world.lineClear(p.x,eye,p.z,q.x,y,q.z)) continue;
      // A screen may cut across the lane before it reaches the mark.
      // Never add an expanding cloud to its own predicted density.
      if(smokeBlocks(g.grenades.clouds,p.x,eye,p.z,q.x,y,q.z) ||
          smokeBlocks(incoming,p.x,eye,p.z,q.x,y,q.z)) return true;
    }
    return false;
  }

  update(dt,actors) {
    const m=this.match,g=m.game;
    if(m.round.owner!==this.owner) {
      this.owner=m.round.owner;
      this.held=0;this.job=null;
    }
    if(this.owner!=='home' && this.owner!=='away') return;
    this.held+=dt;
    if(this.held<delay || g.time<this.next) return;
    if(!this.job) {
      for(const e of actors) {
        if(!this.available(e) || e.throwT>0 || !e.rig.throwArm) continue;
        const mark=screenPoint(g.world,e,m.point);
        if(!mark || this.covered(e,mark)) continue;
        e.throwType='smoke';
        this.job={actor:e,mark,trial:e.rig.throwArm.plan(e,mark.x,mark.y,mark.z)};
        break;
      }
      if(!this.job) {this.next=g.time+.12;return;}
    }
    const {actor,mark,trial}=this.job,p=actor.body.pos;
    const eligible=this.available(actor) && Math.hypot(p.x-trial.fromX,p.z-trial.fromZ)<1.25;
    // Bound the search to one arc a tick. Keep walking while deciding.
    if(eligible && !g.enemies.solveStep(trial)) return;
    this.job=null;
    this.next=g.time+.32;
    if(!eligible || !trial.best || this.covered(actor,mark)) return;
    const {x,y,z}=trial.best,from=actor.rig.throwArm.launch(actor);
    const end=g.grenades.destination('smoke',from.x,from.y,from.z,x,y,z);
    if(!coversRoute(g.world,mark,m.point,end)) return;
    actor.screen=mark;
    actor.throwT=duration;
    actor.throwV=trial.best;
    // Allow time to return the right hand to the trigger after recovery.
    actor.shotT=Math.max(actor.shotT,.14);
    g.grenades.prepareSmoke();
  }

  wind(actor,dt) {
    const m=this.match,g=m.game,b=actor.body,arm=actor.rig.throwArm;
    if(actor.dodge?.goal || !b.onGround) {
      actor.throwT=0;actor.throwV=null;actor.screen=null;arm.reset(actor.rig);
      return false;
    }
    if(actor.throwV && (!this.available(actor) || this.covered(actor,actor.screen))) {
      arm.stowing=true;actor.throwV=null;
      actor.throwT=recovery*(duration-actor.throwT)/(duration-recovery);
    }
    actor.throwT=Math.max(0,actor.throwT-dt);
    if(!actor.throwT) {actor.screen=null;arm.reset(actor.rig);return false;}
    if(actor.throwV && actor.throwT<=recovery) {
      const gr=actor.releaseThrow(end=>coversRoute(g.world,actor.screen,m.point,end));
      if(gr) {
        // Keep the approach open for the next push. Player canisters
        // and patrols in other modes keep the full smoke duration.
        gr.smokeLife=11;
        if(actor.team==='home') g.replay.tape.event(g.time,'ally',{ally:actor.slot,action:'screen'});
        if(actor.team==='home' && m.noticeT<=0 && g.player.alive && !g.player.shield) {
          m.notice='signal.cover';m.noticeT=1.45;
        }
      }
    }
    const {x,z}=arm.forward;
    actor.faceYaw=Math.atan2(-x,-z);
    actor.kneel=actor.rushing=false;
    actor.aimPitch=0;actor.speedNow=0;
    b.vel.x=b.vel.z=0;
    g.world.moveBody(b,dt);
    return true;
  }
}
