import assert from 'node:assert/strict';

export async function checkSupplyModels(page) {
  const result=await page.evaluate(async()=>{
    const T=await import('three'),g=MIDNIGHT_PORT, {loot,world,camera,weapons}=g;
    const {models,roll}=loot;
    const p=camera.position.clone(),q=camera.quaternion.clone(),ads=weapons.ads;
    const scoped=weapons.isScoped,checks=[];
    const check=(v,name)=>{if(!v) throw Error('Field supplies · '+name);checks.push(name);};
    const face=()=>models.faceCamera(g,loot.items);
    const drop=(type,x,z)=>{loot.roll=()=>type;loot.drop(x,0,z);};
    const transform=new T.Matrix4(), [a,b,c]=Object.keys(models.cases);
    try {
      g.world=new world.constructor();
      g.world.addBox(-20,-1,-20,20,0,20,{ground:true});
      weapons.ads=0;weapons.isScoped=false;
      camera.position.set(0,1.64,6);
      for(let i=0;i<17;i++) drop([a,b,c][i%3],1.8+(i%3),-(i/3|0));
      const solids=Object.values(models.cases);
      check(models.shadow.count===17 && models.beam.count===17 && solids.reduce((n,m)=>n+m.count,0)===17,'largest wave');
      for (const low of [true,false,true]) {
        models.setLowDetail(low);
        const {mesh,full,simple}=models.shapes[0];
        check(mesh.geometry===(low?simple:full) && simple.attributes.position.count<full.attributes.position.count,'model detail');
        mesh.getMatrixAt(0,transform);
        check(loot.items[0].pose.elements.every((n,i)=>Math.abs(n-transform.elements[i])<1e-6),'same positions');
      }
      camera.lookAt(0,1,0);face();
      check(models.labels.every(m=>m.visible && m.count>0),'visible labels');
      weapons.ads=1;face();
      check(!models.beam.visible && models.labels.every(m=>!m.visible),'clear sights');
      weapons.ads=0;loot.reset();drop('ammo',0,0);
      camera.lookAt(0,.82,0);face();
      check(!models.icons.ammo.visible,'clear reticle');
      camera.lookAt(2,1,0);face();
      check(models.icons.ammo.visible,'off axis');
      g.grenades.clouds.push({x:0,cy:1,z:3,r:1.6});
      try {face();check(!models.icons.ammo.visible,'smoke');}
      finally {g.grenades.clouds.pop();}
      g.world.addBox(-2,0,2.9,2,3,3.1);
      face();check(!models.icons.ammo.visible,'wall');
      loot.reset();
      check([...models.labels,...models.solids].every(m=>!m.visible && !m.count),'clear batches');
      return checks;
    } finally {
      loot.reset();loot.roll=roll;g.world=world;
      weapons.ads=ads;weapons.isScoped=scoped;camera.position.copy(p);camera.quaternion.copy(q);
      camera.updateMatrixWorld();g.sceneQuality();
    }
  });
  return result;
}

