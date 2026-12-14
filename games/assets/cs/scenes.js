import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export const SITES = ['pier', 'souk', 'summit'];
export const SUITS = { ct: ['Osprey', 'Rime'], t: ['Ember', 'Dune'] };

// Planar UVs on the flat-shaded faces keep grain at the same scale on walls,
// clothing and props without embedding a separate texture for every colour.
function projectSurface(geometry, repeat) {
  if (geometry.attributes.uv) return;
  const {position:p,normal:n} = geometry.attributes;
  const uv = new Float32Array(p.count * 2);
  for (let i=0; i<p.count; i++) {
    const x = Math.abs(n.getX(i)), y = Math.abs(n.getY(i)), z = Math.abs(n.getZ(i));
    uv[2*i] = (x>y && x>z ? p.getZ(i) : p.getX(i)) * repeat;
    uv[2*i+1] = (y>=x && y>=z ? p.getZ(i) : p.getY(i)) * repeat;
  }
  geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
}

export function detailSurfaces(assets, tf) {
  const textures = {};
  for (const name of ['Mineral','Anodized','Tailoring']) {
    const fabric = name==='Tailoring', stone = name==='Mineral';
    const canvas = tf.canvas(512,512), c = canvas.getContext('2d');
    c.fillStyle = '#fcfcfc'; c.fillRect(0,0,512,512);
    if (fabric) {
      c.fillStyle = '#38536d31';
      for (let y=0;y<512;y+=4) for(let x=(y%8);x<512;x+=8) c.fillRect(x,y,4,2);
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
    if (!textures[mat.name]) return;
    mat.map = textures[mat.name];
    projectSurface(mesh.geometry,mat.name==='Tailoring'?3.6:.36);
  };
  assets.cast.traverse(dress);
  for (const {model} of assets.sites) model.traverse(dress);
}

export async function loadScenes(progress) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let ready = 0;
  const sources = await Promise.all([...SITES, 'cast'].map(async key => {
    const url = new URL(key + '.glb', import.meta.url);
    const {scene} = await loader.loadAsync(url.href);
    const root = scene.getObjectByName(key + 'Root');
    if (!root) throw new Error(key + ' · missing scene root');
    progress(++ready, SITES.length + 1);
    return root;
  }));
  const cast = sources.pop();
  const sites = sources.map((model, i) => {
    const plan = JSON.parse(model.userData.layout);
    const lamp = new T.MeshBasicMaterial({vertexColors:true, toneMapped:false});
    model.traverse(o => {
      if (!o.isMesh) return;
      if (o.material.name === 'Lantern') o.material = lamp;
      else {
        o.castShadow = !/Forest|Peaks|NorthTerminal|Refinery|Tycho/.test(o.name);
        o.receiveShadow = true;
        o.material.envMapIntensity = o.material.name === 'Glazing' ? .42 : .18;
      }
    });
    return { key:SITES[i], model, plan };
  });
  return { cast, sites };
}

// A shared articulated body for the lobby, civilian escorts and end of mission.
// The GLB stores rest coordinates in metres so skin changes never move a pivot.
export function person(cast, name) {
  const root = cast.getObjectByName(name).clone(true);
  root.position.set(0,0,0);
  const joint = key => root.getObjectByName(name + '_' + key);
  const legs = [joint('ThighL'), joint('ThighR')], shins = [joint('ShinL'), joint('ShinR')];
  const arms = [joint('ArmL'), joint('ArmR')], body = joint('Body'), head = joint('Head');
  for (let j = 0; j < 2; j++) {
    shins[j].position.sub(legs[j].position);
    legs[j].add(shins[j]);
  }
  return { root, pose(phase, stride, idle, waiting = false) {
    const s = Math.sin(phase) * stride;
    for (let j=0; j<2; j++) {
      const sign = j ? 1 : -1;
      legs[j].rotation.x = s * sign * .57 + stride * .085;
      shins[j].rotation.x = -Math.max(0, Math.cos(phase) * sign) * .92 * stride;
      arms[j].rotation.x = -s * sign * .46 - .07 + .025 * Math.cos(idle * 1.7 + j);
      arms[j].rotation.z = sign * .085;
    }
    if (waiting) {
      arms[1].rotation.z = 2.48 + .24 * Math.sin(idle*3);
      arms[1].rotation.x = .16;
    }
    body.rotation.y = s * -.12;
    body.position.y = 1.02 + .005 * Math.sin(idle*2) + .016 * Math.abs(s);
    head.position.y = body.position.y + .52;
    head.rotation.y = .085 * Math.sin(idle*.85);
    head.rotation.x = .025 * Math.cos(idle*1.25);
  }};
}

