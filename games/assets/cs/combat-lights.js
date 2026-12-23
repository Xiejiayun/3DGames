import { smokeDepth } from './smoke.js';
import { flashGain, STILL_FLASH } from './weapon-pose.js';

const hit={};

// Probe from the camera all the way to a barrel, including a tip grazing
// cover. A blast can start inside its own fuel drum, so retain the opposite
// direction and the eye clearance used for explosions. Leave world.hit alone.
export function transmission(world,eye,origin,clouds,blast=false) {
  const {x,y,z}=origin,dx=x-eye.x,dy=y-eye.y,dz=z-eye.z;
  if(blast) {
    const d=Math.hypot(dx,dy,dz);
    if(d>=.05 && world.raycast(x,y,z,-dx/d,-dy/d,-dz/d,d-.04,null,hit)>=0) return 0;
  } else if(world.raycast(eye.x,eye.y,eye.z,dx,dy,dz,1,null,hit)>=0) return 0;
  let depth=0;
  if(clouds) for(const c of clouds) depth+=smokeDepth(c,x,y,z,eye.x,eye.y,eye.z);
  return Math.exp(-depth);
}

// Rebuild the two unshadowed lights every frame. Camera motion, smoke,
// changing the motion setting and backwards seeks can all change visibility.
export function clearLights(slots) {
  for(const slot of slots) {
    slot.light.intensity=0;
    slot.rank=slot.t=0;
    slot.burst=null;
  }
}

function offer(slots,rank,origin,y,color,intensity,t,burst=null) {
  let slot;
  for(const s of slots) if(s.rank<rank && (!slot || s.rank<slot.rank)) slot=s;
  if(!slot) return;
  slot.rank=rank;
  slot.t=t;
  slot.burst=burst;
  const {light}=slot;
  light.color.setHex(color);
  light.position.set(origin.x,y,origin.z);
  light.distance=burst?46:18;
  light.intensity=intensity;
}

export function lightBlast(slots,origin,y,gain,age) {
  if(age>=.42 || !gain) return;
  // Preserve the two most recent visible blasts ahead of rifle flashes.
  offer(slots,2-age,origin,y,0xffb060,5200*gain**3*(1-age/.42)**1.6,.42-age,origin);
}

export const MUZZLE_TIME=.08;
export const PLAYER_FLASH_TIME=.05;

export function playerFlash(remaining,still) {
  return Math.max(0,remaining)/PLAYER_FLASH_TIME*(still?STILL_FLASH:1);
}

// Both the halo and the reflected light come from this one sight line.
// Retain the halo at low quality without enabling extra point lights.
export function lightMuzzle(slots,world,eye,clouds,still,origin,color,length,age) {
  if(age>=MUZZLE_TIME) return 0;
  const visible=transmission(world,eye,origin,clouds);
  if(!visible) return 0;
  const range=Math.hypot(origin.x-eye.x,origin.y-eye.y,origin.z-eye.z);
  const gain=visible*(still?STILL_FLASH:1)*Math.min(1,.25+.3*range);
  const fade=1-age/MUZZLE_TIME;
  if(slots[0]?.light.visible) {
    const power=gain**2*flashGain(length)*fade**1.6;
    // Prefer the largest contribution near the viewer under crossfire.
    offer(slots,power/(1+range**1.8),origin,origin.y,color,170*power,MUZZLE_TIME-age);
  }
  return gain*Math.min(1,fade*1.2);
}
