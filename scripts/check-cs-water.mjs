import assert from 'node:assert/strict';

// Two canisters in the air and a pistol shot falling between them.
// Compare the live effect with a backwards seek, including the first
// and last empty frames and the flight camera's impact boundary.
export async function checkWaterReplay(page) {
  const result=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,p=g.player,w=g.weapons,n=g.grenades,f=g.fx,r=g.replay,t=r.tape;
    const {mode,sound,input}=g,site=g.map.key,{init,ready}=sound,{ads,firePressed}=input;
    const check=(ok,message)=>{if(!ok) throw Error(message);};
    const geometry=layer=>{
      if(!layer.mesh?.visible) return [];
      const {n,k,pos,color,indices}=layer;
      check(k===layer.mesh.geometry.drawRange.count,'Incorrect splash draw count');
      const values=[n,k];
      for(const [attr,count] of [[pos,n*3],[color,n*4],[indices,k]]) {
        for(let j=0;j<count;j+=17) values.push(attr.array[j]);
      }
      return values;
    };
    try {
      sound.init=()=>{};sound.ready=false;
      g.setMode('classic');
      if(site!=='pier') await g.setSite('pier');
      check(g.map.key==='pier','Pier failed to load');
      g.beginLevel(5,'new');g.state='playing';
      for(const e of g.enemies.list) e.body.pos.set(35,0,-35);
      p.body.pos.set(0,0,40);p.body.onGround=true;p.shield=15;
      p.yaw=Math.PI;p.pitch=-.22;p.applyCamera();p.avatar.update(0);
      w.current='frag';w.resetTransient();w.frags=1;input.ads=true;
      g.render();
      const cross=g.ui.el.cross,water=g.translate('throw.water');
      check(n.guide.water && !n.guide.danger && cross.classList.contains('throw-water') &&
        cross.dataset.water===water,'Missing water preview');
      check(!f.splashes.history.length && !t.sounds.some(s=>s.kind==='splash'),'Preview made an impact');
      input.ads=false;g.render();
      check(!cross.classList.contains('throw-water'),'Water prompt stuck');
      const frag=n.spawn('frag',0,1.6,40,0,1,17);
      const smoke=n.spawn('smoke',1,1.6,40,1,3,10);
      const guard=g.enemies.list[0];
      guard.threat=frag;guard.state='evade';
      g.enemies.scanThreats();
      check(!guard.threat && guard.state!=='evade','Patrol fled from a sinking grenade');
      const frames=[];
      for(let i=0;i<=140;i++) {
        g.time=i/60;
        if(i) n.update(1/60);
        if(i===10) {
          w.current='pistol';w.cool=0;w.pending=null;
          input.firePressed=true;w.update(1/60);input.firePressed=false;
        }
        f.update(1/60);p.applyCamera();p.avatar.update(0);t.record(g);
        if(i%10===0) frames.push([g.time,geometry(f.splashes)]);
      }
      const marks=t.surfaces.splashes,cues=t.sounds.filter(s=>s.kind==='splash');
      check(frag.flight.sunk && smoke.flight.sunk && !n.list.length && !n.clouds.length,'Canisters not removed');
      check(marks.length===3 && cues.length===3 && cues.filter(s=>s.value).length===2,'Splash count');
      const line=t.events.find(e=>e.kind==='line' && e.barrel);
      const length=Math.hypot(line.bx-line.ax,line.by-line.ay,line.bz-line.az);
      const arrival=line.time+Math.max(0,length-2.5)/Math.min(340,(length+8.5)/.075);
      check(Math.abs(marks.find(m=>!m.poly.heavy).time-arrival)<1e-7,'water appeared before the tracer');
      for(const [i,{time,poly}] of marks.entries()) {
        const cue=cues[i];
        check(!cue.local && cue.time===time && cue.value===poly.heavy &&
          cue.x===poly.x && cue.y===poly.y && cue.z===poly.z,'Splash audio detached');
      }
      g.finish();r.open();r.seek(0);r.toggleFlight();
      const layer=r.world.surfaces.splashes;
      const seek=time=>{r.seek(time-t.startTime);r.update(performance.now(),'low');};
      let samples=0;
      for(const [time,expected] of frames.reverse()) {
        seek(time);
        const got=geometry(layer);
        check(got.length===expected.length && got.every((v,j)=>Math.abs(v-expected[j])<1e-5),
          'Water geometry changed at '+time);
        samples+=got.length;
      }
      const note=document.getElementById('replay-event');
      for(const entry of r.throws.entries) {
        r.watchThrow(entry);
        const at=entry.launch+entry.flight.end;
        seek(at);
        check(note.textContent===water && layer.mesh.visible,'Missing water impact caption');
        seek(at-.001);
        check(note.textContent!==water,'Water caption shown before contact');
      }
      r.toggleShots();r.update(performance.now(),'low');
      const shot=r.world.shot,impact=cues.find(e=>!e.value);
      check(!r.orbit.throws && r.shots.length===1 && shot.result==='water' &&
        Math.abs(shot.z+shot.dz*shot.distance-impact.z)<1e-5 &&
        note.textContent.includes(g.translate('shot.water')),'bullet did not stop at the water');
      return {frames:frames.length,samples,impacts:marks.length,throws:r.throws.entries.length};
    } finally {
      r.close();g.state='paused';g.toMenu();g.setMode(mode);
      if(g.map.key!==site) await g.setSite(site);
      sound.init=init;sound.ready=ready;
      input.ads=ads;input.firePressed=firePressed;
    }
  });
  assert.ok(result.samples>500 && result.throws===2,JSON.stringify(result));
  return result;
}
