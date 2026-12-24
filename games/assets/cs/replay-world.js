import * as T from 'three';
import { SmokeVolumes, smokeBlocks } from './smoke.js';
import { ReplayCamera } from './replay-camera.js';
import { Headroom, projectView } from './camera-settings.js';
import { FlightTrace } from './replay-flight.js';
import { sizeLanding } from './throw-field.js';
import { tracerMaterial, tracerSpan, sizeTracer, TRACER_WINDOW } from './replay-tracer.js';
import { ShotPath } from './shot-path.js';
import { SupplyCases } from './supply-cases.js';
import { flashGain } from './weapon-pose.js';
import { syncAction } from './weapon-action.js';
import { grenadeBlink } from './grenade-flight.js';
import { clearLights, lightMuzzle, MUZZLE_TIME, PLAYER_FLASH_TIME, playerFlash, transmission } from './combat-lights.js';
import { CaseReplay } from './cases.js';
import { PatrolBeam, patrolLamp, lampView } from './patrol-beam.js';
import { allyScale, beaconTicks, sizeBeacon } from './signal-field.js';

const axis=new T.Vector3(0,0,1), delta=new T.Vector3();
const segment={};
const origin=new T.Vector3();
const lens=new T.Vector3(), observer=new T.Vector3(), forward=new T.Vector3();
const reflectionLimit=Math.cos(Math.PI/15);

