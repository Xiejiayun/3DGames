import * as T from 'three';
import { Gait } from './gait.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { SITES, modelBytes, rawModelBytes } from './model-files.js';
import { airParticles } from './weather.js';
import { Ropeway } from './ropeway.js';
import { HarbourLaunch } from './harbour-launch.js';

export { SITES };
export const SUITS = { ct: ['Osprey', 'Rime'], t: ['Ember', 'Dune'] };

// Project each smooth garment in its rest pose. Switching projection axes
// per vertex causes diagonal bands along the folds as the character turns.
function projectSurface(geometry, fabric) {
  if (geometry.attributes.uv) return;
  const {position:p,normal:n} = geometry.attributes;
  const uv = new Float32Array(p.count * 2);
  for (let i=0; i<p.count; i++) {
    if (fabric) {
      uv[2*i] = (p.getX(i)+p.getZ(i)*.48)*3.2;
      uv[2*i+1] = (p.getY(i)+p.getZ(i)*.24)*3.2;
      continue;
    }
    const x = Math.abs(n.getX(i)), y = Math.abs(n.getY(i)), z = Math.abs(n.getZ(i));
    uv[2*i] = (x>y && x>z ? p.getZ(i) : p.getX(i)) * .36;
    uv[2*i+1] = (y>=x && y>=z ? p.getZ(i) : p.getY(i)) * .36;
  }
  geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
}

export function detailSurfaces(cast, tf) {
  const textures = {};
  for (const name of ['Mineral','Anodized','Tailoring']) {
    const fabric = name==='Tailoring', stone = name==='Mineral';
    const canvas = tf.canvas(512,512), c = canvas.getContext('2d');
    c.fillStyle = '#fcfcfc'; c.fillRect(0,0,512,512);
    if (fabric) {
      c.fillStyle = '#50657825';
      for (let y=0;y<512;y+=4) for(let x=(y%8);x<512;x+=8) c.fillRect(x,y,4,2);
      c.fillStyle='#60707f14';
      for (let i=0;i<512;i+=8) c.fillRect(i,0,1,512);
    } else if (stone) {
      tf.speckle(c,0,0,512,512,450,['#876845','#595256'],32,.064);
      tf.speckle(c,0,0,512,512,2900,['#fde1be','#8c8374'],7,.13);
    } else {
      for (let i=0;i<480;i++) {
        c.fillStyle='rgba(96,119,134,'+(tf.rng()*.14)+')';
        c.fillRect(tf.rng()*512,tf.rng()*512,4+tf.rng()*80,.65);
      }
    }
    tf.speckle(c,0,0,512,512,32000,['#b0a59d','#4d4f54','#ffffff'],1.7,stone?.31:.17);
    textures[name] = tf.tex(canvas,{repeat:[1,1]});
  }
  const dress = mesh => {
    if (!mesh.isMesh) return;
    const mat = mesh.material;
    if (mat.name==='Visor') mat.envMapIntensity=1.18;
    if (mat.name==='Complexion') mat.envMapIntensity=.24;
    if (!textures[mat.name]) return;
    mat.map = textures[mat.name];
    const fabric = mat.name==='Tailoring';
    if (fabric) {
      mat.bumpMap=mat.map;
      mat.bumpScale=.033;
      mat.envMapIntensity=.33;
    }
    projectSurface(mesh.geometry,fabric);
  };
  cast.traverse(dress);
  return model => model.traverse(dress);
}

async function loadRoot(key) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const parse=async bytes=>{
    const {scene}=await loader.parseAsync(bytes,new URL('.',import.meta.url).href);
    const root=scene.getObjectByName(key+'Root');
    if(!root) throw Error(key+' · missing scene root');
    if(key==='pier' && !['Fuel','Spent','Store'].every(part=>root.getObjectByName('pier_'+part+'Drum')?.isMesh))
      throw Error(key+' · missing drum models');
    return root;
  };
  const pack=await modelBytes(key);
  if(pack) {
    try {return await parse(pack);}
    catch { /* A valid gzip/GLB header can still contain the wrong scene. */ }
  }
  return parse(await rawModelBytes(key));
}

