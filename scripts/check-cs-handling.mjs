import assert from 'node:assert/strict';

export async function checkHandling(page) {
  const result=await page.evaluate(async()=>{
    const T=await import('three'), g=MIDNIGHT_PORT;
    const max={wrist:0,elbow:0,grip:0,step:0,tip:0};
    const pt=new T.Vector3(),target=new T.Vector3();
    let poses=0;
    for(const name of ['Osprey','Rime','Ember','Dune']) for(const id of ['m4','ak','sniper']) {
      const rig=g.chars.rig(name,id), s=rig.support;
      const fore=s.hand.clone().sub(s.elbow), upper=s.elbow.clone().sub(s.upper.position);
      const mag=s.magazine.geometry;
      mag.computeBoundingBox();
      const grip=mag.boundingBox.getCenter(new T.Vector3()), previous=s.elbow.clone();
      for(let j=0;j<=252;j++) {
        const k=j/252;
        s.pose(k);
        pt.copy(fore).applyQuaternion(s.forearm.quaternion).add(s.forearm.position);
        max.wrist=Math.max(max.wrist,pt.distanceTo(j===0||j===252?s.hand:s.wrist));
        if(k>=.14 && k<=.57){
          target.copy(grip).add(s.magazine.position).multiply(rig.gun.scale).add(rig.gun.position);
          max.grip=Math.max(max.grip,pt.distanceTo(target));
        }
        pt.copy(upper).applyQuaternion(s.upper.quaternion).add(s.upper.position);
        max.elbow=Math.max(max.elbow,pt.distanceTo(s.forearm.position));
        max.step=Math.max(max.step,previous.distanceTo(s.forearm.position));
        previous.copy(s.forearm.position);
        poses++;
      }
      const attr=rig.gun.geometry.attributes.position;
      let tip=10;
      for(let j=0;j<attr.count;j++) tip=Math.min(tip,pt.fromBufferAttribute(attr,j).distanceTo(rig.tip));
      max.tip=Math.max(max.tip,tip);
    }

    const mode=g.mode, old=g.world;
    g.setMode('classic'); g.beginLevel(3,'new'); g.state='paused';
    const e=g.enemies.list.find(e=>e.role==='sniper'), s=e.rig.support;
    g.world=new old.constructor();
    e.body.pos.set(0,0,0); e.body.vel.set(0,0,0);
    e.yaw=0; e.aimK=1; e.aimPitch=0; e.animate(0);
    const barrel=e.rig.gun.localToWorld(e.rig.tip.clone());
    const clear=e.shotMuzzle(0,1.5,0).distanceTo(barrel);
    g.world.addBox(-2,-1,-3.1,2,3,-3);
    e.lightCone();
    const beam=e.beam.visible && e.beam.scale.z>.2 && e.beam.scale.z<.45;
    g.world.addBox(-2,-1,-.5,2,3,-.45);
    const wall=e.shotMuzzle(0,1.5,0).z;
    e.lightCone();
    const hidden=!e.glare.visible && !e.beam.visible;
    e.startReload(); e.mag=0; e.reloadTick(.73); e.animate(.01);
    const detached=!s.magazine.visible && s.moving;
    e.reloadTick(1.5); e.animate(.01);
    const ready=s.magazine.visible && !s.moving && e.mag===e.magMax && !s.magazine.position.length();

    g.world=old; g.toMenu(); g.setMode('signal'); g.beginLevel(1,'new'); g.state='paused';
    const ally=g.signal.allies[0], hand=ally.rig.support;
    ally.startReload(); ally.reloadTick(.73); ally.animate(.01);
    if(hand.magazine.visible) throw Error('Squad reload animation missing');
    g.signal.squad.respawn(ally);
    const revived=!hand.moving && hand.magazine.visible && !ally.glare.visible && !ally.beam.visible;
    g.toMenu(); g.setMode(mode);
    return {poses,max,clear,beam,wall,hidden,detached,ready,revived};
  });
  const {max}=result;
  assert.ok(max.wrist<.001 && max.elbow<.001 && max.grip<.034 && max.step<.006 && max.tip<.006,JSON.stringify(max));
  assert.ok(result.clear<1e-6 && result.wall>-.45 && result.wall<-.3,JSON.stringify(result));
  for(const key of ['beam','hidden','detached','ready','revived']) assert.ok(result[key],key);
  return result;
}
