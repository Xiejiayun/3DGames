export async function checkBlasts(page) {
  return page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,p=g.player,{mode}=g,ready=g.sound.ready;
    const check=(ok,name)=>{if(!ok) throw Error('Blast · '+name);};
    await Promise.all(g.maps.map((_,i)=>g.loadMap(i)));
    g.setMode('classic');
    g.sound.ready=false;
    g.beginLevel(1,'new');g.state='playing';
    const {world,map}=g,{drums}=map,actor=g.enemies.list[0];
    const motion=g.reduceMotion.mode;
    for(const e of g.enemies.list) e.alive=e===actor;
    try {
      map.drums=[];
      const probe=(scene,origin,target,stance='stand')=>{
        g.world=scene;
        p.reset(false);
        p.body.pos.set(...target);p.yaw=stance==='back'?Math.PI:0;
        if(stance==='crouch') {p.crouch();p.eyeH=1;}
        actor.body.pos.copy(p.body.pos);actor.body.vel.set(0,0,0);
        actor.hp=300;actor.kneelK=Number(p.crouching);
        p.shield=actor.shield=Number(stance==='shield');
        p.applyCamera();g.ui.whiteK=0;
        g.fx.reset();
        const gr=g.grenades.spawn('frag',...origin,0,0,0);
        gr.rest=true;gr.fuse=.01;
        g.ui.blasts.update(g);
        const marker=document.querySelector('.ni.on');
        check(marker,'missing warning');
        const covered=marker.classList.contains('covered');
        check(marker.classList.contains('hot')!==covered,'warning emphasis');
        g.grenades.update(.02);
        g.time+=.04;
        g.fx.update(.04);
        const lamp=g.fx.lights.find(l=>l.t>0 && l.burst);
        const effects=g.fx.detonations,core=effects.volumes.pool[0];
        const light=lamp?.light.intensity??0,glow=core.material.uniforms.burn.value.x;
        const ring=effects.front.mesh.visible;
        return {loss:100-p.health,bump:p.body.vel.length(),bot:300-actor.hp,
          botBump:actor.body.vel.length(),flash:g.ui.whiteK,covered,light,glow,ring};
      };
      const safe=s=>![s.loss,s.bump,s.bot,s.botBump,s.flash].some(v=>v!==0);
      const decks=[];
      for(const m of g.maps) for(const c of m.overpasses) {
        const x=(c.minX+c.maxX)/2,z=(c.minZ+c.maxZ)/2;
        for(const [from,to] of [[c.maxY,0],[0,c.maxY]]) {
          const s=probe(m.world,[x,from+.11,z],[x,to,z]);
          check(safe(s)&&s.covered&&!s.light&&!s.glow&&!s.ring,m.key+' deck '+from+' to '+to);
          g.fx.reset();
          g.fx.tracer(x,from+1.42,z,x+6,from+1.42,z);
          g.fx.update(0);
          const muzzle=g.fx.puffs.find(p=>p.on && p.muzzle);
          check(muzzle && !muzzle.sprite.visible && !g.fx.lights.some(s=>s.t),m.key+' flash crossed deck');
          decks.push([m.key,from,to]);
        }
        // A detonation just below the deck used to place even the
        // initial fireball and spark emitters above the slab.
        g.world=m.world;
        g.fx.reset();
        g.fx.explosion(x,c.minY-.2,z);
        const inDeck=(x,y,z)=>x>c.minX && x<c.maxX && z>c.minZ && z<c.maxZ && y>=c.minY;
        const fx=g.fx,field=fx.detonations;
        fx.update(0);
        for(let i=0;i<18;i++) {
          const {instanceCount,attributes:{center}}=field.embers.geometry;
          if(i===0) check(instanceCount>0 && field.volumes.pool[0].visible,'missing explosion');
          for(let j=0;j<instanceCount;j++) {
            check(!inDeck(center.getX(j),center.getY(j),center.getZ(j)),m.key+' spark crossed deck');
          }
          check(field.volumes.pool[0].material.uniforms.grid.value.w>0,m.key+' unmasked plume');
          for(const l of fx.lights) if(l.t>0) check(l.light.position.y<c.minY,m.key+' light above deck');
          g.time+=1/30;
          fx.update(1/30);
        }
      }
      check(decks.length===8,'all four decks');
      check(g.hints.blastCover && g.ui.el.tip.textContent===g.translate('hint.blastCover'),'cover hint');
      const scene=map.world=new world.constructor();
      scene.addBox(-8,-1,-9,8,0,9,{ground:true});
      const test=stance=>probe(scene,[0,.11,-4],[0,0,0],stance);
      g.reduceMotion.mode='system';
      const open=test(),adjusted=g.reduceMotion.matches;
      const field=g.fx.detonations;
      g.reduceMotion.mode='reduced';
      g.fx.update(0);
      check(!field.front.mesh.visible && field.volumes.pool[0].material.uniforms.burn.value.x<.15,'paused motion change');
      const reduced=test();
      check(reduced.loss===open.loss && reduced.bump===open.bump && reduced.bot===open.bot,'damage unchanged');
      check(reduced.light>0 && reduced.glow>0 && reduced.glow<.15 && !reduced.ring,'soft glow');
      if(!adjusted) check(open.ring && reduced.light<.01*open.light && reduced.glow<.2*open.glow,'reduced light');
      g.reduceMotion.mode=motion;
      const back=test('back'),shield=test('shield');
      check(open.loss>60 && open.bump>8 && open.bot>120 && open.botBump>6 &&
        open.light>0 && open.flash>.5 && !open.covered,'open range');
      check(back.loss===open.loss && !back.flash,'look away');
      check(safe(shield) && !shield.covered,'spawn shield');
      const wall=scene.addBox(-4,0,-1.05,4,.95,-.8);
      const partial=test(),duck=test('crouch');
      check(partial.loss>0 && partial.loss<open.loss && partial.bump<open.bump &&
        partial.bot>0 && partial.bot<open.bot && partial.botBump<open.botBump && !partial.covered,'low wall');
      check(safe(duck)&&duck.covered,'duck');
      wall.maxY=2.3;
      const solid=test();
      check(safe(solid) && !solid.light && !solid.glow && !solid.ring,'solid wall');
      g.time+=.75;g.fx.update(.75);
      check(!field.front.mesh.visible && !g.fx.lights.some(l=>l.light.intensity) &&
        field.volumes.pool[0].visible,'lingering smoke after flash');
      g.time+=3.2;g.fx.update(3.2);
      check(!field.history.length && !field.embers.visible && !field.volumes.pool[0].visible,'burst expired');
      const col=scene.addBox(-.3,0,-.3,.3,.9,.3);
      const drum=col.drum={x:0,y:.45,z:0,col,hot:true,fuse:0,hp:60};
      map.drums.push(drum);
      map.blastDrums(0,.11,-4,6);
      check(!drum.fuse && drum.hp===60,'chain through wall');
      wall.noRay=true;
      map.blastDrums(0,.11,-4,6);
      check(drum.fuse>0 && drum.fuse<.2,'chain blocked by target');
      return {decks,open,reduced,partial,duck,back,shield};
    } finally {
      g.reduceMotion.mode=motion;
      map.drums=drums;
      g.world=map.world=world;
      g.state='paused';g.toMenu();g.setMode(mode);
      g.sound.ready=ready;
    }
  });
}

