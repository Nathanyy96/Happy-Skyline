'use strict';
// Aggregate cpu-profile self time by function@file:line.
const fs = require('fs');
const p = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const byFn = new Map();
for (const n of p.nodes) {
  const hits = n.hitCount || 0;
  if (!hits) continue;
  const cf = n.callFrame;
  const file = (cf.url || '').split('/').pop() + ':' + cf.lineNumber;
  const key = (cf.functionName || '(anon)') + ' @ ' + file;
  byFn.set(key, (byFn.get(key) || 0) + hits);
}
if (process.argv[3] === 'total') {
  const parent = new Map();
  for (const n of p.nodes) for (const ch of n.children || []) parent.set(ch, n.id);
  const info = new Map();
  for (const n of p.nodes) info.set(n.id, (n.callFrame.functionName || '(anon)') + ' @ ' + (n.callFrame.url || '').split('/').pop() + ':' + n.callFrame.lineNumber);
  const tot = new Map();
  let grand = 0;
  p.samples.forEach((leaf, i) => {
    const dt = p.timeDeltas[i] || 0; grand += dt;
    let id = leaf; const seen = new Set();
    while (id != null && !seen.has(id)) { seen.add(id); tot.set(info.get(id), (tot.get(info.get(id)) || 0) + dt); id = parent.get(id); }
  });
  const arr2 = [...tot.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30);
  for (const [k, v] of arr2) console.log((v / 1000).toFixed(0) + 'ms', (100 * v / grand).toFixed(1) + '%', k);
  process.exit(0);
}
const arr = [...byFn.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30);
const total = [...byFn.values()].reduce((a, b) => a + b, 0);
for (const [k, v] of arr) console.log(v, (100 * v / total).toFixed(1) + '%', k);
