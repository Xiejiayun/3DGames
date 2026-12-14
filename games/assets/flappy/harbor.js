// Rendering adapter for the Blender diorama. The island meshes, pivots, courier,
// pennants and mail all come from the same self-contained sky-post.glb.
import { CFG } from './flight.js';

export const SKINS = {
  blue:   { body: 0x23a8ff, wing: 0x187be5, belly: 0xfff4ce },
  red:    { body: 0xff4958, wing: 0xce274c, belly: 0xffe4cd },
  yellow: { body: 0xffca20, wing: 0xff9021, belly: 0xfff2bc },
};

export function buildHarbor(THREE, scene, model, contactTex, waterY, dusk) {
  const named = name => {
    const node = model.getObjectByName(name);
    if (!node) throw new Error('Missing Sky Post node ' + name);
    return node;
  };
  const instance = name => named(name).clone(true);
  const root = new THREE.Group(), body = instance('Courier');
  root.add(body);
  scene.add(root);
  const wings = ['WingNear', 'WingFar'].map(name => body.getObjectByName(name));
  const eyes = ['EyeNear', 'EyeFar'].map(name => body.getObjectByName(name));
  const tail = body.getObjectByName('Tail'), scarf = body.getObjectByName('Scarf');
  body.position.set(0, 0, 0);
  const cloth = scarf.geometry.getAttribute('position');
  // A separate, dynamic stream keeps the static glTF buffer off the upload path.
  const animated = new THREE.Float32BufferAttribute(new Float32Array(cloth.count * 3), 3);
  animated.setUsage(THREE.DynamicDrawUsage);
  scarf.geometry.setAttribute('position', animated);
  const mats = {}, finishes = new Map();
  body.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true;
    if (!finishes.has(o.material)) {
      const finish = o.material.clone();
      finish.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>', `
          float edge = pow(1. - max(0., dot(normal, normalize(vViewPosition))), 3.);
          float key = max(0., dot(normal, normalize(vec3(-.55,.86,.1))));
          gl_FragColor.rgb += (.08 + .45 * key) * edge * vec3(1.,.84,.54);
          #include <tonemapping_fragment>`);
      };
      finishes.set(o.material, finish);
    }
    o.material = finishes.get(o.material);
    const tag = o.material.name;
    if (tag === 'Plumage' || tag === 'Primaries') {
      const target = tag === 'Plumage' ? 'body' : 'wing';
      const src = o.geometry.getAttribute('color');
      const colors = new Float32Array(src.count * 3);
      for (let i = 0; i < src.count; i++) {
        const shade = Math.min(1, src.getZ(i) * (target === 'body' ? 1.12 : 1.26));
        colors.fill(shade, i * 3, i * 3 + 3);
      }
      o.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      mats[target] = o.material;
    }
  });
  function skin(key) {
    mats.body.color.setHex(SKINS[key].body);
    mats.wing.color.setHex(SKINS[key].wing);
  }

  // Camera-facing glints and soft paper-gold haloes. Shared across every letter.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
  for (const [pos, alpha] of [[0, .96], [.33, .73], [.6, .31], [1, 0]]) {
    grad.addColorStop(pos, 'rgba(255,255,255,' + alpha + ')');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const glowMat = new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(canvas), color: 0xffc741, depthWrite: false, transparent: true,
    blending: THREE.AdditiveBlending, toneMapped: false, opacity: .76
  });
  const glint = new THREE.Shape();
  for (let i = 0; i <= 8; i++) {
    const r = i % 2 ? .235 : 1, theta = i * Math.PI / 4;
    glint[i ? 'lineTo' : 'moveTo'](r * Math.cos(theta) * .7, r * Math.sin(theta));
  }
  const starGeo = new THREE.ShapeGeometry(glint);
  const starMat = new THREE.MeshBasicMaterial({ color: 0xfffbd0, toneMapped: false });
  const star = () => new THREE.Mesh(starGeo, starMat);
  const aura = new THREE.Group();
  const shield = new THREE.Mesh(
    new THREE.SphereGeometry(.92, 32, 20),
    new THREE.ShaderMaterial({
      vertexShader: `varying float rim;
        void main(){
          vec4 p=modelViewMatrix*vec4(position,1.);
          rim=1.-max(0.,dot(normalize(-p.xyz),normalize(normalMatrix*normal)));
          gl_Position=projectionMatrix*p;
        }`,
      fragmentShader: `varying float rim;
        void main(){
          gl_FragColor=vec4(1.,.73,.15,.055+.78*pow(rim,2.));
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false
    })
  );
  aura.add(shield);
  for (let i = 0; i < 3; i++) aura.add(star());
  root.add(aura);
  const bird = { root, body, wings, eyes, tail, mats, scarf, aura, skin };

  function poseBird(t, intro, charged, rescuing, reduced) {
    for (let i = 0; i < animated.count; i++) {
      const x = cloth.getX(i), w = -x;
      const ripple = Math.sin(14 * t - w * 7) * w * .078;
      animated.setXYZ(i, x, cloth.getY(i) + (reduced ? 0 : ripple), cloth.getZ(i));
    }
    animated.needsUpdate = true;
    body.rotation.y = -.18 - intro * (.8 + (reduced ? 0 : .072 * Math.sin(t * 1.25)));
    aura.visible = charged || rescuing;
    aura.scale.setScalar(rescuing ? 1.32 : 1);
    for (let j = 1; j < aura.children.length; j++) {
      const a = t * 3 + j * Math.PI * 2 / 3, s = aura.children[j];
      s.position.set(.92 * Math.cos(a), .92 * Math.sin(a), .06);
      s.scale.setScalar(.105 + .027 * Math.sin(t * 5 + j));
    }
  }

  const contactGeo = new THREE.PlaneGeometry(3.7, 3.7).rotateX(-Math.PI / 2);
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTex, transparent: true, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4
  });
  function light(name, stem, count) {
    const tip = instance(name), shaft = tip.getObjectByName(stem);
    tip.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    // Four-metre sections avoid stretching the emblems on tall pennants.
    shaft.scale.y = 1;
    for (let i = 1; i < count; i++) {
      const extra = shaft.clone();
      extra.position.y -= i * 4;
      extra.traverse(o => { o.castShadow = false; });
      tip.add(extra);
    }
    tip.position.set(0, 0, 0);
    return tip;
  }
  const gates = Array.from({ length: CFG.POOL }, () => {
    const group = new THREE.Group();
    const bottom = light('QuayLight', 'Tower', 1), top = light('HangingLight', 'Pennant', 4);
    const tower = bottom.getObjectByName('Tower'), foot = bottom.getObjectByName('Foot');
    const port = bottom.getObjectByName('Porthole');
    const mail = new THREE.Group(), letter = instance('Letter');
    letter.position.set(0, 0, 0);
    const halo = new THREE.Sprite(glowMat);
    halo.position.z = -.17;
    halo.scale.set(2.95, 2.35, 1);
    mail.add(letter, halo, star(), star());
    const contact = new THREE.Mesh(contactGeo, contactMat);
    contact.position.y = .024;
    group.add(bottom, top, mail, contact);
    scene.add(group);
    return { group, top, bottom, mail, letter, tower, foot, port };
  });
  function placeGates(flight, t, halfWidth, centerX, reduced) {
    for (const [i, view] of gates.entries()) {
      const g = flight.gates[i];
      view.group.visible = flight.phase !== 'start' && Math.abs(g.x - centerX) <= halfWidth + 3.5;
      if (!view.group.visible) continue;
      view.group.position.x = g.x;
      view.top.position.y = g.hi;
      view.bottom.position.y = g.lo;
      const shaft = g.lo + view.tower.position.y;
      view.tower.scale.y = shaft / 4;
      view.foot.position.y = -g.lo;
      view.port.position.y = view.tower.position.y - shaft * .457;
      view.port.scale.setScalar(Math.min(1, shaft * .74));
      view.port.visible = shaft > .59;
      view.mail.visible = !g.taken && !g.assisted && !g.passed;
      if (!view.mail.visible) continue;
      view.mail.position.y = g.center;
      const phase = t * 3.5 + g.index * 1.6;
      view.letter.rotation.y = reduced ? 0 : .37 * Math.sin(phase);
      view.letter.rotation.z = reduced ? 0 : .09 * Math.sin(phase + 1);
      for (let j = 2; j <= 3; j++) {
        const spark = view.mail.children[j], sign = j === 2 ? -1 : 1;
        spark.position.set(sign * .54, sign * .47, .081);
        spark.scale.setScalar(.15 + .06 * Math.sin(phase * 2 + j * 3));
      }
    }
  }

  // Depth tint is restricted to scenery. Never wash the courier or a gate into the hills.
  const paints = new Map();
  function scenery(name) {
    const group = instance(name);
    group.traverse(o => {
      if (!o.isMesh) return;
      o.layers.enable(1);
      const source = o.material;
      if (!paints.has(source)) {
        const m = source.clone();
        m.onBeforeCompile = shader => {
          shader.uniforms.uDusk = dusk;
          shader.fragmentShader = 'uniform float uDusk;\n' + shader.fragmentShader;
          shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>', `
            float depth = smoothstep(25., 106., length(vViewPosition));
            vec3 haze = mix(vec3(.408,.74,.85), vec3(.924,.52,.367), uDusk);
            // The night-blue window panes in the vertex palette warm up as the sun sets.
            float pane = step(.034,diffuseColor.b) * (1.-smoothstep(.36,.57,diffuseColor.g / max(.001,diffuseColor.b)));
            gl_FragColor.rgb += vec3(.909,.403,.095) * pane * smoothstep(.47,.94,uDusk);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, haze, .014 + depth * .438);
            #include <tonemapping_fragment>`);
        };
        paints.set(source, m);
      }
      o.material = paints.get(source);
    });
    scene.add(group);
    return group;
  }
  // The route repeats beyond the clock tower. Start-screen coordinates are composed
  // separately, so portrait framing never changes flight distances.
  const islands = [
    ['BeaconBay', -13.4, 24, 1, -.308],
    ['Orchard', 15.4, 30, .94, .307],
    ['Bellhaven', 55, 68, .86, .264],
    ['BeaconBay', 47, 26, 1.04],
    ['Orchard', 70, 25, 1.04],
    ['BeaconBay', 92, 52, 1.05],
    ['Bellhaven', 124, 36, 1.12],
    ['Orchard', 151, 48, .77],
    ['BeaconBay', 182, 23, 1.09],
  ].map(([name, x, z, size, slot]) => {
    const obj = scenery(name);
    return { obj, x, z, size, slot, sails: obj.getObjectByName('Sails') };
  });
  const drifters = [
    ['Sloop', 5, 22, -.681, .72, .156],
    ['Sunrise', -23, 49, 16.05, .817, -.261],
    ['Marigold', 29, 62, 17.36, .815, .269],
    ['Sloop', 55, 19, -.69, .65], ['Sunrise', 45, 38, 13, .78],
    ['Marigold', 71, 47, 18, 1.3], ['Sunrise', 84, 39, 14, .87],
    ['Sloop', 98, 22, -.69, 1], ['Marigold', 142, 51, 12, .91],
    ['Sloop', 162, 26, -.684, .86], ['Sunrise', 196, 36, 14, 1.2],
  ].map(([name, x, z, y, size, slot]) => ({ obj: scenery(name), x, z, y, size, slot, boat: name === 'Sloop' }));

  const flowers = Array.from({ length: 12 }, () => {
    const strip = instance('Verge');
    scene.add(strip);
    return strip;
  });
  const petals = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1, 6),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), 42);
  const petal = new THREE.Object3D();
  const shades = [0xff99a3, 0xffdfad, 0xfff3ed].map(c => new THREE.Color(c));
  for (let i = 0; i < petals.count; i++) petals.setColorAt(i, shades[i % 3]);
  petals.frustumCulled = false;
  petals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(petals);
  function placeIslands(camera, t, distance, intro, reduced, titleBottom) {
    const tan = Math.tan(camera.fov * Math.PI / 360);
    const portrait = Math.min(1, camera.aspect / 1.54);
    const narrow = 1 - portrait;
    const tide = reduced ? 0 : t;
    const wrap = x => ((x - distance + 120) % 240 + 240) % 240 - 120;
    const bloom = Math.max(0, Math.min(1, (distance - 44) / 12, (105 - distance) / 12));
    petals.visible = !reduced && bloom > 0;
    if (petals.visible) {
      for (let i = 0; i < petals.count; i++) {
        const u = i * 4.98, v = (i * 7.86 + t * 1.27) % 16;
        const k = bloom * (.064 + .031 * Math.sin(u)) * Math.min(1, v, 16 - v);
        petal.position.set(24 - ((u + distance + t * 1.16) % 40) + Math.cos(u + t), 15 - v, -4 - i % 11);
        petal.rotation.set(t * 2.12 + u, u + Math.sin(t * 2.58), t * 1.13);
        petal.scale.set(k * 1.37, k * .73, k);
        petal.updateMatrix();
        petals.setMatrixAt(i, petal.matrix);
      }
      petals.instanceMatrix.needsUpdate = true;
    }
    for (const p of islands) {
      const { obj, x, z, size, slot, sails } = p;
      const w = 2 * tan * (camera.position.z + z) * camera.aspect;
      const px = slot ? wrap(x) * (1 - intro) + slot * w * intro * (1 + narrow * .315) : wrap(x);
      obj.visible = Math.abs(px - camera.position.x) < w * .5 + (obj.name === 'Bellhaven' ? 51 : 14)
        && (intro < 1 || !!slot);
      if (!obj.visible) continue;
      obj.position.set(px, waterY, -z);
      obj.scale.setScalar(size * (1 - intro * narrow * .803));
      if (sails) sails.rotation.z = -.47 - tide * .37;
    }
    for (const p of drifters) {
      const { obj, x, z, y, size, slot, boat } = p;
      const w = 2 * tan * (camera.position.z + z) * camera.aspect;
      const dx = Math.sin(tide * .21 + x) * (boat ? .92 : 1.22) * (1 - .68 * narrow);
      const px = slot ? wrap(x) * (1 - intro) + slot * w * intro * (1 + narrow * .24) : wrap(x);
      obj.visible = Math.abs(px - camera.position.x) < w * .5 + 6 && (intro < 1 || !!slot);
      if (!obj.visible) continue;
      const scale = size * (1 - intro * narrow * .74);
      const balloonLine = camera.aspect < 1 ? Math.max(.289, titleBottom + .065) : .12;
      const titleY = camera.position.y + (w / camera.aspect) * (.417 - balloonLine) - scale * 3.4;
      const py = boat ? y : y * (1 - intro) + titleY * intro;
      obj.position.set(px + dx, py + Math.sin(tide * (boat ? 1.82 : .45) + x) * (boat ? .056 : .46), -z);
      obj.rotation.z = Math.sin(tide * 1.32 + x) * (boat ? .042 : .032);
      obj.scale.setScalar(scale);
    }
    for (const [i, strip] of flowers.entries()) {
      const x = ((i * 6 - distance + 36) % 72 + 72) % 72 - 36;
      const z = -8.48 - Math.cos(i * 2.1) * .62;
      const half = tan * (camera.position.z - z) * camera.aspect;
      strip.visible = Math.abs(x - camera.position.x) < half + 4.5;
      if (strip.visible) {
        strip.position.set(x, 0, z);
        strip.scale.set(1.018, .93 + (i % 3) * .144, 1);
      }
    }
  }
  return { bird, gates, islands, drifters, placeIslands, placeGates, poseBird };
}

