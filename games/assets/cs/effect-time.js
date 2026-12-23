// The displayed frame can include several earlier physics contacts. Keep
// their times sorted even when guns or other projectiles updated first.
// Equal-time cues retain their original order, including distinct impacts
// against both faces of a corner.
export function insertEffect(history,event) {
  let i=history.length;
  while(i>0 && history[i-1].time>event.time) i--;
  if(i===history.length) history.push(event);
  else history.splice(i,0,event);
}
