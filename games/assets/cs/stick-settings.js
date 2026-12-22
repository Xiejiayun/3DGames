import { DEFAULT_ZONES, RestSample, stickZones } from './pad-state.js';

const key='midnight-port.stickZones';
const $=id=>document.getElementById(id);

export class StickSettings {
  constructor(game) {
    this.game=game;
    let saved;
    try { saved=JSON.parse(localStorage.getItem(key)); } catch {}
    this.zones=stickZones(saved);
    this.root=$('stick-settings');
    this.measure=$('stick-measure');
    this.status='hint';
    for(const name of ['move','look']) {
      const slider=$('stick-'+name);
      slider.addEventListener('input',()=>this.save({...this.zones,[name]:slider.valueAsNumber},'hint'));
    }
    this.measure.addEventListener('click',()=>{
      if(this.root.hidden || game.state!=='paused') return;
      this.sample=this.sample ? null : new RestSample();
      this.status=this.sample?'rest':'hint';
      this.sync();
      $('stick-status').scrollIntoView({block:'nearest',behavior:'instant'});
    });
    $('stick-reset').addEventListener('click',()=>this.save(DEFAULT_ZONES,'hint'));
  }

  connect(connected) {
    this.sample=null;
    this.status='hint';
    if(!connected && this.game.state==='paused' && this.root.contains(document.activeElement))
      $('btn-resume').focus({preventScroll:true});
    this.root.hidden=!connected;
    this.sync();
  }

  save(zones,status) {
    this.sample=null;
    this.status=status;
    Object.assign(this.zones,stickZones(zones));
    try { localStorage.setItem(key,JSON.stringify(this.zones)); } catch {}
    this.sync();
  }

  cancel() {
    if(!this.sample) return;
    this.sample=null;
    this.status='hint';
    this.sync();
  }

  poll(axes,now) {
    if(!this.sample) return;
    if(this.game.state!=='paused') return this.cancel();
    const next=this.sample.read(axes,now,this.zones);
    if(next===null) return;
    if(!next) {
      this.sample=null;
      this.status='retry';
      this.sync();
      return;
    }
    const changed=next.move!==this.zones.move || next.look!==this.zones.look;
    this.save(next,changed?'adjusted':'stable');
  }

  sync() {
    if(this.root.hidden) return;
    const tr=this.game.translate;
    for(const name of ['move','look']) {
      const slider=$('stick-'+name),percent=this.zones[name]+'%';
      slider.valueAsNumber=this.zones[name];
      slider.setAttribute('aria-valuetext',percent);
      $('stick-'+name+'-val').textContent=percent;
    }
    this.measure.textContent=tr(this.sample?'stick.cancel':'stick.measure');
    $('stick-status').textContent=tr('stick.'+this.status);
  }
}
