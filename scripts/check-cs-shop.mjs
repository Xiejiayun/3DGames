import assert from 'node:assert/strict';
import { BLAST } from '../games/assets/cs/blast-warnings.js';
import { SMOKE } from '../games/assets/cs/smoke.js';

// Hold the independent shop compiler at known points. No timing thresholds
// or particular driver support are needed for the ordering checks.
export async function checkShopLoading(page) {
  return page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,{input,ui,mode,faction,sound}=g,s=ui.showcase,r=s.renderer;
    const {init,ready}=sound,{fallback}=input,choice=ui.shopSel;
    const {compileAsync}=r,{has}=r.extensions,{snapshot}=s;
    const jobs=[],images=[],checks=[];
    const check=(ok,label)=>{if(!ok) throw Error('Shop loading · '+label);checks.push(label);};
    const submit=()=>{for(let i=0;i<8;i++) if(!s.prepareNext()) return;};
    const tick=()=>s.update(.04);
    try {
      input.fallback=true;sound.init=()=>{};sound.ready=false;
      r.extensions.has=key=>key==='KHR_parallel_shader_compile'||has.call(r.extensions,key);
      r.compileAsync=()=>new Promise(resolve=>jobs.push(resolve));
      s.snapshot=function(id,...args){images.push(id);return snapshot.call(this,id,...args);};
      g.setMode('range');s.resetThumbs();submit();
      check(!jobs.length && !images.length,'no shop in training');
      g.setMode('classic');g.setFaction('ct');submit();
      check(jobs.length===1 && !images.length,'submit before drawing');
      g.setFaction('t');submit();jobs[0]();await Promise.resolve();
      check(jobs.length===2 && !s.batch.ready,'ignore old rifle');
      g.start();ui.shopSel='ar';g.openShop();tick();
      const time=g.time;
      check(time===0 && g.camera.position.distanceTo(g.player.eye)<1e-8 &&
        Math.abs(g.camera.rotation.y-g.player.yaw)<1e-8,'spawn view before first tick');
      check(s.current==='ak' && !images.length && s.canvas.style.visibility==='hidden','pending preview');
      g.player.cash=150;g.weapons.inv.pistol.mag=0;
      ui.shopItems.pistol.click();
      check(g.player.cash===0 && g.weapons.isFull('pistol') && g.time===time && !images.length,'buy while pending');
      g.closeShop();jobs[1]();await Promise.resolve();
      check(g.state==='playing' && !images.length,'no draw after return');
      g.openShop();ui.selectShop('frag',true);
      for(let i=0;i<6;i++) {
        tick();
        if(images.length!==i+1 || s.current!=='frag' || !s.models.frag.visible || s.canvas.style.visibility)
          throw Error('Shop loading · lost selection during thumbnail '+i);
      }
      check(!s.needsThumbs && images.join(',')==='vest,ak,sniper,frag,smoke,pistol','one image per frame');
      const pixels=Array.from(document.querySelectorAll('.shop-item .thumb'),canvas=>{
        const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
        let count=0;
        for(let k=3;k<data.length;k+=4) if(data[k]>8) count++;
        return canvas.style.visibility ? 0 : count;
      });
      check(pixels.every(n=>n>50),'visible stock');
      s.resetThumbs();tick();s.batch.started-=2100;tick();
      check(images.length===7 && !s.canvas.style.visibility,'timeout uses normal draw');
      jobs[2]();await Promise.resolve();
      check(images.length===7 && s.batch.items.length===5,'late completion is inert');
      s.resetThumbs();r.compileAsync=()=>Promise.reject(new Error('test driver'));
      tick();await Promise.resolve();tick();
      check(images.length===8 && !s.canvas.style.visibility,'failed compile');
      r.extensions.has=key=>key!=='KHR_parallel_shader_compile'&&has.call(r.extensions,key);
      s.resetThumbs();tick();
      check(images.length===9 && !s.canvas.style.visibility,'no parallel extension');
      check(!r.getContext().getError() && g.time===time && !g.stats.shots,'game remains frozen');
      return {checks,pixels};
    } finally {
      r.compileAsync=compileAsync;r.extensions.has=has;s.snapshot=snapshot;
      for(const resolve of jobs) resolve();
      if(g.state==='shop')g.closeShop();
      g.pause();g.toMenu();ui.shopSel=choice;g.setFaction(faction);g.setMode(mode);
      input.fallback=fallback;sound.init=init;sound.ready=ready;
    }
  });
}

