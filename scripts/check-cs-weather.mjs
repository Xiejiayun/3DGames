import assert from 'node:assert/strict';

export async function checkWeather(page) {
  await page.emulateMedia({reducedMotion:'no-preference'});
  const results=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT, rain=g.fx.rain, results=[];
    g.setQuality('med');
    for(let index=0;index<3;index++) {
      g.activateMap(index);
      const m=g.map, w=g.world;
      const cover=w.cols.filter(c=>c.minY>2 && !c.noRay)
        .sort((a,b)=>(b.maxX-b.minX)*(b.maxZ-b.minZ)-(a.maxX-a.minX)*(a.maxZ-a.minZ))[0];
      const x=(cover.minX+cover.maxX)*.5,z=(cover.minZ+cover.maxZ)*.5;
      g.camera.position.set(x,1.62,z);
      let checked=0,below=0,rings=0;
      for(let j=0;j<30;j++) {
        m.animateWeather?.(1/30,j/30);
        g.fx.updateRain(1/30);
        const positions=index===0 ? rain.coords : m.weather.geometry.attributes.position.array;
        const drift=m.weather?.position.x || 0;
        for(let k=0;k<positions.length;k+=3) {
          const h=w.skySurface(positions[k]+drift,positions[k+2]);
          if(h>.5) checked++;
          if(positions[k+1]<h-.001) below++;
        }
        rings=Math.max(rings,rain.circles.count);
      }
      const ground=w.cols.find(c=>c.ground);
      const open=m.nav.nodes.find(p=>p.y<.1 && w.skySurface(p.x,p.z)===0);
      const surface=m.footMaterial({pos:open,groundCol:ground});
      const under=m.footMaterial({pos:{x,y:0,z},groundCol:ground});
      results.push({map:m.key,checked,below,rings,surface,under});
    }
    g.dirty=true;
    return results;
  });
  assert.deepEqual(results.map(r=>r.surface),['wet','concrete','snow']);
  assert.deepEqual(results.map(r=>r.under),['concrete','concrete','metal']);
  for(const entry of results) {
    assert.ok(entry.checked>100 && !entry.below,JSON.stringify(entry));
    if(entry.map==='pier') assert.ok(entry.rings>0 && entry.rings<=72);
    else assert.equal(entry.rings,0);
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>MIDNIGHT_PORT.reduceMotion.matches && !MIDNIGHT_PORT.map.weather.visible);
  assert.equal(await page.evaluate(()=>{
    const g=MIDNIGHT_PORT;
    g.activateMap(0);
    return g.fx.rainLines.visible || g.fx.rain.circles.visible;
  }),false);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(()=>MIDNIGHT_PORT.fx.rainLines.visible);
  assert.equal(await page.evaluate(()=>{
    const g=MIDNIGHT_PORT;
    g.setQuality('low');
    return g.fx.rainLines.visible || g.fx.rain.circles.visible;
  }),false);
  return results;
}
