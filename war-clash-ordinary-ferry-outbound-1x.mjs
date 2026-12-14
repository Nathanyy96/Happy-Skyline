import assert from "node:assert/strict";
import fs from "node:fs";
const {chromium}=await import(process.env.WAR_PLAYWRIGHT_MODULE??"playwright");
import {createStaticServer} from "./dist/war-clash/server.js";
const srv=createStaticServer();
await new Promise((ok,fail)=>{srv.once("error",fail);srv.listen(0,"127.0.0.1",ok);});
const browser=await chromium.launch({executablePath:process.env.CHROME,args:["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const hook=String.raw`
paused=true;
let boats=[], destinations=[], manifests=[], active=false;
let info={overlap:null,minGap:null,waiters:0,sailed:[],landed:[],target:[],drive:[]};
const outboundView=()=>({t:time,speed:simSpeed,boats:boats.map((s,i)=>({
 type:s.type,x:s.x,z:s.z,stage:s.ferryStage??null,hold:!!s.rescueBerthHold,dead:!!s.dead,
 cargo:manifests[i]?.map(u=>({type:u.type,x:u.x,z:u.z,mode:u.mode,dead:!!u.dead,attached:u.ferry===s}))})),info});
const rawSimulate=simulation;
simulation=dt=>{
 const prior=boats.map(s=>s.ferryStage);
 rawSimulate(dt);
 if(!active)return;
 const [a,b]=boats;
 const gap=Math.hypot(a.x-b.x,a.z-b.z),r=shipHullRadius(a.type)+shipHullRadius(b.type);
 if((a.ferryStage==="boarding"||b.ferryStage==="boarding")&&
  Math.max(Math.hypot(a.x-ferryDock.x,a.z-ferryDock.z),Math.hypot(b.x-ferryDock.x,b.z-ferryDock.z))<28){
   info.minGap=Math.min(info.minGap??Infinity,gap);
   if(gap<r-.05&&!info.overlap)info.overlap={t:time,gap,r,stages:[a.ferryStage,b.ferryStage]};
 }
 info.waiters=Math.max(info.waiters,boats.filter(s=>s.rescueBerthHold).length);
 for(let i=0;i<boats.length;i++){
   const s=boats[i], cargo=manifests[i], island=destinations[i];
   if(prior[i]==="boarding"&&s.ferryStage==="outbound")info.sailed.push({i,t:time,aboard:cargo.every(u=>u.mode==="aboard"&&u.ferry===s),n:cargo.length});
   if(prior[i]==="outbound"&&s.ferryStage==="returnCoast")info.landed.push({i,t:time,n:cargo.length,
    correct:cargo.every(u=>!u.dead&&!u.ferry&&cityIsland(u)===island&&u.resourceTarget===island)});
 }
};
window.outboundProbe={
 init(){
  for(const u of units)u.dead=true;autoGarrison=autoMuster=false;
  let opening;
  for(let j=0;j<48&&!opening;j++){
   const a=j*Math.PI/24;
   const poses=[11,19].map(r=>({x:ferryDock.x+r*Math.cos(a),z:ferryDock.z+r*Math.sin(a)}));
   if(poses.every((p,i)=>seaHullClear(p.x,p.z,shipHullRadius(i?"landing":"troopship"))&&waterRouteClear(p,ferryDock)))opening=poses;
  }
  if(!opening)throw Error("no source");
  boats=opening.map((p,i)=>addUnit(i?"landing":"troopship",false,p.x,p.z,true));
  destinations=resourceIslands.filter(i=>i.resourceIsland&&i!==cityIsland(base)&&i.landingPosition?.inland)
    .map(i=>({i,route:navalRoute(ferryDock,i.landingPosition)})).filter(x=>x.route.length)
    .map(({i,route})=>({i,d:[ferryDock,...route].reduce((n,p,j,arr)=>j?n+Math.hypot(p.x-arr[j-1].x,p.z-arr[j-1].z):n,0)}))
    .sort((a,b)=>a.d-b.d).slice(0,2).map(x=>x.i);
  if(destinations.length!==2)throw Error("no targets");
  const p=ferryBoardingPoint(ferryDock.inland);
  for(let i=0;i<7;i++)addUnit(i<4?"tank":"apc",false,p.x,p.z,true);
  info.target=destinations.map(i=>({name:i.name,index:resourceIslands.indexOf(i)}));
  info.drive=opening;
  return outboundView();
 },choose(i){selectResourceIsland(destinations[i]);},
 ready(){
  manifests=boats.map(s=>units.filter(u=>u.ferry===s));
  if(boats.some((s,i)=>s.ferryStage!=="boarding"||s.ferryIsland!==info.target[i].index)||
      manifests.some((c,i)=>c.length!==(i===0?4:3)))throw Error(JSON.stringify(outboundView()));
  active=true;resetting=false;paused=false;return outboundView();
 },
 savePoint(){paused=true;const state=outboundView();save();return state;},
 resume(saved){info=saved.info;destinations=info.target.map(i=>resourceIslands[i.index]);
  boats=["troopship","landing"].map(type=>units.find(u=>!u.dead&&!u.enemy&&u.type===type));
  const present=units.filter(u=>!u.dead&&u.ferry===boats[0]||!u.dead&&u.ferry===boats[1]);
  manifests=boats.map(s=>present.filter(u=>u.ferry===s));
  if(boats.some((s,i)=>!s||manifests[i].length!==saved.boats[i].cargo.length))throw Error("cargo missing after reload");
  const snap=outboundView();active=true;resetting=false;paused=false;return snap;
 },state:outboundView};
`;
try{
 const page=await browser.newPage({viewport:{width:920,height:580},deviceScaleFactor:1});
 const errors=[];page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
 await page.addInitScript(()=>{for(const[k,v]of Object.entries({"warclash-seen":"1","warclash-speed":"1","warclash-quality":"1","warclash-auto-garrison":"0","warclash-auto-muster":"0"}))localStorage.setItem(k,v);});
 const src=fs.readFileSync(process.env.WAR_GAME??"./dist/war-clash/game.js","utf8");
 await page.route("**/game.js",r=>r.fulfill({contentType:"text/javascript",body:src+"\n"+hook}));
 const url="http://127.0.0.1:"+srv.address().port+"/?world";
 await page.goto(url,{waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.outboundProbe);
 const start=await page.evaluate(()=>outboundProbe.init());
 for(let i=0;i<2;i++){await page.evaluate(i=>outboundProbe.choose(i),i);await page.locator("#attack").click();}
 console.log(JSON.stringify({start,command:await page.evaluate(()=>outboundProbe.ready())}));
 if(process.env.WAR_RELOAD){
  await page.waitForFunction(()=>outboundProbe.state().info.waiters===1&&outboundProbe.state().info.sailed.length===1,undefined,{timeout:65000});
  const saved=await page.evaluate(()=>outboundProbe.savePoint());
  await page.reload({waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.outboundProbe);
  const resumed=await page.evaluate(s=>outboundProbe.resume(s),saved);
  assert.deepEqual(resumed.boats.map(({hold,...b})=>b),saved.boats.map(({hold,...b})=>b));
  console.log(JSON.stringify({saveAt:saved.t,stages:saved.boats.map(s=>s.stage),savedCargo:saved.boats.map(s=>s.cargo.length)}));
 }
 await page.waitForFunction(()=>{const s=outboundProbe.state();return s.info.landed.length===2||s.t>145;},undefined,{timeout:200000});
 const result=await page.evaluate(()=>outboundProbe.state());
 console.log(JSON.stringify({result,errors}));
 assert.deepEqual(errors,[]);
 assert.equal(result.speed,1);
 assert.equal(result.info.sailed.length,2);
 assert.ok(result.info.sailed.every(v=>v.aboard));
 assert.equal(result.info.landed.length,2);
 assert.ok(result.info.landed.every(v=>v.correct));
 if(process.env.WAR_BASELINE)assert.ok(result.info.overlap,"baseline should reproduce hull overlap");
 else {assert.equal(result.info.overlap,null);assert.equal(result.info.waiters,1);}
} finally {await browser.close();await new Promise(r=>srv.close(r));}
