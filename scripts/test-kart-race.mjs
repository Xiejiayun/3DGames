// Drive full races at 60 Hz using the real keyboard handlers, AI, collisions and lap checks.
// Run with node scripts/test-kart-race.mjs (KART_BROWSER can select a local Chromium).
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const game = new URL('../games/kart.html', import.meta.url);
const source = await readFile(game, 'utf8');
const screenshots = process.env.KART_SCREENSHOTS || fileURLToPath(new URL('../output/playwright/kart-round/views/', import.meta.url));

// Skip GPU work between captures. Input, countdown, physics, HUD and storage run as shipped.
function installRaceTest() {
  const render = renderer.render.bind(renderer);
  renderer.render = (...args) => { if (gameState === 'practiceResult') render(...args); };
  lastTime = 0;
  let seed = 1234;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  function frames(n) {
    for (let i = 0; i < n; i++) animate(lastTime + 1000 / 60);
    return gameState;
  }
  function steer(code, down) {
    if (!!keys[code] !== down) dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', {code}));
  }
  function drive(trial) {
    const p = racers[0];
    let gasAt = 0;
    for (let i = 0; i < 180 * 60 && gameState === 'racing'; i++) {
      const target = trackSamples[(p.sampleIdx + 12) % trackSamples.length].pos;
      const turn = wrapAngle(Math.atan2(target.x - p.pos.x, target.z - p.pos.z) - p.heading);
      // Follow the right-turn and apex markers, then either hold gas or lift for 0.1s.
      const drift = trial && p.sampleIdx >= 76 && p.sampleIdx < 99;
      const start = drift && !p.drifting;
      steer('KeyA', !start && turn > 0.02);
      steer('KeyD', start || turn < -0.02);
      if (trial) {
        steer('ShiftLeft', drift);
        if (trial === 'retap' && p.drifting && !drift) gasAt = i + 6;
        steer('KeyW', i >= gasAt);
      }
      frames(1);
    }
    steer('KeyA', false);
    steer('KeyD', false);
    return {state: gameState, laps: p.lapTimes, seconds: raceTime, time: fmtTime(raceTime), stats: p.stats};
  }
  function grid() {
    const p = racers[0];
    return [gameState, racers.length, p.sampleIdx, p.speed, p.lap, p.lapTimes.length,
      raceTime, p.charCfg.id, DIFFS[selectedDiff].id,
      worldGroup.children.find(obj => obj.userData.assetId === TRACKS[selectedTrack].id)?.userData.assetId];
  }
  window.qa = {
    frames, drive, grid, touch,
    get boosts() { return racers[0].stats.boostCount; },
    get pickups() { return [itemBoxes.length, boostPads.length, coinPickups.length]; },
  };
}

async function touchRace(page) {
  // Chromium issues trusted touch events, one finger at a time, on the actual button hitboxes.
  const cdp = await page.context().newCDPSession(page);
  const points = [];
  for (const id of ['tGas', 'tRight', 'tDrift']) {
    const box = await page.locator('#' + id).boundingBox();
    points.push({id: points.length + 1, x: box.x + box.width / 2, y: box.y + box.height / 2});
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: points});
    if (id === 'tGas') await page.evaluate(() => qa.frames(50));
  }
  assert.deepEqual(await page.evaluate(() => {
    qa.frames(24);
    return [qa.touch.gas, qa.touch.right, qa.touch.drift, document.querySelector('#driftStageTag').textContent];
  }), [true, true, true, 'LV1 MINI']);
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchCancel', touchPoints: []});
  assert.equal(await page.evaluate(() => Object.values(qa.touch).some(Boolean)), false);
  await page.evaluate(() => qa.frames(7));
  await page.locator('#tGas').tap();
  assert.equal(await page.evaluate(() => qa.boosts), 0, 'cancel incorrectly armed a double boost');
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: points});
  await page.evaluate(() => qa.frames(24));
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
  await page.evaluate(() => qa.frames(7));
  await page.locator('#tGas').tap();
  await page.locator('#tGas').tap();
  assert.equal(await page.evaluate(() => qa.boosts), 1, 'expected just one three-finger double boost');
  await cdp.detach();
}

