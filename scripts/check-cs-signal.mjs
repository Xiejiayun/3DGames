import assert from 'node:assert/strict';

export async function checkSignalLane(page) {
  const rows=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,m=g.signal,s=m.squad,p=g.player;
    const {occupiesBeacon}=await import('./assets/cs/signal-rules.js');
    const {mode,faction}=g,site=g.map.key,{init,ready}=g.sound;
    const data=[],dt=1/60;
    g.sound.init=()=>{};g.sound.ready=false;
    try {
      g.setMode('signal');
      for(const map of g.maps) {
        await g.setSite(map.key);
        for(const side of ['ct','t']) {
          g.setFaction(side);
          g.beginLevel(1,'new');g.state='playing';
          if(g.map!==map || g.faction!==side) throw Error('Wrong formation');
          const w=g.world;
          for(const foe of s.away) foe.alive=false;
          for(let leg=0;leg<3;leg++) for(const e of m.allies) {
            m.round.leg=leg;s.changePoint();
            for(const actor of m.allies) {
              s.respawn(actor);
              actor.body.pos.copy(actor.goal);
              actor.shield=0;
            }
            const other=m.allies.find(actor=>actor!==e);
            const start=e.goal.clone(),from=p.body.pos,eye=g.camera.position;
            const target=start.clone();target.y+=1.24;
            const aim=target.clone();
            const blocked=()=>g.enemies.raycast(eye.x,eye.y,eye.z,aim.x,aim.y,aim.z,6,[e]);
            for(let k=0;k<16;k++) {
              const angle=k*Math.PI/8+.018;
              from.set(start.x+3.1*Math.cos(angle),0,start.z+3.1*Math.sin(angle));
              from.y=w.groundAt(from.x,from.z,p.body.radius,start.y+.41);
              if(Math.abs(from.y-start.y)>.75 || other.body.pos.distanceTo(from)<1.5 ||
                  !w.bodyFree(from.x,from.y,from.z,p.body.radius,p.body.height)) continue;
              eye.copy(from);eye.y+=1.64;
              if(!w.lineClear(eye.x,eye.y,eye.z,target.x,target.y,target.z)) continue;
              p.eye.copy(eye);p.body.onGround=true;p.speed=0;
              g.camera.lookAt(target);g.camera.getWorldDirection(aim);
              e.faceYaw=e.yaw=Math.atan2(-aim.x,-aim.z);
              e.animate(0);
              if(!blocked()) continue;
              g.weapons.ads=1;
              let clear=0;
              for(let j=1;j<=60;j++) {
                g.time+=dt;s.tick(e,dt);
                if(!occupiesBeacon(e,m.point)) throw Error('Defender left beacon');
                if(!clear && !blocked()) clear=j;
              }
              if(!clear || blocked() || clear<9 || clear>30) throw Error('Blocked sights at '+map.key);
              data.push([map.key,side,leg,e.slot,clear]);
              break;
            }
          }
          g.state='paused';g.toMenu();
        }
      }
      return data;
    } finally {
      if(g.state==='playing') {g.state='paused';g.toMenu();}
      g.setMode(mode);g.setFaction(faction);await g.setSite(site);
      g.sound.init=init;g.sound.ready=ready;
    }
  });
  assert.equal(rows.length,36);
  return rows;
}

export async function checkSignalHazards(page) {
  const rows=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,m=g.signal,p=g.player,w=g.weapons,dt=1/30;
    const {atBeacon}=await import('./assets/cs/signal-rules.js');
    const {mode,faction,difficulty}=g,site=g.map.key,{init,ready}=g.sound;
    const data=[];
    g.sound.init=()=>{};g.sound.ready=false;
    try {
      g.setMode('signal');g.setDifficulty('normal');
      for(const map of g.maps) {
        await g.setSite(map.key);
        for(const side of ['ct','t']) {
          g.setFaction(side);
          for(let leg=0;leg<3;leg++) for(const smoke of [false,true]) {
            g.beginLevel(1,'new');g.state='playing';
            m.round.leg=leg;
            const q=m.squad,c=m.point;
            q.changePoint();
            // Keep the real actor movement, ballistic simulation and
            // damage. Suspend gunfights so no defender dies from a rifle.
            for(const e of q.actors) {
              e.shield=0;e.senseT=100;e.sees=false;
              if(e.team==='away') e.body.pos.copy(e.goal);
            }
            const close=map.key==='souk' && leg===0,range=close ? 5 : 11;
            const diagonal=map.key==='pier' && leg===1;
            p.yaw=Math.PI*(diagonal ? (side==='ct' ? -.75 : 1) : (side==='ct' ? -.5 : .5));
            p.pitch=close ? -1.245 : -.585;
            p.body.pos.set(c.x+Math.sin(p.yaw)*range,c.y,c.z+Math.cos(p.yaw)*range);
            p.applyCamera();
            if(smoke) g.grenades.clouds.push({age:3,life:18,r:5.8,cy:c.y+2.3,x:c.x,y:c.y,z:c.z});
            w.throwNade('frag');
            let react=0,move=0,spacing=Infinity,landed=0,miss=Infinity;
            for(let i=0;i<96;i++) {
              g.time+=dt;w.update(dt);g.grenades.update(dt);q.update(dt);
              const gr=g.grenades.list[0];
              if(!gr) continue;
              miss=c.distanceTo(gr);
              if(gr.landed && !landed) landed=g.time;
              for(const e of q.away) {
                const b=e.body,pos=b.pos;
                if(!react && e.dodge) react=g.time;
                if(!move && pos.distanceTo(e.goal)>.1) move=g.time;
                if(!b.onGround || !g.world.bodyFree(pos.x,pos.y+.05,pos.z,b.radius-.02,b.height-.08))
                  throw Error('Unsafe escape on '+map.key+' / '+leg);
                for(const f of q.away) if(e!==f) spacing=Math.min(spacing,pos.distanceTo(f.body.pos));
              }
            }
            const survivors=q.away.filter(e=>e.alive && !e.dodge);
            for(let i=0;i<85;i++) {g.time+=dt;q.update(dt);}
            const returned=survivors.filter(e=>atBeacon(e.body.pos,c)).length;
            data.push({site:map.key,side,leg,smoke,landed,react,move,miss,spacing,returned});
            // Exit during a second live throw, before the next scan can clear it.
            const frag=g.grenades.spawn('frag',c.x,c.y+.15,c.z,0,0,0);
            frag.landed=true;
            g.time+=.12;q.hazards.update(g,q.away,c);
            if(!q.hazards.sources.some(h=>h.source===frag)) throw Error('Missing live hazard');
            g.state='paused';g.toMenu();
            if(q.hazards?.sources.length) throw Error('Squad retained a live grenade in lobby');
          }
        }
      }
    } finally {
      if(g.state!=='menu') {g.state='paused';g.toMenu();}
      g.setMode(mode);g.setDifficulty(difficulty);g.setFaction(faction);await g.setSite(site);
      g.sound.init=init;g.sound.ready=ready;
    }
    return data;
  });
  assert.equal(rows.length,36);
  for(const r of rows) {
    assert.ok(r.miss<.5 && r.landed>0 && r.react>0 && r.move-r.react>.28,JSON.stringify(r));
    assert.ok(!r.smoke || r.react>=r.landed,JSON.stringify(r));
    assert.ok(r.returned===3 && r.spacing>=.68,JSON.stringify(r));
  }
  return rows;
}

