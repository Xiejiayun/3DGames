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
    const sample=(x=0,z=14,end=-15,y=1.6)=>{
      camera.position.set(x,y,z);
      panel.position.z=end;
      const black=draw(0), white=draw(1);
      return {contrast:Math.round((white-black)*100/255),draws:r.info.render.calls-1,
        blocked:grenades.blocks(x,y,z,x,y,end)};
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
      // Only the physics scene contains these walls. Any lost contrast
      // on the other side must therefore come from the smoke itself.
      const check=(name,build,x,y,points)=>{
        const w=grenades.game.world=new g.world.constructor();
        w.addBox(-30,-6,-30,30,0,30,{ground:true});
        build(w);
        grenades.reset();
        grenades.pop({x,y,z:0});
        grenades.update(5);
        for(const quality of ['low','med','high']) {
          smoke.update(grenades.clouds,quality,false);
          results[name+quality]=points.map(([x,y])=>sample(x,10,-10,y));
        }
      };
      check('wall',w=>w.addBox(-.02,0,-12,.02,10,12),-.11,.085,[[-1,1.6],[1,1.6]]);
      const deck=w=>w.addBox(-12,2.6,-12,12,2.68,12);
      check('below',deck,0,.085,[[0,1.6],[0,3.4]]);
      check('above',deck,0,2.765,[[0,4.3],[0,2]]);
      check('door',w=>{
        w.addBox(-.2,0,-12,.2,10,-1);
        w.addBox(-.2,0,1,.2,10,12);
      },-1,.085,[[1,1.6]]);
      check('crate',w=>w.addBox(-.3,0,-12,.3,.8,12),-.6,.085,[[1,1.6]]);
      return results;
    } finally {
      r.setRenderTarget(previous);
      target.dispose(); panel.geometry.dispose(); panel.material.dispose();
      smoke.dispose();
    }
  });
  const clear={contrast:100,draws:0,blocked:false};
  for(const quality of ['low','med','high']) {
    const [outside,inside,edge,beside,front]=report[quality];
    for(const item of [outside,inside,report.late])
      assert.ok(item.blocked && item.contrast<8 && item.draws===1,JSON.stringify({quality,item}));
    assert.ok(!edge.blocked && edge.contrast>25 && edge.contrast<92,JSON.stringify({quality,edge}));
    for(const item of [front,beside,report.early]) assert.ok(!item.blocked && item.contrast>=99,JSON.stringify(item));
    for(const name of ['wall','below','above','door','crate']) {
      const [obscured,visible]=report[name+quality];
      assert.ok(obscured.blocked && obscured.contrast<10 && obscured.draws===1,JSON.stringify({name,quality,obscured}));
      if(visible) assert.ok(!visible.blocked && visible.contrast>=99 && visible.draws===1,JSON.stringify({name,quality,visible}));
    }
  }
  assert.ok(report.overlap.blocked && report.overlap.contrast<5 && report.overlap.draws===2);
  assert.ok(!report.clearing.blocked && report.clearing.contrast>30);
  assert.deepEqual(report.clear,clear);
  assert.deepEqual(report.reset,clear);
  assert.ok(report.warm);
  assert.ok(report.reused);
  report.forecast=await checkSmokeMap(page);
  return report;
}

async function checkSmokeMap(page) {
  return page.evaluate(()=>{
    const g=MIDNIGHT_PORT,ui=g.ui,player=g.player,n=g.grenades,level=g.map;
    const saved={mode:g.mode,world:g.world,init:g.sound.init,ready:g.sound.ready};
    const check=(value,msg)=>{if(!value) throw Error('Smoke map · '+msg);};
    try {
      g.sound.init=()=>{};g.sound.ready=false;
      g.setMode('signal');g.beginLevel(1,'new');g.state='playing';
      const world=g.world=level.world=new saved.world.constructor();
      world.addBox(-70,-2,-70,70,0,70,{ground:true});
      world.addBox(-35,3.9,-34,35,4.5,34);
      player.body.pos.set(0,0,11);player.yaw=0;player.applyCamera();
      const sheet=ui.$('route-sheet'),legend=ui.$('map-smoke'),radar=ui.el.radar;
      const read=canvas=>canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      const paint=()=>{
        ui.drawRadar();ui.renderHelp(0,3);
        check(legend.hidden===!sheet.hasAttribute('aria-describedby'),'stale legend');
        return [read(radar),read(sheet)];
      };
      g.input.keys.add('Tab');ui.update(0);
      // Repeated canvas reads can move the sheet from GPU to CPU.
      // Establish a stable control before comparing the same view.
      paint();paint();
      const blank=paint();
      const changes=()=>paint().map((data,k)=>{
        let count=0;
        for(let i=1;i<data.length;i+=4) if(Math.abs(data[i]-blank[k][i])>28) count++;
        return count;
      });
      check(changes().every(v=>!v),'unstable empty map');
      const [ally]=g.signal.allies,[rival]=g.enemies.list;
      n.spawn('smoke',0,1.6,4,0,5.6,-10,rival);
      n.spawn('smoke',0,6.1,4,0,5.6,-10,ally);
      n.spawn('frag',0,1.6,4,0,5.6,-10,ally);
      const hidden=changes();
      check(legend.hidden && hidden.every(v=>!v),'exposed a rival, different floor or frag');
      n.reset();
      const first=n.spawn('smoke',0,1.6,4,0,5.6,-10,ally);
      const shown=changes(),at=g.rescue.sheetSmoke?.remaining;
      check(!legend.hidden && shown.every(v=>v>120) && at>2.4,'missing squad forecast');
      check(!first.age && !n.clouds.length,'drawing advanced physics');
      n.update(.249);
      n.spawn('smoke',9,1.6,4,0,5.6,-10);
      paint();
      const both=g.rescue.sheetSmoke;
      check(both.count===2 && Math.abs(at-.249-both.remaining)<1e-7,'wrong next arrival');
      n.update(both.remaining);
      paint();
      check(g.rescue.sheetSmoke?.count===1 && Math.abs(first.cloud.r-5.8)<1e-6,'mature smoke still predicted');
      n.update(.251);
      const actual=changes();
      check(legend.hidden && actual.every(v=>v>120),'real smoke should replace hatching');
      n.reset();
      const gone=changes();
      check(legend.hidden && gone.every(v=>!v),'stale marker after reset');
      return {hidden,shown,actual,gone};
    } finally {
      g.input.keys.delete('Tab');
      g.world=level.world=saved.world;
      g.state='paused';g.toMenu();g.setMode(saved.mode);
      g.sound.init=saved.init;g.sound.ready=saved.ready;
    }
  });
}
