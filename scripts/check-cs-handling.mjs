import assert from 'node:assert/strict';

export async function checkHandling(page) {
  const result=await page.evaluate(async()=>{
    const T=await import('three'), g=MIDNIGHT_PORT;
    const max={wrist:0,elbow:0,grip:0,step:0,tip:0};
    const pt=new T.Vector3(),target=new T.Vector3();
    let poses=0;
    for(const name of ['Osprey','Rime','Ember','Dune']) for(const id of ['m4','ak','sniper']) {
      const rig=g.chars.rig(name,id), s=rig.support;
      const fore=s.hand.clone().sub(s.elbow), upper=s.elbow.clone().sub(s.upper.position);
      const mag=s.magazine.geometry;
      mag.computeBoundingBox();
      const grip=mag.boundingBox.getCenter(new T.Vector3()), previous=s.elbow.clone();
      for(let j=0;j<=252;j++) {
        const k=j/252;
        s.pose(k);
        pt.copy(fore).applyQuaternion(s.forearm.quaternion).add(s.forearm.position);
        max.wrist=Math.max(max.wrist,pt.distanceTo(j===0||j===252?s.hand:s.wrist));
        if(k>=.14 && k<=.57){
          target.copy(grip).add(s.magazine.position).multiply(rig.gun.scale).add(rig.gun.position);
          max.grip=Math.max(max.grip,pt.distanceTo(target));
        }
        pt.copy(upper).applyQuaternion(s.upper.quaternion).add(s.upper.position);
        max.elbow=Math.max(max.elbow,pt.distanceTo(s.forearm.position));
        max.step=Math.max(max.step,previous.distanceTo(s.forearm.position));
        previous.copy(s.forearm.position);
        poses++;
      }
      const attr=rig.gun.geometry.attributes.position;
      let tip=10;
      for(let j=0;j<attr.count;j++) tip=Math.min(tip,pt.fromBufferAttribute(attr,j).distanceTo(rig.tip));
      max.tip=Math.max(max.tip,tip);
    }

    const mode=g.mode, old=g.world;
    g.setMode('classic'); g.beginLevel(3,'new'); g.state='paused';
    const e=g.enemies.list.find(e=>e.role==='sniper'), s=e.rig.support;
    g.world=new old.constructor();
    e.body.pos.set(0,0,0); e.body.vel.set(0,0,0);
    e.yaw=0; e.aimK=1; e.aimPitch=0; e.animate(0);
    const barrel=e.rig.gun.localToWorld(e.rig.tip.clone());
    const clear=e.shotMuzzle(0,1.5,0).distanceTo(barrel);
    g.world.addBox(-2,-1,-3.1,2,3,-3);
    e.lightCone();
    const cone=e.beam.geometry.attributes.position;
    let reach=0;
    for(let i=0;i<cone.count;i++) reach=Math.max(reach,-cone.getZ(i)/7);
    const beam=e.beam.visible && reach>.2 && reach<.45;
    g.world.addBox(-2,-1,-.5,2,3,-.45);
    const wall=e.shotMuzzle(0,1.5,0).z;
    e.lightCone();
    const hidden=!e.glare.visible && !e.beam.visible;
    e.startReload(); e.mag=0; e.reloadTick(.73); e.animate(.01);
    const detached=!s.magazine.visible && s.moving;
    e.reloadTick(1.5); e.animate(.01);
    const ready=s.magazine.visible && !s.moving && e.mag===e.magMax && !s.magazine.position.length();

    // A search can finish mid-reload. The patrol must finish the same
    // magazine on the same clock, even if it stops to investigate a noise.
    const patrol=g.enemies.list.find(actor=>!actor.guard);
    Object.assign(patrol,{sees:false,alerted:false,mag:0,waitT:10,hearT:10,state:'patrol'});
    const tape=g.replay.tape, cues=tape.sounds;
    const count=cues.length;
    patrol.startReload();
    if(cues.slice(count).some(c=>c.kind==='reload')) throw Error('Click before contact');
    const contact=[],arm=patrol.rig.support;
    for(let j=1;j<=84;j++) {
      if(j===22) patrol.state='investigate';
      if(j===52) patrol.state='patrol';
      const before=cues.length;
      g.time+=.025;
      patrol.think(.025);patrol.animate(.025);
      for(const cue of cues.slice(before)) if(cue.kind==='reload') {
        const stage=contact.length;
        if(cue.local || cue.value!==stage || j!==Math.ceil([.15,.56,.78][stage]*84)) throw Error('Patrol reload timing');
        const pt=stage===2 ? arm.gun.localToWorld(target.copy(arm.action))
          : arm.forearm.localToWorld(target.copy(arm.hand).sub(arm.elbow));
        if(pt.distanceTo(cue)>1e-5) throw Error('Patrol sound left the weapon');
        contact.push(j);
      }
      if((j<84)!==(patrol.mag===0)) throw Error('Patrol reload interrupted');
    }
    if(contact.length!==3 || patrol.mag!==patrol.magMax || patrol.reloadT!==0) throw Error('Patrol never finished');

    // Stand close enough for a raised rifle to point its magazine into
    // the panel. Sample between the recorded poses in reverse as well.
    const scene=tape.roots.map(n=>n.clone()),targets=[];
    for(const root of scene) root.traverse(n=>targets.push(n));
    const copy=node=>targets[tape.nodes.indexOf(node)];
    const wrist=arm.hand.clone().sub(arm.elbow);
    let clearance=0;
    for(const height of [.95,3]) {
      const world=g.world=new old.constructor();
      world.addBox(-4,-1,-4,4,0,4,{ground:true});
      world.addBox(-3,0,-.39,3,height,-.35);
      const cover={coverAt:()=>world};
      patrol.body.pos.set(0,0,0);patrol.body.vel.set(0,0,0);
      world.moveBody(patrol.body,0);
      Object.assign(patrol,{speedNow:0,yaw:0,aimK:1,aimPitch:-.9,kneelK:height<1?1:0});
      const inspect=(fore,mag)=>{
        if(!mag.visible) return;
        mag.localToWorld(pt.copy(arm.grip));
        fore.localToWorld(target.copy(wrist));
        if(pt.distanceTo(target)>.0001) throw Error('Magazine detached from hand');
        for(const part of [mag,fore]) {
          const a=part.geometry.attributes.position;
          for(let i=0;i<a.count;i++) {
            pt.fromBufferAttribute(a,i).applyMatrix4(part.matrixWorld);
            if(pt.y<height && pt.z<-.36) throw Error('Reload through wall');
          }
        }
        clearance++;
      };
      const start=g.time;
      patrol.startReload();
      for(let i=1;i<=84;i++) {
        g.time+=.025;patrol.reloadTick(.025);patrol.animate(0);
        tape.record(g);
        if(i>=17 && i<=44) inspect(arm.forearm,arm.magazine);
      }
      for(let i=128;i>=51;i--) {
        tape.sample(start+i/120-tape.startTime,targets,cover);
        inspect(copy(arm.forearm),copy(arm.magazine));
      }
    }
    if(clearance<170) throw Error('Magazine hidden for too long');

    g.world=old; g.toMenu(); g.setMode('signal'); g.beginLevel(1,'new'); g.state='paused';
    const ally=g.signal.allies[0], hand=ally.rig.support;
    ally.startReload(); ally.reloadTick(.73); ally.animate(.01);
    if(hand.magazine.visible) throw Error('Squad reload animation missing');
    g.signal.squad.respawn(ally);
    const revived=!hand.moving && hand.magazine.visible && !ally.glare.visible && !ally.beam.visible;
    g.toMenu(); g.setMode(mode);
    return {poses,max,clear,beam,wall,hidden,detached,ready,revived,contact,clearance};
  });
  const {max}=result;
  assert.ok(max.wrist<.001 && max.elbow<.001 && max.grip<.034 && max.step<.006 && max.tip<.006,JSON.stringify(max));
  assert.ok(result.clear<1e-6 && result.wall>-.45 && result.wall<-.3,JSON.stringify(result));
  for(const key of ['beam','hidden','detached','ready','revived']) assert.ok(result[key],key);
  return result;
}

