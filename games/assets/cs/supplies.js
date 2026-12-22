// Keep the same outline and silhouette on the radar, map and legend.
// Draw once at startup, independently of the 3D scene's quality setting.
export const SUPPLY_COLORS={ammo:'#ffb23e',cash:'#72f0a4',armor:'#62bbff'};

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
  // The crate floats 45 cm above the surface. Reach for its centre
  // from torso height so low steps remain passable and walls block it.
  return dx*dx+dz*dz<1.75*1.75 && dy> -1.2 && dy<2.2 &&
    world.lineClear(p.x,p.y+.85,p.z,item.x,item.y+.45,item.z);
}

export function nearestSupply(items,p,shortfall) {
  let target=null, best=Infinity;
  for(const item of items) {
    if(item.type!=='ammo' && !(item.type==='cash' && item.cash>=shortfall)) continue;
    const d=(p.x-item.x)**2+(p.y-item.y)**2+(p.z-item.z)**2;
    if(d<best || (d===best && item.type==='ammo')) { target=item;best=d; }
  }
  return target;
}
