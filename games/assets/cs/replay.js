import { ReplayTape, nearestShooter } from './replay-tape.js';
import { ReplayWorld } from './replay-world.js';
import { ReplayAudio } from './replay-audio.js';
import { showHit } from './reticle.js';
import { ThrowTrack, flightSeconds } from './replay-flight.js';
import { DamageCues } from './damage-cues.js';
import { BlastIndicators } from './blast-warnings.js';
import { TINT, pointProgress, showSignalPoints, signalClock, signalControl } from './signal-field.js';
import { signalVitals, bookmark } from './replay-team.js';
import { nearestObserver, observerSlot } from './replay-patrol.js';
import { groupEvents, nextEvent, hitDetails, bindMarkerTaps, closestMarker } from './replay-moments.js';
import { recordedShots, nearestShot, shotLabel, shotDetails, markShot } from './replay-shots.js';

const $=id=>document.getElementById(id);
const label=t=>t.toFixed(1)+'s';
const isContact=e=>e.kind==='hit' || e.kind==='kill' || e.kind==='hurt';

export class RoundReplay {
  constructor(game) {
    this.game=game;
    this.track=this.tape=new ReplayTape();
    this.audio=new ReplayAudio(game,this.tape);
    this.panel=$('replay');
    this.scrub=$('replay-scrub');
    this.lens=$('replay-lens');
    this.stepDial=$('replay-steps');
    this.score=$('replay-score');
    this.incoming=new DamageCues($('replay-dir'));
    this.blasts=new BlastIndicators($('replay-inds'));
    this.setupView();
    $('replay-end').addEventListener('click',()=>this.switchTrack(false));
    $('replay-highlight').addEventListener('click',()=>this.switchTrack(true));
    $('replay-contact').addEventListener('click',()=>this.switchTrack('contact'));
    $('btn-review').addEventListener('click',()=>this.open());
    $('replay-back').addEventListener('click',()=>this.close());
    $('replay-play').addEventListener('click',()=>this.toggle());
    this.prev=$('replay-prev');
    this.next=$('replay-next');
    this.shotButton=$('replay-shots');
    this.shotButton.addEventListener('click',()=>this.toggleShots());
    this.cycleButton=$('replay-cycle');
    this.cycleButton.addEventListener('click',()=>this.cycleEvent(1));
    this.prev.addEventListener('click',()=>this.jump(-1));
    this.next.addEventListener('click',()=>this.jump(1));
    $('replay-rate').addEventListener('click',()=>this.setSpeed(this.speed===1 ? .5 : 1));
    this.scrub.addEventListener('input',()=>this.seek(Number(this.scrub.value)));
    this.scrub.addEventListener('pointerdown',()=>this.play(false));
    bindMarkerTaps(this.scrub,point=>{
      if(!this.world) return;
      if(this.orbit.throws) {
        const list=this.throws.entries.map(item=>[item,item.mark]);
        this.watchThrow(closestMarker(list,point));
      } else this.selectEvent(closestMarker(this.symbols,point));
    });
  }

  setupView() {
    const panel=this.panel;
    this.orbit={yaw:0,pitch:0,enabled:false,shooter:-1};
    this.allyButton=$('replay-ally');
    this.allyButton.addEventListener('click',()=>this.cycleAlly());
    this.rivalButton=$('replay-rival');
    this.rivalButton.addEventListener('click',()=>this.toggleRival());
    this.flightButton=$('replay-flight');
    this.flightButton.addEventListener('click',()=>this.toggleFlight());
    $('replay-view').addEventListener('click',()=>this.toggleFollow());
    panel.addEventListener('pointerdown',e=>{
      if(!this.game.sound.muted) this.game.sound.resume();
      if(!this.orbit.enabled || e.target!==panel || e.button!==0 || this.drag) return;
      panel.setPointerCapture(e.pointerId);
      this.drag={id:e.pointerId,x:e.clientX,y:e.clientY,at:e.timeStamp,moved:0};
    });
    panel.addEventListener('pointermove',e=>{
      const drag=this.drag;
      if(!drag || e.pointerId!==drag.id) return;
      const scale=Math.PI/Math.max(260,Math.min(innerWidth,innerHeight));
      const dx=e.clientX-drag.x, dy=e.clientY-drag.y;
      this.orbit.yaw-=dx*scale;
      this.orbit.pitch=Math.min(.86,Math.max(-.46,this.orbit.pitch+dy*scale));
      drag.x=e.clientX; drag.y=e.clientY;
      drag.moved+=Math.hypot(dx,dy);
      this.game.dirty=true;
    });
    panel.addEventListener('pointerup',e=>{
      const drag=this.drag, tap=this.tap;
      if(e.pointerId!==drag?.id) return;
      this.drag=this.tap=null;
      if(drag.moved>8 || e.timeStamp-drag.at>350) return;
      if(tap && e.timeStamp-tap.at<360 && Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<32) this.resetView();
      else this.tap={x:e.clientX,y:e.clientY,at:e.timeStamp};
    });
    panel.addEventListener('lostpointercapture',e=>{
      if(e.pointerId===this.drag?.id) this.drag=this.tap=null;
    });
  }

