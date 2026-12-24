import { SMOKE, forecastSmoke, smokeDensity } from './smoke.js';
import { drawRadarLeaders } from './radar-layout.js';

// The same district image backs the rotating radar and the north-up map.
// Keep suspended decks separate so a street under a bridge stays legible.
export function isOverpass(c) {
  return !c.kind && c.minY>1.8 && c.maxY-c.minY<1 &&
    c.maxX-c.minX>3 && c.maxZ-c.minZ>3;
}

// Both maps show the smoke at eye level. Cache an unrotated slice so
// turning the radar or opening the route sheet only changes the transform.
const slices=new WeakMap(), pixels=40;
// Keep the outline and hatching inside the same connected space as the
// smoke. In particular a deck above street level can hide the whole call.
function hatch(data) {
  const stride=pixels*4;
  for(let row=0,i=3;row<pixels;row++) for(let col=0;col<pixels;col++,i+=4) {
    if(!data[i]) continue;
    const rim=!col || !row || col===pixels-1 || row===pixels-1 ||
      !data[i-4] || !data[i+4] || !data[i-stride] || !data[i+stride];
    const lit=rim || (row+col)%9<3;
    data[i-3]=lit?128:7; data[i-2]=lit?250:64; data[i-1]=lit?215:67;
    data[i]=rim?245:lit?195:120;
  }
}

function smokeSlice(cloud,eyeY,forecast=false) {
  let layer=slices.get(cloud);
  if(!layer) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=pixels;
    // Copying a GPU-backed slice into the software radar forces a readback.
    const ctx=canvas.getContext('2d',{willReadFrequently:true}), image=ctx.createImageData(pixels,pixels);
    if(!forecast) for(let i=0;i<image.data.length;i+=4) {
      image.data[i]=196; image.data[i+1]=207; image.data[i+2]=220;
    }
    layer={canvas,ctx,image};
    slices.set(cloud,layer);
  }
  const {x,z,r,space,cy}=cloud;
  if(layer.r===r && layer.x===x && layer.z===z && layer.cy===cy && layer.space===space &&
      Math.abs(layer.eyeY-eyeY)<.05) return layer.visible ? layer.canvas : null;
  const step=2*r/pixels, data=layer.image.data;
  let visible=false;
  for(let row=0,i=3;row<pixels;row++) for(let col=0;col<pixels;col++,i+=4) {
    const density=smokeDensity(cloud,x-r+(col+.5)*step,eyeY,z-r+(row+.5)*step);
    data[i]=forecast ? Number(density>SMOKE.screen) : Math.min(146,density*320);
    if(data[i]) visible=true;
  }
  if(visible) {
    if(forecast) hatch(data);
    layer.ctx.putImageData(layer.image,0,0);
  }
  Object.assign(layer,{x,z,r,space,cy,eyeY,visible});
  return visible ? layer.canvas : null;
}

