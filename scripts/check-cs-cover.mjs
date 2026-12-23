import assert from 'node:assert/strict';

export async function checkCoverPose(page) {
  const result=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT, T=await import('three'), p=g.player, w=g.weapons;
    const prev={mode:g.mode,faction:g.faction};
    const out={ground:0,impacts:0,aimed:0,error:0,poses:0,held:0,clear:0,frames:0,worst:0,step:0};
    const check=(ok,label)=>{if(!ok) throw Error('cover: '+label);};
    const v=new T.Vector3(), sight=new T.Vector3(), q=new T.Quaternion();
    g.setMode('classic'); g.setFaction('ct'); g.beginLevel(4,'new'); g.state='paused';
    const source=g.world, ai=g.enemies;
    const wall=(d,h,roof=0)=>{
      const world=g.world=new source.constructor();
      world.addBox(-5,-1,-5,5,0,5,{ground:true});
      world.addBox(-4,0,-d-.04,4,h,-d);
      if(roof) world.addBox(-2,roof,-2,2,roof+.2,2);
      return world;
    };
    function inspect(r,wall,height,roof) {
      r.root.updateMatrixWorld(true);
      for(const part of [...r.damageParts,r.support.gun,r.support.magazine]) {
        const pts=part.geometry.attributes.position, m=part.matrixWorld;
        for(let i=0;i<pts.count;i++) {
          v.fromBufferAttribute(pts,i).applyMatrix4(m);
          if(v.y<height) out.worst=Math.max(out.worst,-v.z-wall);
          if(v.y<height && -v.z>wall+.01) throw Error('cover: '+part.name+' through '+[wall,height,v.z]);
          if(roof && v.y>roof+.01) throw Error('cover: overhead '+part.name+' '+v.y);
        }
      }
      out.poses++;
    }
    try {
      const actors=[ai.list[0],ai.list.find(e=>e.role==='heavy'),ai.list.find(e=>e.role==='sniper'),p];
      check(actors.every(Boolean),'missing actors');
      for(const e of actors) {
        const local=e===p, b=e.body;
        const place=(world)=>{
          b.pos.set(0,0,0); b.vel.set(0,0,0); b.onGround=true;
          world.moveBody(b,0);
        };
        function pose(yaw,k,pitch=0,run=0,hip=0,phase=1.57) {
          e.yaw=yaw;
          if(local) {
            p.pitch=pitch; p.crouching=k>.5; p.speed=run;
            p.avatar.phase=phase; p.avatar.hip=hip;
            return p.avatar.update(0,k);
          }
          e.faceYaw=yaw; e.kneelK=k; e.speedNow=run; e.aimPitch=pitch;
          e.walk=phase; e.hipYaw=hip; e.aimK=1; e.animate(0);
          return e.rig;
        }
        if(local) {w.current='ar'; w.wall=0; w.drawK=1;}
        for(const d of [local?.37:.35,.53]) for(const h of [.96,3]) {
          const world=wall(d,h);
          place(world);
          const hit=world.raycast(0,.55,0,0,0,-1,2);
          const col=world.hit.col, support=world._gcol;
          for(const yaw of [-.52,0,.52,.79]) for(const [st,pitch,run] of [[0,0,0],[1,.32,0],[0,-.32,6]]) {
            const r=pose(yaw,st,pitch,run);
            inspect(r,d,h);
            if(Math.abs(r.arms.rotation.x)>.5) out.held++;
          }
          check(hit===world.hit.t && col===world.hit.col && world._gcol===support,'overwrote impact or ground');
        }
        place(wall(.45,3,2.08));
        inspect(pose(0,0),.45,3,2.08);
        // Crossing the crouch threshold used to instantly flip low ready
        // to high ready. Check the display rig at successive eye heights.
        for(const h of [.96,1.7,3]) for(const roof of [0,2.08]) {
          place(wall(.42,h,roof));
          for(let i=0;i<=60;i++) {
            const {arms}=pose(0,i/60);
            if(i) out.step=Math.max(out.step,q.angleTo(arms.quaternion));
            q.copy(arms.quaternion); out.frames++;
          }
        }
        for(let i=0;i<=80;i++){
          const {arms}=pose((i-40)/90,0);
          if(i) out.step=Math.max(out.step,q.angleTo(arms.quaternion));
          q.copy(arms.quaternion); out.frames++;
        }
        const world=wall(4,3);
        place(world);
        // Compare the transformed gun axis with the intended sight line
        // clear of cover, including a crouch and both halves of a stride.
        const yaw=.62;
        for(const pitch of [-.4,0,.4]) for(const hip of [-1,0,1]) for(const phase of [-1.57,1.57])
          for(const [k,speed] of [[0,0],[1,0],[.5,2.7],[0,3.65],[0,5.75]]) {
            const r=pose(yaw,k,pitch,speed,hip,phase);
            const gun=r.support.gun;
            gun.updateWorldMatrix(true,false);
            v.set(0,0,-1).transformDirection(gun.matrixWorld);
            sight.set(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch));
            out.error=Math.max(out.error,v.angleTo(sight));
            out.aimed++;
          }
        // The wall plane ends at the corner. A clear shot past the
        // left end should retain the unobstructed weapon orientation.
        const aim=pose(0,0).arms.quaternion.clone();
        world.addBox(.47,0,-1.25,3,3,-.48);
        check(aim.angleTo(pose(0,0).arms.quaternion)<.001,'stowed beside open lane');
        out.clear++;
        if(local) {
          // Keep the knee pads and muzzle above the actual ramp during
          // a cross-slope hit, including a crouch mid-stride.
          for(const dir of [-1,1]) {
            const terrain=g.world=new source.constructor();
            const floor=terrain.addRamp(-4,-5,4,5,-4,-2,2,2,dir);
            b.pos.set(0,terrain.topAt(floor,0,0,b.radius),0);
            b.onGround=true; b.groundCol=floor;
            for(const id of ['ar','sniper']) for(const yaw of [0,1.51,-1.54,Math.PI])
              for(const k of [.52,.86,1]) for(const side of [-1,1]) {
                w.current=id;
                p.hitPose.reset();
                p.hitPose.strike(g.time-.15,27,0,side,'body',-.18);
                p.hitPose.strike(g.time-.079,48,0,side,k===1?'blast':'legs',-.23);
                const r=pose(yaw,k,-.56,1.9,0,Math.PI+.07);
                r.root.updateMatrixWorld(true);
                for(const m of [r.support.gun,...r.gait.legs.map(l=>l.lower.children[0])]) {
                  const a=m.geometry.attributes.position;
                  for(let j=0;j<a.count;j++) {
                    v.fromBufferAttribute(a,j).applyMatrix4(m.matrixWorld);
                    check(v.y>=terrain.hAt(floor,v.x,v.z)-.001,'reaction below slope '+[id,yaw,k,dir,side,m.name]);
                  }
                }
                out.impacts++;
              }
          }
          p.hitPose.reset();
          // Check vertices, including the folded bipod, not just the muzzle.
          for(const [grade,edge] of [[0,3],[.43,3],[0,.39],[.31,.76]]) {
            const terrain=g.world=new source.constructor();
            const floor=grade ? terrain.addRamp(-3,-edge,3,3,-2,0,(3+edge)*grade,1,-1)
              : terrain.addBox(-3,-1,-edge,3,0,3,{ground:true});
            b.pos.set(0,terrain.topAt(floor,0,0,b.radius),0);
            b.onGround=true;b.groundCol=floor;
            for(const id of ['ar','sniper']) for(const angle of [0,Math.PI/3,Math.PI])
              for(const pitch of [-.9,-.8,-.65,-.53,-.15]) {
                w.current=id;
                const r=pose(angle,1,pitch), gun=r.support.gun;
                gun.updateWorldMatrix(true,false);
                const pts=gun.geometry.attributes.position;
                for(let j=0;j<pts.count;j++) {
                  v.fromBufferAttribute(pts,j).applyMatrix4(gun.matrixWorld);
                  if(v.z>=floor.minZ) check(v.y>=terrain.hAt(floor,v.x,v.z)-.001,'barrel below terrain');
                }
                if(edge===.39 && !angle) {
                  v.set(0,0,-1).transformDirection(gun.matrixWorld);
                  check(Math.abs(Math.asin(v.y)-pitch)<.002,'muzzle held over open edge');
                }
                out.ground++;
              }
          }
        }
      }
    } finally {
      g.world=source; g.toMenu(); g.setFaction(prev.faction); g.setMode(prev.mode);
    }
    return out;
  });
  assert.equal(result.poses,196);
  assert.equal(result.clear,4);
  assert.equal(result.aimed,360);
  assert.equal(result.ground,120);
  assert.equal(result.impacts,96);
  assert.ok(result.error<2*Math.PI/180,JSON.stringify(result));
  assert.ok(result.held>30 && result.worst<.01 && result.step<.3,JSON.stringify(result));
  return result;
}

