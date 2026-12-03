import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

const server = createStaticServer();
let browser;
try {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  for (const [world, viewport] of [[true, { width: 1440, height: 900 }], [false, { width: 390, height: 844 }]]) {
    const page = await browser.newPage({ viewport, hasTouch: !world, isMobile: !world });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/simulation-tests.js", (route) =>
      route.fulfill({ contentType: "text/javascript", body: "" }));
    const url = `http://127.0.0.1:${server.address().port}/?selftest${world ? "&world" : ""}`;
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90_000 });
    await page.waitForFunction(() => !!window.warClash?.test);
    assert.equal(await page.evaluate(() => window.warClash.campaignLayout), world ? "continents-v1" : "legacy");
    await page.evaluate(() => {
      const game = window.warClash;
      const t = game.test;
      t.clear();
      game.cities[1].owned = false;
      t.joinPlayerAlliance(game.cities[0]);
      for (let n = 0; n < 3; n++) game.addUnit("tank", false, t.base.x + n * 3, t.base.z + 8);
      document.querySelector("#squad-size").value = "3";
      game.selectCity(2);
      t.offerAllySupportForTest(0, 1);
    });
    const panel = page.locator("#allyinvite");
    await panel.waitFor({ state: "visible" });
    const act = async (selector) => world ? page.locator(selector).click() : page.locator(selector).tap();
    await act("#allydecline");
    assert.equal(await panel.isVisible(), false);
    assert.equal(await page.evaluate(() => window.warClash.units.some((u) => !u.enemy && u.target === 1)), false);
    await page.evaluate(() => {
      const t = window.warClash.test;
      t.offerAllySupportForTest(0, 1);
      const record = JSON.parse(t.serializedCampaign());
      // 不讓模擬自行結束測試戰線；一般入口使用瀏覽器的本機存檔。
      record.units.push({ ...record.units[0], enemy: true, guardCity: 0, target: 1, mode: "rivalAttack" });
      localStorage.setItem("warclash-save", JSON.stringify(record));
    });
    // 從隔離的自測入口轉至實際遊戲入口，確認重載後仍有可操作的邀請。
    await page.goto(url.split("?")[0], { waitUntil: "domcontentloaded", timeout: 90_000 });
    await page.waitForFunction(() => !!window.warClash);
    const start = page.locator("#begin");
    if (await start.isVisible()) await start.click();
    await panel.waitFor({ state: "visible" });
    await page.locator("#squad-size").evaluate((el) => { el.value = "3"; });
    await act("#allyjoin");
    assert.equal(await panel.isVisible(), false);
    assert.equal(await page.locator("#targetcity").inputValue(), "1");
    const result = await page.evaluate(() => {
      const g = window.warClash;
      const order = JSON.parse(localStorage.getItem("warclash-save")).attackOrders.find((entry) => entry.target === 1);
      return [g.units.filter((u) => !u.enemy && u.target === 1 && u.mode === "attack").length, order?.limit];
    });
    assert.deepEqual(result, [3, 3]);
    assert.deepEqual(errors, []);
    console.log(`PASS ${world ? "新版地圖／桌面" : "舊版地圖／手機"}：婉拒無新增戰線，重載後可接受、集結三支部隊並儲存命令`);
    await page.close();
  }
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
