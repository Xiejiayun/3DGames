import * as T from 'three';
import { route, lengthFrom } from './rescue.js';
import { advanceLife, atBeacon, reinforcementLeg, SIGNAL_ROUTES, SIGNAL } from './signal-rules.js';
import { inView, clearView, teammateBlocks } from './perception.js';
import { Acoustics } from './acoustics.js';
import { recoverActor } from './vitals.js';
import { spaceTeam } from './spacing.js';
import { HazardWatch, RETREAT_SPEED } from './blast-escape.js';
import { SmokeSupport } from './signal-cover.js';
import { tracerContact } from './replay-tracer.js';
import { reactToPass } from './hit-pose.js';
import { SCOUT_PACE, runTime, scoutRoute, stagingSpot } from './signal-rotation.js';

const JOG=5.75, AIM_PACE=3.65, BURST_GAP=.12;
const DASH_RANGE=21, DASH_RAMP=3;
const angle = (x,z) => Math.atan2(-x,-z);
const delta = (a,b) => Math.atan2(Math.sin(a-b),Math.cos(a-b));
const clamp = T.MathUtils.clamp;
const jitter = random => random()+random()+random()-1.5;
const turnTowards = (a,b,step) => a+clamp(delta(b,a),-step,step);
// Keep the normal centre unchanged. When it is obscured, move the aim
// onto a visible part of the torso, respecting a crouched player's height.
const bands=[0,.18,-.25];
const targetHeight=(actor,shift=0)=>actor.crouching ? .86+Math.min(.12,shift) : 1.24-(actor.kneelK||0)*.34+shift;
// Lateral distance and distance behind the leader in metres.
const offsets=[[1.72,1.1],[1.65,.15],[1.19,1.38],[.85,1.56],[1.6,-.67],[.95,-1.4],[0,1.8]];
// A diagonal step can keep both guns clear at the edge of the ring.
const sidesteps=[[1.12,0],[.83,0],[.83,.35],[.83,-.35],[1.23,.35],[1.23,-.35],[.7,0],[1.58,-.65]];
const skill = {
  easy:   {reaction:.49, spread:.035, damage:16},
  normal: {reaction:.38, spread:.030, damage:18},
  hard:   {reaction:.32, spread:.027, damage:19.5},
};

export function signalSpawn(map, faction, leg=0, slot=0) {
  const [target,west,east]=SIGNAL_ROUTES[map.key][leg];
  const [x,z]=faction==='ct' ? west : east;
  const offset=[0,1.45,-1.45][slot];
  return {x,y:0,z:z+offset,yaw:angle(target[0]-x,target[1]-z-offset)};
}

// Check both legs of a detour. Merely keeping the waypoint clear still
// lets a short diagonal cut across the player's position.
function clearsPlayer(a,b,h) {
  const x=b.x-a.x, z=b.z-a.z;
  const u=clamp(((h.x-a.x)*x+(h.z-a.z)*z)/Math.max(.001,x*x+z*z),0,1);
  return (h.x-a.x-u*x)**2+(h.z-a.z-u*z)**2>=.88**2;
}

function clearShot(g,from,to,a=from.body.pos,shift=0) {
  const b=to.body.pos;
  const eye=a.y+1.45-from.kneelK*.34, y=b.y+targetHeight(to,shift);
  return clearView(g,a.x,eye,a.z,b.x,y,b.z);
}

// Each bot has an independent destination on the rim so a pair of allies
// do not run in lockstep or occupy the same firing position.
function stationOffset(match,e,point) {
  const g=match.game, side=e.faction==='ct'?-1:1;
  for (const scale of [1,.65,.35]) {
    const p=point.clone();
    p.x+=side*scale*(e.slot===0 ? .6 : 1.7);
    p.z+=scale*[0,1.28,-1.28][e.slot];
    if (g.world.walkableLink(point,p,.36,1.8)) return p;
  }
  return point.clone();
}

const sprintAligned=(e,dx,dz)=> -Math.sin(e.yaw)*dx-Math.cos(e.yaw)*dz>=.7*Math.hypot(dx,dz);

// The wings close the last stretch between bursts. Measure the walk
// to the assigned spot, so a ramp on another floor does not trigger a rush.
function approachPace(e,match,cruise,dx,dz,gap) {
  const p=e.body.pos;
  if(!e.slot || !e.body.onGround || (match.scout!==e && match.round.owner===e.team) ||
     gap<=.025 || p.distanceToSquared(e.goal)>=DASH_RANGE**2) return cruise;
  const facing=(-Math.sin(e.yaw)*dx-Math.cos(e.yaw)*dz)/gap;
  if(facing<=.35) return cruise;
  const remaining=lengthFrom(p,e.path);
  if(remaining>=DASH_RANGE) return cruise;
  // Leave a full interval between rounds at shooting pace. This also
  // prevents a new acceleration on every shot in a three-round burst.
  const ready=e.sees ? Math.max(e.react,e.shotT,e.reloadT) : 1;
  const dash=T.MathUtils.lerp(JOG,SCOUT_PACE,T.MathUtils.smoothstep(ready,BURST_GAP,BURST_GAP+.15));
  const push=T.MathUtils.smoothstep(facing,.35,.7)*T.MathUtils.smoothstep(DASH_RANGE-remaining,0,DASH_RAMP);
  return T.MathUtils.lerp(cruise,dash,push);
}

