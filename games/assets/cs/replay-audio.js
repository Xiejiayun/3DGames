// Only synthesized game effects are stored, as timestamped cues with
// source positions. Playback has its own listener, rate limits and output.
export class ReplayAudio {
  constructor(game,tape) {
    this.sound=game.sound;
    this.tape=tape;
    this.index=0;
    this.channel=null;
    this.sound.capture=(kind,pos,value,amount)=>{
      if(!tape.recording) return;
      const origin=pos || (kind==='step' ? game.player.body.pos : game.player.eye);
      tape.sound(game.time,kind,origin,!pos,value,amount);
    };
  }

  cut() {
    if(!this.channel) return;
    this.channel.master.disconnect();
    this.channel=null;
  }

  seek(time) {
    this.cut();
    const cues=this.tape.sounds;
    this.index=0;
    while(this.index<cues.length && cues[this.index].time<time-1e-7) this.index++;
  }

  advance(time,view,following,world=this.sound.world) {
    const {sound,tape}=this, cues=tape.sounds;
    const silent=!sound.ready || sound.muted || sound.background || sound.ctx.state!=='running';
    if(silent) this.cut();
    while(this.index<cues.length && cues[this.index].time<=time+1e-7) {
      const cue=cues[this.index++];
      // Drop obsolete sounds after a stalled frame. A seek moves the
      // cursor directly and never replays the span that was skipped.
      if(silent || time-cue.time>.15) continue;
      const fx=this.channel??=sound.playback();
      fx.world=world;
      const {x,y,z}=view.position;
      fx.setListener(x,y,z,view.rotation.y);
      const source=cue.local && !following ? null : cue;
      switch(cue.kind) {
        case 'shot': fx.shot(cue.value,source); break;
        case 'whiz': fx.whiz(cue); break;
        case 'tick': fx.nadeTick(cue.value,cue); break;
        case 'drum': fx.drumFire(cue); break;
        case 'step': fx.footstep({pos:source,mat:cue.value,k:cue.amount}); break;
        case 'land': fx.land(cue.amount,cue.value); break;
        case 'reload': fx.reloadClick(cue.value,source); break;
        case 'blast': fx.explosion(cue,cue.value); break;
        case 'smoke': fx.smokeHiss(cue); break;
        case 'bounce': fx.bounce(cue,cue.value,cue.amount); break;
        case 'pin': fx.pin(); break;
        case 'knife': fx.knife(); break;
        case 'stab': fx.knifeHit(cue.value); break;
        case 'bolt': fx.boltAction(); break;
        case 'marker': fx.hitmarker(cue.value,cue.amount); break;
        case 'pickup': fx.pickup(cue); break;
        case 'impact': fx.impact(cue,cue.value); break;
        case 'hurt': fx.hurt(); break;
        case 'armor': fx.armorHit(); break;
      }
    }
  }
}
