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
    let scoped,hurt,throwAt,brassAtShot;
    const toss=[];
    try {
      ai.update=()=>{};
      steps(4);
      g.input.firePressed=true; steps(1);
      brassAtShot=w.cases.mesh.instanceMatrix.array.slice(0,16);
      g.input.fire=false; steps(8);
      foe.damage(20,{zone:'body'});
      throwAt=g.time;
      for(const kind of ['keydown','keyup']) document.dispatchEvent(new KeyboardEvent(kind,{code:'KeyV'}));
      steps(4);
      w.give('sniper');w.select('sniper');
      for(let n=0;n<32;n++) {
        steps(1);
        const smoke=g.grenades.list.find(item=>item.type==='smoke');
        if(smoke) toss.push({time:g.time,p:smoke.mesh.position.clone(),q:smoke.mesh.quaternion.clone()});
      }
      g.input.ads=true; steps(24);
      scoped=g.time;
      const source=p.body.pos.clone(); source.x+=5;
      p.takeDamage(20,'bullet',source,'RAVEN','AX-50',foe);
      steps(4); hurt=g.time;
      g.input.ads=false;
      g.input.mdx=50; steps(8);
      p.takeDamage(200,'bullet',source,'RAVEN','AX-50',ai.list[1]);
      steps(90);
    } finally { ai.update=original; }
    const before=invariant(), map=g.map.scene;
    const feed=g.ui.el.feed.lastElementChild?.textContent;
    const death=g.state;
    $('btn-review').click();
    const entered=g.state==='replay' && !$('replay').hidden && g.ui.el.end.classList.contains('hidden');
    const audioButton=$('replay-audio'), wasMuted=g.sound.muted;
    if(wasMuted) audioButton.click();
    const seek=t=>{
      replay.seek(t-tape.startTime);
      replay.update(performance.now(),'low');
    };
    seek(throwAt+.075);
    const world=replay.world;
    const clone=node=>world.targets[tape.nodes.indexOf(node)];
    const smoke=w.models.smoke, finger=smoke.digits[0];
    const held=clone(smoke.group).visible && smoke.item.every(n=>clone(n).visible) &&
      clone(p.avatar.rig.gear.smoke.gun).visible && !world.items.smoke.some(n=>n.visible) &&
      clone(finger.node).quaternion.angleTo(finger.closed)<.001;
    if(toss.length<20) throw Error('short throw recording');
    const arm=p.avatar.rig.throwArm, item=clone(p.avatar.rig.gear.smoke.gun);
    for(const at of [throwAt+.1,toss[0].time-.001,throwAt+.075]) {
      world.showHazards(tape.sample(at-tape.startTime,world.targets));
      const grip=clone(arm.forearm).localToWorld(arm.grip.clone());
      if(!item.visible || !clone(arm.forearm).visible || clone(arm.ready).visible ||
          item.getWorldPosition(grip.clone()).distanceTo(grip)>1e-5 || world.items.smoke.some(m=>m.visible))
        throw Error('Replay hand lost the canister at '+at);
    }
    seek(throwAt+.225);
    const released=clone(smoke.group).visible && smoke.item.every(n=>!clone(n).visible) &&
      !clone(p.avatar.rig.gear.smoke.gun).visible && world.items.smoke.filter(n=>n.visible).length===1 &&
      clone(finger.node).quaternion.angleTo(finger.open)<.001;
    if(!held || !released) throw Error('Replay grenade handoff '+JSON.stringify({held,released}));
    for(const {time,p,q} of toss.reverse()) {
      world.showHazards(tape.sample(time-tape.startTime,world.targets));
      const shell=world.items.smoke.find(o=>o.visible);
      if(!shell || clone(smoke.group).visible && smoke.item.some(n=>clone(n).visible) ||
         shell.position.distanceTo(p)>1e-6 || shell.quaternion.angleTo(q)>1e-6)
        throw Error('smoke flight at '+time);
    }
    seek(scoped);
    const scope=world.camera.fov<30 && +$('replay-lens').style.opacity>.95 && $('replay-aim').hidden;
    const point=replay.offset, eye=world.camera.position.clone(), angle=world.camera.quaternion.clone();
    const pressV=()=>document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyV'}));
    pressV();
    replay.update(1,'low');
    // A spawn can have cover right behind it. Turn towards an open side.
    for(let i=1;i<8 && !world.following;i++) {
      replay.orbit.yaw=i*Math.PI/4;
      seek(scoped);
    }
    const hero=world.hero;
    const sniper=world.targets[tape.nodes.indexOf(p.avatar.rig.gear.sniper.gun)];
    const follow=world.following && hero!==tape.hero && hero.visible && sniper.visible &&
      $('replay-view').getAttribute('aria-pressed')==='true' && world.view!==world.camera &&
      world.view.position.distanceTo(world.chase.anchor)>=.99 &&
      Number($('replay-lens').style.opacity)===0 && $('replay-aim').hidden &&
      world.camera.position.equals(eye) && world.camera.quaternion.equals(angle) &&
      point===replay.offset && !replay.playing;
    $('replay-view').click(); replay.update(2,'low');
    const firstPerson=!hero.visible && world.view===world.camera && replay.offset===point &&
      +$('replay-lens').style.opacity>.95 && $('replay-view').getAttribute('aria-pressed')==='false';
    seek(hurt);
    const damage=$('replay-event').textContent;
    const direction=!$('replay-dir').hidden;
    const bearing=$('replay-dir').style.transform;
    pressV(); replay.orbit.yaw=Math.PI*.5;
    seek(hurt);
    const relative=!world.following || bearing!==$('replay-dir').style.transform;
    pressV();
    document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyR'}));
    replay.update(2,'low');
    const follows=slot=>world.following && replay.orbit.shooter===slot && world.hero.visible &&
      world.chase.anchor.distanceTo(world.actors[slot].position)<1.51 &&
      !world.chase.blocked(world.view.position,.13,0);
    const opponent=follows(0) && $('replay-dir').hidden && $('replay-site').textContent.includes('AX-50') &&
      $('replay-rival').getAttribute('aria-pressed')==='true' && $('replay-view').getAttribute('aria-pressed')==='false';
    const tracked=world.view.position.clone();
    seek(hurt+.35);
    const pinned=follows(0);
    seek(hurt);replay.jump(1);replay.update(3,'low');
    const switched=follows(1);
    replay.jump(-1);replay.update(4,'low');
    const rewind=follows(0) && world.view.position.distanceTo(tracked)<.001;
    $('replay-rival').click();seek(hurt);
    if(!opponent || !pinned || !switched || !rewind || replay.orbit.enabled || $('replay-dir').hidden)
      throw Error('Attacker replay '+JSON.stringify({opponent,pinned,switched,rewind}));
    const shot=tape.events.find(e=>e.kind==='line');
    const cue=tape.sounds.find(e=>e.kind==='shot' && e.local);
    const synced=cue?.time===shot.time && tape.sounds.some(e=>e.kind==='hurt');
    const brass=world.brass.mesh;
    seek(shot.time);
    const ejected=brass.count===1 && brass.geometry===w.cases.mesh.geometry &&
      brass.instanceMatrix!==w.cases.mesh.instanceMatrix &&
      brassAtShot.every((v,k)=>Math.abs(v-brass.instanceMatrix.array[k])<1e-6) &&
      tape.sounds.some(e=>e.kind==='shell' && !e.local && e.time>shot.time);
    seek(shot.time-.001);
    const cleared=!brass.visible && !brass.count;
    seek(shot.time+.001);
    const tracer=world.lines.some(m=>m.visible);
    pressV();
    for(let i=0;i<8;i++) {
      replay.orbit.yaw=i*Math.PI/4; seek(shot.time+.001);
      if(world.following) break;
    }
    const muzzle=world.following && world.blasts.some(m=>m.visible && m.position.distanceTo(shot.barrel)<.001);
    pressV();
    const copied=world.actors[0]!==foe.group && world.targets.length===tape.nodes.length &&
      world.camera!==g.camera && world.gear!==g.vmScene;
    $('replay-rate').click();
    replay.seek(0); $('replay-play').click();
    const listener=JSON.stringify(g.sound.listener);
    const shotOffset=cue.time-tape.startTime;
    // Simulate an expensive first draw. A stalled callback must not jump
    // over the first shot, and later callbacks still follow the half-speed clock.
    replay.update(150,'low');
    replay.update(1050,'low');
    if(Math.abs(replay.offset-.025)>1e-7 || replay.audio.channel) throw Error('Skipped replay opening');
    replay.update(1000+2000*(shotOffset-.04),'low');
    const waiting=!replay.audio.channel && replay.offset<shotOffset;
    replay.update(1000+2000*(shotOffset+.01),'low');
    replay.update(1500,'low');
    const playingSound=waiting && replay.audio.channel && replay.audio.channel.master!==g.sound.master &&
      listener===JSON.stringify(g.sound.listener);
    document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyM'}));
    const muted=audioButton.getAttribute('aria-pressed')==='true' && !replay.audio.channel && g.sound.muted;
    audioButton.click();
    const restored=audioButton.getAttribute('aria-pressed')==='false' && !g.sound.muted;
    if(wasMuted) audioButton.click();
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
    pressV();
    seek(tape.end);
    const fallen=world.hero.rotation.x>1.4;
    const final=$('replay-vitals').textContent;
    const unchanged=before===invariant();
    const marks=$('replay-marks').children.length;
    document.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape'}));
    const returned=g.state===death && !replay.world && map.parent===g.scene && $('replay').hidden &&
      !g.ui.el.end.classList.contains('hidden') && document.activeElement===$('btn-review') && before===invariant();
    const tab=shiftKey=>document.dispatchEvent(new KeyboardEvent('keydown',{code:'Tab',shiftKey,cancelable:true}));
    tab(true);
    const wrapped=document.activeElement===$('btn-end-menu');
    tab(false);
    const dialog=wrapped && document.activeElement===$('btn-review');
    $('btn-review').click();
    const resetView=!replay.orbit.enabled && replay.orbit.yaw===0 && !replay.drag && !$('replay').classList.contains('following');
    $('replay-back').click();
    const repeated=g.state===death && before===invariant();
    g.toMenu(); g.setMode(prev);
    const reset=!tape.count && !tape.sounds.length && !replay.audio.channel && !tape.events.length && !tape.roots.length && !tape.frames.length;
    return {entered,death,scope,follow,firstPerson,relative,fallen,resetView,damage,direction,tracer,muzzle,copied,
      ejected,cleared,synced,playingSound,muted,restored,half,suspended,step,jumps,final,unchanged,marks,returned,dialog,repeated,reset,feed};
  });
  assert.equal(result.death,'dead');
  assert.ok(result.dialog,'Tab navigation stays in results on return from replay');
  assert.ok(result.feed.includes('AX-50'));
  assert.match(result.damage,/RAVEN.*20 HP/);
  assert.equal(result.final,'0 HP');
  assert.equal(result.half,.25);
  assert.equal(result.step,1.05);
  assert.ok(result.jumps);
  assert.ok(result.marks>=3);
  for(const key of ['entered','scope','follow','firstPerson','relative','fallen','resetView','direction',
      'ejected','cleared','synced','playingSound','muted','restored','tracer','muzzle','copied','suspended','unchanged','returned','repeated','reset'])
    assert.ok(result[key],key+': '+JSON.stringify(result));
  return result;
}

