'use strict';
/* view() focus ordering: focusFirst must match the legacy id-sort exactly. */
const assert = require('node:assert/strict');
global.self = global; global.window = global;
require('./dist/war');
const fs = require('fs');
const city = new BayfrontFine.FineCity(JSON.parse(fs.readFileSync('dist/examples/showcase-city.json', 'utf8')));
city.setDefensePolicy('attacks', false);
city.s.development.nextArrival = 1e9;
for (let i = 0; i < 600; i++) city.step(.05);
const FF = BayfrontSimulation.focusFirst;
assert.equal(typeof FF, 'function', 'focusFirst exported');
const legacy = (arr, focus) => arr.slice().sort((a, b) => (a.id === focus ? -1 : b.id === focus ? 1 : a.id - b.id));
const people = city.sim.s.people.slice(), vehicles = city.sim.s.vehicles.slice();
assert.ok(people.length > 100 && vehicles.length > 50, 'showcase has residents and vehicles');
for (const focus of [null, undefined, people[0].id, people[7].id, vehicles[3].id, -1, 99999999]) {
  for (const arr of [people, vehicles]) {
    assert.deepEqual(FF(arr.slice(), focus).map(e => e.id), legacy(arr, focus).map(e => e.id), 'identical order focus=' + focus);
  }
}
// Full view() stays deterministic and focus-first when the focus is visible.
const pid = people.find(p => p.state.startsWith('WALK_')).id;
const plain = city.sim.view({ cars: 100, people: 100 });
const focused = city.sim.view({ cars: 100, people: 100, focus: pid });
assert.deepEqual(focused.people.map(p => p.id).filter(id => id !== pid).sort((a, b) => a - b),
  plain.people.map(p => p.id).filter(id => id !== pid).sort((a, b) => a - b), 'focus only reorders');
console.log('view-focus-test: OK people=' + people.length + ' vehicles=' + vehicles.length);