export class Squad {
  constructor(match) {
    this.match=match;
    this.game=match.game;
    this.ray=new T.Ray();
    this.impact=new T.Vector3();
    this.sight=new T.Vector3();
    this.hearing=new Acoustics();
    this.actors=[];
    this.smoke=new SmokeSupport(match);
  }

  deploy(create) {
    const g=this.game, m=this.match;
    this.actors=[];
    for (const team of ['home','away']) {
      const ally=team==='home', faction=ally ? g.faction : g.enemies.faction;
      for (let slot=ally?1:0;slot<3;slot++) {
        const spawn=signalSpawn(g.map,faction,0,slot);
        const actor=create(slot,spawn,faction);
        actor.team=team;
        actor.slot=slot;
        actor.faction=faction;
        actor.rating=skill[ally?'normal':g.difficulty];
        this.actors.push(actor);
        (ally ? m.allies : g.enemies.list).push(actor);
      }
    }
    this.home=[g.player,...m.allies];
    this.away=g.enemies.list;
    this.hazards=new HazardWatch();
    this.changePoint();
    for (const e of this.actors) this.respawn(e);
  }

  changePoint() {
    this.heading=this.firstSide=null;
    this.smoke.reset();
    this.match.scout=null;
    this.match.reported=false;
    for (const e of this.actors) {
      this.assign(e,this.match.point);
      e.smokes=e.slot===2 ? 1 : 0;
    }
  }

  // A detour affects only the chosen teammate. Keep the original spawn,
  // ammunition, cover cooldown and any dodge already in progress.
  assign(e,point) {
    e.goal=stationOffset(this.match,e,point);
    if(point===this.match.next) e.goal=stagingSpot(this.match,e,e.goal);
    e.repathT=0;
    e.path=[];
    e.pass=e.wing=null;
    e.yielding=false;e.crossT=0;
    e.stuckT=0;
  }

  sendAhead(actor) {
    const m=this.match;
    if(m.scout) this.assign(m.scout,m.point);
    m.scout=actor;
    m.reported=false;
    if(actor) this.assign(actor,m.next);
  }

  // Map previews cannot consume a waypoint, turn the runner or leave
  // a plan behind after a different teammate is selected.
  estimate(actor) {
    const m=this.match;
    if(!m.next || (actor.alive && !actor.body.onGround)) return Infinity;
    const wait=actor.alive ? 0 : actor.respawn;
    const shield=actor.alive ? actor.shield : SIGNAL.grace;
    const leg=actor.alive ? m.round.leg : reinforcementLeg(m.round,wait);
    const body=actor.alive ? actor.body : {...actor.body,pos:new T.Vector3().copy(
      signalSpawn(this.game.map,actor.faction,leg,actor.slot))};
    const assigned=actor===m.scout;
    const station=assigned && leg===m.round.leg ? actor.goal : stationOffset(m,actor,m.next);
    // At activation the scout order ends. A later reinforcement runs
    // from the new spawn straight to its post, without a staging detour.
    const path=leg!==m.round.leg ? route(this.game.map,body.pos,station,body.radius)
      : scoutRoute(m,{body,goal:assigned ? station : stagingSpot(m,actor,station),
          path:assigned && actor.alive ? actor.path : []},wait);
    const metres=runTime(body.pos,path,m.next,1);
    if(!Number.isFinite(metres)) return Infinity;
    // Sprint while the order lasts, jog on the long approach after
    // activation and accelerate again over the last stretch.
    const lead=Math.max(0,m.round.left-wait)*SCOUT_PACE;
    const jog=Math.max(0,lengthFrom(body.pos,path)-lead-DASH_RANGE+DASH_RAMP/2);
    const cruise=Math.min(metres,jog);
    return wait+Math.max(shield,cruise/JOG+(metres-cruise)/SCOUT_PACE);
  }

  approach(e) {
    if(this.match.scout===e) return scoutRoute(this.match,e);
    return route(this.game.map,e.body.pos,e.goal.clone(),e.body.radius);
  }

