import * as T from 'three';

// The Blender rest pose has hips at .92, knees at .48, ankles at .15 m.
const thigh=.44, shin=.33, ankle=.15, reach=thigh+shin;
const {clamp,smoothstep}=T.MathUtils;
const normal=new T.Vector3(), face=new T.Vector3(0,0,1);

export const stepLength = speed => .7+.174*clamp(speed-1.4,0,6.5);

class Leg {
  constructor(upper,lower,boot) {
    this.upper=upper;
    this.lower=lower;
    this.boot=boot;
  }

  // A stance foot moves back by the distance travelled by the hips. Once its
  // heel rises the toe lifts and the foot swings through to the next step.
  place(phase,speed,kneel,left,grade,across,low,tuck) {
    const pace=Math.min(1,speed/1.3);
    const run=smoothstep(speed,2.6,6.1);
    const travel=stepLength(speed);
    const span=(.35+.055*run)*(1-.42*Math.min(.6,Math.abs(grade)));
    const stance=Math.min(1.06,2*span/travel);
    const u=((phase/Math.PI+(left?0:1))%2+2)%2;
    const progress=Math.max(0,(u-stance)/(2-stance));
    const arc=Math.sin(progress*Math.PI);
    const step=u<=stance ? span-travel*u : -span*Math.cos(progress*Math.PI);
    const folded=low ? .16+.055*Math.cos(u*Math.PI)*pace
      : left ? T.MathUtils.lerp(.39,-.065,tuck) : T.MathUtils.lerp(-.42,-.09,tuck);
    const forward=this.forward=T.MathUtils.lerp(step*pace,folded,kneel);
    const toe=T.MathUtils.lerp(-.5*arc*(1-progress)*pace,left || low ? 0 : -.78*(1-tuck),kneel);
    const lift=low && kneel ? .025*arc*pace : (.105+.145*run)*arc**1.55*pace*(1-kneel);
    // The sole rolls off its front edge when the ankle is raised.
    const pitch=Math.atan(grade);
    this.pitch=pitch+toe;
    this.roll=Math.atan(across*Math.cos(pitch));
    const offset=(ankle*Math.cos(toe)-.18*Math.sin(toe))/Math.cos(pitch)/Math.cos(this.roll);
    this.y=grade*forward+across*this.upper.position.x+offset+lift;
    return this.y+Math.sqrt(Math.max(0,reach*reach-forward*forward));
  }

  solve(hip) {
    const down=hip-this.y;
    const distance=clamp(Math.hypot(this.forward,down),thigh-shin+.001,reach);
    const angle=Math.atan2(this.forward,down)+Math.acos(clamp(
      (thigh*thigh+distance*distance-shin*shin)/(2*thigh*distance),-1,1));
    const bend=-Math.acos(clamp((distance*distance-thigh*thigh-shin*shin)/(2*thigh*shin),-1,1));
    this.upper.rotation.set(angle,0,0);
    this.lower.rotation.x=bend;
    this.boot.rotation.set(this.pitch-angle-bend,0,this.roll);
  }
}

export class Gait {
  constructor(root,hips,upper,lower,boots) {
    this.root=root;
    this.hips=hips;
    this.legs=upper.map((joint,i)=>new Leg(joint,lower[i],boots[i]));
  }

  pose(phase,speed=0,kneel=0,world) {
    const {root,hips,body,shadow}=this;
    const floor=body?.onGround && body.groundCol;
    let offset=0, dx=0, dz=0;
    if(floor?.kind===1) {
      const span=floor.axis===0 ? floor.maxX-floor.minX : floor.maxZ-floor.minZ;
      const gradient=floor.dir*(floor.yHigh-floor.yLow)/span;
      if(floor.axis===0) dx=gradient; else dz=gradient;
      // Collision uses the uphill edge of the body. Pose relative to the
      // centre of the same supporting ramp, never a separate floor above it.
      const at=floor.axis===0 ? body.pos.x-floor.minX : body.pos.z-floor.minZ;
      offset=((gradient>0 ? floor.yLow : floor.yHigh)+gradient*clamp(at,0,span)-body.pos.y)/root.scale.y;
      dx*=root.scale.x/root.scale.y;
      dz*=root.scale.z/root.scale.y;
    }
    const yaw=root.rotation.y+hips.rotation.y, sn=Math.sin(yaw), cs=Math.cos(yaw);
    const grade=-dx*sn-dz*cs,across=dx*cs-dz*sn;
    // Keep the rear shin off the uphill side of a ramp. Beside cover
    // bring both feet under the hips so one heel cannot leave the room.
    const slope=Math.hypot(dx,dz);
    let tuck=0;
    if(kneel>.001 && world && !this.lowStance) {
      const p=body.pos;
      if(!world.bodyFree(p.x,p.y+.18,p.z,.65,.52)) tuck=1;
    }
    const hip=Math.min(.92-(this.lowStance ? .62 : .36-.18*slope)*kneel,
      this.legs[0].place(phase,speed,kneel,true,grade,across,this.lowStance,tuck),
      this.legs[1].place(phase,speed,kneel,false,grade,across,this.lowStance,tuck));
    hips.position.y=hip+offset;
    this.legs[0].solve(hip);
    this.legs[1].solve(hip);
    if(shadow) {
      shadow.visible=!!body.onGround;
      shadow.scale.setScalar(1);
      shadow.position.set(0,offset+.017,0);
      normal.set(-dx,1,-dz);
      if(dx || dz) normal.normalize().applyAxisAngle(T.Object3D.DEFAULT_UP,-root.rotation.y);
      shadow.quaternion.setFromUnitVectors(face,normal);
    }
  }
}
