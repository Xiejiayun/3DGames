import * as T from 'three';

// Both the world launch and the hand use the same eye-relative offset.
// The vertical drop is world space, even when the player looks up.
export const THROW={
  reach:.55,side:.2,clearance:.13,scale:1.3,switchAt:.034,release:.14,returnAt:.28,ready:.36,
  drop:.1,speed:19,lift:3.4,
  soft:{drop:.22,speed:11,lift:2},
};

const smooth=T.MathUtils.smoothstep;
const target=new T.Vector3(), grip=new T.Vector3();

// Leave room for the lid and fingers until release. Sweep in short
// segments so the grip cannot step through a thin rail and end up clear
// on the far side. Keep the normal launch unchanged out in the open.
export function clearReach(world,probe,eye,x,y,z,dx,dy,dz,length) {
  const radius=THROW.clearance, half=length*.5;
  if(!world.sphereContact(x+dx*half,y+dy*half,z+dz*half,half+radius,probe) &&
     world.lineClear(eye.x,eye.y,eye.z,x+dx*length,y+dy*length,z+dz*length,null,probe)) return length;
  const blocked=t=>{
    const px=x+dx*t, py=y+dy*t, pz=z+dz*t;
    return world.sphereContact(px,py,pz,radius,probe) ||
      !world.lineClear(eye.x,eye.y,eye.z,px,py,pz,null,probe);
  };
  const count=Math.ceil(2*length/radius);
  let low=0;
  for(let i=1;i<=count;i++) {
    let high=length*i/count;
    if(blocked(high)) {
      for(let j=0;j<7;j++) {
        const mid=(low+high)*.5;
        if(blocked(mid)) high=mid;
        else low=mid;
      }
      return low;
    }
    low=high;
  }
  return length;
}

// Split the already sculpted glove only for the grenade grip. Convert
// each piece out of its authored pose into the local frame of its joint.
export function attachDigits(hand,kit,joints) {
  let link,previous;
  for(const {index,part,bind,parts,mat,openBy} of joints) {
    const inv=bind.clone().invert();
    const mesh=kit.mesh(parts.map(p=>({...p,m:p.m.clone().premultiply(inv)})),mat);
    const local=part ? previous.clone().invert().multiply(bind) : bind;
    mesh.applyMatrix4(local);
    const spread=part===0 ? (index===4 ? .45 : (1.5-index)*.055) : 0;
    const delta=new T.Quaternion().setFromEuler(new T.Euler(openBy,spread,0));
    mesh.userData.extension=mesh.quaternion.clone().multiply(delta).toArray();
    (part?link:hand).add(mesh);
    link=mesh;
    previous=bind;
  }
}

export function bindDigits(model,hand) {
  model.digits=[];
  hand.traverse(node=>{
    if(node.userData.extension) model.digits.push({
      node,closed:node.quaternion.clone(),open:new T.Quaternion().fromArray(node.userData.extension)
    });
  });
}

function openHand(m,amount,held) {
  for(const mesh of m.item) mesh.visible=held;
  for(const {node,closed,open} of m.digits) node.quaternion.slerpQuaternions(closed,open,amount);
}

export function resetThrow(m) {
  openHand(m,0,true);
  m.group.scale.setScalar(1);
}

export function poseThrow(g,m,time,quick,held,soft=false) {
  const {release,returnAt}=THROW, hand=m.group;
  const still=g.reduceMotion.matches;
  const lift=quick ? 1-smooth(time,0,.075) : 0;
  const wind=still ? 0 : (soft ? .62 : 1)*Math.sin(Math.PI*Math.min(1,time/release));
  const reach=smooth(time,.04,release);
  const lower=g.weapons.released ? 0 : smooth(time,release+.024,returnAt);
  const open=smooth(time,release-.018,release+.044);
  const path=g.weapons.throwPath(soft);
  target.copy(path).applyMatrix4(g.camera.matrixWorldInverse);
  const ratio=g.camera.projectionMatrix.elements[5]/g.vmCamera.projectionMatrix.elements[5];
  // With a ceiling just overhead the release can be outside the
  // frustum. Keep the retreating glove finite as it leaves the screen.
  const depth=Math.max(.08,-target.z);
  const z=T.MathUtils.clamp(depth/(THROW.scale*ratio),.36,.54);
  const k=ratio*z/depth;
  // Convert the release point and apparent size between the world and
  // viewmodel cameras. Start drawing the projectile on the release frame.
  target.set(k*target.x,k*target.y,-z);
  hand.scale.setScalar(T.MathUtils.lerp(1,T.MathUtils.clamp(k*THROW.scale,.78,1.16),reach));
  hand.rotation.set(-.12*wind+(soft ? -.14 : .33)*reach-.7*lower,.05-.24*reach,.21*wind-(soft ? .12 : .36)*reach);
  grip.copy(m.center).multiply(hand.scale).applyQuaternion(hand.quaternion);
  hand.position.set(.19+.036*wind,-.14-(soft ? .095 : .024)*wind,-.4+.05*wind)
    .lerp(target,reach).sub(grip);
  hand.position.y-=.29*lift+.4*lower;
  hand.position.x+=.07*lift+.14*lower;
  hand.position.z+=.13*lower;
  if(!quick && time<.07 && m.restPosition) {
    const rest=1-smooth(time,0,.07);
    hand.position.lerp(m.restPosition,rest);
    hand.quaternion.slerp(m.restRotation,rest);
  }
  openHand(m,open,held);
}
