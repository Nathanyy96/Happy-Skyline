'use strict';
/* More branches: extra airframes, armour, missile trucks, supply columns and battlefield rescue. */
const assert = require('node:assert/strict');
require('./dist/war');
require('./dist/war-industry');
const D = BayfrontDefense, M = BayfrontMunicipal, F = BayfrontFine;
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('PASS ' + name); };
const tick = (c, t) => { for (let i = 0; i < Math.round(t * 20); i++) c.step(.05); };
const until = (c, fn, limit = 20000) => { for (let i = 0; i < limit; i++) { if (fn()) return true; c.step(.05); } return fn(); };
function build(c, type, x, y, rotation = 0) { const p = c.planLot(type, x, y, rotation); assert(p.ok, type + ': ' + p.reason); const r = c.buildLot(p); assert(r.ok, r.reason); return r.lot; }
function unit(c, l, kind, at) {
  const ids = [], point = at || { x: l.x + l.w / 2, y: l.y + l.h - 2 };
  for (let i = 0; i < D.TYPES[kind].crew; i++) {
    const p = { id: c.sim.s.nextPerson++, external: true, health: 100, jobId: null, worker: false, x: point.x, y: point.y, state: 'WORKING', route: [], index: 0, d: 0 };
    c.sim.s.people.push(p); ids.push(p.id);
  }
  return D.newUnit(c.sim, kind, 'player', point, ids, l.id);
}
function fixture() { const c = M.createNew(11); c.setDefensePolicy('attacks', false); c.s.development.nextArrival = 1e9; c.s.funds = 200000; return c; }

const NEW_KINDS = ['heavygunship', 'atgmheli', 'armedscout', 'medevacheli', 'supplyheli', 'tankdestroyer', 'trackedapc', 'mrap', 'missiletruck', 'ammotruck', 'recoverytruck', 'medevactruck', 'rescueteam'];

test('the new branches exist as real unit types with matching roles', () => {
  for (const kind of NEW_KINDS) {
    const spec = D.TYPES[kind];
    assert(spec, kind + ' is missing');
    assert(spec.name && spec.cost > 0 && spec.crew >= 1 && spec.hp > 0, kind + ' is incomplete');
  }
  for (const kind of ['heavygunship', 'atgmheli', 'armedscout', 'medevacheli', 'supplyheli']) assert(D.TYPES[kind].air, kind + ' should fly');
  for (const kind of ['tankdestroyer', 'trackedapc', 'mrap']) assert(!D.TYPES[kind].air && D.TYPES[kind].damage > 0, kind + ' should be ground armour');
  assert.equal(D.TYPES.tankdestroyer.armorPierce, true);
  assert.equal(D.TYPES.atgmheli.armorPierce, true);
  assert.equal(D.TYPES.missiletruck.ammoType, 'missiles');
  for (const kind of ['supplyheli', 'ammotruck']) { assert.equal(D.TYPES[kind].support, 'supply'); assert(D.TYPES[kind].cargo > 0); }
  for (const kind of ['medevacheli', 'medevactruck', 'rescueteam']) { assert.equal(D.TYPES[kind].support, 'medic'); assert(D.TYPES[kind].evac > 0); }
  assert.equal(D.TYPES.recoverytruck.support, 'repair');
  // Four flying machines now deal damage, so a battle is not one helicopter type against another.
  const armedAir = Object.values(D.TYPES).filter(t => t.air && t.damage > 0).length;
  assert(armedAir >= 7, 'expected several armed airframes, found ' + armedAir);
});

test('a supply column hands real ammunition to a dry unit and forgets the money-free refill', () => {
  const c = fixture();
  const b = build(c, 'barracks', 20, 86, 2);
  assert(until(c, () => !b.construction, 600));
  const depot = F.local(b, b.w - 2, b.h - 2);
  const truck = unit(c, b, 'ammotruck', depot);
  const tank = unit(c, b, 'tank', { x: depot.x + 3, y: depot.y });
  tank.ammo = 2; tank.state = 'READY'; truck.state = 'READY';
  tick(c, 3);
  assert.equal(truck.cargo + (tank.ammo - 2), D.TYPES.ammotruck.cargo, 'delivered shells should come out of the truck cargo');
  assert(tank.ammo > 2, 'the supply column delivered nothing');
  assert(truck.cargo < D.TYPES.ammotruck.cargo, 'the truck cargo never shrank');
  assert(c.sim.s.events.some(e => e.type === 'FieldResupply' && e.unitId === tank.id && e.by === truck.id), 'no field resupply was recorded');
});

test('an empty supply truck loads from the barracks magazine instead of inventing shells', () => {
  const c = fixture();
  const b = build(c, 'barracks', 20, 86, 2);
  assert(until(c, () => !b.construction, 600));
  const mag = D.magazineFor(b);
  mag.ammo = 50;
  const truck = unit(c, b, 'ammotruck', F.local(b, b.w - 2, b.h - 2));
  truck.cargo = 0; truck.cargoMissiles = 0; truck.state = 'READY';
  tick(c, 3);
  assert(truck.cargo > 0, 'the truck never loaded at the magazine');
  assert.equal(truck.cargo + mag.ammo, 50, 'shells appeared or vanished during loading');
  assert(c.sim.s.events.some(e => e.type === 'FieldSupplyLoaded' && e.unitId === truck.id));
});

