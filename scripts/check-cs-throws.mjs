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
              if(held) seen=true;
              check(!held || !projectile,'Duplicate hand and world projectile');
              if(projectile) maxAgeError=Math.max(maxAgeError,Math.abs(projectile.age-(t-THROW.release)));
              if(t>=.15 && t<.25) check(!w.scopeK && !!projectile,'Scope blocked release');
              if(t>=.19 && t<.25) check(m.digits.every(d=>d.node.quaternion.angleTo(d.open)<1e-6),'Grip stayed shut');
            }
            check(seen && w.count(type)===0 && g.grenades.list.length===1 && w.ads===1,'Quick throw recovery');
            check(!w.throwType && m.digits.every(d=>d.node.quaternion.angleTo(d.closed)<1e-6),'Stale grip');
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
