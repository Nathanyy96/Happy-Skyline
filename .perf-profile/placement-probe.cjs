const M = require('../dist/municipal');
const T = globalThis.BayfrontTerrain || require('../dist/terrain');
globalThis.BayfrontTerrain = T;

function count(map, key, n = 1) { map.set(key, (map.get(key) || 0) + n); }

// 1) Harbour placement around the starter bay shoreline.
const c = M.createNew(42);
const bay = c.s.terrain.startBay;
const harborReasons = new Map();
let harborOk = 0, harborTotal = 0;
for (let y = bay.y - 120; y < bay.y + 120; y += 3) {
  for (let x = 20; x < bay.x + 120; x += 3) {
    for (const rot of [0, 1, 2, 3]) {
      harborTotal++;
      const p = c.planLot('harbor', x, y, rot);
      if (p.ok) { harborOk++; harborReasons.set('OK', (harborReasons.get('OK') || 0) + 1); break; }
      if (rot === 3) count(harborReasons, p.reason || '(no reason)');
    }
  }
}
console.log('harbor attempts', harborTotal, 'ok', harborOk);
console.log([...harborReasons.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6));

// 2) How much land is actually blocked by the slope rule?
const slope = new Map(); let land = 0, blocked = 0;
for (let y = 20; y < c.s.n - 20; y += 17) {
  for (let x = 20; x < c.s.n - 20; x += 17) {
    if (c.water(x, y)) continue;
    if (!T.owned(c.s, x, y)) continue;
    land++;
    const p = c.planLot('ind', x, y, 0);
    if (p.ok) continue;
    blocked++;
    count(slope, p.reason || '(no reason)');
  }
}
console.log('land samples', land, 'not placeable', blocked);
console.log([...slope.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6));
const heights = [];
for (let x = 300; x < 1100; x += 40) for (let y = 300; y < 1100; y += 40) if (!c.water(x, y)) heights.push(c.terrainHeight(x, y));
heights.sort((a, b) => a - b);
console.log('terrain heights on high ground: min', heights[0]?.toFixed(2), 'max', heights.at(-1)?.toFixed(2));