export async function checkCloseShot(page) {
  const data=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,w=g.weapons,p=g.player,i=g.input,r=g.replay;
    const ai=g.enemies,{mode}=g,motion=g.reduceMotion.mode,update=ai.update;
    const frame=()=>g.advancePlay(.025);
    try {
      g.setMode('classic');g.beginLevel(1,'new');g.state='playing';
      g.ui.hide('start');g.ui.show('hud');
      p.yaw=0;p.pitch=-.42;
      const foe=ai.list[0];
      foe.body.pos.copy(p.body.pos);foe.body.pos.z-=.725;foe.yaw=Math.PI;foe.animate(0);
      ai.update=()=>{};
      for(let k=0;k<30;k++) frame();
      const eye=g.camera.position.clone();
      i.firePressed=true;frame();
      const line=r.tape.events.find(e=>e.kind==='line');
      const distance=(x,y,z)=>Math.hypot(x-eye.x,y-eye.y,z-eye.z);
      const range=distance(line.bx,line.by,line.bz);
      const clear=range-Math.max(distance(line.ax,line.ay,line.az),eye.distanceTo(line.barrel));
      const viewFlash=w.vmFlash.intensity,flash=w.worldFlash.intensity;
      const sprite=w.models[w.current].flash,angle=sprite.material.rotation,origin=w.vmFlash.position.clone();
      for(let k=0;k<24;k++) frame();
      // A later shot may move and rotate the shared flash before a seek.
      w.vmFlash.position.x+=.3;
      sprite.material.rotation+=.7;
      g.finish();r.open();
      const light=()=>{
        r.seek(line.time-r.track.startTime+.001);
        r.update(performance.now(),'low');
        const lamp=r.world.muzzle;
        const origin=r.world.following?line.barrel:{x:line.ax,y:line.ay,z:line.az};
        if(lamp.position.distanceTo(origin)>1e-6 || !r.world.lines.some(m=>m.visible))
          throw Error('close tracer origin');
        return lamp.intensity;
      };
      const lit=r.tape.frames.find(f=>f?.flashT>0);
      if(!lit) throw Error('missing flash sample');
      r.seek(lit.time-r.track.startTime);
      r.update(performance.now(),'low');
      const saved=r.world.targets[r.tape.nodes.indexOf(sprite)];
      if(!saved.visible || saved.material===sprite.material || saved.material.rotation!==angle ||
         r.world.flash.position.distanceTo(origin)>1e-6 || sprite.material.rotation!==angle+.7)
        throw Error('first person flash used end-of-round material');
      for(const age of [.025,.051,.012,0]) {
        r.seek(line.time-r.track.startTime+age);
        r.update(performance.now(),'low');
        const k=Math.max(0,1-age/.05);
        if(Math.abs(r.world.muzzle.intensity-flash*k*k)>.0001 ||
           Math.abs(r.world.flash.intensity-viewFlash*k)>.0001)
          throw Error('first-person flash duration '+age);
      }
      const first=light();
      r.view(true);
      let follow;
      for(let k=0;k<8;k++) {
        r.orbit.yaw=k*Math.PI/4;
        follow=light();
        if(r.world.following) break;
      }
      if(!r.world.following) throw Error('close follow');
      g.reduceMotion.mode='reduced';
      const reduced=light();
      return {hits:g.stats.hits,range,clear,flash,first,follow,reduced};
    } finally {
      g.reduceMotion.mode=motion;ai.update=update;r.close();
      g.pause();g.toMenu();g.setMode(mode);
    }
  });
  assert.ok(data.hits===1 && data.range<.9 && data.clear>=.03,JSON.stringify(data));
  for(const value of [data.flash,data.first,data.follow]) assert.ok(value>0 && value<30,JSON.stringify(data));
  assert.ok(data.reduced<=data.follow,JSON.stringify(data));
  return data;
}

// A held trigger can fire part way through a slow frame. Compare the
// slide and hand positions with what was visible at each recorded step.
export async function checkPlayerActions(page) {
  return page.evaluate(()=>{
    const g=MIDNIGHT_PORT,p=g.player,w=g.weapons,i=g.input,t=g.replay.tape;
    const {mode,faction,sound}=g,{ready,init}=sound,{fallback}=i;
    const result={shots:0,slides:0,holds:0,clicks:0,seeks:0};
    try {
      sound.ready=false;sound.init=()=>{};i.fallback=true;g.setMode('classic');
      for(const [id,kind,hz] of [['ar','burst',20],['pistol','last',30],['sniper','cycle',60],
        ['sniper','stow',25],['sniper','smoke',60]]) {
        const check=(ok,note)=>{if(!ok) throw Error([id,kind,hz,note].join(' · '))};
        g.setFaction('ct');g.beginLevel(1,'new');g.state='playing';g.arrival=20;
        i.release();w.give('sniper');w.current=id;w.resetTransient();w.autoSelect=null;
        if(kind==='last') w.inv.pistol.mag=1;
        p.yaw=1.5;p.pitch=.26;p.applyCamera();p.avatar.update(0);
        t.start(g);t.record(g);
        const model=w.models[id],field=p.avatar.rig.gear[id].gun;
        const rig=p.avatar.rig,arm=rig.boltArm;
        const frames=[],dt=1/hz;
        let start=0,changed=false,shots=0;
        for(let n=1;n<=2.6*hz;n++) {
          if(n===Math.ceil(.2*hz)) {i.firePressed=true;i.fire=kind==='burst';}
          if(n/hz>.85)i.fire=false;
          if(start && !changed && g.time-start>.39) {
            changed=true;
            if(kind==='stow')w.select('pistol');
            if(kind==='smoke')w.throwNade('smoke');
          }
          p.yaw+=.7*dt;g.step(dt,dt,0,0);
          check(+arm.upper.visible + arm.ready.visible + rig.throwArm.upper.visible===1 &&
            arm.lower.visible===arm.upper.visible && arm.lower.visible===rig.damageParts.includes(arm.lower) &&
            arm.ready.visible===rig.damageParts.includes(arm.ready),'extra or missing sleeve');
          if(g.stats.shots>shots) {shots=g.stats.shots;start||=g.time;}
          if(w.current!==id || w.showingThrow) continue;
          const z=field.bolt.position.z;
          check(Math.abs(model.bolt.position.z-z)<1e-6,'field and view differ');
          if(kind==='last' && n/hz>.45 && n/hz<1.2) {
            check(z===model.def.boltTravel,'early slide release');
            result.holds++;
          }
          frames.push([g.time,z,w.actionTime,arm.lower.visible]);
        }
        t.record(g,true);
        const clicks=t.sounds.filter(s=>s.kind==='bolt');
        check(clicks.length===(id!=='sniper'?0:kind==='stow'?1:3),'interrupted sound');
        check(shots>=(kind==='burst'?6:1),'missing shot');
        result.shots+=shots;result.clicks+=clicks.length;
        const targets=[];
        for(const root of t.roots)root.clone().traverse(node=>targets.push(node));
        const copy=node=>targets[t.nodes.indexOf(node)];
        for(const [time,z,phase,cycling] of frames.reverse()) {
          t.sample(time-t.startTime,targets,{coverAt:()=>g.world});
          check(Math.abs(copy(model.bolt).position.z-z)<1e-5 &&
            Math.abs(copy(field.bolt).position.z-z)<1e-5,'seek at '+time);
          result.seeks++;
          if(z>0)result.slides++;
          if(id==='sniper') check(copy(arm.lower).visible===cycling && copy(arm.ready).visible!==cycling,
            'wrong grip at '+time);
          if(id!=='sniper' || phase<.3 || phase>.8)continue;
          const right=copy(model.rh),bolt=copy(model.bolt);
          const handle=bolt.localToWorld(p.eye.clone().set(.066,-.01,.045));
          check(right.localToWorld(model.grip.clone()).distanceTo(handle)<1e-5,'lost handle');
          const fieldKnob=copy(field.bolt).localToWorld(p.eye.clone().set(.066,-.01,.045));
          const glove=copy(arm.lower).localToWorld(p.eye.clone().set(.044,-.096,-.281));
          check(cycling && glove.distanceTo(fieldKnob)<1e-5,'lost handle in follow view');
        }
        g.state='paused';g.toMenu();
      }
    } finally {
      if(g.state!=='menu'){g.state='paused';g.toMenu();}
      i.release();i.fallback=fallback;g.setMode(mode);g.setFaction(faction);
      sound.ready=ready;sound.init=init;
    }
    return result;
  });
}