export function drawDistrict(ctx,game) {
  const {map,player,grenades}=game,height=player.body.pos.y,eyeY=player.eye.y;
  ctx.drawImage(map.mapCanvas,0,0);
  const s=map.mapScale, origin=map.mapOrigin;
  ctx.save();
  for(const deck of map.overpasses) {
    const x=(deck.minX-origin.x)*s, y=(deck.minZ-origin.z)*s;
    const w=(deck.maxX-deck.minX)*s, h=(deck.maxZ-deck.minZ)*s;
    const above=deck.maxY-height>1.8;
    ctx.globalAlpha=above ? .2 : 1;
    ctx.fillStyle=deck.mapColor;
    ctx.fillRect(x,y,w,h);
    ctx.globalAlpha=above ? .75 : 1;
    ctx.setLineDash(above ? [7,5] : []);
    ctx.lineWidth=above ? 1.8 : 2.5;
    ctx.strokeStyle=above ? '#95c8de' : '#d2edf4';
    ctx.strokeRect(x,y,w,h);
  }
  ctx.restore();
  // Underlay friendly forecasts, then paint real smoke from either side.
  let next=null;
  for(const gr of grenades.list) {
    if(gr.type!=='smoke' || gr.dead || gr.cloud?.age>=SMOKE.grow ||
        (gr.owner && (!game.signalMode || gr.owner.team!=='home'))) continue;
    const c=forecastSmoke(game,gr),r=c.r,remaining=c.fullAt-gr.age;
    if(!r || remaining<=1e-7 || Math.abs(c.cy-eyeY)>r) continue;
    const image=smokeSlice(c,eyeY,true);
    if(!image) continue;
    ctx.save();
    ctx.globalAlpha=Math.min(1,remaining/.6);
    ctx.drawImage(image,(c.x-r-origin.x)*s,(c.z-r-origin.z)*s,2*r*s,2*r*s);
    ctx.restore();
    if(!next) next={count:1,remaining};
    else {next.count++;next.remaining=Math.min(remaining,next.remaining);}
  }
  for(const cloud of grenades.clouds) {
    const r=cloud.r;
    if(r<.01 || Math.abs(cloud.cy-eyeY)>r) continue;
    const image=smokeSlice(cloud,eyeY);
    if(image) ctx.drawImage(image,(cloud.x-r-origin.x)*s,(cloud.z-r-origin.z)*s,2*r*s,2*r*s);
  }
  return next;
}

export function drawHeight(ctx,x,y,r,delta,color,size=1,opacity=1) {
  if(Math.abs(delta)<=1.8) return;
  const dir=Math.sign(delta);
  ctx.save();
  ctx.translate(x,y-dir*r);
  ctx.scale(size,-dir*size);
  ctx.globalAlpha=opacity;
  ctx.lineWidth=8;
  ctx.lineCap='round';
  ctx.lineJoin='round';
  ctx.strokeStyle='#07121e';
  ctx.beginPath();
  ctx.moveTo(-7,4);
  ctx.lineTo(0,10);
  ctx.lineTo(7,4);
  ctx.stroke();
  ctx.lineWidth=4;
  ctx.strokeStyle=color;
  ctx.stroke();
  ctx.restore();
}

// The paused map can move the whole pin to provide a usable tap target.
// The live radar keeps the dot fixed and can lead to a separate label.
export function placeLabel(canvas,occupied,anchor,r,delta,size,tap=0) {
  const extra=Math.abs(delta)>1.8 ? 13*size : 0;
  const margin=r+2*size;
  const minY=margin+(delta>0?extra:0), maxY=canvas.height-margin-(delta<0?extra:0);
  const {x,y}=anchor;
  const nearby=occupied.reduce((best,q)=>Math.hypot(q.x-x,q.y-y)<Math.hypot(best.x-x,best.y-y)?q:best,occupied[0]||anchor);
  const start=x===nearby.x && y===nearby.y ? -Math.PI/2 : Math.atan2(y-nearby.y,x-nearby.x);
  // Search from the true position outwards, favouring the side away from
  // the nearest marker. Leave enough space for the selected ring and caret.
  let best,clearance=-Infinity;
  scan: for(let ring=0;ring<=22;ring++) {
    for(let i=0;i<(ring?16:1);i++) {
      const angle=start+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/8;
      const px=Math.max(margin,Math.min(canvas.width-margin,x+Math.cos(angle)*ring*5*size));
      const py=Math.max(minY,Math.min(maxY,y+Math.sin(angle)*ring*5*size));
      let gap=Infinity;
      for(const q of occupied) gap=Math.min(gap,Math.hypot(px-q.x,py-q.y)-q.r-r-extra);
      if(gap>clearance) { best={x:px,y:py}; clearance=gap; }
      if(gap>=5*size) break scan;
    }
  }
  // Several cases can land on the same corner. If the local search ran
  // out of room, find a nearby tap target on the sheet, still joined to
  // its real position by a leader. Never move an existing mission pin.
  if(tap && occupied.some(q=>Math.hypot(q.x-best.x,q.y-best.y)<tap)) {
    const w=canvas.width-2*margin,h=maxY-minY;
    const cols=Math.max(1,Math.ceil(w/(tap*.28))),rows=Math.max(1,Math.ceil(h/(tap*.28)));
    const room=(px,py)=>{
      let gap=tap*tap;
      for(const q of occupied) gap=Math.min(gap,(px-q.x)**2+(py-q.y)**2);
      return gap;
    };
    let space=room(best.x,best.y),cost=(best.x-x)**2+(best.y-y)**2;
    for(let i=0;i<=cols;i++) for(let j=0;j<=rows;j++) {
      const px=margin+w*i/cols,py=minY+h*j/rows,d=(px-x)**2+(py-y)**2;
      if(space===tap*tap && d>=cost) continue;
      const gap=room(px,py);
      if(gap>space || (gap===space && d<cost)) {best={x:px,y:py};space=gap;cost=d;}
    }
  }
  occupied.push({...best,r:r+extra});
  return best;
}

