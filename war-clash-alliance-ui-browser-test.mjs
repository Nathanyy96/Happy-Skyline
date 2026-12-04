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
  browser = await chromium.launch({ executablePath: process.env.CHROME || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`, {
    waitUntil: "domcontentloaded", timeout: 90000,
  });
  await page.waitForFunction(() => !!window.warClash?.test);
  await page.evaluate(() => {
    const g = window.warClash;
    g.test.clear();
    g.test.joinPlayerAlliance(g.cities[0]);
  });
  await page.locator('[data-tab="alliance"]').click();
  const first = page.locator('[data-ally-action="ally-vote-gov"]');
  await first.hover();
  await first.evaluate((btn) => { btn.focus(); window.savedCard = btn; });
  const before = await first.boundingBox();
  await page.mouse.move(before.x + before.width / 2, before.y + before.height - 1);
  await page.waitForFunction(() => window.savedCard.matches(":hover"));
  await page.evaluate(() => {
    const g = window.warClash, t = g.test;
    for (let i = 0; i < 6; i++) t.joinPlayerAlliance(g.cities[0]);
  });
  assert.ok(await first.evaluate((btn) => btn === window.savedCard && btn === document.activeElement));
  assert.ok(await first.evaluate((btn) => btn.matches(":hover") && getComputedStyle(btn).transform === "none"));
  assert.deepEqual(await first.boundingBox(), before);
  await first.click();
  await page.locator('[data-start-gov="federation"]').click();
  const active = page.locator('[data-ally-action="ally-active-vote"]');
  await active.waitFor({ state:"attached" });
  await active.evaluate((btn) => { window.activeCard=btn; });
  const federation = page.locator('[data-vote-opt="federation"]');
  await federation.evaluate((btn) => { btn.focus(); window.voteButton=btn; });
  const newName = await page.evaluate(() => {
    const g=window.warClash, t=g.test;
    t.advanceVoteClock(60);
    t.joinPlayerAlliance(g.cities[1]);
    return g.cities[1].name;
  });
  assert.match(await active.textContent(), /4:00/);
  assert.ok(await active.evaluate((btn) => btn === window.activeCard));
  assert.ok(await federation.evaluate((btn) => btn === window.voteButton && btn === document.activeElement));
  assert.match(await page.locator("#alliance-vote-body").textContent(), new RegExp(newName));
  await page.locator("#av-cancel").click();
  await page.evaluate(() => {
    const g=window.warClash, t=g.test;
    t.clear();
    t.joinPlayerAlliance(g.cities[0]);
    for (const c of g.cities.slice(1, 3)) Object.assign(c, {owned:false, allianceId:undefined});
    if (!t.startPlayerVote("attack", {candidateIndices: [1, 2], playerChoice:"city_1"}))
      throw new Error("進攻表決測試未成功發起");
    t.openAllianceVoteDialog("attack");
  });
  const changing = page.locator('[data-vote-opt="city_1"]');
  const valid = page.locator('[data-vote-opt="city_2"]');
  await changing.waitFor();
  assert.equal(await changing.isEnabled(), true);
  await valid.evaluate((button) => { button.focus(); window.unchangedCandidate = button; });
  await page.evaluate(() => {
    const g=window.warClash;
    g.cities[1].allianceId = g.cities[0].allianceId;
    g.test.advanceVoteClock(1);
  });
  await changing.locator(".av-voters").getByText("你原先的票目前不計，可在截止前改投。").waitFor();
  assert.equal(await changing.isDisabled(), true);
  assert.ok(await valid.evaluate((button) => button === window.unchangedCandidate && button === document.activeElement));
  await valid.click();
  assert.match(await valid.textContent(), /1 票/);
  assert.deepEqual(errors, []);
  console.log("PASS Chromium：懸停、鍵盤焦點、進行中票卡及選票按鈕不重建；新盟城出現在當前表決。");
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
