import { canPlayEffects } from './acoustics.js';
import { insertEffect } from './effect-time.js';

const sector=Math.PI/4;
const modes=['muted','on','off'];
const storageKey='midnight-port.footsteps';
export const STEP_LIFE=.7;
const passLife=.36;

const colors={step:'#ffdfa0',reload:'#86dfff',pin:'#ff9789',whiz:'#ddbbff'};

// Inset the radar marks enough for the N and a floor arrow on the
// same bearing. The smaller replay dial has no compass letter.
const layouts={
  radar:{inset:56,r:18,compass:true},
  compact:{inset:62,r:23,compass:true},
  dial:{inset:46,r:20},
};

function projectCue({bearing,level,at,kind='step'},time,c,yaw,{inset,r,compass=false}) {
  const a=bearing*sector+yaw;
  return {a,level,kind,r,lift:-r*level,north:compass && bearing===6,alpha:Math.min(1,(STEP_LIFE-time+at)*4),
    x:c+Math.cos(a)*(c-inset),y:c+Math.sin(a)*(c-inset)};
}

// Glancing shots use the side heard at the pass. Keep them inside
// the dial, clear of the compass and both world-space bearings.
function passMarker({side,at},time,c,view) {
  const r=view==='dial'?16:view==='compact'?22:18;
  return {kind:'whiz',side,a:side>0?0:Math.PI,r,level:0,lift:0,
    x:c+side*(r+19),y:c,alpha:Math.min(1,(at+passLife-time)/.18)};
}

// Keep a near miss on its original side. Prefer the previous clear
// spot over a jump back to centre during a turn. The outer column
// is shorter to clear the inward-facing height arrows on the rim.
function fitPass(marker,prev,contacts) {
  const dx=prev?.dx??0,dy=prev?.dy??0;
  let best=-Infinity,travel=Infinity;
  function trySlot(u,v) {
    const x=marker.x+marker.side*u,y=marker.y+v;
    let gap=1;
    for(const p of contacts) gap=Math.min(gap,Math.hypot(p.x-x,p.y-y)-marker.r-p.r);
    const shift=Math.abs(u-dx)+Math.abs(v-dy);
    if(gap>best || (gap===best && shift<travel)) {
      best=gap;travel=shift;
      marker.dx=u;marker.dy=v;
    }
  }
  trySlot(dx,dy);
  if(best<1) for(let y=-54;y<=54;y+=9) trySlot(0,y);
  if(best<1) for(let y=-30;y<=30;y+=6) trySlot(20,y);
  marker.x+=marker.side*marker.dx;
  marker.y+=marker.dy;
}

function icon(ctx,kind) {
  ctx.fillStyle='#0e1824';
  ctx.beginPath();ctx.arc(0,0,17,0,2*Math.PI);ctx.fill();
  ctx.fillStyle=ctx.strokeStyle=colors[kind];
  if(kind==='whiz') {
    ctx.lineWidth=5;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(-10,1);ctx.lineTo(5,-7);
    ctx.moveTo(-3,7);ctx.lineTo(10,0);ctx.stroke();
  } else if(kind==='reload') {
    ctx.lineWidth=5;
    ctx.beginPath();ctx.arc(0,0,9,.62,5.5);ctx.stroke();
    ctx.beginPath();ctx.moveTo(1,-5);ctx.lineTo(11,-11);ctx.lineTo(11,1);ctx.fill();
  } else if(kind==='pin') {
    ctx.lineWidth=5;
    ctx.beginPath();ctx.arc(-3,-3,7,0,2*Math.PI);ctx.stroke();
    ctx.beginPath();ctx.moveTo(1,3);ctx.lineTo(9,11);ctx.moveTo(5,0);ctx.lineTo(11,6);ctx.stroke();
  } else {
    for (const side of [-1,1]) {
      ctx.save();
      ctx.translate(side*5,side*3); ctx.rotate(.14*side);
      ctx.beginPath(); ctx.ellipse(0,-3,3.7,6,0,0,2*Math.PI); ctx.fill();
      ctx.fillRect(-3,5,6,4);
      ctx.restore();
    }
  }
}

