import { Vector3 } from 'three';
import { RANGE, slideOffset } from './range-rules.js';
import { rangeSplits } from './range-pace.js';
import { reviewTargets } from './replay-tape.js';

export function signedPoints(points) {
  return (points>0 ? '+' : points<0 ? '−' : '±')+Math.abs(points);
}

function difference(points) {
  const el=document.createElement('strong');
  el.textContent=signedPoints(points);
  el.className=points>0?'ahead':points<0?'behind':'';
  return el;
}

export function renderSplits(panel,round,best,tr,replay) {
  panel.hidden=round.remaining>0 || !!round.attempt;
  panel.replaceChildren();
  if(panel.hidden) return;
  const title=document.createElement('span'),heading=document.createElement('div');
  title.id='split-title';
  title.textContent=tr('range.splits');
  heading.append(title);
  if(best) {
    const points=best[best.length-1][1],comparison=document.createElement('span');
    comparison.append(tr('range.compare',{points})+' ',difference(round.points-points));
    heading.append(comparison);
  }
  const row=document.createElement('div'),tape=replay.tape;
  row.className='split-row';
  row.classList.toggle('comparing',!!best);
  const splits=rangeSplits(round,best);
  const max=Math.max(1,...splits.map(s=>Math.max(s.points,s.best??0)));
  for(const [i,split] of splits.entries()) {
    const button=document.createElement('button'),time=document.createElement('span');
    const score=document.createElement('b'),bar=document.createElement('i');
    const {start,end,at,points}=split;
    let label=tr('range.interval',split);
    button.type='button';
    button.dataset.split=String(i);
    time.textContent=start+'–'+end+'s';
    score.textContent=String(points);
    button.append(time,score);
    bar.style.setProperty('--points',points/max*100+'%');
    if(best) {
      button.append(difference(points-split.best));
      bar.style.setProperty('--previous',split.best/max*100+'%');
      label+=' · '+tr('range.prior',split);
    }
    button.append(bar);
    button.setAttribute('aria-controls','replay');
    button.setAttribute('aria-label',label);
    button.title=label;
    button.disabled=tape.recording || tape.duration<.5 || !Number.isFinite(at) ||
      at<tape.startTime || at>tape.startTime+tape.duration;
    button.addEventListener('click',()=>replay.open({track:tape,split:i,at}));
    row.append(button);
  }
  panel.append(heading,row);
}

const radius=.9, colors={bulls:'#ffd270',outer:'#87eaff',miss:'#ff968c'};

export function shotGroup(samples,slot) {
  const marks=[],shots=[];
  const info={shots:0,hits:0,bulls:0,outer:0,miss:0,dark:0,hidden:0};
  let distance=0;
  for(const [shot,s] of samples.entries()) {
    if(slot && s.slot!==slot) continue;
    shots.push(shot);
    ++info.shots;
    const kind=s.value===3 ? 'bulls' : s.value ? 'outer' : 'miss';
    ++info[kind];
    if(s.dark) ++info.dark;
    if(!s.point) continue;
    const {side,height}=s.point;
    const error=Math.hypot(side,height);
    if(s.value) { distance+=error; ++info.hits; }
    if(error<=radius) marks.push({side,height,kind,shot});
  }
  info.hidden=info.shots-marks.length;
  info.mean=info.hits ? Math.round(100*distance/info.hits)+' cm' : '—';
  return {info,marks,shots};
}

// The same scale drives rendering and picking. Prefer the nearest point.
// Repeated taps on indistinguishable marks cycle through their shot numbers.
const extent=480, pixelsPerMeter=(extent/2-16)/radius;
export function pickShot(marks,x,y,width,current,units=pixelsPerMeter) {
  if(!width) return;
  const scale=width/extent*units;
  let best=Infinity;
  const near=[];
  for(const m of marks) {
    const d=Math.hypot(x-scale*m.side,y+scale*m.height);
    if(d>16) continue;
    best=Math.min(best,d);
    near.push({d,shot:m.shot});
  }
  if(!near.length) return;
  const group=near.filter(m=>m.d<=best+2);
  const at=group.findIndex(m=>m.shot===current);
  return at<0 ? group.find(m=>m.d===best).shot : group[(at+1)%group.length].shot;
}

