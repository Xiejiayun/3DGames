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
      const notes=g.replay.tape.patrol;
      notes.sample(g.time,enemies.list,p);
      clouds.push({x:0,cy:1.2,z:4,r:2.4});
      out.approach=!sees(); e.hp=100;
      g.weapons.knifeStrike();
      out.silent=!e.alive && !watch.alerted && !other.alerted;
      out.noWitness=!notes.sample(g.time,enemies.list,p);
      out.meleeOnly=g.stats.kills===1 && !g.stats.shots && !g.stats.hits;
      g.stats.shots=4;g.stats.hits=1;
      clouds.length=0; enemies.witness(e);
      out.witness=watch.alerted && watch.hasLast && !other.alerted;
      const sight=notes.sample(g.time,enemies.list,p);
      out.witnessNote=sight?.action==='witness' && sight.observer===watch.idx &&
        sight.fallen===e.name && sight.range===8 && !watch.sees;
      watch.body.pos.set(0,0,0); watch.hp=100; watch.alerted=false;
      place(2,0,Math.PI/4);
      g.weapons.knifeStrike();
      out.side=watch.alive && watch.hp===25 && watch.alerted;
      place(10,10);g.weapons.knifeStrike();
      out.firearmStats=g.stats.shots===4 && g.stats.hits===1;
      return out;
    } finally {
      clouds.length=0; g.world=old; g.toMenu(); g.setMode(mode);
    }
  });
  for (const [key,passed] of Object.entries(result)) assert.ok(passed,key);
  return {...result,impacts:await checkImpactHearing(page),
    cover:await checkCover(page),blasts:await checkBlastPerception(page),
    lanes:await checkFiringLanes(page),walks:await checkPatrolWalks(page),
    loops:await checkPatrolLoops(page),random:await checkRoundRandom(page)};
}

// Fire through a box into a second surface. An impact is a local cue,
// not an extra gunshot or a new observation of the player's position.
async function checkImpactHearing(page) {
  return page.evaluate(()=>{
    const g=MIDNIGHT_PORT,{mode,world,player:p,enemies:ai,weapons:w,camera,input,sound,fx}=g;
    const {ready}=sound,oldPress=input.firePressed,tape=g.replay.tape;
    const check=(ok,key)=>{if(!ok) throw Error('Impact hearing · '+key);};
    try {
      g.setMode('classic');sound.ready=false;
      g.beginLevel(1,'new');g.state='playing';
      const scene=g.world=new world.constructor();
      scene.addBox(-120,-1,-120,120,0,120,{ground:true});
      scene.addBox(-.55,0,-35,.55,4,-34,{mat:'wood'});
      scene.addBox(-12,0,-39,12,4,-38,{mat:'metal'});
      const [walker,behind,busy,far]=ai.list,guard=ai.list.find(e=>e.guard);
      for(const e of ai.list) e.body.pos.set(42,0,-42);
      walker.body.pos.set(3,0,-32);
      behind.body.pos.set(4,0,-40);
      busy.body.pos.set(-3,0,-33);
      busy.alerted=busy.hasLast=true;busy.last.set(-7,0,-24);
      guard.body.pos.set(-5,0,-29);
      far.body.pos.set(19,0,-34);
      w.currentSpread=()=>0;
      const shoot=time=>{
        g.time=time;
        p.body.pos.set(0,0,32);
        camera.position.set(0,1,32);camera.lookAt(0,1,-38);camera.updateMatrixWorld();
        w.cool=0;input.firePressed=true;w.update(.02);input.firePressed=false;
        const [front,back]=fx.impacts.pending;
        check(front && back && front.time<back.time,'penetration');
        p.body.pos.set(18,0,7);
        return [front.time,back.time];
      };
      const advance=at=>{g.time=at;fx.impacts.advance(at);tape.record(g);};
      const [first,second]=shoot(.1);
      advance(first-.0001);
      check(!walker.hearT && !walker.hasLast && !walker.susp,'early contact');
      advance(first);
      const level=walker.susp;
      check(walker.hearT>0 && walker.noise.z===-34 && level>0 && level<1,'first sound');
      advance(second);
      check(walker.susp===level && walker.noise.z===-34,'one bullet counted twice');
      walker.senseT=2;
      for(let j=1;j<=8;j++){
        g.time=second+j*.025;
        walker.update(.025);
        tape.record(g);
      }
      const pitch=tape.at(tape.count-1).sights[2*walker.idx+1];
      check(walker.aimPitch<-.05 && Math.abs(walker.aimPitch-pitch)<.015,'looking down at contact');
      const [,last]=shoot(.6);
      advance(last);
      check(walker.state==='investigate' && !walker.hasLast && !walker.alerted,'unknown shooter');
      check(guard.state==='guard' && guard.watchT>0 && !guard.hasLast,'watch the noise from post');
      check(!behind.hearT && !far.hearT && !busy.hearT && busy.last.z===-24,'wall, range or fresh contact');
      const notes=tape.events.filter(e=>e.kind==='notice');
      check(notes.length===2 && notes.every(e=>e.cue==='impact' && e.observer===walker.idx) &&
        notes[0].action==='heard' && notes[1].action==='search','replay');
      return {cues:notes.length,level,pitch};
    } finally {
      g.world=world;input.firePressed=oldPress;delete w.currentSpread;
      g.pause();g.toMenu();g.setMode(mode);sound.ready=ready;
    }
  });
}

