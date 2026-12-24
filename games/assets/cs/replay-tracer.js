import { BufferAttribute, CylinderGeometry, MeshBasicMaterial, AdditiveBlending, Vector4 } from 'three';
import { MUZZLE_TIME } from './combat-lights.js';

// The narrow end trails behind the shot. Shade the rings along the
// local +Z axis, so the same mesh also reads across a chase camera.
export function tracerGeometry() {
  const shape=new CylinderGeometry(.5,.12,1,6,3).rotateX(Math.PI/2);
  const pos=shape.attributes.position;
  const color=new BufferAttribute(new Float32Array(pos.count*3),3);
  for(let i=0;i<pos.count;i++) {
    const t=pos.getZ(i)+.5, brightness=.03+.97*t*t;
    color.setXYZ(i,brightness,brightness,brightness);
  }
  shape.setAttribute('color',color);
  return shape;
}

const viewport=new Vector4();

export function tracerMaterial() {
  const material=new MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
    blending:AdditiveBlending,fog:false});
  // A close muzzle can fill the scope, while a distant trail can fit
  // between pixel centers. Adjust each ring in the active viewport.
  // A widened subpixel tip gets dimmer to conserve its light.
  const pixel={value:0};
  material.onBeforeRender=renderer=>{
    pixel.value=2/Math.max(1,renderer.getCurrentViewport(viewport).w);
  };
  material.onBeforeCompile=shader=>{
    shader.uniforms.tracerPixel=pixel;
    shader.vertexShader='uniform float tracerPixel;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      if (isPerspectiveMatrix(projectionMatrix)) {
        float depth = -(modelViewMatrix[3].z + modelViewMatrix[2].z * position.z);
        float unit = max(0.,depth) / projectionMatrix[1].y;
        float width = max(.000001,length(modelViewMatrix[0].xyz));
        float lower = 1.8 * tracerPixel * unit;
        float upper = max(lower,.013 * unit);
        transformed.xy *= clamp(width,lower,upper) / width;
        float coverage = width / max(width,lower);
        vColor.rgb *= coverage * coverage;
      }
    `);
  };
  return material;
}

// Short shots last at least two 30 Hz frames. A shot through cover uses
// the full distance to set a single speed on both sides of the obstacle.
const tracerSpeed=distance=>Math.min(340,(distance+8.5)/.075);

export function tracerHead(length,travel,age,pathLength=0) {
  return 2.5+age*tracerSpeed(pathLength || length+travel)-travel;
}

// Cover a full 420 m shot, its tail and the audio scheduler's 150 ms
// catch-up. A close muzzle flash can outlast a short trace by one tick.
export const TRACER_WINDOW=1.5;
export function crossesCut(line,time) {
  const age=time-line.time;
  if(line.kind!=='line' || age<0 || age>TRACER_WINDOW) return false;
  if(age<MUZZLE_TIME) return true;
  const {ax,ay,az,bx,by,bz,travel=0}=line;
  const length=Math.hypot(bx-ax,by-ay,bz-az);
  return tracerHead(length,travel,age,line.pathLength)<length+11;
}

// Return the portion between the muzzle (or exit) and the impact. A
// future exit remains active while its mesh is hidden. Reuse the result
// for both the live pool and the replay, including backwards seeks.
export function tracerSpan(out,length,travel,age,pathLength=0,drawLength=length) {
  const head=tracerHead(length,travel,age,pathLength);
  const tip=Math.min(length,head),tail=Math.max(0,head-11);
  // Alternate camera barrels are offset from the viewmodel. Remap the
  // visible segment, keeping its time of contact in the recorded world.
  const scale=length>0 ? drawLength/length : 0;
  out.span=Math.max(0,tip-tail)*scale;
  out.mid=Math.max(0,Math.min(length,(tip+tail)/2))*scale;
  out.opacity=.9*Math.max(0,Math.min(1,(length+11-head)/11))*Math.min(1,(length+travel)/1.5);
  return tail<length-1e-7;
}

export function sizeTracer(mesh,segment,width,still) {
  const w=Math.min(width,segment.span);
  mesh.scale.set(w,w,segment.span);
  mesh.material.opacity=segment.opacity*(still ? .4 : 1);
}

export function tracerArrival(distance,end) {
  return Math.max(0,distance-2.5)/tracerSpeed(end);
}

export function tracerContact(muzzle,x,y,z,pathLength=0) {
  const length=Math.hypot(x-muzzle.x,y-muzzle.y,z-muzzle.z);
  return tracerArrival(length,pathLength || length);
}

// Track only an opponent's miss. Compare the tip and the listener's
// projection along the barrel-to-impact segment. The two move linearly
// over this step, so their signed distances give the exact crossing time.
export function trackPass(t,sound,time) {
  const ear=sound.listener;
  const along=(ear.x-t.ox)*t.dx+(ear.y-t.oy)*t.dy+(ear.z-t.oz)*t.dz;
  const left=along-tracerHead(t.len,0,time-t.born);
  const last=t.ear??={};
  if(left>1e-7) {
    last.left=left;last.time=time;
    last.x=ear.x;last.y=ear.y;last.z=ear.z;last.yaw=ear.yaw;
    return true;
  }
  let listener=ear,lag=0;
  if(time>t.born && last.left>0 && last.time>=t.born) {
    const before=Math.max(0,-left)/(last.left-left);
    lag=before*(time-last.time);
    last.x=ear.x+(last.x-ear.x)*before;
    last.y=ear.y+(last.y-ear.y)*before;
    last.z=ear.z+(last.z-ear.z)*before;
    const turn=last.yaw-ear.yaw;
    last.yaw=ear.yaw+Math.atan2(Math.sin(turn),Math.cos(turn))*before;
    listener=last;
  }
  sound.flyby(t.ox,t.oy,t.oz,t.dx,t.dy,t.dz,t.len,listener,t.event,lag);
  return false;
}

// Following a body or a grenade changes the ear position. Check only the
// open segment crossed since the preceding playback sample, never an
// extension beyond impact or the part inside a penetrated surface.
export function passingPoint(acoustics,ear,line,from,time) {
  const {ax,ay,az,bx,by,bz,barrel,travel=0}=line;
  const x=barrel?.x??ax, y=barrel?.y??ay, z=barrel?.z??az;
  const dx=bx-x,dy=by-y,dz=bz-z,len=Math.hypot(dx,dy,dz);
  if(len<.01 || (!travel && Math.hypot(ear.x-x,ear.y-y,ear.z-z)<1.4)) return null;
  const recorded=barrel ? Math.hypot(bx-ax,by-ay,bz-az) : len;
  if(recorded<.01) return null;
  const before=from<line.time ? 0 : tracerHead(recorded,travel,from-line.time,line.pathLength);
  const head=tracerHead(recorded,travel,time-line.time,line.pathLength);
  if(before>=recorded || head<=0) return null;
  const p=acoustics.nearMiss(ear,x,y,z,dx/len,dy/len,dz/len,len);
  if(!p) return null;
  const along=Math.hypot(p.x-x,p.y-y,p.z-z)*recorded/len;
  return before<along && along<=head ? p : null;
}
