import assert from 'node:assert/strict';

export async function checkActorShadows(page) {
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT, r=g.renderer, s=g.actorShadows, pass=r.shadowMap, mode=g.mode;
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
    near.group.visible=true;
    const original=r.render, interrupt=new Error('interrupted world draw');
    let started=false;
    try {
      r.render=()=>{ started=casters(near.group)>0; throw interrupt; };
      g.render();
    } catch(e) { if(e!==interrupt) throw e; }
    finally { r.render=original; }
    const recovered=started && !casters(near.group) && !s.changed.length;
    g.render();
    const sun=s.shadow, target=sun.map;
    g.activateMap((g.startIndex+1)%g.maps.length);
    const shared=!!target && sun.map===null && s.shadow.map===target && pass.needsUpdate;
    g.setQuality('low');
    const low=!s.shadow.map && !pass.enabled && !inspect()[0];
    g.toMenu(); g.setMode(mode);
    return {med,throttled,forced,high,rates,rewind,clear,quiet,recovered,shared,low};
  });
  const med=[true,true,true,true,false,false,false,false,false], off=med.map(()=>false);
  for(const key of ['med','forced','rewind']) assert.deepEqual(result[key],med,key);
  assert.deepEqual(result.high,[true,true,true,true,true,false,false,false,false]);
  assert.deepEqual(result.rates,[60,24,15,0]);
  assert.deepEqual(result.clear,[true,...off.slice(1)]);
  for(const key of ['throttled','quiet']) assert.deepEqual(result[key],off,key);
  for(const key of ['recovered','shared','low']) assert.ok(result[key],key);
  return result;
}
