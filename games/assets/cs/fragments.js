import * as T from 'three';
import { movePuff, moveSpark, placePuff } from './particles.js';
import { smokeDepth } from './smoke.js';

// The simulation fills these short tracks only as far as the live clock
// has advanced. Rewinding keeps the original rebounds even when a fuel
// drum has since disappeared. The last event may follow a 420 m tracer.
const Hz=60, step=1/Hz, capacity=48, longest=.9+420/340;
const tau=2*Math.PI;
const contact={},clearance={};
const ageAt=(time,birth)=>Math.round((time-birth)*1e7)/1e7;

// Exit fragments use a local sequence. Adding them must not draw from
// the stream used for the next recoil kick, damage effects or shot.
function strike(world,x,y,z,nx,ny,nz,mat,blade,delay,exit) {
  let seed=exit?.seed;
  const rand=(a,b)=>a+(b-a)*(exit ? (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296 : Math.random());
  const metal=mat==='metal',wood=mat==='wood',n=blade || exit ? (metal?5:3) : (metal?9:5);
  const pos=new Float32Array(n*3),vel=new Float32Array(n*3);
  const life=new Float32Array(n),tone=new Float32Array(n);
  const source={x:x+nx*.004,y:y+ny*.004,z:z+nz*.004};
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
    max=Math.max(max,life[i]);
  }
  const points=new Float32Array(n*3*(Math.ceil(max*Hz)+1));
  points.set(pos);
  const poly={n,metal,wood,life,tone,max,points,delay,bends:null};
  let dust=null;
  if(!blade && !exit) {
    const duration=rand(.5,.9);
    const cloud=poly.cloud={duration,size:rand(.7,1.1),rotation:Math.random()*tau,
      points:new Float32Array((Math.ceil(duration*Hz)+1)*3)};
    const p=new T.Vector3(x+nx*.1,y+ny*.1,z+nz*.1);
    placePuff(world,source,p);
    p.toArray(cloud.points);
    dust={p,vx:nx*.9,vy:ny*.9+.25,vz:nz*.9};
  }
  return {poly,pos,vel,dust,tick:0};
}

function simulate(world,state,age) {
  const {poly,pos,vel,dust}=state,{points,n,life,max,cloud,metal}=poly;
  const end=Math.ceil(Math.min(age,cloud?.duration??max)*Hz);
  while(state.tick<end) {
    const tick=state.tick++;
    if(tick<Math.ceil(max*Hz)) {
      for(let i=0;i<n;i++) {
        if(tick*step>=life[i]) continue;
        contact.fraction=-1;
        moveSpark(world,pos,vel,3*i,metal?12:10,step,contact);
        // Repeated contact on a resting chip needs no extra waypoint.
        const k=(tick*n+i)*3;
        if(contact.fraction>0 && contact.fraction<1 &&
           (contact.x!==points[k] || contact.y!==points[k+1] || contact.z!==points[k+2])) {
          const bends=poly.bends??=new Map();
          bends.set(tick*n+i,{...contact});
        }
      }
      points.set(pos,(tick+1)*n*3);
    }
    if(dust && tick<Math.ceil(cloud.duration*Hz)) {
      const d=Math.exp(-2.5*step);
      dust.vx*=d;dust.vy*=d;dust.vz*=d;
      movePuff(world,dust.p,dust,step);
      dust.p.toArray(cloud.points,(tick+1)*3);
    }
  }
}

const a=new T.Vector3(),b=new T.Vector3(),at=new T.Vector3(),tail=new T.Vector3();
const spin=new T.Euler(),turn=new T.Quaternion(),size=new T.Vector3();
const rgb=new T.Color(),matrix=new T.Matrix4(),axis=new T.Vector3(0,0,1);