// Actors fire between the regular 20 Hz poses. A fast turn should not
// leave the freshly ejected case hanging beside the weapon in slow motion.
export async function checkFieldCases(page) {
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,{mode,world,map,player:p,fx,replay:r,sound}=g;
    const field=fx.fieldCases,t=r.tape,motion=g.reduceMotion.mode;
    const {ready,init}=sound;
    const check=(ok,key)=>{if(!ok)throw Error('Field cases · '+key)};
    const report=[];
    try {
      sound.ready=false;sound.init=()=>{};
      for(const test of ['classic','signal']) {
        g.setMode(test);g.beginLevel(5,'new');g.state='playing';
        g.ui.hide('start');g.ui.show('hud');g.reduceMotion.mode='full';
        const floor=g.world=map.world=new world.constructor();
        floor.addBox(-80,-1,-80,80,0,80,{ground:true,mat:'metal'});
        const shooters=test==='classic' ? [g.enemies.list[0],g.enemies.list.find(e=>e.role==='sniper')]
          : [g.signal.allies[0],g.enemies.list[0]];
        check(shooters.every(Boolean) && !field.mesh.count && field.pending.length===0,'new round');
        for(const e of [...g.enemies.list,...g.signal.allies]) e.alive=shooters.includes(e);
        for(const [i,e] of shooters.entries()) {
          e.body.pos.set(-3+i*4,0,-3);e.body.vel.set(1.4,0,0);e.body.onGround=true;
          e.aim.set(e.body.pos.x,1.4,-50);e.target={body:{pos:e.aim}};e.sightShift=0;
          Object.assign(e,{yaw:0,mag:4,burst:3,shield:0,aimK:1,kneelK:0,seeT:2,react:0,sees:true});
        }
        p.body.pos.set(5,0,4);p.applyCamera();p.avatar.update(0);
        const releases=[],live=field.mesh;
        for(let n=0;n<=120;n++) {
          g.time=n/60;
          for(const e of shooters) {
            if(n===5) test==='classic' ? e.shoot() : g.signal.squad.shoot(e);
            e.yaw=Math.sin(n*.31)*.44;
            e.body.pos.x+=1.4/60;
            e.animate(1/60);
          }
          fx.update(n?1/60:0);t.record(g);
          for(const e of shooters) if(n===(e.role==='sniper'?35:5)) {
            const at=e.rig.gun.localToWorld(e.aim.clone().fromArray(e.rig.support.parts.eject));
            const i=releases.length;
            const pos=at.clone().fromArray(live.instanceMatrix.array,i*16+12);
            check(live.count>i && pos.distanceTo(at)<.00001,'live port');
            const {gun,support}=e.rig;
            if(e.role==='sniper') {
              const {ready,upper,lower}=e.rig.boltArm;
              check(!ready.visible && upper.visible && lower.visible && e.rig.damageParts.includes(lower) &&
                !e.rig.damageParts.includes(ready),'guard grip at ejection');
            }
            check(gun.bolt.visible && gun.geometry===gun.bolt.ranges.body &&
              Math.abs(gun.bolt.position.z-support.parts.boltTravel)<1e-6,'closed during live ejection');
            releases.push({i,e,time:g.time,at});
          }
        }
        check(!g.weapons.cases.mesh.count && live.count===2,'independent pool');
        const cues=t.sounds.filter(s=>s.kind==='shell');
        check(cues.length===2 && cues.every(s=>!s.local && s.amount<=.55),'single quiet contact');
        const clicks=t.sounds.filter(s=>s.kind==='bolt');
        check(clicks.length===(test==='classic' ? 3 : 0),'field action beats');
        g.finish();r.open();r.play(false);
        const {world:scene}=r,mesh=scene.fieldCases.mesh;
        check(mesh.geometry===g.weapons.cases.mesh.geometry && mesh.material===live.material &&
          mesh.instanceMatrix!==live.instanceMatrix,'shared model');
        const seek=time=>{r.seek(time);r.update(performance.now(),'low')};
        for(const {e,i,time,at} of releases.slice().reverse()) {
          const gun=scene.targets[t.nodes.indexOf(e.rig.gun)];
          const bolt=scene.targets[t.nodes.indexOf(e.rig.gun.bolt)];
          const step=()=> {
            seek(time);
            const origin=gun.localToWorld(at.clone().fromArray(e.rig.support.parts.eject));
            const pos=at.clone().fromArray(mesh.instanceMatrix.array,i*16+12);
            check(bolt.visible && gun.geometry===bolt.ranges.body &&
              Math.abs(bolt.position.z-e.rig.support.parts.boltTravel)<1e-6,'closed during replay ejection');
            check(mesh.visible && mesh.count>i && pos.distanceTo(origin)<.00001 &&
              pos.distanceTo(at)<.00001,'replayed port');
          };
          step();r.view(true);step();r.view(false);
          seek(time-.0001);
          check(mesh.count===releases.filter(x=>x.time<time).length,'early case');
          if(e.role==='sniper') {
            for(const cue of clicks.slice().reverse()) {
              seek(cue.time);
              const soundPoint=bolt.localToWorld(at.clone().set(.066,-.01,.045));
              check(!cue.local && soundPoint.distanceTo(cue)<.00002,'click left the handle');
              const sleeve=e.rig.boltArm;
              const glove=scene.targets[t.nodes.indexOf(sleeve.lower)];
              const palm=glove.localToWorld(at.clone().set(.044,-.096,-.281));
              check(glove.visible && palm.distanceTo(soundPoint)<1e-5,'guard hand left the bolt');
            }
            seek(time+.31);
          } else {
            check(!bolt.visible,'fired before trigger');
            seek(time+.064);
          }
          check(!bolt.visible && gun.geometry===bolt.ranges.whole,'did not close · '+e.role);
          if(e.role==='sniper') {
            seek(time+.51);
            const {ready,lower}=e.rig.boltArm;
            check(scene.targets[t.nodes.indexOf(ready)].visible && !scene.targets[t.nodes.indexOf(lower)].visible,
              'guard did not return to the grip');
          }
        }
        g.reduceMotion.mode='reduced';seek(1.5);
        check(!mesh.visible && !mesh.count,'reduced motion');
        g.reduceMotion.mode='full';seek(1.5);
        check(mesh.visible && mesh.count===2 && !scene.brass.mesh.count,'restored');
        let disposed=false;
        mesh.addEventListener('dispose',()=>{disposed=true});
        r.close();check(disposed && live.count===2,'closed');
        report.push({test,launches:releases.length,contacts:cues.length,clicks:clicks.length});
        g.world=map.world=world;g.state='paused';g.toMenu();
      }
    } finally {
      if(g.state==='replay')r.close();
      g.world=map.world=world;g.reduceMotion.mode=motion;
      if(g.state!=='menu'){g.state='paused';g.toMenu()}
      g.setMode(mode);sound.init=init;sound.ready=ready;
    }
    return report;
  });
  assert.equal(result.length,2);
  return result;
}

export async function checkMuzzleReplay(page) {
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,{mode,world,map,player:p,fx,replay:r}=g;
    const motion=g.reduceMotion.mode,visible=fx.lights.map(s=>s.light.visible);
    try {
      g.setMode('classic');g.beginLevel(1,'new');g.state='playing';
      g.ui.hide('start');g.ui.show('hud');
      g.reduceMotion.mode='full';
      const w=g.world=map.world=new world.constructor();
      w.addBox(-1.2,0,-3,-1,3,1);
      p.body.pos.set(0,0,0);p.yaw=p.pitch=0;p.applyCamera();p.avatar.update(0);
      // Exercise the same pool even when the browser suite starts on low.
      for(const {light} of fx.lights) light.visible=true;
      let live;
      for(let n=0;n<=23;n++) {
        g.time=n/20;
        g.weapons.flashT=0;
        if(n===6 || n===12) {
          Object.assign(g.weapons,{flashT:.05,flashPower:240,flashPeak:200});
          if(n===12) g.grenades.clouds.push({x:0,cy:1.5,z:-2,r:2,age:1});
          fx.tracer(-2,1.5,-1,-8,1.5,-1,0xff9864);
          fx.tracer(0,1.5,-4,8,1.5,-4,0x8edfff);
          fx.tracer(.1,1.45,-.4,.1,1.45,-12,0xffe2a8,.028,{x:.2,y:1.4,z:-.6});
          fx.tracer(0,1.5,-3,0,1.5,-6,0xffe2a8,.016,null,3);
        }
        if(n===14) g.grenades.clouds.length=0;
        r.tape.record(g);
        g.time+=.02;
        fx.update(.02);
        if(n===6) live=fx.lights.filter(s=>s.t>0).map(s=>s.light.intensity);
      }
      g.finish();r.open();r.play(false);
      const scene=r.world;
      const sample=(time,quality='med')=>{
        scene.render(time,quality,r.orbit);
        const active=scene.lights.filter(s=>s.light.visible && s.light.intensity>0);
        const halos=scene.blasts.filter(s=>s.visible);
        return {power:active.map(s=>s.light.intensity),colors:halos.map(s=>s.material.color.getHex()),
          hero:scene.muzzle.intensity>0?scene.muzzle.position.x:null};
      };
      const open=sample(.32),smoke=sample(.62),low=sample(.32,'low'),expired=sample(.4);
      g.reduceMotion.mode='reduced';
      const dim=sample(.32);
      g.reduceMotion.mode='full';r.view(true);
      const follow=sample(.32);
      r.orbit.yaw=-.4;
      const corner=sample(.32);
      r.view(false);
      const before=sample(.29),rewound=sample(.32);
      return {live,open,smoke,low,expired,dim,follow,corner,before,rewound};
    } finally {
      g.reduceMotion.mode=motion;r.close();
      g.world=map.world=world;g.pause();g.toMenu();g.setMode(mode);
      fx.lights.forEach((s,i)=>s.light.visible=visible[i]);
    }
  });
  const {live,open,smoke,low,expired,dim,follow,corner,before,rewound}=result;
  assert.equal(live.length,1);
  assert.deepEqual(open.colors,[0x8edfff]);
  assert.equal(open.hero,.1);
  assert.ok(Math.abs(open.power[0]-live[0])<.001,JSON.stringify(result));
  assert.ok(smoke.power[0]<open.power[0]*.01 && dim.power[0]<open.power[0]*.2);
  assert.deepEqual(low,{...open,power:[]});
  assert.deepEqual(expired,{power:[],colors:[],hero:null});
  assert.deepEqual(before,expired);
  assert.equal(follow.hero,.2);
  assert.equal(follow.colors.length,2);
  assert.ok(corner.colors.includes(0xff9864) && corner.power.length===2,JSON.stringify(result));
  assert.deepEqual(rewound,open);
  return result;
}

