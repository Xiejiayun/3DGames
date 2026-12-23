import { Vector3 } from 'three';
import { THROW_STEP } from './grenade-flight.js';
import { flightSeconds } from './replay-flight.js';

// Measure from release, not wind-up. Keep the final scored position
// even when a low frame rate leaves part of a tick after the last bounce.
export function flightProfile(item,sample) {
  if(!item) return null;
  const {flight,launch,from,until}=item;
  const end=flight.end;
  if(!(end>0) || from>launch+1e-7 || until<sample.at-1e-7 || Math.abs(launch+end-sample.at)>1e-7) return null;
  const points=[],pos=new Vector3();
  let peak;
  for(let i=0;i*THROW_STEP<end-1e-9;i++) {
    const age=i*THROW_STEP;
    flight.position(pos,age);
    const p={age,y:pos.y};
    points.push(p);
    if(!peak || p.y>peak.y) peak=p;
  }
  const last={age:end,y:sample.y};
  points.push(last);
  if(!peak || last.y>peak.y) peak=last;
  // Two faces of a corner can sound on one tick. Offer a single
  // camera stop there, retaining both numbers from the original run.
  const marks=[{...peak,peak:true}];
  for(const [i,bounce] of flight.bounces.entries()) {
    const age=bounce.age;
    if(!(age>=0 && age<=end+1e-7)) continue;
    let mark=marks.find(p=>Math.abs(p.age-age)<1e-7);
    if(!mark) {
      flight.position(pos,age);
      mark={age:Math.min(age,end),y:age>=end-1e-7 ? last.y : pos.y};
      marks.push(mark);
    }
    mark.first??=i+1;
    mark.last=i+1;
  }
  marks.sort((a,b)=>a.age-b.age);
  return {points,marks,peak,end};
}

const width=1000,height=212,pad=20;
const xOf=(age,end)=>pad+(width-2*pad)*age/end;

export function closestFlightMark({marks,end},fraction) {
  const x=width*fraction;
  const distance=p=>Math.abs(x-xOf(p.age,end));
  return marks.reduce((a,b)=>distance(a)<=distance(b) ? a : b);
}

function draw(canvas,{points,marks,peak,end},active) {
  const ctx=canvas.getContext('2d');
  const low=Math.min(0,...points.map(p=>p.y));
  const high=Math.max(1,peak.y);
  const x=p=>xOf(p.age,end);
  const y=p=>height-pad-(height-2*pad)*(p.y-low)/(high-low);
  ctx.fillStyle='#081728';
  ctx.fillRect(0,0,width,height);
  ctx.fillStyle='#254057';
  ctx.fillRect(pad,y({y:0}),width-2*pad,2);
  for(let t=.5;t<end;t+=.5) ctx.fillRect(xOf(t,end),pad,2,height-pad*2);
  ctx.beginPath();
  for(const p of points) ctx.lineTo(x(p),y(p));
  ctx.strokeStyle='#80f8f5';ctx.lineWidth=4;ctx.lineJoin='round';ctx.stroke();
  ctx.lineTo(width-pad,height-pad);
  ctx.lineTo(pad,height-pad);
  const wash=ctx.createLinearGradient(0,0,0,height);
  wash.addColorStop(0,'#66ecf85e');wash.addColorStop(1,'#66ecf805');
  ctx.fillStyle=wash;ctx.fill();
  for(const p of marks) {
    ctx.save();
    ctx.translate(x(p),y(p));
    if(p===active) {
      ctx.fillStyle='#f3fcff88';
      ctx.fillRect(-1.5,pad-y(p),3,height-2*pad);
      ctx.beginPath();ctx.arc(0,0,16,0,Math.PI*2);
      ctx.lineWidth=3;ctx.strokeStyle='#fff';ctx.stroke();
    }
    ctx.beginPath();
    if(p.peak) {
      ctx.rotate(Math.PI/4);
      ctx.rect(-9,-9,18,18);
    } else ctx.arc(0,0,8,0,Math.PI*2);
    ctx.fillStyle=p.peak?'#ffcf64':'#f7fdff';ctx.fill();
    ctx.strokeStyle='#061728';ctx.lineWidth=3;ctx.stroke();
    ctx.restore();
  }
}

function label(mark,tr) {
  const names=[];
  if(mark.peak) names.push(tr('drill.peak'));
  if(mark.first) names.push(tr('drill.bounce',{n:mark.last===mark.first?mark.first:mark.first+'–'+mark.last}));
  return names.join(' · ');
}

export function renderProfile(root,item,sample,tr,open) {
  const profile=flightProfile(item,sample);
  root.replaceChildren();
  root.hidden=!profile;
  if(!profile) return;
  const {marks,peak,end}=profile;
  const heading=document.createElement('div'),readout=document.createElement('b');
  const chart=document.createElement('canvas'),row=document.createElement('div');
  heading.className='flight-heading';
  heading.append(tr('drill.height'),readout);
  chart.width=width;chart.height=height;
  chart.setAttribute('role','img');
  chart.setAttribute('aria-label',tr('drill.arc'));
  row.className='flight-marks';
  row.setAttribute('role','group');
  row.setAttribute('aria-label',tr('drill.arc'));
  root.append(heading,chart,row);
  let shown;
  function highlight(mark) {
    if(shown===mark) return;
    shown=mark;
    const text=mark ? label(mark,tr)+' · '+mark.y.toFixed(2)+' m' :
      tr('drill.peak')+' '+peak.y.toFixed(2)+' m · '+flightSeconds(end)+' s';
    readout.textContent=text;
    draw(chart,profile,mark);
  }
  const jump=mark=>open({flightMark:marks.indexOf(mark),at:item.launch+mark.age});
  for(const [i,mark] of marks.entries()) {
    const button=document.createElement('button'),time=document.createElement('span');
    button.type='button';
    button.dataset.flightMark=String(i);
    if(mark.peak) button.className='peak';
    button.setAttribute('aria-controls','replay');
    time.textContent=flightSeconds(mark.age)+' s';
    const name=label(mark,tr);
    button.setAttribute('aria-label',[name,time.textContent,mark.y.toFixed(2)+' m'].join(', '));
    button.append(name,time);
    button.addEventListener('focus',()=>highlight(mark));
    button.addEventListener('blur',()=>highlight(null));
    button.addEventListener('pointerenter',()=>highlight(mark));
    button.addEventListener('pointerleave',()=>highlight(focused()));
    button.addEventListener('click',()=>jump(mark));
    row.append(button);
  }
  const focused=()=>row.contains(document.activeElement) ? marks[document.activeElement.dataset.flightMark] : null;
  const nearest=event=>{
    const rect=chart.getBoundingClientRect();
    return closestFlightMark(profile,(event.clientX-rect.left)/rect.width);
  };
  chart.addEventListener('pointermove',event=>highlight(nearest(event)));
  chart.addEventListener('pointerleave',()=>highlight(focused()));
  chart.addEventListener('click',event=>jump(nearest(event)));
  highlight(null);
}
