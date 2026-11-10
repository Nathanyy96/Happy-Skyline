'use strict';
// Times connectionClear and reports the lot volume each call scans.
const { scaleCity } = require('./fixture.cjs');
const city = scaleCity('dist', 300, 0, true);
const P = BayfrontSimulation.Simulation.prototype;
const stats = { calls: 0, ms: 0, max: 0, lots: 0, lotsMax: 0, samples: 0 };
const originalLots = P.connectionLots;
P.connectionLots = function (...args) {
  const lots = originalLots.apply(this, args);
  stats.lots += lots.length;
  stats.lotsMax = Math.max(stats.lotsMax, lots.length);
  return lots;
};
const original = P.connectionClear;
P.connectionClear = function (a, b, ignore) {
  const started = process.hrtime.bigint();
  const result = original.call(this, a, b, ignore);
  const elapsed = Number(process.hrtime.bigint() - started) / 1e6;
  stats.calls++;
  stats.ms += elapsed;
  stats.max = Math.max(stats.max, elapsed);
  return result;
};
for (let i = 0; i < 600; i++) city.step(.05);
for (const key of Object.keys(stats)) stats[key] = 0;
for (let i = 0; i < 4000; i++) city.step(.05);
console.log(JSON.stringify({
  calls: stats.calls, totalMs: +stats.ms.toFixed(1), avgMicros: +(stats.ms * 1000 / Math.max(1, stats.calls)).toFixed(1), maxMs: +stats.max.toFixed(2),
  avgLots: +(stats.lots / Math.max(1, stats.calls)).toFixed(1), maxLots: stats.lotsMax,
  approxSamples: Math.round(stats.lots * 38.96)
}, null, 1));
