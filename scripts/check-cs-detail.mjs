import assert from 'node:assert/strict';

export async function checkActorDetail(page) {
  const result=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT, mode=g.mode, detail=g.actorDetail, r=g.renderer;
    g.setMode('classic');
    g.beginLevel(6,'new');
    g.state='paused'; g.dirty=false;
    g.camera.position.set(0,1.6,0);
    g.camera.lookAt(0,1.6,-35);
    const [near,far]=g.enemies.list;
    near.group.position.set(0,0,-2);
    far.body.pos.set(0,0,-35);
    far.yaw=0; far.animate(0);
    const originals=new Map();
    for(const actor of g.enemies.list) actor.group.traverse(m=>{
      if(m.isMesh) originals.set(m,m.geometry);
    });
    const restored=()=>[...originals].every(([m,geo])=>geo===m.geometry);
    g.render();
    const start=performance.now();
    while(detail.pending.size && performance.now()-start<15000)
      await new Promise(resolve=>setTimeout(resolve,20));

    // Count triangles on the actual draw. Check that the cheaper index uses
    // the original vertices and that no proxy survives into collision code.
    const inspect=enemy=>{
      let full=0,drawn=0;
      for(const m of enemy.rig.damageParts) {
        const geo=originals.get(m), active=m.geometry;
        full+=geo.index.count/3; drawn+=active.index.count/3;
        if(active.attributes.position!==geo.attributes.position) throw Error('Copied vertex data');
      }
      return {full,drawn};
    };
    const render=r.render;
    let close,distant;
    r.render=function(scene,camera) {
      if(scene===g.scene) { close=inspect(near); distant=inspect(far); }
      return render.call(this,scene,camera);
    };
    try { g.render(); } finally { r.render=render; }
    const ok=restored() && !detail.worker && !detail.pending.size;
    // Fire after the merged rifle has already been simplified. A
    // moving bolt shares the buffer, but owns the final triangles.
    const {poseAction}=await import('./assets/cs/weapon-action.js');
    const {gun,support}=far.rig,bolt=gun.bolt;
    poseAction(bolt,support.parts,1);
    detail.begin(g,'low');detail.end();
    const opening=performance.now();
    while(detail.pending.size && performance.now()-opening<15000)
      await new Promise(resolve=>setTimeout(resolve,20));
    let separate=false;
    try {
      detail.begin(g,'low');
      const body=gun.geometry.index;
      separate=bolt.geometry===bolt.ranges.moving && bolt.visible && !!body &&
        body.array.every(n=>n<bolt.ranges.moving.drawRange.start);
    } finally { detail.end(); }
    const moving=separate && gun.geometry===bolt.ranges.body;
    poseAction(bolt,support.parts,0);
    detail.begin(g,'low');detail.end();
    const assembled=!bolt.visible && restored();
    const head=g.enemies.raycast(0,1.65,-41,0,0,1,12,[far])?.zone;
    g.weapons.ads=1;
    detail.begin(g,'low'); const scoped=restored(); detail.end();
    g.weapons.ads=0;
    // Simulate a denied worker, as on a restricted browser. The independent
    // instance may disable LOD but must leave normal drawing intact.
    const blocked=new detail.constructor(), OriginalWorker=window.Worker;
    try {
      window.Worker=class { constructor() { throw Error('No workers'); } };
      blocked.begin(g,'low');
    } finally { blocked.end(); window.Worker=OriginalWorker; }
    const fallback=!blocked.enabled && !blocked.pending.size && restored();
    const interrupted=new Error('interrupted draw');
    let swapped=false;
    try {
      r.render=()=>{ swapped=!restored(); throw interrupted; };
      g.render();
    } catch(error) { if(error!==interrupted) throw error; }
    finally { r.render=render; }
    const recovered=swapped && restored();
    // Finish zoomed, then seek between the unzoomed and zoomed poses.
    // The camera, actors and choice of detail must come from the recording.
    const replay=g.replay;
    g.state='playing';
    for(let i=0;i<=15;i++) {
      g.time=i/20;
      g.weapons.ads=i>=8 ? 1 : 0;
      replay.tape.record(g);
    }
    g.finish();replay.open();replay.play(false);
    const display=replay.world;
    const clones=bot=>bot.rig.damageParts.map(mesh=>[display.targets[replay.tape.nodes.indexOf(mesh)],mesh.geometry]);
    const front=clones(near),back=clones(far);
    const full=pairs=>pairs.every(([mesh,geometry])=>mesh.geometry===geometry);
    const statuses=[];
    let fail=false;
    r.render=function(scene,camera) {
      if(scene===display.scene) {
        statuses.push([full(front),full(back),restored()]);
        if(fail) throw interrupted;
      }
      return render.call(this,scene,camera);
    };
    try {
      for(const time of [.1,.6,.1]) {
        fail=statuses.length===2;
        display.render(time,'low',replay.orbit);
      }
    } catch(error) { if(error!==interrupted || !fail) throw error; }
    finally { r.render=render; }
    const clean=full(front) && full(back) && restored() && !detail.swapped.length;
    replay.close();
    g.toMenu();
    if(g.enemies._hit.enemy!==null) throw Error('Previous hit target still held in lobby');
    g.setMode(mode);
    return {close,distant,ok,head,scoped,fallback,recovered,statuses,clean,moving,assembled};
  });
  assert.equal(result.close.drawn,result.close.full);
  assert.ok(result.distant.drawn>0 && result.distant.drawn<result.distant.full*.5,JSON.stringify(result));
  assert.equal(result.head,'head');
  assert.deepEqual(result.statuses,[[true,false,true],[true,true,true],[true,false,true]]);
  for(const key of ['ok','scoped','fallback','recovered','clean','moving','assembled']) assert.ok(result[key],key);
  return result;
}
