// A confirmation is a point on the simulation clock. Keep it immutable
// so snapshots on either side of a burst can share it safely.
export function hitLife(hit,time) {
  if(!hit || time<hit.time-1e-7) return 0;
  const duration=hit.kill ? .42 : .2,age=Math.max(0,time-hit.time);
  return age>=duration-1e-7 ? 0 : 1-age/duration;
}

export function showHit(el,hit,time,still) {
  const life=hitLife(hit,time);
  if(!life) {
    if(!el.hidden) {
      el.hidden=true;
      el.style.opacity='0';
      el.style.transform='none';
      el.classList.remove('kill','precise','through');
    }
    return false;
  }
  if(el.hidden) el.hidden=false;
  el.classList.toggle('kill',hit.kill);
  el.classList.toggle('precise',hit.precise);
  el.classList.toggle('through',hit.through);
  el.style.opacity=Math.min(1,life*2.5).toFixed(2);
  el.style.transform=still ? 'none' : 'scale('+(1+.32*life**3).toFixed(2)+')';
  return true;
}

// The reticle is a display preference. It never changes weapon spread.
const sizes={fine:{arm:7,stroke:1.5,dot:2},normal:{arm:10,stroke:2,dot:3},bold:{arm:12,stroke:3,dot:4}};
const fields={
  cross:['crossColor','#eef3f8'],
  pattern:['crossPattern','dynamic'],
  weight:['crossWeight','normal'],
};

// The 90 px limit applies before smoothing. Each recent projected spread
// may reach it at a different height. Keep its contribution in angle space.
const rayLimit=64;
export function reticleGap(pose,height) {
  const rays=pose.gapRays;
  let gap=pose.gapBase;
  for(let i=0;i<rays.length;i+=2) gap+=Math.min(87,rays[i]*height)*rays[i+1];
  return gap;
}

// Two consecutive angles can usually share a sample on high-refresh
// displays. Merge the pair with the smallest change at the 90 px limit.
function mergeClosest(rays) {
  let best=Infinity,slot=0;
  for(let i=0;i<rays.length-2;i+=2) {
    const a=rays[i],b=rays[i+2],x=rays[i+1],y=rays[i+3];
    // Peak error divided by 87, at the height where the mean saturates.
    const change=x*y*(b-a)/(a*x+b*y);
    if(change<best) { best=change;slot=i; }
  }
  const x=rays[slot+1],y=rays[slot+3];
  rays[slot]=(rays[slot]*x+rays[slot+2]*y)/(x+y);
  rays[slot+1]=x+y;
  rays.copyWithin(slot+2,slot+4);
  rays.length-=2;
}

export class Reticle {
  constructor(ui) {
    this.ui=ui;
    this.reset();
    this.live=ui.el.cross;
    this.replay=ui.$('replay-aim');
    this.feedback=ui.$('replay-hit');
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

  reset() {
    this.gapBase=8;
    // Sorted pairs of [spread as a fraction of viewport height, weight].
    this.gapRays=[];
  }

  get gap() { return reticleGap(this,window.innerHeight); }

  advance(dt,kind,spread,projection) {
    if(dt<=0) return;
    const decay=Math.exp(-20*dt),k=1-decay;
    const base=kind==='gun' ? 3 : kind==='melee' ? 7 : 12;
    this.gapBase+=(base-this.gapBase)*k;
    const angle=kind==='gun' ? spread*Math.PI/360*projection : 0;
    const rays=this.gapRays;
    // Combine steady aim, drop subpixel tails and reuse storage on bursts.
    let weight=k,n=0;
    for(let i=0;i<rays.length;i+=2) {
      const w=rays[i+1]*decay;
      if(rays[i]===angle) weight+=w;
      else if(w>=1e-6) {
        rays[n++]=rays[i];
        rays[n++]=w;
      }
    }
    rays.length=n;
    if(!angle) return;
    // Bound the history even on very high refresh displays.
    if(n===rayLimit*2) mergeClosest(rays);
    let i=rays.length;
    while(i>0 && rays[i-2]>angle) {
      rays[i]=rays[i-2];
      rays[i+1]=rays[i-1];
      i-=2;
    }
    rays[i]=angle;
    rays[i+1]=weight;
  }

  capture(frame) {
    frame.gapBase=this.gapBase;
    const copy=frame.gapRays??=[];
    copy.length=this.gapRays.length;
    for(let i=0;i<copy.length;i++) copy[i]=this.gapRays[i];
  }

  reload(el,progress) {
    // Zero is the first instant of a reload. Negative values hide the
    // ring on interruption, during a quick throw, and between magazines.
    el.classList.toggle('loading',progress>=0);
    if(progress>=0) el.style.setProperty('--loaded',Math.min(.9999,progress).toFixed(4)+'turn');
  }

  review({a,b,t,time},hidden,inspecting=false) {
    // The scope replaces the crosshair but keeps the hit confirmation.
    showHit(this.feedback,hidden || inspecting ? null : a.confirmation,time,this.ui.game.reduceMotion.matches);
    hidden=hidden || a.scope>0;
    const el=this.replay;
    el.hidden=hidden;
    this.reload(el,hidden ? -1 : a.reload>=0 && b.reload>=0 ? a.reload+(b.reload-a.reload)*t : a.reload);
    if(hidden) return;
    el.classList.toggle('aiming',a.aiming);
    const h=window.innerHeight,from=reticleGap(a,h),to=reticleGap(b,h);
    el.style.setProperty('--gap',(from+(to-from)*t).toFixed(1)+'px');
  }

  preview(site) {
    if(this.site===site) return;
    this.site=site;
    const map=document.querySelector('[data-site="'+site+'"] img');
    if(map) this.ui.$('set-pattern').style.setProperty('--reticle-scene','url("'+map.src+'")');
  }
}