  respawn(e) {
    const s=signalSpawn(this.game.map,e.faction,this.match.round.leg,e.slot);
    const b=e.body;
    Object.assign(e,{
      hp:e.maxHp,alive:true,deadT:0,respawn:0,shield:SIGNAL.grace,
      state:'patrol',sinceHit:99,hpShow:0,lastFire:-99,flinch:0,seen:false,regen:false,
      target:null,sees:false,senseT:0,react:0,alerted:false,kneel:false,kneelK:0,
      sightGoal:0,sightShift:0,
      yaw:s.yaw,faceYaw:s.yaw,aimPitch:0,look:0,aimK:0,hipYaw:0,burst:0,kick:0,
      mag:e.magMax,reloadT:0,shotT:0,speedNow:0,rushing:false,path:[],repathT:0,stuckT:0,
      screen:null,throwT:0,throwV:null,
      listenUntil:0,listenYaw:s.yaw,listenStrength:0,shiftAt:0,passAt:0,pass:null,wing:null,
      yielding:false,crossT:0,
      dodge:null,
    });
    b.pos.set(s.x,s.y,s.z); b.vel.set(0,0,0); b.onGround=true; b.groundCol=null;
    b.landed=0;
    e.rig.gait.reset(e.walk);
    e.hitPose.reset();
    e.rig.throwArm?.reset(e.rig);
    e.group.rotation.set(0,s.yaw,0);
    e.fall=null;
    e.group.visible=e.blob.visible=true;
    e.glare.visible=e.team==='away';
    e.beam.visible=false;
    e.animate(0);
  }

  // A sound is a direction at the instant it was heard. It never reveals a
  // moving target, grants sight through smoke or authorizes a shot.
  hear(team,source,radius,kind) {
    if (!this.match.active || !(radius>0)) return;
    const g=this.game, loud=kind==='shot'||kind==='blast';
    for (const e of this.actors) {
      if (e.team===team || !e.alive || e.sees) continue;
      const p=e.body.pos, height=1.45-e.kneelK*.34;
      const heard=this.hearing.audibility(g.world,p,height,source,radius,kind);
      if(heard<0) continue;
      const strength=heard+Number(loud);
      if (e.listenUntil>g.time && strength+.08<e.listenStrength) continue;
      e.listenYaw=angle(source.x-p.x,source.z-p.z);
      e.listenUntil=g.time+(loud?.86:.54);
      e.listenStrength=strength;
    }
  }

  blocked(e,target,origin=e.body.pos,shift=target===e.target ? e.sightShift : 0) {
    const t=target.body.pos,eye=origin.y+1.45-e.kneelK*.34;
    return teammateBlocks(e.team==='home'?this.home:this.away,e,origin,eye,t,t.y+targetHeight(target,shift));
  }

  // Defenders can change firing lanes without abandoning the objective.
  // Moving attackers and ordered followers wait for the lane to clear.
  reposition(e) {
    const {game:g,match:m}=this, p=e.body.pos;
    const point=m.scout===e ? m.next : m.point;
    if (e.shiftAt>g.time || !e.body.onGround || !atBeacon(p,point) ||
        (e.team==='home' && m.follow && m.scout!==e) || p.distanceTo(e.goal)>.65) return;
    e.shiftAt=g.time+.65;
    const team=e.team==='home'?this.home:this.away;
    const q=e.target.body.pos, a=angle(q.x-p.x,q.z-p.z);
    for (const step of [1.16,-1.16,1.75,-1.75]) {
      const side=e.slot===2?-step:step;
      const spot=p.clone();
      spot.x+=Math.cos(a)*side; spot.z-=Math.sin(a)*side;
      if (!atBeacon(spot,point) || team.some(f=>f!==e && f.alive && f.body.pos.distanceTo(spot)<1) ||
          this.blocked(e,e.target,spot) || !clearShot(g,e,e.target,spot,e.sightShift) ||
          !g.world.walkableLink(p,spot,e.body.radius,e.body.height)) continue;
      e.goal=spot; e.path=[spot]; e.repathT=1;
      break;
    }
  }

  // A settled defender can give the player a clear sightline without
  // leaving the ring. A quick sweep across a friendly should do nothing.
  yieldAim(e,dt) {
    const g=this.game,hero=g.player,w=g.weapons,b=e.body,p=b.pos;
    const previous=e.crossT;
    e.crossT=0;
    if(!hero.alive || !hero.body.onGround || hero.speed>3 || !b.onGround ||
        e.shiftAt>g.time || e.shield>0 || e.throwT>0 || !w || w.pending || w.reloading ||
        w.tossing || (w.current!=='pistol' && w.current!=='ar' && w.current!=='sniper') ||
        !(w.ads>.55 || w.sinceShot<.23)) return;
    const from=g.camera.position,dir=g.camera.getWorldDirection(this.sight);
    const len=Math.hypot(dir.x,dir.z);
    if(len<.25) return;
    const fx=dir.x/len,fz=dir.z/len,dx=p.x-from.x,dz=p.z-from.z;
    const ahead=fx*dx+fz*dz,offset=fx*dz-fz*dx;
    if(ahead<.72 || ahead>6 || Math.abs(offset)>b.radius+.02) return;
    const y=from.y+dir.y*ahead/len;
    if(y<p.y+.03 || y>p.y+1.8-e.kneelK*.35 ||
        !clearView(g,from.x,from.y,from.z,from.x+fx*ahead,y,from.z+fz*ahead)) return;
    if(previous+dt<.16-1e-7) { e.crossT=previous+dt;return; }

    const preference=Math.abs(offset)>.08 ? Math.sign(offset) : e.slot===1?1:-1;
    const spot=p.clone();
    for(const [width,forward] of sidesteps) for(let i=0;i<2;i++) {
      const side=width*(i?-preference:preference)-offset;
      spot.x=p.x-fz*side+fx*forward;spot.z=p.z+fx*side+fz*forward;
      spot.y=g.world.groundAt(spot.x,spot.z,b.radius,p.y+b.step);
      if(!atBeacon(spot,this.match.point) || Math.abs(spot.y-p.y)>b.step ||
          hero.body.pos.distanceTo(spot)<1.55 ||
          this.match.allies.some(other=>other!==e && other.alive &&
            (other.body.pos.distanceTo(spot)<1 || other.goal.distanceTo(spot)<.95)) ||
          !g.world.walkableLink(p,spot,b.radius,b.height)) continue;
      if(e.sees && (!clearShot(g,e,e.target,spot,e.sightShift) || this.blocked(e,e.target,spot))) continue;
      e.goal=spot;
      e.path=[spot];e.repathT=.9;e.yielding=true;e.shiftAt=g.time+.75;
      return;
    }
  }

