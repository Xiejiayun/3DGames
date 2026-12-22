import * as T from 'three';

// A deterministic camera path also works when the time slider jumps backwards.
// Sweep a sphere larger than the near plane, including the recorded height
// of barrels that have since been destroyed.
export class ReplayCamera {
  constructor(map) {
    this.map=map;
    this.view=new T.PerspectiveCamera(62,1,.045,1500);
    this.view.rotation.order='YXZ';
    this.anchor=new T.Vector3();
    this.arm=new T.Vector3();
    this.test=new T.Vector3();
    this.contact={};
  }

  blocked(p,radius,drums) {
    if(this.map.world.sphereContact(p.x,p.y,p.z,radius,this.contact)) return true;
    for(const d of this.map.drums) {
      if(d.done && !(drums & (1<<d.i)) && p.y<.9+radius && p.y>-radius &&
         Math.abs(p.x-d.x)<.3+radius && Math.abs(p.z-d.z)<.3+radius) return true;
    }
    return false;
  }

  follow(camera,hero,frame,orbit) {
    const {a,b,t}=frame, {anchor,arm,test,view}=this;
    view.aspect=camera.aspect;
    view.updateProjectionMatrix();
    const radius=Math.max(.14,view.near*Math.hypot(view.aspect,1)*Math.tan(view.fov*Math.PI/360)+.06);
    // A body lying on a slope can rotate past vertical. Keep the shot's
    // heading even when the rig's Euler yaw would flip by half a turn.
    const yaw=(a.alive===false ? camera.rotation.y : hero.rotation.y)+orbit.yaw;
    const elevation=T.MathUtils.clamp(.22+orbit.pitch-camera.rotation.x*.3,-.32,1.14);
    const height=T.MathUtils.lerp(a.height,b.height,t)*.56;
    // Pivot around the trunk, including the fall after a lethal hit.
    anchor.set(0,height,0).applyQuaternion(hero.quaternion).add(hero.position);
    anchor.y=Math.max(anchor.y,hero.position.y+.31);
    arm.set(Math.sin(yaw)*Math.cos(elevation),Math.sin(elevation),Math.cos(yaw)*Math.cos(elevation));
    if(this.blocked(anchor,radius,a.drums)) return camera;
    let distance=0;
    for(let i=1;i<=36;i++) {
      const d=i*.1;
      test.copy(anchor).addScaledVector(arm,d);
      if(this.blocked(test,radius,a.drums)) {
        // Refine the last step so gliding along cover won't move in 10 cm jumps.
        for(let step=.05;step>.002;step*=.5) {
          test.copy(anchor).addScaledVector(arm,distance+step);
          if(!this.blocked(test,radius,a.drums)) distance+=step;
        }
        break;
      }
      distance=d;
    }
    // In a tight corner there may be no room for a camera behind the head.
    if(distance<1) return camera;
    view.position.copy(anchor).addScaledVector(arm,distance);
    view.lookAt(anchor);
    view.updateMatrixWorld();
    return view;
  }
}
