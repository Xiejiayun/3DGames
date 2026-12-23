import assert from 'node:assert/strict';

export async function checkWeather(page) {
  await page.emulateMedia({reducedMotion:'no-preference'});
  const results=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT, results=[];
    g.setQuality('med');
    for(let index=0;index<3;index++) {
      g.activateMap(index);
      const m=g.map, w=g.world,rain=m.rain;
      const cover=w.cols.filter(c=>c.minY>2 && !c.noRay)
        .sort((a,b)=>(b.maxX-b.minX)*(b.maxZ-b.minZ)-(a.maxX-a.minX)*(a.maxZ-a.minZ))[0];
      const x=(cover.minX+cover.maxX)*.5,z=(cover.minZ+cover.maxZ)*.5;
      g.camera.position.set(x,1.62,z);
      let checked=0,below=0,rings=0;
      for(let j=0;j<30;j++) {
        m.animateAt(j/30);
        const field=rain?.streaks || m.weather;
        const positions=field.geometry.attributes.position.array;
        const drift=field.position.x;
        for(let k=0;k<field.geometry.drawRange.count*3;k+=3) {
          const h=w.skySurface(positions[k]+drift,positions[k+2]);
          if(h>.5) checked++;
          if(positions[k+1]<h-.001) below++;
        }
        rings=Math.max(rings,rain?.circles.count||0);
      }
      const ground=w.cols.find(c=>c.ground);
      const open=m.nav.nodes.find(p=>p.y<.1 && w.skySurface(p.x,p.z)===0);
      const surface=m.footMaterial({pos:open,groundCol:ground});
      const under=m.footMaterial({pos:{x,y:0,z},groundCol:ground});
      const shoot=p=>{
        const finish=g.fx.impact(p.x,0,p.z,0,1,0,ground,false,{dx:.8,dz:0});
        const {poly}=g.fx.fragments.history.at(-1);
        return {finish,display:poly.coat??ground.mat,metal:poly.metal};
      };
      results.push({map:m.key,checked,below,rings,surface,under,exposed:shoot(open),covered:shoot({x,z})});
      g.fx.fragments.reset();
    }
    g.dirty=true;
    return results;
  });
  assert.deepEqual(results.map(r=>r.surface),['wet','concrete','snow']);
  assert.deepEqual(results.map(r=>r.under),['concrete','concrete','metal']);
  for(const entry of results) {
    for(const [hit,mat] of [[entry.exposed,entry.surface],[entry.covered,entry.under]]) {
      assert.deepEqual(hit,{finish:mat,display:mat,metal:mat==='metal'});
    }
    assert.ok(entry.checked>100 && !entry.below,JSON.stringify(entry));
    if(entry.map==='pier') assert.ok(entry.rings>0 && entry.rings<=72);
    else assert.equal(entry.rings,0);
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>MIDNIGHT_PORT.reduceMotion.matches && !MIDNIGHT_PORT.map.weather.visible);
  assert.equal(await page.evaluate(()=>{
    const g=MIDNIGHT_PORT;
    g.activateMap(0);
    return g.map.rain.streaks.visible || g.map.rain.circles.visible;
  }),false);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(()=>MIDNIGHT_PORT.map.rain.streaks.visible);
  assert.equal(await page.evaluate(()=>{
    const g=MIDNIGHT_PORT;
    g.setQuality('low');
    return g.map.rain.streaks.visible || g.map.rain.circles.visible;
  }),false);
  return results;
}