  release() {
    if(this.drag && this.panel.hasPointerCapture(this.drag.id)) this.panel.releasePointerCapture(this.drag.id);
    this.drag=this.tap=null;
  }

  suspend() {
    this.release();
    this.play(false);
  }

  resetView() { this.view(true,this.rival,!!this.orbit.throws,this.orbit.ally); }

  toggleFollow() { this.view(!!this.orbit.ally || !!this.rival || !!this.orbit.throws || !this.orbit.enabled); }

  toggleShots() {
    if(!this.world || !this.shots.length) return;
    if(this.rival || this.orbit.ally || this.orbit.throws) this.view(false);
    this.inspectShots(!this.orbit.inspect);
    this.seek(this.offset);
  }

  inspectShots(on) {
    this.orbit.inspect=on;
    this.shotButton.setAttribute('aria-pressed',String(on));
    this.padHint();
    if(!on) $('replay-impact').hidden=true;
    this.timeline();
    this.jumpLabels();
    this.game.dirty=true;
  }

  cycleAlly() {
    if(!this.world || !this.game.signalMode) return;
    const next=(this.orbit.ally+1)%(this.game.signal.allies.length+1);
    this.view(!!next,null,false,next);
  }

  toggleFlight() {
    if(this.orbit.throws) return this.view(false);
    const list=this.throws?.entries;
    if(!list?.length) return;
    const time=this.track.startTime+this.offset;
    const current=this.throws.at(time);
    this.view(true,null,true);
    // Join a throw already in progress. In a quiet interval show the
    // next release, or the final one if the clip is at its end.
    if(!current || time>=current.stop || time>=this.track.end-1e-7) {
      const resume=this.playing;
      this.watchThrow(current || list.find(item=>item.from>=time) || list.at(-1));
      if(resume) this.play(true);
    } else this.throws.picked=current;
  }

  watchThrow(item,at) {
    if(!item) return;
    this.throws.picked=item;
    this.seek(Math.max(item.from,Math.min(item.until,at??item.from))-this.track.startTime);
  }

  attacker() {
    const time=this.track.startTime+this.offset;
    const preferred=this.pick || this.selected;
    const hit=nearestShooter(this.track,time,preferred);
    return nearestObserver(this.track,time,preferred,hit);
  }

  toggleRival() {
    if(this.rival) return this.view(false);
    const hit=this.attacker();
    if(!hit) return;
    this.view(true,hit);
  }

  view(enabled,rival=null,flight=false,ally=0) {
    if(this.orbit.inspect && (rival || flight || ally)) this.inspectShots(false);
    this.audio.cut();
    this.release();
    this.rival=rival;
    const changed=ally!==this.orbit.ally;
    const shooter=ally ? this.game.enemies.list.length+ally-1 : observerSlot(rival);
    Object.assign(this.orbit,{enabled,yaw:0,pitch:0,shooter,ally,throws:flight ? this.throws : null});
    if(changed) {
      this.allyButton.setAttribute('aria-pressed',String(!!ally));
      const number=this.allyButton.querySelector('b');
      number.hidden=!ally;
      number.textContent=ally?String(ally):'';
      this.allyLabel();
      if(this.world && this.throws) this.timeline();
    }
    if(!flight && this.throws) this.throws.picked=null;
    this.panel.classList.toggle('flight',flight);
    this.flightButton.setAttribute('aria-pressed',String(flight));
    $('replay-view').setAttribute('aria-pressed',String(enabled && !rival && !flight && !ally));
    this.jumpLabels();
    if(this.points) this.nav();
    this.rivalButton.setAttribute('aria-pressed',String(!!rival));
    this.panel.classList.toggle('following',enabled);
    this.game.dirty=true;
  }

