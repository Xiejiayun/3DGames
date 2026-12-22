// Module workers do not inherit a document's import map.
import { MeshoptSimplifier } from '../../../vendor/three-0.186.1-simplifier.module.js';

self.onmessage=async ({data:{id,positions,indices}})=>{
  try {
    await MeshoptSimplifier.ready;
    if (!MeshoptSimplifier.supported) throw Error('WebAssembly unavailable');
    if (!indices) {
      const n=positions.length/3;
      indices=n>65535 ? new Uint32Array(n) : new Uint16Array(n);
      for(let i=0;i<n;i++) indices[i]=i;
    }
    const target=Math.max(3,Math.floor(indices.length*.18/3)*3);
    const [reduced]=MeshoptSimplifier.simplify(indices,positions,3,target,.008,['Permissive','ErrorAbsolute']);
    if(reduced.length && reduced.length<indices.length*.85) {
      self.postMessage({id,reduced},[reduced.buffer]);
    } else self.postMessage({id});
  } catch { self.postMessage({id,failed:true}); }
};
