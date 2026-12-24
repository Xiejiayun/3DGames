import * as T from 'three';
import { lengthFrom, route } from './rescue.js';
import { advanceLife, BeaconControl, atBeacon, occupiesBeacon, reinforcementLeg, signalSeconds, SIGNAL, SIGNAL_ROUTES, SignalRound } from './signal-rules.js';
import { SignalField, TINT, letter, plotSignal, signalClock, signalControl, showSignalPoints } from './signal-field.js';
import { Squad, signalSpawn } from './squad.js';
import { SignalBoard } from './signal-board.js';
import { displayedHealth } from './vitals.js';
import { coveredRoute, playerRoute, routeTurn, runTime } from './signal-rotation.js';
import { SignalRecords } from './record-store.js';

const forwardColor=new T.Color(TINT.planned).getHex();

export class SignalMatch {
  constructor(game) {
    this.game=game;
    this.squad=new Squad(this);
    this.allies=[];
    this.book=new SignalRecords();
    this.stop();
  }

  get recordKey() { return this.game.scoreKey; }
  get best() { return this.book.values[this.recordKey] || {wins:0,seconds:0}; }
  get spawn() {
    const g=this.game;
    return signalSpawn(g.map,g.faction,this.round.leg);
  }
  get point() { return this.beacons[this.round.leg]; }
  get next() { return this.beacons?.[this.round.leg+1]; }
  get destination() { return this.ahead ? this.next : this.point; }
  get waiting() { return !!this.scout && !!this.next && occupiesBeacon(this.scout,this.next); }

  // A rotation recalls all orders. A runner still waiting at that
  // boundary cannot take a detour to the new station beforehand.
  returnsNext(actor=this.game.player) {
    if(actor.alive) return false;
    const wait=actor===this.game.player ? this.respawn : actor.respawn;
    return reinforcementLeg(this.round,wait)!==this.round.leg;
  }

  stop() {
    this.squad.smoke.reset();
    this.squad.hazards=null;
    this.active=false;
    if (this.field) this.field.root.visible=false;
    for (const e of this.allies) {
      e.group.removeFromParent();
      e.glare.material.dispose();
    }
    this.allies.length=0;
    this.squad.actors.length=0;
    this.squad.home=[];
    this.board=null;
    this.control=null;
    this.radarLabels=new Map();
    this.round=new SignalRound();
    this.path=[]; this.respawn=0; this.follow=false; this.ahead=false;
    this.viaCover=false;this.pathStart=null;
    this.scout=null; this.reported=false;
    this.deaths=0; this.stepping=false; this.rewards=0;
    this.notice=''; this.noticeT=0;
    this.heard='neutral'; this.cueAt=0; this.counted=0;
  }

  ensureField() { return this.field??=new SignalField(this.game); }

  start(create) {
    const g=this.game;
    this.beacons=SIGNAL_ROUTES[g.map.key].map(([[x,z,y]])=>new T.Vector3(x,y,z));
    this.ensureField().root.visible=true;
    this.active=true;
    this.field.place(this.point,0);
    this.squad.deploy(create);
    this.board=new SignalBoard(g.player,this.allies,g.enemies.list);
    this.control=new BeaconControl(g.player,this.allies,g.enemies.list);
    this.protect();
    this.guide();
    this.field.update(this);
  }

  protect() {
    const g=this.game, hero=g.player, p=hero.body.pos;
    const via=route(g.map,p,this.destination)[0] || this.destination;
    hero.yaw=Math.atan2(p.x-via.x,p.z-via.z);
    hero.shield=SIGNAL.grace;
    hero.armor=Math.max(hero.armor,25);
    hero.applyCamera();
    this.repath=0;
  }

  revive() {
    const g=this.game;
    g.input.release();
    g.player.reset(true);
    g.weapons.resupply();
    g.weapons.resetTransient();
    this.protect();
    // This runs after the normal pose update. Record the returned body
    // on the same step as the eyes and weapon.
    g.player.avatar.update(0);
    g.sound.pickup();
  }

  command() {
    const g=this.game;
    if (!this.active || !g.player.alive || g.state!=='playing') return;
    if(this.scout) this.squad.sendAhead(null);
    this.follow=!this.follow;
    for (const e of this.allies) e.repathT=0;
    this.notice=this.follow?'signal.follow':'signal.push';
    this.noticeT=1.7;
    g.sound.ui(1);
  }

  heroDown(by,weapon) {
    const g=this.game;
    this.respawn=SIGNAL.respawn;
    this.viaCover=false;this.pathStart=null;
    this.board.down(g.player,by,this.round.elapsed);
    this.deaths++;
    g.input.release();
    this.noticeT=0;
    g.ui.killFeed(by,g.translate('you'),weapon,'',false);
    for (const e of this.allies) e.repathT=0;
  }

