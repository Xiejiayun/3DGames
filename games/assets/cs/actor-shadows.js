import * as T from 'three';

// Buildings and characters share the district's directional light. Keep the
// last depth map between updates, including a static-only pass on quiet frames.
export class ActorShadows {
  constructor() {
    this.view=new T.Frustum();
    this.matrix=new T.Matrix4();
    this.bounds=new T.Sphere(new T.Vector3(),4);
    this.previous=[];
    this.visible=[];
    this.changed=[];
    this.cast=m=>{
      if(!m.isMesh || m.castShadow || m.material.transparent || !m.material.visible) return;
      m.castShadow=true;
      this.changed.push(m);
    };
  }

  select(map) {
    const next=map.scene.children.find(o=>o.isDirectionalLight && o.castShadow).shadow;
    // All three districts use the same PCF target. Transfer only the buffer,
    // never the old projection or transform. activateMap forces a fresh pass.
    if(this.shadow?.map) {
      next.map=this.shadow.map;
      this.shadow.map=null;
      next.camera.updateProjectionMatrix();
    }
    this.shadow=next;
    this.previous.length=0;
  }

  release() {
    this.shadow.map?.dispose();
    this.shadow.map=null;
    this.previous.length=0;
  }

  include(group,eye,range) {
    if(!group.visible || group.position.distanceToSquared(eye)>range*range) return;
    // Keep actors just outside the screen whose shadows reach into view.
    this.bounds.center.copy(group.position).y+=.9;
    if(this.view.intersectsSphere(this.bounds)) this.visible.push(group);
  }

  begin(g,quality,camera=g.camera,time=g.time,actors=null) {
    const pass=g.renderer.shadowMap;
    if(!pass.enabled) return;
    const ratio=g.pr/g.maxPr;
    const high=quality==='high' && ratio>=.9;
    const list=this.visible, last=this.previous;
    list.length=0;
    if(g.state!=='menu' && ratio>=.75) {
      const range=high ? 44 : 22;
      camera.updateMatrixWorld();
      this.view.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      if(actors) {
        for(const root of actors) this.include(root,camera.position,range);
      } else {
        for(const e of g.enemies.list) this.include(e.group,camera.position,range);
        for(const e of g.signal.allies) this.include(e.group,camera.position,range);
        if(g.rescue.group.visible) for(const who of g.rescue.people) this.include(who.actor.root,camera.position,range);
      }
    }

    const changed=list.length!==last.length || list.some((o,i)=>o!==last[i]);
    const due=list.length && (time<this.time || time+1e-6>=this.next);
    if(!pass.needsUpdate && !changed && !due) return;
    const period=1/(high ? 60 : ratio>=.9 ? 24 : 15);
    // Preserve the fractional remainder on 90/120/144 Hz displays.
    this.next=due && !changed && time>=this.time && time-this.next<period
      ? this.next+period : time+period;
    this.time=time;
    this.previous=list;
    this.visible=last;
    this.visible.length=0;
    pass.needsUpdate=true;
    for(const group of list) group.traverseVisible(this.cast);
  }

  end() {
    for(const m of this.changed) m.castShadow=false;
    this.changed.length=0;
  }
}