export async function checkPatrolBeam(page) {
  const report=await page.evaluate(async()=>{
    const T=await import('three'),g=MIDNIGHT_PORT,r=g.renderer;
    const {mode,world}=g;
    const camera=new T.OrthographicCamera(-4,4,1.5,-1.5,.01,20);
    const scene=new T.Scene(),target=new T.WebGLRenderTarget(256,96);
    const data=new Uint8Array(256*96*4);
    const clear=r.getClearColor(new T.Color()),alpha=r.getClearAlpha(),prior=r.getRenderTarget();
    const report={};
    try {
      g.setMode('classic');g.beginLevel(3,'new');g.state='paused';
      const e=g.enemies.list.find(e=>e.role==='sniper');
      const w=g.world=new world.constructor();
      e.body.pos.set(0,0,0);e.body.vel.set(0,0,0);
      e.yaw=e.aimPitch=0;e.aimK=1;e.animate(0);
      const {x,y,z}=e.glare.getWorldPosition(new T.Vector3());
      camera.position.set(x+6,y,z-3.5);camera.lookAt(x,y,z-3.5);
      g.camera.position.copy(camera.position);
      const copy=e.beam.clone();
      scene.add(copy);
      copy.matrixAutoUpdate=false;
      r.setRenderTarget(target);r.setClearColor(0,1);
      const measure=()=>{
        e.lightCone();
        e.beam.updateWorldMatrix(true,false);
        copy.matrix.copy(e.beam.matrixWorld);copy.matrixWorldNeedsUpdate=true;
        copy.visible=e.beam.visible;
        r.clear();r.render(scene,camera);
        r.readRenderTargetPixels(target,0,0,256,96,data);
        // Above and below the beam's axis, at least half a metre
        // beyond the panel. Brightness comes from the shaft alone.
        let top=0,bottom=0,front=0;
        for(let j=0;j<96;j++) for(let i=0;i<256;i++) {
          const value=data[(j*256+i)*4];
          if(i>144) { if(j>49)top+=value;if(j<46)bottom+=value; }
          else if(i<94) front+=value;
        }
        return [top,bottom,front,+e.glare.visible];
      };
      report.open=measure();
      const wall=w.addBox(-2,y,z-3.03,2,y+2,z-3);
      report.half=measure();
      wall.minY=y-2;
      report.full=measure();
      wall.noRay=true;
      const cloud={x,cy:y,z:z-3,r:1.05};
      g.grenades.clouds.push(cloud);
      report.mist=measure();
      cloud.r=5.8;
      report.dense=measure();
      g.grenades.clouds.length=0;
      report.clear=measure();
      w.addBox(x+1,y-.2,z-1,x+1.3,y+.2,z-.4);
      report.glare=measure();
      return report;
    } finally {
      r.setRenderTarget(prior);r.setClearColor(clear,alpha);target.dispose();
      g.world=world;g.toMenu();g.setMode(mode);
    }
  });
  const {open,half,full,mist,dense,clear,glare}=report;
  assert.ok(open[0]>0 && open[1]>0 && Math.abs(open[0]-open[1])<.05*open[0]);
  assert.ok(!half[0] && half[1]>.5*open[1]);
  assert.ok(!full[0] && !full[1] && full[2]>0);
  assert.ok(mist[0]<open[0] && mist[1]<open[1] && mist[2]>0);
  assert.deepEqual(dense,[0,0,0,0]);
  assert.deepEqual(clear,open);
  assert.ok(open[3] && !glare[3] && glare[0] && glare[1]);
  return report;
}