// Run the full roster without combat. A walker circling an occupied
// waypoint can keep moving forever, so count arrivals, not footsteps.
async function checkPatrolLoops(page) {
  return page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,{random,mode,baseIndex}=g,rows=[];
    await Promise.all(g.maps.map((_,i)=>g.loadMap(i)));
    const hz=25;
    try {
      g.setMode('classic');
      for(let i=0;i<g.maps.length;i++) {
        g.selectSite(i);
        g.random=new random.constructor(38418);
        g.beginLevel(8,'new');g.state='paused';
        const ai=g.enemies;
        for(const e of ai.list) { e.senseT=160;e.animate=()=>{}; }
        const walks=ai.list.filter(e=>!e.guard).map(e=>({e,goal:e.routeI,count:0,last:0}));
        if(walks.length!==11 || ai.list.length!==17) throw Error('Incomplete patrol roster');
        let longest=0;
        for(let tick=1;tick<=150*hz;tick++) {
          g.time=tick/hz;
          ai.update(1/hz);
          for(const w of walks) {
            const {e,goal}=w,[x,z]=e.route[goal],p=e.body.pos;
            const age=g.time-w.last;
            if(age>22 || !e.body.onGround || e.state!=='patrol')
              throw Error(g.map.key+' · patrol '+e.idx+' stalled en route to '+[x,z]+' at '+p.toArray());
            if(e.routeI===goal) continue;
            if(Math.hypot(p.x-x,p.z-z)>.55) throw Error('Skipped patrol waypoint');
            longest=Math.max(longest,age);
            w.count++;w.last=g.time;w.goal=e.routeI;
          }
          if(walks.every(w=>w.count>=w.e.route.length)) break;
        }
        if(walks.some(w=>w.count<w.e.route.length)) throw Error(g.map.key+' · incomplete patrol loop');
        rows.push({map:g.map.key,walks:walks.length,seconds:g.time,longest});
        g.toMenu();
      }
    } finally {
      if(g.state==='paused') g.toMenu();
      g.random=random;g.selectSite(baseIndex);g.setMode(mode);
    }
    return rows;
  });
}

