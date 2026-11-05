'use strict';
/* Pooled tracer beam logic: reuse, reset, cap. Uses a minimal THREE stub. */
const assert = require('node:assert/strict');
const fs = require('fs');
const src = fs.readFileSync('dist/fine-scene.js', 'utf8');
// Extract the helper block (pool + alloc + free) and run it against a stub.
const start = src.indexOf('const _beamPool=');
assert(start >= 0, 'beam pool helpers present');
const end = src.indexOf('function _beamFree');
assert(end > start, 'beam free helper present');
const endClose = src.indexOf('}', src.indexOf('else disposeObject(beam);', end)) + 1;
const helperSrc = src.slice(start, endClose);
// Minimal THREE stub
let disposed = 0;
const THREE = {
  Vector3: class { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } },
  BufferGeometry: class { constructor() { this.attributes = {}; } setAttribute(n, a) { this.attributes[n] = a; return this; } computeBoundingSphere() { this.sphere = true; } },
  Float32BufferAttribute: class { constructor(arr) { this.array = arr; } setUsage() {} setXYZ(i, x, y, z) { this.array[i * 3] = x; this.array[i * 3 + 1] = y; this.array[i * 3 + 2] = z; } },
  DynamicDrawUsage: 1,
  Line: class { constructor(g, m) { this.geometry = g; this.material = m; this.userData = {}; this.visible = true; } },
  LineBasicMaterial: class { constructor(o) { this.color = { v: o.color, set(v) { this.v = v; } }; this.opacity = o.opacity; this.transparent = o.transparent; } },
};
const disposeObject = () => { disposed++; };
const scope = { THREE, disposeObject };
const run = new Function('THREE', 'disposeObject', helperSrc + '\nreturn {_beamPool,_beamAlloc,_beamFree,_beamDir,_beamUp};');
const api = run(THREE, disposeObject);
let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('PASS ' + name); };
test('fresh alloc creates beam with endpoints and tint', () => {
  const b = api._beamAlloc(0, 1, 2, 3, 4, 5, '#ff0000');
  assert.deepEqual([...b.geometry.attributes.position.array], [0, 1, 2, 3, 4, 5]);
  assert.equal(b.material.color.v, '#ff0000');
  assert.equal(b.userData.from.x, 0); assert.equal(b.userData.to.z, 5);
});
test('released beams are reused with reset state', () => {
  const a = api._beamAlloc(0, 0, 0, 1, 1, 1, '#111111');
  a.userData.boom = true; a.userData.proj = { x: 1 }; a.material.opacity = 0.2;
  api._beamFree(a);
  assert.equal(api._beamPool.length, 1);
  const b = api._beamAlloc(9, 9, 9, 8, 8, 8, '#222222');
  assert.equal(b, a, 'same object reused');
  assert.deepEqual([...b.geometry.attributes.position.array], [9, 9, 9, 8, 8, 8]);
  assert.equal(b.material.color.v, '#222222');
  assert.equal(b.material.opacity, .9);
  assert.equal(b.userData.boom, false);
  assert.equal(b.userData.proj, null);
  assert.equal(b.visible, true);
});
test('pool caps at 320, overflow disposes', () => {
  api._beamPool.length = 0; disposed = 0;
  const made = [];
  for (let i = 0; i < 330; i++) made.push(api._beamAlloc(0, 0, 0, 1, 1, 1, '#333333'));
  for (const b of made) api._beamFree(b);
  assert.equal(api._beamPool.length, 320);
  assert.equal(disposed, 10);
});
console.log(passed + ' beam pool checks passed');
