import * as T from 'three';

// Magazine release, seating and the action. Keep the same beats for a
// sidearm, the player's rifles and the patrol reload.
export const RELOAD_BEATS=[.15,.56,.78];
const [release,insert,action]=RELOAD_BEATS;

// Palm contacts are in the weapon's local coordinates. Each grip is
// below the housing, on the side that faces down when the receiver rolls.
const grips={
  m4:    {contact:new T.Vector3(.014,-.178,-.079),twist:1.28,roll:-1.05,yaw:.23,feed:-.07},
  ak:    {contact:new T.Vector3(.015,-.182,-.126),twist:1.40,roll:-1.13,yaw:.28,feed:-.09},
  sniper:{contact:new T.Vector3(.021,-.116,-.075),twist:1.45,roll:-1.19,yaw:.31,feed:-.075},
  pistol:{contact:new T.Vector3(.012,-.151,.064),twist:1.31,roll:-1.07,yaw:.25,feed:.037},
};
const smooth=T.MathUtils.smoothstep;
const temp=new T.Vector3(), pivot=new T.Vector3(), inverse=new T.Quaternion();

export function resetReload(m) {
  m.mag.position.set(0,0,0);
  m.mag.quaternion.identity();
  m.lh.position.set(0,0,0);
  m.lh.quaternion.identity();
}

// Sample the motion at the same normalized times as the release, seat
// and action sounds. Quick throws freeze the clock. No integrated offsets.
export function poseReload(m,k,still,weight=1) {
  const {group,mag,lh,palm,id}=m, grip=grips[id];
  // Return the receiver with the wrist. Rolling it back after the hand
  // has already reached the fore-end swings the sleeve across the lens.
  const hold=weight*smooth(k,.012,release)*(1-smooth(k,.586,.868));
  const roll=still ? .53*hold : hold;
  const seat=still ? 0 : weight*smooth(k,.52,insert)*(1-smooth(k,insert,.625));
  const rack=still ? 0 : weight*smooth(k,.72,action)*(1-smooth(k,action,.86));
  const p=group.position,r=group.rotation;
  const side=id==='pistol',long=id==='sniper';
  p.lerp(temp.set(long ? .16 : .148,long ? -.105 : side ? -.074 : -.092,
    long ? -.478 : side ? -.442 : -.465),hold);
  p.y+=.009*seat;
  p.z+=.013*rack;
  r.set(T.MathUtils.lerp(r.x,long ? -.085 : -.116,roll)+.034*seat,
    T.MathUtils.lerp(r.y,grip.yaw,roll)+.023*rack,
    T.MathUtils.lerp(r.z,grip.roll,roll)+.042*seat);

  // Clear the well before reaching down and left. Reuse the magazine
  // mesh for the incoming one when both are below the camera.
  const out=weight*smooth(k,release,.271)*(1-smooth(k,.458,insert));
  const away=weight*smooth(k,.231,.362)*(1-smooth(k,.39,.487));
  const rock=id==='ak' ? .25*weight*smooth(k,release,.24)*(1-smooth(k,.49,insert)) : 0;
  const turn=still ? 0 : away*(1-2*smooth(k,.34,.412));
  mag.rotation.set(rock-.2*away,.28*turn,.15*turn);
  pivot.set(0,-.035,grip.feed);
  const drop=m.def.magDrop;
  mag.position.fromArray(drop).multiplyScalar(out*(side ? .124 : .116)/-drop[1])
    .add(pivot).sub(temp.copy(pivot).applyQuaternion(mag.quaternion));
  inverse.copy(group.quaternion).invert();
  mag.position.add(temp.set(-.41*away,-.31*away,.128*away).applyQuaternion(inverse));

  // Rotate about the palm, not the model origin. Once it closes around
  // the magazine its contact point follows the magazine as one body.
  const reach=weight*smooth(k,.012,release)*(1-smooth(k,.584,.844));
  const arc=4*reach*(1-reach);
  lh.rotation.set(0,0,reach*grip.twist);
  lh.quaternion.premultiply(mag.quaternion);
  lh.position.copy(palm).lerp(grip.contact,reach);
  lh.position.x-=arc*.031;
  lh.position.y-=arc*(side ? .038 : .061);
  lh.position.applyQuaternion(mag.quaternion).add(mag.position)
    .sub(temp.copy(palm).applyQuaternion(lh.quaternion));
}
