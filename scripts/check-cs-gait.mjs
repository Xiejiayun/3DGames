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

// Walk both sides of each join on the shipped meshes, including the
// narrow tread between the two ramps on the wharf.
export async function checkRampSteps(page) {
  const result=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,T=await import('three');
    const {mode}=g,site=g.map.key,{fallback}=g.input;
    const out={edges:0,steps:0,lowest:1,highest:0,bounces:0};
    const v=new T.Vector3();
    try {
      g.input.fallback=true;
      g.setMode('classic');
      for(const key of ['pier','souk','summit']) {
        await g.setSite(key);g.start();g.step(.01);
        const w=g.world,guest=g.rescue.people[0];
        const rigs=[g.player.avatar.rig,g.enemies.list[0].rig,guest.actor];
        if(key==='pier') {
          for(const x of [-19.11,-19.075,-19.05,-19.025,-18.99]) {
            const top=w.groundAt(x,16.27,.0001,5.4);
            if(Math.abs(top-5.2)>.01) throw Error('Open ramp joint at '+x);
            let first;
            g.grenades.simulate(x,5.8,16.27,0,-1,0,.5,(q,bounce)=>{
              if(bounce && first==null) first=q.y;
            });
            if(Math.abs(first-top-g.grenades.R)<.01) out.bounces++;
          }
        }
        for(const c of w.cols.filter(c=>c.kind===1)) for(const end of [0,1]) {
          const x=(c.dir>0)===!!end?c.maxX:c.minX,z=(c.minZ+c.maxZ)/2,top=end?c.yHigh:c.yLow;
          const floor=w.cols.filter(o=>o.minX<x+1.8 && o.maxX>x-1.8 && o.minZ<z && o.maxZ>z &&
            Math.abs(w.hAt(o,x,z)-top)<.02);
          for(const rig of rigs) {
            const {root,gait}=rig,body=gait.body,cover=rig.cover||guest.cover;
            const meshes=gait.legs.flatMap(l=>[l.boot,l.lower].map(o=>o.isMesh?o:o.children[0]));
            gait.reset();gait.hips.rotation.set(0,0,0);
            for(const facing of [-1,1]) for(const [kneel,phase,speed] of [[0,0,0],[.85,3.4,2],[1,0,0]]) {
              root.rotation.set(0,-facing*c.dir*Math.PI/2,0);
              let last;
              for(let j=-16;j<=16;j++) {
                const px=x+j*.045;
                const h=w.groundAt(px,z,body.radius,top+.53);
                body.pos.set(px,h,z);body.groundCol=w._gcol;body.onGround=true;
                root.position.copy(body.pos);
                cover.measure(w,rig,root.rotation.y);
                gait.pose(phase,speed,kneel,cover,.04);
                root.updateMatrixWorld(true);
                const ankles=[];
                for(const [i,mesh] of meshes.entries()) {
                  const pos=mesh.geometry.attributes.position;
                  let low=Infinity;
                  for(let k=0;k<pos.count;k+=5) {
                    v.fromBufferAttribute(pos,k).applyMatrix4(mesh.matrixWorld);
                    for(const s of floor) if(s.minX-1e-5<=v.x && v.x<=s.maxX+1e-5)
                      low=Math.min(low,v.y-w.hAt(s,v.x,v.z));
                  }
                  out.lowest=Math.min(out.lowest,low);
                  if(!(i%2)) {
                    if(!speed) out.highest=Math.max(out.highest,low);
                    const y=mesh.matrixWorld.elements[13];
                    if(last && Math.abs(y-last[i/2])>.055) throw Error('Ankle jump at '+[key,px,mesh.name,y,last[i/2]]);
                    ankles.push(y);
                  }
                }
                last=ankles;out.steps++;
              }
            }
          }
          out.edges++;
        }
        g.pause();g.toMenu();
      }
    } finally {
      if(g.state==='playing') g.pause();
      if(g.state!=='menu') g.toMenu();
      g.setMode(mode);await g.setSite(site);g.input.fallback=fallback;
    }
    return out;
  });
  assert.equal(result.edges,28);
  assert.equal(result.bounces,5);
  assert.ok(result.lowest>-.005 && result.highest<.039,JSON.stringify(result));
  return result;
}

