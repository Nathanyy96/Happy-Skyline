import assert from "node:assert/strict";
import fs from "node:fs";
import {spawnSync} from "node:child_process";
import {createStaticServer} from "./dist/war-clash/server.js";
const {chromium}=await import(process.env.WAR_PLAYWRIGHT_MODULE??"playwright");
const srv=createStaticServer();await new Promise((resolve,reject)=>{srv.once("error",reject);srv.listen(0,"127.0.0.1",resolve);});
const browser=await chromium.launch({executablePath:process.env.CHROME,args:["--disable-dev-shm-usage","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const touch=process.env.TOUCH==="1",ai=process.env.AI==="1", mix=Number(process.env.MIX_INDEX??1);
assert.ok(mix===1||mix===-1);
const hook=String.raw`
;(()=>{
paused=true;
let fleet=[], cargo=[], dock=null, origin=null, mission=null, rescue=-1, events=[], maxHolds=0, overlap=null, active=false;
const state=()=>({time,speed:simSpeed,side:origin==null?"player":"AI",port:[dock.x,dock.z],inland:[dock.inland.x,dock.inland.z],home:origin?.index??null,
 fleet:fleet.map((u,i)=>({i,type:u.type,enemy:u.enemy,stage:u.ferryStage??null,hp:u.hp,x:u.x,z:u.z,wait:!!u.rescueBerthHold,clearing:!!u.rescueBerthExit,guardCity:u.guardCity??null})),
 cargo:cargo.map(row=>row.map(u=>[u.type,u.enemy,u.dead,!!u.ferry,u.disabled,u.x,u.z])),
 events,maxHolds,overlap});
const startPositions=port=>{
 for(let k=0;k<24;k++){
  const a=k*Math.PI/12;
  const points=[10,17,24].map(r=>({x:port.x+Math.cos(a)*r,z:port.z+Math.sin(a)*r}));
  if(points.every((p,i)=>seaHullClear(p.x,p.z,shipHullRadius(["troopship","landing","supplyship"][i]))&&waterRouteClear(p,port)))return points;
 }
 return null;
};
const raw=simulation;
simulation=dt=>{
 const before=fleet.map(b=>b.ferryStage);
 raw(dt);if(!active)return;
 maxHolds=Math.max(maxHolds,fleet.filter(b=>b.ferryStage&&b.rescueBerthHold).length);
 for(let i=0;i<fleet.length;i++){
  const ship=fleet[i];
  if(before[i]&&!ship.ferryStage&&!events.some(e=>e.i===i)){
   events.push({i,t:time,berthGap:Math.hypot(ship.x-dock.x,ship.z-dock.z),hp:ship.hp,enemy:ship.enemy,
    types:cargo[i].map(u=>u.type),land:cargo[i].every(u=>!u.dead&&!u.ferry&&u.enemy===ship.enemy&&cityIsland(u)===cityIsland(dock.inland)),
    towing:i!==rescue||cargo[i][0].tow===cargo[i][1],
    disabled:i===rescue&&cargo[i][1].disabled});
  }
  for(let j=i+1;j<fleet.length;j++){
   const next=fleet[j], near=Math.max(Math.hypot(ship.x-dock.x,ship.z-dock.z),Math.hypot(next.x-dock.x,next.z-dock.z));
   const gap=Math.hypot(ship.x-next.x,ship.z-next.z);
   if(!overlap&&!ship.dead&&!next.dead&&near<28&&(ship.ferryStage||next.ferryStage)&&gap+0.05<shipHullRadius(ship.type)+shipHullRadius(next.type))
    overlap={i,j,time,gap};
  }
 }
};
window.mixedHome={
 start(ai,mix){
  rescue=mix;
  if(simSpeed!==1)throw Error("fixture must run at 1x");
  for(const u of units)u.dead=true;
  autoMuster=autoGarrison=false;
  if(ai){
   origin=cities.find(c=>aiIslandOriginEligible(c)&&c.landingPosition?.inland&&startPositions(c.landingPosition)&&
    resourceIslands.some(i=>i.landingPosition?.inland&&cityIsland(i)!==cityIsland(c)&&connectedRecoveryBerths(c.landingPosition,i.landingPosition)));
   if(!origin)throw Error("no actual AI harbor");
  }
  dock=origin?.landingPosition??ferryDock;
  const sideAnchor=origin??base;
  mission=resourceIslands.find(i=>i.landingPosition?.inland&&cityIsland(i)!==cityIsland(sideAnchor)&&connectedRecoveryBerths(dock,i.landingPosition));
  const points=startPositions(dock);
  if(!mission||!points)throw Error("no connected mixed homebound test berth");
  for(const [i,q] of points.entries()){
   const ship=addUnit(["troopship","landing","supplyship"][i],ai,q.x,q.z,true);
   if(ai)ship.guardCity=origin.index;
   Object.assign(ship,{mode:"ferry",ferryStage:i===rescue?"rescueReturn":"returnDock",ferryIsland:resourceIslands.indexOf(mission),aiIslandExpedition:!!ai&&i!==rescue, ferryOriginCity:ai&&i!==rescue?origin.index:undefined});
   const riders=(i===rescue?["recovery","recon"]:i===0?["tank"]:i===1?["infantry"]:["apc"]).map(type=>{
    const u=addUnit(type,ai,q.x,q.z,true);
    if(ai)u.guardCity=origin.index;
    Object.assign(u,{mode:"aboard",ferry:ship,recoveryTransport:i===rescue});
    return u;
   });
   if(i===rescue){
    Object.assign(riders[0],{rescuePickup:mission.landingPosition.inland});
    Object.assign(riders[1],{hp:1,disabled:true});
    Object.assign(ship,{recoveryMission:true,rescueTruck:riders[0],rescueVictim:riders[1]});
   }
   if(returningFerryDock(ship)!==dock)throw Error("not competing for the same real berth");
   fleet.push(ship);cargo.push(riders);
  }
  active=true;resetting=false;paused=false;
  return state();
 },
 checkpoint(){
  paused=true;
  const before=state();save();
  const snapshot=JSON.parse(localStorage.getItem("warclash-save"));
  return {before,record:snapshot.units.filter(u=>u.ferryStage==="returnDock"||u.ferryStage==="rescueReturn").map(u=>u.ferryStage).sort()};
 },
 restore(before,mix,ai){
  rescue=mix;
  origin=before.home==null ? null : cities[before.home];
  dock=origin?.landingPosition??ferryDock;
  if(!dock?.inland||ai!==!!origin)throw Error("incorrect faction or home port after reload");
  fleet=before.fleet.map(f=>units.find(u=>!u.dead&&u.type===f.type&&u.enemy===f.enemy&&u.guardCity===(f.guardCity??undefined)));
  cargo=before.cargo.map(row=>row.map(([type,side])=>units.find(u=>!u.dead&&u.type===type&&u.enemy===side)));
  if(fleet.some(u=>!u)||cargo.some(row=>row.some(u=>!u)))throw Error("ship/cargo identity lost after reload");
  for(let i=0;i<fleet.length;i++) if(fleet[i].ferryStage&&!cargo[i].every(u=>u.ferry===fleet[i]&&u.mode==="aboard"))throw Error("cargo no longer aboard correct ship");
  ({events,maxHolds,overlap}=before);active=true;resetting=false;
  const result=state();paused=false;return result;
 },state
};
})();`;
try{
 const page=await browser.newPage({viewport:touch?{width:390,height:844}:{width:920,height:580},deviceScaleFactor:1,hasTouch:touch,isMobile:touch});
 const errors=[];page.on("pageerror",e=>errors.push(e.message));const failures=[];page.on("requestfailed",r=>failures.push(r.failure()?.errorText));
 await page.addInitScript(()=>{for(const [k,v] of Object.entries({"warclash-seen":"1","warclash-quality":"1","warclash-auto-garrison":"0","warclash-auto-muster":"0"}))localStorage.setItem(k,v);});
 const src=fs.readFileSync(new URL("./dist/war-clash/game.js",import.meta.url),"utf8");
 const instrumented=src+"\n"+hook;
 const syntax=spawnSync(process.execPath,["--check","--input-type=module"],{input:instrumented,encoding:"utf8"});
 assert.equal(syntax.status,0,syntax.stderr);
 await page.route("**/game.js",r=>r.fulfill({contentType:"text/javascript",body:instrumented}));
 await page.goto("http://127.0.0.1:"+srv.address().port+"/?world",{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.mixedHome);
 const start=await page.evaluate(([a,m])=>mixedHome.start(a,m),[ai,mix]);
 assert.equal(start.side,ai?"AI":"player");
 assert.deepEqual(start.fleet.map(x=>x.stage),["returnDock",mix===1?"rescueReturn":"returnDock","returnDock"]);
 assert.deepEqual(start.cargo.map(r=>r.map(x=>x[0])),[["tank"],mix===1?["recovery","recon"]:["infantry"],["apc"]]);
 assert.ok(start.fleet.every(x=>x.enemy===ai&&(!ai||x.guardCity===start.home)));
 console.log(JSON.stringify({touch,ai,mix,start}));
 await page.waitForFunction(()=>mixedHome.state().events.length===1,null,{timeout:80000});
 const checkpoint=await page.evaluate(()=>mixedHome.checkpoint());
 assert.equal(checkpoint.before.fleet.filter(x=>x.clearing).length,1);
 assert.deepEqual(checkpoint.record,mix===1?["rescueReturn","returnDock"]:["returnDock","returnDock"]);
 await page.reload({waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.mixedHome);
 const restored=await page.evaluate(([before,m,a])=>mixedHome.restore(before,m,a),[checkpoint.before,mix,ai]);
 const stable=x=>x.fleet.map(s=>[s.i,s.type,s.enemy,s.stage,s.hp,s.x,s.z,s.guardCity]);
 assert.deepEqual(stable(restored),stable(checkpoint.before));assert.deepEqual(restored.cargo,checkpoint.before.cargo);
 console.log(JSON.stringify({touch,ai,mix,reloaded:true,queued:restored.fleet.filter(x=>x.stage).length}));
 await page.waitForFunction(()=>{const d=mixedHome.state();return d.events.length===3||d.time>42;},null,{timeout:160000});
 const end=await page.evaluate(()=>mixedHome.state());
 console.log(JSON.stringify({touch,ai,mix,end,errors,failures}));
 assert.equal(end.speed,1);assert.deepEqual(errors,[]);assert.deepEqual(failures,[]);assert.equal(end.events.length,3);
 assert.equal(end.maxHolds,2);assert.equal(end.overlap,null);
 assert.equal(new Set(end.events.map(e=>e.i)).size,3);
 assert.ok(end.events.every((x,i)=>x.land&&x.towing&&x.enemy===ai&&x.hp>0&&x.berthGap<1.6&&(!i||x.t>end.events[i-1].t+1)));
 assert.equal(end.events.find(e=>e.i===1).disabled,mix===1);
}finally{await browser.close();await new Promise(done=>srv.close(done));}