// Simulate input transitions between animation frames and trace against the
// actual articulated models. Keep the browser's real collision world and HUD.
export async function checkCoverShots(page) {
  return page.evaluate(()=>{
    const g=MIDNIGHT_PORT,w=g.weapons,i=g.input,p=g.player,tape=g.replay.tape;
    const {world,mode,faction}=g, ready=g.sound.ready;
    const check=(ok,name)=>{if(!ok) throw Error('Cover shot · '+name);};
    const test=back=>{
      g.beginLevel(1,'new');
      g.state='playing';
      const actor=g.enemies.list[0];
      for(const e of g.enemies.list) e.alive=e===actor && back!=='drum';
      actor.body.pos.set(0,0,-9);actor.yaw=Math.PI;actor.kneelK=0;actor.animate(0);actor.hp=100;
      const scene=g.world=new world.constructor(), h=back==='drum'?.52:1.2;
      p.body.pos.set(0,0,0);p.yaw=p.pitch=0;p.applyCamera();
      g.camera.position.set(0,h,0);g.camera.lookAt(0,h,-10);g.camera.updateMatrixWorld();
      scene.addBox(-30,-1,-30,30,0,30,{ground:true});
      scene.addBox(-1,0,-4.3,1,2.5,-3,{mat:'wood'});
      const nearby=g.enemies.list[1];
      nearby.alive=true;
      nearby.body.pos.set(.8,0,-6);
      nearby.shield=back==='drum' ? 1 : 0;
      nearby.kneelK=0;nearby.animate(0);
      if(back==='wall') scene.addBox(.15,0,-6.5,.3,2,-5.5);
      if(back==='wall') scene.addBox(-2,0,-7.5,2,2.5,-7,{mat:'concrete'});
      const drum={hot:true,fuse:0,x:0,z:-7.3,hp:60};
      if(back==='drum') {
        const box=scene.addBox(-.3,0,-7.6,.3,.9,-7,{mat:'metal'});
        box.drum=drum;box.round=true;
      }
      tape.record(g);
      g.time=.1;i.firePressed=true;w.update(1/60);tape.record(g);
      check(nearby.flinch===(back==='actor' ? .3 : 0),'protected or exposed bystander');
      check((nearby.hitPose.near===g.time)===(back==='actor') && actor.hitPose.near<0,'near miss reaction');
      const lines=tape.events.filter(e=>e.kind==='line');
      check(lines.length===2 && lines[0].bz===-3 && lines[0].barrel &&
        lines[1].az===-4.3 && !lines[1].barrel && lines[1].travel===4.3,'two segments');
      const [a,b]=lines,dist=-b.bz,speed=Math.min(340,(dist+8.5)/.075);
      const at=d=>.1+Math.max(0,d-2.5)/speed;
      const entryAt=at(Math.hypot(a.bx-a.ax,a.by-a.ay,a.bz-a.az)),exitAt=at(-b.az),endAt=at(dist);
      const stamps=[entryAt,exitAt,endAt];
      const marksAt=time=>stamps.slice(0,back==='wall'?3:2).filter(t=>t<=time+1e-7).length;
      const same=(a,b)=>Math.abs(a-b)<1e-7;
      const step=time=>{
        const dt=time-g.time;
        g.time=time;g.fx.update(dt);
        check(g.fx.decals.marks.length===marksAt(time),'early or missing mark at '+time);
      };
      check(g.stats.shots===1 && g.stats.hits===Number(back==='actor'),'one trigger press');
      const hit=tape.events.find(e=>e.kind==='hit');
      check(!!hit?.through===(back==='actor') &&
        g.ui.el.hit.classList.contains('through')===(back==='actor'),'feedback');
      const behind=g.fx.tracers.find(t=>t.on && t.oz===-4.3);
      check(behind && !behind.mesh.visible,'premature exit');
      step(exitAt-.0001);
      check(!behind.mesh.visible && tape.surfaces.fragments.length===1,'tracer outran the first splinters');
      step(exitAt+.0001);
      check(behind.mesh.visible && behind.mesh.position.z < -4.3,'exit segment');
      step(endAt-.0001);
      check(tape.surfaces.fragments.length===2 && !drum.fuse && drum.hp===60,'early second impact');
      step(endAt+.007);
      const marks=g.fx.decals.marks.map(m=>+m[0].z.toFixed(3));
      check(marks[0]===-2.998 && marks[1]===-4.302,'entry and exit marks');
      const debris=tape.surfaces.fragments;
      const entry=debris[0]?.poly,exit=debris[1]?.poly;
      // The isolated drum is a collision-only volume, with no render model.
      check(debris.length===(back==='actor'?2:3) && entry.wood && entry.cloud && exit.wood && !exit.cloud &&
        exit.points[2]<-4.3 && exit.n<entry.n,'outgoing splinters');
      for(const list of [debris,tape.surfaces.decals]) {
        check(list.every((m,k)=>same(m.time,stamps[k])),'impact detached from tracer');
      }
      if(back==='wall') check(marks[2]===-6.998 && actor.hp===100,'second wall');
      if(back==='drum') check(Math.abs(drum.hp-44.6)<.001 && drum.fuse>0,'second contact');
      if(back==='actor') check(Math.abs(actor.hp-84.6)<.001,'reduced damage');
      const impacts=tape.sounds.filter(cue=>cue.kind==='impact');
      check(impacts.length===(back==='actor'?1:2) && impacts[0].value==='wood' && impacts[0].z===-3 &&
        same(impacts[0].time,entryAt) && (back==='actor' || same(impacts[1].time,endAt) &&
        impacts[1].value===(back==='drum'?'metal':'concrete')),'material audio');
      if(back==='drum') check(same(tape.sounds.find(s=>s.kind==='drum').time,endAt),'early ignition');
      g.time=.35;g.fx.scorches.scorch(scene,0,.2,-1);
      g.world=world;
      g.time=.8;g.finish();g.replay.open();g.replay.play(false);
      const seek=t=>{g.replay.seek(t);g.replay.update(performance.now(),'low');};
      const view=g.replay.world,{decals,scorches}=view.surfaces;
      const confirm=document.getElementById('replay-hit');
      seek(.101);
      check(view.lines.filter(m=>m.visible).length===1,'early replay segment');
      check(confirm.hidden===(back!=='actor') &&
        confirm.classList.contains('through')===(back==='actor'),'penetration marker');
      for(const time of [exitAt-.0001,exitAt+.0001,endAt-.0001,endAt+.0001,exitAt-.0001]) {
        seek(time);
        check(decals.marks.length===marksAt(time),'replay impact timing at '+time);
      }
      seek(.14);
      check(decals.marks.length===marks.length && decals.marks.every((poly,i)=>poly===g.fx.decals.marks[i]) &&
        decals.mesh.geometry!==g.fx.decals.mesh.geometry && !scorches.mesh.visible,'replay faces');
      check(view.lines.filter(m=>m.visible).length===2 && !view.blasts.some(m=>m.visible),
        'unexpected second muzzle flash');
      if(back==='actor') {
        check(document.getElementById('replay-event').textContent.includes(g.translate('review.through')),'replay label');
        seek(.26);
        check(+confirm.style.opacity===.5 && !confirm.hidden,'marker fade');
      }
      seek(.35);
      check(confirm.hidden,'expired confirmation');
      check(scorches.mesh.visible && scorches.marks[0]===g.fx.scorches.marks[0],'replay scorch');
      seek(.099);
      check(confirm.hidden && !confirm.classList.contains('through'),'premature confirmation');
      check(!decals.mesh.visible && !scorches.mesh.visible,'scrub before impact');
      check(!view.surfaces.fragments.mesh.visible && !view.surfaces.fragments.dust.visible,'premature splinters');
      const r=g.replay;
      r.toggleShots();r.update(performance.now(),'low');
      const shot=view.shot;
      check(r.shots.length===1 && shot===r.shots[0] && shot.through==='wood' &&
        shot.entry===3 && shot.exit===4.3 && Math.abs(shot.distance+lines[1].bz)<1e-6 &&
        shot.result===({actor:'hit',wall:'concrete',drum:'drum'})[back],'incorrect shot path');
      check(!document.getElementById('replay-impact').hidden && !view.lines.some(m=>m.visible) &&
        !view.flash.intensity && confirm.hidden,'obscured shot inspection');
      if(back==='actor') check(Math.abs(shot.lost-15.4)<1e-5 &&
        document.getElementById('replay-event').textContent.includes('−15 HP'),'penetration damage');
      r.toggleShots();r.update(performance.now(),'low');
      check(!view.shot && document.getElementById('replay-impact').hidden &&
        view.lines.some(m=>m.visible) && view.flash.intensity>0,'missing original tracer');
      g.replay.close();
      check(g.fx.decals.mesh.visible && g.fx.scorches.mesh.visible,'preserve live marks');
      g.toMenu();
      return {end:lines[1].bz,marks};
    };
    try {
      g.setMode('classic');g.setFaction('ct');g.sound.ready=false;
      w.currentSpread=()=>0;
      return {actor:test('actor'),wall:test('wall'),drum:test('drum')};
    } finally {
      delete w.currentSpread;g.world=world;g.sound.ready=ready;
      if(g.state==='replay') g.replay.close();
      g.pause();g.toMenu();g.setMode(mode);g.setFaction(faction);
    }
  });
}

