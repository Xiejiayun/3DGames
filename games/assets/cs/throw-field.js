import * as T from 'three';
import { rangeSpawn } from './range-rules.js';
import { paintLine } from './range-field.js';
import { FlightTrace } from './replay-flight.js';

const gold=0xffba34,ice=0x8bf6ff;
const unlit=(color,params)=>new T.MeshBasicMaterial({color,fog:false,toneMapped:false,...params});

// The painted edge and the inner disc end exactly at the two scoring
// radii. Wide bands stay legible from the shallow angle of the line.
function targetFace(tex) {
  const canvas=tex.canvas(512,512), c=canvas.getContext('2d');
  c.translate(256,256);
  const disc=(r,color)=>{
    c.fillStyle=color;
    c.beginPath();c.arc(0,0,256*r,0,2*Math.PI);c.fill();
  };
  disc(1,'#fff4bd');
  disc(.967,'#ffab28');
  disc(.87,'#192538');
  disc(.78,'#384355');
  disc(.75,'#202c40');
  for(let i=0;i<24;i++) {
    c.fillStyle='#1a2838';
    c.fillRect(-5,-248,10,24);
    if(i%6===0) {
      c.fillStyle='#fff4bd';
      c.fillRect(-5,-214,10,76);
    }
    c.rotate(Math.PI/12);
  }
  disc(.4,'#fff8d6');
  disc(.345,'#ff9921');
  disc(.12,'#fff7de');
  return unlit(0xffffff,{map:tex.tex(canvas),alphaTest:.45,polygonOffset:true,polygonOffsetFactor:-1});
}

// At a crouched eye height a far circle can project to less than one
// row of pixels. Lift the luminous rim without widening the scoring area.
export function sizeLanding({pin,edge,marks},camera,height) {
  const pixel=2/(Math.max(1,height)*camera.projectionMatrix.elements[5]);
  const size=pixel*camera.position.distanceTo(pin.parent.position);
  edge.scale.y=T.MathUtils.clamp(size*2.15,.11,.45);
  edge.position.y=.015+edge.scale.y*.5;
  pin.scale.setScalar(T.MathUtils.clamp(size*13,1,2.55));
  for(const mark of marks) if(mark.visible)
    mark.scale.setScalar(T.MathUtils.clamp(pixel*camera.position.distanceTo(mark.position)*11,1,2));
}

// These are light projections, not solid targets. They do not intercept
// a low toss. The marker points at the centre, leaving the floor visible.
export class ThrowField {
  constructor(game) {
    this.motion=game.reduceMotion;
    const root=this.root=new T.Group();
    root.name='Landing practice';
    root.visible=false;
    const amber=unlit(gold);
    const line=this.line=new T.InstancedMesh(new T.BoxGeometry(),amber,17);
    const m=new T.Matrix4();
    line.count=0;
    paintLine((mesh,x,y,z,w,h,d)=>mesh.setMatrixAt(mesh.count++,m.makeScale(w,h,d).setPosition(x,y,z)),line);
    const target=this.target=new T.Group();
    const face=this.face=new T.Mesh(new T.PlaneGeometry(2,2),targetFace(game.tex));
    face.rotation.x=-Math.PI/2;
    face.position.y=.015;
    const rim=new T.CylinderGeometry(1,1,1,96,1,true);
    rim.setIndex(Array.from(rim.index.array).filter((_,i)=>i%36<24));
    this.edge=new T.Mesh(rim,unlit(gold,{side:T.DoubleSide,transparent:true,depthWrite:false,opacity:.83}));
    const pin=this.pin=new T.Group();
    const halo=new T.Mesh(new T.TorusGeometry(.31,.027,6,36),unlit(0xfff3bd));
    const point=new T.Mesh(new T.OctahedronGeometry(.19),amber);
    point.position.y=halo.position.y=.64;
    point.scale.y=1.24;
    const cone=new T.Mesh(new T.ConeGeometry(.125,.25,6),amber);
    cone.rotation.x=Math.PI;
    cone.position.y=.13;
    pin.add(halo,point,cone);
    target.add(face,this.edge,pin);
    const marks=this.marks=[ice,0xff8661].map(color=>{
      const marker=new T.Group(),mat=unlit(color);
      const ring=new T.Mesh(new T.TorusGeometry(.29,.027,6,28),mat);
      ring.rotation.x=Math.PI/2;
      const stem=new T.Mesh(new T.CylinderGeometry(.035,.055,.47,8),mat);
      stem.position.y=.215;
      const cap=new T.Mesh(new T.OctahedronGeometry(.135),mat);
      cap.position.y=.45;
      marker.add(ring,stem,cap);
      return marker;
    });
    root.add(line,target,...marks);
    game.scene.add(root);
    this.trace=new FlightTrace(game.scene);
  }

  reset(site,round) {
    const start=rangeSpawn(site);
    this.line.position.set(start.x,0,start.z);
    this.line.rotation.y=start.yaw;
    this.face.scale.setScalar(round.radius);
    this.edge.scale.set(round.radius,1,round.radius);
    this.root.visible=true;
    this.update(round);
  }

  update(round) {
    const {last,elapsed}=round;
    const p=round.targets[round.active],line=round.line;
    this.target.position.copy(p);
    this.pin.rotation.y=Math.atan2(line.x-p.x,line.z-p.z);
    this.pin.position.y=.3+(this.motion.matches ? 0 : .065*Math.sin(elapsed*3));
    for(const [i,mark] of this.marks.entries()) {
      mark.visible=!!last && elapsed-last.at<1.45 && i===Number(!last.value);
      if(mark.visible) mark.position.copy(last);
    }
  }

  prepareView(game) {
    sizeLanding(this,game.camera,game.renderer.domElement.height);
    this.trace.practice(game.grenades.list[0],0,game.camera.position);
  }
}
