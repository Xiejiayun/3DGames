import * as T from 'three';
import { drumSpan } from './drum-collision.js';

// Each particle has an independent fall phase. Choose a new landing point
// for each cycle without advancing the patrol generator or the replay tape.
function unit(seed) {
  seed=Math.imul(seed^(seed>>>16),0x7feb352d);
  seed=Math.imul(seed^(seed>>>15),0x846ca68b);
  return ((seed^(seed>>>16))>>>0)/4294967296;
}

const count=850, reach=26, fall=25, period=reach/fall;
const poolSize=72, duration=.26, tail=1.15;
const dx=3.4/fall,dz=1.9/fall;
const chord={};
const wrap=(value,center)=>value-2*reach*Math.round((value-center)/(2*reach));

// Trace the entire sloping fall back from its ground intercept. Match
// skySurface by extending roofs down to ground, including the spaces
// under raised floors. A thin rail can lie between both rendered tips.
export function rainStop(world,x,z) {
  const ceiling=reach+tail,gap=.0001;
  const cols=world._query(x-gap,z-gap,x+dx*ceiling+gap,z+dz*ceiling+gap);
  let stop=0;
  for(const c of cols) {
    if(c.noRay || c.maxY<=stop) continue;
    const low=Math.max(0,(c.minX-gap-x)/dx,(c.minZ-gap-z)/dz);
    let high=Math.min(c.maxY,(c.maxX+gap-x)/dx,(c.maxZ+gap-z)/dz);
    if(low>high || high<=stop) continue;
    if(c.round) {
      if(!drumSpan(c,x,z,dx,dz,gap,chord)) continue;
      high=Math.min(high,chord.exit);
      if(high<Math.max(low,chord.entry)) continue;
    } else if(c.kind===1) {
      const a=world.hAt(c,x+low*dx,z+low*dz)-low;
      const b=world.hAt(c,x+high*dx,z+high*dz)-high;
      if(b<0) {
        if(a<0) continue;
        high=low+(high-low)*a/(a-b);
      }
    }
    // A ramp can extend higher than a railing while its local surface
    // lies below it. Never undo an earlier, higher contact.
    stop=Math.max(stop,high);
  }
  return stop;
}

// Fade flakes, pollen and streaks in front of the focus range. The
// projection belongs to the active view, including scopes and replays.
function fadeWeather(shader) {
  const varying='varying float weatherAlpha;\n';
  shader.vertexShader=varying+shader.vertexShader;
  shader.fragmentShader=varying+shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    diffuseColor.a *= weatherAlpha;
  `);
}

function streakShader(shader) {
  fadeWeather(shader);
  shader.vertexShader='attribute float rise;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    vec3 drift = rise * vec3(${dx},1.,${dz});
    vec3 head = (modelViewMatrix * vec4(position-drift,1.)).xyz;
    vec3 delta = mat3(modelViewMatrix)*drift;
    float depth = max(.001,-head.z);
    float lens = max(projectionMatrix[0].x,projectionMatrix[1].y);
    // Trim from the tail only, along the recorded path. Solve for
    // the projected length even when the drop falls toward the eye.
    float slope = lens * length(delta.xy + delta.z*head.xy/depth);
    float visible = min(1.,.21*depth / max(.0001,slope+.21*delta.z));
    transformed -= drift * (1.-visible);
    float zoom = sqrt(max(1.,.9*projectionMatrix[1].y));
    weatherAlpha = smoothstep(.6,2.65,depth/zoom) * (rise>0. ? .34 : 1.32);
  `);
}

