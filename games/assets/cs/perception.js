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
