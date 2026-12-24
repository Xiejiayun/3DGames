import { passingPoint, TRACER_WINDOW } from './replay-tracer.js';
import { canPlayEffects } from './acoustics.js';

// Only synthesized game effects are stored, as timestamped cues with
// source positions. Playback has its own listener, rate limits and output.
export class ReplayAudio {
  constructor(game,tape) {
    this.sound=game.sound;
    this.tape=tape;
    this.index=0;
    this.heard=new WeakSet();
    this.channel=null;
    this.sound.capture=(kind,pos,value,amount,local=!pos,foot,lag)=>{
      if(!tape.recording) return;
      // Only steps and landings originate at the feet. Weapon cues
      // provide their own contact point after the final stance update.
      const base=kind==='step' || kind==='land';
      const origin=pos || (base ? game.player.body.pos : game.player.eye);
      if(kind==='shot' && amount?.yaw!=null) {
        // Listener is reused every tick. Freeze the ear and the cover
        // together, including shots recorded with sound switched off.
        amount={...amount};
        if(game.map?.drums?.length) {
          amount.drums=0;
          for(const d of game.map.drums) if(d.done) amount.drums|=1<<d.i;
        }
      }
      tape.sound(game.time,kind,origin,local,value,amount,foot,lag);
    };
  }

  cut() {
    if(!this.channel) return;
    this.channel.master.disconnect();
    this.channel=null;
    this.outputContext=null;
  }

  seek(time) {
    this.cut();
    const cues=this.tape.sounds;
    this.heard=new WeakSet();
    this.previous=time-1e-7;
    this.originalThrough=-Infinity;
    this.index=0;
    while(this.index<cues.length && cues[this.index].time<time-1e-7) this.index++;
  }

  listen(view,world) {
    if(this.channel && this.outputContext!==this.sound.ctx) this.cut();
    this.outputContext=this.sound.ctx;
    const fx=this.channel??=this.sound.playback();
    fx.world=world;
    const {x,y,z}=view.position;
    fx.setListener(x,y,z,view.rotation.y);
    return fx;
  }

  advance(time,view,following,world=this.sound.world,cover) {
    const {sound,tape}=this, cues=tape.sounds;
    const silent=!canPlayEffects(sound);
    if(silent) this.cut();
    const until=time+1e-7;
    while(this.index<cues.length && cues[this.index].time<=until) {
      const cue=cues[this.index++];
      if(following ? cue.kind==='whiz' : cue.kind==='distantStep') continue;
      if(cue.kind==='whiz' && cue.value?.incoming) {
        // The same shot can pass a shoulder camera before the original
        // listener. A cut between them must not sound the pass twice.
        if(this.heard.has(cue.value)) continue;
        this.heard.add(cue.value);
      }
      // Count a pass even during a silent interval. Do not queue the
      // skipped sound for a later camera or for an audio device restart.
      if(silent || time-cue.time>.15) continue;
      const fx=this.listen(view,world);
      const source=cue.local && !following ? null : cue;
      switch(cue.kind) {
        case 'shot': {
          // A turn between playback frames must not put the direct
          // attack or wall reflection on the other side of the player.
          const ear=!following && cue.amount;
          if(ear?.yaw!=null) fx.setListener(ear.x,ear.y,ear.z,ear.yaw);
          const mask=cover?.mask;
          if(mask!=null && ear?.drums!=null && mask!==ear.drums) {
            // A barrel fell between the trigger and this playback frame.
            // Ray tests happen synchronously, before Web Audio plays.
            try {
              fx.world=cover.coverAt(ear.drums);
              fx.shot(cue.value,source,cue);
            } finally {
              cover.coverAt(mask);
              fx.world=world;
            }
          } else fx.shot(cue.value,source,cue);
          break;
        }
        case 'beacon': fx.beacon(cue.value); break;
        case 'whiz': fx.whiz(cue,cue.amount); break;
        case 'tick': fx.nadeTick(cue.value,cue); break;
        case 'drum': fx.drumFire(cue); break;
        case 'distantStep':
        case 'step': fx.footstep({pos:source,mat:cue.value,k:cue.amount,foot:cue.foot}); break;
        case 'land': fx.land(cue.amount,cue.value,source); break;
        case 'shell': fx.shell(cue.value.heavy,cue,cue.value.mat,cue.amount,cue.value.frequency); break;
        case 'fall': fx.bodyFall(cue); break;
        case 'crunch': fx.crunch(source); break;
        case 'reload': fx.reloadClick(cue.value,source); break;
        case 'blast': fx.explosion(cue,cue.value); break;
        case 'smoke': fx.smokeHiss(cue); break;
        case 'splash': fx.splash(cue,cue.value); break;
        case 'bounce': fx.bounce(cue,cue.amount,cue.value); break;
        case 'pin': fx.pin(source); break;
        case 'throw': fx.toss(source); break;
        case 'knife': fx.knife(source); break;
        case 'stab': fx.knifeHit(cue.value,source); break;
        case 'bolt': fx.boltAction(source,cue.value); break;
        case 'dry': fx.dryFire(source); break;
        case 'switch': fx.switchWeapon(source); break;
        case 'marker': fx.hitmarker(cue.value,cue.amount); break;
        case 'pickup': fx.pickup(cue); break;
        case 'impact': fx.impact(cue,cue.value); break;
        case 'hurt': fx.hurt(source); break;
        case 'armor': fx.armorHit(source); break;
      }
    }
    // Only the recorded first-person view uses the original near miss.
    // For a moving camera, match the trace once as its tip goes by.
    const from=Math.max(time-.15,this.previous??-Infinity);
    this.previous=until;
    // Old instantaneous cues and outgoing shots are finished on a cut.
    // Incoming rounds can still be in flight and have their own identity.
    if(!following) this.originalThrough=until;
    if(silent || !following || !tape.events || from>=until) return;
    for(let i=tape.events.length-1;i>=0;i--) {
      const e=tape.events[i],age=time-e.time;
      if(age>TRACER_WINDOW) break;
      if(e.time<=this.originalThrough && !e.incoming) continue;
      if(e.time>until || e.kind!=='line' || this.heard.has(e)) continue;
      const p=passingPoint(sound.acoustics,view.position,e,from,until);
      if(!p) continue;
      if(this.listen(view,world).whiz(p)!==false) this.heard.add(e);
    }
  }
}
