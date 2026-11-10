'use strict';
// Self-cost attribution that keeps behavior identical: each wrapper's inner step call is timed.
const fs = require('fs');
const { execFileSync } = require('child_process');

const files = fs.readdirSync('dist').filter(n => n.endsWith('.js'));
const work = '.perf-profile/attr2';
fs.mkdirSync(work, { recursive: true });
for (const name of fs.readdirSync('dist')) if (name !== 'examples') {
  const from = 'dist/' + name, to = work + '/' + name;
  if (fs.statSync(from).isDirectory()) fs.cpSync(from, to, { recursive: true });
  else fs.copyFileSync(from, to);
}
const patched = [];
for (const file of files) {
  const path = work + '/' + file;
  let text = fs.readFileSync(path, 'utf8');
  const marker = 'Simulation.prototype.step=function(dt){';
  const at = text.indexOf(marker);
  if (at < 0) continue;
  const body = text.slice(at);
  const inner = body.match(/([A-Za-z_$][\w$]*)\.call\(this,dt\)/);
  if (!inner) continue;
  const call = inner[0];
  const replacement = '(()=>{const t0=process.hrtime.bigint(),r=' + call + ';globalThis.__simAttr[' + JSON.stringify(file) + ']=(globalThis.__simAttr[' + JSON.stringify(file) + ']||0)+Number(process.hrtime.bigint()-t0)/1e6;return r;})()';
  const callAt = text.indexOf(call, at);
  text = text.slice(0, callAt) + replacement + text.slice(callAt + call.length);
  fs.writeFileSync(path, text);
  patched.push({ file, inner: inner[1] });
}
console.log('patched ' + patched.length + ' wrappers');
const script = `
globalThis.__simAttr={};
const {scaleCity}=require('./fixture.cjs');
const city=scaleCity(${JSON.stringify(work)},1000,0,true);
for(let i=0;i<600;i++)city.step(.05);
const before={...globalThis.__simAttr};
const started=process.hrtime.bigint();
for(let i=0;i<900;i++)city.step(.05);
const wallMs=Number(process.hrtime.bigint()-started)/1e6;
const out={};for(const [k,v] of Object.entries(globalThis.__simAttr))out[k]=+(v-(before[k]||0)).toFixed(0);
console.log(JSON.stringify({wallMs:+wallMs.toFixed(0),steps:900,attr:out,
  hash:require('crypto').createHash('sha256').update(city.serialize()).digest('hex').slice(0,12)}));
`;
fs.writeFileSync(work + '/../attr-run.cjs', script);
const result = JSON.parse(execFileSync(process.execPath, ['.perf-profile/attr-run.cjs'], { encoding: 'utf8' }).trim().split('\n').at(-1));
const total = Object.values(result.attr).reduce((a, b) => a + b, 0);
const rows = Object.entries(result.attr).map(([file, ms]) => ({ file, ms, share: +(100 * ms / result.wallMs).toFixed(1), ofChain: +(100 * ms / total).toFixed(1) })).sort((a, b) => b.ms - a.ms);
console.log('wall ' + result.wallMs + ' ms over ' + result.steps + ' steps, hash ' + result.hash + ', chain total ' + total.toFixed(0) + ' ms');
for (const row of rows) console.log((row.ms + ' ms').padStart(9) + '  ' + (row.share + '%').padStart(6) + ' of wall  ' + row.file);
fs.writeFileSync('design/step-attribution.json', JSON.stringify({ wallMs: result.wallMs, steps: result.steps, hash: result.hash, rows }, null, 2));
