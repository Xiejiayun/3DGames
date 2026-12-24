import assert from 'node:assert/strict';

// Keep the shim in a separate browser context. No application globals,
// saved games or browser input handlers are shared with other checks.
export async function checkGamepad(browser, origin) {
  const page=await browser.newPage({hasTouch:true,reducedMotion:'reduce',viewport:{width:920,height:540}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.stack));
  try {
    await page.addInitScript(()=>{
      localStorage.setItem('midnight-port.qual','low');
      localStorage.setItem('midnight-port.touchFire','left');
      localStorage.setItem('midnight-port.crossColor','transparent');
      localStorage.setItem('midnight-port.crossPattern','invalid');
      localStorage.setItem('midnight-port.crossWeight','invalid');
      const device=index=>({connected:true,index,mapping:'standard',axes:[0,0,0,0],
        buttons:Array.from({length:17},()=>({pressed:false,value:0}))});
      const slots=[device(0),null,device(2)];
      slots[0].mapping='';
      slots[0].buttons[0].pressed=true;
      const pad=slots[2];
      window.controller={slots,pad,denied:true,locks:0,
        set(buttons=[],axes=[0,0,0,0]) {
          pad.buttons.forEach((b,i)=>{b.value=Number(buttons.includes(i)); b.pressed=b.value>0;});
          pad.axes=axes;
        },
      };
      Object.defineProperty(navigator,'getGamepads',{value:()=>{
        if(controller.denied) throw new DOMException('Blocked','SecurityError');
        return slots;
      }});
      if(sessionStorage.getItem('heldAtBoot')) {
        controller.denied=false;
        controller.set([0,9]);
      }
      HTMLCanvasElement.prototype.requestPointerLock=()=>{controller.locks++;};
    });
    await page.goto(origin+'/games/cs.html?lang=zh');
    await page.waitForFunction(()=>!!window.MIDNIGHT_PORT,null,{timeout:75000});
    await page.waitForFunction(()=>MIDNIGHT_PORT.input.pad.scanAt>0);
    await page.evaluate(()=>{
      controller.denied=false;
      window.dispatchEvent(new Event('gamepadconnected'));
    });
    await page.waitForFunction(()=>MIDNIGHT_PORT.input.pad.scanAt===0 && !MIDNIGHT_PORT.dirty);
    assert.ok(await page.evaluate(()=>MIDNIGHT_PORT.state==='menu' && !MIDNIGHT_PORT.input.pad.active));
    // Exercise real rAF polling from a completely still lobby, including
    // the first click after a window receives focus with no active pad.
    await page.evaluate(()=>{
      const first=controller.slots[0];
      first.mapping='standard'; first.buttons[0].pressed=false;
      controller.set([2]);
    });
    await page.waitForFunction(()=>document.querySelector('.start-keys').open);
    await page.evaluate(()=>controller.set());
    await page.waitForFunction(()=>!MIDNIGHT_PORT.input.pad.state.raw);
    await page.evaluate(()=>controller.set([9]));
    await page.waitForFunction(()=>MIDNIGHT_PORT.state==='playing');
    const result=await page.evaluate(async()=>{
      const g=MIDNIGHT_PORT, i=g.input, p=g.player, w=g.weapons, pad=i.pad;
      g._frame=()=>{};
      await new Promise(requestAnimationFrame);
      let now=performance.now();
      const $=id=>document.getElementById(id);
      const checks=[];
      const check=(ok,name)=>{
        if(!ok) throw Error(name+' ('+g.state+', '+document.activeElement.outerHTML.slice(0,125)+')');
        checks.push(name);
      };
      const tick=(buttons=[],axes,ms=16)=>{
        controller.set(buttons,axes); pad.poll(now+=ms);
      };
      const tap=b=>{tick([b]);tick();};
      const frames=n=>{for(let j=0;j<n;j++) g.advancePlay(1/60);};
      const weapon=n=>{for(let j=0;j<n;j++) w.update(.01);};
      const nextRow=(selector,dir=13)=>{
        for(let n=0;n<18 && !document.activeElement.matches(selector);n++) tap(dir);
        check(document.activeElement.matches(selector),'navigate '+selector);
      };
      tick();
      check(pad.active && pad.index===2 && !i.touch.enabled && !i.fallback && !controller.locks &&
        $('help-keys').textContent.includes('RT') && !g.ui.$('hint').textContent.includes('Tab') &&
        g.rescue.relay.userData.label==='Y','first press and hints');
      check([...document.querySelectorAll('#inv .k')].map(el=>el.textContent).join('')==='←→','throw hints');
      const start=p.body.pos.clone();
      tick([10],[0,-1,0,0]); frames(8);
      check(p.sprinting && start.distanceTo(p.body.pos)>.1,'move and sprint');
      tick();frames(6);
      tap(1);frames(1);
      check(p.crouching && !p.sprinting,'crouch');
      tap(1);tap(0);frames(2);
      check(!p.crouching && !p.body.onGround,'jump');
      frames(60);
      tick([3]); check(i.down('KeyE'),'hold interact'); tick();
      check(!i.down('KeyE'),'release interact');
      const yaws=[];
      for(const hz of [20,30,60,90,120,144,240]) {
        const yaw=p.yaw;
        for(let j=0;j<hz;j++) {
          tick([],[0,0,.75,0],1000/hz);
          p.update(1/hz);
        }
        yaws.push(yaw-p.yaw);
      }
      tick();
      check(yaws[0]>.9 && Math.max(...yaws)-Math.min(...yaws)<1e-6,'consistent yaw');
      const look=()=>{
        const pitch=p.pitch;
        tick([],[0,0,0,.75]);p.update(.02);tick();
        return pitch-p.pitch;
      };
      const hip=look();
      i.invertY=true; const reverse=look(); i.invertY=false;
      i.aimScale=.5;
      tick([6]);weapon(45);
      const aimed=look();
      check(hip>0 && reverse<0 && aimed>0 && aimed<=hip*.51,'ADS multiplier and invert');
      i.aimScale=1;
      w.reset();
      w.inv.ar.mag=1;w.inv.ar.reserve=0;
      for(let j=0;j<100;j++) {tick([7]);weapon(1);}
      check(w.current==='pistol' && w.inv.pistol.mag===15 && !i.fire,'backup blocks held RT');
      tick();tick([7]);weapon(4);tick();
      check(w.inv.pistol.mag===14,'fresh RT');
      tap(2);check(w.reloading,'reload');
      w.reset();
      tap(13);weapon(60);check(w.current==='knife','D-pad knife');
      tap(11);weapon(60);check(w.current==='ar','quick switch');
      tap(4);weapon(60);check(w.current==='pistol','previous weapon');
      tap(5);weapon(60);check(w.current==='ar','next weapon');
      w.select('frag');weapon(60);tick([6]);tick([2,6]);tick([2,6]);
      check(w.softThrow && i.ads && !w.reloading,'X changes arc once under LT');
      tick();tap(2);check(!w.softThrow,'X restores regular throw');
      for(let j=0;j<110;j++) {tick([7]);weapon(1);}
      check(w.current==='ar' && !w.frags && !i.fire && w.inv.ar.mag===30,'throw consumes held RT');
      tick();tick([7]);weapon(1);tick();
      check(w.inv.ar.mag===29,'fresh RT after throw');
      w.reset();
      tap(14);check(w.pendingThrow?.type==='frag' && !w.tossSoft,'quick frag');
      w.reset();tap(15);check(w.pendingThrow?.type==='smoke','quick smoke');
      w.reset();

      tick([7,8]);g.ui.update(0);tick([7]);
      check(i.down('Tab') && !i.fire && !$('help').classList.contains('hidden'),'map trigger guard');
      if(!$('guide-switch').hidden) {
        tap(2);check(g.routeGuide.cacheRoute,'track manifest');
        tap(2);check(!g.routeGuide.cacheRoute,'return to route');
      }
      const supplyRoll=g.loot.roll;
      const dropSpot=g.map.nav.nodes.find(q=>q.y===0 && p.body.pos.distanceTo(q)>8);
      for(const kind of ['ammo','cash']) {
        g.loot.roll=()=>kind;g.loot.drop(dropSpot.x,dropSpot.y,dropSpot.z);
      }
      g.loot.roll=supplyRoll;
      g.ui.helpKey='';g.ui.update(0);tick();
      nextRow('#map-supplies button:enabled');
      if(document.activeElement.dataset.supply!=='ammo') tap(14);
      tap(0);g.ui.update(0);tick();
      check(g.loot.pinned?.type==='ammo' && document.activeElement.dataset.supply==='ammo','pad select ammunition');
      tap(15);tap(0);g.ui.update(0);tick();
      check(g.loot.pinned?.type==='cash' && !g.routeGuide.cacheRoute,'pad select cash');
      tap(0);g.ui.update(0);tick();
      check(!g.loot.pinned && document.activeElement.dataset.supply==='cash','pad clear supply');
      g.loot.reset();
      tick([1,7],[0,1,1,0]);tick([7],[0,1,1,0]);
      check(!i.fire && !i.down('Tab') && !pad.forward && !pad.turn,'route exit neutral');
      tick();g.ui.update(0);
      p.cash=9000;
      tap(12);check(g.state==='shop' && $('shop-close').textContent.includes('B'),'open shop');
      const s=g.ui.showcase;
      tick([],[0,0,1,0],40);
      check(s.manual>0 && $('pv-hint').textContent.includes('R3') && p.cash===9000,'shop right stick');
      const angle=s.manual;
      tick([],[0,0,.1,1],40);
      check(s.manual===angle,'vertical scroll preserves angle');
      tap(11);check(s.manual==null && p.cash===9000,'shop R3 reset');
      nextRow('[data-item=sniper]');tap(0);
      check(w.inv.sniper.owned && p.cash<9000,'shop purchase');
      tick([],[0,0,-1,0],40);
      check(s.manual!=null,'inspect purchase');
      const balance=p.cash;
      tap(15);check(document.activeElement===g.ui.shopItems.frag,'right to adjacent item');
      check(s.manual==null && $('pv-desc').textContent.includes('←'),'new selection and throw hint');
      tap(13);check(document.activeElement===g.ui.shopItems.pistol,'down to next pair');
      tap(0);tap(0);
      check(w.isFull('pistol') && p.cash===balance-150,'one refill charge');
      tick([1,7]);tick([7]);
      check(g.state==='playing' && !controller.locks && !i.fire && !i.firePressed,'shop return');
      tick();

      tap(9);
      nextRow('#set-sens');tap(15);
      check(Math.abs(g.sensK-1.05)<1e-6,'sensitivity increase');
      tap(14);tap(14);check(Math.abs(g.sensK-.95)<1e-6,'sensitivity decrease');
      tap(0);check(g.sensK===1,'sensitivity reset');
      nextRow('#stick-measure');
      const sticks=pad.sticks,rest=[.2,.15,.21,0];
      const zones=()=>[sticks.zones.move,sticks.zones.look].join('/');
      check(!sticks.root.hidden && zones()==='17/15','stick defaults');
      tick([0],rest);
      for(let j=0;j<=20;j++) tick([],rest,50);
      check(sticks.status==='adjusted' && zones()==='28/24','independent radial calibration');
      const saved=localStorage.getItem('midnight-port.stickZones');
      tick([0],rest);tick([],rest);tick([],[.24,.15,-.21,0]);
      check(sticks.status==='retry' && saved===localStorage.getItem('midnight-port.stickZones'),'reject moving stick');
      tap(1);tick([],rest);
      check(g.state==='playing' && !pad.turn && !pad.pitch && !pad.strafe && !pad.forward,'drift stopped');
      tick([],[0,-1,1,0]);check(pad.turn===3.8 && pad.forward===1,'full deflection');
      tick();tap(9);nextRow('#stick-measure');
      tick([0],rest);tick([],rest);
      controller.slots[2]=null;tick();
      check(!sticks.sample && sticks.root.hidden && document.activeElement===$('btn-resume') &&
        localStorage.getItem('midnight-port.stickZones')===saved,'disconnect during calibration');
      controller.slots[2]=controller.pad;
      window.dispatchEvent(new Event('gamepadconnected'));tick();tap(13);
      nextRow('#stick-look');tap(15);
      check(zones()==='28/25' && $('stick-look-val').textContent==='25%','right dead zone');
      tap(0);check(zones()==='28/15','reset one stick');
      nextRow('#stick-measure',12);tap(15);tap(0);
      check(zones()==='17/15','reset both sticks');
      nextRow('#lang-pause button');tap(15);tap(0);
      check(document.documentElement.lang==='en' && $('pause-note').textContent.includes('D-pad'),'English hints');
      nextRow('#set-ads button');tap(15);tap(0);
      check(pad.aimToggle && !i.adsToggle && localStorage.getItem('midnight-port.padAimToggle')==='1','independent aim');
      const c=g.ui.reticle;
      check(c.pattern==='dynamic' && c.cross==='#eef3f8' && c.weight==='normal','invalid reticle fallback');
      nextRow('#set-pattern button');tap(15);tap(0);
      nextRow('#set-weight button');tap(15);tap(0);
      check(c.pattern==='fixed' && c.weight==='bold','reticle options');
      tap(1);tap(6);check(i.ads,'toggle aim');tap(4);check(!i.ads,'swap clears aim');

      tick([7]);window.dispatchEvent(new Event('blur'));tick([0,7]);
      check(g.state==='paused' && !i.fire && !i.ads && !i.firePressed,'blur releases');
      window.dispatchEvent(new Event('focus'));tick([0,7]);tick([0,7]);
      check(g.state==='paused' && !i.fire,'focus ignores held buttons');
      tick();tap(1);tick([7]);
      check(g.state==='playing' && i.fire,'resume');
      controller.slots[2]=null;tick();
      check(g.state==='paused' && !i.fire && !pad.active && i.touch.enabled &&
        document.documentElement.classList.contains('left-fire') && $('pause-note').textContent.includes('disconnected'),'disconnect');
      controller.slots[2]=controller.pad;
      window.dispatchEvent(new Event('gamepadconnected'));tick();tap(1);
      check(g.state==='playing' && pad.active && !i.touch.enabled,'reconnect');
      tick([7]);
      window.dispatchEvent(new Event('gamepadconnected'));
      document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW',bubbles:true}));tick([7]);
      check(i.down('KeyW') && !i.fire && !pad.active && g.keyLabel('KeyE')==='E','keyboard handoff');
      document.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyW',bubbles:true}));
      tick();tap(9);
      $('pause-note').dispatchEvent(new PointerEvent('pointerdown',{pointerType:'touch',bubbles:true}));
      check(!pad.active && i.touch.enabled && document.documentElement.classList.contains('touch-mode'),'touch restored');
      tap(1);
      w.reset();
      const savedPitch=p.pitch;p.pitch=1.45;
      tick([7]);frames(9);tick();p.pitch=savedPitch;
      const from=g.player.body.pos;
      g.grenades.spawn('frag',from.x,from.y+1.6,from.z,0,4,-6);
      frames(45);
      const attacker=g.enemies.list[0];
      for(const zone of ['legs','body'])
        g.player.takeDamage(2,'bullet',attacker.body.pos,attacker.name,'AK-47',attacker,{zone,dx:0,dz:1});
      g.finish();tick();
      check(g.state==='dead' && !$('btn-review').hidden,'result');
      tap(2);
      check(!$('end-board').hidden && $('end-board').querySelector('[data-opponent="0"]'),'contact log');
      tap(13);
      const slot=document.activeElement.dataset.opponent;
      check(slot!=null,'focus replay in log');
      tap(0);
      check(g.state==='replay' && !g.replay.playing && g.replay.selected?.opponent===Number(slot),'jump to contact');
      g.replay.update(now,'low');
      const at=g.replay.offset;
      check(!$('replay-cycle').hidden && g.replay.recent.zone==='body','coincident events');
      tick([6,5]);tick();g.replay.update(now,'low');
      check(g.replay.offset===at && g.replay.recent.zone==='legs' &&
        $('replay-detail').textContent.includes(g.translate('review.legs')),'next contact at same instant');
      tick([6,4]);tick();g.replay.update(now,'low');
      check(g.replay.offset===at && g.replay.recent.zone==='body','previous contact at same instant');
      tap(1);
      check(g.state==='dead' && document.activeElement.dataset.opponent===slot,'return to contact');
      tap(2);check($('end-board').hidden && document.activeElement===$('btn-board'),'close log');
      tap(0);check(g.state==='dead' && !$('end-board').hidden,'reopen log without starting a round');
      tap(2);
      tap(3);
      check(g.state==='replay' && !$('replay-pad').hidden && !g.replay.playing,'reduced motion replay');
      tap(13);check(g.replay.orbit.shooter===0 && g.replay.orbit.enabled,'attacker view');
      tap(11);check(g.replay.orbit.shooter===0,'reset attacker view');
      tap(13);check(!g.replay.orbit.enabled,'return to own view');
      tap(7);check(g.replay.orbit.throws && $('replay-flight').getAttribute('aria-pressed')==='true','flight camera');
      tick([],[0,0,1,-1]);tick();tap(11);
      check(g.replay.orbit.throws && !g.replay.orbit.yaw && !g.replay.orbit.pitch,'reset flight camera');
      tap(7);check(!g.replay.orbit.enabled,'leave flight camera');
      g.replay.seek(0);
      tick([6,2]);tick();g.replay.update(now,'low');
      const shot=g.replay.world.shot;
      check(shot && g.replay.orbit.inspect && !g.replay.playing && g.replay.speed===1 &&
        $('replay-shots').title.includes('LT+X'),'inspect without changing playback rate');
      tap(5);g.replay.update(now,'low');
      check(g.replay.world.shot.number===shot.number+1,'next shot');
      tap(14);g.replay.update(now,'low');
      check(g.replay.world.shot===shot,'previous shot');
      tick([6,2]);tick();g.replay.update(now,'low');
      check(!g.replay.orbit.inspect && !g.replay.world.shot && g.replay.speed===1,'leave shots');
      g.replay.seek(0);
      tap(0);check(g.replay.playing,'play');tap(0);
      tap(15);tap(2);tap(3);tick([],[0,0,1,-1]);
      check(g.replay.orbit.enabled && !!g.replay.orbit.yaw && g.replay.speed===.5 && g.replay.offset===.5,'follow and seek');
      tick();tap(11);tick([14,6]);tick();
      check(!g.replay.orbit.yaw && g.replay.offset===.45,'reset and fine seek');
      tap(1);tap(1);
      check(g.state==='menu','return to lobby');
      nextRow('.modes button');tap(15);tap(0);
      check(g.signalMode,'mode');
      tap(13);tap(15);tap(0);
      await Promise.all([...g.loading.values()]);
      check(g.map.key==='souk' && !g.pendingSite,'map load');
      tap(13);tap(15);tap(15);tap(0);
      check(g.faction==='t','side');
      nextRow('.modes button');tap(14);tap(0);
      tap(9);tap(8);g.ui.update(0);tick();
      nextRow('#guide-options button');tap(15);tap(0);g.ui.update(0);tick();
      check(g.rescue.preferred && document.activeElement.getAttribute('aria-pressed')==='true','route destination');
      tap(1);tap(9);nextRow('#btn-retry');tap(15);tap(0);
      check(g.state==='menu','exit from pause');
      nextRow('.modes button');tap(15);tap(0);
      tap(9);
      const previous=g.signal.follow;tick([3]);tick([3]);
      check(g.signal.follow!==previous,'one order per press');
      tick();tap(8);g.ui.update(0);tick();
      const initial=w.current;
      tick([4]);tick([4]);g.ui.update(0);tick();
      check(g.signal.scout?.slot===1 && document.activeElement.dataset.dispatch==='1' &&
        document.activeElement.textContent.includes('LB'),'one detour per LB');
      tick([2]);tick([2]);tick();g.ui.update(0);
      check(g.signal.ahead && g.signal.follow!==previous && !w.reloading,'advance once on held X');
      tap(5);g.ui.update(0);tick();
      check(g.signal.scout?.slot===2 && document.activeElement.dataset.dispatch==='2' &&
        document.activeElement.textContent.includes('RB') && g.signal.ahead,'switch scout and preserve route');
      tap(0);g.ui.update(0);tick();
      check(!g.signal.scout && document.activeElement.dataset.dispatch==='2' && w.current===initial,'A recalls without changing weapon or focus');
      tap(15);check(document.activeElement.dataset.dispatch==='1','wrap around squad orders');
      tap(13);check(document.activeElement===$('guide-switch'),'down to personal route');
      tap(15);check(document.activeElement===$('guide-flank'),'right to sheltered route');
      tick([3]);tick([3]);g.ui.update(0);tick();
      check(g.signal.viaCover && g.signal.ahead && g.signal.follow!==previous &&
        $('guide-flank').textContent.includes('Y') && !g.signal.scout,'one route change on held Y');
      tap(0);g.ui.update(0);tick();
      check(g.signal.ahead && !g.signal.viaCover && w.current===initial,'A selects the direct path');
      tap(2);g.ui.update(0);
      check(!g.signal.ahead && $('guide-self').hidden,'restore active beacon');
      tap(8);
      check(g.state==='playing' && !i.down('Tab') && !controller.locks,'no pointer lock');
      frames(55);g.signal.round.winner='draw';g.finish();tick();
      tap(2);tap(13);
      check(document.activeElement.dataset.ally==='1','focus teammate');
      tap(0);
      check(g.state==='replay' && g.replay.orbit.ally===1,'teammate camera');
      tick([10]);tick([10]);tick();
      check(g.replay.orbit.ally===2 && $('replay-ally').querySelector('kbd').textContent==='L3','cycle once');
      tick([],[0,0,1,-1]);tick();tap(11);
      check(g.replay.orbit.ally===2 && !g.replay.orbit.pitch && !g.replay.orbit.yaw,'reset teammate camera');
      tap(10);check(!g.replay.orbit.enabled,'personal view');
      tap(1);check(document.activeElement.dataset.ally==='1','return to first teammate');
      tap(13);check(document.activeElement.dataset.ally==='2','second teammate');
      tap(2);tap(1);
      check(g.state==='menu','exit squad results');
      g.setMode('rescue');await g.setSite('pier');g.start();tick();
      const mapPress=b=>{tick([b]);g.ui.update(0);tick();g.ui.update(0);tick();};
      const ramp=id=>g.rescue.ramp===id && document.activeElement.dataset.destination===String(id) &&
        document.activeElement.getAttribute('aria-pressed')==='true';
      const mapStart=g.time;
      mapPress(8);check(ramp(0),'automatic customs route');
      mapPress(15);mapPress(0);check(ramp(8),'west ramp');
      mapPress(2);check(g.rescue.atCache && g.rescue.ramp===8,'keep west during detour');
      mapPress(2);check(!g.rescue.atCache && ramp(8),'focus west after detour');
      mapPress(15);mapPress(0);check(ramp(9),'east ramp');
      mapPress(15);check(document.activeElement===$('guide-switch'),'manifest on the same row');
      mapPress(14);mapPress(0);check(ramp(0),'clear ramp');
      mapPress(1);check(!i.down('Tab') && !i.fire && g.time===mapStart,'close customs map');
      g.pause();g.toMenu();
      g.setMode('classic');g.start();tick();
      const [one,two,...clearedActors]=g.enemies.list;
      for(const actor of clearedActors) actor.alive=false;
      one.body.pos.set(-34,0,18);two.body.pos.set(47,0,-27);g.search.update(0);
      const area=id=>g.search.preferred===id && document.activeElement.dataset.destination===String(id) &&
        document.activeElement.getAttribute('aria-pressed')==='true';
      mapPress(8);check(area(0),'automatic classic search');
      mapPress(15);mapPress(0);check(area(1),'pin first search area');
      mapPress(15);mapPress(0);check(area(2),'change search area');
      mapPress(15);check(document.activeElement===$('guide-switch'),'reach manifest beside search choices');
      mapPress(0);check(g.search.cacheRoute && g.search.preferred===2,'remember search during detour');
      mapPress(2);check(!g.search.cacheRoute && area(2),'return to second search area');
      mapPress(0);check(area(0),'clear classic search with A');
      mapPress(1);check(!i.down('Tab') && !i.fire && w.current==='ar','close search without firing');
      g.pause();g.toMenu();
      g.setMode('range');g.start();tick();frames(10);
      tick([7]);frames(2);tick();frames(10);
      w.select('pistol');frames(32);
      for(let frame=0;frame<18;frame++) {
        const round=g.range.round, t=round.targets[round.active],x=t.x-p.eye.x,z=t.z-p.eye.z;
        p.yaw=Math.atan2(-x,-z);
        p.pitch=Math.atan2(t.y-p.eye.y,Math.hypot(x,z));
        frames(1);
      }
      tick([7]);frames(2);tick();frames(18);
      g.step(.04,g.range.round.remaining+.01);tick();
      nextRow('[data-split="0"]',12);
      tap(15);tap(15);tap(0);
      check(g.state==='replay' && !g.replay.playing && g.replay.offset===10,'open five-second split');
      tap(1);
      check(g.state==='won' && document.activeElement.dataset.split==='2','return to split');
      tap(2);
      check(g.range.samples.length===2 && !$('end-board').hidden,'practice report');
      nextRow('.shot-filters button');tap(15);tap(0);
      check($('end-board').querySelector('[data-gun=pistol]').getAttribute('aria-pressed')==='true','weapon filter');
      tap(14);tap(14);
      check(document.activeElement.matches('.shot-zoom:enabled'),'focus single shot');
      tap(0);
      check(document.activeElement.getAttribute('aria-pressed')==='true','zoom practice shot');
      tap(15);tap(15);
      tap(13);
      check(document.activeElement.matches('.shot-review:enabled'),'review focused shot');
      tap(0);
      check(g.state==='replay' && g.replay.selected?.shot===1,'open practice clip');
      check($('replay-shots').hidden,'practice has its own shot controls');
      tap(1);
      check(g.state==='won' && document.activeElement.matches('.shot-review[data-shot="1"]'),'return to practice shot');
      check($('end-board').querySelector('.shot-zoom').getAttribute('aria-pressed')==='true','restore practice zoom');
      tap(13);
      const step=document.activeElement;
      check(step.matches('[data-aim-step]') && step.max>1,'focus practice trail');
      const dir=+step.value>0?14:15, firstStep=+step.value;
      tap(dir);
      const aimAt=g.range.selection.aimTime;
      check(Math.abs(+step.value-firstStep)===1 && g.range.selection.shot===1,'scrub practice aim');
      tap(0);
      check(g.state==='replay' && !g.replay.playing && Math.abs(g.replay.offset-aimAt)<1e-7,'open practice sight');
      tap(1);
      check(g.state==='won' && document.activeElement.matches('[data-aim-step]') &&
        g.range.selection.aimTime===aimAt,'return to sight');
      tap(dir===14?15:14);
      check(+document.activeElement.value===firstStep,'reverse aim step');
      tap(2);tap(1);
      check(g.state==='menu' && !g.range.selection,'leave practice');
      nextRow('#range-drills button');tap(15);tap(0);
      check(g.throwDrill && $('start-keys').textContent.includes('LT'),'choose throwing');
      tap(9);tick();frames(4);
      tap(6);tap(2);frames(1);
      g.grenades.guide.update(g);
      check(g.state==='playing' && w.softThrow && g.grenades.guide.mesh.visible,'preview short throw');
      tap(4);tap(5);tap(7);frames(4);
      check(g.range.round.attempt?.soft && w.current==='frag','start soft throw');
      frames(165);
      check(g.range.samples.length===1 && g.range.samples[0].soft,'finish soft throw');
      g.finish();tick();tap(2);
      nextRow('.shot-review');tap(0);
      check(g.state==='replay' && g.replay.throws.picked?.flight.shot===0,'follow practice throw');
      tap(1);tap(13);
      check(document.activeElement.matches('[data-flight-mark]'),'focus flight time');
      tap(15);
      const stop=document.activeElement.dataset.flightMark;
      tap(0);
      check(g.state==='replay' && !g.replay.playing && g.replay.orbit.throws &&
        g.replay.flightMark===Number(stop),'inspect practice bounce');
      tap(1);
      check(document.activeElement.dataset.flightMark===stop,'return to practice bounce');
      tap(2);tap(1);
      check(g.state==='menu' && g.throwDrill,'leave throwing');
      check($('pad-feedback').hidden,'no motor controls on an unsupported device');
      controller.slots[2]=null;tick();
      const pulses=[],stops=[];
      controller.pad.vibrationActuator={
        effects:['dual-rumble'],
        playEffect(kind,effect) {
          pulses.push({kind,...effect});
          // Leave completion pending to exercise preemption and reset.
          return new Promise(()=>{});
        },
        reset(){stops.push(pulses.length);},
      };
      controller.slots[2]=controller.pad;
      window.dispatchEvent(new Event('gamepadconnected'));tick();tap(13);
      g.setDrill('shoot');g.start();
      const display=(buttons=[],ms=50)=>{
        controller.set(buttons);g.frame(now+=ms);
      };
      display();display([7]);display();
      check(g.stats.shots===1 && !pulses.length && !stops.length && !pad.feedback.hidden,'vibration defaults off');
      tap(9);nextRow('#set-rumble button');tap(15);tap(0);
      check(pulses.length===1 && pulses[0].kind==='dual-rumble' && pad.rumble.level==='light','preview light vibration');
      tap(15);tap(0);
      check(pulses[1].weakMagnitude>pulses[0].weakMagnitude && localStorage.getItem('midnight-port.rumble')==='normal','save normal vibration');
      tap(1);display();display([7],140);display();
      check(pulses.length===3 && g.stats.shots>=2 && pulses.at(-1).duration===41,'one rifle pulse for a slow frame');
      w.inv.ar.mag=0;display([7]);display();
      check(pulses.length===3,'empty rifle stays quiet');
      g.pause();g.toMenu();g.setMode('classic');g.start();display();
      const wound=()=>p.takeDamage(20,'bullet',null,'test','test');
      p.shield=1;wound();display();
      check(pulses.length===3,'protected player stays quiet');
      p.shield=0;p.armor=100;wound();display([7]);
      const plated=pulses.at(-1);
      check(plated.duration===57 && pulses.length===4,'armor pulse wins over rifle');
      p.armor=0;wound();display([],100);
      check(pulses.length===5 && pulses.at(-1).strongMagnitude>plated.strongMagnitude,'unarmored damage');
      tap(8);
      check(stops.at(-1)===5 && !pad.rumble.current,'map stops vibration');
      tap(8);tick();
      g.pause();g.toMenu();g.setMode('range');g.setDrill('throw');g.start();display();
      display([2]);display([7]);display();
      check(pulses.length===5 && w.pendingThrow,'wind-up stays quiet');
      display();
      check(pulses.length===6 && pulses.at(-1).duration===28,'soft throw pulse at release');
      window.dispatchEvent(new Event('blur'));
      check(g.state==='paused' && stops.at(-1)===6 && !pad.rumble.current,'blur stops vibration');
      window.dispatchEvent(new Event('focus'));tick();tick();nextRow('#set-rumble button');tap(0);
      check(pulses.length===7,'test current strength');
      controller.slots[2]=null;tick();
      check(stops.at(-1)===7 && pad.feedback.hidden && document.activeElement===$('btn-resume'),'disconnect stops motor and returns focus');
      return {checks,turn:yaws[0]};
    });
    // A controller can still be pressed from opening the game. Neither
    // confirm nor Menu may activate the default button on the first poll.
    await page.evaluate(()=>sessionStorage.setItem('heldAtBoot','1'));
    await page.reload();
    await page.waitForFunction(()=>window.MIDNIGHT_PORT?.input?.pad.state.raw,null,{timeout:75000});
    assert.ok(await page.evaluate(async()=>{
      const g=MIDNIGHT_PORT;
      await new Promise(requestAnimationFrame);
      if(g.state!=='menu' || g.input.pad.active) return false;
      controller.set();
      return true;
    }),'held controls ignored on startup');
    await page.waitForFunction(()=>!MIDNIGHT_PORT.input.pad.state.raw);
    await page.evaluate(()=>controller.set([0]));
    await page.waitForFunction(()=>MIDNIGHT_PORT.state==='playing');
    result.checks.push('confirm after release on startup');
    assert.deepEqual(errors,[]);
    return result;
  } finally {await page.close();}
}
