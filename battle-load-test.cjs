'use strict';
/* Battle load guards: staggered raid departures, live defense status, file save roundtrip. */
const assert = require('node:assert/strict');
require('./dist/war');
const D = BayfrontDefense, M = BayfrontMunicipal;
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('PASS ' + name); };
const tick = (c, t) => { for (let i = 0; i < Math.round(t * 20); i++) c.step(.05); };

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

test('defenseStatus returns the live state instead of a deep clone', () => {
  const c = fixture();
  assert.equal(c.defenseStatus(), c.sim.s.defense);
});

test('compact save roundtrips through a local file payload', () => {
  const c = fixture();
  const build = (t, x, y) => { const p = c.planLot(t, x, y, 2); assert(p.ok, t); return c.buildLot(p).lot; };
  build('barracks', 70, 86); build('arsenal', 46, 86);
  const text = JSON.stringify({ formatVersion: 1, city: BayfrontFine.packRoutes(c.s) });
  const parsed = JSON.parse(text), state = parsed.city || parsed;
  assert.equal(state.version, 3);
  const loaded = new BayfrontFine.FineCity(state);
  assert.equal(loaded.s.lots.length, c.s.lots.length);
});

test('queued raiders depart in small batches instead of all at once', () => {
  const c = new BayfrontFine.FineCity(JSON.parse(require('fs').readFileSync('dist/examples/neighbor-city.json', 'utf8')));
  c.setDefensePolicy('attacks', false);
  c.s.development.nextArrival = 1e9;
  const target = c.s.lots.find(l => !l.construction);
  const port = c.s.development.port, exit = port.exit;
  const kinds = ['tank', 'armored', 'assault', 'infantry'];
  const ids = [];
  for (let i = 0; i < 8; i++) {
    const kind = kinds[i % kinds.length], at = { x: -60 - i * 2, y: 80 };
    const crew = [];
    for (let j = 0; j < D.TYPES[kind].crew; j++) {
      const p = { id: c.sim.s.nextPerson++, external: true, health: 100, jobId: null, worker: false, x: at.x, y: at.y, state: 'WORKING', route: [], index: 0, d: 0, securityCertificates: { military: true } };
      c.sim.s.people.push(p); crew.push(p.id);
    }
    const u = D.newUnit(c.sim, kind, 'neighbor', at, crew, null);
    u.state = 'WAIT_ROUTE'; u.raidId = 'R9';
    u.raidLaunchAt = c.sim.clock + 2 + i; u.nextRouteTry = u.raidLaunchAt;
    ids.push(u.id);
  }
  c.sim.s.defense.raids.push({ id: 'R9', state: 'ACTIVE', targetId: target.id, unitIds: ids, existingForce: true });
  tick(c, 1);
  const early = ids.filter(id => { const u = c.sim.s.defense.units.find(v => v.id === id); return u.state === 'MOVING'; }).length;
  assert(early <= 4, 'too many raiders launched in the first second: ' + early);
  tick(c, 40);
  const launched = ids.filter(id => { const u = c.sim.s.defense.units.find(v => v.id === id); return u.state !== 'WAIT_ROUTE' || u.raidLaunchAt == null; }).length;
  assert(launched >= 4, 'queued raiders never departed: ' + launched + '/8');
});
console.log(passed + ' battle load checks passed');