// Warming a model in the lobby changes the number of object IDs
// allocated during play. Exercise both paths against the same round.
async function checkRoundRandom(page) {
  return page.evaluate(async()=>{
    const {Object3D}=await import('three');
    const g=MIDNIGHT_PORT,p=g.player,w=g.weapons,i=g.input;
    const {random,mode}=g,trace=g.fx.tracer;
    const run=extra=>{
      const lines=[],steps=[];
      g.random=new random.constructor(31487);
      if(extra) new Object3D();
      g.beginLevel(4,'new');g.state='playing';
      g.fx.tracer=function(...args) {
        lines.push(args.slice(0,6));
        return trace.apply(this,args);
      };
      const pos=p.body.pos;
      w.give('ar');w.select('ar');
      for(let n=0;n<60;n++) {
        if(extra && n%3===0) new Object3D();
        i.fire=true;i.firePressed=n===0;
        if(n===10)g.loot.drop(pos.x+2,pos.y,pos.z);
        g.step(1/30);
        const bot=g.enemies.list[0];
        steps.push([p.recY,p.recP,bot.senseT,bot.react,bot.yaw,...bot.body.pos.toArray()]);
      }
      const items=g.loot.items.map(item=>[item.type,item.cash,item.yaw]);
      const shots=g.stats.shots;
      g.state='paused';g.toMenu();
      return {shots,lines,steps,items};
    };
    try {
      g.setMode('classic');
      const a=run(false),b=run(true);
      if(!a.shots || !a.lines.length || !a.items.length || JSON.stringify(a)!==JSON.stringify(b))
        throw Error('Creating a render object changed a shot, patrol or supply');
      return {shots:a.shots,lines:a.lines.length,frames:a.steps.length};
    } finally {
      g.fx.tracer=trace;
      if(g.state==='playing')g.state='paused';
      if(g.state==='paused')g.toMenu();
      g.setMode(mode);g.random=random;
    }
  });
}

// Exercise the game's own acceleration and cornering on the sections
// where a route used to turn back at the foot of a ramp.
async function checkPatrolWalks(page) {
  const rows=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,mode=g.mode,random=g.random.bot;
    const {route,lengthFrom}=await import('./assets/cs/rescue.js');
    const plans={
      pier:{walks:[[56,59],[59,56],[7,79]],cover:[74,79]},
      souk:{walks:[[5,108],[187,5],[16,155]],cover:[28,33]},
      summit:{walks:[[16,120],[29,66],[61,32]],cover:[22,45]},
    };
    const rows=[];
    await Promise.all(g.maps.map((_,i)=>g.loadMap(i)));
    g.setMode('rescue');
    try {
      for(let level=1;level<=3;level++) {
        g.beginLevel(level,'new');g.state='paused';
        const map=g.map,w=g.world,nodes=map.nav.nodes;
        const {walks,cover}=plans[map.key];
        const [e,...others]=g.enemies.list,b=e.body,p=b.pos,think=e.think;
        g.player.alive=false;
        for(const other of others) other.alive=false;
        const reset=start=>{
          p.copy(start);
          p.y=w.groundAt(p.x,p.z,b.radius,p.y+.55);
          b.vel.set(0,0,0);
          Object.assign(b,{onGround:true,groundCol:null,landed:0,lift:0,hitX:false,hitZ:false});
          Object.assign(e,{path:null,pathI:0,sideT:0,stuckT:0,speedNow:0,plan:null,repathT:0});
        };
        const check=(ok,reason)=>{if(!ok)throw Error(map.key+' · '+reason+' at '+p.toArray());};
        // Only steering is under test in this group. No animated targets
        // or random combat objectives should change the requested route.
        e.animate=()=>{};
        for(const hz of [25,60]) {
          const dt=1/hz;
          let farthest=0;
          for(const [a,z] of walks) {
            const goal=nodes[z],speed=3.7;
            reset(nodes[a]);
            const line=route(map,p,goal,b.radius);
            check(line.length,'missing route');
            const length=lengthFrom(p,line);
            let arrived=false,travel=0,still=0;
            e.think=()=>{
              e.moveX=e.moveZ=0;
              arrived=e.follow(goal.x,goal.z,speed,dt,goal.y);
            };
            for(let tick=0;tick<hz*(length/speed*1.4+4)&&!arrived;tick++) {
              const prev=p.clone();
              e.update(dt);
              travel+=p.distanceTo(prev);
              still=e.speedNow<.12?still+dt:0;
              check(still<.55 && b.onGround && w.bodyFree(p.x,p.y,p.z,b.radius,b.height),'unsupported or stalled');
            }
            farthest=Math.max(farthest,travel);
            check(arrived && p.distanceTo(goal)<.55 && travel<length*1.3+1,'failed descent or turn');
          }
          e.think=think;
          reset(nodes[cover[0]]);
          const target=nodes[cover[1]];
          e.prefRange=16;e.sees=false;e.hasLast=true;e.last.copy(target);
          let seed=91471+cover[0]*831+cover[1]*287;
          g.random.bot=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
          check(e.pickCover(false) && e.coverPt.y>1,'no cover on the upper route');
          g.random.bot=random;
          e.state='cover';e.waitT=10;
          for(let tick=0;tick<5.5*hz;tick++) {
            e.update(dt);
            if(e.speedNow<.05 && p.distanceTo(e.coverPt)<.18) break;
          }
          check(p.distanceTo(e.coverPt)<.18 && b.onGround && e.kneel,'missed cover');
          for(const h of [1.05,1.45,1.5]) {
            check(!w.lineClear(p.x,p.y+h,p.z,target.x,target.y+1.5,target.z),'exposed after stopping');
          }
          rows.push({map:map.key,hz,walks:walks.length,farthest,cover:p.y});
        }
        g.toMenu();
      }
    } finally {
      g.random.bot=random;
      if(g.state==='paused') g.toMenu();
      g.setMode(mode);
    }
    return rows;
  });
  assert.equal(rows.length,6);
  assert.equal(new Set(rows.map(r=>r.map)).size,3);
  return rows;
}