// A long round is still airborne when the next tap hits a side wall.
// Seek around each arrival, also from the offset third-person barrel.
export async function checkShotArrival(page) {
  return page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,{mode,sound,world,player:p,weapons:w,camera,fx,input,replay}=g;
    const {ready}=sound,site=g.map.key,oldPress=input.firePressed,tape=replay.tape;
    const check=(ok,msg)=>{if(!ok) throw Error('Shot arrival · '+msg);};
    const close=(a,b)=>Math.abs(a-b)<1e-7;
    try {
      g.setMode('classic');await g.setSite('pier');sound.ready=false;
      g.beginLevel(1,'new');g.state='playing';
      for(const e of g.enemies.list) e.alive=false;
      const scene=g.world=new world.constructor();
      scene.addBox(-125,-1,-125,125,0,125,{ground:true});
      scene.addBox(-3,0,-111,3,4,-110,{mat:'concrete'});
      scene.addBox(7,0,-2,8,4,2,{mat:'metal'});
      w.currentSpread=()=>0;
      p.body.pos.set(0,0,0);p.yaw=p.pitch=0;
      p.applyCamera();p.avatar.update(0);tape.record(g);
      const shoot=(at,x,z)=>{
        g.time=at;
        camera.position.set(0,1.4,0);camera.lookAt(x,1.4,z);camera.updateMatrixWorld();
        w.cool=0;input.firePressed=true;w.update(1/60);input.firePressed=false;
        fx.update(1/60);tape.record(g);
        const line=tape.events.find(e=>e.kind==='line' && e.time===at);
        const d=Math.hypot(line.bx-line.ax,line.by-line.ay,line.bz-line.az);
        return {line,at:at+(d-2.5)/Math.min(340,(d+8.5)/.075)};
      };
      const far=shoot(.1,0,-110),near=shoot(.3,7,0);
      check(near.at<far.at && !fx.decals.marks.length,'trigger showed a mark');
      const shots=[near,far];
      let seeks=0,maxGap=0;
      const advance=time=>{
        const dt=time-g.time;g.time=time;fx.update(dt);tape.record(g);
      };
      for(const [i,shot] of shots.entries()) {
        advance(shot.at-.0001);
        check(fx.decals.marks.length===i && fx.fragments.history.length===i,'early live contact');
        advance(shot.at+.012);
        check(fx.decals.marks.length===i+1 && fx.fragments.history.length===i+1,'missed late frame');
      }
      const impacts=tape.sounds.filter(s=>s.kind==='impact');
      for(const list of [impacts,tape.surfaces.decals,tape.surfaces.fragments])
        check(list.length===2 && list.every((v,i)=>close(v.time,shots[i].at)),'wrong recorded order');
      check(impacts[0].value==='metal' && impacts[1].value==='concrete','wrong materials');
      advance(.7);
      g.finish();replay.open();replay.play(false);
      const view=replay.world;
      for(const follow of [false,true]) {
        replay.view(follow);
        for(const i of [1,0,1,0]) for(const delta of [-.0001,0,.0001]) {
          const {line,at}=shots[i];
          replay.seek(at+delta);replay.update(performance.now(),'low');
          check(view.following===follow,'unexpected camera');
          const layer=view.surfaces.decals;
          check(layer.marks.length===i+Number(delta>=0),'replay mark timing');
          const end=camera.position.clone().set(line.bx,line.by,line.bz);
          let gap=Infinity;
          for(const mesh of view.lines) if(mesh.visible) {
            const tip=mesh.position.clone().set(0,0,mesh.scale.z*.5).applyQuaternion(mesh.quaternion).add(mesh.position);
            gap=Math.min(gap,end.distanceTo(tip));
          }
          if(delta>=0) maxGap=Math.max(maxGap,gap);
          check(delta<0 ? gap>.001 && gap<.1 : gap<.00001,'tip distance '+gap);
          seeks++;
        }
      }
      return {seeks,maxGap};
    } finally {
      replay.close();g.world=world;input.firePressed=oldPress;delete w.currentSpread;
      g.pause();g.toMenu();g.setMode(mode);await g.setSite(site);sound.ready=ready;
    }
  });
}

