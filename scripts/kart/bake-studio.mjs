// Optional studio bake. Run after optimize.mjs on the three cars and pit.
// Store a prefiltered HDR cubemap and small transparent selection images in
// the GLB extras so opening the garage needs neither capture nor readback.
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
const scratch=resolve('output/playwright/kart-dev');
const tool=createRequire(join(scratch,'tools.cjs'));
const {NodeIO}=tool('@gltf-transform/core');
const {ALL_EXTENSIONS}=tool('@gltf-transform/extensions');
const {validateBytes}=tool('gltf-validator');
const folder=join(scratch,'packed');
const browser=await chromium.launch({headless:true,executablePath:process.env.KART_BROWSER});
try {
  const page=await browser.newPage();
  const bundle=await build({stdin:{contents:`
    import * as THREE from 'three';
    import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
    window.bake=(${bake.toString()});
  `,resolveDir:process.cwd()},bundle:true,write:false,format:'iife'});
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const cars=await Promise.all(['sprint-27','frost','volt'].map(name=>readFile(join(folder,name+'.glb'),'base64')));
  const atlas=await page.evaluate(list=>window.bake(list),cars);
  const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const path=join(folder,'pit.glb');
  const doc=await io.read(path);
  const bay=doc.getRoot().listNodes().find(n=>n.getName()==='PitLane');
  bay.setExtras({atlas});
  const bytes=await io.writeBinary(doc);
  const {issues}=await validateBytes(bytes);
  if(issues.numErrors||issues.numWarnings) throw Error(JSON.stringify(issues.messages.slice(0,4)));
  console.log('Studio atlas',atlas.width,atlas.height,atlas.karts.map(i=>i.length),bytes.length,'bytes including the pit');
  await writeFile(path,bytes);
} finally {
  await browser.close();
}

async function bake(cars) {
  const gltf=new GLTFLoader();
  const pit=new THREE.Scene();
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
  renderer.setSize(328,192); renderer.toneMapping=THREE.ACESFilmicToneMapping;

  // HDR strip lights are rendered once to a prefiltered cubemap. The direct
  // lamps and moving floor reflection still track the actual display kart.
  const env=new THREE.Scene(); env.background=new THREE.Color(.036,.048,.069);
  const geo=new THREE.PlaneGeometry(), lights=[];
  function strip(x,y,z,w,h,c,power) {
    const mat=new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(power),side:THREE.DoubleSide});
    lights.push(mat);
    const m=new THREE.Mesh(geo,mat);
    m.scale.set(w,h,1);m.position.set(x,y,z);m.lookAt(0,0,0);env.add(m);
  }
  for(const s of [-1,1]){
    strip(s*1.7,3,1.6,3.4,.49,0xf5fcff,4.3);
    strip(s*3,1.8,-1.7,1.5,2.85,s<0?0xffdfc2:0x9ddfff,2.1);
    strip(s*3,.18,.7,.14,2.16,0xbbeaff,3.2);
    strip(s*3,1.36,1.79,2.28,.18,0xd6ebff,5.5);
  }
  strip(0,2.12,-4,5.1,.31,0xb4f4ff,5.7);
  strip(0,-.32,-4,6.11,.42,0xff9b4e,3.9);
  strip(0,1.72,4,2.3,.53,0xffffff,4.6);
  strip(0,-2,0,8,6,0xb1c8d6,.24);
  const pm=new THREE.PMREMGenerator(renderer);

  const target=pm.fromScene(env,.018,.08,15,{size:128});
  pit.environment=target.texture;
  pm.dispose();geo.dispose();lights.forEach(m=>m.dispose());

  const {width,height}=target;
  const hdr=new Uint16Array(width*height*4);
  renderer.readRenderTargetPixels(target,0,0,width,height,hdr);
  if(!hdr.some((v,i)=>v&&i%4!==3)) throw Error('Empty HDR cubemap');
  // Square-root encoding preserves the workshop shadows. The brightest panel is below 6.
  const buf=new Uint8Array(width*height*3);
  let pixels='';
  for(let i=0;i<width*height;i++)for(let c=0;c<3;c++){
    buf[i*3+c]=Math.round(255*Math.sqrt(Math.min(1,THREE.DataUtils.fromHalfFloat(hdr[4*i+c])/6)));
  }
  for(let i=0;i<buf.length;i+=16384) pixels+=String.fromCharCode(...buf.subarray(i,i+16384));
  const preview=new THREE.Scene();
  preview.environment=pit.environment;
  preview.add(new THREE.HemisphereLight(0xffffff,0x94b1c3,1.03));
  const key=new THREE.DirectionalLight(0xffefdc,2.03);
  key.position.set(3,4,6);preview.add(key);
  const cam=new THREE.OrthographicCamera(-2.115,2.115,1.24,-1.24,.05,24);
  cam.position.set(4.7,2.49,3.21);cam.lookAt(0,.698,.102);
  const karts=[];
  for(const car of cars){
    const data=Uint8Array.from(atob(car),c=>c.charCodeAt(0));
    const {scene}=await gltf.parseAsync(data.buffer,'');
    preview.add(scene);renderer.render(preview,cam);
    karts.push(renderer.domElement.toDataURL('image/webp',.94));
    preview.remove(scene);
  }
  renderer.dispose();
  return {width,height,hdr:btoa(pixels),karts};
}
