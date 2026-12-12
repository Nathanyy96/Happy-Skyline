import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const { createStore } = require("./save-service.cjs");
const { createServer } = require("./server.cjs");
const server = createServer({ store: createStore(":memory:") });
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

  for (const width of [320, 390, 1440]) {
    const mobile = width < 560;
    const page = await browser.newPage({
      viewport: { width, height: 844 },
      hasTouch: mobile,
      isMobile: mobile,
    });
    page.setDefaultTimeout(20_000);
    await page.goto(`http://127.0.0.1:${server.address().port}/war-clash/`);
    await page.locator("#begin").click();
    await page.locator("#targettoggle[aria-expanded=true]").waitFor();
    if (mobile) await page.locator("#logisticstoggle").tap();

    const exportButton = page.locator("#exportcampaign");
    if (mobile) await exportButton.tap();
    else await exportButton.click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("link", { name: "下載目前戰役" }).click(),
    ]);
    const buffer = await readFile(await download.path());
    const backup = JSON.parse(buffer);
    assert.equal(backup.format, "war-clash-campaign");
    await page.getByRole("button", { name: "關閉", exact: true }).click();

    const importButton = page.locator("#importcampaign");
    for (const confirm of [false, true]) {
      const [chooser] = await Promise.all([
        page.waitForEvent("filechooser"),
        mobile ? importButton.tap() : importButton.click(),
      ]);
      await chooser.setFiles({ name: "campaign.json", mimeType: "application/json", buffer });
      if (confirm) {
        await Promise.all([
          page.waitForEvent("framenavigated"),
          page.getByRole("button", { name: "確認還原", exact: true }).click(),
        ]);
      } else {
        await page.getByRole("button", { name: "取消", exact: true }).click();
        await page.locator("#action-confirm-dialog").waitFor({ state: "hidden" });
        await page.locator("#targettoggle[aria-expanded=true]").click();
        await page.locator("#targettoggle[aria-expanded=false]").click();
      }
    }
    await page.locator("#logisticstoggle").waitFor({ state: "attached" });
    assert.equal(await page.evaluate(() => {
      const saved = localStorage.getItem("warclash-local-before-cloud");
      return saved !== null && JSON.parse(saved) !== null;
    }), true);
    console.log(`PASS ${width}px: 匯出、取消還原、確認還原及戰術欄操作`);
    await page.close();
  }
} finally {
  await browser?.close();
  server.close();
}
