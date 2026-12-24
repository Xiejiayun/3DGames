// The customs gallery is at z = -56. Use the middle of each slope
// as a gate, shared by the planner, the pause map and the distance readout.
export const CUSTOMS_RAMPS=[
  {id:8,key:'guide.west',x:-34,y:2.4,z:-56},
  {id:9,key:'guide.east',x:34,y:2.4,z:-56},
];

// Decide which side of each gate the walker is on from their actual
// floor. The shortest path from halfway down the west ramp may lead
// back up and over the east ramp, even after choosing the shipyard.
export function onGallery(p) {
  return p.y>2 && Math.abs(p.z+56)<4.2 && Math.abs(p.x)<=34;
}

// On top of a customs handrail the player can drop safely onto the
// walk below. Keep this one-way step out of the shared navigation graph.
export function customsLanding(world,p,radius) {
  const {x,y,z}=p,dz=Math.abs(z+56);
  if(y<1 || Math.abs(x)>42+radius || dz<3.1 || dz>4.1) return null;
  const top=world.groundAt(x,z,radius,y+.01),rail=world._gcol;
  if(!rail || rail.kind!==0 || rail.maxZ-rail.minZ>.2 || Math.abs(y-top)>.01) return null;
  const floor=world.groundAt(x,-56,radius,y),drop=y-floor;
  if(drop<.42 || drop>1.8 || !world.bodyFree(x,floor,-56,radius,1.8+drop) ||
      !world.corridorClear(x,z,x,-56,radius,y,1.8,'walls')) return null;
  return {x,y:floor,z:-56};
}

function crosses(a,b,gate) {
  const outer=p=>(p.x-gate.x)*gate.x>0;
  if(outer(a)===outer(b) || Math.max(a.y,b.y)<2) return false;
  const z=a.z+(b.z-a.z)*(gate.x-a.x)/(b.x-a.x);
  return Math.abs(z-gate.z)<4.2;
}

export function usedRamp(start,path) {
  for(const step of path) {
    for(const gate of CUSTOMS_RAMPS) if(crosses(start,step,gate)) return gate;
    start=step;
  }
  return null;
}

// Prefer the selected slope. The optional western cargo route also
// crosses the freight yard on its sheltered side. This uses only the
// fixed layout, never the presence or position of an opponent.
const east=(a,b)=>crosses(a,b,CUSTOMS_RAMPS[0]) ? 500 : 0;
const west=(a,b)=>crosses(a,b,CUSTOMS_RAMPS[1]) ? 500 : 0;
const yardZ=-14;

// After descending the west slope, keep the preference as far as
// the terminal. A shortcut across the south lane re-enters the yard.
export function pastWestRamp(p) {
  return p.x<0 || p.z>=yardZ;
}

function shipyard(a,b) {
  if((a.z<yardZ)!==(b.z<yardZ)) {
    const x=a.x+(b.x-a.x)*(yardZ-a.z)/(b.z-a.z);
    if(x> -6) return 320;
  }
  return west(a,b);
}

export function customsCost(id,delivery) {
  if(id===8) return delivery ? shipyard : west;
  return id===9 ? east : null;
}

// The archive watch uses the patrol already assigned to the eastern
// warehouses and the roof facing the foot of the customs ramp. Reorder
// copies to preserve roster indices, saves and the other deployments.
export function patrolPosts(map,delivery) {
  if(!delivery || map.key!=='pier') return map;
  const patrols=map.patrols.slice(),guardPosts=map.guardPosts.slice();
  let depot=0,nearest=Infinity;
  for(const [i,{pts,start}] of patrols.entries()) {
    const [x,z]=pts[start],d=Math.hypot(x-81,z+35);
    if(d<nearest) {depot=i;nearest=d;}
  }
  [patrols[0],patrols[depot]]=[patrols[depot],patrols[0]];
  const roof=guardPosts[2];
  guardPosts[2]=guardPosts[0];
  guardPosts[0]={...roof,yaw:Math.atan2(roof.x-43,roof.z+56)};
  return {patrols,guardPosts};
}
