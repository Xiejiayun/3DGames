import * as T from 'three';

// The Blender rest pose has hips at .92, knees at .48, ankles at .15 m.
const thigh=.44, shin=.33, ankle=.15, reach=thigh+shin;
const {clamp,smoothstep}=T.MathUtils;
const normal=new T.Vector3(), face=new T.Vector3(0,0,1);

export const stepLength = speed => .7+.174*clamp(speed-1.4,0,6.5);

// Knees start bracing in the air. The eye begins its shorter dip on
// contact. Both reach maximum compression and recover at the same time.
const brace=.065, recover=.32;
export function landingCompression(age,start,peak) {
  if(age>=recover) return 0;
  return age<brace ? T.MathUtils.lerp(start,peak,smoothstep(age,0,brace))
    : peak*(1-smoothstep(age,brace,recover));
}

// One contact for sound, replay and outdoor tracks. Read the final pose
// once, after movement, so aiming or tracing the same joints cannot add steps.
export class FootContact {
  constructor() {
    this.point=new T.Vector3();
    this.reset();
  }

  reset(phase=0) {
    this.phase=phase/Math.PI;
    this.time=-Infinity;
    this.landing=false;
    this.plant=null;
    this.stance=null;
    this.surface=null;
    this.foot=null;
  }

  sample(time,gait,phase,world) {
    const b=gait.body, now=phase/Math.PI;
    // Walking backwards enters the stance at its other end. Track both
    // edges as it lengthens on deceleration, counting entries, never exits.
    const backward=now<this.phase, stance=gait.legs[0].stance;
    const step=Math.floor(now-(backward ? stance : 0));
    const prev=Math.floor(this.phase-(backward ? this.stance??stance : 0));
    const plant=backward ? prev : step;
    const landed=b.landed>3 && !this.landing;
    this.phase=now;
    this.stance=stance;
    this.landing=b.landed>3;
    if(!b.onGround) return null;
    // Changing speed can sweep a moving stance boundary over one boot
    // twice. A landing replaces the first stride, including both prints.
    if(!landed && (this.landing || step-prev!==(backward ? -1 : 1) || time-this.time<.12 ||
        (this.plant===plant && this.backward===backward))) return null;
    this.time=time;
    this.plant=plant;
    this.backward=backward;
    this.foot=landed ? null : plant&1;
    this.surface=b.groundCol;
    if(landed) this.point.copy(b.pos);
    else {
      const p=gait.legs[this.foot].boot.localToWorld(this.point.set(0,-.15,-.044));
      // The collider climbs on its uphill edge, often a full step before
      // the back foot. Accept only a surface touching this sole.
      if(world && Math.abs(world.groundAt(p.x,p.z,.003,p.y+.045)-p.y)<=.045)
        this.surface=world._gcol;
    }
    return this;
  }
}

// Blend the two limits from below. A straight supporting knee sits at
// the singularity of the two-bone solve and can pop when support switches.
function blendLimit(a,b,width) {
  const gap=Math.max(0,width-Math.abs(a-b));
  return Math.min(a,b)-gap*gap/(4*width);
}

// Coordinates along the uphill axis, in world metres, with zero beneath
// the moving body. A short flat landing can join two successive inclines.
function begin(c,origin) {
  const min=c.axis===0?c.minX:c.minZ, max=c.axis===0?c.maxX:c.maxZ;
  return ((c.dir>0?min:max)-origin)*c.dir;
}
const span=c=>c.axis===0?c.maxX-c.minX:c.maxZ-c.minZ;

// Keep segment lengths identical for live steps and replay corrections.
export function bendLeg(upper,lower,forward,down) {
  const distance=clamp(Math.hypot(forward,down),thigh-shin+.001,reach);
  const angle=Math.atan2(forward,down)+Math.acos(clamp(
    (thigh*thigh+distance*distance-shin*shin)/(2*thigh*distance),-1,1));
  const bend=-Math.acos(clamp((distance*distance-thigh*thigh-shin*shin)/(2*thigh*shin),-1,1));
  upper.rotation.set(angle,0,0);
  lower.rotation.set(bend,0,0);
  return angle+bend;
}

