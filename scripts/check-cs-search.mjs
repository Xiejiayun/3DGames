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
      key('Tab',false); g.ui.update(.02);
      check(g.weapons.current==='ar' && !g.weapons.pending,'map switched weapon');
      p.copy(g.manifest.target); g.manifest.update(); intel.update(.02);
      check(g.manifest.found && !intel.cacheRoute && !intel.trail.mesh.visible,'stale collection trail');
      const [a,b]=list, nodes=map.nav.nodes;
      for(const e of list.slice(2)) e.alive=false;
      const distant=nodes.find(n=>Math.hypot(n.x-nodes[0].x,n.z-nodes[0].z)>55);
      a.body.pos.copy(nodes[0]); b.body.pos.copy(distant);
      intel.update(.03); g.ui.update(.03);
      check(intel.areas.length===2 && intel.path.length && !document.querySelector('#obj-guide').hidden,'last two');
      const first=intel.areas[0].centre;
      a.body.pos.copy(distant);
      intel.update(6.99);
      check(intel.areas[0].centre===first,'live position revealed');
      intel.update(.02);
      check(intel.areas.length===1 && intel.areas[0].centre!==first,'area merging and refresh');
      b.alive=false; intel.update(.03);
      key('Tab',true); g.ui.update(.03);
      check(document.querySelector('#guide-switch').hidden && intel.focus===intel.areas[0].centre,'last contact');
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