// At phone size the check and lightning glyphs can shrink to one
// dark pixel in a fallback font. Draw these two signs with solid strokes.
function radarSymbol(ctx,text,r) {
  ctx.fillStyle=ctx.strokeStyle='#061422';
  ctx.lineJoin='round';
  if(text==='✓') {
    ctx.lineWidth=.33*r;ctx.lineCap='round';
    ctx.beginPath();
    ctx.moveTo(-.53*r,-.02*r);
    ctx.lineTo(-.13*r,.38*r);
    ctx.lineTo(.52*r,-.39*r);
    ctx.stroke();
  } else if(text==='↯' || text.length>1) {
    // Longer rebinding names still appear over the relay and on the map.
    ctx.beginPath();
    ctx.moveTo(-.05*r,-.7*r);
    ctx.lineTo(.39*r,-.7*r);
    ctx.lineTo(.1*r,-.16*r);
    ctx.lineTo(.52*r,-.16*r);
    ctx.lineTo(-.25*r,.74*r);
    ctx.lineTo(-.09*r,.12*r);
    ctx.lineTo(-.52*r,.12*r);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='bold '+Math.round(r*1.82)+'px "Segoe UI",Arial,sans-serif';
    if(text==='1') {
      ctx.lineWidth=.072*r;
      ctx.strokeText(text,0,2,1.18*r);
    }
    ctx.fillText(text,0,2,1.18*r);
  }
}

// Scale symbols independently of the terrain. At the smallest supported
// viewport a fixed 20-pixel number used to shrink to three CSS pixels.
export class TacticalPlot {
  constructor(ctx,project,player,clip=null,scale=1) {
    this.ctx=ctx;
    this.project=project;
    this.player=player;
    this.clip=clip;
    this.size=clip ? 1 : Math.min(3.6,Math.max(1,.65/scale));
    this.labels=[];
    if(!clip) {
      this.occupied=[{...project(player.x,player.z),r:16*this.size}];
      this.tap=Math.min(24/scale,52*this.size);
    }
  }

  route(path,color,from=this.player,dotted=from!==this.player) {
    if(!path.length) return;
    const {ctx,project,size}=this;
    const start=project(from.x,from.z);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(start.x,start.y);
    for(const step of path) {
      const p=project(step.x,step.z);
      ctx.lineTo(p.x,p.y);
    }
    ctx.lineCap='round';
    ctx.lineJoin='round';
    ctx.lineWidth=6*size;
    ctx.strokeStyle='#07101ba6';
    ctx.stroke();
    ctx.setLineDash(dotted ? [size,6*size] : [7*size,6*size]);
    ctx.strokeStyle=color;
    ctx.lineWidth=3*size;
    ctx.stroke();
    ctx.restore();
  }