  jumpLabels() {
    const tr=this.game.translate;
    const {throws,inspect}=this.orbit;
    this.prev.setAttribute('aria-label',this.prev.title=tr(inspect?'shot.prev':throws?'review.prevThrow':'review.prev'));
    this.next.setAttribute('aria-label',this.next.title=tr(inspect?'shot.next':throws?'review.nextThrow':'review.next'));
  }

  open(target=null) {
    const g=this.game, tape=this.tape, tr=g.translate;
    if(!['dead','won'].includes(g.state) || g.contextLost || tape.duration<.5 || tape.recording) return;
    if(!g.sound.muted) g.sound.resume();
    this.state=g.state;
    this.selected=target?.event;
    this.rosterSlot=target?.ally;
    this.split=target?.split;
    this.flightMark=target?.flightMark;
    this.aimMoment=target?.aimMoment;
    this.allyButton.hidden=!g.signalMode;
    this.world=new ReplayWorld(g,tape);
    g.state='replay';
    g.ui.hide('end');
    this.panel.hidden=false;
    this.score.hidden=!g.signalMode;
    $('replay-task').hidden=!g.rescueMode;
    this.scrub.setAttribute('aria-label',tr('review.seek'));
    this.view(false);
    this.syncControls();
    this.setSpeed(1);
    $('replay-contact').hidden=!tape.contact;
    $('replay-contact').title=tr('review.contactHint');
    $('replay-highlight').hidden=!tape.highlight;
    $('replay-clips').hidden=!tape.highlight && !tape.contact;
    $('replay-clips').setAttribute('aria-label',tr('review.clips'));
    this.positions=[0,0,0];
    // A late rotation or overtime finish still tells the story of a
    // beacon round without a final exchange of fire.
    const quiet=tape.highlight && !tape.events.some(e=>e.time>=tape.startTime &&
      (isContact(e) || (g.signalMode && e.kind==='objective')));
    this.selectTrack(target?.track || (quiet ? tape.highlight : tape));
    if(this.rosterSlot) this.view(true,null,false,this.rosterSlot);
    const flight=target?.flight && this.throws.entries.find(item=>item.flight.shot===target.event.shot);
    if(flight) {
      this.view(true,null,true);
      this.watchThrow(flight,target.at);
    } else if(target?.event) this.seek((this.aimMoment?.at??target.event.time)-this.track.startTime);
    else if(this.split!=null) this.seek(target.at-this.track.startTime);
    this.play(!target && !g.reduceMotion.matches);
    $('replay-play').focus({preventScroll:true});
  }

  clipIndex(track) {
    return track===this.tape ? 0 : track===this.tape.highlight ? 1 : 2;
  }

  switchTrack(choice) {
    if(!this.world) return;
    const tracks=[this.tape,this.tape.highlight,this.tape.contact];
    const current=this.clipIndex(this.track);
    let next;
    if(choice===undefined) next=tracks[(current+1)%3] || tracks[(current+2)%3];
    else next=tracks[choice==='contact'?2:Number(choice)];
    if(!next || this.track===next) return;
    const resume=this.playing;
    this.positions[current]=this.offset>=this.track.duration ? 0 : this.offset;
    this.release();
    this.selectTrack(next);
    if(resume) this.play(true);
  }

  selectTrack(tape) {
    // The same world and actor clones can sample either clip. Keep
    // independent playheads and discard pending sound from the old one.
    this.track=this.world.tape=this.audio.tape=tape;
    const index=this.clipIndex(tape);
    $('replay-end').setAttribute('aria-pressed',String(index===0));
    $('replay-highlight').setAttribute('aria-pressed',String(index===1));
    $('replay-contact').setAttribute('aria-pressed',String(index===2));
    this.scrub.max=String(tape.duration);
    const throws=this.throws=new ThrowTrack(tape);
    this.shots=recordedShots(tape);
    if(!this.shots.length && document.activeElement===this.shotButton) $('replay-play').focus({preventScroll:true});
    this.shotButton.hidden=!this.shots.length;
    if(this.orbit.inspect && !this.shots.length) this.inspectShots(false);
    else this.timeline();
    this.flightButton.hidden=!throws.entries.length;
    if(this.orbit.throws) this.view(!!throws.entries.length,null,!!throws.entries.length);
    this.seek(this.positions[index]);
    const hit=this.attacker();
    this.rivalButton.hidden=!hit;
    $('replay-tools').hidden=this.allyButton.hidden && !hit && !throws.entries.length && $('replay-clips').hidden;
    if(this.rival) this.view(!!hit,hit);
  }

