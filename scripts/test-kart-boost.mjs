// node scripts/test-kart-boost.mjs [report.json] [base-ref]
// Pass 87dbbb4 as the ref to reproduce the failing test against the old game.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chromium } from 'playwright';

function runTrials() {
  // Exercise the actual AI branches just below and above their expected
  // thresholds. A shield item cannot change the simultaneous boost check.
  const ai = [];
  startRace();
  const bot = racers[1], random = Math.random;
  try {
    for (const [index, diff] of DIFFS.entries()) {
      selectedDiff = index;
      for (const hz of [30,60,120]) {
        for (const type of ['aiItemChance', 'aiBoostChance']) {
          const base = diff[type], chance = 1 - (1 - base) ** (60 / hz);
          const decisions = [-1e-9, 1e-9].map(delta => {
            Math.random = () => chance + delta;
            bot.heldItem = ITEMS.find(it => it.id === 'shield');
            bot.boostTimer = bot.speed = 0;
            stepRacer(bot, 1/hz, 0);
            return type === 'aiItemChance' ? !bot.heldItem : bot.boostTimer > 0;
          });
          const probability = typeof aiChance === 'function' ? aiChance(base,1/hz) : base;
          ai.push({ diff: diff.id, hz, type, decisions,
            oldPerSecond: 1 - (1-base)**hz, perSecond: 1 - (1-probability)**hz });
        }
      }
    }
  } finally { Math.random = random; }
  selectedTrack = selectedChar = 0;
  selectedDiff = 1;
  startRace();
  const p = racers[0], start = trackSamples[99], exit = trackSamples[134], finish = trackSamples[166];
  racers.length = 1;
  boostPads = itemBoxes = coinPickups = [];
  let sounds = 0;
  sfx.boost = () => sounds++;
  const key = (code, down = true, repeat = false) =>
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, repeat }));
  const target = $('tGas');
  const finger = identifier => new Touch({ identifier, target, clientX: 1, clientY: 1 });
  function gas(event, id = 1, other = []) {
    const touches = (event === 'touchstart' ? [...other, id] : other).map(finger);
    target.dispatchEvent(new TouchEvent(event, {
      targetTouches: touches, touches, changedTouches: [finger(id)], cancelable: true, bubbles: true
    }));
  }
  function input(code, down = true) {
    if (code === 'tGas') gas(down ? 'touchstart' : 'touchend');
    else key(code, down);
  }
  const signedDistance = gate => (p.pos.x - gate.pos.x) * gate.tangent.x +
    (p.pos.z - gate.pos.z) * gate.tangent.z;
  const round = n => +n.toFixed(6);
  function prepare(hz, charge, held, timer = 0) {
    gameState = 'racing';
    for (const code of ['KeyW','ArrowUp','KeyD','tGas']) input(code, false);
    p.pos.copy(start.pos);
    Object.assign(p, {
      speed: 26, sampleIdx: 99, heading: Math.atan2(start.tangent.x, start.tangent.z),
      drifting: true, driftCharge: charge, driftDir: -1, doubleBoostWindow: 0,
      boostTimer: timer, wallHitCooldown: 0, lateralVel: 0
    });
    p.stats.boostCount = 0;
    if (held) input(held);
    stepRacer(p, 1/hz, 0);
    for (let i = 1; i <= hz / 10; i++) stepRacer(p, 1/hz, i/hz);
    sounds = 0;
    return round(p.boostTimer);
  }

  // Same open-loop steering pulses from the apex for both runs. Disable only
  // the reward by expiring the claim window before the very same gas event.
  function drive(hz, charge, code, enabled, spam = false) {
    const before = prepare(hz, charge);
    if (!enabled) p.doubleBoostWindow = 0;
    input(code);
    if (spam) {
      input(code, false);
      input(code);
      key('KeyW', true, true);
    }
    const claim = { before, timer: round(p.boostTimer), count: p.stats.boostCount, sounds };
    let maxLat = 0, exitKmh;
    for (let i = 0; i < hz * 4; i++) {
      const frame = Math.floor(i * 30 / hz);
      keys.KeyD = [[0,3],[14,17],[26,29],[37,41],[47,51],[56,60]]
        .some(([a,b]) => frame >= a && frame < b);
      const d0 = signedDistance(finish), e0 = signedDistance(exit), v0 = p.speed;
      stepRacer(p, 1/hz, (i + 1)/hz);
      const s = trackSamples[p.sampleIdx];
      maxLat = Math.max(maxLat, Math.abs(p.pos.clone().sub(s.pos).dot(s.right)));
      const d1 = signedDistance(finish), e1 = signedDistance(exit);
      if (e0 < 0 && e1 >= 0) exitKmh = round(4.3 * (v0 + (p.speed - v0) * -e0 / (e1 - e0)));
      if (d1 >= 0) {
        const u = -d0 / (d1 - d0);
        return { ...claim, exitKmh, seconds: round((i + u)/hz), speed: round(v0 + (p.speed - v0) * u), maxLat: round(maxLat) };
      }
    }
    throw Error('Missed coast exit');
  }
  const matrix = [];
  for (const hz of [30,60,120]) {
    for (const [i, charge] of [.43,.88,1.36].entries()) {
      for (const code of ['KeyW','ArrowUp','tGas']) {
        const off = drive(hz, charge, code, false), on = drive(hz, charge, code, true);
        const repeated = drive(hz, charge, code, true, true);
        matrix.push({ hz, tier: i+1, code, off, on, repeated, savedMs: round(1000*(off.seconds-on.seconds)) });
      }
    }
  }
  const edges = [];
  function check(name, action, held, timer, charge = .88, wait = 0) {
    prepare(60, charge, held, timer);
    for (let i = 0; i < wait; i++) stepRacer(p, 1/60, i/60);
    $('toastText').textContent = '';
    const before = round(p.boostTimer);
    action();
    edges.push({ name, before, after: round(p.boostTimer), count: p.stats.boostCount, sounds, toast: $('toastText').textContent });
  }
  check('repeat alone', () => key('KeyW', true, true));
  check('held', () => key('KeyW'), 'KeyW');
  check('W + Up', () => key('ArrowUp'), 'KeyW');
  check('touch + W', () => key('KeyW'), 'tGas');
  check('W + touch', () => gas('touchstart'), 'KeyW');
  check('second finger still down', () => {
    gas('touchstart', 2, [1]); gas('touchend', 2, [1]); key('KeyW');
  }, 'tGas');
  check('cancel + re-touch', () => { gas('touchcancel'); gas('touchstart'); }, 'tGas');
  check('paused', () => { togglePause(); key('KeyW'); togglePause(); });
  check('resume', () => { togglePause(); togglePause(); key('KeyW'); });
  check('external boost above cap', () => key('KeyW'), null, 2.6);
  check('below first tier', () => key('KeyW'), null, 0, .419);
  check('window boundary', () => key('ArrowUp'), null, 0, .88, 18);
  check('late tap', () => gas('touchstart'), null, 0, .43, 16);
  check('blur and resume', () => {
    window.dispatchEvent(new Event('blur')); togglePause(); key('KeyW');
  }, 'KeyW');
  const before = prepare(60, .88, null, 1.8);
  input('KeyW');
  const capped = { before, after: round(p.boostTimer), count: p.stats.boostCount, sounds };
  return { matrix, edges, capped, ai };
}

