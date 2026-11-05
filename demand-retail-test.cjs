'use strict';
/* Commercial demand must fall as shopping sites open, and must be able to reach zero. */
const assert = require('node:assert/strict');
require('./dist/war');
const M = BayfrontMunicipal;
const fs = require('fs');
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('PASS ' + name); };
const raw = fs.readFileSync('dist/examples/neighbor-city.json', 'utf8');
const load = () => M.load({ getItem: k => (k === 'bayfront-city' ? raw : null), setItem: () => {}, removeItem: () => {} });
const commercial = city => city.demandStatus().indicators.find(i => i.type === 'com');
function addSites(city, type, count) {
  const base = city.s.lots.reduce((m, l) => Math.max(m, l.y + l.h), 0) + 2;
  for (let i = 0; i < count; i++) city.s.lots.push({ id: city.s.nextId++, type, x: 2 + (i % 8) * 7, y: base + Math.floor(i / 8) * 8, w: 5, h: 6, rotation: 0, fee: 5, revenue: 0, visits: 0, residents: 0 });
}

test('commercial demand falls with every new shopping site and reaches zero', () => {
  const c = load();
  const d = c.demandStatus();
  assert.equal(d.metrics.commercialTarget, Math.ceil(d.metrics.residents / 22), 'target should be one site per 22 residents');
  const before = commercial(c).value;
  assert(before > 0, 'the sample city should start with unmet shopping demand');
  const values = [before];
  for (let i = 0; i < d.metrics.commercialTarget; i++) { addSites(c, 'com', 1); values.push(commercial(c).value); }
  for (let i = 1; i < values.length; i++) assert(values[i] <= values[i - 1], 'demand rose after building a shop: ' + values.join(','));
  assert.equal(values[values.length - 1], 0, 'demand never reached zero: ' + values.join(','));
  assert(/已達目標|已達標/.test(commercial(c).reason), 'the cleared reason should say the target is met: ' + commercial(c).reason);
});

test('food shops and entertainment count as shopping and leisure sites too', () => {
  const c = load();
  const target = c.demandStatus().metrics.commercialTarget;
  addSites(c, 'food', target);
  assert.equal(commercial(c).value, 0, 'food shops did not count toward commercial demand');
  const c2 = load();
  addSites(c2, 'entertainment', target);
  assert.equal(commercial(c2).value, 0, 'entertainment did not count toward commercial demand');
});

test('offices stay out of the retail count', () => {
  const c = load();
  const target = c.demandStatus().metrics.commercialTarget;
  const before = commercial(c).value;
  addSites(c, 'office', target * 2);
  assert.equal(commercial(c).value, before, 'offices wrongly reduced shopping demand');
});

test('shut shops are reported as closed instead of silently disappearing', () => {
  const c = load();
  addSites(c, 'com', 2);
  const before = c.demandStatus();
  const closed = c.s.lots.filter(l => l.type === 'com').slice(-2);
  closed.forEach(l => { l.municipalClosed = true; });
  const d = c.demandStatus();
  assert.equal(d.metrics.closedShops, 2);
  assert.equal(d.metrics.shops, before.metrics.shops - 2, 'closed shops should not count as open sites');
  assert(d.indicators.find(i => i.type === 'com').reason.includes('停業'), 'the reason should explain the closed shops: ' + d.indicators.find(i => i.type === 'com').reason);
  assert(d.blockers.some(b => b.reason.includes('聯外通路中斷')), 'closed shops should appear in the operating blockers');
});

test('unstaffed sites stop asking for more shops', () => {
  const c = load();
  addSites(c, 'com', c.demandStatus().metrics.commercialTarget);
  const d = c.demandStatus();
  const reason = d.indicators.find(i => i.type === 'com').reason;
  assert(/缺員工|缺商品|已達目標/.test(reason), 'unexpected reason: ' + reason);
});

console.log(passed + ' commercial demand checks passed');
