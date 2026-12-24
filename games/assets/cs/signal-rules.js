// Positions are in world metres. Each leg has a beacon (X, Z, height)
// and a west/east pair of ground-level reinforcement points.
export const SIGNAL_ROUTES = {
  pier: [
    [[3,22.5,0], [-20,33.4], [34.5,22.5]],
    [[.8,-13,0], [-28,-22.5], [28,-22.5]],
    [[0,-56,4.8], [-45,-64], [45,-64]],
  ],
  souk: [
    [[0,18,2.4], [-36,19], [37,19]],
    [[1,-6,0], [-32,6], [37,-12]],
    [[0,-36,3.9], [-36,-30], [37,-30]],
  ],
  summit: [
    [[0,26,0], [-34,33], [34,33]],
    [[0,-2,5.2], [-38,4], [36,6]],
    [[0,-41,4.5], [-44,-45], [45,-45]],
  ],
};
export const BEACONS = 'ABC';

export const SIGNAL = Object.freeze({
  interval:40, legs:3, limit:60, radius:2.9, overtime:15, decider:2,
  respawn:3, grace:2.4, rewardEvery:5, rewardCash:150,
});

const EPS = 1e-7;
const duration = SIGNAL.interval * SIGNAL.legs;
export function atBeacon(p, target) {
  return Math.abs(p.y-target.y)<.85 && Math.hypot(p.x-target.x,p.z-target.z)<=SIGNAL.radius;
}

// Guidance may already point at the next station. Only grounded players
// without a spawn shield can contest the active one.
export function occupiesBeacon(actor,point) {
  return actor.alive && actor.body.onGround && actor.shield<=0 && atBeacon(actor.body.pos,point);
}

// Step shields and respawns through the same boundaries as the HUD.
// A 3 s countdown at 30 Hz can otherwise last an extra frame.
export function advanceTimer(left,dt) {
  return left-dt>EPS ? left-dt : 0;
}

export function reinforcementLeg(round,delay) {
  const moving=round.leg+1<SIGNAL.legs && delay+EPS>=round.left;
  return round.leg+Number(moving);
}

// Advance all six clocks before this step's first hit. A new death
// gets the full delay. When a return and a rotation share a step,
// ties go to the new station, but an earlier return stays at the old one.
export function advanceLife(actor,clock,round,dt) {
  if (actor.alive) {
    actor.shield=advanceTimer(actor.shield,dt);
    return;
  }
  const due=clock.respawn;
  clock.respawn=advanceTimer(due,dt);
  if (!clock.respawn) clock.returnLeg=reinforcementLeg(round,due);
}

export function signalSeconds(left) {
  return Math.max(0,Math.ceil(left-EPS));
}

// A partial second carries through a change of owner or beacon. Use the
// scoring tolerance before taking tenths so a new point starts at zero.
const partial = seconds => Math.floor((seconds+EPS)*10)%10;
// Counts whole seconds of exclusive control, independent of team size.
// Each team keeps its partial second through neutral and contested periods.
export class SignalRound {
  constructor() {
    this.elapsed=0;
    this.leg=0;
    this.owner='neutral';
    this.held={home:0,away:0};
    this.personal=0;
    this.overtime=false;
    this.streak=0;
    this.winner=null;
  }

  get left() {
    return Math.max(0,(this.overtime ? duration+SIGNAL.overtime : (this.leg+1)*SIGNAL.interval)-this.elapsed);
  }
  get home() { return Math.floor(this.held.home+EPS); }
  get away() { return Math.floor(this.held.away+EPS); }
  get homeTenths() { return this.overtime ? 0 : partial(this.held.home); }
  get awayTenths() { return this.overtime ? 0 : partial(this.held.away); }
  get rewards() { return Math.floor((this.personal+EPS)/SIGNAL.rewardEvery); }
  get rewardIn() { return Math.ceil((this.rewards+1)*SIGNAL.rewardEvery-this.personal-EPS); }
  get seconds() { return signalSeconds(this.left); }
  // Never display a winning hold before the last tenth is complete.
  get tenths() { return Math.floor((this.streak+EPS)*10); }

  // Remaining time to deny an active winning hold. Only a point
  // that can be scored before this beacon moves creates a deadline.
  get contestWindow() {
    const team=this.owner;
    if (this.winner || (team!=='home' && team!=='away')) return 0;
    const left=this.left;
    let due=this.overtime ? SIGNAL.decider-this.streak : SIGNAL.limit-this.held[team];
    if (!this.overtime && this.leg===SIGNAL.legs-1 && left<=SIGNAL.decider+EPS) {
      const other=team==='home' ? this.away : this.home;
      const lead=other+1-this.held[team];
      if (lead>EPS) due=Math.min(due,lead);
    }
    return due>EPS && due<=Math.min(left,SIGNAL.decider)+EPS ? due : 0;
  }

  snapshot(out={}) {
    out.home=this.home;out.away=this.away;
    out.homeTenths=this.homeTenths;out.awayTenths=this.awayTenths;
    out.leg=this.leg;out.seconds=this.seconds;
    out.overtime=this.overtime;out.tenths=this.tenths;
    out.owner=this.owner;
    return out;
  }

  // Emit an event at each boundary. The caller must sample occupancy at the
  // new location before advancing the rest of the frame.
  advance(dt,home,away,player) {
    if (this.winner || dt<=0) return 0;
    const owner=home && away ? 'contested' : home ? 'home' : away ? 'away' : 'neutral';
    const scoring=owner==='home' || owner==='away';
    if (owner!==this.owner) this.streak=0;
    this.owner=owner;
    let step=Math.min(dt,this.left);
    if (scoring) {
      const goal=this.overtime ? SIGNAL.decider-this.streak : SIGNAL.limit-this.held[owner];
      step=Math.min(step,goal);
      if (player && owner==='home') this.personal+=step;
      if (this.overtime) this.streak+=step;
      else this.held[owner]+=step;
      if (goal-step<EPS) {
        if (this.overtime) this.held[owner]+=1;
        this.winner=owner;
      }
    }
    this.elapsed+=step;
    if (!this.winner && this.left<EPS) {
      if (this.overtime) this.winner='draw';
      else if (this.leg+1<SIGNAL.legs) {
        this.leg++;
        this.owner='neutral';
      } else if (this.home!==this.away) this.winner=this.home>this.away ? 'home' : 'away';
      else {
        this.streak=0;
        this.overtime=true;
      }
    }
    return step;
  }
}
