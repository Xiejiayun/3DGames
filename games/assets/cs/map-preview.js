import * as T from 'three';

// The pier has both instanced cargo and textured structures. The depth
// pass uses linear output and no fog. Compile one representative of each
// kind without allocating another full-size shadow map or drawing a pixel.
async function preparePierShadows(renderer,camera,scene,retired) {
  const depth=new T.Scene(),seen=new Set(),parts=[];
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
  let linking;
  try {
    renderer.setRenderTarget(target);
    linking=renderer.compileAsync(depth,camera);
    return linking;
  } finally {
    renderer.setRenderTarget(previous);
    target.dispose();
    // A resize, another map or the first draw may retire this preview while
    // the driver still checks link status. Never delete a program under it.
    // Other view jobs can fail or hang without holding up this cleanup.
    Promise.allSettled([retired,linking]).then(()=>{
      for(const part of parts) {
        part.material.dispose();
        part.dispose?.();
      }
    });
  }
}

async function prepareView(game,map,retired) {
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
  const shadows=map.key==='pier' ? preparePierShadows(renderer,camera,view,retired) : null;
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

// Use the same temporary depth programs as a district change, but submit
// all three cameras together. The HTML lobby can take input immediately.
export function prepareOpening(game,upgrade=false) {
  const {renderer:r,scene,camera,map}=game;
  if(!r.extensions.has('KHR_parallel_shader_compile')) return null;
  return previewTask(map,async retired=>{
    const views=[[scene,camera],[game.vmScene,game.vmCamera],[game.fitting.scene,game.fitting.camera]];
    // After an anisotropy change, submit texture updates before queuing a
    // new batch of programs. Some drivers make uploads wait for shader links.
    const upload=upgrade ? uploadTextures(r,map) : null;
    const jobs=views.map(async ([view,eye])=>r.compileAsync(view,eye));
    if(r.shadowMap.enabled && map.key==='pier') jobs.push(preparePierShadows(r,camera,scene,retired));
    await Promise.all([...jobs,upload??uploadTextures(r,map)]);
  },true);
}

// Keep the lobby interactive while shaders link. Never make a driver's
// optional completion notification a condition for starting a game.
export function preparePreview(game,map) {
  const r=game.renderer;
  if(map===game.map || game.contextLost || !r.shadowMap.enabled ||
     game.warmed.has(map.key+':lit') || !r.extensions.has('KHR_parallel_shader_compile')) return null;
  return previewTask(map,retired=>prepareView(game,map,retired));
}

function previewTask(map,run,immediate=false) {
  let finish,retire,pending=true;
  const retired=new Promise(resolve=>{retire=resolve;});
  const ready=new Promise(resolve=>{
    let frame;
    finish=()=>{
      if(!pending) return;
      pending=false;
      if(frame!=null) cancelAnimationFrame(frame);
      clearTimeout(timer);
      resolve();
    };
    const timer=setTimeout(finish,1200);
    const submit=()=>run(retired).then(finish,finish);
    if(immediate) submit();
    else frame=requestAnimationFrame(submit);
  });
  return {map,ready,get pending(){return pending;},release(){
    finish();
    retire();
  }};
}
