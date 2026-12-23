import * as T from 'three';

const {clamp,lerp,smoothstep}=T.MathUtils;
const shoulder=new T.Vector3(), tip=new T.Vector3();
const face=new T.Vector3(), down=new T.Vector3(), corner=new T.Vector3();
const xAxis=new T.Vector3(1,0,0);

// A deck level with the high end of the ramp is a continuation of
// the walkable surface. It must not trigger a wall tuck before arrival.
function continuesRamp(ramp,c,p) {
  if(ramp?.kind!==1 || Math.abs((c.kind===1?c.yLow:c.maxY)-ramp.yHigh)>.01) return false;
  const x=ramp.axis===0,side=x?p.z:p.x;
  if(side<(x?c.minZ:c.minX) || side>(x?c.maxZ:c.maxX)) return false;
  const end=ramp.dir>0 ? (x?ramp.maxX:ramp.maxZ) : (x?ramp.minX:ramp.minZ);
  return end>=(x?c.minX:c.minZ)-.11 && end<=(x?c.maxX:c.maxZ)+.11;
}

function extension(axis,min,max,grip) {
  corner.set(axis.x<0?min.x:max.x,axis.y<0?min.y:max.y,axis.z<0?min.z:max.z);
  return Math.max(corner.dot(axis)+.012,grip.dot(axis)+.103);
}

// A raised rifle can reach a beam before the player ducks under it.
// Project the full barrel sweep on the horizontal plane, including the
// offset from the shoulder. Allow the sights to rise past the beam's end.
function beamHeight(box,length,sx,cz,offset) {
  const x=shoulder.x+cz*offset,z=shoulder.z-sx*offset;
  const endX=x-sx*length,endZ=z-cz*length;
  const span=.5*(Math.abs(cz)*(box.maxX-box.minX)+Math.abs(sx)*(box.maxZ-box.minZ));
  const across=((box.minX+box.maxX)*.5-x)*cz-((box.minZ+box.maxZ)*.5-z)*sx;
  const gap=Math.max(box.minX-Math.max(x,endX),Math.min(x,endX)-box.maxX,
    box.minZ-Math.max(z,endZ),Math.min(z,endZ)-box.maxZ,Math.abs(across)-span);
  return box.minY+length*smoothstep(gap,.13,.32);
}

// Lowest shoulder angle that clears the surface supporting the feet.
// On a ledge the lip can limit the barrel before the muzzle does.
function floorPitch(floor,length,sx,cz,offset) {
  const x=shoulder.x+cz*offset, z=shoulder.z-sx*offset;
  let height=floor.maxY, slope=0;
  if(floor.kind===1) {
    const along=floor.axis===0;
    const low=along?floor.minX:floor.minZ, high=along?floor.maxX:floor.maxZ;
    const grade=floor.dir*(floor.yHigh-floor.yLow)/(high-low);
    height=(floor.dir>0?floor.yLow:floor.yHigh)+grade*((along?x:z)-low);
    slope=-grade*(along?sx:cz);
  }
  const room=shoulder.y-height-.055;
  const radius=length*Math.hypot(1,slope);
  if(room>=radius) return -Infinity;
  const edge=Math.min(
    ((sx>0 ? x-floor.minX : floor.maxX-x)+.04)/Math.max(1e-8,Math.abs(sx)),
    ((cz>0 ? z-floor.minZ : floor.maxZ-z)+.04)/Math.max(1e-8,Math.abs(cz)),
  );
  if(edge<=0) return -Infinity;
  const muzzle=Math.atan(slope)-Math.asin(clamp(room/radius,-1,1));
  // A folded bipod sits lower than the tip when straddling a lip.
  const lip=Math.atan2(edge*slope-room+.09,edge);
  return Math.min(muzzle,lip);
}

