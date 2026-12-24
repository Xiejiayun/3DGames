const speed=343, reach=12;
const X=['x','minX','maxX'],Y=['y','minY','maxY'],Z=['z','minZ','maxZ'];
const faces=[[X,Y,Z],[Z,X,Y],[Y,X,Z]];
const panels={
  metal:{level:.22,cutoff:7200},
  wood:{level:.105,cutoff:2350},
  concrete:{level:.17,cutoff:4500},
};

// Mirror the muzzle across each broad face. The line from the ear to
// that virtual source intersects the face at the specular bounce point.
function bounce(list,ear,source,direct,wall,face,remote) {
  const [a,low,high]=face[0];
  const positive=ear[a]>wall[high],plane=wall[positive?high:low];
  const sign=positive?1:-1;
  const near=(ear[a]-plane)*sign,far=(source[a]-plane)*sign;
  if(near<=.075 || far<=.075 || near>=reach || (a==='y' && positive)) return;
  const across=near+far;
  const path=Math.sqrt(direct*direct+4*near*far);
  const extra=path-direct,arrival=near*path/across;
  if(extra<.42 || extra>=20 || arrival>=reach) return;
  const point={[a]:plane};
  const t=near/across;
  for(let i=1;i<=2;i++) {
    const [axis,min,max]=face[i];
    const x=point[axis]=ear[axis]+(source[axis]-ear[axis])*t;
    if(wall[max]-wall[min]<1 || x<wall[min]+.09 || x>wall[max]-.09) return;
  }
  const panel=panels[wall.mat] || panels.concrete;
  const room=1-(arrival/reach)**2;
  const gain=panel.level*room*across/path*9/(9+extra)*(remote ? .58 : 1);
  if(gain<.009) return;
  const dx=point.x-ear.x,dz=point.z-ear.z;
  const pan=.83*(dx*Math.cos(ear.yaw)-dz*Math.sin(ear.yaw))/arrival;
  list.push({point,wall,delay:extra/speed,pan,gain,cutoff:panel.cutoff*24/(24+extra)});
}

export function shotReflections(world,ear,muzzle,remote=false) {
  if(!world?._query || !world.lineClear) return [];
  const source=muzzle||ear,{x,y,z}=ear;
  const direct=Math.hypot(x-source.x,y-source.y,z-source.z);
  if(direct>=18) return [];
  const list=[],visible=[],hit={};
  // Physics queries share a scratch list. Finish collecting before
  // checking either leg, and never overwrite the weapon's ray hit.
  for(const wall of world._query(x-reach,z-reach,x+reach,z+reach)) {
    if(wall.kind!==0 || wall.ground || wall.noRay || wall.drum) continue;
    for(const face of faces) bounce(list,ear,source,direct,wall,face,remote);
  }
  list.sort((a,b)=>b.gain-a.gain);
  for(const tap of list) {
    const {point:p,wall}=tap;
    if(visible.some(q=>Math.abs(q.pan-tap.pan)<.13 && Math.abs(q.delay-tap.delay)<.002)) continue;
    if(!world.lineClear(x,y,z,p.x,p.y,p.z,wall,hit)) continue;
    if(direct>.001 && !world.lineClear(source.x,source.y,source.z,p.x,p.y,p.z,wall,hit)) continue;
    visible.push(tap);
    if(remote || visible.length===2) break;
  }
  return visible;
}

// The shot's direct attack stays on its own bus. Short, filtered copies
// feed the same master, so a replay cut also removes pending reflections.
export function reflectShot(sound,input,muzzle,remote) {
  const {ctx,master,listener,world}=sound;
  if(!ctx.createDelay) return;
  for(const tap of shotReflections(world,listener,muzzle,remote)) {
    const delay=ctx.createDelay(.065),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
    delay.delayTime.value=tap.delay;
    filter.type='lowpass';filter.frequency.value=Math.min(tap.cutoff,ctx.sampleRate*.5);filter.Q.value=.25;
    gain.gain.value=tap.gain;
    input.connect(delay);delay.connect(filter);filter.connect(gain);
    if(ctx.createStereoPanner) {
      const pan=ctx.createStereoPanner();
      pan.pan.value=tap.pan;
      gain.connect(pan);pan.connect(master);
    } else gain.connect(master);
  }
}
