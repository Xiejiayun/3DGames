import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Flight, CFG, hitsGate } from '../games/assets/flappy/flight.js';

function advance(f, seconds) {
  for (let i = 0; i < Math.round(seconds / CFG.STEP); i++) f.advance(CFG.STEP);
}

test('the torso can graze a rounded corner, not cross a lit rim or shaft', () => {
  const g = { x: 0, lo: 3, hi: 7 };
  assert.equal(hitsGate(5, g), false);
  for (const [edge, sign] of [[3, 1], [7, -1]]) {
    for (const side of [-1, 1]) {
      g.x = side * CFG.LIP_R;
      assert.equal(hitsGate(edge + sign * (CFG.RY + .01), g), false);
      assert.ok(hitsGate(edge + sign * (CFG.RY - .01), g));
      g.x = side * (CFG.LIP_R + .8 * CFG.RX);
      assert.equal(hitsGate(edge + sign * CFG.RY * .8, g), false);
      assert.ok(hitsGate(edge + sign * CFG.RY * .3, g));
      assert.equal(hitsGate(edge - sign * 2, g), false);
      g.x = side * CFG.POST_R;
      assert.ok(hitsGate(edge - sign * 2, g));
    }
  }
});

test('points require complete clearance, even after taking a letter', () => {
  const f = new Flight();
  const g = f.gates[0];
  f.flap();
  f.travel = CFG.FIRST_X;
  f.y = g.center;
  f.vy = 0;
  advance(f, .036);
  assert.equal(f.mail, 1);
  assert.equal(f.score, 0);
  f.y = g.hi;
  advance(f, .8);
  assert.equal(f.phase, 'over');
  assert.equal(f.cause, 'high');
  assert.equal(f.score, 0);
  assert.equal(f.mail, 1);
});

test('four letters buy a single recovery, including a ground strike right before a beacon', () => {
  for (const [x, cause] of [[1.1, 'low'], [-1.18, 'high'], [2.09, 'ground']]) {
    const events = [];
    const f = new Flight(e => events.push(e));
    f.flap();
    f.charge = CFG.CHARGE;
    f.travel = CFG.FIRST_X - x;
    f.y = cause === 'high' ? 11 : cause === 'low' ? 2 : .38;
    f.vy = -1;
    advance(f, .08);
    assert.ok(f.assist);
    assert.equal(f.shield, false);
    f.paused = true;
    const pose = JSON.stringify(f);
    f.flap();
    advance(f, 1);
    assert.equal(JSON.stringify(f), pose);
    f.paused = false;
    advance(f, .79);
    assert.equal(f.score, 1);
    assert.equal(f.mail, 0);
    assert.equal(f.saved, 1);
    assert.equal(f.assist, null);
    assert.equal(f.phase, 'play');
    advance(f, 2.5);
    assert.equal(f.phase, 'over');
    assert.equal(events.filter(e => e === 'rescue').length, 1);
    assert.equal(events.filter(e => e === 'impact').length, 1);
    f.reset();
    assert.equal(f.phase, 'start');
    assert.equal(f.saved + f.charge + f.score + f.travel, 0);
    assert.ok(f.gates.every(g => !g.taken && !g.assisted && !g.passed));
  }
});

test('a repeatable all-letter route leads into a bounded endless course', () => {
  const notes = [];
  const f = new Flight(e => notes.push(e), () => .52);
  f.flap();
  // One input opportunity per 83 ms. No coordinate changes or collision overrides.
  function pilot() {
    const g = f.gates.find(g => g.index === f.score);
    const next = f.gates.find(g => g.index === f.score + 1);
    const target = g.x < -.49 ? .4 * g.center + .6 * next.center : g.center;
    if (f.y < target - .65 && f.vy < .2) f.flap();
  }
  const pool = f.gates.slice();
  for (let i = 1; i <= 240 * 40 && f.phase === 'play'; i++) {
    if (i % 20 === 0) pilot();
    f.advance(CFG.STEP);
  }
  assert.equal(f.phase, 'delivered');
  assert.equal(f.score, 18);
  assert.equal(f.mail, 18);
  assert.equal(f.saved, 0);
  assert.equal(notes.filter(e => e === 'charged').length, 1);
  const stopped = JSON.stringify(f);
  f.flap();
  advance(f, 1);
  assert.equal(JSON.stringify(f), stopped);
  f.proceed();
  for (let i = 1; i <= 240 * 100 && f.phase === 'play'; i++) {
    if (i % 20 === 0) pilot();
    f.advance(CFG.STEP);
    if (i % 240 === 0) {
      const gates = [...f.gates].sort((a, b) => a.index - b.index);
      for (let k = 1; k < gates.length; k++) {
        assert.ok(Math.abs(gates[k].x - gates[k-1].x - CFG.SPACING) < 1e-8);
        assert.ok(gates[k].lo >= 1.9 && gates[k].hi < CFG.CEILING);
      }
    }
  }
  assert.ok(f.score >= 70, 'endless mode must keep spawning playable gates');
  assert.ok(f.gates.every((item, i) => item === pool[i]));
  assert.equal(notes.filter(e => e === 'delivered').length, 1);
});
