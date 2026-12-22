import { ReplayTape } from './replay-tape.js';
import { ReplayWorld } from './replay-world.js';

const $=id=>document.getElementById(id);
const label=t=>t.toFixed(1)+'s';

export class RoundReplay {
  constructor(game) {
    this.game=game;
    this.tape=new ReplayTape();
    this.panel=$('replay');
    this.scrub=$('replay-scrub');
    this.lens=$('replay-lens');
    $('btn-review').addEventListener('click',()=>this.open());
    $('replay-back').addEventListener('click',()=>this.close());
    $('replay-play').addEventListener('click',()=>this.toggle());
    this.prev=$('replay-prev');
    this.next=$('replay-next');
    this.prev.addEventListener('click',()=>this.jump(-1));
    this.next.addEventListener('click',()=>this.jump(1));
    $('replay-rate').addEventListener('click',()=>this.setSpeed(this.speed===1 ? .5 : 1));
    this.scrub.addEventListener('input',()=>this.seek(Number(this.scrub.value)));
    this.scrub.addEventListener('pointerdown',()=>this.play(false));
  }

  open() {
    const g=this.game, tape=this.tape, tr=g.translate;
    if(!['dead','won'].includes(g.state) || g.contextLost || tape.duration<.5 || tape.recording) return;
    this.state=g.state;
    this.world=new ReplayWorld(g,tape);
    g.state='replay';
    g.ui.hide('end');
    this.panel.hidden=false;
    this.scrub.max=String(tape.duration);
    this.scrub.setAttribute('aria-label',tr('review.seek'));
    this.prev.setAttribute('aria-label',this.prev.title=tr('review.prev'));
    this.next.setAttribute('aria-label',this.next.title=tr('review.next'));
    $('replay-site').textContent=g.levelTitle;
    const marks=$('replay-marks');
    marks.replaceChildren();
    this.points=[];
    for(const event of tape.events) {
      if(event.time<tape.startTime || !['hit','kill','hurt'].includes(event.kind)) continue;
      const point=event.time-tape.startTime;
      if(point!==this.points.at(-1)) this.points.push(point);
      const mark=document.createElement('i');
      mark.className=event.kind;
      mark.style.left=(100*(event.time-tape.startTime)/tape.duration)+'%';
      marks.appendChild(mark);
    }
    this.setSpeed(1);
    this.seek(0);
    this.play(!g.reduceMotion.matches);
    $('replay-play').focus({preventScroll:true});
  }

  close() {
    if(!this.world) return;
    const g=this.game;
    this.world.close();
    this.world=null;
    this.panel.hidden=true;
    this.lens.width=this.lens.height=1;
    this.play(false);
    g.state=this.state;
    g.last=-1; g.dirty=true;
    g.ui.showEnd(g.state==='won');
    $('btn-review').focus({preventScroll:true});
  }

  play(on) {
    this.playing=on;
    this.game.last=-1;
    $('replay-play').textContent=this.game.translate(on?'review.pause':'review.play');
  }

  toggle() {
    if(this.offset>=this.tape.duration) this.seek(0);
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
    this.offset=Math.max(0,Math.min(offset,this.tape.duration));
    this.nav();
    this.game.dirty=true;
  }

  nav() {
    this.prev.disabled=!this.points.length || this.points[0]>=this.offset-.001;
    this.next.disabled=!this.points.length || this.points.at(-1)<=this.offset+.001;
  }

  jump(sign) {
    const i=sign>0 ? this.points.find(t=>t>this.offset+.001)
      : this.points.findLast(t=>t<this.offset-.001);
    if(i!=null) this.seek(i);
  }

  key(e,code) {
    if(e.altKey || e.ctrlKey || e.metaKey) return;
    if(code==='Escape') this.close();
    else if(code==='ArrowUp' || code==='ArrowDown') this.jump(code==='ArrowUp'?-1:1);
    else if(code==='ArrowLeft' || code==='ArrowRight') this.seek(this.offset+(code==='ArrowLeft'?-1:1)*(e.shiftKey ? .05 : .5));
    else if(code==='Home') this.seek(0);
    else if(code==='End') this.seek(this.tape.duration);
    else if(code==='Space' && !e.target.closest?.('#replay button')) {
      if(!e.repeat) this.toggle();
    } else return;
    e.preventDefault();
  }

  update(now,quality) {
    const g=this.game;
    if(!g.dirty && !this.playing) return;
    const dt=g.frameDelta(now,quality==='high' ? 60 : 30);
    if(dt<0 && !g.dirty) return;
    if(this.playing && dt>0) {
      this.offset=Math.min(this.tape.duration,this.offset+dt*this.speed);
      if(this.offset>=this.tape.duration) this.play(false);
    }
    const frame=this.world.render(this.offset,quality);
    this.readout(frame);
    g.dirty=false;
  }

  readout({a,time}) {
    const g=this.game, tr=g.translate;
    if(a.scope>0 && (this.lens.width!==g.ui.el.scope.width || this.lens.height!==g.ui.el.scope.height)) g.ui.drawScope(this.lens);
    this.lens.style.opacity=String(a.scope);
    $('replay-aim').hidden=!a.alive || a.scope>.5;
    this.nav();
    const clock=label(this.offset)+' / '+label(this.tape.duration);
    this.scrub.value=String(this.offset);
    this.scrub.setAttribute('aria-valuetext',clock);
    $('replay-time').textContent=clock;
    let recent=null,dir=null,hp=null;
    for(let i=this.tape.events.length-1;i>=0;i--) {
      const e=this.tape.events[i];
      if(e.time>time+1e-7) continue;
      if(time-e.time>1.15) break;
      if(e.kind==='hurt' && e.time>a.time && hp===null) hp=e.hp;
      if(e.kind==='hurt' && dir===null && e.bearing!=null) dir=e.bearing+this.world.camera.rotation.y;
      if(!recent && ['hurt','kill','hit'].includes(e.kind)) recent=e;
    }
    const cue=$('replay-dir'),note=$('replay-event');
    $('replay-vitals').textContent=(hp??a.hp)+' HP';
    cue.hidden=dir===null;
    if(dir!==null) cue.style.transform='rotate('+dir+'rad)';
    note.dataset.incoming=String(recent?.kind==='hurt');
    note.textContent=recent ? tr('review.'+recent.kind,recent)+(recent.range!=null?' · '+recent.range+' m':'') : '';
  }
}