// Compare two rays against the same target plane at trigger time. A
// blocked shot has no comparable impact on that plane.
export function shotOffsets({aim,point}) {
  return {
    aim:aim ? Math.hypot(aim.side,aim.height) : null,
    shift:aim && point ? Math.hypot(aim.side-point.side,aim.height-point.height) : null,
  };
}

function lengthLabel(m) {
  if(m==null) return '—';
  if(m>=1) return m.toFixed(m>=10?1:2)+' m';
  if(m>1e-6 && m<.001) return '<1 mm';
  if(m>=.001 && m<.1) return Math.round(m*1000)+' mm';
  return Math.round(m*100)+' cm';
}

function showAim(ctx,aim,selected) {
  if(!aim || Math.hypot(aim.side,aim.height)>radius) return;
  const x=aim.side*pixelsPerMeter,y=-aim.height*pixelsPerMeter;
  const dx=selected ? selected.side*pixelsPerMeter-x : 0;
  const dy=selected ? -selected.height*pixelsPerMeter-y : 0;
  const length=Math.hypot(dx,dy);
  ctx.save();
  ctx.translate(x,y);
  if(length>35) {
    ctx.beginPath();
    ctx.moveTo(dx*15/length,dy*15/length);
    ctx.lineTo(dx*(1-16/length),dy*(1-16/length));
    ctx.strokeStyle='#061421';ctx.lineWidth=5;ctx.stroke();
    ctx.setLineDash([6,5]);ctx.strokeStyle='#91ffcd';ctx.lineWidth=3;ctx.stroke();
    ctx.setLineDash([]);
  }
  // Keep the middle of a near-perfect hit visible between the four ticks.
  const inner=selected && length<15 ? 9 : 3;
  ctx.beginPath();
  for(let i=0;i<4;i++) {
    ctx.moveTo(inner,0);ctx.lineTo(16,0);
    ctx.rotate(Math.PI/2);
  }
  ctx.lineWidth=7;ctx.strokeStyle='#071a23';ctx.stroke();
  ctx.lineWidth=4;ctx.strokeStyle='#91ffcd';ctx.stroke();
  ctx.restore();
}

// Read the original sight line at each saved pose. All plates move in
// parallel, so only the sideways distance depends on the sampled time.
const trailSeconds=.4;
export function aimTrail(samples,shot,tape) {
  const {aim,lane,at}=samples[shot],round=tape.practice;
  if(!aim || at<=0 || !round?.motion || !tape.count || Math.hypot(aim.side,aim.height)>radius) return [];
  const start=at-trailSeconds;
  let handoff=-Infinity;
  for(let i=shot-1;i>=0 && samples[i].at>=start;i--) {
    // A scoring frame still contains the previous target's trigger pose.
    if(samples[i].value) { handoff=samples[i].at;break; }
  }
  const target=round.targets[lane],eye=new Vector3(),dir=new Vector3();
  const trail=[{time:at,side:aim.side,height:aim.height}];
  let previous=at;
  for(let i=tape.count-1;i>=0;i--) {
    const {time}=tape.at(i);
    if(time>=at-1e-7) continue;
    if(time<start-1e-7 || time<tape.startTime-1e-7 || time<=handoff+1e-7 || previous-time>.1+1e-7) break;
    tape.sightAt(i,eye,dir);
    const point=round.project(target,eye.x,eye.y,eye.z,dir.x,dir.y,dir.z,420);
    if(!point) break;
    const side=point.side+target.offset-slideOffset(round.motion,lane,time),height=point.height;
    if(Math.hypot(side,height)>radius) break;
    trail.push({time,side,height});
    previous=time;
  }
  return trail.length>1 ? trail.reverse() : [];
}

