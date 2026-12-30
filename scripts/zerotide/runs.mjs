import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, output, probe, replaceOnce, source } from './browser.mjs';

export const seeds = [1741, 1367, 2026, 810, 6552, ...Array.from({ length: 25 }, (_, i) => 96977 * (i + 1))];
// Fixed in advance. Disjoint from the reference group, including the short named seeds.
export const holdout = Array.from({ length: 30 }, (_, i) => 7000001 + 104729 * i);
export const times = [3, 12, 24, 42, 60, 90];
const tactics = ['ground', 'fleet', 'fleet+plane', 'fleet+aid'];

// Only in the measurement copy. Log actual launches and post-armour damage (including splash).
export function traceHooks(html) {
  html = replaceOnce(html, 'function s3(n,t,e,i,s){',
    'function s3(n,t,e,i,s){window.observeFire?.(n,t,e);');
  // Keep the original projectile identity even if the shooter has since sunk.
  html = replaceOnce(html, 'let s=n.entry(e.src),r={x:e.x,z:e.z};',
    'window.impact=e;let s=n.entry(e.src),r={x:e.x,z:e.z};');
  html = replaceOnce(html, 't.hp-=e,t.hurt=n.time,i&&i.hp',
    'window.observeDamage?.(n,t,e,i,s),t.hp-=e,t.hurt=n.time,i&&i.hp');
  html = replaceOnce(html, 'let s=n.sides[t],r=Xn(n,t,e,i);',
    'let s=n.sides[t],r=Xn(n,t,e,i);if(t)window.production?.(n,e,r);');
  return replaceOnce(html, 'if(e.used<g&&A>(p?41:11))',
    'if(p)window.brain?.(n,e,g);if(e.used<g&&A>(p?41:11))');
}

// Evaluated in Chromium, using the shipped fixed-step simulation and command dispatcher.
export function run({ seed, level, when, plan, trace = false, tape = false }) {
  const { Yn, JA, V, pn, Ot, G0 } = window.zt;
  if (Ot !== 1 / 15) throw Error('Unexpected timestep');
  const s = new Yn({ level, seed, chapter: 0 }), game = { s, history: [] };
  const c = s.sites[2], ferry = s.entry(s.mission.ferry);
  const groups = { army: [], sea: [], air: [] };
  for (const unit of s.units) {
    if (!JA(unit) || V[unit.type].building || unit.type === 'miner') continue;
    const v = V[unit.type];
    groups[v.sea ? 'sea' : v.air ? 'air' : 'army'].push(unit.id);
  }
  if (groups.army.length !== 27 || groups.sea.length !== 2 || groups.air.length !== 1) throw Error('Starting roster');
  function order(ids, verb, target) {
    const live = ids.filter(id => JA(s.entry(id)));
    const count = pn(game, 'give', live, verb, target.x, target.z, target.id, false);
    if (count !== live.length) throw Error('Rejected order: ' + verb);
    return count;
  }
  const row = { seed, level, plan, when };
  const round = x => Math.round(100 * x) / 100;
  const pos = u => [round(u.x), round(u.z)];
  const target = id => s.entry(id)?.type || (id ? 'lost' : '-');
  const water = u => u && (V[u.type].sea || V[u.type].air);
  const shots = [], hits = [], switches = [], arrivals = [], waves = [], orders = [];
  const station = [], atC = new Set(), control = [];
  const seen = new Set(), last = new Map(), spawned = new Set(), builds = [], brains = [], fleet = [];
  function observe() {
    for (const u of s.units) {
      if (!u.team || u.hp <= 0) continue;
      if (s.mission.stage < 2 && !atC.has(u.id) && !V[u.type].building && !V[u.type].sea &&
          u.type !== 'miner' && Math.hypot(u.x - c.x, u.z - c.z) <= 8.55) {
        atC.add(u.id);
        station.push([s.ticks, u.type, u.id, ...pos(u), !!V[u.type].air]);
      }
      if (!water(u)) continue;
      if (!spawned.has(u.id)) {
        spawned.add(u.id);
        fleet.push([s.ticks, u.type, u.id, ...pos(u)]);
      }
      const range = Math.hypot(u.x - ferry.x, u.z - ferry.z);
      if (!seen.has(u.id) && range <= 32) {
        seen.add(u.id);
        arrivals.push([s.ticks, u.type, u.id, ...pos(u), ...pos(ferry)]);
      }
      const prev = last.get(u.id) || 0;
      if (prev !== u.target) {
        switches.push([s.ticks, u.type, u.id, ...pos(u), prev, u.target, target(u.target), u.focus]);
        last.set(u.id, u.target);
      }
    }
    const prev = control.at(-1);
    if (s.mission.stage < 2 && (!prev || c.owner !== prev[1] || c.contest !== prev[2])) {
      control.push([s.ticks, c.owner, c.contest, round(c.meter)]);
    }
    if (s.sides[1].waves > waves.length) waves.push(s.ticks);
  }
  if (trace) {
    window.production = (sim, unit, status) => {
      const side = sim.sides[1];
      builds.push([sim.ticks, unit, Math.floor(side.gold), side.used, status.price, status.deny]);
    };
    window.brain = (sim, enemy, limit) => {
      const dock = sim.units.find(u => u.team && u.type === 'dock' && u.done === 1);
      brains.push([sim.ticks, Math.floor(enemy.gold), enemy.used, limit, dock?.q[0]?.type || '',
        !!enemy.tech.weapons, !!enemy.tech.armor, enemy.low]);
    };
    window.observeFire = (sim, from, to) => {
      if (water(from) || water(to)) shots.push([sim.ticks, from.team, from.type, from.id, ...pos(from), to.type, to.id, ...pos(to)]);
    };
    window.observeDamage = (sim, to, amount, from, kind) => {
      if (water(to)) hits.push([sim.ticks, to.type, to.id, ...pos(to), from?.type ?? window.impact?.type ?? kind,
        from?.id ?? window.impact?.src ?? 0, round(Math.min(to.hp, amount)), round(Math.max(0, to.hp - amount)),
        round(amount), window.impact?.lock]);
    };
    const give = s.give;
    s.give = function (units, verb, point, id, ...rest) {
      for (const u of units) if (u.team && water(u)) orders.push([s.ticks, u.type, u.id, verb, id ?? 0, ...pos(point)]);
      return give.call(this, units, verb, point, id, ...rest);
    };
  }
  while (!s.over && s.time < 270 && !s.mission.prompt) {
    if (s.ticks === when * 15) row.ground = order(groups.army, 'capture', c);
    if (!row.load && s.mission.stage === 1) {
      row.load = s.ticks;
      if (plan !== 'ground') row.ships = order(groups.sea, 'escort', ferry);
      if (plan === 'fleet+plane') row.planes = order(groups.air, 'escort', ferry);
    }
    if (s.mission.stage === 2) {
      row.launch ??= s.ticks;
      if (plan === 'fleet+aid' && !row.aid && Math.ceil(100 * ferry.hp / ferry.max) < 64) {
        const before = ferry.hp;
        if (pn(game, 'call', 'aid', ferry.x, ferry.z) === '') row.aid = [s.ticks, before, ferry.hp];
      }
    }
    s.tick();
    if (trace) observe();
    s.events.length = 0;
  }
  if (!s.over || row.ground !== 27) throw Error('Unresolved or changed roster: ' + JSON.stringify(row));
  Object.assign(row, { tick: s.ticks, checksum: s.seed, hp: ferry.hp, end: s.over, log: game.history,
    win: s.over.reason === '归港号驶出封锁线', medal: s.over.optional });
  if (trace) {
    const damage = hits.filter(h => h[1] === 'ferry');
    const volley = damage.filter(h => h[0] < damage[0][0] + 75);
    row.trace = { shots, hits, arrivals, switches, waves, orders, builds, brains, fleet, station, control,
      first: damage[0], first5s: round(volley.reduce((sum, h) => sum + h[7], 0)) };
    delete window.observeFire;
    delete window.observeDamage;
    delete window.production;
    delete window.brain;
    delete window.impact;
  }
  if (tape) row.tape = G0(game);
  return row;
}

