'use strict';
// A full browser store used to stop autosave without any way back. The canonical writer now
// reclaims superseded save mirrors before giving up, and never drops them when no city exists yet.
const assert = require('node:assert/strict');
const { storeCanonical, compactSave } = require('./dist/fine-engine.js');
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('PASS ' + name); }

function storageWithQuota(limit, entries = {}, { chargeReplacement = false } = {}) {
  const data = new Map(Object.entries(entries));
  const used = () => [...data.entries()].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    get quota() { return limit; },
    used,
    getItem: key => (data.has(key) ? data.get(key) : null),
    removeItem: key => { data.delete(key); },
    setItem(key, value) {
      const previous = chargeReplacement ? 0 : data.has(key) ? key.length + data.get(key).length : 0;
      if (used() - previous + key.length + value.length > limit) {
        const e = new Error('The quota has been exceeded.');
        e.name = 'QuotaExceededError';
        e.code = 22;
        throw e;
      }
      data.set(key, value);
    },
    keys: () => [...data.keys()],
  };
}

test('a save that fits is written once and frees nothing', () => {
  const storage = storageWithQuota(1000);
  const result = storeCanonical(storage, 'city-small');
  assert.equal(result.ok, true);
  assert.equal(result.freed, 0);
  assert.equal(storage.getItem('bayfront-city'), 'city-small');
});

test('a full store reclaims superseded mirrors and keeps the city saving', () => {
  const storage = storageWithQuota(1200, {
    'bayfront-city': 'c'.repeat(400),
    'bayfront-fine-v3': 'f'.repeat(400),
    'bayfront-v2': 'v'.repeat(200),
  });
  const text = 'n'.repeat(600);
  const result = storeCanonical(storage, text);
  assert.equal(result.ok, true);
  assert.equal(result.freed, 600);
  assert.equal(storage.getItem('bayfront-city'), text);
  assert.equal(storage.getItem('bayfront-fine-v3'), null);
  assert.equal(storage.getItem('bayfront-v2'), null);
});

test('legacy mirrors stay untouched when no canonical city exists yet', () => {
  const storage = storageWithQuota(600, {
    'bayfront-fine-v3': 'f'.repeat(400),
    'bayfront-v2': 'v'.repeat(100),
  });
  const result = storeCanonical(storage, 'n'.repeat(400));
  assert.equal(result.ok, false);
  assert.equal(result.error.name, 'QuotaExceededError');
  assert.equal(storage.getItem('bayfront-fine-v3').length, 400);
  assert.equal(storage.getItem('bayfront-v2').length, 100);
  assert.equal(storage.getItem('bayfront-city'), null);
});

test('recovery snapshot is the last thing given up, and a failure keeps the previous city', () => {
  const storage = storageWithQuota(900, {
    'bayfront-city': 'c'.repeat(300),
    'bayfront-city-recovery': 'r'.repeat(300),
  });
  const result = storeCanonical(storage, 'n'.repeat(700));
  assert.equal(result.ok, true);
  assert.equal(result.freed, 300);
  assert.equal(storage.getItem('bayfront-city-recovery'), null);
  assert.equal(storage.getItem('bayfront-city'), 'n'.repeat(700));

  const tiny = storageWithQuota(400, { 'bayfront-city': 'c'.repeat(300) });
  const failed = storeCanonical(tiny, 'n'.repeat(500));
  assert.equal(failed.ok, false);
  assert.equal(tiny.getItem('bayfront-city'), 'c'.repeat(300));
});

test('an oversized save reports its own size for the status text', () => {
  const storage = storageWithQuota(100, { 'bayfront-city': 'c'.repeat(20) });
  const result = storeCanonical(storage, 'n'.repeat(400));
  assert.equal(result.ok, false);
  assert.equal(result.bytes, 400);
});

test('a browser that charges the replaced value still saves a shrunken city', () => {
  // Chrome-like accounting normally refunds the overwritten key; some stores do not, so the old
  // oversized copy has to give way before the compact payload can land.
  const storage = storageWithQuota(600, { 'bayfront-city': 'c'.repeat(500) }, { chargeReplacement: true });
  const result = storeCanonical(storage, 'n'.repeat(300));
  assert.equal(result.ok, true);
  assert.equal(result.replaced, 500);
  assert.equal(storage.getItem('bayfront-city'), 'n'.repeat(300));
});

test('compactSave shrinks a migrated city before it is written', () => {
  const segment = { id: 7, points: [[0, 0], [4, 0]], length: 4, mode: 'drive', kind: 'road', junction: false, private: false };
  const people = Array.from({ length: 40 }, (_, id) => ({ id, route: [segment, segment, segment] }));
  const text = JSON.stringify({ version: 3, n: 192, roads: [], lots: [], sim: { people, vehicles: [] } });
  const compact = compactSave(text);
  assert(Buffer.byteLength(compact) < Buffer.byteLength(text) / 4, 'migrated payload should share route geometry');
  assert.deepEqual(JSON.parse(compact).__routes.segments.length, 1);
  assert.equal(compactSave('not json'), 'not json');
});

console.log(passed + ' canonical save quota checks passed');
