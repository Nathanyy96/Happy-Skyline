'use strict';
require('./dist/war');
const fs = require('fs');
const state = JSON.parse(fs.readFileSync('dist/examples/showcase-city.json', 'utf8'));
const c = new BayfrontFine.FineCity(state);
const D = BayfrontDefense;
console.log('lots', c.s.lots.length, 'people', c.sim.s.people.length, 'vehicles', c.sim.s.vehicles.length);
c.setDefensePolicy('attacks', false);
c.s.development.nextArrival = 1e9;
const kinds = ['tank', 'armored', 'assault', 'infantry', 'mlrs', 'aa', 'mortar'];
function army(side, cx, cy, count) {
  for (let i = 0; i < count; i++) {
    const kind = kinds[i % kinds.length], at = { x: cx + (i % 20) * 1.6, y: cy + Math.floor(i / 20) * 1.6 };
    const ids = [];
    for (let j = 0; j < D.TYPES[kind].crew; j++) { const p = { id: c.sim.s.nextPerson++, external: true, health: 100, jobId: null, worker: false, x: at.x, y: at.y, state: 'WORKING', route: [], index: 0, d: 0 }; c.sim.s.people.push(p); ids.push(p.id); }
    const u = D.newUnit(c.sim, kind, side, at, ids, null);
    u.ammo = D.TYPES[kind].ammo || 0; u.state = 'READY'; u.mission = 'guard';
  }
}
army('player', 60, 60, 120); army('neighbor', 140, 60, 120);
let peakShots = 0, peakMs = 0;
for (let m = 1; m <= 5; m++) {
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 60 * 20; i++) c.step(.05);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 1200;
  peakMs = Math.max(peakMs, ms);
  for (const u of c.sim.s.defense.units) if (u.hp > 0) { u.ammo = D.TYPES[u.kind].ammo || 0; }
  const d = c.sim.s.defense;
  peakShots = Math.max(peakShots, d.shots.length);
  const mem = process.memoryUsage();
  console.log('t+' + m + ' step-ms=' + ms.toFixed(2) + ' heap=' + (mem.heapUsed / 1048576).toFixed(0) + 'MB alive=' + d.units.filter(function (u) { return u.hp > 0; }).length + ' shots=' + d.shots.length);
}
console.log('peakMs', peakMs.toFixed(2), 'peakShots', peakShots);
