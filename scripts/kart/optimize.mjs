// Optional authoring tools only. The site build does not use Blender or Node glTF tooling.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const scratch = resolve('output/playwright/kart-dev');
const tool = createRequire(join(scratch,'tools.cjs'));
const { NodeIO } = tool('@gltf-transform/core');
const { ALL_EXTENSIONS } = tool('@gltf-transform/extensions');
const { dedup, weld, quantize } = tool('@gltf-transform/functions');
const { validateBytes } = tool('gltf-validator');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await mkdir(join(scratch,'packed'), {recursive:true});
for (const name of process.argv.slice(2)) {
  const doc = await io.read(join(scratch,name+'.glb'));
  await doc.transform(weld(), dedup(), quantize({
    quantizePosition: 15, quantizeNormal: 10, quantizeTexcoord: 14,
    quantizeColor: 12, quantizeVolume: 'mesh',
  }));
  const bytes = await io.writeBinary(doc);
  const report = await validateBytes(bytes, { uri:name+'.glb', maxIssues:20 });
  const { numErrors, numWarnings, messages }=report.issues;
  console.log(name, bytes.length, 'bytes,',gzipSync(bytes,{level:9}).length,'gzipped,',
    report.info.totalTriangleCount, 'triangles,',numErrors,'errors,',numWarnings,'warnings');
  if (numErrors || numWarnings) {
    console.error(messages.filter(m=>m.severity<2).slice(0,3));
    process.exitCode=1;
  }
  await writeFile(join(scratch,'packed',name+'.glb'),bytes);
}
