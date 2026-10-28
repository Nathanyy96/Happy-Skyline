'use strict';
// Compact saves keep shared route geometry once, so autosave no longer rewrites megabytes per resident.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
require('./dist/war');
const { scaleCity } = require('./scale-performance-fixture.cjs');
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('PASS ' + name); }
const hash = text => crypto.createHash('sha256').update(text).digest('hex').slice(0, 12);
const city = scaleCity(300);
for (let i = 0; i < 600; i++) city.step(.05);

test('compact payload replaces duplicated resident routes with one shared table', () => {
  const full = city.serialize(), compact = city.serializeCompact();
  assert(Buffer.byteLength(compact) < Buffer.byteLength(full) * 0.4, 'compact payload should be far smaller');
  const parsed = JSON.parse(compact);
  assert(parsed.__routes && parsed.__routes.segments.length > 0);
  assert(parsed.sim.people.every(p => !Array.isArray(p.route) || !p.route.length || typeof p.route[0] === 'number'));
});

test('compact saves expand to byte-identical state and continue identically', () => {
  const full = city.serialize();
  const loaded = new BayfrontFine.FineCity(JSON.parse(city.serializeCompact()));
  assert.equal(loaded.serialize(), full);
  for (let i = 0; i < 200; i++) { city.step(.05); loaded.step(.05); }
  assert.equal(hash(loaded.serialize()), hash(city.serialize()));
});

test('legacy expanded saves still load without a route table', () => {
  const full = city.serialize();
  const loaded = new BayfrontFine.FineCity(JSON.parse(full));
  assert.equal(loaded.serialize(), full);
  assert.equal(loaded.s.sim.people.some(p => p.route?.length && typeof p.route[0] === 'object'), true);
});

test('packing twice is stable and never mutates the live city', () => {
  const before = city.serialize();
  const once = city.serializeCompact();
  const twice = city.serializeCompact();
  assert.equal(once, twice);
  assert.equal(city.serialize(), before);
});

console.log(passed + ' compact save payload checks passed');
