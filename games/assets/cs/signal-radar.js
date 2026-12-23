import { drawHeight } from './tactical-map.js';

const directions=Array.from({length:24},(_,i)=>[Math.cos(i*Math.PI/12),Math.sin(i*Math.PI/12)]);

// Both ends of a connector are already protected by the disk checks.
// Reject costly detours unless the segment would cross another badge.
function cutsDisk(dx,dy,x,y,r) {
  const t=dx*x+dy*y, len2=dx*dx+dy*dy;
  return t>0 && t<len2 && (dx*y-dy*x)**2<len2*(r+2)**2;
}

function crosses(pins,p,dx,dy) {
  for(const q of pins) {
    if(q===p) break;
    if(cutsDisk(dx,dy,q.x+q.dx-p.x,q.y+q.dy-p.y,q.radius) ||
       cutsDisk(q.dx,q.dy,p.x+dx-q.x,p.y+dy-q.y,p.radius)) return true;
  }
  return false;
}

// The player, north and the small contact dots never move for a label.
// Insertion order gives the active beacon first choice, then the planned
// destination and the two squad numbers. Units are radar canvas pixels.
export function layoutRadar(pins,{c,north,contacts=[]},previous) {
  const occupied=[{x:c,y:c,r:15},{...north,r:12},...contacts];
  for(const p of pins) occupied.push({x:p.x,y:p.y,r:5.5});
  const fits=(x,y,r)=>{
    if((x-c)**2+(y-c)**2>(c-r-3)**2) return false;
    for(const q of occupied) {
      if((x-q.x)**2+(y-q.y)**2<(q.r+r+3)**2) return false;
    }
    return true;
  };
  for(const p of pins) {
    const {x,y,radius:r,text}=p;
    const lift=Math.abs(p.delta)>1.8 ? -Math.sign(p.delta)*(r+7) : 0;
    const [sx,sy]=text==='1' ? [-1,0] : text==='2' ? [1,0] : p.future ? [0,1] : [0,-1];
    // Prefer the previous offset through small movements. Re-evaluate
    // after a sharp turn or a jump to a different reinforcement point.
    const old=previous.get(text);
    const near=old && (old.x-x)**2+(old.y-y)**2<42**2;
    const ax=near ? old.dx : 0, ay=near ? old.dy : 0;
    p.dx=p.dy=0;
    let best=Infinity;
    for(let d=r+12;d<c && d*d<best;d+=3) {
      for(const [ux,uy] of directions) {
        const dx=d*ux, dy=d*uy;
        if(!fits(x+dx,y+dy,r) || (lift && !fits(x+dx,y+dy+lift,10))) continue;
        // Keep the connector short, with a consistent side for each tag.
        const length=d*d+140*Math.max(0,d-r-21);
        const movement=(dx-ax)**2+(dy-ay)**2;
        let cost=length+1.7*movement+d*10*(1-ux*sx-uy*sy);
        if(cost>=best) continue;
        if(crosses(pins,p,dx,dy)) cost+=38000;
        if(cost>=best) continue;
        p.dx=dx; p.dy=dy; best=cost;
      }
    }
    occupied.push({x:x+p.dx,y:y+p.dy,r});
    if(lift) occupied.push({x:x+p.dx,y:y+p.dy+lift,r:10});
  }
  previous.clear();
  for(const p of pins) previous.set(p.text,p);
}

const ink='#061422';
function badge(ctx,p) {
  const x=p.x+p.dx,y=p.y+p.dy,r=p.radius;
  ctx.beginPath();
  if(p.ally) ctx.arc(x,y,r,0,Math.PI*2);
  else {
    // The same hexagon as the overhead beacon. Squad numbers get a dark disk.
    for(let i=0;i<6;i++) {
      const angle=i*Math.PI/3;
      ctx.lineTo(x+r*Math.sin(angle),y-r*Math.cos(angle));
    }
    ctx.closePath();
  }
  ctx.lineWidth=3;
  ctx.strokeStyle=p.ally?p.color:ink;ctx.fillStyle=p.ally?ink:p.color;
  ctx.fill();ctx.stroke();
  // Round badges have room for taller digits. Narrow the letters to
  // leave a margin at the sloped edges of the hexagons.
  const font=r*(p.ally ? 1.84 : r>=20 ? 1.6 : 1.5);
  ctx.font='bold '+Math.round(font)+'px "Segoe UI",Arial,sans-serif';
  ctx.fillStyle=p.ally?p.color:ink;
  ctx.fillText(p.text,x,y+(r<16?1:2),r*(p.ally?1.18:1.02));
  drawHeight(ctx,x,y,r,p.delta,p.color);
}

export function drawSignalLabels(plot,pins,previous) {
  const {ctx,clip}=plot;
  layoutRadar(pins,clip,previous);
  ctx.save();
  ctx.lineCap='round';ctx.lineJoin='round';
  // Draw every connector underneath all dots, digits and height arrows.
  for(const p of pins) {
    ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x+p.dx,p.y+p.dy);
    ctx.strokeStyle=ink;ctx.lineWidth=6;ctx.stroke();
    ctx.strokeStyle=p.color;ctx.lineWidth=3;ctx.stroke();
  }
  for(const p of pins) {
    ctx.beginPath();ctx.arc(p.x,p.y,5.5,0,Math.PI*2);
    ctx.fillStyle=p.color;ctx.fill();
    ctx.strokeStyle=ink;ctx.lineWidth=2.5;ctx.stroke();
  }
  ctx.textAlign='center';ctx.textBaseline='middle';
  for(const p of pins) badge(ctx,p);
  ctx.restore();
}