class RampJoin {
  read(a,b,root,body) {
    const origin=a.axis===0 ? body.pos.x : body.pos.z;
    this.start=begin(a,origin);
    this.length=span(a);
    this.base=a.yLow;
    this.grade=(a.yHigh-a.yLow)/this.length;
    this.link=!!b;
    if(this.link) {
      this.next=begin(b,origin);
      this.length2=span(b);
      this.grade2=(b.yHigh-b.yLow)/this.length2;
    }
    this.height=this.at(0);
    this.vertical=root.scale.y;
    this.scale=a.dir*(a.axis===0 ? root.scale.x : root.scale.z);
    this.slope=(this.at(.18)-this.at(-.18))/.36;
    // A kneeling patrol has one knee behind the pelvis. The heel can
    // already be on the rising surface while the hips are over the flat.
    this.rise=Math.max(this.at(.43)-this.height,this.height-this.at(-.43))/.43;
    return this.scale*this.slope/this.vertical;
  }

  at(u) {
    let h=this.base+this.grade*clamp(u-this.start,0,this.length);
    if(this.link) h+=this.grade2*clamp(u-this.next,0,this.length2);
    return h;
  }

  // Project the sole onto the ramp axis, including its lateral width.
  // At the base both ends bridge the bend. At a crest the middle of
  // the sole must also clear the break between the two planes.
  fit(leg,shift,side,ahead) {
    const u=shift+side*leg.upper.position.x+ahead*leg.forward;
    leg.foot=u;
    this.ahead=ahead;
    this.hipFloor=this.height+this.slope*shift;
    const toe=leg.toe;
    let pitch=leg.pitch,roll=leg.roll,level;
    for(let i=0;i<2;i++) {
      const sp=Math.sin(pitch),cp=Math.cos(pitch),sr=Math.sin(roll),cr=Math.cos(roll);
      const sole=u+ankle*(side*sr+ahead*cr*sp);
      const fore=ahead*cp,half=.078*Math.abs(side*cr-ahead*sr*sp);
      const lo=sole+Math.min(-.096*fore,.183*fore)-half;
      const hi=sole+Math.max(-.096*fore,.183*fore)+half;
      const floor=this.at(lo),grade=(this.at(hi)-floor)/Math.max(.0001,hi-lo);
      const tilt=Math.atan(grade*ahead/this.vertical);
      pitch=tilt+toe;
      roll=Math.atan(grade*side*Math.cos(tilt)/this.vertical);
      let h=floor+(u-lo)*grade;
      const crest=this.start+this.length;
      if(crest>lo && crest<hi) h=Math.max(h,this.at(crest)+(u-crest)*grade);
      const offset=(ankle*Math.cos(toe)-.18*Math.sin(toe))/Math.cos(tilt)/Math.cos(roll);
      level=(h-this.hipFloor)/this.vertical+offset+leg.lift;
    }
    leg.pitch=pitch;
    leg.roll=roll;
    leg.y=level;
    return level+Math.sqrt(Math.max(0,reach*reach-leg.forward*leg.forward));
  }

  // Near a bend the ankle and the kneepad may be on different planes.
  // Start at full forward reach and refine the shin's required elevation
  // as the knee moves back towards the ankle.
  knee(leg) {
    const radius=.134,half=radius*Math.abs(this.scale);
    let cosine=0;
    for(let i=0;i<4;i++) {
      const u=leg.foot+.30*this.ahead*Math.sqrt(1-cosine*cosine);
      const h=this.at(u);
      const rise=Math.max(this.at(u+half)-h,h-this.at(u-half))/this.vertical;
      const support=(h-this.hipFloor)/this.vertical+Math.hypot(radius,rise);
      cosine=clamp((support-leg.y)/.30,-1,1);
    }
    return -Math.acos(cosine);
  }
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
    const forward=this.forward=T.MathUtils.lerp(step*pace*flight.direction,folded,kneel);
    const rollOff=.5+(.5-progress)*flight.direction;
    const toe=T.MathUtils.lerp(-.5*arc*rollOff*pace,left || low ? 0 : -.78*(1-tuck),kneel);
    const lift=low && kneel ? .025*arc*pace : (.105+.145*run)*arc**1.55*pace*(1-kneel);
    this.toe=toe;
    this.lift=lift;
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
  setback(hip,grade,across,slope,join) {
    const span=Math.sqrt(1+grade*grade);
    const rise=this.y-grade*this.forward-across*this.upper.position.x;
    const pad=.134*Math.sqrt(1+slope*slope);
    const beta=join ? join.knee(this) : Math.atan(grade)-Math.acos(clamp((pad-rise)/(.30*span),-1,1));
    const x=this.forward-shin*Math.sin(beta),y=this.y+shin*Math.cos(beta)-hip;
    const room=thigh*thigh-x*x-y*y;
    if(room<=0) return 0;
    const dot=x+grade*y;
    return (Math.sqrt(dot*dot+span*span*room)-dot)/(span*span);
  }

