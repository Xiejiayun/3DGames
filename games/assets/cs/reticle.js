// The reticle is a display preference. It never changes weapon spread.
const sizes={fine:{arm:7,stroke:1.5,dot:2},normal:{arm:10,stroke:2,dot:3},bold:{arm:12,stroke:3,dot:4}};
const fields={
  cross:['crossColor','#eef3f8'],
  pattern:['crossPattern','dynamic'],
  weight:['crossWeight','normal'],
};

export class Reticle {
  constructor(ui) {
    this.ui=ui;
    this.gap=8;
    this.live=ui.el.cross;
    this.replay=ui.$('replay-aim');
    for(const piece of [this.replay,...document.querySelectorAll('#set-pattern .reticle')]) {
      piece.replaceChildren(...Array.from(this.live.children,n=>n.cloneNode()));
    }
    for(const [name,[key,initial]] of Object.entries(fields)) {
      const buttons=[...ui.$('set-'+name).querySelectorAll('button')];
      this[name]=initial;
      if(name==='cross') for(const button of buttons) button.style.setProperty('--swatch',button.dataset.cross);
      try {
        const value=localStorage.getItem('midnight-port.'+key);
        if(buttons.some(b=>b.dataset[name]===value)) this[name]=value;
      } catch {}
      for(const button of buttons) button.addEventListener('click',()=>{
        this[name]=button.dataset[name];
        try { localStorage.setItem('midnight-port.'+key,this[name]); } catch {}
        this.sync();
        if(name!=='pattern') ui.drawScope();
        ui.game.sound.ui(0);
      });
    }
    this.sync();
  }

  get radius() { return sizes[this.weight].dot*.5; }

  sync() {
    for(const key of Object.keys(fields)) this.ui.markChoice(key,this[key]);
    this.live.dataset.pattern=this.replay.dataset.pattern=this.pattern;
    const root=document.documentElement.style;
    root.setProperty('--cross-color',this.cross);
    for(const [key,n] of Object.entries(sizes[this.weight])) root.setProperty('--cross-'+key,n+'px');
  }

  // Simulate the HUD once per weapon step, so the recording and the live
  // view show the same recovery after a burst, including low frame rates.
  advance(dt,kind,spread,projection) {
    const focal=window.innerHeight*.5*projection;
    const target=kind==='gun' ? 3+spread*Math.PI/180*focal : kind==='melee' ? 7 : 12;
    this.gap+=(Math.min(90,Math.max(3,target))-this.gap)*(1-Math.exp(-20*dt));
  }

  reload(el,progress) {
    // Zero is the first instant of a reload. Negative values hide the
    // ring on interruption, during a quick throw, and between magazines.
    el.classList.toggle('loading',progress>=0);
    if(progress>=0) el.style.setProperty('--loaded',Math.min(.9999,progress).toFixed(4)+'turn');
  }

  review({a,b,t},hidden) {
    const el=this.replay;
    el.hidden=hidden;
    this.reload(el,hidden ? -1 : a.reload>=0 && b.reload>=0 ? a.reload+(b.reload-a.reload)*t : a.reload);
    if(hidden) return;
    el.classList.toggle('aiming',a.aiming);
    el.style.setProperty('--gap',(a.gap+(b.gap-a.gap)*t).toFixed(1)+'px');
  }

  preview(site) {
    if(this.site===site) return;
    this.site=site;
    const map=document.querySelector('[data-site="'+site+'"] img');
    if(map) this.ui.$('set-pattern').style.setProperty('--reticle-scene','url("'+map.src+'")');
  }
}
