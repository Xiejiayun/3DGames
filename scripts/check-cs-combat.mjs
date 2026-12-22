// Simulate input transitions between animation frames and trace against the
// actual articulated models. Keep the browser's real collision world and HUD.
export async function checkCombat(page) {
  return page.evaluate(() => {
    const g = MIDNIGHT_PORT, w = g.weapons, i = g.input, p = g.player;
    const previous = { fallback:i.fallback, ready:g.sound.ready, faction:g.faction, mode:g.mode };
    const check = (ok, what) => { if (!ok) throw new Error('Combat: ' + what); };
    const press = down => document.dispatchEvent(new MouseEvent(down ? 'mousedown' : 'mouseup', {button:0}));
    const counts = {}, poses = [];
    const begin = () => {
      g.beginLevel(1,'new');
      g.state = 'playing';
      p.update(0);
    };
    i.fallback = true;
    g.setMode('classic');
    for (const [faction, rpm] of [['ct',740],['t',600]]) {
      g.setFaction(faction);
      g.sound.ready = false;
      begin();
      press(true); press(false); w.update(1/30);
      check(g.stats.shots === 1, 'lost a short click');
      for (let k=0; k<10; k++) w.update(1/30);
      check(g.stats.shots === 1, 'released trigger repeated');
      counts[faction] = [];
      for (const fps of [20,24,30,40,60,90,120,144,240]) {
        w.reset();
        press(true);
        for (let frame=0; frame<fps*1.6; frame++) {
          w.update(1/fps);
          const expected = 1 + Math.floor(frame*rpm/(60*fps)+1e-7);
          check(30-w.inv.ar.mag === expected, faction+' cadence at '+fps+' fps, frame '+frame);
        }
        counts[faction].push(30-w.inv.ar.mag);
        press(false);
      }
      w.reset();
      press(true);
      for (let frame=0; frame<110; frame++) w.update(1/30);
      check(w.reloading, 'reload on empty while holding');
      press(false);
      g.ui.update(1/30);
      const ammo = document.querySelector('#ammo');
      check(ammo.classList.contains('loading') && parseFloat(ammo.style.getPropertyValue('--reload')) > 0,'reload readout');
      for (let frame=0; frame<75; frame++) w.update(1/30);
      check(!w.reloading && w.inv.ar.mag===30 && w.inv.ar.reserve===30, 'automatic refill');
      w.sprintBlend = 1;
      press(true); press(false); w.update(1/60);
      check(w.fireBuf>0 && !w.canSprint(), 'sprint release');
      i.release();
      for (let frame=0; frame<20; frame++) w.update(1/60);
      check(w.inv.ar.mag===30, 'paused press fired on resume');

      for (const e of g.enemies.list.slice(0,2)) {
        const a = g.enemies, others = a.list;
        a.list = [e];
        e.body.pos.set(0,0,0); e.yaw = 0; e.animate(0);
        const trace = (x,y,far=12) => a.raycast(x,y,-6,0,0,1,far)?.zone;
        check(trace(0,1.65)==='head' && trace(0,1.2)==='body' && trace(-.095,.32)==='legs', e.name+' standing');
        check(!trace(0,.32) && !trace(0,1.65,5), 'leg gap or cover ignored');
        e.kneel = true; e.kneelK = 1; e.animate(0);
        check(!trace(0,1.65) && trace(0,1.29)==='head', e.name+' kneeling');
        e.kneel = false; e.kneelK = 0; e.speedNow = 5; e.walk = Math.PI/2;
        e.yaw = Math.PI/2; e.animate(0);
        const head = e.rig.head.localToWorld(e.body.pos.clone().set(0,.095,0));
        check(trace(head.x,head.y)==='head','turning and leaning');
        poses.push(e.rig.damageParts[0].name.split('_')[0]);
        a.list = others;
      }
      g.state = 'paused'; g.toMenu();
    }
    g.setFaction(previous.faction); g.setMode(previous.mode);
    begin();
    w.throwNade('frag'); w.select('pistol');
    for (let k=0; k<40; k++) w.update(1/60);
    check(w.frags===0 && g.grenades.list.length===1 && w.current==='pistol', 'switch lost a throw');
    w.throwNade('smoke');
    check(w.smokes===1, 'throw cooldown ignored');
    press(true);
    for (let k=0; k<30; k++) w.update(1/30);
    press(false);
    check(w.inv.pistol.mag===14, 'single fire repeated');
    w.throwNade('smoke');
    p.alive = false;
    for (let k=0; k<12; k++) w.update(1/60);
    check(w.smokes===1 && g.grenades.list.length===1, 'throw after death');
    g.state='paused'; g.toMenu();
    i.fallback = previous.fallback; g.sound.ready = previous.ready;
    return {counts,poses};
  });
}
