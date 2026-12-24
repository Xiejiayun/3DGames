import { copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";
import { files as ringbreakFiles } from "./package-ringbreak.mjs";
import { buildCS } from "./build-cs.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = join(root, "dist");
const threePkg = JSON.parse(await readFile(join(root, "node_modules/three/package.json"), "utf8"));
const threeVersion = threePkg.version;

async function collectFiles() {
  const files = [
    "index.html",
    ...["sky-post.glb", "flight.js", "harbor.js"].map(name => `games/assets/flappy/${name}`),
    ...ringbreakFiles.map(name => `games/assets/ringbreak/${name}`),
  ];
  for (const asset of (await readdir(join(root, "games/assets/cs"))).sort()) {
    if (/\.(glb|webp|css|js|rgb11\.gz)$/.test(asset)) files.push(`games/assets/cs/${asset}`);
  }
  for (const name of (await readdir(join(root, "games"))).sort()) {
    if (name.endsWith(".html")) files.push(`games/${name}`);
  }
  for (const name of (await readdir(join(root, "assets/previews"))).sort()) {
    if (name.endsWith(".webp")) files.push(`assets/previews/${name}`);
  }
  return files;
}

const files = await collectFiles();

// Publish site pages, game previews, and shared self-hosted Three.js vendor bundles.
await rm(output, { recursive: true, force: true });
await mkdir(join(output, "vendor"), { recursive: true });
let modelPacks = 0;
for (const file of files) {
  const destination = join(output, file);
  await mkdir(dirname(destination), { recursive: true });
  await copyFile(join(root, file), destination);
  if (file.startsWith("games/assets/cs/") && file.endsWith(".glb")) {
    await writeFile(destination + ".gz", gzipSync(await readFile(destination), { level: 9 }));
    modelPacks++;
  }
}

const threeOut = join(output, "vendor", `three-${threeVersion}.module.js`);
const addonsOut = join(output, "vendor", `three-${threeVersion}-addons.module.js`);
const gltfOut = join(output, "vendor", `three-${threeVersion}-gltf.module.js`);
const prismOut = join(output, "vendor", `three-${threeVersion}-prism.js`);
const externalThree = {
  name: "external-three-vendor",
  setup(b) {
    b.onResolve({ filter: /^three$/ }, () => ({ path: `./three-${threeVersion}.module.js`, external: true }));
  },
};

await Promise.all([
  buildCS(root, output, threeVersion),
  copyFile(
    join(root, "node_modules/three/examples/jsm/libs/meshopt_decoder.module.js"),
    join(output, "vendor", `three-${threeVersion}-meshopt.module.js`),
  ),
  copyFile(
    join(root, "node_modules/three/examples/jsm/libs/meshopt_simplifier.module.js"),
    join(output, "vendor", `three-${threeVersion}-simplifier.module.js`),
  ),
  build({
    entryPoints: [join(root, "node_modules/three/build/three.module.js")],
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    outfile: threeOut,
  }),
  build({
    stdin: {
      contents: [
        `export { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';`,
        `export { RenderPass } from 'three/addons/postprocessing/RenderPass.js';`,
        `export { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';`,
        `export { OutputPass } from 'three/addons/postprocessing/OutputPass.js';`,
        `export { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';`,
      ].join("\n"),
      resolveDir: root,
    },
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    outfile: addonsOut,
    plugins: [externalThree],
  }),
  build({
    entryPoints: [join(root, "node_modules/three/examples/jsm/loaders/GLTFLoader.js")],
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    outfile: gltfOut,
    plugins: [externalThree],
  }),
  build({
    stdin: {
      contents: [
        `import * as THREE from 'three';`,
        `import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';`,
        `import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';`,
        `import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';`,
        `import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';`,
        `import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';`,
        `import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';`,
        `globalThis.PV = { THREE, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, mergeGeometries, RoundedBoxGeometry };`,
      ].join("\n"),
      resolveDir: root,
    },
    bundle: true,
    minify: true,
    format: "iife",
    platform: "browser",
    outfile: prismOut,
  }),
]);

// Cloudflare Workers Static Assets response headers (immutable vendor caching + security headers).
await writeFile(join(output, "_headers"), [
  "/*",
  "  X-Content-Type-Options: nosniff",
  "  Referrer-Policy: strict-origin-when-cross-origin",
  "",
  "/vendor/*",
  "  Cache-Control: public, max-age=31536000, immutable",
  "",
  "/games/assets/cs/runtime-*",
  "  Cache-Control: public, max-age=31536000, immutable",
  "",
  "/assets/previews/*",
  "  Cache-Control: public, max-age=86400, stale-while-revalidate=604800",
  "",
].join("\n"));

console.log(`Prepared ${files.length} site files + 1 CS runtime + ${modelPacks} model packs + 6 Three.js ${threeVersion} vendor modules in dist/.`);
