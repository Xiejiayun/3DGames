import assert from 'node:assert/strict';

export async function checkThrowDrill(page) {
  const report=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,{input,range,weapons:w,player:p,grenades,replay,ui}=g;
    const site=g.map.key,{mode,drill,difficulty,faction}=g;
    const {fallback}=input,{init,ready}=g.sound;
    const check=(yes,label)=>{if(!yes) throw Error(label+' / '+range.key);};
    const $=id=>document.getElementById(id);
    const original=JSON.stringify(Object.entries(range.records).filter(([k])=>!k.startsWith('throw/')));
    const angles={
      pier:[[-16,-10],[-24,-11],[0,-5],[16,-1],[14,7]],
      souk:[[-14,7],[-20,0],[0,-5],[18,-13],[10,-11]],
      summit:[[-14,7],[-24,-11],[0,-5],[18,0],[14,-10]],
    };
    let rounds=0,throws=0,links=0,worst=0,splitLinks=0,flightLinks=0;
    input.fallback=true;g.sound.init=()=>{};g.sound.ready=false;
    try {
      g.setMode('range');
      document.querySelector('[data-drill="throw"]').click();
      check(g.throwDrill && !$('range-drills').hidden,'drill selector');
      for(const key of Object.keys(angles)) {
        await g.setSite(key);
        for(const side of ['ct','t']) for(const diff of ['easy','normal','hard']) {
          g.setFaction(side);g.setDifficulty(diff);
          g.start();
          const r=range.round,field=range.field,{dx,dz}=r.line;
          const cash=p.cash;
          check(range.key==='throw/'+g.scoreKey && field.root.visible && !range.plates?.root.visible,'wrong field');
          check(w.current==='frag' && !w.available('ar') && !w.available('smoke') && !w.available('knife'),'drill loadout');
          w.select('pistol');w.throwNade('smoke');g.openShop();g.setDrill('shoot');
          g.step(.03,35);ui.update(.03);
          check(g.state==='playing' && g.throwDrill && !w.pending && !r.started && r.remaining===30,'drill readiness');
          const aim=(yaw,pitch,soft)=>{
            p.yaw=Math.atan2(-dx,-dz)-yaw*Math.PI/180;p.pitch=pitch*Math.PI/180;
            if(soft!==w.softThrow) w.reload();
            input.ads=true;g.step(.01);
            grenades.guide.update(g);range.landingGuide(grenades.guide);
            const guide=grenades.guide;
            check(guide.mesh.visible && guide.grade && !guide.danger && !$('landing-guide').hidden,'missing preview');
            check($('landing-guide').textContent.includes(g.translate('drill.preview')),'stale landing');
            if(guide.grade.value) check($('landing-guide').textContent.includes('+'+guide.grade.value),'missing projected score');
            return {end:guide.end.clone(),value:guide.grade.value};
          };
          const cast=(prediction,late=false)=>{
            const old=r.active,index=range.samples.length;
            input.firePressed=true;g.step(.01);
            check(r.attempt && r.attempt.lane===old && g.stats.shots===index+1,'wind-up rejected');
            const step=throws%2?.04:.021;
            for(let j=0;j<200 && r.attempt;j++) {
              if(j===9 && late) check(!r.remaining && g.state==='playing','buzzer dropped throw');
              if(j===24 || j===48) {
                w.throwNade('frag');grenades.guide.update(g);
                check(!grenades.guide.mesh.visible && grenades.list.length<=1 && !w.pendingThrow,'overlap');
              }
              g.step(step);
            }
            const s=range.samples[index];
            check(!r.attempt && s && s.lane===old && s.value===prediction.value && s.bounces>0,'wrong landing');
            check(s.preview?.value===prediction.value && s.preview.x===prediction.end.x &&
              s.preview.z===prediction.end.z,'lost wind-up prediction');
            const diff=prediction.end.distanceTo(s);
            worst=Math.max(worst,diff);
            check(diff<1e-6,'preview drift '+diff);
            check((r.active!==old)===!!s.value && field.target.position.distanceTo(r.targets[r.active])<1e-6,'ring switch');
            check(p.health===100 && !g.stats.damageTaken && !grenades.list.length && g.stats.shots===index+1,'damage or extra throw');
            throws++;
          };
          const bull=()=>{
            const t=r.targets[r.active];
            const target=aim(...angles[key][t.lane],t.soft);
            check(target.value===3,'unreachable bullseye '+t.lane);
            return target;
          };
          for(let j=0;j<5;j++) cast(bull());
          cast(aim(0,-65,true));
          check(r.hits===5 && !r.streak && r.longest===5 && r.points===15 && !g.fx.detonations.history.length,'miss or blast');
          while(r.remaining>.09) g.step(.04);
          cast(bull(),true);
          input.firePressed=true;
          for(let j=0;j<30 && g.state==='playing';j++) g.step(.04);
          check(g.state==='won' && r.points===18 && g.elapsed===30 && g.stats.shots===7 && g.stats.hits===6,'final tally');
          check(range.best===18 && cash===p.cash && !g.lastBonus,'record or cash');
          const splits=$('range-splits');
          const scores=Array.from(splits.querySelectorAll('button b'),el=>Number(el.textContent));
          check(!splits.hidden && scores.length===6 && scores[5]===3 && scores.reduce((a,b)=>a+b,0)===18 &&
            r.pace.at(-1)[0]===30 && r.last.at>30,'last landing split');
          const tape=replay.tape;
          check(tape.startTime===0 && tape.duration>30 && tape.events.length===7,'clipped run');
          check(tape.events.every(e=>e.time===range.samples[e.shot].at && tape.at(0).time<=e.windup),'wrong bookmark');
          if(diff==='normal') {
            const final=()=>splits.querySelector('[data-split="5"]');
            final().click();
            check(g.state==='replay' && !replay.playing && Math.abs(replay.offset-25)<1e-7,'throw split replay');
            replay.close();
            check(document.activeElement===final() && $('end-board').hidden,'return to throw split');
            splitLinks++;
            $('btn-board').click();
            const board=$('end-board'),review=()=>board.querySelector('.shot-review');
            check(!board.hidden && review().dataset.shot==='6','landing chart');
            check(board.querySelector('.landing-preview')?.textContent.includes('0.00 m'),'stationary projection');
            for(const shot of [6,0]) {
              review().click();
              const item=replay.throws.picked;
              check(g.state==='replay' && replay.orbit.throws && item.flight.shot===shot && !replay.playing,'flight focus');
              check(Math.abs(item.from-replay.track.startTime-replay.offset)<1e-6,'wrong release');
              const s=range.samples[shot];
              replay.seek(s.at-replay.track.startTime);replay.update(performance.now(),'low');
              check($('replay-event').textContent.includes(s.distance.toFixed(2)) && !replay.world.frags.length,'replay score or blast');
              const mark=replay.world.targets[tape.nodes.indexOf(field.marks[0])];
              check(mark.visible && mark.position.distanceTo(s)<1e-4,'landing mark');
              replay.seek(item.from-replay.track.startTime);replay.update(performance.now(),'low');
              check(!mark.visible,'future mark');
              const ball=()=>replay.world.items.frag.find(o=>o.visible);
              check(item.from===item.launch && ball()?.position.distanceTo(item.flight.keys[0])<1e-6,'missed release pose');
              replay.close();
              check(review()===document.activeElement && Number(review().dataset.shot)===shot,'lost selection');
              const {flight}=item,position=p.eye.clone();
              let peak=0;
              for(let i=0,y=-Infinity;i/120<flight.end-1e-9;i++) {
                flight.position(position,i/120);
                if(position.y>y) { peak=i/120;y=position.y; }
              }
              for(const [selector,age] of [
                ['.flight-marks .peak',peak],['.flight-marks button:last-child',flight.bounces.at(-1).age],
              ]) {
                const jump=()=>board.querySelector(selector);
                const stamp=(age+1e-9).toFixed(2);
                check(jump()?.textContent.includes(stamp),'wrong flight time');
                jump().click();
                check(g.state==='replay' && replay.orbit.throws && !replay.playing &&
                  replay.throws.picked?.flight===flight,'wrong practice camera');
                check(Math.abs(replay.offset+replay.track.startTime-item.launch-age)<1e-7,'wrong flight stop');
                replay.update(performance.now(),'low');
                flight.position(position,age);
                check($('replay-event').textContent.includes(stamp),'flight clock disagrees with chart');
                check(replay.world.following && ball()?.position.distanceTo(position)<1e-6,'wrong practice position');
                replay.close();
                check(document.activeElement===jump() && Number(review().dataset.shot)===shot,'return to flight stop');
                flightLinks++;
              }
              board.querySelector('.shot-next').click();
              links++;
            }
          }
          g.endPrimary();g.step(.04);
          check(!range.round.started && !g.stats.shots && !field.marks.some(m=>m.visible),'retry');
          check(range.previous?.at(-1)[1]===18 && splits.hidden && $('range-pace').hidden,'retry comparison');
          if(diff==='normal') {
            // Turn during wind-up, then release preview before the next toss. Neither
            // the recorded aim nor the score should carry to the next toss.
            const planned=aim(0,-5,false);
            input.firePressed=true;g.step(.01);p.yaw+=.32;
            for(let n=0;n<90 && range.round.attempt;n++) g.step(.04);
            const miss=range.samples[0];
            check(planned.value===3 && miss.preview?.value===3 && !miss.value,'moved throw scored as forecast');
            const shift=Math.hypot(miss.x-planned.end.x,miss.z-planned.end.z).toFixed(2);
            const loft=aim(0,70.3,false), high=g.translate('drill.high'), height=loft.end.y.toFixed(2);
            check(!loft.value && loft.end.y>1 && $('landing-guide').textContent.includes(high),'unexplained high miss');
            input.ads=false;input.firePressed=true;g.step(.01);
            for(let n=0;n<90 && range.round.attempt;n++) g.step(.04);
            check(range.samples.length===2 && !range.samples[1].preview,'reused preview');
            const last=range.samples[1];
            check(last.above.toFixed(2)===height && !last.value && !range.round.points,'height ignored');
            g.finish();ui.showBoard(true);
            const board=$('end-board');
            check(!board.querySelector('.landing-preview'),'stale diamond label');
            check(board.querySelector('.shot-readout').textContent.includes(height+' m'),'missing height');
            board.querySelector('.shot-review').click();
            replay.seek(last.at-tape.startTime);replay.update(performance.now(),'low');
            const cue=$('replay-event').textContent;
            check(cue.includes(high) && cue.includes(height+' m'),'wrong height in replay');
            replay.close();
            board.querySelector('.shot-prev').click();
            check(board.querySelector('.landing-preview')?.textContent.includes(shift+' m') &&
              board.querySelector('.shot-body canvas').getAttribute('aria-label').includes(shift+' m'),'missing projected shift');
          }
          g.pause();g.toMenu();
          check(!field.root.visible && !range.round && !grenades.list.length,'field leak');
          rounds++;
        }
      }
      check(original===JSON.stringify(Object.entries(range.records).filter(([k])=>!k.startsWith('throw/'))),'changed shooting scores');
      g.setDrill('shoot');g.start();g.step(.02);
      check(!g.throwDrill && range.field.paint && !range.rings.root.visible && !w.frags && w.available('sniper'),'return to plates');
      g.pause();g.toMenu();g.setMode('classic');g.start();g.step(.02);
      check(w.frags && w.smokes && w.current==='ar' && g.combat && !ui.el.hud.classList.contains('throw-drill'),'return to combat');
    } finally {
      if(g.state==='replay') replay.close();
      if(g.state==='playing') g.pause();
      if(g.state!=='menu') g.toMenu();
      g.setMode('range');g.setDrill(drill);g.setMode(mode);
      g.setFaction(faction);g.setDifficulty(difficulty);await g.setSite(site);
      input.fallback=fallback;g.sound.init=init;g.sound.ready=ready;
    }
    return {rounds,throws,links,worst,splitLinks,flightLinks};
  });
  assert.equal(report.rounds,18);
  assert.equal(report.throws,126);
  assert.equal(report.links,12);
  assert.equal(report.splitLinks,6);
  assert.equal(report.flightLinks,24);
  return report;
}
