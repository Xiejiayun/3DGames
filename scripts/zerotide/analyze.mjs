// Export the fixed-step logs as spreadsheet-friendly UTF-8. Neither the browser nor the game
// loads these files. Coordinates are world x,z. Timing never uses wall-clock frames.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { output } from './browser.mjs';
import { fingerprint, seeds, holdout, summary, times } from './runs.mjs';

const [, , prefix = 'final', before] = process.argv;
const load = name => JSON.parse(readFileSync(join(output, name + '.json'), 'utf8'));
const read = part => {
  const data = load(prefix + '-' + part);
  assert.equal(data.fingerprint, fingerprint(data.rows));
  assert.deepEqual(data.summary, summary(data.rows));
  if (before) {
    const base = load(before + '-' + part);
    assert.equal(base.file, '6ab3c2ce5138b379302ece1271e21a96797f7ca2b7cfc7db3aae6286dbe4386e');
    assert.equal(data.fingerprint, base.fingerprint);
    assert.deepEqual(data.rows, base.rows, part + ' trace drift');
    console.log('PASS identical instructions, states, results and recorded events', part, data.rows.length);
  }
  return data;
};
const main = read('strategies'), timing = read('timing'), fresh = read('holdout'), cadet = read('cadet');
const variants = [load('control-replacement'), load('control-air'), load('control-quota')];
for (const data of [timing, fresh, cadet, ...variants]) assert.equal(data.file, main.file);
const levels = ['见习','标准','精锐'];
function csv(name, rows) {
  const col = v => v == null ? '' : '"' + String(v).replaceAll('"','""') + '"';
  writeFileSync(join(output, name + '.csv'), '\ufeff' + rows.map(r => r.map(col).join(',')).join('\r\n') + '\r\n');
}
const rounded = (x, decimals = 1) => Number(x.toFixed(decimals));
const seconds = tick => tick == null ? null : rounded(tick / 15, 3);
const median = a => {
  const v = a.filter(Number.isFinite).sort((x, y) => x - y), n = v.length;
  return n ? (v[Math.floor((n - 1) / 2)] + v[Math.floor(n / 2)]) / 2 : null;
};
const sea = type => type === 'ship' || type === 'cutter';
const result = r => [r.end.reason, r.win ? 1 : 0, r.medal ? 1 : 0, rounded(r.hp, 3), r.tick, r.checksum];
const columns = ['结局','胜利','勋章','终局耐久','结束步','随机状态'];
csv('strategies', [['种子','策略','出击秒','地面数','舰数','机数','装船步','启航步','抢修步','抢修前','抢修后', ...columns],
  ...main.rows.map(r => [r.seed, r.plan, r.when, r.ground, r.ships || 0, r.planes || 0, r.load, r.launch,
    ...(r.aid || [null,null,null]), ...result(r)])]);

const games = timing.rows.concat(fresh.rows, cadet.rows);
const duration = new Set(games.filter(g => g.win).map(g => g.tick - g.launch));
assert.equal(duration.size, 1, 'Voyage duration is no longer constant');
const [voyage] = duration;
const heading = ['批次','种子','难度','出击秒'];
const rows = [[...heading,'装船步','启航步','装船中断步数','首次敌军地面进C步','首次敌机过C步','首次争夺C步',
  '首敌进入32米步','抵达敌种','抵达敌ID','敌x','敌z','渡轮x','渡轮z',
  '首艘敌舰进入32米步','首次交火步','开火方','开火单位','开火ID','开火x','开火z','目标','目标ID','目标x','目标z',
  '首个敌军锁船步','锁船敌种','锁船敌ID','锁船x','锁船z','前目标ID','新目标ID','首次对船focus命令步',
  '渡轮首损步','首损x','首损z','来源','攻击者ID','弹丸锁定ID','首损','首损起5秒累计','首次尝试补舰步','尝试舰种','下单前资金','价格','拒绝原因',
  '增援舰首次进入32米步','增援舰伤害','空袭伤害',...columns]];