  acquire(e) {
    const m=this.match;
    let best=null, score=Infinity, goal=0;
    const team=e.team==='home' ? this.away : this.home;
    // A runner breaks distant contact to cross a long sight line.
    // Nearby defenders must still pass the normal visibility checks.
    const crossing=m.scout===e && !atBeacon(e.body.pos,m.next);
    for (const t of team) {
      if (!t.alive || t.shield>0) continue;
      const p=e.body.pos,q=t.body.pos, d=q.distanceTo(p);
      if (d>=(crossing ? 12 : 46) || !inView(e,q,d,.42,e.target===t)) continue;
      const base=d-(e.target===t?5:0)-(atBeacon(q,m.point)?7:0);
      if(base>=score) continue;
      for(const shift of bands) {
        if(!clearShot(this.game,e,t,p,shift)) continue;
        const next=base+(this.blocked(e,t,p,shift)?14:0);
        if(next<score) { best=t; score=next; goal=shift; }
        break;
      }
    }
    if (e.target!==best) {
      e.target=best; e.burst=0; e.sightShift=0;
      e.react=e.rating.reaction*(.8+this.game.random.bot()*.5);
    }
    e.sightGoal=goal;
    e.sees=!!best;
    if (best) e.listenUntil=0;
    e.state=best?'combat':'patrol';
  }

  // A teammate can stop on a graph junction or reinforcement pad. Direct
  // repulsion alone can cancel all forward motion on a straight approach.
  passPlayer(e) {
    const g=this.game, hero=g.player, b=e.body, p=b.pos, h=hero.body.pos, wp=e.path[0];
    if (!hero.alive || !b.onGround || !hero.body.onGround || e.passAt>g.time ||
        e.pass===wp || p.distanceToSquared(h)>2.6**2) return;
    const dx=wp.x-p.x,dz=wp.z-p.z, len=Math.hypot(dx,dz);
    if (len<.01) return;
    const ahead=((h.x-p.x)*dx+(h.z-p.z)*dz)/len;
    const lateral=((h.x-p.x)*dz-(h.z-p.z)*dx)/len;
    if (ahead<0 || ahead>len+.4 || Math.abs(lateral)>.85) return;
    e.passAt=g.time+.22;
    const skip=e.path.length>1 && h.distanceTo(wp)<.95;
    const next=skip ? e.path[1] : wp;
    const preferred=Math.abs(lateral)>.04 ? -Math.sign(lateral) : e.slot===1?1:-1;
    for (const side of [preferred,-preferred]) {
      const spot=h.clone();
      spot.x+=side*1.2*dz/len;
      spot.z-=side*1.2*dx/len;
      spot.y=g.world.groundAt(spot.x,spot.z,b.radius,h.y+b.step);
      if (Math.abs(spot.y-h.y)>b.step ||
          !g.world.walkableLink(p,spot,b.radius,b.height) ||
          !g.world.walkableLink(spot,next,b.radius,b.height)) continue;
      if (skip) e.path.shift();
      e.pass=spot;
      e.path.unshift(spot);
      break;
    }
  }

