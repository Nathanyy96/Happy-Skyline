'use strict';
// A/B: patch caps on a COPY of dist, measure hot/cold/clears + heap
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const NODE = process.execPath;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'captest-'));
fs.cpSync('dist', path.join(tmp, 'dist'), { recursive: true });
{
  const F = path.join(tmp, 'dist', 'network.js');
  let s = fs.readFileSync(F, 'utf8');
  // two finish closures: trees.size>64 and totals >131072
  s = s.split('trees.size>64').join('trees.size>256');
  s = s.split('>131072').join('>524288');
  fs.writeFileSync(F, s);
}
{
  const F = path.join(tmp, 'dist', 'simulation.js');
  let s = fs.readFileSync(F, 'utf8');
  s = s.split('this.routeCache.size>8192').join('this.routeCache.size>32768');
  s = s.split('cache.values.size>512').join('cache.values.size>4096');
  fs.writeFileSync(F, s);
}
{
  const F = path.join(tmp, 'dist', 'neighbor-city.js');
  let s = fs.readFileSync(F, 'utf8');
  s = s.split('cache.size>=8192').join('cache.size>=65536');
  fs.writeFileSync(F, s);
}
fs.writeFileSync(path.join(tmp, 'run.cjs'), `'use strict';
global.self=global;global.window=global;
require(${JSON.stringify(path.join(tmp, 'dist', 'war.js'))});
const fs=require('fs'),{performance}=require('perf_hooks');
const S=BayfrontSimulation.Simulation,N=BayfrontNetwork.Network;
let plans=0,hot=0,cold=0,hotMs=0,coldMs=0,clears=0,clearMs=0;
const op=S.prototype.plan;S.prototype.plan=function(...a){plans++;return op.call(this,...a);};
const orr=N.prototype.route;N.prototype.route=function(...a){const t=performance.now();const r=orr.call(this,...a);const ms=performance.now()-t;if(ms>0.05){cold++;coldMs+=ms;}else{hot++;hotMs+=ms;}return r;};
const oc=S.prototype.connectionClear;S.prototype.connectionClear=function(...a){clears++;const t=performance.now();try{return oc.call(this,...a);}finally{clearMs+=performance.now()-t;}};
const c=new BayfrontFine.FineCity(JSON.parse(fs.readFileSync('dist/examples/showcase-city.json','utf8')));
c.setDefensePolicy('attacks',false);c.s.development.nextArrival=1e9;
for(let i=0;i<60;i++)c.step(.05);
for(let i=0;i<200;i++){
  plans=0;hot=0;cold=0;hotMs=0;coldMs=0;clears=0;clearMs=0;
  const a=performance.now();c.step(.05);const ms=performance.now()-a;
  if(ms>14||c.sim.clock%5<0.06){
    console.log('clock='+c.sim.clock.toFixed(2),'ms='+ms.toFixed(1),'plans='+plans,
      'hot='+hot+'('+hotMs.toFixed(1)+')','cold='+cold+'('+coldMs.toFixed(1)+')',
      'clears='+clears+'('+clearMs.toFixed(1)+')');
  }
}
console.log('final: routeTrees='+c.sim.network.routeTrees.size,'treeTotal='+c.sim.network.routeTreeTotal,'routeCache='+c.sim.routeCache.size,'heapMB='+Math.round(process.memoryUsage().heapUsed/1048576));
`);
try { console.log(execFileSync(NODE, ['run.cjs'], { cwd: path.join(tmp), timeout: 240000 }).toString()); }
catch (e) { console.log('FAILED: ' + String(e.stdout || e.message).slice(0, 800)); }
fs.rmSync(tmp, { recursive: true, force: true });
