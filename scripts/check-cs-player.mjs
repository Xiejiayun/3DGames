import assert from 'node:assert/strict';

export async function checkPlayerPose(page) {
  const result=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT, p=g.player, b=p.body, T=await import('three');
    const prior={mode:g.mode,actor:g.actorName,styles:{...g.styles}};
    const report={poses:0,headroom:0,protected:0,ghosts:0,center:0,gaps:0,feet:0};
    const hit=(x,h,limit=8)=>p.traceShot(x,200+h,6,0,0,-1,limit);
    g.setMode('classic');
    for(const suit of ['Osprey','Rime','Ember','Dune']) {
      g.setSuit(suit); g.beginLevel(1,'new'); g.state='paused';
      b.pos.set(0,200,0); b.groundCol=null;
      for(const crouch of [false,true]) {
        if(crouch) p.crouch();
        for(const speed of [0,2.5,6]) for(let i=0;i<8;i++) {
          p.yaw=i*Math.PI/4;
          b.vel.set(-Math.sin(p.yaw)*speed,0,-Math.cos(p.yaw)*speed);
          p.speed=speed;
          p.avatar.phase=i*.78;
          const rig=p.avatar.update(.032);
          if(!rig.damageParts[0].name.startsWith(suit+'_')) throw Error('Wrong player model');
          const chest=b.height*.62;
          report.poses++;
          if(hit(0,chest)>=0) report.center++;
          if(hit(0,chest,5.4)<0) report.protected++;
          if(hit(.335,b.height-.13)>=0) report.ghosts++;
          if(hit(0,b.height+.01)<0) report.headroom++;
          if(!crouch && !speed && i===0 && hit(0,.25)<0) report.gaps++;
          if(!speed && i===0) {
            const head=rig.head.localToWorld(new T.Vector3(0,.095,0));
            if(Math.abs(head.y-200-(crouch?1:1.64))>.03) throw Error('Eye height');
            for(const leg of rig.gait.legs) {
              const foot=new T.Box3().setFromObject(leg.boot,true);
              if(Math.abs(foot.min.y-200)<.012) report.feet++;
            }
          }
        }
      }
      p.shield=1;
      if(hit(0,.72)>=0) throw Error('Shield ignored');
      g.toMenu();
    }
    g.setSuit(prior.styles.ct); g.setSuit(prior.styles.t);
    g.setSuit(prior.actor); g.setMode(prior.mode);
    return report;
  });
  assert.deepEqual(result,{poses:192,headroom:192,protected:192,ghosts:0,center:192,gaps:4,feet:16});
  return result;
}

// The regular replay cadence is 20 Hz. Strike three actors between
// adjacent samples, then visit the impacts in both time directions.
export async function checkReactions(page) {
  const result=await page.evaluate(async()=>{
    const T=await import('three'),g=MIDNIGHT_PORT,p=g.player,tape=g.replay.tape;
    const {mode,world,sound}=g, {ready}=sound;
    const check=(ok,msg)=>{if(!ok) throw Error('reaction: '+msg);};
    g.setMode('signal');g.beginLevel(1,'new');g.state='playing';
    try {
      sound.ready=false;
      const terrain=g.world=new world.constructor();
      const floor=terrain.addBox(-10,-1,-10,10,0,10,{ground:true});
      const ally=g.signal.allies[0],foe=g.enemies.list[0];
      const actors=[p,ally,foe],rigs=[p.avatar.rig,ally.rig,foe.rig];
      const frames=[2,3,5], rate=120;
      for(const [i,e] of actors.entries()) {
        const b=e.body;
        b.pos.set(i*3,0,0);b.onGround=true;b.groundCol=floor;b.vel.set(0,0,0);
        e.yaw=0;e.shield=0;
        if(e!==p) e.faceYaw=e.aimPitch=e.aimK=e.look=e.kneelK=0;
      }
      p.pitch=0;p.armor=0;
      const pose=()=>{
        p.avatar.update(0);ally.animate(0);foe.animate(0);
      };
      pose();
      // The posed vest and head are damageable. Shielded actors never
      // get a reaction, including a shot on the same step as a respawn.
      for(const x of [-.08,.08]) {
        const hit=g.enemies.raycast(6+x,1.2,-4,0,0,1,8,[foe]);
        check(hit?.zone==='body' && Math.abs(hit.twist+x)<1e-5,'off-centre vest');
        check(p.traceShot(x,1.2,-4,0,0,1,8)>0 && p.avatar.contact.zone==='body' &&
          Math.abs(p.avatar.contact.twist+x)<1e-5,'player vest');
      }
      check(p.traceShot(0,1.64,-4,0,0,1,8)>0 && p.avatar.contact.zone==='head','player head');
      tape.start(g);
      const ids=rigs.map(r=>tape.nodes.indexOf(r.spine));
      const targets=tape.nodes.map(()=>new T.Object3D());
      const source=new T.Vector3(0,1.64,-4);
      const original=rigs.map(r=>r.spine.rotation.x),seen=[];
      for(let n=0;n<=60;n++) {
        g.time=n/rate;
        if(n===frames[0]) p.takeDamage(24,'bullet',source,foe.name,'TEST',foe,p.avatar.contact);
        if(n===frames[1]) ally.damage(24,{by:foe.name,dx:0,dz:-1,zone:'body'});
        if(n===frames[2]) foe.damage(24,{by:ally.name,dx:0,dz:1,zone:'legs'});
        pose();tape.record(g);
        seen.push(rigs.map((r,i)=>r.spine.rotation.x-original[i]));
      }
      const seek=(i,n)=>{
        tape.sample(n/rate,targets);
        return targets[ids[i]].rotation.x-original[i];
      };
      let checks=0;
      for(const [i,frame] of frames.entries()) {
        const sign=i===1?-1:1;
        for(const n of [frame+8,frame-.1,frame,frame+8,frame+50]) {
          const value=seek(i,n);
          if(n===frame+8) check(sign*value>.009 && Math.abs(value-seen[n][i])<.002,'peak '+i);
          else check(Math.abs(value)<.001,'early or stale reaction '+i);
          checks++;
        }
      }
      for(const e of [ally,foe]) {
        g.signal.squad.respawn(e);e.damage(12,{dx:1,dz:0});
        check(!e.hitPose.sample(g.time),'stale squad reaction');
      }
      g.signal.revive();p.takeDamage(32,'bullet',source,foe.name);
      check(!p.hitPose.sample(g.time),'stale player reaction');
      return {checks,frames:tape.count};
    } finally {
      g.world=world;sound.ready=ready;g.state='paused';g.toMenu();g.setMode(mode);
    }
  });
  assert.equal(result.checks,15);
  assert.equal(result.frames,11);
  return result;
}