export async function checkFieldSupplies(page) {
  return page.evaluate(()=>{
    const g=MIDNIGHT_PORT,{loot,player:p,weapons:w,ui,mode,sound,input}=g;
    const {init,ready}=sound,{fallback}=input,{roll}=loot;
    const choice=ui.shopSel, checks=[];
    const check=(ok,name)=>{if(!ok) throw Error('Supplies · '+name);checks.push(name);};
    const empty=()=>{
      w.reset();p.cash=0;
      for(const id of ['ar','pistol']) w.inv[id].mag=w.inv[id].reserve=0;
    };
    const box=(type,x,y,z)=>{
      loot.roll=()=>type;
      loot.drop(x,y,z);
      return loot.items.at(-1);
    };
    const position=p.body.pos;
    try {
      sound.init=()=>{};sound.ready=false;input.fallback=true;
      g.setMode('classic');g.beginLevel(1,'new');g.state='playing';
      empty();
      w.backup();ui.update(0);
      check(ui.el.weapon.textContent.includes(g.translate('slot.knife')) && ui.el.msg.textContent.includes('$300'),'empty field');
      const spot=g.map.nav.nodes.find(a=>a.y===0 && g.world.bodyFree(a.x,a.y,a.z,.36,1.8));
      position.copy(spot);
      const armor=box('armor',spot.x,spot.y,spot.z);
      p.armor=100;loot.update(.01);
      const cases=loot.models.cases.armor;
      check(loot.items.includes(armor) && cases.visible && cases.count===1 && !loot.target(),'leave spare armor');
      p.armor=70;loot.update(.01);
      check(p.armor===100 && !cases.visible && !cases.count && !loot.items.length,'collect damaged armor');
      const ammo=box('ammo',spot.x,spot.y,spot.z);
      position.y+=3;
      loot.update(.01);w.backup();ui.update(0);
      check(loot.target()===ammo && !w.inv.ar.reserve && ui.el.weapon.textContent.includes('↓3 m'),'ammo below');
      position.y-=6;ui.update(0);
      check(ui.el.weapon.textContent.includes('↑3 m'),'ammo above');
      position.copy(spot);position.z+=65;
      const cash=box('cash',spot.x,spot.y,spot.z);
      const markers=[], sheet=ui.$('route-sheet');
      loot.plot({clip:{c:188,range:164},project:()=>({x:700,y:188}),pin:(...args)=>markers.push(args)});
      check(markers.length===1 && markers[0][0]===ammo && markers[0][4],'remote focus only');
      ui.drawRadar();
      input.keys.add('Tab');ui.update(0);
      check(!ui.$('map-supplies').hidden && sheet.clientWidth && Object.values(loot.icons).every(i=>i.clientWidth>0),'tactical map key');
      input.release();ui.update(0);
      p.cash=150;check(!loot.target(),'affordable shop takes over');
      p.cash=0;position.copy(spot);loot.update(.01);
      check(w.inv.ar.reserve===60 && w.inv.pistol.reserve===30 && p.cash===cash.cash && !loot.target(),'ammo and cash');
      for(let i=0;i<350;i++) w.update(.01);
      ui.update(0);
      check(w.inv.ar.mag===30 && !w.reloading && !ui.el.msg.classList.contains('on'),'automatic reload clears empty notice');
      empty();
      // Find a real corner on the current site. The guided meters must
      // follow the same bends on Tab and the radar after restoring a checkpoint.
      const {world,map}=g;
      const start=position.clone();
      let guide;
      for(const q of map.nav.nodes) {
        if(q.y!==0 || world.walkableLink(start,q,.36,1.8) || !world.bodyFree(q.x,q.y,q.z,.36,1.8)) continue;
        loot.reset();box('ammo',q.x,q.y,q.z);
        guide=loot.guide();
        if(guide.path.length>1 && position.distanceTo(guide.path[0])>2) break;
      }
      check(guide?.path.length>1,'route around cover');
      const saved=loot.snapshot();
      loot.reset({cleared:[1],supplies:saved});
      const restored=loot.guide();
      check(restored && restored.item!==guide.item && restored.path.length===guide.path.length,'restored guidance');
      let from=start,metres=0;
      for(const next of restored.path) {
        check(world.walkableLink(from,next,.36,1.8),'clear route segment');
        metres+=Math.hypot(from.x-next.x,from.y-next.y,from.z-next.z);
        from=next;
      }
      const hint=ui.restockHint();
      check(hint.includes(Math.ceil(metres)+' m') && ui.restockHint(true)===g.translate('msg.supplyRoute'),'walking distance');
      const lines=[];
      loot.plotRoute({player:position,route:(...args)=>lines.push(args)});
      check(lines.length===1 && lines[0][0]===restored.path && lines[0][1]==='#fff' &&
        lines[0][2]===position && lines[0][3],'white dotted route from player');
      position.y+=1.4;
      check(loot.guide()===restored && ui.restockHint()===hint,'steady in midair');
      position.copy(start);
      input.keys.add('Tab');ui.update(0);
      check(ui.$('map-supplies').querySelector('[data-supply="ammo"].guided') && sheet.clientWidth,'route key');
      input.release();ui.update(0);
      const turn=restored.path[0];
      position.copy(turn);
      check(loot.guide().path[0]!==turn,'clear passed turn');
      position.copy(from);loot.update();
      check(!loot.guide() && w.inv.ar.reserve && !loot.items.length,'end of route pickup');
      position.copy(start);
      const key=(n,opts={})=>{
        for(const event of ['keydown','keyup']) document.dispatchEvent(new KeyboardEvent(event,
          {code:'Digit'+n,cancelable:true,bubbles:true,...opts}));
        ui.update(0);
      };
      w.reset();p.cash=900;p.armor=50;
      const field=ui.$('field-guide');
      const far=box('ammo',from.x,from.y,from.z);
      const funds=box('cash',from.x,from.y,from.z);
      const plates=box('armor',from.x,from.y,from.z);
      const original=g.time,weapon=w.current;
      input.keys.add('Tab');ui.update(0);
      key(5,{ctrlKey:true});key(6,{repeat:true});
      check(!loot.target(),'ignore shortcuts with modifiers and repeat');
      for(const [i,it] of [far,funds,plates].entries()) {
        key(5+i);
        check(loot.target()===it && loot.pinned===it &&
          ui.$('map-supplies').querySelector('[aria-pressed=true]')?.dataset.supply===it.type &&
          ui.$('supply-notice').textContent.includes(loot.range(loot.guide())),'select '+it.type);
      }
      check(g.time===original && w.current===weapon && !w.pending && !w.pendingThrow,'no map side effects');
      check(ui.$('supply-notice').textContent.includes('+50') && p.armor===50,'armor preview only');
      key(6);check(ui.$('supply-notice').textContent.includes('+$'+funds.cash) && p.cash===900,'cash preview only');
      w.give('ar');w.give('pistol');
      key(5);check(ui.$('supply-notice').textContent.includes('→ $150'),'full reserve sale');
      input.release();ui.update(0);
      w.inv.ar.reserve-=12;w.inv.pistol.reserve-=7;
      input.keys.add('Tab');ui.update(0);
      check(ui.$('supply-notice').textContent.includes('+19'),'reopen recalculates available room');
      key(7);
      key(7);check(!loot.target(),'clear by type');
      key(7);input.release();ui.update(0);ui.drawRadar();
      check(!field.hidden && field.querySelector('canvas').dataset.kind==='armor' &&
        field.textContent===loot.range(loot.guide()),'manual radar guide');
      // Stand over three stacked cases without collecting them. The
      // position dot stays under the player but all icons remain legible.
      position.copy(from);
      ui.drawRadar();
      const center=ui.el.radar.width/2;
      const labels=[far,funds,plates].map(item=>ui.radarLabels.get(item));
      check(labels.every(q=>q && q.x===center && q.y===center &&
        Math.hypot(q.dx,q.dy)>=q.radius+18-1e-6),'case bearings and player clearance');
      check(labels[2].pin.selected && labels.every((q,i)=>labels.slice(0,i).every(o=>
        Math.hypot(q.dx-o.dx,q.dy-o.dy)>=q.radius+o.radius+3-1e-6)),'separate stacked cases');
      position.copy(start);
      p.armor=100;ui.drawRadar();
      check(!loot.pinned && !loot.target() && field.hidden && loot.items.includes(plates),'full armor clears route only');
      input.keys.add('Tab');ui.update(0);key(7);
      check(!loot.pinned && ui.$('map-supplies').querySelector('[data-supply="armor"]').disabled,'full armor disabled');
      key(6);input.release();ui.update(0);
      const savedCash=p.cash;
      const closer=box('cash',start.x,start.y,start.z);
      check(loot.target()===funds,'keep selected case when closer one drops');
      loot.update();
      check(loot.target()===funds && p.cash===savedCash+closer.cash,'collect on the way');
      empty();ui.drawRadar();
      check(!loot.pinned && loot.target()===far && field.hidden,'automatic route takes priority');
      input.keys.add('Tab');ui.update(0);key(6);
      check(loot.target()===far && !loot.pinned,'keep emergency guidance');
      p.cash=150;key(6);
      check(loot.pinned===funds,'select again when affordable');
      input.release();position.copy(from);loot.update();ui.update(0);
      check(!loot.pinned && !loot.target() && loot.items.length===1,'collect selected case');
      loot.reset();position.copy(start);
      empty();w.select('knife');for(let i=0;i<50;i++) w.update(.01);
      p.cash=150;g.openShop();
      check(ui.shopSel==='pistol','affordable supply with knife drawn');
      g.closeShop();g.state='paused';g.toMenu();

      g.setMode('signal');g.beginLevel(1,'new');g.state='playing';
      const m=g.signal, tick=m.squad.update;
      try {
        m.squad.update=()=>{};
        empty();p.shield=0;p.body.onGround=true;position.copy(m.point);
        m.tick(3.1);ui.update(0);
        check(m.round.rewardIn===2 && !p.cash && ui.el.weapon.textContent.includes('$150'),'signal reward hint');
        const e=g.enemies.list[0];
        e.shield=0;e.body.onGround=true;e.body.pos.copy(m.point);m.tick(1);
        check(m.round.rewardIn===2 && m.round.owner==='contested','contested pauses reward');
        e.body.pos.x+=9;m.tick(1.9);ui.update(0);
        check(p.cash===150 && m.rewards===1 && ui.el.weapon.textContent===g.translate('hud.restock'),'exact payout and shop hint');
        g.openShop();check(g.buy('pistol') && !p.cash && w.isFull('pistol'),'use earned cash');
        g.closeShop();
      } finally {m.squad.update=tick;}
      return checks;
    } finally {
      loot.roll=roll;input.release();g.state='paused';g.toMenu();ui.shopSel=choice;g.setMode(mode);
      sound.init=init;sound.ready=ready;input.fallback=fallback;
    }
  });
}

