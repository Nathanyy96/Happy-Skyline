'use strict';
// One isolated measurement: build the fixture, warm up, time the measured segment.
const crypto = require('crypto');
const { scaleCity } = require('./fixture.cjs');
const distDir = process.argv[2], population = Number(process.argv[3]), warm = Number(process.argv[4]), steps = Number(process.argv[5]);
const city = scaleCity(distDir, population, 0, true);
for (let i = 0; i < warm; i++) city.step(.05);
const cpuBefore = process.cpuUsage();
const started = process.hrtime.bigint();
for (let i = 0; i < steps; i++) city.step(.05);
const wallMs = Number(process.hrtime.bigint() - started) / 1e6;
const cpu = process.cpuUsage(cpuBefore);
const cpuMs = (cpu.user + cpu.system) / 1000;
const hash = crypto.createHash('sha256').update(city.serialize()).digest('hex').slice(0, 12);
console.log(JSON.stringify({
  distDir, population, steps, wallMs, cpuMs, hash,
  vehicles: city.sim.s.vehicles.length, people: city.sim.s.people.length,
  driving: city.sim.s.vehicles.filter(v => v.state.startsWith('DRIVING')).length,
  commutes: city.sim.s.completedCommutes, work: Math.round(city.sim.s.workUnits)
}));