// A small planar reflection of the islands only. Render the same objects through a
// reflected camera on layer 1. The ripples perturb the projection, never the landmarks.
export function createLake(THREE, scene, renderer, rippleTex, waterY) {
  const mirror = new THREE.PerspectiveCamera();
  const target = new THREE.WebGLRenderTarget(512, 288);
  const palette = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const uniforms = {
    reflection: { value: target.texture }, ripple: { value: rippleTex },
    time: { value: 0 }, travel: { value: 0 }, dusk: { value: 0 }
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `varying vec4 clip;
      varying vec3 vWorld;
      void main() {
        vWorld = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = clip = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
      }`,
    fragmentShader: `varying vec4 clip;
      varying vec3 vWorld;
      uniform sampler2D reflection, ripple;
      uniform float time, travel, dusk;
      void main() {
        vec2 coord = vWorld.xz + vec2(travel,0.);
        vec2 a = texture2D(ripple, coord * vec2(.027,.061) + time * vec2(.014,-.016)).xy - .5;
        vec2 b = texture2D(ripple, coord * vec2(.047,.102) + time * vec2(-.017,.019)).yx - .5;
        vec2 slope = a * .72 + b * .49;
        vec2 projected = clip.xy/clip.w * vec2(.5,-.5) + .5;
        vec4 image = texture2D(reflection, projected + slope * vec2(.032,.109));
        float horizon = smoothstep(14.,92.,-vWorld.z);
        vec3 lake = mix(vec3(.021,.53,.59), vec3(.184,.572,.818), horizon);
        lake += slope.x * vec3(.069,.192,.218);
        lake = mix(lake, vec3(.74,.52,.386), dusk * (.36 + .42 * horizon));
        lake = mix(lake, image.rgb * .85 + vec3(.025,.084,.115), image.a * .6);
        float spark = smoothstep(.211,.257,slope.y) * (.5 + .5 * sin(time*2.+coord.x*.3));
        float foam = smoothstep(.16,.28,abs(a.y)*.78 + abs(b.x)*.51);
        lake += vec3(.69,.92,.93) * (.131*foam + .83*spark);
        vec3 ray = normalize(vWorld - cameraPosition);
        float gleam = abs(ray.x + .237 * ray.z + slope.x * .268);
        lake += vec3(1.,.637,.21) * dusk * exp(-17. * gleam) * (.25 + 1.23 * foam);
        gl_FragColor = vec4(lake,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(1150, 300).rotateX(-Math.PI / 2), material);
  water.position.set(120, waterY, -158);
  scene.add(water);
  const clear = new THREE.Color();
  let last = -Infinity;
  function reflect(camera, t, scroll, dusk, width, force = false) {
    uniforms.time.value = t;
    uniforms.travel.value = scroll % 1000;
    uniforms.dusk.value = dusk;
    const height = Math.min(768, Math.round(width / camera.aspect));
    if (target.width !== width || target.height !== height) {
      target.setSize(width, height);
      force = true;
    }
    if (!force && t >= last && t - last < 1 / 24) return;
    last = t;
    mirror.copy(camera);
    mirror.layers.set(1);
    mirror.position.y = 2 * waterY - camera.position.y;
    mirror.quaternion.x *= -1;
    mirror.quaternion.z *= -1;
    const auto = renderer.shadowMap.autoUpdate;
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(clear);
    renderer.shadowMap.autoUpdate = false;
    scene.overrideMaterial = palette;
    renderer.setClearColor(0, 0);
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, mirror);
    scene.overrideMaterial = null;
    renderer.shadowMap.autoUpdate = auto;
    renderer.setClearColor(clear, alpha);
    renderer.setRenderTarget(null);
  }
  return { water, reflect, target };
}
