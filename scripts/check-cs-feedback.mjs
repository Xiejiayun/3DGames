import assert from 'node:assert/strict';

export async function checkHitTiming(page) {
  return page.evaluate(()=>{
    const g=MIDNIGHT_PORT,{mode,difficulty,input,ui,player:p,replay:r}=g;
    const {ready}=g.sound,motion=g.reduceMotion.mode;
    const live=ui.el.hit,back=ui.$('replay-hit');
    const check=(ok,why)=>{if(!ok) throw Error('Confirmation · '+why);};
    const seek=time=>{r.seek(time);r.update(performance.now(),'low');};
    try {
      g.sound.ready=false;
      g.setMode('classic');g.beginLevel(1,'new');g.state='playing';
      p.applyCamera();p.avatar.update(0);r.tape.record(g);
      g.time=.113;
      ui.hitmarker(true,true,true);r.tape.record(g);
      const full=live.style.transform;
      ui.update(.1);ui.update(.1);
      check(!live.hidden && live.style.transform===full && +live.style.opacity===1,'extra draw aged marker');
      g.time+=.336;ui.update(.001);
      check(+live.style.opacity===.5,'simulation clock');
      g.time=1;g.finish();r.open();r.play(false);
      seek(.113);
      check(!back.hidden && ['kill','precise','through'].every(c=>back.classList.contains(c)) &&
        back.style.transform===full,'kill at trigger');
      seek(.112);
      check(back.hidden,'early kill');
      g.reduceMotion.mode='reduced';
      seek(.449);
      check(+back.style.opacity===.5 && back.style.transform==='none','motion preference');
      r.toggleFollow();r.update(performance.now(),'low');
      if(r.world.following) check(back.hidden,'marker in shoulder view');
      r.view(false);seek(.533);
      check(back.hidden,'expired kill');
      r.close();g.toMenu();

      g.setMode('range');g.setDifficulty('easy');g.beginLevel(1,'new');g.state='playing';
      const round=g.range.round;
      const advance=n=>{for(let i=0;i<n;i++){g.step(1/120);ui.update(1/120);}};
      input.ads=true;advance(48);
      const target=round.targets[round.active],x=target.x-p.eye.x,z=target.z-p.eye.z;
      p.yaw=Math.atan2(-x,-z);p.pitch=Math.atan2(target.y-p.eye.y,Math.hypot(x,z));
      input.firePressed=input.fire=true;advance(1);
      check(!live.hidden && live.classList.contains('precise'),'first bullseye');
      p.pitch+=.42;advance(16);input.fire=false;
      const second=g.range.samples[1];
      check(second?.at<.2 && !second.value && live.hidden,'previous marker on rapid miss');
      advance(90);g.finish();r.open();r.play(false);
      seek(second.at);check(back.hidden,'miss at bookmark');
      seek(0);check(!back.hidden && back.classList.contains('precise'),'rewind to bullseye');
      r.close();
      check(back.hidden,'review closed');
      return {full,second:second.at};
    } finally {
      if(r.world) r.close();
      input.release();g.reduceMotion.mode=motion;
      g.toMenu();g.setMode(mode);g.setDifficulty(difficulty);g.sound.ready=ready;
    }
  });
}

