'use strict';
global.self = global; global.window = global;
require('./dist/war');
const fs = require('fs'), { performance } = require('perf_hooks');
const S = BayfrontSimulation.Simulation;
const op = S.prototype.planNetwork;
let calls = 0, skipable = 0, sortN = 0;
S.prototype.planNetwork = function (a, b, mode, ignore, tag, blockedOverride, candidateLimit = 8) {
  calls++;
  const r = op.call(this, a, b, mode, ignore, tag, blockedOverride, candidateLimit);
  return r;
};
// instrument inside: count pool sizes via connectionCandidates
const occ = S.prototype.connectionCandidates;
S.prototype.connectionCandidates = function (point, mode, ignore, reverse) {
  const t = performance.now();
  const r = occ.call(this, point, mode, ignore, reverse);
  const ms = performance.now() - t;
  if (ms > 0.2) { sortN++; }
  return r;
};
const c = new BayfrontFine.FineCity(JSON.parse(fs.readFileSync('dist/examples/showcase-city.json', 'utf8')));
c.setDefensePolicy('attacks', false);
c.s.development.nextArrival = 1e9;
for (let i = 0; i < 60; i++) c.step(.05);
for (let i = 0; i < 200; i++) {
  calls = 0;
  const a = performance.now(); c.step(.05); const ms = performance.now() - a;
  if (ms > 14 || c.sim.clock % 5 < 0.06) {
    console.log('clock=' + c.sim.clock.toFixed(2), 'ms=' + ms.toFixed(1), 'planNetworkCalls=' + calls);
  }
}
