import * as T from 'three';

// In the shared metre-scale rig the outsole extends from -183 to +95 mm
// along Z, with the pivot 150 mm above its base. Paint one left sole and
// mirror the arch for the right foot. Mipmaps keep the tread quiet at range.
let sole;
function pattern() {
  if(sole) return sole;
  const width=96,height=160, data=new Uint8Array(width*height*4);
  for(let row=0,k=0;row<height;row++) for(let col=0;col<width;col++,k+=4) {
    const x=(col+.5)/width*2-1, y=(row+.5)/height*2-1;
    const arch=Math.exp(-((y+.16)**2)/.042);
    const half=.81+.05*y-.18*arch;
    const u=(x+.12*arch-.047*y)/half;
    const d=Math.abs(u)**4+(y/.875)**6;
    if(d>1.25) continue;
    const rim=d>.83;
    const block=(y+.16*Math.abs(x))*6.4+6;
    const groove=block-Math.floor(block)<.25 || Math.abs(x)<.045 || Math.abs(y+.28)<.07;
    const grain=Math.sin(177*row+73*col)*.052;
    data[k]=rim?255:groove?103:12;
    data[k+3]=255*Math.min(1,Math.max(0,(1.25-d)*4))*(.86+grain);
  }
  sole=new T.DataTexture(data,width,height);
  sole.generateMipmaps=true;
  sole.minFilter=T.LinearMipmapLinearFilter;
  sole.magFilter=T.LinearFilter;
  sole.needsUpdate=true;
  return sole;
}

