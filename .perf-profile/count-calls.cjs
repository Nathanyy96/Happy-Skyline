'use strict';
// Counts hot-path calls during a scaled city run: node .perf-profile/count-calls.cjs <distDir> <population> <steps>
const { scaleCity } = require('./fixture.cjs');
const distDir = process.argv[2] || 'dist', population = Number(process.argv[3] || 300), steps = Number(process.argv[4] || 3000);
const city = scaleCity(distDir, population, 0, true);
const counts = {};
const P = BayfrontSimulation.Simulation.prototype;
for (const name of ['plan', 'planNetwork', 'connectionClear', 'connectionCandidates', 'walkReachable', 'reroute', 'car', 'person', 'lot']) {
  const original = P[name];
  if (typeof original !== 'function') continue;
  counts[name] = 0;
  P[name] = function (...args) { counts[name]++; return original.apply(this, args); };
}
for (const name of ['route', 'routesFrom', 'nearby', 'nearest']) {
  const original = BayfrontNetwork.Network.prototype[name];
  counts['net.' + name] = 0;
  BayfrontNetwork.Network.prototype[name] = function (...args) { counts['net.' + name]++; return original.apply(this, args); };
}
for (let i = 0; i < 600; i++) city.step(.05);
const before = { ...counts };
const started = process.hrtime.bigint();
for (let i = 0; i < steps; i++) city.step(.05);
const wallMs = Number(process.hrtime.bigint() - started) / 1e6;
const delta = {};
for (const key of Object.keys(counts)) delta[key] = counts[key] - before[key];
console.log(JSON.stringify({ wallMs: Math.round(wallMs), steps, people: city.sim.s.people.length, calls: delta, perStep: Object.fromEntries(Object.entries(delta).map(([k, v]) => [k, +(v / steps).toFixed(2)])) }, null, 1));
