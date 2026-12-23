import { lengthFrom, route } from './rescue.js';

// Keep the same outline and silhouette on the radar, map and legend.
// Draw once at startup, independently of the 3D scene's quality setting.
export const SUPPLY_COLORS={ammo:'#ffb23e',cash:'#72f0a4',armor:'#62bbff'};
export const SUPPLY_KEYS=['ammo','cash','armor'];
const CASE_ROUNDS={ar:60,pistol:30,sniper:10};

// Planning a detour must leave the inventory untouched. The pickup
// consumes the same calculation, using the room still available then.
export function caseAmmo(inventory,definitions) {
  const grants=[];
  for(const [id,limit] of Object.entries(CASE_ROUNDS)) {
    const slot=inventory[id];
    if(!slot.owned) continue;
    const count=Math.min(limit,definitions[id].reserveMax-slot.reserve);
    if(count>0) grants.push({id,count});
  }
  return grants;
}

export function caseContents(item,player,inventory,definitions,maxArmor) {
  if(item.type==='cash') return {cash:item.cash};
  if(item.type==='armor') return {armor:Math.max(0,Math.min(50,maxArmor-player.armor))};
  const ammo=caseAmmo(inventory,definitions);
  return ammo.length ? {ammo} : {cash:150};
}

export function supplyIcon(kind) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d'), ink='#07121e';
  ctx.fillStyle=SUPPLY_COLORS[kind];
  ctx.strokeStyle=ink;
  ctx.lineWidth=5;
  ctx.beginPath();
  ctx.roundRect(3,3,58,58,14);
  ctx.fill();ctx.stroke();
  ctx.fillStyle=ink;
  if(kind==='ammo') {
    for(const x of [16,36]) {
      ctx.beginPath();
      ctx.moveTo(x,25);ctx.lineTo(x+6,13);ctx.lineTo(x+12,25);
      ctx.lineTo(x+12,43);ctx.lineTo(x,43);
      ctx.fill();ctx.fillRect(x,46,12,5);
    }
  } else if(kind==='armor') {
    ctx.beginPath();
    ctx.moveTo(32,12);ctx.lineTo(51,19);
    ctx.quadraticCurveTo(51,43,32,53);
    ctx.quadraticCurveTo(13,43,13,19);
    ctx.fill();
  } else {
    ctx.font='bold 48px Arial,sans-serif';
    ctx.textAlign='center';ctx.fillText('$',32,48);
  }
  return canvas;
}

export function canCollect(world,p,item) {
  const dx=p.x-item.x, dz=p.z-item.z, dy=p.y-item.y;
  // Reach from the torso to the lid. Low steps remain passable,
  // while a wall or the floor of a walkway interrupts the pickup.
  return dx*dx+dz*dz<1.75*1.75 && dy> -1.2 && dy<2.2 &&
    world.lineClear(p.x,p.y+.85,p.z,item.x,item.y+.26,item.z);
}

function useful(item,shortfall) {
  // Manual selection supplies a prefiltered list of the requested type.
  if(shortfall===null) return true;
  return item.type==='ammo' || (item.type==='cash' && item.cash>=shortfall);
}

export function nearestSupply(items,p,shortfall) {
  let target=null, best=Infinity;
  for(const item of items) {
    if(!useful(item,shortfall)) continue;
    const d=(p.x-item.x)**2+(p.y-item.y)**2+(p.z-item.z)**2;
    if(d<best || (d===best && item.type==='ammo')) { target=item;best=d; }
  }
  return target;
}

// A case can fit on a narrow ledge, next to a wall or part way up a
// slope. Route to a place where the player's feet fit and their reach
// to the lid is clear, using exactly the same check as automatic pickup.
function approach(map,from,item,radius) {
  const w=map.world;
  function tryPoint(x,z) {
    const y=w.groundAt(x,z,radius,item.y+.55);
    const goal={x,y,z};
    if(!canCollect(w,goal,item) || !w.bodyFree(x,y,z,radius,1.8)) return;
    const path=route(map,from,goal,radius);
    if(!path.length) return;
    let last=from;
    for(const step of path) {
      if(!w.walkableLink(last,step,radius,1.8)) return;
      last=step;
    }
    return path;
  }
  const center=tryPoint(item.x,item.z);
  if(center) return center;
  const towards=Math.atan2(from.z-item.z,from.x-item.x);
  for(const r of [1.35,.65]) for(const turn of [0,1,-1,2,-2,3,-3,4]) {
    const a=towards+turn*Math.PI/4;
    const path=tryPoint(item.x+r*Math.cos(a),item.z+r*Math.sin(a));
    if(path) return path;
  }
}

// Keep a normal jump on the lane beneath it. Ignore a distant lower
// storey when the player is falling past a balcony.
export function supplyFloor(world,p,radius) {
  const y=world.groundAt(p.x,p.z,radius,p.y+.55);
  return p.y-y<=1.65 ? y : null;
}

export function supplyRoute(map,items,p,shortfall,radius=.36,previous=null) {
  const near=nearestSupply(items,p,shortfall);
  if(!near) return null;
  // Keep just the bearing when the player has no supported route.
  const fallback={item:near,path:[]};
  const w=map.world,y=supplyFloor(w,p,radius);
  if(y===null || !w.bodyFree(p.x,y,p.z,radius,1.8)) return fallback;
  const from={x:p.x,y,z:p.z};
  let best=Infinity, choice=null;
  const gap=it=>Math.hypot(from.x-it.x,from.y-it.y,from.z-it.z);
  const candidates=items.filter(it=>useful(it,shortfall)).sort((a,b)=>gap(a)-gap(b));
  for(const item of candidates) {
    // A pickup stance is at most 2.82 m from the lid in 3D. Allow
    // another metre of slack to keep close alternatives from flickering.
    if(gap(item)>best+3.82) break;
    const keep=item===previous?.item;
    let path=approach(map,from,item,radius);
    // Connecting to just the closest graph junctions can temporarily
    // hide a good approach as the player crosses their boundary. Keep
    // following the shorter route if its first leg is still open.
    if(keep && previous.path.length &&
       w.walkableLink(from,previous.path[0],radius,1.8) &&
       (!path || lengthFrom(from,previous.path)<=lengthFrom(from,path)))
      path=previous.path;
    if(!path) continue;
    const cost=lengthFrom(from,path)-(keep?1:0);
    if(cost<best || (cost===best && item.type==='ammo')) {
      choice={item,path};
      best=cost;
    }
  }
  return choice||fallback;
}
