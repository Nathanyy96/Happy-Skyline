'use strict';
// Aggregates self time from a V8 .cpuprofile: node .perf-profile/profile-top.cjs <file> [top]
const fs = require('fs');
const file = process.argv[2], top = Number(process.argv[3] || 25);
const profile = JSON.parse(fs.readFileSync(file, 'utf8'));
const byId = new Map(profile.nodes.map(n => [n.id, n]));
const self = new Map();
const interval = profile.samples.length ? (profile.endTime - profile.startTime) / profile.samples.length : 0;
for (const id of profile.samples) self.set(id, (self.get(id) || 0) + 1);
const rows = [];
for (const [id, count] of self) {
  const node = byId.get(id);
  if (!node) continue;
  const frame = node.callFrame;
  const name = (frame.functionName || '(anonymous)') + ' ' + (frame.url || '').replace(/^.*[\\/]/, '') + ':' + (frame.lineNumber + 1);
  rows.push({ name, ms: count * interval / 1000 });
}
const total = rows.reduce((n, r) => n + r.ms, 0);
const grouped = new Map();
for (const row of rows) grouped.set(row.name, (grouped.get(row.name) || 0) + row.ms);
const sorted = [...grouped].sort((a, b) => b[1] - a[1]);
console.log('total sampled ' + total.toFixed(0) + ' ms over ' + profile.samples.length + ' samples');
for (const [name, ms] of sorted.slice(0, top)) console.log((100 * ms / total).toFixed(1).padStart(5) + '%  ' + ms.toFixed(0).padStart(6) + ' ms  ' + name);
