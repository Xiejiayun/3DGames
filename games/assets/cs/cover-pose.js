import * as T from 'three';

const {clamp,lerp,smoothstep}=T.MathUtils;
const shoulder=new T.Vector3(), tip=new T.Vector3();
const xAxis=new T.Vector3(1,0,0);

// Measure nearby faces once per pose. Read from the same spatial grid as
// movement, without disturbing the last shot's hit or the supporting floor.
export class CoverPose {
  constructor() {
    this.faces=[];
  }

  measure(world,rig,yaw) {
    this.count=0;
    this.step=1;
    this.tuck=0;
    this.back=0;
    this.shiftX=this.shiftZ=0;
    this.lean=1;
    this.ceiling=Infinity;
    if(!world) return;
    const b=rig.gait.body, p=b.pos, size=rig.root.scale.x;
    const radius=1.65;
    const cols=world._query(p.x-radius,p.z-radius,p.x+radius,p.z+radius);
    for(const c of cols) {
      if(c.ground || c===b.groundCol || c.maxY<p.y+.08 || c.minY>p.y+2.7) continue;
      const x=clamp(p.x,c.minX,c.maxX)-p.x, z=clamp(p.z,c.minZ,c.maxZ)-p.z;
      const distance=Math.hypot(x,z);
      if(c.minY>=p.y+b.height-.01 && distance<.45) this.ceiling=Math.min(this.ceiling,c.minY);
      if(distance>radius || distance<.001) continue;
      const min=c.minY-p.y, max=world.hAt(c,p.x+x,p.z+z)-p.y;
      if(max<.08) continue;
      const nx=x/distance,nz=z/distance;
      if(min<.8 && distance<.72) {
        const ahead=-nx*Math.sin(yaw)-nz*Math.cos(yaw), facing=Math.abs(ahead);
        const free=smoothstep(distance/size,.31,.65);
        this.step=Math.min(this.step,lerp(1,free,smoothstep(facing,.05,.62)));
        this.back=Math.max(this.back,(1-smoothstep(distance/size,.39,.58))*smoothstep(ahead,.03,.63));
        this.tuck=Math.max(this.tuck,1-smoothstep(distance/size,.58,.67));
      }
      if(max<.45 || min>b.height+.1) continue;
      if(distance<.65) {
        const sy=Math.sin(rig.root.rotation.y), cy=Math.cos(rig.root.rotation.y);
        const ahead=-nx*sy-nz*cy;
        const pressure=(1-smoothstep(distance/size,.35,.65))*smoothstep(ahead,-.01,.56);
        const sideways=nx*cy-nz*sy;
        const elbow=(1-smoothstep(distance/size,.34,.48))*smoothstep(Math.abs(sideways),.66,.85);
        this.shiftX-=Math.max(.108*pressure,.07*elbow)*sideways;
        this.shiftZ+=.108*pressure*ahead;
      }
      this.lean=Math.min(this.lean,smoothstep(distance/size,.35,.65));
      const f=this.faces[this.count++]??={};
      f.x=nx; f.z=nz; f.d=distance;
      f.box=c;
    }
    this.shiftX=clamp(this.shiftX,-.11,.11);
    this.shiftZ=clamp(this.shiftZ,0,.11);
  }

  // Keep the sight line over low cover where possible. For full-height
  // walls shorten the horizontal reach of the actual barrel by pivoting
  // about the shoulders. Short guns don't need to turn as early.
  hold(rig) {
    const {arms,spine,support,root}=rig, gun=support.gun;
    if((!this.count && !Number.isFinite(this.ceiling)) || !gun.visible) {
      this.carry=0;
      return;
    }
    if(!gun.geometry.boundingBox) gun.geometry.computeBoundingBox();
    const end=gun.geometry.boundingBox.min.z;
    const length=(Math.abs(end*gun.scale.z)+Math.abs(gun.position.z))*root.scale.z;
    gun.localToWorld(tip.set(0,0,end));
    shoulder.setFromMatrixPosition(arms.matrixWorld);
    const e=spine.matrixWorld.elements;
    const yaw=Math.atan2(e[8],e[10]), sx=Math.sin(yaw), cz=Math.cos(yaw);
    const pitch=arms.rotation.x+spine.rotation.x;
    let required=-Infinity, side=0;
    for(let i=0;i<this.count;i++) {
      const f=this.faces[i], facing=-sx*f.x-cz*f.z;
      if(facing<.04) continue;
      const gap=f.d-(shoulder.x-root.position.x)*f.x-(shoulder.z-root.position.z)*f.z;
      const offset=cz*f.x-sx*f.z;
      // A barrel rising from low ready will sweep farther forward than
      // either endpoint. Account for that arc before interpolating.
      const reach=Math.max((tip.x-shoulder.x)*f.x+(tip.z-shoulder.z)*f.z,
        length*facing+gun.position.x*offset);
      // A wall ends at its corner. Project its full width onto the
      // weapon's right axis, and relax the hold as the barrel clears it.
      const c=f.box, span=.5*(Math.abs(cz)*(c.maxX-c.minX)+Math.abs(sx)*(c.maxZ-c.minZ));
      const lateral=((c.minX+c.maxX)*.5-shoulder.x)*cz-((c.minZ+c.maxZ)*.5-shoulder.z)*sx;
      const edge=Math.abs(lateral-gun.position.x*root.scale.x)-span;
      const approach=smoothstep(reach-gap,-.24,-.06)*(1-smoothstep(edge,.055,.15));
      if(!approach) continue;
      const room=(gap-.07-gun.position.x*offset)/facing;
      const turn=Math.acos(clamp((room-.025)/(length+.055),0,1));
      const rise=c.maxY+.285-shoulder.y;
      const over=Math.atan2(rise,rise<0?length:Math.max(.02,room-.09));
      // Use one continuous upper arc. Switching to a low hold when
      // standing up can sweep the barrel through the wall in one frame.
      const angle=lerp(pitch,Math.min(turn,over),approach);
      if(angle>required) {
        required=angle;
        side=-Math.atan2(offset,facing);
      }
    }
    const target=Math.max(pitch,required), overhead=this.ceiling-shoulder.y;
    const port=smoothstep(target,1.23,1.56)*smoothstep(target-pitch,0,.45);
    arms.rotation.y=lerp(arms.rotation.y,clamp(side,-.9,.9)*port,smoothstep(target-pitch,0,.5));
    // In a low passage, sweep the raised muzzle along the wall instead.
    const limit=Math.asin(clamp((overhead-.12)/length,.01,1));
    if(required>limit) {
      const turn=Math.acos(clamp(Math.cos(required)*Math.cos(side)/Math.cos(limit),0,1));
      // Stay on the selected shoulder while turning through a wall's
      // normal. A fresh approach can start from either side.
      if(!this.carry || Math.abs(side-this.lastSide)>.25) this.carry=side>0?-1:1;
      const carry=side+this.carry*turn;
      this.lastSide=side;
      const blend=.11+.58*smoothstep(side*this.carry,-.1,.44);
      const swivel=lerp(arms.rotation.y,carry,smoothstep(required-limit,0,blend));
      // Cancel the trunk pitch before yawing a long weapon. Otherwise
      // a leaning runner would push the muzzle back through the corner.
      arms.rotation.set(limit,swivel,arms.rotation.z);
      arms.rotateOnWorldAxis(xAxis,-spine.rotation.x);
      return;
    }
    this.carry=0;
    arms.rotation.x+=Math.min(limit,target)-pitch;
  }
}
