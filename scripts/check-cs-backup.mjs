import assert from 'node:assert/strict';

export async function checkBackup(page){
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT, w=g.weapons, i=g.input, previous=g.mode;
    g.setMode('classic'); g.beginLevel(1,'new'); g.state='playing';
    g.player.update(0);
    const advance=n=>{for(let k=0;k<n;k++) w.update(.01);};
    const trigger=()=>{i.fire=i.firePressed=true; advance(1);};
    const empty=(id,mag=0)=>Object.assign(w.inv[id],{owned:true,mag,reserve:0});
    const reset=()=>{i.release(); w.reset();};
    const checks={};

    empty('ar',1); trigger(); advance(80);
    checks.sidearm=w.current==='pistol' && !w.pending && !w.boltHold && !w.boltK && !i.fire;
    checks.noExtraShot=w.inv.pistol.mag===15;
    trigger();
    checks.freshClick=w.inv.pistol.mag===14;
    reset(); empty('ar',1); trigger(); advance(10); w.select('knife'); advance(90);
    checks.manual=w.current==='knife' && !w.pending;
    reset(); empty('ar',1); trigger(); i.fire=false; advance(10); w.addAmmo(); advance(300);
    checks.pickup=w.current==='ar' && w.inv.ar.mag===30;
    reset(); empty('ar',1); trigger(); advance(10); w.addAmmo(); advance(300);
    checks.held=w.current==='ar' && w.inv.ar.mag>0 && w.inv.ar.mag<30;
    reset(); empty('ar',1); empty('sniper',3); w.prevWeapon='sniper'; trigger(); advance(85);
    checks.previous=w.current==='sniper' && w.inv.sniper.mag===3;
    reset(); empty('ar'); empty('pistol'); trigger(); advance(100); g.ui.update(.01);
    checks.empty=w.current==='ar' && !w.pending && w.frags===1 && w.smokes===1 &&
      document.querySelector('#weapon-name').classList.contains('dry');
    w.give('ar'); g.ui.update(.01);
    checks.restock=!document.querySelector('#weapon-name').classList.contains('dry') && !w.boltHold;
    reset(); empty('pistol'); w.cycle(-1); advance(40);
    checks.cycle=w.current==='knife';
    reset(); empty('ar',1); empty('pistol'); w.inv.pistol.reserve=15; trigger(); advance(350);
    checks.reserve=w.current==='pistol' && w.inv.pistol.mag===15 && !w.boltHold;

    // Firing and holstering a scoped weapon must neither lock the rifle
    // nor allow skipping the sniper interval by swapping back.
    reset(); empty('sniper',3); w.current='sniper'; w.resetTransient();
    trigger(); i.fire=false; w.select('ar'); advance(40);
    checks.independent=w.cool===0;
    trigger(); i.fire=false; w.select('sniper'); advance(40);
    checks.retained=w.cool>.3 && w.cool<.5 && w.inv.ar.mag===29;
    trigger(); i.fire=false; advance(10);
    checks.noBypass=w.inv.sniper.mag===2;
    reset(); g.state='paused'; g.toMenu(); g.setMode(previous);
    return checks;
  });
  for(const [key,value] of Object.entries(result)) assert.equal(value,true,key+' '+JSON.stringify(result));
  return result;
}
