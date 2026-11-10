'use strict';
global.self = global; global.window = global;
require('./dist/war');
const fs = require('fs'), { performance } = require('perf_hooks');
const S = BayfrontSimulation.Simulation;
const stats = {};
function wrap(name, fn) {
  stats[name] = { n: 0, ms: 0 };
  return function (...a) { stats[name].n++; const t = performance.now(); try { return fn.call(this, ...a); } finally { stats[name].ms += performance.now() - t; } };
}
S.prototype.planToLane = wrap('planToLane', S.prototype.planToLane);
S.prototype.driveBusToStop = wrap('driveBusToStop', S.prototype.driveBusToStop);
S.prototype.tryBusCommute = wrap('tryBusCommute', S.prototype.tryBusCommute);
S.prototype.connectionClear = wrap('connectionClear', S.prototype.connectionClear);
const c = new BayfrontFine.FineCity(JSON.parse(fs.readFileSync('dist/examples/showcase-city.json', 'utf8')));
c.setDefensePolicy('attacks', false);
c.s.development.nextArrival = 1e9;
for (let i = 0; i < 60; i++) c.step(.05);
for (let i = 0; i < 200; i++) {
  for (const k of Object.keys(stats)) { stats[k].n = 0; stats[k].ms = 0; }
  const a = performance.now(); c.step(.05); const ms = performance.now() - a;
  if (ms > 12 || c.sim.clock % 5 < 0.06) {
    const parts = Object.keys(stats).map(k => k + '=' + stats[k].n + '(' + stats[k].ms.toFixed(1) + ')').join(' ');
    console.log('clock=' + c.sim.clock.toFixed(2), 'ms=' + ms.toFixed(1), parts);
  }
}
