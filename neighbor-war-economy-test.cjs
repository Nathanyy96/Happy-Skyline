'use strict';
// The computer town must lay a complete road grid, keep upgrading facilities, produce combat
// resources and actually declare war instead of waiting for the player to attack first.
const assert = require('node:assert/strict');
require('./dist/war');
const M = BayfrontMunicipal, D = BayfrontDefense;
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('PASS ' + name); };
const tick = (c, seconds) => { for (let i = 0; i < seconds * 20; i++) c.step(.05); };

const city = M.createNew(11);
assert(city.buildLot(city.planLot('highres', 34, 64)).ok);
tick(city, 1300);
const n = D.ensure(city.sim).neighbor, s = D.ensure(city.sim);

test('the computer town pre-plans a complete avenue and cross-street grid', () => {
  assert(n.roads.length >= 9, 'only ' + n.roads.length + ' planned roads');
  const horizontal = y => n.roads.some(r => r.a.y === r.b.y && Math.abs(r.a.y - y) < .1);
  const vertical = x => n.roads.some(r => r.a.x === r.b.x && Math.abs(r.a.x - x) < .1);
  assert(horizontal(10) && horizontal(80) && horizontal(150) && horizontal(220) && horizontal(270), 'missing horizontal avenue');
  assert(vertical(-272) && vertical(-180) && vertical(-60) && vertical(-35), 'missing vertical collector');
});

test('computer facilities keep developing above their first level', () => {
  const upgraded = n.buildings.filter(l => (l.level || 1) > 1);
  assert(upgraded.length >= 4, 'only ' + upgraded.length + ' upgraded facilities');
  assert(upgraded.every(l => l.integrity === 100 && !l.construction), 'an upgrade broke a working facility');
});

test('the computer town produces ammunition, missiles and rations for its army', () => {
  assert(n.ammo > 0, 'no ammunition stock: ' + n.ammo);
  assert(n.missiles > 0, 'no missile stock: ' + n.missiles);
  assert(n.rations > 0, 'no ration stock: ' + n.rations);
});

test('the computer town declares war and sends prepared units without being attacked', () => {
  assert(n.warDeclaredAt > 0, 'the neighbour never declared war');
  assert(s.raids.length > 0, 'the neighbour never prepared a raid');
  const raid = s.raids[0];
  assert(raid.unitIds.length >= 6, 'raid used only ' + raid.unitIds.length + ' units');
  assert(raid.unitIds.every(id => s.units.some(u => u.id === id && u.side === 'neighbor')), 'raid contains fabricated units');
});

console.log(passed + ' neighbour road, development, combat-resource and war-declaration checks passed');
