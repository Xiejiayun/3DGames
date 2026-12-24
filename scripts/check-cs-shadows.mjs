import assert from 'node:assert/strict';

export async function checkActorShadows(page) {
  const result=await page.evaluate(async()=>{
    const {ReplayWorld}=await import('./assets/cs/replay-world.js');
    const g=MIDNIGHT_PORT, r=g.renderer, s=g.actorShadows, pass=r.shadowMap, mode=g.mode;
    await g.loadMap((g.startIndex+1)%g.maps.length);
    g.setQuality('med');
    g.setMode('signal');
    g.beginLevel(1,'new'); g.state='paused';
    g.camera.position.set(0,1.6,0);
    g.camera.lookAt(0,1.6,-10);
    const [near,far,behind]=g.enemies.list, [ally,hidden]=g.signal.allies;
    const guest=g.rescue.people[0].actor.root;
    g.rescue.group.visible=guest.visible=true;
    g.rescue.people[1].actor.root.visible=false;
    guest.position.set(0,0,-6);
    near.group.position.set(0,0,-4);
    ally.group.position.set(1,0,-5);
    far.group.position.set(0,0,-32);
    behind.group.position.set(0,0,10);
    hidden.group.visible=false;

    const casters=root=>{
      let n=0;
      root.traverse(m=>{ if(m.isMesh && m.castShadow) n++; });
      return n;
    };
    const inspect=(quality='med')=>{
      s.begin(g,quality);
      try {
        return [pass.needsUpdate,casters(near.group)>0,casters(ally.group)>0,casters(guest)>0,
          casters(far.group)>0,casters(behind.group)>0,casters(hidden.group)>0,near.blob.castShadow,near.beam.castShadow];
      } finally { s.end(); pass.needsUpdate=false; }
    };
    const med=inspect();
    g.time+=.005;
    const throttled=inspect();
    pass.needsUpdate=true;
    const forced=inspect();
    g.time+=.05;
    const high=inspect('high');
    const rates=[];
    for(const [quality,ratio] of [['high',1],['med',1],['high',.82],['med',.7]]) {
      g.pr=g.maxPr*ratio; pass.needsUpdate=true;
      inspect(quality);
      let draws=0;
      for(let i=0;i<144;i++) { g.time+=1/144; if(inspect(quality)[0]) draws++; }
      rates.push(draws);
    }
    g.pr=g.maxPr;
    inspect(); g.time=0;
    const rewind=inspect();
    g.rescue.group.visible=near.group.visible=ally.group.visible=false;
    const clear=inspect(),quiet=inspect();
    const hero=g.player.avatar.update(0).root, pos=hero.position.clone();
    hero.position.copy(g.camera.position);
    hero.position.y-=1.6;
    const views=[];
    let colorCalls=0,depthCalls=0;
    hero.traverse(m=>{
      if(!m.isMesh) return;
      views.push([m,m.intersectsFrustum,m.frustumCulled,m.onBeforeRender,m.onBeforeShadow]);
      m.onBeforeRender=()=>colorCalls++;
      m.onBeforeShadow=()=>depthCalls++;
    });
    const restored=()=>!hero.parent && !s.masked.length && !casters(hero) &&
      views.every(([m,test,cull])=>m.intersectsFrustum===test && m.frustumCulled===cull);
    g.render();
    const onlyDepth=!colorCalls && depthCalls>0 && restored();
    const idle=[];
    for(let i=0;i<6;i++) {
      g.time+=.05;
      hero.position.x+=.002;
      idle.push(inspect()[0]);
    }
    g.time+=.05;
    hero.rotation.y+=.08;
    const turned=inspect()[0];
    pass.needsUpdate=true;
    const rebuilt=inspect()[0];
    for(const [m,,,color,depth] of views) {
      m.onBeforeRender=color;
      m.onBeforeShadow=depth;
    }
    near.group.visible=true;
    const original=r.render, interrupt=new Error('interrupted world draw');
    let started=false;
    try {
      r.render=()=>{ started=casters(near.group)>0 && casters(hero)>0 && hero.parent===g.scene; throw interrupt; };
      g.render();
    } catch(e) { if(e!==interrupt) throw e; }
    finally { r.render=original; }
    const recovered=started && restored() && !casters(near.group) && !s.changed.length;
    hero.position.copy(pos);
    g.player.avatar.update(0);
    g.render();
    // A replay starts with a new scene but the same casters and lights.
    // Its first shadow pass should reuse the live depth programs.
    const depth=()=>r.info.programs.filter(p=>p.cacheKey.startsWith('depth,'));
    const live=new Set(depth()), tape=g.replay.tape;
    tape.record(g,true);
    const review=new ReplayWorld(g,tape);
    try {
      review.render(0,'med');
      if(!live.size || depth().some(p=>!live.has(p))) throw Error('Cold replay shadow shader');
    } finally { review.close(); }
    const sun=s.shadow, target=sun.map;
    g.activateMap((g.startIndex+1)%g.maps.length);
    const shared=!!target && sun.map===null && s.shadow.map===target && pass.needsUpdate;
    g.setQuality('low');
    const low=!s.shadow.map && !pass.enabled && !inspect()[0];
    g.toMenu(); g.setMode(mode);
    return {med,throttled,forced,high,rates,rewind,clear,quiet,onlyDepth,idle,turned,rebuilt,recovered,shared,low};
  });
  const med=[true,true,true,true,false,false,false,false,false], off=med.map(()=>false);
  for(const key of ['med','forced','rewind']) assert.deepEqual(result[key],med,key);
  assert.deepEqual(result.high,[true,true,true,true,true,false,false,false,false]);
  assert.deepEqual(result.rates,[60,24,15,0]);
  assert.deepEqual(result.clear,[true,...off.slice(1)]);
  for(const key of ['throttled','quiet']) assert.deepEqual(result[key],off,key);
  assert.deepEqual(result.idle,[false,false,false,false,true,false]);
  for(const key of ['onlyDepth','turned','rebuilt','recovered','shared','low']) assert.ok(result[key],key);
  return result;
}

