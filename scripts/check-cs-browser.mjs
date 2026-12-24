import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { startAssetServer } from './_test-utils.mjs';
import { checkRescue } from './check-cs-rescue.mjs';
import { checkAttribution, checkBlasts, checkCombat, checkCoverShots, checkShotArrival, checkTriggerTiming } from './check-cs-combat.mjs';
import { checkThrows, checkPatrolThrows, checkFlightReplay } from './check-cs-throws.mjs';
import { checkWaterReplay } from './check-cs-water.mjs';
import { checkShotReview } from './check-cs-shot-review.mjs';
import { checkCrossfire, checkHitTiming, checkRecoveryTimer, checkReloadCue, checkScopeGlint } from './check-cs-feedback.mjs';
import { checkTouch } from './check-cs-touch.mjs';
import { checkStreaming } from './check-cs-streaming.mjs';
import { checkShopLoading, checkShopInspection } from './check-cs-shop.mjs';
import { checkBoot, checkQualityChange } from './check-cs-boot.mjs';
import { checkSignal, checkPlayerRoutes, checkSignalHazards, checkSignalCover, checkSignalLane } from './check-cs-signal.mjs';
import { checkProgress, checkClassicRecords, checkSharedRecords } from './check-cs-progress.mjs';
import { checkGait, checkRampSteps, checkFlight } from './check-cs-gait.mjs';
import { checkFalls, checkFallingView } from './check-cs-fall.mjs';
import { checkCoverPose, checkLowRoof } from './check-cs-cover.mjs';
import { checkSearch } from './check-cs-search.mjs';
import { checkAudio } from './check-cs-audio.mjs';
import { checkSpatialSound, checkStepCues, checkLandingAudio, checkGroundContacts } from './check-cs-spatial.mjs';
import { checkActorDetail, checkActorOcclusion } from './check-cs-detail.mjs';
import { checkActorShadows, checkFlashShadows } from './check-cs-shadows.mjs';
import { checkRoundReplay, checkCloseShot, checkMuzzleReplay, checkFieldCases, checkPlayerActions, checkBlastReplay, checkFuseReplay, checkSignalReplay, checkAllyReplay, checkMissionReplay, checkReplayHighlights, checkFirstContactReplay } from './check-cs-replay.mjs';
import { checkFullscreen, checkFreeLook } from './check-cs-screen.mjs';
import { checkMotion, checkJumpWindows, checkStrideView, checkTurnSway, checkContact, checkIdleRendering } from './check-cs-motion.mjs';
import { checkKeys } from './check-cs-keys.mjs';
import { checkGamepad } from './check-cs-pad.mjs';
import { checkPlayerPose, checkBladeReplay, checkReactions } from './check-cs-player.mjs';
import { checkAim, checkSights, checkCameraSettings, checkReticle } from './check-cs-aim.mjs';
import { checkSmoke } from './check-cs-smoke.mjs';
import { checkHandling, checkPatrolBeam, checkPatrolReplay } from './check-cs-handling.mjs';
import { checkPerception, checkPatrolEscape } from './check-cs-perception.mjs';
import { checkBackup, checkFieldSupplies, checkSidearmShop, checkSupplyModels } from './check-cs-backup.mjs';
import { checkWeather, checkWeatherReplay, checkFootprints } from './check-cs-weather.mjs';
import { checkBlastPixels, checkDrumMarks, checkDrumPixels, checkImpactPixels, checkMarks, checkTracerPixels } from './check-cs-marks.mjs';
import { checkRange } from './check-cs-range.mjs';
import { checkThrowDrill } from './check-cs-drill.mjs';