// Use the overlapping slats on the pier crane. Both sides of a stance
// change are clear, but the path between their rifles can cross a slat.
export async function checkLowRoof(page) {
  const result=await page.evaluate(async()=>{
    const {ReplayWorld}=await import('./assets/cs/replay-world.js');
    const T=await import('three'),g=MIDNIGHT_PORT,p=g.player,b=p.body,w=g.weapons,i=g.input,c=g.camera;
    const prev={mode:g.mode,site:g.map.key,aspect:c.aspect,fov:g.viewSettings.fov,
      ai:g.enemies.update,sound:g.sound.ready};
    const point=new T.Vector3(),out={frames:0,low:0,exact:0,replay:0,error:0};
    const check=(ok,label)=>{if(!ok) throw Error('low roof: '+label);};
    let scene;
    try {
      await g.setSite('pier');g.setMode('classic');
      g.sound.ready=false;g.enemies.update=()=>{};
      g.beginLevel(1,'new');g.state='playing';
      const world=g.world, tape=g.replay.tape;
      const beams=world.cols.filter(col=>col.minY>3 && col.minY<3.7 && col.maxZ>=29.1 &&
        col.minZ<=29.9 && col.maxX>22 && col.minX<25);
      check(beams.length>1,'missing crane');
      const clear=(v,eps)=>beams.every(o=>v.x<=o.minX+eps || v.x>=o.maxX-eps ||
        v.z<=o.minZ+eps || v.z>=o.maxZ-eps || v.y<=o.minY+eps || v.y>=o.maxY-eps);
      const inspect=(view,root,parts)=>{
        view.updateMatrixWorld(true);root.updateMatrixWorld(true);
        check(clear(view.position,0),'eye');
        for(const x of [-1,0,1]) for(const y of [-1,0,1])
          check(clear(point.set(x,y,-1).unproject(view),0),'near plane');
        for(const part of parts) {
          const pos=part.geometry.attributes.position;
          for(let j=0;j<pos.count;j++) {
            point.fromBufferAttribute(pos,j).applyMatrix4(part.matrixWorld);
            check(clear(point,.005),'intersection '+[part.name,g.time,point.toArray()]);
          }
        }
      };
      c.aspect=4;g.viewSettings.fov=100;w.updateFov();
      const x=23.828,z=30.261;
      const floor=world.groundAt(x,z,b.radius,2.1);
      check(Math.abs(floor-1.9)<.01,'deck');
      b.pos.set(x,floor,z);b.groundCol=world._gcol;b.onGround=true;
      b.vel.z=-8;p.speed=8;p.yaw=0;p.pitch=.02;p.shield=30;
      p.applyCamera();w.resetTransient();
      const rig=p.avatar.update(0);
      const parts=[...rig.damageParts,rig.support.gun,rig.support.magazine];
      g.time=0;tape.start(g);tape.record(g);
      const actual=[{t:0,eye:p.eye.clone()}];
      const step=()=>{
        g.step(.04);
        inspect(c,rig.root,parts);
        actual.push({t:g.time,eye:p.eye.clone()});
        out.frames++;
        if(p.headroom.tight) out.low++;
      };
      i.keys.add('KeyW');i.keys.add('KeyC');p.crouch();
      for(let j=0;j<4;j++) step();
      check(!p.stand() && p.headroom.tight && p.eye.y<3.09,'stood too soon');
      i.keys.delete('KeyW');i.keys.delete('KeyC');i.keys.add('KeyS');
      for(let j=0;j<15;j++) {
        p.stand();
        step();
      }
      check(!p.crouching && !p.headroom.tight && p.eyeH>1.56,'remained crouched');
      tape.record(g,true);
      scene=new ReplayWorld(g,tape);
      const clones=parts.map(m=>scene.targets[tape.nodes.indexOf(m)]);
      for(let j=tape.count-1;j>=0;j--) {
        const t=tape.at(j).time;
        const frame=tape.at(j);
        if(j && frame.cuts?.includes(tape.heroRange)) {
          scene.render((t+tape.at(j-1).time)/2,'low',null);
          inspect(scene.view,scene.hero,clones);
          out.replay++;
        }
        if(!frame.lowRoof && !frame.cuts) continue;
        scene.render(t,'low',null);
        inspect(scene.view,scene.hero,clones);
        const sample=actual.find(v=>Math.abs(v.t-t)<1e-7);
        out.error=Math.max(out.error,sample.eye.distanceTo(scene.view.position));
        out.exact++;
      }
    } finally {
      scene?.close();
      g.enemies.update=prev.ai;g.sound.ready=prev.sound;
      g.viewSettings.fov=prev.fov;c.aspect=prev.aspect;
      g.pause();g.toMenu();g.setMode(prev.mode);await g.setSite(prev.site);g.resize();
    }
    return out;
  });
  assert.equal(result.frames,19);
  assert.equal(result.replay,2);
  assert.ok(result.low>=4 && result.exact>=3 && result.error<1e-5,JSON.stringify(result));
  return result;
}
