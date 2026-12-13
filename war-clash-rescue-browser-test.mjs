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
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/simulation-tests.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: "" }));
  await page.goto(`http://127.0.0.1:${server.address().port}/?selftest`, {
    waitUntil: "domcontentloaded", timeout: 90000,
  });
  await page.waitForFunction(() => !!window.warClash?.test);
  for (const [type, checkpoint, victimType] of [["troopship", "rescueToIsland", "tank"],
    ["supplyship", "rescueReturn", "tank"], ["troopship", "rescueToIsland", "recovery"]]) {
    const result = await page.evaluate(async ({ type, checkpoint, victimType }) => {
      const g = window.warClash, t = g.test;
      const { readCampaignFile } = await import("./campaign-file.js");
      const verify = (ok, message) => { if (!ok) throw Error(message); };
      t.clear();
      const muster = document.querySelector("#automuster");
      muster.checked = false;
      muster.dispatchEvent(new Event("change"));
      verify(!muster.checked, "實測直接關閉自動補兵");

      const target = g.cities[19];
      let ship = g.addUnit(type, false, t.ferryDock.x, t.ferryDock.z);
      let truck = g.addUnit("recovery", false, t.base.x, t.base.z);
      let victim = Object.assign(g.addUnit(victimType, false, target.x, target.z),
        { hp: 1, disabled: true, mode: "disabled" });
      const seen = new Set();
      let restoredStage = null;
      for (let i = 0; i < 9000 && (victim.disabled || ship.recoveryMission); i++) {
        t.simulate(1 / 30);
        seen.add(ship.ferryStage);
        const midSea = Math.hypot(ship.x - t.ferryDock.x, ship.z - t.ferryDock.z) > 30;
        if (restoredStage || ship.ferryStage !== checkpoint || !midSea) continue;
        const state = JSON.parse(t.serializedCampaign());
        t.loadCampaignState(readCampaignFile(JSON.stringify({ format: "war-clash-campaign", version: 1, campaign: state })));
        ship = g.units.find((unit) => unit.type === type && unit.recoveryMission);
        verify(ship?.ferryStage === checkpoint && ship.rescueTruck?.rescuePickup && ship.rescueVictim?.disabled &&
          ship.rescueVictim.type === victimType && ship.rescueTruck !== ship.rescueVictim,
          "存讀檔後應保留救援階段、拖車、受損載具及會合點");
        truck = ship.rescueTruck;
        victim = ship.rescueVictim;
        verify(truck.ferry === ship && truck.mode === "aboard", "拖車應保持在船上");
        if (checkpoint === "rescueReturn") verify(victim.ferry === ship && truck.tow === victim,
          "返航應保留拖車與戰車連結");
        restoredStage = ship.ferryStage;
      }
      verify(!ship.recoveryMission && !victim.disabled && victim.hp > 1,
        `拖救應完成並維修：${ship.ferryStage}/${truck.mode}/${victim.mode}`);
      return [restoredStage, seen.has("rescueWaiting"), seen.has("rescueReturn"),
        Math.hypot(victim.x - t.base.x, victim.z - t.base.z) < 40];
    }, { type, checkpoint, victimType });
    assert.deepEqual(result, [checkpoint, true, true, true]);
    console.log(`PASS ${type}：${checkpoint} 海上備份重讀後，關閉自動補兵仍能接運、原${victimType === "recovery" ? "救援車" : "戰車"}返港修復`);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