  timeline() {
    const tape=this.track;
    const marks=$('replay-marks');
    marks.replaceChildren();
    this.pick=this.recent=this.mark=null;
    this.groups=this.orbit.inspect ? new Map() : groupEvents(tape,this.orbit.ally);
    this.points=[];
    this.symbols=new Map();
    if(this.orbit.inspect) {
      for(const shot of this.shots) {
        const point=shot.time-tape.startTime;
        this.points.push(point);
        const mark=document.createElement('i');
        mark.className='round '+(shot.zone ? shot.result : 'miss');
        mark.style.left=(100*point/tape.duration)+'%';
        marks.appendChild(mark);
        this.symbols.set(shot,mark);
      }
      return;
    }
    for(const [time,events] of this.groups) {
      const point=time-tape.startTime;
      this.points.push(point);
      for(const event of events) {
        const mark=document.createElement('i');
        mark.className=bookmark(event,this.orbit.ally);
        mark.style.left=(100*point/tape.duration)+'%';
        marks.appendChild(mark);
        this.symbols.set(event,mark);
      }
    }
    for(const item of this.throws.entries) {
      const mark=item.mark=document.createElement('i');
      mark.className='flight '+item.type;
      mark.style.left=(100*(item.from-tape.startTime)/tape.duration)+'%';
      marks.appendChild(mark);
    }
  }

  close() {
    if(!this.world) return;
    const g=this.game;
    this.world.close();
    this.incoming.reset();
    this.stepDial.hidden=true;
    this.blasts.clear();
    showHit(g.ui.reticle.feedback,null);
    this.world=null;
    this.shots=null;
    this.orbit.inspect=false;
    this.shotButton.setAttribute('aria-pressed','false');
    $('replay-impact').hidden=true;
    this.track=this.audio.tape=this.tape;
    this.view(false);
    this.throws=null;
    this.activeMark=null;
    this.mark=this.pick=this.recent=this.groups=this.symbols=null;
    this.cycleButton.hidden=true;
    $('replay-marks').replaceChildren();
    this.panel.hidden=true;
    this.score.hidden=true;
    $('replay-task').hidden=true;
    this.lens.width=this.lens.height=1;
    this.play(false);
    g.state=this.state;
    g.last=-1; g.dirty=true;
    g.ui.showEnd(g.state==='won');
    let button=$('btn-review');
    if(this.split!=null) {
      button=$('range-splits').querySelector('[data-split="'+this.split+'"]:enabled') || button;
      this.split=null;
    }
    if(this.selected || this.rosterSlot) {
      g.ui.showBoard(true);
      const rangeButton=this.aimMoment ? '[data-aim-step]' :
        this.flightMark==null ? '.shot-review' : '[data-flight-mark="'+this.flightMark+'"]';
      const selector=g.rangeMode ? rangeButton : this.rosterSlot ? '[data-ally="'+this.rosterSlot+'"]' :
        '[data-opponent="'+this.selected.opponent+'"]';
      this.selected=null;
      this.rosterSlot=null;
      this.flightMark=null;
      this.aimMoment=null;
      button=$('end-board').querySelector(selector) || $('btn-board');
    }
    if(g.input.pad.active) g.input.pad.menu.enter('result',button);
    else {
      button.focus({preventScroll:true});
      button.scrollIntoView({block:'nearest',inline:'nearest'});
    }
  }

  allyLabel() {
    const g=this.game,slot=this.orbit.ally;
    const key=g.input.pad.active?'L3':'Q';
    const status=slot ? g.translate('review.watchAlly',{n:slot,name:g.signal.allies[slot-1].name})+'. ' : '';
    this.allyButton.title=status+g.translate('review.allyHint')+' ('+key+')';
    this.allyButton.setAttribute('aria-label',this.allyButton.title);
    this.allyButton.querySelector('kbd').textContent=key;
  }

