// Keep the original totals readable by existing installations. Clear
// times are local to a map, faction, difficulty and mission number.
export const CLASSIC_TOTALS='midnight-port.best';
const clockKey=(group,level)=>'midnight-port.classic.v1/'+group+'/'+level;
const count=n=>Number.isSafeInteger(n) && n>0 ? n : 0;

// Store and display the same precision, including ties at a minute rollover.
export function clearClock(tenths) {
  const minutes=Math.floor(tenths/600), seconds=Math.floor(tenths/10)%60;
  return minutes+':'+String(seconds).padStart(2,'0')+'.'+tenths%10;
}

const earlier=(a,b)=>a && b ? Math.min(a,b) : a || b;

// A lock alone does not force another renderer to refresh its Web Storage
// cache. An IndexedDB read-write transaction sees the last committed book.
// Keep the small localStorage mirror for immediate lobby reads, migration
// and browsers that disable IndexedDB.
let opening;
async function editBook(edit,write=true) {
  opening??=new Promise((resolve,reject)=>{
    const request=indexedDB.open('midnight-port.classic',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('records');
    request.onerror=request.onblocked=()=>reject();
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
    const store=tx.objectStore('records'),read=store.get('classic');
    read.onsuccess=()=>{
      const last=read.result,book={level:count(last?.level),kills:count(last?.kills),
        times:{...last?.times}};
      edit(book);
      if(write) store.put(book,'classic');
    };
  });
}

export class ClassicRecords {
  constructor(storage=()=>localStorage,transaction=globalThis.window ? editBook : null) {
    this.storage=storage;
    this.transaction=transaction;
    this.queued=false;
    this.updates=new Map();
    this.level=0;
    this.kills=0;
    this.pending=0;
    this.times=new Map();
    this.refresh();
  }

  // The mirror may be full even though the IndexedDB write succeeded.
  // Read the book once, on first opening Classic, without delaying play.
  open() {
    this.ready??=this.restore();
    return this.ready;
  }

  async restore() {
    if(!this.transaction) return;
    try {
      await this.transaction(book=>{
        const {level,kills}=this;
        this.refresh(book);
        for(const [key,value] of Object.entries(book.times)) {
          if(count(value)) this.times.set(key,earlier(value,this.times.get(key)));
        }
        if(level!==this.level || kills!==this.kills) this.onRestore?.();
      },false);
    } catch { /* The legacy totals and this session's scores remain usable. */ }
  }

  read(key) {
    try { return JSON.parse(this.storage().getItem(key)); }
    catch { return null; }
  }

  write(key,value) {
    try { this.storage().setItem(key,JSON.stringify(value)); return true; }
    catch { return false; }
  }

  refresh(book) {
    const saved=this.read(CLASSIC_TOTALS);
    // A first defeat can have eliminations and no completed mission.
    // Merge another tab's progress before adding unsaved local kills.
    const level=count(saved?.level);
    this.level=Math.max(this.level,level,count(book?.level));
    const baseline=Math.max(count(saved?.kills),count(book?.kills));
    this.kills=Math.max(this.kills,Math.min(Number.MAX_SAFE_INTEGER,baseline+this.pending));
    return level;
  }

  // Show eliminations immediately and batch same-frame writes.
  save() {
    if(this.queued) return;
    if(!this.transaction) { this.flush();return; }
    this.queued=true;
    const commit=book=>{this.queued=false;this.flush(book);};
    const fallback=()=>{this.transaction=null;commit();};
    try { this.transaction(commit).catch(fallback); }
    catch { fallback(); }
  }

  flush(book) {
    const storedLevel=this.refresh(book);
    if(this.pending || this.level>storedLevel) {
      if(this.write(CLASSIC_TOTALS,{level:this.level,kills:this.kills}) || book) this.pending=0;
    }
    if(book) { book.level=this.level;book.kills=this.kills; }
    for(const [key,result] of this.updates) {
      const local=count(this.read(key));
      const saved=earlier(local,count(book?.times[key]));
      if(saved && (!result.previous || saved<result.previous)) {
        result.previous=saved;
        result.best=Math.min(result.time,saved);
        this.times.set(key,result.best);
        this.onCompare?.(result);
      }
      if(book) book.times[key]=result.best;
      if(local===result.best || this.write(key,result.best) || book) this.updates.delete(key);
    }
  }

  eliminate() {
    if(this.kills===Number.MAX_SAFE_INTEGER) return;
    this.kills++;
    this.pending++;
    this.save();
  }

  fastest(group,level) {
    const key=clockKey(group,level);
    const saved=count(this.read(key)),here=this.times.get(key);
    if(saved && (!here || saved<here)) this.times.set(key,saved);
    return this.times.get(key)||0;
  }

  clear(group,level,elapsed) {
    if(!count(level)) return null;
    this.level=Math.max(level,this.level);
    const time=Number.isFinite(elapsed) && elapsed>0 ? Math.max(1,Math.round(elapsed*10+1e-7)) : 0;
    if(!count(time)) { this.save();return null; }
    const previous=this.fastest(group,level);
    const best=previous ? Math.min(previous,time) : time;
    const result={time,previous,best};
    if(best!==previous) {
      const key=clockKey(group,level);
      this.times.set(key,time);
      this.updates.set(key,result);
    }
    this.save();
    return result;
  }
}
