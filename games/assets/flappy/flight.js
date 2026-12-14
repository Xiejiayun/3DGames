// Sky Post. One metre here equals one metre in the GLB. No renderer or wall clock.
export const CFG = Object.freeze({
  STEP: 1 / 240, GRAVITY: 20, FLAP_V: 7.2, MAX_FALL: 12.5,
  START_Y: 6.2, CEILING: 13.4, REST_Y: .51,
  FIRST_X: 9.6, SPACING: 8, POOL: 9,
  // The blue/white body is solid. Scarf, tail, wing tips and feet are decorative.
  RX: .5, RY: .46, LIP_R: .966, LIP_H: .586, POST_R: .735,
  LEG: 6, FINISH: 18, CHARGE: 4, RAISE_TIME: .36,
  BEST_KEY: 'flappy3d_best', BIRD_KEY: 'flappy3d_bird',
  MUTE_KEY: 'flappy3d_mute', QUAL_KEY: 'flappy3d_qual'
});

// Learn a short route on retries. The lift in the last two legs follows course time,
// so even the moving lights cross the same point at the same instant each run.
const ROUTE = [
  6.8, 6.5, 7.4, 6.3, 5.3, 6.3,
  7.6, 8.6, 7.1, 5.6, 4.6, 6.3,
  8.3, 7.3, 5.3, 4.1, 6.1, 7.2,
];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function hitsGate(y, gate) {
  // Closest point of an elliptical torso to the rim or the narrower shaft.
  const x = Math.abs(gate.x);
  if (x > CFG.LIP_R + CFG.RX) return false;
  const dy = Math.min(y - gate.lo, gate.hi - y);
  const hit = (r, d) => (Math.max(0, x - r) / CFG.RX) ** 2 + (Math.max(0, d) / CFG.RY) ** 2 <= 1;
  return hit(CFG.LIP_R, Math.max(dy, -dy - CFG.LIP_H)) || hit(CFG.POST_R, dy + CFG.LIP_H);
}