const events = [[...heading,'步','绝对秒','相对启航秒','事件','阵营','单位','ID','x','z','原目标ID','目标','目标ID','目标x','目标z','实损','余血','弹丸锁定ID','指令或结果','资金','价格']];
const stats = games.map(r => {
  const t = r.trace, f = r.log[1][6], escort = r.log[1][2], prefix = [seeds.includes(r.seed) ? '原种子' : '新种子', r.seed, levels[r.level], r.when];
  assert(seeds.includes(r.seed) || holdout.includes(r.seed));
  const convoy = id => id === f || escort.includes(id);
  const initialJet = t.fleet.find(([tick, type]) => tick === 1 && type === 'jet')[2];
  const reinforcements = new Set(t.fleet.filter(([tick, type]) => tick > 1 && sea(type)).map(a => a[2]));
  const [arrival] = t.arrivals, firstShip = t.arrivals.find(a => sea(a[1]));
  const arrived = t.arrivals.find(a => reinforcements.has(a[2]));
  const fire = t.shots.filter(a => convoy(a[3]) || convoy(a[7]));
  const lock = t.switches.find(a => a[6] === f), focus = t.orders.find(a => a[3] === 'focus' && a[4] === f);
  const hits = t.hits.filter(a => a[2] === f), h = hits[0], builds = t.builds.filter(a => sea(a[1])), dock = builds[0];
  const damage = filter => hits.filter(filter).reduce((sum,a) => sum + a[7], 0);
  assert.deepEqual(h, t.first);
  assert(Math.abs(t.first5s - damage(a => a[0] < h[0] + 75)) < .01);
  assert(Math.abs(1880 - r.hp - damage(() => true)) <= hits.length * .0051);
  const reinforced = damage(a => reinforcements.has(a[6])), air = damage(a => a[5] === 'jet' || a[5] === 'bomber');
  const groundC = t.station.find(a => !a[5])?.[0], airC = t.station.find(a => a[5])?.[0];
  const contest = t.control.find(a => a[2])?.[0];
  rows.push([...prefix, r.load, r.launch, r.launch - r.load - 360, groundC, airC, contest,
    ...arrival, firstShip[0], ...fire[0], ...lock.slice(0,7), focus?.[0], h[0], h[3], h[4],
    h[5], h[6], h[10], h[7], t.first5s, dock?.[0], dock?.[1], dock?.[2], dock?.[4], dock?.[5],
    arrived?.[0], rounded(reinforced,2), rounded(air,2), ...result(r)]);
  const log = [];
  const add = (tick, label, ...fields) => log.push([...prefix,tick,seconds(tick),seconds(tick - r.launch), label,...fields]);
  for (const [tick,type,id,x,z,airborne] of t.station) {
    add(tick,airborne ? '敌机飞过C' : '敌军进入C圈',1,type,id,x,z);
  }
  for (const [tick,owner,contested] of t.control) {
    add(tick,contested ? 'C争夺' : 'C无争夺',owner,'C',r.log[0][6],...r.log[0].slice(4,6));
  }
  add(r.load,'装船',0,'ferry',f,...r.log[1].slice(4,6));
  add(r.launch,'启航',0,'ferry',f,...r.log[1].slice(4,6));
  for (const [tick,type,id,x,z] of t.fleet) add(tick, tick === 1 ? '首步在场' : '增援出厂', 1,type,id,x,z);
  for (const [tick,type,id,x,z,fx,fz] of t.arrivals) add(tick,'进入32米',1,type,id,x,z,null,'ferry',f,fx,fz);
  for (const [tick,type,id,x,z,from,to,name] of t.switches) add(tick,'目标变化',1,type,id,x,z,from,name,to);
  for (const [tick,type,id,verb,target,x,z] of t.orders) add(tick,'敌方指令',1,type,id,null,null,null,null,target,x,z,null,null,null,verb);
  for (const [tick,...shot] of fire) add(tick,'交火',...shot.slice(0,5), null,...shot.slice(5));
  for (const [tick,type,id,x,z,source,attacker,loss,hp,,target] of hits) {
    add(tick,'归港号受损',1,source,attacker,null,null,null,type,id,x,z,loss,hp,target);
  }
  for (const [tick,type,gold,,price,deny] of t.builds) {
    add(tick,'生产尝试',1,type,null,null,null,null,null,null,null,null,null,null,null,deny || '入队',gold,price);
  }
  for (const line of log.sort((a,b) => a[4]-b[4])) {
    assert(line.length <= events[0].length);
    line.length = events[0].length;
    events.push(line);
  }
  return { r, groundC, airC, contest, firstShip: firstShip[0], firstEnemy:arrival[0], firstFire:fire[0][0], lock:lock[0],
    firstHit:h[0], splash:h[10] !== f, lockFromShip:escort.includes(lock[5]), dock, arrived:arrived?.[0],
    resupply:reinforcements.size > 0, paid:builds.some(b => !b[5]), reinforced, air,
    cruiser:fire.some(a => a[2] === 'ship' && reinforcements.has(a[3]) && a[7] === f),
    firstJetLost:t.hits.some(a => a[2] === initialJet && a[8] === 0 && a[0] < h[0]),
    jetToC:t.orders.some(a => a[2] === initialJet && a[3] === 'attackMove' && a[4] === r.log[0][6] && a[0] < h[0]) };
});
assert(rows.every(r => r.length === rows[0].length));
csv('timing', rows);
csv('events', events);
const resultSummary = { browser:main.browser, file:main.file, strategies:main.summary, original:timing.summary, fresh:fresh.summary,
  cadet:cadet.summary, voyage, events:events.length - 1, stats:[], controls:[] };
