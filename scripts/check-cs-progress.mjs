import assert from 'node:assert/strict';

// Both tabs deploy from the same empty slot before saving. The run with
// the later write can still be retried in its tab and cannot clear the first.
async function checkSharedCheckpoints(pages) {
  await Promise.all(pages.map((page,id)=>page.evaluate(async id=>{
    const {CampaignProgress}=await import('./assets/cs/progress.js');
    const game={startIndex:0,faction:'t',difficulty:'normal',rescueMode:true,
      maps:[1,2,3],level:2,completed:1,medals:[2],stage:null,checkpoint:{cash:1200+id}};
    const p=window.testProgress=new CampaignProgress(game,{});
    p.begin();
    await p.slot.ready;
  },id)));
  const results=await Promise.all(pages.map(page=>page.evaluate(async()=>{
    const p=window.testProgress, saved=await p.save();
    return {saved,temporary:p.temporary,conflict:p.conflicted,cash:JSON.parse(p.source).checkpoint.cash};
  })));
  assert.deepEqual(results.map(r=>r.cash),[1200,1201]);
  assert.equal(results.filter(r=>r.saved).length,1);
  for (const row of results) {
    assert.equal(row.temporary,!row.saved);
    assert.equal(row.conflict,!row.saved);
  }
  const winner=results.findIndex(r=>r.saved);
  const old=pages[1-winner];
  await old.waitForFunction(cash=>{
    const p=window.testProgress;
    return JSON.parse(localStorage.getItem(p.key))?.checkpoint.cash===cash;
  },results[winner].cash);
  assert.deepEqual(await old.evaluate(async()=>{
    const p=window.testProgress;
    p.begin();
    p.game.level=3;
    const cleared=await p.save(true);
    return [cleared,p.temporary,JSON.parse(localStorage.getItem(p.key)).checkpoint.cash];
  }),[false,false,results[winner].cash]);
}

// Two renderers share IndexedDB but neither can write to Web Storage.
// Reloading an empty document also drops every in-memory copy.
export async function checkSharedRecords(browser,origin) {
  const context=await browser.newContext();
  try {
    await context.route('**/games/test-scores',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}));
    const pages=await Promise.all([context.newPage(),context.newPage()]);
    await Promise.all(pages.map(page=>page.goto(origin+'/games/test-scores')));
    const exercise=(page,id)=>page.evaluate(async id=>{
      const {CampaignRecords,SignalRecords}=await import('./assets/cs/record-store.js');
      const {RangeRecords}=await import('./assets/cs/range-pace.js');
      const full=()=>{throw Error('quota');};
      const s=new SignalRecords(full),c=new CampaignRecords(full),r=new RangeRecords(full);
      const books=[s,c,r],key='pier/t/easy';
      await Promise.all(books.map(book=>book.open()));
      if(id===null) return [s.values[key],c.values[key],r.snapshot(key),r.snapshot('throw/'+key)];
      s.finish(key,true,21+id);
      s.finish(key,true,8);
      c.finish(key,{stars:3,seconds:47-id});
      r.finish(key,id ? {points:3,pace:[[1,3]]} : {points:4,pace:[[0,3],[4,4]]});
      r.finish('throw/'+key,id ? {points:3,pace:[[7,3]]} : {points:1,pace:[[5,1]]});
      // A slower clear may already have lost to the other tab at open.
      // Only a submitted result will generate a commit notification.
      const commits=books.filter(book=>book.queued).map(book=>new Promise(resolve=>{book.onChange=resolve;}));
      let timer;
      try {
        await Promise.race([Promise.all(commits),new Promise((_,reject)=>{
          timer=setTimeout(()=>reject(Error('Score transaction timeout')),10000);
        })]);
      } finally {clearTimeout(timer);}
      return books.every(book=>!!book.transaction && !book.pending.length);
    },id);
    assert.deepEqual(await Promise.all(pages.map(exercise)),[true,true]);
    await checkSharedCheckpoints(pages);
    await pages[0].reload();
    const restored=await exercise(pages[0],null);
    assert.deepEqual(restored,[{wins:4,seconds:22},{stars:3,seconds:46},[[0,3],[4,4]],[[7,3]]]);
    return restored;
  } finally { await context.close(); }
}

