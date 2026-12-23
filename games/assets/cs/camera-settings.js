// The body checks its full footprint immediately when crouching. The
// display pose blends more slowly, so lower a reaching arm first and
// then the eye as the centre of the body passes under the same edge.
export class Headroom {
  constructor() { this.reset(); }

  reset() {
    this.kneel=0;
    this.limit=Infinity;
  }

  measure(world,feet,radius,height) {
    this.reset();
    const {x,y,z}=feet,reach=radius+.24;
    for(const c of world._query(x-reach,z-reach,x+reach,z+reach)) {
      const gap=c.minY-y;
      if(c.ground || gap<height-.001 || gap>2.6) continue;
      const edge=Math.max(c.minX-x,x-c.maxX,c.minZ-z,z-c.maxZ);
      if(edge>=reach) continue;
      const ready=Math.min(1,(reach-edge)/.21);
      this.kneel=Math.max(this.kneel,Math.min(1,(1.9-gap)/.65)*ready*ready*(3-2*ready));
      if(edge>=radius) continue;
      const t=Math.max(0,(edge/radius-.6)/.4);
      const under=Math.max(height-.15,gap-.215);
      this.limit=Math.min(this.limit,under+1.4*t*t*(3-2*t));
    }
  }

  get tight() { return Number.isFinite(this.limit); }
}

// Keep the near-plane corners inside the player's footprint, including
// rolled cameras and very wide windows. The view angle stays unchanged.
export function projectView(camera,lowRoof=false) {
  const half=Math.tan(camera.fov*Math.PI/360);
  const reach=Math.hypot(1,half,half*camera.aspect);
  camera.near=Math.min(.07,(lowRoof ? .14 : .28)/reach);
  camera.updateProjectionMatrix();
}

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
