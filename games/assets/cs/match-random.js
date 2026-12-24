const SCALE = 4294967296;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / SCALE;
  };
}

// Three.js allocates random object IDs as models are built. Whether a
// resource was warmed in the lobby must not influence the match. Give
// each round a fresh seed, independent of the length of earlier rounds.
export class MatchRandom {
  constructor(sessionSeed = Math.random()*SCALE) {
    this.nextSeed = mulberry32(sessionSeed);
    this.begin(0); // Placeholder actors in the menu.
  }

  begin(seed = this.nextSeed()*SCALE) {
    this.seed = seed >>> 0;
    const split = mulberry32(this.seed);
    this.weapon = mulberry32(split()*SCALE);
    this.bot = mulberry32(split()*SCALE);
    this.loot = mulberry32(split()*SCALE);
    this.motion = mulberry32(split()*SCALE);
  }
}
