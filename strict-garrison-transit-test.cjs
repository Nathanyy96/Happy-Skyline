'use strict';
// Covers this round: strict 10-barrack offence / 5-barrack deploy+repair gating,
// factory auto-switching to the truck line, and ownership-independent transit ships.
const assert = require('node:assert/strict');
require('./dist/municipal'); require('./dist/war.js');
const M = BayfrontMunicipal, D = BayfrontDefense, N = BayfrontNeighbor, H = BayfrontHarbor;
const tick = (c, t) => { for (let i = 0; i < Math.round(t * 20); i++) c.step(.05); };
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('PASS ' + name); };

test('offence needs 10 finished working barracks; deploy needs 5 before it runs alongside repairs', () => {
  const c = M.createNew(11);
  c.setDefensePolicy('attacks', false);
  c.s.development.nextArrival = 1e9;
  const home = c.buildLot(c.planLot('res', 34, 64)); assert(home.ok);
  tick(c, 60);
  const n = D.ensure(c.sim).neighbor;
  const bases = () => n.buildings.filter(l => l.type === 'barracks' && !l.construction && l.integrity > 0 && !l.municipalClosed && !l.warDamage?.disabled);
  assert(bases().length < 10, 'fixture grew too fast for a strictness check');
  assert(!N.readiness(c.sim).ok, 'enemy claims offence-ready without 10 working barracks');
  assert(N.readiness(c.sim).missing.some(x => x.includes('軍營建造中')), 'missing message: ' + N.readiness(c.sim).missing.join('、'));
  assert(!N.prepareRaid(c.sim).ok, 'raid launched before 10 barracks finished');
  D.ensure(c.sim).units.filter(u => u.side === 'neighbor');
  const before = D.ensure(c.sim).units.filter(u => u.side === 'neighbor').length;
  for (let t = 0; t < 120; t += 5) tick(c, 5);
  assert.equal(D.ensure(c.sim).units.filter(u => u.side === 'neighbor').length, before, 'units deployed with fewer than 5 barracks: ' + N.ensure(c.sim).militaryStatus);
  assert(String(N.ensure(c.sim).militaryStatus).includes('5'), 'no 5-barrack gate message: ' + N.ensure(c.sim).militaryStatus);
});

test('auto factory switches an idle line to truck so company vans can actually roll out', () => {
  const c = BayfrontDevelopment.createStarter(true);
  const place = (type) => { for (let y = 84; y <= 200; y += 6) for (let x = 36; x <= 210; x += 6) for (const r of [0, 2]) { const p = c.planLot(type, x, y, r); if (p.ok) return c.buildLot(p); } assert(false, 'no room for ' + type); };
  const plant = place('autofactory'); assert(plant.ok, plant.reason);
  const shop = place('com'); assert(shop.ok, shop.reason);
  const mkWorker = (lot) => { const p = { id: c.sim.s.nextPerson++, jobId: lot.id, state: 'WORKING', timer: 100, x: lot.x, y: lot.y, route: [], index: 0, d: 0, worker: true, wallet: { cash: 0 } }; c.sim.s.people.push(p); };
  c.sim.updateWorld();
  for (let i = 0; i < 2; i++) c.sim.s.vehicles.push({ id: c.sim.s.nextVehicle++, vehicleType: 'sedan', modelKey: 'sedan', role: 'car', state: 'FOR_SALE', stockLotId: plant.lot.id, x: plant.lot.x, y: plant.lot.y, route: [], index: 0, d: 0 });
  for (let i = 0; i < 3; i++) { mkWorker(plant.lot); mkWorker(shop.lot); c.sim.vehicleEconomy(1); }
  const switched = c.sim.lot(plant.lot.id)?.company?.line === 'truck' || c.sim.s.events.some(e => e.type === 'FactoryLineAutoSwitched' && e.line === 'truck');
  assert(switched, 'idle factory never auto-switched to the truck line despite company demand');
  tick(c, 30);
});

test('international transit ships sail the deep east lane with no port and no land bought', () => {
  const c = M.createNew(7);
  assert.deepEqual(c.s.land.owned, [0, 1, 8, 9], 'starter deeds changed');
  assert(!c.s.lots.some(l => l.type === 'harbor'), 'starter city should have no harbour');
  tick(c, 700);
  const transit = c.sim.s.vehicles.filter(v => v.transit && v.state !== 'OUTSIDE');
  assert(transit.length > 0, 'no ownership-independent transit ship ever sailed');
  for (const s of transit) {
    assert(Math.abs(s.x - (c.s.n - 236)) < 1, 'transit ship left the deep lane: x=' + s.x);
    assert(c.water(s.x, s.y), 'transit lane is not water at y=' + s.y);
  }
  const stats = H.ensure(c.sim);
  assert(stats.transitDeparted > 0, 'transit departures were not counted');
});

test('every buildable has a real purpose string for the inspector', () => {
  const c = M.createNew(7);
  const missing = [];
  for (const type of Object.keys(Bayfront.CAT)) {
    if (['road', 'avenue', 'path', 'bus', 'erase'].includes(type)) continue;
    const l = { type, x: 0, y: 0, w: 8, h: 8, id: -1 };
    const before = c.s.lots.length;
    c.s.lots.push({ ...l, id: 99999, construction: true });
    const info = c.operationStatus(99999);
    c.s.lots.splice(before, 1);
    if (!info || !info.purpose || info.purpose === '依城市需求運作') missing.push(type);
  }
  assert(!missing.length, 'buildings without a real function: ' + missing.join(','));
});
console.log(passed + ' strict-garrison, truck-line, transit and building-purpose checks passed');
