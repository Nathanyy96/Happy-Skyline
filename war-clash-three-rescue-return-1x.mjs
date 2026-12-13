import assert from "node:assert/strict";
import fs from "node:fs";
const {chromium}=await import(process.env.WAR_PLAYWRIGHT_MODULE??"playwright");
import {createStaticServer} from "./dist/war-clash/server.js";
const srv=createStaticServer();
await new Promise((ok,fail)=>{srv.once("error",fail);srv.listen(0,"127.0.0.1",ok);});
const browser=await chromium.launch({executablePath:process.env.CHROME,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const hook=String.raw`
paused=true;
const hulls=["troopship","landing","supplyship"], victims=["tank","apc","recon"];
let boats=[],trucks=[],damaged=[],port=null,active=false,aiHome=null;
let rec={waiters:0,overlap:null,nearGap:null,holdNear:null,unloaded:[],returnLegs:[]};
const rescueReturnView=()=>({t:time,speed:simSpeed, boats:boats.map(s=>({
 type:s.type,x:s.x,z:s.z,stage:s.ferryStage??null,waiting:!!s.rescueBerthHold,point:s.rescueBerthHold?.point??null,
 approaching:s.rescueBerthApproach===port,clearing:s.rescueBerthExit?.destination===port,disabled:!!s.disabled,dead:!!s.dead})),landed:damaged.map(u=>({type:u.type,x:u.x,z:u.z,mode:u.mode,dead:!!u.dead,attached:!!u.ferry})),rec});
const step=simulation;
simulation=dt=>{
 const was=boats.map(s=>s.ferryStage);
 step(dt);
 if(!active)return;
 const waiting=boats.filter(b=>b.rescueBerthHold);
 rec.waiters=Math.max(waiting.length,rec.waiters);
 for(let i=0;i<boats.length;i++){
  const b=boats[i],tr=trucks[i],v=damaged[i];
  if(was[i]==="rescueReturn" && b.ferryStage!=="rescueReturn"){
   rec.unloaded.push({i,t:time,stage:b.ferryStage??null,tow:tr.tow===v,
     expected:!v.dead&&!tr.dead&&v.disabled&&!v.ferry&&!tr.ferry&&cityIsland(v)===cityIsland(port.inland)&&cityIsland(tr)===cityIsland(port.inland),
     harborGap:Math.hypot(b.x-port.x,b.z-port.z),victim:v.type});
  }
  let last=rec.returnLegs[i];
  if(!last || last.stage!==b.ferryStage)rec.returnLegs[i]={stage:b.ferryStage,x:b.x,z:b.z};
  for(let j=i+1;j<boats.length;j++){
   const c=boats[j],ab=Math.hypot(b.x-c.x,b.z-c.z);
   const near=Math.max(Math.hypot(b.x-port.x,b.z-port.z),Math.hypot(c.x-port.x,c.z-port.z));
   const total=shipHullRadius(b.type)+shipHullRadius(c.type);
   if(b.dead||c.dead)continue;
   if(near<12)rec.nearGap=Math.min(rec.nearGap??Infinity,ab);
   if(near<30&&(b.ferryStage||c.ferryStage)&&ab<total-0.05&&!rec.overlap)
    rec.overlap={t:time,i,j,gap:ab,total,stages:[b.ferryStage??null,c.ferryStage??null]};
   const p=b.rescueBerthHold?.point,q=c.rescueBerthHold?.point;
   if(p&&q)rec.holdNear=Math.min(rec.holdNear??Infinity,Math.hypot(p.x-q.x,p.z-q.z));
  }
 }
};
window.returnProbe={
 test(ai){
  if(simSpeed!==1)throw Error("expected 1x");
  for(const u of units)u.dead=true;
  autoMuster=autoGarrison=false;
  const isle=resourceIslands.find(i=>i.resourceIsland&&i!==cityIsland(base)&&i.landingPosition?.inland&&connectedRecoveryBerths(ferryDock,i.landingPosition));
  if(!isle)throw Error("no valid source isle");
  const positions=dock=>{
   let start;
   for(let k=0;k<24&&!start;k++){
    const angle=k*Math.PI/12,u=Math.cos(angle),v=Math.sin(angle);
    const p=n=>({x:dock.x+u*n,z:dock.z+v*n});
    const pts=[10,17,24].map(p);
    if(pts.every((pt,i)=>seaHullClear(pt.x,pt.z,shipHullRadius(hulls[i]))&&waterRouteClear(pt,dock)))start=pts;
   }
   return start;
  };
  aiHome=ai ? cities.find(c=>!c.owned&&!c.abandoned&&!c.uprising&&c.landingPosition?.inland&&
      connectedRecoveryBerths(c.landingPosition,isle.landingPosition)&&positions(c.landingPosition)) : null;
  if(ai&&!aiHome)throw Error("no legal alternate AI harbor fixture");
  port=aiHome?.landingPosition??ferryDock;
  const start=positions(port);
  if(!start)throw Error("no legal inbound sea lane");
  boats=start.map(({x,z},i)=>{
    const s=addUnit(hulls[i],ai,x,z,true), t=addUnit("recovery",ai,x,z,true), v=addUnit(victims[i],ai,x,z,true);
    if(ai)for(const u of [s,t,v])u.guardCity=aiHome.index;
    Object.assign(t,{mode:"aboard",ferry:s,recoveryTransport:true,rescuePickup:isle.landingPosition.inland});
    Object.assign(v,{hp:1,disabled:true,mode:"aboard",ferry:s,recoveryTransport:true});
    Object.assign(s,{mode:"ferry",ferryStage:"rescueReturn",ferryIsland:resourceIslands.indexOf(isle),recoveryMission:true,rescueTruck:t,rescueVictim:v});
    trucks.push(t);damaged.push(v);
    return s;
  });
  rec.fixture={port:{x:port.x,z:port.z},start,ai,home:aiHome?.index??null};
  active=true;resetting=false;paused=false;
  return rescueReturnView();
 },
 checkpoint(){paused=true;const s=rescueReturnView();save();return {s,raw:localStorage.getItem("warclash-save")};},
 restore(snapshot){
  const ai=snapshot.fixture.ai;
  aiHome=cities[snapshot.fixture.home];
  boats=hulls.map(type=>units.find(u=>!u.dead&&u.enemy===ai&&u.type===type));
  if(!boats.every(Boolean))throw Error("all three return vessels must reload");
  trucks=boats.map(s=>s.rescueTruck);
  damaged=victims.map(type=>units.find(u=>!u.dead&&u.enemy===ai&&u.type===type));
  if(!boats.every((s,i)=>s.ferryStage!=="rescueReturn"||trucks[i]?.ferry===s&&damaged[i]?.ferry===s&&damaged[i].type===victims[i]))
    throw Error("cargo identities did not reload");
  port=aiHome?.landingPosition??ferryDock;rec=snapshot;active=true;resetting=false;paused=false;return rescueReturnView();
 },
 frame:rescueReturnView
};`;
try {
 const touch=!!process.env.TOUCH, ai=!!process.env.AI;
 const page=await browser.newPage({viewport:touch?{width:390,height:844}:{width:920,height:580},deviceScaleFactor:1,hasTouch:touch,isMobile:touch});
 const errors=[];page.on("pageerror",e=>{ errors.push(e.message);console.error(e.message); });page.on("requestfailed",r=>console.error(r.url(),r.failure()?.errorText));
 await page.addInitScript(()=>{for(const [k,v] of Object.entries({"warclash-seen":"1","warclash-quality":"1","warclash-auto-garrison":"0","warclash-auto-muster":"0"}))localStorage.setItem(k,v);});
 const src=fs.readFileSync(new URL("./dist/war-clash/game.js",import.meta.url),"utf8");
 await page.route("**/game.js",r=>r.fulfill({contentType:"text/javascript",body:src+"\n"+hook}));
 const url="http://127.0.0.1:"+srv.address().port+"/?world";
 await page.goto(url,{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.returnProbe);
 console.log(JSON.stringify({start:await page.evaluate(ai=>returnProbe.test(ai),ai)}));
 await page.waitForFunction(()=>returnProbe.frame().t>.20,undefined,{timeout:80000});
 const {s,raw}=await page.evaluate(()=>returnProbe.checkpoint());
 assert.equal(JSON.parse(raw).units.filter(u=>u.ferryStage==="rescueReturn").length,3);
 await page.reload({waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.returnProbe);
 const refreshed=await page.evaluate(data=>returnProbe.restore(data),s.rec);
 const stable=state=>state.boats.map(b=>[b.type,b.x,b.z,b.stage]);
 assert.deepEqual(stable(refreshed),stable(s));
 assert.deepEqual(refreshed.landed,s.landed);
 let clearedAfterReload=null;
 if(!process.env.BASELINE) {
   await page.waitForFunction(()=>returnProbe.frame().rec.unloaded.length===1,undefined,{timeout:160000});
   const checkpoint=await page.evaluate(()=>returnProbe.checkpoint());
   assert.equal(checkpoint.s.boats.filter(b=>b.clearing).length,1);
   assert.equal(JSON.parse(checkpoint.raw).units.filter(u=>u.ferryStage==="rescueReturn").length,2);
   await page.reload({waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.returnProbe);
   const reloaded=await page.evaluate(data=>returnProbe.restore(data),checkpoint.s.rec);
   assert.deepEqual(stable(reloaded),stable(checkpoint.s));
   assert.deepEqual(reloaded.landed,checkpoint.s.landed);
   await page.waitForFunction(()=>returnProbe.frame().boats.some(b=>b.clearing),undefined,{timeout:75000});
   clearedAfterReload=true;
 }
 await page.waitForFunction(()=>{const f=returnProbe.frame();return f.rec.unloaded.length===3||f.t>42;},undefined,{timeout:160000});
 const end=await page.evaluate(()=>returnProbe.frame());
 console.log(JSON.stringify({touch,ai,clearedAfterReload,s,refreshed,end,errors}));
 assert.equal(end.speed,1);assert.deepEqual(errors,[]);assert.equal(end.rec.unloaded.length,3);
 assert.ok(end.rec.unloaded.every(a=>a.expected&&a.harborGap<3&&a.victim===["tank","apc","recon"][a.i]));
 if(process.env.BASELINE){
   assert.ok(end.rec.overlap,"對照版本確實重疊");assert.equal(end.rec.waiters,0);
 }else{
   assert.equal(end.rec.waiters,2);
   assert.ok(end.rec.holdNear>=6,"返航中兩艘等待船的保留水面至少相距六格");assert.equal(end.rec.overlap,null,"返回船隻應保持船身間距");
   assert.ok(end.rec.unloaded.every((a,i)=>i===0||a.t>end.rec.unloaded[i-1].t+1));
 }
}finally{await browser.close();await new Promise(done=>srv.close(done));}
