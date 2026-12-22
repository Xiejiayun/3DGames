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
  const report=await page.evaluate(()=>{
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
      window.requestAnimationFrame=()=>0;
      pad.poll=()=>polls++;
      g.render=function(){draws++;render.call(this);};
      s.render=function(angle){previews++;shop.call(this,angle);};
      g.setMode('classic');
      g.input.fallback=true;
      g.reduceMotion.mode='reduced';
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
  assert.equal(report.length,14);
  return report;
}
