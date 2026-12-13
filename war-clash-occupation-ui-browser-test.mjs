import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";
const server=createStaticServer();
await new Promise(r=>server.listen(0,"127.0.0.1",r));
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROME||undefined,
    args:["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  for(const width of [1440,390]) {
    const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390});
    const errors=[]; page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/simulation-tests.js",r=>r.fulfill({body:"",contentType:"text/javascript"}));
    await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`,{waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>window.warClash?.test);
    const id=await page.evaluate(()=>{
      const w=warClash,t=w.test;
      t.clear();
      const city=w.cities.find(c=>c.name==="赤岩城")??w.cities[0];
      for(const u of w.units)u.dead=true;
      Object.assign(city,{owned:false,scouted:true,fort:0,lastFortAssaultAt:w.getState().time,fortRepairPause:"交戰中"});
      t.capture(city);city.outpost=true;t.updateUI();
      return city.index;
    });
    await page.locator("#targetcity").selectOption(String(id));
    assert.match(await page.locator("#targetdesc").textContent(),/軍事據點（無投票權）/);
    assert.match(await page.locator("#fortdetail").textContent(),/^工事耐久 0／\d+ · 符合條件後自動修復 · 本城庫存 \d+$/);
    assert.doesNotMatch(await page.locator("#fortdetail").textContent(),/交戰中/);
    const btn=page.locator("#nukesubdev");
    assert.match(await btn.textContent(),/佔領 1\/2/);
    const balance=await page.evaluate(()=>warClash.getState().money);
    if(width===390) await btn.tap(); else await btn.click();
    assert.equal(await page.evaluate(()=>warClash.getState().money),balance,"只持有一城時不可扣款");
    assert.match(await btn.getAttribute("title"),/自行研發需 2 城/);
    await page.evaluate(i=>{
      const w=warClash,t=w.test;
      const city=w.cities[i], second=w.cities.find(c=>c!==city);
      t.capture(second);
      t.updateUI();
    },id);
    assert.match(await btn.textContent(),/自行研發/);
    assert.match(await btn.getAttribute("title"),/2\/2/);
    assert.deepEqual(errors,[]);
    console.log(`PASS ${width}px：據點標示、接管清除施工警示、核潛開發進度 1/2→2/2。`);
    await page.close();
  }
} finally {
  await browser?.close();
  await new Promise(r=>server.close(r));
}
