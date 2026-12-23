const storage='midnight-port.keys.v1';
const actions={
  KeyW:'bind.forward',KeyS:'bind.back',KeyA:'bind.left',KeyD:'bind.right',
  ShiftLeft:'k.sprint',Space:'k.jump',KeyC:'k.crouch',KeyE:'k.use',KeyR:'k.reload',
  KeyQ:'k.quick',KeyG:'k.frag',KeyV:'k.smoke',KeyB:'k.buy',
};
const slots=Object.keys(actions);
const directions={ArrowUp:'↑',ArrowDown:'↓',ArrowLeft:'←',ArrowRight:'→',ShiftLeft:'Shift'};
const normalize=code=>code==='ShiftRight'?'ShiftLeft':code;
const allowed=code=>typeof code==='string' && (/^Key[A-LN-Z]$/.test(code) || Object.hasOwn(directions,code) || code==='Space');

// Gameplay still operates on the original action codes. Never reinterpret
// digits in the shop, escape, mute, map, replay or touch-generated actions.
export class KeyBindings {
  constructor(values) {
    this.set(values);
  }

  load() {
    try { this.set(JSON.parse(localStorage.getItem(storage))); } catch {}
  }

  save(values) {
    this.set(values);
    try { localStorage.setItem(storage,JSON.stringify(this.values)); } catch {}
  }

  set(values) {
    const keys=slots.map(action=>values?.[action]);
    const valid=keys.every(allowed) && new Set(keys).size===slots.length;
    this.values={};
    this.reverse=new Map();
    for(const action of slots) {
      const code=valid ? values[action] : action;
      this.values[action]=code;
      this.reverse.set(code,action);
    }
  }

  assign(action,code) {
    code=normalize(code);
    if(!Object.hasOwn(actions,action) || !allowed(code)) return false;
    const occupied=this.reverse.get(code), previous=this.values[action];
    const next={...this.values,[action]:code};
    if(occupied) next[occupied]=previous;
    this.set(next);
    return occupied && occupied!==action ? occupied : null;
  }

  action(code) {
    if(code==='ShiftRight' && this.values.ShiftLeft==='ShiftLeft') return code;
    const key=normalize(code);
    return this.reverse.get(key) || (allowed(key) ? '' : code);
  }

  label(action,tr) {
    const code=this.values[action];
    if(code==='Space') return tr('key.space');
    return directions[code] || code.slice(3);
  }

  movement(tr,spaced=false) {
    const labels=['KeyW','KeyA','KeyS','KeyD'].map(k=>this.label(k,tr));
    return labels.join(spaced || labels.some(s=>s.length>1) ? ' ' : '');
  }

  legend(id,tr) {
    if(id==='k.move') return this.movement(tr,true);
    const action=slots.find(k=>actions[k]===id);
    return action ? this.label(action,tr) : '';
  }
}

export class KeyEditor {
  constructor(game,bindings,refresh) {
    this.dialog=document.getElementById('key-editor');
    this.grid=document.getElementById('key-options');
    this.note=document.getElementById('key-note');
    this.tr=game.translate;
    this.buttons=new Map();
    for(const action of slots) {
      const button=document.createElement('button');
      button.type='button';
      button.dataset.bind=action;
      button.append(document.createElement('span'),document.createElement('kbd'));
      button.addEventListener('click',()=>{
        this.active=this.active===action?null:action;
        this.render(this.tr(this.active?'bind.press':'bind.tip'));
      });
      this.buttons.set(action,button);
      this.grid.appendChild(button);
    }
    for(const button of document.querySelectorAll('[data-edit-keys]')) {
      button.addEventListener('click',()=>{
        if(!['menu','paused'].includes(game.state)) return;
        game.cancelLaunch();
        game.input.release();
        this.draft=new KeyBindings(bindings.values);
        this.active=null;
        this.render(this.tr('bind.tip'));
        this.dialog.showModal();
        this.grid.scrollTop=0;
      });
    }
    document.getElementById('key-reset').addEventListener('click',()=>{
      this.draft.set();
      this.active=null;
      this.render(this.tr('bind.restored'));
    });
    document.getElementById('key-cancel').addEventListener('click',()=>this.dialog.close());
    document.getElementById('key-apply').addEventListener('click',()=>{
      bindings.save(this.draft.values);
      this.dialog.close();
      refresh();
    });
    this.dialog.addEventListener('close',()=>{ this.active=null; game.input.release(); });
  }

  render(text) {
    for(const [action,button] of this.buttons) {
      const selected=this.active===action;
      button.setAttribute('aria-pressed',String(selected));
      button.firstChild.textContent=this.tr(action==='KeyE'?'bind.use':actions[action]);
      button.lastChild.textContent=selected ? '…' : this.draft.label(action,this.tr);
    }
    this.note.textContent=text;
  }

  key(event,code) {
    if(!this.active || event.altKey || event.metaKey || event.ctrlKey) return;
    if(code==='Tab') { this.active=null; this.render(this.tr('bind.tip')); return; }
    event.preventDefault();
    if(event.repeat) return;
    if(code==='Escape') { this.active=null; this.render(this.tr('bind.tip')); return; }
    const swapped=this.draft.assign(this.active,code);
    if(swapped===false) { this.render(this.tr('bind.invalid')); return; }
    const key=this.draft.label(this.active,this.tr);
    this.active=null;
    this.render(swapped ? this.tr('bind.swap',{key,other:this.draft.label(swapped,this.tr)}) : this.tr('bind.set',{key}));
  }
}
