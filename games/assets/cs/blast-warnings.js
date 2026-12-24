import { transmission } from './combat-lights.js';

export const BLAST={
  frag:{fuse:3,radius:9.5,actorRadius:10.5,warning:13},
  drum:{fuse:2.3,radius:8,actorRadius:8.5,warning:10,height:.5},
};

export const PLAYER_CHEST_FRACTION=.62;

// Check the last sighting, never the player's current position or stance.
// Keep the throw if the original mark could be in range at any chest
// height between crouching and standing. Ordinary misses are still possible.
export function fragInRange(point,mark,{crouchH,standH}) {
  const h=point.y-mark.y;
  const dy=Math.max(0,crouchH*PLAYER_CHEST_FRACTION-h,h-standH*PLAYER_CHEST_FRACTION);
  return Math.hypot(point.x-mark.x,dy,point.z-mark.z)<BLAST.frag.radius;
}

// Sample from the actual blast origin, including when it rests against
// a wall. Weight the torso twice and probe both sides of a door frame.
export function blastExposure(world,x,y,z,body,kneel=0,skipCol) {
  const p=body.pos,h=body.height-.42*kneel;
  const dx=p.x-x,dz=p.z-z;
  const scale=body.radius*.65/Math.max(.01,Math.hypot(dx,dz));
  const clear=(height,side=0)=>world.lineClear(x,y,z,
    p.x+side*dz*scale,p.y+h*height,p.z-side*dx*scale,skipCol);
  return (clear(.92)+clear(.76,-1)+clear(.76,1)+2*clear(.62)+2*clear(.42)+clear(.17))/8;
}

// Patrols weigh the same posture, distance and cover that a live blast
// uses for damage and knockback. This also includes the thrower.
export function actorBlast(world,x,y,z,actor,radius) {
  if(!actor.alive || actor.shield>0) return null;
  const {body,kneelK}=actor, p=body.pos;
  const dx=p.x-x, dy=p.y+1-.26*kneelK-y, dz=p.z-z;
  const distance=Math.hypot(dx,dy,dz);
  if(distance>=radius) return null;
  const exposure=blastExposure(world,x,y,z,body,kneelK);
  return exposure ? {dx,dy,dz,distance,exposure} : null;
}

export function blastFlash(eye,forward,x,y,z) {
  const dx=x-eye.x,dy=y-eye.y,dz=z-eye.z,d=Math.hypot(dx,dy,dz);
  if(d>=16) return 0;
  const facing=d<.1?1:(dx*forward.x+dy*forward.y+dz*forward.z)/d;
  return .75*(1-d/16)*Math.max(0,Math.min(1,(facing+.15)/.95));
}

// The fireball and its point light share the camera visibility test.
// Use the viewer's actual position, including a moving replay camera.
// Damage, impulse and warning bearings are independent of this adjustment.
export function blastGlow(world,eye,origin,clouds,still) {
  const range=Math.min(1,Math.hypot(origin.x-eye.x,origin.y-eye.y,origin.z-eye.z)/6);
  const gain=still ? .035+.11*range : .25+.75*range;
  return gain*transmission(world,eye,origin,clouds,true);
}

