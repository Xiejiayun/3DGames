import * as T from 'three';

// The pier has both instanced cargo and textured structures. The depth
// pass uses linear output and no fog. Compile one representative of each
// kind without allocating another full-size shadow map or drawing a pixel.
async function preparePierShadows(renderer,camera,scene,parts) {
  const depth=new T.Scene(), seen=new Set();
  scene.traverseVisible(node=>{
    if(node.isLight) depth.children.push(node);
    if(!node.isMesh || !node.castShadow || !node.material.visible) return;
    const {map,side}=node.material;
    if(!node.isInstancedMesh && !map) return;
    const key=[!!node.isInstancedMesh,!!node.instanceColor,!!map,side].join('/');
    if(seen.has(key)) return;
    seen.add(key);
    const material=new T.MeshDepthMaterial({map:map || null, side:side===T.DoubleSide ? side : T.BackSide});
    const sample=node.isInstancedMesh
      ? new T.InstancedMesh(node.geometry,material,1) : new T.Mesh(node.geometry,material);
    if(node.instanceColor) sample.setColorAt(0,new T.Color());
    parts.push(sample);
    depth.add(sample);
  });
  const previous=renderer.getRenderTarget(), target=new T.WebGLRenderTarget(1,1);
  try {
    renderer.setRenderTarget(target);
    return renderer.compileAsync(depth,camera);
  } finally {
    renderer.setRenderTarget(previous);
    target.dispose();
  }
}

async function prepareView(game,map,parts) {
  const {renderer,camera,scene}=game;
  // Opening a replay before this frame defers the work until the
  // scorecard is shown again. Don't keep a skipped job in the cache.
  if(game.state==='replay') { game.releasePreview(); return; }
  if(game.map===map || (game.state!=='menu' && game.state!=='won')) return;
  if(game.contextLost || renderer.getContext().isContextLost()) return;
  map.setLowDetail(false);
  // Compile traverses a read-only view. Keep actors, lights and the live
  // district attached to their original parents until selection succeeds.
  const view=new T.Scene();
  view.environment=scene.environment;
  view.fog=map.fog;
  view.children=scene.children.map(node=>node===game.map.scene ? map.scene : node);
  const ready=renderer.compileAsync(view,camera);
  const shadows=map.key==='pier' ? preparePierShadows(renderer,camera,view,parts) : null;
  await Promise.all([ready,shadows,uploadTextures(renderer,map)]);
}

async function uploadTextures(renderer,map) {
  const textures=new Set();
  // Small sprites such as the moon can wait until they enter the view.
  map.scene.traverseVisible(node=>{
    const material=node.material;
    if(!node.isMesh || !material?.visible) return;
    for(const key of ['map','aoMap','lightMap','normalMap','roughnessMap']) {
      if(material[key]?.isTexture) textures.add(material[key]);
    }
  });
  for(const texture of textures) renderer.initTexture(texture);
}

// Keep the lobby interactive while shaders link. Never make a driver's
// optional completion notification a condition for starting a game.
export function preparePreview(game,map) {
  const r=game.renderer;
  if(map===game.map || game.contextLost || !r.shadowMap.enabled ||
     game.warmed.has(map.key+':lit') || !r.extensions.has('KHR_parallel_shader_compile')) return null;
  const parts=[];
  let finish;
  const ready=new Promise(resolve=>{
    finish=()=>{
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      resolve();
    };
    const frame=requestAnimationFrame(()=>prepareView(game,map,parts).then(finish,finish));
    const timer=setTimeout(finish,1200);
  });
  return {map,ready,release(){
    finish();
    // Keep the programs referenced until the first draw acquires them.
    for(const part of parts) {
      part.material.dispose();
      part.dispose?.();
    }
    parts.length=0;
  }};
}
