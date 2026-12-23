import { Vector3 } from 'three';
import { RANGE, RangeRound, ThrowRound } from './range-rules.js';
import { RangeField } from './range-field.js';
import { ThrowField } from './throw-field.js';
import { renderGroup } from './range-report.js';
import { renderLandings, landingLabel } from './throw-report.js';

export class ShootingRange {
  constructor(game) {
    this.game=game;
    this.screen=new Vector3();
    this.sight=new Vector3();
    this.records={};
    try {
      const saved=JSON.parse(localStorage.getItem('midnight-port.range'));
      if(saved && typeof saved==='object' && !Array.isArray(saved)) this.records=saved;
    } catch { /* Practice also works without browser storage. */ }
  }

  get key() { return (this.game.throwDrill?'throw/':'')+this.game.scoreKey; }
  get best() {
    const points=this.records[this.key];
    return Number.isSafeInteger(points) && points>0 ? points : 0;
  }

  get field() { return this.game.throwDrill ? this.rings : this.plates; }
  ensureField() {
    if(this.game.throwDrill) return this.rings??=new ThrowField(this.game);
    return this.plates??=new RangeField(this.game);
  }

  start() {
    const g=this.game;
    const Round=g.throwDrill ? ThrowRound : RangeRound;
    this.round=new Round(g.map.key,g.difficulty);
    this.samples=[];
    this.selection={slot:'',shot:null};
    this.ensureField().reset(g.map.key,this.round);
    this.record=false;
    this.noticeUntil=0;
  }

  stop() {
    if(this.field) this.field.root.visible=false;
    if(this.rings) this.rings.trace.mesh.visible=false;
    this.round=null;
    this.samples=null;
    this.selection=null;
  }

  tick(elapsed,dt) {
    const r=this.round;
    if(!r.started) return;
    r.advance(elapsed,dt);
    this.game.elapsed=r.clock??r.elapsed;
    this.field.update(r);
    if(r.finished??!r.remaining) this.game.finish();
  }

  land(gr) {
    const g=this.game,r=this.round;
    const s=r.settle(gr,gr.flight.bounces.length);
    if(!s) return;
    s.result=s.value===3 ? 'range.center' : s.value ? 'range.outer' : gr.dead ? 'throw.water' : 'range.miss';
    gr.flight.shot=this.samples.length;
    this.samples.push(s);
    g.replay.tape.event(g.time,s.value?'hit':'miss',{
      shot:gr.flight.shot,value:s.value,points:r.points,result:s.result,windup:s.start,
    });
    this.field.update(r);
    this.noticeUntil=r.elapsed+1.45;
    if(s.value) {
      g.stats.hits++;
      g.ui.hitmarker(false,s.value===3);
      g.sound.hitmarker(false,s.value===3);
    } else g.ui.clearHit();
  }

  // Called after the preview has sampled the current camera, including
  // its last input delta. Never show the previous ring's prediction.
  landingGuide(guide) {
    const g=this.game,r=this.round,tr=g.translate,ui=g.ui;
    const el=ui.$('landing-guide');
    const preview=guide.mesh.visible && guide.grade;
    const sample=preview || (!r.attempt && r.elapsed<this.noticeUntil && r.last);
    el.hidden=!sample;
    if(!sample) return;
    const value=(preview?tr('drill.preview'):tr(sample.result))+' · '+landingLabel(sample,tr);
    ui.text('landing',el,value);
    ui.cls('landingHit',el,'hit',!!sample.value);
  }

  raycast(x,y,z,vx,vy,vz,limit) {
    const plate=this.round.raycast(x,y,z,vx,vy,vz,limit);
    return this.field.hardware(x,y,z,vx,vy,vz,plate?.t??limit) || plate;
  }

  shot(hit,{x,y,z},vx,vy,vz,limit) {
    const g=this.game, r=this.round;
    const frame=!!hit?.normal;
    if(frame) {
      const {point:p,normal:n}=hit;
      g.fx.impact(p.x,p.y,p.z,n.x,n.y,n.z,{mat:'metal'},false);
      hit=null;
    }
    const dark=!!hit && hit.lane!==r.active;
    // Capture the sight before recoil, the target handoff and the next
    // slide update. Only actual rays that reached this plane get a mark.
    const targetAtShot=r.targets[r.active],dir=g.camera.getWorldDirection(this.sight);
    const aim=r.project(targetAtShot,x,y,z,dir.x,dir.y,dir.z,420);
    const point=dark || frame ? null : hit || r.project(targetAtShot,x,y,z,vx,vy,vz,limit);
    const lane=r.active,shot=this.samples.length,value=r.shoot(hit);
    const result=value===3 ? 'range.center' : value ? 'range.outer' :
      dark ? 'range.dark' : frame ? 'range.frame' : 'range.miss';
    const {player:p,weapons:w}=g;
    const stance=!p.body.onGround ? 'air' : p.speed>.5 ? p.crouching ? 'slow' : 'move' : p.crouching ? 'crouch' : 'stand';
    const view=w.ads>=.999 ? 'ads' : w.ads<=.001 ? 'hip' : 'transition';
    const burst=w.current==='ar' ? w.burst+1 : 0;
    this.samples.push({slot:w.current,point,aim,stance,view,burst,dark,value,lane,at:r.elapsed,result});
    g.replay.tape.event(g.time,value?'hit':'miss',{
      shot,value,points:r.points,result,range:hit ? Math.round(hit.t) : null,
    });
    // A rifle can hit a bullseye and miss twice within a single marker's
    // lifetime. Each practice shot should show only its own result.
    if(!value) g.ui.clearHit();
    if(!hit) { this.noticeUntil=0; return; }
    const {dx,dz}=r.line, target=r.targets[hit.lane];
    g.fx.impact(target.x-dz*hit.side,target.y+hit.height,target.z+dx*hit.side,
      -dx,0,-dz,{mat:'metal'},false);
    this.field.strike(hit,r.elapsed);
    this.field.update(r);
    this.notice=result;
    this.noticeUntil=r.elapsed+.62;
    if(!value) return;
    g.stats.hits++;
    g.ui.hitmarker(false,hit.bull);
    g.sound.hitmarker(false,hit.bull);
  }