// Run after building the self-hosted Three.js bundle.
const pw = process.env.PLAYWRIGHT_MODULE
  ? createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE)
  : await import('playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(process.env.CS_QA_OUTPUT || join(root, '.cs-qa'));
await mkdir(output, { recursive: true });
let assetServer, browser;
const errors = [], report = {};
try {
  const release=await readFile(join(root,'dist/games/cs.html'),'utf8');
  assert.match(release,/id="cs-runtime" src="\.\/assets\/cs\/runtime-[A-Z0-9]+\.js"/);
  assetServer = await startAssetServer({'/games/cs.html':release});
  browser = await pw.chromium.launch({ headless: true, ...(process.env.CS_CHROME ? { executablePath: process.env.CS_CHROME } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  report.browser = browser.version();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.route(/^https:\/\//, route => {
    errors.push(`Unexpected external request: ${route.request().url()}`);
    return route.abort();
  });
  page.on('pageerror', e => errors.push(e.stack));
  await page.addInitScript(() => localStorage.setItem('midnight-port.qual', 'low'));
  await page.goto(`${assetServer.origin}/games/cs.html`);
  await page.waitForFunction(() => !!window.MIDNIGHT_PORT, null, { timeout: 75000 });
  assert.equal(await page.evaluate(() => MIDNIGHT_PORT.error?.message), undefined);
  report.streaming = await checkStreaming(page);
  report.weather = await checkWeather(page);
  report.weatherReplay = await checkWeatherReplay(page);
  report.prints = await checkFootprints(page);
  report.marks = await checkMarks(page);
  report.drumPixels = await checkDrumPixels(page);
  report.impactPixels = await checkImpactPixels(page);
  report.tracerPixels = await checkTracerPixels(page);
  report.blastPixels = await checkBlastPixels(page);
  report.detail = await checkActorDetail(page);
  report.actorOcclusion = await checkActorOcclusion(page);
  report.shadows = await checkActorShadows(page);
  report.flashShadows = await checkFlashShadows(page);
  report.replay = await checkRoundReplay(page);
  report.shotReview = await checkShotReview(page);
  report.closeShot = await checkCloseShot(page);
  report.muzzleReplay = await checkMuzzleReplay(page);
  report.fieldCases = await checkFieldCases(page);
  report.playerActions = await checkPlayerActions(page);
  report.blastReplay = await checkBlastReplay(page);
  report.fuseReplay = await checkFuseReplay(page);
  report.drumMarks = await checkDrumMarks(page);
  report.signalReplay = await checkSignalReplay(page);
  report.allyReplay = await checkAllyReplay(page);
  report.missionReplay = await checkMissionReplay(page);
  report.highlights = await checkReplayHighlights(page);
  report.firstContact = await checkFirstContactReplay(page);
  report.fullscreen = await checkFullscreen(page);
  report.keys = await checkKeys(page);
  report.freeLook = await checkFreeLook(page);
  report.playerPose = await checkPlayerPose(page);
  report.reactions = await checkReactions(page);
  report.blade = await checkBladeReplay(page);
  report.smoke = await checkSmoke(page);
  report.handling = await checkHandling(page);
  report.patrolBeam = await checkPatrolBeam(page);
  report.patrolReplay = await checkPatrolReplay(page);
  report.perception = await checkPerception(page);
  report.patrolEscape = await checkPatrolEscape(page);
  report.sights = await checkSights(page);
  report.rescue = await checkRescue(page);
  report.gait = await checkGait(page);
  report.rampSteps = await checkRampSteps(page);
  report.airborne = await checkFlight(page);
  report.falls = await checkFalls(page);
  report.fallingView = await checkFallingView(page);
  report.landingAudio = await checkLandingAudio(page);
  report.contacts = await checkGroundContacts(page);
  report.cover = await checkCoverPose(page);
  report.lowRoof = await checkLowRoof(page);
  report.search = await checkSearch(page);
  report.classicRecords = await checkClassicRecords(page);
  report.sharedRecords = await checkSharedRecords(browser,assetServer.origin);
  report.combat = await checkCombat(page);
  report.triggers = await checkTriggerTiming(page);
  report.coverShots = await checkCoverShots(page);
  report.shotArrival = await checkShotArrival(page);
  report.hitTiming = await checkHitTiming(page);
  report.attribution = await checkAttribution(page);
  report.blasts = await checkBlasts(page);
  report.crossfire = await checkCrossfire(page);
  report.reloadCue = await checkReloadCue(page);
  report.scopeGlint = await checkScopeGlint(page);
  report.recoveryTimer = await checkRecoveryTimer(page);
  report.throws = await checkThrows(page);
  report.patrolThrows = await checkPatrolThrows(page);
  report.flightReplay = await checkFlightReplay(page);
  report.water = await checkWaterReplay(page);
  report.motion = await checkMotion(page);
  report.jumps = await checkJumpWindows(page);
  report.strideView = await checkStrideView(page);
  report.turnSway = await checkTurnSway(page);
  report.contact = await checkContact(page);
  report.shopLoading = await checkShopLoading(page);
  report.idle = await checkIdleRendering(page);
  report.inspection = await checkShopInspection(page);
  report.backup = await checkBackup(page);
  report.sidearmShop = await checkSidearmShop(page);
  report.fieldSupplies = await checkFieldSupplies(page);
  report.supplyModels = await checkSupplyModels(page);
  report.signalHazards = await checkSignalHazards(page);
  report.signalCover = await checkSignalCover(page);
  report.signalLane = await checkSignalLane(page);
  report.playerRoutes = await checkPlayerRoutes(page);
  report.signal = await checkSignal(page);
  report.range = await checkRange(page);
  report.throwDrill = await checkThrowDrill(page);
  report.touch = await checkTouch(page);
  await page.locator('[data-mode="classic"]').click();
  await page.locator('[data-site="pier"]').click();
  for (const selector of ['.sides', '#diffs', '#start-qual', '#lang-start']) {
    assert.equal(await page.locator(selector + ' [aria-pressed="true"]').count(), 1, selector);
  }
  await page.locator('.start-keys summary').press('Enter');
  await page.locator('#start-keys').waitFor({ state: 'visible' });
  assert.equal(await page.evaluate(() => MIDNIGHT_PORT.state), 'menu');
  await page.locator('.start-keys summary').press('Enter');
  await page.locator('#btn-deploy').click();
  await page.waitForFunction(() => MIDNIGHT_PORT.state === 'playing');
  await page.keyboard.down('Tab');
  await page.locator('#help').waitFor({ state: 'visible' });
  const frozen = await page.evaluate(() => [MIDNIGHT_PORT.time, MIDNIGHT_PORT.elapsed, MIDNIGHT_PORT.player.yaw]);
  await page.setViewportSize({ width: 360, height: 568 });
  await page.keyboard.press('ArrowDown');
  assert.ok(await page.locator('.help-panel').evaluate(p => p.scrollTop > 0));
  await page.mouse.wheel(0, 1600);
  await page.waitForFunction(() => {
    const p = document.querySelector('.help-panel');
    return p.scrollTop + p.clientHeight >= p.scrollHeight - 1;
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.keyboard.press('b');
  await page.evaluate(() => document.dispatchEvent(new MouseEvent('mousemove', { movementX: 25 })));
  assert.deepEqual(await page.evaluate(() => {
    const g = MIDNIGHT_PORT;
    return [g.time, g.elapsed, g.player.yaw, g.input.mdx, g.state];
  }), [...frozen, 0, 'playing']);
  await page.keyboard.up('Tab');
  await page.waitForFunction(t => MIDNIGHT_PORT.elapsed > t, frozen[1]);
  await page.locator('#help').waitFor({ state: 'hidden' });
  await page.keyboard.press('b');
  await page.waitForFunction(() => MIDNIGHT_PORT.state === 'shop');
  await page.screenshot({ path: join(output, 'shop.png') });
  await page.locator('#shop-close').click();
  await page.waitForFunction(() => ['playing', 'resuming'].includes(MIDNIGHT_PORT.state));
  await page.evaluate(() => { MIDNIGHT_PORT.pause(); MIDNIGHT_PORT.dirty = false; });

  report.spawn = await page.evaluate(() => {
    const g = MIDNIGHT_PORT, r = g.renderer;
    g.camera.position.set(-52.5, 1.64, 35); g.camera.lookAt(-35, 1.64, 6);
    r.clear(); r.render(g.scene, g.camera);
    const { calls, triangles } = r.info.render;
    return { calls, triangles };
  });
  assert.ok(report.spawn.calls < 440 && report.spawn.triangles > 20000, JSON.stringify(report.spawn));

  report.map = await page.evaluate(() => {
    const g = MIDNIGHT_PORT, W = g.world, seen = new Set([0]), todo = [0];
    while (todo.length) for (const l of g.map.nav.nodes[todo.pop()].links) if (!seen.has(l.to)) { seen.add(l.to); todo.push(l.to); }
    const b = g.player.body;
    b.pos.set(-39.8, 0, 16.27); b.vel.set(0, 0, 0); b.onGround = true;
    const walk = (x, z) => {
      for (let i = 0; i < 2000 && Math.hypot(x - b.pos.x, z - b.pos.z) > 0.08; i++) {
        const dx = x - b.pos.x, dz = z - b.pos.z, d = Math.hypot(dx, dz);
        b.vel.x = dx / d * 3; b.vel.z = dz / d * 3; W.moveBody(b, 0.01);
      }
      return { x: b.pos.x, y: b.pos.y, z: b.pos.z };
    };
    const up = walk(-12.5, 16.27), down = walk(-39.8, 16.27);
    return {
      count: g.map.nav.nodes.length, connected: seen.size,
      blocked: g.map.nav.nodes.filter(n => !W.bodyFree(n.x, n.y, n.z, 0.42, 1.74)).map(n => n.id), up, down,
      sandbagBlocks: !W.lineClear(-27.8, 2.95, 16.3, -27.8, 2.95, 18),
      railBlocks: !W.lineClear(-30.5, 3.12, 17.1, -30.5, 3.12, 18),
      railGapClear: W.lineClear(-30.5, 3.35, 17.1, -30.5, 3.35, 18),
      canopyBlocks: !W.bodyFree(-6.5, 2.6, 2.1, 0.2, 0.4),
      cabBlocks: !W.bodyFree(25.6, 2.61, 29.5, 0.2, 0.7),
    };
  });
  assert.equal(report.map.connected, report.map.count);
  assert.deepEqual(report.map.blocked, []);
  assert.ok(Math.abs(report.map.up.y - 7.8) < 0.01 && Math.abs(report.map.down.y) < 0.01);
  for (const key of ['sandbagBlocks', 'railBlocks', 'railGapClear', 'canopyBlocks', 'cabBlocks']) assert.equal(report.map[key], true, key);

  report.campaign = await page.evaluate(() => {
    const g = MIDNIGHT_PORT, result = [];
    for (const faction of ['ct', 't']) {
      g.state = 'paused'; g.toMenu(); g.setFaction(faction);
      for (let n = 1; n <= 6; n++) {
        g.beginLevel(n, 'new'); g.state = 'paused';
        result.push({ faction, level: n, foes: g.enemies.list.length, blocked: g.enemies.list.filter(e => !g.world.bodyFree(e.body.pos.x, e.body.pos.y, e.body.pos.z, e.body.radius, e.body.height)).map(e => e.name) });
      }
      g.weapons.inv.sniper = { owned: true, mag: 5, reserve: 10 };
      for (const id of ['knife', 'pistol', 'ar', 'sniper', 'frag', 'smoke']) {
        const w = g.weapons; w.current = id; w.resetTransient(); g.player.update(1 / 60);
        for (let i = 0; i < 30; i++) w.update(1 / 60);
        g.render();
      }
    }
    return result;
  });
  for (const run of report.campaign) assert.deepEqual(run.blocked, [], `${run.faction}/${run.level}`);

  report.manifest = await page.evaluate(() => {
    const g = MIDNIGHT_PORT, m = g.manifest, p = g.player.body.pos;
    const nodes = [];
    for (let n = 1; n <= 10; n++) {
      m.reset(n);
      const { id, x, y, z } = m.target;
      if (m.group.visible && g.world.bodyFree(x, y, z, 0.36, 1.8)) nodes.push(id);
    }
    g.beginLevel(3, 'new'); g.beginPlay();
    const cash = g.player.cash;
    p.copy(m.target); p.y = 0; m.update();
    const wrongFloor = m.found;
    p.copy(m.target); m.update(); m.update();
    const secured = m.found && !m.group.visible && g.player.cash === cash;
    g.endWin = false; g.finish();
    const loss = g.player.cash - cash;
    g.beginLevel(3, 'retry'); g.beginPlay();
    const retry = m.group.visible && !m.found && m.target.id === nodes[2] && g.elapsed === 0;
    g.endWin = true; g.finish();
    const base = g.player.cash - cash;
    g.beginLevel(3, 'new'); g.beginPlay();
    p.copy(m.target); g.step(0.01, 0.1);
    g.endWin = true; g.endT = 0.005; g.step(0.01, 0.1);
    const once = g.player.cash;
    g.finish();
    const result = { nodes, wrongFloor, secured, loss, retry, base, extra: g.player.cash - cash - base,
      paidOnce: once === g.player.cash, elapsed: g.elapsed, win: g.state === 'won' };
    g.toMenu(); g.state = 'paused'; g.ui.hide('start');
    return result;
  });
  const { nodes, ...mission } = report.manifest;
  assert.equal(new Set(nodes).size, 10);
  assert.deepEqual(mission, {
    wrongFloor: false, secured: true, loss: 0, retry: true,
    base: 1000, extra: 250, paidOnce: true, elapsed: 0.1, win: true,
  });

  report.actions = await page.evaluate(() => {
    const g = MIDNIGHT_PORT; g.beginLevel(1, 'new'); g.state = 'paused'; g.player.update(0.016);
    const w = g.weapons; w.inv.ar.mag = 29; w.reload();
    for (let i = 0; i < 240; i++) w.update(1 / 60);
    const reloaded = w.inv.ar.mag === 30 && !w.reloading;
    g.input.fire = true;
    for (let i = 0; i < 30; i++) w.update(1 / 60);
    g.input.fire = false;
    const fired = g.stats.shots > 0 && w.inv.ar.mag < 30;
    w.inv.sniper = { owned: true, mag: 5, reserve: 10 }; w.current = 'sniper'; w.resetTransient(); g.input.ads = true;
    for (let i = 0; i < 60; i++) w.update(1 / 60);
    const scoped = w.isScoped; g.input.release();
    for (let i = 0; i < 60; i++) w.update(1 / 60);
    return { reloaded, fired, scoped, unscoped: !w.isScoped };
  });
  for (const [action, passed] of Object.entries(report.actions)) assert.equal(passed, true, action);

  report.preview = await page.evaluate(async () => {
    const T = await import('three'), S = MIDNIGHT_PORT.ui.showcase;
    let maxExtent = 0;
    for (const crop of [1, 16 / 9, 3]) for (const id of ['m4', 'ak', 'sniper', 'pistol', 'vest', 'frag', 'smoke']) {
      S.show(id, crop);
      for (let i = 0; i < 24; i++) {
        S.render(i * Math.PI / 12); S.camera.updateMatrixWorld();
        S.models[id].traverse(o => {
          if (!o.isMesh) return;
          const p = o.geometry.attributes.position, v = new T.Vector3();
          for (let j = 0; j < p.count; j++) {
            v.fromBufferAttribute(p, j).applyMatrix4(o.matrixWorld).project(S.camera);
            maxExtent = Math.max(maxExtent, Math.abs(v.x) * Math.max(1, S.aspect / crop), Math.abs(v.y) * Math.max(1, crop / S.aspect));
          }
        });
      }
    }
    S.show('m4'); S.time = 2.3; S.render(-1.1);
    S.snapshot('pistol', document.createElement('canvas'));
    return { maxExtent, current: S.current, time: S.time, angle: S.pivot.rotation.y };
  });
  assert.ok(report.preview.maxExtent < 0.95);
  assert.equal(report.preview.current, 'm4'); assert.equal(report.preview.time, 2.3); assert.equal(report.preview.angle, -1.1);

  report.layouts = [];
  for (const [width, height] of [[1280, 720], [1024, 768], [667, 375], [390, 844], [320, 568]]) {
    await page.setViewportSize({ width, height });
    const check = await page.evaluate(() => {
      const g = MIDNIGHT_PORT, u = g.ui, issues = [], $ = s => document.querySelector(s);
      g.resize(); g.beginLevel(1, 'new'); g.player.update(0); g.dirty = false;
      const viewport = [innerWidth, innerHeight];
      for (const lang of ['en', 'zh']) {
        u.setLang(lang, false);
        for (const name of ['start', 'shop', 'pause', 'end']) {
          if (name === 'shop') u.refreshShop();
          if (name === 'end') {
            g.stats.shots=g.stats.hits=0;
            u.showEnd(true);
            if($('#st-acc').textContent!=='—') issues.push([lang,name,'no shots']);
            g.stats.shots=7;g.stats.hits=2;
            u.showEnd(true);
            const accuracy=$('#st-acc');
            if(accuracy.textContent!=='29%' || !accuracy.parentElement.title.includes('7'))
              issues.push([lang,name,'accuracy']);
          } else u.show(name);
          const panel = $(name === 'start' ? '.start-content' : '.' + name + '-panel');
          if (panel.scrollWidth > panel.clientWidth + 1) issues.push([lang, name, 'horizontal scroll']);
          if (name === 'end') {
            const body=$('.end-body'), next=$('#btn-next'), bounds=next.getBoundingClientRect();
            body.scrollTop=body.scrollHeight;
            if(body.scrollWidth>body.clientWidth+1 || bounds.height<44 ||
                bounds.top!==next.getBoundingClientRect().top || bounds.bottom>innerHeight ||
                document.elementFromPoint(bounds.x+bounds.width/2,bounds.y+bounds.height/2)!==next)
              issues.push([lang,name,'main action hidden']);
            body.scrollTop=0;
          }
          if (name === 'shop') {
            const body=$('.shop-body'), close=$('#shop-close');
            const view=body.getBoundingClientRect(), before=close.getBoundingClientRect();
            body.scrollTop=0;
            for (const btn of Object.values(u.shopItems)) {
              const b=btn.getBoundingClientRect();
              if (b.height<44 || b.top<view.top-1 || b.bottom>view.bottom+1)
                issues.push([lang,name,btn.dataset.item,'offscreen or too small']);
            }
            body.scrollTop=body.scrollHeight;
            if (body.scrollWidth>body.clientWidth+1 || before.height<44 ||
                close.getBoundingClientRect().top!==before.top || before.bottom>innerHeight)
              issues.push([lang,name,'scroll or return button']);
            body.scrollTop=0;
          }
          if (name === 'pause') {
            const options=$('#pause-options'), resume=$('#btn-resume');
            if(options.scrollWidth>options.clientWidth+1) issues.push([lang,name,'settings overflow']);
            options.scrollTop=options.scrollHeight;
            const rect=resume.getBoundingClientRect();
            if(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)!==resume) issues.push([lang,name,'resume hidden']);
          }
          if (name === 'start' && $('#btn-deploy').getBoundingClientRect().bottom > innerHeight) issues.push([lang, 'deploy']);
          u.hide(name);
        }
        g.state = 'playing'; u.show('hud'); u.update(0.05);
        const boxes = ['#objective', '#radar-wrap', '#zone', '#topright', '#vitals', '#loadout', '#hint']
          .map(s => [s, $(s).getBoundingClientRect()]).filter(([, b]) => b.width);
        for (const [key, b] of boxes) {
          if (b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight) issues.push([lang, key, 'clipped']);
          for (const [other, a] of boxes) {
            if (other < key && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) issues.push([lang, key, other]);
          }
        }
        g.state = 'paused';
      }
      const ctx = u.rctx, arc = ctx.arc;
      let half = 0;
      ctx.arc = function (x, y, r, start, end) {
        if (start < 0) half = (end - start) / 2;
        return arc.apply(this, arguments);
      };
      try { u.drawRadar(); } finally { delete ctx.arc; }
      const projected = Math.atan(Math.tan(g.camera.fov * Math.PI / 360) * innerWidth / innerHeight);
      g.dirty = false;
      return { viewport, issues, radarError: Math.abs(half - projected) };
    });
    report.layouts.push(check);
    assert.deepEqual(check.issues, [], `${width}×${height}`);
    assert.ok(check.radarError < 1e-8);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const quality of ['high', 'med', 'low']) {
    await page.evaluate(q => {
      const g = MIDNIGHT_PORT; g.setQuality(q); g.state = 'paused';
      document.querySelectorAll('.overlay,#hud,#banner').forEach(e => e.classList.add('hidden'));
      g.vmScene.visible = false; g.camera.position.set(13, 5, 35); g.camera.lookAt(24, 2.4, 29.5); g.render();
    }, quality);
    const sync = await page.evaluate(() => {
      const g = MIDNIGHT_PORT;
      return { main: g.renderer.toneMapping, shop: g.ui.showcase.renderer.toneMapping,
        cap: Math.max(1, g.renderer.capabilities.getMaxAnisotropy()), aniso: g.map.M.ground.map.anisotropy,
        rain: g.map.rain.streaks.visible, baked: !!(g.map.M.ground.aoMap && g.map.M.ground.lightMap) };
    });
    assert.equal(sync.main, sync.shop);
    assert.equal(sync.aniso, Math.min(sync.cap, { high: 4, med: 2, low: 1 }[quality]));
    assert.equal(sync.rain, quality !== 'low');
    assert.equal(sync.baked, true);
    await page.screenshot({ path: join(output, `water-${quality}.png`) });
  }
  await page.setViewportSize({ width: 480, height: 900 });
  await page.waitForFunction(() => MIDNIGHT_PORT.vmCamera.aspect < 0.6);
  report.narrow = await page.evaluate(async () => {
    const T = await import('three'), g = MIDNIGHT_PORT;
    g.beginLevel(1, 'new'); g.state = 'paused'; g.player.update(0.016); g.weapons.update(0.016); g.vmScene.visible = true; g.ui.show('hud'); g.render();
    const local = g.weapons.models.ar.muzzle.getWorldPosition(new T.Vector3()).project(g.vmCamera), world = g.weapons.muzzleWorld(new T.Vector3()).project(g.camera);
    g.state = 'playing'; g.input.fallback = true; g.input.mdx = 30; g.input.fire = true; g.input.jumpBuf = 0.14;
    window.dispatchEvent(new Event('blur'));
    const state = g.state; g.ui.hide('pause'); g.render();
    return { projectionError: Math.hypot(local.x - world.x, local.y - world.y), state, cleared: g.input.mdx === 0 && !g.input.fire && g.input.jumpBuf === 0 };
  });
  assert.ok(report.narrow.projectionError < 1e-8); assert.equal(report.narrow.state, 'paused'); assert.equal(report.narrow.cleared, true);
  await page.screenshot({ path: join(output, 'narrow.png') });

  await page.evaluate(() => {
    const g = MIDNIGHT_PORT;
    g.setQuality('med'); g.render();
    g.ui.showcase.show('m4'); g.ui.showcase.render(0);
  });
  for (const key of ['main', 'shop']) {
    await page.evaluate(key => {
      const g = MIDNIGHT_PORT, r = key === 'main' ? g.renderer : g.ui.showcase.renderer;
      window.qaContext = r.getContext().getExtension('WEBGL_lose_context');
      qaContext.loseContext();
    }, key);
    await page.waitForFunction(key => key === 'main' ? MIDNIGHT_PORT.contextLost : !MIDNIGHT_PORT.ui.showcase.ok, key);
    assert.equal(await page.evaluate(key => {
      const g = MIDNIGHT_PORT;
      if (key === 'shop') return !g.ui.showcase.envTex;
      const stats = g.stats;
      g.retryLevel(); g.resume();
      return !g.envTex && !g.actorShadows.shadow.map && g.state === 'paused' && g.stats === stats &&
        g.ui.$('btn-retry').disabled && g.ui.$('btn-resume').disabled &&
        g.ui.$('pause-note').textContent.includes(g.translate('msg.graphicsLost'));
    }, key), true);
    await page.evaluate(() => qaContext.restoreContext());
    await page.waitForFunction(key => key === 'main' ? !MIDNIGHT_PORT.contextLost : MIDNIGHT_PORT.ui.showcase.ok, key);
    if (key === 'main') assert.deepEqual(await page.evaluate(() => {
      const g = MIDNIGHT_PORT;
      return [g.warmed.size, g.state, g.ui.$('btn-retry').disabled, g.ui.$('btn-resume').disabled,
        g.ui.$('pause-note').textContent.includes(g.translate('msg.graphicsReady'))];
    }), [1, 'paused', false, false, true]);
    assert.deepEqual(await page.evaluate(() => {
      const g = MIDNIGHT_PORT, shop = g.ui.showcase;
      g.render(); shop.render(0);
      return [g.renderer.getContext().getError(), shop.renderer.getContext().getError()];
    }), [0, 0], key);
  }
  assert.deepEqual(await page.evaluate(() => {
    const g = MIDNIGHT_PORT;
    g.setQuality('low'); g.render();
    return [g.renderer.getContext().getError(), g.ui.showcase.renderer.getContext().getError()];
  }), [0, 0], 'release restored shadows');
  report.progress = await checkProgress(page);
  report.audio = await checkAudio(page);
  report.spatial = await checkSpatialSound(page);
  report.steps = await checkStepCues(page);
  report.aim = await checkAim(page);
  report.camera = await checkCameraSettings(page);
  report.reticle = await checkReticle(page);
  report.quality = await checkQualityChange(page);
  report.gamepad = await checkGamepad(browser,assetServer.origin);
  report.recovery = await checkBoot(browser,assetServer.origin);
  assert.deepEqual(errors, []);
  report.errors = errors; report.passed = true;
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`CS WebGL checks passed. Evidence: ${output}`);
} finally {
  await browser?.close();
  await assetServer?.close();
}
