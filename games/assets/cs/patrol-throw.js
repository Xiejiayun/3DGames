import * as T from 'three';
import { ThrowArm } from './throw-arm.js';
import { THROW, clearReach } from './throw-pose.js';

const {smoothstep}=T.MathUtils;
export const PATROL_THROW={duration:.6,recovery:.22};
const hand=new T.Vector3(), end=new T.Vector3(), eye=new T.Vector3(), probe={};
const sideAxis=new T.Vector3(),forward=new T.Vector3(0,0,-1);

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
