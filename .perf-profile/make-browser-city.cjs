'use strict';
// Builds a settled 1000-resident city JSON for in-browser frame measurements.
const fs = require('fs');
const { scaleCity } = require('./fixture.cjs');
const population = Number(process.argv[2] || 1000), warm = Number(process.argv[3] || 900);
const city = scaleCity('dist', population, 0, true);
for (let i = 0; i < warm; i++) city.step(.05);
const state = JSON.parse(city.serialize());
state.example = true;
state.performanceTest = false;
fs.writeFileSync('dist/examples/perf-1000.json', JSON.stringify(state));
console.log(JSON.stringify({
  people: state.sim.people.length, vehicles: state.sim.vehicles.length, lots: state.lots.length,
  time: state.time, bytes: fs.statSync('dist/examples/perf-1000.json').size,
  employed: state.sim.people.filter(p => p.jobId != null && !p.deceased).length
}));
