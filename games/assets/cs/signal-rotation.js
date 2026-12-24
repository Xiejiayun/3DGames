import { lengthFrom, route } from './rescue.js';
import { atBeacon } from './signal-rules.js';
import { PLAYER_ACCEL } from './handling.js';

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

// Sample at chest height. The active beacon is public. The calculation
// does not use the positions, facing or targets of the opposing squad.
function sightDistance(world,eye,a,b,hit,spacing=3) {
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
  const d=Math.sqrt(dx*dx+dy*dy+dz*dz),steps=Math.ceil(d/spacing);
  let open=0;
  for(let i=0;i<steps;i++) {
    const t=(i+.5)/steps;
    const x=a.x+dx*t,y=a.y+dy*t,z=a.z+dz*t;
    if((x-eye.x)**2+(y-eye.y)**2+(z-eye.z)**2>46**2) continue;
    if(world.lineClear(eye.x,eye.y+1.45,eye.z,x,y+1.24,z,null,hit)) open++;
  }
  return open ? d*open/steps : 0;
}

// Estimate exposed metres using just the public beacon and solid terrain.
// Both directions on a fixed graph edge share a result. Recheck moving
// endpoints and forget cached sight lines if a fuel drum collapses.
const sightLines=new WeakMap();

function visibleLength(map,point) {
  const {world,nav}=map, n=nav.nodes.length;
  let drums=0;
  if(map.drums) for(const d of map.drums) if(d.done) drums|=1<<d.i;
  let cache=sightLines.get(point);
  if(!cache || cache.world!==world || cache.drums!==drums || cache.cols!==world.cols.length) {
    cache={world,drums,cols:world.cols.length,edges:new Map()};
    sightLines.set(point,cache);
  }
  const {edges}=cache,hit={};
  return (a,b)=>{
    const fixed=nav.nodes[a.id]===a && nav.nodes[b.id]===b;
    const key=fixed ? Math.min(a.id,b.id)*n+Math.max(a.id,b.id) : -1;
    if(fixed && edges.has(key)) return edges.get(key);
    const value=sightDistance(world,point,a,b,hit);
    if(fixed) edges.set(key,value);
    return value;
  };
}

function costAlong(from,path,cost) {
  let sum=0;
  for(const to of path) { sum+=cost(from,to);from=to; }
  return sum;
}

// A single pillar can hide a long stretch from the centre, but not
// from defenders near the rim. Verify just the two finalist paths.
function moreSheltered(world,point,pos,fast,covered,body) {
  const hit={};
  let saved=0;
  for(const x of [-1.7,1.7]) for(const z of [-1.3,1.3]) {
    const eye=point.clone();
    eye.x+=x;eye.z+=z;
    eye.y=world.groundAt(eye.x,eye.z,body.radius,point.y+.55);
    if(!atBeacon(eye,point) || !world.walkableLink(point,eye,body.radius,body.height)) continue;
    const check=(a,b)=>sightDistance(world,eye,a,b,hit,1.5);
    saved+=costAlong(pos,fast,check)-costAlong(pos,covered,check);
  }
  return saved>=0;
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
  const budget=Math.max(lengthFrom(pos,short)+2,(m.round.left-wait-1)*7.5);
  const flank=costAlong(pos,short,risk)<8 ? short : route(map,pos,goal,radius,risk);
  const fast=flank.length && lengthFrom(pos,flank)<=budget ? flank : short;

  // An elevated ring can overlook a long approach well outside the
  // fighting radius. Trade a longer walk for cover only if the runner
  // can still arrive on time and won't cut back through the firefight.
  const visible=visibleLength(map,m.point);
  const exposed=costAlong(pos,fast,visible);
  if(exposed<8) return fast;
  const covered=route(map,pos,goal,radius,(a,b)=>risk(a,b)+4*visible(a,b));
  const base=lengthFrom(pos,fast),limit=Math.min(budget,base+5*SCOUT_PACE,base*1.65);
  if(!covered.length || lengthFrom(pos,covered)>limit ||
     costAlong(pos,covered,risk)>costAlong(pos,fast,risk)+.1 ||
     costAlong(pos,covered,visible)>=exposed-3) return fast;
  const target=m.next??goal;
  if(runTime(pos,covered,target)>Math.max(m.round.left-wait,runTime(pos,fast,target))) return fast;
  return moreSheltered(map.world,m.point,pos,fast,covered,e.body) ? covered : fast;
}

// A runner moves at a horizontal speed, including on ramps. Stop at
// the edge of the playable ring, before the final positioning steps.
export function runTime(from,path,point,pace=SCOUT_PACE,velocity=null) {
  if(atBeacon(from,point)) return 0;
  let metres=0,delay=0,vx=velocity?.x,vz=velocity?.z;
  for(const to of path) {
    const dx=to.x-from.x,dz=to.z-from.z,step=Math.hypot(dx,dz);
    if(velocity && step>.01) {
      // Player movement accelerates through a turn. Project the mean
      // speed onto the next leg, allowing for cutting the last 40 cm
      // of a corner. The scout can change velocity in a single step.
      const x=pace*dx/step,z=pace*dz/step;
      const loss=Math.max(0,1-(vx*x+vz*z)/(pace*pace));
      const ramp=Math.hypot(x-vx,z-vz)/PLAYER_ACCEL;
      delay+=loss*Math.max(0,ramp*.5-(metres ? .4/pace : 0));
      vx=x;vz=z;
    }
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
      return (metres+step*hi)/pace+delay;
    }
    metres+=step;from=to;
  }
  return Infinity;
}
const LOW_COVER=.7;
export function playerRoute(map,from,to,body,cost=null) {
  return route(map,from,to,body.radius,cost,Infinity,LOW_COVER);
}

