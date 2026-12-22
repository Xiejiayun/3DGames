import { readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { build } from 'esbuild';

// Keep editable modules and the raw models available. The production page
// starts the same game with a single runtime request, alongside the model
// downloads. Use the models' directory for import.meta.url and the worker.
export async function buildCS(root,output,threeVersion) {
  const page=join(output,'games/cs.html');
  const html=await readFile(page,'utf8');
  const main=html.match(/<script type="module" id="cs-runtime">([\s\S]*?)<\/script>/);
  const preload='<link rel="modulepreload" href="./assets/cs/scenes.js">';
  const styles=[...html.matchAll(/<link rel="stylesheet" href="(\.\/assets\/cs\/[\w-]+\.css)">/g)];
  if(!main || !styles.length || !html.includes(preload)) throw Error('Missing CS runtime or style entry');
  const games=join(root,'games');
  const [runtime,css]=await Promise.all([
    build({
      stdin:{contents:main[1],resolveDir:games,sourcefile:'cs.html'},
      outdir:join(output,'games/assets/cs'),entryNames:'runtime-[hash]',
      format:'esm',bundle:true,minify:true,charset:'utf8',metafile:true,external:['three'],
      plugins:[{
        name:'share-model-downloads',
        setup(builder) {
          // The earlier async module and the game must share one Map of promises.
          builder.onResolve({filter:/\/model-files\.js$/},()=>({path:'./model-files.js',external:true}));
        },
      }],
    }),
    build({
      stdin:{contents:styles.map(([,href])=>'@import "'+href+'";').join('\n'),loader:'css',resolveDir:games},
      bundle:true,write:false,minify:true,charset:'utf8',
      loader:{'.webp':'file'},assetNames:'assets/cs/[name]',outdir:join(output,'games'),
    }),
  ]);
  const file=Object.keys(runtime.metafile.outputs).find(path=>path.endsWith('.js'));
  const sheet=css.outputFiles.find(f=>f.path.endsWith('.css'));
  if(!file || !sheet) throw Error('Missing CS bundle');
  const src='./assets/cs/'+basename(file), vendor='../vendor/three-'+threeVersion;
  const warm=[vendor+'.module.js',src,vendor+'-gltf.module.js',vendor+'-meshopt.module.js'];
  let packed=html.replace(preload,warm.map(href=>'<link rel="modulepreload" href="'+href+'">').join('\n'))
    .replace(main[0],'<script type="module" id="cs-runtime" src="'+src+'"></script>');
  for(const [tag] of styles) packed=packed.replace(tag,()=>tag===styles[0][0] ? '<style>'+sheet.text+'</style>' : '');
  await writeFile(page,packed);
}
