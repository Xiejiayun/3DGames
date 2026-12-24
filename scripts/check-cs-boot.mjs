import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { studioFile } from '../games/assets/cs/studio-light.js';

// Run after the final low-quality reload. Use the released bytes with a
// controllable response so the cancellation test is independent of latency.
export async function checkQualityChange(page) {
  const result=await page.evaluate(async file=>{
    const g=MIDNIGHT_PORT,r=g.renderer,original=window.fetch,set=g.setQuality;
    const button=value=>document.querySelector('#start-qual [data-qual="'+value+'"]');
    if(g.state!=='menu' || g.envTex || r.shadowMap.enabled) throw Error('Expected a low quality lobby');
    const data=await (await fetch('/games/assets/cs/'+file)).arrayBuffer();
    let count=0,cancelled=false,applied,timer;
    const ready=new Promise((resolve,reject)=>{
      applied=resolve;
      timer=setTimeout(()=>reject(new Error('No response to the quality choice')),10000);
    });
    try {
      window.fetch=(url,options)=>{
        if(!String(url).endsWith(file)) return original(url,options);
        if(++count===1) return new Promise((resolve,reject)=>{
          options.signal.addEventListener('abort',()=>{cancelled=true;reject(options.signal.reason);});
        });
        return Promise.resolve(new Response(data));
      };
      button('med').click();
      const busy=button('med').getAttribute('aria-busy')==='true';
      button('low').click();
      if(!cancelled || g.lightRequest || g.qualityView) throw Error('Upgrade not cancelled');
      g.setQuality=function(...args) {
        set.apply(g,args);
        applied();
      };
      button('high').click();
      button('med').click();
      await ready;
      const view=g.qualityView;
      const queued=!!view===r.extensions.has('KHR_parallel_shader_compile');
      button('high').click();
      const shared=g.qualityView===view;
      await view?.ready;
      g.render();
      const s=g.ui.showcase;
      const lit=g.envTex?.isDataTexture && s.envTex?.image.data===g.envTex.image.data &&
        g.scene.environment===g.envTex && r.shadowMap.enabled && !g.qualityView &&
        !document.querySelector('[data-qual][aria-busy]') &&
        document.querySelectorAll('[data-qual=high][aria-pressed=true]').length===2 &&
        localStorage.getItem('midnight-port.qual')==='high';
      return {count,cancelled,busy,queued,shared,lit:!!lit};
    } finally {
      clearTimeout(timer);
      window.fetch=original;
      g.setQuality=set;
      g.setQuality('low');
    }
  },studioFile);
  assert.deepEqual(result,{count:2,cancelled:true,busy:true,queued:true,shared:true,lit:true});
  return result;
}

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
      const fault=sessionStorage.getItem('graphics');
      localStorage.setItem('midnight-port.qual',fault==='timer'?'med':'low');
      localStorage.setItem('midnight-port.deployment',JSON.stringify({site:'summit',mode:'signal',faction:'t',t:'Dune'}));
      if(fault==='blocked' || fault==='lost') {
        const context=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(name,...args) {
          if(this.id!=='view' || !name.startsWith('webgl')) return context.call(this,name,...args);
          if(fault==='blocked') return null;
          const gl=context.call(this,name,...args);
          // Interrupt at the first yield, before the in-game recovery listener.
          queueMicrotask(()=>gl.getExtension('WEBGL_lose_context').loseContext());
          return gl;
        };
      }
      if(fault==='timer') {
        Object.defineProperty(window,'scheduler',{value:undefined});
        // Observe the handoff in the same task, even on a warm driver.
        const watch=new MutationObserver(()=>{
          const g=window.MIDNIGHT_PORT, root=document.getElementById('start');
          if(!g?.ui || root.hasAttribute('data-boot')) return;
          watch.disconnect();
          const poster=getComputedStyle(root.querySelector('.portrait')).backgroundImage;
          window.firstLobby={
            supported:g.renderer.extensions.has('KHR_parallel_shader_compile'),
            ready:!g.ui.$('btn-deploy').disabled && !root.hasAttribute('aria-busy') && g.ui.$('boot-transfer').hidden,
            preview:root.hasAttribute('data-preview') && poster.includes(g.map.key+'.webp'),
          };
        });
        watch.observe(document,{subtree:true,attributes:true,attributeFilter:['data-boot']});
      }
    });
    await page.route(/\/runtime-[A-Z0-9]+\.js$/,r=>phase==='scripts'?r.abort():r.continue());
    await page.route(/\/cast\.glb(\.gz)?$/,r=>phase==='models'?r.fulfill({status:503,body:''}):r.continue());
    const light=await readFile(new URL('../dist/games/assets/cs/'+studioFile,import.meta.url));
    let requests=0;
    await page.route('**/'+studioFile,r=>{
      requests++;
      return r.fulfill({body:phase==='damaged'?light.subarray(0,50):light,contentType:'application/gzip'});
    });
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
    await page.evaluate(()=>sessionStorage.setItem('graphics','lost'));
    await reload('lost');
    const interrupted=await failed(/WebGL 2/);
    assert.match(await page.evaluate(()=>MIDNIGHT_PORT.error.message),/context lost/);
    await page.evaluate(()=>sessionStorage.setItem('graphics','timer'));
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
    assert.equal(requests,1);
    const firstLobby=await page.evaluate(()=>window.firstLobby);
    assert.ok(firstLobby.ready);
    assert.equal(firstLobby.preview,firstLobby.supported);
    await page.waitForFunction(()=>!MIDNIGHT_PORT.opening);
    assert.ok(await page.evaluate(()=>{
      const root=document.getElementById('start');
      return !root.hasAttribute('data-preview') && !root.style.getPropertyValue('--poster') &&
        !document.getElementById('boot-status').textContent.includes('预览');
    }),'first 3D frame replaces the loading poster');
    const shared=()=>page.evaluate(()=>{
      const g=MIDNIGHT_PORT,s=g.ui.showcase;
      return !!(g.envTex?.isDataTexture && s.envTex?.isDataTexture && g.envTex!==s.envTex &&
        g.envTex.image.data===s.envTex.image.data && g.scene.environment===g.envTex &&
        g.vmScene.environment===g.envTex && g.fitting.scene.environment===g.envTex && s.scene.environment===s.envTex);
    });
    assert.ok(await shared(),'shared studio samples');
    for (const main of [true,false]) {
      const restored=await page.evaluate(async main=>{
        const g=MIDNIGHT_PORT,s=g.ui.showcase,host=main?g:s,other=main?s:g;
        const previous=host.envTex,stable=other.envTex;
        const ext=host.renderer.getContext().getExtension('WEBGL_lose_context');
        const event=name=>new Promise(resolve=>host.canvas.addEventListener(name,resolve,{once:true}));
        let disposed=0;
        previous.addEventListener('dispose',()=>disposed++);
        const lost=event('webglcontextlost');
        ext.loseContext();
        await lost;
        if(host.envTex || disposed!==1 || other.envTex!==stable) return false;
        await new Promise(requestAnimationFrame);
        const ready=event('webglcontextrestored');
        ext.restoreContext();
        await ready;
        g.render();s.show('ak');s.render(.1);
        return host.envTex!==previous && other.envTex===stable &&
          !g.renderer.getContext().getError() && !s.renderer.getContext().getError();
      },main);
      assert.ok(restored && await shared(),'independent studio texture recovery');
    }
    // A corrupt optional texture still leaves the original light rig.
    phase='damaged';
    await page.reload();
    await page.waitForFunction(()=>window.MIDNIGHT_PORT?.state==='menu',null,{timeout:75000});
    assert.ok(await page.evaluate(()=>{
      const g=MIDNIGHT_PORT;
      return !!g.envTex?.userData.target && !!g.ui.showcase.envTex?.userData.target;
    }),'procedural fallback');
    assert.equal(requests,2);
    assert.deepEqual(errors,[]);
    return {scriptError,modelError,graphicsError,interrupted,attempts,result,requests};
  } finally {
    release();
    await page.close();
  }
}
