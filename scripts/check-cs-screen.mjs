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

export async function checkFreeLook(page) {
  const results=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT, i=g.input, p=g.player, c=g.canvas, ui=g.ui;
    const original={fallback:i.fallback,adsToggle:i.adsToggle,invertY:i.invertY};
    const mouse=(type,opts)=>document.dispatchEvent(new MouseEvent(type,{cancelable:true,...opts}));
    const key=(type,code)=>document.dispatchEvent(new KeyboardEvent(type,{code,cancelable:true}));
    const error=()=>document.dispatchEvent(new Event('pointerlockerror'));
    const result={};
    try {
      i.fallback=false;
      c.requestPointerLock=()=>Promise.reject(new DOMException('Blocked','NotAllowedError'));
      g.start();
      await Promise.resolve();
      error(); // Chromium can also send the event after rejecting the promise.
      result.fallback=i.freeLook && g.state==='playing' && !g.pendingPlay &&
        document.querySelectorAll('.toast.look').length===1;
      mouse('mousemove',{movementX:48});
      const noScroll=!mouse('mousedown',{button:1,buttons:4});
      mouse('mousemove',{movementX:-48,buttons:4});
      result.recenter=noScroll && i.mdx===48 && !i.fire && !i.ads;
      mouse('mousemove',{movementX:4});
      result.released=i.mdx===52;
      i.release();
      const batch=(samples,buttons=0,delay=0,type='mouse')=>{
        const parts=samples.map(([movementX,movementY])=>({movementX,movementY,buttons}));
        const movementX=parts.reduce((s,m)=>s+m.movementX,0);
        const movementY=parts.reduce((s,m)=>s+m.movementY,0);
        const event=new PointerEvent('pointermove',{pointerType:type,movementX,movementY,buttons});
        Object.defineProperty(event,'getCoalescedEvents',{value:()=>parts});
        document.dispatchEvent(event);
        i.mouseMove({movementX,movementY,buttons,timeStamp:event.timeStamp+delay});
      };
      batch([[380,330],[400,315]]);
      result.flick=i.mdx===780 && i.mdy===645;
      batch([[920,2],[23,6],[-5,1]]);
      batch([[300,5],[410,6]],4);
      batch([[310,0],[310,0]],0,1);
      batch([[240,0],[400,0]],0,0,'pen');
      mouse('mousemove',{movementX:1000});
      result.warps=i.mdx===798 && i.mdy===652;
      i.release();
      const yaw=p.yaw;
      i.invertY=true;
      key('keydown','ArrowLeft'); key('keydown','ArrowDown');
      const pitch=p.pitch;
      p.update(.025);
      result.turn=p.yaw>yaw && p.pitch>pitch;
      key('keyup','ArrowLeft'); key('keyup','ArrowDown');
      const after=[p.yaw,p.pitch];
      p.update(.025);
      result.stop=after[0]===p.yaw && after[1]===p.pitch;
      i.adsToggle=false;
      mouse('mousedown',{button:0}); mouse('mousedown',{button:2});
      const held=i.fire && i.ads;
      mouse('mouseleave');
      result.leave=held && !i.fire && !i.ads;
      i.adsToggle=true;
      mouse('mousedown',{button:2});
      mouse('mousemove',{buttons:0});
      result.toggle=i.ads;
      key('keydown','Escape');
      const retry=ui.$('btn-capture');
      result.pause=g.state==='paused' && !i.ads && !ui.$('free-look').hidden && !retry.hidden;
      retry.click();
      await Promise.resolve();
      error();
      result.denied=g.state==='paused' && !g.pendingPlay && i.freeLook;
      ui.$('btn-resume').click();
      result.resume=g.state==='playing' && i.freeLook && !i.fire;
      g.pause();
      // Test event-based implementations without depending on the test
      // runner allowing real mouse capture in a background window.
      let captures=0;
      c.requestPointerLock=()=>{
        captures++;
        Object.defineProperty(document,'pointerLockElement',{value:c,configurable:true});
        document.dispatchEvent(new Event('pointerlockchange'));
      };
      retry.click();
      key('keydown','ArrowRight');
      result.retry=i.locked && !i.freeLook && !i.down('ArrowRight') &&
        g.state==='playing' && !document.querySelector('.toast.look');
      key('keyup','ArrowRight');
      // Chrome clears the element before the change event arrives.
      // Reopening the game in that gap must wait for a fresh lock.
      const changed=()=>document.dispatchEvent(new Event('pointerlockchange'));
      document.exitPointerLock=()=>{delete document.pointerLockElement;};
      i.fire=i.ads=true;i.keys.add('KeyW');
      g.openShop();g.closeShop();
      const waiting=g.state==='resuming' && g.pendingPlay && captures===1 && !i.fire && !i.ads && !i.keys.size;
      changed();
      result.fastShop=waiting && g.state==='playing' && i.locked && captures===2 && !g.pendingPlay;
      g.pause();g.resume();
      changed();
      result.fastResume=g.state==='playing' && i.locked && captures===3 && !g.pendingPlay;
      g.openShop();g.closeShop();
      window.dispatchEvent(new Event('blur'));
      changed();
      result.cancelReturn=g.state==='paused' && !i.locked && !g.pendingPlay && captures===3;
      window.dispatchEvent(new Event('focus'));
      g.resume();
      delete document.pointerLockElement;
      document.dispatchEvent(new Event('pointerlockchange'));
      result.unlock=g.state==='paused' && ui.$('free-look').hidden;
      c.requestPointerLock=undefined;
      g.resume();
      result.unavailable=g.state==='playing' && i.freeLook;
      g.pause();
      result.noRetry=retry.hidden && !ui.$('free-look').hidden;

      // A delayed grant must not leave the lobby active after spawning,
      // or reopen a round the player has already paused.
      g.toMenu();i.fallback=false;
      const mode=g.mode;
      let requests=0;
      c.requestPointerLock=()=>{requests++};
      g.start();
      const actor=g.enemies.list[0];
      g.setMode('range');g.start();
      result.singleStart=g.state==='resuming' && g.mode===mode && requests===1 &&
        g.pendingPlay && g.time===0 && g.enemies.list[0]===actor;
      key('keydown','Escape');
      Object.defineProperty(document,'pointerLockElement',{value:c,configurable:true});
      changed();
      const released=!document.pointerLockElement;
      changed();
      result.cancelStart=released && g.state==='paused' && !i.locked && !g.pendingPlay && g.time===0;
    } finally {
      delete document.exitPointerLock;
      delete c.requestPointerLock;
      delete document.pointerLockElement;
      g.pause(); g.toMenu();
      Object.assign(i,original);
    }
    return result;
  });
  for(const [key,value] of Object.entries(results)) assert.ok(value,'free look '+key);
  return results;
}
