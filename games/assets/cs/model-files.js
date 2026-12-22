// Keep the initial download independent of Three.js and the rest of the game.
// The server also publishes plain GLBs for clients without native gzip.
export const SITES=['pier','souk','summit'];
export function deployment() {
  try { return JSON.parse(localStorage.getItem('midnight-port.deployment')) || {}; }
  catch { return {}; }
}

const transfers=new Map();
export function downloadStats() {
  let loaded=0,total=0,known=transfers.size>=2;
  for(const item of transfers.values()) {
    loaded+=item.loaded;
    total+=item.total;
    if(!item.total || item.loaded>item.total) known=false;
  }
  return {loaded,total:known ? total : 0};
}

// A slow connection can keep making progress for minutes. Limit only
// stretches with no response or data, including the raw-file retry.
async function download(key,decoder) {
  const url=new URL(key+(decoder?'.glb.gz':'.glb'),import.meta.url);
  const progress={loaded:0,total:0};
  transfers.set(key,progress);
  const controller=new AbortController();
  let timeout;
  const arm=()=>{
    clearTimeout(timeout);
    timeout=setTimeout(()=>controller.abort(),15000);
  };
  arm();
  try {
    const response=await fetch(url,{signal:controller.signal});
    if(!response.ok) throw Error(key+' · HTTP '+response.status);
    if(!response.headers.get('content-encoding')) {
      progress.total=Number(response.headers.get('content-length')) || 0;
    }
    let source=response.body;
    if(source?.pipeThrough && typeof TransformStream==='function') {
      source=source.pipeThrough(new TransformStream({
        transform(chunk,sink) {
          arm();
          progress.loaded+=chunk.byteLength;
          sink.enqueue(chunk);
        },
      }));
    } else {
      // Without chunk notifications we cannot distinguish a slow download
      // from a stalled body. Keep the raw-file path usable on older browsers.
      clearTimeout(timeout);
      if(decoder) throw Error('Streaming decompression unavailable');
      const file=await response.arrayBuffer();
      progress.loaded=progress.total=file.byteLength;
      return file;
    }
    if(decoder) source=source.pipeThrough(decoder);
    const bytes=await new Response(source).arrayBuffer();
    progress.total=progress.loaded;
    return bytes;
  } catch(error) {
    if(transfers.get(key)===progress) transfers.delete(key);
    controller.abort();
    throw error;
  } finally { clearTimeout(timeout); }
}

export const rawModelBytes=key=>download(key,null);

async function unpack(key) {
  if (typeof DecompressionStream!=='function') return null;
  try {
    const file=await download(key,new DecompressionStream('gzip'));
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