export async function checkBlastReplay(page) {
  const data=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,p=g.player,r=g.replay,tape=r.tape;
    const {mode,world,map}=g,motion=g.reduceMotion.mode;
    try {
      g.setMode('classic');g.beginLevel(1,'new');g.state='playing';
      g.ui.hide('start');g.ui.show('hud');
      // The first blast is visible to the camera. A wall to its left
      // hides the second until the shoulder camera orbits past the edge.
      const w=g.world=map.world=new world.constructor();
      w.addBox(-1.2,0,-3,-1,3,1);
      w.addBox(-10,-1,-10,10,0,10,{ground:true});
      p.body.pos.set(0,0,0);p.yaw=p.pitch=0;p.applyCamera();p.avatar.update(0);
      const geometry=layer=>{
        const count=layer.embers.geometry.instanceCount,points=layer.embers.geometry.attributes.center;
        const data=[count,layer.front.count,layer.volumes.pool.filter(m=>m.visible).length];
        for(let j=0;j<count;j++) data.push(points.getX(j),points.getY(j),points.getZ(j));
        data.push(...layer.front.points.array.subarray(0,layer.front.count*3));
        return data;
      };
      const frames=[];
      for(let i=0;i<=84;i++){
        g.time=i/20;
        if(i===6) {
          g.fx.explosion(0,.1,-2);
          g.fx.explosion(-2,.1,-1);
        }
        if(i===8) g.grenades.clouds.push({x:0,cy:.9,z:-1,r:2,age:1});
        if(i===10) g.grenades.clouds.length=0;
        g.fx.update(.05);
        if(i%4===0 || i===6) frames.push([g.time,geometry(g.fx.detonations)]);
        tape.record(g);
      }
      g.finish();r.open();
      const layer=r.world.surfaces.detonations;
      const sample=time=>{
        r.seek(time);r.update(performance.now(),'low');
        return layer.volumes.pool.filter(m=>m.visible).map(m=>m.material.uniforms.burn.value.x).filter(v=>v>0);
      };
      let sparks=0,puffs=0;
      for(const [time,values] of frames.reverse()) {
        sample(time);
        const result=geometry(layer);
        if(values.length!==result.length || !values.every((v,j)=>result[j]===v)) throw Error('Explosion changed at '+time);
        sparks+=values[0];puffs+=values[2];
      }
      if(sparks<100 || puffs<30 || layer.embers.visible || layer.front.mesh.visible) throw Error('Incomplete blast replay');
      g.reduceMotion.mode='system';
      const normal=sample(.32);
      g.reduceMotion.mode='reduced';
      const soft=sample(.32),smoke=sample(.42),expired=sample(1.04),rewound=sample(.32);
      if(layer.front.mesh.visible || g.fx.detonations.embers.visible) throw Error('Reduced motion or live buffer');
      r.view(true);
      const behind=sample(.32);
      // Rotate left far enough to clear the wall's back corner.
      r.orbit.yaw=-.4;
      const orbit=sample(.32);
      return {normal,soft,smoke,expired,rewound,behind,orbit,following:r.world.following};
    } finally {
      g.reduceMotion.mode=motion;r.close();
      g.world=map.world=world;g.pause();g.toMenu();g.setMode(mode);
    }
  });
  assert.equal(data.normal.length,1);
  assert.equal(data.soft.length,1);
  assert.ok(data.soft[0]>0 && data.soft[0]<.15 && data.soft[0]<=data.normal[0]);
  assert.ok(data.smoke[0]<data.soft[0]*.25);
  assert.deepEqual(data.expired,[]);
  assert.deepEqual(data.rewound,data.soft);
  assert.equal(data.behind.length,1);
  assert.ok(data.following && data.orbit.length===2,JSON.stringify(data));
  return data;
}

export async function checkFuseReplay(page) {
  const result=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,p=g.player,r=g.replay,tape=r.tape;
    const {mode}=g,site=g.map.key,motion=g.reduceMotion.mode;
    g.setMode('classic');
    await g.setSite('pier');
    const map=g.map,drums=map.drums,d=drums[0],{x,z,col}=d,world=g.world;
    try {
      g.beginLevel(1,'new');g.state='playing';g.ui.hide('start');g.ui.show('hud');
      const w=g.world=map.world=new world.constructor();
      d.col=w.addBox(x-.3,0,z-.3,x+.3,.9,z+.3);
      d.col.drum=d;
      // This isolated collision world has a single barrel. The real
      // district has a second one within the chain reaction radius.
      map.drums=[d];
      // A low wall covers the crouched body against the frag. The drum
      // itself must not count as cover, including after it has collapsed.
      w.addBox(x+2.7,0,z+2,x+2.8,.72,z+4);
      p.body.pos.set(x,0,z+3);p.yaw=p.pitch=0;p.shield=10;
      const frag=g.grenades.spawn('frag',x+5.5,.1,z+3,0,0,0);
      frag.rest=true;frag.fuse=.32;
      const smoke=g.grenades.spawn('smoke',x-5,.1,z+3,0,0,0);
      smoke.rest=true;
      map.hitDrum(d,1);
      const dust=layer=>{
        const {instanceCount,attributes:{axis}}=layer.dust.geometry;
        return instanceCount ? Math.hypot(axis.getX(0),axis.getY(0)) : 0;
      };
      const widths=[];
      for(let n=0;n<=44;n++){
        g.time=n/40;
        if(n===6) p.crouch();
        if(n===10) g.fx.impact(x,.78,z+.3,0,0,1,{mat:'metal'},false);
        if(n===12) map.hitDrum(d,90);
        p.applyCamera();p.avatar.update(0);
        if(n) { g.grenades.update(.025);map.tick(.025);g.fx.update(.025); }
        widths.push(dust(g.fx.fragments));
        tape.record(g);
      }
      g.finish();
      const live=[d.done,d.col.maxY,d.fuse,smoke.mesh.position.toArray()];
      r.open();r.play(false);
      const sample=time=>{
        r.seek(time);r.update(performance.now(),'low');
        const slots=[...document.querySelectorAll('#replay-inds .ni.on')];
        const flags=cls=>slots.find(e=>e.classList.contains('drum')===cls)?.classList;
        const frag=flags(false),drum=flags(true),rw=r.world;
        if(dust(rw.surfaces.fragments)!==widths[Math.round(time*40)]) throw Error('Wrong drum clearance at '+time);
        return {n:slots.length,shield:frag?.contains('covered'),open:drum && !drum.contains('covered'),
          hot:drum?.contains('hot'),burn:rw.flames.some(m=>m.visible),lamp:rw.lamps[0]?.visible,
          frag:!!rw.items.frag[0]?.visible,smoke:!!rw.items.smoke[0]?.visible,mask:rw.drums};
      };
      const first=sample(.1),low=sample(.2),early=sample(.30);
      const fragHit=sample(.325),drumHit=sample(.425),cold=sample(1.05);
      const rewind=sample(.1);
      g.reduceMotion.mode='reduced';
      const dim=sample(.15);
      r.view(true);
      const follow=sample(.2),following=r.world.following;
      r.close();
      return {first,low,early,fragHit,drumHit,cold,rewind,dim,follow,following,live,
        after:[d.done,d.col.maxY,d.fuse,smoke.mesh.position.toArray()],
        leftover:document.querySelectorAll('#replay-inds .ni.on').length};
    } finally {
      g.reduceMotion.mode=motion;r.close();d.col=col;map.drums=drums;
      g.world=map.world=world;g.pause();g.toMenu();g.setMode(mode);await g.setSite(site);
    }
  });
  const {first,low,early,fragHit,drumHit,cold,rewind,dim,follow}=result;
  assert.ok(first.n===2 && first.open && !first.shield && first.burn && first.frag && first.smoke,JSON.stringify(result));
  assert.ok(low.shield && low.open && !low.hot && early.hot);
  assert.ok(fragHit.n===1 && !fragHit.frag && fragHit.smoke && !fragHit.mask);
  assert.ok(drumHit.n===0 && drumHit.mask && !cold.burn);
  assert.deepEqual(rewind,first);
  assert.ok(dim.lamp && result.following && !follow.n && follow.burn);
  assert.deepEqual(result.live,result.after);
  assert.equal(result.leftover,0);
  result.chain=await checkDrumChain(page);
  return result;
}