// Use an isolated storage slot so the scripted times never affect
// achievements from the campaign, range or other browser checks.
export async function checkClassicRecords(page) {
  const rows=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,{best,mode,ui,input}=g,previous=input.fallback;
    const values=new Map(),key='midnight-port.best',rows=[];
    const storage=()=>({getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)});
    const reload=()=>{g.best=new best.constructor(storage,null);};
    const check=(ok,what)=>{if(!ok)throw Error('Classic records · '+what);};
    const drop=e=>e.damage(250,{weapon:'M4',zone:'body',dx:1,dy:0,dz:0});
    const leave=()=>{if(g.state==='playing')g.state='paused';g.toMenu();};
    try {
      input.fallback=true;reload();g.setMode('classic');
      g.start();g.enemies.list.slice(0,3).forEach(drop);
      g.player.alive=false;g.finish();
      check(!g.clearResult && ui.$('classic-pace').hidden,'loss awarded a clear');
      leave();reload();ui.refreshStart();
      check(g.best.kills===3 && !g.best.level &&
        ui.$('mission-brief').textContent.includes(g.translate('classic.kills',{kills:3})),'lost early eliminations');
      for(const [seconds,status,clock,fastest] of [
        [65.03,'first','1:05.0',650],[59.96,'record','1:00.0',600],
        [60.04,'tied','1:00.0',600],[61.42,'fastest','1:01.4',600],
      ]) {
        g.start();
        const last=g.best.fastest(g.scoreKey,1);
        if(last) {
          input.keys.add('Tab');ui.update(0);
          check(ui.$('help-mission').textContent.includes(last===650?'1:05.0':'1:00.0'),'missing target time on map');
          input.keys.delete('Tab');ui.update(0);
        }
        g.step(.03);g.elapsed=seconds;
        g.enemies.list.forEach(drop);
        for(let j=0;j<60 && g.state==='playing';j++)g.step(.04);
        const pace=ui.$('classic-pace');
        check(g.state==='won' && g.elapsed===seconds && g.clearResult?.best===fastest,'end animation counted');
        check(!pace.hidden && pace.dataset.status===status && ui.$('st-time').textContent===clock,'wrong result '+status);
        check(pace.lastElementChild.hidden===(status==='first' || status==='tied'),'time difference');
        ui.showBoard(true);
        check(!pace.getClientRects().length,'record over combat details');
        ui.showBoard(false);
        check(pace.getClientRects().length,'record missing after closing details');
        rows.push(status);
        leave();reload();
      }
      check(JSON.parse(values.get(key)).kills===35 && g.best.level===1,'missed a credited kill');
      g.start();g.player.alive=false;g.finish();
      check(ui.$('classic-pace').hidden && g.best.fastest(g.scoreKey,1)===600,'old win after retry');
      return rows;
    } finally {
      leave();g.best=best;g.setMode(mode);input.fallback=previous;
    }
  });
  assert.equal(rows.length,4);
  return rows;
}

