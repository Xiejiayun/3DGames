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
