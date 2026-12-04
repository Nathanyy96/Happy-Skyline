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
  const url = `http://127.0.0.1:${server.address().port}/?selftest&world`;
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1180, height: 850 },
      hasTouch: mobile, isMobile: mobile,
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.waitForFunction(() => !!window.warClash?.test);
    const click = (selector) => mobile ? page.locator(selector).tap() : page.locator(selector).click();
    const build = '[data-tab="build"]', alliance = '[data-tab="alliance"]';
    const strip = page.locator("#cards");
    const next = page.getByRole("button", { name: "向右捲動指揮選單" });
    const previous = page.getByRole("button", { name: "向左捲動指揮選單" });
    await click(alliance);
    await next.waitFor({ state: "visible" });
    await next[mobile ? "tap" : "click"]();
    await page.waitForFunction(() => document.querySelector("#cards").scrollLeft > 30);
    const scroll = await strip.evaluate((element) => element.scrollLeft);
    assert.equal(await previous.getAttribute("aria-disabled"), "false");
    await click(build);
    await click(alliance);
    assert.equal(await strip.evaluate((element) => element.scrollLeft), scroll);
    await previous[mobile ? "tap" : "click"]();
    await page.waitForFunction(() => document.querySelector("#cards").scrollLeft < 2);
    if (mobile) {
      const cdp = await page.context().newCDPSession(page);
      const box = await strip.boundingBox();
      const y = box.y + box.height / 2;
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart", touchPoints: [{ x: box.x + box.width - 20, y }],
      });
      for (const fraction of [0.25, 0.5, 0.75, 1]) {
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove", touchPoints: [{ x: box.x + box.width - 20 - fraction * (box.width - 40), y }],
        });
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForFunction(() => document.querySelector("#cards").scrollLeft > 25);
      await cdp.detach();
    } else {
      await strip.press("End");
      assert.equal(await next.getAttribute("aria-disabled"), "true");
      await strip.press("Home");
      assert.equal(await previous.getAttribute("aria-disabled"), "true");
      const box = await strip.boundingBox();
      await page.evaluate(() => {
        window.dockActivatedCards = 0;
        for (const card of document.querySelectorAll("#cards button")) {
          card.disabled = false;
          card.addEventListener("click", () => window.dockActivatedCards++);
        }
      });
      await page.mouse.move(box.x + box.width - 45, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + 45, box.y + box.height / 2, { steps: 6 });
      await page.mouse.up();
      assert.ok(await strip.evaluate((element) => element.scrollLeft) > 80);
      assert.equal(await page.evaluate(() => window.dockActivatedCards), 0, "拖曳不可誤觸指令");
      await strip.hover();
      await page.mouse.wheel(0, -300);
      await page.waitForFunction((limit) => document.querySelector("#cards").scrollLeft < limit, box.width - 110);
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${mobile ? "手機觸控" : "桌面滑鼠與鍵盤"}：指揮選單按頁捲動、切換分頁保留位置`);
    await page.close();
  }
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
