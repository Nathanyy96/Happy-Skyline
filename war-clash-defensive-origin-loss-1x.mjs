import fs from "node:fs";
import assert from "node:assert/strict";
import {createStaticServer} from "./dist/war-clash/server.js";
const {chromium}=await import(process.env.WAR_PLAYWRIGHT_MODULE??"playwright");
const server=createStaticServer();
await new Promise((o,e)=>{server.once("error",e);server.listen(0,"127.0.0.1",o)});
const browser=await chromium.launch({executablePath:process.env.CHROME,args:["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const hook=String.raw`
paused=true;
let city, origin, boat, cargo, started, end, maxStep=0, changed=false;
const hullPort=c=>c.facilities.find(f=>f.type==="port"&&isCityShipyardSite(c,f));
const raw=simulation;
simulation=dt=>{
 const pre=boat&&[boat.x,boat.z,boat.ferryStage];
 raw(dt);
 if(!changed||!boat||!pre||end)return;
 maxStep=Math.max(maxStep,Math.hypot(boat.x-pre[0],boat.z-pre[1]));
 if(cargo.every(u=>!u.ferry))end={elapsed:time-started,at:[boat.x,boat.z],hq:Math.hypot(boat.x-ferryDock.x,boat.z-ferryDock.z),
    origin:Math.hypot(boat.x-origin.landingPosition.x,boat.z-origin.landingPosition.z), foreign:Math.hypot(boat.x-city.landingPosition.x,boat.z-city.landingPosition.z),cargo:cargo.map(u=>[u.type,u.mode,u.dead,cityIsland(u)===cityIsland(base),cityIsland(u)===cityIsland(city),cityIsland(u)===cityIsland(origin)]),
    status:playerVoyageStatus(city.index)};
};
const state=()=>({t:time,speed:simSpeed,city:city?.index,name:city?.name,origin:origin?.index,originName:origin?.name,originBerth:origin?.landingPosition, originHp:origin&&hullPort(origin)?.hp,originTag:boat?.ferryOriginCity,
 port:city?.facilities.find(f=>f.type==="port"&&isCityShipyardSite(city,f))?.hp,
 berth:city?.landingPosition, home:ferryDock, start:started,maxStep,end,
 stage:boat?.ferryStage, ship:boat&&[boat.x,boat.z], cargo:cargo?.map(u=>[u.type,u.mode,u.x,u.z,u.ferry===boat,u.dead]),
 log:battleLogEntries.filter(e=>JSON.stringify(e).includes("運輸艦")||JSON.stringify(e).includes("返航")).slice(0,8)});
window.defenseProbe={
 prepare(){
  for(const u of units)u.dead=true;
  autoGarrison=autoMuster=false;allowRaids=false;
  city=cities.filter(c=>!c.owned&&!c.aiSubordinate&&c.landingPosition?.inland&&cityIsland(c)!==cityIsland(base))
   .sort((a,b)=>Math.hypot(a.landingPosition.x-ferryDock.x,a.landingPosition.z-ferryDock.z)-Math.hypot(b.landingPosition.x-ferryDock.x,b.landingPosition.z-ferryDock.z))
   .find(c=>connectedRecoveryBerths(ferryDock,c.landingPosition)&&ferryRampClear(c.landingPosition.inland,cityIsland(c)));
  origin=cities.filter(c=>c!==city&&!c.owned&&c.landingPosition?.inland&&cityIsland(c)!==cityIsland(base)&&cityIsland(c)!==cityIsland(city))
   .sort((a,b)=>Math.hypot(a.landingPosition.x-ferryDock.x,a.landingPosition.z-ferryDock.z)-Math.hypot(b.landingPosition.x-ferryDock.x,b.landingPosition.z-ferryDock.z))
   .find(c=>connectedRecoveryBerths(ferryDock,c.landingPosition)&&connectedRecoveryBerths(c.landingPosition,city.landingPosition)&&ferryRampClear(c.landingPosition.inland,cityIsland(c)));
  if(!origin)throw Error("no two-port route");
  capture(origin);
  if(!hullPort(origin))addCityFacility(origin,"port",null,origin.harborOutpost.post);
  if(hullPort(origin)?.hp!==500)throw Error("origin port not present");
  if(!city||!joinPlayerAlliance(city,true)) throw Error("no across-water ally");
  city.scouted=true;
  let port=city.facilities.find(f=>f.type==="port"&&isCityShipyardSite(city,f));
  if(!port) addCityFacility(city,"port",null,city.harborOutpost.post);
  if(!city.facilities.some(f=>f.type==="port"&&isCityShipyardSite(city,f)&&f.hp>0))throw Error("port not present");
  const od=origin.landingPosition;
  boat=addUnit("troopship",false,od.x,od.z,true);
  const ramp=ferryBoardingPoint(od.inland);
  for(const type of ["tank","apc","recon"])addUnit(type,false,ramp.x,ramp.z,true);
  city.alliedDefenseDamageUntil=time+90;
  alliedDefenseCalls.set(city.index,time+90);
  selectCity(city.index);refreshPlayerDefenseInvite();
  return state();
 },
 afterClick(){
  cargo=units.filter(u=>!u.dead&&u.ferry===boat);
  if(cargo.length!==3||boat.ferryStage!=="boarding"||!boat.ferrySupport||boat.ferryOriginCity!==origin.index)throw Error("UI dispatch refused "+JSON.stringify(state()));
  resetting=false;return state();
 },
 destroy(mode){
  if(!paused||boat.ferryStage!=="outbound"||cargo.some(u=>u.mode!=="aboard"))throw Error("not at sea");
  const dock=origin.landingPosition;
  let p;
  for(let i=0;i<48&&!p;i++){const a=i*Math.PI/24;const q={x:dock.x+Math.cos(a)*16,z:dock.z+Math.sin(a)*16};if(seaHullClear(q.x,q.z,shipHullRadius(boat.type))&&waterRouteClear(q,dock)&&connectedRecoveryBerths(q,ferryDock))p=q;}
  if(!p)throw Error("no legal staging");
  Object.assign(boat,p,{navalRoute:null,ferryProgress:null});
  for(const u of cargo)Object.assign(u,p);
  const port=city.facilities.find(f=>f.type==="port"&&isCityShipyardSite(city,f));
  if(mode==="exit") {
    const status={};aiDiplomacy.set(city.index,status);beginAiAllianceExit(city,status,"驗收");
    if(!boat.ferryStage?.startsWith("return")||!status.exitAt)throw Error("existing real exit did not recall vessel");
  }else{
    applyFacilityCombatDamage(port,port.hp);
    if(mode!=="intact"){const source=hullPort(origin);applyFacilityCombatDamage(source,source.hp);}
  }
  started=time;changed=true;save();return state();
 },
 state,
 restore(prior){
  city=cities[prior.city];origin=cities[prior.origin];
  boat=units.find(u=>!u.dead&&u.type==="troopship"&&u.ferryDestination===city.index);
  cargo=units.filter(u=>!u.dead&&u.ferry===boat);started=prior.start;changed=true;resetting=false;
  if(!boat||cargo.length!==3)throw Error("reloaded cargo mismatch");
  return state();
 }
};
`;
try{
 const p=await browser.newPage({viewport:{width:920,height:580}});
 const errors=[];p.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
 await p.addInitScript(()=>{for(const[k,v]of Object.entries({"warclash-seen":"1","warclash-speed":"1","warclash-quality":"1","warclash-auto-garrison":"0","warclash-auto-muster":"0"}))localStorage.setItem(k,v);});
 const js=fs.readFileSync(process.env.WAR_GAME??"./dist/war-clash/game.js","utf8");
 await p.route("**/game.js",r=>r.fulfill({contentType:"text/javascript",body:js+"\n"+hook}));
 await p.goto("http://127.0.0.1:"+server.address().port+"/?world",{waitUntil:"domcontentloaded"});
 await p.waitForFunction(()=>window.defenseProbe);
 const prepared=await p.evaluate(()=>defenseProbe.prepare());
 await p.locator("#allydefense-accept").click();
 const dispatched=await p.evaluate(()=>defenseProbe.afterClick());
 await p.evaluate(()=>document.activeElement.blur?.());
 await p.keyboard.press("Space");
 await p.waitForFunction(()=>defenseProbe.state().stage==="outbound",null,{timeout:45000});
 await p.keyboard.press("Space");
 const mode=process.env.WAR_MODE??"both";
 const destroyed=await p.evaluate(m=>defenseProbe.destroy(m),mode);
 assert.equal(destroyed.port,mode==="exit"?500:0);
 assert.equal(destroyed.originHp,mode==="both"?0:500);
 console.log(JSON.stringify({prepared,dispatched,destroyed}));
 if(process.env.WAR_RELOAD){
  await p.reload({waitUntil:"domcontentloaded"});await p.waitForFunction(()=>window.defenseProbe);
  const reloaded=await p.evaluate(s=>defenseProbe.restore(s),destroyed);
  assert.deepEqual(reloaded.ship,destroyed.ship);assert.deepEqual(reloaded.cargo,destroyed.cargo);
  assert.equal(reloaded.port,destroyed.port);assert.equal(reloaded.originHp,destroyed.originHp);assert.equal(reloaded.stage,destroyed.stage);
  console.log(JSON.stringify({reloaded}));
 }
 await p.keyboard.press("Space");
 await p.waitForFunction(()=>defenseProbe.state().end,null,{timeout:180000});
 const final=await p.evaluate(()=>defenseProbe.state());
 console.log(JSON.stringify({final,errors}));
 assert.deepEqual(errors,[]);assert.equal(final.speed,1);
 assert.ok(final.maxStep<3.6);
 assert.deepEqual(final.end.cargo.map(u=>u[0]).sort(),["apc","recon","tank"]);
 assert.ok(final.end.cargo.every(u=>!u[2]));
 if(process.env.WAR_BASELINE||mode!=="both"){
  assert.ok(final.end.origin<1.6 && final.end.cargo.every(u=>u[5]),"original route must go back to its own origin");
 }else{
  assert.ok(final.end.hq<1.6 && final.end.cargo.every(u=>u[3]&&!u[4]),"candidate must unload at HQ, not the ruined port");
  assert.match(final.end.status,/返航完成.*3 支已安全卸載/);
 }
}finally{await browser.close();await new Promise(r=>server.close(r));}
