import fs from "node:fs";
import assert from "node:assert/strict";
const {chromium}=await import(process.env.WAR_PLAYWRIGHT_MODULE??"playwright");
import {createStaticServer} from "./dist/war-clash/server.js";
const srv=createStaticServer();await new Promise(r=>srv.listen(Number(process.env.TEST_PORT)||0,"127.0.0.1",r));
const b=await chromium.launch({executablePath:process.env.CHROME,args:["--disable-dev-shm-usage","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const touch=process.env.TOUCH==="1";
const p=await b.newPage({viewport:touch?{width:390,height:844}:{width:1365,height:900},isMobile:touch,hasTouch:touch});
const act=s=>touch?p.locator(s).tap({timeout:35000}):p.locator(s).click({timeout:35000});
const errors=[];p.on("pageerror",e=>errors.push(e.message));
const source=fs.readFileSync("dist/war-clash/game.js","utf8");
const hook=`
paused=true; // freeze the fixture at document startup to read restored coordinates before the first live frame.
let boats=[],record=[],minimum={},departed=[],active=false;
const state=()=>({time,speed:simSpeed,dock:[ferryDock.x,ferryDock.z],record,minimum,departed,boats:boats.map((s,i)=>({i,x:s.x,z:s.z,stage:s.ferryStage, target:resourceIslands[s.ferryIsland]?.name,hp:s.hp,hold:!!s.rescueBerthHold,manifest:units.filter(u=>u.ferry===s).map(u=>[u.type,u.mode]),attached:units.filter(u=>u.ferry===s).length}))});
const raw=simulation;
simulation=dt=>{const old=boats.map(s=>s.ferryStage);raw(dt);if(!active)return;for(let i=0;i<boats.length;i++){
const ship=boats[i];
if(old[i]==="boarding"&&ship.ferryStage==="outbound")departed.push({time,i,n:units.filter(u=>!u.dead&&u.ferry===ship&&u.mode==="aboard").length});
for(let j=i+1;j<boats.length;j++){
 const other=boats[j], key=i+":"+j;
 if(![ship,other].every(s=>Math.hypot(s.x-ferryDock.x,s.z-ferryDock.z)<28) || ![ship,other].some(s=>s.ferryStage==="boarding"))continue;
 const gap=Math.hypot(ship.x-other.x,ship.z-other.z);
 if(gap<(minimum[key]?.gap??Infinity))minimum[key]={gap,time,stages:[ship.ferryStage,other.ferryStage],poses:[[ship.x,ship.z],[other.x,other.z]]};
}
}};
window.tripleProbe={state,
 init(){paused=true;autoMuster=autoGarrison=false; for(const u of units)u.dead=true;
 const allowed=resourceIslands.filter(i=>i.landingPosition?.inland&&cityIsland(i)!==cityIsland(base)&&navalRoute(ferryDock,i.landingPosition).length).map(i=>i.name);
 let opening;
 for(let j=0;j<48&&!opening;j++){
 const a=j*Math.PI/24,poses=[11,19,27].map(r=>({x:ferryDock.x+r*Math.cos(a),z:ferryDock.z+r*Math.sin(a)}));
 if(poses.every(p=>seaHullClear(p.x,p.z,shipHullRadius("landing"))&&waterRouteClear(p,ferryDock)))opening=poses;
 }
 if(!opening)throw Error("No three safe source positions");
 boats=opening.map(p=>addUnit("landing",false,p.x,p.z,true));
 const bp=ferryDock.inland;for(let i=0;i<9;i++)addUnit(i<3?"tank":i<6?"apc":"infantry",false,bp.x,bp.z,true);
 updateUI();return {allowed,all:resourceIslands.map(i=>i.name),dock:{x:ferryDock.x,z:ferryDock.z},opening};
 },resume(old){
  paused=true;minimum=old.minimum;departed=old.departed;record=old.record;
  boats=old.boats.map(saved=>units.find(s=>!s.dead&&!s.enemy&&s.ferryStage&&resourceIslands[s.ferryIsland]?.name===saved.target));
  if(boats.some(s=>!s))throw Error("Missing ship on reload");
  active=true;return state();
 },activate(){record=boats.map(s=>units.filter(u=>u.ferry===s).map(u=>u.type));active=true;return state();}};
`;
try {
 await p.route("**/game.js",r=>r.fulfill({contentType:"text/javascript",body:source+"\n"+hook}));
 await p.goto(`http://127.0.0.1:${srv.address().port}/?world`,{waitUntil:"domcontentloaded"});
 await act("#begin");
 const setup=await p.evaluate(()=>tripleProbe.init());console.log(JSON.stringify({setup}));
 const attacked=[];
 for(let i=0;i<setup.all.length&&attacked.length<3;i++){
  await act("#nextresource");const name=await p.locator("#targetname").innerText();
  if(!setup.allowed.includes(name)||attacked.includes(name))continue;
  await act("#attack");attacked.push(name);
  console.log(JSON.stringify({attack:name,t:await p.locator("#toast").innerText(),fleet:await p.evaluate(()=>tripleProbe.state().boats)}));
 }
 const start=await p.evaluate(()=>tripleProbe.activate());console.log(JSON.stringify({start,attacked}));
 assert.deepEqual(attacked,["資源島","海盜島","遺跡島"]);
 assert.equal(start.speed,1);
 assert.deepEqual(start.boats.map(s=>s.target),attacked);
 assert.deepEqual(start.record,[["tank","tank","tank"],["apc","apc","apc"],["infantry","infantry","infantry"]]);
 assert.equal(start.boats.filter(s=>s.stage==="boarding").length,3);
 await act("#pause"); // synthetic setup set paused without painting; this starts real 1x simulation.
 if(process.env.RELOAD){
  await p.waitForFunction(()=>{const s=tripleProbe.state();return s.departed.length>=1&&s.boats.some(x=>x.stage==="boarding");},null,{timeout:120000});
  await act("#pause");
  const saved=await p.evaluate(()=>tripleProbe.state());
  assert.ok(saved.boats.some(s=>s.stage==="boarding"));
  await p.reload({waitUntil:"domcontentloaded",timeout:60000});
  await p.waitForFunction(()=>!!window.tripleProbe);
  const restored=await p.evaluate(s=>tripleProbe.resume(s),saved);
  const comparable=({i,x,z,stage,target,hp,manifest,attached})=>({i,x,z,stage,target,hp,manifest,attached});
  console.log(JSON.stringify({saved,restored}));
  assert.equal(restored.time,saved.time);
  assert.equal(restored.speed,1);
  assert.deepEqual(restored.boats.map(comparable),saved.boats.map(comparable));
  await act("#pause");
 }
 await p.waitForFunction(()=>{
   const s=tripleProbe.state();
   return (s.departed.length===3&&s.boats.every(b=>b.stage==="outbound"&&Math.hypot(b.x-s.dock[0],b.z-s.dock[1])>=28))||s.time>38;
 },null,{timeout:120000});
 const endpoint=await p.evaluate(()=>tripleProbe.state());
 console.log(JSON.stringify({endpoint,errors}));
 assert.equal(endpoint.speed,1);
 assert.deepEqual(endpoint.departed.map(x=>x.i),[0,1,2]);
 assert.deepEqual(endpoint.boats.map(s=>s.target),attacked);
 assert.ok(endpoint.boats.every(b=>b.stage==="outbound"&&Math.hypot(b.x-endpoint.dock[0],b.z-endpoint.dock[1])>=28));
 assert.ok(endpoint.departed.every(x=>x.n===3));
 assert.deepEqual(Object.keys(endpoint.minimum).sort(),["0:1","0:2","1:2"]);
 for(const m of Object.values(endpoint.minimum))assert.ok(m.gap>=4.35,JSON.stringify(m));
 assert.deepEqual(errors,[]);
}finally{await b.close();await new Promise(r=>srv.close(r));}
