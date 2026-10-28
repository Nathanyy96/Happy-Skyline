// The eastern plateau used to be blocked by 34 m ridges that no footprint could sit on.
// These checks pin the new contract: bought land is buildable, relief stays gentle.
const assert = require('node:assert/strict'), M = require('./dist/municipal'), T = require('./dist/terrain');
require('./dist/harbor');
let passed = 0; const test = (name, f) => { f(); passed++; console.log('PASS ' + name); };

test('bought high ground is buildable instead of blocked by an unbuildable grade', () => {
  const c = M.createNew(42);
  const locked = c.planLot('ind', 660, 660, 0);
  assert(!locked.ok);
  assert(locked.reason.includes('土地'));
  for (const id of [2, 10, 18, 26, 27]) assert(c.buyLand(id).ok, 'land purchase ' + id);
  let placed = 0;
  for (let x = 590; x < 760; x += 7) for (let y = 590; y < 760; y += 7) {
    if (c.water(x, y)) continue;
    const p = c.planLot('ind', x, y, 0);
    assert(p.ok, p.reason + ' at ' + x + ',' + y);
    placed++;
  }
  assert(placed > 500, 'expected a broad buildable plateau, got ' + placed);
});

test('terrain relief stays gentle: no footprint on any owned parcel is too steep', () => {
  const c = M.createNew(7);
  const owned = c.s.land.owned.slice();
  c.s.land.owned = [...Array(64).keys()];
  let steep = 0, land = 0;
  for (let x = 20; x < c.s.n - 20; x += 23) for (let y = 20; y < c.s.n - 20; y += 23) {
    if (c.water(x, y)) continue;
    land++;
    const p = c.planLot('heavy', x, y, 0);
    if (!p.ok && p.reason.includes('坡度')) steep++;
  }
  c.s.land.owned = owned;
  assert.equal(steep, 0);
  assert(land > 1000, 'sampled land ' + land);
});

test('heights stay below one metre, so relief is visible but never a wall', () => {
  const c = M.createNew(42);
  let highest = 0;
  for (let x = 300; x < 1100; x += 13) for (let y = 300; y < 1100; y += 13) {
    if (c.water(x, y)) continue;
    highest = Math.max(highest, c.terrainHeight(x, y));
  }
  assert(highest > .2, 'plateau should still undulate, got ' + highest);
  assert(highest < 1, 'relief must stay under one metre, got ' + highest);
});

test('coastal bases judge only their dry corners and still find a legal quay', () => {
  const c = M.createNew(42), b = c.s.terrain.startBay;
  let buildable = 0;
  for (let y = b.y - 60; y < b.y + 60; y += 4) for (let x = 30; x < b.x; x += 4) {
    for (const rot of [0, 1, 2, 3]) if (c.planLot('harbor', x, y, rot).ok) { buildable++; break; }
  }
  assert(buildable > 100, 'expected legal quays along the bay, got ' + buildable);
});

console.log(passed + ' buildable-terrain checks passed');
