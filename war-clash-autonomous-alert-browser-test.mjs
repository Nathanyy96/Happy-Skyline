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
      const g=window.warClash,t=g.test;t.clear();t.setAutoMuster(false);
      for(const unit of g.units)unit.dead=true;
      const city=g.cities.find(c=>c.name==="灰石鎮");
      const other=g.cities.find(c=>c.name==="紅河鎮");
      Object.assign(city,{owned:true,autonomous:true,uprising:false,abandoned:false,stock:0,reserveRoster:Array(8).fill("tank")});
      t.simulate(1/30);
      t.focusCityForTest(city.index);
      window.autonomousAudit={city,other};
    });
    assert.equal(await page.locator("#defense").textContent(),
      "可用自治部隊 4 支（陸 4／空 0／海 0） · 陸空平時（基本 4 支） · 預備 4 支");
    const mobilized=await page.evaluate(()=>{
      const g=window.warClash,t=g.test,{city,other}=window.autonomousAudit;
      const ally=g.units.find(u=>!u.dead&&u.autonomousHome===city.index);
      const opponent=g.addUnit("tank",true,city.x+24,city.z,true);
      Object.assign(opponent,{mode:"idle",guardCity:other.index,cooldown:1000});
      t.damageUnit(ally,2,opponent);
      t.simulate(0.6);
      t.focusCityForTest(city.index);
      const payload=JSON.parse(t.serializedCampaign());
      const saved=payload.cities[city.index].autonomousAlertUntil;
      opponent.dead=true;
      return {saved,clock:payload.time,units:g.units.filter(u=>!u.dead&&u.autonomousHome===city.index).length};
    });
    assert.equal(mobilized.units,8);
    assert.ok(mobilized.saved>mobilized.clock);
    assert.equal(await page.locator("#defense").textContent(),
      "可用自治部隊 8 支（陸 8／空 0／海 0） · 陸空警戒（最多 8 支） · 預備 0 支");
    const ended=await page.evaluate(()=>{
      const g=window.warClash,t=g.test,{city}=window.autonomousAudit;
      const members=()=>g.units.filter(u=>!u.dead&&u.autonomousHome===city.index);
      for(let tick=0;tick<500 && members().length>4;tick++)t.simulate(0.10);
      t.focusCityForTest(city.index);
      return {remaining:members().length,reserve:city.reserveRoster.length};
    });
    assert.deepEqual(ended,{remaining:4,reserve:4});
    assert.equal(await page.locator("#defense").textContent(),
      "可用自治部隊 4 支（陸 4／空 0／海 0） · 陸空平時（基本 4 支） · 預備 4 支");
    assert.deepEqual(errors,[]);
    console.log(`PASS Chromium ${width}px：平時 4、實際受擊動員 8、解除警戒後實體返駐再編回預備隊。`);
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
