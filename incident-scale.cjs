'use strict';
/* Cost of accumulated CLOSED incidents per tick. */
global.self = global; global.window = global;
require('./dist/war');
const fs = require('fs'), { performance } = require('perf_hooks');
function build(closed) {
  const c = new BayfrontFine.FineCity(JSON.parse(fs.readFileSync('dist/examples/showcase-city.json', 'utf8')));
  c.setDefensePolicy('attacks', false);
  c.s.development.nextArrival = 1e9;
  for (let i = 0; i < 100; i++) c.step(.05);
  for (let i = 0; i < closed; i++) {
    c.sim.s.incidents.push({ id: c.sim.s.nextIncident++, kind: 'gridlock', state: 'CLOSED', vehicleId: -1, ownerId: -1, x: 0, y: 0, reportedAt: 0, edgeId: null, roadClearedAt: 0, closedAt: 0, reversing: false });
  }
  return c;
}
for (const n of [0, 500, 2000, 8000]) {
  const c = build(n), ts = [];
  for (let i = 0; i < 200; i++) { const t = performance.now(); c.step(.05); ts.push(performance.now() - t); }
  ts.sort((a, b) => a - b);
  console.log('closed=' + n, 'mean', (ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(2), 'p95', ts[190].toFixed(2), 'max', ts[199].toFixed(2));
  console.log('  saveBytes=' + JSON.stringify(c.s).length);
}
process.exit(0);
