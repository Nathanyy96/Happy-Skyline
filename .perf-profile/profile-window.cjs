'use strict';
// Profiles only the post-warmup window: node .perf-profile/profile-window.cjs <distDir> <population> <warm> <steps> <out>
const fs = require('fs');
const inspector = require('node:inspector');
const { scaleCity } = require('./fixture.cjs');
const distDir = process.argv[2] || 'dist', population = Number(process.argv[3] || 300), warm = Number(process.argv[4] || 600), steps = Number(process.argv[5] || 4000);
const out = process.argv[6] || '.perf-profile/window.cpuprofile';
const city = scaleCity(distDir, population, 0, true);
for (let i = 0; i < warm; i++) city.step(.05);
const session = new inspector.Session();
session.connect();
const post = (method, params) => new Promise((resolve, reject) => session.post(method, params, (error, result) => error ? reject(error) : resolve(result)));
(async () => {
  await post('Profiler.enable');
  await post('Profiler.setSamplingInterval', { interval: 200 });
  await post('Profiler.start');
  const started = process.hrtime.bigint();
  for (let i = 0; i < steps; i++) city.step(.05);
  const wallMs = Number(process.hrtime.bigint() - started) / 1e6;
  const { profile } = await post('Profiler.stop');
  fs.writeFileSync(out, JSON.stringify(profile));
  session.disconnect();
  console.log(JSON.stringify({ wallMs: +wallMs.toFixed(0), steps, hash: require('crypto').createHash('sha256').update(city.serialize()).digest('hex').slice(0, 12) }));
})();