  hit(victim,info,lost) {
    const attacker=this.board.hit(victim,info.by,lost,this.round.elapsed,info.self);
    const g=this.game, away=victim.team==='away';
    if(away && (!attacker || attacker===g.player)) return;
    // These marks never count towards the player's highlight or hit rate.
    const action=away ? (lost>=victim.hp ? 'kill' : 'hit') : 'hurt';
    g.replay.tape.event(g.time,'ally',{
      ally:(away?attacker:victim).slot,action,value:Math.round(lost),
      weapon:info.weapon,zone:info.blast || info.self ? undefined : info.zone,
      name:away ? victim.name : info.by || info.weapon || g.translate('feed.fall'),
      hp:away ? undefined : displayedHealth(victim.hp-lost),
    });
  }

  down(e,info) {
    const g=this.game;
    const killer=this.board.down(e,info.by,this.round.elapsed,info.self);
    const mine=killer===g.player;
    e.respawn=SIGNAL.respawn;
    if(e===this.scout) {
      this.reported=false;
      if(this.notice==='signal.ready' || this.notice==='signal.sent') this.noticeT=0;
    }
    if (mine) {
      g.stats.kills++;
      g.player.addCash(300);
    }
    g.ui.killFeed(mine?g.translate('you'):killer?.name,e.name,info.weapon||'',
      info.zone==='head'?g.translate('feed.headshot'):'',e.team==='away');
  }

  // Only a map order can split the squad. Issuing another order to the
  // same slot recalls it, even while it is waiting to respawn.
  dispatch(slot) {
    const g=this.game;
    if(!this.active || g.state!=='playing' || !this.next || !g.input.down('Tab')) return;
    const actor=this.allies.find(e=>e.slot===slot);
    if(!actor || this.returnsNext(actor)) return;
    this.squad.sendAhead(actor===this.scout ? null : actor);
    this.notice=this.scout ? 'signal.sent' : 'signal.recalled';
    this.noticeT=1.7;
    g.ui.helpKey='';
    g.sound.ui(1);
  }

  // The map pauses play. Offer both choices from the same position,
  // without changing the live trail or consuming a waypoint.
  paths() {
    const {map,player:p}=this.game,from=p.guidePosition;
    if(!this.next || !p.alive || !p.body.onGround) return null;
    const direct=this.ahead && !this.viaCover ? this.path : playerRoute(map,from,this.next,p.body);
    const cover=this.viaCover ? this.path : coveredRoute(map,this.point,from,this.next,p.body,direct);
    return {direct,cover};
  }

  estimate(path,goal=this.next) {
    const {player:p,weapons}=this.game;
    if(!goal || !path?.length || !p.alive || !p.body.onGround) return null;
    const seconds=runTime(p.body.pos,path,goal,weapons.sprintSpeed(),p.body.vel);
    return Number.isFinite(seconds) ? Math.max(p.shield,seconds) : null;
  }

  // Personal guidance never changes orders, scoring or reinforcements.
  selectRoute(ahead) {
    if(this.ahead!==ahead) this.setRoute(ahead,null);
  }

  toggleCover() {
    const g=this.game;
    if(!this.active || !this.next || !g.input.down('Tab') || g.state!=='playing') return;
    if(this.viaCover) this.setRoute(true,null);
    else {
      const cover=this.paths()?.cover;
      if(cover) this.setRoute(true,cover);
    }
  }

  setRoute(ahead,cover) {
    const g=this.game;
    if(!this.active || !this.next || this.returnsNext() || !g.input.down('Tab') || g.state!=='playing') return;
    this.ahead=ahead;
    this.viaCover=!!cover;
    this.pathStart=cover ? g.player.guidePosition.clone() : null;
    if(cover) this.path=cover;
    this.guide();
    this.field.update(this);
    g.ui.helpKey='';g.ui.radarT=0;
    g.sound.ui(1);
  }

  guide() {
    if(!this.game.player.alive) return;
    const g=this.game,from=g.player.guidePosition,body=g.player.body;
    // A fresh search from the middle of an edge can choose a junction
    // behind the player. Retain the planned turns while still on course.
    const turn=this.ahead && this.pathStart && this.path.at(-1)===this.destination &&
      routeTurn(g.world,body,this.pathStart,this.path[0]);
    if(turn && turn!==this.path[0]) {
      this.path.unshift(turn);
      this.pathStart=from.clone();
    } else if(!turn) {
      const direct=playerRoute(g.map,from,this.destination,body);
      const cover=this.ahead && this.viaCover && coveredRoute(g.map,this.point,from,this.next,body,direct);
      this.viaCover=!!cover;
      this.path=cover||direct;
      this.pathStart=this.ahead ? from.clone() : null;
    }
    this.field.trail.update(g.world,from,this.path,this.ahead?forwardColor:0xffce65);
    this.repath=.3;
  }

