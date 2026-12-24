// A single contact owns a shop gesture. Let the browser take vertical
// pans, and never let a consumed release buy whatever scrolls underneath.
const holdMs = 360, slop = 10;

export class ShopInspection {
  constructor(ui) {
    this.ui = ui;
    this.view = ui.showcase;
    this.shop = ui.el.shop;
    this.stage = ui.$('pv-stage');
    this.help = ui.$('pv-hint');
    this.shop.addEventListener('pointerdown', e => this.down(e));
    this.shop.addEventListener('pointermove', e => this.move(e));
    this.shop.addEventListener('pointerup', e => this.up(e));
    for (const key of ['pointercancel','lostpointercapture']) {
      this.shop.addEventListener(key, e => {
        if (this.contact?.id === e.pointerId) this.cancel();
      });
    }
    // A long press can move the list before compatibility mouse events.
    // Keep their focus on the inspected item, too.
    this.shop.addEventListener('mousedown', e => {
      if (this.consumed) e.preventDefault();
    }, true);
    this.shop.addEventListener('click', e => {
      if (!this.consumed || (!e.detail && !e.pointerType)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
    document.addEventListener('keydown', () => this.cancel(), true);
    this.stage.addEventListener('click', () => this.reset());
  }

  sync() {
    const {game:g} = this.ui, manual = this.view.manual != null;
    this.stage.disabled = !this.view.ok;
    const hint = !this.view.ok ? 'unavailable'
      : g.input.pad.active ? (manual ? 'padReset' : 'padTurn')
      : g.input.touch.enabled ? (manual ? 'tapReset' : 'swipe')
      : manual ? 'reset' : 'rotate';
    this.help.textContent = g.translate('shop.' + hint);
    this.stage.title = g.translate('shop.inspect');
  }

  down(e) {
    if (this.ui.game.state !== 'shop') return;
    if (this.contact || !e.isPrimary || e.button !== 0) {
      this.cancel();
      this.consumed = true;
      return;
    }
    this.consumed = false;
    const item = e.target.closest('.shop-item');
    const stage = this.stage.contains(e.target) && !this.stage.disabled;
    if (!stage && (!item || e.pointerType === 'mouse')) return;
    const target = stage ? this.stage : item;
    const c = this.contact = {id:e.pointerId, x:e.clientX, y:e.clientY, at:e.timeStamp, target, stage};
    try { target.setPointerCapture(e.pointerId); }
    catch { this.cancel(); return; }
    if (stage) {
      c.width = target.clientWidth;
    } else {
      c.timer = setTimeout(() => this.hold(c), holdMs);
    }
  }

  hold(c) {
    if (this.contact !== c || this.ui.game.state !== 'shop' || c.held) return;
    if (!c.target.hasPointerCapture(c.id)) return this.cancel();
    this.consumed = c.held = true;
    c.target.classList.add('inspect');
    this.ui.$('shop-note').textContent = '';
    this.ui.selectShop(c.target.dataset.item);
  }

  move(e) {
    const c = this.contact;
    if (c?.id !== e.pointerId) return;
    // Capture may be revoked before the browser announces it. In that
    // case no lostpointercapture event is required before the release.
    if (!c.target.hasPointerCapture(c.id)) return this.cancel();
    const dx = e.clientX - c.x, dy = e.clientY - c.y;
    if (!c.drag) {
      if (Math.hypot(dx,dy) <= (c.stage ? 5 : slop)) return;
      if (!c.stage || Math.abs(dy) > Math.abs(dx)) return this.cancel();
      this.consumed = c.drag = true;
      this.stage.classList.add('turning');
    }
    this.turn(dx * 2 * Math.PI / Math.max(c.width,1));
    c.x = e.clientX;
  }

  up(e) {
    const c = this.contact;
    if (c?.id !== e.pointerId) return;
    this.move(e);
    if (!this.contact) return;
    // A busy frame can delay the timer until after pointerup.
    if (!c.stage && e.timeStamp-c.at >= holdMs) this.hold(c);
    this.end();
    if (c.held) this.reveal();
    // Touch browsers can omit click immediately after a horizontal pan.
    // Handle the completed tap once, and leave keyboard activation to click.
    if (c.stage && !c.drag && e.pointerType !== 'mouse') {
      this.consumed = true;
      this.reset();
    }
  }

  end() {
    const c = this.contact;
    clearTimeout(c.timer);
    c.target.classList.remove('inspect','turning');
    this.contact = null;
  }

  cancel() {
    if (!this.contact) return;
    this.consumed = true;
    this.end();
  }

  reveal() {
    this.shop.querySelector('.shop-preview').scrollIntoView({block:'start',behavior:'instant'});
  }

  turn(delta) {
    if (!this.view.ok || !this.view.current || !delta) return;
    const manual = this.view.manual != null;
    this.view.turn(delta);
    if (!manual) this.sync();
  }

  reset() {
    this.view.resetTurn();
    this.sync();
  }
}