export async function checkProgress(page) {
  const reload=async () => {
    await page.reload();
    await page.waitForFunction(()=>!!window.MIDNIGHT_PORT,null,{timeout:75000});
    assert.equal(await page.evaluate(()=>MIDNIGHT_PORT.error?.message),undefined);
    await page.evaluate(()=>{ MIDNIGHT_PORT.input.fallback=true; });
    await page.locator('#btn-continue').waitFor({state:'visible'});
  };
  const first=await page.evaluate(async ()=>{
    const g=MIDNIGHT_PORT;
    if (g.state!=='menu') g.toMenu();
    // The earlier route suite finishes individual stops in several slots.
    // Here the alternative combinations must start without a saved run.
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('midnight-port.run.')) localStorage.removeItem(key);
    }
    g.setMode('rescue'); g.setFaction('ct'); g.setDifficulty('normal');
    await g.setSite('souk');
    g.input.fallback=true; g.start();
    g.player.cash=1725; g.player.armor=53.25; g.weapons.inv.ar.mag=11;
    g.stats.kills=1; g.stats.damageTaken=16.75; g.enemies.list[0].alive=false;
    g.combat.give(0,100,true);g.combat.take(1,16.75,false);
    const spawn=g.player.body.pos;
    g.loot.drop(spawn.x,spawn.y,spawn.z);
    g.loot.items[0].type='cash';
    g.loot.items[0].cash=275;
    g.elapsed=27.25;
    g.player.body.pos.copy(g.manifest.target); g.manifest.update();
    g.player.body.pos.copy(g.rescue.people[1].pos); g.rescue.guide();
    g.rescue.interact();
    g.pause(); g.toMenu();
    const resume=document.getElementById('btn-continue');
    const hidden=[];
    g.setDifficulty('easy'); hidden.push(resume.hidden);
    g.setDifficulty('normal'); g.setFaction('t'); hidden.push(resume.hidden);
    g.setFaction('ct'); g.setMode('signal'); hidden.push(resume.hidden);
    g.setMode('rescue'); await g.setSite('pier'); hidden.push(resume.hidden);
    await g.setSite('souk'); hidden.push(resume.hidden);
    return {hidden,run:g.progress.read()};
  });
  assert.deepEqual(first.hidden,[true,true,true,true,false]);
  assert.equal(first.run.stage.elapsed,27.25);
  assert.equal(first.run.stage.supplies.length,1);
  assert.equal(first.run.stage.supplies[0].cash,275);
  assert.equal(first.run.stage.report.rows.length,2);
  assert.ok(!('pose' in first.run.stage.supplies[0]));

  await reload();
  for (const [width,height] of [[320,568],[667,375],[1280,720]]) {
    await page.setViewportSize({width,height});
    const issues=await page.evaluate(()=>{
      const g=MIDNIGHT_PORT, issues=[];
      for(const lang of ['en','zh']) {
        g.ui.setLang(lang,false);
        const btn=document.getElementById('btn-continue'), start=document.getElementById('btn-deploy');
        const a=btn.getBoundingClientRect(), b=start.getBoundingClientRect();
        if (a.left<0 || b.right>innerWidth || a.right>b.left || a.height<36 ||
            a.bottom>innerHeight || b.bottom>innerHeight || btn.querySelector('strong').scrollWidth>btn.querySelector('strong').clientWidth+1)
          issues.push([lang,[a.left,a.right,a.bottom],[b.left,b.right,b.bottom]]);
      }
      return issues;
    });
    assert.deepEqual(issues,[],width+'px');
  }
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>MIDNIGHT_PORT.state==='playing');
  const restored=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT;
    g.pause();
    return [g.map.key,g.level,g.player.cash,g.player.armor,g.weapons.inv.ar.mag,g.stage?.elapsed,
      g.stats.kills,g.stats.damageTaken,g.enemies.list[0].alive,g.rescue.people[1].follow,
      g.manifest.found,g.manifest.group.visible,g.rescue.people[1].pin.visible];
  });
  assert.deepEqual(restored,['souk',1,1725,53.25,11,27.25,1,16.75,false,true,true,false,false]);
  assert.deepEqual(await page.evaluate(()=>MIDNIGHT_PORT.combat.snapshot()),first.run.stage.report);

  const supplies=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT, rows=[];
    const read=()=>[g.player.cash,g.loot.snapshot(),g.loot.models.cases.cash.count,g.replay.tape.drops[0]?.start];
    rows.push(read());
    g.resume();
    g.player.body.pos.copy(g.loot.items[0]);
    g.loot.update();g.loot.update();
    rows.push(read());
    g.pause();g.retryLevel();g.pause();
    rows.push(read());
    return rows;
  });
  const snapshot=[1725,first.run.stage.supplies,1,0];
  assert.deepEqual(supplies,[snapshot,[2000,[],0,0],snapshot]);
  assert.deepEqual(await page.evaluate(()=>MIDNIGHT_PORT.combat.snapshot()),first.run.stage.report);

  // A fresh page has only the starting district. A cancelled or failed download
  // must preserve the payout and must never pull the player into the wrong mode.
  const payout=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT; g.resume(); g.endWin=true; g.finish(); g.finish();
    document.getElementById('btn-board').click();
    const board=document.getElementById('end-board');
    if(board.hidden || board.querySelectorAll('tbody tr').length!==2 || board.querySelector('button'))
      throw Error('Restored stats must not link to a previous session');
    return {cash:g.player.cash,bonus:g.lastBonus,run:g.progress.read()};
  });
  assert.equal(payout.cash,1725+payout.bonus);
  assert.deepEqual(payout.run.medals,[3]);
  assert.equal(payout.run.level,2);
  assert.equal(payout.run.completed,2);
  assert.equal(payout.run.stage,null);
  await reload();
  assert.deepEqual(await page.evaluate(()=>MIDNIGHT_PORT.maps.filter(Boolean).map(m=>m.key)),['souk']);
  const summit=/\/cs\/summit\.glb(?:\.gz)?$/;
  await page.route(summit,route=>route.fulfill({status:503,body:'offline'}),{times:2});
  await page.locator('#btn-continue').click();
  await page.waitForFunction(()=>MIDNIGHT_PORT.runError);
  assert.ok(await page.locator('#btn-continue').isEnabled());
  const canceled=await page.evaluate(async ()=>{
    const g=MIDNIGHT_PORT, resume=g.ui.$('btn-continue'), cancel=g.ui.$('btn-cancel-run');
    const pending=[];
    // Each attempt shares the same cold map download. Only an outstanding
    // request for the same checkpoint may start a level when it resolves.
    for (const action of ['mode','button','escape','focus']) {
      pending.push(g.continueRun());
      if (!g.pendingRun || !resume.disabled || cancel.hidden) throw Error('missing cancel '+action);
      if (action==='mode') { g.setMode('classic'); g.setMode('rescue'); }
      if (action==='button') cancel.click();
      if (action==='escape') document.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape'}));
      if (action==='focus') {
        window.dispatchEvent(new Event('blur'));
        window.dispatchEvent(new Event('focus'));
      }
      if (g.pendingRun || resume.disabled || !cancel.hidden || g.runError) throw Error('still pending '+action);
    }
    const key=g.progress.key, saved=localStorage.getItem(key);
    try {
      pending.push(g.continueRun());
      localStorage.removeItem(key);
      await Promise.all(pending);
      return [g.state,g.map.key,g.pendingRun,resume.hidden,cancel.hidden];
    } finally {
      localStorage.setItem(key,saved);
      g.ui.siteStatus();
    }
  });
  assert.deepEqual(canceled,['menu','souk',null,true,true]);
  await page.locator('#btn-continue').click();
  await page.waitForFunction(()=>MIDNIGHT_PORT.state==='playing');
  assert.deepEqual(await page.evaluate(()=>{
    const g=MIDNIGHT_PORT;
    const before=[g.level,g.map.key,g.rescue.locked,g.player.cash,g.weapons.inv.ar.mag,g.medals.slice(),g.completed,g.loot.items.length,g.combat.rows.size];
    g.player.body.pos.copy(g.rescue.relay.position); g.rescue.guide(); g.rescue.interact();
    g.pause(); g.toMenu();
    return before;
  }),[2,'summit',true,payout.cash,30,[3],2,0,0]);
  await reload();
  await page.locator('#btn-continue').click();
  await page.waitForFunction(()=>MIDNIGHT_PORT.state==='playing');
  assert.deepEqual(await page.evaluate(()=>{
    const g=MIDNIGHT_PORT, before=[g.level,g.map.key,g.rescue.locked,g.player.cash,g.weapons.inv.ar.mag];
    g.endWin=true; g.finish();
    return before;
  }),[2,'summit',false,payout.cash,30]);
  await reload();
  await page.locator('#btn-continue').click();
  await page.waitForFunction(()=>MIDNIGHT_PORT.state==='playing');
  assert.deepEqual(await page.evaluate(()=>{
    const g=MIDNIGHT_PORT;
    g.endWin=true; g.finish();
    const result=[g.level,g.map.key,g.completed,g.medals.length,g.progress.read(),!!g.maps[2]];
    g.toMenu(); return result;
  }),[3,'pier',5,3,null,false]);
  assert.ok(await page.locator('#btn-continue').isHidden());

  const recovery=await page.evaluate(async run=>{
    const g=MIDNIGHT_PORT, key=g.progress.key;
    // Finish clearing the third stop before simulating an older release
    // replacing that slot. The reloads above deliberately do not wait.
    await g.progress.settled;
    if (localStorage.getItem(key)!==null) throw Error('final checkpoint not cleared');
    localStorage.setItem(key,'{');
    g.ui.refreshStart();
    const badJson=document.getElementById('btn-continue').hidden;
    run.stage.cleared=[6];
    localStorage.setItem(key,JSON.stringify(run));
    g.ui.refreshStart(); await g.continueRun();
    await g.progress.settled;
    const recovered=g.state==='playing' && !g.stage && !g.rescue.linked && !g.progress.read();
    const setItem=Storage.prototype.setItem;
    let memory=false;
    try {
      Storage.prototype.setItem=()=>{ throw new DOMException('quota','QuotaExceededError'); };
      g.player.body.pos.copy(g.rescue.people[0].pos); g.rescue.guide(); g.rescue.interact();
      await g.progress.settled;
      if(!g.progress.temporary || g.progress.conflicted) throw Error('missing quota fallback');
      g.pause(); g.toMenu(); await g.continueRun();
      memory=g.progress.temporary && g.rescue.people[0].follow && g.state==='playing';
    } finally { Storage.prototype.setItem=setItem; }
    g.pause(); g.retryLevel(true); g.pause(); g.toMenu();
    await g.progress.settled;
    return {badJson,recovered,memory,cleared:!g.progress.read()};
  },first.run);
  assert.deepEqual(recovery,{badJson:true,recovered:true,memory:true,cleared:true});
  const stale=await page.evaluate(async run=>{
    const g=MIDNIGHT_PORT, p=g.progress, key=p.key;
    localStorage.setItem(key,JSON.stringify(run));
    await g.continueRun();
    run.stage.elapsed+=10;
    const other=JSON.stringify(run);
    localStorage.setItem(key,other);
    g.endWin=true;g.finish();
    await p.settled;
    const notice=g.ui.$('end-save');
    const warned=!notice.hidden && notice.textContent===g.translate('run.conflict');
    g.toMenu();
    const marked=g.ui.$('continue-site').textContent.includes(g.translate('run.tab'));
    await g.continueRun();
    const continued=g.state==='playing' && g.level===2;
    g.pause();g.retryLevel(true);
    await p.settled;
    const intact=localStorage.getItem(key)===other && p.temporary && p.read()?.level===2;
    g.pause();g.toMenu();
    p.memory.delete(key);localStorage.removeItem(key);g.ui.siteStatus();
    return {warned,marked,continued,intact};
  },first.run);
  assert.deepEqual(stale,{warned:true,marked:true,continued:true,intact:true});
  return {reloads:4,restored,completed:5,...recovery,stale};
}
