// All coordinates are relative to the firing line. Right and forward are
// cardinal axes so the same geometry works at all three sites.
export const RANGE = { seconds:30, radius:.56, bull:.19, side:1.5, depth:.6 };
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

export function rangeSpawn(site) {
  const {x,z,dx,dz}=sites[site];
  return {x,y:0,z,yaw:Math.atan2(-dx,-dz)};
}

export class RangeRound {
  constructor(site,difficulty) {
    this.line=sites[site];
    this.motion=motion[difficulty];
    this.targets=this.line.lanes.map((depth,i)=>({
      lane:i,depth,base:slopes[i]*depth,y:heights[i],
    }));
    this.started=false;
    this.elapsed=this.points=this.hits=this.bulls=this.streak=this.longest=0;
    this.place();
  }

  get active() { return order[this.hits%order.length]; }
  get remaining() { return RANGE.seconds-this.elapsed; }

  constrain({pos,vel}) {
    const {x,z,dz}=this.line;
    const rx=dz ? RANGE.side : RANGE.depth, rz=dz ? RANGE.depth : RANGE.side;
    if(Math.abs(pos.x-x)>rx) { pos.x=x+Math.sign(pos.x-x)*rx; vel.x=0; }
    if(Math.abs(pos.z-z)>rz) { pos.z=z+Math.sign(pos.z-z)*rz; vel.z=0; }
  }

  place() {
    const {x,z,dx,dz}=this.line, [amplitude,speed]=this.motion;
    for(const p of this.targets) {
      const t=this.elapsed*speed*(1+.05*p.lane);
      p.offset=amplitude*Math.sin(t)*(p.lane%2 ? -1 : 1);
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
    if(hit?.lane!==this.active) {
      this.streak=0;
      return 0;
    }
    this.hits++;
    this.longest=Math.max(this.longest,++this.streak);
    if(hit.bull) this.bulls++;
    const value=hit.bull ? 3 : 1;
    this.points+=value;
    return value;
  }
}
