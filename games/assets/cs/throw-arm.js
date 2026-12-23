import * as T from 'three';
import { THROW } from './throw-pose.js';

const {smoothstep,clamp}=T.MathUtils;
const direction=new T.Vector3(),pole=new T.Vector3(),goal=new T.Vector3(),axis=new T.Vector3();
const inverse=new T.Matrix4(),normal=new T.Vector3(),contact={};
const wrist=new T.Vector3(),upright=new T.Quaternion(),identity=new T.Quaternion();
const bend=new T.Vector3(),test=new T.Vector3(),joint=new T.Vector3();
const spin=new T.Quaternion();
const rotation=new T.Matrix4();

// Follow the actual sleeve down to the cuff. Its centreline ends at the
// wrist, a little to the outside of the canister on the palm.
function blocked(world,matrix,elbow,turn) {
  normal.set(.031,-.239,-.113).applyQuaternion(turn);
  for(let i=0;i<=4;i++) {
    const p=test.copy(elbow).addScaledVector(normal,i*.25).applyMatrix4(matrix);
    if(world.sphereContact(p.x,p.y,p.z,i<=2 ? .078 : .069,contact)) return true;
  }
  const p=test.set(.031,-.286,-.137).applyQuaternion(turn).add(elbow).applyMatrix4(matrix);
  return world.sphereContact(p.x,p.y,p.z,.07,contact);
}

// A swing or the chord between recorded grips can already be past
// the midpoint of a thin panel. Approach it from the actor's side.
export function clearGrip(world,foot,point,checkSide=true) {
  if(checkSide) {
    const dx=point.x-foot.x, dz=point.z-foot.z;
    const d=Math.hypot(dx,dz);
    if(d>.001) {
      const stop=world.raycast(foot.x,point.y,foot.z,dx/d,0,dz/d,d,null,contact);
      if(stop>=0) {
        const k=Math.max(0,stop-.001)/d;
        point.x=foot.x+dx*k;point.z=foot.z+dz*k;
      }
    }
  }
  for(let j=0;j<3 && world.sphereContact(point.x,point.y,point.z,THROW.clearance,contact);j++) {
    normal.set(contact.nx,contact.ny,contact.nz);
    point.addScaledVector(normal,contact.depth+.001);
  }
}

const line=new T.Vector3(),side=new T.Vector3(),span=new T.Vector3(),old=new T.Vector3();

// Check the entire cuff, even when the elbow itself is clear. Swivel
// around the shoulder-to-hand line, keeping the current wrist roll.
export function clearSleeve(world,root,forearm,target) {
  const matrix=forearm.parent.matrixWorld,elbow=forearm.position;
  if(!blocked(world,matrix,elbow,forearm.quaternion)) return;
  line.subVectors(target,root).normalize();
  side.subVectors(elbow,root);
  const along=side.dot(line);
  side.addScaledVector(line,-along);
  old.subVectors(target,elbow).normalize();
  for(let i=1;i<=23;i++) {
    const turn=(i%2 ? 1 : -1)*Math.ceil(i*.5)*Math.PI/12;
    bend.copy(side).applyAxisAngle(line,turn);
    joint.copy(root).addScaledVector(line,along).add(bend);
    spin.setFromUnitVectors(old,span.subVectors(target,joint).normalize()).multiply(forearm.quaternion);
    if(blocked(world,matrix,joint,spin)) continue;
    elbow.copy(joint);
    forearm.quaternion.copy(spin);
    break;
  }
}

// The world rig normally carries its right sleeve and grip as one mesh.
// The same outfit also includes separate upper arm and forearm meshes
// for the lobby. Keep both poses mounted for the lifetime of a recording.
export class ThrowArm {
  constructor(rig,cast,name,items={frag:rig.gear.frag.gun,smoke:rig.gear.smoke.gun}) {
    const joint=part=>cast.getObjectByName(name+'_'+part);
    const sleeve=source=>{
      const mesh=new T.Mesh(source.geometry,source.material);
      mesh.name=source.name;
      mesh.userData.zone='body';
      mesh.visible=false;
      mesh.receiveShadow=true;
      rig.arms.add(mesh);
      return mesh;
    };
    const arm=joint('ArmR'),fore=joint('ForearmR');
    this.ready=rig.arms.getObjectByName(name+'_Ready');
    this.upper=sleeve(arm);
    this.forearm=sleeve(fore);
    this.rest=rig.damageParts;
    this.active=this.rest.filter(part=>part!==this.ready).concat(this.upper,this.forearm);
    this.shoulder=arm.position.clone().sub(joint('Ready').position);
    this.armAxis=fore.position.clone().sub(arm.position);
    this.a=this.armAxis.length();
    this.armAxis.normalize();
    // Centre of the canister on the thumb side of the sculpted palm.
    this.grip=new T.Vector3(-.018,-.317,-.161);
    this.b=this.grip.length();
    this.foreAxis=this.grip.clone().normalize();
    this.items=items;
    this.home=items.frag.position.clone();
    // Keep the item attached between recorded frames, even when a
    // release is the very next pose and the clone is about to hide it.
    for(const id of ['frag','smoke']) {
      const item=items[id];
      item.position.copy(this.grip);
      this.forearm.add(item);
    }
  }