// Run both directions on the actual pier. Use the clock from the map tick
// so the second fuse cannot lose time because of its order in the array.
async function checkDrumChain(page) {
  const rows=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,p=g.player,r=g.replay,t=r.tape,mode=g.mode,site=g.map.key;
    const rows=[];
    const thrown=async()=>{
      const {fitGrenade}=await import('./assets/cs/grenade-pose.js');
      const {THROW}=await import('./assets/cs/throw-pose.js');
      const world=new g.world.constructor();
      world.addBox(-.3,0,-.3,.3,.9,.3,{round:true});
      for(const kind of ['frag','smoke']) {
        const mesh=g.kit.flightMesh(kind),body=mesh.payload;
        mesh.scale.setScalar(THROW.scale);
        const a=body.geometry.attributes.position,parts=body.geometry.userData.contacts;
        if(parts.reduce((x,y)=>x+y,0)!==a.array.length) throw Error('Incomplete throwable parts');
        for(let i=0;i<24;i++) {
          const t=i*Math.PI/12;
          mesh.position.set(.385*Math.cos(t),.45,.385*Math.sin(t));
          mesh.rotation.set(i*.3,i*.4,.21*i);
          fitGrenade(mesh,world,.085,kind==='smoke');
          mesh.updateMatrixWorld(true);
          const point=mesh.position.clone();
          let gap=Infinity;
          for(let j=0;j<a.count;j++) {
            point.fromBufferAttribute(a,j).applyMatrix4(body.matrixWorld);
            gap=Math.min(gap,Math.hypot(point.x,point.z)-.3);
          }
          if(gap<0 || gap>.009) throw Error(kind+' contact gap '+gap);
        }
      }
    };
    const models=mask=>{
      const {barrels,drumArt:art}=g.map,seen=new Set(),matrix=art.matrix.clone();
      const close=(a,b)=>Math.abs(a-b)<1e-5;
      for(const mesh of art.meshes) {
        if(mesh.visible!==(mesh.count>0)) throw Error('Unexpected barrel batch visibility');
        mesh.geometry.computeBoundingBox();
        const bounds=mesh.geometry.boundingBox;
        if(!close(bounds.min.y,0)) throw Error('Barrel below ground');
        for(let i=0;i<mesh.count;i++) {
          mesh.getMatrixAt(i,matrix);
          const e=matrix.elements;
          const b=barrels.find(item=>close(item.x,e[12]) && close(item.z,e[14]));
          if(!b || seen.has(b.i) || !close(e[13],0)) throw Error('Misplaced or duplicate barrel');
          seen.add(b.i);
          const down=b.hot && !!(mask & (1<<b.i)),height=down ? .42 : .9;
          const shape=down ? art.spent : b.hot ? art.fuel : art.store;
          if(mesh!==shape || !close(bounds.max.y,height)) throw Error('Wrong barrel model');
          art.cover.getMatrixAt(b.i,matrix);
          if(!close(e[5],height) || !close(e[13],height*.5) || !close(e[12],b.x) || !close(e[14],b.z))
            throw Error('Wrong barrel shadow');
        }
      }
      if(seen.size!==barrels.length) throw Error('Missing barrel');
    };
    try {
      g.setMode('classic');await g.setSite('pier');
      await thrown();
      for(const source of [0,1]){
        g.beginLevel(1,'new');g.state='playing';g.ui.hide('start');g.ui.show('hud');
        models(0);
        const d=g.map.drums[source],other=g.map.drums[1-source];
        p.body.pos.set(-12,0,-22.5);p.shield=10;p.applyCamera();p.avatar.update(0);
        let first,second,armed;
        for(let i=0;i<=40;i++){
          if(i===8) g.map.hitDrum(d,100);
          g.time=i*.025;
          if(i) {g.map.tick(.025);g.fx.update(.025);}
          if(d.done && !first){first=g.time;armed=other.fuse;}
          if(other.done && !second)second=g.time;
          if(first===g.time || second===g.time) models(second ? 3 : 1<<source);
          t.record(g);
        }
        g.finish();r.open();r.play(false);
        const read=time=>{
          r.seek(time-t.startTime);r.update(performance.now(),'low');
          models(r.world.drums);
          return [r.world.drums,r.world.burning[0]?.fuse??0,
            !!document.querySelector('#replay-inds .ni.on.drum.hot')];
        };
        const live=read(first),clear=read(second),rewind=read(first);
        rows.push({first,second,armed,live,clear,rewind});
        r.close();models(3);g.toMenu();
      }
      return rows;
    } finally {
      if(g.state==='replay') r.close();
      if(g.state==='playing') g.pause();
      if(g.state!=='menu') g.toMenu();
      g.setMode(mode);await g.setSite(site);
    }
  });
  for(const [i,row] of rows.entries()){
    assert.equal(row.armed,.14);
    assert.ok(Math.abs(row.second-row.first-.15)<1e-6);
    assert.deepEqual(row.live,[1<<i,.14,true]);
    assert.deepEqual(row.clear,[3,0,false]);
    assert.deepEqual(row.rewind,row.live);
  }
  return rows;
}

export async function checkSignalReplay(page) {
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,m=g.signal,r=g.replay,t=r.tape,{mode}=g;
    const $=id=>document.getElementById(id),tr=g.translate;
    const check=(ok,message)=>{if(!ok) throw Error('Beacon replay · '+message);};
    try {
      g.setMode('signal');g.beginLevel(1,'new');g.state='playing';
      g.ui.hide('start');g.ui.show('hud');
      const round=m.round,enemy=g.enemies.list[0],live={};
      const progress={}, read=(prefix,mesh)=>[
        $(prefix+'-home').style.getPropertyValue('--earned'),
        $(prefix+'-away').style.getPropertyValue('--earned'),
        $(prefix+'-score').classList.contains('overtime'),
        // Length changes along the local Z axis of each perimeter mark.
        Math.round(Array.from({length:mesh.count},(_,i)=>{
          const a=mesh.instanceMatrix.array,j=i*16+8;
          return Math.hypot(a[j],a[j+2]);
        }).reduce((a,b)=>a+b,0)/mesh.count*100),
      ];
      const look={},shield=m.field.shields[m.squad.actors.indexOf(enemy)];
      // A shoulder view can look at the back of the light. It may hide
      // the glare, but should retain its intensity when seeking back.
      const fades=([ring,guard,light])=>[ring,guard,light].map(o=>o.visible || o===light ? Math.round(o.material.opacity*1000) : null);
      // Tie regulation, interrupt a 1.95s hold and give rivals the next
      // two seconds. Save an exchange spanning the A-to-B changeover.
      t.record(g);
      for(let n=1;n<=2480;n++) {
        const leg=round.leg,home=n<=210 || (n>2400 && n<=2440);
        const away=(n>800 && n<=1015) || n>=2440;
        round.advance(.05,home,away,home);
        g.time=n/20;
        if(leg!==round.leg) m.field.place(m.point,round.leg);
        enemy.shield=(n%6)*.05;
        enemy.glare.material.opacity=.3+.1*(n%4);
        m.field.update(m);
        if(n===782 || n===831) t.event(g.time,'kill',{name:'TEST',value:80});
        if(n===2420 || n===2440) t.event(g.time,'hurt',{name:enemy.name,value:16,hp:75,weapon:'AX-50',shooter:0,opponent:enemy.idx});
        t.record(g);
        if([799,800,810,820,2399,2400,2439,2440,2479,2480].includes(n)) {
          m.showHud(g.ui);
          look[n]=fades([m.field.ticks,shield,enemy.glare]);
          progress[n]=read('signal',m.field.ticks);
          live[n]=[$('signal-home').textContent,$('signal-time').textContent,$('signal-away').textContent,
            round.owner==='neutral'?tr('review.neutral'):$('obj-task').textContent];
        }
      }
      check(progress[799].join()==='50%,0%,false,100','fraction before rotation');
      check(progress[810].join()==='50%,50%,false,'+(g.reduceMotion.matches?100:65),'both teams hold half a point');
      check(progress[2399].join()==='50%,70%,false,100' && progress[2400][2],'stale regulation score');
      const final=JSON.stringify(round);
      g.sound.beacon('away');
      g.finish();r.open();r.play(false);
      check(t.highlight && t.highlight.startTime<40 && t.highlight.end>40,'missing rotation');
      const sign=r.world.targets[t.nodes.indexOf(m.field.sign)];
      const copies=[m.field.ticks,shield,enemy.glare].map(o=>r.world.targets[t.nodes.indexOf(o)]);
      const seek=n=>{
        r.switchTrack(n<1000);
        r.seek(n/20-r.track.startTime);
        r.update(performance.now(),'low');
        const actual=['replay-home','replay-clock','replay-away','replay-owner'].map(id=>$(id).textContent);
        check(!$('replay-score').hidden && JSON.stringify(actual)===JSON.stringify(live[n]),n+' '+actual);
        check(read('replay',copies[0]).join()===progress[n].join(),'progress on replay '+n);
        check(read('signal',m.field.ticks).join()===progress[2480].join(),'mutated final score or ring');
        const leg=n<800?0:n<1000?1:2;
        check(sign.position.distanceTo(m.beacons[leg])<.001,'ring on wrong beacon');
        check(JSON.stringify(fades(copies))===JSON.stringify(look[n]),'wrong ring, shield or light at '+n);
        if(!r.world.following) check(copies[2].visible,'lost the front-facing lamp');
        check(JSON.stringify(fades([m.field.ticks,shield,enemy.glare]))===JSON.stringify(look[2480]),'changed live material');
        if(!r.orbit.enabled) check($('replay-site').textContent===g.zone(m.beacons[leg]),'zone');
      };
      const marker=(n,key,step=1)=>{
        r.jump(step);
        r.update(performance.now(),'low');
        check(Math.abs(r.offset+r.track.startTime-n/20)<1e-6,'jump to '+n);
        const e=r.track.events.find(e=>e.time===n/20 && e.key===key);
        check(e && $('replay-event').textContent===tr(key,e),'wrong label '+key);
        check($('replay-event').dataset.objective==='true','flag colour');
        const readout=r.scrub.getAttribute('aria-valuetext');
        check(readout.includes(tr(key,e)) && readout.includes($('replay-clock').textContent),'timeline description');
      };
      check(r.points.length===4 && $('replay-marks').querySelectorAll('.objective').length===3,'overtime flags');
      const shared=$('replay-marks').querySelector('.hurt + .objective');
      const flag=shared.getBoundingClientRect(),hit=shared.previousElementSibling.getBoundingClientRect();
      check(flag.top>=hit.bottom && Math.abs(flag.left+1-hit.left)<.1,'displaced damage mark');
      seek(2399);marker(2400,'signal.overtime');
      r.jump(1);marker(2440,'review.homeReset');
      check($('replay-event').textContent.includes('1.95'),'lost the duration of the interrupted hold');
      seek(799);marker(800,'review.beacon');
      check(sign.position.distanceTo(m.beacons[1])<.001 && $('replay-clock').textContent===live[800][1],'jump to B');
      r.switchTrack(false);
      check(Math.abs(r.offset+t.startTime-122)<1e-6,'lost overtime position');
      marker(2480,'signal.loss');
      check(r.next.disabled,'event after the finish');
      marker(2440,'review.homeReset',-1);
      for(const i of [2399,2400,2439,2440,2479,2480,799,800,810,820,799,2479]) seek(i);
      r.toggleRival();seek(2479);
      check(r.rival && $('replay-site').textContent.includes('AX-50'),'attacker caption');
      r.view(true);seek(2440);
      check(final===JSON.stringify(round),'mutated result');
      // A cue on the last frame plays once and rings out until a user
      // action interrupts it. Keep this independent of device mute state.
      const output=r.audio.sound,heard=[];
      let cuts=0;
      try {
        r.audio.sound={ready:true,ctx:{state:'running'},playback:()=>({
          setListener(){},master:{disconnect(){cuts++;}},beacon(kind){heard.push(kind);},
        })};
        r.seek(t.duration-.04);r.play(true);
        r.update(1000,'low');r.update(1050,'low');
        check(!r.playing && r.offset===t.duration && heard.join()==='away' && cuts===0,'clipped last cue');
        g.dirty=true;r.update(1100,'low');
        check(heard.length===1,'repeated last cue');
        r.seek(0);
        check(cuts===1 && !r.audio.channel,'seek left audio connected');
      } finally { r.audio.sound=output; }
      r.close();
      // Damage and an interrupted hold share one timeline position. The
      // report link names the actual shooter rather than the later flag.
      g.ui.showBoard(true);
      const selector='#end-board [data-opponent="'+enemy.idx+'"]';
      document.querySelector(selector).click();
      r.update(performance.now(),'low');
      check(r.selected?.kind==='hurt' && !r.playing && $('replay-event').textContent===tr('review.hurt',r.selected),'opponent jump');
      check(Math.abs(r.offset+t.startTime-122)<1e-6 && $('replay-event').dataset.objective==='false','coincident flags');
      const at=r.offset;
      check(!$('replay-cycle').hidden && $('replay-cycle').querySelector('span').textContent==='1/2','missing second event');
      $('replay-cycle').click();r.update(performance.now(),'low');
      check(r.offset===at && r.recent.key==='review.homeReset' && $('replay-event').dataset.objective==='true' &&
        $('replay-marks').querySelector('.objective.current'),'switch to flag');
      document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyE',shiftKey:true}));
      r.update(performance.now(),'low');
      check(r.recent===r.selected && r.offset===at && r.scrub.getAttribute('aria-valuetext').includes(enemy.name),
        'previous event at same instant');
      r.close();
      check(document.activeElement===document.querySelector(selector),'report focus');
      check(JSON.stringify(round)===final,'report changed result');
      check($('replay-score').hidden,'stale score');
      t.events=t.events.filter(e=>e.kind!=='hurt');
      r.open();
      check(r.track===t,'skipped decisive overtime');
      r.close();
      return live;
    } finally {
      r.close();g.pause();g.toMenu();g.setMode(mode);
    }
  });
  assert.deepEqual(result[799].slice(0,3),['10','A · 1s','00']);
  assert.deepEqual(result[800].slice(0,3),['10','B · 40s','00']);
  assert.equal(result[820][2],'01');
  assert.equal(result[2399][1],'C · 1s');
  assert.match(result[2439][3],/1\.9\/2s/);
  assert.doesNotMatch(result[2440][3],/1\.9/);
  assert.equal(result[2479][2],'10');
  assert.equal(result[2480][2],'11');
  assert.match(result[2480][3],/2\.0\/2s/);
  return result;
}

