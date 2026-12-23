import * as T from 'three';

// The packet ship lies to the north and the bridge pylons to the south.
// Two straight reaches and tangent semicircles stay in the channel.
const speed=3.45,half=109,radius=10,leg=half*2+Math.PI*radius;
export const launchPeriod=leg*2/speed;

function path(out,travel) {
  const s=T.MathUtils.euclideanModulo(travel+half,leg*2);
  const sign=s<leg ? 1 : -1;
  const u=s%leg-half*2;
  const a=Math.max(0,u)/radius;
  out.dx=sign*Math.cos(a);out.dz=sign*Math.sin(a);
  out.x=sign*(half+Math.min(u,0))+radius*out.dz;
  out.z=92-radius*out.dx;
  out.bank=T.MathUtils.smoothstep(Math.min(u,Math.PI*radius-u),0,5);
  return out;
}

// A small, repeating foam mask. Keep the texture independent of the
// random stream used to place actors and scatter shots.
function froth() {
  const w=128,h=64,bytes=new Uint8Array(4*w*h);
  let seed=712;
  for(let j=0;j<h;j++) for(let i=0;i<w;i++) {
    const x=i*Math.PI*2/w,y=j*Math.PI*2/h;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const foam=.55+.19*Math.cos(4*x+2*y+2.6*Math.cos(y*3-x))+
      .15*Math.sin(x*9+2*Math.sin(y*4))+.6*(seed/4294967296-.5);
    const k=(j*w+i)*4;
    bytes[k]=bytes[k+1]=bytes[k+2]=255;
    bytes[k+3]=255*T.MathUtils.smoothstep(foam,.17,.88);
  }
  const texture=new T.DataTexture(bytes,w,h);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.minFilter=T.LinearMipmapLinearFilter;
  texture.magFilter=T.LinearFilter;
  texture.generateMipmaps=true;
  texture.needsUpdate=true;
  return texture;
}

const steps=64,stride=5;
const size=(steps+1)*stride;

// Two raised bow waves and the propeller wash share one surface.
// Precompute the cross sections. Only the path and crests change.
export class HarbourLaunch {
  constructor(scene,hull,level) {
    this.hull=hull;
    this.level=level;
    this.frame={};
    this.rows=[];
    const g=new T.BufferGeometry(),uv=[],color=[],indices=[];
    const pos=this.pos=new T.BufferAttribute(new Float32Array(size*9),3).setUsage(T.DynamicDrawUsage);
    g.setAttribute('position',pos);
    for(const side of [-1,1,0]) for(let i=0;i<=steps;i++) {
      const f=i/steps, x=side ? 5.85-28*f : -5.55-22*f;
      const lag=Math.max(0,-x-(side?4:5.55));
      const offset=side*(1.52*Math.sqrt(1-(Math.max(0,x)/6.12)**2)+.19*Math.max(0,-x));
      const width=side ? .39+.55*f : .5+1.5*Math.sqrt(f);
      const fade=T.MathUtils.smoothstep(f,0,.065)*(1-T.MathUtils.smoothstep(f,.3,1));
      const row=this.rows.length*stride;
      this.rows.push({row,x,lag,offset,width,fade});
      for(let j=0;j<stride;j++) {
        const v=j*.5-1,k=row+j;
        const white=(1-v*v)*fade;
        color.push(.37,.8,.97,white*(side?1:.78));
        uv.push(x/5.8+side*.37,.5+v*(side ? .44 : .72));
        if(i<steps && j<stride-1) indices.push(k,k+1,k+stride,k+1,k+1+stride,k+stride);
      }
    }
    g.setAttribute('color',new T.Float32BufferAttribute(color,4));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(indices);
    g.boundingSphere=new T.Sphere(new T.Vector3(),34);
    const wake=this.wake=new T.Mesh(g,new T.MeshBasicMaterial({
      map:froth(),transparent:true,vertexColors:true,depthWrite:false,toneMapped:false,
      side:T.DoubleSide,forceSinglePass:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    }));
    wake.name='Launch wake';
    scene.add(wake);
  }

  sample(time,foam) {
    const {hull,level,wake,frame,pos}=this;
    const travel=-94+speed*time;
    const {x,z,dx,dz,bank}=path(frame,travel);
    hull.position.set(x,level-.22+.075*Math.sin(time*1.6),z);
    hull.rotation.set(.022*Math.sin(time*1.21)+.042*bank,-Math.atan2(dz,dx),.008*Math.sin(time*1.15),'YXZ');
    wake.visible=foam;
    if(!foam) return;
    wake.position.set(x,level,z);
    wake.material.map.offset.x=(time*speed/5.8)%1;
    // Follow the hull along its sides, then sample the earlier stern
    // position. Foam already on the sea never banks with the boat.
    for(const row of this.rows) {
      const p=path(frame,travel-row.lag);
      const along=row.x+row.lag;
      const wave=Math.sin(row.x*2.6+time*6.1+row.offset);
      const offset=row.offset+.072*wave;
      for(let j=0;j<stride;j++) {
        const v=j*.5-1,d=offset+row.width*v;
        const crest=(1-v*v)*row.fade*(row.offset ? .132 : .064);
        pos.setXYZ(row.row+j,p.x-x+p.dx*along-p.dz*d,.014+crest*(1+.28*wave),p.z-z+p.dz*along+p.dx*d);
      }
    }
    pos.needsUpdate=true;
  }
}
