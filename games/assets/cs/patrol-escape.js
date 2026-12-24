import { BLAST } from './blast-warnings.js';
import { blastRisk, dodgeTraffic } from './blast-escape.js';

// Also used by the live movement controller. Speeds are in metres/s.
export const PATROL_ACCEL=15, PATROL_BRAKE=20;
const span=1/PATROL_ACCEL+1/PATROL_BRAKE;
const turns=[0,.45,-.45,.94,-.94,1.44,-1.44,1.92,-1.92,2.42,-2.42,Math.PI];
const lengths=[1,.7,.4,.17];

function hazard(h) {
  const type=h.drum?BLAST.drum:BLAST.frag;
  return {source:h,x:h.px,y:h.drum?type.height:h.py,z:h.pz,radius:type.actorRadius};
}

// Convert between stopping time and distance. A short dash starts braking
// before it ever reaches full speed.
function dashDistance(seconds,speed) {
  const peak=Math.min(speed,seconds/span);
  return peak*(seconds-peak*span*.5);
}

function dashTime(length,speed) {
  return length>.5*speed*speed*span ? length/speed+speed*.5*span : Math.sqrt(2*length*span);
}

// Keep reaction delays independent. A live but unseen grenade does not
// interrupt a turn. Simultaneous warnings must not create a relay loop.
export function reactToBlasts(e,dt) {
  let pending=null,first=null,changed=false;
  for(let i=e.dangers.length-1;i>=0;i--) {
    const observation=e.dangers[i],h=observation.source;
    if(h.done || h.dead) {
      e.dangers.splice(i,1);
      continue;
    }
    if(observation.wait>0) {
      observation.wait-=dt;
      if(observation.wait>0) {
        if(!pending || h.fuse<pending.fuse) pending=h;
        continue;
      }
      changed=true;
    }
    if(!first || h.fuse<first.fuse) first=h;
  }
  if(!first) {
    if(e.state!=='evade') e.threat=pending;
  } else if(e.state!=='evade' || first!==e.threat) {
    e.threat=first;
    e.startEvade();
  } else if(changed) e.escape=null;
}

