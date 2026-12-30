import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { launch, probe } from './browser.mjs';
import { run } from './runs.mjs';

// Synthetic fresh profile, captured on 87dbbb4 with the built-in slot, export and replay writers.
// Seed 1741. The slot is mid-load. The full command tape ends in failure.
const old = JSON.parse(readFileSync(new URL('v1-87dbbb4.json', import.meta.url), 'utf8'));
const browser = await launch();
try {
  const { page, errors } = await probe(browser);
  const imported = await page.evaluate(async ({ raw, backup }) => {
    const { fm, jA, SC, Qv, Gv, Yn } = window.zt;
    fm('slot1', raw);
    const saved = jA(1);
    function resume(slot) {
      const s = new Yn(slot.game.opt, slot.game);
      const start = { ticks: s.ticks, stage: s.mission.stage, charge: s.mission.charge,
        seed: s.seed, ships: s.units.filter(u => u.leader === s.mission.ferry).length };
      while (!s.over && s.time < 270) s.tick();
      return { start, end: s.over, checksum: s.seed, tick: s.ticks };
    }
    const direct = resume(saved), exported = SC();
    const parsed = await Qv(backup);
    if (!Gv(parsed)) throw Error('Local storage import failed');
    const migrated = resume(jA(1)), again = SC();
    const wrong = JSON.parse(backup);
    wrong.slots[1].seed++;
    let rejected = false;
    try { await Qv(JSON.stringify(wrong)); } catch { rejected = true; }
    return { direct, migrated, exported, again, rejected, unchanged: SC() === again };
  }, old);
  assert.deepEqual(imported.direct, imported.migrated);
  assert.equal(imported.direct.start.ticks, 337);
  assert.equal(imported.direct.start.stage, 1);
  assert.equal(imported.direct.start.ships, 2);
  assert.equal(imported.direct.checksum, old.tape.checksum);
  assert.equal(imported.direct.tick, old.tape.ticks);
  assert.deepEqual(imported.direct.end, old.tape.end);
  assert.deepEqual(JSON.parse(imported.exported), JSON.parse(old.backup));
  assert.deepEqual(JSON.parse(imported.again), JSON.parse(old.backup));
  assert(imported.rejected && imported.unchanged);
  console.log('PASS v1 slot, import, export, same outcome after reload, invalid backup rejection');

  const repaired = await page.evaluate(run, { level: 1, seed: 1741, plan: 'fleet+aid', when: 3, tape: true });
  for (const tape of [old.tape, repaired.tape]) {
    const result = await page.evaluate(async tape => {
      const { Yn, wa, Ll, Hl, G0, pn, p3 } = window.zt;
      const game = { s: new Yn(tape.opt), history: [] }, live = new Hl(game);
      let index = 0;
      while (!game.s.over && game.s.ticks < tape.ticks) {
        while (tape.log[index]?.[0] === game.s.ticks) pn(game, ...tape.log[index++].slice(1));
        if (!live.step(game)) throw Error('Invalid live timeline');
        game.s.events.length = 0;
      }
      const copy = G0(game);
      const instant = live.finish(copy);
      const playback = new wa(tape);
      while (playback.step()) {}
      playback.rewind(975);
      while (!playback.seekStep(975, 50)) {}
      if (playback.s.ticks !== 975) throw Error('Rewind failed');
      while (playback.step()) {}
      const main = new Ll(tape);
      while (!main.advance(50)) {}
      const worker = await p3(tape, new AbortController().signal);
      const compact = ({ advice, events, samples }) => ({ advice, events, samples });
      return { instant: compact(instant), main: compact(main.report()), worker: worker && compact(worker),
        copy, end: playback.s.over, seed: playback.s.seed, mismatch: playback.mismatch };
    }, tape);
    assert.equal(result.mismatch, false);
    assert.equal(result.seed, tape.checksum);
    assert.deepEqual(result.end, tape.end);
    assert.deepEqual({ ...result.copy, date: tape.date }, tape);
    assert.deepEqual(result.instant, result.main);
    assert.ok(result.worker, 'Worker replay must succeed without fallback');
    assert.deepEqual(result.instant, result.worker);
    const hit = result.instant.events.filter(e => e.label.includes('跌破 75%'));
    assert.equal(hit.length, 1);
    assert.equal(hit[0].tick, 1199);
    assert.match(result.instant.advice, /01:19.*在侧.*资金.*潮晶.*下局/s);
    console.log('PASS live, replay, seek, main thread and worker', tape.end.reason, result.instant.advice);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