  show(rig,on) {
    this.upper.visible=this.forearm.visible=on;
    this.ready.visible=!on;
    rig.damageParts=on ? this.active : this.rest;
  }

  frame(rig) {
    rig.arms.updateWorldMatrix(true,false);
    return inverse.copy(rig.arms.matrixWorld).invert();
  }

  pose(rig,g,launch) {
    const w=g.weapons;
    const held=g.player.alive && (rig.held==='frag' || rig.held==='smoke');
    this.show(rig,held);
    if(!held) return;
    const item=rig.gear[rig.held].gun;
    const time=w.showingThrow?w.throwT:0;
    const start=w.quickThrow?THROW.switchAt:0;
    const u=smoothstep(time,start+.012,THROW.release-.02);
    const reach=w.released ? 1 : u*(1-smoothstep(time,THROW.release+.025,THROW.returnAt));
    this.frame(rig);
    wrist.copy(this.home);
    if(reach>0) {
      const target=goal.copy(launch);
      target.applyMatrix4(inverse);
      const wind=g.reduceMotion.matches ? 0 : Math.sin(u*Math.PI)*launch.reach/THROW.reach;
      wrist.lerp(target,reach);
      wrist.x+=.06*wind;
      wrist.y+=(w.tossSoft?-.09:.125)*wind;
      wrist.z+=.06*wind;
    }
    this.place(rig,g.world,item,wrist,reach,w.showingThrow && w.tossSoft);
  }

  place(rig,world,item,grip,reach,soft=false) {
    const matrix=rig.arms.matrixWorld;
    // The dip before an underhand toss can cross a rail even if both
    // the ready grip and the final release point are unobstructed.
    const point=goal.copy(grip).applyMatrix4(matrix);
    clearGrip(world,rig.root.position,point,reach<1 && rig.cover.count);
    wrist.copy(point).applyMatrix4(inverse);
    this.solve(wrist,soft,rig,world);
    // Match the upright projectile at the start of its flight.
    item.quaternion.copy(this.forearm.quaternion).invert();
    if(reach>0) {
      upright.setFromRotationMatrix(rotation.extractRotation(inverse));
      item.quaternion.multiply(upright.slerp(identity,1-reach));
    }
  }

  bendArm(out,soft) {
    out.set(1,soft ? -1.15 : -.63,.16);
  }

  orientPalm(out,axis) {
    out.setFromUnitVectors(this.foreAxis,axis);
  }

  solve(target,soft,rig,world) {
    const {a,b,upper,forearm,shoulder}=this;
    const root=upper.position.copy(shoulder);
    const length=direction.subVectors(target,root).length();
    if(length<1e-6) direction.set(0,0,-1);
    else direction.divideScalar(length);
    // Lead an overhead release with the shoulder, then solve the elbow
    // at fixed bone lengths just inside full extension.
    const max=a+b-.002;
    const lead=clamp(length-max,0,.068);
    root.addScaledVector(direction,lead);
    const span=clamp(length-lead,Math.abs(a-b)+.005,max);
    target.copy(root).addScaledVector(direction,span);
    const along=(a*a-b*b+span*span)/(2*span);
    const away=Math.sqrt(Math.max(0,a*a-along*along));
    this.bendArm(pole,soft,rig,direction,inverse);
    pole.addScaledVector(direction,-pole.dot(direction));
    if(pole.lengthSq()<1e-6) pole.crossVectors(direction,axis.set(0,0,1));
    const elbow=forearm.position.copy(root).addScaledVector(direction,along).addScaledVector(pole.normalize(),away);
    // The elbow can swivel around the shoulder-to-hand line without
    // changing either bone length. Restrict that circle on the body side
    // of each nearby wall, including thin rails behind the elbow.
    const {cover,arms}=rig, foot=rig.root.position;
    for(let j=0;j<cover.count;j++) {
      const f=cover.faces[j],c=f.box;
      const tip=goal.copy(elbow).applyMatrix4(arms.matrixWorld);
      if(tip.y<c.minY-.08 || tip.y>c.maxY+.08) continue;
      const gap=f.d-(tip.x-foot.x)*f.x-(tip.z-foot.z)*f.z;
      if(gap>=.08) continue;
      normal.set(f.x,0,f.z).transformDirection(inverse);
      normal.addScaledVector(direction,-normal.dot(direction));
      const projection=normal.length();
      if(projection<1e-5) continue;
      normal.divideScalar(projection);
      const cosine=pole.dot(normal);
      const limit=clamp(cosine-(.08-gap)/(away*projection),-1,1);
      pole.addScaledVector(normal,-cosine);
      if(pole.lengthSq()<1e-8) pole.crossVectors(normal,direction);
      pole.setLength(Math.sqrt(1-limit*limit)).addScaledVector(normal,limit);
      elbow.copy(root).addScaledVector(direction,along).addScaledVector(pole,away);
    }
    this.orientPalm(forearm.quaternion,axis.subVectors(target,elbow).normalize());
    if(cover.count) clearSleeve(world,root,forearm,target);
    upper.quaternion.setFromUnitVectors(this.armAxis,axis.subVectors(elbow,root).normalize());
  }
}
