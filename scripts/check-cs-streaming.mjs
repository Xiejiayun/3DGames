import assert from 'node:assert/strict';

export async function checkStreaming(page) {
  const initial = await page.evaluate(() => ({
    ready: MIDNIGHT_PORT.maps.filter(Boolean).map(m=>m.key),
    files: performance.getEntriesByType('resource').map(r=>r.name.split('/').at(-1)).filter(n=>n.endsWith('.glb')).sort(),
  }));
  assert.deepEqual(initial.ready,['pier']);
  assert.deepEqual(initial.files,['cast.glb','pier.glb']);

  // Fail the menu selection once, then fail the automatic intermission load.
  // Both paths must support retry without losing the current visit or rewards.
  let attempts = 0;
  const souk = '**/cs/souk.glb';
  await page.route(souk, route => ++attempts<=2 ? route.fulfill({status:503,body:'offline'}) : route.continue());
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
  const summit = '**/cs/summit.glb';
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
  return {initial,attempts,requests,batches};
}
