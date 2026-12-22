import * as T from 'three';
import { smokeBlocks } from './smoke.js';
import { SUPPLY_COLORS } from './supplies.js';

// The largest classic wave has 11 patrols and 6 guards. Each actor
// drops at most one case, and the field is cleared between waves.
const CAPACITY=17;
const up=new T.Vector3(0,1,0);

function caseGeometry(kit,kind,low=false) {
  const pieces=[], trim=SUPPLY_COLORS[kind], rubber=0x161c23, metal=0x99a5ae;
  const add=(geo,c,x,y,z,rx=0,ry=0,rz=0)=>pieces.push({g:geo,c,m:kit.mat(x,y,z,rx,ry,rz)});
  const box=(w,h,d,...args)=>add(kit.box(w,h,d),...args);
  const handle=(y,d)=>{
    for(const sign of [-1,1]) box(.024,.052,.026,metal,sign*.084,y+.025,d);
    if(low) box(.196,.035,.034,rubber,0,y+.052,d);
    else add(kit.cylX(.019,.196,8),rubber,0,y+.052,d);
  };
  if(kind==='ammo') {
    // Stamped ammunition tin, wraparound lid and brass cartridges.
    box(.46,.276,.28,0x586144,0,.138,0);
    if(!low) box(.472,.028,.292,rubber,0,.262,0);
    box(.49,.057,.306,0x737c59,0,.298,0);
    box(.494,.024,.31,trim,0,.296,0);
    handle(.325,0);
    for(const side of [-1,1]) {
      box(.035,.142,.088,metal,.238*side,.245,0);
      if(low) continue;
      box(.041,.044,.106,rubber,.238*side,.24,0);
      for(const x of [-.164,.164]) box(.018,.167,.014,0x3c4633,x,.129,.14*side);
      for(const x of [-.046,0,.046]) {
        box(.029,.087,.012,trim,x,.12,.143*side);
        add(kit.cylY(.002,.015,.044,6),0xffd88a,x,.184,.144*side);
      }
    }
  } else if(kind==='cash') {
    // Low hard case with protected corners, clamps and a folding handle.
    box(.53,.164,.348,0x435561,0,.082,0);
    if(!low) box(.54,.024,.36,rubber,0,.096,0);
    box(.543,.013,.363,trim,0,.118,0);
    for(const side of [-1,1]) {
      box(.04,.009,.345,trim,.121*side,.168,0);
      if(!low) {
        box(.06,.062,.018,metal,.121*side,.094,.183);
        for(const z of [-.144,.144]) box(.065,.176,.077,0x273139,.24*side,.088,z);
      }
      box(.023,.027,.064,metal,.091*side,.081,.195);
    }
    box(.204,.036,.03,rubber,0,.081,.226);
    if(!low) {
      box(.101,.013,.075,0xc4d5c3,0,.17,0);
      box(.018,.014,.077,0x345845,0,.171,0);
    }
  } else {
    // Soft-sided plate carrier bag with webbing and two front pouches.
    box(.438,.293,.263,0x344c65,0,.147,0);
    box(.451,.058,.278,0x56718a,0,.272,0);
    handle(.298,0);
    for(const side of [-1,1]) {
      box(.079,.203,.224,0x425a70,side*.235,.117,0);
      box(.144,.143,.07,0x506c85,side*.092,.091,.154);
      if(low) continue;
      box(.082,.036,.228,trim,side*.236,.192,0);
      box(.148,.054,.078,0x7790a2,side*.092,.147,.154);
      box(.039,.174,.021,rubber,side*.092,.105,.19);
      box(.044,.039,.024,metal,side*.092,.113,.194);
      box(.037,.011,.269,rubber,side*.147,.303,0);
      box(.037,.249,.017,0x223244,side*.147,.159,-.137);
    }
    box(.454,.031,.284,trim,0,.243,0);
  }
  return kit.merge(pieces);
}