export async function loadSite(key) {
  if (!SITES.includes(key)) throw new Error('Unknown map');
  const model = await loadRoot(key);
  const plan = JSON.parse(model.userData.layout);
  const lamp = new T.MeshBasicMaterial({vertexColors:true, toneMapped:false});
  model.traverse(o => {
    if (!o.isMesh) return;
    if (o.material.name === 'Lantern') o.material = lamp;
    else {
      o.castShadow = !/Forest|Peaks|NorthTerminal|Refinery|Tycho|Citadel|Estuary|Viaduct|Launch|Aerostat|CableCar|SkylineExpress/.test(o.name);
      o.receiveShadow = true;
      o.material.envMapIntensity = o.material.name === 'Glazing' ? .42 : .18;
    }
  });
  return {key,model,plan};
}

// A bad or missing secondary GLB must not prevent the other districts from
// starting. Load just the saved location plus the shared cast on first visit.
export async function loadScenes(preferred, progress) {
  const first = SITES.includes(preferred) ? preferred : SITES[0];
  const firstAvailable = async () => {
    let error;
    for (const key of new Set([first,...SITES])) {
      try { return await loadSite(key); }
      catch (e) { error = e; }
    }
    throw error;
  };
  let ready = 0;
  const loaded = value => { progress(++ready,2); return value; };
  const [cast,site] = await Promise.all([loadRoot('cast').then(loaded),firstAvailable().then(loaded)]);
  return {cast,site,failedSite:first===site.key ? null : first};
}

// A blink closes faster than it opens. The short cycle only draws the
// additional lids while they are visible, with no work behind tinted visors.
export function blink(lids,time) {
  if(!lids) return;
  const t=time%4.63-3.28;
  lids.visible=t>0 && t<.19;
  if(lids.visible) lids.scale.y=T.MathUtils.smoothstep(Math.min(t/.066,(.19-t)/.124),0,1);
}

// A shared articulated body for the lobby and civilian escorts.
// The GLB stores rest coordinates in metres so skin changes never move a pivot.
export function person(cast, name) {
  const root = cast.getObjectByName(name).clone(true);
  root.position.set(0,0,0);
  const joint = key => root.getObjectByName(name + '_' + key);
  for (const part of ['Ready','SupportArm','SupportHand']) joint(part)?.removeFromParent();
  const legs = [joint('ThighL'), joint('ThighR')], shins = [joint('ShinL'), joint('ShinR')];
  const boots=[joint('BootL'),joint('BootR')], hips=new T.Group();
  hips.position.y=.92;
  root.add(hips);
  const arms = [joint('ArmL'), joint('ArmR')], body = joint('Body'), head = joint('Head');
  const elbows = [joint('ForearmL'),joint('ForearmR')], lids=joint('Lids');
  // Convert the authored pivots to parent space, from the fingertips in.
  const bind = (child,parent) => {
    child.position.sub(parent.position);
    parent.add(child);
  };
  bind(joint('Waist'),hips);
  for (let j = 0; j < 2; j++) {
    bind(boots[j],shins[j]);
    bind(shins[j],legs[j]);
    bind(legs[j],hips);
    bind(elbows[j],arms[j]);
    bind(arms[j],body);
  }
  bind(joint('Face'),head);
  if(lids) { bind(lids,head); lids.visible=false; }
  if(joint('Optics')) bind(joint('Optics'),head);
  bind(head,body);
  const gait=new Gait(root,hips,legs,shins,boots);
  const restX=body.position.x, restZ=body.position.z;
  return { root, gait, pose(phase, stride, idle, waiting = false, speed=stride*3.2, cover) {
    if(cover) stride*=.2+.8*cover.step;
    const s = Math.sin(phase) * stride, breath = Math.sin(idle*1.85);
    gait.pose(phase,speed,0,cover);
    for (let j=0; j<2; j++) {
      const sign = j ? 1 : -1;
      arms[j].rotation.x = -s * sign * .46 - .085 + .018 * Math.cos(idle * 1.7 + j);
      arms[j].rotation.z = sign * (.056 + .009*breath);
      elbows[j].rotation.x = .14 + .21 * stride - .12*s*sign + .017*breath;
      elbows[j].rotation.z = -sign*.084;
    }
    if (waiting) {
      arms[1].rotation.z = 2.12 + .08 * Math.sin(idle*3);
      arms[1].rotation.x = -.26;
      elbows[1].rotation.x = .46;
      elbows[1].rotation.z = .8 + .32 * Math.sin(idle*3+.65);
    }
    body.rotation.y = s * -.12;
    body.position.set(restX+hips.position.x,hips.position.y+.1+.004*breath,restZ+hips.position.z);
    body.rotation.x = -.08 * stride + .012 * breath - gait.lean;
    body.rotation.z = .019 * Math.sin(idle*.8) - .041*s;
    head.rotation.y = .09 * Math.sin(idle*.85) + .068*s;
    head.rotation.x = .025 * Math.cos(idle*1.25) + .056 * stride;
    blink(lids,idle);
  }};
}

