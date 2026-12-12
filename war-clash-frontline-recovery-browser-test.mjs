import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";
const server=createStaticServer();
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const browser=await chromium.launch({executablePath:process.env.CHROME||undefined,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try {
  for(const width of [1440,390]){
    const page=await browser.newPage({viewport:{width,height:844},hasTouch:width===390});
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`,{waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>!!window.warClash?.test);
    await page.evaluate(()=>{
      const g=window.warClash,t=g.test;
      t.clear();t.setAutoMuster(false);
      for(const unit of g.units)unit.dead=true;
      const city=g.cities.find(c=>c.name==="灰石鎮");
      city.owned=false;city.allianceId=null;
      const island=t.cityIsland(city),r=t.cityPatrolScanRadius(city);
      const setup=Array.from({length:24},(_,i)=>{
        const x=Math.cos(i*Math.PI/12),z=Math.sin(i*Math.PI/12);
        const point=d=>({x:city.x+x*d,z:city.z+z*d});
        return {pickup:point(r-6),outside:point(r+14),garage:point(r+18),second:point(r-9)};
      }).find(({pickup,outside,garage,second})=>[pickup,outside,garage,second].every(p=>t.cityIsland(p)===island)&&
        g.cities.every(c=>c===city||t.cityIsland(c)!==island||[pickup,outside].every(p=>Math.hypot(c.x-p.x,c.z-p.z)>t.cityPatrolScanRadius(c)+3)));
      if(!setup)throw Error("找不到可測的同島事故區");
      const {pickup,outside,garage,second}=setup;
      t.addBuilding("power",garage.x+9,garage.z);
      t.addBuilding("repair",garage.x,garage.z);
      const truck=g.addUnit("recovery",false,outside.x,outside.z,true);
      const units=[pickup,second].map(p=>Object.assign(g.addUnit("tank",false,p.x,p.z,true),
        {target:null,resumeTarget:null,disabled:true,mode:"disabled",hp:1}));
      t.focusCityForTest(city.index);
      t.inspectUnit(truck);
      const start={x:truck.x,z:truck.z};
      t.simulate(1/30);
      window.rescueAudit={truck,units,garage,city,start};
    });
    await page.waitForFunction(()=>document.querySelector("#unitpanel")?.innerText.includes("已出勤，前往失能載具"));
    const result=await page.evaluate(()=>{
      const t=window.warClash.test,{truck,units,garage,start}=window.rescueAudit;
      let moved=0,maxStep=0,maxRestored=0,handoffs=[];
      for(let i=0;i<2200;i++){
        const {x,z}=truck;
        t.simulate(1/30);
        moved=Math.max(moved,Math.hypot(truck.x-start.x,truck.z-start.z));
        maxStep=Math.max(maxStep,Math.hypot(truck.x-x,truck.z-z));
        const healed=units.filter(u=>!u.disabled);
        if(healed.length>maxRestored){maxRestored=healed.length;handoffs.push(Math.hypot(healed.at(-1).x-garage.x,healed.at(-1).z-garage.z));}
        if(units.every(u=>!u.disabled&&u.hp>=u.max*.90))break;
      }
      const saves=JSON.parse(t.serializedCampaign());
      return {moved,maxStep,healed:units.filter(u=>!u.disabled&&u.hp>=u.max*.90).length,
        handoffs,saved:saves.units.filter(u=>u.type==="tank"&&!u.enemy&&!u.disabled).length};
    });
    assert.ok(result.moved>10 && result.maxStep<1,JSON.stringify(result));
    assert.equal(result.healed,2,JSON.stringify(result));
    assert.equal(result.saved,2);
    assert.ok(result.handoffs.every(d=>d<8));
    assert.deepEqual(errors,[]);
    console.log(`PASS Chromium ${width}px：兩輛無目標傷車連續拖回並修至九成，單步未瞬移。 ${JSON.stringify(result)}`);
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
