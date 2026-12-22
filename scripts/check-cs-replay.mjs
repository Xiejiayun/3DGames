import assert from 'node:assert/strict';

export async function checkRoundReplay(page) {
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT, prev=g.mode, ai=g.enemies, original=ai.update;
    const replay=g.replay, tape=replay.tape, $=id=>document.getElementById(id);
    const invariant=()=>JSON.stringify([g.stats,g.player.body.pos,g.player.health,g.player.cash,g.weapons.snapshot(),
      g.elapsed,g.time,g.camera.position,g.camera.quaternion,g.map.barrels.map(b=>[b.done,b.col.maxY]),
      ai.list.map(e=>[e.body.pos,e.hp,e.group.position,e.group.quaternion])]);
    g.setMode('classic');
    g.beginLevel(1,'new'); g.state='playing';
    g.ui.hide('start'); g.ui.show('hud');
    const w=g.weapons, p=g.player, foe=ai.list[0];
    const steps=n=>{ for(let i=0;i<n;i++) g.advancePlay(.025); };
    let scoped,hurt;
    try {
      ai.update=()=>{};
      steps(4);
      g.input.firePressed=true; steps(1);
      g.input.fire=false; steps(8);
      foe.damage(20,{zone:'body'});
      g.grenades.spawn('smoke',p.eye.x,p.eye.y,p.eye.z-2,1,0,-3);
      steps(4);
      w.give('sniper'); w.select('sniper'); steps(32);
      g.input.ads=true; steps(24);
      scoped=g.time;
      const source=p.body.pos.clone(); source.x+=5;
      p.takeDamage(20,'bullet',source,'RAVEN','AX-50');
      steps(4); hurt=g.time;
      g.input.ads=false;
      g.input.mdx=50; steps(8);
      p.takeDamage(200,'bullet',source,'RAVEN','AX-50');
      steps(90);
    } finally { ai.update=original; }
    const before=invariant(), map=g.map.scene;
    const feed=g.ui.el.feed.lastElementChild?.textContent;
    const death=g.state;
    $('btn-review').click();
    const entered=g.state==='replay' && !$('replay').hidden && g.ui.el.end.classList.contains('hidden');
    const seek=t=>{
      replay.seek(t-tape.startTime);
      replay.update(performance.now(),'low');
    };
    seek(scoped);
    const world=replay.world;
    const scope=world.camera.fov<30 && +$('replay-lens').style.opacity>.95 && $('replay-aim').hidden;
    seek(hurt);
    const damage=$('replay-event').textContent;
    const direction=!$('replay-dir').hidden;
    const shot=tape.events.find(e=>e.kind==='line');
    seek(shot.time+.001);
    const tracer=world.lines.some(m=>m.visible);
    const copied=world.actors[0]!==foe.group && world.targets.length===tape.nodes.length &&
      world.camera!==g.camera && world.gear!==g.vmScene;
    $('replay-rate').click();
    replay.seek(0); $('replay-play').click();
    replay.update(1000,'low'); replay.update(1500,'low');
    const half=replay.offset;
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    const suspended=!replay.playing;
    $('replay-scrub').value='1';
    $('replay-scrub').dispatchEvent(new Event('input'));
    $('replay-scrub').dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowRight',shiftKey:true,bubbles:true}));
    const step=replay.offset;
    replay.seek(0);
    $('replay-next').click();
    const firstHit=replay.offset;
    $('replay-next').click();
    const secondHit=replay.offset;
    $('replay-prev').click();
    const jumps=firstHit>0 && secondHit>firstHit && replay.offset===firstHit && !replay.playing;
    seek(tape.end);
    const final=$('replay-vitals').textContent;
    const unchanged=before===invariant();
    const marks=$('replay-marks').children.length;
    document.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape'}));
    const returned=g.state===death && !replay.world && map.parent===g.scene && $('replay').hidden &&
      !g.ui.el.end.classList.contains('hidden') && document.activeElement===$('btn-review') && before===invariant();
    $('btn-review').click(); $('replay-back').click();
    const repeated=g.state===death && before===invariant();
    g.toMenu(); g.setMode(prev);
    const reset=!tape.count && !tape.events.length && !tape.roots.length && !tape.frames.length;
    return {entered,death,scope,damage,direction,tracer,copied,half,suspended,step,jumps,final,unchanged,marks,returned,repeated,reset,feed};
  });
  assert.equal(result.death,'dead');
  assert.ok(result.feed.includes('AX-50'));
  assert.match(result.damage,/RAVEN.*20 HP/);
  assert.equal(result.final,'0 HP');
  assert.equal(result.half,.25);
  assert.equal(result.step,1.05);
  assert.ok(result.jumps);
  assert.ok(result.marks>=3);
  for(const key of ['entered','scope','direction','tracer','copied','suspended','unchanged','returned','repeated','reset'])
    assert.ok(result[key],key+': '+JSON.stringify(result));
  return result;
}
