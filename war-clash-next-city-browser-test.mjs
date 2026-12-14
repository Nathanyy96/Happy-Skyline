import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

const server = createStaticServer();
await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", resolve);
});
let browser;
const failures = [];
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"],
  });
  for (const width of [1365, 390]) {
    const touch = width === 390;
    const context = await browser.newContext({ viewport:{ width, height:840 }, hasTouch:touch, isMobile:touch });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("dialog", async dialog => { errors.push(dialog.message()); await dialog.dismiss(); });
    const activate = id => touch ? page.locator(id).tap() : page.locator(id).click();
    const target = page.locator("#targetcity");
    const readTarget = () => target.evaluate(el => [el.value, el.selectedOptions[0]?.textContent]);
    const route = [];
    try {
      const response = await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil:"domcontentloaded", timeout:90000 });
      assert.equal(response.status(), 200);
      await page.locator("#begin").waitFor({ timeout:60000 });
      await activate("#begin");
      await page.locator("#overlay").waitFor({ state:"hidden" });
      await activate("#overview");
      // 手機全圖依既有設計收起戰術欄，先用回基地回到可操作的近景。
      if (touch) await activate("#homeview");
      route.push(await readTarget());
      for (let i = 0; i < 3; i++) {
        await activate("#nextcity");
        route.push(await readTarget());
      }
      if (!touch) {
        await page.locator("#nextcity").evaluate(el => el.blur());
        for (let i = 0; i < 2; i++) {
          await page.keyboard.press("n");
          route.push(await readTarget());
        }
      }
      const ids = route.map(([id]) => id);
      assert.ok(ids.every(Boolean));
      assert.equal(new Set(ids).size, ids.length, "下城連按及 N 必須選到不同城市");
      await activate("#nextresource");
      await activate("#nextcity");
      assert.equal((await readTarget())[0], "0", "從資源島出發，從第一座未佔領敵城開始");
      assert.deepEqual(errors, []);
      console.log(`PASS Chromium ${width}px｜${route.map(([, city]) => city).join(" → ")}；經小島回第一城。`);
    } catch (error) {
      console.error(`FAIL Chromium ${width}px｜${JSON.stringify(route)}｜${error.message}`);
      failures.push(error);
    } finally {
      await context.close();
    }
  }
  if (failures.length) throw new AggregateError(failures, "下城瀏覽器回歸失敗");
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