  // Give regrouping allies separate shoulders. Choose sides together so
  // turning around swaps their roles instead of making them cross the player.
  regroup(e) {
    const g=this.game, hero=g.player, h=hero.body.pos, b=e.body;
    if(this.heading==null || Math.abs(delta(hero.yaw,this.heading))>.48) {
      this.heading=hero.yaw;
      const [first,second]=this.match.allies;
      const a=first.body.pos, b=second.body.pos;
      const gap=(a.x-b.x)*Math.cos(this.heading)-(a.z-b.z)*Math.sin(this.heading);
      if(first.alive && second.alive && Math.abs(gap)>.4) this.firstSide=Math.sign(gap);
    }
    const side=(e.slot===1?1:-1)*(this.firstSide||1);
    const s=Math.sin(this.heading), c=Math.cos(this.heading);
    const onPoint=atBeacon(h,this.match.point);
    const spot=h.clone();
    let fallback=null;
    // Require a supported path all the way from the leader. Fall back
    // to a single file in narrow passages.
    for(const [across,back] of offsets) {
      const behind=across ? back : back+(e.slot-1)*1.12;
      spot.x=h.x+side*across*c+behind*s;
      spot.z=h.z-side*across*s+behind*c;
      spot.y=g.world.groundAt(spot.x,spot.z,b.radius,h.y+1.15);
      if(Math.abs(spot.y-h.y)>1.15 || !g.world.walkableLink(h,spot,b.radius,b.height)) continue;
      if(!onPoint || atBeacon(spot,this.match.point)) return spot;
      fallback??=spot.clone();
    }
    return fallback;
  }

  // The nearest navigation junction can be directly under the player.
  // Try the shorter side first, then a second supported turn around the
  // player if the direct path cuts a corner or crosses the line of fire.
  supportPath(e,goal) {
    const g=this.game, h=g.player.body.pos, b=e.body, p=b.pos;
    const walk=(a,c)=>g.world.walkableLink(a,c,b.radius,b.height);
    const free=(a,c)=>clearsPlayer(a,c,h) && walk(a,c);
    if(p.distanceToSquared(goal)<.38**2) return [];
    if(free(p,goal)) return [goal];
    const near=[], far=[];
    const dx=goal.x-p.x, dz=goal.z-p.z;
    const sign=(h.x-p.x)*dz-(h.z-p.z)*dx>0?-1:1;
    const normal=Math.atan2(dx,dz)+sign*Math.PI*.5;
    for(const reach of [1.28,1.05,1.62]) for(const offset of [0,1,-1,2,-2,3,-3,4,-4,5,-5,6]) {
      const a=normal+offset*Math.PI/6;
      const v=h.clone();
      v.x+=reach*Math.sin(a);
      v.z+=reach*Math.cos(a);
      v.y=g.world.groundAt(v.x,v.z,b.radius,h.y+.85);
      if(Math.abs(v.y-h.y)>.85 || !g.world.bodyFree(v.x,v.y,v.z,b.radius,b.height)) continue;
      const start=free(p,v), end=free(v,goal);
      if(start && end) return [v,goal];
      if(start) near.push(v);
      else if(end) far.push(v);
    }
    for(const a of near) for(const exit of far) if(free(a,exit)) return [a,exit,goal];
    // There may be no space to pass on a ramp. Approach the leader
    // from this side and wait for room instead of crossing their body.
    if(walk(p,h)) {
      const len=Math.hypot(p.x-h.x,p.z-h.z);
      if(len>2.5) {
        const hold=goal.copy(h).lerp(p,2.12/len);
        hold.y=g.world.groundAt(hold.x,hold.z,b.radius,hold.y+b.step);
        if(walk(p,hold)) return [hold];
      }
      goal.copy(p);
      return [];
    }
    return route(g.map,p,goal,b.radius);
  }

  // Use only the public match state, orders and routes to the ring.
  // Send at most one runner so the others can keep firing.
  contestRunner() {
    const m=this.match, r=m.round, left=r.contestWindow;
    if (!left || (r.owner==='away' && m.follow)) return null;
    let best=null, soonest=Infinity;
    for (const e of r.owner==='home' ? this.away : m.allies) {
      const b=e.body;
      if (!e.alive || !b.onGround || e===m.scout || e.dodge?.goal || e.throwT>0 || e.shield>=left ||
          !e.path.length || atBeacon(b.pos,m.point) || !atBeacon(e.goal,m.point)) continue;
      const p=b.pos, via=e.path[0];
      if (!sprintAligned(e,via.x-p.x,via.z-p.z)) continue;
      const eta=runTime(p,e.path,m.point);
      if (eta>0 && eta<=left && eta<soonest) { best=e; soonest=eta; }
    }
    // Don't break a burst until we're within one physics step of
    // the final opportunity to sprint. Keep the gun up on easy entries.
    if (!best || left-soonest>.04) return null;
    const walk=best.slot || !best.sees ? JOG : AIM_PACE;
    return soonest*SCOUT_PACE>walk*left ? best : null;
  }