export async function checkRecoveryTimer(page) {
  return page.evaluate(()=>{
    const g=MIDNIGHT_PORT,{player:p,ui,sound,mode,difficulty}=g;
    const {ready,init}=sound,update=g.enemies.update;
    const timer=ui.$('hp-wait');
    const check=(ok,why)=>{if(!ok) throw Error('Recovery · '+g.difficulty+' · '+why);};
    const step=n=>{for(let i=0;i<n;i++)g.advancePlay(.025);ui.update(0);};
    const hit=amount=>{p.takeDamage(amount,'bullet',p.eye,'TEST');ui.update(0);};
    const cases=[];
    try {
      sound.ready=false;sound.init=()=>{};g.enemies.update=()=>{};
      g.setMode('classic');
      for(const [level,delay] of [['easy',4],['normal',5],['hard',6.5]]) {
        g.setDifficulty(level);g.beginLevel(1,'new');g.state='playing';
        ui.hide('start');ui.show('hud');step(1);
        check(timer.hidden,'spawn');
        const width=ui.el.hpFill.parentNode.getBoundingClientRect().width;
        p.shield=.2;hit(20);check(timer.hidden && p.health===100,'shield');
        p.shield=0;hit(20);
        check(!timer.hidden && timer.textContent===Math.ceil(delay)+'s','hit');
        check(timer.getAttribute('aria-label')===g.translate('hud.recoverIn',{n:Math.ceil(delay)}),'label');
        const box=timer.getBoundingClientRect(),bar=ui.el.hpFill.parentNode.getBoundingClientRect();
        check(box.width>0 && box.right<bar.left && width===bar.width,'timer displaces HP');
        step(49);
        const dial=()=>getComputedStyle(timer.querySelector('i'),'::before');
        check(parseFloat(dial().getPropertyValue('--angle'))<1 && dial().clipPath.startsWith('polygon('),'wait');
        hit(10);
        check(parseFloat(dial().getPropertyValue('--angle'))===1,'second hit');
        step(delay*40-1);
        check(p.health===70 && timer.textContent==='1s' && !timer.hidden,'before boundary');
        step(1);
        check(timer.hidden && p.regen && ui.el.hpVal.textContent==='70','boundary');
        step(40);
        check(timer.hidden && p.regen && ui.el.hpVal.textContent==='84','one second');
        hit(5);check(!timer.hidden && !p.regen,'interrupted');
        hit(200);check(timer.hidden && !p.alive,'down');
        cases.push({level,delay});
        g.state='paused';g.toMenu();
      }
    } finally {
      g.enemies.update=update;
      if(g.state!=='menu'){g.state='paused';g.toMenu();}
      g.setDifficulty(difficulty);g.setMode(mode);
      sound.init=init;sound.ready=ready;
    }
    return cases;
  });
}

export async function checkScopeGlint(page) {
  return page.evaluate(()=>{
    const g=MIDNIGHT_PORT,{player:p,world,mode,sound,replay}=g;
    const {ready,init}=sound;
    sound.ready=false;sound.init=()=>{};
    try {
      g.setMode('classic');g.beginLevel(4,'new');g.state='playing';
      const e=g.enemies.list.find(bot=>bot.role==='sniper'),pos=e.body.pos;
      const check=(ok,name)=>{if(!ok) throw Error('Scope cue · '+g.map.key+' · '+name);};
      const nodes=g.map.nav.nodes;
      const sight=(n,h)=>world.lineClear(n.x,n.y+h,n.z,pos.x,pos.y+1.5,pos.z);
      const open=nodes.find(n=>pos.distanceTo(n)>25 && pos.distanceTo(n)<65 && sight(n,1.62) && sight(n,1));
      check(open,'no test position');
      p.body.pos.copy(open);p.eye.copy(open);p.eye.y+=1.62;g.camera.position.copy(p.eye);
      e.yaw=e.faceYaw=Math.atan2(pos.x-open.x,pos.z-open.z);
      p.chest(e.aim);e.alerted=e.sees=true;
      e.aimK=1;e.planT=8;e.seeT=2;e.pauseT=.8;
      const step=(count=1)=>{
        for(let i=0;i<count;i++) {
          g.time+=.025;e.think(.025);e.animate(.025);replay.tape.record(g);
        }
        return e.glint.visible;
      };
      check(!step(8),'patience');
      check(step(8),'aim');
      const first=g.time,scale=e.glint.scale.x;
      check(step(12) && (g.reduceMotion.matches ? e.glint.scale.x===scale : e.glint.scale.x>scale),'focus');
      const peak=g.time,peakScale=e.glint.scale.x;
      const ammo=e.mag;
      check(!step(8) && e.mag===ammo-1,'release');
      const after=g.time;
      const reset=()=>{e.pauseT=.15;e.seeT=2;e.sees=true;e.reloadT=e.duckT=e.throwT=0;};
      for(const state of [{seeT:0},{sees:false},{reloadT:.8},{duckT:.6},{throwT:.6},{yaw:e.yaw+1}]) {
        const yaw=e.yaw;reset();Object.assign(e,state);
        check(!step(),JSON.stringify(state));e.yaw=yaw;
      }
      reset();
      const mid=p.eye.clone().lerp(pos,.5);
      g.grenades.clouds.push({x:mid.x,cy:mid.y+.72,z:mid.z,r:4,age:1});
      check(!step(),'smoke');g.grenades.clouds.pop();
      check(step(),'reacquire');
      const hidden=nodes.find(n=>!sight(n,1.62) && !sight(n,1));
      check(hidden,'no cover');
      // Simulate sight still cached between sensor ticks while the camera is behind cover.
      p.eye.copy(hidden);p.eye.y+=1.62;
      check(!step(),'solid cover');
      g.finish();replay.open();replay.play(false);
      const copy=replay.world.targets[replay.tape.nodes.indexOf(e.glint)];
      const seek=time=>{replay.seek(time-replay.track.startTime);replay.update(performance.now(),'low');};
      seek(peak);check(copy.visible && Math.abs(copy.scale.x-peakScale)<.0001,'review');
      replay.view(true,{shooter:g.enemies.list.indexOf(e),name:e.name});
      seek(peak);check(replay.world.following && !copy.visible,'flare behind lens');
      replay.view(false);
      seek(after);check(!copy.visible,'review shot');
      seek(first);check(copy.visible && Math.abs(copy.scale.x-scale)<.0001,'rewind');
      check(!e.glint.visible,'changed original');
      return {map:g.map.key,first,peak,after};
    } finally {
      if(g.state==='replay') replay.close();
      g.state='paused';g.toMenu();g.setMode(mode);
      sound.init=init;sound.ready=ready;
    }
  });
}

