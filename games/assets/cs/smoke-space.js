// The lattice travels with the canister, below the rising centre of the
// ellipsoid. One cell of padding keeps all six flood neighbours in bounds.
// Store X first to match a single-channel, linearly filtered 3D texture.
export const CELL=.375, SIDE=35, HEIGHT=23, MID=17, LEVEL=5;
const slab=SIDE*HEIGHT, size=slab*SIDE, source=MID+LEVEL*SIDE+MID*slab;
const reach=(MID-1)*CELL;
// An extra 4.5 m around cover exhausts a full cloud. An expanding or
// fading cloud has proportionally less reach (see smokeDepth).
const loss=Math.ceil(255*CELL/4.5);
const cache=new WeakMap();
let scratch;

function workspace() {
  const base=new Uint8Array(size), direct=new Uint8Array(size);
  base.fill(255);
  for(let z=1;z<SIDE-1;z++) for(let y=1;y<HEIGHT-1;y++) for(let x=1;x<SIDE-1;x++) {
    // Limit detours to the neighbourhood of the fully expanded cloud.
    const dx=x-MID, dy=(y-LEVEL)*CELL-2.3, dz=z-MID;
    if((dx*dx+dz*dz)*CELL*CELL+dy*dy*2.56>6.7*6.7) continue;
    const i=x+y*SIDE+z*slab;
    base[i]=0;
    direct[i]=Math.abs(dx)+Math.abs(y-LEVEL)+Math.abs(dz);
  }
  return {base,direct,data:new Uint8Array(size),distance:new Uint8Array(size),queue:new Uint16Array(size)};
}

// Cover the cells touched by each solid, including panels thinner than a
// cell. A canister touching a wall or deck must stay on its own side of it.
function first(lo,hi) {
  const i=Math.ceil(lo/CELL-.5);
  return lo>=0 ? Math.max(1,i) : hi<=0 ? Math.min(-1,i) : i;
}
function last(lo,hi) {
  return -first(-hi,-lo);
}

function raster(world,col,c,distance) {
  const x0=Math.max(1,MID+first(col.minX-c.x,col.maxX-c.x));
  const x1=Math.min(SIDE-2,MID+last(col.minX-c.x,col.maxX-c.x));
  const z0=Math.max(1,MID+first(col.minZ-c.z,col.maxZ-c.z));
  const z1=Math.min(SIDE-2,MID+last(col.minZ-c.z,col.maxZ-c.z));
  const y0=Math.max(1,LEVEL+first(col.minY-c.y,col.maxY-c.y));
  const y1=Math.min(HEIGHT-2,LEVEL+last(col.minY-c.y,col.maxY-c.y));
  if(x0>x1 || z0>z1 || y0>y1) return;
  for(let z=z0;z<=z1;z++) {
    if(!col.kind) {
      for(let y=y0;y<=y1;y++) {
        const start=z*slab+y*SIDE;
        distance.fill(255,start+x0,start+x1+1);
      }
    } else {
      for(let x=x0;x<=x1;x++) {
        const h=world.hAt(col,c.x+(x-MID)*CELL,c.z+(z-MID)*CELL);
        const top=Math.min(y1,LEVEL+last(col.minY-c.y,h-c.y));
        for(let y=y0;y<=top;y++) distance[x+y*SIDE+z*slab]=255;
      }
    }
  }
}

function flood(world,columns,c) {
  const {base,direct,data,distance,queue}=scratch??=workspace();
  distance.set(base);
  for(const col of columns) raster(world,col,c,distance);
  // No diagonal hops across a sealed corner. Subtract the unobstructed
  // taxicab distance so an open lane keeps its original radial falloff.
  data.fill(0);
  let head=0, end=1;
  queue[0]=source;
  distance[source]=1;
  while(head<end) {
    const i=queue[head++], step=distance[i]+1;
    data[i]=Math.max(0,255-(step-2-direct[i])*loss);
    // No cell is more than 3*MID direct steps from the canister.
    if(step>3*MID+Math.ceil(255/loss)+1) continue;
    let j=i-1;
    if(distance[j]===0) { distance[j]=step;queue[end++]=j; }
    j=i+1;
    if(distance[j]===0) { distance[j]=step;queue[end++]=j; }
    j=i-SIDE;
    if(distance[j]===0) { distance[j]=step;queue[end++]=j; }
    j=i+SIDE;
    if(distance[j]===0) { distance[j]=step;queue[end++]=j; }
    j=i-slab;
    if(distance[j]===0) { distance[j]=step;queue[end++]=j; }
    j=i+slab;
    if(distance[j]===0) { distance[j]=step;queue[end++]=j; }
  }
  // A canister rolling along a uniform surface often changes only the
  // origin. Reuse the previous bytes and avoid uploading an identical map.
  const previous=c.space?.data;
  if(previous) {
    let i=0;
    while(i<size && previous[i]===data[i]) i++;
    if(i===size) return previous;
  }
  return data.slice();
}

export function fitSmoke(c,world) {
  const previous=cache.get(c);
  const {x,y,z}=c;
  if(previous && previous.world===world && previous.count===world.cols.length &&
      Math.abs(previous.x-x)<.1 && Math.abs(previous.y-y)<.07 && Math.abs(previous.z-z)<.1) {
    let changed=false;
    for(let i=0;i<previous.columns.length;i++) {
      if(previous.columns[i].maxY!==previous.heights[i]) { changed=true;break; }
    }
    if(!changed) return;
  }
  const columns=[], heights=[];
  let cover=false;
  for(const col of world._query(x-reach,z-reach,x+reach,z+reach)) {
    if(col.noRay || col.minX>x+reach || col.maxX<x-reach || col.minZ>z+reach || col.maxZ<z-reach ||
       col.minY>y+reach || col.maxY<y-1.5) continue;
    columns.push(col);
    heights.push(col.maxY);
    if(!col.ground) cover=true;
  }
  cache.set(c,{world,count:world.cols.length,x,y,z,columns,heights});
  // Frames of a resting cloud share this immutable snapshot. No world or
  // mutable collider references travel into replays.
  c.space=cover ? {x,y,z,data:flood(world,columns,c)} : null;
}

function plane(a,i,u,v) {
  return (1-v)*((1-u)*a[i]+u*a[i+1])+v*((1-u)*a[i+SIDE]+u*a[i+SIDE+1]);
}

// Match the texture unit's trilinear interpolation at texel centres.
export function sampleSpace(space,x,y,z) {
  x=(x-space.x)/CELL+MID;
  y=(y-space.y)/CELL+LEVEL;
  z=(z-space.z)/CELL+MID;
  const ix=Math.floor(x), iy=Math.floor(y), iz=Math.floor(z);
  if(ix<0 || ix>=SIDE-1 || iy<0 || iy>=HEIGHT-1 || iz<0 || iz>=SIDE-1) return 0;
  const i=ix+iy*SIDE+iz*slab;
  const u=x-ix,v=y-iy,w=z-iz;
  return ((1-w)*plane(space.data,i,u,v)+w*plane(space.data,i+slab,u,v))/255;
}
