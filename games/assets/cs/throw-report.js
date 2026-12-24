import { pickShot } from './range-report.js';
import { reviewTargets } from './replay-tape.js';
import { recordedThrows } from './replay-flight.js';
import { renderProfile } from './flight-profile.js';

function deviation(value,negative,positive,tr) {
  return (Math.abs(value)<.005 ? '' : tr(value<0?negative:positive)+' ')+Math.abs(value).toFixed(2)+' m';
}

export function landingLabel(s,tr) {
  if(s.above) return s.above.toFixed(2)+' m';
  if(s.value || s.result==='throw.water') return s.distance.toFixed(2)+' m';
  return Math.abs(s.side)>Math.abs(s.forward)
    ? deviation(s.side,'drill.left','drill.right',tr)
    : deviation(s.forward,'drill.short','drill.long',tr);
}

const extent=480;
const color=s=>s.value===3?'#ffd36a':s.value?'#75f7f5':'#ff968c';

// Lock the scale while stepping through a run. Include throws behind the
// line and bank shots that travelled farther than their eventual landing.
export function landingPlot(round,samples,entries) {
  const {x,z,dx,dz}=round.line;
  const local=p=>({side:(p.z-z)*dx-(p.x-x)*dz,height:(p.x-x)*dx+(p.z-z)*dz});
  const tracks=new Map(entries.map(({flight:f})=>[f.shot,[f.keys[0],...f.bounces].map(local)]));
  const ends=samples.map(local);
  const previews=samples.map(s=>s.preview && local(s.preview));
  const targets=round.targets.map(local);
  const pts=[{side:0,height:0},...ends,...targets,...previews.filter(Boolean),...Array.from(tracks.values()).flat()];
  const max=Math.max(...pts.map(p=>p.height)),min=Math.min(...pts.map(p=>p.height));
  const width=2*Math.max(...pts.map(p=>Math.abs(p.side)));
  const scale=(extent-(previews.some(Boolean)?44:36))/(Math.max(width,max-min)+2*round.radius);
  const mid=(max+min)*.5;
  const plot=p=>({side:p.side*scale,height:(p.height-mid)*scale});
  const marks=ends.map((p,shot)=>({
    ...plot(p),shot,path:(tracks.get(shot)||[]).map(plot),
    preview:previews[shot] && plot(previews[shot]),
  }));
  return {marks,targets:targets.map(plot),base:plot({side:0,height:0}),scale};
}

function draw(canvas,round,samples,plot,shot) {
  const c=canvas.getContext('2d');
  const {marks,targets,scale,base}=plot;
  const circle=(p,r,fill,line,size=3)=>{
    c.beginPath();c.arc(p.side,-p.height,r,0,2*Math.PI);
    if(fill) { c.fillStyle=fill;c.fill(); }
    if(line) { c.strokeStyle=line;c.lineWidth=size;c.stroke(); }
  };
  c.save();
  c.fillStyle='#081728';
  c.fillRect(0,0,extent,extent);
  c.translate(extent/2,extent/2);
  c.fillStyle='#254057';
  for(let i=-40;i<=40;i++) {
    c.fillRect(-extent/2,-base.height+i*5*scale,extent,1);
    c.fillRect(i*5*scale,-extent/2,1,extent);
  }
  c.fillStyle='#ffd270';
  c.fillRect(-1.5*scale,-base.height-2,3*scale,4);
  const current=samples[shot];
  for(const [i,p] of targets.entries()) {
    const active=i===current.lane;
    circle(p,round.radius*scale,active?'#644d22':'#102c41',active?'#ffe9a2':'#69859a',active?4:2);
    circle(p,round.bull*scale,active?'#ffd36a':'#668198');
  }
  const end=marks[shot], path=end.path;
  c.beginPath();
  for(const p of [...path,end]) c.lineTo(p.side,-p.height);
  c.strokeStyle='#f8f9e5';c.lineWidth=2.5;c.stroke();
  for(const p of path.slice(1)) circle(p,4,'#142131','#fff',2);
  for(const m of marks) if(m!==end) circle(m,5,color(samples[m.shot]),'#061222',2);
  if(end.preview) {
    const p=end.preview;
    c.save();
    c.translate(p.side,-p.height);
    c.strokeStyle='#82e6ff';c.lineWidth=3;
    c.setLineDash([7,5]);
    c.beginPath();c.moveTo(0,0);c.lineTo(end.side-p.side,p.height-end.height);c.stroke();
    // Keep the projected diamond visible around a coincident landing.
    c.setLineDash([]);
    c.rotate(Math.PI/4);c.lineJoin='round';
    c.lineWidth=6;c.strokeStyle='#061222';c.strokeRect(-13,-13,26,26);
    c.lineWidth=3;c.strokeStyle='#82e6ff';c.strokeRect(-13,-13,26,26);
    c.restore();
  }
  circle(end,12,null,'#fff',3);
  circle(end,7,color(current),'#081423',2);
  c.restore();
}

