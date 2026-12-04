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
  browser = await chromium.launch({ executablePath: process.env.CHROME || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const url = `http://127.0.0.1:${server.address().port}/?selftest&world`;
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: mobile ? {width:390,height:844} : {width:1440,height:900}, hasTouch: mobile,
    });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(url,{waitUntil:"domcontentloaded",timeout:90000});
    await page.waitForFunction(() => !!window.warClash?.test);
    await page.evaluate(() => window.warClash.test.clear());
    if (mobile) await page.locator("#logisticstoggle").tap();
    await page.locator("#help").click();
    assert.ok(await page.locator("#help-play").isVisible());
    assert.ok(await page.locator("#help-alliance").isHidden());
    assert.match(await page.locator("#help-play").textContent(), /滿編仍可調遣既有合格部隊/);
    if (mobile) await page.locator('[data-help-section="systems"]').tap();
    else {
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement.dataset.helpSection), "systems");
      await page.keyboard.press("Enter");
    }
    assert.ok(await page.locator("#help-systems").isVisible());
    assert.match(await page.locator("#help-systems").textContent(), /撤回 10 支/);
    assert.ok(await page.locator("#help-play").isHidden());
    await page.keyboard.press("Escape");
    assert.ok(await page.locator("#overlay").isHidden());
    assert.equal(await page.evaluate(() => document.activeElement.id), "help");
    // 從聯盟分頁進入：退盟、次等票權、提案與本地議會都可直接查看。
    if (mobile) await page.locator("#logisticstoggle").tap();
    await page.locator('[data-tab="alliance"]').click();
    const guide = page.locator('[data-ally-action="ally-guide"]');
    await guide.click();
    assert.ok(await page.locator("#help-alliance").isVisible());
    const text = await page.locator("#help-alliance").textContent();
    for (const s of ["自動成立或加入你的正式聯盟","自治城各 0.5 票","反對平票就不出兵","沒有退盟費"])
      assert.ok(text.includes(s),s);
    const dimensions = await page.locator("#help-content").evaluate(el=>[el.scrollHeight,el.clientHeight]);
    assert.ok(dimensions[0] >= dimensions[1]);
    const frame = await page.locator("#overlay article").boundingBox();
    assert.ok(frame.x >= 0 && frame.y >= 0 && frame.y + frame.height <= (mobile ? 844 : 900) + 1);
    await page.locator("#begin").click();
    assert.ok(await page.locator("#overlay").isHidden());
    assert.equal(await page.evaluate(() => document.activeElement.dataset.allyAction), "ally-guide");
    if (!mobile) {
      await page.locator("#reset").click();
      assert.ok(await page.locator("#help-nav").isHidden(), "重開確認與玩法章節要分開");
      assert.match(await page.locator("#begin").textContent(),/確認重新開始/);
      await page.keyboard.press("Escape");
      await page.locator("#help").click();
      assert.match(await page.locator("#begin").textContent(),/返回戰場/);
      assert.ok(await page.locator("#help-play").isVisible());
    }
    assert.deepEqual(errors,[]);
    await page.close();
    console.log(`PASS Chromium（${mobile?"390px 手機尺寸":"桌面"}）：章節、遊戲入口、焦點與返回。`);
  }
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
