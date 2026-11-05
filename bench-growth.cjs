'use strict';
// Growth benchmark: from an empty city, build 8 high-density homes and let the
// real arrival pipeline fill them. Prints the settled population every two
// sim-minutes, the peak, and when residents start dying, so the "how long to a
// 500-person city" question can be answered from measurement rather than feel.
// Loads the modules the game loads (minus rendering), so families, civic
// services and household mechanics actually run.
require('./dist/neighbor-city.js');
const M = BayfrontMunicipal;
const settledOf = c => c.sim.s.people.filter(p => !p.external && !p.deceased && p.settled && p.state !== 'HOME_REMOVED').length;
const deadOf = c => c.sim.s.people.filter(p => p.deceased).length;
const c = M.createNew(11);
let homes = 0;
for (let i = 0; i < 8; i++) {
  const p = c.planLot('highres', 20 + i * 8, 60, 0);
  if (p.ok && c.buildLot(p).ok) homes++;
}
console.log('homes built: ' + homes + ' (capacity ' + homes * 80 + ')');
const t0 = Date.now();
let peak = 0, reached500 = null;
for (let t = 0; t < 3600; t += 120) {
  const w0 = Date.now();
  for (let i = 0; i < 120 * 20; i++) c.step(.05);
  const n = settledOf(c), dead = deadOf(c);
  peak = Math.max(peak, n);
  if (n >= 500 && reached500 == null) reached500 = t + 120;
  if ((t + 120) % 600 === 0 || n >= 500 || dead > 0) {
    const garb = c.s.lots.filter(l => ['res', 'highres'].includes(l.type)).reduce((s, l) => s + (l.civic?.garbage || 0), 0);
    console.log('sim ' + (t + 120) + 's  settled=' + n + '  dead=' + dead + '  householdsGarbage=' + Math.round(garb) + '  chunkMs=' + (Date.now() - w0));
  }
  if (reached500 != null) break;
}
console.log(reached500 != null
  ? 'TIME TO 500: ' + reached500 + ' sim-seconds (' + (reached500 / 60).toFixed(1) + ' sim-minutes), wall ' + (Date.now() - t0) + 'ms'
  : 'never reached 500; peak settled=' + peak + ' after 3600 sim-seconds');
