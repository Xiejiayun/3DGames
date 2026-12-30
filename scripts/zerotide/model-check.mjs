// Same map, heading, daylight, step and camera in the original and the candidate.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, output, probe, replaceOnce, source } from './browser.mjs';

const [, , file = source, name = 'candidate'] = process.argv;
assert(/^[\w-]+$/.test(name));
const dir = join(output, 'model');
mkdirSync(dir, { recursive: true });
const browser = await launch();
try {
  const { page, errors } = await probe(browser, { file, boot: true,
    expose: 'jr,G1,',
    edit: html => replaceOnce(replaceOnce(html, 'this.acc+=t*this.speed', 'this.acc+=0'),
      'seed:Math.floor(Math.random()*2147483647)', 'seed:1741') });
  for (const selector of ['[data-do="campaign"]', '[data-do="deploy"]', '[data-skip]']) await page.locator(selector).click();
  await page.waitForFunction(() => !!zt.game && !zt.game.locked);
  const info = await page.evaluate(async () => {
    const { game, jr } = zt, { s, view } = game;
    const hangar = await jr('hangar'), ferry = hangar.entries.ferry;
    const f = s.entry(s.mission.ferry);
    game.command('army');
    game.issue(s.sites[2], s.sites[2], false);
    while (s.mission.stage !== 1 && s.ticks < 500) game.simulate();
    game.command('escort');
    while (s.ticks < 300) game.simulate();
    game.refresh();
    view.jump(f);
    return { nodes: Object.keys(hangar.entries).length, vertices: ferry.g.attributes.position.count,
      indices: ferry.g.index.count, ranges: ferry.meta.ranges, anchor: [f.x, f.z, f.facing],
      camera: [view.zoom, view.yaw], health: f.hp, tick: s.ticks };
  });
  assert.equal(info.nodes, 120);
  assert.equal(info.vertices, 25326);
  assert.equal(info.indices, 63318);
  assert.deepEqual(info.ranges, [43434, 35676]);
  await page.addStyleTag({ content: '#hud,#marks,#live,#tooltip{visibility:hidden!important}' });
  for (const [zoom, yaw, label] of [[info.camera[0], info.camera[1], 'desktop'], [69, .34, 'wide'],
    [115, .34, 'overview'], [14, .34, 'detail'], [14, .34 - Math.PI, 'port']]) {
    await page.evaluate(async ({ zoom, yaw }) => {
      const v = zt.game.view;
      v.zoom = v.aimZoom = zoom;
      v.yaw = v.aimYaw = yaw;
      v.calc();
      for (let i = 0; i < 5; i++) await new Promise(resolve => requestAnimationFrame(resolve));
    }, { zoom, yaw });
    await page.screenshot({ path: join(dir, name + '-' + label + '.png') });
  }
  console.log(name, info);
  writeFileSync(join(dir, name + '.json'), JSON.stringify(info, null, 2));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
