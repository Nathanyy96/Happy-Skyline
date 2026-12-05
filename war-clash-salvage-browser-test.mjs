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
  browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/simulation-tests.js", route => route.fulfill({
    contentType: "application/javascript", body: "",
  }));
  const res = await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`,
    { waitUntil: "domcontentloaded" });
  assert.equal(res?.status(), 200);
  await page.waitForFunction(() => !!window.warClash?.test);
  const result = await page.evaluate(() => {
    const g = window.warClash, w = g.test;
    w.clear();
    w.setAutoMuster(false);
    w.setAutoGarrison(false);
    w.setRaidsAllowed(false);
    for (const c of g.cities) {
      c.advancedDefense = false;
      c.abandoned = true;
    }
    const terrain = [
      ["陸上", { x: w.base.x + 12, z: w.base.z + 8 }, "tank", true],
      ["海上", g.cities[0].navalPosition, "destroyer", false],
    ];
    return terrain.map(([name, { x, z }, collectorType, enemy]) => {
      for (const u of g.units) u.dead = true;
      const air = w.addUnit(enemy ? "jet" : "attackheli", enemy, x, z, true);
      air.flares = 0;
      w.damageUnit(air, 10000);
      w.damageUnit(air, 10000);
      const label = `戰場物資：空軍殘骸物資（${name}）`;
      const crates = g.scene.children.filter(o => o.name === label);
      const crate = crates[0];
      const before = w.saveState();
      w.addUnit("jet", false, x, z, true);
      w.simulate(1/30);
      w.simulate(1/30);
      const ignoredFlyover = crate?.parent === g.scene;
      w.addUnit(collectorType, false, x + 1, z, true);
      w.simulate(1/30);
      w.simulate(1/30);
      return { name, actualLand: w.landAt(x,z), count:crates.length,
        atCrash:crate?.position.x === x && crate.position.z === z,
        ignoredFlyover, collected:!!crate && !crate.parent,
        money:w.saveState().money - before.money,
        supply:w.saveState().supplyStock - before.supplyStock };
    });
  });
  assert.deepEqual(errors, []);
  for (const one of result) {
    assert.equal(one.actualLand, one.name === "陸上", JSON.stringify(one));
    assert.equal(one.count, 1);
    assert.ok(one.atCrash && one.ignoredFlyover && one.collected, JSON.stringify(one));
    assert.ok(one.money >= 159 && one.supply >= 79 && one.supply < 85, JSON.stringify(one));
    console.log(`PASS WebGL ${one.name}：殘骸原位出現、飛越不能領、對應部隊取得資金與補給。`);
  }
  await page.keyboard.press("l");
  for (const name of ["陸上", "海上"]) {
    await page.locator("#battlelog").getByText(`我方回收「空軍殘骸物資（${name}）」（+$160 資金、+80 補給）！`,
      { exact:true }).waitFor();
  }
  await page.getByRole("button", { name: /玩法指南/ }).click();
  await page.getByRole("button", { name: "運作方式" }).click();
  await page.getByText("被擊落的空軍與戰場物資", {exact:true}).waitFor();
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
