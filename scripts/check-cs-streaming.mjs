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
    scripts: performance.getEntriesByType('resource').map(r=>r.name.split('/').at(-1)).filter(n=>n.endsWith('.js')),
    files: performance.getEntriesByType('resource').map(r=>r.name.split('/').at(-1)).filter(n=>n.includes('.glb')).sort(),
  }));
  assert.deepEqual(initial.ready,['pier']);
  assert.equal(initial.scripts.filter(n=>n.startsWith('runtime-')).length,1);
  assert.ok(initial.scripts.length<=5,JSON.stringify(initial.scripts));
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
    g.beginLevel(1,'new'); g.beginPlay(); g.endWin=true; g.finish();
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
    // The artificial finish above should not affect the gameplay record check.
    g.rescue.records={};
    localStorage.removeItem('midnight-port.extractions.v2');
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
      g.input.fallback=true;
      g.setMode('range');g.setMode('signal');
      check(pending.length===1,'duplicate job');
      pending.shift()({didTimeout:false,timeRemaining:()=>1});
      check(!g.signal.field && pending.length===1 && g.preparing,'short idle slot');
      pending.shift()({didTimeout:true,timeRemaining:()=>0});
      check(g.signal.field,'idle timeout');
      flush();
      const field=g.signal.field;
      check(!field.root.visible && !g.signal.active && !g.range.field,'cancelled selection');
      g.setMode('range');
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
      window.requestIdleCallback=idle;
      flush();
    }
  });
  return {initial,attempts,retries,requests,batches,packs,fallbacks,lobby};
}
