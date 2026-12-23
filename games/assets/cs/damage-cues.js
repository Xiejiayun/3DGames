const lifetime=1.1, limit=4, sameSector=Math.cos(Math.PI/6);

// Keep the newest bearing in each cluster, including across the -pi/pi
// seam. Record the direction at impact, never a live reference to a foe.
export function recentDamage(events,time,selected=[]) {
  selected.length=0;
  for(let i=events.length-1;i>=0 && selected.length<limit;i--) {
    const hit=events[i],age=time-hit.time;
    if(age>=lifetime) break;
    if(age< -1e-7 || hit.kind!=='hurt' || !Number.isFinite(hit.bearing)) continue;
    if(selected.some(arc=>Math.cos(hit.bearing-arc.bearing)>sameSector)) continue;
    selected.push(hit);
  }
  return selected;
}

// Bake the soft edge once. Stretching the square to the viewport preserves
// the elliptical falloff and the clear center, including after a resize.
export function setupVignette(canvas) {
  const draw=()=>{
    const ctx=canvas.getContext('2d');
    const r=canvas.width/2,edge=r*Math.SQRT2;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const fade=ctx.createRadialGradient(r,r,edge*.42,r,r,edge*1.35);
    fade.addColorStop(0,'rgba(190,12,6,0)');
    fade.addColorStop(1,'rgba(190,12,6,.85)');
    ctx.fillStyle=fade;
    ctx.fillRect(0,0,canvas.width,canvas.height);
  };
  canvas.addEventListener('contextrestored',draw);
  draw();
}

// The three strokes share the same center and sweep about 46°, 25° and
// 7°. Stroke thickness is independent of the HUD radius on small screens.
const arc=`<svg viewBox="0 0 200 200" aria-hidden="true">
  <path d="M61 7.92 A100 100 0 0 1 139 7.92" stroke="#ff3826ab"/>
  <path d="M78 2.45 A100 100 0 0 1 122 2.45" stroke="#ff492e"/>
  <path d="M94 .18 A100 100 0 0 1 106 .18" stroke="#ffe5ce"/>
</svg>`;

export class DamageCues {
  constructor(root) {
    this.root=root;
    this.events=[];
    this.visible=[];
    this.slots=Array.from({length:limit},()=>{
      const el=document.createElement('div');
      el.className='dd';
      el.appendChild(document.createElement('i'));
      el.insertAdjacentHTML('beforeend',arc);
      return el;
    });
    this.reset();
  }

  reset() {
    this.events.length=this.visible.length=0;
    this.root.replaceChildren();
    this.root.hidden=true;
  }

  note(time,bearing,level,value) {
    this.events.push({time,bearing,level,value,kind:'hurt'});
    if(this.events.length>48) this.events.shift();
  }

  draw(time,yaw,events=this.events) {
    if(events===this.events) {
      while(events.length && time-events[0].time>=lifetime) events.shift();
      if(!events.length && this.root.hidden) return;
    }
    const hits=recentDamage(events,time,this.visible);
    while(this.root.childElementCount>hits.length) this.root.lastChild.remove();
    this.root.hidden=!hits.length;
    if(!hits.length) return;
    this.root.style.transform='rotate('+yaw+'rad)';
    for(let i=0;i<hits.length;i++) {
      const el=this.slots[i],hit=hits[i];
      if(!el.parentNode) this.root.appendChild(el);
      el.style.transform='rotate('+hit.bearing+'rad)';
      el.style.opacity=String(Math.min(1,Math.max(0,(hit.time+lifetime-time)/.85)));
      el.classList.toggle('heavy',hit.value>=26);
      const level=String(hit.level||0);
      if(el.dataset.level!==level) el.dataset.level=level;
      if(hit.level) el.firstChild.style.transform='rotate('+(-hit.bearing-yaw)+'rad)';
    }
  }
}
