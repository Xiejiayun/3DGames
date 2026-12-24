import { RANGE } from './range-rules.js';
import { MatchRecords, recordTransaction } from './record-store.js';

const scoresKey='midnight-port.range';
const paceKey=key=>'midnight-port.range.pace.v1.'+key;
// Even a rifle with no reloads cannot put 512 rounds downrange in 30 s.
const limit=512;

// Hits at the split boundary belong to the interval that just ended.
// Include the opening shot at zero and a late landing at exactly 30 s.
export function scoreAt(pace,seconds) {
  let lo=0,hi=pace.length;
  while(lo<hi) {
    const mid=(lo+hi)>>1;
    if(pace[mid][0]<=seconds+1e-7) lo=mid+1;
    else hi=mid;
  }
  return lo ? pace[lo-1][1] : 0;
}

export function rangeSplits(round,best) {
  const splits=[];
  let points=0,record=0;
  for(let start=0;start<RANGE.seconds;start+=RANGE.split) {
    const end=start+RANGE.split;
    const total=scoreAt(round.pace,end),prev=best ? scoreAt(best,end) : 0;
    const at=round.splitTimes ? round.splitTimes[splits.length] : start;
    splits.push({start,end,at,points:total-points,best:best ? prev-record : null});
    points=total;
    record=prev;
  }
  return splits;
}

function matches(pace,score) {
  if(!score || !Array.isArray(pace) || !pace.length || pace.length>limit) return false;
  let at=-1,total=0;
  for(const mark of pace) {
    if(!Array.isArray(mark) || mark.length!==2) return false;
    const [time,points]=mark;
    if(!Number.isFinite(time) || time<0 || time<=at || time>RANGE.seconds ||
      !Number.isInteger(points) || ![1,3].includes(points-total)) return false;
    at=time;
    total=points;
  }
  return total===score;
}

const transaction=recordTransaction('range');

function betterScore(prev,value) {
  const points=typeof value==='number' ? value : value?.points;
  if(!Number.isInteger(points) || points<=0 || points>limit*3 || (prev && points<prev.points)) return prev;
  if(points===prev?.points && (prev.pace || !value?.pace)) return prev;
  return {points,pace:matches(value?.pace,points)?value.pace:null};
}

// Older builds use one numeric table and separate per-course timelines.
// The transaction always pairs the score with its own timeline.
export class RangeRecords extends MatchRecords {
  constructor(storage,edit=transaction) {
    super(scoresKey,betterScore,storage,edit);
  }

  get scores() {
    return Object.fromEntries(Object.entries(this.values).map(([slot,v])=>[slot,v.points]));
  }

  snapshot(key) {
    this.refresh();
    const best=this.values[key];
    if(!best) return null;
    if(!best.pace) {
      const pace=this.read(paceKey(key));
      if(matches(pace,best.points)) this.saved[key]=this.values[key]={points:best.points,pace};
    }
    return this.values[key].pace;
  }

  finish(key,round) {
    if(round.remaining || round.attempt || !matches(round.pace,round.points)) return false;
    this.snapshot(key);
    const value={points:round.points,pace:round.pace};
    this.submit(key,prev=>{
      // Matching a legacy score establishes its first known timeline.
      round.record=value.points>(prev?.points||0);
      return betterScore(prev,value);
    });
    return round.record;
  }

  persist() {
    for(const {slot} of this.pending) {
      const pace=this.values[slot].pace;
      if(pace) this.write(paceKey(slot),pace);
    }
    this.write(this.key,this.scores);
  }
}