function drawTrail(ctx,trail) {
  if(!trail.length) return;
  const scale=pixelsPerMeter, end=trail[trail.length-1].time;
  ctx.save();
  ctx.lineWidth=4;
  ctx.lineCap='round';
  ctx.strokeStyle=ctx.fillStyle='#91ffcd';
  for(let i=1;i<trail.length;i++) {
    const a=trail[i-1],b=trail[i];
    ctx.globalAlpha=.88-.64*(end-a.time)/trailSeconds;
    ctx.beginPath();
    ctx.moveTo(a.side*scale,-a.height*scale);
    ctx.lineTo(b.side*scale,-b.height*scale);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(a.side*scale,-a.height*scale,3.5,0,2*Math.PI);
    ctx.fill();
  }
  ctx.restore();
}

// Only compare recorded sights. A segment can cross the centre
// between poses even if the player never held the reticle there.
export function closestAim(trail) {
  let best=-1,miss=Infinity;
  for(let i=trail.length-1;i>=0;i--) {
    const {side,height}=trail[i],d=side*side+height*height;
    if(d<miss-1e-10) { best=i;miss=d; }
  }
  return best;
}

function highlightAim(ctx,point) {
  const s=pixelsPerMeter,x=point.side*s,y=-point.height*s;
  ctx.save();
  ctx.translate(x,y);
  const r=Math.min(18,extent/2-5-Math.max(Math.abs(x),Math.abs(y)));
  ctx.beginPath();
  for(let i=0;i<4;i++) {
    ctx.moveTo(.4*r,-r);ctx.lineTo(r,-r);ctx.lineTo(r,-.4*r);
    ctx.rotate(Math.PI/2);
  }
  ctx.strokeStyle='#04101f';ctx.lineWidth=8;ctx.stroke();
  ctx.strokeStyle='#81ebff';ctx.lineWidth=4;ctx.stroke();
  ctx.restore();
}

function aimHistory(create,tr,replay,selection) {
  const row=create('section','aim-history'), control=create('label','aim-control');
  const name=create('span'),time=create('b'),rail=create('span','aim-rail');
  const slider=create('input'),review=create('button','aim-review');
  const label=create('span'),distance=create('b');
  name.textContent=tr('group.trail');
  rail.setAttribute('aria-hidden','true');
  slider.type='range';slider.dataset.aimStep='';
  slider.min='0';slider.step='1';
  slider.setAttribute('aria-label',name.textContent);
  review.type='button';
  review.setAttribute('aria-controls','replay');
  review.append(label,distance);
  control.append(name,time,rail,slider);row.append(control,review);
  let trail,target,paint,closest;
  function select() {
    const i=slider.valueAsNumber,point=trail[i];
    if(!point) return;
    selection.aimTime=point.time;
    const ms=Math.round((trail.at(-1).time-point.time)*1000);
    time.textContent=ms ? '−'+ms+' ms' : tr('group.trigger');
    distance.textContent=lengthLabel(Math.hypot(point.side,point.height));
    label.textContent=tr(i===closest ? 'group.closest' : 'group.moment');
    const value=[time.textContent,label.textContent,distance.textContent].join(' · ');
    slider.setAttribute('aria-valuetext',value);
    review.setAttribute('aria-label',tr('group.showMoment',{time:time.textContent,distance:distance.textContent}));
    for(const [j,tick] of [...rail.children].entries())tick.classList.toggle('current',j===i);
    paint(point);
  }
  slider.addEventListener('input',select);
  slider.addEventListener('keydown',e=>{
    if(['Enter','Space'].includes(e.code)) {
      e.preventDefault();e.stopPropagation();
      if(!e.repeat) review.click();
    } else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','PageUp','PageDown','Home','End'].includes(e.code))
      e.stopPropagation();
  });
  review.addEventListener('click',()=>{
    if(!target || row.hidden) return;
    const point=trail[slider.valueAsNumber];
    replay.open({track:replay.tape,event:target.event,
      aimMoment:{at:point.time,gap:time.textContent,distance:distance.textContent}});
  });
  return {row,show(points,clip,draw,keep) {
    trail=points;target=clip;paint=draw;
    const best=closestAim(trail);
    row.hidden=!clip || best<0 || points.length<2;
    if(row.hidden) { selection.aimTime=null;paint(null);return; }
    closest=best;
    const saved=keep ? trail.findIndex(p=>p.time===selection.aimTime) : -1;
    slider.max=String(trail.length-1);
    slider.value=String(saved<0 ? closest : saved);
    rail.replaceChildren(...trail.map((p,i)=>{
      const tick=create('i');
      tick.classList.toggle('closest',i===closest);
      tick.style.left=100*i/(trail.length-1)+'%';
      return tick;
    }));
    select();
  }};
}