// Freeze the random spread, then send a round along the same line
// after the fire decision. The front body must stop it without damage.
async function checkFiringLanes(page) {
  return page.evaluate(()=>{
    const g=MIDNIGHT_PORT,p=g.player,ai=g.enemies,fx=g.fx;
    const {world,mode}=g,random=g.random.bot,trace=fx.tracer;
    const checks=[];
    const check=(ok,name)=>{if(!ok)throw Error('Firing lane · '+name);checks.push(name);};
    const place=(e,x,z)=>{
      e.body.pos.set(x,0,z);e.body.vel.set(0,0,0);
      e.shield=0;e.yaw=e.kneelK=0;e.animate(0);
    };
    const player=(x,z)=>{
      p.body.pos.set(x,0,z);p.shield=p.armor=0;p.health=100;p.yaw=Math.PI;
      p.applyCamera();p.avatar.update(0);
    };
    const newRange=()=>{
      g.world=new world.constructor();
      g.world.addBox(-40,-1,-40,40,0,40,{ground:true});
    };
    let endZ;
    fx.tracer=(x,y,z,tx,ty,tz)=>{endZ=tz;};
    try {
      g.setMode('classic');g.beginLevel(4,'new');g.state='playing';
      newRange();g.random.bot=()=>.5;
      const [a,b]=ai.list,scope=ai.list.find(e=>e.role==='sniper');
      for(const e of ai.list) place(e,16+e.idx,0);
      player(0,-14);place(a,0,0);place(b,0,-6);
      Object.assign(a,{state:'combat',plan:{kind:'hold'},react:0,seeT:2,sees:true,shotT:0,burst:3});
      p.chest(a.aim);
      const ammo=a.mag;
      a.fire(.04);
      check(a.mag===ammo && a.burst===3 && p.health===100,'hold burst');
      check(a.plan.kind==='move' && Math.abs(a.plan.x)>1 && g.world.walkableLink(a.body.pos,{...a.plan,y:0},.34,1.74),'sidestep');
      a.plan={kind:'hold'};a.shiftAt=0;
      for(const x of [-1,.75]) g.world.addBox(x,0,-2,x+.25,2,1);
      a.fire(.04);
      check(a.plan.kind==='hold' && a.mag===ammo,'no lane through walls');
      const hp=b.hp;
      a.shoot();
      check(p.health===100 && b.hp===hp && Math.abs(endZ+6)<.5,'clip spread at teammate');
      place(b,3,-6);a.fire(.04);
      check(a.mag===ammo-2 && a.burst===2 && p.health<100 && endZ< -13,'resume burst');
      place(a,6,0);place(b,0,-6);place(scope,0,0);
      Object.assign(scope,{state:'combat',plan:null,planT:5,seeT:2,react:0,sees:true,pauseT:0});
      p.chest(scope.aim);
      const rounds=scope.mag;
      scope.think(.04);
      check(scope.mag===rounds && !scope.glint.visible && scope.pauseT>=.5,'blocked lens');
      place(b,4,-6);
      scope.think(.04);
      check(scope.mag===rounds && scope.glint.visible,'glint before reacquiring');

      newRange();player(0,-14);
      // Interrupt a nearly complete warning. The first clear frame must
      // restore the cue, not spend a round as soon as the smoke clears.
      g.grenades.clouds.push({x:0,cy:1.4,z:-7,r:3,age:5});
      scope.pauseT=.015;
      scope.think(.025);scope.animate(.025);
      g.grenades.clouds.pop();
      for(let i=0;i<18;i++) {scope.think(.025);scope.animate(.025);}
      check(scope.mag===rounds && scope.glint.visible,'full warning after smoke');
      for(let i=0;i<5;i++) {scope.think(.025);scope.animate(.025);}
      check(scope.mag===rounds-1 && !scope.glint.visible,'one shot after warning');
      place(scope,5,0);place(a,0,0);player(0,-14);
      Object.assign(a,{state:'combat',guard:true,alerted:true,plan:null,planT:5,
        sees:true,senseT:0,react:0,seeT:2,burst:3,shotT:0,pauseT:0,duckT:0});
      p.chest(a.aim);
      const start=a.mag, cover=g.world.addBox(-3,0,-13,3,1.3,-12.8);
      a.update(.025);
      check(a.mag===start && a.aim.y>1.12 && a.aim.y<1.3,'raise aim without firing into cover');
      for(let i=0;i<18 && a.mag===start;i++) a.update(.025);
      check(a.mag===start-1 && p.health<100,'exposed torso');
      cover.maxY=2.5;
      a.shotT=0; a.senseT=.15;
      a.update(.025);
      check(a.sees && a.mag===start-1,'solid wall between sensor ticks');
      const u=g.ui, bars=u.showBars;
      u.showBars=true; u.aimT=.1; a.hpShow=1;
      const tagged=()=>{
        u.foeBars(.01);
        return u.fbs.some(f=>f.on && f.name.textContent===a.name);
      };
      try {
        cover.maxY=.7;
        check(tagged(),'name in sight');
        cover.maxY=2.5;
        check(!tagged(),'name behind wall');
        cover.maxY=.7;
        g.grenades.clouds.push({x:0,cy:1.6,z:-7,r:3});
        check(!tagged(),'name inside smoke');
        g.grenades.clouds.pop();
        check(tagged(),'name after cover clears');
      } finally {
        u.showBars=bars;g.grenades.clouds.length=0;
      }
      g.pause();g.toMenu();g.setMode('signal');g.beginLevel(1,'new');g.state='playing';
      g.random.bot=()=>.5;
      newRange();
      const q=g.signal.squad;
      for(const e of q.actors)place(e,19,1);
      for(const home of [true,false]){
        const [gun,guard]=home ? g.signal.allies : ai.list;
        const victim=home ? ai.list[0] : g.signal.allies[0];
        place(gun,0,0);place(guard,0,-6);place(victim,0,-14);player(7,0);
        gun.target=victim;
        const start=victim.hp,front=guard.hp;
        q.shoot(gun);
        check(start===victim.hp && guard.hp===front && Math.abs(endZ+6)<.5,'squad interception '+home);
        place(guard,4,0);
        if(home) {
          player(0,-6);q.shoot(gun);
          check(p.health===100 && victim.hp===start && Math.abs(endZ+6)<.5,'player stands in lane');
          player(6,0);
        }
        q.shoot(gun);
        check(victim.hp<start && endZ< -13,'open lane '+home);
      }
      return checks;
    } finally {
      g.random.bot=random;fx.tracer=trace;g.world=world;
      g.pause();g.toMenu();g.setMode(mode);
    }
  });
}