// Bearings turn with the player but never track a moving source.
// A near miss only records which ear heard the louder pass.
export class FootstepCues {
  constructor() {
    this.cues=[];
    this.mode='muted';
    try {
      const saved=localStorage.getItem(storageKey);
      if (modes.includes(saved)) this.mode=saved;
    } catch {}
  }

  set(mode) {
    if (!modes.includes(mode)) return;
    this.mode=mode;
    this.reset();
    try { localStorage.setItem(storageKey,mode); } catch {}
  }

  enabled(g) {
    return this.mode==='on' || (this.mode==='muted' && !canPlayEffects(g.sound));
  }

  reset() { this.cues.length=0; this.left=this.right=undefined; }

  hear(g,source,spatial,kind='step',floor=source.y) {
    if (!spatial || !g.player.alive) return;
    if (kind==='step') {
      if (spatial.vol<.14 || spatial.dist>20) return;
    } else {
      // A distant click or a muffled ring through a solid wall should
      // not identify equipment. Use the same gain and filter as the mix.
      if (!(spatial.dist<=16 && spatial.vol>=.3 && spatial.lp>=3200)) return;
    }
    const pos=g.player.body.pos;
    const dx=source.x-pos.x,dz=source.z-pos.z,dy=floor-pos.y;
    if (dx*dx+dz*dz<.04) return;
    const bearing=(Math.round(Math.atan2(dz,dx)/sector)+8)%8;
    const level=Math.abs(dy)>1.8?Math.sign(dy):0;
    const cue={bearing,level,kind,at:g.time};
    // A later muted replay can show the original bearing even if audio
    // was available when the player heard it.
    if(!this.enabled(g)) return cue;
    // At most one per sound and sector. A step can still be visible
    // after the reload at the same bearing has faded.
    const i=this.cues.findIndex(c=>c.bearing===bearing && c.kind===kind);
    if (i>=0) this.cues.splice(i,1);
    this.cues.push(cue);
    return cue;
  }

  pass(g,pan,lag=0) {
    // Centred stereo has no reliable side. The mixer already checked
    // closest approach, cover and whether the shot missed the player.
    if(!g.player.alive || !(Math.abs(pan)>=.2)) return;
    const side=Math.sign(pan),cue={kind:'whiz',side,at:Math.max(0,g.time-lag)};
    if(!this.enabled(g)) return cue;
    const i=this.cues.findIndex(e=>e.side===side);
    if(i>=0) {
      if(this.cues[i].at>=cue.at) return cue;
      this.cues.splice(i,1);
    }
    // Several projectiles can pass within one physics step, out of order.
    insertEffect(this.cues,cue,'at');
    return cue;
  }

  project(g,c,yaw,compact=false) {
    if (!this.enabled(g) || !g.player.alive) this.reset();
    while (this.cues.length && g.time-this.cues[0].at>=STEP_LIFE-1e-7) this.cues.shift();
    return this.review(this.cues,g.time,undefined,c,yaw,compact?'compact':'radar');
  }

  placePasses(markers,contacts) {
    let left,right;
    for(const marker of markers) {
      if(marker.kind!=='whiz') continue;
      if(marker.side<0) {
        fitPass(marker,this.left,contacts);
        left=marker;
      } else {
        fitPass(marker,this.right,contacts);
        right=marker;
      }
      contacts.push(marker);
    }
    this.left=left;this.right=right;
  }

