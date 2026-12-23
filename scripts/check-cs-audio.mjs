import assert from 'node:assert/strict';

export async function checkAudio(page) {
  const level=async active=>page.waitForFunction(expected=>{
    const s=MIDNIGHT_PORT.sound;
    return s.ctx?.state==='running' && Math.abs(s.master.gain.value-expected)<.002;
  },active);
  const old=page.viewportSize();
  await page.evaluate(()=>{ const g=MIDNIGHT_PORT; g.sound.setVolume(.45); g.ui.syncAudio(); });
  await page.locator('#start-audio').click();
  assert.equal(await page.locator('#start-audio').getAttribute('aria-pressed'),'true');
  await page.reload();
  await page.waitForFunction(()=>!!window.MIDNIGHT_PORT,null,{timeout:75000});
  assert.deepEqual(await page.evaluate(()=>{
    const g=MIDNIGHT_PORT;
    g.input.fallback=true;
    return [g.sound.muted,g.sound.volume,document.querySelector('#set-vol').value];
  }),[true,.45,'0']);
  for(const [width,height] of [[320,568],[667,375]]) {
    await page.setViewportSize({width,height});
    const clipped=await page.evaluate(()=>{
      const g=MIDNIGHT_PORT, fail=[];
      for(const lang of ['en','zh']) {
        g.ui.setLang(lang,false);
        const row=document.querySelector('.start-top'), box=row.getBoundingClientRect();
        for(const el of row.children) {
          const b=el.getBoundingClientRect();
          if(b.left<box.left-1 || b.right>box.right+1 || Math.abs(b.top+b.height/2-box.top-box.height/2)>4) fail.push([lang,el.id]);
        }
      }
      return fail;
    });
    assert.deepEqual(clipped,[]);
  }
  await page.setViewportSize(old);
  await page.locator('#start-audio').click();
  await level(.45);
  await page.locator('#btn-deploy').click();
  await page.waitForFunction(()=>MIDNIGHT_PORT.state==='playing');
  await page.keyboard.press('m');
  await level(0);
  await page.keyboard.press('m');
  await level(.45);
  const paused=await page.evaluate(()=>{
    window.dispatchEvent(new Event('blur'));
    const g=MIDNIGHT_PORT, state=[g.state,g.sound.background,g.elapsed];
    window.dispatchEvent(new Event('focus'));
    return state;
  });
  assert.deepEqual(paused.slice(0,2),['paused',true]);
  await level(.45);
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await level(0);
  await page.waitForFunction(()=>MIDNIGHT_PORT.sound.ctx.state==='suspended');
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await level(.45);
  assert.deepEqual(await page.evaluate(()=>[MIDNIGHT_PORT.state,MIDNIGHT_PORT.elapsed]),['paused',paused[2]]);
  await page.locator('#set-vol').press('Home');
  await level(0);
  await page.locator('#set-vol-val').click();
  await level(.45);
  assert.equal(await page.locator('#set-vol-val').textContent(),'45%');
  await page.evaluate(()=>MIDNIGHT_PORT.sound.setShelter(true));
  await page.waitForFunction(()=>{
    const s=MIDNIGHT_PORT.sound;
    return s.outdoorGain.gain.value<.46 && s.outdoorFilter.frequency.value<1800;
  });
  await level(.45);
  await page.evaluate(()=>MIDNIGHT_PORT.sound.setShelter(false));
  await page.waitForFunction(()=>MIDNIGHT_PORT.sound.outdoorGain.gain.value>.98);
  return {mute:true,reload:true,background:true,restored:.45,shelter:true,mix:await checkReplayMix(page)};
}


// Render the actual sound effects into both channels without depending on
// a sound card, a microphone or a particular wall-clock scheduling delay.
async function checkReplayMix(page) {
  const report=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT, live=g.sound;
    const {ReplayAudio}=await import('./assets/cs/replay-audio.js');
    const mix=async(yaw,local=false,cut=false,pair=null)=>{
      const rate=live.ctx.sampleRate, ctx=new OfflineAudioContext(2,Math.ceil(rate*.3),rate);
      const output=Object.assign(Object.create(live),{ctx,master:ctx.destination,world:null});
      const sound=Object.create(live);
      sound.playback=()=>output.playback();
      const cue={kind:'shot',time:0,x:7,y:1.6,z:0,local,value:pair?'m4':'pistol'};
      if(pair==='step') Object.assign(cue,{kind:'step',y:0,value:'metal',amount:.82});
      const sounds=[cue];
      if(pair) sounds.push({...cue,x:-7});
      const audio=new ReplayAudio({sound},{sounds});
      audio.advance(0,{position:{x:0,y:1.6,z:0},rotation:{y:yaw}},false);
      if(cut) audio.cut();
      const buffer=await ctx.startRendering();
      return [0,1].map(c=>Math.sqrt(buffer.getChannelData(c).reduce((n,x)=>n+x*x,0)/buffer.length));
    };
    return {
      right:await mix(0),left:await mix(Math.PI),local:await mix(0,true),cut:await mix(0,false,true),
      volley:await mix(0,false,false,'shot'),steps:await mix(0,false,false,'step'),
    };
  });
  assert.ok(report.right[1]>report.right[0]*3 && report.left[0]>report.left[1]*3,JSON.stringify(report));
  assert.ok(report.local[0]>0 && Math.abs(report.local[0]-report.local[1])<1e-6);
  assert.deepEqual(report.cut,[0,0]);
  for(const mix of [report.volley,report.steps]) assert.ok(Math.min(...mix)>.3*Math.max(...mix),JSON.stringify(report));
  return report;
}
