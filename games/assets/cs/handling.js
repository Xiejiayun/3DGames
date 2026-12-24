import { spaceTeam } from './spacing.js';

export const PLAYER_ACCEL=58;

// Both live practice and combat review describe the stance at the
// trigger, before the weapon advances the burst and applies recoil.
export function firingPose({player:p,weapons:w}) {
  const stance=!p.body.onGround ? 'air' : p.speed>.5 ? p.crouching ? 'slow' : 'move' : p.crouching ? 'crouch' : 'stand';
  const view=w.ads>=.999 ? 'ads' : w.ads<=.001 ? 'hip' : 'transition';
  return {stance,view,burst:w.current==='ar' ? w.burst+1 : 0};
}

// Integrate acceleration until the requested speed is reached, then coast.
// Use the mean velocity for the sweep. Carry the full end velocity only
// when a wall or another actor hasn't stopped or redirected the player.
export function movePlayer(world,b,x,z,accel,dt,opponents=null) {
  const v=b.vel,dx=x-v.x,dz=z-v.z,delta=Math.hypot(dx,dz);
  if(!dt) { world.moveBody(b,dt);return; }
  const step=dt*accel;
  const endX=delta<=step ? x : v.x+dx*step/delta;
  const endZ=delta<=step ? z : v.z+dz*step/delta;
  const fraction=.5*Math.min(1,delta/step);
  const meanX=endX+(v.x-endX)*fraction;
  const meanZ=endZ+(v.z-endZ)*fraction;
  v.x=meanX; v.z=meanZ;
  if(opponents && b.onGround) spaceTeam(b,null,dt,world,null,opponents);
  const contact=v.x!==meanX || v.z!==meanZ;
  world.moveBody(b,dt);
  if(contact) return;
  if(!b.hitX || endX*meanX<0) v.x=endX;
  if(!b.hitZ || endZ*meanZ<0) v.z=endZ;
}

// Sample from the last actual shot, including shots between simulation
// steps. At full speed a rifle retains just over half the previous kick.
// Waiting 220 ms restores first-shot accuracy on every weapon.
export function recoverSpread(peak,age,rpm) {
  if(!peak) return 0;
  const duration=Math.min(.22,2.2*60/rpm);
  const u=Math.max(0,Math.min(1,1-age/duration));
  return peak*u*u*(3-2*u);
}

// The camera follows the recoil target at 26/s. The target holds for
// 130 ms after a shot, then decays at 5.5/s. Evaluate both exponentials
// from the last trigger time, including a partial step across the hold.
const rise=26, settle=5.5, hold=.13;
export class Recoil {
  constructor() { this.reset(); }

  reset() {
    this.at=-Infinity;
    this.pitch=this.yaw=this.fromP=this.fromY=this.goalP=this.goalY=0;
  }

  sample(time) {
    const age=Math.max(0,time-this.at);
    if(age>4) {
      this.pitch=this.yaw=0;
      return;
    }
    const tail=Math.max(0,age-hold);
    const previous=Math.exp(-rise*age);
    const fast=Math.exp(-rise*tail);
    const goal=fast-previous+rise/(rise-settle)*(Math.exp(-settle*tail)-fast);
    this.pitch=previous*this.fromP+goal*this.goalP;
    this.yaw=previous*this.fromY+goal*this.goalY;
  }

  kick(time,pitch,yaw) {
    this.sample(time);
    const rest=Math.exp(-settle*Math.max(0,time-this.at-hold));
    this.fromP=this.pitch;
    this.fromY=this.yaw;
    this.goalP=this.goalP*rest+pitch;
    this.goalY=this.goalY*rest+yaw;
    this.at=time;
  }
}