// Transforms are applied only to display copies. Geometry and textures are
// shared. The map's static group is returned to its scene on close.
export class ReplayWorld {
  constructor(game,tape) {
    this.game=game;
    this.tape=tape;
    this.chase=new ReplayCamera(game.map);
    const world=this.scene=new T.Scene(), view=this.gear=new T.Scene();
    world.background=game.scene.background;
    world.fog=game.scene.fog;
    world.environment=view.environment=game.scene.environment;
    this.targets=[];
    this.actors=[];
    this.trails=[];
    this.bolts=[];
    this.disposables=[];
    this.flashes=[];
    this.optics=[];
    this.patrols=[];
    this.colors=[];
    this.fades=[];
    this.lines=[];
    this.blasts=[];
    this.items={frag:[],smoke:[]};
    this.lamps=[];
    this.flames=[];
    this.frags=[];
    this.burning=[];
    // Skip the source barrel itself in cover tests, using the collider
    // owned by the replay world even when the live barrel was destroyed.
    this.drumSources=[];
    for(const col of this.chase.collision.cols) if(col.drum) {
      const {i,x,y,z}=col.drum;
      this.drumSources[i]={x,y,z,col};
    }
    this.smoke=new SmokeVolumes(world);
    this.brass=new CaseReplay(world,game.weapons.cases.mesh);
    this.fieldCases=new CaseReplay(world,game.fx.fieldCases.mesh);
    this.disposables.push(this.brass.mesh,this.fieldCases.mesh);
    this.surfaces={};
    for(const kind of Object.keys(tape.surfaces)) {
      if(!tape.surfaces[kind].length && !tape.highlight?.surfaces[kind].length &&
          !tape.contact?.surfaces[kind].length) continue;
      const layer=this.surfaces[kind]=game.fx[kind].copyTo(world);
      this.disposables.push(layer);
    }
    this.drops=tape.drops;
    if(this.drops.length) {
      this.supplies=new SupplyCases(world,game.loot.models.assets);
      this.onField=[];
      this.disposables.push(this.supplies);
    }
    const field=game.signalMode ? game.signal.field : null;
    const actors=game.enemies.list.length+game.signal.allies.length;
    for(const [i,src] of tape.roots.entries()) {
      const root=src.clone();
      if(i===0) this.camera=root;
      else if(i===1) view.add(root);
      else world.add(root);
      if(i>=2 && i<2+actors) {
        if(i>=2+game.enemies.list.length) root.userData.replayAlly=true;
        this.actors.push(root);
      }
      if(src===tape.hero) {
        this.hero=root;
        this.actors.push(root);
      }
      root.traverse(node=>{
        const original=tape.nodes[this.targets.length];
        this.targets.push(node);
        if(original.userData.worldBolt) {
          node.ranges=original.ranges;
          this.bolts.push(node);
        }
        if(game.rescueMode && game.rescue.people.some(who=>who.actor.root===original)) this.actors.push(node);
        if(node.isInstancedMesh) this.disposables.push(node);
        if(node.isSprite) {
          const foe=game.enemies.list[i-2];
          if(foe && (original===foe.glint || original===foe.glare))
            this.optics.push({node,scope:original===foe.glint});
        }
        if(original===game.rescue.trail.mesh || original===field?.trail.mesh || original===field?.preview) this.trails.push(node);
        const flash=i===1 && node.isSprite;
        const fade=tape.fades.indexOf(node.material);
        const beacon=field && (node.material?.color===field.glow.color || field.letters.includes(original));
        const tinted=beacon || original===game.rescue.screen;
        if(flash || tinted || fade>=0) {
          // The ring, its ticks and its lights use one material. Keep that
          // relationship in the copy without mutating the live scene.
          if(fade>=0 && this.fades[fade]) {
            node.material=this.fades[fade];
            return;
          }
          node.material=node.material.clone();
          this.disposables.push(node.material);
          if(flash) this.flashes.push(node);
          if(tinted) this.colors.push(node.material.color);
          if(fade>=0) this.fades[fade]=node.material;
          if(field && original.material===field.glow) this.glow=node.material;
        }
      });
    }
    const copy=node=>this.targets[tape.nodes.indexOf(node)];
    if(!game.signalMode) for(const [i,e] of game.enemies.list.entries()) {
      const beam=copy(e.beam),glare=copy(e.glare);
      // Refit against the recorded cover, leaving the live mesh untouched.
      glare.userData.replayLamp=true;
      beam.geometry=new PatrolBeam();
      this.disposables.push(beam.geometry);
      this.patrols.push({beam,glare,root:this.actors[i],i});
    }
    if(field) {
      this.letters=field.letters.map(copy);
      this.beaconTicks=copy(field.ticks);
      this.squad=game.signal.squad.actors.map((actor,i)=>({
        body:copy(actor.group),shield:copy(field.shields[i]),
        badge:actor.team==='home' ? copy(field.allies[actor.slot-1]) : null,
      }));
    }
    if(game.rangeMode && game.range.field.paint) {
      this.plates=game.range.field.paint.copyTo(tape.nodes,this.targets);
      this.disposables.push(this.plates);
    }
    if(game.throwDrill) {
      const field=game.range.field,clone=node=>this.targets[tape.nodes.indexOf(node)];
      this.rings={pin:clone(field.pin),edge:clone(field.edge),marks:field.marks.map(clone)};
    }
    this.body={pos:this.hero.position,radius:tape.radius};
    this.headroom=new Headroom();
    for(const light of game.vmScene.children) if(light.isLight) {
      const clone=light.clone();
      view.add(clone);
      if(light===game.weapons.vmFlash) this.flash=clone;
    }
    // Reuse the scene's lighting variant. Reserve the player's own
    // lamp for their gun even when several actors fire at the same time.
    this.lights=[];
    for(const light of game.scene.children) if(light.isLight && light.visible) {
      const clone=light.clone();
      clone.intensity=0;
      world.add(clone);
      if(light===game.weapons.worldFlash) this.muzzle=clone;
      else if(game.fx.lights.some(s=>s.light===light)) this.lights.push({light:clone});
    }
    this.combatLights=[this.muzzle,...this.lights.map(s=>s.light)];
    this.scene.add(game.map.scene);
    game.renderer.shadowMap.needsUpdate=true;
    if(game.renderer.shadowMap.enabled) {
      // Three draws shadows before updating the lighting for a new scene.
      // Prime only its light counts so the first pass reuses the live depth
      // programs. An empty group avoids compiling the map's materials again.
      try { game.renderer.compile(new T.Group(),this.camera,world); }
      catch { /* The first draw can still prepare the programs. */ }
    }
  }

  close() {
    const g=this.game;
    g.scene.add(g.map.scene);
    g.map.paintDrums();
    g.map.animateAt(g.clock);
    g.renderer.shadowMap.needsUpdate=true;
    for(const resource of this.disposables) resource.dispose();
    this.smoke.dispose();
  }

