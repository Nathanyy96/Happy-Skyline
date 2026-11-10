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
let seed=42;Math.random=function(){seed|=0;seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};
global.self=global;global.window=global;global.__T={};
require(${JSON.stringify(path.join(tmp, 'dist', 'war.js'))});
const fs=require('fs'),{performance}=require('perf_hooks');
const order=${order};
const S=BayfrontSimulation.Simulation,N=BayfrontNetwork.Network;
let plans=0,routes=0,mils=0,uncs=0;
const op=S.prototype.plan;S.prototype.plan=function(...a){plans++;return op.call(this,...a);};
const orr=N.prototype.route;N.prototype.route=function(...a){routes++;return orr.call(this,...a);};
const om=N.prototype.militaryRoute;N.prototype.militaryRoute=function(...a){mils++;return om.call(this,...a);};
const ou=N.prototype.routeUncached;N.prototype.routeUncached=function(...a){uncs++;return ou.call(this,...a);};
const c=new BayfrontFine.FineCity(JSON.parse(fs.readFileSync('dist/examples/showcase-city.json','utf8')));
c.setDefensePolicy('attacks',false);c.s.development.nextArrival=1e9;
for(let i=0;i<60;i++)c.step(.05);
for(let i=0;i<200;i++){
  for(const m of order)global.__T[m]=0;
  plans=0;routes=0;mils=0;uncs=0;
  const a=performance.now();c.step(.05);const total=performance.now()-a;
  if(total>14||c.sim.clock%5<0.06){
    const v={};for(const m of order)v[m]=global.__T[m]||0;
    const rows=order.map(m=>[m,(v[m]-(0)).toFixed(1)]);
    console.log('clock='+c.sim.clock.toFixed(2),'ms='+total.toFixed(1),'plans='+plans,'route='+routes,'mil='+mils,'unc='+uncs);
    const own=order.map((m,x)=>[m,v[m]-(x+1<order.length?v[order[x+1]]:0)]);
    own.sort((a,b)=>b[1]-a[1]);
    console.log('   '+own.map(([m,x])=>m+'='+x.toFixed(1)).join(' '));
  }
}
`);
try { console.log(execFileSync(NODE, ['run.cjs'], { cwd: path.join(tmp), timeout: 240000 }).toString()); }
catch (e) { console.log('FAILED: ' + String(e.stdout || e.message).slice(0, 600)); }
fs.rmSync(tmp, { recursive: true, force: true });
