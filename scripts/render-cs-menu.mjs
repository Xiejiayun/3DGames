// Bake the small lobby tiles once. Drawing a second copy of all three worlds
// on every boot is particularly expensive on software WebGL.
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startAssetServer } from './_test-utils.mjs';

const server = await startAssetServer();
let browser;
try {
  browser = await chromium.launch({
    headless: true, executablePath: process.env.CS_CHROME,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl'],
  });
  const page = await browser.newPage({viewport:{width:1024, height:576}, reducedMotion:'reduce'});
  await page.addInitScript(() => localStorage.setItem('midnight-port.qual','high'));
  await page.goto(server.origin + '/games/cs.html');
  await page.waitForFunction(() => !!window.MIDNIGHT_PORT, null, {timeout:90000});
  const cards = await page.evaluate(async () => {
    const game = window.MIDNIGHT_PORT;
    if (game.error) throw game.error;
    await Promise.all(game.maps.map((_,i) => game.loadMap(i)));
    const T = await import('three');
    const camera = new T.PerspectiveCamera(49,16/9,.02,1500);
    for (const actor of game.enemies.list) actor.group.visible = false;
    const out = {};
    function capture(key, source, w, h) {
      const tile = document.createElement('canvas');
      tile.width = w; tile.height = h;
      const c = tile.getContext('2d');
      c.imageSmoothingQuality = 'high';
      const k = Math.min(source.width/w, source.height/h);
      c.drawImage(source, (source.width-k*w)/2, (source.height-k*h)/2, k*w, k*h, 0,0,w,h);
      out[key] = tile.toDataURL('image/webp', .94).split(',')[1];
    }
    for (const [i,map] of game.maps.entries()) {
      game.activateMap(i);
      const [x,y,z,tx,ty,tz] = map.plan.camera;
      camera.position.set(x,y,z);
      camera.lookAt(tx,ty,tz);
      game.renderer.shadowMap.needsUpdate = true;
      game.renderer.toneMappingExposure = map.key === 'pier' ? 1.72 : 1.18;
      game.renderer.clear();
      game.renderer.render(game.scene,camera);
      capture(map.key, game.canvas,448,252);
    }
    const fitting = game.fitting;
    const renderer = game.ui.showcase.renderer;
    fitting.scene.environment = game.ui.showcase.envTex;
    camera.position.set(0,1.65,-.625);
    camera.lookAt(0,1.59,0);
    for (const name of Object.keys(fitting.looks)) {
      fitting.choose(name);
      fitting.looks[name].pose(0,0,0);
      fitting.looks[name].root.rotation.y = -.18;
      renderer.render(fitting.scene,camera);
      capture(name.toLowerCase(),renderer.domElement,204,180);
    }
    return out;
  });
  for (const [key,data] of Object.entries(cards)) {
    await writeFile(new URL('../games/assets/cs/' + key + '.webp', import.meta.url), Buffer.from(data,'base64'));
  }
  console.log('Baked ' + Object.keys(cards).length + ' lobby cards.');
} finally {
  await browser?.close();
  await server.close();
}
