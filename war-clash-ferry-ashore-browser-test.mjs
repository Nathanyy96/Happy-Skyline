import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

const server = createStaticServer();
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ["--disable-dev-shm-usage", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  for (const [width, height] of [[1365, 900], [390, 844]]) {
    const touch = width === 390;
    const page = await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch});
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/simulation-tests.js", route => route.fulfill({contentType:"application/javascript",body:""}));
    await page.goto(`http://127.0.0.1:${server.address().port}/?selftest`, {waitUntil:"domcontentloaded"});
    await page.waitForFunction(() => !!window.warClash?.test);
    const fixture = await page.evaluate(() => {
      const g = window.warClash, t = g.test;
      g.setPaused(true);
      t.clear();
      g.setPaused(true);
      t.setRaidsAllowed(false);
      t.setAutoMuster(false);
      t.setRivalCheckDelay(1000);
      t.setAllianceCheckDelay(1000);
      const island = g.islands.find(i => i.resourceIsland && i.landingPosition);
      Object.assign(island, {controller:"neutral",outpost:false});
      const {x,z,inland} = island.landingPosition;
      const ship = t.addUnit("landing",false,x,z,true);
      const [wounded, returned] = Array.from({length:2}, () => Object.assign(
        t.addUnit("tank",false,inland.x,inland.z,true),{mode:"guard",resourceTarget:island}));
      window.ferryAshoreFixture = {island,ship,wounded,returned,ashore:[wounded.x,wounded.z]};
      return {name:island.name,berth:[x,z],ashore:[inland.x,inland.z],home:[t.ferryDock.x,t.ferryDock.z]};
    });
    const act = selector => touch ? page.locator(selector).tap({timeout:40000})
      : page.locator(selector).click({timeout:40000});
    await act("#nextresource");
    assert.match(await page.locator(".target h2").innerText(), new RegExp(fixture.name));
    await act("#retreatfront");
    const pickup = await page.evaluate(() => {
      const g = window.warClash, t = g.test;
      const {ship,wounded,returned} = window.ferryAshoreFixture;
      if (wounded.mode !== "retreat" || returned.mode !== "retreat") throw Error("撤回按鈕未下令");
      for (let i=0; i<24 && !ship.ferryStage; i++) t.simulate(1/30);
      if (wounded.ferry !== ship || returned.ferry !== ship || ship.ferryStage !== "pickup")
        throw Error("沒有指派原船與原車");
      Object.assign(wounded,{hp:1,disabled:true,mode:"disabled"});
      for (let i=0;i<12 && ship.ferryStage==="pickup";i++) t.simulate(1/30);
      t.updateUI();
      return {stage:ship.ferryStage,returned:returned.mode,wounded:wounded.mode,
        woundedAshore: !wounded.dead && !wounded.ferry, ship:[ship.x,ship.z]};
    });
    assert.deepEqual([pickup.stage,pickup.returned,pickup.wounded,pickup.woundedAshore],["returnDock","aboard","disabled",true]);
    assert.match(await page.locator("#attackhint").textContent(), /1 支留在外島/);
    const endpoint = await page.evaluate(() => {
      const g = window.warClash, t = g.test;
      const { ship,wounded,returned,ashore } = window.ferryAshoreFixture;
      for (let i=0;i<2500 && ship.ferryStage;i++) t.simulate(0.1);
      t.updateUI();
      return {completed:!ship.ferryStage, alive:!wounded.dead&&!returned.dead,
        unchanged:wounded.x===ashore[0]&&wounded.z===ashore[1],
        unloaded:!returned.ferry && t.cityIsland(returned)===t.cityIsland(t.base),
        ship:[ship.x,ship.z]};
    });
    assert.deepEqual([endpoint.completed,endpoint.alive,endpoint.unchanged,endpoint.unloaded],[true,true,true,true]);
    const status = await page.locator("#attackhint").textContent();
    assert.match(status,/1 支已安全卸載、1 支未登船，留在外島/);
    assert.doesNotMatch(status,/損失/);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({width,fixture,pickup,endpoint,status,errors}));
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
