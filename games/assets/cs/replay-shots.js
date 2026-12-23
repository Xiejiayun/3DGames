import { Vector3 } from 'three';
import { firingPose } from './handling.js';

// Keep one compact record with the pinned camera pose. Do not keep any
// references to enemies or destructible props that can change on respawn.
export function recordShot(game,weapon,dx,dy,dz,deviation,{entry,exit,surface,target},water,lost) {
  const {x,y,z}=game.camera.position;
  const col=surface?.col;
  const material=col?.drum ? 'drum' : surface?.finish??col?.mat;
  const result=target ? target.enemy.alive ? 'hit' : 'kill' : water!=null ? 'water' :
    !col ? 'open' : ['drum','metal','wood','concrete','sand','wet','snow'].includes(material) ? material : 'cover';
  return {
    time:game.time,number:game.stats.shots,weapon,...firingPose(game),
    x,y,z,dx,dy,dz,deviation:Math.atan(deviation)*180/Math.PI,
    result,zone:target?.zone,name:target?.enemy.name,lost,
    distance:target?.t??surface?.t??water??null,
    entry:entry?.t,exit:exit?.t,through:entry?.col.mat,
  };
}

export function recordedShots(track) {
  const shots=[],start=track.startTime;
  for(let i=0;i<track.count;i++) {
    const shot=track.at(i).trigger;
    if(shot && shot.time>=start-1e-7) shots.push(shot);
  }
  return shots;
}

// A scrubber rounds to hundredths. Snap to the original simulation time,
// including the first or last round when dragging beyond the firing span.
export function nearestShot(shots,time) {
  let lo=0,hi=shots.length;
  while(lo<hi) {
    const mid=(lo+hi)>>1;
    if(shots[mid].time<time) lo=mid+1;
    else hi=mid;
  }
  if(!lo) return shots[0];
  if(lo===shots.length || time-shots[lo-1].time<=shots[lo].time-time) return shots[lo-1];
  return shots[lo];
}

export function shotLabel(shot,tr) {
  const contact=shot.zone ? tr('review.'+shot.zone) : tr('shot.'+shot.result);
  const through=shot.through ? tr('shot.'+shot.through)+' → ' : '';
  const target=shot.zone ? (shot.result==='kill' ? tr('review.kill',shot) : shot.name)+' · '+contact : contact;
  const damage=shot.lost>0 ? ' −'+(Math.round(shot.lost)||'<1')+' HP' : '';
  const distance=shot.distance==null ? '' : ' · '+shot.distance.toFixed(1)+' m';
  return tr('group.shot',{n:shot.number})+' · '+through+target+damage+distance;
}

export function shotDetails(shot,tr) {
  const tags=[shot.weapon,tr('group.'+shot.stance),tr('group.'+shot.view)];
  if(shot.burst) tags.push(tr('group.burst',{n:shot.burst}));
  tags.push(tr('shot.delta',{n:shot.deviation.toFixed(2)}));
  return tags.join(' · ');
}

const sight=new Vector3();

export function markShot(el,shot,view) {
  el.hidden=!shot;
  if(!shot) return;
  // Project the direction, including the recorded camera roll, at the
  // current aspect ratio. A miss in open air has no invented distance.
  sight.set(shot.dx,shot.dy,shot.dz).add(view.position).project(view);
  el.style.left=(50+50*sight.x)+'%';
  el.style.top=(50-50*sight.y)+'%';
  el.classList.toggle('open',shot.distance==null);
}
