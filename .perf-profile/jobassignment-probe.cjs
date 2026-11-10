'use strict';
// Times assignQualifiedJobs (operations step, municipal dispatch) at 1000 residents.
const fs = require('fs');
const { scaleCity } = require('./fixture.cjs');
const city = scaleCity(process.argv[2] || 'dist', 1000, 0, true);
const P = BayfrontSimulation.Simulation.prototype;
const stats = { walkReachable: 0, plan: 0, calls: 0, ms: 0 };
for (const name of ['walkReachable', 'plan']) {
  const original = P[name];
  P[name] = function (...args) { stats[name]++; return original.apply(this, args); };
}
// Measure the marginal cost of the whole operations step layer by timing the public step.
for (let i = 0; i < 300; i++) city.step(.05);
const samples = [];
for (let i = 0; i < 400; i++) {
  const started = process.hrtime.bigint();
  city.step(.05);
  samples.push(Number(process.hrtime.bigint() - started) / 1e6);
}
const sorted = [...samples].sort((a, b) => a - b);
const total = samples.reduce((n, v) => n + v, 0);
console.log(JSON.stringify({
  people: city.sim.s.people.length, vehicles: city.sim.s.vehicles.length,
  stepMedianMs: +sorted[200].toFixed(2), stepP95Ms: +sorted[380].toFixed(2), stepMaxMs: +sorted.at(-1).toFixed(2), stepTotalMs: +total.toFixed(0),
  walkReachable: stats.walkReachable, planCalls: stats.plan,
  unemployed: city.sim.s.people.filter(p => !p.external && !p.deceased && p.worker && !p.jobId).length
}));
