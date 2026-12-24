import { PAD as B } from './pad-state.js';

const rows={
  menu:[
    '#start-audio,#lang-start button','.modes button','#range-drills button','.locations button',
    '.sides button','#diffs button','#start-qual button','.start-keys summary',
    '#btn-continue,#btn-cancel-run,#btn-deploy',
  ],
  paused:[
    '#btn-resume','#btn-retry,#btn-restart,#btn-menu',
    '#set-sens','#set-zoom','#set-fov','#stick-measure,#stick-reset','#stick-move','#stick-look','#set-rumble button','#set-vol',
    '#set-steps button','#set-motion button','#lang-pause button',
    ...['bars','crouch','ads','invert','cross','pattern','weight','qual'].map(k=>'#set-'+k+' button'),
  ],
  shop:['.shop-item','#shop-close'],
  route:['#guide-options button','#guide-switch,#guide-flank','#map-supplies button'],
  result:['#btn-review','#range-splits button','#end-board .shot-filters button,#end-board .shot-zoom','#end-board .shot-nav button',
    '#end-board [data-aim-step]',
    '#end-board [data-flight-mark]','#end-board :is([data-ally],[data-opponent])','#btn-next,#btn-board,#btn-end-restart,#btn-end-menu'],
};
const defaultFocus={
  menu:'#btn-continue:not([hidden]),#btn-cancel-run,#btn-deploy', paused:'#btn-resume', shop:'.shop-item.sel',
  result:'#btn-next', route:'#guide-options [aria-pressed=true],#guide-switch',
};
const controls=selector=>[...document.querySelectorAll(selector)].filter(el=>
  !el.disabled && !el.hidden && el.getClientRects().length && !el.closest('[hidden],.hidden'));
const wrap=(i,n)=>(i+n)%n;

// Traverse the screen in visual rows, including the sticky lobby and
// pause controls. No synthetic key events or pointer-lock requests.
export class PadMenu {
  reset() {
    this.scene='';
    this.direction='';
    this.repeat=0;
    this.current?.removeAttribute('data-pad-focus');
    this.current=null;
  }

  focus(element) {
    this.current?.removeAttribute('data-pad-focus');
    this.current=element;
    if(!element) return;
    element.setAttribute('data-pad-focus','');
    element.focus({preventScroll:true});
    element.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
  }

  enter(scene,preferred=null) {
    this.reset();
    this.scene=scene;
    const first=preferred || controls(defaultFocus[scene])[0] || controls(rows[scene].join(','))[0];
    this.focus(first);
  }

  move(direction) {
    const lines=rows[this.scene].map(controls).filter(line=>line.length).flatMap(line=>{
      if(line[0].matches('[data-opponent],[data-ally]')) return line.map(button=>[button]);
      if(line[0].matches('[data-split],[data-flight-mark]')) {
        const groups=[];
        for(const button of line) {
          if(button.offsetTop!==groups.at(-1)?.[0].offsetTop) groups.push([]);
          groups.at(-1).push(button);
        }
        return groups;
      }
      return [line];
    });
    const current=this.current;
    const i=lines.findIndex(line=>line.includes(current));
    if(i<0) { this.enter(this.scene); return; }
    const row=lines[i], index=row.indexOf(current);
    const step=direction==='up'||direction==='left' ? -1 : 1;
    if(this.scene==='shop') {
      const all=lines.flat();
      const items=lines[0],close=lines[1][0];
      const pairs=items.length>1 && items[0].offsetTop===items[1].offsetTop;
      if(pairs && (direction==='up' || direction==='down')) {
        const next=current===close ? (step>0?0:items.length-1) : index+2*step;
        this.focus(items[next]||close);
      } else this.focus(all[wrap(all.indexOf(current)+step,all.length)]);
      return;
    }
    if(direction==='left' || direction==='right') {
      if(this.scene==='route' && lines.length>=2 && i<2 && lines[0][0].matches('[data-dispatch],.route-choice') &&
          lines[1][0].id==='guide-switch' &&
          Math.abs(lines[0][0].getBoundingClientRect().top-lines[1][0].getBoundingClientRect().top)<2) {
        const buttons=lines[0].concat(lines[1]);
        this.focus(buttons[wrap(buttons.indexOf(current)+step,buttons.length)]);
        return;
      }
      if(current.type==='range') {
        current.stepUp(step*(current.id==='set-sens'?5:1));
        current.dispatchEvent(new Event('input',{bubbles:true}));
      } else if(row.length>1) this.focus(row[wrap(index+step,row.length)]);
      return;
    }
    const next=lines[wrap(i+step,lines.length)];
    this.focus(next.find(el=>el.getAttribute('aria-pressed')==='true') || next[Math.min(index,next.length-1)]);
  }