function studio() {
  const scene = new T.Scene();
  scene.add(new T.HemisphereLight(0xe3f1ff, 0x908581, 1.38));
  for (const [x,y,z,c,k] of [[-3,4,-4,0xffe0c1,2.6],[2,2,1,0x74dfff,3.25],[-2,1,1,0xffa666,1.6],[1,.4,-3,0xc9e8ff,.66]]) {
    const l = new T.DirectionalLight(c,k);
    l.position.set(x,y,z); scene.add(l);
  }
  return scene;
}

export class FittingRoom {
  constructor(cast) {
    this.scene = studio();
    this.looks = {};
    this.spin = 0;
    this.anchor = document.querySelector('#actor-stage');
    this.zoom = document.querySelector('#portrait-zoom');
    if(innerWidth<=625) this.zoom.setAttribute('aria-pressed','true');
    this.zoom.addEventListener('click', () => {
      const close = this.zoom.getAttribute('aria-pressed') !== 'true';
      this.zoom.setAttribute('aria-pressed',String(close));
      this.onChange?.();
    });
    this.camera = new T.PerspectiveCamera(37,1,.02,8);
    for (const name of Object.values(SUITS).flat()) {
      const actor = this.looks[name] = person(cast,name);
      actor.root.visible = false;
      this.scene.add(actor.root);
    }
    let last = 0;
    this.anchor.addEventListener('pointerdown', e => {
      last = e.clientX; this.anchor.setPointerCapture(e.pointerId);
    });
    this.anchor.addEventListener('pointermove', e => {
      if (!this.anchor.hasPointerCapture(e.pointerId)) return;
      this.spin += (e.clientX - last)*.016;
      last = e.clientX; this.onChange?.();
    });
    this.anchor.addEventListener('dblclick', () => { this.spin=0; this.onChange?.(); });
  }
  choose(name) {
    if (this.active === name) return;
    this.active = name; this.spin = 0;
    for (const [key,actor] of Object.entries(this.looks)) actor.root.visible = key === name;
  }
  render(r, time, dirty) {
    if (dirty || !this.rect) this.rect = this.anchor.getBoundingClientRect();
    const {width, height, left, bottom} = this.rect;
    if (width<2 || height<2) return;
    const actor = this.looks[this.active];
    actor.pose(0,0,time);
    actor.root.rotation.y = -.28 + this.spin + Math.sin(time*.6)*.1;
    this.camera.aspect = width / height;
    const detail = this.zoom.getAttribute('aria-pressed') === 'true';
    const heightAtCenter = detail ? 1.54 : .925;
    const distance = detail ? Math.max(1,.735/this.camera.aspect)
      : Math.max(3.06,1.26/this.camera.aspect);
    this.camera.position.set(0,detail ? 1.614 : 1.43,-distance);
    this.camera.lookAt(0,heightAtCenter,0);
    this.camera.updateProjectionMatrix();
    r.clearDepth();
    r.setViewport(left, innerHeight-bottom, width, height);
    r.render(this.scene,this.camera);
    r.setViewport(0,0,innerWidth,innerHeight);
  }
}

export function placeStructures(map) {
  const {boxes,ramps} = map.plan;
  const world = map.world;
  // The rails in terminus.py and alpine.py run the length of the
  // street. They rise 14.8 cm above the deck but are cosmetic.
  if(map.key==='summit') world.trackRails=[-17,19].flatMap(x=>[x-1.47,x+1.47]);
  for (const [x,z,w,d,h,y,col] of boxes) {
    world.addBox(x-w/2,y,z-d/2,x+w/2,y+h,z+d/2,{
      mat:map.key==='souk'?'concrete':'metal',mapColor:'#'+col,cover:y===0 && h>1
    });
  }
  for (const [x0,x1,z,width,h] of ramps) {
    world.addRamp(Math.min(x0,x1),z-width/2,Math.max(x0,x1),z+width/2,0,0,h,0,Math.sign(x1-x0),{mapColor:'#d49a45'});
  }
}

