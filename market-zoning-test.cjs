// Painted zones must grow the buildings the city is short of, and a market must be a real
// place where residents buy food that farms or factories actually delivered.
const assert = require('node:assert/strict'), fs = require('node:fs');
const D = require('./dist/development'), L = require('./dist/logistics');
const { scaleCity } = require('./scale-performance-fixture.cjs');
const { CAT } = Bayfront, { LOTS, local } = BayfrontFine;
const tick = (c, t) => { for (let i = 0; i < Math.round(t / .05); i++) c.step(.05); };
let passed = 0; const test = (n, f) => { f(); passed++; console.log('PASS ' + n); };

// Find the legal market site closest to the homes, so the walking test stays realistic.
function bestMarketSpot(c) {
  const homes = c.s.lots.filter(l => ['res', 'highres'].includes(l.type));
  const mid = homes.length ? { x: homes.reduce((n, h) => n + h.x, 0) / homes.length, y: homes.reduce((n, h) => n + h.y, 0) / homes.length } : { x: 60, y: 90 };
  const best = [];
  for (let dy = -60; dy <= 60; dy += 2) for (let dx = -60; dx <= 60; dx += 2) for (const rotation of [0, 1]) {
    const p = c.planLot('market', Math.round(mid.x + dx), Math.round(mid.y + dy), rotation);
    if (!p.ok) continue;
    const centre = local(p.lot, p.lot.w / 2, p.lot.h / 2);
    best.push({ plan: p, distance: homes.length ? Math.min(...homes.map(h => Math.hypot(h.x + 4 - centre.x, h.y + 5 - centre.y))) : 0 });
  }
  return best.sort((a, b) => a.distance - b.distance)[0]?.plan || null;
}

test('commerce zones mix shops, restaurants, entertainment and offices by demand', () => {
  const empty = { com: 0, food: 0, entertainment: 0, office: 0, highschool: 0, university: 0 };
  assert.deepEqual(D.growthMix({ type: 'com' }, 120, empty), ['food', 'com', 'entertainment']);
  const full = { com: 40, food: 40, entertainment: 40, office: 40, university: 1 };
  assert.deepEqual(D.growthMix({ type: 'com' }, 120, full), ['com']);
  const learned = { com: 40, food: 40, entertainment: 40, office: 0, university: 1 };
  assert.deepEqual(D.growthMix({ type: 'com' }, 120, learned), ['office']);
});

test('industry zones mix food processing, heavy chemicals, high technology and general works', () => {
  const stocked = { farm: 1, power: 1, university: 1, ind: 0, foodfactory: 0, heavy: 0, tech: 0 };
  assert.deepEqual(D.growthMix({ type: 'ind' }, 1000, stocked), ['foodfactory', 'heavy', 'tech', 'ind']);
  const bare = { ind: 0, foodfactory: 0, heavy: 0, tech: 0, farm: 0, power: 0, university: 0 };
  assert.deepEqual(D.growthMix({ type: 'ind' }, 1000, bare), ['ind']);
  assert.deepEqual(D.growthMix({ type: 'res' }, 1000, {}), ['res']);
});

test('market is a placeable food facility with its own model and panel', () => {
  assert.equal(CAT.market.name, '市場');
  assert.equal(CAT.market.group, 'agriculture');
  assert.deepEqual(LOTS.market, [16, 14]);
  assert(fs.readFileSync('dist/site-models.js', 'utf8').includes("l.type==='market'"), 'market needs a 3D model branch');
  assert(fs.readFileSync('dist/fine-scene.js', 'utf8').includes("site?.type==='market'"), 'market must open the facility panel');
});

test('a built market gets a company, a 120-slot shelf and answers freight demand', () => {
  const c = scaleCity(120);
  const spot = bestMarketSpot(c);
  assert(spot, 'the starter city should have room for a market');
  assert(c.buildLot(spot).ok);
  const market = c.s.lots.find(l => l.type === 'market');
  c.sim.updateWorld();
  assert(market.shop, 'market needs a shelf');
  assert.equal(market.shop.capacity, 120);
  assert(market.company, 'market needs operating capital');
  assert.equal(L.demand(c, market, 'meals'), 120);
  market.shop.stock.meals = 65;
  assert.equal(L.demand(c, market, 'meals'), 55);
  market.shop.stock.meals = 120;
  assert.equal(L.demand(c, market, 'meals'), 0);
});

test('a resident buys food at the market, pays tax and carries it home', () => {
  const c = scaleCity(120);
  const spot = bestMarketSpot(c);
  assert(spot, 'the city should have room for a market');
  assert(c.buildLot(spot).ok);
  const market = c.s.lots.find(l => l.type === 'market');
  c.sim.updateWorld();
  assert.equal(CAT.market.staff.reduce((a, b) => a + b, 0), 4);
  // The employment step owns job assignment, so staff the counter explicitly here.
  const counter = c.sim.s.people.find(p => !p.external && !p.deceased && p.worker);
  assert(counter, 'need a worker to run the counter');
  counter.jobId = market.id;
  counter.state = 'WORKING';
  market.shop.stock.meals = 40;
  const shopper = c.sim.s.people.find(p => !p.external && !p.deceased && p.wallet && p.homeId && p !== counter);
  const home = c.sim.lot(shopper.homeId);
  home.pantry = 0;
  shopper.pantry = 0;
  shopper.wallet.cash = 2000;
  const cashBefore = shopper.wallet.cash, fundsBefore = c.s.funds;
  shopper.activity = { kind: 'shop', lotId: home.id, targetId: market.id };
  shopper.onArrival = 'activity_shop';
  c.sim.arrive(shopper);
  assert(market.shop.stock.meals < 40, 'the shelf must lose the purchased meals');
  assert(market.sold > 0, 'the market must record the sale');
  assert(shopper.wallet.cash < cashBefore, 'the resident pays for the food');
  assert(c.s.funds > fundsBefore, 'the city collects the food sales tax');
  assert(shopper.foodBag > 0, 'the resident carries the food home');
  shopper.onArrival = 'activity_home';
  c.sim.arrive(shopper);
  assert(home.pantry > 0, 'the household pantry must receive the purchase');
});

console.log(passed + ' market and zoning checks passed');
