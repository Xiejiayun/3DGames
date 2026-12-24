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
      // Guests use mission status instead of combat health.
      if(other.body===b || !(other.alive ?? (other.active && !other.safe))) continue;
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

const PASS_TIME=.4,PASS_WIDTH=1.02,SIDE_SPEED=6.2;

function canReturn(world,body,from,to) {
  to.y=world.groundAt(to.x,to.z,body.radius,from.y+body.step);
  // Do not step up onto a low railing to let somebody by.
  if(to.y>from.y+.02 && world._gcol?.kind===0) return false;
  // The collision radius may still touch a ledge even when the
  // walker's centre is above empty space. Leave room for a slope.
  if(to.y-world.groundAt(to.x,to.z,.01,to.y+.01)>.2) return false;
  return Math.abs(to.y-from.y)<=.42 &&
    world.walkableLink(from,to,body.radius,body.height) &&
    world.walkableLink(to,from,body.radius,body.height);
}

// When the player doubles back, yield across their lane. Keeping the
// old forward speed can carry the escort past the gap we just checked.
// At a gate, keep walking around a stationary player to reach the exit.
export function stepAside(world,body,player,atGate,dt,stop) {
  const p=body.pos,q=player.pos,v=body.vel,u=player.vel;
  const x=p.x-q.x,z=p.z-q.z;
  if(x*x+z*z>36 || Math.abs(p.y-q.y)>1.15) return;
  const along=x*u.x+z*u.z,pace=Math.hypot(u.x,u.z);
  const yielding=pace>.08 && along>0;
  if(!atGate && !yielding) return;

  // Look at the intended paths and also at the time the player passes
  // our current spot. A new route can change mid-step. Allow the second
  // guest to start yielding from further back in the line.
  const dx=v.x-u.x,dz=v.z-u.z,speed=Math.hypot(dx,dz);
  if(!yielding && speed<.1) return;
  const approach=speed>.1 ? -(x*dx+z*dz)/(speed*speed) : -1;
  const crossing=approach>=0 && approach<=PASS_TIME && Math.abs(x*dz-z*dx)<PASS_WIDTH*speed;
  const passTime=yielding ? along/(pace*pace) : Infinity;
  const nx=yielding ? u.z/pace : dz/speed, nz=yielding ? -u.x/pace : -dx/speed;
  const side=x*nx+z*nz;
  const nearLane=yielding && along/pace<=stop+PASS_TIME*Math.max(speed,pace) && Math.abs(side)<PASS_WIDTH;
  if(!crossing && !nearLane) return;
  const when=Math.min(PASS_TIME,passTime,crossing ? approach : Infinity);
  const via={x:0,y:0,z:0},clearance=body.radius+player.radius+.005;
  let direction=side<0 ? -1 : 1;
  // Preserve the chosen side even when a narrow aisle only has room
  // for both collision radii and a few millimetres to spare.
  const widths=yielding ? [PASS_WIDTH,.84,clearance] : [PASS_WIDTH];
  for(let n=0;n<2;n++,direction=-direction) {
    for(const width of widths) {
      const room=width-side*direction;
      if(room<=0) {v.x=v.z=0;return;}
      via.x=p.x+nx*direction*room;via.z=p.z+nz*direction*room;
      if(!canReturn(world,body,p,via)) continue;
      if(yielding) {
        const step=Math.min(SIDE_SPEED,room/Math.max(dt,when*2/3))*direction;
        v.x=nx*step;v.z=nz*step;
      } else {
        const step=Math.min(5,room/Math.max(.08,when))*direction;
        v.x+=nx*step;v.z+=nz*step;
        const k=Math.min(1,ESCORT_SPEED/Math.hypot(v.x,v.z));
        v.x*=k;v.z*=k;
      }
      return;
    }
  }

  // A post can block both shoulders at this exact spot. Back up only
  // as far as needed to reach an opening on the same stretch of floor.
  if(!yielding) return;
  const gap={x:0,y:0,z:0};
  for(const back of [.4,.8,1.2]) {
    via.x=p.x-nz*back;via.z=p.z+nx*back;
    if(!canReturn(world,body,p,via)) break;
    for(let n=0;n<2;n++,direction=-direction) {
      const offset=direction*clearance-side;
      gap.x=via.x+nx*offset;gap.z=via.z+nz*offset;
      if(!canReturn(world,body,via,gap)) continue;
      const step=Math.min(SIDE_SPEED,back/dt);
      v.x=-nz*step;v.z=nx*step;
      return;
    }
  }
}