async function practiceRace(page) {
  const bests = () => page.evaluate(() => Object.entries(localStorage).filter(([key]) => key.startsWith('tk3d_best_')).sort());
  const before = await bests();
  const click = selector => page.locator(selector).click();
  const button = page.locator('#practiceBtn');
  assert.ok(!await button.isVisible() || !await button.isEnabled(), 'practice offered on alpine');
  await click('#trackChoices button:first-child');
  await click('#charChoices button:first-child');
  await click('#diffChoices button:nth-child(2)');
  await button.click();
  const ready = ['ready', 1, 40, 26, 1, 0, 0, 'blaze', 'pro', 'coast'];
  assert.deepEqual(await page.evaluate(() => qa.grid()), ready);
  assert.deepEqual(await page.evaluate(() => qa.pickups), [0, 0, 0]);
  assert.equal(await page.evaluate(() => qa.frames(60)), 'ready');
  await page.keyboard.down('ArrowUp');
  assert.equal(await page.evaluate(() => qa.frames(30)), 'racing');
  await page.keyboard.press('r');
  await page.keyboard.up('ArrowUp');
  assert.deepEqual(await page.evaluate(() => qa.grid()), ready);

  const trials = [];
  for (const mode of ['held', 'retap']) {
    await page.keyboard.down('w');
    const run = await page.evaluate(mode => qa.drive(mode), mode);
    await page.keyboard.up('w');
    assert.equal(run.state, 'practiceResult');
    assert.equal(run.stats.driftCount, 1);
    assert.equal(run.stats.boostCount, mode === 'held' ? 0 : 1);
    assert.deepEqual(run.laps, []);
    const current = await page.locator('#practiceCurrent').innerText();
    const feedback = await page.locator('#practiceFeedback').innerText();
    assert.match(current, /\d+\s*km\/h/);
    assert.match(current, /\d+\.\d+\s*s/);
    assert.match(feedback, mode === 'held' ? /油门没松开/ : /双喷/);
    assert.ok(current.includes(run.seconds.toFixed(3)));
    trials.push({mode, current, feedback});
    if (mode === 'held') {
      await click('#practiceRetry');
      assert.deepEqual(await page.evaluate(() => qa.grid()), ready);
    }
  }
  const previous = await page.locator('#practicePrevious').innerText();
  const numbers = text => text.match(/\d+(?:\.\d+)?/g).map(Number);
  assert.deepEqual(numbers(previous), numbers(trials[0].current));
  const [v1, t1] = numbers(previous), [v2, t2] = numbers(trials[1].current);
  assert.ok(t2 < t1 && v2 > v1, 'no visible speed or time gain');
  assert.notEqual(trials[1].feedback, trials[0].feedback);
  await page.screenshot({path: join(screenshots, 'mobile-practice-result.png'), animations: 'disabled'});
  await click('#langBtn');
  assert.match(await page.locator('#practiceFeedback').innerText(), /double boost/i);
  await click('#practiceExit');
  await button.click();
  assert.match(await page.locator('#practiceSteps').innerText(), /drift/i);
  await page.locator('#tGas').tap();
  assert.equal(await page.evaluate(() => qa.frames(6)), 'racing');
  await click('#retryNow');
  assert.deepEqual(await page.evaluate(() => qa.grid()), ready);
  await click('#exitNow');
  await button.click();
  await page.keyboard.press('w');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#resumeBtn').innerText(), 'Resume');
  await click('#langBtn');
  assert.equal(await page.locator('#resumeBtn').innerText(), '继续比赛');
  await click('#menuBtn');
  assert.deepEqual(await bests(), before);
  await click('#startBtn');
  assert.deepEqual(await page.evaluate(() => qa.grid()), ['countdown', 4, 594, 0, 1, 0, 0, 'blaze', 'pro', 'coast']);
  assert.ok(await page.evaluate(() => qa.pickups.every(n => n > 0)), 'missing pickups after practice');
  assert.equal(await page.locator('#practiceGuide').isVisible(), false);
  return trials;
}

