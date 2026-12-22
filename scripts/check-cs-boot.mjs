import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Exercise failure and recovery on the built page in its own storage
// context. A dependency failure can occur before the entry module runs.
export async function checkBoot(browser,origin) {
  const page=await browser.newPage({viewport:{width:568,height:320}});
  const errors=[], attempts=[];
  page.on('pageerror',err=>errors.push(err.message));
  let phase='scripts', release;
  const held=new Promise(done=>{release=done;});
  const retry=page.locator('#btn-reload');
  const failed=async message=>{
    await page.locator('#start[data-boot="failed"]').waitFor();
    const status=await page.locator('#boot-status').textContent();
    assert.match(status,message);
    assert.ok(await retry.isVisible() && await page.locator('#btn-deploy').isDisabled());
    return status;
  };
  const reload=async next=>{
    phase=next;
    await Promise.all([page.waitForEvent('framenavigated'),retry.click()]);
  };
  try {
    await page.addInitScript(()=>{
      localStorage.setItem('midnight-port.qual','low');
      localStorage.setItem('midnight-port.deployment',JSON.stringify({site:'summit',mode:'signal',faction:'t',t:'Dune'}));
      if(sessionStorage.getItem('graphics')==='blocked') {
        const context=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(name,...args) {
          if(this.id==='view' && name.startsWith('webgl')) return null;
          return context.call(this,name,...args);
        };
      }
    });
    await page.route(/\/runtime-[A-Z0-9]+\.js$/,r=>phase==='scripts'?r.abort():r.continue());
    await page.route(/\/cast\.glb(\.gz)?$/,r=>phase==='models'?r.fulfill({status:503,body:''}):r.continue());
    const wrong=await readFile(new URL('../dist/games/assets/cs/pier.glb.gz',import.meta.url));
    await page.route(/\/summit\.glb(\.gz)?$/,async r=>{
      if(phase==='models') await held;
      if(phase==='ready') {
        const name=r.request().url().split('/').at(-1);
        attempts.push(name);
        // A valid GLB for another district is still an invalid pack.
        if(name.endsWith('.gz')) return r.fulfill({body:wrong,contentType:'application/gzip'});
      }
      return r.continue();
    });
    await page.goto(origin+'/games/cs.html?lang=zh');
    const scriptError=await failed(/脚本/);
    await reload('models');
    const modelError=await failed(/模型/);
    release();
    await page.waitForFunction(()=>performance.getEntriesByType('resource').some(r=>r.name.endsWith('summit.glb.gz')));
    assert.equal(await page.locator('#boot-status').textContent(),modelError);
    await page.evaluate(()=>sessionStorage.setItem('graphics','blocked'));
    await reload('graphics');
    const graphicsError=await failed(/WebGL 2/);
    await page.evaluate(()=>sessionStorage.removeItem('graphics'));
    await page.setViewportSize({width:390,height:844});
    await reload('ready');
    await page.waitForFunction(()=>window.MIDNIGHT_PORT?.state==='menu',null,{timeout:75000});
    const result=await page.evaluate(()=>{
      const g=MIDNIGHT_PORT;
      return [g.map.key,g.mode,g.actorName,document.querySelector('#boot-transfer').hidden];
    });
    assert.deepEqual(attempts,['summit.glb.gz','summit.glb']);
    assert.deepEqual(result,['summit','signal','Dune',true]);
    assert.ok(await retry.isHidden() && await page.locator('#btn-deploy').isEnabled());
    assert.deepEqual(errors,[]);
    return {scriptError,modelError,graphicsError,attempts,result};
  } finally {
    release();
    await page.close();
  }
}