const vertexShader=`
  #include <fog_pars_vertex>
  attribute vec4 stepData;
  varying vec2 point;
  varying vec4 mark;
  void main(){
    mark=stepData;
    float span=mark.w>0. ? .92 : .34;
    point=vec2(position.x,-position.z)*span;
    vec4 mvPosition=modelViewMatrix*instanceMatrix*vec4(position*span,1.);
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }`;
const fragmentShader=`
  #include <fog_pars_fragment>
  uniform sampler2D sole;
  uniform float now;
  uniform bool still;
  varying vec2 point;
  varying vec4 mark;
  void main(){
    float age=max(0.,now-mark.x);
    float strength=abs(mark.z);
    bool snow=mark.y>5.;
    bool wet=mark.w>0.;
    vec2 uv=point*vec2(sign(mark.z)/.19,1./.32)+.5;
    vec4 ink=texture2D(sole,uv);
    float fade=1.-smoothstep(.42*mark.y,mark.y,age);
    vec3 low=snow?vec3(.035,.073,.13):wet?vec3(.003,.012,.022):vec3(.084,.045,.021);
    vec3 high=snow?vec3(.8,.93,1.):wet?vec3(.18,.34,.48):vec3(.64,.41,.21);
    vec3 color=mix(low,high,ink.r);
    float alpha=ink.a*fade*strength*(snow?.8:wet?.69:.46);
    if(wet && !still && age<.48) {
      float t=age/.48;
      float radius=mark.w*(t*(2.-t));
      float dist=length(point*vec2(1.06,.98));
      float width=max(.011,fwidth(dist));
      float wave=1.-smoothstep(width*.28,width,abs(dist-radius));
      wave+=.47*(1.-smoothstep(width*.28,width,abs(dist-radius*.69)));
      float sheen=clamp(wave*(1.-t)*strength*.62,0.,1.);
      color=mix(color,vec3(.39,.73,1.),min(1.,sheen*3.));
      alpha=max(alpha,sheen);
    }
    if(alpha<.008) discard;
    gl_FragColor=vec4(color,alpha);
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

// Ground is planar at y=0 at all three sites. Reserve the whole sole,
// including the heel. Narrow spaces may admit a print but not a full ripple.
export function outdoorRoom(map,x,z) {
  const a=map.bounds;
  let room=Math.min(.42,x-a.minX,a.maxX-x,z-a.minZ,a.maxZ-z);
  for(const c of map.world._query(x-.42,z-.42,x+.42,z+.42)) {
    if(c.ground || c.noRay || c.maxY<=.01) continue;
    const dx=Math.max(0,c.minX-x,x-c.maxX),dz=Math.max(0,c.minZ-z,z-c.maxZ);
    room=Math.min(room,Math.hypot(dx,dz));
  }
  return room;
}

const centre=new T.Vector3(), matrix=new T.Matrix4();
const life={pier:2.2,souk:3.4,summit:6.5};
// Match the tape's time tolerance at both ends of a stamp. A sum of
// short simulation steps and a scrub to the same frame can differ by ulps.
const expired=(mark,time)=>time+1e-7>=mark.time+mark.life;

export class Footprints {
  constructor(scene,motion) {
    this.scene=scene;
    this.motion=motion;
    this.capacity=192;
    this.marks=[];
    this.reset();
  }

  reset() {
    this.steps=new WeakMap();
    this.marks.length=0;
    this.tail=null;
    if(this.mesh) { this.mesh.visible=false; this.mesh.count=0; }
  }

  // Sample only once, after the final contact pose of a simulation step.
  // Hit tests and replay capture can request that pose again with dt=0.
  follow(g,gait,phase) {
    const b=gait.body, phaseNow=phase/Math.PI;
    let last=this.steps.get(gait);
    if(!last) {
      last={phase:0,time:-1,landing:false};
      this.steps.set(gait,last);
    }
    // The sole plants at the start of the stance in forward motion,
    // and at its other end when the walk cycle runs backwards.
    const backward=phaseNow<last.phase, offset=backward ? gait.legs[0].stance : 0;
    const step=Math.floor(phaseNow-offset), prev=Math.floor(last.phase-offset);
    const plant=Math.max(step,prev);
    const landed=b.landed>3 && !last.landing;
    last.phase=phaseNow;
    last.landing=b.landed>3;
    // Accelerating shortens the stance. Its moving boundary can pass
    // the same boot twice even though the stride never changed direction.
    if(!landed && (Math.abs(step-prev)!==1 || g.time-last.time<.11 ||
        (last.plant===plant && last.backward===backward))) return;
    if(!b.onGround || !b.groundCol?.ground || Math.abs(b.pos.y)>.02 ||
       b.pos.distanceToSquared(g.player.body.pos)>32*32) return;
    last.time=g.time;
    last.plant=plant;
    last.backward=backward;
    const foot=plant&1;
    const intensity=landed ? Math.min(1,.74+b.landed*.025) : Math.min(.87,.57+Math.hypot(b.vel.x,b.vel.z)*.044);
    for(let i=0;i<2;i++) {
      if(!landed && foot!==i) continue;
      const boot=gait.legs[i].boot;
      boot.localToWorld(centre.set(0,-.15,-.044));
      if(Math.abs(centre.y)>.025) continue;
      const {x,z}=centre, room=outdoorRoom(g.map,x,z);
      if(room<.17) continue;
      const e=boot.matrixWorld.elements;
      const yaw=Math.atan2(e[8],e[10]);
      const ripple=g.map.key==='pier' ? Math.min(room-.025,.37*intensity) : 0;
      const mark={x,z,yaw,time:g.time,life:life[g.map.key],weight:i?-intensity:intensity,ripple};
      if(this.marks.length===this.capacity) this.marks.shift();
      this.marks.push(mark);
      this.onMark?.(mark);
    }
  }

  update(g) {
    const p=g.player;
    if(p.alive) this.follow(g,p.avatar.rig.gait,p.avatar.phase);
    for(const e of g.enemies.list) if(e.alive) this.follow(g,e.rig.gait,e.walk);
    for(const e of g.signal.allies) if(e.alive) this.follow(g,e.rig.gait,e.walk);
    if(g.rescueMode) for(const who of g.rescue.people)
      if(who.follow && !who.safe) this.follow(g,who.actor.gait,who.travel);
    this.draw(g.time);
  }

  build() {
    const geometry=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2);
    const steps=new T.InstancedBufferAttribute(new Float32Array(this.capacity*4),4);
    steps.setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('stepData',steps);
    const material=new T.ShaderMaterial({
      vertexShader,fragmentShader,transparent:true,depthWrite:false,toneMapped:false,fog:true,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
      uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),
        sole:{value:pattern()},now:{value:0},still:{value:false}},
    });
    const mesh=this.mesh=new T.InstancedMesh(geometry,material,this.capacity);
    mesh.frustumCulled=false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.visible=false;
    mesh.count=0;
    this.scene.add(mesh);
  }

  draw(time) {
    const a=this.marks;
    while(a.length && expired(a[0],time)) a.shift();
    if(!a.length) {
      if(this.mesh) { this.mesh.visible=false;this.mesh.count=0; }
      return;
    }
    if(!this.mesh) this.build();
    const mesh=this.mesh,u=mesh.material.uniforms;
    u.now.value=time;
    u.still.value=this.motion.matches;
    mesh.visible=true;
    if(mesh.count===a.length && this.tail===a.at(-1)) return;
    this.tail=a.at(-1);
    mesh.count=a.length;
    const steps=mesh.geometry.attributes.stepData;
    for(let i=0;i<a.length;i++) {
      const m=a[i];
      mesh.setMatrixAt(i,matrix.makeRotationY(m.yaw).setPosition(m.x,.006,m.z));
      steps.setXYZW(i,m.time,m.life,m.weight,m.ripple);
    }
    steps.needsUpdate=mesh.instanceMatrix.needsUpdate=true;
  }

  copyTo(scene) {
    return new Footprints(scene,this.motion);
  }

  seek(history,time) {
    let lo=0,hi=history.length;
    while(lo<hi) {
      const mid=(lo+hi)>>1;
      if(history[mid].time<=time+1e-7) lo=mid+1;
      else hi=mid;
    }
    const a=this.marks;
    a.length=0;
    for(let i=Math.max(0,lo-this.capacity);i<lo;i++) {
      const m=history[i].poly;
      if(!expired(m,time)) a.push(m);
    }
    this.draw(time);
  }

  dispose() {
    if(!this.mesh) return;
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
