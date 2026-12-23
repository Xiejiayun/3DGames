import * as T from 'three';
import { smokeDepth } from './smoke.js';
import { moveSpark } from './particles.js';

export const Hz=60,step=1/Hz;
const contact={},clearance={};
const a=new T.Vector3(),b=new T.Vector3();

export function advanceSparks(world,poly,pos,vel,tick,gravity) {
  const {points,n,life,stops}=poly;
  for(let i=0;i<n;i++) {
    if(tick*step>=life[i] || (stops && tick>=stops[i])) continue;
    contact.fraction=-1;
    moveSpark(world,pos,vel,3*i,gravity,step,contact);
    // A drop settles at the first contact. Keep its original lifetime so
    // seeking backwards can't change the fade on the way down.
    if(stops && contact.fraction>=0) {
      stops[i]=tick+contact.fraction;
      pos[3*i]=contact.x;pos[3*i+1]=contact.y;pos[3*i+2]=contact.z;
    }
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

// On a rebound interpolate to the actual contact first. A straight chord
// between ticks could cut across the corner of a crate or a narrow rail.
export function sampleSpark(poly,i,frame,out) {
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

// One indexed quad per particle. Constrain all four corners so an
// oblique view through a thin sheet cannot reveal the glow or dust.
export function billboards(scene,map,count,hot) {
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
  // distance through smoke from this camera to each individual sprite.
  mesh.renderOrder=hot?2:1;
  g.instanceCount=0;
  scene.add(mesh);
  return mesh;
}

// sphereContact measures vertical clearance on a ramp. Allow for a
// 1:2 grade when converting this to a radius normal to the slope.
const corner=Math.SQRT1_2*Math.hypot(1,.5);
export function addSprite(mesh,world,p,width,rotation,alpha,rgb) {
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

export function upload(attr,n) {
  attr.clearUpdateRanges();
  attr.addUpdateRange(0,n*attr.itemSize);
  attr.needsUpdate=true;
}

export function showSprites(mesh,eye,clouds) {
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
