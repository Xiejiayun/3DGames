import assert from 'node:assert/strict';

// Chromium drives actual touch contacts so pointer capture, overlays and
// release-on-interrupt are tested together with the game's input bindings.
export async function checkTouch(page) {
  const initial = page.viewportSize(), cdp = await page.context().newCDPSession(page);
  const enable = enabled => cdp.send('Emulation.setTouchEmulationEnabled', {enabled,maxTouchPoints:5});
  const send = (type,...touchPoints) => cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const center = async (selector,id=1) => {
    const el = page.locator(selector);
    await el.scrollIntoViewIfNeeded();
    const box = await el.boundingBox();
    assert.ok(box, selector);
    return {id,x:box.x+box.width/2,y:box.y+box.height/2};
  };
  const tap = async selector => {
    await send('touchStart',await center(selector));
    await send('touchEnd');
  };
  const checkBearings = async () => {
    const overlap=await page.evaluate(()=>{
      const {ui,time,player}=MIDNIGHT_PORT;
      const controls=[...document.querySelectorAll('#touch-controls [data-pad],#squad-order,#objective,#vitals,#loadout,#radar-wrap')]
        .filter(el=>el.offsetWidth).map(el=>[el.id||el.dataset.pad,el.getBoundingClientRect()]);
      const hit={kind:'hurt',time,bearing:0,level:1,value:40};
      try {
        for(let deg=0;deg<360;deg+=10) {
          hit.bearing=deg*Math.PI/180;
          ui.incoming.draw(time,0,[hit]);
          const a=ui.el.dirs.querySelector('.dd i').getBoundingClientRect();
          if(!a.width || !a.height) return 'Missing elevation cue';
          for(const [id,b] of controls)
            if(a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top)
              return id+' at '+deg+'° on '+innerWidth+'×'+innerHeight;
        }
      } finally { ui.incoming.draw(time,player.yaw); }
      return null;
    });
    assert.equal(overlap,null);
  };
  try {
    await enable(true);
    await page.setViewportSize({width:844,height:390});
    await tap('[data-mode="rescue"]');
    await tap('[data-site="souk"]');
    await page.waitForFunction(()=>MIDNIGHT_PORT.map.key==='souk');
    await tap('#btn-deploy');
    await page.waitForFunction(()=>MIDNIGHT_PORT.state==='playing' && MIDNIGHT_PORT.input.touch.enabled);
    await checkBearings();
    const start = await page.evaluate(()=>MIDNIGHT_PORT.player.yaw);
    const stick = await center('#touch-stick'), shoot = await center('[data-pad="action"]',2);
    const slow = {...stick,y:stick.y-16}, fast = {...stick,y:stick.y-42};
    await tap('[data-pad="duck"]');
    await send('touchStart',fast);
    const at=await page.evaluate(()=>MIDNIGHT_PORT.time);
    await page.waitForFunction(t=>MIDNIGHT_PORT.time-t>.65,at);
    const quiet=await page.evaluate(()=>{
      const {player:p,input:{touch}}=MIDNIGHT_PORT;
      return [touch.forward>.89,p.speed>1 && p.speed<=3.21,p.crouching,!p.sprinting,
        !p.noiseLevel(),touch.duck.getAttribute('aria-pressed')==='true',
        touch.stick.classList.contains('quiet'),!touch.stick.classList.contains('sprint')];
    });
    assert.ok(quiet.every(Boolean),'full deflection should keep crouch active and silent '+quiet);
    await send('touchEnd');
    await tap('[data-pad="duck"]');
    await page.waitForFunction(()=>!MIDNIGHT_PORT.player.crouching && MIDNIGHT_PORT.player.speed<.5);
    await send('touchStart',slow);
    await page.waitForFunction(()=>MIDNIGHT_PORT.player.speed>1);
    const walk = await page.evaluate(()=>MIDNIGHT_PORT.player.speed);
    assert.ok(walk<3.2,'light stick movement must stay slow');
    await send('touchMove',fast);
    await page.waitForFunction(()=>MIDNIGHT_PORT.player.sprinting);
    assert.equal(await page.locator('[data-pad="duck"]').getAttribute('aria-pressed'),'false');
    assert.ok(await page.locator('#touch-stick.sprint').count());
    await send('touchStart',fast,shoot);
    await send('touchMove',fast,{...shoot,x:shoot.x-40});
    await page.waitForFunction(yaw=>{
      const g=MIDNIGHT_PORT;
      return g.stats.shots>0 && Math.abs(g.player.yaw-yaw)>.04 && g.player.moving;
    },start);
    assert.equal(await page.locator('#touch-stick.sprint').count(),0,'shooting stops the sprint indicator');
    await send('touchCancel');
    await page.waitForFunction(()=>!MIDNIGHT_PORT.input.touch.contacts.size && !MIDNIGHT_PORT.input.fire && !MIDNIGHT_PORT.player.moving);
    const toggleAim=await center('[data-pad="aim"]');
    await send('touchStart',toggleAim);
    await page.waitForFunction(()=>MIDNIGHT_PORT.weapons.ads>.6);
    // A slow correction and a reversal in the same batch must match
    // the individual samples, including a drag from the toggle button.
    const beforeDrag=await page.evaluate(()=>{
      const g=MIDNIGHT_PORT,i=g.input,pad=i.touch;
      const [id,contact]=[...pad.contacts][0];
      const saved=[i.mdx,i.mdy,pad.fine];
      const samples=[14,24,26,26.5,27,26,22,14].map((x,j)=>({
        pointerId:id,clientX:contact.x-x,clientY:contact.y+j*.3,timeStamp:contact.at+(j+1)*8,
      }));
      function turn(batch) {
        pad.contacts.set(id,{...contact});
        i.mdx=i.mdy=0;pad.fine=true;
        if(batch) pad.move({...samples.at(-1),getCoalescedEvents:()=>samples});
        else for(const e of samples) pad.move(e);
        return [i.mdx,i.mdy];
      }
      try {
        const [x,y]=turn(false),[u,v]=turn(true);
        if(!x || Math.hypot(x-u,y-v)>1e-7) throw Error('touch aim changed in a batch');
      } finally {
        pad.contacts.set(id,contact);
        [i.mdx,i.mdy,pad.fine]=saved;
      }
      return g.player.yaw;
    });
    await send('touchMove',{...toggleAim,x:toggleAim.x-38});
    await page.waitForFunction(start=>Math.abs(MIDNIGHT_PORT.player.yaw-start)>.04,beforeDrag);
    await send('touchEnd');
    assert.ok(await page.evaluate(()=>{
      const i=MIDNIGHT_PORT.input;
      return i.ads && !i.touch.contacts.size && i.touch.aim.getAttribute('aria-pressed')==='true';
    }));
    // Revoking capture before the first move need not produce a loss event.
    const cancelled=await page.evaluate(()=>{
      document.addEventListener('pointerdown',e=>e.target.releasePointerCapture(e.pointerId),{once:true});
      return MIDNIGHT_PORT.stats.shots;
    });
    await send('touchStart',shoot);
    await page.waitForFunction(()=>!MIDNIGHT_PORT.input.touch.contacts.size);
    assert.ok(await page.evaluate(n=>{
      const g=MIDNIGHT_PORT,i=g.input;
      return !i.fire && !i.firePressed && i.ads && g.stats.shots===n;
    },cancelled));
    await send('touchEnd');
    await tap('[data-pad="reload"]');
    assert.equal(await page.evaluate(()=>MIDNIGHT_PORT.input.ads || document.querySelector('[data-pad="aim"]').classList.contains('pressed')),false);
    await tap('[data-pad="map"]');
    await page.locator('#help').waitFor({state:'visible'});
    const frozen = await page.evaluate(()=>MIDNIGHT_PORT.time);
    const mapSized=()=>page.waitForFunction(()=>{
      const el=document.querySelector('#route-sheet'), g=MIDNIGHT_PORT;
      const scale=Math.min(el.clientWidth/el.width,el.clientHeight/el.height);
      const ruler=20*g.map.mapScale*el.width*scale/g.map.mapCanvas.width;
      return Math.abs(document.querySelector('#map-scale').getBoundingClientRect().width-ruler)<1;
    });
    const checkSheet=async()=>{
      await mapSized();
      const layout=await page.evaluate(()=>{
        const g=MIDNIGHT_PORT, el=document.querySelector('#route-sheet'), ctx=el.getContext('2d');
        const scale=Math.min(el.clientWidth/el.width,el.clientHeight/el.height);
        const draw=ctx.fillText, sizes=[];
        ctx.fillText=function(text,...args) {
          if(text==='1' || text==='2') sizes.push(parseFloat(ctx.font.match(/[\d.]+px/)[0])*ctx.getTransform().d*scale);
          return draw.call(this,text,...args);
        };
        try {g.rescue.sheet(el);} finally {delete ctx.fillText;}
        const panel=document.querySelector('.help-panel');
        return {sizes,overflow:panel.scrollWidth-panel.clientWidth,
          clear:panel.getBoundingClientRect().bottom<=document.querySelector('.help-foot').getBoundingClientRect().top+1};
      });
      assert.ok(layout.clear && layout.overflow<2 && layout.sizes.length===2 && Math.min(...layout.sizes)>=12,JSON.stringify(layout));
    };
    await checkSheet();
    const pin=await page.locator('#route-sheet').evaluate(canvas=>{
      const rect=canvas.getBoundingClientRect(), m=MIDNIGHT_PORT.rescue.sheetPins.find(p=>p.id===2);
      const k=Math.min(rect.width/canvas.width,rect.height/canvas.height);
      return {x:rect.x+rect.width/2+(m.x-canvas.width/2)*k,y:rect.y+rect.height/2+(m.y-canvas.height/2)*k,id:1};
    });
    await send('touchStart',pin); await send('touchEnd');
    await page.locator('[data-destination="2"][aria-pressed="true"]').waitFor();
    await tap('[data-destination="1"]');
    await page.waitForFunction(()=>MIDNIGHT_PORT.rescue.preferred===MIDNIGHT_PORT.rescue.targets[0].pin);
    await tap('#guide-switch');
    await page.waitForFunction(()=>MIDNIGHT_PORT.rescue.atCache);
    await page.setViewportSize({width:390,height:844});
    await checkSheet();
    assert.equal(await page.evaluate(()=>MIDNIGHT_PORT.time),frozen);
    await tap('#guide-switch');
    await page.waitForFunction(()=>MIDNIGHT_PORT.rescue.focus===MIDNIGHT_PORT.rescue.targets[0].pin);
    await page.evaluate(()=>{
      const g=MIDNIGHT_PORT,{loot,map}=g, roll=loot.roll;
      const node=map.nav.nodes.find(n=>n.y===0 && Math.abs(n.x)<24 && Math.abs(n.z)<24);
      try {
        loot.roll=()=>'cash';loot.drop(node.x,node.y,node.z);
        g.ui.helpKey='';
      } finally {loot.roll=roll;}
    });
    await page.locator('[data-supply="cash"]:enabled').waitFor();
    await tap('[data-supply="cash"]');
    await page.locator('[data-supply="cash"][aria-pressed=true]').waitFor();
    await page.locator('#route-sheet').scrollIntoViewIfNeeded();
    const supplyPin=await page.locator('#route-sheet').evaluate(canvas=>{
      const rect=canvas.getBoundingClientRect(),m=MIDNIGHT_PORT.rescue.sheetPins.find(p=>p.supply);
      const k=Math.min(rect.width/canvas.width,rect.height/canvas.height);
      return {x:rect.x+rect.width/2+(m.x-canvas.width/2)*k,y:rect.y+rect.height/2+(m.y-canvas.height/2)*k,id:1};
    });
    await send('touchStart',supplyPin);await send('touchEnd');
    await page.locator('[data-supply="cash"][aria-pressed=false]').waitFor();
    await send('touchStart',supplyPin);await send('touchEnd');
    await page.locator('[data-supply="cash"][aria-pressed=true]').waitFor();
    assert.ok(await page.evaluate(t=>{
      const g=MIDNIGHT_PORT;
      return g.time===t && g.loot.pinned===g.loot.items[0] && g.rescue.preferred===g.rescue.targets[0].pin;
    },frozen));
    await tap('#touch-back');
    await page.waitForFunction(t=>MIDNIGHT_PORT.time>t,frozen);
    await page.locator('#field-guide').waitFor({state:'visible'});
    await page.evaluate(()=>MIDNIGHT_PORT.loot.reset());
    await page.locator('#field-guide').waitFor({state:'hidden'});
    const swap = await center('[data-pad="next"]');
    await send('touchStart',swap);
    await page.locator('#slots.picking').waitFor({state:'visible'});
    await send('touchMove',await center('[data-slot="pistol"]'));
    await send('touchEnd');
    await page.waitForFunction(()=>MIDNIGHT_PORT.weapons.current==='pistol');
    await send('touchStart',swap);
    await page.locator('#slots.picking').waitFor({state:'visible'});
    await send('touchMove',await center('[data-slot="smoke"]'));
    await send('touchCancel');
    await page.locator('#slots').waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>MIDNIGHT_PORT.weapons.pending),null);
    await tap('[data-pad="next"]');
    await page.waitForFunction(()=>MIDNIGHT_PORT.weapons.current==='ar');
    await send('touchStart',swap);
    await page.locator('#slots.picking').waitFor({state:'visible'});
    await send('touchMove',await center('[data-slot="smoke"]'));
    await send('touchEnd');
    await page.waitForFunction(()=>MIDNIGHT_PORT.weapons.current==='smoke' && !MIDNIGHT_PORT.weapons.pending);
    await tap('[data-pad="aim"]');
    await page.waitForFunction(()=>MIDNIGHT_PORT.grenades.guide.mesh.visible);
    assert.equal(await page.evaluate(()=>MIDNIGHT_PORT.weapons.smokes),1);
    await tap('[data-pad="reload"]');
    await page.waitForFunction(()=>{
      const g=MIDNIGHT_PORT;
      return g.weapons.softThrow && g.input.touch.reloadButton.textContent===g.translate('throw.long');
    });
    assert.equal(await page.evaluate(()=>MIDNIGHT_PORT.grenades.guide.mesh.visible && MIDNIGHT_PORT.input.ads),true);
    await tap('[data-pad="reload"]');
    await page.waitForFunction(()=>!MIDNIGHT_PORT.weapons.softThrow);
    await tap('[data-pad="aim"]');
    await page.waitForFunction(()=>!MIDNIGHT_PORT.grenades.guide.mesh.visible);
    // Keep the same finger down through the automatic rifle draw.
    const priorShots=await page.evaluate(()=>MIDNIGHT_PORT.stats.shots);
    await send('touchStart',await center('[data-pad="action"]'));
    await page.waitForFunction(()=>{
      const w=MIDNIGHT_PORT.weapons;
      return !w.smokes && w.current==='ar' && !w.pending && w.throwT<0;
    });
    assert.ok(await page.evaluate(before=>{
      const g=MIDNIGHT_PORT;
      return !g.input.fire && g.stats.shots===before && g.input.touch.contacts.size===1;
    },priorShots),'throw held through weapon change');
    await send('touchEnd');
    const cash = await page.evaluate(()=>MIDNIGHT_PORT.player.cash);
    await tap('[data-pad="shop"]');
    await page.locator('#shop').waitFor({state:'visible'});
    assert.equal(await page.evaluate(()=>MIDNIGHT_PORT.player.cash),cash,'tap through the shop overlay');
    const shop=await page.evaluate(()=>{
      const g=MIDNIGHT_PORT, close=g.ui.$('shop-close'), body=document.querySelector('.shop-body');
      const before=close.getBoundingClientRect(), panel=body.getBoundingClientRect();
      const visible=Object.values(g.ui.shopItems).every(item=>{
        const b=item.getBoundingClientRect();
        return b.top>=panel.top && b.bottom<=panel.bottom && b.height>=44;
      });
      body.scrollTop=body.scrollHeight;
      const stable=close.getBoundingClientRect().top===before.top && before.height>=44;
      body.scrollTop=0;
      g.weapons.inv.pistol.reserve=0;
      return visible && stable;
    });
    assert.ok(shop,'touch shop buttons and pinned return');
    // Revoke capture before its first move. Some browsers omit
    // lostpointercapture here and still synthesize a click on release.
    const pistol=await center('[data-item="pistol"]');
    await send('touchStart',pistol);
    await page.evaluate(()=>{
      const c=MIDNIGHT_PORT.ui.inspection.contact;
      c.target.releasePointerCapture(c.id);
    });
    await send('touchEnd');
    assert.equal(await page.evaluate(()=>MIDNIGHT_PORT.player.cash),cash,'cancel before capture');
    await send('touchStart',pistol);
    await page.waitForFunction(()=>MIDNIGHT_PORT.ui.inspection.contact?.held);
    await send('touchEnd');
    await page.waitForFunction(()=>!MIDNIGHT_PORT.ui.showcase.needsThumbs);
    const preview=await center('#pv-stage');
    await send('touchStart',preview);
    await send('touchMove',{...preview,x:preview.x+55});
    await send('touchEnd');
    await page.waitForFunction(()=>MIDNIGHT_PORT.ui.showcase.manual!=null);
    assert.ok(await page.evaluate(cash=>{
      const {ui,player,weapons}=MIDNIGHT_PORT;
      return ui.shopSel==='pistol' && player.cash===cash && weapons.inv.pistol.reserve===0 && !ui.inspection.contact;
    },cash),'inspect without buying');
    await tap('#pv-stage');
    await page.waitForFunction(()=>MIDNIGHT_PORT.ui.showcase.manual==null);
    await tap('[data-item="pistol"]');
    await page.waitForFunction(()=>MIDNIGHT_PORT.weapons.isFull('pistol'));
    assert.equal(await page.evaluate(()=>MIDNIGHT_PORT.player.cash),cash-150);
    await tap('#shop-close');
    await page.waitForFunction(()=>MIDNIGHT_PORT.state==='playing');
    assert.equal(await page.evaluate(()=>MIDNIGHT_PORT.input.fire),false);
    // The smallest portrait and landscape windows used to place the
    // interaction label under a thumb control or below the screen.
    const shots=await page.evaluate(()=>{
      const g=MIDNIGHT_PORT;
      for(const e of g.enemies.list) e.alive=false;
      g.player.body.pos.copy(g.rescue.people[0].pos);
      g.player.body.vel.set(0,0,0);
      return g.stats.shots;
    });
    await page.locator('#interaction').waitFor({state:'visible'});
    for(const [width,height] of [[320,341],[384,300]]) {
      await page.setViewportSize({width,height});
      assert.ok(await page.evaluate(()=>{
        const prompt=document.getElementById('interaction'),r=prompt.getBoundingClientRect();
        const label=document.getElementById('action-short');
        return label.offsetWidth && label.scrollWidth<=label.clientWidth+1 &&
          r.width>=44 && r.height>=44 && r.bottom<=innerHeight &&
          prompt.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
      }),'compact rescue control at '+width+'x'+height);
    }
    await send('touchStart',await center('#interaction'));
    await page.waitForFunction(()=>MIDNIGHT_PORT.rescue.linked===1);
    await send('touchEnd');
    await page.waitForFunction(()=>!MIDNIGHT_PORT.input.touch.contacts.size);
    assert.ok(await page.evaluate(n=>!MIDNIGHT_PORT.input.down('KeyE') &&
      MIDNIGHT_PORT.stats.shots===n && MIDNIGHT_PORT.rescue.people[0].follow,shots));
    await page.setViewportSize({width:390,height:844});
    await tap('[data-pad="pause"]');
    await page.locator('#pause').waitFor({state:'visible'});
    await tap('#btn-menu');
    await page.locator('#start').waitFor({state:'visible'});
    await tap('[data-site="pier"]');
    await page.waitForFunction(()=>MIDNIGHT_PORT.map.key==='pier');
    // Put a supply on each ramp at the same coordinates in world
    // space. Tapping a route must not displace the adjacent supply pin.
    await tap('[data-suit="Ember"]');
    await tap('#btn-deploy');
    await page.waitForFunction(()=>MIDNIGHT_PORT.state==='playing' && MIDNIGHT_PORT.rescue.delivery);
    await tap('[data-pad="map"]');
    await page.locator('#guide-options [data-ramp]').first().waitFor();
    await page.evaluate(()=>{
      const g=MIDNIGHT_PORT,loot=g.loot,roll=loot.roll;
      try {
        loot.roll=()=>'cash';
        loot.drop(-34,2.4,-56);
        loot.drop(34,2.4,-56);
      } finally {loot.roll=roll;}
      g.ui.helpKey='';
    });
    await page.locator('[data-supply="cash"]:enabled').waitFor();
    await page.setViewportSize({width:510,height:288});
    await mapSized();
    const routeAndCash=id=>page.evaluate(id=>{
      const g=MIDNIGHT_PORT,c=document.querySelector('#route-sheet'),panel=g.ui.helpPanel;
      panel.scrollTop=0;
      const r=c.getBoundingClientRect(),k=Math.min(r.width/c.width,r.height/c.height);
      const screen=q=>({x:r.x+r.width/2+(q.x-c.width/2)*k,y:r.y+r.height/2+(q.y-c.height/2)*k,id:1});
      const target=g.rescue.sheetPins.find(q=>q.id===id),cash=g.rescue.sheetPins.find(q=>q.supply===g.loot.items[0]);
      const visible=[...document.querySelectorAll('#guide-options button,#guide-switch')].every(b=>
        b.getBoundingClientRect().bottom<=panel.getBoundingClientRect().bottom+.5 && b.scrollWidth<=b.clientWidth+1);
      return {target:screen(target),cash:screen(cash),time:g.time,visible};
    },id);
    const pins=await routeAndCash(8);
    assert.ok(pins.visible && Math.hypot(pins.target.x-pins.cash.x,pins.target.y-pins.cash.y)>=24,'compact customs map '+JSON.stringify(pins));
    await send('touchStart',pins.target);await send('touchEnd');
    await page.locator('[data-destination="8"][aria-pressed=true]').waitFor();
    await send('touchStart',pins.cash);await send('touchEnd');
    await page.locator('[data-supply="cash"][aria-pressed=true]').waitFor();
    assert.ok(await page.evaluate(t=>MIDNIGHT_PORT.time===t && MIDNIGHT_PORT.rescue.ramp===8 &&
      MIDNIGHT_PORT.loot.pinned===MIDNIGHT_PORT.loot.items[0],pins.time));
    await tap('[data-destination="0"]');
    await page.waitForFunction(()=>MIDNIGHT_PORT.rescue.ramp===0);
    await tap('#touch-back');
    await page.setViewportSize({width:390,height:844});
    await tap('[data-pad="pause"]');
    await page.locator('#pause').waitFor({state:'visible'});
    await tap('#btn-menu');
    await page.locator('#start').waitFor({state:'visible'});
    await tap('[data-suit="Osprey"]');
    await tap('[data-mode="classic"]');
    await tap('#btn-deploy');
    await page.waitForFunction(()=>MIDNIGHT_PORT.state==='playing' && MIDNIGHT_PORT.mode==='classic');
    await tap('[data-pad="map"]');
    await page.locator('#help').waitFor({state:'visible'});
    await page.evaluate(()=>{
      const g=MIDNIGHT_PORT,[a,b,...others]=g.enemies.list,loot=g.loot,roll=loot.roll;
      for(const e of others) e.alive=false;
      a.body.pos.set(-34,0,18);b.body.pos.set(47,0,-27);
      g.search.update(0);
      const {x,y,z}=g.search.areas[1].centre;
      try { loot.roll=()=>'cash';loot.drop(x,y,z); } finally { loot.roll=roll; }
      g.ui.helpKey='';
    });
    await page.locator('[data-search][data-destination="2"]').waitFor();
    await page.setViewportSize({width:568,height:320});
    await mapSized();
    const pair=await routeAndCash(2);
    assert.ok(pair.visible && Math.hypot(pair.target.x-pair.cash.x,pair.target.y-pair.cash.y)>=24,
      'compact search map '+JSON.stringify(pair));
    await send('touchStart',pair.target);await send('touchEnd');
    await page.locator('[data-search][data-destination="2"][aria-pressed=true]').waitFor();
    await send('touchStart',pair.cash);await send('touchEnd');
    await page.locator('[data-supply="cash"][aria-pressed=true]').waitFor();
    assert.ok(await page.evaluate(t=>MIDNIGHT_PORT.time===t && MIDNIGHT_PORT.search.preferred===2 &&
      MIDNIGHT_PORT.loot.pinned===MIDNIGHT_PORT.loot.items[0],pair.time));
    await tap('[data-search][data-destination="2"]');
    await page.locator('[data-search][data-destination="0"][aria-pressed=true]').waitFor();
    await tap('#touch-back');
    await page.setViewportSize({width:390,height:844});
    await tap('[data-pad="pause"]');
    await page.locator('#pause').waitFor({state:'visible'});
    await tap('#btn-menu');
    await page.locator('#start').waitFor({state:'visible'});
    await tap('[data-mode="signal"]');
    await tap('#btn-deploy');
    await page.waitForFunction(()=>MIDNIGHT_PORT.signal.active && MIDNIGHT_PORT.state==='playing');
    await tap('#squad-order');
    await page.waitForFunction(()=>MIDNIGHT_PORT.signal.follow);
    await page.setViewportSize({width:667,height:375});
    await tap('#squad-order');
    await page.waitForFunction(()=>!MIDNIGHT_PORT.signal.follow);
    await tap('[data-pad="map"]');
    await page.locator('#guide-switch').waitFor({state:'visible'});
    const beacon=await page.locator('#route-sheet').evaluate(canvas=>{
      const rect=canvas.getBoundingClientRect(), next=MIDNIGHT_PORT.rescue.sheetPins.find(p=>p.ahead);
      const k=Math.min(rect.width/canvas.width,rect.height/canvas.height);
      return {x:rect.x+rect.width/2+(next.x-canvas.width/2)*k,y:rect.y+rect.height/2+(next.y-canvas.height/2)*k,id:1};
    });
    await send('touchStart',beacon);await send('touchEnd');
    await page.waitForFunction(()=>MIDNIGHT_PORT.signal.ahead && MIDNIGHT_PORT.signal.field.preview.visible);
    const mapTime=await page.evaluate(()=>MIDNIGHT_PORT.signal.round.elapsed);
    for(const [id,slot] of [[1,1],[2,2],[2,0]]) {
      await tap('[data-dispatch="'+id+'"]');
      await page.waitForFunction(slot=>(MIDNIGHT_PORT.signal.scout?.slot??0)===slot,slot);
    }
    assert.ok(await page.evaluate(t=>{
      const {signal,input}=MIDNIGHT_PORT;
      return signal.ahead && !signal.follow && !input.fire && signal.round.elapsed===t;
    },mapTime),'map orders affected the personal route or advanced combat');
    await tap('#guide-switch');
    await page.waitForFunction(()=>!MIDNIGHT_PORT.signal.ahead);
    await tap('#touch-back');
    await tap('[data-pad="pause"]');
    await page.locator('#pause').waitFor({state:'visible'});
    await tap('#set-ads [data-ads="0"]');
    assert.deepEqual(await page.evaluate(()=>{
      const i=MIDNIGHT_PORT.input;
      return [i.touch.aimToggle,i.adsToggle,localStorage.getItem('midnight-port.touchAimToggle')];
    }),[false,false,'0']);
    assert.ok(await page.locator('#fine-label').evaluate(label=>
      label.textContent===MIDNIGHT_PORT.translate('set.fineDrag') &&
      label.textContent!==MIDNIGHT_PORT.translate('set.fine')));
    for(const value of ['0','1']) {
      await tap('#set-fine [data-fine="'+value+'"]');
      assert.deepEqual(await page.evaluate(()=>[
        MIDNIGHT_PORT.input.touch.fine,localStorage.getItem('midnight-port.touchFine'),
        document.querySelector('#set-fine [aria-pressed=true]').dataset.fine,
      ]),[value==='1',value,value]);
    }
    await tap('#set-hand [data-hand="left"]');
    assert.deepEqual(await page.evaluate(()=>{
      const i=MIDNIGHT_PORT.input;
      return [i.touch.hand,localStorage.getItem('midnight-port.touchFire'),
        document.querySelector('#set-hand [aria-pressed=true]').dataset.hand];
    }),['left','left','left']);
    const pauseControls=await page.evaluate(()=>{
      const options=document.querySelector('#pause-options');
      const resume=document.querySelector('#btn-resume');
      const top=resume.getBoundingClientRect().top;
      options.scrollTop=options.scrollHeight;
      const rect=resume.getBoundingClientRect();
      const visible=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)===resume;
      const targets=[...options.querySelectorAll('button,input[type=range]')].filter(b=>b.getClientRects().length);
      const size=targets.every(b=>{
        const {width,height}=b.getBoundingClientRect();
        return width>=44 && height>=44;
      });
      return [options.scrollTop>0,visible,rect.top===top,size,document.querySelector('#hud').inert];
    });
    assert.deepEqual(pauseControls,[true,true,true,true,true]);
    await tap('#btn-resume');
    await page.waitForFunction(()=>MIDNIGHT_PORT.state==='playing');
    assert.equal(await page.locator('#hud').evaluate(el=>el.inert),false);
    const mirrored=await center('#touch-stick'), leftFire=await center('[data-pad="action"]',2);
    assert.ok(mirrored.x>500 && leftFire.x<100,'left fire button should mirror the thumb positions');
    const push={...mirrored,y:mirrored.y-38};
    await send('touchStart',push);
    await send('touchStart',push,leftFire);
    await page.waitForFunction(()=>MIDNIGHT_PORT.input.touch.forward>.8 && MIDNIGHT_PORT.input.fire);
    await page.setViewportSize({width:320,height:480});
    await page.waitForFunction(()=>{
      const i=MIDNIGHT_PORT.input;
      return !i.fire && !i.touch.contacts.size && !i.touch.forward && !i.firePressed;
    });
    await send('touchCancel');
    await checkBearings();
    await page.setViewportSize({width:384,height:300});
    await page.waitForFunction(()=>{
      const stick=document.getElementById('touch-stick').getBoundingClientRect();
      return document.querySelector('.touch-tools').getBoundingClientRect().bottom<stick.top;
    });
    await send('touchStart',await center('[data-pad="next"]'));
    await page.locator('#slots.picking').waitFor({state:'visible'});
    assert.ok(await page.evaluate(()=>{
      const slots=document.getElementById('slots').getBoundingClientRect();
      const tools=document.querySelector('.touch-tools').getBoundingClientRect();
      return slots.bottom<tools.top && !document.getElementById('objective').offsetHeight;
    }),'held picker leaves both thumbs clear');
    await send('touchMove',await center('[data-slot="pistol"]'));
    await send('touchEnd');
    await page.waitForFunction(()=>MIDNIGHT_PORT.weapons.current==='pistol');
    await page.locator('#objective').waitFor({state:'visible'});
    await page.setViewportSize({width:320,height:480});
    await tap('[data-pad="pause"]');
    await page.locator('#pause').waitFor({state:'visible'});
    assert.equal(await page.locator('#pause-options').evaluate(el=>el.scrollTop),0);
    await tap('#set-hand [data-hand="right"]');
    await page.setViewportSize({width:667,height:375});
    await tap('#btn-resume');
    await page.waitForFunction(()=>MIDNIGHT_PORT.state==='playing');
    const aim=await center('[data-pad="aim"]');
    const yaw=await page.evaluate(()=>MIDNIGHT_PORT.player.yaw);
    await send('touchStart',aim);
    await page.waitForFunction(()=>MIDNIGHT_PORT.weapons.ads>.9);
    await send('touchMove',{...aim,x:aim.x-38});
    await page.waitForFunction(start=>Math.abs(MIDNIGHT_PORT.player.yaw-start)>.05,yaw);
    await send('touchEnd');
    await page.waitForFunction(()=>MIDNIGHT_PORT.weapons.ads===0);
    await send('touchStart',aim);
    await send('touchCancel');
    assert.equal(await page.evaluate(()=>MIDNIGHT_PORT.input.ads || MIDNIGHT_PORT.input.touch.aim.classList.contains('pressed')),false);
    await tap('[data-pad="map"]');
    await page.locator('#help-board tbody tr.local').waitFor({state:'visible'});
    await tap('#touch-back');
    await page.evaluate(()=>{
      const g=MIDNIGHT_PORT;
      g.signal.round.held.home=60;
      g.signal.round.winner='home';
      g.finish();
    });
    await tap('#btn-board');
    for(const [width,height] of [[568,320],[320,568],[844,390]]) {
      await page.setViewportSize({width,height});
      assert.ok(await page.evaluate(()=>{
        const panel=document.querySelector('.end-panel'), board=document.querySelector('#end-board');
        const body=panel.querySelector('.end-body');
        const bounds=document.querySelector('#btn-board').getBoundingClientRect();
        body.scrollTop=body.scrollHeight;
        const fixed=bounds.top===document.querySelector('#btn-board').getBoundingClientRect().top;
        body.scrollTop=0;
        return !board.hidden && panel.scrollWidth<=panel.clientWidth+1 && panel.scrollHeight<=panel.clientHeight+1 &&
          fixed && bounds.height>=44 && body.scrollWidth<=body.clientWidth+1 &&
          bounds.bottom<=innerHeight && board.querySelectorAll('tbody tr').length===6 &&
          Array.from(board.querySelectorAll('th,td')).every(cell=>cell.scrollWidth<=cell.clientWidth+1);
      }), 'Team results at '+width+'x'+height);
    }
    await tap('#btn-board');
    await page.locator('.end-panel .stats').waitFor({state:'visible'});
    await tap('#btn-next');
    await page.waitForFunction(()=>MIDNIGHT_PORT.signal.active && MIDNIGHT_PORT.state==='playing');
    await tap('[data-pad="pause"]');
    await tap('#btn-menu');
    await page.locator('#start').waitFor({state:'visible'});
    await tap('[data-mode="range"]');
    await tap('[data-drill="throw"]');
    await tap('#btn-deploy');
    await page.waitForFunction(()=>MIDNIGHT_PORT.state==='playing' && MIDNIGHT_PORT.throwDrill);
    await page.locator('[data-pad="next"]').waitFor({state:'hidden'});
    await tap('[data-pad="reload"]');
    const arc=await center('[data-pad="aim"]');
    await send('touchStart',arc);
    await page.locator('#landing-guide').waitFor({state:'visible'});
    await send('touchStart',arc,await center('[data-pad="action"]',2));
    await send('touchEnd');
    await page.waitForFunction(()=>MIDNIGHT_PORT.range.samples.length===1);
    assert.ok(await page.evaluate(()=>MIDNIGHT_PORT.range.samples[0].soft && !MIDNIGHT_PORT.input.fire));
    await page.evaluate(()=>MIDNIGHT_PORT.finish());
    await tap('#btn-board');
    await tap('.shot-review');
    await page.waitForFunction(()=>MIDNIGHT_PORT.replay.throws?.picked?.flight.shot===0);
    await tap('#replay-back');
    await tap('.flight-profile canvas');
    await page.waitForFunction(()=>MIDNIGHT_PORT.replay.flightMark!=null &&
      !MIDNIGHT_PORT.replay.playing && MIDNIGHT_PORT.replay.throws?.picked?.flight.shot===0);
    await tap('#replay-back');
    await page.waitForFunction(()=>document.activeElement.matches('[data-flight-mark]'));
    await tap('#btn-end-menu');
    await tap('[data-drill="shoot"]');
    return {walk,quiet:true,multitouch:true,map:true,customs:true,search:true,destinations:true,escort:true,orders:true,throwGuide:true,dragAim:true,roster:true,mirrored:true,rotation:true,throwDrill:true};
  } finally {
    await enable(false);
    await cdp.detach();
    await page.setViewportSize(initial);
  }
}
