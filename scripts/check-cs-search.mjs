import assert from 'node:assert/strict';

export async function checkSearch(page) {
  const report=await page.evaluate(async ()=>{
    const g=MIDNIGHT_PORT, intel=g.search, previous=g.input.fallback;
    const {searchArea}=await import('./assets/cs/search.js');
    const {route}=await import('./assets/cs/rescue.js');
    const result=[], key=(code,held)=>document.dispatchEvent(new KeyboardEvent(held?'keydown':'keyup',{code}));
    const check=(ok,message)=>{ if(!ok) throw Error(g.map.key+' · '+message); };
    g.setMode('classic'); g.input.fallback=true;
    await Promise.all(g.maps.map((_,i)=>g.loadMap(i)));
    for(const map of g.maps) {
      await g.setSite(map.key); g.start(); g.player.update(0);
      const p=g.player.body.pos, list=g.enemies.list;
      const joins=new Set();
      const patrol=map.patrols.flatMap(r=>r.pts.map(([x,z])=>({x,y:0,z})));
      for(const pos of [...map.nav.nodes,...map.guardPosts,...patrol]) {
        const {centre,approach,radius}=searchArea(map,pos);
        check(map.nav.nodes.includes(approach),'approach is not on the navigation graph');
        check(g.world.lineClear(approach.x,approach.y+1.62,approach.z,pos.x,pos.y+1.22,pos.z),'blind approach');
        joins.add(approach);
        check(map.nav.nodes.includes(centre),'search centre must be a walkable junction');
        check(radius>=16 && Math.hypot(centre.x-pos.x,centre.z-pos.z)<=radius,'missed search area');
        joins.add(centre);
      }
      for(const junction of joins) check(route(map,p,junction).length,'unreachable search junction '+junction.id);
      intel.update(0);
      check(!intel.areas.length && !intel.focus,'early directions');
      key('Tab',true); g.ui.update(.02);
      check(!document.querySelector('#route-sheet').hidden && !document.querySelector('#guide-switch').hidden,'classic map');
      const ground=p.y;
      g.player.body.onGround=false; p.y=ground+1.35;
      key('KeyQ',true); key('KeyQ',false); g.ui.update(.02);
      check(intel.focus===g.manifest.target && intel.path.at(-1)===g.manifest.target &&
        intel.trail.mesh.visible && intel.trail.mesh.count,'midair manifest route');
      p.y=ground; g.player.body.onGround=true;
      key('KeyQ',true);key('KeyQ',false);g.ui.update(0);
      check(!intel.cacheRoute && !intel.trail.mesh.visible,'cancel manifest route');
      key('Tab',false); g.ui.update(.02);
      check(g.weapons.current==='ar' && !g.weapons.pending,'map switched weapon');
      const [a,b]=list, nodes=map.nav.nodes;
      for(const e of list.slice(2)) e.alive=false;
      const distant=nodes.find(n=>Math.hypot(n.x-nodes[0].x,n.z-nodes[0].z)>55);
      a.body.pos.copy(nodes[0]); b.body.pos.copy(distant);
      intel.update(.03); g.ui.update(.03);
      check(intel.areas.length===2 && intel.path.length && !document.querySelector('#obj-guide').hidden,'last two');
      const first=intel.areas[0].centre;
      a.body.pos.copy(distant);
      // The target has moved. Player choices can only change the route
      // to its last sampled area until the next scheduled scan.
      key('Tab',true);g.ui.update(.02);
      const pressed=()=>document.querySelector('#guide-options [data-search][aria-pressed=true]')?.dataset.destination;
      const tap=code=>{key(code,true);key(code,false);g.ui.update(.02);};
      const routeTo=i=>intel.preferred===i && pressed()===String(i) && intel.focus===intel.areas[i-1].centre &&
        intel.path.at(-1)===intel.areas[i-1].approach;
      check(pressed()==='0' && g.rescue.sheetPins.filter(p=>p.id).length===2,'two numbered search areas');
      tap('Digit1');
      check(routeTo(1) && intel.focus===first,'first search area');
      tap('KeyQ');
      check(intel.cacheRoute && intel.focus===g.manifest.target && !pressed(),'temporarily track manifest');
      tap('KeyQ');
      check(routeTo(1),'restore the search route after a detour');
      const sheet=document.querySelector('#route-sheet'),box=sheet.getBoundingClientRect();
      const pin=g.rescue.sheetPins.find(p=>p.id===2),scale=Math.min(box.width/sheet.width,box.height/sheet.height);
      g.rescue.pickOnSheet(sheet,box.left+box.width/2+(pin.x-sheet.width/2)*scale,
        box.top+box.height/2+(pin.y-sheet.height/2)*scale);
      g.ui.update(.02);
      check(routeTo(2),'pick second circle on map');
      const button=document.querySelector('[data-search][data-destination="2"]');
      check(button.querySelector('small').textContent.endsWith(' m'),'walking distance to approach');
      button.click();g.ui.update(.02);
      check(pressed()==='0' && !intel.preferred,'tap again for automatic search');
      tap('Digit2');tap('Digit0');
      check(pressed()==='0' && !intel.preferred,'automatic search key');
      tap('Digit1');key('Tab',false);g.ui.update(.02);
      check(g.weapons.current==='ar' && !g.weapons.pending && intel.focus===first,'map choice switched weapon or scan');
      intel.toggleCache();
      p.copy(g.manifest.target); g.manifest.update(); intel.update(0);
      check(g.manifest.found && !intel.cacheRoute && !intel.trail.mesh.visible,'stale collection trail');
      check(intel.preferred===1 && intel.focus===first,'collection discarded search choice');
      intel.update(6.99);
      check(intel.areas[0].centre===first,'live position revealed');
      intel.update(.02);
      check(intel.areas.length===1 && intel.areas[0].centre!==first,'area merging and refresh');
      check(!intel.preferred && !intel.choices(),'merged areas kept a stale selection');
      b.alive=false; intel.update(.03);
      key('Tab',true); g.ui.update(.03);
      check(document.querySelector('#guide-switch').hidden && intel.focus===intel.areas[0].centre,'last contact');
      check(document.querySelector('#guide-options').hidden && !g.rescue.sheetPins.some(p=>p.id),'stale search controls');
      key('Tab',false);g.ui.update(.03);
      a.body.pos.copy(p); a.body.pos.x+=10;
      a.aim.copy(p); a.aim.y+=1.1; a.shoot();
      const origin=a.shotOrigin.clone();
      a.body.pos.z+=13;
      check(origin.x===p.x+10 && origin.z===p.z && origin.distanceTo(a.shotOrigin)===0,'shot ping moved');
      const ctx=g.ui.rctx, radius=g.ui.el.radar.width/2, arc=ctx.arc, dots=[];
      ctx.arc=function(x,y,r,...rest) {
        if(r===8) dots.push(Math.hypot(x-radius,y-radius));
        return arc.call(this,x,y,r,...rest);
      };
      try { g.ui.drawRadar(); } finally { delete ctx.arc; }
      check(dots.some(d=>Math.abs(d-10*radius/46)<.001),'radar followed moving actor');
      if(map.key==='pier') {
        // The closest junction is behind this player. The map estimate
        // and the walking cue must both use the shortcut into the lane.
        p.set(7,0,12);b.alive=true;
        a.body.pos.set(20.7,0,-22.5);b.body.pos.set(-73,0,36);
        intel.reset();intel.update(0);key('Tab',true);g.ui.update(0);
        const range=document.querySelector('[data-search][data-destination="1"] small').textContent;
        tap('Digit1');key('Tab',false);g.ui.update(0);
        check(range==='≈50 m' && document.querySelector('#guide-party').textContent===range,'search turn distance');
        b.alive=false;
        // The old circle led to the wall directly under a roof. The last
        // few metres to the open junction still matter when a corner occludes it.
        intel.reset();
        a.body.pos.copy(map.guardPosts[1]);
        p.set(49,0,-9.2); intel.update(.01);
        const area=intel.areas[0];
        check(area.approach!==area.centre && intel.path.at(-1)===area.approach,'elevated lookout');
        const near=area.approach;
        p.set(near.x-.3,near.y,near.z+2.8);
        intel.update(.5); intel.showHud(g.ui);
        check(!area.visible(p) && !document.querySelector('#guide-turn').hidden,'stopped before the open corner');
        a.body.pos.copy(p);
        check(!area.visible(p),'sample followed the actor before next scan');
        p.copy(near); intel.update(.5); intel.showHud(g.ui);
        const high=g.translate('guide.above',{zone:g.zone(area.centre)});
        check(area.visible(p) && document.querySelector('#guide-name').textContent===high,'rooftop hint');
      }
      if(map.key==='souk') {
        intel.reset();
        p.set(-46.1,0,-5); a.body.pos.set(-61,0,-6);
        intel.update(.01);
        const [corner,end]=intel.path;
        check(corner.x<p.x && end && g.world.walkableLink(p,corner,.36,1.8) &&
          g.world.walkableLink(corner,end,.36,1.8),'detour back past the narrow arcade');
      }
      g.pause(); g.toMenu();
      check(!intel.areas.length && !intel.focus && !intel.trail.mesh.visible,'old search state');
      result.push({site:map.key,junctions:joins.size});
    }
    await g.setSite('pier');g.input.fallback=previous;
    return result;
  });
  assert.deepEqual(report.map(m=>m.site),['pier','souk','summit']);
  return report;
}
