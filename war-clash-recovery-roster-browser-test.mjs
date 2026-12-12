import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";
const server=createStaticServer();
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const browser=await chromium.launch({executablePath:process.env.CHROME||undefined,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try {
  for(const width of [1440,390]){
    const page=await browser.newPage({viewport:{width,height:844},hasTouch:width===390});
    const errors=[];page.on("pageerror",error=>errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`,{waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>!!window.warClash?.test);
    const result=await page.evaluate(()=>{
      const g=window.warClash,t=g.test;
      t.clear();t.setAutoMuster(false);
      for(const u of g.units)u.dead=true;
      for(const c of g.cities) {c.owned=false; for(const f of c.facilities)if(f.type==="repair")f.hp=f.max;}
      const {x,z}=t.base;
      t.addBuilding("repair",x+21,z+5);
      const playerCrew=g.addUnit("recovery",false,x+21,z+5,true);
      const owned=g.cities[0], autonomous=g.cities[1];
      Object.assign(owned,{owned:true,uprising:false,abandoned:false});
      Object.assign(autonomous,{owned:true,autonomous:true,uprising:false,abandoned:false});
      const make=(xOffset,data)=>Object.assign(g.addUnit("tank",false,x+xOffset,z+10,true),data);
      make(1,{});
      make(2,{hp:1,disabled:true,mode:"disabled"});
      make(3,{hp:38,mode:"repair"});
      make(4,{hp:40,mode:"idle"});
      make(5,{ammo:0,mode:"resupply"});
      t.advanceDiplomacyClockForTest(1);
      t.updateReserveGarrisons();
      t.focusCityForTest(owned.index);
      t.updateUI();
      const state=JSON.parse(t.serializedCampaign());
      const count=state.units.filter(u=>u.type==="recovery"&&u.recoveryStationKey?.startsWith("c:")).length;
      const groups={owned:state.units.find(u=>u.recoveryStationKey===`c:${owned.index}`),
        autonomous:state.units.find(u=>u.recoveryStationKey===`c:${autonomous.index}`)};
      return {count,sites:g.cities.filter(c=>c.facilities.some(f=>f.type==="repair")).length,
        cityCount:g.cities.length,usedExisting:playerCrew.recoveryStationKey?.startsWith("b:"),
        ownedIsFriendly:!groups.owned?.enemy,autonomousAssigned:groups.autonomous?.autonomousHome===autonomous.index,
        id:document.querySelector("#unitinfo").textContent, army:document.querySelector("#army").textContent};
    });
    assert.equal(result.count,84);
    assert.equal(result.sites,result.cityCount);
    assert.ok(result.usedExisting && result.ownedIsFriendly && result.autonomousAssigned);
    assert.match(result.id,/待命可用 1 支 · 失能 1 支 · 傷損\/整補 3 支 · 後勤救援 3 台/);
    assert.match(result.army,/^5 \/ /);
    assert.deepEqual(errors,[]);
    console.log(`PASS Chromium ${width}px：84 城皆有獨立救援站與 1 台車；右側分開顯示可用／失能／傷損整補／後勤。`);
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
