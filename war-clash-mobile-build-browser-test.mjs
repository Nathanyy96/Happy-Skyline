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
  for (const [map, query] of [["舊地圖", ""], ["新大陸地圖", "&world"]]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // 保留遊戲測試介面；不執行會改動戰局並覆蓋地圖的整合自測。
    await page.route("**/simulation-tests.js", route => route.fulfill({
      contentType: "application/javascript", body: "",
    }));
    const response = await page.goto(`http://127.0.0.1:${server.address().port}/?selftest${query}`,
      { waitUntil: "domcontentloaded" });
    assert.equal(response?.status(), 200);
    await page.waitForFunction(() => !!window.warClash?.test);
    await page.evaluate(() => window.warClash.test.clear());
    await page.locator("#homeview").tap();
    const autoBuild = page.locator("#autobuild");
    if (await autoBuild.innerText() === "自動配置：開") await autoBuild.tap();
    await page.locator('#cards [data-item="camp"]').tap();
    const sites = await page.evaluate(() => {
      const { base, landAt, screenAt } = window.warClash.test;
      return [[12, 8], [15, 0], [-8, 15], [0, 18], [12, 14]].flatMap(([dx, dz]) => {
        const x = base.x + dx, z = base.z + dz;
        if (!landAt(x, z)) return [];
        const point = screenAt(x, z);
        return document.elementFromPoint(point.x, point.y) === window.warClash.renderer.domElement ? [point] : [];
      });
    });
    const confirm = page.getByRole("button", { name: "確認建造" });
    assert.equal(await page.evaluate(() => window.warClash.buildings.length), 1);
    let ready = false;
    for (const point of sites) {
      await page.touchscreen.tap(point.x, point.y);
      if (await confirm.isVisible() && await confirm.isEnabled()) { ready = true; break; }
    }
    assert.ok(ready, `${map}：觸控可建地塊後應可確認建造`);
    assert.equal(await page.evaluate(() => window.warClash.buildings.length), 1, "選地不能提前施工");
    await confirm.tap();
    assert.ok(await page.evaluate(() => window.warClash.buildings.some(b => b.type === "camp")));
    assert.deepEqual(errors, []);
    console.log(`PASS ${map}：手機尺寸觸控選地、確認建造訓練營`);
    await page.close();
  }
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