export async function checkSidearmShop(page) {
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,{player:p,weapons:w,input,ui,mode,sound}=g;
    const {init,ready}=sound, fallback=input.fallback,choice=ui.shopSel;
    const checks=[];
    const check=(ok,name)=>{if(!ok) throw Error('Shop · '+name);checks.push(name);};
    const item=ui.shopItems.pistol;
    const key=(code,opts={})=>{for(const type of ['keydown','keyup']) document.dispatchEvent(new KeyboardEvent(type,{code,cancelable:true,bubbles:true,...opts}));};
    const step=()=>{for(let n=0;n<50;n++) w.update(.01);ui.update(0);};
    const empty=()=>{w.reset();for(const id of ['ar','pistol']) w.inv[id].mag=w.inv[id].reserve=0;};
    try {
      input.fallback=true;sound.init=()=>{};sound.ready=false;
      g.setMode('classic');g.start();empty();
      p.cash=149;
      key('KeyB');const at=g.time;
      ui.shopItems.armor.focus();key('Tab',{shiftKey:true});
      check(document.activeElement===ui.$('shop-close') && ui.el.hud.inert,'reverse tab stays in shop');
      key('Tab');
      check(document.activeElement===ui.shopItems.armor,'tab wraps');
      key('Digit6');
      check(document.activeElement===item,'shortcut moves focus');
      check(g.state==='shop' && p.cash===149 && w.dry('pistol') && item.classList.contains('poor') && ui.$('shop-note').textContent.includes('1'),'decline');
      check(!g.buy('kill') && p.cash===149,'only stock');
      key('Escape');p.cash=150;key('KeyB');
      check(ui.shopSel==='pistol' && item.classList.contains('sel') && ui.showcase.current==='pistol','affordable fallback');
      check(ui.$('pv-desc').textContent.includes('75') && ui.$('pv-desc').textContent.includes('15'),'preview');
      key('Digit6',{ctrlKey:true});key('Digit6',{repeat:true});
      check(p.cash===150 && w.dry('pistol'),'no purchase on modifier or repeat');
      key('Digit6');
      check(p.cash===0 && w.inv.pistol.mag===15 && w.inv.pistol.reserve===75 && item.classList.contains('full'),'number key');
      p.cash=750;item.click();
      check(p.cash===750 && !g.buy('pistol') && at===g.time,'no duplicate charge');
      key('KeyB');step();
      check(document.activeElement===g.canvas && !ui.el.hud.inert,'return focus');
      check(g.state==='playing' && w.current==='pistol' && !w.pending && !w.boltHold && w.inv.pistol.mag===15,'draw stocked pistol');
      w.inv.pistol.mag=2;w.reload();step();
      check(w.reloading,'started reload');
      g.openShop();item.focus();ui.$('pv-buy').click();
      check(!w.reloading && !w.boltK && w.isFull('pistol') && p.cash===600,'buy while reloading');
      g.closeShop();step();
      check(w.inv.pistol.mag===15 && w.inv.pistol.reserve===75 && !ui.el.cross.classList.contains('loading'),'no stalled reload');
      empty();g.openShop();
      check(ui.shopSel==='ar','can afford rifle');
      item.click();g.closeShop();w.select('knife');step();
      check(w.current==='knife' && !w.pending && !w.autoSelect,'manual override');
      w.reset();p.cash=300;g.openShop();item.click();g.closeShop();step();
      check(w.current==='ar' && w.isFull('pistol') && p.cash===150,'keep loaded rifle');
      return checks;
    } finally {
      g.state='paused';g.toMenu();ui.hide('shop');ui.shopSel=choice;g.setMode(mode);
      input.fallback=fallback;sound.init=init;sound.ready=ready;
    }
  });
  return result;
}

