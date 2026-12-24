import { Vector3 } from 'three';
import { firingPose } from './handling.js';
import { RANGE, RangeRound, ThrowRound, spreadFootprint } from './range-rules.js';
import { RangeField } from './range-field.js';
import { ThrowField } from './throw-field.js';
import { RangeRecords, scoreAt } from './range-pace.js';
import { renderGroup, renderSplits, signedPoints } from './range-report.js';
import { renderLandings, landingLabel } from './throw-report.js';

export class ShootingRange {
  constructor(game,kit) {
    this.game=game;
    this.kit=kit;
    this.screen=new Vector3();
    this.sight=new Vector3();
    this.book=new RangeRecords();
  }

  get key() { return (this.game.throwDrill?'throw/':'')+this.game.scoreKey; }
  get records() { return this.book.scores; }
  get best() { return this.book.values[this.key]?.points||0; }
  get record() { return !!this.round?.record && this.round.points===this.best; }

  get field() { return this.game.throwDrill ? this.rings : this.plates; }
  ensureField() {
    if(this.game.throwDrill) return this.rings??=new ThrowField(this.game);
    return this.plates??=new RangeField(this.game,this.kit);
  }

  start() {
    const g=this.game;
    const Round=g.throwDrill ? ThrowRound : RangeRound;
    this.round=new Round(g.map.key,g.difficulty);
    this.previous=this.book.snapshot(this.key);
    this.samples=[];
    this.selection={slot:'',shot:null};
    this.ensureField().reset(g.map.key,this.round);
    this.noticeUntil=0;
  }

  stop() {
    if(this.field) this.field.root.visible=false;
    if(this.rings) this.rings.trace.mesh.visible=false;
    if(this.round) {
      this.game.ui.$('range-pace').hidden=true;
      const splits=this.game.ui.$('range-splits');
      splits.hidden=true;
      splits.replaceChildren();
    }
    this.previous=null;
    this.round=null;
    this.samples=null;
    this.selection=null;
  }

  tick(elapsed,dt) {
    const r=this.round;
    if(!r.started) return;
    r.advance(elapsed,dt);
    this.game.elapsed=r.scoreTime;
    this.field.update(r);
    if(r.finished??!r.remaining) this.game.finish();
  }

  beginThrow(soft) {
    // Snapshot the displayed guide before the wind-up. The release
    // still uses the actual stance and aim to determine the score.
    const g=this.game,{mesh,end,grade}=g.grenades.guide;
    const preview=g.input.ads && mesh.visible && grade ? {x:end.x,z:end.z,value:grade.value} : null;
    return this.round?.begin(soft,preview);
  }

  land(gr) {
    const g=this.game,r=this.round;
    const s=r.settle(gr,gr.flight.bounces.length);
    if(!s) return;
    s.result=s.value===3 ? 'range.center' : s.value ? 'range.outer' :
      gr.dead ? 'throw.water' : s.above ? 'drill.high' : 'range.miss';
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
    let title=tr(preview?'drill.preview':sample.result);
    if(preview && sample.value) title+=' +'+sample.value;
    if(preview && sample.above) title+=' · '+tr('drill.high');
    const value=title+' · '+landingLabel(sample,tr);
    ui.text('landing',el,value);
    ui.cls('landingHit',el,'hit',!!sample.value);
  }

  raycast(x,y,z,vx,vy,vz,limit) {
    const plate=this.round.raycast(x,y,z,vx,vy,vz,limit);
    return this.field.hardware(x,y,z,vx,vy,vz,plate?.t??limit) || plate;
  }

  shot(hit,{x,y,z},vx,vy,vz,limit,slope) {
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
    const spread=point ? spreadFootprint(aim,r.line,dir,slope) : null;
    const lane=r.active,shot=this.samples.length,value=r.shoot(hit);
    const result=value===3 ? 'range.center' : value ? 'range.outer' :
      dark ? 'range.dark' : frame ? 'range.frame' : 'range.miss';
    this.samples.push({slot:g.weapons.current,point,aim,spread,...firingPose(g),dark,value,lane,at:r.elapsed,result});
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
    this.book.finish(this.key,this.round);
  }

  plot(plot) {
    const r=this.round, p=r.targets[r.active];
    plot.route([p],'#ffd27c');
    plot.pin(p,String(p.lane+1),'#ffd27c',14,true);
  }

  get comparison() {
    const r=this.round;
    if(!this.previous || !r.started || (!r.remaining && r.attempt)) return null;
    return scoreAt(this.previous,r.scoreTime);
  }

  paceHelp() {
    const tr=this.game.translate,points=this.comparison;
    if(points!=null) return tr('range.sameTime',{points,s:this.round.scoreTime.toFixed(1)});
    return tr(this.best && !this.previous ? 'range.matchBest' : 'range.splitHint');
  }

  showHud(ui) {
    const g=this.game, tr=g.translate, r=this.round;
    const p=r.targets[r.active], eye=g.camera.position;
    const meters=Math.round(eye.distanceTo(p));
    ui.text('rScore',ui.el.objLevel,tr('range.score',r));
    const pace=ui.$('range-pace'),target=this.comparison;
    pace.hidden=target==null;
    if(!pace.hidden) {
      const delta=r.points-target;
      ui.text('rPace',pace.lastElementChild,signedPoints(delta));
      ui.cls('rAhead',pace,'ahead',delta>0);
      ui.cls('rBehind',pace,'behind',delta<0);
    }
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
    ui.showMatchRecord();
    renderSplits(ui.$('range-splits'),r,this.previous,tr,g.replay);
    ui.$('btn-next').textContent=tr('range.again');
  }
}