// Shoulder roll turns some of a pitch change into lateral movement.
// After the wall hold has turned the arms, solve the remaining angle
// about their actual hinge using the projected arc of the muzzle.
const hinge=new T.Vector3(),lever=new T.Vector3(),slopeNormal=new T.Vector3();
function liftBarrel(floor,gun,arms,spine,end) {
  gun.localToWorld(tip.set(0,0,end));
  const over=Math.max(floor.minX-tip.x,tip.x-floor.maxX,floor.minZ-tip.z,tip.z-floor.maxZ);
  if(over>=.05) return;
  const along=floor.axis===0;
  const low=along?floor.minX:floor.minZ, high=along?floor.maxX:floor.maxZ;
  const grade=floor.dir*(floor.yHigh-floor.yLow)/(high-low);
  const y=(floor.dir>0?floor.yLow:floor.yHigh)+grade*((along?tip.x:tip.z)-low);
  const needed=y+.034-tip.y;
  if(needed<=0) return;
  slopeNormal.set(along?-grade:0,1,along?0:-grade);
  lever.subVectors(tip,shoulder);
  hinge.copy(xAxis).applyAxisAngle(T.Object3D.DEFAULT_UP,arms.rotation.y).transformDirection(spine.matrixWorld);
  const a=lever.dot(slopeNormal)-hinge.dot(lever)*hinge.dot(slopeNormal);
  const b=corner.crossVectors(hinge,lever).dot(slopeNormal);
  if(b<=0) return;
  const angle=Math.asin(clamp((a+needed)/Math.hypot(a,b),-1,1))-Math.atan2(a,b);
  arms.rotation.x+=angle*(1-smoothstep(over,.033,.05));
}

// Measure nearby faces once per pose. Read from the same spatial grid as
// movement, without disturbing the last shot's hit or the supporting floor.
export class CoverPose {
  constructor() {
    this.faces=[];
    this.beams=[];
  }

  measure(world,rig,yaw) {
    this.measureAt(world,rig.root,rig.gait.body,yaw,rig.held==='knife',rig.gait.lowStance);
  }

  measureAt(world,root,b,yaw,blade=false,player=false) {
    this.count=0;
    this.beams.length=0;
    this.step=1;
    this.tuck=0;
    this.back=0;
    this.shiftX=this.shiftZ=0;
    this.lean=1;
    this.ceiling=Infinity;
    this.floor=null;
    this.ramp=this.link=null;
    if(!world) return;
    const p=b.pos, size=root.scale.x;
    this.origin=root.position;
    // A knife stroke can outlast a stance change. Keep nearby rails
    // available to the wrist until the visible shoulders have settled.
    const reach=blade ? 1.9 : b.height+.1;
    const overhead=blade ? b.radius : .45;
    const duck=player && !blade && b.height<1.25;
    if(b.onGround) this.floor=b.groundCol;
    const radius=1.65;
    const cols=world._query(p.x-radius,p.z-radius,p.x+radius,p.z+radius);
    for(const c of cols) {
      // The physical cylinder can report the deck while the trailing
      // boot is still on the incline. Only collect nearby, level joins,
      // using the same broad phase as the pose's cover probes.
      if(c.kind===1 && b.onGround) {
        const along=c.axis===0?p.x:p.z, side=c.axis===0?p.z:p.x;
        const first=c.axis===0?c.minX:c.minZ, last=c.axis===0?c.maxX:c.maxZ;
        const lo=c.axis===0?c.minZ:c.minX, hi=c.axis===0?c.maxZ:c.maxX;
        const sameLevel=b.groundCol?.kind===1 || Math.min(Math.abs(c.yLow-p.y),Math.abs(c.yHigh-p.y))<.01;
        if(sameLevel && side>=lo && side<=hi && Math.min(Math.abs(along-first),Math.abs(along-last))<.9 &&
            Math.abs(world.hAt(c,p.x,p.z)-p.y)<.42) {
          if(!this.ramp) this.ramp=c;
          else if(this.ramp.axis===c.axis && this.ramp.dir===c.dir &&
                  Math.min(Math.abs(this.ramp.yHigh-c.yLow),Math.abs(this.ramp.yLow-c.yHigh))<.01) this.link=c;
        }
      }
      if(!this.floor && b.onGround && c.ground && Math.abs(c.maxY-p.y)<.01 &&
          p.x>=c.minX && p.x<=c.maxX && p.z>=c.minZ && p.z<=c.maxZ) this.floor=c;
      if(c.ground || c===b.groundCol || c.maxY<p.y+.08 || c.minY>p.y+2.7) continue;
      if(continuesRamp(this.floor,c,p)) continue;
      const x=clamp(p.x,c.minX,c.maxX)-p.x, z=clamp(p.z,c.minZ,c.maxZ)-p.z;
      const distance=Math.hypot(x,z);
      if(c.minY>=p.y+b.height-.01) {
        if(duck) {
          // At a wall the muzzle can swivel to either shoulder. Clear
          // the space around the elbows as well as the forward sweep.
          if(distance<.66) this.ceiling=Math.min(this.ceiling,c.minY+1.35*smoothstep(distance,.44,.66));
          if(distance>.44 && distance<radius) this.beams.push(c);
          continue;
        }
        if(distance<overhead) this.ceiling=Math.min(this.ceiling,c.minY);
      }
      if(distance>radius || distance<.001) continue;
      const min=c.minY-p.y, max=world.hAt(c,p.x+x,p.z+z)-p.y;
      if(max<.08) continue;
      const nx=x/distance,nz=z/distance;
      if(min<.8 && distance<.72) {
        const ahead=-nx*Math.sin(yaw)-nz*Math.cos(yaw), facing=Math.abs(ahead);
        const free=smoothstep(distance/size,.31,.65);
        this.step=Math.min(this.step,lerp(1,free,smoothstep(facing,.05,.62)));
        this.back=Math.max(this.back,(1-smoothstep(distance/size,.39,.58))*smoothstep(ahead,.03,.63));
        this.tuck=Math.max(this.tuck,1-smoothstep(distance/size,.58,.67));
      }
      if(max<.45 || min>reach) continue;
      if(distance<.65) {
        const sy=Math.sin(root.rotation.y), cy=Math.cos(root.rotation.y);
        const ahead=-nx*sy-nz*cy;
        const pressure=(1-smoothstep(distance/size,.35,.65))*smoothstep(ahead,-.01,.56);
        const sideways=nx*cy-nz*sy;
        const elbow=(1-smoothstep(distance/size,.34,.48))*smoothstep(Math.abs(sideways),.66,.85);
        this.shiftX-=Math.max(.108*pressure,.07*elbow)*sideways;
        this.shiftZ+=.108*pressure*ahead;
      }
      this.lean=Math.min(this.lean,smoothstep(distance/size,.35,.65));
      const f=this.faces[this.count++]??={};
      f.x=nx; f.z=nz; f.d=distance;
      f.box=c;
    }
    this.shiftX=clamp(this.shiftX,-.11,.11);
    this.shiftZ=clamp(this.shiftZ,0,.11);
  }

