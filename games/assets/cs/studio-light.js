import * as THREE from 'three';

// Three r186 CubeUV layout. Both renderers share immutable light samples,
// but each owns its GPU texture and can lose its context independently.
export const studioFile = 'studio-r186.rgb11.gz';
export const studioSize = 128;
const width = 3 * studioSize, height = 4 * studioSize;
let samples;

export function decodeStudio(buffer) {
  if (buffer.byteLength !== 8 + width * height * 4) return null;
  const view = new DataView(buffer);
  if (view.getUint32(0,true) !== width || view.getUint32(4,true) !== height) return null;
  // The file stores little-endian differences between consecutive R11G11B10
  // words. Accumulate in a Uint32Array so wraparound is exact.
  const data = new Uint32Array(buffer,8);
  let previous = 0;
  for (let i = 0; i < data.length; i++) {
    data[i] = previous + view.getUint32(8 + i*4,true);
    previous = data[i];
  }
  return data;
}

// The local bake below is always available. A slow or missing optional
// download must never keep the launch screen waiting or change a live frame.
export async function prepareStudioLight(request,limit=5000) {
  if (samples || typeof DecompressionStream !== 'function' || THREE.REVISION !== '186') return;
  request??=new AbortController();
  const timeout = setTimeout(()=>request.abort(),limit);
  try {
    const response = await fetch(new URL(studioFile,import.meta.url),{signal:request.signal});
    if (!response.ok || !response.body) return;
    const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
    const data = decodeStudio(await new Response(stream).arrayBuffer());
    if(data && !request.signal.aborted) samples=data;
  } catch { /* Use the same light rig on the local renderer. */ }
  finally { clearTimeout(timeout); }
}

export function buildEnvMap(renderer) {
  if (renderer.getContext().isContextLost()) return null;
  if (!samples) return renderStudio(renderer);
  const texture = new THREE.DataTexture(samples, width, height, THREE.RGBFormat, THREE.UnsignedInt101111Type);
  texture.mapping = THREE.CubeUVReflectionMapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function disposeEnvMap(texture) {
  (texture?.userData.target || texture)?.dispose();
}

export function renderStudio(renderer) {
  let pm = null; const keepTone = renderer.toneMapping, keepClear = renderer.autoClear, ext = renderer.extensions;
  if (!ext || typeof ext.has !== 'function' || !(ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float'))) return null;
  try {
    pm = new THREE.PMREMGenerator(renderer); const env = new THREE.Scene(), box = new THREE.BoxGeometry(1, 1, 1), mats = [];
    env.background = new THREE.Color(0x0b121c);
    const panel = (color, gain, x, y, z, sx, sy, sz) => {
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(gain), side: THREE.DoubleSide });
      const m = new THREE.Mesh(box, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); env.add(m); mats.push(mat);
    };
    panel(0xffd8a8, 12, 6, 9, -3, 3.8, 0.4, 3.8);
    panel(0xffcfa0, 8, -8, 8, 5, 3.0, 0.4, 3.0);
    panel(0x8ec4ff, 4.5, -10, 3, -7, 0.5, 4, 8);
    panel(0x7aa8d8, 3.2, 0, 12, 0, 18, 0.4, 18);
    panel(0xffb86c, 5.5, 9, 2.5, 4, 0.4, 2.2, 5.5);
    panel(0x1e2631, 1.2, 0, -4, 0, 34, 0.5, 34);
    const target = pm.fromScene(env, 0.035, 0.1, 100), tex = target.texture;
    tex.userData.target = target;
    box.dispose(); for (const m of mats) m.dispose(); pm.dispose(); return tex;
  } catch (err) {
    try { if (pm) pm.dispose(); } catch (e2) { /* nothing to release */ }
    try { renderer.setRenderTarget(null); } catch (e3) { /* not a full renderer */ }
    renderer.toneMapping = keepTone; renderer.autoClear = keepClear; return null;
  }
}
