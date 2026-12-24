import assert from 'node:assert/strict';

export async function checkThrows(page) {
  const result=await page.evaluate(async()=>{
    const T=await import('three'), {THROW,poseThrow,resetThrow}=await import('./assets/cs/throw-pose.js');
    const g=MIDNIGHT_PORT,w=g.weapons,i=g.input,p=g.player;
    const saved={mode:g.mode,actor:g.actorName,styles:{...g.styles},audio:g.sound.ready,init:g.sound.init,
      fov:g.camera.fov,aspect:g.camera.aspect,vm:g.vmCamera.fov,world:g.world};
    const check=(ok,message)=>{ if(!ok) throw Error(message); };
    const point=new T.Vector3();
    let shots=0,throws=0,maxProjection=0,maxAgeError=0;
    g.sound.init=()=>{};g.sound.ready=false;
    try {
      g.setMode('classic');
      for(const suit of ['Rime','Ember','Osprey','Dune']) {
        g.setSuit(suit);g.beginLevel(1,'new');g.state='playing';
        g.world=new saved.world.constructor();
        g.world.addBox(-100,-1,-100,100,0,100,{ground:true});
        for(const type of ['frag','smoke']) {
          const m=w.models[type];
          check(m.digits.length===14,'Finger joint count');
          for(const aspect of [.56,16/9,32/9]) for(const fov of [66,84,100]) {
            g.camera.aspect=g.vmCamera.aspect=aspect;
            g.camera.fov=fov;
            g.vmCamera.fov=2*Math.atan(Math.tan(29*Math.PI/180)*Math.max(1,4/3/aspect))*180/Math.PI;
            g.camera.updateProjectionMatrix(); g.vmCamera.updateProjectionMatrix();
            for(const pitch of [-1.2,0,.75]) for(const soft of [false,true]) {
              p.pitch=pitch; p.tilt=.14; p.applyCamera();
              poseThrow(g,m,THROW.release,!soft,true,soft);
              const center=m.group.localToWorld(m.center.clone()).project(g.vmCamera);
              const path=w.throwPath(soft);
              const real=point.copy(path).project(g.camera);
              maxProjection=Math.max(maxProjection,Math.hypot(center.x-real.x,center.y-real.y));
            }
          }
          resetThrow(m);
          for(const hz of [25,30,60,144,240]) {
            i.release(); p.reset(false); p.applyCamera(); w.reset(); g.grenades.reset();
            w.inv.sniper={owned:true,mag:3,reserve:9};
            w.current='sniper';w.resetTransient();w.ads=1;i.ads=true;
            w.throwNade(type);
            let seen=false;
            for(let k=1;k<=Math.ceil(hz*.7);k++) {
              const t=k/hz;
              g.time+=1/hz; w.update(1/hz); g.grenades.update(1/hz);
              const projectile=g.grenades.list[0], rig=p.avatar.update(1/hz);
              const held=m.group.visible && m.item.every(node=>node.visible);
              check(held===rig.gear[type].gun.visible,'Mixed perspectives');
              if(held) {
                seen=true;
                const arm=rig.throwArm;
                check(arm.upper.visible && arm.forearm.visible && !arm.ready.visible &&
                  rig.damageParts.includes(arm.forearm) && !rig.damageParts.includes(arm.ready),'Throwing sleeve');
                const grip=arm.forearm.localToWorld(arm.grip.clone());
                check(rig.gear[type].gun.getWorldPosition(point).distanceTo(grip)<1e-6,'Loose grip');
              }
              check(!held || !projectile,'Duplicate hand and world projectile');
              if(projectile) maxAgeError=Math.max(maxAgeError,Math.abs(projectile.age-(t-THROW.release)));
              if(t>=.15 && t<.25) check(!w.scopeK && !!projectile,'Scope blocked release');
              if(t>=.19 && t<.25) check(m.digits.every(d=>d.node.quaternion.angleTo(d.open)<1e-6),'Grip stayed shut');
            }
            check(seen && w.count(type)===0 && g.grenades.list.length===1 && w.ads===1,'Quick throw recovery');
            check(!w.throwType && m.digits.every(d=>d.node.quaternion.angleTo(d.closed)<1e-6),'Stale grip');
            const {throwArm,damageParts}=p.avatar.rig;
            check(!throwArm.forearm.visible && throwArm.ready.visible && damageParts===throwArm.rest,'Stale throw pose');
            throws++;
          }
        }
        g.world=saved.world; g.state='paused'; g.toMenu();
      }
      g.beginLevel(1,'new');g.state='playing';
      for(const manual of [true,false]) {
        w.reset();w.inv.sniper={owned:true,mag:manual?2:1,reserve:10};
        w.current='sniper';w.resetTransient();i.firePressed=true;w.update(.01);
        if(manual) w.reload();
        for(let n=0;n<70;n++) w.update(.01);
        check(w.cases.next===1 && w.reloading,'Reload interrupted bolt cycle');
        shots++;
      }
      w.reset();w.inv.ar.mag=7;w.reload();w.update(.02);
      w.throwNade('smoke');
      for(let n=0;n<20;n++) w.update(.01);
      check(w.reloadT===.02 && w.inv.ar.mag===7,'Reload advanced during throw');
      for(let n=0;n<300;n++)w.update(.01);
      check(!w.reloading && w.inv.ar.mag===30 && w.inv.ar.reserve===37,'Reload did not resume once');

      // Keep the camera fixed through release. A remapped reload action
      // may change strength only before the throw, not during its wind-up.
      const grenades=g.grenades,guide=grenades.guide;
      const select=type=>{
        i.release();w.reset();p.reset(false);grenades.reset();
        p.body.pos.set(0,0,0);p.yaw=0;p.pitch=0;p.applyCamera();
        w.current=type;w.resetTransient();i.ads=true;
        guide.update(g);
      };
      const toggle=()=>{
        for(const kind of ['keydown','keyup']) document.dispatchEvent(new KeyboardEvent(kind,{code:'KeyR'}));
      };
      const ground=()=>{
        g.world=new saved.world.constructor();
        g.world.addBox(-100,-1,-100,100,0,100,{ground:true});
      };
      ground();
      for(const type of ['frag','smoke']) {
        select(type);
        const far=guide.end.clone();
        toggle();guide.update(g);
        const near=guide.end.clone();
        check(w.softThrow && i.ads && !w.reloading && -near.z>9 && -near.z<12 && -far.z>19,'throw strength');
        w.throwNade(type);toggle();w.select('ar');
        check(w.tossSoft && w.softThrow && w.count(type)===1 && !grenades.list.length,'early debit or changed strength');
        for(let n=0;n<24;n++) w.update(.025);
        const gr=grenades.list[0];
        check(w.current==='ar' && !w.softThrow && !w.count(type) && grenades.list.length===1,'post-throw swap');
        grenades.advance(gr,3);
        check(near.distanceTo(gr)<.001,'short throw release');
      }
      select('frag');toggle();
      p.pitch=-.45;p.applyCamera();g.render();
      check(guide.danger && g.ui.el.cross.classList.contains('throw-risk'),'missing blast warning');
      i.ads=false;g.render();
      check(!guide.danger && !g.ui.el.cross.classList.contains('throw-risk'),'stale blast warning');
      for(const [wall,degrees,risk] of [[4,-25,false],[7,15,true]]) {
        ground();g.world.addBox(-5,0,-2.4,5,.4,-2.05);
        g.world.addBox(-8,0,-wall-.25,8,16,-wall);
        i.ads=true;p.pitch=degrees*Math.PI/180;p.applyCamera();
        guide.update(g);
        check(guide.end.z< -2.4 && guide.end.z> -9 && guide.danger===risk,'cover warning '+wall);
      }
      select('smoke');toggle();
      p.pitch=-.45;p.applyCamera();guide.update(g);
      check(!guide.danger,'smoke should not warn of damage');

      for(const type of ['frag','smoke']) for(const soft of [false,true]) {
        ground(); g.world.addBox(-4,0,-.39,4,3,-.38);
        select(type); w.softThrow=soft; guide.update(g);
        const landing=guide.end.clone(),origin=point.copy(w.throwPath()).clone();
        check(origin.z<-.2 && origin.z>-.3 && Math.abs(origin.x-THROW.side)<1e-6,'Close release');
        w.throwNade(type);
        w.update(THROW.release-1e-5);
        const rig=p.avatar.update(0),arm=rig.throwArm, model=w.models[type];
        const grip=arm.forearm.localToWorld(arm.grip.clone());
        check(grip.distanceTo(origin)<1e-5 && !g.world.sphereContact(grip.x,grip.y,grip.z,grenades.R),'Wall grip');
        const screen=model.group.localToWorld(model.center.clone()).project(g.vmCamera);
        const target=point.copy(origin).project(g.camera);
        check(Math.hypot(screen.x-target.x,screen.y-target.y)<1e-5,'Wall projection');
        w.update(.001);
        const projectile=grenades.list[0];
        check(origin.distanceTo(projectile)<1e-6,'Release missed the palm');
        grenades.advance(projectile,3);
        check(landing.distanceTo(projectile)<.001,'Wall preview');
      }
      // A canister rolling back down a ramp lodges against a narrow
      // upright. Its shell must clear both faces after the last rotation.
      ground();grenades.reset();
      const ramp=g.world.addRamp(-3,-2,3,2,0,0,3,0,1);
      const post=g.world.addBox(-3.03,0,-.03,-2.97,1,.03);
      const can=grenades.spawn('smoke',0,1.9,0,-3,-7,0);
      for(let j=0;j<100;j++) grenades.update(.03);
      check(can.rest && can.support===ramp,'Canister did not settle against rail');
      const shell=can.mesh.payload,vertices=shell.geometry.attributes.position;
      shell.updateWorldMatrix(true,false);
      const seated=shell.matrixWorld.clone();
      const tri=new T.Triangle();
      const upright=new T.Box3(new T.Vector3(post.minX,post.minY,post.minZ),new T.Vector3(post.maxX,post.maxY,post.maxZ));
      const touch=upright.clone().expandByScalar(.003);
      let floorGap=Infinity,against=false;
      for(let j=0;j<vertices.count;j++) {
        point.fromBufferAttribute(vertices,j).applyMatrix4(seated);
        floorGap=Math.min(floorGap,(point.y-g.world.hAt(ramp,point.x,point.z))/Math.hypot(1,.5));
        if(j%3===0) tri.a.copy(point);
        else if(j%3===1) tri.b.copy(point);
        else {
          tri.c.copy(point);
          check(!upright.intersectsTriangle(tri),'Canister crossed rail');
          if(touch.intersectsTriangle(tri)) against=true;
        }
      }
      check(floorGap>=0 && floorGap<.003 && against,'Canister hovering at rail');
      const copy=g.world.copyForReplay();
      can.flight.sample(can.mesh,.18,copy);
      can.flight.sample(can.mesh,can.age,copy);
      shell.updateWorldMatrix(true,false);
      check(shell.matrixWorld.elements.every((v,j)=>Math.abs(v-seated.elements[j])<1e-6),'Rewound ramp pose');
      grenades.reset();
      // Cross a stride boundary on the release frame, while the camera
      // is still easing off a step. Use the first physics key as origin.
      ground();select('frag');i.ads=false;
      p.speed=6;p.body.vel.z=-6;p.pitch=1.54;p.stepOff=.24;p.applyCamera();
      w.throwNade('frag');
      for(let tick=0;tick<5;tick++) {
        w.update(1/30);
        p.avatar.update(w.released?0:1/30);
      }
      const arm=p.avatar.rig.throwArm;
      const launch=grenades.list[0].flight.keys[0],grip=arm.forearm.localToWorld(arm.grip.clone());
      check(grip.distanceTo(launch)<1e-5 && !arm.ready.visible,'Running release');
      const model=w.models.frag,screen=model.group.localToWorld(model.center.clone()).project(g.vmCamera);
      const target=point.copy(launch).project(g.camera);
      check(Math.hypot(screen.x-target.x,screen.y-target.y)<1e-5,'Running projection');

      select('frag');
      w.throwNade('frag'); w.update(.07); p.avatar.update(.07);
      p.alive=false; w.update(.08);
      const fallen=p.avatar.update(.08);
      check(!fallen.throwArm.forearm.visible && !fallen.gear.frag.gun.visible && fallen.damageParts===fallen.throwArm.rest &&
        !grenades.list.length && w.count('frag')===1,'Interrupted release');
    } finally {
      i.release();g.world=saved.world;
      g.state='paused';g.toMenu();
      g.setSuit(saved.styles.ct);g.setSuit(saved.styles.t);g.setSuit(saved.actor);g.setMode(saved.mode);
      g.sound.init=saved.init;g.sound.ready=saved.audio;
      g.camera.aspect=g.vmCamera.aspect=saved.aspect;
      g.camera.fov=saved.fov;g.vmCamera.fov=saved.vm;
      g.camera.updateProjectionMatrix();g.vmCamera.updateProjectionMatrix();
    }
    return {shots,throws,maxProjection,maxAgeError};
  });
  assert.ok(result.throws===40 && result.maxProjection<1e-6 && result.maxAgeError<1e-7,JSON.stringify(result));
  return result;
}

