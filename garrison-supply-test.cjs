'use strict';
/* Peacetime ammunition runs: trucks must fill barracks magazines without a war. */
const assert = require('node:assert/strict');
require('./dist/war');
require('./dist/war-industry');
require('./dist/logistics');
require('./dist/game-mode');
const D = BayfrontDefense, O = BayfrontOperations, M = BayfrontMunicipal, W = BayfrontWar;
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('PASS ' + name); };
const tick = (c, t) => { for (let i = 0; i < Math.round(t * 20); i++) c.step(.05); };
const until = (c, fn, limit = 160000) => { for (let i = 0; i < limit; i++) { if (fn()) return true; c.step(.05); } return fn(); };
function build(c, type, x, y, rotation = 2) { const p = c.planLot(type, x, y, rotation); assert(p.ok, type + ': ' + p.reason); const r = c.buildLot(p); assert(r.ok, r.reason); return r.lot; }
function staff(c, l, n = 3) { for (let i = 0; i < n; i++) { const p = { id: c.sim.s.nextPerson++, homeId: null, jobId: l.id, state: 'WORKING', health: 100, worker: true, ageYears: 30, settled: true, education: 2, x: l.x + l.w / 2, y: l.y + l.h - 2, route: [], index: 0, d: 0, wallet: { cash: 0 } }; c.sim.s.people.push(p); } }
function crewPerson(c, at) { const p = { id: c.sim.s.nextPerson++, external: true, health: 100, jobId: null, worker: false, x: at.x, y: at.y, state: 'WORKING', route: [], index: 0, d: 0 }; c.sim.s.people.push(p); return p.id; }
function unit(c, kind, l) { const at = { x: l.x + l.w / 2, y: l.y + l.h - 2 }, ids = []; for (let i = 0; i < D.TYPES[kind].crew; i++) ids.push(crewPerson(c, at)); return D.newUnit(c.sim, kind, 'player', at, ids, l.id); }
function fixture() {
  const c = M.createNew(11);
  c.setDefensePolicy('attacks', false);
  c.s.development.nextArrival = 1e9;
  c.s.funds = 900000;
  for (const [a, b] of [[{ x: 116, y: 80 }, { x: 116, y: 120 }], [{ x: 20, y: 120 }, { x: 116, y: 120 }], [{ x: 20, y: 112 }, { x: 180, y: 112 }]]) {
    const p = c.planRoad('twoway', a, b); if (p.ok) c.buildRoad(p);
  }
  return c;
}
function grown() {
  const c = fixture();
  const ind = build(c, 'ind', 20, 86), arsenal = build(c, 'arsenal', 46, 86), barracks = build(c, 'barracks', 70, 86);
  for (let i = 0; i < 40000 && [ind, arsenal, barracks].some(l => l.construction); i++) c.step(.05);
  staff(c, ind, 6); staff(c, arsenal, 3); staff(c, barracks, 5);
  return { c, ind, arsenal, barracks };
}

test('a supply truck carries shells from the ammunition depot into the barracks magazine', () => {
  const { c, arsenal, barracks } = grown();
  assert(until(c, () => (BayfrontDefense.arsenalStock(arsenal).ammo || 0) > 20), 'the depot never produced shells');
  const truck = unit(c, 'supplywagon', barracks);
  assert(until(c, () => D.magazineFor(barracks).ammo > 0), 'the barracks magazine stayed empty: ' + (truck.logisticsStatus || 'no status'));
  assert(D.magazineFor(barracks).ammo > 0);
  assert(truck.logisticsStatus || truck.garrisonStatus, 'the truck should report what it is doing');
});

test('peacetime runs need no campaign, no enemy and no military funds beyond the truck', () => {
  const { c, barracks } = grown();
  const truck = unit(c, 'ammotruck', barracks);
  tick(c, 240);
  assert.equal(c.sim.s.war.campaign.state, 'IDLE');
  assert(D.magazineFor(barracks).ammo > 0 || truck.logisticsStatus, 'the truck should report its peacetime run');
  assert.equal(c.sim.s.defense.units.filter(u => u.side === 'neighbor').length, 0);
});

test('shut depots stop the run instead of inventing ammunition', () => {
  const { c, arsenal, barracks } = grown();
  const truck = unit(c, 'supplywagon', barracks);
  tick(c, 120);
  const before = D.magazineFor(barracks).ammo;
  arsenal.municipalClosed = true;
  const stock = D.arsenalStock(arsenal);
  stock.ammo = 0; stock.missiles = 0;
  tick(c, 240);
  assert.equal(D.magazineFor(barracks).ammo, before, 'a closed depot must not add shells');
});
test('a cashless gun factory receives paid raw goods and its production reaches a barracks by truck', () => {
  const c = fixture();
  BayfrontMode.set(c, 'war');
  const barracks = build(c, 'barracks', 20, 86), gun = build(c, 'gunfactory', 72, 86);
  delete barracks.construction;
  delete gun.construction;
  c.rebuild();
  c.step(.05);
  staff(c, gun, 4);
  for(const person of c.sim.s.people.filter(p=>p.jobId===gun.id))person.timer=1000;
  gun.company.cash = 0;
  assert(c.allocateMilitaryFunds(500).ok);
  const truck = unit(c, 'ammotruck', barracks);
  truck.cargo = 0;
  truck.cargoMissiles = 0;
  assert(until(c, () => D.magazineFor(barracks).ammo > 0, 10000), truck.logisticsStatus);
  const purchase = c.sim.s.events.find(e => e.type === 'FactoryMunitionsPurchased' && e.lotId === gun.id);
  assert(purchase && purchase.amount > 0);
  assert.equal(purchase.cost, D.ensure(c.sim).budget.spent);
  assert(Math.abs(O.op(gun).output - O.op(gun).stock.ammo - D.magazineFor(barracks).ammo - truck.cargo) < .02);
  assert(c.sim.s.events.some(e => e.type === 'GarrisonSuppliesLoaded' && e.unitId === truck.id && e.lotId === gun.id));
});
console.log(passed + ' peacetime ammunition checks passed');
