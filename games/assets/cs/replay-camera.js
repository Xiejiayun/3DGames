import * as T from 'three';
import { FlightCamera } from './flight-camera.js';
import { SIGNAL } from './signal-rules.js';

// A deterministic camera path also works when the time slider jumps backwards.
// Sweep a sphere larger than the near plane, including the recorded height
// of barrels that have since been destroyed.
export class ReplayCamera {
  constructor(map) {
    this.view=new T.PerspectiveCamera(62,1,.045,1500);
    this.view.rotation.order='YXZ';
    this.anchor=new T.Vector3();
    this.arm=new T.Vector3();
    this.focus=new T.Vector3();
    this.test=new T.Vector3();
    this.contact={};
    this.collision=map.world;
    if(map.drums.some(d=>d.done)) {
      this.collision=map.world.copyForReplay();
      this.broken=this.collision.cols.filter(c=>c.drum?.done);
    }
  }

  // Sight lines, camera clearance and directional audio must use the
  // same cover as the recorded frame, including when seeking backwards.
  coverAt(drums) {
    if(this.broken && this.mask!==drums) {
      this.mask=drums;
      for(const c of this.broken) c.maxY=drums & (1<<c.drum.i) ? .42 : .9;
    }
    return this.collision;
  }

  blocked(p,radius) {
    return this.collision.sphereContact(p.x,p.y,p.z,radius,this.contact);
  }

  sweep(camera,drums,steps) {
    this.coverAt(drums);
    const {anchor,arm,test,view}=this;
    view.aspect=camera.aspect;
    view.updateProjectionMatrix();
    const radius=Math.max(.14,view.near*Math.hypot(view.aspect,1)*Math.tan(view.fov*Math.PI/360)+.06);
    if(this.blocked(anchor,radius)) return -1;
    let distance=0;
    for(let i=1;i<=steps;i++) {
      const d=i*.1;
      test.copy(anchor).addScaledVector(arm,d);
      if(this.blocked(test,radius)) {
        // Refine the last step so gliding along cover won't move in 10 cm jumps.
        for(let step=.05;step>.002;step*=.5) {
          test.copy(anchor).addScaledVector(arm,distance+step);
          if(!this.blocked(test,radius)) distance+=step;
        }
        break;
      }
      distance=d;
    }
    return distance;
  }

  projectile(camera,frame,orbit) {
    const rig=this.flight??=new FlightCamera();
    const view=rig.frame(camera,this.coverAt(frame.a.drums),frame,orbit);
    this.anchor.copy(rig.target);
    return view;
  }

  shoulder(camera,foe,{a,b,t,fraction=t,time=a.time},orbit) {
    const i=orbit.shooter*2;
    this.atEye=false;
    const down=!(a.sights[i]>0) && a.allies?.[orbit.ally-1];
    if(!foe?.visible || (!down && !(a.sights[i]>0))) return camera;
    const {anchor,arm,view,focus}=this;
    // Stay by the fallen teammate until their actual return. Don't use
    // the tumbling body's orientation or blend towards a distant spawn.
    const blend=!down && b.sights[i] ? fraction : 0;
    const fall=down ? T.MathUtils.smoothstep(SIGNAL.respawn-down.back+time-a.time,0,.55) : 0;
    anchor.copy(foe.position);
    anchor.y+=down ? 1.28-.78*fall : T.MathUtils.lerp(a.sights[i],b.sights[i],blend);
    // Use the recorded aim, including misses and time spent looking away.
    // Keeping the offset smaller on portrait phones leaves the rifle in frame.
    const yaw=(down?down.yaw:foe.rotation.y)+orbit.yaw;
    const pitch=T.MathUtils.clamp(orbit.pitch+(down ? .23*fall : -T.MathUtils.lerp(a.sights[i+1],b.sights[i+1],blend)),-1,1.18);
    const sy=Math.sin(yaw),cy=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch);
    arm.set(sy*cp,sp,cy*cp);
    focus.copy(anchor).addScaledVector(arm,-8);
    const side=Math.min(.34,camera.aspect*.31);
    arm.x+=cy*side-sy*sp*.21;
    arm.y+=cp*.21;
    arm.z-=sy*side+cy*sp*.21;
    arm.normalize();
    const distance=this.sweep(camera,a.drums,24);
    if(distance<0) return camera;
    this.atEye=distance<.95;
    view.position.copy(anchor).addScaledVector(arm,this.atEye ? 0 : distance);
    view.lookAt(focus);
    view.updateMatrixWorld();
    return view;
  }

  follow(camera,hero,frame,orbit) {
    const {a,b,t}=frame, {anchor,arm,view}=this;
    // A body lying on a slope can rotate past vertical. Keep the shot's
    // heading even when the rig's Euler yaw would flip by half a turn.
    const yaw=(a.alive===false ? camera.rotation.y : hero.rotation.y)+orbit.yaw;
    const elevation=T.MathUtils.clamp(.22+orbit.pitch-camera.rotation.x*.3,-.32,1.14);
    const height=T.MathUtils.lerp(a.height,b.height,t)*.56;
    // Pivot around the trunk, including the fall after a lethal hit.
    anchor.set(0,height,0).applyQuaternion(hero.quaternion).add(hero.position);
    anchor.y=Math.max(anchor.y,hero.position.y+.31);
    arm.set(Math.sin(yaw)*Math.cos(elevation),Math.sin(elevation),Math.cos(yaw)*Math.cos(elevation));
    const distance=this.sweep(camera,a.drums,36);
    // In a tight corner there may be no room for a camera behind the head.
    if(distance<1) return camera;
    view.position.copy(anchor).addScaledVector(arm,distance);
    view.lookAt(anchor);
    view.updateMatrixWorld();
    return view;
  }
}