export async function checkReloadCue(page) {
  const rows=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,p=g.player,w=g.weapons,ui=g.ui,{mode,faction}=g;
    const saved={init:g.sound.init,ready:g.sound.ready,update:g.enemies.update};
    const cross=ui.el.cross,ammo=ui.el.ammo,title=ui.el.weapon;
    const rows=[];
    const check=(ok,name)=>{if(!ok) throw Error('Reload cue · '+name);};
    const active=el=>el.classList.contains('loading');
    const progress=el=>parseFloat(el.style.getPropertyValue('--loaded'));
    const ring=el=>getComputedStyle(el,'::after');
    const step=(n,dt=.025)=>{for(let i=0;i<n;i++) g.advancePlay(dt); ui.update(dt);};
    g.sound.init=()=>{};g.sound.ready=false;g.enemies.update=()=>{};
    try {
      g.setMode('classic');
      for(const side of ['ct','t']) {
        g.setFaction(side);
        g.beginLevel(1,'new'); g.state='playing';
        ui.hide('start');ui.show('hud');
        for(const id of ['ar','pistol','sniper']) {
          w.reset();
          if(id==='sniper') w.give('sniper');
          w.current=id;w.resetTransient();w.showModel(id);
          const st=w.inv[id];st.mag=2;st.reserve=20;
          w.reload();ui.update(0);
          const start=title.textContent;
          check(active(cross) && active(ammo) && progress(cross)===0 && !start.includes('{'),id+' start');
          check(ring(cross).clipPath.startsWith('polygon(') && ring(cross).borderTopWidth==='3px',id+' ring');
          const empty=ring(cross).clipPath;
          const model=w.models[id], palm=model.lh.children[0], point=p.eye.clone();
          const settled=()=>[model.lh,model.mag].every(node=>node.position.lengthSq()<1e-10 && Math.abs(node.quaternion.w)>.99999);
          const tape=g.replay.tape, contacts=[];
          let last=0,checks=0,grip,travel=0;
          while(w.reloading && checks++<200) {
            const before=tape.sounds.length;
            step(1);
            for(const cue of tape.sounds.slice(before)) if(cue.kind==='reload') {
              const stage=contacts.length,arm=p.avatar.rig.support;
              const contact=stage===2 ? arm.gun.localToWorld(point.copy(arm.action))
                : arm.forearm.localToWorld(point.copy(arm.hand).sub(arm.elbow));
              check(cue.local && stage===cue.value && cue.time===g.time && contact.distanceTo(cue)<1e-5,id+' contact');
              check(tape.at(tape.count-1).time===cue.time && tape.at(tape.count-1).pinned,id+' missing pose');
              contacts.push(checks);
            }
            if(!w.reloading) break;
            const at=progress(cross);
            check(at>last && at<1 && Math.abs(at-w.reloadProgress)<.0001,id+' progress at '+w.reloadT);
            check(Math.abs(at-parseFloat(ammo.style.getPropertyValue('--reload'))/100)<.001,id+' bar');
            if(checks===12) check(ring(cross).clipPath!==empty,id+' painted progress');
            if(at>=.15 && at<=.58) {
              // Project the physical contact point back into the moving
              // magazine. A wrist turn must not let the palm slide off it.
              palm.localToWorld(point.set(0,-.015,-.046));
              model.mag.worldToLocal(point);
              grip??=point.clone();
              check(point.distanceTo(grip)<1e-5,id+' grip');
              travel=Math.max(travel,model.mag.position.length());
            }
            check(!/\b0\.0\s*(s|秒)/.test(title.textContent),id+' early ready');
            last=at;
          }
          check(st.mag>2 && st.mag+st.reserve===22 && !w.reloading && !active(cross) && !active(ammo),id+' finish');
          check(grip && travel>.35 && settled(),id+' exchange and return');
          check(contacts.join()===[.15,.56,.78].map(k=>Math.ceil(k*checks)).join(),id+' sound timing');
          rows.push({side,id,start,checks,travel,contacts});
        }
        if(side==='ct') {g.state='paused';g.toMenu();}
      }
      w.reset();w.inv.ar.mag=0;
      step(16);
      check(w.reloading && active(cross),'automatic reload');
      const gun=w.models.ar,angle=gun.group.quaternion.clone();
      w.select('pistol');step(1);
      check(!active(cross) && !active(ammo) && !active(title),'manual cancel');
      check(gun.group.quaternion.angleTo(angle)<.26,'lower from current pose');
      w.select('ar');step(16);
      check(!w.interruptedReload && w.current==='ar' && !w.inv.ar.mag,'reverse draw');
      w.reset();w.inv.ar.mag=3;w.reload();step(20);
      const at=g.time,ready=progress(cross),bar=ammo.style.getPropertyValue('--reload');
      const mag=gun.mag.position.clone(),hand=gun.lh.position.clone();
      w.throwNade('frag');step(6);
      const paused=g.time;
      check(!active(cross) && title.textContent===g.translate('hud.reloadPaused') &&
        ammo.style.getPropertyValue('--reload')===bar,'quick throw');
      step(24);
      check(active(cross) && progress(cross)>ready,'resume');
      const more=g.time;
      const bullets=w.inv.ar.mag, sounds=g.replay.tape.sounds.filter(s=>s.kind==='reload').length;
      p.takeDamage(300,'fall',null,'');
      step(2);
      check(!active(cross) && !active(ammo),'death');
      step(100);g.replay.open();g.replay.play(false);
      check(w.inv.ar.mag===bullets && g.replay.tape.sounds.filter(s=>s.kind==='reload').length===sounds,
        'reload continued after death');
      const replay=ui.$('replay-aim');
      const seek=t=>{g.replay.seek(t-g.replay.track.startTime);g.replay.update(performance.now(),'low');};
      seek(at);check(active(replay) && Math.abs(progress(replay)-ready)<.025 &&
        ring(replay).clipPath.startsWith('polygon('),'seek loaded portion');
      const copy=node=>g.replay.world.targets[g.replay.tape.nodes.indexOf(node)];
      check(copy(gun.mag).position.distanceTo(mag)<.04 && copy(gun.lh).position.distanceTo(hand)<.04,'seek reload pose');
      seek(paused);check(!active(replay),'seek throw');
      seek(more);check(active(replay) && progress(replay)>ready,'seek resumed');
      return rows;
    } finally {
      if(g.state==='replay') g.replay.close();
      g.enemies.update=saved.update;g.state='paused';g.toMenu();g.setMode(mode);g.setFaction(faction);
      g.sound.init=saved.init;g.sound.ready=saved.ready;
    }
  });
  assert.equal(rows.length,6);
  assert.deepEqual(rows.map(row=>row.checks),[86,62,124,98,62,124]);
  return rows;
}