const browser = await chromium.launch({
  executablePath: process.env.KART_BROWSER,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  // First boot the exact on-disk file with networking disabled. The longer
  // input replays below use a separate page and a deterministic frame clock.
  const raw = await browser.newPage({ offline: true, locale: 'zh-CN', viewport: {width: 667, height: 375}, hasTouch: true });
  const errors = [];
  raw.on('pageerror', e => errors.push(e.message));
  raw.on('request', req => { if (/^https?:/.test(req.url())) errors.push(req.url()); });
  await raw.goto(game.href);
  await raw.locator('#practiceBtn').click();
  await raw.locator('#practiceGuide').waitFor();
  await raw.locator('#tGas').tap();
  await raw.locator('#pauseBtn').waitFor();
  await raw.locator('#exitNow').click();
  await raw.locator('#startBtn').waitFor();
  await raw.close();
  assert.deepEqual(errors, []);

  const page = await browser.newPage({
    hasTouch: true, viewport: {width: 844, height: 390}, offline: true, locale: 'zh-CN',
  });
  page.setDefaultTimeout(10000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', req => { if (/^https?:/.test(req.url())) errors.push(req.url()); });
  await page.addInitScript(() => {
    localStorage.tk3d_hq = '0';
    localStorage.tk3d_mute = '1';
    localStorage.tk3d_best_forest_rookie = '45.000';
    const raf = requestAnimationFrame;
    window.requestAnimationFrame = cb => cb.name === 'animate' ? 0 : raf(cb);
  });
  const body = source.replace(/<\/script>\s*<\/body>/, () => '(' + installRaceTest + ')();</script></body>');
  await page.route(game.href, route => route.fulfill({body, contentType: 'text/html;charset=utf-8'}));
  await page.goto(game.href);
  await page.waitForFunction(() => window.qa, null, {timeout: 60000});
  const click = selector => page.locator(selector).click();
  const runs = [];
  const combinations = [
    ['coast', 'blaze', 1, 'pro'],
    ['forest', 'frost', 0, 'rookie'],
    ['alpine', 'volt', 2, 'master'],
  ];
  for (const [i, [track, char, difficulty, diff]] of combinations.entries()) {
    await page.locator('#trackChoices button').nth(i).click();
    await page.locator('#charChoices button').nth(i).click();
    await page.locator('#diffChoices button').nth(difficulty).click();
    await click('#startBtn');
    const start = ['countdown', 4, 594, 0, 1, 0, 0, char, diff, track];
    assert.deepEqual(await page.evaluate(() => qa.grid()), start);
    assert.equal(await page.evaluate(() => qa.frames(194)), 'racing');
    if (i === 0) {
      await touchRace(page);
      await page.keyboard.press('Escape');
      await click('#restartBtn');
      assert.deepEqual(await page.evaluate(() => qa.grid()), start);
      assert.equal(await page.evaluate(() => qa.frames(194)), 'racing');
    }
    await page.keyboard.down('w');
    const run = await page.evaluate(() => qa.drive());
    await page.keyboard.up('w');
    assert.equal(run.state, 'finished', track);
    assert.equal(run.laps.length, 3);
    assert.ok(run.laps.every(t => t > 5));
    assert.ok(Math.abs(run.laps.reduce((a, b) => a + b) - run.seconds) < 1e-6);
    assert.equal(await page.locator('#resultTime').textContent(), run.time);
    assert.equal(await page.locator('#standingsList .standing-row').count(), 4);
    assert.equal(await page.locator('#resultNewBest').isVisible(), i !== 1);
    const best = await page.evaluate(key => localStorage[key], 'tk3d_best_' + track + '_' + diff);
    assert.equal(best, i === 1 ? '45.000' : run.seconds.toFixed(3));
    runs.push({track, diff, laps: run.laps.map(t => +t.toFixed(3)), best});
    await click('#resultMenuBtn');
    if (i === 1) assert.match(await page.locator('#bestTimeTag').textContent(), /00:45\.00/);
  }
  const trials = await practiceRace(page);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({offline: true, runs, trials}, null, 2));
} finally {
  await browser.close();
}
