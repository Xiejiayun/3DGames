import { drawHeight } from './tactical-map.js';
import { drawRadarLeaders } from './radar-layout.js';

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
  drawRadarLeaders(ctx,pins,clip,previous);
  ctx.save();
  ctx.lineJoin='round';
  ctx.textAlign='center';ctx.textBaseline='middle';
  for(const p of pins) badge(ctx,p);
  ctx.restore();
}