// At a shared timestamp the roster must select the blue number, never
// the rival with the same index. Keep both cameras through a death and
// a respawn, including a brief pass through the original first-person lens.
export async function checkAllyReplay(page) {
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,r=g.replay,t=r.tape,m=g.signal,p=g.player,tr=g.translate;
    const $=id=>document.getElementById(id),saved={mode:g.mode,init:g.sound.init,ready:g.sound.ready};
    const check=(ok,key)=>{if(!ok) throw Error('Squad camera · '+key);};
    const press=(code,repeat=false)=>r.key({preventDefault(){},repeat},code);
    const seen=[];
    let map,original;
    try {
      g.sound.init=()=>{};g.sound.ready=false;g.setMode('signal');
      g.beginLevel(1,'new');g.state='playing';g.ui.hide('start');g.ui.show('hud');
      map=g.map;original=map.world;
      const world=g.world=map.world=new original.constructor();
      world.addBox(-80,-1,-80,80,0,80,{ground:true});
      world.addBox(-3,0,-6.8,3,3,-6.74);
      m.point.set(5,0,1);
      p.body.pos.set(10,0,10);p.shield=0;p.applyCamera();
      const [one,two]=m.allies,[foe,other]=g.enemies.list;
      for(const a of m.squad.actors) {
        a.shield=0;a.aimPitch=0;a.yaw=0;a.body.onGround=true;a.speedNow=0;
        a.body.pos.set(-12+a.slot*3,0,-18);
      }
      one.body.pos.set(2,0,-7);two.body.pos.set(5,0,7);
      for(let i=0;i<=400;i++) {
        const time=g.time=i/20;
        m.round.advance(.05,false,false,false);
        if(i===40) t.event(time,'kill',{name:'OLD',value:77});
        if(i===44) foe.damage(13,{by:one.name,weapon:'M4A1'});
        if(i===175) two.body.pos.copy(m.point);
        if(i===182) {
          foe.damage(18,{by:one.name,weapon:'M4A1'});
          other.damage(120,{by:two.name,weapon:'M4A1'});
          p.takeDamage(9,'bullet',foe.body.pos,foe.name,'AK-47',foe);
        }
        if(i===185) one.damage(35,{by:foe.name,weapon:'AK-47'});
        if(i===188) one.damage(150,{by:foe.name,weapon:'AK-47'});
        if(!one.alive) {
          one.respawn=(248-i)/20;
          if(i===248) {
            m.squad.respawn(one);
            one.body.pos.set(-6,0,1);one.yaw=Math.PI*.85;
          } else one.update(.05);
        } else if(i>248) one.shield=Math.max(0,one.shield-.05);
        for(const a of m.squad.actors) if(a.alive) a.animate(0);
        if(i>=285 && i<=300) {
          two.group.visible=false;
          two.group.position.copy(p.body.pos);
          two.group.position.x+=(i-285)/40;
        } else two.group.visible=true;
        if(i===303) p.takeDamage(200,'bullet',foe.body.pos,foe.name,'AK-47',foe);
        if(i>=303 && i<=363) {
          m.respawn=(363-i)/20;
          if(!m.respawn) m.revive();
        }
        if(i>363) p.shield=i>=382 ? 0 : Math.max(0,p.shield-.05);
        m.field.update(m);t.record(g);
        if(i===273) {
          // Between recorded poses the teammate fires and loses
          // protection. Rewinding must restore the glass and timer.
          g.time+=.012;one.shield=0;
          m.field.update(m);t.record(g);
        }
      }
      m.round.winner='draw';g.finish();g.ui.showBoard(true);
      const button=n=>$('end-board').querySelector('[data-ally="'+n+'"]');
      const update=()=>r.update(performance.now(),'low');
      const seek=time=>{r.seek(time-r.track.startTime);update();};
      check(button(1)&&button(2)&&!button(1).hasAttribute('data-opponent'),'links');
      button(1).click();update();
      check(g.state==='replay' && !r.playing && r.orbit.ally===1 && r.world.following,'open');
      check(r.selected.action==='hit' && $('replay-event').textContent===tr('review.hit',r.selected),'shared hit');
      check(r.world.chase.atEye && r.world.view.position.distanceTo(one.group.position)>3,'wall or live position');
      check(!r.world.actors[3].visible && $('replay-site').textContent.includes(one.name),'close camera');
      const badges=m.field.allies.map(pin=>r.world.targets[t.nodes.indexOf(pin)]);
      check(!badges[0].visible,'number in the lens');
      const at=r.offset;
      press('KeyQ',true);check(r.orbit.ally===1,'key repeat');
      press('KeyQ');update();
      check(r.orbit.ally===2 && r.offset===at && r.world.following && $('replay-site').textContent.includes(two.name),'cycle');
      check(!badges[1].visible && badges[0].visible,'wrong number hidden');
      check($('replay-event').textContent.includes(other.name) && $('replay-marks').querySelector('.kill'),'other marker');
      check(!$('replay-marks').querySelector('.hurt') && r.points.length===2,'foreign marker');
      r.jump(-1);update();
      check($('replay-event').textContent===tr('review.arrive',{tag:'A'}),'arrival');
      seek(14.78);
      const focus=r.world.actors[4];
      check(r.world.following && focus.visible && Math.abs(focus.position.x-10.265)<1e-4,'hidden teammate skipped');
      $('replay-ally').click();update();
      check(!r.orbit.enabled && !focus.visible && $('replay-marks').querySelector('.hurt'),'personal markers');
      for(const [time,value] of [[15.15,tr('signal.baseTime',{tag:'A',n:3})],
        [18.149,tr('signal.baseTime',{tag:'A',n:1})],[18.15,tr('board.shield')+' 3s · 100 HP'],
        [19.1,'100 HP'],[19.099,tr('board.shield')+' 2s · 100 HP'],[16.4,tr('signal.baseTime',{tag:'A',n:2})]]) {
        seek(time);
        check($('replay-vitals').textContent===value &&
          $('replay-scrub').getAttribute('aria-valuetext').includes(value),'personal life at '+time);
      }
      for(const at of [13.661,13.662,13.7,13.661]) {
        seek(at);
        check(r.world.squad[0].shield.visible===(at<13.662),'first-person shield at '+at);
      }
      seek(9.1);
      check(badges.every(tag=>tag.visible),'personal view lost ally signs');
      press('KeyQ');
      for(const time of [9.25,9.4,10.75,12.399,12.4,13.661,13.662,17,13.662,13.661,12.4,10.75,9.25]) {
        seek(time);
        check(r.world.following && r.orbit.ally===1,'lost camera');
        const status=$('replay-vitals').textContent;
        if(time===9.25) check(status==='65 HP','health');
        else if(time<12.4) check(status===tr('signal.baseTime',{tag:'A',n:Math.ceil(12.4-time-1e-7)}),'return timer');
        else if(time===12.4) check(status.includes(tr('board.shield')+' 3s') && $('replay-event').textContent===tr('review.backIn'),'shield');
        else if(time===13.661 || time===13.662)
          check(status.includes(tr('board.shield'))===(time<13.662),'ally shield at '+time);
        const pos=r.world.view.position,old=seen.find(x=>x.time===time);
        if(old) check(old.pos.distanceTo(pos)<1e-6,'reverse drift');
        seen.push({time,pos:pos.clone()});
      }
      r.switchTrack(true);update();
      check(r.track===t.highlight && r.orbit.ally===1 && r.points.length===1,'highlight');
      press('KeyR');check(r.orbit.ally===1,'missing attacker');
      r.switchTrack(false);update();
      press('KeyR');check(r.rival && !r.orbit.ally,'attacker');
      press('KeyQ');update();
      check(!r.rival && r.orbit.ally===1 && !$('replay-ally').hidden,'back to squad');
      press('KeyV');check(!r.orbit.ally && r.orbit.enabled,'follow own');
      r.close();
      check(document.activeElement===button(1) && !$('end-board').hidden,'row focus');
      button(2).click();update();
      check(r.orbit.ally===2 && r.selected.action==='kill' && r.selected.name===other.name,'second row');
      r.close();
      check(document.activeElement===button(2),'second focus');
      return {steps:seen.length,players:2};
    } finally {
      if(g.state==='replay') r.close();
      if(map) g.world=map.world=original;
      g.state='paused';g.toMenu();g.setMode(saved.mode);
      g.sound.init=saved.init;g.sound.ready=saved.ready;
    }
  });
  assert.equal(result.steps,13);
  return result;
}

