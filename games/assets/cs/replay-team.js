// Use the stable blue roster number. An enemy can have the same index
// and a callsign can be reused after a rematch.
import { BEACONS, occupiesBeacon, reinforcementLeg, signalSeconds } from './signal-rules.js';
import { displayedHealth } from './vitals.js';

// Many squad members may fire on adjacent ticks. A full pinned pose
// for each release can push the start out of the 12-second replay.
// All samples of the same shield share one interval. Close it once,
// leaving the original remaining time intact for earlier seeks.
export function trackShield(active,actor,time) {
  const interval=active.get(actor);
  if(actor.alive && actor.shield>0) {
    if(!interval) active.set(actor,{end:Infinity});
  } else if(interval) {
    interval.end=time;
    active.delete(actor);
  }
}

export function recordLife(row,actor,round,delay=0,active) {
  row.protection=active?.get(actor);
  row.shield=actor.alive ? actor.shield || 0 : 0;
  row.back=actor.alive ? 0 : delay;
  row.base=actor.alive ? '' : BEACONS[reinforcementLeg(round,delay)];
}

export function recordAllies(tape,match,frame,previous) {
  const {allies,point,round}=match;
  const rows=frame.allies??=[];
  for(const [i,actor] of allies.entries()) {
    const slot=i+1, prior=previous?.allies?.[i];
    const here=point && occupiesBeacon(actor,point) ? BEACONS[round.leg] : '';
    const hp=actor.alive ? displayedHealth(actor.hp) : 0;
    const order=match.scout===actor ? BEACONS[round.leg+1] : '';
    const staged=!!order && match.waiting;
    let action,tag=here;
    if(prior) {
      if(!prior.hp && hp) action='back';
      else if(staged && !prior.staged) {action='staged';tag=order;}
      else if(order && order!==prior.order) {action='dispatch';tag=order;}
      else if(here && here!==prior.here) action='arrive';
      // A rotation or a fatal hit can end the order without a recall.
      else if(!order && prior.order && prior.order!==BEACONS[round.leg] && (hp || !prior.hp)) action='recall';
    }
    const row=rows[i]??={};
    row.hp=hp;
    row.time=frame.time;
    recordLife(row,actor,round,actor.respawn,tape.activeShields);
    row.here=here;
    row.order=order;
    row.staged=staged;
    row.yaw=actor.yaw;
    if(action) {
      frame.pinned=true;
      tape.event(frame.time,'ally',{ally:slot,action,tag});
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
      const rank=['hurt','back','dispatch','recall'].includes(event.action) ? 0 : 1;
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
  if(event.kind==='notice') return event.action;
  const k=event.kind;
  return k==='hit'||k==='kill'||k==='hurt'||k==='miss' ? k : null;
}

// The selected subject's life clock runs between recorded poses. A
// newer hit can update HP before the next pose, after protection ends.
export function signalVitals(row,elapsed,latestHp,tr) {
  const hp=latestHp??row.hp;
  if(!hp && row.base) return tr('signal.baseTime',{tag:row.base,n:Math.max(1,signalSeconds(row.back-elapsed))});
  const expired=row.protection && row.protection.end<=row.time+elapsed+1e-7;
  const n=latestHp==null && !expired ? signalSeconds(row.shield-elapsed) : 0;
  return (n ? tr('board.shield')+' '+n+'s · ' : '')+hp+' HP';
}