export function renderLandings(board,samples,tr,replay,selection,round) {
  const make=(tag,cls)=>{
    const el=document.createElement(tag);
    if(cls) el.className=cls;
    return el;
  };
  const panel=make('section','shot-report landing-report'),body=make('div','shot-body');
  const canvas=make('canvas','selectable'),details=make('div','shot-stats');
  canvas.width=canvas.height=extent;
  canvas.setAttribute('role','img');
  panel.setAttribute('aria-label',tr('drill.group'));
  const status=make('div','shot-readout'),nav=make('div','shot-nav'),caption=make('p');
  const compare=samples.some(s=>s.preview) ? make('small') : null;
  status.setAttribute('role','status');
  const prev=make('button','shot-prev'),review=make('button','shot-review'),next=make('button','shot-next');
  for(const button of [prev,review,next]) button.type='button';
  prev.setAttribute('aria-label',tr('drill.prev'));
  next.setAttribute('aria-label',tr('drill.next'));
  prev.disabled=next.disabled=samples.length<=1;
  review.setAttribute('aria-controls','replay');
  caption.textContent=tr('drill.plot');
  body.append(canvas,details);
  nav.append(prev,review,next);
  const profile=make('div','flight-profile');
  panel.append(body,status,nav,profile,caption);
  board.replaceChildren(panel);
  const targets=reviewTargets(replay.tape,'shot');
  const entries=recordedThrows(replay.tape);
  const flights=new Map(entries.map(item=>[item.flight.shot,item]));
  const plot=landingPlot(round,samples,entries);
  function inspect(shot) {
    selection.shot=shot;
    const s=samples[shot],n=shot+1;
    draw(canvas,round,samples,plot,shot);
    const heading=make('strong');
    heading.textContent=tr('drill.n',{n})+' · '+tr(s.soft?'throw.soft':'throw.long');
    details.replaceChildren(heading);
    for(const [key,value] of [
      ['offset',s.distance.toFixed(2)+' m'],['bounces',s.bounces],
      ['side',deviation(s.side,'drill.left','drill.right',tr)],
      ['depth',deviation(s.forward,'drill.short','drill.long',tr)],
    ]) {
      const row=make('div'),b=make('b'),label=make('span');
      label.textContent=tr('drill.'+key);b.textContent=value;
      row.append(label,b);
      details.append(row);
    }
    const info=make('span'),score=make('b');
    info.textContent=[s.at.toFixed(2)+'s',tr('drill.ring',{n:s.lane+1})].join(' · ');
    score.textContent=tr(s.result)+(s.above?' · '+landingLabel(s,tr):'');
    score.style.color=color(s);
    status.replaceChildren(info,score);
    if(compare) {
      const p=s.preview;
      compare.classList.toggle('landing-preview',!!p);
      compare.textContent=p ? tr('drill.compare',{value:p.value,m:Math.hypot(p.x-s.x,p.z-s.z).toFixed(2)}) :
        tr('drill.noPreview');
      status.appendChild(compare);
    }
    canvas.setAttribute('aria-label',[heading,...details.querySelectorAll('div'),...status.children].map(e=>e.textContent).join(', '));
    review.disabled=!targets.has(shot);
    review.dataset.shot=String(shot);
    review.textContent=tr(review.disabled?'group.noClip':'drill.watch',{n});
    const target=targets.get(shot);
    const item=target?.track===replay.tape ? flights.get(shot) : null;
    renderProfile(profile,item,s,tr,mark=>replay.open({...target,flight:true,...mark}));
  }
  prev.addEventListener('click',()=>inspect((selection.shot+samples.length-1)%samples.length));
  next.addEventListener('click',()=>inspect((selection.shot+1)%samples.length));
  review.addEventListener('click',()=>{
    const target=targets.get(selection.shot);
    if(target) replay.open({...target,flight:true});
  });
  canvas.addEventListener('click',event=>{
    const b=canvas.getBoundingClientRect();
    const shot=pickShot(plot.marks,event.clientX-b.left-b.width/2,event.clientY-b.top-b.height/2,b.width,selection.shot,1);
    if(shot==null) return;
    inspect(shot);
    if(!review.disabled) review.focus({preventScroll:true});
  });
  inspect(selection.shot??samples.length-1);
}
