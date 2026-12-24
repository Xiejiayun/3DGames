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

export class CampaignProgress {
  constructor(game,weapons) {
    this.game=game;
    this.weapons=weapons;
    this.memory=new Map();
  }

  get key() {
    const g=this.game;
    return ['midnight-port.run.v1',g.startIndex,g.faction,g.difficulty].join('/');
  }

  get temporary() { return this.memory.has(this.key); }

  get source() {
    const key=this.key;
    try { return this.memory.has(key) ? this.memory.get(key) : localStorage.getItem(key); }
    catch { return null; }
  }

  read(text=this.source) {
    try {
      const run=JSON.parse(text);
      if (validRun(run,this.weapons)) return run;
    } catch { /* A malformed slot must never prevent a new deployment. */ }
    return null;
  }

  save(next=false) {
    const g=this.game;
    if (!g.rescueMode) return false;
    const level=g.level+Number(next);
    const text=level>g.maps.length || (level===1 && !next && !g.stage) ? null : JSON.stringify({
      level, medals:g.medals, completed:g.completed, resupply:next,
      checkpoint:next ? {cash:g.player.cash,armor:g.player.armor,weapons:g.weapons.snapshot()} : g.checkpoint,
      stage:next ? null : g.stage,
    });
    const key=this.key;
    try {
      if (text===null) localStorage.removeItem(key);
      else localStorage.setItem(key,text);
      this.memory.delete(key);
      return true;
    } catch {
      this.memory.set(key,text);
      return false;
    }
  }
}