// Use the live enemy controller and grenade clock. Leave the original
// scene and map graph intact, replacing only the floor for the paired grenade
// drill so an alert cannot depend on a random patrol starting position.
export async function checkPatrolEscape(page) {
  return page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,mode=g.mode,site=g.map.key;
    const {sound}=g,ready=sound.ready,init=sound.init;
    const assert=(value,msg)=>{if(!value) throw Error(msg);};
    const report={slopes:0,turns:0,paired:0};
    try {
      sound.init=()=>{};sound.ready=false;
      g.setMode('classic');await g.setSite('pier');
      const world=g.world,drums=g.map.drums;
      function drill(run) {
        g.beginLevel(1,'new');g.state='playing';
        try {
          const [e,...rest]=g.enemies.list;
          for(const mate of rest) mate.alive=false;
          g.player.body.pos.set(69,0,25);g.player.applyCamera();
          e.hp=500;e.shield=0;e.senseT=10;
          g.map.drums=[];
          run(e);
        } finally {
          g.world=world;g.map.drums=drums;
          g.state='paused';g.toMenu();
        }
      }
      function frag(x,y,z,fuse) {
        const h=g.grenades.spawn('frag',x,y,z,0,0,0);
        return Object.assign(h,{landed:true,rest:true,fuse});
      }
      for(const hz of [25,60,144]) for(const sign of [-1,1]) drill(e=>{
        const b=e.body,dt=1/hz,z=-56,x=sign*34;
        b.pos.set(x,world.groundAt(x,z,b.radius,5),z);
        b.vel.set(sign*2.8,0,0);
        const source=frag(sign*37,world.groundAt(sign*37,z,.085,5)+.085,z,.92);
        g.enemies.scanThreats();
        assert(e.threat===source,'missed a frag on a slope');
        e.dangers[0].wait=0;
        const start=b.pos.clone();
        let plan;
        while(source.fuse>dt+1e-6) {
          g.time+=dt;g.grenades.update(dt);e.update(dt);
          plan??=e.escape;
          assert(plan===e.escape && b.onGround && b.pos.y>=start.y-.4,'lost support or replanned on reversal');
          assert(!b.hitX && !b.hitZ && world.bodyFree(b.pos.x,b.pos.y,b.pos.z,b.radius,b.height),'slope collision');
        }
        assert(plan?.goal.y>start.y && b.pos.y>start.y+.4 && b.pos.distanceTo(plan.goal)<.6,'missed uphill refuge');
        g.time+=dt;g.grenades.update(dt);e.update(dt);
        assert(source.done && !e.dangers.length,'expired frag retained');
        report.slopes++;
      });
      for(const hz of [25,60]) drill(e=>{
        const dt=1/hz,w=g.world=new world.constructor();
        w.addBox(-20,-1,-20,20,0,20,{ground:true});
        e.body.pos.set(0,0,0);e.body.vel.set(0,0,0);e.yaw=0;
        const late=frag(0,.1,-4,1.8),early=frag(0,.1,4,1.45);
        late.landed=early.landed=false;
        g.grenades.clouds.push({x:0,cy:.9,z:-2,r:1.6});
        g.enemies.scanThreats();
        assert(!e.threat && !e.dangers.length,'saw a throw behind the patrol or through smoke');
        g.grenades.clouds.length=0;
        g.enemies.scanThreats();
        assert(e.threat===late && e.dangers.length===1,'lost visible threat');
        late.landed=early.landed=true;
        g.enemies.scanThreats();g.enemies.scanThreats();
        assert(e.dangers.length===2 && e.dangers.every(d=>d.wait>=.15),'duplicate warning or no reaction delay');
        for(const d of e.dangers) d.wait=d.source===early?dt*2:dt;
        e.update(dt);
        assert(e.threat===late && e.escape && e.escape.goal.z>0,'reacted early to second grenade');
        e.update(dt);
        const goal=e.escape.goal;
        assert(e.threat===early && Math.abs(goal.x)>4 && Math.abs(goal.z)<3,'ran toward the second blast');
        report.turns++;
        let sawLate=false,stopping=0,lastSpeed=Infinity;
        for(let frame=0;frame<hz*2.25;frame++) {
          g.time+=dt;g.grenades.update(dt);e.update(dt);
          if(early.done && !late.done && e.threat===late) sawLate=true;
          if(late.done) {
            stopping+=dt;
            const speed=e.body.vel.length();
            assert(speed<=lastSpeed,'accelerated after the last detonation');
            lastSpeed=speed;
            if(e.state!=='evade') break;
          }
        }
        assert(sawLate && !e.threat && !e.dangers.length && e.state!=='evade','did not resolve both fuses');
        assert(stopping>0 && stopping<.4 && lastSpeed<.3,'did not brake after both blasts');
        assert(e.alive && e.hp<500 && Math.abs(e.body.pos.x)>4,'ignored damage or failed to move away');
        report.paired++;
      });
    } finally {
      sound.ready=ready;sound.init=init;
      g.setMode(mode);await g.setSite(site);
    }
    return report;
  });
}