// Keep the relay in an early highlight. The remaining objectives are in
// the rolling clip, where reversing a pickup should restore the case.
export async function checkMissionReplay(page) {
  const result=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,op=g.rescue,r=g.replay,t=r.tape,tr=g.translate;
    const {mode,faction,saveStage}=g,site=g.map.key;
    const $=id=>document.getElementById(id);
    const check=(ok,message)=>{if(!ok) throw Error('Mission replay · '+message);};
    try {
      g.setMode('rescue');g.setFaction('t');await g.setSite('summit');
      g.beginLevel(1,'new');g.state='playing';g.saveStage=()=>{};
      g.ui.hide('start');g.ui.show('hud');
      const waiting=op.screen.material.color.getHex();
      for(let n=0;n<=480;n++) {
        g.time=n/20;
        if(n===46) t.event(g.time,'hit',{name:'TEST',value:20});
        if(n===52) op.hold=.34;
        if(n===58) op.interact(op.relay);
        if(n===310) {
          g.player.body.pos.copy(g.manifest.group.position);
          g.manifest.update();
        }
        if(n===372 || n===430) op.interact(op.targets[n===372?1:0].pin);
        if(n===465) {
          g.player.body.pos.copy(op.exit.position);
          op.guide();
        }
        if(n>=465) { op.update(.025);op.update(.025); }
        t.record(g);
      }
      // Stop before reaching the full second required for delivery.
      const online=op.screen.material.color.getHex();
      check(waiting!==online && g.state==='playing' && op.phase==='handoff','test setup');
      g.finish();r.open();r.play(false);
      const clone=node=>r.world.targets[t.nodes.indexOf(node)];
      const paint=clone(op.screen).material.color,box=clone(op.cases[1].root);
      const step=(next,key)=>{
        r.jump(next);r.update(performance.now(),'low');
        const e=r.track.events.find(e=>e.key===key && Math.abs(e.time-r.offset-r.track.startTime)<1e-6);
        check(e && $('replay-event').textContent===tr(key,e),'bookmark '+key);
      };
      r.switchTrack(true);
      check(!$('replay-task').hidden && $('replay-score').hidden,'header');
      r.seek(2.6-r.track.startTime);r.update(performance.now(),'low');
      check(paint.getHex()===waiting && $('replay-progress').textContent==='50%','relay not pending');
      step(1,'review.linked');
      check(paint.getHex()===online && !clone(op.relay).visible,'relay not restored');
      r.switchTrack(false);r.seek(0);r.view(true);
      const count=$('replay-marks').querySelectorAll('.objective').length;
      step(1,'manifest.done');
      check(box.visible && !clone(g.manifest.group).visible,'before pickup');
      step(1,'delivery.join');
      check(!box.visible && $('replay-phase').textContent===tr('rescue.collect',{n:1,total:2}),'second case');
      step(-1,'manifest.done');
      check(box.visible,'case not restored');
      r.seek(t.duration);r.update(performance.now(),'low');
      const progress=$('replay-progress').textContent;
      r.close();
      check($('replay-task').hidden && op.screen.material.color.getHex()===online &&
        !op.cases[1].root.visible && op.linked===2 && g.manifest.found,'changed result');
      return {count,progress};
    } finally {
      g.saveStage=saveStage;r.close();g.pause();g.toMenu();
      g.setMode(mode);g.setFaction(faction);await g.setSite(site);
    }
  });
  assert.deepEqual(result,{count:3,progress:'80%'});
  return result;
}

// Walk the player past two guards. The nearer one hears the approach,
// the farther one turns to see it. The opening must survive a later fight.
export async function checkFirstContactReplay(page) {
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,p=g.player,r=g.replay,t=r.tape,ai=g.enemies,i=g.input;
    const saved={down:i.down,update:ai.update,mode:g.mode,steps:g.ui.steps.mode};
    const $=id=>document.getElementById(id);
    const press=code=>document.dispatchEvent(new KeyboardEvent('keydown',{code}));
    const tick=n=>{for(let j=0;j<n;j++)g.advancePlay(1/60);};
    const draw=()=>r.update(performance.now(),'low');
    const checks=[];
    const check=(valid,reason)=>{if(!valid)throw Error('patrol replay: '+reason);checks.push(reason);};
    try {
      g.setMode('rescue');g.beginLevel(1,'new');g.state='playing';
      g.ui.hide('start');g.ui.show('hud');
      const w=g.world;
      const start=g.map.nav.nodes.find(q=>q.y===0 && Array.from({length:27},(_,j)=>q.z-j*.4)
        .every(z=>w.bodyFree(q.x,0,z,.63,2) && [-.55,0,.55].every(dx=>w.skySurface(q.x+dx,z)===0)));
      const floor=w.cols.find(c=>c.ground);
      const place=(b,d)=>{
        b.pos.copy(start);b.pos.z-=d;b.vel.setScalar(0);
        b.onGround=true;b.landed=0;b.groundCol=floor;
      };
      p.reset(false);p.shield=60;place(p.body,0);p.yaw=p.pitch=0;p.applyCamera();
      const [far,near,other]=ai.list;
      let move=false;
      ai.update=()=>{};i.down=k=>move && k==='KeyW';
      for(const [n,e] of ai.list.entries()){
        e.alerted=e.sees=e.guard=false;e.susp=e.hearT=0;e.state='patrol';e.yaw=0;
        if(n<2) place(e.body,n?7.65:9.8);
        else e.body.pos.set(40,0,40);
        e.animate(.01);
      }
      tick(135);
      g.ui.steps.mode='off';
      const audible=g.time;
      ai.footfall(near);
      move=true;tick(47);move=false;tick(20);
      check(!near.alerted && !near.sees && near.state==='investigate','heard without seeing');
      far.yaw=Math.PI;far.senseT=0;far.sense(.01);far.animate(0);tick(240);
      const clip=t.contact;
      check(clip && clip.duration<=5.25,'opening captured');
      const events=clip.events.filter(e=>e.kind==='notice');
      check(events.map(e=>e.action).join()==='heard,search,spotted','ordered stages');
      check(events[0].observer===near.idx && events[1].observer===near.idx && events[2].observer===far.idx,'observers');
      check(events.slice(0,2).every(e=>e.cue==='step' && clip.sounds.some(s=>s.kind==='step' && s.time===e.time)),
        'precise footstep time');
      tick(420);other.damage(15,{zone:'body'});tick(12);other.damage(200,{zone:'head'});
      tick(1260);g.finish();
      check(clip===t.contact && clip.end<t.highlight.startTime && t.highlight.end<t.startTime,'separate tracks');
      r.open();r.play(false);
      $('replay-contact').click();draw();
      check(r.track===clip && $('replay-contact').getAttribute('aria-pressed')==='true','contact button');
      const dial=$('replay-steps'),step=audible-clip.startTime;
      r.seek(step);draw();
      check(dial.hidden,'steps disabled');
      g.ui.steps.mode='on';draw();
      check(!dial.hidden && dial.getAttribute('aria-label').includes(g.translate('review.bearings').split('|')[6]),
        'original first-person bearing');
      r.view(true);draw();check(dial.hidden,'no audible marker in chase view');
      r.view(false);r.seek(step+.7);draw();check(dial.hidden,'expired step');
      r.seek(step+.2);draw();check(!dial.hidden,'rewound step');
      r.seek(0);draw();check(dial.hidden,'before step');
      for(const [n,e] of events.entries()) {
        r.jump(1);draw();
        if(!n){press('KeyR');draw();}
        check(r.recent===e && r.world.following && r.orbit.shooter===e.observer &&
          $('replay-event').textContent.includes(e.name) && $('replay-detail').textContent.includes(g.translate('cue.'+e.cue)) &&
          r.mark.classList.contains(e.action),e.action);
      }
      const time=r.offset;
      r.seek(0);draw();
      check(r.orbit.shooter===far.idx,'free scrub retains guard');
      r.seek(time);
      press('KeyH');check(r.track===t && !r.rival,'ending');
      press('KeyH');check(r.track===t.highlight,'later fight');
      press('KeyH');check(r.track===clip && r.offset===time,'resume opening');
      r.close();g.toMenu();
      check(!t.contact && !t.patrol && !t.count,'release');
      return checks;
    } finally {
      i.down=saved.down;ai.update=saved.update;g.ui.steps.mode=saved.steps;
      if(g.state==='replay')r.close();
      if(g.state==='playing')g.pause();
      if(g.state!=='menu')g.toMenu();
      g.setMode(saved.mode);
    }
  });
  return result;
}

