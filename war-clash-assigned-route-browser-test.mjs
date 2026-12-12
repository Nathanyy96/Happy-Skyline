import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

const server = createStaticServer();
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch({ executablePath:process.env.CHROME || undefined,
  args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"] });
try {
  for (const width of [1440,390]) {
    const page = await browser.newPage({ viewport:{width,height:900} });
    const errors = [];
    page.on("pageerror",(error) => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`,{ waitUntil:"domcontentloaded" });
    await page.waitForFunction(() => !!window.warClash?.test);
    const result = await page.evaluate((width) => {
      const game = window.warClash, test = game.test;
      test.clear();
      for (const unit of game.units) unit.dead = true;
      const goal = game.cities.find((city) => city.name === "灰石鎮");
      const other = game.cities.find((city) => city.name === "紅河鎮");
      goal.owned=other.owned=false;
      const distance = Math.hypot(goal.x-other.x,goal.z-other.z);
      const dx=(goal.x-other.x)/distance, dz=(goal.z-other.z)/distance;
      const unit=game.addUnit("tank",false,other.x+dx*55,other.z+dz*55);
      const guard=game.addUnit("tank",true,unit.x-dx*9,unit.z-dz*9);
      Object.assign(guard,{mode:"guard",guardCity:other.index,cooldown:1000,hp:10000,max:10000});
      Object.assign(unit,{mode:width===1440?"attack":"suppress",target:goal.index,rally:false,offsetX:0,offsetZ:0});
      const start={x:unit.x,z:unit.z}, ammo=unit.ammo;
      test.simulate(1/30);
      const traveled=Math.hypot(unit.x-start.x,unit.z-start.z);
      const untouched=unit.ammo===ammo && !unit.localEngagement;
      test.damageUnit(unit,1,guard);
      unit.cooldown=0;
      const before={x:unit.x,z:unit.z};
      test.simulate(1/30);
      test.inspectUnit(unit);
      const afterHit=Math.hypot(unit.x-before.x,unit.z-before.z);
      const returned=unit.localEngagement===guard && unit.ammo===ammo-1;
      const story=JSON.parse(test.serializedCampaign());
      const saved=story.units.some((saved)=>saved.type==="tank"&&!saved.enemy&&saved.target===goal.index);
      return {traveled,untouched,afterHit,returned,saved,target:unit.target===goal.index, city:goal.name};
    },width);
    assert.ok(result.traveled>0 && result.traveled<1);
    assert.ok(result.untouched);
    assert.ok(result.afterHit>0 && result.afterHit<1,JSON.stringify(result));
    assert.ok(result.returned && result.target && result.saved);
    await page.waitForFunction((city) => document.querySelector("#unitpanel")?.innerText.includes(city),result.city);
    assert.deepEqual(errors,[]);
    console.log(`PASS Chromium ${width}px：${JSON.stringify(result)}`);
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
