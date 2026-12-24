// A step can straddle the end of the recovery delay. Only the part
// after that boundary heals, even after the simulation splits a long frame.
export function recover(health,maximum,sinceHit,dt,delay,rate) {
  if(health<=0 || health>=maximum || sinceHit<=delay) return health;
  const value=health+Math.min(sinceHit-delay,dt)*rate;
  return value>=maximum-1e-7 ? maximum : value;
}

// Fractions must not make a usable vest look empty, or make an
// available refill appear to cost money for zero armor.
export function displayedArmor(points,maximum) {
  if(points<=0) return 0;
  if(points>=maximum) return maximum;
  return Math.max(1,Math.min(maximum-1,Math.round(points)));
}

export function displayedHealth(health) {
  // Floating-point addition can put the total just above an integer.
  return health>0 ? Math.max(1,Math.ceil(health-1e-7)) : 0;
}

// Keep the visible bar in sync with the rule for this particular mode.
export function recoverActor(actor,dt,delay,rate) {
  actor.sinceHit+=dt;
  actor.hp=recover(actor.hp,actor.maxHp,actor.sinceHit,dt,delay,rate);
  actor.regen=actor.hp>0 && actor.hp<actor.maxHp && actor.sinceHit+1e-7>=delay;
}