export async function checkShopInspection(page) {
  const saved=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT, {ui,input,mode}=g;
    const saved={mode,choice:ui.shopSel,fallback:input.fallback,motion:g.reduceMotion.mode};
    input.fallback=true;g.reduceMotion.mode='reduced';
    g.setMode('classic');g.start();g.player.cash=9000;g.openShop();
    return saved;
  });
  try {
    const stage=page.locator('#pv-stage');
    await page.waitForFunction(()=>!MIDNIGHT_PORT.ui.showcase.needsThumbs);
    await page.locator('[data-item="sniper"]').hover();
    const read=()=>page.evaluate(()=>{
      const g=MIDNIGHT_PORT,u=g.ui,s=u.showcase;
      return {manual:s.manual,angle:s.pivot.rotation.y,current:s.current,cash:g.player.cash,time:g.time};
    });
    const draw=()=>page.waitForFunction(()=>!MIDNIGHT_PORT.ui.showcase.redraw);
    await draw();
    const initial=await read();
    const metrics=await page.evaluate(()=>{
      const g=MIDNIGHT_PORT,u=g.ui,p=g.player;
      const values=id=>u.shopInfo(id).stats.map(row=>row[2]);
      const armor=p.armor;
      p.armor=63;
      const rows=[values('armor'),values('frag'),values('smoke')];
      p.armor=armor;
      return rows;
    });
    assert.deepEqual(metrics,[
      ['63 AP','+37 AP','70%','40%'],
      [BLAST.frag.fuse+' s',BLAST.frag.actorRadius+' m',BLAST.frag.radius+' m','1 / 4'],
      [SMOKE.radius+' m',SMOKE.grow+' s',SMOKE.life+' s','1 / 3'],
    ]);
    assert.equal(initial.current,'sniper');
    await stage.scrollIntoViewIfNeeded();
    const b=await stage.boundingBox(),y=b.y+b.height*.5;
    await page.mouse.move(b.x+b.width*.2,y);
    await page.mouse.down();
    await page.mouse.move(b.x+b.width*.7,y,{steps:6});
    await page.mouse.up();await draw();
    const dragged=await read();
    assert.ok(Math.abs(dragged.manual-Math.PI)<.04 && Math.abs(dragged.angle-Math.PI/2)<.04,JSON.stringify(dragged));
    await stage.click();await draw();
    assert.deepEqual(await read(),initial);
    await page.locator('[data-item="pistol"]').focus();
    await page.keyboard.press('Tab');
    assert.ok(await stage.evaluate(b=>document.activeElement===b));
    await page.keyboard.press('ArrowRight');await draw();
    const rotated=await read();
    assert.equal(rotated.current,'pistol');
    assert.ok(Math.abs(rotated.manual-Math.PI/12)<1e-6);
    const idle=await page.evaluate(()=>{
      const {ui}=MIDNIGHT_PORT,s=ui.showcase;
      s.snapshot('frag',document.createElement('canvas'));
      ui.refreshShop();s.update(.04);
      const before=s.renderer.info.render.frame;
      for(let i=0;i<60;i++)s.update(.04);
      return s.renderer.info.render.frame-before;
    });
    assert.equal(idle,0);
    assert.deepEqual(await read(),rotated);
    await page.keyboard.press('ArrowLeft');await draw();
    assert.equal((await read()).manual,0);
    await page.keyboard.press('Home');await draw();
    const reset=await read();
    assert.equal(reset.manual,null);
    assert.equal(reset.time,initial.time);
    assert.equal(reset.cash,9000);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'pv-buy');
    return {initial,dragged,rotated,reset,idle,metrics};
  } finally {
    await page.evaluate(saved=>{
      const g=MIDNIGHT_PORT;
      g.closeShop();g.pause();g.toMenu();
      g.ui.shopSel=saved.choice;g.setMode(saved.mode);
      g.input.fallback=saved.fallback;g.reduceMotion.mode=saved.motion;
    },saved);
  }
}