// Keep the baked pavement light, emissive signs, silhouettes and texture
// detail on slower devices. Only replace opaque scenery materials. Actors,
// the first-person view, glass and water keep their original shading.
export function districtQuality(map) {
  let current;
  const lights = [], surfaces = [], diffuse = new Map();
  map.scene.traverse(o => {
    if (o.isSpotLight || o.isPointLight) lights.push(o);
    if (o.isMesh && o.material.isMeshStandardMaterial && !o.material.transparent) {
      surfaces.push([o,o.material]);
    }
  });
  const simple = source => {
    if (!diffuse.has(source)) {
      const material = new T.MeshLambertMaterial({
        name:source.name, color:source.color, vertexColors:source.vertexColors, map:source.map,
        lightMap:source.lightMap, lightMapIntensity:source.lightMapIntensity,
        aoMap:source.aoMap, aoMapIntensity:source.aoMapIntensity,
        emissive:source.emissive, emissiveMap:source.emissiveMap,
        emissiveIntensity:source.emissiveIntensity, side:source.side, fog:source.fog,
        polygonOffset:source.polygonOffset, polygonOffsetFactor:source.polygonOffsetFactor,
        polygonOffsetUnits:source.polygonOffsetUnits, toneMapped:source.toneMapped,
      });
      material.color.multiplyScalar(1-.55*source.metalness);
      diffuse.set(source,material);
    }
    return diffuse.get(source);
  };
  return low => {
    if (map.weather) map.weather.visible=!low && !map.game.reduceMotion.matches;
    if (low===current) return;
    current=low;
    for (const light of lights) light.visible=!low;
    for (const [mesh,original] of surfaces) mesh.material=low ? simple(original) : original;
  };
}

// Motion belongs to the active location only. These objects are well outside
// the playable volume and never enter the static collision or shadow passes.
export function animateLocation(map) {
  const part = id => map.model.getObjectByName(map.key+'_'+id);
  if (map.key==='pier') {
    const launch = new HarbourLaunch(map.scene,part('Launch'),map.water.position.y);
    map.animateScenery = (t,foam=false) => launch.sample(t,foam);
    for (const x of [-78,78]) map.glowSprite(x,76.8,116,0xff6052,6.3,.64);
  } else if (map.key==='souk') {
    const balloon = part('Aerostat');
    map.animateScenery = t => {
      balloon.position.set(36+Math.sin(t*.033)*25,26+Math.sin(t*.17)*2,-31+Math.sin(t*.064)*14);
      balloon.rotation.y=t*.055;
      balloon.rotation.z=.028*Math.sin(t*.56);
    };
  } else {
    const train = part('SkylineExpress');
    const ropeway = new Ropeway(part);
    map.animateScenery = t => {
      // Loop only after all six cars have cleared the last sight line
      // into the snow sheds, including from the far end of the skywalk.
      train.position.set(236-((t*9+246)%530),22.54,-73);
      ropeway.sample(t);
    };
  }
  map.animateScenery(0);
}

function floorTexture(tf, winter, width, depth) {
  const n=768, canvas=tf.canvas(n,n), c=canvas.getContext('2d');
  const colors = winter ? ['#a3b8ca','#b6cbd9','#bbcbd6','#b6c6cf'] : ['#d5b288','#caa47f','#dfc29c','#d7b594'];
  c.fillStyle=winter?'#667f98':'#99734f'; c.fillRect(0,0,n,n);
  const pitch=winter?192:96;
  for (let j=0;j<n/pitch;j++) for (let i=-1;i<n/pitch;i++) {
    const x=i*pitch + (j%2)*pitch/2, y=j*pitch;
    c.fillStyle=colors[(i*3+j*7+8)%4]; c.fillRect(x+1,y+1,pitch-2,pitch-2);
    c.fillStyle='#ffffff49'; c.fillRect(x+2,y+1,pitch-3,2);
    c.fillStyle='#38261922'; c.fillRect(x+1,y+2,2,pitch-3);
    if (winter) {
      c.fillStyle='#ddeaf4'; c.fillRect(x+8,y+8,4,4); c.fillRect(x+pitch-12,y+8,4,4);
    }
  }
  tf.speckle(c,0,0,n,n,36000, winter?['#e4eff7','#536f89']:['#856144','#ffe5bf'],3,.26);
  for(let j=0;j<200;j++){
    const x=tf.rng()*n,y=tf.rng()*n;
    const a=c.createRadialGradient(x,y,0,x,y,tf.rng()*80+15);
    a.addColorStop(0,winter?'#f4fbff99':'#80583b21'); a.addColorStop(1,'#ffffff00');
    c.fillStyle=a; c.fillRect(x-100,y-100,200,200);
  }
  return tf.tex(canvas,{repeat:[width/6.4,depth/6.4]});
}

