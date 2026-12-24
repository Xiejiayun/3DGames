import * as T from 'three';
import { person } from './scenes.js';
import { stepLength } from './gait.js';
import { CoverPose } from './cover-pose.js';
import { ESCORT_SPEED, spaceTeam, stepAside } from './spacing.js';
import { TacticalPlot, drawDistrict } from './tactical-map.js';
import { CUSTOMS_RAMPS, usedRamp, onGallery, pastWestRamp, customsLanding, customsCost } from './customs.js';
import { CampaignRecords } from './record-store.js';

// Connect moving endpoints to the baked walk graph. A floor test is essential
// here: a straight line can cross the gap between a terrace and a bridge.
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const point = ([x,z,y=0]) => new T.Vector3(x,y,z);
const gateRadius=4,floorBand=.85;
const near = (a,b,r) => Math.abs(a.y-b.y)<floorBand && Math.hypot(a.x-b.x,a.z-b.z)<=r;

const useRadius=2.65,useSeconds=.68,clockEpsilon=1e-7;

// HUD, checkpoint labels and medal decisions share the same whole second.
export function missionSeconds(elapsed) {
  return Math.max(0,Math.ceil(elapsed-clockEpsilon));
}

// Blender exports waypoint triples as X,Z,height and starts as X,Z,heading.
export function missionFor(map, faction) {
  const {plan}=map, delivery=faction==='t';
  const story=delivery ? plan.delivery : plan;
  const [x,z,yaw]=story.spawn;
  return {
    delivery, spawn:{x,z,y:0,yaw}, targets:delivery ? story.cargo : story.people,
    exits:[story.exit,story.secondExit].filter(Boolean), cache:story.cache,
    seconds:story.seconds, relay:plan.relay,
  };
}

export function lengthFrom(start,path) {
  let length=0;
  for(const v of path) { length+=distance(start,v); start=v; }
  return length;
}

// Intersect each walk segment with both the gate's circle and its floor
// band. A path can enter and leave the circle before the next waypoint.
function entryAt(a,b,gate,radius=gateRadius) {
  const x=a.x-gate.x,y=a.y-gate.y,z=a.z-gate.z;
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
  const h=dx*dx+dz*dz,k=x*x+z*z-radius*radius;
  let lo=0,hi=1;
  if(h>1e-12) {
    const dot=x*dx+z*dz,disc=dot*dot-h*k;
    if(disc<0) return Infinity;
    const root=Math.sqrt(disc);
    lo=Math.max(0,(-dot-root)/h);
    hi=Math.min(1,(-dot+root)/h);
  } else if(k>0) return Infinity;
  if(Math.abs(dy)>1e-9) {
    const mid=-y/dy,reach=floorBand/Math.abs(dy);
    if(hi<=mid-reach || lo>=mid+reach) return Infinity;
    lo=Math.max(lo,mid-reach);
  } else if(Math.abs(y)>=floorBand) return Infinity;
  return lo<=hi ? lo : Infinity;
}

// The caller has already checked the end of the step. Only the part
// after entering the volume and touching down can count as a hold.
function timeInside(dt,from,to,centre,radius,landing=0) {
  const entry=near(from,centre,radius) ? 0 : entryAt(from,to,centre,radius)*dt;
  return Math.max(0,dt-Math.max(entry,landing));
}

export function gateDistance(start,path,gate) {
  if(near(start,gate,gateRadius)) return 0;
  let total=0;
  for(const end of path) {
    const f=entryAt(start,end,gate),span=distance(start,end);
    // Zero is reserved for a guest already inside. A foot exactly at
    // the (open) height limit still has to take one step into the band.
    if(Number.isFinite(f)) return Math.max(1e-7,total+f*span);
    total+=span;
    start=end;
  }
  return Infinity;
}

// Keep a normal jump on the lane beneath it. Ignore a distant lower
// storey when the player is falling past a balcony.
export function routeFloor(world,p,radius) {
  const y=world.groundAt(p.x,p.z,radius,p.y+.55);
  return p.y-y<=1.65 ? y : null;
}

// A whole squad may repath on the same frame. Reuse numeric work space
// per graph, but return a fresh path that each walker can consume.
const routeBuffers=new WeakMap();
const detourOffsets=Array.from({length:8},(_,i)=>[Math.cos(i*Math.PI/4),Math.sin(i*Math.PI/4)]);
function buffers(nav,n) {
  let work=routeBuffers.get(nav);
  if(!work || work.g.length!==n) {
    const lengths=new Float64Array(n);
    work={lengths,nearby:[],byDistance:(i,j)=>lengths[i]-lengths[j],
      g:new Float32Array(n),exits:new Float64Array(n),prev:new Int32Array(n),
      closed:new Uint8Array(n),frontier:new Int32Array(n)};
    routeBuffers.set(nav,work);
  }
  return work;
}

// Next to a wall the nearest junction can be hidden around one short
// corner. Check both legs, including their floors, before suggesting a
// turn. Keep isolated ledges and the far side of a railing disconnected.
function aroundCorner(map,end,nearby,radius,walk,reverse) {
  const {bounds,world,nav}=map;
  if(!nearby.length || (bounds && (end.x<bounds.minX || end.x>bounds.maxX ||
      end.z<bounds.minZ || end.z>bounds.maxZ)) || !walk(end,end)) return null;
  const via=new T.Vector3();
  for(const d of [1.2,2.5,5.2]) {
    for(const [dx,dz] of detourOffsets) {
      via.x=end.x+dx*d;
      via.z=end.z+dz*d;
      via.y=world.groundAt(via.x,via.z,radius,end.y+.55+d*.38);
      if(Math.abs(via.y-end.y)>.55+d*.38 || !(reverse?walk(via,end):walk(end,via))) continue;
      for(let i=0;i<Math.min(12,nearby.length);i++) {
        const node=nav.nodes[nearby[i]];
        if(reverse?walk(node,via):walk(via,node))
          return {via,id:node.id,cost:distance(end,via)+distance(via,node)};
      }
    }
  }
  return null;
}

