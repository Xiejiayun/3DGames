import * as T from 'three';

const count=850, reach=26, fall=25;
const poolSize=72, duration=.26;

export class PierRain {
  constructor(scene,random) {
    this.random=random;
    this.coords=new Float32Array(count*6);
    for(let i=0;i<count;i++) this.spawn(6*i,0,0,random()*reach);
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.BufferAttribute(this.coords,3).setUsage(T.DynamicDrawUsage));
    const streaks=this.streaks=new T.LineSegments(geo,new T.LineBasicMaterial({
      color:0x9cb8d4, transparent:true,opacity:.28,depthWrite:false,
    }));
    const circles=this.circles=new T.InstancedMesh(
      new T.RingGeometry(.81,1,16).rotateX(-Math.PI/2),
      new T.MeshBasicMaterial({color:0xb6e1ff,transparent:true,opacity:.34,depthWrite:false,
        blending:T.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-1}),poolSize);
    this.hits=new Float32Array(3*poolSize);
    this.next=0;
    this.matrix=new T.Matrix4();
    this.tint=new T.Color();
    circles.instanceMatrix.setUsage(T.DynamicDrawUsage);
    circles.count=0;
    circles.frustumCulled=streaks.frustumCulled=false;
    circles.visible=streaks.visible=false;
    scene.add(streaks,circles);
  }

  spawn(k,x,z,y) {
    const a=this.coords;
    a[k]=x+(this.random()*2-1)*reach;
    a[k+1]=y;
    a[k+2]=z+(this.random()*2-1)*reach;
  }

  reset() {
    this.hits.fill(0);
    this.circles.count=0;
    this.circles.visible=false;
  }

  update(dt,camera,map,on) {
    const {streaks,circles,hits,coords:a}=this;
    streaks.visible=on;
    if(!on) {
      if(circles.visible) this.reset();
      return;
    }
    const {x:cx,z:cz}=camera, {world,bounds}=map;
    for(let k=0;k<a.length;k+=6) {
      let x=a[k]-3.4*dt, y=a[k+1]-fall*dt, z=a[k+2]-1.9*dt;
      if(Math.abs(x-cx)>reach) x-=2*reach*Math.round((x-cx)/(2*reach));
      if(Math.abs(z-cz)>reach) z-=2*reach*Math.round((z-cz)/(2*reach));
      const floor=world.skySurface(x,z);
      if(y<floor || y+1.15<world.skySurface(x+.16,z+.09)) {
        if(floor===0 && y<0 && (x-cx)**2+(z-cz)**2<14**2 &&
           x>bounds.minX && x<bounds.maxX && z>bounds.minZ && z<bounds.maxZ) {
          const j=this.next;
          hits[j]=x; hits[j+1]=z; hits[j+2]=duration;
          this.next=(j+3)%hits.length;
        }
        this.spawn(k,cx,cz,reach+Math.min(0,y));
        x=a[k]; y=a[k+1]; z=a[k+2];
      } else {
        a[k]=x; a[k+1]=y; a[k+2]=z;
      }
      a[k+3]=x+.16; a[k+4]=y+1.15; a[k+5]=z+.09;
    }
    streaks.geometry.attributes.position.needsUpdate=true;
    circles.count=0;
    for(let j=0;j<hits.length;j+=3) {
      if(hits[j+2]<=0) continue;
      const life=(hits[j+2]-=dt)/duration;
      if(life<=0) continue;
      const r=.025+.13*(1-life*life);
      this.matrix.makeScale(r,1,r).setPosition(hits[j],.014,hits[j+1]);
      circles.setMatrixAt(circles.count,this.matrix);
      circles.setColorAt(circles.count++,this.tint.setScalar(life));
    }
    circles.visible=circles.count>0;
    if(circles.visible) {
      circles.instanceMatrix.needsUpdate=true;
      circles.instanceColor.needsUpdate=true;
    }
  }
}
