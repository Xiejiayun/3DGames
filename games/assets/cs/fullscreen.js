// Fullscreen is opt-in. Keep the whole document, including the overlays,
// in the top layer. The browser can also end fullscreen on its own.
export class FullscreenControls {
  constructor(game) {
    this.game=game;
    this.buttons=document.querySelectorAll('.screen-button');
    this.root=document.documentElement;
    this.status=document.getElementById('screen-status');
    const standard=!!document.fullscreenEnabled;
    this.request=standard ? this.root.requestFullscreen : this.root.webkitRequestFullscreen;
    this.exit=standard ? document.exitFullscreen : document.webkitExitFullscreen;
    this.supported=!!((standard || document.webkitFullscreenEnabled) && this.request && this.exit);
    if(!this.supported) return;
    for(const button of this.buttons) {
      button.hidden=false;
      button.addEventListener('click',()=>this.toggle());
    }
    document.addEventListener(standard?'fullscreenchange':'webkitfullscreenchange',()=>this.sync());
  }

  sync() {
    if(!this.supported) return;
    const active=(document.fullscreenElement||document.webkitFullscreenElement)===this.root;
    const g=this.game;
    if(this.active && !active) {
      // Do this even on touch screens where no pointer lock event will fire.
      if(g.state==='replay') g.replay.suspend();
      else if(g.state==='playing' || g.state==='resuming') g.pause();
    }
    this.active=active;
    const title=g.translate(active?'screen.exit':'screen.enter');
    for(const button of this.buttons) {
      button.setAttribute('aria-label',title);
      button.setAttribute('aria-pressed',String(active));
      button.title=title;
    }
    g.dirty=true;
  }

  async toggle() {
    if(this.pending) return;
    this.pending=true;
    clearTimeout(this.timer);
    this.status.hidden=true;
    try {
      if(this.active) await this.exit.call(document);
      else await this.request.call(this.root);
    } catch {
      // A host page can advertise the API and still reject the request.
      this.status.textContent=this.game.translate('screen.denied');
      this.status.hidden=false;
      this.timer=setTimeout(()=>{this.status.hidden=true;},3200);
    } finally {
      this.pending=false;
      this.sync();
    }
  }
}
