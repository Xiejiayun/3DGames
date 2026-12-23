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
    const mix=async(tape,{yaw=0,x=0,follow=false,world=null,cut=false}={})=>{
      const rate=live.ctx.sampleRate,ctx=new OfflineAudioContext(2,Math.ceil(rate*.3),rate);
      const output=Object.assign(Object.create(live),{ctx,master:ctx.destination,world});
      const sound=Object.create(live);
      sound.playback=()=>output.playback();
      const audio=new ReplayAudio({sound},tape),view={position:{x,y:1.6,z:0},rotation:{y:yaw}};
      audio.advance(0,view,follow,world);
      audio.advance(.04,view,follow,world);
      if(cut) audio.cut();
      const buffer=await ctx.startRendering();
      return [0,1].map(c=>Math.sqrt(buffer.getChannelData(c).reduce((n,x)=>n+x*x,0)/buffer.length));
    };
    const gun={kind:'shot',time:0,x:7,y:1.6,z:0,local:false,value:'pistol'};
    const pair=cue=>({sounds:[cue,{...cue,x:-7}]});
    const pistol={sounds:[gun]};
    const boot=foot=>({sounds:[{...gun,y:0,kind:'step',local:true,value:'metal',amount:.62,foot}]});
    const pass={
      sounds:[{kind:'whiz',time:0,x:-.8,y:1.6,z:0}],
      events:[{kind:'line',time:0,ax:.8,ay:1.6,az:-8,bx:.8,by:1.6,bz:12}],
    };
    const wall=new g.world.constructor();
    wall.addBox(.3,0,-1,.5,3,1);
    const far=new g.replay.tape.constructor();
    far.recording=true;
    const recorder=Object.assign(Object.create(live),{listener:{x:0,y:1.6,z:0,yaw:0},ready:false});
    new ReplayAudio({sound:recorder,time:0},far);
    const distant=recorder.footstep({pos:{x:47,y:0,z:0},mat:'metal',k:.82});
    if(distant || far.sounds.length!==1) throw Error('Distant steps must be recorded silently');
    return {
      right:await mix(pistol),left:await mix(pistol,{yaw:Math.PI}),
      local:await mix({sounds:[{...gun,local:true}]}),cut:await mix(pistol,{cut:true}),
      volley:await mix(pair({...gun,value:'m4'})),
      steps:await mix(pair({...gun,y:0,kind:'step',value:'metal',amount:.82})),
      bootL:await mix(boot(0)),bootR:await mix(boot(1)),bootFollow:await mix(boot(0),{follow:true}),
      original:await mix(pass),follow:await mix(pass,{follow:true}),
      obstructed:await mix(pass,{follow:true,world:wall}),
      far:await mix(far,{x:42}),near:await mix(far,{follow:true,x:42}),
    };
  });
  assert.ok(report.right[1]>report.right[0]*3 && report.left[0]>report.left[1]*3,JSON.stringify(report));
  assert.ok(report.local[0]>0 && Math.abs(report.local[0]-report.local[1])<1e-6);
  assert.deepEqual(report.cut,[0,0]);
  for(const mix of [report.volley,report.steps]) assert.ok(Math.min(...mix)>.3*Math.max(...mix),JSON.stringify(report));
  // Start on either foot, including after a seek. A chase view localizes
  // that same left boot by its world position to the camera's right.
  assert.ok(report.bootL[0]>report.bootL[1]*1.1 && report.bootR[1]>report.bootR[0]*1.1);
  assert.ok(report.bootFollow[1]>report.bootFollow[0]*3);
  assert.ok(report.original[0]>3*report.original[1] && report.follow[1]>3*report.follow[0]);
  assert.deepEqual(report.obstructed,[0,0]);
  assert.deepEqual(report.far,[0,0]);
  assert.ok(report.near[1]>3*report.near[0]);
  return report;
}
