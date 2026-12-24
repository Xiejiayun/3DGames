import assert from 'node:assert/strict';

// Verify a working player and weapon together. Irregular steps running
// across the hold threshold used to remove part of the kick mid-burst.
export async function checkMotion(page) {
  const trials=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT, p=g.player, w=g.weapons, i=g.input;
    const mode=g.mode, site=g.map.key, faction=g.faction;
    const ai=g.enemies.update, fire=w.fireGun, audio=g.sound.ready;
    const results=[];
    try {
      await g.setSite('pier');
      g.setMode('classic');
      g.enemies.update=()=>{};
      for(const side of ['ct','t']) {
        g.setFaction(side);
        g.sound.ready=false;
        const rows=[];
        for(const steps of [[.04],[1/30],[1/60],[1/90],[1/144],[1/240],[.04,.04,.04,.017,.039,.025,.039,.035,.033,.035]]) {
          g.beginLevel(1,'new'); g.state='playing';
          const start=p.body.pos.clone(), series=[];
          const until=end=>{
            for(let n=0;g.time<end-1e-8;n++) g.advancePlay(Math.min(end-g.time,steps[n%steps.length]));
          };
          i.keys.add('KeyW'); until(.12);
          const run=p.body.pos.distanceTo(start);
          until(.27); i.keys.delete('KeyW'); until(.44);
          const stop=p.body.pos.distanceTo(start);
          w.fireGun=function(...args){
            series.push(p.recP,w.currentSpread(args[0]));
            return fire.apply(this,args);
          };
          i.fire=i.firePressed=true;
          g.advancePlay(steps[0]);
          const flash=w.vmFlash.intensity, kick=w.kickZ;
          until(3.55); i.fire=false;
          until(p.recoil.at+.82);
          const row={run,stop,shots:g.stats.shots,flash,kick,settled:p.recP,series};
          rows.push(row);
          w.fireGun=fire;
          w.reset();
          const tap=()=>{ i.firePressed=i.fire=true; g.advancePlay(steps[0]); i.fire=false; };
          tap();
          until(p.recoil.at+.22);
          row.recovered=w.spreadNow;
          tap();
          w.select('pistol');
          until(p.recoil.at+.16);
          row.switched=w.current==='pistol' && w.spreadNow===.65 && !w.bloom;
          g.pause(); g.toMenu();
        }
        results.push(rows);
      }
    } finally {
      g.enemies.update=ai; w.fireGun=fire;
      g.setFaction(faction); g.setMode(mode);
      await g.setSite(site);
      g.sound.ready=audio;
    }
    return results;
  });
  let maximum=0;
  for(const rows of trials) {
    for(const r of rows) {
      assert.equal(r.shots,30);
      assert.equal(r.series.length,60);
      assert.ok(r.flash>=3 && r.kick>.035);
      const spread=r.series.filter((_,n)=>n%2===1);
      assert.equal(r.recovered,spread[0]);
      assert.ok(r.switched,'A fresh sidearm inherited rifle spread');
      assert.ok(spread[1]>spread[0] && spread[2]>spread[1]);
      assert.ok(spread.at(-1)>spread[0]*1.4 && spread.at(-1)<spread[0]*1.5);
      for(const key of ['run','stop','settled','flash','kick']) maximum=Math.max(maximum,Math.abs(r[key]-rows[0][key]));
      for(let i=0;i<r.series.length;i++) maximum=Math.max(maximum,Math.abs(r.series[i]-rows[0].series[i]));
    }
  }
  assert.ok(maximum<1e-7,'Control timing drift: '+maximum);
  return {bursts:trials.flat().length,maximum};
}

