'use strict';
// Untriggered mines must not stay in the city forever: they are swept once the war is over
// or no enemy units remain, while other fieldworks are kept as fortifications.
const assert = require('node:assert/strict');
require('./dist/war');
const M = BayfrontMunicipal, D = BayfrontDefense;
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('PASS ' + name); };
const tick = (c, seconds) => { for (let i = 0; i < seconds * 20; i++) c.step(.05); };

test('mines are cleared when no enemy units remain, other fieldworks stay', () => {
  const c = M.createNew(11);
  c.setDefensePolicy('attacks', false);
  const s = D.ensure(c.sim);
  s.fields.push({ id: 'F1', kind: 'mine', side: 'player', x: 50, y: 80, hp: 40, laidAt: 0 });
  s.fields.push({ id: 'F2', kind: 'mine', side: 'player', x: 60, y: 90, hp: 40, laidAt: 0 });
  s.fields.push({ id: 'F3', kind: 'wire', side: 'player', x: 70, y: 90, hp: 40, laidAt: 0 });
  tick(c, 40);
  assert.equal(s.fields.filter(f => f.kind === 'mine').length, 0, 'unexploded mines were left behind');
  assert.equal(s.fields.filter(f => f.kind === 'wire').length, 1, 'passive wire fortification was removed');
  assert(s.events.some(e => e.type === 'MinefieldsCleared' && e.count === 2), 'the sweep was not recorded');
});

test('laying and manually removing a field still works', () => {
  const c = M.createNew(11);
  c.setDefensePolicy('attacks', false);
  const s = D.ensure(c.sim);
  s.fields.push({ id: 'F9', kind: 'mine', side: 'player', x: 50, y: 80, hp: 40, laidAt: 0 });
  assert(c.removeField('F9').ok);
  assert.equal(s.fields.length, 0);
});

console.log(passed + ' minefield clearance checks passed');
