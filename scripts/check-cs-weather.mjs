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

// Render the layer alone over a uniform floor colour. The same two real
// boot joints must paint the same tread when seeking in either direction.
export async function checkFootprints(page) {
  const rows=await page.evaluate(async()=>{
    const T=await import('three'),g=MIDNIGHT_PORT,r=g.renderer;
    const scene=new T.Scene(), camera=new T.OrthographicCamera(-.6,.6,.6,-.6,.01,8);
    scene.background=new T.Color(.28,.28,.28);
    camera.up.set(0,0,-1);
    const previous=r.getRenderTarget(), target=new T.WebGLRenderTarget(96,96);
    const live=g.fx.prints.copyTo(scene),copy=live.copyTo(scene);
    const rig=g.chars.rig('Osprey','m4'), gait=rig.gait;
    const b=gait.body={pos:new T.Vector3(),vel:new T.Vector3(),onGround:true,landed:6};
    const capture=()=>{
      const data=new Uint8Array(96*96*4);
      r.clear(); r.render(scene,camera);
      r.readRenderTargetPixels(target,0,0,96,96,data);
      return data;
    };
    const diff=(a,b)=>a.reduce((n,x,i)=>n+Number(Math.abs(x-b[i])>2),0);
    const rows=[];
    try {
      r.setRenderTarget(target);
      for(const map of g.maps) {
        const w=map.world, history=[];
        const ground=b.groundCol=w.cols.find(c=>c.ground);
        const open=map.nav.nodes.find(n=>n.y===0 &&
          !w._query(n.x-.8,n.z-.8,n.x+.8,n.z+.8).some(c=>!c.ground && !c.noRay &&
            c.minX<n.x+.8 && c.maxX>n.x-.8 && c.minZ<n.z+.8 && c.maxZ>n.z-.8));
        if(!ground || !open) throw Error('Outdoor contact area '+map.key);
        live.reset();copy.reset();
        live.onMark=poly=>history.push({time:poly.time,poly});
        const stamp=(x,z)=>{
          b.pos.set(x,0,z);rig.root.position.copy(b.pos);
          gait.pose(0,0,0);
          live.follow({map,time:2,player:{body:b}},gait,0);
        };
        const roof=map.overpasses[0];
        stamp((roof.minX+roof.maxX)/2,(roof.minZ+roof.maxZ)/2);
        if(history.length) throw Error('Tracks under overpass');
        live.reset();
        stamp(open.x,open.z);
        camera.position.set(open.x,1,open.z);camera.lookAt(open.x,0,open.z);
        const blank=capture();
        live.draw(2.16);
        const image=capture(),count=live.mesh.count;
        live.mesh.material.uniforms.still.value=true;
        const reduced=capture();
        live.reset();
        copy.seek(history,10);
        const gone=capture();
        copy.seek(history,2.16);
        const replay=capture();
        copy.seek(history,1.99);
        rows.push({site:map.key,count,ink:diff(reduced,blank),rings:diff(image,reduced),
          mismatch:diff(replay,image),expired:diff(gone,blank),early:diff(capture(),blank)});
      }
    } finally {
      target.dispose();live.dispose();copy.dispose();r.setRenderTarget(previous);
    }
    return rows;
  });
  assert.equal(rows.length,3);
  for(const row of rows) {
    assert.equal(row.count,2);
    assert.ok(row.ink>300 && !row.mismatch && !row.expired && !row.early,JSON.stringify(row));
    assert.ok(row.site==='pier' ? row.rings>100 : !row.rings,JSON.stringify(row));
  }
  return rows;
}
