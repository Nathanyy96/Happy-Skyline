'use strict';
// Player no longer needs to place fieldworks by hand: with military funds and a
// builder unit near a defended lot, the game lays mines, wire, tank traps,
// sandbags and trenches on its own. Manual layField/removeField keep working.
const assert = require('node:assert/strict');
require('./dist/defense');
const M = BayfrontMunicipal, D = BayfrontDefense, S = BayfrontSimulation;
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('PASS ' + name); };
const tick = (c, seconds) => { for (let i = 0; i < seconds * 20; i++) c.step(.05); };
const COSTS = { mine: 140, wire: 90, sandbag: 160, trench: 200, tanktrap: 120 };
function setup() {
  const c = M.createNew(11);
  c.setDefensePolicy('attacks', false);
  const l = c.buildLot(c.planLot('barracks', 20, 86, 2)).lot || c.s.lots.find(l => l.type === 'barracks');
  const s = D.ensure(c.sim);
  s.budget = { balance: 5000, allocated: 5000, spent: 0 };
  const fc = S.front(l);
  const pid = c.sim.s.nextPerson++;
  c.sim.s.people.push({ id: pid, x: fc.x, y: fc.y, route: [], index: 0, d: 0 });
  D.newUnit(c.sim, 'stinger', 'player', { x: fc.x, y: fc.y }, [pid], l.id);
  return { c, s };
}
test('auto fieldworks default on for new cities and old saves', () => {
  const { s } = setup();
  assert.equal(s.policy.autoFields, true);
  const old = new BayfrontFine.FineCity(JSON.parse(require('fs').readFileSync('dist/examples/defense-city.json', 'utf8')));
  assert.equal(D.ensure(old.sim).policy.autoFields, true);
  assert.equal(old.setDefensePolicy('autoFields', false), true);
  assert.equal(old.setDefensePolicy('autoFields', true), true);
  assert.equal(old.setDefensePolicy('nope', true), false);
});
test('game lays fortifications by itself with funds and a builder nearby', () => {
  const { c, s } = setup();
  tick(c, 120);
  assert(s.fields.length > 0, 'nothing was auto-placed');
  assert(s.fields.every(f => f.auto && f.builders && f.builders.length > 0), 'auto fields must record builders');
  const spent = s.fields.reduce((n, f) => n + COSTS[f.kind], 0);
  assert.equal(s.budget.spent, spent, 'budget spending must match field costs exactly');
  assert.equal(s.budget.balance, 5000 - spent);
  let minD = Infinity;
  for (let i = 0; i < s.fields.length; i++) for (let j = i + 1; j < s.fields.length; j++)
    minD = Math.min(minD, Math.hypot(s.fields[i].x - s.fields[j].x, s.fields[i].y - s.fields[j].y));
  assert(minD > 1.99, 'fields overlap, min dist ' + minD);
  assert(s.events.some(e => e.type === 'FieldWorkAutoPlaced'), 'placement was not logged');
});
test('per-kind caps stop overbuilding, other kinds continue', () => {
  const { c, s } = setup();
  for (let i = 0; i < 12; i++) s.fields.push({ id: 'F9' + i, kind: 'wire', side: 'player', x: 200 + i * 5, y: 200, hp: 40, laidAt: 0 });
  tick(c, 60);
  assert.equal(s.fields.filter(f => f.kind === 'wire').length, 12, 'wire cap was exceeded');
  assert(s.fields.some(f => f.kind !== 'wire'), 'other kinds should keep auto-placing');
});
test('switching auto off stops placement, switching on resumes', () => {
  const { c, s } = setup();
  c.setDefensePolicy('autoFields', false);
  tick(c, 60);
  assert.equal(s.fields.length, 0, 'fields placed while auto was off');
  c.setDefensePolicy('autoFields', true);
  tick(c, 60);
  assert(s.fields.length > 0, 'nothing placed after re-enabling');
});
test('auto placement is deterministic across identical runs', () => {
  const { c } = setup();
  tick(c, 20);
  const snap = c.serialize();
  const a = new BayfrontFine.FineCity(JSON.parse(snap)), b = new BayfrontFine.FineCity(JSON.parse(snap));
  tick(a, 100); tick(b, 100);
  assert.equal(a.serialize(), b.serialize());
});
console.log(passed + ' auto fieldwork checks passed');
