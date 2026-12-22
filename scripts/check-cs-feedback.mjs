import assert from 'node:assert/strict';

export async function checkReloadCue(page) {
  const rows=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,p=g.player,w=g.weapons,ui=g.ui,{mode,faction}=g;
    const saved={init:g.sound.init,ready:g.sound.ready,update:g.enemies.update};
    const cross=ui.el.cross,ammo=ui.el.ammo,title=ui.el.weapon;
    const rows=[];
    const check=(ok,name)=>{if(!ok) throw Error('Reload cue · '+name);};
    const active=el=>el.classList.contains('loading');
    const progress=el=>parseFloat(el.style.getPropertyValue('--loaded'));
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
          const mask=getComputedStyle(cross,'::after');
          check(mask.maskImage.includes('radial-gradient') && mask.backgroundImage.includes('conic-gradient'),id+' ring');
          let last=0,checks=0;
          while(w.reloading && checks++<200) {
            step(1);
            if(!w.reloading) break;
            const at=progress(cross);
            check(at>last && at<1 && Math.abs(at-w.reloadProgress)<.0001,id+' progress at '+w.reloadT);
            check(Math.abs(at-parseFloat(ammo.style.getPropertyValue('--reload'))/100)<.001,id+' bar');
            check(!/\b0\.0\s*(s|秒)/.test(title.textContent),id+' early ready');
            last=at;
          }
          check(st.mag>2 && st.mag+st.reserve===22 && !w.reloading && !active(cross) && !active(ammo),id+' finish');
          rows.push({side,id,start,checks});
        }
        if(side==='ct') {g.state='paused';g.toMenu();}
      }
      w.reset();w.inv.ar.mag=0;
      step(16);
      check(w.reloading && active(cross),'automatic reload');
      w.select('pistol');step(1);
      check(!active(cross) && !active(ammo) && !active(title),'manual cancel');
      w.reset();w.inv.ar.mag=3;w.reload();step(20);
      const at=g.time,ready=progress(cross),bar=ammo.style.getPropertyValue('--reload');
      w.throwNade('frag');step(6);
      const paused=g.time;
      check(!active(cross) && title.textContent===g.translate('hud.reloadPaused') &&
        ammo.style.getPropertyValue('--reload')===bar,'quick throw');
      step(24);
      check(active(cross) && progress(cross)>ready,'resume');
      const more=g.time;
      p.takeDamage(300,'fall',null,'');
      step(2);
      check(!active(cross) && !active(ammo),'death');
      step(100);g.replay.open();g.replay.play(false);
      const replay=ui.$('replay-aim');
      const seek=t=>{g.replay.seek(t-g.replay.track.startTime);g.replay.update(performance.now(),'low');};
      seek(at);check(active(replay) && Math.abs(progress(replay)-ready)<.025,'seek loaded portion');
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
      const show=live.querySelector('[data-level="1"]');
      const solid=getComputedStyle(show,'::before').maskImage.includes('radial-gradient');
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
      return {arcs,solid,error,lean,frozen,faded,same,early,back,cleared:!review.childElementCount};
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
  for(const k of ['solid','frozen','faded','same','early','back','cleared']) assert.ok(result[k],k);
  return result;
}