export async function checkWeatherReplay(page) {
  const rows=await page.evaluate(async()=>{
    const T=await import('three'),g=MIDNIGHT_PORT,r=g.replay,p=g.player;
    const {mode,clock,baseIndex,renderer}=g,quality=localStorage.getItem('midnight-port.qual')||'auto';
    const motion=g.reduceMotion.mode,previous=renderer.getRenderTarget(),target=new T.WebGLRenderTarget(128,72);
    const results=[];
    // Use one of the actual particles and the same material as the live
    // scene. Count its footprint in a viewport smaller than the canvas.
    const sight=new T.WebGLRenderTarget(384,216),pixels=new Uint8Array(384*216*4);
    const measure=field=>{
      const rain=field.isLineSegments,scene=new T.Scene();
      const camera=new T.PerspectiveCamera(84,16/9,.025,150);
      const object=field.clone(false);
      object.geometry=field.geometry.clone();
      const pos=object.geometry.attributes.position;
      let i=0;
      if(rain) while(i<field.geometry.drawRange.count && pos.getY(i+1)-pos.getY(i)<1) i+=2;
      if(i>=field.geometry.drawRange.count) throw Error('no weather sample');
      object.geometry.setDrawRange(i,rain?2:1);
      object.frustumCulled=false;
      scene.add(object);
      const alpha=renderer.getClearAlpha();
      try {
        renderer.setRenderTarget(sight);
        renderer.setClearAlpha(0);
        const span=(distance,fov)=>{
          camera.fov=fov;camera.updateProjectionMatrix();
          object.position.set(-pos.getX(i),-pos.getY(i),-pos.getZ(i)-distance);
          renderer.clear();renderer.render(scene,camera);
          renderer.readRenderTargetPixels(sight,0,0,384,216,pixels);
          let top=216,bottom=-1;
          for(let k=3;k<pixels.length;k+=4) if(pixels[k]>=10) {
            const y=Math.floor(k/(384*4));
            top=Math.min(top,y);bottom=Math.max(bottom,y);
          }
          return Math.max(0,bottom-top+1);
        };
        for(const fov of [84,18]) {
          const near=span(.4,fov),mid=span(3,fov),far=span(7,fov);
          if(near || !far || Math.max(mid,far)>(rain?24:5))
            throw Error('weather in sights '+[rain,fov,near,mid,far]);
        }
      } finally {
        renderer.setClearAlpha(alpha);
        renderer.setRenderTarget(target);
        object.geometry.dispose();
      }
    };
    try {
      g.setMode('classic');
      g.setQuality('med');
      g.reduceMotion.mode='full';
      renderer.setRenderTarget(target);
      for(const [i,m] of g.maps.entries()) {
        g.selectSite(i);
        g.beginLevel(1,'new');g.state='playing';g.ui.hide('start');g.ui.show('hud');
        const mobile=m.model.getObjectByName(m.key+'_'+['Launch','Aerostat','SkylineExpress'][i]);
        const field=m.rain?.streaks || m.weather;
        const foam=m.scene.getObjectByName('Launch wake');
        const wheels=m.model.getObjectByName('summit_CableCarWheel');
        if(m.rain && !foam || m.key==='summit' && wheels?.count!==4) throw Error('missing scenery '+m.key);
        const sample=scene=>{
          if(m.scene.parent!==scene || field.parent!==m.scene) throw Error('missing weather '+m.key);
          const pos=field.geometry.attributes.position.array,n=field.geometry.drawRange.count;
          const bits=new Uint32Array(pos.buffer,pos.byteOffset,n*3);
          let key=0;
          for(const value of bits) key=(Math.imul(key,33)^value)>>>0;
          const motion=foam?.visible ? foam.geometry.attributes.position : wheels?.instanceMatrix;
          let pose=0;
          if(motion) for(const value of new Uint32Array(motion.array.buffer)) pose=(Math.imul(pose,33)^value)>>>0;
          const circles=m.rain?.circles;
          return {enabled:field.visible,key,n,pose,mobile:mobile.position.x,sky:m.skyDome.rotation.y,
            water:m.waterNormal?.offset.x,rings:circles?.count,light:m.beacon?.intensity};
        };
        const live=[];
        p.applyCamera();p.avatar.update(0);
        for(let j=0;j<=24;j++) {
          g.time=j/20;
          g.clock=21.25+g.time;
          m.animateAt(g.clock);
          live.push(sample(g.scene));
          r.tape.record(g);
        }
        measure(field);
        g.finish();r.open();r.play(false);
        const show=(j,quality='med')=>{
          r.world.render(j/20,quality,r.orbit);
          return sample(r.world.scene);
        };
        const old=show(4),later=show(20),low=show(5,'low');
        g.reduceMotion.mode='reduced';
        const still=show(7),again=show(18);
        g.reduceMotion.mode='full';
        const back=show(4);
        r.close();
        results.push({site:m.key,old,later,back,low,still,again,expected:live[4],end:live.at(-1),
          restored:sample(g.scene)});
        g.toMenu();
      }
    } finally {
      renderer.setRenderTarget(previous);target.dispose();sight.dispose();
      r.close();g.pause();g.toMenu();g.clock=clock;
      g.reduceMotion.mode=motion;g.setQuality(quality);g.selectSite(baseIndex);g.setMode(mode);
    }
    return results;
  });
  for(const row of rows) {
    assert.ok(row.old.enabled && row.old.n>100 && row.old.key!==row.later.key,row.site);
    assert.notEqual(row.old.mobile,row.later.mobile);
    if(row.site!=='souk') assert.notEqual(row.old.pose,row.later.pose);
    if(row.site==='pier') assert.ok(!row.low.pose && !row.still.pose && row.old.pose);
    assert.ok(!row.low.enabled && !row.still.enabled);
    assert.deepEqual(row.again,row.still);
    assert.deepEqual(row.old,row.expected);
    assert.deepEqual(row.back,row.old);
    assert.deepEqual(row.restored,row.end);
  }
  return rows.map(({site,old})=>({site,...old}));
}

