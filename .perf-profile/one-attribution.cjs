'use strict';
// Precise passthrough attribution: tokenizer-aware brace matching, verified byte-identical tail.
const fs = require('fs');

function matchBrace(text, openAt) {
  let depth = 0, i = openAt;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch; i++;
      while (i < text.length) {
        if (text[i] === '\\') { i += 2; continue; }
        if (text[i] === quote) break;
        i++;
      }
      i++; continue;
    }
    if (ch === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (ch === '/' && text[i + 1] === '*') { const end = text.indexOf('*/', i + 2); i = end < 0 ? text.length : end + 2; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return i; }
    i++;
  }
  throw new Error('unbalanced');
}

function passthrough(file) {
  const text = fs.readFileSync('dist/' + file, 'utf8');
  const marker = 'Simulation.prototype.step=function(dt)';
  const at = text.indexOf(marker);
  if (at < 0) return null;
  const open = text.indexOf('{', at + marker.length);
  const close = matchBrace(text, open);
  const body = text.slice(open, close + 1);
  const inner = body.match(/([A-Za-z_$][\w$]*)\.call\(this,dt\)/);
  if (!inner) return null;
  return { head: text.slice(0, open), tail: text.slice(close + 1), replacement: '{return ' + inner[1] + '.call(this,dt);}', inner: inner[1] };
}

const file = process.argv[2];
const work = '.perf-profile/attr4';
fs.mkdirSync(work, { recursive: true });
for (const name of fs.readdirSync('dist')) {
  const from = 'dist/' + name;
  if (fs.statSync(from).isFile()) fs.copyFileSync(from, work + '/' + name);
}
const part = passthrough(file);
if (!part) throw new Error('no wrapper');
const original = fs.readFileSync('dist/' + file, 'utf8');
const patched = part.head + part.replacement + part.tail;
if (patched.slice(patched.length - part.tail.length) !== part.tail) throw new Error('tail mismatch');
fs.writeFileSync(work + '/' + file, patched);
const { execFileSync } = require('child_process');
const run = dir => JSON.parse(execFileSync(process.execPath, ['.perf-profile/run-one.cjs', dir, '1000', '600', '900'], { encoding: 'utf8' }).trim());
const base = run('dist'), variant = run(work);
console.log(JSON.stringify({
  file, inner: part.inner,
  baseCpu: +base.cpuMs.toFixed(0), variantCpu: +variant.cpuMs.toFixed(0),
  costMs: +(base.cpuMs - variant.cpuMs).toFixed(0), share: +(100 * (base.cpuMs - variant.cpuMs) / base.cpuMs).toFixed(1),
  baseHash: base.hash, variantHash: variant.hash, identical: base.hash === variant.hash
}));
