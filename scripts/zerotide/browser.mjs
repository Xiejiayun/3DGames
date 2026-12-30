import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

export const source = fileURLToPath(new URL('../../games/ZeroTide.html', import.meta.url));
export const output = fileURLToPath(new URL('../../output/playwright/zerotide/', import.meta.url));

export function launch() {
  const localShell = join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium_headless_shell-1243',
    'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
  const fallback = process.platform === 'win32' && !existsSync(chromium.executablePath()) && existsSync(localShell);
  return chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    executablePath: process.env.ZEROTIDE_CHROME || (fallback ? localShell : undefined) });
}

export function replaceOnce(text, marker, replacement) {
  const i = text.indexOf(marker);
  assert(i >= 0 && i === text.lastIndexOf(marker), 'Check ZeroTide hook ' + marker);
  return text.slice(0, i) + replacement + text.slice(i + marker.length);
}

// Only the private test copy exposes internals. Keep the real startup for input/render tests.
export async function probe(browser, { file = source, boot = false, edit = s => s, expose = '',
  viewport = { width: 1280, height: 720 }, touch = false } = {}) {
  mkdirSync(output, { recursive: true });
  const dir = mkdtempSync(join(output, 'probe-')), target = join(dir, 'ZeroTide.html');
  const start = 'PC().catch(wm);';
  const hook = 'window.zt={Yn,V,JA,Ne,Ot,Uo,li,Ul,pn,G0,Hl,Ll,wa,Nl,p3,$A,SC,Qv,Gv,jA,Fv,fm,ra,wo,gr,' +
    'get game(){return Xt},get shell(){return Oi},' + expose + '};';
  writeFileSync(target, replaceOnce(edit(readFileSync(resolve(file), 'utf8')), start, hook + (boot ? start : '')));
  const page = await browser.newPage({ offline: true, locale: 'zh-CN', viewport, hasTouch: touch, isMobile: touch });
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (/^https?:/.test(request.url())) errors.push(request.url().slice(0, 120));
  });
  page.on('requestfailed', request => errors.push(request.url().slice(0, 120)));
  page.on('close', () => rmSync(dir, { recursive: true, force: true }));
  await page.goto(pathToFileURL(target).href);
  assert.deepEqual(errors, []);
  assert.equal(await page.evaluate(() => !!window.zt), true);
  return { page, errors };
}
