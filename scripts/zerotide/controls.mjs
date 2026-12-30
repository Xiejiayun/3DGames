// Diagnostic counterfactuals only. No file edits, no runtime flags, no change to player inputs.
// Compare both groups at the two endpoints and the non-monotonic 24 s point.
import assert from 'node:assert/strict';
import { collect, seeds, holdout } from './runs.mjs';
import { replaceOnce, source } from './browser.mjs';

const variants = {
  // Same spending and targeting. Ignore damage to the ferry alone from replacement ships.
  // All starting ships spawn before the ferry; check the ID boundary against the event log.
  replacement: html => replaceOnce(html, 'function P0(n,t,e,i,s,r){',
    'function P0(n,t,e,i,s,r){if(n.opt.chapter===0&&t.type==="ferry"&&window.impact?.src>n.mission.ferry&&V[window.impact.type]?.sea)return;'),
  // Toggle only the first wave's air assignment at C. Keep first-wave timers, multipliers,
  // production rules and subsequent waves intact. Later RNG consumption can diverge.
  air: html => replaceOnce(html, '(!p||n.opt.level===2)&&B(w,"attackMove",k)',
    '(!p||(e.waves===1?n.opt.level===1:n.opt.level===2))&&B(w,"attackMove",k)'),
  // Swap the enemy's first-chapter production targets only. The shared pre-42 s
  // restriction, cadet difficulty, costs, weapons, income and wave timers stay intact.
  quota: html => replaceOnce(html, 'g=p?[34,52,75][n.opt.level]', 'g=p?[34,75,52][n.opt.level]'),
};
const groups = [1, 2].flatMap(level => [3, 24, 90].map(t => [level, 'fleet', t]));
for (const [control, edit] of Object.entries(variants)) {
  const { rows } = await collect(process.argv[2] || source, 'control-' + control, seeds.concat(holdout), groups, true, edit);
  for (const row of rows) {
    const [ferryId] = row.log[1].slice(6, 7);
    for (const [tick, type, id] of row.trace.fleet) {
      if (type === 'ship' || type === 'cutter') assert.equal(tick === 1, id < ferryId);
    }
    if (control === 'replacement') {
      assert(!row.trace.hits.some(h => h[1] === 'ferry' && h[6] > ferryId && ['ship', 'cutter'].includes(h[5])));
    }
  }
}