  syncControls() {
    const g=this.game, tr=g.translate, pad=g.input.pad.active;
    $('replay-view').title=tr('review.follow')+(pad?'':' (V)');
    this.rivalButton.title=tr('review.rivalHint')+(pad?'':' (R)');
    this.rivalButton.setAttribute('aria-label',this.rivalButton.title);
    this.allyLabel();
    const shortcut=pad?'RT':'G';
    this.flightButton.title=tr('review.flyHint')+' ('+shortcut+')';
    this.flightButton.setAttribute('aria-label',this.flightButton.title);
    this.flightButton.querySelector('kbd').textContent=shortcut;
    const inspect=pad?'LT+X':'F';
    this.shotButton.title=tr('shot.hint')+' ('+inspect+')';
    this.shotButton.setAttribute('aria-label',this.shotButton.title);
    this.shotButton.querySelector('kbd').textContent=inspect;
    this.jumpLabels();
    $('replay-play').textContent=tr(this.playing?'review.pause':'review.play');
    $('replay-swap').textContent=pad?'↑':'H';
    this.padHint();
  }

  padHint() {
    const pad=$('replay-pad');
    pad.hidden=!this.game.input.pad.active;
    pad.textContent=pad.hidden?'':this.game.translate(this.orbit.inspect ? 'shot.pad' : 'review.pad');
  }

  play(on,{ended=false}={}) {
    if(on && this.orbit.inspect) this.inspectShots(false);
    if(!on && !ended) this.audio.cut();
    if(this.playing!==on) this.game.dirty=true;
    this.playing=on;
    this.starting=on;
    this.game.last=-1;
    $('replay-play').textContent=this.game.translate(on?'review.pause':'review.play');
  }

  toggle() {
    if(this.orbit.inspect) this.inspectShots(false);
    if(this.offset>=this.track.duration) this.seek(0);
    this.play(!this.playing);
  }

  setSpeed(rate) {
    this.speed=rate;
    const button=$('replay-rate');
    button.textContent=rate+'×';
    button.setAttribute('aria-pressed',String(rate===.5));
    button.setAttribute('aria-label',this.game.translate('review.slow'));
  }

  seek(offset) {
    this.play(false);
    this.pick=this.recent=null;
    if(this.orbit.inspect)
      offset=nearestShot(this.shots,this.track.startTime+offset).time-this.track.startTime;
    this.offset=Math.max(0,Math.min(offset,this.track.duration));
    this.audio.seek(this.track.startTime+this.offset);
    this.nav();
    this.game.dirty=true;
  }

  nav() {
    if(this.orbit.throws) {
      const time=this.track.startTime+this.offset;
      this.prev.disabled=!this.throws.step(time,-1);
      this.next.disabled=!this.throws.step(time,1);
      return;
    }
    this.prev.disabled=!this.points.length || this.points[0]>=this.offset-.001;
    this.next.disabled=!this.points.length || this.points.at(-1)<=this.offset+.001;
  }

  jump(sign) {
    if(this.orbit.throws) return this.watchThrow(this.throws.step(this.track.startTime+this.offset,sign));
    const i=sign>0 ? this.points.find(t=>t>this.offset+.001)
      : this.points.findLast(t=>t<this.offset-.001);
    if(i==null) return;
    this.seek(i);
    // Free scrubbing stays with the same person. Explicit jumps can
    // switch the camera to another observer or attacker.
    if(this.rival) {
      const hit=this.attacker();
      if(hit && Math.abs(hit.time-this.track.startTime-i)<.001) this.followRival(hit);
    }
  }

  followRival(item) {
    const slot=observerSlot(item);
    if(slot<0) return;
    if(this.orbit.shooter!==slot) this.view(true,item);
    else this.rival=item;
  }

  // A report link owns the focus to restore on exit. Browsing other
  // events at that instant must never replace the original link.
  cycleEvent(step) {
    if(!this.world || !this.recent || this.orbit.throws) return false;
    return this.selectEvent(nextEvent(this.groups.get(this.recent.time),this.recent,step));
  }

