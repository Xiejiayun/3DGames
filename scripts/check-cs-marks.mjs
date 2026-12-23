import assert from 'node:assert/strict';

export async function checkMarks(page) {
  const result=await page.evaluate(async()=>{
    const T=await import('three'), g=MIDNIGHT_PORT, fx=g.fx, r=g.renderer;
    const target=new T.WebGLRenderTarget(128,128);
    const keep=r.getRenderTarget(), color=r.getClearColor(new T.Color()), alpha=r.getClearAlpha();
    const card=new T.Scene(), camera=new T.OrthographicCamera(-.14,.14,.14,-.14,.01,3);
    camera.position.z=1;
    const wall={kind:0,mat:'concrete',minX:-1,maxX:0,minY:-1,maxY:1,minZ:-1,maxZ:0};
    const batch=fx.decals;
    fx.reset();
    try {
      // The vertical centre of the target is the edge of a wall. The mark
      // must remain dark right up to it without painting the empty half.
      for (let i=0;i<80;i++) fx.impact(-.008,0,0,0,0,1,wall);
      card.add(batch.mesh.clone());
      r.setRenderTarget(target); r.setClearColor(0xffffff,1); r.clear();
      r.render(card,camera);
      const calls=r.info.render.calls, data=new Uint8Array(128*128*4);
      r.readRenderTargetPixels(target,0,0,128,128,data);
      let inside=0,outside=0;
      for (let row=0;row<128;row++) for (let col=0;col<128;col++) {
        if (data[4*(row*128+col)]>=180) continue;
        if (col<64) inside++; else outside++;
      }
      const size=batch.marks.length;
      const barrel=g.maps[0].barrels[0];
      batch.reset();
      fx.impact(barrel.x,.8,barrel.z+.3,0,0,1,barrel.col);
      const floating=batch.mesh.visible;
      fx.reset();
      let ramps=0,bad=0;
      for (const map of g.maps) for (const c of map.world.cols) {
        if (c.kind!==1) continue;
        const x=(c.minX+c.maxX)/2, z=(c.minZ+c.maxZ)/2, y=map.world.hAt(c,x,z);
        const marks=fx.scorches;
        marks.reset();
        marks.scorch(map.world,x,y+.15,z);
        if (map.world.hit.col!==c) continue;
        ramps++;
        if (!marks.mesh.visible) bad++;
        for (const vertex of marks.marks[0]||[]) {
          const {x,y,z}=vertex;
          if (Math.abs(y-map.world.hAt(c,x,z))>.005 ||
              x<c.minX-.005 || x>c.maxX+.005 || z<c.minZ-.005 || z>c.maxZ+.005) bad++;
        }
      }
      return {calls,inside,outside,size,floating,ramps,bad};
    } finally {
      r.setRenderTarget(keep); r.setClearColor(color,alpha); target.dispose();
      fx.reset(); g.dirty=true;
    }
  });
  assert.ok(result.inside>100 && !result.outside,JSON.stringify(result));
  assert.equal(result.calls,1);
  assert.equal(result.size,64);
  assert.equal(result.floating,false);
  assert.ok(result.ramps>=10 && !result.bad,JSON.stringify(result));
  return result;
}

// At arm's length, a 45 mm trail can otherwise fill a magnified sight.
// A distant trail can also disappear between two pixel centers.
// Draw both broadside against black and measure framebuffer rows.
export async function checkTracerPixels(page) {
  const result=await page.evaluate(async()=>{
    const T=await import('three'),g=MIDNIGHT_PORT,r=g.renderer;
    const {tracerMaterial}=await import('/games/assets/cs/replay-tracer.js');
    const scene=new T.Scene(),size=320;
    const target=new T.WebGLRenderTarget(size,size),data=new Uint8Array(4*size*size);
    const line=new T.Mesh(g.fx.tracerGeo,tracerMaterial());
    line.rotation.y=Math.PI/2;scene.add(line);
    const prev=r.getRenderTarget(),color=r.getClearColor(new T.Color()),alpha=r.getClearAlpha();
    try {
      r.setRenderTarget(target);r.setClearColor(0,1);
      return [25,52,84].flatMap(fov=>[.35,15].map(distance=>{
        line.position.z=-distance;
        const width=distance<1 ? .045 : .028;
        line.scale.set(width,width,distance*.35);
        const camera=new T.PerspectiveCamera(fov,1,.07,100);
        r.clear();r.render(scene,camera);
        r.readRenderTargetPixels(target,0,0,size,size,data);
        let lit=0,off=0;
        for(let j=0;j<data.length;j+=4) if(data[j]>2) {
          if(Math.abs(Math.floor(j/4/size)+.5-size/2)>2) off++;
          lit++;
        }
        return {fov,distance,lit,off};
      }));
    } finally {
      r.setRenderTarget(prev);r.setClearColor(color,alpha);
      line.material.dispose();target.dispose();
    }
  });
  for(const test of result) assert.ok(test.lit>=8 && !test.off,JSON.stringify(test));
  return result;
}

