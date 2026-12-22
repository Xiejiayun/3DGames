import assert from 'node:assert/strict';

export async function checkCoverPose(page) {
  const result=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT, T=await import('three'), p=g.player, w=g.weapons;
    const prev={mode:g.mode,faction:g.faction};
    const out={poses:0,held:0,clear:0,frames:0,worst:0,step:0};
    const check=(ok,label)=>{if(!ok) throw Error('cover: '+label);};
    const v=new T.Vector3(), q=new T.Quaternion();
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
        function pose(yaw,k,pitch=0,run=0) {
          e.yaw=yaw;
          if(local) {
            p.pitch=pitch; p.crouching=k>.5; p.speed=run;
            p.avatar.phase=1.57; p.avatar.hip=0;
            return p.avatar.update(0,k);
          }
          e.faceYaw=yaw; e.kneelK=k; e.speedNow=run; e.aimPitch=pitch;
          e.walk=1.57; e.hipYaw=0; e.aimK=1; e.animate(0);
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
        // The wall plane ends at the corner. A clear shot past the
        // left end should retain the unobstructed weapon orientation.
        const world=wall(4,3);
        place(world);
        const aim=pose(0,0).arms.quaternion.clone();
        world.addBox(.47,0,-1.25,3,3,-.48);
        check(aim.angleTo(pose(0,0).arms.quaternion)<.001,'stowed beside open lane');
        out.clear++;
      }
    } finally {
      g.world=source; g.toMenu(); g.setFaction(prev.faction); g.setMode(prev.mode);
    }
    return out;
  });
  assert.equal(result.poses,196);
  assert.equal(result.clear,4);
  assert.ok(result.held>30 && result.worst<.01 && result.step<.3,JSON.stringify(result));
  return result;
}
