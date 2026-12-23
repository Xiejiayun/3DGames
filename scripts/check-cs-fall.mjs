import assert from 'node:assert/strict';

// Inspect the actual transformed GLB vertices. Positions are measured from
// the support plane, not the uphill edge of the movement cylinder.
export async function checkFalls(page) {
  const report=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT, T=await import('three'), original=g.mode;
    const onKill=g.onEnemyKilled, sound=g.sound.bodyFall;
    const results={stances:0,gear:0,contacts:0,air:0,reset:0,worst:0,highest:0};
    const check=(ok,why)=>{if(!ok) throw Error('fall: '+why);};
    g.setMode('signal');
    g.beginLevel(1,'new'); g.state='paused';
    const source=g.world;
    const tmp=new T.Vector3(), suits=new Set();
    const floor=(slope,edge)=>{
      const w=g.world=new source.constructor();
      if(slope) w.addRamp(-6,-5,6,5,-3,-2,2,2,Math.sign(slope));
      else w.addBox(-6,-1,-6,6,0,edge==='drop'?.5:6,{ground:true});
      if(edge==='wall') w.addBox(-3,0,.5,3,2.3,1);
      return w;
    };
    function low(mesh,slope,edge) {
      const pos=mesh.geometry.attributes.position;
      let min=Infinity;
      for(let i=0;i<pos.count;i++){
        tmp.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
        min=Math.min(min,tmp.y-slope*tmp.z);
        if(edge && tmp.z>.503) throw Error('fall: over '+edge+' '+mesh.name+' '+tmp.z);
      }
      return min;
    }
    try {
      g.onEnemyKilled=()=>{};
      g.sound.bodyFall=()=>results.contacts++;
      for(const e of [...g.enemies.list.slice(0,2),...g.signal.allies]) {
        const b=e.body, r=e.rig, id=r.damageParts[0].name.split('_')[0];
        suits.add(id);
        for(const [slope,yaw,sign,stance,edge] of [
          [0,0,1,0],[0,1.3,-1,1],[.4,0,-1,1],[-.4,.65,1,0],
          [.4,Math.PI/2,1,0],[0,0,1,0,'wall'],[0,0,1,0,'drop'],
        ]) {
          const w=floor(slope,edge);
          b.pos.set(0,0,0); b.vel.set(0,0,0); b.onGround=true; w.moveBody(b,0);
          e.yaw=e.faceYaw=yaw; e.kneelK=stance; e.aimK=.8;
          e.animate(0);
          e.group.updateMatrixWorld(true);
          for(const leg of r.gait.legs) {
            check(low(leg.lower.children[0],slope)>-.008,'knee before impact');
          }
          e.die({dx:sign*Math.sin(yaw),dz:sign*Math.cos(yaw)});
          b.vel.set(0,0,0);
          for(let i=0;i<30;i++) {
            e.update(1/30);
            if(i<4 || i>17) continue;
            e.group.updateMatrixWorld(true);
            for(const leg of r.gait.legs) {
              const bottom=low(leg.boot.children[0],slope);
              check(bottom>-.008,'boot '+[id,i,bottom,slope,yaw,sign]);
            }
          }
          const {group,blob}=e;
          group.updateMatrixWorld(true);
          const head=r.head.localToWorld(tmp.set(0,.095,0)).clone();
          check(head.y-head.z*slope>.15 && head.y-head.z*slope<.31,'head height');
          if(!edge) check(sign*(head.x*Math.sin(yaw)+head.z*Math.cos(yaw))>1.15,'direction');
          let min=Infinity;
          for(const m of [...r.damageParts,r.gun,r.support.magazine]) min=Math.min(min,low(m,slope,edge));
          check(min>-.006 && min<.015,'not on floor '+[id,min,slope,yaw,sign,edge]);
          check(blob.visible && blob.scale.y>1.5,'missing ground shadow');
          results.worst=Math.min(results.worst,min);
          results.highest=Math.max(results.highest,min);
          results.stances++;
          g.signal.squad.respawn(e);
          check(e.alive && !e.fall && group.rotation.x===0 && group.rotation.z===0 &&
            blob.scale.y===1 && blob.position.z===0 && r.legL.rotation.z===0,'retained pose');
          results.reset++;
        }
      }
      check(suits.size===4,'missing suit');
      const e=g.enemies.list[0];
      floor(0);
      e.body.pos.set(0,6,0); e.body.onGround=false;
      e.die({});
      for(let i=0;i<90;i++) {
        e.update(1/60);
        if(i===35) check(results.contacts===results.stances,'impact while airborne');
      }
      check(e.fall.landed && e.body.onGround,'no landing');
      results.air++;
      e.update(10);
      check(!e.group.visible,'stale body');
      const {FallPose}=await import('./assets/cs/fall.js');
      const player=g.player, b=player.body, w=g.weapons;
      const incline=floor(.4);
      for(const id of ['ar','sniper','pistol','knife','frag','smoke']) for(const sign of [-1,1]) {
        b.pos.set(0,0,0); b.vel.set(0,0,0); b.onGround=true;
        incline.moveBody(b,0);
        player.yaw=player.pitch=player.recY=0;
        if(id!=='knife') w.give(id);
        w.current=id;
        player.alive=true;
        player.avatar.fall=null;
        const ready=player.avatar.update(0);
        const inHand=['knife','frag','smoke'].includes(id);
        check(ready.gear[id].gun.visible && ready.throwArm.forearm.visible===inHand,'missing before fall '+id);
        player.alive=false; player.deathT=.7;
        player.avatar.fall=new FallPose(0,0,sign);
        const rig=player.avatar.update(0), held=rig.gear[id];
        check(held.gun.visible===!inHand && !rig.throwArm.forearm.visible,'stale hand item '+id);
        rig.root.updateMatrixWorld(true);
        for(const m of [...rig.damageParts,held.gun,held.mag]) {
          if(m?.visible) check(low(m,.4)>-.008,'player '+id+' '+m.name);
        }
        results.gear++;
      }
      g.world=source;
      g.signal.revive();
      check(player.alive && !player.avatar.fall,'player respawn');
    } finally {
      g.onEnemyKilled=onKill; g.sound.bodyFall=sound;
      g.world=source; g.toMenu(); g.setMode(original);
    }
    return results;
  });
  assert.equal(report.stances,28);
  assert.equal(report.gear,12);
  assert.equal(report.contacts,report.stances+report.air);
  assert.equal(report.reset,report.stances);
  return report;
}