// On a rebound interpolate to the actual contact first. A straight chord
// between ticks could cut across the corner of a crate or a narrow rail.
function sample(poly,i,frame,out) {
  const tick=Math.max(0,Math.ceil(frame)-1);
  let k=frame-tick;
  const index=tick*poly.n+i;
  a.fromArray(poly.points,index*3);
  b.fromArray(poly.points,(index+poly.n)*3);
  const bend=poly.bends?.get(index);
  if(bend) {
    if(k<bend.fraction) {b.copy(bend);k/=bend.fraction;}
    else {a.copy(bend);k=(k-bend.fraction)/(1-bend.fraction || 1);}
  }
  out.lerpVectors(a,b,k);
}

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

// One indexed quad per particle. Constrain all four corners so an
// oblique view through a thin sheet cannot reveal the glow or dust.
function billboards(scene,map,count,hot) {
  const g=new T.InstancedBufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([-.5,-.5,0, .5,-.5,0, .5,.5,0, -.5,.5,0],3));
  g.setIndex([0,1,2,0,2,3]);
  for(const [name,n] of [['center',3],['axis',2],['tint',4]]) {
    const attr=new T.InstancedBufferAttribute(new Float32Array(count*n),n);
    g.setAttribute(name,attr.setUsage(T.DynamicDrawUsage));
  }
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,fog:!hot,
    blending:hot?T.AdditiveBlending:T.NormalBlending,
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),sheet:{value:map}},
    vertexShader:`
      #include <fog_pars_vertex>
      attribute vec3 center;
      attribute vec2 axis;
      attribute vec4 tint;
      varying vec2 tex;
      varying vec4 color;
      void main() {
        tex=position.xy+.5;
        color=tint;
        vec4 mvPosition=modelViewMatrix*vec4(center,1.);
        mvPosition.xy+=axis*position.x+vec2(-axis.y,axis.x)*position.y;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      #include <fog_pars_fragment>
      uniform sampler2D sheet;
      varying vec2 tex;
      varying vec4 color;
      void main() {
        gl_FragColor=color*texture2D(sheet,tex);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const mesh=new T.Mesh(g,material);
  mesh.visible=mesh.frustumCulled=false;
  // A batch spans the scene. Draw after smoke, then account for the
  // distance through fog from this camera to each individual sprite.
  mesh.renderOrder=hot?2:1;
  g.instanceCount=0;
  scene.add(mesh);
  return mesh;
}

// sphereContact measures vertical clearance on a ramp. Allow for a
// 1:2 grade when converting this to a radius normal to the slope.
const corner=Math.SQRT1_2*Math.hypot(1,.5);
function addSprite(mesh,world,p,width,rotation,alpha) {
  const radius=width*corner;
  if(world.sphereContact(p.x,p.y,p.z,radius,clearance)) {
    width=(radius-clearance.depth-.0001)/corner;
    if(width<.001) return;
  }
  const {center,axis,tint}=mesh.geometry.attributes,j=mesh.geometry.instanceCount++;
  center.setXYZ(j,p.x,p.y,p.z);
  axis.setXY(j,Math.cos(rotation)*width,Math.sin(rotation)*width);
  tint.setXYZW(j,rgb.r,rgb.g,rgb.b,alpha);
}

function upload(attr,n) {
  attr.clearUpdateRanges();
  attr.addUpdateRange(0,n*attr.itemSize);
  attr.needsUpdate=true;
}

function showSprites(mesh,eye,clouds) {
  const {instanceCount:n,attributes}=mesh.geometry;
  mesh.visible=n>0;
  if(!n) return;
  if(clouds?.length) {
    const {center,tint}=attributes;
    for(let i=0;i<n;i++) {
      const x=center.getX(i),y=center.getY(i),z=center.getZ(i);
      let depth=0;
      for(const cloud of clouds) depth+=smokeDepth(cloud,eye.x,eye.y,eye.z,x,y,z);
      if(depth>0) tint.setW(i,tint.getW(i)*Math.exp(-depth));
    }
  }
  upload(attributes.center,n);
  upload(attributes.axis,n);
  upload(attributes.tint,n);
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
  }

  hit(world,time,x,y,z,nx,ny,nz,mat,blade,delay=0,exit=null) {
    const state=strike(world,x,y,z,nx,ny,nz,mat,blade,delay,exit);
    if(this.history.length===capacity) {
      // The tape can still seek between the previous draw and eviction.
      const old=this.history.shift();
      simulate(world,old,ageAt(time,old.time+old.poly.delay));
    }
    state.time=time;
    this.history.push(state);
    this.onMark?.(state.poly);
  }

  exit(world,time,x,y,z,face,dx,dy,dz,delay) {
    const {nx,ny,nz,col}=face;
    // Another panel can be flush against the rear face.
    if(world.sphereContact(x+nx*.004,y+ny*.004,z+nz*.004,.0002,clearance) ||
       world.raycast(x,y,z,nx,ny,nz,.0041,null,clearance)>=0) return;
    const seed=Math.round(time*1e5)^Math.round(x*7393+y*97+z*1789);
    this.hit(world,time,x,y,z,nx,ny,nz,col.mat,false,delay,{dx,dy,dz,seed});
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
    const {mesh,motion}=this,{cloud,wood,metal,life,tone}=poly;
    if(!motion.matches || metal) for(let i=0;i<poly.n;i++) {
      if(age>=life[i]) continue;
      sample(poly,i,frame,at);
      const fade=1-age/life[i],v=tone[i];
      if(metal) {
        rgb.setRGB(fade,v*fade,.3*fade);
        addSprite(this.glow,world,at,.085,0,motion.matches ? .26 : 1);
        if(motion.matches) continue;
        // A fixed shutter keeps streak length independent of the display
        // rate. Never pull a tail back around the last corner.
        let start=Math.max(0,frame-.72);
        for(let t=tick;t>=Math.floor(start);t--) {
          const bend=poly.bends?.get(t*poly.n+i);
          if(bend && t+bend.fraction<=frame) start=Math.max(start,t+bend.fraction);
        }
        sample(poly,i,start,tail);
        const length=at.distanceTo(tail)*.5;
        if(length<.001) continue;
        turn.setFromUnitVectors(axis,b.subVectors(at,tail).normalize());
        at.lerp(tail,.5);
        size.set(.007,.007,length);
        rgb.setRGB(1,v,.22).multiplyScalar(1.7*fade);
      } else {
        const t=age*(9+v*13);
        spin.set(t+v*tau,t*.7+i,t*1.6+v);
        turn.setFromEuler(spin);
        size.set(wood ? .011 : .019,.012,wood ? .051 : .025);
        rgb.setHex(wood?0xcb965d:0xb4b3ae).multiplyScalar(.65+.6*v);
      }
      size.multiplyScalar(Math.min(1,age*80,fade*4)*(metal ? 1 : .72+.45*v));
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
    const width=.16+(cloud.size-.16)*(1-(1-u)**2);
    rgb.setHex(wood?0x8b7355:0x8a8f94);
    const alpha=(motion.matches ? .16 : .3)*Math.min(1,u/.08,(1-u)/.55);
    addSprite(this.dust,world,at,width,cloud.rotation,alpha);
  }

  seek(history,time,world,eye,clouds) {
    const {mesh,glow,dust}=this;
    glow.geometry.instanceCount=dust.geometry.instanceCount=mesh.count=0;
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
    showSprites(glow,eye,clouds);
    showSprites(dust,eye,clouds);
  }

  reset() {
    this.history.length=0;
    this.seek([],0);
  }

  dispose() {
    if(!this.mesh) return;
    this.mesh.dispose();
    for(const mesh of [this.mesh,this.glow,this.dust]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.removeFromParent();
    }
    this.history.length=0;
    this.mesh=this.glow=this.dust=null;
  }
}