// Add a second throw on the same tick and a later one while the first
// is still in flight. Each must remain selectable on a shared timeline.
export async function checkFlightReplay(page) {
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,r=g.replay,t=r.tape,p=g.player,n=g.grenades,map=g.map;
    const {mode,world}=g,sound={init:g.sound.init,ready:g.sound.ready};
    const $=id=>document.getElementById('replay-'+id);
    const check=(ok,message)=>{if(!ok) throw Error(message);};
    try {
      g.sound.init=()=>{};g.sound.ready=false;
      g.setMode('classic');g.beginLevel(6,'new');g.state='playing';
      const w=g.world=map.world=new world.constructor(),actor=g.enemies.list[0];
      w.addBox(-65,-1,-65,65,0,65,{ground:true});
      w.addBox(-10,0,-7.02,10,3,-7);
      for(const other of g.enemies.list) other.body.pos.set(42,0,42);
      p.body.pos.set(0,0,0);p.shield=15;
      let first,smoke,third,resting;
      const lampFrames=[];
      for(let i=0;i<=350;i++) {
        g.time=i/50;
        if(i) n.update(.02);
        if(i===20) {
          first=n.spawn('frag',.3,1.6,-.4,0,2,-9);
          smoke=n.spawn('smoke',4,1.6,-4,-3,4,6,actor);
        }
        if(i===26 || i===30) lampFrames.push([g.time,first.blink.visible]);
        if(i===55) third=n.spawn('frag',6,1,-3,-3,2,7,actor);
        if(i===317) {
          const body=smoke.mesh.payload;
          body.updateWorldMatrix(true,false);
          resting=body.matrixWorld.clone();
          const a=body.geometry.attributes.position,e=resting.elements;
          let lowest=Infinity;
          for(let j=0;j<a.count;j++)
            lowest=Math.min(lowest,e[1]*a.getX(j)+e[5]*a.getY(j)+e[9]*a.getZ(j)+e[13]);
          check(smoke.rest && lowest>=0 && lowest<.001,'Canister hovering over the floor');
        }
        p.yaw=i/120;p.applyCamera();p.avatar.update(0);
        g.fx.update(.02);t.record(g);
      }
      g.finish();r.open();r.seek(0);
      const scene=r.world;
      const expected=map.surfaceMaterial(w.cols[0],0,0,0);
      check(t.sounds.some(c=>c.kind==='bounce' && c.value===expected && c.amount>0),'Bounce surface audio');
      check(t.sounds.every((c,i)=>!i || c.time>=t.sounds[i-1].time),'Unsorted contact audio');
      const spray=t.surfaces.fragments.filter(c=>c.poly.kick);
      const cues=t.sounds.filter(c=>c.kind==='bounce');
      let coated=0;
      for(const [gr,launch] of [[first,.4],[smoke,.4],[third,1.1]]) {
        for(const b of gr.flight.bounces) {
          const same=c=>Math.abs(launch+b.age-c.time)<1e-7;
          const cue=cues.find(c=>same(c) && Math.hypot(c.x-b.x,c.y-b.y,c.z-b.z)<1e-6);
          check(cue,'Bounce sound off the flight clock');
          if(cue.value==='wet' || cue.value==='snow') {
            check(spray.some(c=>same(c) && c.poly.coat===cue.value &&
              Math.hypot(c.poly.points[0]-b.x,c.poly.points[2]-b.z)<1e-5),'Missing bounce spray');
            coated++;
          }
        }
      }
      check(spray.length===coated,'Extra landing effects');
      check(t.sounds.some(c=>c.kind==='smoke' && Math.abs(c.time-.4-smoke.flight.opened)<1e-7),'Smoke hiss time');
      let checks=0;
      const update=()=>{g.dirty=true;r.update(performance.now(),'low');};
      if(coated) {
        const fx=scene.surfaces.fragments;
        const stamp=spray[0].time;
        r.seek(stamp+.05);update();
        check(fx.dust.visible,'Missing contact on replay');
        r.seek(stamp-.001);update();
        check(!fx.mesh.visible && !fx.dust.visible && !fx.rings.visible,'Premature contact on rewind');
        r.seek(0);
      }
      const selected=gr=>{
        update();
        check(scene.projectile?.flight===gr.flight && scene.following,'Wrong flight at '+r.offset);
        check($('flight').getAttribute('aria-pressed')==='true' && $('view').getAttribute('aria-pressed')==='false','Flight toggle');
        check(!document.querySelector('#replay-inds .on') && $('dir').hidden,'Player warning in flight camera');
        check($('marks').querySelectorAll('.flight.active').length===1,'Flight indicator');
        checks++;
      };
      update();
      check(!scene.following && !$('flight').hidden && !$('tools').hidden,'Default flight controls');
      $('flight').click();selected(first);
      check(r.offset===.4 && $('prev').disabled && !$('next').disabled,'First release');
      $('next').click();selected(smoke);
      check(r.offset===.4 && $('site').textContent.includes(actor.name),'Thrower identity');
      $('next').click();selected(third);
      check(Math.abs(r.offset-1.1)<1e-6 && $('next').disabled,'Last release');
      $('prev').click();selected(smoke);
      $('prev').click();selected(first);
      const sample=time=>{
        r.seek(time);selected(first);
        return [scene.view.position.toArray(),scene.view.quaternion.toArray(),scene.trace.mesh.count,$('event').textContent];
      };
      for(const [time,visible] of lampFrames.reverse()) {
        sample(time);
        const lamp=scene.lamps[0];
        check(lamp?.parent===scene.items.frag[0].payload && lamp.visible===visible,'Rewound fuse light');
      }
      const bounce=sample(.8);
      check(scene.trace.mesh.visible && bounce[2]>0 && bounce[3],'Missing flight path');
      sample(3.71);
      const fx=scene.surfaces.detonations;
      check(!scene.items.frag[1]?.visible && fx.volumes.pool.some(m=>m.visible) && fx.embers.visible,'Blast handoff');
      check(JSON.stringify(sample(.8))===JSON.stringify(bounce),'Flight changed on rewind');
      r.seek(6.34);update();
      check(!scene.following && !scene.trace.mesh.visible && !scene.projectile,'Idle flight camera');
      const body=scene.items.smoke.find(m=>m.visible).payload;
      body.updateWorldMatrix(true,false);
      check(body.matrixWorld.elements.every((v,i)=>Math.abs(v-resting.elements[i])<1e-6),'Stale canister pose');
      $('prev').click();selected(third);
      const mark=r.throws.entries[0].mark.getBoundingClientRect();
      for(const name of ['pointerdown','pointerup']) $('scrub').dispatchEvent(new PointerEvent(name,{
        pointerId:12,isPrimary:true,clientX:mark.x+mark.width/2,clientY:mark.y+mark.height/2}));
      selected(smoke);
      $('next').click();selected(third);
      r.orbit.yaw=2.3;r.orbit.pitch=.42;selected(third);
      r.resetView();selected(third);
      check(!r.orbit.yaw && !r.orbit.pitch,'Flight camera reset');
      const key=()=>document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyG',bubbles:true}));
      key();update();
      check(!scene.following && !r.orbit.enabled,'Flight key off');
      key();selected(third);
      r.toggleFollow();update();
      check(!scene.projectile && !r.orbit.throws && r.orbit.enabled,'Return to follow camera');
      $('back').click();
      check(!r.world && !r.throws && !r.activeMark && r.panel.hidden,'Flight teardown');
      return {checks,bounces:first.flight.bounces.length,coated};
    } finally {
      r.close();
      g.world=map.world=world;g.state='paused';g.toMenu();g.setMode(mode);
      g.sound.init=sound.init;g.sound.ready=sound.ready;
    }
  });
  assert.ok(result.checks>=12 && result.bounces>0,JSON.stringify(result));
  return result;
}

