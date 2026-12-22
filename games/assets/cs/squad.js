import * as T from 'three';
import { route } from './rescue.js';
import { atBeacon, SIGNAL_ROUTES, SIGNAL } from './signal-rules.js';

const angle = (x,z) => Math.atan2(-x,-z);
const delta = (a,b) => Math.atan2(Math.sin(a-b),Math.cos(a-b));
const clamp = T.MathUtils.clamp;
const jitter = () => Math.random()+Math.random()+Math.random()-1.5;
const turnTowards = (a,b,step) => a+clamp(delta(b,a),-step,step);
const targetEye = actor => actor.crouching ? .86 : 1.24-(actor.kneelK||0)*.34;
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

function clearShot(g,from,to) {
  const a=from.body.pos, b=to.body.pos;
  const eye=a.y+1.45-from.kneelK*.34, y=b.y+targetEye(to);
  return g.world.lineClear(a.x,eye,a.z,b.x,y,b.z) &&
    !g.grenades.blocks(a.x,eye,a.z,b.x,y,b.z);
}

// Each bot has an independent destination on the rim so a pair of allies
// do not run in lockstep or occupy the same firing position.
function stationOffset(match,e) {
  const {point,game:g}=match, side=e.faction==='ct'?-1:1;
  for (const scale of [1,.65,.35]) {
    const p=point.clone();
    p.x+=side*scale*(e.slot===0 ? .6 : 1.7);
    p.z+=scale*[0,1.28,-1.28][e.slot];
    if (g.world.walkableLink(point,p,.36,1.8)) return p;
  }
  return point.clone();
}

export class Squad {
  constructor(match) {
    this.match=match;
    this.game=match.game;
    this.ray=new T.Ray();
    this.bounds=new T.Box3();
    this.impact=new T.Vector3();
    this.actors=[];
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
    this.changePoint();
    for (const e of this.actors) this.respawn(e);
  }

  changePoint() {
    for (const e of this.actors) {
      e.goal=stationOffset(this.match,e);
      e.repathT=0;
      e.path=[];
    }
  }

  respawn(e) {
    const s=signalSpawn(this.game.map,e.faction,this.match.round.leg,e.slot);
    const b=e.body;
    Object.assign(e,{
      hp:e.maxHp,alive:true,deadT:0,respawn:0,shield:SIGNAL.grace,
      state:'patrol',sinceHit:99,hpShow:0,lastFire:-99,flinch:0,seen:false,
      target:null,sees:false,senseT:0,react:0,alerted:false,kneel:false,kneelK:0,
      yaw:s.yaw,faceYaw:s.yaw,aimPitch:0,look:0,aimK:0,hipYaw:0,burst:0,kick:0,
      mag:e.magMax,reloadT:0,shotT:0,speedNow:0,path:[],repathT:0,stuckT:0,
    });
    b.pos.set(s.x,s.y,s.z); b.vel.set(0,0,0); b.onGround=true; b.groundCol=null;
    e.group.rotation.set(0,s.yaw,0);
    e.pose.dead=0;
    e.group.visible=e.blob.visible=true;
    e.glare.visible=e.team==='away';
    e.beam.visible=false;
    e.animate(0);
  }

  acquire(e) {
    const m=this.match;
    let best=null, score=45;
    const team=e.team==='home' ? this.away : this.home;
    for (const t of team) {
      if (!t.alive || t.shield>0) continue;
      const d=t.body.pos.distanceTo(e.body.pos);
      const next=d-(e.target===t?5:0)-(atBeacon(t.body.pos,m.point)?7:0);
      if (next<score && d<46 && clearShot(this.game,e,t)) {
        best=t; score=next;
      }
    }
    if (e.target!==best) {
      e.target=best; e.burst=0;
      e.react=e.rating.reaction*(.8+Math.random()*.5);
    }
    e.sees=!!best;
    e.state=best?'combat':'patrol';
  }

  move(e,dt) {
    const m=this.match, g=this.game, b=e.body, p=b.pos, hero=g.player;
    const follow=e.team==='home' && m.follow && hero.alive;
    const destination=follow?hero.body.pos:e.goal;
    e.repathT-=dt;
    if (e.repathT<=0 && b.onGround && (!follow || hero.body.onGround)) {
      e.repathT=(follow?.38:1.2)+Math.random()*.16;
      e.path=route(g.map,p,destination.clone(),b.radius);
    }
    while (e.path.length && p.distanceTo(e.path[0])<.32) e.path.shift();
    const wp=e.path[0];
    const onPoint=atBeacon(p,m.point);
    const near=follow ? p.distanceTo(destination)<(1.85+e.slot*.56) && clearShot(g,e,hero)
      : onPoint && p.distanceTo(destination)<.53;
    let vx=0, vz=0;
    if (wp && !near) {
      const dx=wp.x-p.x, dz=wp.z-p.z, gap=Math.hypot(dx,dz);
      const pace=follow && p.distanceTo(destination)>8 ? 8 : e.sees ? 3.65 : 5.75;
      const speed=Math.min(pace,gap/Math.max(.001,dt));
      if (gap>.025) { vx=dx*speed/gap; vz=dz*speed/gap; }
    }
    // Let the player pass, including on the narrow alpine bridge.
    for (const other of e.team==='home'?this.home:this.away) {
      if (other===e || !other.alive) continue;
      const q=other.body.pos, dx=p.x-q.x, dz=p.z-q.z, d=Math.hypot(dx,dz);
      const limit=other===hero ? 1.55 : .94;
      if (d<limit && Math.abs(p.y-q.y)<1.2 && d>.001) {
        const push=(limit-d)*4/d;
        vx+=dx*push; vz+=dz*push;
      }
    }
    const x=p.x,z=p.z;
    b.vel.x=vx; b.vel.z=vz;
    g.world.moveBody(b,dt);
    e.speedNow=Math.hypot(p.x-x,p.z-z)/Math.max(dt,.0001);
    if (!near && e.speedNow<.25) {
      e.stuckT+=dt;
      if (e.stuckT>.45) { e.repathT=0; e.stuckT=0; }
    } else e.stuckT=0;
    if (!e.sees) {
      if (e.speedNow>.4) e.faceYaw=angle(vx,vz);
      else if (follow) e.faceYaw=hero.yaw;
      else {
        const spawn=signalSpawn(g.map,e.faction==='ct'?'t':'ct',m.round.leg);
        e.faceYaw=angle(spawn.x-p.x,spawn.z-p.z)+Math.sin(g.time+e.idx)*.52;
      }
    }
    e.kneel=!!(onPoint && near && e.slot===2 && e.sees);
    e.group.visible=e.team==='away' || p.distanceTo(hero.body.pos)>.68;
  }

