'use strict';
global.self = global; global.window = global;
require('./dist/war');
const fs = require('fs'), { performance } = require('perf_hooks');
const S = BayfrontSimulation.Simulation, N = BayfrontNetwork.Network;
let plans = 0, planMs = 0, routes = 0, routeMs = 0, rfs = 0, rfMs = 0;
const op = S.prototype.plan;
S.prototype.plan = function (...a) { plans++; const t = performance.now(); try { return op.call(this, ...a); } finally { planMs += performance.now() - t; } };
const or = N.prototype.route;
N.prototype.route = function (...a) { routes++; const t = performance.now(); try { return or.call(this, ...a); } finally { routeMs += performance.now() - t; } };
const of = N.prototype.routesFrom;
N.prototype.routesFrom = function (...a) { rfs++; const t = performance.now(); try { return of.call(this, ...a); } finally { rfMs += performance.now() - t; } };
const c = new BayfrontFine.FineCity(JSON.parse(fs.readFileSync('dist/examples/showcase-city.json', 'utf8')));
c.setDefensePolicy('attacks', false);
c.s.development.nextArrival = 1e9;
for (let i = 0; i < 60; i++) c.step(.05);
for (let i = 0; i < 200; i++) {
  plans = 0; planMs = 0; routes = 0; routeMs = 0; rfs = 0; rfMs = 0;
  const a = performance.now(); c.step(.05); const ms = performance.now() - a;
  if (ms > 12 || c.sim.clock % 5 < 0.06) console.log('clock=' + c.sim.clock.toFixed(2), 'ms=' + ms.toFixed(1), 'plans=' + plans + '(' + planMs.toFixed(1) + ')', 'route=' + routes + '(' + routeMs.toFixed(1) + ')', 'routesFrom=' + rfs + '(' + rfMs.toFixed(1) + ')');
}
