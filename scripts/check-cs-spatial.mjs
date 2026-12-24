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

// Use the live movement, rig and tape together. The two feet have
// asymmetric stance boundaries when walking backwards or changing pace.
export async function checkGroundContacts(page) {
  const rows=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,p=g.player,audio=g.sound,f=g.fx.prints,world=g.world;
    const saved={mode:g.mode,muted:audio.muted,init:audio.init,down:g.input.down};
    const hearing=g.enemies.hearNoise,heard=[];
    const start=g.map.nav.nodes.find(q=>q.y===0 && Array.from({length:27},(_,j)=>q.z-j*.4)
      .every(z=>world.bodyFree(q.x,0,z,.63,2) && [-.55,0,.55].every(dx=>world.skySurface(q.x+dx,z)===0)));
    if(!start) throw Error('No open lane for contact checks');
    const floor=world.cols.find(c=>c.ground);
    const rows=[];
    audio.init=()=>{}; audio.muted=true;
    try {
      g.setMode('classic');g.beginLevel(1,'new');g.state='playing';
      const tape=g.replay.tape,actor=g.enemies.list[0];
      g.enemies.hearNoise=function(point,radius,kind,weight) {
        if(kind==='step') heard.push({time:g.time,point:point.clone(),radius,weight});
        return hearing.call(this,point,radius,kind,weight);
      };
      // Keep the rest of the patrol at spawn while simulating one actor.
      const sample=(who,key,pace)=>{
        const player=who==='player',b=player?p.body:actor.body;
        const back=key==='KeyS',yaw=back?Math.PI:0;
        f.reset();p.reset(false);p.shield=45;p.yaw=yaw;
        p.body.pos.copy(start);p.applyCamera();
        b.pos.copy(start);b.vel.setScalar(0);b.onGround=true;b.groundCol=floor;b.landed=0;
        if(!player) {
          actor.yaw=yaw;actor.walk=0;actor.hipYaw=0;actor.rig.gait.reset();
          p.body.pos.x+=3;
        }
        if(pace==='low') p.crouch();
        const from=g.time;
        g.input.down=k=>k===key || pace==='low' && k==='KeyC' || pace==='run' && k==='ShiftLeft';
        tape.sounds.length=0;tape.surfaces.prints.length=0;heard.length=0;
        for(let i=0;i<160 && b.pos.distanceTo(start)<8;i++) {
          const dt=1/60;
          if(player) {
            g.arrival=10;g.step(dt);
            p.avatar.update(0);
          } else {
            g.time+=dt;
            actor.speedNow=4+2*Math.sin((g.time-from)*9);
            b.vel.z=-actor.speedNow;
            b.pos.z+=b.vel.z*dt;
            actor.animate(dt);actor.animate(0);
          }
        }
        const steps=tape.sounds.filter(e=>e.kind==='step'), marks=tape.surfaces.prints;
        const errors=steps.filter((s,i)=>{
          const m=marks[i]?.poly;
          return !m || s.local!==player || s.time!==m.time || s.foot!==Number(m.weight<0) ||
            Math.hypot(s.x-m.x,s.z-m.z)>.0001 || i>0 &&
              (s.foot===steps[i-1].foot || s.time-steps[i-1].time<.119);
        });
        const audible=player && pace!=='low';
        const mismatch=heard.filter(({time,point,radius,weight},i)=>{
          const s=steps[i];
          return !s || s.time!==time || point.distanceTo(s)>.0001 || !(weight>0 && weight<=1) ||
            radius!==(pace==='run'?17:8)*(s.value==='metal'?1.25:1);
        });
        rows.push({who,key,pace,base:steps.at(-1)?.value,noise:p.noiseLevel(),strength:heard.at(-1)?.radius??0,
          mismatch:mismatch.length,heard:heard.length,expected:audible?steps.length:0,
          steps:steps.length,marks:marks.length,errors:errors.length});
      };
      sample('player','KeyW','walk');sample('player','KeyS','walk');
      sample('player','KeyW','run');sample('player','KeyW','low');
      sample('patrol','KeyS','variable');
    } finally {
      g.enemies.hearNoise=hearing;
      g.input.down=saved.down;
      if(g.state==='playing') g.pause();
      g.toMenu();g.setMode(saved.mode);audio.init=saved.init;audio.muted=saved.muted;
      g.ui.syncAudio();
    }
    return rows;
  });
  for(const r of rows) {
    assert.ok(r.steps>=4 && r.steps===r.marks && !r.errors,JSON.stringify(r));
    assert.ok(r.heard===r.expected && !r.mismatch,JSON.stringify(r));
    if(r.who==='player') {
      const radius=(r.pace==='low'?0:r.pace==='run'?17:8)*(r.base==='metal'?1.25:1);
      assert.equal(r.strength,radius);
      assert.equal(r.noise,radius>9.5?2:radius>0?1:0);
    }
  }
  return rows;
}