export async function checkPatrolReplay(page) {
  const report=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,r=g.replay,{mode,world}=g;
    try {
      g.setMode('classic');g.beginLevel(3,'new');g.state='playing';
      const w=g.map.world=g.world=new world.constructor();
      w.addBox(-20,-1,-20,20,0,20,{ground:true});
      w.addBox(-.4,0,-3.1,.4,3,-3);
      const e=g.enemies.list.find(a=>a.role==='sniper');
      const p=g.player;
      p.body.pos.set(0,0,-7);p.yaw=Math.PI;p.applyCamera();p.avatar.update(0);
      const live=[],read=({beam,glare})=>{
        const pos=beam.geometry.attributes.position;
        let reach=0;
        if(beam.visible) for(let i=0;i<pos.count;i++) reach=Math.max(reach,-pos.getZ(i));
        return [glare.visible,glare.scale.x,reach];
      };
      for(let i=0;i<=12;i++) {
        g.time=i/20;
        e.body.pos.set(i%2?1.6:0,0,0);e.body.vel.set(0,0,0);
        e.yaw=0;e.aimK=1;e.aimPitch=0;e.animate(.05);
        e.glare.scale.setScalar(.18+.02*i);
        // Recording precedes the display pass. A lens emerging from
        // cover will still have its previous visibility flag here.
        r.tape.record(g);
        e.lightCone();
        live.push(read(e));
      }
      g.finish();r.open();r.play(false);
      const copy=r.world.patrols[g.enemies.list.indexOf(e)];
      if(copy.beam.geometry===e.beam.geometry) throw Error('Shared live cone');
      const seeks=[];
      for(const i of [1,8,7,6,5,3,0,11,3,2,1]) {
        r.seek(i/20);r.update(performance.now(),'low');
        const pose=read(copy);
        if(pose[0]!==live[i][0] || Math.abs(pose[1]-live[i][1])>.0001 ||
            Math.abs(pose[2]-live[i][2])>.0001) throw Error('Lamp at '+i+' '+pose+' vs '+live[i]);
        seeks.push(i);
      }
      r.close();
      if(JSON.stringify(read(e))!==JSON.stringify(live.at(-1))) throw Error('Mutated live lamp');
      return {seeks,covered:live[0],clear:live[1]};
    } finally {
      if(r.world) r.close();
      g.world=g.map.world=world;
      g.toMenu();g.setMode(mode);
    }
  });
  assert.ok(!report.covered[0] && report.clear[0] && report.covered[2]<report.clear[2]);
  return report;
}