// A nonnegative symmetric cost in metres can steer an actor away from
// a busy area without changing the shared walk graph or other routes.
export function route(map, start, target, radius=.36, penalty=null, maxWalk=Infinity, stepOff=0) {
  const {world,nav} = map, nodes=nav.nodes, n=nodes.length;
  const walk = (a,b) => world.walkableLink(a,b,radius,1.8,a===start ? stepOff : 0);
  const bounded=maxWalk<Infinity;
  if(bounded && distance(start,target)>maxWalk) return [];
  if(distance(start,target)<.2) return [target];
  const direct=walk(start,target);
  const extra=direct && penalty ? penalty(start,target) : 0;
  if(direct && !extra) return [target];
  const {g,closed,prev,exits,frontier,nearby,lengths,byDistance}=buffers(nav,n);
  let count=0,first=null,last=null;
  function connect(end,out,reverse) {
    out.fill(Infinity);
    nearby.length=0;
    for(const p of nodes) {
      if(Math.abs(p.x-end.x)>28 || Math.abs(p.z-end.z)>28) continue;
      const d=distance(p,end);
      // For a short combat move the two straight legs through a node
      // already give a lower bound on the cost of every route using it.
      if(d<=28 && (!bounded || d+distance(p,reverse?start:target)<=maxWalk)) {
        lengths[p.id]=d; nearby.push(p.id);
      }
    }
    nearby.sort(byDistance);
    let found=0;
    for(const id of nearby) {
      const p=nodes[id],d=lengths[id];
      if(d>=.15 && !(reverse?walk(p,end):walk(end,p))) continue;
      out[id]=penalty ? d+penalty(end,p) : d;
      if(!reverse) frontier[count++]=id;
      if(++found===4 || d<.15) break;
    }
    if(found) return true;
    // A time-limited retreat can choose another proposal. Mission and
    // supply routes also search for a bend outside the graph.
    if(bounded) return false;
    const bend=aroundCorner(map,end,nearby,radius,walk,reverse);
    if(!bend) return false;
    out[bend.id]=penalty ? bend.cost+penalty(end,bend.via)+penalty(bend.via,nodes[bend.id]) : bend.cost;
    if(reverse) last=bend.via;
    else {first=bend.via; frontier[count++]=bend.id;}
    return true;
  }
  if(!connect(target,exits,true) || !connect(start,g,false)) return direct ? [target] : [];
  closed.fill(0);prev.fill(-1);
  let best=-1, total=direct ? distance(start,target)+extra : Infinity;
  // Scan only discovered, unvisited nodes. Break ties by node id so
  // symmetric routes keep the same first turn as the full-graph search.
  while(count) {
    let slot=0,id=frontier[0],score=g[id];
    for(let i=1;i<count;i++) {
      const next=frontier[i],cost=g[next];
      if(cost<score || (cost===score && next<id)) {score=cost;id=next;slot=i;}
    }
    if(score>=total) break;
    frontier[slot]=frontier[--count];
    closed[id]=1;
    if(score+exits[id]<total) { best=id; total=score+exits[id]; }
    for(const link of nodes[id].links) {
      if(closed[link.to]) continue;
      const next = score+link.d+(penalty ? penalty(nodes[id],nodes[link.to]) : 0);
      if(next>=g[link.to]) continue;
      if(g[link.to]===Infinity) frontier[count++]=link.to;
      g[link.to]=next; prev[link.to]=id;
    }
  }
  if(best===-1) return direct ? [target] : [];
  const path=[target];
  if(last) path.push(last);
  for(let id=best;id>=0;id=prev[id]) {
    if(distance(nodes[id],path.at(-1))>.12) path.push(nodes[id]);
  }
  // The nearest graph junction can be behind the player. Skip it as soon as
  // the next stretch can be walked directly, including the slope at a landing.
  // A shortcut may be clear to walk but cut back into the avoided area.
  const from=first||start;
  while(path.length>(first?1:2) && walk(from,path.at(-2))) {
    const via=path.at(-1),to=path.at(-2);
    if(penalty && penalty(from,to)>penalty(from,via)+penalty(via,to)+.1) break;
    path.pop();
  }
  if(first) path.push(first);
  path.reverse();
  return bounded && lengthFrom(start,path)>maxWalk ? [] : path;
}

function guideRoute(map,start,goal,landing,penalty) {
  const line=route(map,landing||start,goal,.36,penalty);
  if(landing && line.length) line.unshift(landing);
  return line;
}

function marker(tf, label, color) {
  const g=new T.Group(), paint=new T.MeshBasicMaterial({color,toneMapped:false,depthWrite:false,transparent:true,opacity:.88});
  const evac=label==='EVAC';
  const ring=new T.Mesh(new T.RingGeometry(evac?3.8:1.05,evac?4:1.14,48),paint);
  ring.rotation.x=-Math.PI/2; ring.position.y=.065; g.add(ring);
  const decal=tf.canvas(128,128), c=decal.getContext('2d');
  const sign=new T.Sprite(new T.SpriteMaterial({map:tf.tex(decal,{aniso:false}),toneMapped:false,depthWrite:false}));
  g.setLabel=value=>{
    if(value===g.userData.label) return;
    g.userData.label=value;
    c.clearRect(0,0,128,128);
    c.fillStyle='#081926'; c.strokeStyle=color; c.lineWidth=6;
    c.beginPath(); c.arc(64,64,54,0,Math.PI*2); c.fill(); c.stroke();
    c.fillStyle=color; c.font='bold '+(value.length>2?32:63)+'px sans-serif';
    c.textAlign='center'; c.textBaseline='middle'; c.fillText(value,64,68,92);
    sign.material.map.needsUpdate=true;
  };
  g.setLabel(label);
  sign.position.y=evac?2.55:2.34; sign.scale.setScalar(evac?1.9:.86); g.add(sign);
  return g;
}

