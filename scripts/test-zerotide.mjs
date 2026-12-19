import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const mode of ['campaign', 'skirmish']) {
    const campaign = mode === 'campaign';
    const page = await browser.newPage({ offline: true, locale: 'zh-CN', viewport: { width: 1280, height: 720 } });
    page.setDefaultTimeout(90000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('requestfailed', request => errors.push(request.url().slice(0, 120)));
    await page.goto(new URL('../dist/games/ZeroTide.html', import.meta.url).href);
    await page.locator(`[data-do="${mode}"]`).click();
    await page.locator(campaign ? '[data-do="deploy"]' : '[data-do="fight"]').click();
    if (campaign) await page.locator('[data-skip]').click();

    await page.locator('#mini').waitFor();
    await page.locator('[data-c="army"]').waitFor();
    assert.match(await page.locator('#order-line').innerText(), campaign ? /C 站/ : /信号/);
    assert.ok(await page.locator('#world').evaluate(canvas => {
      const gl = canvas.getContext('webgl2');
      return gl && !gl.isContextLost() && gl.drawingBufferWidth > 0 && gl.drawingBufferHeight > 0;
    }), `${mode}: active WebGL battlefield`);

    await page.keyboard.press('g');
    await page.locator('[data-c="only:tank"]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('[data-c="army"]').waitFor();
    await page.keyboard.press('Escape');
    const resume = page.locator('[data-do="resume"]');
    await resume.click();
    await resume.waitFor({ state: 'hidden' });
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS Zero Tide: offline ${mode}, battlefield, army selection and pause/resume`);
  }
} finally {
  await browser.close();
}
