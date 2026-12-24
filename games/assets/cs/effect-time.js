// The displayed frame can include several earlier physics contacts. Keep
// their times sorted even when guns or other projectiles updated first.
// Equal-time cues retain their original order, including distinct impacts
// against both faces of a corner.
export function insertEffect(history,event,field='time') {
  let i=history.length;
  while(i>0 && history[i-1][field]>event[field]) i--;
  if(i===history.length) history.push(event);
  else history.splice(i,0,event);
}

// Scenery contacts run on the same clock as the tracer. A fast short
// shot can arrive ahead of an older long one. When a render step spans
// both, preserve the exact instants for replay, particles and audio.
export class ImpactClock {
  pending=[];

  schedule(time,delay,emit) {
    if(delay>1e-7) insertEffect(this.pending,{time:time+delay,emit});
    else {
      this.advance(time);
      emit(0);
    }
  }

  advance(time) {
    while(this.pending.length && this.pending[0].time<=time+1e-7) {
      const hit=this.pending.shift();
      hit.emit(Math.max(0,time-hit.time));
    }
  }

  reset() { this.pending.length=0; }
}
