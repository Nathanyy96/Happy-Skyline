'use strict';
// Multi-destination search: dead ends, missing targets, closures and penalties against the old code.
const assert = require('assert/strict'), fs = require('fs');
require('./dist/war.js');
const { Network, shape } = BayfrontNetwork;
const baseline = eval('({' + fs.readFileSync('design/routesfrom-baseline.txt', 'utf8').replace(/^\(\{/, '').replace(/\}\)$/, '') + '})');
let total = 0;
const test = (name, fn) => { fn(); total++; console.log('PASS ' + name); };
// A graph with a dead end (c has no outgoing edge), a one-way chain and an isolated pair.
function graph() {
  const net = new Network({ s: { roads: [] } });
  const node = (id, x) => net.node(id, { x, y: 0 }, 'car');
  for (const [id, x] of [['a', 0], ['b', 10], ['c', 20], ['d', 30], ['e', 100], ['f', 110]]) node(id, x);
  const link = (from, to, length = 10) => net.edge(from + '>' + to, from, to, [{ x: net.nodes.get(from).x, y: 0 }, { x: net.nodes.get(from).x + length, y: 0 }], 'car');
  link('a', 'b'); link('b', 'c'); link('a', 'd'); link('d', 'b'); link('e', 'f');
  return net;
}
test('a search that reaches a dead-end node still returns routes instead of throwing', () => {
  const net = graph(), ids = net.routesFrom('a', ['c'], 'car', new Set(), {});
  assert.deepEqual(ids.get('c'), ['a>b', 'b>c']);
  assert.deepEqual(net.routesFrom('b', ['c'], 'car', new Set(), {}).get('c'), ['b>c']);
  assert.equal(net.routesFrom('c', ['a'], 'car', new Set(), {}).get('a'), null);
  assert.equal(net.routesFrom('c', ['a', 'e'], 'car', new Set(), {}).get('e'), null);
});
test('targets already at the origin return empty routes and duplicates collapse', () => {
  const net = graph(), ids = net.routesFrom('a', ['a', 'a', 'b'], 'car', new Set(), {});
  assert.deepEqual(ids.get('a'), []);
  assert.deepEqual(ids.get('b'), ['a>b']);
  assert.equal(ids.size, 2);
});
test('unknown ids and unreachable components stay null, missing origin returns every target as null', () => {
  const net = graph(), ids = net.routesFrom('a', ['e', 'missing', 'f'], 'car', new Set(), {});
  assert.equal(ids.get('e'), null);
  assert.equal(ids.get('missing'), null);
  assert.equal(ids.get('f'), null);
  assert.equal(net.routesFrom('nowhere', ['a', 'b'], 'car', new Set(), {}).get('a'), null);
});
test('a closed edge is avoided and a fully closed route reports no path', () => {
  const net = graph();
  assert.deepEqual(net.routesFrom('a', ['c'], 'car', new Set(['a>b']), {}).get('c'), ['a>d', 'd>b', 'b>c']);
  assert.equal(net.routesFrom('a', ['c'], 'car', new Set(['a>b', 'a>d']), {}).get('c'), null);
});
test('penalties change the chosen route exactly where the old implementation did', () => {
  const net = graph(), penalised = net.routesFrom('a', ['c'], 'car', new Set(), { 'a>b': 40 }).get('c');
  assert.deepEqual(penalised, ['a>d', 'd>b', 'b>c']);
  assert.deepEqual(net.routesFrom('a', ['c'], 'car', new Set(), {}).get('c'), ['a>b', 'b>c']);
});
test('the rewritten search matches the saved implementation on random graphs with dead ends and closures', () => {
  let seed = 7, same = 0;
  const value = () => (seed = seed * 1103515245 + 12345 & 2147483647) / 2147483647;
  for (let round = 0; round < 200; round++) {
    const net = new Network({ s: { roads: [] } }), count = 4 + Math.floor(value() * 8), ids = [];
    for (let i = 0; i < count; i++) { const id = 'n' + i; ids.push(id); net.node(id, { x: Math.floor(value() * 8) * 10, y: Math.floor(value() * 8) * 10 }, 'car'); }
    const edgeIds = [];
    for (let i = 0; i < count * 2; i++) {
      const from = ids[Math.floor(value() * count)], to = ids[Math.floor(value() * count)];
      if (from === to) continue;
      const a = net.nodes.get(from), b = net.nodes.get(to), id = from + '>' + to + ':' + i;
      if (net.edge(id, from, to, [{ x: a.x, y: a.y }, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, { x: b.x, y: b.y }], 'car')) edgeIds.push(id);
    }
    const from = ids[Math.floor(value() * count)], targets = [], blocked = new Set(), penalties = {};
    while (targets.length < 3) { const id = ids[Math.floor(value() * count)]; if (!targets.includes(id)) targets.push(id); }
    for (let i = 0; i < 2 && edgeIds.length; i++) blocked.add(edgeIds[Math.floor(value() * edgeIds.length)]);
    for (let i = 0; i < 3 && edgeIds.length; i++) penalties[edgeIds[Math.floor(value() * edgeIds.length)]] = [8, 48][i % 2];
    const expected = baseline.routesFrom.call(net, from, targets, 'car', new Set(blocked), { ...penalties });
    const actual = net.routesFrom(from, targets, 'car', new Set(blocked), { ...penalties });
    assert.deepEqual(targets.map(id => actual.get(id)), targets.map(id => expected.get(id)), 'round ' + round + ' from ' + from);
    same++;
  }
  assert.equal(same, 200);
});
console.log(total + ' multi-destination search checks passed');