export async function checkCrossfire(page) {
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,p=g.player,{mode}=g,{ready,init}=g.sound;
    const update=g.enemies.update;
    g.sound.init=()=>{};g.sound.ready=false;g.setMode('classic');g.beginLevel(1,'new');g.state='playing';
    g.ui.hide('start');g.ui.show('hud');
    g.enemies.update=()=>{};
    try {
      const pi=Math.PI,live=g.ui.el.dirs,replay=g.replay;
      const steps=count=>{for(let k=0;k<count;k++)g.advancePlay(.025);};
      const shot=(angle,height,value=1)=>{
        const source=p.eye.clone();
        source.x+=Math.sin(angle)*15;source.z-=Math.cos(angle)*15;source.y+=height;
        p.takeDamage(value,'bullet',source,'ALPHA');
        source.x+=20;
      };
      const read=root=>[...root.children].map(a=>[a.style.transform,a.dataset.level,a.classList.contains('heavy')]);
      steps(5);
      shot(pi-.04,-5);shot(-pi+.02,-5);shot(pi*.5,0);
      shot(0,5,30);
      for(let k=0;k<8;k++) {steps(1);shot(-pi*.5+.01*k,0);}
      steps(1);g.ui.update(0);
      const mid=g.time,arcs=read(live);
      const edge=g.ui.el.vig,{width,height}=edge;
      const pixels=edge.getContext('2d').getImageData(0,0,width,height).data;
      const alpha=(u,v)=>pixels[(Math.floor(v*height)*width+Math.floor(u*width))*4+3];
      const vignette=alpha(.5,.5)===0 && alpha(.75,.5)===0 && alpha(0,.5)>40 &&
        alpha(0,0)>alpha(0,.5) && Number(edge.style.opacity)>0;
      const show=live.querySelector('[data-level="1"]');
      const arc=show.querySelector('path');
      const ink=getComputedStyle(arc);
      const solid=ink.stroke!=='none' && parseFloat(ink.strokeWidth)>=4 &&
        ink.vectorEffect==='non-scaling-stroke' && arc.getTotalLength()>75;
      const pulse=Number(show.style.opacity);
      let error=0,lean=0;
      for(const yaw of [0,pi*.47,pi,-2.4,pi*7]) {
        p.yaw=yaw;g.ui.update(0);
        const rect=show.firstChild.getBoundingClientRect();
        const actual=Math.atan2(rect.x+rect.width/2-innerWidth/2,innerHeight/2-rect.y-rect.height/2);
        error=Math.max(error,Math.abs(Math.atan2(Math.sin(actual-yaw),Math.cos(actual-yaw))));
        lean=Math.max(lean,Math.abs(rect.width-17),Math.abs(rect.height-15));
      }
      const frozen=pulse===Number(show.style.opacity) && JSON.stringify(read(live))===JSON.stringify(arcs);
      steps(52);g.ui.update(0);
      const faded=live.hidden && !live.childElementCount;
      g.finish();replay.open();replay.play(false);
      const review=document.getElementById('replay-dir');
      const seek=time=>{replay.seek(time-replay.track.startTime);replay.update(performance.now(),'low');};
      seek(mid);
      const same=JSON.stringify(read(review))===JSON.stringify(arcs);
      seek(.04);const early=review.hidden;
      seek(mid);const back=JSON.stringify(read(review))===JSON.stringify(arcs);
      replay.close();
      return {arcs,solid,vignette,error,lean,frozen,faded,same,early,back,cleared:!review.childElementCount};
    } finally {
      if(g.state==='replay') g.replay.close();
      g.enemies.update=update;g.state='paused';g.toMenu();g.setMode(mode);
      g.sound.init=init;g.sound.ready=ready;
    }
  });
  assert.equal(result.arcs.length,4);
  assert.deepEqual(result.arcs.map(a=>a[1]).sort(),['-1','0','0','1']);
  assert.equal(result.arcs.filter(a=>a[2]).length,1);
  assert.ok(result.error<.005 && result.lean<.1,JSON.stringify(result));
  for(const k of ['solid','vignette','frozen','faded','same','early','back','cleared']) assert.ok(result[k],k);
  return result;
}
