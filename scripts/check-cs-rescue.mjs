import assert from 'node:assert/strict';

// Uses the built-in input bindings, level transitions, Blender footprints and
// physics mover. Advance escorts separately from the random combat simulation
// so each route is reproducible across browsers and frame rates.
export async function checkRescue(page) {
  const defaults = await page.evaluate(() => {
    const g = window.MIDNIGHT_PORT;
    return [g.mode, g.map.key, g.actorName, g.fitting.active];
  });
  assert.deepEqual(defaults, ['rescue', 'pier', 'Osprey', 'Osprey']);
  const stage = await page.locator('#actor-stage').boundingBox();
  const x = stage.x + stage.width/2, y = stage.y + stage.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+120,y);
  await page.mouse.up();
  assert.ok(await page.evaluate(() => MIDNIGHT_PORT.fitting.spin > 1));
  const zoom = page.locator('#portrait-zoom');
  await zoom.click();
  assert.equal(await zoom.getAttribute('aria-pressed'), 'true');
  await zoom.click();
  assert.equal(await zoom.getAttribute('aria-pressed'), 'false');
  const report = await page.evaluate(async () => {
    const { route } = await import('./assets/cs/rescue.js');
    const { usedRamp } = await import('./assets/cs/customs.js');
    const g = window.MIDNIGHT_PORT, op = g.rescue;
    const player = g.player.body;
    const check = (condition, reason) => {
      if (!condition) throw new Error(g.map.key + ': ' + reason);
    };
    const key = (code, down) => document.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
    const click = (by, value) => document.querySelector('[data-' + by + '="' + value + '"]').click();
    const free = (p, world) => world.bodyFree(p.x,p.y,p.z,.36,1.8);
    const sites = [], suits = [], results = [];
    // These roof, ramp and alley turns have no straight connection to
    // a junction. Replanning on the way must not send a walker back.
    const corners={
      pier:[
        [-17.78,4.759,7.8,-12.5,13.5,7.8],[24.942,-67.529,0,35,-64,0],
        [-17.528,3.806,7.8,-12.5,13.5,7.8],[-36.258,-60.054,1.831,-45,-64,0],
        [84.76,19.017,0,71,23,0],[-17.399,4.942,7.8,-12.5,13.5,7.8],
        [-18.034,-4.614,7.8,-28,-8,7.8],[-12.634,-11.163,7.8,-28,-8,7.8],
        [24.966,-59.567,0,35,-64,0],
      ],
      souk:[[-42.298,-41.948,0,-54,-44,0],[-42.15,-40.602,0,-45,-30,0]],
    };
    let walks=0;
    function walkTurn(map,[x,z,y,tx,tz,ty],radius,hz,back) {
      const dt=1/hz, w=map.world;
      const a=player.pos.clone().set(x,w.groundAt(x,z,radius,y+.55),z);
      const b=player.pos.clone().set(tx,ty,tz);
      const pos=(back?b:a).clone(),goal=back?a:b,vel=pos.clone().set(0,0,0);
      const body={pos,vel,radius,height:1.8,onGround:true,step:.55,airStep:.2,snap:.42};
      let path;
      const details=[x,z,radius,hz,back].join('/');
      for(let frame=0;frame<hz*10 && pos.distanceTo(goal)>=.25;frame++) {
        if(frame%Math.round(hz*.25)===0) path=route(map,pos,goal,radius);
        check(path.length,'no route at '+details);
        while(path.length>1 && pos.distanceTo(path[0])<.23) path.shift();
        const dx=path[0].x-pos.x,dz=path[0].z-pos.z;
        const pace=Math.min(1/dt,(radius===.36?8.5:6)/Math.max(.001,Math.hypot(dx,dz)));
        vel.set(dx*pace,0,dz*pace);
        w.moveBody(body,dt);
        check(body.onGround,'lost support at '+details);
      }
      check(pos.distanceTo(goal)<.25,'did not round corner at '+details);
      walks++;
    }
    await Promise.all(g.maps.map((_,index) => g.loadMap(index)));
    for (const img of document.querySelectorAll('.locations img, .sides img')) {
      await img.decode();
      check(img.naturalHeight >= 150, 'missing lobby art ' + img.src);
    }
    const flashes=new Set(), gear=new Map();
    const {Line3,Vector3}=await import('three');
    const elbow=new Vector3(.259,-.25,-.048);
    const upperArm=new Line3(new Vector3(.192,0,.059),elbow);
    const forearm=new Line3(elbow,new Vector3(.072,-.112,-.249));
    const vertex=new Vector3(),nearest=new Vector3();
    const meshes=()=>{
      const ids=[];
      g.weapons.root.traverse(o=>{
        if(o.isMesh) ids.push(o.geometry.uuid);
        if(o.isSprite) flashes.add(o.material.map);
      });
      return ids.join();
    };
    for (const name of ['Rime','Ember','Dune','Osprey']) {
      click('suit', name);
      const pressed = document.querySelectorAll('.sides [aria-pressed="true"]');
      check(pressed.length === 1 && pressed[0].dataset.suit === name, 'suit state');
      check(g.actorName === name && g.weapons.builtFor === name && g.fitting.active === name, 'wardrobe mismatch');
      gear.set(name,meshes());
      const {pistol,ar,sniper}=g.weapons.models;
      const gloves=m=>m.lh.children[0].children[0].geometry;
      check(gloves(ar)===gloves(pistol) && gloves(ar)===gloves(sniper),'duplicated gloves');
      check(ar.lh!==pistol.lh && ar.lh.children[0].scale.x<0,'mirrored support hand');
      check(g.weapons.root.children.length===6 && ar.id===(g.faction==='ct'?'m4':'ak'),'wrong equipment after a switch');
      // A new Blender export must preserve the face split at the elbow.
      const source=part=>g.assets.cast.getObjectByName(name+'_'+part).geometry;
      const sleeve=source('Ready'),split=source('SupportArm').index.count;
      check(sleeve.index.count===split+source('SupportHand').index.count,'arm topology');
      for(let j=0;j<sleeve.index.count;j++) {
        vertex.fromBufferAttribute(sleeve.attributes.position,sleeve.index.getX(j));
        const bone=j<split ? upperArm : forearm;
        check(bone.closestPointToPoint(vertex,true,nearest).distanceTo(vertex)<.11,'arm face order');
      }
      const display = g.fitting.looks[name], joint = part => display.root.getObjectByName(name+'_'+part);
      check(!joint('Ready') && !joint('SupportArm') && !joint('SupportHand') &&
        joint('ForearmL').parent===joint('ArmL') && joint('ArmL').parent===joint('Body'),'preview arm binding');
      check(joint('Face').parent===joint('Head') && joint('Face').material.name==='Complexion','face binding');
      check(joint('Body').material.bumpMap && joint('Face').geometry.attributes.position.count>500,'missing fabric or facial detail');
      if(g.faction==='ct') check(joint('Optics').parent===joint('Head') && joint('Optics').material.name==='Visor','lens binding');
      display.pose(2,.82,.54); display.root.updateMatrixWorld(true);
      check(joint('Face').matrixWorld.equals(joint('Head').matrixWorld),'face slid during motion');
      if(g.faction==='t') {
        display.pose(0,0,3.35);
        check(joint('Lids').visible && joint('Lids').parent===joint('Head'),'blink binding');
      }
      display.pose(0,0,0);
      const expected = g.faction === 'ct' ? ['Ember','Dune'] : ['Osprey','Rime'];
      for (const [i,actor] of g.enemies.list.entries()) {
        const prefix=expected[i%2]+'_';
        for(const part of ['Head','Face','Ready','SupportArm','SupportHand',...(g.faction==='t'?['Optics']:[])]) {
          const model=prefix+part;
          check(actor.group.getObjectByName(model)?.geometry && actor.group.getObjectByName(model).geometry===g.assets.cast.getObjectByName(model)?.geometry,model);
        }
      }
      suits.push(name);
    }
    for(const name of suits) {
      click('suit',name);
      check(meshes()===gear.get(name),'new geometry on repeat suit selection');
    }
    check(flashes.size===1 && [...flashes][0]?.isTexture,'repeated muzzle texture');
    click('mode','classic');
    for (const map of g.maps) {
      click('site',map.key);
      check(g.map === map && g.world === map.world && g.enemies.nav === map.nav, 'wrong active map');
      check(g.maps.filter(m => m.scene.parent === g.scene).length === 1, 'inactive maps in scene');
      const nodes = map.nav.nodes, seen = new Set([0]), stack = [0];
      while (stack.length) {
        for (const {to} of nodes[stack.pop()].links) {
          if (!seen.has(to)) { seen.add(to); stack.push(to); }
        }
      }
      check(seen.size === nodes.length && seen.size>=150, 'disconnected walk graph');
      for(const turn of corners[map.key]||[]) for(const r of [.36,.34,.29])
        for(const hz of [20,30,60,120]) for(const back of [true,false]) walkTurn(map,turn,r,hz,back);
      const [width,depth]=map.plan.bounds;
      check(width*depth >= {pier:20000,souk:12000,summit:17000}[map.key],'district footprint');
      const mobile=map.model.getObjectByName(map.key+'_'+({pier:'Launch',souk:'Aerostat',summit:'SkylineExpress'})[map.key]);
      map.animateScenery(0);
      const before=mobile.position.clone();
      map.animateScenery(9);
      check(before.distanceTo(mobile.position)>1,'static skyline');
      map.animateScenery(0);
      check(nodes.every(n => free(n,map.world)) && free(map.spawn,map.world), 'blocked node');
      for (const n of [1,5,8]) {
        g.beginLevel(n,'new');
        check(!op.group.visible && g.enemies.list.length === ({1:8,5:15,8:17})[n], 'classic roster');
        check(g.enemies.list.every(e=>free(e.body.pos,map.world)), 'blocked actor');
        check(g.manifest.target && free(g.manifest.target,map.world), 'missing manifest');
      }
      g.state='paused'; g.toMenu();
      sites.push({ key:map.key, nodes:seen.size });
    }
    click('mode','rescue');
    click('site','pier');
    const previous = g.input.fallback;
    g.input.fallback = true;
    let dt = 1/60;
    const arrivals=[];
    let splitTrip=-1;
    const tick = (x=0,z=0) => {
      const start=op.beginStep();
      g.elapsed += dt; g.time += dt;
      player.vel.x=x; player.vel.z=z;
      g.world.moveBody(player,dt);
      g.manifest.update(); op.update(dt,start);
      if(splitTrip===arrivals.length && op.phase==='wait') {
        const who=op.people[splitTrip],frame=op.snapshot(),ui=g.ui;
        const name=op.escortName(who);
        ui.updateRescue();
        ui.renderHelp(0,g.enemies.list.length);
        const list=ui.$('help-mission').querySelector('.itinerary');
        check(frame.n===0 && frame.total===1 && frame.evacuated===splitTrip,'wrong batch on tape');
        check(ui.$('obj-task').textContent.includes('0/1') && ui.$('action-label').textContent.includes('0/1') &&
          ui.$('help-mission').querySelector('.mi.big').textContent.includes('0/1'),'different gate counts');
        check(ui.$('guide-name').textContent===name && list.querySelector('.following')?.textContent.includes(name),
          'route sheet missing guest');
        check(!splitTrip || list.textContent.includes(g.translate('rescue.secure')),'missing safe guest');
        check(who.gate===op.exit && who.path.at(-1).distanceTo(op.exit.position)<1e-7 &&
          ui.$('obj-count').textContent===op.distanceLabel(op.escortDistance(who)),'stale exit');
        arrivals.push(ui.$('obj-count').textContent);
      }
      for (const who of op.people) {
        if (who.active) check(g.world.bodyFree(who.pos.x,who.pos.y,who.pos.z,who.body.radius,who.body.height), 'escort crossed wall');
      }
    };
    const stay = seconds => {
      for (let t=0; t<seconds && g.state==='playing'; t+=dt) tick();
    };
    const walk = (position) => {
      const start = player.pos.clone(), path = route(g.map,player.pos,position);
      check(path.length, 'no walkable path to ' + [position.x,position.y,position.z]);
      for (const p of path) {
        // An unobstructed street can now span more than 80 metres.
        const limit = Math.max(12, Math.hypot(p.x-player.pos.x,p.z-player.pos.z)/6+1);
        let frames=0;
        while (g.state==='playing' && Math.hypot(p.x-player.pos.x,p.z-player.pos.z)>.08) {
          const x=p.x-player.pos.x, z=p.z-player.pos.z, k=Math.min(1/dt,6.45/Math.hypot(x,z));
          tick(x*k,z*k);
          check(++frames<limit/dt,g.story+' stalled at '+player.pos.toArray()+' from '+start.toArray()+' to '+[p.x,p.y,p.z]);
        }
      }
      stay(.38);
    };
    const interact = goal => {
      walk(goal);
      check(op.close, 'prompt absent');
      key('KeyE',true); stay(.25); key('KeyE',false); tick();
      check(!op.hold && op.focus.position === goal, 'short press triggered');
      key('KeyE',true); stay(.75); key('KeyE',false);
      check(op.focus.position !== goal, 'hold did not register');
    };
    const checkStage = () => {
      const stage=g.stage, linked=op.linked, alive=g.enemies.aliveCount;
      check(stage && stage.elapsed>0 && stage.taken.length===linked,'missing checkpoint');
      const p=player.pos.clone();
      g.finish();
      check(g.state==='dead' && !document.querySelector('#btn-end-restart').hidden,'missing restart option');
      g.player.cash+=111; g.elapsed+=9;
      document.querySelector('#btn-next').click();
      check(g.state==='playing' && op.linked===linked && !op.locked, 'retry lost mission state');
      check(Math.abs(g.elapsed-stage.elapsed)<.001 && g.manifest.found===stage.manifest, 'retry timing or manifest');
      g.ui.update(0);
      const time=g.ui.$('obj-time').textContent;
      check(time.length>=4 && g.ui.stageInfo('info').includes(time),'checkpoint time differs from HUD');
      check(player.pos.distanceTo(p)<.05 && g.player.cash===stage.cash && g.enemies.aliveCount===alive,'retry duplicated rewards');
      check(op.targets.every(t=>!stage.taken.includes(t.index) || !t.pin.visible),'restored pickup still active');
      check(op.trail.mesh.count && op.path.length, 'missing guidance on retry');
    };
    const selectManifest = () => {
      const cache=g.manifest;
      key('Tab',true); g.ui.update(dt);
      check(!document.querySelector('#route-sheet').hidden && document.querySelector('#route-sheet').height>300,'map sheet');
      check(document.querySelectorAll('#help-mission li').length===op.count+1+Number(!!g.mission.relay),'itinerary');
      check(!document.querySelector('#guide-switch').hidden,'missing manifest switch');
      key('KeyQ',true); key('KeyQ',false); g.ui.update(dt);
      check(op.atCache && op.path.length && op.path.at(-1)===cache.group.position,'optional route');
      key('Tab',false); g.ui.update(dt);
    };
    const visitRelay = () => {
      const pin=op.relay.position;
      walk({x:pin.x,y:0,z:pin.z});
      key('KeyE',true); stay(.8); key('KeyE',false);
      check(op.locked && !op.close && !op.hold,'relay triggered below bridge');
      g.pause(); g.retryLevel();
      interact(op.focus.position);
      check(!op.locked && op.screen.visible && !op.relay.visible, 'bridge relay');
      checkStage();
    };
    for (const faction of ['ct','t']) {
      const delivery=faction==='t';
      click('suit',delivery?'Ember':'Osprey');
      click('site','pier');
      const modeLabel=document.querySelector('#campaign-mode').textContent;
      check(modeLabel===g.translate(delivery?'mode.delivery':'mode.rescue'), 'campaign label');
      g.start();
      for(const [index,site] of sites.entries()) {
        dt = 1 / [30,60,120][index];
        const plan=g.mission;
        check(g.state==='playing' && g.level===index+1 && g.map.key===site.key,'wrong next mission');
        check(g.map.overpasses.length===[1,1,2][index],'bridge count');
        for(const deck of g.map.overpasses) {
          const x=(deck.minX+deck.maxX)/2, z=(deck.minZ+deck.maxZ)/2;
          check(g.world.bodyFree(x,0,z,.3,1.74) && g.world.bodyFree(x,deck.maxY,z,.3,1.74),
            'map marked a solid block as a two-level crossing');
        }
        check(g.enemies.list.length===[4,5,7][index], 'campaign roster');
        if(site.key==='pier') {
          const watch=g.enemies.list.map(e=>e.body.pos);
          check(watch.every(p=>free(p,g.world) && p.distanceTo(player.pos)>35),'blocked or nearby watch');
          check(watch[0].x===(delivery?81:-43) && watch[3].y===(delivery?5.2:7.8),'wrong pier watch');
        }
        if(site.key!=='pier' || !delivery) {
          key('Tab',true);g.ui.update(dt);
          key('Digit8',true);key('Digit8',false);
          check(!op.ramp && !op.rampChoices,'premature approach choice');
          key('Tab',false);g.ui.update(dt);
        }
        check(player.pos.distanceTo(plan.spawn)<.01 && free(player.pos,g.world),'spawn');
        check(op.group.visible && op.path.length && op.trail.mesh.count, 'no guidance');
        check(op.delivery===delivery && op.par===plan.seconds,'wrong story or par');
        check(op.targets.filter(t=>t.active).length===plan.targets.length,'target count');
        check((delivery?op.people:op.cases).every(t=>!t.active && !t.pin.visible),'inactive story visible');
        if(delivery) check(op.targets.filter(t=>t.active).every(t=>t.root.name==='cast_Archive' && t.root.visible),'archive model');
        check(g.manifest.target && free(g.manifest.target,g.world),'blocked manifest');
        g.step(dt); g.ui.update(dt);
        check(!document.querySelector('#obj-guide').hidden && g.arrival>0,'arrival');
        selectManifest();
        const metres=op.metres,ground=player.pos.y;
        player.onGround=false; player.pos.y=ground+1.35;
        key('Tab',true); key('KeyQ',true); key('KeyQ',false); key('Tab',false);
        check(!op.atCache && op.path.length && op.trail.mesh.count,'lost mission route in midair');
        selectManifest();
        check(Math.abs(op.metres-metres)<.001 && op.trail.mesh.count && player.pos.y===ground+1.35,
          'jump changed manifest distance or body height');
        player.pos.y=ground; player.onGround=true;
        key('Tab',true); key('KeyQ',true); key('KeyQ',false); key('Tab',false);
        check(!op.atCache,'return to mission');
        if(!index) {
          const startCash=g.player.cash;
          if(delivery) {
            const pin=op.focus.position;
            walk({x:pin.x,y:0,z:pin.z});
            key('KeyE',true); stay(.8); key('KeyE',false);
            check(!op.linked && !op.close,'collected through upper floor');
          }
          interact(op.focus.position);
          check(op.linked===1 && !g.stage, 'first objective');
          g.finish(); check(g.state==='dead' && !op.result,'false victory');
          g.retryLevel();
          check(g.elapsed===0 && !op.linked && !op.atExit && g.player.cash===startCash && op.targets[0].pin.visible,'retry state');
          for(const e of g.enemies.list) e.alive=false;
          g.onEnemyKilled(g.enemies.list[0],{by:'test'});
          check(!g.endWin && g.endT===0,'classic victory leaked');
        }
        if(op.locked) visitRelay();
        if(site.key==='souk') {
          // Take the opposite order on the two campaigns. Record a collected
          // manifest and a cleared opponent at the intermediate checkpoint.
          if(delivery) {
            selectManifest(); walk(g.manifest.target);
            check(g.manifest.found && !op.cacheRoute,'manifest route did not clear');
            g.enemies.list[0].alive=false;
          }
          interact(op.targets[delivery?0:1].pin.position);
          checkStage();
        }
        for(let i=0;i<op.count && op.linked<op.count;i++) interact(op.focus.position);
        check(op.phase===(delivery?'deliver':'escort') && op.exit.visible, 'missing destination');
        if(delivery) check(op.cases.every(c=>!c.root.visible && !c.pin.visible), 'case remained after pickup');
        if(!g.manifest.found) walk(g.manifest.target);
        check(g.manifest.found,'manifest not collected');
        const cash=g.player.cash;
        walk(op.exit.position);
        stay(25);
        check(g.state==='won' && op.inside===op.count && op.extraction>=1,'failed to regroup');
        check(op.result?.stars===3 && op.best?.seconds===op.result.seconds,'score mismatch');
        check(g.lastBonus===g.roster(g.level).bonus+250 && g.player.cash===cash+g.lastBonus,'campaign payout');
        check(document.querySelector('#end-stars').textContent==='★★★','results');
        const summary=document.querySelector('#end-next').textContent;
        if(index===2) check(summary.includes('9/9') && summary.includes('5'),'campaign totals');
        results.push({site:site.key,faction,completed:op.inside,seconds:op.result.seconds,stars:op.result.stars});
        g.nextLevel();
      }
      check(g.map.key==='pier' && g.level===1 && !g.medals.length && !g.stage,'replay');
      g.pause(); g.toMenu();
    }

    // Start at the station, then abandon a checkpoint and restart the whole map.
    click('site','summit'); g.start();
    check(op.locked && g.map.key==='summit' && g.enemies.list.length===7,'starting site preference');
    interact(op.focus.position);
    g.pause(); document.querySelector('#btn-restart').click();
    check(g.state==='playing' && !g.stage && op.locked && !g.elapsed,'full restart');
    g.pause(); g.toMenu();
    click('suit','Osprey'); click('site','souk'); g.start();
    check(g.enemies.list.length===5 && op.exits.length===2, 'market options');
    const choose = (digit,target) => {
      const current=g.weapons.current, seconds=g.elapsed;
      key('Tab',true); g.ui.update(dt);
      key('Digit'+digit,true); key('Digit'+digit,false); g.ui.update(dt);
      check(op.preferred===target && (!target || op.focus===target),'numbered destination');
      check(document.querySelector('#guide-options [aria-pressed="true"]')?.dataset.destination===String(digit),'route selection state');
      if(target) {
        key('KeyQ',true); key('KeyQ',false); g.ui.update(dt);
        check(op.atCache,'manifest detour');
        key('KeyQ',true); key('KeyQ',false); g.ui.update(dt);
        check(op.focus===target && op.path.at(-1)===target.position,'return to pinned route');
      }
      key('Tab',false); g.ui.update(dt);
      check(g.weapons.current===current && !g.weapons.pending && seconds===g.elapsed,'map shortcut leaked');
    };
    choose(2,op.people[1].pin);
    // A manually chosen destination does not prevent a nearby interaction.
    walk(op.people[0].pin.position);
    check(op.focus===op.people[1].pin && op.close && op.interaction===op.people[0].pin,'pin blocked other objective');
    choose(0,null);
    choose(1,op.people[0].pin);
    const best=op.best;
    for(let i=0;i<2;i++) {
      interact(op.people[i].pin.position);
      check(op.exits.every(e=>e.visible),'both courtyards must be available');
      choose(i+3,op.exits[i]);
      check(op.phase==='escort','split evacuation directions');
      if(i) g.elapsed=op.par+5;
      splitTrip=i;
      walk(op.exits[i].position); stay(18);
      splitTrip=-1;
      if(!i) {
        check(op.evacuated===1 && g.state==='playing' && !op.people[0].actor.root.visible,'separate evacuation');
        checkStage();
        check(op.evacuated===1 && !op.people[0].follow,'evacuation lost on retry');
      }
    }
    check(g.state==='won' && op.result.stars===1 && !op.result.timely && !op.result.record,'late extraction should still win');
    check(op.best.seconds===best.seconds && op.best.stars===3,'inferior run replaced record');
    g.toMenu();
    check(!op.group.visible && !g.stage && g.state==='menu','return to lobby');

    // The two guests meet a returning player in a 1.9 m alley and
    // alongside a pillar. A route refresh must not close the gap.
    click('suit','Osprey');
    click('site','souk');
    let passes=0;
    for(const hz of [25,60]) for(const [x,z,dx,dz] of [[-36,-40.5,0,-1],[-48.5,-6,1,0]]) {
      g.start();dt=1/hz;
      player.pos.set(x-dx*3.25,0,z-dz*3.25);
      for(const [i,who] of op.people.entries()) {
        who.reset([x+dx*i*1.38,z+dz*i*1.38]);
        who.pin.visible=false;who.follow=true;op.taken.add(i);
      }
      op.guide();
      const [first,last]=op.people;
      for(let frame=0;frame<3*hz;frame++) {
        const run=frame<.8*hz ? 9 : 0;
        tick(dx*run,dz*run);
        for(const who of op.people) {
          check(who.body.onGround && who.actor.root.visible,'missing escort on return');
          check(who.pos.distanceTo(player.pos)>=.65,'guest cut across player');
        }
        check(first.pos.distanceTo(last.pos)>=.58,'guests intersected on return');
      }
      check((player.pos.x-x)*dx+(player.pos.z-z)*dz>3.8,'player blocked by guests');
      check(op.people.every(w=>w.pos.distanceTo(player.pos)<3),'escort failed to catch up');
      g.pause();g.toMenu();
      passes++;
    }

    // Use only the arrow currently shown in the HUD. Planning one fixed path
    // up front wouldn't catch a route that keeps turning back after a junction.
    dt=1/30;
    const audio=g.sound.ready, guided=[];
    let longestWait=0, maxGap=0, playerGap=Infinity, pairGap=Infinity;
    g.sound.ready=false;
    function pickRamp(id) {
      const {elapsed}=g,current=g.weapons.current;
      key('Tab',true);g.ui.update(dt);
      const pressed=()=>Number(document.querySelector('#guide-options [aria-pressed=true]')?.dataset.destination);
      const tap=code=>{key(code,true);key(code,false);g.ui.update(dt);};
      check(!op.ramp && pressed()===0,'old ramp on new leg');
      for(const n of [8,9]) {
        check(op.sheetPins.some(p=>p.id===n),'missing slope on sheet');
        const line=op.rampChoices.find(c=>c.gate.id===n);
        check(line.range===document.querySelector('[data-destination="'+n+'"] small')?.textContent,'distance label');
      }
      tap('Digit8');tap('Digit8');check(pressed()===0,'second press should unpin');
      tap('Digit9');tap('Digit0');check(pressed()===0,'auto shortcut');
      tap('Digit'+id);
      const length=op.metres;
      check(pressed()===id && usedRamp(player.pos,op.path)?.id===id,'wrong approach');
      if(!g.manifest.found) {
        tap('KeyQ');tap('Digit'+(id===8?9:8));
        check(op.atCache && op.ramp===id && !op.rampChoices,'detour changed the approach');
        tap('KeyQ');
        check(!op.atCache && pressed()===id && op.metres===length,'detour lost the approach');
      }
      key('Tab',false);g.ui.update(dt);
      check(g.weapons.current===current && !g.weapons.pending && elapsed===g.elapsed,'approach key leaked');
    }
    const trips=['Osprey','Dune'].flatMap(suit=>sites.map(({key})=>[suit,key,[]]));
    trips.push(['Osprey','pier',[9]],['Dune','pier',[9,8]],['Dune','pier',[8,9]],['Dune','pier',[8,8]]);
    for(const [suit,site,gates] of trips) {
      click('suit',suit); click('site',site); g.start();
      let wait=0,leg=-1;
      const crossed=[];
      for(const e of g.enemies.list) { e.alive=false; e.deadT=11; e.group.visible=false; }
      for(let frame=0;g.state==='playing' && frame<3000;frame++) {
        const next=op.delivery?op.linked:op.linked-1;
        if(gates.length && next>=0 && next!==leg) {
          leg=next;
          pickRamp(gates[leg]);
        }
        const {x,y,z}=player.pos;
        if(gates.length && leg>=0 && Math.abs(z+56)<4 && Math.abs(Math.abs(x)-34)<.5 && y>2)
          crossed[leg]=x<0?8:9;
        g.input.keys.clear();
        if(op.close) g.input.keys.add('KeyE');
        else if(!op.atExit) {
          const via=op.path[0];
          check(via,'lost trail');
          g.player.yaw=-Math.atan2(via.x-player.pos.x,player.pos.z-via.z);
          g.input.keys.add('KeyW'); g.input.keys.add('ShiftLeft');
        }
        g.step(dt);
        if(op.phase==='wait') wait+=dt;
        for(const person of op.people) if(person.follow) {
          const d=player.pos.distanceTo(person.pos);
          maxGap=Math.max(maxGap,d);
          playerGap=Math.min(playerGap,d);
        }
        const [a,b]=op.people;
        if(a.follow && b.follow) pairGap=Math.min(pairGap,a.pos.distanceTo(b.pos));
      }
      longestWait=Math.max(longestWait,wait);
      check(g.state==='won','HUD led to a dead end on the '+g.story+' route');
      check(crossed.join()===gates.join(),'did not use requested ramps '+gates+' / '+crossed);
      guided.push([suit,site,op.result.seconds,crossed]);
      g.toMenu();
    }
    g.sound.ready=audio;
    click('suit','Osprey');
    click('site','pier'); click('mode','classic');
    g.input.fallback = previous;
    check(maxGap<11 && longestWait<1.6,'escort fell behind '+maxGap+' / '+longestWait);
    check(playerGap>=.65 && pairGap>=.58 && Number.isFinite(pairGap),'escort spacing '+playerGap+' / '+pairGap);
    check(walks===264,'missed turn tests');
    check(arrivals.length===2,'missed split arrival');
    return {sites,suits,results,split:true,arrivals,guided,maxGap,longestWait,playerGap,pairGap,passes,walks};
  });
  assert.deepEqual(report.results.map(v=>v.completed),[1,2,2,1,2,2]);
  return report;
}