// Only offer a second route if it saves a significant stretch of
// exposed ground. Leave the time trade-off to the player.
export function coveredRoute(map,point,from,to,body,direct) {
  const length=lengthFrom(from,direct);
  if(length<15 || atBeacon(from,to)) return null;
  const visible=visibleLength(map,point),risk=(a,b)=>crossingCost(a,b,point);
  const open=costAlong(from,direct,visible),near=costAlong(from,direct,risk);
  if(open<4) return null;
  const limit=Math.min(length+40,length*1.65);
  const hit={};
  const check=(a,b)=>sightDistance(map.world,point,a,b,hit,1);
  let best=null,score=0;
  for(const cost of [(a,b)=>risk(a,b)*.75+4*visible(a,b),risk]) {
    const path=playerRoute(map,from,to,body,cost);
    const d=lengthFrom(from,path);
    if(!path.length || d>limit || costAlong(from,path,risk)>near+.1 ||
       costAlong(from,path,visible)>open-3) continue;
    const saved=costAlong(from,direct,check)-costAlong(from,path,check);
    const value=4*saved-(d-length);
    if(saved<4 || value<=score || !moreSheltered(map.world,point,from,direct,path,body)) continue;
    best=path;score=value;
  }
  return best;
}

// Keep the chosen turns through changes in ownership or time left.
// If the player leaves the corridor, choose again from their new floor.
export function routeTurn(world,body,from,to) {
  const {pos,radius}=body;
  const x=to.x-from.x,z=to.z-from.z;
  const d=Math.hypot(x,z);
  const f=Math.max(0,Math.min(1,((pos.x-from.x)*x+(pos.z-from.z)*z)/Math.max(.001,d*d)));
  if((pos.x-from.x-f*x)**2+(pos.z-from.z-f*z)**2>2.5**2) return null;
  if(world.walkableLink(pos,to,radius,1.8,LOW_COVER)) return to;
  // Sprint momentum can carry the player a step past a corner. Rejoin
  // the next corridor ahead instead of doubling back to its junction.
  if(d<.2) return null;
  const bend=pos.clone();
  for(const reach of [3,1.5,.75,.3,.12,0]) {
    const t=f+reach/d;
    if(t>=1) continue;
    bend.set(from.x+x*t,from.y+(to.y-from.y)*t,from.z+z*t);
    bend.y=world.groundAt(bend.x,bend.z,radius,bend.y+.55);
    if(bend.distanceTo(pos)<.1 || Math.abs(bend.y-pos.y)>2.5) continue;
    if(world.walkableLink(pos,bend,radius,1.8,LOW_COVER) && world.walkableLink(bend,to,radius,1.8)) return bend;
  }
  return null;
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
  // The sides and corners of the ring can see past a central pillar.
  const eyes=[old],hit={};
  for(const [side,ahead] of [[-1.9,0],[1.9,0],[-2.5,0],[2.5,0],[-1.7,-1.7],[1.7,-1.7],
    [-1.7,1.7],[1.7,1.7],[0,2.4],[0,-2.4]]) {
    const eye=offset(old,side,ahead);
    eye.y=world.groundAt(eye.x,eye.z,radius,old.y+.55);
    if(atBeacon(eye,old) && world.walkableLink(old,eye,radius,height)) eyes.push(eye);
  }
  const exposure=(spot,limit=Infinity)=>{
    let cost=0;
    for(const eye of eyes) {
      const clear=(side,h)=>world.lineClear(eye.x,eye.y+1.45,eye.z,
        spot.x+fz*side,spot.y+h,spot.z-fx*side,null,hit);
      // A raised walkway can hide a standing actor but expose a
      // crouching one below the deck. Use the squad's three aim bands.
      const open=side=>clear(side,.9)||clear(side,1.08)||clear(side,.65);
      if(open(0)) cost+=8;
      if(open(.18)) cost+=2;
      if(open(-.18)) cost+=2;
      if(clear(0,1.42)) cost+=2;
      if(cost>=limit) break;
    }
    return cost;
  };
  let best=goal,score=exposure(goal);
  if(!score) return goal;
  for(const ahead of [1.7,2.3,2.6,-1.7,-2.5,0]) for(const side of [0,-.18,.18,-.45,.45,-1.15,1.15,-1.8,1.8,-2.5,2.5]) {
    // Leave room for the runner's last step inside the scoring ring.
    if(side*side+ahead*ahead>2.68**2) continue;
    const p=offset(next,side,ahead);
    p.y=world.groundAt(p.x,p.z,radius,next.y+.5);
    if(Math.abs(p.y-next.y)>.4 || !world.walkableLink(next,p,radius,height)) continue;
    // Prefer a nearby post when cover is equal, limiting travel at activation.
    const value=exposure(p,score)+.12*p.distanceTo(goal);
    if(value<score) {score=value;best=p;}
  }
  return best;
}
