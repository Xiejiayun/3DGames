const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
const soleHeight=.12;

// Catch peaks left by the compressor during simultaneous shots and blasts.
// Keep the normal mix linear and round off only the loudest transients.
// WaveShaper clamps its input at ±1, so feed it half-scale and restore
// the amplitude in the curve. The centre sample must remain exactly zero.
export function peakCurve() {
  const curve=new Float32Array(2049);
  for(let i=0;i<curve.length;i++) {
    const x=(i-1024)/512,a=Math.abs(x);
    curve[i]=a<=.84 ? x : Math.sign(x)*(.84+.14*Math.tanh((a-.84)/.14));
  }
  return curve;
}

// Set the user level last. Otherwise reducing volume also reduces gain
// compression, and sound already in the lookahead buffer escapes a mute.
export function connectOutput(ctx,master) {
  const compressor=ctx.createDynamicsCompressor();
  compressor.threshold.value=-16;
  compressor.knee.value=20;
  compressor.ratio.value=8;
  compressor.attack.value=.002;
  compressor.release.value=.22;
  const scale=ctx.createGain(),limit=ctx.createWaveShaper(),output=ctx.createGain();
  scale.gain.value=.5;
  limit.curve=peakCurve();
  output.gain.value=0;
  master.connect(compressor);
  compressor.connect(scale);
  scale.connect(limit);
  limit.connect(output);
  // A scheduled gain change alone can land one sample late. Keep the
  // graph running through a silent sink so the compressor also drains
  // during mute instead of replaying its buffered attack on unmute.
  const silence=ctx.createGain();
  silence.gain.value=0;
  silence.connect(ctx.destination);
  let target=ctx.destination;
  output.connect(target);
  return {
    gain:output.gain,
    setLevel(level) {
      const now=ctx.currentTime, next=level>0 ? ctx.destination : silence;
      if(next!==target) {
        output.disconnect();
        output.connect(next);
        target=next;
      }
      output.gain.cancelScheduledValues(now);
      if(level>0) output.gain.setTargetAtTime(level,now,.015);
      else output.gain.setValueAtTime(0,now);
    },
  };
}

// A suspended live context freezes currentTime. Queuing a burst then
// would play it all at once on resume. Offline mixes schedule ahead.
export function canPlayEffects(sound) {
  const ctx=sound.ctx;
  return !!(sound.ready && !sound.muted && !sound.background &&
    (ctx?.state==='running' || (ctx?.state==='suspended' && typeof ctx.startRendering==='function')));
}

// Let a footstep outlive a louder shot without extending the shot itself.
// Levels have independent hold times, even when they arrive in one tick.
export class NoiseMeter {
  constructor() {
    this.last=new Float64Array(3);
    this.reset();
  }

  reset() { this.last.fill(-Infinity); }

  note(time,radius) {
    if(radius>.5) this.last[radius>22 ? 2 : radius>9.5 ? 1 : 0]=time;
  }

  level(time) {
    for(let i=2;i>=0;i--) if(time-this.last[i]<=.55) return i+1;
    return 0;
  }
}

// A volley can start on both flanks in one simulation tick. Keep a second
// voice for a new bearing or a louder arrival, without extending the hold
// on the first voice. Shots and footsteps have independent limits.
export class SpatialLimiter {
  constructor(interval,minimum) {
    this.interval=interval;
    this.minimum=minimum;
    this.reset();
  }

  reset() { this.next=this.extra=-Infinity; }

  admit(time,{vol,pan}) {
    if(vol<this.minimum) return false;
    if(time+1e-7>=this.next) {
      this.next=time+this.interval;
      this.pan=pan;
      this.volume=vol;
      return true;
    }
    if(time+1e-7<this.extra || (Math.abs(pan-this.pan)<=.5 && vol<this.volume*1.25)) return false;
    this.extra=time+this.interval;
    return true;
  }
}

// Only the ring at the contact can draw a distant patrol. The local
// volume slider and the distance to the shooter have no part in it.
export function impactRadius(material) {
  switch(material) {
    case 'metal': return 14;
    case 'wood': return 10;
    case 'wet': case 'sand': return 8;
    case 'snow': return 6;
    default: return 12;
  }
}

