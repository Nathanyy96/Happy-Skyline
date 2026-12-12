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
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction(() => !!window.warClash?.test);
  const idx = await page.evaluate(() => {
    const g = window.warClash;
    g.test.clear();
    const city = g.cities[0];
    Object.assign(city, {
      owned:true, scouted:true, autonomous:true, abandoned:false, uprising:false,
      outpost:false, elevatedAlly:false, reward:25, fortressTier:2, developmentPads:[{}], facilities:[],
    });
    g.selectCity(city.index);
    return city.index;
  });
  const action = page.locator("#outpost"), recruit = page.locator("#localrecruits");
  assert.equal((await page.locator("#reward").textContent()).trim(), "+$30.24 / 秒");
  assert.match(await page.locator("#rewarddetail").textContent(), /城市開發 \+\$3.*要塞 Lv\.2 \+35%.*自治 80%/);
  assert.equal(await recruit.isDisabled(), true);
  assert.match(await recruit.textContent(), /自治城市不徵調/);

  const browserDialogs = [];
  page.on("dialog", async (dialog) => { browserDialogs.push(dialog.message()); await dialog.dismiss(); });
  await action.click();
  assert.match(await page.locator("#action-confirm-description").textContent(), /80% 改為 100%/);
  await page.locator("#action-confirm-no").click();
  assert.equal(await page.evaluate((idx) => window.warClash.cities[idx].autonomous, idx), true);
  await action.click();
  await page.locator("#action-confirm-yes").click();
  assert.deepEqual(browserDialogs, []);
  assert.equal(await page.evaluate((idx) => window.warClash.cities[idx].outpost, idx), true);
  assert.equal((await page.locator("#reward").textContent()).trim(), "+$37.80 / 秒");
  assert.equal(await recruit.isEnabled(), true);
  await recruit.click();
  assert.match(await recruit.textContent(), /冷卻剩 90 秒/);
  assert.deepEqual(errors, []);
  console.log("PASS Chromium：自治轉據點須確認、編制與稅收正確、可調用兵員及可見冷卻。");
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
