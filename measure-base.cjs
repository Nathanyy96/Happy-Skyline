'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const NODE = process.execPath;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dpro-'));
fs.cpSync('dist', path.join(tmp, 'dist'), { recursive: true });
fs.writeFileSync(path.join(tmp, 'run.cjs'), `'use strict';
global.self=global;global.window=global;
require(${JSON.stringify(path.join(tmp, 'dist', 'war.js'))});
const fs=require('fs'),{performance}=require('perf_hooks');
const S=BayfrontSimulation.Simulation;
let plans=0,moves=0,moveMs=0,reroutes=0;
const op=S.prototype.plan;S.prototype.plan=function(...a){plans++;return op.call(this,...a);};
const om=S.prototype.move;S.prototype.move=function(m,dt){moves++;const t=performance.now();try{return om.call(this,m,dt);}finally{moveMs+=performance.now()-t;}};
const orr=S.prototype.reroute;S.prototype.reroute=function(c){reroutes++;return orr.call(this,c);};
const c=new BayfrontFine.FineCity(JSON.parse(fs.readFileSync('dist/examples/showcase-city.json','utf8')));
c.setDefensePolicy('attacks',false);c.s.development.nextArrival=1e9;
for(let i=0;i<60;i++)c.step(.05);
for(let i=0;i<200;i++){
  plans=0;moves=0;moveMs=0;reroutes=0;
  const a=performance.now();c.step(.05);const ms=performance.now()-a;
  if(ms>12||c.sim.clock%5<0.06)console.log('clock='+c.sim.clock.toFixed(2),'ms='+ms.toFixed(1),'moves='+moves,'moveMs='+moveMs.toFixed(1),'reroutes='+reroutes,'plans='+plans);
}
`);
try { console.log(execFileSync(NODE, ['run.cjs'], { cwd: path.join(tmp), timeout: 240000 }).toString()); }
catch (e) { console.log('FAILED: ' + String(e.stdout || e.message).slice(0, 800)); }
fs.rmSync(tmp, { recursive: true, force: true });