export async function checkSignalCover(page) {
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,m=g.signal,s=m.squad,w=g.weapons,ai=g.enemies,r=g.replay,tape=r.tape;
    const saved={mode:g.mode,init:g.sound.init,ready:g.sound.ready,random:g.random.bot};
    let thrown=0,canceled=0,samples=0;
    try {
      g.sound.init=()=>{};g.sound.ready=false;
      g.setMode('signal');
      for(const [team,action,hz] of [['home','throw',30],['away','throw',120],['home','order',60],
          ['away','dodge',30],['home','down',60],['away','contest',60],['home','rotate',30],
          ['home','dispatch',60],['home','deck',60],['home','same',30],['home','lane',120],
          ['home','rival',60]]) {
        g.beginLevel(1,'new');g.state='playing';
        const level=g.map,original=level.world,dt=1/hz;
        const check=(ok,msg)=>{if(!ok) throw Error([team,action,msg].join(' · '));};
        try {
          const world=g.world=level.world=new original.constructor();
          const base=world.addBox(-70,-1,-70,70,0,70,{ground:true});
          const y=action==='deck'?4.8:0;
          const floor=y ? world.addBox(-15,4,-8,15,y,33) : base;
          const e=s.actors.find(a=>a.slot===2 && a.team===team);
          const {body,rig}=e,arm=rig.throwArm,item=arm.items.smoke;
          for(const actor of s.actors) {
            actor.body.pos.set(40,0,40);
            check(actor.smokes===Number(actor.slot===2),'initial supply');
          }
          m.point.set(0,y,0);
          m.round.owner=team==='home'?'away':'home';
          g.player.body.pos.set(5,y,20);g.player.applyCamera();g.player.shield=0;
          Object.assign(e,{shield:0,yaw:0,faceYaw:0,senseT:50,repathT:50,sees:false,
            goal:m.point.clone(),path:[m.point.clone()]});
          body.pos.set(0,y,22);body.groundCol=floor;
          const cooldown=ai.nadeCool,stock=w.smokes;
          const step=()=>{
            g.time+=dt;g.clock+=dt;
            g.grenades.update(dt);s.smoke.update(dt,s.actors);s.tick(e,dt);tape.record(g);
          };
          g.random.bot=()=>.5;
          s.smoke.update(7,[]);
          for(let i=0;i<hz && !item.visible;i++) step();
          check(item.visible && e.throwV && e.smokes===1 && !g.grenades.list.length,'missing draw');
          // Make the command change on the final step before release.
          for(let i=0;i<hz && e.throwT-dt>.22;i++) step();
          if(action==='order') m.command();
          if(action==='dispatch') {
            g.input.keys.add('Tab');m.dispatch(2);g.input.keys.delete('Tab');
            check(m.scout===e,'missed detour');
          }
          if(action==='dodge') e.dodge={goal:body.pos.clone(),duck:true};
          if(action==='down') e.die({self:true,weapon:'P',zone:'body'});
          if(action==='contest') m.round.owner='contested';
          if(action==='rotate') {m.round.leg++;m.round.owner='neutral';s.changePoint();}
          // Another smoke leaves a hand on the last step. A call from
          // our team can cancel a throw before the first visible puff.
          let other;
          if(action==='deck' || action==='same' || action==='rival' || action==='lane') {
            const owner=action==='rival' ? s.away[1] : null;
            other=g.grenades.spawn('smoke',0,1.6,action==='lane'?15:8,0,0,0,owner);
          }
          step();
          const ok=['throw','deck','rival'].includes(action);
          const gr=g.grenades.list.find(p=>p.owner===e);
          check(g.grenades.list.length===Number(ok)+Number(!!other),'incorrect projectile count');
          if(other) check(!other.popped && !other.cloud,'waited for smoke to appear');
          check(Boolean(gr)===ok && e.smokes===Number(!ok),'bad debit or late throw');
          check((m.notice==='signal.cover')===(ok && team==='home'),'incorrect radio call');
          if(action==='order') check(m.notice==='signal.follow','order overwritten');
          if(ok) {
            thrown++;
            check(gr.owner===e && gr.type==='smoke' && !item.visible,'projectile handoff');
          } else canceled++;
          for(let j=0;j<hz/2;j++) step();
          check(!e.throwT && !e.throwV && !item.visible && !arm.forearm.visible && arm.ready.visible &&
            rig.damageParts===arm.rest,'sleeve not restored');
          check(!g.stats.shots && w.smokes===stock && ai.nadeCool===cooldown,'changed other supplies or stats');
          if(ok) {
            for(let i=0;i<hz*4;i++) step();
            check(gr.cloud && gr.cloud.life===11 && gr.cloud.r>5 &&
              Math.hypot(gr.x-m.point.x,gr.z-m.point.z)>gr.cloud.r,'no screen or covered centre');
            s.respawn(e);
            check(!e.smokes && !e.throwT && !item.visible,'resupply on reinforcement');
            s.changePoint();
            check(e.smokes===1,'no supply on rotation');
          }
          m.round.winner='draw';g.finish();r.open();r.play(false);
          const scene=r.world,copy=scene.targets[tape.nodes.indexOf(item)];
          const sounds=kind=>tape.sounds.filter(x=>x.kind===kind);
          const pins=sounds('pin'),releases=sounds('throw');
          const screens=tape.events.filter(e=>e.kind==='ally' && e.action==='screen');
          check(screens.length===Number(ok && team==='home') && screens.every(event=>
            event.ally===2 && event.time===releases[0].time),'wrong squad smoke bookmark');
          check(pins.length===1 && !pins[0].local && releases.length===Number(ok) &&
            sounds('smoke').length===Number(ok)+Number(!!other?.popped),'audio mismatch');
          const seek=time=>{
            const frame=tape.sample(time-tape.startTime,scene.targets,scene.chase);
            scene.collision=scene.chase.coverAt(frame.a.drums);
            scene.showHazards(frame);
            return scene.items.smoke.some(mesh=>mesh.visible);
          };
          check(!seek(pins[0].time) && copy.visible,'draw missing on rewind');
          if(ok) {
            const at=releases[0].time,fore=scene.targets[tape.nodes.indexOf(arm.forearm)];
            check(seek(at) && !copy.visible,'release missing in replay');
            for(let t=at-.00001;t>pins[0].time;t-=.005) {
              check(!seek(t) && copy.visible,'duplicate or missing throw');
              const p=fore.localToWorld(arm.grip.clone());
              check(copy.getWorldPosition(p.clone()).distanceTo(p)<1e-5,'canister left the grip');
              samples++;
            }
          }
        } finally {
          if(g.state==='replay') r.close();
          g.random.bot=saved.random;
          g.world=level.world=original;g.state='paused';g.toMenu();
        }
        check(!s.smoke.job && !s.smoke.held,'stale tactic in lobby');
      }
    } finally {
      g.sound.init=saved.init;g.sound.ready=saved.ready;g.setMode(saved.mode);
    }
    return {thrown,canceled,samples};
  });
  assert.ok(result.thrown===4 && result.canceled===8 && result.samples>100,JSON.stringify(result));
  return result;
}

