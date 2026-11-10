'use strict';
// Line-level self time from a V8 .cpuprofile: node .perf-profile/profile-lines.cjs <file> [top] [filter]
const fs = require('fs');
const file = process.argv[2], top = Number(process.argv[3] || 30), filter = process.argv[4];
const profile = JSON.parse(fs.readFileSync(file, 'utf8'));
const byId = new Map(profile.nodes.map(n => [n.id, n]));
const interval = profile.samples.length ? (profile.endTime - profile.startTime) / profile.samples.length : 0;
const self = new Map();
for (const id of profile.samples) self.set(id, (self.get(id) || 0) + 1);
const rows = new Map();
let total = 0;
for (const [id, count] of self) {
  const node = byId.get(id);
  if (!node) continue;
  const frame = node.callFrame;
  const fileShort = (frame.url || '').replace(/^.*[\\/]/, '');
  const fn = frame.functionName || '(anonymous)';
  const ticks = node.positionTicks?.length ? node.positionTicks.map(t => [t.line, t.ticks]) : [[frame.lineNumber + 1, count]];
  const scale = node.positionTicks?.length ? count / ticks.reduce((n, t) => n + t[1], 0) : 1;
  const ms = count * interval / 1000;
  total += ms;
  for (const [line, tickCount] of ticks) {
    const key = fileShort + ':' + line + '  ' + fn;
    if (filter && !key.includes(filter)) continue;
    rows.set(key, (rows.get(key) || 0) + tickCount * scale * interval / 1000);
  }
}
const sorted = [...rows].sort((a, b) => b[1] - a[1]);
console.log('total sampled ' + total.toFixed(0) + ' ms; showing ' + sorted.length + ' rows');
for (const [key, ms] of sorted.slice(0, top)) console.log((100 * ms / total).toFixed(2).padStart(5) + '%  ' + ms.toFixed(0).padStart(6) + ' ms  ' + key);
