import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

const server = createStaticServer();
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.CHROME || undefined,
    args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`, {waitUntil:"domcontentloaded"});
  await page.waitForFunction(() => !!window.warClash?.test);
  const results = await page.evaluate(() => {
    const g=window.warClash, t=g.test;
    const city=g.cities.find(c => c.name==="赤岩首府");
    const start={x:city.x-11,z:city.z-7};
    const casualty={x:city.x+9,z:city.z+9};
    const nativeLots=[...city.buildingLots];
    const run = (sealed) => {
      t.clear();
      for (const c of g.cities) { c.abandoned=true; c.owned=true; }
      city.owned=false;city.abandoned=false;city.fort=0;city.maxfort=0;
      city.buildingLots=sealed ? [...nativeLots,{x:9,z:9,halfWidth:3.8,halfDepth:3.8}] : nativeLots;
      const crew=g.addUnit("recovery",false,start.x,start.z,true);
      const victim=Object.assign(g.addUnit("recovery",false,casualty.x,casualty.z,true),
        {hp:1,disabled:true,mode:"disabled"});
      let attached=false, usedStreetDetour=false, maxStep=0, undertowCount=0, skippedStreet=0;
      let min=Infinity, assigned=false, elapsed=0, cancelling=false, startingIntersection=false;
      for(let f=0;f<1200;f++){
        const from={x:crew.x,z:crew.z};
        t.simulate(.05); elapsed=(f+1)*.05;
        const towing=crew.tow===victim && victim.towing;
        attached ||= towing || !victim.disabled;
        if(towing)undertowCount++;
        const throughBuilding=(spot) => city.buildingLots.some(lot =>
          Math.abs(spot.x-city.x-lot.x) < lot.halfWidth+.35 &&
          Math.abs(spot.z-city.z-lot.z) < lot.halfDepth+.35);
        if(f===0) startingIntersection=throughBuilding(start);
        if(crew.towLocalDetour?.hauling===false) {
          usedStreetDetour=true;
          if(throughBuilding(crew))skippedStreet++;
        }
        cancelling ||= assigned && crew.tow!==victim;
        assigned ||= crew.tow===victim;
        maxStep=Math.max(maxStep,Math.hypot(crew.x-from.x,crew.z-from.z));
        if(!attached) min=Math.min(min,Math.hypot(crew.x-casualty.x,crew.z-casualty.z));
        if(attached||sealed&&cancelling)break;
      }
      return {sealed,attached,usedStreetDetour,maxStep,undertowCount,skippedStreet,min,assigned,elapsed,cancelling,
        startingIntersection,victimMoved:Math.hypot(victim.x-casualty.x,victim.z-casualty.z)};
    };
    return [run(false),run(true)];
  });
  console.log(JSON.stringify(results));
  if (!process.env.RESCUE_PROBE_ONLY) {
    const [open,sealed]=results;
    assert.ok(open.attached && open.usedStreetDetour && !open.cancelling, "赤岩首府原生街廓須實際繞行後掛接");
    assert.ok(open.elapsed<30 && open.skippedStreet===0 && open.maxStep<=.36, "街廓不可穿牆、卡死或瞬移");
    assert.ok(sealed.assigned && sealed.cancelling && !sealed.attached && sealed.victimMoved===0, "封死的事故點安全停車、不得憑空掛接");
    assert.ok(sealed.maxStep<=.36);
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser?.close();
  await new Promise((resolve)=>server.close(resolve));
}