// Follow the actual guide with normal acceleration and collision, but
// without rifle duels. In particular the market corner can flip a turn
// backwards if a new graph search is started while overshooting it.
export async function checkPlayerRoutes(page) {
  const runs=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,p=g.player,w=g.weapons,m=g.signal,i=g.input;
    const {atBeacon}=await import('./assets/cs/signal-rules.js');
    const saved={site:g.map.key,side:g.faction,mode:g.mode,fallback:i.fallback,
      init:g.sound.init,ready:g.sound.ready,update:m.squad.update};
    const runs=[];
    try {
      i.fallback=true;g.sound.ready=false;g.sound.init=()=>{};
      m.squad.update=()=>{};g.setMode('signal');
      await Promise.all(g.maps.map((_,j)=>g.loadMap(j)));
      for(const [site,side,leg,cover] of [['souk','t',0,true],['souk','t',0,false],
        ['pier','ct',1,true],['summit','ct',0,true],['pier','t',1,false],
        ['souk','ct',1,false]]) {
        await g.setSite(site);g.setFaction(side);g.start();
        const b=p.body;
        for(const e of m.squad.actors)e.alive=false;
        m.round.leg=leg;m.round.elapsed=40*leg;m.squad.changePoint();m.field.place(m.point,leg);
        // A sidestep out of the second pier start can put the player on
        // a low stack just as the first direction update is due.
        const pillar=site==='souk' && side==='ct';
        const moving=site==='pier' && side==='t';
        for(const [weapon,hz] of pillar ? [['sniper',25]] : moving ? [['knife',144]] : [['knife',25],['sniper',30],['ar',60]]) {
          m.round.elapsed=40*leg;m.round.owner='away';
          b.pos.copy(m.spawn);b.vel.set(0,0,0);b.onGround=true;b.groundCol=null;p.shield=0;
          if(moving) b.vel.set(1.7774,0,-4.9496);
          if(pillar) { b.pos.set(-8,0,-35);b.vel.set(2.8977,0,-3.6227); }
          i.release();w.inv[weapon].owned=true;w.current=weapon;w.resetTransient();p.applyCamera();
          i.keys.add('Tab');
          m.selectRoute(false);
          if(cover) m.toggleCover();else m.selectRoute(true);
          i.keys.delete('Tab');
          if(!m.ahead || m.viaCover!==cover || m.scout) throw Error('Personal route · '+site+' '+weapon);
          const time=m.estimate(m.path),dt=1/hz;
          const previous=b.pos.clone(),delta=b.vel.clone(),step=delta.clone();
          let actual=0,reversed=false;
          i.keys.add('ShiftLeft');i.keys.add('KeyW');
          while(!atBeacon(b.pos,m.next) && actual<time+1) {
            m.round.owner=Math.floor(actual/.9)%2?'home':'away';
            const q=m.path[0];
            if(!q || !m.ahead || m.round.leg!==leg) throw Error('Lost route · '+site+' '+weapon);
            p.yaw=-Math.atan2(q.x-b.pos.x,b.pos.z-q.z);
            g.time+=dt;p.update(dt);m.tick(dt);actual+=dt;
            step.subVectors(b.pos,previous);
            if(step.dot(delta)<-.0002) reversed=true;
            previous.copy(b.pos);delta.copy(step);
          }
          runs.push({site,side,leg,cover,hz,weapon,time,actual,reversed,
            arrived:atBeacon(b.pos,m.next) && b.onGround && m.round.leg===leg});
        }
        g.pause();g.toMenu();
      }
    } finally {
      m.squad.update=saved.update;i.release();i.fallback=saved.fallback;
      if(g.state==='playing') g.pause();
      if(g.state!=='menu') g.toMenu();
      g.setMode(saved.mode);g.setFaction(saved.side);await g.setSite(saved.site);
      g.sound.init=saved.init;g.sound.ready=saved.ready;
    }
    return runs;
  });
  assert.equal(runs.length,14);
  for(const r of runs)assert.ok(r.arrived && !r.reversed && Math.abs(r.time-r.actual)<.5,JSON.stringify(r));
  return runs;
}