// Hold the eye above the floor so it can see both sides of the panel.
// The light remains visible to the observer throughout.
export async function checkFlashShadows(page) {
  const report=await page.evaluate(async()=>{
    const T=await import('three'),g=MIDNIGHT_PORT,r=g.renderer,shadows=g.flashShadows;
    const scene=new T.Scene(),camera=new T.OrthographicCamera(-4,4,4,-4,.01,20);
    camera.position.y=8;camera.up.set(0,0,-1);camera.lookAt(0,0,0);
    const floor=new T.Mesh(new T.PlaneGeometry(10,10),new T.MeshStandardMaterial({roughness:1}));
    floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor);
    const lamps=shadows.sources.map(l=>l.clone());
    for(const lamp of lamps) {
      lamp.position.set(-1.3,1.5,0);
      lamp.visible=true;lamp.intensity=0;scene.add(lamp);
    }
    const w=new g.world.constructor();
    w.addBox(-6,-1,-6,6,0,6,{ground:true});
    const panel=w.addBox(-.02,0,-5,.02,3,5);
    const target=new T.WebGLRenderTarget(128,128),data=new Uint8Array(128*128*4);
    const prior=r.getRenderTarget(),clear=r.getClearColor(new T.Color()),alpha=r.getClearAlpha();
    const previous=shadows.solid.onBeforeShadow;
    let passes=0;
    const samples=[];
    const draw=()=>{
      const dirty=r.shadowMap.needsUpdate;
      shadows.update(r,w,null,lamps);
      if(r.shadowMap.needsUpdate!==dirty) throw Error('Flash changed sun update flag');
      r.clear();r.render(scene,camera);
      r.readRenderTargetPixels(target,0,0,128,128,data);
      const at=x=>data[4*(64*128+64+x)];
      return [at(-16),at(16)];
    };
    try {
      shadows.solid.onBeforeShadow=()=>passes++;
      for(const quality of ['med','high']) {
        g.setQuality(quality);
        r.setRenderTarget(target);r.setClearColor(0,1);
        for(const [i,lamp] of lamps.entries()) {
          lamp.intensity=i?140:240;
          panel.noRay=true;
          const open=draw();
          panel.noRay=false;panel.maxY=3;
          const wall=draw();
          panel.maxY=.9;
          const before=draw();
          panel.maxY=.42;
          const after=draw();
          const count=passes;
          camera.position.y+=.1;lamp.intensity*=.9;
          draw();
          if(passes!==count) throw Error('Redrew a fading stationary flash');
          lamp.position.z+=.1;
          draw();
          if(passes!==count+6) throw Error('Moving lamp missed a cube face');
          samples.push({quality,slot:i,open,wall,before,after});
          lamp.intensity=0;
        }
        r.setRenderTarget(prior);
      }
      return {samples,passes};
    } finally {
      shadows.solid.onBeforeShadow=previous;
      r.setRenderTarget(prior);r.setClearColor(clear,alpha);
      target.dispose();floor.geometry.dispose();floor.material.dispose();
      g.setQuality('low');g.dirty=true;
      if(shadows.slots.some(s=>s.lamp.shadow.map)) throw Error('Flash cube not released');
    }
  });
  assert.equal(report.samples.length,6);
  for(const {open,wall,before,after} of report.samples) {
    assert.ok(open[0]>50 && open[1]>50,JSON.stringify(report));
    assert.deepEqual(wall,[open[0],0]);
    assert.deepEqual(before,wall);
    assert.deepEqual(after,open);
  }
  return report;
}
