'use strict';
// A/B check and benchmark for the rewritten multi-destination search.
require('./dist/war.js');
const fs = require('fs'), assert = require('assert/strict'), { performance } = require('perf_hooks');
const { scaleCity } = require('./scale-performance-fixture.cjs');
const baseline = eval('({' + fs.readFileSync('design/routesfrom-baseline.txt', 'utf8').replace(/^\(\{/, '').replace(/\}\)$/, '') + '})');
const optimized = BayfrontNetwork.Network.prototype.routesFrom;
if (optimized === baseline.routesFrom) throw new Error('baseline and optimized are the same function');

const captured = [];
const original = BayfrontNetwork.Network.prototype.routesFrom;
BayfrontNetwork.Network.prototype.routesFrom = function (from, targets, mode, blocked, penalties) {
  if (captured.length < 24 && targets.length > 1) captured.push({
    from, targets: targets.slice(), mode: mode || 'car',
    blocked: [...(blocked || [])], penalties: { ...penalties }
  });
  return original.apply(this, arguments);
};
const city = scaleCity(300, 0, true);
for (let i = 0; i < 2400; i++) city.step(.05);
BayfrontNetwork.Network.prototype.routesFrom = original;
const network = city.sim.network;
const edgeIds = [...network.edges.keys()];
const carNodes = [...network.nodes.values()].filter(node => node.mode === 'car');
console.log('captured ' + captured.length + ' live searches; graph ' + network.nodes.size + ' nodes, ' + network.edges.size + ' edges');

const random = seed => {
  let state = seed;
  const value = () => (state = state * 1103515245 + 12345 & 2147483647) / 2147483647;
  const pick = list => list[Math.floor(value() * list.length)];
  const from = pick(carNodes).id, targets = [];
  while (targets.length < 6) { const id = pick(carNodes).id; if (!targets.includes(id)) targets.push(id); }
  const blocked = [], penalties = {};
  for (let i = 0; i < 3; i++) blocked.push(pick(edgeIds));
  for (let i = 0; i < 8; i++) penalties[pick(edgeIds)] = [8, 48][i % 2];
  return { from, targets, mode: 'car', blocked, penalties };
};
const cases = [...captured, ...Array.from({ length: 60 }, (_, i) => random(i + 1))];
const run = implementation => cases.map(item => {
  const result = implementation.call(network, item.from, item.targets, item.mode, new Set(item.blocked), { ...item.penalties });
  return item.targets.map(id => JSON.stringify(result.get(id) ?? null));
});
const reference = run(baseline.routesFrom), updated = run(optimized);
assert.deepEqual(updated, reference);
console.log('PASS ' + cases.length + ' searches (live + random) return identical routes');

const benchmark = (name, implementation) => {
  const blocked = cases.map(item => ({ item, set: new Set(item.blocked) }));
  const started = performance.now();
  for (let i = 0; i < 10; i++) for (const { item, set } of blocked) implementation.call(network, item.from, item.targets, item.mode, set, item.penalties);
  return (performance.now() - started) / (10 * cases.length);
};
const results = [];
for (let round = 0; round < 5; round++) {
  for (const updatedFirst of round % 2 ? [true, false] : [false, true]) {
    const before = updatedFirst ? null : benchmark('baseline', baseline.routesFrom);
    const after = updatedFirst ? benchmark('optimized', optimized) : benchmark('optimized', optimized);
    const baselineMs = updatedFirst ? benchmark('baseline', baseline.routesFrom) : before;
    results.push({ baselineMs, optimizedMs: after });
  }
}
benchmark('ignored', baseline.routesFrom); // warm JIT for the final medians
const median = key => results.map(row => row[key]).sort((a, b) => a - b)[2];
const summary = {
  population: 300, graph: { nodes: network.nodes.size, edges: network.edges.size }, cases: cases.length,
  baselineMsPerCall: median('baselineMs'), optimizedMsPerCall: median('optimizedMs'),
  reduction: 1 - median('optimizedMs') / median('baselineMs'), identicalRoutes: true, runs: results
};
console.log('baseline ' + summary.baselineMsPerCall.toFixed(3) + ' ms/call, optimized ' + summary.optimizedMsPerCall.toFixed(3) + ' ms/call, ' + (100 * summary.reduction).toFixed(1) + '% faster');
fs.writeFileSync('design/routesfrom-performance.json', JSON.stringify(summary, null, 2));
