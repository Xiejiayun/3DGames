import * as T from 'three';

const fade=(x,a,b)=>T.MathUtils.smoothstep(x,a,b);

// At low resolution a thin triangle ring can fall between pixel centres.
// Measure a screen pixel in lens coordinates and soften both edges.
export function makeReticle() {
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{tint:{value:new T.Color(0x81ffeb)}},
    vertexShader:`
      varying vec2 lens;
      void main(){
        lens=position.xy/.004;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 lens;
      uniform vec3 tint;
      void main(){
        float pixel=max(length(dFdx(lens)),length(dFdy(lens)));
        float radius=max(1.,2.5*pixel);
        float halfWidth=max(.055,.53*pixel);
        float d=abs(length(lens)-radius);
        float alpha=1.-smoothstep(halfWidth-.55*pixel,halfWidth+.55*pixel,d);
        gl_FragColor=vec4(tint,alpha*.95);
        #include <colorspace_fragment>
      }`,
  });
  const ring=new T.Mesh(new T.PlaneGeometry(.016,.016),material);
  ring.visible=false;
  return ring;
}

const sight=new T.Vector3(), inverse=new T.Quaternion();

// The weapon scene's camera sits at the origin looking down -Z.
// Keep a little daylight over the front post as the action cycles.
export function alignSight(model,aim) {
  const {group,def,ring}=model, p=group.position, q=group.quaternion;
  if(def.postZ!=null && aim>.5) {
    const z=def.postZ+(model.id==='pistol' ? model.bolt.position.z : 0);
    sight.set(0,def.sightY,z).applyQuaternion(q);
    const k=fade(aim,.5,1);
    p.x+=(-sight.x-p.x)*k;
    p.y+=(-sight.y-p.y)*k;
  }
  if(!ring) return;
  ring.visible=false;
  if(aim<.5) return;
  // A holographic ring slides over the lens as the gun sways. Intersect
  // the camera ray with its plane, keeping the HUD's single centre dot.
  const normal=sight.set(0,0,1).applyQuaternion(q);
  if(normal.z<.7) return;
  const z=normal.dot(p)/normal.z;
  const c=ring.position.set(0,0,z).sub(p).applyQuaternion(inverse.copy(q).invert());
  if(Math.abs(c.x)>.016 || Math.abs(c.y-def.sightY)>.012) return;
  ring.scale.setScalar(-z/.2);
  ring.visible=true;
}

// Match the point light's 1.8 decay within three metres. Otherwise a
// muzzle almost touching a surface can wash out the entire target.
export function flashGain(distance) {
  return Math.min(1,distance/3)**1.8;
}

export const STILL_FLASH=.42;

// Keep the first-person light on the barrel's projection ray, and the
// third-person light on the shooter's side of a nearby wall.
export function clipMuzzle(world,x,y,z,point,impact=Infinity) {
  const dx=point.x-x, dy=point.y-y, dz=point.z-z, length=Math.hypot(dx,dy,dz);
  if(length>.01) {
    const hit=world.raycast(x,y,z,dx/length,dy/length,dz/length,length+.04);
    // A close actor or an oblique surface can be nearer than the end
    // of the barrel, even when the light's projection ray misses it.
    const stop=hit>=0 ? Math.min(hit,impact) : impact;
    if(stop<=length+.04) {
      const k=Math.max(0,stop-.075)/length;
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

  pose(time,release=0) {
    if((!this.rest || release>=1) && (time<=0 || time>=1)) {
      if(!this.moving) return;
      this.upper.quaternion.identity();
      this.forearm.quaternion.identity();
      this.forearm.position.copy(this.elbow);
      if(this.magazine) {
        this.magazine.position.set(0,0,0);
        this.magazine.visible=true;
      }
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
    if(release) wrist.lerp(this.hand,release);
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
