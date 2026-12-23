import * as T from 'three';

// The Blender rest pose has hips at .92, knees at .48, ankles at .15 m.
const thigh=.44, shin=.33, ankle=.15, reach=thigh+shin;
const {clamp,smoothstep}=T.MathUtils;
const normal=new T.Vector3(), face=new T.Vector3(0,0,1);

export const stepLength = speed => .7+.174*clamp(speed-1.4,0,6.5);

// Blend the two limits from below. A straight supporting knee sits at
// the singularity of the two-bone solve and can pop when support switches.
function blendLimit(a,b,width) {
  const gap=Math.max(0,width-Math.abs(a-b));
  return Math.min(a,b)-gap*gap/(4*width);
}

class Leg {
  constructor(upper,lower,boot) {
    this.upper=upper;
    this.lower=lower;
    this.boot=boot;
  }

  // A stance foot moves back by the distance travelled by the hips. Once its
  // heel rises the toe lifts and the foot swings through to the next step.
  place(phase,speed,kneel,left,grade,across,low,tuck,room,flight) {
    const pace=Math.min(1,speed/1.3)*(.1+.9*room);
    const run=smoothstep(speed,2.6,6.1);
    const travel=stepLength(speed);
    const span=(.35+.055*run)*(1-.42*Math.min(.6,Math.abs(grade)))*(.27+.73*room);
    const stance=Math.min(1.06,2*span/travel);
    const u=((phase/Math.PI+(left?0:1))%2+2)%2;
    this.stance=stance;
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
    const fold=flight.fold*(1-kneel);
    if(fold>0) {
      const lead=left===flight.lead, run=flight.running;
      const angle=lead ? -.14 : -.35-.16*run;
      const extension=(lead ? .12+.105*run : -.14-.15*run)*(.28+.72*room);
      const ankleY=ankle*Math.cos(angle)-.18*Math.sin(angle);
      this.forward=T.MathUtils.lerp(this.forward,extension,fold);
      this.pitch=T.MathUtils.lerp(this.pitch,angle,fold);
      // A high knee leads the boot, so shortening only its forward
      // travel can still put the shin through a wall.
      const lift=(lead ? .135+.11*run : .066+.04*run)*(.46+.54*room);
      this.y=T.MathUtils.lerp(this.y,ankleY+lift,fold);
    }
    return this.y+Math.sqrt(Math.max(0,reach*reach-this.forward*this.forward));
  }

  // Minimum rearward pelvic shift for the front of the knee pad to
  // clear the incline. Hold the boot fixed and solve where a thigh of
  // fixed length meets the limiting shin angle along the ramp.
  setback(hip,grade,across,slope) {
    const span=Math.sqrt(1+grade*grade);
    const rise=this.y-grade*this.forward-across*this.upper.position.x;
    const pad=.134*Math.sqrt(1+slope*slope);
    const beta=Math.atan(grade)-Math.acos(clamp((pad-rise)/(.30*span),-1,1));
    const x=this.forward-shin*Math.sin(beta),y=this.y+shin*Math.cos(beta)-hip;
    const room=thigh*thigh-x*x-y*y;
    if(room<=0) return 0;
    const dot=x+grade*y;
    return (Math.sqrt(dot*dot+span*span*room)-dot)/(span*span);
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
    this.reset();
  }

  reset() {
    this.airTime=this.fold=this.compress=this.impact=0;
    this.sink=0;
    this.recovery=1;
    this.takeoff=0;
    for(const leg of this.legs) leg.forward=0;
  }