  solve(hip) {
    const angle=bendLeg(this.upper,this.lower,this.forward,hip-this.y);
    this.boot.rotation.set(this.pitch-angle,0,this.roll);
  }
}

export class Gait {
  constructor(root,hips,upper,lower,boots) {
    this.root=root;
    this.hips=hips;
    this.legs=upper.map((joint,i)=>new Leg(joint,lower[i],boots[i]));
    this.join=new RampJoin();
    this.contact=new FootContact();
    this.reset();
  }

  reset(phase=0) {
    this.contact.reset(phase);
    this.airTime=this.fold=this.compress=this.impact=0;
    this.surface=this.nextRamp=null;
    this.sink=0;
    this.recovery=1;
    this.takeoff=0;
    this.direction=1;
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
    } else if(this.recovery<recover) this.recovery+=dt;
    else return;
    this.compress=landingCompression(this.recovery,.28*this.impact,this.impact);
  }

  get lean() { return .065*this.fold+.58*this.compress; }

  pose(phase,speed=0,kneel=0,cover,dip=0) {
    const {root,hips,body,shadow}=this;
    if(this.airTime) { phase=this.launchPhase; speed=this.travel; }
    const floor=body?.onGround && body.groundCol;
    this.surface=floor ? cover?.ramp || (floor.kind===1 ? floor : floor.maxY) : null;
    this.nextRamp=cover?.link || null;
    if(this.nextRamp && this.nextRamp.yLow<this.surface?.yLow)
      [this.surface,this.nextRamp]=[this.nextRamp,this.surface];
    let offset=0, dx=0, dz=0;
    const join=floor && cover?.ramp && this.join;
    if(join) {
      const slope=join.read(this.surface,this.nextRamp,root,body);
      if(cover.ramp.axis===0) dx=slope; else dz=slope;
      offset=(join.height-body.pos.y)/root.scale.y;
    } else if(floor?.kind===1) {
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
    let left=this.legs[0].place(phase,speed,kneel,true,grade,across,this.lowStance,tuck,room,this);
    let right=this.legs[1].place(phase,speed,kneel,false,grade,across,this.lowStance,tuck,room,this);
    hips.position.x=cover?.shiftX??0;
    hips.position.z=Math.max(.115*(cover?.back??0)*kneel,cover?.shiftZ??0)+(this.lowStance ? .115*kneel : 0);
    if(join) {
      const x=cover.ramp.axis===0, s=Math.sin(root.rotation.y),c=Math.cos(root.rotation.y);
      const shift=join.scale*((x?c:-s)*hips.position.x+(x?s:c)*hips.position.z);
      const side=join.scale*(x?cs:-sn),ahead=-join.scale*(x?sn:cs);
      left=join.fit(this.legs[0],shift,side,ahead);
      right=join.fit(this.legs[1],shift,side,ahead);
    }
    const incline=join ? Math.max(slope,join.rise*Math.abs(join.scale)/join.vertical) : slope;
    const standing=.92-(this.lowStance ? .62 : .36-.18*incline)*kneel;
    const moving=Math.min(1,speed/1.3)*(1-kneel)*(.25+.75*room)*(1-this.fold);
    const hip=(moving>0 ? blendLimit(standing-.027*moving,
      blendLimit(left,right,.1*moving)-.008*moving,.1*moving) : Math.min(standing,left,right))-relax;
    // Cover and crouching shift the pelvis in root space. On a ramp the
    // ground underneath that offset can be several centimetres higher.
    if((this.lowStance || join) && floor && kneel>0) {
      const slide=Math.max(this.legs[0].setback(hip,grade,across,slope,join),
        this.legs[1].setback(hip,grade,across,slope,join));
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
