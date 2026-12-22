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
    this.masked=[];
    this.tests=[];
    this.culling=[];
    // The solo player can be the only dynamic caster for long stretches.
    // Ignore sub-centimeter breathing, but compare against the last pose
    // drawn so a slow turn or a series of tiny steps will still accumulate.
    this.pose=[];
    this.measure=m=>{
      const i=this.joint++;
      const a=this.pose[i]??={p:new T.Vector3(),q:new T.Quaternion(),s:new T.Vector3()};
      if(a.id===m.id && a.visible===m.visible && a.p.distanceToSquared(m.position)<.009**2 &&
         Math.abs(a.q.dot(m.quaternion))>.999995 && a.s.equals(m.scale)) return;
      a.id=m.id;
      a.visible=m.visible;
      a.p.copy(m.position);
      a.q.copy(m.quaternion);
      a.s.copy(m.scale);
      this.moved=true;
    };
    const owner=this;
    // The sun and the eye share layers. Only admit the local body to the
    // directional light's frustum, so it writes no color or camera depth.
    this.sunOnly=function(frustum) {
      return frustum===owner.shadow.getFrustum() && frustum.intersectsObject(this);
    };
    this.mask=m=>{
      if(!m.isMesh) return;
      this.masked.push(m);
      this.tests.push(m.intersectsFrustum);
      this.culling.push(m.frustumCulled);
      m.intersectsFrustum=this.sunOnly;
      m.frustumCulled=true;
    };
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

  begin(g,quality,camera=g.camera,time=g.time,actors=null,firstPerson=g.player.avatar.rig?.root) {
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
      // Menu and overview cameras can be far away from the last player.
      if(firstPerson && firstPerson.position.distanceToSquared(camera.position)<9) list.push(firstPerson);
    }

    const changed=list.length!==last.length || list.some((o,i)=>o!==last[i]);
    const due=list.length && (time<this.time || time+1e-6>=this.next);
    if(!pass.needsUpdate && !changed && !due) return;
    const solo=!actors && list.length===1 && list[0]===firstPerson;
    if(solo) {
      this.moved=false;
      this.joint=0;
      firstPerson.traverse(this.measure);
    }
    const still=solo && !this.moved && !pass.needsUpdate && !changed && time>=this.time;
    const period=1/(high ? 60 : ratio>=.9 ? 24 : 15);
    // Preserve the fractional remainder on 90/120/144 Hz displays.
    this.next=due && !changed && time>=this.time && time-this.next<period
      ? this.next+period : time+period;
    this.time=time;
    if(still) return;
    this.previous=list;
    this.visible=last;
    this.visible.length=0;
    pass.needsUpdate=true;
    if(firstPerson && list.includes(firstPerson)) {
      this.body=firstPerson;
      this.wasVisible=firstPerson.visible;
      this.attached=!firstPerson.parent;
      if(this.attached) g.scene.add(firstPerson);
      firstPerson.visible=true;
      firstPerson.traverseVisible(this.mask);
    }
    for(const group of list) group.traverseVisible(this.cast);
  }

  end() {
    for(const m of this.changed) m.castShadow=false;
    this.changed.length=0;
    if(this.body) {
      for(let i=0;i<this.masked.length;i++) {
        const m=this.masked[i];
        m.intersectsFrustum=this.tests[i];
        m.frustumCulled=this.culling[i];
      }
      this.masked.length=this.tests.length=this.culling.length=0;
      this.body.visible=this.wasVisible;
      if(this.attached) this.body.removeFromParent();
      this.body=null;
    }
  }
}