// Choose an actual contact plane, including when a drop is on a ramp.
// The marker remains upright. Only the case and contact shadow tilt.
function landing(world,x,y,z,yaw) {
  const floor=world.groundAt(x,z,.012,y+.6), col=world._gcol;
  const n=new T.Vector3(0,1,0);
  let h=Math.max(0,floor);
  if(col?.kind===1) {
    const axis=col.axis===0?'x':'z';
    const span=col.axis===0?col.maxX-col.minX:col.maxZ-col.minZ;
    n[axis]=-col.dir*(col.yHigh-col.yLow)/span;
    n.normalize();
    h=world.hAt(col,x,z);
  }
  const tilt=new T.Quaternion().setFromUnitVectors(up,n);
  const pose=new T.Matrix4().makeRotationFromQuaternion(tilt)
    .multiply(new T.Matrix4().makeRotationY(yaw)).setPosition(x,h+.003,z);
  return {x,y:h,z,yaw,pose};
}

// A campaign checkpoint only needs the settled position and the original
// roll. Rebuild the transform from current terrain, never from saved matrices.
// An old or damaged list must not make the rest of the mission unplayable.
export function checkpointSupplies(stage,map) {
  const records=stage?.supplies, items=[];
  if(!Array.isArray(records) || records.length>stage.cleared.length) return items;
  const {world,bounds}=map;
  for(const entry of records) {
    if(!entry) continue;
    const {type,cash,x,y,z,yaw}=entry;
    if(typeof type!=='string' || !Object.hasOwn(SUPPLY_COLORS,type) ||
       !Number.isInteger(cash) || cash<150 || cash>400 || cash%25 ||
       ![x,y,z,yaw].every(Number.isFinite) || yaw<0 || yaw>=2*Math.PI ||
       x<=bounds.minX || x>=bounds.maxX || z<=bounds.minZ || z>=bounds.maxZ) continue;
    const placement=landing(world,x,y,z,yaw);
    if(!world._gcol || Math.abs(placement.y-y)>.04 || !world.bodyFree(x,placement.y,z,.0001,.36)) continue;
    items.push({type,cash,...placement});
  }
  return items;
}

// A single floor probe can leave half a case hanging off a ledge or
// embedded in the start of a slope. Check the rotated footprint once,
// at drop time. Never move it through cover or to another floor.
function supported(world,item,point) {
  for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) {
    if(!i && !j) continue;
    point.set(i*.28,0,j*.20).applyMatrix4(item.pose);
    const {x,y,z}=point;
    const floor=world.groundAt(x,z,.0001,y+.55);
    if(Math.abs(floor-y)>.012 || !world.bodyFree(x,y,z,.0001,.36)) return false;
  }
  return true;
}

export function supportPose(world,x,y,z,yaw) {
  const start=landing(world,x,y,z,yaw), point=new T.Vector3();
  if(supported(world,start,point)) return start;
  let best=start, score=Infinity;
  for(const step of [.18,.36]) {
    for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) {
      if(!i && !j) continue;
      const next=landing(world,x+i*step,start.y,z+j*step,yaw);
      const dy=Math.abs(next.y-start.y), cost=Math.hypot(i*step,j*step)+dy;
      if(cost>=score || dy>.25 || !supported(world,next,point)) continue;
      if(!world.lineClear(x,start.y+.26,z,next.x,next.y+.26,next.z)) continue;
      best=next;score=cost;
    }
    if(score<=.36) break;
  }
  return best;
}

function batch(root,geometry,material) {
  const mesh=new T.InstancedMesh(geometry,material,CAPACITY);
  mesh.count=0;
  mesh.visible=false;
  root.add(mesh);
  return mesh;
}

