import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { decodeStudio, studioFile, studioSize } from '../games/assets/cs/studio-light.js';
import { prepareOpening } from '../games/assets/cs/map-preview.js';
import { advanceLife, advanceTimer, atBeacon, BeaconControl, occupiesBeacon, reinforcementLeg, signalSeconds, SIGNAL, SignalRound } from '../games/assets/cs/signal-rules.js';
import { RANGE, rangeSpawn, spreadFootprint, RangeRound, ThrowRound } from '../games/assets/cs/range-rules.js';
import { RangeRecords, scoreAt, rangeSplits } from '../games/assets/cs/range-pace.js';
import { ClassicRecords, clearClock } from '../games/assets/cs/classic-records.js';
import { SignalRecords, CampaignRecords } from '../games/assets/cs/record-store.js';
import { shotGroup, pickShot, shotOffsets, shotDetail, aimTrail, closestAim } from '../games/assets/cs/range-report.js';
import { landingLabel, landingPlot } from '../games/assets/cs/throw-report.js';
import { flightProfile, closestFlightMark } from '../games/assets/cs/flight-profile.js';
import { PlatePaint } from '../games/assets/cs/plate-paint.js';
import { RangeRails } from '../games/assets/cs/range-rails.js';
import { CampaignProgress, validRun, stageFits } from '../games/assets/cs/progress.js';
import { SMOKE, forecastSmoke, SmokeVolumes, smokeDepth, smokeDensity, smokeBlocks } from '../games/assets/cs/smoke.js';
import { ThrowGuide } from '../games/assets/cs/throw-guide.js';
import { ThrowPlan } from '../games/assets/cs/patrol-throw.js';
import { SLASH, poseBladeView } from '../games/assets/cs/knife-pose.js';
import { clearReach, THROW } from '../games/assets/cs/throw-pose.js';
import { SignalBoard } from '../games/assets/cs/signal-board.js';
import { CombatReport, reviewContacts } from '../games/assets/cs/combat-report.js';
import { Reticle, reticleGap, hitLife, showHit } from '../games/assets/cs/reticle.js';
import { Squad } from '../games/assets/cs/squad.js';
import { coveredRoute, crossingCost, playerRoute, routeTurn, runTime, stagingSpot } from '../games/assets/cs/signal-rotation.js';
import { screenPoint, coversRoute, SmokeSupport } from '../games/assets/cs/signal-cover.js';
import { blastRisk, dodgeTraffic, HazardWatch, RETREAT_SPEED } from '../games/assets/cs/blast-escape.js';
import { PATROL_BRAKE, planEscape, escapeStep, reactToBlasts } from '../games/assets/cs/patrol-escape.js';
import { Rescue, missionSeconds, gateDistance, route, Trail } from '../games/assets/cs/rescue.js';
import { CUSTOMS_RAMPS, customsCost, customsLanding, onGallery, pastWestRamp, patrolPosts, usedRamp } from '../games/assets/cs/customs.js';
import { impactPath, patrolPath, patrolStep, patrolSweep, setPatrolPath } from '../games/assets/cs/patrol-route.js';
import { patrolCoverPoints, findPatrolCover } from '../games/assets/cs/patrol-cover.js';
import { leaveRoom, spaceTeam, stepAside } from '../games/assets/cs/spacing.js';
import { exposedTorso, teammateBlocks } from '../games/assets/cs/perception.js';
import { placeBars } from '../games/assets/cs/foe-bars.js';
import { clipMuzzle, flashGain, SupportArm } from '../games/assets/cs/weapon-pose.js';
import { actionRanges, actionTravel, attachAction, cycleSounds, fieldAction, handlePose, handleReach,
  poseAction, reloadClock, slideAt, ActionSamples, replayAction } from '../games/assets/cs/weapon-action.js';
import { solveBoltArm } from '../games/assets/cs/bolt-arm.js';
import { CylinderGeometry, Frustum, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Object3D, PerspectiveCamera, PointLight, Quaternion, Scene, Sprite, Vector3 } from 'three';
import { ActorOcclusion } from '../games/assets/cs/actor-occlusion.js';
import { Gait, FootContact, landingCompression, stepLength } from '../games/assets/cs/gait.js';
import { CoverPose } from '../games/assets/cs/cover-pose.js';
import { Headroom, projectView } from '../games/assets/cs/camera-settings.js';
import { watchFeet, recordFeet, replayFeet } from '../games/assets/cs/replay-feet.js';
import { HitPose, hitTwist, reactToPass } from '../games/assets/cs/hit-pose.js';
import { SurfaceMarks } from '../games/assets/cs/surface-marks.js';
import { Footprints } from '../games/assets/cs/footprints.js';
import { sprayAt, sampleGrain } from '../games/assets/cs/foot-spray.js';
import { CaseReplay, Cases, FieldCases } from '../games/assets/cs/cases.js';
import { movePuff, moveSpark, placePuff, riseFrom } from '../games/assets/cs/particles.js';
import { PierRain, rainStop } from '../games/assets/cs/weather.js';
import { HarbourLaunch, launchPeriod } from '../games/assets/cs/harbour-launch.js';
import { Ropeway, cableHeight } from '../games/assets/cs/ropeway.js';
import { WaterImpacts, waterHit } from '../games/assets/cs/water-impacts.js';
import { ImpactFragments, prepareFragments } from '../games/assets/cs/fragments.js';
import { ImpactClock } from '../games/assets/cs/effect-time.js';
import { Detonations } from '../games/assets/cs/detonations.js';
import { PressureFront, pressureFootprint } from '../games/assets/cs/pressure-front.js';
import { FlashShadows } from '../games/assets/cs/flash-shadows.js';
import { PatrolBeam, patrolLamp, lampView } from '../games/assets/cs/patrol-beam.js';
import { GrenadeFlight, grenadeBlink, THROW_STEP } from '../games/assets/cs/grenade-flight.js';
import { Acoustics, impactRadius, NoiseMeter, SpatialLimiter, canPlayEffects, peakCurve } from '../games/assets/cs/acoustics.js';
import { shotReflections } from '../games/assets/cs/shot-reflections.js';
import { HarbourDrums } from '../games/assets/cs/harbour-drums.js';
import { overlapsDrum, drumSpan, drumContact, clearDrumGap, crossedDrumGap, slideDrums } from '../games/assets/cs/drum-collision.js';
import { FootstepCues } from '../games/assets/cs/footstep-cues.js';
import { BLAST, fragInRange, actorBlast, blastWarnings, blastExposure, blastFlash, blastGlow } from '../games/assets/cs/blast-warnings.js';
import { clearLights, lightBlast, lightMuzzle } from '../games/assets/cs/combat-lights.js';
import { recentDamage } from '../games/assets/cs/damage-cues.js';
import { displayedHealth, displayedArmor, recover, recoverActor } from '../games/assets/cs/vitals.js';
import { ReplayTape, reviewTargets, nearestShooter } from '../games/assets/cs/replay-tape.js';
import { PatrolNotes, nearestObserver, observerSlot } from '../games/assets/cs/replay-patrol.js';
import { recordShot, recordedShots, nearestShot, shotLabel, shotDetails, markShot } from '../games/assets/cs/replay-shots.js';
import { ShotPath } from '../games/assets/cs/shot-path.js';
import { allyTarget, bookmark, recordAllies, recordLife, signalVitals } from '../games/assets/cs/replay-team.js';
import { groupEvents, nextEvent, hitDetails, bindMarkerTaps, closestMarker } from '../games/assets/cs/replay-moments.js';
import { replayGrips } from '../games/assets/cs/replay-grip.js';
import { ReplayAudio } from '../games/assets/cs/replay-audio.js';
import { passingPoint, tracerArrival, tracerContact, tracerHead, tracerSpan, sizeTracer, tracerGeometry, trackPass } from '../games/assets/cs/replay-tracer.js';
import { ReplayCamera } from '../games/assets/cs/replay-camera.js';
import { ThrowTrack, FlightTrace, flightSeconds } from '../games/assets/cs/replay-flight.js';
import { movePlayer, Recoil, recoverSpread } from '../games/assets/cs/handling.js';
import { MatchRandom } from '../games/assets/cs/match-random.js';
import { slideBody } from '../games/assets/cs/fall.js';
import { KeyBindings } from '../games/assets/cs/keys.js';
import { touchTurn } from '../games/assets/cs/touch.js';
import { PAD, PadState, standardDevice, DEFAULT_ZONES, RestSample, stickZones } from '../games/assets/cs/pad-state.js';
import { PadRumble } from '../games/assets/cs/pad-rumble.js';
import { drawHeight, placeLabel, TacticalPlot } from '../games/assets/cs/tactical-map.js';
import { layoutRadar } from '../games/assets/cs/radar-layout.js';
import { canCollect, nearestSupply, supplyRoute, caseContents } from '../games/assets/cs/supplies.js';
import { supportPose, checkpointSupplies } from '../games/assets/cs/supply-cases.js';
import { playerShot } from '../games/assets/cs/cover-shot.js';
import { poseReload, resetReload } from '../games/assets/cs/reload-pose.js';

const html = await readFile(new URL('../games/cs.html', import.meta.url), 'utf8');
const physics = html.slice(html.indexOf('class PhysicsWorld {'), html.indexOf('const CONT_DEFS ='));
const { PhysicsWorld, NavGraph } = vm.runInNewContext(`
  const CFG = { gravity: 23 };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  ${physics}
  ({ PhysicsWorld, NavGraph });
`,{overlapsDrum,drumSpan,drumContact,clearDrumGap,crossedDrumGap,slideDrums});

test('the compact reflection map unpacks to a finite HDR CubeUV atlas',async()=>{
  const pack=await readFile(new URL('../games/assets/cs/'+studioFile,import.meta.url));
  const raw=gunzipSync(pack);
  const buffer=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength);
  const data=decodeStudio(buffer);
  assert.equal(data.length,12*studioSize*studioSize);
  let bright=0;
  for(const rgb of data) {
    if(((rgb>>>6)&31)===31 || ((rgb>>>17)&31)===31 || (rgb>>>27)===31) assert.fail('Non-finite reflection');
    if(((rgb>>>6)&31)>15) bright++;
  }
  assert.ok(bright>0);
  assert.equal(decodeStudio(buffer.slice(0,-4)),null);
  new DataView(buffer).setUint32(0,0,true);
  assert.equal(decodeStudio(buffer),null);
});

test('opening submits all views together and can be abandoned before the driver replies',async()=>{
  const views=[],uploads=[],asset={isTexture:true};
  const mesh=new Mesh();
  mesh.material.map=mesh.material.normalMap=asset;
  const game={
    scene:'world',camera:'eye',vmScene:'hands',vmCamera:'weapon',
    fitting:{scene:'suit',camera:'portrait'},map:{key:'souk',scene:mesh},
    renderer:{
      shadowMap:{enabled:true},extensions:{has:()=>false},
      initTexture:t=>uploads.push(t),
      compileAsync:(scene,eye)=>new Promise(done=>views.push({scene,eye,done})),
    },
  };
  assert.equal(prepareOpening(game),null);
  assert.equal(views.length,0);
  game.renderer.extensions.has=name=>name==='KHR_parallel_shader_compile';
  const first=prepareOpening(game);
  assert.deepEqual(views.map(v=>[v.scene,v.eye]),[['world','eye'],['hands','weapon'],['suit','portrait']]);
  assert.deepEqual(uploads,[asset]);
  assert.equal(first.pending,true);
  first.release();
  await first.ready;
  assert.equal(first.pending,false);
  const next=prepareOpening(game);
  for(const view of views.slice(0,3)) view.done();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(next.pending,true);
  for(const view of views.slice(3)) view.done();
  await next.ready;
  assert.equal(next.pending,false);
  next.release();
  game.renderer.compileAsync=()=>{throw Error('driver unavailable');};
  const unavailable=prepareOpening(game);
  await unavailable.ready;
  assert.equal(unavailable.pending,false);
  unavailable.release();
});


test('retired pier shadow samples live through linking independently of the other views',async()=>{
  for(const phase of ['cancel','linked','failed']) {
    const scene=new Scene(),caster=new Mesh(),screen={};
    caster.castShadow=true;
    caster.material.map={isTexture:true};
    scene.add(caster);
    let target=screen,resolve,reject,disposals=0;
    const renderer={
      extensions:{has:()=>true},shadowMap:{enabled:true},initTexture(){},
      getRenderTarget:()=>target,setRenderTarget:t=>{target=t;},
      compileAsync(view) {
        if(target===screen) return new Promise(()=>{});
        const depth=view.children.find(node=>node.isMesh);
        depth.material.addEventListener('dispose',()=>disposals++);
        return new Promise((yes,no)=>{resolve=yes;reject=no;});
      },
    };
    const task=prepareOpening({renderer,scene,map:{key:'pier',scene},fitting:{}},true);
    assert.equal(target,screen);
    if(phase==='linked') resolve();
    else task.release();
    await new Promise(done=>setImmediate(done));
    assert.equal(disposals,0);
    if(phase==='failed') reject(new Error('optional depth shader failed'));
    else resolve();
    task.release();
    await task.ready;
    await new Promise(done=>setImmediate(done));
    assert.equal(disposals,1);
    assert.equal(task.pending,false);
  }
});

test('range waits for a shot, counts only the lit plate and closes before a late shot',()=>{
  const r=new RangeRound('pier','normal');
  r.advance(120);
  assert.equal(r.remaining,RANGE.seconds);
  assert.equal(r.active,2);
  assert.equal(r.shoot(null),0);
  r.advance(.3);
  assert.equal(r.remaining,29.7);
  assert.equal(r.shoot({lane:2,bull:true}),3);
  assert.equal(r.shoot({lane:1,bull:false}),1);
  assert.equal(r.shoot({lane:1,bull:true}),0);
  assert.deepEqual([r.streak,r.longest,r.bulls,r.hits,r.points],[0,2,1,2,4]);
  r.advance(28.7);
  assert.equal(r.shoot({lane:r.active,bull:true}),3);
  r.advance(1.7);
  assert.equal(r.remaining,0);
  assert.equal(r.shoot({lane:r.active,bull:true}),0);
  assert.deepEqual([r.points,r.hits,r.streak],[7,3,1]);
});

test('throwing waits for the first gesture, accepts one throw and settles it after the buzzer',()=>{
  const r=new ThrowRound('pier','normal');
  r.advance(50,.04);
  assert.deepEqual([r.elapsed,r.remaining,r.finished],[0,30,false]);
  assert.ok(r.begin(false));
  assert.ok(!r.begin(true));
  r.advance(.9,.04);
  assert.equal(r.elapsed,.04);
  assert.equal(r.remaining,29.1);
  const p=r.targets[r.active];
  const miss=r.settle({...p,x:p.x+2},3);
  assert.deepEqual([miss.value,miss.soft,miss.bounces,miss.side,r.active],[0,false,3,-2,2]);
  assert.equal(r.settle(p,2),null);
  assert.equal(r.points,0);
  r.advance(29.09,.1);
  assert.ok(r.begin(true));
  r.advance(.04);
  assert.deepEqual([r.remaining,r.finished],[0,false]);
  assert.ok(!r.begin(false));
  const last=r.settle(p,2);
  assert.deepEqual([last.value,r.points,r.hits,r.bulls,r.active],[3,3,1,1,1]);
  assert.ok(!r.begin(false));
  r.advance(.8);
  assert.ok(r.finished);
  assert.equal(r.remaining,0);
});

test('practice splits include the opener, close exactly on each boundary and show local gains',()=>{
  const r=new RangeRound('pier','hard');
  const hit=bull=>r.shoot({lane:r.active,bull});
  r.advance(20);
  hit(true);
  r.advance(5);
  hit(false);
  r.advance(.001);
  hit(true);
  r.advance(10);
  r.shoot(null);
  r.advance(14.99);
  hit(true);
  r.advance(.01);
  assert.deepEqual(r.pace.map(([t,n])=>[Math.round(t*1000),n]),[[0,3],[5000,4],[5001,7],[29991,10]]);
  assert.deepEqual([0,4.999,5,5.0005,10,30].map(t=>scoreAt(r.pace,t)),[3,3,4,4,7,10]);
  const prev=[[.05,1],[5.1,4],[10.5,7],[15,8],[29,9]];
  const splits=rangeSplits(r,prev);
  assert.deepEqual(splits.map(s=>s.points),[4,3,0,0,0,3]);
  assert.deepEqual(splits.map(s=>s.best),[1,3,4,0,0,1]);
  assert.deepEqual(splits.map(s=>s.at),[0,5,10,15,20,25]);
  assert.ok(rangeSplits(r,null).every(s=>s.best===null));
});

test('late throws score at 30s while split links follow the projectile tape',()=>{
  const r=new ThrowRound('souk','hard');
  const land=()=>r.settle(r.targets[r.active],2);
  r.advance(25,.04);
  r.begin(true);r.advance(4,.04);land();
  r.begin(false);r.advance(15,.03);land();
  r.advance(10.9,.109);
  r.begin(true);r.advance(4,2);
  const last=land();
  r.advance(1);
  assert.deepEqual(r.pace,[[4,3],[19,6],[30,9]]);
  assert.ok(Math.abs(last.at-2.179)<1e-7);
  const splits=rangeSplits(r,null);
  assert.deepEqual(splits.map(s=>s.points),[3,0,0,3,0,3]);
  assert.deepEqual(splits.map(s=>Math.round(s.at*1000)),[0,42,52,62,80,130]);
});

test('classic first attempts and later tabs merge kills without lowering the completed level',()=>{
  const values=new Map([['midnight-port.best','{"level":0,"kills":3}']]);
  const store=()=>({getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)});
  const a=new ClassicRecords(store),b=new ClassicRecords(store);
  assert.equal(a.kills,3);
  b.eliminate();b.eliminate();
  a.clear('pier/ct/normal',7,95.9);
  a.eliminate();
  b.eliminate();
  b.clear('souk/t/easy',1,67);
  assert.deepEqual(JSON.parse(values.get('midnight-port.best')),{level:7,kills:7});
  assert.equal(new ClassicRecords(store).kills,7);
  a.refresh();
  assert.equal(a.kills,7);
  assert.equal(b.level,7);
});

test('classic comparisons use the displayed tenth and separate courses, sides, difficulties and rounds',()=>{
  const values=new Map(),store=()=>({getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)});
  const a=new ClassicRecords(store),b=new ClassicRecords(store),key='pier/ct/normal';
  assert.deepEqual(a.clear(key,1,60.04),{time:600,previous:0,best:600});
  assert.deepEqual(a.clear(key,1,59.96),{time:600,previous:600,best:600});
  assert.equal(clearClock(600),'1:00.0');
  assert.equal(clearClock(6109),'10:10.9');
  for(const other of ['souk/ct/normal','pier/t/normal','pier/ct/hard']) assert.equal(a.fastest(other,1),0);
  assert.equal(a.fastest(key,2),0);
  assert.deepEqual(b.clear(key,1,59.9),{time:599,previous:600,best:599});
  assert.deepEqual(a.clear(key,1,61.2),{time:612,previous:599,best:599});
  assert.equal(new ClassicRecords(store).fastest(key,1),599);
  assert.equal(a.clear(key,12,99.46).time,995);
  assert.equal(a.fastest(key,11),0);
});

test('classic records tolerate blocked storage, malformed totals and unsaved eliminations',()=>{
  const group='summit/t/hard',blocked=new ClassicRecords(()=>{throw Error('denied');});
  blocked.eliminate();
  blocked.clear(group,3,70.2);
  assert.equal(blocked.fastest(group,3),702);
  assert.equal(blocked.kills,1);
  assert.equal(blocked.level,3);
  const values=new Map([['midnight-port.best','{"level":2,"kills":"4"}']]);
  let full=true;
  const store=()=>({getItem:k=>values.get(k)??'{',setItem:(k,v)=>{
    if(full) throw Error('full');
    values.set(k,v);
  }});
  const a=new ClassicRecords(store);
  assert.equal(a.level,2);assert.equal(a.kills,0);
  a.eliminate();a.eliminate();
  values.set('midnight-port.best','{"level":3,"kills":6}');
  full=false;
  a.eliminate();
  assert.deepEqual(JSON.parse(values.get('midnight-port.best')),{level:3,kills:9});
  for(const seconds of [0,-1,Infinity,NaN]) assert.equal(a.clear(group,2,seconds),null);
  assert.equal(a.fastest(group,2),0);
  assert.equal(a.clear(group,2,61.7).best,617);
});

test('classic scores serialize simultaneous tabs and reconcile the later comparison',()=>{
  const queue=[],group='souk/ct/easy',book={level:0,kills:0,times:{}};
  // Two renderers can see different Web Storage snapshots even after
  // a lock changes hands. The read-write transaction is the shared state.
  const makeStorage=()=>{
    const values=new Map();
    return ()=>({getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)});
  };
  const update=fn=>{queue.push(fn);return Promise.resolve();};
  const firstTab=makeStorage(),secondTab=makeStorage();
  const a=new ClassicRecords(firstTab,update),b=new ClassicRecords(secondTab,update);
  const notifications=[];a.onCompare=result=>notifications.push(result);
  a.eliminate();a.eliminate();b.eliminate();
  const first=a.clear(group,6,79.1),second=b.clear(group,6,77.4);
  assert.deepEqual([a.kills,b.kills,queue.length],[2,1,2]);
  // The faster run commits while the first page is still waiting.
  queue.pop()(book);queue.pop()(book);
  assert.deepEqual(notifications,[first]);
  assert.deepEqual(first,{time:791,previous:774,best:774});
  assert.deepEqual(second,{time:774,previous:0,best:774});
  assert.deepEqual(JSON.parse(firstTab().getItem('midnight-port.best')),{level:6,kills:3});
  assert.equal(new ClassicRecords(firstTab).fastest(group,6),774);
  b.refresh(book);
  // Hiding a page can flush its pending writes before the transaction.
  b.eliminate();b.flush();queue.pop()(book);
  assert.equal(new ClassicRecords(secondTab).kills,4);
  assert.equal(book.kills,4);
});

test('classic scores fall back to local writes on a rejected or unavailable transaction',async()=>{
  for(const update of [null,()=>{throw Error('disabled');},()=>Promise.reject(Error('blocked'))]) {
    const values=new Map(),storage=()=>({getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)});
    const a=new ClassicRecords(storage,update);
    a.eliminate();a.clear('pier/t/normal',1,78.5);
    await Promise.resolve();
    const b=new ClassicRecords(storage);
    assert.equal(b.kills,1);
    assert.equal(b.fastest('pier/t/normal',1),785);
  }
});

test('classic times and totals survive a full Web Storage mirror',async()=>{
  const key='pier/ct/hard',book={level:0,kills:0,times:{}},access=[];
  const storage=()=>({getItem:()=>null,setItem:()=>{throw Error('quota');}});
  const transaction=async(edit,write=true)=>{access.push(write);edit(book);};
  const a=new ClassicRecords(storage,transaction);
  a.eliminate();a.clear(key,9,66.3);
  const b=new ClassicRecords(storage,transaction);
  let changed=0;b.onRestore=()=>changed++;
  await b.open();await b.open();
  assert.equal(changed,1);
  assert.equal(b.level,9);
  assert.equal(b.kills,1);
  assert.equal(b.fastest(key,9),663);
  assert.deepEqual(access,[true,true,false]);
});

function isolatedScores() {
  const values=new Map();
  return ()=>({getItem:key=>values.get(key)??null,setItem:(key,v)=>values.set(key,v)});
}

test('simultaneous beacon wins and campaign clears merge by course and ranking',()=>{
  const a=isolatedScores(),b=isolatedScores(),key='pier/ct/normal',other='summit/t/hard';
  const queue=[];
  const edit=fn=>{queue.push(fn);return Promise.resolve();};
  const x=new SignalRecords(a,edit),y=new SignalRecords(b,edit);
  x.finish(key,true,21.9);x.finish(key,true,39);x.finish(key,false,40);
  y.finish(key,true,24);y.finish(other,true,52);
  assert.equal(queue.length,2);
  assert.deepEqual(x.values[key],{wins:2,seconds:40});
  let ledger=queue.pop()();
  // Refreshing while a commit waits must not apply a win twice.
  x.refresh(ledger);x.refresh(ledger);
  assert.deepEqual(x.values[key],{wins:3,seconds:40});
  ledger=queue.pop()(ledger);
  assert.deepEqual(ledger[key],{wins:3,seconds:40});
  assert.deepEqual(new SignalRecords(a).values[other],{wins:1,seconds:52});
  y.finish(key,true,2);
  y.flush(ledger);
  assert.equal(queue.pop()(ledger)[key].wins,4);
  const p=new CampaignRecords(a,edit),q=new CampaignRecords(b,edit);
  const first={stars:3,seconds:72},faster={stars:3,seconds:68};
  p.finish(key,first);q.finish(key,faster);q.finish(other,{stars:2,seconds:35});
  assert.ok(first.record && faster.record);
  ledger=queue.pop()();
  ledger=queue.pop()(ledger);
  assert.ok(!first.record && faster.record);
  assert.deepEqual(ledger[key],{stars:3,seconds:68});
  const worse={stars:2,seconds:9};
  p.finish(key,worse);
  assert.equal(worse.record,false);
  assert.deepEqual(new CampaignRecords(a).values[other],{stars:2,seconds:35});
  assert.equal(queue.length,0);
});

test('practice commits points and a matching timeline together, preserving the opening comparison',()=>{
  const a=isolatedScores(),b=isolatedScores(),queue=[],id='souk/t/easy';
  const edit=fn=>{queue.push(fn);return Promise.resolve();};
  const p=new RangeRecords(a,edit),q=new RangeRecords(b,edit);
  const first={points:3,pace:[[1,3]]},second={points:6,pace:[[0,3],[3,6]]};
  assert.equal(p.finish(id,first),true);
  const prior=p.snapshot(id);
  assert.equal(q.finish(id,second),true);
  q.finish('throw/'+id,{points:1,pace:[[.4,1]]});
  let ledger=queue.pop()();
  ledger=queue.pop()(ledger);
  assert.equal(first.record,false);
  assert.deepEqual(prior,[[1,3]]);
  assert.equal(ledger[id].points,6);
  assert.deepEqual(ledger[id].pace,second.pace);
  assert.deepEqual(new RangeRecords(a).snapshot(id),second.pace);
  assert.deepEqual(p.snapshot('throw/'+id),[[.4,1]]);
  assert.equal(p.finish(id,{points:6,pace:[[1,3],[3,6]]}),false);
  assert.deepEqual(p.snapshot(id),second.pace);
  assert.equal(queue.length,0);
});

test('mode records restore without Web Storage and ignore malformed legacy values',async()=>{
  const storage=isolatedScores(),id='pier/ct/easy',blocked=()=>{throw Error('quota');};
  storage().setItem('midnight-port.signal.v1',JSON.stringify({[id]:{wins:'1',seconds:6}}));
  storage().setItem('midnight-port.extractions.v2',JSON.stringify({[id]:{stars:4,seconds:1}}));
  assert.equal(new SignalRecords(storage).values[id],undefined);
  assert.equal(new CampaignRecords(storage).values[id],undefined);
  for(const [Records,finish,expected] of [
    [SignalRecords,b=>b.finish(id,true,29.75),{wins:1,seconds:29}],
    [CampaignRecords,b=>b.finish(id,{stars:3,seconds:91}),{stars:3,seconds:91}],
    [RangeRecords,b=>b.finish(id,{points:3,pace:[[2,3]]}),{points:3,pace:[[2,3]]}]
  ]) {
    let cache;
    const edit=async(fn,write=true)=>{const next=fn(cache);if(write)cache=next;};
    finish(new Records(blocked,edit));
    const book=new Records(blocked,edit);
    await book.open();
    assert.deepEqual(book.values[id],expected);
    const offline=new Records(storage,async()=>{throw Error('denied');});
    finish(offline);
    await Promise.resolve();
    assert.deepEqual(offline.values[id],expected);
    const reloaded=new Records(storage);
    if(Records===RangeRecords) assert.deepEqual(reloaded.snapshot(id),expected.pace);
    else assert.deepEqual(reloaded.values[id],expected);
  }
});

test('practice records preserve legacy bests and compare against a fixed snapshot across tabs',()=>{
  const key='pier/ct/normal',other='throw/'+key,scores='midnight-port.range';
  const values=new Map([[scores,JSON.stringify({[key]:3})]]);
  const storage=()=>({getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)});
  const a=new RangeRecords(storage),b=new RangeRecords(storage);
  const run=(at,count=1)=>{
    const r=new RangeRound('pier','normal');
    if(at) r.shoot(null);
    r.advance(at);
    for(let i=0;i<count;i++) {r.shoot({lane:r.active,bull:true});r.advance(.3);}
    r.advance(30);
    return r;
  };
  assert.equal(a.snapshot(key),null);
  assert.equal(a.finish(key,run(2)),false);
  const prev=a.snapshot(key);
  assert.deepEqual(prev,[[2,3]]);
  assert.equal(b.finish(key,run(0)),false);
  assert.deepEqual(b.snapshot(key),prev);
  assert.equal(b.snapshot(other),null);
  assert.equal(b.finish(other,run(3)),true);
  assert.equal(b.finish(key,run(4,3)),true);
  assert.equal(a.finish(key,run(1,2)),false);
  assert.deepEqual(prev,[[2,3]]);
  assert.deepEqual(JSON.parse(values.get(scores)),{[key]:9,[other]:3});
  assert.deepEqual(a.snapshot(key),run(4,3).pace);
  assert.deepEqual(new RangeRecords(storage).snapshot(other),[[3,3]]);
});

test('practice rejects malformed timelines and unfinished scores, retaining records when storage fails',()=>{
  const key='pier/t/easy';
  for(const bad of ['{','false','null','{}','[]','[[0,3,0]]','[[0,1]]','[[0,2],[5,3]]',
    '[[-1,3]]','[[31,3]]','[[1,1],[0,2],[3,3]]','[[0,1],[0,2],[5,3]]','[["5",3]]','[[0,"3"]]']) {
    const book=new RangeRecords(()=>({getItem:k=>k==='midnight-port.range'?JSON.stringify({[key]:3}):bad}));
    assert.equal(book.snapshot(key),null,bad);
    assert.equal(book.scores[key],3);
  }
  for(const storage of [()=>{throw Error('blocked');},()=>({getItem:()=>'{',setItem:()=>{throw Error('full');}})]) {
    const r=new RangeRound('pier','easy'),book=new RangeRecords(storage);
    r.shoot({lane:r.active,bull:true});
    assert.equal(book.finish(key,r),false);
    assert.equal(book.snapshot(key),null);
    r.advance(30);
    assert.ok(book.finish(key,r));
    assert.deepEqual(book.snapshot(key),[[0,3]]);
    const t=new ThrowRound('pier','easy');
    t.begin(true);t.advance(2);t.settle(t.targets[t.active],1);
    t.begin(true);t.advance(28);
    assert.equal(book.finish('throw/'+key,t),false);
  }
});

test('landing rings use the painted boundary at each difficulty in firing-line coordinates',()=>{
  for(const site of ['pier','souk','summit']) for(const [diff,radius] of [['easy',2],['normal',1.5],['hard',1]]) {
    const r=new ThrowRound(site,diff),{dx,dz}=r.line;
    assert.equal(r.radius,radius);
    const seen=new Set();
    for(let i=0;i<5;i++) {
      const p=r.targets[r.active];
      seen.add(p.lane);
      const point=(s,d)=>({x:p.x-dz*s+dx*d,y:.085,z:p.z+dx*s+dz*d});
      assert.equal(r.measure(point(-radius*.4,0)).value,3);
      assert.equal(r.measure(point(0,radius*.4+.0001)).value,1);
      assert.equal(r.measure(point(radius*.6,-radius*.8)).value,1);
      assert.equal(r.measure(point(radius+.0001,0)).value,0);
      assert.equal(r.measure({...p,y:1.5}).value,0);
      assert.equal(r.measure({...p,dead:true}).value,0);
      assert.equal(landingLabel(r.measure(point(1,-3)),k=>k),'drill.short 3.00 m');
      assert.equal(landingLabel(r.measure(point(-4,1)),k=>k),'drill.left 4.00 m');
      assert.ok(r.begin(p.soft));
      const hit=r.settle(point(radius*.6,0),2);
      assert.deepEqual([hit.value,hit.lane,r.streak],[1,p.lane,i+1]);
    }
    assert.equal(seen.size,5);
    r.begin(false);r.settle({...r.targets[r.active],dead:true},1);
    assert.deepEqual([r.streak,r.longest,r.points],[0,5,5]);
  }
});

test('a throw above the ring reports height instead of a small horizontal miss',()=>{
  const r=new ThrowRound('pier','normal'),p=r.targets[r.active];
  const high={...p,y:1.8,x:p.x+.07};
  assert.equal(landingLabel(r.measure(high),k=>k),'1.80 m');
  assert.equal(r.measure({...high,y:.1999}).value,3);
  assert.equal(r.measure({...high,y:.2}).above,.2);
  assert.equal(r.measure({...high,x:p.x+2}).above,0);
  assert.equal(r.measure({...high,dead:true}).above,0);
  r.begin(false);
  const s=r.settle(high,1);
  assert.deepEqual([s.value,s.above,s.preview,r.hits,r.points],[0,1.8,null,0,0]);
});

test('throw reports keep the visible preview separate from the scored landing',()=>{
  const r=new ThrowRound('summit','hard'),p=r.targets[r.active];
  const preview={x:p.x,z:p.z,value:3};
  assert.ok(r.begin(false,preview));
  assert.ok(!r.begin(true));
  const miss=r.settle({...p,x:p.x+6},2);
  assert.deepEqual([miss.preview,miss.value,r.points],[preview,0,0]);
  assert.ok(r.begin(false));
  const next=r.settle(p,2);
  assert.equal(next.preview,null);
  const {marks,scale}=landingPlot(r,[miss,next],[]);
  assert.equal(marks[0].preview.side,marks[1].side);
  assert.equal(marks[0].preview.height,marks[1].height);
  assert.ok(Math.abs(marks[0].side-marks[0].preview.side-6*scale)<1e-6);
  assert.ok(!marks[1].preview);
  const far=landingPlot(r,[{...miss,preview:{x:p.x-50,z:p.z-62}}],[]).marks[0].preview;
  assert.ok(Math.max(Math.abs(far.side),Math.abs(far.height))<=218);
});

test('overhead landing plot includes the entire route and cycles coincident throws at phone sizes',()=>{
  const r=new ThrowRound('summit','hard');
  const p={x:-2,z:58},bounce={x:44,z:0};
  const {marks,targets,base}=landingPlot(r,[p,p],[{flight:{shot:0,keys:[r.line],bounces:[bounce]}}]);
  assert.ok(marks[0].height<base.height && marks[0].side<0);
  assert.ok(marks[0].path[1].side>0);
  for(const m of [...marks,...targets,...marks[0].path])
    assert.ok(Math.abs(m.side)<240 && Math.abs(m.height)<240);
  for(const width of [92,130,220]) {
    const x=marks[0].side*width/480,y=-marks[0].height*width/480;
    assert.equal(pickShot(marks,x,y,width,0,1),1);
    assert.equal(pickShot(marks,x,y,width,1,1),0);
    assert.equal(pickShot(marks,x+24,y,width,1,1),undefined);
  }
});

test('the practice height chart uses completed flight ticks and a single stop for a corner',()=>{
  const gr={x:0,y:1,z:0,vx:5,vy:8,vz:0,mesh:new Object3D()};
  const flight=new GrenadeFlight(gr);
  gr.x=5;gr.y=.085;gr.vy=3;
  flight.bounce(gr);flight.bounce(gr);flight.contact(gr,1);
  flight.end=1.234;
  const item={flight,launch:2,from:2,until:4};
  const result={at:3.234,y:.125};
  const profile=flightProfile(item,result);
  assert.equal(profile.points.length,150);
  assert.deepEqual(profile.peak,{age:.4,y:2.6});
  assert.deepEqual(profile.marks,[{age:.4,y:2.6,peak:true},{age:1,y:.085,first:1,last:2}]);
  assert.deepEqual(profile.points.at(-1),{age:flight.end,y:result.y});
  assert.equal(flightSeconds(.725),'0.73');
  assert.equal(flightSeconds(26.725-26),'0.73');
  assert.equal(flightSeconds(.72499),'0.72');
  assert.equal(closestFlightMark(profile,0),profile.marks[0]);
  assert.equal(closestFlightMark(profile,.82),profile.marks[1]);
  assert.equal(closestFlightMark(profile,1),profile.marks[1]);
  assert.equal(flightProfile(null,result),null);
  assert.equal(flightProfile({...item,from:2.1},result),null);
  assert.equal(flightProfile({...item,until:3.1},result),null);
  assert.equal(flight.bounces.length,2);
});

test('a downward practice throw can peak at release before its first 20 Hz pose',()=>{
  const flight=new GrenadeFlight({x:0,y:1,z:0,vx:5,vy:-2,vz:0,mesh:new Object3D()});
  flight.training=true;
  flight.end=.3;
  const pose={time:1.02,items:[{flight,type:'frag',age:.02}]};
  const track=new ThrowTrack({startTime:0,end:2,count:1,at:()=>pose});
  const shot=track.at(1);
  assert.equal(shot.from,1);
  assert.equal(track.at(.9999),undefined);
  const profile=flightProfile(shot,{at:1.3,y:-.2});
  assert.deepEqual(profile.peak,{age:0,y:1});
  assert.equal(profile.marks.length,1);
  assert.equal(profile.points.at(-1).y,-.2);
  flight.training=false;
  assert.equal(new ThrowTrack({startTime:0,end:2,count:1,at:()=>pose}).at(1),undefined);
});

test('range sequence covers every direction and never repeats a lane on a hit',()=>{
  const r=new RangeRound('souk','easy'), pairs=new Set();
  for(let lap=0;lap<4;lap++) {
    const lanes=new Set();
    for(let i=0;i<5;i++) {
      const lane=r.active;
      lanes.add(lane);
      assert.equal(r.shoot({lane}),1);
      assert.notEqual(lane,r.active);
      pairs.add(lane+'>'+r.active);
    }
    assert.equal(lanes.size,5);
  }
  assert.equal(pairs.size,20);
  assert.equal(r.active,2);
  assert.equal(r.longest,20);
});

test('range front planes match the visible rings, reject misses and obey nearer surfaces',()=>{
  for(const site of ['pier','souk','summit']) for(const diff of ['easy','normal','hard']) {
    const r=new RangeRound(site,diff), {x,z,yaw}=rangeSpawn(site), {dx,dz}=r.line;
    assert.ok(Math.hypot(-Math.sin(yaw)-dx,-Math.cos(yaw)-dz)<1e-7);
    r.shoot(null);
    r.advance(.45);
    for(const p of r.targets) {
      const shoot=(s,h,max=200)=>{
        const vx=p.x-x-s*dz,vy=p.y-1.64+h,vz=p.z-z+s*dx;
        const n=Math.hypot(vx,vy,vz);
        return r.raycast(x,1.64,z,vx/n,vy/n,vz/n,max);
      };
      assert.equal(p.offset===0,diff==='easy');
      const center=shoot(0,0);
      assert.equal(center.lane,p.lane);
      assert.equal(shoot(0,0,center.t-.001),null);
      assert.equal(shoot(RANGE.bull,0).bull,true);
      assert.equal(shoot(0,RANGE.bull+.001).bull,false);
      assert.equal(shoot(-RANGE.radius,0).bull,false);
      assert.equal(shoot(0,-RANGE.radius-.001),null);
    }
    assert.equal(r.raycast(x,1.64,z,-dx,0,-dz,100),null);
    const body={pos:{x:x+4,y:.8,z:z-4},vel:{x:5,y:2,z:-5}};
    r.constrain(body);
    assert.deepEqual(body.pos,{x:x+(dx?RANGE.depth:RANGE.side),y:.8,z:z-(dz?RANGE.depth:RANGE.side)});
    assert.deepEqual(body.vel,{x:0,y:2,z:0});
  }
});

function geometryKit(THREE) {
  const data=html.slice(html.indexOf('const GK = {'),html.indexOf('function partList()'));
  return vm.runInNewContext(data+'; GK;', {THREE});
}

test('plate wheels follow the rail in either direction without changing live instances on a seek',async()=>{
  const THREE=await import('three');
  const rails=new RangeRails(geometryKit(THREE),5), {frames,wheels}=rails;
  const units=Array.from({length:5},()=>({cart:new Object3D()}));
  const nodes=[new PerspectiveCamera(),frames,wheels,...units.map(u=>u.cart)];
  const matrix=new THREE.Matrix4();
  const close=(a,b)=>assert.ok(Math.abs(a-b)<2e-6,`${a} vs ${b}`);
  for(const difficulty of ['easy','normal','hard']) {
    const round=new RangeRound('pier',difficulty);
    rails.update(units,round.targets);
    rails.bound(round.motion[0]);
    const track=rails.track(nodes,units,round);
    const copy=nodes.map(node=>node.clone());
    const read=mesh=>mesh.instanceMatrix.array.slice();
    const initial=[read(frames),read(wheels)];
    track(copy.slice(0,1),10); // Camera-only review.
    for(const t of [30,.17,24.06,1.23,.41,0]) {
      track(copy,t);
      for(const {lane,base,depth} of round.targets) {
        const [distance,rate]=round.motion;
        const offset=distance*Math.sin(t*rate*(1+.05*lane))*(lane%2?-1:1);
        assert.equal(copy[3+lane].position.x,base+offset);
        copy[1].getMatrixAt(lane,matrix);
        close(matrix.elements[12],base+offset);
        for(const j of [0,1]) {
          copy[2].getMatrixAt(lane*2+j,matrix);
          const e=matrix.elements;
          close(e[0],Math.cos(-offset/.0875));
          close(e[1],Math.sin(-offset/.0875));
          close(e[12],base+offset+(j?.143:-.143));
          close(e[13]-.0875,.285);
          close(e[14],-depth-.13);
          assert.ok(Math.abs(e[12]-base)+.0875<.825,'wheel struck the end stop');
          assert.ok(copy[2].boundingSphere.containsPoint(new Vector3().setFromMatrixPosition(matrix)));
        }
      }
    }
    assert.deepEqual([read(frames),read(wheels)],initial);
  }
});

test('plate wear retains the last four strikes on each carriage without editing earlier frames',()=>{
  const paint=new PlatePaint({matches:false});
  const nodes=[{},{},{}], targets=[{},{},{}];
  paint.bind(nodes[0],0,null,true);
  paint.bind(nodes[1],0,null,false);
  paint.bind(nodes[2],1,null,false);
  paint.reset();
  const start=paint.marks;
  paint.strike({lane:0,side:-.5,height:.12},0);
  const opening=paint.marks;
  paint.strike({lane:1,side:0,height:.4},.08);
  assert.equal(opening[0],paint.marks[0]);
  for(let i=1;i<6;i++) paint.strike({lane:0,side:i*.08,height:.1},i);
  paint.seek(paint.marks,6);
  const replay=paint.copyTo(nodes,targets);
  replay.seek(opening,0);
  const hits=mesh=>mesh.material.uniforms.hits.value;
  assert.equal(hits(nodes[0]),hits(nodes[1]));
  assert.deepEqual([2,6,10,14].map(i=>hits(nodes[0])[i]),[2,3,4,5]);
  assert.equal(hits(targets[1])[12],-.5);
  assert.equal(hits(targets[0])[14],0);
  assert.ok(hits(targets[0])[15]>0);
  assert.ok(hits(targets[2]).every(v=>!v));
  assert.ok(hits(nodes[2])[15]>0);
  assert.equal(paint.now.value,6);
  assert.ok(start.every(row=>row.every(v=>!v)));
  paint.reset();
  assert.ok(paint.lanes.every(row=>row.value.every(v=>!v)));
  assert.equal(hits(targets[1])[12],-.5);
  replay.dispose();
  paint.dispose();
});

test('range plates remain separated at both movement limits from the corners of the firing line',()=>{
  for(const site of ['pier','souk','summit']) {
    const r=new RangeRound(site,'hard');
    const extent=RANGE.radius+r.motion[0];
    for(const x of [-RANGE.side,RANGE.side]) for(const d of [-RANGE.depth,RANGE.depth]) {
      let right=-Infinity;
      for(const p of r.targets) {
        const angle=s=>Math.atan((p.base-x+s)/(p.depth-d));
        assert.ok(angle(-extent)-right>Math.PI/180);
        right=angle(extent);
      }
    }
  }
});

test('shot group filters guns and excludes unrelated targets from the plot and mean',()=>{
  const samples=[
    {slot:'ar',point:{side:.03,height:.04},value:3},
    {slot:'ar',point:{side:-.15,height:.2},value:1},
    {slot:'ar',point:null,dark:true,value:0},
    {slot:'pistol',point:{side:.82,height:.09},value:0},
    {slot:'pistol',point:{side:-1,height:0},value:0},
    {slot:'sniper',point:null,value:0},
  ];
  const {info,marks}=shotGroup(samples);
  assert.deepEqual(info,{hits:2,shots:6,outer:1,bulls:1,mean:'15 cm',miss:4,dark:1,hidden:3});
  assert.equal(marks.length,3);
  assert.deepEqual(shotGroup(samples,'ar').marks.map(m=>m.kind),['bulls','outer']);
  assert.equal(shotGroup(samples,'pistol').info.mean,'—');
  assert.equal(shotGroup(samples,'sniper').marks.length,0);
});

test('practice separates the crosshair offset from shot drift on the same target plane',()=>{
  const aim={side:-.03,height:.04};
  const point={side:.03,height:-.04};
  assert.deepEqual(shotOffsets({aim,point}),{aim:.05,shift:.1});
  assert.deepEqual(shotOffsets({aim,point:aim}),{aim:.05,shift:0});
  assert.deepEqual(shotOffsets({aim,point:null}),{aim:.05,shift:null});
  assert.deepEqual(shotOffsets({aim:null,point}),{aim:null,shift:null});
  assert.deepEqual(shotOffsets({}),{aim:null,shift:null});
});

test('practice spread follows the oblique plate and bounds every edge ray',()=>{
  for(const site of ['pier','souk','summit']) {
    const r=new RangeRound(site,'hard'),{dx,dz,x,z}=r.line;
    r.shoot(null);
    r.advance(.31);
    const origin=new Vector3(x-1.3*dz,2.32,z+1.3*dx);
    for(const p of r.targets) {
      const dir=new Vector3(p.x+.33*dz,p.y+.2,p.z-.33*dx).sub(origin).normalize();
      const right=dir.clone().cross(new Vector3(0,1,0)).normalize();
      const up=right.clone().cross(dir);
      const project=v=>r.project(p,origin.x,origin.y,origin.z,v.x,v.y,v.z,420);
      const aim=project(dir);
      for(const slope of [.0002,.015,.16]) {
        const area=spreadFootprint(aim,r.line,dir,slope);
        assert.ok(area.major>area.minor && area.minor>0);
        const c=Math.cos(area.angle),s=Math.sin(area.angle);
        let farthest=0;
        for(let i=0;i<120;i++) {
          const a=Math.PI*i/60;
          const ray=dir.clone().addScaledVector(right,slope*Math.cos(a)).addScaledVector(up,slope*Math.sin(a));
          const hit=project(ray.normalize());
          const u=hit.side-area.side,v=hit.height-area.height;
          const radius=((u*c+v*s)/area.major)**2+((v*c-u*s)/area.minor)**2;
          assert.ok(Math.abs(radius-1)<1e-8);
          farthest=Math.max(farthest,Math.hypot(hit.side-aim.side,hit.height-aim.height));
        }
        assert.ok(farthest<=area.max+1e-9 && farthest>area.max*.9998);
      }
    }
  }
});

test('front-on spread stays circular and a missing or grazing sight has no ellipse',()=>{
  const r=new RangeRound('summit','easy'),aim={t:20,side:.12,height:-.23};
  const f=new Vector3(0,0,-1);
  const area=spreadFootprint(aim,r.line,f,.02);
  assert.equal(area.side,aim.side);
  assert.equal(area.height,aim.height);
  assert.equal(area.major,.4);
  assert.equal(area.minor,area.max);
  assert.equal(area.max,.4);
  assert.equal(spreadFootprint(null,r.line,f,.02),null);
  assert.equal(spreadFootprint(aim,r.line,f,0),null);
  assert.equal(spreadFootprint(aim,r.line,new Vector3(1,0,-.01).normalize(),.02),null);
});

test('single-shot plots center the sight and fit hits outside the group chart',()=>{
  const aim={side:1.34,height:-.72},point={side:1.342,height:-.719};
  const view=shotDetail({aim,point,spread:{max:.003}});
  assert.equal(view.span,.005);
  assert.deepEqual(view.project(aim),{side:0,height:0});
  const impact=view.project(point);
  assert.ok(Math.abs(impact.side-.36)<1e-10);
  assert.ok(Math.abs(impact.height-.18)<1e-10);
  for (const max of [.003,.014,.02,.039,.08,.168,.439,.8,1.7,3.5,18]) {
    const v=shotDetail({aim,point,spread:{max}});
    assert.ok(v.span>=max*1.14 && v.span<max*3);
    assert.ok(Math.abs(v.scale*v.span-.9)<1e-12);
  }
  assert.equal(shotDetail({aim,point:null,spread:{max:.4}}),null);
  assert.equal(shotDetail({aim,point}),null);
});

test('aim trails use the moving plane at each pose and end at the exact trigger',()=>{
  for(const site of ['pier','souk','summit']) for(const difficulty of ['easy','normal','hard']) {
    const r=new RangeRound(site,difficulty),{dx,dz}=r.line,spawn=rangeSpawn(site);
    r.shoot(null);
    const lane=3, selected={aim:{side:.024,height:-.015},lane,at:.5};
    const frames=Array.from({length:11},(_,i)=>{
      r.elapsed=i/20;r.place();
      const {x,y,z}=r.targets[lane],side=.48-i*.042,height=.11-.01*i;
      return {time:r.elapsed,side,height,point:new Vector3(x-dz*side,y+height,z+dx*side)};
    });
    r.advance(23);
    const tape={practice:r,count:frames.length,at:i=>frames[i],sightAt(i,eye,dir) {
      eye.set(spawn.x-.35*dz,1.26,spawn.z+.35*dx);
      dir.subVectors(frames[i].point,eye).normalize();
    }};
    const samples=[{at:.2,value:1},{at:.3,value:0},selected];
    const trail=aimTrail(samples,2,tape);
    assert.deepEqual(trail.map(p=>p.time),[.25,.3,.35,.4,.45,.5]);
    assert.deepEqual(trail.at(-1),{time:.5,...selected.aim});
    for(const p of trail.slice(0,-1)) {
      const f=frames[Math.round(p.time*20)];
      assert.ok(Math.hypot(p.side-f.side,p.height-f.height)<1e-8);
    }
    assert.equal(aimTrail([selected],0,tape)[0].time,.1);
    tape.startTime=.278;
    assert.deepEqual(aimTrail([selected],0,tape).map(p=>p.time),[.3,.35,.4,.45,.5]);
    tape.startTime=.47;
    assert.deepEqual(aimTrail([selected],0,tape),[]);
    tape.startTime=0;
    for(const change of [{at:0},{aim:null},{aim:{side:.91,height:0}}])
      assert.deepEqual(aimTrail([{...selected,...change}],0,tape),[]);
    frames[7].point.set(spawn.x-dx,1.5,spawn.z-dz);
    assert.deepEqual(aimTrail(samples,2,tape).map(p=>p.time),[.4,.45,.5]);
    tape.count=8;
    assert.deepEqual(aimTrail(samples,2,tape),[]);
    assert.equal(r.elapsed,23.5);
  }
});

test('the closest recorded aim compares both axes and breaks ties toward the trigger',()=>{
  const a={side:-.08,height:.06},b={side:.12,height:0};
  assert.equal(closestAim([]),-1);
  assert.equal(closestAim([a]),0);
  assert.equal(closestAim([a,b]),0);
  assert.equal(closestAim([a,b,{side:-.06,height:-.08}]),2);
  // A guide line can cross dead centre without a sample there.
  assert.equal(closestAim([b,{side:-.21,height:0},{side:0,height:.03},a]),2);
  assert.equal(closestAim([a,{side:.002,height:.11},b]),0);
});

test('practice marks select visible shots without mixing filters, including coincident hits',()=>{
  const data=[
    {slot:'ar',point:{side:.50,height:.2},value:1},
    {slot:'pistol',point:{side:.1,height:0},value:3},
    {slot:'ar',dark:true,point:null,value:0},
    {slot:'ar',point:{side:1,height:0},value:0},
    {slot:'ar',point:{side:.503,height:.199},value:1},
    {slot:'ar',point:{side:-.76,height:-.08},value:0},
  ];
  const {marks,shots}=shotGroup(data,'ar');
  assert.deepEqual(shots,[0,2,3,4,5]);
  assert.deepEqual(marks.map(m=>m.shot),[0,4,5]);
  for(const width of [116,155,182,228,480]) {
    const at=(s,h,last)=>pickShot(marks,s*width*224/432,-h*width*224/432,width,last);
    assert.equal(at(.5,.2),0);
    assert.equal(at(.5,.2,0),4);
    assert.equal(at(.5,.2,4),0);
    assert.equal(at(-.76,-.08),5);
    assert.equal(at(0,0),undefined);
  }
  assert.equal(pickShot([],0,0,175),undefined);
  assert.equal(pickShot(marks,0,0,0),undefined);
});

test('shot review links only retained shots and picks the end clip on overlap',()=>{
  const old={time:1,shot:0,kind:'miss'},overlap={time:4,shot:1,kind:'hit'};
  const recent={time:8,shot:3,kind:'miss'};
  const tape={startTime:4,end:8,duration:4,events:[{time:3.99,shot:2},overlap,recent],
    highlight:{startTime:1,end:4,events:[old,overlap,{time:4.01,shot:4}]}};
  const links=reviewTargets(tape,'shot');
  assert.deepEqual([...links.keys()],[0,1,3]);
  assert.equal(links.get(0).track,tape.highlight);
  assert.equal(links.get(1).track,tape);
  assert.equal(links.get(3).event,recent);
  assert.equal(reviewTargets(tape,'opponent').size,0);
});

test('a reload is reversible and the lifted magazine clears the view during the exchange',()=>{
  const hand=new Vector3(), point=new Vector3();
  for(const [id,drop,z] of [['m4',.03,-.07],['ak',-.06,-.08],['pistol',.05,.04],['sniper',.02,-.075]]) {
    const m={id,group:new Scene(),lh:new Scene(),mag:new Scene(),palm:new Vector3(-.012,-.036,-.21),
      def:{magDrop:[0,id==='pistol'?-.24:-.3,drop]}};
    m.group.add(m.lh,m.mag);
    for(const still of [false,true]) {
      const sample=(k,weight=1)=>{
        m.group.position.set(.15,-.16,-.33);
        m.group.rotation.set(0,.05,0);
        poseReload(m,k,still,weight);
        m.group.updateMatrixWorld(true);
        return [m.group,m.mag,m.lh].map(n=>n.matrixWorld.toArray());
      };
      const rest=sample(0);
      const at=sample(.2);
      const angle=Math.abs(m.group.rotation.z);
      assert.ok(still ? angle<.7 : angle>1);
      hand.copy(m.palm).applyMatrix4(m.lh.matrixWorld);
      m.mag.worldToLocal(hand);
      for(const k of [.15,.24,.365,.39,.46,.52,.56,.58]) {
        sample(k);
        point.copy(m.palm).applyMatrix4(m.lh.matrixWorld);
        assert.ok(m.mag.worldToLocal(point).distanceTo(hand)<1e-8);
        if(k===.365 || k===.39) {
          point.set(0,-.04,z).applyMatrix4(m.mag.matrixWorld);
          assert.ok(point.y<point.z*.56 || point.x<point.z*.74,id+' pouch');
        }
      }
      assert.deepEqual(sample(.2),at);
      assert.deepEqual(sample(1),rest);
      assert.deepEqual(sample(.42,0),rest);
      sample(.37);resetReload(m);
      for(const node of [m.mag,m.lh]) {
        assert.ok(!node.position.lengthSq());
        assert.equal(node.quaternion.w,1);
      }
    }
  }
});

test('a holstered magazine returns to its well and cannot stay hidden across a quick throw',()=>{
  const upper=new Object3D(),lower=new Object3D(),gun=new Object3D(),mag=new Object3D();
  upper.position.set(-.192,0,-.059);
  lower.position.set(-.126,-.15,-.266);
  gun.position.set(.07,-.02,-.36);
  gun.scale.setScalar(.95);
  gun.add(mag);
  const parts={id:'ak',magDrop:[0,-.3,-.06],eject:[.03,.01,-.02]};
  const arm=new SupportArm(upper,lower,gun,mag,parts);
  const reach=new Vector3(),contact=new Vector3(),axis=arm.hand.clone().sub(arm.elbow);
  for(let i=0;i<=100;i++) {
    const k=.15+.41*i/100;
    arm.pose(k);
    lower.localToWorld(reach.copy(axis));
    assert.ok(reach.distanceTo(arm.soundPoint(0,contact))<1e-7);
    assert.equal(arm.reloadTime,k);
  }
  arm.pose(.36);
  assert.equal(mag.visible,false);
  assert.ok(mag.position.length()>.25);
  arm.equip(new Object3D(),null,{id:'smoke'},new Vector3(-.19,-.27,-.35));
  assert.ok(mag.visible && !mag.position.lengthSq());
  arm.pose(0);
  arm.equip(gun,mag,parts);
  arm.pose(.36);
  assert.equal(mag.visible,false);
  arm.pose(.36,0,0);
  assert.ok(mag.visible && !mag.position.lengthSq());
  assert.ok(lower.position.distanceTo(arm.elbow)<1e-7);
});

test('supply pickups respect walls, elevated walkways, low steps and actual reach',()=>{
  const w=new PhysicsWorld();
  w.addBox(-10,-1,-10,10,0,10,{ground:true});
  const item={x:.75,y:0,z:0}, player={x:-.75,y:0,z:0};
  assert.ok(canCollect(w,player,item));
  assert.equal(canCollect(w,{...player,x:-1},item),false);
  w.addBox(-.08,0,-1,.08,2.5,1,{mat:'metal'});
  assert.equal(canCollect(w,player,item),false);
  assert.ok(canCollect(w,{...player,x:.5},item));
  w.addBox(2,1.6,-2,5,1.9,2,{mat:'metal'});
  assert.equal(canCollect(w,{x:3,y:1.9,z:0},{x:3,y:0,z:0}),false);
  assert.equal(canCollect(w,{x:3,y:0,z:0},{x:3,y:1.9,z:0}),false);
  w.addBox(-5,0,-2,-3,.35,2,{mat:'brick'});
  assert.ok(canCollect(w,{x:-2.5,y:0,z:0},{x:-3.5,y:.35,z:0}));
  w.addRamp(-2,3,2,6,0,0,1.5,0,1,{});
  assert.ok(canCollect(w,{x:-.6,y:.525,z:4},{x:.6,y:.975,z:4}));
});

test('field cases rest on both ramp axes without rotating the pickup point',()=>{
  const p=new Vector3();
  for(const axis of [0,1]) for(const direction of [-1,1]) {
    const w=new PhysicsWorld();
    w.addBox(-8,-1,-8,8,0,8,{ground:true});
    const ramp=w.addRamp(-3,-3,3,3,0,0,2.6,axis,direction,{});
    for(const yaw of [0,.5,1.5,2.8,5.2]) {
      const item=supportPose(w,0,1.3,0,yaw);
      assert.equal(item.y,1.3);
      for(const x of [-.26,.26]) for(const z of [-.17,.17]) {
        p.set(x,0,z).applyMatrix4(item.pose);
        const clearance=p.y-w.hAt(ramp,p.x,p.z);
        assert.ok(clearance>=0 && clearance<.01);
      }
    }
    const raised=w.addBox(4,3,4,7,3.6,7);
    assert.equal(supportPose(w,5,0,5,0).y,0);
    assert.equal(supportPose(w,5,3.6,5,0).y,raised.maxY);
  }
});

test('cases near landings stay on one supported plane and on the original side of cover',()=>{
  for(const dir of [-1,1]) {
    const w=new PhysicsWorld(),v=new Vector3();
    w.addBox(-8,-1,-8,8,0,8,{ground:true});
    w.addRamp(-3,-2,3,2,0,0,2.6,0,dir,{});
    w.addBox(dir>0?3:-8,0,-2,dir>0?8:-3,2.6,2,{});
    for(const x of [-3.1,-3,-2.96,2.96,3,3.1]) for(const yaw of [0,.51,1.3,2.8]) {
      const y=w.groundAt(x,0,.012,3);
      const item=supportPose(w,x,y,0,yaw);
      assert.ok(Math.hypot(item.x-x,item.y-y,item.z)<.58);
      for(const i of [-1,1]) for(const j of [-1,1]) {
        v.set(i*.26,0,j*.17).applyMatrix4(item.pose);
        const gap=v.y-w.groundAt(v.x,v.z,.0001,v.y+.55);
        assert.ok(gap>=0 && gap<.012,JSON.stringify({x,dir,yaw,gap}));
      }
    }
    w.addBox(-.025,0,4,.025,2.8,7);
    for(const x of [-.24,.24]) {
      const item=supportPose(w,x,0,5,0);
      assert.equal(Math.sign(item.x),Math.sign(x));
    }
  }
});

test('checkpoints restore settled cases on their own floor and ignore stale or invalid records',()=>{
  const world=new PhysicsWorld(), map={world,bounds:{minX:-9,minZ:-9,maxX:9,maxZ:9}};
  world.addBox(-8,-1,-8,8,0,8,{ground:true});
  world.addRamp(-3,-3,3,3,0,0,2.6,0,1,{});
  world.addBox(4,3,4,7,3.6,7);
  const saved={type:'cash',cash:275,x:0,y:1.3,z:0,yaw:2.7};
  const lower={...saved,type:'ammo',x:5,y:0,z:5}, upper={...lower,type:'armor',y:3.6};
  const restore=supplies=>checkpointSupplies({cleared:[0,1,2],supplies},map);
  const items=restore([saved,lower,upper]);
  assert.equal(items.length,3);
  for(const [i,record] of [saved,lower,upper].entries()) {
    const {x,y,z,yaw}=record;
    assert.deepEqual(items[i],{...record,...supportPose(world,x,y,z,yaw)});
  }
  for(const list of [undefined,null,{},[saved,saved,saved,saved]]) assert.deepEqual(restore(list),[]);
  for(const change of [{type:'other'},{type:'constructor'},{type:['ammo']},{x:9},{z:Infinity},
    {x:-8.7,y:0},{y:2},{yaw:-.1},{yaw:NaN},{cash:0},{cash:160},{cash:425},{cash:'250'}]) {
    assert.deepEqual(restore([null,{...saved,...change},upper]),[items[2]]);
  }
  world.addBox(4,0,4,7,2,7);
  assert.deepEqual(restore([lower,upper]),[items[2]]);
});

test('low funds mark only a useful supply, including vertical distance',()=>{
  const p={x:0,y:0,z:0}, armor={...p,type:'armor'}, ammo={...p,x:8,type:'ammo'};
  const cash={...p,z:-6,type:'cash',cash:150}, above={...ammo,x:1,y:7};
  assert.equal(nearestSupply([armor,{...cash,cash:100}],p,150),null);
  assert.equal(nearestSupply([armor,ammo,above,cash],p,150),cash);
  assert.equal(nearestSupply([armor,ammo,above,cash],{...p,y:6},150),above);
  assert.equal(nearestSupply([cash,{...ammo,x:6}],p,1).type,'ammo');
});

test('field case previews respect ownership and current capacity without spending or refilling',()=>{
  const defs={ar:{reserveMax:180},pistol:{reserveMax:75},sniper:{reserveMax:30}};
  const player={cash:400,armor:88.25};
  const inv={ar:{owned:true,reserve:169},pistol:{owned:true,reserve:0},sniper:{owned:false,reserve:0}};
  const contents=(type,cash=325)=>caseContents({type,cash},player,inv,defs,100);
  const original=structuredClone({player,inv});
  assert.deepEqual(contents('cash'),{cash:325});
  assert.deepEqual(contents('armor'),{armor:11.75});
  assert.deepEqual(contents('ammo'),{ammo:[{id:'ar',count:11},{id:'pistol',count:30}]});
  assert.deepEqual({player,inv},original);
  inv.sniper.owned=true;
  inv.ar.reserve=0;
  inv.pistol.reserve=75;
  assert.deepEqual(contents('ammo'),{ammo:[{id:'ar',count:60},{id:'sniper',count:10}]});
  inv.ar.reserve=180;inv.sniper.reserve=30;
  assert.deepEqual(contents('ammo'),{cash:150});
  player.armor=1;
  assert.deepEqual(contents('armor'),{armor:50});
  player.armor=100;
  assert.deepEqual(contents('armor'),{armor:0});
});

test('seventeen stacked supply tap targets stay distinct when a ring is selected',()=>{
  for(const [width,height,scale] of [[800,620,.18],[800,600,.32],[800,640,.65]]) {
    for(const delta of [-4,0,4]) {
      function marks(selected) {
        const ctx={canvas:{width,height},save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}};
        const plot=new TacticalPlot(ctx,(x,z)=>({x,y:z}),{x:400,y:0,z:300},null,scale);
        const mission=plot.pin({x:54,y:delta,z:height-40},'1','#eee',15,true);
        const marks=[mission];
        for(let i=0;i<17;i++)
          marks.push(plot.pin({x:54,y:delta,z:height-40},'','#fff',13,i===selected,{},18));
        return marks;
      }
      const points=marks(-1);
      assert.deepEqual(marks(4),points);
      assert.deepEqual(marks(16),points);
      for(const [i,p] of points.entries()) {
        assert.ok(p.x>=0&&p.y>=0&&p.x<=width&&p.y<=height);
        for(const q of points.slice(0,i))
          assert.ok(Math.hypot(p.x-q.x,p.y-q.y)*scale>=18);
      }
    }
  }
});

test('the supply route compares walking distances and skips cash below the shortfall',()=>{
  const world=new PhysicsWorld();
  world.addBox(-20,-1,-20,20,0,20,{ground:true});
  world.addBox(-.35,0,-6,.35,3,6);
  const map={world,nav:new NavGraph(world,[[-2,-7],[2,-7],[-2,7],[2,7]])};
  const p={x:-2,y:0,z:0}, ammo={type:'ammo',x:2,y:0,z:0};
  const cash={...p,type:'cash',cash:150,z:-8};
  const supplies=[{...p,type:'armor'},ammo,cash];
  assert.equal(nearestSupply(supplies,p,150),ammo);
  const shortcut=supplyRoute(map,supplies,p,150);
  assert.equal(shortcut.item,cash);
  assert.equal(shortcut.path.length,1);
  const detour=supplyRoute(map,supplies,p,151);
  assert.equal(detour.item,ammo);
  assert.ok(detour.path.length>1);
  let from=p;
  for(const step of detour.path) {
    assert.ok(world.walkableLink(from,step,.36,1.8));
    from=step;
  }
  assert.ok(canCollect(world,from,ammo));
  assert.equal(supplyRoute(map,[cash,{...cash,type:'ammo'}],p,150).item.type,'ammo');
  assert.equal(supplyRoute(map,[cash,{...ammo,type:'armor'}],p,151),null);
});

test('a supply beside a wall can be reached without standing inside its case',()=>{
  const world=new PhysicsWorld();
  world.addBox(-10,-1,-10,10,0,10,{ground:true});
  world.addBox(3,0,-5,4,2.4,5);
  const map={world,nav:new NavGraph(world,[])};
  const item={type:'ammo',x:2.75,y:0,z:0}, p={x:-6,y:0,z:0};
  assert.ok(!world.bodyFree(item.x,item.y,item.z,.36,1.8));
  const guide=supplyRoute(map,[item],p,150);
  const goal=guide.path.at(-1);
  assert.ok(goal.x<item.x && world.walkableLink(p,goal,.36,1.8));
  assert.ok(canCollect(world,goal,item));
  const blocked={...item,x:4.25};
  assert.deepEqual(supplyRoute(map,[blocked],p,150),{item:blocked,path:[]});
});

test('a case on an isolated deck retains its bearing only when no walkable alternative exists',()=>{
  const world=new PhysicsWorld();
  world.addBox(-20,-1,-20,20,0,20,{ground:true});
  world.addBox(-4,2.9,-4,4,3.4,4);
  const map={world,nav:new NavGraph(world,[[0,0],[0,0,3.4],[8,0]])};
  const p={x:0,y:0,z:0}, upper={...p,type:'ammo',y:3.4}, lower={...p,type:'cash',cash:200,x:8};
  assert.deepEqual(supplyRoute(map,[upper],p,150),{item:upper,path:[]});
  assert.equal(supplyRoute(map,[upper,lower],p,150).item,lower);
  assert.equal(supplyRoute(map,[upper,lower],{...p,y:.9},150).item,lower);
  assert.equal(supplyRoute(map,[upper,lower],{...p,y:3.4,z:-3},150).item,upper);
});

test('signal reinforcements and shield timers turn over on the displayed tick',()=>{
  for(const hz of [20,24,25,30,40,50,60,75,90,120,144,165,240]) {
    for(const duration of [SIGNAL.respawn,SIGNAL.grace]) {
      let left=duration;
      for(let tick=0;tick<=Math.ceil(duration*hz)+2;tick++) {
        const remaining=Math.max(0,duration-tick/hz);
        assert.equal(signalSeconds(left),Math.ceil(remaining-1e-7) || 0);
        assert.equal(left===0,tick>=Math.ceil(duration*hz));
        left=advanceTimer(left,1/hz);
      }
    }
  }
  assert.equal(signalSeconds(.0001),1);
  assert.equal(advanceTimer(2,3),0);
});

test('a return belongs to the station active when the timer expires, even within one step',()=>{
  for(const hz of [25,30,60,120,144,240]) for(const leg of [0,1,2]) {
    const dt=1/hz, r=new SignalRound();
    r.leg=leg;r.elapsed=(leg+1)*SIGNAL.interval-dt*.6;
    for(const [part,moved] of [[.3,false],[.6,true],[.8,true]]) {
      const delay=dt*part, expected=Math.min(leg+Number(moved),2);
      const hero={alive:false},match={respawn:delay},ally={alive:false,respawn:delay};
      assert.equal(reinforcementLeg(r,delay),expected);
      advanceLife(hero,match,r,dt);
      advanceLife(ally,ally,r,dt);
      assert.equal(match.returnLeg,expected);
      assert.equal(ally.returnLeg,expected);
      assert.equal(ally.respawn,0);
      assert.equal(match.respawn,0);
    }
    const player={alive:true,shield:dt*2};
    advanceLife(player,{},r,dt);
    assert.ok(player.shield>0);
    advanceLife(player,{},r,dt);
    assert.equal(player.shield,0);
  }
  const overtime=new SignalRound();
  overtime.leg=2;overtime.overtime=true;overtime.elapsed=134;
  assert.equal(reinforcementLeg(overtime,SIGNAL.respawn),2);
});

test('a squad member must be able to contest the active beacon to show up on point',()=>{
  const pos={x:2,y:3,z:4}, point={...pos};
  const ally={body:{pos,onGround:true},alive:true,shield:0};
  assert.equal(occupiesBeacon(ally,point),true);
  assert.equal(occupiesBeacon({...ally,shield:.001},point),false);
  assert.equal(occupiesBeacon({...ally,alive:false},point),false);
  assert.equal(occupiesBeacon({...ally,body:{pos,onGround:false}},point),false);
  assert.equal(occupiesBeacon(ally,{...point,y:0}),false);
  assert.equal(occupiesBeacon(ally,{...point,z:7}),false);
});

test('signal resupply countdown and payouts agree at exact, interrupted scoring boundaries',()=>{
  for(const hz of [20,24,30,50,60,75,90,120,144,165,240]) {
    const r=new SignalRound();
    for(let i=0;i<10*hz;i++) {
      if(i===2*hz) {
        r.advance(.9,true,true,true);
        r.advance(2,true,false,false);
      }
      assert.equal(r.rewardIn,5-Math.floor(i/hz)%5);
      assert.equal(r.rewards,Math.floor(i/(5*hz)));
      r.advance(1/hz,true,false,true);
    }
    assert.equal(r.rewards*SIGNAL.rewardCash,300);
    assert.equal(r.rewardIn,5);
  }
});

test('tactical map separates teammates at a beacon without shifting live radar bearings',()=>{
  const canvas={width:800,height:550};
  for(const size of [1,1.5,2.25,3.2,3.6]) for(const x of [56,400,744]) for(const y of [62,275,488]) {
    const anchor={x,y}, occupied=[{x,y,r:16*size}];
    for(const [radius,delta] of [[23,4.5],[12,0],[12,0]]) {
      const r=radius*size, at=placeLabel(canvas,occupied,anchor,r,delta,size);
      assert.ok(at.x>=r && at.x<=canvas.width-r && at.y>=r+(delta?13*size:0) && at.y<=canvas.height-r);
      for(const other of occupied.slice(0,-1)) {
        assert.ok(Math.hypot(at.x-other.x,at.y-other.y)>=other.r+r,JSON.stringify({occupied,at}));
      }
    }
  }
  const plot=new TacticalPlot({},(x,z)=>({x,y:z}),{x:0,z:0,y:0},{c:188,range:164});
  plot.pin({x:188,y:0,z:188},'A','white',18);
  plot.pin({x:188,y:4.5,z:188},'2','white',12);
  plot.pin({x:188,y:4.5,z:600},'3','white',12);
  const hits=plot.labels.map(({x,y})=>[x,y]);
  assert.deepEqual(hits.slice(0,2),[[188,188],[188,188]]);
  assert.equal(hits[2][0],188);
  assert.ok(hits[2][1]>188 && hits[2][1]+12+14<=376);
  const seen=[];
  const ctx={save(){},restore(){},translate(){},scale(x,y){seen.push(y);},
    beginPath(){},moveTo(){},lineTo(){},stroke(){}};
  for(const dy of [-4,-1.8,0,1.8,4]) drawHeight(ctx,10,10,15,dy,'blue');
  assert.deepEqual(seen,[1,-1]);
});

test('live radar keeps clear pins centered and paints leaders below crowded mission labels',()=>{
  const screen={c:188,range:164,north:{x:188,y:16},contacts:[{x:282,y:188,r:17}]};
  const last=new Map(), actions=[], pen={
    save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fill(){},
    arc(x,y){actions.push(['dot',x,y]);},
  };
  const route={x:188,z:188,y:0}, file={x:100,z:118,y:0}, loot={x:282,z:188,y:4};
  const gates=[{x:180,z:-105,y:4},{x:181,z:-104,y:-4}];
  const scene=(compact,points)=>{
    actions.length=0;
    const plot=new TacticalPlot(pen,(x,z)=>({x,y:z}),{y:0},{...screen,compact});
    plot.drawPin=(x,y,pin)=>actions.push([pin.text,x,y]);
    for(const item of points) {
      if(item===loot) plot.pin(item,'','blue',11,false,{},18);
      else if(item===file) plot.pin(item,'','cyan',17,false,{});
      else if(item===route) plot.pin(item,'1','gold',15,true);
      else plot.pin(item,'✓','green',16);
    }
    assert.equal(actions.length,0);
    plot.drawLabels(last);
  };
  for(const compact of [false,true]) {
    scene(compact,[loot,route,file,...gates]);
    assert.deepEqual([...last.keys()],[route,file,...gates,loot]);
    assert.equal(last.get(route).radius,compact?24:20);
    assert.equal(last.get(loot).radius,14);
    assert.equal(last.get(file).dx,0);
    assert.equal(last.get(file).dy,0);
    assert.deepEqual(actions.slice(0,4),[route,...gates,loot].map(key=>{
      const p=last.get(key);return ['dot',p.x,p.y];
    }));
    const busy=[{x:188,y:188,r:15},{...screen.north,r:12},...screen.contacts];
    for(const [i,p] of [...last.values()].entries()){
      const x=p.x+p.dx,y=p.y+p.dy;
      assert.deepEqual(actions[i+4],[p.text,x,y]);
      const parts=[{x,y,r:p.radius}];
      if(p.delta) parts.push({x,y:y-Math.sign(p.delta)*(p.pin.padding+7),r:10});
      for(const part of parts) {
        assert.ok(Math.hypot(part.x-188,part.y-188)+part.r<=185);
        assert.ok(busy.every(q=>Math.hypot(part.x-q.x,part.y-q.y)>=part.r+q.r+2));
      }
      busy.push(...parts);
    }
    scene(compact,[]);
    assert.equal(last.size,0);
  }
});

test('a live pin stays on the same side as a contact moves and recenters when space opens',()=>{
  const point={}, previous=new Map(), clip={c:188,north:{x:188,y:16}};
  const place=x=>{
    clip.contacts=[{x,y:104,r:17}];
    const p={x:188,y:104,point,delta:0,radius:16,text:'1'};
    layoutRadar([p],clip,previous);
    return [p.dx,p.dy];
  };
  const aside=place(188);
  assert.ok(aside[0]<0);
  for(const x of [189,190,188,225,224]) assert.deepEqual(place(x),aside);
  assert.deepEqual(place(245),[0,0]);
  assert.deepEqual(place(225),[0,0]);
});

test('rotating radar keeps crowded squad labels, levels and sound cues apart at both scales',()=>{
  const c=188, last=new Map(), degrees=Math.PI/180;
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  for(const radii of [[18,17,14,14],[23,22,20,20]]) for(const range of [0,15,137,260]) {
    last.clear();
    for(let angle=0;angle<360;angle+=5) {
      const dx=Math.sin(angle*degrees), dy=-Math.cos(angle*degrees);
      const point=d=>({x:c+d*dx,y:c+d*dy});
      const north=point(172), contacts=[{...point(142),r:17},{...point(75),r:8}];
      const clip={c,range:164,north,contacts};
      const plot=new TacticalPlot({},(x,z)=>({x,y:z}),{y:0},clip);
      const pins=[...'AB12'].map((text,i)=>{
        const {x,y}=point(range), delta=[4.5,-3,0,3][i];
        const anchor=plot.radarPoint({x,z:y,y:delta},[18,17,12,12][i]);
        return {...anchor,text,radius:radii[i],delta,future:i===1};
      });
      const dots=pins.map(p=>({...p,r:5.5}));
      const occupied=[{x:c,y:c,r:15},{...north,r:12},...contacts,...dots];
      layoutRadar(pins,clip,last);
      for(const [i,p] of pins.entries()) {
        const anchor=dots[i];
        assert.equal(distance(p,anchor),0);
        assert.equal(last.get(p.text),p);
        const {radius:r,delta}=p, x=p.x+p.dx, y=p.y+p.dy;
        const parts=[{x,y,r}];
        if(delta) parts.push({x,y:y-Math.sign(delta)*(r+7),r:10});
        for(const part of parts) {
          assert.ok(distance(part,{x:c,y:c})+part.r<c-2);
          assert.ok(occupied.every(q=>distance(part,q)>part.r+q.r+2));
        }
        occupied.push(...parts);
      }
    }
  }
});

test('squad numbers stay on the same side through small movements and disappear on death',()=>{
  const clip={c:188,north:{x:188,y:16}}, last=new Map();
  const frame=x=>[...'12'].map(text=>({x,y:105,radius:14,delta:0,text}));
  layoutRadar(frame(188),clip,last);
  const {dx,dy}=last.get('1');
  assert.ok(dx<0 && last.get('2').dx>0);
  for(const x of [188,189,190,188]) {
    layoutRadar(frame(x),clip,last);
    assert.equal(last.get('1').dx,dx);
    assert.equal(last.get('1').dy,dy);
  }
  layoutRadar(frame(188).slice(1),clip,last);
  assert.deepEqual([...last.keys()],['2']);
});

test('player shots cross one crate or one thin panel and stop at the next contact',()=>{
  const actors={raycast:(x,y,z,dx,dy,dz,limit)=>limit>12 ? {t:12} : null};
  for(const axis of [0,1,2]) for(const sign of [-1,1]) {
    const world=new PhysicsWorld(), o={x:0,y:0,z:0}, dir=[0,0,0];
    dir[axis]=sign;
    const slab=(dist,depth,mat)=>{
      const lo=[-2,-2,-2],hi=[2,2,2];
      lo[axis]=sign===1 ? dist : -dist-depth;
      hi[axis]=lo[axis]+depth;
      return world.addBox(...lo,...hi,{mat});
    };
    const trace=scoped=>playerShot(world,actors,o,...dir,scoped,100);
    assert.equal(trace().target.t,12);
    const c=slab(3,.125,'metal');
    assert.equal(trace().surface.col,c);
    const metal=trace(true);
    assert.equal(metal.scale,.4);
    assert.equal(metal.exit.t,3.125);
    assert.deepEqual([metal.exit.nx,metal.exit.ny,metal.exit.nz],dir);
    assert.equal(metal.target.t,12);
    c.mat='wood';
    assert.equal(trace(false).scale,.55);
    assert.equal(trace(true).scale,.8);
    const wall=slab(6,1,'wood');
    const stopped=trace(true);
    assert.equal(stopped.target,null);
    assert.equal(stopped.exit.col,c);
    assert.equal(stopped.surface.col,wall);
    assert.equal(stopped.surface.t,6);
    const overlap=slab(3.1,1,'concrete');
    assert.equal(trace().surface.col,c);
    overlap.noRay=true;
    c.ground=true;
    assert.equal(trace(true).surface.col,c);
  }
  const world=new PhysicsWorld();
  const beam=world.addBox(-.06,0,-9,.06,2,-4,{mat:'metal'});
  const path=playerShot(world,actors,{x:0,y:1,z:0},0,0,-1,true,100);
  assert.equal(path.surface.col,beam);
  assert.ok(!path.target && !path.exit);
});

test('only exposed shoulders along an open part of the shot react to a close pass',()=>{
  const world=new PhysicsWorld(),g={world,time:2};
  const actor=(x,y,z,kneelK=0)=>({body:{pos:{x,y,z}},alive:true,kneelK,flinch:0,hitPose:new HitPose()});
  const cover=world.addBox(-.25,0,-6,.25,3,-5,{mat:'wood'});
  world.addBox(.3,0,-9,.4,1.29,-7);
  const front=actor(.8,0,-4),back=actor(-.8,0,-7),low=actor(.8,0,-8,1);
  const high=actor(.8,0,-8),protectedActor=actor(.8,0,-2),victim=actor(0,0,-11);
  protectedActor.shield=.05;
  const miss=[protectedActor,low,victim,actor(1.11,0,-3),actor(.8,0,.2),actor(.8,0,-11.2),
    actor(.8,0,-5),actor(-.8,0,-5.5),actor(-.8,0,-6),actor(.8,1,-2)];
  const pass=[front,back,high],all=[...pass,...miss],origin={x:0,y:1.4,z:0};
  const targets={raycast:(x,y,z,dx,dy,dz,end)=>end>11?{t:11,enemy:victim}:null};
  const fire=()=>{
    const {target,surface,entry,exit}=playerShot(world,targets,origin,0,0,-1,false,50);
    reactToPass(g,all,origin,0,0,-1,target?.t??surface.t,target?.enemy,entry,exit);
  };
  for(let n=0;n<5;n++) {
    fire();
    for(const e of pass) {
      assert.equal(e.flinch,Math.min(1,(n+1)*.3));
      assert.ok(e.hitPose.sample(g.time+.046,false).duck>0);
    }
    for(const e of miss) {
      assert.equal(e.flinch,0);
      assert.equal(e.hitPose.sample(g.time+.046,false),null);
    }
    g.time+=.1;
  }
  cover.mat='concrete';g.time+=1;
  fire();
  assert.ok(front.hitPose.sample(g.time+.046,false).duck>0);
  assert.equal(back.hitPose.sample(g.time+.046,false),null);
});

test('pad vibration requires an explicit strength and a supported output',()=>{
  const issued=[];
  const dual={effects:['dual-rumble'],playEffect:(...args)=>issued.push(args)};
  const r=new PadRumble('unexpected');
  assert.equal(r.level,'off');
  for(const pad of [{},null,{vibrationActuator:{...dual,effects:[]}},
    {vibrationActuator:{...dual,effects:['trigger-rumble']}},{get vibrationActuator(){throw Error('restricted');}}]) {
    r.connect(pad);
    assert.equal(r.output,null);
  }
  r.connect({vibrationActuator:dual});
  r.queue('ar');r.flush(100);
  assert.deepEqual(issued,[]);
  r.select('light',100);
  assert.equal(issued[0][0],'dual-rumble');
  const quiet=issued[0][1];
  assert.ok(quiet.duration>0 && quiet.duration<100 && quiet.weakMagnitude>0 && quiet.strongMagnitude>0);
  r.select('normal',125);
  assert.equal(issued[1][1].duration,0);
  assert.ok(issued[2][1].strongMagnitude>quiet.strongMagnitude);
  r.select('off',130);
  assert.equal(issued[3][1].duration,0);
  r.queue('blast');r.flush(300);
  assert.equal(issued.length,4);
});

test('one motor command per frame keeps the hardest impact and stops on disconnect',()=>{
  const issued=[];
  let stops=0;
  const r=new PadRumble('normal');
  r.connect({vibrationActuator:{type:'dual-rumble',playEffect:(key,e)=>issued.push(e),reset:()=>stops++}});
  r.queue('sniper');r.queue('hurt',.7);r.queue('armor',.32);r.queue('blade');r.flush(500);
  assert.equal(issued.length,1);
  assert.equal(issued[0].strongMagnitude,.72*.7);
  r.queue('pistol');r.flush(516);
  assert.equal(issued.length,1);
  r.queue('blast',3);r.flush(524);
  assert.equal(issued.length,2);
  assert.ok(issued[1].strongMagnitude<=1 && issued[1].weakMagnitude<=1);
  r.queue('ar');r.connect(null);r.flush(700);
  assert.equal(stops,1);
  assert.equal(issued.length,2);
  r.connect({hapticActuators:[{pulse:(amplitude,duration)=>issued.push({amplitude,duration})}]});
  r.queue('toss');r.flush(900);
  assert.deepEqual(issued.at(-1),{amplitude:.24,duration:36});
  r.stop();r.stop();
  assert.equal(issued.length,4);
  assert.deepEqual(issued.at(-1),{amplitude:0,duration:0});
});

test('controller failures are isolated, retryable and cannot silence a newer pad',async()=>{
  let late,played=0;
  const r=new PadRumble('normal');
  const device=playEffect=>({vibrationActuator:{type:'dual-rumble',playEffect,reset:()=>Promise.reject(Error('gone'))}});
  r.connect(device(()=>new Promise((resolve,reject)=>{late=reject;})));
  r.queue('sniper');r.flush(50);
  r.connect(device(()=>{played++;return Promise.resolve('complete');}));
  r.queue('ar');r.flush(90);late(Error('old pad'));
  await Promise.resolve();
  assert.ok(!r.blocked && !r.current);
  r.connect(device(()=>{played++;return Promise.reject(Error('blocked'));}));
  r.queue('toss');r.flush(120);
  await Promise.resolve();
  assert.ok(r.blocked);
  r.queue('ar');r.flush(180);
  assert.equal(played,2);
  r.select('light',200);
  await Promise.resolve();
  assert.equal(played,3);
  r.connect(device(()=>{throw Error('invalid');}));
  r.queue('blade');r.flush(230);
  assert.ok(r.blocked);
});

test('stick calibration uses radial rest values and leaves healthy controls unchanged',()=>{
  assert.deepEqual(stickZones({move:1,look:70}),DEFAULT_ZONES);
  assert.deepEqual(stickZones({move:'24',look:12}),{move:17,look:12});
  const axes=[.12,-.16,.13,0];
  for(const hz of [8,20,30,60,144,240]){
    const sample=new RestSample(),before=stickZones();
    for(let n=0;n<hz;n++) assert.equal(sample.read(axes,1000*n/hz,before),null);
    const zones=sample.read(axes,1000,before);
    assert.deepEqual(zones,{move:23,look:15});
    assert.deepEqual(before,DEFAULT_ZONES);
    const s=new PadState(zones);
    s.read({axes,buttons:[]});
    assert.equal(Math.hypot(s.move.x,s.move.y,s.look.x,s.look.y),0);
    s.read({axes:[.6,-.8,0,-1],buttons:[]});
    assert.ok(Math.abs(s.move.x-.6)<1e-7 && Math.abs(s.move.y+.8)<1e-7);
    assert.equal(s.look.y,-1);
    const stable=new RestSample();
    for(let n=0;n<10;n++) stable.read(axes,n*100,zones);
    assert.deepEqual(stable.read(axes,1000,zones),zones);
  }
});

test('an interrupted or unstable rest sample cannot set a dead zone',()=>{
  for(const [next,ms] of [[[0,0,0,0],300],[[.4,0,0,0],100],[[.1,0,0,0],100],
    [[0,0,.3,-.23],100],[[NaN,0,0,0],100],[[0,0,0,Infinity],100],[[0,0],100]]){
    const sample=new RestSample();
    assert.equal(sample.read([0,0,0,0],0,DEFAULT_ZONES),null);
    assert.equal(sample.read(next,ms,DEFAULT_ZONES),false);
  }
  const sample=new RestSample();
  for(let n=0;n<10;n++) sample.read([0,0,.37,0],n*100,DEFAULT_ZONES);
  assert.deepEqual(sample.read([0,0,.37,0],1000,DEFAULT_ZONES),{move:17,look:40});
});

test('Standard controller sticks rescale clear of drift and cap diagonal motion',()=>{
  const s=new PadState();
  const pad={connected:true,mapping:'standard',axes:[.1,-.1,.08,.1],buttons:Array(16)};
  assert.ok(standardDevice(pad));
  for(const unsupported of [null,{...pad,mapping:''},{...pad,connected:false},
    {...pad,axes:[0,0]},{...pad,buttons:[]}]) assert.ok(!standardDevice(unsupported));
  s.read(pad);
  assert.equal(Math.hypot(s.move.x,s.move.y,s.look.x,s.look.y),0);
  pad.axes=[.585,0,.575,0];
  s.read(pad);
  assert.ok(Math.abs(s.move.x-.5)<1e-6);
  assert.ok(Math.abs(s.look.x-.295)<1e-6);
  pad.axes=[1,-1,Infinity,NaN];
  s.read(pad);
  assert.ok(Math.abs(Math.hypot(s.move.x,s.move.y)-1)<1e-6);
  assert.equal(s.move.x,-s.move.y);
  assert.equal(s.look.y,0);
  assert.equal(s.look.x,0);
  s.reset();
  s.read(pad);
  assert.equal(s.direction,'');
  pad.axes=[0,0,-1,0];
  s.read(pad);
  assert.equal(s.look.x,-1);
  pad.axes[1]=1;
  s.read(pad);
  assert.equal(s.direction,'down');
});

test('A trigger has one rising edge and cannot cross a weapon or menu handover',()=>{
  const s=new PadState();
  const pad={axes:[0,0,0,0],buttons:[]};
  const sample=value=>{
    pad.buttons[7]={value,pressed:value>.5};
    s.read(pad);
    return [s.pressed,s.held];
  };
  assert.deepEqual(sample(.51),[0,0]);
  assert.deepEqual(sample(.56),[PAD.fire,PAD.fire]);
  assert.deepEqual(sample(.4),[0,PAD.fire]);
  s.block(PAD.fire);
  assert.equal(s.held,0);
  assert.deepEqual(sample(1),[0,0]);
  assert.deepEqual(sample(.32),[0,0]);
  assert.deepEqual(sample(.31),[0,0]);
  pad.buttons[0]={pressed:true};
  assert.deepEqual(sample(.8),[PAD.fire|PAD.jump,PAD.fire|PAD.jump]);
  s.reset();
  assert.deepEqual(sample(.9),[0,0]);
  pad.buttons[0]={pressed:false};
  pad.buttons[12]={pressed:true};
  assert.deepEqual(sample(1),[PAD.shop,PAD.shop]);
  assert.equal(s.direction,'up');
});

const Grenades=vm.runInNewContext(
  html.match(/const clamp = .+/)[0]+'\n'+
  html.match(/const smooth = .+/)[0]+'\n'+
  html.slice(html.indexOf('class GrenadeSystem {'),html.indexOf('class Enemy {'))+'\nGrenadeSystem',
  {SMOKE,BLAST,actorBlast,GrenadeFlight,grenadeBlink,THROW_STEP,_v4:new Vector3(),Quality:{resolve:()=>'low'},CFG:{waterY:-2.6}},
);

test('weapon, bot and supply rolls do not depend on other streams or the previous round',()=>{
  const fast=new MatchRandom(817),warm=new MatchRandom(817);
  const keys=['weapon','bot','loot','motion'];
  const previous=new Set();
  for(let n=0;n<24;n++) {
    for(let k=0;k<57;k++)warm.bot();
    fast.begin();warm.begin();
    assert.equal(fast.seed,warm.seed);
    assert.equal(previous.has(fast.seed),false);
    previous.add(fast.seed);
    for(const key of keys) {
      const a=fast[key](),b=warm[key]();
      assert.equal(a,b,key);
      assert.ok(a>=0 && a<1);
    }
    for(let k=0;k<31;k++) {
      warm.motion();warm.loot();fast.bot();
      assert.equal(fast.weapon(),warm.weapon());
    }
    const copy=new MatchRandom(321);
    copy.begin(fast.seed);fast.begin(fast.seed);
    for(let k=0;k<31;k++) for(const key of keys)assert.equal(fast[key](),copy[key]());
  }
});

function signalRange() {
  const world=new PhysicsWorld();
  world.addBox(-30,-1,-30,30,0,30,{ground:true});
  const game={time:5,random:new MatchRandom(12),world,map:{key:'pier',world,nav:{nodes:[]}},grenades:{blocks:()=>false}};
  const match={game,point:new Vector3(),active:true,round:new SignalRound()};
  const squad=new Squad(match);
  const actor=(team,z)=>({
    team,alive:true,yaw:0,aimK:1,kneelK:0,shield:0,slot:1,goal:new Vector3(),rating:{reaction:.35},
    body:{pos:new Vector3(0,0,z),radius:.34,height:1.74,onGround:true},
  });
  const guard=actor('home',0), mate=actor('home',-2), rival=actor('away',-10);
  squad.home=[guard,mate]; squad.away=[rival]; squad.actors=[guard,mate,rival];
  return {game,match,squad,guard,mate,rival};
}

test('one runner can reach a decisive beacon without abandoning orders or cover',()=>{
  const {match:m,squad:q,guard,mate,rival}=signalRange();
  const r=m.round;
  m.allies=[guard,mate];
  r.leg=1;r.elapsed=76;r.owner='away';r.held.away=58.8;
  // 1.2 s left to stop the win. Both can sprint to the rim but only one
  // should break off. The others must keep their firing lanes.
  for(const [e,z] of [[guard,12.34],[mate,12.42],[rival,12.39]]) {
    e.body.pos.z=z;e.path=[m.point];e.sees=true;
  }
  assert.equal(q.contestRunner(),guard);
  m.follow=true;
  assert.equal(q.contestRunner(),null);
  m.follow=false;m.scout=guard;
  assert.equal(q.contestRunner(),mate);
  m.scout=null;
  for(const blocked of [{alive:false},{dodge:{goal:m.point}},{throwT:.2},{shield:1.4},
      {path:[]},{yaw:Math.PI},{path:[new Vector3(4,0,12),m.point]}]) {
    const state={dodge:null,throwT:0,...guard};
    Object.assign(guard,blocked);
    assert.equal(q.contestRunner(),mate);
    Object.assign(guard,state);
  }
  guard.body.onGround=false;
  assert.equal(q.contestRunner(),mate);
  guard.body.onGround=true;
  guard.body.pos.z=8; // Arriving comfortably at shooting pace.
  assert.equal(q.contestRunner(),null);
  r.owner='home';r.held.home=58.8;
  assert.equal(q.contestRunner(),rival);
  rival.body.pos.z=18;
  assert.equal(q.contestRunner(),null);
});

test('a relief throw must settle on the approach without rolling onto the beacon or through cover',()=>{
  const {game:{world},match:{point},guard}=signalRange();
  guard.body.pos.z=22;
  guard.path=[point];
  const mark=screenPoint(world,guard,point);
  assert.deepEqual(mark,new Vector3(0,.16,8));
  const end={x:0,y:.085,z:8,opens:1};
  assert.ok(coversRoute(world,mark,point,end));
  for(const bad of [{dead:true},{y:-3},{x:2.6},{z:6},{opens:2.1}])
    assert.ok(!coversRoute(world,mark,point,{...end,...bad}),JSON.stringify(bad));
  world.addBox(.6,0,6,.8,3,10);
  assert.ok(!coversRoute(world,mark,point,{...end,x:1.4}));
  assert.equal(screenPoint(new PhysicsWorld(),guard,point),null);
  guard.yaw=Math.PI;
  assert.equal(screenPoint(world,guard,point),null);
  guard.yaw=0;
  guard.path=[new Vector3(-14,0,10),point];
  assert.equal(screenPoint(world,guard,point),null);
  guard.path=[];
  assert.equal(screenPoint(world,guard,point),null);
});

test('signal squads coordinate smoke without seeing enemy throws or clouds through walls',()=>{
  const {game,match,guard}=signalRange();
  guard.body.pos.z=22;
  const smoke=new SmokeSupport(match), mark=new Vector3(0,.16,8);
  const gr={x:0,y:1.6,z:21,vx:0,vy:5.6,vz:-10,type:'smoke',owner:null,age:0};
  game.grenades=Object.assign(Object.create(Grenades.prototype),{game,R:.085,list:[gr],clouds:[]});
  assert.ok(smoke.covered(guard,mark),'teammate called a throw');
  game.grenades.list=[{...gr,z:38}];
  assert.ok(!smoke.covered(guard,mark),'a distant friendly throw should not cancel support');
  game.grenades.list=[gr];
  gr.z=8;gr.owner={team:'away'};
  assert.ok(!smoke.covered(guard,mark),'hidden opposing throw');
  gr.popped=true;gr.life=12;
  game.grenades.clouds.push({x:0,cy:2,z:8,r:5});
  assert.ok(smoke.covered(guard,mark),'already screened');
  game.world.addBox(-8,0,16,8,3,16.2);
  assert.ok(!smoke.covered(guard,mark),'hidden by wall');
});

test('a friendly call only covers the route on its own side of a deck or wall',()=>{
  for(const obstacle of ['deck','wall','open','near wall']) {
    const {game,match,guard}=signalRange();
    const smoke=new SmokeSupport(match),W=game.world;
    const deck=obstacle==='deck',h=deck?3.6:0;
    const mark=new Vector3(0,h+.16,8);
    match.point.y=h;guard.body.pos.set(0,h,22);
    if(deck) W.addBox(-14,3,-6,14,3.6,26);
    if(obstacle==='wall') W.addBox(-1,0,-6,-.96,7,26);
    if(obstacle==='near wall') W.addBox(-1,0,7,-.96,.65,10);
    const gr={x:-2,y:.085,z:8,type:'smoke',age:0,rest:true,owner:null};
    Object.assign(game.grenades,{list:[gr],clouds:[]});
    const expected=obstacle==='open'||obstacle==='near wall';
    assert.equal(smoke.covered(guard,mark),expected,obstacle);
    const c=forecastSmoke(game,gr);
    assert.equal(forecastSmoke(game,gr),c,'reuse fixed coverage while growing');
    gr.cloud={...c,age:SMOKE.grow};gr.popped=true;gr.life=13;
    assert.equal(smoke.covered(guard,mark),expected);
    gr.cloud.r=1;
    assert.ok(!smoke.covered(guard,mark),'shrinking smoke no longer reaches the mark');
  }
});

test('a call follows a bouncing canister and never reveals an enemy trajectory',()=>{
  const {game,match,guard}=signalRange(),smoke=new SmokeSupport(match);
  guard.body.pos.z=22;
  const mark=new Vector3(0,.16,8);
  const gr={x:0,y:1.6,z:21,vx:0,vy:5.6,vz:-10,type:'smoke',owner:null,age:0};
  const grenades=game.grenades=Object.assign(Object.create(Grenades.prototype),
    {game,R:.085,list:[gr],clouds:[]});
  let attempts=0;
  const destination=grenades.destination.bind(grenades);
  grenades.destination=(...v)=>{attempts++;return destination(...v);};
  assert.ok(smoke.covered(guard,mark));
  assert.ok(smoke.covered(guard,mark));
  assert.equal(attempts,1);
  game.world.addBox(-12,0,16,12,5,16.1);
  assert.ok(!smoke.covered(guard,mark),'a wall sends the throw back toward the player');
  assert.equal(attempts,2);
  grenades.list=[{...gr,owner:{team:'away'}}];
  assert.ok(!smoke.covered(guard,mark));
  assert.equal(attempts,2);
  grenades.list=[{...gr,y:-2.7,z:8}];
  assert.ok(!smoke.covered(guard,mark),'a sinking throw cannot screen a push');
});

test('a smoke call leaves a collapsing barrel before the next movement tick',()=>{
  const {game}=signalRange();
  const floor=game.world.addBox(-.35,0,7.65,.35,.9,8.35);
  game.grenades=Object.assign(Object.create(Grenades.prototype),{game,R:.085});
  const gr={x:0,y:.985,z:8,vx:0,vy:0,vz:0,type:'smoke',age:1.7,popped:true,cloud:{age:.52},
    rest:true,support:floor,supportHeight:floor.maxY};
  const still=forecastSmoke(game,gr);
  assert.equal(still.y,gr.y);
  floor.maxY=.42;
  const falling=forecastSmoke(game,gr);
  assert.ok(Math.abs(falling.y-(floor.maxY+.085))<1e-7);
  assert.ok(gr.rest && gr.y===.985,'the forecast must not move the actual canister');
});

test('support only follows continuous enemy control and stops for shields, orders, reloads and emergencies',()=>{
  const {match,guard}=signalRange(), smoke=new SmokeSupport(match);
  Object.assign(guard,{smokes:1,reloadT:0,burst:0});
  const active=()=>smoke.available(guard);
  match.round.owner='away';
  smoke.update(5,[]);
  assert.ok(!active());
  match.round.owner='contested';smoke.update(.01,[]);
  match.round.owner='away';smoke.update(3,[]);
  assert.ok(!active());
  smoke.update(4,[]);
  assert.ok(active());
  for(const [key,stop] of Object.entries({alive:false,smokes:0,shield:.2,reloadT:1,burst:1,dodge:{}})) {
    const before=guard[key];
    guard[key]=stop;assert.ok(!active(),key);guard[key]=before;
  }
  guard.body.onGround=false;
  assert.ok(!active());
  guard.body.onGround=true;match.follow=true;
  assert.ok(!active());
  guard.team='away';match.round.owner='home';smoke.update(7,[]);
  assert.ok(active(),'orders must not affect opponents');
  match.round.elapsed=34;
  assert.ok(!active());
  match.round.elapsed=120;match.round.overtime=true;
  assert.ok(!active());
  smoke.reset();
  assert.equal(smoke.owner,null);
  assert.equal(smoke.job,null);
});

function signalHazard() {
  const {game,match,guard}=signalRange(), watch=new HazardWatch();
  const frag={type:'frag',x:0,y:.11,z:-4,fuse:1.8};
  game.map={drums:[]};
  game.grenades.list=[frag];
  game.grenades.predict=h=>Object.assign(h,{px:h.x,py:h.y,pz:h.z});
  Object.assign(guard,{path:[match.point],stuckT:0,burst:2,dodge:null});
  const scan=(dt=.1)=>{
    game.time+=dt;
    watch.update(game,[guard],match.point);
    return guard.dodge;
  };
  return {game,frag,scan,guard};
}

test('defenders need a visible throw or nearby landing and time to react, then return to their orders',()=>{
  const {game,frag,scan,guard}=signalHazard();
  frag.z=4;
  assert.equal(scan(),null);
  frag.z=-4;
  game.grenades.blocks=()=>true;
  assert.equal(scan(),null);
  frag.landed=true;
  assert.equal(scan().source,frag);
  assert.equal(scan(.2).goal,undefined);
  assert.equal(guard.burst,2);
  const {goal}=scan(.2);
  assert.ok(goal.z>5 && goal.distanceTo(guard.body.pos)<RETREAT_SPEED*frag.fuse);
  assert.equal(guard.burst,0);
  assert.equal(guard.path.length,0);
  frag.done=true;
  assert.equal(scan(.01),null);
  assert.equal(guard.repathT,0);
  assert.equal(guard.goal.length(),0);
});

test('defenders stay behind solid floors, duck at low cover and ignore smoke grenades or spent fuses',()=>{
  const {game,frag,scan}=signalHazard();
  frag.landed=true;
  const wall=game.world.addBox(-4,0,-1.05,4,3,-.8);
  assert.equal(scan(),null);
  wall.noRay=true;
  const slab=game.world.addBox(-4,2,-6,4,2.4,3);
  frag.y=2.51;
  assert.equal(scan(),null);
  slab.noRay=true;
  frag.y=.11;frag.type='smoke';
  assert.equal(scan(),null);
  frag.type='frag';frag.fuse=0;
  assert.equal(scan(),null);
  wall.noRay=false;wall.maxY=.95;frag.fuse=1.6;
  scan();
  const action=scan(.41);
  assert.equal(action.goal.length(),0);
  assert.equal(action.duck,true);
});

test('a burning drum has its own collision shape and an expired shield no longer protects defenders',()=>{
  const {game,frag,scan,guard}=signalHazard();
  frag.dead=true;
  const drum={drum:true,x:0,y:.45,z:-4,fuse:1.8,col:game.world.addBox(-.3,0,-4.3,.3,.9,-3.7)};
  game.map.drums.push(drum);
  guard.shield=2;
  assert.equal(scan(),null);
  guard.shield=0;
  assert.equal(scan().source,drum);
  assert.ok(scan(.41).goal.z>4);
  drum.done=true;
  assert.equal(scan(),null);
});

test('a runner breaks distant contact but still faces local threats and defends on arrival',()=>{
  const {game,match,squad,guard,rival}=signalRange();
  match.next=new Vector3(0,0,-8);
  rival.body.pos.z=-25;
  squad.acquire(guard);
  assert.equal(guard.target,rival);
  match.scout=guard;
  squad.acquire(guard);
  assert.equal(guard.target,null);
  rival.body.pos.z=-10;
  squad.acquire(guard);
  assert.equal(guard.target,rival);
  game.grenades.blocks=()=>true;
  squad.acquire(guard);
  assert.equal(guard.target,null);
  game.grenades.blocks=()=>false;
  guard.body.pos.copy(match.next);
  rival.body.pos.z=-25;
  squad.acquire(guard);
  assert.equal(guard.target,rival);
});

test('rotation estimates account for protection and wait for the real reinforcement point',()=>{
  const {game,match,squad,guard}=signalRange();
  game.world.addBox(-60,-1,-60,60,0,60,{ground:true});
  match.round.owner='home';
  match.next=new Vector3(.8,0,-13);
  guard.faction='ct';
  const prior=guard.path=[guard.goal];
  const goal=guard.goal.clone(),pos=guard.body.pos;
  const first=squad.estimate(guard);
  assert.ok(first>1 && first<2);
  assert.equal(guard.path,prior);
  assert.equal(prior.length,1);
  assert.deepEqual(guard.goal,goal);
  squad.sendAhead(guard);
  assert.equal(squad.estimate(guard),first);
  guard.shield=2.4;
  assert.equal(squad.estimate(guard),2.4);
  pos.copy(match.next);
  guard.shield=0;
  guard.body.onGround=false;
  assert.equal(squad.estimate(guard),Infinity);
  guard.body.onGround=true;
  assert.equal(squad.estimate(guard),0);
  guard.alive=false;guard.respawn=2;
  const eta=squad.estimate(guard);
  assert.ok(eta>7 && eta<10);
  assert.deepEqual(pos,match.next);
  guard.respawn=.5;
  assert.ok(Math.abs(eta-squad.estimate(guard)-1.5)<1e-6);
  match.next=null;
  assert.equal(squad.estimate(guard),Infinity);
});

test('a scout returning as the beacon moves uses the new post and the regular approach pace',()=>{
  const {game,match,squad,guard}=signalRange();
  game.world.addBox(-60,-1,-60,60,0,60,{ground:true});
  match.next=new Vector3(.8,0,-13);
  guard.faction='ct';
  guard.alive=false;guard.respawn=2;
  squad.sendAhead(guard);
  const goal=guard.goal.clone(),path=guard.path,pos=guard.body.pos.clone();
  match.round.elapsed=37.99;
  const old=squad.estimate(guard);
  match.round.elapsed=38;
  const eta=squad.estimate(guard);
  assert.ok(old>eta+2);
  assert.ok(eta>5.4 && eta<6.2);
  assert.equal(match.scout,guard);
  assert.equal(guard.path,path);
  assert.deepEqual(guard.goal,goal);
  assert.deepEqual(guard.body.pos,pos);
  match.round.elapsed=39.75;
  assert.equal(squad.estimate(guard),eta);
  squad.sendAhead(null);
  assert.equal(squad.estimate(guard),eta);
  guard.respawn=3;
  assert.ok(Math.abs(squad.estimate(guard)-eta-1)<1e-6);
  game.world.walkableLink=()=>false;
  assert.equal(squad.estimate(guard),Infinity);
});

test('signal hearing turns a guard toward a past sound without granting sight', () => {
  const {game,squad,guard,rival}=signalRange();
  guard.yaw=Math.PI;
  squad.acquire(guard);
  assert.equal(guard.target,null);
  squad.hear('home',rival.body.pos,46,'shot');
  assert.equal(guard.listenUntil,undefined);
  squad.hear('away',rival.body.pos,8,'step');
  assert.equal(guard.listenUntil,undefined);
  squad.hear('away',rival.body.pos,46,'shot');
  assert.ok(guard.listenUntil>game.time);
  assert.equal(guard.target,null);
  rival.body.pos.x=7;
  assert.ok(Math.abs(guard.listenYaw)<1e-6);
  guard.yaw=guard.listenYaw;
  game.grenades.blocks=()=>true;
  squad.acquire(guard); assert.equal(guard.target,null);
  game.grenades.blocks=()=>false;
  squad.acquire(guard); assert.equal(guard.target,rival);
  game.world.addBox(-10,0,-5,10,3,-4);
  squad.acquire(guard); assert.equal(guard.target,null);
});

test('signal sight loses targets behind the guard and still respects cover at contact', () => {
  const {game,squad,guard,rival}=signalRange();
  for (const yaw of [0,Math.PI/4,-Math.PI/2,Math.PI,7.5]) {
    guard.yaw=yaw;
    const place=(forward,side=0)=>{
      const c=Math.cos(yaw), s=Math.sin(yaw);
      rival.body.pos.set(side*c-forward*s,0,-forward*c-side*s);
      squad.acquire(guard);
      return guard.target;
    };
    assert.equal(place(-2),null);
    assert.equal(place(0,8),null);
    assert.equal(place(8),rival);
    assert.equal(place(0,8),rival);
    assert.equal(place(-8),null);
    assert.equal(place(0,2),rival);
    assert.equal(place(-2),null);
    assert.equal(place(-.8),rival);
    game.grenades.blocks=()=>true;
    assert.equal(place(-.8),null);
    game.grenades.blocks=()=>false;
  }
  guard.yaw=0;
  rival.body.pos.set(0,0,.8);
  game.world.addBox(-1,0,.35,1,2,.45);
  squad.acquire(guard);
  assert.equal(guard.target,null);
});

test('signal defenders change lanes inside the beacon and respect follow orders', () => {
  const {game,match,squad,guard,mate,rival}=signalRange();
  squad.acquire(guard);
  assert.ok(squad.blocked(guard,rival));
  mate.body.pos.y=3;
  assert.ok(!squad.blocked(guard,rival));
  mate.body.pos.y=0; mate.alive=false;
  assert.ok(!squad.blocked(guard,rival));
  mate.alive=true;
  match.follow=true;
  squad.reposition(guard); assert.equal(guard.goal.length(),0);
  match.follow=false;
  game.world.addBox(.55,0,-1,2,2,1);
  squad.reposition(guard);
  assert.ok(guard.goal.x<0 && atBeacon(guard.goal,match.point));
  assert.ok(!squad.blocked(guard,rival,guard.goal));
  assert.equal(guard.path[0],guard.goal);
});

test('health tags favour the player under the reticle and fit inside the lens',()=>{
  const tag=(x,y=300)=>({x,y,scale:12});
  const focus={...tag(408),focus:true}, other=tag(387);
  const tags=[tag(400),tag(410),other,focus,tag(625),tag(70),tag(680)];
  const n=placeBars(tags,800,600,true,6);
  assert.equal(tags[0],focus);
  assert.ok(!focus.compact && focus.bottom<=284);
  assert.ok(other.compact);
  assert.equal(n,3);
  for(const [i,a] of tags.slice(0,n).entries()) {
    const x=Math.abs(a.x-400)+a.half;
    const y=Math.max(Math.abs(a.top-300),Math.abs(a.bottom-300));
    assert.ok(Math.hypot(x,y)<600*.455);
    for(const b of tags.slice(0,i)) {
      assert.ok(Math.abs(a.x-b.x)>=a.half+b.half || a.top>=b.bottom || b.top>=a.bottom);
    }
  }
  const crouched=[{x:400,y:335,scale:89}];
  assert.equal(placeBars(crouched,800,600,false,6),1);
  assert.ok(crouched[0].bottom<=284);
  assert.equal(placeBars([tag(400,7),tag(6),tag(794)],800,600,false,6),0);
});

test('a patrol tracks exposed torso height and waits if only the eyes are clear',()=>{
  const world=new PhysicsWorld(), origin={x:0,z:0}, pos={x:0,y:0,z:-12};
  const game={world,grenades:{blocks:()=>false}};
  const body={pos,height:1.8}, aim=()=>exposedTorso(game,origin,1.5,body);
  assert.equal(aim(),.62);
  const wall=world.addBox(-2,0,-11,2,1.3,-10.9);
  assert.equal(aim(),.8);
  game.grenades.blocks=(ax,ay,az,bx,by)=>by>1.4;
  assert.equal(aim(),0,'a different opening in each layer is insufficient');
  game.grenades.blocks=()=>false;
  body.height=1.15;
  assert.equal(aim(),0);
  wall.maxY=.84;
  assert.equal(aim(),.8);
  wall.maxY=2;
  assert.equal(aim(),0);
  wall.minY=.75;
  assert.equal(aim(),.5);
  wall.minY=0; wall.maxY=1.51;
  body.height=1.8;
  assert.ok(world.lineClear(0,1.62,0,0,1.58,-12));
  assert.equal(aim(),0);
});

test('squad fire waits for the sight to clear cover and stops immediately on protection',()=>{
  for(const hz of [25,60,144]) for(const kneeling of [0,1]) {
    const {game,match,squad,guard,mate,rival}=signalRange();
    game.player=mate;
    mate.body.pos.x=4;
    match.follow=true;
    const wall=game.world.addBox(-2,0,-9.3,2,1.33,-8.7);
    Object.assign(guard,{hp:100,maxHp:100,sinceHit:0,hpShow:0,flinch:0,senseT:1,shotT:0,
      kneelK:kneeling,react:0,mag:30,burst:2,reloadT:0,sees:true,target:rival,animate(){},reloadTick(){}});
    squad.move=()=>{};
    let shots=0;
    squad.shoot=e=>{
      const y=1.45-kneeling*.34;
      const atRival=y+Math.tan(e.aimPitch)*10;
      assert.ok(game.world.lineClear(0,y,0,0,atRival,-10));
      shots++;
    };
    const step=()=>squad.tick(guard,1/hz);
    squad.acquire(guard);
    step();
    assert.equal(shots,0);
    for(let i=0;i<hz*.25;i++) step();
    assert.ok(shots>0 && guard.sightShift>0);
    shots=0;
    wall.minY=1.16;wall.maxY=3;
    squad.acquire(guard);
    step();
    assert.equal(shots,0);
    for(let i=0;i<hz*.45;i++) step();
    assert.ok(shots>0 && guard.sightShift<0);
    shots=0;
    rival.shield=.5;guard.senseT=1;
    step();
    assert.equal(guard.target,null);
    assert.equal(shots,0);
  }
});

test('signal bursts keep their cadence and discard overdue shots after an obstruction',()=>{
  for(const hz of [25,27,30,60,144,240,0]) {
    const {game,match,squad,guard,mate,rival}=signalRange();
    game.player=mate;
    mate.body.pos.x=3;
    match.follow=true;
    game.random.bot=()=>.75;
    Object.assign(guard,{hp:100,maxHp:100,hpShow:0,sinceHit:0,flinch:0,senseT:99,shotT:0,
      react:.317,mag:30,burst:0,reloadT:0,sees:true,target:rival,animate(){},reloadTick(){}});
    squad.move=()=>{};
    let elapsed=0,at=.317,dt,index=0,shots=0;
    const steps=[.011,.04,.007,.025,.02,.021,.01,.034];
    squad.shoot=e=>{
      assert.ok(e.burst>0 && e.burst<=e.mag);
      assert.ok(elapsed>=at-1e-7 && elapsed<at+dt+1e-7);
      e.mag--;shots++;
      e.shotT=--e.burst ? .12 : .93;
      at+=e.shotT;
    };
    const step=()=>{
      dt=hz ? 1/hz : steps[index++%steps.length];
      elapsed+=dt;squad.tick(guard,dt);
    };
    while(shots<30 && elapsed<15) step();
    assert.equal(shots,30);
    assert.equal(guard.burst,0);
    guard.mag=30;mate.body.pos.x=0;
    for(let n=0;n<Math.ceil(1.3/(hz?1/hz:.02));n++) step();
    assert.equal(shots,30);
    mate.body.pos.x=3;
    at=elapsed+(hz?1/hz:steps[index%steps.length]);
    step();
    assert.equal(shots,31);
    assert.equal(guard.shotT,.12);
    for(let n=0;n<50 && shots<32;n++) step();
    assert.equal(shots,32);
  }
});

test('a teammate entering the line of fire interrupts a burst before consuming ammunition', () => {
  const {game,match,squad,guard,mate,rival}=signalRange();
  game.player=mate;
  match.follow=true;
  Object.assign(guard,{hp:100,maxHp:100,sinceHit:0,hpShow:0,flinch:0,senseT:1,shotT:0,
    react:0,mag:30,burst:2,reloadT:0,sees:true,target:rival,animate(){},reloadTick(){}});
  squad.move=()=>{};
  squad.shoot=e=>{ e.mag--; e.burst--; };
  squad.tick(guard,1/30);
  assert.equal(guard.mag,30);
  assert.equal(guard.burst,2);
  mate.body.pos.x=1;
  squad.tick(guard,1/30);
  assert.equal(guard.mag,29);
  assert.equal(guard.burst,1);
});

test('evacuation distance follows bends, stops at the ring, and respects its floor',()=>{
  const gate=new Vector3(3,2,-1);
  const p=(x,z,y=0)=>gate.clone().add(new Vector3(x,y,z));
  const distance=(a,...path)=>gateDistance(a,path,gate);
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' versus '+b);
  near(distance(p(4.03,0),gate),.03);
  near(distance(p(0,5),p(0,-5)),1);
  near(distance(p(6,8),p(0,8),gate),10);
  near(distance(p(-9,4),p(9,4)),9);
  near(distance(p(-9,3),p(9,3)),9-Math.sqrt(7));
  near(distance(p(0,0,5),p(0,0,-2)),4.15);
  near(distance(p(-6,0,2),p(6,0,-2)),Math.hypot(12,4)*(2-.85)/4);
  near(distance(p(0,0,.84)),0);
  assert.equal(distance(p(-6,0,2),p(6,0,2)),Infinity);
  assert.equal(distance(p(0,5),p(0,4.01)),Infinity);
  assert.equal(distance(p(0,4.2)),Infinity);
});

test('a campaign star depends on the last person inside and touchdown, not the display rate',()=>{
  const centre=new Vector3(),exit={position:centre,visible:true};
  for(const hz of [25,30,59.94,60,75,90,120,144,240]) for(const gap of [-.002,0,.002]) {
    for(const [cross,guest,land] of [[0,0,0],[.4,.7,0],[.9,.2,0],[.2,.4,.8]]) {
      const dt=1/hz,delay=Math.max(cross,guest,land)*dt;
      const body={pos:new Vector3(4+cross,0,0),onGround:!land};
      const person={active:true,follow:true,safe:false,pos:new Vector3(0,0,4+guest),move(){this.pos.z=3+guest;}};
      const op=Object.assign(Object.create(Rescue.prototype),{
        group:{visible:true},trail:{mesh:{}},path:[],exit,exits:[exit],atExit:true,nextGuide:5,
        count:1,people:[person],taken:new Set([0]),focus:exit,extraction:0,
        playerStart:new Vector3(),escortStart:new Vector3(),book:{finish(){}},
      });
      const g=op.game={player:{alive:true,body},mission:{seconds:90},manifest:{found:true},
        elapsed:89+gap-delay,finish:()=>op.finish()};
      let time=0;
      while(!op.result && time<1.1) {
        const start=op.beginStep();
        body.pos.x=3+cross;
        body.landed=!body.onGround ? 4 : 0;
        body.onGround=true;body.landAfter=land*dt;
        time+=dt;g.elapsed+=dt;
        op.update(dt,start);
        assert.equal(!!op.result,time>=1+delay-1e-7,[hz,gap,cross,guest,land,time].join('/'));
      }
      assert.ok(Math.abs(g.elapsed-90-gap)<1e-7);
      assert.equal(op.result.stars,gap>0 ? 2 : 3);
      assert.equal(op.result.seconds,gap>0 ? 91 : 90);
      assert.equal(missionSeconds(g.elapsed),op.result.seconds);
      assert.equal(op.snapshot().complete,true);
    }
  }
});

test('holding interact starts inside the radius and a release or jump breaks the hold',()=>{
  const relay={position:new Vector3()},body={pos:new Vector3(2.75,0,0),onGround:true};
  let pressed=true,uses=0;
  const op=Object.assign(Object.create(Rescue.prototype),{
    group:{visible:true},trail:{mesh:{}},path:[],focus:relay,relay,locked:true,
    exits:[],atExit:false,nextGuide:6,people:[],playerStart:new Vector3(),
    interact(pin){assert.equal(pin,relay);uses++;},
    game:{player:{alive:true,body},manifest:{},world:{lineClear:()=>true},input:{down:()=>pressed}},
  });
  const start=op.beginStep();
  body.pos.x=2.55;
  op.update(.04,start);
  assert.ok(Math.abs(op.hold-.02)<1e-7);
  pressed=false;op.update(.04);
  assert.equal(op.hold,0);
  pressed=true;op.update(.04);
  body.onGround=false;op.update(.04);
  assert.equal(op.hold,0);
  body.onGround=true;
  for(let i=0;i<16;i++) op.update(.04);
  assert.equal(uses,0);
  op.update(.04);
  assert.equal(uses,1);
});

test('the last escort is the one with the longest walk to the gate, not the furthest pin',()=>{
  const gate=new Vector3(),pilot={index:0,follow:true,pos:new Vector3(6,0,0),path:[gate]};
  const medic={index:1,follow:true,pos:new Vector3(0,0,5),path:[new Vector3(0,0,8),gate]};
  const op=Object.assign(Object.create(Rescue.prototype),{
    game:{translate:s=>s.split('.')[1]},people:[pilot,medic],exit:{position:gate},atExit:true,
  });
  assert.deepEqual(op.waitingFor(),{name:'2 · medic',range:'7 m'});
  medic.pos.copy(gate);pilot.pos.x=4.01;
  assert.deepEqual(op.waitingFor(),{name:'1 · pilot',range:'<1 m'});
  pilot.pos.x=4;
  assert.equal(op.waitingFor(),null);
  medic.pos.y=3;medic.path.length=0;
  assert.deepEqual(op.waitingFor(),{name:'2 · medic',range:'—'});
  medic.follow=false;
  assert.equal(op.waitingFor(),null);
});

test('escorts leave room when paths merge, without slowing a player or another floor',()=>{
  const world=new PhysicsWorld();
  for(const hz of [25,30,60,120,240]) {
    const dt=1/hz;
    const a={pos:new Vector3(0,0,.72),vel:new Vector3(1,0,-9.65),radius:.29};
    const b={pos:new Vector3(),vel:new Vector3(0,0,3),radius:.29};
    const before=b.vel.clone();
    leaveRoom(a,b,dt,world);
    assert.equal(a.vel.x,1);
    assert.ok(a.pos.z+a.vel.z*dt>=.605-1e-7);
    assert.ok(before.equals(b.vel));
    a.pos.y=2;
    a.vel.z=-9.65;
    assert.equal(leaveRoom(a,b,dt,world),false);
    assert.equal(a.vel.z,-9.65);
  }
});

test('a returning player can pass an escort without pushing them through a wall or off a ledge',()=>{
  for(const hz of [25,30,60,120,240]) for(const blocked of [-1,1]) {
    const w=new PhysicsWorld(),dt=1/hz;
    w.addBox(blocked<0?-.45:-4,-1,-8,4,0,8,{ground:true});
    if(blocked>0) w.addBox(.65,0,-8,4,2,8);
    const b={pos:new Vector3(),vel:new Vector3(),onGround:true,radius:.29,height:1.8,step:.55,snap:.48};
    const hero={pos:new Vector3(0,0,3),vel:new Vector3(0,0,-9),radius:.36};
    let nearest=10;
    for(let i=0;i<hz*.7;i++){
      hero.pos.addScaledVector(hero.vel,dt);
      b.vel.x=b.vel.z=0;
      stepAside(w,b,hero,false,dt,1.25);
      leaveRoom(b,hero,dt,w);
      w.moveBody(b,dt);
      nearest=Math.min(nearest,b.pos.distanceTo(hero.pos));
      assert.ok(b.onGround && w.bodyFree(b.pos.x,b.pos.y,b.pos.z,b.radius,b.height));
    }
    assert.ok(nearest>.65 && b.pos.x*blocked<0,'clearance '+nearest+' at '+hz+' Hz');
    assert.equal(hero.vel.z,-9);
  }
});

test('a sprinting player can double back between the market walls and two escorts',()=>{
  const world=new PhysicsWorld();
  world.addBox(-5,-1,-10,5,0,10,{ground:true});
  world.addBox(-5,0,-7,-.95,3,7);
  world.addBox(.95,0,-7,5,3,7);
  for(const hz of [25,30,60,144,240]) for(const offset of [-.18,0,.18]) {
    const dt=1/hz;
    const hero={alive:true,body:{pos:new Vector3(0,0,3.25),vel:new Vector3(0,0,-9),radius:.36}};
    const team=[0,-1.38].map(z=>({active:true,safe:false,body:{
      pos:new Vector3(offset,0,z),vel:new Vector3(),radius:.29,height:1.8,onGround:true,step:.55,snap:.48,
    }}));
    for(let i=0;i<hz*.8;i++) {
      hero.body.pos.addScaledVector(hero.body.vel,dt);
      for(const [rank,{body:b}] of team.entries()) {
        b.vel.set(0,0,hero.body.pos.z>b.pos.z?5:-5);
        stepAside(world,b,hero.body,false,dt,1.25+rank*1.3);
        spaceTeam(b,team,dt,world,hero);
        world.moveBody(b,dt);
        assert.ok(b.onGround && world.bodyFree(b.pos.x,b.pos.y,b.pos.z,.29,1.8));
        assert.ok(b.pos.distanceTo(hero.body.pos)>=.65,'blocked player at '+hz+' Hz');
      }
      assert.ok(team[0].body.pos.distanceTo(team[1].body.pos)>=.58);
    }
    assert.equal(hero.body.vel.z,-9);
  }
});

test('a guest by a pillar backs up only towards a gap with a walkable return',()=>{
  const hero={pos:new Vector3(0,0,1.25),vel:new Vector3(0,0,-2),radius:.36};
  for(const sealed of [false,true]) {
    const world=new PhysicsWorld();
    world.addBox(-4,-1,sealed?-.1:-4,4,0,4,{ground:true});
    world.addBox(-4,0,-3,-.5,3,3);
    world.addBox(.81,0,-.19,1.19,3,.19);
    const b={pos:new Vector3(),vel:new Vector3(),radius:.29,height:1.8,step:.55};
    stepAside(world,b,hero,false,1/30,1.25);
    assert.ok(Math.abs(b.vel.x)<1e-7);
    assert.equal(b.vel.z<0,!sealed);
  }
});

test('sliding along a wall cannot cancel the sidestep that kept two actors apart',()=>{
  const w=new PhysicsWorld();
  w.addBox(-8,-1,-8,8,0,8,{ground:true});
  w.addBox(-8,0,-5,8,3,-.987);
  const mate={pos:new Vector3(),radius:.34};
  for(const dt of [1/25,1/30,1/60,1/120,1/240]) {
    const b={pos:new Vector3(-.28,0,-.647),vel:new Vector3(3,0,-2),radius:.34,
      height:1.74,onGround:true,step:.55,snap:.45};
    leaveRoom(b,mate,dt,w);
    w.moveBody(b,dt);
    assert.ok(b.hitZ && b.pos.distanceTo(mate.pos)>=.68);
  }
});

test('airborne patrols keep shoulder clearance after a blast without cancelling vertical motion',()=>{
  const w=new PhysicsWorld();
  w.addBox(-10,-1,-10,10,0,10,{ground:true});
  const mate={alive:true,body:{pos:new Vector3(),vel:new Vector3(),radius:.34,height:1.74}};
  for(const hz of [25,30,60,144]) {
    const make=()=>({pos:new Vector3(.12,.5,.71),vel:new Vector3(1,-4,-11),radius:.34,height:1.74,
      onGround:false,step:.55,snap:.45,airStep:.2});
    const b=make();
    spaceTeam(b,[mate],1/hz,w);
    assert.equal(b.vel.y,-4);
    assert.ok(b.vel.x>0 && b.vel.z>-11);
    w.moveBody(b,1/hz);
    assert.ok(Math.hypot(b.pos.x,b.pos.z)>=.68);
    const upper=make();
    upper.pos.y=3;
    spaceTeam(upper,null,1/hz,w,null,[mate]);
    assert.deepEqual(upper.vel.toArray(),[1,-4,-11]);
    const hero=make();
    movePlayer(w,hero,1,-11,2,1/hz,[mate]);
    assert.equal(hero.vel.z,-11,'changed the player jump');
  }
});

test('a third runner waits for room between two stationary teammates',()=>{
  const w=new PhysicsWorld();
  const make=(x,z)=>({alive:true,body:{pos:new Vector3(x,0,z),vel:new Vector3(),onGround:true,radius:.34,height:1.74}});
  for(const hz of [25,30,60,120,240]) for(const direction of [1,-1]) {
    const a=make(-.65*direction,0),b=make(.65*direction,0),runner=make(.025,1.4);
    const team=[a,b,runner],body=runner.body;
    const step=()=>{
      body.vel.set(0,0,-3.7);
      spaceTeam(body,team,1/hz,w);
      body.pos.addScaledVector(body.vel,1/hz);
      assert.ok(body.pos.distanceTo(a.body.pos)>=.68 && body.pos.distanceTo(b.body.pos)>=.68);
    };
    for(let i=0;i<2*hz;i++) step();
    assert.ok(body.pos.z>0 && body.pos.z<.4);
    a.body.pos.x*=2;b.body.pos.x*=2;
    for(let i=0;i<hz;i++) step();
    assert.ok(body.pos.z< -2);
  }
});

test('near shots stay on the barrel projection and stop before the first impact',()=>{
  const w=new PhysicsWorld(),eye=new Vector3(0,1.5,0);
  const tip=new Vector3(.21,1.33,-1.2);
  const axis=tip.clone().sub(eye).normalize();
  const shoot=limit=>clipMuzzle(w,eye.x,eye.y,eye.z,tip.clone(),limit);
  const short=shoot(.51);
  assert.ok(Math.abs(short.distanceTo(eye)-.435)<1e-7);
  assert.ok(short.sub(eye).normalize().dot(axis)>.999999);
  assert.ok(shoot(4).equals(tip));
  assert.ok(shoot(.02).equals(eye));
  w.addBox(-1,0,-.47,1,3,-.46);
  const wall=shoot(3);
  assert.ok(wall.z>-.46 && wall.distanceTo(eye)<.43);
  assert.ok(shoot(.15).distanceTo(eye)<wall.distanceTo(eye));
  assert.equal(flashGain(0),0);
  assert.equal(flashGain(6),1);
  for(const d of [.075,.2,.7,1.8,2.99,3])
    assert.ok(Math.abs(flashGain(d)/d**1.8-1/3**1.8)<1e-7);
});

test('fire discipline checks height, distance, stance and team membership',()=>{
  const actor=(x,y,z)=>({alive:true,body:{pos:new Vector3(x,y,z),height:1.74,radius:.34}});
  const shooter=actor(0,0,0),front=actor(0,0,-5),other=actor(0,0,-9);
  const aim=new Vector3(0,1.6,-10);
  const blocked=()=>teammateBlocks([shooter,front],shooter,shooter.body.pos,1.6,aim);
  assert.ok(blocked());
  front.kneelK=1;
  assert.ok(!blocked());
  aim.y=1.04;
  assert.ok(blocked());
  front.alive=false;
  assert.ok(!blocked());
  front.alive=true;
  for(const xyz of [[0,0,-11],[0,0,1],[0,4,-5],[0,-4,-5],[.5,0,-5]]) {
    front.body.pos.set(...xyz);
    assert.ok(!blocked());
  }
  assert.ok(teammateBlocks([other],shooter,shooter.body.pos,1.6,aim));
});

test('signal wings close between bursts, slow for a shot and respect the order and walk distance',()=>{
  for(const hz of [25,30,60,144]) {
    const {game,match,squad,guard:e,mate,rival}=signalRange();
    game.player=mate;mate.body.pos.set(5,0,0);
    match.allies=[e];
    rival.body.pos.z=-23;
    match.point.z=-14;
    e.goal.copy(match.point);
    Object.assign(e,{group:{},stuckT:0,repathT:10,sees:true,target:rival,
      shotT:0,reloadT:0,react:.4,senseT:3,mag:30,burst:3,flinch:0,
      sinceHit:1,hp:100,maxHp:100,hpShow:0,animate(){},reloadTick(){}});
    Object.assign(e.body,{vel:new Vector3(),step:.55,airStep:.2,snap:.45});
    const move=()=>{
      e.body.pos.set(0,0,0);
      squad.move(e,1/hz);
      return +e.speedNow.toFixed(3);
    };
    e.path=[new Vector3(0,0,-9),new Vector3(12,0,-9),e.goal];
    assert.equal(move(),3.65,'long detour');
    e.path=[e.goal];
    e.slot=0;
    assert.equal(move(),3.65,'support');
    e.slot=1;e.yaw=Math.PI;
    assert.equal(move(),3.65,'backpedal');
    e.yaw=0;match.follow=true;
    assert.equal(move(),3.65,'regroup');
    match.follow=false;match.round.owner=e.team;
    assert.equal(move(),3.65,'reinforce');
    match.round.owner='away';
    e.dodge={goal:e.goal};
    assert.equal(move(),RETREAT_SPEED);
    e.dodge=null;
    assert.equal(move(),8,'attack');
    e.react=.195;
    assert.ok(Math.abs(move()-6.875)<.001,'smooth deceleration');
    e.react=.4;
    e.body.pos.set(0,0,0);
    const shots=[];
    squad.shoot=actor=>{
      shots.push(actor.speedNow);
      actor.shotT=--actor.burst>0 ? .12 : .65;
    };
    for(let i=0;i<hz;i++) {
      game.time+=1/hz;
      squad.tick(e,1/hz);
      if(shots.length && shots.length<3) assert.ok(e.speedNow<5.751,'held pace within burst');
    }
    assert.deepEqual(shots.map(v=>+v.toFixed(2)),[5.75,5.75,5.75]);
    assert.ok(e.rushing && e.speedNow>7.99,'resume after burst');
    match.follow=true;
    mate.body.pos.set(12,0,-15);
    e.shotT=0;
    squad.tick(e,1/hz);
    assert.ok(e.rushing);
    assert.equal(shots.length,3,'no sprinting shot on a long regroup');
    match.follow=false;e.aimK=.55;
    squad.tick(e,1/hz);
    assert.ok(!e.rushing);
    assert.equal(shots.length,3,'still raising the rifle');
    e.aimK=1;
    squad.tick(e,1/hz);
    assert.equal(shots.length,4,'resume when shouldered');
  }
});

test('two opposing signal routes can pass in a narrow aisle without crossing through each other',()=>{
  for(const hz of [25,30,60,120,240]) for(const width of [1.4,1.6,2,4]) {
    const {game,squad,guard,mate,rival}=signalRange(), w=game.world;
    w.addBox(-5,0,-6,-width/2,2,6);
    w.addBox(width/2,0,-6,5,2,6);
    game.player=rival;
    game.map={key:'pier',world:w,nav:{nodes:[]}};
    squad.match.round={leg:0};
    squad.away=[guard,mate];
    for(const [e,s] of [[guard,-1],[mate,1]]) {
      Object.assign(e,{team:'away',group:{},faction:'t',idx:s,stuckT:0,repathT:0});
      Object.assign(e.body,{vel:new Vector3(),step:.55,airStep:.2,snap:.45});
      e.body.pos.set(0,0,3*s);
      e.goal.set(0,0,-2*s);
    }
    for(let i=0;i<2*hz;i++) {
      game.time+=1/hz;
      for(const e of squad.away) {
        squad.move(e,1/hz);
        const {pos:p,radius,height}=e.body;
        assert.ok(w.bodyFree(p.x,p.y,p.z,radius,height));
      }
      assert.ok(guard.body.pos.distanceTo(mate.body.pos)>=.68);
    }
    assert.ok(guard.body.pos.z>1.4 && mate.body.pos.z< -1.4,'stalled at '+hz+' Hz in '+width+' m');
  }
});

test('opposing squads sidestep without interpenetrating, except during spawn protection',()=>{
  for(const hz of [25,30,60,120,240]) for(const width of [1.4,1.6,2,4]) for(const safe of [false,true]) {
    const {game,match,squad,guard,mate,rival}=signalRange(), w=game.world;
    w.addBox(-5,0,-6,-width/2,2,6);
    w.addBox(width/2,0,-6,5,2,6);
    game.player=mate;
    mate.body.pos.set(0,0,8);
    game.map={key:'pier',world:w,nav:{nodes:[]}};
    match.round={leg:0};match.allies=[guard];
    for(const [e,s] of [[guard,-1],[rival,1]]) {
      Object.assign(e,{group:{},faction:s<0?'ct':'t',idx:s,stuckT:0,repathT:0,sees:true});
      Object.assign(e.body,{vel:new Vector3(),step:.55,airStep:.2,snap:.45});
      e.body.pos.set(0,0,2*s);
      e.goal.set(0,0,-2*s);
    }
    guard.shield=safe?1:0;
    let min=Infinity;
    for(let i=0;i<2*hz;i++) {
      game.time+=1/hz;
      for(const actor of [guard,rival]) {
        squad.move(actor,1/hz);
        min=Math.min(min,guard.body.pos.distanceTo(rival.body.pos));
      }
    }
    assert.equal(min<.68,safe);
    assert.ok(guard.body.pos.z>1.4 && rival.body.pos.z< -1.4,'stalled at '+hz+' Hz in '+width+' m');
  }
});

test('ordered teammates cover opposite sides, keep their lane on a turn and queue at bottlenecks',()=>{
  for(const narrow of [false,true]) {
    const {game,match,squad,guard,mate:player,rival}=signalRange();
    game.player=player;game.map={world:game.world,nav:{nodes:[]}};
    player.body.pos.set(0,0,0);player.speed=0;
    match.follow=true;
    const other={...guard,slot:2,body:{...guard.body,pos:new Vector3()}};
    const allies=match.allies=[guard,other];
    squad.home=[player,...allies];squad.actors=allies;
    if(narrow) for(const x of [-1.1,.65]) game.world.addBox(x,0,-8,x+.45,3,8);
    let min=Infinity;
    for(const e of allies) {
      Object.assign(e,{group:{},passAt:0,stuckT:0,pass:null});
      Object.assign(e.body,{vel:new Vector3(),step:.55,airStep:.2,snap:.45});
      if(narrow) e.body.pos.set(0,0,e.slot===1?-2:2);
      else e.body.pos.set(e.slot===1?-1:1,0,2.4);
    }
    squad.changePoint();
    const step=()=>{
      game.time+=1/30;
      for(const e of allies) {
        squad.move(e,1/30);
        const {pos:q,radius,height}=e.body;
        min=Math.min(min,q.distanceTo(player.body.pos));
        assert.ok(game.world.bodyFree(q.x,q.y,q.z,radius,height));
      }
    };
    for(let i=0;i<60;i++) step();
    const [left,right]=allies.map(e=>e.body.pos);
    if(narrow) {
      assert.ok(left.z<0 && right.z>0,'hold the near side when the player blocks the path');
      player.body.pos.z=-5;
      for(let i=0;i<60;i++) step();
      assert.ok(left.z< -2 && right.z< -1,'follow once the player has moved');
    } else {
      assert.ok(left.x< -1 && right.x>1);
      assert.ok(allies.every(e=>!squad.blocked(e,rival) && atBeacon(e.body.pos,match.point)));
      const before=left.clone();
      player.yaw=.2;
      for(let i=0;i<20;i++) step();
      assert.equal(before.distanceTo(left),0,'a small aim correction should not move the squad');
      player.yaw=Math.PI;
      for(let i=0;i<60;i++) step();
      assert.ok(left.x< -1 && right.x>1 && left.z<0 && right.z<0);
      assert.ok(allies.every(e=>e.speedNow<.1));
    }
    assert.ok(min>.72,'do not pass through the player');
  }
});

test('settled defenders give a sustained player sightline room inside the beacon',()=>{
  for(const hz of [25,30,60,144]) for(const action of ['aim','fire','turn','left','narrow','wall','smoke',
      'over','far','move','knife','reload','idle','shield','throw','dead','danger','own shot']) {
    const {game:g,match:m,squad:s,guard:e,mate:hero,rival}=signalRange();
    const p=e.body.pos;
    g.player=hero;
    hero.body.pos.z=action==='far'?7:3;
    hero.alive=action!=='dead';
    hero.speed=action==='move'?5:0;
    g.camera=new PerspectiveCamera();
    g.camera.position.copy(hero.body.pos);g.camera.position.y=1.64;
    g.camera.lookAt(0,action==='over'?2.2:1.24,0);
    g.weapons={ads:action==='idle'||action==='fire'?0:1,current:action==='knife'?'knife':'ar',
      sinceShot:9,reloading:action==='reload'};
    m.allies=[e];
    Object.assign(e,{group:{},shiftAt:0,crossT:0,repathT:5,stuckT:0,path:[],faction:'ct',
      shield:action==='shield'?.3:0,throwT:action==='throw'?.3:0});
    Object.assign(e.body,{vel:new Vector3(),step:.55,airStep:.2,snap:.45});
    if(action==='wall')g.world.addBox(-3,0,1,3,3,1.02);
    if(action==='left'||action==='narrow')g.world.addBox(.65,0,-1,2,3,1);
    if(action==='narrow')g.world.addBox(-2,0,-1,-.65,3,1);
    if(action==='smoke')g.grenades.blocks=()=>true;
    if(action==='danger')e.dodge={goal:p.clone(),duck:true};
    if(action==='own shot') {
      // An ally with its own clear shot through a slot stays in the slot.
      e.target=rival;e.sees=true;e.sightShift=0;
      for(const x of [-3,.18])g.world.addBox(x,0,-2.6,x+2.82,3,-2.5);
    }
    const expect=['aim','fire','left'].includes(action);
    let moved=0;
    for(let j=1;j<=hz;j++) {
      const dt=1/hz;
      g.time+=dt;
      if(action==='fire')g.weapons.sinceShot=j/hz;
      if(action==='turn')g.camera.lookAt(j%Math.ceil(.125*hz)===0?2:0,1.24,0);
      s.move(e,dt);
      if(!moved && p.length()>.01) moved=j/hz;
      assert.ok(atBeacon(p,m.point) && g.world.bodyFree(p.x,p.y,p.z,e.body.radius,e.body.height));
    }
    if(expect) {
      assert.ok(moved>=.16 && moved<=.25 && Math.abs(p.x)>.6,action+' at '+hz);
      if(action==='left')assert.ok(p.x<0);
    } else {
      assert.equal(moved,0,action+' at '+hz);
      assert.equal(e.shiftAt,0,'did not use the shooting cooldown');
    }
  }
});

test('a close player at the rim never pushes a yielding teammate off the beacon',()=>{
  for(const hz of [25,60,144]) for(const gap of [.75,1.12,1.42,1.85]) {
    const {game:g,match:m,squad:s,guard:e,mate:hero}=signalRange();
    const p=e.body.pos;
    p.set(0,0,SIGNAL.radius-.0005);e.goal.copy(p);
    Object.assign(e,{group:{},shiftAt:0,crossT:0,repathT:2,stuckT:0,path:[],faction:'ct'});
    Object.assign(e.body,{vel:new Vector3(),step:.55,airStep:.2,snap:.45});
    m.allies=[e];g.player=hero;
    hero.body.radius=.36;hero.yaw=Math.PI;
    hero.body.pos.set(0,0,p.z-gap);
    g.camera=new PerspectiveCamera();
    g.camera.position.set(0,1.64,hero.body.pos.z);
    g.camera.lookAt(0,1.24,p.z);
    g.weapons={ads:1,current:'ar'};
    for(let i=1;i<=hz;i++) {
      g.time+=1/hz;
      s.move(e,1/hz);
      assert.ok(atBeacon(p,m.point) && e.body.onGround);
      assert.ok(p.distanceTo(hero.body.pos)>=e.body.radius+hero.body.radius);
      if(e.yielding) assert.equal(e.faceYaw,hero.yaw);
    }
    assert.ok(Math.abs(p.x)>.6);
  }
});

test('the last approach stays live until the defender actually enters the ring',()=>{
  for(const hz of [25,60,144]) for(const queued of [true,false]) for(const scout of [true,false])
    for(const gap of [.0005,.018,.175,.31,.54]) {
      const {game:g,match:m,squad:s,guard:e,mate:hero}=signalRange();
      g.player=hero;hero.body.pos.set(0,0,-7);
      const station=m.point.clone();
      if(scout) {m.scout=e;m.next=station;m.point=new Vector3(0,0,9);}
      const p=e.body.pos;
      e.goal.set(0,0,SIGNAL.radius-gap*.4);
      p.set(0,0,e.goal.z+gap);
      Object.assign(e,{group:{},shiftAt:0,crossT:0,repathT:2,stuckT:0,path:queued?[e.goal.clone()]:[],faction:'ct'});
      Object.assign(e.body,{vel:new Vector3(),step:.55,airStep:.2,snap:.45});
      m.allies=[e];
      assert.ok(!atBeacon(p,station));
      for(let j=0;j<Math.ceil(.18*hz);j++) {
        g.time+=1/hz;
        s.move(e,1/hz);
      }
      assert.ok(atBeacon(p,station),'stopped outside at '+gap+' m');
      assert.ok(e.body.onGround && p.distanceTo(e.goal)<gap);
    }
});

test('a stationary player at a junction cannot pin an advancing signal ally', () => {
  for (const narrow of [false,true]) {
    const {game,match,squad,guard,mate}=signalRange();
    game.player=mate;
    match.allies=[guard];
    if (narrow) for (const x of [-1.1,.65]) game.world.addBox(x,0,-10,x+.45,3,1);
    match.point.z=-10;
    guard.goal=match.point;
    guard.path=[{x:0,y:0,z:-2},guard.goal]; guard.repathT=10;
    guard.group={}; guard.stuckT=0;
    Object.assign(guard.body,{vel:new Vector3(),step:.55,airStep:.2,snap:.45});
    const p=guard.body.pos;
    let nearest=Infinity;
    for (let i=0;i<42;i++) {
      game.time+=1/30;
      squad.move(guard,1/30);
      nearest=Math.min(nearest,p.distanceTo(mate.body.pos));
      assert.ok(game.world.bodyFree(p.x,p.y,p.z,.34,1.74));
    }
    assert.ok(p.z<-4,'teammate stopped at the player');
    if (!narrow) assert.ok(nearest>.75,'ignored open space beside player');
  }
});

test('signal credit survives respawn without carrying damage into a new life', () => {
  const hero={}, make=(name,team)=>({name,team,faction:team==='home'?'ct':'t'});
  const a=make('A','home'), b=make('B','home'), c=make('C','away'), d=make('D','away'), e=make('E','away');
  const board=new SignalBoard(hero,[a,b],[c,d,e]);
  const row=actor=>board.rows.get(actor);
  board.hit(c,'A',16,1); board.hit(c,'A',7,4); board.hit(c,'B',19,4);
  assert.equal(board.down(c,'',7),hero);
  assert.equal(row(a).assists,1); assert.equal(row(b).assists,0);
  board.hit(c,'B',2,7.1);
  board.down(c,'',8);
  assert.equal(row(b).assists,0); assert.equal(row(a).assists,1);
  board.hit(c,'',20,8); board.down(c,'A',14.1);
  assert.equal(row(hero).assists,0);
  board.hit(hero,'C',22,8); board.down(hero,'D',10);
  assert.equal(row(c).assists,1); assert.equal(row(d).kills,1);
  board.down(c,'',15,true);
  assert.equal(row(c).deaths,4); assert.equal(row(hero).kills,2);
  board.hold('home',.25,p=>p!==b);
  board.hold('away',1,p=>p===c);
  assert.deepEqual([hero,a,b,c,d,e].map(p=>row(p).held),[.25,.25,0,1,0,0]);
});

test('smoke integrates only the visible line segment and combines overlapping clouds', () => {
  const c={x:2,cy:1,z:-3,r:5.8};
  const line=[2,1,-3,2,1,-3.8];
  assert.equal(smokeBlocks([c],...line),false);
  assert.equal(smokeBlocks([c,c],...line),true);
  assert.equal(smokeDepth(c,2,1,-3,2,1,-3),0);
  assert.equal(smokeDepth(c,2,1,3,2,1,7),0);
  assert.equal(smokeDepth(c,2,5,-13,2,5,7),0);
  assert.equal(smokeDepth({...c,r:0},...line),0);
  // Independent midpoint integration for oblique, tangent and clipped rays.
  for(let j=0;j<160;j++) {
    const x=6*Math.sin(j), y=1+3*Math.cos(j*.1), z=3*Math.cos(j*.25);
    const dx=8*Math.cos(j*.83), dy=Math.sin(j*5)*5, dz=-j/10;
    const a=[x,y,z], b=[x+dx,y+dy,z+dz];
    const depth=smokeDepth(c,...a,...b);
    assert.ok(Math.abs(smokeDepth(c,...b,...a)-depth)<1e-9);
    let sum=0;
    for(let i=0;i<1000;i++) {
      const k=(i+.5)/1000;
      const d2=(x+dx*k-c.x)**2+(1.6*(y+dy*k-c.cy))**2+(z+dz*k-c.z)**2;
      sum+=Math.max(0,1-d2/(c.r*c.r));
    }
    assert.ok(Math.abs(depth-1.32*sum*Math.hypot(dx,dy,dz)/1000)<.00005);
  }
});

test('smoke respects sealed corners, thin decks and the open space above a low obstacle',()=>{
  const smoke=new SmokeVolumes(new Scene());
  const c={x:-.12,y:.085,cy:2.385,z:-.12,r:5.8,age:4};
  const w=new PhysicsWorld();
  const fit=()=>smoke.update([c],'low',false,w);
  const along=(x,y)=>smokeDepth(c,x,y,-8,x,y,8);
  w.addBox(-20,-5,-20,20,0,20,{ground:true});
  w.addBox(-.01,0,-20,.01,12,20,{noRay:true});
  fit();
  const open=along(1,1.6);
  assert.ok(open>5 && !c.space && !smoke.masks.length);
  const wall=w.addBox(-.01,0,-20,.01,12,0);
  const turn=w.addBox(-20,0,-.01,0,12,.01);
  fit();
  assert.equal(along(1,1.6),0);
  assert.ok(along(-.5,1.6)>3);
  const initial=c.space, map=smoke.masks[0], version=map.version;
  c.r=5;
  c.age+=.1;
  smoke.update([c],'high',true,w);
  assert.equal(map.version,version);
  assert.equal(initial,c.space);
  const recorded={...c};
  c.r=5.8;
  wall.maxY=turn.maxY=.8;
  fit();
  assert.ok(along(1,1.6)>5);
  assert.equal(smokeDepth(recorded,1,1.6,-8,1,1.6,8),0);
  assert.notEqual(initial,c.space);
  assert.equal(smoke.masks[0],map);
  assert.equal(map.image.data,c.space.data);
  smoke.update([recorded],'med',true);
  assert.equal(map.image.data,initial.data);
  w.addBox(-20,2.6,-20,20,2.64,20);
  fit();
  assert.equal(along(1,3.2),0);
  assert.ok(along(1,1.6)>5);
  c.y=2.725;c.cy=c.y+2.3;
  fit();
  assert.equal(along(1,2.25),0);
  assert.ok(along(1,4)>5);
  let released=0;
  map.addEventListener('dispose',()=>released++);
  smoke.update([]);
  assert.equal(smoke.pool[0].visible,false);
  smoke.dispose();
  assert.equal(released,1);
});

test('tactical smoke follows eye height and a rolling source can reuse identical coverage',()=>{
  const smoke=new SmokeVolumes(new Scene()), w=new PhysicsWorld();
  w.addBox(-20,-3,-20,20,0,20,{ground:true});
  w.addBox(.2,0,-20,3.8,1.35,20);
  const c={x:-.6,y:.085,cy:2.385,z:0,r:5.8,age:5};
  smoke.update([c],'high',false,w);
  const first=c.space, version=smoke.masks[0].version;
  assert.equal(smokeDensity(c,2,1,0),0);
  assert.ok(smokeDensity(c,2,1.64,0)>.5);
  assert.ok(smokeDensity(c,-1,1,0)>.5);
  assert.equal(smokeDensity(c,-1,7,0),0);
  assert.equal(smokeDensity({...c,r:0},-.6,2.385,0),0);
  c.z=2;
  smoke.update([c],'med',false,w);
  assert.equal(first.z,0);
  assert.equal(c.space.z,2);
  assert.equal(first.data,c.space.data);
  assert.equal(smoke.masks[0].version,version);
  assert.ok(smokeDensity(c,-.6,2.385,2)>.99);
  smoke.dispose();
});

test('smoke flows around ramps and doorways and gives both observers the same visibility',()=>{
  const smoke=new SmokeVolumes(new Scene());
  const w=new PhysicsWorld();
  const c={x:-.8,y:.085,cy:2.385,z:0,r:5.8,age:3};
  w.addBox(-20,-3,-20,20,0,20,{ground:true});
  w.addBox(-.1,0,-20,.1,9,-.65);
  w.addBox(-.1,0,.65,.1,9,20);
  w.addRamp(.5,-8,5,8,0,0,4.5,0,1);
  smoke.update([c],'med',false,w);
  assert.ok(smokeBlocks([c],1,1.6,-5,1,1.6,5));
  assert.equal(smokeDepth(c,3.5,1,-4,3.5,1,4),0);
  assert.ok(smokeDepth(c,3.5,3.8,-4,3.5,3.8,4)>.5);
  for(let i=0;i<320;i++) {
    const a=[5*Math.cos(i*.24),1.5+i%3,7*Math.sin(i*.17)];
    const b=[-4*Math.sin(i*.1),1.6-i%2,-6*Math.cos(i*.32)];
    const depth=smokeDepth(c,...a,...b);
    assert.ok(depth>=0 && depth<=smokeDepth({...c,space:null},...a,...b)+1e-9);
    assert.ok(Math.abs(depth-smokeDepth(c,...b,...a))<1e-8);
  }
  smoke.dispose();
});

test('the stereo output curve leaves quiet cues alone and rounds off full-scale peaks',()=>{
  const curve=peakCurve(),mid=(curve.length-1)/2;
  assert.equal(curve[mid],0);
  for(let i=1;i<=mid;i++) {
    const level=2*i/mid,y=curve[mid+i];
    assert.equal(curve[mid-i],-y);
    assert.ok(y>=curve[mid+i-1] && y<=.981);
    assert.ok(y-curve[mid+i-1]<=2/mid+1e-7);
    if(level<=.84) assert.equal(y,level);
    if(level>=1) assert.ok(y<level && y>.94);
  }
});

test('radar step hints follow the availability of live audio without changing their preference',()=>{
  const ctx={state:'running'}, sound={ctx,ready:true,muted:false,background:false};
  const g={time:12,sound,player:{alive:true,body:{pos:new Vector3()}}};
  const steps=new FootstepCues(), origin=new Vector3(3,2,0);
  steps.mode='muted';
  const listen=()=>{
    steps.hear(g,origin,{dist:4,vol:.6});
    return steps.project(g,188,0).map(c=>c.level);
  };
  assert.ok(canPlayEffects(sound));
  assert.deepEqual(listen(),[]);
  for(const state of ['suspended','interrupted','closed']) {
    ctx.state=state;
    assert.equal(canPlayEffects(sound),false);
    assert.deepEqual(listen(),[1]);
    ctx.state='running';
    assert.deepEqual(steps.project(g,188,0),[]);
  }
  for(const blocked of [{muted:true},{background:true},{ready:false},{ctx:null}]) {
    const silent={...sound,...blocked};
    assert.equal(canPlayEffects(silent),false);
    g.sound=silent;
    assert.deepEqual(listen(),[1]);
    steps.mode='off';
    assert.deepEqual(listen(),[]);
    steps.mode='muted';
  }
  g.sound=sound;
  steps.mode='on';
  assert.deepEqual(listen(),[1]);
  assert.ok(canPlayEffects({...sound,ctx:{state:'suspended',startRendering(){}}}));
});

test('equipment bearings require a clear nearby sound and retain only a sector and floor',()=>{
  const cues=new FootstepCues(),sound={ctx:{state:'running'},ready:true,muted:true};
  const g={time:5,sound,player:{alive:true,body:{pos:new Vector3(1,3,2)}}};
  const point=new Vector3(6,5.2,2);
  cues.mode='muted';
  for(const kind of ['reload','pin']) {
    const hear=(values={},floor=4)=>cues.hear(g,point,{vol:.3,dist:16,lp:3200,...values},kind,floor);
    for(const mask of [{dist:16.01},{vol:.299},{lp:3199},{lp:undefined}])assert.equal(hear(mask),undefined);
    g.player.alive=false;
    assert.equal(hear(),undefined);
    g.player.alive=true;
    assert.deepEqual(hear(),{at:5,bearing:0,kind,level:0});
    assert.equal(hear({},5).level,1);
    assert.equal(hear({},.5).level,-1);
    for(let i=0;i<64;i++)hear();
    assert.equal(cues.cues.length,1);
    point.x=-6;
    assert.equal(cues.project(g,188,0)[0].x,320);
    point.x=6;
    sound.muted=false;
    assert.equal(cues.project(g,188,0).length,0);
    assert.equal(hear().kind,kind,'still recorded for a silent replay');
    assert.equal(cues.cues.length,0);
    sound.muted=true;
  }
});

test('recent pin pulls and reloads stay readable in a crowd and agree across seeks',()=>{
  const cues=new FootstepCues(),tape=new ReplayTape(),pos=new Vector3();
  const g={time:1,sound:{},player:{alive:true,body:{pos}}};
  cues.mode='on';tape.recording=true;
  const emit=(at,x,z,kind)=>{
    g.time=at;
    const cue=cues.hear(g,{x,y:0,z},{vol:.52,dist:6,lp:8800},kind);
    tape.footstep(cue,4);
  };
  const project=at=>{
    g.time=at;
    const live=cues.project(g,188,.7);
    assert.deepEqual(live,cues.review(tape.footsteps,at,4,188,.7,'radar'));
    return live.map(e=>e.kind);
  };
  emit(1,6,0,'pin');emit(1,0,6,'reload');emit(1,-6,0,'step');
  assert.deepEqual(project(1),['reload','pin']);
  emit(1.1,6,0,'step');emit(1.2,0,-6,'step');emit(1.3,6,0,'reload');
  assert.deepEqual(project(1.4),['reload','pin']);
  assert.deepEqual(project(1.5),['step','reload']);
  assert.deepEqual(project(1.92),['reload']);
  assert.deepEqual(project(2),[]);
  const back=t=>cues.review(tape.footsteps,t,4,188,0);
  assert.deepEqual(back(1.25).map(e=>[e.kind,e.x,e.y]),[['reload',188,330],['pin',330,188]]);
  assert.deepEqual(back(.99),[]);
  assert.deepEqual(cues.review(tape.footsteps,1.3,5,188,0),[]);
  assert.deepEqual(cues.cues,[]);
});

test('near misses preserve the original stereo side without displacing either equipment bearing',()=>{
  const steps=new FootstepCues(),tape=new ReplayTape();
  const g={time:2,sound:{ready:false},player:{alive:true,body:{pos:new Vector3()}}};
  tape.recording=true;steps.mode='muted';
  for(const pan of [0,.19,-.19,NaN]) assert.equal(steps.pass(g,pan),undefined);
  g.player.alive=false;
  assert.equal(steps.pass(g,-.7),undefined);
  g.player.alive=true;
  for(const [x,kind] of [[-4,'pin'],[4,'reload']]) {
    const cue=steps.hear(g,{x,y:0,z:0},{vol:.7,dist:4,lp:6000},kind);
    tape.footstep(cue,3);
  }
  // Two passes on the right reach the same step out of order.
  for(const [pan,lag] of [[.8,.01],[.6,.03],[-.7,.02]]) tape.footstep(steps.pass(g,pan,lag),3);
  assert.deepEqual(tape.footsteps.map(e=>e.at),[1.97,1.98,1.99,2,2]);
  const review=(time,life=3,yaw=0)=>steps.review(tape.footsteps,time,life,120,yaw);
  const sides=markers=>markers.filter(m=>m.kind==='whiz').map(m=>m.side);
  assert.equal(steps.cues.length,4);
  assert.deepEqual(sides(review(1.975)),[1]);
  assert.deepEqual(sides(review(1.965)),[]);
  assert.deepEqual(review(2).map(m=>m.kind),['reload','pin','whiz','whiz']);
  assert.deepEqual(review(2,4),[]);
  for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]) {
    const live=steps.project(g,188,yaw);
    assert.deepEqual(live,steps.review(tape.footsteps,2,3,188,yaw,'radar'));
    assert.deepEqual(sides(live),[-1,1]);
    assert.deepEqual(review(2,3,yaw).slice(2).map(m=>m.x),[85,155]);
  }
  assert.deepEqual(sides(review(2.34)),[1]);
  assert.deepEqual(sides(review(2.35)),[]);
  assert.deepEqual(sides(review(1.985)),[-1,1]);
  steps.reset();steps.mode='off';
  assert.equal(steps.pass(g,.7).side,1);
  assert.deepEqual(steps.project(g,188,0),[]);
  steps.mode='on';steps.pass(g,-.6);g.time=2.36;
  assert.deepEqual(steps.project(g,188,0),[]);
});

test('a pass stays on the heard side of the arrow and leaves close gunfire visible',()=>{
  for(const view of ['compact','radar']) for(const side of [-1,1]) {
    const steps=new FootstepCues(),events=[{kind:'whiz',side,at:2,life:4}];
    const draw=contacts=>{
      const markers=steps.review(events,2.1,4,188,1.8,view);
      steps.placePasses(markers,contacts);
      assert.equal(contacts.at(-1),markers[0]);
      return markers[0];
    };
    const center=draw([]);
    // Shots bracket the usual vertical lane. Make room at its outer edge.
    const shots=[0,-51,51].map(dy=>({x:center.x,y:188+dy,r:8}));
    const moved=draw(shots.slice());
    for(const p of shots) assert.ok(Math.hypot(moved.x-p.x,moved.y-p.y)>=p.r+moved.r);
    assert.ok((moved.x-center.x)*side>0 && Math.hypot(moved.x-188,moved.y-188)+moved.r<94);
    // Keep a clear slot for the rest of this burst even if the shot fades.
    assert.deepEqual(draw([]),moved);
    steps.placePasses([],[]);
    assert.deepEqual(draw([]),center);
    draw(shots.slice());steps.reset();
    assert.deepEqual(draw([]),center);
  }
});

test('replayed bearings are the last two audible sectors, independent of mute, seek and respawn',()=>{
  const steps=new FootstepCues(),tape=new ReplayTape();
  const g={time:2,sound:{ready:true,ctx:{state:'running'}},player:{alive:true,body:{pos:new Vector3()}}};
  const report=(x,y,z,vol=.6)=>{
    const cue=steps.hear(g,{x,y,z},{dist:Math.hypot(x,y,z),vol});
    if(cue) tape.footstep(cue,3);
    return cue;
  };
  tape.recording=true;
  steps.mode='muted';
  assert.equal(report(0,0,24),undefined);
  assert.equal(report(.05,2,0),undefined);
  assert.equal(report(2,0,0,.13),undefined);
  g.player.alive=false;
  assert.equal(report(2,0,0),undefined);
  g.player.alive=true;
  report(3,3,0);
  g.time=2.1;report(0,0,4);
  g.time=2.2;report(2,-3,0);
  g.time=2.3;report(0,0,-5);
  assert.equal(steps.cues.length,0);
  assert.equal(tape.footsteps.length,4);
  const project=(t,life=3)=>steps.review(tape.footsteps,t,life,120,Math.PI/2);
  assert.equal(project(2.3,4).length,0);
  assert.deepEqual(project(2.3).map(q=>q.level),[-1,0]);
  assert.deepEqual(project(2.15).map(q=>q.level),[1,0]);
  assert.deepEqual(project(1.99),[]);
  assert.equal(project(2)[0].y,194);
  assert.ok(Math.abs(project(2.9)[0].alpha-.4)<1e-6);
  assert.deepEqual(project(3),[]);
  assert.equal(steps.cues.length,0);
});

test('a clip retains active bearings at the opening but no future step or stale recording',()=>{
  const t=new ReplayTape();
  t.recording=true;
  t.frames=[{time:3},{time:4}];t.head=t.count=2;
  for(const at of [2.2,2.7,3,3.6,4.1]) t.footstep({at,bearing:4,level:1},0);
  const clip=t.clip(3,4);
  assert.deepEqual(clip.footsteps.map(c=>c.at),[2.7,3,3.6]);
  for(let i=0;i<2000;i++) t.footstep({at:5+i/40,bearing:0,level:0},1);
  assert.equal(t.footsteps.length,1024);
  t.clear(true);
  t.footstep({at:1,bearing:0,level:0},2);
  assert.equal(t.footsteps.length,0);
  assert.equal(clip.footsteps[0].at,2.7);
});

test('replay skips interrupted sounds and switches to a replacement audio context once',()=>{
  const log=[],view={position:new Vector3(),rotation:{y:0}};
  const sound={ready:true,ctx:{state:'running',id:'a'},playback(){
    const {id}=this.ctx;
    return {setListener(){},shot(n){log.push([id,n]);},master:{disconnect(){log.push([id,'cut']);}}};
  }};
  const sounds=[0,1,2,3,4].map(n=>({kind:'shot',local:true,time:n/10,value:n}));
  const audio=new ReplayAudio({sound},{sounds});
  const advance=t=>audio.advance(t,view,false);
  advance(0);
  sound.ctx={state:'running',id:'b'};
  advance(.1);
  sound.ctx.state='interrupted';
  advance(.2);
  advance(.3);
  sound.ctx.state='running';
  advance(.32);
  advance(.4);
  assert.deepEqual(log,[['a',0],['a','cut'],['b',1],['b','cut'],['b',4]]);
});

test('simultaneous volleys keep a second bearing without muting the next burst or changing radar gain',()=>{
  for(const [gap,floor] of [[.028,.02],[.03,.005]]) {
    const voices=new SpatialLimiter(gap,floor);
    const left=Object.freeze({vol:.3,pan:-.7}), right=Object.freeze({vol:.3,pan:.7});
    assert.ok(!voices.admit(0,{...left,vol:floor/2}));
    assert.ok(voices.admit(0,left));
    assert.ok(!voices.admit(gap/3,{vol:.34,pan:-.5}));
    assert.ok(voices.admit(gap/2,right));
    assert.ok(!voices.admit(gap*.75,{vol:1,pan:0}));
    assert.ok(voices.admit(gap,left));
    assert.ok(!voices.admit(gap*1.25,right));
    assert.ok(voices.admit(gap*1.5,right));
    assert.ok(voices.admit(1,{vol:floor,pan:-.7}));
    assert.ok(voices.admit(1,left),'near sound after a faint sound');
    assert.ok(!voices.admit(1,right),'two overlapping sounds at most');
    assert.ok(voices.admit(1+gap,right),'extra voice must not postpone the next group');
    voices.reset();
    assert.ok(voices.admit(0,left));
    assert.ok(voices.admit(0,right));
  }
});

test('noise bars fall back to quieter contacts once the louder cue expires',()=>{
  const meter=new NoiseMeter();
  meter.note(0,46);
  meter.note(.2,17);
  meter.note(.4,8);
  assert.deepEqual([.55,.56,.76,.96].map(t=>meter.level(t)),[3,2,1,0]);
  for(const radius of [10,7,8]) meter.note(1,radius);
  assert.equal(meter.level(1.5),2);
  meter.reset();
  assert.equal(meter.level(0),0);
  for(const [radius,level] of [[0,0],[6,1],[9.5,1],[10,2],[22,2],[23,3]]) {
    meter.note(0,radius);
    assert.equal(meter.level(0),level);
  }
});

test('patrols hear an impact at its contact height, softened by cover and stopped by a deck',()=>{
  assert.deepEqual(['metal','concrete','wood','wet','sand','snow'].map(impactRadius),[14,12,10,8,8,6]);
  const world=new PhysicsWorld(),a=new Acoustics(),p=new Vector3(),source=new Vector3(0,1.6,-7);
  const value=(mat,height=1.6)=>a.audibility(world,p,height,source,impactRadius(mat),'impact');
  assert.equal(value('metal'),.5);
  assert.ok(value('snow')<0);
  assert.ok(value('metal',1.2)<.5);
  const rail=world.addBox(-1,0,-3.1,1,2,-3);
  world.raycast(0,1,0,0,0,-1,10);
  assert.ok(value('metal')>0 && value('metal')<.2);
  world.addBox(-1,0,-5,1,2,-4,{mat:'wood'});
  assert.ok(value('metal')<0);
  const slab=world.addBox(-3,3,-2,3,3.6,2,{ground:true});
  source.set(0,3.6,1);
  assert.ok(value('metal')<0);
  source.y=slab.minY;
  assert.ok(value('metal')>0);
  assert.equal(world.hit.col,rail);
  assert.equal(world.hit.t,3);
});

test('patrols hear the sole through the strongest cover and keep the weapon hit intact',()=>{
  const world=new PhysicsWorld(), a=new Acoustics(), p=new Vector3(), step=new Vector3(0,0,-6);
  const value=(kind='step',radius=8,height=1.5)=>a.audibility(world,p,height,step,radius,kind);
  assert.equal(value(),.25);
  assert.ok(value('step',0)<0);
  const rail=world.addBox(-2,0,-2.1,2,2,-2);
  world.raycast(0,1,0,0,0,-1,10);
  const thin=value();
  world.addBox(-2,0,-3.6,2,2,-3,{mat:'wood'});
  const wood=value();
  world.addBox(-2,0,-5,2,.75,-4.5);
  assert.ok(thin<.25 && thin>wood && wood>0 && value()<0);
  assert.ok(value('thud')<0 && value('click')<0);
  assert.equal(value('blast'),.25);
  assert.equal(value('shot'),.25);
  assert.equal(world.hit.col,rail);
  assert.equal(world.hit.t,2);
  step.set(4,3,0);
  assert.ok(value('step',5)<0);
  assert.ok(value('step',6)>0);
});

test('beacon guards hear a foot below an overhead screen without tracking it through cover',()=>{
  const {game,squad,guard,rival}=signalRange(), q=rival.body.pos;
  q.z=-7;
  game.world.addBox(-1,1.1,-4,1,3,-3);
  squad.hear('away',q,8,'step');
  assert.ok(guard.listenUntil>game.time && Math.abs(guard.listenYaw)<1e-6);
  const first=guard.listenUntil;
  game.time+=.1;
  const low=game.world.addBox(-1,0,-4,1,.72,-3.7);
  guard.kneelK=1;
  q.x=.5;
  squad.hear('away',q,8,'step');
  assert.equal(guard.listenUntil,first);
  assert.ok(Math.abs(guard.listenYaw)<1e-6 && !guard.target && !guard.sees);
  low.noRay=true;
  squad.hear('away',q,8,'step');
  assert.ok(guard.listenUntil>first && guard.listenYaw<0 && !guard.target);
  q.x=3;
  squad.hear('home',q,20,'step');
  assert.ok(guard.listenYaw>-.1);
});

test('spatial sound respects floors, muzzle height and cover without replacing the shot hit', () => {
  const w=new PhysicsWorld(), sound=new Acoustics(), ears={x:0,y:1.5,z:0,yaw:0};
  const floor=w.addBox(-20,-1,-20,20,0,20,{ground:true});
  w.raycast(0,1,0,0,-1,0,5);
  const sample=(x,y,z,lift=0)=>sound.sample(w,ears,{x,y,z},16,lift);
  const front=sample(0,1.5,-10), back=sample(0,1.5,10);
  assert.ok(front.lp>back.lp && front.vol>back.vol);
  assert.ok(sample(-10,1.5,0).pan<-.8 && sample(10,1.5,0).pan>.8);
  const wall=w.addBox(-3,0,-6,3,1,-5,{mat:'wood'});
  assert.ok(sample(0,.12,-10).cover>0);
  assert.equal(sample(0,0,-10,1.35).cover,0);
  wall.maxY=3;
  const wood=sample(0,1.5,-10);
  wall.mat='concrete';
  const concrete=sample(0,1.5,-10);
  wall.maxZ=-5.9;
  const sheet=sample(0,1.5,-10);
  assert.ok(front.vol>sheet.vol && sheet.vol>wood.vol && wood.vol>concrete.vol);
  assert.ok(front.lp>sheet.lp && sheet.lp>wood.lp && wood.lp>concrete.lp);
  const above=sample(0,7,0);
  w.addBox(-4,4,-4,4,4.5,4);
  const overhead=sample(0,7,0);
  assert.ok(overhead.lp<above.lp && overhead.vol<above.vol && overhead.pan===0);
  assert.equal(w.hit.col,floor); assert.equal(w.hit.t,1);
  assert.equal(sound.step(w,ears,{x:50,y:0,z:0},1).vol,0);
  assert.equal(sound.sample(w,ears,null).vol,1);
});

test('a shot reflects from the specular point on a clear wall with a path delay and a material-specific tone',()=>{
  const w=new PhysicsWorld(),ear={x:0,y:1.6,z:0,yaw:0},source={x:0,y:1.6,z:-4};
  w.addBox(-30,-1,-30,30,0,30,{ground:true});
  assert.deepEqual(shotReflections(w,ear,source),[]);
  const wall=w.addBox(3,0,-6,3.3,4,2);
  w.raycast(0,1.6,0,1,0,0,5);
  const before={...w.hit};
  const [metal]=shotReflections(w,ear,source);
  assert.deepEqual(metal.point,{x:3,y:1.6,z:-2});
  assert.ok(Math.abs(metal.delay-(Math.hypot(6,4)-4)/343)<1e-9);
  assert.ok(metal.pan>.6);
  ear.yaw=Math.PI;
  wall.mat='concrete';
  const [stone]=shotReflections(w,ear,source);
  wall.mat='wood';
  const [wood]=shotReflections(w,ear,source);
  assert.ok(stone.pan<-.6 && stone.delay===metal.delay && wood.delay===stone.delay);
  assert.ok(metal.gain>stone.gain && stone.gain>wood.gain);
  assert.ok(metal.cutoff>stone.cutoff && stone.cutoff>wood.cutoff);
  assert.deepEqual({...w.hit},before);
  assert.equal(w.hit.col,wall);
  wall.noRay=true;
  assert.deepEqual(shotReflections(w,ear,source),[]);
});

test('either leg can block a shot reflection, with no extra taps for duplicate panels or thin rails',()=>{
  const ear={x:0,y:1.6,z:0,yaw:0},muzzle={x:0,y:1.6,z:-4};
  const w=new PhysicsWorld();
  w.addBox(3,0,-6,3.3,4,2);
  w.addBox(3,0,-6,3.3,4,2);
  w.addBox(-2,1.5,-6,-1.92,1.7,2);
  assert.equal(shotReflections(w,ear,muzzle).length,1);
  for(const z of [-1,-3]) {
    const stop=w.addBox(1.4,1.3,z-.2,1.6,1.9,z+.2);
    assert.equal(shotReflections(w,ear,muzzle).length,0);
    stop.noRay=true;
  }
  const roof=w.addBox(-4,3,-6,4,3.25,2);
  w.addBox(-5,0,-6,-4.7,5,2);
  const local=shotReflections(w,ear,muzzle);
  assert.equal(local.length,2);
  assert.ok(local.some(tap=>tap.wall===roof));
  assert.equal(shotReflections(w,ear,muzzle,true).length,1);
  assert.equal(shotReflections(w,ear,{...muzzle,z:-25},true).length,0);
  assert.equal(shotReflections(null,ear,muzzle).length,0);
});

test('sound uses the strongest cover in either direction without changing the nearest bullet hit',()=>{
  const w=new PhysicsWorld(), a=new Acoustics();
  const near={x:0,y:1.5,z:0,yaw:0}, far={...near,z:-10,yaw:Math.PI};
  const check=(expected,x=0)=>{
    const f=a.sample(w,{...near,x},{...far,x});
    const r=a.sample(w,{...far,x},{...near,x});
    assert.deepEqual([f.cover,r.cover],[expected,expected]);
    assert.ok(Math.abs(f.vol-r.vol)<1e-8 && Math.abs(f.lp-r.lp)<1e-8);
  };
  w.addBox(-3,0,-6,3,3,-5,{noRay:true});
  const rail=w.addBox(-2,1,-2.1,2,2,-2);
  const other=w.addBox(-2,1,-8,2,2,-7.9);
  check(.43);
  w.addBox(-2,0,-4,2,3,-3,{mat:'wood'});
  check(.64);
  const left=w.addBox(-2,0,-7,-.5,3,-6,{mat:'concrete'});
  w.addBox(.5,0,-7,2,3,-6,{mat:'concrete'});
  assert.equal(w.raycast(-1,1.5,0,0,0,-1,10),2);
  check(1,-1);check(1,1);check(.64);check(0,2.5);
  assert.equal(w.hit.col,rail);assert.equal(w.hit.t,2);
  assert.equal(w.raycast(-1,1.5,-10,0,0,1,10),2);
  assert.equal(w.hit.col,other);
  left.noRay=true;check(.64,-1);
  const corner=new PhysicsWorld();
  corner.addBox(0,0,-5,1,3,-4);
  const u={...near,x:-5}, v={...far,x:5};
  assert.equal(a.sample(corner,u,v).cover,0);
  assert.equal(a.sample(corner,v,u).cover,0);
});

test('smoke preparation is lazy and cannot hide a cloud that appears before idle time',()=>{
  const idle=globalThis.requestIdleCallback, queue=[];
  globalThis.requestIdleCallback=cb=>queue.push(cb);
  try {
    const scene=new Scene(), camera=new PerspectiveCamera(), calls=[];
    let lost=false;
    const renderer={
      getContext:()=>({isContextLost:()=>lost}),
      compile:(...args)=>calls.push(args),
      initTexture:t=>calls.push(t),
    };
    const s=new SmokeVolumes(scene);
    const request=()=>s.prepare(renderer,camera,'low');
    request();request();
    assert.equal(s.noise,undefined);
    assert.equal(queue.length,1);
    lost=true;queue.shift()();
    assert.equal(s.pool.length,0);
    lost=false;request();queue.shift()();
    const first=s.pool[0];
    assert.ok(!first.visible && first.parent===scene);
    assert.deepEqual(calls[0],[first,camera,scene]);
    assert.equal(calls[1],s.noise);
    const clouds=[{x:1,cy:2,z:3,r:1,age:.8}];
    s.update(clouds,'high',false);
    assert.equal(s.pool[0],first);
    assert.ok(first.visible && first.material.uniforms.layers.value===14);
    request();assert.equal(queue.length,0);
    const race=new SmokeVolumes(scene);
    race.prepare(renderer,camera,'low');
    race.update(clouds,'med',false);
    queue.shift()();
    assert.ok(race.pool[0].visible && race.pool[0].material.uniforms.layers.value===10);
    assert.equal(calls.length,2);
  } finally {
    if(idle) globalThis.requestIdleCallback=idle;
    else delete globalThis.requestIdleCallback;
  }
});

test('crossfire cues group bursts across the bearing seam, retain other directions, and seek both ways',()=>{
  const hit=(time,bearing,level=0)=>({kind:'hurt',time,bearing,level});
  const events=[hit(1.2,1),hit(2,0),hit(2.04,Math.PI-.03,-1),hit(2.05,-1.57)];
  for(let i=0;i<8;i++) events.push(hit(2.1+i*.02,-Math.PI+i*.02,1));
  events.push({kind:'line',time:2.32,bearing:1.6},hit(2.33,null),hit(2.5,1.57));
  const arcs=recentDamage(events,2.4);
  assert.deepEqual(arcs.map(e=>e.time),[events[11].time,2.05,2]);
  assert.equal(arcs[0].level,1);
  assert.deepEqual(recentDamage(events,2.5,arcs).map(e=>e.bearing),[1.57,events[11].bearing,-1.57,0]);
  assert.equal(recentDamage(events,2.04,arcs)[0].level,-1);
  assert.deepEqual(recentDamage(events,4,arcs),[]);
  assert.deepEqual(recentDamage(events,1.1,arcs),[]);
});

test('blast exposure follows stance, corners, floors and the actual point of detonation',()=>{
  const world=new PhysicsWorld(),body={pos:new Vector3(),radius:.36,height:1.8};
  const from=(x=0,y=.11,z=-4,k=0)=>blastExposure(world,x,y,z,body,k);
  assert.equal(from(),1);
  const wall=world.addBox(-3,0,-1.05,3,.95,-.8);
  assert.ok(from()>0 && from()<1);
  body.height=1.74;
  assert.equal(from(0,.11,-4,1),0);
  body.height=1.15;
  assert.equal(from(),0);
  body.height=1.8;
  wall.maxY=3;
  assert.equal(from(),0);
  wall.maxX=.03;
  assert.equal(from(),1/8);
  wall.noRay=true;
  world.addBox(-5,2,-5,5,2.25,5);
  assert.equal(from(0,2.36,0),0);
  body.pos.y=2.25;
  assert.equal(from(0,1.9,0),0);
  assert.equal(from(0,2.36,-4),1);
});

function patrolBlast() {
  const world=new PhysicsWorld();
  world.addBox(-36,-1,-36,36,0,36,{ground:true});
  const body={radius:.34,height:1.74,pos:new Vector3(),vel:new Vector3()};
  const threat={px:0,py:.1,pz:-4,fuse:1.45};
  const e={game:{world},ai:{list:[]},alive:true,body,threat,dangers:[{source:threat,wait:0}],kneelK:0};
  e.ai.list.push(e);
  return {world,e,body,threat};
}

test('patrols kneel behind low cover and respect a short fuse after the danger moves',()=>{
  const {world,e,threat,body}=patrolBlast();
  world.addBox(-5,0,-1.05,5,.95,-.8);
  e.escape=planEscape(e,6.3);
  assert.ok(e.escape.duck && e.escape.goal.equals(body.pos));
  e.moveX=e.moveZ=0;
  escapeStep(e,1/30);
  assert.ok(e.kneel && !e.moveX && !e.moveZ);
  assert.ok(blastRisk(world,body,e.escape.th,0)>0);
  assert.equal(blastRisk(world,body,e.escape.th,1),0);
  threat.pz=4;
  threat.fuse=.19;
  const late=planEscape(e,6.3);
  assert.ok(late.goal.distanceTo(body.pos)<.45,'unreachable cover with a short fuse');
});

test('a sprint needs room after the fuse and cannot take a guard off a suspended deck',()=>{
  const {world,e,threat,body}=patrolBlast();
  world.addBox(-5,4,-5,5,4.5,5);
  body.pos.y=4.5;
  threat.py=4.6;
  threat.fuse=1;
  e.guard=true;
  e.ai.roofOk=(x,z)=>Math.max(Math.abs(x),Math.abs(z))<4.55;
  for(const speed of [4.2,6.3]) {
    const plan=planEscape(e,speed);
    assert.equal(plan.goal.y,4.5);
    assert.ok(plan.goal.z>1.5 && world.walkableLink(body.pos,plan.goal,body.radius,body.height));
    if(plan.run) {
      const coast=speed/(2*PATROL_BRAKE);
      assert.ok(e.ai.roofOk(plan.goal.x+plan.run.vx*coast,plan.goal.z+plan.run.vz*coast));
    }
  }
});

test('patrols respond to observed fuses individually and avoid a second overlapping blast',()=>{
  const {e,threat}=patrolBlast();
  const other={px:0,py:.1,pz:4,fuse:1.3};
  e.state='patrol';
  e.dangers=[{source:threat,wait:.2},{source:other,wait:.4}];
  e.startEvade=()=>{e.state='evade';e.escape=planEscape(e,6.3);};
  reactToBlasts(e,.19);
  assert.equal(e.state,'patrol');
  reactToBlasts(e,.02);
  assert.equal(e.threat,threat);
  assert.ok(e.escape.goal.z>4);
  reactToBlasts(e,.21);
  assert.equal(e.threat,other);
  assert.ok(Math.abs(e.escape.goal.x)>4 && Math.abs(e.escape.goal.z)<3);
  other.dead=true;
  reactToBlasts(e,.01);
  assert.equal(e.threat,threat);
  assert.equal(e.dangers.length,1);
});

test('retreat traffic distinguishes converging paths from diverging walks and other floors',()=>{
  const {e}=patrolBlast();
  const spot=new Vector3(0,0,4);
  const mate={alive:true,body:{pos:new Vector3(-2,0,2)},escape:{goal:new Vector3(2,0,2)}};
  e.ai.list.push(mate);
  assert.ok(dodgeTraffic(e,e.ai.list,spot)>0);
  mate.escape.goal.x=-4;
  assert.equal(dodgeTraffic(e,e.ai.list,spot),0);
  mate.escape.goal.set(0,0,4);
  assert.ok(dodgeTraffic(e,e.ai.list,spot)>0);
  mate.escape.goal.y=mate.body.pos.y=4;
  assert.equal(dodgeTraffic(e,e.ai.list,spot),0);
});

test('a patrol keeps a marginal blast within reach of either stance at its old mark',()=>{
  const mark=new Vector3(3,4,-2),p={standH:1.8,crouchH:1.15};
  const blast=(dx,dy,dz=0)=>fragInRange(new Vector3(3+dx,4+dy,-2+dz),mark,p);
  const r=BLAST.frag.radius;
  assert.equal(blast(0,.9,r),false);
  assert.equal(blast(r-.0001,.9),true);
  assert.equal(blast(r-.01,0),false);
  assert.equal(blast(0,1.1+r),true);
  assert.equal(blast(0,1.12+r),false);
  assert.equal(blast(0,.72-r),true);
  assert.equal(blast(0,.7-r),false);
  assert.equal(blast(6,-1,4),true);
  assert.equal(blast(-18,0,2),false);
  assert.deepEqual(mark.toArray(),[3,4,-2]);
});

test('patrol safety and knockback respect posture, solid cover and the actor blast radius',()=>{
  const world=new PhysicsWorld(),body={pos:new Vector3(),radius:.34,height:1.74};
  const actor={alive:true,shield:0,kneelK:0,body};
  const hit=(y=.11,z=-4)=>actorBlast(world,0,y,z,actor,BLAST.frag.actorRadius);
  assert.equal(hit(1,-BLAST.frag.actorRadius),null);
  assert.equal(hit(1,-BLAST.frag.actorRadius+.01).exposure,1);
  const wall=world.addBox(-3,0,-1.05,3,.95,-.8);
  const open=hit();
  assert.equal(open.exposure,blastExposure(world,0,.11,-4,body));
  assert.ok(open.exposure>0 && open.exposure<1 && open.dy===.89);
  actor.kneelK=1;
  assert.equal(hit(),null);
  wall.noRay=true;
  assert.ok(Math.abs(hit().dy-.63)<1e-6);
  actor.shield=.1;
  assert.equal(hit(),null);
  actor.shield=0;actor.alive=false;
  assert.equal(hit(),null);
});

test('sparks sweep thin faces at all frame rates and keep the weapon hit intact',()=>{
  const w=new PhysicsWorld();
  w.addBox(-.02,0,-5,0,6,5);
  w.addBox(-8,3,-8,8,3.03,8);
  w.hit.t=7;
  for(const hz of [20,25,30,60,90,120,144,240]) {
    const p=new Float32Array([.08,3.5,0]),v=new Float32Array([-26,0,0]);
    for(let i=0;i<hz;i++) {
      moveSpark(w,p,v,0,16,1/hz);
      if(i===0) assert.ok(Math.abs(v[0]-9.1)<.001,'first bounce retains 35% of normal speed');
      assert.ok(p[0]>0 && p[1]>3.03 && v[0]>=0,hz+' Hz at '+i);
    }
  }
  // The unrounded endpoint is just above the deck. In the Float32
  // buffer it would lie inside, skipping the downward collision forever.
  const pos=new Float32Array([2,3.030578,0]);
  const vel=new Float32Array([0,(3.03000002-pos[1])*60+8/60,0]);
  moveSpark(w,pos,vel,0,16,1/60);
  assert.ok(pos[1]>3.03 && vel[1]>0);
  assert.equal(w.hit.t,7);
});

test('fire and smoke start inside the room and slide along ceilings and ramps',()=>{
  const w=new PhysicsWorld(),source=new Vector3(.5,1.9,0);
  const roof=w.addBox(-10,2,-10,10,2.02,10);
  w.addBox(-.02,0,-5,0,2,5);
  const point=new Vector3(-2,2.6,1);
  placePuff(w,source,point);
  assert.ok(point.x>0 && point.y<2);
  assert.ok(riseFrom(w,source,.6)<2);
  const smoke={vx:-1,vy:2,vz:1},z=point.z;
  for(let i=0;i<60;i++) {
    smoke.vy+=.01;
    movePuff(w,point,smoke,1/60);
    assert.ok(point.y<2 && point.x>0);
  }
  assert.ok(point.z>z+.95);
  roof.noRay=true;
  assert.equal(riseFrom(w,source,.6),2.5);
  const ramp=w.addRamp(1,-2,5,2,0,0,2,0,1);
  const p=new Float32Array([2,.55,0]),v=new Float32Array([4,-8,0]);
  moveSpark(w,p,v,0,16,.04);
  assert.ok(p[1]>w.hAt(ramp,p[0],p[2]) && v[1]>0 && v[0]<0);
});

test('a gun flash is visible only from the clear side of cover, with smoke and motion attenuation',()=>{
  const w=new PhysicsWorld(),eye=new Vector3(0,1.5,0),origin=new Vector3(0,1.5,-6);
  const slots=[{light:new PointLight()}];
  const sample=(clouds=[],still=false,length=8,age=.02)=>{
    clearLights(slots);
    const opacity=lightMuzzle(slots,w,eye,clouds,still,origin,0xff9864,length,age);
    return {opacity,power:slots[0].light.intensity};
  };
  const open=sample(),dim=sample([],true),near=sample([],false,.4);
  assert.ok(open.opacity>.8 && open.power>90);
  assert.ok(dim.opacity<open.opacity*.5 && dim.power<open.power*.2);
  assert.ok(near.power>0 && near.power<open.power*.05);
  const cloud={x:0,cy:1.5,z:-3,r:1};
  const single=sample([cloud]),double=sample([cloud,cloud]);
  assert.ok(single.power<open.power*.1 && single.opacity>double.opacity && double.power<single.power);
  assert.deepEqual(sample([],false,8,.08),{opacity:0,power:0});
  const wall=w.addBox(-1,0,-3.01,1,3,-3);
  Object.assign(w.hit,{t:3,nx:1,ny:0,nz:0,col:wall});
  const saved={...w.hit};
  assert.deepEqual(sample(),{opacity:0,power:0});
  assert.deepEqual({...w.hit},saved);
  eye.x=2.1;
  assert.deepEqual(sample(),open,'the camera can clear the corner');
  wall.noRay=true;
  eye.set(0,1.5,-5.8);
  assert.ok(sample().power<.1*open.power,'a gun passing close to the camera');
  w.addBox(-1,1,-6.01,1,2,-5.99);
  assert.equal(sample().power,0,'embedded tip');
  slots[0].light.visible=false;
  origin.z=-5;
  const low=sample();
  assert.ok(low.opacity>0 && !low.power,'halo only on low quality');
});

test('crossfire shares two lights and cannot evict a visible explosion',()=>{
  const w=new PhysicsWorld(),eye=new Vector3(0,1.5,0);
  const slots=[{light:new PointLight()},{light:new PointLight()}];
  const gun=z=>lightMuzzle(slots,w,eye,[],false,new Vector3(0,1.5,z),0x8edfff,8,.01);
  const blast={x:1,y:.1,z:-1};
  const positions=()=>slots.map(s=>s.light.position.z).sort((a,b)=>a-b);
  for(const order of [[-10,-6,-3],[-3,-6,-10]]) {
    clearLights(slots);
    for(const z of order) gun(z);
    assert.deepEqual(positions(),[-6,-3]);
    lightBlast(slots,blast,.7,1,.1);
    gun(-8);
    assert.deepEqual(positions(),[-3,-1]);
    assert.ok(slots.some(s=>s.burst===blast && s.light.intensity>3000));
    clearLights(slots);
    assert.ok(slots.every(s=>!s.t && !s.burst && !s.light.intensity));
  }
});

test('blast glow respects camera distance, reduced motion, cover and smoke without changing exposure',()=>{
  const w=new PhysicsWorld(),eye=new Vector3(0,1.6,0);
  const body={pos:new Vector3(),radius:.36,height:1.8};
  const origin={x:0,y:.1,z:-8};
  const gain=(still=false,clouds=[])=>blastGlow(w,eye,origin,clouds,still);
  assert.equal(gain(),1);
  assert.ok(gain(true)>0 && gain(true)<.15);
  origin.z=-2;
  assert.ok(gain()>0 && gain()<.6);
  const cloud={x:0,cy:1,z:-1,r:2};
  assert.ok(gain(false,[cloud])<gain()*.2);
  assert.ok(gain(true,[cloud,cloud])<gain(true,[cloud]));
  assert.equal(blastExposure(w,origin.x,origin.y,origin.z,body),1);
  w.addBox(-2,0,-1.1,2,3,-1);
  assert.equal(gain(),0);
  assert.equal(gain(true),0);
  eye.z=-1.5;
  assert.ok(gain()>0,'a camera on the other side can see the detonation');
});

test('blast flash falls off across the view and warnings distinguish stable cover from a bounce',()=>{
  const eye=new Vector3(0,1.64,0),forward=new Vector3(0,0,-1);
  const flash=(x,y,z)=>blastFlash(eye,forward,x,y,z);
  assert.ok(flash(0,1.64,-4)>flash(4,1.64,0));
  assert.equal(flash(0,1.64,4),0);
  assert.equal(flash(0,1.64,-16),0);
  assert.equal(flash(0,1.64,0),.75);
  const w=new PhysicsWorld(),body={pos:new Vector3(),radius:.36,height:1.8};
  const gr={type:'frag',x:0,y:.11,z:-4,fuse:.25,rest:true};
  const drum={x:0,y:.45,z:-2,fuse:.71,col:w.addBox(-.3,0,-2.3,.3,.9,-1.7)};
  const warnings=(frags,drums)=>blastWarnings(frags,drums,eye,0,124,1,w,body);
  assert.equal(warnings([],[drum])[0].covered,false);
  w.addBox(-2,0,-3.1,2,3,-3);
  assert.equal(warnings([gr],[])[0].covered,true);
  assert.equal(warnings([{...gr,rest:false}],[])[0].covered,false);
  const [merged]=warnings([gr],[drum]);
  assert.ok(merged.drum && !merged.covered && merged.count===2);
  w.addBox(-2,0,-1.2,2,3,-1);
  assert.equal(warnings([],[drum])[0].covered,true);
});

test('blast warnings merge adjacent bearings, preserve urgency, and count only live hazards',()=>{
  const eye={x:0,y:1,z:0};
  const frag=(x,z,fuse)=>({type:'frag',x,y:1,z,fuse});
  const a=frag(-.1,4,1), b=frag(.1,3,.5), behind=frag(0,12.5,.2);
  const inactive=[{...a,done:true},{...a,dead:true},{...a,type:'smoke'},frag(0,14,.1)];
  const list=blastWarnings([a,b,behind,...inactive],[frag(3,0,.8),frag(0,-7,0)],eye,.56,124);
  assert.equal(list.length,2);
  assert.equal(list[0].count,3);
  assert.equal(list[0].fuse,.5);
  assert.equal(list[0].angle,Math.atan2(.1,-3)+.56);
  assert.equal(list[1].drum,true);
  assert.equal(list[1].count,1);
  assert.equal(blastWarnings([frag(0,-5,2),frag(3,-4,2)],[],eye,0,124).length,2);
  assert.equal(blastWarnings([frag(0,-5,2),frag(3,-4,2)],[],eye,0,60).length,1);
  const ranked=blastWarnings([a,frag(0,-3,.1),frag(6,0,2.7),frag(-3,0,1.1)],[],eye,1,120);
  assert.deepEqual(ranked.map(s=>s.fuse),[.1,1,1.1]);
});

test('equal fuses keep their order through Float32 playback and the three-warning limit',()=>{
  const eye={x:-3.3,y:1.64,z:-17.6};
  const items=[[0,5],[5,0],[-3,-4],[0,-5]].map(([x,z])=>
    ({type:'frag',x:eye.x+x,y:.15,z:eye.z+z,fuse:1}));
  const directions=(list,p)=>blastWarnings(list,[],p,0,124).map(s=>Number(s.angle.toFixed(4)));
  const round=({x,y,z,...rest})=>({x:Math.fround(x),y:Math.fround(y),z:Math.fround(z),...rest});
  const live=directions(items,eye);
  assert.equal(live.length,3);
  assert.deepEqual(directions(items.map(round),round(eye)),live);
});

test('head clearance lowers the body before the eye and releases both at the lip',()=>{
  const world=new PhysicsWorld(), feet=new Vector3(0,2,0), room=new Headroom();
  world.addBox(-3,1,-3,3,2,3,{ground:true});
  world.addBox(-1,3.2,-2,1,3.7,0);
  world.addBox(-1,2.2,0,1,2.9,.1); // the face of a rail, not a roof
  const measure=(z,height=1.15)=>{
    feet.z=z;
    room.measure(world,feet,.36,height);
  };
  measure(.65);
  assert.equal(room.kneel,0);
  assert.equal(room.tight,false);
  measure(.495);
  assert.ok(room.kneel>.49 && room.kneel<.51);
  assert.equal(room.tight,false);
  measure(.361);
  assert.equal(room.kneel,1);
  assert.equal(room.tight,false);
  let last=Infinity;
  for(let step=36;step>=0;step--) {
    measure(step/100);
    assert.ok(room.limit<=last);
    last=room.limit;
  }
  assert.ok(Math.abs(room.limit-1)<1e-9);
  measure(.361,1.8);
  assert.equal(room.kneel,0);
  assert.equal(room.tight,false);
  measure(-.5);
  room.reset();
  assert.equal(room.limit,Infinity);
  assert.equal(room.kneel,0);
});

test('a rolled near plane stays inside the body across zoom, portrait and ultrawide views',()=>{
  const cam=new PerspectiveCamera(84,16/9,.07,1500);
  const point=new Vector3();
  for(const aspect of [9/16,16/9,32/9,4]) for(const fov of [18,54,84,100,104])
    for(const low of [true,false]) {
      cam.fov=fov;cam.aspect=aspect;
      cam.rotation.set(.71,1.33,.95);
      cam.updateMatrixWorld();
      projectView(cam,low);
      assert.equal(cam.fov,fov);
      assert.equal(cam.far,1500);
      assert.ok(cam.near>0 && cam.near<=.07);
      for(const u of [-1,1]) for(const v of [-1,1]) {
        point.set(u,v,-1).unproject(cam);
        assert.ok(point.length()<=(low?.14:.28)+1e-9);
      }
      point.set(0,1,-1).applyMatrix4(cam.projectionMatrixInverse);
      assert.ok(Math.abs(-point.z-cam.near)<1e-9);
      assert.ok(Math.abs(point.y/cam.near-Math.tan(fov*Math.PI/360))<1e-9);
    }
  cam.fov=84;cam.aspect=16/9;
  projectView(cam);
  assert.equal(cam.near,.07);
});

test('entering and leaving a beam holds just the body, without shortening the twelve second tape',()=>{
  const tape=new ReplayTape(),hero=new Scene(),camera=new PerspectiveCamera(),hand=new Scene();
  const player={alive:true,body:{height:1.8,radius:.36},avatar:{update:()=>({root:hero})},
    headroom:new Headroom(),health:100,yaw:0};
  const g={camera,weapons:{root:hand,scopeK:0},player,signal:{allies:[]},enemies:{list:[]},
    manifest:{group:new Scene()},map:{drums:[]},grenades:{clouds:[],list:[]},time:0};
  tape.start(g);
  const targets=tape.nodes.map(()=>new Scene());
  function stand(time,up,near=true) {
    g.time=time;
    camera.position.y=hand.position.y=1+time;
    hero.position.y=up?1:0;
    player.body.height=up?1.8:1.15;
    player.headroom.kneel=Number(!up && near);
    tape.record(g);
  }
  stand(0,true); stand(.05,false); stand(.1,true); stand(.15,false,false);
  for(const [at,value] of [[.025,1],[.05,0],[.075,0],[.1,1],[.125,.5],[.025,1]]) {
    tape.sample(at,targets);
    for(const node of [camera,hand]) assert.ok(Math.abs(targets[tape.nodes.indexOf(node)].position.y-(1+at))<1e-5);
    assert.ok(Math.abs(targets[tape.nodes.indexOf(hero)].position.y-value)<1e-5);
  }
  for(let i=37;i<=240*16;i++) stand(i/240,i%2===0);
  assert.equal(tape.count,tape.capacity);
  assert.equal(tape.duration,12);
  assert.ok(tape.end>15.94);
});

test('landing between bursts pins the grounded pose without dropping shots or the clip start',()=>{
  const tape=new ReplayTape(),camera=new PerspectiveCamera(),hero=new Scene();
  const player={alive:true,health:100,body:{height:1.8},avatar:{update:()=>({root:hero})}};
  const g={player,camera,weapons:{root:new Scene(),scopeK:0},signal:{allies:[]},
    enemies:{list:[]},manifest:{group:new Scene()},map:{drums:[]},grenades:{clouds:[],list:[]}};
  for(const hz of [25,27,60,144,0]) for(const period of [.1,60/740]) {
    const steps=[.014,.04,.011,.034,.025,.018,.006,.036];
    g.time=0;player.landedAt=-1;
    tape.start(g);
    const contacts=[],shots=[];
    let next=.139,land=.872;
    for(let j=0;g.time<20;j++) {
      const now=g.time+=hz ? 1/hz : steps[j%steps.length];
      const touch=now+1e-7>=land;
      hero.position.y=touch?0:.15;
      camera.position.y=hero.position.y+1.64;
      if(touch) {
        player.landedAt=now;contacts.push(now);
        land=now+.731;
      }
      if(now+1e-7>=next) {
        shots.push(now);tape.captureShot(now,camera);
        next+=period;
      }
      tape.record(g,now>=20);
    }
    assert.equal(tape.duration,12);
    const times=new Set();
    for(let j=0;j<tape.count;j++) {
      const f=tape.at(j);
      if(j) assert.ok(f.time-tape.at(j-1).time<=.100001);
      if(f.fired) times.add(f.time);
    }
    for(const at of shots) if(at>=tape.startTime) assert.ok(times.has(at));
    const copy=tape.nodes.map(n=>n.clone(false));
    for(const at of contacts.reverse()) if(at>=tape.startTime) {
      const {a}=tape.sample(at-tape.startTime,copy);
      assert.equal(a.time,at);
      assert.equal(copy[tape.nodes.indexOf(hero)].position.y,0);
      assert.ok(Math.abs(copy[0].position.y-1.64)<1e-6);
    }
  }
});

test('a sound or shot cannot displace the ignition or shorter deadline of a burning drum',()=>{
  const tape=new ReplayTape(),camera=new Scene(),hero=new Scene(),drum={i:0,fuse:0};
  const g={camera,weapons:{root:new Scene(),vmFlash:{intensity:0},scopeK:0},
    player:{alive:true,body:{height:1.8},avatar:{update:()=>({root:hero})},health:100},
    signal:{allies:[]},enemies:{list:[]},manifest:{group:new Scene()},map:{drums:[drum]},
    grenades:{clouds:[],list:[]}};
  for(const hz of [40,60,90,144,240]) {
    const ignition=5,shorten=Math.floor(.3*hz);
    tape.start(g);
    for(let i=0;i<=hz;i++){
      const time=g.time=i/hz;
      if(i===ignition) drum.fuse=2.3;
      if(i===shorten) drum.fuse=.14;
      if(i===ignition+1 || i===shorten+1) tape.captureShot(time,camera);
      drum.fuse=Math.max(0,drum.fuse-1/hz);
      if(i>shorten && !drum.fuse && !drum.done) {
        drum.done=true;
        tape.event(time,'blast',{drum:0});
      }
      tape.record(g,i===hz);
    }
    const at=i=>tape.sample(i/hz,[]).a;
    assert.ok(!at(ignition-.01).burning);
    assert.ok(at(ignition).pinned && at(ignition).burning[0].fuse>2);
    assert.ok(at(shorten).pinned && at(shorten).burning[0].fuse<.15);
    assert.ok(at(shorten-.01).burning[0].fuse>1);
    assert.equal(at(hz).burning,null);
    assert.ok(tape.count<=24);
    drum.done=false;
  }
});

test('seeking over simultaneous explosions removes only their sources at the hit time',()=>{
  const tape=new ReplayTape(),hero=new Scene(),camera=new Scene();
  const item=type=>{
    const gr={mesh:new Scene(),type,age:0,x:0,y:0,z:0,vx:0,vy:0,vz:0,sx:0,sz:0,
      rest:true,fuse:.025,blink:{visible:true}};
    gr.flight=new GrenadeFlight(gr);
    return gr;
  };
  const frag=item('frag'),other=item('frag'),smoke=item('smoke');
  const drums=[{i:0,fuse:.025},{i:1,fuse:.3}];
  const g={camera,weapons:{root:new Scene(),vmFlash:{intensity:0},scopeK:0},
    player:{alive:true,body:{height:1.8,radius:.36},avatar:{update:()=>({root:hero})},health:100,yaw:.6},
    signal:{allies:[]},enemies:{list:[]},manifest:{group:new Scene()},map:{drums},
    grenades:{clouds:[],list:[frag,other,smoke]},time:0};
  tape.start(g);
  tape.record(g);
  tape.event(.025,'blast',{item:frag.mesh.id});
  tape.event(.025,'blast',{drum:0});
  g.grenades.list.shift();
  other.blink.visible=false;
  drums[0].done=true;
  drums[1].fuse=.25;
  g.time=.05;tape.record(g,true);
  const seek=t=>tape.sample(t,[]).a;
  const before=seek(.024);
  assert.equal(before.yaw,.6);
  assert.equal(before.items.length,3);
  assert.ok(before.items[1].blink && before.items[1].rest);
  assert.equal(before.burning[1].fuse,.3);
  for(const t of [.025,.04,.05,.025]) {
    const frame=seek(t);
    assert.deepEqual(frame.items.map(i=>i.id),[other.mesh.id,smoke.mesh.id]);
    assert.deepEqual(frame.burning.map(d=>d.i),[1]);
    assert.equal(frame.drums,1);
  }
  assert.equal(seek(.05).items[0].blink,false);
  assert.equal(seek(.024).items.length,3);
  assert.equal(before.burning.length,2);
  assert.equal(before.drums,0);
  g.time=0;g.grenades.list=[];drums[1].fuse=0;
  tape.start(g);tape.record(g,true);
  assert.equal(seek(0).items,null);
  assert.equal(seek(0).burning,null);
  assert.equal(seek(0).flames,null);
});

test('a near miss follows the closest point on the open shot segment',()=>{
  const a=new Acoustics(), ear={x:0,y:1.5,z:0,yaw:0};
  const pass=(x,y,z,end=30)=>a.nearMiss(ear,x,y,z,0,0,1,end);
  assert.equal(pass(.5,1.5,-10,9.99),null); // front cover
  assert.equal(pass(.5,1.5,-10,10),null);
  assert.equal(pass(.5,1.5,.2),null);
  assert.equal(pass(1.41,1.5,-10),null);
  assert.equal(pass(1,2.5,-10),null);
  assert.equal(a.sample(null,ear,pass(0,2.5,-10)).pan,0);
  for(const side of [-1,1]) {
    const at=a.nearMiss(ear,-3*side,1.5,-5,.6*side,0,.8,10);
    assert.ok(Math.abs(at.x-.48*side)<1e-8 && Math.abs(at.z+.36)<1e-8);
    assert.ok(a.sample(null,ear,at).pan*side>.6);
    assert.ok(a.sample(null,{...ear,yaw:Math.PI},at).pan*side<-.6);
  }
});

function caseRange() {
  const world=new PhysicsWorld(),events=[];
  const cases=new Cases(new Scene(),null);
  const map={world,footMaterial:b=>b.groundCol.mat};
  const sound={shell:(heavy,p,mat,gain)=>events.push({heavy,p:p.clone(),mat,gain})};
  const emit=(x,y,z)=>cases.eject(new Vector3(x,y,z),new Quaternion(),new Vector3(),'ar',true);
  return {world,events,cases,map,sound,emit};
}

function fieldRange() {
  const range=caseRange();
  const field=new FieldCases(new Scene(),null);
  const copy=new CaseReplay(new Scene(),field.mesh);
  range.world.addBox(-30,-1,-30,30,0,30,{mat:'metal'});
  const gun=new Object3D();
  gun.position.set(0,1.5,0);
  const actor={role:'rifle',mag:30,alive:true,body:{vel:new Vector3()},
    rig:{gun,support:{parts:{eject:[.03,.012,-.02]}}}};
  const frame=time=>{
    const fieldCases={};field.capture(fieldCases);
    return {time,fieldCases};
  };
  const seek=(a,b,time,still=false)=>{
    copy.seekField({a,b,time,fraction:(time-a.time)/(b.time-a.time)},still);
    return copy.mesh;
  };
  return {...range,field,actor,frame,seek};
}

test('squad and patrol brass inherits the posed weapon and stride without changing shot spread',t=>{
  const {field,cases,map,sound,events,actor,emit}=fieldRange();
  const {gun,support}=actor.rig;
  const own=emit(0,1.5,0);
  t.mock.method(Math,'random',()=>assert.fail('field ejections consumed combat randomness'));
  field.shot(actor,0);
  gun.rotation.y=Math.PI/2;
  gun.position.x=3;
  actor.body.vel.set(1,0,0);
  field.update(.03,map,sound,false,0);
  const first=field.pool[0];
  assert.deepEqual(first.pos,gun.localToWorld(new Vector3(...support.parts.eject)));
  assert.ok(first.velocity.z<-1.44 && first.velocity.x>1.2);
  assert.equal(first.age,0);
  for(const mag of [29,28,1]) {
    actor.mag=mag;
    field.shot(actor,.03);
  }
  field.update(.03,map,sound,true,.03);
  assert.equal(field.mesh.visible,false);
  field.update(2,map,sound,true,2.03);
  assert.equal(events.length,3);
  assert.ok(events.every(e=>e.mat==='metal' && e.gain<=.55 && !e.heavy));
  field.update(0,map,sound,false,2.03);
  assert.equal(field.mesh.count,4);
  assert.equal(cases.next,1);
  assert.equal(own.age,0);
});

test('a delayed rifle case comes from the new bolt position, never a fallen or blocked gun',()=>{
  const {field,world,map,sound,actor,events}=fieldRange();
  actor.role='sniper';
  const {gun}=actor.rig;
  field.shot(actor,0);
  field.update(.49,map,sound,false,.49);
  assert.equal(field.mesh.count,0);
  gun.position.x=4;
  field.update(.01,map,sound,false,.5);
  assert.equal(field.mesh.count,1);
  const c=field.pool[0];
  assert.equal(c.pos.x,4.03);
  assert.equal(c.scale.z,.051);
  assert.equal(c.track.born,.5);
  field.shot(actor,.6);
  actor.alive=false;
  field.update(.2,map,sound,false,.8);
  actor.alive=true;
  field.update(1,map,sound,false,1.8);
  assert.equal(field.mesh.count,1);
  assert.equal(events.length,1);
  assert.ok(events[0].heavy);
  field.shot(actor,2);
  world.addBox(3,1,-.1,5,2,.1);
  field.update(.7,map,sound,false,2.5);
  assert.equal(field.next,1);
  field.shot(actor,2.6);
  field.reset();
  assert.equal(field.pending.length,0);
  assert.equal(field.ejections.get(actor),undefined);
  assert.equal(field.mesh.count,0);
});

test('incoming fire preserves water contact before reusing a field case slot, even in a partial tick',()=>{
  for(const dt of [.0075,1/120,1/60,1/25]) {
    const {field,map,sound,actor,frame,seek}=fieldRange();
    Object.assign(map,{key:'pier',bounds:{maxZ:42},water:{position:{y:-2.6}}});
    const gun=actor.rig.gun;
    const waves=[],cues=[];
    field.onWater=(p,v,length,lag)=>waves.push({time:dt-lag,pos:p.clone()});
    sound.splash=(p,heavy,lag)=>cues.push({time:dt-lag,pos:p.clone()});
    for(let j=0;j<32;j++) {
      gun.position.set(j,j ? 1.5 : -2.59,44);
      actor.body.vel.y=j ? 0 : -5;
      field.shot(actor,0);
      field.update(0,map,sound,false,0);
    }
    const a=frame(0),old=field.pool[0],path=old.track;
    const vy=old.velocity.y,h=old.pos.y+2.6;
    const at=(vy+Math.sqrt(vy*vy+2*9.81*h))/9.81;
    assert.ok(at>0 && at<dt);
    gun.position.x=35;
    field.shot(actor,dt);
    field.update(dt,map,sound,false,dt);
    const b=frame(dt);
    assert.equal(field.mesh.count,32);
    assert.equal(waves.length,1);
    assert.deepEqual(cues,waves);
    assert.ok(Math.abs(waves[0].time-at)<1e-9);
    assert.ok(Math.abs(path.end/120-at)<1e-9);
    assert.equal(path.until,dt);
    for(const [time,count] of [[at-.00001,32],[at,31],[dt,32],[at,31],[at-.00001,32]]) {
      const mesh=seek(a,b,time);
      assert.equal(mesh.count,count);
      if(time<at) assert.ok(new Vector3().fromArray(mesh.instanceMatrix.array,12).distanceTo(waves[0].pos)<.00005);
    }
  }
});

test('a volley replaces only the corresponding field cases at each exact launch between poses',()=>{
  for(const hz of [25,60,90,144,240]) {
    const {field,map,sound,actor,frame,seek}=fieldRange();
    const dt=1/hz;
    for(let i=0;i<32;i++)field.shot(actor,0);
    field.update(0,map,sound,false,0);
    const a=frame(0);
    const ports=[];
    for(let i=1;i<=4;i++) {
      actor.rig.gun.position.x=i;
      field.shot(actor,i*dt);
      field.update(dt,map,sound,false,i*dt);
      ports.push(field.pool[i-1].pos.clone());
    }
    const b=frame(4*dt);
    const count=(time,x)=>{
      const mesh=seek(a,b,time);
      let n=0;
      assert.equal(mesh.count,32);
      for(let j=0;j<mesh.count;j++) if(mesh.instanceMatrix.array[16*j+12]>=x)n++;
      return n;
    };
    field.reset();
    for(const i of [3,0,2,1,3]) {
      const time=(i+1)*dt;
      assert.equal(count(time-.0001,.7),i);
      assert.equal(count(time,.7),i+1);
      const mesh=seek(a,b,time);
      const at=new Vector3().fromArray(mesh.instanceMatrix.array,31*16+12);
      assert.ok(at.distanceTo(ports[i])<1e-6);
      assert.equal(seek(a,b,time,true).visible,false);
    }
    assert.equal(count(0,.7),0);
  }
});

test('new brass only advances through complete ticks after the shot, older cases still fly',()=>{
  const {cases,map,sound,emit}=caseRange();
  const prior=emit(0,1,0);
  for(const [elapsed,ticks] of [[0,0],[.004,0],[.009,1],[.03,3]]) {
    const c=cases.eject(new Vector3(0,2,0),new Quaternion(),new Vector3(),'pistol',false,elapsed);
    c.velocity.set(1,0,0);
    const before=prior.age;
    cases.update(1/30,map,sound,false);
    assert.ok(Math.abs(c.age-ticks/120)<1e-9);
    assert.ok(Math.abs(c.pos.x-c.age)<1e-9);
    assert.ok(Math.abs(prior.age-before-1/30)<1e-9);
    cases.update(1/120,map,sound,false);
    assert.ok(Math.abs(c.age-(ticks+1)/120)<1e-9);
  }
});

test('brass follows the same arc at 20–240 FPS, bounces off a thin sheet and chimes on contact', () => {
  let expected;
  for (const fps of [20,24,30,60,90,144,240]) {
    const {world,events,cases,map,sound,emit}=caseRange();
    world.addBox(-20,-1,-20,20,0,20,{mat:'wood'});
    world.addBox(.45,0,-3,.454,3,3,{mat:'metal'});
    const c=emit(0,1.4,0);
    c.velocity.set(3,1.1,0);
    c.rate=24;
    for (let i=0;i<fps*2;i++) {
      cases.update(1/fps,map,sound,false);
      if ((i+1)/fps<.14) assert.equal(events.length,0);
      assert.ok(c.pos.x<.45 && c.pos.y>0);
    }
    assert.deepEqual(events.map(e=>e.mat),['metal','wood']);
    assert.ok(c.rest);
    if (expected) assert.ok(expected.distanceTo(c.pos)<1e-7);
    else expected=c.pos.clone();
    cases.update(0,map,sound,true);
    assert.equal(cases.mesh.visible,false);
    cases.update(0,map,sound,false);
    assert.equal(cases.mesh.count,1);
  }
});

test('brass settles across a slope, loses support when a drum collapses, and expires', () => {
  const {world,events,cases,map,sound,emit}=caseRange();
  const ramp=world.addRamp(-5,-4,5,4,0,0,2,0,1,{mat:'snow'});
  const c=emit(0,2,0);
  c.velocity.set(0,0,0);
  cases.update(1,map,sound,false);
  assert.equal(c.rest,ramp);
  const axis=new Vector3(0,0,1).applyQuaternion(c.spin);
  assert.ok(Math.abs(axis.dot(new Vector3(-.2,1,0)))<1e-6);
  assert.deepEqual(events.map(e=>e.mat),['snow']);
  const drum=world.addBox(7,0,-1,8,.9,1,{mat:'metal'});
  const d=emit(7.5,1.1,0);
  d.velocity.set(0,0,0);
  cases.update(1,map,sound,false);
  assert.equal(d.rest,drum);
  drum.maxY=.42;
  cases.update(1,map,sound,false);
  assert.ok(d.pos.y>.42 && d.pos.y<.43);
  for (let i=0;i<80;i++) emit(0,2,0);
  cases.update(.01,map,sound,false);
  assert.equal(cases.mesh.count,32);
  cases.update(5.1,map,sound,false);
  assert.equal(cases.mesh.count,0);
  assert.equal(cases.mesh.visible,false);
});

test('falling brass ends on the waterline and shares one impact with both replay cameras',()=>{
  for(const fps of [20,25,30,60,90,144,240]) {
    const {world,cases,map,sound,emit}=caseRange();
    world.addBox(-5,-6,32,5,0,43,{mat:'concrete'});
    Object.assign(map,{key:'pier',bounds:{maxZ:42},water:{position:{y:-2.6}}});
    const c=emit(0,1.15,41.8);
    c.velocity.set(.34,.7,3);
    const arrival=(.7+Math.sqrt(.7**2+2*9.81*(1.15+2.6)))/9.81;
    const target=new Vector3(.34*arrival,-2.6,41.8+3*arrival);
    const waves=[],audio=[],frames=[];
    let time;
    cases.onWater=(pos,v,length,lag)=>waves.push({time:time-lag,pos:pos.clone(),speed:v.y,length});
    sound.splash=(pos,heavy,lag,length)=>audio.push({time:time-lag,pos:pos.clone(),heavy,length});
    const port=new Vector3(.12,1.2,41.9);
    for(let i=0;i<=fps*2;i++) {
      time=i/fps;
      cases.update(i?1/fps:0,map,sound,false);
      if(cases.mesh.count) assert.ok(c.pos.y>-2.6);
      const frame={drums:0};
      cases.capture(frame,i?null:port);
      frames.push(frame);
    }
    assert.equal(waves.length,1);
    assert.equal(audio.length,1);
    assert.ok(Math.abs(waves[0].time-arrival)<1e-8);
    assert.ok(waves[0].pos.distanceTo(target)<1e-8);
    assert.ok(Math.abs(waves[0].speed-(.7-9.81*arrival))<1e-8);
    assert.deepEqual(audio[0],{time:waves[0].time,pos:waves[0].pos,heavy:false,length:.041});
    assert.ok(Math.abs(frames[0].brass[0].end/120-arrival)<1e-8);
    const copy=new CaseReplay(new Scene(),cases.mesh);
    for(const view of [null,world]) for(const delta of [-.000001,0,.012,0,-.000001]) {
      const clock=(arrival+delta)*fps,i=Math.floor(clock);
      copy.seek({a:frames[i],b:frames[i+1],t:clock-i},false,view);
      assert.equal(copy.mesh.count,delta<0?1:0);
      if(delta<0) {
        const p=new Vector3().fromArray(copy.mesh.instanceMatrix.array,12);
        assert.ok(p.distanceTo(target)<.002 && p.y>=-2.600001);
      }
    }
  }
});

test('the extra metre of quay and inland maps never emit a brass ripple',()=>{
  for(const [site,z,solid] of [['pier',42.7,true],['pier',42.9,false],['souk',44,false],['summit',44,false]]) {
    const {world,cases,map,sound,emit}=caseRange();
    if(solid) world.addBox(-5,-6,32,5,0,43,{mat:'concrete'});
    Object.assign(map,{key:site,bounds:{maxZ:42},water:{position:{y:-2.6}}});
    const c=emit(0,1,z);
    c.velocity.set(0,0,0);
    cases.onWater=sound.splash=()=>assert.fail('dry case');
    cases.update(2,map,sound,false);
    if(solid) assert.ok(c.rest);
  }
});

test('shoulder-view brass leaves the world weapon only if it can reach the original contact',()=>{
  const {world,cases,map,sound,emit}=caseRange();
  world.addBox(-4,-1,-4,4,0,4,{mat:'wood'});
  const port=new Vector3(.21,1.45,0), c=emit(0,1.6,0);
  c.velocity.set(0,1,3);
  const frames=[];
  for(let i=0;i<=135;i++) {
    const f={drums:0};
    cases.update(i?1/120:0,map,sound,false);
    cases.capture(f,i===0?port:null);
    frames.push(f);
  }
  const key=frames[0].brass[0].keys[1], copy=new CaseReplay(new Scene(),cases.mesh);
  const pos=(i,mask=0,view=world)=>{
    const a={...frames[i],drums:mask};
    copy.seek({a,b:frames[i+1],t:0},false,view);
    return new Vector3().fromArray(copy.mesh.instanceMatrix.array,12);
  };
  assert.ok(pos(0).distanceTo(port)<1e-6);
  assert.ok(pos(0,0,null).distanceTo(new Vector3(0,1.6,0))<1e-6);
  for(const tick of [key.tick,key.tick+1,120]) {
    assert.ok(pos(tick).equals(pos(tick,0,null)));
  }
  // This thin sheet stands in the alternative flight path only. Seeking
  // across a change of cover must invalidate the cached launch.
  const sheet=world.addBox(.1,0,.45,.23,2,.454,{mat:'metal'});
  const oldHit={...world.hit}, oldContact={...world.contact};
  assert.ok(pos(0,1).equals(pos(0,1,null)));
  assert.ok(pos(45,1).equals(pos(45,1,null)));
  sheet.maxY=.12;
  assert.ok(pos(0,0).distanceTo(port)<1e-6);
  assert.deepEqual({...world.hit},oldHit);
  assert.deepEqual({...world.contact},oldContact);
});

test('both ends of spinning brass clear a sheet and a step on each live and replay tick',()=>{
  const matrix=new Matrix4(),pt=new Vector3();
  for(const [weapon,length] of [['pistol',.019],['ar',.041],['sniper',.051]]) {
    for(const ledge of [false,true]) {
      const {world,cases,map,sound}=caseRange();
      const floor=world.addBox(-4,-1,-4,4,0,4,{mat:'concrete',ground:true});
      world.addBox(.2,0,-2,ledge?1:.204,ledge ? .9 : 3,2,{mat:'metal'});
      const orientation=new Quaternion().setFromUnitVectors(new Vector3(0,0,1),new Vector3(1,0,0));
      const c=cases.eject(new Vector3(ledge ? .196 : 0,1.2,0),orientation,new Vector3(),weapon,true,0);
      c.velocity.set(ledge?0:9,0,0);c.rate=ledge?0:29;
      const copy=new CaseReplay(new Scene(),cases.mesh);
      const verify=mesh=>{
        mesh.getMatrixAt(0,matrix);
        const pos=mesh.geometry.attributes.position;
        for(let i=0;i<pos.count;i++) {
          pt.fromBufferAttribute(pos,i).applyMatrix4(matrix);
          assert.ok(pt.y>-.00001 && (pt.x<=.20001 || (ledge && pt.y>=.89999)),
            'a rim entered the panel or the floor');
        }
      };
      const frames=[];
      for(let tick=0;tick<=240;tick++) {
        cases.update(tick?1/120:0,map,sound,false);
        verify(cases.mesh);
        const f={};cases.capture(f);frames.push(f);
        if(c.rest) break;
      }
      assert.equal(c.rest,floor,'a projecting end alone cannot support the centre');
      assert.ok(c.pos.x<.2-length/2);
      for(let i=frames.length-2;i>=0;i--) for(const t of [.75,.5,.25]) {
        copy.seek({a:frames[i],b:frames[i+1],t},false);
        verify(copy.mesh);
      }
    }
  }
});

test('a long casing tips into the pier slot and slides down without rattling in place',()=>{
  for(const width of [.05,.041,.025,.015,.011,.008]) {
    const {world,cases,map,sound}=caseRange();
    const floor=world.addBox(-4,-1,-4,4,0,4,{mat:'metal'});
    world.addBox(-4,0,-1,4,7,0,{mat:'metal'});
    const ledge=world.addBox(-4,0,width,4,2.6,1,{mat:'metal'});
    const long=width>=.015;
    const c=cases.eject(new Vector3(0,3,Math.max(.008,width*.5)),new Quaternion(),new Vector3(),
      long?'sniper':'pistol',true,0);
    c.spin.setFromAxisAngle(new Vector3(1,0,0),Math.PI*.5);
    c.rate=0;c.velocity.set(0,-2,0);
    const frame={};cases.capture(frame);
    for(let i=0;i<400 && !c.rest;i++) cases.update(1/120,map,sound,false);
    assert.equal(c.rest,width===.008?ledge:floor,'slot '+width);
    assert.ok(frame.brass[0].keys.length<24);
    const matrix=new Matrix4();
    cases.mesh.getMatrixAt(0,matrix);
    const pos=cases.mesh.geometry.attributes.position,v=new Vector3();
    for(let j=0;j<pos.count;j++) {
      v.fromBufferAttribute(pos,j).applyMatrix4(matrix);
      assert.ok(v.z>=0 && (v.y>=2.6 || v.z<width),'a rim protruded into the wall');
    }
  }
});

test('brass settles along the seam between the apron and a station ramp',()=>{
  for(const axis of [0,2]) for(const sign of [-1,1]) {
    const {world,cases,map,sound}=caseRange();
    const slab=world.addBox(-20,-1,-20,20,0,20,{mat:'concrete'});
    const slope=world.addRamp(axis===0 && sign>0?0:-14,axis===2 && sign>0?0:-14,
      axis===0 && sign<0?0:14,axis===2 && sign<0?0:14,0,0,4.5,axis,sign,{mat:'metal'});
    const long=new Vector3().setComponent(axis,sign);
    const c=cases.eject(new Vector3(0,.04,0).setComponent(axis,.002*sign),
      new Quaternion().setFromUnitVectors(new Vector3(0,0,1),long),new Vector3(),'sniper',false);
    c.velocity.set(0,-1,0);c.rate=0;
    const replay=new CaseReplay(new Scene(),cases.mesh);
    let prev={};cases.capture(prev);
    const v=new Vector3(),matrix=new Matrix4(),pos=cases.mesh.geometry.attributes.position;
    for(let i=0;i<20 && !c.rest;i++) {
      cases.update(1/120,map,sound,false);
      const frame={};cases.capture(frame);
      for(const t of [.2,.4,.6,.8,1]) {
        replay.seek({a:prev,b:frame,t},false);
        replay.mesh.getMatrixAt(0,matrix);
        for(let j=0;j<pos.count;j++) {
          v.fromBufferAttribute(pos,j).applyMatrix4(matrix);
          assert.ok(v.y>=world.hAt(slope,v.x,v.z)-.00001);
        }
      }
      prev=frame;
    }
    assert.equal(c.rest,slab);
    const settled=new Vector3(0,0,1).applyQuaternion(c.spin);
    assert.ok(Math.abs(settled.y)<1e-6 && Math.abs(settled.dot(long))<1e-6);
  }
});

test('a shell rings on its collision tick, even between two slow display frames',()=>{
  for(const hz of [20,25,30,50,60,90,144,240]) {
    const {world,cases,map,emit}=caseRange();
    world.addBox(-10,-1,-10,10,0,10,{mat:'concrete'});
    world.addBox(.5,0,-3,.504,3,3,{mat:'metal'});
    const c=emit(0,1.5,0);
    c.velocity.set(4,1,0);c.rate=19;
    const frames=[{time:0}],copy=new CaseReplay(new Scene(),cases.mesh);
    cases.capture(frames[0]);
    let time=0;
    const times=[],sound={shell:(_h,_p,mat,_k,_f,lag)=>times.push([time-lag,mat])};
    for(let i=1;i<=hz*2;i++) {
      time=i/hz;cases.update(1/hz,map,sound,false);
      if(time-frames.at(-1).time>=.045) {
        const sample={time,pos:c.pos.clone()};
        cases.capture(sample);frames.push(sample);
      }
    }
    const check=(a,b,t,pos)=>{
      copy.seek({a,b,t},false);
      const actual=new Vector3().fromArray(copy.mesh.instanceMatrix.array,12);
      assert.ok(actual.distanceTo(pos)<1e-6,'shell position at '+hz+' Hz');
    };
    assert.deepEqual(times.map(row=>row[1]),['metal','concrete']);
    for(let i=0;i<times.length;i++) {
      const hit=frames[0].brass[0].keys[i+1],at=times[i][0];
      assert.ok(Math.abs(at-hit.tick/120)<1e-7);
      const j=frames.findIndex(f=>f.time>=at),a=frames[j-1],b=frames[j];
      check(a,b,(at-a.time)/(b.time-a.time),hit.pos);
    }
    for(let j=frames.length-1;j>0;j--) check(frames[j-1],frames[j],1,frames[j].pos);
  }
});

test('a follow-view port rejects a collision at the rim even with a clear central path',()=>{
  const {world,cases,map,sound,emit}=caseRange();
  world.addBox(-3,-1,-3,3,0,3,{mat:'wood'});
  world.addBox(.225,1,-.4,.23,2,.4,{mat:'metal'});
  const c=emit(0,1.5,0);c.rate=0;
  c.spin.setFromUnitVectors(new Vector3(0,0,1),new Vector3(1,0,0));
  c.velocity.set(0,.2,1);
  const port=new Vector3(.21,1.5,0),a={drums:0},b={drums:0};
  cases.capture(a,port);
  cases.update(1,map,sound,false);cases.capture(b);
  const replay=new CaseReplay(new Scene(),cases.mesh);
  replay.seek({a,b,t:0},false,world);
  assert.equal(replay.mesh.instanceMatrix.array[12],0);
});

test('case replay follows every physics tick through contacts, rest and a collapsed support',()=>{
  const {world,cases,map,sound,emit}=caseRange();
  world.addBox(-6,-1,-6,6,0,6,{mat:'wood'});
  world.addBox(.45,0,-1,.454,4,1,{mat:'metal'});
  world.addRamp(-4,2,4,4,0,0,2,0,1,{mat:'snow'});
  const drum=world.addBox(2,0,-4,3,.9,-3,{mat:'metal'});
  emit(0,1.5,0).velocity.set(3,1,0);
  emit(2.5,1.1,-3.5).velocity.set(0,0,0);
  emit(-1,2,3).velocity.set(0,0,0);
  emit(12,2,0).velocity.set(0,0,0);
  const copy=new CaseReplay(new Scene(),cases.mesh);
  const poses=[], frames=[];
  for(let tick=0;tick<=616;tick++) {
    if(tick===229) drum.maxY=.42;
    cases.update(tick?1/120:0,map,sound,false);
    const mesh=cases.mesh;
    poses.push(mesh.instanceMatrix.array.slice(0,16*mesh.count));
    if(tick%7===0) {
      const frame={};
      cases.capture(frame);
      frames.push(frame);
    }
  }
  assert.equal(frames[0].brass[1],frames[60].brass[1]);
  assert.ok(frames[0].brass.every(path=>path.keys.length<12));
  // Reuse every slot. The earlier clip must still be independently seekable.
  cases.reset();
  for(let i=0;i<40;i++) emit(20,30,i);
  const next={};
  cases.capture(next);
  assert.equal(next.brass.length,32);
  assert.notEqual(next.brass[0],frames[0].brass[0]);
  const actual=copy.mesh.instanceMatrix.array;
  assert.notEqual(actual,cases.mesh.instanceMatrix.array);
  for(let tick=615;tick>=0;tick--) {
    const i=Math.floor(tick/7), want=poses[tick];
    copy.seek({a:frames[i],b:frames[i+1],t:(tick%7)/7},false);
    assert.equal(copy.mesh.count*16,want.length);
    assert.equal(copy.mesh.visible,want.length>0);
    assert.ok(want.every((v,k)=>Math.abs(v-actual[k])<1e-6),'case pose at '+tick);
  }
  copy.seek({a:frames[0],b:frames[1],t:.5},true);
  assert.equal(copy.mesh.visible,false);
  assert.equal(copy.mesh.count,0);
});

test('the viewmodel tip crosses the reticle once on the way into a cut',()=>{
  const model={group:new Object3D(),tip:new Vector3(-.13,.105,-.21)};
  const g=model.group;
  for(const still of [false,true]) for(const yaw of [.1,.44,.78]) {
    for(const time of [0,.055,.08,SLASH.hit,.12,.18,.24,SLASH.duration]) {
      g.position.set(.19,-.17,-.38);
      g.rotation.set(.14,yaw,.3);
      poseBladeView(model,time,still);
      const v=g.localToWorld(model.tip.clone());
      if(time===SLASH.hit) assert.ok(Math.hypot(v.x,v.y)<1e-6);
      if(time>=.055 && time<SLASH.hit) assert.ok(v.x>0);
      if(time>SLASH.hit && time<=.18) assert.ok(v.x<0);
      assert.ok(v.z<-.18 && Math.abs(v.x/v.z)<.7);
    }
  }
});

test('blade strikes retain their screen direction on slopes and clip on all six wall faces',()=>{
  const w=new PhysicsWorld(),box=w.addBox(-1,-1,-1,1,1,1,{mat:'metal'});
  const cuts=new SurfaceMarks(new Scene(),null,3);
  const eye=new PerspectiveCamera(65,16/9,.02,100);
  const verify=(col,center,n,length)=>{
    const hit={col,nx:n.x,ny:n.y,nz:n.z};
    eye.position.copy(center).addScaledVector(n,1.1);
    eye.position.x+=.31;eye.position.z+=.23;
    eye.lookAt(center);eye.updateMatrixWorld(true);
    cuts.scratch(w,hit,center,eye.quaternion);
    const poly=cuts.marks.at(-1),v=poly.map(p=>new Vector3().copy(p).addScaledVector(n,-.002));
    for(const [i,p] of poly.entries()) {
      assert.ok(v[i].x>=col.minX-.000002 && v[i].x<=col.maxX+.000002);
      assert.ok(v[i].y>=col.minY-.000002 && v[i].y<=col.maxY+.000002);
      assert.ok(v[i].z>=col.minZ-.000002 && v[i].z<=col.maxZ+.000002);
      if(col.kind===1) assert.ok(Math.abs(v[i].y-w.hAt(col,v[i].x,v[i].z))<.000002);
      assert.ok(Math.abs(v[i].distanceTo(center)-length*Math.hypot(p.u-.5,.19*(p.v-.5)))<1e-6);
    }
    if(poly.length===4 && poly.every(p=>(p.u===0||p.u===1)&&(p.v===0||p.v===1))) {
      const dir=v[1].sub(v[0]).applyQuaternion(eye.quaternion.clone().invert());
      assert.ok(dir.x<0 && Math.abs(dir.y/dir.x-.29)<1e-5);
    }
  };
  for(const axis of [0,1,2]) for(const sign of [-1,1]) {
    const n=new Vector3().setComponent(axis,sign);
    verify(box,n.clone(),n,.23);
    verify(box,new Vector3(.99,-.99,.99).setComponent(axis,sign),n,.23);
  }
  const ramp=w.addRamp(4,-2,8,2,0,0,2,0,1,{mat:'concrete'}),n=new Vector3(-.5,1,0).normalize();
  verify(ramp,new Vector3(6,1,0),n,.31);
  verify(ramp,new Vector3(7.99,1.995,-1.99),n,.31);
  assert.equal(cuts.marks.length,3);
  const prev=cuts.marks.at(-1);
  box.round=true;
  cuts.scratch(w,{col:box,nx:0,ny:0,nz:1},new Vector3(0,0,1),eye.quaternion);
  assert.equal(cuts.marks.at(-1),prev);
});

test('hand sounds stay centred in first person and keep their contact point in a follow camera',()=>{
  const hits=[],tape=new ReplayTape(),pos=new Vector3(2,1,3);
  const hear=(kind,p,mat)=>hits.push([kind,p?.x,mat]);
  const channel={setListener(){},master:{disconnect(){}},pin:p=>hear('pin',p),toss:p=>hear('throw',p),
    knife:p=>hear('knife',p),knifeHit:(mat,p)=>hear('stab',p,mat)};
  const sound={ready:true,ctx:{state:'running'},playback:()=>channel};
  const audio=new ReplayAudio({time:1,sound},tape),view={position:new Vector3(),rotation:{y:0}};
  tape.recording=true;
  const kinds=['pin','throw','knife','stab'];
  for(const [i,kind] of kinds.entries()) {
    pos.x=i+1;
    sound.capture(kind,pos,kind==='stab'?'wood':null,null,true);
  }
  pos.x=-10;tape.recording=false;
  for(const follow of [false,true]) {
    audio.seek(1);audio.advance(1,view,follow);
    assert.deepEqual(hits.splice(0),kinds.map((kind,i)=>[kind,follow?i+1:undefined,kind==='stab'?'wood':undefined]));
  }
});

test('impact cuts preserve texture scale, winding and the edge of every box face', () => {
  const w=new PhysicsWorld(), c=w.addBox(-1,-1,-1,1,1,1);
  const batch=new SurfaceMarks(new Scene(),null,4);
  let samples=0;
  for (const axis of [0,1,2]) for (const sign of [-1,1]) {
    const normal=new Vector3().setComponent(axis,sign);
    const center=new Vector3(.97,.99,-.98).setComponent(axis,sign);
    for (let i=0;i<48;i++) {
      batch.add(w,c,...center,...normal,.2,Math.PI*i/24);
      const poly=batch.marks.at(-1);
      const coords=poly.map(p=>new Vector3(p.x,p.y,p.z).addScaledVector(normal,-.002));
      for (let j=0;j<poly.length;j++) {
        const a=coords[j],p=poly[j];
        assert.ok(a.toArray().every(x=>Math.abs(x)<1.000002));
        assert.ok(Math.abs(a.distanceTo(center)-.2*Math.hypot(p.u-.5,p.v-.5))<1e-6);
        assert.ok(Math.abs(a.dot(normal)-1)<1e-6);
        samples++;
      }
      const v=coords[1].clone().sub(coords[0]).cross(coords[2].clone().sub(coords[0]));
      assert.ok(v.dot(normal)>=-1e-8);
    }
  }
  assert.ok(samples>1000);
  assert.equal(batch.marks.length,4);
  assert.ok(batch.mesh.geometry.drawRange.count<=4*27);
  batch.reset();
  assert.equal(batch.mesh.geometry.drawRange.count,0);
  assert.equal(batch.mesh.visible,false);
});

test('drum marks wrap the visible shell, retain their UVs and follow its replay state',()=>{
  const scene=new Scene(),root=new Object3D(),w=new PhysicsWorld();
  for(const part of ['Fuel','Spent','Store']) {
    const geometry=new CylinderGeometry(.3,.3,1,128).translate(0,.5,0);
    const model=new Mesh(part==='Spent'?geometry.toNonIndexed():geometry,new MeshBasicMaterial());
    model.name='pier_'+part+'Drum';
    root.add(model);
  }
  const x=11,z=-16,col=w.addBox(x-.3,0,z-.3,x+.3,.9,z+.3,{mat:'metal',round:true});
  const fuel=col.drum={col,i:4,hot:true,x,z,c:.7,done:false};
  const live=new SurfaceMarks(scene,null,2),replay=live.copyTo(new Scene());
  const mark=y=>live.add(w,col,x,y,z+.3,0,0,1,.18,0);
  mark(.6);
  assert.equal(live.marks.length,0,'no plane for an unregistered cylinder');
  const store=Array.from({length:fuel.i},(_,i)=>({i,x:i,z,c:.1,hot:false}));
  const art=new HarbourDrums(scene,root,[...store,fuel]);
  const history=[],geo=live.mesh.geometry;
  let released=0;
  geo.addEventListener('dispose',()=>released++);
  live.onMark=poly=>history.push({time:history.length+1,poly});
  live.scorch(w,x,1,z);
  assert.equal(history.length,0,'blast marks only use a flat support');
  const check=(layer,y)=>{
    const {drawRange:{count},attributes:{position:p,uv}}=layer.mesh.geometry;
    assert.ok(layer.mesh.visible && count>54 && count<=p.count && p.count===uv.count);
    let depth=0;
    for(let i=0;i<count;i++) {
      const dx=p.getX(i)-x,dz=p.getZ(i)-z,dy=p.getY(i)-y;
      depth=Math.max(depth,.3-dz);
      assert.ok(Math.abs(Math.hypot(dx,dz)-.3)<.0001 && dz>0);
      assert.ok(uv.getX(i)>=0 && uv.getX(i)<=1 && uv.getY(i)>=0 && uv.getY(i)<=1);
      assert.ok(Math.abs((uv.getX(i)-.5)*.18-dx)<.00001);
      assert.ok(Math.abs((uv.getY(i)-.5)*.18-dy)<.00001);
    }
    assert.ok(depth>.01);
  };
  mark(.6);
  assert.equal(released,1);
  check(live,.6);
  replay.seek(history,1);
  check(replay,.6);
  fuel.done=true;col.maxY=.42;
  const mask=art.paint();
  live.setDrums(mask);
  assert.ok(!live.mesh.visible && replay.mesh.visible);
  mark(.2);
  check(live,.2);
  replay.setDrums(mask);
  replay.seek(history,1);
  assert.equal(replay.mesh.geometry.drawRange.count,0);
  replay.seek(history,2);
  check(replay,.2);
  replay.setDrums(0);
  replay.seek(history,1.25);
  check(replay,.6);
  check(live,.2);
  live.dispose();replay.dispose();
});

test('replay marks retain the start of a wrapped clip and use independent draw buffers',()=>{
  const tape=new ReplayTape(),world=new PhysicsWorld(),wall=world.addBox(-2,-1,-1,2,1,0);
  const live=new SurfaceMarks(new Scene(),null,4),copy=live.copyTo(new Scene()),all=[];
  let time=0;
  live.onMark=poly=>tape.surface(time,'decals',poly,live.capacity);
  const add=()=>live.add(world,wall,0,0,0,0,0,1,.2,time);
  add();
  assert.equal(tape.surfaces.decals.length,0);
  tape.recording=true;
  for(let i=0;i<300;i++) {
    time=Math.floor(i/3)*.5;
    add();all.push({time,poly:live.marks.at(-1)});
  }
  const history=tape.surfaces.decals,geometry=copy.mesh.geometry;
  assert.ok(history.length<90 && history.length>=76);
  for(const at of [49.5,37.5,38,37.99,46.6,49.5]) {
    copy.seek(history,at);
    const expected=all.filter(m=>m.time<=at).slice(-4).map(m=>m.poly);
    assert.deepEqual(copy.marks,expected);
    const version=geometry.attributes.position.version;
    copy.seek(history,at);
    assert.equal(geometry.attributes.position.version,version);
  }
  copy.seek(history,0);
  assert.ok(!copy.mesh.visible && live.mesh.visible);
  assert.notEqual(geometry,live.mesh.geometry);
  let released=0;
  geometry.addEventListener('dispose',()=>released++);
  copy.mesh.material.addEventListener('dispose',()=>released++);
  copy.dispose();assert.equal(released,2);
  tape.clear(true);
  assert.deepEqual(tape.surfaces,{decals:[],scratches:[],scorches:[],prints:[],splashes:[],fragments:[],detonations:[]});
});

function fragmentBuffer(fx) {
  const {mesh}=fx, n=mesh.count, data=[n];
  assert.equal(mesh.visible,n>0);
  assert.ok(n<=mesh.instanceMatrix.count);
  data.push(...mesh.instanceMatrix.array.subarray(0,n*16),...mesh.instanceColor.array.subarray(0,n*3));
  for(const layer of [fx.glow,fx.dust]) {
    const {instanceCount:count,attributes:a}=layer.geometry;
    assert.equal(layer.visible,count>0);
    assert.ok(count<=a.center.count);
    data.push(count);
    for(const attr of [a.center,a.axis,a.tint]) data.push(...attr.array.subarray(0,count*attr.itemSize));
  }
  assert.ok(data.every(Number.isFinite));
  return data;
}

test('impact tracks preserve thin-panel rebounds, facets and dust while seeking backwards',t=>{
  const w=new PhysicsWorld(),motion={matches:false},tape=new ReplayTape();
  w.addBox(-2,-1,-.02,2,2,0);
  w.addBox(-2,-1,.15,2,2,.17);
  w.addBox(.13,-1,-1,.15,2,1);
  const layer=new ImpactFragments(new Scene(),motion,null,null),copy=layer.copyTo(new Scene());
  let seed=32752,time=4;
  t.mock.method(Math,'random',()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296));
  layer.onMark=poly=>tape.surface(time,'fragments',poly,layer.capacity);
  tape.recording=true;
  const history=tape.surfaces.fragments;
  const frames=[];
  for(const mat of ['wood','concrete','metal']) for(const blade of [false,true]) {
    time+=1;
    layer.hit(w,time,.04,1,0,0,0,1,mat,blade);
    const {poly}=history.at(-1);
    assert.equal(!!poly.cloud,!blade);
    assert.equal(poly.metal,mat==='metal');
    assert.equal(poly.wood,mat==='wood');
    for(const dt of [.01,.04,.09,.127,.21,.27,.45,.73,.91]) {
      const now=time+dt;
      layer.update(w,now);
      frames.push([now,fragmentBuffer(layer)]);
      if(dt===.04) {
        assert.ok(layer.mesh.visible);
        assert.equal(layer.glow.visible,poly.metal);
        assert.equal(layer.dust.visible,!blade);
      }
      if(dt===.91) assert.deepEqual(fragmentBuffer(layer),[0,0,0]);
      for(const sprite of [layer.glow,layer.dust]) {
        const {instanceCount,attributes:{center,axis}}=sprite.geometry;
        for(let i=0;i<instanceCount;i++) {
          const r=Math.hypot(axis.getX(i),axis.getY(i))/Math.SQRT2;
          assert.ok(center.getZ(i)>=r && center.getZ(i)+r<=.15 && center.getX(i)+r<=.13);
        }
      }
    }
  }
  assert.ok(history.length===6 && history.some(e=>e.poly.bends?.size>0));
  const before=seed;
  for(const [at,values] of frames.reverse()) {
    copy.seek(history,at-1e-14,w);
    assert.deepEqual(fragmentBuffer(copy),values);
  }
  assert.equal(before,seed);
  copy.seek(history,4.99,w);
  assert.deepEqual(fragmentBuffer(copy),[0,0,0]);
  assert.notEqual(copy.mesh.instanceMatrix,layer.mesh.instanceMatrix);
  assert.notEqual(copy.glow.geometry,layer.glow.geometry);
  copy.dispose();layer.dispose();
});

test('thrown ground contacts kick up material by speed without consuming gun randomness',t=>{
  const world=new PhysicsWorld(),motion={matches:false},fx=new ImpactFragments(new Scene(),motion,null,null);
  const view=fx.copyTo(new Scene()),tape=new ReplayTape();
  world.addBox(-20,-1,-20,20,0,20,{ground:true});
  world.addBox(.22,0,-1,.24,1,1);
  tape.recording=true;
  t.mock.method(Math,'random',()=>assert.fail('a bounce changed the next shot'));
  const emit=(lag,force,coat,vx=10)=>{
    fx.bounce(world,2,0,0,vx,0,force,coat,.22,lag);
    return fx.history.find(s=>s.time===2-lag);
  };
  fx.onMark=(poly,lag)=>tape.surface(2,'fragments',poly,fx.capacity,lag);
  const light=emit(.01,.15,'wet'),heavy=emit(.04,1,'wet'),snow=emit(.02,.6,'snow');
  assert.ok(heavy.poly.kick>light.poly.kick && heavy.poly.n>light.poly.n);
  assert.ok(heavy.poly.ripple>light.poly.ripple && heavy.poly.ripple<.22);
  assert.equal(snow.poly.ripple,undefined);
  const history=tape.surfaces.fragments,forward=heavy.vel.slice();
  assert.deepEqual(fx.history.map(s=>s.time),[1.96,1.98,1.99]);
  assert.deepEqual(history.map(s=>s.time),[1.96,1.98,1.99]);
  const captures=[];
  for(const time of [2,2.025,2.08,2.16,2.3,2.58,3]) {
    fx.update(world,time);
    captures.push([time,fragmentBuffer(fx),fx.rings.count]);
  }
  assert.ok(captures[1][1][0]>0 && captures[1][2]===4);
  for(const [time,expected,rings] of captures.reverse()) {
    view.seek(history,time,world);
    assert.deepEqual(fragmentBuffer(view),expected);
    assert.equal(view.rings.count,rings);
  }
  view.seek(history,1.959,world);
  assert.deepEqual(fragmentBuffer(view),[0,0,0]);
  view.seek(history,1.974,world);
  assert.equal(view.rings.count,2);
  motion.matches=true;
  view.seek(history,2.03,world);
  assert.ok(view.dust.visible && !view.mesh.visible && !view.rings.visible);
  fx.reset();
  const back=emit(.04,1,'wet',-10);
  for(let i=0;i<back.poly.n*3;i+=3) assert.ok(back.vel[i]<forward[i]);
  fx.dispose();view.dispose();
});

test('replay inserts bounces and smoke release before later cues from the same step',()=>{
  const tape=new ReplayTape(),heard=[],point=new Vector3(2,0,5);
  const sound={ready:true,ctx:{state:'running'},playback:()=>({
    master:{disconnect(){}},setListener(){},
    bounce(pos,k,mat){heard.push(mat);},smokeHiss(){heard.push('smoke');},shot(){heard.push('shot');},
  })};
  const audio=new ReplayAudio({time:17,sound},tape),view={position:new Vector3(),rotation:{y:0}};
  tape.recording=true;
  tape.practice={started:true,elapsed:4};
  sound.capture('shot',point,'ar');
  sound.capture('bounce',point,'metal',.1,false,undefined,.012);
  sound.capture('bounce',point,'wet',.9,false,undefined,.032);
  sound.capture('smoke',point,undefined,undefined,false,undefined,.032);
  assert.deepEqual(tape.sounds.map(c=>c.time),[3.968,3.968,3.988,4]);
  tape.recording=false;
  audio.seek(3.96);audio.advance(3.9679,view,false);
  assert.equal(heard.length,0);
  audio.advance(3.968,view,false);audio.advance(3.968,view,false);
  assert.deepEqual(heard,['wet','smoke']);
  audio.advance(4,view,false);
  assert.deepEqual(heard,['wet','smoke','metal','shot']);
  audio.seek(3.988);audio.advance(3.988,view,false);
  assert.equal(heard.at(-1),'metal');
});

test('weather spray follows the shot, settles on contact and rewinds without rerolling recoil',t=>{
  const w=new PhysicsWorld(),motion={matches:false},live=new ImpactFragments(new Scene(),motion,null,null);
  const copy=live.copyTo(new Scene());
  w.addBox(-5,-1,-5,5,0,5,{ground:true});
  w.addBox(.18,0,-1,.21,2,1);
  let seed;
  t.mock.method(Math,'random',()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296));
  const capture=fx=>{
    const {rings}=fx, count=rings.count;
    assert.equal(rings.visible,count>0);
    return [fragmentBuffer(fx),...rings.instanceMatrix.array.slice(0,16*count),
      ...rings.geometry.attributes.color.array.slice(0,4*count)];
  };
  for(const [mat,coat] of [['concrete','wet'],['metal','snow']]) {
    const emit=dx=>{
      seed=1324;live.reset();
      const spray=dx==null ? null : {dx,dz:0,coat,room:.18};
      live.hit(w,4.25,0,0,0,0,1,0,mat,false,{spray});
      return live.history[0];
    };
    emit(null);
    const baseline=seed;
    const left=emit(-.85);
    const {poly,vel}=emit(.85);
    assert.equal(seed,baseline);
    assert.equal(poly.coat,coat);
    assert.ok(!poly.metal && !poly.wood);
    for(let i=0;i<vel.length;i+=3) {
      assert.ok(vel[i]>left.vel[i] && vel[i+1]>0);
      assert.equal(vel[i+2],left.vel[i+2]);
    }
    const saved=[],history=[{time:4.25,poly}];
    for(const at of [4.24,4.31,4.39,4.44,4.47,4.57,4.65,5.2]) {
      live.update(w,at);
      assert.ok(!live.glow.visible);
      if(at===4.31) {
        assert.ok(live.dust.visible && live.mesh.visible);
        assert.equal(live.rings.count,coat==='wet'?2:0);
        if(live.rings.visible) assert.ok(live.rings.instanceMatrix.array[0]<.18);
      }
      if(at===4.24 || at===5.2) assert.deepEqual(capture(live),[[0,0,0]]);
      saved.push([at,capture(live)]);
    }
    assert.ok(poly.stops.some(Number.isFinite));
    for(const [at,frame] of saved.reverse()) {
      copy.seek(history,at,w);
      assert.deepEqual(capture(copy),frame);
    }
    motion.matches=true;
    copy.seek(history,4.31,w);
    assert.ok(!copy.mesh.visible && !copy.rings.visible && copy.dust.visible);
    motion.matches=false;
    assert.equal(seed,baseline);
  }
  live.dispose();copy.dispose();
});

test('a strike on the seam of two panels stays on the near side after Float32 rounding',()=>{
  const w=new PhysicsWorld(),fx=new ImpactFragments(new Scene(),{matches:false},null,null);
  w.addBox(-2,-1,-2,2,0,2);
  w.addBox(.66,0,-2,.68,2,2);
  w.addBox(-2,0,.55,2,2,.57);
  assert.ok(Math.fround(.66)>.66 && Math.fround(.55)>.55);
  fx.hit(w,0,.66,0,.55,0,1,0,'concrete',false,{spray:{coat:'wet',dx:.65,dz:.65,room:0}});
  const {poly}=fx.history[0];
  fx.update(w,.5);
  for(const track of [poly.points,poly.cloud.points]) {
    for(let i=0;i<track.length;i+=3) {
      assert.ok(track[i]<.66 && track[i+1]>=0 && track[i+2]<.55);
    }
  }
  assert.ok(!fx.rings.visible);
  fx.dispose();
});

test('impact sprites clear an inclined deck and retain the frame before a burst evicts them',()=>{
  const w=new PhysicsWorld(),layer=new ImpactFragments(new Scene(),{matches:false},null,null);
  const ramp=w.addRamp(-5,-5,5,5,0,0,5,0,1);
  const normal=new Vector3(-.5,1,0).normalize(),history=[];
  let time=2;
  layer.onMark=poly=>history.push({time,poly});
  layer.hit(w,time,0,2.5,0,normal.x,normal.y,0,'metal',false);
  layer.update(w,time);
  time+=.1;
  for(let i=0;i<layer.capacity;i++) layer.hit(w,time,2,3.5,0,normal.x,normal.y,0,'wood',true);
  const copy=layer.copyTo(new Scene());
  for(const dt of [.09,.05,.01]) {
    copy.seek(history,2+dt,w);
    assert.ok(copy.dust.visible);
    for(const {geometry} of [copy.glow,copy.dust]) {
      const {center,axis}=geometry.attributes;
      for(let i=0;i<geometry.instanceCount;i++) {
        const x=center.getX(i),y=center.getY(i),z=center.getZ(i);
        const gap=(y-w.hAt(ramp,x,z))*normal.y;
        const radius=Math.hypot(axis.getX(i),axis.getY(i))/Math.SQRT2;
        assert.ok(gap>=radius && gap<1.2);
      }
    }
  }
  copy.seek(history,time,w);
  assert.ok(!copy.dust.visible && !copy.glow.visible);
  layer.dispose();copy.dispose();
});

test('dust and spark attenuation follows the eye through smoke and resets on the next seek',()=>{
  const world=new PhysicsWorld(),fx=new ImpactFragments(new Scene(),{matches:false},null,null);
  const near=new Vector3(0,1,-7),far=new Vector3(0,1,8);
  const clouds=[{x:0,cy:1,z:0,r:5.8,age:6}];
  fx.hit(world,0,0,1,-8,0,0,1,'metal',false);
  fx.update(world,.05,near,clouds);
  const sample=layer=>[layer.glow,layer.dust].map(mesh=>mesh.geometry.attributes.tint.getW(0));
  const clear=sample(fx);
  assert.ok(clear.every(x=>x>.1));
  const copy=fx.copyTo(new Scene());
  copy.seek(fx.history,.05,world,far,clouds);
  assert.ok(sample(copy).every(x=>x<.001));
  assert.deepEqual(sample(fx),clear);
  copy.seek(fx.history,.05,world,near,clouds);
  assert.deepEqual(sample(copy),clear);
  copy.seek(fx.history,.05,world,far,[]);
  assert.deepEqual(sample(copy),clear);
  fx.dispose();copy.dispose();
});

test('impact timing preserves overtakes, equal contacts, restarts and alternate barrels',()=>{
  const q=new ImpactClock(),events=[];
  let time=3;
  const send=(id,delay)=>q.schedule(time,delay,lag=>events.push([id,time-lag]));
  send('far',.25);send('near',.0625);send('second',.0625);
  q.advance(time);
  assert.deepEqual(events,[]);
  time=3.125;
  send('instant',0);
  assert.deepEqual(events,[['near',3.0625],['second',3.0625],['instant',time]]);
  q.advance(time);
  assert.equal(events.length,3);
  time=3.25;q.advance(time);
  assert.deepEqual(events[3],['far',time]);
  send('cancelled',.1);
  q.reset();q.advance(4);
  assert.equal(events.length,4);

  const muzzle=new Vector3(4,1.6,5);
  for(const length of [.12,1.5,2.5,2.6,4,12,22,60,157,420]) {
    for(const path of [0,length+15]) {
      const at=tracerContact(muzzle,4,1.6,5-length,path);
      assert.ok(Math.abs(at-tracerArrival(length,path||length))<1e-10);
      for(const draw of [length,length+.5,Math.max(.01,length-.4)]) {
        const out={};
        assert.ok(tracerSpan(out,length,0,at,path,draw));
        assert.ok(Math.abs(out.mid+out.span/2-draw)<1e-7);
        if(at>0) {
          tracerSpan(out,length,0,at-.00001,path,draw);
          assert.ok(out.mid+out.span/2<draw);
        }
      }
    }
  }
});

test('a slow step starts each arriving hit and its replay at the same particle age',()=>{
  const w=new PhysicsWorld(),live=new ImpactFragments(new Scene(),{matches:false},null,null);
  const copy=live.copyTo(new Scene()),q=new ImpactClock(),history=[];
  let now=12;
  const shots=[.17,.012,.012,.068,.095,.04,.1];
  live.onMark=(poly,lag)=>history.push({time:now-lag,poly});
  for(const [i,delay] of shots.entries()) {
    const state=prepareFragments(w,i,2,3,0,1,0,i%2?'metal':'wood',false);
    q.schedule(now,delay,lag=>live.emit(w,now,state,lag));
  }
  const frames=[];
  for(const elapsed of [0,.01,.08,.122,.2,.244,.31]) {
    now=12+elapsed;q.advance(now);live.update(w,now);
    assert.deepEqual(history.map(h=>h.time),shots.filter(t=>t<=elapsed).sort((a,b)=>a-b).map(t=>12+t));
    frames.push([now,fragmentBuffer(live)]);
  }
  for(const [time,data] of frames.reverse()) {
    copy.seek(history,time,w);
    assert.deepEqual(fragmentBuffer(copy),data);
  }
  live.dispose();copy.dispose();
});

test('a penetrated face sheds a small forward spray at tracer arrival without advancing recoil randomness',t=>{
  const w=new PhysicsWorld(),layer=new ImpactFragments(new Scene(),{matches:false},null,null);
  t.mock.method(Math,'random',()=>assert.fail('exit touched the shot random stream'));
  const t0=17, distance=4.3,end=8,delay=tracerArrival(distance,end);
  assert.ok(delay>0 && Math.abs(tracerHead(end-distance,distance,delay))<1e-6);
  const face={nx:0,ny:0,nz:-1,col:w.addBox(-2,0,-distance,2,2,-4.1,{mat:'metal'})};
  const clock=new ImpactClock();
  const emit=()=>{
    const at=t0+delay+.0001;
    clock.schedule(t0,delay,lag=>layer.exit(w,at,0,1,-distance,face,.6,0,-.8,lag));
    clock.advance(t0+delay-1e-4);
    assert.equal(layer.history.length,0);
    clock.advance(at);
  };
  emit();
  const [{poly,vel,time}]=layer.history;
  assert.ok(Math.abs(time-t0-delay)<1e-7);
  assert.equal(poly.n,5);
  assert.ok(!poly.cloud && poly.metal);
  for(let i=0;i<poly.n;i++) assert.ok(vel[3*i+2]<0);
  layer.update(w,t0+delay-1e-4);
  assert.deepEqual(fragmentBuffer(layer),[0,0,0]);
  layer.update(w,t0+delay+.033);
  const sparks=layer.glow.geometry;
  assert.ok(layer.mesh.count>0 && sparks.instanceCount===5);
  for(let i=0;i<5;i++) assert.ok(sparks.attributes.center.getZ(i)<-distance);
  layer.reset();
  w.addBox(-2,0,-5,2,2,-distance);
  emit();
  assert.ok(!layer.history.length);
  layer.dispose();
});

test('impact batches bound dense fire, react to reduced motion and release only their own buffers',()=>{
  const w=new PhysicsWorld(),scene=new Scene(),motion={matches:false};
  const layer=new ImpactFragments(scene,motion,null,null);
  for(let i=0;i<70;i++) layer.hit(w,1,i,1,0,0,0,1,i%2?'wood':'metal',false);
  assert.equal(layer.history.length,layer.capacity);
  layer.update(w,1.05);
  const full=fragmentBuffer(layer);
  assert.ok(layer.mesh.visible && layer.glow.visible && layer.dust.geometry.instanceCount===layer.capacity);
  const alpha=layer.dust.geometry.attributes.tint.getW(0);
  motion.matches=true;
  layer.update(w,1.05);
  assert.ok(!layer.mesh.visible && layer.glow.visible);
  assert.ok(layer.dust.geometry.attributes.tint.getW(0)<alpha);
  assert.ok(layer.glow.geometry.attributes.tint.getW(0)<.27);
  motion.matches=false;
  layer.update(w,1.05);
  assert.deepEqual(fragmentBuffer(layer),full);
  let disposals=0;
  for(const mesh of [layer.mesh,layer.glow,layer.dust,layer.rings]) {
    for(const r of [mesh.geometry,mesh.material]) r.addEventListener('dispose',()=>disposals++);
  }
  layer.reset();
  assert.deepEqual(fragmentBuffer(layer),[0,0,0]);
  assert.equal(layer.history.length,0);
  layer.dispose();layer.dispose();
  assert.equal(disposals,8);
  assert.equal(scene.children.length,0);
});

test('reticle replay reprojects capped spread through switches and bursts',()=>{
  const c=Object.create(Reticle.prototype),frame={};
  const heights=[320,390,844,1080,1440,2160];
  for(const hz of [25,60,144,240,480]) {
    c.reset();
    const reference=heights.map(()=>8),dt=1/hz;
    let max=0;
    for(let i=0;i<3*hz;i++) {
      const time=i*dt,kind=time<1 || time>=2 ? 'gun' : time<1.5 ? 'melee' : 'nade';
      const spread=6+5*Math.sin(13*time),projection=1.35+.4*Math.cos(6*time);
      c.advance(dt,kind,spread,projection);
      assert.ok(c.gapRays.length<=128);
      for(const [j,h] of heights.entries()) {
        // Direct pixel-space simulation at this height, clipping each
        // target before damping rather than clipping the final gap.
        const target=kind==='gun' ? 3+spread*Math.PI/180*h*.5*projection : kind==='melee' ? 7 : 12;
        reference[j]+=(Math.min(90,target)-reference[j])*(1-Math.exp(-20*dt));
        max=Math.max(max,Math.abs(reticleGap(c,h)-reference[j]));
      }
      if(i===Math.floor(hz*.75)) c.capture(frame);
    }
    assert.ok(max<.02,hz+' Hz: '+max);
    const before=heights.map(h=>reticleGap(frame,h));
    assert.ok(before.at(-1)>before[0] && before.at(-1)<=90.001);
    c.reset();c.advance(.6,'melee',0,1);
    assert.deepEqual(heights.map(h=>reticleGap(frame,h)),before);
    c.capture(frame);
    for(const h of heights) assert.ok(Math.abs(reticleGap(frame,h)-7)<.001);
  }
});

test('hit confirmations follow clip time, without accumulating age across pauses and seeks',()=>{
  const classes=new Set();
  const el={style:{},hidden:true,classList:{
    toggle(k,v){if(v) classes.add(k);else classes.delete(k);},
    remove(...names){for(const k of names) classes.delete(k);},
  }};
  for(const kill of [false,true]) {
    const mark=Object.freeze({time:11.72,kill,through:!kill,precise:true});
    const d=kill ? .42 : .2;
    assert.equal(hitLife(mark,mark.time-.0001),0);
    assert.equal(hitLife(mark,mark.time),1);
    for(const rate of [8,24,60,90,144,240]) {
      for(let i=0;i<Math.ceil(d*rate);i++) {
        const t=mark.time+i/rate;
        assert.ok(Math.abs(hitLife(mark,t)-(1-i/rate/d))<1e-10);
      }
    }
    assert.equal(hitLife(mark,mark.time+d),0);
    for(const still of [true,false]) for(const f of [0,.3,.8,1,.8,.3,0,-.1]) {
      showHit(el,mark,mark.time+d*f,still);
      assert.equal(el.hidden,f<0 || f>=1);
      if(el.hidden) { assert.equal(classes.size,0);continue; }
      assert.ok(classes.has('precise'));
      assert.equal(classes.has('kill'),kill);
      assert.equal(classes.has('through'),!kill);
      assert.equal(Number(el.style.opacity),f===.8?.5:1);
      assert.equal(el.style.transform==='none',still);
    }
    showHit(el,mark,mark.time,false);
    showHit(el,null);
    assert.ok(el.hidden && !classes.size && el.style.opacity==='0');
  }
});

test('lamp culling keeps a visible shaft or its bright lens and refits after a camera turn',()=>{
  const camera=new PerspectiveCamera(60,1,.1,90),gun=new Object3D();
  const glare=new Sprite(),beam=new Mesh(new PatrolBeam());
  glare.userData.tint=0xffffff;
  glare.scale.set(.71,.71,1);
  gun.add(glare,beam);
  let fits=0,traces=0;
  const world={raycast(){traces++;return -1;},_query(){fits++;return [];}};
  const fit=()=>patrolLamp(world,[],camera.position,gun.position,1.45,glare,beam,lampView(camera));
  gun.position.set(0,0,4);
  gun.rotation.y=Math.PI;
  fit();
  assert.ok(!beam.visible && !glare.visible && !fits && !traces);
  // The gun remains behind the viewer while the far end sweeps into view.
  gun.rotation.y=0;
  fit();
  assert.ok(beam.visible && fits===1);
  gun.position.set(4.35,0,-7);
  gun.rotation.y=-2*Math.PI/3;
  fit();
  const view=lampView(camera);
  assert.ok(!view.intersectsObject(beam) && view.intersectsSprite(glare) && glare.visible);
  camera.fov=18;camera.updateProjectionMatrix();
  const last=fits;
  fit();
  assert.ok(!glare.visible && !beam.visible && fits===last);
  camera.lookAt(gun.position);
  fit();
  assert.ok(glare.visible && beam.visible && fits===last+1);
  beam.geometry.dispose();beam.material.dispose();glare.material.dispose();
});

test('patrol lights stop at off-axis posts, ramps and cover between a body and its lens',()=>{
  const w=new PhysicsWorld(),gun=new Object3D(),body=new Vector3(),eye=new Vector3(4,1.4,-4);
  const beam={geometry:new PatrolBeam()},glare=new Object3D();
  glare.material=new MeshBasicMaterial();
  glare.userData.tint=0xfafafa;glare.position.set(0,1.4,-.5);gun.add(glare);
  const fit=clouds=>patrolLamp(w,clouds,eye,body,1.45,glare,beam);
  const {position,color}=beam.geometry.attributes;
  const corner=new Vector3(),next=new Vector3();
  const count=beam.geometry.index.count;
  const max=()=>Math.max(...Array.from({length:position.count},(_,i)=>-position.getZ(i)));
  const checkRays=()=>{
    const index=beam.geometry.index.array;
    for(let k=0;k<count;k+=3) for(let j=0;j<3;j++) {
      corner.fromBufferAttribute(position,index[k+j]);
      next.fromBufferAttribute(position,index[k+(j+1)%3]);
      corner.lerp(next,.5);
      assert.equal(w.raycast(0,1.4,-.5,corner.x,corner.y,corner.z,1),-1);
    }
  };
  fit();
  assert.ok(beam.visible && glare.visible && max()===7);
  const full=position.array.slice(),version=position.version;
  fit([{x:20,cy:2,z:20,r:5.8}]);
  assert.equal(position.version,version);
  assert.equal(color.version,0);
  // Inside the joint eye/beam box, but off every sight line to the beam.
  const aside={x:3.85,cy:1.4,z:-7.3,r:.2};
  fit([aside]);
  assert.equal(color.version,0);
  // Halfway between the viewer and one rim point. The lens stays clear.
  const edge={x:2.5,cy:1.4,z:-5.75,r:.23};
  fit([aside,edge]);
  assert.equal(color.getW(0),1);
  assert.ok(color.getW(1+8*5+4)<.8);
  fit([aside]);
  assert.ok(color.array.every(value=>value===1));
  // Deliberately put a very narrow post halfway between two edge rays.
  const angle=Math.PI/32,x=.5*Math.sin(angle),y=1.4-.5*Math.cos(angle);
  const post=w.addBox(x-.003,y-.03,-4.01,x+.003,y+.03,-3.99);
  fit();
  assert.notDeepEqual(position.array,full);
  assert.equal(max(),7);
  checkRays();
  post.noRay=true;
  fit();
  assert.deepEqual(position.array,full);
  for(const axis of [0,2]) for(const sign of [-1,1]) {
    const ramp=w.addRamp(-1.1,-6,1.1,-2,0,0,2,axis,sign);
    fit();
    assert.notDeepEqual(position.array,full);
    checkRays();
    ramp.noRay=true;
  }
  fit([{x:0,cy:1.4,z:-3.4,r:1}]);
  assert.ok(beam.visible && color.array.some(value=>value<.5));
  fit([{x:0,cy:1.4,z:-3.4,r:5.8}]);
  assert.ok(!glare.visible);
  fit();
  assert.ok(color.array.every(value=>value===1));
  w.addBox(-1,0,-.49,1,2,-.48);
  fit();
  assert.ok(!beam.visible && !glare.visible);
  beam.geometry.dispose();glare.material.dispose();
});

test('actor cover accepts only complete opaque rectangles from fixed district meshes',async()=>{
  const T=await import('three'),model=new Object3D(),pass=new ActorOcclusion();
  const make=(coords=[-2,0,-4,2,0,-4,2,3,-4,-2,3,-4])=>{
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(coords,3));
    geo.setIndex([0,1,2,0,2,3]);
    const m=new Mesh(geo,new T.MeshStandardMaterial({side:T.DoubleSide}));
    m.castShadow=true;
    model.add(m);
    return m;
  };
  make();
  make([-3,0,-2,-3,3,-2,-3,3,2,-3,0,2]);
  make().geometry.setDrawRange(0,3);
  make().geometry.setIndex([0,1,2,0,2,1]);
  make().geometry.attributes.position.setX(3,-1.99);
  make().geometry.attributes.position.setZ(1,-3.99);
  make().material.transparent=true;
  make().material.alphaTest=.01;
  make().material.depthWrite=false;
  make().material.side=T.FrontSide;
  make().position.x=1;
  make().castShadow=false;
  make().visible=false;
  await pass.build({model,conts:[],yieldIfBusy(){}});
  assert.deepEqual(pass.walls.map(w=>[w.alongX,w.plane]),[[true,-4],[false,-3]]);
});

test('occlusion keeps exposed parts, lights, shadows and custom tests, then restores the live rig',async()=>{
  const T=await import('three'),pass=new ActorOcclusion(),camera=new PerspectiveCamera(84,1,.07,200);
  const root=new Object3D(),eye=camera.position,view=new Frustum();
  const size={L40:12.2,L20:6.1,W:2.44,H:2.6};
  pass.container({x:0,y:0,z:-5,len:20,axis:0},size);
  const make=(x=0,y=1,z=0)=>{
    const m=new Mesh(new T.BoxGeometry(.2,.2,.2),new T.MeshStandardMaterial());
    root.add(m);m.position.set(x,y,z);return m;
  };
  root.position.z=-10;
  const chest=make(),gun=make(),lamp=make(),shadow=make(),custom=make(),over=make(0,6);
  lamp.material.transparent=true;shadow.castShadow=true;
  custom.intersectsFrustum=()=>true;
  const parts=[chest,gun,lamp,shadow,custom,over],original=parts.map(m=>m.intersectsFrustum);
  const g={state:'playing',camera,enemies:{list:[{group:root}]},signal:{allies:[]}};
  const draw=(x,z,playback=false)=>{
    eye.set(x,1,z);camera.lookAt(0,1,-10);
    pass.begin(g,camera,playback ? [root] : null);
    try {
      // The receiver moves after selection but before the renderer tests it.
      gun.position.x=7.96;
      root.updateMatrixWorld(true);
      view.setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      return parts.map(m=>m.intersectsFrustum(view));
    } finally {
      pass.end();
      assert.deepEqual(parts.map(m=>m.intersectsFrustum),original);
    }
  };
  for(const playback of [false,true]) {
    assert.deepEqual(draw(0,0,playback),[false,true,true,true,true,true]);
    assert.ok(draw(8,0,playback)[0]);
    assert.ok(draw(0,-5,playback)[0]); // Back faces inside the container.
    assert.ok(draw(0,-3.7,playback)[0]); // Near plane cuts through the face.
  }
  g.state='menu';
  assert.ok(draw(0,0)[0]);
});

test('flash shadow cubes follow lamp and cover changes without invalidating the sun',()=>{
  const world=new PhysicsWorld(),lamp=new PointLight(0xffc088,100,18);
  const support=world.addBox(-2,-1,-2,2,0,2,{ground:true});
  const ramp=world.addRamp(-3,-2,3,2,0,0,1.5,0,-1);
  const drum=world.addBox(-.3,0,-.3,.3,.9,.3);
  const shadows=new FlashShadows([lamp]);
  const shadow=lamp.shadow,pass={enabled:true,needsUpdate:true};
  let draws=0,released=0;
  const renderer={shadowMap:pass,getContext:()=>({isContextLost:()=>false}),render(scene){
    assert.equal(scene,shadows.scene);
    assert.ok(pass.needsUpdate && shadow.needsUpdate && !shadow.autoUpdate);
    shadow.map??={dispose(){released++;}};
    pass.needsUpdate=shadow.needsUpdate=false;
    draws++;
  }};
  lamp.position.set(1,1.5,0);
  shadows.update(renderer,world);
  assert.ok(pass.needsUpdate && draws===1);
  pass.needsUpdate=false;
  const geo=shadows.solid.geometry;
  assert.equal(geo.drawRange.count,72);
  assert.ok(geo.attributes.position.getY(4)===world.hAt(ramp,-3,-2) &&
    geo.attributes.position.getY(5)===world.hAt(ramp,3,-2));
  assert.ok(shadows.solid.intersectsFrustum(shadow.getFrustum()));
  assert.ok(!shadows.solid.intersectsFrustum({}));
  lamp.intensity*=.2;
  shadows.update(renderer,world);
  assert.equal(draws,1);
  drum.maxY=.42;
  shadows.update(renderer,world);
  assert.equal(draws,2);
  assert.ok(!pass.needsUpdate && Math.abs(geo.attributes.position.getY(12)-.42)<1e-6);
  const replay=world.copyForReplay();
  const copy=lamp.clone();
  replay.cols[2].maxY=.9;
  shadows.update(renderer,replay,null,[copy]);
  assert.ok(copy.shadow===shadow && draws===3 && lamp.shadow.map);
  assert.equal(drum.maxY,.42);
  lamp.distance=46;
  shadows.update(renderer,world);
  assert.equal(draws,4);
  lamp.position.x+=.2;
  shadows.update(renderer,world);
  assert.equal(draws,5);
  const draw=renderer.render;
  renderer.render=()=>{throw Error('interrupted shadow draw');};
  lamp.position.z=4;
  assert.throws(()=>shadows.update(renderer,world),/interrupted shadow draw/);
  assert.equal(pass.needsUpdate,false);
  renderer.render=draw;
  shadows.update(renderer,world);
  assert.equal(draws,6);
  drum.noRay=true;
  shadows.update(renderer,world);
  assert.equal(geo.drawRange.count,36);
  assert.ok(support.ground);
  shadows.setQuality('high');
  assert.ok(!shadow.map && released===1 && shadow.mapSize.x===256);
  shadows.update(renderer,world);
  shadows.release();shadows.release();
  assert.equal(released,2);
  pass.enabled=false;
  shadows.update(renderer,world);
  assert.ok(!shadow.map);
});

test('flash cover uses each barrel instance as a chain reaction plays and rewinds',()=>{
  const world=new PhysicsWorld(),shadows=new FlashShadows([new PointLight()]);
  const geom=new CylinderGeometry(.29,.29,.9,14);
  const barrels=new InstancedMesh(geom,new MeshBasicMaterial(),3);
  const pose=new Object3D(),point=new Vector3();
  const keys=[2,0,1];
  for(const i of keys) {
    const col=world.addBox(i-.3,0,-.3,i+.3,.9,.3);
    col.barrelIndex=i;
  }
  const replay=world.copyForReplay();
  const count=geom.attributes.position.count;
  for(const mask of [0,1,5,1,0]) {
    for(const c of replay.cols) {
      const i=c.barrelIndex,broken=mask&(1<<i);
      pose.position.set(i,broken?.2:.45,0);
      pose.rotation.set(broken?.12:0,i,broken?.1:0);
      pose.scale.set(broken?1.12:1,broken?.46:1,broken?1.12:1);
      pose.updateMatrix();
      barrels.setMatrixAt(i,pose.matrix);
    }
    // Keep all collider heights constant to isolate instance-only changes.
    barrels.instanceMatrix.needsUpdate=true;
    shadows.sync(replay,barrels);
    const batch=shadows.solid.geometry;
    assert.equal(batch.drawRange.count,3*geom.index.count);
    for(const [slot,i] of keys.entries()) {
      barrels.getMatrixAt(i,pose.matrix);
      for(let j=0;j<count;j++) {
        point.fromBufferAttribute(geom.attributes.position,j).applyMatrix4(pose.matrix);
        const actual=new Vector3().fromBufferAttribute(batch.attributes.position,slot*count+j);
        assert.ok(point.distanceTo(actual)<1e-6);
      }
    }
    const revision=shadows.revision;
    shadows.sync(replay,barrels);
    assert.equal(shadows.revision,revision);
  }
  shadows.release();
  barrels.dispose();geom.dispose();barrels.material.dispose();
});

test('ground pressure stops on its own deck and at thin cover between spoke samples',()=>{
  const scene=new Scene(),front=new PressureFront(scene,1);
  for(const axis of [0,2]) for(const sign of [-1,1]) {
    const w=new PhysicsWorld(),floor=w.addRamp(-4,-3,5,4,0,0,3,axis,sign);
    const height=w.hAt(floor,0,0);
    w.addBox(.872,0,-3,.881,5,4);
    w.addBox(-1.202,0,.011,-1.2,5,.019);
    const path=pressureFootprint(w,0,height+.11,0);
    assert.ok(path && !pressureFootprint(w,0,height+2,0));
    let samples=0;
    for(const t of [0,.015,.04,.06,.09,.15,.24,.35,.46,.49]) {
      front.count=0;front.add(path,t,1);front.show();
      const mesh=front.mesh,{drawRange,index}=mesh.geometry;
      assert.equal(mesh.visible,front.count>0);
      assert.equal(drawRange.count,front.count*2);
      for(let i=0;i<drawRange.count;i++) {
        const j=index.array[i];
        assert.ok(j<front.count);
        const x=front.points.getX(j),y=front.points.getY(j),z=front.points.getZ(j);
        assert.ok(x<=.872 && x>=-4.0001 && z>=-3.0001 && z<=4.0001);
        assert.ok(Math.abs(y-w.hAt(floor,x,z)-.03)<1e-5);
        assert.ok(w.raycast(0,height+.03,0,x,y-height-.03,z,1,floor,{})<0);
        samples++;
      }
    }
    assert.ok(samples>1500 && !front.mesh.visible);
    assert.ok(path.room.some(r=>r<.88));
  }
  front.dispose();
  assert.equal(scene.children.length,0);
});

test('detonation tracks keep soot after the flash, seek with smoke and retain no live lights',()=>{
  const w=new PhysicsWorld(),motion={matches:false},eye=new Vector3(0,1.6,5);
  // The fastest embers can travel 28.6 m before burning out.
  w.addBox(-32,-1,-32,32,0,32,{ground:true});
  w.addBox(-5,1.9,-3,5,1.92,3);
  const scene=new Scene(),fx=new Detonations(scene,motion,null),copy=fx.copyTo(new Scene());
  const tape=new ReplayTape();tape.recording=true;
  fx.onMark=poly=>tape.surface(4,'detonations',poly,fx.capacity);
  const lights=[{light:new PointLight()}],history=tape.surfaces.detonations;
  const read=layer=>{
    const geo=layer.embers.geometry;
    const values=[layer.front.count,geo.instanceCount];
    for(const m of layer.volumes.pool) if(m.visible) {
      const u=m.material.uniforms;
      values.push(...m.position.toArray(),m.scale.x,...u.burn.value.toArray(),u.age.value,...u.grid.value.toArray());
    }
    for(let i=0;i<geo.instanceCount;i++) {
      const {center,axis,tint}=geo.attributes;
      const x=center.getX(i),y=center.getY(i),z=center.getZ(i);
      assert.ok(y>=0 && !(y>=1.9 && y<=1.92 && Math.abs(x)<5 && Math.abs(z)<3));
      values.push(x,y,z,axis.getX(i),tint.getX(i),tint.getW(i));
    }
    assert.ok(values.every(Number.isFinite));
    return values;
  };
  fx.hit(w,4,0,.11,0);
  assert.equal(history.length,1);
  assert.ok(history[0].poly.space);
  const frames=[];
  for(const t of [4,4.032,4.107,4.25,4.73,5.25,6.1,7.85]) {
    clearLights(lights);
    fx.update(w,t,eye,[],'low',lights);
    assert.equal(lights[0].light.intensity>0,t<4.42);
    frames.push([t,read(fx)]);
  }
  assert.deepEqual(read(fx),[0,0]);
  for(const [time,values] of frames.reverse()){
    copy.seek(history,time,w,eye,[],'high');
    assert.deepEqual(read(copy),values);
  }
  copy.seek(history,4.107,w,eye,[],'high');
  const uniforms=copy.volumes.pool[0].material.uniforms;
  assert.ok(copy.front.mesh.visible && uniforms.layers.value===12);
  const gain=uniforms.burn.value.x;
  const clouds=[{x:0,cy:1,z:3,r:3.5}];
  copy.seek(history,4.107,w,eye,clouds,'low');
  assert.ok(uniforms.burn.value.x<gain*.1 && uniforms.layers.value===6);
  motion.matches=true;
  copy.seek(history,4.107,w,eye,[],'med');
  assert.ok(!copy.front.mesh.visible && uniforms.burn.value.x<gain*.2 && uniforms.burn.value.z===0);
  copy.seek(history,3.99,w,eye,[],'med');
  assert.deepEqual(read(copy),[0,0]);
  for(let i=0;i<26;i++) fx.hit(w,9,0,.11,0);
  fx.update(w,9.05,eye,[],'med');
  assert.equal(fx.history.length,fx.capacity);
  assert.ok(fx.embers.geometry.instanceCount<=fx.embers.geometry.attributes.center.count);
  assert.equal(fx.volumes.pool.length,fx.capacity);
  fx.reset();assert.deepEqual(read(fx),[0,0]);
  copy.dispose();fx.dispose();fx.dispose();
  assert.equal(scene.children.length,0);
});

test('chains share a layer budget only through open space, fixed at ignition for both clips',()=>{
  const world=new PhysicsWorld(),scene=new Scene(),eye=new Vector3(0,1.65,5);
  const layer=new Detonations(scene,{matches:false},null),review=layer.copyTo(new Scene());
  const wall=world.addBox(-4,0,-.01,4,4,.01);
  const history=[];let time=1;
  layer.onMark=poly=>history.push({time,poly});
  for(const [x,z] of [[0,.2],[0,-.2],[.15,.2],[.3,.2]]) {
    layer.hit(world,time,x,.1,z);
    layer.update(world,time,eye,[],'high');
    time+=.1;
  }
  const counts=fx=>fx.volumes.pool.filter(m=>m.visible).map(m=>m.material.uniforms.layers.value);
  assert.deepEqual(counts(layer),[4,6,12,12]);
  wall.noRay=true;
  review.seek(history,1.3,world,eye,[],'high');
  assert.deepEqual(counts(review),counts(layer));
  review.seek(history,1.1,world,eye,[],'high');
  assert.deepEqual(counts(review),[12,12]);
  time=2.9;
  layer.hit(world,time,0,.1,.2);
  layer.update(world,time,eye,[],'high');
  assert.equal(counts(layer)[0],12);
  layer.dispose();review.dispose();
});

test('water starts beyond the concrete quay face and only on the pier',()=>{
  const map={key:'pier',bounds:{maxZ:42}};
  const time=(z,dy=-.3,dz=.8,limit=80)=>waterHit(map,-2.6,1.6,z,dy,dz,limit);
  assert.ok(Math.abs(time(40)-14)<1e-7);
  assert.equal(time(29),null);
  assert.equal(time(40,.3),null);
  assert.equal(time(40,-.3,.8,13.5),null);
  assert.equal(time(40,-.3,-.8),null);
  for(const key of ['souk','summit']) {map.key=key;assert.equal(time(40),null);}
});

test('water rings and drops are bounded, stay on the water and seek exactly across an impact',()=>{
  const motion={matches:false},fx=new WaterImpacts(new Scene(),motion),copy=fx.copyTo(new Scene());
  const tape=new ReplayTape();tape.recording=true;
  let time=4;
  fx.onMark=poly=>tape.surface(time,'splashes',poly,fx.capacity);
  fx.hit(time,0,-2.6,43,43,0,-1,0,false);
  assert.equal(tape.surfaces.splashes.length,0);
  for(let i=0;i<32;i++) {
    time=4+i/64;
    fx.hit(time,i*.3,-2.6,43.001,43,-1,-17,-6,true);
  }
  const history=tape.surfaces.splashes;
  assert.equal(history.length,32);
  assert.equal(fx.history.length,20);
  const geometry=layer=>{
    assert.ok(layer.n<=layer.pos.count && layer.k<=layer.indices.count);
    const index=layer.indices.array.slice(0,layer.k);
    assert.ok(index.every(i=>i<layer.n));
    const points=layer.pos.array.slice(0,layer.n*3);
    for(let i=0;i<points.length;i+=3) {
      if(!(Number.isFinite(points[i]) && points[i+1]>=-2.6 && points[i+2]>=43)) assert.fail('Spray left the water');
    }
    return [points,index,layer.color.array.slice(0,layer.n*4)];
  };
  fx.update(4.61);
  const live=geometry(fx);
  copy.seek(history,4.61);
  assert.deepEqual(geometry(copy),live);
  copy.seek(history,3.99);
  assert.ok(!copy.mesh.visible && copy.mesh.geometry.drawRange.count===0);
  copy.seek(history,4.01);
  assert.ok(copy.mesh.visible && copy.n<fx.n);
  copy.seek(history,4.61);
  assert.deepEqual(geometry(copy),live);
  // Addition of the clip origin can move an exact boundary by one ULP.
  for(const dt of [.115,.23,.45,.56,.92,1.4]) {
    copy.seek(history,time+dt-1e-14);
    const before=geometry(copy);
    copy.seek(history,time+dt+1e-14);
    assert.deepEqual(geometry(copy),before);
  }
  copy.seek(history,4.61);
  motion.matches=true;
  copy.seek(history,4.61);
  assert.ok(copy.k<fx.k/2);
  copy.seek(history,6.1);assert.ok(!copy.mesh.visible);
  assert.ok(fx.mesh.visible);
  fx.reset();assert.ok(!fx.mesh.visible && !fx.history.length);
  const scene=copy.scene;copy.dispose();assert.equal(scene.children.length,0);
});

test('small water rings stay ordered and cannot evict bullet or grenade splashes',()=>{
  const motion={matches:false},fx=new WaterImpacts(new Scene(),motion),copy=fx.copyTo(new Scene());
  const all=[];
  fx.onMark=(poly,lag)=>all.push({time:2-lag,poly});
  for(let i=0;i<20;i++) fx.hit(2,i,-2.6,45,43,0,-14,4,true,.06+i*.002);
  const large=new Set(fx.history.map(e=>e.poly));
  for(let j=0;j<34;j++) fx.hit(2,-j,-2.6,43.01,43,2,-10,1,false,(j*7%34)*.003,.051);
  assert.equal(fx.history.length,fx.capacity);
  assert.equal(fx.history.filter(e=>large.has(e.poly)).length,20);
  const drops=fx.history.filter(e=>e.poly.brass);
  assert.equal(drops.length,10);
  assert.ok(drops.every(e=>e.poly.size<.25 && e.time>=2-.027));
  assert.ok(fx.history.every((e,i)=>!i || e.time>=fx.history[i-1].time));
  all.sort((a,b)=>a.time-b.time);
  for(const age of [0,.09,.17,.55,.56,1,.1]) {
    fx.seek(fx.history,2+age);
    copy.seek(all,2+age);
    assert.ok(fx.n<=fx.pos.count && fx.k<=fx.indices.count);
    assert.equal(fx.k,copy.k);
    assert.deepEqual(fx.pos.array.slice(0,fx.n*3),copy.pos.array.slice(0,copy.n*3));
  }
  const first=drops[0];
  fx.seek([first],first.time+.01);
  const busy=fx.k;motion.matches=true;
  fx.seek([first],first.time+.01);assert.ok(fx.k>0 && fx.k<busy);
  fx.seek([first],first.time+.56);assert.equal(fx.k,0);
});

test('a sinking grenade stops at the water even between two slow display frames',()=>{
  const path={x:0,y:-2.31,z:63,vx:4,vy:-17,vz:8};
  const {game,grenades,gr,guide}=throwFixture(path,'frag');
  game.map={key:'pier',bounds:{maxZ:42}};
  game.fx={splash(){}};
  game.player.alive=true;
  guide.update(game);
  assert.ok(guide.water && !guide.danger);
  const last=new Vector3().fromArray(guide.mesh.instanceMatrix.array,(guide.mesh.count-1)*16+12);
  assert.ok(last.distanceTo(guide.end)<1e-5);
  const flight=gr.flight=new GrenadeFlight(gr);
  gr.fuse=3;
  grenades.update(.05);
  assert.ok(gr.done && flight.sunk && flight.end===.05 && guide.end.distanceTo(gr)<1e-7);
  assert.equal(gr.y,-2.6+grenades.R);
  const mark=flight.keys.at(-1),v=new Vector3();
  assert.ok(mark.age<flight.end && mark.rest);
  for(let i=0;i<=50;i++) {
    flight.position(v,i/1000);
    assert.ok(v.y>=gr.y && v.z<=gr.z+1e-7);
  }
});

test('smoke already open when the canister sinks dissipates and no longer blocks the pier',()=>{
  const path={x:0,y:-2.38,z:60,vx:1,vy:-12,vz:5};
  const {game,grenades,gr}=throwFixture(path,'smoke');
  const splashes=[];
  game.fx={splash:(...args)=>splashes.push(args)};
  game.player.alive=false;
  grenades.pop(gr,0);
  gr.cloud.age=2;
  grenades.update(.02);
  assert.ok(gr.dead && gr.done && gr.cloud.sunk===2);
  assert.equal(splashes.length,1);
  assert.equal(splashes[0].at(-1),true);
  const radius=gr.cloud.r;
  grenades.update(.32);
  assert.ok(gr.cloud.r>0 && gr.cloud.r<radius);
  grenades.update(.43);
  assert.ok(!grenades.clouds.length && !grenades.list.length);
  assert.equal(splashes.length,1);
});

test('a sinking frag does not dislodge a beacon defender',()=>{
  const {game,scan,guard}=signalHazard();
  const predict=game.grenades.predict;
  game.grenades.predict=()=>false;
  assert.equal(scan(),null);
  assert.equal(scan(.7),null);
  game.grenades.predict=predict;
  assert.ok(scan());
  assert.ok(scan(.7).goal);
  guard.repathT=1;
  game.grenades.predict=()=>false;
  assert.equal(scan(),null);
  assert.equal(guard.repathT,0);
});

test('blast marks follow ramp normals and skip round props and unsupported air bursts', () => {
  for (const axis of [0,2]) for (const sign of [-1,1]) {
    const w=new PhysicsWorld(), c=w.addRamp(-2,-2,2,2,0,0,2,axis,sign);
    const batch=new SurfaceMarks(new Scene(),null,6);
    batch.scorch(w,0,3,0);
    assert.equal(batch.marks.length,0);
    const drum=w.addBox(-.3,1,-.3,.3,1.42,.3);
    drum.round=true;
    batch.scorch(w,0,1.5,0);
    assert.equal(batch.marks.length,0);
    batch.scorch(w,0,1.5,0,drum);
    assert.equal(batch.marks.length,1);
    const normal=new Vector3(0,1,0).setComponent(axis,-.5*sign).normalize();
    for (const p of batch.marks[0]) {
      const q=new Vector3(p.x,p.y,p.z).addScaledVector(normal,-.002);
      assert.ok(Math.abs(q.x)<2.000002 && Math.abs(q.z)<2.000002);
      assert.ok(Math.abs(q.y-w.hAt(c,q.x,q.z))<1e-5);
    }
  }
});

function footprintFixture(key) {
  const world=new PhysicsWorld(), bounds={minX:-50,minZ:-50,maxX:50,maxZ:50};
  const groundCol=world.addBox(-60,-5,-60,60,0,60,{ground:true});
  const body={pos:new Vector3(),vel:new Vector3(0,0,-5),groundCol,onGround:true,landed:0};
  const game={map:{world,bounds,key},time:0,player:{body}};
  const legs=[-.095,.095].map(x=>{
    const boot=new Object3D();
    boot.position.set(x,.15,0);
    return {boot,stance:.6};
  });
  const layer=new Footprints(new Scene(),{matches:false});
  const follow=(time,turns=0)=>{
    game.time=time;
    const step=rig.contact.sample(time,rig,turns*Math.PI);
    if(step) layer.stamp(game,rig,step);
  };
  const rig={body,legs,contact:new FootContact()};
  return {layer,body,legs,follow,world};
}

test('footprints take one contact per stride, including reverse acceleration and hard landings',()=>{
  const {layer,legs,body,follow}=footprintFixture('pier');
  assert.equal(layer.mesh,undefined);
  legs[0].stance=1;
  follow(.01,-.01);
  legs[0].stance=.6;
  follow(.14,-.46);
  follow(.41,-1.45);
  assert.equal(layer.marks.length,2);
  const [right,left]=layer.marks;
  assert.ok(right.weight<0 && left.weight>0 && left.ripple>0);
  assert.ok(Math.abs(right.z+.044)<1e-6 && Math.abs(right.x-.095)<1e-6);
  body.onGround=false;
  follow(.8,-2.52);
  assert.equal(layer.marks.length,2);
  body.onGround=true;body.landed=7;
  follow(1,-2.52);follow(1,-2.52);follow(1.03,-2.52);
  assert.equal(layer.marks.length,4);
  layer.draw(1.03);
  assert.equal(layer.mesh.count,4);
  const version=layer.mesh.instanceMatrix.version;
  layer.motion.matches=true;
  layer.draw(1.65);
  assert.equal(layer.mesh.material.uniforms.still.value,true);
  assert.equal(layer.mesh.instanceMatrix.version,version);
  layer.draw(3.3);
  assert.equal(layer.mesh.visible,false);
  assert.equal(layer.mesh.count,0);
  layer.dispose();
});

test('only brisk open-air steps and landings scatter material inside the available room',()=>{
  const body={height:1.8,vel:new Vector3(3,0,1),landed:0};
  const mark={x:2,z:-3,yaw:.4,weight:.8},point={},copy={};
  assert.equal(sprayAt(mark,body,false,.3,'pier'),undefined);
  body.vel.set(7,0,-2);
  body.height=1.15;
  assert.equal(sprayAt(mark,body,false,.3,'pier'),undefined);
  body.height=1.8;
  const sites=['pier','souk','summit'];
  for(const site of sites) for(const room of [.17,.241,.42]) for(const sign of [-1,1]) {
    mark.weight=sign*.85;
    body.landed=9;
    mark.spray=sprayAt(mark,body,true,room,site);
    for(let i=0;i<8;i++) {
      assert.equal(sampleGrain(point,mark,i,-.01),false);
      assert.equal(sampleGrain(point,mark,i,.44),false);
      for(let j=0;j<44;j++) {
        if(!sampleGrain(point,mark,i,j*.01)) break;
        const {x,y,z,ax,ay,az,radius}=point,reach=Math.hypot(ax,ay,az);
        assert.ok(radius>0 && reach>=radius && y>reach);
        assert.ok(Math.hypot(x-mark.x,z-mark.z)+reach<room);
        sampleGrain(copy,mark,i,j*.01);
        assert.deepEqual(copy,point);
      }
    }
  }
});

test('practice carries the remaining age of warm-up footsteps onto the scoring clock once',()=>{
  const {layer,follow}=footprintFixture('summit'), tape=new ReplayTape();
  tape.recording=true;
  const round=tape.practice=new RangeRound('summit','hard');
  const game={time:9,rangeMode:true,range:{round}};
  layer.onMark=(poly,lag)=>tape.surface(game.time,'prints',poly,layer.capacity,lag);
  follow(.25,1);follow(7,2);follow(8.95,3);
  assert.equal(tape.surfaces.prints.length,0);
  assert.equal(layer.sync(game),9);
  round.shoot(null);
  layer.draw(layer.sync(game));
  const history=tape.surfaces.prints;
  assert.equal(history.length,2);
  assert.ok(history.every(h=>h.time===0 && h.poly.time<0));
  const copy=layer.copyTo(new Scene());
  const read=f=>Array.from(f.spray.mesh.geometry.attributes.center.array.slice(0,
    4*f.spray.mesh.geometry.instanceCount));
  for(const t of [0,.05,.4,2,5,6.5]) {
    round.elapsed=t;game.time=9+.73*t;
    layer.draw(layer.sync(game));copy.seek(history,t);
    assert.deepEqual(layer.marks,copy.marks);
    assert.deepEqual(read(layer),read(copy));
    assert.equal(history.length,2);
  }
  copy.seek(history,0);
  assert.ok(copy.spray.mesh.visible);
  copy.seek(history,0,null,new Vector3(0,1,-9),[{x:0,cy:1,z:-4.5,r:5}]);
  assert.equal(copy.spray.mesh.visible,false);
  layer.reset();
  assert.ok(!layer.timed && !layer.spray.mesh.visible);
  copy.dispose();layer.dispose();
});

test('backpedalling enters a lengthening stance once and ignores a retreating edge',()=>{
  const {layer,legs,body,follow}=footprintFixture('souk');
  legs[0].stance=.5;
  follow(.02,-.35); // phase minus stance is still above -1
  assert.equal(layer.marks.length,0);
  legs[0].stance=.77;
  follow(.2,-.41); // slowing brings the boot down sooner
  assert.equal(layer.marks.length,1);
  assert.ok(layer.marks[0].weight<0);
  legs[0].stance=.45;
  follow(.39,-.5);
  legs[0].stance=.75;
  follow(.57,-.63);
  assert.equal(layer.marks.length,1);
  follow(.8,-1.3);
  assert.equal(layer.marks.length,2);
  assert.ok(layer.marks[1].weight>0);
  body.onGround=false;
  follow(1,-2.3);
  body.onGround=true;
  follow(1.2,-2.3);
  assert.equal(layer.marks.length,2);
  layer.dispose();
});

test('steps retain their contact off the pavement and restart at the respawn phase',()=>{
  const {layer,body,legs}=footprintFixture('summit');
  const contact=new FootContact(), rig={body,legs};
  body.pos.set(-2,5,11);body.groundCol={mat:'metal'};
  const phase=1.49*Math.PI;
  contact.reset(phase);
  assert.equal(contact.sample(.01,rig,phase+.1),null);
  legs[0].boot.position.set(-2.1,5.15,11.35);
  const foot=contact.sample(.3,rig,2.05*Math.PI);
  assert.equal(foot.foot,0);
  assert.ok(foot.point.distanceTo(new Vector3(-2.1,5,11.306))<1e-6);
  layer.stamp({player:{body},time:.3},rig,foot);
  assert.equal(layer.marks.length,0);
  assert.equal(contact.sample(.3,rig,2.05*Math.PI),null);
  body.landed=8;
  const landing=contact.sample(.82,rig,2.99*Math.PI);
  assert.ok(landing.landing && landing.point.equals(body.pos));
  assert.equal(contact.sample(.83,rig,3.01*Math.PI),null);
  body.landed=0;
  assert.equal(contact.sample(.87,rig,4.01*Math.PI),null);
  contact.reset(2.93*Math.PI);
  assert.equal(contact.sample(.03,rig,3.01*Math.PI).foot,1);
  layer.dispose();
});

test('a rear sole on pavement keeps its sound and print until it reaches the ramp',()=>{
  const {layer,legs,body,world}=footprintFixture('pier');
  const pavement=body.groundCol, contact=new FootContact(),rig={legs,body};
  const ramp=world.addRamp(0,-3,4,3,0,0,2,0,1,{mat:'metal'});
  body.pos.set(.01,.18,0);
  body.groundCol=ramp;
  legs[1].boot.position.set(-.33,.15,0);
  const game={player:{body},map:{world,key:'pier',bounds:{minX:-5,maxX:5,minZ:-5,maxZ:5}},time:.3};
  const back=contact.sample(game.time,rig,Math.PI,world);
  assert.equal(back.surface,pavement);
  layer.stamp(game,rig,back);
  assert.equal(layer.marks.length,1);
  assert.ok(layer.marks[0].ripple>0);
  legs[0].boot.position.set(.32,.31,0);
  game.time=.6;
  const front=contact.sample(game.time,rig,2*Math.PI,world);
  assert.equal(front.surface,ramp);
  layer.stamp(game,rig,front);
  assert.equal(layer.marks.length,1);
  assert.equal(body.groundCol,ramp);
  layer.dispose();
});

test('tracks stay on exposed pavement and can seek back before the live buffer wraps',()=>{
  const {layer,legs,body,world,follow}=footprintFixture('summit');
  const history=[], copy=layer.copyTo(new Scene());
  layer.onMark=poly=>history.push({time:poly.time,poly});
  const roof=world.addBox(-1,3,-1,1,3.1,1);
  follow(.2,1);
  assert.equal(history.length,0);
  roof.noRay=true;
  legs[0].boot.position.y+=.05;
  follow(.4,2);
  assert.equal(history.length,0);
  legs[0].boot.position.y-=.05;
  body.groundCol=roof;
  follow(.6,3);
  assert.equal(history.length,0);
  body.groundCol=world.cols[0];
  for(let j=4;j<220;j++) follow(.2*j,j);
  layer.draw(44);
  const live=layer.marks.slice();
  copy.seek(history,.79);
  assert.equal(copy.marks.length,0);
  copy.seek(history,32);
  assert.ok(copy.marks.length>20 && copy.marks.every(m=>m.time<=32 && m.time+m.life>32));
  copy.seek(history,1.01);
  assert.equal(copy.marks.length,2);
  assert.equal(copy.marks[0],history[0].poly);
  assert.equal(copy.marks[0].ripple,0);
  assert.notEqual(copy.mesh.geometry,layer.mesh.geometry);
  assert.deepEqual(layer.marks,live);
  copy.reset();
  assert.ok(!copy.mesh.visible && !copy.marks.length);
  layer.dispose();copy.dispose();
});

test('windblown rain hits railings before a lower ramp and clips above thin roofs',()=>{
  const w=new PhysicsWorld();
  w.addBox(-4,-2,-4,4,0,4,{ground:true});
  assert.equal(rainStop(w,0,0),0);
  const rail=w.addBox(.36,2,.18,.44,3,.26);
  w.addRamp(-5,-3,5,3,0,0,4,0,1);
  assert.equal(rainStop(w,0,0),3);
  rail.noRay=true;
  assert.ok(Math.abs(rainStop(w,0,0)-2/(1-.4*3.4/25))<1e-6);
  w.addBox(.59,3,.334,.61,5,.337);
  const contact=rainStop(w,0,0);
  assert.ok(contact>4.39 && contact<4.45,'short horizontal overlap between tips');
  w.addBox(-3,6,-2,3,6.01,2);
  assert.equal(rainStop(w,0,0),6.01);
  w.addBox(-4,7,-4,4,12,4,{noRay:true});
  assert.equal(rainStop(w,0,0),6.01);
});

test('the launch follows a closed course, keeping the wash off the freighter and under the bow',()=>{
  const boat=new Object3D(),launch=new HarbourLaunch(new Scene(),boat,-2.6);
  const {wake}=launch, pos=wake.geometry.attributes.position;
  const last=new Vector3(),forward=new Vector3(),delta=new Vector3();
  const n=1200;
  for(let i=0;i<=n;i++) {
    launch.sample(launchPeriod*i/n,true);
    const p=boat.position;
    if(i) {
      delta.subVectors(p,last).setY(0);
      assert.ok(Math.abs(delta.length()*n/launchPeriod-3.45)<.001);
      forward.set(1,0,0).applyQuaternion(boat.quaternion).setY(0);
      assert.ok(forward.normalize().dot(delta.normalize())>.999);
    }
    assert.ok(wake.visible && wake.position.y===-2.6);
    for(let j=0;j<pos.count;j+=7) {
      const z=wake.position.z+pos.getZ(j);
      assert.ok(pos.getY(j)>0 && pos.getY(j)<.2 && z>74 && z<109.5);
    }
    last.copy(p);
  }
  assert.ok(Math.abs(last.x+94)<1e-7 && Math.abs(last.z-82)<1e-7);
  launch.sample(63,true);
  const bend=pos.array.slice();
  launch.sample(90,false);
  assert.ok(!wake.visible);
  launch.sample(63,true);
  assert.deepEqual(pos.array,bend);
});

test('both articulated cabins hang from their pivots and the paired sheaves follow the wire on rewind',async()=>{
  const T=await import('three'),root=new Scene();
  const knots=[];
  for(const side of [-1,1]) for(let x=-90;x<=90;x+=5) for(const dir of [-1,1])
    knots.push(new Vector3(x,cableHeight(x)+dir*.052,25+.14*x+side*2.32));
  const wire=new T.Mesh(new T.BufferGeometry().setFromPoints(knots));
  // Exercise the decoded positions, including a small quantization
  // offset from the original analytic path.
  wire.position.set(0,.012,-.01);
  root.add(wire);
  const parts={Ropeway:wire};
  for(const name of ['CableCarTruck','CableCarWheel','CableCar1','CableCar-1']) {
    const part=parts[name]=new T.Mesh(new T.BoxGeometry(),new MeshBasicMaterial());
    part.name=name;
    root.add(part);
  }
  const get=name=>parts[name];
  const rig=new Ropeway(get);
  const m=new T.Matrix4(),u=new Vector3(),q=new Vector3(),pin=new Vector3();
  const sample=t=>{
    rig.sample(t);
    for(const [i,cab] of rig.cabins.entries()) {
      rig.trucks.getMatrixAt(i,m);
      u.setFromMatrixColumn(m,1);
      pin.set(0,-.51,0).applyMatrix4(m);
      cab.updateMatrix();
      assert.ok(q.set(0,3.32,0).applyMatrix4(cab.matrix).distanceTo(pin)<1e-5);
      for(let j=0;j<2;j++) {
        rig.wheels.getMatrixAt(i*2+j,m);
        q.setFromMatrixPosition(m).addScaledVector(u,-.27);
        assert.ok(Math.abs(q.y-.012-cableHeight(q.x))<1e-5);
        assert.ok(Math.abs(q.z+.01-25-.14*q.x-(i?2.32:-2.32))<1e-5);
      }
    }
    return rig.wheels.instanceMatrix.array.slice();
  };
  const start=sample(13.8);
  for(let j=0;j<=270;j++) sample(j/2);
  assert.deepEqual(start,sample(13.8));
});

test('rain and ripples can seek backwards without sampling random numbers or leaking through a roof',()=>{
  const w=new PhysicsWorld(),eye=new Vector3(3,1.6,3);
  const bounds={minX:-60,minZ:-60,maxX:60,maxZ:60};
  let seed=3,calls=0;
  const rain=new PierRain(new Scene(),()=>{
    calls++;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  });
  const init=calls;
  const sample=(time,world=w)=>{
    rain.sample(time,eye,world,bounds,true);
    const points=rain.streaks.geometry.drawRange.count;
    const {position,rise}=rain.streaks.geometry.attributes;
    for(let i=0;i<points;i+=2) {
      const h=rise.getX(i+1);
      assert.equal(rise.getX(i),0);
      assert.ok(h>0 && h<=1.150001);
      assert.ok(Math.abs(position.getY(i+1)-position.getY(i)-h)<4e-6);
      assert.ok(Math.abs(position.getX(i+1)-position.getX(i)-3.4*h/25)<4e-6);
      assert.ok(Math.abs(position.getZ(i+1)-position.getZ(i)-1.9*h/25)<4e-6);
    }
    return [rain.coords.slice(0,points*3),rain.circles.instanceMatrix.array.slice(0,rain.circles.count*16),
      rain.circles.instanceColor.array.slice(0,rain.circles.count*3)];
  };
  const start=sample(32.431);
  assert.ok(start[0].length>4000 && start[2].length>0);
  const copies=sample(32.431);
  assert.deepEqual(start,copies);
  const roof=w.copyForReplay();
  roof.addBox(-50,4,-50,50,4.1,50);
  const [drops,marks]=sample(32.431,roof);
  assert.ok(drops.length>0 && drops.length<start[0].length);
  assert.equal(marks.length,0);
  for(let j=1;j<drops.length;j+=3) assert.ok(drops[j]>=4.1);
  assert.deepEqual(sample(32.431),start);
  eye.set(-21,6,-21);
  sample(1.1);
  eye.set(3,1.6,3);
  assert.deepEqual(sample(32.431),start);
  assert.equal(calls,init,'no gameplay RNG when scrubbing');
  rain.sample(33,eye,w,bounds,false);
  assert.ok(!rain.streaks.visible && !rain.circles.visible && !rain.circles.count);
});

test('weather reaches the first exposed surface above an underpass or slope', () => {
  const w=new PhysicsWorld();
  w.addBox(-20,-1,-20,20,0,20,{ground:true});
  w.addBox(-10,0,-10,10,50,10,{noRay:true});
  w.addBox(-3,4,-3,3,4.3,3);
  w.addRamp(3,-2,13,2,0,0,4.3,0,-1);
  assert.equal(w.groundAt(0,0,.2,2),0);
  assert.equal(w.skySurface(0,0),4.3);
  assert.equal(w.skySurface(6,-4),0);
  assert.equal(w.skySurface(8,1),2.15);
  const drum=w.addBox(6,0,-5,7,1,-4);
  drum.drum={done:false};
  assert.equal(w.skySurface(6.5,-4.5),1);
  drum.drum.done=true; drum.maxY=.42;
  assert.equal(w.skySurface(6.5,-4.5),.42);
});

test('grenade ticks stay on the fuse clock, even on uneven frames with motion reduced',()=>{
  for(const dt of [[.04],[1/30],[1/60],[1/120],[1/240],[.04,.013,.031,.019]]) {
    const ticks=[], grenades=Object.create(Grenades.prototype);
    const gr={type:'frag',rest:true,x:2,y:1.5,z:1,sx:0,sz:0,age:0,fuse:3,tickT:0,
      mesh:{position:new Vector3(),rotation:{}},blink:{}};
    grenades.list=[gr]; grenades.clouds=[];
    grenades.explode=()=>{};
    grenades.game={player:{alive:true,eye:new Vector3()},scene:{remove(){}},reduceMotion:{matches:true},
      sound:{nadeTick(hot,pos){ticks.push([pos.age,hot]);}}};
    for(let i=0;grenades.list.length && i<750;i++) {
      grenades.update(dt[i%dt.length]);
      assert.equal(gr.blink.visible,true);
    }
    assert.ok(gr.done);
    assert.equal(ticks.length,16);
    for(let i=0;i<ticks.length;i++) {
      const [time,hot]=ticks[i], expected=i<7 ? i*.3 : 2+(i-7)*.12;
      assert.equal(hot,i>=7);
      assert.ok(time>=expected-1e-8 && time<=expected+Math.max(...dt)+1e-8);
    }
  }
});

test('the release stops on the near side of a rail and preserves the last combat probe',()=>{
  const eye=new Vector3(0,1.64,0),probe={};
  for(const drop of [THROW.drop,THROW.soft.drop]) {
    const world=new PhysicsWorld(), y=eye.y-drop, x=THROW.side;
    const reach=()=>clearReach(world,probe,eye,x,y,0,0,0,-1,THROW.reach);
    world.addBox(-5,-1,-5,5,0,5,{ground:true});
    world.addBox(-1,0,-.43,1,2,-.42,{noRay:true});
    assert.equal(reach(),THROW.reach);
    const z=.37;
    world.addBox(x-.04,y-.04,-z-.005,x+.04,y+.04,-z);
    // The centre ray from the eye misses this narrow post, as does
    // the original launch sphere on the far side of it.
    assert.ok(world.lineClear(...eye.toArray(),x,y,-THROW.reach));
    assert.ok(!world.sphereContact(x,y,-THROW.reach,THROW.clearance));
    world.raycast(0,1,0,0,-1,0,2);
    world.sphereContact(0,.02,0,.1);
    const hit={...world.hit},contact={...world.contact};
    assert.ok(Math.abs(reach()-(z-THROW.clearance))<.001);
    assert.deepEqual({...world.hit},hit);
    assert.deepEqual({...world.contact},contact);
  }
});

test('throws rebound on the near side of thin rails even at sprint speed', () => {
  const grenades=Object.create(Grenades.prototype);
  grenades.R=.085;
  for (const thickness of [.04,.08,.12,.24,.5]) for (let phase=0;phase<100;phase++) {
    const world=new PhysicsWorld();
    const x=1.5+phase*.002;
    world.addBox(-10,-1,-5,20,0,5,{ground:true});
    world.addBox(x,0,-2,x+thickness,3,2);
    grenades.game={world};
    const preview=grenades.simulate(0,1.5,0,24.4,1.5,0,.25);
    assert.ok(preview.landed && preview.vx<0 && preview.x<x-grenades.R);
  }
});

function throwFixture(path,type) {
  const scene=new Scene(), world=new PhysicsWorld();
  world.addBox(-100,-1,-100,100,0,100,{ground:true});
  const guide=new ThrowGuide(scene),contacts=[],grenades=Object.create(Grenades.prototype);
  const game={state:'playing',world,scene,grenades,input:{ads:true},player:{alive:true,eye:new Vector3(),
    chest:v=>v.set(0,1,0),body:{pos:new Vector3(),radius:.34,height:1.8}},
    weapons:{current:type,throwT:-1,count:()=>1,throwPath:()=>path},camera:{position:new Vector3().copy(path)},
    sound:{smokeHiss(){},bounce(p){contacts.push(p.clone());}},reduceMotion:{matches:false}};
  const gr={...path,type,age:0,sx:0,sz:0,owner:{},mesh:new Object3D()};
  Object.assign(grenades,{game,guide,R:.085,list:[gr],clouds:[],smoke:{update(){}}});
  return {world,grenades,game,gr,guide,contacts};
}

test('patrol throws lead the uphill roll on both axes and use the actual endpoint to score it',()=>{
  for(const [type,from,mark] of [['frag',6,-3],['smoke',15,-1]]) {
    for(const axis of [0,2]) for(const dir of [-1,1]) {
      const path={x:0,y:1.6,z:0};
      const {game,world,grenades,gr}=throwFixture(path,type);
      const along=axis===0?'x':'z',across=axis===0?'z':'x';
      const halfX=axis===0?7:2.9,halfZ=axis===0?2.9:7;
      const ramp=world.addRamp(-halfX,-halfZ,halfX,halfZ,0,0,5.2,axis,dir);
      const target=new Vector3();
      target[along]=dir*mark;
      target.y=world.hAt(ramp,target.x,target.z)+.25;
      gr[along]=from*dir;gr[across]=9;
      const plan=new ThrowPlan(world,gr.x,gr.y,gr.z,target.x,target.y,target.z,type);
      const solve=grenades.destination.bind(grenades);
      let queries=0;
      grenades.destination=(...a)=>{queries++;return solve(...a);};
      const ai={game,clearThrow:(_,p)=>!p.dead};
      for(let i=0;i<9;i++) {
        const before=queries,done=plan.advance(ai);
        assert.ok(queries-before<=1);
        if(done) break;
        assert.ok(i<8);
      }
      const v=plan.best;
      assert.ok(v && queries<=9 && plan.err<2);
      const lead=dir*(gr[along]+v[along]*(9/-v[across])-target[along]);
      assert.ok(lead>1 && lead<=.3*Math.hypot(from-mark,9)+1e-7);
      const end=solve(type,gr.x,gr.y,gr.z,v.x,v.y,v.z);
      Object.assign(gr,{vx:v.x,vy:v.y,vz:v.z});
      grenades.advance(gr,type==='frag'?BLAST.frag.fuse:end.opens+SMOKE.grow);
      assert.ok(new Vector3().copy(end).distanceTo(gr)<1e-7);
      const error=Math.hypot(gr.x-target.x,2*(gr.y-target.y),gr.z-target.z);
      assert.ok(Math.abs(error-plan.err)<1e-7);
    }
  }
});

test('a slope plan checks a weaker throw on a later tick without changing the chosen velocity',()=>{
  for(const mode of ['clear','short','teammate','covered','flat']) {
    const world=new PhysicsWorld(),calls=[];
    world.addRamp(-7,-3,7,3,0,0,5.2,0,1);
    if(mode==='covered') world.addBox(-1,3.3,-1,1,3.5,1);
    if(mode==='flat') world.addBox(-2,2.6,-2,2,2.7,2);
    const plan=new ThrowPlan(world,0,1.6,12,0,2.85,0,'frag');
    const grenades={destination(type,ox,oy,oz,x,y,z) {
      calls.push({x,y,z});
      const off=mode==='short' && calls.length%2===0;
      return {x:off?6:0,y:2.85,z:0};
    }};
    const ai={game:{world,grenades},clearThrow:()=>mode!=='teammate'||calls.length%2===1};
    const done=plan.advance(ai);
    assert.equal(calls.length,1);
    assert.equal(done,mode==='flat');
    if(mode==='flat') { assert.ok(plan.best);continue; }
    assert.equal(plan.best,null);
    for(let tick=1;tick<9;tick++) {
      const before=calls.length;
      const finished=plan.advance(ai);
      assert.ok(calls.length-before<=1);
      if(finished) break;
      assert.ok(tick<8);
    }
    assert.ok(calls.length<=9);
    if(mode==='clear') {
      assert.equal(calls.length,2);
      assert.ok(calls[1].y<calls[0].y && Math.abs(calls[1].z)<Math.abs(calls[0].z));
      assert.deepEqual(plan.best,calls[0]);
    } else assert.equal(plan.best,null);
  }
});

test('sphere clearance follows the finite ramp face, rim and underside in either direction',()=>{
  for(const axis of [0,2]) for(const dir of [-1,1]) {
    const w=new PhysicsWorld(),r=.085,slope=w.addRamp(-2,-2,2,2,0,0,2,axis,dir);
    const point=(s,y,t=0)=>axis===0?new Vector3(s*dir,y,t):new Vector3(t,y,s*dir);
    const face=point(-.5,1).normalize();
    const check=(surface,n,offset)=>{
      const p=surface.clone().addScaledVector(n,offset),c={};
      assert.ok(w.sphereContact(p.x,p.y,p.z,r,c));
      assert.equal(c.col,slope);
      assert.ok(Math.abs(c.depth-(r-offset))<1e-9);
      const normal=new Vector3(c.nx,c.ny,c.nz);
      assert.ok(normal.distanceTo(n)<1e-9);
      p.addScaledVector(normal,c.depth);
      assert.ok(!w.sphereContact(p.x,p.y,p.z,r-1e-7));
    };
    for(const gap of [-.01,0,.084]) check(point(0,1),face,gap);
    check(point(0,1,2),face.clone().add(point(0,0,1)).normalize(),.075);
    check(point(2,2),point(.6,.8),.06);
    check(point(-2,0),point(-.8,.6),.05);
    check(point(0,0),point(0,-1),-.01);
    const p=point(2.08,2.07);
    assert.ok(!w.sphereContact(p.x,p.y,p.z,r));
  }
});

test('ramp rebounds reflect the normal component and preserve sideways motion in preview and play',()=>{
  for(const type of ['frag','smoke']) for(const sign of [-1,1]) {
    const path={x:0,y:1+.09*Math.hypot(1,.5),z:0,vx:0,vy:-6,vz:2};
    const {world,grenades,gr,contacts}=throwFixture(path,type);
    world.addRamp(-2,-2,2,2,0,0,2,0,sign);
    const n=new Vector3(-.5*sign,1,0).normalize();
    const v=new Vector3(0,path.vy-20*THROW_STEP,path.vz),vn=v.dot(n);
    const after=v.addScaledVector(n,-vn).multiplyScalar(.72).addScaledVector(n,-.42*vn);
    const marks=[];
    const end=grenades.destination(type,path.x,path.y,path.z,0,path.vy,path.vz,(p,bounce)=>{
      if(bounce) marks.push(new Vector3().copy(p));
    });
    assert.ok(marks.length && !contacts.length && !grenades.clouds.length);
    grenades.advance(gr,THROW_STEP);
    assert.ok(after.distanceTo(new Vector3(gr.vx,gr.vy,gr.vz))<1e-8);
    assert.ok(gr.vx*sign<0 && Math.abs((gr.y-1-.5*gr.x*sign)*n.y-grenades.R)<1e-8);
    assert.ok(contacts[0].distanceTo(marks[0])<1e-8);
    const time=type==='smoke'?end.opens+SMOKE.grow:BLAST.frag.fuse;
    grenades.advance(gr,time-THROW_STEP);
    assert.ok(new Vector3().copy(end).distanceTo(gr)<1e-7);
    assert.equal(contacts.length,marks.length);
  }
});

test('a slow uphill throw turns around and rolls to the foot of the ramp in live and reversed playback',()=>{
  const path={x:0,y:1.5+.085*Math.hypot(1,.5),z:0,vx:1,vy:.5,vz:0};
  for(const type of ['frag','smoke']) for(const hz of [25,60,144]) {
    const {game,world,grenades,gr,guide}=throwFixture(path,type);
    world.addRamp(-3,-2,3,2,0,0,3,0,1);
    guide.update(game);
    game.player.alive=false;
    Object.assign(gr,{fuse:8,blink:{},rest:false,sx:3,sz:-5});
    const flight=gr.flight=new GrenadeFlight(gr),samples=[],mesh=new Object3D();
    const end=type==='smoke'?guide.opens+SMOKE.grow:BLAST.frag.fuse;
    while(gr.age<end-1e-8) {
      grenades.update(Math.min(1/hz,end-gr.age));
      samples.push({time:gr.age,pos:gr.mesh.position.clone(),q:gr.mesh.quaternion.clone()});
    }
    assert.ok(samples.some(s=>s.pos.x>.02));
    assert.ok(gr.rest && gr.x<-3 && Math.abs(gr.y-grenades.R)<1e-7);
    assert.ok(guide.end.distanceTo(gr)<1e-7);
    if(type==='smoke') {
      assert.ok(Math.abs(flight.opened-guide.opens)<1e-7);
      assert.ok(Math.abs(gr.cloud.r-SMOKE.radius)<1e-7);
    }
    for(const {time,pos,q} of samples.reverse()) {
      flight.sample(mesh,time,world);
      assert.ok(mesh.position.distanceTo(pos)<1e-7 && mesh.quaternion.angleTo(q)<1e-6);
    }
  }
});

test('a throw against the foot of a ramp clears the rail post and can settle without sliding through it',()=>{
  // Second quay ramp and the upright on the right edge of its landing.
  for(const z of [17.438,17.47]) for(const type of ['smoke','frag']) {
    const slope=2.6/6.1;
    const path={x:-22.15,y:3.9+.085*Math.hypot(1,slope)+.3,z,vx:-3,vy:-7,vz:0};
    const {gr,world,grenades}=throwFixture(path,type);
    world.addBox(-31.3,0,15.05,-25.2,2.6,17.49);
    const c=world.addRamp(-25.2,15.05,-19.1,17.49,2.6,2.6,5.2,0,1);
    const post=world.addBox(-25.2275,2.6,17.4525,-25.1725,3.66,17.5075);
    const goal=grenades.destination(type,path.x,path.y,path.z,path.vx,path.vy,path.vz);
    const flight=gr.flight=new GrenadeFlight(gr),probe={};
    const end=type==='frag'?BLAST.frag.fuse:goal.opens+SMOKE.grow;
    let hit=false;
    for(let i=0;i<Math.round(end/THROW_STEP);i++) {
      gr.age+=THROW_STEP;grenades.advance(gr,THROW_STEP);
      if(world.sphereSurface(post,gr.x,gr.y,gr.z,.0851,probe))hit=true;
      assert.ok(!world.sphereContact(gr.x,gr.y,gr.z,.085-1e-6,probe));
    }
    assert.ok(hit && new Vector3().copy(goal).distanceTo(gr)<1e-7);
    if(z>17.45) {
      assert.ok(gr.rest && gr.support===c && Math.abs(gr.x-(-25.1725+.085))<1e-7);
      assert.ok(flight.floor.y>.9);
    } else assert.ok(gr.x<-25.2 && gr.z<17.4);
  }
});

test('a rolling canister keeps the same speed when mirrored and opens on the earlier of rest or timeout',()=>{
  // A 5.2 m rise over 14 m matches the long slopes at the station. Shift
  // release inside the display frame so the last tick can follow timeout.
  const slope=5.2/14;
  for(const distance of [8,8.38,9]) {
    let reference;
    for(const [offset,dir,hz] of [[0,1,25],[-32,1,60],[17,-1,144],[45,-1,25]]) {
      const path={x:offset+dir*distance,y:slope*distance+.085*Math.hypot(1,slope),z:0,vx:0,vy:0,vz:0};
      const {gr,world,guide,game,grenades}=throwFixture(path,'smoke');
      const far=offset+14*dir;
      world.addRamp(Math.min(offset,far),-2.9,Math.max(offset,far),2.9,0,0,5.2,0,dir);
      guide.update(game);
      game.player.alive=false;
      const flight=gr.flight=new GrenadeFlight(gr),sample=new Vector3();
      gr.firstStep=.023;
      grenades.update(.04);
      const end=guide.opens+SMOKE.grow;
      while(gr.age<end-1e-8) grenades.update(Math.min(end-gr.age,1/hz));
      assert.ok(gr.rest && !flight.bounces.length);
      assert.ok(Math.abs(flight.opened-guide.opens)<1e-7);
      assert.equal(guide.opens<SMOKE.timeout,distance===8);
      assert.ok(Math.abs(gr.cloud.r-SMOKE.radius)<1e-7 && guide.end.distanceTo(gr)<1e-7);
      const trace=[];
      for(let t=0;t<=6;t+=.125) {
        flight.position(sample,t);
        trace.push((sample.x-offset)*dir,sample.y);
      }
      if(reference) assert.ok(trace.every((v,i)=>Math.abs(v-reference[i])<1e-7));
      else reference=trace;
    }
  }
});

test('long throws keep a continuous dotted arc and mark each hard contact',()=>{
  const path={x:0,y:9.3,z:0,vx:19.55,vy:14.13,vz:0};
  const {game,guide,grenades,gr,contacts}=throwFixture(path,'frag');
  guide.update(game);
  const mesh=guide.mesh,big=[];
  let last=new Vector3().copy(path);
  for(let i=0;i<mesh.count;i++) {
    const offset=i*16,m=mesh.instanceMatrix.array;
    const pos=new Vector3().fromArray(m,offset+12);
    assert.ok(last.distanceTo(pos)<.8);
    const radius=Math.min(.086,.008+.0035*pos.distanceTo(game.camera.position));
    if(m[offset]>1.4*radius) big.push(pos);
    last=pos;
  }
  assert.ok(mesh.visible && mesh.material.depthTest && mesh.count>88 && mesh.count<mesh.instanceMatrix.count);
  grenades.advance(gr,3);
  assert.ok(contacts.length>=2 && last.distanceTo(gr)<1e-5);
  for(const contact of contacts) assert.ok(big.some(p=>p.distanceTo(contact)<.15));
});

test('a rolling canister reaches the preview point when smoke finishes expanding',()=>{
  const path={x:0,y:8,z:0,vx:18,vy:16,vz:0};
  for(const intervals of [[1/25],[1/60],[1/144],[1/240],[.037,.01,.028,.016]]) {
    const {game,guide,grenades,gr}=throwFixture(path,'smoke');
    guide.update(game);
    const expected=grenades.destination('smoke',path.x,path.y,path.z,path.vx,path.vy,path.vz);
    assert.ok(guide.end.distanceTo(expected)<1e-6 && guide.opens===expected.opens);
    const old=grenades.simulate(path.x,path.y,path.z,path.vx,path.vy,path.vz,3);
    assert.ok(guide.end.distanceTo(old)>.15);
    gr.firstStep=.002;
    let open;
    for(let i=0;i<2000;i++) {
      const left=(open??SMOKE.timeout)+SMOKE.grow-gr.age;
      if(left<1e-8) break;
      grenades.update(Math.min(left,intervals[i%intervals.length]));
      if(gr.cloud) open??=gr.age-gr.cloud.age;
    }
    assert.ok(Math.abs(open-guide.opens)<1e-7);
    assert.ok(Math.abs(gr.cloud.r-SMOKE.radius)<1e-7);
    assert.equal(grenades.clouds.length,1);
    assert.ok(guide.end.distanceTo(gr)<1e-6);
  }
});

test('calling a moving smoke grenade preserves the first bounce and the full-size tick',()=>{
  for(const path of [
    {x:0,y:8,z:0,vx:18,vy:16,vz:0},
    {x:0,y:800,z:0,vx:4,vy:0,vz:0},
    {x:0,y:1.6,z:21,vx:0,vy:5.6,vz:-10},
  ]) for(const hz of [25,60,144]) {
    const {grenades,gr}=throwFixture(path,'smoke');
    const predict=()=>grenades.destination('smoke',gr.x,gr.y,gr.z,gr.vx,gr.vy,gr.vz,null,gr);
    const expected={...predict()};
    const t=expected.opens+SMOKE.grow;
    let moving=0;
    for(let i=0;gr.age<t-1e-8 && i<2000;i++) {
      if(!gr.rest && i%Math.ceil(hz/4)===0) {
        const end=predict();
        assert.ok(new Vector3().copy(end).distanceTo(expected)<1e-6);
        assert.ok(Math.abs(end.opens-expected.opens)<1e-7);
        if(gr.popped) moving++;
      }
      grenades.update(Math.min(i===0?.0043:1/hz,t-gr.age));
    }
    assert.ok(moving>0 && Math.abs(gr.cloud.r-SMOKE.radius)<1e-7);
    assert.ok(new Vector3().copy(gr).distanceTo(expected)<1e-6);
  }
});

test('predicting a quiet landing or a timeout never emits a cloud or shortens the next fuse',()=>{
  const path={x:0,y:.086,z:0,vx:0,vy:0,vz:0};
  const {grenades,contacts}=throwFixture(path,'smoke');
  const parked=grenades.destination('smoke',path.x,path.y,path.z,0,0,0);
  // A millimetre above the floor needs two gravity ticks to make contact.
  assert.ok(parked.rest && Math.abs(parked.opens-2*THROW_STEP)<1e-7);
  const falling=grenades.destination('smoke',0,800,0,4,0,0);
  assert.equal(falling.opens,SMOKE.timeout);
  assert.ok(Math.abs(falling.x-4*(SMOKE.timeout+SMOKE.grow))<1e-6);
  const frag=grenades.destination('frag',0,800,0,4,0,0);
  assert.ok(Math.abs(frag.x-4*BLAST.frag.fuse)<1e-6);
  assert.equal(grenades.clouds.length+contacts.length,0);
});

test('a fast grenade cannot skip a narrow gap between drums in either direction',()=>{
  for(const reverse of [false,true]) for(const speed of [9,17,25]) {
    const sign=reverse ? -1 : 1;
    for(const [gap,down] of [[.169,false],[.171,false],[.169,true]]) {
      const path={x:down?-.03:0,y:.64,z:-sign*.21,vx:0,vy:0,vz:sign*speed};
      const {grenades,world,gr}=throwFixture(path,'frag');
      for(const side of [-1,1]) {
        const x=side*(.3+.5*gap);
        world.addBox(x-.3,0,-.3,x+.3,down && side<0 ? .42 : .9,.3,{round:true});
      }
      const preview=grenades.simulate(path.x,path.y,path.z,0,0,path.vz,.1);
      grenades.advance(gr,.1);
      assert.equal(sign*gr.z>0,gap>.17 || down);
      assert.ok(Math.hypot(gr.x-preview.x,gr.y-preview.y,gr.z-preview.z)<1e-7);
    }
  }
});

test('a sphere pinched between two cylinders clears both faces in one correction',()=>{
  const w=new PhysicsWorld(),r=.085;
  for(const side of [-1,1]) {
    const x=side*.15,z=side*.35;
    w.addBox(x-.3,0,z-.3,x+.3,.9,z+.3,{round:true});
  }
  const p=new Vector3(.014,.4,-.006),hit={};
  assert.ok(w.sphereContact(p.x,p.y,p.z,r,hit));
  p.addScaledVector(new Vector3(hit.nx,hit.ny,hit.nz),hit.depth);
  for(const side of [-1,1]) assert.ok(Math.hypot(p.x-side*.15,p.z-side*.35)>=.3+r-1e-7);
  assert.ok(p.x>0 && p.z<0);
});

test('a resting grenade falls again when its supporting drum collapses',()=>{
  for(const type of ['frag','smoke']) {
    const {world,grenades,gr}=throwFixture({x:0,y:1.01,z:0,vx:0,vy:0,vz:0},type);
    const drum=world.addBox(-.33,0,-.33,.33,.9,.33);
    grenades.advance(gr,.6);
    assert.ok(gr.rest && Math.abs(gr.y-.985)<1e-6);
    drum.maxY=.42;
    grenades.advance(gr,1.25);
    assert.ok(gr.rest && Math.abs(gr.y-.505)<1e-6);
    assert.equal(grenades.clouds.length,type==='smoke'?1:0);
  }
});

test('replayed throws follow contacts, spin and rest between poses, including a collapsing support',()=>{
  const mesh=new Object3D();
  for(const type of ['frag','smoke']) for(const intervals of [[1/25],[1/144],[1/240],[.035,.009,.021,.017]]) {
    const drum=type==='smoke';
    const path=drum ? {x:0,y:1.2,z:0,vx:0,vy:0,vz:0} : {x:0,y:1.4,z:0,vx:21,vy:3,vz:1};
    const {game,world,grenades,gr}=throwFixture(path,type);
    const col=world.addBox(-.4,0,-.4,.4,drum?.9:.1,.4);
    world.addBox(3,0,-3,3.04,5,3);
    game.player.alive=false;
    Object.assign(gr,{fuse:3,sx:4.5,sz:-6.3,rest:false,firstStep:.004,blink:{}});
    gr.mesh.scale.setScalar(1.3);
    const flight=gr.flight=new GrenadeFlight(gr);
    const samples=[];
    for(let i=0;gr.age<2.5;i++) {
      if(gr.age>.85) col.maxY=.42;
      grenades.update(intervals[i%intervals.length]);
      if(i%7===0) assert.equal(flight.capture(gr).flight,flight);
      samples.push({age:gr.age,fuse:gr.fuse,blink:gr.blink.visible,rest:gr.rest,
        position:gr.mesh.position.clone(),orientation:gr.mesh.quaternion.clone()});
    }
    assert.ok(flight.keys.length>1 && flight.turns.length>1);
    if(drum) assert.ok(samples.some(s=>s.rest && s.position.y>.9) && gr.rest && gr.y<.51);
    flight.end=gr.age+.01;
    flight.sample(mesh,flight.end);
    assert.ok(!mesh.visible);
    for(const s of samples.reverse()) {
      assert.equal(flight.sample(mesh,s.age),s.rest,type+' rest at '+s.age);
      assert.ok(mesh.visible && mesh.scale.x===1.3 && mesh.position.distanceTo(s.position)<1e-6);
      assert.ok(mesh.quaternion.angleTo(s.orientation)<1e-6);
      if(!drum) assert.equal(grenadeBlink(s.age,s.fuse),s.blink);
    }
  }
});

test('angular impulses on the contact tick give the same throw at every render rate',()=>{
  for(const type of ['frag','smoke']) {
    const path={x:0,y:1.4,z:0,vx:7,vy:1.4,vz:-4};
    let truth;
    for(const hz of [20,30,60,90,144,240]) {
      const {game,world,grenades,gr}=throwFixture(path,type);
      world.addBox(1.8,0,-3,1.84,4,3);
      game.player.alive=false;
      Object.assign(gr,{fuse:6,sx:6,sz:-5,blink:{},rest:false});
      const f=gr.flight=new GrenadeFlight(gr);
      for(let k=0;k<4*hz;k++) grenades.update(1/hz);
      assert.ok(gr.rest && f.bounces.length>=2);
      const sample=new Object3D(),poses=[];
      for(let j=0;j<=400;j++) {
        f.sample(sample,j*.01);
        poses.push(sample.quaternion.clone());
      }
      if(!truth) truth=poses;
      else for(const [j,q] of poses.entries()) assert.ok(q.angleTo(truth[j])<1e-6);
      assert.ok(poses.at(-1).angleTo(gr.mesh.quaternion)<1e-6);
      const longAxis=new Vector3(0,1,0).applyQuaternion(gr.mesh.quaternion);
      if(type==='smoke') assert.ok(Math.abs(longAxis.y)<1e-6);
      else assert.ok(longAxis.y>.62);
    }
  }
});

test('a tilted canister clears a curved flank and the gap beside a second drum',()=>{
  const world=new PhysicsWorld(),mesh=new Object3D(),body=mesh.payload=new Object3D();
  const geometry=body.geometry=new CylinderGeometry(.0312,.0312,.119,16);
  mesh.add(body);mesh.scale.setScalar(1.3);
  const centres=[[0,0]];
  world.addBox(-.3,0,-.3,.3,.9,.3,{round:true});
  const flight=new GrenadeFlight({type:'smoke',mesh,x:0,y:0,z:0,vx:0,vy:0,vz:0,sx:4,sz:8});
  const v=new Vector3(),a=geometry.attributes.position;
  const verify=(x,y,z,time,side)=>{
    mesh.position.set(x,y,z);
    flight.orient(mesh,time,world);
    mesh.updateMatrixWorld(true);
    let gap=Infinity;
    for(let j=0;j<a.count;j++) {
      v.fromBufferAttribute(a,j).applyMatrix4(body.matrixWorld);
      for(const [cx,cz] of centres) {
        const r=Math.hypot(v.x-cx,v.z-cz)-.3;
        assert.ok(r>=0 || v.y>=.9);
        gap=Math.min(gap,r);
      }
    }
    if(side) assert.ok(gap<.009);
    assert.ok(mesh.position.distanceTo({x,y,z})===0);
  };
  for(let i=0;i<32;i++) {
    const theta=i*Math.PI/16;
    verify(.385*Math.cos(theta),.5,.385*Math.sin(theta),i/60,true);
  }
  centres.push([.78,0]);
  world.addBox(.48,0,-.3,1.08,.9,.3,{round:true});
  for(let i=0;i<120;i++) verify(.39,.41,.15*Math.sin(i/30),i/120,false);
  geometry.dispose();
});

test('a rolling canister clears a narrow slot without moving the predicted centre',()=>{
  const scene=new Scene(),w=new PhysicsWorld(),mesh=new Object3D();
  const body=mesh.payload=new Object3D();
  const shape=body.geometry=new CylinderGeometry(.036,.036,.15,16);
  scene.add(mesh);mesh.add(body);mesh.scale.setScalar(1.3);
  w.addBox(-.14,-1,-3,-.091,3,3);
  w.addBox(.091,-1,-3,.14,3,3);
  const gr={x:0,y:1,z:0,sx:0,sz:6,mesh,type:'smoke',vx:0,vy:2,vz:0};
  const flight=new GrenadeFlight(gr);
  const v=new Vector3(),point=new Vector3();
  let moved=0;
  for(let i=0;i<96;i++) {
    const time=i/240;
    flight.sample(mesh,time,w);
    flight.position(point,time);
    assert.equal(mesh.position.distanceTo(point),0);
    mesh.updateMatrixWorld();
    if(body.quaternion.angleTo(new Quaternion())>.05) moved++;
    const a=shape.attributes.position;
    for(let j=0;j<a.count;j++) {
      v.fromBufferAttribute(a,j).applyMatrix4(body.matrixWorld);
      assert.ok(Math.abs(v.x)<.091);
    }
  }
  assert.ok(moved>10);
  flight.sample(mesh,0,w);
  assert.ok(body.quaternion.angleTo(new Quaternion())<1e-6);
  shape.dispose();
});

test('flight, bounce and predicted resting position agree across frame rates', () => {
  const grenades=Object.create(Grenades.prototype);
  const world=new PhysicsWorld();
  world.addBox(-35,-1,-20,35,0,20,{ground:true});
  world.addBox(6,0,-3,6.09,7,3);
  grenades.game={world}; grenades.R=.085;
  for (const vx of [-8,15,23]) {
    const expected={...grenades.simulate(0,1.4,0,vx,5,2)};
    for (const fps of [20,24,30,60,90,120,144,240]) {
      const gr={x:0,y:1.4,z:0,vx,vy:5,vz:2,ghost:true};
      for (let frame=0;frame<fps*3;frame++) {
        grenades.advance(gr,1/fps);
        if (frame===7) {
          gr.fuse=3-(frame+1)/fps;
          grenades.predict(gr);
          assert.ok(Math.hypot(expected.x-gr.px,expected.y-gr.py,expected.z-gr.pz)<1e-6);
        }
      }
      assert.ok(Math.hypot(expected.x-gr.x,expected.y-gr.y,expected.z-gr.z)<1e-6);
    }
  }
});

function checkpointPages() {
  const disk=new Map(),writes=[];
  const env={localStorage:{
    getItem:key=>disk.get(key)??null,
    setItem:(key,text)=>disk.set(key,text),
    removeItem:key=>disk.delete(key),
  }};
  function page(cash) {
    const game={startIndex:0,faction:'ct',difficulty:'normal',rescueMode:true,maps:[1,2,3],
      level:2,medals:[2],completed:1,checkpoint:{cash},stage:null};
    const p=new CampaignProgress(game,{},env);
    p.begin();
    return p;
  }
  return {disk,env,writes,page};
}

test('an old campaign can retry but cannot replace, resurrect or clear another tab’s run',async()=>{
  for (const other of ['newer',null]) {
    const {page,disk}=checkpointPages();
    const p=page(800), key=p.key;
    assert.equal(await p.save(),true);
    if (other) disk.set(key,other); else disk.delete(key);
    p.game.checkpoint.cash=600;
    assert.equal(await p.save(),false);
    assert.equal(p.conflicted,true);
    assert.equal(p.temporary,true);
    assert.equal(JSON.parse(p.source).checkpoint.cash,600);
    p.begin(); // Continue the temporary checkpoint after returning to the lobby.
    p.game.checkpoint.cash=450;
    assert.equal(await p.save(),false);
    assert.equal(disk.get(key)??null,other);
    p.game.level=3;
    assert.equal(await p.save(true),false);
    assert.equal(p.temporary,false);
    assert.equal(p.source,other);
    p.begin(); // A fresh deployment sees the newly selected disk save.
    assert.equal(p.conflicted,false);
  }
});

test('a delayed slot write keeps the latest local checkpoint and checks the disk under the lock',async()=>{
  const {env,disk,page,writes}=checkpointPages();
  env.navigator={locks:{request:(key,options,apply)=>new Promise(resolve=>writes.push(()=>resolve(apply({name:key}))))}};
  const a=page(800), b=page(700), key=a.key;
  const first=a.save();
  a.game.checkpoint.cash=500;
  const last=a.save(), second=b.save();
  assert.ok(a.saving && b.saving && !disk.size);
  assert.equal(JSON.parse(a.source).checkpoint.cash,500);
  await Promise.resolve();
  for (const run of writes) run();
  assert.deepEqual(await Promise.all([first,last,second]),[false,true,false]);
  assert.equal(JSON.parse(disk.get(key)).checkpoint.cash,500);
  assert.equal(JSON.parse(b.source).checkpoint.cash,700);
  assert.ok(!a.saving && !a.temporary && !b.saving && b.conflicted);
});

test('a full slot retries after quota clears and other difficulties keep independent saves',async()=>{
  const {env,disk,page}=checkpointPages(),p=page(800),key=p.key;
  const set=env.localStorage.setItem;
  env.localStorage.setItem=()=>{throw Error('quota');};
  assert.equal(await p.save(),false);
  assert.ok(p.temporary && !p.conflicted);
  env.localStorage.setItem=set;
  env.navigator={locks:{request:async()=>{throw Error('unavailable');}}};
  p.game.difficulty='easy';
  p.begin();
  p.game.checkpoint.cash=725;
  assert.equal(await p.save(),true);
  assert.equal(disk.size,1);
  p.game.difficulty='normal';
  p.begin();
  assert.equal(JSON.parse(p.source).checkpoint.cash,800);
  p.game.checkpoint.cash=650;
  assert.equal(await p.save(),true);
  assert.equal(JSON.parse(disk.get(key)).checkpoint.cash,650);
  assert.equal(disk.size,2);
  assert.ok(!p.temporary && !p.conflicted);
});

test('campaign versions protect a stale storage mirror after another renderer commits',async()=>{
  const {env,disk,page}=checkpointPages();
  let versions;
  const transaction=async(edit,write)=>{
    const result=edit(versions);
    if (write!==false) versions=result;
  };
  const a=new CampaignProgress(page(940).game,{},env,transaction);
  const b=new CampaignProgress(page(950).game,{},env,transaction);
  a.begin();b.begin();
  await Promise.all([a.slot.ready,b.slot.ready]);
  assert.equal(await a.save(),true);
  const committed=disk.get(a.key);
  // Emulate a renderer that has not received the storage event yet.
  b.env={localStorage:{getItem:()=>null,setItem:env.localStorage.setItem}};
  assert.equal(await b.save(),false);
  assert.equal(disk.get(a.key),committed);
  assert.ok(b.conflicted && b.temporary);
  assert.equal(JSON.parse(b.source).checkpoint.cash,950);
  assert.deepEqual(versions,{[a.key]:1});
});

test('pagehide saves pending slots once and leaves a changed checkpoint alone',async()=>{
  const {env,disk,page,writes}=checkpointPages();
  env.navigator={locks:{request:(key,options,apply)=>new Promise(resolve=>writes.push(()=>resolve(apply({name:key}))))}};
  const p=page(740), key=p.key;
  const first=p.save();
  p.game.difficulty='easy';
  p.begin();const second=p.save();
  await Promise.resolve();
  disk.set(p.key,'newer');
  p.flush();
  assert.equal(JSON.parse(disk.get(key)).checkpoint.cash,740);
  assert.equal(disk.get(p.key),'newer');
  assert.ok(p.conflicted && p.temporary && !p.saving);
  disk.set(key,'restored');
  for(const run of writes)run();
  await Promise.all([first,second]);
  assert.equal(disk.get(key),'restored');
  assert.equal(disk.get(p.key),'newer');
});

test('campaign restore rejects malformed inventories, impossible totals and stale map positions', () => {
  const limits={pistol:{mag:15,reserveMax:75},ar:{mag:30,reserveMax:180},sniper:{mag:5,reserveMax:25}};
  const gear={
    cash:800,armor:71.25,
    weapons:{
      inv:{knife:{owned:true},pistol:{owned:true,mag:15,reserve:45},ar:{owned:true,mag:20,reserve:60},
        sniper:{owned:false,mag:0,reserve:0}},
      frags:1,smokes:1,current:'ar',prevWeapon:'pistol',lastGun:'ar',
    },
  };
  const stage={
    ...gear,elapsed:44.25,spawn:{x:3,y:1,z:4,yaw:1.5},manifest:true,taken:[0],evacuated:[],cleared:[0,1],
    stats:{shots:4,hits:3,headshots:1,kills:2,damageTaken:4.8},
  };
  const run={checkpoint:gear,level:2,medals:[2],completed:1,resupply:false,stage};
  assert.equal(validRun(run,limits),true);
  assert.equal(validRun({...run,stage:null,resupply:true},limits),true);
  for (const invalid of [null,[],{}, {...run,medals:[]}, {...run,completed:3}, {...run,resupply:true},
    {...run,checkpoint:{...gear,armor:101}}]) assert.equal(validRun(invalid,limits),false);
  for (const change of [{taken:[1,1]},{cleared:[-1]},{evacuated:[1]},{stats:null},{elapsed:-1},
    {spawn:{...stage.spawn,z:NaN}},{weapons:{...gear.weapons,current:'invalid'}}]) {
    assert.equal(validRun({...run,stage:{...stage,...change}},limits),false);
  }
  const badMag=structuredClone(run);
  badMag.stage.weapons.inv.ar.mag=31;
  assert.equal(validRun(badMag,limits),false);
  const world={groundAt:()=>1,bodyFree:x=>x!==6};
  const map={world,guardPosts:[{}],bounds:{minX:0,maxX:9,minZ:0,maxZ:9},
    missions:{ct:{targets:[{},{}],exits:[{}]},t:{targets:[{}],delivery:true,exits:[{}]}}};
  const fits=(s,faction='ct')=>stageFits(s,map,faction,{patrol:4,guards:2});
  assert.equal(fits(stage),true);
  assert.equal(fits(stage,'t'),false);
  for (const change of [{cleared:[5]},{taken:[]},{evacuated:[0]},{spawn:{x:3,y:0,z:4}},
    {spawn:{x:6,y:1,z:4}},{spawn:{x:10,y:1,z:4}}]) assert.equal(fits({...stage,...change}),false);
});

test('damage logs restore independent totals, retaining progress when old rows are missing or invalid',()=>{
  const report=new CombatReport(3);
  report.give(0,71.7,false);report.give(0,28.3,true);
  report.take(1,17.25,false);report.take(-1,2.5,false);
  const stage={report:report.snapshot(),cleared:[0],stats:{damageTaken:19.75}};
  report.take(1,80.25,true);
  const resumed=new CombatReport(3,stage);
  assert.equal(resumed.partial,false);
  assert.equal(resumed.row(0).dealt,100);
  assert.equal(resumed.row(0).hits,2);
  assert.ok(resumed.row(0).down);
  assert.equal(resumed.row(1).taken,17.25);
  assert.ok(!resumed.row(1).lethal);
  resumed.give(1,10,false);
  assert.equal(stage.report.rows[1].dealt,0);
  const original=stage.report.rows[0];
  const withRow=row=>({partial:false,rows:[row,...stage.report.rows.slice(1)]});
  for(const data of [null,{},undefined,{partial:false,rows:[]},withRow(null),
    ...[{hits:-1},{slot:4},{slot:1},{slot:null},{hits:0},{down:'true'},{dealt:Infinity},
      {slot:2},{taken:.2,wounds:1}].map(bad=>withRow({...original,...bad}))]) {
    const legacy=new CombatReport(3,{...stage,report:data});
    assert.ok(legacy.partial && !legacy.rows.size);
    legacy.give(1,10,false);
    assert.equal(legacy.row(1).dealt,10);
  }
});

test('damage log links prefer the latest retained event and exclude contacts outside both clips',()=>{
  const tape={startTime:20,end:32,duration:12,recording:false,events:[
    {time:19.99,opponent:1},{time:26,opponent:-1},{time:27},{time:32,opponent:2},{time:33,opponent:3}],
    highlight:{startTime:2,end:6,events:[{time:2,opponent:0},{time:3,opponent:2},{time:5,opponent:0}]}};
  const links=reviewContacts(tape);
  assert.equal(links.size,3);
  assert.equal(links.get(0).track,tape.highlight);
  assert.equal(links.get(0).event.time,5);
  assert.equal(links.get(2).track,tape);
  assert.equal(links.get(-1).event.time,26);
  assert.equal(reviewContacts({...tape,recording:true}).size,0);
  assert.equal(reviewContacts({...tape,duration:.2}).size,0);
});

test('signal capture is floor-aware and only one team can score', () => {
  const relay = {x:0,y:5.2,z:-2};
  assert.equal(atBeacon({x:1,y:0,z:-2},relay),false);
  assert.equal(atBeacon({x:2,y:5.2,z:-2},relay),true);
  const game = new SignalRound();
  game.advance(.6,true,false,true);
  game.advance(3,true,true,true);
  assert.equal(game.owner,'contested');
  assert.equal(game.home,0);
  game.advance(2,false,false,false);
  game.advance(.4,true,false,false);
  assert.equal(game.home,1);
  assert.equal(game.personal,.6);
  game.advance(3,false,true,false);
  assert.equal(game.away,3);
});

function controlStep() {
  const player=(x,team)=>({
    team,alive:true,shield:0,faction:team==='away'?'t':'ct',
    body:{pos:new Vector3(x,0,0),onGround:true,landed:0},
  });
  const hero=player(0),ally=player(6,'home'),foe=player(6,'away');
  const board=new SignalBoard(hero,[ally],[foe]),round=new SignalRound();
  const control=new BeaconControl(hero,[ally],[foe]);
  const score=(dt=.04,points=[new Vector3()])=>{
    let steps=0;
    for(let at=0;at<dt-1e-7 && !round.winner;) {
      assert.ok(++steps<12);
      at+=control.advance(round,board,points[round.leg],dt,at);
    }
  };
  return {hero,ally,foe,round,score,control,held:a=>board.rows.get(a).held};
}

test('beacon control splits one frame at team handoffs, grazes and individual entry times',()=>{
  const {hero,ally,foe,round,control,score,held}=controlStep();
  const r=SIGNAL.radius;
  // Hero holds from 0 to 30 ms, ally joins at 10 ms and a rival steps in
  // at 20 ms. The overlapping defenders earn one team point per second.
  hero.body.pos.x=r-.15;
  ally.body.pos.x=-r-.05;
  foe.body.pos.x=r+.1;
  control.begin();
  hero.body.pos.x+=.2;
  ally.body.pos.x+=.2;
  foe.body.pos.x-=.2;
  score();
  assert.equal(round.owner,'contested');
  assert.ok(Math.abs(round.held.home-.02)<1e-9 && Math.abs(held(ally)-.01)<1e-9);
  assert.ok(Math.abs(held(hero)-.02)<1e-9 && held(hero)===round.personal && !held(foe));
  // A short chord can have both endpoints outside the circle.
  const z=Math.sqrt(r*r-.05**2);
  foe.body.pos.set(-.1,0,z);hero.body.pos.x=0;
  control.begin();foe.body.pos.x=.1;
  score();
  assert.ok(Math.abs(round.held.home-.04)<1e-9 && Math.abs(held(ally)-.03)<1e-9);
  assert.ok(Math.abs(held(hero)-.04)<1e-9 && held(hero)===round.personal && !held(foe));
});

test('last-second beacon defense only interrupts a hold before its deadline',()=>{
  for(const overtime of [false,true]) for(const dt of [1/25,1/60,1/144,1/240]) for(const delta of [-.001,0,.001]) {
    const {hero,foe,round,control,score,held}=controlStep(),due=dt/2;
    round.leg=2;round.owner='home';round.elapsed=overtime?125:110;
    round.overtime=overtime;
    if(overtime) round.streak=SIGNAL.decider-due;
    else round.held.home=SIGNAL.limit-due;
    foe.body.pos.x=SIGNAL.radius+5*(due+delta);
    control.begin();foe.body.pos.x-=5*dt;
    score(dt,[null,null,new Vector3()]);
    assert.equal(round.winner,delta<0?null:'home');
    assert.equal(round.owner,delta<0?'contested':'home');
    if(delta<0) assert.equal(round.streak,0);
    assert.ok(Math.abs(held(hero)-Math.min(due,due+delta))<1e-9);
  }
});

test('a new beacon counts from activation, floor contact and protection expiry, whichever comes last',()=>{
  const {hero,ally,foe,round,control,score,held}=controlStep();
  const points=[new Vector3(-20,0,0),new Vector3()];
  round.elapsed=39.987;
  hero.body.onGround=false;hero.body.pos.set(3,0,0);
  ally.body.pos.x=0;ally.shield=.017;
  foe.body.pos.y=2;
  control.begin();
  hero.body.pos.x=2.8;hero.body.onGround=true;hero.body.landed=4;hero.body.landAfter=.029;
  ally.shield=0;foe.body.pos.x=0;
  score(.04,points);
  assert.equal(round.leg,1);
  assert.ok(Math.abs(held(hero)-.011)<1e-9 && Math.abs(held(ally)-.023)<1e-9);
  assert.ok(Math.abs(round.held.home-.023)<1e-9);
  assert.ok(!held(foe) && !round.away);
});

test('the signal rotates at the exact boundary and stops scoring at victory', () => {
  const round = new SignalRound();
  assert.equal(round.advance(48,true,false,true),SIGNAL.interval);
  assert.equal(round.leg,1);
  assert.equal(round.owner,'neutral');
  assert.equal(round.advance(25,true,false,true),SIGNAL.limit-SIGNAL.interval);
  assert.equal(round.winner,'home');
  assert.equal(round.advance(20,false,true,false),0);
  assert.equal(round.home,SIGNAL.limit);
  assert.equal(round.away,0);
  assert.equal(round.personal,SIGNAL.limit);
  const timed = new SignalRound();
  timed.advance(40,false,true,false);
  timed.advance(40,true,true,false);
  timed.advance(40,false,false,false);
  assert.equal(timed.winner,'away');
  assert.equal(timed.elapsed,120);
});

test('signal progress keeps each partial second through contention and rotation, never into overtime',()=>{
  const r=new SignalRound();
  const read=s=>[s.home,s.homeTenths,s.away,s.awayTenths];
  r.advance(.65,true,false,true);
  r.advance(.39,false,true,false);
  const held=r.snapshot();
  assert.deepEqual(read(held),[0,6,0,3]);
  r.advance(.5,true,true,true);
  r.advance(r.left,false,false,false);
  assert.equal(r.leg,1);
  assert.deepEqual(read(r),read(held));
  r.advance(.35,true,false,false);
  r.advance(.61,false,true,false);
  assert.deepEqual(read(r),[1,0,1,0]);
  assert.deepEqual(read(held),[0,6,0,3]);
  r.advance(.99,true,false,false);
  r.advance(.14,false,true,false);
  r.advance(r.left,false,false,false);
  assert.deepEqual(read(r),[1,9,1,1]);
  r.advance(r.left,false,false,false);
  assert.ok(r.overtime);
  r.advance(1.6,false,true,false);
  r.snapshot(held);
  assert.deepEqual(read(held),[1,0,1,0]);
  assert.equal(held.tenths,16);
});

test('signal progress and points share a boundary at fractional display rates',()=>{
  for(const hz of [20,25,30,60,75,90,120,144,240]) {
    const r=new SignalRound();
    for(let i=1;i<=30*hz;i++) {
      r.advance(1/hz,true,false,false);
      const {home,homeTenths,awayTenths}=r.snapshot();
      assert.equal(home*10+homeTenths,Math.floor(10*i/hz));
      assert.equal(awayTenths,0);
    }
  }
});
test('a contest deadline needs a winning hold before the move or final buzzer',()=>{
  for(const side of ['home','away']) {
    const r=new SignalRound(),other=side==='home'?'away':'home';
    r.owner=side;r.leg=1;r.elapsed=78;
    r.held[side]=57.99;
    assert.equal(r.contestWindow,0);
    r.held[side]=58.75;
    assert.equal(r.contestWindow,1.25);
    r.elapsed=79;
    assert.equal(r.contestWindow,0); // Move before 60.
    r.leg=2;r.elapsed=118.5;r.held[other]=18.6;
    r.held[side]=17.2;
    assert.equal(r.contestWindow,0); // Can tie but can't take the lead.
    r.held[side]=17.75;
    assert.equal(r.contestWindow,1.25);
    r.held[side]=19.25;
    assert.equal(r.contestWindow,0); // A contest alone cannot erase the lead.
    r.held[side]=18.6;r.elapsed=122;r.overtime=true;r.streak=1.25;
    assert.equal(r.contestWindow,.75);
    r.elapsed=134.5;
    assert.equal(r.contestWindow,0);
    r.elapsed=122;r.owner='contested';
    assert.equal(r.contestWindow,0);
    r.owner=side;r.winner=side;
    assert.equal(r.contestWindow,0);
  }
});

test('signal snapshots keep the recorded leg, whole countdown and completed tenths',()=>{
  const round=new SignalRound();
  round.advance(39.00000000001,false,false,false);
  const first=round.snapshot();
  assert.equal(first.seconds,1);
  round.advance(1,false,false,false);
  const later=round.snapshot();
  assert.equal(later.seconds,40);
  assert.equal(later.leg,1);
  round.advance(40,false,false,false);
  round.advance(40,false,false,false);
  round.advance(1.999,true,false,true);
  assert.equal(round.snapshot(later),later);
  assert.equal(later.overtime,true);
  assert.equal(later.tenths,19);
  assert.equal(later.owner,'home');
  round.advance(.05,true,true,true);
  assert.equal(round.tenths,0);
  assert.equal(later.tenths,19);
  round.advance(2,false,true,false);
  const last=round.snapshot();
  assert.equal(last.tenths,20);
  assert.equal(last.away,1);
  assert.equal(first.leg,0);
  assert.equal(first.away,0);
  assert.equal(first.overtime,false);
});

test('signal overtime needs uninterrupted control, with a bounded draw', () => {
  for (const fps of [20,30,60,144]) {
    const round = new SignalRound();
    for (let i=0;i<120*fps;i++) round.advance(1/fps,i<40*fps,i>=40*fps && i<80*fps,false);
    assert.ok(round.overtime);
    assert.equal(round.leg,2);
    round.advance(1.9,true,false,true);
    round.advance(.1,true,true,true);
    round.advance(.3,true,false,true);
    assert.equal(round.winner,null);
    round.advance(2,false,true,false);
    assert.equal(round.winner,'away');
    assert.equal(round.away,round.home+1);
  }
  const tie = new SignalRound();
  while (!tie.winner) tie.advance(1,true,true,false);
  assert.equal(tie.winner,'draw');
  assert.equal(tie.elapsed,135);
});

test('customs gates agree on the midpoint, travel direction and the lower street',()=>{
  for(const gate of CUSTOMS_RAMPS) {
    const sign=Math.sign(gate.x);
    const outside=new Vector3(43*sign,0,-56),inside=new Vector3(25*sign,4.8,-56);
    const half=new Vector3(gate.x,2.508,-53);
    assert.ok(!onGallery(outside) && onGallery(inside) && onGallery(half));
    assert.equal(usedRamp(outside,[half,inside]),gate);
    assert.equal(usedRamp(inside,[half,outside]),gate);
    assert.equal(usedRamp(half,[inside]),null);
    assert.equal(usedRamp(outside,[new Vector3(0,0,-56)]),null);
    assert.equal(usedRamp(new Vector3(0,0,-56),[outside]),null);
    assert.equal(onGallery(new Vector3(0,0,-56)),false);
    assert.equal(usedRamp(new Vector3(43*sign,0,-64),[new Vector3(25*sign,4.8,-64)]),null);
    for(const delivery of [true,false]) {
      const cost=customsCost(gate.id,delivery),other=customsCost(gate.id===8?9:8,delivery);
      for(const [from,to] of [[outside,inside],[inside,outside],[outside,half],[half,outside]]) {
        assert.equal(cost(from,to),0);
        assert.ok(other(from,to)>0);
      }
    }
  }
  assert.equal(customsCost(0,true),null);
});

test('the customs handrail offers a short drop without making a walk link for patrols',()=>{
  const w=new PhysicsWorld();
  w.addBox(-44,-1,-68,44,0,-45,{ground:true});
  w.addBox(-26,4.24,-59.7,26,4.8,-52.3);
  w.addBox(-26,4.8,-59.67,26,5.92,-59.53);
  const pos=new Vector3(0,5.92,-59.6),radius=.36;
  const step=customsLanding(w,pos,radius);
  assert.deepEqual(step,{x:0,y:4.8,z:-56});
  assert.equal(w.walkableLink(pos,step,radius,1.8),false);
  assert.equal(customsLanding(w,step,radius),null);
  assert.equal(customsLanding(w,new Vector3(0,0,-59.6),radius),null);
  const body={pos:pos.clone(),vel:new Vector3(0,0,6),radius,height:1.8,onGround:true,step:.55,airStep:.34,snap:.42};
  for(let f=0;f<18;f++) w.moveBody(body,1/30);
  assert.ok(body.onGround && body.pos.distanceTo(step)<1e-6);
  w.addBox(-2,4.8,-58,2,7.5,-57);
  assert.equal(customsLanding(w,pos,radius),null,'obstruction in the way');
});

test('the west archive detour keeps the southern return lane out of the cargo yard',()=>{
  const west=customsCost(8,true),south=new Vector3(26,0,8),yard=new Vector3(12,0,-22);
  assert.equal(west(south,yard),west(yard,south));
  assert.ok(west(south,yard)>0);
  assert.equal(customsCost(8,false)(south,yard),0);
  assert.equal(customsCost(9,true)(south,yard),0);
  assert.equal(west(new Vector3(-35,0,8),new Vector3(-41,0,-28)),0);
  assert.ok(pastWestRamp(south) && pastWestRamp(new Vector3(-42,0,-56)));
  assert.ok(!pastWestRamp(new Vector3(42,0,-56)));
});

test('the pier archive watch reuses existing posts without moving other rosters',()=>{
  const patrols=[{pts:[[-43,8]],start:0},{pts:[[0,-22]],start:0},{pts:[[65,-40],[81,-35]],start:1}];
  const guardPosts=[{x:-14,z:8},{x:28,z:5},{x:10.4,y:5.2,z:-39.6,yaw:3.1}];
  const map={key:'pier',patrols,guardPosts},original=structuredClone(map);
  const watch=patrolPosts(map,true);
  assert.deepEqual(watch.patrols,[patrols[2],patrols[1],patrols[0]]);
  assert.deepEqual(watch.guardPosts,[{...guardPosts[2],yaw:Math.atan2(10.4-43,56-39.6)},guardPosts[1],guardPosts[0]]);
  assert.deepEqual(patrolPosts(map,true),watch);
  assert.deepEqual(map,original);
  assert.equal(patrolPosts(map,false),map);
  const other={...map,key:'souk'};
  assert.equal(patrolPosts(other,true),other);
});

test('navigation follows supported ramps in both directions', () => {
  const world = new PhysicsWorld();
  world.addBox(-5, -1, -3, 0, 0, 3, { ground: true });
  world.addRamp(0, -2, 7, 2, 0, 0, 2.6, 0, 1);
  world.addBox(7, 0, -3, 15, 2.6, 3);
  const graph = new NavGraph(world, [[-1, 0], [8, 0, 2.6], [13, 0, 2.6]]);
  assert.ok(graph.nodes[0].links.some(l => l.to === 1));
  assert.ok(graph.nodes[1].links.some(l => l.to === 0));
  const path = patrolPath({world,nav:graph},{x:-1,y:0,z:0},{x:13,y:2.6,z:0},.34);
  assert.ok(path.some(p => p.y > 2.5));
});

test('patrol pursuit keeps a supported ramp and retargets a different floor at identical coordinates',()=>{
  const world=new PhysicsWorld();
  world.addBox(-18,-1,-10,22,0,10,{ground:true});
  world.addBox(-15,3.5,-4,0,4,4);
  world.addRamp(0,-2,12,2,0,0,4,0,-1);
  const nav=new NavGraph(world,[[-8,0],[-8,6],[13,6],[13,0],[6,0,2],[0,0,4],[-8,0,4]]);
  const map={world,nav},pos=new Vector3(-8,0,0);
  const actor={game:{random:new MatchRandom(12),map},body:{pos,vel:new Vector3(),onGround:true,radius:.34,height:1.74}};
  assert.equal(patrolStep(actor,-8,0,0,.04),null);
  assert.ok(patrolStep(actor,-8,4,0,.04));
  const choice=actor.path;
  assert.equal(choice.at(-1).y,4);
  let climbed=false;
  for(let i=0;i<10;i++) {
    actor.repathT=0;
    const step=patrolStep(actor,-8,4,0,.04);
    if(!step) break;
    assert.strictEqual(actor.path,choice);
    assert.ok(world.walkableLink(pos,step,.34));
    if(step.y>0) climbed=true;
    pos.copy(step);
  }
  assert.ok(climbed && pos.distanceTo({x:-8,y:4,z:0})<.01);
  const descent=patrolStep(actor,-8,0,0,.04);
  assert.ok(descent && actor.path!==choice && actor.path.at(-1).y===0);
  assert.ok(world.walkableLink(pos,descent,.34));
  const heard=patrolPath(map,pos,{x:-12,y:5.1,z:0},.34);
  assert.equal(heard.at(-1).y,4);
});

test('a patrol stops short of an impact on the heard side and respects floor support',()=>{
  const world=new PhysicsWorld();
  world.addBox(-15,-1,-9,10,0,9,{ground:true});
  world.addBox(-10,3.5,-6,0,4,6,{ground:true});
  world.addBox(-9,0,-5,-8,9,5);
  const nav=new NavGraph(world,[[-3,0],[-3,0,4]]),map={world,nav};
  for(const y of [0,4]) {
    const from=new Vector3(-2,y,0), mark=new Vector3(-8,y+1.2,0);
    const path=impactPath(map,from,mark,.34);
    assert.deepEqual(path,[{x:-6.75,y,z:0}]);
    const actor={game:{random:new MatchRandom(14),map},state:'investigate',impactNoise:true,
      body:{pos:from,vel:new Vector3(),onGround:true,radius:.34,height:1.74}};
    assert.deepEqual(patrolStep(actor,mark.x,mark.y,mark.z,.04),path[0]);
    assert.deepEqual(impactPath(map,path[0],mark,.34),[]);
  }
  // The mark is nearby but across a chasm. Don't set out on a long
  // detour or tell the walker to step into the gap.
  world.addBox(6,-1,14,10,0,20,{ground:true});
  assert.deepEqual(impactPath(map,{x:8,y:0,z:8},{x:8,y:0,z:16},.34),[]);
});

test('a patrol leaves braking room before cutting a corner and reopens the route after displacement',()=>{
  const world=new PhysicsWorld();
  world.addBox(-6,-1,-6,12,0,18,{ground:true});
  world.addBox(-2,0,4,0,3,6);
  const map={world,nav:new NavGraph(world,[])};
  const body={pos:new Vector3(.56,0,0),vel:new Vector3(-4,0,0),onGround:true,radius:.34,height:1.74};
  const bend={x:2,y:0,z:2},goal={x:.56,y:0,z:10};
  const e={game:{random:new MatchRandom(12),map},body};
  setPatrolPath(e,goal.x,0,10,[bend,goal]);
  const walk=()=>patrolStep(e,goal.x,0,10,.04);
  assert.ok(world.walkableLink(body.pos,goal,.4));
  assert.strictEqual(walk(),bend);
  body.vel.set(0,0,0);
  e.pullT=0;
  assert.strictEqual(walk(),goal);
  body.pos.copy(goal);
  assert.equal(walk(),null);
  body.pos.z-=3;
  e.repathT=0;
  assert.deepEqual(walk(),goal);
});

test('patrol searches keep the last known floor and decline a sweep beyond the time budget',()=>{
  const world=new PhysicsWorld();
  world.addBox(-24,-1,-8,24,0,8,{ground:true});
  world.addBox(-22,3,-4,21,3.4,4);
  const map={world,nav:new NavGraph(world,[[0,0],[0,0,3.4],[13,0],[13,0,3.4]])};
  const e={game:{random:new MatchRandom(12),map},last:new Vector3(0,3.4,0),body:{pos:new Vector3(0,3.4,0),radius:.34}};
  assert.ok(!patrolSweep(e,1));
  assert.ok(patrolSweep(e,3.7));
  assert.deepEqual(e.last.toArray(),[13,3.4,0]);
  assert.ok(e.path.every(n=>n.y===3.4));
});

test('patrol cover checks the remembered angle, both shoulders, walking floor and teammate reservations',()=>{
  const world=new PhysicsWorld();
  world.addBox(-12,-1,-25,15,0,15,{ground:true});
  world.addBox(-10,3,-24,14,3.4,13);
  world.addBox(-2,3.4,-4.5,2,6,-3.5);
  const map={world,nav:new NavGraph(world,[[0,0],[0,0,3.4],[4,0,3.4]])};
  const pts=patrolCoverPoints(world,{minX:-12,maxX:15,minZ:-25,maxZ:15},map.nav.nodes);
  assert.ok(pts.some(v=>v.x===0&&v.y===3.4&&v.z===-2.65));
  assert.equal(new Set(pts.map(c=>JSON.stringify(c))).size,pts.length);
  const upper={x:0,y:3.4,z:0},low={x:0,y:0,z:0};
  const hero={body:{pos:new Vector3(0,3.4,12)},eye:new Vector3(0,4.9,12)};
  const mate={alive:true,body:{pos:new Vector3()},state:'patrol'};
  const e={game:{random:new MatchRandom(12),map,world,player:hero},body:{pos:new Vector3(4,3.4,0),radius:.34},
    sees:false,last:new Vector3(0,3.4,-15),prefRange:12,ai:{coverPoints:[low,upper],list:[mate]}};
  const find=()=>findPatrolCover(e,false,5.6);
  const choice=find();
  assert.strictEqual(choice.point,upper);
  assert.deepEqual(choice.path,[upper]);
  mate.state='cover';mate.coverPt=upper;
  assert.equal(find(),null);
  mate.alive=false;
  e.sees=true;
  assert.equal(find(),null);
  e.sees=false;
  world.addBox(5.94,3.4,-4,6.06,6,-3);
  e.ai.coverPoints=[{x:6,y:3.4,z:0}];
  e.last.x=6;
  assert.ok(!world.lineClear(6,4.9,0,6,4.9,-15));
  assert.equal(find(),null);
});

test('adjacent rails with a slit between samples do not count as continuous patrol cover',()=>{
  const world=new PhysicsWorld();
  world.addBox(-8,-1,-16,8,0,8,{ground:true});
  world.addBox(-.23,0,-3.1,-.031,2,-3);
  world.addBox(-.013,0,-3.1,.24,2,-3);
  const map={world,nav:new NavGraph(world,[])},point={x:0,y:0,z:0};
  const e={game:{random:new MatchRandom(12),map,world},body:{pos:new Vector3(3,0,0),radius:.34},sees:false,
    last:new Vector3(0,0,-12),prefRange:12,ai:{list:[],coverPoints:[point]}};
  for(const x of [-.22,0,.22]) assert.ok(!world.lineClear(x,1.45,0,0,1.5,-12));
  assert.ok(world.lineClear(-.029,1.45,0,0,1.5,-12));
  assert.equal(findPatrolCover(e,false,5.6),null);
});

test('a wall hiding a long detour cannot promise quick cover on its far side',()=>{
  const world=new PhysicsWorld();
  world.addBox(-18,-1,-25,18,0,25,{ground:true});
  world.addBox(-.5,0,-18,.5,3,18);
  const map={world,nav:new NavGraph(world,[[-2,-19],[2,-19],[-2,19],[2,19]])};
  const point={x:2,y:0,z:0},body={pos:new Vector3(-2,0,0),radius:.34};
  const e={body,game:{random:new MatchRandom(12),map,world},last:new Vector3(-12,0,0),sees:false,
    prefRange:13,ai:{list:[],coverPoints:[point]}};
  assert.ok(route(map,body.pos,point,body.radius).length>1);
  assert.deepEqual(route(map,body.pos,point,body.radius,null,30),[]);
  assert.ok(route(map,body.pos,point,body.radius,null,50).length>1);
  for(const far of [true,false]) assert.equal(findPatrolCover(e,far,5.6),null);
});

test('navigation rejects unsupported gaps, walls, and low headroom', () => {
  const world = new PhysicsWorld();
  world.addBox(-3, -1, -3, 0, 0, 3, { ground: true });
  world.addBox(2, -1, -3, 7, 0, 3, { ground: true });
  assert.equal(world.walkableLink({ x: -1, y: 0, z: 0 }, { x: 4, y: 0, z: 0 }), false);
  world.addBox(0, -1, -3, 2, 0, 3, { ground: true });
  world.addBox(1, 1.5, -3, 2, 3, 3);
  assert.equal(world.walkableLink({ x: -1, y: 0, z: 0 }, { x: 4, y: 0, z: 0 }), false);
});

test('player acceleration, braking and reversing integrate to the same distance at each frame rate', () => {
  const world=new PhysicsWorld();
  world.addBox(-20,-1,-20,20,0,20,{ground:true});
  const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' vs '+b);
  const speed=6.2, acc=58;
  for(const pattern of [[.04],[1/30],[1/60],[1/144],[1/240],[.031,.012,.039,.016]]) {
    const b={pos:new Vector3(),vel:new Vector3(),radius:.36,height:1.8,onGround:true,step:.55,airStep:.34,snap:.42};
    const advance=(duration,target,a)=>{
      for(let i=0;duration>1e-10;i++) {
        const dt=Math.min(duration,pattern[i%pattern.length]);
        movePlayer(world,b,target,0,a,dt);
        duration-=dt;
      }
    };
    advance(.12,speed,acc);
    close(b.pos.x,speed*(.12-speed/(2*acc)));
    close(b.vel.x,speed);
    const started=b.pos.x;
    advance(.24,-speed,acc);
    close(b.pos.x,started-speed*(.24-2*speed/acc));
    close(b.vel.x,-speed);
    const stopping=b.pos.x;
    advance(.17,0,46);
    close(b.pos.x,stopping-speed*speed/92);
    close(b.vel.x,0);
    assert.ok(b.onGround);
  }
});

test('grounded players stop in reach, slide past shoulders and can retreat from contact',()=>{
  const w=new PhysicsWorld();
  w.addBox(-25,-1,-25,25,0,25,{ground:true});
  const enemy={alive:true,body:{pos:new Vector3(0,0,-5),radius:.34,height:1.74}};
  for(const hz of [25,30,60,90,120,144,240]) {
    const b={pos:new Vector3(),vel:new Vector3(),radius:.36,height:1.8,onGround:true,step:.55,snap:.42};
    const press=(x,z,frames=hz)=>{
      let min=100;
      for(let i=0;i<frames;i++){
        movePlayer(w,b,x,z,58,1/hz,[enemy]);
        min=Math.min(min,b.pos.distanceTo(enemy.body.pos));
      }
      return min;
    };
    assert.ok(press(0,-9)>=.7 && Math.abs(b.pos.z+4.275)<1e-6);
    assert.ok(Math.abs(b.vel.z)<1e-5);
    press(0,5.1,Math.ceil(.3*hz));
    assert.ok(b.pos.z> -3.1);
    assert.ok(press(0,-9)>=.7);
    assert.ok(press(4,-4)>=.7 && b.pos.z< -7 && b.pos.x>2);
    for(const kind of ['defeated','grace','bridge']) {
      b.pos.set(0,0,0);b.vel.set(0,0,0);
      enemy.alive=kind!=='defeated';enemy.shield=kind==='grace'?1:0;
      enemy.body.pos.y=kind==='bridge'?4:0;
      press(0,-9);
      assert.ok(b.pos.z< -8,kind);
    }
    enemy.body.pos.y=0;
  }
});

test('a protected actor lets a rival through while teammates still queue',()=>{
  const w=new PhysicsWorld();
  const lead={alive:true,body:{pos:new Vector3(),radius:.34},shield:1};
  const b={pos:new Vector3(0,0,.72),vel:new Vector3(0,0,-5),radius:.34,onGround:true};
  spaceTeam(b,[lead],1/30,w);
  assert.ok(b.vel.z>-.5);
  b.vel.z=-5;
  spaceTeam(b,null,1/30,w,null,[lead]);
  assert.equal(b.vel.z,-5);
});

test('touchdown time and speed follow the slope through a platform seam',()=>{
  for(const hz of [25,27,60,90,144,240]) for(const axis of [0,2]) for(const dir of [-1,1]) {
    const w=new PhysicsWorld();
    if(axis===0) w.addBox(dir===1?6:-10,-1,-6,dir===1?10:-6,4,6);
    else w.addBox(-6,-1,dir===1?6:-10,6,4,dir===1?10:-6);
    const ramp=w.addRamp(-6,-6,6,6,-1,0,4,axis,dir);
    const dt=1/hz, radius=.36;
    for(const sign of [-1,1]) for(const along of [0,6-radius-.012,6-radius,6-radius+.012]) {
      const at=dt*.84,speed=sign*dir*6.2;
      const vx=axis===0?speed:0,vz=axis===2?speed:0;
      const x=axis===0?dir*along:0,z=axis===2?dir*along:0;
      const y=w.topAt(ramp,x,z,radius)+14*at+.5*w.gravity*at*at;
      const b={pos:new Vector3(x-vx*at,y,z-vz*at),vel:new Vector3(vx,-14,vz),radius,
        height:1.8,onGround:false,step:.55,airStep:.34,snap:.42};
      w.moveBody(b,dt);
      assert.ok(b.onGround);
      assert.ok(Math.abs(b.landAfter-at)<1e-7);
      assert.ok(Math.abs(b.landed-14-w.gravity*at)<1e-5);
      assert.equal(b.pos.y,w.groundAt(b.pos.x,b.pos.z,radius,8));
      assert.equal(b.groundCol,w._gcol);
    }
  }
});

test('wall sliding cancels only the blocked axis and preserves jump height',()=>{
  const world=new PhysicsWorld();
  world.addBox(-10,-1,-10,10,0,10,{ground:true});
  world.addBox(1,0,-10,1.1,5,10);
  for(const fps of [25,30,60,120,240]) {
    const b={pos:new Vector3(),vel:new Vector3(4,8.4,4),radius:.36,height:1.8,onGround:false,step:.55,airStep:.34,snap:.42};
    let apex=0;
    for(let i=0;i<fps;i++) {
      movePlayer(world,b,4,4,13,1/fps);
      apex=Math.max(apex,b.pos.y);
      assert.ok(b.pos.x<=.64);
    }
    assert.ok(b.onGround && b.vel.x===0 && b.vel.z===4);
    assert.ok(Math.abs(b.pos.z-4)<1e-6);
    assert.ok(Math.abs(apex-8.4**2/(2*world.gravity))<.005);
    movePlayer(world,b,-4,4,58,1/fps);
    assert.ok(b.vel.x<0 && b.pos.x<.64);
  }
});

test('consecutive shots retain spread only while the weapon is settling',()=>{
  assert.equal(recoverSpread(0,0),0); // no gun equipped
  for(const [rpm,kick] of [[740,.28],[600,.36],[400,.45],[48,0]]) {
    const interval=60/rpm;
    assert.equal(recoverSpread(kick,-.001,rpm),kick);
    assert.equal(recoverSpread(kick,0,rpm),kick);
    let last=kick;
    for(let ms=1;ms<=220;ms++) {
      const next=recoverSpread(kick,ms/1000,rpm);
      assert.ok(next>=0 && next<=last);
      last=next;
    }
    assert.equal(last,0);
    assert.equal(recoverSpread(kick,.3,rpm),0);
    const next=recoverSpread(kick,interval,rpm);
    if(rpm>400) assert.ok(next>kick/2 && next<kick*.6);
    else if(kick) assert.ok(next>0 && next<kick/4);
    else assert.equal(next,0);
  }
});

test('recoil holds briefly and settles smoothly even when a step crosses the release',()=>{
  const recoil=new Recoil();
  recoil.kick(0,.8,-.4);
  recoil.sample(.13);
  const held=.8*(1-Math.exp(-26*.13));
  assert.ok(Math.abs(recoil.pitch-held)<1e-10);
  const until=.307, dt=.00001;
  let reference=held;
  for(let i=0;i<17700;i++) {
    const goal=.8*Math.exp(-5.5*(i+.5)*dt);
    reference+=(goal-reference)*(1-Math.exp(-26*dt));
  }
  recoil.sample(until);
  assert.ok(Math.abs(recoil.pitch-reference)<1e-8);
  assert.ok(Math.abs(recoil.yaw+reference/2)<1e-8);
  recoil.kick(until,.2,.15);
  assert.ok(Math.abs(recoil.pitch-reference)<1e-8);
  recoil.sample(until+.04);
  assert.ok(recoil.pitch>reference);
  recoil.reset();
  recoil.sample(0);
  assert.equal(recoil.pitch,0);
  assert.equal(recoil.yaw,0);
});

test('nearby physics probes reuse cell candidates without freezing positions or prop heights',()=>{
  const w=new PhysicsWorld();
  assert.equal(w.groundAt(1,1,.1,2),-1e9);
  const ground=w.addBox(-64,-1,-64,64,0,64,{ground:true});
  assert.equal(w.groundAt(1,1,.1,2),0);
  assert.equal(w._gcol,ground);
  const drum=w.addBox(2,0,2,3,.9,3);
  assert.equal(w.groundAt(2.5,2.5,.1,2),.9);
  const before=w.tick;
  assert.equal(w.bodyFree(2.5,.5,2.5,.1,1.8),false);
  assert.equal(w.groundAt(6,6,.1,2),0);
  assert.equal(w.tick,before);
  drum.maxY=.42;
  assert.equal(w.bodyFree(2.5,.5,2.5,.1,1.8),true);
  assert.equal(w.groundAt(2.5,2.5,.1,2),.42);
  assert.equal(w.tick,before);
  const ramp=w.addRamp(6,1,10,3,0,0,2,0,1);
  assert.equal(w.groundAt(7.25,2,.25,3),.75);
  assert.equal(w.groundAt(7.99,2,.01,3),1);
  assert.equal(w.groundAt(8.5,2,.5,3),1.5);
  assert.equal(w._query(5,1,11,3).filter(c=>c===ramp).length,1);
  assert.equal(w.groundAt(-2,2,.1,3),0);
  assert.equal(w.groundAt(2.5,2.5,.1,2),.42);
});

test('squad routes preserve tie ordering, independent waypoints and dynamic shortcuts',()=>{
  const world=new PhysicsWorld();
  world.addBox(-32,-1,-32,32,0,32,{ground:true});
  const barrier=world.addBox(-1,0,-2,1,.9,2);
  const points=[[0,-6],[-3,-3],[3,-3],[-3,3],[3,3],[0,6]];
  const nav=new NavGraph(world,points),map={world,nav};
  const a=new Vector3(0,0,-6),b=new Vector3(0,0,6);
  const left=route(map,a,b);
  assert.ok(left[0].x<0);
  assert.equal(left.at(-1),b);
  const other=route(map,b,a);
  const copy=route(map,a,b);
  assert.deepEqual(copy,left);
  other.shift();left.shift();
  assert.equal(copy[0].id,1);
  assert.equal(other.at(-1),a);
  assert.equal(route(map,new Vector3(90,0,90),a).length,0);
  assert.deepEqual(route(map,a,b),copy);
  barrier.maxY=.42;
  assert.deepEqual(route(map,a,b),[b]);
  barrier.maxY=.9;
  assert.deepEqual(route(map,a,b),copy);
});

test('exposure counts only the segment inside the current beacon approach',()=>{
  const centre=new Vector3();
  const score=(a,b)=>crossingCost(a,b,centre);
  const left=new Vector3(-30,0,0),right=new Vector3(30,0,0);
  assert.equal(score(left,right),110);
  assert.equal(score(right,left),110);
  assert.equal(score(left,centre)+score(centre,right),score(left,right));
  assert.equal(score(left,left),0);
  assert.equal(score(left,new Vector3(-22,0,0)),0);
  assert.equal(score(new Vector3(-30,0,22),new Vector3(30,0,22)),0);
  assert.equal(score(new Vector3(-30,23,0),new Vector3(30,23,0)),0);
  assert.equal(score(centre,new Vector3(3,4,0)),12.5);
});

test('map previews stop at the first supported height and measure horizontal running time',()=>{
  const point=new Vector3(0,4,0),a=new Vector3(0,0,14),b={x:0,y:4,z:6};
  const path=[b,point];
  assert.ok(Math.abs(runTime(a,path,point)-(14-SIGNAL.radius)/8)<.002);
  assert.equal(runTime(a,[],point),Infinity);
  assert.equal(runTime(point,[],point),0);
  const above=new Vector3(0,5.6,2);
  assert.ok(Math.abs(runTime(above,[point],point)-(2-2*.85/1.6)/8)<.001);
  const east=new Vector3(8,4,0),west=new Vector3(-8,4,0);
  assert.ok(Math.abs(runTime(west,[east],point)-(8-SIGNAL.radius)/8)<1e-9);
  const lower=new Vector3(-8,0,0);
  assert.equal(runTime(lower,[new Vector3(8,0,0)],point),Infinity);
  assert.deepEqual(path,[b,point]);
});

test('personal sprint estimates account for the equipped speed, starting velocity and sharp turns',()=>{
  const start=new Vector3(),end=new Vector3(0,0,-31);
  const rest=new Vector3(),pace=9,forward=new Vector3(0,0,-pace);
  const moving=runTime(start,[end],end,pace,forward);
  assert.ok(Math.abs(moving-(31-SIGNAL.radius)/pace)<.01);
  const standing=runTime(start,[end],end,pace,rest);
  assert.ok(standing>moving && standing<runTime(start,[end],end,pace,forward.clone().negate()));
  assert.ok(standing>runTime(start,[end],end,10.26,rest));
  const via=new Vector3(0,0,-15),corner=new Vector3(16,0,-15);
  assert.ok(runTime(start,[via,corner],corner,pace,rest)>standing);
  assert.equal(runTime(end,[end],end,pace,rest),0);
  assert.deepEqual(forward.toArray(),[0,0,-pace]);
});

test('the optional personal route requires a real sight line benefit and preserves the regular route',()=>{
  const world=new PhysicsWorld(),point=new Vector3();
  world.addBox(-50,-1,-50,50,0,50,{ground:true});
  const makeMap=()=>({world,nav:new NavGraph(world,[[-16,-24],[-16,-30],[0,-30],[16,-30],[16,-24]])});
  const from=new Vector3(-16,0,-24),to=new Vector3(16,0,-24);
  const body={pos:from,radius:.36,height:1.8},direct=[to];
  assert.equal(coveredRoute(makeMap(),point,from,to,body,direct),null);
  world.addBox(-14.5,0,-26.5,14.5,5,-26);
  const path=coveredRoute(makeMap(),point,from,to,body,direct);
  assert.ok(path.some(p=>p.z===-30));
  assert.equal(path.at(-1),to);
  assert.equal(coveredRoute(makeMap(),point,to,to,body,direct),null);
  assert.deepEqual(direct,[to]);
  assert.deepEqual(from.toArray(),[-16,0,-24]);
});

test('a runner can rejoin ahead after overshooting a corner but cannot jump floors',()=>{
  const world=new PhysicsWorld();
  world.addBox(-20,-1,-20,20,0,20,{ground:true});
  const body={pos:new Vector3(2,0,1.25),radius:.36};
  const start=new Vector3(),end=new Vector3(14,0,0);
  assert.equal(routeTurn(world,body,start,end),end);
  world.addBox(6,0,.65,9,3,2);
  assert.ok(!world.walkableLink(body.pos,end,body.radius,1.8));
  const bend=routeTurn(world,body,start,end);
  assert.ok(bend && bend.x>body.pos.x && bend.x<6);
  assert.ok(world.walkableLink(body.pos,bend,body.radius,1.8));
  assert.ok(world.walkableLink(bend,end,body.radius,1.8));
  body.pos.z=4;
  assert.equal(routeTurn(world,body,start,end),null);
  world.addBox(-1,3,-2,15,3.3,2);
  body.pos.set(2,3.3,0);
  assert.equal(routeTurn(world,body,start,end),null);
});

test('personal directions can leave a low stack without accepting a distant drop or crossing a wall',()=>{
  const world=new PhysicsWorld();
  world.addBox(-20,-1,-20,20,0,20,{ground:true});
  const start=new Vector3(0,.66,0),end=new Vector3(12,0,0);
  const body={pos:start,radius:.36},map={world,nav:{nodes:[]}};
  world.addBox(-1,0,-.5,.6,.66,.5);
  assert.equal(world.walkableLink(start,end,body.radius,1.8),false);
  assert.equal(routeTurn(world,body,new Vector3(-2,0,0),end),end);
  assert.deepEqual(playerRoute(map,start,end,body),[end]);
  assert.equal(world.walkableLink(end,start,body.radius,1.8),false);
  world.addBox(1,0,-2,2,2,2);
  assert.deepEqual(playerRoute(map,start,end,body),[]);
  world.addBox(-1,0,3,5,.66,5);
  assert.deepEqual(playerRoute(map,new Vector3(0,.66,4),new Vector3(12,0,4),body),[]);
  world.addBox(-1,0,7,1,1,9);
  assert.deepEqual(playerRoute(map,new Vector3(0,1,8),new Vector3(12,0,8),body),[]);
});

test('scouts choose supported cover from public sight lines and leave a safe post alone',()=>{
  const world=new PhysicsWorld();
  world.addBox(-20,-1,-20,20,0,20,{ground:true});
  const point=new Vector3(0,0,-10),next=new Vector3(0,0,10),goal=new Vector3(1.7,0,8.72);
  const match={game:{world},point,next},actor={body:{radius:.36,height:1.8}};
  assert.equal(stagingSpot(match,actor,goal),goal);
  world.addBox(-.85,0,4,.85,2.5,4.4);
  const covered=stagingSpot(match,actor,goal);
  assert.ok(atBeacon(covered,next) && world.walkableLink(next,covered,.36,1.8));
  assert.ok(world.lineClear(0,1.45,-10,goal.x,1.42,goal.z));
  for(const x of [-1.9,0,1.9]) for(const edge of [-.24,0,.24]) {
    assert.ok(!world.lineClear(x,1.45,-10,covered.x+edge,1.42,covered.z));
  }
  assert.equal(stagingSpot(match,actor,covered),covered);
  assert.deepEqual(goal.toArray(),[1.7,0,8.72]);
  world.addBox(-.45,0,covered.z-.4,.45,2,covered.z+.4);
  const alternate=stagingSpot(match,actor,goal);
  assert.ok(alternate.distanceTo(covered)>.6);
  assert.ok(world.bodyFree(alternate.x,alternate.y,alternate.z,.36,1.8));
});

test('a scout checks the crouched sight line under a walkway before settling',()=>{
  const world=new PhysicsWorld(),actor={body:{radius:.36,height:1.8}};
  world.addBox(-20,-1,-20,20,0,20,{ground:true});
  world.addBox(-6,1.25,4,6,2,4.4);
  world.addBox(-.85,0,4,.85,2,4.4);
  const point=new Vector3(0,0,-10),next=new Vector3(0,0,10),goal=new Vector3(1.7,0,8.72);
  const sight=(spot,y)=>world.lineClear(0,1.45,-10,spot.x,y,spot.z);
  assert.ok(!sight(goal,1.42) && sight(goal,.9));
  const covered=stagingSpot({game:{world},point,next},actor,goal);
  assert.ok(atBeacon(covered,next) && world.walkableLink(next,covered,.36,1.8));
  for(const y of [.65,.9,1.08,1.42]) assert.ok(!sight(covered,y));
});

test('approach behind cover beyond the active ring only if the rotation clock allows it',()=>{
  const world=new PhysicsWorld();
  world.addBox(-50,-1,-50,50,0,50,{ground:true});
  const wall=world.addBox(-14.5,0,-26.5,14.5,5,-26);
  const nav=new NavGraph(world,[[-16,-24],[-16,-30],[0,-30],[16,-30],[16,-24]]);
  const drum={done:false,i:0},map={world,nav,drums:[drum]};
  const pos=new Vector3(-16,0,-24),goal=new Vector3(16,0,-24);
  const actor={goal,body:{pos,radius:.36,height:1.8},path:[]};
  const match={game:{random:new MatchRandom(12),map},point:new Vector3(),next:goal,scout:actor,round:{left:10,owner:'away'}};
  const squad=new Squad(match);
  assert.equal(crossingCost(pos,goal,match.point),0);
  const path=squad.approach(actor);
  assert.ok(path.some(p=>p.z===-30));
  assert.ok(runTime(pos,path,goal)<match.round.left);
  assert.deepEqual(path.at(-1),goal);
  match.round.left=4;
  assert.deepEqual(squad.approach(actor),[goal]);
  match.round.left=10;
  assert.deepEqual(squad.approach(actor),path);
  // The same graph remains walkable when a supporting obstacle falls,
  // but it no longer screens the longer route from the beacon.
  wall.maxY=.42;drum.done=true;
  assert.deepEqual(squad.approach(actor),[goal]);
  assert.equal(actor.path.length,0);
});

test('only the scout with time in hand takes a flank, even across walkable shortcuts',()=>{
  const world=new PhysicsWorld();
  world.addBox(-45,-1,-45,45,0,45,{ground:true});
  const map={world,nav:new NavGraph(world,[[-30,0],[-30,24],[-10,24],[10,24],[30,24],[30,0]])};
  const pos=new Vector3(-30,0,0),goal=new Vector3(30,0,0);
  const scout={body:{pos,radius:.36,height:1.8},goal,path:[]};
  const match={game:{random:new MatchRandom(12),map},point:new Vector3(),scout,round:{left:30,owner:'away'}};
  const squad=new Squad(match);
  const flank=squad.approach(scout);
  assert.ok(flank.length>1 && flank.every(p=>p.z>=22 || p.x===pos.x || p.x===goal.x));
  assert.ok(flank.at(-1).equals(goal));
  assert.deepEqual(squad.approach({...scout}),[goal]);
  match.round.left=7;
  assert.deepEqual(squad.approach(scout),[goal]);
  match.round.left=35;match.round.owner='home';
  assert.deepEqual(squad.approach(scout),[goal]);
  scout.path=flank;
  assert.equal(squad.approach(scout),flank);
  scout.path=[];
  match.round.owner='contested';
  assert.deepEqual(squad.approach(scout),flank);
  map.nav.nodes=[];
  assert.deepEqual(squad.approach(scout),[goal]);
});

test('flat spans skip probes only with one full floor and unobstructed headroom',()=>{
  const w=new PhysicsWorld();
  const a=new Vector3(-9,2,0),b=new Vector3(9,2,0);
  const floor=w.addBox(-12,1,-2,12,2,2);
  let count=0;
  const sample=w.groundAt.bind(w);
  w.groundAt=(...args)=>{count++;return sample(...args);};
  const check=(allowed,fast)=>{
    for(const [p,q] of [[a,b],[b,a]]) {
      count=0;
      assert.equal(w.walkableLink(p,q,.42,1.74),allowed);
      assert.equal(count===0,fast);
    }
  };
  check(true,true);
  // The slab remains in its original grid cells as its edge recedes.
  floor.maxX=-.6;
  w.addBox(.6,1,-2,12,2,2);
  check(false,false);
  w.addBox(-.6,1,-2,.6,2,2);
  check(true,false);
  floor.maxX=12;
  const step=w.addBox(-1,2,-2,1,2.3,2);
  check(true,false);
  step.maxY=2.54;
  check(false,false);
  step.maxY=2;
  const beam=w.addBox(-1,3.65,-2,1,3.8,2,{nav:false});
  check(false,false);
  beam.minY=3.8;
  check(true,true);
  w.addRamp(-4,-2,4,2,2,2,3.3,0,1);
  check(false,false);
});

test('walking links catch glancing wall corners and distinguish climbing from stepping down',()=>{
  const w=new PhysicsWorld(),a=new Vector3(),b=new Vector3(3,0,3);
  w.addBox(-12,-1,-12,12,0,12,{ground:true});
  // A 3 cm corner crossing fits between two ordinary floor probes.
  w.addBox(.82,0,-2,3,2.4,.13);
  assert.equal(w.walkableLink(a,b,.36),false);
  assert.equal(w.walkableLink(b,a,.36),false);
  assert.equal(w.walkableLink(a,b,.29),true);
  // A change in the destination floor must not disable the corner sweep.
  w.addBox(2,0,2,5,.35,5);
  const raised=new Vector3(3,.35,3);
  assert.equal(w.walkableLink(a,raised,.36),false);
  assert.equal(w.walkableLink(raised,a,.36),false);
  assert.equal(w.walkableLink(a,raised,.29),true);
  assert.equal(w.walkableLink(raised,a,.29),true);
  w.addBox(-8,0,-2,-5,.47,2);
  const top=new Vector3(-6,.47,0),road=new Vector3(-3,0,0);
  assert.equal(w.walkableLink(road,top,.36),true);
  assert.equal(w.walkableLink(top,road,.36),false);
});

test('route chevrons follow the whole slope when travelling diagonally or across the grade',()=>{
  const trail=new Trail(),matrix=new Object3D().matrix,v=new Vector3();
  const verts=trail.mesh.geometry.attributes.position;
  for(const axis of [0,2]) for(const dir of [-1,1]) {
    const world=new PhysicsWorld();
    world.addBox(-16,-1,-16,16,0,16,{ground:true});
    const ramp=world.addRamp(-12,-12,12,12,0,0,7.2,axis,dir);
    const point=(x,z)=>new Vector3(x,world.groundAt(x,z,.36,8),z);
    for(const [x,z] of [[0,8],[8,0],[7,7],[-7,7],[-7,-7]]) {
      const a=point(-x,-z),b=point(x,z);
      trail.update(world,a,[b],0x69e5ff);
      assert.ok(trail.mesh.count>=6 && trail.mesh.count<=9);
      for(let i=0;i<trail.mesh.count;i++) {
        trail.mesh.getMatrixAt(i,matrix);
        const heading=v.setFromMatrixColumn(matrix,2);
        assert.ok(Math.abs(heading.x*z-heading.z*x)<1e-5 && heading.x*x+heading.z*z<0);
        let gap;
        for(let k=0;k<verts.count;k++) {
          v.fromBufferAttribute(verts,k).applyMatrix4(matrix);
          const dy=v.y-world.hAt(ramp,v.x,v.z);
          assert.ok(dy>.02 && dy<.11 && (gap===undefined || Math.abs(dy-gap)<1e-5));
          gap=dy;
        }
      }
    }
  }
});

test('route chevrons keep their positions as the player advances and clear an ended route',()=>{
  const world=new PhysicsWorld(),trail=new Trail(),m=new Object3D().matrix;
  world.addBox(-5,-1,-5,35,0,35,{ground:true});
  const path=[new Vector3(10,0,0),new Vector3(10,0,12)];
  const read=x=>{
    trail.update(world,new Vector3(x,0,0),path,0xffc553);
    return Array.from({length:trail.mesh.count},(_,i)=>{
      trail.mesh.getMatrixAt(i,m);
      return new Vector3().setFromMatrixPosition(m);
    });
  };
  const old=read(0);
  for(const x of [.45,1.1,1.45,2.1,4.7,7.3,9.8]) {
    const next=read(x);
    assert.ok(next.length>=4);
    for(const p of next.slice(0,-1)) assert.ok(old.some(q=>p.distanceTo(q)<1e-5));
  }
  trail.update(world,path[1],[],0x69ffb2);
  assert.equal(trail.mesh.count,0);
});

test('route arrows narrow beside a wall and stay on a walkway above the street',()=>{
  const world=new PhysicsWorld(),trail=new Trail(),m=new Object3D().matrix,p=new Vector3();
  world.addBox(-15,-1,-15,15,0,15,{ground:true});
  world.addBox(-.39,3.5,-12,1,4,12);
  world.addBox(.38,4,-10,1,6,10);
  const verts=trail.mesh.geometry.attributes.position;
  trail.update(world,new Vector3(0,4,-9),[new Vector3(0,4,9)],0x69ffb2);
  assert.ok(trail.mesh.count>=6);
  for(let i=0;i<trail.mesh.count;i++) {
    trail.mesh.getMatrixAt(i,m);
    for(let k=0;k<verts.count;k++) {
      p.fromBufferAttribute(verts,k).applyMatrix4(m);
      assert.ok(p.x>-.39 && p.x<.38 && p.y>4 && p.y<4.11);
    }
  }
});

test('a blind corner gets a visible arrow on the outgoing lane without pointing at the wall',()=>{
  const world=new PhysicsWorld(),trail=new Trail(),m=new Object3D().matrix;
  world.addBox(-30,-1,-30,30,0,30,{ground:true});
  world.addBox(-20,0,-10,-.55,3,-.4);
  const eye=new Vector3(0,1.6,-.84);
  const b=new Vector3(-16,0,0);
  assert.ok(!world.lineClear(eye.x,eye.y,eye.z,b.x,.084,b.z));
  trail.update(world,new Vector3(0,0,-.84),[new Vector3(),b,new Vector3(-16,0,12)],0xffce65);
  assert.ok(trail.mesh.count>1);
  trail.mesh.getMatrixAt(0,m);
  const q=new Vector3().setFromMatrixPosition(m);
  assert.ok(world.lineClear(eye.x,eye.y,eye.z,q.x,q.y,q.z));
  assert.ok(m.elements[8]>.5 && Math.abs(m.elements[10])<1e-6);
});

test('arrows avoid cosmetic rails without closing a walking lane or overlapping on a hairpin',()=>{
  const world=new PhysicsWorld(),trail=new Trail(),m=new Object3D().matrix;
  world.addBox(-30,-1,-30,30,0,30,{ground:true});
  world.trackRails=[0];
  const a=new Vector3(0,0,-8),b=new Vector3(0,0,4);
  assert.ok(world.walkableLink(a,b,.36,1.8));
  trail.update(world,a,[b,new Vector3(.12,0,-8)],0xffce65);
  const points=[],verts=trail.mesh.geometry.attributes.position;
  assert.ok(trail.mesh.count>=5 && trail.mesh.count<=9);
  for(let i=0;i<trail.mesh.count;i++) {
    trail.mesh.getMatrixAt(i,m);
    for(let j=0;j<verts.count;j++) {
      const v=new Vector3().fromBufferAttribute(verts,j).applyMatrix4(m);
      assert.ok(Math.abs(v.x)>.07 && v.y<.11);
    }
    const at=new Vector3().setFromMatrixPosition(m);
    assert.ok(points.every(p=>p.distanceTo(at)>.92));
    points.push(at);
  }
});

test('leaving a ramp sideways uses the drop at the footprint edge regardless of sample spacing',()=>{
  for(const axis of [0,2]) for(const dir of [-1,1]) {
    const w=new PhysicsWorld();
    w.addBox(-12,-1,-12,12,0,12,{ground:true});
    w.addRamp(-2,-2,axis===0?2:1,axis===0?1:2,0,0,1.6,axis,dir);
    for(const drop of [.4,.44]) {
      const point=t=>{
        const u=dir*(t-1.36-2.36+drop/.4);
        return axis===0 ? new Vector3(u,0,t) : new Vector3(t,0,u);
      };
      for(let i=0;i<=50;i++) {
        const start=point(-i*.031),end=point(3);
        assert.equal(w.walkableLink(start,end,.36,1.8),drop<.42);
        assert.ok(w.walkableLink(end,start,.36,1.8));
      }
    }
  }
});

test('a local detour never leads an escort over an unsupported edge or through a closed wall',()=>{
  const world=new PhysicsWorld(),a=new Vector3(0,0,0),b=new Vector3(0,0,-7);
  world.addBox(-10,-1,-10,10,0,10,{ground:true});
  world.addBox(-1,0,-2,1,3,-1);
  const map={world,nav:new NavGraph(world,[[0,-7]])};
  for(const [start,end] of [[a,b],[b,a]]) {
    const path=route(map,start,end);
    assert.equal(path.at(-1),end);
    assert.ok(path.length>1);
    let p=start;
    for(const next of path) {
      assert.ok(world.walkableLink(p,next,.36,1.8));
      p=next;
    }
  }
  world.addBox(-10,0,-3,10,3,-2);
  assert.deepEqual(route(map,a,b),[]);
  assert.deepEqual(route(map,b,a),[]);
  world.addBox(-1,2,-1,1,2.5,1);
  assert.deepEqual(route(map,new Vector3(0,2.5,0),b),[]);
});

test('stacked ramp seams support both travel directions regardless of collider order', () => {
  for(const axis of [0,2]) for(const sign of [-1,1]) for(const gap of [0,.1]) for(const reverse of [false,true]) {
    const w=new PhysicsWorld(), key=axis===0?'x':'z';
    const ramp=(a,b,y)=>{
      const from=sign>0?a:-b, to=sign>0?b:-a;
      const bounds=axis===0?[from,-2,to,2]:[-2,from,2,to];
      w.addRamp(...bounds,y,y,y+2.6,axis,sign);
    };
    const upper=()=>ramp(6.1+gap,12.2+gap,5.2);
    if(reverse) upper();
    ramp(0,6.1,2.6);
    if(!reverse) upper();
    for(const speed of [-9,9]) for(const hz of [20,30,60,120]) {
      const dt=1/hz, pos=new Vector3(), vel=new Vector3();
      pos[key]=sign*(6.1-.36+(speed>0?-.01:gap+.01));
      pos.y=w.groundAt(pos.x,pos.z,.36,8); vel[key]=sign*speed;
      const b={pos,vel,radius:.36,height:1.8,onGround:true,step:.55,airStep:.34,snap:.42};
      const start=pos[key];
      for(let frame=1;frame<=10;frame++) {
        w.moveBody(b,dt);
        assert.ok(b.onGround && !b.hitX && !b.hitZ);
        assert.ok(Math.abs(pos[key]-start-vel[key]*frame*dt)<1e-7);
        assert.equal(pos.y,w.groundAt(pos.x,pos.z,.36,8));
      }
    }
  }
});

test('a low ceiling on a slope stops the climb in place and lets a crouched body pass',()=>{
  const w=new PhysicsWorld();
  w.addRamp(0,-1,10,1,0,0,2,0,1);
  w.addBox(4,3,-1,7,4,1);
  const b={pos:new Vector3(4,0,0),vel:new Vector3(4,0,0),radius:.36,height:1.8,onGround:true,step:.55,airStep:.34,snap:.42};
  b.pos.y=w.groundAt(4,0,.36,2);
  for(let j=0;j<40;j++) w.moveBody(b,1/60);
  assert.ok(b.hitX || b.vel.x===0);
  assert.ok(b.pos.x>5.5 && b.pos.x<=5.65);
  assert.ok(w.bodyFree(b.pos.x,b.pos.y,b.pos.z,.36,1.8));
  b.height=1.15; b.vel.x=4;
  for(let j=0;j<40;j++) w.moveBody(b,1/60);
  assert.ok(b.onGround && b.pos.x>8);
});

test('step clearance does not allow walking through a taller wall', () => {
  const world = new PhysicsWorld();
  world.addBox(-10, -1, -10, 10, 0, 10, { ground: true });
  world.addBox(0, 0, -1, 1, 0.3, 1);
  world.addBox(0.1, 0, -1, 1, 3, 1);
  const body = { pos: { x: -.4, y: 0, z: 0 }, vel: { x: 2, y: 0, z: 0 }, radius: 0.36, height: 1.8, onGround: true, step: 0.55, airStep: 0.34, snap: .42 };
  world.moveBody(body, .1);
  assert.equal(body.hitX, true);
  assert.ok(body.pos.x <= -0.26 && body.pos.x >= -.261 && body.pos.y===.3);
});

test('hit reactions preserve the world direction through a turn and brace against a close face',()=>{
  const actor=new HitPose(),hit=new Vector3(.2,1.2,0);
  const twist=hitTwist(new Vector3(),hit,0,1);
  assert.equal(twist,-.2);
  assert.equal(hitTwist(new Vector3(),hit.negate(),0,1),.2);
  actor.strike(1,32,0,1,'body',twist);
  assert.equal(actor.sample(1).z,0);
  const rig={root:new Object3D(),hips:new Object3D(),spine:new Object3D(),
    head:new Object3D(),arms:new Object3D(),cover:{count:0,faces:[{d:.41}]}};
  rig.root.add(rig.hips); rig.hips.add(rig.spine);
  const original=actor.sample(1.067).z;
  for(const yaw of [0,.6,Math.PI/2,-Math.PI/2,Math.PI]) {
    rig.root.rotation.y=yaw;
    rig.hips.rotation.y=.47;
    for(const joint of [rig.spine,rig.head,rig.arms]) joint.rotation.set(0,0,0,'YXZ');
    actor.sample(1.067).apply(rig,1);
    const point=rig.spine.localToWorld(new Vector3(0,.5,0));
    assert.ok(point.z>.04 && Math.abs(point.x)<.006);
    assert.ok(rig.spine.rotation.y<0 && rig.arms.rotation.y>0);
    assert.equal(actor.sample(1.067).z,original);
  }
  rig.cover.count=1;
  for(const joint of [rig.spine,rig.head,rig.arms]) joint.rotation.set(0,0,0,'YXZ');
  actor.sample(1.067).apply(rig,1);
  assert.ok(rig.spine.quaternion.angleTo(new Quaternion())<1e-6);
  assert.ok(rig.head.quaternion.angleTo(new Quaternion())>.02);
  assert.equal(actor.sample(1.4),null);
});

test('a helmet leads the shoulders, a leg hit bends the knees and a near miss only ducks',()=>{
  const impact=new HitPose();
  impact.strike(0,32,1,0,'head');
  const neck=impact.sample(.046).neckX;
  assert.ok(neck>.13 && impact.dip===0);
  assert.ok(impact.sample(.046,true).neckX<neck*.4);
  assert.equal(impact.sample(.4),null);
  impact.strike(.5,32,1,0,'legs');
  assert.ok(impact.sample(.591).dip>.05 && impact.x<.045);
  impact.strike(.5,32,-1,0,'legs');
  assert.ok(impact.sample(.591).dip<=.07 && Math.abs(impact.x)<1e-8);
  impact.reset();
  impact.pass(2);
  assert.ok(impact.sample(2.046).duck>.04);
  assert.equal(impact.dip+Math.abs(impact.x)+Math.abs(impact.z),0);
  assert.equal(impact.sample(2.26),null);
  for(let i=0;i<20;i++) impact.strike(3+i/200,70,.7,.7,'blast',.2);
  const pose=impact.sample(3.13);
  assert.ok(Math.hypot(pose.x,pose.z)<.156 && pose.dip<=.07 && Math.abs(pose.twist)<=.125);
  impact.reset();
  assert.equal(impact.sample(3.14),null);
});

function slopeLegs() {
  const pair=()=>[new Object3D(),new Object3D()];
  const root=new Object3D(),hips=new Object3D(),gait=new Gait(root,hips,pair(),pair(),pair());
  root.add(hips);
  for(const [i,l] of gait.legs.entries()) {
    hips.add(l.upper);l.upper.add(l.lower);l.lower.add(l.boot);
    l.upper.position.x=i?.095:-.095;
    l.lower.position.y=-.44;l.boot.position.y=-.33;
  }
  gait.body={onGround:true,pos:root.position,radius:.36,height:1.8};
  return {root,hips,gait,cover:new CoverPose()};
}

test('both boots straddle a ramp join in either direction without treating the deck as a wall',()=>{
  const v=new Vector3();
  for(const axis of [0,2]) for(const sign of [-1,1]) {
    const w=new PhysicsWorld(),rig=slopeLegs(),{root,gait,cover}=rig;
    const rect=(a,b)=>axis===0?[a,-2,b,2]:[-2,a,2,b];
    const [x,z,X,Z]=rect(-3,3);
    w.addBox(-12,-1,-12,12,0,12,{ground:true});
    w.addRamp(x,z,X,Z,-.1,0,2.4,axis,sign);
    const [u,t,U,T]=rect(sign>0?3:-8,sign>0?8:-3);
    w.addBox(u,2.15,t,U,2.4,T);
    for(const low of [true,false]) for(const yaw of [0,.8,Math.PI/2,Math.PI,-Math.PI/2]) {
      gait.lowStance=low;
      root.rotation.y=yaw;
      for(const edge of [-3,3]) {
        let last;
        for(let j=-20;j<=20;j++) {
          root.position.set(0,0,0).setComponent(axis,sign*(edge+j*.04));
          root.position.y=w.groundAt(root.position.x,root.position.z,.36,3);
          gait.body.groundCol=w._gcol;
          cover.measure(w,rig,yaw);
          assert.equal(cover.tuck,0);
          gait.pose(0,0,1,cover);
          const next=gait.legs.map(l=>{
            let clearance=Infinity;
            for(const side of [-.07,.07]) for(const depth of [-.18,-.04,.09]) {
              l.boot.localToWorld(v.set(side,-.149,depth));
              clearance=Math.min(clearance,v.y-w.groundAt(v.x,v.z,.00001,3));
            }
            assert.ok(clearance>-.006 && clearance<.042,'sole clearance '+clearance);
            return l.boot.getWorldPosition(v).y;
          });
          if(last) for(let i=0;i<2;i++) assert.ok(Math.abs(last[i]-next[i])<.04,'ankle jumped');
          last=next;
        }
      }
    }
  }
});

test('nearby ramps do not lift a body under a walkway or cancel a wall tuck',()=>{
  const w=new PhysicsWorld(),rig=slopeLegs(),{root,gait,cover}=rig;
  gait.body.groundCol=w.addBox(-6,-1,-6,6,0,6,{ground:true});
  w.addRamp(-.1,-1,5,1,2.1,2.3,4,0,1);
  w.addBox(-1,0,-.5,1,1.7,-.46);
  cover.measure(w,rig,0);
  assert.ok(cover.tuck>.9 && !cover.ramp);
  gait.pose(0,0,0,cover);
  assert.equal(gait.surface,0);
  assert.equal(rig.hips.position.y,.92);
  assert.equal(root.position.y,0);
});

test('a replay lifts only grounded soles and keeps the hip, boot pitch and recorded height',()=>{
  const rig=slopeLegs(),{gait,root,hips}=rig;
  const box=gait.body.groundCol={kind:0,maxY:0};
  gait.pose(0,0);
  const slots=[],nodes=[],actor={alive:true},a={},b={};
  root.traverse(m=>nodes.push(m));
  watchFeet(slots,actor,rig,nodes,0);
  recordFeet(slots,a);recordFeet(slots,b);
  box.maxY=-2;
  root.position.y=-.055;
  const leg=gait.legs[0],hip=hips.position.clone();
  const rotation=leg.boot.getWorldQuaternion(new Quaternion());
  const contact=()=>leg.boot.localToWorld(new Vector3(0,-.15,0)).y;
  replayFeet(nodes,a,b);
  assert.ok(Math.abs(contact())<1e-6);
  assert.ok(rotation.angleTo(leg.boot.getWorldQuaternion(new Quaternion()))<1e-6);
  assert.deepEqual(hips.position,hip);
  gait.pose(0,0);
  replayFeet(nodes,a,{...b,cuts:[{start:0,end:nodes.length}]});
  assert.ok(contact()<-.05);
  gait.body.onGround=false;recordFeet(slots,b);
  replayFeet(nodes,a,b);
  assert.ok(contact()<-.05);
  gait.body.onGround=true;actor.alive=false;recordFeet(slots,b);
  assert.equal(b.feet[0],null);
});

test('an uphill crouch keeps both boots planted while the knee pad clears the slope',()=>{
  const ground=new PhysicsWorld();
  const floor=ground.addRamp(-5,-5,5,5,-3,-2,2,2,-1);
  const root=new Object3D(),hips=new Object3D(),pair=()=>[new Object3D(),new Object3D()];
  const gait=new Gait(root,hips,pair(),pair(),pair());
  root.add(hips);root.position.y=.4*.36;
  gait.lowStance=true;
  gait.body={onGround:true,groundCol:floor,pos:root.position};
  for(const [index,leg] of gait.legs.entries()) {
    hips.add(leg.upper);leg.upper.add(leg.lower);leg.lower.add(leg.boot);
    leg.upper.position.x=index ? .095 : -.095;
    leg.lower.position.y=-.44;leg.boot.position.y=-.33;
  }
  const v=new Vector3();
  for(const kneel of [.4,.52,.62,.74,.86,1]) for(let i=0;i<24;i++) {
    const phase=i*Math.PI/12;
    gait.pose(phase,1.9,kneel,null,0);
    const ankles=gait.legs.map(leg=>leg.boot.getWorldPosition(new Vector3()));
    for(const dip of [.035,.07]) {
      gait.pose(phase,1.9,kneel,null,dip);
      for(const [index,leg] of gait.legs.entries()) {
        assert.ok(leg.boot.getWorldPosition(v).distanceTo(ankles[index])<1e-6);
        leg.lower.localToWorld(v.set(0,0,-.124));
        assert.ok(v.y+.4*v.z>0);
      }
    }
  }
});

test('transferring support avoids locked knees without changing the planted foot path',()=>{
  const pair=()=>[new Object3D(),new Object3D()];
  const gait=new Gait(new Object3D(),new Object3D(),pair(),pair(),pair());
  for(const speed of [1.9,3.2,4.4,6.2,9]) {
    const dt=1/60, stride=stepLength(speed);
    const angles=phase=>{
      gait.pose(phase,speed);
      return gait.legs.map(l=>l.lower.rotation.x);
    };
    for(let i=0;i<240;i++) {
      const phase=i*Math.PI/120;
      const a=angles(phase),b=angles(phase+Math.PI*speed*dt/stride);
      for(let j=0;j<2;j++) {
        assert.ok(a[j]<-.12 && a[j]>-Math.PI);
        assert.ok(Math.abs(a[j]-b[j])<.43);
      }
    }
    gait.pose(0,speed);
    const forward=gait.legs[0].forward;
    gait.pose(Math.PI*speed*dt/stride,speed);
    assert.ok(Math.abs(forward-gait.legs[0].forward-speed*dt)<1e-6);
  }
});

test('landing compression begins at the current pose and eases out after the knee bend',()=>{
  for(const start of [0,.028,.11]) {
    const sample=t=>landingCompression(t,start,.1);
    assert.equal(sample(0),start);
    assert.equal(sample(.065),.1);
    assert.equal(sample(.32),0);
    assert.equal(sample(3),0);
    for(const time of [0,.065,.32]) {
      assert.ok(Math.abs(sample(time)-sample(time+1e-5))<1e-7);
      assert.ok(Math.abs(sample(time)-sample(time-1e-5))<1e-7);
    }
  }
});

test('backward swing reverses foot travel while preserving contact order and leg length',()=>{
  const pair=()=>[new Object3D(),new Object3D()];
  const gait=new Gait(new Object3D(),new Object3D(),pair(),pair(),pair());
  for(const speed of [1.9,3.2,5.1,6.2]) {
    for(const direction of [1,.5,0,-.5,-1]) {
      gait.direction=direction;
      for(let foot=0;foot<2;foot++) {
        const phase=foot*Math.PI;
        gait.pose(phase,speed);
        const leg=gait.legs[foot],front=leg.forward;
        assert.ok(Math.abs(leg.y-.15)<1e-6);
        gait.pose(phase+speed*Math.PI/stepLength(speed)/60,speed);
        assert.ok(Math.abs(front-leg.forward-direction*speed/60)<1e-6);
        assert.ok(Math.abs(leg.y-.15)<1e-6);
        gait.pose(phase+1.5*Math.PI,speed);
        assert.ok(leg.lift>.02 && leg.lower.rotation.x<0);
      }
    }
  }
  gait.reset();
  assert.equal(gait.direction,1);
});

test('camera step height excludes overshoot on landing and includes actual ledges',()=>{
  const world=new PhysicsWorld();
  world.addBox(-10,-1,-10,10,0,10,{ground:true});
  world.addBox(0,0,-2,4,.24,2);
  for(const dt of [1/25,1/30,1/60,1/144,1/240]) {
    const b={pos:new Vector3(),vel:new Vector3(),radius:.36,height:1.8,
      onGround:false,step:.55,airStep:.34,snap:.42};
    b.pos.set(-3,dt,0);b.vel.set(0,-6,0);
    world.moveBody(b,dt);
    assert.ok(b.onGround && b.landed>=6 && b.pos.y===0);
    assert.equal(b.lift,0);
    for(const walk of [true,false]) {
      const y=walk?0:.08;
      b.pos.set(-.36-dt,y,0);b.vel.set(2,walk?0:-1,0);b.onGround=walk;
      world.moveBody(b,dt);
      assert.ok(b.onGround && b.pos.y===.24);
      assert.ok(Math.abs(b.lift-(.24-y))<1e-7);
    }
    b.pos.set(-.36+dt,.24,0);b.vel.set(-2,0,0);
    world.moveBody(b,dt);
    assert.equal(b.lift,-.24);
  }
});

test('airborne stance tracks clearance, braces on impact and resets on respawn',()=>{
  const world=new PhysicsWorld();
  world.addBox(-20,-1,-20,20,0,20,{ground:true});
  for(const hz of [20,30,60,90,144]) for(const [y,vy] of [[0,8.4],[.55,0],[4,0]]) {
    const b={pos:new Vector3(0,y,0),vel:new Vector3(0,vy,0),radius:.36,height:1.8,
      onGround:false,step:.55,airStep:.34,snap:.42};
    const pair=()=>[new Object3D(),new Object3D()];
    const gait=new Gait(new Object3D(),new Object3D(),pair(),pair(),pair());
    gait.body=b;
    const step=()=>{
      world.moveBody(b,1/hz);
      gait.advance(1/hz,0,0);gait.pose(0);
      const knees=gait.legs.map(l=>l.lower.rotation.x);
      gait.advance(0,0,0);gait.pose(0);
      assert.deepEqual(gait.legs.map(l=>l.lower.rotation.x),knees);
      for(const leg of gait.legs) {
        assert.ok(leg.lower.rotation.x<=0 && leg.lower.rotation.x> -Math.PI);
        assert.ok(leg.y>=.149);
      }
    };
    let peak=0,before=0;
    for(let i=0;!b.onGround && i<hz*2;i++) {
      step();
      if(b.onGround) break;
      assert.ok(Math.abs(b.pos.y-b.clearance)<1e-7);
      peak=Math.max(peak,gait.fold);
      before=gait.fold;
    }
    assert.ok(b.onGround && gait.airTime===0);
    assert.ok(before<.26 && before<peak);
    if(vy>0) assert.ok(peak>.97);
    let dip=0;
    for(let i=0;i<hz*.42;i++) {
      dip=Math.max(dip,gait.compress);
      step();
    }
    if(y===4) assert.ok(dip>.134);
    else if(y===.55) assert.ok(dip<.04);
    else assert.ok(dip>.095 && dip<.115);
    assert.equal(gait.compress,0);
    assert.equal(gait.hips.position.y,.92);
    gait.reset();
    assert.equal(gait.lean,0);
  }
});

test('jump height and drop distance agree across fast, slow and uneven frames', () => {
  const world = new PhysicsWorld();
  world.addBox(-10, -1, -10, 10, 0, 10, { ground: true });
  const flight = (y, speed, steps) => {
    const b = { pos: { x: 0, y, z: 0 }, vel: { x: 0, y: speed, z: 0 }, radius: 0.36, height: 1.8, onGround: false, step: 0.55, airStep: 0.34, snap: 0.42 };
    let apex = y;
    for (let i = 0; i < 400 && !b.onGround; i++) {
      world.moveBody(b, steps[i % steps.length]);
      apex = Math.max(apex, b.pos.y);
    }
    assert.equal(b.onGround, true);
    return { apex, drop: b.landed ** 2 / (2 * world.gravity) };
  };
  for (const steps of [[1 / 20], [1 / 30], [1 / 60], [1 / 144], [0.01, 0.043, 0.018]]) {
    const jump = flight(0, 8.4, steps);
    assert.ok(Math.abs(jump.apex - 8.4 ** 2 / (2 * world.gravity)) < 0.008);
    for (const y of [3.49, 3.5, 3.51, 7.8]) assert.ok(Math.abs(flight(y, 0, steps).drop - y) < 1e-6);
  }
});

test('fine drags follow the screen at the centre without changing fast turns',()=>{
  const widths=[[390,844],[844,390],[320,568],[568,320],[1280,800],[768,1024]];
  for(const [w,h] of widths) for(const fov of [84,52,25]) {
    const lens=1/Math.tan(fov*Math.PI/360),zoom=fov/84,full=3.25/Math.min(700,Math.max(w,420));
    for(const hz of [20,30,60,90,120,144,240]) {
      const turn=(v,fine=true)=>touchTurn(w,h,lens,zoom,v/hz,1000/hz,fine);
      assert.ok(Math.abs(turn(32)*zoom*lens*h/2-1)<1e-9);
      assert.ok(turn(32)<=turn(200) && turn(200)<=turn(380) && turn(380)<=turn(800));
      assert.equal(turn(800),full);
      assert.equal(turn(32,false),full);
      assert.ok(Number.isFinite(touchTurn(w,h,lens,zoom,1,0,true)));
    }
  }
});

test('slow frames preserve active play time, bound stalls and stop at the result', () => {
  const method = html.slice(html.indexOf('  advancePlay(raw) {'), html.indexOf('  frame(now) {'));
  const game = vm.runInNewContext('({'+method+'})', {clamp:(x,a,b)=>Math.max(a,Math.min(x,b))});
  game.input={mdx:0,mdy:0};
  for (const fps of [8,10,15,24,30,60,144]) {
    let elapsed=0,x=0,y=0;
    game.state='playing'; game.clock=0;
    game.step=(dt,wall,dx,dy)=>{
      assert.ok(dt<=.04); elapsed+=wall;x+=dx;y+=dy;
      game.input.mdx=game.input.mdy=0;
    };
    for (let i=0;i<fps;i++) {
      game.input.mdx=120/fps;game.input.mdy=-75/fps;
      game.advancePlay(1/fps);
    }
    assert.ok(Math.abs(x-120)<1e-8 && Math.abs(y+75)<1e-8);
    assert.ok(Math.abs(game.clock-1)<1e-8 && Math.abs(elapsed-1)<1e-8);
    game.advancePlay(2);
    assert.ok(Math.abs(game.clock-1.125)<1e-8 && Math.abs(elapsed-3)<1e-8);
  }
  let steps=0;
  game.step=()=>{steps++;game.state='won';};
  game.advancePlay(.12);
  assert.equal(steps,1);
});

test('the first play frame starts the clock after drawing, even if a tick is already queued',()=>{
  const start=html.indexOf('  advancePlay(raw) {');
  const loop=html.slice(start,html.indexOf('  render() {',start));
  const delta=html.slice(html.indexOf('  frameDelta(now, cap) {'),html.indexOf('  tunePerformance(raw) {'));
  for(const fpsCap of [0,30]) {
    let end=0,elapsed=0,polls=0;
    const Tick=vm.runInNewContext('(class {'+loop+delta+'})',{
      Quality:{cfg:()=>({fpsCap})},requestAnimationFrame(){},
      performance:{now:()=>end},clamp:(x,a,b)=>Math.max(a,Math.min(x,b)),
    });
    const map={animateAt(){}};
    const touch={contacts:new Map(),checkContacts(){this.contacts.clear();}};
    const game=Object.assign(new Tick(),{
      state:'menu',last:-1,clock:0,map,opening:{map,pending:true},
      editor:{dialog:{open:false}},
      reduceMotion:{matches:false},still:false,ui:{update(){}},
      input:{touch,mdx:0,mdy:0,down:()=>false,pad:{poll:()=>polls++,rumble:{flush(){}}}},
      step(dt,wall){ assert.equal(touch.contacts.size,0);elapsed+=wall; },tunePerformance(){},
      render(){ end+=960; },
    });
    game.frame(50);
    assert.equal(polls,1);
    assert.equal(end,0);
    game.state='playing';
    end=100;
    game.frame(100);
    game.frame(1050); // Callback stamped before the first draw finished at 1060.
    assert.equal(elapsed,0);
    assert.equal(game.clock,0);
    game.frame(1100);
    assert.equal(elapsed,.04);
    assert.equal(game.clock,.04);
    touch.contacts.set(1,'lost'); // Cancel stale touches before the first catch-up step.
    game.frame(1700);
    assert.ok(Math.abs(elapsed-.64)<1e-9);
    assert.ok(Math.abs(game.clock-.165)<1e-9);
    game.last=-1;
    end=2000;
    game.frame(2000);
    game.frame(3000);
    assert.ok(Math.abs(elapsed-.68)<1e-9);
    assert.ok(Math.abs(game.clock-.205)<1e-9);
  }
});

test('frame cap keeps fractional display time without catch-up bursts or timer drift', () => {
  const method = html.slice(html.indexOf('  frameDelta(now, cap) {'),html.indexOf('  tunePerformance(raw) {'));
  const g = vm.runInNewContext('({' + method + '})');
  for (const hz of [20,24,30,40,48,50,60,75,90,100,120,144,165,240]) {
    g.last = -1;
    let n = 0, elapsed = 0;
    for (let i = 0; i <= hz*10; i++) {
      const dt = g.frameDelta(1000*i/hz,30);
      if (dt < 0) continue;
      n++; elapsed += dt;
    }
    assert.equal(n,Math.min(30,hz)*10+1,hz+' Hz');
    assert.ok(Math.abs(elapsed-10)<1e-8);
  }
  assert.equal(g.frameDelta(12000,30),2);
  assert.equal(g.frameDelta(12005,30),-1);
  assert.equal(g.frameDelta(12006,0),.006);
  assert.equal(g.frameDelta(12016,30),.01);
  g.last = -1;
  assert.equal(g.frameDelta(12017,30),0);
});

test('adaptive pixel ratio respects the frame cap and recovers after sustained headroom', () => {
  const presets = html.slice(html.indexOf('const Quality ='), html.indexOf('class SoundManager'));
  const methods = html.slice(html.indexOf('  resetPerformance() {'), html.indexOf('  resize() {', html.indexOf('  resetPerformance() {')));
  const { Quality, game } = vm.runInNewContext(presets + '\n({ Quality, game: new class { ' + methods + ' } })', { window: { devicePixelRatio: 2 } });
  const ratios = [];
  game.renderer = { setPixelRatio: v => ratios.push(v) };
  const run = (fps, seconds) => { for (let i = 0; i < seconds * fps; i++) game.tunePerformance(1 / fps); };
  for (const [pref, fps, ceiling, floor] of [['low', 30, 0.65, 0.5], ['med', 60, 0.95, 0.6], ['high', 60, 1.25, 0.6]]) {
    Quality.pref = pref;
    game.resetPerformance(); game.state = 'playing';
    const changes = ratios.length;
    run(fps, 20);
    assert.equal(ratios.length, changes, 'stable cadence');
    assert.equal(game.pr, ceiling);
    run(16, 30);
    assert.equal(game.pr, floor);
    game.state = 'paused'; run(fps, 20);
    assert.equal(game.pr, floor);
    game.state = 'playing'; run(fps, 65);
    assert.equal(game.pr, ceiling);
    assert.equal(ratios.at(-1), ceiling);
    game.tunePerformance(1.5);
    run(fps, 3);
    assert.equal(game.pr, ceiling, 'an isolated stall leaves the image sharp');
    run(3, 2);
    assert.ok(game.pr < ceiling, 'sustained frames over 250 ms bypass the cooldown');
    run(3, 5);
    assert.equal(game.pr, floor);
    run(fps, 65);
    assert.equal(game.pr, ceiling);
  }
});

test('round cover clips both ends of a ray, including the lid and open corners after a blast',()=>{
  const w=new PhysicsWorld(),drum=w.addBox(-.3,0,-.3,.3,.9,.3,{round:true});
  const h={},close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,String(a)+' vs '+b);
  const side=()=>w.raycast(-1,.76,.18,1,0,0,2,null,h,(c,entry,exit)=>{
    assert.equal(c,drum);close(entry,.76);close(exit,1.24);return true;
  });
  close(side(),.76);close(h.nx,-.8);close(h.nz,.6);close(h.ny,0);
  close(w.raycast(.1,2,.12,0,-1,0,3,null,h),1.1);
  assert.equal(h.ny,1);
  assert.equal(w.raycast(.25,2,.25,0,-1,0,3),-1);
  assert.equal(w.raycast(-1,.5,0,1,0,0,3,drum),-1);
  const diag=Math.SQRT1_2;
  assert.equal(w.raycast(-1,.51,1.5,diag,0,-diag,3),-1);
  close(w.raycast(-1,.51,1,diag,0,-diag,3),Math.SQRT2-.3);
  assert.equal(w.skySurface(.25,.25),0);
  assert.equal(rainStop(w,.23,.23),0);
  assert.equal(rainStop(w,0,0),.9);
  const replay=w.copyForReplay();
  drum.maxY=.42;
  assert.equal(side(),-1);
  close(replay.raycast(-1,.76,.18,1,0,0,2),.76);
  close(w.raycast(.1,2,.12,0,-1,0,3),1.58);
  assert.equal(rainStop(w,0,0),.42);
});

test('a grazing grenade clears a drum corner and receives a sloped normal at the rolled rim',()=>{
  const w=new PhysicsWorld(),drum=w.addBox(-.3,0,-.3,.3,.9,.3,{round:true});
  const h={},probe=(x,y,z,depth,nx,ny,nz)=>{
    assert.ok(w.sphereContact(x,y,z,.08,h));
    assert.equal(h.col,drum);
    assert.ok(Math.abs(h.depth-depth)<1e-7);
    assert.ok(Math.hypot(h.nx-nx,h.ny-ny,h.nz-nz)<1e-7);
  };
  assert.equal(w.sphereContact(.29,.48,.29,.08),false);
  probe(.33,.94,0,.03,.6,.8,0);
  probe(0,.7,-.35,.03,0,0,-1);
  probe(0,.89,0,.09,0,1,0);
  probe(.26,.5,0,.12,1,0,0);
  const wall=w.addBox(.34,0,-1,.44,1,1);
  assert.ok(w.sphereContact(.33,.94,0,.08,h));
  assert.equal(h.col,wall);
  assert.equal(h.nx,-1);
});

test('diagonal strides clear open corners and carry tangential speed around round cover',()=>{
  const w=new PhysicsWorld();
  w.addBox(-4,-1,-4,4,0,4,{ground:true});
  const stride=(x,z,vx,vz)=>({pos:new Vector3(x,0,z),vel:new Vector3(vx,0,vz),
    radius:.36,height:1.8,onGround:true,step:.55,airStep:.34,snap:.42});
  const wall=w.addBox(0,0,0,1,1,1,{nav:false});
  const free=stride(-.44,-.33,1.2,-1.1);
  w.moveBody(free,.1);
  assert.ok(!free.hitX && !free.hitZ && free.pos.distanceTo(new Vector3(-.32,0,-.44))<1e-7);
  const blocked=stride(-.44,-.18,1.2,-.3);
  w.moveBody(blocked,.1);
  assert.ok(blocked.hitX && blocked.pos.x<-.36);
  wall.maxY=0;
  const drum=w.addBox(-.3,0,-.3,.3,.9,.3,{round:true});
  const straight=stride(0,.81,0,-4.5),side=stride(.3,.74,0,-4.5);
  w.moveBody(straight,.08);w.moveBody(side,.08);
  assert.ok(straight.hitZ && Math.abs(straight.vel.z)<1e-7 && Math.abs(straight.pos.z-.66)<.0002);
  assert.ok(side.hitX && side.hitZ && side.vel.x>1 && side.vel.z<-.5 && side.vel.length()<4.5);
  assert.ok(Math.hypot(side.pos.x,side.pos.z)>=.66);
  assert.ok(w.bodyFree(.5,0,.5,.36,1.8));
  assert.equal(w.groundAt(.5,.5,.36,1),0);
  assert.equal(w.walkableLink(new Vector3(.14,0,.8),new Vector3(.8,0,.14),.36),true);
  assert.equal(w.walkableLink(new Vector3(.11,0,.8),new Vector3(.8,0,.11),.36),false);
  drum.maxY=.42;
  const climb=stride(0,.74,0,-3);
  w.moveBody(climb,.1);
  assert.ok(climb.onGround && climb.pos.y===.42 && !climb.hitZ);
});

test('turning the camera compacts barrel colours without dropping off-screen shadows',()=>{
  const scene=new Scene(),root=new Object3D(),material=new MeshBasicMaterial();
  for(const name of ['Fuel','Spent','Store']) {
    const geometry=new CylinderGeometry(.299,.299,name==='Spent' ? .4199 : .8999,16);
    geometry.translate(0,name==='Spent' ? .20995 : .44995,0);
    const model=new Mesh(geometry,material);
    model.name='pier_'+name+'Drum';
    root.add(model);
  }
  const barrels=[-1,1,-1,1].map((side,i)=>({i,hot:i<2,x:i<2 ? 0 : 1,z:4*side,c:i/4}));
  const art=new HarbourDrums(scene,root,barrels);
  const light=new Frustum(),view=new Frustum(),camera=new PerspectiveCamera(65,1,.05,30);
  art.sun={getFrustum:()=>light};
  const look=yaw=>{
    camera.rotation.y=yaw;camera.updateMatrixWorld();
    view.setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    return art.views.map(m=>m.intersectsFrustum(view) ? m.count : 0);
  };
  art.paint(0);
  const version=art.cover.instanceMatrix.version;
  assert.deepEqual(look(0),[1,0,1]);
  const store=art.views[2],first=store.instanceColor.array.slice(0,3);
  const upload=store.instanceMatrix.version;
  look(.001);
  assert.equal(store.instanceMatrix.version,upload);
  assert.deepEqual(look(Math.PI),[1,0,1]);
  assert.notDeepEqual(store.instanceColor.array.slice(0,3),first);
  assert.deepEqual(look(Math.PI*.5),[0,0,0]);
  assert.equal(art.cover.instanceMatrix.version,version);
  assert.equal(art.fuel.count,2);
  assert.ok(art.fuel.intersectsFrustum(light) && !art.fuel.intersectsFrustum(view));
  art.paint(1);
  assert.deepEqual(look(0),[0,1,1]);
  assert.deepEqual(store.instanceColor.array.slice(0,3),first);
  art.paint(0);
  assert.deepEqual(look(0),[1,0,1]);
  for(const mesh of [...art.meshes,...art.views,art.cover]) mesh.dispose();
  for(const mesh of [...art.meshes,art.cover]) mesh.geometry.dispose();
  material.dispose();
});

test('barrel changes invalidate static shadows on destruction and reset', () => {
  const start = html.indexOf('  paintDrums(');
  const end = html.indexOf('  hitDrum(', start);
  const method = html.slice(start, end);
  const paint = vm.runInNewContext('({' + method + '})').paintDrums;
  const shadowMap = { needsUpdate: false };
  const masks=[];
  const map={drumArt:{paint:mask=>masks.push(mask)},game:{renderer:{shadowMap}}};
  for(const mask of [1,0,undefined]) {
    shadowMap.needsUpdate=false;
    paint.call(map,mask);
    assert.equal(shadowMap.needsUpdate,true);
  }
  assert.deepEqual(masks,[1,0,undefined]);
});

test('remapping swaps occupied actions and rejects incomplete or reserved bindings', () => {
  const keys=new KeyBindings();
  assert.equal(keys.assign('KeyC','KeyE'),'KeyE');
  assert.equal(keys.action('KeyC'),'KeyE');
  assert.equal(keys.action('KeyE'),'KeyC');
  assert.equal(keys.assign('KeyG','ArrowLeft'),null);
  assert.equal(keys.action('KeyG'),'');
  assert.equal(keys.action('ArrowLeft'),'KeyG');
  assert.equal(keys.assign('KeyD','ShiftRight'),'ShiftLeft');
  assert.equal(keys.action('ShiftRight'),'KeyD');
  assert.equal(keys.action('ShiftLeft'),'KeyD');
  assert.equal(keys.action('KeyD'),'ShiftLeft');
  for(const code of ['Escape','Tab','KeyM','Digit1','ControlLeft','AltRight','F5','Enter','<img>']) {
    assert.equal(keys.assign('KeyB',code),false);
    assert.equal(keys.action(code),code);
  }
  for(const data of [null,{},'ignored',{...keys.values,KeyS:'KeyW'},{...keys.values,KeyR:'KeyM'}]) {
    const fallback=new KeyBindings(data);
    assert.deepEqual(fallback.values,new KeyBindings().values);
  }
  assert.deepEqual(new KeyBindings(keys.values).values,keys.values);
});

test('loss of footing integrates the same slide across refresh rates and stops at cover',()=>{
  const open=new PhysicsWorld(), wall=new PhysicsWorld();
  for(const world of [open,wall]) world.addBox(-8,-1,-8,8,0,8,{ground:true});
  wall.addBox(.7,0,-1,.75,2,1);
  const slide=(world,hz)=>{
    const body={pos:new Vector3(),vel:new Vector3(7,0,2),radius:.34,height:1.74,
      onGround:true,step:.55,airStep:.2,snap:.45};
    for(let i=1;i<=hz;i++) slideBody(world,body,i/hz,1/hz);
    assert.ok(body.onGround && !body.vel.lengthSq());
    return body.pos;
  };
  for(const hz of [20,24,30,60,90,144,240]) {
    const pos=slide(open,hz), blocked=slide(wall,hz);
    const distance=(1-Math.exp(-6*.14))/6;
    assert.ok(pos.distanceTo(new Vector3(7*distance,0,2*distance))<1e-8);
    assert.ok(Math.abs(blocked.x-.3599)<1e-8 && Math.abs(pos.z-blocked.z)<1e-8);
  }
});

test('recovery starts partway through a frame without rounding a partial step up to a full HP',()=>{
  for(const hz of [20,24,25,30,40,48,50,59,60,75,90,100,120,144,165,240]) {
    for(const delay of [4,5,6.5]) {
      let hp=50,time=0;
      const steps=hz*Math.ceil(1/hz/.04);
      for(let n=1;n<=(delay+1)*steps;n++) {
        time+=1/steps;
        hp=recover(hp,100,time,1/steps,delay,14);
        const expected=50+14*Math.max(0,n/steps-delay);
        assert.ok(Math.abs(hp-expected)<1e-7);
        assert.equal(displayedHealth(hp),displayedHealth(expected));
      }
    }
  }
  assert.equal(displayedHealth(0),0);
  assert.equal(displayedHealth(1e-8),1);
  assert.equal(displayedHealth(64+1e-12),64);
  assert.equal(recover(0,100,6,.02,4,14),0);
  assert.equal(recover(99.99,100,6,.02,4,14),100);
});

test('fractional armor stays visibly refillable until the vest is full',()=>{
  for(const max of [75,100]) {
    assert.equal(displayedArmor(0,max),0);
    assert.equal(displayedArmor(max,max),max);
    assert.equal(displayedArmor(.01,max),1);
    assert.equal(displayedArmor(12.8,max),13);
    assert.equal(displayedArmor(max-.01,max),max-1);
    for(let i=1;i<max*10;i++) {
      const value=displayedArmor(i/10,max);
      assert.ok(value>0 && value<max && Number.isInteger(value));
    }
  }
});

test('guard and signal health bars use their respective recovery delays',()=>{
  for(const delay of [5,6]) {
    const e={hp:72,maxHp:100,sinceHit:4.99};
    recoverActor(e,.04,delay,10);
    assert.equal(e.regen,delay===5);
    assert.ok(Math.abs(e.hp-(delay===5?72.3:72))<1e-7);
    e.sinceHit=delay-.01;
    const initial=e.hp;
    recoverActor(e,.04,delay,10);
    assert.ok(e.regen && Math.abs(e.hp-initial-.3)<1e-7);
    e.hp=99.9;
    recoverActor(e,.04,delay,10);
    assert.ok(!e.regen && e.hp===100);
  }
});

test('attacker selection uses a bullet source inside the selected clip and ignores duplicate names',()=>{
  const hit=(time,shooter)=>({kind:'hurt',name:'FALCON',time,shooter});
  const track={startTime:3,end:15,events:[hit(2.999,0),hit(5,-1),hit(6,null),hit(7),hit(16,1)]};
  assert.equal(nearestShooter(track,3),null);
  track.events.splice(-1,0,hit(8,4),hit(10,0),hit(11,2),{kind:'kill',shooter:3,time:12});
  assert.equal(nearestShooter(track,3).shooter,4);
  assert.equal(nearestShooter(track,9).shooter,0);
  assert.equal(nearestShooter(track,15).shooter,2);
  const first=hit(13,0),second=hit(13,3);
  track.events.push(first,second);
  assert.equal(nearestShooter(track,13),second);
  assert.equal(nearestShooter(track,13-1e-8,first),first);
  assert.equal(nearestShooter(track,11,first).shooter,2);
  assert.equal(nearestShooter(track,13,{...first}),second);
});

test('throw navigation includes partial arcs, simultaneous releases and no long-lived clouds',()=>{
  const old={opened:.4,end:20},frag={end:3},smoke={opened:1,end:19},rival={end:3};
  const frames=[
    {time:9.98,items:[{flight:old,type:'smoke',age:9},{flight:frag,type:'frag',age:1.98}]},
    {time:10.2,items:[{flight:frag,type:'frag',age:2.2},{flight:smoke,type:'smoke',age:.02},{flight:rival,type:'frag',age:0}]},
    {time:11.2,items:[{flight:smoke,type:'smoke',age:1.02},{flight:rival,type:'frag',age:1}]}
  ];
  const track=new ThrowTrack({startTime:10,end:14,count:frames.length,at:i=>frames[i]});
  const [first,second,third]=track.entries;
  assert.equal(track.entries.length,3);
  assert.equal(first.flight,frag);
  assert.equal(first.from,10);
  assert.equal(first.stop,11);
  assert.equal(track.step(10,1),second);
  assert.equal(second.from,third.from);
  assert.equal(track.at(10.2),third);
  assert.equal(track.step(10.2,-1),second);
  track.picked=second;
  assert.equal(track.at(10.7),second);
  assert.equal(track.step(10.2,1),third);
  assert.equal(track.step(10.7,1),third);
  assert.equal(track.step(10.7,-1),second);
  assert.equal(track.at(10.05),first);
  assert.ok(Math.abs(second.stop-(10.18+1+SMOKE.grow))<1e-7);
  assert.equal(second.until,14);
  assert.equal(track.at(14.01),undefined);
});

test('the throw trace retains only visible history and forgets future impacts on rewind',()=>{
  const gr={x:0,y:1,z:0,vx:10,vy:2,vz:0,mesh:new Object3D(),sx:0,sz:0};
  const flight=new GrenadeFlight(gr);
  gr.x=3;gr.y=.7;gr.vx=-4;
  flight.bounce(gr);flight.contact(gr,.3);
  const trace=new FlightTrace(new Scene()),eye=new Vector3(0,3,2);
  const shot={flight,type:'frag',launch:0,from:.1,stop:1};
  const marks=t=>{
    trace.show(shot,t,eye);
    const {mesh}=trace;
    return Array.from({length:mesh.count},(_,i)=>mesh.instanceMatrix.array[i*16+12]);
  };
  const early=marks(.2);
  assert.ok(early.length && early.every(x=>x>=1 && x<2));
  assert.ok(marks(.32).includes(3));
  assert.deepEqual(marks(.2),early);
  assert.ok(!marks(.9).includes(3));
  assert.equal(marks(1.51).length,0);
  assert.ok(!trace.mesh.visible && trace.mesh.material.depthTest && !trace.mesh.material.depthWrite);
  trace.dispose();
});

test('a flight camera keeps the projectile centred in both directions below a canopy and near a wall',()=>{
  const path={x:0,y:1.6,z:0,vx:0,vy:14,vz:-19};
  const {world,grenades,gr}=throwFixture(path,'frag');
  const chase=new ReplayCamera({world,drums:[]}),camera=new PerspectiveCamera(72,16/9);
  world.addBox(-7,3.34,-5,7,3.9,4);
  world.addBox(-.7,0,-2.75,.7,3.34,-2.12);
  gr.flight=new GrenadeFlight(gr);gr.fuse=3;
  for(let i=0;i<180;i++) {gr.age+=1/60;grenades.advance(gr,1/60);}
  assert.ok(gr.flight.bounces.length>1);
  const projectile={type:'frag',flight:gr.flight,launch:0,stop:3};
  const point=new Vector3();
  for(const [aspect,yaw] of [[.45,0],[1,Math.PI],[16/9,1],[32/9,-1]]) {
    camera.aspect=aspect;
    const sample=time=>{
      const view=chase.projectile(camera,{a:{drums:0},time},{projectile,yaw,pitch:0});
      assert.notEqual(view,camera);
      gr.flight.position(point,time);
      const {x,y,z}=view.position;
      assert.ok(!world.sphereContact(x,y,z,.05,{}));
      assert.ok(world.lineClear(x,y,z,point.x,point.y,point.z));
      point.project(view);
      assert.ok(Math.abs(point.z)<1 && Math.hypot(point.x,point.y)<1e-6);
      return view.position.clone();
    };
    const positions=Array.from({length:361},(_,i)=>sample(i/120));
    for(let i=360;i>=0;i--) assert.ok(positions[i].distanceTo(sample(i/120))<1e-6);
  }
});

test('ally reviews isolate blue slots, share the score flags and prefer retained contributions',()=>{
  const cue=(time,ally,action)=>({time,ally,kind:'ally',action});
  const shot=cue(2,1,'hit'), last=cue(56,2,'screen');
  const damage={kind:'hurt',opponent:1,shooter:1,time:56};
  const flag={kind:'objective',time:56};
  const highlight={startTime:1,end:5,events:[cue(.2,2,'kill'),shot,cue(5.1,1,'arrive')]};
  const tape={highlight,startTime:50,end:62,duration:12,
    events:[cue(49.9,1,'kill'),damage,last,flag,cue(57,1,'hurt'),cue(58,2,'back')]};
  assert.equal(allyTarget(tape,1).track,highlight);
  assert.equal(allyTarget(tape,1).event,shot);
  assert.equal(allyTarget(tape,2).event,last);
  assert.equal(allyTarget({...tape,recording:true},1),null);
  assert.equal(allyTarget({...tape,duration:.4},1),null);
  const quiet={events:[],startTime:1,end:6,duration:5};
  assert.deepEqual(allyTarget(quiet,2),{track:quiet,ally:2});
  for(const [slot,kinds] of [[0,['hurt','objective']],[1,['objective','hurt']],[2,['screen','objective','back']]]) {
    const owned=tape.events.slice(1).map(event=>bookmark(event,slot)).filter(Boolean);
    assert.deepEqual(owned,kinds);
  }
  assert.deepEqual([...reviewTargets(tape,'opponent').keys()],[1]);
});

test('ally markers track grounded entry, protection, return, and wounds before the next pose',()=>{
  const tape=new ReplayTape(),point=new Vector3(2,0,5);
  const ally={body:{pos:point.clone(),onGround:true},hp:71.1,alive:true,shield:.3,respawn:0,yaw:.7};
  const m={allies:[ally],point,round:{leg:0}};
  tape.recording=true;
  let frame;
  const step=time=>{
    const prev=frame;
    frame={time};
    recordAllies(tape,m,frame,prev);
    return frame.allies[0];
  };
  const tr=(key,params)=>params?String(params.n):key;
  const first=step(0);
  assert.equal(signalVitals(first,0,null,tr),'board.shield 1s · 72 HP');
  assert.equal(signalVitals(first,.3,18,tr),'18 HP');
  ally.shield=0;ally.body.onGround=false;
  assert.equal(step(.4).here,'');
  ally.body.onGround=true;
  assert.equal(step(.5).here,'A');
  assert.equal(frame.pinned,true);
  step(.55);
  ally.alive=false;ally.respawn=3;
  const down=step(.6);
  assert.equal(signalVitals(down,.99,null,tr),'3');
  assert.equal(signalVitals(down,2.99999,null,tr),'1');
  ally.alive=true;ally.respawn=0;ally.shield=2.4;
  step(3.6);
  assert.deepEqual(tape.events.map(e=>[e.ally,e.action,e.time]),[[1,'arrive',.5],[1,'back',3.6]]);
  assert.equal(down.hp,0);
  assert.equal(first.hp,72);
});

test('signal replay remembers the return station and the shield on each life',()=>{
  const r=new SignalRound(),actor={alive:false,shield:0},row={};
  const tr=(key,args)=>args ? args.tag+' / '+args.n : key;
  r.elapsed=37;
  recordLife(row,actor,r,3);
  r.leg=1;r.elapsed=79;
  assert.equal(signalVitals(row,.35,null,tr),'B / 3');
  assert.equal(signalVitals(row,1,null,tr),'B / 2');
  assert.equal(signalVitals(row,2.9999,null,tr),'B / 1');
  recordLife(row,actor,r,.95);
  assert.equal(row.base,'B');
  recordLife(row,actor,r,1);
  assert.equal(row.base,'C');
  actor.alive=true;actor.shield=2.4;
  recordLife(row,actor,r,0);row.hp=100;
  assert.equal(row.base,'');
  assert.equal(signalVitals(row,.3999,null,tr),'board.shield 3s · 100 HP');
  assert.equal(signalVitals(row,.4,null,tr),'board.shield 2s · 100 HP');
  assert.equal(signalVitals(row,2.4,null,tr),'100 HP');
  assert.equal(signalVitals(row,.25,80,tr),'80 HP');
});

test('only accepted scout orders, staging and real active entries are bookmarked',()=>{
  const tape=new ReplayTape(),point=new Vector3(2,0,5),next=new Vector3(0,0,30);
  const actor=()=>({body:{pos:new Vector3(),onGround:true},hp:100,alive:true,shield:0,respawn:0,yaw:0});
  const [a,b]=[actor(),actor()];
  const m={allies:[a,b],point,round:{leg:0},scout:null,waiting:false};
  let frame;
  tape.recording=true;
  const tick=time=>{
    const prev=frame;
    frame={time};
    recordAllies(tape,m,frame,prev);
  };
  tick(0);
  m.scout=a;tick(1);
  assert.equal(frame.allies[0].order,'B');
  assert.equal(frame.allies[1].order,'');
  m.scout=b;tick(2);
  b.body.pos.copy(next);m.waiting=true;tick(3);tick(4);
  assert.equal(frame.allies[1].here,'');
  assert.equal(frame.allies[1].staged,true);
  m.round.leg++;m.point=next;m.scout=null;m.waiting=false;tick(5);
  assert.equal(frame.allies[1].here,'B');
  assert.equal(frame.allies[1].order,'');
  m.scout=b;tick(6);
  m.scout=null;tick(7);
  assert.deepEqual(tape.events.map(e=>[e.time,e.ally,e.action]),[
    [1,1,'dispatch'],[2,1,'recall'],[2,2,'dispatch'],[3,2,'staged'],
    [5,2,'arrive'],[6,2,'dispatch'],[7,2,'recall'],
  ]);
  assert.deepEqual(tape.events.filter(e=>e.action==='dispatch').map(e=>e.tag),['B','B','C']);
  assert.ok(tape.events.every(e=>!bookmark(e,0) && !bookmark(e,3-e.ally)));
  const track={events:tape.events,startTime:0,end:7,duration:7};
  assert.equal(allyTarget(track,2).event.time,5);
  // Automatic cancellation on a lethal hit must not add a second
  // bookmark claiming the player issued a recall.
  m.scout=b;tick(8);
  b.alive=false;b.respawn=3;m.scout=null;tick(8.05);
  assert.equal(tape.events.at(-1).action,'dispatch');
});

test('a fallen teammate keeps the same heading without moving towards the coming respawn',()=>{
  const world=new PhysicsWorld(),chase=new ReplayCamera({world,drums:[]});
  const camera=new PerspectiveCamera(75,16/9),actor=new Object3D();
  const a={time:5,sights:[0,0],drums:0,allies:[{back:1,yaw:.4}]};
  const b={time:5.05,sights:[1.45,-.5]},orbit={shooter:0,ally:1,yaw:.3,pitch:0};
  const follow=()=>chase.shoulder(camera,actor,{a,b,time:5.049,t:.98},orbit);
  const position=follow().position.clone();
  assert.equal(chase.anchor.y,.5);
  actor.rotation.set(-1.4,-2,-.8);
  assert.ok(follow().position.distanceTo(position)<1e-7);
  orbit.ally=0;
  assert.equal(follow(),camera);
});

test('attacker camera follows recorded aim, moves to eye level at a wall and skips missing actors',()=>{
  const world=new PhysicsWorld(), chase=new ReplayCamera({world,drums:[]});
  const camera=new PerspectiveCamera(82,16/9),foe=new Scene();
  const a={sights:[0,0,1.5,.2],drums:0},b={sights:[0,0,1.1,-.2]};
  const orbit={shooter:1,yaw:0,pitch:0},frame={a,b,t:.5};
  const follow=()=>chase.shoulder(camera,foe,frame,orbit);
  const view=follow();
  assert.equal(view,chase.view);
  assert.equal(chase.anchor.y,1.3);
  assert.ok(view.position.x>.4 && view.position.z>2 && view.position.y>1.3);
  const aim=new Vector3(0,1.3,-8).project(view);
  assert.ok(Math.hypot(aim.x,aim.y)<1e-6);
  const pos=view.position.clone();
  camera.aspect=.45;
  assert.ok(follow().position.x<pos.x);
  camera.aspect=16/9;
  assert.ok(follow().position.equals(pos));
  world.addBox(-2,0,.7,2,3,.71);
  assert.ok(follow().position.equals(chase.anchor) && chase.atEye);
  b.sights[2]=0;
  assert.equal(follow().position.y,1.5);
  a.sights[2]=0;
  assert.equal(follow(),camera);
  a.sights[2]=1.5;
  foe.visible=false;
  assert.equal(follow(),camera);
  foe.visible=true;
  world.addBox(-1,0,-1,1,2,.2);
  assert.equal(follow(),camera);
  assert.deepEqual(camera.position.toArray(),[0,0,0]);
});

test('a sloped landing keeps the follow camera on the same side of the actor',()=>{
  const world=new PhysicsWorld(), chase=new ReplayCamera({world,drums:[]});
  const eye=new PerspectiveCamera(80,16/9), hero=new Scene();
  const a={height:1.8,drums:0,alive:false};
  hero.rotation.order='YXZ';
  eye.rotation.order='YXZ';
  hero.position.y=.3;
  const arm=new Vector3();
  for(const yaw of [0,.37,2.1,-2.9]) for(const pitch of [1.25,1.54,1.59,1.91,-1.67]) {
    eye.rotation.set(0,yaw,.35);
    hero.rotation.set(pitch,yaw,0);
    const camera=chase.follow(eye,hero,{a,b:a,t:0},{yaw:0,pitch:-.22});
    arm.subVectors(camera.position,chase.anchor).normalize();
    assert.ok(arm.dot(new Vector3(Math.sin(yaw),0,Math.cos(yaw)))>.999);
  }
});

test('follow replay respects walls, ramps, overhead cover and the recorded height of barrels', () => {
  const world=new PhysicsWorld(), map={world,drums:[]};
  const eye=new PerspectiveCamera(20,16/9), hero=new Scene();
  let chase=new ReplayCamera(map);
  const a={height:1.8,drums:0}, frame={a,b:a,t:0};
  const follow=(yaw=0,pitch=-.22)=>chase.follow(eye,hero,frame,{yaw,pitch});
  const unchanged=eye.position.clone();
  const lastContact={...world.contact};
  world.addBox(-10,-.2,-10,10,0,10);
  assert.equal(follow(),chase.view);
  assert.equal(chase.view.aspect,16/9);
  assert.equal(chase.view.position.z,3.6);
  world.addBox(-1,0,2.253,1,2,2.254);
  const near=follow().position.z;
  assert.ok(near>2.10 && near<2.114);
  world.addBox(-.75,0,-1,-.74,2,1);
  assert.equal(follow(-Math.PI/2),eye);
  world.addRamp(-1,-4,1,-.5,0,0,2,1,-1);
  const ramp=-follow(Math.PI).position.z;
  assert.ok(ramp>1.7 && ramp<2.2);
  world.addBox(.25,2,-1,4,2.12,1);
  const roof=follow(Math.PI/2,.16);
  assert.ok(roof.position.y<1.87 && roof.position.y>1.83);
  a.height=1.15;
  const barrel={done:true,i:4,x:2,z:0};
  map.drums.push(barrel);
  const crushed=world.addBox(1.7,0,-.3,2.3,.42,.3);
  crushed.drum=barrel;
  chase=new ReplayCamera(map);
  const before=follow(Math.PI/2).position.x;
  assert.ok(before>1.54 && before<1.57);
  const covered=mask=>!chase.coverAt(mask).lineClear(0,.66,0,3,.66,0);
  assert.ok(covered(0) && !covered(1<<4) && covered(0));
  assert.ok(world.lineClear(0,.66,0,3,.66,0));
  assert.equal(crushed.maxY,.42);
  a.drums=1<<4;
  assert.ok(follow(Math.PI/2).position.x>3.5);
  a.drums=0;
  assert.equal(follow(Math.PI/2).position.x,before);
  assert.deepEqual(eye.position,unchanged);
  assert.deepEqual({...world.contact},lastContact);
});

test('the recorded grip rounds a rail without changing arm lengths or moving either key',()=>{
  const world=new PhysicsWorld(),root=new Object3D(),arms=new Object3D();
  const upper=new Object3D(),lower=new Object3D();
  root.add(arms);arms.add(upper,lower);arms.position.y=1.4;
  const joints={root:0,upper:1,lower:2,a:.28,b:.35,
    grip:new Vector3(0,-.35,0),upperAxis:new Vector3(0,-1,0)};
  const left={joints,point:new Vector3(.1,1.1,-.25)},right={joints,point:new Vector3(.1,1.7,-.5)};
  const rail=world.addBox(-3,.8,-.44,3,1.45,-.4);
  const seek=()=>{
    upper.position.set(.1,0,0);lower.position.set(.25,-.18,-.12);
    upper.quaternion.identity();lower.quaternion.identity();
    replayGrips([root,upper,lower],[left],[right],.5,world);
    assert.ok(Math.abs(upper.position.distanceTo(lower.position)-joints.a)<1e-6);
    const grip=lower.localToWorld(joints.grip.clone());
    assert.ok(Math.abs(grip.distanceTo(lower.getWorldPosition(new Vector3()))-joints.b)<1e-6);
    assert.ok(!world.sphereContact(grip.x,grip.y,grip.z,.085));
    return grip;
  };
  const blocked=seek();
  assert.ok(blocked.z>-.3);
  rail.maxY=.84;
  assert.ok(seek().distanceTo(new Vector3(.1,1.4,-.375))<1e-6);
  rail.maxY=1.45;
  assert.ok(seek().distanceTo(blocked)<1e-6);
  assert.deepEqual(left.point.toArray(),[.1,1.1,-.25]);
  assert.deepEqual(right.point.toArray(),[.1,1.7,-.5]);
});

test('recorded first-person shots retain their ear pose while follow cameras use their own bearing',()=>{
  const heard=[];
  const channel={master:{disconnect(){}},
    setListener(x,y,z,yaw) { this.ear=[x,y,z,yaw]; },
    shot(model,pos,origin) { heard.push([model,pos?.x,origin.x,this.ear]); },
  };
  const sound={ready:true,ctx:{state:'running'},playback:()=>channel};
  const ear={x:3,y:1.6,z:4,yaw:.15};
  const tape={sounds:[{time:1,kind:'shot',local:true,value:'m4',amount:ear,x:3.3,y:1.5,z:3.6},
    {time:1.02,kind:'shot',local:false,value:'ak',amount:{...ear,yaw:.21},x:8,y:1,z:5}]};
  const audio=new ReplayAudio({sound},tape),view={position:new Vector3(-2,3,6),rotation:{y:1.7}};
  audio.seek(1);audio.advance(1.06,view,false);
  assert.deepEqual(heard.splice(0),[['m4',undefined,3.3,[3,1.6,4,.15]],['ak',8,8,[3,1.6,4,.21]]]);
  audio.seek(1);audio.advance(1.06,view,true);
  assert.deepEqual(heard,[['m4',3.3,3.3,[-2,3,6,1.7]],['ak',8,8,[-2,3,6,1.7]]]);
});

test('a barrel breaking between shots restores its cover only for the original listener',()=>{
  const tape=new ReplayTape(),world=new PhysicsWorld(),heard=[],acoustics=new Acoustics();
  const drum={i:5,done:false},map={world,drums:[drum]};
  const col=world.addBox(1.4,0,-.3,2,.9,.3);
  col.drum=drum;
  world.addBox(3,0,-3,3.25,4,3);
  const channel={master:{disconnect(){}},
    setListener(x,y,z,yaw) { this.ear={x,y,z,yaw}; },
    shot(model,pos,origin) {
      const cover=acoustics.sample(this.world,this.ear,pos).cover;
      heard.push([cover,shotReflections(this.world,this.ear,origin,!!pos).length]);
    },
  };
  const sound={ready:true,muted:true,ctx:{state:'running'},playback:()=>channel};
  const game={sound,time:1,map},audio=new ReplayAudio(game,tape);
  const ear={x:0,y:1,z:0,yaw:0},view={position:new Vector3(0,1,0),rotation:{y:0}};
  const fire=()=>{
    sound.capture('shot',{x:.35,y:.61,z:0},'pistol',ear,true);
    sound.capture('shot',{x:2.4,y:.64,z:0},'ak',ear,false);
  };
  tape.recording=true;
  fire();
  drum.done=true;col.maxY=.42;game.time=1.03;
  fire();
  ear.y=2;
  assert.equal(tape.sounds[0].amount.y,1);
  assert.equal(tape.sounds[0].amount.drums,0);
  assert.equal(tape.sounds[2].amount.drums,1<<5);
  sound.muted=false;
  const camera=new ReplayCamera(map),current=camera.coverAt(1<<5);
  const play=follow=>{
    audio.seek(1);
    audio.advance(1.05,view,follow,current,camera);
    return heard.splice(0);
  };
  assert.deepEqual(play(false),[[0,0],[1,0],[0,1],[0,1]]);
  assert.deepEqual(play(true),[[0,1],[0,1],[0,1],[0,1]]);
  channel.shot=()=>{throw new Error('audio device unavailable');};
  assert.throws(()=>play(false),/audio device unavailable/);
  assert.equal(camera.mask,1<<5);
  assert.equal(camera.broken[0].maxY,.42);
  assert.equal(channel.world,current);
  assert.equal(col.maxY,.42);
});

test('spatial cues share a stable first-person ear until pose or cover changes',()=>{
  const tape=new ReplayTape(),world=new PhysicsWorld(),heard=[];
  const drum={i:3,done:false},map={world,drums:[drum]};
  const col=world.addBox(1,0,-.4,1.6,.9,.4);
  col.drum=drum;
  const acoustics=new Acoustics(),listener={x:0,y:.75,z:0,yaw:0};
  const channel={
    master:{disconnect(){}},
    setListener(x,y,z,yaw) { this.ear={x,y,z,yaw}; },
    pin(pos) {
      const sp=acoustics.sample(this.world,this.ear,pos,8);
      heard.push([this.ear.x,Math.sign(sp.pan),sp.cover]);
    },
    reloadClick(stage,pos){this.pin(pos);},
    footstep({pos}){this.pin(pos);},
  };
  const sound={listener,ready:true,muted:true,ctx:{state:'running'},playback:()=>channel};
  const game={sound,time:1,map},audio=new ReplayAudio(game,tape);
  const p=new Vector3(3,.75,0),view={position:new Vector3(-2,.75,0),rotation:{y:Math.PI}};
  tape.recording=true;
  sound.capture('reload',p,0);
  sound.capture('pin',p);
  drum.done=true;col.maxY=.42;
  sound.capture('step',p,'metal',.8);
  listener.x=.25;listener.yaw=Math.PI;
  sound.capture('reload',p,1);
  listener.x=5;listener.yaw=.2;p.x=-10;
  assert.equal(tape.sounds[0].ear,tape.sounds[1].ear);
  assert.notEqual(tape.sounds[1].ear,tape.sounds[2].ear);
  assert.notEqual(tape.sounds[2].ear,tape.sounds[3].ear);
  const camera=new ReplayCamera(map),current=camera.coverAt(1<<3);
  sound.muted=false;
  const play=follow=>{
    audio.seek(1);audio.advance(1.08,view,follow,current,camera);
    return heard.splice(0);
  };
  const original=[[0,1,1],[0,1,1],[0,1,0],[.25,-1,0]];
  assert.deepEqual(play(false),original);
  assert.deepEqual(play(true),Array(4).fill([-2,-1,0]));
  assert.deepEqual(play(false),original);
  assert.equal(camera.mask,1<<3);
  assert.equal(camera.broken[0].maxY,.42);
  assert.equal(col.maxY,.42);
  assert.equal(listener.x,5);
});

test('replay distinguishes personal sounds, equipment height and world landings',()=>{
  const tape=new ReplayTape(),events=[];
  const channel={master:{disconnect(){}},setListener(){},
    land(strength,mat,pos){ events.push([mat,strength,pos?.x,pos?.y]); },
    reloadClick(stage,pos){ events.push(['reload',stage,pos?.x,pos?.y]); },
    boltAction(pos){ events.push(['bolt',0,pos?.x,pos?.y]); },
    bodyFall(pos){ events.push(['fall',0,pos.x,pos.y]); },
    shell(heavy,pos,mat,gain,frequency){events.push([mat,heavy,pos.x,gain,frequency]);},
    pin(pos){events.push(['pin',pos.x,pos.y,pos.z]);},
    toss(pos){events.push(['throw',pos.x,pos.y,pos.z]);},
    splash(pos,heavy){events.push(['splash',pos.x,pos.y,pos.z,heavy]);},
    hitmarker(kill,head){ events.push(['marker',kill,head]); },
  };
  const game={time:1,player:{eye:new Vector3(5,4.6,0),body:{pos:new Vector3(5,3,0)}},
    sound:{ready:true,muted:false,ctx:{state:'running'},playback:()=>channel}};
  const audio=new ReplayAudio(game,tape),view={position:new Vector3(),rotation:{y:0}};
  tape.recording=true;
  const play=game.sound.capture;
  play('land',null,'wet',.35);play('reload',new Vector3(5.1,4.2,-.4),2,undefined,true);play('bolt');
  play('land',{x:9,y:2,z:-1},'metal',.7);play('fall',{x:10,y:2,z:-1});
  play('marker',null,false,true);
  play('shell',{x:8,y:1,z:2},{heavy:false,mat:'wet',frequency:4310},.4);
  const grip=new Vector3(3,1.2,2);
  play('pin',grip);
  play('throw',grip.set(4,1.6,1));
  play('splash',grip.set(4,-2.6,58),true);
  grip.set(0,0,0);
  game.player.eye.x=game.player.body.pos.x=-4;
  tape.recording=false;
  const world=[['metal',.7,9,2],['fall',0,10,2],['marker',false,true],['wet',false,8,.4,4310],
    ['pin',3,1.2,2],['throw',4,1.6,1],['splash',4,-2.6,58,true]];
  audio.seek(1);audio.advance(1,view,false);
  assert.deepEqual(events.splice(0),[['wet',.35,undefined,undefined],['reload',2,undefined,undefined],['bolt',0,undefined,undefined],...world]);
  audio.seek(1);audio.advance(1,view,true);
  assert.deepEqual(events,[['wet',.35,5,3],['reload',2,5.1,4.2],['bolt',0,5,4.6],...world]);
});

test('single-step replay seeks keep the planted side and use its position in a chase view',()=>{
  const heard=[],tape=new ReplayTape(),view={position:new Vector3(),rotation:{y:0}};
  const sound={ready:true,ctx:{state:'running'},playback:()=>({
    master:{disconnect(){}},setListener(){},
    footstep({pos,mat,k,foot}){ heard.push([foot,mat,k,pos?.x,pos?.z]); },
  })};
  const game={time:.24,sound},audio=new ReplayAudio(game,tape),point=new Vector3(2,0,5);
  tape.recording=true;
  sound.capture('step',point,'wet',.62,true,1);
  game.time=.5;
  sound.capture('step',point.set(1.8,0,3.4),'metal',1,true,0);
  point.setScalar(0);
  tape.recording=false;
  for(const following of [true,false]) for(const time of [.5,.24]) {
    audio.seek(time);audio.advance(time,view,following);audio.advance(time,view,following);
  }
  assert.deepEqual(heard,[
    [0,'metal',1,1.8,3.4],[1,'wet',.62,2,5],
    [0,'metal',1,undefined,undefined],[1,'wet',.62,undefined,undefined],
  ]);
});

test('tracers share one clock through cover and never extend beyond the shot segment',()=>{
  const out={};
  for(const distance of [.1,1.6,3,6,12,17,60,150]) {
    for(const hz of [10,20,25,30,60,144,240]) {
      let visible=0,previous=0;
      for(let i=0;i/hz<.55;i++) {
        const age=i/hz;
        if(!tracerSpan(out,distance,0,age)) break;
        assert.ok(out.span>0 && out.span<=11+1e-8 && out.mid+out.span/2<=distance+1e-8);
        assert.ok(out.mid-out.span/2>=-1e-8 && out.mid>=previous);
        assert.ok(out.opacity>0 && out.opacity<=.9);
        previous=out.mid; visible++;
      }
      assert.ok(visible>=Math.ceil(hz*.075));
    }
  }
  for(const [entry,exit,end] of [[3,4.3,7],[6,6.1,38],[16,16.1,16.12],[30,30.2,70]]) {
    const at=tracerArrival(exit,end);
    // The first segment cannot be slower than the one leaving the wall.
    assert.ok(tracerHead(entry,0,at,end)>=entry);
    assert.ok(tracerSpan(out,end-exit,exit,at-.001));
    assert.equal(out.span,0);
    assert.ok(tracerSpan(out,end-exit,exit,at+.00001));
    assert.ok(out.span>0 && out.span<.01);
    assert.ok(out.mid-out.span/2>=0 && out.mid+out.span/2<end-exit);
    assert.equal(tracerSpan(out,end-exit,exit,1),false);
    assert.equal(out.span,0);
  }
});

test('tracer geometry tapers to the rear and reduced motion keeps the same endpoints',()=>{
  const geometry=tracerGeometry(),mesh={material:{},scale:new Vector3()};
  const {position,color}=geometry.attributes;
  const extent=[0,0],gain=[0,0];
  for(let i=0;i<position.count;i++) {
    const z=position.getZ(i);
    if(Math.abs(z)<.49) continue;
    const end=Number(z>0);
    extent[end]=Math.max(extent[end],Math.hypot(position.getX(i),position.getY(i)));
    gain[end]=Math.max(gain[end],color.getX(i));
  }
  assert.ok(extent[0]<extent[1]*.3 && gain[0]<gain[1]*.1);
  const segment={};
  tracerSpan(segment,6,0,.012);
  sizeTracer(mesh,segment,.026,false);
  const opacity=mesh.material.opacity,scale=mesh.scale.clone();
  sizeTracer(mesh,segment,.026,true);
  assert.ok(mesh.material.opacity>0 && mesh.material.opacity<opacity);
  assert.deepEqual(mesh.scale,scale);
  assert.equal(mesh.scale.z,segment.span);
  geometry.dispose();
});

test('a replay near miss crosses the camera once and respects muzzle, entry, exit and impact',()=>{
  const a=new Acoustics(),ear={x:0,y:1.5,z:0};
  const e={time:2,ax:4,ay:2,az:-10,bx:.5,by:1.5,bz:20,barrel:{x:.5,y:1.5,z:-10}};
  const pass=(from,to,line=e)=>passingPoint(a,ear,line,from,to);
  const recorded=Math.hypot(e.bx-e.ax,e.by-e.ay,e.bz-e.az);
  const crossing=2+(10*recorded/30-2.5)/340;
  const shot={};
  tracerSpan(shot,recorded,0,crossing-2,0,30);
  assert.ok(Math.abs(shot.mid+shot.span*.5-10)<1e-8);
  assert.equal(pass(2,crossing-.00001),null);
  assert.deepEqual(pass(crossing-.00001,crossing+.00001),{x:.5,y:1.5,z:0});
  assert.equal(pass(crossing+.00001,2.1),null);
  assert.equal(pass(2,2.1,{...e,barrel:null}),null,'first-person barrel');
  assert.equal(pass(2,2.1,{...e,bz:-1}),null,'behind impact');
  assert.equal(pass(2,2.1,{...e,barrel:{x:.5,y:1.5,z:-.2}}),null,'own muzzle');
  const exit={...e,barrel:null,ax:.5,ay:1.5,az:-.2,travel:14};
  assert.equal(pass(2,2.03,exit),null,'ahead of the exit');
  assert.ok(pass(2.03,2.05,exit));
  assert.equal(pass(2.05,2.07,exit),null);
  assert.equal(tracerHead(30,0,.05),19.5);
});

test('a cut keeps in-flight traces without replaying pre-cut hits or gunshots',()=>{
  const tape=new ReplayTape();
  tape.frames=[{time:1},{time:1.05},{time:1.55}];
  tape.count=tape.head=3;
  const beam={kind:'line',ax:-200,ay:1.5,az:.6,bx:15,by:1.5,bz:.6,time:.5};
  const expired={...beam,ax:-2};
  const exit={...beam,ax:-3,travel:197};
  const old={...beam,time:-1};
  const future={...beam,time:2};
  tape.events=[old,expired,beam,exit,{kind:'hit',time:.7},future];
  tape.sounds=[{kind:'shot',time:.5}];
  const clip=tape.clip(1,1.55);
  assert.deepEqual(clip.events,[beam,exit]);
  assert.deepEqual(clip.sounds,[]);
  assert.equal(tape.events.length,6);
  const heard=[],view={position:new Vector3(0,1.5,0),rotation:{y:0}};
  const sound={ready:true,ctx:{state:'running'},acoustics:new Acoustics(),
    playback:()=>({master:{disconnect(){}},setListener(){},whiz(p){heard.push(p);}})};
  const audio=new ReplayAudio({sound},{events:[beam],sounds:clip.sounds});
  audio.seek(1);
  audio.advance(1.06,view,true);
  assert.equal(heard.length,0);
  audio.advance(1.09,view,true);
  audio.advance(1.12,view,true);
  assert.equal(heard.length,1);
  audio.seek(1.1);audio.advance(1.13,view,true);
  assert.equal(heard.length,1);
});

test('an incoming miss follows the ear between frames until its tip goes by',()=>{
  for(const hz of [25,30,60,90,144,240]) for(const side of [-1,1]) for(const speed of [-6,0,6]) {
    const line={born:2,ox:0,oy:1.5,oz:0,dx:0,dy:0,dz:1,len:90,event:{incoming:true}};
    const ear={x:side*1.1,y:1.5,z:36,yaw:0};
    const probe=new Acoustics(),heard=[];
    const sound={listener:ear,flyby(x,y,z,dx,dy,dz,length,listener,event,lag) {
      assert.equal(event,line.event);
      const point=probe.nearMiss(listener,x,y,z,dx,dy,dz,length);
      if(point) heard.push({point,at:now-lag,x:listener.x});
    }};
    let now=line.born;
    for(let i=0;i<.3*hz;i++) {
      now=line.born+i/hz;
      ear.x=side*(1.1+speed*i/hz);
      ear.z=36+3*i/hz;
      if(!trackPass(line,sound,now)) break;
    }
    const t=(36-2.5)/(340-3);
    assert.equal(heard.length,Number(speed<=0));
    if(heard.length) {
      assert.ok(Math.abs(heard[0].at-line.born-t)<1e-8);
      assert.ok(Math.abs(heard[0].point.z-36-3*t)<1e-8);
      assert.ok(Math.abs(heard[0].x-side*(1.1+speed*t))<1e-8);
    }
  }
});

test('switching to a shoulder before an incoming pass can hear it once, never twice',()=>{
  const heard=[],view={position:new Vector3(-18,1.5,0),rotation:{y:0}};
  const sound={ready:true,ctx:{state:'running'},acoustics:new Acoustics(),
    playback:()=>({master:{disconnect(){}},setListener(){},whiz(p){heard.push(p.x);}})};
  const trace={kind:'line',incoming:true,time:1,ax:-32,ay:1.5,az:.7,bx:36,by:1.5,bz:.7};
  const cue={kind:'whiz',value:trace,time:1+29.5/340,x:0,y:1.5,z:.7};
  const audio=new ReplayAudio({sound},{events:[trace],sounds:[cue]});
  audio.seek(1);
  audio.advance(1.01,view,false);
  audio.advance(1.05,view,true);
  audio.advance(1.1,view,false);
  assert.deepEqual(heard,[-18]);
  audio.seek(1);
  view.position.x=18;
  audio.advance(1.1,view,false);
  audio.advance(1.16,view,true);
  assert.deepEqual(heard,[-18,0]);
  audio.seek(1);
  sound.muted=true;audio.advance(1.1,view,false);
  sound.muted=false;audio.advance(1.16,view,true);
  assert.deepEqual(heard,[-18,0],'restoring audio repeated a muted pass');
});

test('following cameras rebuild passes, first person keeps the original cue, and scrubbing stays silent',()=>{
  const heard=[],view={position:new Vector3(0,1.5,0),rotation:{y:0}};
  const sound={ready:true,ctx:{state:'running'},acoustics:new Acoustics(),
    playback:()=>({master:{disconnect(){}},setListener(){},whiz(p){heard.push([p.x,p.y,p.z]);}})};
  const trace={kind:'line',time:1,ax:-10,ay:1.5,az:.7,bx:28,by:1.5,bz:.7};
  const audio=new ReplayAudio({sound},{events:[trace],sounds:[{kind:'whiz',time:1,x:7,y:1.5,z:.7}]});
  audio.seek(.9);audio.advance(1,view,false);
  assert.deepEqual(heard,[[7,1.5,.7]]);
  audio.cut();audio.advance(1.03,view,true);
  assert.equal(heard.length,1,'repeated an original cue after switching views');
  audio.seek(.9);audio.advance(1,view,true);
  assert.equal(heard.length,1);
  audio.advance(1.03,view,true);
  assert.deepEqual(heard[1],[0,1.5,.7]);
  view.position.x=8;
  audio.advance(1.06,view,true);
  assert.equal(heard.length,2,'same shot recrossed after a camera move');
  audio.seek(1.08);audio.advance(1.16,view,true);
  assert.equal(heard.length,2,'pass before seek');
  audio.seek(1.04);audio.advance(1.07,view,true);
  assert.deepEqual(heard[2],[8,1.5,.7]);
  audio.seek(.8);audio.advance(1.27,view,true);
  assert.equal(heard.length,3,'stale pass after stall');
  audio.seek(.98);sound.muted=true;audio.advance(1.07,view,true);
  sound.muted=false;audio.advance(1.12,view,true);
  assert.equal(heard.length,3,'played a muted pass later');
  trace.time=1+4e-13;
  view.position.x=-8;
  audio.seek(1);audio.advance(1,view,true);
  assert.deepEqual(heard[3],[-8,1.5,.7],'delayed by timestamp rounding');
  audio.advance(1.02,view,true);
  assert.equal(heard.length,4);
});

test('replay cues use the recorded position once per pass and cut delayed sounds on seek',()=>{
  const heard=[], tape=new ReplayTape();
  let cuts=0;
  const game={
    time:0,player:{eye:new Vector3(),body:{pos:new Vector3()}},
    sound:{ctx:{state:'running'},ready:true,muted:false,background:false,playback:()=>({
      master:{disconnect(){cuts++;}},
      setListener(x,y,z,yaw){this.yaw=yaw;},
      shot(id,pos){heard.push([id,pos?.x,this.yaw]);},
      whiz(pos){heard.push(['whiz',pos.x,this.yaw]);},
      pickup(pos){heard.push(['pickup',pos.x,this.yaw]);},
      beacon(kind){heard.push(['beacon',kind]);},
      impact(pos,mat){heard.push([mat,pos.x,this.yaw]);},
      footstep({pos,mat}){heard.push([mat,pos?.x,this.yaw]);},
    })},
  };
  const audio=new ReplayAudio(game,tape);
  const view={position:new Vector3(),rotation:{y:0}}, source=new Vector3(3,0,0);
  tape.recording=true;
  game.sound.capture('shot',source,'m4');
  source.x=20;
  game.time=.4; game.player.body.pos.x=8;
  game.sound.capture('step',null,'metal',1);
  game.player.body.pos.x=10;
  game.time=.6; game.sound.capture('shot',null,'pistol');
  game.time=.8; game.sound.capture('whiz',source);
  source.x=30;
  game.time=.9; game.sound.capture('pickup',source);
  source.x=40;
  game.time=1; game.sound.capture('impact',source,'wood');
  source.x=50;
  game.time=1.1; game.sound.capture('beacon',null,'contested');
  tape.recording=false;
  audio.seek(0);
  audio.advance(0,view,false);
  audio.advance(.02,view,false);
  audio.advance(.4,view,false);
  assert.deepEqual(heard,[['m4',3,0],['metal',undefined,0]]);
  audio.seek(.4);
  assert.equal(cuts,1);
  view.rotation.y=Math.PI;
  audio.advance(.4,view,true);
  assert.deepEqual(heard.at(-1),['metal',8,Math.PI]);
  game.sound.muted=true;
  audio.advance(.6,view,true);
  game.sound.muted=false;
  audio.advance(.62,view,true);
  assert.equal(cuts,2);
  assert.equal(heard.length,3);
  audio.seek(0);
  audio.advance(.59,view,false);
  assert.equal(heard.length,3);
  game.sound.background=true;
  audio.advance(.6,view,false);
  assert.equal(heard.length,3);
  game.sound.background=false;
  audio.advance(.8,view,false);
  assert.deepEqual(heard.at(-1),['whiz',20,Math.PI]);
  audio.advance(.9,view,false);
  audio.advance(.9,view,false);
  assert.deepEqual(heard.slice(4),[['pickup',30,Math.PI]]);
  audio.advance(1,view,true);
  assert.deepEqual(heard.at(-1),['wood',40,Math.PI]);
  audio.advance(1.1,view,true);
  audio.advance(1.2,view,false);
  assert.deepEqual(heard.slice(-2),[['wood',40,Math.PI],['beacon','contested']]);
  audio.seek(1.1);
  audio.advance(1.1,view,false);
  assert.deepEqual(heard.at(-1),['beacon','contested']);
  tape.clear(true);
  assert.equal(tape.sounds.length,0);
});

test('mission bookmarks start at the restored checkpoint and include a split and a final extraction',()=>{
  const tape=new ReplayTape(),exit={},hero=new Scene(),camera=new Scene();
  const op=Object.assign(Object.create(Rescue.prototype),{
    group:new Scene(),screen:{material:{color:{getHex:()=>0}}},locked:false,
    hold:0,extraction:0,atExit:false,people:[{safe:false},{safe:false}],
    exits:[exit],focus:exit,count:2,taken:new Set([0]),delivery:false,
  });
  const g=op.game={camera,time:0,rescueMode:true,rescue:op,manifest:{found:true,group:new Scene()},
    player:{alive:true,health:100,body:{height:1.8},avatar:{update:()=>({root:hero})}},
    signal:{allies:[]},enemies:{list:[]},map:{drums:[]},grenades:{clouds:[],list:[]},
    weapons:{root:new Scene(),vmFlash:{intensity:0}}};
  tape.start(g);
  const record=(time,final=false)=>{g.time=time;tape.record(g,final);};
  record(0);
  assert.deepEqual(tape.events,[]);
  op.inside=1;op.extraction=.65;op.atExit=true;record(.1);
  op.atExit=false;op.extraction=0;op.people[0].safe=true;op.focus=null;record(.2);
  op.taken.add(1);record(.3);
  op.atExit=true;op.inside=1;record(.4);
  op.inside=2;op.extraction=.98;record(.5);
  op.extraction=1;record(.505,true);
  assert.deepEqual(tape.events.map(e=>[e.time,e.key]),[
    [.2,'rescue.safe'],[.3,'review.joined'],[.505,'rescue.complete'],
  ]);
  assert.equal(tape.at(1).mission.phase,'partial');
  assert.equal(tape.at(1).mission.percent,65);
  assert.equal(tape.at(1).mission.total,1);
  assert.equal(tape.at(4).mission.phase,'wait');
  assert.deepEqual([tape.at(4).mission.n,tape.at(4).mission.total],[0,1]);
  assert.deepEqual([tape.at(5).mission.n,tape.at(5).mission.total],[1,1]);
  assert.deepEqual([tape.at(5).mission.linked,tape.at(5).mission.evacuated],[2,1]);
  assert.equal(tape.at(5).mission.percent,98);
  assert.equal(tape.at(6).mission.percent,100);
  // A shot five milliseconds after a relay must not replace its pose.
  op.locked=true;op.taken.clear();op.atExit=false;
  tape.start(g);record(0);
  op.locked=false;record(.05);
  tape.captureShot(.055,camera);record(.055);
  assert.equal(tape.events[0].time,.05);
  assert.equal(tape.sample(.05,[]).a.time,.05);
  assert.equal(tape.sample(.055,[]).a.time,.055);
  tape.clear(true);assert.equal(tape.mission,null);
});

test('replay supply intervals distinguish overlapping drops and ignore inactive play',()=>{
  const tape=new ReplayTape(), a={type:'cash'}, b={type:'cash'};
  tape.drop(0,a);
  assert.equal(tape.drops.length,0);
  tape.recording=true;
  tape.drop(1,a); tape.drop(1,b);
  tape.collect(1.01,b);
  tape.recording=false;
  tape.collect(2,a);
  assert.deepEqual(tape.drops,[{item:a,start:1,end:Infinity},{item:b,start:1,end:1.01}]);
  tape.clear();
  assert.equal(tape.drops.length,0);
});

test('combat shots preserve the ray, stance, penetration and the real contact only',()=>{
  const enemy={alive:true,name:'Hawk'},col={mat:'wood'};
  const game={camera:new PerspectiveCamera(),stats:{shots:6},player:{speed:2,crouching:true,body:{onGround:true}},
    weapons:{current:'ar',burst:3,ads:.7},time:1.06};
  game.camera.position.set(1.3,1.1,-7);
  const record=(path,water=null)=>recordShot(game,'AK-47',0,0,-1,0,path,water,path.target?12.2:undefined);
  const entry={t:3,col},exit={t:4,col},target={t:8.12,zone:'head',enemy};
  const hit=record({entry,exit,target});
  assert.deepEqual(hit,{time:1.06,number:6,weapon:'AK-47',stance:'slow',view:'transition',burst:4,
    x:1.3,y:1.1,z:-7,dx:0,dy:0,dz:-1,deviation:0,result:'hit',zone:'head',name:'Hawk',lost:12.2,
    distance:8.12,entry:3,exit:4,through:'wood'});
  game.camera.position.x=5;enemy.alive=false;enemy.name='Crow';col.mat='metal';
  assert.equal(hit.x,1.3);assert.equal(hit.result,'hit');assert.equal(hit.name,'Hawk');assert.equal(hit.through,'wood');
  assert.equal(record({target}).result,'kill');
  assert.equal(record({surface:entry}).result,'metal');
  assert.equal(record({surface:{...entry,finish:'snow'}}).result,'snow');
  assert.equal(record({surface:{t:6,col:{mat:'concrete'},finish:'wet'}}).result,'wet');
  col.drum={};
  assert.equal(record({surface:entry}).result,'drum');
  assert.equal(record({},14.2).result,'water');
  assert.equal(record({},14.2).distance,14.2);
  const sky=record({entry,exit});
  assert.equal(sky.result,'open');
  assert.equal(sky.distance,null);
  const tr=(key,{n}={})=>n?key+' '+n:key;
  assert.ok(!shotLabel(sky,tr).endsWith(' m'));
  assert.ok(shotLabel(hit,tr).includes('shot.wood → Hawk · review.head −12 HP · 8.1 m'));
  assert.ok(shotLabel({...hit,lost:.25},tr).includes('−<1 HP'));
  assert.ok(shotDetails(hit,tr).includes('group.burst 4'));
  game.player.body.onGround=false;game.weapons.ads=1;game.weapons.current='sniper';
  assert.equal(record({}).view,'ads');
  assert.equal(record({}).stance,'air');
  assert.equal(record({}).burst,0);
});

test('shot selection survives the ring wrapping and uses the recorded instant on both clips',()=>{
  const tape=new ReplayTape(),camera=new PerspectiveCamera(),hero=new Scene();
  const g={camera,time:0,stats:{shots:0},manifest:{group:new Scene()},
    player:{alive:true,body:{height:1.8},avatar:{update:()=>({root:hero})},health:100},
    signal:{allies:[]},enemies:{list:[]},map:{drums:[]},grenades:{clouds:[],list:[]},
    weapons:{root:new Scene(),current:'pistol',ads:0}};
  const fired=[];
  tape.start(g);
  for(let n=0;n<=1800;n++) {
    const time=g.time=n/60;
    if(n%13===1) {
      camera.position.x=n;
      g.stats.shots++;
      tape.captureShot(time,camera);
      tape.trigger=recordShot(g,'P226',0,0,-1,0,{},null);
      fired.push(tape.trigger);
      if(n===131) tape.event(time,'kill',{value:64});
    }
    tape.record(g,n===1800);
  }
  assert.ok(tape.highlight);
  for(const track of [tape,tape.highlight]) {
    const list=recordedShots(track);
    assert.deepEqual(list,fired.filter(s=>s.time>=track.startTime && s.time<=track.end));
    assert.equal(nearestShot(list,0),list[0]);
    assert.equal(nearestShot(list,track.end+1),list.at(-1));
    for(const s of list.toReversed()) {
      assert.equal(nearestShot(list,Math.round(s.time*100)/100),s);
      const frame=track.sample(s.time-track.startTime,[camera]);
      assert.equal(frame.a.trigger,s);
      assert.equal(camera.position.x,s.x);
    }
  }
  assert.equal(nearestShot([],3),undefined);
  tape.start(g);tape.record(g,true);
  assert.deepEqual(recordedShots(tape),[]);
});

test('shot inspection projects the fired direction and splits a depth-tested line at both faces',()=>{
  const scene=new Scene(),path=new ShotPath(scene);
  const shot={x:0,y:1.45,z:0,dx:0,dy:0,dz:-1,entry:3,exit:4.2,distance:10};
  const camera=new PerspectiveCamera(),dot={style:{},classList:{toggle(){}}};
  for(const aspect of [.5625,1,16/9,4]) for(const fov of [18,66,84,104]) {
    camera.fov=fov;camera.aspect=aspect;camera.updateProjectionMatrix();
    camera.position.copy(shot);
    camera.rotation.set(.06,.08,.88);
    camera.updateMatrixWorld();
    markShot(dot,shot,camera);
    const v=new Vector3(0,1.45,-10).project(camera);
    assert.ok(Math.abs(parseFloat(dot.style.left)-(v.x+1)*50)<1e-6);
    assert.ok(Math.abs(parseFloat(dot.style.top)-(1-v.y)*50)<1e-6);
    camera.position.set(-2.1,1.45,2);camera.rotation.set(0,0,0);
    path.show(shot,camera,720);
    assert.ok(path.root.visible && path.lines.every(m=>m.visible && m.material.depthTest && !m.material.depthWrite));
    for(const [i,d] of [0,3,4.2,10].entries()) {
      const pos=path.lines[i>>1].geometry.attributes.position;
      const a=new Vector3().fromBufferAttribute(pos,2*(i%2));
      const b=new Vector3().fromBufferAttribute(pos,2*(i%2)+1);
      assert.ok(a.clone().lerp(b,.5).distanceTo(new Vector3(0,1.45,-d))<1e-6);
      assert.ok(Math.abs(Math.abs(a.project(camera).y-b.project(camera).y)*360-2.5)<.001);
    }
    for(const [i,d] of [3,4.2,10].entries()) {
      const mark=path.marks[i];
      assert.ok(mark.visible && mark.position.distanceTo(new Vector3(0,1.45,-d))<.0031);
    }
  }
  path.show({...shot,entry:null,exit:null,distance:null},camera,720);
  assert.ok(path.lines[0].visible && !path.lines[1].visible && !path.marks.some(m=>m.visible));
  markShot(dot,null,camera);path.show(null,camera,720);
  assert.ok(dot.hidden && !path.root.visible);
  path.dispose();
  assert.equal(scene.children.length,0);
});

test('practice preserves every trigger on the scoring clock and reuses its poses for a late highlight',()=>{
  const tape=new ReplayTape(), camera=new PerspectiveCamera(), hero=new Scene();
  const round={started:false,elapsed:0,points:0};
  const g={camera,time:0,rangeMode:true,range:{round,field:{root:new Scene(),paint:{marks:[]}}},
    player:{alive:true,body:{height:1.8},health:100,avatar:{update:()=>({root:hero})}},
    weapons:{root:new Scene(),vmFlash:{intensity:0}},signal:{allies:[]},enemies:{list:[]},
    manifest:{group:new Scene()},map:{drums:[]},grenades:{list:[],clouds:[]}};
  tape.start(g);
  for(let i=0;i<901;i++) {
    g.time=i/10;
    tape.sound(g.time,'step',camera.position,true,'snow',1);
    tape.record(g);
  }
  assert.equal(tape.count,0);
  assert.deepEqual(tape.sounds,[]);
  const shots=[];
  for(let i=0;i<=3000;i++) {
    // Physical steps deliberately run slower than the timer.
    g.time+=.008;
    round.elapsed=i/100;
    camera.position.x=i;
    if(i%11===0 && i<3000) {
      tape.captureShot(g.time,camera);
      const print={time:g.time};
      tape.surface(g.time,'prints',print,4);
      assert.equal(print.time,g.time,'live footprint changed');
      round.started=true;
      const value=i<50 ? Number(i>0) : i>=2750 ? 3 : 0;
      round.points+=value;
      tape.event(g.time,value?'hit':'miss',{shot:shots.length,value,points:round.points});
      tape.sound(g.time,'shot',camera.position,true,'m4');
      shots.push({time:round.elapsed,x:i,points:round.points});
      camera.position.x=-1;
    }
    tape.record(g,i===3000);
  }
  assert.equal(tape.startTime,0);
  assert.equal(tape.duration,30);
  assert.ok(tape.count<=603 && tape.highlight.first>27);
  assert.equal(tape.highlight.damage,round.points-4);
  const links=reviewTargets(tape,'shot');
  assert.equal(links.size,shots.length);
  const clone=camera.clone();
  const eye=new Vector3(),forward=new Vector3();
  for(let i=0;i<tape.count;i++) {
    tape.sightAt(i,eye,forward);
    assert.equal(eye.x,Math.round(tape.at(i).time*100));
    assert.deepEqual(forward.toArray(),[0,0,-1]);
  }
  for(const [slot,{time,x,points}] of shots.entries()) {
    const {event,track}=links.get(slot);
    assert.equal(track,tape);
    assert.equal(event.time,time);
    assert.equal(track.sample(time,[clone]).a.rangePoints,points);
    assert.equal(clone.position.x,x);
    assert.equal(tape.sounds[slot].time,time);
    assert.equal(tape.surfaces.prints[slot].poly.time,time);
  }
  const poses=new Set(tape.frames);
  for(let i=0;i<tape.highlight.count;i++) assert.ok(poses.has(tape.highlight.at(i)));
  g.rangeMode=false;
  tape.start(g);
  assert.equal(tape.capacity,243);
  assert.ok(tape.frames.length<=243 && !tape.highlight);
  assert.equal(tape.practice,null);
});

test('nearby reinforcements switch whole rigs on the actual tick without freezing a moving camera',()=>{
  const tape=new ReplayTape(),camera=new PerspectiveCamera(),hero=new Scene();
  const member=()=>{
    const group=new Object3D(),arm=new Object3D();
    arm.rotation.z=1.2;group.add(arm);
    return {group,arm,alive:false,kneelK:0,aimPitch:0};
  };
  const rival=member(),ally=member();
  const game={camera,time:0,signalMode:true,manifest:{group:new Scene()},
    player:{alive:true,health:100,body:{height:1.8},avatar:{update:()=>({root:hero})}},
    weapons:{root:new Scene(),vmFlash:{intensity:0}},enemies:{list:[rival]},
    signal:{round:new SignalRound(),allies:[ally],deaths:0,
      field:{root:new Scene(),shields:[],letters:[],glow:{opacity:1,color:{getHex:()=>0}}}},
    map:{drums:[]},grenades:{list:[],clouds:[]}};
  tape.start(game);
  const clones=tape.nodes.map(node=>node.clone(false));
  const copy=node=>clones[tape.nodes.indexOf(node)];
  tape.record(game);
  game.time=.05;tape.record(game);
  for(const e of [ally,rival]) {
    e.alive=true;e.group.position.x=1;e.arm.rotation.z=0;
  }
  camera.position.x=1;
  game.time=.09;tape.record(game);
  for(const t of [.07,.09,.08999,.09]) {
    const before=t<.09,frame=tape.sample(t,clones);
    assert.equal(frame.a.time,before?.05:.09);
    assert.ok(Math.abs(copy(camera).position.x-(t-.05)/.04)<1e-5);
    for(const e of [rival,ally]) {
      assert.equal(copy(e.group).position.x,before?0:1);
      assert.ok(Math.abs(copy(e.arm).rotation.z-(before?1.2:0))<1e-5);
    }
  }
  // The player's jump back to spawn must not freeze a shoulder camera
  // following a different character that is still running.
  game.time=.15;game.player.alive=false;game.signal.deaths++;
  tape.record(game);
  game.time=.21;game.player.alive=true;
  hero.position.x=2;camera.position.x=3;
  rival.group.position.x=2;ally.group.position.x=0;
  tape.record(game);
  const middle=tape.sample(.18,clones);
  assert.equal(middle.t,0);
  assert.equal(copy(camera).position.x,1);
  assert.equal(copy(hero).position.x,0);
  assert.ok(Math.abs(copy(rival.group).position.x-1.5)<1e-6);
  assert.ok(Math.abs(copy(ally.group).position.x-.5)<1e-6);
  tape.sample(.21,clones);
  assert.equal(copy(hero).position.x,2);
  assert.equal(copy(camera).position.x,3);
  tape.clear(true);
  assert.equal(tape.squad.length,0);
});

test('clustered return ticks keep twelve seconds of shots and a highlight across the ring boundary',()=>{
  for(const hz of [25,60,144,240]) for(const period of [3.7,6.1]) {
    const actors=Array.from({length:5},()=>({group:new Object3D(),alive:true,aimPitch:0,kneelK:0}));
    const tape=new ReplayTape(),camera=new PerspectiveCamera(),hero=new Scene();
    const g={camera,time:0,signalMode:true,manifest:{group:new Scene()},
      player:{alive:true,health:100,body:{height:1.8},avatar:{update:()=>({root:hero})}},
      weapons:{root:new Scene(),vmFlash:{intensity:0}},enemies:{list:actors.slice(0,3)},
      signal:{round:new SignalRound(),allies:actors.slice(3),deaths:0,
        field:{root:new Scene(),shields:[],letters:[],glow:{opacity:1,color:{getHex:()=>0}}}},
      map:{drums:[]},grenades:{list:[],clouds:[]}};
    const squad=g.signal.squad={actors:[...g.signal.allies,...g.enemies.list]};
    g.signal.field.shields=squad.actors.map(()=>({material:{opacity:.8}}));
    tape.start(g);
    let next=0,mag=30;
    const shots=[];
    for(let step=0;step<=32*hz;step++) {
      const now=g.time=step/hz;
      for(let i=0;i<actors.length;i++) {
        const phase=Math.max(0,(step-i)/hz-.35)%period;
        actors[i].alive=phase<.4 || phase>=3.4;
        actors[i].shield=phase>=3.4 ? Math.max(0,5.8-phase) : 0;
      }
      if(now+1e-7>=next) {
        shots.push(now);
        tape.captureShot(now,camera);
        next+=.08;
        if(!--mag) {next+=2.33;mag=30;}
      }
      if(step===12*hz) tape.event(now,'kill',{value:80});
      tape.record(g,step===32*hz);
      const glass=tape.at(tape.count-1).shields;
      for(let k=0;k<squad.actors.length;k++) {
        assert.equal(glass[k]?.end>now,squad.actors[k].shield>0);
      }
      if(tape.count>1) assert.ok(tape.end-tape.at(tape.count-2).time<=.100001);
      if(now>13) assert.ok(tape.duration>=11.99999);
    }
    assert.ok(tape.frames.length<=248);
    assert.ok(tape.highlight && tape.highlight.startTime<12 && tape.highlight.end>12);
    for(const track of [tape,tape.highlight]) {
      const times=new Set(Array.from({length:track.count},(_,i)=>track.at(i).time));
      for(const t of shots) if(t>=track.startTime && t<=track.end) assert.ok(times.has(t),hz+' Hz lost shot at '+t);
    }
  }
});

test('patrol notes use the clearest listener, then search and actual line of sight',()=>{
  const patrol=new PatrolNotes(),player={alive:true,crouching:true,body:{pos:new Vector3(),onGround:true}};
  const guard=(idx,x)=>({idx,name:'E'+idx,alive:true,state:'patrol',body:{pos:new Vector3(x,0,0)}});
  const a=guard(0,4),b=guard(1,7),dead=guard(2,1);
  const sample=t=>patrol.sample(t,[a,b,dead],player);
  assert.equal(sample(0),null);
  for(const [actor,k] of [[b,.3],[a,.5],[dead,.9]])patrol.listen(actor,0,0,0,k,'metal');
  dead.alive=false;
  const event=sample(1.03);
  assert.deepEqual(event,{action:'heard',observer:0,name:'E0',cue:'metal',range:4});
  a.body.pos.x=6;
  assert.equal(event.range,4);
  patrol.listen(a,0,0,0,.4,'step');
  assert.equal(sample(1.4),null);
  patrol.listen(b,0,0,0,.3,'click');
  b.state='investigate';
  patrol.listen(a,0,0,0,.5,'click');
  assert.deepEqual(sample(1.9),{action:'search',observer:1,name:'E1',cue:'click',range:7});
  a.sees=b.sees=true;
  assert.deepEqual(sample(2),{action:'spotted',observer:0,name:'E0',cue:'crouched',range:6});
  a.sees=b.sees=false;
  assert.equal(sample(3),null);
  b.sees=true;
  assert.equal(sample(4),null);
  b.sees=false;
  assert.equal(sample(5),null);
  player.body.onGround=false;
  b.sees=true;
  assert.equal(sample(7).cue,'airborne');
  assert.equal(patrol.first,1.03);
  player.alive=false;
  patrol.listen(a,0,0,0,.5,'shot');
  assert.equal(sample(12),null);
  assert.equal(patrol.reactions.length,0);
  b.sees=false;
  player.alive=true;
  patrol.listen(b,0,0,0,.5,'step');
  assert.equal(sample(13).action,'heard','already searching');
  patrol.witness(a,dead);
  assert.deepEqual(sample(13.5),{action:'witness',observer:0,name:'E0',fallen:'E2',range:5});
  a.sees=true;
  assert.equal(sample(14).action,'spotted');
});

test('patrol markers share a tick with damage without replacing an explicitly selected attacker',()=>{
  const sight={kind:'notice',time:1,action:'spotted',observer:2,range:8,cue:'standing'};
  const hit={kind:'hurt',time:1,shooter:0};
  const foot={...sight,time:2,action:'heard',observer:3,cue:'step'};
  const track={startTime:1,end:3,events:[{...sight,time:.5},hit,sight,foot,{...foot,time:4}]};
  assert.deepEqual(groupEvents(track,0).get(1),[hit,sight]);
  assert.equal(bookmark(foot,0),'heard');
  assert.equal(bookmark(foot,1),null);
  assert.equal(hitDetails(foot,x=>x),'cue.step · 8 m');
  assert.equal(nearestObserver(track,1,sight,hit),sight);
  assert.equal(nearestObserver(track,1,hit,hit),hit);
  assert.equal(nearestObserver(track,1.7,null,hit),hit);
  assert.equal(nearestObserver(track,2,null,hit),foot);
  assert.equal(nearestObserver(track,3,null,null),foot);
  assert.equal(observerSlot(hit),0);
  assert.equal(observerSlot(foot),3);
  assert.equal(observerSlot({kind:'kill',opponent:2}),-1);
});

test('first contact survives the circular buffer and shares already covered moments',()=>{
  const tape=new ReplayTape(),camera=new PerspectiveCamera(),hero=new Scene();
  const actor={name:'WATCH',alive:true,group:new Scene(),idx:0,body:{pos:new Vector3(4,0,0)},kneelK:0,aimPitch:0};
  const g={mode:'classic',camera,weapons:{root:new Scene(),vmFlash:{intensity:0},scopeK:0},
    signal:{allies:[]},player:{alive:true,body:{pos:new Vector3(),onGround:true,height:1.8},avatar:{update:()=>({root:hero})},health:100},
    enemies:{list:[actor]},manifest:{group:new Scene()},map:{drums:[]},grenades:{clouds:[],list:[]}};
  const run=(time,first,hit)=>{
    tape.start(g);
    for(let i=0;i<=time*60;i++){
      g.time=camera.position.x=i/60;
      actor.sees=i===first;
      if(i===first) {
        tape.sound(g.time,'step',camera.position,true,'metal');
        tape.surface(g.time,'prints',{time:g.time},64);
        tape.event(g.time,'hurt',{opponent:0,hp:96,shooter:0});
      }
      if(i===hit)tape.event(g.time,'kill',{value:70,opponent:1});
      tape.record(g,i===time*60);
    }
  };
  for(const at of [1,131,365,661,774,2123]) {
    run(85,at,at+800);
    const c=tape.contact, t=at/60;
    assert.ok(c && c.duration<=5.25 && c.count<=107);
    assert.ok(tape.highlight && tape.highlight.startTime>c.end && tape.startTime>tape.highlight.end);
    const target=reviewTargets(tape,'opponent').get(0);
    assert.equal(target.track,c);
    assert.equal(c.events.find(e=>e.kind==='notice').time,t);
    assert.equal(c.sounds[0].value,'metal');
    assert.equal(c.surfaces.prints[0].time,t);
    const lens=camera.clone();
    const {a}=c.sample(t-c.startTime,[lens]);
    assert.ok(a.pinned && a.time===t && Math.abs(lens.position.x-t)<.00001);
    assert.equal(tape.duration,12);
    assert.ok(tape.count<=243);
  }
  run(12,300);
  assert.equal(tape.contact,null);
  run(40,300,360);
  assert.equal(tape.contact,null);
  assert.ok(tape.highlight.events.some(e=>e.kind==='notice'));
  run(25,-1);
  assert.ok(!tape.contact && !tape.highlight);
  tape.clear(true);
  assert.ok(!tape.patrol && !tape.contact && !tape.frames.length);
});

test('one replay time can hold several attacks, a squad call and a shared objective',()=>{
  const self={kind:'hurt',time:3,shooter:0}, second={kind:'hurt',time:3,shooter:2};
  const ally={kind:'ally',time:3,ally:1,action:'kill'},other={kind:'ally',ally:2,time:3,action:'hurt'};
  const flag={kind:'objective',time:3};
  const track={startTime:3,end:4,events:[{...self,time:2.9},self,ally,second,other,flag,
    {kind:'line',time:3},{kind:'hit',time:3.002},{...self,time:4.1}]};
  const personal=groupEvents(track,0);
  assert.deepEqual([...personal.keys()],[3,3.002]);
  assert.deepEqual(personal.get(3),[self,second,flag]);
  assert.deepEqual(groupEvents(track,1).get(3),[ally,flag]);
  assert.deepEqual(groupEvents(track,2).get(3),[other,flag]);
  assert.equal(nextEvent(personal.get(3),flag,1),self);
  assert.equal(nextEvent(personal.get(3),self,-1),flag);
  assert.equal(nextEvent(personal.get(3),ally,-1),null);
  assert.equal(nextEvent(personal.get(3.002),track.events[7],1),null);
});

test('only a short tap on the symbol rows overrides free scrubbing',()=>{
  const slider=new EventTarget(),picks=[];
  slider.getBoundingClientRect=()=>({top:100,height:44});
  const item=(x,y)=>({getBoundingClientRect:()=>({x,y,width:4,height:6})});
  const marks=new Map([['first',item(40,101)],['hit',item(40,101)],['flag',item(40,137)]]);
  bindMarkerTaps(slider,point=>picks.push(closestMarker(marks,point)));
  const send=(type,x,y,fields={})=>{
    const e=new Event(type);
    slider.dispatchEvent(Object.assign(e,{isPrimary:true,pointerId:1,pointerType:'mouse',
      button:0,clientX:x,clientY:y,...fields}));
  };
  const tap=(x,y,fields)=>{send('pointerdown',x,y,fields);send('pointerup',x,y,fields);};
  tap(42,104);tap(42,140);tap(42,122);tap(42,104,{shiftKey:true});
  tap(53,104,{pointerType:'touch'});
  send('pointerdown',42,104);send('pointermove',63,104);send('pointerup',42,104);
  send('pointerdown',42,104);send('pointercancel',42,104);send('pointerup',42,104);
  assert.deepEqual(picks,['hit','flag','hit']);
  assert.equal(closestMarker(marks,{x:53,y:104,touch:false}),null);
});

test('paused replay details distinguish armor from hit points and keep practice separate',()=>{
  const tr=(key,values)=>key==='review.absorbed' ? 'Blocked '+values.n : key.split('.')[1];
  const bullet={kind:'hurt',name:'ALPHA',zone:'head',weapon:'AR',value:6,absorbed:14};
  assert.equal(hitDetails(bullet,tr),'AR · head · Blocked 14');
  assert.equal(hitDetails({...bullet,absorbed:.2},tr),'AR · head · Blocked <1');
  assert.equal(hitDetails({kind:'hurt',weapon:'Blast',name:'Blast',absorbed:0},tr),'');
  assert.equal(hitDetails({kind:'ally',action:'kill',zone:'legs',value:25},tr),'legs · 25 HP');
  assert.equal(hitDetails({kind:'hit',result:'bull',value:3,weapon:'AR'},tr),'');
  assert.equal(hitDetails({kind:'objective',zone:'body'},tr),'');
});

test('signal replay bookmarks preserve lead changes, held ties and same-slot shots',()=>{
  const tape=new ReplayTape(), camera=new PerspectiveCamera(), hero=new Scene();
  const round=new SignalRound();
  const g={camera,time:0,signalMode:true,manifest:{group:new Scene()},
    player:{alive:true,health:100,body:{height:1.8},avatar:{update:()=>({root:hero})}},
    weapons:{root:new Scene(),vmFlash:{intensity:0}},enemies:{list:[]},
    signal:{round,allies:[],deaths:0,field:{root:new Scene(),shields:[],letters:[],
      glow:{opacity:1,color:{getHex:()=>0}}}},
    map:{drums:[]},grenades:{list:[],clouds:[]}};
  const record=(time,home,away,shot=false,final=false)=>{
    g.time=time;
    Object.assign(round.held,{home,away});
    if(shot) tape.captureShot(time,camera);
    tape.record(g,final);
  };
  const marks=()=>tape.events.filter(e=>e.kind==='objective').map(e=>[e.time,e.key]);
  tape.start(g);
  record(0,0,0);
  record(.05,.98,0);
  const slot=tape.at(1).score;
  record(.06,1,0,true);
  assert.equal(tape.at(1).score,slot);
  assert.equal(tape.count,2);
  record(.10,2,0);
  record(.15,2,1);
  record(.20,2,2);
  record(.21,2,2,true);
  record(.30,2,3);
  record(.35,2,4);
  record(.40,4,4);
  record(.45,5,4);
  record(.50,5,5);
  record(.55,6,5);
  record(.60,6,5,false,true);
  assert.deepEqual(marks(),[[.06,'review.homeLead'],[.2,'review.awayTie'],[.3,'review.awayPass'],
    [.4,'review.homeTie'],[.45,'review.homePass'],[.5,'review.awayTie'],[.55,'review.homeLead']]);
  for(const [time] of marks()) {
    const {a}=tape.sample(time,[]);
    assert.equal(a.time,time);
    assert.ok(a.pinned);
  }
  const {a}=tape.sample(.2,[]);
  assert.equal(a.score.home,2);
  assert.equal(a.score.away,2);
  assert.equal(tape.recording,false);

  tape.start(g);
  record(0,0,0);
  record(.05,0,1);
  round.overtime=true;
  record(.10,1,1);
  Object.assign(round,{owner:'away',streak:.95});
  record(.15,1,1);
  round.occupy(true,true);
  record(.20,1,1);
  Object.assign(round,{owner:'away',streak:1.3});
  record(.25,1,1);
  round.occupy(false,false);
  record(.30,1,1);
  round.winner='draw';
  record(.31,1,1,false,true);
  assert.deepEqual(marks(),[[.05,'review.awayLead'],[.10,'signal.overtime'],
    [.30,'review.awayReset'],[.31,'signal.draw']]);
  assert.equal(tape.events.find(e=>e.key==='review.awayReset').held,'1.30');

  // The same team still holds the ring at both 20 Hz samples, but a
  // defender crossed it after the first second and before the next frame.
  tape.start(g);
  Object.assign(round,{winner:null,owner:'home',streak:.995,elapsed:122,interruption:null});
  record(0,1,1);
  round.advance(.006,true,false,true);
  round.advance(.002,true,true,true);
  round.advance(.002,true,false,true);
  record(.01,1,1);
  record(.05,1,1);
  record(.10,1,1,false,true);
  assert.deepEqual(marks(),[[.01,'review.homeReset']]);
  assert.equal(tape.events.find(e=>e.key==='review.homeReset').held,'1.00');
  const reset=tape.sample(.01,[]).a;
  assert.ok(reset.pinned && reset.time===.01 && reset.score.owner==='home' && !reset.score.tenths);
});

test('the strongest exchange survives repeated wraps without pinning the whole match',()=>{
  const tape=new ReplayTape(), hero=new Scene(), camera=new Scene();
  const g={camera,weapons:{root:new Scene(),vmFlash:{intensity:0},scopeK:0},
    signalMode:true,signal:{round:new SignalRound(),deaths:0,allies:[],field:{shields:[],letters:[],glow:{opacity:1,color:{getHex:()=>0}},root:new Scene()}},
    player:{alive:true,body:{height:1.8},avatar:{update:()=>({root:hero})},health:100},
    enemies:{list:[]},manifest:{group:new Scene()},map:{drums:[]},grenades:{clouds:[],list:[]}};
  g.manifest.group.visible=false;
  const run=(seconds,events)=>{
    g.signal.deaths=0;
    tape.start(g);
    for(let i=0;i<=seconds*20;i++) {
      const time=g.time=i/20;
      camera.position.x=time;
      g.grenades.clouds=i===340 ? [{x:17,cy:1,z:-2,r:3,age:1}] : [];
      for(const [kind,value] of events[time]||[]) {
        if(kind==='hurt') g.signal.deaths++;
        tape.event(time,kind,{value,hp:0});
        tape.sound(time,'shot',camera.position,true,'m4');
        tape.surface(time,'decals',[{time}],64);
      }
      tape.record(g,i===seconds*20);
    }
  };
  run(100,{2:[['hit',80]],4:[['hit',60]],15:[['kill',40]],17:[['kill',60]],
    29:[['hit',120],['kill',5]],30:[['hurt',100]],33:[['kill',90]],89:[['hit',1]]});
  const clip=tape.highlight;
  assert.equal(tape.duration,12);
  assert.equal(clip.kills,2);
  assert.equal(clip.damage,100);
  assert.deepEqual(clip.events.map(e=>e.time),[15,17]);
  assert.deepEqual(clip.sounds.map(e=>e.x),[15,17]);
  assert.deepEqual(clip.surfaces.decals.map(e=>e.time),[2,4,15,17]);
  assert.ok(clip.count<160 && clip.duration<=7.75);
  assert.ok(tape.frames.length<=243);
  const clone=camera.clone();
  const {a}=clip.sample(17-clip.startTime,[clone]);
  assert.equal(a.clouds[0].x,17);
  assert.equal(clone.position.x,17);
  assert.equal(camera.position.x,100);
  assert.equal(tape.events[0].time,89);
  run(15,{4:[['kill',60]]});
  assert.equal(tape.highlight,null,'the ending already shows this hit');
  run(36,{6:[['hit',30]],25:[['kill',80]]});
  assert.equal(tape.highlight.first,6,'a kill in the ending cannot displace an older exchange');
  assert.equal(tape.candidate,null);
  run(38,{6:[['hit',30]],25:[['kill',80]]});
  assert.equal(tape.highlight.first,25);
  run(24,{3:[['hurt',50]],8:[['line',0]]});
  assert.equal(tape.highlight,null,'incoming damage and missed shots are not highlights');
  run(42,{.25:[['kill',10]],14:[['kill',40]],32:[['hit',10]]});
  assert.equal(tape.highlight.first,14);
  assert.equal(tape.highlight.damage,40);
  tape.clear(true);
  assert.equal(tape.highlight,null);
  assert.equal(tape.frames.length,0);
  assert.equal(tape.exchanges.length,0);
});

test('rapid shots retain the trigger camera, nominal clip length and respawn cuts',()=>{
  const tape=new ReplayTape(),hero=new Scene(),camera=new PerspectiveCamera(82,16/9);
  const g={camera,time:0,manifest:{group:new Scene()},player:{alive:true,health:100,
    body:{height:1.8},avatar:{update:()=>({root:hero})}},
    signalMode:true,signal:{allies:[],deaths:0,round:new SignalRound(),
      field:{root:new Scene(),shields:[],letters:[],glow:{opacity:1,color:{getHex:()=>0}}}},
    weapons:{root:new Scene(),vmFlash:{intensity:0}},enemies:{list:[]},
    map:{drums:[]},grenades:{list:[],clouds:[]}};
  tape.start(g);
  const clone=camera.clone();
  for(let i=0;i<=4800;i++) {
    const time=g.time=i/200;
    if(i===3790) g.player.alive=false;
    if(i===3840) { g.player.alive=true;g.signal.deaths++;camera.position.x=9; }
    camera.rotation.y=0;
    if(g.player.alive && (i%17===6 || i===3841)) {
      const angle=Math.sin(i);
      camera.fov=60+i%15;
      camera.rotation.y=angle;
      tape.captureShot(time,camera);
      tape.event(time,'hit',{value:1,angle,fov:camera.fov});
      camera.fov=85;
      camera.rotation.y+=.09;
    }
    tape.record(g,i===4800);
  }
  assert.ok(tape.frames.length<=243);
  assert.equal(tape.duration,12);
  assert.equal(tape.sample(19.195-tape.startTime,[clone]).a.alive,false);
  assert.equal(clone.position.x,0);
  assert.equal(tape.sample(19.2-tape.startTime,[clone]).a.life,1);
  assert.equal(clone.position.x,9);
  assert.ok(tape.highlight);
  for(const track of [tape,tape.highlight]) {
    let n=0;
    for(const hit of track.events) {
      if(hit.time<track.startTime) continue;
      const {a}=track.sample(hit.time-track.startTime,[clone]);
      assert.equal(a.time,hit.time);
      assert.equal(a.fov,hit.fov);
      assert.ok(Math.abs(clone.rotation.y-hit.angle)<1e-6);
      n++;
    }
    assert.ok(n>30);
  }
});

function poseBytes(tape) {
  const work=Object.values(tape.poses).reduce((n,v)=>n+(v.byteLength||0),0);
  return tape.frames.reduce((n,f)=>n+f.data.byteLength+(f.indices?.byteLength||0),work);
}

test('between-frame reactions start at contact, survive a pinned shot and stay out of the next life',()=>{
  const hero=new Scene(), rig={root:hero,hips:new Object3D(),spine:new Object3D(),head:new Object3D(),
    arms:new Object3D(),gait:{legs:[0,1].map(()=>({upper:new Object3D(),lower:new Object3D(),boot:new Object3D()}))}};
  hero.add(rig.hips,rig.spine,rig.head,rig.arms);
  for(const leg of rig.gait.legs) hero.add(leg.upper,leg.lower,leg.boot);
  const tape=new ReplayTape(),player={alive:true,health:100,body:{height:1.8,radius:.36},
    avatar:{rig,update:()=>rig},hitPose:new HitPose()};
  const g={camera:new PerspectiveCamera(),weapons:{root:new Scene(),scopeK:0},
    player,signal:{allies:[]},enemies:{list:[]},manifest:{group:new Scene()},map:{drums:[]},
    grenades:{clouds:[],list:[]}};
  tape.start(g);
  const nodes=tape.nodes.map(o=>o.clone(false)),copy=nodes[tape.nodes.indexOf(rig.spine)];
  function record(t,roll) {
    g.time=t;
    rig.spine.rotation.z=roll;rig.hips.position.y=-.3*roll;
    tape.record(g);
  }
  record(0,0);
  player.hitPose.strike(.012,25,1,0);
  record(.012,0);record(.032,-.05);record(.05,-.08);
  const original=tape.at(1).hits;
  tape.captureShot(.061,g.camera);record(.061,-.1);
  assert.equal(tape.count,2);
  assert.equal(original.size,1);
  const hips=nodes[tape.nodes.indexOf(rig.hips)];
  for(const [t,roll] of [[.032,-.05],[.012,0],[.061,-.1],[.005,0],[.022,-.025],[.05,-.08]]) {
    tape.sample(t,nodes);
    assert.ok(Math.abs(copy.rotation.z-roll)<1e-6);
    assert.ok(Math.abs(hips.position.y+.3*roll)<1e-6);
  }
  record(.086,-.08);
  player.alive=false;record(.10,.7);
  tape.sample(.09,nodes);
  assert.ok(Math.abs(copy.rotation.z+.1)<1e-6);
  player.alive=true;player.hitPose.reset();record(.12,0);
  tape.sample(.12,nodes);
  assert.ok(Math.abs(copy.rotation.z)<1e-6);
  tape.clear(true);
  assert.equal(tape.hitSamples.slots.length,0);
});

test('replay seeks restore unchanged joints, dense motion and exact Float32 orientations',()=>{
  const tape=new ReplayTape(),camera=new Scene(),rig=new Scene(),hero=new Scene();
  const g={camera,weapons:{root:rig,scopeK:0,vmFlash:{intensity:0}},
    player:{alive:true,health:100,body:{height:1.8},avatar:{update:()=>({root:hero})}},
    signal:{allies:[]},enemies:{list:[]},manifest:{group:new Scene()},map:{drums:[]},
    grenades:{clouds:[],list:[]}};
  for(let i=0;i<80;i++) rig.add(new Scene());
  const joint=rig.children[0];
  joint.position.set(1,2,3);
  tape.start(g);
  const copies=tape.nodes.map(o=>o.clone(false)),copy=copies[tape.nodes.indexOf(joint)];
  for(let i=0;i<=500;i++) {
    g.time=i/20;
    if(i===270) {
      for(const part of rig.children) {
        part.position.set(1.5,2.5,2.75);
        part.quaternion.set(.5,.5,.5,.5);
        part.scale.set(2,3,4);
      }
    } else if(i===271) {
      for(const part of rig.children) {
        part.position.set(0,0,0);
        part.quaternion.identity();
        part.scale.setScalar(1);
      }
      joint.position.set(1,2,3);
    }
    joint.visible=i!==360;
    if(i===480) joint.rotation.x=-.62;
    if(i===481) joint.rotation.x=0;
    tape.record(g);
  }
  assert.ok(poseBytes(tape)<tape.count*tape.nodes.length*11*4*.1);
  const rotation=new Quaternion().setFromAxisAngle(new Vector3(1,0,0),-.62);
  const exact=new Quaternion().fromArray(new Float32Array(rotation.toArray()));
  const expected=new Quaternion().slerpQuaternions(exact,new Quaternion(),0);
  for(const seconds of [24,13.5,18,13,24,25,13.5,25,18,13]) {
    tape.sample(seconds-tape.startTime,copies);
    assert.equal(copy.visible,seconds!==18);
    if(!copy.visible) continue;
    const dense=seconds===13.5;
    assert.deepEqual(copy.position.toArray(),dense?[1.5,2.5,2.75]:[1,2,3]);
    assert.deepEqual(copy.scale.toArray(),dense?[2,3,4]:[1,1,1]);
    assert.deepEqual(copy.quaternion.toArray(),dense?[.5,.5,.5,.5]:seconds===24?expected.toArray():[0,0,0,1]);
  }
  tape.sample(13.525-tape.startTime,copies);
  assert.ok(copy.position.distanceTo(new Vector3(1.25,2.25,2.875))<1e-8);
  // Reuse the ring with a new base, overwriting the dense frame with a sparse one.
  joint.position.x=7;
  tape.start(g);
  for(let i=0;i<=30;i++) { g.time=i/20;tape.record(g); }
  tape.sample(27/20,copies);
  assert.equal(copy.position.x,7);
  tape.clear(true);
  assert.equal(tape.poses,null);
  assert.equal(tape.frames.length,0);
});

test('replay buffer wraps at twelve seconds, interpolates a pose and cuts respawns', () => {
  const tape=new ReplayTape(), camera=new Scene(), gear=new Scene(), actor=new Scene(), marker=new Scene();
  const hero=new Scene();
  const g={camera,weapons:{root:gear,scopeK:0,vmFlash:{intensity:0}},
    player:{alive:true,health:100,body:{height:1.8},avatar:{update:()=>({root:hero})}},
    signal:{allies:[]},enemies:{list:[{group:actor}]},manifest:{group:marker},map:{drums:[]},
    grenades:{clouds:[],list:[]},time:0};
  const clones=[camera,gear,actor,marker,hero].map(o=>o.clone());
  tape.start(g);
  for(let i=0;i<=480;i++) {
    g.time=i/20;
    actor.position.x=i/20;
    actor.rotation.y=i/20;
    tape.event(g.time,'hit',{name:'Test'});
    tape.sound(g.time,'step',actor.position,false,'wood',1);
    tape.record(g);
  }
  const bytes=poseBytes(tape);
  assert.equal(tape.duration,12);
  assert.equal(tape.startTime,12);
  assert.ok(tape.events.length<=252);
  assert.ok(tape.sounds.length<=252 && tape.sounds.at(-1).x===24);
  assert.ok(bytes<54000);
  assert.equal(tape.hero,hero);
  assert.equal(tape.at(0).height,1.8);
  tape.sample(.125,clones);
  assert.ok(Math.abs(clones[2].position.x-12.125)<1e-5);
  assert.ok(Math.abs(new Vector3(0,0,1).applyQuaternion(clones[2].quaternion).x-Math.sin(12.125))<1e-5);
  assert.equal(actor.position.x,24);
  actor.position.x=-40;
  g.time=24.05; tape.record(g);
  tape.sample(11.975,clones);
  assert.equal(clones[2].position.x,24);
  tape.sample(12,clones);
  assert.equal(clones[2].position.x,-40);
  actor.visible=false;
  tape.record(g,true);
  tape.sample(12,clones);
  assert.equal(clones[2].visible,false);
  g.time=90; tape.record(g);
  assert.equal(tape.end,24.05);
  tape.start(g);
  assert.equal(tape.duration,0);
  assert.equal(tape.events.length,0);
  assert.equal(tape.sounds.length,0);
  assert.equal(poseBytes(tape),bytes);
});

test('world actions split only the moving triangles and keep neighbours on the merged model',async()=>{
  const THREE=await import('three'),GK=geometryKit(THREE);
  const body={g:new THREE.BoxGeometry(1,1,1)};
  const pieces=[{g:new CylinderGeometry(.02,.02,.08,8)},{g:new THREE.BoxGeometry().toNonIndexed()}];
  const whole=GK.merge([body,...pieces]),ranges=actionRanges(whole,pieces);
  const parts={id:'m4',boltTravel:.035};
  const a=new Mesh(whole),b=new Mesh(whole);
  for(const gun of [a,b]) attachAction(gun,ranges,parts);
  for(const key of Object.keys(whole.attributes)) {
    assert.equal(ranges.moving.attributes[key],whole.attributes[key]);
    assert.equal(ranges.body.attributes[key],whole.attributes[key]);
  }
  assert.equal(ranges.body.drawRange.count,body.g.index.count);
  assert.equal(ranges.moving.drawRange.start,ranges.body.drawRange.count);
  assert.equal(ranges.moving.drawRange.start+ranges.moving.drawRange.count,whole.attributes.position.count);
  const actor={rig:{gun:a,support:{parts}},mag:2};
  for(const age of [0,.012,.03,.06,.2]) {
    fieldAction(actor,age,0,2.1);
    assert.equal(a.bolt.visible,age<.0625);
    assert.equal(a.geometry,age<.0625 ? ranges.body : whole);
    assert.equal(b.geometry,whole);
    assert.ok(!b.bolt.visible);
  }
  actor.mag=0;
  fieldAction(actor,1,.7,2.1);
  assert.equal(a.bolt.position.z,parts.boltTravel);
  fieldAction(actor,2,.83,2.1);
  assert.ok(!a.bolt.visible);
  assert.equal(a.geometry,whole);
  assert.equal(whole.drawRange.count,Infinity);
});

test('two open poses can be successive shots or a locked slide',()=>{
  for(const travel of [.035,.042,.065]) {
    assert.equal(slideAt(travel,travel,travel,.079,true),0);
    assert.equal(slideAt(travel,travel,travel,.079),travel);
    assert.equal(slideAt(travel,0,travel,.039,true),0);
    assert.equal(slideAt(travel,travel,0,.03125),travel/2);
  }
  for(const id of ['m4','pistol']) {
    assert.equal(reloadClock(id,.78,2,false),-1);
    assert.equal(actionTravel(id,reloadClock(id,.78,2,true)),1);
    assert.equal(actionTravel(id,reloadClock(id,.82,2,true)),0);
  }
  assert.equal(actionTravel('ak',.4),0);
  assert.equal(actionTravel('ak',.5),1);
  assert.equal(actionTravel('ak',.6),0);
});

test('field sleeves pivot at the elbow and hold the bolt through a complete cycle',()=>{
  const upper=new Object3D(),lower=new Object3D(),gun=new Object3D(),bolt=new Object3D();
  const shoulder=new Vector3(.192,0,.059),elbow=new Vector3(.259,-.25,-.048);
  const glove=new Vector3(.044,-.096,-.281),knob=new Vector3(.066,-.01,.045);
  gun.add(bolt);
  gun.position.set(.07,-.02,-.36);
  gun.scale.setScalar(.95);
  const parts={id:'sniper',boltTravel:.05};
  for(let frame=0;frame<=240;frame++) {
    const time=frame/240;
    poseAction(bolt,parts,actionTravel('sniper',time),time);
    const reach=handleReach(time);
    solveBoltArm(upper,lower,bolt,reach);
    assert.ok(upper.localToWorld(shoulder.clone()).distanceTo(shoulder)<1e-9);
    assert.ok(upper.localToWorld(elbow.clone()).distanceTo(lower.localToWorld(elbow.clone()))<1e-9);
    const palm=lower.localToWorld(glove.clone());
    if(!reach) assert.ok(palm.distanceTo(glove)<1e-9);
    if(time>=.3 && time<=.8) assert.ok(palm.distanceTo(bolt.localToWorld(knob.clone()))<1e-9);
  }
});

test('a recorded release survives replacement of the final moving pose',()=>{
  const gun=new Object3D(),ready=new Object3D(),upper=new Object3D(),lower=new Object3D();
  gun.position.set(.07,-.02,-.36);
  gun.scale.setScalar(.95);
  gun.add(gun.bolt=new Object3D());
  const parts={id:'sniper',boltTravel:.05};
  const rig={gun,support:{parts},boltArm:{ready,upper,lower}};
  const nodes=[gun.bolt,ready,upper,lower],glove=new Vector3(.044,-.096,-.281);
  const actions=new ActionSamples(nodes,{player:{avatar:{}},weapons:{}},[{rig}]);
  const tick=(time,phase)=>{
    gun.bolt.phase=phase;
    actions.record(time,{});
  };
  tick(0,.85);
  const a={time:0,actions:actions.take()};
  tick(.04,.89);
  tick(.06,.91);
  const pinned=actions.take();
  tick(.08,.93);
  tick(.1,-1);
  const b={time:.12,actions:actions.take(pinned)};
  for(const time of [.11,.08,.055,.1,.02]) {
    replayAction(nodes,a,b,time);
    assert.equal(ready.visible,time>=.1);
    assert.equal(lower.visible,!ready.visible);
    if(!lower.visible) continue;
    const palm=lower.localToWorld(glove.clone());
    const reach=handleReach(.85+time);
    solveBoltArm(upper,lower,gun.bolt,reach);
    assert.ok(lower.localToWorld(glove.clone()).distanceTo(palm)<1e-9);
  }
  assert.equal([...pinned.values()][0].length,2);
});

test('the sniper hand holds the rotating handle, clicks at the new position and releases on return',()=>{
  const bolt=new Object3D(),gun=new Object3D(),hand=new Object3D();
  const rig={support:{gun}},parts={id:'sniper',boltTravel:.05};
  gun.add(gun.bolt=bolt);
  const grip=new Vector3(.003,-.13,.17),knob=new Vector3(.066,-.01,.045);
  const sounds=[],sound={boltAction:(pt,k,local)=>sounds.push({pt:pt.clone(),k,local})};
  const actor={cycleStage:0,game:{sound},alive:true};
  const neutral=new Quaternion();
  for(let frame=0;frame<=200;frame++) {
    const t=frame/200;
    actor.game.time=t;gun.position.x=t;gun.rotation.y=t;
    poseAction(bolt,parts,actionTravel(parts.id,t),t);
    handlePose(hand,grip,bolt,t);
    const target=knob.clone().applyQuaternion(bolt.quaternion).add(bolt.position);
    if(t>=.3 && t<=.8) {
      const held=grip.clone().applyQuaternion(hand.quaternion).add(hand.position);
      assert.ok(held.distanceTo(target)<1e-9);
    }
    if(t<.37 || t>=.74) assert.equal(bolt.position.z,0);
    if(t>=.5 && t<=.56) assert.equal(bolt.position.z,.05);
    const before=sounds.length;
    cycleSounds(actor,rig,t);
    if(sounds.length>before) {
      const cue=sounds.at(-1);
      assert.equal(cue.k,before);
      assert.equal(cue.local,false);
      assert.ok(cue.pt.distanceTo(gun.localToWorld(target))<1e-9);
    }
  }
  assert.equal(sounds.length,3);
  assert.equal(hand.position.length(),0);
  assert.ok(hand.quaternion.equals(neutral));
  assert.ok(bolt.quaternion.equals(neutral));
  actor.cycleStage=0;actor.alive=false;
  cycleSounds(actor,rig,1);
  assert.equal(sounds.length,3);
});

test('weapon merging follows shared indices and mirrored faces without expanding a part',async()=>{
  const THREE=await import('three');
  const kit=geometryKit(THREE);
  const shell=new THREE.BoxGeometry(.2,.3,.6);
  const original=shell.index.array.slice(),flat=shell.toNonIndexed();
  const mirrored=kit.mat(.13,.06,-.4,.25,-.3,.1,-1,1.4,.8);
  const trim=new THREE.IcosahedronGeometry(.25);
  const parts=g=>[{g,c:0x29497e},{g:trim},{g,m:mirrored,c:0xcaa535}];
  shell.toNonIndexed=()=>assert.fail('avoidable triangle buffer');
  for(const uvScale of [0,10]) {
    const actual=kit.merge(parts(shell),uvScale),expected=kit.merge(parts(flat),uvScale);
    assert.equal(actual.attributes.position.count,original.length*2+trim.attributes.position.count);
    for(const field of ['position','normal','uv','color'])
      assert.deepEqual(actual.attributes[field].array,expected.attributes[field].array,field);
    assert.deepEqual(actual.boundingSphere,expected.boundingSphere);
  }
  assert.deepEqual(shell.index.array,original);
});

test('narrow viewmodel FOV preserves horizontal framing', () => {
  const expression = html.match(/const viewmodelFov = (.*);/)[1];
  const fov = vm.runInNewContext(expression, { CFG: { vmFov: 58 }, DEG: Math.PI / 180 });
  assert.ok(Math.abs(fov(16 / 9) - 58) < 1e-10);
  const radians = Math.PI / 180;
  const horizontal = aspect => Math.tan(fov(aspect) * radians / 2) * aspect;
  assert.ok(Math.abs(horizontal(0.5) - horizontal(4 / 3)) < 1e-10);
});

test('preview framing contains a rotating model for wide and square thumbnails', () => {
  const code = html.slice(html.indexOf('function previewDistance('), html.indexOf('class Showcase {'));
  const distance = vm.runInNewContext(code + '; previewDistance;', { DEG: Math.PI / 180 });
  const aspect = 16 / 9, angle = Math.atan(0.17), sn = Math.sin(angle), cs = Math.cos(angle), tan = Math.tan(14 * Math.PI / 180);
  for (const [radius, halfY] of [[0.7, 0.18], [0.2, 0.25], [0.04, 0.08]]) {
    for (const crop of [1, aspect, 3]) {
      const d = distance(radius, halfY, aspect, crop);
      for (let i = 0; i < 72; i++) for (const y of [-halfY, halfY]) {
        const x = radius * Math.cos(i * Math.PI / 36), z = radius * Math.sin(i * Math.PI / 36), depth = d - y * sn - z * cs;
        assert.ok(Math.abs(x / depth / (tan * Math.min(aspect, crop))) < 1);
        assert.ok(Math.abs((y * cs - z * sn) / depth / (tan * Math.min(1, aspect / crop))) < 1);
      }
    }
  }
});