  selectEvent(item) {
    if(!item) return false;
    this.seek(item.time-this.track.startTime);
    this.pick=this.recent=item;
    if(this.rival) this.followRival(item);
    return true;
  }

  showEvent(event) {
    const g=this.game,tr=g.translate,btn=this.cycleButton;
    const group=event && this.groups.get(event.time);
    const index=group?.indexOf(event)??-1;
    this.recent=event;
    const current=this.orbit.throws ? null : this.symbols.get(event)??null;
    if(this.mark!==current) {
      this.mark?.classList.remove('current');
      this.mark=current;
      this.mark?.classList.add('current');
    }
    const detail=this.orbit.inspect && event ? shotDetails(event,tr) :
      (this.playing && event?.kind!=='notice') || g.rangeMode ? '' : hitDetails(event,tr);
    g.ui.text('reviewDetail',$('replay-detail'),detail);
    const shared=index>=0 && group.length>1 && !this.orbit.throws;
    if(!shared && document.activeElement===btn) $('replay-play').focus({preventScroll:true});
    btn.hidden=!shared;
    if(!shared) return detail;
    const key=g.input.pad.active?'LT+RB':'E';
    const label=tr('review.cycle',{n:index+1,total:group.length})+' ('+key+')';
    if(btn.title!==label) {
      btn.title=label;
      btn.setAttribute('aria-label',label);
      btn.querySelector('kbd').textContent=key;
      btn.querySelector('span').textContent=(index+1)+'/'+group.length;
    }
    return detail ? detail+', '+label : label;
  }

  key(e,code) {
    if(e.altKey || e.ctrlKey || e.metaKey) return;
    if(code==='Tab') {
      const controls=[...this.panel.querySelectorAll('button:enabled,input:enabled')].filter(el=>el.getClientRects().length);
      const i=controls.indexOf(document.activeElement);
      controls[i<0 ? 0 : (i+controls.length+(e.shiftKey?-1:1))%controls.length]?.focus({preventScroll:true});
    } else if(code==='Escape') this.close();
    else if(code==='KeyH') { if(!e.repeat) this.switchTrack(); }
    else if(code==='KeyM') { if(!e.repeat) this.game.ui.toggleAudio(); }
    else if(code==='KeyV') { if(!e.repeat) this.toggleFollow(); }
    else if(code==='KeyR') { if(!e.repeat) this.toggleRival(); }
    else if(code==='KeyG') { if(!e.repeat) this.toggleFlight(); }
    else if(code==='KeyF') { if(!e.repeat) this.toggleShots(); }
    else if(code==='KeyQ' && this.game.signalMode) { if(!e.repeat) this.cycleAlly(); }
    else if(code==='KeyE') { if(!e.repeat) this.cycleEvent(e.shiftKey?-1:1); }
    else if(code==='ArrowUp' || code==='ArrowDown') this.jump(code==='ArrowUp'?-1:1);
    else if(code==='ArrowLeft' || code==='ArrowRight') {
      const dir=code==='ArrowLeft'?-1:1;
      if(this.orbit.inspect) this.jump(dir);
      else this.seek(this.offset+dir*(e.shiftKey ? .05 : .5));
    }
    else if(code==='Home') this.seek(0);
    else if(code==='End') this.seek(this.track.duration);
    else if(code==='Space' && !e.target.closest?.('#replay button')) {
      if(!e.repeat) this.toggle();
    } else return;
    e.preventDefault();
  }

  update(now,quality) {
    const g=this.game;
    // A paused replay also responds to mute and device changes.
    const stepsOn=g.ui.steps.enabled(g);
    if(stepsOn!==this.stepsOn) { this.stepsOn=stepsOn; g.dirty=true; }
    if(!g.dirty && !this.playing) return;
    const dt=g.frameDelta(now,quality==='high' ? 60 : 30);
    if(dt<0 && !g.dirty) return;
    if(this.playing && dt>0) {
      // Shader setup and presentation can both stall the first callback.
      // Advance by at most one 20 Hz pose before following the normal clock.
      const elapsed=this.starting ? Math.min(dt,.05) : dt;
      this.starting=false;
      this.offset=Math.min(this.track.duration,this.offset+elapsed*this.speed);
    }
    const frame=this.world.render(this.offset,quality,this.orbit);
    if(this.playing) {
      this.audio.advance(frame.time,this.world.view,this.world.following,this.world.collision,this.world.chase);
      // A final shot can be recorded on the very last pose. Let the
      // sound decay when the clock stops. User actions still cut it.
      if(this.offset>=this.track.duration) this.play(false,{ended:true});
    }
    this.readout(frame);
    g.dirty=false;
  }