// A patrol may cancel before release or die after the projectile has
// left. Record both cases and seek across the handoff in either direction.
export async function checkPatrolThrows(page) {
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,ai=g.enemies,player=g.player,replay=g.replay,tape=replay.tape;
    const saved={mode:g.mode,init:g.sound.init,ready:g.sound.ready};
    let thrown=0,aborted=0,samples=0;
    const check=(ok,message)=>{if(!ok) throw Error(message);};
    try {
      g.sound.init=()=>{};g.sound.ready=false;
      g.setMode('classic');
      const cases=[['rifle','frag','release'],['rusher','smoke','evade'],['heavy','smoke','release'],
        ['rifle','frag','stow'],['rifle','frag','shelter'],['rifle','frag','deflect']];
      for(const [role,type,action] of cases) {
        const stow=action==='stow' || action==='deflect', cancel=stow || action==='evade';
        g.beginLevel(8,'new');g.state='playing';
        const level=g.map,original=level.world;
        try {
          const world=g.world=level.world=new original.constructor();
          const floor=world.addBox(-70,-1,-70,70,0,70,{ground:true});
          world.addBox(.35,0,-4,.38,3,4);
          for(const other of ai.list) other.body.pos.set(38,0,38);
          player.body.pos.set(0,0,5);player.applyCamera();
          const e=ai.list.find(bot=>bot.role===role && !bot.guard);
          const {rig,body}=e,arm=rig.throwArm,item=arm.items[type];
          body.pos.set(0,0,0);body.vel.set(0,0,0);body.groundCol=floor;
          e.state='combat';e.hasLast=true;e.last.set(0,0,-19);
          e.yaw=e.faceYaw=e.tryT=e.sweep=ai.nadeCool=0;e.frags=e.smokes=1;
          e.sense=()=>{};
          const think=e.think;
          e.think=function(dt){if(this.throwT>0) think.call(this,dt);};
          const stock=()=>type==='frag'?e.frags:e.smokes;
          const dt=1/60,steps=n=>{
            for(let j=0;j<n;j++) {
              g.time+=dt;g.clock+=dt;
              e.update(dt);g.grenades.update(dt);tape.record(g);
            }
          };
          steps(12);e.tryThrow(type==='smoke');steps(14);
          const held=g.time;
          check(item.visible && arm.forearm.visible && !arm.ready.visible && rig.gun.visible &&
            rig.damageParts.includes(arm.forearm) && !rig.damageParts.includes(arm.ready),'Missing patrol gesture');
          check(stock()===1 && !g.grenades.list.length,'Early patrol debit');
          let end;
          if(action==='evade') {
            e.threat={px:2,py:.5,pz:-1};
            e.startEvade();
            end=held+dt;
          } else if(action==='deflect') {
            // Force a clear but useless throw at right angles, towards
            // a new sighting. The initial sighting must still govern.
            const v=e.throwV;
            [v.x,v.z]=[v.z,-v.x];
            e.last.set(-19,0,0);
            const start=arm.launch(e);
            const end=g.grenades.destination(type,start.x,start.y,start.z,v.x,v.y,v.z);
            check(ai.clearThrow(type,end) && Math.hypot(end.x+19,end.z)<4,'Bad alternate mark');
          } else if(stow || action==='shelter') {
            // A squadmate walks into the target area only after the draw.
            // The second run has a solid partition between them and the blast.
            ai.list.find(o=>o!==e && o.alive).body.pos.set(-5,0,-19);
            if(!stow) world.addBox(-3,0,-29,-2.8,4,-9);
          }
          if(cancel) aborted++;
          else thrown++;
          steps(15);
          const flight=g.grenades.list[0];
          check(item.visible===stow && Boolean(flight)!==cancel && stock()===Number(cancel),
            'Patrol inventory mismatch '+[action,item.visible,Boolean(flight),stock(),arm.stowing,e.throwT]);
          check((ai.nadeCool<2)===cancel,'Patrol retry timing');
          if(type==='frag') check((e.sayT>0)===!cancel,'Frag call without a throw');
          if(stow) {
            check(arm.stowing && !e.throwV && !flight,'Patrol did not withdraw');
            for(let j=0;j<16 && item.visible;j++) steps(1);
            check(!item.visible && !g.grenades.list.length && stock()===1,'Patrol failed to stow');
            end=g.time;
          }
          if(flight) e.die({self:true,weapon:'P',zone:'body'});
          steps(26);
          check(rig.damageParts===arm.rest && arm.ready.visible && !arm.upper.visible,'Patrol sleeve not restored');
          g.finish();replay.open();replay.play(false);
          const scene=replay.world,copy=node=>scene.targets[tape.nodes.indexOf(node)];
          const pin=tape.sounds.filter(s=>s.kind==='pin'),release=tape.sounds.filter(s=>s.kind==='throw');
          check(pin.length===1 && !pin[0].local && release.length===Number(!cancel),'Patrol audio count');
          const seek=time=>{
            const frame=tape.sample(time-tape.startTime,scene.targets,scene.chase);
            scene.collision=scene.chase.coverAt(frame.a.drums);
            scene.showHazards(frame);
            return scene.items[type].find(m=>m.visible);
          };
          if(!cancel) end=release[0].time;
          check(Boolean(seek(end))!==cancel && !copy(item).visible,'Patrol release boundary');
          for(let time=end-.0001;time>=pin[0].time;time-=.005) {
            check(!seek(time) && copy(item).visible,'Incorrect patrol handoff');
            const hand=copy(arm.forearm).localToWorld(arm.grip.clone());
            check(copy(item).getWorldPosition(hand.clone()).distanceTo(hand)<1e-5 &&
              !world.sphereContact(hand.x,hand.y,hand.z,.084,{}),'Patrol grip crossed cover');
            samples++;
          }
          seek(pin[0].time);
          const grip=copy(item).getWorldPosition(arm.grip.clone());
          check(grip.distanceTo(pin[0])<1e-5,'Pin sound and draw disagree');
          if(flight) {
            check(!release[0].local && grip.copy(flight.flight.keys[0]).distanceTo(release[0])<1e-5,'Throw audio position');
            seek(end-.00001);
            check(copy(item).getWorldPosition(arm.grip.clone()).distanceTo(grip)<.002,'Projectile detached');
          }
        } finally {
          if(g.state==='replay') replay.close();
          g.world=level.world=original;g.state='paused';g.toMenu();
        }
      }
    } finally {
      g.sound.init=saved.init;g.sound.ready=saved.ready;g.setMode(saved.mode);
    }
    return {thrown,aborted,samples};
  });
  assert.ok(result.thrown===3 && result.aborted===3 && result.samples>200,JSON.stringify(result));
  return result;
}