// Armed fuel drums and grenades share the same directional display. Use
// the live object for bearing and time left, even while it is bouncing.
export function blastWarnings(grenades,drums,eye,yaw,radius,scale=1,world,body) {
  const sources=[];
  function consider(obj,drum) {
    if(obj.dead || obj.done || !(obj.fuse>0)) return;
    const dx=obj.x-eye.x, dz=obj.z-eye.z;
    const distance=Math.hypot(dx,obj.y-eye.y,dz);
    const type=drum?BLAST.drum:BLAST.frag;
    if(distance>type.warning) return;
    // A moving grenade can still roll round the corner. Only mark
    // stationary threats as screened, and never hide a live fuse.
    const covered=!!world && (drum || !!obj.rest) &&
      !blastExposure(world,obj.x,drum?type.height:obj.y,obj.z,body,0,obj.col);
    sources.push({angle:Math.atan2(dx,-dz)+yaw,distance,drum,fuse:obj.fuse,covered,
      close:distance<=type.radius,count:1});
  }
  for(const g of grenades) if(g.type==='frag') consider(g,false);
  for(const d of drums) consider(d,true);
  if(sources.length<2) return sources;
  // Keep the most urgent arrow at its true bearing. Merge neighbours by
  // screen distance so markers across the -pi/pi seam group as well.
  // Distances below a millimetre apart are a tie. The Float32 replay
  // pose must not reverse two equal fuses at the edge of the three slots.
  sources.sort((a,b)=>a.covered-b.covered || b.close-a.close || a.fuse-b.fuse ||
    Math.round(a.distance*1000)-Math.round(b.distance*1000));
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
    <path class="shield-icon" fill="none" stroke="currentColor" stroke-width="2.5" d="M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6"/>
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
    if(!p.alive) return this.clear();
    this.show(g.grenades.list,g.map.drums,p.eye,p.yaw,g.world,p.body,g);
  }

  review({frags,burning,camera,yaw,collision,body}) {
    this.show(frags,burning,camera.position,yaw,collision,body);
  }

  show(grenades,drums,eye,yaw,world,body,live) {
    if(!grenades.length && !drums.some(d=>d.fuse>0)) return this.clear();
    const compact=innerWidth<430 || innerHeight<460;
    const short=!live && innerWidth<420 && innerHeight<346;
    const scale=short ? .74 : compact ? .84 : 1;
    const reserved=innerWidth<430 ? 184 : 136;
    const radius=Math.max(43,Math.min(124,innerWidth*.23,innerHeight*.22,innerHeight*.5-reserved));
    const list=blastWarnings(grenades,drums,eye,yaw,radius,scale,world,body);
    // Keep the sight clear while using a held button. On a short replay
    // screen, the playhead and clip buttons occupy both vertical edges.
    const row=live?.rescueMode && !this.prompt.classList.contains('hidden');
    // Account for a two-row transport and the gamepad legend before
    // placing the ring. Use a horizontal strip if it would meet either.
    const narrow=innerWidth<=560 && innerHeight>420;
    const dock=!live && innerHeight*.5-radius<(narrow ? 240 : 190);
    if(live && !row && list.length===1 && list[0].covered) live.hint('blastCover');
    if(row || dock) list.sort((a,b)=>Math.sin(a.angle)-Math.sin(b.angle));
    this.clear(list.length);
    for(let i=0;i<list.length;i++) {
      const {angle,distance,drum,fuse,count,covered}=list[i], slot=this.slots[i];
      const {el,inner,txt}=slot;
      const turn=Math.min(1,fuse/(drum?BLAST.drum.fuse:BLAST.frag.fuse));
      const a=angle.toFixed(3);
      const x=(i-(list.length-1)/2)*62*scale;
      let place=`rotate(${a}rad) translateY(-${radius}px)`;
      if(row) place=`translate(${x}px,-${radius}px) rotate(${a}rad)`;
      if(dock) {
        const side=x || (Math.sin(angle)<0 ? -1 : 1);
        const shift=x+Math.sign(side)*48*scale;
        const y=short ? Math.min(0,innerHeight*.5-168) : 0;
        place=`translate(${shift}px,${y}px) rotate(${a}rad)`;
      }
      el.style.transform=place+' scale('+scale+')';
      inner.style.transform=`rotate(${-a}rad)`;
      el.style.setProperty('--fuse',turn.toFixed(3)+'turn');
      const label=Math.max(1,Math.round(distance))+' m';
      if(txt.textContent!==label) txt.textContent=label;
      slot.count.hidden=count<2;
      if(count>1 && slot.count.textContent!=='×'+count) slot.count.textContent='×'+count;
      el.classList.toggle('drum',drum);
      el.classList.toggle('covered',covered);
      el.classList.toggle('hot',!covered && fuse<=1);
      if(i>=this.shown) el.classList.add('on');
    }
    this.shown=list.length;
  }
}
