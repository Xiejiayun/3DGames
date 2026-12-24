// All coordinates are relative to the firing line. Right and forward are
// cardinal axes so the same geometry works at all three sites.
export const RANGE = { seconds:30, split:5, radius:.56, bull:.19, side:1.5, depth:.6 };
const sites = {
  pier:   { x:-66, z:-51, dx:0, dz:1,  lanes:[17,23,15,23,17] },
  souk:   { x:1,   z:27, dx:-1, dz:0,  lanes:[15,20,15,17,17] },
  summit: { x:0,   z:44, dx:0, dz:-1,  lanes:[13,20,15,20,13] },
};
const slopes=[-.4,-.19,0,.19,.4], heights=[1.38,1.65,1.64,1.4,1.6];
const motion={easy:[0,0], normal:[.38,1.9], hard:[.54,3.65]};
// Each set of five visits every lane. Every ordered pair of distinct lanes
// occurs once per cycle, giving a repeatable mix of small and wide turns.
const order=[2,1,3,0,4, 1,0,2,3,4, 0,1,2,4,3, 1,4,2,0,3];

export function slideOffset([amplitude,speed],lane,time) {
  return amplitude*Math.sin(time*speed*(1+.05*lane))*(lane%2 ? -1 : 1);
}

export function rangeSpawn(site) {
  const {x,z,dx,dz}=sites[site];
  return {x,y:0,z,yaw:Math.atan2(-dx,-dz)};
}

class PracticeRound {
  constructor(site) {
    this.line=sites[site];
    this.started=false;
    this.elapsed=this.points=this.hits=this.bulls=this.streak=this.longest=0;
    this.pace=[];
  }

  get active() { return order[this.hits%order.length]; }
  get scoreTime() { return this.clock??this.elapsed; }
  get remaining() { return RANGE.seconds-this.scoreTime; }

  constrain({pos,vel}) {
    const {x,z,dz}=this.line;
    const rx=dz ? RANGE.side : RANGE.depth, rz=dz ? RANGE.depth : RANGE.side;
    if(Math.abs(pos.x-x)>rx) { pos.x=x+Math.sign(pos.x-x)*rx; vel.x=0; }
    if(Math.abs(pos.z-z)>rz) { pos.z=z+Math.sign(pos.z-z)*rz; vel.z=0; }
  }

  award(value) {
    if(!value) this.streak=0;
    else {
      this.hits++;
      this.longest=Math.max(this.longest,++this.streak);
      if(value===3) this.bulls++;
      this.points+=value;
      this.pace.push([this.scoreTime,this.points]);
    }
    return value;
  }
}

// The weapon samples a disk of slopes normal to the sight line. Its
// intersection with an oblique plate is an ellipse, slightly offset from
// the point of aim. Coordinates and the maximum drift are in metres.
export function spreadFootprint(aim,{dx,dz},dir,slope) {
  if (!aim || !(aim.t>0) || !(slope>0)) return null;
  const forward=dir.x*dx+dir.z*dz;
  const side=dir.z*dx-dir.x*dz, height=dir.y;
  const across=Math.hypot(side,height);
  const d=forward**2-(slope*across)**2;
  if (!(forward>0 && d>1e-8)) return null; // Not a closed section.
  const offset=slope*slope*aim.t/d;
  const major=slope*aim.t*forward/d;
  return {
    side:aim.side+offset*side, height:aim.height+offset*height,
    angle:Math.atan2(height,side), major, minor:major*Math.sqrt(d),
    max:major+offset*across,
  };
}

export class RangeRound extends PracticeRound {
  constructor(site,difficulty) {
    super(site);
    this.motion=motion[difficulty];
    this.targets=this.line.lanes.map((depth,i)=>({
      lane:i,depth,base:slopes[i]*depth,y:heights[i],
    }));
    this.place();
  }

  place() {
    const {x,z,dx,dz}=this.line;
    for(const p of this.targets) {
      p.offset=slideOffset(this.motion,p.lane,this.elapsed);
      const s=p.base+p.offset;
      p.x=x+dx*p.depth-dz*s;
      p.z=z+dz*p.depth+dx*s;
    }
  }

  advance(dt) {
    if(!this.started) return;
    this.elapsed+=dt;
    if(this.remaining<1e-7) this.elapsed=RANGE.seconds;
    this.place();
  }

