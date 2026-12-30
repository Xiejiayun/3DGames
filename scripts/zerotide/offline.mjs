// Repeated, unmodified file:// loads and chapter isolation in throwaway offline profiles.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, output, probe, source } from './browser.mjs';

const [, , file = source, baseline] = process.argv;
const sha = f => createHash('sha256').update(readFileSync(f)).digest('hex');
const browser = await launch();
const dir = join(output,'offline');
mkdirSync(dir, {recursive:true});
const report = { browser:browser.version(), current:sha(file), base:baseline && sha(baseline), runs:[], chapters:[] };
const action = (page, key) => page.locator('[data-do="' + key + '"]:visible').first().click();
const checkWebGL = async page => {
  await page.locator('#mini').waitFor();
  await page.locator('[data-c="army"]').waitFor();
  await page.keyboard.press('g');
  await page.locator('[data-c="only:tank"]').waitFor();
  assert(await page.locator('#world').evaluate(el => {
    const gl = el.getContext('webgl2');
    return !!(gl?.drawingBufferWidth && gl.drawingBufferHeight && !gl.isContextLost());
  }));
};
try {
  for (let i = 0; i < 5; i++) {
    const files = baseline ? [baseline,file] : [file];
    if (i % 2) files.reverse();
    for (const path of files) {
      const page = await browser.newPage({offline:true, locale:'zh-CN', viewport:{width:1280,height:720}});
      page.setDefaultTimeout(90000);
      const errors = [];
      let requests = 0;
      page.on('request', req => { if (/^https?:/.test(req.url())) requests++; });
      page.on('requestfailed', req => errors.push(req.url().slice(0, 100)));
      page.on('pageerror', error => errors.push(error.message));
      const start = performance.now();
      await page.goto(pathToFileURL(resolve(path)).href);
      await page.locator('[data-do="campaign"]').waitFor();
      const menu = performance.now();
      await action(page,'campaign');
      const deploy = performance.now();
      await action(page,'deploy');
      await page.locator('[data-skip]').click();
      await checkWebGL(page);
      const end = performance.now();
      assert.deepEqual(errors, []);
      assert.equal(requests, 0);
      const result = { version:path === file ? 'current' : 'base', trial:i+1, requests, menuMs:Math.round(menu-start),
        deployMs:Math.round(end-deploy), fullMs:Math.round(end-start) };
      console.log('PASS file://', ...Object.values(result));
      report.runs.push(result);
      await page.close();
    }
  }
  for (const key of ['base','current']) {
    const rows = report.runs.filter(r => r.version === key);
    if (rows.length) {
      report[key + 'MedianMs'] = Object.fromEntries(['menuMs','deployMs','fullMs'].map(k =>
        [k,rows.map(r => r[k]).sort((a,b) => a-b)[2]]));
    }
  }
  for (const chapter of [1,2,3]) {
    const {page,errors} = await probe(browser,{file,boot:true});
    await page.locator('[data-do="campaign"]').waitFor();
    // The sole setup change is to open the chapter list in this ephemeral profile.
    await page.evaluate(() => zt.gr('record',{open:3,medals:{},plays:0,victories:0,finals:[]}));
    await action(page,'campaign');
    assert.equal(await page.locator('.ch-entry').count(),4);
    await action(page,'chapter-' + chapter);
    const title = await page.locator('.brief-title h3').innerText();
    await action(page,'deploy');
    await page.locator('[data-skip]').click();
    await checkWebGL(page);
    assert.equal(await page.locator('.ferry-order, #ferry-counts, #hud .coach').count(),0);
    assert.equal(await page.evaluate(() => zt.game.s.opt.chapter), chapter);
    const objective = await page.locator('#order-line').innerText();
    assert(objective && !objective.includes('归港号'));
    await page.screenshot({path:join(dir,'chapter-' + (chapter + 1) + '.png')});
    await page.keyboard.press('Pause');
    await action(page,'resume');
    assert.deepEqual(errors,[]);
    report.chapters.push({title,objective});
    console.log('PASS chapter',chapter + 1,title,objective);
    await page.close();
  }
  writeFileSync(join(dir,'loads.json'),JSON.stringify(report,null,2) + '\n');
  console.log('Median menu / deploy with skip and G / full path (ms)', report.baseMedianMs, report.currentMedianMs);
} finally { await browser.close(); }
