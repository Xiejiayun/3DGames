import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startAssetServer } from './_test-utils.mjs';

// Test-only access to the actual inline module. No diagnostic globals ship to players.
const root = new URL('../', import.meta.url);
const html = await readFile(new URL('games/flappy.html', root), 'utf8');
for (const file of ['sky-post.glb', 'flight.js', 'harbor.js']) {
  const path = 'games/assets/flappy/' + file;
  const source = await readFile(new URL(path, root));
  const built = await readFile(new URL('dist/' + path, root));
  assert.ok(source.equals(built), 'build must publish the current ' + file);
}
const bridge = `window.qa = {
  THREE, scene, camera, renderer, bird, harbor, flight, chunks, terrainH, lumpy, flock, feathers,
  cloudMesh, farMeshes, lakeMist, sun, lake, skyUniforms, cloudAtlas, bgHeightRT, skyRT,
  setBird, setQuality, resetGame, update, animateVisuals, togglePause, CFG,
  get state() { return flight.phase; }, get birdY() { return flight.y; },
  get paused() { return flight.paused; },
  stop() { running = false; adaptive.enabled = false; },
  fly(steps, pilot = false) {
    for (let i = 1; i <= steps; i++) {
      if (pilot && i % 20 === 0 && flight.phase === 'play') {
        const gate = flight.gates.find(g => g.index === flight.score);
        const next = flight.gates.find(g => g.index === flight.score + 1);
        const target = gate.x < -.49 ? .4 * gate.center + .6 * next.center : gate.center;
        if (flight.y < target - .65 && flight.vy < .2) flight.flap();
      }
      update(CFG.STEP);
      if (i % 12 === 0) animateVisuals(.05);
    }
    this.render();
  },
  render(dt = 0) {
    renderFrame(dt);
    // A single-pixel read completes the render before the next quality change
    // can dispose its targets. Do not leave a SwiftShader queue for screenshot().
    const gl = renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }
};`;
let assetServer, browser;
const output = process.env.FLAPPY_SCREENSHOTS;
try {
  assetServer = await startAssetServer({
    '/games/flappy.html': html.replace(/<\/script>\s*<\/body>/, bridge + '</script></body>'),
  });
  browser = await chromium.launch({
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, hasTouch: true });
  const errors = [];
  await page.route(/^https:\/\//, route => {
    errors.push(`Unexpected external request: ${route.request().url()}`);
    return route.abort();
  });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  async function screenshot(name) {
    if (!output) return;
    await mkdir(output, { recursive: true });
    await page.screenshot({ path: `${output}/${name}.png`, animations: 'disabled', timeout: 60000 });
  }
  await page.goto(`${assetServer.origin}/games/flappy.html?lang=zh`);
  await page.waitForFunction(() => window.__fb3dReady && window.qa, null, { timeout: 60000 });
  await page.evaluate(() => qa.stop());
  const landscape = await page.evaluate(() => {
    qa.setQuality('low'); qa.render();
    const low = qa.chunks.reduce((n, c) => n + c.grassMesh.count, 0);
    qa.setQuality('high'); qa.render();
    const high = qa.chunks.reduce((n, c) => n + c.grassMesh.count, 0);
    const seam = Math.max(...[-270, -140, -16, -9, 0, 9, 75, 270].map(z =>
      Math.abs(qa.terrainH(0, z) - qa.terrainH(768, z))));
    const geo = qa.lumpy(1, 3.3, 0.14), expected = geo.clone();
    expected.computeVertexNormals();
    const normals = geo.attributes.normal.array;
    const normalError = Math.max(...normals.map((v, i) => Math.abs(v - expected.attributes.normal.array[i])));
    geo.dispose(); expected.dispose();
    return { low, high, seam, normalError };
  });
  assert.equal(landscape.low, 0, 'low quality must hide grass');
  assert(landscape.high > 10000, 'low -> high must restore vegetation');
  assert(landscape.seam < 1e-8, 'terrain loop must join continuously');
  assert(landscape.normalError < 1e-6, 'deformed rocks and crowns need updated normals');
  await screenshot('landscape-desktop');
  const landmarks = await page.evaluate(() => {
    const names = qa.harbor.islands.map(({ obj }) => obj.name);
    const blades = qa.harbor.islands.find(p => p.sails).sails;
    const before = blades.rotation.z;
    const bounds = obj => new qa.THREE.Box3().setFromObject(obj, true);
    qa.flight.flap();
    qa.fly(240, true);
    const first = qa.harbor.gates[0], g = qa.flight.gates[0];
    const upper = bounds(first.top), lower = bounds(first.bottom);
    const aligned = Math.abs(upper.min.y - g.hi) < .02 && Math.abs(lower.max.y - g.lo) < .02;
    const radius = Math.max(upper.max.x, lower.max.x) - g.x;
    const mail = Math.abs(bounds(first.mail).getCenter(new qa.THREE.Vector3()).y - g.center) < .15;
    const anchored = Math.abs(bounds(first.foot).min.y) < .01;
    const sails = blades.rotation.z !== before;
    qa.resetGame(); qa.render();
    return { names: [...new Set(names)], aligned, radius, mail, anchored, sails, collisionRadius: qa.CFG.LIP_R };
  });
  assert.deepEqual(landmarks.names, ['BeaconBay', 'Orchard', 'Bellhaven']);
  assert.ok(landmarks.sails && landmarks.mail && landmarks.anchored, 'functional GLB pivots, moving sails and anchored tower');
  assert.ok(landmarks.aligned && Math.abs(landmarks.radius - landmarks.collisionRadius) < .03,
    'collision proxies must track the lips of the exported geometry');
  console.log('PASS Sky Post diorama', landmarks);
  const birds = await page.evaluate(() => {
    const highlightsAttached = qa.bird.eyes.length === 2 && qa.bird.eyes.every(eye =>
      eye.children.some(o => o.material.name === 'Gouache') && eye.children.some(o => o.material.name === 'Lens'));
    const skins = ['blue', 'red', 'yellow'].map(name => {
      qa.setBird(name); return qa.bird.mats.body.color.getHex();
    });
    qa.flight.flap();
    const particles = qa.feathers.filter(f => f.m.visible).length;
    qa.resetGame();
    const cleared = qa.feathers.every(f => f.life === 0 && !f.m.visible);
    const bodyScales = qa.flock.children.map(b => b.children[0].scale.toArray());
    qa.render(0.15);
    const articulated = qa.flock.children.every(b => b.userData.wings.length === 2 &&
      Math.abs(b.userData.wings[0].rotation.x + b.userData.wings[1].rotation.x) < 1e-10);
    const stableBodies = qa.flock.children.every((b, i) => b.children[0].scale.toArray().every((v, j) => v === bodyScales[i][j]));
    return { highlightsAttached, skins, particles, cleared, articulated, stableBodies };
  });
  assert(birds.highlightsAttached, 'eye highlights must stay on the eye surface');
  assert.equal(new Set(birds.skins).size, 3, 'all three skins must remain distinct');
  assert(birds.particles > 0 && birds.cleared, 'restart must clear previous feather particles');
  assert(birds.articulated && birds.stableBodies, 'flock wings flap without squashing bodies');
  for (const skin of ['blue', 'red', 'yellow']) {
    await page.evaluate(name => {
      qa.setBird(name); qa.render();
    }, skin);
    await screenshot('bird-' + skin);
  }
  console.log('PASS Flappy birds:', birds);
  await page.evaluate(() => { qa.resetGame(); qa.render(); });
  for (const [width, height] of [[1440, 900], [390, 844], [844, 390], [320, 568], [568, 320]]) {
    await page.setViewportSize({ width, height });
    const framing = await page.evaluate(() => {
      window.dispatchEvent(new Event('resize')); qa.render();
      const p = qa.bird.root.position.clone().project(qa.camera);
      const title = document.querySelector('.title').getBoundingClientRect();
      const menu = document.querySelector('#menu').getBoundingClientRect();
      const inside = [...document.querySelectorAll('#startPanel button, #topBtns button:not([hidden]), .title')]
        .every(node => {
          const r = node.getBoundingClientRect();
          return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
        });
      const point = new qa.THREE.Vector3();
      let clipped = false;
      qa.bird.body.traverse(o => {
        if (!o.isMesh) return;
        const verts = o.geometry.attributes.position;
        for (let i = 0; i < verts.count; i++) {
          point.fromBufferAttribute(verts, i).applyMatrix4(o.matrixWorld).project(qa.camera);
          const y = (1 - point.y) * innerHeight / 2;
          if (Math.abs(point.x) > 1 || y < title.bottom || y > menu.top) clipped = true;
        }
      });
      return { x: (1 + p.x) * innerWidth / 2, y: (1 - p.y) * innerHeight / 2,
        title: title.bottom, menu: menu.top, width: innerWidth, inside, clipped };
    });
    assert(framing.y > framing.title && framing.y < framing.menu, 'menu preview must remain in free space');
    assert(Math.abs(framing.x - framing.width / 2) < 2, 'menu preview must remain centred');
    assert.ok(framing.inside && !framing.clipped, `full courier and controls must fit ${width}×${height}`);
    await screenshot('menu-' + width + 'x' + height);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('#startBtn').click();
  assert.equal(await page.evaluate(() => qa.state), 'play', 'start button begins gameplay');
  const pause = await page.evaluate(() => {
    qa.flight.flap(); qa.fly(284, true); qa.togglePause(true);
    const snapshot = () => JSON.stringify({
      birdY: qa.birdY, camera: qa.camera.position.toArray(),
      objects: [...qa.lakeMist, qa.flock].map(o => o.position.toArray()),
      bird: qa.bird.body.scale.toArray(), eyes: qa.bird.eyes.map(o => o.scale.toArray()),
      feathers: qa.feathers.map(f => [f.life, ...f.m.position.toArray()]),
      flight: qa.flight,
      gates: qa.harbor.gates.map(p => [p.group.position.x, p.top.position.y, p.mail.rotation.y]),
      islands: qa.harbor.islands.map(p => [p.obj.position.x, p.sails?.rotation.z]),
      cloth: Array.from(qa.bird.scarf.geometry.attributes.position.array),
      cirrus: qa.skyUniforms.uCirrusOff.value.toArray(),
      clouds: Array.from(qa.cloudMesh.geometry.attributes.iPos.array),
    });
    const before = snapshot();
    // Exercise every visual and simulation step, then draw once as the paused game does.
    for (let i = 0; i < 10; i++) {
      qa.update(.1);
      qa.animateVisuals(.1);
      if (before !== snapshot()) return false;
    }
    qa.render(.1);
    return before === snapshot();
  });
  assert(pause, 'pause must freeze all scene transforms, particles and timers');
  await page.keyboard.press('KeyP');
  assert.equal(await page.evaluate(() => qa.paused), false, 'keyboard resumes gameplay');
  const sceneryQuality = await page.evaluate(() => {
    const sample = mode => {
      qa.setQuality(mode); qa.render();
      return { clouds: qa.cloudMesh.geometry.instanceCount,
        shadowSize: qa.sun.shadow.map?.width,
        triangles: qa.farMeshes.reduce((n, m) => n + m.geometry.index.count / 3, 0),
        geometries: qa.renderer.info.memory.geometries };
    };
    const low = sample('low'), high = sample('high'), med = sample('med'), again = sample('high');
    return { low, high, med, again, sunAbove: qa.sun.position.y > qa.sun.target.position.y };
  });
  assert(sceneryQuality.high.clouds > sceneryQuality.med.clouds && sceneryQuality.med.clouds > sceneryQuality.low.clouds, 'cloud coverage must follow quality changes');
  assert(sceneryQuality.high.triangles > sceneryQuality.med.triangles && sceneryQuality.med.triangles > sceneryQuality.low.triangles, 'far terrain must follow quality changes');
  assert.equal(sceneryQuality.high.triangles, sceneryQuality.again.triangles, 'quality cycling must preserve terrain layout');
  assert.equal(sceneryQuality.high.geometries, sceneryQuality.again.geometries, 'quality cycling must release replaced terrain geometry');
  assert(sceneryQuality.sunAbove, 'physical sky light must come from above');
  await screenshot('physical-sky-mountains-clouds');
  const shadows = { med: sceneryQuality.med.shadowSize, high: sceneryQuality.again.shadowSize };
  assert.deepEqual(shadows, { med: 1024, high: 2048 }, 'quality changes must resize shadow render targets');
  await page.evaluate(() => {
    qa.loss = qa.renderer.getContext().getExtension('WEBGL_lose_context');
    if (!qa.loss) throw new Error('WEBGL_lose_context unavailable');
    qa.loss.loseContext();
  });
  await page.waitForFunction(() => window.__fb3dReady === false && !document.querySelector('#loading').classList.contains('hide'));
  await page.evaluate(() => qa.loss.restoreContext());
  await page.waitForFunction(() => window.__fb3dReady, null, { timeout: 60000 });
  await page.evaluate(() => qa.stop());
  assert.equal(await page.evaluate(() => qa.paused), true, 'restored gameplay waits for the player to resume');
  const restoredTextures = await page.evaluate(() => {
    const cloud = new Uint8Array(1024 * 1024 * 4);
    qa.renderer.readRenderTargetPixels(qa.cloudAtlas, 0, 0, 1024, 1024, cloud);
    let opaque = 0;
    for (let i = 3; i < cloud.length; i += 4) if (cloud[i] > 128) opaque++;
    const terrain = new Uint8Array(4), sky = new Uint16Array(4);
    qa.renderer.readRenderTargetPixels(qa.bgHeightRT, 0, 0, 1, 1, terrain);
    qa.renderer.readRenderTargetPixels(qa.skyRT, 256, 96, 1, 1, sky);
    return { cloudPixels: opaque, terrainAO: terrain[3], sky: Array.from(sky.slice(0, 3)) };
  });
  assert(restoredTextures.cloudPixels > 1000 && restoredTextures.terrainAO > 0 && restoredTextures.sky.some(v => v > 0), 'restored GPU targets must contain sky, mountain and cloud data');
  await screenshot('context-restored');
  console.log('Restored GPU targets:', restoredTextures);
  console.log('PASS Flappy camera, scenery quality, pause, shadows and context recovery', sceneryQuality);
  await page.locator('#pauseHomeBtn').click();
  await page.locator('#optionsBtn').click();
  await page.setViewportSize({ width: 568, height: 320 });
  await page.evaluate(() => { window.dispatchEvent(new Event('resize')); qa.render(); });
  assert.equal(await page.locator('#ui').evaluate(el => el.getBoundingClientRect().bottom), 320,
    'rotating the display with a focused control must not scroll the game');
  await screenshot('settings-landscape');
  await page.keyboard.press('ArrowUp');
  assert.equal(await page.evaluate(() => qa.state), 'start', 'opening settings must block flight input');
  await page.locator('[data-qual="low"]').click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.locator('[data-bird="red"]').getAttribute('aria-pressed'), 'true');
  await page.keyboard.press('KeyM');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.touchscreen.tap(195, 438);
  assert.equal(await page.evaluate(() => qa.state), 'play', 'tapping the playfield launches');
  await page.evaluate(() => qa.fly(264, true));
  await screenshot('portrait-flight');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  assert.equal(await page.evaluate(() => qa.paused), true, 'focus loss must pause a live flight');
  await page.locator('#resumeBtn').tap();
  await page.evaluate(() => qa.fly(240 * 3));
  assert.equal(await page.evaluate(() => qa.state), 'over');
  assert.deepEqual(await page.evaluate(() => {
    const box = document.querySelector('#overPanel').getBoundingClientRect();
    return [box.top, box.bottom, document.body.scrollHeight];
  }), [0, 844, 844], 'the result and canvas must stay flush with the viewport');
  await screenshot('portrait-result');
  await page.locator('#playBtn').tap();
  assert.equal(await page.evaluate(() => qa.state), 'play', 'retry launches without going back through the menu');
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => qa.fly(240 * 10, true));
  await screenshot('windmill-grove');
  await page.evaluate(() => qa.fly(240 * 16, true));
  await screenshot('bellhaven');
  await page.evaluate(() => qa.fly(240 * 5, true));
  assert.equal(await page.evaluate(() => qa.state), 'delivered');
  assert.equal(await page.locator('#finalScore').textContent(), '18');
  assert.equal(await page.locator('#finalMail').textContent(), '18');
  assert.equal(await page.locator('#bestScore').textContent(), '18');
  await screenshot('route-complete');
  await page.locator('#playBtn').click();
  await page.evaluate(() => qa.fly(240 * 2, true));
  assert.ok(await page.evaluate(() => qa.flight.score > 18 && qa.state === 'play'), 'continue into endless mode');
  // Reload the actual assets and inspect persistence in English with reduced motion.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${assetServer.origin}/games/flappy.html?lang=en`);
  await page.waitForFunction(() => window.__fb3dReady && window.qa, null, { timeout: 60000 });
  await page.evaluate(() => qa.stop());
  assert.equal(await page.locator('#startBtn').innerText(), 'Take off');
  assert.ok(Number(await page.locator('#record').textContent()) > 18, 'persist best at each passage');
  for (const selector of ['[data-bird="red"]', '#muteBtn', '[data-qual="low"]']) {
    assert.equal(await page.locator(selector).getAttribute('aria-pressed'), 'true');
  }
  await page.keyboard.press('Space');
  assert.equal(await page.evaluate(() => qa.state), 'play');
  await page.keyboard.press('Escape');
  await page.locator('#pauseRestartBtn').click();
  assert.deepEqual(await page.evaluate(() => [qa.state, qa.paused, qa.flight.score]), ['play', false, 0]);
  console.log('PASS Sky Post touch, keyboard, pause/retry, all mail, endless continuation, ZH/EN and saves');
  assert.deepEqual(errors, [], 'browser and shader errors');
  console.log('PASS Flappy landscape:', landscape);
} finally {
  await browser?.close();
  await assetServer?.close();
}