function sky(map, winter) {
  const texture=map.tf.canvas(1024,512), c=texture.getContext('2d');
  const gradient=c.createLinearGradient(0,0,0,512);
  const stops=winter ? [[0,'#07204e'],[.28,'#214583'],[.43,'#567bbe'],[.51,'#f8a8a4'],[1,'#accddd']]
                     : [[0,'#176899'],[.33,'#77bedd'],[.47,'#ffdfae'],[.58,'#f8d2a6'],[1,'#fae7bb']];
  for (const [at,color] of stops) gradient.addColorStop(at,color);
  c.fillStyle=gradient; c.fillRect(0,0,1024,512);
  if (winter) {
    for(let j=0;j<700;j++){
      c.fillStyle='#d4f3ffbd'; c.fillRect(map.rng()*1024,map.rng()*201,1,1);
    }
    for(let i=0;i<1024;i++) {
      const y=185+Math.sin(i*.018)*25+Math.sin(i*.031)*13;
      const grad=c.createLinearGradient(i,y-87,i,y);
      grad.addColorStop(0,'#52e3ee00'); grad.addColorStop(.81,'#52ebc389'); grad.addColorStop(1,'#73eedd00');
      c.fillStyle=grad;c.globalAlpha=.63+.18*Math.sin(i*.084);
      c.fillRect(i,y-87,1,87);
    }
  } else {
    for (let j=0;j<105;j++) {
      c.fillStyle='rgba(255,241,219,.14)'; c.beginPath();
      c.ellipse(map.rng()*1024,110+map.rng()*112,18+map.rng()*70,1+map.rng()*4,-.035,0,Math.PI*2); c.fill();
    }
  }
  const dome = new T.Mesh(new T.SphereGeometry(570,36,22),new T.MeshBasicMaterial({
    map:map.tf.tex(texture,{aniso:false}),side:T.BackSide,fog:false,depthWrite:false,toneMapped:false
  }));
  map.scene.add(dome); map.skyDome=dome;
}

// Animated spray follows the twelve sculpted jets on the market fountain.
function fountain(map) {
  const attributes = new T.Float32BufferAttribute(new Float32Array(12*13*3),3);
  attributes.setUsage(T.DynamicDrawUsage);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',attributes);
  geometry.boundingSphere = new T.Sphere(new T.Vector3(0,1.9,0),2.7);
  const drops = new T.Points(geometry,new T.PointsMaterial({
    color:0xeeffff, size:.064, transparent:true, opacity:.84, depthWrite:false,
  }));
  drops.position.set(1,0,2);
  map.scene.add(drops);
  return time => {
    drops.visible = map.weather.visible;
    if (!drops.visible) return;
    for(let i=0; i<attributes.count; i++) {
      const t=(time*1.16+i*.61803)%1;
      const angle=(i%12)*Math.PI/6+.038*Math.sin(i*4.587);
      const r=1.22+.68*t+.071*Math.cos(i);
      attributes.setXYZ(i, Math.sin(angle)*r,2.705+.1*t-1.77*t*t, Math.cos(angle)*r);
    }
    attributes.needsUpdate=true;
  };
}

export function buildDistrict(map, shared) {
  const winter = map.key==='summit', [w,d]=map.plan.bounds;
  const {scene,world}=map;
  map.M = {glowTex:shared.glowTex,shaftTex:shared.shaftTex,darkSteel:shared.darkSteel};
  const floor = map.M.ground = new T.MeshStandardMaterial({
    map:floorTexture(map.tf,winter,w,d), roughness:winter?.57:.88, envMapIntensity:.13, metalness:.025
  });
  const paving = new T.Mesh(new T.PlaneGeometry(w,d),floor);
  paving.rotation.x = -Math.PI/2; paving.receiveShadow = true;
  scene.add(paving); map.groundSize = {w,d};
  world.addBox(-w/2-1,-6,-d/2-1,w/2+1,0,d/2+1,{ground:true,mat:winter?'metal':'concrete'});
  placeStructures(map);
  map.pavementLighting([]);
  sky(map,winter);
  map.background = winter?0x607ba4:0xf6c893;
  map.fog = new T.FogExp2(winter?0x98afcf:0xf4cf9e,winter?.0052:.0064);
  scene.add(new T.HemisphereLight(winter?0xaccdff:0xfff6eb,winter?0x47546e:0xb7836d,winter?1.42:1.64));
  const key = new T.DirectionalLight(winter?0xffc4b6:0xffdfae,winter?1.64:2.05);
  key.position.set(winter?-72:74,winter?82:85,-58); key.castShadow=true;
  key.shadow.mapSize.set(2048,2048);
  Object.assign(key.shadow.camera,{left:-94,right:94,top:84,bottom:-78,near:1,far:215});
  key.shadow.camera.updateProjectionMatrix(); key.shadow.normalBias=.035; key.shadow.bias=-.00026;
  scene.add(key);
  for(const [x,y,z] of (winter?[[0,7,-16],[-18,4,10],[19,4,12]]:[[1,3.6,2],[0,4,18]])){
    const p=new T.PointLight(winter?0xffbd75:0x66f6ec,winter?105:26,16,1.85);
    p.position.set(x,y,z); scene.add(p);
  }
  const particles=airParticles(map,shared.contact);
  const spray=winter ? null : fountain(map);
  map.animateWeather=(time,world,on)=>{
    particles(time,world,on);
    spray?.(time);
  };
}

