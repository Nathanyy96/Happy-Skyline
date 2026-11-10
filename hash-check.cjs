'use strict';
// Determinism check: fixed scenario hash must not change across perf refactors.
require('./dist/war');
const fs = require('fs'), crypto = require('crypto');
const c = new BayfrontFine.FineCity(JSON.parse(fs.readFileSync('dist/examples/showcase-city.json', 'utf8')));
c.setDefensePolicy('attacks', false);
for (let i = 0; i < 600; i++) c.step(.05);
console.log(crypto.createHash('sha256').update(c.serialize()).digest('hex'));