function studio() {
  const scene = new T.Scene();
  scene.add(new T.HemisphereLight(0xe3f1ff, 0x908581, 1.83));
  for (const [x,y,z,c,k] of [[-3,5,-4,0xffe0c1,2.45],[2,2,1,0x74dfff,3.25],[-2,1,1,0xffa666,1.6]]) {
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
    const closeup = innerWidth<=625;
    this.camera.position.set(0,1.45,closeup ? -1.31 : -Math.max(2.21,1.19/this.camera.aspect));
    this.camera.lookAt(0,closeup ? 1.414 : 1.15,0);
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
  for (const [x,z,w,d,h,y,col] of boxes) {
    world.addBox(x-w/2,y,z-d/2,x+w/2,y+h,z+d/2,{
      mat:map.key==='souk'?'concrete':'metal',mapColor:'#'+col,cover:y===0 && h>1
    });
  }
  for (const [x0,x1,z,width,h] of ramps) {
    world.addRamp(Math.min(x0,x1),z-width/2,Math.max(x0,x1),z+width/2,0,0,h,0,Math.sign(x1-x0),{mapColor:'#d49a45'});
  }
}

function floorTexture(tf, winter) {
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
  return tf.tex(canvas,{repeat:[14,10]});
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
    map:floorTexture(map.tf,winter), roughness:winter?.57:.88, envMapIntensity:.13, metalness:.025
  });
  const paving = new T.Mesh(new T.PlaneGeometry(w,d),floor);
  paving.rotation.x = -Math.PI/2; paving.receiveShadow = true;
  scene.add(paving); map.groundSize = {w,d};
  world.addBox(-w/2-1,-6,-d/2-1,w/2+1,0,d/2+1,{ground:true,mat:winter?'metal':'concrete'});
  placeStructures(map);
  map.pavementLighting([]);
  sky(map,winter);
  map.background = winter?0x607ba4:0xf6c893;
  map.fog = new T.FogExp2(winter?0x98afcf:0xf4cf9e,winter?.009:.008);
  scene.add(new T.HemisphereLight(winter?0xaccdff:0xfff6eb,winter?0x47546e:0xb7836d,winter?1.42:1.64));
  const key = new T.DirectionalLight(winter?0xffc4b6:0xffdfae,winter?1.64:2.05);
  key.position.set(winter?-45:46,winter?50:54,-32); key.castShadow=true;
  key.shadow.mapSize.set(2048,2048);
  Object.assign(key.shadow.camera,{left:-64,right:64,top:57,bottom:-57,near:1,far:158});
  key.shadow.camera.updateProjectionMatrix(); key.shadow.normalBias=.035; key.shadow.bias=-.00026;
  scene.add(key);
  for(const [x,y,z] of (winter?[[0,7,-16],[-18,4,10],[19,4,12]]:[[1,3.6,2],[0,4,18]])){
    const p=new T.PointLight(winter?0xffbd75:0x66f6ec,winter?105:26,16,1.85);
    p.position.set(x,y,z); scene.add(p);
  }
  // Drifting alpine snowfall and windblown pollen use a single points draw.
  const count=winter?1050:245, pos=new Float32Array(3*count);
  for(let i=0;i<count;i++) pos.set([(map.rng()-.5)*w,map.rng()*19,(map.rng()-.5)*d],3*i);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage));
  const weather=new T.Points(geo,new T.PointsMaterial({
    size:winter?.065:.027,color:winter?0xe1f6ff:0xffe3a2,opacity:.76,transparent:true,depthWrite:false
  }));
  scene.add(weather);
  map.weather=weather;
  const spray = winter ? null : fountain(map);
  map.animateWeather=(dt,t)=>{
    const still=map.game.reduceMotion.matches;
    spray?.(still?0:t);
    if(!weather.visible || still) return;
    for(let i=0;i<count;i++) {
      pos[3*i+1] -= dt*(winter?1.4+(i%7)*.19:.38);
      if(pos[3*i+1]<0) pos[3*i+1]+=19;
    }
    weather.position.x=3*Math.sin(.29*t); geo.attributes.position.needsUpdate=true;
  };
}

// Select distinct ground nodes well outside the arrival area. Walk links are
// calculated from the exact Blender footprints, including bridge clearance.
export function populate(map) {
  const nodes = map.nav.nodes;
  const pool=nodes.filter(p=>p.y<.1 && p.links.length>1 &&
    Math.hypot(p.x-map.spawn.x,p.z-map.spawn.z)>23 &&
    !map.plan.posts.some(([x,z])=>Math.hypot(x-p.x,z-p.z)<2) &&
    !map.plan.people.some(([x,z])=>Math.hypot(x-p.x,z-p.z)<3));
  map.patrols=[];
  while(map.patrols.length<11 && pool.length) {
    const i=Math.floor(map.rng()*pool.length);
    const current=pool.splice(i,1)[0];
    const route=[current];
    for(let j=0;j<4;j++) {
      const next=route.at(-1).links.map(l=>nodes[l.to]).filter(n=>n.y<.1&&!route.includes(n));
      if(!next.length) break;
      route.push(next[Math.floor(map.rng()*next.length)]);
    }
    if(route.length<2) continue;
    const pts=route.map(p=>[p.x,p.z]);
    map.patrols.push({start:0,pts:[...pts,...pts.slice(1,-1).reverse()]});
  }
  if(map.patrols.length<11) throw new Error(map.key+' · incomplete walking graph');
  map.guardPosts=map.plan.posts.map(([x,z,y=0])=>({x,z,y,yaw:Math.atan2(x,z)}));
}
