// A slow drag should move a target near the crosshair by about the
// distance the finger travelled. In portrait, a width-only turn scale
// can move the target over four times as far. Keep the original flick
// speed and leave the player's sensitivity and ADS multiplier in place.
export function touchTurn(width,height,projectionY,zoom,pixels,ms,fine) {
  const turn=3.25/Math.min(700,Math.max(width,420));
  if(!fine || !(ms>0)) return turn;
  const precise=Math.min(turn,2/(Math.max(1,height)*projectionY*zoom));
  const speed=pixels*1000/Math.min(ms,50);
  const u=Math.min(1,Math.max(0,(speed-100)/400));
  return precise+(turn-precise)*u*u*(3-2*u);
}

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
    this.reloadButton = document.querySelector('[data-pad="reload"]');
    this.duck = document.querySelector('[data-pad="duck"]');
    this.slots = document.getElementById('slots');
    this.enabled = matchMedia('(pointer:coarse)').matches;
    this.aimToggle = true;
    this.fine = true;
    try { this.fine=localStorage.getItem('midnight-port.touchFine')!=='0'; } catch {}
    this.hand = 'right';
    try { if (localStorage.getItem('midnight-port.touchFire') === 'left') this.hand = 'left'; } catch {}
    document.documentElement.classList.toggle('left-fire',this.hand==='left');
    try { this.aimToggle = localStorage.getItem('midnight-port.touchAimToggle') !== '0'; } catch {}
    this.reset();
    document.documentElement.classList.toggle('touch-mode', this.enabled);
    document.addEventListener('pointerdown', e => this.press(e));
    document.addEventListener('pointermove', e => this.move(e));
    for (const event of ['pointerup','pointercancel','lostpointercapture']) {
      document.addEventListener(event, e => this.release(e.pointerId, event==='pointerup' ? e : null));
    }
    document.getElementById('touch-back').addEventListener('click', () => {
      this.input.keys.delete('Tab');
    });
    // Open overlays on the completed tap. Changing the layer on pointerdown
    // lets the browser send the eventual click to a button in the new layer.
    document.querySelector('.touch-tools').addEventListener('click', e => {
      const i = this.input, g = i.game;
      if (!this.enabled || g.state !== 'playing' || i.down('Tab')) return;
      switch (e.target.closest('[data-pad]')?.dataset.pad) {
        case 'map': i.release(); i.keys.add('Tab'); break;
        case 'pause': g.pause(); break;
        case 'shop': g.openShop(); break;
      }
    });
  }

  reset() {
    for (const {target, timer} of this.contacts.values()) {
      target.classList.remove('pressed');
      clearTimeout(timer);
    }
    this.hideSlots();
    this.contacts.clear();
    this.forward = this.strafe = 0;
    this.knob.style.transform = '';
    this.stick.classList.remove('sprint');
    this.setAim(false);
  }

  setHand(hand) {
    if (hand!=='left' && hand!=='right') return;
    this.input.release();
    this.hand=hand;
    document.documentElement.classList.toggle('left-fire',hand==='left');
    try { localStorage.setItem('midnight-port.touchFire',hand); } catch {}
  }

  showMovement(player) {
    const crouching = player.alive && player.crouching;
    if (crouching !== this.crouching) {
      this.crouching = crouching;
      this.duck.setAttribute('aria-pressed', String(crouching));
      this.stick.classList.toggle('quiet', crouching);
    }
    this.stick.classList.toggle('sprint', player.alive && player.sprinting && this.forward>0);
  }

  setAim(active) {
    this.input.ads = active;
    this.aim.classList.toggle('pressed', active);
    this.aim.setAttribute('aria-pressed',String(active));
  }

  showSlots(contact) {
    if (contact.open) return;
    clearTimeout(contact.timer);
    contact.open = true;
    const w = this.input.game.weapons;
    for (const slot of this.slots.children) {
      const id = slot.dataset.slot, item = w.inv[id];
      slot.dataset.stock = !w.available(id) ? '—' : id === 'knife' ? '∞'
        : item ? item.mag+'/'+(w.game.rangeMode?'∞':item.reserve) : String(w.count(id));
    }
    this.slots.classList.add('picking');
  }

  pointSlot(x,y) {
    let picked = null;
    for (const slot of this.slots.children) {
      const box = slot.getBoundingClientRect();
      const inside = x>=box.left && x<box.right && y>=box.top && y<box.bottom;
      const active = inside && this.input.game.weapons.available(slot.dataset.slot);
      slot.classList.toggle('picked', active);
      if (active) picked = slot.dataset.slot;
    }
    return picked;
  }

  hideSlots() {
    this.slots.classList.remove('picking');
    this.slots.querySelector('.picked')?.classList.remove('picked');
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
    if (!action || target.closest('.touch-tools')) return;
    e.preventDefault();
    g.sound.resume();
    if (action === 'order') { g.signal.command(); return; }
    if ([...this.contacts.values()].some(c => c.action === action)) return;
    const contact = { action, target, x:e.clientX, y:e.clientY, at:e.timeStamp };
    const id=e.pointerId;
    try { target.setPointerCapture(id); }
    catch { return; }
    if(!target.hasPointerCapture(id)) return;
    this.contacts.set(id,contact);
    if(action!=='aim') target.classList.add('pressed');
    switch (action) {
      case 'move': {
        const box = this.stick.getBoundingClientRect();
        contact.x = box.left + box.width/2;
        contact.y = box.top + box.height/2;
        contact.radius = box.width*.34;
        this.move(e);
        break;
      }
      case 'aim':
        contact.toggle=this.aimToggle;
        this.setAim(!contact.toggle || !i.ads);
        break;
      case 'use': i.keys.add('KeyE'); break;
      case 'jump': i.queueJump(); break;
      case 'duck':
        i.keys.add('KeyC');
        if (i.crouchHold) g.player.crouch(); else g.player.toggleCrouch();
        break;
      case 'next':
        contact.timer = setTimeout(()=>{
          if(target.hasPointerCapture(id)) this.showSlots(contact);
          else this.release(id);
        },230);
        break;
      case 'reload': g.weapons.reload(); break;
      case 'action': i.fire = i.firePressed = true; break;
    }
  }

  // A browser may drop pending capture before the first move without
  // dispatching lostpointercapture. Don't keep holding fire or the stick.
  checkContacts() {
    for(const [id,c] of this.contacts) if(!c.target.hasPointerCapture(id)) this.release(id);
  }

  move(e) {
    const c = this.contacts.get(e.pointerId);
    if (!c) return;
    if(!c.target.hasPointerCapture(e.pointerId)) return this.release(e.pointerId);
    const dx = e.clientX-c.x, dy = e.clientY-c.y;
    if (c.action === 'move') {
      const distance = Math.hypot(dx,dy);
      const strength = Math.min(1,Math.max(0,(distance/c.radius-.13)/.87));
      const k = distance ? strength/distance : 0;
      this.strafe = dx*k;
      this.forward = -dy*k;
      this.knob.style.transform = 'translate(' + dx*k*c.radius + 'px,' + dy*k*c.radius + 'px)';
    } else if (c.action === 'next') {
      if (dy < -18) this.showSlots(c);
      if (c.open) this.pointSlot(e.clientX,e.clientY);
    } else if (c.action === 'look' || c.action === 'action' || c.action === 'aim') {
      // Fine aiming depends on speed. Preserve braking and reversals
      // inside a browser batch without counting the final point twice.
      const samples=this.fine && e.getCoalescedEvents?.();
      if(samples?.length>1) {
        for(const sample of samples) this.turn(c,sample);
      } else this.turn(c,e);
    }
  }

  turn(c,e) {
    const dx=e.clientX-c.x,dy=e.clientY-c.y;
    const g=this.input.game,camera=g.camera;
    const distance=Math.hypot(dx,dy);
    let scale=touchTurn(innerWidth,innerHeight,camera.projectionMatrix.elements[5],
      camera.fov/g.viewSettings.fov,distance,e.timeStamp-c.at,this.fine)/this.sensitivity;
    // Allow a little finger movement on a tap. Start smoothly at the
    // edge of that region, then keep precise control through reversals.
    if(c.toggle && !c.dragging) {
      if(distance<=3) return;
      c.dragging=true;
      scale*=1-3/distance;
    }
    this.input.mdx += dx*scale;
    this.input.mdy += dy*scale;
    c.x = e.clientX; c.y = e.clientY; c.at=e.timeStamp;
  }

  release(id, end) {
    const c = this.contacts.get(id);
    if (!c) return;
    if(end && !c.target.hasPointerCapture(id)) end=null;
    this.contacts.delete(id);
    if(c.action==='aim') {
      // A normal release preserves the current toggle, including a
      // reload or weapon swap that already cancelled it mid-gesture.
      if(!c.toggle || !end) this.setAim(false);
      return;
    }
    c.target.classList.remove('pressed');
    if (c.action === 'next') {
      clearTimeout(c.timer);
      const w = this.input.game.weapons;
      if (end && c.open) {
        const picked = this.pointSlot(end.clientX,end.clientY);
        if (picked) w.select(picked);
      } else if (end && Math.hypot(end.clientX-c.x,end.clientY-c.y)<18) w.cycle(1);
      this.hideSlots();
    }
    if (c.action === 'move') {
      this.forward = this.strafe = 0;
      this.stick.classList.remove('sprint');
      this.knob.style.transform = '';
    }
    if (c.action === 'action') {
      this.input.fire = false;
      if (!end) {
        this.input.firePressed = false;
        this.input.game.weapons.fireBuf = 0;
      }
    }
    if (c.action === 'jump' && !end) this.input.jumpBuf = 0;
    if (c.action === 'duck') this.input.releaseAction('KeyC');
    if (c.action === 'use') this.input.keys.delete('KeyE');
  }
}