  // Raising the muzzle against a wall points the magazine at the wall.
  // Slide the exchange along that face towards the stock. Do this before
  // solving the arm so the wrist and the magazine never separate.
  fitMagazine(gun,magazine,grip) {
    if(!this.count) return;
    gun.updateWorldMatrix(true,false);
    const m=gun.matrixWorld.elements, p=magazine.position;
    if(!magazine.geometry.boundingBox) magazine.geometry.computeBoundingBox();
    const {min,max}=magazine.geometry.boundingBox;
    down.set(-m[1],-m[5],-m[9]);
    const base=m[13]-extension(down,min,max,grip);
    for(let i=0;i<this.count;i++) {
      const f=this.faces[i];
      if(base>f.box.maxY+.4 || m[13]<f.box.minY-.62) continue;
      face.set(m[0]*f.x+m[2]*f.z,m[4]*f.x+m[6]*f.z,m[8]*f.x+m[10]*f.z);
      const gap=f.d-(m[12]-this.origin.x)*f.x-(m[14]-this.origin.z)*f.z-extension(face,min,max,grip);
      // Above low cover, the seated magazine can already be beyond
      // the edge. Blend the face normal into the top at the corner.
      const height=base-f.box.maxY;
      const over=height>0 ? height/(height+Math.max(0,gap)) : 0;
      face.lerp(down,over);
      const blocked=p.dot(face)-Math.max(0,lerp(gap,height,over));
      if(blocked<=0) continue;
      const slide=.72*blocked;
      p.z+=slide;
      p.addScaledVector(face,-(blocked+slide*face.z)/face.lengthSq());
    }
  }

