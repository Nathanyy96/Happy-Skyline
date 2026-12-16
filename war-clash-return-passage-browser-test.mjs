import fs from "node:fs";
import assert from "node:assert/strict";
import {createStaticServer} from "./dist/war-clash/server.js";
const {chromium}=await import(process.env.WAR_PLAYWRIGHT_MODULE??"playwright");
const srv=createStaticServer();await new Promise(r=>srv.listen(0,"127.0.0.1",r));
const b=await chromium.launch({executablePath:process.env.CHROME,args:["--disable-dev-shm-usage","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const touch=process.env.TOUCH==="1";
const source=fs.readFileSync("dist/war-clash/game.js","utf8");
const hook=String.raw`
paused=true;
let boat, aircraft, visits=[],initial;
const damage0=damageUnit;
damageUnit=(u,n,source)=>{
 const before=u.hp;
 const result=damage0(u,n,source);
 if(u===boat&&source===aircraft&&before>u.hp)visits.push([time,before,u.hp]);
 return result;
};
window.passage = {
 init(scenario){
  paused=true;
  autoGarrison=autoMuster=false;
  for(const u of units)u.dead=true;
  const home=cities[7],c=cities[83];
  const id=30001;
  home.allianceId=c.allianceId=id;
  c.alliedDefenseDamageUntil=time+12;
  const from=scenario==="front"?c.navalPosition??c.landingPosition:{x:0.542,z:404.377};
  boat=addUnit("landing",false,from.x,from.z,true);
  Object.assign(boat,{mode:"ferry",ferryStage:"returnCoast",ferryIsland:0,ferryManifestSize:0});
  aircraft=addUnit("attackheli",true,from.x+6,from.z,true);
  Object.assign(aircraft,{mode:"alliedSupport",target:83,guardCity:7,flightState:"cruise",fuel:999});
  if(scenario==="retaliate"){aircraft.lastAttackedAt=time;aircraft.lastAttacker=boat;}
  initial={x:boat.x,z:boat.z,time};
  updateUI();
  return {target:c.name,source:home.name,defense:needsAlliedSupport(83),x:from.x,z:from.z};
 },
 current(){return {time,speed:simSpeed,shipHp:boat.hp,visits,mode:aircraft.mode,ammo:aircraft.ammo,
   advance:Math.hypot(boat.x-initial.x,boat.z-initial.z),elapsed:time-initial.time};}
};
`;
try{
 for(const kind of ["transit","retaliate","front"]){
  const p=await b.newPage({viewport:touch?{width:390,height:844}:{width:1365,height:900},isMobile:touch,hasTouch:touch});
  const act=s=>touch?p.locator(s).tap():p.locator(s).click();
  const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.route("**/game.js",r=>r.fulfill({contentType:"text/javascript",body:source+"\n"+hook}));
  await p.goto(`http://127.0.0.1:${srv.address().port}/?world`,{waitUntil:"domcontentloaded"});
  await act("#begin");
  const setup=await p.evaluate(k=>passage.init(k),kind);
  assert.equal(setup.defense,true);
  await act("#pause");
  try { await p.waitForFunction(()=>passage.current().elapsed>=2, null, {timeout:13000}); }
  catch (e) { console.log(JSON.stringify({kind,setup,errors,state:await p.evaluate(()=>passage.current()),pause:await p.locator("#pause").innerText(),toast:await p.locator("#toast").innerText(),overlay:await p.locator("#overlaytitle").innerText()})); throw e; }
  const state=await p.evaluate(()=>passage.current());
  console.log(JSON.stringify({kind,touch,setup,state,errors}));
  assert.equal(state.speed,1);
  assert.equal(state.mode,"alliedSupport","協防沒有被模擬關閉");
  if(kind==="transit"){assert.ok(state.advance>2,"船不能停著冒充安全返航");assert.equal(state.visits.length,0,"協防不攻擊無關返航船");}
  else assert.ok(state.visits.length>0,"實際還擊和協防戰區仍可造成傷害");
  assert.deepEqual(errors,[]);
  await p.close();
 }
}finally{await b.close();await new Promise(r=>srv.close(r));}
