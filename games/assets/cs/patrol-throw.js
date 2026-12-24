import * as T from 'three';
import { ThrowArm } from './throw-arm.js';
import { THROW, clearReach } from './throw-pose.js';

const {smoothstep}=T.MathUtils;
export const PATROL_THROW={duration:.6,recovery:.22,spread:.03,liftSpread:.02};
const hand=new T.Vector3(), end=new T.Vector3(), eye=new T.Vector3(), probe={};
const sideAxis=new T.Vector3(),forward=new T.Vector3(0,0,-1);

// Each row gives a fraction of the range and an elevation. On ramps,
// also try aiming a little uphill to allow for the roll after contact.
const flatArcs=[
  [.78,40],[.78,54],[.62,40],[.78,66],[.62,54],[1,54],[1,66],[.62,66],[1,40]
];
const rampArcs=[
  [.62,40],[.78,54],[.78,54,4],[.78,66,2],[.9,54,4],[1,54,6],[.9,66,6],[.78,40],[.78,66]
];

// Keep the original sighting (or smoke screen mark) fixed. No new
// information about the target enters the search during the wind-up.
export class ThrowPlan {
  constructor(world,ox,oy,oz,tx,ty,tz,type) {
    Object.assign(this,{ox,oy,oz,tx,ty,tz,type});
    const floor=world.groundAt(tx,tz,.01,ty+.25);
    this.ramp=world._gcol?.kind===1 && ty-floor<.75 ? world._gcol : null;
    this.range=Math.hypot(tx-ox,tz-oz);
    this.i=this.used=0;
    this.best=this.pending=null;
    this.err=3;
  }

  error(p) {
    return Math.hypot(p.x-this.tx,(p.y-this.ty)*2,p.z-this.tz);
  }

  // One forecast per game tick, up to nine including stability checks.
  advance(ai) {
    const {ox,oy,oz,type,ramp}=this,arcs=ramp?rampArcs:flatArcs;
    if(this.pending) {
      // A marginal hit on a step or rail can reverse the whole path.
      // Test the short side of the existing spread without drawing it.
      const {v,err}=this.pending;
      this.pending=null;
      this.used++;
      const side=1-.6*PATROL_THROW.spread, lift=1-.6*PATROL_THROW.liftSpread;
      const p=ai.game.grenades.destination(type,ox,oy,oz,v.x*side,v.y*lift,v.z*side);
      if(!p.dead && this.error(p)<=4.5 && ai.clearThrow(type,p)) {
        this.best=v;this.err=err;
      }
    } else {
      this.tryNext(ai,arcs);
    }
    // Only start another slope attempt if both checks still fit.
    return !this.pending && (this.err<1.6 || this.range<1 || this.i>=arcs.length ||
      this.used+(ramp?2:1)>arcs.length);
  }

  tryNext(ai,arcs) {
    const {ox,oy,oz,tx,ty,tz,type,ramp}=this, {world,grenades}=ai.game;
    while(this.i<arcs.length && this.range>=1) {
      const [fraction,degrees,uphill=0]=arcs[this.i++];
      // Limit the departure angle relative to the direction of the arm.
      const shift=ramp ? ramp.dir*Math.min(uphill,.3*this.range) : 0;
      const dx=tx-ox+(ramp?.axis===0?shift:0), dz=tz-oz+(ramp?.axis===0?0:shift);
      const range=shift ? Math.hypot(dx,dz) : this.range;
      const d=range*fraction,a=degrees*T.MathUtils.DEG2RAD,c=Math.cos(a);
      const den=2*c*c*(d*Math.tan(a)-(ty-oy));
      if(den<=.05) continue;
      const speed=Math.sqrt(20*(d*d)/den);
      if(speed>22 || speed<6) continue;
      const x=dx/range*speed*c,y=speed*Math.sin(a),z=dz/range*speed*c;
      const p=grenades.destination(type,ox,oy,oz,x,y,z);
      this.used++;
      const err=this.error(p);
      if(!p.dead && err<this.err && Math.hypot(p.x-ox,p.z-oz)>7 && ai.clearThrow(type,p)) {
        if(!ramp) {
          this.best={x,y,z};this.err=err;
        } else if(world.lineClear(p.x,p.y+(type==='smoke'?1:0),p.z,tx,ty+.9,tz)) {
          this.pending={v:{x,y,z},err};
        }
      }
      return;
    }
  }
}

