// Use the stable blue roster number. An enemy can have the same index
// and a callsign can be reused after a rematch.
import { BEACONS, occupiesBeacon, signalSeconds } from './signal-rules.js';
import { displayedHealth } from './vitals.js';

export function recordAllies(tape,match,frame,previous) {
  const {allies,point,round}=match;
  const rows=frame.allies??=[];
  for(const [i,actor] of allies.entries()) {
    const slot=i+1, prior=previous?.allies?.[i];
    const here=point && occupiesBeacon(actor,point) ? BEACONS[round.leg] : '';
    const hp=actor.alive ? displayedHealth(actor.hp) : 0;
    const action=prior && (!prior.hp && hp ? 'back' : here && here!==prior.here ? 'arrive' : null);
    const row=rows[i]??={};
    row.hp=hp;
    row.back=actor.respawn;
    row.shield=actor.shield;
    row.here=here;
    row.yaw=actor.yaw;
    if(action) {
      frame.pinned=true;
      tape.event(frame.time,'ally',{ally:slot,action,tag:here});
    }
  }
}

// Prefer the last active contribution over an injury or a return.
// Quiet stretches can still be watched from the beginning of the ending.
export function allyTarget(tape,slot) {
  if(tape.recording || tape.duration<.5) return null;
  let target={ally:slot,track:tape},best=-1;
  for(const track of [tape.highlight,tape]) {
    if(!track) continue;
    for(const event of track.events) {
      if(event.kind!=='ally' || event.ally!==slot || event.time<track.startTime || event.time>track.end) continue;
      const rank=event.action==='hurt' || event.action==='back' ? 0 : 1;
      if(rank>best || (rank===best && event.time>=target.event.time)) {
        target={ally:slot,track,event};
        best=rank;
      }
    }
  }
  return target;
}

// Keep the main score and green flags on every camera. Bullet marks
// belong to the chosen combatant, even at exactly the same time.
export function bookmark(event,slot) {
  if(event.kind==='objective') return 'objective';
  if(slot) return event.kind==='ally' && event.ally===slot ? event.action : null;
  const k=event.kind;
  return k==='hit'||k==='kill'||k==='hurt'||k==='miss' ? k : null;
}

export function allyVitals(row,elapsed,hit,tr) {
  const hp=hit?.hp??row.hp;
  if(!hp) return tr('board.back',{n:Math.max(1,signalSeconds(row.back-elapsed))});
  if(row.shield>elapsed+1e-7) return tr('board.shield')+' · '+hp+' HP';
  return hp+' HP';
}
