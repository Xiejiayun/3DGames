import assert from 'node:assert/strict';

export async function checkPerception(page) {
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT, mode=g.mode, p=g.player;
    g.setMode('rescue'); g.beginLevel(1,'new'); g.state='paused';
    const old=g.world, enemies=g.enemies, clouds=g.grenades.clouds;
    const [e,watch,other]=enemies.list.filter(e=>e.role!=='heavy');
    const reset=()=>{
      for (const bot of enemies.list) {
        bot.alerted=bot.sees=bot.hasLast=false;
        bot.body.pos.set(36,0,36); bot.yaw=bot.kneelK=bot.shield=0;
      }
      e.body.pos.set(0,0,0);
      e.state='patrol'; e.guard=false; e.susp=e.hearT=0;
      clouds.length=0;
    };
    const place=(x,z,yaw=0)=>{
      p.body.pos.set(x,0,z); p.yaw=yaw; p.pitch=p.shake=0; p.applyCamera();
    };
    const sees=()=>{e.senseT=0; e.sense(.01); return e.sees;};
    const out={};
    try {
      g.world=new old.constructor();
      g.world.addBox(-40,-1,-40,40,0,40,{ground:true});
      reset(); p.crouch(); p.eyeH=1; place(0,2.1);
      out.quiet=!sees() && !e.alerted && !e.hasLast;
      reset(); p.noise(10,'step'); e.think(.01);
      out.heard=Math.cos(e.faceYaw)<-.99 && !e.sees && !e.hasLast;
      e.yaw=e.faceYaw;
      out.turned=sees() && e.alerted;
      e.state='combat'; place(0,-9);
      out.lost=!sees() && e.last.z===2.1;
      reset(); place(2,0);
      out.peripheral=sees();
      reset(); place(0,.65);
      out.contact=sees();

      reset(); p.stand(); p.eyeH=1.64; place(0,-8);
      const plume={x:0,cy:1.66,z:-6,r:1.22};
      clouds.push(plume);
      out.visibleChest=g.grenades.blocks(0,1.62,0,0,1.58,-8) && sees();
      plume.cy=.9;
      g.world.addBox(-2,1.45,-6,2,3,-5.8);
      out.splitCover=!sees();
      clouds.length=0;
      out.uncovered=sees();

      reset(); p.crouch(); p.eyeH=1; place(0,2.1);
      watch.body.pos.set(0,0,8); other.body.pos.set(0,0,-8);
      clouds.push({x:0,cy:1.2,z:4,r:2.4});
      out.approach=!sees(); e.hp=100;
      g.weapons.knifeStrike();
      out.silent=!e.alive && !watch.alerted && !other.alerted;
      clouds.length=0; enemies.witness(e);
      out.witness=watch.alerted && watch.hasLast && !other.alerted;
      watch.body.pos.set(0,0,0); watch.hp=100; watch.alerted=false;
      place(2,0,Math.PI/4);
      g.weapons.knifeStrike();
      out.side=watch.alive && watch.hp===25 && watch.alerted;
      return out;
    } finally {
      clouds.length=0; g.world=old; g.toMenu(); g.setMode(mode);
    }
  });
  for (const [key,passed] of Object.entries(result)) assert.ok(passed,key);
  return {...result,cover:await checkCover(page)};
}

async function checkCover(page) {
  const report=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT, mode=g.mode;
    g.setMode('rescue'); g.beginLevel(1,'new'); g.state='paused';
    const old=g.world, ai=g.enemies, list=ai.list;
    const e=list.find(a=>!a.guard);
    const points=ai.coverPoints;
    const result={};
    try {
      g.world=new old.constructor();
      g.world.addBox(-50,-1,-50,50,0,50,{ground:true});
      g.world.addBox(-8,0,-4,8,10,-3.5);
      for(const bot of list) bot.body.pos.set(35,0,35);
      e.body.pos.set(0,0,0); e.yaw=0; e.last.set(0,0,-16); e.hasLast=true;
      e.prefRange=10; e.sees=false; e.alerted=true; e.coverPt={x:0,z:0};
      ai.coverPoints=[{x:2,z:0}];
      const pos=g.player.body.pos;
      pos.set(0,0,2); g.player.applyCamera();
      result.memory=e.pickCover(false);
      e.state='combat'; e.coverCool=10; e.lostT=1; e.planT=2; e.plan={kind:'advance'};
      e.think(.01); result.pursuit=e.plan.kind;
      pos.set(0,0,-16); g.player.applyCamera();
      const mate=list.find(a=>a!==e);
      for (const [key,d,ally] of [['near',5,false],['far',32,false],['blocked',16,false],['ally',16,true]]) {
        e.last.set(0,0,-d);
        mate.body.pos.set(0,0,ally?-d:35);
        e.body.pos.set(0,0,0); e.body.vel.set(0,0,0);
        e.coverPt={x:0,z:0}; e.state='cover'; e.lostT=2; e.frags=1;
        e.tryT=e.waitT=e.coverT=e.throwT=e.reloadT=ai.nadeCool=0;
        e.job=null; e.mag=e.magMax;
        let frames=0;
        while(frames<60 && e.state==='cover'){
          e.update(1/60); frames++;
        }
        result[key]=[frames,e.state,e.frags];
      }
      // Keep the successful path alive. The thrower has moved beyond the wall.
      e.body.pos.set(0,0,-10); e.last.set(0,0,-26); e.state='cover';
      mate.body.pos.set(35,0,35); pos.set(0,0,3); g.player.applyCamera();
      e.coverPt={x:0,z:-10}; e.waitT=e.tryT=e.coverT=ai.nadeCool=0;
      e.job=null; e.frags=1; e.lostT=2; e.sees=false;
      for(let i=0;i<60 && !g.grenades.list.length;i++) e.update(1/60);
      result.thrown=e.frags===0 && g.grenades.list.length===1;
      return result;
    } finally {
      g.world=old; ai.coverPoints=points; g.toMenu(); g.setMode(mode);
    }
  });
  assert.ok(report.memory);
  assert.equal(report.pursuit,'advance');
  for(const key of ['near','far','blocked','ally']) {
    const [frames,state,remaining]=report[key];
    assert.ok(frames<=12 && state==='combat' && remaining===1,JSON.stringify(report));
  }
  assert.ok(report.thrown);
  return report;
}
