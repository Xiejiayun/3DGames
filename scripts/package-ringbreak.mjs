import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const assetDir = 'games/assets/ringbreak';
const types = { glb: 'model/gltf-binary', mp3: 'audio/mpeg', webp: 'image/webp', json: 'application/json' };
export const files = [
  'kestrel.glb', 'squadron.glb', 'laan.glb', 'undertow.glb', 'waystations.glb',
  'crew.glb', 'horizon.glb', 'orbit.webp', 'morning.webp', 'laan-surface.webp', 'laan-weather.webp',
  'alloy.webp', 'brushed.webp', 'stone.webp', 'radio.mp3', 'radio.json',
];

// The site uses shared vendor modules. Only the file:// version embeds the engine and assets.
async function offlinePage() {
  const engineLicense = await readFile(join(root, 'node_modules/three/LICENSE'), 'utf8');
  const decoder = await readFile(join(root, 'node_modules/three/examples/jsm/libs/meshopt_decoder.module.js'), 'utf8');
  const notice = decoder.match(/^\/\/ (Copyright .+)$/m);
  if (!notice) throw new Error('Missing Meshopt copyright in Three.js distribution');
  const licenses = engineLicense.replace('Permission is hereby', () => 'Meshoptimizer ' + notice[1] + '\n\nPermission is hereby');
  const page = await readFile(join(root, 'games/ringbreak.html'), 'utf8');
  const scripts = /<script type="importmap">[\s\S]*?<\/script>\s*<script type="module" id="flight">([\s\S]*?)<\/script>/;
  const match = scripts.exec(page);
  if (!match) throw new Error('Missing Ringbreak module');
  const assets = {};
  for (const file of files) {
    const data = await readFile(join(root, assetDir, file));
    assets[file] = 'data:' + types[file.split('.').pop()] + ';base64,' + data.toString('base64');
  }
  if (!match[1].includes('const embedded = null;')) throw new Error('Missing offline asset slot');
  const code = match[1].replace('const embedded = null;', () => 'const embedded = ' + JSON.stringify(assets) + ';');
  const { outputFiles } = await build({
    stdin: { contents: code, resolveDir: root, sourcefile: 'ringbreak.html' },
    bundle: true, format: 'iife', target: 'es2022', minify: true, write: false,
    banner: { js: '/* ' + licenses + ' */' },
  });
  return page.replace(scripts, () => '<script>' + outputFiles[0].text + '</script>');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const output = join(root, 'offline/ringbreak.html');
  const html = await offlinePage();
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, html);
  console.log('Offline game written to ' + output + ' (' + (Buffer.byteLength(html) / 1048576).toFixed(2) + ' MiB)');
}