// Render the layer alone over a uniform floor colour. The same two real
// boot joints must paint the same tread when seeking in either direction.
export async function checkFootprints(page) {
  const rows=await page.evaluate(async()=>{
    const T=await import('three'),g=MIDNIGHT_PORT,r=g.renderer;
    const scene=new T.Scene(), camera=new T.OrthographicCamera(-.6,.6,.6,-.6,.01,8);
    scene.background=new T.Color(.28,.28,.28);
    camera.up.set(0,0,-1);
    const previous=r.getRenderTarget(), target=new T.WebGLRenderTarget(96,96);
    const live=g.fx.prints.copyTo(scene);
    live.motion={matches:false};
    const copy=live.copyTo(scene);
    const rig=g.chars.rig('Osprey','m4'), gait=rig.gait;
    const b=gait.body={pos:new T.Vector3(),vel:new T.Vector3(),onGround:true,landed:6};
    const capture=()=>{
      const data=new Uint8Array(96*96*4);
      r.clear(); r.render(scene,camera);
      r.readRenderTargetPixels(target,0,0,96,96,data);
      return data;
    };
    const diff=(a,b)=>a.reduce((n,x,i)=>n+Number(Math.abs(x-b[i])>2),0);
    const rows=[];
    try {
      r.setRenderTarget(target);
      for(const map of g.maps) {
        const w=map.world, history=[];
        const ground=b.groundCol=w.cols.find(c=>c.ground);
        const open=map.nav.nodes.find(n=>n.y===0 &&
          !w._query(n.x-.8,n.z-.8,n.x+.8,n.z+.8).some(c=>!c.ground && !c.noRay &&
            c.minX<n.x+.8 && c.maxX>n.x-.8 && c.minZ<n.z+.8 && c.maxZ>n.z-.8));
        if(!ground || !open) throw Error('Outdoor contact area '+map.key);
        live.reset();copy.reset();
        live.onMark=poly=>history.push({time:poly.time,poly});
        const stamp=(x,z)=>{
          b.pos.set(x,0,z);rig.root.position.copy(b.pos);
          gait.pose(0,0,0);
          gait.contact.reset();
          live.stamp({map,time:2,player:{body:b}},gait,gait.contact.sample(2,gait,0));
        };
        const roof=map.overpasses[0];
        stamp((roof.minX+roof.maxX)/2,(roof.minZ+roof.maxZ)/2);
        if(history.length) throw Error('Tracks under overpass');
        live.reset();
        stamp(open.x,open.z);
        camera.position.set(open.x,1,open.z);camera.lookAt(open.x,0,open.z);
        const blank=capture();
        live.draw(2.16);
        const image=capture(),count=live.mesh.count;
        const spray=live.spray.mesh,grains=spray.geometry.instanceCount;
        spray.visible=false;
        const flat=capture();
        live.motion.matches=true;
        live.draw(2.16);
        if(spray.visible || spray.geometry.instanceCount) throw Error('Moving debris on reduced motion');
        const reduced=capture();
        live.motion.matches=false;
        live.reset();
        copy.seek(history,10);
        const gone=capture();
        copy.seek(history,2.16);
        const replay=capture();
        copy.seek(history,1.99);
        rows.push({site:map.key,count,ink:diff(reduced,blank),rings:diff(flat,reduced),grains,
          debris:diff(image,flat),
          mismatch:diff(replay,image),expired:diff(gone,blank),early:diff(capture(),blank)});
      }
    } finally {
      target.dispose();live.dispose();copy.dispose();r.setRenderTarget(previous);
    }
    return rows;
  });
  assert.equal(rows.length,3);
  for(const row of rows) {
    assert.equal(row.count,2);
    assert.ok(row.grains>0 && row.grains<=16 && row.debris>0,JSON.stringify(row));
    assert.ok(row.ink>300 && !row.mismatch && !row.expired && !row.early,JSON.stringify(row));
    assert.ok(row.site==='pier' ? row.rings>100 : !row.rings,JSON.stringify(row));
  }
  return rows;
}
