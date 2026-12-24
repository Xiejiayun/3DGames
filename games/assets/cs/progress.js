import { recordTransaction } from './record-store.js';

// One slot per starting location, team and difficulty. Only completed actions
// are persisted. Never restore a live projectile, transient key or pending shop.
const finite = (n,max) => Number.isFinite(n) && n>=0 && n<=max;
const count = (n,max) => Number.isInteger(n) && finite(n,max);
const indexes = (a,max) => Array.isArray(a) && a.length<=max && new Set(a).size===a.length &&
  a.every(n=>count(n,max-1));
const carried = ['knife','pistol','ar','sniper','frag','smoke'];
const stats = ['shots','hits','headshots','kills','damageTaken'];

function validGear(data,weapons) {
  if (!data || !count(data.cash,1000000) || !finite(data.armor,100)) return false;
  const kit=data.weapons;
  if (!kit || !count(kit.frags,4) || !count(kit.smokes,3) ||
      !carried.includes(kit.current) || !carried.includes(kit.prevWeapon) ||
      !['pistol','ar','sniper'].includes(kit.lastGun)) return false;
  if (kit.inv?.knife?.owned!==true || !kit.inv.pistol?.owned || !kit.inv.ar?.owned) return false;
  for (const id of ['pistol','ar','sniper']) {
    const item=kit.inv[id];
    if (typeof item?.owned!=='boolean' || !count(item.mag,weapons[id].mag) ||
        !count(item.reserve,weapons[id].reserveMax)) return false;
  }
  return true;
}

export function validRun(run,weapons) {
  if (!run || !count(run.level,3) || run.level<1 ||
      !Array.isArray(run.medals) || run.medals.length!==run.level-1 ||
      !run.medals.every(n=>[1,2,3].includes(n)) ||
      !count(run.completed,2*(run.level-1)) || run.completed<run.level-1 ||
      typeof run.resupply!=='boolean' || !validGear(run.checkpoint,weapons)) return false;
  const s=run.stage;
  if (s===null) return run.level>1;
  if (!validGear(s,weapons) || run.resupply || !finite(s.elapsed,1e7)) return false;
  const {spawn, taken, evacuated, cleared}=s;
  return !!spawn && ['x','y','z','yaw'].every(k=>Number.isFinite(spawn[k])) &&
    typeof s.manifest==='boolean' && indexes(taken,2) && indexes(evacuated,2) &&
    evacuated.every(i=>taken.includes(i)) && indexes(cleared,7) &&
    stats.every(k=>k==='damageTaken' ? finite(s.stats?.[k],1e7) : count(s.stats?.[k],1e7));
}

// Check against the actual collision world after an on-demand map load. A
// changed layout can invalidate an old checkpoint even if its JSON is valid.
export function stageFits(stage,map,faction,roster) {
  if (!stage) return true;
  const mission=map.missions[faction], {x,y,z}=stage.spawn;
  const num=mission.targets.length, {world,bounds}=map;
  const foes=roster.patrol+Math.min(roster.guards,map.guardPosts.length);
  return indexes(stage.cleared,foes) && indexes(stage.taken,num) && stage.taken.length<num &&
    (!!mission.relay || stage.taken.length>0) &&
    (!stage.evacuated.length || (!mission.delivery && mission.exits.length>1)) &&
    x>bounds.minX && x<bounds.maxX && z>bounds.minZ && z<bounds.maxZ &&
    Math.abs(world.groundAt(x,z,.36,y+.15)-y)<.15 && world.bodyFree(x,y,z,.36,1.8);
}

// A tab's localStorage cache can lag behind a completed write in another
// renderer. Compare a per-slot revision in the same read/write transaction
// that advances it. The checkpoint itself stays in the original format.
const revisions=recordTransaction('campaign-revisions');