// Keep the marks at their normal pixel sizes. Only distances on the
// plate are magnified. Pick a labelled radius that fits the entire
// footprint and leaves room for the impact ring even on an edge shot.
export function shotDetail({aim,point,spread}) {
  if (!aim || !point || !(spread?.max>0)) return null;
  const reach=spread.max*1.14;
  const unit=10**Math.floor(Math.log10(reach));
  const span=unit*[1,2,5,10].find(n=>n*unit>=reach);
  const scale=radius/span;
  const project=p=>({side:(p.side-aim.side)*scale,height:(p.height-aim.height)*scale});
  return {span,scale,project};
}

function offChart(ctx,point) {
  ctx.save();
  ctx.rotate(-Math.atan2(point.height,point.side));
  ctx.translate(radius*pixelsPerMeter-5,0);
  ctx.beginPath();ctx.moveTo(-17,-11);ctx.lineTo(0,0);ctx.lineTo(-17,11);
  ctx.strokeStyle='#04101f';ctx.lineWidth=10;ctx.stroke();
  ctx.strokeStyle='#81ebff';ctx.lineWidth=5;ctx.stroke();
  ctx.restore();
}

function drawSpread(ctx,area) {
  if (!area) return;
  const scale=pixelsPerMeter;
  ctx.save();
  ctx.beginPath();
  ctx.arc(0,0,radius*scale,0,2*Math.PI);
  ctx.clip();
  ctx.beginPath();
  ctx.ellipse(area.side*scale,-area.height*scale,area.major*scale,area.minor*scale,-area.angle,0,2*Math.PI);
  ctx.fillStyle='#bc9dff20';ctx.fill();
  if (area.minor*scale>13) ctx.setLineDash([9,5]);
  ctx.lineWidth=3;ctx.strokeStyle='#cfb4ff';ctx.stroke();
  ctx.restore();
}