async function checkBlastPerception(page) {
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,p=g.player,{mode}=g,out=[];
    for(const mission of ['classic','rescue']) {
      g.setMode(mission);
      for(const kind of ['hidden','known','low','wall','deck','relay','mixed']) {
        g.beginLevel(1,'new');g.state='playing';
        const {world,map}=g,{drums}=map;
        try {
          map.drums=[];
          const w=g.world=new world.constructor();
          w.addBox(-40,-1,-40,40,0,40,{ground:true});
          w.addBox(-12,0,-9,12,3,-8);
          const [guard,mate]=g.enemies.list;
          for(const a of g.enemies.list) {
            a.alive=a===guard || a===mate;
            a.guard=a.sees=a.hasLast=a.alerted=false;
            a.yaw=0;a.hp=250;
          }
          guard.body.pos.set(0,0,0);mate.body.pos.set(4,0,0);
          p.body.pos.set(0,0,-14);p.applyCamera();
          const grenade=g.grenades.spawn('frag',0,1.6,-14,0,0,0);
          // The throw came from behind a wall. Move before detonation.
          Object.assign(grenade,{rest:true,landed:true,y:.11,z:-4,fuse:1.25});
          p.body.pos.set(5,0,-13);p.applyCamera();
          if(kind==='wall') w.addBox(-6,0,-1.1,6,2.5,-.8);
          if(kind==='deck' || kind==='mixed') {
            w.addBox(-6,2,-6,6,2.4,6);
            grenade.y=2.51;
          }
          if(kind==='mixed') {
            const next=g.grenades.spawn('frag',0,.11,-3,0,0,0);
            next.landed=next.rest=true;
          }
          if(kind==='relay') w.addBox(1.4,0,-6,2.1,3,2);
          if(kind==='low') w.addBox(-5,0,-1.05,5,.95,-.8);
          if(kind==='known') {
            guard.alerted=guard.hasLast=true;
            guard.last.set(-8,0,-10);guard.lostT=1;
          }
          g.enemies.scanThreats();
          if(guard.threat) {guard.startEvade();guard.think(1/30);}
          const noticed=!!guard.threat,shared=!!mate.threat;
          const expected=guard.threat===g.grenades.list.at(-1);
          const before=guard.hasLast,duck=guard.kneel;
          g.grenades.explode(grenade);
          out.push({mission,kind,noticed,shared,expected,before,duck,
            x:guard.last.x,z:guard.last.z,hasLast:guard.hasLast});
        } finally {
          g.world=world;map.drums=drums;g.state='paused';g.toMenu();
        }
      }
    }
    g.setMode(mode);
    return out;
  });
  for(const r of result) {
    const notice=!['wall','deck'].includes(r.kind);
    assert.equal(r.noticed,notice,JSON.stringify(r));
    if(notice) assert.ok(r.expected,JSON.stringify(r));
    assert.equal(r.before,r.kind==='known',JSON.stringify(r));
    assert.ok(r.hasLast,JSON.stringify(r));
    if(r.kind==='known') assert.deepEqual([r.x,r.z],[-8,-10]);
    else assert.ok(Math.hypot(r.x,r.z+4)<1,JSON.stringify(r));
    if(r.kind==='low') assert.ok(r.duck,JSON.stringify(r));
    if(r.kind==='relay') assert.ok(!r.shared,JSON.stringify(r));
  }
  return result;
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
