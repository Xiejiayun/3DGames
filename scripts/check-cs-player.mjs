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
