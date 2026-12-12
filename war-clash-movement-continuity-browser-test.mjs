import {chromium} from "playwright";
import {createStaticServer} from "./dist/war-clash/server.js";
import assert from "node:assert/strict";
const server=createStaticServer();
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const browser=await chromium.launch({executablePath:process.env.CHROME,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try{
 const p=await browser.newPage({viewport:{width:1440,height:900}});
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`,{waitUntil:"domcontentloaded"});
 await p.waitForFunction(()=>!!window.warClash?.test);
 await p.evaluate(()=>{
   const g=window.warClash, t=g.test; t.clear();
   const u=g.addUnit("tank",false,t.base.x+9,t.base.z+5);
   Object.assign(u,{mode:"idle",target:null,resumeTarget:null,guardCity:null,stationAnchor:null});
   window.auditUnit=u;
   const checkbox=document.querySelector("#showidleunits");
   if(!checkbox.checked) checkbox.click();
   for(let i=0;i<3 && document.querySelector("#quality").textContent!=="畫質：省效能";i++)
     document.querySelector("#quality").click();
 });
 const visibility=async()=>p.evaluate(()=>({
   desired:document.querySelector("#showidleunits").checked,quality:document.querySelector("#quality").textContent,
   member:window.warClash.units.includes(window.auditUnit), alive:!window.auditUnit.dead, 
   visible:window.auditUnit.mesh.visible, mode:window.auditUnit.mode,
 }));
 await p.waitForTimeout(700);
 const low=await visibility();
 await p.evaluate(()=>document.querySelector("#quality").click());
 await p.waitForTimeout(700);
 const high=await visibility();
 await p.evaluate(()=>document.querySelector("#showidleunits").click());
 await p.waitForFunction(()=>!window.auditUnit.mesh.visible);
 const hidden=await visibility();
 await p.evaluate(()=>{
   const u=window.auditUnit;
   u.stationAnchor={x:u.x+40,z:u.z};
 });
 await p.waitForFunction(()=>window.auditUnit.mesh.visible);
 const movement=await p.evaluate(()=>{
   const g=window.warClash, t=g.test;
   t.clear();
   for(const u of g.units)u.dead=true;
   t.advanceAllianceVoteClockForTest(40);
   for(const city of g.cities) {
     if(city.owned) continue;
     const island=t.cityIsland(city);
     for(let i=0;i<24;i++){
       const angle=i*Math.PI/12;
       const sx=city.x+70*Math.cos(angle), sz=city.z+70*Math.sin(angle);
       const probe={type:"tank",x:sx,z:sz,enemy:false,mode:"attack",target:city.index};
       if(t.cityIsland(probe)!==island || t.avoidanceWaypointForTest(probe,city.x,city.z)) continue;
       const u=g.addUnit("tank",false,sx,sz);
       const time=t.saveState().time;
       Object.assign(u,{mode:"attack",target:city.index,rally:false,offsetX:0,offsetZ:0,ammo:20,
         progressWatch:{mode:"attack",goal:city,time:time-21,distance:70}});
       t.simulate(1/30);
       t.inspectUnit(u);
       return {city:city.name,destination:{x:city.x,z:city.z},before:{x:sx,z:sz},after:{x:u.x,z:u.z}, 
         displacement:Math.hypot(sx-u.x,sz-u.z),stillTarget:u.target===city.index,mode:u.mode};
     }
   }
   return null;
 });
 console.log(JSON.stringify({low,high,hidden,movement,errors}));
 assert.equal(low.desired,true);
 assert.equal(low.quality,"畫質：省效能");
 assert.equal(low.visible,true,"省效能時仍尊重顯示待命部隊");
 assert.equal(low.member,true);
 assert.equal(high.visible,true);
 assert.equal(hidden.visible,false);
 assert.equal(hidden.member,true,"關閉顯示不移除部隊");
 assert.ok(movement?.displacement<1,"受阻重算只允許正常移動速度，不傳送");
 assert.equal(movement.stillTarget,true,"保留玩家命令的目標");
 assert.equal(movement.mode,"attack");
 await p.waitForFunction(() => [...document.querySelectorAll("#unitpanel span, #unitpanel p, #unitpanel div")].some(el=>el.textContent.includes("行進受阻，重新規劃路線")));
 assert.match(await p.locator("#unitpanel").innerText(),new RegExp(`目標：${movement.city}`));
 assert.deepEqual(errors,[]);
 console.log("PASS Chromium：受阻重新規劃不跳位、保留目標、單位狀態可辨識、省效能仍遵從守軍顯示。");
}finally{await browser.close();await new Promise(r=>server.close(r))}
