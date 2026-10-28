'use strict';
/* Every buildable type can be placed, reports an honest status, and the
   farm/orchard/livestock -> market/food chain actually moves food. */
const assert = require('node:assert/strict');
require('./dist/war.js');
require('./dist/logistics.js');
const M = BayfrontMunicipal, D = BayfrontDefense, F = BayfrontFine, O = BayfrontOperations;
const CAT = globalThis.Bayfront.CAT;
let passed = 0;
const test = (n, f) => { f(); passed++; console.log('PASS ' + n); };
const tick = (c, s) => { for (let i = 0; i < Math.round(s * 20); i++) c.step(.05); };
const until = (c, cond, s = 500) => { for (let i = 0; i < s * 20; i++) { c.step(.05); if (cond()) return true; } return false; };
const roads = c => {
  c.buildRoad(c.planRoad('twoway', { x: 5, y: 80 }, { x: 126, y: 80 }));
  c.buildRoad(c.planRoad('twoway', { x: 64, y: 50 }, { x: 64, y: 150 }));
};
function build(c, t, x, y, r = 0) {
  const p = c.planLot(t, x, y, r);
  assert(p.ok, t + ' @' + x + ',' + y + ': ' + p.reason);
  const b = c.buildLot(p);
  assert(b.ok, t + ' build: ' + b.reason);
  return b.lot;
}

const UNIVERSAL = ['res', 'highres', 'com', 'food', 'entertainment', 'ind', 'foodfactory',
  'heavy', 'tech', 'office', 'hall', 'school', 'highschool', 'university', 'clinic', 'hospital',
  'fire', 'police', 'bank', 'power', 'wind', 'solar', 'water', 'sewage', 'garbage', 'recycle',
  'memorial', 'maintenance', 'park', 'bigpark', 'farm', 'orchard', 'livestock', 'market',
  'academy', 'barracks', 'securitypost', 'detention', 'arsenal', 'autofactory', 'cardealer', 'gateway'];
test('every buildable type plans, builds and reports an honest operating status', () => {
  for (const type of UNIVERSAL) {
    const c = M.createNew(11);
    roads(c);
    let lot = null;
    outer: for (let y = 36; y < 200; y += 4) for (let x = 10; x < 240; x += 4) for (let r = 0; r < 4; r++) {
      const p = c.planLot(type, x, y, r);
      if (p.ok) { lot = c.buildLot(p).lot; break outer; }
    }
    assert(lot, type + ' found no legal placement');
    assert(CAT[type] && CAT[type].desc && CAT[type].desc.length > 4, type + ' has no real description');
    const st = c.operationStatus(lot.id);
    assert(st && typeof st.purpose === 'string' && st.purpose.length > 4, type + ' has no purpose');
    assert(typeof st.status === 'string' && st.status.length > 0, type + ' has no status');
  }
});
test('water needs the coast and harbor needs deep water for the real reason', () => {
  const c = M.createNew(11);
  roads(c);
  const inland = c.planLot('water', 70, 110, 0);
  assert(!inland.ok && inland.reason.includes('海'), 'inland water: ' + inland.reason);
  const h = M.createNew(7);
  const dry = h.planLot('harbor', 300, 300, 0);
  assert(!dry.ok && dry.reason.includes('航道'), 'inland harbor: ' + dry.reason);
});