export function summary(rows) {
  const table = new Map();
  for (const row of rows) {
    const { level, plan, when } = row, id = [level, plan, when].join('/');
    if (!table.has(id)) table.set(id, { level, plan, when, n: 0, wins: 0, medals: 0, repairs: 0 });
    const group = table.get(id);
    group.n++;
    if (row.win) group.wins++;
    if (row.medal) group.medals++;
    if (row.aid) group.repairs++;
    assert.equal(row.end.won, row.win);
    assert.equal(row.medal, row.win && row.hp >= 1880 * .75);
  }
  return [...table.values()];
}

export function fingerprint(rows) {
  return createHash('sha256').update(JSON.stringify(rows.map(({ trace, tape, ...r }) => r))).digest('hex');
}

export async function collect(file, name, list, groups, trace, edit = s => s) {
  const browser = await launch(), rows = [];
  try {
    const { page, errors } = await probe(browser, { file, edit: html => edit(trace ? traceHooks(html) : html) });
    await page.addScriptTag({ content: 'window.measure = ' + run.toString() });
    for (const [level, plan, when] of groups) {
      const results = await page.evaluate(opts => opts.seeds.map(seed => window.measure({ ...opts, seed })),
        { seeds: list, level, plan, when, trace });
      rows.push(...results);
      const [group] = summary(results);
      console.log(name, level, plan, when, group.wins, 'wins,', group.medals, 'medals');
    }
    assert.deepEqual(errors, []);
    const data = { browser: browser.version(), file: createHash('sha256').update(readFileSync(file)).digest('hex'),
      fingerprint: fingerprint(rows), summary: summary(rows), rows };
    mkdirSync(output, { recursive: true });
    writeFileSync(join(output, name + '.json'), JSON.stringify(data));
    console.log(name, data.fingerprint);
    return data;
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , mode = 'strategies', file = source, name = mode, baseline] = process.argv;
  assert(['strategies', 'timing', 'holdout', 'cadet'].includes(mode));
  assert(/^[\w-]+$/.test(name));
  const groups = mode === 'strategies' ? tactics.map(plan => [1, plan, 3]) :
    (mode === 'cadet' ? [0] : [1, 2]).flatMap(level => times.map(t => [level, 'fleet', t]));
  const result = await collect(file, name, mode === 'holdout' ? holdout : seeds, groups, mode !== 'strategies');
  if (baseline) assert.equal(result.fingerprint, JSON.parse(readFileSync(baseline, 'utf8')).fingerprint);
  if (mode === 'strategies') {
    assert.deepEqual(result.summary.map(g => g.wins), [0, 10, 25, 30]);
    assert.deepEqual(result.summary.map(g => g.medals), [0, 0, 0, 0]);
    assert.deepEqual(result.summary.map(g => g.repairs), [0, 0, 0, 30]);
  }
}
