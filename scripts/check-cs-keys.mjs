import assert from 'node:assert/strict';

export async function checkKeys(page) {
  const original=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT;
    document.querySelector('.start-keys').open=true;
    return {mode:g.mode,fallback:g.input.fallback};
  });
  const dialog=page.locator('#key-editor');
  const open=async selector=>{
    await page.locator(selector+' [data-edit-keys]').click();
    await dialog.waitFor({state:'visible'});
  };
  const bind=async (code,key)=>{
    await dialog.locator('[data-bind="'+code+'"]').click();
    await page.keyboard.press(key);
  };
  await open('#start');
  await bind('KeyW','s');
  assert.equal(await dialog.locator('[data-bind=KeyS] kbd').innerText(),'W');
  await bind('KeyB','m');
  assert.equal(await dialog.locator('[data-bind=KeyB]').getAttribute('aria-pressed'),'true');
  await page.keyboard.press('Escape');
  assert.ok(await dialog.isVisible(),'Escape should cancel the current key without closing the editor');
  await page.locator('#key-cancel').click();
  assert.equal(await page.locator('#start-keys kbd').first().textContent(),'W A S D');
  await open('#start');
  await bind('KeyW','ArrowUp');
  await bind('KeyE','f');
  await bind('KeyQ','h');
  await bind('KeyB','x');
  await bind('KeyG','v');
  await page.locator('#key-apply').click();
  const labels=await page.locator('#start-keys kbd').allTextContents();
  assert.equal(labels[0],'↑ A S D');
  assert.deepEqual(labels.slice(9,14),['H','V','G','F','X']);
  assert.deepEqual(await page.locator('#inv .k').allTextContents(),['V','G']);
  const result=await page.evaluate(async()=>{
    const {KeyBindings}=await import('/games/assets/cs/keys.js');
    const saved=new KeyBindings();
    saved.load();
    const g=MIDNIGHT_PORT, i=g.input, ui=g.ui;
    const down=code=>document.dispatchEvent(new KeyboardEvent('keydown',{code,bubbles:true,cancelable:true}));
    const up=code=>document.dispatchEvent(new KeyboardEvent('keyup',{code,bubbles:true}));
    const tap=code=>{down(code);up(code);};
    g.setMode('signal'); i.fallback=true; g.start(); ui.update(.02);
    const order=ui.$('squad-order').textContent;
    down('KeyW'); const unbound=!i.down('KeyW'); up('KeyW');
    down('ArrowUp'); const active=i.down('KeyW') && !i.down('ArrowUp'); up('ArrowUp');
    const released=!i.down('KeyW');
    tap('KeyE'); const old=!g.signal.follow;
    tap('KeyF'); const command=g.signal.follow;
    tap('KeyB'); const noShop=g.state==='playing';
    tap('KeyX'); const shop=g.state==='shop' && ui.$('shop-close').textContent.includes('X');
    tap('KeyX'); const back=g.state==='playing';
    g.pause(); g.toMenu(); g.setMode('rescue'); g.start();
    const hold=i.crouchHold;
    i.crouchHold=true;
    down('ArrowUp');down('KeyD');down('KeyC');down('KeyF');
    i.fire=i.firePressed=i.ads=true;i.jumpBuf=g.weapons.fireBuf=.1;
    down('Tab'); ui.update(.01);
    up('KeyD');tap('KeyA');
    const quiet=!i.fire && !i.firePressed && !i.ads && !i.jumpBuf && !g.weapons.fireBuf && !i.down('KeyE');
    tap('KeyQ'); const ignored=!g.routeGuide.atCache;
    tap('KeyH'); const cache=g.routeGuide.atCache;
    up('Tab');
    const held=i.down('KeyW') && i.down('KeyC') && g.player.crouching && !i.down('KeyD') && !i.down('KeyA');
    up('ArrowUp');up('KeyC');up('KeyF');
    const lifted=!g.player.crouching && !i.keys.size;
    down('ShiftRight');down('KeyD');down('Tab');up('Tab');
    const sprint=i.down('ShiftRight') && i.down('KeyD');
    down('Tab');ui.update(.01);
    const relay=g.rescue.relay.userData.label;
    g.pause();
    const reset=!i.keys.size;
    up('Tab');up('KeyD');up('ShiftRight');
    g.resume();down('Tab');ui.update(.01);
    const reopened=i.down('Tab') && !ui.el.help.classList.contains('hidden');
    up('Tab');g.pause();
    i.crouchHold=hold;
    const arrows=ui.$('look-help').textContent.includes('←↓→');
    return {order,unbound,active,released,old,command,noShop,shop,back,ignored,cache,quiet,held,lifted,sprint,reset,reopened,relay,arrows,
      persisted:saved.action('KeyF')==='KeyE' && saved.action('KeyX')==='KeyB'};
  });
  assert.ok(result.order.startsWith('F'),JSON.stringify(result));
  assert.equal(result.relay,'F');
  for(const [key,value] of Object.entries(result)) assert.ok(value,key);
  await open('#pause');
  await page.locator('#key-reset').click();
  await page.locator('#key-apply').click();
  const restored=await page.evaluate(({mode,fallback})=>{
    const g=MIDNIGHT_PORT;
    const ok=g.state==='paused' && !g.input.keys.size && g.rescue.relay.userData.label==='E' &&
      g.ui.$('look-help').textContent.includes('←↑↓→');
    g.toMenu(); g.setMode(mode); g.input.fallback=fallback;
    document.querySelector('.start-keys').open=false;
    return ok;
  },original);
  assert.ok(restored);
  assert.deepEqual(await page.locator('#inv .k').allTextContents(),['G','V']);
  return result;
}
