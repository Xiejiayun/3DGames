import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

async function checkPacks() {
  const packs={};
  for (const key of ['cast','pier','souk','summit']) {
    const path='games/assets/cs/'+key+'.glb';
    const raw=await readFile(new URL('../'+path,import.meta.url));
    const pack=await readFile(new URL('../dist/'+path+'.gz',import.meta.url));
    assert.ok(gunzipSync(pack).equals(raw),key+' changed after decompression');
    assert.ok(pack.length<raw.length/2,key+' failed to compress');
    packs[key]=[raw.length,pack.length];
  }
  return packs;
}

export async function checkStreaming(page) {
  const packs=await checkPacks();
  const initial = await page.evaluate(() => ({
    ready: MIDNIGHT_PORT.maps.filter(Boolean).map(m=>m.key),
    studio: performance.getEntriesByType('resource').some(r=>r.name.endsWith('.rgb11.gz')),
    scripts: performance.getEntriesByType('resource').map(r=>r.name.split('/').at(-1)).filter(n=>n.endsWith('.js')),
    files: performance.getEntriesByType('resource').map(r=>r.name.split('/').at(-1)).filter(n=>n.includes('.glb')).sort(),
  }));
  assert.deepEqual(initial.ready,['pier']);
  assert.equal(initial.scripts.filter(n=>n.startsWith('runtime-')).length,1);
  assert.ok(initial.scripts.length<=5,JSON.stringify(initial.scripts));
  assert.equal(initial.studio,false,'low quality skips reflection data');
  assert.deepEqual(initial.files,['cast.glb.gz','pier.glb.gz']);

  // Fail the menu selection once, then fail the automatic intermission load.
  // Both paths must support retry without losing the current visit or rewards.
  let attempts = 0, retries = 0;
  const souk = /\/cs\/souk\.glb(?:\.gz)?$/;
  await page.route(souk, route => {
    if (route.request().url().endsWith('.gz')) attempts++;
    else retries++;
    return attempts<=2 ? route.fulfill({status:503,body:'offline'}) : route.continue();
  });
  await page.locator('[data-site="souk"]').click();
  await page.waitForFunction(()=>MIDNIGHT_PORT.failedSite==='souk');
  assert.equal(await page.evaluate(()=>MIDNIGHT_PORT.map.key),'pier');
  assert.ok(await page.locator('#btn-deploy').isEnabled());

  // Finish the level directly to isolate asset transitions from random AI.
  const reward = await page.evaluate(()=>{
    const g=MIDNIGHT_PORT;
    // Keep the artificial finish out of both persistent score stores.
    g.beginLevel(1,'new'); g.beginPlay(); g.endWin=true;
    const book=g.rescue.book;
    g.rescue.book=new book.constructor(()=>null,null);
    try {g.finish();} finally {g.rescue.book=book;}
    return g.player.cash;
  });
  await page.waitForFunction(()=>!MIDNIGHT_PORT.loading.size);
  assert.equal(await page.evaluate(()=>MIDNIGHT_PORT.maps[1]),null);
  assert.ok(await page.locator('#btn-next').isEnabled());
  await page.locator('#btn-next').click();
  await page.waitForFunction(()=>MIDNIGHT_PORT.maps[1] && !document.querySelector('#btn-next').disabled);
  assert.equal(attempts,3);
  assert.equal(retries,2);
  await page.unroute(souk);
  assert.deepEqual(await page.evaluate(()=>{
    const g=MIDNIGHT_PORT;
    const result=[g.state,g.level,g.player.cash];
    g.toMenu();
    return result;
  }),['won',1,reward]);

  let resume;
  const waiting = new Promise(resolve=>{resume=resolve;});
  let requests = 0;
  const summit = /\/cs\/summit\.glb(?:\.gz)?$/;
  await page.route(summit,async route=>{ requests++; await waiting; return route.continue(); });
  try {
    await page.locator('[data-site="summit"]').click();
    await page.keyboard.press('Enter');
    assert.ok(await page.locator('#btn-deploy').isDisabled());
    assert.equal(await page.evaluate(()=>MIDNIGHT_PORT.state),'menu');
    await page.locator('[data-site="summit"]').click();
    await page.locator('[data-site="pier"]').click();
    assert.ok(await page.locator('#btn-deploy').isEnabled());
  } finally { resume(); }
  await page.waitForFunction(()=>MIDNIGHT_PORT.maps[2] && !MIDNIGHT_PORT.loading.size);
  assert.equal(requests,1);
  await page.unroute(summit);
  assert.equal(await page.evaluate(()=>MIDNIGHT_PORT.map.key),'pier');
  // A damaged pack and a browser without gzip both load the original.
  const fallbacks=[];
  await page.route(summit,route=>{
    const file=route.request().url().split('/').at(-1);
    fallbacks.push(file);
    return file.endsWith('.gz') ? route.fulfill({status:200,body:'truncated'}) : route.continue();
  });
  try {
    await page.evaluate(async()=>{
      const {loadSite}=await import('./assets/cs/scenes.js');
      const native=window.DecompressionStream;
      try {
        await loadSite('summit');
        window.DecompressionStream=undefined;
        await loadSite('summit');
      } finally { window.DecompressionStream=native; }
    });
  } finally { await page.unroute(summit); }
  assert.deepEqual(fallbacks,['summit.glb.gz','summit.glb','summit.glb']);
  const batches=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT, r=g.renderer, compile=r.compile, batches=[];
    const names=new Map([[g.scene,'world'],[g.vmScene,'gear'],[g.fitting.scene,'lobby']]);
    r.compile=function(scene,...args) {
      batches.push([g.map.key,names.get(scene)]);
      return compile.call(this,scene,...args);
    };
    try {
      // Several settings and a cancelled selection can share a single frame.
      g.setQuality('med'); g.activateMap(2); g.activateMap(0);
      g.render(); g.render();
      g.setQuality('high'); g.render();
      g.setQuality('low'); g.render();
      g.setQuality('med'); g.render();
    } finally {
      r.compile=compile;
      g.setQuality('low');
    }
    return batches;
  });
  assert.deepEqual(batches,[['pier','world'],['pier','gear'],['pier','lobby']]);
  // Capture idle jobs to switch modes and enter a round before they run.
  // A queued job must never hide the active field or reset the timer.
  await page.waitForFunction(()=>!MIDNIGHT_PORT.preparing && !MIDNIGHT_PORT.needsWarmUp);
  const lobby=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT, {mode}=g, {fallback}=g.input;
    const pending=[],idle=window.requestIdleCallback;
    const gear=[],{renderer}=g,compile=renderer.compile;
    const check=(ok,label)=>{if(!ok) throw Error('Lobby preparation · '+label);};
    const flush=()=>{
      for(let i=0;i<12 && pending.length;i++) pending.shift()();
      check(!pending.length && !g.preparing,'queue did not drain');
    };
    try {
      check(!g.signal.field && !g.range.field,'unselected field');
      check(g.fx.prints.mesh?.count===0 && !g.fx.prints.mesh.visible,'visible footprint');
      const geometry=g.kit.cache['w:sniper'];
      check(geometry && g.kit.worldMesh('sniper').geometry===geometry,'cached weapon');
      window.requestIdleCallback=fn=>pending.push(fn);
      renderer.compile=function(root,camera,target) {
        if(root.payload?.material===g.kit.mat.world) gear.push({
          lit:this.shadowMap.enabled,
          detached:!root.parent && camera===g.camera && target===g.scene,
          blink:root.payload.children.some(child=>child.material===g.grenades.blinkMat),
        });
        return compile.call(this,root,camera,target);
      };
      g.input.fallback=true;
      g.setMode('range');g.setMode('signal');
      check(pending.length===1,'duplicate job');
      pending.shift()({didTimeout:false,timeRemaining:()=>1});
      check(!g.signal.field && pending.length===1 && g.preparing,'short idle slot');
      pending.shift()({didTimeout:true,timeRemaining:()=>0});
      check(g.signal.field && !gear.length,'idle timeout');
      flush();
      const field=g.signal.field;
      check(!field.root.visible && !g.signal.active && !g.range.field,'cancelled selection');
      check(gear.length===1 && !gear[0].lit && gear[0].blink && gear[0].detached &&
        !g.grenades.list.length && !g.signal.allies.length,'detached equipment');
      g.setMode('range');g.setDrill('throw');flush();
      check(gear.length===1 && !g.range.field.root.visible,'shared throwable material');
      g.setQuality('med');g.render();flush();
      g.setQuality('high');g.render();flush();
      g.setQuality('low');g.render();flush();
      check(gear.length===2 && gear[1].lit && gear[1].detached && gear[1].blink,'shared lighting program');
      g.setDrill('shoot');
      pending.shift()({didTimeout:false,timeRemaining:()=>1});
      g.start();
      const live=g.range.field,round=g.range.round;
      flush();
      check(g.state==='playing' && live.root.visible && g.range.round===round && !round.started,'late job');
      g.pause();g.toMenu();flush();
      check(!live.root.visible && live===g.range.field,'field reuse');
      g.setMode('signal');g.start();flush();
      check(g.signal.field===field && field.root.visible && g.signal.allies.length===2,'signal reuse');
      return {materials:g.renderer.info.programs.length,weapon:geometry.attributes.position.count};
    } finally {
      if(g.state==='playing') g.pause();
      if(g.state==='paused') g.toMenu();
      g.setMode(mode);
      g.input.fallback=fallback;
      renderer.compile=compile;
      window.requestIdleCallback=idle;
      flush();
    }
  });
  // Delay program readiness independently of the download. Choosing the
  // same site a second time must not accept the original request's result.
  const previews=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT, r=g.renderer, compile=r.compileAsync, has=r.extensions.has;
    const frame=()=>new Promise(requestAnimationFrame);
    const check=(ok,message)=>{if(!ok) throw Error('Map preview · '+message);};
    const deploy=document.getElementById('btn-deploy'), jobs=[];
    const {fallback}=g.input, resume=document.getElementById('btn-continue');
    const [pier,souk,summit]=g.maps;
    try {
      g.setQuality('med'); g.render();
      r.extensions.has=function(key){return key==='KHR_parallel_shader_compile' || has.call(this,key);};
      r.compileAsync=scene=>new Promise(resolve=>jobs.push({resolve,scene}));
      // A cached next district can start warming while the result is open.
      // It must not replace the scene or take control of the Next button.
      g.beginLevel(1,'new'); g.beginPlay();
      for (let i=0;i<20;i++) g.advancePlay(.035);
      g.endWin=true;
      const book=g.rescue.book;
      g.rescue.book=new book.constructor(()=>null,null);
      try {g.finish();} finally {g.rescue.book=book;}
      const pending=g.preview, cash=g.player.cash;
      g.ui.showEnd(true,true);
      check(pending?.map===souk && g.preview===pending,'duplicate intermission job');
      g.replay.open();
      await frame();
      check(g.state==='replay' && !g.preview && !jobs.length,'compiled during replay');
      g.replay.close();
      check(g.preview?.map===souk && g.preview!==pending,'skipped after replay');
      await frame();
      check(g.state==='won' && g.map===pier && g.player.cash===cash &&
        !document.getElementById('btn-next').disabled && jobs.length===1,'blocked intermission');
      g.toMenu();
      check(!g.preview && !souk.scene.parent,'left intermission job');
      jobs.shift().resolve();

      const first=g.setSite('souk');
      await frame();
      check(jobs.length===1 && jobs[0].scene.children.includes(souk.scene),'unprepared market');
      check(!souk.scene.parent && pier.scene.parent===g.scene && g.map===pier,'changed active scene');
      const away=g.setSite('summit'), last=g.setSite('souk'), again=g.setSite('souk');
      await frame();
      jobs[0].resolve();
      await Promise.all([first,away]);
      check(jobs.length===2 && g.pendingSite==='souk' && g.readySite===souk && !deploy.disabled &&
        g.map===pier && g.startIndex===1,'accepted stale request');
      check(!summit.scene.parent && !souk.scene.parent && g.camera.parent===g.scene,'detached scene');
      // Accept one click before the first draw, with an opportunity to
      // cancel while the driver is still linking. Do not run a blind round.
      g.input.fallback=true;
      deploy.click();
      check(g.state==='menu' && deploy.disabled && g.queuedLaunch==='start','early input ignored');
      g.input.keyDown({code:'Escape',preventDefault(){}});
      g.input.keyUp({code:'Escape'});
      check(!deploy.disabled && !g.queuedLaunch,'early input not cancelled');
      deploy.click();
      jobs[1].resolve();
      await Promise.all([last,again]);
      check(g.state==='playing' && g.map===souk && !g.queuedLaunch && !g.pendingSite &&
        g.time===0 && g.elapsed===0,'late or duplicate start');
      g.render();
      check(!g.preview && r.getRenderTarget()===null,'unfinished preparation');
      g.pause(); g.toMenu();
      await g.setSite('pier');
      check(jobs.length===2 && g.map===pier,'recompiled warm site');

      const third=g.setSite('summit');
      await frame();
      const slot=g.progress.key;
      check(g.startIndex===2 && g.map===pier && jobs.length===3,'wrong campaign base');
      g.progress.memory.set(slot, JSON.stringify({
        level:2, medals:[2], completed:1, resupply:true, stage:null,
        checkpoint:{cash:4321, armor:57, weapons:g.weapons.snapshot()},
      }));
      g.ui.refreshStart();
      check(!resume.hidden && !resume.disabled && document.getElementById('continue-site')
        .textContent.startsWith(g.translate('site.pier')),'wrong save shown');
      resume.click();
      jobs[2].resolve();
      await third;
      check(g.state==='playing' && g.map===pier && g.level===2 && g.player.cash===4321 &&
        g.player.armor===57 && !g.preview,'continued the wrong run');
      g.progress.memory.delete(slot);
      g.pause(); g.toMenu();
      await g.setSite('pier');
      r.compileAsync=()=>Promise.reject(Error('optional preview unavailable'));
      await g.setSite('summit');
      check(g.map===summit && !deploy.disabled && !g.failedSite,'failed on optional step');
      g.setQuality('low');
      check(!g.preview,'retained after quality change');
      return jobs.length;
    } finally {
      g.input.fallback=fallback;
      r.compileAsync=compile;
      r.extensions.has=has;
      for(const job of jobs) job.resolve();
      g.setQuality('low');
      await g.setSite('pier');
    }
  });
  return {initial,attempts,retries,requests,batches,packs,fallbacks,lobby,previews};
}
