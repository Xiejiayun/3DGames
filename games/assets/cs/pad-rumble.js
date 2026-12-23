// Duration in ms, low and high frequency motors, interruption priority.
// Feedback belongs to the local action, independent of audio and replays.
const effects={
  toss:[36,.11,.24,1],soft:[28,.07,.15,1],
  scrape:[30,.08,.37,1],blade:[54,.31,.53,2],
  pistol:[35,.17,.46,2],ar:[41,.28,.49,2],sniper:[87,.59,.69,2],
  armor:[57,.35,.78,3],hurt:[76,.72,.52,3],blast:[115,.88,.61,3],
  fall:[91,.74,.29,3],test:[86,.53,.48,4],
};
const levels={off:0,light:.45,normal:1};

function output(pad) {
  // Some browsers expose an empty list or throw on access in iframes.
  try {
    const dual=pad?.vibrationActuator;
    if(typeof dual?.playEffect==='function' &&
       (dual.effects ? dual.effects.includes('dual-rumble') : dual.type==='dual-rumble')) {
      return {
        play:(duration,strongMagnitude,weakMagnitude)=>dual.playEffect('dual-rumble',
          {startDelay:0,duration,strongMagnitude,weakMagnitude}),
        stop:()=>typeof dual.reset==='function'?dual.reset():
          dual.playEffect('dual-rumble',{startDelay:0,duration:0,strongMagnitude:0,weakMagnitude:0}),
      };
    }
    const single=pad?.hapticActuators?.[0];
    if(typeof single?.pulse==='function') return {
      play:(duration,strong,weak)=>single.pulse(Math.max(strong,weak),duration),
      stop:()=>single.pulse(0,0),
    };
  } catch { /* Controller input still works without vibration. */ }
  return null;
}

export class PadRumble {
  constructor(level,onChange=()=>{}) {
    this.level=Object.hasOwn(levels,level)?level:'off';
    this.onChange=onChange;
    this.output=this.pending=this.current=null;
    this.blocked=false;
  }

  connect(pad) {
    this.stop();
    this.output=output(pad);
    this.blocked=false;
    this.onChange();
  }

  select(level,now) {
    if(!Object.hasOwn(levels,level)) return;
    this.stop();
    this.level=level;
    this.blocked=false;
    this.onChange();
    this.queue('test');
    this.flush(now);
  }

  stop() {
    this.pending=null;
    if(!this.current) return;
    this.current=null;
    try { Promise.resolve(this.output.stop()).catch(()=>{}); }
    catch { /* A disconnect can invalidate the handle before reset. */ }
  }

  // A slow display can span several simulation steps. Play only the most
  // important action in a frame, favouring the harder hit on a tie.
  queue(action,strength=1) {
    if(!this.output || this.blocked || this.level==='off' || !Number.isFinite(strength) || strength<=0) return;
    const [duration,strong,weak,priority]=effects[action];
    const gain=levels[this.level]*Math.min(1,strength);
    const rank=priority+gain*(strong+weak)*.25;
    if(this.pending && this.pending.rank>=rank) return;
    this.pending={duration,strong:gain*strong,weak:gain*weak,rank};
  }

  flush(now) {
    const effect=this.pending;
    if(!effect) return;
    this.pending=null;
    const old=this.current;
    if(old && now<old.until && effect.rank<=old.rank) return;
    this.current=effect;
    effect.until=now+effect.duration;
    const settled=ok=>{
      // A previous request can finish after a stronger hit or reconnect.
      if(this.current!==effect) return;
      this.current=null;
      if(!ok) { this.blocked=true;this.onChange(); }
    };
    try {
      Promise.resolve(this.output.play(effect.duration,effect.strong,effect.weak))
        .then(value=>settled(value!==false),()=>settled(false));
    } catch { settled(false); }
  }
}