// Verify press windows on both sides of a contact. The jump must
// survive the landing sample without erasing a fall or repeating.
export async function checkJumpWindows(page) {
  return page.evaluate(()=>{
    const g=MIDNIGHT_PORT,p=g.player,b=p.body,i=g.input;
    const {world,mode,map,sound}=g,{init,ready}=sound,{noise}=p;
    let jumps=0,landings=0,checks=0;
    const tick=dt=>{g.time+=dt;p.update(dt);};
    const reset=(x,y,v,ground=false)=>{
      i.release();p.reset(false);p.yaw=0;p.shield=10;
      b.pos.set(x,y,0);b.vel.set(0,v,0);b.onGround=ground;
      jumps=landings=0;
    };
    const expect=(n,label)=>{
      checks++;
      if(jumps!==n || i.jumpBuf>0) throw Error('Jump window · '+label);
    };
    try {
      sound.ready=false;sound.init=()=>{};
      g.setMode('classic');g.beginLevel(1,'new');g.state='playing';
      const floor=g.world=map.world=new world.constructor();
      floor.addBox(-15,-1,-5,15,0,5,{ground:true});
      floor.addBox(-10,1.5,-4,0,2,4);
      floor.addBox(8,1.27,-4,10,1.6,4);
      p.noise=(r,kind,at,weight,cue)=>{
        if(cue==='jump') jumps++;
        if(kind==='thud') landings++;
      };
      for(const dt of [1/25,1/30,1/60,1/144,1/240]) {
        for(const lead of [.11,.139,.14,.141,.16]) {
          reset(5,lead*(6+.5*floor.gravity*lead),-6);
          i.queueJump();
          for(let k=0;k*dt<.24;k++) tick(dt);
          expect(Number(lead<=.14),'landing '+lead+' at '+dt);
          if(landings!==1) throw Error('Jump skipped landing');
        }
        for(const wait of [.109,.11,.111]) {
          reset(.35,2,0,true);
          b.vel.x=6.2;i.keys.add('KeyD');tick(dt);
          if(b.onGround) throw Error('Still on ledge');
          for(let t=0;t<wait-1e-8;t+=dt) tick(Math.min(dt,wait-t));
          i.queueJump();
          for(let k=0;k*dt<.16;k++) tick(dt);
          expect(Number(wait<=.11),'edge '+wait+' at '+dt);
        }
        for(const kind of ['cancel','roof','double','blast']) {
          reset(kind==='roof'?9:5,0,0,true);
          if(kind==='roof') p.crouch();
          tick(dt);i.queueJump();
          if(kind==='cancel') i.release();
          if(kind==='blast') {b.onGround=false;b.vel.y=4;}
          tick(dt);
          if(kind==='double') i.queueJump();
          for(let k=0;k*dt<.16;k++) tick(dt);
          expect(Number(kind==='double'),kind+' at '+dt);
        }
      }
      return checks;
    } finally {
      p.noise=noise;i.release();g.world=map.world=world;
      g.state='paused';g.toMenu();g.setMode(mode);
      sound.init=init;sound.ready=ready;
    }
  });
}

// Compare the camera and the held model with actual foot contacts. In
// particular, a high refresh rate must not make the gun snap on takeoff.
export async function checkStrideView(page) {
  const rows=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,p=g.player,b=p.body,w=g.weapons,i=g.input;
    const {world,mode,map,sound,enemies}=g, {ready,init}=sound,{down}=i;
    const motion=g.reduceMotion.mode,ai=enemies.update,rows=[];
    try {
      sound.ready=false;sound.init=()=>{};
      g.setMode('classic');g.beginLevel(1,'new');g.state='playing';
      enemies.update=()=>{};
      const clear=g.world=map.world=new world.constructor();
      const floor=clear.addBox(-40,-1,-40,40,0,40,{ground:true});
      for(const hz of [25,60,144,240]) for(const kind of ['run','back','turn','reverse','jump','reduced']) {
        i.release();p.reset(false);p.shield=10;p.yaw=p.pitch=0;
        g.reduceMotion.mode=kind==='reduced'?'reduced':'system';
        b.pos.set(0,0,0);b.groundCol=floor;p.applyCamera();w.resetTransient();
        const row={hz,kind,steps:0,contacts:0,worst:1,drift:0,arm:0,roll:0,air:0,lands:0};
        const model=w.models[w.current].group,dir=p.eye.clone();
        let y=model.position.y,roll=model.rotation.z;
        let back=kind==='back';
        i.down=key=>key===(back?'KeyS':'KeyW') || key==='ShiftLeft' && kind==='run';
        for(let n=0;n<2*hz;n++) {
          if(n===hz && kind==='turn') p.yaw=Math.PI;
          if(n===hz && kind==='reverse') back=true;
          if(n===Math.floor(hz/2) && (kind==='jump'||kind==='reduced')) i.jumpBuf=.1;
          g.advancePlay(1/hz);
          g.camera.getWorldDirection(dir);
          if(Math.abs(dir.z+Math.cos(p.yaw))>1e-7 || Math.abs(dir.x)+Math.abs(dir.y)>1e-7)
            throw Error('Stride turned the sight line');
          const contact=p.avatar.rig.gait.contact;
          if(n>.35*hz && contact.time===g.time && !contact.landing) {
            row.contacts++;
            row.worst=Math.min(row.worst,Math.cos(p.bob)*(1-2*contact.foot));
          }
          row.steps++;
          if(!b.onGround) row.air++;
          if(b.landed>3) {
            row.lands++;
            if(p.landDip!==0 || p.stepOff!==0) throw Error('Landing snapped the camera below the floor');
          }
          row.drift=Math.max(row.drift,Math.abs(p.eye.y-b.pos.y-p.eyeH),Math.abs(p.eye.x-b.pos.x));
          row.arm=Math.max(row.arm,Math.abs(model.position.y-y)*hz);
          row.roll=Math.max(row.roll,Math.abs(model.rotation.z-roll)*hz);
          y=model.position.y;roll=model.rotation.z;
        }
        rows.push(row);
      }
    } finally {
      i.down=down;i.release();g.world=map.world=world;enemies.update=ai;
      g.reduceMotion.mode=motion;
      if(g.state==='playing')g.pause();
      g.toMenu();g.setMode(mode);sound.init=init;sound.ready=ready;
    }
    return rows;
  });
  for(const r of rows) {
    assert.ok(r.contacts>=2 && r.worst>.7,JSON.stringify(r));
    if(r.kind==='jump'||r.kind==='reduced') {
      assert.ok(r.air>0 && r.lands===1 && r.arm<.65 && r.drift<=.1,JSON.stringify(r));
      if(r.kind==='reduced') assert.ok(r.arm+r.drift+r.roll<1e-6,JSON.stringify(r));
    } else assert.ok(r.drift<=.006001,JSON.stringify(r));
  }
  return rows;
}