function softenMotes(material) {
  const viewport=new T.Vector4();
  const pixels={value:new T.Vector2()};
  material.onBeforeRender=renderer=>{
    renderer.getCurrentViewport(viewport);
    pixels.value.set(viewport.w*material.size*.5,Math.max(1,Math.min(viewport.z,viewport.w)*.018));
  };
  material.onBeforeCompile=shader=>{
    fadeWeather(shader);
    shader.uniforms.weatherPixels=pixels;
    shader.vertexShader='uniform vec2 weatherPixels;\n'+shader.vertexShader.replace('#include <fog_vertex>',`
      #include <fog_vertex>
      float depth=max(.001,-mvPosition.z);
      float zoom=sqrt(max(1.,.9*projectionMatrix[1].y));
      float diameter=weatherPixels.x * min(1.4,zoom)/depth;
      gl_PointSize=clamp(diameter,1.,weatherPixels.y);
      weatherAlpha=smoothstep(.78,3.2,depth/zoom)*min(1.,diameter*diameter);
    `);
  };
}

export class PierRain {
  constructor(scene,random) {
    this.phase=Float64Array.from({length:count},()=>random()*period);
    // Two slots per drop, for the falling streak and its last ripple.
    this.paths=new Float64Array(count*6);
    this.coords=new Float32Array(count*6);
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.BufferAttribute(this.coords,3).setUsage(T.DynamicDrawUsage));
    this.rise=new T.BufferAttribute(new Float32Array(count*2),1).setUsage(T.DynamicDrawUsage);
    geo.setAttribute('rise',this.rise);
    const streaks=this.streaks=new T.LineSegments(geo,new T.LineBasicMaterial({
      color:0x9cb8d4, transparent:true,opacity:.28,depthWrite:false,
    }));
    streaks.material.onBeforeCompile=streakShader;
    const circles=this.circles=new T.InstancedMesh(
      new T.RingGeometry(.81,1,16).rotateX(-Math.PI/2),
      new T.MeshBasicMaterial({color:0xb6e1ff,transparent:true,opacity:.34,depthWrite:false,
        blending:T.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-1}),poolSize);
    this.matrix=new T.Matrix4();
    this.tint=new T.Color();
    circles.instanceMatrix.setUsage(T.DynamicDrawUsage);
    circles.count=0;
    circles.frustumCulled=streaks.frustumCulled=false;
    circles.visible=streaks.visible=false;
    scene.add(streaks,circles);
  }

  invalidate() { this.world=null; }

  stop(index,x,z) {
    const a=this.paths;
    if(a[index]!==x || a[index+1]!==z) {
      a[index]=x;
      a[index+1]=z;
      a[index+2]=rainStop(this.world,x,z);
    }
    return a[index+2];
  }

  sample(time,camera,world,bounds,on) {
    const {streaks,circles,coords:a}=this;
    streaks.visible=on;
    circles.visible=false;
    circles.count=0;
    if(!on) return;
    if(this.world!==world) {
      this.paths.fill(NaN);
      this.world=world;
    }
    const {x:cx,z:cz}=camera;
    let k=0;
    for(let i=0;i<count;i++) {
      const t=time+this.phase[i],cycle=Math.floor(t/period),age=t-cycle*period;
      const id=2*(cycle*count+i),slot=6*i+3*(cycle&1);
      const x=wrap((unit(id)-.5)*2*reach,cx),z=wrap((unit(id+1)-.5)*2*reach,cz);
      const y=(period-age)*fall;
      const stop=this.stop(slot,x,z);
      if(y+tail>stop+.001) {
        const bottom=Math.max(y,stop+.001);
        // Only the tail moves. A drop touching a roof can be shorter
        // than a full streak, even at the far end of the map.
        this.rise.array[k/3+1]=y+tail-bottom;
        a[k++]=x+dx*bottom; a[k++]=bottom; a[k++]=z+dz*bottom;
        a[k++]=x+dx*(y+tail); a[k++]=y+tail; a[k++]=z+dz*(y+tail);
      }
      if(age>=duration || circles.count>=poolSize) continue;
      const px=wrap((unit(id-2*count)-.5)*2*reach,cx);
      const pz=wrap((unit(id-2*count+1)-.5)*2*reach,cz);
      if((px-cx)**2+(pz-cz)**2>=14**2 ||
         px<=bounds.minX || px>=bounds.maxX || pz<=bounds.minZ || pz>=bounds.maxZ ||
         this.stop(6*i+3*((cycle-1)&1),px,pz)>0) continue;
      const life=1-age/duration,r=.025+.13*(1-life*life);
      this.matrix.makeScale(r,1,r).setPosition(px,.014,pz);
      circles.setMatrixAt(circles.count,this.matrix);
      circles.setColorAt(circles.count++,this.tint.setScalar(life));
    }
    streaks.geometry.setDrawRange(0,k/3);
    streaks.geometry.attributes.position.needsUpdate=true;
    this.rise.needsUpdate=true;
    circles.visible=circles.count>0;
    if(circles.visible) {
      circles.instanceMatrix.needsUpdate=true;
      circles.instanceColor.needsUpdate=true;
    }
  }
}