  cues() {
    const r=this.round;
    if(r.winner) return;
    const seconds=r.seconds;
    if(seconds>0 && seconds<=3 && seconds!==this.counted) {
      this.counted=seconds;
      this.game.sound.beacon('count');
      this.cueAt=Math.max(this.cueAt,r.elapsed+.24);
    }
    // Several players can cross the edge within one frame. Announce the
    // current owner after the cooldown rather than queuing stale changes.
    if(this.heard===r.owner || r.elapsed<this.cueAt) return;
    this.heard=r.owner;
    if(r.owner!=='neutral') {
      this.game.sound.beacon(r.owner);
      this.cueAt=r.elapsed+.75;
    }
  }

  beginStep(dt) {
    this.stepping=true;
    this.control.begin();
    advanceLife(this.game.player,this,this.round,dt);
    for (const e of this.squad.actors) advanceLife(e,e,this.round,dt);
  }

  tick(dt) {
    const g=this.game, hero=g.player, r=this.round;
    if (!this.stepping) this.beginStep(dt);
    this.noticeT-=dt;
    const returning=!hero.alive && !this.respawn;
    if (returning && this.returnLeg===r.leg) this.revive();
    this.squad.update(dt);
    this.stepping=false;
    if(!this.reported && this.waiting) {
      this.reported=true;
      this.notice='signal.ready';
      this.noticeT=1.7;
    }
    this.repath-=dt;
    if (this.repath<=0 && hero.body.onGround && hero.alive) this.guide();
    const pos=hero.body.pos;
    while(this.path.length>1 && pos.distanceTo(this.path[0])<.65) {
      // Wait for the whole shoulder to clear the turn before advancing.
      if(this.ahead && !g.world.walkableLink(pos,this.path[1],hero.body.radius,1.8)) break;
      const turn=this.path.shift();
      if(this.ahead) this.pathStart=turn;
      if(this.path.length===1) this.viaCover=false;
    }

    for(let at=0;at<dt-1e-7 && !r.winner;) {
      const leg=r.leg, overtime=r.overtime;
      at+=this.control.advance(r,this.board,this.point,dt,at);
      if (leg!==r.leg || overtime!==r.overtime) {
        this.ahead=false;this.viaCover=false;this.pathStart=null;
        this.field.place(this.point,r.leg);
        this.squad.changePoint();
        // Returns that fell on the far side of this boundary use the
        // new spawn, facing and orders together, including on the tape.
        if (!hero.alive && !this.respawn) this.revive();
        for (const e of this.squad.actors) if (!e.alive && !e.respawn) this.squad.respawn(e);
        this.guide();
        this.notice=r.overtime?'signal.overtime':'signal.moved';
        this.noticeT=2.35;
        this.heard='neutral'; this.counted=0; this.cueAt=r.elapsed+.55;
        // A return on this step already plays the same three notes.
        if (!returning) g.sound.pickup();
      }
    }
    // A foot reaching the edge on the final instant changes the HUD
    // immediately, without awarding time before contact.
    if(!r.winner) {
      const inside=e=>occupiesBeacon(e,this.point);
      r.occupy(inside(hero)||this.allies.some(inside),g.enemies.list.some(inside));
    }
    this.cues();
    if (this.scout && this.returnsNext(this.scout)) this.squad.sendAhead(null);
    if (r.rewards>this.rewards) {
      hero.addCash((r.rewards-this.rewards)*SIGNAL.rewardCash);
      this.rewards=r.rewards;
    }
    this.field.update(this);
    if (r.winner) g.finish();
  }

  finish() {
    this.book.finish(this.recordKey,this.round.winner==='home',this.round.personal);
  }

  plot(plot,pins,alternate=null) {
    if(!plot.clip && alternate) plot.route(alternate,'#b49bd9',plot.player,true);
    const e=this.scout;
    if(!plot.clip && e?.alive && !this.waiting) {
      plot.route(this.squad.approach(e),TINT.home,e.body.pos);
    }
    const moving=this.returnsNext();
    // Keep the small radar centred on the downed player. The full map
    // can show the route from the actual reinforcement point instead.
    if(!plot.clip && !this.game.player.alive) {
      const g=this.game, leg=this.round.leg+Number(moving);
      const from=signalSpawn(g.map,g.faction,leg);
      const target=moving ? this.next : this.destination;
      plot.route(playerRoute(g.map,from,target,g.player.body),TINT.home,from,false);
      plot.pin(from,'↻',TINT.home,16);
    }
    plotSignal(this,plot,moving?null:pins,this.ahead||moving);
  }

