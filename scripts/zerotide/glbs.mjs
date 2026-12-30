// Offline ZeroTide container utility. Do not evaluate the HTML or reserialize its asset map.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';

const page = fileURLToPath(new URL('../../games/ZeroTide.html', import.meta.url));
const keys = ['hangar', 'orbit', 'theatre0', 'theatre1', 'theatre2', 'theatre3'];
const sha = data => createHash('sha256').update(data).digest('hex');

export function embedded(html) {
  const open = '<script>window.__glbs=';
  const start = html.indexOf(open) + open.length;
  const end = html.indexOf('};', start) + 1;
  assert(start >= open.length && end > start && html.lastIndexOf(open) === start - open.length);
  const source = html.slice(start, end);
  const map = JSON.parse(source);
  assert.deepEqual(Object.keys(map), keys);
  assert.equal(JSON.stringify(map) === source, true, 'Unexpected asset delimiters');
  return { map, start, end };
}

// Reflect the single-buffer, interleaved GLB fast path in the game. The index buffers are
// shared between meshes. Copy just the accessor span, never the whole view, for a local model.
export function inspect(glb) {
  const u32 = at => glb.readUInt32LE(at);
  assert(glb.length >= 28 && u32(0) === 0x46546c67 && u32(4) === 2 && u32(8) === glb.length);
  const offset = u32(12) + 28;
  assert(offset % 4 === 0 && offset <= glb.length && u32(16) === 0x4e4f534a);
  assert(u32(offset - 4) === 0x004e4942 && u32(offset - 8) === glb.length - offset);
  const json = JSON.parse(glb.toString('utf8', 20, offset - 8)), bin = glb.subarray(offset);
  const scene = json.scenes[json.scene ?? 0];
  assert.equal(json.asset.version, '2.0');
  assert.deepEqual(json.buffers, [{ byteLength: bin.length }]);
  assert(!json.extensionsUsed?.length && !json.animations?.length && !json.skins?.length);
  assert(scene.extras.pal && scene.extras.keys.length && scene.nodes.length === json.nodes.length);
  const parts = new Map();
  for (const id of scene.nodes) {
    const node = json.nodes[id], mesh = json.meshes[node.mesh], { name } = node;
    assert(/^\w+$/.test(name) && !parts.has(name) && mesh.primitives.length === 1);
    assert(!node.matrix && !node.rotation && !node.translation && !node.scale && !node.children, name);
    const [primitive] = mesh.primitives, { attributes } = primitive;
    assert((primitive.mode ?? 4) === 4 && !primitive.targets && Object.keys(attributes).length === 4);
    const get = semantic => json.accessors[attributes[semantic]];
    const pos = get('POSITION'), idx = json.accessors[primitive.indices];
    const vertices = json.bufferViews[pos.bufferView], indices = json.bufferViews[idx.bufferView];
    const lead = get('COLOR_0').byteOffset ? 0 : 4;
    for (const [semantic, at] of [['POSITION', lead], ['NORMAL', 12 + lead], ['COLOR_0', lead ? 0 : 24], ['_FINISH', 28]]) {
      const a = get(semantic), bytes = at === 28 || semantic === 'COLOR_0';
      assert(!a.sparse && a.count === pos.count && a.bufferView === pos.bufferView && (a.byteOffset ?? 0) === at, name);
      assert(a.componentType === (bytes ? 5121 : 5126) && !!a.normalized === bytes && a.type === (bytes ? 'VEC4' : 'VEC3'), name);
    }
    for (const view of [vertices, indices]) {
      const first = view.byteOffset ?? 0;
      assert(!view.buffer && Number.isSafeInteger(first) && first >= 0 && view.byteLength > 0 && first + view.byteLength <= bin.length);
    }
    const vo = vertices.byteOffset ?? 0, size = idx.componentType === 5123 ? 2 : 4;
    const io = (indices.byteOffset ?? 0) + (idx.byteOffset ?? 0);
    assert(vo % 4 === 0 && vertices.byteStride === 32 && vertices.byteLength === 32 * pos.count);
    assert(!indices.byteStride && !idx.sparse && !idx.normalized && idx.type === 'SCALAR' && [5123, 5125].includes(idx.componentType));
    assert(idx.count > 0 && idx.count % 3 === 0 && io % size === 0 && (idx.byteOffset ?? 0) >= 0);
    assert((idx.byteOffset ?? 0) + idx.count * size <= indices.byteLength);
    for (let i = 0; i < idx.count; i++) assert(bin.readUIntLE(io + size * i, size) < pos.count, name);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let v = vo; v < vo + vertices.byteLength; v += 32) {
      assert(scene.extras.keys[bin[v + 31]], name);
      for (let axis = 0; axis < 3; axis++) {
        const p = bin.readFloatLE(v + lead + axis * 4);
        assert(Number.isFinite(p) && Number.isFinite(bin.readFloatLE(v + lead + axis * 4 + 12)), name);
        min[axis] = Math.min(min[axis], p);
        max[axis] = Math.max(max[axis], p);
      }
    }
    assert.deepEqual(pos.min, min, name);
    assert.deepEqual(pos.max, max, name);
    parts.set(name, { node, mesh, vo, vertices: bin.subarray(vo, vo + vertices.byteLength),
      indices: bin.subarray(io, io + idx.count * size), pos, idx, lead });
  }
  return { json, scene, parts, bin, offset };
}

