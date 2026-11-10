'use strict';
global.self = global; global.window = global;
require('./dist/war');
const fs = require('fs'), { performance } = require('perf_hooks');
const S = BayfrontSimulation.Simulation, N = BayfrontNetwork.Network;
let plans = 0, hot = 0, cold = 0, hotMs = 0, coldMs = 0, clears = 0, clearMs = 0;
const op = S.prototype.plan;
S.prototype.plan = function (...a) { plans++; return op.call(this, ...a); };
const orr = N.prototype.route;
N.prototype.route = function (...a) {
  const t = performance.now();
  const r = orr.call(this, ...a);
  const ms = performance.now() - t;
  if (ms > 0.05) { cold++; coldMs += ms; } else { hot++; hotMs += ms; }
  return r;
};
const oc = S.prototype.connectionClear;
S.prototype.connectionClear = function (...a) {
  clears++;
  const t = performance.now();
  try { return oc.call(this, ...a); } finally { clearMs += performance.now() - t; }
};
const c = new BayfrontFine.FineCity(JSON.parse(fs.readFileSync('dist/examples/showcase-city.json', 'utf8')));
c.setDefensePolicy('attacks', false);
c.s.development.nextArrival = 1e9;
for (let i = 0; i < 60; i++) c.step(.05);
for (let i = 0; i < 200; i++) {
  plans = 0; hot = 0; cold = 0; hotMs = 0; coldMs = 0; clears = 0; clearMs = 0;
  const a = performance.now(); c.step(.05); const ms = performance.now() - a;
  if (ms > 14 || c.sim.clock % 5 < 0.06) {
    console.log('clock=' + c.sim.clock.toFixed(2), 'ms=' + ms.toFixed(1), 'plans=' + plans,
      'routeHot=' + hot + '(' + hotMs.toFixed(1) + ')', 'routeCold=' + cold + '(' + coldMs.toFixed(1) + ')',
      'clears=' + clears + '(' + clearMs.toFixed(1) + ')');
  }
}