// The snow and the pollen share a prevailing wind. Small lateral motions
// have different phases so nearby motes need not drift in lockstep.
export function airParticles(map,texture) {
  const winter=map.key==='summit', [w,d]=map.plan.bounds;
  const n=winter?2460:515;
  const seeds=new Uint32Array(n*2),phase=new Float32Array(n);
  for(let i=0;i<n;i++) {
    seeds[i*2]=map.rng()*4294967296;
    seeds[i*2+1]=map.rng()*4294967296;
    phase[i]=map.rng();
  }
  const positions=new Float32Array(3*n);
  // The drift stays within this narrow strip for a whole fall. Cache
  // just the intersecting roofs. Their actual height is still sampled
  // at the current point, including when a flake crosses a ramp edge.
  const paths=new Array(n);
  let previous;
  function path(i,cycle,world) {
    const p=paths[i]??={cycle:-1,cols:[]};
    if(cycle===p.cycle && world===previous) return p;
    p.cycle=cycle;
    p.x=(unit(seeds[2*i]+cycle)-.5)*w;
    p.z=(unit(seeds[2*i+1]+cycle)-.5)*d;
    const left=p.x-3.28,right=p.x+3.28,near=p.z-.34,far=p.z+.34;
    p.cols.length=0;
    for(const c of world._query(left,near,right,far)) {
      if(c.maxY>0 && c.minX<=right && c.maxX>=left && c.minZ<=far && c.maxZ>=near) p.cols.push(c);
    }
    return p;
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));
  geo.boundingSphere=new T.Sphere(new T.Vector3(0,9.5,0),Math.hypot(w/2+4,10,d/2+1));
  const weather=map.weather=new T.Points(geo,new T.PointsMaterial({
    size:winter?.11:.05,color:winter?0xe1f6ff:0xffe3a2,map:texture,opacity:.85,transparent:true,depthWrite:false
  }));
  softenMotes(weather.material);
  map.scene.add(weather);
  return (time,world,on)=>{
    weather.visible=on;
    if(!on) return;
    const drift=3*Math.sin(.29*time);
    let k=0;
    particle: for(let i=0;i<n;i++) {
      const age=phase[i]+time*(winter?1.4+(i%7)*.19:.38)/19;
      const cycle=Math.floor(age),y=Math.fround(19*(1+cycle-age));
      const wobble=phase[i]*6.28+time*(.73+.13*(i%5));
      const p=path(i,cycle,world);
      const x=Math.fround(p.x+drift+.27*Math.sin(wobble));
      const z=Math.fround(p.z+.33*Math.cos(wobble));
      for(const c of p.cols) {
        if(!c.noRay && y<c.maxY && x>=c.minX && x<=c.maxX && z>=c.minZ && z<=c.maxZ &&
           y<world.hAt(c,x,z)) continue particle;
      }
      positions[k++]=x;positions[k++]=y;positions[k++]=z;
    }
    previous=world;
    geo.setDrawRange(0,k/3);
    geo.attributes.position.needsUpdate=true;
  };
}
