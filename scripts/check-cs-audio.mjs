import assert from 'node:assert/strict';

export async function checkAudio(page) {
  const level=async active=>page.waitForFunction(expected=>{
    const s=MIDNIGHT_PORT.sound;
    return s.ctx?.state==='running' && Math.abs(s.output.gain.value-expected)<.002;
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
  const recovery=await checkAudioRecovery(page);
  await level(.45);
  return {mute:true,reload:true,background:true,restored:.45,shelter:true,recovery,
    output:await checkOutputLevels(page),mix:await checkReplayMix(page)};
}

// Render the final stereo path, including the compressor's delay. Measure
// the actual waveform: a slider value on an upstream gain isn't enough.
async function checkOutputLevels(page) {
  const result=await page.evaluate(async()=>{
    const {connectOutput}=await import('./assets/cs/acoustics.js');
    const Sound=MIDNIGHT_PORT.sound.constructor;
    // These clock values can round up by a fraction of one sample.
    const cutFrame=rate=>rate%44100===0?1664:1792;
    const render=async(rate,volume,replay,cut=false)=>{
      const ctx=new OfflineAudioContext(2,Math.ceil(rate*.27),rate),mix=new Sound();
      Object.assign(mix,{ctx,master:ctx.createGain(),volume,ready:true,muted:false,background:false});
      mix.white=mix._noise(2,false);mix.brown=mix._noise(3,true);
      mix.output=connectOutput(ctx,mix.master);
      mix.output.gain.value=volume;
      const fx=replay ? mix.playback() : mix;
      fx.setListener(0,1.64,0,.1);
      const near={x:0,y:.45,z:-2},far={x:4,y:1,z:-2};
      fx.shot('ak',{x:-3,y:1.15,z:-4});
      fx.shot('sniper',far);
      fx.shot('m4',null,near);
      fx.explosion(near,false);fx.explosion(far,true);
      const muteAt=cutFrame(rate);
      const muted=cut && ctx.suspend(muteAt/rate).then(()=>{
        mix.muted=true;mix.applyVolume();
        return ctx.resume();
      });
      const buffer=await ctx.startRendering();
      if(muted) await muted;
      let peak=0,power=0,tail=0;
      for(let channel=0;channel<2;channel++) {
        const samples=buffer.getChannelData(channel);
        for(let i=0;i<samples.length;i++) {
          const value=Math.abs(samples[i]);
          peak=Math.max(peak,value);
          power+=value*value;
          if(i>=muteAt) tail=Math.max(tail,value);
        }
      }
      return {peak,power,tail};
    };
    // Cut a source just before muting. Its last samples are still in
    // the compressor, and must not appear after the next unmute.
    const drain=async(rate,replay)=>{
      const at=cutFrame(rate),back=at+4096;
      const ctx=new OfflineAudioContext(2,back+2048,rate),source=ctx.createConstantSource();
      const mix=new Sound();
      Object.assign(mix,{ctx,master:ctx.createGain(),volume:.8,ready:true,muted:false,background:false});
      mix.output=connectOutput(ctx,mix.master);
      mix.output.gain.value=.8;
      source.connect(replay ? mix.playback().master : mix.master);
      source.start();source.stop((at-3)/rate);
      const background=on=>{mix.background=on;mix.applyVolume();return ctx.resume();};
      const mute=ctx.suspend(at/rate).then(()=>background(true));
      const resume=ctx.suspend(back/rate).then(()=>background(false));
      const buffer=await ctx.startRendering();
      await Promise.all([mute,resume]);
      return [0,1].every(i=>{
        const data=buffer.getChannelData(i);
        return data.subarray(0,at).some(x=>x!==0) && data.subarray(at).every(x=>x===0);
      });
    };
    const rows=[];
    for(const rate of [32000,44100,48000,88200,96000]) for(const replay of [false,true]) {
      const full=await render(rate,1,replay),half=await render(rate,.5,replay);
      const cut=await render(rate,.8,replay,true);
      rows.push({rate,replay,peak:full.peak,ratio:Math.sqrt(half.power/full.power),
        before:cut.peak,tail:cut.tail,reference:full.tail,drained:await drain(rate,replay)});
    }
    return rows;
  });
  for(const r of result) {
    assert.ok(r.peak>.7 && r.peak<=.981 && Math.abs(r.ratio-.5)<.0001,JSON.stringify(r));
    assert.ok(r.before>.01 && r.reference>.01 && r.tail===0 && r.drained,JSON.stringify(r));
  }
  return result;
}

// Keep the test mix off the speakers. Use a live context here because an
// offline context is deliberately allowed to schedule cues before rendering.
async function checkAudioRecovery(page) {
  const result=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT, live=g.sound, fx=live.playback();
    fx.master.disconnect();
    fx.world=null;
    const pos={x:2,y:0,z:0}, bus=fx._bus;
    let buses=0, events=0, draws=0;
    fx._bus=function(...args){ buses++; return bus.apply(this,args); };
    fx.capture=()=>events++;
    const burst=()=>{
      const random=Math.random;
      buses=events=draws=0;
      Math.random=()=>{ draws++; return random(); };
      try {
        fx.footstep({pos,mat:'metal',k:.8});
        fx.shot('ak',pos);
        fx.shell(false,pos,'wood',.75);
        fx.land(.6,'wet',pos);
        fx.impact(pos,'snow');
      } finally { Math.random=random; }
      return [events,buses,draws];
    };
    await fx.ctx.suspend();
    const suspended=burst();
    await fx.ctx.resume();
    fx.muted=true;
    const muted=burst();
    fx.muted=false;
    const running=burst();

    // Even tiny changes in the phase of camera shake affect shot direction.
    const player=g.player, clock=g.clock, shake=player.shake;
    player.shake=.5;
    player.applyCamera();
    const pose=g.camera.quaternion.clone();
    g.clock+=19.25;
    player.applyCamera();
    const steady=pose.equals(g.camera.quaternion);
    g.clock=clock;
    player.shake=shake;
    player.applyCamera();

    live.setShelter(true);
    for(const limiter of [live.rifles,live.footfalls]) limiter.admit(live.ctx.currentTime,{vol:1,pan:0});
    const old=live.ctx;
    await old.close();
    live.resume();
    const restored=live.ctx!==old && live.ready && live.covered &&
      [live.rifles,live.footfalls].every(limiter=>limiter.admit(0,{vol:1,pan:0}));
    live.setShelter(false);
    return {suspended,muted,running,steady,restored};
  });
  assert.deepEqual(result,{suspended:[5,0,0],muted:[5,0,0],running:[5,5,0],steady:true,restored:true});
  return result;
}

