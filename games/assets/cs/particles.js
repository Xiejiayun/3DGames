// Sweep the actual step, even for a fast spark crossing a thin railing.
// Deltas are not normalized. Ray t is therefore a fraction of this step.
// Back up along the same segment to avoid pushing through a second
// surface at corners and to keep Float32 positions outside the face.
const hit={};
const gap=.003;
function travel(world,x,y,z,dx,dy,dz) {
  if(dx===0 && dy===0 && dz===0) return 1;
  const t=world.raycast(x,y,z,dx,dy,dz,1.000001,null,hit);
  if(t<0) return 1;
  const normalSpeed=-(dx*hit.nx+dy*hit.ny+dz*hit.nz);
  return Math.max(0,Math.min(1,t)-gap/Math.max(gap,normalSpeed));
}

// Limit both the initial scatter and the subsequent drift. A plume
// reaching a ceiling can spread along it but cannot pass through it.
export function placePuff(world,source,point) {
  const {x,y,z}=source,dx=point.x-x,dy=point.y-y,dz=point.z-z;
  const t=travel(world,x,y,z,dx,dy,dz);
  if(t<1) point.set(x+dx*t,y+dy*t,z+dz*t);
}

export function riseFrom(world,source,height) {
  return source.y+height*travel(world,source.x,source.y,source.z,0,height,0);
}

export function movePuff(world,point,p,dt) {
  for(let pass=0;dt>0 && pass<2;pass++) {
    const dx=p.vx*dt,dy=p.vy*dt,dz=p.vz*dt;
    const t=travel(world,point.x,point.y,point.z,dx,dy,dz);
    point.x+=dx*t;point.y+=dy*t;point.z+=dz*t;
    if(t===1) break;
    const {nx,ny,nz}=hit;
    const normal=p.vx*nx+p.vy*ny+p.vz*nz;
    p.vx-=nx*normal;p.vy-=ny*normal;p.vz-=nz*normal;
    dt*=1-t;
  }
}

// A short second sweep spends the remaining time after a bounce. At a
// tight corner stop after two contacts instead of taking unchecked steps.
export function moveSpark(world,position,velocity,k,gravity,dt,contact=null) {
  let x=position[k], y=position[k+1], z=position[k+2];
  let vx=velocity[k], vy=velocity[k+1], vz=velocity[k+2];
  for(let pass=0;dt>0 && pass<2;pass++) {
    // Sweep all the way to the value the GPU buffer will actually store.
    // Rounding after a near miss could put the next start inside a deck.
    const dx=Math.fround(x+vx*dt)-x;
    const dy=Math.fround(y+(vy-.5*gravity*dt)*dt)-y;
    const dz=Math.fround(z+vz*dt)-z;
    const t=travel(world,x,y,z,dx,dy,dz);
    x+=dx*t;y+=dy*t;z+=dz*t;
    if(t===1) {vy-=gravity*dt;break;}
    const {nx,ny,nz}=hit;
    const used=Math.min(1,hit.t)*dt;
    if(contact && pass===0) {
      contact.fraction=used/dt;
      contact.x=x;contact.y=y;contact.z=z;
    }
    vy-=gravity*used;
    dt-=used;
    const normal=Math.min(0,vx*nx+vy*ny+vz*nz);
    // Retain 55% of the tangential speed and reflect 35% of the normal.
    vx=.55*vx-.9*normal*nx;
    vy=.55*vy-.9*normal*ny;
    vz=.55*vz-.9*normal*nz;
  }
  position[k]=x;position[k+1]=y;position[k+2]=z;
  velocity[k]=vx;velocity[k+1]=vy;velocity[k+2]=vz;
}
