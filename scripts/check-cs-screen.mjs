import assert from 'node:assert/strict';

export async function checkFullscreen(page) {
  const start=page.locator('#start .screen-button');
  const pause=page.locator('#pause .screen-button');
  if(!await page.evaluate(()=>document.fullscreenEnabled)) {
    assert.ok(await start.isHidden());
    return {supported:false};
  }
  const active=on=>page.waitForFunction(on=>!!document.fullscreenElement===on &&
    [...document.querySelectorAll('.screen-button')].every(b=>b.getAttribute('aria-pressed')===String(on)),on);
  const enter=await start.getAttribute('aria-label');
  await start.click();
  await active(true);
  assert.notEqual(await start.getAttribute('aria-label'),enter);
  assert.equal(await page.evaluate(()=>document.fullscreenElement===document.documentElement),true);
  await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT;
    g.beginLevel(1,'new'); g.state='playing';
    g.ui.hide('start'); g.ui.show('hud');
    g.input.fire=true; g.input.ads=true; g.input.keys.add('KeyW');
    await document.exitFullscreen();
  });
  await active(false);
  await pause.waitFor({state:'visible'});
  assert.deepEqual(await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,i=g.input;
    return [g.state,i.fire,i.ads,i.keys.size];
  }),['paused',false,false,0]);
  const time=await page.evaluate(()=>MIDNIGHT_PORT.time);
  await pause.click(); await active(true);
  await pause.click(); await active(false);
  assert.equal(await page.evaluate(()=>MIDNIGHT_PORT.time),time);
  assert.equal(await pause.getAttribute('aria-label'),enter);
  const blocked=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT, s=g.ui.screen, request=s.request;
    try {
      s.request=()=>Promise.reject(new TypeError('Fullscreen disabled'));
      await s.toggle();
      return !s.status.hidden && !s.pending && !s.active && g.state==='paused';
    } finally {
      s.request=request;
      clearTimeout(s.timer);
      s.status.hidden=true;
      g.toMenu();
    }
  });
  assert.ok(blocked);
  return {supported:true,blocked,paused:true};
}
