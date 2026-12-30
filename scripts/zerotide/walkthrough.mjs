// Offline input walkthrough. Keep rendering, pause only the simulation accumulator between
// screenshots. Advance by the game's own simulate() method, without changing resources or units.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, output, probe, replaceOnce, source } from './browser.mjs';

const [, , file = source, folder = 'walkthrough', ...cases] = process.argv;
assert(/^[\w-]+$/.test(folder));
const dir = join(output, folder);
mkdirSync(dir, { recursive: true });
const browser = await launch();

async function play(device, story = 'win') {
  assert(['desktop', 'landscape', 'mobile', 'small'].includes(device) && ['win', 'loss', 'lost', 'medal'].includes(story));
  const touch = device !== 'desktop';
  const medal = story === 'medal', victory = medal || story === 'win', seed = medal ? 2026 : 1741;
  const viewport = device === 'mobile' ? { width: 390, height: 844 } :
    device === 'small' ? { width: 320, height: 568 } :
    device === 'landscape' ? { width: 844, height: 390 } : { width: 1280, height: 720 };
  const { page, errors } = await probe(browser, { file, boot: true, viewport, touch,
    edit: html => replaceOnce(replaceOnce(html, 'this.acc+=t*this.speed', 'this.acc+=0'),
      'seed:Math.floor(Math.random()*2147483647)', 'seed:' + seed) });
  const key = device + '-' + story;
  const states = [];
  const click = async selector => {
    const element = page.locator(selector).first();
    if (touch) await element.tap({ timeout: 15000 });
    else await element.click({ timeout: 15000 });
  };
  const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const snapshot = async label => {
    if (!/unavailable|repaired/.test(label)) {
      await page.waitForFunction(() => !document.querySelector('#live').textContent, null, { timeout: 6000 });
    }
    if (/end|review/.test(label)) {
      await page.evaluate(async () => {
        const animations = document.querySelector('#modal').getAnimations({ subtree: true });
        await Promise.all(animations.filter(a => a.effect.getTiming().iterations !== Infinity).map(a => a.finished));
      });
    }
    await frames();
    assert.deepEqual(errors, []);
    const state = await page.evaluate(() => {
      const g = zt.game, { s, view } = g, f = s.entry(s.mission.ferry);
      const ui = document.querySelector('.mission-unit');
      const card = ui.getBoundingClientRect(), radar = document.querySelector('.map-area').getBoundingClientRect();
      const nodes = [...ui.querySelectorAll('.ms-cap,#order-line,#order-sub,#ferry-counts strong,#convoy')];
      const overflow = nodes.filter(n => n.offsetWidth && n.scrollWidth > n.clientWidth + 2).map(n => n.id);
      const overlap = card.left < radar.right && radar.left < card.right && card.top < radar.bottom && radar.top < card.bottom;
      return { tick: s.ticks, stage: s.mission.stage, charge: s.mission.charge, hp: f?.hp || 0, zoom: view.zoom,
        follow: !!view.followId, intent: g.intent, commands: g.history.length, end: s.over?.reason,
        title: document.querySelector('#order-line').innerText, tip: document.querySelector('#order-sub').innerText,
        counts: document.querySelector('#ferry-counts')?.innerText, coach: [...document.querySelectorAll('#hud .coach')].map(e => e.dataset.c),
        live: document.querySelector('#live').textContent, achievement: document.querySelector('.achievement')?.innerText,
        advice: document.querySelector('.rv-advice')?.innerText, gold: Math.floor(s.sides[0].gold), crystal: Math.floor(s.sides[0].crystal),
        overflow, overlap };
    });
    const shot = key + '-' + label + '.png';
    console.log(shot, state.tick, state.title, state.tip, state.coach);
    await page.screenshot({ path: join(dir, shot) });
    states.push({ shot, seed, viewport, ...state });
    writeFileSync(join(dir, key + '.json'), JSON.stringify(states, null, 2));
    assert(state.coach.length <= 1);
    assert.deepEqual(state.overflow, []);
    assert(!state.overlap, 'Mission / map overlap');
    return state;
  };
  const advance = async (tick, stop = '') => {
    const step = await page.evaluate(({ tick, stop }) => {
      const g = zt.game, s = g.s, f = s.entry(s.mission.ferry);
      while (s.ticks < tick && !s.over) {
        if (stop === 'load' && s.mission.stage === 1) break;
        if (stop === 'hurt' && s.mission.stage === 2 && Math.ceil(f.hp * 100 / f.max) < 64) break;
        if (stop === 'danger' && s.units.some(u => u.team && u.target === f.id && s.visible(0, u.x, u.z))) break;
        if (stop === 'lost' && s.sites[2].owner !== 0) break;
        if (stop === 'retake' && s.sites[2].owner === 0 && !s.sites[2].contest) break;
        s.events.length = 0;
        g.view.beforeStep();
        g.simulate();
      }
      g.refresh();
      return { tick: s.ticks, hp: f.hp, seed: s.seed, stage: s.mission.stage, charge: s.mission.charge, end: s.over };
    }, { tick, stop });
    await frames();
    return step;
  };
  const aim = async target => {
    await page.waitForFunction(t => {
      const { view, s } = zt.game, u = t === 'C' ? s.sites[2] : s.entry(s.mission.ferry);
      const p = view.to(u.x, u.z, 0);
      return Math.abs(p.x - view.w / 2) < (t === 'C' ? 6 : view.w * .21) && Math.abs(p.y - view.h / 2) < view.h * .18;
    }, target);
    const { x, y } = await page.evaluate(t => {
      const { view, s } = zt.game, u = t === 'C' ? s.sites[2] : s.entry(s.mission.ferry);
      return view.to(u.x, u.z, t === 'C' ? 2.3 : 0);
    }, target);
    if (touch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y, { button: target === 'C' ? 'right' : 'left' });
    await frames();
  };
  try {
    await click('[data-do="campaign"]');
    await click('[data-do="deploy"]');
    await click('[data-skip]');
    await page.locator('[data-c="army"]').waitFor();
    await page.waitForFunction(() => zt.game && !zt.game.locked);
    await advance((story === 'lost' ? 55 : 3) * 15);
    if (victory) await snapshot('01-objective');
    if (touch) await click('[data-c="army"]');
    else await page.keyboard.press('g');
    await page.waitForFunction(() => zt.game.sel.size === 27);
    if (touch) await click('[data-c="objective"]');
    else await page.keyboard.press('o');
    await page.waitForFunction(() => !zt.game.view.camTarget);
    if (victory) await snapshot('02-target');
    await aim('C');
    assert.equal(await page.evaluate(() => zt.game.history[0]?.[3]), 'capture');
    const load = await advance(1700, 'load');
    assert.equal(load.stage, 1);
    if (story === 'lost') {
      // Withdraw with a regular move order so the enemy can actually take the station.
      await page.evaluate(() => zt.game.issue({ x: -67, z: 6 }, null, false));
      const lost = await advance(1600, 'lost');
      assert.equal(lost.stage, 1);
      const paused = await advance(lost.tick + 23);
      assert.equal(paused.charge, lost.charge);
      assert.match((await snapshot('01-paused')).title, /失守.*装船已暂停/);
      await page.evaluate(() => { const g = zt.game, c = g.s.sites[2]; g.command('army'); g.issue(c, c, false); });
      const back = await advance(2700, 'retake');
      assert(back.charge > paused.charge);
      await snapshot('02-resumed');
      return;
    }
    if (victory) await snapshot('03-loading');
    await click('[data-c="escort"]');
    assert.deepEqual(await page.evaluate(() => zt.game.history[1].slice(2, 4)), [[51, 52], 'escort']);
    await advance(load.tick + 12);
    await page.waitForFunction(() => !zt.game.view.camTarget);
    if (victory) assert.match((await snapshot('04-closing')).counts, /已下令\s*2舰 0机\s*正在接近\s*1舰 0机\s*在侧护卫\s*1舰 0机/);
    if (medal) {
      await advance(load.tick + 45);
      if (touch) {
        await click('[data-c="cancel"]:visible');
        assert.match((await snapshot('04a-planes')).tip, /点「空军」/);
        await click('[data-c="planes"]');
      } else await page.keyboard.press('f');
      assert.match((await snapshot('04b-send')).tip, /点「护航」/);
      await click('[data-c="escort"]');
      assert.deepEqual(await page.evaluate(() => zt.game.history[2].slice(2, 4)), [[50], 'escort']);
    }
    await click('#convoy');
    await advance(load.tick + 150);
    if (victory) assert.match((await snapshot('05-escort')).counts, medal ? /已下令\s*2舰 1机/ : /在侧护卫\s*2舰 0机/);
    await advance(1250, 'danger');
    if (victory) {
      await page.waitForFunction(() => Math.abs(zt.game.view.x - zt.game.s.entry(zt.game.s.mission.ferry).x) < 5);
      assert.match((await snapshot('06-contact')).title, /来袭/);
      const low = await advance(1700, 'hurt');
      assert.equal(low.tick, medal ? 1667 : 1330);
      await page.waitForFunction(() => Math.abs(zt.game.view.x - zt.game.s.entry(zt.game.s.mission.ferry).x) < 5);
      const before = await snapshot('07-damage');
      if (touch) await click('#skill-aid');
      else await page.keyboard.press('c');
      assert.equal((await snapshot('08-aim')).intent, 'aid');
      await aim('ferry');
      const after = await snapshot('09-repaired');
      assert(after.hp > low.hp && after.commands === (medal ? 4 : 3));
      assert.match(after.live, /归港号已抢修/);
      assert.equal(after.gold, before.gold - 260);
      assert.equal(after.crystal, before.crystal - 4);
      if (touch) await click('#skill-aid');
      else await page.keyboard.press('c');
      assert.equal((await snapshot('10-unavailable')).intent, '');
      assert.match(await page.locator('#live').textContent(), /冷却 66 秒/);
      assert.equal(await page.locator('#skill-aid b').textContent(), '66');
    }
    const finish = await advance(4000);
    await page.locator('[data-do="review-0"]').waitFor();
    assert.equal(finish.end.won, victory);
    assert.equal(finish.end.optional, medal);
    const end = await snapshot('11-end');
    if (victory) assert.match(end.achievement, medal ? /获得勋章.*86%/ : /未达成.*40%/);
    await click('[data-do="review-0"]');
    await page.locator('.rv-advice').waitFor();
    assert.match(await page.locator('.rv-advice').innerText(), medal ? /跌破.*在侧.*资金.*潮晶.*下局/s : /01:19.*在侧.*资金.*潮晶.*下局/s);
    await snapshot('12-review');
    await click('.rv-events [data-event]:has-text("跌破")');
    await page.waitForFunction(() => !!zt.game?.player && !zt.game.player.seeking && !zt.game.locked);
    assert(!await page.evaluate(() => !!document.querySelector('#hud .coach')));
    await snapshot('13-replay');
  } finally {
    await page.close();
    assert.deepEqual(errors, []);
  }
}

try {
  for (const id of cases.length ? cases : ['desktop-win', 'mobile-win', 'desktop-lost', 'mobile-loss', 'landscape-win', 'mobile-medal']) {
    await play(...id.split('-'));
  }
} finally {
  await browser.close();
}