  finish() {
    if(this.round.points<=this.best) return;
    this.record=true;
    this.records[this.key]=this.round.points;
    try { localStorage.setItem('midnight-port.range',JSON.stringify(this.records)); }
    catch { /* Keep the record for this session. */ }
  }

  plot(plot) {
    const r=this.round, p=r.targets[r.active];
    plot.route([p],'#ffd27c');
    plot.pin(p,String(p.lane+1),'#ffd27c',14,true);
  }

  showHud(ui) {
    const g=this.game, tr=g.translate, r=this.round;
    const p=r.targets[r.active], eye=g.camera.position;
    const meters=Math.round(eye.distanceTo(p));
    ui.text('rScore',ui.el.objLevel,tr('range.score',r));
    ui.text('rTime',ui.el.timer,(Math.ceil(r.remaining*10-1e-7)/10).toFixed(1)+'s');
    ui.cls('rLast',ui.el.timer,'late',r.remaining<=5);
    const task=g.throwDrill ? (r.attempt ? r.remaining?'drill.flight':'drill.last' :
      !r.started ? 'drill.ready' : r.elapsed<this.noticeUntil ? r.last.result : p.soft ? 'drill.near' : 'drill.far') :
      r.started?'range.streak':'range.ready';
    ui.text('task',ui.$('obj-task'),tr(task,r));
    ui.text('objc',ui.el.objCount,'◎ '+(p.lane+1)+' · '+meters+' m');
    ui.style('objf',ui.el.objFill,'transform','scaleX('+(r.remaining/RANGE.seconds).toFixed(3)+')');
    const cue=ui.$('range-cue');
    cue.hidden=g.throwDrill || r.elapsed>=this.noticeUntil;
    if(!cue.hidden) ui.text('rCue',cue,tr(this.notice));

    // An edge cue only when the next plate is outside the screen or scope.
    // It never moves the camera or changes the actual aim.
    const dir=ui.$('range-direction'), v=this.screen.copy(p);
    g.camera.worldToLocal(v);
    const x=v.x,y=-v.y,z=-v.z;
    const {elements:m}=g.camera.projectionMatrix;
    const zoomed=g.weapons.scopeK>.5;
    const clipped=zoomed ? Math.hypot(x,y)*m[5]>z*.89*Math.min(1,g.camera.aspect)
      : Math.abs(x)*m[0]>z*.96 || Math.abs(y)*m[5]>z*.96;
    dir.hidden=!clipped;
    if(clipped) {
      const angle=z<=0 ? (x<0 ? -1 : 1)*Math.PI/2 : Math.atan2(x,-y);
      ui.style('rDir',dir,'transform','rotate('+angle.toFixed(3)+'rad)');
    }
  }

  brief(ui) {
    const g=this.game, tr=g.translate, brief=ui.$('mission-brief');
    const prefix=g.throwDrill?'drill.':'range.';
    ui.$('mission-meta').textContent=tr(prefix+'meta');
    brief.textContent=tr(prefix+'brief');
    const badge=document.createElement('small');
    badge.textContent=tr(prefix+'gear')+(this.best?' · '+tr('range.best',{points:this.best}):'');
    brief.appendChild(badge);
  }

  report(board) {
    const render=this.game.throwDrill?renderLandings:renderGroup;
    render(board,this.samples,this.game.translate,this.game.replay,this.selection,this.round);
  }

  result(ui) {
    const g=this.game, tr=g.translate, r=this.round;
    ui.$('end-title').textContent=tr(g.throwDrill?'drill.complete':'range.complete');
    ui.$('end-sub').textContent=tr('range.score',r);
    ui.$('st-kills').textContent=String(r.hits);
    ui.$('st-hs').textContent=String(r.bulls);
    ui.$('st-cash').textContent=String(r.longest);
    ui.$('st-dmg').textContent=String(g.stats.shots);
    ui.$('end-note').textContent=tr('range.split',{outer:r.hits-r.bulls,bulls:r.bulls});
    ui.$('end-next').textContent=tr(this.record?'range.record':'range.best',{points:this.best});
    ui.$('btn-next').textContent=tr('range.again');
  }
}