// Use the same physical turn for a pointer and an analog stick.
// Only the display pose is averaged across catch-up steps. The first
// shot of a slow frame must already see the complete pointer movement.
export async function checkTurnSway(page) {
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,p=g.player,w=g.weapons,i=g.input;
    const {mode,sensK}=g,ai=g.enemies.update,fire=w.fireGun,ready=g.sound.ready;
    const invert=i.invertY,motion=g.reduceMotion.mode;
    const rows=[];
    try {
      g.setMode('classic');g.beginLevel(1,'new');g.state='playing';
      g.sensK=1;i.invertY=false;g.sound.ready=false;
      g.enemies.update=()=>{};
      for(const pad of [false,true]) for(const hz of [8,20,30,60,90,120,144,240]) {
        i.release();p.yaw=p.pitch=0;w.resetTransient();p.applyCamera();
        for(let n=0;n<hz;n++) {
          if(pad) { i.pad.turn=.7;i.pad.pitch=.3; }
          else { i.mdx=.7/hz/.0022;i.mdy=.3/hz/.0022; }
          g.advancePlay(1/hz);
        }
        const row={yaw:p.yaw,pitch:p.pitch,x:w.swayX,y:w.swayY};
        i.release();g.advancePlay(.125);g.advancePlay(.125);
        row.rest=w.swayX;
        rows.push(row);
      }
      const still=g.reduceMotion.matches;
      let yawAtFire;
      w.fireGun=()=>{ yawAtFire=p.yaw; };
      p.yaw=0;i.mdx=100;i.firePressed=true;g.advancePlay(.125);
      g.reduceMotion.mode='reduced';w.resetTransient();i.mdx=35;g.advancePlay(1/60);
      return {rows,still,yawAtFire,quiet:w.swayX};
    } finally {
      g.sensK=sensK;i.invertY=invert;g.reduceMotion.mode=motion;
      g.enemies.update=ai;w.fireGun=fire;g.sound.ready=ready;
      g.pause();g.toMenu();g.setMode(mode);
    }
  });
  const ref=result.rows[0];
  for(const row of result.rows) for(const key of Object.keys(ref))
    assert.ok(Math.abs(row[key]-ref[key])<1e-7,key+' '+JSON.stringify(row));
  assert.ok(Math.abs(ref.yaw+.7)<1e-7 && Math.abs(ref.pitch+.3)<1e-7);
  if(!result.still) assert.ok(ref.x<-.005 && ref.y>.002 && Math.abs(ref.rest)<.001);
  assert.ok(Math.abs(result.yawAtFire+.22)<1e-7);
  assert.equal(result.quiet,0);
  return {runs:result.rows.length,ref,yawAtFire:result.yawAtFire};
}

// A held sprint used to carry the camera through the target before the
// knife reached its strike frame. Check normal and diagonal approaches.
export async function checkContact(page) {
  const runs=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,{world,mode}=g,i=g.input,p=g.player,b=p.body;
    const rows=[];
    try {
      for(const type of ['rescue','classic','signal']){
        g.setMode(type);
        g.beginLevel(1,'new');g.state='playing';
        g.world=new world.constructor();
        g.world.addBox(-30,-1,-30,30,0,30,{ground:true});
        const [target]=g.enemies.list;
        for(const e of g.enemies.list) e.body.pos.set(25,0,25);
        target.body.pos.set(0,0,-5);
        target.shield=0;target.hp=100;target.yaw=Math.PI;
        target.animate(0);
        p.shield=0;p.yaw=p.pitch=0;
        b.pos.set(0,0,0);
        g.weapons.select('knife');
        i.keys.add('KeyW');i.keys.add('ShiftLeft');
        for(let k=0;k<30;k++) {
          g.time+=1/30;
          if(k===13) i.firePressed=true;
          p.update(1/30);
          g.weapons.update(1/30);
        }
        const distance=b.pos.distanceTo(target.body.pos);
        i.keys.add('KeyD');
        for(let k=0;k<25;k++) p.update(1/30);
        const clear=b.pos.z< -6 && b.pos.x>1;
        i.keys.clear();
        b.pos.set(0,0,0);b.vel.set(0,0,0);
        if(type==='signal') p.shield=1;
        else target.alive=false;
        i.keys.add('KeyW');i.keys.add('ShiftLeft');
        for(let k=0;k<30;k++) p.update(1/30);
        rows.push({type,distance,clear,pass:b.pos.z< -7,hp:target.hp});
        g.world=world;g.pause();g.toMenu();
      }
      return rows;
    } finally {
      g.world=world;i.release();g.pause();g.toMenu();g.setMode(mode);
    }
  });
  for(const r of runs) {
    assert.ok(r.distance>=.7 && r.distance<.75 && r.clear && r.pass,JSON.stringify(r));
    assert.equal(r.hp,25);
  }
  return runs;
}