  move(e,dt,contest=false) {
    const m=this.match, g=this.game, b=e.body, p=b.pos, hero=g.player;
    const dodge=e.dodge?.goal ? e.dodge : null;
    const advance=m.scout===e;
    const follow=e.team==='home' && m.follow && !advance && hero.alive;
    const range=follow?p.distanceTo(hero.body.pos):0;
    if(e.yielding && (follow || dodge || advance || e.shiftAt<=g.time)) e.yielding=false;
    e.repathT-=dt;
    if (!dodge && e.repathT<=0 && b.onGround && (!follow || hero.body.onGround)) {
      const close=follow && range<7;
      const spot=close ? this.regroup(e) : null;
      e.repathT=close && hero.speed>.5 ? .14 : (follow?.38:1.2)+this.game.random.bot()*.16;
      if(spot) {
        // Preserve a turn already in progress across minor aim changes.
        if(!e.wing || e.wing.distanceToSquared(spot)>.18**2 || (!e.path.length && p.distanceTo(spot)>.38)) {
          e.path=this.supportPath(e,spot);
          e.wing=spot;
        }
      } else {
        e.wing=null;
        e.path=follow ? route(g.map,p,hero.body.pos.clone(),b.radius) : this.approach(e);
      }
    }
    const station=advance ? m.next : m.point;
    const onPoint=atBeacon(p,station);
    const entering=!onPoint && !follow && !dodge && atBeacon(e.goal,station);
    while(e.path.length) {
      // A spot close to the rim can be less than one waypoint tolerance
      // away while the actor is still outside the scoring circle.
      if(entering && e.path.length===1) break;
      const close=e.path.length===1 ? advance : e.wing;
      if(p.distanceTo(e.path[0])>=(e.yielding ? .01 : close ? .095 : .32)) break;
      e.path.shift();
    }
    // The final waypoint may have been consumed before a teammate
    // nudged this defender outside. Recover a short supported step now.
    if(entering && !e.path.length && b.onGround && p.distanceTo(e.goal)<.55 &&
        g.world.walkableLink(p,e.goal,b.radius,b.height)) e.path.push(e.goal);
    let near=dodge ? p.distanceTo(dodge.goal)<.09
      : follow ? (e.wing ? p.distanceTo(e.wing)<.38 : range<2.2 && clearShot(g,e,hero))
      : onPoint && (p.distanceTo(e.goal)<(e.yielding ? .01 : advance ? .14 : .53) ||
        (e.team==='home' && hero.alive && hero.body.pos.distanceTo(e.goal)<1.2 && p.distanceTo(e.goal)<1.7));
    if(e.team==='home' && near && !advance && !follow && !dodge && !e.yielding) {
      this.yieldAim(e,dt);
      // Start the step now. One frame of repulsion alone can push a
      // defender standing on the rim out of the scoring circle.
      if(e.yielding) near=false;
    } else e.crossT=0;
    if(e.team==='home' && !follow && !near && !e.yielding && e.path.length) this.passPlayer(e);
    const wp=dodge ? dodge.goal : e.path[0];
    let vx=0, vz=0;
    if (wp && !near) {
      const dx=wp.x-p.x, dz=wp.z-p.z, gap=Math.hypot(dx,dz);
      let pace=e.sees || e.yielding ? AIM_PACE : JOG;
      if(dodge) pace=RETREAT_SPEED;
      else if(contest && entering && !advance && sprintAligned(e,dx,dz)) pace=SCOUT_PACE;
      else if(advance && !onPoint && !e.sees) pace=SCOUT_PACE;
      else if(!follow && !onPoint) pace=approachPace(e,m,pace,dx,dz,gap);
      else if(follow && range>8) pace=8;
      else if(follow && !e.sees) pace=Math.max(pace,Math.min(9,(hero.speed||0)+.55));
      const speed=Math.min(pace,gap/Math.max(.001,dt));
      if (gap>(e.yielding || entering ? 1e-6 : .025)) { vx=dx*speed/gap; vz=dz*speed/gap; }
    }
    // Let the player pass, including on the narrow alpine bridge.
    const team=e.team==='home'?this.home:this.away;
    const rivals=e.shield>0 ? null : e.team==='home' ? this.away : m.allies;
    for (const other of team) {
      if (other===e || !other.alive) continue;
      const q=other.body.pos, dx=p.x-q.x, dz=p.z-q.z, d=Math.hypot(dx,dz);
      // While the player holds aim, preserve bodily clearance without
      // trying to open a full walking gap before the sidestep starts.
      const limit=other!==hero ? .94 : e.crossT ? b.radius+hero.body.radius+.025
        : e.wing || e.yielding ? 1.02 : 1.55;
      if (d<limit && Math.abs(p.y-q.y)<1.2 && d>.001) {
        // Break a perfectly symmetric meeting by stepping to each
        // actor's own right, leaving formation and blast exits alone.
        if(other!==hero && wp && !near && !e.wing && !dodge && e.stuckT>.06 && vx*dx+vz*dz<0) {
          vx+=dz*2/d; vz-=dx*2/d;
        }
        // Allow passage through a narrow choke with no supported detour.
        let force=(limit-d)*4;
        if(other===hero && wp && !near) force=Math.min(2.6,force);
        const push=force/d;
        vx+=dx*push; vz+=dz*push;
      }
    }
    if(rivals && wp && !near && !e.wing && !dodge && e.stuckT>.06 && b.onGround) {
      // Both runners take their own right in a head-on meeting. Keep
      // shoulder contact when a ledge or wall prevents a safe sidestep.
      for(const foe of rivals) {
        if(!foe.alive || foe.shield>0) continue;
        const q=foe.body.pos, dx=p.x-q.x, dz=p.z-q.z, d=Math.hypot(dx,dz);
        if(d<.001 || d>1 || Math.abs(p.y-q.y)>1.2 || vx*dx+vz*dz>=0) continue;
        const spot=p.clone();
        spot.x+=dz*b.radius/d; spot.z-=dx*b.radius/d;
        spot.y=g.world.groundAt(spot.x,spot.z,b.radius,p.y+b.step);
        if(Math.abs(spot.y-p.y)<=b.step && g.world.walkableLink(p,spot,b.radius,b.height)) {
          vx+=dz*2/d; vz-=dx*2/d;
          break;
        }
      }
    }
    if(b.onGround) {
      b.vel.x=vx; b.vel.z=vz;
    } else {
      // Do not cancel a blast impulse on the first airborne frame.
      const control=Math.min(1,2*dt/Math.max(.001,Math.hypot(vx-b.vel.x,vz-b.vel.z)));
      b.vel.x+=(vx-b.vel.x)*control; b.vel.z+=(vz-b.vel.z)*control;
    }
    const opponent=e.team==='away' && !e.shield ? hero : null;
    spaceTeam(b,e.team==='home'?m.allies:team,dt,g.world,opponent,rivals);
    const x=p.x,z=p.z;
    g.world.moveBody(b,dt);
    e.speedNow=Math.hypot(p.x-x,p.z-z)/Math.max(dt,.0001);
    // Contact or a regroup order can also carry a walker above firing speed.
    e.rushing=e.speedNow>6.2;
    if (!near && e.speedNow<.25) {
      e.stuckT+=dt;
        if (e.stuckT>.45) {
          if(advance) e.path=[];
          e.wing=null; e.repathT=0; e.stuckT=0;
        }
    } else e.stuckT=0;
    if (!e.sees) {
      if (e.listenUntil>g.time && !(advance && e.rushing)) e.faceYaw=e.listenYaw;
      else if (e.yielding) e.faceYaw=hero.yaw;
      else if (e.speedNow>.4) e.faceYaw=angle(vx,vz);
      else if (follow) e.faceYaw=hero.yaw;
      else {
        const spawn=signalSpawn(g.map,e.faction==='ct'?'t':'ct',m.round.leg+Number(advance));
        e.faceYaw=angle(spawn.x-p.x,spawn.z-p.z)+Math.sin(g.time+e.idx)*.52;
      }
    }
    e.kneel=dodge ? near && dodge.duck : !!(onPoint &&
      ((advance && near) || (e.slot===2 && e.sees && (near || e.yielding))));
    e.group.visible=e.team==='away' || p.distanceTo(hero.body.pos)>.68;
  }

