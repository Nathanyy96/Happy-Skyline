'use strict';
// Splits logistics step self time between the once-per-10s auto() pass and the per-step order loop.
const fs = require('fs');
const { execFileSync } = require('child_process');
const work = '.perf-profile/attr3';
fs.mkdirSync(work, { recursive: true });
for (const name of fs.readdirSync('dist')) {
  const from = 'dist/' + name;
  if (!fs.statSync(from).isFile()) continue;
  fs.copyFileSync(from, work + '/' + name);
}
let text = fs.readFileSync(work + '/logistics.js', 'utf8');
const autoCall = 'auto(this);';
const at = text.indexOf(autoCall);
if (at < 0) throw new Error('auto call missing');
text = text.slice(0, at) + '(()=>{const t0=process.hrtime.bigint();auto(this);globalThis.__autoMs=(globalThis.__autoMs||0)+Number(process.hrtime.bigint()-t0)/1e6;})();' + text.slice(at + autoCall.length);
const ordersLoop = 'for(const o of s.orders.filter(active)){const p=this.person(o.driverId),c=this.car(o.vehicleId);if(!p||!c){o.status=\'ORPHANED\';continue;}';
if (!text.includes(ordersLoop)) throw new Error('order loop missing');
text = text.replace(ordersLoop, 'for(const o of s.orders.filter(active)){const p=this.person(o.driverId),c=this.car(o.vehicleId);if(!p||!c){o.status=\'ORPHANED\';continue;}globalThis.__orderScans=(globalThis.__orderScans||0)+1;');
fs.writeFileSync(work + '/logistics.js', text);
const script = `
globalThis.__autoMs=0;globalThis.__orderScans=0;
const {scaleCity}=require('./fixture.cjs');
const city=scaleCity(${JSON.stringify(work)},1000,0,true);
for(let i=0;i<600;i++)city.step(.05);
globalThis.__autoMs=0;globalThis.__orderScans=0;
const started=process.hrtime.bigint();
for(let i=0;i<900;i++)city.step(.05);
const wallMs=Number(process.hrtime.bigint()-started)/1e6;
console.log(JSON.stringify({wallMs:+wallMs.toFixed(0),autoMs:+globalThis.__autoMs.toFixed(0),orderScans:globalThis.__orderScans,lots:city.s.lots.length,orders:city.s.logistics.orders.length}));
`;
fs.writeFileSync('.perf-profile/attr3-run.cjs', script);
console.log(execFileSync(process.execPath, ['.perf-profile/attr3-run.cjs'], { encoding: 'utf8' }).trim());
