'use strict';
// Infantry fights on its own: fresh squads board nearby carriers without orders,
// squads ordered to hold stay put, and squads next to a knocked-out enemy vehicle
// automatically strip its ammunition and cash, then hijack the vehicle itself.
const assert = require('assert/strict');
require('./dist/war');
const D = BayfrontDefense, F = BayfrontFine, S = BayfrontSimulation;
let passed = 0;
const test = (n, f) => { f(); console.log('PASS ' + n); passed++ },
  tick = (c, n) => { for (let i = 0; i < n * 20; i++) c.step(.05); };
function fixture() {
  const c = BayfrontMunicipal.createNew(11);
  c.setDefensePolicy('attacks', false);
  const b = c.buildLot(c.planLot('barracks', 20, 86, 2)).lot;
  assert(b);
  c.s.development.nextArrival = 1e9;
  const n = c.sim.s.defense.neighbor;
  n.nextArrival = n.nextDecision = n.nextDeployment = 1e9;
  return { c, b };
}
function unit(c, b, kind, side, at) {
  const ids = [];
  for (let i = 0; i < D.TYPES[kind].crew; i++) {
    const p = { id: c.sim.s.nextPerson++, external: true, health: 100, jobId: side === 'player' ? b.id : null, worker: false, x: at.x, y: at.y, state: 'WORKING', route: [], index: 0, d: 0 };
    c.sim.s.people.push(p); ids.push(p.id);
  }
  return D.newUnit(c.sim, kind, side, at, ids, side === 'player' ? b.id : null);
}
test('fresh player infantry boards a nearby carrier on its own', () => {
  const { c, b } = fixture(), at = F.local(b, b.w - 2, b.h - 2),
    carrier = unit(c, b, 'troopcarrier', 'player', at), troop = unit(c, b, 'infantry', 'player', at);
  for (let i = 0; i < 4000 && troop.state !== 'TRANSPORTED'; i++) c.step(.05);
  assert.equal(troop.state, 'TRANSPORTED');
  assert.equal(troop.transportUnitId, carrier.id);
});
test('infantry ordered to hold does not abandon its post to board', () => {
  const { c, b } = fixture(), at = F.local(b, b.w - 2, b.h - 2),
    carrier = unit(c, b, 'troopcarrier', 'player', at), troop = unit(c, b, 'infantry', 'player', at);
  troop.guardPoint = { x: at.x, y: at.y };
  tick(c, 10);
  assert.equal(troop.state, 'READY');
  assert(!troop.transportUnitId && !troop.boardingCarrierId);
});
test('infantry strips a wreck and hijacks the enemy vehicle by itself', () => {
  const { c, b } = fixture(),
    troop = unit(c, b, 'infantry', 'player', { x: 50, y: 80 }),
    wreck = unit(c, b, 'tank', 'neighbor', { x: 52, y: 80 });
  troop.ammo = 5; troop.guardPoint = { x: 50, y: 80 };
  D.applyCombatDamage(c.sim, wreck, 999);
  assert.equal(wreck.state, 'DISABLED');
  wreck.ammo = 10; wreck.cash = 100;
  const funds = c.s.funds, personId = troop.personId;
  tick(c, 9);
  assert(troop.ammo > 5, 'wreck ammunition was never seized');
  assert(c.s.funds > funds, 'wreck cash was never seized');
  const s = D.ensure(c.sim), taken = s.units.find(u => u.id === wreck.id);
  assert(taken && taken.side === 'player', 'wreck was never hijacked');
  assert.equal(taken.state, 'READY');
  assert(taken.hp > 0 && taken.depotId === b.id);
  assert.deepEqual(taken.crewIds, [personId]);
  assert(!s.units.some(u => u.id === troop.id), 'hijacking squad was left behind as a duplicate');
  assert(c.sim.person(personId).defenseUnitId === taken.id);
  assert(s.events.some(e => e.type === 'EnemyVehicleHijacked' && e.unitId === taken.id));
});
console.log(passed + ' infantry automation and hijack checks passed');
