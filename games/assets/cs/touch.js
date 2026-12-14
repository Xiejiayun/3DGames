// Track each contact separately so a thumb can steer while the other looks
// around, interacts or operates a control. Losing focus releases both thumbs.
export class TouchPad {
  constructor(input, sensitivity) {
    this.input = input;
    this.sensitivity = sensitivity;
    this.contacts = new Map();
    this.stick = document.getElementById('touch-stick');
    this.knob = this.stick.firstElementChild;
    this.aim = document.querySelector('[data-pad="aim"]');
    this.enabled = matchMedia('(pointer:coarse)').matches;
    this.reset();
    document.documentElement.classList.toggle('touch-mode', this.enabled);
    document.addEventListener('pointerdown', e => this.press(e));
    document.addEventListener('pointermove', e => this.move(e));
    for (const event of ['pointerup','pointercancel','lostpointercapture']) {
      document.addEventListener(event, e => this.release(e.pointerId));
    }
    document.getElementById('touch-back').addEventListener('click', () => {
      this.input.keys.delete('Tab');
    });
  }

  reset() {
    for (const {target} of this.contacts.values()) target.classList.remove('pressed');
    this.contacts.clear();
    this.forward = this.strafe = 0;
    this.knob.style.transform = '';
    this.aim.classList.remove('pressed');
  }

  press(e) {
    const i = this.input, g = i.game;
    if (g.state === 'menu' && e.target.closest('#start')) {
      const touch = e.pointerType === 'touch' || e.pointerType === 'pen';
      if (touch !== this.enabled) {
        this.enabled = touch;
        document.documentElement.classList.toggle('touch-mode', touch);
        g.ui.refreshStart();
      }
      return;
    }
    if (!this.enabled || g.state !== 'playing' || i.down('Tab')) return;
    const target = e.target.closest('[data-pad]') || e.target;
    const action = target === g.canvas ? 'look' : target.dataset.pad;
    if (!action) return;
    e.preventDefault();
    g.sound.resume();
    if (action === 'map') {
      i.release(); i.keys.add('Tab');
      return;
    }
    if (action === 'pause') { g.pause(); return; }
    if (action === 'shop') { g.openShop(); return; }
    if (action === 'aim') {
      i.ads = !i.ads;
      target.classList.toggle('pressed',i.ads);
      return;
    }
    if ([...this.contacts.values()].some(c => c.action === action)) return;
    const contact = { action, target, x:e.clientX, y:e.clientY };
    this.contacts.set(e.pointerId,contact);
    target.setPointerCapture(e.pointerId);
    target.classList.add('pressed');
    switch (action) {
      case 'move': {
        const box = this.stick.getBoundingClientRect();
        contact.x = box.left + box.width/2;
        contact.y = box.top + box.height/2;
        contact.radius = box.width*.34;
        this.move(e);
        break;
      }
      case 'use': i.keys.add('KeyE'); break;
      case 'jump': i.jumpBuf = .14; break;
      case 'duck':
        i.keys.add('KeyC');
        if (i.crouchHold) g.player.crouch(); else g.player.toggleCrouch();
        break;
      case 'next': g.weapons.cycle(1); break;
      case 'reload': g.weapons.reload(); break;
      case 'action': i.fire = i.firePressed = true; break;
    }
  }

  move(e) {
    const c = this.contacts.get(e.pointerId);
    if (!c) return;
    const dx = e.clientX-c.x, dy = e.clientY-c.y;
    if (c.action === 'move') {
      const distance = Math.hypot(dx,dy);
      const k = distance < c.radius*.13 ? 0 : 1/Math.max(distance,c.radius);
      this.strafe = dx*k;
      this.forward = -dy*k;
      this.knob.style.transform = 'translate(' + dx*k*c.radius + 'px,' + dy*k*c.radius + 'px)';
    } else if (c.action === 'look' || c.action === 'action') {
      const scale = 3.25 / (this.sensitivity * Math.min(700, Math.max(innerWidth,420)));
      this.input.mdx += dx*scale;
      this.input.mdy += dy*scale;
      c.x = e.clientX; c.y = e.clientY;
    }
  }

  release(id) {
    const c = this.contacts.get(id);
    if (!c) return;
    this.contacts.delete(id);
    c.target.classList.remove('pressed');
    if (c.action === 'move') {
      this.forward = this.strafe = 0;
      this.knob.style.transform = '';
    }
    if (c.action === 'action') this.input.fire = false;
    if (c.action === 'duck') this.input.keyUp({code:'KeyC'});
    if (c.action === 'use') this.input.keys.delete('KeyE');
  }
}
