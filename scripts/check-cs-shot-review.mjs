import assert from 'node:assert/strict';

// Actual trigger poses and the hit-test direction, including a zoomed shot,
// a round without a contact and a rifle burst at non-integral frame times.
export async function checkShotReview(page) {
  const result=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,T=await import('three'),r=g.replay,t=r.tape,w=g.weapons,p=g.player,i=g.input;
    const prev={mode:g.mode,site:g.map.key,side:g.faction,ai:g.enemies.update,sound:g.sound.ready};
    const check=(ok,why)=>{if(!ok) throw Error('shot review: '+why);};
    const out={rounds:0,error:0,disposed:0};
    const $=id=>document.getElementById(id);
    const draw=()=>r.update(performance.now(),'low');
    const press=(code,shiftKey=false)=>{
      document.dispatchEvent(new KeyboardEvent('keydown',{code,shiftKey,cancelable:true}));
      if(r.world) draw();
    };
    const steps=n=>{for(let j=0;j<n;j++)g.step(1/60);};
    try {
      g.setMode('classic');g.setFaction('ct');await g.setSite('pier');
      g.sound.ready=false;g.enemies.update=()=>{};
      g.beginLevel(1,'new');g.state='playing';
      const pivot=g.map.nav.nodes.find(n=>n.y===0 && g.world.skySurface(n.x,n.z)===0 && g.world.bodyFree(n.x,0,n.z,3.8,3.2));
      p.body.pos.set(pivot.x,0,pivot.z);p.yaw=0;p.pitch=-.26;g.world.moveBody(p.body,0);
      steps(18);i.fire=i.firePressed=true;steps(32);i.fire=false;steps(19);
      p.pitch=1.49;i.fire=i.firePressed=true;steps(1);i.fire=false;steps(22);
      w.give('sniper');w.select('sniper');steps(42);i.ads=true;steps(22);
      p.pitch=-.54;i.fire=i.firePressed=true;steps(1);i.fire=i.ads=false;steps(19);
      g.finish();r.open();r.seek(0);
      const shotCount=g.stats.shots,inv=JSON.stringify(w.snapshot()),tapeCount=t.count;
      check(shotCount===9 && r.shots.length===shotCount && !r.shotButton.hidden,'missing shots');
      const world=r.world,marks=$('replay-marks'),impact=$('replay-impact');
      press('KeyF');
      check(r.orbit.inspect && !r.playing && r.prev.disabled && marks.children.length===shotCount,'enter');
      const v=new T.Vector3();
      for(let j=0;j<shotCount;j++) {
        if(j)press('ArrowDown');
        const s=world.shot;
        check(s===r.shots[j] && s.number===j+1 && Math.abs(r.offset+t.startTime-s.time)<1e-7,'wrong time');
        check(r.symbols.get(s).classList.contains('current') && !impact.hidden &&
          $('replay-detail').textContent.includes(s.weapon) && r.scrub.getAttribute('aria-valuetext').includes(s.weapon),
          'mark or caption');
        if(j<7) check(s.burst===j+1 && s.view==='hip','burst order');
        if(j===7) check(s.distance==null && impact.classList.contains('open') &&
          !$('replay-event').textContent.endsWith(' m'),'air hit');
        if(j===8) check(s.view==='ads' && s.weapon==='AX-50' && r.next.disabled,'scope');
        const d=s.distance??75,b=impact.getBoundingClientRect();
        v.set(s.x+s.dx*d,s.y+s.dy*d,s.z+s.dz*d).project(world.view);
        out.error=Math.max(out.error,Math.hypot((v.x+1)*innerWidth/2-b.x-b.width/2,(1-v.y)*innerHeight/2-b.y-b.height/2));
        out.rounds++;
      }
      r.scrub.value=String(r.shots[3].time+.012-t.startTime);
      r.scrub.dispatchEvent(new Event('input'));draw();
      check(world.shot===r.shots[3],'slider rounding');
      press('KeyV');
      const path=world.shotPath;
      check(world.following && path?.root.visible && impact.hidden && path.lines[0].visible,'side view');
      for(const resource of [...path.materials,...path.lines.map(m=>m.geometry),path.marks[0].geometry])
        resource.addEventListener('dispose',()=>out.disposed++);
      press('ArrowLeft');check(world.shot===r.shots[2] && path.root.visible,'backward seek');
      $('replay-play').click();draw();
      check(!r.orbit.inspect && r.playing && !world.shot && !path.root.visible,'playback');
      r.play(false);
      $('replay-rate').focus();press('Tab');
      check(r.panel.contains(document.activeElement) && document.activeElement!==$('replay-rate'),'keyboard wrap');
      press('Tab',true);check(document.activeElement===$('replay-rate'),'reverse wrap');
      r.shotButton.click();draw();
      check(r.orbit.inspect,'toggle with button');
      press('Escape');
      check(!r.world && !r.orbit.inspect && impact.hidden && !path.root.parent &&
        shotCount===g.stats.shots && tapeCount===t.count && JSON.stringify(w.snapshot())===inv,'cleanup');
    } finally {
      r.close();g.pause();g.toMenu();
      g.enemies.update=prev.ai;g.sound.ready=prev.sound;
      g.setMode(prev.mode);g.setFaction(prev.side);await g.setSite(prev.site);
    }
    return out;
  });
  assert.ok(result.error<.1,JSON.stringify(result));
  assert.equal(result.disposed,5);
  return result;
}
