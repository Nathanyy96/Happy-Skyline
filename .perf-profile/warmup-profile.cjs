'use strict';
// Profiles city construction + first steps: node .perf-profile/warmup-profile.cjs <distDir> <saveFile> <steps> <out>
const fs = require('fs');
const inspector = require('node:inspector');
const path = require('path');
const distDir = process.argv[2] || 'dist';
const saveFile = process.argv[3] || 'dist/examples/recruitment-city.json';
const steps = Number(process.argv[4] || 400);
const out = process.argv[5] || '.perf-profile/warmup.cpuprofile';
require(path.resolve(distDir, 'war.js'));
const save = JSON.parse(fs.readFileSync(saveFile, 'utf8'));
const session = new inspector.Session();
session.connect();
const post = (method, params) => new Promise((resolve, reject) => session.post(method, params, (error, result) => error ? reject(error) : resolve(result)));
(async () => {
  await post('Profiler.enable');
  await post('Profiler.setSamplingInterval', { interval: 200 });
  await post('Profiler.start');
  const startBuild = process.hrtime.bigint();
  const city = new BayfrontFine.FineCity(save);
  const buildMs = Number(process.hrtime.bigint() - startBuild) / 1e6;
  const startSteps = process.hrtime.bigint();
  for (let i = 0; i < steps; i++) city.step(.05);
  const stepMs = Number(process.hrtime.bigint() - startSteps) / 1e6;
  const { profile } = await post('Profiler.stop');
  fs.writeFileSync(out, JSON.stringify(profile));
  session.disconnect();
  console.log(JSON.stringify({ city: saveFile, lots: city.s.lots.length, people: city.sim.s.people.length, buildMs: Math.round(buildMs), steps, stepMs: Math.round(stepMs), stepsPerSecond: Math.round(steps / (stepMs / 1000)), hash: require('crypto').createHash('sha256').update(city.serialize()).digest('hex').slice(0, 12) }));
})();
