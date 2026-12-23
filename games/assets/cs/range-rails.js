import * as T from 'three';
import { slideOffset } from './range-rules.js';

const radius=.0875, axle=.285+radius, gauge=.143;
const matrix=new T.Matrix4();

function carrier(kit) {
  const parts=[], steel=0x445362, zinc=0xa6b2b7, black=0x182129;
  const add=(g,c,x,y,z)=>parts.push({g,c,m:kit.mat(x,y,z)});
  const box=(w,h,d,...args)=>add(kit.box(w,h,d),...args);
  // The same upright reaches the back of even the highest disk. The
  // rear forks carry the axles, leaving the tread clear of the deck.
  box(.115,.64,.1,steel,0,.863,-.018);
  box(.14,.07,.13,black,0,1.157,-.014);
  box(.155,.075,.135,zinc,0,.582,-.018);
  box(.49,.078,.198,black,0,.508,0);
  box(.504,.016,.206,steel,0,.549,0);
  for(const sign of [-1,1]) {
    const x=sign*gauge;
    box(.082,.148,.04,steel,x,axle+.039,-.086);
    add(kit.cyl(.024,.024,.062,8),black,x,axle,-.065);
    add(kit.cyl(.017,.017,.018,6),zinc,sign*.215,.506,.104);
    add(kit.cyl(.014,.014,.02,6),black,sign*.044,.582,.053);
  }
  const stripe=kit.bar([[-.035,-.025],[.004,-.025],[.035,.025],[-.004,.025]],.006);
  for(let i=-2;i<=2;i++) add(stripe,0xffb32b,.073*i,.506,.104);
  return kit.merge(parts);
}

function roller(kit) {
  // Z is the shaft. A raised index on the hub makes rotation visible.
  const parts=[];
  const ring=(r,length,z,c,n=16)=>parts.push({g:kit.cyl(r,r,length,n),m:kit.mat(0,0,z),c});
  ring(radius,.102,0,0x242c35,24);
  ring(.074,.013,.056,0xa6b2b7);
  ring(.057,.008,.066,0x354452);
  ring(.028,.024,.079,0xc5ccd0,6);
  parts.push({g:kit.box(.021,.028,.008),m:kit.mat(0,.046,.073),c:0xffb32b});
  return kit.merge(parts);
}

// Both batches live in firing-line space. Drive the visible rotation from
// absolute travel so reversing or scrubbing cannot accumulate wheel slip.
function position(frames,wheels,lane,base,depth,offset) {
  const x=base+offset, z=-depth-.13;
  frames.setMatrixAt(lane,matrix.makeTranslation(x,0,z));
  matrix.makeRotationZ(-offset/radius);
  wheels.setMatrixAt(2*lane,matrix.setPosition(x-gauge,axle,z));
  wheels.setMatrixAt(2*lane+1,matrix.setPosition(x+gauge,axle,z));
  return x;
}

function upload(frames,wheels) {
  frames.instanceMatrix.needsUpdate=true;
  wheels.instanceMatrix.needsUpdate=true;
}

export class RangeRails {
  constructor(kit,count) {
    const metal=new T.MeshStandardMaterial({vertexColors:true,roughness:.49,metalness:.56});
    this.frames=new T.InstancedMesh(carrier(kit),metal,count);
    this.wheels=new T.InstancedMesh(roller(kit),metal,2*count);
    for(const mesh of [this.frames,this.wheels]) {
      mesh.receiveShadow=true;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    }
  }

  // Reset happens at zero travel. Cover the full sweep for frustum tests
  // and raycasts without rebuilding both bounds on every animation step.
  bound(amplitude) {
    for(const mesh of [this.frames,this.wheels]) {
      mesh.computeBoundingSphere();
      mesh.boundingSphere.radius+=amplitude;
    }
  }

  update(units,targets) {
    const {frames,wheels}=this;
    for(const {lane,base,depth,offset,y} of targets) {
      const x=position(frames,wheels,lane,base,depth,offset);
      units[lane].cart.position.set(x,y,-depth);
    }
    upload(frames,wheels);
  }

  // Store indices and dimensions only. Full runs and highlights can seek
  // the same recording without retaining or mutating live instance buffers.
  track(nodes,units,round) {
    const frame=nodes.indexOf(this.frames),wheel=nodes.indexOf(this.wheels);
    const lanes=round.targets.map(({lane,base,depth})=>({lane,base,depth,index:nodes.indexOf(units[lane].cart)}));
    const motion=round.motion;
    return (targets,time)=>{
      const frames=targets[frame],wheels=targets[wheel];
      if(!frames || !wheels) return;
      for(const {lane,base,depth,index} of lanes) {
        const x=position(frames,wheels,lane,base,depth,slideOffset(motion,lane,time));
        if(targets[index]) targets[index].position.x=x;
      }
      upload(frames,wheels);
    };
  }
}
