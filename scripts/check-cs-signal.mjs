import assert from 'node:assert/strict';

export async function checkSignal(page) {
  const result = await page.evaluate(async () => {
    const g = MIDNIGHT_PORT, m = g.signal, i = g.input, p = g.player;
    const { signalSpawn } = await import('./assets/cs/squad.js');
    const { route, lengthFrom } = await import('./assets/cs/rescue.js');
    const { atBeacon } = await import('./assets/cs/signal-rules.js');
    const original = {random:Math.random,fallback:i.fallback,audio:g.sound.ready,init:g.sound.init};
    const check = (ok,msg) => {
      if (!ok) throw new Error([g.map.key,g.faction,m.round.leg,msg].join(' · '));
    };
    const press = code => {
      for (const event of ['keydown','keyup']) document.dispatchEvent(new KeyboardEvent(event,{code}));
    };
    const paths=[], games=[], cues=[];
    const originalCue=g.sound.beacon;
    const oldBest=JSON.stringify(g.best);
    let seed=305;
    // Isolate regrouping from random engagements. Walk the real slopes
    // from each reinforcement point, then check both lines of fire.
    const formations=[];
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
      Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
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
      for (const map of g.maps) {
        await g.setSite(map.key);
        for (const faction of ['ct','t']) {
          g.setFaction(faction); g.start(); g.ui.update(.02);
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
          i.keyUp({code:'Tab'});
          const hp=p.health;
          p.takeDamage(200,'bullet',null,'test');
          check(p.health===hp,'shield missing');
          p.shield=0; p.takeDamage(200,'bullet',null,'test');
          check(!p.alive && m.respawn>0 && g.state==='playing','death ended match');
          for(let n=0;n<125;n++) g.step(1/30);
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
          document.querySelector('#btn-board').click();
          check(document.querySelector('#end-board').hidden,'did not restore match summary');
          games.push({key:map.key,faction,score:[r.home,r.away],seconds:Math.round(r.elapsed),returns:m.deaths});
          g.endPrimary();
          check(g.state==='playing' && m.active && m.round.elapsed===0 && !m.deaths && m.allies.length===2,'bad rematch');
          check(Array.from(m.board.rows.values()).every(row=>!row.kills&&!row.assists&&!row.deaths&&!row.held),'stale roster');
          const actors=m.allies.slice();
          regroup();
          g.pause(); g.toMenu();
          check(!m.field.root.visible && !m.allies.length && actors.every(e=>!e.group.parent),'squad leaked into lobby');
        }
      }
      check(JSON.stringify(g.best)===oldBest,'overwrote classic record');
      g.setFaction('ct'); await g.setSite('pier'); g.setMode('classic');
    } finally {
      Math.random=original.random;
      g.sound.beacon=originalCue;
      i.fallback=original.fallback; g.sound.ready=original.audio; g.sound.init=original.init;
    }
    return {games,paths,formations,cues:Object.fromEntries([...new Set(cues)].map(event=>[event,cues.filter(x=>x===event).length]))};
  });
  assert.equal(result.games.length,6);
  assert.equal(result.formations.length,18);
  for(const event of ['home','away','contested','count']) assert.ok(result.cues[event]>0,event);
  for(let i=0;i<result.paths.length;i+=2) {
    result.paths[i].forEach((length,j)=>{
      assert.ok(Math.abs(length-result.paths[i+1][j])<3,'unbalanced initial path length');
    });
  }
  return result;
}