function draw(canvas,marks,current,sample,trail,preview,detail) {
  const ctx=canvas.getContext('2d'), half=canvas.width/2, scale=pixelsPerMeter;
  ctx.setTransform(1,0,0,1,half,half);
  ctx.clearRect(-half,-half,2*half,2*half);
  let {aim,spread}=sample;
  const factor=detail?.scale??1;
  const x0=detail ? -aim.side*factor*scale : 0, y0=detail ? aim.height*factor*scale : 0;
  const ring=(r,color,fill)=>{
    // Skip very large, completely off-screen arcs in the millimetre view.
    const gap=Math.hypot(x0,y0)-r*factor*scale;
    if (gap>half) return;
    if (gap < -half) {
      if (fill) {ctx.fillStyle=fill;ctx.fillRect(-half,-half,2*half,2*half);}
      return;
    }
    ctx.beginPath();ctx.arc(x0,y0,r*scale*factor,0,2*Math.PI);
    if(fill) {ctx.fillStyle=fill;ctx.fill();}
    ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke();
  };
  ctx.save();
  ctx.beginPath();ctx.arc(0,0,radius*scale,0,2*Math.PI);
  ctx.setLineDash([5,7]);ctx.lineWidth=2;ctx.strokeStyle='#66879a';ctx.stroke();ctx.setLineDash([]);
  if(detail) {
    ctx.clip();
    const {project}=detail;
    const kind=sample.value===3 ? 'bulls' : sample.value ? 'outer' : 'miss';
    marks=[{...project(sample.point),kind,shot:current}];
    spread={...project(spread),major:spread.major*factor,minor:spread.minor*factor,angle:spread.angle};
    aim=project(aim);
    trail=trail.map(p=>({...project(p),time:p.time}));
    if(preview) preview=project(preview);
  }
  ring(RANGE.radius,'#96c4df','#143047');
  ring((RANGE.bull+RANGE.radius)/2,'#426379');
  ring(RANGE.bull,'#f4c575','#55442a');
  ctx.beginPath();ctx.moveTo(x0,-half+10);ctx.lineTo(x0,half-10);
  ctx.moveTo(-half+10,y0);ctx.lineTo(half-10,y0);
  ctx.strokeStyle='#b8e3ff59';ctx.stroke();
  drawSpread(ctx,spread);
  drawTrail(ctx,trail);
  ctx.restore();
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
  const selected=marks.find(m=>m.shot===current);
  if(selected) {
    ctx.beginPath();
    ctx.arc(selected.side*scale,-selected.height*scale,13,0,Math.PI*2);
    ctx.strokeStyle='#051421';ctx.lineWidth=6;ctx.stroke();
    ctx.strokeStyle='#fff';ctx.lineWidth=3;ctx.stroke();
  }
  showAim(ctx,aim,selected);
  if (preview && detail && Math.hypot(preview.side,preview.height)>radius) offChart(ctx,preview);
  else if(preview) highlightAim(ctx,preview);
}

