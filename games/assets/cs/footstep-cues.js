import { canPlayEffects } from './acoustics.js';

const sector=Math.PI/4;
const modes=['muted','on','off'];
const storageKey='midnight-port.footsteps';
export const STEP_LIFE=.7;

function projectCue({bearing,level,at},time,c,yaw) {
  const a=bearing*sector+yaw;
  return {a,level,alpha:Math.min(1,(STEP_LIFE-time+at)*4),
    x:c+Math.cos(a)*(c-46),y:c+Math.sin(a)*(c-46)};
}

// Save only a broad bearing from the moment of the step. The display rotates
// with the player and cannot follow the source between sounds.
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

  reset() { this.cues.length=0; }

  hear(g,source,spatial) {
    if (!spatial || spatial.vol<.14 || spatial.dist>20 || !g.player.alive) return;
    const pos=g.player.body.pos;
    const dx=source.x-pos.x,dz=source.z-pos.z,dy=source.y-pos.y;
    if (dx*dx+dz*dz<.04) return;
    const bearing=(Math.round(Math.atan2(dz,dx)/sector)+8)%8;
    const level=Math.abs(dy)>1.8?Math.sign(dy):0;
    const cue={bearing,level,at:g.time};
    // A later muted replay can show the original bearing even if audio
    // was available when the player heard it.
    if(!this.enabled(g)) return cue;
    const i=this.cues.findIndex(c=>c.bearing===bearing);
    if (i>=0) this.cues.splice(i,1);
    this.cues.push(cue);
    if (this.cues.length>2) this.cues.shift();
    return cue;
  }

  project(g,c,yaw) {
    if (!this.enabled(g) || !g.player.alive) this.reset();
    while (this.cues.length && g.time-this.cues[0].at>=STEP_LIFE-1e-7) this.cues.shift();
    return this.cues.map(cue=>projectCue(cue,g.time,c,yaw));
  }

  // Seek directly to the two most recent distinct bearings. The cues
  // contain the sound heard then, never the actor's later position.
  review(events,time,life,c,yaw) {
    const markers=[];
    let seen=0;
    for(let i=events.length-1;i>=0 && markers.length<2;i--) {
      const cue=events[i],age=time-cue.at;
      if(age>=STEP_LIFE-1e-7) break;
      if(age< -1e-7 || cue.life!==life || (seen & (1<<cue.bearing))) continue;
      markers.unshift(projectCue(cue,time,c,yaw));
      seen|=1<<cue.bearing;
    }
    return markers;
  }

  drawReview(canvas,markers,tr) {
    if(!markers.length) {
      if(!canvas.hidden) canvas.hidden=true;
      return;
    }
    if(canvas.hidden) canvas.hidden=false;
    const ctx=canvas.getContext('2d'),c=canvas.width/2;
    const names=tr('review.bearings').split('|');
    const directions=markers.map(({a,level})=>{
      const name=names[(Math.round(a/sector)%8+8)%8];
      return level ? name+' · '+tr(level>0?'rescue.above':'rescue.below') : name;
    });
    const label=[tr('set.steps'),...directions].join(' · ');
    if(label!==canvas.getAttribute('aria-label')) canvas.setAttribute('aria-label',label);
    ctx.clearRect(0,0,c*2,c*2);
    ctx.save();
    ctx.globalAlpha=Math.max(markers[0].alpha,markers[1]?.alpha??0);
    ctx.fillStyle='#05111dcc';ctx.strokeStyle='#bdd6e666';ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(c,c,c-6,0,2*Math.PI);ctx.fill();ctx.stroke();
    ctx.fillStyle='#eef3f8';
    ctx.beginPath();ctx.moveTo(c,c-24);ctx.lineTo(c+17,c+17);ctx.lineTo(c,c+8);ctx.lineTo(c-17,c+17);ctx.closePath();ctx.fill();
    ctx.restore();
    this.draw(ctx,c,markers);
  }

  draw(ctx,c,markers) {
    for (const cue of markers) {
      const {a}=cue;
      ctx.save();
      ctx.globalAlpha=cue.alpha;
      ctx.strokeStyle='#ffdfa0';
      ctx.lineWidth=5;
      ctx.beginPath(); ctx.arc(c,c,c-6,a-.28,a+.28); ctx.stroke();
      ctx.translate(cue.x,cue.y);
      ctx.fillStyle='#0e1824'; ctx.beginPath(); ctx.arc(0,0,17,0,2*Math.PI); ctx.fill();
      ctx.fillStyle='#ffdfa0';
      for (const side of [-1,1]) {
        ctx.save();
        ctx.translate(side*5,side*3); ctx.rotate(.14*side);
        ctx.beginPath(); ctx.ellipse(0,-3,3.7,6,0,0,2*Math.PI); ctx.fill();
        ctx.fillRect(-3,5,6,4);
        ctx.restore();
      }
      if (cue.level) {
        ctx.beginPath(); ctx.moveTo(-7,-17*cue.level); ctx.lineTo(0,-23*cue.level); ctx.lineTo(7,-17*cue.level);
        ctx.strokeStyle='#0e1824'; ctx.lineWidth=8; ctx.stroke();
        ctx.strokeStyle='#ffdfa0'; ctx.lineWidth=4; ctx.stroke();
      }
      ctx.restore();
    }
  }
}
