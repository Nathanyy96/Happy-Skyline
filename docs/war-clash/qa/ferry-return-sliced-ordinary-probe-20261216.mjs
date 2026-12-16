import fs from "node:fs";
import assert from "node:assert/strict";
const {chromium}=await import(process.env.WAR_PLAYWRIGHT_MODULE??"playwright");
import {createStaticServer} from "../../../dist/war-clash/server.js";
const srv=createStaticServer();await new Promise(r=>srv.listen(Number(process.env.TEST_PORT)||0,"127.0.0.1",r));
const b=await chromium.launch({executablePath:process.env.CHROME,args:["--disable-dev-shm-usage","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const touch=process.env.TOUCH==="1";
const p=await b.newPage({viewport:touch?{width:390,height:844}:{width:1365,height:900},isMobile:touch,hasTouch:touch});
const act=s=>touch?p.locator(s).tap({timeout:35000}):p.locator(s).click({timeout:35000});
const errors=[];p.on("console",m=>{if(m.text().startsWith("FERRY_PROGRESS "))console.log(m.text());});p.on("pageerror",e=>{errors.push(e.message);console.error("PAGEERROR",e.message)});
let source=fs.readFileSync("dist/war-clash/game.js","utf8");
const annotate=(needle,replacement)=>{assert.equal(source.split(needle).length,2,needle);source=source.replace(needle,replacement)};
annotate('damageUnit(nearest, 10);','traceContext({kind:"island-defense",island:resourceIslands.indexOf(island),name:island.name,x:fort.x,z:fort.z},()=>damageUnit(nearest, 10));');
annotate('for (const unit of victims) damageUnit(unit, 240);','for (const unit of victims) traceContext({kind:"facility",name:city?.name??null,facility:b.type,x:b.x,z:b.z},()=>damageUnit(unit, 240));');
annotate('() => damageUnit(target, 65)','() => traceContext({kind:"facility",name:city?.name??null,facility:b.type,x:b.x,z:b.z},()=>damageUnit(target, 65))');
annotate('() => damageUnit(v, fullEngage ? baseDmg : baseDmg * 0.28)','() => traceContext({kind:"city-defense",name:c.name,city:c.index,x:c.x,z:c.z,fullEngage},()=>damageUnit(v, fullEngage ? baseDmg : baseDmg * 0.28))');
const hook=`
paused=true; // freeze the fixture at document startup to read restored coordinates before the first live frame.
let boats=[],record=[],minimum={},departed=[],active=false, assigned=[], destination=[], unloaded=[], losses=[], nextProgress=15;
let sliceCosts=[], sliceOps=[], pendingSeen={}, firstPlan={}, rafSamples=[], lastRaf=0;
const rawWideAdvance=advanceWideReturnPatrols;
advanceWideReturnPatrols=(...args)=>{
 if(!active||!wideReturnPatrolQueue.size)return rawWideAdvance(...args);
 for(const [i,v] of boats.entries())if(wideReturnPatrolQueue.has(v))pendingSeen[i]??=time;
 const p0=performance.now();const n=rawWideAdvance(...args);
 if(n) { sliceOps.push(n);sliceCosts.push(performance.now()-p0); }
 for(const [i,v] of boats.entries())if(pendingSeen[i]!==undefined&&currentWideReturnPatrol(v)&&!currentWideReturnPatrol(v).work)firstPlan[i]??=time;
 return n;
};
requestAnimationFrame(function collectRaf(now){
 if(active && !paused && lastRaf) rafSamples.push(now-lastRaf);
 lastRaf=now;
 requestAnimationFrame(collectRaf);
});
const ferryFramePerf=()=>{const series=[...sliceCosts].sort((a,b)=>a-b), frame=[...rafSamples].sort((a,b)=>a-b);
 const p95=x=>x.length?x[Math.ceil(x.length*.95)-1]:null;
 return {pendingSeen,firstPlan,slices:sliceCosts.length,maxSliceMs:series.at(-1)??null,p95SliceMs:p95(series),maxOps:Math.max(0,...sliceOps),rafSamples:frame.length,rafP95Ms:p95(frame)}};
let traceMeta=null, hits=[], closest=[], lastSample=0, witnessIds=new Map(), returns=[], returnStarts=[], returnClosest=[];
function traceContext(l,call){const previous=traceMeta;traceMeta=l;try{return call();}finally{traceMeta=previous}}
const originalDamage=damageUnit;
damageUnit=(u,n,attacker=null)=>{
 const ship=boats.indexOf(u); if(ship<0||!active||u.dead)return originalDamage(u,n,attacker);
 const rawHp=u.hp, before=[u.x,u.z], phase=u.ferryStage;
 const home=attacker?unitBorderHome(attacker):null;
 const homeCity=home??(attacker&&Number.isInteger(attacker.guardCity)?cities[attacker.guardCity]:null);
 if(attacker&&!witnessIds.has(attacker))witnessIds.set(attacker,witnessIds.size+1);
 const who=traceMeta??(attacker?{kind:"unit",id:witnessIds.get(attacker),type:attacker.type,mode:attacker.mode,home:homeCity?.name??null,guardCity:homeCity?.index??null,target:attacker.target,resource:attacker.resourceTarget?.name??null,enemy:attacker.enemy,x:attacker.x,z:attacker.z}:null);
 const out=originalDamage(u,n,attacker); 
 if(u.hp!==rawHp||u.dead)hits.push({time,ship,phase,before,rawHp,after:u.hp,dead:!!u.dead,amount:n,who});
 return out;
};
function sampleMargins(){
 for(const [i,u] of boats.entries()){
  if(u.dead||!(u.ferryStage==="outbound"||u.ferryStage?.startsWith("return")))continue;
  const table=u.ferryStage==="outbound"?closest:returnClosest;
  const cdata=(table[i]??={});
  for(const c of cities){
   if(c.owned||playerAllied(c))continue;
   const d=Math.hypot(u.x-c.x,u.z-c.z),radius=cityPatrolScanRadius(c);
   const p=c.navalPosition??c.landingPosition,port=p?Math.hypot(u.x-p.x,u.z-p.z):Infinity;
   const o=cdata[c.name]??={city:c.name,minScan:null,minPort:null,intersections:0};
   if(o.minScan===null||d-radius<o.minScan.gap)o.minScan={gap:d-radius,time,d,radius,coords:[u.x,u.z]};
   if(p&&(o.minPort===null||port<o.minPort.d))o.minPort={d:port,time};
   if(pointInCityDefenseZone(c,u.x,u.z))o.intersections++;
  }
 }
}
const snapshot=(u,i)=>({i,type:u.type,x:u.x,z:u.z,hp:u.hp,dead:!!u.dead,mode:u.mode, distinctId:i});
const nearIsland=(u,island)=>cityIsland(u)===island;
const voyage=(i)=>playerVoyageReports.get(ferryMissionKey(resourceIslands.indexOf(destination[i]),true))??null;
const state=()=>({time,speed:simSpeed,perf:ferryFramePerf(),returns,returnStarts,returnClosest:returnClosest.map(row=>({north:row?.["極北首府"]??null,second:row?.["蒼洋新都"]??null})),dock:[ferryDock.x,ferryDock.z],record,minimum,departed,unloaded,losses,hits,closest:closest.map(row=>Object.values(row??{}).sort((a,b)=>a.minScan.gap-b.minScan.gap).slice(0,5)),voyages:destination.map((_,i)=>voyage(i)),boats:boats.map((s,i)=>({i,x:s.x,z:s.z,stage:s.ferryStage, target:resourceIslands[s.ferryIsland]?.name,hp:s.hp,hold:!!s.rescueBerthHold,manifest:units.filter(u=>u.ferry===s).map(u=>[u.type,u.mode]),attached:units.filter(u=>u.ferry===s).length}))});
const raw=simulation;
simulation=dt=>{const old=boats.map(s=>s.ferryStage);
const prev=assigned.map(row=>row.map(u=>({dead:!!u.dead,ferry:u.ferry,mode:u.mode})));
raw(dt);if(!active)return; if(time-lastSample>=0.20){lastSample=time;sampleMargins();}
for(let i=0;i<assigned.length;i++){
 const row=assigned[i], ship=boats[i], target=destination[i];
 for(let j=0;j<row.length;j++){
  const u=row[j], k=i*3+j, prevUnit=prev[i][j];
  if(!prevUnit.dead&&u.dead) losses.push({time,ship:i,phase:old[i],alreadyLanded:unloaded.some(x=>x.unit.i===k),unit:snapshot(u,k),report:voyage(i)});
  if(prevUnit.ferry===ship&&prevUnit.mode==="aboard"&&!u.ferry&&!u.dead&&nearIsland(u,target)){
    if(!unloaded.some(x=>x.unit.i===k))unloaded.push({time,ship:i,target:target.name,unit:snapshot(u,k),groundLand:isSolidIslandLand(u.x,u.z),groundTarget:u.resourceTarget===target,report:voyage(i)});
  }
 }
}
if(time>=nextProgress){nextProgress+=15;console.log("FERRY_PROGRESS "+JSON.stringify({time,ships:boats.map(s=>[s.ferryStage,s.x,s.z,s.hp]),unloaded:unloaded.length,returns,losses,voyages:destination.map((_,i)=>voyage(i))}));}
for(let i=0;i<boats.length;i++){
const ship=boats[i];
if(!ship.dead && !old[i]?.startsWith("return") && ship.ferryStage?.startsWith("return") && !returnStarts.some(x=>x.i===i)) returnStarts.push({time,i,stage:ship.ferryStage,hp:ship.hp,x:ship.x,z:ship.z,dockDistance:Math.hypot(ship.x-ferryDock.x,ship.z-ferryDock.z)});
if(!ship.dead && old[i]?.startsWith("return") && !ship.ferryStage && !returns.some(x=>x.i===i)) returns.push({time,i,hp:ship.hp,x:ship.x,z:ship.z,gap:Math.hypot(ship.x-ferryDock.x,ship.z-ferryDock.z),cargo:units.filter(u=>u.ferry===ship).length});
if(old[i]==="boarding"&&ship.ferryStage==="outbound")departed.push({time,i,n:units.filter(u=>!u.dead&&u.ferry===ship&&u.mode==="aboard").length});
for(let j=i+1;j<boats.length;j++){
 const other=boats[j], key=i+":"+j;
 if(![ship,other].every(s=>Math.hypot(s.x-ferryDock.x,s.z-ferryDock.z)<28) || ![ship,other].some(s=>s.ferryStage==="boarding"))continue;
 const gap=Math.hypot(ship.x-other.x,ship.z-other.z);
 if(gap<(minimum[key]?.gap??Infinity))minimum[key]={gap,time,stages:[ship.ferryStage,other.ferryStage],poses:[[ship.x,ship.z],[other.x,other.z]]};
}
}};
window.tripleProbe={state,
 init(){paused=true;autoMuster=autoGarrison=false; for(const u of units)if(!u.enemy)u.dead=true; // Leave rival squads, ambient defenses, and island inhabitants active.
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
 },activate(){assigned=boats.map(s=>units.filter(u=>u.ferry===s));destination=boats.map(s=>resourceIslands[s.ferryIsland]);record=assigned.map(row=>row.map(u=>u.type));active=true;return state();}};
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
 if(process.env.SPEED==="3") for(let i=0;i<2;i++) await act("#speedtoggle");
 const expectedSpeed=Number(process.env.SPEED)||1;
 const start=await p.evaluate(()=>tripleProbe.activate());console.log(JSON.stringify({start,attacked}));
 assert.deepEqual(attacked,["資源島","海盜島","遺跡島"]);
 assert.equal(start.speed,expectedSpeed);
 assert.deepEqual(start.boats.map(s=>s.target),attacked);
 assert.deepEqual(start.record,[["tank","tank","tank"],["apc","apc","apc"],["infantry","infantry","infantry"]]);
 assert.equal(start.boats.filter(s=>s.stage==="boarding").length,3);
 await act("#pause"); // synthetic setup set paused without painting; this starts real 1x simulation.
 await p.waitForFunction(()=>{
   const s=tripleProbe.state();
   return s.returns.length===3||(s.returns.length+s.boats.filter(v=>v.hp<=0).length>=3)||s.time>380;
 },null,{timeout:680000});
 const endpoint=await p.evaluate(()=>tripleProbe.state());
 console.log(JSON.stringify({endpoint,errors}));
 assert.equal(endpoint.speed,expectedSpeed);
 assert.deepEqual(endpoint.departed.map(x=>x.i),[0,1,2]);
 assert.ok(endpoint.departed.every(x=>x.n===3));
 assert.ok(endpoint.unloaded.every(x=>x.groundLand&&x.groundTarget&&x.target===attacked[x.ship]));
 assert.equal(new Set(endpoint.unloaded.map(x=>x.unit.i)).size,endpoint.unloaded.length);
 assert.equal(endpoint.unloaded.length+endpoint.losses.filter(x=>!x.alreadyLanded).length,9,"每支原部隊應有落地或實際損失證據");
 assert.ok(!endpoint.hits.some(h=>h.phase==="outbound"&&h.who?.home==='極北首府'),'去程的避讓不得退步');
 assert.equal(endpoint.unloaded.length,9,"三個目的地共九支部隊確實卸載");
 assert.equal(endpoint.returnStarts.length,3,"三艘都進入返航，不把停止移動當作返港");
 assert.equal(endpoint.returns.length,3,"三艘都抵達原港，未以等待或移除代替");
 assert.ok(endpoint.returns.every(r=>r.gap<1.6&&r.cargo===0&&r.hp>0),"靠泊實際座標與船身狀態");
 assert.ok(endpoint.hits.every(h=>h.phase==="outbound"),"返航不得因無關港衛遭擊");
 assert.ok(endpoint.hits.every(h=>h.who&&h.after<h.rawHp),'Every damaging hit has a source and measurable reduction');
 assert.deepEqual(errors,[]);
}finally{await b.close();await new Promise(r=>srv.close(r));}


