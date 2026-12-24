// Rebuild the optional studio reflection map with the same self-hosted
// Three.js version as the game. Run npm run build first to stage the vendor.
import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import { startAssetServer } from './_test-utils.mjs';
import { studioFile } from '../games/assets/cs/studio-light.js';

const {version} = JSON.parse(await readFile(new URL('../node_modules/three/package.json',import.meta.url)));
const pageHTML = `<script type="importmap">{"imports":{"three":"/vendor/three-${version}.module.js"}}</script>`;
const server = await startAssetServer({'/studio.html':pageHTML});
let browser;
try {
  browser = await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl']});
  const page = await browser.newPage();
  await page.goto(server.origin+'/studio.html');
  const encoded = await page.evaluate(async()=>{
    const T = await import('three');
    const {renderStudio,studioSize} = await import('/games/assets/cs/studio-light.js');
    if (T.REVISION !== '186') throw Error('Check the CubeUV layout before rebaking with a new Three.js version');
    const r = new T.WebGLRenderer();
    const target = renderStudio(r)?.userData.target;
    if (!target || target.height !== studioSize*8) throw Error('Unexpected studio target');
    // Filter at the original 256 pixels per face. The lower levels of
    // the CubeUV atlas already have the correct blur and border texels.
    const width = 3*studioSize, height = 4*studioSize;
    const half = new Uint16Array(width*height*4);
    r.readRenderTargetPixels(target,0,target.height-height,width,height,half);
    if (r.getContext().getError()) throw Error('Studio readback failed');
    target.dispose();
    r.dispose();
    const bytes = new Uint8Array(8+width*height*4), view = new DataView(bytes.buffer);
    view.setUint32(0,width,true);
    view.setUint32(4,height,true);
    let previous = 0, lit = 0;
    for (let i = 0; i < half.length; i += 4) {
      // Positive half floats and R11G11B10 share a five-bit exponent.
      // Round the mantissas down to six, six and five stored bits.
      const red = (half[i]+8) >> 4, green = (half[i+1]+8) >> 4, blue = (half[i+2]+16) >> 5;
      if (red >= 0x7c0 || green >= 0x7c0 || blue >= 0x3e0) throw Error('Invalid light sample');
      const word = red | green << 11 | blue << 22;
      view.setUint32(8+i,word-previous,true);
      previous = word;
      if (word) lit++;
    }
    if (!lit) throw Error('Empty light map');
    let out = '';
    for(let i=0;i<bytes.length;i+=24576) out+=btoa(String.fromCharCode(...bytes.subarray(i,i+24576)));
    return out;
  });
  const packed = gzipSync(Buffer.from(encoded,'base64'),{level:9});
  await writeFile(new URL('../games/assets/cs/'+studioFile,import.meta.url),packed);
  console.log(studioFile,packed.length,'bytes');
} finally {
  await browser?.close();
  await server.close();
}