// A patrol keeps the rifle supported with the left hand. Only the right
// sleeve changes, using the same outfit, hand socket and damage zones as
// the player's body. Mount both projectiles before the tape starts.
export class PatrolThrow extends ThrowArm {
  constructor(rig,cast,name,kit) {
    super(rig,cast,name,{frag:kit.worldMesh('frag'),smoke:kit.worldMesh('smoke')});
    for(const item of Object.values(this.items)) {
      item.visible=false;
      item.scale.setScalar(THROW.scale).divide(rig.root.scale);
    }
    this.home.set(.072,-.112,-.249);
    this.restTurn=new T.Quaternion().setFromUnitVectors(this.foreAxis,forward);
    this.forward=new T.Vector3();
    this.origin=new T.Vector3();
    this.stowing=false;
  }

  // Let the elbow swing below the hand from the belt to the release.
  // The gun frame turns with the torso, so derive the hinge in body space.
  bendArm(out,soft,rig,axis,inverse) {
    const yaw=rig.root.rotation.y;
    sideAxis.set(Math.cos(yaw),0,-Math.sin(yaw)).transformDirection(inverse);
    out.crossVectors(axis,sideAxis).addScaledVector(sideAxis,.28);
  }

  orientPalm(out,axis) {
    // Starting the turn from the hanging arm would cross the opposite
    // direction when the wrist comes up, flipping the sleeve mid-throw.
    out.setFromUnitVectors(forward,axis).multiply(this.restTurn);
  }

  plan(actor,x,y,z) {
    const p=actor.body.pos;
    // Use the last known direction throughout the wind-up. A moving
    // opponent must not steer an already chosen throw.
    this.forward.set(x-p.x,0,z-p.z).normalize();
    const start=this.launch(actor);
    const job=actor.ai.throwJob(start.x,start.y,start.z,x,y,z,actor.throwType);
    job.fromX=p.x;
    job.fromZ=p.z;
    return job;
  }

  launch(actor) {
    const world=actor.game.world, p=actor.body.pos, f=this.forward;
    eye.set(p.x,p.y+1.6,p.z);
    const right=clearReach(world,probe,eye,p.x,eye.y,p.z,-f.z,0,f.x,THROW.side);
    const x=p.x-right*f.z,z=p.z+right*f.x;
    const ahead=clearReach(world,probe,eye,x,eye.y,z,f.x,0,f.z,.31);
    return this.origin.set(x+ahead*f.x,eye.y,z+ahead*f.z);
  }

  reset(rig) {
    this.stowing=false;
    this.items.frag.visible=this.items.smoke.visible=false;
    this.show(rig,false);
  }

  pose(actor) {
    const {rig,throwT,throwType,body,game}=actor;
    if(throwT<=0 || !actor.alive) {
      if(this.upper.visible) this.reset(rig);
      return;
    }
    this.show(rig,true);
    // If a teammate entered the blast area, return the same canister
    // to the belt along the draw arc instead of faking a release.
    const {duration,recovery}=PATROL_THROW;
    const t=this.stowing ? (duration-recovery)*throwT/recovery : duration-throwT;
    const p=body.pos;
    const inverse=this.frame(rig);
    const transfer=smoothstep(t,0,.1)*(1-smoothstep(t,.45,.6));
    const lift=smoothstep(t,.085,.225);
    const cast=smoothstep(t,.215,.35)*(1-smoothstep(t,.425,.575));
    // Keep the elbow bent in front of the shoulder when there is no
    // room to swing the forearm out to the side.
    // Draw back toward the collar until the hand is above low cover.
    const side=.35+.04*lift, depth=.245-.065*lift;
    const sn=Math.sin(actor.yaw),cs=Math.cos(actor.yaw);
    // From the trigger to the belt, then up beside the ear. On release
    // retain the exact point used by physics, even if the feet move.
    hand.set(p.x+cs*side-sn*depth,p.y+1.08+.63*lift-.32*actor.kneelK,p.z-sn*side-cs*depth)
      .applyMatrix4(inverse).lerp(this.home,1-transfer);
    if(actor.throwV || this.stowing) this.launch(actor);
    hand.lerp(end.copy(this.origin).applyMatrix4(inverse),cast);
    const item=this.items[throwType],wasHeld=item.visible;
    item.visible=(!!actor.throwV || this.stowing) && t>=.078;
    this.place(rig,game.world,item,hand,cast);
    return item.visible && !wasHeld ? item : null;
  }
}
