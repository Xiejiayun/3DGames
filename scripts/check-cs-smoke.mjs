import assert from 'node:assert/strict';

// Measure transmitted contrast, independent of smoke colour, by alternating
// a black and a white panel behind exactly the same set of smoke layers.
export async function checkSmoke(page) {
  const report=await page.evaluate(async()=>{
    const T=await import('three'), g=MIDNIGHT_PORT, r=g.renderer;
    const scene=new T.Scene(), camera=new T.PerspectiveCamera(62,1,.07,100);
    const grenades=new g.grenades.constructor({scene,map:g.map,reduceMotion:g.reduceMotion,sound:{smokeHiss(){}}});
    const target=new T.WebGLRenderTarget(96,96), previous=r.getRenderTarget();
    const panel=new T.Mesh(new T.PlaneGeometry(80,80),new T.MeshBasicMaterial({toneMapped:false}));
    scene.add(panel);
    const data=new Uint8Array(4*4*4);
    const draw=white=>{
      panel.material.color.setScalar(white);
      r.clear(); r.render(scene,camera);
      r.readRenderTargetPixels(target,46,46,4,4,data);
      let sum=0;
      for(let i=0;i<data.length;i+=4) sum+=data[i+1];
      return sum/16;
    };
    const sample=(x=0,z=14,end=-15)=>{
      camera.position.set(x,1.6,z);
      panel.position.z=end;
      const black=draw(0), white=draw(1);
      return {contrast:Math.round((white-black)*100/255),draws:r.info.render.calls-1,
        blocked:grenades.blocks(x,1.6,z,x,1.6,end)};
    };
    const results={}, smoke=grenades.smoke;
    try {
      const lazy=!smoke.noise && !smoke.pool.length;
      smoke.prepare(r,camera,'low');
      const until=performance.now()+3000;
      while(smoke.queued && performance.now()<until) await new Promise(requestAnimationFrame);
      const prepared=smoke.pool[0];
      results.warm=lazy && !!smoke.noise && !!prepared && !prepared.visible;
      r.setRenderTarget(target);
      grenades.pop({x:0,y:0,z:0});
      grenades.update(.5); results.early=sample();
      grenades.update(7.5);
      for(const quality of ['low','med','high']) {
        grenades.smoke.update(grenades.clouds,quality,false);
        results[quality]=[sample(),sample(0,0),sample(0,-4),sample(6.6),sample(0,14,6.1)];
      }
      grenades.update(7); results.late=sample();
      grenades.update(2); results.clearing=sample();
      grenades.update(1.1); results.clear=sample();
      const pool=grenades.smoke.pool;
      const first=pool[0];
      grenades.pop({x:0,y:0,z:0}); grenades.pop({x:1,y:0,z:1});
      grenades.update(5); results.overlap=sample();
      grenades.reset(); results.reset=sample();
      results.reused=prepared===first && first===pool[0] && pool.length===2;
      return results;
    } finally {
      r.setRenderTarget(previous);
      target.dispose(); panel.geometry.dispose(); panel.material.dispose();
      for(const geo of grenades.smoke.geometries.values()) geo.dispose();
      for(const mesh of grenades.smoke.pool) mesh.material.dispose();
      grenades.smoke.noise?.dispose();
    }
  });
  const clear={contrast:100,draws:0,blocked:false};
  for(const quality of ['low','med','high']) {
    const [outside,inside,edge,beside,front]=report[quality];
    for(const item of [outside,inside,report.late])
      assert.ok(item.blocked && item.contrast<8 && item.draws===1,JSON.stringify({quality,item}));
    assert.ok(!edge.blocked && edge.contrast>25 && edge.contrast<92,JSON.stringify({quality,edge}));
    for(const item of [front,beside,report.early]) assert.ok(!item.blocked && item.contrast>=99,JSON.stringify(item));
  }
  assert.ok(report.overlap.blocked && report.overlap.contrast<5 && report.overlap.draws===2);
  assert.ok(!report.clearing.blocked && report.clearing.contrast>30);
  assert.deepEqual(report.clear,clear);
  assert.deepEqual(report.reset,clear);
  assert.ok(report.warm);
  assert.ok(report.reused);
  return report;
}
