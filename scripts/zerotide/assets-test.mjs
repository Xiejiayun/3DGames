import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { embedded, inspect, ferryOnly, processAssets } from './glbs.mjs';
import { launch, output, probe, source } from './browser.mjs';

const [, , original, file = source, art] = process.argv;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const parse = path => {
  const html = readFileSync(path, 'utf8');
  const { map } = embedded(html);
  const raw = gunzipSync(Buffer.from(map.hangar, 'base64'));
  const hangar = inspect(raw);
  return { html, map, raw, hangar, f: hangar.parts.get('ferry') };
};
const current = parse(file);
mkdirSync(output, { recursive: true });
const dir = mkdtempSync(join(output, 'asset-test-'));
try {
  const local = join(dir, 'ferry.glb');
  for (const path of new Set([file, original].filter(Boolean))) {
    const folder = mkdtempSync(join(dir, 'roundtrip-')), copy = join(folder, 'copy.html');
    const info = processAssets('extract', folder, 'ferry', path);
    const before = statSync(path).mtimeMs;
    const result = processAssets('pack', folder, copy, path);
    assert.equal(info.sha256, result.output);
    assert(readFileSync(copy).equals(readFileSync(path)));
    processAssets('pack', folder, copy, copy);
    assert.equal(statSync(path).mtimeMs, before);
    console.log('PASS six schemas, identity repack', result.output);
  }
  const single = ferryOnly(current.hangar);
  const invalid = Buffer.from(single);
  invalid.writeUInt32LE(0, 0);
  assert.throws(() => inspect(invalid));
  single.writeUInt16LE(1 + single.readUInt16LE(inspect(single).offset), inspect(single).offset);
  writeFileSync(local, single);
  assert.throws(() => processAssets('pack', dir, join(dir, 'invalid.html'), file), /Changed indices/);

  if (original) {
    const base = parse(original);
    assert.equal(sha(base.html), '6ab3c2ce5138b379302ece1271e21a96797f7ca2b7cfc7db3aae6286dbe4386e');
    for (const key of Object.keys(base.map)) if (key !== 'hangar') assert(base.map[key] === current.map[key], key);
    const expected = Buffer.from(base.raw);
    current.f.vertices.copy(expected, base.hangar.offset + base.f.vo);
    assert(expected.equals(current.raw), 'Unexpected changes outside the ferry vertex buffer');
    const prev = base.f.vertices, next = current.f.vertices;
    let changed = 0;
    for (let i = 0; i < prev.length; i += 32) {
      if (prev.subarray(i, i + 32).equals(next.subarray(i, i + 32))) continue;
      changed++;
      assert(prev.readFloatLE(i + 4) >= 2.4, 'No hull or waterline edits');
      const len = Math.hypot(...[12, 16, 20].map(k => next.readFloatLE(i + k)));
      assert(Math.abs(len - 1) < .001);
    }
    console.log('PASS untouched hangar bytes outside ferry, 5 identical payloads, edited vertices', changed);
    if (art) {
      // Bow is +X and glTF is Y-up. Port is -Z and starboard +Z.
      const lights = { ruby: 0, jadeLight: 0 };
      for (let i = 0; i < next.length; i += 32) {
        const role = current.hangar.scene.extras.keys[next[i + 31]];
        if (!Object.hasOwn(lights, role)) continue;
        assert(next.readFloatLE(i + 8) * (role === 'ruby' ? -1 : 1) > 1);
        lights[role]++;
      }
      assert.deepEqual(lights, { ruby: 48, jadeLight: 48 });
      const marker = JSON.parse(readFileSync(join(art, 'done.json'), 'utf8'));
      assert.equal(marker.blender, '5.3.1');
      assert.equal(marker.source, sha(ferryOnly(base.hangar)));
      assert.equal(marker.edited, changed);
      assert.equal(marker.blend_sha256, sha(readFileSync(join(art, 'ferry.blend'))));
      assert.equal(marker.glb_sha256, sha(readFileSync(join(art, 'ferry.glb'))));
      assert.equal(marker.glb_sha256, sha(ferryOnly(current.hangar)));
      const repacked = join(dir, 'repacked.html');
      processAssets('pack', art, repacked, original);
      assert(embedded(readFileSync(repacked, 'utf8')).map.hangar === current.map.hangar);
      console.log('PASS Blender marker, single-node GLB and deterministic repack', marker.glb_sha256);
    }

    // Decode the actual compressed distance levels with the game's own decoder.
    const browser = await launch();
    try {
      const { page, errors } = await probe(browser, { file, expose: 'ot,Zh,G1,' });
      const levels = await page.evaluate(async () => {
        const bytes = Uint8Array.fromBase64(window.__glbs.hangar);
        const buf = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
        const kit = zt.G1(buf), ferry = kit.parts.find(p => p.name === 'ferry').geometry;
        return zt.ot.ferry.filter(Boolean).map(level => [...zt.Zh(level, ferry.attributes.position.count, ferry.index.array)]);
      });
      assert.deepEqual(errors, []);
      assert.deepEqual(levels.map(a => a.length), [11064, 5826, 2112, 846]);
      const area = (data, a, b, c) => {
        const edge = v => [0, 4, 8].map(k => data.readFloatLE(v * 32 + k) - data.readFloatLE(a * 32 + k));
        const [x, y, z] = edge(b), [i, j, k] = edge(c);
        return Math.hypot(y * k - z * j, z * i - x * k, x * j - y * i);
      };
      for (const indices of levels) {
        assert(Math.max(...indices) < current.f.pos.count);
        for (let i = 0; i < indices.length; i += 3) {
          const face = indices.slice(i, i + 3);
          const before = area(prev, ...face), after = area(next, ...face);
          if (before > 1e-7) assert(after > 1e-7, 'New collapsed triangle at ' + i);
        }
      }
      console.log('PASS original LOD indices and noncollapsed triangles');
    } finally { await browser.close(); }
  }
} finally { rmSync(dir, { recursive: true, force: true }); }