export async function checkAttribution(page) {
  return page.evaluate(()=>{
    const g=MIDNIGHT_PORT,{mode,player,ui}=g,ready=g.sound.ready;
    const check=(ok,name)=>{if(!ok) throw Error('Credit · '+name);};
    const result=[];
    try {
      g.sound.ready=false;
      for(const mode of ['rescue','classic']) {
        g.setMode(mode);g.beginLevel(1,'new');g.state='playing';
        const initial=player.cash,total=g.best.kills;
        const [first,second,last]=g.enemies.list;
        const site=g.map.nav.nodes.find(n=>n.y===0 && g.world.bodyFree(n.x,0,n.z,.45,10));
        const drop=actor=>{
          // Isolate the landing from the regular sight and patrol updates.
          actor.sense=actor.think=()=>{};
          const b=actor.body;
          b.pos.set(site.x,6,site.z);b.vel.set(0,0,0);b.onGround=false;b.landed=0;
          for(let i=0;i<100 && !b.landed;i++) {g.time+=.02;actor.update(.02);}
          check(b.landed>0,'landing');
        };
        drop(first);
        check(first.alive && first.hp<first.maxHp && first.hpShow<=0 && !first.alerted && !first.hasLast,'no false alert');
        second.hp=1;
        drop(second);
        const feed=ui.el.feed.lastElementChild;
        check(!second.alive && feed.querySelector('.foe')?.textContent===second.name &&
          feed.querySelector('.wp')?.textContent===g.translate('feed.fall') && !feed.querySelector('.who'),'self fall');
        first.damage(999,{by:last.name,weapon:g.translate('feed.frag'),blast:true});
        check(ui.el.feed.lastElementChild.querySelectorAll('.foe').length===2,'same team');
        for(const e of g.enemies.list) if(e!==last) e.alive=false;
        last.hp=1;drop(last);
        check(!g.enemies.aliveCount && g.loot.items.length===3 && !!g.endWin===(mode==='classic'),'progression');
        check(player.cash===initial && !g.stats.kills && g.best.kills===total &&
          !g.replay.tape.events.some(e=>e.kind==='hit' || e.kind==='kill'),'unearned kill');
        result.push(mode);
        g.state='paused';g.toMenu();
      }
      return result;
    } finally {
      if(g.state!=='menu'){g.state='paused';g.toMenu();}
      g.setMode(mode);g.sound.ready=ready;
    }
  });
}

