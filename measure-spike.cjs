'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const NODE = process.execPath;
const MODS = ['war','city-policy','neighbor-city','mobility','defense','population','logistics','operations','research','harbor','safety','rural','municipal','development','transit','civic','rescue'];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dpro-'));
fs.cpSync('dist', path.join(tmp, 'dist'), { recursive: true });
for (const m of MODS) {
  const F = path.join(tmp, 'dist', m + '.js');
  let s = fs.readFileSync(F, 'utf8');
  const tag = 'Simulation.prototype.step=function(dt){';
  const i = s.indexOf(tag);
  let d = 0, j = i;
  for (; j < s.length; j++) { if (s[j] === '{') d++; else if (s[j] === '}') { d--; if (d === 0) break; } }
  const body = s.slice(i + tag.length, j);
  s = s.slice(0, i + tag.length) + 'const __t0=performance.now();try{' + body + '}finally{global.__T["' + m + '"]=(global.__T["' + m + '"]||0)+performance.now()-__t0;}' + s.slice(j);
  fs.writeFileSync(F, s);
}
{
  const F = path.join(tmp, 'dist', 'simulation.js');
  let s = fs.readFileSync(F, 'utf8');
  const tag = ' step(dt){this.clock=this.city.s.time;';
  const i = s.indexOf(tag);
  let d = 0, j = i + 1;
  for (; j < s.length; j++) { if (s[j] === '{') d++; else if (s[j] === '}') { d--; if (d === 0) break; } }
  const body = s.slice(i + tag.length, j);
  s = s.slice(0, i + tag.length) + 'const __t0=performance.now();try{' + body + '}finally{global.__T["base"]=(global.__T["base"]||0)+performance.now()-__t0;}' + s.slice(j);
  fs.writeFileSync(F, s);
}
const order = JSON.stringify([...MODS, 'base']);
fs.writeFileSync(path.join(tmp, 'run.cjs'), `'use strict';
global.self=global;global.window=global;global.__T={};
require(${JSON.stringify(path.join(tmp, 'dist', 'war.js'))});
const fs=require('fs'),{performance}=require('perf_hooks');
const order=${order};
const c=new BayfrontFine.FineCity(JSON.parse(fs.readFileSync('dist/examples/showcase-city.json','utf8')));
c.setDefensePolicy('attacks',false);c.s.development.nextArrival=1e9;
for(let i=0;i<60;i++)c.step(.05);
const agg={};
for(let i=0;i<200;i++){
  for(const m of order)global.__T[m]=0;
  const a=performance.now();c.step(.05);const total=performance.now()-a;
  const v={};for(const m of order)v[m]=global.__T[m]||0;
  const k=c.sim.clock%5<0.06?'spike':'normal';
  agg[k]=agg[k]||{n:0,total:0,own:{}};
  agg[k].n++;agg[k].total+=total;
  for(let x=0;x<order.length;x++){const own=v[order[x]]-(x+1<order.length?v[order[x+1]]:0);agg[k].own[order[x]]=(agg[k].own[order[x]]||0)+own;}
}
for(const k of ['normal','spike']){
  console.log('==='+k+' n='+agg[k].n+' tickAvg='+(agg[k].total/agg[k].n).toFixed(2));
  const rows=order.map(m=>[m,agg[k].own[m]/agg[k].n]).sort((a,b)=>b[1]-a[1]).slice(0,8);
  for(const [m,ms] of rows)console.log('  '+m,ms.toFixed(2));
}
`);
try { console.log(execFileSync(NODE, ['run.cjs'], { cwd: path.join(tmp), timeout: 240000 }).toString()); }
catch (e) { console.log('FAILED: ' + String(e.stdout || e.message).slice(0, 500)); }
fs.rmSync(tmp, { recursive: true, force: true });
