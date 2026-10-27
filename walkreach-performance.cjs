'use strict';
const fs=require('fs'),assert=require('assert/strict'),crypto=require('crypto'),{performance}=require('perf_hooks'),{scaleCity}=require('./scale-performance-fixture.cjs');
const P=BayfrontSimulation.Simulation.prototype,optimized=P.walkReachable;
function baseline(home,job){return !!this.plan(BayfrontSimulation.door(home),BayfrontSimulation.door(job),'walk',[home.id,job.id]);}
const results=[];
for(const pop of [100,300,500]){
  const runs=[];
  for(let r=0;r<3;r++)for(const updated of r%2?[true,false]:[false,true]){
    P.walkReachable=updated?optimized:baseline;
    const t=performance.now(),c=scaleCity(pop,0,true),setup=performance.now()-t;
    const start=performance.now();for(let i=0;i<600;i++)c.step(.05);
    const sim=performance.now()-start,hash=crypto.createHash('sha256').update(c.serialize()).digest('hex');
    runs.push({updated,setup,sim,hash});
    console.log(pop+' '+(updated?'new':'old')+' setup '+setup.toFixed(0)+' ms, 30s sim '+sim.toFixed(0)+' ms');
  }
  assert.equal(new Set(runs.map(x=>x.hash)).size,1,'walkReachable changed city state');
  const median=(updated,key)=>runs.filter(x=>x.updated===updated).map(x=>x[key]).sort((a,b)=>a-b)[1];
  results.push({pop,beforeSetup:median(false,'setup'),afterSetup:median(true,'setup'),beforeSim:median(false,'sim'),afterSim:median(true,'sim'),identical:true,runs});
}
P.walkReachable=optimized;
fs.writeFileSync('design/walkreach-performance.json',JSON.stringify(results,null,2));
console.log(JSON.stringify(results.map(({runs,...x})=>x)));