export async function checkLandingAudio(page) {
  const result=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT, audio=g.sound, steps=g.ui.steps;
    const saved={mode:g.mode,muted:audio.muted,steps:steps.mode,init:audio.init,listener:{...audio.listener}};
    audio.init=()=>{};audio.muted=true;
    let contacts,equipment,passes;
    try {
      g.setMode('signal');g.beginLevel(1,'new');g.state='playing';
      steps.mode='muted';steps.reset();
      audio.world=new g.world.constructor();
      const p=g.player.body.pos, tape=g.replay.tape;
      audio.setListener(p.x,p.y+1.64,p.z,0);
      const simulate=(actor,side)=>{
        const b=actor.body;
        b.pos.set(p.x+side*3,p.y,p.z);
        b.onGround=true;b.landed=8.4;actor.speedNow=4;
        actor.walk=Math.PI-.01;actor.rig.gait.contact.reset(actor.walk);
        actor.animate(.025);
        b.landed=0;actor.walk=Math.PI*2-.01;
        g.time+=.03;actor.animate(.025);
      };
      tape.sounds.length=0;
      simulate(g.signal.allies[0],-1);
      const friendly=steps.cues.length;
      simulate(g.enemies.list[0],1);
      const opponent=steps.cues.length;
      const positions=tape.sounds.filter(e=>e.kind==='land').map(e=>Math.round(e.x-p.x));
      const doubled=tape.sounds.some(e=>e.kind==='step');
      contacts={friendly,opponent,positions,doubled};

      // Trigger the actual magazine and pin hand poses while muted.
      // A raised gun on a low step must not produce a floor arrow.
      const gear=(actor,side)=>{
        steps.reset();tape.footsteps.length=tape.sounds.length=0;
        actor.body.pos.set(p.x+side*4,p.y+1.1,p.z);
        actor.reloadT=1.7;actor.reloadStage=0;
        actor.animate(0);
        actor.reloadT=0;actor.throwType='smoke';actor.throwT=.5;
        actor.throwV={x:0,y:2,z:-5};
        g.time+=.1;
        actor.animate(0);actor.animate(0);
        actor.throwT=0;actor.throwV=null;actor.animate(0);
        const live=steps.project(g,188,0);
        const recorded=steps.review(tape.footsteps,g.time,0,120,0);
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=240;
        steps.drawReview(canvas,recorded,k=>g.translate(k));
        return {
          sounds:tape.sounds.map(e=>e.kind),
          heard:tape.footsteps.map(e=>[e.kind,e.bearing,e.level]),
          live:live.map(e=>e.kind),replay:recorded.map(e=>e.kind),
          labeled:!canvas.hidden && canvas.getAttribute('aria-label').includes(g.translate('bearing.pin')),
        };
      };
      const ally=g.signal.allies.find(e=>e.slot===2),foe=g.enemies.list.find(e=>e.slot===2);
      const home=gear(ally,-1),away=gear(foe,1);
      audio.world.addBox(p.x+1,p.y-3,p.z-3,p.x+2,p.y+6,p.z+3,{mat:'concrete'});
      equipment={home,away,blocked:gear(foe,1)};
      // Turn the listener, then turn back before reading the replay.
      // The mark belongs beside the ear that heard this particular pass.
      const pass=(yaw,x=.7,up=0,end=10,incoming=true)=>{
        steps.reset();tape.footsteps.length=tape.sounds.length=0;
        const y=p.y+1.64;
        audio.setListener(p.x,y,p.z,yaw);
        const line=g.fx.tracer(p.x+x,y+up,p.z-10,p.x+x,y+up,p.z+end);
        if(incoming) g.fx.watchMiss(line);
        g.time+=.04;g.fx.update(.04);
        const sound=tape.sounds.find(e=>e.kind==='whiz');
        const cue=tape.footsteps.find(e=>e.kind==='whiz');
        if(cue && (!sound || Math.abs(cue.at-sound.time)>1e-7)) throw Error('Mistimed pass');
        const live=steps.project(g,188,yaw),review=steps.review(tape.footsteps,g.time,0,120,0);
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=240;
        steps.drawReview(canvas,review,k=>g.translate(k));
        const side=live[0]?.side||0;
        if(side && !canvas.getAttribute('aria-label')?.includes(g.translate('bearing.whiz')))
          throw Error('Missing near miss label');
        return [!!sound,side,review[0]?.side||0,!canvas.hidden];
      };
      passes=[pass(0),pass(Math.PI),pass(0,0,.8),pass(0,.7,0,-.4),pass(0,.7,0,10,false)];
      audio.world.addBox(p.x+.25,p.y-2,p.z-2,p.x+.4,p.y+4,p.z+2,{mat:'concrete'});
      passes.push(pass(0));
    } finally {
      audio.world=g.world;audio.listener=saved.listener;
      steps.mode=saved.steps;steps.reset();
      if(g.state==='playing') g.pause();
      g.toMenu();g.setMode(saved.mode);audio.init=saved.init;audio.muted=saved.muted;
      g.ui.syncAudio();
    }

    // Measure actual stereo output on an offline context, with no output
    // to the user's device. A landing should follow the camera heading.
    const sample=async(yaw,wall,local)=>{
      const s=new audio.constructor(), ctx=s.ctx=new OfflineAudioContext(2,19200,48000);
      s.world=new g.world.constructor();
      if(wall) s.world.addBox(1,-.4,-3,1.7,4,3,{mat:'concrete'});
      s.master=ctx.destination;s.ready=true;s.muted=false;
      // Give the filters and panners identical noise and sample offsets.
      // Restore the live generator before yielding to the game loop.
      const random=Math.random;
      let seed=71113;
      try {
        Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
        s.white=s._noise(.65,false);s.brown=s._noise(.65,true);
        s.setListener(0,1.64,0,yaw);
        s.land(.8,'metal',local?null:{x:4,y:0,z:0});
      } finally { Math.random=random; }
      const buffer=await ctx.startRendering();
      const power=i=>buffer.getChannelData(i).reduce((n,v)=>n+v*v,0);
      const left=power(0),right=power(1);
      return {left,right,total:left+right};
    };
    const right=await sample(0,false,false),left=await sample(Math.PI,false,false);
    const wall=await sample(0,true,false),local=await sample(0,false,true);
    return {contacts,equipment,passes,right,left,wall,local};
  });
  const {contacts,right,left,wall,local}=result;
  assert.deepEqual(contacts,{friendly:0,opponent:1,positions:[-3,3],doubled:false});
  const hidden={sounds:['reload','pin'],heard:[],live:[],replay:[],labeled:false};
  assert.deepEqual(result.equipment.home,hidden);
  assert.deepEqual(result.equipment.blocked,hidden);
  assert.deepEqual(result.equipment.away,{sounds:['reload','pin'],heard:[['reload',0,0],['pin',0,0]],
    live:['pin'],replay:['pin'],labeled:true});
  const silent=[false,0,0,false];
  assert.deepEqual(result.passes,[[true,1,1,true],[true,-1,-1,true],[true,0,0,false],silent,silent,silent]);
  assert.ok(right.right>right.left*5 && left.left>left.right*5);
  assert.ok(local.total>0 && Math.abs(local.left-local.right)<1e-5);
  assert.ok(wall.total>0 && wall.total<right.total*.55);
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
        const legend=document.getElementById(box.getAttribute('aria-describedby'));
        if(!legend || legend.querySelectorAll('canvas').length!==4 ||
          legend.scrollWidth>legend.clientWidth+1)list.push(lang+':legend');
        for(const icon of legend?.querySelectorAll('canvas')??[]) {
          if(icon.offsetWidth<16 || icon.nextElementSibling.textContent!==g.translate('bearing.'+icon.dataset.cue))
            list.push(lang+':'+icon.dataset.cue);
        }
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
      steps.draw(ctx,188,steps.project(g,188,yaw));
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
