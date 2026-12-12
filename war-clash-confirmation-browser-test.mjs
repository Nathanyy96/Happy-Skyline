import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
  await page.close();

  // 正常戰役必須測本機儲存及切頁事件；selftest 的記憶體存檔會掩蓋此回歸。
  for (const [width, height] of [[320, 568], [390, 844]]) {
    const phone = await browser.newPage({ viewport:{width,height}, hasTouch:true, isMobile:true, acceptDownloads:true });
    try {
      phone.setDefaultTimeout(30_000);
      const phoneErrors = [];
      phone.on("pageerror", (error) => phoneErrors.push(error.message));
      // CI 以軟體渲染；限制動畫頻率，不改遊戲、事件或儲存邏輯。
      await phone.addInitScript(() => {
        const frame = requestAnimationFrame.bind(window);
        window.requestAnimationFrame = (cb) => setTimeout(() => frame(cb), 450);
      });
      await phone.goto(`http://127.0.0.1:${server.address().port}/`, {waitUntil:"domcontentloaded"});
      await phone.locator("#begin").tap();
      assert.equal(await phone.locator("#targettoggle").getAttribute("aria-expanded"), "true");
      await phone.locator("#logisticstoggle").tap();
      const left = await phone.locator(".mission").boundingBox();
      const right = await phone.locator(".target").boundingBox();
      assert.ok(left.x + left.width <= right.x, `${width}px 戰術欄不得擋住基地欄`);
      for (const selector of ["#exportcampaign", "#importcampaign"]) {
        assert.ok((await phone.locator(selector).boundingBox()).height >= 44);
      }
      await phone.locator("#exportcampaign").tap();
      const downloadDialog = phone.locator('dialog[aria-labelledby="campaign-download-title"]');
      const [download] = await Promise.all([
        phone.waitForEvent("download"),
        downloadDialog.getByText("下載目前戰役").tap(),
      ]);
      const exported = JSON.parse(await readFile(await download.path(), "utf8"));
      assert.equal(exported.format, "war-clash-campaign");
      await downloadDialog.getByRole("button", {name:"關閉"}).tap();

      const originalName = exported.campaign.playerCityName;
      const testName = "驗收測試城";
      assert.notEqual(originalName, testName);
      exported.campaign.playerCityName = testName;
      const backup = {name:"驗收.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(exported))};
      const restoreDialog = phone.locator("#action-confirm-dialog");
      const chooseBackup = async () => {
        const [chooser] = await Promise.all([
          phone.waitForEvent("filechooser"),
          phone.locator("#importcampaign").tap(),
        ]);
        await chooser.setFiles(backup);
        await restoreDialog.getByRole("heading", {name:"還原戰役備份"}).waitFor();
      };
      const storedName = (key = "warclash-save") =>
        phone.evaluate((k) => JSON.parse(localStorage.getItem(k))?.playerCityName, key);

      await chooseBackup();
      await restoreDialog.getByRole("button", {name:"取消"}).tap();
      assert.equal(await storedName(), originalName);
      await chooseBackup();
      await Promise.all([
        phone.waitForEvent("framenavigated"),
        restoreDialog.getByRole("button", {name:"確認還原"}).tap(),
      ]);
      assert.equal(await storedName(), testName, "舊頁離開時不可覆寫剛還原的戰役");
      assert.equal(await storedName("warclash-local-before-cloud"), originalName);
      await phone.reload({waitUntil:"domcontentloaded"});
      assert.equal(await storedName(), testName, "額外重新整理仍保留匯入的進度");
      assert.deepEqual(phoneErrors, []);
      console.log(`PASS Chromium ${width}px：操作備份按鈕、實際下載、取消、還原及重新整理。`);
    } finally {
      await phone.close();
    }
  }
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
