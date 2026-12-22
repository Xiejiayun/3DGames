import assert from 'node:assert/strict';

export async function checkCrossfire(page) {
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT,p=g.player,{mode}=g,{ready,init}=g.sound;
    const update=g.enemies.update;
    g.sound.init=()=>{};g.sound.ready=false;g.setMode('classic');g.beginLevel(1,'new');g.state='playing';
    g.ui.hide('start');g.ui.show('hud');
    g.enemies.update=()=>{};
    try {
      const pi=Math.PI,live=g.ui.el.dirs,replay=g.replay;
      const steps=count=>{for(let k=0;k<count;k++)g.advancePlay(.025);};
      const shot=(angle,height,value=1)=>{
        const source=p.eye.clone();
        source.x+=Math.sin(angle)*15;source.z-=Math.cos(angle)*15;source.y+=height;
        p.takeDamage(value,'bullet',source,'ALPHA');
        source.x+=20;
      };
      const read=root=>[...root.children].map(a=>[a.style.transform,a.dataset.level,a.classList.contains('heavy')]);
      steps(5);
      shot(pi-.04,-5);shot(-pi+.02,-5);shot(pi*.5,0);
      shot(0,5,30);
      for(let k=0;k<8;k++) {steps(1);shot(-pi*.5+.01*k,0);}
      steps(1);g.ui.update(0);
      const mid=g.time,arcs=read(live);
      const show=live.querySelector('[data-level="1"]');
      const solid=getComputedStyle(show,'::before').maskImage.includes('radial-gradient');
      const pulse=Number(show.style.opacity);
      let error=0,lean=0;
      for(const yaw of [0,pi*.47,pi,-2.4,pi*7]) {
        p.yaw=yaw;g.ui.update(0);
        const rect=show.firstChild.getBoundingClientRect();
        const actual=Math.atan2(rect.x+rect.width/2-innerWidth/2,innerHeight/2-rect.y-rect.height/2);
        error=Math.max(error,Math.abs(Math.atan2(Math.sin(actual-yaw),Math.cos(actual-yaw))));
        lean=Math.max(lean,Math.abs(rect.width-17),Math.abs(rect.height-15));
      }
      const frozen=pulse===Number(show.style.opacity) && JSON.stringify(read(live))===JSON.stringify(arcs);
      steps(52);g.ui.update(0);
      const faded=live.hidden && !live.childElementCount;
      g.finish();replay.open();replay.play(false);
      const review=document.getElementById('replay-dir');
      const seek=time=>{replay.seek(time-replay.track.startTime);replay.update(performance.now(),'low');};
      seek(mid);
      const same=JSON.stringify(read(review))===JSON.stringify(arcs);
      seek(.04);const early=review.hidden;
      seek(mid);const back=JSON.stringify(read(review))===JSON.stringify(arcs);
      replay.close();
      return {arcs,solid,error,lean,frozen,faded,same,early,back,cleared:!review.childElementCount};
    } finally {
      if(g.state==='replay') g.replay.close();
      g.enemies.update=update;g.state='paused';g.toMenu();g.setMode(mode);
      g.sound.init=init;g.sound.ready=ready;
    }
  });
  assert.equal(result.arcs.length,4);
  assert.deepEqual(result.arcs.map(a=>a[1]).sort(),['-1','0','0','1']);
  assert.equal(result.arcs.filter(a=>a[2]).length,1);
  assert.ok(result.error<.005 && result.lean<.1,JSON.stringify(result));
  for(const k of ['solid','frozen','faded','same','early','back','cleared']) assert.ok(result[k],k);
  return result;
}
