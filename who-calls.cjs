'use strict';
global.self = global; global.window = global;
require('./dist/war');
const fs = require('fs'), { performance } = require('perf_hooks');
const S = BayfrontSimulation.Simulation, N = BayfrontNetwork.Network;
let plans = 0;
const op = S.prototype.plan;
S.prototype.plan = function (...a) { plans++; return op.call(this, ...a); };
const orr = N.prototype.route;
const stacks = new Map();
N.prototype.route = function (...a) {
  if (this.city && this.city.s && this.city.s.n === 1536) {
    const st = (new Error().stack || '').split('\n').slice(2, 6).join(' <- ');
    stacks.set(st, (stacks.get(st) || 0) + 1);
  }
  return orr.call(this, ...a);
};
const c = new BayfrontFine.FineCity(JSON.parse(fs.readFileSync('dist/examples/showcase-city.json', 'utf8')));
c.setDefensePolicy('attacks', false);
c.s.development.nextArrival = 1e9;
for (let i = 0; i < 60; i++) c.step(.05);
for (let i = 0; i < 200; i++) {
  stacks.clear(); plans = 0;
  const a = performance.now(); c.step(.05); const ms = performance.now() - a;
  if (ms > 14 || c.sim.clock % 5 < 0.06) {
    console.log('clock=' + c.sim.clock.toFixed(2), 'ms=' + ms.toFixed(1), 'plans=' + plans);
    for (const [st, n] of stacks) console.log('   neighbor-routes=' + n, st.slice(0, 300));
  }
}
