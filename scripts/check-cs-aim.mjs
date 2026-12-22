import assert from 'node:assert/strict';

// Starts on the pause screen. Exercise real settings controls and compare
// the angle turned at a fixed pointer displacement through the ADS animation.
export async function checkAim(page) {
  await page.locator('#set-zoom').press('Home');
  await page.locator('#set-invert [data-invert="1"]').click();
  await page.locator('#set-ads [data-ads="1"]').click();
  assert.equal(await page.locator('#set-zoom-val').innerText(),'0.25×');
  await page.reload();
  await page.waitForFunction(()=>!!window.MIDNIGHT_PORT,null,{timeout:75000});
  const result=await page.evaluate(()=>{
    const g=MIDNIGHT_PORT, i=g.input, p=g.player;
    const options=[i.aimScale,i.invertY,i.adsToggle];
    g.setMode('classic'); g.beginLevel(1,'new');
    i.fallback=true; g.beginPlay();
    const measure=(ads,scale,invert)=>{
      g.weapons.ads=ads; i.invertY=invert; i.aimScale=scale;
      p.yaw=p.pitch=0;
      document.dispatchEvent(new MouseEvent('mousemove',{movementX:42,movementY:42}));
      p.update(.01);
      return [p.yaw,p.pitch];
    };
    const turns=[];
    for(const ads of [0,.5,1]) {
      const normal=measure(ads,1,false), modified=measure(ads,options[0],options[1]);
      turns.push(modified.map((a,k)=>a/normal[k]));
    }
    g.pause(); g.toMenu();
    return {options,turns};
  });
  assert.deepEqual(result.options,[.25,true,true]);
  for(const [j,expected] of [1,.625,.25].entries()){
    const [x,y]=result.turns[j];
    assert.ok(Math.abs(x-expected)<1e-6 && Math.abs(y+expected)<1e-6);
  }
  return result;
}
