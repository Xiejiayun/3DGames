import assert from 'node:assert/strict';

// Uses the built-in input bindings, level transitions, Blender footprints and
// physics mover. Advance escorts separately from the random combat simulation
// so each route is reproducible across browsers and frame rates.
export async function checkRescue(page) {
  const defaults = await page.evaluate(() => {
    const g = window.MIDNIGHT_PORT;
    return [g.mode, g.map.key, g.actorName, g.fitting.active];
  });
  assert.deepEqual(defaults, ['rescue', 'pier', 'Osprey', 'Osprey']);
  const stage = await page.locator('#actor-stage').boundingBox();
  const x = stage.x + stage.width/2, y = stage.y + stage.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+120,y);
  await page.mouse.up();
  assert.ok(await page.evaluate(() => MIDNIGHT_PORT.fitting.spin > 1));
  const report = await page.evaluate(async () => {
    const { route } = await import('./assets/cs/rescue.js');
    const g = window.MIDNIGHT_PORT, op = g.rescue;
    const player = g.player.body;
    const check = (condition, reason) => {
      if (!condition) throw new Error(g.map.key + ': ' + reason);
    };
    const key = (code, down) => document.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
    const click = (by, value) => document.querySelector('[data-' + by + '="' + value + '"]').click();
    const free = (p, world) => world.bodyFree(p.x,p.y,p.z,.36,1.8);
    const sites = [], suits = [], results = [];
    for (const img of document.querySelectorAll('.locations img, .sides img')) {
      await img.decode();
      check(img.naturalHeight >= 150, 'missing lobby art ' + img.src);
    }
    for (const name of ['Rime','Ember','Dune','Osprey']) {
      click('suit', name);
      const pressed = document.querySelectorAll('.sides [aria-pressed="true"]');
      check(pressed.length === 1 && pressed[0].dataset.suit === name, 'suit state');
      check(g.actorName === name && g.weapons.builtFor === name && g.fitting.active === name, 'wardrobe mismatch');
      const expected = g.faction === 'ct' ? ['Ember','Dune'] : ['Osprey','Rime'];
      for (const [i,actor] of g.enemies.list.entries()) {
        const model = expected[i%2] + '_Head';
        check(actor.group.getObjectByName(model)?.geometry === g.assets.cast.getObjectByName(model)?.geometry, model);
      }
      suits.push(name);
    }
    click('mode','classic');
    for (const map of g.maps) {
      click('site',map.key);
      check(g.map === map && g.world === map.world && g.enemies.nav === map.nav, 'wrong active map');
      check(g.maps.filter(m => m.scene.parent === g.scene).length === 1, 'inactive maps in scene');
      const nodes = map.nav.nodes, seen = new Set([0]), stack = [0];
      while (stack.length) {
        for (const {to} of nodes[stack.pop()].links) {
          if (!seen.has(to)) { seen.add(to); stack.push(to); }
        }
      }
      check(seen.size === nodes.length, 'disconnected walk graph');
      check(nodes.every(n => free(n,map.world)) && free(map.spawn,map.world), 'blocked node');
      for (const n of [1,5,8]) {
        g.beginLevel(n,'new');
        check(!op.group.visible && g.enemies.list.length === ({1:8,5:15,8:17})[n], 'classic roster');
        check(g.enemies.list.every(e=>free(e.body.pos,map.world)), 'blocked actor');
        check(g.manifest.target && free(g.manifest.target,map.world), 'missing manifest');
      }
      g.state='paused'; g.toMenu();
      sites.push({ key:map.key, nodes:seen.size });
    }
    click('mode','rescue');
    click('site','pier');
    const previous = g.input.fallback;
    g.input.fallback = true;
    g.start();
    let dt = 1/60;
    const tick = (x=0,z=0) => {
      g.elapsed += dt; g.time += dt;
      player.vel.x=x; player.vel.z=z;
      g.world.moveBody(player,dt);
      g.manifest.update(); op.update(dt);
      for (const who of op.people) {
        if (who.active) check(g.world.bodyFree(who.pos.x,who.pos.y,who.pos.z,who.body.radius,who.body.height), 'escort crossed wall');
      }
    };
    const stay = seconds => {
      for (let t=0; t<seconds && g.state==='playing'; t+=dt) tick();
    };
    const walk = (position) => {
      const path = route(g.map,player.pos,position);
      check(path.length, 'no walkable path to ' + [position.x,position.y,position.z]);
      for (const p of path) {
        let frames=0;
        while (g.state==='playing' && Math.hypot(p.x-player.pos.x,p.z-player.pos.z)>.08) {
          const x=p.x-player.pos.x, z=p.z-player.pos.z, k=Math.min(1/dt,6.45/Math.hypot(x,z));
          tick(x*k,z*k);
          check(++frames<12/dt,'stalled walking to ' + [p.x,p.z]);
        }
      }
      stay(.38);
    };
    const interact = goal => {
      walk(goal);
      check(op.close, 'prompt absent');
      key('KeyE',true); stay(.25); key('KeyE',false); tick();
      check(!op.hold && op.focus.position === goal, 'short press triggered');
      key('KeyE',true); stay(.75); key('KeyE',false);
      check(op.focus.position !== goal, 'hold did not register');
    };
    for (const [index,site] of sites.entries()) {
      dt = 1 / [30,60,120][index];
      check(g.state === 'playing' && g.level === index+1 && g.map.key === site.key, 'wrong next mission');
      check(g.enemies.list.length === [4,5,7][index], 'rescue roster');
      check(op.group.visible && op.path.length && op.trail.mesh.count, 'no guidance');
      g.step(dt);
      key('Tab', true); g.ui.update(dt);
      check(!document.querySelector('#route-sheet').hidden && document.querySelector('#route-sheet').height>300,'map sheet');
      key('Tab', false); g.ui.update(dt);
      if (!index) {
        const startCash = g.player.cash;
        interact(op.focus.position);
        check(op.linked === 1, 'escort not linked');
        g.finish(); check(g.state==='dead' && !op.result, 'false victory');
        g.retryLevel();
        check(g.elapsed===0 && !op.linked && !op.atExit && g.player.cash===startCash && op.people[0].pin.visible,'retry state');
        // Clearing the roster alone cannot end a rescue mission.
        for (const e of g.enemies.list) e.alive = false;
        g.onEnemyKilled(g.enemies.list[0], {by:'test'});
        check(!g.endWin && g.endT===0, 'classic victory leaked');
      }
      if (op.locked) {
        walk({x:op.relay.position.x,y:0,z:op.relay.position.z});
        key('KeyE',true); stay(.8); key('KeyE',false);
        check(op.locked && !op.close && !op.hold,'relay triggered below bridge');
        g.pause(); g.retryLevel();
        interact(op.focus.position);
        check(!op.locked && op.screen.visible && !op.relay.visible, 'bridge relay');
      }
      // Walk to the far civilian first on the market to exercise both orders.
      if (site.key === 'souk') interact(op.people[1].pin.position);
      while (op.linked < op.count) interact(op.focus.position);
      check(op.phase === 'escort' && op.exit.visible, 'missing extraction');
      if (!g.manifest.found) walk(g.manifest.target);
      check(g.manifest.found, 'manifest not collected');
      walk(op.exit.position);
      stay(25);
      check(g.state==='won' && op.inside === op.count && op.extraction>=1, 'failed to regroup');
      check(op.result?.stars===3 && op.best?.seconds===op.result.seconds, 'score mismatch');
      check(document.querySelector('#end-stars').textContent==='★★★', 'results');
      results.push({ site:site.key, rescued:op.inside, seconds:op.result.seconds, stars:op.result.stars });
      g.nextLevel();
    }
    check(g.map.key === 'pier' && g.level===1 && !g.medals.length,'replay');
    g.pause(); g.toMenu();
    click('site','summit'); g.start();
    check(op.locked && g.map.key==='summit', 'starting site preference');
    g.pause(); g.toMenu();
    check(!op.group.visible && g.state==='menu','return to lobby');
    g.input.fallback = previous;
    return {sites,suits,results};
  });
  assert.deepEqual(report.results.map(v=>v.rescued),[1,2,2]);
  return report;
}