// Audio queries use their own hit record. Some sounds are triggered while
// the weapon or grenade code is still using the last gameplay ray.
export class Acoustics {
  constructor() {
    this.hit={};
    this.ear={x:0,y:0,z:0};
    // Keep the strongest material on the path. A thin railing must not
    // conceal a solid wall farther along the same ray, in either direction.
    this.accept=(c,entry,exit)=>{
      if (exit-Math.max(entry,.075)<1e-5) return false; // grazing a corner
      const thin=c.kind===0 && !c.ground && Math.min(c.maxX-c.minX,c.maxY-c.minY,c.maxZ-c.minZ)<.25;
      const weight=thin ? .43 : c.mat==='wood' ? .64 : 1;
      this.cover=Math.max(this.cover,weight);
      return weight===1;
    };
  }

  obstruction(world,listener,dx,dy,dz,d) {
    if (!world || d<.16) return 0;
    this.cover=0;
    world.raycast(listener.x,listener.y,listener.z,dx/d,dy/d,dz/d,d-.075,null,this.hit,this.accept);
    return this.cover;
  }

  // Patrols and beacon squads listen to the same surface path as the
  // player. The distance budget still depends on stance and difficulty,
  // independently of the local volume setting and stereo mix.
  audibility(world,p,height,source,radius,kind) {
    const impact=kind==='impact',dx=source.x-p.x,dy=source.y-p.y,dz=source.z-p.z;
    // Use the actual contact height for bullets, including on walls and
    // overhead decks. Keep the existing floor penalty for footsteps.
    const distance=Math.hypot(dx,impact?dy-height:dy*1.4,dz);
    if(!(radius>0) || distance>radius) return -1;
    if(impact || kind==='step' || kind==='thud') {
      const ear=this.ear;
      ear.x=p.x;ear.y=p.y+height;ear.z=p.z;
      const rise=source.y+(impact ? 0 : soleHeight)-ear.y;
      const cover=this.obstruction(world,ear,dx,rise,dz,impact ? distance : Math.hypot(dx,rise,dz));
      radius*=1-(impact ? 1 : .35)*cover;
      if(radius<=0) return -1;
    } else if(kind!=='shot' && kind!=='blast' && distance>radius*.65 &&
      !world.lineClear(source.x,source.y+1,source.z,p.x,p.y+height,p.z,null,this.hit)) return -1;
    return 1-distance/radius;
  }

  sample(world,listener,pos,ref=16,lift=0) {
    if (!pos) return {vol:1,pan:0,lp:20000,dist:0,cover:0};
    const dx=pos.x-listener.x,dy=pos.y+lift-listener.y,dz=pos.z-listener.z;
    const d=Math.hypot(dx,dy,dz), inverse=d>.05?1/d:0;
    const cs=Math.cos(listener.yaw), sn=Math.sin(listener.yaw);
    const behind=clamp((dx*sn+dz*cs)*inverse,0,1);
    const cover=this.obstruction(world,listener,dx,dy,dz,d);
    const fall=ref/(ref+d)*clamp(1.15-d/150,0,1);
    // Rear sources lose some brightness. Occluded sounds also lose direct
    // energy and stereo width, so a wall does not sound like open ground.
    const gain=(1-.1*behind)*(1-.54*cover);
    const pan=(dx*cs-dz*sn)*inverse*.82*(1-.35*cover);
    const air=19000*Math.exp(-d/40);
    const lowpass=air*(1-.58*behind)/(1+5.2*cover);
    return {vol:fall*gain,pan,lp:clamp(lowpass,850,19000),dist:d,cover,gain};
  }

  // Use the perpendicular projection onto the actual segment. A shot
  // stopped by cover short of the listener is an impact, not a flyby.
  nearMiss(listener,ox,oy,oz,dx,dy,dz,length) {
    const t=(listener.x-ox)*dx+(listener.y-oy)*dy+(listener.z-oz)*dz;
    if(t<=0 || t>=length) return null;
    const x=ox+dx*t, y=oy+dy*t, z=oz+dz*t;
    if((x-listener.x)**2+(y-listener.y)**2+(z-listener.z)**2>=1.4*1.4) return null;
    return {x,y,z};
  }

  step(world,listener,pos,strength) {
    const s=this.sample(world,listener,pos,16,soleHeight);
    const fall=clamp(1-s.dist/(10+19*strength),0,1);
    s.vol=1.3*Math.pow(fall,1.6)*s.gain;
    s.lp=Math.min(s.lp,clamp(17000*Math.exp(-s.dist/24),2600,17000));
    return s;
  }
}