// Ground patrols can turn up to 40 cm before a waypoint. Leave the
// combined shoulder clearance plus that margin along the whole leg.
function clearOfPosts(a,b,posts) {
  const dx=b.x-a.x,dz=b.z-a.z,d2=dx*dx+dz*dz;
  return posts.every(p=>{
    const x=p.x-a.x,z=p.z-a.z;
    const t=d2 ? Math.max(0,Math.min(1,(x*dx+z*dz)/d2)) : 0;
    return Math.hypot(x-t*dx,z-t*dz)>1.15;
  });
}

// Select distinct ground nodes well outside the arrival area. Walk links are
// calculated from the exact Blender footprints, including bridge clearance.
export function populate(map) {
  const nodes = map.nav.nodes;
  const plan = map.plan;
  const starts = [plan.spawn,plan.delivery.spawn,plan.classicSpawn];
  if (plan.posts.length) map.guardPosts=plan.posts.map(([x,z,y=0])=>({x,z,y,yaw:Math.atan2(x,z)}));
  const groundPosts=map.guardPosts.filter(p=>p.y<1.2);
  const reserved = [...plan.people,...plan.delivery.cargo,plan.exit,plan.secondExit,plan.delivery.exit].filter(Boolean);
  const pool=nodes.filter(p=>p.y<.1 && p.links.length>1 &&
    starts.every(([x,z])=>Math.hypot(p.x-x,p.z-z)>25) &&
    map.guardPosts.every(v=>Math.hypot(v.x-p.x,v.z-p.z)>4) &&
    reserved.every(([x,z])=>Math.hypot(x-p.x,z-p.z)>6));
  // Give every wing an active patrol, with the early ones near the crossings.
  const anchors = {
    pier: [[-39,18],[5,-21],[48,-43],[-70,-38],[70,-4]],
    souk: [[-30,1],[30,3],[-23,-32],[49,-24],[0,-17]],
    summit: [[-33,9],[35,12],[9,-14],[-41,-33],[40,-25]],
  }[map.key];
  map.patrols=[];
  while(map.patrols.length<11 && pool.length) {
    const anchor=anchors[map.patrols.length];
    const score = p => anchor ? -Math.hypot(p.x-anchor[0],p.z-anchor[1])
      : Math.min(...map.patrols.map(({pts})=>Math.hypot(p.x-pts[0][0],p.z-pts[0][1])));
    pool.sort((a,b)=>score(b)-score(a));
    const current=pool.shift();
    const route=[current];
    for(let j=0;j<4;j++) {
      const from=route.at(-1),next=from.links.map(l=>nodes[l.to]).filter(n=>n.y<.1&&!route.includes(n) &&
        starts.every(([x,z])=>Math.hypot(n.x-x,n.z-z)>18) &&
        Math.hypot(n.x-current.x,n.z-current.z)<26);
      if(!next.length) break;
      // Keep valid rolls and consume one draw per leg, so an occupied
      // post does not reshuffle the other patrols.
      const roll=map.rng();
      let target=next[Math.floor(roll*next.length)];
      if(!clearOfPosts(from,target,groundPosts)) {
        const safe=next.filter(n=>clearOfPosts(from,n,groundPosts));
        if(!safe.length) break;
        target=safe[Math.floor(roll*safe.length)];
      }
      route.push(target);
    }
    if(route.length<2) continue;
    const pts=route.map(p=>[p.x,p.z]);
    map.patrols.push({start:0,pts:[...pts,...pts.slice(1,-1).reverse()]});
  }
  if(map.patrols.length<11) throw new Error(map.key+' · incomplete walking graph');
}
