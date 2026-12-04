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
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, hasTouch: true });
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
  await page.setViewportSize({ width: 390, height: 844 });
  const { first, second } = await page.evaluate(() => {
    const g=window.warClash, t=g.test;
    t.clear();
    const [sponsor, a, b, attackerA, attackerB] = g.cities;
    for (const c of [sponsor, a, b, attackerA, attackerB]) Object.assign(c, {owned:false, allianceId:undefined});
    for (const c of [sponsor, a, b]) {
      if (!t.joinPlayerAlliance(c)) throw new Error("求援盟城未成功入盟");
    }
    t.stageDefenseAttackForTest(attackerA.index, a.index);
    t.stageDefenseAttackForTest(attackerB.index, b.index);
    g.addUnit("attackheli", false, sponsor.x, sponsor.z);
    t.updateAllianceDefense(true);
    return {first:{name:a.name,index:a.index}, second:{name:b.name,index:b.index}};
  });
  const panel = page.locator("#allydefenseinvite");
  const title = panel.locator("#allydefense-title");
  assert.ok((await title.textContent()).includes(first.name));
  await panel.locator("#allydefense-next").tap();
  assert.ok((await title.textContent()).includes(second.name));
  await panel.locator("#allydefense-accept").tap();
  assert.equal(await page.evaluate((index)=>window.warClash.units.some((u)=>!u.enemy&&u.type==="attackheli"&&u.guardCity===index),second.index),true);
  assert.ok((await title.textContent()).includes(first.name));
  assert.equal(await panel.locator("#allydefense-next").isVisible(),false);
  await panel.locator("#allydefense-decline").tap();
  assert.equal(await panel.isVisible(),false);
  assert.deepEqual(errors, []);
  console.log("PASS Chromium：城市港口可定位；聯盟求援按鈕會讓盟城派出援軍並更新狀態。");
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