async function saveSlot(env,key,slot,apply) {
  if (slot.ready) await slot.ready;
  if (slot.pending!==apply) return false;
  if (slot.ready) {
    let saved;
    try {
      await slot.transaction((versions={})=>{
        const version=versions[key]||0;
        saved=apply(version!==slot.version);
        if (saved) versions[key]=slot.version=version+1;
        return versions;
      });
      return saved;
    } catch {
      // A failed transaction can still have written the local copy.
      slot.ready=null;
      if (saved!==undefined) return saved;
    }
  }
  try {
    const locks=env.navigator?.locks;
    if (locks) {
      // Coalesce writes from this tab. Let another tab keep a private
      // checkpoint if this key is busy instead of queuing on a stale copy.
      await slot.lock;
      if (slot.pending!==apply) return false;
      slot.lock=locks.request(key,{ifAvailable:true},async lock=>{
        const saved=apply(!lock);
        // Give other renderers a task to receive the storage change.
        if (saved) await new Promise(resolve=>setTimeout(resolve,0));
        return saved;
      });
      return await slot.lock;
    }
  } catch { /* Still compare the previous value if storage APIs are limited. */ }
  return apply(false);
}

export class CampaignProgress {
  constructor(game,weapons,env=globalThis,transaction=revisions) {
    this.game=game;
    this.weapons=weapons;
    this.memory=new Map();
    this.env=env;
    this.transaction=transaction;
    this.slots=new Map();
  }

  get key() {
    const g=this.game;
    return ['midnight-port.run.v1',g.startIndex,g.faction,g.difficulty].join('/');
  }

  get temporary() { return this.memory.has(this.key); }
  get slot() { return this.slots.get(this.key); }
  get saving() { return !!this.slot?.pending; }
  get conflicted() { return !!this.slot?.conflict; }
  get settled() { return this.slot?.write; }

  // Keep the original disk value through retries, level changes and
  // resumptions of a tab-only checkpoint. Never adopt a newer tab's run.
  begin(source=this.source) {
    if (this.temporary && this.slot) return;
    const key=this.key, transaction=this.transaction, slot={source,transaction};
    this.slots.set(key,slot);
    if (transaction) {
      slot.ready=transaction(versions=>{slot.version=versions?.[key]||0;},false)
        .catch(()=>{slot.ready=null;});
    }
  }

  get source() {
    const key=this.key;
    try { return this.memory.has(key) ? this.memory.get(key) : this.env.localStorage.getItem(key); }
    catch { return null; }
  }

  read(text=this.source) {
    try {
      const run=JSON.parse(text);
      if (validRun(run,this.weapons)) return run;
    } catch { /* A malformed slot must never prevent a new deployment. */ }
    return null;
  }

  // A rapid reload can discard the pending database callback. Finish
  // the local write only if the launch copy still matches. A delayed
  // callback must be unable to write again after a page is restored.
  flush() {
    for (const slot of this.slots.values()) {
      if (slot.pending) slot.write=Promise.resolve(slot.pending(false));
    }
  }

  save(next=false) {
    const g=this.game;
    if (!g.rescueMode) return Promise.resolve(false);
    const level=g.level+Number(next);
    const text=level>g.maps.length || (level===1 && !next && !g.stage) ? null : JSON.stringify({
      level, medals:g.medals, completed:g.completed, resupply:next,
      checkpoint:next ? {cash:g.player.cash,armor:g.player.armor,weapons:g.weapons.snapshot()} : g.checkpoint,
      stage:next ? null : g.stage,
    });
    const key=this.key;
    if (!this.slot) this.begin();
    const slot=this.slot;
    // Read our pending save immediately if the player clicks Continue.
    // A newer checkpoint can supersede this one before the lock arrives.
    this.memory.set(key,text);
    const apply=changed=>{
      if (slot.pending!==apply) return false;
      slot.pending=null;
      try {
        const store=this.env.localStorage;
        if (changed || store.getItem(key)!==slot.source) slot.conflict=true;
        if (slot.conflict) {
          // After the last stop the lobby can offer the other tab's run.
          if (text===null) this.memory.delete(key);
          return false;
        }
        if (text===null) store.removeItem(key);
        else store.setItem(key,text);
        slot.source=text;
        this.memory.delete(key);
        return true;
      } catch { return false; } // Keep the tab copy on quota or privacy errors.
    };
    slot.pending=apply;
    slot.write=saveSlot(this.env,key,slot,apply);
    return slot.write;
  }
}
