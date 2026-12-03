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
  for (const [name, viewport] of [["桌面", { width: 1440, height: 900 }], ["手機", { width: 390, height: 844 }]]) {
    const page = await browser.newPage({ viewport, hasTouch: name === "手機", isMobile: name === "手機" });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const url = `http://127.0.0.1:${server.address().port}/?selftest&world`;
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.waitForFunction(() => !!window.warClash?.test);
    await page.evaluate(() => {
      const g = window.warClash, t = g.test;
      t.clear();
      const { x, z, inland } = t.ferryDock;
      g.addUnit("landing", false, x, z);
      for (let i = 0; i < 3; i++) g.addUnit("infantry", false, inland.x, inland.z);
      document.querySelector("#squad-size").value = "3";
    });
    const act = (selector) => name === "手機" ? page.locator(selector).tap() : page.locator(selector).click();
    await act("#nextresource");
    assert.match(await page.locator("#attack").textContent(), /跨海奪島/);
    await act("#attack");
    await act("#attack");
    const result = await page.evaluate(() => {
      const g = window.warClash;
      const ferry = g.units.find((u) => u.type === "landing");
      const state = JSON.parse(g.test.serializedCampaign(false));
      return [ferry.ferryStage, g.units.filter((u) => u.ferry === ferry && u.mode === "embarking").length,
        state.units.find((u) => u.type === "landing").ferryIsland];
    });
    assert.deepEqual(result, ["boarding", 3, 0]);
    assert.deepEqual(errors, []);
    console.log(`PASS ${name}：資源島主按鈕安排三支陸軍登船，重複按下不拆散隊伍`);
    await page.close();
  }
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
