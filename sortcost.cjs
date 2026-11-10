'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const NODE = process.execPath;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sortcost-'));
fs.cpSync('dist', path.join(tmp, 'dist'), { recursive: true });
{
  const F = path.join(tmp, 'dist', 'simulation.js');
  let s = fs.readFileSync(F, 'utf8');
  // wrap pairs build+sort+loop per pass with timing
  const needle = 'for(const limit of [...new Set([candidateLimit,96])]){';
  const i = s.indexOf(needle);
  const patched = needle + 'const __pp=performance.now();';
  s = s.slice(0, i) + patched + s.slice(i + needle.length);
  // find matching close of the for body: locate 'let bestPi=0,bestQi=0;' then the for(pair) loop end... simpler: time to end of planNetwork
  const endMark = 'for(const pair of pairs){';
  const k = s.indexOf(endMark);
  // instrument: after pairs.sort line
  const sortLine = 'pairs.sort((p,q)=>p[0]-q[0]||p[1]-q[1]||p[2]-q[2]);';
  // actual text may differ; find 'pairs.sort'
  const si = s.indexOf('pairs.sort');
  const se = s.indexOf(';', si);
  const sortStmt = s.slice(si, se + 1);
  console.log('SORTSTMT: ' + JSON.stringify(sortStmt.slice(0, 160)));
  s = s.slice(0, se + 1) + 'global.__SORTMS=(global.__SORTMS||0)+performance.now()-__pp;global.__SORTN=(global.__SORTN||0)+pairs.length;' + s.slice(se + 1);
  fs.writeFileSync(F, s);
}
fs.writeFileSync(path.join(tmp, 'run.cjs'), `'use strict';
global.self=global;global.window=global;global.__SORTMS=0;global.__SORTN=0;
require(${JSON.stringify(path.join(tmp, 'dist', 'war.js'))});
const fs=require('fs'),{performance}=require('perf_hooks');
const c=new BayfrontFine.FineCity(JSON.parse(fs.readFileSync('dist/examples/showcase-city.json','utf8')));
c.setDefensePolicy('attacks',false);c.s.development.nextArrival=1e9;
for(let i=0;i<60;i++)c.step(.05);
for(let i=0;i<200;i++){
  global.__SORTMS=0;global.__SORTN=0;
  const a=performance.now();c.step(.05);const ms=performance.now()-a;
  if(ms>14||c.sim.clock%5<0.06){
    console.log('clock='+c.sim.clock.toFixed(2),'ms='+ms.toFixed(1),'sortMs='+global.__SORTMS.toFixed(1),'pairs='+global.__SORTN);
  }
}
`);
try { console.log(execFileSync(NODE, ['run.cjs'], { cwd: path.join(tmp), timeout: 240000 }).toString()); }
catch (e) { console.log('FAILED: ' + String(e.stdout || e.message).slice(0, 800)); }
fs.rmSync(tmp, { recursive: true, force: true });
