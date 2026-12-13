import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

// 模擬局分開驗證場景與畫面，不讀取正式戰役。
const server = createStaticServer(); let browser;
try {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  browser = await chromium.launch({executablePath:process.env.CHROME || undefined,
    args:["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  for (const width of [1365, 390]) {
    const page = await browser.newPage({viewport:{width,height:844},hasTouch:width<500,isMobile:width<500});
    const errors = []; page.on("pageerror", e => errors.push(e.message));
    await page.route("**/simulation-tests.js", route => route.fulfill({body:"",contentType:"text/javascript"}));
    await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`, {waitUntil:"domcontentloaded"});
    await page.waitForFunction(() => !!window.warClash?.test);
    const testScenario = await page.evaluate(() => {
      const g = window.warClash, t = g.test;
      t.clear();
      t.setAutoMuster(false);t.setAutoGarrison(false);t.setRaidsAllowed(true);
      for (const u of g.units) u.dead = true;
      const { x, z } = t.base;
      const battery = t.addBuilding("missile", x, z);
      const truck = g.addUnit("recovery", true, x+7, z);
      const before = battery.ammo;
      t.simulate(1/30);
      const quiet = battery.ammo;
      const intruder = Object.assign(g.addUnit("tank", true, x+9, z),
        { mode:"raid", target:null, cooldown:1000 });
      t.simulate(1/30);
      return {before,quiet,fighting:battery.ammo, truckAlive:!truck.dead, intruderAlive:!intruder.dead};
    });
    assert.equal(testScenario.before, 30);
    assert.equal(testScenario.quiet, 30);
    assert.equal(testScenario.fighting, 29);
    assert.ok(testScenario.truckAlive && testScenario.intruderAlive);
    assert.deepEqual(errors,[]);
    console.log(`PASS Chromium ${width}px：附近救援車不扣彈；作戰部隊出現才扣一發。`);
    await page.close();
  }
} finally {
  await browser?.close();
  await new Promise(r=>server.close(r));
}