  showHud(ui) {
    const g=this.game, p=g.player, r=this.round, tr=g.translate;
    const tag=letter(r.leg), next=this.next, nextTag=letter(r.leg+1);
    const point=this.destination, via=this.path[0] || point, pos=p.guidePosition;
    const gap=point.y-pos.y;
    const height=gap>1.5?'↑ ':gap< -1.5?'↓ ':'';
    const turn=Math.atan2(via.x-pos.x,pos.z-via.z)+p.yaw;
    const onPoint=atBeacon(p.body.pos,point);
    const length=lengthFrom(pos,this.path);
    ui.style('signalColor',ui.$('objective'),'--signal-color',TINT[r.owner]);
    ui.style('signalGuide',ui.$('objective'),'--signal-guide',!p.alive?TINT.home:this.ahead?TINT.planned:TINT[r.owner]);
    showSignalPoints(ui,r,'signal');
    ui.text('sTimer',ui.$('signal-time'),signalClock(r,tr));
    ui.cls('sWarn',ui.$('signal-time'),'urgent',r.left<=6 || r.overtime);
    ui.text('task',ui.$('obj-task'),signalControl(r,tr));
    const metres=height+Math.ceil(length||point.distanceTo(pos))+' m';
    ui.text('objc',ui.el.objCount,!p.alive ? '↻ '+signalSeconds(this.respawn)+'s' : onPoint ? '◎ '+(this.ahead?nextTag:tag) : metres);
    const portion=r.overtime ? r.streak/SIGNAL.decider : r.left/SIGNAL.interval;
    ui.style('objf',ui.el.objFill,'transform','scaleX('+portion.toFixed(3)+')');
    ui.$('obj-guide').hidden=false;
    ui.$('guide-turn').hidden=!p.alive || onPoint;
    ui.style('bearing',ui.$('guide-turn'),'transform','rotate('+turn.toFixed(2)+'rad)');
    let target;
    if(!p.alive) target=tr('signal.spawnAt',{tag:this.returnsNext()?nextTag:tag});
    else if(!this.ahead) target=g.zone(point);
    else if(onPoint) target=tr('signal.wait',{n:r.seconds});
    else target=tr(this.viaCover?'signal.via':'signal.next',{tag:nextTag,site:g.zone(next)});
    ui.text('target',ui.$('guide-name'),target);
    const eta=this.ahead && !onPoint ? this.estimate(this.path) : null;
    const late=eta!=null && eta>r.left;
    const party=ui.$('guide-party');
    ui.cls('sEta',party,'timing',eta!=null);
    ui.cls('sLate',party,'late',late);
    ui.text('party',party,eta==null ? this.allies.filter(e=>e.alive).length+'/2'
      : '≈'+signalSeconds(eta)+'s'+(late?' !':''));
    for(const ally of this.allies) {
      const {slot,alive}=ally, dial=ui.$('ally-'+slot);
      const hp=displayedHealth(ally.hp), fraction=alive ? hp/ally.maxHp : 1-ally.respawn/SIGNAL.respawn;
      ui.text('allySlot'+slot,dial,alive?String(slot):signalSeconds(ally.respawn)+'s');
      ui.style('allyArc'+slot,dial,'--arc',fraction.toFixed(2));
      ui.cls('allyFull'+slot,dial,'full',fraction>=1);
      ui.cls('allyLow'+slot,dial,'low',alive && hp<=35);
      ui.cls('allyDown'+slot,dial,'down',!alive);
      ui.cls('allyScout'+slot,dial,'scout',this.scout===ally);
    }
    const button=ui.$('squad-order');
    ui.text('sOrder',button,(g.input.touch.enabled?'':g.keyLabel('KeyE')+' · ')+tr(this.follow?'signal.holdOrder':'signal.joinOrder'));
    ui.cls('sFollow',button,'following',this.follow);
    const call=ui.$('signal-call');
    ui.cls('sDown',call,'down',!p.alive);
    if (!p.alive) ui.style('sReturn',call,'--return',(100*(1-this.respawn/SIGNAL.respawn)).toFixed(1)+'%');
    const message=!p.alive ? tr('signal.revive',{n:signalSeconds(this.respawn),by:g.deathBy})
      : this.noticeT>0 ? tr(this.notice,{tag,site:g.zone(this.point),slot:this.scout?.slot,next:nextTag})
      : p.shield>0 ? tr('signal.shield',{n:signalSeconds(p.shield)})
      : next && !this.ahead && r.left<=6 && r.left>3 ? tr('signal.next',{tag:nextTag,site:g.zone(next)}) : '';
    call.hidden=!message;
    ui.text('sCall',call,message);
  }
}
