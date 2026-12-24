import assert from 'node:assert/strict';

export async function checkRange(page) {
  const result=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,{weapons:w,input:i,player:p,range,replay,ui}=g;
    const {mode,faction,difficulty}=g, site=g.map.key, {fallback}=i, {init,ready}=g.sound;
    const check=(ok,what)=>{ if(!ok) throw Error(what+' / '+range.key); };
    const campaign=()=>JSON.stringify(Object.keys(localStorage)
      .filter(k=>k.startsWith('midnight-port.run.') || k==='midnight-port.best' || k==='midnight-port.signal.v1')
      .sort().map(k=>[k,localStorage.getItem(k)]));
    const records=campaign(),best=JSON.stringify(g.best);
    const advance=n=>{for(let j=0;j<n;j++) g.step(.04);};
    const games=[];
    let seeks=0,lines=0,shotLinks=0,splitLinks=0,aimLinks=0;
    i.fallback=true;
    g.sound.init=()=>{};g.sound.ready=false;
    try {
      g.setMode('range');
      for(const map of g.maps) {
        await g.setSite(map.key);
        for(const side of ['ct','t']) for(const difficulty of ['easy','normal','hard']) {
          g.setFaction(side);g.setDifficulty(difficulty);
          g.start();
          const round=range.round, {dx,dz}=round.line, cash=p.cash;
          const poses=[];
          const paint=range.field.paint;
          const readMarks=layer=>layer.lanes.map(s=>s.value.toString()).join('/');
          const sparks=layer=>{
            const geom=layer.glow.geometry;
            return geom.attributes.center.array.subarray(0,geom.instanceCount*3).toString();
          };
          const checkPose=event=>{
            const {aim,active,marks}=poses[event.shot],world=replay.world;
            const lamp=range.field.units[active].on;
            check(world.targets[replay.tape.nodes.indexOf(lamp)].visible,'wrong plate at trigger');
            check(world.camera.getWorldDirection(p.eye.clone()).angleTo(aim)<1e-5,'wrong aim at trigger');
            check(readMarks(world.plates)===marks && world.plates!==paint,'wrong impact history');
            check(sparks(world.surfaces.fragments)===poses[event.shot].sparks,'wrong impact time');
          };
          const lineUp=(plate,offset=0)=>{
            const x=plate.x-dz*offset-p.eye.x, z=plate.z+dx*offset-p.eye.z;
            p.yaw=Math.atan2(-x,-z); p.pitch=Math.atan2(plate.y-p.eye.y,Math.hypot(x,z));
          };
          const shoot=(plate,offset=0)=>{
            lineUp(plate,offset);
            i.firePressed=true;
            g.step(.005);ui.update(.005);
            poses.push({aim:g.camera.getWorldDirection(p.eye.clone()),active:round.active,marks:readMarks(paint),
              sparks:sparks(g.fx.fragments)});
          };
          check(!g.enemies.list.length && !g.signal.allies.length && !g.manifest.target && !g.combat,'combat in practice');
          w.select('knife');w.throwNade('frag');g.openShop();
          check(!w.pending && !w.pendingThrow && g.state==='playing' && w.available('sniper'),'invalid gear');
          i.ads=true;
          advance(10);
          check(!g.elapsed && !round.started && w.ads===1,'timer on entry');
          // Test both ends of every rail against real level geometry,
          // including the crouched view from the sides of the firing line.
          for(const target of round.targets) for(const side of [-1.5,1.5]) for(const f of [-.6,.6])
            for(const end of [-1.1,1.1]) for(const eye of [1,1.64,2.7]) {
              const {x,z}=round.line;
              check(g.world.lineClear(x-dz*side+dx*f,eye,z+dx*side+dz*f,
                target.x-dz*end,target.y,target.z+dx*end),'obstructed lane');
              lines++;
            }
          shoot(round.targets[round.active]);
          check(round.points===3 && round.bulls===1 && round.active===1,'opening shot');
          check(poses[0].sparks && replay.tape.surfaces.fragments[0]?.time===0,'pre-round time counted');
          const marker=ui.el.hit,arm=marker.querySelector('i');
          check(marker.classList.contains('precise') && Number(marker.style.opacity)>0,'center marker');
          for(const side of ['::before','::after']) {
            const segment=getComputedStyle(arm,side);
            const fraction=parseFloat(segment.width)/(segment.width.endsWith('%') ? 100 : arm.offsetWidth);
            check(segment.backgroundColor===getComputedStyle(marker).color &&
              fraction>0 && fraction<.5,'clear sight center');
          }
          const first=range.samples[0];
          check(Math.hypot(first.aim.side,first.aim.height)<.001 && first.view==='ads' &&
            first.burst===1 && first.stance==='stand','opening sight line');
          const footprint=first.spread;
          check(footprint?.max>0 && footprint.max<.08 && Math.hypot(first.point.side-first.aim.side,
            first.point.height-first.aim.height)<=footprint.max,'opening spread');
          const chip=paint.lanes[first.lane].value;
          check(chip[15]>0 && Math.hypot(chip[12]-first.point.side,chip[13]-first.point.height)<1e-6,'misplaced mark');
          const stock=w.inv.ar.reserve;
          w.reload();advance(64);
          check(!w.reloading && w.inv.ar.mag===30 && w.inv.ar.reserve===stock,'reserve changed');
          w.select('pistol');advance(12);i.ads=true;
          for(let n=0;n<9;n++) {
            lineUp(round.targets[round.active],(n-5)*.06);
            advance(1);
          }
          shoot(round.targets[round.active],.36);
          check(round.points===4 && round.streak===2,'outer ring');
          check(!marker.classList.contains('precise') && Number(marker.style.opacity)>0,'outer marker');
          // The carriage follows the plate, but its rail stays put.
          // Neither should turn into a scoring hit or a hole on the wall.
          for(const q of round.targets) {
            for(const [offset,y] of [[0,.6],[-q.offset,.19],[.143,.3725],[-.143,.3725],[.18,.51]]) {
              const vx=q.x+dx*.13-dz*offset-p.eye.x, vz=q.z+dz*.13+dx*offset-p.eye.z, vy=y-p.eye.y;
              const length=Math.hypot(vx,vy,vz);
              const hit=range.raycast(p.eye.x,p.eye.y,p.eye.z,vx/length,vy/length,vz/length,length);
              check(hit?.normal && hit.lane===undefined && hit.t>length-.22,'missing steel frame');
              check(Math.abs(hit.normal.length()-1)<1e-6 &&
                hit.normal.x*vx+hit.normal.y*vy+hit.normal.z*vz<0,'bad metal contact normal');
            }
          }
          advance(20);
          shoot(round.targets[2]);
          check(round.streak===0 && round.points===4 && round.active===3,'inactive plate');
          w.select('sniper');advance(12);i.ads=true;advance(9);
          check(w.isScoped,'scope unavailable');
          shoot(round.targets[round.active]);
          check(g.stats.shots===4 && g.stats.hits===3 && round.bulls===2 && round.points===7,'shot accounting');
          const review=side==='ct' && difficulty==='normal';
          if(review) {
            // Select an off-plate shot between the opening burst and the
            // final twelve seconds, previously outside both replay clips.
            advance(210);
            const next=round.targets[round.active];
            shoot({...next,y:next.y+1.2});
            check(range.samples[4]?.result==='range.miss' && !round.streak,'off plate');
            advance(235);
            shoot(round.targets[round.active]);
            check(round.points===10 && round.streak===1,'late hit');
            while(round.remaining>.041) g.step(.04);
          }
          // No late shot, even if a frame arrives after the deadline.
          const shots=g.stats.shots;
          i.firePressed=true;g.step(.04,round.remaining+.002);
          check(g.state==='won' && g.elapsed===30 && g.stats.shots===shots,'deadline');
          check(!g.lastBonus && cash===p.cash && !g.stats.kills && !g.stats.headshots,'combat reward');
          check(replay.tape.startTime===0 && replay.tape.duration===30,'incomplete practice timeline');
          const markers=replay.tape.events.filter(e=>Number.isInteger(e.shot));
          check(markers.length===shots && markers.every(e=>e.time===range.samples[e.shot].at),'shot timestamps');
          check(range.best===round.points && !ui.$('btn-board').hidden && ui.$('st-cash').textContent==='2','scorecard');
          const splits=ui.$('range-splits');
          const parts=Array.from(splits.querySelectorAll('button b'),el=>Number(el.textContent));
          check(!splits.hidden && parts.length===6 && parts.reduce((a,b)=>a+b,0)===round.points,'split scores');
          if(review) for(const index of [0,2,5]) {
            const button=()=>splits.querySelector('[data-split="'+index+'"]');
            button().click();
            check(g.state==='replay' && !replay.playing && replay.track===replay.tape &&
              Math.abs(replay.offset-index*5)<1e-7,'split time');
            replay.update(performance.now(),'low');
            replay.close();
            check(button()===document.activeElement && ui.$('end-board').hidden,'return to split');
            splitLinks++;
          }
          ui.$('btn-board').click();
          const board=ui.$('end-board');
          check(!splits.getClientRects().length,'splits over shot chart');
          check(!board.hidden && board.querySelectorAll('[data-gun]').length===4,'missing shot plot');
          board.querySelector('[data-gun="pistol"]').click();
          check(board.querySelector('.shot-stats strong').textContent===g.translate('st.shots',{shots:2,hits:1}),'gun filter');
          check(range.samples.filter(s=>s.dark).length===1 && range.samples[1].point.side>.2,'group coordinates');
          check(Math.abs(range.samples[1].aim.side-.36)<.02 && !range.samples[1].burst,'aim before recoil');
          const find=selector=>board.querySelector(selector);
          const selected=()=>find('.shot-review');
          find('.shot-next').click();
          check(selected().dataset.shot==='1' && find('.shot-readout').textContent.includes(g.translate('range.outer')),'wrap by weapon');
          const measures=()=>Array.from(board.querySelectorAll('.shot-measures b'),b=>b.textContent);
          const [offset,shift,spread]=measures();
          check(offset && offset!=='—' && shift && shift!=='—' && spread && spread!=='—' &&
            find('.shot-readout small').textContent.includes(g.translate('group.ads')),'sight readout');
          const slider=()=>find('[data-aim-step]');
          const trail=()=>find('.aim-history');
          const closest=find('.aim-rail .closest');
          check(!trail().hidden && closest?.classList.contains('current') &&
            range.selection.aimTime<range.samples[1].at && slider().max>1,'closest sight');
          const zoom=()=>find('.shot-zoom');
          const aimTime=range.selection.aimTime;
          zoom().click();
          check(zoom().getAttribute('aria-pressed')==='true' && find('.shot-plot.detail .shot-radius')?.textContent &&
            aimTime===range.selection.aimTime && !find('canvas').classList.contains('selectable'),'single-shot scale');
          if(review) {
            const index=+slider().value===0?1:0;
            slider().value=String(index);
            slider().dispatchEvent(new Event('input',{bubbles:true}));
            const at=range.selection.aimTime, gap=find('.aim-control b').textContent;
            const offset=find('.aim-review b').textContent;
            find('.aim-review').click();
            check(g.state==='replay' && replay.selected?.shot===1 && !replay.playing &&
              replay.track===replay.tape && Math.abs(replay.offset-at)<1e-7,'pre-shot time');
            replay.update(performance.now(),'low');
            const lamp=range.field.units[range.samples[1].lane].on;
            check(replay.world.targets[replay.tape.nodes.indexOf(lamp)].visible &&
              ui.$('replay-event').textContent.includes(gap) && ui.$('replay-event').textContent.includes(offset),
              'pre-shot reticle and readout');
            replay.close();
            check(slider()===document.activeElement && +slider().value===index &&
              range.selection.aimTime===at && range.selection.slot==='pistol','return to sight');
            check(zoom().getAttribute('aria-pressed')==='true','lost detail after replay');
            aimLinks++;
          }
          find('.shot-prev').click();
          check(selected().dataset.shot==='2' && !selected().disabled,'missing dark plate link');
          check(!range.samples[2].point && measures()[1]==='—' && measures()[2]==='—','drift through inactive plate');
          check(trail().hidden && range.selection.aimTime==null,'stale sight after dark plate');
          check(zoom().disabled && !find('.shot-plot.detail'),'stale spread after dark plate');
          const finalMarks=readMarks(paint);
          selected().click();
          check(g.state==='replay' && !replay.playing && replay.selected?.shot===2,'review shot');
          replay.update(performance.now(),'low');
          checkPose(replay.selected);
          check(ui.$('replay-hit').hidden,'dark target confirmation');
          check(ui.$('replay-event').textContent.includes(g.translate('range.dark')) &&
            ui.$('replay-vitals').textContent===g.translate('range.score',{points:4}) &&
            !!ui.$('replay-marks').querySelector('.miss'),'dark plate replay');
          replay.close();
          check(readMarks(paint)===finalMarks,'replay overwrote marks');
          check(!board.hidden && selected().dataset.shot==='2' && selected()===document.activeElement &&
            find('[data-gun="pistol"]').getAttribute('aria-pressed')==='true','return to filtered shot');
          find('.shot-next').click();
          check(zoom().getAttribute('aria-pressed')==='true' && selected().dataset.shot==='1','restore detail');
          zoom().click();
          check(zoom().getAttribute('aria-pressed')==='false','back to shot group');
          shotLinks++;
          if(review) {
            find('[data-gun="sniper"]').click();
            check(!selected().disabled && selected().dataset.shot==='5','last shot');
            find('.shot-prev').click();
            check(!selected().disabled && selected().dataset.shot==='4','missing middle shot');
            selected().click();
            check(g.state==='replay' && replay.track===replay.tape && !replay.playing &&
              Math.abs(replay.offset-range.samples[4].at)<1e-7,'middle shot time');
            replay.update(performance.now(),'low');
            checkPose(replay.selected);
            check(ui.$('replay-event').textContent.includes(g.translate('range.miss')),'miss label');
            replay.close();
            check(selected().dataset.shot==='4' && document.activeElement===selected(),'return to miss');
          }
          ui.$('btn-board').click();
          games.push([map.key,side,difficulty,round.points]);
          if(review) {
            replay.open();
            check(replay.tape.highlight && !replay.rival && replay.tape.roots.includes(range.field.root),'missing range clip');
            check(ui.$('replay-end').textContent===g.translate('range.full'),'wrong run label');
            for(const earlier of [true,false]) {
              replay.switchTrack(earlier);
              const field=range.field, {wheels}=field.rails;
              const clone=node=>replay.world.targets[replay.tape.nodes.indexOf(node)];
              check(clone(wheels).instanceMatrix!==wheels.instanceMatrix,'shared wheel transforms');
              const {time}=replay.track.sample(.143,replay.world.targets);
              for(const q of round.targets) {
                const [amplitude,speed]=round.motion;
                const x=q.base+amplitude*Math.sin(time*speed*(1+.05*q.lane))*(q.lane%2?-1:1);
                check(Math.abs(clone(field.units[q.lane].cart).position.x-x)<1e-9,'sliding replay target');
              }
              const hits=replay.track.events.filter(e=>e.kind==='hit' && e.time>=replay.track.startTime);
              check(hits.length,'empty clip');
              for(const hit of hits) {
                replay.seek(hit.time-replay.track.startTime);
                replay.update(performance.now(),'low');
                checkPose(hit);
                const feedback=ui.$('replay-hit');
                check(!feedback.hidden && +feedback.style.opacity===1 &&
                  feedback.classList.contains('precise')===(hit.value===3) &&
                  !feedback.classList.contains('kill') && !feedback.classList.contains('through'),'plate confirmation');
                check(ui.$('replay-vitals').textContent===g.translate('range.score',hit) &&
                  ui.$('replay-event').textContent.includes('+'+hit.value),'score at hit');
                seeks++;
              }
            }
            replay.close();
          }
          g.endPrimary();advance(1);
          check(range.round!==round && !range.round.started && !range.round.points && !g.stats.shots && !g.elapsed,'retry');
          check(range.previous?.[0][0]===0 && ui.$('range-pace').hidden && splits.hidden,'retry baseline');
          check(paint.lanes.every(row=>row.value.every(v=>!v)),'stale marks on retry');
          check(!g.fx.fragments.history.length && !g.fx.fragments.dust.visible,'stale particles on retry');
          w.select('sniper');advance(12);i.ads=true;advance(9);
          const t=range.round.targets[range.round.active];
          shoot({x:t.x+dx*.13,y:.6,z:t.z+dz*.13});
          check(range.round.started && !range.round.points && !g.stats.hits && range.samples[0].result==='range.frame','post scored');
          check(!range.samples[0].point && !range.samples[0].spread && !paint.count,'mark through steel frame');
          const pace=ui.$('range-pace');
          check(!pace.hidden && pace.classList.contains('behind') && pace.lastElementChild.textContent==='−3','opener gap');
          if(review) {
            ui.renderHelp(0,0);
            check(ui.$('help-mission').textContent.includes(g.translate('range.sameTime',{points:3,s:'0.0'})),'pace help');
            g.step(.04,30);
            check(g.state==='won' && !range.record && range.best===round.points &&
              splits.querySelector('strong')?.textContent==='−'+round.points,'zero score comparison');
          } else g.pause();
          g.toMenu();
          check(pace.hidden && splits.hidden && !range.previous,'comparison leaked');
          check(!range.field.root.visible && !range.round && !replay.tape.nodes.length,'range leaked');
          g.fx.update(0); // Motion preferences can change back in the lobby.
        }
      }
      check(JSON.stringify(g.best)===best && campaign()===records,'overwrote combat records');
      g.setMode('classic');g.start();g.step(.02);
      check(g.enemies.list.length && g.combat && w.frags===1 && !w.available('sniper'),'return to combat');
      g.finish();
      check(ui.$('st-cash').nextElementSibling.textContent===g.translate('st.cash'),'stale labels');
      check(ui.$('replay-end').textContent===g.translate('review.end'),'stale practice clip label');
      g.toMenu();
    } finally {
      if(g.state==='replay') replay.close();
      if(g.state==='playing') g.pause();
      if(g.state!=='menu') g.toMenu();
      g.setMode(mode);g.setFaction(faction);g.setDifficulty(difficulty);await g.setSite(site);
      g.sound.init=init;g.sound.ready=ready;i.fallback=fallback;
    }
    return {games,seeks,lines,shotLinks,splitLinks,aimLinks};
  });
  assert.equal(result.games.length,18);
  assert.equal(result.lines,2160);
  assert.equal(result.shotLinks,18);
  assert.equal(result.splitLinks,9);
  assert.equal(result.aimLinks,3);
  assert.ok(result.seeks>=6);
  return result;
}
