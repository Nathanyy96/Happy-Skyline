const M = require('../dist/municipal');
require('../dist/harbor');
const T = require('../dist/terrain');
const c = M.createNew(42);
function scan(label, xs, ys) {
  const reasons = new Map(); let total = 0, ok = 0;
  for (const y of ys) for (const x of xs) {
    total++; let done = false;
    for (const rot of [0, 1, 2, 3]) { const p = c.planLot('harbor', x, y, rot); if (p.ok) { ok++; done = true; break; } }
    if (!done) { const p = c.planLot('harbor', x, y, 0); const k = p.reason || '(no reason)'; reasons.set(k, (reasons.get(k) || 0) + 1); }
  }
  console.log(label, 'clicks', total, 'buildable', ok);
  console.log([...reasons.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4));
}
const bay = c.s.terrain.startBay;
scan('starter bay', [...Array(60)].map((_, i) => 20 + i * 3), [...Array(60)].map((_, i) => bay.y - 90 + i * 3));
const oceanXs = []; for (let x = 1040; x < 1130; x += 4) oceanXs.push(x);
scan('ocean coast', oceanXs, [...Array(40)].map((_, i) => 300 + i * 20));
