import { Quaternion, Vector3, MathUtils } from 'three';
import { bendLeg } from './gait.js';

// Record the static support, not another complete pose. Store box heights
// by value so a collapsing prop cannot change a previously recorded step.
export function watchFeet(slots,actor,rig,nodes,start) {
  const gait=rig.gait;
  if(!gait?.body) return;
  const boots=gait.legs.map(leg=>nodes.indexOf(leg.boot,start));
  if(boots.every(i=>i>=0)) slots.push({actor,gait,boots,start});
}

export function recordFeet(slots,frame) {
  if(!slots.length) { frame.feet=null;return; }
  const poses=frame.feet??=[];
  poses.length=slots.length;
  for(let i=0;i<slots.length;i++) {
    const slot=slots[i],{actor,gait,boots,start}=slot;
    const {surface,nextRamp}=gait;
    if(actor.alive===false || actor.active===false || !gait.body.onGround || surface==null) {
      poses[i]=null;
      continue;
    }
    if(slot.last?.surface!==surface || slot.last?.nextRamp!==nextRamp)
      slot.last={surface,nextRamp,boots,start};
    poses[i]=slot.last;
  }
}

const corners=[[-.076,-.183],[.076,-.183],[.076,.096],[-.076,.096]];
const points=corners.map(()=>new Vector3());
const turn=new Quaternion(),axis=new Vector3(1,0,0);
const angle=q=>2*Math.atan2(q.x,q.w);

function height(c,u) {
  const start=c.axis===0?c.minX:c.minZ,end=c.axis===0?c.maxX:c.maxZ;
  return c.yLow+MathUtils.clamp((c.dir>0?u-start:end-u)/(end-start),0,1)*(c.yHigh-c.yLow);
}

// On planar ground the deepest point is a corner. At the top edge of
// a ramp it can also be halfway along the sole, over the break in grade.
function penetration(boot,{surface,nextRamp}) {
  boot.updateWorldMatrix(true,false);
  let depth=0;
  for(let i=0;i<4;i++) {
    const p=points[i].set(corners[i][0],-.15,corners[i][1]).applyMatrix4(boot.matrixWorld);
    if(typeof surface==='number') depth=Math.max(depth,surface-p.y);
  }
  if(typeof surface==='number') return depth;
  const key=surface.axis===0?'x':'z';
  const crest=surface.dir>0 ? (surface.axis===0?surface.maxX:surface.maxZ)
    : (surface.axis===0?surface.minX:surface.minZ);
  for(let i=0;i<4;i++) {
    const p=points[i],q=points[(i+1)%4];
    let h=height(surface,p[key]);
    if(nextRamp) h+=height(nextRamp,p[key])-nextRamp.yLow;
    depth=Math.max(depth,h-p.y);
    if((p[key]-crest)*(q[key]-crest)<0) {
      const y=MathUtils.lerp(p.y,q.y,(crest-p[key])/(q[key]-p[key]));
      depth=Math.max(depth,surface.yHigh-y);
    }
  }
  return depth;
}

// Spherical interpolation can move the sole through an incline. Bend the
// leg about its existing hip, keeping boot orientation and aim untouched.
function lift(boot,depth) {
  const lower=boot.parent,upper=lower.parent;
  const a=angle(upper.quaternion),b=a+angle(lower.quaternion);
  const thigh=-lower.position.y,shin=-boot.position.y;
  const forward=thigh*Math.sin(a)+shin*Math.sin(b);
  const down=thigh*Math.cos(a)+shin*Math.cos(b);
  const e=upper.matrixWorld.elements;
  const scale=Math.hypot(e[4],e[5],e[6]);
  const next=bendLeg(upper,lower,forward,down-depth/scale);
  boot.quaternion.premultiply(turn.setFromAxisAngle(axis,b-next));
}

export function replayFeet(nodes,a,b) {
  for(let i=0;i<a.feet.length;i++) {
    const prev=a.feet[i],next=b.feet[i];
    if(!prev || !next || prev.boots!==next.boots) continue;
    if(b.cuts?.some(r=>r.start<=prev.start && prev.start<r.end)) continue;
    const floor=prev.nextRamp ? prev : next.nextRamp || typeof prev.surface==='number' ? next : prev;
    if(typeof floor.surface==='number' && prev.surface!==next.surface) continue;
    for(const index of prev.boots) {
      const boot=nodes[index];
      if(!boot?.parent?.parent) continue;
      const depth=penetration(boot,floor);
      if(depth>.001 && depth<.18) lift(boot,depth);
    }
  }
}
