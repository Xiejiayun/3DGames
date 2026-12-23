const directions=Array.from({length:32},(_,i)=>[Math.cos(i*Math.PI/16),Math.sin(i*Math.PI/16)]);

// Both ends of a connector are already protected by the disk checks.
// Reject costly detours unless the segment would cross another badge.
function cutsDisk(dx,dy,x,y,r) {
  const t=dx*x+dy*y, len2=dx*dx+dy*dy;
  return t>0 && t<len2 && (dx*y-dy*x)**2<len2*(r+2)**2;
}

function crossingCost(pins,p,dx,dy) {
  let penalty=0;
  for(const q of pins) {
    if(q===p) break;
    if(cutsDisk(dx,dy,q.x+q.dx-p.x,q.y+q.dy-p.y,q.radius) ||
       cutsDisk(q.dx,q.dy,p.x+dx-q.x,p.y+dy-q.y,p.radius)) return 38000;
    // A crossing can make it look as if the labels have exchanged places.
    const area=dx*q.dy-dy*q.dx;
    if(Math.abs(area)<1e-5) continue;
    const x=q.x-p.x,y=q.y-p.y;
    const u=(x*q.dy-y*q.dx)/area, v=(x*dy-y*dx)/area;
    if(u>0 && u<1 && v>0 && v<1) penalty+=18000;
  }
  return penalty;
}

// The player, north and the small contact dots never move for a label.
// Insert the active objective before secondary destinations or nearby
// supplies. Units are radar canvas pixels.
export function layoutRadar(pins,{c,north,contacts=[]},previous) {
  const occupied=[{x:c,y:c,r:15},{...north,r:12},...contacts];
  for(const p of pins) occupied.push({x:p.x,y:p.y,r:5.5,p});
  const fits=(x,y,r,own)=>{
    if((x-c)**2+(y-c)**2>(c-r-3)**2) return false;
    for(const q of occupied) {
      if(own && q.p===own) continue;
      if((x-q.x)**2+(y-q.y)**2<(q.r+r+3)**2) return false;
    }
    return true;
  };
  for(const p of pins) {
    const {x,y,radius:r,text}=p;
    const lift=Math.abs(p.delta)>1.8 ? -Math.sign(p.delta)*((p.arrowAt??r)+7) : 0;
    const [sx,sy]=text==='1' ? [-1,0] : text==='2' ? [1,0] : p.future ? [0,1] : [0,-1];
    // Prefer the previous offset through small movements. Re-evaluate
    // after a sharp turn or a jump to a different reinforcement point.
    const old=previous.get(p.point??text);
    const near=old && (old.x-x)**2+(old.y-y)**2<42**2;
    const ax=near ? old.dx : 0, ay=near ? old.dy : 0;
    p.dx=p.dy=0;
    // Named squad labels always sit outside their true location. A map
    // pin can stay centered unless it hides another marker or an arrow.
    // Wait for six pixels of clearance before snapping back. Otherwise
    // a slight change of bearing can toggle the leader every frame.
    const slack=ax||ay ? 6 : 0;
    const centered=p.point && fits(x,y,r+slack,p) && (!lift || fits(x,y+lift,11+slack,p));
    const length2=ax*ax+ay*ay;
    // Keep the previous offset through a full footstep disk (17), the
    // clearance (3) and one radial search step (3).
    if(!centered && near && length2<=(r+23)**2 && length2>=(r+10)**2 &&
       fits(x+ax,y+ay,r) && (!lift || fits(x+ax,y+ay+lift,11)) && !crossingCost(pins,p,ax,ay)) {
      p.dx=ax;
      p.dy=ay;
    }
    let best=centered || p.dx || p.dy ? 0 : Infinity;
    for(let d=r+10;d<c && d*d<best;d+=3) {
      // The remaining terms cannot reduce this cost. A longer ring
      // cannot improve the candidate once this bound is reached.
      const length=d*d+140*Math.max(0,d-r-21);
      if(length>=best) break;
      for(const [ux,uy] of directions) {
        const dx=d*ux, dy=d*uy;
        const movement=(dx-ax)**2+(dy-ay)**2;
        let cost=length+1.25*movement+d*10*(1-ux*sx-uy*sy);
        if(cost>=best || !fits(x+dx,y+dy,r) || (lift && !fits(x+dx,y+dy+lift,11))) continue;
        cost+=crossingCost(pins,p,dx,dy);
        if(cost>=best) continue;
        p.dx=dx; p.dy=dy; best=cost;
      }
    }
    occupied.push({x:x+p.dx,y:y+p.dy,r});
    if(lift) occupied.push({x:x+p.dx,y:y+p.dy+lift,r:11});
  }
  previous.clear();
  for(const p of pins) previous.set(p.point??p.text,p);
}

export function drawRadarLeaders(ctx,pins,clip,previous) {
  const ink='#061422';
  layoutRadar(pins,clip,previous);
  ctx.save();
  ctx.lineCap='round';ctx.lineJoin='round';
  // Draw every connector underneath all dots, digits and height arrows.
  for(const p of pins) {
    if(!p.dx && !p.dy) continue;
    ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x+p.dx,p.y+p.dy);
    ctx.strokeStyle=ink;ctx.lineWidth=6;ctx.stroke();
    ctx.strokeStyle=p.color;ctx.lineWidth=3;ctx.stroke();
  }
  for(const p of pins) {
    if(!p.dx && !p.dy) continue;
    ctx.beginPath();ctx.arc(p.x,p.y,5.5,0,Math.PI*2);
    ctx.fillStyle=p.color;ctx.fill();
    ctx.strokeStyle=ink;ctx.lineWidth=2.5;ctx.stroke();
  }
  ctx.restore();
}
