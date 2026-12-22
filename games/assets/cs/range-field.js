import * as T from 'three';
import { RANGE, rangeSpawn } from './range-rules.js';

// The scoring boundaries and the painted rings share the same dimensions.
// The lit face also changes silhouette, so it can be read without color.
function face(tex,active) {
  const canvas=tex.canvas(256,256), ctx=canvas.getContext('2d');
  ctx.translate(128,128);
  const disk=(r,color)=>{
    ctx.fillStyle=color;
    ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();
  };
  disk(182,active?'#fff9cf':'#8195a4');
  disk(119,active?'#ffae29':'#3f5363');
  disk(104,active?'#1b2131':'#162636');
  disk(87,active?'#fff9de':'#596d77');
  disk(79,active?'#242639':'#213243');
  disk(58,active?'#191828':'#172631');
  disk(128*RANGE.bull/RANGE.radius,active?'#ff9330':'#455664');
  disk(22,active?'#fffbe3':'#263643');
  for(let i=0;i<4;i++) {
    ctx.fillStyle=active?'#fff9cd':'#677889';
    ctx.fillRect(-3,52,6,18);
    ctx.rotate(Math.PI/2);
  }
  return new T.MeshBasicMaterial({map:tex.tex(canvas),toneMapped:false,fog:!active});
}

function brackets(tex) {
  const canvas=tex.canvas(256,256), ctx=canvas.getContext('2d');
  ctx.translate(128,128);
  for(let i=0;i<4;i++) {
    ctx.beginPath();
    ctx.moveTo(-42,-119);ctx.lineTo(0,-103);ctx.lineTo(42,-119);
    ctx.lineTo(42,-104);ctx.lineTo(0,-88);ctx.lineTo(-42,-104);ctx.closePath();
    ctx.lineWidth=6;ctx.strokeStyle='#1b2430';ctx.stroke();
    ctx.fillStyle='#ffc343';ctx.fill();
    ctx.rotate(Math.PI/2);
  }
  return new T.MeshBasicMaterial({map:tex.tex(canvas),toneMapped:false,fog:false,alphaTest:.45});
}

export class RangeField {
  constructor(game) {
    const root=this.root=new T.Group();
    root.name='Firing line';
    const steel=game.shared.darkSteel, box=new T.BoxGeometry();
    const stands=this.stands=new T.InstancedMesh(box,steel,64);
    stands.receiveShadow=true;
    const paint=new T.MeshBasicMaterial({color:0xffb344,toneMapped:false});
    const markings=this.markings=new T.InstancedMesh(box,paint,48);
    const shell=new T.CylinderGeometry(RANGE.radius,RANGE.radius,.095,64);
    shell.rotateX(Math.PI/2);
    const plate=new T.CircleGeometry(RANGE.radius,64);
    const lit=face(game.tex,true), dark=face(game.tex,false);
    const crown=new T.PlaneGeometry(1.74,1.74), trim=brackets(game.tex);
    const mark=new T.RingGeometry(.042,.08,16);
    const chip=new T.MeshBasicMaterial({color:0xfff3bd,toneMapped:false});
    const foot=new T.PlaneGeometry(3.05,1.2);
    foot.rotateX(-Math.PI/2);
    const shade=new T.MeshBasicMaterial({map:game.shared.contact,color:0x05101c,transparent:true,
      opacity:.8,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
    root.add(stands,markings);
    this.solids=[stands];
    this.caster=new T.Raycaster();
    this.contacts=[];
    this.units=Array.from({length:5},()=>{
      const cart=new T.Group(),shadow=new T.Mesh(foot,shade);
      const stem=new T.Mesh(box,steel), back=new T.Mesh(shell,steel);
      const on=new T.Mesh(plate,lit),off=new T.Mesh(plate,dark);
      const guide=new T.Mesh(crown,trim),spot=new T.Mesh(mark,chip);
      back.position.z=-.049;
      guide.position.z=.003;
      cart.add(stem,back,on,off,guide,spot);
      this.solids.push(stem,back);
      root.add(cart,shadow);
      return {cart,shadow,stem,on,off,guide,spot};
    });
    game.scene.add(root);
  }

  reset(site,round) {
    const {root,units,stands,markings}=this;
    const start=rangeSpawn(site);
    root.position.set(start.x,0,start.z);
    root.rotation.y=start.yaw;
    root.visible=true;
    const matrix=new T.Matrix4();
    stands.count=markings.count=0;
    const beam=(mesh,x,y,z,w,h,d)=>mesh.setMatrixAt(mesh.count++,matrix.makeScale(w,h,d).setPosition(x,y,z));
    for(const p of round.targets) {
      const unit=units[p.lane], x=p.base, z=-p.depth-.13;
      unit.stem.scale.set(.115,p.y-.32,.1);
      unit.stem.position.set(0,-p.y/2-.06,-.13);
      unit.shadow.position.set(x,.014,z);
      unit.until=0;
      beam(stands,x,.19,z,2.05,.19,.23);
      beam(markings,x,.215,z+.118,1.76,.034,.01);
      for(const side of [-1,1]) {
        const end=x+side*.91;
        beam(stands,end,.065,z,.35,.13,.72);
        beam(stands,end,.26,z,.17,.24,.3);
        beam(markings,end,.275,z,.18,.085,.31);
      }
    }
    for(const s of [-1,1]) {
      beam(markings,0,.009,s*RANGE.depth,2*RANGE.side,.01,.035);
      beam(markings,s*RANGE.side,.009,0,.035,.01,2*RANGE.depth);
    }
    for(let i=-6;i<=6;i++) beam(markings,i*.225,.009,-RANGE.depth+.09,.065,.01,.1);
    for(const mesh of [stands,markings]) {
      mesh.instanceMatrix.needsUpdate=true;
      mesh.computeBoundingSphere();
    }
    this.update(round);
  }

  // Raycast only the solid frame, not the illuminated markers, shadows or
  // painted firing line. Use the updated slide even before the next draw.
  hardware(x,y,z,vx,vy,vz,limit) {
    const {caster,contacts}=this;
    caster.ray.origin.set(x,y,z);
    caster.ray.direction.set(vx,vy,vz);
    caster.far=limit;
    contacts.length=0;
    this.root.updateWorldMatrix(true,true);
    caster.intersectObjects(this.solids,false,contacts);
    const first=contacts[0];
    if(!first || first.distance>=limit) return null;
    const normal=first.face.normal.clone().transformDirection(first.object.matrixWorld);
    return {t:first.distance,point:first.point,normal};
  }

  strike({lane,side,height},time) {
    const unit=this.units[lane];
    unit.spot.position.set(side,height,.01);
    unit.until=time+.38;
  }

  update(round) {
    for(const p of round.targets) {
      const u=this.units[p.lane],active=p.lane===round.active;
      u.cart.position.set(p.base+p.offset,p.y,-p.depth);
      u.on.visible=u.guide.visible=active;
      u.off.visible=!active;
      u.spot.visible=u.until>round.elapsed;
    }
  }
}
