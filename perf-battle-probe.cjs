'use strict';
/* Perf probe: big-city battle step cost. Not a test; prints timing only. */
require('./dist/war');
const fs = require('fs'), { performance } = require('perf_hooks');
const c = new BayfrontFine.FineCity(JSON.parse(fs.readFileSync('dist/examples/showcase-city.json', 'utf8')));
c.setDefensePolicy('attacks', false);
c.s.development.nextArrival = 1e9;
const D = BayfrontDefense;
// field a raid: 12 neighbor units from the west strip
const target = c.s.lots.find(l => !l.construction);
const kinds = ['tank', 'armored', 'assault', 'infantry', 'aa', 'supplywagon'];
const ids = [];
for (let i = 0; i < 12; i++) {
  const kind = kinds[i % kinds.length], at = { x: -60 - i * 2, y: 80 + (i % 3) * 4 };
  const crew = [];
  for (let j = 0; j < D.TYPES[kind].crew; j++) {
    const p = { id: c.sim.s.nextPerson++, external: true, health: 100, jobId: null, worker: false, x: at.x, y: at.y, state: 'WORKING', route: [], index: 0, d: 0, securityCertificates: { military: true } };
    c.sim.s.people.push(p); crew.push(p.id);
  }
  const u = D.newUnit(c.sim, kind, 'neighbor', at, crew, null);
  u.state = 'WAIT_ROUTE'; u.raidId = 'PB'; u.raidLaunchAt = c.sim.clock + 2 + i; u.nextRouteTry = u.raidLaunchAt;
  ids.push(u.id);
}
c.sim.s.defense.raids.push({ id: 'PB', state: 'ACTIVE', targetId: target.id, unitIds: ids, existingForce: true });
const ticks = [];
const N = Number(process.argv[2] || 1200);
for (let i = 0; i < N; i++) { const t = performance.now(); c.step(.05); ticks.push(performance.now() - t); }
ticks.sort((a, b) => a - b);
const sum = ticks.reduce((a, b) => a + b, 0);
const st = c.sim.s.defense.units.map(u => u.state).reduce((m, s) => (m[s] = (m[s] || 0) + 1, m), {});
console.log('ticks', N, 'mean', (sum / N).toFixed(2) + 'ms', 'p50', ticks[N >> 1].toFixed(2), 'p95', ticks[Math.floor(N * .95)].toFixed(2), 'p99', ticks[Math.floor(N * .99)].toFixed(2), 'max', ticks[N - 1].toFixed(2));
console.log('unit states', JSON.stringify(st));