export async function checkReplayHighlights(page) {
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,r=g.replay,t=r.tape,$=id=>document.getElementById(id);
    const mode=g.mode, update=g.enemies.update;
    const step=n=>{for(let i=0;i<n;i++) g.advancePlay(.05);};
    const play=quiet=>{
      const checks={};
      g.setMode('classic'); g.beginLevel(1,'new');g.state='playing';
      g.ui.hide('start');g.ui.show('hud');
      const target=g.enemies.list[0],p=g.player;
      step(50);
      const {x,y,z}=p.body.pos;
      g.loot.drop(x,y,z);
      const brief=t.drops.at(-1);
      const earlier=p.yaw;
      g.input.firePressed=true;step(1);
      g.fx.impact(x,y+1,z,0,0,1,{mat:'metal'},false);
      target.damage(30,{zone:'body'});
      step(12);
      target.damage(200,{zone:'head'});
      step(45);
      p.yaw+=.75;
      g.input.firePressed=true;step(1);
      step(325);
      const shooters=g.enemies.list.slice(1,3);
      if(!quiet) {
        p.armor=5;
        for(const e of shooters) p.takeDamage(6,'bullet',e.body.pos,e.name,'AK',e,{zone:'body',dx:0,dz:1});
      }
      step(1);g.finish();
      const end=t.end, stats=JSON.stringify(g.stats), position=p.body.pos.clone();
      const inventory=()=>JSON.stringify([p.cash,p.armor,g.weapons.snapshot(),g.loot.items,g.loot.models.beam.count]);
      const saved=inventory();
      $('btn-review').click();
      r.play(false);
      const world=r.world, clip=t.highlight;
      if(!clip) throw Error('missing earlier engagement');
      checks.rivalOption=!$('replay-rival').hidden && !r.rival && r.attacker()?.kind===(quiet?'notice':'hurt');
      checks.noScore=$('replay-score').hidden;
      const select=flag=>$(flag?'replay-highlight':'replay-end').click();
      if(!quiet) {
        checks.recent=r.track===t && r.points.length===1 && !$('replay-clips').hidden &&
          $('replay-end').getAttribute('aria-pressed')==='true';
        select(true);
      } else checks.quiet=r.track===clip;
      r.jump(1);r.update(performance.now(),'low');
      const heard=r.recent;
      checks.patrol=heard?.kind==='notice' && heard.action==='heard' && heard.cue==='shot' &&
        $('replay-detail').textContent.includes(g.translate('cue.shot')) &&
        !!$('replay-marks').querySelector('.heard.current') && !t.contact && $('replay-contact').hidden;
      r.toggleRival();r.update(performance.now(),'low');
      checks.observer=world.following && r.rival===heard && r.orbit.shooter===heard.observer;
      r.toggleRival();r.jump(1);r.update(performance.now(),'low');
      checks.marker=r.points.length===3 && r.recent.kind==='hit' && !r.playing && world.tape===clip && r.audio.tape===clip &&
        +$('replay-scrub').max===clip.duration && $('replay-marks').children.length===3 &&
        $('replay-event').textContent.includes(target.name) && Math.cos(world.camera.rotation.y-earlier)>.996;
      checks.window=clip.duration>=4 && clip.duration<=7.75 && clip.end<t.startTime && clip.kills===1 &&
        clip.sounds.some(e=>e.kind==='shot') && t.sounds.every(e=>e.time>clip.end);
      const before=r.offset;
      const fragments=world.surfaces.fragments;
      const sparkTime=clip.surfaces.fragments.find(e=>e.poly.metal).time;
      r.seek(sparkTime+.04-clip.startTime);r.update(performance.now(),'low');
      checks.sparks=fragments.glow.visible && fragments.dust.visible && !g.fx.fragments.glow.visible;
      // The first case is collected between two recorded poses. The other
      // predates the ending, but must remain on the ground in both clips.
      const suppliesAt=time=>{
        r.seek(time-clip.startTime);
        r.update(performance.now(),'low');
        return world.onField.length===world.supplies.beam.count && world.onField[0];
      };
      checks.pickup=Math.abs(brief.end-brief.start-.025)<1e-6 &&
        clip.sounds.some(e=>e.kind==='pickup' && e.time===brief.end) &&
        !suppliesAt(brief.start-.001) && suppliesAt(brief.start)===brief.item &&
        !suppliesAt(brief.end) && suppliesAt(clip.end)===g.loot.items[0];
      checks.brass=world.brass.mesh.visible && world.brass.mesh.count>0 &&
        clip.sounds.some(e=>e.kind==='shell');
      r.seek(before);
      r.view(true);r.setSpeed(.5);
      document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyH'}));
      r.seek(2.75); r.update(performance.now(),'low');
      checks.end=r.track===t && r.world===world && world.tape===t && r.audio.tape===t &&
        +$('replay-scrub').max===12 && Math.cos(world.camera.rotation.y-p.yaw)>.999 &&
        $('replay-marks').children.length===(quiet?0:2) && $('replay-rival').hidden===quiet;
      checks.supplies=world.supplies!==g.loot.models && world.supplies.assets===g.loot.models.assets &&
        world.onField.length===1 && world.onField[0]===g.loot.items[0];
      checks.casingsExpired=!world.brass.mesh.visible && !world.brass.mesh.count;
      checks.impactExpired=!fragments.mesh.visible && !fragments.glow.visible && !fragments.dust.visible;
      select(true);r.update(performance.now(),'low');
      checks.resume=r.offset===before && !r.playing && r.orbit.enabled && r.speed===.5 && !r.audio.channel;
      r.play(true);select(false);
      checks.keepPlaying=r.playing && r.offset===2.75;
      r.play(false);
      for(let i=0;i<10;i++) {r.switchTrack();r.jump(1);}
      select(true);
      r.toggleShots();r.update(performance.now(),'low');
      checks.shotInClip=!!world.shot && r.shots.length===1 && world.shot.number===1 && !r.shotButton.hidden;
      r.shotButton.focus();
      select(false);r.update(performance.now(),'low');
      checks.quietEnding=!world.shot && !r.orbit.inspect && r.shotButton.hidden &&
        r.points.length===(quiet?0:1) && document.activeElement!==r.shotButton;
      select(true);r.update(performance.now(),'low');
      checks.returnToClip=!r.orbit.inspect && !r.shotButton.hidden && r.points.length===3;
      r.close();
      checks.stable=r.audio.tape===t && r.track===t && !r.world && g.map.scene.parent===g.scene &&
        !r.audio.channel && t.end===end && JSON.stringify(g.stats)===stats && p.body.pos.equals(position) && saved===inventory();
      $('btn-board').click();
      const row=g.combat.rows.get(target.idx);
      checks.report=row.dealt===target.maxHp && row.hits===2 && row.down && !$('end-board').hidden;
      const button=()=>$('end-board').querySelector('[data-opponent="'+target.idx+'"]');
      button().click();
      r.update(performance.now(),'low');
      checks.contact=r.track===clip && !r.playing && r.selected.kind==='kill' &&
        Math.abs(r.selected.time-r.track.startTime-r.offset)<1e-5 &&
        $('replay-event').textContent.includes(target.name);
      r.switchTrack(false);
      r.close();
      checks.focus=document.activeElement===button() && !$('end-board').hidden && saved===inventory();
      if(!quiet) for(const e of shooters) {
        $('end-board').querySelector('[data-opponent="'+e.idx+'"]').click();
        r.update(performance.now(),'low');
        const named=$('replay-event').textContent.includes(e.name);
        r.toggleRival();
        checks['sameFrame'+e.idx]=named && r.orbit.shooter===e.idx;
        const original=r.selected, offset=r.offset, other=shooters.find(s=>s!==e);
        r.update(performance.now(),'low');
        const blocked=e===shooters[0]?4:1;
        checks['armor'+e.idx]=$('replay-detail').textContent.includes(g.translate('review.absorbed',{n:blocked}));
        $('replay-cycle').click();r.update(performance.now(),'low');
        checks['cycle'+e.idx]=r.selected===original && r.orbit.shooter===other.idx &&
          r.offset===offset && $('replay-event').textContent.includes(other.name);
        r.close();
        checks['focus'+e.idx]=document.activeElement.dataset.opponent===String(e.idx);
      }
      document.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',repeat:true}));
      checks.hold=!$('end-board').hidden;
      document.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape'}));
      checks.dismiss=$('end-board').hidden && document.activeElement===$('btn-board');
      g.toMenu();
      checks.clean=!t.highlight && !t.count && !t.frames.length && !t.drops.length &&
        !r.selected && !g.combat && !$('end-board').children.length;
      return {...checks,clipSeconds:clip.duration};
    };
    g.enemies.update=()=>{};
    try {return [play(true),play(false)];}
    finally {g.enemies.update=update;g.setMode(mode);}
  });
  for(const row of result) for(const [key,value] of Object.entries(row))
    assert.ok(value,key+' '+JSON.stringify(row));
  return result;
}
