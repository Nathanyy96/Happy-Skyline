'use strict';
// Paired, interleaved before/after benchmark in separate processes.
const { execFileSync } = require('child_process');
const fs = require('fs');
const rounds = Number(process.argv[2] || 8);
const populations = (process.argv[3] || '300,150').split(',').map(Number);
const steps = Number(process.argv[4] || 1500);
const node = process.execPath;
const run = (distDir, population) => JSON.parse(execFileSync(node, ['.perf-profile/run-one.cjs', distDir, String(population), '600', String(steps)], { encoding: 'utf8' }).trim());
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const summary = [];
for (const population of populations) {
  const rows = [];
  for (let round = 0; round < rounds; round++) {
    const order = round % 2 ? ['after', 'before'] : ['before', 'after'];
    const result = {};
    for (const version of order) result[version] = run('.perf-profile/' + version, population);
    rows.push({ round, before: result.before, after: result.after });
    console.log(population + ' #' + round + ' before ' + result.before.cpuMs.toFixed(0) + '/' + result.before.wallMs.toFixed(0) + ' ms, after ' + result.after.cpuMs.toFixed(0) + '/' + result.after.wallMs.toFixed(0) + ' ms');
  }
  const hashes = new Set(rows.flatMap(row => [row.before.hash, row.after.hash]));
  const entry = {
    population, rounds, steps, identical: hashes.size === 1, hashes: [...hashes],
    beforeCpuMedian: median(rows.map(row => row.before.cpuMs)), afterCpuMedian: median(rows.map(row => row.after.cpuMs)),
    beforeWallMedian: median(rows.map(row => row.before.wallMs)), afterWallMedian: median(rows.map(row => row.after.wallMs)),
    beforeCpuTotal: rows.reduce((n, row) => n + row.before.cpuMs, 0), afterCpuTotal: rows.reduce((n, row) => n + row.after.cpuMs, 0),
    beforeWallTotal: rows.reduce((n, row) => n + row.before.wallMs, 0), afterWallTotal: rows.reduce((n, row) => n + row.after.wallMs, 0),
    fasterRounds: rows.filter(row => row.after.wallMs < row.before.wallMs).length, rows
  };
  entry.cpuReduction = 1 - entry.afterCpuMedian / entry.beforeCpuMedian;
  entry.wallReduction = 1 - entry.afterWallMedian / entry.beforeWallMedian;
  entry.cpuTotalReduction = 1 - entry.afterCpuTotal / entry.beforeCpuTotal;
  entry.wallTotalReduction = 1 - entry.afterWallTotal / entry.beforeWallTotal;
  summary.push(entry);
  console.log(population + ' identical=' + entry.identical + ' cpu -' + (100 * entry.cpuReduction).toFixed(1) + '% wall -' + (100 * entry.wallReduction).toFixed(1) + '% (totals cpu -' + (100 * entry.cpuTotalReduction).toFixed(1) + '% wall -' + (100 * entry.wallTotalReduction).toFixed(1) + '%), after faster in ' + entry.fasterRounds + '/' + rounds);
}
fs.writeFileSync(process.argv[5] || 'design/居民維護與車輛查詢第十二輪.json', JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary.map(({ rows, ...rest }) => rest), null, 2));