  shoot(e) {
    const g=this.game, hero=g.player, p=e.body.pos, t=e.target;
    const {origin,direction}=this.ray;
    origin.copy(p); origin.y+=1.45-e.kneelK*.34;
    direction.subVectors(t.body.pos,origin); direction.y+=targetHeight(t,e.sightShift);
    // Acquisition resets react. Both squads settle into a burst only after
    // tracking the same opponent, retaining movement and flinch penalties.
    const focus=clamp(-e.react/1.15,0,1);
    const spread=e.rating.spread*(1-.35*focus+e.flinch+e.speedNow*.045);
    direction.normalize();
    direction.x+=jitter(g.random.bot)*spread; direction.z+=jitter(g.random.bot)*spread; direction.y+=jitter(g.random.bot)*spread*.75;
    direction.normalize();
    const {x,y,z}=origin, {x:dx,y:dy,z:dz}=direction;
    const wall=g.world.raycast(x,y,z,dx,dy,dz,80), range=wall<0?80:wall;
    const {nx,ny,nz,col}=g.world.hit;
    const home=e.team==='home', allies=this.match.allies;
    // A round can drift from the intended lane. Read the friendly
    // distance before the next raycast reuses the shared hit record.
    let limit=g.enemies.raycast(x,y,z,dx,dy,dz,range,home?allies:this.away,e)?.t??range;
    if(home) {
      const playerHit=hero.traceShot(x,y,z,dx,dy,dz,limit);
      if(playerHit>=0) limit=playerHit;
    }
    const hit=g.enemies.raycast(x,y,z,dx,dy,dz,limit,home?this.away:allies);
    let victim=hit?.enemy, dist=hit?.t??limit;
    if (e.team==='away') {
      const playerHit=hero.traceShot(x,y,z,dx,dy,dz,dist);
      if (playerHit>=0) { victim=hero; dist=playerHit; }
    }
    const water=!victim && wall<0 && limit===range ? g.fx.waterDistance(y,z,dy,dz,range) : null;
    if(water!=null) dist=water;
    const end=this.ray.at(dist,this.impact);
    const muzzle=e.shotMuzzle(x,y,z,dist);
    if(!victim && limit===range) {
      const delay=tracerContact(muzzle,end.x,end.y,end.z);
      if(wall>=0) g.fx.impact(end.x,end.y,end.z,nx,ny,nz,col,true,{dx,dz,delay});
      else if(water!=null) g.fx.splash(end.x,end.z,dx,dy,dz,false,delay);
    }
    if (victim) {
      const damage=e.rating.damage*(.85+.3*this.game.random.bot());
      if (victim===hero) hero.takeDamage(damage,'bullet',origin,e.name,e.faction==='ct'?'M4A1':'AK-47',e,hero.avatar.contact);
      else victim.damage(damage,{by:e.name,weapon:e.faction==='ct'?'M4A1':'AK-47',dx,dz,zone:hit.zone,twist:hit.twist});
    }
    reactToPass(g,home?this.away:allies,origin,dx,dy,dz,dist,victim);
    const color=e.team==='home'?0x8edfff:0xff9864;
    const line=g.fx.tracer(muzzle.x,muzzle.y,muzzle.z,end.x,end.y,end.z,color,.026);
    if(e.team==='away' && victim!==hero && hero.alive) g.fx.watchMiss(line);
    g.sound.shot(e.faction==='ct'?'m4':'ak',e.muzzle);
    this.hear(e.team,p,e.faction==='ct'?46:50,'shot');
    g.fx.fieldCases.shot(e,g.time);
    e.lastFire=g.time; e.kick=1; e.mag--; e.burst--;
    e.shotOrigin.copy(p);
    e.shotT=e.burst>0 ? BURST_GAP : .54+this.game.random.bot()*.52;
  }

