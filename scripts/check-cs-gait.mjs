import assert from 'node:assert/strict';

// Check actual boot vertices after GLB decompression and joint transforms.
// Opposite headings exercise both ramp directions as well as cross-slope.
export async function checkGait(page) {
  const report=await page.evaluate(async ()=>{
    const T=await import('three'), g=MIDNIGHT_PORT;
    const {stepLength}=await import('./assets/cs/gait.js');
    const faction=g.faction, results=[];
    const v=new T.Vector3();
    const measure=(root,gait,name)=>{
      const {legs,body}=gait;
      const report={name,lowest:Infinity,standing:0,walking:0,running:0,slide:0,poses:0};
      const feet=legs.map(leg=>leg.boot.isMesh?leg.boot:leg.boot.children[0]);
      if(!feet.every(m=>m.name.includes('_Boot'))) throw Error('Ankle binding '+name);
      const height=(foot,grade)=>{
        const position=foot.geometry.attributes.position, m=foot.matrixWorld;
        let min=Infinity;
        for(let i=0;i<position.count;i++){
          v.fromBufferAttribute(position,i).applyMatrix4(m);
          min=Math.min(min,v.y-2-grade*v.z);
        }
        return min;
      };
      for(const grade of [0,.31,-.31]) for(const yaw of [0,Math.PI/2,2.3]) {
        const floor={kind:1,axis:1,dir:Math.sign(grade),minZ:-5,maxZ:5,yLow:2-5*Math.abs(grade),yHigh:2+5*Math.abs(grade)};
        body.groundCol=grade?floor:null; body.onGround=true;
        body.pos.set(0,2+Math.abs(grade)*body.radius,0);
        root.position.copy(body.pos); root.rotation.set(0,yaw,0);
        let start;
        for(const [speed,kneel] of [[0,0],[0,1],[1.9,0],[6,0]]) {
          const key=speed===0?'standing':speed<3?'walking':'running';
          for(let j=0;j<(speed?24:1);j++) {
            const phase=j*Math.PI/12;
            gait.pose(phase,speed,kneel);
            root.updateWorldMatrix(true,true);
            const lowest=Math.min(...feet.map(f=>height(f,grade)));
            report.lowest=Math.min(report.lowest,lowest);
            report[key]=Math.max(report[key],Math.abs(lowest));
            report.poses++;
            if(speed===1.9 && grade===0 && yaw===0 && j<9) {
              const worldZ=legs[0].boot.getWorldPosition(v).z-j*stepLength(speed)/12;
              if(!j) start=worldZ;
              report.slide=Math.max(report.slide,Math.abs(worldZ-start));
            }
          }
        }
      }
      results.push(report);
    };
    for(const side of ['ct','t']) {
      g.setFaction(side);
      for(const e of g.enemies.list.slice(0,2)) measure(e.group,e.rig.gait,e.rig.damageParts[0].name.split('_')[0]);
    }
    for(const [i,who] of g.rescue.people.entries()) measure(who.actor.root,who.actor.gait,i?'Medic':'Pilot');
    g.setFaction(faction); g.enemies.reset(1); g.rescue.reset(false);
    return results;
  });
  assert.equal(new Set(report.map(r=>r.name)).size,6);
  for(const r of report) {
    assert.ok(r.lowest>-.008 && r.standing<.012 && r.walking<.022 && r.running<.115 && r.slide<.001,JSON.stringify(r));
  }
  return report;
}