export function ferryOnly(hangar) {
  const { json, scene, parts } = hangar, part = parts.get('ferry');
  const { vertices, indices, node, mesh, idx } = part;
  const primitive = mesh.primitives[0];
  const attributes = {}, accessors = [{ ...idx, bufferView: 0, byteOffset: 0 }];
  for (const [key, id] of Object.entries(primitive.attributes)) {
    attributes[key] = accessors.length;
    accessors.push({ ...json.accessors[id], bufferView: 1 });
  }
  const pad = n => (4 - n % 4) % 4;
  const bin = Buffer.concat([indices, Buffer.alloc(pad(indices.length)), vertices]);
  const data = {
    asset: json.asset, accessors, buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: indices.length, target: 34963 },
      { buffer: 0, byteOffset: bin.length - vertices.length, byteLength: vertices.length, byteStride: 32, target: 34962 }],
    materials: [json.materials[primitive.material]],
    meshes: [{ ...mesh, primitives: [{ ...primitive, indices: 0, material: 0, attributes }] }],
    nodes: [{ ...node, mesh: 0 }], scenes: [{ ...scene, nodes: [0] }], scene: 0,
  };
  const text = Buffer.from(JSON.stringify(data)), length = text.length + pad(text.length);
  const result = Buffer.alloc(28 + length + bin.length, 32);
  [0x46546c67, 2, result.length, length, 0x4e4f534a].forEach((value, i) => result.writeUInt32LE(value, 4 * i));
  text.copy(result, 20);
  result.writeUInt32LE(bin.length, length + 20);
  result.writeUInt32LE(0x004e4942, length + 24);
  bin.copy(result, length + 28);
  return result;
}

function compatible(base, next) {
  // The script contains separate low-detail indices. Never silently change topology.
  assert.deepEqual(next.json, base.json, 'Metadata, names, layout or bounds changed');
  for (const [name, part] of base.parts) {
    assert(part.indices.equals(next.parts.get(name).indices), 'Changed indices in ' + name);
  }
}
function unpack(encoded) {
  const raw = Buffer.from(encoded, 'base64');
  assert(raw.toString('base64') === encoded, 'Invalid Base64');
  return gunzipSync(raw, { maxOutputLength: 64 * 1024 * 1024 });
}
function save(path, bytes) {
  if (existsSync(path) && readFileSync(path).equals(bytes)) return;
  writeFileSync(path, bytes, { flag: 'wx' }); // no overwriting an existing edition
}

export function processAssets(mode, dir, target, source = page) {
  assert(['extract', 'pack', 'verify'].includes(mode), 'Use verify, extract or pack');
  const html = readFileSync(source, 'utf8'), { map, start, end } = embedded(html);
  const report = { sha256: sha(html), assets: {} };
  if (mode === 'extract') {
    assert(['all', 'ferry', ...keys].includes(target));
    mkdirSync(dir, { recursive: true });
  }
  const local = dir && join(dir, 'ferry.glb');
  if (mode === 'pack') {
    assert(target && keys.concat('ferry').some(k => existsSync(join(dir, k + '.glb'))), 'No input GLBs');
    assert(!(existsSync(local) && existsSync(join(dir, 'hangar.glb'))), 'Choose hangar or ferry, not both');
  }
  for (const key of keys) {
    const bytes = unpack(map[key]), original = inspect(bytes);
    const file = dir && join(dir, key + '.glb');
    let edited = bytes;
    if (mode === 'extract') {
      if (target === key || target === 'all') save(file, bytes);
      if (target === 'ferry' && key === 'hangar') {
        const single = ferryOnly(original);
        inspect(single);
        save(local, single);
      }
    } else if (mode === 'pack') {
      if (key === 'hangar' && existsSync(local)) {
        const patch = inspect(readFileSync(local));
        compatible(inspect(ferryOnly(original)), patch);
        edited = Buffer.from(bytes);
        patch.parts.get('ferry').vertices.copy(edited, original.offset + original.parts.get('ferry').vo);
      } else if (existsSync(file)) edited = readFileSync(file);
      if (!bytes.equals(edited)) {
        compatible(original, inspect(edited));
        map[key] = gzipSync(edited, { level: 9 }).toString('base64');
        assert(unpack(map[key]).equals(edited));
      }
    }
    report.assets[key] = { bytes: edited.length, base64: map[key].length, nodes: original.parts.size,
      sha256: sha(edited), changed: !edited.equals(bytes) };
  }
  if (mode === 'pack') {
    const out = html.slice(0, start) + JSON.stringify(map) + html.slice(end);
    report.output = sha(out);
    save(target, Buffer.from(out));
  }
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , mode, ...args] = process.argv;
  const result = mode === 'verify' ? processAssets(mode, null, null, args[0]) : processAssets(mode, ...args);
  console.log(JSON.stringify(result, null, 2));
}
