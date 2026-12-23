import * as T from 'three';
import { insertEffect } from './effect-time.js';
import { movePuff, placePuff } from './particles.js';
import { advanceSparks, sampleSpark, billboards, addSprite, upload, showSprites, Hz, step } from './particle-batch.js';

// The simulation fills these short tracks only as far as the live clock
// has advanced. Rewinding keeps the original rebounds even when a fuel
// drum has since disappeared. The last event may follow a 420 m tracer.
const capacity=48, longest=.9+420/340;
const tau=2*Math.PI;
const clearance={};
const ageAt=(time,birth)=>Math.round((time-birth)*1e7)/1e7;

// At the edge of two faces a Float32 upload can round the spawn point
// inside the adjacent panel. The next sweep would miss its entry face.
function clearEdge(world,p) {
  for(let i=0;i<2;i++) {
    if(!world.sphereContact(p.x,p.y,p.z,.00025,clearance)) break;
    const {nx,ny,nz,depth}=clearance;
    if(depth>.0005) break;
    const d=depth+.0001;
    p.x+=nx*d;p.y+=ny*d;p.z+=nz*d;
  }
}

// Exits and throwable contacts use local sequences. Adding them must not
// draw from the stream used for the next recoil kick, damage or shot.
function strike(world,x,y,z,nx,ny,nz,mat,blade,{delay=0,exit,spray}={}) {
  let seed=exit?.seed??spray?.seed;
  const rand=(a,b)=>a+(b-a)*(seed!=null ? (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296 : Math.random());
  const metal=mat==='metal',wood=mat==='wood',kick=spray?.kick;
  const n=kick ? 2+Math.round(5*kick) : blade || exit ? (metal?5:3) : (metal?9:5);
  const pos=new Float32Array(n*3),vel=new Float32Array(n*3);
  const life=new Float32Array(n),tone=new Float32Array(n);
  const source={x:x+nx*.004,y:y+ny*.004,z:z+nz*.004};
  clearEdge(world,source);
  const wet=spray?.coat==='wet';
  let max=0;
  for(let i=0;i<n;i++) {
    const k=3*i,sp=rand(1.5,metal?8:4),speed=metal?1:.5;
    pos[k]=source.x;pos[k+1]=source.y;pos[k+2]=source.z;
    let vx=rand(-1,1)*2.6,vy=rand(-.4,1)*2.6,vz=rand(-1,1)*2.6;
    if(exit) {
      // Mostly follow the bullet. Only scatter along the exit plane.
      const normal=vx*nx+vy*ny+vz*nz;
      vx=exit.dx*sp+.42*(vx-normal*nx)+.6*nx;
      vy=exit.dy*sp+.42*(vy-normal*ny)+.6*ny;
      vz=exit.dz*sp+.42*(vz-normal*nz)+.6*nz;
    } else {
      vx+=nx*sp;vy+=ny*sp;vz+=nz*sp;
    }
    vel[k]=vx*speed;vel[k+1]=vy*speed;vel[k+2]=vz*speed;
    life[i]=metal ? rand(.12,.34) : rand(.2,wood ? .5 : .45);
    tone[i]=metal ? rand(.6,.85) : sp/4;
    if(spray) {
      // Reuse the original scatter and the base material's random draws.
      // A grazing shot throws more of the spray forwards than a steep one.
      const drift=(wet ? 1.86 : 1.05)*tone[i],spread=wet ? .43 : .27;
      vel[k]=vx*spread+spray.dx*drift;
      vel[k+1]=wet ? .78+.23*sp+.09*vy : .59+.13*sp+.041*vy;
      vel[k+2]=vz*spread+spray.dz*drift;
      if(kick) {
        vel[k]*=kick;
        vel[k+1]*=kick;
        vel[k+2]*=kick;
      }
      life[i]=wet ? .34+.13*life[i] : .38+.26*life[i];
    }
    max=Math.max(max,life[i]);
  }
  const points=new Float32Array(n*3*(Math.ceil(max*Hz)+1));
  points.set(pos);
  const poly={n,metal,wood,life,tone,max,points,delay,bends:null};
  if(spray) {
    poly.coat=spray.coat;
    poly.metal=false;
    poly.stops=new Float32Array(n).fill(Infinity);
    if(kick) poly.kick=kick;
    if(wet) poly.ripple=Math.max(0,Math.min(.37*(kick??1),spray.room-.01));
  }
  let dust=null;
  if(!blade && !exit) {
    let duration=rand(.5,.9),size=rand(.7,1.1);
    if(spray) {
      duration=wet ? .29+.23*duration : .31+.6*duration;
      size*=wet ? .55 : .93;
      if(kick) {
        duration=Math.max(max,duration*(.55+.45*kick));
        size*=.72*kick;
      }
    }
    const cloud=poly.cloud={duration,size,rotation:rand(0,tau),
      points:new Float32Array((Math.ceil(duration*Hz)+1)*3)};
    const lift=.096*(kick??1);
    const p=new T.Vector3(source.x+nx*lift,source.y+ny*lift,source.z+nz*lift);
    placePuff(world,source,p);
    p.toArray(cloud.points);
    dust={p,vx:nx*.9,vy:ny*.9+.25,vz:nz*.9};
    if(spray) {
      dust.vx=spray.dx*.52; dust.vz=spray.dz*.52;
      dust.vy=wet ? .57 : .91;
      if(kick) { dust.vx*=kick;dust.vy*=kick;dust.vz*=kick; }
    }
  }
  return {poly,pos,vel,dust,tick:0};
}

function simulate(world,state,age) {
  const {poly,pos,vel,dust}=state,{max,cloud,metal}=poly;
  const end=Math.ceil(Math.min(age,cloud?.duration??max)*Hz);
  while(state.tick<end) {
    const tick=state.tick++;
    if(tick<Math.ceil(max*Hz)) advanceSparks(world,poly,pos,vel,tick,metal?12:10);
    if(dust && tick<Math.ceil(cloud.duration*Hz)) {
      const d=Math.exp(-2.5*step);
      dust.vx*=d;dust.vy*=d;dust.vz*=d;
      movePuff(world,dust.p,dust,step);
      dust.p.toArray(cloud.points,(tick+1)*3);
    }
  }
}

const b=new T.Vector3(),at=new T.Vector3(),tail=new T.Vector3();
const spin=new T.Euler(),turn=new T.Quaternion(),size=new T.Vector3();
const rgb=new T.Color(),matrix=new T.Matrix4(),axis=new T.Vector3(0,0,1);

function shardGeometry() {
  const g=new T.OctahedronGeometry(1,0);
  const position=g.attributes.position;
  const color=new T.BufferAttribute(new Float32Array(position.count*3),3);
  for(let i=0;i<position.count;i++) {
    const light=[1,.66,.84,.47,.76,.55,.94,.69][Math.floor(i/3)];
    color.setXYZ(i,light,light,light);
    if(position.getZ(i)>0) position.setXY(i,.32,-.23);
    if(position.getX(i)<0) position.setZ(i,-.36);
  }
  g.setAttribute('color',color);
  return g;
}

// One translucent batch for both fronts of all wet-ground impacts.
// The per-instance alpha fades without tinting the ground under a dry shot.
function wetRings(scene) {
  const g=new T.RingGeometry(.9,1,32).rotateX(-Math.PI/2);
  const color=new T.InstancedBufferAttribute(new Float32Array(capacity*2*4),4);
  g.setAttribute('color',color.setUsage(T.DynamicDrawUsage));
  const m=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,toneMapped:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
  const mesh=new T.InstancedMesh(g,m,capacity*2);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.count=0;
  mesh.frustumCulled=mesh.visible=false;
  scene.add(mesh);
  return mesh;
}

export class ImpactFragments {
  constructor(scene,motion,spark,smoke) {
    this.scene=scene;
    this.motion=motion;
    this.spark=spark;
    this.smoke=smoke;
    this.capacity=capacity;
    this.history=[];
    this.prepare();
  }

  copyTo(scene) { return new ImpactFragments(scene,this.motion,this.spark,this.smoke); }

  prepare() {
    const max=capacity*9;
    const material=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});
    const mesh=this.mesh=new T.InstancedMesh(shardGeometry(),material,max);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.setColorAt(0,rgb);
    mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    mesh.count=0;
    mesh.frustumCulled=false;
    mesh.visible=false;
    this.scene.add(mesh);
    this.glow=billboards(this.scene,this.spark,max,true);
    this.dust=billboards(this.scene,this.smoke,capacity,false);
    this.rings=wetRings(this.scene);
  }

  hit(world,time,x,y,z,nx,ny,nz,mat,blade,options) {
    const state=strike(world,x,y,z,nx,ny,nz,mat,blade,options);
    const lag=options?.lag??0;
    state.time=Math.max(0,time-lag);
    insertEffect(this.history,state);
    if(this.history.length>capacity) {
      // The tape can still seek between the previous draw and eviction.
      const old=this.history.shift();
      simulate(world,old,ageAt(time,old.time+old.poly.delay));
    }
    this.onMark?.(state.poly,lag);
  }

  bounce(world,time,x,z,vx,vz,strength,coat,room,lag=0) {
    // Vertical speed sets the size. Tangential speed carries drops down
    // the path of a skipping grenade, with almost no drift on a drop.
    const kick=Math.min(1,Math.sqrt(strength*.8));
    const speed=Math.max(15,Math.hypot(vx,vz));
    const seed=Math.round((time-lag)*1e5)^Math.round(x*7393+z*1789);
    const spray={coat,room,dx:vx/speed,dz:vz/speed,kick,seed};
    this.hit(world,time,x,0,z,0,1,0,'concrete',false,{spray,lag});
  }

  exit(world,time,x,y,z,face,dx,dy,dz,delay) {
    const {nx,ny,nz,col}=face;
    // Another panel can be flush against the rear face.
    if(world.sphereContact(x+nx*.004,y+ny*.004,z+nz*.004,.0002,clearance) ||
       world.raycast(x,y,z,nx,ny,nz,.0041,null,clearance)>=0) return;
    const seed=Math.round(time*1e5)^Math.round(x*7393+y*97+z*1789);
    this.hit(world,time,x,y,z,nx,ny,nz,col.mat,false,{delay,exit:{dx,dy,dz,seed}});
  }

  update(world,time,eye,clouds) {
    if(!this.history.length) return;
    for(const entry of this.history) simulate(world,entry,ageAt(time,entry.time+entry.poly.delay));
    while(this.history.length) {
      const {time:birth,poly}=this.history[0];
      if(ageAt(time,birth+poly.delay)<(poly.cloud?.duration??poly.max)) break;
      this.history.shift();
    }
    this.seek(this.history,time,world,eye,clouds);
  }

  draw(poly,age,world) {
    const frame=age*Hz,tick=Math.max(0,Math.ceil(frame)-1),k=frame-tick;
    const {mesh,motion}=this,{cloud,wood,metal,life,tone,coat}=poly;
    const wet=coat==='wet',kick=poly.kick??1;
    if(!motion.matches && poly.ripple>.035 && age>0 && age<.36) {
      const {rings}=this;
      const u=age/.36,r=poly.ripple*u*(2-u);
      for(let i=0;i<2;i++) {
        const radius=r*(i ? .66 : 1);
        matrix.makeScale(radius,1,radius).setPosition(poly.points[0],.006,poly.points[2]);
        rings.setMatrixAt(rings.count,matrix);
        rings.geometry.attributes.color.setXYZW(rings.count++,.4,.74,1,(i ? .42 : .76)*(1-u)*kick);
      }
    }
    if(!motion.matches || metal) for(let i=0;i<poly.n;i++) {
      if(age>=life[i] || (coat && frame>=poly.stops[i])) continue;
      sampleSpark(poly,i,frame,at);
      const fade=1-age/life[i],v=tone[i];
      if(metal) {
        rgb.setRGB(fade,v*fade,.3*fade);
        addSprite(this.glow,world,at,.085,0,motion.matches ? .26 : 1,rgb);
        if(motion.matches) continue;
        // A fixed shutter keeps streak length independent of the display
        // rate. Never pull a tail back around the last corner.
        let start=Math.max(0,frame-.72);
        for(let t=tick;t>=Math.floor(start);t--) {
          const bend=poly.bends?.get(t*poly.n+i);
          if(bend && t+bend.fraction<=frame) start=Math.max(start,t+bend.fraction);
        }
        sampleSpark(poly,i,start,tail);
        const length=at.distanceTo(tail)*.5;
        if(length<.001) continue;
        turn.setFromUnitVectors(axis,b.subVectors(at,tail).normalize());
        at.lerp(tail,.5);
        size.set(.007,.007,length);
        rgb.setRGB(1,v,.22).multiplyScalar(1.7*fade);
      } else if(wet) {
        sampleSpark(poly,i,Math.max(0,frame-.8),tail);
        const speed=at.distanceTo(tail);
        if(speed<.00001) continue;
        turn.setFromUnitVectors(axis,b.subVectors(at,tail).normalize());
        size.set(.009,.009,.012+.75*speed);
        rgb.setHex(0x98dbff).multiplyScalar(.93+.7*v);
      } else {
        const t=age*(9+v*13);
        spin.set(t+v*tau,t*.7+i,t*1.6+v);
        turn.setFromEuler(spin);
        if(coat==='snow') {
          size.set(.016,.014,.018);
          rgb.setHex(0xe5f7ff).multiplyScalar(.63+.74*v);
        } else {
          size.set(wood ? .011 : .019,.012,wood ? .051 : .025);
          rgb.setHex(wood?0xcb965d:0xb4b3ae).multiplyScalar(.65+.6*v);
        }
      }
      size.multiplyScalar(Math.min(1,age*80,fade*4)*(metal ? 1 : .72+.45*v)*kick);
      // Keep the whole rotating shard outside nearby cover. The longest
      // irregular tip is 1.08 local units. Allow for sloped surfaces too.
      const radius=Math.max(size.x,size.y,size.z)*1.25;
      if(radius<.0001) continue;
      if(world.sphereContact(at.x,at.y,at.z,radius,clearance)) {
        const room=radius-clearance.depth-.0001;
        if(room<.0002) continue;
        size.multiplyScalar(room/radius);
      }
      matrix.compose(at,turn,size);
      mesh.setMatrixAt(mesh.count,matrix);
      mesh.setColorAt(mesh.count++,rgb);
    }
    if(!cloud || age>=cloud.duration) return;
    at.fromArray(cloud.points,tick*3).lerp(b.fromArray(cloud.points,tick*3+3),k);
    const u=age/cloud.duration;
    const width=.16*kick+(cloud.size-.16*kick)*(1-(1-u)**2);
    rgb.setHex(wet?0x92cbeb:coat==='snow'?0xe0f4ff:wood?0x8b7355:0x8a8f94);
    const alpha=(motion.matches ? .16 : wet ? .27 : coat ? .46 : .3)*Math.min(1,u/.08,(1-u)/.55);
    addSprite(this.dust,world,at,width,cloud.rotation,alpha*kick,rgb);
  }

  seek(history,time,world,eye,clouds) {
    const {mesh,glow,dust,rings}=this;
    glow.geometry.instanceCount=dust.geometry.instanceCount=mesh.count=rings.count=0;
    let left=capacity;
    for(let i=history.length-1;i>=0 && left;i--) {
      const event=history[i],age=ageAt(time,event.time);
      if(age< -1e-7) continue;
      if(age>=longest) break;
      left--;
      const elapsed=ageAt(time,event.time+event.poly.delay);
      if(elapsed>=-1e-7) this.draw(event.poly,Math.max(0,elapsed),world);
    }
    mesh.visible=mesh.count>0;
    if(mesh.visible) {
      upload(mesh.instanceMatrix,mesh.count);
      upload(mesh.instanceColor,mesh.count);
    }
    rings.visible=rings.count>0;
    if(rings.visible) {
      upload(rings.instanceMatrix,rings.count);
      upload(rings.geometry.attributes.color,rings.count);
    }
    showSprites(glow,eye,clouds);
    showSprites(dust,eye,clouds);
  }

  reset() {
    this.history.length=0;
    this.seek([],0);
  }

  dispose() {
    if(!this.mesh) return;
    for(const mesh of [this.mesh,this.glow,this.dust,this.rings]) {
      if(mesh.isInstancedMesh) mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.removeFromParent();
    }
    this.history.length=0;
    this.mesh=this.glow=this.dust=this.rings=null;
  }
}