// Exercise the articulated legs on real models. Hold position relative to
// the test wall so a moving stride can be checked throughout the whole arc.
export async function checkFlight(page) {
  const result=await page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,p=g.player,world=g.world;
    const {mode,actorName,styles:{ct,t}}=g, {fallback}=g.input;
    const v=p.eye.clone();
    const out={tracks:0,frames:0,lowest:Infinity,crossing:0,seeks:0};
    const check=(ok,what)=>{ if(!ok) throw Error('Flight: '+what); };
    g.setMode('classic');
    try {
      for(const name of ['Osprey','Rime','Ember','Dune','Pilot','Medic']) {
        const guest=name==='Pilot' ? g.rescue.people[0] : name==='Medic' ? g.rescue.people[1] : null;
        if(!guest) g.setSuit(name);
        const rig=guest?.actor || p.avatar.update(0), {gait,root}=rig, b=gait.body;
        const meshes=gait.legs.flatMap(leg=>[leg.lower,leg.boot].map(j=>j.isMesh?j:j.children[0]));
        const wall=b.radius+.002, dt=1/40;
        for(const [slope,yaw,speed,drop,kneel] of [
          [0,-Math.PI/12,6.2,0,0],[.31,0,0,0,1],[-.31,Math.PI/2,0,4,0],[0,0,0,0,0],
        ]) {
          const floor=g.world=new world.constructor();
          if(slope) floor.addRamp(-5,-5,5,5,-3,-1.55,1.55,2,Math.sign(slope));
          else floor.addBox(-5,-1,-5,5,0,5,{ground:true});
          floor.addBox(-4,0,-wall-.1,4,6,-wall);
          gait.reset();
          b.pos.set(0,Math.abs(slope)*b.radius+drop,0);
          b.onGround=false; b.vel.set(0,drop?0:8.4,0);
          p.avatar.phase=0; p.yaw=root.rotation.y=yaw;
          p.pitch=0;p.speed=speed;
          let raised=0,dip=0,landed=false;
          for(let n=0;n<49;n++) {
            b.vel.x=b.vel.z=0;
            floor.moveBody(b,dt);
            b.vel.x=-Math.sin(yaw)*speed;b.vel.z=-Math.cos(yaw)*speed;
            if(guest) {
              guest.cover.measure(floor,rig,yaw);
              gait.advance(dt,speed,0);rig.pose(0,+!!speed,0,false,speed,guest.cover);
              check(gait.shadow.visible===b.onGround,'shadow contact');
            } else p.avatar.update(dt,kneel*Math.min(1,n/8));
            if(b.onGround) { landed=true;dip=Math.max(dip,gait.compress); }
            else raised=Math.max(raised,gait.fold);
            root.updateMatrixWorld(true);
            for(const mesh of meshes) {
              const pts=mesh.geometry.attributes.position;
              for(let i=0;i<pts.count;i++) {
                v.fromBufferAttribute(pts,i).applyMatrix4(mesh.matrixWorld);
                out.lowest=Math.min(out.lowest,v.y-slope*v.z);
                out.crossing=Math.max(out.crossing,-v.z-wall);
              }
            }
            out.frames++;
          }
          check(landed && raised>.6 && dip>.09 && !gait.compress && !gait.airTime,'motion cycle for '+name);
          out.tracks++;
        }
        g.world=world;
      }
      // The same jump must remain visible after rewinding and changing camera.
      g.input.fallback=true;
      g.setMode('signal');g.start();
      const ally=g.signal.allies[0], movement=ally.rig.gait;
      ally.body.onGround=false;ally.body.vel.y=5;
      ally.animate(.1);
      check(movement.fold>0,'squad takeoff');
      g.signal.squad.respawn(ally);
      check(!movement.fold && !movement.compress,'respawn');
      const replay=g.replay, knee=p.avatar.rig.gait.legs[0].lower;
      const index=replay.tape.nodes.indexOf(knee), samples=[];
      g.input.jumpBuf=.13;
      for(let i=0;i<25;i++) {
        g.step(.025);g.step(.025);
        if([2,6,10,16,23].includes(i)) samples.push([g.time,knee.quaternion.clone()]);
      }
      check(samples[1][1].angleTo(samples[4][1])>.7,'rig did not tuck');
      // A queued jump gives the boots just one step on the floor.
      // These landings fall between the ordinary 20 Hz poses.
      const boot=p.avatar.rig.gait.legs[0].boot,bootIndex=replay.tape.nodes.indexOf(boot);
      const contacts=[];
      p.shield=10;
      for(let j=0;j<82;j++) {
        if(j===0 || j===32) g.input.queueJump();
        g.step(.02);
        if(p.body.landed>3)
          contacts.push({at:g.time,eye:g.camera.position.y,foot:boot.getWorldPosition(v.clone())});
      }
      check(contacts.length===2,'buffered jump');
      for(const {at} of contacts)
        check(replay.tape.sounds.some(c=>c.kind==='land' && c.local && c.time===at),'landing cue');
      g.finish();replay.open();
      for(const [time,q] of samples.reverse()) {
        replay.view(out.seeks%2===0);
        replay.seek(time-replay.track.startTime);
        replay.update(performance.now(),'low');
        const actual=replay.world.targets[index].quaternion;
        check(q.angleTo(actual)<.002,'recorded knee');
        out.seeks++;
      }
      out.contacts=0;
      for(const follow of [false,true]) for(const {at,eye,foot} of contacts.reverse()) {
        replay.view(follow);
        replay.seek(at-replay.track.startTime);
        replay.update(performance.now(),'low');
        check(Math.abs(replay.world.camera.position.y-eye)<1e-5,'floating view at landing');
        check(replay.world.targets[bootIndex].getWorldPosition(v).distanceTo(foot)<1e-4,'floating boot');
        out.contacts++;
      }
      replay.close();
    } finally {
      if(g.state==='replay') g.replay.close();
      if(g.state==='playing') g.pause();
      g.world=world;
      if(g.state!=='menu') g.toMenu();
      g.input.fallback=fallback;
      g.setSuit(ct);g.setSuit(t);g.setSuit(actorName);
      g.setMode(mode);
    }
    return out;
  });
  assert.equal(result.tracks,24);
  assert.equal(result.seeks,5);
  assert.equal(result.contacts,4);
  assert.ok(result.lowest>-.008 && result.crossing<.005,JSON.stringify(result));
  return result;
}
