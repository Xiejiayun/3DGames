// Keep the initial download independent of Three.js and the rest of the game.
// The server also publishes plain GLBs for clients without native gzip.
export const SITES=['pier','souk','summit'];
export function deployment() {
  try { return JSON.parse(localStorage.getItem('midnight-port.deployment')) || {}; }
  catch { return {}; }
}

async function unpack(key) {
  if (typeof DecompressionStream!=='function') return null;
  try {
    const decoder=new DecompressionStream('gzip');
    const response=await fetch(new URL(key+'.glb.gz',import.meta.url));
    if (!response.ok || !response.body) return null;
    const file=await new Response(response.body.pipeThrough(decoder)).arrayBuffer();
    const header=new DataView(file);
    if (file.byteLength>=12 && header.getUint32(0,true)===0x46546c67 &&
        header.getUint32(4,true)===2 && header.getUint32(8,true)===file.byteLength) return file;
  } catch { /* A missing or truncated pack can be retried as the original. */ }
  return null;
}

const initial=new Map();
let requested=false;

export function startDownloads() {
  if (requested || initial.size) return;
  const site=deployment().site;
  for (const key of ['cast',SITES.includes(site)?site:SITES[0]]) initial.set(key,unpack(key));
}

export function modelBytes(key) {
  requested=true;
  const bytes=initial.get(key);
  initial.delete(key);
  return bytes || unpack(key);
}
