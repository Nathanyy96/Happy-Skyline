'use strict';
// Attributes per-step cost to each subsystem by replacing its step wrapper with a passthrough.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const files = process.argv.slice(2);
const node = process.execPath;
const work = '.perf-profile/attr';
const baseline = Number(process.env.BASELINE || 0);

function patch(file) {
  const text = fs.readFileSync('dist/' + file, 'utf8');
  const marker = 'Simulation.prototype.step=function(dt){';
  const at = text.indexOf(marker);
  if (at < 0) return null;
  let i = at + marker.length, depth = 1;
  while (i < text.length && depth > 0) {
    const ch = text[i++];
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
  }
  const body = text.slice(at + marker.length, i - 1);
  const inner = body.match(/([A-Za-z_$][\w$]*)\.call\(this,dt\)/);
  if (!inner) return null;
  const replacement = 'Simulation.prototype.step=function(dt){return ' + inner[1] + '.call(this,dt);};';
  fs.writeFileSync(work + '/' + file, text.slice(0, at) + replacement + text.slice(i));
  return inner[1];
}

const measure = () => JSON.parse(execFileSync(node, ['.perf-profile/run-one.cjs', work, '1000', '600', '900'], { encoding: 'utf8' }).trim());
fs.mkdirSync(work, { recursive: true });
const rows = [];
for (const file of files) {
  for (const name of fs.readdirSync('dist')) if (name.endsWith('.js')) fs.copyFileSync('dist/' + name, work + '/' + name);
  const inner = patch(file);
  if (!inner) { console.log(file + ': no step wrapper'); continue; }
  const result = measure();
  rows.push({ file, inner, cpuMs: +result.cpuMs.toFixed(0), wallMs: +result.wallMs.toFixed(0), hash: result.hash });
  console.log(file + ' removed -> cpu ' + result.cpuMs.toFixed(0) + ' ms, wall ' + result.wallMs.toFixed(0) + ' ms, hash ' + result.hash);
}
for (const name of fs.readdirSync('dist')) if (name.endsWith('.js')) fs.copyFileSync('dist/' + name, work + '/' + name);
const base = measure();
console.log('baseline cpu ' + base.cpuMs.toFixed(0) + ' ms, wall ' + base.wallMs.toFixed(0) + ' ms, hash ' + base.hash);
const total = base.cpuMs;
for (const row of rows) {
  row.costMs = +(total - row.cpuMs).toFixed(0);
  row.share = +(100 * (total - row.cpuMs) / total).toFixed(1);
}
console.log(JSON.stringify({ baselineCpu: +total.toFixed(0), baselineWall: +base.wallMs.toFixed(0), rows: rows.sort((a, b) => b.costMs - a.costMs) }, null, 2));
fs.writeFileSync('design/step-attribution.json', JSON.stringify({ baselineCpu: +total.toFixed(0), baselineWall: +base.wallMs.toFixed(0), rows: rows.sort((a, b) => b.costMs - a.costMs) }, null, 2));
