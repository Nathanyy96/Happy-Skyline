import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

const server = createStaticServer();
let browser;
const cases = [
  { width: 844, height: 390, touch: true, landscape: true },
  { width: 780, height: 360, touch: true, landscape: true },
  { width: 1215, height: 700, touch: true, landscape: false, wider: true },
  { width: 390, height: 844, touch: true, landscape: false },
  { width: 1365, height: 900, touch: false, landscape: false },
];

async function boxInView(page, selector, width, height) {
  const b = await page.locator(selector).boundingBox();
  assert.ok(b && b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= height,
    `${selector} 不可被擠出 ${width}×${height}：${JSON.stringify(b)}`);
  assert.ok(await page.locator(selector).evaluate((el) => {
    const box = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  }), `${selector} 的中心必須能直接操作`);
  return b;
}

try {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  browser = await chromium.launch({ executablePath: process.env.CHROME || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const url = `http://127.0.0.1:${server.address().port}/`;
  for (const { width, height, touch, landscape, wider } of cases) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    page.setDefaultTimeout(20000);
    const errors = [];
    const nativeDialogs = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("dialog", (dialog) => { nativeDialogs.push(dialog.type()); void dialog.dismiss(); });
    const action = (loc) => touch ? loc.tap() : loc.click();
    const state = () => page.evaluate(() => window.warClash.getState());
    const pause = page.locator("#pause");
    const nextTick = async (before) => page.waitForFunction(
      (time) => window.warClash.getState().time > time, before, { timeout: 20000 });

    // 從普通開局進入，不用自測模式、不呼叫 setPaused。
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForFunction(() => !!window.warClash);
    assert.ok(await page.locator("#begin").isVisible());
    await action(page.locator("#begin"));
    await nextTick(0);
    const at = await boxInView(page, "#pause", width, height);
    for (const id of ["#lightingtoggle", "#speedtoggle", "#soundtoggle"]) {
      await boxInView(page, id, width, height);
    }

    if (landscape) assert.ok(at.width >= 44 && at.height >= 44);
    if (landscape || wider) {
      const strip = page.locator("header > .resources");
      const b = await strip.boundingBox();
      assert.ok(await strip.evaluate((el) => el.scrollWidth > el.clientWidth),
        "短橫向資源欄應保留可捲動的數字，而非省略項目");
      const cdp = await page.context().newCDPSession(page);
      const y = b.y + b.height / 2, x = b.x + b.width - 20;
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      for (const fraction of [.25, .5, .75, 1]) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove",
          touchPoints: [{ x: x - fraction * Math.min(300, b.width - 40), y }] });
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForFunction(() => document.querySelector("header > .resources").scrollLeft > 20);
      await cdp.detach();
      const afterSwipe = await boxInView(page, "#pause", width, height);
      assert.ok(Math.abs(afterSwipe.x - at.x) < 1, "滑動資源不能推走暫停鍵");
      assert.equal(await page.evaluate(() => window.scrollX), 0);
    }

    await action(pause);
    assert.equal(await pause.getAttribute("aria-label"), "繼續遊戲");
    const stopped = await state();
    assert.equal(stopped.paused, true);
    await page.waitForTimeout(400);
    assert.equal((await state()).time, stopped.time);
    await action(page.locator("#help"));
    assert.ok(await page.locator("#overlay").isVisible());
    assert.match(await page.locator("#begin").innerText(), /返回戰場/);
    await action(page.locator("#begin"));
    assert.ok(await page.locator("#overlay").isHidden());
    assert.equal((await state()).paused, true, "關閉指南不可解除手動暫停");
    assert.equal((await state()).time, stopped.time);

    if (landscape || wider || !touch) {
      // 指南關閉回到原入口，接著 Shift+Tab 應回到看得見的暫停鍵。
      assert.equal(await page.evaluate(() => document.activeElement.id), "help");
      await page.keyboard.press("Shift+Tab");
      assert.equal(await page.evaluate(() => document.activeElement.id), "pause");
      assert.ok(await pause.evaluate((el) => el.matches(":focus-visible")));
      await boxInView(page, "#pause", width, height);
    }
    await action(pause);
    assert.equal(await pause.getAttribute("aria-label"), "暫停遊戲");
    assert.equal((await state()).paused, false);
    await nextTick(stopped.time);
    assert.deepEqual(errors, []);
    assert.deepEqual(nativeDialogs, []);
    console.log(`PASS ${width}×${height}：暫停、指南返回保留暫停、操作後時鐘繼續${landscape || wider ? "、資源列可滑" : ""}。`);
    await page.close();
  }
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
