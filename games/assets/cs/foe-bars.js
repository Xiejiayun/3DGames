// Dimensions in CSS pixels, shared with .fb and .fb.compact.
// Keep the closest cue to the reticle readable. A second cue must be
// distinguishable from the first without moving it onto another actor.
function fit(tag,placed,count,cx,cy,radius,compact) {
  const half=compact?15:28, height=compact?5:18;
  const dx=Math.abs(tag.x-cx), edge=dx+half;
  if(edge>cx-3 || (radius && edge>=radius)) return false;
  const bound=radius ? Math.sqrt(radius*radius-edge*edge) : cy-3;
  const natural=tag.y-Math.max(6,.2*tag.scale);
  let bottom=Math.min(natural,cy+bound);
  if(dx<half+16 && bottom>cy-16 && bottom-height<cy+16) bottom=cy-16;
  // Clearing the reticle can take more than one line of text when a
  // nearby opponent ducks. Only limit extra lift caused by other tags.
  const preferred=bottom;
  for(;;) {
    const top=bottom-height;
    if(top<cy-bound || preferred-bottom>26) return false;
    let next=bottom;
    for(let i=0;i<count;i++) {
      const q=placed[i], gap=Math.abs(tag.x-q.x);
      if(gap<10 && Math.abs(tag.y-q.y)<10) return false;
      if(gap>=q.half+half+3 || bottom<=q.top-3 || top>=q.bottom+3) continue;
      if(!compact) return false;
      next=Math.min(next,q.top-3);
    }
    if(next===bottom) {
      tag.top=top;
      tag.bottom=bottom;
      tag.half=half;
      tag.compact=compact;
      return true;
    }
    bottom=next;
    if(dx<half+16 && bottom>cy-16 && bottom-height<cy+16) bottom=cy-16;
  }
}

// The caller owns and recycles the candidates. Only pack the visible
// prefix. No layout reads while the camera or an opponent is moving.
export function placeBars(tags,width,height,scoped,capacity) {
  const cx=width/2, cy=height/2;
  const radius=scoped ? Math.max(1,Math.min(width,height)*.455-4) : 0;
  for(const tag of tags) {
    const dy=Math.max(0,tag.y-cy,cy-tag.y-tag.scale);
    tag.priority=Math.hypot(tag.x-cx,dy);
    if(tag.focus && tag.priority<12) tag.priority=-1;
  }
  tags.sort((a,b)=>a.priority-b.priority || b.scale-a.scale);
  let count=0;
  for(const tag of tags) {
    if(count>=capacity) break;
    if(radius && Math.hypot(tag.x-cx,tag.y-cy)>radius) continue;
    if(fit(tag,tags,count,cx,cy,radius,false) || fit(tag,tags,count,cx,cy,radius,true)) {
      tags[count++]=tag;
    }
  }
  return count;
}
