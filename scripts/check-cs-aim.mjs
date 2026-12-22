import assert from 'node:assert/strict';

// Starts on the pause screen. Exercise real settings controls and compare
// the angle turned at a fixed pointer displacement through the ADS animation.
export async function checkAim(page) {
  await page.locator('#set-zoom').press('Home');
  await page.locator('#set-invert [data-invert="1"]').click();
  await page.locator('#set-ads [data-ads="1"]').click();
  assert.equal(await page.locator('#set-zoom-val').innerText(),'0.25×');
  await page.reload();
  await page.waitForFunction(()=>!!window.MIDNIGHT_PORT,null,{timeout:75000});
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT, i=g.input, p=g.player;
    const options=[i.aimScale,i.invertY,i.adsToggle];
    g.setMode('classic'); g.beginLevel(1,'new');
    i.fallback=true; g.beginPlay();
    const measure=(ads,scale,invert)=>{
      g.weapons.ads=ads; i.invertY=invert; i.aimScale=scale;
      p.yaw=p.pitch=0;
      document.dispatchEvent(new MouseEvent('mousemove',{movementX:42,movementY:42}));
      p.update(.01);
      return [p.yaw,p.pitch];
    };
    const turns=[];
    for(const ads of [0,.5,1]) {
      const normal=measure(ads,1,false), modified=measure(ads,options[0],options[1]);
      turns.push(modified.map((a,k)=>a/normal[k]));
    }
    g.pause(); g.toMenu();
    return {options,turns};
  });
  assert.deepEqual(result.options,[.25,true,true]);
  for(const [j,expected] of [1,.625,.25].entries()){
    const [x,y]=result.turns[j];
    assert.ok(Math.abs(x-expected)<1e-6 && Math.abs(y+expected)<1e-6);
  }
  return result;
}

// Exercise the controls on the pause page, then load the saved settings in
// a new game. World FOV must not change the weapon lens or scope magnification.
export async function checkCameraSettings(page) {
  const slider=page.locator('#set-fov'), reset=page.locator('#set-fov-val');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.evaluate(()=>{
    const g=MIDNIGHT_PORT;
    g.setMode('classic'); g.input.fallback=true; g.start(); g.pause();
  });
  const view=()=>page.evaluate(()=>{
    const g=MIDNIGHT_PORT;
    return [g.camera.fov,g.vmCamera.fov,g.viewSettings.fov,g.state,g.time];
  });
  const before=await view();
  await slider.press('Home');
  assert.deepEqual(await view(),[66,before[1],66,'paused',before[4]]);
  await slider.press('End');
  assert.deepEqual(await view(),[100,before[1],100,'paused',before[4]]);
  assert.equal(await slider.getAttribute('aria-valuetext'),'100°');
  await page.locator('[data-motion="reduced"]').click();
  await page.waitForFunction(()=>MIDNIGHT_PORT.still);
  await page.reload();
  await page.waitForFunction(()=>!!window.MIDNIGHT_PORT,null,{timeout:75000});
  const saved=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,p=g.player,w=g.weapons;
    const settings=[g.viewSettings.fov,g.reduceMotion.mode,g.reduceMotion.matches,g.camera.fov];
    g.input.fallback=true; g.start();
    p.shake=.9; p.tilt=.12; p.bobAmp=1; p.landDip=.28;
    p.applyCamera();
    const stable=p.body.pos.y+p.eyeH===g.camera.position.y && g.camera.rotation.z===0;
    w.sprintBlend=1;
    const fovs=[];
    for(const [id,ads] of [['ar',0],['ar',1],['pistol',1],['sniper',1]]) {
      w.current=id; w.ads=ads; w.updateFov(); fovs.push(g.camera.fov);
    }
    w.reset();g.input.firePressed=true;g.advancePlay(.01);
    const flash=w.vmFlash.intensity;
    for(let i=0;i<28;i++)g.advancePlay(.025);
    g.pause();
    return {settings,stable,fovs,flash};
  });
  assert.deepEqual(saved.settings,[100,'reduced',true,54]);
  assert.ok(saved.stable && saved.flash>0 && saved.flash<2);
  assert.ok([52,54].includes(saved.fovs[1]));
  assert.deepEqual(saved.fovs.slice(2),[60,25]);
  assert.equal(saved.fovs[0],100);
  await reset.click();
  assert.equal(await reset.innerText(),'84°');
  await page.locator('[data-motion="system"]').click();
  await page.waitForFunction(()=>!MIDNIGHT_PORT.still);
  await page.evaluate(()=>{
    const g=MIDNIGHT_PORT;
    g.resume(); g.finish(); g.replay.open(); g.replay.seek(.1); g.replay.play(true);
  });
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>MIDNIGHT_PORT.still && !MIDNIGHT_PORT.replay.playing);
  assert.deepEqual(await page.evaluate(()=>{
    const g=MIDNIGHT_PORT;
    const result=[g.state,g.viewSettings.fov,g.reduceMotion.mode,g.reduceMotion.matches];
    g.replay.close();g.toMenu();
    return result;
  }),['replay',84,'system',true]);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(()=>!MIDNIGHT_PORT.still);
  return saved;
}