  shoot(e) {
    const g=this.game, hero=g.player, p=e.body.pos, t=e.target;
    const {origin,direction}=this.ray;
    origin.copy(p); origin.y+=1.45-e.kneelK*.34;
    direction.subVectors(t.body.pos,origin); direction.y+=targetEye(t);
    const spread=e.rating.spread*(1+e.flinch+e.speedNow*.045);
    direction.normalize();
    direction.x+=jitter()*spread; direction.z+=jitter()*spread; direction.y+=jitter()*spread*.75;
    direction.normalize();
    const {x,y,z}=origin, {x:dx,y:dy,z:dz}=direction;
    const wall=g.world.raycast(x,y,z,dx,dy,dz,80), limit=wall<0?80:wall;
    const hit=g.enemies.raycast(x,y,z,dx,dy,dz,limit,e.team==='home'?this.away:this.match.allies);
    let victim=hit?.enemy, dist=hit?.t??limit;
    if (e.team==='away' && hero.alive && hero.shield<=0) {
      const b=hero.body, q=b.pos;
      this.bounds.min.set(q.x-b.radius,q.y,q.z-b.radius);
      this.bounds.max.set(q.x+b.radius,q.y+b.height,q.z+b.radius);
      if (this.ray.intersectBox(this.bounds,this.impact) && this.impact.distanceTo(origin)<dist) {
        victim=hero; dist=this.impact.distanceTo(origin);
      }
    }
    const end=this.ray.at(dist,this.impact);
    if (!victim && wall>=0) {
      const h=g.world.hit;
      g.fx.impact(end.x,end.y,end.z,h.nx,h.ny,h.nz,h.col?.mat||'concrete');
    }
    if (victim) {
      const damage=e.rating.damage*(.85+.3*Math.random());
      if (victim===hero) hero.takeDamage(damage,'bullet',p,e.name);
      else victim.damage(damage,{by:e.name,weapon:e.faction==='ct'?'M4A1':'AK-47',dx,dz,zone:hit.zone});
    }
    const color=e.team==='home'?0x8edfff:0xff9864;
    const mx=x+dx*.82, my=y+dy*.82, mz=z+dz*.82;
    g.fx.tracer(mx,my,mz,end.x,end.y,end.z,color,.026);
    g.fx.puff({x:mx,y:my,z:mz,life:.07,s0:.43,s1:.84,a:1,add:true,glow:true,color,fin:0,fout:.82});
    g.sound.shot(e.faction==='ct'?'m4':'ak',p);
    e.lastFire=g.time; e.kick=1; e.mag--; e.burst--;
    e.shotOrigin.copy(p);
    e.shotT=e.burst>0?.12:.54+Math.random()*.52;
  }

  tick(e,dt) {
    if (!e.alive) {
      e.update(dt);
      e.respawn-=dt;
      if (e.respawn<=0) this.respawn(e);
      return;
    }
    e.shield=Math.max(0,e.shield-dt);
    e.hpShow-=dt; e.sinceHit+=dt;
    if (e.sinceHit>6) e.hp=Math.min(e.maxHp,e.hp+10*dt);
    e.flinch=Math.max(0,e.flinch-dt*1.35);
    e.senseT-=dt;
    if (e.senseT<=0 || (e.target && !e.target.alive)) {
      this.acquire(e);
      e.senseT=.105+Math.random()*.056;
    }
    this.move(e,dt);
    e.reloadTick(dt);
    e.shotT-=dt; e.react-=dt;
    if (e.sees) {
      const p=e.body.pos, q=e.target.body.pos;
      e.faceYaw=angle(q.x-p.x,q.z-p.z);
      e.aimPitch=Math.atan2(q.y+targetEye(e.target)-p.y-1.45,Math.max(.2,Math.hypot(q.x-p.x,q.z-p.z)));
      if (e.react<=0 && e.shotT<=0 && e.reloadT<=0 && e.mag>0 &&
          Math.abs(delta(e.faceYaw,e.yaw))<.23 && clearShot(this.game,e,e.target)) {
        e.shield=0;
        if (!e.burst) e.burst=3+Math.floor(Math.random()*2);
        this.shoot(e);
      }
    } else e.aimPitch*=Math.exp(-dt*8);
    e.yaw=turnTowards(e.yaw,e.faceYaw,dt*6.5);
    e.animate(dt);
  }

  update(dt) {
    for (const actor of this.actors) this.tick(actor,dt);
    this.game.enemies.aware=this.away.some(e=>e.alive && e.target===this.game.player) ? 2 : 0;
  }
}
