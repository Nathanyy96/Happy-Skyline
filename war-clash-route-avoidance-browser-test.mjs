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
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !!window.warClash?.test);
  const result = await page.evaluate(() => {
    const { cities, test } = window.warClash;
    const obstacle = cities[0];
    const from = { x: obstacle.x - 85, z: obstacle.z };
    const beyond = { x: obstacle.x + 85, z: obstacle.z };
    obstacle.owned = true;
    const player = { ...from, type: "jet", mode: "attack", target: 1, enemy: false };
    const playerDetour = test.avoidanceWaypointForTest(player, beyond.x, beyond.z);
    const playerTracksCity = player.cityAvoidance.hazards.some((p) => p.x === obstacle.x && p.z === obstacle.z);
    const ai = { ...from, type: "jet", mode: "rivalAttack", target: 1, enemy: true };
    obstacle.owned = false;
    cities[3].allianceId = obstacle.allianceId = 3;
    ai.guardCity = 3;
    const aiDetour = test.avoidanceWaypointForTest(ai, beyond.x, beyond.z);
    const aiTracksCity = ai.cityAvoidance.hazards.some((p) => p.x === obstacle.x && p.z === obstacle.z);
    const authorised = { ...player, target: obstacle.index, cityAvoidance: null };
    test.avoidanceWaypointForTest(authorised, obstacle.x, obstacle.z);
    const targetExempt = !authorised.cityAvoidance.hazards.some((p) => p.x === obstacle.x && p.z === obstacle.z);
    let landDetour = false;
    for (const other of cities) {
      for (let i = 0; i < 6; i++) {
        const dx = Math.cos(i * Math.PI / 6) * 45, dz = Math.sin(i * Math.PI / 6) * 45;
        const origin = { x: other.x - dx, z: other.z - dz };
        const goal = { x: other.x + dx, z: other.z + dz };
        if (!test.landAt(origin.x, origin.z) || !test.landAt(goal.x, goal.z)) continue;
        const vehicle = { ...origin, type: "tank", mode: "attack", enemy: false, target: null };
        const detour = test.avoidanceWaypointForTest(vehicle, goal.x, goal.z);
        if (detour && vehicle.cityAvoidance.hazards.some((p) => p.x === other.x && p.z === other.z)) {
          landDetour = test.landAt(detour.x, detour.z);
          if (landDetour) break;
        }
      }
      if (landDetour) break;
    }

    // 把一個港口對照組放在開闊水域，單獨驗證艦艇繞行與正式泊位例外。
    const reference = { x: test.mapBounds.minX + 230, z: test.mapBounds.minZ + 30 };
    obstacle.harborOutpost = { berth: reference, post: obstacle.harborOutpost.post };
    const start = { x: reference.x - 55, z: reference.z };
    const end = { x: reference.x + 55, z: reference.z };
    const ship = { ...start, type: "destroyer", mode: "ferry", ferryStage: "outbound", target: 1 };
    let minimum = Infinity;
    for (let i = 0; i < 240; i++) {
      const point = test.navalWaypointForTest(ship, end);
      if (!point) break;
      const d = Math.hypot(ship.x - point.x, ship.z - point.z);
      if (d < 0.01) break;
      const step = Math.min(0.8, d);
      ship.x += (point.x - ship.x) / d * step;
      ship.z += (point.z - ship.z) / d * step;
      minimum = Math.min(minimum, Math.hypot(ship.x - reference.x, ship.z - reference.z));
    }
    const docking = { ...start, type: "destroyer", mode: "guard", target: null };
    const dockPoint = test.navalWaypointForTest(docking, reference);
    return {
      playerDetour: !!playerDetour, aiDetour: !!aiDetour, playerTracksCity, aiTracksCity, targetExempt, landDetour,
      seaClearance: minimum, seaArrived: Math.hypot(ship.x - end.x, ship.z - end.z) < 2,
      canDock: dockPoint?.x === reference.x && dockPoint?.z === reference.z,
    };
  });
  assert.equal(result.playerDetour && result.aiDetour && result.playerTracksCity && result.aiTracksCity, true, JSON.stringify(result));
  assert.equal(result.targetExempt && result.landDetour, true);
  assert.ok(result.seaArrived && result.seaClearance >= 15 && result.canDock, JSON.stringify(result));
  assert.deepEqual(errors, []);
  console.log("PASS 玩家與 AI 皆繞過無關盟城警戒圈；船避開非目標港口且仍可駛抵與正式靠泊。");
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
