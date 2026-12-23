import { canPlayEffects } from './acoustics.js';

const sector=Math.PI/4, life=.7;
const modes=['muted','on','off'];
const storageKey='midnight-port.footsteps';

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
    if (!spatial || spatial.vol<.14 || spatial.dist>20 || !g.player.alive || !this.enabled(g)) return;
    const pos=g.player.body.pos;
    const dx=source.x-pos.x,dz=source.z-pos.z,dy=source.y-pos.y;
    if (dx*dx+dz*dz<.04) return;
    const bearing=(Math.round(Math.atan2(dz,dx)/sector)+8)%8;
    const level=Math.abs(dy)>1.8?Math.sign(dy):0;
    const i=this.cues.findIndex(c=>c.bearing===bearing);
    if (i>=0) this.cues.splice(i,1);
    this.cues.push({bearing,level,at:g.time});
    if (this.cues.length>2) this.cues.shift();
  }

  project(g,c,yaw) {
    if (!this.enabled(g) || !g.player.alive) this.reset();
    while (this.cues.length && g.time-this.cues[0].at>=life) this.cues.shift();
    return this.cues.map(({bearing,level,at})=>{
      const a=bearing*sector+yaw;
      return {a,level,alpha:Math.min(1,(life-g.time+at)*4),
        x:c+Math.cos(a)*(c-46),y:c+Math.sin(a)*(c-46)};
    });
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