export class Flight {
  constructor(event = () => {}, random = Math.random) {
    this.event = event;
    this.random = random;
    this.gates = Array.from({ length: CFG.POOL }, () => ({}));
    this.reset();
  }
  get speed() { return 4.9 + Math.min(this.score, 34) * .055; }
  get leg() { return Math.min(3, Math.floor(this.score / CFG.LEG)); }
  get shield() { return this.charge === CFG.CHARGE; }
  reset() {
    this.phase = 'start';
    this.paused = false;
    this.y = CFG.START_Y;
    this.vy = this.pitch = this.clock = this.travel = this.delay = 0;
    this.score = this.mail = this.charge = this.saved = 0;
    this.assist = null;
    this.lastHeight = CFG.START_Y;
    this.cause = '';
    this.next = 0;
    for (const g of this.gates) this.place(g);
  }
  place(g) {
    const i = this.next++;
    g.index = i;
    g.x = CFG.FIRST_X + i * CFG.SPACING - this.travel;
    g.passed = g.taken = g.assisted = false;
    g.width = i < 3 ? 5 : i < 6 ? 4.65 : i < 12 ? 4.4 : Math.max(3.76, 4.24 - (i - 12) * .017);
    g.height = this.lastHeight = ROUTE[i] ?? clamp(this.lastHeight + (this.random() - .5) * 4.1, 3.9, 9.25);
    g.lift = (i === 8 || i === 10) ? .34 : (i === 13 || i === 16) ? .54 :
      i >= CFG.FINISH && i % 3 === 1 ? .46 + this.random() * .34 : 0;
    this.pose(g);
  }
  pose(g) {
    const y = g.height + g.lift * Math.sin(this.clock * 1.72 + g.index * 2.14);
    g.center = Math.max(1.91 + g.width / 2, y);
    g.lo = g.center - g.width / 2;
    g.hi = g.center + g.width / 2;
  }
  flap() {
    if (this.paused || this.assist) return;
    if (this.phase === 'start') this.phase = 'play';
    if (this.phase !== 'play') return;
    this.vy = CFG.FLAP_V;
    this.event('flap');
  }
  proceed() {
    if (this.phase !== 'delivered') return;
    this.phase = 'play';
    this.flap();
  }
  collide(g) {
    if (this.shield) {
      this.charge = 0;
      this.saved++;
      // Avoid a second collision when the player hits the grass just before a tower.
      const grounded = !g;
      if (grounded) {
        const reach = this.speed * (CFG.RAISE_TIME + .35) + CFG.LIP_R + CFG.RX;
        g = this.gates.find(next => !next.passed && next.x >= 0 && next.x < reach);
      }
      if (g) g.assisted = true;
      this.assist = { gate: g, start: this.y, age: 0, duration: grounded ? CFG.RAISE_TIME : .22 };
      this.event('rescue');
      return;
    }
    this.phase = 'dying';
    this.cause = !g ? 'ground' : this.y < g.center ? 'low' : 'high';
    this.delay = 0;
    this.vy = g ? Math.min(1, this.vy) : 0;
    this.event('impact');
  }
  collect(g) {
    g.taken = true;
    this.mail++;
    const charged = this.charge === CFG.CHARGE - 1;
    this.charge = Math.min(CFG.CHARGE, this.charge + 1);
    this.event(charged ? 'charged' : 'mail');
  }
  advance(h) {
    if (this.paused) return;
    if (this.phase === 'dying') {
      this.delay += h;
      this.pitch += (-1.27 - this.pitch) * (1 - Math.exp(-h * 8));
      this.vy = Math.max(this.vy - CFG.GRAVITY * h, -CFG.MAX_FALL);
      this.y = Math.max(CFG.REST_Y, this.y + this.vy * h);
      for (const g of this.gates) {
        if (Math.abs(g.x) < CFG.LIP_R + CFG.RX && this.y > g.lo) this.y = Math.max(this.y, g.lo + CFG.RY);
      }
      if (this.delay >= .67) {
        this.phase = 'over';
        this.delay = 0;
        this.event('over');
      }
      return;
    }
    if (this.phase !== 'play') return;
    this.clock += h;
    this.travel += this.speed * h;
    for (const g of this.gates) {
      g.x = CFG.FIRST_X + g.index * CFG.SPACING - this.travel;
      if (g.x < -21) this.place(g);
      else if (g.lift) this.pose(g);
    }
    if (this.assist) {
      const a = this.assist;
      a.age += h;
      const target = a.gate ? a.gate.center : CFG.START_Y;
      const t = Math.min(1, a.age / a.duration);
      this.y = a.start + (target - a.start) * t * t * (3 - 2 * t);
      this.vy = 0;
      if (t === 1 && (!a.gate || a.gate.x < -CFG.LIP_R - CFG.RX)) {
        this.assist = null;
        this.vy = 3.6;
      }
    } else {
      this.vy = Math.max(this.vy - CFG.GRAVITY * h, -CFG.MAX_FALL);
      this.y += this.vy * h;
      if (this.y >= CFG.CEILING) { this.y = CFG.CEILING; this.vy = 0; }
      if (this.y <= CFG.RY) { this.y = CFG.REST_Y; this.collide(null); return; }
    }
    const targetPitch = clamp(this.vy * .068, -.96, .49);
    this.pitch += (targetPitch - this.pitch) * (1 - Math.exp(-h * (this.vy > 0 ? 14 : 7)));
    for (const g of this.gates) {
      if (g.passed || g.x > CFG.LIP_R + CFG.RX) continue;
      if (this.assist?.gate !== g && hitsGate(this.y, g)) { this.collide(g); return; }
      if (!g.assisted && !g.taken && (g.x / .82) ** 2 + ((this.y - g.center) / .77) ** 2 <= 1) this.collect(g);
      // Only award a passage once the whole torso has cleared the trailing edge.
      if (g.x < -CFG.LIP_R - CFG.RX && this.assist?.gate !== g) {
        g.passed = true;
        this.score++;
        if (this.score === CFG.FINISH) {
          this.phase = 'delivered';
          this.delay = 0;
          this.event('delivered');
        } else {
          this.event('pass');
        }
      }
    }
  }
}