  tick(e,dt,contest=false) {
    if (!this.match.stepping) advanceLife(e,e,this.match.round,dt);
    if (!e.alive) {
      e.update(dt);
      if (!e.respawn && e.returnLeg===this.match.round.leg) this.respawn(e);
      return;
    }
    e.hpShow-=dt;
    recoverActor(e,dt,6,10);
    e.flinch=Math.max(0,e.flinch-dt*1.35);
    e.senseT-=dt;
    if (e.senseT<=0 || (e.target && (!e.target.alive || e.target.shield>0))) {
      this.acquire(e);
      e.senseT=.105+this.game.random.bot()*.056;
    }
    if(e.throwT>0 && this.smoke.wind(e,dt)) {
      e.crossT=0;
      e.yaw=turnTowards(e.yaw,e.faceYaw,dt*6.5);
      e.animate(dt);
      return;
    }
    this.move(e,dt,contest);
    const wait=Math.max(e.react,e.shotT,e.reloadT);
    e.reloadTick(dt);
    e.shotT-=dt; e.react-=dt;
    if (e.sees) {
      const p=e.body.pos, q=e.target.body.pos;
      e.faceYaw=angle(q.x-p.x,q.z-p.z);
      // Acquisition runs at a lower rate than tracking. A rising sight
      // must clear the obstacle before the next round can leave the gun.
      const shift=e.sightShift??0;
      e.sightShift=shift+clamp((e.sightGoal??0)-shift,-1.5*dt,1.5*dt);
      const dy=q.y+targetHeight(e.target,e.sightShift)-(p.y+1.45-e.kneelK*.34);
      e.aimPitch=Math.atan2(dy,Math.max(.2,Math.hypot(q.x-p.x,q.z-p.z)));
      // A sudden stop (for example at a teammate) can beat the planned
      // slowdown. Let the rifle come back to the shoulder before firing.
      const ready=!e.rushing && e.aimK>=.9 && (!e.dodge?.goal || e.speedNow<.5);
      if (ready && e.react<=1e-7 && e.shotT<=1e-7 && e.reloadT<=0 && e.mag>0 &&
          Math.abs(delta(e.faceYaw,e.yaw))<.23 && clearShot(this.game,e,e.target,p,e.sightShift)) {
        if (this.blocked(e,e.target)) { if(!e.dodge?.goal) this.reposition(e); }
        else {
          e.shield=0;
          if (!e.burst) e.burst=Math.min(e.mag,3+Math.floor(this.game.random.bot()*2));
          this.shoot(e);
          // Track the interval from readiness within this step. An
          // obstruction or a lowered rifle cannot bank earlier shots.
          if(wait>0) e.shotT+=Math.min(0,wait-dt);
        }
      }
    } else e.aimPitch*=Math.exp(-dt*8);
    e.yaw=turnTowards(e.yaw,e.faceYaw,dt*6.5);
    e.animate(dt);
  }

  update(dt) {
    // Friendly explosives cannot hurt squadmates in Signal Rush.
    this.hazards.update(this.game,this.away,this.match.point);
    this.smoke.update(dt,this.actors);
    const runner=this.contestRunner();
    for (const actor of this.actors) this.tick(actor,dt,actor===runner);
    this.game.enemies.aware=this.away.some(e=>e.alive && e.target===this.game.player) ? 2 : 0;
  }
}