export async function checkTriggerTiming(page) {
  return page.evaluate(()=>{
    const g=MIDNIGHT_PORT,w=g.weapons,i=g.input,p=g.player,ui=g.ui;
    const {mode}=g,{ready,init}=g.sound,{fallback}=i;
    const check=(ok,name)=>{if(!ok) throw Error('Trigger timing · '+name);};
    const tap=()=>{
      for(const name of ['mousedown','mouseup']) document.dispatchEvent(new MouseEvent(name,{button:0}));
    };
    const select=id=>{
      i.release();w.reset();w.give('sniper');w.current=id;w.resetTransient();
      p.recoil.reset();p.pitch=-.4;p.applyCamera();
    };
    const tick=dt=>{g.time+=dt;w.update(dt);};
    let taps=0,reloads=0;
    try {
      g.sound.ready=false;g.sound.init=()=>{};i.fallback=true;
      g.setMode('classic');g.beginLevel(1,'new');g.state='playing';p.update(0);
      for(const hz of [25,28,30,48,75,144]) {
        select('pistol');
        const start=g.stats.shots;
        let count=0,last=-1;
        for(let j=1;j<=Math.ceil(2.22*hz);j++) {
          if(count<15 && j/hz>=count*.15-1e-7) { tap();count++; }
          const fired=g.stats.shots;
          tick(1/hz);
          if(g.stats.shots>fired) {
            const now=g.time-w.sinceShot;
            check(now-last>=.15-1e-7 && Math.abs(now-p.recoil.at)<1e-6,'cadence at '+hz);
            if(w.inv.pistol.mag) check(Math.abs(w.boltK-(1-16*w.sinceShot))<1e-5,'slide');
            last=now;
          }
        }
        check(g.stats.shots-start===15 && !w.inv.pistol.mag && !w.fireBuf,'dropped taps at '+hz);
        taps+=count;
      }
      for(const id of ['ar','pistol','sniper']) for(const lead of [-.005,0,.005]) {
        select(id);
        const ammo=w.inv[id],full=ammo.mag,window=w.tapWindow;
        ammo.mag=2;w.reload();w.reloadT=.1;
        w.reloadT=.1/w.reloadProgress-window-lead;
        const readyAt=g.time+window+lead;
        tap();tick(0);
        while(g.time<readyAt-1e-7) tick(.033);
        const accepted=lead<=0;
        check(ammo.mag===full-Number(accepted) && !w.reloading,'refill and fire '+id);
        if(accepted) check(Math.abs(p.recoil.at-readyAt)<1e-6,'late input '+id);
        for(let n=0;n<10;n++) tick(.033);
        check(ammo.mag===full-Number(accepted),'queued twice '+id);
        reloads++;
      }
      select('sniper');tap();tick(.035);ui.update(0);
      const {ammo,weapon}=ui.el,cycle=()=>ammo.classList.contains('cycling');
      check(w.cycleT===0 && cycle() && !w.cases.next,'bolt advanced at trigger');
      for(let k=0;k<14;k++) tick(.035);
      check(!w.cases.next,'premature ejection');
      tick(.02);
      check(w.cases.next===1 && w.cases.pool[0].age<=.01,'late case');
      for(let k=0;k<14;k++) tick(.035);
      tap();tick(0);ui.update(0);
      check(weapon.classList.contains('queued') && cycle() &&
        weapon.textContent===g.translate('hud.queuedShot',{s:'0.3'}),'sniper queued');
      document.dispatchEvent(new KeyboardEvent('keydown',{code:'Tab',cancelable:true}));
      check(i.down('Tab') && !w.fireBuf,'map cancel');
      document.dispatchEvent(new KeyboardEvent('keyup',{code:'Tab'}));
      for(let k=0;k<9;k++) tick(.033);
      ui.update(0);
      check(!cycle() && !weapon.classList.contains('queued') && w.inv.sniper.mag===4,'stale queued shot');
      // Hold a guard on a clear lane. Use the real burst, reload and
      // guard clocks, with a fixed random stream and no live rounds.
      const source=g.enemies.list.find(e=>e.role!=='sniper');
      let patrolShots=0;
      for(const hz of [25,27,30,60,144,0]) for(const role of ['rifle','heavy']) {
        const e=Object.create(source),roll=.31;
        const count=role==='heavy' ? 5 : 3;
        const steps=[.011,.04,.007,.025,.02,.021,.01,.034];
        const gap=e.ai.shotGap,pause=.55+roll*.75;
        let time=0,dt,at=.317,empty=0,shots=0;
        Object.assign(e,{role,guard:true,alerted:false,plan:null,planT:90,duckT:0,throwT:0,
          body:{pos:p.body.pos.clone().set(0,38,5)},aim:p.body.pos.clone().set(0,39.2,-5),
          yaw:0,sees:true,seeT:10,aimBand:1,react:0,mag:30,magMax:30,burst:0,pauseT:at,reloadT:0,
          roll:(min=0,max=1)=>min+(max-min)*roll,
          ai:Object.assign(Object.create(source.ai),{say(){}}),
          shoot(){
            check(time>=at-1e-7 && time<at+dt+1e-7,'patrol drift at '+hz);
            shots++;this.mag--;
            if(!this.mag) {empty=time;at=time+2.1+pause;}
            else at+=shots%count ? gap : pause;
          }});
        for(let n=0;shots<34 && time<22;n++) {
          dt=hz?1/hz:steps[n%steps.length];
          time+=dt;e.think(dt);
          if(empty && e.mag) {
            check(time-empty>=2.1-1e-7 && time-empty<2.1+dt+1e-7,'late patrol reload');
            empty=0;
          }
        }
        check(shots===34,'guard failed to resume firing');
        patrolShots+=shots;
      }
      return {taps,reloads,patrolShots};
    } finally {
      i.release();g.state='paused';g.toMenu();g.setMode(mode);
      g.sound.init=init;g.sound.ready=ready;i.fallback=fallback;
    }
  });
}

