import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

const server = createStaticServer();
await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", resolve);
});
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({ viewport: {width:390,height:844}, hasTouch:true, isMobile:true });
  const errors = [], nativeDialogs = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("dialog", async (dialog) => {
    nativeDialogs.push(dialog.message());
    await dialog.dismiss();
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`,
    { waitUntil:"domcontentloaded", timeout:90_000 });
  await page.waitForFunction(() => !!window.warClash?.test);
  const dialog = page.locator("#action-confirm-dialog");
  const no = dialog.getByRole("button", {name:"取消",exact:true});
  const frame = await page.evaluate(() => {
    const g = window.warClash;
    g.test.clear();
    const c = g.cities[0];
    Object.assign(c, {owned:true, scouted:true, autonomous:false, outpost:false, abandoned:false});
    g.selectCity(c.index);
    return c.index;
  });

  for (const width of [390, 320]) {
    await page.setViewportSize({width, height:844});
    for (const selector of ["#lightingtoggle","#speedtoggle","#soundtoggle","#pause"]) {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= width, `${selector} 必須位於 ${width}px 手機畫面中`);
    }
    const pause = page.locator("#pause");
    await pause.tap();
    const afterFirstTap = await pause.getAttribute("aria-label");
    await pause.tap();
    const afterSecondTap = await pause.getAttribute("aria-label");
    assert.deepEqual([afterFirstTap, afterSecondTap].sort(), ["暫停遊戲", "繼續遊戲"], "連點要在暫停與恢復間切換");
  }
  await page.setViewportSize({width:390, height:844});
  await page.locator("#abandoncity").tap();
  assert.match(await dialog.innerText(), /穩定度會持續下降/);
  assert.ok((await dialog.boundingBox()).width <= 390);
  await no.tap();
  assert.equal(await page.evaluate((i) => window.warClash.cities[i].abandoned, frame), false);
  await page.locator("#abandoncity").tap();
  await dialog.getByRole("button", {name:"確認撤軍"}).tap();
  assert.equal(await page.evaluate((i) => window.warClash.cities[i].abandoned, frame), true);

  const content = await page.evaluate(() => {
    const campaign = JSON.parse(window.warClash.test.serializedCampaign());
    campaign.money = 76543;
    return JSON.stringify({format:"war-clash-campaign",version:1,campaign});
  });
  const input = page.locator('input[type="file"]');
  const file = {name:"確認測試.json",mimeType:"application/json",buffer:Buffer.from(content)};
  await input.setInputFiles(file);
  await dialog.getByRole("heading", {name:"還原戰役備份"}).waitFor();
  assert.notEqual(await page.evaluate(() => window.warClash.getState().money), 76543);
  await no.tap();
  assert.equal(await dialog.isVisible(), false);
  assert.notEqual(await page.evaluate(() => window.warClash.getState().money), 76543);
  await input.setInputFiles(file);
  await Promise.all([
    page.waitForEvent("framenavigated"),
    dialog.getByRole("button", {name:"確認還原"}).tap(),
  ]);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("warclash-save")).money), 76543);
  await page.goto(`http://127.0.0.1:${server.address().port}/`, {waitUntil:"domcontentloaded"});
  await page.waitForFunction(() => window.warClash?.getState().money >= 76543);
  assert.notEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("warclash-local-before-cloud")).money), 76543);
  assert.deepEqual(nativeDialogs, []);
  assert.deepEqual(errors, []);
  console.log("PASS Chromium 390 px：撤軍可取消、確認才生效；還原備份可取消、確認才覆蓋且保留原檔。");
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
