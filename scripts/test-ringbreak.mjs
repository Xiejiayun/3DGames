import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { chromium } from 'playwright';
import { DIST_ROOT, mimeFor } from './_test-utils.mjs';
import { files } from './package-ringbreak.mjs';

const origin = 'http://127.0.0.1';
const entry = '/games/ringbreak.html';
const source = await readFile(join(DIST_ROOT, entry), 'utf8');
const assets = 'games/assets/ringbreak/';
const subtitles = JSON.parse(await readFile(join(DIST_ROOT, assets, 'radio.json'), 'utf8'));
let end = 0;
for (const [speaker, zh, start, duration, en] of Object.values(subtitles)) {
  assert.ok(['bot', 'tower'].includes(speaker) && zh && en && start >= end && duration > 0);
  end = start + duration;
}

// Run the real fixed-step simulation and event dispatch, drawing only selected frames
// on the CI software GPU. This bridge is injected into our local response only.
function attachFlightChecks() {
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = fn => fn === frame ? 0 : raf(fn);
  window.flightChecks = {
    state() {
      const g = game;
      return {
        mode, level: g?.id, phase: g?.phase, done: g?.done, hp: g?.player.hp, shield: g?.player.shield,
        cool: g?.player.cool, score: g?.score, fired: g?.fired, input: g?.control, held: input.pointer,
        perfect: g?.perfectGates, pulses: g?.perfectPulses, ready: g?.pulseOpportunity(), records,
        relay: display.relay.visible, ring: display.hoop.visible, beacons: display.batch.Beacon.cursor,
      };
    },
    step(seconds, drive) {
      const g = game;
      for (let tick = 0; tick < Math.round(seconds * 60) && mode === 'play'; tick++) {
        if (drive === 'pilot') {
          if (g.phase !== 'combat') break;
          const targets = g.enemies.filter(e => e.age > .1);
          const target = g.ring || targets.find(e => e.special || e.ark) || targets[0];
          if (target && tick % 6 === 0) {
            input.x = target.x;
            input.y = target.y;
          }
          input.pointer = !g.ring;
          if (g.pulseOpportunity()) g.pulse();
        }
        if (drive === 'warning' && g.pulseOpportunity()) break;
        g.tick(step, input);
        dispatch();
        display.ageEffects(step);
        sound.tick(step);
      }
      return this.state();
    },
    draw() {
      display.gl.info.reset();
      display.flight(game);
      drawHUD(game);
      const gl = display.gl.getContext();
      const row = new Uint8Array(gl.drawingBufferWidth * 4);
      gl.readPixels(0, gl.drawingBufferHeight >> 1, gl.drawingBufferWidth, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
      const colors = new Set(new Uint32Array(row.buffer)).size;
      const selectors = ['#mission', '#score', '#ability', '#hp', '#radio', '#tools', '#tip', '#danger', '#continue'];
      const visible = selectors.map(s => $(s)).filter(el => el.checkVisibility());
      for (const [i, el] of visible.entries()) {
        const a = el.getBoundingClientRect();
        if (a.left < -1 || a.right > innerWidth + 1 || a.bottom > innerHeight + 1 || a.top < -1)
          throw new Error(el.id + ' outside viewport');
        for (const other of visible.slice(i + 1)) {
          const b = other.getBoundingClientRect();
          if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)
            throw new Error(el.id + ' overlaps ' + other.id + ' at ' + innerWidth + '×' + innerHeight);
        }
      }
      return { ...this.state(), colors, calls: display.gl.info.render.calls };
    },
  };
}

assert.ok(source.includes('boot();'));
const testPage = source.replace('boot();', () => '(' + attachFlightChecks.toString() + ')();\nboot();');
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
async function openFlight(width, height, touch = false) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, locale: touch ? 'en-US' : 'zh-CN' });
  const fetched = new Set();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    const file = resolve(DIST_ROOT, '.' + url.pathname);
    if (url.origin !== origin || !file.startsWith(DIST_ROOT + sep)) {
      errors.push('Unexpected resource ' + url.href);
      return route.abort();
    }
    if (url.pathname === entry) return route.fulfill({ body: testPage, contentType: 'text/html; charset=utf-8' });
    const contentType = { '.mp3': 'audio/mpeg', '.glb': 'model/gltf-binary' }[extname(file)] || mimeFor(file);
    fetched.add(url.pathname.slice(1));
    return route.fulfill({ body: await readFile(file), contentType });
  });
  await page.goto(origin + entry + (touch ? '?lang=en' : '?lang=zh'));
  await page.waitForSelector('#start:visible, #retryLoad:visible');
  assert.equal(await page.getAttribute('body', 'data-mode'), 'menu', await page.textContent('#bootText'));
  for (const file of files) assert.ok(fetched.has(assets + file), 'game loaded ' + file);
  return page;
}

