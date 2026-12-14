// 操作遊戲內存檔入口，只開啟檔案選擇器，不載入存檔。
import assert from 'node:assert/strict';
import { createStaticServer } from './dist/war-clash/server.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const server = createStaticServer();
await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolve);
});
let browser;
try {
  browser = await chromium.launch({
    ...(process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {}),
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  });
  for (const [width, height] of [[320, 900], [375, 667], [390, 900], [1440, 900]]) {
    const touch = width < 500;
    const page = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const go = id => touch ? page.tap(id) : page.click(id);
    await page.goto('http://127.0.0.1:' + server.address().port + '/');
    await go('#begin');
    if (await page.getAttribute('#pause','aria-label') === '暫停遊戲') await go('#pause');
    const hit = id => page.locator(id).evaluate(el => {
      const box = el.getBoundingClientRect();
      const actual = document.elementFromPoint(box.x + box.width * .5, box.y + box.height * .5);
      return !!actual && el.contains(actual);
    });
    const expanded = () => page.getAttribute('#targettoggle', 'aria-expanded');
    assert.equal(await expanded(), 'true', width + '：戰術欄必須展開');
    if (touch) {
      await page.locator("#logisticstoggle").scrollIntoViewIfNeeded();
      assert.equal(await hit('#logisticstoggle'), true, width + '：基地／存檔被遮擋');
      await go('#logisticstoggle');
      await go('#logisticstoggle');
      assert.equal(await page.getAttribute('#logisticstoggle','aria-expanded'), 'false');
      await go('#logisticstoggle');
    }
    const restore = page.locator('#importcampaign');
    await restore.scrollIntoViewIfNeeded();
    assert.equal(await hit('#importcampaign'), true, width + '：還原備份被遮擋');
    const attack = page.locator('#attack');
    await attack.scrollIntoViewIfNeeded();
    await attack.click({ trial: true });
    assert.equal(await hit('#attack'), true, width + '：戰術動作不可因修復被遮擋');
    await page.locator('#exportcampaign').focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'importcampaign');
    await restore.scrollIntoViewIfNeeded();
    await Promise.all([page.waitForEvent('filechooser', { timeout: 10000 }), go('#importcampaign')]);
    assert.equal(await expanded(), 'true', width + '：存檔操作不應自動收起戰術欄');
    assert.deepEqual(errors, [], width + '：網頁錯誤');
    console.log(JSON.stringify({ width, height, touch, chooser: true, tacticalStillExpanded: true, keyboard: true, attackReachedWithoutClick: true }));
    await page.close();
  }
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
