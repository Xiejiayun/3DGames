import { route, routeFloor } from './rescue.js';

// A remembered sound can be in the air or just inside a wall. Investigate
// from a nearby junction with a view of it when the exact spot is unreachable.
// Never use the player's current position to correct a remembered one.
export function patrolPath(map,from,goal,radius) {
  const w=map.world, y=routeFloor(w,goal,radius);
  if(y!==null && w.bodyFree(goal.x,y,goal.z,radius,1.8)) {
    const path=route(map,from,{x:goal.x,y,z:goal.z},radius);
    if(path.length) return path;
  }
  let best=null,cost=Infinity;
  for(const p of map.nav.nodes) {
    const d=Math.hypot(p.x-goal.x,p.z-goal.z,2*(p.y-goal.y));
    if(d>20 || d>=cost) continue;
    const visible=w.lineClear(p.x,p.y+1.45,p.z,goal.x,goal.y+1,goal.z);
    const score=d+(visible?0:6);
    if(score<cost) {best=p;cost=score;}
  }
  return best ? route(map,from,best,radius) : [];
}

// Investigate a mark from the side that heard it. A wall or a high
// shelf may have no support at the contact itself. Leave room to stop,
// and try the sides of the approach before settling for a distant view.
const approaches=[[1.25,0],[1.5,1],[1.5,-1],[2.5,0],[1.5,2],[1.5,-2],[4,0],[6,0]];
export function impactPath(map,from,goal,radius) {
  const dx=from.x-goal.x,dz=from.z-goal.z,d=Math.hypot(dx,dz),w=map.world;
  for(const [back,side] of approaches) {
    if(back>=d-.35 || Math.hypot(back,side)>d-.25) continue;
    const x=goal.x+(dx*back-dz*side)/d,z=goal.z+(dz*back+dx*side)/d;
    const y=w.groundAt(x,z,radius,goal.y+Math.max(0,from.y-goal.y)*back/d+.55);
    if(y<Math.min(from.y,goal.y)-.55 || !w.bodyFree(x,y,z,radius,1.8)) continue;
    if(!w.lineClear(x,y+1.55,z,goal.x,goal.y,goal.z)) continue;
    const path=route(map,from,{x,y,z},radius,null,Math.min(18,d*1.8));
    if(path.length) return path;
  }
  return [];
}

// A direct line can just graze the far side of a post. Momentum still
// carries the walker along the old leg as the turn begins. Allow room
// for braking on that leg and keep the planned entrances to ramps.
function canCut(world,b,corner,next) {
  const p=b.pos, v=b.vel;
  if(!b.onGround || Math.abs(p.y-corner.y)>.1 || Math.abs(p.y-next.y)>.1) return false;
  const r=b.radius+.06;
  if(!world.walkableLink(p,next,r,b.height)) return false;
  const speed=Math.hypot(v.x,v.z);
  if(speed<.25) return true;
  // Use the slower of the two ground acceleration limits (15 m/s²).
  const brake=speed/(2*15);
  const stop={x:p.x+v.x*brake,y:p.y,z:p.z+v.z*brake};
  return world.walkableLink(stop,next,r,b.height);
}

export function setPatrolPath(e,x,y,z,path) {
  e.path=path;
  e.pathI=0;
  e.pathTx=x;e.pathTy=y;e.pathTz=z;
  e.repathT=1.6+e.game.random.bot();
  e.pullT=0;
}

// Keep a supported route while the destination is stationary. Reconnecting
// to the graph partway up a ramp can put its foot behind the walker.
export function patrolStep(e,x,y,z,dt,stop=.4) {
  const b=e.body, p=b.pos, map=e.game.map;
  const shift=Math.hypot(x-e.pathTx,z-e.pathTz),level=Math.abs(y-e.pathTy);
  const moved=shift>.4 || level>.45;
  e.repathT-=dt;
  const end=e.path && e.pathI>=e.path.length;
  const displaced=end && e.path.length && b.onGround && e.repathT<=0 &&
    p.distanceTo(e.path.at(-1))>stop+.35;
  if(!e.path || level>.85 || shift>2.5 || displaced ||
     (moved && (e.repathT<=0 || end))) {
    const plan=e.state==='investigate' && e.impactNoise ? impactPath : patrolPath;
    setPatrolPath(e,x,y,z,plan(map,p,{x,y,z},b.radius));
  }
  let point=e.path[e.pathI];
  if(!point) return null;
  e.pullT-=dt;
  const near=Math.hypot(point.x-p.x,point.y-p.y,point.z-p.z);
  const next=e.path[e.pathI+1];
  if(!next) {
    if(near<stop) { e.pathI++;return null; }
  } else if(near<.18 || e.pullT<=0) {
    e.pullT=.2;
    if(near<.18 || canCut(map.world,b,point,next)) {
      e.pathI++;
      point=next;
    }
  }
  return point;
}

// A second search starts with thirteen seconds left. Prefer the floor
// where the contact was lost and leave time to look around on arrival.
export function patrolSweep(e,speed) {
  const {map}=e.game,b=e.body,last=e.last,choices=[];
  const budget=11*speed;
  for(const n of map.nav.nodes) {
    const d=Math.hypot(n.x-last.x,n.y-last.y,n.z-last.z);
    if(d<8 || d>20) continue;
    const distance=Math.hypot(n.x-b.pos.x,n.y-b.pos.y,n.z-b.pos.z);
    if(distance<6 || distance>budget) continue;
    choices.push({n,score:Math.abs(d-13)+Math.abs(n.y-last.y)*2+e.game.random.bot()*6});
  }
  choices.sort((a,b)=>a.score-b.score);
  for(let i=0;i<Math.min(4,choices.length);i++) {
    const {n}=choices[i], path=route(map,b.pos,n,b.radius,null,budget);
    if(!path.length) continue;
    e.last.copy(n);
    setPatrolPath(e,n.x,n.y,n.z,path);
    return true;
  }
  return false;
}
