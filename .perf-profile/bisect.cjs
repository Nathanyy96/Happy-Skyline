'use strict';
// Pairs the reverted baseline against one single-change variant per run.
const { execFileSync } = require('child_process');
const fs = require('fs');
const rounds = Number(process.argv[2] || 6);
const populations = (process.argv[3] || '150,300').split(',').map(Number);
const variants = process.argv[4] ? process.argv[4].split(',') : ['index', 'move', 'wrap', 'net'];
const steps = Number(process.argv[5] || 1500);
const node = process.execPath;
const run = (dir, population) => JSON.parse(execFileSync(node, ['.perf-profile/run-one.cjs', dir, String(population), '600', String(steps)], { encoding: 'utf8' }).trim());
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const parts = { index: ['traffic-control.js'], move: ['simulation.js'], wrap: ['operations.js', 'mobility.js'], net: ['network.js'], movea: [], moveb: [], prepared: [] };
const report = [];
for (const variant of variants) {
  for (const file of parts[variant] || []) fs.copyFileSync('.perf-profile/after/' + file, '.perf-profile/variant_' + variant + '/' + file);
}
for (const population of populations) {
  for (const variant of variants) {
    const rows = [];
    for (let round = 0; round < rounds; round++) {
      const order = round % 2 ? ['.perf-profile/variant_' + variant, '.perf-profile/before'] : ['.perf-profile/before', '.perf-profile/variant_' + variant];
      const values = {};
      for (const dir of order) values[dir] = run(dir, population);
      rows.push({ before: values['.perf-profile/before'], variant: values['.perf-profile/variant_' + variant] });
    }
    const hashes = new Set(rows.flatMap(row => [row.before.hash, row.variant.hash]));
    const beforeWall = median(rows.map(row => row.before.wallMs)), variantWall = median(rows.map(row => row.variant.wallMs));
    const beforeCpu = median(rows.map(row => row.before.cpuMs)), variantCpu = median(rows.map(row => row.variant.cpuMs));
    const faster = rows.filter(row => row.variant.wallMs < row.before.wallMs).length;
    const entry = { population, variant, identical: hashes.size === 1, fasterRounds: faster, rounds, beforeWallMedian: beforeWall, variantWallMedian: variantWall, beforeCpuMedian: beforeCpu, variantCpuMedian: variantCpu, wallReduction: 1 - variantWall / beforeWall, cpuReduction: 1 - variantCpu / beforeCpu };
    report.push(entry);
    console.log(population + ' ' + variant.padEnd(6) + ' wall ' + (100 * entry.wallReduction).toFixed(1).padStart(6) + '%  cpu ' + (100 * entry.cpuReduction).toFixed(1).padStart(6) + '%  faster ' + faster + '/' + rounds + '  identical=' + entry.identical);
  }
}
fs.writeFileSync('design/bisect-performance.json', JSON.stringify(report, null, 2));