  // Both the hit test and the grouping chart use the same plane, at
  // its position at trigger time. Don't project through intervening walls.
  project(p,x,y,z,vx,vy,vz,limit) {
    const {dx,dz}=this.line;
    const forward=vx*dx+vz*dz;
    if(forward<=1e-8) return null;
    const t=((p.x-x)*dx+(p.z-z)*dz)/forward;
    if(t<0 || t>=limit) return null;
    const side=(z+vz*t-p.z)*dx-(x+vx*t-p.x)*dz;
    const height=y+vy*t-p.y;
    return {lane:p.lane,t,side,height};
  }

  raycast(x,y,z,vx,vy,vz,limit) {
    let hit=null;
    for(const p of this.targets) {
      const point=this.project(p,x,y,z,vx,vy,vz,limit);
      if(!point) continue;
      const r2=point.side**2+point.height**2;
      if(r2>RANGE.radius**2+1e-9) continue;
      hit={...point,bull:r2<=RANGE.bull**2+1e-9};
      limit=point.t;
    }
    return hit;
  }

  shoot(hit) {
    if(!this.remaining) return 0;
    this.started=true;
    return this.award(hit?.lane===this.active ? hit.bull ? 3 : 1 : 0);
  }
}

// [side, depth] in metres. The far corner changes sides to clear the
// market frontage and the stacks on the left of the wharf.
const rings={
  pier:  [[-4,15],[-3.5,8],[0,18],[3,10],[6,24]],
  souk:  [[-6,24],[-3.5,10],[0,18],[2.75,8],[3,15]],
  summit:[[-6,24],[-3.5,8],[0,18],[3.5,10],[4,15]],
};

export class ThrowRound extends PracticeRound {
  constructor(site,difficulty) {
    super(site);
    this.radius={easy:2,normal:1.5,hard:1}[difficulty];
    this.bull=this.radius*.4;
    const {x,z,dx,dz}=this.line;
    this.targets=rings[site].map(([side,depth],lane)=>({
      lane,depth,soft:depth<13,x:x+dx*depth-dz*side,y:0,z:z+dz*depth+dx*side,
    }));
    this.clock=0;
    this.splitTimes=[0];
    this.attempt=this.last=null;
  }

  get finished() {
    return !this.remaining && !this.attempt && (!this.last || this.elapsed-this.last.at>=.75);
  }

  advance(wall,dt=wall) {
    if(!this.started) return;
    // Score on the wall clock. Keep the tape on the projectile clock,
    // including a wind-up accepted just before the buzzer.
    const from=this.clock;
    this.clock+=wall;
    if(this.remaining<1e-7) this.clock=RANGE.seconds;
    // Map each five-second boundary to its position on the tape, even
    // if one slow frame crosses several boundaries.
    let next=this.splitTimes.length*RANGE.split;
    while(wall>0 && next<RANGE.seconds && next<=this.clock+1e-7) {
      this.splitTimes.push(this.elapsed+dt*Math.min(1,(next-from)/wall));
      next+=RANGE.split;
    }
    this.elapsed+=dt;
  }

  begin(soft,preview=null) {
    if(!this.remaining || this.attempt) return false;
    this.started=true;
    this.attempt={soft,lane:this.active,start:this.elapsed,preview};
    return true;
  }

  measure(end) {
    const p=this.targets[this.active], {dx,dz}=this.line;
    const x=end.x-p.x,z=end.z-p.z;
    const side=z*dx-x*dz,forward=x*dx+z*dz;
    const distance=Math.hypot(side,forward);
    const inside=distance<=this.radius+1e-8;
    // A steep throw can still be well above the ring when its fuse ends.
    const above=inside && !end.dead && end.y>=.2 ? end.y : 0;
    const onFloor=!end.dead && end.y>=0 && end.y<.2;
    const value=!onFloor || !inside ? 0 : distance<=this.bull+1e-8 ? 3 : 1;
    return {side,forward,distance,value,above};
  }

  settle(end,bounces) {
    if(!this.attempt) return null;
    const measure=this.measure(end);
    const {x,y,z}=end;
    this.last={...this.attempt,...measure,x,y,z,bounces,at:this.elapsed};
    this.attempt=null;
    this.award(measure.value);
    return this.last;
  }
}