export function renderGroup(board,samples,tr,replay,selection) {
  const create=(tag,cls)=>{
    const el=document.createElement(tag);
    if(cls) el.className=cls;
    return el;
  };
  const panel=create('section','shot-report aim-report'), filters=create('div','shot-filters');
  panel.setAttribute('aria-label',tr('range.group'));
  const body=create('div','shot-body'), canvas=create('canvas'), details=create('div','shot-stats');
  canvas.width=canvas.height=extent;
  canvas.setAttribute('role','img');
  const plot=create('div','shot-plot'),ruler=create('em','shot-radius');
  plot.append(canvas,ruler);
  details.setAttribute('aria-live','polite');
  const caption=create('p'), readout=create('div','shot-readout'), nav=create('div','shot-nav');
  readout.setAttribute('role','status');
  const measures=create('section','shot-measures');
  const stats={};
  for(const key of ['aim','shift']) {
    const row=create('div'),label=create('span'),number=stats[key]=create('b');
    label.textContent=tr('group.'+key);
    row.append(label,number);
    measures.append(row);
  }
  const zoom=create('button','shot-zoom'),action=create('small');
  zoom.type='button';
  const limit=create('span');
  limit.textContent=tr('group.spread');
  stats.spread=create('b');
  zoom.append(limit,stats.spread,action);
  measures.append(zoom);
  zoom.addEventListener('click',()=>{
    selection.detail=!selection.detail;
    inspect(selection.shot);
    plot.scrollIntoView({block:'nearest',behavior:'instant'});
  });
  const prev=create('button','shot-prev'), next=create('button','shot-next'), review=create('button','shot-review');
  for(const button of [prev,review,next]) button.type='button';
  prev.setAttribute('aria-label',tr('group.prev'));
  next.setAttribute('aria-label',tr('group.next'));
  review.setAttribute('aria-controls','replay');
  nav.append(prev,review,next);
  body.append(plot,details);
  const history=aimHistory(create,tr,replay,selection);
  const empty=create('div','aim-empty'),guide=create('span');
  guide.textContent=tr('group.explainTrail');
  empty.textContent=tr('group.noTrail');
  panel.append(filters,body,readout,nav,history.row,empty,caption);
  board.replaceChildren(panel);

  const targets=reviewTargets(replay.tape,'shot');
  let group;
  function inspect(shot) {
    const keep=selection.shot===shot;
    selection.shot=shot;
    const s=samples[shot], values={n:shot+1};
    const trail=aimTrail(samples,shot,replay.tape);
    const lens=shotDetail(s);
    const detail=selection.detail && lens;
    zoom.disabled=!lens;
    zoom.setAttribute('aria-pressed',String(!!detail));
    action.textContent=tr(!lens ? 'group.unavailable' : detail ? 'group.full' : 'group.detail');
    ruler.textContent=tr('group.radius',{size:lengthLabel(detail ? detail.span : radius)});
    plot.classList.toggle('detail',!!detail);
    canvas.classList.toggle('selectable',!detail && group.marks.length>0 && group.shots.length>1);
    canvas.setAttribute('aria-label',detail ? tr('group.detailChart',{...values,size:lengthLabel(detail.span)})
      : tr('range.chart',group.info));
    history.show(trail,targets.get(shot),point=>draw(canvas,group.marks,shot,s,trail,point,detail),keep);
    empty.hidden=!history.row.hidden || samples.length<2 || !targets.size;
    // Keep the centred panel still while stepping past an opening shot.
    guide.style.visibility=history.row.hidden ? 'hidden' : 'visible';
    const offsets=shotOffsets(s);
    stats.aim.textContent=lengthLabel(offsets.aim);
    stats.shift.textContent=lengthLabel(offsets.shift);
    stats.spread.textContent=lengthLabel(s.spread?.max);
    const text=create('span'), result=create('b');
    text.textContent=[s.at.toFixed(2)+'s',tr('slot.'+s.slot),tr('group.plate',{n:s.lane+1})].join(' · ');
    result.textContent=tr(s.result);
    result.style.color=s.value===3 ? colors.bulls : s.value ? colors.outer : colors.miss;
    readout.replaceChildren(text,result);
    if(s.stance) {
      const context=create('small');
      context.textContent=[tr('group.'+s.stance),tr('group.'+s.view),
        s.burst && tr('group.burst',{n:s.burst})].filter(Boolean).join(' · ');
      readout.append(context);
    }
    const focused=document.activeElement===review;
    review.disabled=!targets.has(shot);
    review.textContent=tr(review.disabled?'group.noClip':'group.review',values);
    review.dataset.shot=String(shot);
    if(focused && review.disabled) next.focus({preventScroll:true});
  }

  function move(delta) {
    const {shots}=group;
    inspect(shots[(shots.indexOf(selection.shot)+delta+shots.length)%shots.length]);
  }
  prev.addEventListener('click',()=>move(-1));
  next.addEventListener('click',()=>move(1));
  review.addEventListener('click',()=>{
    const target=targets.get(selection.shot);
    if(target) replay.open(target);
  });
  canvas.addEventListener('click',event=>{
    if (selection.detail && !zoom.disabled) return;
    const b=canvas.getBoundingClientRect();
    const shot=pickShot(group.marks,event.clientX-b.left-b.width/2,event.clientY-b.top-b.height/2,b.width,selection.shot);
    if(shot==null) return;
    inspect(shot);
    if(!review.disabled) review.focus({preventScroll:true});
    else if(!next.disabled) next.focus({preventScroll:true});
  });

  function select(slot) {
    selection.slot=slot;
    for(const button of filters.children) button.setAttribute('aria-pressed',String(button.dataset.gun===slot));
    group=shotGroup(samples,slot);
    const {info,shots}=group;
    prev.disabled=next.disabled=shots.length<2;
    inspect(shots.includes(selection.shot) ? selection.shot : shots.findLast(i=>targets.has(i))??shots.at(-1));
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
    details.append(measures);
    caption.replaceChildren([tr('range.plot'),info.hidden && tr('range.hidden',info),
      shots.length>1 && tr('group.pick')].filter(Boolean).join(' '));
    if(samples.length>1 && targets.size) caption.append(' ',guide);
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
  select(slots.length===1 ? slots[0] : selection.slot);
}
