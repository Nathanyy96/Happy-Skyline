import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";
const server = createStaticServer();
let browser;
try {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  browser = await chromium.launch({ executablePath: process.env.CHROME || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`, {
    waitUntil: "domcontentloaded", timeout: 90000,
  });
  await page.waitForFunction(() => !!window.warClash?.test);
  const idx = await page.evaluate(() => {
    const g = window.warClash, t = g.test;
    t.clear();
    const ally = g.cities[0];
    const target = g.cities.find((c) => c !== ally && c._island === ally._island);
    t.joinPlayerAlliance(ally);
    Object.assign(target, { owned:true, uprising:false, abandoned:false });
    for (let i=0; i<4; i++) Object.assign(g.addUnit("tank",true,ally.x+i,ally.z+4),{guardCity:ally.index,mode:"guard"});
    g.selectCity(target.index);
    return target.index;
  });
  await page.locator("#focusharbor").click();
  assert.ok(await page.evaluate((idx)=>{
    const g=window.warClash, cam=g.test.cameraView(), pt=g.cities[idx].harborOutpost.post;
    return Math.hypot(cam.x-pt.x,cam.z-pt.z)<1;
  },idx));
  await page.locator('[data-tab="alliance"]').click();
  const request = page.locator('[data-ally-action="ally-request-defense"]');
  assert.match(await request.textContent(),/請求協防/);
  await request.click();
  assert.equal(await request.isDisabled(),true);
  assert.equal(await page.locator("#requestdefense").isDisabled(),true);
  assert.equal(await page.evaluate((idx)=>window.warClash.units.filter(u=>u.mode==="alliedSupport"&&u.target===idx).length,idx),2);
  assert.deepEqual(errors, []);
  console.log("PASS Chromium：城市港口可定位；聯盟求援按鈕會讓盟城派出援軍並更新狀態。");
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
