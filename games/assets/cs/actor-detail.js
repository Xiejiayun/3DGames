import * as T from 'three';

// Only switch index buffers for the world draw. Full geometry stays in use
// for hit tests, close inspection, the lobby and zoomed sights.
export class ActorDetail {
  constructor() {
    this.enabled=typeof Worker!=='undefined' && typeof WebAssembly!=='undefined';
    this.parts=new WeakMap();
    this.reduced=new WeakMap();
    this.pending=new Map();
    this.swapped=[];
  }

  stopWorker() {
    this.worker?.terminate();
    this.worker=null;
    this.pending.clear();
  }

  disable() {
    this.enabled=false;
    this.stopWorker();
  }

  receive({id,reduced,failed}) {
    const original=this.pending.get(id);
    this.pending.delete(id);
    if(failed) { this.disable(); return; }
    if(original && reduced) {
      const mesh=new T.BufferGeometry();
      // The source buffers stay resident for close views. Reuse positions,
      // normals, UVs and colours so only the shorter index is uploaded.
      for(const [key,value] of Object.entries(original.attributes)) mesh.setAttribute(key,value);
      mesh.setIndex(new T.BufferAttribute(reduced,1));
      mesh.boundingSphere=original.boundingSphere;
      mesh.boundingBox=original.boundingBox;
      this.reduced.set(original,mesh);
    }
    if(!this.pending.size) this.stopWorker();
  }

  request(source) {
    this.reduced.set(source,null);
    if(!this.enabled) return;
    try {
      if (!this.worker) {
        this.worker=new Worker(new URL('./detail-worker.js',import.meta.url),{type:'module'});
        this.worker.onmessage=e=>this.receive(e.data);
        this.worker.onerror=e=>{e.preventDefault(); this.disable();};
        this.worker.onmessageerror=()=>this.disable();
      }
      // A receiver can borrow the complete weapon's vertex buffer but
      // stop before the moving parts. Do not simplify those triangles
      // back into the receiver or the bolt will be drawn twice.
      const pos=source.attributes.position,limit=source.drawRange.count;
      const n=source.index ? pos.count : Math.min(limit,pos.count);
      const positions=new Float32Array(n*3);
      if(!pos.isInterleavedBufferAttribute && !pos.normalized && pos.itemSize===3)
        positions.set(pos.array.subarray(0,n*3));
      else for(let i=0;i<n;i++) {
        positions[3*i]=pos.getX(i); positions[3*i+1]=pos.getY(i); positions[3*i+2]=pos.getZ(i);
      }
      const indices=source.index?.array.slice(0,limit);
      this.pending.set(source.id,source);
      this.worker.postMessage({id:source.id,positions,indices},
        indices?[positions.buffer,indices.buffer]:[positions.buffer]);
    } catch { this.disable(); }
  }

  use(group,view,limit,playback=false) {
    if(!group.visible) return;
    const p=group.position;
    const depth=-(view[2]*p.x+view[6]*(p.y+.95)+view[10]*p.z+view[14]);
    let parts=this.parts.get(group);
    // Smooth out camera bob in play. Seeking a replay should always choose
    // the same mesh at the same time, regardless of the preceding frame.
    if(depth<limit*group.scale.y*(!playback && parts?.distant ? .9 : 1)) {
      if(parts) parts.distant=false;
      return;
    }
    if(!parts) {
      parts={meshes:[]};
      group.traverse(m=>{
        if(!m.isMesh || m.material.transparent || m.userData.worldBolt) return;
        const source=m.geometry;
        if((source.index?.count ?? source.attributes.position.count)<300) return;
        parts.meshes.push({mesh:m,source:null});
      });
      this.parts.set(group,parts);
    }
    parts.distant=true;
    for(const part of parts.meshes) {
      // A shot or a replay seek can change the mesh between draws.
      // Restore exactly the geometry that was active on this frame.
      const source=part.mesh.geometry;
      if(source.drawRange.start) continue;
      if(part.source!==source) {
        part.source=source;
        if(!this.reduced.has(source)) this.request(source);
      }
      const proxy=this.reduced.get(source);
      if(!proxy) continue;
      part.mesh.geometry=proxy;
      this.swapped.push(part);
    }
  }

  begin(g,quality,camera=g.camera,actors=null,zoomed=g.weapons.ads>.1) {
    if(!this.enabled || g.state==='menu' || zoomed) return;
    const pixels=quality==='low'?74:quality==='med'?52:36;
    const limit=Math.max(8,.95*g.canvas.height*camera.projectionMatrix.elements[5]/pixels);
    camera.updateMatrixWorld();
    const view=camera.matrixWorldInverse.elements;
    if(actors) {
      for(const root of actors) this.use(root,view,limit,true);
      return;
    }
    for(const e of g.enemies.list) this.use(e.group,view,limit);
    for(const e of g.signal.allies) this.use(e.group,view,limit);
    if(g.rescueMode) for(const person of g.rescue.people) this.use(person.actor.root,view,limit);
  }

  end() {
    for(const part of this.swapped) part.mesh.geometry=part.source;
    this.swapped.length=0;
  }
}
