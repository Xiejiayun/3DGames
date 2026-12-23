import { RANGE } from './range-rules.js';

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

// Keep the original numeric scores readable by older builds. A pace is
// optional and independent for every course, side, difficulty and drill.
export class RangeRecords {
  constructor(storage=()=>localStorage) {
    this.storage=storage;
    this.scores=Object.create(null);
    this.paces=new Map();
    this.refresh();
  }

  read(key) {
    try { return JSON.parse(this.storage().getItem(key)); }
    catch { return null; }
  }

  write(key,value) {
    try { this.storage().setItem(key,JSON.stringify(value)); }
    catch { /* The in-memory record still works if storage is blocked or full. */ }
  }

  refresh() {
    const saved=this.read(scoresKey);
    if(!saved || typeof saved!=='object' || Array.isArray(saved)) return;
    for(const [key,score] of Object.entries(saved)) {
      if(Number.isInteger(score) && score<=limit*3 && score>(this.scores[key]||0))
        this.scores[key]=score;
    }
  }

  snapshot(key) {
    this.refresh();
    const score=this.scores[key];
    if(!score) return null;
    const saved=this.read(paceKey(key));
    if(matches(saved,score)) {
      this.paces.set(key,saved);
      return saved;
    }
    const pace=this.paces.get(key);
    return matches(pace,score) ? pace : null;
  }

  finish(key,round) {
    if(round.remaining || round.attempt) return false;
    // Another tab may have improved the record since this run started.
    const pace=this.snapshot(key),best=this.scores[key]||0;
    const score=round.points;
    if(!score || score<best || (score===best && pace) || !matches(round.pace,score)) return false;
    if(score>best) {
      this.scores[key]=score;
      this.write(scoresKey,this.scores);
    }
    // Matching a legacy score establishes its first known timeline.
    this.paces.set(key,round.pace);
    this.write(paceKey(key),round.pace);
    return score>best;
  }
}
