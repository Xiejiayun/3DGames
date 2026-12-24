import { BLAST, blastExposure } from './blast-warnings.js';
import { inView } from './perception.js';
import { atBeacon } from './signal-rules.js';

export const RETREAT_SPEED=6.35;
const turns=[0,.58,-.58,1.12,-1.12,1.63,-1.63,2.26,-2.26,Math.PI];

// The player can force defenders out of a circle, but a throw behind them
// only gives them a direction once it lands nearby. Smoke also hides a throw.
function perceive(g,e,h) {
  const p=e.body.pos, eye=p.y+1.48-.42*e.kneelK;
  const d=Math.hypot(h.x-p.x,h.y-eye,h.z-p.z);
  if(d>13) return false;
  if(d<6.5 && (h.landed || h.drum)) return true;
  const y=h.drum ? .92 : h.y;
  return inView(e,h,d,.18,false) && g.world.lineClear(p.x,eye,p.z,h.x,y,h.z,h.col) &&
    !g.grenades.blocks(p.x,eye,p.z,h.x,y,h.z);
}

// Both patrols and beacon squads use the live explosion's torso
// height, exposure samples and damage falloff, including partial kneels.
export function blastRisk(world,body,th,duck) {
  const p=body.pos;
  const d=Math.hypot(p.x-th.x,p.y+1-.26*duck-th.y,p.z-th.z);
  if(d>=th.radius) return 0;
  return (1-d/th.radius)**1.2*blastExposure(world,th.x,th.y,th.z,body,duck,th.source.col);
}

export function dodgeTraffic(actor,team,spot) {
  const p=actor.body.pos;
  let cost=0;
  for(const mate of team) {
    if(mate===actor || !mate.alive) continue;
    const q=mate.body.pos,dest=mate.dodge?.goal || mate.escape?.goal || q;
    if(dest.distanceToSquared(spot)<1.25) cost+=5;
    // Test relative motion so diverging routes are still usable when
    // both defenders begin on a narrow platform.
    const x=p.x-q.x,z=p.z-q.z;
    const dx=spot.x-dest.x-x,dz=spot.z-dest.z-z;
    const u=Math.min(1,-(x*dx+z*dz)/Math.max(.001,dx*dx+dz*dz));
    if(u>0 && Math.abs(p.y-q.y)<1.6 && (x+dx*u)**2+(z+dz*u)**2<.96**2) cost+=9;
  }
  return cost;
}

// Trace short, supported routes instead of sending the whole squad toward
// a distant waypoint. Walking links also check headroom at ramps and decks.
export function retreat(world,actor,team,point,th) {
  const b=actor.body,p=b.pos,spot=p.clone(),probe={pos:spot,radius:b.radius,height:b.height};
  const budget=Math.min(10,Math.max(0,th.source.fuse-.04)*RETREAT_SPEED);
  const base=Math.atan2(p.x-th.x,p.z-th.z);
  let best=Infinity;
  const goal=p.clone();
  let duck=false;
  function consider(travel,turn=0) {
    const stand=blastRisk(world,probe,th,0);
    const canDuck=stand>0 && th.source.fuse-travel/RETREAT_SPEED>.26;
    const low=canDuck ? blastRisk(world,probe,th,1) : stand;
    const crouch=low<stand;
    let cost=Math.min(low,stand)*100+travel*.25+Math.abs(turn)*.85+(crouch ? .25 : 0);
    if(!atBeacon(spot,point)) cost+=1.35;
    cost+=dodgeTraffic(actor,team,spot);
    if(cost>=best) return;
    best=cost;
    goal.copy(spot);
    duck=crouch;
  }
  consider(0);
  if(best>.3 && budget>.15) {
    for(const turn of turns) {
      const a=base+turn*(actor.slot===2?-1:1),dx=Math.sin(a),dz=Math.cos(a);
      for(const step of [1,.64,.33]) {
        const length=budget*step;
        spot.x=p.x+length*dx;
        spot.z=p.z+length*dz;
        spot.y=world.groundAt(spot.x,spot.z,b.radius,p.y+Math.min(length*.6,1.65));
        if(Math.abs(spot.y-p.y)>Math.min(length*.6,1.65) ||
            !world.walkableLink(p,spot,b.radius,b.height)) continue;
        consider(length,turn);
      }
    }
  }
  return {goal,duck};
}

function live(h) {
  return h.fuse>0 && !h.done && !h.dead;
}

// Reuse a single prediction per visible projectile for the entire squad.
// Do not pull a defender out of solid cover just because a fuse is audible.
export class HazardWatch {
  constructor() {
    this.next=0;
    this.sources=[];
  }

  update(g,team,point) {
    for(const e of team) {
      if(!e.dodge || (e.alive && live(e.dodge.source))) continue;
      e.dodge=null;
      e.repathT=0;
    }
    if(g.time<this.next) return;
    this.next=g.time+.09;
    const sources=this.sources;
    sources.length=0;
    for(const h of g.grenades.list) {
      if(h.type!=='frag' || !live(h)) continue;
      if(!team.some(e=>e.alive && (e.dodge?.source===h || perceive(g,e,h)))) continue;
      if(!g.grenades.predict(h)) {
        // A collapsing support can change an earlier safe landing to
        // a water entry. Release only defenders reacting to this frag.
        for(const actor of team) if(actor.dodge?.source===h) {
          actor.dodge=null;
          actor.repathT=0;
        }
        continue;
      }
      sources.push({source:h,x:h.px,y:h.py,z:h.pz,radius:BLAST.frag.actorRadius});
    }
    for(const h of g.map.drums) if(live(h)) {
      sources.push({source:h,x:h.x,y:BLAST.drum.height,z:h.z,radius:BLAST.drum.actorRadius});
    }
    if(!sources.length) return;
    sources.sort((a,b)=>a.source.fuse-b.source.fuse);
    for(const e of team) {
      if(!e.alive) continue;
      for(const th of sources) {
        const h=th.source;
        if(e.dodge?.source!==h) {
          if(e.shield>=h.fuse || !perceive(g,e,h) || !blastRisk(g.world,e.body,th,0)) continue;
          e.dodge={source:h,at:g.time+e.rating.reaction*(.9+.1*e.slot)};
        }
        const action=e.dodge;
        if(g.time<action.at || !e.body.onGround) break;
        if(!action.goal || Math.hypot(th.x-action.x,th.z-action.z)>1.25 || e.stuckT>.24) {
          Object.assign(action,retreat(g.world,e,team,point,th),{x:th.x,z:th.z});
          e.path.length=0;
          e.repathT=0;
          e.stuckT=0;
          e.burst=0;
        }
        break;
      }
    }
  }
}