// Render the actual sound effects into both channels without depending on
// a sound card, a microphone or a particular wall-clock scheduling delay.
async function checkReplayMix(page) {
  const report=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT, live=g.sound;
    const {ReplayAudio}=await import('./assets/cs/replay-audio.js');
    const mix=async(tape,{yaw=0,x=0,follow=false,world=null,cut=false,samples=false}={})=>{
      const rate=live.ctx.sampleRate,ctx=new OfflineAudioContext(2,Math.ceil(rate*.3),rate);
      const output=Object.assign(Object.create(live),{ctx,master:ctx.destination,world});
      if(samples) output.random=()=>.42;
      const sound=Object.create(live);
      sound.playback=()=>output.playback();
      const audio=new ReplayAudio({sound},tape),view={position:{x,y:1.6,z:0},rotation:{y:yaw}};
      audio.advance(0,view,follow,world);
      audio.advance(.04,view,follow,world);
      if(cut) audio.cut();
      const buffer=await ctx.startRendering();
      if(samples) return [buffer.getChannelData(0),buffer.getChannelData(1)];
      return [0,1].map(c=>Math.sqrt(buffer.getChannelData(c).reduce((n,x)=>n+x*x,0)/buffer.length));
    };
    const gun={kind:'shot',time:0,x:7,y:1.6,z:0,local:false,value:'pistol'};
    const pair=cue=>({sounds:[cue,{...cue,x:-7}]});
    const pistol={sounds:[gun]};
    // Null out the centred attack with the same seeded dry signal.
    // The remaining samples must arrive from the wall, even if the
    // view has already turned past it by the next playback frame.
    const ear={x:0,y:1.6,z:0,yaw:0};
    const shot={sounds:[{...gun,local:true,x:.22,z:-.6,amount:ear}]};
    const plain=await mix(shot,{samples:true});
    const reflector=new g.world.constructor();
    const panel=reflector.addBox(2.5,0,-6,2.8,4,6);
    const echo=async mat=>{
      panel.mat=mat;
      const out=await mix(shot,{samples:true,world:reflector,yaw:Math.PI});
      let first=-1;
      const energy=out.map((channel,c)=>{
        let e=0;
        for(let i=0;i<channel.length;i++) {
          const d=channel[i]-plain[c][i];
          if(Math.abs(d)>1e-5 && (first===-1 || i<first)) first=i;
          e+=d*d;
        }
        return Math.sqrt(e);
      });
      return {delay:first/live.ctx.sampleRate,energy};
    };
    const metal=await echo('metal'),wood=await echo('wood');
    const expected=(Math.hypot(5-.22,.6)-Math.hypot(.22,.6))/343;
    const stopped=await mix(shot,{world:reflector,cut:true});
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
    // Between two playback frames the player can cross a near miss.
    // The original cue must still come from the right in first person.
    const crossed=new g.replay.tape.constructor();
    crossed.recording=true;
    new ReplayAudio({sound:recorder,time:0},crossed);
    recorder.world=null;
    recorder.flyby(.16,1.6,-12,0,0,1,24);
    recorder.listener.x=.46;
    // Record while muted, then turn across the sources before playback.
    // The follow camera should hear the opposite side from the player.
    const gear=new g.replay.tape.constructor(),pt={x:6,y:1.5,z:0};
    gear.recording=true;
    new ReplayAudio({sound:recorder,time:0},gear);
    recorder.reloadClick(1,pt);
    recorder.pin(pt);
    recorder.footstep({pos:{...pt,y:0},mat:'metal',k:.8});
    recorder.land(.76,'concrete',{...pt,y:0});
    recorder.listener.yaw=Math.PI;
    const turned=[];
    for(const e of gear.sounds) {
      const single={sounds:[e]};
      turned.push({kind:e.kind,first:await mix(single,{yaw:Math.PI}),
        follow:await mix(single,{yaw:Math.PI,follow:true})});
    }
    return {
      reflections:{metal,wood,expected,stopped},
      turned,
      right:await mix(pistol),left:await mix(pistol,{yaw:Math.PI}),
      local:await mix({sounds:[{...gun,local:true}]}),cut:await mix(pistol,{cut:true}),
      volley:await mix(pair({...gun,value:'m4'})),
      steps:await mix(pair({...gun,y:0,kind:'step',value:'metal',amount:.82})),
      bootL:await mix(boot(0)),bootR:await mix(boot(1)),bootFollow:await mix(boot(0),{follow:true}),
      original:await mix(pass),follow:await mix(pass,{follow:true}),
      crossed:await mix(crossed,{x:.46}),
      obstructed:await mix(pass,{follow:true,world:wall}),
      far:await mix(far,{x:42}),near:await mix(far,{follow:true,x:42}),
    };
  });
  assert.ok(report.right[1]>report.right[0]*3 && report.left[0]>report.left[1]*3,JSON.stringify(report));
  assert.ok(report.local[0]>0 && Math.abs(report.local[0]-report.local[1])<1e-6);
  assert.deepEqual(report.cut,[0,0]);
  const {metal,wood,expected,stopped}=report.reflections;
  for(const sound of [metal,wood]) {
    assert.ok(Math.abs(sound.delay-expected)<.0003,JSON.stringify(report.reflections));
    assert.ok(sound.energy[1]>sound.energy[0]*3,JSON.stringify(report.reflections));
  }
  assert.ok(metal.energy[1]>1.5*wood.energy[1]);
  assert.deepEqual(stopped,[0,0]);
  for(const mix of [report.volley,report.steps]) assert.ok(Math.min(...mix)>.3*Math.max(...mix),JSON.stringify(report));
  // Start on either foot, including after a seek. A chase view localizes
  // that same left boot by its world position to the camera's right.
  assert.ok(report.bootL[0]>report.bootL[1]*1.1 && report.bootR[1]>report.bootR[0]*1.1);
  assert.ok(report.bootFollow[1]>report.bootFollow[0]*3);
  assert.ok(report.original[0]>3*report.original[1] && report.follow[1]>3*report.follow[0]);
  assert.ok(report.crossed[1]>3*report.crossed[0],JSON.stringify(report.crossed));
  assert.deepEqual(report.turned.map(e=>e.kind),['reload','pin','step','land']);
  for(const {kind,first,follow} of report.turned) {
    assert.ok(first[1]>first[0]*3 && follow[0]>follow[1]*3,kind);
  }
  assert.deepEqual(report.obstructed,[0,0]);
  assert.deepEqual(report.far,[0,0]);
  assert.ok(report.near[1]>3*report.near[0]);
  return report;
}
