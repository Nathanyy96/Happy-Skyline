'use strict';
// Times Simulation.updateWorld (the rebuild-on-build path) at 300 residents.
const { scaleCity } = require('./fixture.cjs');
const city = scaleCity('dist', 300, 0, true);
const P = BayfrontSimulation.Simulation.prototype;
const counts = { walkReachable: 0, connectionCandidates: 0, plan: 0 };
for (const name of Object.keys(counts)) {
  const original = P[name];
  P[name] = function (...args) { counts[name]++; return original.apply(this, args); };
}
for (let i = 0; i < 600; i++) city.step(.05);
const time = label => {
  const reset = { ...counts };
  const samples = [];
  for (let i = 0; i < 5; i++) {
    const started = process.hrtime.bigint();
    city.sim.updateWorld();
    samples.push(Number(process.hrtime.bigint() - started) / 1e6);
  }
  samples.sort((a, b) => a - b);
  const calls = {};
  for (const key of Object.keys(counts)) calls[key] = counts[key] - reset[key];
  console.log(label + ' median ' + samples[2].toFixed(1) + ' ms (min ' + samples[0].toFixed(1) + '), calls over 5 rebuilds: ' + JSON.stringify(calls));
};
time('development disabled');
city.s.development.enabled = true;
city.sim.updateWorld();
time('development enabled');
city.s.development.enabled = false;
