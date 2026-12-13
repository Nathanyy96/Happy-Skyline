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
  browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({viewport:{width:1440,height:900},hasTouch:true});
  const errors = [], dialogs = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", async dialog => { dialogs.push(dialog.message()); await dialog.dismiss(); });
  const url = `http://127.0.0.1:${server.address().port}/?selftest&world`;
  await page.goto(url,{waitUntil:"domcontentloaded",timeout:90000});
  await page.waitForFunction(() => !!window.warClash?.test);
  const fixture = await page.evaluate(() => {
    const g = window.warClash;
    g.test.clear();
    const [sponsor, member, late, junior] = g.cities;
    const alliance = sponsor.index;
    for (const city of [sponsor, member])
      Object.assign(city, {owned:false, allianceId:alliance, stock:500});
    Object.assign(late, {owned:false, allianceId:null, stock:500});
    Object.assign(junior, {owned:true, autonomous:true, outpost:false, uprising:false, abandoned:false});
    const election = g.test.stageLeaderElectionForTest(alliance,sponsor.index);
    election.votes[member.index] = String(sponsor.index);
    g.test.advanceAllianceVoteClockForTest(60);
    g.test.stageAllianceOfferForTest(sponsor.index);
    g.selectCity(sponsor.index);
    return {alliance, deadline:election.deadline, patient:late.index, junior:junior.index,
      existed:election.options.some(option=>option.id==="player")};
  });
  assert.equal(fixture.existed,false);
  await page.locator("#allianceoffer").click();
  await page.locator('[data-tab="alliance"]').click();
  const breakdown = /基礎 \d+|可用兵力 \+|治理 \+|備戰 \+|奪城 \+|協防 \+|未援 −/;
  const summary = page.locator("#alliance-prestige");
  assert.match(await summary.textContent(), /^威望 \d+$/);
  await page.locator('[data-ally-action="ally-guide"]').click();
  const rules = page.locator("#help-alliance");
  assert.equal(await rules.isVisible(), true);
  assert.match(await rules.textContent(), /可用常規部隊每 3 支/);
  assert.match(await rules.textContent(), /不改變票數或已投選票/);
  await page.locator('#closehelp').click();
  await page.locator('[data-ally-action="ally-active-vote"]').click();
  const vote = page.locator("#alliance-vote-dialog");
  const candidate = vote.locator('[data-vote-opt="player"]');
  assert.match(await vote.locator("h2").textContent(), /首領選舉/);
  assert.match(await candidate.textContent(), /（玩家 · 威望 \d+）/);
  assert.doesNotMatch(await vote.textContent(), breakdown);
  assert.equal(await vote.locator(`[data-vote-opt="${fixture.junior}"]`).count(),0,"自治城不可參選");
  const before = await page.locator("#alliance-vote-subtitle").textContent();
  await candidate.click();
  assert.match(await candidate.textContent(), /✅/);
  assert.match(await candidate.textContent(), /1 票/);
  await page.evaluate((late) => window.warClash.test.joinPlayerAlliance(window.warClash.cities[late]),fixture.patient);
  await vote.locator(`[data-vote-opt="${fixture.patient}"]`).waitFor();
  assert.match(await candidate.textContent(), /✅/,"候選名單更新不能抹掉已投票");
  assert.equal(await page.locator("#alliance-vote-subtitle").textContent(),before);
  await page.setViewportSize({width:390,height:844});
  await vote.locator('[data-vote-opt="abstain"]').tap();
  await candidate.tap();
  assert.match(await candidate.textContent(),/✅/);
  const saved = await page.evaluate(() => JSON.parse(window.warClash.test.serializedCampaign()).activeAllianceVotes);
  const record = saved.find((vote) => vote.allianceId===fixture.alliance);
  assert.equal(record.deadline,fixture.deadline);
  assert.equal(record.votes.player,"player");
  assert.ok(record.leaderCandidateIds.includes("player"));
  await page.evaluate(() => window.warClash.test.advanceAllianceVoteClockForTest(241));
  assert.equal(await vote.isVisible(),false);
  await page.evaluate(() => window.warClash.test.advanceAllianceVoteClockForTest(361));
  await page.locator('[data-ally-action="ally-vote-leader"]').tap();
  const draft = vote.locator('[data-start-leader="player"]');
  await draft.waitFor();
  assert.doesNotMatch(await vote.textContent(), breakdown);
  await draft.tap();
  assert.match(await candidate.textContent(),/✅/,"入盟後發起新選舉也能推舉自己的主城");
  assert.deepEqual(dialogs,[]);
  assert.deepEqual(errors,[]);
  console.log("PASS Chromium 桌機與 390 px：受邀加入進行中的首領選舉、推舉主城、候選名單即時更新、保留截止與選票，再發起新選舉。");
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
