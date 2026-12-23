import * as T from 'three';
import { blastGlow } from './blast-warnings.js';
import { lightBlast } from './combat-lights.js';
import { riseFrom } from './particles.js';
import { advanceSparks, sampleSpark, billboards, addSprite, showSprites, Hz } from './particle-batch.js';
import { fitSmoke, SIDE, HEIGHT } from './smoke-space.js';
import { VolumePool } from './volume-pool.js';
import { pressureFootprint, PressureFront } from './pressure-front.js';

const capacity=8,lifeSpan=3.8,embers=70;
const ageAt=(time,birth)=>Math.round((time-birth)*1e7)/1e7;
const point=new T.Vector3(),rgb=new T.Color();

// Hot gas expands much faster than the cooling column rises. The field
// is sampled in world axes even when the replay camera orbits the blast.
const fireShader=`
  uniform highp sampler3D billows;
  uniform highp sampler3D coverage;
  uniform vec4 grid;
  uniform vec3 burn;
  uniform float age;
  varying vec3 offset;
  varying vec3 ray;
  varying float thickness;
  void main(){
    vec3 q=offset*vec3(1.,1.26,1.);
    float d2=dot(q,q);
    if(d2>=1.) discard;
    float air=1.;
    if(grid.w>0.) {
      vec3 uvw=(grid.xyz+offset*grid.w)/vec3(${SIDE}.,${HEIGHT}.,${SIDE}.);
      // Near a wall the centre of the first air cell can be only
      // millimetres from the panel. Keep the edge inside that cell.
      air=smoothstep(.97,1.,texture(coverage,uvw).r);
      if(air<=0.) discard;
    }
    vec3 wind=vec3(burn.y,.058*burn.z+.29*burn.y,burn.y*.47);
    float broad=texture(billows,q*.115-wind).r-.5;
    float fine=texture(billows,q*.31-2.3*wind+.043*broad).r-.5;
    float swirl=broad+.45*fine;
    float edge=clamp(.80+.54*swirl,.38,1.);
    float field=air*(1.-smoothstep(edge-.42,edge,d2));
    if(field<=0.) discard;
    float cooling=smoothstep(.085,.72,age);
    float soot=smoothstep(.025,.44,age)*(1.-smoothstep(.88,3.8,age));
    float heat=clamp(1.-d2*.8+swirl*.61-.19*q.y-cooling*.68,.0,1.);
    float flame=(1.-cooling)*smoothstep(.07,.54,heat)*burn.x;
    vec3 smoke=vec3(.048,.054,.067)*(.92+.44*q.y+.55*swirl+.5*soot);
    vec3 fire=mix(vec3(.58,.038,.005),vec3(1.65,.46,.028),smoothstep(.22,.75,heat));
    fire=mix(fire,vec3(2.9,1.6,.65),smoothstep(.72,.99,heat));
    // Layers accumulate through several metres of gas.
    // Limit both emission and opacity when the viewer is inside it.
    float hot=flame*(.18+2.62*burn.x*burn.x), ash=soot*.29*(.94+swirl*.82);
    fire*=.23+.77*burn.x;
    float density=hot+ash;
    vec3 color=mix(smoke,fire,hot/max(.001,density));
    float depth=density*field*thickness*length(ray);
    gl_FragColor=vec4(color,1.-exp(-depth));
    #include <colorspace_fragment>
  }`;

class Fireballs extends VolumePool {
  constructor(scene) {
    super(scene,fireShader);
    // Include the material in the ordinary scene precompile.
    this.mesh(0,6);
  }
  extraUniforms() { return {burn:{value:new T.Vector3()}}; }

  draw(i,poly,age,gain,quality,still) {
    const {x,y,z,space,phase}=poly;
    const full=quality==='high'?12:quality==='med'?9:6;
    const count=Math.max(4,Math.ceil(full/(1+poly.overlap)));
    const mesh=this.mesh(i,count),u=mesh.material.uniforms;
    const grow=1-Math.exp(-age*8.5);
    const r=.62+2.08*grow+.88*Math.min(1,age/2.6);
    const cy=y+.22+.75*grow+.47*age;
    this.bindSpace(i,{x,cy,z,space,r},u);
    mesh.position.set(x,cy,z);
    mesh.scale.setScalar(r);
    u.age.value=age;
    u.burn.value.set(Math.fround(still?gain*.38:gain),phase,still?0:age);
    mesh.visible=true;
  }
}

