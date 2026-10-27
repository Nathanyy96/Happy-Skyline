'use strict';
const fs = require('fs');
const assert = require('assert/strict');
const crypto = require('crypto');
const { performance } = require('perf_hooks');
const { scaleCity } = require('./scale-performance-fixture.cjs');
const Simulation = BayfrontSimulation.Simulation.prototype;
const shallow = Simulation.start;
const source = shallow.toString();
const deep = eval('(function(Traffic,copy){return function ' + source.replace('route.filter(e=>e.length>.001).map(e=>({...e}))', 'copy(route.filter(e=>e.length>.001))') + ';})')(BayfrontTraffic, x => JSON.parse(JSON.stringify(x)));
const results = [];
for (let repeat = 0; repeat < 3; repeat++) {
  for (const updated of repeat % 2 ? [true, false] : [false, true]) {
    Simulation.start = updated ? shallow : deep;
    const city = scaleCity(500, 0, true);
    let started = performance.now();
    for (let i = 0; i < 20; i++) city.step(.05);
    const burstMs = performance.now() - started;
    started = performance.now();
    for (let i = 20; i < 1400; i++) city.step(.05);
    const steadyMs = performance.now() - started;
    const hash = crypto.createHash('sha256').update(city.serialize()).digest('hex');
    results.push({ updated, burstMs, steadyMs, hash });
    console.log((updated ? 'shallow' : 'deep') + ' burst ' + burstMs.toFixed(0) + ' ms steady ' + steadyMs.toFixed(0) + ' ms');
  }
}
Simulation.start = shallow;
assert.equal(new Set(results.map(result => result.hash)).size, 1, 'route copy changed complete city state');
const median = (updated, key) => results.filter(result => result.updated === updated).map(result => result[key]).sort((a, b) => a - b)[1];
const summary = {
  population: 500,
  burstSimulatedSeconds: 1,
  steadySimulatedSeconds: 69,
  beforeBurstMs: median(false, 'burstMs'),
  afterBurstMs: median(true, 'burstMs'),
  burstReduction: 1 - median(true, 'burstMs') / median(false, 'burstMs'),
  beforeSteadyMs: median(false, 'steadyMs'),
  afterSteadyMs: median(true, 'steadyMs'),
  steadyReduction: 1 - median(true, 'steadyMs') / median(false, 'steadyMs'),
  identicalState: true,
  runs: results
};
fs.writeFileSync('design/route-copy-performance.json', JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ ...summary, runs: undefined }));
