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
