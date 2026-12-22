// The world camera and first-person weapon camera have independent lenses.
// Only the former changes. Each weapon keeps its own fully aimed field of view.
export class CameraSettings {
  constructor(game,defaultFov) {
    this.game=game;
    this.defaultFov=this.fov=defaultFov;
    const system=matchMedia('(prefers-reduced-motion: reduce)');
    this.motion={mode:'system',get matches(){return this.mode==='reduced'||system.matches;}};
    const slider=this.slider=document.getElementById('set-fov');
    const reset=this.reset=document.getElementById('set-fov-val');
    try {
      const degrees=Number(localStorage.getItem('midnight-port.fov'));
      if(Number.isInteger(degrees) && degrees>=Number(slider.min) && degrees<=Number(slider.max)) this.fov=degrees;
      if(localStorage.getItem('midnight-port.motion')==='reduced') this.motion.mode='reduced';
    } catch { /* Preferences stay in this tab if storage is unavailable. */ }
    const change=fov=>{
      this.fov=fov;
      try { localStorage.setItem('midnight-port.fov',String(fov)); } catch {}
      this.sync();
      game.weapons.updateFov();
      game.dirty=true;
    };
    slider.addEventListener('input',()=>change(slider.valueAsNumber));
    reset.addEventListener('click',()=>change(this.defaultFov));
    for(const b of document.querySelectorAll('[data-motion]')) b.addEventListener('click',()=>{
      this.motion.mode=b.dataset.motion;
      try { localStorage.setItem('midnight-port.motion',this.motion.mode); } catch {}
      this.sync();
      game.sound.ui(0);
    });
  }

  sync() {
    this.slider.value=String(this.fov);
    this.slider.setAttribute('aria-valuetext',this.fov+'°');
    this.reset.textContent=this.fov+'°';
    this.reset.title=this.game.translate('set.resetFov',{v:this.defaultFov});
    this.reset.setAttribute('aria-label',this.reset.title);
    this.game.ui.markChoice('motion',this.motion.mode);
  }
}