// Clear raised treads and the metal skins over flat landings.
const trailLift=.084;

// One draw for the next stretch of the route. Sample the supporting floor as
// we go: the station has two different walkable surfaces at the same X/Z.
export class Trail {
  constructor() {
    const shape = new T.Shape();
    shape.moveTo(0,.38); shape.lineTo(.47,-.06); shape.lineTo(.47,-.29);
    shape.lineTo(0,.11); shape.lineTo(-.47,-.29); shape.lineTo(-.47,-.06);
    shape.closePath();
    const geo = new T.ShapeGeometry(shape).rotateX(-Math.PI/2);
    const paint = new T.MeshBasicMaterial({
      transparent:true, opacity:.71, depthWrite:false, toneMapped:false, side:T.DoubleSide,
    });
    this.mesh = new T.InstancedMesh(geo,paint,9);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.normal=new T.Vector3();
    this.side=new T.Vector3();
    this.back=new T.Vector3();
    this.matrix=new T.Matrix4();
  }

  stamp(world,x,z,feet,dx,dz) {
    // Feet use the highest surface under a wide collision body. Paint
    // on the actual plane at the centre, including a cross-slope turn.
    const base=world.groundAt(x,z,.0001,feet+.08),c=world._gcol;
    if(!c || feet-base>.32) return false;
    const y=world.hAt(c,x,z);
    const rise=c.kind===1 ? c.dir*(c.yHigh-c.yLow) : 0;
    const sx=rise && c.axis===0 ? rise/(c.maxX-c.minX) : 0;
    const sz=rise && c.axis!==0 ? rise/(c.maxZ-c.minZ) : 0;
    const {side,normal,back,matrix,mesh}=this;
    normal.set(-sx,1,-sz).normalize();
    back.set(-dx,-dx*sx-dz*sz,-dz).normalize();
    side.crossVectors(normal,back);

    // Enclose both wings and the point. Keep the whole footprint on
    // this slab and out of neighbouring rails, steps and columns.
    const rx=Math.abs(side.x)*.47+Math.abs(back.x)*.38;
    const rz=Math.abs(side.z)*.47+Math.abs(back.z)*.38;
    const h=Math.abs(side.y)*.47+Math.abs(back.y)*.38;
    if(c.ground && world.trackRails) {
      // Slide the painted footprint off the 14 cm wide rail. In
      // particular, keep a path running along a rail visible.
      for(const rail of world.trackRails) {
        const room=rx+.085;
        if(Math.abs(x-rail)<room) x=rail+(x<rail?-room:room);
      }
    }
    let scale=Math.min(1,(Math.min(x-c.minX,c.maxX-x)-.012)/rx,(Math.min(z-c.minZ,c.maxZ-z)-.012)/rz);
    if(scale<.52) return false;
    const cols=world._query(x-rx-.012,z-rz-.012,x+rx+.012,z+rz+.012);
    for(const q of cols) {
      if(q===c || q.minY>=y+h+.10 || q.maxY<=y-h+.001) continue;
      const ux=(Math.max(q.minX-x,x-q.maxX)-.012)/rx;
      const uz=(Math.max(q.minZ-z,z-q.maxZ)-.012)/rz;
      scale=Math.min(scale,Math.max(ux,uz));
      if(scale<.52) return false;
    }
    // At a hairpin the return lane can run straight over an earlier
    // chevron. Try an offset instead of superimposing opposing arrows.
    const positions=mesh.instanceMatrix.array;
    for(let i=12;i<mesh.count*16;i+=16) {
      if((x-positions[i])**2+(y+trailLift-positions[i+1])**2+(z-positions[i+2])**2<.93**2)
        return false;
    }
    matrix.makeBasis(side.multiplyScalar(scale),normal,back.multiplyScalar(scale));
    matrix.setPosition(x,y+trailLift,z);
    mesh.setMatrixAt(mesh.count++,matrix);
    return true;
  }