const step = (page, seconds, drive) => page.evaluate(args => flightChecks.step(...args), [seconds, drive]);
async function draw(page) {
  const view = await page.evaluate(() => flightChecks.draw());
  assert.ok(view.calls > 0 && view.colors > 32, 'WebGL draws a non-empty frame');
  return view;
}

try {
  const page = await openFlight(960, 540);
  await page.click('#mute');
  await page.click('#nextModel');
  assert.equal(await page.innerText('#shipText strong'), '方舟号');
  await page.click('#chapters');
  assert.equal(await page.locator('.waypoint:disabled').count(), 5);
  await page.click('[data-do="go0"]');
  await step(page, 3);
  assert.ok((await draw(page)).beacons > 0);
  await page.mouse.move(480, 247);
  await page.mouse.down();
  await page.mouse.down({ button: 'right' });
  const chord = await step(page, .3);
  assert.ok(chord.shield > 2 && chord.held && chord.fired > 1 && chord.cool > 11);
  await page.mouse.up({ button: 'right' });
  await page.mouse.up();
  await page.keyboard.press('h');
  assert.equal(await page.innerText('#dialogTitle'), '飞行手册');
  assert.equal((await step(page, 1)).cool, chord.cool);
  await page.keyboard.press('Escape');
  await page.click('[data-do="retry"]');
  assert.ok((await step(page, 16, 'warning')).ready, 'first incoming orb enters the timing window');
  await draw(page);
  assert.match(await page.innerText('#skillName'), /精准/);
  await page.keyboard.press('e');
  const pulse = await step(page, 0);
  assert.deepEqual([pulse.pulses, pulse.score, pulse.cool], [1, 300, 8]);
  await page.keyboard.press('e');
  assert.equal((await step(page, .7)).score, 300, 'no repeat reward while charging');
  const failed = await step(page, 125);
  assert.equal(failed.phase, 'failed');
  assert.equal(failed.records.length, 0);
  await draw(page);
  await page.click('#continue');
  await page.click('[data-do="retry"]');

  for (let i = 0; i < 6; i++) {
    const start = await step(page, 3);
    assert.equal(start.level, i);
    const view = await draw(page);
    assert.equal(view.ring, i === 2);
    assert.equal(view.relay, i === 3 || i === 4);
    if (i === 2) {
      await page.mouse.move(910, 477);
      await step(page, 4.5);
      assert.equal((await draw(page)).done, 0, 'missed gate gives no credit');
    }
    const finish = await step(page, 80, 'pilot');
    assert.equal(finish.phase, 'cleared', 'mission ' + (i + 1));
    assert.equal(finish.records.length, i + 1);
    assert.ok(finish.records[i].score > 0 && finish.records[i].stars >= 1);
    if (i === 2) assert.equal(finish.perfect, 5, 'all five replacement or following gates can be centered');
    if (i === 5) assert.ok(finish.pulses > 0, 'final approach rewards a timed shield');
    await step(page, 1);
    await draw(page);
    await page.click('#continue');
    if (i < 5) await page.click('[data-do="next"]');
  }
  assert.equal(await page.innerText('#dialogTitle'), '澜星重见曙光');
  await page.reload();
  await page.waitForSelector('#home:visible');
  assert.equal(await page.innerText('#completed'), '06');
  await page.click('#chapters');
  assert.equal(await page.locator('.waypoint:enabled').count(), 6);
  await page.close();

  const mobile = await openFlight(320, 568, true);
  await mobile.tap('#mute');
  await mobile.tap('#settings');
  await mobile.tap('[data-switch="assist"]');
  await mobile.tap('.menuBtns button');
  await mobile.tap('#start');
  await step(mobile, 3.3);
  await draw(mobile);
  assert.equal(await mobile.innerText('#objective'), 'Intercept');
  assert.match(await mobile.innerText('#subtitles'), /Laan Control/);
  await mobile.touchscreen.tap(170, 328);
  const touch = await step(mobile, .2);
  assert.equal(touch.input, 'touch');
  assert.equal(touch.fired, 1);
  await mobile.tap('#ability');
  assert.ok((await step(mobile, .1)).shield > 2);
  await draw(mobile);
  for (const [width, height] of [[568, 320], [640, 480], [768, 600]]) {
    await mobile.setViewportSize({ width, height });
    await mobile.waitForFunction(w => document.querySelector('#space').width === w, width);
    await draw(mobile);
  }
  await mobile.keyboard.down('Space');
  assert.equal((await step(mobile, 40)).phase, 'cleared');
  await mobile.keyboard.up('Space');
  await mobile.close();
  assert.deepEqual(errors, []);
  console.log('PASS Ringbreak: local WebGL assets, six missions, retry, save, precision, shield, pointer, keyboard, touch and bilingual HUD');
} finally {
  await browser.close();
}
