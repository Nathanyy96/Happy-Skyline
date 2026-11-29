import * as THREE from "./vendor/three.module.js";
const g = window.warClash,
  t = g.test,
  results = [];
const panel = document.createElement("section");
panel.id = "testresults";
panel.style.cssText =
  "position:fixed;inset:20px;z-index:1000;background:#102229f5;padding:24px;overflow:auto;color:#edf5db;font:14px monospace";
document.body.append(panel);
function draw() {
  panel.innerHTML =
    "<h1>War Clash 模擬回歸測試</h1>" +
    results
      .map(
        (r) =>
          '<p style="color:' +
          (r.ok ? "#c4e28b" : "#ffa889") +
          '">' +
          (r.ok ? "PASS " : "FAIL ") +
          r.name +
          (r.error ? " — " + r.error : "") +
          "</p>",
      )
      .join("");
}
function assert(v, m) {
  if (!v) throw Error(m);
}
function step(seconds) {
  for (let i = 0; i < Math.ceil(seconds * 30); i++) t.simulate(1 / 30);
}
async function test(name, fn) {
  try {
    t.clear();
    await fn();
    results.push({ name, ok: true });
  } catch (e) {
    results.push({ name, ok: false, error: e.message });
  }
  draw();
  await new Promise((r) => setTimeout(r, 0));
}
await test("招募補充預備役，部隊先訓練再部署", () => {
  t.addBuilding("camp", t.base.x + 10, t.base.z);
  document.querySelector("#recruit").click();
  step(18.1);
  assert(t.saveState().recruits === 18, "six recruits trained");
  document.querySelector("#quickarmy").click();
  assert(t.saveState().recruits === 14 && t.saveState().training === 4, "personnel reserved");
  assert(g.units.length === 0, "no instant troops");
  const trainingStatus = document.querySelector("#traininginfo");
  assert(!trainingStatus.hidden && trainingStatus.textContent.includes("訓練 4"),
    "training progress is shown in the logistics panel");
  step(12.1);
  assert(g.units.length === 1 && t.saveState().training === 3, "first unit deployed after training");
});
await test("招募遇到營區損毀或缺電時，保留進度並可續招募", () => {
  const camp = t.addBuilding("camp", t.base.x + 10, t.base.z);
  const recruit = document.querySelector("#recruit");
  recruit.click();
  step(6);
  camp.hp = 0;
  step(1);
  const remaining = t.saveState().recruits;
  step(20);
  assert(t.saveState().recruits === remaining, "missing camp pauses the pending batch");
  assert(recruit.textContent.includes("重建訓練營"), "rebuild action is visible");
  recruit.click();
  assert(g.buildings.some((building) => building.type === "camp"), "recruit button rebuilds the camp");
  const loads = Array.from({ length: 3 }, (_, i) =>
    t.addBuilding("airfield", t.base.x + 20, t.base.z + 18 * i));
  step(15);
  assert(t.saveState().recruits === remaining, "power shortage pauses the same batch");
  loads.forEach((building) => { building.hp = 0; });
  step(13);
  assert(t.saveState().recruits === remaining + 6, "only the remainder of the pending batch runs");
  step(20);
  assert(t.saveState().recruits === remaining + 6, "rebuild did not enqueue a second batch");
});
await test("可直接訓練步兵並從地圖拆除設施", () => {
  const camp = t.addBuilding("camp", t.base.x + 15, t.base.z);
  const button = [...document.querySelectorAll(".quicktools button")]
    .find((item) => item.textContent === "訓練步兵 $90");
  button.click();
  step(12.1);
  assert(g.units.some((unit) => unit.type === "infantry"), "training deploys a physical infantry unit");
  document.querySelector("#demolish").click();
  const point = t.screenAt(camp.x, camp.z);
  const pick = () =>
    g.renderer.domElement.dispatchEvent(new PointerEvent("pointerup", {
      pointerType: "mouse", clientX: point.x, clientY: point.y,
    }));
  try {
    pick();
    assert(document.querySelector("#demolish-dialog").open &&
      document.querySelector("#demolish-title").textContent.includes("步兵訓練營"),
      "the dialog names the selected facility");
    assert(document.querySelector("#demolish-effects").textContent.includes("5 / 60 → 0 / 60"),
      "the dialog previews the change in power use");
    document.querySelector("#keep-facility").click();
    assert(g.buildings.includes(camp), "cancel keeps the selected facility");
    pick();
    document.querySelector("#confirm-demolish").click();
    assert(!g.buildings.includes(camp), "the selected camp is demolished after confirmation");
  } finally {
    document.querySelector("#demolish-dialog").close();
    document.querySelector("#cancel").click();
  }
});
await test("自動招募與陸海空訓練持續到預備役及部隊滿編", () => {
  t.setAutoMuster(true);
  t.resources({ recruits: 0, money: 70000 });
  for (let i = 0; i < 26 && (g.units.length < 56 || t.saveState().recruits < 60); i++)
    step(36);
  assert(g.units.length === 56, `fills the entire force (${g.units.length})`);
  assert(t.saveState().recruits === 60, "refills sixty reservists");
  for (const type of ["infantry", "tank", "attackheli", "interceptor", "landing", "carrier", "recovery"])
    assert(g.units.some((unit) => unit.type === type), `automatically produces ${type}`);
  assert(g.buildings.some((building) => building.type === "camp"), "recruiting camp is built");
  g.units[0].dead = true;
  step(15);
  assert(g.units.length === 56, "replaces a lost unit");
});
await test("裝甲救援車會自動出廠並接手失能載具", () => {
  t.setAutoMuster(true);
  const tank = g.addUnit("tank", false, t.base.x + 20, t.base.z);
  Object.assign(tank, { hp: 1, disabled: true, mode: "disabled" });
  assert(tank.disabled, "the tank is immobilized");
  step(13);
  const recovery = g.units.find((unit) => unit.type === "recovery");
  assert(recovery && g.buildings.some((building) => building.type === "repair"),
    "the game builds the repair center and deploys a recovery vehicle");
  step(2);
  assert(recovery.tow === tank || !tank.disabled, "the vehicle automatically takes the rescue assignment");
});
await test("裝甲救援車平時減傷，接手救援時進一步抗打擊", () => {
  const recovery = g.addUnit("recovery");
  const tank = g.addUnit("tank");
  t.damageUnit(recovery, 100);
  assert(recovery.hp === recovery.max - 25, "armored vehicle takes 25% damage when idle");
  recovery.tow = tank;
  t.damageUnit(recovery, 100);
  assert(recovery.hp === recovery.max - 35, "takes just 10% damage on an active rescue");
  t.damageUnit(tank, 30);
  assert(tank.hp === tank.max - 30, "ordinary armor keeps its existing damage");
});
await test("只按開戰也會自動從零招募、訓練和集結陸軍", () => {
  t.resources({ recruits: 0, money: 5000 });
  t.selectCity(0);
  document.querySelector("#attack").click();
  step(1);
  assert(t.saveState().recruitTimer > 0, "attack orders start recruitment");
  assert(document.querySelector("#attackhint").textContent.includes("招募"), "pending reason is visible");
  for (let i = 0; i < 60 && !g.units.some((unit) => unit.mode === "attack"); i++) step(1);
  assert(g.units.filter((unit) => unit.mode === "attack" && unit.target === 0).length >= 3,
    "the original order dispatches physical units when training finishes");
});
await test("跨海開戰會自動生產登陸艇與陸軍，並執行海運", () => {
  const destination = 20;
  g.cities[destination].owned = false;
  t.selectCity(destination);
  document.querySelector("#attack").click();
  for (let i = 0; i < 70 && !g.units.some((unit) => unit.ferryStage); i++) step(1);
  const ferry = g.units.find((unit) => unit.type === "landing");
  assert(g.buildings.some((building) => building.type === "port"), "port built automatically");
  assert(ferry?.ferryDestination === destination, "new ship assigned without another click");
  assert(g.units.filter((unit) => unit.ferry === ferry).length === 3, "three actual units board");
});
await test("兵工廠被摧毀時保留訓練進度，重建後續訓", () => {
  const factory = t.addBuilding("factory", t.base.x + 10, t.base.z);
  document.querySelector('[data-tab="units"]').click();
  try {
    document.querySelector('#cards [data-item="tank"]').click();
    assert(t.saveState().training === 1, "tank order accepted");
    step(4);
    factory.hp = 0;
    step(15);
    assert(g.units.length === 0 && t.saveState().training === 1, "order paused");
    t.addBuilding("factory", t.base.x + 10, t.base.z);
    step(8.1);
    assert(g.units.length === 1 && g.units[0].type === "tank", "remaining time completed");
    assert(t.saveState().recruits === 11, "personnel charged once");
  } finally {
    document.querySelector('[data-tab="build"]').click();
  }
});
await test("敵方攻勢結束後啟動九十秒整補期", () => {
  const city = g.cities[0];
  const guards = ["tank", "infantry"].map((type) => Object.assign(
    g.addUnit(type, true, city.x, city.z), { mode: "guard", guardCity: 0 },
  ));
  const raider = g.addUnit("tank", true, t.base.x + 120, t.base.z);
  raider.mode = "raidRetreat";
  t.setRaidsAllowed(true);
  // The ordinary cooldown has elapsed, so only the active raid or recovery can prevent a spawn.
  t.setLastRaidTime(t.saveState().time - 100);
  step(0.1);
  assert(guards.every((unit) => unit.mode === "guard"), "no overlapping wave");
  const damaged = g.cities[1];
  damaged.hp = damaged.max / 2;
  const hq = g.buildings.find((building) => building.type === "hq");
  hq.hp = hq.max / 2;
  raider.dead = true;
  step(0.1);
  assert(t.saveState().recoveryUntil - t.saveState().time > 89, "recovery starts after last raider");
  step(1);
  assert(damaged.label.classList.contains("recovering"), "map identifies the recovering city");
  assert(document.querySelector('#targetcity option[value="1"]').textContent.includes("整補中"),
    "city picker identifies the recovering city");
  assert(hq.hp > hq.max / 2 && hq.hp < hq.max, "HQ repairs gradually");
  step(88);
  assert(guards.every((unit) => unit.mode === "guard"), "no new raid during recovery");
  assert(damaged.hp === damaged.max, "owned city restores its integrity");
  assert(hq.hp === hq.max, "HQ repairs to its maximum durability");
  assert(!damaged.label.classList.contains("recovering"), "repair marker clears at full integrity");
  step(1.1);
  assert(guards.every((unit) => unit.mode === "raid"), "garrison sorties resume after recovery");
});
await test("有守軍與物資時，基地和城鎮可以邊打邊修", () => {
  const hq = g.buildings.find((building) => building.type === "hq");
  const town = g.cities[1];
  hq.hp = hq.max / 2;
  town.hp = town.max / 2;
  const raider = g.addUnit("tank", true, hq.x + 125, hq.z);
  raider.mode = "raidRetreat";
  step(1);
  assert(hq.hp === hq.max / 2 && town.hp === town.max / 2, "unattended sites do not repair");
  g.addUnit("infantry", false, hq.x + 3, hq.z);
  g.addUnit("tank", false, town.x, town.z);
  const stock = t.saveState().supplyStock;
  step(3);
  assert(hq.hp > hq.max / 2 && town.hp > town.max / 2 && t.saveState().supplyStock < stock,
    "both sites repair slowly during an active raid and consume stock");
  assert(hq.hp < hq.max * 0.53 && t.saveState().recoveryUntil <= t.saveState().time,
    "repair was limited and no recovery phase was required");
});
await test("玩家可提前解除整補保護", () => {
  const raider = g.addUnit("tank", true, t.base.x + 30, t.base.z);
  raider.mode = "raidRetreat";
  step(0.2);
  raider.dead = true;
  step(0.5);
  const action = document.querySelector("#endrecovery");
  assert(!action.hidden && t.saveState().recoveryUntil > t.saveState().time, "recovery can be ended");
  action.click();
  assert(action.hidden && t.saveState().recoveryUntil <= t.saveState().time, "protection ends immediately");
  assert(!document.querySelector("#allowraids").checked, "ending recovery does not turn raids on");
});
await test("安定措施改善治理，叛軍擊敗駐軍後城市獨立", () => {
  const city = g.cities[1];
  city.stability = 10;
  t.selectCity(1);
  const money = t.saveState().money;
  document.querySelector("#stabilizecity").click();
  assert(city.stability === 45 && t.saveState().money === money - 180, "city services improve stability");
  const depot = t.addBuilding("supply", city.x + 17, city.z);
  step(2);
  assert(city.stability > 45, "a powered local depot improves stability over time");
  depot.hp = 0;
  step(1);
  city.stability = 0;
  const guard = g.addUnit("infantry", false, city.x + 3, city.z);
  Object.assign(guard, { guardCity: 1, mode: "guard", hp: 1, cooldown: 60 });
  step(0.1);
  assert(city.uprising && city.owned && g.units.some((unit) => unit.mode === "uprising"),
    "unrest spawns real units without instantly changing ownership");
  step(15);
  assert(guard.dead && !city.owned && !city.uprising &&
    g.units.some((unit) => unit.enemy && unit.guardCity === 1),
    "rebels take the center only after defeating local defenders");
  t.addBuilding("radar", city.x + 6, city.z);
  step(0.2);
  assert(!city.scouted && !city.defMesh.visible, "rebellion clears intelligence despite nearby passive radar");
  t.selectCity(1);
  document.querySelector("#scout").click();
  step(4.2);
  assert(city.scouted && !city.requiresRescout, "an explicit scouting mission restores current intelligence");
});
await test("敵城的預備隊平時不渲染，遇戰時出勤並在戰後保留傷勢回營", () => {
  const city = g.cities[0];
  t.seedCityReserve(0);
  const initial = city.reserveRoster.length;
  assert(initial >= 25 && initial <= 50, "the city has a full strategic roster");
  step(2);
  assert(g.units.length === 0 && city.reserveRoster.length === initial, "peace does not create physical reserve units");
  const intruder = g.addUnit("tank", false, city.x - 50, city.z);
  Object.assign(intruder, { mode: "attack", target: 0 });
  step(2);
  const active = g.units.filter((unit) => unit.reserveCity === 0);
  assert(active.length > 0 && active.length < initial && city.reserveRoster.length + active.length === initial,
    "only a wave deploys and each live unit is deducted from reserves");
  active[0].hp = active[0].max * 0.5;
  intruder.mode = "idle";
  intruder.target = null;
  step(3);
  assert(!g.units.some((unit) => unit.reserveCity === 0) && city.reserveRoster.length === initial &&
    city.reserveRoster.some((entry) => Array.isArray(entry) && entry[0] === active[0].type),
    "returning reservists stay off the map and their condition is preserved");
});
await test("據點降低叛變風險、增加編制，並可調用本地兵員", () => {
  const city = g.cities[1];
  city.stability = 40;
  t.selectCity(1);
  document.querySelector("#outpost").click();
  assert(city.outpost && city.stability === 60 && document.querySelector("#army").textContent.endsWith("/ 58"),
    "outpost raises command capacity and stability");
  const before = t.saveState().recruits;
  document.querySelector("#localrecruits").click();
  assert(t.saveState().recruits === before + 6 && document.querySelector("#localrecruits").disabled,
    "local personnel become reserves with a cooldown");
});
await test("玩家可邀請結盟、阻止盟友互攻並退出聯盟", () => {
  const city = g.cities[0];
  t.selectCity(0);
  document.querySelector("#inviteally").click();
  assert(document.querySelector("#attack").disabled && document.querySelector("#suppress").disabled &&
    document.querySelector("#targetdesc").textContent.includes("玩家盟友"), "allied attacks are disabled");
  const guard = Object.assign(g.addUnit("tank", true, city.x, city.z), { mode: "guard", guardCity: 0 });
  const player = g.addUnit("tank", false, city.x + 4, city.z);
  step(2);
  assert(player.hp === player.max && guard.hp === guard.max, "allied units do not fire on one another");
  document.querySelector("#leavealliance").click();
  assert(!document.querySelector("#attack").disabled, "leaving restores the attack control");
});
await test("結盟城市會出兵保護正在遭襲的玩家領地", () => {
  t.selectCity(0);
  document.querySelector("#inviteally").click();
  const target = g.cities[1];
  g.cities[2].owned = false;
  const guards = [0, 1, 2].map((i) => Object.assign(
    g.addUnit("tank", true, target.x + 1, target.z + i), { mode: "guard", guardCity: 0, cooldown: 0 }));
  const raiders = [0, 1].map((i) => Object.assign(
    g.addUnit("tank", true, target.x - 5, target.z + i), { mode: "raid", target: 1, guardCity: 2, raidGroup: 99 }));
  t.setRaidsAllowed(true);
  t.setLastRaidTime(t.saveState().time);
  t.setAllianceCheckDelay(0);
  step(1);
  assert(guards.some((unit) => unit.mode === "alliedSupport" && unit.target === 1) &&
    raiders.some((unit) => unit.hp < unit.max),
    `player coalition: ${guards.map((unit) => [unit.mode, unit.target])}, raiders: ${raiders.map((unit) => [unit.mode, unit.hp])}`);
});
await test("玩家可拒絕或接受電腦城市送來的結盟邀請", () => {
  const city = g.cities[0];
  Object.assign(city, { allianceId: 0, allianceChangedAt: Infinity });
  t.selectCity(0);
  step(100);
  assert(!document.querySelector("#rejectalliance").hidden, "the incoming alliance displays both choices");
  document.querySelector("#rejectalliance").click();
  assert(document.querySelector("#allianceoffer").hidden && !document.querySelector("#attack").disabled,
    "rejection does not change military access");
  step(130);
  assert(!document.querySelector("#allianceoffer").hidden, "a later invitation can still arrive");
  document.querySelector("#allianceoffer").click();
  assert(document.querySelector("#attack").disabled, "accepting activates the pact");
});
await test("鄰近城市會結盟，並派現有駐軍支援盟友", () => {
  const first = g.cities[0];
  const second = g.cities[1];
  second.owned = false;
  const guards = ["tank", "infantry", "apc"].map((type) =>
    Object.assign(g.addUnit(type, true, second.x, second.z + 4), { mode: "guard", guardCity: 1 }));
  step(45.1);
  assert(first.allianceId != null && first.allianceId === second.allianceId,
    "nearby independent cities share a named alliance");
  t.selectCity(0);
  assert(document.querySelector("#targetdesc").textContent.includes(second.name), "intelligence names the ally");
  const lead = g.addUnit("tank", false, first.x - 18, first.z);
  Object.assign(lead, { mode: "attack", target: 0, cooldown: 90 });
  step(10.1);
  const support = guards.find((unit) => unit.mode === "alliedSupport");
  assert(support?.target === 0 && guards.filter((unit) => unit.mode === "guard").length === 2,
    "one existing soldier group reinforces while two remain at home");
  lead.mode = "idle";
  lead.target = null;
  step(0.2);
  assert(support.mode === "guard" && support.guardCity === 1, "reinforcements return when the threat ends");
});
await test("聯盟可跨島擴張，城市標籤顯示目前的成員數", () => {
  const [first, second, overseas] = [g.cities[0], g.cities[1], g.cities[26]];
  second.owned = false;
  overseas.owned = false;
  step(45.2);
  assert(first.allianceId === overseas.allianceId &&
    overseas.label.querySelector(".city-alliance").textContent.includes("（3城）"),
    "a cross-island member joins and the on-map badge counts all three cities");
  second.owned = true;
  t.selectCity(26);
  assert(overseas.label.querySelector(".city-alliance").textContent.includes("（2城）"),
    "an occupied city drops out of the count immediately");
});
await test("受攻擊的外島盟友會主動收到兩支空軍增援，陸軍留守", () => {
  const [origin, target] = [g.cities[13], g.cities[19]];
  for (const city of [origin, target])
    Object.assign(city, { owned: false, allianceId: 13, allianceChangedAt: Infinity, hp: 10000 });
  const defenders = ["tank", "heavy", "heli", "attackheli"].map((type) =>
    Object.assign(g.addUnit(type, true, origin.x, origin.z), { mode: "guard", guardCity: 13 }));
  for (let i = 0; i < 3; i++)
    Object.assign(g.addUnit("heavy", false, target.x, target.z + i), { mode: "attack", target: 19 });
  t.setAllianceCheckDelay(0);
  step(0.5);
  assert(defenders.slice(0, 2).every((unit) => unit.mode === "guard") &&
    defenders.slice(2).every((unit) => unit.mode === "alliedSupport" && unit.target === 19),
    "flight-capable allies reinforce over water while protecting their own city");
});
await test("盟軍登陸艇運送實體陸軍跨島增援，戰後接回原部隊", () => {
  const [home, target] = [g.cities[13], g.cities[19]];
  for (const city of [home, target])
    Object.assign(city, { owned: false, allianceId: 13, allianceChangedAt: Infinity, hp: 10000 });
  const guards = ["tank", "apc", "infantry"].map((type) =>
    Object.assign(g.addUnit(type, true, home.x, home.z), { mode: "guard", guardCity: 13 }));
  const ship = Object.assign(g.addUnit("landing", true, home.landingPosition.x, home.landingPosition.z),
    { mode: "guard", guardCity: 13 });
  const attacker = Object.assign(g.addUnit("heavy", false, target.x - 8, target.z),
    { mode: "attack", target: 19, hp: 10000, cooldown: 1000 });
  t.setAllianceCheckDelay(0);
  step(0.5);
  assert(ship.ferryStage === "boarding" && guards[0].ferry === ship, "ally sends a real transport");
  for (let i = 0; i < 95 && ship.ferryStage !== "aidStandby"; i++) step(1);
  assert(guards[0].mode === "alliedSupport" && guards[0].target === 19 &&
    t.landAt(guards[0].x, guards[0].z),
    `landing failed: ${ship.ferryStage} at ${ship.x},${ship.z}; ${guards[0].mode} at ${guards[0].x},${guards[0].z}`);
  Object.assign(attacker, { mode: "idle", target: null });
  for (let i = 0; i < 95 && ship.ferryStage; i++) step(1);
  assert(!ship.ferryStage && guards[0].mode === "guard" && guards[0].guardCity === 13 &&
    Math.hypot(guards[0].x - home.x, guards[0].z - home.z) < 100, "survivor returns to its port");
});
await test("電腦城市可以同時偵查兩處戰場，一處停戰時另一處繼續", () => {
  t.setAllianceCheckDelay(350);
  const pairs = [[5, 6], [13, 14]];
  for (const [source, target] of pairs) {
    for (const [index, types] of [[source, ["attackheli", "heavy", "tank", "infantry"]], [target, ["heavy"]]]) {
      const city = g.cities[index];
      city.owned = false;
      for (const type of types)
        Object.assign(g.addUnit(type, true, city.x, city.z), { mode: "guard", guardCity: index });
    }
  }
  step(150.2);
  const scouts = g.units.filter((unit) => unit.mode === "rivalScout");
  assert(scouts.length === 2 && scouts[0].target !== scouts[1].target, "two independent scouting parties deploy");
  const [ended, survivingTarget] = scouts.map((unit) => unit.target);
  const activeTargets = () => new Set(g.units.filter((unit) =>
    unit.mode === "rivalAttack").map((unit) => unit.target));
  for (let i = 0; i < 30 && activeTargets().size < 2; i++) step(1);
  assert(activeTargets().has(ended) && activeTargets().has(survivingTarget),
    "both fronts independently advance from scouting to assault");
  g.cities[ended].owned = true;
  step(0.2);
  assert(g.units.filter((unit) => unit.mode === "rivalAttack").length === 2 &&
    g.units.every((unit) => unit.mode !== "rivalAttack" || unit.target === survivingTarget),
    "the surviving front launches its own assault");
});
await test("獨立城市先偵查對手，再由現有駐軍交戰", () => {
  t.setAllianceCheckDelay(250);
  g.cities[0].owned = true;
  const [ally, source, target] = g.cities.slice(4, 7);
  for (const city of [ally, source, target]) city.owned = false;
  ally.allianceId = 4;
  source.allianceId = 4;
  for (const type of ["tank", "heavy", "infantry", "attackheli"]) {
    Object.assign(g.addUnit(type, true, source.x, source.z), { mode: "guard", guardCity: 5 });
  }
  const defender = Object.assign(g.addUnit("tank", true, target.x, target.z),
    { mode: "guard", guardCity: 6 });
  const alliedGuard = Object.assign(g.addUnit("tank", true, ally.x, ally.z),
    { mode: "guard", guardCity: 4 });
  step(150.2);
  const scout = g.units.find((unit) => unit.mode === "rivalScout");
  assert(scout?.target === 6 && !g.units.some((unit) => unit.mode === "rivalAttack"),
    "a scout leaves before the attack");
  const scoutPosition = { x: scout.x, z: scout.z };
  step(2);
  assert(Math.hypot(scout.x - scoutPosition.x, scout.z - scoutPosition.z) > 5,
    "the scouting unit moves on the map without a player order");
  t.selectCity(6);
  assert(document.querySelector("#targetdesc").textContent.includes("偵查途中"),
    "intelligence distinguishes scouting from fighting");
  for (let i = 0; i < 25 && !g.units.some((unit) => unit.mode === "rivalAttack"); i++) step(1);
  t.selectCity(6);
  assert(document.querySelector("#targetdesc").textContent.includes("行進中"),
    "an order to march is not reported as combat");
  for (let i = 0; i < 90 && defender.hp === defender.max; i++) step(0.5);
  assert(defender.hp < defender.max, "the rival city defender receives actual damage");
  t.selectCity(6);
  assert(document.querySelector("#targetdesc").textContent.includes("交火中"),
    "intelligence reports combat after a real hit");
  assert(alliedGuard.hp === alliedGuard.max && !target.owned, "the ally is safe and the player gains no city");
});
await test("反攻須經玩家同意，城市駐軍在本地巡邏", () => {
  const city = g.cities[0];
  const guard = g.addUnit("tank", true, city.x, city.z);
  guard.mode = "guard";
  guard.guardCity = 0;
  const partner = Object.assign(g.addUnit("infantry", true, city.x, city.z + 2),
    { mode: "guard", guardCity: 0 });
  const otherCity = g.cities[2];
  otherCity.owned = false;
  const otherGuard = Object.assign(g.addUnit("apc", true, otherCity.x, otherCity.z),
    { mode: "guard", guardCity: 2 });
  t.setLastRaidTime(t.saveState().time - 100);
  step(2);
  assert(g.units.every((unit) => unit.mode === "guard"), "enemy raids are off by default");
  const distance = Math.hypot(guard.x - city.x, guard.z - city.z);
  assert(distance > 1 && distance <= 12, "garrison patrol remains in its city");
  document.querySelector("#allowraids").click();
  step(1);
  assert(guard.mode === "guard", "enabling raids starts a preparation window");
  t.setLastRaidTime(t.saveState().time - 100);
  step(0.2);
  assert(guard.mode === "raid" && partner.mode === "raid" && g.units.length === 3,
    "the actual garrison deploys as a squad without spawning units");
  assert(otherGuard.mode === "guard", "another city keeps its own garrison");
  document.querySelector("#allowraids").click();
  assert(guard.mode === "raidRetreat" && partner.mode === "raidRetreat",
    "disabling raids orders retreat");
  step(10);
  assert(guard.mode === "guard" && partner.mode === "guard" && guard.guardCity === 0,
    "the surviving units return to their own city");
});
await test("啟用反攻後，兩座非玩家城市可同時襲向不同領地", () => {
  for (const city of g.cities) city.owned = false;
  for (const index of [1, 2]) g.cities[index].owned = true;
  for (const index of [0, 5]) {
    const city = g.cities[index];
    for (const type of ["heavy", "tank", "infantry"])
      Object.assign(g.addUnit(type, true, city.x, city.z), { mode: "guard", guardCity: index });
  }
  g.cities[5].allianceId = 5;
  g.cities[1].formerAllianceId = 5;
  t.setRaidsAllowed(true);
  t.setLastRaidTime(t.saveState().time - 91);
  step(0.2);
  const raids = g.units.filter((unit) => unit.mode === "raid");
  assert(raids.length === 4 && new Set(raids.map((unit) => unit.target)).size === 2 &&
    new Set(raids.map((unit) => unit.raidGroup)).size === 2, "two groups leave for different player cities");
  assert(raids.some((unit) => unit.guardCity === 5 && unit.target === 1),
    "the previous alliance prioritizes reclaiming its former city");
});
function overseasRaid() {
  for (const city of g.cities) city.owned = false;
  const [home, target] = [g.cities[13], g.cities[19]];
  target.owned = true;
  const squad = ["tank", "apc", "infantry"].map((type) =>
    Object.assign(g.addUnit(type, true, home.x, home.z), { mode: "guard", guardCity: 13 }));
  const ship = Object.assign(g.addUnit("landing", true, home.landingPosition.x, home.landingPosition.z),
    { mode: "guard", guardCity: 13 });
  t.setRaidsAllowed(true);
  t.setLastRaidTime(t.saveState().time - 91);
  step(0.2);
  assert(ship.ferryStage === "boarding" && ship.ferryDestination === 19 &&
    squad[0].ferry === ship && squad[2].mode === "guard", "the port sends a landing force and retains a guard");
  return { ship, squad };
}
await test("電腦派原有陸軍搭船進攻玩家外島", () => {
  const { ship, squad } = overseasRaid();
  for (let i = 0; i < 95 && ship.ferryStage !== "aidStandby"; i++) step(1);
  assert(squad.slice(0, 2).every((unit) => unit.mode === "raid" && unit.target === 19 &&
    t.landAt(unit.x, unit.z)), "both raiders disembark on the player's island");
});
await test("取消允許攻擊時，載兵前往外島的敵艦會返航", () => {
  const { ship, squad } = overseasRaid();
  for (let i = 0; i < 60 && ship.ferryStage !== "outbound"; i++) step(0.5);
  assert(squad[0].mode === "aboard", "the soldiers have boarded");
  t.setRaidsAllowed(false);
  for (let i = 0; i < 60 && ship.ferryStage; i++) step(0.5);
  assert(!ship.ferryStage && squad[0].mode === "guard" && squad[0].guardCity === 13 &&
    squad[0].target == null && t.landAt(squad[0].x, squad[0].z), "the original force returns home without landing on enemy territory");
});
await test("已允許反攻時，敵軍能奪回守備薄弱的城鎮", () => {
  t.setRaidsAllowed(true);
  const city = g.cities[1];
  city.hp = 1;
  const enemy = g.addUnit("tank", true, city.x - 5, city.z);
  enemy.guardCity = 0;
  enemy.mode = "raid";
  enemy.target = 1;
  enemy.raidGroup = 99;
  Object.assign(g.addUnit("infantry", true, city.x - 7, city.z), {
    mode: "raid", target: 1, raidGroup: 99, cooldown: 5,
  });
  t.selectCity(1);
  assert(document.querySelector("#allegiance").textContent === "反攻目標", "incoming raid is visible");
  assert(document.querySelector('#targetcity option[value="1"]').textContent.includes("反攻目標"),
    "raid target is listed in the city picker");
  assert(city.label.classList.contains("raid-target"), "raid target is marked on the battlefield");
  assert(document.querySelector("#targetdesc").textContent.includes("城鎮耐久 1"), "damage is visible");
  enemy.cooldown = 0;
  step(1);
  assert(!city.owned && city.hp === city.max, "the attacked city changes ownership");
  assert(enemy.mode === "guard" && enemy.guardCity === 1 && city.allianceId === g.cities[0].allianceId &&
    city.allianceId != null, "the occupied city joins the attacker's coalition and receives a garrison");
});
await test("撤退中的敵方戰機脫離交戰並停止射擊", () => {
  const x = t.base.x + 15;
  const jet = g.addUnit("jet", true, x, t.base.z);
  jet.mode = "raidRetreat";
  jet.cooldown = 0;
  const ammo = jet.ammo;
  g.addUnit("tank", false, x, t.base.z + 2);
  step(0.2);
  assert(jet.x > x, "jet heads toward its refuge");
  assert(jet.ammo === ammo, "retreating jet did not fire");
});
await test("手動建造預覽會顯示空地與重疊限制", () => {
  const auto = document.querySelector("#autobuild");
  auto.click();
  try {
    document.querySelector('#cards [data-item="camp"]').click();
    const canvas = g.renderer.domElement;
    const pointer = (type, x, z) => {
      const point = t.screenAt(x, z);
      canvas.dispatchEvent(new PointerEvent(type, {
        pointerType: "mouse", clientX: point.x, clientY: point.y,
      }));
    };
    const hint = document.querySelector("#dockhint");
    pointer("pointermove", t.base.x, t.base.z);
    assert(hint.textContent.includes("已有建築"), "occupied ground is marked invalid");
    pointer("pointerup", t.base.x, t.base.z);
    assert(g.buildings.length === 1, "invalid preview prevents placement");
    pointer("pointermove", t.base.x + 15, t.base.z);
    assert(hint.textContent.includes("可建造"), "open ground is marked valid");
  } finally {
    document.querySelector("#cancel").click();
    auto.click();
  }
});
await test("港口只能占用預定泊位一次，重複建造不扣款", () => {
  const port = () => document.querySelector('#cards [data-item="port"]');
  const startingMoney = t.saveState().money;
  port().click();
  assert(g.buildings.filter((building) => building.type === "port").length === 1, "first port built");
  assert(t.saveState().money === startingMoney - t.buildSpecs.port.cost, "first port charged once");
  port().click();
  assert(g.buildings.filter((building) => building.type === "port").length === 1, "second port rejected");
  assert(t.saveState().money === startingMoney - t.buildSpecs.port.cost, "duplicate port not charged");
});
await test("軍事港口會避開受阻泊位，並能在已佔領外島興建", () => {
  const ship = g.addUnit("ship");
  t.addBuilding("radar", ship.x, ship.z);
  document.querySelector('[data-tab="build"]').click();
  t.selectCity(0);
  document.querySelector('#cards [data-item="port"]').click();
  const first = g.buildings.find((building) => building.type === "port");
  assert(first && !t.landAt(first.x, first.z) && Math.hypot(first.x - ship.x, first.z - ship.z) >= 7,
    "blocked default berth is replaced with a free water berth");
  t.selectCity(19);
  document.querySelector('#cards [data-item="port"]').click();
  assert(g.buildings.filter((building) => building.type === "port").length === 2,
    "a different owned island is allowed its own port");
});
await test("建設欄顯示現存數量，敵軍可摧毀暴露在敵城旁的設施", () => {
  document.querySelector('[data-tab="build"]').click();
  const count = () => document.querySelector('[data-building-count="supply"]').textContent;
  assert(count() === "已建 0 座", "an unbuilt facility shows zero");
  const city = g.cities[0];
  const depot = t.addBuilding("supply", city.x + 5, city.z);
  depot.hp = 10;
  step(0.4);
  assert(count() === "已建 1 座", "the count tracks construction");
  const guard = g.addUnit("heavy", true, city.x, city.z);
  Object.assign(guard, { mode: "guard", guardCity: 0, cooldown: 0 });
  step(2);
  assert(!g.buildings.includes(depot) && count() === "已建 0 座", "exposed facilities can be destroyed");
});
await test("25 型獨立模型均有有效幾何、邊界與材質", () => {
  let count = 0;
  for (const type of Object.keys(t.specs)) {
    const m = t.createMilitaryModel(type, 0),
      b = new THREE.Box3().setFromObject(m),
      v = b.getSize(new THREE.Vector3());
    assert(v.x > 0 && v.y > 0 && v.z > 0, type + " empty");
    let triangles = 0,
      meshes = 0;
    m.traverse((o) => {
      if (o.isMesh) {
        triangles += o.geometry.attributes.position.count / 3;
        meshes++;
      }
    });
    assert(triangles > 20 && triangles < 150000, type + " geometry budget");
    assert(meshes < 20, type + " draw-call budget");
    count++;
  }
  assert(count === 25, "catalog count");
});
await test("我方 56 支與全場 260 支上限正確執行", () => {
  for (let i = 0; i < 70; i++) g.addUnit("tank");
  assert(g.units.length === 56, "friendly cap");
  for (let i = 0; i < 210; i++) g.addUnit("tank", true, 150, 80);
  assert(g.units.length === 260, "global cap");
  assert(g.addUnit("tank", true) === null, "overflow rejected");
});
await test("三支以上才協同出擊，集結後推進", () => {
  g.addUnit("tank");
  g.addUnit("apc");
  t.order("attack");
  assert(
    g.units.every((u) => u.target === null),
    "no lone attack",
  );
  g.addUnit("tank");
  t.order("attack");
  assert(
    g.units.every((u) => u.rally && u.target === 0),
    "rally order",
  );
  step(8.5);
  assert(
    g.units.every((u) => !u.rally),
    "rally completes",
  );
  assert(
    g.units.some((u) => u.x > t.base.x + 3),
    "formation moves",
  );
});
await test("最後一發耗盡後停止射擊並轉入補給", () => {
  const c = g.cities[0],
    u = g.addUnit("tank", false, c.x - 8, c.z);
  u.ammo = 1;
  u.cooldown = 0;
  u.target = 0;
  u.mode = "attack";
  g.addUnit("tank", true, c.x - 6, c.z);
  step(0.15);
  assert(u.ammo < 1, "ammo consumed");
  assert(["resupply", "repair"].includes(u.mode), "returns for supply");
});
await test("不足一發的零碎彈藥也會返回補給", () => {
  const u = g.addUnit("tank");
  u.ammo = 0.4;
  u.mode = "attack";
  u.target = 0;
  step(0.1);
  assert(u.mode === "resupply", "fractional ammo cannot stall");
});
await test("主基地可完成基本補給與慢速維修，避免流程卡死", () => {
  const u = g.addUnit("tank", false, t.base.x, t.base.z);
  u.hp = 35;
  u.ammo = 0;
  u.mode = "repair";
  step(40);
  assert(u.hp >= u.max * 0.95, "repaired");
  assert(u.ammo >= t.specs.tank.ammo - 0.01, "reloaded");
  assert(u.mode === "idle", "service completes");
});
await test("維修依實際設施和可用資金計算", () => {
  const station = t.addBuilding("repair", t.base.x + 25, t.base.z);
  const tank = g.addUnit("tank", false, station.x, station.z);
  tank.mode = "repair";
  tank.hp = tank.max / 2;
  const initialHp = tank.hp;
  t.resources({ money: 0.3, stock: 3000 });
  step(1 / 30);
  assert(Math.abs(tank.hp - initialHp - 0.5) < 0.001, "repair spends only the available budget");
  assert(t.saveState().money >= 0, "the repair cannot make funds negative");
  t.resources({ money: 100 });
  const repairedHp = tank.hp;
  step(1);
  assert(Math.abs(tank.hp - repairedHp - 22) < 0.001, "repair facility restores 22 HP per second");
});
await test("部隊整補提示區分途中、缺彈及維修資金不足", () => {
  const tank = g.addUnit("tank", false, t.base.x + 20, t.base.z);
  tank.mode = "resupply";
  tank.ammo = 0;
  t.resources({ stock: 0, money: 0 });
  assert(t.serviceStatus(tank) === "前往整補設施", "en route");
  tank.x = t.base.x;
  assert(t.serviceStatus(tank) === "等待彈藥庫存", "supply unavailable");
  tank.mode = "repair";
  tank.hp = tank.max / 2;
  assert(t.serviceStatus(tank) === "等待維修資金", "repair funding unavailable");
});
await test("救援拖車會接近失能載具並拖回維修", () => {
  t.addBuilding("repair", t.base.x + 10, t.base.z);
  const localRepair = t.addBuilding("repair", t.base.x + 30, t.base.z);
  const u = g.addUnit("tank", false, t.base.x + 24, t.base.z);
  u.hp = 1;
  u.disabled = true;
  u.mode = "disabled";
  g.addUnit("recovery", false, t.base.x, t.base.z);
  step(25);
  assert(!u.disabled, "vehicle recovered");
  assert(u.hp > 1, "repair started");
  assert(
    Math.hypot(u.x - localRepair.x, u.z - localRepair.z) < 6,
    "towed to the closer repair facility",
  );
});
await test("失能的救援車會釋放載具，讓另一輛接手", () => {
  const tank = g.addUnit("tank", false, t.base.x + 24, t.base.z);
  tank.hp = 1;
  tank.disabled = true;
  tank.mode = "disabled";
  const first = g.addUnit("recovery", false, tank.x, tank.z);
  const second = g.addUnit("recovery", false, tank.x - 5, tank.z);
  step(0.1);
  assert(first.tow === tank && tank.towing, "first tow starts");
  first.disabled = true;
  step(0.1);
  assert(first.tow === null && second.tow === tank, "another vehicle takes over");
  step(25);
  assert(!tank.disabled && tank.hp > 1, "recovery completes after the handoff");
});
await test("多輛救援車會各自選擇最近且未被接手的載具", () => {
  const distant = g.addUnit("tank", false, t.base.x + 65, t.base.z);
  const nearby = g.addUnit("tank", false, t.base.x + 12, t.base.z);
  for (const tank of [distant, nearby]) {
    tank.disabled = true;
    tank.mode = "disabled";
    tank.hp = 1;
  }
  const first = g.addUnit("recovery", false, t.base.x, t.base.z);
  const second = g.addUnit("recovery", false, t.base.x + 2, t.base.z);
  step(0.1);
  assert(first.tow === nearby, "first truck selects the closer casualty");
  assert(second.tow === distant, "second truck takes the outstanding casualty");
});
await test("偵查後才顯示敵方防禦設施", () => {
  const c = g.cities[0];
  c.scouted = false;
  c.fort = 80;
  c.defMesh.visible = false;
  t.selectCity(0);
  const button = document.querySelector("#scout");
  button.click();
  const moneyAfterOrder = t.saveState().money;
  button.click();
  assert(button.disabled && t.saveState().money === moneyAfterOrder, "a second order is blocked");
  assert(!c.scouted, "not revealed immediately");
  step(4.1);
  assert(c.scouted && c.defMesh.visible, "intel revealed after scout");
  assert(button.textContent === "情報已掌握", "completion reflected by the control");
});
await test("實際砲擊能摧毀工事並佔領城鎮", () => {
  t.setAutoGarrison(true);
  const c = g.cities[0];
  c.fort = 80;
  c.hp = 180;
  for (let i = 0; i < 3; i++) {
    const u = g.addUnit("heavy", false, c.x - 10, c.z + i);
    u.target = 0;
    u.mode = "suppress";
  }
  step(12);
  assert(c.owned, "city captured by physical attacks");
  assert(c.fort === 0, "fortifications destroyed");
  const garrison = g.units.find((unit) => !unit.enemy && !unit.dead && unit.guardCity === 0);
  assert(garrison, "a surviving occupier is assigned to the city");
  if (garrison.mode !== "guard") step(30);
  assert(garrison.mode === "guard" && garrison.guardCity === 0,
    "the occupier resumes guarding the city after maintenance");
});
await test("放棄城市會撤出駐軍，重新佔領後恢復自動駐防", () => {
  t.setAutoGarrison(true);
  const city = g.cities[1];
  const guard = g.addUnit("tank", false, city.x, city.z);
  Object.assign(guard, { mode: "guard", guardCity: 1 });
  t.selectCity(1);
  const confirm = window.confirm;
  try {
    window.confirm = () => true;
    document.querySelector("#abandoncity").click();
  } finally {
    window.confirm = confirm;
  }
  assert(!city.owned && guard.guardCity !== 1 && document.querySelector("#abandoncity").hidden,
    "the city is relinquished and its guard is reassigned");
  step(7);
  assert(!g.units.some((unit) => !unit.enemy && unit.guardCity === 1),
    "automatic garrison does not refill an abandoned city");
  city.hp = 1;
  const attacker = g.addUnit("heavy", false, city.x - 5, city.z);
  Object.assign(attacker, { mode: "attack", target: 1, cooldown: 0 });
  step(1);
  assert(city.owned && attacker.mode === "guard" && attacker.guardCity === 1,
    "the city automatically receives a garrison after recapture");
});
await test("攻陷敵城後多餘部隊返回己方城市並投入駐防巡邏", () => {
  t.setAutoGarrison(true);
  const city = g.cities[0];
  city.hp = 1;
  city.fort = 0;
  const squad = [0, 1, 2].map((index) => g.addUnit("tank", false, city.x - 5 + index, city.z));
  for (const unit of squad) Object.assign(unit, { target: 0, mode: "attack", cooldown: 0 });
  step(1);
  assert(city.owned && squad.some((unit) => unit.mode === "guard" && unit.guardCity === 0),
    "one unit stays to guard the occupied city");
  const returning = squad.find((unit) => unit.mode === "redeploy" && unit.guardCity !== 0);
  assert(returning && g.cities[returning.guardCity].owned, "surplus combat units have a friendly destination");
  for (let i = 0; i < 35 && returning.mode === "redeploy"; i++) step(1);
  const post = g.cities[returning.guardCity];
  assert(returning.mode === "guard" && post.owned, "the unit arrives and takes over patrol duty");
  const before = { x: returning.x, z: returning.z };
  step(2);
  assert(Math.hypot(returning.x - before.x, returning.z - before.z) > 1,
    "the city guard is physically patrolling");
});
await test("敵城巡邏隊會在市區外發現與攔截接近部隊", () => {
  const city = g.cities[0];
  const guard = g.addUnit("tank", true, city.x - 9, city.z);
  Object.assign(guard, { mode: "guard", guardCity: 0 });
  const visitor = g.addUnit("tank", false, city.x - 26, city.z);
  const start = guard.x;
  step(1);
  assert(city.patrolContact === visitor && guard.x < start - 2,
    "the garrison detects and moves toward a unit outside the city center");
  t.selectCity(0);
  assert(document.querySelector("#targetdesc").textContent.includes("警戒中"),
    "scouted cities show their alert status");
  visitor.x = city.x - 100;
  step(9);
  t.selectCity(0);
  assert(!city.patrolContact && document.querySelector("#targetdesc").textContent.includes("日常巡邏"),
    "a departing visitor releases the patrol and the warning expires");
});
await test("外城偵察隊在交戰前觸發目的地警戒", () => {
  const city = g.cities[0];
  const guard = g.addUnit("tank", true, city.x - 9, city.z);
  Object.assign(guard, { mode: "guard", guardCity: 0 });
  const scout = g.addUnit("drone", true, city.x - 26, city.z);
  Object.assign(scout, { mode: "rivalScout", target: 0, guardCity: 1 });
  step(0.5);
  assert(city.patrolContact === scout && city.alertUntil > 0,
    "the destination sees a rival scout on approach");
});
await test("望潮堡外移且艦隊只會還擊進攻本城的玩家陸軍", () => {
  const city = g.cities[18];
  city.owned = false;
  const guard = g.addUnit("destroyer", true, city.x, city.z + 61);
  Object.assign(guard, { guardCity: 18, mode: "guard" });
  const tank = g.addUnit("tank", false, city.x, city.z);
  const ammo = guard.ammo;
  assert(Math.hypot(city.x - t.base.x, city.z - t.base.z) > 340, "the island is far offshore");
  step(2);
  assert(guard.ammo === ammo && tank.hp === tank.max, "neutral armor is not shelled");
  Object.assign(tank, { mode: "attack", target: 18 });
  step(2);
  assert(tank.hp < tank.max, "the port fleet reacts to an attack on its own city");
});
await test("後期城市攔截空軍，戰鬥結束後消耗庫存重建工事", () => {
  const city = g.cities[9];
  city.owned = false;
  city.fort = city.maxfort;
  city.scouted = true;
  const aircraft = g.addUnit("heli", false, city.x + 24, city.z);
  step(2);
  assert(aircraft.hp < aircraft.max, "defense fires at an aircraft outside the basic gun range");
  city.fort = 0;
  city.defMesh.visible = false;
  step(13);
  assert(city.fort === 0, "the defense stays down while under pressure");
  aircraft.dead = true;
  const stock = city.stock;
  step(12.2);
  assert(city.fort > 0 && city.stock < stock && city.defMesh.visible,
    "the city rebuilds the physical defense using its own supply");
});
await test("三十六座城鎮皆可透過實際交火佔領並觸發戰役勝利", () => {
  t.addBuilding("power", t.base.x + 10, t.base.z);
  t.addBuilding("power", t.base.x + 22, t.base.z);
  for (const c of g.cities) {
    c.owned = false;
    c.hp = c.max;
    c.fort = c.maxfort;
    c.scouted = true;
  }
  for (let i = 0; i < g.cities.length; i++) {
    document.querySelector("#squad-size").value = "6";
    for (const u of g.units) g.scene.remove(u.mesh);
    g.units.length = 0;
    const c = g.cities[i];
    for (let j = 0; j < 6; j++)
      g.addUnit(
        i < 20 && c.x > 245 ? "attackheli" : "heavy",
        false,
        c.x - 10 - j * 0.2,
        c.z + j * 0.8,
      );
    g.addUnit("tank", true, c.x + 1, c.z + 1);
    g.addUnit("infantry", true, c.x + 3, c.z + 1);
    t.selectCity(i);
    t.order("attack");
    step(i >= 20 ? 70 : 35);
    assert(c.owned, `${c.name} can be captured (HP ${c.hp}, fort ${c.fort}, ${g.units.map((u) => u.mode)})`);
    t.addBuilding("supply", c.x + 22, c.z);
  }
  assert(
    g.cities.every((c) => c.owned),
    "whole campaign",
  );
  assert(
    document.querySelector("#overlaytitle").textContent === "群島已統一。",
    "victory screen",
  );
});
await test("指揮中心被摧毀時有明確失敗與重開操作", () => {
  const h = g.buildings.find((b) => b.type === "hq");
  h.hp = 20;
  t.setRaidsAllowed(true);
  for (let j = 0; j < 2; j++) {
    const e = g.addUnit("tank", true, t.base.x + 3 + j, t.base.z);
    e.mode = "raid";
    e.raidGroup = 99;
    e.cooldown = 0;
  }
  step(2);
  assert(h.hp <= 0, "HQ destroyed");
  assert(
    document.querySelector("#overlaytitle").textContent === "基地已失守。",
    "defeat shown",
  );
  assert(
    document.querySelector("#begin").textContent === "重新部署",
    "restart available",
  );
});
await test("三十六城保留可通行的主要道路與建築間隔", () => {
  const lots = [];
  for (const city of g.cities) {
    assert(city.buildingLots.length > 0, `${city.name} retains buildings`);
    for (const lot of city.buildingLots) {
      assert(Math.abs(lot.x) - lot.halfWidth >= 3.2 &&
        Math.abs(lot.z) - lot.halfDepth >= 3.2, `${city.name} keeps both avenues clear`);
      lots.push({ ...lot, x: city.x + lot.x, z: city.z + lot.z });
    }
  }
  for (const [index, lot] of lots.entries()) {
    for (let j = index + 1; j < lots.length; j++) {
      const other = lots[j];
      const gapX = Math.abs(other.x - lot.x) - other.halfWidth - lot.halfWidth;
      const gapZ = Math.abs(other.z - lot.z) - other.halfDepth - lot.halfDepth;
      if (gapX < 3.39 && gapZ < 3.39) throw Error("adjacent lots leave too little space for armor");
    }
  }
  const city = g.cities[1];
  const tank = g.addUnit("tank", false, city.x - 14, city.z);
  Object.assign(tank, { target: 0, mode: "attack", rally: true,
    rallyX: city.x + 14, rallyZ: city.z, offsetX: 0, offsetZ: 0 });
  step(4);
  assert(tank.x > city.x + 9 && Math.abs(tank.z - city.z) < 0.5 && !tank.bypass,
    "armor drives straight through the city without activating bypass");
});
await test("地面載具會繞開城市建物", () => {
  const city = g.cities[1];
  const lot = city.buildingLots[0];
  const x = city.x + lot.x - lot.halfWidth - 0.6;
  const z = city.z + lot.z;
  const tank = g.addUnit("tank", false, x, z);
  Object.assign(tank, { mode: "attack", target: 0, rally: true,
    rallyX: city.x + lot.x + 3, rallyZ: z, offsetX: 0, offsetZ: 0 });
  t.simulate(1 / 30);
  assert(Math.abs(tank.z - z) > 0.01 && Math.abs(tank.x - x) < 0.01,
    "the tank initially steers around the facade instead of moving through it");
});
await test("卡住超時會啟用通行保護且之後仍可移動", () => {
  const u = g.addUnit("tank", false, t.base.x + 15, t.base.z);
  u.target = 0;
  u.mode = "attack";
  const speed = t.specs.tank.speed;
  t.specs.tank.speed = 0;
  try {
    step(4.2);
    assert(u.bypass > 0, "anti-stall bypass activates");
  } finally {
    t.specs.tank.speed = speed;
  }
  const x = u.x;
  step(1);
  assert(u.x > x, "progress resumes");
});
await test("地面車隊受地形阻擋時會一起通過並保留隊形", () => {
  const convoy = ["tank", "heavy", "apc", "infantry"].map((type, index) => {
    const unit = g.addUnit(type, false, -247, index * 2);
    unit.target = 0;
    unit.mode = "attack";
    unit.formation = 99;
    unit.offsetX = unit.offsetZ = 0;
    return unit;
  });
  step(3.8);
  assert(convoy.every((unit) => unit.x === -247), "terrain initially blocks the whole convoy");
  step(2);
  assert(convoy.every((unit) => unit.x > -245 && unit.formation === 99), "all units resume their formation route");
});
await test("舊進攻命令和穿越障礙狀態不能讓陸軍跨海", () => {
  const islandCity = g.cities[19];
  islandCity.owned = false;
  const tank = g.addUnit("tank", false, 125, 124);
  Object.assign(tank, { target: 19, mode: "attack", bypass: 12 });
  for (let i = 0; i < 12; i++) {
    step(1);
    assert(t.landAt(tank.x, tank.z) && tank.z < 180, "the tank stays on the mainland");
  }
  assert(tank.target !== 19, "legacy ground orders hand off to sea transport planning");
});
await test("進攻編隊被後方卡住時以實際目標判斷停滯並解除隊形等待", () => {
  const convoy = [
    g.addUnit("infantry", false, -175, 65),
    g.addUnit("tank", false, -218, 65),
    g.addUnit("tank", false, -221, 65),
  ];
  for (const unit of convoy)
    Object.assign(unit, { target: 0, mode: "attack", formation: 99, offsetX: 0, offsetZ: 0 });
  const [lead] = convoy;
  const speed = t.specs.tank.speed;
  t.specs.tank.speed = 0;
  try {
    step(2);
    assert(lead.x < -177, "cohesion initially pulls the infantry backwards");
    step(2.5);
    assert(lead.bypass > 8, "lack of objective progress releases the whole formation");
  } finally {
    t.specs.tank.speed = speed;
  }
  const start = lead.x;
  step(2);
  assert(lead.x > start + 3 && lead.target === 0 && lead.formation === 99,
    "the infantry resumes its original attack without reissuing an order");
});
await test("撤回己方外島後會結束撤退、補滿耐久彈藥，並收起待命模型", () => {
  const island = g.cities[19];
  const tank = Object.assign(g.addUnit("tank", false, island.x, island.z),
    { mode: "retreat", hp: 150, ammo: 2 });
  step(0.1);
  assert(tank.mode === "repair" || tank.mode === "idle", "arrival ends retreat without swimming to headquarters");
  step(20);
  assert(tank.mode === "idle" && tank.hp >= tank.max - 0.01 &&
    tank.ammo >= t.specs.tank.ammo - 0.01, "routine maintenance fills both meters");
  t.updateHealthBars();
  assert(!tank.mesh.visible && g.units.includes(tank), "idle combat units stay in the roster without drawing");
});
await test("地面進攻和艦艇撤退逾時後可恢復任務狀態", () => {
  const city = g.cities[0];
  city.hp = 10000;
  const tank = Object.assign(g.addUnit("tank", false, t.base.x, t.base.z), { mode: "attack", target: 0 });
  const ship = Object.assign(g.addUnit("ship", false, 10, 215), { mode: "retreat" });
  const tankSpeed = t.specs.tank.speed, shipSpeed = t.specs.ship.speed;
  try {
    t.specs.tank.speed = t.specs.ship.speed = 0;
    step(22);
  } finally {
    t.specs.tank.speed = tankSpeed;
    t.specs.ship.speed = shipSpeed;
  }
  assert(tank.mode === "attack" && Math.hypot(tank.x - city.x, tank.z - city.z) < t.specs.tank.range,
    "a stalled ground unit is recovered to its same-island assignment");
  assert(ship.mode === "idle" && !t.landAt(ship.x, ship.z), "a stalled ship settles safely at a water berth");
});
await test("艦艇撤退和整補可使用就近的己方外島軍港", () => {
  const city = g.cities[19];
  t.selectCity(19);
  document.querySelector('[data-tab="build"]').click();
  document.querySelector('#cards [data-item="port"]').click();
  const port = g.buildings.find((building) => building.type === "port");
  assert(port && Math.hypot(port.x - city.x, port.z - city.z) < 100, "island has a working water berth");
  const ship = Object.assign(g.addUnit("ship", false, port.x, port.z + 10),
    { mode: "retreat", hp: 320, ammo: 2 });
  step(18);
  const distance = Math.hypot(ship.x - port.x, ship.z - port.z);
  assert(ship.mode === "idle" && ship.hp >= ship.max - 0.01 &&
    ship.ammo >= t.specs.ship.ammo - 0.01 && distance < 5,
    `the ship docks and completes maintenance (mode ${ship.mode}, HP ${ship.hp}, ammo ${ship.ammo}, distance ${distance})`);
});
await test("生命條批次正確顯示耐久與偵查範圍", () => {
  const friendly = g.addUnit("tank", false, 0, 0);
  friendly.mode = "guard";
  const nearby = g.addUnit("tank", true, 10, 0);
  const hidden = g.addUnit("tank", true, 40, 0);
  for (const city of g.cities) city.scouted = false;
  friendly.hp = friendly.max / 2;
  const [backgrounds, allyFill, enemyFill] = t.updateHealthBars();
  assert(backgrounds.count === 2 && allyFill.count === 1 && enemyFill.count === 1,
    "only friendly and detected enemy bars are drawn");
  assert(friendly.mesh.visible && nearby.mesh.visible && !hidden.mesh.visible,
    "enemy model visibility matches its bar");
  const matrix = new THREE.Matrix4();
  allyFill.getMatrixAt(0, matrix);
  assert(Math.abs(new THREE.Vector3().setFromMatrixScale(matrix).x - 1) < 0.001,
    "half-health fill spans half the background width");

  nearby.x = 45;
  t.updateHealthBars();
  assert(backgrounds.count === 1 && enemyFill.count === 0 && !nearby.mesh.visible,
    "obsolete enemy instances disappear when detection is lost");
});
await test("庫存不足時補給受實際製造量約束", () => {
  t.resources({ stock: 0 });
  const u = g.addUnit("tank", false, t.base.x, t.base.z);
  u.ammo = 0;
  u.mode = "resupply";
  step(1);
  assert(u.ammo <= 1.1, "no infinite ammunition");
  assert(t.saveState().supplyStock >= 0, "stock stays nonnegative");
});
await test("兩條戰線的補給車就近支援，也能單獨撤回", () => {
  const x = t.base.x;
  const z = t.base.z;
  g.cities[1].owned = false;
  for (const [target, position] of [[0, x + 45], [1, x + 105]]) {
    const tank = g.addUnit("tank", false, position, z);
    tank.mode = "attack";
    tank.target = target;
  }
  const left = g.addUnit("truck", false, x + 30, z);
  const right = g.addUnit("truck", false, x + 90, z);
  step(0.2);
  assert(left.x > x + 30 && right.x > x + 90, "each truck moves to its nearby front");
  assert(left.target === 0 && right.target === 1, "the trucks record their own fronts");
  const refuge = g.cities[3];
  const before = Math.hypot(right.x - refuge.x, right.z - refuge.z);
  t.selectCity(1);
  document.querySelector("#retreatfront").click();
  step(0.2);
  assert(right.mode === "retreat" && Math.hypot(right.x - refuge.x, right.z - refuge.z) < before,
    "the selected front's truck returns to its nearest friendly city");
  assert(left.mode !== "retreat" && left.target === 0, "other front keeps its support");
});
await test("交會時補給車優先補充原戰線部隊", () => {
  const { x, z } = t.base;
  g.cities[1].owned = false;
  const truck = g.addUnit("truck", false, x + 30, z);
  Object.assign(truck, { target: 0, reserve: 0.1 });
  const other = g.addUnit("tank", false, x + 30, z - 5);
  const original = g.addUnit("tank", false, x + 30, z - 5);
  Object.assign(other, { target: 1, mode: "attack", ammo: 2, cooldown: 60 });
  Object.assign(original, { target: 0, mode: "attack", ammo: 2, cooldown: 60 });
  t.simulate(1 / 30);
  assert(original.ammo > 2 && other.ammo === 2 && truck.reserve === 0,
    "the last supplies go to the assigned front even when another unit was deployed first");
});
await test("補給車在補給站裝載後重返前線", () => {
  const depot = t.addBuilding("supply", t.base.x + 18, t.base.z);
  const truck = g.addUnit("truck", false, depot.x, depot.z);
  truck.reserve = 0;
  truck.mode = "resupply";
  const lead = g.addUnit("tank", false, depot.x + 25, depot.z);
  g.cities[0].hp = 10000;
  lead.mode = "attack";
  lead.target = 0;
  const stock = t.saveState().supplyStock;
  step(3);
  assert(truck.mode === "resupply" && truck.x === depot.x && truck.reserve > 40,
    "truck stays at the supply facility while loading");
  assert(t.saveState().supplyStock < stock, "loading consumes real supplies");
  step(6.5);
  assert(truck.mode === "idle" && truck.x > depot.x + 2,
    "loaded truck moves back toward its front");
});
await test("補給車裝載後仍服務原戰線", () => {
  const { x, z } = t.base;
  g.cities[1].owned = false;
  const original = g.addUnit("tank", false, x + 42, z);
  const nearby = g.addUnit("tank", false, x + 12, z);
  Object.assign(original, { mode: "attack", target: 0, cooldown: 60 });
  Object.assign(nearby, { mode: "attack", target: 1, cooldown: 60 });
  const depot = t.addBuilding("supply", x + 18, z);
  const truck = g.addUnit("truck", false, depot.x, depot.z);
  Object.assign(truck, { mode: "idle", target: 0, reserve: 0 });
  step(0.1);
  assert(truck.mode === "resupply" && truck.resumeTarget === 0, "depletion retains the original front");
  step(7.2);
  assert(truck.mode === "idle" && truck.target === 0 && truck.x > depot.x,
    `truck resumes the original front (mode ${truck.mode}, target ${truck.target}, x ${truck.x}, reserve ${truck.reserve})`);
});
await test("庫存短缺時補給車帶著可用物資出發", () => {
  t.resources({ stock: 30, money: 0 });
  const truck = g.addUnit("truck", false, t.base.x, t.base.z);
  truck.reserve = 0;
  truck.mode = "resupply";
  step(2.5);
  assert(truck.mode === "idle" && truck.reserve >= 24 && truck.reserve < 100,
    "a usable partial load can leave when depot stock is exhausted");
});
await test("受重傷的補給車先維修，再恢復補給任務", () => {
  const depot = t.addBuilding("repair", t.base.x + 18, t.base.z);
  const truck = g.addUnit("truck", false, depot.x, depot.z);
  truck.hp = truck.max * 0.2;
  truck.reserve = 25;
  truck.mode = "resupply";
  const hp = truck.hp;
  step(1);
  assert(truck.mode === "repair" && truck.hp > hp, "damage takes priority over resupply");
  step(10);
  assert(truck.hp >= truck.max * 0.95 && truck.mode === "idle", "truck leaves after repair");
});
await test("戰鬥部隊可使用短缺庫存完成補給，等候編隊", () => {
  const ammo = Math.ceil(t.specs.tank.ammo / 3);
  t.resources({ stock: ammo, money: 0 });
  const tank = g.addUnit("tank", false, t.base.x, t.base.z);
  tank.ammo = 0;
  tank.mode = "resupply";
  tank.resumeTarget = 0;
  step(ammo / 8 + 0.5);
  assert(tank.ammo >= ammo && tank.ammo < t.specs.tank.ammo, "no ammunition is created");
  assert(tank.mode === "reinforce" && tank.target === null,
    "a partially supplied tank waits for the reinforcement group");
});
await test("閒置部隊自動駐防並保留一支可出擊編隊", () => {
  t.setAutoGarrison(true);
  const city = g.cities[1];
  for (let i = 0; i < 6; i++) g.addUnit("tank", false, city.x + i, city.z);
  step(20);
  assert(g.units.some((unit) => unit.guardCity === 1), "the nearest city receives a garrison");
  assert(g.units.filter((unit) => unit.mode === "idle").length === 3,
    "three ready units remain available for the player");
});
await test("向同一戰線增援時，原編隊繼續行動", () => {
  const units = Array.from({ length: 6 }, () => g.addUnit("tank"));
  document.querySelector("#squad-size").value = "3";
  t.selectCity(0);
  t.order("attack");
  const firstFormation = units[0].formation;
  t.order("attack");
  assert(units.slice(0, 3).every((unit) => unit.formation === firstFormation),
    "the original squad keeps its formation");
  assert(units.slice(3).every((unit) => unit.target === 0 && unit.formation !== firstFormation),
    "the reserves form a separate squad for the same target");
});
await test("下達第二條戰線的命令不會調走第一批部隊", () => {
  g.cities[1].owned = false;
  const ready = Array.from({ length: 6 }, () => g.addUnit("tank"));
  const first = ready.slice(0, 3);
  document.querySelector("#squad-size").value = "3";
  t.selectCity(0);
  t.order("attack");
  assert(first.every((unit) => unit.target === 0), "first front is assigned");
  const second = ready.slice(3);
  t.selectCity(1);
  t.order("attack");
  assert(first.every((unit) => unit.target === 0), "original front keeps its target");
  assert(second.every((unit) => unit.target === 1), "idle troops join the second front");
  assert(first[0].formation !== second[0].formation, "each front has its own formation");
  assert(g.cities[0].activeFront && g.cities[1].activeFront,
    "both cities are marked as active fronts");
  assert(document.querySelector('#targetcity option[value="1"]').textContent.includes("我方戰線"),
    "the city picker identifies active fronts");
  assert(document.querySelector("#attackhint").textContent === "集結 3",
    "only the selected front is counted in the rally summary");
  second[0].mode = "resupply";
  second[0].resumeTarget = 1;
  second[0].target = null;
  t.selectCity(1);
  assert(document.querySelector("#attackhint").textContent === "集結 2 · 整補 1",
    "servicing troops stay associated with their front");
  assert(!document.querySelector("#retreatfront").hidden, "withdrawal action is offered");
  document.querySelector("#retreatfront").click();
  assert(second.every((unit) => unit.mode === "retreat" && unit.target === null), "second front withdraws");
  assert(first.every((unit) => unit.mode === "attack" && unit.target === 0), "first front stays active");
  assert(g.cities[0].activeFront && !g.cities[1].activeFront,
    "withdrawing clears only the recalled front marker");
});
await test("開戰時從安全城市抽調多餘駐軍，保留守軍與其他戰線", () => {
  g.cities[2].owned = true;
  g.cities[3].owned = true;
  g.cities[4].owned = true;
  g.cities[4].uprising = true;
  document.querySelector("#squad-size").value = "3";
  const post = (index) => {
    const city = g.cities[index];
    const unit = g.addUnit("tank", false, city.x, city.z);
    Object.assign(unit, { mode: "guard", guardCity: index });
    return unit;
  };
  const reserve = g.addUnit("tank");
  const [westDefender, westSupport] = [post(2), post(2)];
  const [eastDefender, eastSupport] = [post(3), post(3)];
  const threatened = [post(4), post(4)];
  const otherFront = g.addUnit("tank");
  Object.assign(otherFront, { mode: "attack", target: 1 });
  t.selectCity(0);
  document.querySelector("#attack").click();
  assert([reserve, westSupport, eastSupport].every((unit) =>
    unit.mode === "attack" && unit.target === 0 && unit.rally && unit.guardCity == null),
    "two cities reinforce the same attack with the idle unit");
  assert([westDefender, eastDefender, ...threatened].every((unit) => unit.mode === "guard"),
    "safe cities keep one defender and threatened cities keep all guards");
  assert(otherFront.target === 1, "other fronts stay active");
});
await test("各城鎮援軍分開集結，目標已佔領時恢復待命", () => {
  g.cities[1].owned = false;
  function readyFor(target) {
    const unit = g.addUnit("tank");
    unit.mode = "reinforce";
    unit.resumeTarget = target;
    return unit;
  }
  const west = [readyFor(0), readyFor(0)];
  const east = [readyFor(1), readyFor(1)];
  const obsolete = readyFor(2);
  step(0.1);
  assert([...west, ...east].every((unit) => unit.mode === "reinforce"),
    "two small groups cannot merge to reach the deployment minimum");
  assert(obsolete.mode === "idle", "friendly target orders are cleared");
  west.push(readyFor(0));
  east.push(readyFor(1));
  step(0.1);
  assert(west.every((unit) => unit.target === 0 && unit.rally), "first front regroups");
  assert(east.every((unit) => unit.target === 1 && unit.rally), "second front regroups");
  assert(west[0].formation !== east[0].formation, "fronts retain separate formations");
});
await test("玩家可派現有部隊駐防已佔領城鎮", () => {
  t.selectCity(1);
  const city = g.cities[1];
  const defender = g.addUnit("tank", false, city.x - 20, city.z);
  const recruitsBefore = t.saveState().recruits;
  document.querySelector("#attack").click();
  assert(defender.mode === "guard" && defender.guardCity === 1, "stationed at owned city");
  step(1);
  assert(defender.x > city.x - 20, "existing unit moves to its post");
  assert(g.units.length === 1 && t.saveState().recruits === recruitsBefore, "no free unit spawns");
  g.addUnit("tank");
  g.addUnit("tank");
  g.addUnit("tank");
  t.selectCity(0);
  t.order("attack");
  assert(defender.mode === "guard" && defender.guardCity === 1, "offensive order leaves garrison assigned");
  const other = g.addUnit("tank", false, g.cities[2].x, g.cities[2].z);
  other.mode = "guard";
  other.guardCity = 2;
  t.selectCity(1);
  assert(document.querySelector("#defense").textContent === "駐軍 1 支", "city shows its own garrison");
  document.querySelector("#recallguard").click();
  assert(defender.mode === "retreat" && defender.guardCity === undefined, "selected city's garrison returns");
  assert(other.mode === "guard" && other.guardCity === 2, "another city stays defended");
});
await test("駐軍會在附近的補給站整補並返回原城", () => {
  const city = g.cities[1];
  t.addBuilding("supply", t.base.x + 12, t.base.z);
  t.addBuilding("supply", city.x - 10, city.z);
  const guard = g.addUnit("tank", false, city.x - 10, city.z);
  guard.mode = "guard";
  guard.guardCity = 1;
  guard.ammo = 0;
  step(0.5);
  assert(guard.mode === "resupply" && guard.ammo > 0 && guard.x === city.x - 10,
    "unit reloads at the nearer depot");
  step(t.specs.tank.ammo / 8 + 1);
  assert(guard.mode === "guard" && guard.guardCity === 1 && guard.x > city.x - 10,
    "unit resumes the same defensive assignment");
});
await test("雙方地面駐軍只在所屬城鎮範圍內獲得掩護", () => {
  for (const [index, enemy] of [[0, true], [1, false]]) {
    const city = g.cities[index];
    const unit = g.addUnit("tank", enemy, city.x, city.z);
    unit.mode = "guard";
    unit.guardCity = index;
    const initial = unit.hp;
    t.damageUnit(unit, 20);
    assert(unit.hp === initial - 15, "garrison receives 25 percent protection");
    unit.x += 20;
    t.damageUnit(unit, 20);
    assert(unit.hp === initial - 35, "protection ends outside the town");
  }
});
await test("運輸部隊完成集結才卸載，並消耗實際預備役", () => {
  const city = g.cities[0];
  const airlift = g.addUnit("transportheli", false, city.x - 12, city.z);
  airlift.mode = "attack";
  airlift.target = 0;
  airlift.rally = true;
  airlift.rallyX = airlift.x;
  airlift.rallyZ = airlift.z;
  airlift.offsetX = airlift.offsetZ = 0;
  const recruits = t.saveState().recruits;
  assert(t.transportStatus(airlift) === "可部署 3 支步兵", "ready status");
  step(0.2);
  assert(!airlift.unloaded && g.units.length === 1, "no passengers deploy during rally");
  airlift.rally = false;
  step(0.2);
  assert(airlift.unloaded && g.units.filter((unit) => unit.type === "infantry").length === 3,
    "three distinct infantry units deploy");
  assert(t.saveState().recruits === recruits - 3, "the deployment spends three recruits");
  assert(t.transportStatus(airlift).includes("返回基地"), "empty transport explains rearming");
  document.querySelector("#retreatfront").click();
  airlift.x = t.base.x;
  airlift.z = t.base.z;
  step(1 / 30);
  assert(airlift.mode === "idle" && !airlift.unloaded, "returning to base resets transport readiness");
  airlift.x = city.x - 12;
  airlift.z = city.z;
  airlift.mode = "attack";
  airlift.target = 0;
  step(1 / 30);
  assert(airlift.unloaded && t.saveState().recruits === recruits - 6,
    "a second deployment requires three more recruits");
});
await test("登陸艇載運現有陸軍到外島，保留原單位", () => {
  const city = g.cities[19];
  city.owned = false;
  t.selectCity(19);
  const ferry = g.addUnit("landing", false, -160, 128);
  const cargo = ["infantry", "tank", "apc"].map((type, i) =>
    g.addUnit(type, false, -161 + i, 105));
  const reserve = t.saveState().recruits;
  document.querySelector("#ferryarmy").click();
  assert(ferry.ferryStage === "boarding" && cargo.every((unit) => unit.ferry === ferry),
    "three existing units receive boarding orders");
  step(12);
  assert(cargo.every((unit) => unit.mode === "aboard" && unit.x === ferry.x && unit.z === ferry.z),
    "loaded units travel with the ship");
  t.updateHealthBars();
  assert(cargo.every((unit) => !unit.mesh.visible), "loaded units do not appear on the water");
  for (let i = 0; i < 100 && cargo.some((unit) => unit.ferry); i++) step(1);
  assert(ferry.ferryStage?.startsWith("return") && cargo.every((unit) => g.units.includes(unit) && !unit.ferry &&
    Math.abs(unit.x - city.x) < 6 && unit.z < ferry.z - 8 && unit.target === 19),
    "the same units land on the destination island");
  assert(t.saveState().recruits === reserve && g.units.length === 4, "the ferry creates no additional units");
});
await test("登陸艇抵達外島岸邊後，步兵會在陸地卸載", () => {
  const city = g.cities[16];
  city.owned = false;
  const boat = g.addUnit("landing", false, city.x, 40);
  boat.mode = "attack";
  boat.target = 16;
  step(0.2);
  assert(!boat.unloaded, "being near the city over water is insufficient");
  boat.z = 117;
  step(1 / 30);
  const infantry = g.units.filter((unit) => unit.type === "infantry");
  assert(boat.unloaded && infantry.length === 3, "shore arrival releases the passengers");
  assert(infantry.every((unit) => unit.x === city.x && unit.z > 90 && unit.z < 103),
    "passengers spawn inland on the same island");
});
await test("登陸艇能跨海把原有陸軍送到東部大陸", () => {
  const destination = 20;
  const city = g.cities[destination];
  city.owned = false;
  t.selectCity(destination);
  const ferry = g.addUnit("landing", false, -160, 128);
  const cargo = ["infantry", "tank", "apc"].map((type, i) =>
    g.addUnit(type, false, -161 + i, 105));
  document.querySelector("#ferryarmy").click();
  assert(ferry.ferryStage === "boarding", "the destination accepts sea transport");
  for (let i = 0; i < 185 && cargo.some((unit) => unit.ferry); i++) step(1);
  assert(ferry.ferryStage?.startsWith("return") && cargo.every((unit) => !unit.ferry && unit.target === destination &&
    Math.abs(unit.x - city.x) < 8 && unit.z < ferry.z - 8),
    "the same army comes ashore and receives the destination order");
  for (let i = 0; i < 185 && ferry.ferryStage; i++) step(1);
  assert(ferry.mode === "idle" && Math.abs(ferry.x + 160) < 1,
    "the empty transport follows its route back and becomes available");
});
await test("外島可用登陸艇接回原有陸軍", () => {
  const city = g.cities[19];
  const ferry = g.addUnit("landing");
  const tank = g.addUnit("tank", false, city.x, city.z);
  t.selectCity(19);
  document.querySelector("#extractarmy").click();
  assert(tank.ferry === ferry && ferry.ferryStage === "pickup", "a ship sails to collect the selected island's troops");
  let boarded = false;
  for (let i = 0; i < 170 && ferry.ferryStage; i++) {
    step(1);
    if (tank.mode === "aboard") boarded = true;
  }
  assert(boarded && !tank.ferry && !ferry.ferryStage && tank.x < -140 && t.landAt(tank.x, tank.z),
    "the original tank rides the ship back to the mainland");
});
await test("巡防艦只能在縮短後的射程內開火", () => {
  const ship = g.addUnit("ship", false, -150, 140);
  const enemy = g.addUnit("tank", true, -150, 65);
  step(1);
  assert(ship.ammo === t.specs.ship.ammo && enemy.hp === enemy.max, "targets 75 units away are outside naval range");
  enemy.z = 108;
  step(0.1);
  assert(ship.ammo < t.specs.ship.ammo, "entering range allows the ship to fire");
  step(2);
  assert(enemy.hp < enemy.max, "the projectile hits a nearby target");
});
await test("航母與水面艦隊會修正舊航線、繞過海岸並支援沿岸戰線", () => {
  const target = 19;
  const city = g.cities[target];
  city.owned = false;
  city.hp = 10000;
  const carrier = g.addUnit("carrier", false, city.x, 14);
  const escort = g.addUnit("ship");
  for (const ship of [carrier, escort])
    Object.assign(ship, { mode: "attack", target, rally: true });
  step(0.2);
  assert(!carrier.rally && !escort.rally && !g.units.some((unit) => unit.type === "jet"),
    "legacy ships leave land assembly and carrier aircraft stay aboard while out of range");
  let escortTouchedLand = false;
  for (let i = 0; i < 240; i++) {
    if (Math.hypot(escort.x - city.navalPosition.x, escort.z - city.navalPosition.z) <= 2) break;
    step(1);
    if (t.landAt(escort.x, escort.z)) escortTouchedLand = true;
  }
  assert(!escortTouchedLand && Math.hypot(escort.x - city.navalPosition.x, escort.z - city.navalPosition.z) < 2,
    `the escort reaches its station (mode ${escort.mode}, position ${escort.x.toFixed(1)}, ${escort.z.toFixed(1)},
      destination ${city.navalPosition.x.toFixed(1)}, ${city.navalPosition.z.toFixed(1)}, land ${escortTouchedLand})`);
  assert(g.units.some((unit) => unit.type === "jet") && city.hp < 10000,
    "the recovered carrier supports the destination");
});
await test("兵力、隊形、運輸卸載與彈藥狀態均可序列化", () => {
  const u = g.addUnit("transport");
  u.unloaded = true;
  u.ammo = 7;
  u.formation = 3;
  const state = t.snapshot();
  assert(state.version === 3 && state.cities.length === 36, "schema");
  const round = JSON.parse(JSON.stringify(state));
  assert(
    round.units[0].unloaded &&
      round.units[0].ammo === 7 &&
      round.units[0].formation === 3,
    "critical fields persisted",
  );
});
await test("滿載部隊長時模擬維持彈體與特效上限", () => {
  for (let i = 0; i < 56; i++)
    g.addUnit(
      i % 2 ? "tank" : "heavy",
      false,
      -150 + (i % 8),
      50 + Math.floor(i / 8),
    );
  for (let i = 0; i < 204; i++)
    g.addUnit(
      i % 3 ? "tank" : "heli",
      true,
      -145 + (i % 8),
      50 + Math.floor(i / 8),
    );
  assert(g.units.length === 260, "starts at the actual world limit");
  const start = performance.now();
  step(30);
  const elapsed = performance.now() - start;
  const state = g.getState();
  assert(state.shots <= 100 && state.effects <= 100, "effect budget");
  assert(g.units.length <= 260, "unit budget");
  assert(elapsed < 15000, "simulation runtime " + elapsed);
  results.push({
    name: "滿載 30 秒模擬耗時 " + Math.round(elapsed) + " ms",
    ok: true,
  });
});
await test("升級總部可縮短訓練並增加部隊容量", () => {
  const startingLimit = Number(document.querySelector("#army").textContent.split(" / ")[1]);
  document.querySelector("#upgrade").click();
  assert(Number(document.querySelector("#army").textContent.split(" / ")[1]) === startingLimit + 4, "capacity increased");
  document.querySelector("#quickarmy").click();
  step(9.5);
  assert(g.units.length === 0, "training still underway");
  step(0.2);
  assert(g.units.length === 1, "first unit trained in 9.6 seconds");
});
t.clear();
const failed = results.filter((r) => !r.ok).length;
panel.dataset.result = failed ? "failed" : "passed";
panel.innerHTML +=
  "<h2>" +
  (failed ? "有 " + failed + " 項未通過" : "全部測試通過") +
  '</h2><p>此測試模式不會修改實際戰役存檔。</p><a style="color:#d9ee91" href="/">返回遊戲</a>';
document.title = "War Clash tests: " + (failed ? "FAILED" : "PASSED");
window.testResults = results;