  line(i) {
    if(!this.lines[i]) {
      const material=tracerMaterial();
      this.disposables.push(material);
      const mesh=this.lines[i]=new T.Mesh(this.game.fx.tracerGeo,material);
      this.scene.add(mesh);
    }
    return this.lines[i];
  }

  blast(i) {
    if(!this.blasts[i]) {
      const mat=new T.SpriteMaterial({map:this.game.fx.glowTex,color:0xffb561,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
      this.disposables.push(mat);
      this.scene.add(this.blasts[i]=new T.Sprite(mat));
    }
    return this.blasts[i];
  }

  showFlames({a,b,t},still) {
    const gain=still && !a.dim ? .28 : 1;
    let i=0, j=0;
    if(a.flames) for(const f of a.flames) {
      let lamp=this.flames[i];
      if(!lamp) {
        const material=new T.SpriteMaterial({map:this.game.fx.smokeTex,transparent:true,
          blending:T.AdditiveBlending,depthWrite:false});
        this.disposables.push(material);
        this.scene.add(lamp=this.flames[i]=new T.Sprite(material));
      }
      // The pool is recorded in sprite order. Only interpolate a flame
      // that is still alive on the next sample.
      while(b.flames?.[j]?.id<f.id) j++;
      const next=b.flames?.[j]?.id===f.id ? b.flames[j] : f;
      lamp.visible=true;
      lamp.position.set(f.x,f.y,f.z).lerp(next,t);
      const size=T.MathUtils.lerp(f.size,next.size,t);
      const scale=.3+(size-.3)*Math.sqrt(gain);
      lamp.scale.set(scale,scale,1);
      lamp.material.color.setHex(f.color);
      lamp.material.rotation=f.spin;
      lamp.material.opacity=gain*T.MathUtils.lerp(f.opacity,next.opacity,t);
      i++;
    }
    for(;i<this.flames.length;i++) this.flames[i].visible=false;
  }

  showHazards(frame) {
    const {a,b,t,time}=frame, still=this.game.reduceMotion.matches;
    const remaining=fuse=>Math.max(1e-6,fuse-(time-a.time));
    this.frags.length=this.burning.length=0;
    this.showFlames(frame,still);
    if(a.burning) for(const d of a.burning) {
      const source=this.drumSources[d.i];
      source.fuse=remaining(d.fuse);
      this.burning.push(source);
    }
    for(const items of Object.values(this.items)) for(const mesh of items) mesh.visible=false;
    // In follow view the practice ball can leave the hand between two
    // poses. The flight already owns that first fraction of a frame.
    const release=!a.items && this.following && this.projectile?.flight.training ? this.projectile : null;
    const items=release ? [release] : a.items;
    if(items) {
      const used={frag:0,smoke:0};
      for(const item of items) {
        const pool=this.items[item.type], i=used[item.type]++;
        if(!pool[i]) {
          this.scene.add(pool[i]=this.game.kit.flightMesh(item.type));
          if(item.type==='frag') this.lamps[i]=this.game.grenades.attachBlink(pool[i]);
        }
        const age=release ? Math.max(0,time-release.launch) : item.age+Math.max(0,time-a.time);
        const rest=item.flight.sample(pool[i],age,this.collision);
        if(!pool[i].visible) continue;
        if(item.type==='frag') {
          if(item.flight.training) { this.lamps[i].visible=false;continue; }
          const fuse=remaining(item.fuse);
          this.lamps[i].visible=still || grenadeBlink(age,fuse);
          const {x,y,z}=pool[i].position;
          this.frags.push({x,y,z,type:'frag',rest,fuse});
        }
      }
    }
    if(this.frags.length || this.burning.length) {
      this.body.height=a.height;
      const turn=b.yaw-a.yaw;
      this.yaw=a.yaw+t*Math.atan2(Math.sin(turn),Math.cos(turn));
    }
  }

  effects(frame,quality) {
    const still=this.game.reduceMotion.matches,eye=this.view.position;
    const {clouds}=frame.a;
    clearLights(this.lights);
    for(const slot of this.lights) slot.light.visible=quality!=='low';
    for(const kind in this.surfaces)
      this.surfaces[kind].seek(this.tape.surfaces[kind],frame.time,this.collision,eye,clouds,quality,this.lights);
    this.showHazards(frame);
    let n=0,b=0;
    if(this.muzzle) this.muzzle.intensity=0;
    for(let i=this.tape.events.length-1;i>=0;i--) {
      const e=this.tape.events[i];
      // Use the same frame boundary as the recorded poses and sound cues.
      if(e.time>frame.time+1e-7) continue;
      const age=Math.max(0,frame.time-e.time);
      if(age>TRACER_WINDOW) break;
      if(e.kind!=='line') continue;
      if(this.shot && (e.barrel || e.travel)) continue;
      const barrel=this.following && e.barrel;
      const x=barrel ? barrel.x : e.ax, y=barrel ? barrel.y : e.ay, z=barrel ? barrel.z : e.az;
      delta.set(e.bx-x,e.by-y,e.bz-z);
      const len=delta.length();
      if(!e.travel && age<MUZZLE_TIME) {
        origin.set(x,y,z);
        let opacity=0;
        if(!e.barrel) {
          opacity=lightMuzzle(this.lights,this.collision,eye,clouds,still,origin,e.color,len,age);
        } else if(age<PLAYER_FLASH_TIME && this.flash.intensity>0) {
          const gain=transmission(this.collision,eye,origin,clouds)*this.flash.intensity/3.2;
          if(this.muzzle) {
            const {flashPower,flashPeak}=frame.a;
            this.muzzle.position.copy(origin);
            // The third-person barrel can be closer to the impact point.
            const peak=barrel ? Math.min(flashPeak,flashPower*flashGain(len)) : flashPeak;
            this.muzzle.intensity=peak*gain**2;
          }
          if(barrel) opacity=gain;
        }
        if(opacity>0) {
          const glow=this.blast(b++);
          glow.visible=true;
          glow.position.copy(origin);
          glow.material.color.setHex(barrel?0xffc27a:e.color);
          glow.scale.setScalar(barrel ? .52+age*3 : .45+.45*(1-(1-age/MUZZLE_TIME)**2));
          glow.material.opacity=opacity;
        }
      }
      const recorded=barrel ? Math.hypot(e.bx-e.ax,e.by-e.ay,e.bz-e.az) : len;
      if(len<.01 || recorded<.01 || !tracerSpan(segment,recorded,e.travel||0,age,e.pathLength,len) || segment.span<=1e-7) continue;
      const mesh=this.line(n++);
      mesh.visible=true;
      delta.normalize();
      mesh.position.set(x,y,z).addScaledVector(delta,segment.mid);
      mesh.quaternion.setFromUnitVectors(axis,delta);
      sizeTracer(mesh,segment,e.width,still);
      mesh.material.color.setHex(e.color);
    }
    for(;n<this.lines.length;n++) this.lines[n].visible=false;
    for(;b<this.blasts.length;b++) this.blasts[b].visible=false;
  }

  showSupplies({a,time},quality) {
    if(!this.supplies) return;
    // Both clips use absolute match time. Rebuild the static instance
    // buffers only when a seek or playback crosses a drop or pickup.
    let mask=0;
    for(let i=0;i<this.drops.length;i++) {
      const drop=this.drops[i];
      if(time+1e-7>=drop.start && time+1e-7<drop.end) mask|=1<<i;
    }
    if(mask!==this.dropMask) {
      this.dropMask=mask;
      this.onField.length=0;
      for(let i=0;i<this.drops.length;i++) if(mask & (1<<i)) this.onField.push(this.drops[i].item);
      this.supplies.sync(this.onField);
    }
    if(quality!==this.supplyQuality) {
      this.supplyQuality=quality;
      this.supplies.setLowDetail(quality==='low');
    }
    this.supplies.faceCamera(this.game,this.onField,this.view,a.clouds,!this.following && a.zooming,this.collision);
  }

  adjustOptics(clouds) {
    // The recorded flare faces the player. A shoulder camera can be
    // metres behind the same lens, or just to one side of its reflection.
    const eye=this.view.position;
    for(const {node,scope} of this.optics) {
      if(!node.visible) continue;
      node.getWorldPosition(lens);
      observer.subVectors(eye,lens);
      forward.setFromMatrixColumn(node.parent.matrixWorld,2).negate();
      if(observer.dot(forward)<=0) { node.visible=false;continue; }
      if(!scope) continue;
      delta.subVectors(this.camera.position,lens);
      const range=observer.length(),original=delta.length();
      node.visible=original>.01 && observer.dot(delta)>reflectionLimit*range*original &&
        this.collision.lineClear(lens.x,lens.y,lens.z,eye.x,eye.y,eye.z) &&
        !(clouds && smokeBlocks(clouds,lens.x,lens.y,lens.z,eye.x,eye.y,eye.z));
      if(node.visible) {
        const scale=range/original*this.camera.projectionMatrix.elements[5]/this.view.projectionMatrix.elements[5];
        node.scale.x*=scale;node.scale.y*=scale;
      }
    }
  }

  // Size markers for the current lens. A teammate far from the original
  // player can be directly under a shoulder or flight camera.
  squadMarkers(subject) {
    const eye=this.view.position;
    for(const tag of this.letters) if(tag.visible) sizeBeacon(tag,eye.distanceTo(tag.parent.position));
    for(const {body,badge,shield} of this.squad) {
      if(badge?.visible) {
        const distance=eye.distanceTo(body.position);
        badge.visible=body.visible && body!==subject && distance>1;
        badge.scale.setScalar(allyScale(distance));
      }
      if(shield.visible) {
        const p=shield.position;
        shield.visible=body.visible && (Math.abs(p.y-eye.y)>1.05 || Math.hypot(p.x-eye.x,p.z-eye.z)>.65);
      }
    }
  }

  // Hide bodies between the camera and its subject.
  hideObstructions(subject=null) {
    const eye=this.view.position,p=this.chase.anchor;
    const x=p.x-eye.x,z=p.z-eye.z,span=Math.max(1e-8,x*x+z*z);
    for(const actor of this.actors) {
      if(actor===subject || !actor.visible) continue;
      const at=actor.getWorldPosition(origin);
      const dx=at.x-eye.x,dz=at.z-eye.z;
      const t=T.MathUtils.clamp((dx*x+dz*z)/span,0,1);
      const height=eye.y+t*(p.y-eye.y)-at.y;
      if(height>-.1 && height<2 && Math.hypot(dx-t*x,dz-t*z)<.43) actor.visible=false;
    }
  }

  render(offset,quality,orbit) {
    const g=this.game, r=g.renderer, camera=this.camera;
    const frame=this.tape.sample(offset,this.targets,this.chase), {a,b,t,time}=frame;
    for(const bolt of this.bolts) syncAction(bolt);
    this.collision=this.chase.coverAt(a.drums);
    if(this.plates) this.plates.seek(a.plateMarks,T.MathUtils.lerp(a.plateTime,b.plateTime,t));
    camera.aspect=g.camera.aspect;
    camera.fov=T.MathUtils.lerp(a.fov,b.fov,t);
    // Two clear poses can interpolate through a thin canopy as the
    // player ducks. Keep the recorded sight line at the exact shot frame.
    const height=Math.min(a.height,b.height),room=this.headroom;
    if(a.lowRoof || b.lowRoof) {
      origin.copy(camera.position).y=this.hero.position.y;
      room.measure(this.collision,origin,this.body.radius,height);
      if(t>0 && t<1 && a.alive && room.tight)
        camera.position.y=Math.min(camera.position.y,origin.y+room.limit+.008);
    } else room.reset();
    projectView(camera,room.tight);
    const foe=orbit?.enabled && orbit.shooter>=0 ? this.actors[orbit.shooter] : null;
    const nearHero=foe?.userData.replayAlly && !foe.visible;
    if(nearHero) foe.visible=true;
    this.projectile=orbit?.throws?.at(time);
    if(this.projectile) this.view=this.chase.projectile(camera,frame,{...orbit,projectile:this.projectile});
    else if(orbit?.throws) this.view=camera;
    else if(foe) this.view=this.chase.shoulder(camera,foe,frame,orbit);
    else this.view=orbit?.enabled ? this.chase.follow(camera,this.hero,frame,orbit) : camera;
    this.following=this.view!==camera;
    this.shot=orbit?.inspect && a.trigger && Math.abs(time-a.trigger.time)<1e-6 ? a.trigger : null;
    if(this.shot && this.following && !this.shotPath) {
      this.shotPath=new ShotPath(this.scene);
      this.disposables.push(this.shotPath);
    }
    this.shotPath?.show(this.following && this.shot,this.view,r.domElement.clientHeight);
    if(nearHero && !this.following) foe.visible=false;
    this.hero.visible=this.following;
    // All actor transforms (including visibility) are restored on each sample.
    if(foe && this.following && this.chase.atEye) foe.visible=false;
    if(foe && this.following) this.hideObstructions(foe);
    if(this.rings) sizeLanding(this.rings,this.view,r.domElement.height);
    const tracking=this.projectile && this.following;
    if(tracking || this.rings) {
      if(tracking) this.hideObstructions();
      if(!this.trace) {
        this.trace=new FlightTrace(this.scene);
        this.disposables.push(this.trace);
      }
      if(tracking) this.trace.show(this.projectile,time,this.view.position);
      else this.trace.practice(a.items?.[0],Math.max(0,time-a.time),this.view.position);
    } else if(this.trace) this.trace.mesh.visible=false;
    const fire=this.shot ? 0 : playerFlash(a.flashT-Math.max(0,time-a.time),g.reduceMotion.matches);
    this.flash.intensity=3.2*fire;
    if(fire>0) this.flash.position.fromArray(a.flashPos);
    for(const node of this.flashes) {
      node.material.opacity=fire;
      if(node.visible && fire>0) node.material.rotation=a.flashAngle;
    }
    for(const trail of this.trails) trail.visible=false;
    for(const color of this.colors) color.setHex(a.color);
    for(let i=0;i<this.fades.length;i++) this.fades[i].opacity=a.fades[i];
    if(this.squad) {
      for(let i=0;i<this.squad.length;i++) {
        if(a.shields[i]?.end<=time+1e-7) this.squad[i].shield.visible=false;
      }
      if(this.following) this.squadMarkers(foe);
    }
    if(this.beaconTicks) beaconTicks(this.beaconTicks,a.score,g.reduceMotion.matches);
    if(this.glow && g.reduceMotion.matches && a.score.owner==='contested') this.glow.opacity=.7;
    if(a.drums!==this.drums) {
      g.map.paintDrums(this.drums=a.drums);
      this.surfaces.decals?.setDrums(a.drums);
      this.surfaces.scratches?.setDrums(a.drums);
    }
    g.map.animateAt(frame.clock,this.view,this.collision,quality);
    this.showSupplies(frame,quality);
    this.brass.seek(frame,g.reduceMotion.matches,this.following ? this.collision : null);
    this.fieldCases.seekField(frame,g.reduceMotion.matches);
    const lamps=this.patrols.length ? lampView(this.view) : null;
    for(const {beam,glare,root,i} of this.patrols) {
      if(!root.visible) continue;
      const h=a.sights[i*2],next=b.sights[i*2];
      const height=h>0 ? T.MathUtils.lerp(h,next||h,frame.fraction)-.05 : 0;
      patrolLamp(this.collision,a.clouds,this.view.position,root.position,height,glare,beam,lamps);
    }
    if(this.following) this.adjustOptics(a.clouds);
    this.effects(frame,quality);
    this.smoke.update(a.clouds||[],quality,g.reduceMotion.matches);
    g.flashShadows.update(r,this.collision,g.map.drumArt?.cover,this.combatLights);
    r.clear();
    try {
      const zoomed=!this.following && (a.zooming || b.zooming);
      g.actorDetail.begin(g,quality,this.view,this.actors,zoomed);
      g.actorShadows.begin(g,quality,this.view,time,this.actors,this.following ? null : this.hero);
      g.map.actorOcclusion.begin(g,this.view,this.actors);
      r.render(this.scene,this.view);
    } finally {
      g.map.actorOcclusion.end();
      g.actorShadows.end();
      g.actorDetail.end();
    }
    if(!this.following && a.alive) { r.clearDepth(); r.render(this.gear,g.vmCamera); }
    return frame;
  }
}