// A fatal hit can interrupt a step, a landing and a burst on the same
// tick. Exercise both motion preferences through a full reinforcement.
export async function checkFallingView(page) {
  const result=await page.evaluate(async()=>{
    const T=await import('three'),g=MIDNIGHT_PORT,p=g.player,b=p.body,w=g.weapons,c=g.camera;
    const prev={mode:g.mode,motion:g.reduceMotion.mode,aspect:c.aspect,fov:g.viewSettings.fov,
      onDeath:g.onPlayerDeath,sound:g.sound.ready};
    const point=new T.Vector3(),out={falls:0,planes:0,revives:0};
    const check=(ok,label)=>{if(!ok) throw Error('falling view: '+label);};
    g.setMode('signal');g.beginLevel(1,'new');g.state='playing';
    const world=g.world;
    try {
      g.onPlayerDeath=()=>{};
      g.sound.ready=false;
      g.viewSettings.fov=100;
      const terrain=new world.constructor();
      terrain.addBox(-8,-1,-8,8,0,8,{ground:true});
      for(const aspect of [9/16,4]) for(const hz of [25,60,144])
        for(const motion of ['system','reduced']) {
          g.world=terrain;g.reduceMotion.mode=motion;
          p.reset(false);w.resetTransient();
          c.aspect=aspect;c.fov=55;
          b.pos.set(0,0,0);terrain.moveBody(b,0);
          p.moving=p.sprinting=true;p.speed=8;p.bobAmp=w.sprintBlend=1;
          p.stepOff=-.43;p.landDip=.17;
          p.addRecoil(2,.6,g.time-.04);
          w.updateFov();p.applyCamera();
          p.takeDamage(150,'bullet',point.set(2,1,1),'guard','ar');
          check(!p.alive && !p.sprinting && !p.moving,'kept sprinting');
          for(let j=1;j<=2*hz;j++) {
            g.time+=1/hz;p.update(1/hz);w.update(1/hz);
            for(const x of [-1,1]) for(const y of [-1,1]) {
              point.set(x,y,-1).unproject(c);
              check(point.y>0,'floor crossed at '+[aspect,motion,hz,j]);
              out.planes++;
            }
            if(j>=hz) {
              const rest=Math.max(p.shake,p.landDip,p.bobAmp,Math.abs(p.stepOff),w.sprintBlend,
                Math.abs(p.recP),Math.abs(p.recY));
              check(rest<.001,'movement after impact '+rest);
            }
          }
          check(Math.abs(c.fov-100)<.011,'sprint FOV');
          check(Math.abs(c.position.y-(g.reduceMotion.matches?1.64:.32))<.002,'eye height');
          out.falls++;
          g.world=world;g.signal.revive();
          check(p.alive && !p.headroom.tight && !p.deathT && p.eye.distanceTo(c.position)<.001 &&
            Math.abs(c.position.y-b.pos.y-1.64)<.001,'respawn');
          out.revives++;
        }
    } finally {
      g.world=world;g.onPlayerDeath=prev.onDeath;g.sound.ready=prev.sound;
      g.reduceMotion.mode=prev.motion;g.viewSettings.fov=prev.fov;c.aspect=prev.aspect;
      g.pause();g.toMenu();g.setMode(prev.mode);g.resize();
    }
    return out;
  });
  assert.equal(result.falls,12);
  assert.equal(result.revives,result.falls);
  assert.equal(result.planes,4*2*4*(25+60+144));
  return result;
}