  update(world,start,path,color) {
    const mesh=this.mesh;
    mesh.material.color.setHex(color);
    mesh.count=0;
    // Anchor the chevrons to the destination. Replanning the same
    // straight lane should leave all the remaining marks in place.
    let a=start,length=0;
    for(const b of path) {length+=Math.hypot(b.x-a.x,b.z-a.z);a=b;}
    if(length<1.65) return;
    const spacing=2.25, nearest=1.35, endGap=.75;
    let until=length<nearest+endGap ? length*.78 : nearest+(length-nearest-endGap)%spacing;
    a=start;
    let y=start.y,delay=0;
    trace: for(let index=0;index<path.length;index++) {
      const b=path[index],next=path[index+1];
      const len=Math.hypot(b.x-a.x,b.z-a.z);
      if(len<.0001) {a=b;continue;}
      const dx=(b.x-a.x)/len,dz=(b.z-a.z)/len;
      for(let d=0;d<len-1e-6;) {
        const step=Math.min(.25,len-d,until);
        d+=step;until-=step;
        const x=a.x+dx*d,z=a.z+dz*d;
        const floor=world.groundAt(x,z,.31,y+.55);
        if(Math.abs(y-floor)>.55) break trace;
        y=floor;
        if(until>1e-6) continue;
        // A mark just before a sharp bend would point into the wall.
        // Put it on the outgoing leg, keeping later marks anchored.
        if(next && !delay && len-d<.85) {
          const u=next.x-b.x,v=next.z-b.z,span=Math.hypot(u,v);
          if(span>.25 && dx*u+dz*v<span*.8) {
            until=delay=len-d+.18;
            continue;
          }
        }
        if(!mesh.count && index>0 &&
           !world.lineClear(start.x,start.y+1.6,start.z,x,y+trailLift,z)) {
          // Keep one visible cue as the player approaches a blind turn.
          for(const t of [1.4,.85,.4,0]) {
            if(t>=d-.15) continue;
            const px=a.x+dx*t,pz=a.z+dz*t;
            const py=world.groundAt(px,pz,.31,a.y+.55);
            if(world.lineClear(start.x,start.y+1.6,start.z,px,py+trailLift,pz) &&
               this.stamp(world,px,pz,py,dx,dz)) break;
          }
        }
        if(!this.stamp(world,x,z,y,dx,dz)) {
          // Prefer a nearby place along the same segment to a sliver
          // of an arrow at the lip of a landing.
          for(const offset of [.42,-.42,.78,-.78,-1.06,1.06,1.42]) {
            if(d+offset<0 || d+offset>len) continue;
            const px=x+dx*offset,pz=z+dz*offset;
            if(!mesh.count && Math.hypot(px-start.x,pz-start.z)<1.15) continue;
            const py=world.groundAt(px,pz,.31,y+.55);
            if(Math.abs(y-py)<=.55 && this.stamp(world,px,pz,py,dx,dz)) break;
          }
        }
        if(mesh.count===mesh.instanceMatrix.count) break trace;
        until=spacing-delay;
        delay=0;
      }
      a=b;
    }
    mesh.instanceMatrix.needsUpdate=true;
  }
}

class Guest {
  constructor(game, index) {
    this.actor=person(game.assets.cast,index?'Medic':'Pilot');
    this.cover=new CoverPose();
    const contact = new T.Mesh(new T.CircleGeometry(.54,18), new T.MeshBasicMaterial({
      map:game.shared.contact,color:0x051118,transparent:true,opacity:.65,depthWrite:false,
    }));
    contact.rotation.x=-Math.PI/2; contact.position.y=.035;
    this.actor.root.add(contact);
    this.pin=marker(game.tex,String(index+1),'#ffd067');
    this.body={pos:this.actor.root.position, vel:new T.Vector3(),radius:.29,height:1.8,onGround:true,step:.55,airStep:.2,snap:.48};
    this.actor.gait.body=this.body;
    this.actor.gait.shadow=contact;
    this.pos=this.body.pos; this.index=index;
    this.reset();
  }

  reset(at) {
    this.follow=false; this.safe=false; this.path=[]; this.travel=0; this.replan=0;
    this.gate=null;
    this.active=!!at;
    this.actor.root.visible=this.pin.visible=this.active;
    if(!at) return;
    this.pos.copy(point(at)); this.pin.position.copy(this.pos);
    this.body.vel.set(0,0,0); this.body.onGround=true; this.body.groundCol=null; this.body.landed=0;
    this.actor.root.rotation.y=Math.PI;
    this.actor.gait.reset();
    this.actor.pose(0,0,0,true);
  }

  move(g,dt,rank) {
    const player=g.player.body.pos, here=this.pos;
    let stride=0,speedNow=0;
    if (this.follow) {
      this.replan-=dt;
      const gate=g.rescue.atExit ? g.rescue.exit : null;
      // On entry the goal switches from the player to the gate. Do not
      // spend another planning interval walking to the old destination.
      if((this.replan<=0 || this.gate!==gate) && (gate || g.player.body.onGround)) {
        this.replan=.21;
        const goal=gate ? gate.position : player;
        const path=route(g.map,here,goal.clone(),this.body.radius);
        if(path.length || gate!==this.gate) this.path=path;
        this.gate=gate;
      }
      while(this.path.length && distance(this.path[0],here)<.23) this.path.shift();
      const target=this.path[0], b=this.body;
      const stop=g.rescue.atExit ? .95+rank*.96 : 1.25+rank*1.3;
      b.vel.x=b.vel.z=0;
      if(target && !(this.path.length===1 && near(here,target,stop))) {
        const dx=target.x-here.x, dz=target.z-here.z, gap=Math.hypot(dx,dz);
        // Ease off behind the player, but match a sprint down a long street.
        // Route length also catches a follower still rounding the other side
        // of a wall even if it is physically close to the player.
        const trail=lengthFrom(here,this.path);
        const pace=Math.min(ESCORT_SPEED,3.1+Math.max(0,trail-stop)*1.38);
        const room=this.path.length===1 && Math.abs(here.y-target.y)<.85 ? Math.max(0,gap-stop) : gap;
        const speed=Math.min(room/Math.max(dt,.001),pace);
        if(gap>.03){
          b.vel.x=dx*speed/gap; b.vel.z=dz*speed/gap;
        }
      }
      if(b.onGround) {
        stepAside(g.world,b,g.player.body,g.rescue.atExit,dt,stop);
        spaceTeam(b,g.rescue.people,dt,g.world,g.player);
      }
      const x=here.x,z=here.z;
      g.world.moveBody(b,dt);
      if(b.landed>3) g.landing(b);
      const moved=Math.hypot(here.x-x,here.z-z);
      speedNow=moved/Math.max(dt,.001);
      if(speedNow>.1) {
        // After avoidance and wall slides, face the actual stride.
        const facing=this.actor.root.rotation, turn=Math.atan2(x-here.x,z-here.z)-facing.y;
        facing.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-16*dt));
      }
      if(b.onGround) this.travel+=Math.PI*moved/stepLength(speedNow);
      stride=Math.min(1,speedNow/3.2);
    } else {
      this.actor.root.rotation.y=Math.atan2(here.x-player.x,here.z-player.z);
    }
    // Don't fill the camera with the inside of a face at the interaction pin.
    this.actor.root.visible=distance(here,player)>.34;
    this.cover.measure(g.world,this.actor,this.actor.root.rotation.y);
    this.actor.gait.advance(dt,speedNow,this.travel);
    this.actor.pose(this.travel,stride,g.reduceMotion.matches?0:g.time+this.index,!this.follow,speedNow,this.cover);
    if(dt>0 && this.follow && !this.safe) g.groundContact(this.actor.gait,this.travel);
  }
}

