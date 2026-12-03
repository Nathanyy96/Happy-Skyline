import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const { createStore } = require("./save-service.cjs");
const { createServer } = require("./server.cjs");
const store = createStore(":memory:");
const server = createServer({ store });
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
  const url = `http://127.0.0.1:${server.address().port}/war-clash/`;
  for (const [name, viewport] of [["桌面", { width: 1440, height: 900 }], ["手機", { width: 390, height: 844 }]]) {
    const page = await browser.newPage({ viewport, isMobile: name === "手機", hasTouch: name === "手機" });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90_000 });
    assert.equal(response?.status(), 200);
    await page.waitForFunction(() => !!window.warClash, null, { timeout: 60_000 });
    assert.deepEqual(await page.evaluate(() => {
      const w = window.warClash;
      return [w.campaignLayout, w.islands.length, w.cities.length, w.renderer.capabilities.isWebGL2,
        w.cities.filter((c) => c._island.kind === "hab").length, w.cities[0]._island.id];
    }), ["continents-v1", 21, 84, true, 16, "west"]);
    assert.equal(await page.locator("#campaign-geography").textContent(), "新戰役有 3 塊大陸、18 座島嶼與 84 座城市。");
    await page.locator("#begin").click();
    await page.locator("#overview").click();
    await page.waitForFunction(() => document.querySelector("#app").classList.contains("overview-active"));
    if (name === "手機") {
      assert.equal(await page.locator(".target").isVisible(), false, "手機全圖不能被戰術面板覆蓋");
      assert.equal(await page.locator(".mission").isVisible(), false, "手機全圖不能被任務面板覆蓋");
    }
    await page.waitForFunction(() => [...document.querySelectorAll(".city-label")]
      .filter((el) => el.style.display !== "none").length === 84);
    if (process.env.WORLD_SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.WORLD_SCREENSHOT_DIR}/world-${viewport.width}.png` });
    await page.locator("#homeview").click();
    await page.waitForFunction(() => !document.querySelector("#app").classList.contains("overview-active"));
    const report = await page.evaluate(async () => {
      window.dispatchEvent(new Event("pagehide"));
      const raw = localStorage.getItem("warclash-save");
      const state = JSON.parse(raw);
      const { readCampaignFile } = await import("./campaign-file.js");
      const read = readCampaignFile(JSON.stringify({ format: "war-clash-campaign", version: 1, campaign: state }));
      return { saved: state.campaignLayout, portable: read.campaignLayout,
        cityCount: read.cities.length, x: state.basePos.x, z: state.basePos.z };
    });
    assert.equal(report.saved, "continents-v1");
    assert.equal(report.portable, "continents-v1");
    assert.equal(report.cityCount, 84);
    await page.reload({ waitUntil: "domcontentloaded", timeout: 90_000 });
    await page.waitForFunction(() => !!window.warClash, null, { timeout: 60_000 });
    const reopened = await page.evaluate(() => {
      const hq = window.warClash.buildings.find((b) => b.type === "hq");
      return [window.warClash.campaignLayout, hq.x, hq.z];
    });
    assert.deepEqual(reopened, ["continents-v1", report.x, report.z]);
    assert.deepEqual(errors, []);
    console.log(`PASS ${name}：新戰役／84 城／全圖與返回基地／本機與可攜備份／重新載入`);
    await page.close();
  }
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  store.close?.();
}
