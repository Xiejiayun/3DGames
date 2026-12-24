import { lengthFrom, route } from './rescue.js';

// Use the walking surface on each side of a prop. Posts on an elevated
// concourse and rails on a ramp may have a second floor beneath them.
export function patrolCoverPoints(world,bounds,nodes) {
  const points=[],seen=new Set();
  function add(x,z,base) {
    if(x<bounds.minX+1 || x>bounds.maxX-1 || z<bounds.minZ+1 || z>bounds.maxZ-1.6) return;
    const y=world.groundAt(x,z,.34,base+.55);
    if(Math.abs(base-y)>.55 || y-world.groundAt(x,z,0,y+.01)>.24 ||
       !world.bodyFree(x,y,z,.34,1.8)) return;
    const key=Math.round(x*100)+','+Math.round(y*100)+','+Math.round(z*100);
    if(!seen.has(key)) {points.push({x,y,z});seen.add(key);}
  }
  const off=.85,short=[.5],long=[.2,.5,.8];
  for(const c of world.cols) {
    if(c.ground || c.kind!==0 || (!c.cover && (c.minY<.45 || c.maxY-c.minY<.9))) continue;
    const dx=c.maxX-c.minX,dz=c.maxZ-c.minZ;
    for(const f of dx>6?long:short) {
      const x=c.minX+dx*f;
      add(x,c.minZ-off,c.minY);add(x,c.maxZ+off,c.minY);
    }
    for(const f of dz>6?long:short) {
      const z=c.minZ+dz*f;
      add(c.minX-off,z,c.minY);add(c.maxX+off,z,c.minY);
    }
  }
  for(const p of nodes) if(p.y>.45) add(p.x,p.z,p.y);
  return points;
}

function reserved(e,c) {
  for(const mate of e.ai.list) {
    if(mate===e || !mate.alive) continue;
    const target=mate.state==='cover' || mate.state==='retreat' ? mate.coverPt : null;
    const p=mate.body.pos;
    if(Math.abs(p.y-c.y)<1.2 && Math.hypot(p.x-c.x,p.z-c.z)<.9) return true;
    if(target && Math.abs((target.y??0)-c.y)<1.2 && Math.hypot(target.x-c.x,target.z-c.z)<1.1) return true;
  }
  return false;
}

export const COVER_STOP=.125;
export const coverSeconds=far=>far?7:5.5;

// Keep the patrol's last observation when it loses sight. Score a
// complete walk, including the way around walls or down a ramp.
export function findPatrolCover(e,far,speed) {
  const g=e.game,world=g.world,b=e.body,p=b.pos;
  const target=e.sees?g.player.body.pos:e.last;
  const eye=e.sees?g.player.eye.y:target.y+1.5;
  const now=Math.hypot(target.x-p.x,target.z-p.z);
  const limit=far?24:17,budget=(coverSeconds(far)-.7)*speed;
  const choices=[],hit={};
  for(const point of e.ai.coverPoints) {
    const x=point.x-p.x,z=point.z-p.z;
    if(Math.abs(x)>limit || Math.abs(z)>limit) continue;
    const d=Math.hypot(x,z,(point.y??0)-p.y);
    if(d>limit || d<1) continue;
    const dx=point.x-target.x,dz=point.z-target.z,dist=Math.hypot(dx,dz);
    if(dist<(far?11:7) || (far && dist<now-1)) continue;
    const c=point.y===undefined?{...point,y:0}:point;
    const score=d+(far?Math.max(0,22-dist)*.4:Math.abs(dist-e.prefRange)*.25)+e.game.random.bot()*2;
    choices.push({c,d,score,dx:dx/dist,dz:dz/dist});
  }
  choices.sort((a,b)=>a.score-b.score);
  const detours=[];
  let best=null,cost=Infinity;
  for(const choice of choices) {
    const {score,dx,dz}=choice;
    if(score>=cost+.4) break;
    let {c,d}=choice;
    // A thin gap can fall between adjacent rails even when both
    // shoulders are hidden. A single convex blocker across the four
    // corners also covers the torso between the sampled rays.
    function blocker(side,step=0) {
      const x=c.x+side*dz+step*dx,z=c.z-side*dx+step*dz;
      if(world.lineClear(x,c.y+1.5,z,target.x,eye,target.z,null,hit)) return null;
      const col=hit.col;
      if(world.lineClear(x,c.y+1.05,z,target.x,eye,target.z,null,hit)) return null;
      return hit.col===col?col:null;
    }
    const centre=blocker(0);
    if(!centre) continue;
    const right=blocker(.22)===centre,left=blocker(-.22)===centre;
    if(!right && !left) continue;
    if(!right || !left) {
      const step=right ? .35 : -.35;
      const x=c.x+step*dz,z=c.z-step*dx;
      const y=world.groundAt(x,z,b.radius,c.y+.2);
      if(Math.abs(y-c.y)>.2 || !world.bodyFree(x,y,z,b.radius,1.8)) continue;
      c={x,y,z};
      if(blocker(.22)!==centre || blocker(-.22)!==centre) continue;
      d=Math.hypot(x-p.x,y-p.y,z-p.z);
    }
    if(reserved(e,c) || d>budget) continue;
    // At a steep angle, allow for the last few centimetres of braking.
    if(Math.abs(c.y-target.y)>.4 && (blocker(.22,.12)!==centre || blocker(-.22,.12)!==centre ||
        blocker(.22,-.12)!==centre || blocker(-.22,-.12)!==centre)) continue;
    const price=score+d-choice.d;
    if(price>=cost) continue;
    if(!world.walkableLink(p,c,b.radius,1.8)) {
      if(detours.length<2) detours.push({c,d,price});
      continue;
    }
    cost=price;
    best={point:c,path:[c]};
  }
  // Try the two nearest indirect options only if they can improve
  // on a straight run. Include the extra distance in the time budget.
  for(const {c,d,price} of detours) {
    if(price+2>=cost) continue;
    const limit=Math.min(budget,d*1.8+5,d+cost-price);
    const path=route(g.map,p,c,b.radius,null,limit);
    if(!path.length) continue;
    const length=lengthFrom(p,path);
    if(price+length-d>=cost) continue;
    cost=price+length-d;
    best={point:c,path};
  }
  return best;
}