// Drive the same frame loop at a synthetic 50 Hz without queuing extra
// animation callbacks. Count draws after transitions, not wall time.
export async function checkIdleRendering(page) {
  const report=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,s=g.ui.showcase,pad=g.input.pad;
    const mode=g.mode,motion=g.reduceMotion.mode,fallback=g.input.fallback;
    const render=g.render, shop=s.render, poll=pad.poll, request=window.requestAnimationFrame;
    let now=performance.now(),draws=0,previews=0,polls=0;
    const tick=n=>{while(n--) g.frame(now+=20);};
    const checks=[];
    const check=(condition,name)=>{
      if(!condition) throw Error('Idle rendering · '+name);
      checks.push(name);
    };
    try {
      g.setMode('classic');
      g.input.fallback=true;
      g.reduceMotion.mode='reduced';
      // Let the real frame loop fill the stock before measuring idle
      // frames. The shop remains usable while that work is pending.
      if (s.needsThumbs) {
        g.beginLevel(1,'new');g.beginPlay();g.openShop();
        for(let i=0;i<300 && s.needsThumbs;i++) await new Promise(requestAnimationFrame);
        if(s.needsThumbs || s.canvas.style.visibility) throw Error('Shop never became visible');
        g.closeShop();g.pause();g.toMenu();
      }
      now=performance.now();
      window.requestAnimationFrame=()=>0;
      pad.poll=()=>polls++;
      g.render=function(){draws++;render.call(this);};
      s.render=function(angle){previews++;shop.call(this,angle);};
      // The key editor only needs the backdrop to be redrawn on demand.
      g.reduceMotion.mode='system';
      tick(5);
      document.querySelector('#start [data-edit-keys]').click();
      const clock=g.clock;
      draws=polls=0;
      tick(30);
      check(g.editor.dialog.open && !draws && polls===30 && g.clock===clock,'edit keys');
      g.resize();tick(10);
      check(draws===1 && g.clock===clock && !g.dirty,'resize behind editor');
      g.editor.dialog.close();tick(5);
      check(g.still || (draws>1 && g.clock>clock),'close editor');
      g.reduceMotion.mode='reduced';
      tick(3);
      for(const win of [false,true]) {
        g.beginLevel(1,'new');g.beginPlay();
        g.advancePlay(.05);tick(1);
        g.openShop();tick(5);
        const model=s.current;
        previews=0;
        tick(30);
        check(!previews && s.time===0,'still shop');
        g.ui.selectShop(model==='frag'?'pistol':'frag');
        tick(30);
        check(previews===1 && s.current!==model && s.models[s.current].visible,'changed item');
        g.closeShop();
        for(let i=0;i<16;i++) g.advancePlay(.05);
        g.endWin=win;g.finish();tick(5);
        const time=g.time,clock=g.clock;
        draws=polls=0;
        tick(50);
        check(!draws && polls===50 && g.clock===clock && g.time===time,'idle '+g.state);
        g.resize();tick(25);
        check(draws===1 && !g.dirty,'resize');
        g.replay.open();tick(5);
        check(g.state==='replay' && !g.replay.playing,'review');
        g.replay.close();tick(25);
        check(draws===2 && g.clock===clock && g.time===time,'restore scene once');
        window.dispatchEvent(new Event('focus'));tick(15);
        check(draws===3 && !g.dirty && g.state===(win?'won':'dead'),'refocus');
        g.toMenu();
      }
      return checks;
    } finally {
      window.requestAnimationFrame=request;
      g.render=render;s.render=shop;pad.poll=poll;
      g.last=-1;
      g.input.fallback=fallback;
      g.reduceMotion.mode=motion;
      g.setMode(mode);
    }
  });
  assert.equal(report.length,17);
  return report;
}
