import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

const server = createStaticServer();
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ["--disable-dev-shm-usage", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  for (const width of [1365, 390]) {
    const touch = width === 390;
    const page = await browser.newPage({ viewport: { width, height: touch ? 844 : 900 }, hasTouch: touch, isMobile: touch });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const action = async (selector) => {
      const control = page.locator(selector);
      await control.waitFor({ state: "visible" });
      await control.scrollIntoViewIfNeeded();
      const { x, y, width: w, height: h } = await control.boundingBox();
      const point = [x + w / 2, y + h / 2];
      assert.ok(await page.evaluate(({ selector, point }) =>
        Boolean(document.elementFromPoint(...point)?.closest(selector)), { selector, point }), selector);
      if (touch) await page.touchscreen.tap(...point);
      else await page.mouse.click(...point);
    };
    const toast = page.locator("#toast");
    const getToast = () => toast.evaluate(el => [el.textContent, el.style.opacity]);
    const mapTap = async (x, y) => {
      assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, [x, y]), "CANVAS");
      await page.touchscreen.tap(x, y);
    };
    const confirm = page.locator("#confirmbuild");
    const cancel = page.locator("#cancel");
    const power = "[data-item=power]";
    const refinery = "[data-item=refinery]";
    const counts = () => page.locator("[data-building-count=power],[data-building-count=refinery]").allTextContents();
    const state = () => page.locator("#state").textContent();
    const url = `http://127.0.0.1:${server.address().port}/`;
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await action("#begin");
    await action("#pause");
    assert.equal(await state(), "作戰已暫停");
    const before = await page.locator("#money").textContent();
    const buildingsBefore = await counts();

    await action(power);
    if (touch) {
      await mapTap(181, 426);
      assert.equal(await confirm.isVisible(), true);
      assert.equal(await confirm.isDisabled(), true);
      assert.match((await getToast())[0], /此處已有建築/);
      await action(refinery);
      assert.equal(await confirm.isVisible(), false);
      assert.match((await getToast())[0], /點選基地/);
      await mapTap(181, 426);
      assert.equal(await confirm.isDisabled(), true);
      await action("#cancel");
      assert.deepEqual(await getToast(), ["", "0"], "取消時隱藏無效工地提示");
      await action(power);
      await action("#homeview");
      await mapTap(215, 454);
      assert.equal(await confirm.isVisible(), true);
      assert.equal(await confirm.isEnabled(), true);
      assert.match((await getToast())[0], /已選定空地/);
      await action("#cancel");
      assert.deepEqual(await getToast(), ["", "0"], "取消時隱藏有效工地提示");
    } else {
      await page.mouse.move(710, 464);
      assert.match(await page.locator("#dockhint").textContent(), /可建造/);
      await page.keyboard.press("Escape");
      assert.deepEqual(await getToast(), ["", "0"], "Esc 清理桌面建造預覽");
      await action(power);
      await action("#focusharbor");
      const unrelated = await getToast();
      assert.match(unrelated[0], /專屬港口/);
      await action("#cancel");
      assert.deepEqual(await getToast(), unrelated, "取消不得清掉之後的港口通知");
    }
    assert.equal(await cancel.isVisible(), false);
    assert.equal(await confirm.isVisible(), false);
    assert.equal(await page.locator("#money").textContent(), before);
    assert.deepEqual(await counts(), buildingsBefore);
    await action("#pause");
    assert.equal(await state(), "作戰進行中");
    await action(power);
    assert.match((await getToast())[0], /點選基地/);
    await action("#cancel");
    assert.doesNotMatch((await getToast())[0], /點選基地|已選定空地|此處已有建築/);
    assert.equal(await cancel.isVisible(), false);
    assert.deepEqual(await counts(), buildingsBefore);
    assert.deepEqual(errors, []);
    console.log(`PASS ${width} 實際操作：暫停及 1× 的建造預覽、取消、不改動既有建築數`);
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
