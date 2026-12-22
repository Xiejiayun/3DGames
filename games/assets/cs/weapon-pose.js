import * as T from 'three';

const fade=(x,a,b)=>T.MathUtils.smoothstep(x,a,b);

// Keep the first-person light on the barrel's projection ray, and the
// third-person light on the shooter's side of a nearby wall.
export function clipMuzzle(world,x,y,z,point) {
  const dx=point.x-x, dy=point.y-y, dz=point.z-z, length=Math.hypot(dx,dy,dz);
  if(length>.01) {
    const hit=world.raycast(x,y,z,dx/length,dy/length,dz/length,length+.04);
    if(hit>=0) {
      const k=Math.max(0,hit-.075)/length;
      point.set(x+dx*k,y+dy*k,z+dz*k);
    }
  }
  return point;
}

// The two sleeve meshes are siblings in the weapon frame. Use the exported
// shoulder and elbow pivots as the rest pose. Solve the elbow on the same
// side of the shoulder-wrist axis through pickup, release and insertion.
export class SupportArm {
  constructor(upper,forearm,gun,magazine,parts) {
    this.upper=upper;
    this.forearm=forearm;
    this.hand=new T.Vector3(.068,-.069,-.516);
    this.elbow=forearm.position.clone();
    this.armAxis=this.elbow.clone().sub(upper.position);
    this.foreAxis=this.hand.clone().sub(this.elbow);
    this.a=this.armAxis.length();
    this.b=this.foreAxis.length();
    this.armAxis.normalize();
    this.foreAxis.normalize();
    const line=this.hand.clone().sub(upper.position).normalize();
    this.pole=this.armAxis.clone().addScaledVector(line,-line.dot(this.armAxis)).normalize();
    this.grip=new T.Vector3();
    this.travel=new T.Vector3();
    this.axis=new T.Vector3();
    this.bend=new T.Vector3();
    this.wrist=new T.Vector3();
    this.moving=false;
    this.equip(gun,magazine,parts);
  }

  equip(gun,magazine,parts,rest=null) {
    this.gun=gun;
    this.magazine=magazine;
    this.rest=rest;
    if(!magazine) return;
    const {id}=parts;
    this.grip.set(-.024,id==='sniper'?-.1:-.144,id==='ak'?-.11:id==='pistol' ? .06:-.072);
    this.travel.fromArray(parts.magDrop).multiplyScalar(.7);
    this.travel.x=-.11;
  }

  pose(time) {
    if(!this.rest && (time<=0 || time>=1)) {
      if(!this.moving) return;
      this.upper.quaternion.identity();
      this.forearm.quaternion.identity();
      this.forearm.position.copy(this.elbow);
      this.magazine.position.set(0,0,0);
      this.magazine.visible=true;
      this.moving=false;
      return;
    }
    this.moving=true;
    const {upper,forearm,gun,magazine,axis,bend,wrist,a,b}=this;
    const reach=fade(time,0,.14)*(1-fade(time,.57,.8));
    const drop=fade(time,.14,.32)*(1-fade(time,.39,.53));
    if(magazine) {
      magazine.position.copy(this.travel).multiplyScalar(drop);
      magazine.visible=drop<.98;
      wrist.copy(this.grip).add(magazine.position).multiply(gun.scale).add(gun.position);
      wrist.lerp(this.rest||this.hand,1-reach);
    } else wrist.copy(this.rest);
    axis.subVectors(wrist,upper.position);
    const distance=T.MathUtils.clamp(axis.length(),Math.abs(a-b)+.001,a+b-.001);
    axis.normalize();
    const along=(a*a-b*b+distance*distance)/(2*distance);
    const away=Math.sqrt(Math.max(0,a*a-along*along));
    bend.copy(this.pole).addScaledVector(axis,-this.pole.dot(axis)).normalize();
    const elbow=forearm.position.copy(upper.position).addScaledVector(axis,along).addScaledVector(bend,away);
    upper.quaternion.setFromUnitVectors(this.armAxis,bend.subVectors(elbow,upper.position).normalize());
    forearm.quaternion.setFromUnitVectors(this.foreAxis,bend.subVectors(wrist,elbow).normalize());
  }
}
