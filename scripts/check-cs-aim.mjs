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
    g.ui.damage(12,p.yaw+.4);
    g.ui.whiteout(.75);
    g.ui.update(.01);
    const dir=g.ui.el.dirs.lastChild;
    const arc=Number(getComputedStyle(dir).opacity), white=Number(g.ui.el.flash.style.opacity);
    for(let i=0;i<28;i++)g.advancePlay(.025);
    g.pause();
    return {settings,stable,fovs,flash,arc,white};
  });
  assert.deepEqual(saved.settings,[100,'reduced',true,54]);
  assert.ok(saved.stable && saved.flash>0 && saved.flash<2);
  assert.ok(saved.arc>.6 && saved.white>0 && saved.white<.16);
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

export async function checkReticle(page) {
  await page.evaluate(()=>{
    const g=MIDNIGHT_PORT;
    g.setMode('classic');g.input.fallback=true;g.start();g.pause();
  });
  for(const [group,choice] of [['cross','#ffb23e'],['pattern','fixed'],['weight','bold']]) {
    const button=page.locator('#set-'+group+' [data-'+group+'="'+choice+'"]').first();
    await button.click();
    assert.equal(await button.getAttribute('aria-pressed'),'true');
  }
  await page.reload();
  await page.waitForFunction(()=>!!window.MIDNIGHT_PORT,null,{timeout:75000});
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,i=g.input,u=g.ui,w=g.weapons,c=u.reticle;
    const live=c.live, r=g.replay;
    const sample=(el,part)=>el.querySelector('.'+part);
    const box=(el,part)=>sample(el,part).getBoundingClientRect();
    const color=el=>getComputedStyle(sample(el,'d')).backgroundColor;
    const gap=el=>+(box(el,'r').left-innerWidth/2).toFixed(2);
    const arms=el=>sample(el,'r').getClientRects().length;
    const centered=el=>{
      const d=box(el,'d');
      return Math.abs(d.left+d.width/2-innerWidth/2)<.05 && Math.abs(d.top+d.height/2-innerHeight/2)<.05;
    };
    const choose=(key,val)=>u.$('set-'+key).querySelector('button[data-'+key+'="'+val+'"]').click();
    const tick=n=>{for(let j=0;j<n;j++)g.advancePlay(.025);u.update(.025);};
    const checks={};
    checks.saved=c.cross==='#ffb23e' && c.pattern==='fixed' && c.weight==='bold';
    i.fallback=true;g.start();tick(12);
    checks.center=centered(live) && box(live,'d').width===4 && color(live)==='rgb(255, 178, 62)';
    const initial=gap(live);
    i.keys.add('KeyW');tick(12);
    const moving=c.gap;
    checks.fixed=initial===5 && gap(live)===initial && moving>initial;
    g.pause();
    const field=document.querySelector('#set-pattern .reticle-field');
    checks.preview=getComputedStyle(field).backgroundImage.includes(g.map.key+'.webp') &&
      [...document.querySelectorAll('#set-pattern .reticle')].every(el=>color(el)===color(live)) &&
      !arms(document.querySelector('#set-pattern .reticle[data-pattern=dot]'));
    choose('pattern','dot');g.resume();tick(1);
    checks.dot=centered(live) && !arms(live) && box(live,'d').width===4;
    g.pause();
    const stable=JSON.stringify([w.spreadNow,w.bloom,w.inv.ar.mag,g.stats.shots]);
    choose('weight','fine'); choose('pattern','dynamic');
    checks.visualOnly=stable===JSON.stringify([w.spreadNow,w.bloom,w.inv.ar.mag,g.stats.shots]);
    g.resume();tick(20);
    const idle=gap(live);
    i.firePressed=true;tick(1);
    const burst=gap(live);
    tick(12);
    checks.recover=idle>3 && idle<moving && burst>idle && gap(live)<burst;
    i.ads=true;tick(18);
    checks.aim=centered(live) && !arms(live) && box(live,'d').width===2 && color(live)==='rgb(255, 178, 62)';
    i.ads=false;tick(16);
    const hip=gap(live);
    g.pause();choose('weight','bold');
    const lens=u.el.scope, ctx=lens.getContext('2d');
    const pixel=Array.from(ctx.getImageData(Math.floor(lens.width/2),Math.floor(lens.height/2),1,1).data);
    checks.scope=pixel[0]>248 && Math.abs(pixel[1]-178)<5 && Math.abs(pixel[2]-62)<5;
    g.resume();g.finish();r.open();
    r.seek(r.tape.duration);r.update(1000,'low');
    checks.replay=centered(c.replay) && arms(c.replay) && color(c.replay)===color(live) &&
      Math.abs(gap(c.replay)-hip)<.2;
    const aimed=r.tape.frames.find(frame=>frame.aiming);
    r.seek(aimed.time-r.tape.startTime);r.update(1100,'low');
    checks.replayAim=centered(c.replay) && !arms(c.replay);
    r.seek(r.tape.duration);
    return {checks,initial,idle,burst,moving,pixel,hip};
  });
  // Pause at the same hip-fire frame while rotating. The 3 px clearance
  // and preference dot stay fixed while only the projected spread scales.
  const view=page.viewportSize(),rotated={width:844,height:390};
  try {
    await page.setViewportSize(rotated);
    await page.waitForFunction(()=>{
      const g=MIDNIGHT_PORT;
      return !g.dirty && g.replay.world.camera.aspect===innerWidth/innerHeight;
    });
    const [gap,dot]=await page.evaluate(()=>{
      const c=MIDNIGHT_PORT.ui.reticle.replay;
      return [c.querySelector('.r').getBoundingClientRect().left-innerWidth/2,
        c.querySelector('.d').getBoundingClientRect().width];
    });
    result.checks.rotated=dot===4 && Math.abs(gap-(3+(result.hip-3)*rotated.height/view.height))<.15;
  } finally {
    await page.setViewportSize(view);
    await page.evaluate(()=>{const g=MIDNIGHT_PORT;g.replay.close();g.toMenu();});
  }
  for(const [name,value] of Object.entries(result.checks)) assert.ok(value,name+' '+JSON.stringify(result));
  return result;
}
