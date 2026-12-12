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
  const [firstName, secondName] = await page.evaluate(() => {
    const g = window.warClash;
    g.test.clear();
    const [first, second] = g.cities;
    Object.assign(first,{owned:false,allianceId:null,scouted:false,stock:100,hp:first.max});
    Object.assign(second,{owned:false,allianceId:null,scouted:true,stock:500});
    g.selectCity(first.index);
    return [first.name, second.name];
  });
  const before = await page.evaluate(()=>window.warClash.getState().money);
  const prompt = [];
  page.on("dialog", async (event) => {
    prompt.push(event.message());
    if (event.message().includes("確定退出") && prompt.filter((msg)=>msg.includes("確定退出")).length === 1)
      await event.dismiss();
    else await event.accept();
  });
  const invite = page.locator("#inviteally");
  const toast = page.locator("#toast");
  const snap = () => page.evaluate(() => ({
    state:window.warClash.test.diplomacyForTest(), ally:window.warClash.cities[1].allianceId ?? null,
    money:window.warClash.getState().money,
  }));
  await invite.click();
  assert.deepEqual(prompt, [], "送出申請不開啟瀏覽器確認");
  assert.ok((await toast.textContent()).includes(firstName));
  assert.match(await invite.textContent(), /待回覆/);
  const pending = await snap();
  assert.equal(pending.ally,null);
  assert.equal(pending.money,before);
  assert.equal(pending.state.application?.city,0);
  await page.evaluate(()=>window.warClash.test.advanceDiplomacyClockForTest(12.5));
  assert.ok((await toast.textContent()).includes(firstName));
  assert.match(await toast.textContent(), /未接受/);
  assert.match(await invite.textContent(), /本城申請冷卻中/);
  await page.evaluate(()=>window.warClash.selectCity(1));
  assert.match(await invite.textContent(), /申請結盟/);
  await invite.click();
  assert.ok((await toast.textContent()).includes(secondName));
  assert.equal((await snap()).state.application?.city,1);
  assert.equal((await snap()).money,before);
  assert.deepEqual(prompt, [], "第二座城市同樣不開確認");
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
  await page.evaluate(() => {
    const g = window.warClash;
    g.test.clear();
    const city = g.cities[1];
    Object.assign(city, {owned:false,allianceId:null,scouted:true,stock:500});
    g.test.stageAllianceOfferForTest(city.index);
    g.selectCity(city.index);
  });
  const offer = page.locator("#allianceoffer");
  assert.match(await offer.textContent(), /接受結盟邀請（\$\d+）/);
  await offer.click();
  assert.notEqual((await snap()).ally,null);
  assert.equal(prompt.length,2,"只有兩次退盟確認，接受邀請不再另外確認");
  assert.deepEqual(errors, []);
  console.log(`PASS Chromium：${firstName} 拒絕不阻擋 ${secondName}；申請無彈窗，退盟確認與冷卻仍正常。`);
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