  // Advance once per movement step. Ray tests, weapon poses and the
  // recorder can all read the same joints again without advancing time.
  advance(dt,speed,phase) {
    const b=this.body;
    if(!(dt>0) || !b) return;
    if(!b.onGround) {
      if(!this.airTime) {
        this.lead=this.legs[0].forward===this.legs[1].forward ?
          Math.cos(phase)>=0 : this.legs[0].forward>this.legs[1].forward;
        this.launchPhase=phase;
        this.running=smoothstep(Math.hypot(b.vel.x,b.vel.z),1,6.2);
      }
      this.airTime+=dt;
      const rise=smoothstep(this.airTime,0,.16);
      const down=Math.max(0,-b.vel.y);
      const gap=b.clearance??Infinity;
      // Extend the feet as the ground approaches, including on a short
      // drop. A long fall relaxes the tuck even with plenty of clearance.
      const approach=down>0 ? smoothstep(gap,.008,.12+.16*down) : 1;
      const curl=b.vel.y>0 ? 1-.38*smoothstep(b.vel.y,0,8.4) : 1-.59*smoothstep(down,0,11);
      this.fold=rise*approach*curl;
      this.travel=T.MathUtils.lerp(this.takeoff,Math.hypot(b.vel.x,b.vel.z),rise);
      this.impact=0;
      // Start flexing just before contact. Matching the first landing
      // pose avoids snapping from a locked knee at high frame rates.
      this.compress=.28*.145*smoothstep(down,2.5,11.5)*(1-approach)*rise;
      return;
    }
    this.airTime=this.fold=0;
    this.takeoff=speed;
    if(b.landed>2.5) {
      this.impact=.145*smoothstep(b.landed,2.5,11.5);
      this.recovery=0;
    } else if(this.recovery<.32) this.recovery+=dt;
    else return;
    const t=this.recovery;
    this.compress=this.impact*(.28+.72*smoothstep(t,0,.065))*(1-smoothstep(t,.065,.32));
  }

  get lean() { return .065*this.fold+.58*this.compress; }

  pose(phase,speed=0,kneel=0,cover,dip=0) {
    const {root,hips,body,shadow}=this;
    if(this.airTime) { phase=this.launchPhase; speed=this.travel; }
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
    const tuck=cover?.tuck??0,room=cover?.step??1;
    // Bend the knees under a hit without moving the feet or adding a
    // second full compression on top of a hard landing.
    const relax=(.04*this.fold+Math.min(.15,this.compress+(floor?dip:0)))*(1-kneel);
    const left=this.legs[0].place(phase,speed,kneel,true,grade,across,this.lowStance,tuck,room,this);
    const right=this.legs[1].place(phase,speed,kneel,false,grade,across,this.lowStance,tuck,room,this);
    const standing=.92-(this.lowStance ? .62 : .36-.18*slope)*kneel;
    const moving=Math.min(1,speed/1.3)*(1-kneel)*(.25+.75*room)*(1-this.fold);
    const hip=(moving>0 ? blendLimit(standing-.027*moving,
      blendLimit(left,right,.1*moving)-.008*moving,.1*moving) : Math.min(standing,left,right))-relax;
    // Cover and crouching shift the pelvis in root space. On a ramp the
    // ground underneath that offset can be several centimetres higher.
    hips.position.x=cover?.shiftX??0;
    hips.position.z=Math.max(.115*(cover?.back??0)*kneel,cover?.shiftZ??0)+(this.lowStance ? .115*kneel : 0);
    if(this.lowStance && floor && kneel>0) {
      const slide=Math.max(this.legs[0].setback(hip,grade,across,slope),
        this.legs[1].setback(hip,grade,across,slope));
      if(slide) {
        hips.position.x+=Math.sin(hips.rotation.y)*slide;
        hips.position.z+=Math.cos(hips.rotation.y)*slide;
        for(const leg of this.legs) {
          leg.forward+=slide;
          leg.y+=grade*slide;
        }
      }
    }
    let correction=0;
    if(dx || dz) {
      const s=Math.sin(root.rotation.y),c=Math.cos(root.rotation.y);
      correction=(dx*c-dz*s)*hips.position.x+(dx*s+dz*c)*hips.position.z;
    }
    hips.position.y=hip+offset+correction;
    this.sink=standing-hips.position.y;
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
