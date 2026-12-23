import { lengthFrom, route } from './rescue.js';
import { atBeacon } from './signal-rules.js';

export const SCOUT_PACE=8;

// Charge for the length of an edge inside the current firefight, even
// when both junctions lie outside. The centre is public to both teams.
export function crossingCost(a,b,centre) {
  const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z;
  const u=centre.x-a.x,v=centre.y-a.y,w=centre.z-a.z;
  const d=Math.sqrt(x*x+y*y+z*z);
  if(d<.001) return 0;
  const along=(u*x+v*y+w*z)/d;
  const span=22*22-(u*u+v*v+w*w-along*along);
  if(span<=0) return 0;
  const half=Math.sqrt(span);
  return Math.max(0,Math.min(d,along+half)-Math.max(0,along-half))*2.5;
}

export function scoutRoute(m,e,wait=0) {
  const {pos,radius,height}=e.body, map=m.game.map;
  // Losing and retaking a ring in quick succession must not reverse
  // a scout at a fork. Reconsider only a blocked or abandoned path.
  if(e.path.length && map.world.walkableLink(pos,e.path[0],radius,height)) return e.path;
  const goal=e.goal.clone();
  const short=route(map,pos,goal,radius);
  if(!short.length || m.round.owner==='home' ||
     pos.distanceToSquared(m.point)<12**2 || pos.distanceToSquared(goal)<15**2) return short;
  const risk=(a,b)=>crossingCost(a,b,m.point);
  let from=pos, exposure=0;
  for(const step of short) { exposure+=risk(from,step); from=step; }
  if(exposure<8) return short;
  const flank=route(map,pos,goal,radius,risk);
  // Don't trade an on-time arrival for a long walk around the perimeter.
  const budget=Math.max(lengthFrom(pos,short)+2,(m.round.left-wait-1)*7.5);
  return flank.length && lengthFrom(pos,flank)<=budget ? flank : short;
}

// A runner moves at a horizontal speed, including on ramps. Stop at
// the edge of the playable ring, before the final positioning steps.
export function runTime(from,path,point) {
  if(atBeacon(from,point)) return 0;
  let metres=0;
  for(const to of path) {
    const step=Math.hypot(to.x-from.x,to.z-from.z);
    if(atBeacon(to,point)) {
      let lo=0,hi=1;
      const p={};
      for(let i=0;i<9;i++) {
        const k=(lo+hi)*.5;
        p.x=from.x+(to.x-from.x)*k;
        p.y=from.y+(to.y-from.y)*k;
        p.z=from.z+(to.z-from.z)*k;
        if(atBeacon(p,point)) hi=k;
        else lo=k;
      }
      return (metres+step*hi)/SCOUT_PACE;
    }
    metres+=step;from=to;
  }
  return Infinity;
}

// From public terrain alone, find a supported waiting spot with cover
// from the active ring. Check the shoulders too, as the runner can stop
// a fraction of a step to either side of the goal.
export function stagingSpot(match,actor,goal) {
  const {point:old,next,game:{world}}=match;
  const dx=old.x-next.x,dz=old.z-next.z,d=Math.hypot(dx,dz);
  if(d<1 || d>51) return goal;
  const fx=dx/d,fz=dz/d;
  const {radius,height}=actor.body;
  const offset=(base,side,ahead)=>{
    const p=base.clone();
    p.x+=fx*ahead+fz*side;
    p.z+=fz*ahead-fx*side;
    return p;
  };
  const eyes=[old];
  for(const side of [-1.9,-.95,.95,1.9]) {
    const eye=offset(old,side,0);
    if(world.walkableLink(old,eye,radius,height)) eyes.push(eye);
  }
  const exposure=spot=>{
    let cost=0;
    for(const eye of eyes) {
      const clear=side=>world.lineClear(eye.x,eye.y+1.45,eye.z,
        spot.x+fz*side,spot.y+1.42,spot.z-fx*side);
      if(clear(0)) cost+=4;
      if(clear(.24)) cost++;
      if(clear(-.24)) cost++;
    }
    return cost;
  };
  let best=goal,score=exposure(goal);
  if(!score) return goal;
  for(const ahead of [1.7,-1.7,0]) for(const side of [0,-.45,.45,-1.15,1.15,-1.8,1.8]) {
    const p=offset(next,side,ahead);
    p.y=world.groundAt(p.x,p.z,radius,next.y+.5);
    if(Math.abs(p.y-next.y)>.4 || !world.walkableLink(next,p,radius,height)) continue;
    // For equal cover, prefer the usual post to avoid another cross on activation.
    const value=exposure(p)+.12*p.distanceTo(goal);
    if(value<score) {score=value;best=p;}
  }
  return best;
}
