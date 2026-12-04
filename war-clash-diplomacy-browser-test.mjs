import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

const server = createStaticServer();
await new Promise((resolve, reject) => {server.once("error", reject); server.listen(0, "127.0.0.1", resolve);});
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME || undefined,
    args:["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport:{width:1320,height:860} });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`, {waitUntil:"domcontentloaded",timeout:90000});
  await page.waitForFunction(() => !!window.warClash?.test);
  const name = await page.evaluate(() => {
    const g = window.warClash;
    g.test.clear();
    const city = g.cities[0];
    Object.assign(city,{owned:false,allianceId:undefined,scouted:true,stock:500});
    g.selectCity(city.index);
    return city.name;
  });
  const before = await page.evaluate(()=>window.warClash.getState().money);
  const prompt = [];
  page.on("dialog", async (event) => {
    prompt.push(event.message());
    if (event.message().includes("確定退出") && prompt.filter((msg)=>msg.includes("確定退出")).length === 1)
      await event.dismiss();
    else await event.accept();
  });
  await page.locator("#inviteally").click();
  assert.match(prompt[0], /支付/);
  const snap = () => page.evaluate(() => ({
    state:window.warClash.test.diplomacyForTest(), ally:window.warClash.cities[0].allianceId ?? null,
    money:window.warClash.getState().money,
  }));
  const pending = await snap();
  assert.equal(pending.ally,null);
  assert.equal(pending.money,before);
  assert.ok(pending.state.application);
  await page.evaluate(()=>window.warClash.test.advanceDiplomacyClockForTest(12.5));
  const joined = await snap();
  assert.notEqual(joined.ally,null);
  assert.ok(joined.money < before);
  await page.locator('[data-tab="alliance"]').click();
  const leave = page.locator('[data-ally-action="ally-leave"]');
  await leave.click();
  assert.equal((await snap()).state.exitAt,undefined,"取消確認不退出");
  await leave.click();
  assert.ok((await snap()).state.exitAt);
  assert.match(await leave.textContent(), /撤離中/);
  await page.evaluate(()=>window.warClash.test.advanceDiplomacyClockForTest(30));
  const departed = await snap();
  assert.equal(departed.money, joined.money);
  assert.ok(departed.state.rejoinUntil);
  assert.match(await leave.textContent(), /入盟冷卻/);
  assert.deepEqual(errors, []);
  console.log(`PASS Chromium：向 ${name} 申請入盟、等候、確認/取消退盟、撤離與入盟冷卻。`);
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