// A black panel blocks the complete viewport even at a very shallow
// angle. Count light on the wrong side as well as the lit front view.
export async function checkImpactPixels(page) {
  const result=await page.evaluate(async()=>{
    const T=await import('three'),g=MIDNIGHT_PORT,r=g.renderer;
    const world=new g.world.constructor(),scene=new T.Scene(),size=128;
    const target=new T.WebGLRenderTarget(size,size);
    const camera=new T.PerspectiveCamera(40,1,.015,150);
    const panel=new T.Mesh(new T.BoxGeometry(100,100,.02),new T.MeshBasicMaterial({color:0}));
    world.addBox(-50,-50,-.02,50,50,0);
    panel.position.z=-.01;
    scene.add(panel);
    const layer=g.fx.fragments.copyTo(scene);
    const prev=r.getRenderTarget(),color=r.getClearColor(new T.Color()),alpha=r.getClearAlpha();
    const data=new Uint8Array(size*size*4);
    const pixels=angle=>{
      const t=angle*Math.PI/180;
      camera.position.set(2*Math.sin(t),0,2*Math.cos(t));camera.lookAt(0,0,0);
      r.clear();r.render(scene,camera);
      r.readRenderTargetPixels(target,0,0,size,size,data);
      let count=0;
      for(let i=0;i<data.length;i+=4) if(Math.max(data[i],data[i+1],data[i+2])>1) count++;
      return count;
    };
    const random=Math.random;
    let seed=415,front=0,behind=0,draws=0;
    try {
      r.setRenderTarget(target);r.setClearColor(0,1);
      Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
      for(let i=0;i<24;i++) layer.hit(world,0,0,0,0,0,0,1,['metal','wood','concrete'][i%3],false);
      for(const time of [.02,.07,.24,.41]) {
        layer.update(world,time);
        front+=pixels(0);
        draws=Math.max(draws,r.info.render.calls-1);
        for(const angle of [91.3,106,123,180]) behind+=pixels(angle);
      }
      return {front,behind,draws};
    } finally {
      Math.random=random;
      r.setRenderTarget(prev);r.setClearColor(color,alpha);
      target.dispose();panel.geometry.dispose();panel.material.dispose();layer.dispose();
    }
  });
  assert.ok(result.front>500 && result.behind===0,JSON.stringify(result));
  assert.ok(result.draws>0 && result.draws<=3,JSON.stringify(result));
  return result;
}

// Render a detonation within the first smoke grid cell. Looking at the
// reverse side of a steel plate must give the same black as an empty slab.
export async function checkBlastPixels(page) {
  const result=await page.evaluate(async()=>{
    const T=await import('three'),g=MIDNIGHT_PORT,r=g.renderer;
    const w=new g.world.constructor(),scene=new T.Scene(),size=96;
    const target=new T.WebGLRenderTarget(size,size),camera=new T.PerspectiveCamera(54,1,.02,200);
    const panel=new T.Mesh(new T.BoxGeometry(100,100,.02),new T.MeshBasicMaterial({color:0}));
    panel.position.z=-.01;
    scene.add(panel);w.addBox(-50,-50,-.02,50,50,0);
    const layer=g.fx.detonations.copyTo(scene);
    const data=new Uint8Array(size*size*4);
    const prev=r.getRenderTarget(),color=r.getClearColor(new T.Color()),alpha=r.getClearAlpha();
    let back=0,fire=0,soot=0,draws=0;
    try {
      r.setRenderTarget(target);r.setClearColor(0,1);
      layer.hit(w,0,0,0,.012);
      for(const age of [.15,.76,1.9]) {
        layer.advance(w,age);
        for(const angle of [0,96,125,180]) {
          const t=angle*Math.PI/180;
          camera.position.set(7*Math.sin(t),0,7*Math.cos(t));
          camera.lookAt(0,0,0);
          layer.seek(layer.history,age,w,camera.position,[],'high',[]);
          r.clear();r.render(scene,camera);
          r.readRenderTargetPixels(target,0,0,size,size,data);
          draws=Math.max(draws,r.info.render.calls-1);
          for(let j=0;j<data.length;j+=4) {
            if(Math.max(data[j],data[j+1],data[j+2])<=1) continue;
            if(angle) back++;
            else if(age>.7) soot++;
            else if(data[j]>data[j+2]+20) fire++;
          }
        }
      }
      return {fire,soot,back,draws};
    } finally {
      r.setRenderTarget(prev);r.setClearColor(color,alpha);
      layer.dispose();panel.geometry.dispose();panel.material.dispose();target.dispose();
    }
  });
  assert.ok(result.fire>40 && result.soot>100 && result.back===0,JSON.stringify(result));
  assert.ok(result.draws>0 && result.draws<=3,JSON.stringify(result));
  return result;
}