export async function checkCombat(page) {
  return page.evaluate(() => {
    const g = MIDNIGHT_PORT, w = g.weapons, i = g.input, p = g.player;
    const previous = { fallback:i.fallback, ready:g.sound.ready, faction:g.faction, mode:g.mode };
    const check = (ok, what) => { if (!ok) throw new Error('Combat: ' + what); };
    const press = down => document.dispatchEvent(new MouseEvent(down ? 'mousedown' : 'mouseup', {button:0}));
    const counts = {}, poses = [];
    const begin = () => {
      g.beginLevel(1,'new');
      g.state = 'playing';
      p.update(0);
    };
    i.fallback = true;
    g.setMode('classic');
    for (const [faction, rpm] of [['ct',740],['t',600]]) {
      g.setFaction(faction);
      g.sound.ready = false;
      begin();
      press(true); press(false); w.update(1/30);
      check(g.stats.shots === 1, 'lost a short click');
      for (let k=0; k<10; k++) w.update(1/30);
      check(g.stats.shots === 1, 'released trigger repeated');
      counts[faction] = [];
      for (const fps of [20,24,30,40,60,90,120,144,240]) {
        w.reset();
        press(true);
        for (let frame=0; frame<fps*1.6; frame++) {
          w.update(1/fps);
          const expected = 1 + Math.floor(frame*rpm/(60*fps)+1e-7);
          check(30-w.inv.ar.mag === expected, faction+' cadence at '+fps+' fps, frame '+frame);
        }
        counts[faction].push(30-w.inv.ar.mag);
        press(false);
      }
      w.reset();
      press(true);
      for (let frame=0; frame<110; frame++) w.update(1/30);
      check(w.reloading, 'reload on empty while holding');
      press(false);
      g.ui.update(1/30);
      const ammo = document.querySelector('#ammo');
      check(ammo.classList.contains('loading') && parseFloat(ammo.style.getPropertyValue('--reload')) > 0,'reload readout');
      for (let frame=0; frame<75; frame++) w.update(1/30);
      check(!w.reloading && w.inv.ar.mag===30 && w.inv.ar.reserve===30, 'automatic refill');
      w.sprintBlend = 1;
      press(true); press(false); w.update(1/60);
      check(w.fireBuf>0 && !w.canSprint(), 'sprint release');
      i.release();
      for (let frame=0; frame<20; frame++) w.update(1/60);
      check(w.inv.ar.mag===30, 'paused press fired on resume');

      for (const e of g.enemies.list.slice(0,2)) {
        const a = g.enemies, others = a.list;
        a.list = [e];
        e.body.pos.set(0,0,0); e.yaw = 0; e.animate(0);
        const trace = (x,y,far=12) => a.raycast(x,y,-6,0,0,1,far)?.zone;
        check(trace(0,1.65)==='head' && trace(0,1.2)==='body' && trace(-.095,.32)==='legs', e.name+' standing');
        check(!trace(0,.32) && !trace(0,1.65,5), 'leg gap or cover ignored');
        check(trace(.095,.052)==='legs', 'boot is not part of the leg');
        e.kneel = true; e.kneelK = 1; e.animate(0);
        check(!trace(0,1.65) && trace(0,1.29)==='head', e.name+' kneeling');
        e.kneel = false; e.kneelK = 0; e.speedNow = 5; e.walk = Math.PI/2;
        e.yaw = Math.PI/2; e.animate(0);
        const head = e.rig.head.localToWorld(e.body.pos.clone().set(0,.095,0));
        check(trace(head.x,head.y)==='head','turning and leaning');
        poses.push(e.rig.damageParts[0].name.split('_')[0]);
        a.list = others;
      }
      g.state = 'paused'; g.toMenu();
    }
    g.setFaction(previous.faction); g.setMode(previous.mode);
    // A thin wall close to the camera used to leave the world flash and
    // tracer on the far side even though the crosshair hit the near face.
    begin();
    const actualWorld=g.world;
    g.world=new actualWorld.constructor();
    g.world.addBox(-3,0,-.51,3,4,-.43);
    g.world.addBox(-40,-2,-40,40,0,40,{ground:true});
    p.body.pos.set(0,0,0); p.yaw=p.pitch=0; p.applyCamera();
    for(let frame=0;frame<22;frame++) w.update(1/60);
    check(w.wall>.9,'weapon did not tuck');
    const muzzle=w.muzzleWorld(p.eye.clone());
    const screen=w.models.ar.muzzle.getWorldPosition(p.eye.clone()).project(g.vmCamera);
    check(muzzle.z>-.43 && muzzle.z<0,'muzzle inside cover');
    muzzle.project(g.camera);
    check(Math.hypot(screen.x-muzzle.x,screen.y-muzzle.y)<1e-6,'tracer projection drift');
    press(true); press(false); w.update(1/60);
    check(w.worldFlash.position.z>-.43 && w.worldFlash.intensity>0 && g.stats.shots===1,'flash inside cover');
    w.resetTransient();
    check(!w.models.ar.flash.visible && !w.worldFlash.intensity,'lingering flash after a retry');
    i.ads=true;
    for(let frame=0;frame<22;frame++) w.update(1/60);
    check(w.ads===1 && Math.abs(w.models.ar.group.rotation.y)<.01,'wall shifted the sight');
    i.release();
    p.yaw=Math.PI; p.applyCamera();
    for(let frame=0;frame<36;frame++) w.update(1/60);
    check(w.wall<.01,'weapon stuck after leaving cover');

    const guide=g.grenades.guide;
    const deviations=[];
    for(const type of ['frag','smoke']) {
      g.grenades.reset(); w.reset(); w.current=type; w.resetTransient();
      p.yaw=0; p.pitch=0; p.body.vel.set(0,0,-9); p.applyCamera();
      i.ads=true; guide.update(g);
      check(guide.mesh.visible && guide.mesh.count>2 && guide.bounced && guide.mesh.material.depthTest,'throw guide');
      check(g.grenades.list.length===0 && !g.grenades.clouds.length && w.count(type)===1,'preview affected game');
      const end=guide.end.clone();
      press(true); press(false);
      for(let frame=0;frame<12;frame++) w.update(1/60);
      guide.update(g);
      const gr=g.grenades.list[0];
      check(!guide.mesh.visible && gr && gr.z>-.43,'release through wall');
      for(let frame=0;frame<90;frame++) g.grenades.advance(gr,1/30);
      deviations.push(end.distanceTo(gr));
      check(deviations.at(-1)<.001 && gr.z>0,'preview diverged from live '+type);
      check(g.grenades.clouds.length===Number(type==='smoke'),'smoke emitted more than once');
      i.release();
    }
    g.world=actualWorld;
    begin();
    const ejections=[];
    w.give('sniper');
    for (const id of ['ar','pistol','sniper']) for (const aim of [false,true]) {
      w.current=id; w.resetTransient(); i.ads=aim;
      p.yaw=.85; p.pitch=.08; p.applyCamera();
      for(let frame=0;frame<30;frame++) w.update(.02);
      const anchor=w.models[id].eject;
      const local=anchor.getWorldPosition(p.eye.clone()).project(g.vmCamera);
      w.ejectShell(w.models[id],true);
      const shell=w.cases.pool[0], origin=shell.pos.clone();
      const projected=origin.clone().project(g.camera);
      const error=Math.hypot(local.x-projected.x,local.y-projected.y);
      check(error<1e-6,'ejection point '+id);
      p.yaw+=1.5; p.applyCamera();
      w.cases.update(0,g.map,g.sound,false);
      check(shell.pos.equals(origin) && w.cases.mesh.parent===g.scene,'case followed camera');
      w.resetTransient();
      press(true); press(false); w.update(1/60);
      check(w.cases.next===(id==='sniper'?0:1),'early or missing case '+id);
      for(let frame=0;frame<40;frame++) w.update(1/60);
      check(w.cases.next===1,'case count '+id);
      ejections.push({id,aim,error});
      i.release();
    }
    begin();
    check(!w.cases.mesh.visible && !w.cases.mesh.count,'stale brass after reset');
    w.throwNade('frag'); w.select('pistol');
    for (let k=0; k<40; k++) w.update(1/60);
    check(w.frags===0 && g.grenades.list.length===1 && w.current==='pistol', 'switch lost a throw');
    w.throwNade('smoke');
    check(w.smokes===1, 'throw cooldown ignored');
    press(true);
    for (let k=0; k<30; k++) w.update(1/30);
    press(false);
    check(w.inv.pistol.mag===14, 'single fire repeated');
    w.throwNade('smoke');
    p.alive = false;
    for (let k=0; k<12; k++) w.update(1/60);
    check(w.smokes===1 && g.grenades.list.length===1, 'throw after death');
    begin();
    g.ui.hideOverlays();
    const markers=()=>[...document.querySelectorAll('.ni.on')];
    const at=(x,z,fuse)=>{
      const grenade=g.grenades.spawn('frag',p.eye.x+x,p.eye.y,p.eye.z+z,0,0,0);
      grenade.rest=true; grenade.fuse=fuse;
      return grenade;
    };
    at(0,-5,2.8);
    const urgent=at(.1,-4,.6);
    at(0,6,1.5);
    g.grenades.update(.02); g.ui.blasts.update(g);
    const [hot,other]=markers();
    check(markers().length===2 && hot.classList.contains('hot') && !other.classList.contains('hot'),'clustered grenade bearings');
    check(hot.querySelector('.count').textContent==='×2' && hot.querySelector('b').textContent==='4 m','nearest fuse');
    const dial=()=>getComputedStyle(hot.querySelector('.ic'),'::after');
    const progress=()=>parseFloat(dial().getPropertyValue('--angle'));
    check(dial().clipPath.startsWith('polygon(') && dial().borderTopColor===getComputedStyle(hot).color,'visible fuse');
    const initial=dial().clipPath;
    const turn=progress(), rotation=hot.style.transform;
    p.yaw+=.3;
    g.grenades.update(.03); g.ui.blasts.update(g);
    check(progress()<turn && dial().clipPath!==initial && rotation!==hot.style.transform,'turn or countdown');
    check(g.replay.tape.sounds.some(e=>e.kind==='tick' && e.value && e.x===urgent.x),'hot fuse cue');
    urgent.done=true; g.ui.blasts.update(g);
    check(!hot.classList.contains('hot') && hot.querySelector('.count').hidden,'group did not separate');
    g.grenades.reset();
    const drum=g.map.drums.find(d=>d.hot);
    if(drum) {
      p.body.pos.set(drum.x,0,drum.z+.95);p.applyCamera();
      g.map.hitDrum(drum,5);
      g.ui.blasts.update(g);
      check(markers().length===1 && hot.classList.contains('drum') && progress()===1,'armed fuel drum');
      check(g.replay.tape.sounds.some(e=>e.kind==='drum' && e.x===drum.x),'fuel drum cue');
      g.map.hitDrum(drum,60); g.ui.blasts.update(g);
      check(progress()<.1 && hot.classList.contains('hot'),'shortened fuse');
    }
    p.alive=false; g.ui.blasts.update(g);
    check(!markers().length,'stale warning after death');
    g.state='paused'; g.toMenu();
    i.fallback = previous.fallback; g.sound.ready = previous.ready;
    return {counts,poses,deviations,ejections};
  });
}
