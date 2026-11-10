'use strict';
/* Phase timing: which periodic tasks cost the most. Prints totals, not a test. */
require('./dist/war');
const fs = require('fs'), { performance } = require('perf_hooks');
const c = new BayfrontFine.FineCity(JSON.parse(fs.readFileSync('dist/examples/showcase-city.json', 'utf8')));
c.setDefensePolicy('attacks', false);
c.s.development.nextArrival = 1e9;
const D = BayfrontDefense;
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
c.sim.s.defense.units.push;
// wrap phase functions reachable on roots is hard (module-private); instead time step segments via nextTick hooks:
// measure plan() calls (pathfinding) count + time
let planMs = 0, planN = 0;
const sim = c.sim, origPlan = sim.plan.bind(sim);
const callers = new Map();
sim.plan = (...a) => { const t = performance.now(); const r = origPlan(...a); const d = performance.now() - t; planMs += d; tickPlanMs += d; planN++; const st = (new Error().stack || '').split('\n')[2] || ''; callers.set(st, (callers.get(st) || 0) + 1); _callersPush(st.trim().slice(0, 100), d); return r; };
const N = 1200, ticks = [];
let tickPlanMs = 0, worstPlan = { t: 0, i: 0 }, worst = { t: 0, i: 0 };
const slow = [];
const burst = new Map();
let tickIdx = -1;
const tickMs = [];
const _callersPush = (st, d) => { let e = burst.get(tickIdx); if (!e) { e = { ms: 0, m: new Map() }; burst.set(tickIdx, e); } e.ms += d; e.m.set(st, (e.m.get(st) || 0) + 1); };
for (let i = 0; i < N; i++) { tickPlanMs = 0; tickIdx = i; const t = performance.now(); c.step(.05); const d = performance.now() - t; ticks.push(d); if (d > worst.t) worst = { t: d, i }; if (tickPlanMs > worstPlan.t) worstPlan = { t: tickPlanMs, i }; if (i > 100 && d > 25) slow.push([i, d.toFixed(1), tickPlanMs.toFixed(1)]); }
ticks.sort((a, b) => a - b);
console.log('mean', (ticks.reduce((a, b) => a + b, 0) / N).toFixed(2), 'p95', ticks[Math.floor(N * .95)].toFixed(2), 'max', ticks[N - 1].toFixed(2), 'worstTick', worst.i);
console.log('slow ticks (i>100, >25ms):', JSON.stringify(slow.slice(0, 20)), slow.length > 20 ? '... total ' + slow.length : '');
console.log('worstPlanTick', worstPlan.i, worstPlan.t.toFixed(1) + 'ms of plan');
console.log('sim.plan calls', planN, 'total ms', planMs.toFixed(0), 'avg', (planMs / Math.max(1, planN)).toFixed(2));
for (const [k, v] of [...callers.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(' ', v, k.trim().slice(0, 110));
for (const [ti, e] of [...burst.entries()].filter(([, e]) => e.ms > 4).sort((a, b) => b[1].ms - a[1].ms).slice(0, 4)) { console.log('burst tick', ti, e.ms.toFixed(1) + 'ms'); for (const [k, v] of [...e.m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)) console.log('   ', v, k); }
