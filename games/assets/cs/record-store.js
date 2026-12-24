// An exclusive IndexedDB transaction reads the previous commit even if
// another tab still sees an older copy of the localStorage mirror.
export function recordTransaction(name) {
  if(!globalThis.window) return null;
  let opening;
  return async (edit,write=true)=>{
    opening??=new Promise((resolve,reject)=>{
      const request=indexedDB.open('midnight-port.'+name,1);
      request.onupgradeneeded=()=>request.result.createObjectStore('records');
      request.onerror=()=>reject(request.error);
      request.onblocked=()=>{
        request.onsuccess=()=>request.result.close();
        reject();
      };
      request.onsuccess=()=>{
        const db=request.result;
        db.onversionchange=()=>{db.close();opening=null;};
        resolve(db);
      };
    });
    const db=await opening;
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('records',write?'readwrite':'readonly');
      tx.oncomplete=resolve;
      tx.onabort=()=>reject(tx.error);
      const store=tx.objectStore('records'),read=store.get(name);
      read.onsuccess=()=>{
        const result=edit(read.result);
        if(write) store.put(result,name);
      };
    });
  };
}

// A completed match contributes a win, a ranked clear, or a practice
// score. Replay only uncommitted results over the latest shared totals.
// This keeps the result screen synchronous without double-counting wins.
export class MatchRecords {
  constructor(key,select,storage=()=>localStorage,transaction) {
    this.key=key;
    this.select=select;
    this.storage=storage;
    this.transaction=transaction;
    this.saved=Object.create(null);
    this.pending=[];
    this.refresh();
  }

  read(key) {
    try { return JSON.parse(this.storage().getItem(key)); }
    catch { return null; }
  }

  write(key,data) {
    try { this.storage().setItem(key,JSON.stringify(data)); }
    catch { /* IndexedDB or the current session can still keep the result. */ }
  }

  merge(records) {
    if(!records || typeof records!=='object' || Array.isArray(records)) return;
    for(const [slot,value] of Object.entries(records)) {
      const best=this.select(this.saved[slot],value);
      if(best) this.saved[slot]=best;
    }
  }

  refresh(records) {
    this.merge(records);
    this.merge(this.read(this.key));
    this.values=Object.assign(Object.create(null),this.saved);
    for(const {slot,apply} of this.pending) this.values[slot]=apply(this.values[slot]);
  }

  open() {
    return this.ready??=this.restore();
  }

  async restore() {
    if(!this.transaction) return;
    try { await this.transaction(records=>this.refresh(records),false); }
    catch { return; }
    this.onChange?.();
  }

  submit(slot,apply) {
    this.refresh();
    const previous=this.values[slot],next=apply(previous);
    if(previous===next) return;
    this.values[slot]=next;
    this.pending.push({slot,apply});
    if(!this.transaction) {this.flush();return;}
    if(this.queued) return;
    this.queued=true;
    const commit=records=>{this.queued=false;return this.flush(records);};
    const fallback=()=>{this.transaction=null;commit();this.onChange?.();};
    try { this.transaction(commit).then(()=>this.onChange?.(),fallback); }
    catch { fallback(); }
  }

  flush(records) {
    this.refresh(records);
    this.persist();
    this.pending.length=0;
    this.saved=this.values;
    return this.saved;
  }

  persist() { this.write(this.key,this.values); }
}

const signals=recordTransaction('signal'),extractions=recordTransaction('extractions');

function combineSignal(prev,value) {
  if(![value?.wins,value?.seconds].every(n=>Number.isSafeInteger(n) && n>=0)) return prev;
  return {
    wins:Math.max(prev?.wins||0,value.wins),
    seconds:Math.max(prev?.seconds||0,value.seconds),
  };
}

export class SignalRecords extends MatchRecords {
  constructor(storage,transaction=signals) {
    super('midnight-port.signal.v1',combineSignal,storage,transaction);
  }

  finish(slot,win,elapsed) {
    const time=Math.floor(elapsed+1e-7);
    this.submit(slot,prev=>({
      wins:Math.min(Number.MAX_SAFE_INTEGER,(prev?.wins||0)+Number(win)),
      seconds:Math.max(prev?.seconds||0,time),
    }));
  }
}

function betterClear(prev,value) {
  if(![1,2,3].includes(value?.stars) || !Number.isFinite(value.seconds) || value.seconds<=0) return prev;
  return !prev || value.stars>prev.stars || (value.stars===prev.stars && value.seconds<prev.seconds)
    ? {stars:value.stars,seconds:value.seconds} : prev;
}

export class CampaignRecords extends MatchRecords {
  constructor(storage,transaction=extractions) {
    super('midnight-port.extractions.v2',betterClear,storage,transaction);
  }

  finish(slot,result) {
    this.submit(slot,prev=>{
      const next=betterClear(prev,result);
      result.record=next!==prev;
      return next;
    });
  }
}