  tick(g,scene,state,now,dt) {
    const el=this.current;
    if(this.scene!==scene || el && (!el.isConnected || el.disabled || el.hidden ||
       el.closest('[hidden],.hidden,.show-board .end-summary'))) {
      // The map contents are populated on the next rendered frame.
      if(scene==='route' && g.ui.el.help.classList.contains('hidden')) return;
      this.enter(scene);
    }
    const hit=state.pressed;
    if(hit&(B.crouch|B.menu|B.view)) {
      if(scene==='shop') g.closeShop();
      else if(scene==='paused') g.resume();
      else if(scene==='route') g.input.release();
      else if(scene==='result' && (hit&B.crouch)) g.toMenu();
      else if(scene==='menu' && (hit&B.menu) && !g.pendingRun) controls(defaultFocus.menu)[0]?.click();
      else if(scene==='menu' && (hit&B.crouch)) {
        g.cancelLaunch();
        document.querySelector('.start-keys').open=false;
        this.enter('menu');
      }
      return;
    }
    if(scene==='menu' && (hit&B.reload)) {
      const el=document.querySelector('.start-keys');
      el.open=!el.open;
      this.focus(el.querySelector('summary'));
      if(el.open) el.scrollIntoView({block:'nearest',behavior:'instant'});
      return;
    }
    if(scene==='route' && (hit&B.reload || (hit&B.jump && el?.id==='guide-switch'))) {
      const returning=g.rescueMode ? g.rescue.atCache : g.mode==='classic' && g.search.cacheRoute;
      controls('#guide-switch')[0]?.click();
      // Re-enter after the map has restored the preferred route.
      if(returning && (g.rescueMode ? g.rescue.rampChoices : g.search.areas.length===2)) this.reset();
      return;
    }
    if(scene==='route' && (hit&B.jump) && el?.classList.contains('route-choice')) {
      el.click();
      if(!(g.rescueMode ? g.rescue.ramp : g.search.preferred)) this.focus(controls('#guide-options button')[0]);
      return;
    }
    if(scene==='route' && g.signalMode && (hit&B.use)) {
      const button=controls('#guide-flank')[0];
      if(button) { this.focus(button); button.click(); }
      return;
    }
    if(scene==='route' && g.signalMode && (hit&(B.prev|B.next))) {
      const order=controls('#guide-options [data-dispatch]')[hit&B.prev ? 0 : 1];
      if(order) { this.focus(order); order.click(); }
      return;
    }
    if(scene==='shop' && (hit&B.quick)) {
      g.ui.inspection.reset();
      return;
    }
    if(scene==='result') {
      if(hit&B.use) { controls('#btn-review')[0]?.click(); return; }
      if(hit&B.reload) {
        const button=controls('#btn-board')[0];
        // Closing the report removes the focused row. Keep A on the
        // toggle instead of letting the next poll select a new round.
        if(button) { button.click(); this.focus(button); }
        return;
      }
    }
    if(hit&B.jump) {
      if(this.current?.type==='range') {
        if(this.current.hasAttribute('data-aim-step')) {
          this.current.closest('.aim-history').querySelector('button').click();
          return;
        }
        if(['set-sens','set-zoom'].includes(this.current.id)) {
          this.current.value='1';
          this.current.dispatchEvent(new Event('input',{bubbles:true}));
        }
        if(this.current.id==='set-fov') g.ui.$('set-fov-val').click();
        if(this.current.matches('#stick-move,#stick-look')) {
          this.current.value=this.current.defaultValue;
          this.current.dispatchEvent(new Event('input',{bubbles:true}));
        }
        if(this.current.id==='set-vol') g.ui.$('set-vol-val').click();
      } else this.current?.click();
      return;
    }
    const direction=state.direction;
    if(direction && (direction!==this.direction || now>=this.repeat)) {
      this.move(direction);
      this.repeat=now+(direction===this.direction?115:355);
    }
    this.direction=direction;
    if(scene==='shop' && Math.abs(state.look.x)>Math.max(.12,Math.abs(state.look.y))) {
      const inspect=g.ui.inspection;
      if(inspect.view.manual==null) inspect.reveal();
      inspect.turn(state.look.x*dt*3.6);
      return;
    }
    // A resting stick that needs calibration must not scroll the controls
    // out of reach while the player is trying to correct it.
    if(Math.abs(state.look.y)>.12 && !this.current?.closest('#stick-settings')) {
      const panel=document.querySelector({menu:'.start-content',paused:'#pause-options',
        shop:'.shop-body',result:'.end-body',route:'.help-panel'}[scene]);
      if(panel) panel.scrollTop+=state.look.y*680*dt;
    }
  }
}
