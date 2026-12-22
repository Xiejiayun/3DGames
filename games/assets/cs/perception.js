// A close or already visible target can be followed in peripheral vision.
// Only physical proximity removes facing entirely. Cover still applies.
export function inView(actor, target, distance, normalCos, tracking) {
  if (distance<1) return true;
  const p=actor.body.pos, dx=target.x-p.x, dz=target.z-p.z;
  const limit=tracking || distance<3.5 ? -.08 : normalCos;
  return -dx*Math.sin(actor.yaw)-dz*Math.cos(actor.yaw)>=limit*Math.hypot(dx,dz);
}

// Solid cover and smoke must both leave the same sightline open.
export function clearView(game,ax,ay,az,bx,by,bz) {
  return game.world.lineClear(ax,ay,az,bx,by,bz) &&
    !game.grenades.blocks(ax,ay,az,bx,by,bz);
}

// Seeing a head over a crate does not mean the lower firing line is
// clear. Prefer the usual centre, then the exposed torso. Return a
// fraction of stance height so crouching never leaves a floating target.
const torso=[.62,.8,.5];
export function exposedTorso(game,origin,y,body) {
  const p=body.pos;
  for(const fraction of torso) {
    if(clearView(game,origin.x,y,origin.z,p.x,p.y+fraction*body.height,p.z)) return fraction;
  }
  return 0;
}

// Test the intended line before committing a round. A teammate's
// horizontal footprint only blocks fire at their current stance height.
export function teammateBlocks(team,shooter,origin,eye,target,aimY=target.y) {
  const dx=target.x-origin.x, dz=target.z-origin.z;
  const span=dx*dx+dz*dz;
  if(span<.001) return false;
  for(const mate of team) {
    if(mate===shooter || !mate.alive) continue;
    const b=mate.body, p=b.pos, x=p.x-origin.x, z=p.z-origin.z;
    const k=(x*dx+z*dz)/span;
    if(k<=0 || k>=1 || (x-dx*k)**2+(z-dz*k)**2>(b.radius+.05)**2) continue;
    const y=eye+k*(aimY-eye);
    if(y>=p.y && y<=p.y+b.height+.12-(mate.kneelK||0)*.34) return true;
  }
  return false;
}
