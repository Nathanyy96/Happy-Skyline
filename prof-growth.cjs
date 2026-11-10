'use strict';
// Grow a city to a few hundred residents, then keep stepping so --cpu-prof
// captures the large-population phase for bottleneck analysis.
require('./dist/demand.js');
const M = BayfrontMunicipal;
const c = M.createNew(11);
for (let i = 0; i < 8; i++) {
  const p = c.planLot('highres', 20 + i * 8, 60, 0);
  if (p.ok) c.buildLot(p);
}
for (let t = 0; t < 30; t++) for (let i = 0; i < 120 * 20; i++) c.step(.05);
const set = c.sim.s.people.filter(p => !p.external && !p.deceased && p.settled).length;
console.log('grown: simSeconds=' + Math.round(c.sim.clock) + ' settled=' + set + ' people=' + c.sim.s.people.length + ' vehicles=' + c.sim.s.vehicles.length);
require('fs').writeFileSync('.perf-bench/grown-city.json', c.serialize());
