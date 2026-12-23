import { bookmark } from './replay-team.js';

// Preserve event order within a simulation step. A flag, a blast and
// two different incoming rounds can all share a time on the slider.
export function groupEvents(track,slot) {
  const groups=new Map();
  for(const event of track.events) {
    if(event.time<track.startTime || event.time>track.end+1e-7 || !bookmark(event,slot)) continue;
    if(!groups.has(event.time)) groups.set(event.time,[]);
    groups.get(event.time).push(event);
  }
  return groups;
}

export function nextEvent(group,recent,step) {
  const i=group?.indexOf(recent)??-1;
  return i<0 || group.length<2 ? null : group[(i+step+group.length)%group.length];
}

const amount=value=>Math.round(value)||'<1';

export function hitDetails(event,translate) {
  if(!event) return '';
  if(event.kind==='notice') return (event.fallen || translate('cue.'+event.cue))+' · '+event.range+' m';
  const kind=event.kind==='ally'?event.action:event.kind;
  if(!['hit','kill','hurt'].includes(kind) || event.result) return '';
  const labels=[];
  if(event.weapon && event.weapon!==event.name) labels.push(event.weapon);
  if(event.zone) labels.push(translate('review.'+event.zone));
  if(kind==='kill' && event.value!=null) labels.push(amount(event.value)+' HP');
  if(event.absorbed>0) labels.push(translate('review.absorbed',{n:amount(event.absorbed)}));
  return labels.join(' · ');
}

// Let the native slider handle drags. Only a short press on a mark's
// row resolves to the full-precision simulation time instead of .01 s.
export function bindMarkerTaps(input,choose) {
  let press=null;
  input.addEventListener('pointerdown',e=>{
    if(!e.isPrimary) return;
    press=null;
    if(e.button!==0 || e.shiftKey) return;
    const rect=input.getBoundingClientRect(),y=(e.clientY-rect.top)/rect.height;
    if(y>.34 && y<.66) return;
    press={id:e.pointerId,x:e.clientX,y:e.clientY,at:e.timeStamp,touch:e.pointerType==='touch'};
  });
  const moved=e=>Math.hypot(e.clientX-press.x,e.clientY-press.y)>(press.touch?8:4);
  input.addEventListener('pointermove',e=>{
    if(e.pointerId===press?.id && moved(e)) press=null;
  });
  input.addEventListener('pointercancel',()=>{press=null;});
  input.addEventListener('lostpointercapture',()=>{press=null;});
  input.addEventListener('pointerup',e=>{
    if(e.pointerId!==press?.id) return;
    if(!moved(e) && e.timeStamp-press.at<450) choose(press);
    press=null;
  });
}

export function closestMarker(entries,{x,y,touch}) {
  let best=touch?13:9,choice=null;
  for(const [event,mark] of entries) {
    const rect=mark.getBoundingClientRect();
    if(!rect.width || !rect.height) continue;
    const distance=Math.hypot(rect.x+rect.width/2-x,rect.y+rect.height/2-y);
    if(distance<=best) {best=distance;choice=event;}
  }
  return choice;
}
