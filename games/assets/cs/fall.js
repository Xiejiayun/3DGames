import * as T from 'three';

const {lerp,smoothstep,clamp}=T.MathUtils;
const up=new T.Vector3(0,1,0), spin=new T.Vector3(0,0,1);
const probe=new T.Vector3(), local=new T.Quaternion(), frame=new T.Quaternion();
const rotation=(x=0,y=0,z=0)=>new T.Quaternion().setFromEuler(new T.Euler(x,y,z,'YXZ'));
const brake=.14, impact=.55;

// Integrate the slide over the part of this frame before the boots stop.
// Continue vertical physics for falls off ledges and collapsing drums.
export function slideBody(world,body,time,dt) {
  const v=body.vel, length=clamp(brake-time+dt,0,dt), drag=Math.exp(-6*length);
  const x=v.x,z=v.z, speed=dt ? -Math.expm1(-6*length)/(6*dt) : 1;
  v.x=x*speed; v.z=z*speed;
  world.moveBody(body,dt);
  v.x=time>=brake || body.hitX ? 0 : x*drag;
  v.z=time>=brake || body.hitZ ? 0 : z*drag;
}

// Local joint rotations at rest. The pack takes the load on the back,
// the elbow and forearm take it on the front. Swing the muzzle clear of
// the face using the shoulder axis before pitching the whole body down.
const back={
  height:.292, spine:rotation(), head:rotation(.69,.21),
  arms:rotation(-.81,.68,.53),
  legs:[[.17,-.89,.29],[-.115,-.25,.16]],
};
const front={
  height:.25, spine:rotation(.016), head:rotation(-.63,.58),
  arms:rotation(1.52,-.12,.16).premultiply(new T.Quaternion().setFromAxisAngle(spin,-.97)),
  legs:[[.19,-.135,-.42],[.223,-.18,-.52]],
};
const turns=[0,1,-1,2,-2,3,-3,4,-4].map(i=>i*Math.PI/8);

function space(world,origin,q,scale,sign,grade) {
  const test=(x,z,r,support=true)=>{
    probe.set(x*scale.x,0,z*sign*scale.y).applyQuaternion(q).add(origin);
    const {x:px,y,z:pz}=probe;
    if(!world.bodyFree(px,y+grade*r+.012,pz,r,.7)) return 10;
    if(support && world.groundAt(px,pz,.018,y+.06)<y-.08) return 1;
    return 0;
  };
  let cost=0;
  for(let i=0;i<=6;i++) {
    const radius=i===4 || i===5 ? .31 : .25;
    cost+=test(0,i*.27,radius*scale.x);
  }
  // Extra clearance for the elbows and a rifle across the ground.
  cost+=test(.31,1.38,.17,false);
  if(sign<0) cost+=test(.58,1.7,.2,false)+test(.87,1.9,.21,false);
  else cost+=test(-.25,.86,.14,false);
  return cost;
}

// Project a lower leg or boot onto the support plane in mesh space.
// During a kneeling fall the shin can be lower than either foot.
function clearance(mesh,n,origin) {
  mesh.updateWorldMatrix(true,false);
  const e=mesh.matrixWorld.elements,p=mesh.geometry.attributes.position;
  const x=n.x*e[0]+n.y*e[1]+n.z*e[2];
  const y=n.x*e[4]+n.y*e[5]+n.z*e[6];
  const z=n.x*e[8]+n.y*e[9]+n.z*e[10];
  let low=Infinity;
  for(let i=0;i<p.count;i++) low=Math.min(low,x*p.getX(i)+y*p.getY(i)+z*p.getZ(i));
  return low+n.x*(e[12]-origin.x)+n.y*(e[13]-origin.y)+n.z*(e[14]-origin.z);
}

export class FallPose {
  constructor(yaw,dx=0,dz=0) {
    this.yaw=yaw;
    this.sign=dx*Math.sin(yaw)+dz*Math.cos(yaw)<-.2 ? -1 : 1;
  }

