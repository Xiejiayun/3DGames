import assert from 'node:assert/strict';

// Check rendered Web Audio output without sending audio to the speakers.
// Both frequencies have an integral number of cycles in the measurement window.
export async function checkSpatialSound(page) {
  const result=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT, world=new g.world.constructor();
    const render=async(x,y,z,yaw=0)=>{
      const audio=Object.create(g.sound), ctx=audio.ctx=new OfflineAudioContext(2,9600,48000);
      audio.master=ctx.destination;
      audio.listener={x:0,y:1.5,z:0,yaw}; audio.world=world;
      const data=audio._sp({x,y,z},16);
      const bus=audio._bus(data);
      const buffer=ctx.createBuffer(1,ctx.length,ctx.sampleRate), source=ctx.createBufferSource();
      const wave=buffer.getChannelData(0);
      for(let i=0;i<wave.length;i++) wave[i]=.25*(Math.sin(i*Math.PI/60)+Math.sin(i*Math.PI/3));
      source.buffer=buffer; source.connect(bus); source.start();
      const rendered=await ctx.startRendering();
      const magnitude=(channel,period)=>{
        const a=rendered.getChannelData(channel);
        let real=0,imag=0;
        for(let i=4800;i<a.length;i++) {
          const angle=i*2*Math.PI/period;
          real+=a[i]*Math.cos(angle); imag+=a[i]*Math.sin(angle);
        }
        return Math.hypot(real,imag)/2400;
      };
      return {left:magnitude(0,120),right:magnitude(1,120),high:magnitude(0,6)};
    };
    const front=await render(0,1.5,-10), back=await render(0,1.5,10);
    const left=await render(-10,1.5,0), right=await render(-10,1.5,0,Math.PI);
    const above=await render(0,11.5,0);
    world.addBox(-3,0,-6,3,3,-5,{mat:'concrete'});
    world.addBox(-3,4,-3,3,4.5,3);
    const wall=await render(0,1.5,-10), deck=await render(0,11.5,0);
    const flyby=async (x,y,yaw=0,block='')=>{
      const s=new g.sound.constructor(), ctx=s.ctx=new OfflineAudioContext(2,9600,48000);
      s.world=new g.world.constructor();
      if(block==='short') s.world.addBox(-2,0,-.35,2,3,-.25);
      if(block==='side') s.world.addBox(.25,0,-2,.35,3,2);
      s.master=ctx.destination;
      s.white=s._noise(.36);
      s.ready=true; s.muted=false;
      s.setListener(0,1.5,0,yaw);
      const cues=[];
      s.capture=(kind,point)=>cues.push([kind,point.x]);
      const hit=s.world.raycast(x,y,-10,0,0,1,20);
      s.flyby(x,y,-10,0,0,1,hit<0?20:hit);
      const buffer=await ctx.startRendering();
      const energy=channel=>buffer.getChannelData(channel).reduce((a,v)=>a+v*v,0);
      return {left:energy(0),right:energy(1),cues};
    };
    const passes=await Promise.all([flyby(.7,1.5),flyby(.7,1.5,Math.PI),flyby(0,2.3),
      flyby(.7,1.5,0,'short'),flyby(.7,1.5,0,'side'),flyby(1.5,1.5)]);
    return {front,back,left,right,above,wall,deck,passes};
  });
  const {front,back,left,right,above,wall,deck}=result;
  assert.ok(front.left>.05 && Math.abs(front.left-front.right)<1e-5);
  assert.ok(left.left>left.right*3 && right.right>right.left*3);
  assert.ok(back.high<front.high*.75 && back.left>front.left*.7);
  for (const [blocked,clear] of [[wall,front],[deck,above]]) {
    assert.ok(blocked.left>clear.left*.2 && blocked.left<clear.left*.6);
    assert.ok(blocked.high<clear.high*.12);
  }
  const [side,turned,over,...silent]=result.passes;
  assert.ok(side.right>side.left*5 && turned.left>turned.right*5);
  assert.deepEqual(side.cues,[['whiz',.7]]);
  assert.ok(over.left>0 && Math.abs(over.left-over.right)<1e-7);
  for(const miss of silent) assert.deepEqual(miss,{left:0,right:0,cues:[]});
  return result;
}

export async function checkStepCues(page) {
  const size=page.viewportSize();
  const problems=[];
  for (const [width,height] of [[320,568],[667,375],[1280,720]]) {
    await page.setViewportSize({width,height});
    const issues=await page.evaluate(()=>{
      const list=[],g=MIDNIGHT_PORT;
      for (const lang of ['en','zh']) {
        g.ui.setLang(lang,false);
        const box=document.querySelector('#set-steps');
        if (box.querySelectorAll('[aria-pressed="true"]').length!==1) list.push('choice');
        for (const button of box.children) {
          const b=button.getBoundingClientRect();
          if (b.left<0 || b.right>innerWidth || b.width<1 || button.scrollWidth>button.clientWidth+1) list.push(lang+':'+button.dataset.steps);
        }
      }
      return list;
    });
    if (issues.length) problems.push([width,height,issues]);
  }
  await page.setViewportSize(size);
  assert.deepEqual(problems,[]);
  const choose=async mode=>{
    const button=page.locator('[data-steps="'+mode+'"]');
    await button.click();
    assert.equal(await button.getAttribute('aria-pressed'),'true');
    assert.equal(await page.evaluate(()=>new MIDNIGHT_PORT.ui.steps.constructor().mode),mode);
  };
  await choose('off');
  await choose('on');
  await choose('muted');
  const stats=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,s=g.sound,steps=g.ui.steps, saved={muted:s.muted,listener:s.listener,time:g.time};
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=376;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const paint=yaw=>{
      ctx.clearRect(0,0,376,376);
      steps.draw(ctx,g,188,yaw);
      const data=ctx.getImageData(0,0,376,376).data;
      let n=0,x=0,y=0;
      for(let i=0;i<data.length;i+=4) if(data[i+3]>80) {
        n++; x+=i/4%376; y+=Math.floor(i/4/376);
      }
      return [n,x/(n||1),y/(n||1)];
    };
    try {
      const p=g.player.body.pos, source=p.clone();
      s.listener={x:p.x,y:p.y+1.6,z:p.z,yaw:0};
      s.muted=true;
      const emit=team=>g.enemies.footfall({body:{pos:source},speedNow:4,team});
      source.x+=3; source.y+=3;
      emit('home');
      const allied=steps.cues.length;
      emit('away');
      const level=steps.cues[0]?.level;
      const right=paint(0);
      source.x-=8;
      const stationary=paint(0);
      const down=paint(Math.PI/2);
      g.time+=.71;
      const expired=paint(0)[0];
      source.x=p.x+25; emit('away');
      const far=steps.cues.length;
      source.x=p.x+3; s.muted=false;
      emit('away');
      const audible=steps.cues.length;
      return {allied,level,right,stationary,down,expired,far,audible};
    } finally {
      s.muted=saved.muted; s.listener=saved.listener; g.time=saved.time; steps.reset();
    }
  });
  assert.equal(stats.allied+stats.far+stats.expired+stats.audible,0);
  assert.equal(stats.level,1);
  assert.deepEqual(stats.right,stats.stationary);
  assert.ok(stats.right[0]>100 && stats.right[1]>300 && stats.down[2]>300);
  return stats;
}
