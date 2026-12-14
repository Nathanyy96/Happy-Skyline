import fs from "node:fs";
import assert from "node:assert/strict";
import {createStaticServer} from "./dist/war-clash/server.js";
const {chromium}=await import(process.env.WAR_PLAYWRIGHT_MODULE??"playwright");
const server=createStaticServer();
await new Promise((o,e)=>{server.once("error",e);server.listen(0,"127.0.0.1",o)});
const browser=await chromium.launch({executablePath:process.env.CHROME,args:["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const hook=String.raw`
paused=true;
let boats=[], manifests=[], target, berth, aiHome, active=false;
let result={min:null,clip:null,fastMove:null,waiters:0,landed:[],stageStart:0,maxStep:0};
const raw=simulation;
simulation=dt=>{
 const pre=boats.map(s=>({x:s.x,z:s.z,stage:s.ferryStage}));
 raw(dt);
 if(!active)return;
 const[a,b]=boats;
 for(let i=0;i<2;i++){
  const s=boats[i],move=Math.hypot(s.x-pre[i].x,s.z-pre[i].z);
  if(move>result.maxStep){result.maxStep=move;result.maxAt=time-result.stageStart;}
  if(move>3.6&&!result.fastMove)result.fastMove={i,move,t:time};
  if(pre[i].stage==="outbound"&&s.ferryStage==="returnCoast"){
   result.landed.push({i,time:time-result.stageStart,gap:Math.hypot(s.x-berth.x,s.z-berth.z),
    cargo:manifests[i].map(u=>[u.type,!u.dead&&!u.ferry&&cityIsland(u)===target&&u.resourceTarget===target])});
  }
 }
 result.waiters=Math.max(result.waiters,boats.filter(s=>s.rescueBerthHold?.destination===berth).length);
 if(Math.max(...boats.map(s=>Math.hypot(s.x-berth.x,s.z-berth.z)))<29){
  const gap=Math.hypot(a.x-b.x,a.z-b.z), hull=shipHullRadius(a.type)+shipHullRadius(b.type);
  if(gap<(result.min??Infinity)){result.min=gap;result.minAt=time-result.stageStart;}
  if(gap<hull-.05&&!result.clip)result.clip={t:time-result.stageStart,gap,hull,states:boats.map(s=>[s.x,s.z,s.ferryStage])};
 }
};
const snapshot=()=>({t:time,speed:simSpeed,result,home:aiHome?.index,target:resourceIslands.indexOf(target),
 boats:boats.map((s,i)=>({type:s.type,enemy:s.enemy,stage:s.ferryStage,aguard:s.guardCity,x:s.x,z:s.z,hold:!!s.rescueBerthHold,cargo:manifests[i]?.map(u=>[u.type,u.x,u.z,u.mode,u.ferry===s])}))});
window.arrivalProbe={
 prepare(){
  for(const u of units)u.dead=true;
  autoGarrison=autoMuster=false;allowRaids=true;
  aiHome=cities.find(c=>!c.owned&&c.port&&c.landingPosition?.inland&&resourceIslands.some(i=>i.controller==="neutral"&&cityIsland(c)!==i&&connectedRecoveryBerths(c.landingPosition,i.landingPosition)&&connectedRecoveryBerths(ferryDock,i.landingPosition)));
  if(!aiHome)throw Error("no eligible AI home");
  let r=aiHome.landingPosition, ground=ferryBoardingPoint(r.inland);
  const ai=addUnit("landing",true,r.x,r.z,true);
  Object.assign(ai,{guardCity:aiHome.index,mode:"guard"});
  for(let i=0;i<4;i++)Object.assign(addUnit("apc",true,ground.x,ground.z,true),{mode:"guard",guardCity:aiHome.index});
  if(!dispatchAiIslandExpedition()||!ai.aiIslandExpedition)throw Error("AI natural candidate refused");
  target=resourceIslands[ai.ferryIsland];berth=target.landingPosition;
  if(target.controller!=="neutral"||!connectedRecoveryBerths(ferryDock,berth))throw Error("target not eligible");
  const player=addUnit("troopship",false,ferryDock.x,ferryDock.z,true);
  ground=ferryBoardingPoint(ferryDock.inland);
  for(let i=0;i<4;i++)addUnit("tank",false,ground.x,ground.z,true);
  boats=[player,ai];selectResourceIsland(target);return {target:target.name,home:aiHome.name,berth:{x:berth.x,z:berth.z,land:berth.inland}};
 },setupDone(){
  manifests=boats.map(s=>units.filter(u=>!u.dead&&u.ferry===s));
  if(boats.some(s=>s.ferryStage!=="boarding"||s.ferryIsland!==resourceIslands.indexOf(target))||
      manifests[0].length!==4||manifests[1].length!==2)throw Error("incorrect commands: "+JSON.stringify(snapshot()));
  resetting=false;return snapshot();
 },stage(){
  if(!paused||boats.some(s=>s.ferryStage!=="outbound"))throw Error("must stage while paused, after legal boarding");
  let starts;
  for(let i=0;i<48&&!starts;i++){
   const a=i*Math.PI/24;
   const points=[11,19].map(d=>({x:berth.x+Math.cos(a)*d,z:berth.z+Math.sin(a)*d}));
   if(points.every((p,j)=>seaHullClear(p.x,p.z,shipHullRadius(boats[j].type))&&waterRouteClear(p,berth)))starts=points;
  }
  if(!starts)throw Error("invalid terminal pair");
  boats.forEach((s,i)=>{
    Object.assign(s,starts[i],{navalRoute:null,ferryProgress:null,progressWatch:null});
    for(const u of manifests[i])Object.assign(u,starts[i]);
  });
  result.stageStart=time;active=true;save();return snapshot();
 },
 stop(){paused=true;save();return snapshot();},
 state:snapshot,
 restore(prior){
  aiHome=cities[prior.home];target=resourceIslands[prior.target];berth=target.landingPosition;result=prior.result;
  boats=["troopship","landing"].map((d,i)=>units.find(s=>!s.dead&&s.type===d&&s.enemy===!!i));
  manifests=boats.map((s,i)=>units.filter(u=>!u.dead&&(
      u.ferry===s||prior.result.landed.some(l=>l.i===i)&&u.resourceTarget===target&&u.type===(i?"apc":"tank"))));
  if(boats.some(s=>!s)||manifests[0].length!==4||manifests[1].length!==2)throw Error("wrong save manifests");
  active=true;resetting=false;return snapshot();
 }
};
`;
try {
 const p=await browser.newPage({viewport:{width:920,height:580},deviceScaleFactor:1});
 const errors=[];p.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
 await p.addInitScript(()=>{for(const[k,v]of Object.entries({"warclash-seen":"1","warclash-speed":"1","warclash-quality":"1","warclash-auto-garrison":"0","warclash-auto-muster":"0"}))localStorage.setItem(k,v);});
 const js=fs.readFileSync(process.env.WAR_GAME??"./dist/war-clash/game.js","utf8");
 await p.route("**/game.js",r=>r.fulfill({contentType:"text/javascript",body:js+"\n"+hook}));
 const u="http://127.0.0.1:"+server.address().port+"/?world";
 await p.goto(u,{waitUntil:"domcontentloaded"});await p.waitForFunction(()=>window.arrivalProbe);
 const site=await p.evaluate(()=>arrivalProbe.prepare());
 await p.locator("#attack").click();
 const commands=await p.evaluate(()=>arrivalProbe.setupDone());
 console.log(JSON.stringify({site,commands}));
 await p.evaluate(()=>document.activeElement.blur?.());
 await p.keyboard.press("Space");
 await p.waitForFunction(()=>arrivalProbe.state().boats.every(s=>s.stage==="outbound"),null,{timeout:45000});
 await p.keyboard.press("Space");
 const staged=await p.evaluate(()=>arrivalProbe.stage());
 console.log(JSON.stringify({site,commands,staged}));
 await p.keyboard.press("Space");
 if(process.env.WAR_RELOAD){
   await p.waitForFunction(()=>arrivalProbe.state().result.landed.length===1&&arrivalProbe.state().result.waiters===1,null,{timeout:50000});
   const before=await p.evaluate(()=>arrivalProbe.stop());
   await p.reload({waitUntil:"domcontentloaded"});await p.waitForFunction(()=>window.arrivalProbe);
   const resumed=await p.evaluate(s=>arrivalProbe.restore(s),before);
   assert.deepEqual(resumed.boats.map(({hold,...v})=>v),before.boats.map(({hold,...v})=>v));
   console.log(JSON.stringify({save:before.t,boats:before.boats}));
   await p.keyboard.press("Space");
 }
 await p.waitForFunction(()=>{const s=arrivalProbe.state();return s.result.landed.length===2||s.t-s.result.stageStart>30;},null,{timeout:80000});
 const end=await p.evaluate(()=>arrivalProbe.state());
 console.log(JSON.stringify({end,errors}));
 assert.deepEqual(errors,[]);
 assert.equal(end.speed,1);
 assert.deepEqual(end.result.landed.slice().sort((a,b)=>a.i-b.i).map(i=>i.cargo.length),[4,2]);
 assert.ok(end.result.landed.every(r=>r.cargo.every(([t,valid])=>valid&&t===(r.i?"apc":"tank"))));
 assert.equal(end.result.fastMove,null);
 if(process.env.WAR_BASELINE)assert.ok(end.result.clip,"baseline must reproduce actual terminal overlap");
 else{assert.equal(end.result.clip,null);assert.equal(end.result.waiters,1);}
}finally{await browser.close();await new Promise(r=>server.close(r));}
