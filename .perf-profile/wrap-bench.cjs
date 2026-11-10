'use strict';
// Measures the per-call cost of the vehicle-move road lookup, old form vs new form.
require(require('path').resolve(process.argv[2] || '.perf-profile/after', 'war.js'));
const fs = require('fs');
const { scaleCity } = require('./fixture.cjs');
const city = scaleCity(process.argv[2] || '.perf-profile/after', 300, 0, true);
for (let i = 0; i < 900; i++) city.step(.05);
const roads = city.s.roads;
const sample = city.sim.s.vehicles.filter(v => v.route && v.route.length).map(v => v.route[v.index]).filter(Boolean).slice(0, 12);
console.log('roads ' + roads.length + ', sampled edges ' + sample.length);
const padded = [...roads, ...Array.from({ length: 300 }, (_, i) => ({ id: 9000 + i, condition: 1 }))];
const oldForm = (e, list) => {
  const id = e?.id?.match(/^L(\d+)-/)?.[1], condition = id ? list.find(r => r.id === Number(id))?.condition : 1;
  return condition == null ? 1 : Math.max(.45, condition);
};
const newForm = (e, list, cache) => {
  let condition = 1;
  if (e) {
    const id = e.id, first = id.charCodeAt(1);
    if (id.charCodeAt(0) === 76 && first >= 48 && first <= 57) {
      let road = 0, index = 1, digit = first;
      while (digit >= 48 && digit <= 57) { road = road * 10 + (digit - 48); digit = id.charCodeAt(++index); }
      if (digit === 45) {
        let values = cache.get(list);
        if (!values) { values = new Map(list.map(r => [r.id, r])); cache.set(list, values); }
        const record = values.get(road); condition = record ? record.condition : 1;
      }
    }
  }
  return condition == null ? 1 : Math.max(.45, condition);
};
const cache = new Map();
const bench = (fn, list, times) => {
  const started = process.hrtime.bigint();
  let sink = 0;
  for (let i = 0; i < times; i++) sink += fn(sample[i % sample.length], list);
  return { ns: Number(process.hrtime.bigint() - started) / times, sink };
};
for (const list of [roads, padded]) {
  bench(oldForm, list, 5000); bench((e, l) => newForm(e, l, cache), list, 5000);
  const rounds = [];
  for (let r = 0; r < 6; r++) {
    const order = r % 2 ? ['old', 'new'] : ['new', 'old'];
    for (const which of order) {
      const result = which === 'old' ? bench(oldForm, list, 20000) : bench((e, l) => newForm(e, l, cache), list, 20000);
      rounds.push({ which, ns: result.ns });
    }
  }
  const median = which => [...rounds.filter(r => r.which === which).map(r => r.ns)].sort((a, b) => a - b)[3];
  console.log(list.length + ' roads: old form ' + median('old').toFixed(0) + ' ns/call, new form ' + median('new').toFixed(0) + ' ns/call, ' + (median('old') / median('new')).toFixed(1) + 'x');
}
