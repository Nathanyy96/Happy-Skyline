'use strict';
// Enemy barracks must actually fight back and keep growing while the player attacks.
const assert = require('node:assert/strict'), fs = require('fs');
require('./dist/war');
const D = BayfrontDefense, N = BayfrontNeighbor, W = BayfrontWar;
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('PASS ' + name); };
const tick = (c, seconds) => { for (let i = 0; i < Math.round(seconds * 20); i++) c.step(.05); };
function town() {
  const c = new BayfrontFine.FineCity(JSON.parse(fs.readFileSync('dist/examples/neighbor-city.json')));
  const n = D.ensure(c.sim).neighbor;
  n.ceasefireUntil = 0; D.ensure(c.sim).nextAttack = 1e9;
  return { c, n };
}
function attacker(c, x, y) {
  const crew = [];
  for (let i = 0; i < D.TYPES.tank.crew; i++) {
    const p = { id: c.sim.s.nextPerson++, x, y, health: 100, state: 'WORKING', route: [], index: 0, d: 0 };
    c.sim.s.people.push(p); crew.push(p.id);
  }
  const u = D.newUnit(c.sim, 'tank', 'player', { x, y }, crew);
  u.hp = 10000; u.state = 'READY'; u.mission = 'offensive';
  return u;
}
test('enemy barracks leave their depots and intercept a player unit inside the town', () => {
  const { c } = town();
  const before = new Map(D.ensure(c.sim).units.filter(u => u.side === 'neighbor').map(u => [u.id, { ...D.actor(c.sim, u) }]));
  attacker(c, -150, 80);
  tick(c, 20);
  const moved = D.ensure(c.sim).units.filter(u => u.side === 'neighbor').filter(u => {
    const a = D.actor(c.sim, u), at = before.get(u.id);
    return a && at && Math.hypot(a.x - at.x, a.y - at.y) > 5;
  });
  assert(moved.length >= 2, 'only ' + moved.length + ' enemy units moved to defend the town');
  assert(D.ensure(c.sim).units.some(u => u.side === 'neighbor' && ['MOVING', 'ENGAGING'].includes(u.state)), 'no enemy unit is moving or engaging');
});
test('a damaged enemy city still prepares and launches a real counter-raid while under attack', () => {
  const { c, n } = town();
  attacker(c, -150, 80);
  const target = n.buildings.find(l => l.type !== 'barracks' && l.integrity > 0);
  W.damageBuilding(c.sim, target, 500, 'player');
  const result = N.prepareRaid(c.sim);
  assert(result.ok, result.reason);
  assert(result.raid.counterattack, 'counter-raid was not marked as a defensive response');
  assert(result.raid.unitIds.length >= 2, 'counter-raid used only ' + result.raid.unitIds.length + ' unit');
  N.launchRaid(c.sim, result.raid);
  assert.equal(result.raid.state, 'ACTIVE');
  assert(result.raid.unitIds.every(id => {
    const u = D.ensure(c.sim).units.find(u => u.id === id);
    return u && u.raidId === result.raid.id && ['MOVING', 'READY'].includes(u.state);
  }), 'counter-raid did not put real units on the road');
});
test('barracks keep increasing during an attack at the building cap and without city cash', () => {
  const { c, n } = town();
  while (n.buildings.length < 96) n.buildings.push({ id: 'X' + n.buildings.length, type: 'office', x: 500 + n.buildings.length, y: 500, w: 4, h: 4, integrity: 100, rotation: 0, work: 0, stock: 0 });
  n.cash = 0; n.militaryCash = 50000;
  attacker(c, -40, 80);
  tick(c, 90);
  const barracks = n.buildings.filter(l => l.type === 'barracks');
  assert(barracks.length >= 2, 'barracks stayed at ' + barracks.length);
  assert(n.buildings.length > 96, 'the building cap blocked the wartime barracks');
  assert(n.ledger.some(entry => entry.label.includes('軍營工程')), 'the military budget never funded a barracks');
});
console.log(passed + ' enemy home-defence and wartime barracks checks passed');
