export const BLAST={
  frag:{fuse:3,radius:9.5,warning:13},
  drum:{fuse:2.3,radius:8,warning:10},
};

// Armed fuel drums and grenades share the same directional display. Use
// the live object for bearing and time left, even while it is bouncing.
export function blastWarnings(grenades,drums,eye,yaw,radius,scale=1) {
  const sources=[];
  function consider(obj,drum) {
    if(obj.dead || obj.done || !(obj.fuse>0)) return;
    const dx=obj.x-eye.x, dz=obj.z-eye.z;
    const distance=Math.hypot(dx,obj.y-eye.y,dz);
    const type=drum?BLAST.drum:BLAST.frag;
    if(distance>type.warning) return;
    sources.push({angle:Math.atan2(dx,-dz)+yaw,distance,drum,fuse:obj.fuse,
      close:distance<=type.radius,count:1});
  }
  for(const g of grenades) if(g.type==='frag') consider(g,false);
  for(const d of drums) consider(d,true);
  if(sources.length<2) return sources;
  // Keep the most urgent arrow at its true bearing. Merge neighbours by
  // screen distance so markers across the -pi/pi seam group as well.
  sources.sort((a,b)=>b.close-a.close || a.fuse-b.fuse || a.distance-b.distance);
  const result=[];
  for(const s of sources) {
    const near=result.find(r=>2*radius*Math.abs(Math.sin((s.angle-r.angle)/2))<68*scale);
    if(near) near.count++;
    else if(result.length<3) result.push(s);
  }
  return result;
}

const symbols=`<div class="ar"></div><div class="in"><div class="ic">
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path class="frag-icon" fill="currentColor" d="M9 2h6v3h-2v2.1a7 7 0 1 1-4 0V5H9V2zm8 2h4v2h-2v4h-2V4z"/>
    <path class="drum-icon" stroke="currentColor" stroke-width="2" fill="none" d="M5 2h14v20H5zM3 8h18M3 16h18M9 5h6"/>
  </svg><b></b></div><span class="count" hidden></span></div>`;

export class BlastIndicators {
  constructor(root) {
    this.prompt=document.getElementById('interaction');
    this.slots=Array.from({length:3},()=>{
      const el=document.createElement('div');
      el.className='ni';
      el.innerHTML=symbols;
      root.appendChild(el);
      return {el,inner:el.querySelector('.in'),txt:el.querySelector('b'),count:el.querySelector('.count')};
    });
    this.shown=0;
  }

  clear(keep=0) {
    while(this.shown>keep) this.slots[--this.shown].el.classList.remove('on');
  }

  update(g) {
    const p=g.player;
    if(!p.alive || (!g.grenades.list.length && !g.map.drums.some(d=>d.fuse>0))) return this.clear();
    const compact=innerWidth<430 || innerHeight<460;
    const scale=compact ? .84 : 1;
    const reserved=innerWidth<430 ? 184 : 136;
    const radius=Math.max(43,Math.min(124,innerWidth*.23,innerHeight*.22,innerHeight*.5-reserved));
    const list=blastWarnings(g.grenades.list,g.map.drums,p.eye,p.yaw,radius,scale);
    // Never move a held button. While interacting, put the indicators
    // in a row above the sight and rotate only their direction arrows.
    const row=g.rescueMode && !this.prompt.classList.contains('hidden');
    if(row) list.sort((a,b)=>Math.sin(a.angle)-Math.sin(b.angle));
    this.clear(list.length);
    for(let i=0;i<list.length;i++) {
      const {angle,distance,drum,fuse,count}=list[i], slot=this.slots[i];
      const {el,inner,txt}=slot;
      const turn=Math.min(1,fuse/(drum?BLAST.drum.fuse:BLAST.frag.fuse));
      const a=angle.toFixed(3);
      const x=(i-(list.length-1)/2)*62*scale;
      const place=row ? `translate(${x}px,-${radius}px) rotate(${a}rad)` :
        `rotate(${a}rad) translateY(-${radius}px)`;
      el.style.transform=place+' scale('+scale+')';
      inner.style.transform=`rotate(${-a}rad)`;
      el.style.setProperty('--fuse',turn.toFixed(3)+'turn');
      const label=Math.max(1,Math.round(distance))+' m';
      if(txt.textContent!==label) txt.textContent=label;
      slot.count.hidden=count<2;
      if(count>1 && slot.count.textContent!=='×'+count) slot.count.textContent='×'+count;
      el.classList.toggle('drum',drum);
      el.classList.toggle('hot',fuse<=1);
      if(i>=this.shown) el.classList.add('on');
    }
    this.shown=list.length;
  }
}