  place(rig,world) {
    const {pos,groundCol}=rig.gait.body, size=rig.root.scale;
    const origin=this.origin=pos.clone();
    let floor=groundCol;
    // A movement cylinder may be touching a thin railing at its edge.
    // Use the broader support below the centre when one is within reach.
    if(floor && Math.min(floor.maxX-floor.minX,floor.maxZ-floor.minZ)<.45) {
      const y=world.groundAt(pos.x,pos.z,.012,pos.y-.01);
      if(y>pos.y-1.25) floor=world._gcol;
    }
    let dx=0,dz=0;
    if(floor) {
      // Movement takes the uphill edge of the cylinder. Use the actual
      // supporting plane through its centre, including roofs over tunnels.
      if(floor.kind===1) {
        const rise=floor.dir*(floor.yHigh-floor.yLow);
        if(floor.axis===0) dx=rise/(floor.maxX-floor.minX);
        else dz=rise/(floor.maxZ-floor.minZ);
      }
      if(floor.kind===1 || world.groundAt(pos.x,pos.z,.01,pos.y+.01)<pos.y-.35) {
        // Keep both heels on this face at the flat-to-slope transition.
        const mx=Math.min(.33,(floor.maxX-floor.minX)/2);
        const mz=Math.min(.33,(floor.maxZ-floor.minZ)/2);
        origin.x=clamp(pos.x,floor.minX+mx,floor.maxX-mx);
        origin.z=clamp(pos.z,floor.minZ+mz,floor.maxZ-mz);
      }
      origin.y=world.hAt(floor,origin.x,origin.z);
    }
    const normal=this.normal=new T.Vector3(-dx,1,-dz).normalize();
    const slope=new T.Quaternion().setFromUnitVectors(up,normal);
    this.end=new T.Quaternion();
    let best=Infinity;
    const preferred=this.sign;
    for(const sign of [preferred,-preferred]) {
      for(const turn of turns) {
        const turnCost=Math.abs(turn)+(sign===preferred ? 0 : 1);
        if(turnCost>=best) break;
        frame.copy(slope).multiply(local.setFromAxisAngle(up,this.yaw+turn));
        const cost=turnCost+4*space(world,origin,frame,size,sign,Math.abs(dx)+Math.abs(dz));
        if(cost<best) {
          best=cost;
          this.end.copy(frame);
          this.sign=sign;
        }
      }
      if(!best) break;
    }
    this.rest=this.sign>0 ? back : front;
    this.height=this.rest.height*size.z/normal.y;
    this.floor=groundCol;
    this.surfaceHeight=groundCol?.maxY;
  }

  // Start from this frame's articulated pose, never last frame's blend.
  // Only the display rig turns to find room. The collision body and
  // camera keep the position and heading used by play and the replay.
  apply(rig,world,time) {
    const {root,hips,spine,arms,head,lids,gait}=rig, {body,shadow}=gait;
    if(shadow) shadow.visible=false;
    if(lids) lids.visible=false;
    if(!body.onGround && this.landed) {
      // If a drum gives way, keep the settled pose through the drop.
      this.origin.copy(body.pos);
      this.floor=null;
    } else if(time<brake || !body.onGround) {
      const kick=Math.sin(Math.PI*clamp(time/brake,0,1))*this.sign;
      spine.rotation.x+=.13*kick;
      head.rotation.x+=.1*kick;
      if(!body.onGround) this.airborne=true;
      this.origin=null;
      return false;
    } else if(!this.origin || this.floor!==body.groundCol || this.surfaceHeight!==body.groundCol?.maxY) {
      this.place(rig,world);
      this.start=this.airborne && !this.landed ? time : brake;
    }
    const t=clamp((time-this.start)/(impact-brake),0,1);
    const k=smoothstep(t,0,1), flex=4*k*(1-k), {rest,sign}=this;
    const turn=smoothstep(t,0,.53);
    root.quaternion.setFromAxisAngle(up,this.yaw).slerp(this.end,turn);
    root.rotateX(sign*Math.PI*.5*k);
    root.position.lerp(this.origin,k);
    root.position.y+=this.height*k;
    hips.position.y=lerp(hips.position.y,.92,k)-.1*flex;
    hips.position.x*=1-k;
    hips.position.z*=1-k;
    hips.rotation.y*=1-k;
    for(const [i,leg] of gait.legs.entries()) {
      const [thigh,shin,ankle]=rest.legs[i];
      leg.upper.rotation.set(lerp(leg.upper.rotation.x,thigh,k)+.35*flex,0,(i?.095:-.075)*k);
      leg.lower.rotation.x=lerp(leg.lower.rotation.x,shin,k)-.7*flex;
      leg.boot.rotation.x=lerp(leg.boot.rotation.x,ankle,k)+.35*flex;
      leg.boot.rotation.z*=1-k;
    }
    spine.position.y=lerp(spine.position.y,.1,k);
    spine.quaternion.slerp(rest.spine,k);
    head.quaternion.slerp(rest.head,k);
    arms.position.z*=1-k;
    const reach=smoothstep(t,0,.9);
    arms.quaternion.slerp(rest.arms,reach);
    // The off hand has its own grip on a pistol, knife or throwable.
    // Release it towards the bracing pose as the shoulders turn over.
    if(rig.support.rest) rig.support.pose(0,reach);
    if(t<1) {
      let gap=Infinity;
      for(const leg of gait.legs) {
        gap=Math.min(gap,clearance(leg.boot.children[0],this.normal,this.origin),
          clearance(leg.lower.children[0],this.normal,this.origin));
      }
      root.position.y+=Math.max(-.05*flex,(.002-gap)/this.normal.y);
      return false;
    }
    if(shadow && body.onGround) {
      shadow.visible=true;
      shadow.rotation.set(sign>0 ? Math.PI : 0,0,0);
      shadow.scale.set(.74,1.62,1);
      shadow.position.set(0,.94,sign*(rest.height-.014));
    }
    if(this.landed) return false;
    this.landed=true;
    return true;
  }
}
