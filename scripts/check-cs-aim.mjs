import assert from 'node:assert/strict';

// Test the viewmodel with real meshes. A transparent lens may cover the
// centre, but a front post, slide or hand must not cover the aiming dot.
export async function checkSights(page) {
  const viewport=page.viewportSize();
  await page.setViewportSize({width:320,height:568});
  try {
    const result=await page.evaluate(async()=>{
      const T=await import('three'), g=MIDNIGHT_PORT, w=g.weapons, p=g.player;
      const mode=g.mode, faction=g.faction, cam=g.vmCamera, r=g.renderer;
      const at=new T.Vector3(), ray=new T.Raycaster(), centre=new T.Vector2();
      ray.near=cam.near; ray.far=cam.far;
      let frames=0,covered=0,error=0,sectors=0;
      const sample=ring=>{
        // The minimum adaptive resolution of a 320 px portrait viewport.
        const rt=new T.WebGLRenderTarget(160,284), old=r.getRenderTarget();
        const a=new Uint8Array(16*16*4), b=a.slice(), bins=new Set();
        rt.scissor.set(72,134,16,16); rt.scissorTest=true;
        r.setRenderTarget(rt);
        try {
          for(const pixels of [a,b]) {
            ring.visible=pixels===a;
            r.clear(); r.render(g.vmScene,cam);
            r.readRenderTargetPixels(rt,72,134,16,16,pixels);
          }
          for(let i=0;i<a.length;i+=4) {
            if(Math.max(...[0,1,2].map(k=>Math.abs(a[i+k]-b[i+k])))<=8) continue;
            const x=i/4%16-7.5, y=Math.floor(i/64)-7.5;
            if(Math.hypot(x,y)<.85) throw Error('Ring covered the centre');
            bins.add(Math.floor((Math.atan2(y,x)+Math.PI)*8/Math.PI)%16);
          }
          return bins.size;
        } finally {
          ring.visible=true; r.setRenderTarget(old); rt.dispose();
        }
      };
      g.setMode('rescue');
      for(const team of ['ct','t']) for(const id of ['ar','pistol']) {
        g.setFaction(team); g.beginLevel(1,'new'); g.state='paused';
        w.current=id; w.showModel(id); w.ads=1; g.input.ads=true;
        const mdl=w.models[id], parts=[];
        mdl.group.traverse(node=>{
          if(node.isMesh && !node.material.transparent) parts.push(node);
        });
        for(let i=0;i<40;i++) {
          p.bobAmp=i<5?0:.7; p.bob=i*.23;
          p.lookDX=i<10?0:76*Math.sin(i*.16);
          p.lookDY=i<10?0:64*Math.cos(i*.13);
          if(i%8===7) { w.kickZ=.045; w.kickR=.06; w.boltK=1; }
          w.update(1/60);
          mdl.group.updateMatrixWorld(true);
          ray.setFromCamera(centre,cam);
          if(ray.intersectObjects(parts,false).some(hit=>hit.object.visible)) covered++;
          if(mdl.ring) {
            if(!mdl.ring.visible) throw Error('Reticle lost while aiming');
            mdl.ring.getWorldPosition(at).project(cam);
            error=Math.max(error,Math.hypot(at.x,at.y));
            if(i===32) sectors=sample(mdl.ring);
          }
          frames++;
        }
        g.input.ads=false;
        for(let i=0;i<20;i++) w.update(1/60);
        if(mdl.ring?.visible) throw Error('Reticle stayed on in hip fire');
        g.toMenu();
      }
      g.setFaction(faction); g.setMode(mode);
      return {frames,covered,error,sectors};
    });
    assert.equal(result.covered,0);
    assert.ok(result.error<1e-6 && result.sectors>=14,JSON.stringify(result));
    return result;
  } finally { await page.setViewportSize(viewport); }
}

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
