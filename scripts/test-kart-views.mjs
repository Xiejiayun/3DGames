// node scripts/test-kart-views.mjs [base git ref] [--quick]
// Compare identical race HUD + chase positions from fully offline single-file builds.
// --quick omits the synchronous WebGL measurements for visual iteration.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'output/playwright/kart-round/views');
const base = process.argv.slice(2).find(arg => !arg.startsWith('--')) || '87dbbb4';
const quick = process.argv.includes('--quick');
const positions = { entry: 45, turn: 64, apex: 81, release: 94, exit: 102 };
const sizes = { desktop: [1280, 720], mobile: [844, 390] };

// Expose only in the temporary files. HUD, pickup positions, camera and renderer
// are the game's own. Hold the vehicle at each centreline sample for comparison.
function setupViews() {
  $('startBtn').click();
  gameState = 'racing';
  camMode = 0;
  const p = racers[0];
  // Collect the coin we have just passed so it isn't between the camera and kart.
  p.sampleIdx = 42;
  p.pos.copy(trackSamples[p.sampleIdx].pos);
  stepRacer(p, 0, 0);
  clearParticles();
  const signs = ['approach', 'apex', 'exit'].map(part => worldGroup.getObjectByName('coast-turn1-' + part)).filter(Boolean);
  window.shot = (index, measure) => {
    const { pos, tangent } = trackSamples[index];
    p.pos.copy(pos);
    p.sampleIdx = index;
    p.heading = Math.atan2(tangent.x, tangent.z);
    // On exit include the wider turbo camera after the centreline boost pad.
    p.boostTimer = index >= 94 ? .75 : 0;
    p.speed = p.boostTimer ? 40 : 26;
    camera.fov = p.boostTimer ? 75 : 62;
    camera.updateProjectionMatrix();
    // Keep one rival ahead and two behind. Avoid both the coin and boost pad
    // at the snapshot stations so a pickup toast never obscures the comparison.
    for (const [i, station] of [index + 16, 10, 6].entries()) {
      const r = racers[i + 1], s = trackSamples[station];
      r.pos.copy(s.pos).addScaledVector(s.right, i === 1 ? -3.5 : 2);
      r.sampleIdx = station;
      r.heading = Math.atan2(s.tangent.x, s.tangent.z);
    }
    raceTime = index / 21;
    // Prime chase smoothing at its steady state, with a zero simulation step.
    const fwd = new THREE.Vector3(Math.sin(p.heading), 0, Math.cos(p.heading));
    camPosSmooth.copy(pos).addScaledVector(fwd, -7.2);
    camPosSmooth.y += 3.3;
    camLookSmooth.copy(pos).addScaledVector(fwd, 9.5);
    camLookSmooth.y += 1.1;
    lastTime = 5000;
    window.seedFrame(index);
    animate(lastTime);
    const result = { index, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    // Check direct lines of sight to both karts, boxes and points across the
    // bend. Also inspect screenshots for silhouette edges and HUD overlap.
    result.signs = signs.length;
    result.sightlines = 0;
    const targets = [p.pos, racers[1].pos].map(pos => pos.clone().setY(pos.y + 1));
    targets.push(...itemBoxes.map(box => box.pos));
    for (let i = index + 4; i <= index + 32; i += 4) {
      for (const side of [-6, 0, 6]) targets.push(trackSamples[i].pos.clone().addScaledVector(trackSamples[i].right, side));
    }
    for (const target of targets) {
      const { x, y, z } = target.clone().project(camera);
      if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > 1 || target.distanceTo(camera.position) > 55) continue;
      const delta = target.clone().sub(camera.position);
      const ray = new THREE.Raycaster(camera.position, delta.clone().normalize(), 0, delta.length());
      if (ray.intersectObjects(signs).length) throw Error('Obstructed view at sample ' + index);
      result.sightlines++;
    }
    if (measure) {
      // A single pixel readback drains the WebGL queue. This measures fixed-scene
      // render cost including the sync point, not live FPS or device performance.
      const gl = renderer.getContext(), pixel = new Uint8Array(4);
      const times = [];
      for (let i = -3; i < 11; i++) {
        const start = performance.now();
        renderer.render(scene, camera);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        if (i >= 0) times.push(+(performance.now() - start).toFixed(2));
      }
      result.renderMs = times;
      result.medianMs = [...times].sort((a, b) => a - b)[5];
      if (gl.isContextLost()) throw new Error('WebGL context lost');
    }
    return result;
  };
  window.openMenu = backToMenu;
  window.drawFrame = () => animate(lastTime + 1000 / 60);
  window.loadedTracks = TRACKS.filter(t => assetLibrary.has(t.id)).map(t => t.id);
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.KART_BROWSER,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const report = { base, browser: browser.version(), sizes, renderer: 'SwiftShader, HQ, DPR 1', before: {}, after: {} };
try {
  for (const version of ['before', 'after']) {
    const html = version === 'before'
      ? execFileSync('git', ['show', base + ':games/kart.html'], { cwd: root, encoding: 'utf8', maxBuffer: 32 << 20 })
      : await readFile(join(root, 'games/kart.html'), 'utf8');
    const coast = Buffer.from(html.match(/id="kart-file-coast">([^<]+)/)[1], 'base64');
    report[version].bytes = {
      htmlLF: Buffer.byteLength(html.replaceAll('\r\n', '\n')),
      coastGlb: gunzipSync(coast).length, coastGzip: coast.length
    };
    const temp = join(output, `race-${process.pid}-${version}.html`);
    const source = html.replace(/<\/script>\s*<\/body>/, () => `(${setupViews})();</script></body>`);
    assert.ok(source !== html, 'missing kart module');
    await writeFile(temp, source, { flag: 'wx' });
    try {
      for (const [name, [width, height]] of Object.entries(sizes)) {
        const mobile = name === 'mobile';
        const page = await browser.newPage({ viewport: { width, height }, locale: 'zh-CN',
          offline: true, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1 });
        const errors = [];
        page.on('pageerror', e => errors.push(String(e)));
        page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()); });
        await page.addInitScript(mobile => {
          if (!mobile) Object.defineProperty(navigator, 'maxTouchPoints', { value: 0 });
          window.requestAnimationFrame = () => 0;
          localStorage.setItem('tk3d_mute', '1');
          let seed = 1729;
          window.seedFrame = i => { seed = 1729 + i; };
          Math.random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
        }, mobile);
        await page.goto(pathToFileURL(temp).href);
        await page.waitForFunction(() => window.shot, null, { polling: 100, timeout: 60000 });
        assert.deepEqual(await page.evaluate(() => window.loadedTracks), ['coast', 'forest', 'alpine']);
        assert.equal(await page.locator('#tGas').isVisible(), mobile);
        const rows = report[version][name] = {};
        for (const [phase, index] of Object.entries(positions)) {
          rows[phase] = await page.evaluate(args => window.shot(...args), [index, !quick && phase === 'entry']);
          assert.equal(rows[phase].signs, version === 'before' ? 0 : 3);
          assert.ok(rows[phase].sightlines > 10);
          await page.screenshot({ path: join(output, `${name}-${phase}-${version}.png`), animations: 'disabled' });
        }
        if (version === 'after') {
          await page.evaluate(() => window.openMenu());
          await page.locator('#practiceBtn').click();
          await page.evaluate(() => window.drawFrame());
          const cue = page.locator('#practiceCue');
          assert.ok(await cue.isVisible());
          assert.match(await cue.innerText(), /油门/);
          assert.ok(await page.locator('#practiceSteps').isVisible());
          await page.screenshot({ path: join(output, `${name}-practice-ready.png`), animations: 'disabled' });
        }
        console.log(version, name, rows.entry);
        await page.close();
        assert.deepEqual(errors, []);
      }
    } finally {
      await unlink(temp);
    }
  }
  if (!quick) await writeFile(join(output, 'performance.json'), JSON.stringify(report, null, 2) + '\n');
} finally {
  await browser.close();
}
