import * as T from 'three';

// One instanced draw. Keep the dots in the world depth pass so a trace never
// reveals a landing spot behind a wall or through the station floor.
export class ThrowGuide {
  constructor(scene) {
    const paint=new T.MeshBasicMaterial({transparent:true,opacity:.93,toneMapped:false,depthWrite:false});
    const mesh=this.mesh=new T.InstancedMesh(new T.SphereGeometry(1,8,5),paint,88);
    mesh.visible=false;
    mesh.frustumCulled=false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);
    this.matrix=new T.Matrix4();
    this.last=new T.Vector3();
    this.end=new T.Vector3();
    this.sample=point=>{
      if(point.dead) return;
      const bounce=point.landed && !this.bounced;
      if (bounce || this.last.distanceToSquared(point)>.46**2) {
        this.dot(point,bounce ? 1.9 : 1);
        this.bounced=point.landed;
      }
    };
  }

  dot(point,weight) {
    const mesh=this.mesh;
    this.last.copy(point);
    const radius=Math.min(.086,.008+.0035*this.last.distanceTo(this.eye))*weight;
    const index=Math.min(mesh.count,mesh.instanceMatrix.count-1);
    mesh.setMatrixAt(index,this.matrix.makeScale(radius,radius,radius).setPosition(this.last));
    mesh.count=index+1;
  }

  update(g) {
    const w=g.weapons, mesh=this.mesh;
    const selected=w.current==='frag' || w.current==='smoke';
    mesh.visible=selected && g.input.ads && g.player.alive && g.state==='playing' &&
      !w.pending && !w.pendingThrow && w.throwT<0 && w.count(w.current)>0;
    if (!mesh.visible) return;
    const path=w.throwPath();
    mesh.count=0;
    mesh.material.color.setHex(w.current==='smoke'?0x69e9ff:0xffca54);
    this.eye=g.camera.position;
    this.last.copy(path);
    this.bounced=false;
    const end=g.grenades.simulate(path.x,path.y,path.z,path.vx,path.vy,path.vz,3,this.sample);
    this.end.copy(end);
    if(!end.dead) this.dot(end,2.35);
    mesh.instanceMatrix.needsUpdate=true;
  }
}