function ignite(world,time,x,y,z,skip) {
  const volume={x,y,z};
  fitSmoke(volume,world);
  const {space}=volume,front=pressureFootprint(world,x,y,z,skip);
  let seed=Math.round(time*1e5)^Math.round(1783*x+1013*y+5077*z);
  const random=()=>(seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296;
  const phase=random(),n=embers;
  const tone=new Float32Array(n),life=new Float32Array(n);
  const pos=new Float32Array(n*3),vel=new Float32Array(n*3);
  const start=riseFrom(world,volume,.3);
  let max=0;
  for(let i=0;i<n;i++) {
    const k=3*i,a=random()*2*Math.PI,e=.05+1.3*random(),speed=6+20*random();
    pos[k]=x;pos[k+1]=start;pos[k+2]=z;
    vel[k]=Math.cos(a)*Math.cos(e)*speed;
    vel[k+1]=Math.sin(e)*speed;
    vel[k+2]=Math.sin(a)*Math.cos(e)*speed;
    life[i]=.35+random()*.75;
    tone[i]=.5+.3*random();
    max=Math.max(max,life[i]);
  }
  const points=new Float32Array(n*3*(Math.ceil(max*Hz)+1));
  points.set(pos);
  const poly={x,y,z,phase,front,space,n,tone,life,max,points,bends:null,lampY:riseFrom(world,volume,.6)};
  return {time,poly,pos,vel,tick:0};
}

function advance(world,state,age) {
  const {poly,pos,vel}=state;
  const end=Math.ceil(Math.min(age,poly.max)*Hz);
  while(state.tick<end) advanceSparks(world,poly,pos,vel,state.tick++,16);
}

export class Detonations {
  constructor(scene,motion,spark) {
    this.scene=scene;
    this.motion=motion;
    this.spark=spark;
    this.capacity=capacity;
    this.history=[];
    this.volumes=new Fireballs(scene);
    this.front=new PressureFront(scene,capacity);
    this.embers=billboards(scene,spark,capacity*embers,true);
  }

  copyTo(scene) { return new Detonations(scene,this.motion,this.spark); }

  hit(world,time,x,y,z,skip) {
    const state=ignite(world,time,x,y,z,skip);
    // Keep the first volume at full resolution. Overlapping explosions
    // contribute their own layers, even at the same point. Fix the budget
    // at ignition to avoid changes in detail during a camera move or seek.
    let overlap=0;
    for(const entry of this.history) {
      if(time-entry.time>1.25) continue;
      const p=entry.poly,dx=p.x-x,dy=p.y-y,dz=p.z-z;
      if(dx*dx+dy*dy+dz*dz<7 && world.raycast(x,y,z,dx,dy,dz,1,skip,{})<0) overlap++;
    }
    state.poly.overlap=overlap;
    if(this.history.length===capacity) {
      const old=this.history.shift();
      advance(world,old,ageAt(time,old.time));
    }
    this.history.push(state);
    this.onMark?.(state.poly);
  }

  advance(world,time) {
    for(const entry of this.history) advance(world,entry,ageAt(time,entry.time));
    while(this.history.length && ageAt(time,this.history[0].time)>=lifeSpan) this.history.shift();
  }

  update(world,time,eye,clouds,quality,lights) {
    if(!this.history.length) return;
    this.advance(world,time);
    this.seek(this.history,time,world,eye,clouds,quality,lights);
  }

  seek(history,time,world,eye,clouds,quality,lights) {
    const {volumes,front,embers}=this,still=this.motion.matches;
    front.count=embers.geometry.instanceCount=0;
    let used=0;
    for(let j=history.length-1;j>=0 && used<capacity;j--) {
      const {poly,time:birth}=history[j];
      let age=ageAt(time,birth);
      if(age< -1e-7) continue;
      if(age>=lifeSpan) break;
      age=Math.max(0,age);
      const gain=age<.72 ? blastGlow(world,eye,poly,clouds,still) : 0;
      if(lights && age<.42) lightBlast(lights,poly,poly.lampY,gain,age);
      volumes.draw(used++,poly,age,gain,quality,still);
      if(!still) front.add(poly.front,age,gain);
      if(age>=poly.max) continue;
      for(let i=0;i<poly.n;i++) {
        if(age>=poly.life[i]) continue;
        sampleSpark(poly,i,age*Hz,point);
        const fade=1-age/poly.life[i];
        rgb.setRGB(fade,poly.tone[i]*fade,.2*fade);
        addSprite(embers,world,point,.05+.07*fade,0,still?.18:1,rgb);
      }
    }
    for(let i=used;i<volumes.pool.length;i++) volumes.pool[i].visible=false;
    front.show();
    showSprites(embers,eye,clouds);
  }

  reset() {
    this.history.length=0;
    this.seek([],0);
  }

  dispose() {
    if(!this.embers) return;
    this.history.length=0;
    this.volumes.dispose();
    this.front.dispose();
    this.embers.removeFromParent();
    this.embers.geometry.dispose();
    this.embers.material.dispose();
    this.embers=null;
  }
}
