import { RANGE } from './range-rules.js';

const radius=.9, colors={bulls:'#ffd270',outer:'#87eaff',miss:'#ff968c'};

export function shotGroup(samples,slot) {
  const marks=[];
  const info={shots:0,hits:0,bulls:0,outer:0,miss:0,dark:0,hidden:0};
  let distance=0;
  for(const s of samples) {
    if(slot && s.slot!==slot) continue;
    ++info.shots;
    const kind=s.value===3 ? 'bulls' : s.value ? 'outer' : 'miss';
    ++info[kind];
    if(s.dark) ++info.dark;
    if(!s.point) continue;
    const {side,height}=s.point;
    const error=Math.hypot(side,height);
    if(s.value) { distance+=error; ++info.hits; }
    if(error<=radius) marks.push({side,height,kind});
  }
  info.hidden=info.shots-marks.length;
  info.mean=info.hits ? Math.round(100*distance/info.hits)+' cm' : '—';
  return {info,marks};
}

function draw(canvas,marks) {
  const ctx=canvas.getContext('2d'), half=canvas.width/2, scale=(half-16)/radius;
  ctx.setTransform(1,0,0,1,half,half);
  ctx.clearRect(-half,-half,2*half,2*half);
  const ring=(r,color,fill)=>{
    ctx.beginPath();ctx.arc(0,0,scale*r,0,2*Math.PI);
    if(fill) {ctx.fillStyle=fill;ctx.fill();}
    ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke();
  };
  ctx.setLineDash([5,7]);ring(radius,'#66879a');ctx.setLineDash([]);
  ring(RANGE.radius,'#96c4df','#143047');
  ring((RANGE.bull+RANGE.radius)/2,'#426379');
  ring(RANGE.bull,'#f4c575','#55442a');
  ctx.beginPath();ctx.moveTo(0,-half+10);ctx.lineTo(0,half-10);
  ctx.moveTo(-half+10,0);ctx.lineTo(half-10,0);
  ctx.strokeStyle='#b8e3ff59';ctx.stroke();
  for(const {side,height,kind} of marks) {
    const x=side*scale,y=-height*scale;
    ctx.fillStyle=colors[kind];
    ctx.strokeStyle='#04101f';ctx.lineWidth=2.5;
    ctx.beginPath();
    if(kind==='miss') {
      ctx.moveTo(x-7,y-7);ctx.lineTo(x+7,y+7);
      ctx.moveTo(x+7,y-7);ctx.lineTo(x-7,y+7);
      ctx.strokeStyle=colors.miss;ctx.lineWidth=5;ctx.stroke();
    } else {
      if(kind==='bulls') {
        ctx.moveTo(x,y-10);ctx.lineTo(x+10,y);ctx.lineTo(x,y+10);ctx.lineTo(x-10,y);ctx.closePath();
      } else ctx.arc(x,y,8,0,Math.PI*2);
      ctx.fill();ctx.stroke();
    }
  }
}

export function renderGroup(board,samples,tr) {
  const create=(tag,cls)=>{
    const el=document.createElement(tag);
    if(cls) el.className=cls;
    return el;
  };
  const panel=create('section','shot-report'), filters=create('div','shot-filters');
  panel.setAttribute('aria-label',tr('range.group'));
  const body=create('div','shot-body'), canvas=create('canvas'), details=create('div','shot-stats');
  canvas.width=canvas.height=480;
  canvas.setAttribute('role','img');
  details.setAttribute('aria-live','polite');
  const caption=create('p');
  body.append(canvas,details);
  panel.append(filters,body,caption);
  board.replaceChildren(panel);

  function select(slot) {
    for(const button of filters.children) button.setAttribute('aria-pressed',String(button.dataset.gun===slot));
    const {info,marks}=shotGroup(samples,slot);
    draw(canvas,marks);
    canvas.setAttribute('aria-label',tr('range.chart',info));
    const title=create('strong');
    title.textContent=(slots.length===1 ? tr('slot.'+slot)+' · ' : '')+tr('st.shots',info);
    details.replaceChildren(title);
    for(const key of ['bulls','outer','miss','mean']) {
      const row=create('div'), number=create('b'),label=create('span');
      const symbol={bulls:'◆',outer:'●',miss:'×'}[key];
      if(symbol) {
        const icon=create('i');icon.style.color=colors[key];icon.textContent=symbol;
        icon.setAttribute('aria-hidden','true');label.append(icon);
      }
      label.append(tr('group.'+key));number.textContent=String(info[key]);
      row.append(label,number);details.append(row);
    }
    caption.textContent=tr('range.plot')+(info.hidden?' '+tr('range.hidden',info):'');
  }

  const slots=['pistol','ar','sniper'].filter(slot=>samples.some(s=>s.slot===slot));
  filters.hidden=slots.length<2;
  if(!filters.hidden) for(const slot of ['',...slots]) {
    const button=create('button');
    button.type='button';
    button.dataset.gun=slot;
    button.textContent=tr(slot?'slot.'+slot:'group.all');
    button.addEventListener('click',()=>select(slot));
    filters.append(button);
  }
  select(slots.length===1?slots[0]:'');
}