class Archive {
  constructor(game,index) {
    this.index=index;
    this.root=game.assets.cast.getObjectByName('cast_Archive').clone(true);
    this.root.traverse(o=>{ if(o.isMesh) o.receiveShadow=true; });
    this.pin=marker(game.tex,String(index+1),'#ffd067');
    this.pos=this.root.position;
  }

  reset(at) {
    this.root.visible=this.active=!!at;
    if(!at) return;
    this.pos.copy(point(at)); this.pin.position.copy(this.pos);
  }
}

export class Rescue {
  constructor(game) {
    this.game=game;
    const group=this.group=new T.Group();
    group.visible=false; game.scene.add(group);
    this.people = [new Guest(game,0),new Guest(game,1)];
    for(const who of this.people) group.add(who.actor.root,who.pin);
    this.cases = [new Archive(game,0),new Archive(game,1)];
    for(const item of this.cases) group.add(item.root,item.pin);
    this.trail=new Trail();
    const exit=marker(game.tex,'EVAC','#79ffba');
    this.relay=marker(game.tex,'E','#ffce65');
    const display = game.tex.canvas(256,128), c = display.getContext('2d');
    c.fillStyle='#152a34'; c.fillRect(0,0,256,128);
    c.fillStyle='#fff'; c.font='bold 23px monospace'; c.fillText('LINK / 02',100,79);
    for(let i=0;i<4;i++) c.fillRect(20+17*i,83-14*i,11,12+14*i);
    this.screen=new T.Mesh(new T.PlaneGeometry(.94,.44),new T.MeshBasicMaterial({
      map:game.tex.tex(display),toneMapped:false,
    }));
    group.add(this.relay,this.screen,this.trail.mesh);
    const stripes=new T.MeshBasicMaterial({color:0x83ffb2,toneMapped:false});
    const lights=new T.InstancedMesh(new T.BoxGeometry(.08,.5,.08),stripes,12);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      lights.setMatrixAt(i,new T.Matrix4().makeTranslation(Math.cos(a)*3.9,.25,Math.sin(a)*3.9));
    }
    exit.add(lights);
    this.gates=[exit,exit.clone(true)];
    group.add(...this.gates);
    this.path=[]; this.result=null;
    this.playerStart=new T.Vector3();
    this.escortStart=new T.Vector3();
    this.book=new CampaignRecords();
    this.reset(false);
  }

  get par() { return this.game.mission.seconds; }
  get recordKey() { return this.game.scoreKey; }
  get best() { return this.book.values[this.recordKey]; }

  reset(enabled,stage=null) {
    const {mission,map}=this.game;
    this.group.visible=enabled;
    this.delivery=mission.delivery;
    this.targets=this.delivery ? this.cases : this.people;
    this.count=mission.targets.length;
    this.taken=new Set(stage?.taken);
    this.inside=0; this.focus=null; this.cacheRoute=false; this.preferred=null;
    this.ramp=0;this.rampChoices=null;
    this.interaction=null;
    this.locked=!!mission.relay && !stage;
    this.hold=0; this.extraction=0; this.atExit=false;
    this.path=[]; this.nextGuide=0; this.result=null; this.close=false;
    this.trail.mesh.visible=enabled;
    for(const who of this.people) {
      who.reset(enabled && !this.delivery && mission.targets[who.index]);
      who.safe=who.active && !!stage?.evacuated.includes(who.index);
      who.follow=who.active && !who.safe && this.taken.has(who.index);
      who.actor.root.visible=who.active && !who.safe;
      who.pin.visible=who.active && !this.locked && !who.follow && !who.safe;
    }
    for(const item of this.cases) {
      item.reset(enabled && this.delivery && !this.taken.has(item.index) && mission.targets[item.index]);
      item.pin.visible=item.active && !this.locked;
    }
    this.exits=this.gates.slice(0,mission.exits.length);
    this.exit=this.exits[0];
    this.gates.forEach((gate,i)=>{
      gate.visible=false;
      if(mission.exits[i]) gate.position.copy(point(mission.exits[i]));
    });
    this.relay.visible=this.locked;
    this.screen.visible=!!mission.relay;
    if(mission.relay) this.relay.position.copy(point(mission.relay));
    if(map.plan.display) this.screen.position.copy(point(map.plan.display));
    this.screen.material.color.setHex(this.locked ? 0xffad38 : 0x68ffc1);
    if(enabled) this.guide();
  }

  get linked() { return this.taken.size; }
  get evacuated() { return this.people.reduce((n,p)=>n+Number(p.safe),0); }

  // Victory and campaign rewards include earlier trips. At the gate the
  // HUD, route sheet and replay instead count only the current group.
  objectiveCounts(out={}) {
    const safe=this.atExit ? this.evacuated : 0;
    out.n=this.atExit ? Math.max(0,this.inside-safe) : this.linked;
    out.total=this.atExit ? this.linked-safe : this.count;
    return out;
  }

  escortName(who) {
    return (who.index+1)+' · '+this.game.translate(who.index?'rescue.medic':'rescue.pilot');
  }

  escortDistance(who) {
    if(this.atExit) return gateDistance(who.pos,who.path,this.exit.position);
    return who.path.length ? lengthFrom(who.pos,who.path) : distance(who.pos,this.game.player.body.pos);
  }

  distanceLabel(metres) {
    if(!Number.isFinite(metres)) return '—';
    return (metres>0 && metres<1 ? '<1' : Math.ceil(metres-1e-7))+' m';
  }

  waitingFor() {
    let last=null,metres=0;
    for(const who of this.people) {
      if(!who.follow) continue;
      const d=this.escortDistance(who);
      if(d>metres) { last=who;metres=d; }
    }
    return last ? {name:this.escortName(last),range:this.distanceLabel(metres)} : null;
  }
  get atCache() { return this.focus===this.game.manifest.group; }
  get phase() {
    if(this.locked) return 'relay';
    if(this.atExit) {
      if(this.delivery) return 'handoff';
      if(this.inside<this.linked) return 'wait';
      return this.linked===this.count ? 'extract' : 'partial';
    }
    if(this.linked<this.count && !this.exits.includes(this.focus)) return this.delivery ? 'collect' : 'rescue';
    return this.delivery ? 'deliver' : 'escort';
  }

  get actionProgress() { return Math.min(1,this.atExit ? this.extraction : this.hold/useSeconds); }

  // Save primitive values so a later pickup cannot change an earlier clip.
  snapshot(out={}) {
    out.phase=this.phase;
    this.objectiveCounts(out);
    out.percent=Math.floor(100*this.actionProgress);
    out.linked=this.linked;
    out.evacuated=this.evacuated;
    out.manifest=this.game.manifest.found;
    out.complete=this.extraction>=1 && this.inside===this.count;
    return out;
  }

  get metres() {
    // A relay directly overhead can still be a long walk via a ramp.
    const p=this.game.player.guidePosition;
    return this.path.length ? lengthFrom(p,this.path) : distance(p,this.focus.position);
  }

  toggleCache() {
    if(this.game.manifest.found || !this.group.visible) return;
    this.cacheRoute=!this.cacheRoute;
    this.guide();
    this.game.ui.helpKey='';
  }

  // Stable numbers keep the shortcuts and map labels aligned after a pickup.
  get destinations() {
    const choices=[];
    if(!this.group.visible || this.locked) return choices;
    for(const item of this.targets) if(item.pin.visible) choices.push({id:item.index+1,node:item.pin});
    this.exits.forEach((gate,i)=>{ if(gate.visible) choices.push({id:i+3,node:gate}); });
    return choices;
  }

  selectDestination(id) {
    const g=this.game;
    if(!this.group.visible || !g.input.down('Tab')) return;
    if(id===8 || id===9) {
      if(!this.rampChoices) this.guide();
      if(!this.rampChoices?.some(item=>item.gate.id===id)) return;
      this.ramp=this.ramp===id?0:id;
      this.guide();
      g.sound.ui(1);
      g.ui.helpKey='';
      return;
    }
    if(!id) this.ramp=0;
    const target=this.destinations.find(d=>d.id===id);
    if(id!==0 && !target) return;
    this.preferred=target?.node && (this.preferred!==target.node || this.cacheRoute) ? target.node : null;
    this.cacheRoute=false;
    this.focus=null;
    this.guide();
    g.sound.ui(1);
    g.ui.helpKey='';
  }

  // The selected approach lasts for this leg. Acquiring the case opens
  // a fresh choice for the return. A manifest detour only suspends it.
  customsPaths(start,goal,path,landing) {
    const {map,input}=this.game;
    this.rampChoices=null;
    if(this.atExit) this.ramp=0;
    if(map.key!=='pier' || (!this.delivery && !this.linked) ||
        this.atCache || this.atExit || !path.length) return path;
    const sheet=input.down('Tab');
    if(!sheet && !this.ramp) return path;
    const crossing=onGallery(start)!==onGallery(goal);
    const returning=this.delivery && this.linked;
    const shipyard=returning && this.ramp===8 && pastWestRamp(start);
    if(!crossing && !shipyard) {
      this.ramp=0;
      return path;
    }
    const choices=[];
    let selected=path;
    for(const gate of CUSTOMS_RAMPS) {
      if((!sheet || !crossing) && gate.id!==this.ramp) continue;
      const line=guideRoute(map,start,goal,landing,customsCost(gate.id,this.delivery));
      if(!line.length || (crossing && usedRamp(start,line)!==gate)) continue;
      if(gate.id===this.ramp) selected=line;
      if(sheet) choices.push({gate,path:line,range:this.distanceLabel(lengthFrom(start,line))});
    }
    if(sheet && (choices.length===2 || choices.some(v=>v.gate.id===this.ramp))) {
      this.rampChoices=choices;
    }
    return selected;
  }

  // Automatic routes favor the current destination by four metres. A pinned
  // route survives a detour to the manifest, and a gate can always be entered.
  guide() {
    const g=this.game, p=g.player.guidePosition, m=g.manifest;
    const landing=g.map.key==='pier' ? customsLanding(g.world,p,g.player.body.radius) : null;
    if(m.found) this.cacheRoute=false;
    const allowSplit=!this.delivery && this.exits.length>1 && this.linked>this.evacuated;
    const ready=this.linked===this.count;
    for(const gate of this.exits) gate.visible=ready || allowSplit;
    if(!this.preferred?.visible) this.preferred=null;
    const entered=this.exits.find(gate=>gate.visible && near(g.player.body.pos,gate.position,gateRadius));
    this.atExit=!!entered;
    let choices=this.locked ? [this.relay] : ready ? this.exits
      : this.targets.filter(t=>t.pin.visible).map(t=>t.pin);
    if(entered) choices=[entered];
    else if(this.cacheRoute) choices=[m.group];
    else if(this.preferred) choices=[this.preferred];

    let next=null, best=Infinity, path=[];
    for(const target of choices) {
      const line=guideRoute(g.map,p,target.position,landing);
      const length=line.length ? lengthFrom(p,line) : 1000+distance(p,target.position);
      const score=length-(this.focus===target ? 4 : 0);
      if(score<best) { next=target; best=score; path=line; }
    }
    if(this.focus!==next) { this.focus=next; this.hold=0; this.close=false; }
    const exiting=this.exits.includes(next);
    if(exiting) this.exit=next;
    if(next) path=this.customsPaths(p,next.position,path,landing);
    this.path=path;
    this.trail.update(g.world,landing||p,path,this.atCache ? 0x69e5ff : exiting ? 0x69ffb2 : 0xffc553);
    this.nextGuide=.33;
  }

  interact(pin=this.focus) {
    const g=this.game, tr=g.translate;
    this.ramp=0;
    let message;
    if(this.locked) {
      this.locked=false;
      this.relay.visible=false;
      this.screen.material.color.setHex(0x68ffc1);
      for(const target of this.targets) target.pin.visible=target.active;
      message=tr(this.delivery?'delivery.online':'rescue.online');
    } else {
      const item=this.targets.find(t=>t.pin===pin);
      this.taken.add(item.index);
      item.pin.visible=false;
      if(this.delivery) {
        item.active=item.root.visible=false;
        message=tr('delivery.join',{n:this.linked,total:this.count});
      } else {
        item.follow=true;
        const name=tr(item.index ? 'rescue.medic' : 'rescue.pilot');
        message=tr('rescue.join',{name,n:this.linked,total:this.count});
      }
    }
    this.interaction=null;
    this.hold=0; this.close=false;
    g.ui.toast(message,'cash');
    g.sound.pickup();
    this.guide();
    if(this.linked<this.count) g.saveStage();
  }

  beginStep() {
    return this.playerStart.copy(this.game.player.body.pos);
  }

  update(dt,from=this.game.player.body.pos) {
    const g=this.game, b=g.player.body;
    if(!this.group.visible || !g.player.alive || g.endT>0) return;
    const player=b.pos;
    this.nextGuide-=dt;
    const inGate=this.exits.some(o=>o.visible && near(player,o.position,gateRadius));
    if(inGate!==this.atExit || (this.atCache && g.manifest.found) ||
       (this.nextGuide<=0 && b.onGround)) this.guide();
    while(this.path.length>1 && distance(player,this.path[0])<1.3 &&
          (distance(player,this.path[0])<.32 || g.world.walkableLink(player,this.path[1],b.radius,b.height))) {
      this.path.shift();
    }
    // Walking up to the other objective must still work with a route pinned.
    let pin=null;
    if(b.onGround && !this.atExit) {
      if(this.locked) pin=this.relay;
      else for(const item of this.targets) {
        if(item.pin.visible && near(player,item.pos,useRadius)) { pin=item.pin; break; }
      }
      if(pin) {
        const target=pin.position;
        if(!near(player,target,useRadius) || !g.world.lineClear(player.x,player.y+1.05,player.z,
            target.x,target.y+(this.delivery && !this.locked ? .38 : 1.26),target.z)) pin=null;
      }
    }
    if(pin!==this.interaction) this.hold=0;
    this.interaction=pin; this.close=!!pin;
    const landing=b.landed>0 ? b.landAfter : 0;
    if(pin && g.input.down('KeyE')) {
      this.hold+=timeInside(dt,from,player,pin.position,useRadius,landing);
      if(this.hold>=useSeconds-clockEpsilon) this.interact(pin);
    } else this.hold=0;
    const gate=this.atExit && this.exit.position;
    let rank=0,gathered=gate ? timeInside(dt,from,player,gate,gateRadius,landing) : 0;
    this.inside=this.delivery ? (this.atExit ? this.linked : 0) : this.evacuated;
    for(const who of this.people) {
      if(!who.active || who.safe) continue;
      if(gate && who.follow) this.escortStart.copy(who.pos);
      who.move(g,dt,rank);
      if(who.follow) {
        rank++;
        if(gate && near(who.pos,gate,gateRadius)) {
          this.inside++;
          gathered=Math.min(gathered,timeInside(dt,this.escortStart,who.pos,gate,gateRadius));
        }
      }
    }
    this.trail.mesh.visible=(!this.close || this.focus!==this.interaction) && !this.atExit;
    if(!this.atExit || !b.onGround || this.inside!==this.linked) {
      this.extraction=0;
      return;
    }
    const held=this.extraction+gathered;
    this.extraction=held>=1-clockEpsilon ? 1 : held;
    if(this.extraction<1) return;
    if(this.inside===this.count) {
      // End at the hold boundary. Retain wall time lost to a stall and
      // remove only the unused tail of this final simulation step.
      g.elapsed=Math.max(0,g.elapsed-Math.max(0,held-1));
      g.endWin=true;
      g.finish();
    } else {
      // The market courtyards also accept separate trips. Someone who has
      // already left stays safe if the player later retries the other wing.
      for(const who of this.people) if(who.follow) {
        who.follow=false; who.safe=true; who.actor.root.visible=false;
      }
      this.preferred=null;
      this.extraction=0;
      g.sound.pickup();
      g.ui.toast(g.translate('rescue.safe',{n:this.evacuated,total:this.count}),'cash');
      this.guide();
      g.saveStage();
    }
  }

  finish() {
    const g=this.game;
    const seconds=Math.max(1,missionSeconds(g.elapsed)),timely=seconds<=this.par;
    const stars=1+Number(g.manifest.found)+Number(timely);
    this.result={stars,seconds,manifest:g.manifest.found,timely};
    this.book.finish(this.recordKey,this.result);
  }

  // Use the same transform for the minimap and the route sheet on Tab.
  plot(plot) {
    if(!this.group.visible) return;
    if(!plot.clip) for(const who of this.people) {
      if(who.follow && this.escortDistance(who)>(this.atExit?0:4))
        plot.route(who.path,'#98fff1',who.pos,true);
    }
    const ramps=!plot.clip && this.rampChoices;
    const through=ramps && usedRamp(this.game.player.guidePosition,this.path);
    if(through) for(const option of ramps) {
      if(option.gate!==through) plot.route(option.path,'#8cb8da',plot.player,true);
    }
    plot.route(this.path,this.atCache?'#69e5ff':this.exits.includes(this.focus)?'#8dffbe':'#ffdd8c');
    if(this.locked) plot.pin(this.relay.position,this.relay.userData.label,'#ffcd63',16);
    else {
      for(const w of this.targets) if(w.pin.visible) {
        const id=w.index+1;
        const at=plot.pin(w.pos,String(id),'#ffce66',15,w.pin===this.focus);
        if(!plot.clip) this.sheetPins.push({id,...at});
      }
      for(const [i,gate] of this.exits.entries()) if(gate.visible) {
        const number=!plot.clip && this.exits.length>1;
        const at=plot.pin(gate.position,number?String(i+3):'✓','#7affb4',16,gate===this.focus);
        if(!plot.clip) this.sheetPins.push({id:i+3,...at});
      }
      for(const w of this.people) if(w.follow)
        plot.pin(w.pos,plot.clip?'':String(w.index+1),'#98fff1',plot.clip?8:13);
      if(through) for(const {gate} of ramps) {
        const at=plot.pin(gate,String(gate.id),gate===through?'#ffdb93':'#9fcff4',14,gate===through,null,19);
        this.sheetPins.push({id:gate.id,...at});
      }
    }
  }

  sheet(canvas,alternate=null) {
    const {map,player}=this.game, ctx=canvas.getContext('2d');
    const s=canvas.width/map.mapCanvas.width;
    // Exclude the non-playable strip of sea used by the rotating pier radar.
    canvas.height=Math.round((map.bounds.maxZ+8-map.mapOrigin.z)*map.mapScale*s);
    const scale=Math.min(canvas.clientWidth/canvas.width,canvas.clientHeight/canvas.height);
    const pos=player.body.pos;
    ctx.save(); ctx.scale(s,s);
    this.sheetSmoke=drawDistrict(ctx,this.game);
    ctx.restore();
    const project=(x,z)=>({x:(x-map.mapOrigin.x)*s*map.mapScale,y:(z-map.mapOrigin.z)*s*map.mapScale});
    const plot=new TacticalPlot(ctx,project,player.guidePosition,null,scale), k=plot.size;
    this.sheetPins=[];
    this.game.loot.plotRoute(plot);
    if (this.game.signalMode) this.game.signal.plot(plot,this.sheetPins,alternate);
    else if (this.game.rangeMode) this.game.range.plot(plot);
    else if (this.game.mode==='classic') this.game.search.draw(plot,map.mapScale*s,this.sheetPins);
    else this.plot(plot);
    const {target,found,icon}=this.game.manifest;
    if (target && !found) plot.pin(target,'','#69e5ff',18,false,icon);
    // Mission numbers take precedence when several drops share a position.
    this.game.loot.plot(plot,this.sheetPins);
    plot.drawLabels();
    const here=project(pos.x,pos.z);
    ctx.save();ctx.translate(here.x,here.y);ctx.rotate(-player.yaw);ctx.scale(k,k);
    ctx.strokeStyle='#07121e';ctx.lineWidth=4;ctx.lineJoin='round';
    ctx.fillStyle='#fff';ctx.beginPath();ctx.moveTo(0,-15);ctx.lineTo(-11,11);ctx.lineTo(0,6);ctx.lineTo(11,11);ctx.closePath();
    ctx.stroke();ctx.fill();ctx.restore();
    return map.mapScale*s*scale;
  }

  pickOnSheet(canvas,x,y) {
    const g=this.game;
    if(g.input.locked || !g.input.down('Tab') || !this.sheetPins?.length) return;
    // object-fit:contain adds side bars on short landscape screens.
    const box=canvas.getBoundingClientRect();
    const scale=Math.min(box.width/canvas.width,box.height/canvas.height);
    const u=x-box.left-(box.width-canvas.width*scale)/2;
    const v=y-box.top-(box.height-canvas.height*scale)/2;
    if(u<0 || v<0 || u>canvas.width*scale || v>canvas.height*scale) return;
    let found=null, best=22;
    for(const marker of this.sheetPins) {
      const d=Math.hypot(marker.x*scale-u,marker.y*scale-v);
      if(d<best) { best=d; found=marker; }
    }
    if(!found) return;
    if(found.supply) g.loot.select(found.supply);
    else if(g.signalMode) g.signal.selectRoute(found.ahead);
    else g.routeGuide.selectDestination(found.id);
  }
}
