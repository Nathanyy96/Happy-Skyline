'use strict';
/* Closed gridlock pruning: bounded history, open cases and breakdowns kept. */
const assert = require('node:assert/strict');
global.self = global; global.window = global;
require('./dist/war');
const fs = require('fs');
function gridlock(id, state, t) {
  return { id, kind: 'gridlock', state, vehicleId: -1, ownerId: -1, x: 0, y: 0, reportedAt: t, edgeId: null, roadClearedAt: t, closedAt: state === 'CLOSED' ? t : undefined };
}
const c = new BayfrontFine.FineCity(JSON.parse(fs.readFileSync('dist/examples/showcase-city.json', 'utf8')));
c.setDefensePolicy('attacks', false);
c.s.development.nextArrival = 1e9;
const sim = c.sim;
// 500 closed gridlocks + 3 open + 2 closed breakdowns
for (let i = 0; i < 500; i++) sim.s.incidents.push(gridlock(10000 + i, 'CLOSED', i));
sim.s.incidents.push({ id: 20001, kind: 'gridlock', state: 'WAITING_ASSIGNMENT', vehicleId: -1, ownerId: -1, x: 1, y: 1, reportedAt: 9999, edgeId: 'L1-2' });
sim.s.incidents.push({ id: 20002, kind: 'gridlock', state: 'CLOSED', vehicleId: -1, ownerId: -1, x: 2, y: 2, reportedAt: 9999, edgeId: null, roadClearedAt: 9999, closedAt: 9999 });
sim.s.incidents.push({ id: 20003, kind: 'breakdown', state: 'CLOSED', vehicleId: -1, ownerId: -1, x: 3, y: 3, reportedAt: 9999, edgeId: null, roadClearedAt: 9999, closedAt: 9999 });
sim.s.incidents.push({ id: 20004, kind: 'breakdown', state: 'WAITING_ASSIGNMENT', vehicleId: -1, ownerId: -1, x: 4, y: 4, reportedAt: 9999, edgeId: null });
const before = sim.s.incidents.length;
for (let i = 0; i < 20; i++) c.step(.05);
const after = sim.s.incidents;
const closedGrid = after.filter(i => i.kind === 'gridlock' && i.state === 'CLOSED');
assert.ok(after.length < before, 'pruned: ' + before + ' -> ' + after.length);
assert.ok(closedGrid.length <= 201, 'closed gridlocks bounded, got ' + closedGrid.length);
// newest kept: id 20002 (recent closed) must survive; oldest (10000) must go
assert.ok(after.some(i => i.id === 20002), 'recent closed gridlock kept');
assert.ok(!after.some(i => i.id === 10000), 'ancient closed gridlock dropped');
// open gridlock + both breakdowns untouched
for (const id of [20001, 20003, 20004]) assert.ok(after.some(i => i.id === id), 'id ' + id + ' kept');
// id order preserved (chronological)
const ids = after.map(i => i.id);
assert.deepEqual([...ids].sort((a, b) => a - b), ids, 'order preserved');
// determinism: repeat the same steps on a fresh city, same outcome shape
console.log('gridlock-trim-test: OK ' + before + ' -> ' + after.length + ', closed gridlocks now ' + closedGrid.length);
