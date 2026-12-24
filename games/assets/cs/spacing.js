// Keep the tangential velocity so walkers can pass in a narrow aisle.
export function leaveRoom(body,other,dt,world,brake=false) {
  const p=body.pos,q=other.pos,v=body.vel;
  const x=p.x-q.x,z=p.z-q.z,d2=x*x+z*z;
  if(dt<=0 || Math.abs(p.y-q.y)>=1.2 || d2>2.25 || d2<1e-6) return false;
  const d=Math.hypot(x,z),gap=Math.max(0,d-body.radius-other.radius-.025);
  const inward=-(v.x*x+v.z*z)/d;
  const closing=inward*dt>gap+1e-8;
  if(closing && !brake) {
    const correction=(inward-gap/dt)/d;
    v.x+=x*correction;
    v.z+=z*correction;
  }
  // Sliding along a wall cancels one axis. If there is no clearance
  // for the sidestep, limit the part still heading towards the other body.
  const cx=Math.max(0,-v.x*x),cz=Math.max(0,-v.z*z);
  if((cx+cz)*dt<=d*gap+1e-8 ||
     (!brake && world.corridorClear(p.x,p.z,p.x+v.x*dt,p.z+v.z*dt,body.radius,p.y,body.height,'walls'))) return closing;
  const scale=d*gap/(dt*(cx+cz));
  if(cx) v.x*=scale;
  if(cz) v.z*=scale;
  return true;
}

// A second teammate can push an actor back towards the first. When
// they leave no room to slide, brake without redirecting either axis.
export function spaceTeam(b,team,dt,world,player=null,rivals=null) {
  // Blast knockback can lift both walkers. Keep horizontal shoulder
  // clearance until the height test in leaveRoom separates their floors.
  if(!b.vel.x && !b.vel.z) return;
  for(let pass=0;pass<4;pass++) {
    let changed=false;
    if(team) for(const other of team) {
      if(other.body===b || !other.alive) continue;
      if(leaveRoom(b,other.body,dt,world,pass===3)) changed=true;
    }
    // Alternate constraints across both squads. A deflection off a
    // rival must not push this runner back into a teammate.
    if(rivals) for(const other of rivals) {
      if(!other.alive || other.shield>0) continue;
      if(leaveRoom(b,other.body,dt,world,pass===3)) changed=true;
    }
    if(player?.alive && !(player.shield>0) && leaveRoom(b,player.body,dt,world,pass===3)) changed=true;
    if(!changed) break;
  }
}

export const ESCORT_SPEED=9.65;

// At a gate the destination can be beyond the player. A reversal can
// put the player on the same line even while the escort is standing.
export function stepAside(world,body,player,atGate) {
  const p=body.pos, q=player.pos, v=body.vel, u=player.vel;
  const x=p.x-q.x,z=p.z-q.z;
  if(x*x+z*z>16 || Math.abs(p.y-q.y)>1.15) return;
  if(!atGate && x*u.x+z*u.z<=.1) return;
  const dx=v.x-u.x,dz=v.z-u.z,speed=Math.hypot(dx,dz);
  if(speed<.1) return;
  const when=-(x*dx+z*dz)/(speed*speed);
  if(when<0 || when>.4) return;
  const nx=dz/speed,nz=-dx/speed,side=x*nx+z*nz;
  if(Math.abs(side)>=1.02) return;
  let direction=side<0 ? -1 : 1;
  const via={x:0,y:0,z:0};
  for(let n=0;n<2;n++,direction=-direction) {
    const room=1.02-side*direction;
    via.x=p.x+nx*direction*room;via.z=p.z+nz*direction*room;
    via.y=world.groundAt(via.x,via.z,body.radius,p.y+body.step);
    if(!world.walkableLink(p,via,body.radius,body.height)) continue;
    const lateral=Math.min(5,room/Math.max(.08,when))*direction;
    v.x+=nx*lateral;v.z+=nz*lateral;
    const k=Math.min(1,ESCORT_SPEED/Math.hypot(v.x,v.z));
    v.x*=k;v.z*=k;
    break;
  }
}
