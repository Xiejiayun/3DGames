import * as T from 'three';
import { insertEffect } from './effect-time.js';

// One dynamic mesh for all impacts. The tape retains only the launch
// parameters. A direct seek evaluates the waves and drops at that time.
const capacity=20, brassLimit=10, life=1.4, gravity=20;
const {clamp}=T.MathUtils;
const circle=Array.from({length:36},(_,i)=>{
  const a=i*Math.PI/18;
  return {x:Math.cos(a),z:Math.sin(a),chop:.025*Math.sin(5*a)+.016*Math.sin(9*a)};
});

// The quay has a one-metre concrete face beyond the playable bounds.
export function waterHit(map,height,y,z,dy,dz,limit) {
  if(map.key!=='pier' || dy>=-.001) return null;
  const t=(height-y)/dy;
  return t>0 && t<limit && z+dz*t>map.bounds.maxZ+1 ? t : null;
}

export class WaterImpacts {
  constructor(scene,motion) {
    this.scene=scene;
    this.motion=motion;
    this.capacity=capacity+brassLimit;
    this.history=[];
    this.n=this.k=0;
  }

  copyTo(scene) { return new WaterImpacts(scene,this.motion); }

  prepare() {
    // Large impacts keep their full budget even during sustained
    // fire. A casing needs one wave, four drops and one landing ring.
    const verts=capacity*(3*36*3+22*6+6*12*3+37)+brassLimit*(36*3+4*6+12*3+37);
    const g=new T.BufferGeometry();
    const buffer=(array,size)=>new T.BufferAttribute(array,size).setUsage(T.DynamicDrawUsage);
    g.setAttribute('position',this.pos=buffer(new Float32Array(verts*3),3));
    g.setAttribute('color',this.color=buffer(new Float32Array(verts*4),4));
    g.setIndex(this.indices=buffer(new Uint16Array(verts*4+this.capacity*18),1));
    const m=new T.MeshBasicMaterial({transparent:true,vertexColors:true,depthWrite:false,side:T.DoubleSide,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    m.forceSinglePass=true;
    const mesh=this.mesh=new T.Mesh(g,m);
    mesh.frustumCulled=false;
    this.scene.add(mesh);
  }

  reset() {
    this.history.length=0;
    this.n=this.k=0;
    if(this.mesh) {
      this.mesh.visible=false;
      this.mesh.geometry.setDrawRange(0,0);
    }
  }

  dispose() {
    if(!this.mesh) return;
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.removeFromParent();
    this.mesh=null;
  }

  hit(time,x,y,z,shore,dx,dy,dz,heavy,lag=0,caseLength=0) {
    if(z<=shore) return;
    time=Math.max(0,time-lag);
    // Keep each impact's variation independent of combat spread.
    const seed=Math.abs(Math.floor(x*231+z*547+time*613));
    const speed=Math.max(.01,Math.hypot(dx,dy,dz));
    const brass=caseLength>0;
    const size=brass ? clamp((.12+1.5*caseLength)*Math.sqrt(Math.abs(dy)/9),.13,.24)
      : heavy ? .85+.35*clamp(-dy/18,0,1) : .55+.16*clamp(-dy,0,1);
    const poly={x,y,z,shore,heavy,brass,size,seed,dx:dx/speed,dz:dz/speed};
    const history=this.history,limit=brass ? brassLimit : capacity;
    insertEffect(history,{time,poly});
    if(history.length>limit) {
      let kept=0;
      for(let i=history.length-1;i>=0;i--) {
        if(history[i].poly.brass===brass && ++kept>limit) {
          history.splice(i,1);
          break;
        }
      }
    }
    this.onMark?.(poly,lag);
  }

  vertex(x,y,z,light,alpha) {
    this.pos.setXYZ(this.n,x,Math.max(y,this.water),Math.max(z,this.shore));
    this.color.setXYZW(this.n++,.56*light,.86*light,light,alpha);
  }

  triangle(a,b,c) {
    const out=this.indices.array;
    out[this.k++]=a;out[this.k++]=b;out[this.k++]=c;
  }

  ring(x,z,radius,width,alpha,seed,small=false) {
    const base=this.n, step=small?3:1, y=this.water;
    for(let j=0;j<36;j+=step) {
      const {x:cx,z:cz}=circle[j], j0=(seed+j)%36;
      const r=radius*(1+circle[j0].chop);
      const gain=alpha*(.79+.21*circle[(seed+7*j)%36].z);
      const i=this.n, next=j+step<36 ? i+3 : base;
      this.vertex(x+cx*(r-width),y,z+cz*(r-width),.34,0);
      this.vertex(x+cx*r,y+width*.12,z+cz*r,1,gain);
      this.vertex(x+cx*(r+width*.56),y,z+cz*(r+width*.56),.75,0);
      this.triangle(i,next,i+1);this.triangle(next,next+1,i+1);
      this.triangle(i+1,next+1,i+2);this.triangle(next+1,next+2,i+2);
    }
  }

  // A low broken crest remains readable even when the surface is
  // nearly edge-on. In reduced motion its shape stays still and fades.
  foam(x,z,size,age,seed,still) {
    const t=age/(still?.45:.56);
    if(t>=1) return;
    const r=size*(still?.31:.22+.48*t);
    const h=size*(still?.21:.055+.33*Math.sin(Math.PI*Math.sqrt(t)))*(still?1:1-t);
    const alpha=(still?.46:.86)*(1-t*t);
    const center=this.n, y=this.water;
    this.vertex(x,y+h*.75,z,.78,alpha);
    for(let i=0;i<36;i+=2) {
      const a=circle[i],wave=circle[(seed+i*7)%36];
      const f=r*(1+.15*wave.x);
      const j=this.n,next=i<34 ? j+2 : center+1;
      this.vertex(x+a.x*f*.55,y+h*(1+.21*wave.z),z+a.z*f*.55,1,alpha);
      this.vertex(x+a.x*f,y,z+a.z*f,.52,0);
      this.triangle(center,j,next);
      this.triangle(j,j+1,next);this.triangle(next,j+1,next+1);
    }
  }

  drop(x,y,z,vx,vy,vz,r) {
    const p=this.n, speed=Math.max(.01,Math.hypot(vx,vy,vz));
    const u=r*(2.6+.35*Math.abs(vy))/speed;
    // Keep the cross-section perpendicular to the velocity, including
    // near the apex where a drop travels almost horizontally.
    const horizontal=Math.hypot(vx,vz),q=r/Math.max(.001,horizontal);
    const ax=vz*q,az=-vx*q,bx=-az*vy/speed,by=-r*horizontal/speed,bz=ax*vy/speed;
    this.vertex(x+vx*u,y+vy*u,z+vz*u,1,.98);
    this.vertex(x-vx*u,y-vy*u,z-vz*u,.42,.18);
    this.vertex(x+ax,y,z+az,.76,.9);this.vertex(x+bx,y+by,z+bz,.94,.9);
    this.vertex(x-ax,y,z-az,.57,.83);this.vertex(x-bx,y-by,z-bz,.78,.86);
    for(let j=0;j<4;j++) {
      const a=p+2+j,b=p+2+(j+1)%4;
      this.triangle(p,a,b);this.triangle(p+1,b,a);
    }
  }

  draw({x,y,z,shore,size,seed,dx,dz,heavy,brass},age,still) {
    this.water=y+.012;
    this.shore=shore+.003;
    const duration=brass ? .56 : heavy ? life : .92;
    if(age>=duration) return;
    // The second crest trails the initial disturbance as it spreads.
    const waves=still || brass ? 1 : heavy ? 3 : 2;
    for(let i=0;i<waves;i++) {
      const t=age-i*.115;
      if(t<0) continue;
      const radius=size*(.095+1.85*t/(1+.4*t));
      const drift=.17*radius, fade=(1-age/duration)**1.35;
      this.ring(x+dx*drift,z+dz*drift,radius,size*(.055+.05*t),fade*(still?.47:.98-i*.16),seed+5*i);
    }
    this.foam(x,z,size,age,seed,still);
    if(still) return;
    // Closed-form ballistic motion makes both the rising spray and
    // secondary rings independent of the playback rate.
    const count=brass ? 4 : heavy ? 22 : 12;
    for(let i=0;i<count;i++) {
      const a=circle[(seed+13*i)%36], b=circle[(seed+7*i)%36];
      const radial=size*(1.21+.71*b.x),vy=size*(4.65+1.85*b.z);
      const vx=radial*a.x+.52*dx,vz=radial*a.z+.52*dz;
      const land=2*vy/gravity;
      if(age<land) {
        const h=age*(vy-.5*gravity*age);
        this.drop(x+vx*age,this.water+h,z+vz*age,vx,vy-gravity*age,vz,size*(.018+.009*a.x));
      } else if(i%4===0 && age-land<.29) {
        const t=(age-land)/.29;
        this.ring(x+vx*land,z+vz*land,size*(.028+.22*t),.025*size,.63*(1-t),seed+i,true);
      }
    }
  }

  seek(history,time) {
    this.n=this.k=0;
    let left=capacity,small=brassLimit;
    for(let i=history.length-1;i>=0 && (left || small);i--) {
      const {poly,time:at}=history[i],age=time-at;
      if(age< -1e-7) continue;
      if(age>=life) break;
      if(poly.brass) {
        if(!small) continue;
        small--;
      } else {
        if(!left) continue;
        left--;
      }
      if(!this.mesh) this.prepare();
      // A clip seek adds its start time back to an offset. Match the
      // tape's time tolerance at crest, landing and fade boundaries.
      this.draw(poly,Math.round(Math.max(0,age)*1e7)/1e7,this.motion.matches);
    }
    if(!this.mesh) return;
    this.mesh.geometry.setDrawRange(0,this.k);
    this.mesh.visible=this.k>0;
    if(!this.k) return;
    for(const buffer of [this.pos,this.color,this.indices]) {
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(0,buffer===this.indices?this.k:this.n*buffer.itemSize);
      buffer.needsUpdate=true;
    }
  }

  update(time) {
    while(this.history.length && time-this.history[0].time>=life) this.history.shift();
    if(this.history.length || this.mesh?.visible) this.seek(this.history,time);
  }
}