export async function checkBackup(page){
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT, w=g.weapons, i=g.input, previous=g.mode;
    g.setMode('classic'); g.beginLevel(1,'new'); g.state='playing';
    g.player.update(0);
    const advance=n=>{for(let k=0;k<n;k++) w.update(.01);};
    const trigger=()=>{i.fire=i.firePressed=true; advance(1);};
    const empty=(id,mag=0)=>Object.assign(w.inv[id],{owned:true,mag,reserve:0});
    const reset=()=>{i.release(); w.reset();};
    const checks={};

    empty('ar',1); trigger(); advance(80);
    checks.sidearm=w.current==='pistol' && !w.pending && !w.boltHold && !w.boltK && !i.fire;
    checks.noExtraShot=w.inv.pistol.mag===15;
    trigger();
    checks.freshClick=w.inv.pistol.mag===14;
    reset(); empty('ar',1); trigger(); advance(10); w.select('knife'); advance(90);
    checks.manual=w.current==='knife' && !w.pending;
    reset(); empty('ar',1); trigger(); i.fire=false; advance(10); w.addAmmo(); advance(300);
    checks.pickup=w.current==='ar' && w.inv.ar.mag===30;
    reset(); empty('ar',1); trigger(); advance(10); w.addAmmo(); advance(300);
    checks.held=w.current==='ar' && w.inv.ar.mag>0 && w.inv.ar.mag<30;
    reset(); empty('ar',1); empty('sniper',3); w.prevWeapon='sniper'; trigger(); advance(85);
    checks.previous=w.current==='sniper' && w.inv.sniper.mag===3;
    reset(); empty('ar'); empty('pistol'); trigger(); advance(100); g.ui.update(.01);
    checks.empty=w.current==='ar' && !w.pending && w.frags===1 && w.smokes===1 &&
      document.querySelector('#weapon-name').classList.contains('dry');
    w.give('ar'); g.ui.update(.01);
    checks.restock=!document.querySelector('#weapon-name').classList.contains('dry') && !w.boltHold;
    reset(); empty('pistol'); w.cycle(-1); advance(40);
    checks.cycle=w.current==='knife';
    reset(); empty('ar',1); empty('pistol'); w.inv.pistol.reserve=15; trigger(); advance(350);
    checks.reserve=w.current==='pistol' && w.inv.pistol.mag===15 && !w.boltHold;

    reset(); w.give('sniper'); advance(85);
    checks.purchase=w.current==='sniper' && w.prevWeapon==='ar';
    for(const id of ['ar','pistol','knife']) {
      reset(); w.give('sniper'); w.select(id); advance(90);
      checks['choose_'+id]=w.current===id && !w.autoSelect && !w.pending;
    }
    reset(); w.select('pistol'); advance(7);
    const lowered=w.drawK;
    w.select('knife'); advance(1);
    checks.continuous=w.drawK<lowered && w.drawK>lowered-.08;
    advance(50);
    checks.lastEquipped=w.prevWeapon==='ar' && w.current==='knife';
    w.quickSwitch(); advance(50);
    checks.quick=w.current==='ar' && w.prevWeapon==='knife';

    reset(); w.select('knife'); advance(6);
    const before=w.drawK;
    w.quickSwitch(); advance(1);
    checks.reverse=w.drawK>before && w.drawK<before+.05;
    advance(12);
    checks.cancelled=w.current==='ar' && !w.pending && w.prevWeapon==='pistol';

    reset(); w.throwNade('frag'); w.select('pistol'); advance(8);
    w.select('ar'); advance(70);
    checks.keepAfterThrow=!w.frags && w.current==='ar' && !w.pending && !w.afterThrow;
    reset(); w.throwNade('smoke'); w.cycle(-1); w.cycle(-1); advance(70);
    checks.scrollAfterThrow=!w.smokes && w.current==='knife' && !w.pending;

    for(const type of ['frag','smoke']) {
      reset(); w.select(type); advance(45);
      trigger(); advance(120);
      checks['return_'+type]=w.current==='ar' && !w.count(type) && !i.fire && w.inv.ar.mag===30;
      i.fire=false; trigger();
      checks['fresh_'+type]=w.inv.ar.mag===29;
    }
    reset(); w.frags=2; w.select('frag'); advance(45);
    trigger(); w.select('ar'); advance(120);
    checks.manualReturn=w.current==='ar' && w.frags===1 && !i.fire && w.inv.ar.mag===30;
    reset(); empty('ar'); w.select('smoke'); advance(45);
    trigger(); advance(120);
    checks.dryReturn=w.current==='pistol' && !i.fire && w.inv.pistol.mag===15;
    reset(); w.throwNade('frag'); trigger(); advance(90);
    checks.quickFire=w.current==='ar' && i.fire && w.inv.ar.mag<30;

    reset(); empty('ar',1); trigger(); advance(5);
    const spent=w.snapshot();
    reset(); w.restore(spent);
    checks.restoredShot=w.current==='pistol' && w.prevWeapon==='ar' && w.lastGun==='pistol' &&
      !w.pending && !w.emptyShot && !w.inv.ar.mag && w.inv.pistol.mag===15;
    w.restore(spent,true);
    checks.resupplied=w.current==='ar' && w.inv.ar.mag===30 && !spent.inv.ar.mag;

    reset(); w.select('pistol'); advance(45); w.select('smoke'); advance(45);
    trigger(); advance(16);
    const thrown=w.snapshot();
    checks.inFlight=!thrown.smokes && thrown.current==='smoke' && w.pending==='pistol';
    reset(); w.restore(thrown);
    checks.restoredThrow=w.current==='pistol' && w.prevWeapon==='smoke' && !w.pending &&
      !w.pendingThrow && w.throwT<0 && !w.smokes;

    // Firing and holstering a scoped weapon must neither lock the rifle
    // nor allow skipping the sniper interval by swapping back.
    reset(); empty('sniper',3); w.current='sniper'; w.resetTransient();
    trigger(); i.fire=false; w.select('ar'); advance(40);
    checks.independent=w.cool===0;
    trigger(); i.fire=false; w.select('sniper'); advance(40);
    checks.retained=w.cool>.3 && w.cool<.5 && w.inv.ar.mag===29;
    trigger(); i.fire=false; advance(10);
    checks.noBypass=w.inv.sniper.mag===2;
    reset(); g.state='paused'; g.toMenu();
    g.setMode('rescue');
    for(const quick of [false,true]) {
      g.beginLevel(1,'new'); g.state='playing';
      if(quick) w.throwNade('smoke');
      else {
        w.select('smoke'); advance(45);
        i.fire=i.firePressed=true;
      }
      const start=g.arrival;
      g.step(.01);
      checks[quick?'quickOpening':'throwOpening']=start>0 && g.arrival<=0 && w.pendingThrow?.type==='smoke';
      g.state='paused'; g.toMenu();
    }
    g.setMode(previous);
    return checks;
  });
  for(const [key,value] of Object.entries(result)) assert.equal(value,true,key+' '+JSON.stringify(result));
  return result;
}