test('medics at the scene evacuate casualties instead of leaving them for a civilian ambulance', () => {
  const c = fixture();
  const b = build(c, 'barracks', 20, 86, 2);
  assert(until(c, () => !b.construction, 600));
  const site = F.local(b, b.w - 2, b.h - 2);
  const medic = unit(c, b, 'medevactruck', site);
  medic.state = 'READY';
  const tank = unit(c, b, 'tank', { x: site.x + 2, y: site.y });
  tank.state = 'READY';
  const crewBefore = tank.crewIds.slice();
  D.applyCombatDamage(c.sim, tank, 9999, { armorPierce: true });
  const wounded = crewBefore.map(id => c.sim.person(id)).filter(p => p && !p.deceased);
  assert(wounded.length >= 1, 'nobody survived to be evacuated');
  for (const p of wounded) {
    assert.equal(p.state, 'DEFENSE_RECOVERY', 'the wounded person still waits for a civilian ambulance');
    assert(p.combatWound?.evacuatedAt, 'no field evacuation was recorded');
  }
  assert(!c.sim.s.civic.tasks.some(t => t.role === 'ambulance' && wounded.some(p => t.patientId === p.id)), 'a civilian ambulance was requested anyway');
  assert(c.sim.s.events.some(e => e.type === 'FieldCasualtiesEvacuated'));
  assert.equal(medic.evacuated, wounded.length);
  tick(c, 65);
  for (const p of wounded) {
    assert.equal(p.combatWound, undefined, 'the evacuated casualty never recovered');
    assert.equal(p.health, 100);
  }
  assert(c.sim.s.events.some(e => e.type === 'CombatWoundFieldTreated'));
});

test('without a medic the same casualties still go through the civilian ambulance system', () => {
  const c = fixture();
  const b = build(c, 'barracks', 20, 86, 2);
  assert(until(c, () => !b.construction, 600));
  const tank = unit(c, b, 'tank');
  tank.state = 'READY';
  const crew = tank.crewIds.slice();
  D.applyCombatDamage(c.sim, tank, 9999, { armorPierce: true });
  const wounded = crew.map(id => c.sim.person(id)).filter(p => p && !p.deceased);
  assert(wounded.length >= 1);
  for (const p of wounded) assert(p.medicalTaskId || p.state === 'MEDICAL_WAITING', 'the casualty was not handed to the ambulance service');
  assert(c.sim.s.civic.tasks.some(t => t.role === 'ambulance'));
});

test('the automatic order actually includes every new branch', () => {
  const order = D.ARMY_COMPOSITION;
  assert(Array.isArray(order) && order.length > 40, 'the mixed order is missing or too short');
  assert.equal(new Set(order).size, order.length, 'a branch appears twice in the order');
  for (const kind of order) assert(D.TYPES[kind], 'the order asks for an unknown unit type: ' + kind);
  for (const kind of NEW_KINDS) assert(order.includes(kind), kind + ' is never built automatically');
  // A barracks finishes its line units before the logistics column, but the column is not last.
  const supply = order.indexOf('ammotruck'), heavy = order.indexOf('heavytank'), air = order.indexOf('heavygunship');
  assert(supply > 0 && supply < heavy, 'the supply column should reach the front before the heavy tanks');
  assert(air > heavy, 'the extra gunships should come after the heavy armour');
});

test('motorpool mechanics repair only a vehicle that reaches the staffed shop', () => {
  const c = fixture();
  const barracks = build(c, 'barracks', 20, 86, 2);
  const yard = build(c, 'motorpool', 72, 86, 2);
  delete barracks.construction;
  delete yard.construction;
  c.rebuild();
  const tank = unit(c, barracks, 'tank', F.local(barracks, barracks.w - 2, barracks.h - 2));
  tank.hp = D.TYPES.tank.hp - 6;
  const start = tank.hp;
  tick(c, 7);
  assert.equal(tank.hp, start);
  const bay = F.local(yard, yard.w - 2, yard.h - 2);
  tank.parkLotId = yard.id;
  assert(D.routeUnit(c.sim, tank, bay, 'defense_motorpool', [yard.id]));
  assert(until(c, () => tank.state === 'READY', 4000));
  tick(c, 7);
  assert.equal(tank.hp, start);
  c.sim.s.people.push({
    ...BayfrontSimulation.door(yard), id: c.sim.s.nextPerson++, ageYears: 30,
    education: 2, worker: true, jobId: yard.id, state: 'WORKING', health: 100,
    route: [], index: 0, d: 0
  });
  c.sim.peopleGroupClock = -1;
  tick(c, 7);
  assert.equal(tank.hp, D.TYPES.tank.hp);
  assert.equal(BayfrontOperations.op(yard).completed, 1);
  const garage = F.local(barracks, barracks.w - 2, barracks.h - 2);
  assert(D.routeUnit(c.sim, tank, garage, 'defense_guard'), 'the vehicle must be able to leave the motorpool');
});

console.log(passed + ' military branch checks passed');