  radarPoint(point,padding) {
    const {c,range}=this.clip;
    const {x,y}=this.project(point.x,point.z), dx=x-c, dy=y-c;
    const height=Math.abs(point.y-this.player.y)>1.8 ? 13 : 0;
    const reach=Math.min(range,c-padding-height-2);
    const ratio=Math.min(1,reach/(Math.hypot(dx,dy)||1));
    return {x:c+dx*ratio,y:c+dy*ratio};
  }

  pin(point,text,color,radius,selected=false,icon=null,reserve=0) {
    const {ctx,project,clip,size,player}=this;
    const padding=(radius+(selected?5:0))*size, delta=point.y-player.y;
    const pin={radius,padding,delta,color,text,selected,icon};
    if(clip) {
      // Project at the original radius. A compact HUD can enlarge the
      // number without shifting the target or changing a map tap.
      const at=this.radarPoint(point,padding);
      if(clip.compact && text) { pin.radius+=4; pin.padding+=4; }
      // The corners of an unselected supply case extend past its sides.
      const r=reserve && !selected ? Math.ceil(radius*1.2) : pin.padding;
      this.labels.push({...at,point,pin,text,color,delta,radius:r,arrowAt:pin.padding,
        priority:selected ? 0 : reserve ? 2 : 1});
      return at;
    }
    const anchor=project(point.x,point.z);
    const {x,y}=anchor;
    const at=placeLabel(ctx.canvas,this.occupied,anchor,Math.max(padding,reserve*size),delta,size,reserve?this.tap:0);
    if(Math.hypot(at.x-x,at.y-y)>padding) {
      ctx.save();
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(at.x,at.y);
      ctx.strokeStyle='#061422';ctx.lineWidth=5*size;ctx.stroke();
      ctx.strokeStyle=color;ctx.lineWidth=2*size;ctx.stroke();
      ctx.restore();
    }
    this.labels.push({at,pin});
    return at;
  }

  drawLabels(previous) {
    if(this.clip) {
      if(!this.labels.length) { previous.clear(); return; }
      this.labels.sort((a,b)=>a.priority-b.priority);
      drawRadarLeaders(this.ctx,this.labels,this.clip,previous);
      for(const p of this.labels) this.drawPin(p.x+p.dx,p.y+p.dy,p.pin);
      return;
    }
    // Paint over connector lines so that a later label cannot cross a digit.
    for(const {at,pin} of this.labels) this.drawPin(at.x,at.y,pin);
  }

  drawPin(x,y,{radius,padding,delta,color,text,selected,icon}) {
    const {ctx,size}=this;
    if(icon) {
      const r=radius*size;
      if(selected) {
        ctx.save();
        ctx.beginPath();ctx.arc(x,y,padding,0,Math.PI*2);
        ctx.strokeStyle='#07121e';ctx.lineWidth=6*size;ctx.stroke();
        ctx.strokeStyle='#fff';ctx.lineWidth=3*size;ctx.stroke();
        ctx.restore();
      }
      ctx.drawImage(icon,x-r,y-r,2*r,2*r);
      drawHeight(ctx,x,y,padding,delta,color,size);
      return;
    }
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(size,size);
    ctx.fillStyle=color;
    ctx.strokeStyle='#061422';
    ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);ctx.fill();ctx.stroke();
    if(selected) {
      ctx.strokeStyle='#fff';
      ctx.beginPath();ctx.arc(0,0,radius+5,0,Math.PI*2);ctx.stroke();
    }
    if(text && this.clip) radarSymbol(ctx,text,radius);
    else if(text) {
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font='bold 20px sans-serif';
      ctx.fillStyle='#061422';
      ctx.fillText(text,0,1,2*radius-3);
    }
    ctx.restore();
    drawHeight(ctx,x,y,padding,delta,color,size);
    return {x,y};
  }
}
