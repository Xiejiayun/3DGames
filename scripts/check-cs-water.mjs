import assert from 'node:assert/strict';

// Two canisters in the air and a pistol shot falling between them.
// Compare the live effect with a backwards seek, including the first
// and last empty frames and the flight camera's impact boundary.
export async function checkWaterReplay(page) {
  const result=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,p=g.player,w=g.weapons,n=g.grenades,f=g.fx,r=g.replay,t=r.tape;
    const {mode,sound,input,random}=g,site=g.map.key,{init,ready}=sound,{ads,fire,firePressed}=input;
    const update=g.enemies.update;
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
      const summary={frames:frames.length,samples,impacts:marks.length,throws:r.throws.entries.length};
      r.close();g.state='paused';g.toMenu();

      // Fire across the pier, with the ejection port facing open water.
      // Check both views as the case drops into the harbour and on rewind.
      g.random=new random.constructor(26512);
      g.beginLevel(1,'new');g.state='playing';g.random.begin(26512);
      g.enemies.update=()=>{};
      p.body.pos.set(4,.34,41.58);p.body.onGround=true;p.body.vel.set(0,0,0);
      p.shield=99;p.yaw=-Math.PI/2;p.pitch=0;p.applyCamera();p.avatar.update(0);
      w.current='ar';w.resetTransient();input.ads=false;
      for(let i=0;i<204;i++) {
        input.fire=input.firePressed=i===15;
        g.step(1/60);
        input.fire=input.firePressed=false;
      }
      const rings=t.surfaces.splashes.filter(v=>v.poly.brass);
      const drops=t.sounds.filter(v=>v.kind==='splash' && v.amount>0);
      check(g.stats.shots===1 && rings.length===1 && drops.length===1,'Expected one case in the water');
      const [{time,poly}]=rings,[drop]=drops;
      check(drop.amount===.041 && drop.time===time && drop.x===poly.x && drop.y===poly.y &&
        drop.z===poly.z && poly.y===g.map.water.position.y,'Case splash sound detached');
      g.finish();r.open();r.play(false);r.switchTrack(false);
      const brass=r.world.brass.mesh,point=p.body.pos.clone();
      for(const follow of [false,true]) {
        r.view(follow);
        for(const lag of [-.001,-.00001,0,.04,.55,.65,0,-.00001]) {
          seek(time+lag);
          check(brass.count===(lag<0 ? 1 : 0),'Submerged or missing case at '+lag);
          check(!!r.world.surfaces.splashes.mesh?.visible===(lag>=0 && lag<.56),'Incorrect case ripple at '+lag);
          if(lag===-.00001) {
            point.fromArray(brass.instanceMatrix.array,12);
            check(point.y>=poly.y-.00001 && point.distanceTo(poly)<.002,'Case missed its ripple');
          }
        }
      }
      return summary;
    } finally {
      r.close();g.state='paused';g.toMenu();g.setMode(mode);
      if(g.map.key!==site) await g.setSite(site);
      sound.init=init;sound.ready=ready;
      g.random=random;g.enemies.update=update;
      input.ads=ads;input.fire=fire;input.firePressed=firePressed;
    }
  });
  assert.ok(result.samples>500 && result.throws===2,JSON.stringify(result));
  return result;
}
