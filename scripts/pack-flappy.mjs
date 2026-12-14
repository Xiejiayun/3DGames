// Optional art step after model-flappy.py. Site builds consume the committed GLB.
// Pinned tooling and the two commands are in README.md.
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMeshQuantization } from '@gltf-transform/extensions';
import { dedup, prune, quantize, weld } from '@gltf-transform/functions';
import validator from 'gltf-validator';

const file = new URL('../games/assets/flappy/sky-post.glb', import.meta.url);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const raw = await readFile(file);
const doc = await io.readBinary(raw);
// Keep positions, camera and pivots in metres. Normal and colour quantization
// needs no decoder and preserves the gameplay transforms on every named node.
await doc.transform(
  weld(), dedup({ keepUniqueNames: true }), prune(),
  quantize({ pattern: /^(NORMAL|COLOR_0)$/, quantizeNormal: 8, quantizeColor: 8 })
);
doc.createExtension(KHRMeshQuantization).setRequired(true);
const packed = await io.writeBinary(doc);
const root = (await io.readBinary(packed)).getRoot();
for (const mat of ['Plumage', 'Primaries']) {
  assert.ok(root.listMaterials().some(m => m.getName() === mat), 'Lost skin material ' + mat);
}
const { issues } = await validator.validateBytes(packed, { maxIssues: 20 });
assert.equal(issues.numErrors + issues.numWarnings, 0, JSON.stringify(issues.messages));
await writeFile(file, packed);
console.log(`Sky Post GLB verified. ${raw.length} → ${packed.length} bytes.`);
