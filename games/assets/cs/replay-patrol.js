// Record what the patrol actually perceived. Never cast a new ray from
// the replay camera or consult a guard's later position to explain a cue.
export class PatrolNotes {
  constructor() {
    this.reactions=[];
    this.level=0;
    this.until=-Infinity;
    this.first=null;
  }

  listen(actor,x,y,z,strength,cue) {
    const p=actor.body.pos;
    this.reactions.push({actor,cue,strength,distance:Math.hypot(x-p.x,y-p.y,z-p.z),
      searching:actor.state==='investigate'});
  }

  witness(actor,victim) {
    const distance=actor.body.pos.distanceTo(victim.body.pos);
    this.reactions.push({actor,distance,fallen:victim.name,strength:1-distance/26});
  }

  // Several guards can hear the same boot. Keep the strongest response
  // at each stage and wait out brief losses of sight before a new contact.
  sample(time,actors,player) {
    if(time>=this.until) this.level=0;
    let choice=null, rank=0, strength=-Infinity;
    if(player.alive) for(const reaction of this.reactions) {
      const actor=reaction.actor;
      if(!actor.alive) continue;
      const stage=reaction.fallen ? 3 : !reaction.searching && actor.state==='investigate' ? 2 : 1;
      if(stage<rank || (stage===rank && reaction.strength<=strength)) continue;
      choice=reaction;
      rank=stage;
      strength=reaction.strength;
    }
    this.reactions.length=0;
    if(!player.alive) return null;
    for(const actor of actors) {
      if(!actor.alive || !actor.sees) continue;
      if(this.level===4) {this.until=time+2.5;return null;}
      const distance=actor.body.pos.distanceTo(player.body.pos);
      if(rank===4 && choice.distance<=distance) continue;
      const cue=!player.body.onGround?'airborne':player.crouching?'crouched':'standing';
      choice={actor,cue,distance};
      rank=4;
    }
    if(!choice || rank<this.level) return null;
    this.until=time+2.5;
    if(this.level===rank) return null;
    this.level=rank;
    const {actor,cue,distance,fallen}=choice;
    const entry={action:actions[rank],observer:actor.idx,name:actor.name,range:Math.round(distance)};
    if(fallen) entry.fallen=fallen;
    else entry.cue=cue;
    if(this.first===null) this.first=time;
    return entry;
  }
}

const actions=['','heard','search','witness','spotted'];

export function observerSlot(event) {
  const index=event?.kind==='notice' ? event.observer : event?.kind==='hurt' ? event.shooter : null;
  return Number.isInteger(index) && index>=0 ? index : -1;
}

// A selected observer takes priority at the mark. Between marks keep
// the usual attacker camera, or the nearest patrol when nobody hit us.
export function nearestObserver(track,time,selected,attacker) {
  let best=null,gap=Infinity;
  for(const e of track.events) {
    if(e.kind!=='notice' || e.time<track.startTime || e.time>track.end || observerSlot(e)<0) continue;
    const d=Math.abs(e.time-time);
    if(e===selected && d<1e-6) return e;
    if(d<=gap) {gap=d;best=e;}
  }
  if(gap<1e-6 && (!attacker || Math.abs(attacker.time-time)>=1e-6)) return best;
  return attacker || best;
}