  showScore(score) {
    const {ui,translate:tr}=this.game;
    const time=signalClock(score,tr),control=signalControl(score,tr,true);
    showSignalPoints(ui,score,'replay');
    ui.text('reviewClock',$('replay-clock'),time);
    ui.text('reviewOwner',$('replay-owner'),control);
    ui.style('reviewTint',this.score,'--control',TINT[score.owner]);
    ui.cls('reviewUrgent',this.score,'urgent',score.seconds<=6 || score.overtime);
    const label=tr('signal.us')+' '+score.home+', '+tr('signal.them')+' '+score.away+', '+time+', '+control+
      (score.overtime?'':', '+tr('signal.nextPoint')+' '+pointProgress(score,tr));
    if(this.score.getAttribute('aria-label')!==label) this.score.setAttribute('aria-label',label);
    return label;
  }

  readout(frame) {
    const {a,time}=frame;
    const g=this.game, tr=g.translate;
    const follow=this.world.following, scope=follow ? 0 : a.scope;
    const site=$('replay-site');
    let status=a.score?', '+this.showScore(a.score):'';
    if(a.mission) {
      const task=a.mission,phase=tr('rescue.'+task.phase,task),progress=task.percent ? task.percent+'%' : '';
      g.ui.text('reviewPhase',$('replay-phase'),phase);
      g.ui.text('reviewProgress',$('replay-progress'),progress);
      status=', '+phase+(progress?' '+progress:'');
    }
    let hint=this.orbit.enabled ? tr(follow?'review.orbit':'review.tight') :
      a.score ? g.zone(g.signal.beacons[a.score.leg]) : g.levelTitle;
    if(this.rival) hint=follow ? [this.rival.name,this.rival.weapon].filter(Boolean).join(' · ') : tr('review.self');
    const slot=follow ? this.orbit.ally : 0,ally=a.allies?.[slot-1];
    if(this.orbit.ally && !follow) hint=tr('review.self');
    if(ally) {
      hint=slot+' · '+g.signal.allies[slot-1].name;
      status+=', '+hint;
    }
    const shot=this.world.projectile;
    if(this.orbit.throws) {
      if(shot && follow) {
        const list=this.throws.entries;
        hint=(shot.flight.thrower || tr('you'))+' · '+tr(shot.flight.training?'drill.item':'throw.'+shot.type)+' · '+(list.indexOf(shot)+1)+'/'+list.length;
        status+=', '+hint;
      } else hint=tr('review.self');
    }
    if(this.activeMark!==shot?.mark) {
      this.activeMark?.classList.remove('active');
      this.activeMark=shot?.mark;
      this.activeMark?.classList.add('active');
    }
    if(site.textContent!==hint) site.textContent=hint;
    if(scope>0 && (this.lens.width!==g.ui.el.scope.width || this.lens.height!==g.ui.el.scope.height)) g.ui.drawScope(this.lens);
    this.lens.style.opacity=String(scope);
    const trigger=this.world.shot;
    g.ui.reticle.review(frame,follow || (!a.alive && !trigger),!!trigger);
    markShot($('replay-impact'),!follow && trigger,this.world.view);
    this.nav();
    const clock=(trigger ? this.offset.toFixed(2) : label(this.offset))+' / '+label(this.track.duration);
    this.scrub.value=String(this.offset);
    $('replay-time').textContent=clock;
    let recent=null,hp=null,wound=null;
    for(let i=this.track.events.length-1;i>=0;i--) {
      const e=this.track.events[i];
      if(e.time>time+1e-7) continue;
      if(e.time<this.track.startTime || time-e.time>1.15) break;
      if(e.kind==='hurt' && e.time>a.time && hp===null) hp=e.hp;
      if(slot && e.ally===slot && e.action==='hurt' && e.time>a.time && !wound) wound=e;
      if(bookmark(e,slot) && (!recent || (e===this.selected && time-e.time<1e-6) ||
          (recent.kind==='notice' && e.kind!=='notice' && e.time===recent.time))) recent=e;
    }
    if(this.pick && this.pick.time===recent?.time && bookmark(this.pick,slot)) recent=this.pick;
    if(this.orbit.inspect) recent=trigger;
    const detail=this.showEvent(recent);
    const note=$('replay-event');
    const event=recent && bookmark(recent,slot);
    const flag=event==='objective';
    note.dataset.notice=recent?.kind==='notice' ? event : '';
    note.dataset.objective=String(flag);
    note.dataset.incoming=String(g.rangeMode ? event==='miss' : event==='hurt');
    const steps=g.ui.steps;
    const active=this.stepsOn && !this.orbit.enabled && !follow && a.alive && (hp??a.hp)>0;
    steps.drawReview(this.stepDial,active ? steps.review(this.track.footsteps,time,a.life,
      this.stepDial.width/2,this.world.view.rotation.y) : [],tr);
    const range=recent?.range!=null && recent.kind!=='notice' ? ' · '+recent.range+' m' : '';
    let text='',vitals='';
    if(g.rangeMode) {
      // Score the exact shot even if its bookmark falls between poses.
      const points=recent && recent.time>a.time ? recent.points : a.rangePoints;
      vitals=tr('range.score',{points});
      if(g.throwDrill) {
        if(recent && (!shot || shot.flight.shot===recent.shot)) {
          const s=g.range.samples[recent.shot];
          text=tr('drill.n',{n:recent.shot+1})+' · '+tr(recent.result)+' · '+(s.above||s.distance).toFixed(2)+' m';
        } else if(shot && follow) {
          const age=Math.max(0,Math.min(time,shot.stop)-shot.launch);
          const n=shot.flight.bounces.findLastIndex(p=>p.age<=age+1e-9)+1;
          text=tr('review.bounces',{n,time:flightSeconds(age)});
        }
      } else if(this.aimMoment && !this.playing && Math.abs(time-this.aimMoment.at)<1e-6 &&
          time<this.selected.time-1e-7) {
        const m=this.aimMoment;
        text=[tr('group.shot',{n:this.selected.shot+1}),m.gap,tr('group.aim')+' '+m.distance].join(' · ');
        note.dataset.incoming='false';
      } else if(recent) text=tr('group.shot',{n:recent.shot+1})+' · '+tr(recent.result)+range;
    } else {
      if(trigger) text=shotLabel(trigger,tr);
      else if(recent) {
        const key=flag ? recent.key : event==='back' ? 'review.backIn' : 'review.'+event;
        text=tr(key,recent.value===0 ? {...recent,value:'<1'} : recent);
        if(!flag) text+=range+(recent.through?' · '+tr('review.through'):'');
      }
      if(ally) {
        vitals=signalVitals(ally,time-a.time,wound?.hp,tr);
        if(!text && ally.order && ally.hp) text=tr(ally.staged?'review.staged':'review.dispatch',{tag:ally.order});
        if(!text && ally.here) text=tr('board.here',{tag:ally.here});
      } else {
        const prefix=(this.rival || shot) && follow ? tr('you')+' · ' : '';
        vitals=prefix+(a.score ? signalVitals(a,time-a.time,hp,tr) : (hp??a.hp)+' HP');
      }
      if(follow || !a.alive || (hp??a.hp)<=0) this.blasts.clear();
      else this.blasts.review(this.world);
      if((ally || this.rival || shot) && follow) {
        if(!this.incoming.root.hidden) this.incoming.reset();
      } else this.incoming.draw(time,this.world.view.rotation.y,this.track.events);
      if(shot && follow && !recent) {
        const age=Math.max(0,Math.min(time,shot.stop)-shot.launch);
        const n=shot.flight.bounces.findLastIndex(p=>p.age<=age+1e-9)+1;
        text=shot.flight.sunk && time>=shot.launch+shot.flight.end-1e-7 ? tr('throw.water') :
          tr('review.bounces',{n,time:age.toFixed(1)});
      }
    }
    if(note.textContent!==text) note.textContent=text;
    const health=$('replay-vitals');
    if(health.textContent!==vitals) health.textContent=vitals;
    this.scrub.setAttribute('aria-valuetext',[clock+status,a.score&&vitals,text,detail].filter(Boolean).join(', '));
  }
}