function publish(mesh) {
  mesh.visible=mesh.count>0;
  if(!mesh.visible) return;
  mesh.instanceMatrix.needsUpdate=true;
  if(mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
  mesh.boundingSphere=null;
}

// Live play and a replay share only immutable assets. Their instance
// transforms, counts and visibility belong to separate scenes.
export function supplyAssets(game,kit,icons) {
  const shapes={};
  for(const kind of Object.keys(icons)) {
    const map=game.tex.tex(icons[kind],{aniso:false});
    const badge=new T.MeshBasicMaterial({map,alphaTest:.45,toneMapped:false,fog:false});
    shapes[kind]={full:caseGeometry(kit,kind),simple:caseGeometry(kit,kind,true),badge};
  }
  const body=new T.MeshStandardMaterial({vertexColors:true,roughness:.69,metalness:.18});
  const plate=new T.PlaneGeometry(1,1);
  const shade=new T.MeshBasicMaterial({map:game.shared.contact,color:0x04080c,transparent:true,opacity:.72,depthWrite:false});
  const shadow=new T.PlaneGeometry(.88,.64).rotateX(-Math.PI/2).translate(0,.009,0);
  const light=new T.MeshBasicMaterial({map:game.shared.shaftTex,transparent:true,opacity:.27,
    blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,fog:false});
  light.forceSinglePass=true;
  const beam=new T.CylinderGeometry(.27,.09,1.82,12,1,true).rotateX(Math.PI).translate(0,.97,0);
  return {shapes,body,plate,shade,shadow,light,beam};
}

export class SupplyCases {
  constructor(scene,assets) {
    this.assets=assets;
    const root=new T.Group();
    root.name='Field supplies';
    scene.add(root);
    this.cases={};this.icons={};this.shapes=[];
    for(const [kind,{full,simple,badge}] of Object.entries(assets.shapes)) {
      const mesh=this.cases[kind]=batch(root,full,assets.body);
      this.shapes.push({mesh,full,simple});
      const icon=this.icons[kind]=batch(root,assets.plate,badge);
      icon.instanceMatrix.setUsage(T.DynamicDrawUsage);
      icon.frustumCulled=false;
    }
    this.shadow=batch(root,assets.shadow,assets.shade);
    this.beam=batch(root,assets.beam,assets.light);
    // Render translucent smoke over the shaft, even with widely separated drops.
    this.beam.renderOrder=-1;
    this.beam.setColorAt(0,new T.Color());
    this.temp=new T.Object3D();
    this.dir=new T.Vector3();
    this.color=new T.Color();
    this.solids=[...Object.values(this.cases),this.shadow,this.beam];
    this.labels=Object.values(this.icons);
  }

  sync(items) {
    for(const mesh of this.solids) mesh.count=0;
    for(const mesh of this.labels) { mesh.count=0;mesh.visible=false; }
    for(const item of items) {
      const {pose,type,x,y,z}=item, body=this.cases[type];
      body.setMatrixAt(body.count++,pose);
      this.shadow.setMatrixAt(this.shadow.count++,pose);
      this.beam.setColorAt(this.beam.count,this.color.set(SUPPLY_COLORS[type]));
      this.beam.setMatrixAt(this.beam.count++,this.temp.matrix.makeTranslation(x,y,z));
    }
    for(const mesh of this.solids) publish(mesh);
  }

  setLowDetail(low) {
    for(const {mesh,full,simple} of this.shapes) {
      mesh.geometry=low?simple:full;
      mesh.boundingSphere=null;
    }
  }

  dispose() {
    for(const mesh of this.solids) mesh.dispose();
    for(const mesh of this.labels) mesh.dispose();
  }

  faceCamera(game,items,camera=game.camera,clouds=game.grenades.clouds,
      aimed=game.weapons.isScoped || game.weapons.ads>=.1,world=game.world) {
    if(!items.length) return;
    for(const mesh of this.labels) mesh.count=0;
    const p=camera.position;
    const t=this.temp, f=camera.getWorldDirection(this.dir);
    t.quaternion.copy(camera.quaternion);
    const zoom=camera.projectionMatrix.elements[5];
    this.beam.visible=!aimed;
    if(this.beam.visible) for(const item of items) {
      const {x,y,z,type}=item;
      const dx=x-p.x, dy=y+.82-p.y, dz=z-p.z;
      const depth=dx*f.x+dy*f.y+dz*f.z;
      if(depth<1 || depth>38) continue;
      // Keep a clear central sight line, including the edge of the icon.
      const halfHeight=depth/zoom;
      if(dx*dx+dy*dy+dz*dz-depth*depth<(.1*halfHeight)**2) continue;
      if(!world.lineClear(p.x,p.y,p.z,x,y+.32,z) ||
         clouds?.length && smokeBlocks(clouds,p.x,p.y,p.z,x,y+.32,z)) continue;
      const icon=this.icons[type];
      t.position.set(x,y+.82,z);
      t.scale.setScalar(Math.min(.74,.068*halfHeight));
      t.updateMatrix();
      icon.setMatrixAt(icon.count++,t.matrix);
    }
    for(const mesh of this.labels) publish(mesh);
  }
}
