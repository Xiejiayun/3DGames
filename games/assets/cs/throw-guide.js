import * as T from 'three';
import { BLAST, blastExposure } from './blast-warnings.js';

// One instanced draw. Keep the dots in the world depth pass so a trace never
// reveals a landing spot behind a wall or through the station floor.
export class ThrowGuide {
  constructor(scene) {
    const paint=new T.MeshBasicMaterial({transparent:true,opacity:.93,toneMapped:false,depthWrite:false});
    const mesh=this.mesh=new T.InstancedMesh(new T.SphereGeometry(1,8,5),paint,144);
    mesh.visible=false;
    mesh.frustumCulled=false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);
    this.matrix=new T.Matrix4();
    this.last=new T.Vector3();
    this.cursor=new T.Vector3();
    this.end=new T.Vector3();
    this.sample=(point,bounce=false)=>{
      if(point.dead) return;
      // Space regular dots along the path between physics samples. Always
      // terminate the segment at a bounce before starting the next arc.
      if (bounce) { this.dot(point,1.9);return; }
      const step=Math.max(.5,Math.min(.6,.015*this.last.distanceTo(this.eye)));
      const d=this.last.distanceTo(point);
      if (d>=step) this.dot(this.cursor.lerpVectors(this.last,point,step/d),1);
    };
  }

  dot(point,weight) {
    const mesh=this.mesh;
    const merge=weight>1 && mesh.count && this.last.distanceToSquared(point)<.12**2;
    this.last.copy(point);
    const radius=Math.min(.086,.008+.0035*this.last.distanceTo(this.eye))*weight;
    const index=Math.min(merge?mesh.count-1:mesh.count,mesh.instanceMatrix.count-1);
    mesh.setMatrixAt(index,this.matrix.makeScale(radius,radius,radius).setPosition(this.last));
    mesh.count=index+1;
  }

  update(g) {
    const w=g.weapons, mesh=this.mesh;
    const selected=w.current==='frag' || w.current==='smoke';
    mesh.visible=selected && g.input.ads && g.player.alive && g.state==='playing' &&
      !w.pending && !w.pendingThrow && w.throwT<0 && w.count(w.current)>0 &&
      (!g.throwDrill || (!g.range.round.attempt && g.range.round.remaining>0));
    this.grade=null;
    this.danger=false;
    this.water=false;
    if (!mesh.visible) return;
    const path=w.throwPath();
    mesh.count=0;
    this.smoke=w.current==='smoke';
    mesh.material.color.setHex(this.smoke?0x69e9ff:0xffca54);
    this.eye=g.camera.position;
    this.last.copy(path);
    const end=g.grenades.destination(w.current,path.x,path.y,path.z,path.vx,path.vy,path.vz,this.sample);
    this.opens=end.opens;
    this.end.copy(end);
    this.bounced=end.landed;
    this.water=end.dead && g.map?.key==='pier' && end.z>g.map.bounds.maxZ+1;
    if(this.water) mesh.material.color.setHex(0x77c9ff);
    if(!end.dead || this.water) this.dot(end,2.35);
    // Compare the player's current stance with the same blast samples
    // used for damage. Do not test or reveal anybody else's position.
    if(g.throwDrill) {
      this.grade=g.range.round.measure(end);
      if(this.grade.value) mesh.material.color.setHex(this.grade.value===3 ? 0xc3ff91 : 0x88f8ff);
    } else if(!this.smoke && !end.dead && this.end.distanceToSquared(g.player.chest(this.cursor))<BLAST.frag.radius**2) {
      this.danger=blastExposure(g.world,end.x,end.y,end.z,g.player.body)>0;
      if(this.danger) mesh.material.color.setHex(0xff6847);
    }
    mesh.instanceMatrix.needsUpdate=true;
  }
}
