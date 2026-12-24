// Hold the independent shop compiler at known points. No timing thresholds
// or particular driver support are needed for the ordering checks.
export async function checkShopLoading(page) {
  return page.evaluate(async()=>{
    const g=MIDNIGHT_PORT,{input,ui,mode,faction,sound}=g,s=ui.showcase,r=s.renderer;
    const {init,ready}=sound,{fallback}=input,choice=ui.shopSel;
    const {compileAsync}=r,{has}=r.extensions,{snapshot}=s;
    const jobs=[],images=[],checks=[];
    const check=(ok,label)=>{if(!ok) throw Error('Shop loading · '+label);checks.push(label);};
    const submit=()=>{for(let i=0;i<8;i++) if(!s.prepareNext()) return;};
    const tick=()=>s.update(.04);
    try {
      input.fallback=true;sound.init=()=>{};sound.ready=false;
      r.extensions.has=key=>key==='KHR_parallel_shader_compile'||has.call(r.extensions,key);
      r.compileAsync=()=>new Promise(resolve=>jobs.push(resolve));
      s.snapshot=function(id,...args){images.push(id);return snapshot.call(this,id,...args);};
      g.setMode('range');s.resetThumbs();submit();
      check(!jobs.length && !images.length,'no shop in training');
      g.setMode('classic');g.setFaction('ct');submit();
      check(jobs.length===1 && !images.length,'submit before drawing');
      g.setFaction('t');submit();jobs[0]();await Promise.resolve();
      check(jobs.length===2 && !s.batch.ready,'ignore old rifle');
      g.start();ui.shopSel='ar';g.openShop();tick();
      const time=g.time;
      check(time===0 && g.camera.position.distanceTo(g.player.eye)<1e-8 &&
        Math.abs(g.camera.rotation.y-g.player.yaw)<1e-8,'spawn view before first tick');
      check(s.current==='ak' && !images.length && s.canvas.style.visibility==='hidden','pending preview');
      g.player.cash=150;g.weapons.inv.pistol.mag=0;
      ui.shopItems.pistol.click();
      check(g.player.cash===0 && g.weapons.isFull('pistol') && g.time===time && !images.length,'buy while pending');
      g.closeShop();jobs[1]();await Promise.resolve();
      check(g.state==='playing' && !images.length,'no draw after return');
      g.openShop();ui.selectShop('frag',true);
      for(let i=0;i<6;i++) {
        tick();
        if(images.length!==i+1 || s.current!=='frag' || !s.models.frag.visible || s.canvas.style.visibility)
          throw Error('Shop loading · lost selection during thumbnail '+i);
      }
      check(!s.needsThumbs && images.join(',')==='vest,ak,sniper,frag,smoke,pistol','one image per frame');
      const pixels=Array.from(document.querySelectorAll('.shop-item .thumb'),canvas=>{
        const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
        let count=0;
        for(let k=3;k<data.length;k+=4) if(data[k]>8) count++;
        return canvas.style.visibility ? 0 : count;
      });
      check(pixels.every(n=>n>50),'visible stock');
      s.resetThumbs();tick();s.batch.started-=2100;tick();
      check(images.length===7 && !s.canvas.style.visibility,'timeout uses normal draw');
      jobs[2]();await Promise.resolve();
      check(images.length===7 && s.batch.items.length===5,'late completion is inert');
      s.resetThumbs();r.compileAsync=()=>Promise.reject(new Error('test driver'));
      tick();await Promise.resolve();tick();
      check(images.length===8 && !s.canvas.style.visibility,'failed compile');
      r.extensions.has=key=>key!=='KHR_parallel_shader_compile'&&has.call(r.extensions,key);
      s.resetThumbs();tick();
      check(images.length===9 && !s.canvas.style.visibility,'no parallel extension');
      check(!r.getContext().getError() && g.time===time && !g.stats.shots,'game remains frozen');
      return {checks,pixels};
    } finally {
      r.compileAsync=compileAsync;r.extensions.has=has;s.snapshot=snapshot;
      for(const resolve of jobs) resolve();
      if(g.state==='shop')g.closeShop();
      g.pause();g.toMenu();ui.shopSel=choice;g.setFaction(faction);g.setMode(mode);
      input.fallback=fallback;sound.init=init;sound.ready=ready;
    }
  });
}