const url = new URL('../games/kart.html', import.meta.url);
const source = process.argv[3] ? execFileSync('git', ['show', process.argv[3] + ':games/kart.html'],
  { cwd: new URL('../', import.meta.url), encoding: 'utf8', maxBuffer: 32 << 20 }) : await readFile(url,'utf8');
const html = source.replace(/<\/script>\s*<\/body>/,
  () => 'window.runTrials = ' + runTrials + ';</script></body>');
const browser = await chromium.launch({ executablePath: process.env.KART_BROWSER,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ hasTouch: true, offline: true });
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.addInitScript(() => { window.requestAnimationFrame = () => 0; });
  await page.route(url.href, route => route.fulfill({ contentType: 'text/html', body: html }));
  await page.goto(url.href);
  await page.waitForFunction(() => !!window.runTrials, null, { polling: 100 });
  const report = await page.evaluate(() => runTrials());
  if (process.argv[2]) {
    await mkdir(dirname(process.argv[2]), { recursive: true });
    await writeFile(process.argv[2], JSON.stringify(report, null, 2) + '\n');
  }
  console.table(report.matrix.map(({ hz, tier, code, off, on, savedMs }) => ({
    hz, tier, code, before: off.timer, after: on.timer, count: on.count, v0: off.speed, v1: on.speed,
    t0: off.seconds, t1: on.seconds, savedMs, maxLat: Math.max(off.maxLat,on.maxLat)
  })));
  console.table(report.edges);
  assert.deepEqual(errors, []);
  for (const { hz, tier, code, off, on, repeated, savedMs } of report.matrix) {
    const label = [hz,tier,code].join('/');
    assert.equal(off.timer, off.before);
    assert.equal(off.count + off.sounds, 0);
    assert.ok(Math.abs(on.timer - off.timer - .2) < 1e-5, label);
    assert.equal(on.count, 1, label);
    assert.equal(on.sounds, 1, label);
    assert.deepEqual(repeated, on, label);
    assert.ok(on.exitKmh >= off.exitKmh && on.speed >= off.speed, label);
    assert.ok(on.exitKmh <= 38 * 1.25 * 4.3, label);
    assert.ok(Math.abs(off.timer - ([0, .75, 1.15, 1.55][tier] - .10 - 1/hz)) < 1e-5, label);
    assert.ok(Math.max(on.maxLat, off.maxLat) < 7.4, 'wall contact ' + label);
    assert.ok(savedMs > 0, label);
  }
  for (const row of report.edges) {
    assert.equal(row.count + row.sounds, 0, row.name);
    assert.equal(row.after, row.before, row.name);
    assert.equal(row.toast, '', row.name);
  }
  assert.deepEqual(report.capped, { before: 1.683333, after: 1.75, count: 1, sounds: 1 });
  for (const row of report.ai) {
    const ref = report.ai.find(r => r.diff === row.diff && r.type === row.type && r.hz === 60);
    assert.deepEqual(row.decisions, [true, false], JSON.stringify(row));
    assert.ok(Math.abs(row.perSecond - ref.oldPerSecond) < 1e-12);
  }
} finally { await browser.close(); }
