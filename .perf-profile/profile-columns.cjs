'use strict';
// Column-level self time: node .perf-profile/profile-columns.cjs <profile> <file.js> [top]
const fs = require('fs');
const file = process.argv[2], target = process.argv[3], top = Number(process.argv[4] || 12);
const profile = JSON.parse(fs.readFileSync(file, 'utf8'));
const source = fs.readFileSync('dist/' + target, 'utf8').split(/\r?\n/);
const byId = new Map(profile.nodes.map(n => [n.id, n]));
const interval = profile.samples.length ? (profile.endTime - profile.startTime) / profile.samples.length : 0;
const self = new Map();
for (const id of profile.samples) self.set(id, (self.get(id) || 0) + 1);
const rows = new Map();
let total = 0, matched = 0;
for (const [id, count] of self) {
  const node = byId.get(id);
  if (!node) continue;
  const frame = node.callFrame;
  const ms = count * interval / 1000;
  total += ms;
  if ((frame.url || '').replace(/^.*[\\/]/, '') !== target) continue;
  matched += ms;
  if (!node.positionTicks?.length) {
    const key = (frame.lineNumber + 1) + ':0';
    rows.set(key, (rows.get(key) || 0) + ms);
    continue;
  }
  const sum = node.positionTicks.reduce((n, t) => n + t.ticks, 0) || 1;
  for (const tick of node.positionTicks) {
    const key = tick.line + ':' + (tick.column ?? 0);
    rows.set(key, (rows.get(key) || 0) + tick.ticks * ms / sum);
  }
}
console.log('total ' + total.toFixed(0) + ' ms, ' + target + ' ' + matched.toFixed(0) + ' ms');
for (const [key, ms] of [...rows].sort((a, b) => b[1] - a[1]).slice(0, top)) {
  const [line, column] = key.split(':').map(Number);
  const text = source[line - 1] || '';
  const from = Math.max(0, column - 70), to = Math.min(text.length, column + 90);
  console.log((100 * ms / total).toFixed(2).padStart(5) + '% ' + ms.toFixed(0).padStart(5) + ' ms  ' + line + ':' + column + '  …' + text.slice(from, to) + '…');
}