function farmTown() {
  const c = M.createNew(11);
  roads(c);
  const farm = build(c, 'farm', 10, 40);
  const market = build(c, 'market', 44, 36);
  const food = build(c, 'food', 80, 68);
  build(c, 'res', 44, 64); build(c, 'res', 84, 54); build(c, 'res', 100, 64);
  build(c, 'res', 52, 64); build(c, 'res', 92, 64); build(c, 'res', 108, 64);
  return { c, farm, market, food };
}
test('farm chain works end to end: sow, harvest, deliver, purchase', () => {
  const { c, farm, market, food } = farmTown();
  assert(until(c, () => farm.farm.harvested > 0, 1200), 'no harvest: ' + JSON.stringify(farm.farm.plots.map(p => p.state)));
  assert(c.sim.s.events.some(e => e.type === 'CropHarvested'), 'no harvest event');
  assert(until(c, () => (market.shop.stock.grain || 0) > 0 || (food.shop.stock.grain || 0) > 0, 1200), 'farm never delivered to shops');
  assert(c.sim.s.events.some(e => e.type === 'FarmFoodDelivered'), 'no delivery event');
  assert(until(c, () => (c.s.rural.retailSold || 0) > 0, 1500), 'residents never bought food');
  assert(c.sim.s.events.some(e => e.type === 'FoodPurchased'), 'no purchase event');
  assert.equal(c.sim.s.people.filter(p => p.state === 'ACTIVITY_WAIT_ROUTE').length, 0, 'workers stuck without a walkway home');
});
test('orchard fruit and livestock produce follow the same working path', () => {
  const c = M.createNew(11);
  roads(c);
  const orchard = build(c, 'orchard', 10, 40);
  build(c, 'res', 44, 64); build(c, 'res', 84, 54); build(c, 'res', 100, 64);
  assert(until(c, () => (orchard.farm.stock.fruit || 0) > 0, 900), 'orchard never fruited');
  const d = M.createNew(11);
  roads(d);
  const ranch = build(d, 'livestock', 10, 40);
  build(d, 'res', 44, 64); build(d, 'res', 84, 54);
  assert(until(d, () => (ranch.farm.stock.milk || 0) + (ranch.farm.stock.eggs || 0) > 0, 1200), 'livestock never produced');
});
test('park visits raise leisure with real travel', () => {
  const c = M.createNew(11);
  roads(c);
  build(c, 'park', 90, 64);
  build(c, 'res', 44, 64); build(c, 'res', 84, 54);
  assert(until(c, () => (c.s.rural.parkVisits || 0) > 0, 900), 'no completed park visit');
  assert(c.sim.s.events.some(e => e.type === 'ParkVisitCompleted'), 'no park event');
});
test('player fire station dispatches and closes a real fire', () => {
  const c = M.createNew(11);
  roads(c);
  const home = build(c, 'res', 44, 64);
  build(c, 'res', 84, 54);
  build(c, 'fire', 46, 88, 2);
  tick(c, 400);
  const fire = c.sim.reportFire(home.id).task;
  assert(until(c, () => fire.state === 'CLOSED', 600), 'fire never closed: ' + fire.state);
});
test('academy-trained officers staff the police station and close a real case', () => {
  const c = M.createNew(11);
  roads(c);
  const home = build(c, 'res', 44, 64);
  build(c, 'res', 84, 54); build(c, 'res', 100, 64);
  const academy = build(c, 'academy', 40, 100);
  const police = build(c, 'police', 70, 60);
  c.setAcademyCourse(academy.id, 'police');
  const door = BayfrontSimulation.door(home);
  c.sim.s.people.push({ id: c.sim.s.nextPerson++, homeId: home.id, jobId: academy.id, state: 'WORKING', settled: true, worker: true, ageYears: 30, education: 2, health: 100, x: door.x, y: door.y, route: [], index: 0, d: 0, wallet: { cash: 100 } });
  assert(until(c, () => c.sim.s.people.some(p => p.securityCertificates && p.securityCertificates.police), 1200), 'no police graduate after staffed academy course');
  assert(until(c, () => O.staff(c.sim, police).length > 0, 600), 'graduates never reported to the police station');
  const crime = c.sim.reportCrime(home.id).task;
  assert(until(c, () => crime.state === 'CLOSED', 600), 'crime never closed: ' + crime.state);
});
test('a staffed security post spots border enemies a blind city would miss', () => {
  const c = M.createNew(11);
  c.setDefensePolicy('attacks', false);
  roads(c);
  const post = build(c, 'securitypost', 20, 86, 2);
  build(c, 'res', 44, 64); build(c, 'res', 84, 54);
  assert(until(c, () => c.sim.s.people.filter(p => !p.external && !p.deceased && p.state === 'HOME' && !p.jobId).length >= 2, 600), 'nobody settled at home to staff the post');
  let staffed = 0;
  for (const p of c.sim.s.people.filter(p => !p.external && !p.deceased && p.state === 'HOME' && !p.jobId)) {
    if (staffed >= 2) break;
    p.jobId = post.id; p.nextDeparture = c.s.time + 1; staffed++;
  }
  assert(staffed === 2, 'no residents to staff the post');
  tick(c, 200);
  assert(O.staff(c.sim, post).length > 0, 'post never staffed');
  const at = { x: -100, y: 80 };
  const ids = [];
  for (let i = 0; i < 2; i++) {
    const p = { id: c.sim.s.nextPerson++, external: true, health: 100, state: 'WORKING', x: at.x, y: at.y, route: [], index: 0, d: 0 };
    c.sim.s.people.push(p); ids.push(p.id);
  }
  const u = D.newUnit(c.sim, 'tank', 'neighbor', at, ids, null);
  tick(c, 5);
  assert(c.sim.s.defense.detectedUnitIds.includes(u.id), 'staffed post missed a border enemy');
});
console.log(passed + ' building audit checks passed');
