// Keep short trails readable for two 30 Hz replay frames. Both the
// approach to cover and the exit use the distance already travelled.
const tracerSpeed=distance=>Math.min(340,(distance+8.5)/.075);

export function tracerHead(length,travel,age) {
  return 2.5+age*tracerSpeed(length+travel)-travel;
}

export function tracerArrival(distance,end) {
  return Math.max(0,distance-2.5)/tracerSpeed(end);
}

// Following a body or a grenade changes the ear position. Check only the
// open segment crossed since the preceding playback sample, never an
// extension beyond impact or the part inside a penetrated surface.
export function passingPoint(acoustics,ear,line,from,time) {
  const {ax,ay,az,bx,by,bz,barrel,travel=0}=line;
  const x=barrel?.x??ax, y=barrel?.y??ay, z=barrel?.z??az;
  const dx=bx-x,dy=by-y,dz=bz-z,len=Math.hypot(dx,dy,dz);
  if(len<.01 || (!travel && Math.hypot(ear.x-x,ear.y-y,ear.z-z)<1.4)) return null;
  const before=from<line.time ? 0 : tracerHead(len,travel,from-line.time);
  const head=tracerHead(len,travel,time-line.time);
  if(before>=len || head<=0) return null;
  const p=acoustics.nearMiss(ear,x,y,z,dx/len,dy/len,dz/len,len);
  if(!p) return null;
  const along=Math.hypot(p.x-x,p.y-y,p.z-z);
  return before<along && along<=head ? p : null;
}