  // Keep the sight line over low cover where possible. For full-height
  // walls shorten the horizontal reach of the actual barrel by pivoting
  // about the shoulders. Short guns don't need to turn as early.
  hold(rig) {
    const {arms,spine,support,root}=rig, gun=support.gun;
    const pitch=arms.rotation.x+spine.rotation.x;
    const low=this.floor && support.magazine && pitch<-.1;
    if(!gun.visible || (!this.count && !low && !this.beams.length && !Number.isFinite(this.ceiling))) {
      this.carry=0;
      return;
    }
    if(!gun.geometry.boundingBox) gun.geometry.computeBoundingBox();
    const end=gun.geometry.boundingBox.min.z;
    const length=(Math.abs(end*gun.scale.z)+Math.abs(gun.position.z))*root.scale.z;
    gun.localToWorld(tip.set(0,0,end));
    shoulder.setFromMatrixPosition(arms.matrixWorld);
    const e=spine.matrixWorld.elements;
    const yaw=Math.atan2(e[8],e[10]), sx=Math.sin(yaw), cz=Math.cos(yaw);
    if(this.beams.length) {
      const angle=yaw+arms.rotation.y;
      const dx=Math.sin(angle),dz=Math.cos(angle);
      for(const c of this.beams)
        this.ceiling=Math.min(this.ceiling,beamHeight(c,length,dx,dz,gun.position.x*root.scale.x));
    }
    let required=low ? floorPitch(this.floor,length,sx,cz,gun.position.x*root.scale.x) : -Infinity;
    let side=0;
    for(let i=0;i<this.count;i++) {
      const f=this.faces[i], facing=-sx*f.x-cz*f.z;
      if(facing<.04) continue;
      const gap=f.d-(shoulder.x-root.position.x)*f.x-(shoulder.z-root.position.z)*f.z;
      const offset=cz*f.x-sx*f.z;
      // A barrel rising from low ready will sweep farther forward than
      // either endpoint. Account for that arc before interpolating.
      const reach=Math.max((tip.x-shoulder.x)*f.x+(tip.z-shoulder.z)*f.z,
        length*facing+gun.position.x*offset);
      // A wall ends at its corner. Project its full width onto the
      // weapon's right axis, and relax the hold as the barrel clears it.
      const c=f.box, span=.5*(Math.abs(cz)*(c.maxX-c.minX)+Math.abs(sx)*(c.maxZ-c.minZ));
      const lateral=((c.minX+c.maxX)*.5-shoulder.x)*cz-((c.minZ+c.maxZ)*.5-shoulder.z)*sx;
      const edge=Math.abs(lateral-gun.position.x*root.scale.x)-span;
      const approach=smoothstep(reach-gap,-.24,-.06)*(1-smoothstep(edge,.055,.15));
      if(!approach) continue;
      const room=(gap-.07-gun.position.x*offset)/facing;
      const turn=Math.acos(clamp((room-.025)/(length+.055),0,1));
      const rise=c.maxY+.285-shoulder.y;
      const over=Math.atan2(rise,rise<0?length:Math.max(.02,room-.09));
      // Use one continuous upper arc. Switching to a low hold when
      // standing up can sweep the barrel through the wall in one frame.
      const angle=lerp(pitch,Math.min(turn,over),approach);
      if(angle>required) {
        required=angle;
        side=-Math.atan2(offset,facing);
      }
    }
    const target=Math.max(pitch,required), overhead=this.ceiling-shoulder.y;
    const port=smoothstep(target,1.23,1.56)*smoothstep(target-pitch,0,.45);
    arms.rotation.y=lerp(arms.rotation.y,clamp(side,-.9,.9)*port,smoothstep(target-pitch,0,.5));
    // In a low passage, sweep the raised muzzle along the wall instead.
    const limit=Math.asin(clamp((overhead-.12)/length,.01,1));
    if(required>limit) {
      const turn=Math.acos(clamp(Math.cos(required)*Math.cos(side)/Math.cos(limit),0,1));
      // Stay on the selected shoulder while turning through a wall's
      // normal. A fresh approach can start from either side.
      if(!this.carry || Math.abs(side-this.lastSide)>.25) this.carry=side>0?-1:1;
      const carry=side+this.carry*turn;
      this.lastSide=side;
      const blend=.11+.58*smoothstep(side*this.carry,-.1,.44);
      const swivel=lerp(arms.rotation.y,carry,smoothstep(required-limit,0,blend));
      // Cancel the trunk pitch before yawing a long weapon. Otherwise
      // a leaning runner would push the muzzle back through the corner.
      arms.rotation.set(limit,swivel,arms.rotation.z);
      arms.rotateOnWorldAxis(xAxis,-spine.rotation.x);
      return;
    }
    this.carry=0;
    arms.rotation.x+=Math.min(limit,target)-pitch;
    if(low && this.floor.kind===1) liftBarrel(this.floor,gun,arms,spine,end);
  }
}
