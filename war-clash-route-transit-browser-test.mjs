import assert from "node:assert/strict";
import {chromium} from 'playwright';
import {createStaticServer} from './dist/war-clash/server.js';
const server=createStaticServer(); await new Promise(r=>server.listen(0,'127.0.0.1',r));
const b=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
const p=await b.newPage(); const errors=[]; p.on('pageerror',e=>errors.push(e.message));
await p.goto('http://127.0.0.1:'+server.address().port+'/?selftest&world',{timeout:90000});
const outcomes=await p.evaluate(()=>{
 const g=window.warClash, {cities,test}=g;
 const lookup=(name)=>cities.find(c=>c.name===name);
 function run({type,target,obstacle,origin,harbor=false}) {
   test.clear();
   for (const unit of g.units) unit.dead=true;
   const mission=lookup(target), hazard=lookup(obstacle);
   mission.owned=false;
   hazard.owned=false;
   if(type==="jet") Object.assign(hazard,{fort:100,maxfort:100,advancedDefense:true,cooldown:0});
   const point=harbor?hazard.harborOutpost.post:hazard;
   const u=g.addUnit(type,false,origin.x,origin.z);
   Object.assign(u,{mode:"attack",target:mission.index,rally:false,offsetX:0,offsetZ:0,
     flightState:"cruise",ftb:false,altitude:12,cooldown:0, hp:2000,max:2000});
   let min=Infinity, maxStep=0,minGoal=Infinity, total=0, points=[], warned=false, retainedTargetThroughout=true;
   for(let i=0;i<640;i++){
     const before={x:u.x,z:u.z};
     test.simulate(.1);
     const step=Math.hypot(u.x-before.x,u.z-before.z);
     total+=step; maxStep=Math.max(maxStep,step);
     min=Math.min(min,Math.hypot(u.x-point.x,u.z-point.z));
     minGoal=Math.min(minGoal,Math.hypot(u.x-mission.x,u.z-mission.z));
     warned||=hazard.patrolContact===u;
     retainedTargetThroughout &&= u.target===mission.index;
     if(i%40===0)points.push([+u.x.toFixed(1),+u.z.toFixed(1),u.mode,u.target,u.localEngagement?.guardCity]);
     if(minGoal<27||u.dead) break;
   }
   return {type, target,obstacle,origin,point:[point.x,point.z],min,maxStep,minGoal,total,points,hp:u.hp,ammo:u.ammo,warned,
     radius:harbor?15:test.cityPatrolScanRadius(hazard),endMode:u.mode,retainedTargetThroughout};
 }
 return [
  run({type:"jet",target:"灰石鎮",obstacle:"赤岩首府",origin:{x:-1695.763843496892,z:-310.415680814168}}),
  run({type:"tank",target:"赤岩首府",obstacle:"灰石鎮",origin:{x:-1452.0938731145168,z:-195.4770156200549}}),
  run({type:"tank",target:"紅河鎮",obstacle:"橡木驛",origin:{x:-1271.0393146071026,z:116.58966367694252},harbor:true}),
  run({type:"tank",target:"霧灣城",obstacle:"南海首府",origin:{x:574.606016870987,z:629.0107098507392},harbor:true}),
 ];

});
console.log(JSON.stringify(outcomes));
if(!process.env.WC_ROUTE_PROBE_ONLY) {
  for(const sample of outcomes) {
    assert.ok(sample.min >= sample.radius, "非目標城市或港口警戒圈不可闖入："+JSON.stringify(sample));
    assert.ok(sample.retainedTargetThroughout && sample.minGoal<27, "同行不得換掉原任務："+JSON.stringify(sample));
    assert.ok(sample.maxStep <= (sample.type==="jet" ? 2.21 : 0.73), "每一步須正常移動，不可瞬移");
  }
  assert.ok(outcomes[0].hp===2000, "不應受非目標砲火");
}
assert.deepEqual(errors, []);
}finally{await b.close(); await new Promise(r=>server.close(r))}