for (const level of [0,1,2]) for (const when of times) {
  const matches = r => r.level === level && r.when === when;
  const set = stats.filter(o => matches(o.r)), n = set.length;
  assert.equal(n, level ? 60 : 30);
  const count = fn => set.filter(fn).length;
  const mean = fn => rounded(set.reduce((s,o) => s + fn(o), 0) / n);
  const elapsed = key => rounded(median(set.map(o => o[key] - o.r.launch)) / 15);
  const remaining = median(set.filter(o => o.arrived).map(o => o.r.launch + voyage - o.arrived));
  resultSummary.stats.push({ level, when, n, wins:count(o => o.r.win), medals:count(o => o.r.medal),
    toLoad:rounded(median(set.map(o => o.r.load - 15 * when)) / 15), paused:count(o => o.r.launch - o.r.load > 360),
    groundC:count(o => o.groundC), airC:count(o => o.airC), contested:count(o => o.contest),
    enemy:elapsed('firstEnemy'), ship:elapsed('firstShip'), fire:elapsed('firstFire'), lock:elapsed('lock'),
    first:elapsed('firstHit'), fromGuard:count(o => o.lockFromShip), splash:count(o => o.splash),
    firstLoss:mean(o => o.r.trace.first[7]), first5s:mean(o => o.r.trace.first5s), dockAttempts:count(o => o.dock),
    gold:median(set.map(o => o.dock?.[2])), refused:count(o => o.dock?.[5] === '资金不足'),
    purchased:count(o => o.paid), built:count(o => o.resupply), arrived:count(o => o.arrived),
    cruiser:count(o => o.cruiser), remaining:remaining == null ? null : rounded(remaining / 15),
    reinforcements:mean(o => o.reinforced), aircraft:mean(o => o.air),
    initialJetLost:count(o => o.firstJetLost), jetToC:count(o => o.jetToC) });
  if (level && [3,24,90].includes(when)) {
    const controls = variants.map(({rows}) => {
      const paired = rows.filter(matches);
      assert.equal(paired.length,n);
      let loadShift = 0, launchShift = 0;
      const diffs = paired.map((v,i) => {
        const base = set[i].r;
        assert.equal(v.seed,base.seed);
        // Changing enemy orders can change who is at C. Escort still triggers on the
        // actual first loading step, not the old wall-clock moment.
        assert.equal(v.log.length, 2);
        assert.deepEqual(v.log[0],base.log[0]);
        assert.deepEqual(v.log[1],[v.load, ...base.log[1].slice(1)]);
        if (v.load !== base.load) loadShift++;
        if (v.launch !== base.launch) launchShift++;
        return Number(v.win) - Number(base.win);
      });
      const dock = paired.map(r => r.trace.builds.find(a => sea(a[1]))).filter(Boolean);
      return { wins:paired.filter(r => r.win).length, gain:diffs.filter(x => x > 0).length,
        loss:diffs.filter(x => x < 0).length, loadShift, launchShift,
        gold:median(dock.map(a => a[2])), refused:dock.filter(b => b[5] === '资金不足').length,
        arrived:paired.filter(r => r.trace.arrivals.some(a => sea(a[1]) && a[2] > r.log[1][6])).length };
    });
    resultSummary.controls.push({level,when,base:count(o => o.r.win), withoutReinforcementDamage:controls[0], airSwap:controls[1], quotaSwap:controls[2]});
  }
}
writeFileSync(join(output, 'analysis.json'), JSON.stringify(resultSummary,null,2) + '\n');
console.log('PASS',main.rows.length,'strategies,',games.length,'timing runs,',resultSummary.events,'events');
console.table(resultSummary.stats.filter(o => o.level).map(o => {
  const {level,when,wins,ship,fire,lock,first,first5s,gold,refused,arrived,cruiser,remaining,reinforcements,aircraft} = o;
  return {level,when,wins,ship,fire,lock,first,first5s,gold,refused,arrived,cruiser,remaining,reinforcements,aircraft};
}));