  // Live play and seeking share two outer bearings. Let a pin or
  // reload survive a nearby step until the icon starts fading. Within
  // a priority, the newest sound wins, including on the same tick.
  review(events,time,life,c,yaw,view='dial') {
    let left,right,first,second,high=-1,low=-1;
    for(let i=events.length-1;i>=0;i--) {
      const cue=events[i],age=time-cue.at;
      if(age>=STEP_LIFE-1e-7) break;
      if(age< -1e-7 || cue.life!==life) continue;
      if(cue.kind==='whiz') {
        if(age<passLife-1e-7) {
          if(cue.side<0) left??=cue;
          else right??=cue;
        }
        continue;
      }
      const rank=age>STEP_LIFE-.25 ? 0 : cue.kind==='pin' ? 2 : cue.kind==='reload' ? 1 : 0;
      if(rank>high) {
        if(first?.bearing!==cue.bearing) { second=first;low=high; }
        first=cue;high=rank;
      } else if(rank>low && first.bearing!==cue.bearing) {
        second=cue;low=rank;
      }
    }
    const markers=[];
    if(second) markers.push(projectCue(second,time,c,yaw,layouts[view]));
    if(first) markers.push(projectCue(first,time,c,yaw,layouts[view]));
    if(left) markers.push(passMarker(left,time,c,view));
    if(right) markers.push(passMarker(right,time,c,view));
    return markers;
  }

  drawLegend(container) {
    for(const canvas of container.querySelectorAll('canvas')) {
      const ctx=canvas.getContext('2d');
      ctx.save();
      ctx.translate(canvas.width/2,canvas.height/2);
      icon(ctx,canvas.dataset.cue);
      ctx.restore();
    }
  }

  drawReview(canvas,markers,tr) {
    if(!markers.length) {
      if(!canvas.hidden) canvas.hidden=true;
      return;
    }
    if(canvas.hidden) canvas.hidden=false;
    const ctx=canvas.getContext('2d'),c=canvas.width/2;
    const names=tr('review.bearings').split('|');
    const directions=markers.map(({a,level,kind})=>{
      const name=names[(Math.round(a/sector)%8+8)%8];
      return tr('bearing.'+kind)+' · '+name+(level?' · '+tr(level>0?'rescue.above':'rescue.below'):'');
    });
    const label=[tr('set.steps'),...directions].join(' · ');
    if(label!==canvas.getAttribute('aria-label')) canvas.setAttribute('aria-label',label);
    ctx.clearRect(0,0,c*2,c*2);
    ctx.save();
    ctx.globalAlpha=Math.max(...markers.map(cue=>cue.alpha));
    ctx.fillStyle='#05111dcc';ctx.strokeStyle='#bdd6e666';ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(c,c,c-6,0,2*Math.PI);ctx.fill();ctx.stroke();
    ctx.fillStyle='#eef3f8';
    ctx.beginPath();ctx.moveTo(c,c-24);ctx.lineTo(c+17,c+17);ctx.lineTo(c,c+8);ctx.lineTo(c-17,c+17);ctx.closePath();ctx.fill();
    ctx.restore();
    this.draw(ctx,c,markers);
  }

  draw(ctx,c,markers) {
    for (const cue of markers) {
      const {a,kind='step'}=cue;
      ctx.save();
      ctx.globalAlpha=cue.alpha;
      if(kind!=='whiz') {
        ctx.strokeStyle=colors[kind];
        ctx.lineWidth=5;
        ctx.beginPath();
        if(cue.north) {
          // Leave room for the upright letter even as the radar rotates.
          ctx.arc(c,c,c-6,a-.28,a-.08);
          ctx.stroke();ctx.beginPath();
          ctx.arc(c,c,c-6,a+.08,a+.28);
        } else ctx.arc(c,c,c-6,a-.28,a+.28);
        ctx.stroke();
      }
      ctx.translate(cue.x,cue.y);
      ctx.save();
      ctx.scale(cue.r/17,cue.r/17);
      icon(ctx,kind);
      ctx.restore();
      if (cue.level) {
        const base=cue.lift+3*cue.level,tip=cue.lift-3*cue.level;
        ctx.lineJoin='round';
        ctx.beginPath();ctx.moveTo(-8,base);ctx.lineTo(0,tip);ctx.lineTo(8,base);
        ctx.strokeStyle='#0e1824';ctx.lineWidth=9;ctx.stroke();
        ctx.strokeStyle=colors[kind];ctx.lineWidth=5;ctx.stroke();
      }
      ctx.restore();
    }
  }
}
