// Feed the baseline orders to a live HUD/timeline and to the real replay reader.
// The HUD runs on every fixed step, including orders, cooldowns, damage and loss.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, output, probe, source } from './browser.mjs';
import { fingerprint, summary } from './runs.mjs';

const [, , original = join(output, 'base-strategies.json'), file = source] = process.argv;
const data = JSON.parse(readFileSync(original, 'utf8'));
assert.equal(data.file, '6ab3c2ce5138b379302ece1271e21a96797f7ca2b7cfc7db3aae6286dbe4386e');
assert.equal(fingerprint(data.rows), data.fingerprint);
assert.deepEqual(summary(data.rows).map(g => [g.n, g.wins]), [[30, 0], [30, 10], [30, 25], [30, 30]]);
const browser = await launch();
try {
  const { page, errors } = await probe(browser, { file, expose: 'bv,ev,' });
  const counts = await page.evaluate(rows => {
    const { Yn, pn, Hl, G0, wa, bv, ev } = zt;
    let steps = 0, snapshots = 0;
    for (const [index, row] of rows.entries()) {
      document.querySelector('#hud').innerHTML =
        '<div class="mission-unit"><button class="objective"><div id="mission-caption"></div><b id="order-line"></b></button></div>';
      const s = new Yn({ level: row.level, seed: row.seed, chapter: 0 });
      const positions = new Map(), view = { positions, within: () => true, to: () => ({ x: 10, y: 10 }), w: 1280, h: 720 };
      const game = { s, view, history: [], pref: {}, intent: '' }, live = new Hl(game);
      const expect = (ok, key) => { if (!ok) throw Error(row.plan + '/' + row.seed + ' @' + s.ticks + ' ' + key); };
      const checks = new Map();
      let cursor = 0, selection = [];
      while (!s.over && s.ticks < row.tick) {
        while (row.log[cursor]?.[0] === s.ticks) {
          const [, command, ...args] = row.log[cursor++];
          pn(game, command, ...args);
          if (command === 'give') selection = args[0].map(id => s.entry(id));
        }
        for (const unit of s.units) {
          if (unit.team) continue;
          if (!positions.has(unit.id)) positions.set(unit.id, {});
          ev(positions.get(unit.id), unit, s.ticks + 1);
        }
        expect(live.step(game), 'live timeline');
        bv(game, selection.filter(u => u.hp > 0), !!(index % 2));
        steps++;
        s.events.length = 0;
        if (s.ticks === row.load || s.ticks === row.launch || s.ticks === row.aid?.[0] + 1 || s.over) {
          checks.set(s.ticks, JSON.stringify(s.save()));
        }
      }
      const tape = G0(game);
      expect(tape?.ticks === row.tick && tape.checksum === row.checksum, 'time or RNG');
      expect(JSON.stringify(tape.log) === JSON.stringify(row.log), 'commands');
      expect(JSON.stringify(tape.end) === JSON.stringify(row.end), 'outcome or statistics');
      expect(live.ferry.hp === row.hp, 'ferry HP');
      const report = live.finish(tape);
      expect(report?.events.filter(e => e.label.includes('跌破 75%')).length === 1, 'loss event');
      const replay = new wa(tape);
      do {
        const more = replay.step();
        const { ticks } = replay.s;
        if (checks.has(ticks)) {
          expect(checks.get(ticks) === JSON.stringify(replay.s.save()), 'state mismatch at ' + ticks);
          checks.delete(ticks);
          snapshots++;
        }
        if (!more) break;
      } while (replay.s.ticks < tape.ticks);
      expect(!replay.mismatch && !checks.size, 'replay completion');
    }
    return { games: rows.length, steps, snapshots };
  }, data.rows);
  assert.equal(counts.snapshots, 390);
  assert.deepEqual(errors, []);
  console.log('PASS every-tick HUD and timeline vs original orders and replay', counts);
} finally { await browser.close(); }