// A patrol can only plan against threats it has noticed and reacted to.
// With overlapping fuses, prefer a refuge that also screens the next blast.
export function planEscape(e,speed) {
  const {world}=e.game,b=e.body,p=b.pos,v=b.vel;
  const th=hazard(e.threat),next=[];
  const fuse=th.source.fuse??0,time=Math.max(0,fuse-.026);
  for(const {source,wait} of e.dangers) {
    if(source!==th.source && wait<=0 && source.fuse<=fuse+.65) next.push(hazard(source));
  }
  const spot=p.clone(),probe={pos:spot,radius:b.radius,height:b.height};
  const goal=p.clone(),result={goal,th,speed,duck:false,brake:false,run:null,remaining:fuse};
  const walk=(from,to)=>world.walkableLink(from,to,b.radius,b.height);
  const floor=(q,top)=>world.groundAt(q.x,q.z,b.radius,top);
  const footing=q=>q.y-world.groundAt(q.x,q.z,.001,q.y+.05)<.23 &&
    (!e.guard || (Math.abs(q.y-p.y)<.12 && e.ai.roofOk(q.x,q.z,p.y)));
  function risk(duck) {
    let cost=blastRisk(world,probe,th,duck);
    for(const other of next) cost+=blastRisk(world,probe,other,duck)/(1+other.source.fuse-fuse);
    return cost*100;
  }

  // For a sharp turn, reserve the first part of the fuse for cancelling
  // the current velocity. Check both the original and the shifted line.
  const current=Math.hypot(v.x,v.z),stop=Math.min(current/PATROL_BRAKE,time);
  const anchor=p.clone();
  if(stop>.025) {
    anchor.x+=v.x*stop*.5;
    anchor.z+=v.z*stop*.5;
    anchor.y=floor(anchor,p.y+.55);
    if(!walk(p,anchor)) anchor.copy(p);
    result.brake=true;
  }
  const amount=Math.min(11,dashDistance(Math.max(0,time-stop),speed));
  let best=Infinity;
  function shelter(length,turn) {
    const stand=risk(0);
    const seconds=time-stop-dashTime(length,speed);
    const low=stand && seconds>.07 ? risk(1-Math.exp(-7*seconds)) : stand;
    const duck=low<stand;
    const cost=Math.min(stand,low)+length*.13+Math.abs(turn)*.32+(duck ? .08 : 0);
    if(cost>=best) return;
    const score=cost+dodgeTraffic(e,e.ai.list,spot);
    if(score>=best || (length && (!walk(anchor,spot) || (result.brake && !walk(p,spot))))) return;
    best=score;
    goal.copy(spot);
    result.duck=duck;
  }
  spot.copy(anchor);
  shelter(0,0);
  const angle=Math.atan2(anchor.x-th.x,anchor.z-th.z);
  function tryLane(a,turn) {
    const x=Math.sin(a),z=Math.cos(a);
    for(const ratio of lengths) {
      const length=amount*ratio;
      if(length<.06) break;
      spot.x=anchor.x+x*length;
      spot.z=anchor.z+z*length;
      spot.y=floor(spot,anchor.y+Math.min(3,.5+.45*length));
      if(Math.abs(spot.y-anchor.y)>.55+length*.48 || !footing(spot)) continue;
      shelter(length,turn);
    }
  }
  if(best>.07 && amount>.06) {
    for(const turn of turns) tryLane(angle+turn,turn);
    // The long edges of the catwalks and ramps run along the map axes.
    if(anchor.y>.1 || e.guard) for(let k=0;k<4;k++) {
      const a=k*Math.PI/2;
      tryLane(a,Math.acos(Math.cos(a-angle)));
    }
  }

  // Running through detonation trades immediate cover for distance.
  // Integrate the turn under the same acceleration as Enemy.update.
  // Reserve an extra frame and enough supported floor to stop safely.
  if(best<=1.1 || time<=.05 || time*speed>=14) return result;
  const accel=current<speed?PATROL_ACCEL:PATROL_BRAKE,when=time+.04;
  const bend=p.clone(),end=p.clone(),mid=p.clone();
  for(const turn of turns) {
    const vx=Math.sin(angle+turn)*speed,vz=Math.cos(angle+turn)*speed;
    const dx=vx-v.x,dz=vz-v.z,duration=Math.max(.001,Math.hypot(dx,dz)/accel);
    const t=Math.min(when,duration),fraction=t/duration;
    bend.x=p.x+t*(v.x+.5*dx*fraction);
    bend.z=p.z+t*(v.z+.5*dz*fraction);
    spot.x=bend.x+vx*(when-t);
    spot.z=bend.z+vz*(when-t);
    spot.y=floor(spot,p.y+Math.min(3,.5+when*speed*.45));
    if(Math.abs(spot.y-p.y)>.55+when*speed*.48) continue;
    const score=risk(0)+1.1+Math.abs(turn)*.3+dodgeTraffic(e,e.ai.list,spot);
    if(score>=best) continue;
    const ux=v.x+dx*fraction,uz=v.z+dz*fraction;
    const coast=Math.hypot(ux,uz)/(2*PATROL_BRAKE)+.065;
    end.x=spot.x+ux*coast;
    end.z=spot.z+uz*coast;
    bend.y=floor(bend,p.y+.5+speed*t*.45);
    end.y=floor(end,spot.y+.4+coast*speed*.45);
    if(!footing(end) || !walk(p,spot) || !walk(p,bend) || !walk(bend,end)) continue;
    if(current>.05) {
      mid.x=p.x+.5*t*(v.x+.25*dx*fraction);
      mid.z=p.z+.5*t*(v.z+.25*dz*fraction);
      mid.y=floor(mid,p.y+.55);
      if(!walk(p,end) || !walk(p,mid) || !walk(mid,bend)) continue;
    }
    best=score;
    goal.copy(spot);
    result.duck=result.brake=false;
    result.run={vx,vz};
  }
  return result;
}

export function escapeStep(e,dt) {
  const {pos,vel}=e.body,plan=e.escape;
  if(plan.run) {
    e.moveX=plan.run.vx;
    e.moveZ=plan.run.vz;
  } else {
    if(plan.brake && Math.hypot(vel.x,vel.z)>.001) return;
    plan.brake=false;
    const dx=plan.goal.x-pos.x,dz=plan.goal.z-pos.z,d=Math.hypot(dx,dz);
    if(d>.035) {
      const speed=Math.min(plan.speed,Math.max(.16,Math.sqrt(2*PATROL_BRAKE*d)-PATROL_BRAKE*dt*.7),d/dt);
      e.moveX=dx*speed/d;
      e.moveZ=dz*speed/d;
    }
    e.kneel=plan.duck && d<.32;
  }
  e.faceYaw=e.moveX || e.moveZ ? Math.atan2(-e.moveX,-e.moveZ) : Math.atan2(plan.th.x-pos.x,plan.th.z-pos.z);
}