// Use complete game steps so the sound cues follow the corrected stance.
// At 25 Hz the third step crosses the nominal 100 ms strike instant.
export async function checkBladeReplay(page) {
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,p=g.player,w=g.weapons,r=g.replay,t=r.tape;
    const {mode,world,map,sound,input,enemies}=g,{init,ready}=sound,{update}=enemies;
    const check=(ok,message)=>{if(!ok) throw Error(message);};
    try {
      sound.init=()=>{};sound.ready=false;
      g.setMode('classic');g.beginLevel(4,'new');g.state='playing';
      const arena=g.world=map.world=new world.constructor();
      const ground=arena.addBox(-60,-1,-60,60,0,60,{ground:true});
      const face=arena.addBox(-3,0,-.49,3,3,-.46);
      enemies.update=()=>{};
      for(const e of enemies.list) e.body.pos.set(35,0,35);
      p.body.pos.set(0,0,0);p.body.groundCol=ground;p.body.onGround=true;
      p.shield=4;p.yaw=p.pitch=0;
      input.release();p.applyCamera();w.current='knife';w.resetTransient();
      const rig=p.avatar.update(0),arm=rig.throwArm,item=rig.gear.knife.gun,vm=w.models.knife;
      const v=p.eye.clone(),tip=v.clone(),grip=v.clone();
      const step=()=>{g.clock+=.04;g.step(.04);};
      const materials=['metal','wood','concrete'];
      const contacts=[];
      for(const material of materials) {
        face.mat=material;
        input.firePressed=true;
        for(let i=0;i<16;i++) {
          step();
          if(i===2) {
            const projected=vm.group.localToWorld(v.copy(vm.tip)).project(g.vmCamera);
            check(w.slashHit && Math.hypot(projected.x,projected.y)<1e-5,'Blade missed the lens centre');
            check(arm.forearm.visible && arm.upper.visible && !arm.ready.visible && arm.blade.visible,'Missing knife grip');
            contacts.push([g.time,item.localToWorld(tip.set(0,-.004,-.172)).clone()]);
          }
        }
      }
      check(!g.stats.shots && !g.stats.hits && !t.surfaces.decals.length && t.surfaces.scratches.length===3,
        'Blade recorded a bullet');
      w.frags=1;w.throwNade('frag');
      for(let i=0;i<20;i++) step();
      const flight=g.grenades.list[0]?.flight;
      const sounds=t.sounds.filter(s=>['pin','throw','knife','stab','impact'].includes(s.kind));
      check(sounds.every(s=>s.local) && sounds.map(s=>s.kind).join()==='knife,stab,knife,stab,knife,stab,pin,throw',
        'Personal sound order');
      check(flight && v.copy(flight.keys[0]).distanceTo(sounds.at(-1))<1e-6,'Wrong throw sound position');
      g.finish();r.open();r.play(false);
      const scene=r.world,copy=node=>scene.targets[t.nodes.indexOf(node)];
      const lower=copy(arm.forearm),blade=copy(item),marks=scene.surfaces.scratches;
      const seek=time=>{
        const frame=t.sample(time-t.startTime,scene.targets,scene.chase);
        marks.seek(t.surfaces.scratches,frame.time);
        return frame;
      };
      for(const cue of sounds) if(cue.kind==='knife' || cue.kind==='pin') {
        seek(cue.time);
        check(lower.localToWorld(grip.copy(arm.grip)).distanceTo(cue)<1e-5,'Hand and sound detached');
      }
      let samples=0;
      for(const [index,[time,position]] of contacts.entries()) {
        const hit=sounds[index*2+1];
        check(hit.value===materials[index] && hit.time===time && Math.abs(hit.z-face.maxZ)<1e-5,'Wrong impact');
        seek(time);
        check(marks.marks.length===index+1 && blade.localToWorld(tip.set(0,-.004,-.172)).distanceTo(position)<1e-5,
          'Impact pose missing');
        seek(time-.0001);check(marks.marks.length===index,'Future scratch');
        for(let j=50;j>=-15;j--) {
          seek(time+j*.005);
          const palm=lower.localToWorld(grip.copy(arm.grip));
          blade.localToWorld(tip.set(0,-.004,-.172));
          check(blade.visible && copy(arm.blade).visible && lower.visible &&
            blade.localToWorld(v.set(0,0,.061)).distanceTo(palm)<1e-5 && tip.z>face.maxZ,'Loose or clipped knife');
          samples++;
        }
      }
      return {samples,contacts:contacts.length,cues:sounds.length};
    } finally {
      r.close();g.world=map.world=world;enemies.update=update;
      input.release();g.state='paused';g.toMenu();g.setMode(mode);
      sound.init=init;sound.ready=ready;
    }
  });
  assert.deepEqual(result,{samples:198,contacts:3,cues:8});
  return result;
}