export async function checkSignal(page) {
  const result = await page.evaluate(async () => {
    const g = MIDNIGHT_PORT, m = g.signal, i = g.input, p = g.player;
    const { signalSpawn } = await import('./assets/cs/squad.js');
    const { route, lengthFrom } = await import('./assets/cs/rescue.js');
    const { atBeacon, SIGNAL } = await import('./assets/cs/signal-rules.js');
    const original = {random:g.random,fallback:i.fallback,audio:g.sound.ready,init:g.sound.init};
    const check = (ok,msg) => {
      if (!ok) throw new Error([g.map.key,g.faction,m.round.leg,msg].join(' · '));
    };
    const press = code => {
      for (const event of ['keydown','keyup']) document.dispatchEvent(new KeyboardEvent(event,{code}));
    };
    const paths=[], games=[], cues=[], pushing=new Set();
    const originalCue=g.sound.beacon;
    const oldBest=JSON.stringify(g.best);
    let seed=305,reviews=0;
    // Fire on the step of a lethal blast, then bring back both teams
    // exactly at the A → B boundary. Neither the shot nor the old spawn
    // should carry into the next life.
    const returnAtRotation=()=>{
      const random=g.random,dt=1/30;
      g.random=new random.constructor(1157);
      g.start();
      p.health=2;p.armor=0;p.shield=1;
      const pos=p.body.pos;
      g.grenades.spawn('frag',pos.x,pos.y+.95,pos.z,0,0,0).fuse=dt;
      i.firePressed=i.fire=true;
      g.step(dt);i.firePressed=i.fire=false;
      check(g.stats.shots===1 && !p.alive && m.respawn===SIGNAL.respawn,'lost shot or short return timer');
      m.round.elapsed=SIGNAL.interval-SIGNAL.respawn;
      for(const e of m.squad.actors) {
        e.shield=0;
        e.damage(999,{by:'test',weapon:'test'});
      }
      m.squad.sendAhead(m.allies[1]);
      const players=[p,...m.squad.actors];
      for(let j=0;j<89;j++) g.step(dt);
      check(players.every(e=>!e.alive) && !m.round.leg,'early return');
      const ui=g.ui, dial=ui.el.wait;
      ui.update(0);
      check(dial.hidden && ui.$('guide-turn').hidden &&
        ui.$('guide-name').textContent===g.translate('signal.spawnAt',{tag:'B'}),'stale death guidance');
      i.keyDown({code:'Tab',preventDefault(){}});
      ui.update(0);
      const buttons=[...document.querySelectorAll('#guide-options [data-dispatch]')];
      const base=g.translate('signal.baseTime',{tag:'B',n:1});
      check(ui.$('guide-self').textContent.includes(base) && !ui.$('guide-self').hidden &&
        ui.$('guide-switch').hidden && !m.scout && buttons.length===2 && buttons.every(el=>el.disabled) &&
        [...document.querySelectorAll('#help-board .ally-note')].every(el=>el.textContent===base),'missing return station');
      const spawn=signalSpawn(g.map,g.faction,1);
      let pathFound=false,pinFound=false;
      const fromBase=at=>at && Math.hypot(spawn.x-at.x,spawn.z-at.z)<.001;
      m.plot({
        route(path,color,from) { if(fromBase(from) && path.at(-1)===m.next) pathFound=true; },
        pin(point,text) { if(fromBase(point) && text==='↻') pinFound=true; },
      });
      press('Digit1');press('KeyQ');buttons[1].click();
      check(!m.scout && !m.ahead && pathFound && pinFound,'bad route during wait');
      i.keyUp({code:'Tab'});ui.update(0);
      const pickup=g.sound.pickup;
      let chimes=0;
      g.sound.pickup=pos=>{ if(!pos) chimes++; };
      try { g.step(dt); }
      finally { g.sound.pickup=pickup; }
      check(chimes===1,'duplicate return and rotation sound');
      check(m.round.leg===1 && !m.scout,'stale station order');
      for(const e of players) {
        const spawn=signalSpawn(g.map,e===p?g.faction:e.faction,1,e===p?0:e.slot);
        check(e.alive && e.shield===SIGNAL.grace && e.body.pos.distanceTo(spawn)<.001,'wrong B reinforcement');
      }
      check(m.field.shields.every((mesh,j)=>mesh.visible &&
        Math.abs(mesh.position.x-players[j+1].body.pos.x)<.001),'stale field shields');
      const tape=g.replay.tape, frame=tape.at(tape.count-1);
      check(frame.alive && frame.time===g.time && p.eye.distanceTo(g.sound.listener)<1e-5 &&
        p.body.pos.distanceTo(p.avatar.rig.root.position)<1e-5,'stale return pose');
      g.step(dt);
      check(Math.abs(p.shield-(SIGNAL.grace-dt))<1e-6,'last shot cancelled new shield');
      ui.update(0);
      check(!dial.hidden && dial.classList.contains('protected') &&
        dial.getAttribute('aria-label')===g.translate('signal.shield',{n:3}) &&
        ui.$('signal-call').textContent===g.translate('signal.moved',{tag:'B',site:g.zone(m.point)}),
        'station change hid the shield');
      const seconds=dial.textContent;
      i.firePressed=i.fire=true;
      g.step(dt);i.firePressed=i.fire=false;ui.update(0);
      check(!p.shield && dial.hidden,'shot left shield visible');
      p.takeDamage(20,'bullet',null,'test');
      p.sinceHit=({easy:4,normal:5,hard:6.5})[g.difficulty]-SIGNAL.grace;
      ui.update(0);
      check(!dial.hidden && !dial.classList.contains('protected') &&
        dial.getAttribute('aria-label')===g.translate('hud.recoverIn',{n:3}) &&
        dial.textContent===seconds,'shield remained on the recovery timer');
      // Return to the mat halfway through a live simulation step. Only
      // the remaining time belongs on the scoreboard and the roster.
      const held=m.round.personal, row=m.board.rows.get(p), stood=row.held;
      const touch=dt*.4;
      pos.copy(m.point);pos.y+=4*touch+.5*g.world.gravity*touch*touch;
      p.body.vel.set(0,-4,0);p.body.onGround=false;
      g.step(dt);
      check(p.body.onGround && Math.abs(p.body.landAfter-touch)<1e-6 &&
        Math.abs(m.round.personal-held-(dt-touch))<1e-6 &&
        Math.abs(row.held-stood-(dt-touch))<1e-6,'credited before landing');
      // Cross the edge three quarters into the next step.
      pos.copy(m.point);pos.x+=SIGNAL.radius+.09;
      m.beginStep(dt);pos.x-=.12;m.tick(dt);
      check(Math.abs(m.round.personal-held-(dt-touch+dt*.25))<1e-6 &&
        Math.abs(row.held-stood-(dt-touch+dt*.25))<1e-6,'credited before entry');
      g.pause();g.toMenu();
      g.random=random;
    };

    // The opposing leader normally keeps the gun up. Give it a short,
    // open approach where staying at firing speed would lose overtime.
    const denyHold=()=>{
      const q=m.squad, b=m.round, runner=q.away[0], point=m.point;
      const previous=seed;
      b.held.home=b.held.away=26;
      b.overtime=true; b.elapsed=121.2; b.streak=1.2; b.owner='home';
      p.body.pos.copy(point);p.body.onGround=true;p.shield=0;p.health=100;
      for(const e of q.actors) { e.alive=false;e.deadT=11;e.respawn=3; }
      q.respawn(runner);
      const pos=runner.body.pos;
      let lane=false;
      for(let j=0;j<32;j++) {
        const a=j*Math.PI/16;
        pos.set(point.x+7.9*Math.sin(a),point.y,point.z+7.9*Math.cos(a));
        if(Math.abs(g.world.groundAt(pos.x,pos.z,.36,pos.y+.35)-pos.y)<.03 &&
            g.world.walkableLink(pos,point,.36,1.8)) { lane=true; break; }
      }
      check(lane,'no path to test late contest');
      runner.goal=point.clone();runner.path=[runner.goal];runner.repathT=1;
      runner.yaw=runner.faceYaw=Math.atan2(pos.x-point.x,pos.z-point.z);
      runner.shield=0; runner.sees=true; runner.target=p; runner.senseT=1;
      runner.shotT=.21;runner.aimK=1;
      let rushed=false;
      for(let j=0;j<24 && b.owner==='home' && !b.winner;j++) {
        g.time+=1/30;
        m.tick(1/30);
        if(runner.rushing) {
          check(runner.lastFire<g.time,'fired during final sprint');
          rushed=true;
        }
      }
      check(rushed && !b.winner && b.owner==='contested' && !b.streak,'missed overtime contest');
      seed=previous;
    };

    // Isolate regrouping from random engagements. Walk the real slopes
    // from each reinforcement point, then check both lines of fire.
    const formations=[];
    const rotations=[];
    const dispatches=[];
    const advanceTeammates=()=>{
      const previous=seed,q=m.squad,r=m.round;
      for(const leg of [0,1]) for(const slot of [1,2]) {
        r.leg=leg;r.elapsed=leg*40+3;r.owner='away';
        q.changePoint();
        for(const e of q.actors) q.respawn(e);
        p.body.pos.copy(m.point);
        const estimate=q.estimate(m.allies[slot-1]);
        i.keys.add('Tab');m.dispatch(slot);i.keys.delete('Tab');
        const a=m.scout,pos=a.body.pos,first=q.approach(a),start=pos.clone();
        a.senseT=30; // Keep shield timing and movement, suspend rifle duels.
        const plan=lengthFrom(pos,first);
        if(g.map.key==='souk' && !leg && g.faction==='t') {
          // With time in hand, the runner can cross behind the shops.
          // A late order should keep the short path and its matching ETA.
          const elapsed=r.elapsed;
          r.elapsed=31;
          const quick=q.approach(a),late=q.estimate(a);
          r.elapsed=elapsed;
          const exposed=path=>{
            let from=pos,metres=0;
            for(const to of path) {
              const d=Math.hypot(to.x-from.x,to.y-from.y,to.z-from.z);
              const n=Math.ceil(d/.5),eye=m.point;
              for(let j=0;j<n;j++) {
                const k=(j+.5)/n;
                if(g.world.lineClear(eye.x,eye.y+1.45,eye.z,from.x+(to.x-from.x)*k,
                    from.y+(to.y-from.y)*k+1.24,from.z+(to.z-from.z)*k)) metres+=d/n;
              }
              from=to;
            }
            return metres;
          };
          check(late<9 && estimate>late && lengthFrom(pos,quick)<plan,'late detour');
          check(exposed(first)<exposed(quick)-7,'missed shelter');
        }
        check(first.length && first.at(-1).distanceTo(a.goal)<.01,'no early route');
        // Rapid owner changes would send the runner back and forth at
        // the first fork if we discarded a perfectly usable route.
        const dt=1/30;
        let travel=0,seconds=0,entered=0;
        while(seconds<22 && (!m.waiting || a.speedNow>.1 || a.kneelK<.98)) {
          g.time+=dt;seconds+=dt;r.elapsed+=dt;
          r.owner=Math.floor(seconds/1.15)%2 ? 'home' : 'away';
          start.copy(pos);q.tick(a,dt);travel+=start.distanceTo(pos);
          if(!entered && m.waiting) entered=seconds;
        }
        check(Math.abs(estimate-entered)<.5,'wrong approach time');
        check(m.waiting,'scout '+slot+' did not arrive');
        check(a.kneelK>=.98 && pos.distanceTo(a.goal)<.16 && a.speedNow<.1,'stopped outside cover');
        if((g.map.key==='souk' && !leg) || (g.map.key==='summit' && leg)) {
          const eye=m.point;
          for(const y of [.65,.9,1.08,1.42]) {
            check(!g.world.lineClear(eye.x,eye.y+1.45,eye.z,pos.x,pos.y+y,pos.z),'exposed waiting spot at '+y);
          }
        }
        check(travel<=plan+2,'scout '+slot+' walked '+travel+' m on a '+plan+' m route');
        dispatches.push({site:g.map.key,faction:g.faction,leg,slot,seconds:+seconds.toFixed(2)});
      }
      seed=previous;
    };
    const checkRadar=()=>{
      const {ui,camera}=g,c=ui.el.radar.width/2;
      const saved=m.allies.map(e=>e.body.pos.clone());
      const yaw=camera.rotation.y, compact=ui.compactRadar, pos=p.body.pos;
      for(const e of m.allies) e.body.pos.copy(m.point);
      for(const small of [false,true]) for(let i=0;i<8;i++) {
        ui.compactRadar=small;
        const angle=camera.rotation.y=i*Math.PI/4;
        ui.drawRadar();
        const tags=[...m.radarLabels.values()];
        check(tags.map(q=>q.text).join('')==='AB12' && tags[1].future,'missing radar tags');
        check(tags[0].radius===(small?23:18) && tags[2].radius===(small?20:14),'radar scale');
        const x=m.point.x-pos.x,z=m.point.z-pos.z;
        const dx=x*Math.cos(angle)-z*Math.sin(angle),dy=x*Math.sin(angle)+z*Math.cos(angle);
        for(const [i,q] of tags.entries()) {
          if(!q.future) {
            const rx=q.x-c,ry=q.y-c;
            check(Math.abs(rx*dy-ry*dx)<1e-6 && rx*dx+ry*dy>0,'shifted signal bearing');
          }
          const bx=q.x+q.dx,by=q.y+q.dy;
          check(Math.hypot(bx-c,by-c)+q.radius<c-2,'cropped radar tag');
          check(tags.slice(0,i).every(t=>Math.hypot(t.x+t.dx-bx,t.y+t.dy-by)>t.radius+q.radius),'crowded beacon');
        }
      }
      camera.rotation.y=yaw;ui.compactRadar=compact;
      m.allies.forEach((e,k)=>e.body.pos.copy(saved[k]));
      m.allies[0].alive=false;ui.drawRadar();
      check(!m.radarLabels.has('1') && m.radarLabels.has('2'),'downed ally on radar');
      m.allies[0].alive=true;ui.drawRadar();
      check(m.radarLabels.has('1'),'missing ally after return');
    };
    const rotate=()=>{
      const previous=seed,squad=m.squad,bots=squad.away;
      // Walk the three routes together. A clear lane for each individual
      // is not sufficient when the team converges on the same corner.
      for(const leg of [0,1]) {
        m.round.leg=leg;squad.changePoint();
        for(const e of bots) {squad.respawn(e);e.body.pos.copy(e.goal);}
        m.round.leg=leg+1;squad.changePoint();
        const dt=1/30;
        let min=Infinity,seconds=0;
        while(seconds<26 && bots.some(e=>e.body.pos.distanceTo(e.goal)>.55)) {
          seconds+=dt;g.time+=dt;
          for(const e of bots) squad.move(e,dt);
          for(let a=0;a<bots.length;a++) for(let b=0;b<a;b++)
            min=Math.min(min,bots[a].body.pos.distanceTo(bots[b].body.pos));
        }
        check(seconds<26 && min>.65 && bots.every(e=>atBeacon(e.body.pos,m.point)),'rotation '+leg+' · '+min+' m');
        rotations.push({map:g.map.key,side:bots[0].faction,leg,seconds:+seconds.toFixed(2),gap:+min.toFixed(3)});
      }
      seed=previous;
    };
    const regroup=()=>{
      const previous=seed;
      m.command();
      for(let leg=0;leg<3;leg++) {
        const pos=p.body.pos, spawn=signalSpawn(g.map,g.faction,leg);
        m.round.leg=leg;m.squad.changePoint();
        for(const e of m.allies) m.squad.respawn(e);
        pos.set(spawn.x,spawn.y,spawn.z);
        p.body.vel.set(0,0,0);p.body.onGround=true;
        m.protect();
        const path=route(g.map,pos,m.point);
        let stopped=0, maxGap=0;
        for(let n=0;n<30*30 && stopped<65;n++) {
          const dt=1/30;
          i.keys.clear();
          while(path.length>1 && pos.distanceTo(path[0])<.42) path.shift();
          if(pos.distanceTo(m.point)<.42 || stopped) stopped++;
          else {
            p.yaw=-Math.atan2(path[0].x-pos.x,pos.z-path[0].z);
            i.keys.add('KeyW');i.keys.add('ShiftLeft');
          }
          g.time+=dt;p.update(dt);
          for(const e of m.allies) {
            m.squad.move(e,dt);
            const b=e.body,q=b.pos;
            maxGap=Math.max(maxGap,q.distanceTo(pos));
            check(q.y>-1 && g.world.bodyFree(q.x,q.y,q.z,b.radius,b.height),'regroup footing');
          }
        }
        const ahead=pos.clone();
        ahead.x-=Math.sin(p.yaw)*12;ahead.z-=Math.cos(p.yaw)*12;
        const [a,b]=m.allies.map(e=>e.body.pos);
        const side=q=>(q.x-pos.x)*Math.cos(p.yaw)-(q.z-pos.z)*Math.sin(p.yaw);
        check(stopped===65 && side(a)*side(b)<-.5 && maxGap<8,'regroup spacing');
        check(m.allies.every(e=>atBeacon(e.body.pos,m.point) && !m.squad.blocked(e,{body:{pos:ahead}})),
          'regroup shooting lane');
        formations.push({width:+a.distanceTo(b).toFixed(2),maxGap:+maxGap.toFixed(2)});
      }
      m.command();i.keys.clear();seed=previous;
    };
    try {
      g.random=new g.random.constructor(305);
      const botRoll=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
      i.fallback=true; g.sound.ready=false; g.sound.init=()=>{};
      g.sound.beacon=event=>cues.push(event);
      // Isolate short contested periods from the random bot runs. A brief
      // change inside the cooldown must not queue obsolete sounds.
      m.round.advance(.1,true,false,true); m.cues();
      m.round.advance(.1,true,true,false); m.cues();
      m.round.advance(.8,true,true,false); m.cues();
      m.round.advance(.8,false,true,false); m.cues();
      m.round.advance(35.3,false,false,false); m.cues(); m.cues();
      check(cues.join(',')==='home,contested,away,count','beacon cues and cooldown');
      m.stop();
      document.querySelector('[data-mode="signal"]').click();
      await Promise.all(g.maps.map((_,index)=>g.loadMap(index)));
      for (const map of g.maps) {
        await g.setSite(map.key);
        for (const faction of ['ct','t']) {
          g.setFaction(faction); g.start(); g.random.bot=botRoll; g.ui.update(.02);
          check(g.signalMode && !g.rescueMode && m.active,'wrong mode');
          check(m.allies.length===2 && g.enemies.list.length===3,'3v3 roster');
          check(!g.manifest.group.visible && !g.rescue.group.visible,'mission props leaked');
          check(m.allies.every(e=>e.faction===faction && e.rig.damageParts[0].name.startsWith(faction==='ct'?'Rime':'Dune')===(e.slot===1)),'wrong uniforms');
          check(m.field.root.visible && m.field.trail.mesh.count,'inactive beacon');
          const lengths=m.beacons.map((target,leg)=>{
            check(g.world.bodyFree(target.x,target.y,target.z,.36,1.8),'beacon obstructed');
            const values=[0,1,2].map(slot=>{
              const start=signalSpawn(map,faction,leg,slot);
              check(g.world.bodyFree(start.x,start.y,start.z,.38,1.8),'spawn obstructed');
              const path=route(map,start,target);
              check(path.length>0,'unreachable beacon');
              return lengthFrom(start,path);
            });
            return values.reduce((a,b)=>a+b,0)/3;
          });
          paths.push(lengths);
          press('KeyE');
          check(m.follow,'regroup ignored');
          press('KeyE');
          check(!m.follow,'attack ignored');
          i.keyDown({code:'Tab',preventDefault(){}}); g.ui.update(.016);
          check(!document.querySelector('#route-sheet').hidden && document.querySelectorAll('#help-mission li').length===3,'missing signal itinerary');
          check(document.querySelectorAll('#help-board tbody tr').length===6,'missing team roster');
          check(!document.querySelector('#help-board button'),'live roster linked to a replay');
          const badges=[...document.querySelectorAll('#help-board .ally-id')];
          check(badges.length===2 && badges.every((el,k)=>el.textContent===String(k+1) &&
            el.parentElement.textContent.includes(m.allies[k].name) &&
            el.parentElement.querySelector('.ally-note').textContent.includes(g.translate('board.shield'))),'squad number or shield');
          check(!document.querySelector('#help-board [data-team="away"] :is(.ally-id,.ally-note)'),'rival status revealed');
          const toggle=document.querySelector('#guide-switch');
          check(!toggle.hidden && g.rescue.sheetPins.length===2,'missing beacon navigation');
          const orders=[...document.querySelectorAll('#guide-options [data-dispatch]')];
          const [leader,wing]=m.allies,oldWeapon=g.weapons.current;
          check(orders.length===2 && orders.every(el=>el.getAttribute('aria-pressed')==='false'),'wrong scout controls');
          check(g.ui.$('rotation-clock').textContent.includes('40') && orders.every(button=>
            button.querySelector('small').textContent.includes('≈') && !button.querySelector('.late')),'missing time estimates');
          press('Digit1');g.ui.update(.016);
          check(m.scout===leader && atBeacon(leader.goal,m.next) && atBeacon(wing.goal,m.point) &&
            orders[0].getAttribute('aria-pressed')==='true' && !m.ahead,'single scout');
          const alt=g.ui.$('guide-flank'),personalRoute=g.ui.$('guide-self');
          if(g.map.key==='souk' && faction==='t') {
            const {direct,cover}=m.paths();
            check(cover && !alt.hidden && alt.querySelector('small')?.textContent.includes('≈'),'missing covered route');
            const clock=m.round.elapsed,arrival=m.estimate(cover);
            check(arrival>m.estimate(direct),'unexpected shortcut');
            press('Digit3');g.ui.update(.02);
            i.keyDown({code:'Digit3',repeat:true});
            check(m.ahead && m.viaCover && m.path.at(-1)===m.next && m.scout===leader,'personal detour affected scout');
            check(!personalRoute.hidden && personalRoute.textContent.includes('≈'+Math.ceil(arrival)+'s') &&
              alt.textContent.includes(g.translate('signal.direct',{tag:'B'})),'wrong active route');
            alt.click();g.ui.update(.02);
            check(!m.viaCover && m.ahead && m.scout===leader && m.round.elapsed===clock,'direct route skipped');
            toggle.click();g.ui.update(.02);
            check(!m.ahead && personalRoute.hidden && g.weapons.current===oldWeapon,'regular route not restored');
          } else if(alt.hidden) {
            press('Digit3');g.ui.update(.02);
            check(!m.ahead && !m.viaCover,'offered a route without cover');
          }
          i.keyDown({code:'Digit1',repeat:true});press('Digit4');press('Digit0');
          i.keyDown({code:'Digit2',altKey:true});
          check(m.scout===leader && g.weapons.current===oldWeapon,'held or invalid order');
          const ground=p.body.pos.y;
          p.body.onGround=false; p.body.pos.y=ground+1.35;
          press('KeyQ');g.ui.update(.016);
          check(m.ahead && m.path.at(-1)===m.next && m.field.trail.mesh.count && m.field.preview.visible && !m.follow &&
            toggle.getAttribute('aria-pressed')==='true' && m.field.sign.position.equals(m.point),'midair early rotation');
          p.body.pos.y=ground; p.body.onGround=true;
          checkRadar();
          orders[1].firstChild.click();g.ui.update(.016);
          check(m.scout===wing && m.ahead && atBeacon(leader.goal,m.point) && atBeacon(wing.goal,m.next) &&
            orders[1].isConnected && orders[1].getAttribute('aria-pressed')==='true','scout switch');
          toggle.click();g.ui.update(.016);
          check(!m.ahead && m.path.at(-1)===m.point && !m.field.preview.visible,'return to active point');
          check(m.scout===wing && !m.follow,'navigation changed orders');
          press('Digit2');g.ui.update(.016);
          check(!m.scout && atBeacon(wing.goal,m.point) && wing.smokes===1,'recall without resupply');
          i.keyUp({code:'Tab'});
          m.dispatch(1);
          check(!m.scout,'order without map');
          g.ui.drawRadar();
          check(!m.radarLabels.has('B'),'cancelled beacon on radar');
          const hp=p.health;
          p.takeDamage(200,'bullet',null,'test');
          check(p.health===hp,'shield missing');
          p.shield=0; p.takeDamage(200,'bullet',null,'test');
          check(!p.alive && m.respawn>0 && g.state==='playing','death ended match');
          for(let n=1;n<=125;n++) {
            g.step(1/30);
            if(n===89 || n===90) check(p.alive===(n===90),'late reinforcement');
            if(n===90) {
              const ear=g.sound.listener,tape=g.replay.tape;
              const frame=tape.at(tape.count-1);
              check(p.eye.distanceTo(ear)<1e-5 && Math.abs(ear.yaw-g.camera.rotation.y)<1e-6,'stale listener');
              check(p.body.pos.distanceTo(p.avatar.rig.root.position)<1e-5,'stale player pose');
              check(frame.alive && frame.time===g.time,'unrecorded return');
            }
          }
          check(p.alive && p.shield>0 && !i.fire && p.health===100 && m.deaths===1,'respawn failed');
          check(g.weapons.inv.ar.mag===30,'no magazine on return');

          // Complete a seeded live match with all five AI actors running.
          // Walk along the route and fight visible opponents with the default rifle.
          const pos=p.body.pos, visited=new Set();
          for (let frame=0;frame<30*136 && g.state==='playing';frame++) {
            const via=m.path[0], onPoint=atBeacon(pos,m.point);
            visited.add(m.round.leg);
            i.keys.clear(); i.fire=i.ads=false;
            if (p.alive && !onPoint && via) {
              p.yaw=-Math.atan2(via.x-pos.x,pos.z-via.z); p.pitch=0;
              i.keys.add('KeyW'); i.keys.add('ShiftLeft');
            }
            let victim=null, range=onPoint ? 37 : 17;
            for (const e of g.enemies.list) {
              if (!p.alive || !e.alive || e.shield>0) continue;
              const q=e.body.pos, d=q.distanceTo(pos);
              if (d>=range || !g.world.lineClear(pos.x,pos.y+1.6,pos.z,q.x,q.y+1.3,q.z)) continue;
              victim=q; range=d;
            }
            if (victim) {
              p.yaw=-Math.atan2(victim.x-pos.x,pos.z-victim.z);
              p.pitch=Math.atan2(victim.y+1.3-p.eye.y,Math.hypot(victim.x-pos.x,victim.z-pos.z));
              i.keys.clear(); i.fire=i.ads=true;
            }
            g.advancePlay(1/30);
            for(const e of m.squad.actors) {
              if(!e.alive || !e.rushing) continue;
              check(e.lastFire<g.time,'shot during sprint');
              if(e.slot && e.sees && !e.dodge?.goal) pushing.add(e.team);
            }
            if (frame%30===0) {
              g.ui.update(1/30);
              check(m.squad.actors.every(e=>Number.isFinite(e.body.pos.length()) && e.body.pos.y>-2),'invalid actor position');
            }
          }
          const r=m.round;
          check(r.winner && ['won','dead'].includes(g.state) && visited.size>=2,'match did not finish');
          check(document.querySelector('#end-sub').textContent===g.translate('signal.result',r),'result mismatch');
          check(g.stats.shots>0 && Math.max(r.home,r.away)>0,'inactive match');
          const mine=m.board.rows.get(p);
          check(mine.kills===g.stats.kills && mine.deaths===m.deaths,'personal tally mismatch');
          check(Math.abs(mine.held-r.personal)<1e-5,'defender time mismatch');
          const players=Array.from(m.board.rows.values());
          for(const team of ['home','away']){
            const side=players.filter(row=>row.team===team);
            const rivals=players.filter(row=>row.team!==team);
            const sum=(rows,key)=>rows.reduce((a,row)=>a+row[key],0);
            check(sum(side,'kills')<=sum(rivals,'deaths'),'duplicate kill credit');
            check(sum(side,'held')+.0001>=r.held[team]-(r.overtime?1:0),'uncounted defender');
          }
          document.querySelector('#btn-board').click();
          check(document.querySelectorAll('#end-board tbody tr').length===6 && !document.querySelector('#end-board').hidden,'result roster missing');
          check(+document.querySelector('#end-board tr.local td').textContent===g.stats.kills,'wrong player');
          const review=g.replay, end=document.querySelector('#end-board');
          const jumps=end.querySelectorAll('button[data-opponent]');
          check(!end.querySelector('tbody[data-team="home"] [data-opponent]'),'ally shares opponent slot');
          check(end.querySelectorAll('tbody[data-team="home"] [data-ally]').length===2,'missing ally reviews');
          check(end.querySelectorAll('.ally-id').length===2 && !end.querySelector('.ally-note'),'live state in match summary');
          const before=seed;
          for(const slot of Array.from(jumps,button=>Number(button.dataset.opponent))) {
            const find=()=>end.querySelector('[data-opponent="'+slot+'"]');
            find().click();
            const event=review.selected;
            check(g.state==='replay' && !review.playing && event?.opponent===slot &&
              event.name===g.enemies.list[slot].name,'wrong signal opponent');
            check(Math.abs(review.track.startTime+review.offset-event.time)<1e-6,'wrong signal recording');
            review.close();
            check(!end.hidden && document.activeElement===find(),'lost roster position');
            reviews++;
          }
          seed=before;
          document.querySelector('#btn-board').click();
          check(document.querySelector('#end-board').hidden,'did not restore match summary');
          games.push({key:map.key,faction,score:[r.home,r.away],seconds:Math.round(r.elapsed),returns:m.deaths});
          g.endPrimary();
          check(g.state==='playing' && m.active && m.round.elapsed===0 && !m.deaths && m.allies.length===2,'bad rematch');
          check(Array.from(m.board.rows.values()).every(row=>!row.kills&&!row.assists&&!row.deaths&&!row.held),'stale roster');
          const actors=m.allies.slice();
          const [one,two]=actors;
          one.shield=0;one.hp=34.8;one.body.pos.copy(m.point);
          two.shield=0;two.damage(130,{by:g.enemies.list[1].name,weapon:'test'});
          g.ui.update(.02);
          const dial=g.ui.$('ally-1'),down=g.ui.$('ally-2');
          check(dial.textContent==='1' && !dial.classList.contains('full') && dial.classList.contains('low') &&
            dial.style.getPropertyValue('--arc')==='0.35','low ally health');
          check(down.textContent==='3s' && down.classList.contains('down'),'reinforcement missing');
          const arc=getComputedStyle(dial,'::before');
          check(arc.content!=='none' && (arc.clipPath.startsWith('polygon(') ||
            arc.backgroundImage.includes('conic-gradient')),'ally progress ring');
          check(!down.classList.contains('full') && down.style.getPropertyValue('--arc')==='0.00','respawn arc at zero');
          one.hp=1;m.showHud(g.ui);
          check(dial.style.getPropertyValue('--arc')==='0.01' && arc.opacity==='1','last hit point');
          one.hp=34.8;m.showHud(g.ui);
          i.keyDown({code:'Tab',preventDefault(){}});press('KeyQ');g.ui.update(.016);
          const notes=[...document.querySelectorAll('#help-board .ally-note')];
          check(m.ahead && notes[0].textContent.includes(g.translate('board.here',{tag:'A'})) &&
            notes[1].textContent===g.translate('board.back',{n:3}),'wrong beacon or timer on map');
          press('Digit2');g.ui.update(.016);
          check(document.querySelectorAll('#help-board .ally-note')[1].textContent.endsWith('→ B'),'lost order on return timer');
          press('KeyQ');i.keyUp({code:'Tab'});
          for(let n=1;n<=90;n++) {
            m.squad.tick(two,1/30);
            if(n%30===0) {
              m.showHud(g.ui);
              if(n!==90) check(down.style.getPropertyValue('--arc')===(n/90).toFixed(2),'respawn arc');
              check(down.textContent===(n===90?'2':(3-n/30)+'s') && two.alive===(n===90),'reinforcement timing');
            }
          }
          check(!down.classList.contains('down') && down.classList.contains('full') &&
            down.style.getPropertyValue('--arc')==='1.00','ally dial after return');
          const full=getComputedStyle(down,'::before');
          check(full.clipPath==='none' && full.backgroundImage==='none' && full.borderTopWidth==='2px','full ally rim');
          const spawn=signalSpawn(g.map,g.faction,0,2);
          check(m.scout===two && two.body.pos.distanceTo(spawn)<.01 && atBeacon(two.goal,m.next) &&
            down.classList.contains('scout'),'scout changed reinforcement point or forgot order');
          m.command();
          check(!m.scout && m.follow && atBeacon(two.goal,m.point),'regroup failed to recall scout');
          m.command();
          regroup();
          rotate();
          advanceTeammates();
          // Stand at the next beacon across the last 40 ms of this leg.
          // Only the part after activation should count as personal control.
          for(const leg of [0,1]) {
            m.round.leg=leg;m.round.elapsed=(leg+1)*40-.04;
            m.field.place(m.point,leg);m.squad.changePoint();
            for(const actor of m.squad.actors) m.squad.respawn(actor);
            const next=m.next, before=m.round.personal;
            p.body.pos.copy(next);p.body.onGround=true;p.shield=0;
            i.keyDown({code:'Tab',preventDefault(){}});
            g.ui.helpKey='';g.ui.update(0);
            const warnings=[...document.querySelectorAll('[data-dispatch] .late')];
            check(warnings.length===2 && warnings.every(el=>el.textContent.endsWith('!')),'no late arrival warning');
            press('KeyQ');press('Digit1');i.keyUp({code:'Tab'});
            const runner=m.scout;
            runner.body.pos.copy(runner.goal);runner.shield=0;
            const held=m.board.rows.get(runner).held;
            m.tick(.02);
            check(m.ahead && m.waiting && m.notice==='signal.ready' && m.board.rows.get(runner).held===held &&
              m.round.personal===before && !m.field.trail.mesh.visible,'premature control');
            m.tick(.04);
            check(!m.scout && !m.ahead && !m.field.preview.visible && m.point===next && m.path.at(-1)===next &&
              Math.abs(m.board.rows.get(runner).held-held-.02)<1e-6 &&
              Math.abs(m.round.personal-before-.02)<1e-6,'beacon activation');
          }
          i.keyDown({code:'Tab',preventDefault(){}});g.ui.update(.016);
          press('KeyQ');press('Digit1');i.keyUp({code:'Tab'});
          check(toggle.hidden && alt.hidden && personalRoute.hidden && !m.viaCover && !m.ahead && !m.scout &&
            g.ui.$('guide-options').hidden && g.ui.$('rotation-clock').hidden,'planned past the last beacon');
          denyHold();
          g.pause(); g.toMenu();
          check(!m.field.root.visible && !m.allies.length && actors.every(e=>!e.group.parent),'squad leaked into lobby');
          check(!m.radarLabels.size,'previous squad on radar');
          returnAtRotation();
        }
      }
      check(pushing.has('home') && pushing.has('away'),'no advance between bursts');
      check(reviews>0,'no recorded signal exchanges');
      check(JSON.stringify(g.best)===oldBest,'overwrote classic record');
      g.setFaction('ct'); await g.setSite('pier'); g.setMode('classic');
    } finally {
      g.random=original.random;
      g.sound.beacon=originalCue;
      i.fallback=original.fallback; g.sound.ready=original.audio; g.sound.init=original.init;
    }
    return {games,paths,formations,rotations,dispatches,cues:Object.fromEntries([...new Set(cues)].map(event=>[event,cues.filter(x=>x===event).length]))};
  });
  assert.equal(result.games.length,6);
  assert.equal(result.formations.length,18);
  assert.equal(result.rotations.length,12);
  assert.equal(result.dispatches.length,24);
  for(const event of ['home','away','contested','count']) assert.ok(result.cues[event]>0,event);
  for(let i=0;i<result.paths.length;i+=2) {
    result.paths[i].forEach((length,j)=>{
      assert.ok(Math.abs(length-result.paths[i+1][j])<3,'unbalanced initial path length');
    });
  }
  return result;
}
