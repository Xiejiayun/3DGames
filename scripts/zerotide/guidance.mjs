import assert from 'node:assert/strict';
import { launch, probe } from './browser.mjs';

const browser = await launch();
try {
  const { page, errors } = await probe(browser, { expose: 'bv,ferryRoster,ferryAid,ferryPercent,ferryThreat,ferryReview,ferryTrack,Ho,' });
  const results = await page.evaluate(() => {
    const { Yn, V, Ne, bv, ferryRoster, ferryAid, ferryPercent, ferryThreat, ferryReview, ferryTrack, Ho } = zt;
    const checks = [];
    const check = (ok, name) => {
      if (!ok) throw Error(name);
      checks.push(name);
    };
    document.querySelector('#hud').innerHTML =
      '<div class="mission-unit"><button class="objective"><div id="mission-caption"></div><b id="order-line"></b></button></div>';
    const s = new Yn({ chapter: 0, seed: 1741, level: 1 }), side = s.sides[0], c = s.sites[2];
    const f = s.entry(s.mission.ferry), ship = s.entry(51), cutter = s.entry(52), jet = s.entry(50);
    const game = { s, view: { within: () => true, to: () => ({ x: 30, y: 30 }), w: 1200, h: 720 }, pref: {}, intent: '' };
    const order = () => document.querySelector('#order-line').innerText;
    const hint = (selection = [], touch = false) => bv(game, selection, touch);
    const positions = game.view.positions = new Map();
    const roster = () => ferryRoster(s, f, V, positions);
    check(hint()[0].includes('27') && hint()[1] === 'army' && order().includes('C 站'), 'ground count and target');
    check(hint([ship], true)[1] === 'cancel' && hint([ship])[0].includes('按 G'), 'selection mismatch');
    s.mission.stage = 1;
    s.mission.charge = 16.1;
    c.owner = 1;
    hint([s.entry(21)]);
    check(order().includes('失守') && order().includes('装船已暂停'), 'lost control');
    c.owner = 0;
    c.contest = true;
    check(hint()[1] === 'site:2' && order().includes('装船已暂停'), 'contested control');
    c.contest = false;
    check(hint()[1] === 'escort' && hint()[0].includes('2 舰 1 机') && order().includes('8 秒'), 'available roster and remaining seconds');
    s.give([ship], 'escort', f, f.id);
    check(roster().ships.near === 1 && hint([ship])[0].includes('1 艘舰艇'), 'partial fleet');
    s.give([cutter], 'escort', f, f.id);
    check(roster().ships.ordered === 2 && roster().ships.closing === 0 && roster().ships.near === 1, 'ordered vs alongside');
    cutter.vel = 1;
    const previous = factor => ({ tick:s.ticks, x0:f.x + (cutter.x - f.x) * factor, z0:f.z + (cutter.z - f.z) * factor });
    positions.set(f.id, previous(0));
    positions.set(cutter.id, previous(1.01));
    cutter.facing = Math.atan2(cutter.z - f.z, cutter.x - f.x);
    check(roster().ships.closing === 1 && hint([ship, cutter])[0].includes('1 架飞机'), 'approaching vs unassigned aircraft');
    positions.set(cutter.id, previous(.99));
    check(!roster().ships.closing, 'receding escort');
    positions.set(cutter.id, { ...previous(1.01), tick:s.ticks-1 });
    check(!roster().ships.closing, 'ignore stale pose');
    positions.set(cutter.id, previous(1.01));
    check(hint([ship, cutter], true)[1] === 'cancel' && hint([], true)[1] === 'planes' &&
      hint([jet], true)[1] === 'escort', 'touch air reinforcement path');
    cutter.tideWait = {};
    check(roster().ships.closing === 0, 'waiting does not count as closing');
    jet.todo = [{ mode: 'escort', id: f.id }];
    check(roster().planes.ordered === 1 && !roster().planes.near && !roster().planes.closing, 'queued only');
    jet.todo = [];
    s.give([jet], 'escort', f, f.id);
    jet.x = f.x; jet.z = f.z;
    check(roster().planes.near === 1, 'aircraft alongside');
    s.give([jet], 'stop', jet, 0);
    check(!roster().planes.ordered, 'manual diversion');
    cutter.hp = 0;
    check(roster().ships.ordered === 1 && roster().ships.total === 1, 'dead escort');
    s.mission.stage = 2;
    const hostile = { ...s.entry(83), target:f.id, x:f.x + 9, z:f.z - 9 };
    const visibility = { units:[hostile], visible:() => true, entry:id => s.entry(id) };
    check(ferryThreat(visibility, f) === '东北侧敌舰', 'map direction');
    hostile.target = ship.id;
    check(ferryThreat(visibility, f) === '东北侧敌舰', 'visible threat to escort');
    hostile.target = 0;
    hostile.focus = f.id;
    check(!ferryThreat(visibility, f), 'no predictions from private focus orders');
    visibility.visible = () => false;
    Object.defineProperty(hostile, 'target', { get() { throw Error('Hidden target read'); } });
    check(!ferryThreat(visibility, f), 'no hidden targeting information');
    f.hp = f.max * .7499;
    check(ferryPercent(f.hp, f.max) === '74%' && ferryPercent(.75 * f.max, f.max) === '75%' &&
      Ho(s)[1].includes('74%'), 'medal boundary');
    const aid = () => ferryAid(s, Ne.aid);
    const checkAid = (reason, text) => {
      check(aid().reason === reason && hint()[0].includes(text) && hint()[1] !== 'skill:aid', 'repair ' + reason);
    };
    side.count.radar = 0;
    checkAid('radar', '雷达');
    side.count.radar = 1;
    side.low = true;
    checkAid('power', '供电不足');
    side.low = false;
    side.cd.aid = s.time + 66.00000000000001;
    checkAid('cooldown', '66 秒');
    side.cd.aid = s.time;
    side.gold = 259.99;
    checkAid('gold', '259/260');
    side.gold = 260;
    side.crystal = 3;
    checkAid('crystal', '3/4');
    side.crystal = 4;
    check(!aid().reason && hint()[1] === 'skill:aid' && hint([], true)[0].includes('扳手'), 'repair affordable exactly');
    game.intent = 'aid';
    game.view.within = () => false;
    check(hint()[1] === 'follow', 'aim off camera');
    game.view.followId = f.id;
    check(hint()[0].includes('水面'), 'aim with follow');
    game.intent = 'attackMove';
    check(!hint().length, 'do not override other orders');
    game.intent = '';
    game.pref.hints = false;
    check(!hint().length && document.querySelector('#ferry-counts').hidden, 'guide off');
    game.pref.hints = true;
    const state = JSON.stringify(s.save());
    for (let i = 0; i < 30; i++) hint([ship]);
    check(JSON.stringify(s.save()) === state, 'render has no simulation or RNG side effects');
    const review = { ferry:f, once:new Set(), mark(...args) { this.hit = args; } };
    f.hp = 1590; s.ticks = 300; ferryTrack(review, s, V, Ne.aid);
    f.hp -= 7; s.ticks++; ferryTrack(review, s, V, Ne.aid);
    check(ferryReview(review, 1 / 15).includes('归港号受损') && review.hit[4] === 300, 'fallback loss event before threshold');
    f.hp = 1409; s.ticks++; ferryTrack(review, s, V, Ne.aid);
    side.gold = 0; ship.hp = 0; f.hp = 0; s.ticks++; ferryTrack(review, s, V, Ne.aid);
    check(ferryReview(review, 1 / 15).includes('资金 260') && review.hit[4] === 302 &&
      review.breach.escort.ships.near === 1, 'snapshot survives subsequent spending and deaths');
    for (const chapter of [1, 2, 3, -1]) {
      const other = new Yn({ chapter, seed: 1741, level: 1 });
      for (let i = 0; i < 900 && !other.over; i++) other.tick();
      check(!other.mission.ferry && Ho(other)[0] && !other.over, 'other scenario ' + chapter);
    }
    return checks;
  });
  assert.deepEqual(errors, []);
  console.log('PASS', results.length, 'guide and scenario checks');
} finally {
  await browser.close();
}
