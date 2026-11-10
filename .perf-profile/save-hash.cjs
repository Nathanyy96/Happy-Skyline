'use strict';
// node .perf-profile/save-hash.cjs <distDir> <saveFile> <steps>
const fs = require('fs');
const path = require('path');
const distDir = process.argv[2], saveFile = process.argv[3], steps = Number(process.argv[4] || 1500);
require(path.resolve(distDir, 'war.js'));
const city = new BayfrontFine.FineCity(JSON.parse(fs.readFileSync(saveFile, 'utf8')));
for (let i = 0; i < steps; i++) city.step(.05);
const hash = require('crypto').createHash('sha256').update(city.serialize()).digest('hex').slice(0, 12);
console.log(JSON.stringify({ distDir, save: saveFile.replace(/^.*\//, ''), people: city.sim.s.people.length, lots: city.s.lots.length, hash }));
