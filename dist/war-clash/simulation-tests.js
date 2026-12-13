import * as THREE from "./vendor/three.module.js";
import { readCampaignFile, restoreCityRecords } from "./campaign-file.js";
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
function confirmAction(selector) {
  document.querySelector(selector).click();
  assert(document.querySelector("#action-confirm-dialog").open, `${selector} 應在遊戲內確認`);
  document.querySelector("#action-confirm-yes").click();
}
function applyForAlliance(index) {
  t.selectCity(index);
  document.querySelector("#inviteally").click();
  assert(!document.querySelector("#action-confirm-dialog").open, "結盟申請不應再確認");
  assert(document.querySelector("#inviteally").textContent === "結盟申請待回覆", "結盟申請應先等待回覆");
  step(12.6);
  assert(document.querySelector("#attack").disabled, "對方同意後應禁止攻擊盟城");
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
// 這些場景檢查戰術顯示及批次容量，不把鏡頭範圍混進驗證。
function testWithoutCameraCull(name, fn) {
  return test(name, async () => {
    const checkbox = document.querySelector("#hideoffscreenbattle");
    const previous = checkbox.checked;
    try {
      checkbox.checked = false;
      checkbox.dispatchEvent(new Event("change"));
      await fn();
    } finally {
      checkbox.checked = previous;
      checkbox.dispatchEvent(new Event("change"));
    }
  });
}
// 以下舊版經濟測試固定在只有基地設施供電的環境；現代城市加成另行驗證。
function useBaseEconomyFixture() {
  for (const city of g.cities) city.civicBuildings = [];
}
await test("城市科技與供電基建會縮短訓練並提高電力", () => {
  useBaseEconomyFixture();
  const city = g.cities[1];
  city.civicBuildings = ["techlab", "powergrid"];
  t.addBuilding("factory", t.base.x + 10, t.base.z);
  document.querySelector("#quickarmy").click();
  step(11.2);
  assert(g.units.length === 1, "一座科技中心應讓 12 秒訓練在 11.2 秒內完成");
  assert(document.querySelector("#powerinfo").textContent.includes("72"), "城市電網應供應額外 12 電力");
});
await test("招募補充預備役，部隊先訓練再部署", () => {
  useBaseEconomyFixture();
  t.addBuilding("factory", t.base.x + 14, t.base.z);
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
  useBaseEconomyFixture();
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
  const loads = Array.from({ length: 4 }, (_, i) =>
    t.addBuilding("repair", t.base.x + 20, t.base.z + 12 * i));
  step(15);
  assert(t.saveState().recruits === remaining, "power shortage pauses the same batch");
  loads.forEach((building) => { building.hp = 0; });
  step(13);
  assert(t.saveState().recruits === remaining + 6, "only the remainder of the pending batch runs");
  step(20);
  assert(t.saveState().recruits === remaining + 6, "rebuild did not enqueue a second batch");
});
await test("可直接訓練步兵並從地圖拆除設施", () => {
  useBaseEconomyFixture();
  const camp = t.addBuilding("camp", t.base.x + 15, t.base.z);
  const button = [...document.querySelectorAll(".quicktools button")]
    .find((item) => item.textContent === "訓練步兵 $90");
  button.click();
  step(12.1);
  assert(g.units.some((unit) => unit.type === "infantry"), "training deploys a physical infantry unit");
  document.querySelector("#homeview").click();
  const point = t.screenAt(camp.x, camp.z);
  const surface = g.renderer.domElement;
  const pick = () => {
    const pointer = { pointerType: "mouse", button: 0, clientX: point.x, clientY: point.y };
    const capture = surface.setPointerCapture;
    try {
      // 合成事件沒有瀏覽器登記的指標，仍照正常順序觸發按下與放開。
      surface.setPointerCapture = () => {};
      surface.dispatchEvent(new PointerEvent("pointerdown", pointer));
      surface.dispatchEvent(new PointerEvent("pointerup", pointer));
    } finally {
      surface.setPointerCapture = capture;
    }
    assert(!document.querySelector("#buildingpanel").hidden &&
      !document.querySelector("#bp-move").disabled,
      `點擊設施應開啟管理面板（螢幕 ${point.x},${point.y}，命中 ${JSON.stringify(t.groundAt(point.x, point.y))}，營區 ${camp.x},${camp.z}）`);
    document.querySelector("#bp-demolish").click();
  };
  try {
    pick();
    assert(document.querySelector("#demolish-dialog").open &&
      document.querySelector("#demolish-title").textContent.includes("步兵訓練營"),
      "the dialog names the selected facility");
    const effects = document.querySelector("#demolish-effects").textContent;
    assert(effects.includes("電力 5 / 60 → 0 / 60"),
      `the dialog previews the change in power use (${effects})`);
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
  // Rescue vehicles have their own staffing rules and do not consume combat slots.
  const combatRoster = () => g.units.filter(unit => !unit.dead && !unit.enemy &&
    !unit.allyTroop && unit.autonomousHome == null && unit.type !== "recovery");
  for (let i = 0; i < 26 && (combatRoster().length < 56 || t.saveState().recruits < 60); i++)
    step(36);
  assert(combatRoster().length === 56, `fills the combat force (${combatRoster().length})`);
  assert(t.saveState().recruits === 60, "refills sixty reservists");
  for (const type of ["infantry", "tank", "attackheli", "interceptor", "landing", "carrier", "recovery"])
    assert(g.units.some((unit) => unit.type === type), `automatically produces ${type}`);
  assert(g.buildings.some((building) => building.type === "camp"), "recruiting camp is built");
  combatRoster()[0].dead = true;
  step(15);
  assert(combatRoster().length === 56, "replaces a lost combat unit");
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
  assert(g.units.filter((unit) => !unit.enemy && unit.mode === "attack" && unit.target === 0).length >= 2,
    "訓練完成後，原命令會自動派遣至少兩支部隊");
  for (let i = 0; i < 60 && g.units.filter((unit) => !unit.enemy && unit.mode === "attack" && unit.target === 0).length < 3 && !g.cities[0].owned; i++) step(1);
  assert(g.cities[0].owned || g.units.filter((unit) => !unit.enemy && unit.mode === "attack" && unit.target === 0).length >= 3,
    "不必再次下令，戰線就會得到後續援軍，或已完成佔領");
});
await test("跨海開戰會自動生產登陸艇與陸軍，並執行海運", () => {
  const destination = 20;
  g.cities[destination].owned = false;
  t.selectCity(destination);
  document.querySelector("#attack").click();
  for (let i = 0; i < 70 && !g.units.some((unit) => unit.ferryStage); i++) step(1);
  const ferry = g.units.find((unit) => unit.type === "landing");
  assert(g.buildings.some((building) => building.type === "port"), "port built automatically");
  assert(ferry?.ferryDestination === destination,
    `new ship assigned without another click (${g.units.map((unit) => `${unit.type}/${unit.mode}`).join(", ")}; ${document.querySelector("#attackhint").textContent})`);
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
  useBaseEconomyFixture();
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
  assert(city.owned && city.uprising, "叛軍不能在 30 秒緩衝期內直接改變所有權");
  for (let i = 0; i < 65 && city.uprising; i++) step(1);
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
await test("敵城保有常駐守軍，遇戰快速動員並保留傷勢回營", () => {
  const city = g.cities[0];
  city.fortressTier = 2;
  t.seedCityReserve(0);
  const initial = city.reserveRoster.length;
  assert(initial >= 25 && initial <= 50, "the city has a full strategic roster");
  step(2);
  assert(g.units.length === 12 && city.reserveRoster.length === initial - 12,
    "二級要塞在和平時維持十二支駐軍");
  const intruder = g.addUnit("tank", false, city.x - 50, city.z);
  Object.assign(intruder, { mode: "attack", target: 0, cooldown: 100 });
  step(2);
  const active = g.units.filter((unit) => unit.reserveCity === 0);
  assert(active.length === 22 && city.reserveRoster.length + active.length === initial,
    "前線實際動員至 22 支，每支都從預備隊名冊扣除");
  active[0].hp = active[0].max * 0.5;
  Object.assign(intruder, { mode: "idle", target: null, x: t.base.x, z: t.base.z });
  step(3);
  assert(g.units.filter((unit) => unit.reserveCity === 0).length === 12 && city.reserveRoster.length === initial - 12 &&
    city.reserveRoster.some((entry) => Array.isArray(entry) && entry[0] === active[0].type),
    "surplus reservists return and preserve their condition");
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
  applyForAlliance(0);
  assert(document.querySelector("#attack").disabled && document.querySelector("#suppress").disabled &&
    document.querySelector("#targetdesc").textContent.includes("玩家盟友"), "allied attacks are disabled");
  const guard = Object.assign(g.addUnit("tank", true, city.x, city.z), { mode: "guard", guardCity: 0 });
  const player = g.addUnit("tank", false, city.x + 4, city.z);
  step(2);
  assert(player.hp === player.max && guard.hp === guard.max, "allied units do not fire on one another");
  confirmAction("#leavealliance");
  assert(document.querySelector("#attack").disabled, "撤離期間維持停火");
  step(30.6);
  assert(!document.querySelector("#attack").disabled, "leaving restores the attack control");
});
function openAlliedWarFromDock(joint = false) {
  document.querySelector('[data-tab="alliance"]').click();
  const button = document.querySelector(joint ? '[data-ally-action="ally-joint"]' : '[data-ally-action="ally-assist"]');
  assert(button && !button.disabled, "結盟後，可從聯盟指揮列邀請盟軍助攻");
  button.click();
  const target = document.querySelector(".allied-war-dialog[open] select");
  assert(target && !target.value, "打開邀請不會替玩家指定城市");
  target.value = "1";
  target.dispatchEvent(new Event("change"));
}
function prepareAlliedWar(guardCount = 8, joint = false) {
  const ally = g.cities[0], target = g.cities[1];
  target.owned = false;
  target.scouted = true;
  target.fort = 0;
  target.hp = 1;
  applyForAlliance(0);
  const guards = ["heavy", "tank", "tank", "infantry", "infantry", "infantry", "tank", "apc"].slice(0, guardCount).map((type, index) =>
    Object.assign(g.addUnit(type, true, ally.x + index, ally.z), {
      mode: "guard", guardCity: 0, cooldown: 0, ammo: t.specs[type].ammo,
    }));
  t.selectCity(0);
  openAlliedWarFromDock(joint);
  return { ally, target, guards, dialog: document.querySelector(".allied-war-dialog[open]") };
}
await test("一次邀請通知整個聯盟，少量守軍由各城自行決定", () => {
  const { ally, guards, dialog } = prepareAlliedWar(2);
  const ready = g.cities[2], weak = g.cities[3];
  for (const city of [ready, weak]) Object.assign(city, { owned: false, allianceId: ally.allianceId });
  const extra = [2, 2, 3].map((guardCity) => Object.assign(
    g.addUnit("attackheli", true, g.cities[guardCity].x, g.cities[guardCity].z), { mode: "guard", guardCity },
  ));
  assert(dialog && !dialog.querySelector("[data-decline]"), "the invitation does not choose the ally response");
  dialog.querySelector("[data-join]").click();
  assert(guards.slice(0, 2).filter((unit) => unit.allyTroop).length === 1 &&
    extra.filter((unit) => unit.allyTroop && unit.allyHome === 2).length === 1 &&
    !extra[2].allyTroop, "both two-unit cities join and the lone defender stays home");
  assert(document.querySelector("#toast").textContent.includes(weak.name + "婉拒"), "each ally replies");
  t.inspectUnit(extra[0]);
  const [, , , alliedBars] = t.updateHealthBars();
  assert(alliedBars.count >= 2 && alliedBars.material.color.getHexString() === "38d770" &&
    document.querySelector("#unit-origin").textContent.includes(ready.name),
  "the green allied bar and the unit panel identify the source city");
});
await test("十座盟城共用單一戰場援軍名額，重複邀請不會加派", () => {
  const { ally, dialog } = prepareAlliedWar();
  const alliedCities = [0, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  for (const index of alliedCities.slice(1)) {
    const city = g.cities[index];
    Object.assign(city, { owned: false, allianceId: ally.allianceId, stock: 200 });
    for (let i = 0; i < 5; i++)
      Object.assign(g.addUnit("attackheli", true, city.x, city.z), { mode: "guard", guardCity: index });
  }
  dialog.querySelector("[data-join]").click();
  const deployed = () => g.units.filter((unit) => !unit.dead && unit.allyTroop && unit.target === 1);
  assert(deployed().length === 20, "十座盟城合計不得超過 20 個援軍名額");
  assert(alliedCities.every((index) => g.units.some((unit) => unit.mode === "guard" && unit.guardCity === index)),
    "every city retains its defenders");
  assert(document.querySelector("#toast").textContent.includes("留守（援軍已滿）"),
    "the invitation reports which cities are holding back");
  openAlliedWarFromDock();
  document.querySelector(".allied-war-dialog[open] [data-join]").click();
  assert(deployed().length === 20, "a repeated invitation respects existing deployments");
  deployed()[0].dead = true;
  openAlliedWarFromDock();
  document.querySelector(".allied-war-dialog[open] [data-join]").click();
  assert(deployed().length === 20, "原先留守且符合條件的盟城可補上空出的 1 個援軍名額");
});
await test("交戰只動員前線預備隊，同聯盟後方城市保持駐軍規模", () => {
  const coalition = g.cities.slice(0, 10);
  t.setAllianceCheckDelay(300);
  t.setRivalCheckDelay(300);
  for (const city of coalition)
    Object.assign(city, { owned: false, allianceId: 0, reserveRoster: Array(25).fill("tank") });
  const target = coalition[0];
  Object.assign(g.addUnit("tank", false, target.x + 30, target.z),
    { mode: "attack", target: 0, offsetX: 0, offsetZ: 0, cooldown: 100, hp: 5000, max: 5000 });
  step(2.6);
  const mobilized = (index) => g.units.filter((unit) => !unit.dead && unit.type === "tank" &&
    unit.reserveCity === index).length;
  assert(mobilized(0) === 22 && target.reserveRoster.length === 3,
    "受圍城市應動員至 22 支，預備隊相應扣減");
  assert(coalition.slice(1).every((city, index) => {
    const expected = city.name.includes("首") || city.fortressTier >= 2 ? 12 : 8;
    return mobilized(index + 1) === expected && city.reserveRoster.length === 25 - expected;
  }), "後方盟城只能維持各自的和平駐軍，不會全面動員");
});
await test("城防見底後進攻隊推進射擊敵方聯盟援軍再接管", () => {
  const target = g.cities[0], source = g.cities[1];
  Object.assign(target, { hp: 1, fort: 0, allianceId: 0 });
  Object.assign(source, { owned: false, allianceId: 0 });
  t.setAllianceCheckDelay(300);
  const reinforcement = Object.assign(g.addUnit("infantry", true, target.x + 11, target.z), {
    mode: "alliedSupport", target: 0, guardCity: 1, offsetX: 11, offsetZ: 0, cooldown: 100,
  });
  t.inspectUnit(reinforcement);
  const [, , enemyBars] = t.updateHealthBars();
  const origin = document.querySelector("#unit-origin").textContent;
  assert(enemyBars.count === 1 && origin.includes("敵軍") && origin.includes("聯盟") &&
    origin.includes(source.name) && origin.includes("支援" + target.name), "hostile reinforcements stay red and disclose their mission");
  for (let i = 0; i < 3; i++) Object.assign(g.addUnit("tank", false, target.x - t.specs.tank.range + 1, target.z), {
    mode: "attack", target: 0, offsetX: 0, offsetZ: 0, cooldown: 0,
  });
  step(1);
  assert(!target.owned, "the armed reinforcement still contests the center");
  for (let i = 0; i < 48 && !target.owned; i++) step(0.5);
  assert(reinforcement.hp < reinforcement.max && target.owned,
    "tanks advance into range, hit the allied defender and take the city");
});
await test("空中軍機和已搭載的敵人不會卡住市中心佔領", () => {
  const city = g.cities[0];
  city.hp = 1;
  city.fort = 0;
  const aircraft = g.addUnit("interceptor", true, city.x, city.z);
  const passenger = Object.assign(g.addUnit("infantry", true, city.x, city.z), { mode: "aboard" });
  t.capture(city);
  assert(city.owned && !aircraft.dead && !passenger.dead, "only active ground defenders can contest");
});
await test("盟友接受參戰後可真實攻城並返回原城", () => {
  const { target, guards, dialog } = prepareAlliedWar();
  dialog.querySelector("[data-join]").click();
  const squad = g.units.filter((unit) => unit.allyTroop);
  assert(squad.length === 5 && guards.filter((unit) => unit.enemy).length === 3 &&
    squad.every((unit) => unit.allyHome === 0 && unit.target === 1), "八支守軍最多出五支，至少留三支駐防");
  assert(document.querySelector("#army").textContent.startsWith("0 /"),
    "allied troops do not consume the player's command capacity");
  squad.forEach((unit, index) => Object.assign(unit, {
    x: target.x - 4 - index, z: target.z + index * 0.5, cooldown: 0,
  }));
  step(4);
  assert(target.owned && squad.every((unit) => unit.mode === "allyReturn"),
    "allied force participates in the real capture and starts its return journey");
  step(8);
  assert(squad.every((unit) => unit.enemy && !unit.allyTroop && unit.mode === "guard" && unit.guardCity === 0),
    "surviving troops return to their original city garrison");
});
await test("接受共同佔領後盟軍留守並分享一半城市收入", () => {
  const { target, dialog } = prepareAlliedWar(8, true);
  dialog.querySelector("[data-joint]").click();
  const squad = g.units.filter((unit) => unit.allyTroop);
  squad.forEach((unit, index) => Object.assign(unit, {
    x: target.x - 4 - index, z: target.z + index * 0.5, cooldown: 0,
  }));
  t.capture(target);
  const garrison = squad.find((unit) => unit.jointOccupation && unit.mode === "guard");
  assert(target.owned && target.sharedBy === 0 && garrison?.guardCity === 1 &&
    squad.filter((unit) => unit.mode === "allyReturn").length === squad.length - 1,
    `a joint occupation leaves one allied guard in the captured city (owned ${target.owned}, shared ${target.sharedBy}, squad ${squad.map((unit) => `${unit.mode}/${unit.target}/${unit.allyTroop}/${unit.jointOccupation}/${unit.allyHome}/${unit.guardCity}`).join(",")}, hp ${target.hp}, fort ${target.fort})`);
  t.selectCity(1);
  const sharedIncome = t.income();
  garrison.jointOccupation = false;
  const exclusiveIncome = t.income();
  garrison.jointOccupation = true;
  const tierMultiplier = target.fortressTier === 3 ? 1.75 : target.fortressTier === 2 ? 1.35 : 1;
  assert(document.querySelector("#targetdesc").textContent.includes("共同駐守") &&
    Math.abs(exclusiveIncome - sharedIncome - target.reward * tierMultiplier / 2) < 0.01,
    "共同駐防應從這座城市分出五成收入，不改變其他城市收入");
  const snapshot = t.snapshot();
  const backup = readCampaignFile(JSON.stringify({ format: "war-clash-campaign", version: 1,
    campaign: { ...snapshot, money: t.saveState().money, time: t.saveState().time,
      supplyStock: t.saveState().supplyStock, upgradeLevel: 0,
      buildings: [{ type: "hq", x: -195, z: 65, hp: 1000 }] } }));
  assert(backup.cities[1].sharedBy === 0 && backup.units.some((unit) => unit.allyTroop && unit.jointOccupation),
    "backup preserves shared occupation and allied unit allegiance");
  t.save();
  const persisted = JSON.parse(t.serializedCampaign(false));
  assert(persisted.cities[1].sharedBy === 0 && persisted.units.some((unit) => unit.allyTroop && unit.jointOccupation),
    `regular campaign save persists joint garrison state too (shared=${persisted.cities[1].sharedBy}, units=${persisted.units.map((unit) => `${unit.mode}/${unit.allyTroop}/${unit.jointOccupation}/${unit.guardCity}`).join(",")})`);
});
await test("結盟城市會出兵保護正在遭襲的玩家領地", () => {
  applyForAlliance(0);
  const target = g.cities[1];
  g.cities[2].owned = false;
  const guards = [0, 1, 2].map((i) => Object.assign(
    g.addUnit(i === 0 ? "attackheli" : "tank", true, target.x + 1, target.z + i),
    { mode: "guard", guardCity: 0, cooldown: 0 }));
  const raiders = [0, 1].map((i) => Object.assign(
    g.addUnit("tank", true, target.x - 5, target.z + i), { mode: "raid", target: 1, guardCity: 2, raidGroup: 99 }));
  t.setRaidsAllowed(true);
  t.setLastRaidTime(t.saveState().time);
  t.setAllianceCheckDelay(0);
  step(3);
  assert(guards.some((unit) => unit.mode === "alliedSupport" && unit.target === 1) &&
    raiders.some((unit) => unit.hp < unit.max),
    `player coalition: ${guards.map((unit) => [unit.mode, unit.target])}, raiders: ${raiders.map((unit) => [unit.mode, unit.hp])}`);
});
await test("玩家可拒絕或接受電腦城市送來的結盟邀請", () => {
  const [ineligible, city, member] = g.cities;
  // 維持外交對象不受經濟獨立事件影響，並確認次等盟城不得發出邀請。
  Object.assign(ineligible, { allianceId: 1, allianceChangedAt: Infinity, stock: 0, aiSubordinate: true });
  for (const ally of [city, member])
    Object.assign(ally, { owned: false, allianceId: 1, allianceChangedAt: Infinity, stock: 0 });
  t.selectCity(1);
  step(100);
  assert(!document.querySelector("#rejectalliance").hidden, "the incoming alliance displays both choices");
  document.querySelector("#rejectalliance").click();
  assert(document.querySelector("#allianceoffer").hidden && !document.querySelector("#attack").disabled,
    "rejection does not change military access");
  // 拒絕冷卻 120 秒，外交輪詢的下一個週期最多再等 10 秒。
  for (let i = 0; i < 145 && document.querySelector("#allianceoffer").hidden; i++) step(1);
  assert(!document.querySelector("#allianceoffer").hidden, "a later invitation can still arrive");
  document.querySelector("#allianceoffer").click();
  assert(!document.querySelector("#action-confirm-dialog").open, "接受邀請不應再確認");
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
  const away = {x:support.x,z:support.z};
  lead.mode = "idle";
  lead.target = null;
  step(0.2);
  assert(support.mode === "alliedDefenseReturn" && support.guardCity === 1 &&
    Math.hypot(support.x-away.x,support.z-away.z) < 1.5, "守軍從原位撤回，不跳回 C 城");
  t.updateHealthBars();
  assert(support.mesh.visible,"撤離中的增援仍要顯示");
  for(let i=0;i<60 && support.mode==="alliedDefenseReturn";i++) {
    const prev={x:support.x,z:support.z};
    step(0.25);
    assert(Math.hypot(support.x-prev.x,support.z-prev.z)<2.5,"行軍過程沒有座標跳位");
  }
  assert(support.mode==="guard" && support.guardCity===1,"到達前不算入留守兵力");
});
await test("聯盟可跨島擴張，城市標籤顯示目前的成員數", () => {
  const [first, second] = g.cities;
  const distance = (city) => Math.min(...[first, second].map((home) => Math.hypot(city.x - home.x, city.z - home.z)));
  const overseas = g.cities.filter((city) => t.cityIsland(city) !== t.cityIsland(first))
    .sort((a, b) => distance(a) - distance(b))[0];
  assert(overseas && distance(overseas) <= 560, "應有位於外交範圍內的跨島城邦");
  second.owned = false;
  step(45.2);
  assert(first.allianceId != null && first.allianceId === second.allianceId, "鄰近兩城應先建立同盟");
  overseas.owned = false;
  overseas.hp = overseas.max * 0.5;
  for (let i = 0; i < 8 && first.allianceId !== overseas.allianceId; i++) step(10);
  assert(first.allianceId === overseas.allianceId &&
    overseas.label.querySelector(".city-alliance").textContent.includes("（3城"),
    "a cross-island member joins and the on-map badge counts all three cities");
  second.owned = true;
  t.selectCity(overseas.index);
  assert(overseas.label.querySelector(".city-alliance").textContent.includes("（2城"),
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
  for (const city of g.cities) city.owned = true;
  const pairs = [[5, 6], [13, 14]];
  for (const [source, target] of pairs) {
    g.cities[source].owned = false;
    g.cities[target].owned = false;
    for (const [index, types] of [[source, ["attackheli", "heavy", "tank", "infantry"]], [target, ["heavy"]]]) {
      const city = g.cities[index];
      city.owned = false;
      for (const type of types)
        Object.assign(g.addUnit(type, true, city.x, city.z), { mode: "guard", guardCity: index });
    }
  }
  t.setRivalCheckDelay(0);
  step(0.1);
  const scouts = g.units.filter((unit) => unit.mode === "rivalScout");
  assert(scouts.length === 2 && scouts[0].target !== scouts[1].target, `two independent scouting parties deploy (${scouts.map((unit) => `${unit.guardCity}->${unit.target}`).join(",")}; enemy cities=${g.cities.map((city,index)=>city.owned?null:[index,city.allianceId,g.units.filter(unit=>unit.enemy&&!unit.dead&&unit.guardCity===index).length]).filter(Boolean)})`);
  const [ended, survivingTarget] = scouts.map((unit) => unit.target);
  const activeTargets = () => new Set(g.units.filter((unit) =>
    unit.mode === "rivalAttack").map((unit) => unit.target));
  for (let i = 0; i < 30 && activeTargets().size < 2; i++) step(1);
  assert(activeTargets().has(ended) && activeTargets().has(survivingTarget),
    "both fronts independently advance from scouting to assault");
  const survivingArmy = g.units.filter((unit) => unit.mode === "rivalAttack" && unit.target === survivingTarget);
  g.cities[ended].owned = true;
  step(0.2);
  assert(survivingArmy.length >= 2 &&
    survivingArmy.every((unit) => unit.mode === "rivalAttack" && unit.target === survivingTarget) &&
    g.units.every((unit) => unit.mode !== "rivalAttack" || unit.target === survivingTarget),
    "the surviving front launches its own assault");
});
await test("獨立城市先偵查對手，再由現有駐軍交戰", () => {
  t.setAllianceCheckDelay(250);
  for (const city of g.cities) city.owned = true;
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
  t.setRivalCheckDelay(0);
  step(0.1);
  const scout = g.units.find((unit) => unit.mode === "rivalScout");
  assert(scout?.target === 6 && !g.units.some((unit) => unit.mode === "rivalAttack"),
    `a scout leaves before the attack (scout=${scout && `${scout.guardCity}->${scout.target}`}; enemy cities=${g.cities.map((city,index)=>city.owned?null:[index,city.allianceId,g.units.filter(unit=>unit.enemy&&!unit.dead&&unit.guardCity===index).length]).filter(Boolean)})`);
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
await test("敵方聯盟偵查並攻擊玩家城市，守軍可攔截且失守城成為新前線", () => {
  t.setAllianceCheckDelay(350);
  for (const city of g.cities) city.owned = true;
  const source = g.cities[0], target = g.cities[1];
  source.owned = false;
  target.owned = true;
  target.scouted = true;
  target.hp = 70;
  const defenders = ["tank", "infantry"].map((type) =>
    Object.assign(g.addUnit(type, false, target.x, target.z), { mode: "guard", guardCity: 1, cooldown: 0 }));
  const attackers = ["heavy", "tank", "tank", "infantry", "infantry", "apc"].map((type) =>
    Object.assign(g.addUnit(type, true, source.x, source.z), { mode: "guard", guardCity: 0, cooldown: 0 }));
  const reserveBefore = g.cities[1].reserveRoster?.length ?? 0;
  t.setRaidsAllowed(true);
  t.setRivalCheckDelay(0);
  step(0.1);
  const missionUnits = attackers.filter((unit) => ["rivalScout", "rivalAttack"].includes(unit.mode));
  assert(missionUnits.length > 0 && missionUnits.every((unit) => unit.target === 1),
    `enemy coalition starts a real scout/attack mission against nearby player territory (units=${attackers.map((unit) => `${unit.mode}->${unit.target}`).join(",")}; owned=${g.cities.map((city,index)=>city.owned?index:null).filter(x=>x!==null)}; missions=${JSON.stringify(t.saveState().rivalMissions)})`);
  assert(attackers.filter((unit) => unit.mode === "guard" && unit.guardCity === 0).length >= 2,
    "the attacker keeps a defensive force at home");
  for (let i = 0; i < 240 && target.owned; i++) step(0.5);
  assert(defenders.some((unit) => unit.hp < unit.max) || !target.owned,
    "player garrison engages the advancing rival coalition");
  if (!target.owned) {
    assert(g.units.some((unit) => unit.enemy && unit.guardCity === 1 && unit.mode === "guard") &&
      (g.cities[1].reserveRoster?.length ?? 0) >= reserveBefore,
      "the occupied city becomes an enemy outpost with a seeded reserve");
  }
});
await test("反攻須經玩家同意，和平守軍原地待命", () => {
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
  assert(distance < 0.05, "和平守軍應留在原地，不耗費巡邏移動");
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
  }
});
await test("港口只能占用預定泊位一次，重複建造不扣款", () => {
  const auto = document.querySelector("#autobuild");
  auto.click();
  try {
    const port = () => document.querySelector('#cards [data-item="port"]');
    const startingMoney = t.saveState().money;
    port().click();
    assert(g.buildings.filter((building) => building.type === "port").length === 1, "first port built");
    assert(t.saveState().money === startingMoney - t.buildSpecs.port.cost, "first port charged once");
    port().click();
    assert(g.buildings.filter((building) => building.type === "port").length === 1, "second port rejected");
    assert(t.saveState().money === startingMoney - t.buildSpecs.port.cost, "duplicate port not charged");
  } finally {
    auto.click();
  }
});
await test("軍事港口會避開受阻泊位，並能在已佔領外島興建", () => {
  const auto = document.querySelector("#autobuild");
  auto.click();
  try {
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
  } finally {
    auto.click();
  }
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
  assert(depot.hp === 0 && g.buildings.includes(depot) && depot.foundation && count() === "已建 0 座",
    "destroyed facilities leave foundations and no longer count as operating buildings");
});
await test("84 座城市與 29 塊陸地座標及全圖視野正確", () => {
  assert(g.cities.length === 84, "city count");
  assert(g.islands.length === 35, "island count");
  const { minX, maxX, minZ, maxZ } = t.mapBounds;
  for (const city of g.cities) {
    assert(t.landAt(city.x, city.z), `${city.name} lies on land`);
    assert(city.x > minX && city.x < maxX && city.z > minZ && city.z < maxZ,
      `${city.name} lies inside navigable bounds`);
  }
  assert(document.querySelectorAll("#targetcity option").length === 84, "all cities are selectable");
  document.querySelector("#overview").click();
  assert(t.citiesFitViewport(), "all cities fit the overview camera");
  document.querySelector("#homeview").click();
});
await test("戰役備份保留 36 與 60 城舊存檔並接受 84 城新存檔", () => {
  const city = { hp: 100, fort: 50, owned: false, scouted: false, stock: 500 };
  const state = {
    version: 3, money: 4200, time: 10, supplyStock: 900, upgradeLevel: 0,
    buildings: [{ type: "hq", x: -195, z: 65, hp: 1000 }],
    cities: Array.from({ length: 36 }, () => ({ ...city })), units: [],
  };
  const backup = (campaign) => readCampaignFile(JSON.stringify({
    format: "war-clash-campaign", version: 1, campaign,
  }));
  assert(backup(state).cities.length === 36 && backup(state).cities.every((record) => record.sharedBy === undefined),
    "legacy 36-city save stays valid without new optional fields");
  const legacy60 = { ...state, cities: [...state.cities, ...Array.from({ length: 24 }, () => ({ ...city }))] };
  assert(backup(legacy60).cities.length === 60, "legacy 60-city save stays valid");
  const expanded = { ...legacy60, cities: [...legacy60.cities, ...Array.from({ length: 24 }, () => ({ ...city }))] };
  assert(backup(expanded).cities.length === 84, "new 84-city save is accepted");
  let rejectedIntermediate = false;
  try { backup({ ...expanded, cities: expanded.cities.slice(0, 83) }); }
  catch { rejectedIntermediate = true; }
  assert(rejectedIntermediate, "unsupported intermediate save size is rejected");
});
await test("60 城舊戰役遷移至 84 城時保留進度並建立未佔領新城市", () => {
  const cities = Array.from({ length: 84 }, (_, index) => ({
    max: 200 + index, maxfort: 80 + index, owned: true, scouted: true, hp: 1,
    fort: 1, stock: 100, stability: 70,
  }));
  const savedCities = Array.from({ length: 60 }, (_, index) => ({
    hp: 40 + index, fort: 20 + index, owned: index < 4,
    scouted: true, stock: 600 + index,
  }));
  restoreCityRecords(cities, savedCities);
  assert(cities[0].owned && cities[0].hp === 40 && cities[59].stock === 659 &&
    cities[0].sharedBy === undefined && cities[59].sharedBy === undefined,
    "legacy 60-city progress is retained without shared garrisons");
  assert(cities[60].owned === false && cities[60].scouted === false &&
    cities[60].hp === cities[60].max && cities[60].fort === cities[60].maxfort &&
    cities[60].stock === 500 && cities[60].stability === undefined,
    "new outer-ring cities get a clean neutral state");
  assert(cities[83].owned === false && cities[83].hp === cities[83].max,
    "all 24 new cities are initialized");
});
await test("40 型獨立模型均有有效幾何、邊界與材質", () => {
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
  assert(count === 40, `目前遊戲規格有 ${count} 型，不是預期的 40 型`);
});
await testWithoutCameraCull("敵軍超過 260 支仍可部署完整玩家編制並保留戰役存檔", () => {
  for (let i = 0; i < 300; i++) g.addUnit("tank", true, 150, 80);
  assert(g.units.length === 300, "enemy deployments do not share the player cap");
  for (let i = 0; i < 70; i++) g.addUnit("tank");
  assert(g.units.filter((unit) => !unit.enemy).length === 56, "friendly cap");
  assert(g.units.length === 356, "both forces keep their full count");
  assert(g.addUnit("tank", true, 150, 80), "enemy deployments continue after player slots are full");
  g.units.find((unit) => !unit.enemy).originCity = 1;
  const campaign = JSON.parse(t.serializedCampaign());
  const restored = readCampaignFile(JSON.stringify({ format: "war-clash-campaign", version: 1, campaign }));
  t.loadCampaignState(restored);
  assert(g.units.length === 357, "campaign export and load preserve all units");
  assert(g.units.some((unit) => !unit.enemy && unit.originCity === 1), "unit provenance survives export and reload");
  for (const unit of g.units) {
    unit.mode = "guard";
    unit.lastCombatAt = g.getState().time;
  }
  const [backgrounds, , enemyBars] = t.updateHealthBars();
  assert(backgrounds.count === 357 && enemyBars.count === 301,
    `visible units above the former world cap receive health bars (${backgrounds.count}/${enemyBars.count})`);
});
await test("敵城以資源補充預備隊，缺彈部隊使用盟城庫存", () => {
  const home = g.cities[0], ally = g.cities[1];
  Object.assign(home, { owned: false, stock: 400, allianceId: 0, reserveRoster: [] });
  Object.assign(ally, { owned: false, stock: 100, allianceId: 0, reserveRoster: [] });
  for (const facility of home.facilities) facility.hp = facility.max;
  if (!t.cityTrainingFacility(home, "infantry")) t.addCityFacility(home, "camp");
  const camp = t.cityTrainingFacility(home, "infantry");
  assert(camp, "the city has an operational local training camp");
  t.enableRivalCityEconomy();
  step(1 / 30);
  assert(home.cityTraining?.type === "infantry" && home.stock < 400,
    "the city pays for local infantry training");
  assert(home.reserveRoster.length === 0 && !g.units.some(unit => !unit.dead && unit.guardCity === home.index && unit.type === "infantry"),
    "local production does not deploy infantry immediately");
  assert(ally.reserveRoster.length === 0 && !ally.cityTraining && ally.stock > 100,
    "a low-stock city saves its production");
  step(12.2);
  const newDefender = g.units.find(unit => !unit.dead && unit.guardCity === home.index && unit.type === "infantry");
  assert(newDefender && Math.hypot(newDefender.x - camp.x, newDefender.z - camp.z) < 12,
    "the trained infantry deploys from the local camp after the training period");
  home.stock = 0;
  const stock = ally.stock;
  const unit = Object.assign(g.addUnit("tank", true, ally.x, ally.z), {
    mode: "guard", guardCity: 0, ammo: 0,
  });
  step(1 / 30);
  assert(unit.ammo > 0 && ally.stock < stock, "a unit draws ammunition from a stocked allied depot");
});
await test("單一預備隊不會自動出擊，三支可集結協同推進", () => {
  g.addUnit("tank");
  assert(!t.order("attack", 0, 3, true) && g.units.every((u) => u.target === null),
    "單支預備隊不可自動出擊");
  g.addUnit("apc");
  g.addUnit("tank");
  t.order("attack", 0, 3, true);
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
  useBaseEconomyFixture();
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
await test("外島失能戰車由航母運送救援拖車，拖回本島維修", () => {
  t.setAutoMuster(true);
  const target = g.cities[19];
  let ship = Object.assign(g.addUnit("carrier", false, t.ferryDock.x, t.ferryDock.z),
    { mode: "idle" });
  let truck = Object.assign(g.addUnit("recovery", false, t.base.x, t.base.z), { mode: "idle" });
  g.cities[19].owned = false;
  let victim = g.addUnit("tank", false, target.x, target.z);
  victim.hp = 1;
  victim.disabled = true;
  victim.mode = "disabled";
  const stages = new Set();
  let resumed = false;
  // 回船階段有時只佔一幀，逐步採樣而不是每半秒採樣。
  for (let i = 0; i < 9000 && (victim.disabled || ship.recoveryMission); i++) {
    t.simulate(1 / 30);
    stages.add(ship.ferryStage);
    if (!resumed && ship.ferryStage === "rescueWaiting") {
      const campaign = JSON.parse(t.serializedCampaign());
      const restored = readCampaignFile(JSON.stringify({ format: "war-clash-campaign", version: 1, campaign }));
      t.loadCampaignState(restored);
      ship = g.units.find((unit) => unit.recoveryMission);
      assert(ship?.ferryStage === "rescueWaiting" && ship.rescueTruck.rescuePickup,
        "loading a portable backup restores the deployed truck and rendezvous");
      truck = ship.rescueTruck;
      victim = ship.rescueVictim;
      resumed = true;
    }
  }
  assert(["rescueDeparture", "rescueToIsland", "rescueWaiting", "rescueBoarding", "rescueReturn"]
    .every((stage) => stages.has(stage)), `救援應歷經登船、去程、拖運與返港，實際階段：${[...stages].join("、")}`);
  assert(!victim.disabled && ["repair", "idle"].includes(victim.mode) && !ship.recoveryMission,
    `ferry recovery finishes; stage ${ship.ferryStage}, truck ${truck.mode}/${truck.x.toFixed(1)} towing=${truck.tow===victim}, pickup=${JSON.stringify(truck.rescuePickup)}, victim ${victim.mode}/${victim.x.toFixed(1)}`);
  assert(Math.hypot(victim.x - t.base.x, victim.z - t.base.z) < 40,
    `recovered casualty reaches the home repair facility by ferry (victim=${victim.x.toFixed(1)}/${victim.z.toFixed(1)}, base=${t.base.x}/${t.base.z})`);
});
await test("敵軍航母運送救援拖車到外島並回到本城維修", () => {
  const home = g.cities[4], target = g.cities[19];
  home.owned = false;
  home.facilities[0].hp = home.facilities[0].max;
  const ship = Object.assign(g.addUnit("carrier", true, home.landingPosition.x, home.landingPosition.z),
    { mode: "guard", guardCity: 4 });
  const repair = home.facilities[0];
  const truck = Object.assign(g.addUnit("recovery", true, repair.x, repair.z),
    { mode: "guard", guardCity: 4 });
  const victim = Object.assign(g.addUnit("tank", true, target.x, target.z),
    { mode: "disabled", guardCity: 4, disabled: true, hp: 1 });
  step(0.1);
  assert(ship.rescueTruck === truck && truck.mode === "embarking", "enemy carrier dispatch is physical");
  for (let i = 0; i < 460 && victim.disabled; i++) step(0.5);
  assert(!victim.disabled && !ship.recoveryMission && victim.guardCity === 4 &&
    Math.hypot(victim.x - repair.x, victim.z - repair.z) < 8,
    `enemy completes the sea and land legs (${ship.ferryStage}, ${truck.mode})`);
});
await test("盟軍航母可救外島的同盟城市載具並在讀檔後繼續航行", () => {
  const home = g.cities[4], ally = g.cities[2], target = g.cities[19];
  Object.assign(home, { owned: false, allianceId: 4 });
  Object.assign(ally, { owned: false, allianceId: 4 });
  const repair = home.facilities[0];
  repair.hp = repair.max;
  Object.assign(g.addUnit("carrier", true, home.landingPosition.x, home.landingPosition.z),
    { mode: "guard", guardCity: 4 });
  Object.assign(g.addUnit("recovery", true, repair.x, repair.z), { mode: "guard", guardCity: 4 });
  Object.assign(g.addUnit("tank", true, target.x, target.z),
    { mode: "disabled", guardCity: 2, disabled: true, hp: 1 });
  step(0.1);
  const campaign = JSON.parse(t.serializedCampaign());
  t.loadCampaignState(readCampaignFile(JSON.stringify({ format: "war-clash-campaign", version: 1, campaign })));
  const ship = g.units.find((unit) => unit.type === "carrier");
  const victim = g.units.find((unit) => unit.type === "tank");
  assert(ship.rescueVictim === victim && ship.recoveryMission, "allied casualty is still assigned after reload");
  for (let i = 0; i < 460 && victim.disabled; i++) step(0.5);
  assert(!victim.disabled && victim.guardCity === 2 && !ship.recoveryMission,
    "the allied carrier returned the casualty to its repair depot");
});
await test("救援航母在海上損毀會清除任務與拖救預約", () => {
  t.setAutoMuster(true);
  const target = g.cities[19];
  const ship = Object.assign(g.addUnit("carrier", false, t.ferryDock.x, t.ferryDock.z), { mode: "idle" });
  const truck = g.addUnit("recovery", false, t.ferryDock.inland.x, t.ferryDock.inland.z);
  const victim = Object.assign(g.addUnit("tank", false, target.x, target.z),
    { mode: "disabled", disabled: true, hp: 1 });
  for (let i = 0; i < 30 && ship.ferryStage !== "rescueToIsland"; i++) step(0.5);
  assert(ship.ferryStage === "rescueToIsland" && truck.mode === "aboard", "truck embarked before the loss");
  ship.dead = true;
  step(0.1);
  assert(!g.units.includes(ship) && !g.units.includes(truck) && victim.disabled && !victim.recoveryTransport,
    "the lost ship and embarked truck are removed and the casualty can be rescued again");
});
for (const interruption of ["目標恢復", "拖車失能"]) {
  await test(`外島救援遇到${interruption}會解除拖救預約`, () => {
    t.setAutoMuster(true);
    const city = g.cities[19];
    city.owned = false;
    const ship = Object.assign(g.addUnit("carrier", false, t.ferryDock.x, t.ferryDock.z), { mode: "idle" });
    const truck = Object.assign(g.addUnit("recovery", false, t.base.x, t.base.z), { mode: "idle" });
    const victim = Object.assign(g.addUnit("tank", false, city.x, city.z),
      { mode: "disabled", disabled: true, hp: 1 });
    for (let i = 0; i < 350 && ship.ferryStage !== "rescueWaiting"; i++) step(0.5);
    assert(ship.ferryStage === "rescueWaiting" && ship.rescueTruck === truck,
      "the original truck has disembarked before the interruption");
    t.setAutoMuster(false);
    if (interruption === "目標恢復") Object.assign(victim, { disabled: false, mode: "idle", hp: victim.max });
    else Object.assign(truck, { disabled: true, mode: "disabled", hp: 1 });
    step(0.1);
    assert(!ship.recoveryMission && !truck.recoveryTransport && !victim.recoveryTransport &&
      !truck.tow && !victim.beingTowed, "cancellation releases both vehicles");
    assert(interruption === "目標恢復" ? !victim.disabled : victim.disabled,
      "the game keeps the casualty's real condition after cancellation");
  });
}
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
await test("佔領後接管城市軍事設施並使用當地庫存", () => {
  useBaseEconomyFixture();
  const city = g.cities[0];
  city.owned = false;
  city.uprising = false;
  city.scouted = false;
  city.stock = 123;
  const facility = city.facilities[0];
  facility.hp = facility.max;
  assert(facility && facility.type === "camp", "the city has its modeled military facility");
  t.selectCity(0);
  assert(!facility.mesh.visible, "unscouted facility is hidden");
  assert(!document.querySelector("#traininginfo").textContent.includes("城市設施加速"),
    "unowned facilities do not advertise production bonuses");
  t.capture(city);
  assert(facility.mesh.visible, "capture reveals the city's existing facility");
  assert(city.stock === 123, "local stock is available after capture");
  const before = city.stock;
  const consumed = g.test.consumeFacilityStock(facility, 23);
  assert(consumed === 23 && city.stock === before - 23, "local facility consumes its own city's stock");
  const train = [...document.querySelectorAll(".quicktools button")]
    .find((button) => button.textContent === "訓練步兵 $90");
  train.click();
  const campaign = JSON.parse(t.serializedCampaign());
  const exported = readCampaignFile(JSON.stringify({ format: "war-clash-campaign", version: 1, campaign }));
  assert(exported.training[0].facilityCity === 0 && exported.cities[0].facilities[0].hp === facility.max,
    "portable saves retain the city training queue and the facility state");
  step(7.8);
  assert(!g.units.some((unit) => unit.type === "infantry"), "the local training timer has not yet completed");
  step(0.4);
  const infantry = g.units.find((unit) => unit.type === "infantry");
  assert(infantry && Math.hypot(infantry.x - facility.x, infantry.z - facility.z) < 3,
    "the captured camp deploys troops locally after eight seconds");
  facility.hp = 0;
  step(1 / 30);
  assert(!facility.mesh.visible, "destroyed city facility is hidden");
  city.owned = false;
});
await test("接管維修中心與軍備廠後使用各城的庫存", () => {
  useBaseEconomyFixture();
  const repairCity = g.cities[4], factoryCity = g.cities[2];
  const repair = repairCity.facilities[0], arms = factoryCity.facilities[0];
  repair.hp = repair.max;
  arms.hp = arms.max;
  factoryCity.stock = 100;
  repairCity.stock = 100;
  const tank = g.addUnit("tank", false, repair.x, repair.z);
  tank.hp = tank.max * 0.25;
  const damaged = tank.hp;
  const globalStock = t.saveState().supplyStock;
  step(1);
  assert(tank.hp > damaged && repairCity.stock < 100, "repairs consume the city's stock");
  assert(factoryCity.stock >= 103.9 && t.saveState().supplyStock < globalStock + 1.1,
    "captured arms production refills the local depot");
});
await test("方案B政策互斥：自治城市與軍事據點互斥，匯出保留完整狀態", () => {
  const city = g.cities[1];
  t.selectCity(1);
  document.querySelector("#outpost").click();
  assert(city.outpost && !city.autonomous, "outpost established exclusively");
  confirmAction("#autonomous");
  assert(city.autonomous && !city.outpost && city.stability >= 70, "promotion establishes autonomy and clears outpost");
  const campaign = JSON.parse(t.serializedCampaign());
  const restored = readCampaignFile(JSON.stringify({ format: "war-clash-campaign", version: 1, campaign }));
  assert(restored.cities[1].autonomous && !restored.cities[1].outpost,
    "campaign export preserves exclusive autonomy status");
  const recruits = t.saveState().recruits;
  const local = document.querySelector("#localrecruits");
  local.click();
  assert(local.disabled && local.textContent.includes("自治城市不徵調") &&
    t.saveState().recruits === recruits, "autonomy blocks local conscription");
  confirmAction("#outpost");
  assert(city.outpost && !city.autonomous && !local.disabled, "re-establishing outpost clears autonomy and restores local recruitment");
  document.querySelector("#outpost").click();
  assert(!city.outpost && local.disabled, "removal withdraws the outpost and recruitment");
});
await test("自治軍以本地預備隊立即支援，玩家駐軍不用被調走", () => {
  const home = g.cities[1], target = g.cities[0];
  home.reserveRoster = ["tank", "heavy", "apc", "attackheli", "infantry"];
  t.selectCity(1);
  document.querySelector("#autonomous").click();
  const stationed = g.units.filter((unit) => unit.autonomousHome === 1);
  assert(stationed.length === 4 && home.reserveRoster.length === 1 &&
    document.querySelector("#army").textContent.startsWith("0 / "),
    "local formations use the city's roster and no player slots");
  const guard = Object.assign(g.addUnit("tank", false, home.x, home.z), { guardCity: 1, mode: "guard" });
  const attacker = Object.assign(g.addUnit("tank", false, target.x + 35, target.z),
    { mode: "attack", target: 0, cooldown: 100 });
  step(0.1);
  assert(stationed[0].mode === "guard" && stationed.slice(1).every((unit) =>
    unit.mode === "autonomousSupport" && unit.target === 0) && guard.mode === "guard",
    "only local troops immediately march to the battle");
  attacker.mode = "idle";
  attacker.target = null;
  for (let i = 0; i < 6 && stationed.some((unit) => unit.mode !== "guard"); i++) step(0.5);
  assert(stationed.every((unit) => unit.mode === "guard" && unit.guardCity === 1),
    "ending the operation returns the reinforcements to their city");
});
await test("玩家城市遭襲時，自治軍優先協防並保留獨立軍籍", () => {
  const home = g.cities[1], defended = g.cities[3], enemy = g.cities[0];
  home.reserveRoster = ["tank", "tank", "heavy", "apc"];
  t.selectCity(1);
  document.querySelector("#autonomous").click();
  t.setRaidsAllowed(true);
  for (let i = 0; i < 2; i++)
    Object.assign(g.addUnit("tank", true, enemy.x, enemy.z + i),
      { mode: "raid", target: 3, raidGroup: 22, guardCity: 0 });
  step(0.1);
  const campaign = JSON.parse(t.serializedCampaign());
  const restored = readCampaignFile(JSON.stringify({ format: "war-clash-campaign", version: 1, campaign }));
  t.loadCampaignState(restored);
  assert(defended.owned && g.units.filter((unit) => unit.autonomousHome === 1 &&
    unit.guardCity === 1 && unit.mode === "autonomousSupport" && unit.target === 3).length === 3,
    "immediate allied defenders remain assigned through save import");
});
await test("罕見的自治城市叛變由自己的部隊奪取市中心", () => {
  const city = g.cities[1];
  city.reserveRoster = ["tank", "heavy", "apc", "infantry", "aa"];
  t.selectCity(1);
  document.querySelector("#autonomous").click();
  const soldiers = g.units.filter((unit) => unit.autonomousHome === 1);
  step(5);
  assert(city.stability === 100 && !city.uprising, "自治城市不會因被動穩定度下降而叛變");
  t.triggerCityUprising(1, g.cities[0]);
  assert(city.owned && city.uprising && soldiers.every((unit) =>
    unit.enemy && unit.mode === "uprising" && unit.target === 1),
    "the same independent army switches allegiance at the start of the rebellion");
  step(8);
  assert(city.owned && city.uprising, "自治城叛軍同樣須等待佔領緩衝時間");
  for (let i = 0; i < 60 && city.uprising; i++) step(1);
  assert(!city.owned && !city.autonomous && city.reserveRoster.includes("aa") &&
    soldiers.some((unit) => unit.guardCity === 1 && unit.mode === "guard"),
    "rebel forces must reach the center and retain their reserves after independence");
});
await test("自治軍可派本城空軍跨島支援，陸軍留守", () => {
  const home = g.cities[1], objective = g.cities[19];
  home.reserveRoster = ["tank", "heavy", "apc", "attackheli"];
  objective.owned = false;
  t.selectCity(1);
  document.querySelector("#autonomous").click();
  Object.assign(g.addUnit("attackheli", false, objective.x + 22, objective.z),
    { mode: "attack", target: 19, cooldown: 100 });
  for (let i = 0; i < 30 && !g.units.some(unit => unit.autonomousHome === 1 &&
      unit.type === "attackheli" && unit.mode === "autonomousSupport"); i++) step(0.5);
  const garrison = g.units.filter((unit) => unit.autonomousHome === 1);
  assert(garrison.some((unit) => unit.type === "attackheli" && unit.mode === "autonomousSupport" && unit.target === 19) &&
    garrison.filter((unit) => t.specs[unit.type].domain === "land").every((unit) => unit.mode === "guard"),
    "only the city's operational aircraft crosses the sea");
});
await test("敵軍救援車沿陸路拖回同城失能載具並消耗維修庫存", () => {
  const city = g.cities[4];
  city.owned = false;
  const repair = city.facilities[0];
  repair.hp = repair.max;
  assert(repair.type === "repair", "fixture has a working repair center");
  const truck = Object.assign(g.addUnit("recovery", true, repair.x, repair.z),
    { mode: "guard", guardCity: 4 });
  const tank = Object.assign(g.addUnit("tank", true, repair.x + 12, repair.z),
    { mode: "disabled", disabled: true, hp: 1, guardCity: 4 });
  step(0.1);
  assert(truck.tow === tank && tank.disabled, "the truck must travel before it can tow");
  step(14);
  assert(!tank.disabled && tank.hp > 10 && city.stock < 500, "the enemy tank is recovered and repaired using local stock");
});
await test("救援拖車會救同盟城市的失能載具並略過敵對載具", () => {
  const depot = g.cities[4], ally = g.cities[2], rival = g.cities[5];
  Object.assign(depot, { owned: false, allianceId: 4 });
  Object.assign(ally, { owned: false, allianceId: 4 });
  Object.assign(rival, { owned: false, allianceId: 5 });
  const repair = depot.facilities[0];
  repair.hp = repair.max;
  const truck = Object.assign(g.addUnit("recovery", true, repair.x, repair.z),
    { mode: "guard", guardCity: 4 });
  const disabledAt = (guardCity, offset) => Object.assign(
    g.addUnit("tank", true, repair.x + offset, repair.z),
    { mode: "disabled", disabled: true, hp: 1, guardCity },
  );
  const hostile = disabledAt(5, 3);
  const allied = disabledAt(2, 12);
  step(0.1);
  assert(truck.tow === allied && !hostile.beingTowed, "the farther allied tank has priority over a hostile tank");
  step(14);
  assert(!allied.disabled && allied.guardCity === 2 && allied.hp > 10 && depot.stock < 500,
    "allied tank keeps its home city and gets repaired at the partner's depot");
  assert(hostile.disabled, "the hostile vehicle remains disabled");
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
await test("失能敵軍守衛不會永久阻塞城市佔領、存檔或重新載入", () => {
  const city = g.cities[0];
  g.cities[1].owned = false;
  const active = Object.assign(g.addUnit("tank", true, city.x, city.z), {
    mode: "guard", guardCity: 0,
  });
  t.capture(city);
  assert(!city.owned && city.hp === 1, "a live defender still contests occupation");

  active.disabled = true;
  active.hp = 1;
  active.mode = "disabled";
  const stale = Object.assign(g.addUnit("apc", true, city.x + 2, city.z), {
    mode: "disabled", guardCity: 0, disabled: true, hp: 1,
  });
  t.capture(city);
  assert(city.owned, "disabled defenders no longer hold occupation open");
  assert(active.dead && stale.dead, "disabled defenders are retired for normal cleanup");
  const capturedFunds = t.saveState().money;
  t.capture(city);
  assert(t.saveState().money === capturedFunds, "repeated capture does not award twice");
  const campaign = JSON.parse(t.serializedCampaign(false));
  assert(campaign.cities[0].owned && !campaign.units.some((unit) => unit.disabled),
    "the captured city saves without stale disabled defenders");
  const restored = readCampaignFile(JSON.stringify({
    format: "war-clash-campaign", version: 1, campaign,
  }));
  t.loadCampaignState(restored);
  assert(g.cities[0].owned && !g.units.some((unit) => unit.enemy && unit.disabled),
    "reloading the campaign preserves occupation without reviving stale units");
  step(1 / 30);
  assert(!g.units.includes(active) && !g.units.includes(stale),
    "retired objects are removed from the simulation on its normal cleanup pass");
});
await test("過期的反攻命令會回收守軍，不會留在失效目標旁", () => {
  const home = g.cities[0];
  const unit = Object.assign(g.addUnit("tank", true, home.x + 14, home.z), {
    mode: "rivalAttack", guardCity: 0, target: 1,
  });
  t.selectCity(0);
  step(1 / 30);
  assert(unit.mode === "guard" && unit.target === null,
    "a stale attack without a live mission returns to the normal garrison state");
  const x = unit.x, z = unit.z;
  step(1);
  assert(Math.hypot(unit.x - x, unit.z - z) < 0.05,
    "回復守備且無威脅時應留在駐點");
});
await test("撤出駐軍保留城市權屬與收入，叛變實際奪城後才失去", () => {
  t.setAutoGarrison(true);
  const city = g.cities[1];
  city.stability = 70;
  const guard = g.addUnit("tank", false, city.x, city.z);
  Object.assign(guard, { mode: "guard", guardCity: 1 });
  const beforeIncome = t.income();
  t.selectCity(1);
  confirmAction("#abandoncity");
  assert(city.owned && city.abandoned && guard.mode !== "guard" && !document.querySelector("#abandoncity").hidden,
    `the city remains player-owned while its garrison withdraws (owned=${city.owned}, abandoned=${city.abandoned}, guard=${guard.mode}/${guard.guardCity}, buttonHidden=${document.querySelector("#abandoncity").hidden})`);
  assert(t.income() === beforeIncome, "withdrawal does not remove city income");
  const stability = city.stability;
  step(7);
  assert(!g.units.some((unit) => !unit.enemy && unit.guardCity === 1),
    "automatic garrison does not refill a withdrawn city");
  assert(city.owned && city.stability < stability, "withdrawn city continues to lose stability without immediate ownership loss");
  city.stability = 0;
  city.uprising = true;
  const rebels = g.addUnit("infantry", true, city.x, city.z);
  Object.assign(rebels, { mode: "uprising", target: 1 });
  step(29.5);
  assert(city.owned && city.abandoned, "緩衝時間屆滿前仍有所有權");
  step(1);
  assert(!city.owned && !city.abandoned, "ownership changes only after rebels occupy the city center");
});
await test("攻陷敵城後多餘部隊返回己方城市並原地駐守", () => {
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
  // 這個案例驗證和平駐守；整補另有獨立測試。
  returning.ammo = t.specs[returning.type].ammo;
  returning.hp = returning.max;
  step(1);
  const before = { x: returning.x, z: returning.z, yaw: returning.mesh.rotation.y };
  step(5);
  assert(Math.hypot(returning.x - before.x, returning.z - before.z) < 0.05 &&
    returning.mesh.rotation.y === before.yaw && returning.mode === "guard",
    "駐軍到位後應原地待命，也不應持續轉向");
});
await test("敵城守軍會在市郊發現接近部隊，解除警戒後返回駐點", () => {
  const city = g.cities[0];
  const guard = g.addUnit("tank", true, city.x - 9, city.z);
  Object.assign(guard, { mode: "guard", guardCity: 0 });
  step(0.7);
  const anchor = {x:guard.x,z:guard.z};
  const visitor = g.addUnit("tank", false, city.x - 18, city.z);
  const initialGap = Math.hypot(guard.x - visitor.x, guard.z - visitor.z);
  const previousRange = t.specs.tank.range;
  // 用固定短射程驗證移動，不讓原本只有 0.02 單位的臨界差造成脆弱案例。
  t.specs.tank.range = 7;
  let spotted = false, moved = false;
  try {
    for (let i = 0; i < 75 && !(spotted && moved); i++) {
      t.simulate(1 / 30);
      spotted ||= city.patrolContact === visitor;
      moved ||= Math.hypot(guard.x - visitor.x, guard.z - visitor.z) < initialGap - 0.25;
    }
  } finally { t.specs.tank.range = previousRange; }
  assert(spotted && moved, `守軍應識別來軍並走向威脅（偵測 ${spotted}、移動 ${moved}）`);
  t.selectCity(0);
  assert(document.querySelector("#targetdesc").textContent.includes("警戒中"),
    "scouted cities show their alert status");
  visitor.dead = true;
  step(15);
  t.selectCity(0);
  assert(!city.patrolContact && document.querySelector("#targetdesc").textContent.includes("原地待命") &&
    Math.hypot(guard.x - anchor.x, guard.z - anchor.z) < 1.1,
    "解除警戒後守軍應回原駐點，而非開始繞圈");
});
await test("外城偵察隊在交戰前觸發目的地警戒", () => {
  const city = g.cities[0];
  const guard = g.addUnit("tank", true, city.x - 9, city.z);
  Object.assign(guard, { mode: "guard", guardCity: 0 });
  const scout = g.addUnit("drone", true, city.x - 18, city.z);
  Object.assign(scout, { mode: "rivalScout", target: 0, guardCity: 1 });
  let spotted = false;
  for (let i = 0; i < 60 && !spotted; i++) {
    t.simulate(1 / 30);
    spotted = city.patrolContact === scout && city.alertUntil > t.saveState().time;
  }
  assert(spotted, "警戒輪詢應在偵察隊接近時至少一次正確識別該單位");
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
  if (!city.facilities.some(facility => facility.type === "repair" && facility.hp > 0)) {
    t.addCityFacility(city, "repair");
  }
  const aircraft = g.addUnit("heli", false, city.x + 24, city.z);
  step(2);
  assert(aircraft.hp < aircraft.max, "defense fires at an aircraft outside the basic gun range");
  Object.assign(aircraft, { hp: 10000, max: 10000, mode: "attack", target: city.index, cooldown: 100 });
  city.fort = 0;
  city.defMesh.visible = false;
  step(13);
  assert(city.fort === 0 && city.fortRepairPause === "交戰中", "the defense stays down while under pressure");
  aircraft.dead = true;
  for (let i = 0; i < 36 && city.fort === 0; i++) step(0.5);
  const stock = city.stock;
  const fort = city.fort;
  step(0.1);
  assert(fort > 0 && city.fort > fort && city.stock < stock && city.defMesh.visible,
    "the city rebuilds the physical defense using its own supply");
});
await test("擴張後的 84 座城市皆可在防守減員下交火佔領並觸發戰役勝利", () => {
  t.addBuilding("power", t.base.x + 10, t.base.z);
  t.addBuilding("power", t.base.x + 22, t.base.z);
  for (const c of g.cities) {
    c.owned = false;
    c.hp = 180;
    c.fort = 80;
    c.scouted = true;
  }
  for (let i = 0; i < g.cities.length; i++) {
    document.querySelector("#squad-size").value = "6";
    for (const u of g.units) g.scene.remove(u.mesh);
    g.units.length = 0;
    const c = g.cities[i];
    const assaultCount = i >= 20 ? 10 : 6;
    for (let j = 0; j < assaultCount; j++)
      g.addUnit(
        i >= 20 ? "bomber" : c.x > 245 ? "attackheli" : "heavy",
        false,
        c.x - 10 - j * 0.2,
        c.z + j * 0.8,
      );
    t.selectCity(i);
    t.order("attack");
    // 每城沿用原本的最長模擬時間；佔領後就檢查結果，不再空跑剩餘時間。
    const maxTicks = (i >= 36 ? 110 : i >= 20 ? 70 : 35) * 30;
    for (let tick = 0; tick < maxTicks && !c.owned; tick++)
      t.simulate(1 / 30);
    assert(c.owned, `${c.name} can be captured (HP ${c.hp}, fort ${c.fort}, ${g.units.map((u) => u.mode)})`);
    t.addBuilding("supply", c.x + 22, c.z);
    // Keep earlier captures governed so this test measures capture and victory,
    // not the long-run unrest decay that other tests cover.
    for (const owned of g.cities) {
      if (!owned.owned) continue;
      owned.stability = 70;
      owned.uprising = false;
    }
    for (let k = g.units.length - 1; k >= 0; k--) {
      if (g.units[k].enemy && g.units[k].mode === "uprising") {
        g.scene.remove(g.units[k].mesh);
        g.units.splice(k, 1);
      }
    }
  }
  assert(
    g.cities.every((c) => c.owned),
    `whole campaign (${g.cities.filter((city) => !city.owned).map((city) => city.name).join(", ")})`,
  );
  assert(
    document.querySelector("#overlaytext").textContent.includes("84 座城鎮"),
    "victory screen describes expanded campaign",
  );
});
await test("沒有可遷都據點時，指揮中心失守顯示失敗與重開操作", () => {
  for (const city of g.cities) city.owned = false;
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
await test("八十四城保留可通行的主要道路與建築間隔", () => {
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
  Object.assign(city,{owned:false,allianceId:undefined});
  const tank = g.addUnit("tank", false, city.x - 14, city.z);
  Object.assign(tank, { target: city.index, mode: "attack", rally: true,
    rallyX: city.x + 14, rallyZ: city.z, offsetX: 0, offsetZ: 0 });
  step(4);
  assert(tank.x > city.x + 9 && Math.abs(tank.z - city.z) < 0.5 && !tank.bypass,
    "armor drives straight through the city without activating bypass");
});
await test("地面載具會繞開城市建物", () => {
  const city = g.cities[1];
  city.owned = false;
  const lot = city.buildingLots[0];
  const x = city.x + lot.x - lot.halfWidth - 0.6;
  const z = city.z + lot.z;
  const tank = g.addUnit("tank", false, x, z);
  Object.assign(tank, { mode: "attack", target: city.index, rally: true,
    rallyX: city.x + lot.x + 3, rallyZ: z, offsetX: 0, offsetZ: 0 });
  t.simulate(1 / 30);
  assert(Math.abs(tank.z - z) > 0.01 && tank.x < city.x + lot.x - lot.halfWidth,
    "載具應側轉且不可進入建築正面");
});
await test("前往目標的車隊繞開途中的敵城，包括通行保護期間", () => {
  const blocker = g.cities[0], target = g.cities[3];
  target.owned = false;
  target.hp = 10000;
  Object.assign(g.addUnit("tank", true, blocker.x, blocker.z), { guardCity: 0, mode: "guard", cooldown: 90 });
  const tank = Object.assign(g.addUnit("tank", false, t.base.x, t.base.z),
    { target: 3, mode: "attack", offsetX: 0, offsetZ: 0, bypass: 12 });
  let closest = Infinity;
  let enteredDefenseZone = false;
  for (let i = 0; i < 300 && !tank.dead; i++) {
    step(0.2);
    closest = Math.min(closest, Math.hypot(tank.x - blocker.x, tank.z - blocker.z));
    enteredDefenseZone ||= t.pointInCityDefenseZone(blocker, tank.x, tank.z);
    if (Number.isFinite(tank.lastCombatAt) && Math.hypot(tank.x - target.x, tank.z - target.z) < t.specs.tank.range + 5) break;
  }
  assert(!enteredDefenseZone && !tank.dead && tank.hp === tank.max, `convoy avoided the hostile city (${closest})`);
  assert(Number.isFinite(tank.lastCombatAt) &&
    Math.hypot(tank.x - target.x, tank.z - target.z) < t.specs.tank.range + 5,
    `convoy reached and engaged its objective at ${tank.x}, ${tank.z}`);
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
await test("舊海岸座標的地面車隊可返回陸地並保留隊形", () => {
  const convoy = ["tank", "heavy", "apc", "infantry"].map((type, index) => {
    const unit = g.addUnit(type, false, -247, index * 2);
    unit.target = 0;
    unit.mode = "attack";
    unit.formation = 99;
    unit.offsetX = unit.offsetZ = 0;
    return unit;
  });
  step(5.8);
  assert(convoy.every((unit) => unit.x > -245 && unit.formation === 99 && t.landAt(unit.x, unit.z)),
    "略微越出舊海岸的部隊可以往同一座島內恢復並持續原編隊");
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
    for (let i = 0; i < 20 && lead.bypass <= 8; i++) step(0.5);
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
    { mode: "retreat", hp: t.specs.tank.hp * 0.7, ammo: 2 });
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
  const start = { x: ship.x, z: ship.z };
  const tankStart = { x: tank.x, z: tank.z };
  const tankSpeed = t.specs.tank.speed, shipSpeed = t.specs.ship.speed;
  try {
    t.specs.tank.speed = t.specs.ship.speed = 0;
    step(22);
  } finally {
    t.specs.tank.speed = tankSpeed;
    t.specs.ship.speed = shipSpeed;
  }
  assert(tank.mode === "attack" && tank.target === city.index && Math.hypot(tank.x - tankStart.x, tank.z - tankStart.z) < 1,
    "地面部隊受阻時保留目標與原地座標，不得傳送到射程內");
  assert(ship.mode === "retreat" && !t.landAt(ship.x, ship.z) &&
    Math.hypot(ship.x - start.x, ship.z - start.z) < 1, "停滯中的艦艇應留在海上重算，不可瞬移返港");
  for (let i = 0; i < 90 && Math.hypot(tank.x - city.x, tank.z - city.z) >= t.specs.tank.range + 4; i++) step(1);
  assert(Math.hypot(tank.x - city.x, tank.z - city.z) < t.specs.tank.range + 4,
    "恢復速度後沿陸路正常前進到交戰範圍");
  for (let i = 0; i < 120 && ship.mode === "retreat"; i++) step(1);
  assert(ship.mode === "idle" && !t.landAt(ship.x, ship.z), "恢復航速後應沿海路返港");
});
await test("艦艇撤退和整補可使用就近的己方外島軍港", () => {
  const city = g.cities[19];
  t.selectCity(19);
  const auto = document.querySelector("#autobuild");
  auto.click();
  document.querySelector('[data-tab="build"]').click();
  document.querySelector('#cards [data-item="port"]').click();
  auto.click();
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
await testWithoutCameraCull("偵查保留兵力情報，只有交戰敵軍顯示模型及生命條", () => {
  const friendly = g.addUnit("tank", false, 0, 0);
  friendly.mode = "guard";
  friendly.lastCombatAt = t.saveState().time;
  const nearby = g.addUnit("tank", true, 10, 0);
  const hidden = g.addUnit("tank", true, 40, 0);
  for (const city of g.cities) city.scouted = false;
  nearby.lastCombatAt = t.saveState().time;
  const city = g.cities[0];
  Object.assign(city, { scouted: true, reserveRoster: ["tank", "infantry"] });
  Object.assign(hidden, { x: city.x, z: city.z, mode: "guard", guardCity: 0 });
  t.selectCity(0);
  assert(document.querySelector("#defense").textContent.includes("駐軍 1 支 · 預備 2 支"),
    "scouting reports the idle defenders and reserves without rendering them");
  friendly.hp = friendly.max / 2;
  const [backgrounds, allyFill, enemyFill] = t.updateHealthBars();
  assert(backgrounds.count === 2 && allyFill.count === 1 && enemyFill.count === 1,
    "only friendly and engaged enemy bars are drawn");
  assert(friendly.mesh.visible && nearby.mesh.visible && !hidden.mesh.visible,
    "enemy model visibility matches its bar");
  const matrix = new THREE.Matrix4();
  allyFill.getMatrixAt(0, matrix);
  assert(Math.abs(new THREE.Vector3().setFromMatrixScale(matrix).x - 1) < 0.001,
    "half-health fill spans half the background width");

  nearby.lastCombatAt = t.saveState().time - 6;
  t.updateHealthBars();
  assert(backgrounds.count === 1 && enemyFill.count === 0 && !nearby.mesh.visible,
    "enemy instances disappear once the engagement has ended");
});
await testWithoutCameraCull("盟軍拖救不隱藏已掛接的友軍傷車，也不揭露敵軍", () => {
  const [home, rival] = g.cities;
  home.owned = false;
  rival.owned = false;
  t.joinPlayerAlliance(home);
  const truck = Object.assign(g.addUnit("recovery", true, home.x, home.z, true), { guardCity: home.index });
  const casualty = Object.assign(g.addUnit("tank", true, home.x - 2, home.z, true), {
    guardCity: home.index, mode: "disabled", disabled: true, towing: true, beingTowed: true,
  });
  const unrelated = Object.assign(g.addUnit("tank", true, rival.x - 2, rival.z, true), {
    guardCity: rival.index, mode: "disabled", disabled: true, towing: true, beingTowed: true,
  });
  const playerCasualty = Object.assign(g.addUnit("tank", false, home.x - 4, home.z, true), {
    mode: "disabled", disabled: true,
  });
  truck.tow = casualty;
  t.inspectUnit(truck);
  t.updateHealthBars();
  assert(playerCasualty.tacticalVisible && playerCasualty.mesh.parent === g.scene, "我方傷車仍可見");
  assert(document.querySelector("#unitpanel").textContent.includes(`拖運：${t.specs.tank.name}`),
    "拖車面板說明正在拖運的盟軍載具名稱");
  assert(truck.tacticalVisible && truck.mesh.parent === g.scene, "盟軍拖車可見");
  assert(casualty.tacticalVisible && casualty.mesh.parent === g.scene, "已掛接的盟軍傷車可見");
  assert(!unrelated.tacticalVisible && unrelated.mesh.parent !== g.scene, "其他敵軍仍受戰爭迷霧限制");
  truck.tow = unrelated;
  t.updateHealthBars();
  assert(!document.querySelector("#unitpanel").textContent.includes("拖運："), "面板不揭露其他敵軍的名稱");
  truck.tow = playerCasualty;
  playerCasualty.towing = true;
  t.updateHealthBars();
  assert(document.querySelector("#unitpanel").textContent.includes(`拖運：${t.specs.tank.name}`),
    "拖車面板同樣顯示合法拖運的我方傷車名稱");
  casualty.towing = false;
  truck.tow = null;
  t.updateHealthBars();
  assert(!casualty.tacticalVisible && casualty.mesh.parent !== g.scene, "解掛後恢復一般可見規則");
});
await test("待命顯示遵從玩家設定，省效能模式保留交戰與任務部隊", () => {
  const button = document.querySelector("#quality");
  const idleSetting = document.querySelector("#showidleunits");
  const oldQuality = button.textContent.replace(/（.*）/, "");
  const oldIdle = idleSetting.checked;
  const selectQuality = (label) => {
    for (let i = 0; i < 3 && !button.textContent.startsWith(label); i++) button.click();
  };
  try {
    selectQuality("畫質：自動");
    idleSetting.checked = true;
    idleSetting.dispatchEvent(new Event("change"));
    const idle = Array.from({ length: 12 }, () => g.addUnit("tank"));
    const active = Array.from({ length: 32 }, () => Object.assign(g.addUnit("tank"),
      { mode: "attack", target: 0 }));
    const fighting = Object.assign(g.addUnit("tank"), { lastCombatAt: t.saveState().time });
    const selected = g.addUnit("tank");
    const post = g.cities[1];
    const traveling = Object.assign(g.addUnit("tank", false, post.x - 25, post.z),
      { mode: "redeploy", guardCity: 1 });
    t.inspectUnit(selected);
    t.updateHealthBars();
    const [automaticBars] = t.updateHealthBars();
    assert(idle.every(unit => unit.mesh.visible) && automaticBars.count === 47,
      "戰場繁忙也不能覆蓋玩家明確要求顯示的設定");
    selectQuality("畫質：省效能");
    assert(t.updateHealthBars()[0].count === 47 && idle.every(unit => unit.mesh.visible),
      "省效能仍尊重顯示待命設定");
    idleSetting.checked = false;
    idleSetting.dispatchEvent(new Event("change"));
    const [economyBars] = t.updateHealthBars();
    assert(idle.every((unit) => !unit.mesh.visible && !unit.dead && g.units.includes(unit)) &&
      [...active, fighting, selected, traveling].every((unit) => unit.mesh.visible) && economyBars.count === 35,
      "關閉只隱藏待命模型；原編制、交戰和進行任務的部隊不變");
    idleSetting.checked = true;
    idleSetting.dispatchEvent(new Event("change"));
    selectQuality("畫質：精細");
    t.updateHealthBars();
    assert(idle.every((unit) => unit.mesh.visible), "fine quality restores models from the same roster");
  } finally {
    selectQuality(oldQuality);
    idleSetting.checked = oldIdle;
    idleSetting.dispatchEvent(new Event("change"));
  }
});
await testWithoutCameraCull("和平待命與巡邏移出繪圖場景，受威脅、下令與整補會立即顯示", () => {
  const checkbox = document.querySelector("#showidleunits");
  const previous = checkbox.checked;
  const setDisplay = (enabled) => {
    checkbox.checked = enabled;
    checkbox.dispatchEvent(new Event("change"));
  };
  try {
    setDisplay(false);
    const city = g.cities[1];
    const patrol = Object.assign(g.addUnit("tank", false, city.x + 25, city.z),
      { mode: "guard", guardCity: 1 });
    const idleScout = g.addUnit("recon");
    const enemy = Object.assign(g.addUnit("tank", true, city.x + 32, city.z),
      { mode: "guard", guardCity: 1 });
    const repair = Object.assign(g.addUnit("tank"), { mode: "repair" });
    const [bars] = t.updateHealthBars();
    assert(bars.count === 1 && repair.mesh.parent === g.scene,
      "補修部隊從一開始就顯示");
    assert([patrol, idleScout, enemy].every(u => !u.mesh.visible && !u.mesh.parent &&
      !u.dead && g.units.includes(u)), "待命偵查車與和平巡邏不佔場景、沒有血條、仍在名冊");
    assert(JSON.parse(t.serializedCampaign()).units.length === 4, "隱藏不會省略存檔部隊");
    city.defenseTarget = enemy;
    t.updateHealthBars();
    assert(patrol.mesh.parent === g.scene && patrol.mesh.visible && !enemy.mesh.visible,
      "受威脅守軍現身，但不以此揭露戰爭迷霧中的靜止敵軍");
    city.defenseTarget = null;
    idleScout.mode = "attack";
    idleScout.target = 0;
    t.updateHealthBars();
    assert(idleScout.mesh.parent === g.scene && idleScout.mesh.visible && !patrol.mesh.parent,
      "收到進攻命令就重新加入場景，和平巡邏可再次隱藏");
    setDisplay(true);
    t.updateHealthBars();
    assert(patrol.mesh.parent === g.scene && patrol.mesh.visible && !enemy.mesh.visible,
      "開啟和平部隊顯示後仍保留敵軍迷霧規則");
  } finally {
    g.cities[1].defenseTarget = null;
    setDisplay(previous);
  }
});
await test("聯盟視窗顯示分批計票、棄權、未投票與五分鐘倒數", () => {
  const ally = g.cities[1];
  Object.assign(ally, { owned: false, allianceId: undefined });
  assert(t.joinPlayerAlliance(ally), "應能與測試盟城結盟");
  const vote = t.startPlayerVote("governance");
  const dialog = document.querySelector("#alliance-vote-dialog");
  try {
    assert(vote && Object.keys(vote.votes).length === 0, "發起不會替玩家或盟城立刻投票");
    vote.pending = [{ voterId: 1, at: vote.startedAt + 90, abstain: true }];
    t.openAllianceVoteDialog("governance");
    assert(dialog.open && /5:00/.test(document.querySelector("#alliance-vote-subtitle").textContent),
      "實際投票視窗顯示五分鐘");
    assert(!document.querySelector("#av-resolve-now"), "不提供提前結算的捷徑");
    document.querySelector('[data-vote-opt="abstain"]').click();
    assert(document.querySelector('[data-vote-opt="abstain"]').classList.contains("voted"), "棄權有自己的選項");
    document.querySelector("#av-withdraw").click();
    assert(!Object.hasOwn(vote.votes, "player"), "收回選票回到未投狀態");
    t.advanceVoteClock(90);
    assert(/3:30/.test(document.querySelector("#alliance-vote-subtitle").textContent) &&
      document.querySelector('[data-vote-opt="abstain"]').textContent.includes(ally.name) &&
      document.querySelector("#alliance-vote-body").textContent.includes("尚未投票"),
      "中途更新票數、倒數與尚未投票人數");
    t.advanceVoteClock(210);
    assert(!dialog.open && vote.resolved, "即使玩家沒投，截止仍會結算");
  } finally {
    if (dialog.open) dialog.close();
  }
});
await test("城市不再繪製城牆或顯示修復按鈕", () => {
  for (const city of g.cities) assert(!city.wallGroup && !city.wallSegments, "城市不存在自帶圍牆模型");
  assert(!document.querySelector("#repairwalls"), "不應顯示或建立修復城市城牆功能");
  assert(t.buildSpecs.wall.cost === 90, "自建防禦圍牆仍可用");
});
await test("鏡頭外城鎮和遠景街景離開繪圖樹，移回鏡頭後回到原位", () => {
  const near = g.cities[0], far = g.cities.at(-1);
  const health = g.cities.map((c) => c.hp);
  const previous = document.querySelector("#quality").textContent.replace(/（.*）/, "");
  const quality = (label) => {
    const button = document.querySelector("#quality");
    for (let i = 0; i < 3 && !button.textContent.startsWith(label); i++) button.click();
  };
  try {
    quality("畫質：精細");
    t.focusCityForTest(0);
    const mesh = far.mesh;
    assert(near.mesh.parent === g.scene && !far.mesh.parent && !far.mesh.visible,
      "遠端城鎮應離開場景樹，鏡頭前的城鎮仍能正常顯示");
    assert(near.streetDetails.parent === near.mesh, "近景仍顯示街道細節");
    document.querySelector("#overview").click();
    t.syncCityView();
    assert(far.mesh.parent === g.scene && far.mesh === mesh && !near.streetDetails.parent,
      "全圖仍顯示同一座城市，不處理遠景街道細節");
    t.focusCityForTest(far.index);
    assert(far.mesh.parent === g.scene && far.streetDetails.parent === far.mesh && !near.mesh.parent,
      "移至遠端城鎮時，取回原模型、原本街景與正確位置");
    assert(g.cities.every((c, i) => c.hp === health[i]),
      "鏡頭更新不改變城市戰役資料");
  } finally {
    quality(previous);
    document.querySelector("#homeview").click();
    t.syncCityView();
  }
});
await test("相鄰城鎮的守軍跨過中線一點不會誤開戰，攻城命令仍可交火", () => {
  const [enemy,player] = g.cities;
  const d = Math.hypot(player.x-enemy.x,player.z-enemy.z);
  const dx=(player.x-enemy.x)/d,dz=(player.z-enemy.z)/d;
  const x=(enemy.x+player.x)/2,z=(enemy.z+player.z)/2;
  const a=Object.assign(g.addUnit("tank",false,x-dx*2,z-dz*2),{mode:"guard",guardCity:1,cooldown:0});
  const b=Object.assign(g.addUnit("tank",true,x+dx*2,z+dz*2),{mode:"guard",guardCity:0,cooldown:0});
  a.guardAnchor={home:player,x:a.x,z:a.z};
  b.guardAnchor={home:enemy,x:b.x,z:b.z};
  step(3);
  assert(a.hp===a.max && b.hp===b.max && !enemy.patrolContact && !player.defenseTarget,
    "鄰城守軍短暫越界維持和平，不消耗彈藥或扣血");
  Object.assign(a,{mode:"attack",target:0,cooldown:0});
  step(2);
  assert(b.hp<b.max,"給出攻城命令後仍會和守軍交火");
});
await test("庫存不足時補給受實際製造量約束", () => {
  useBaseEconomyFixture();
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
  const z = t.base.z - 18;
  g.cities[1].owned = false;
  for (const [target, position] of [[0, x + 45], [1, x + 105]]) {
    const tank = g.addUnit("tank", false, position, z);
    tank.mode = "attack";
    tank.target = target;
  }
  const left = g.addUnit("truck", false, x + 30, z);
  const right = g.addUnit("truck", false, x + 90, z);
  step(2);
  assert(left.x > x + 30 && right.x > x + 90, "each truck moves to its nearby front");
  assert(left.target === 0 && right.target === 1, "the trucks record their own fronts");
  const refuge = g.cities[3];
  refuge.outpost = true;
  const before = Math.hypot(right.x - refuge.x, right.z - refuge.z);
  t.selectCity(1);
  document.querySelector("#retreatfront").click();
  step(0.2);
  assert(right.mode === "retreat" && Math.hypot(right.x - refuge.x, right.z - refuge.z) < before,
    `所選戰線的補給車應往友方據點撤退（${right.mode}、${right.returnHub?.cityIndex}、${before.toFixed(1)} → ${Math.hypot(right.x-refuge.x, right.z-refuge.z).toFixed(1)}）`);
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
  useBaseEconomyFixture();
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
  useBaseEconomyFixture();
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
  useBaseEconomyFixture();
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
  const defenseReadout = document.querySelector("#defense").textContent;
  assert(defenseReadout === "可用駐軍 1 支 · 失能 0 支", `city shows its own ready and disabled garrison: ${defenseReadout}`);
  document.querySelector("#recallguard").click();
  assert(defender.mode === "retreat" && defender.guardCity === undefined, "selected city's garrison returns");
  assert(other.mode === "guard" && other.guardCity === 2, "another city stays defended");
});
await test("駐軍會在附近的補給站整補並返回原城", () => {
  const city = g.cities[1];
  t.addBuilding("supply", t.base.x + 12, t.base.z);
  t.addBuilding("supply", city.x - 10, city.z);
  const guard = g.addUnit("tank", false, city.x - 6, city.z);
  guard.mode = "guard";
  guard.guardCity = 1;
  step(0.1);
  guard.x = city.x - 10;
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
  document.querySelector("#attack").click();
  assert(ferry.ferryStage === "boarding" && cargo.every((unit) => unit.ferry === ferry),
    "three existing units receive boarding orders");
  step(12);
  assert(cargo.every((unit) => unit.mode === "aboard" && unit.x === ferry.x && unit.z === ferry.z),
    "loaded units travel with the ship");
  t.updateHealthBars();
  assert(cargo.every((unit) => !unit.mesh.visible), "loaded units do not appear on the water");
  for (let i = 0; i < 100 && cargo.some((unit) => unit.ferry); i++) step(1);
  assert(ferry.ferryStage?.startsWith("return") && cargo.every((unit) => g.units.includes(unit) && !unit.ferry &&
    t.landAt(unit.x, unit.z) && Math.hypot(unit.x - city.landingPosition.inland.x, unit.z - city.landingPosition.inland.z) < 8 && unit.target === 19),
    "the same units land on the destination island");
  assert(t.saveState().recruits === reserve && g.units.length === 4, "the ferry creates no additional units");
});
await test("登陸艇抵達外島岸邊後，步兵會在陸地卸載", () => {
  const city = g.cities[16];
  city.owned = false;
  const berth = city.landingPosition;
  const boat = g.addUnit("landing", false, berth.x, berth.z + 25);
  boat.mode = "attack";
  boat.target = 16;
  step(0.2);
  assert(!boat.unloaded, "being near the city over water is insufficient");
  Object.assign(boat, { x: berth.x, z: berth.z });
  step(1 / 30);
  const infantry = g.units.filter((unit) => unit.type === "infantry");
  assert(boat.unloaded && infantry.length === 3, "shore arrival releases the passengers");
  assert(infantry.every((unit) => t.landAt(unit.x, unit.z) &&
    Math.hypot(unit.x - berth.inland.x, unit.z - berth.inland.z) < 6),
    "passengers spawn inland at the same berth");
});
await test("登陸艇能跨海把原有陸軍送到東部大陸", () => {
  const destination = 20;
  const city = g.cities[destination];
  city.owned = false;
  t.selectCity(destination);
  const ferry = g.addUnit("landing", false, -160, 128);
  const cargo = ["infantry", "tank", "apc"].map((type, i) =>
    g.addUnit(type, false, -161 + i, 105));
  document.querySelector("#attack").click();
  assert(ferry.ferryStage === "boarding", "the destination accepts sea transport");
  for (let i = 0; i < 185 && cargo.some((unit) => unit.ferry); i++) step(1);
  assert(ferry.ferryStage?.startsWith("return") && cargo.every((unit) => !unit.ferry && unit.target === destination &&
    t.landAt(unit.x, unit.z) && Math.hypot(unit.x - city.landingPosition.inland.x, unit.z - city.landingPosition.inland.z) < 15),
    "the same army comes ashore and receives the destination order");
  for (let i = 0; i < 185 && ferry.ferryStage; i++) step(1);
  assert(ferry.mode === "idle" && Math.hypot(ferry.x - t.ferryDock.x, ferry.z - t.ferryDock.z) < 6,
    "the empty transport follows its route back and becomes available");
});
await test("地圖資源島可派登陸艇並由原陸軍佔領", () => {
  const island = g.islands.find((entry) => entry.name === "翡翠環礁島");
  island.inhabitant = "empty";
  island.controller = "neutral";
  const ferry = g.addUnit("landing");
  const infantry = g.addUnit("infantry", false, t.base.x, t.base.z + 8);
  island.label.click();
  const action = document.querySelector("#attack");
  assert(!action.disabled && action.textContent.includes("跨海奪島"), "the map marker exposes the main island action");
  action.click();
  assert(ferry.ferryStage === "boarding" && infantry.ferry === ferry, "one available ground unit boards");
  const saved = JSON.parse(t.serializedCampaign());
  const restored = readCampaignFile(JSON.stringify({ format: "war-clash-campaign", version: 1, campaign: saved }));
  t.loadCampaignState(restored);
  const restoredFerry = g.units.find((unit) => unit.type === "landing");
  const restoredInfantry = g.units.find((unit) => unit.type === "infantry");
  assert(Number.isInteger(restoredFerry?.ferryIsland) && restoredInfantry?.ferry === restoredFerry,
    "the fleet destination and cargo are restored");
  for (let i = 0; i < 210 && island.controller !== "player"; i++) step(1);
  assert(island.controller === "player" && !restoredInfantry.ferry && t.landAt(restoredInfantry.x, restoredInfantry.z),
    `the original unit captures the island after unloading (stage ${restoredFerry.ferryStage})`);
});
await test("外島可用登陸艇接回原有陸軍", () => {
  const city = g.cities[19];
  const ferry = g.addUnit("landing");
  const tank = g.addUnit("tank", false, city.x, city.z);
  for (const candidate of g.cities) {
    if (t.cityIsland(candidate) === t.cityIsland(city)) candidate.owned = false;
  }
  t.selectCity(19);
  document.querySelector("#retreat").click();
  for (let i = 0; i < 30 && ferry.ferryStage !== "pickup"; i++) step(0.5);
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
  const carrier = g.addUnit("carrier");
  // 模擬舊戰役將航母留在另一座島上，而不是讓新建單位繞過船艦位置驗證。
  Object.assign(carrier, { x: t.base.x, z: t.base.z });
  assert(t.landAt(carrier.x, carrier.z), "a legacy save can start a ship on land");
  const escort = g.addUnit("ship");
  for (const ship of [carrier, escort])
    Object.assign(ship, { mode: "attack", target, rally: true });
  step(0.2);
  assert(!carrier.rally && !escort.rally && !g.units.some((unit) => unit.type === "jet"),
    "legacy ships leave land assembly and carrier aircraft stay aboard while out of range");
  let escortTouchedLand = false;
  for (let i = 0; i < 240; i++) {
    if (Math.hypot(escort.x - city.navalPosition.x, escort.z - city.navalPosition.z) < 16 &&
        carrier.unloaded && city.hp < 10000) break;
    step(1);
    if (t.landAt(escort.x, escort.z)) escortTouchedLand = true;
  }
  // 16u 是引擎進入指定海上作戰站位的範圍；同一泊位有航母時仍須保有間隔。
  assert(!escortTouchedLand && escort.mode === "attack" &&
    Math.hypot(escort.x - city.navalPosition.x, escort.z - city.navalPosition.z) < 16,
    `the escort reaches its station (mode ${escort.mode}, position ${escort.x.toFixed(1)}, ${escort.z.toFixed(1)},
      destination ${city.navalPosition.x.toFixed(1)}, ${city.navalPosition.z.toFixed(1)}, land ${escortTouchedLand})`);
  assert(!t.landAt(carrier.x, carrier.z) && carrier.unloaded && city.hp < 10000,
    "the recovered carrier launches its aircraft over water and the attack reaches the target");
});
await test("兵力、隊形、運輸卸載與彈藥狀態均可序列化", () => {
  const u = g.addUnit("transport");
  u.unloaded = true;
  u.ammo = 7;
  u.formation = 3;
  const state = t.snapshot();
  assert(state.version === 3 && state.cities.length === 84, "schema");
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
  assert(g.units.length === 260, "starts with the 260-unit benchmark workload");
  const start = performance.now();
  step(30);
  const elapsed = performance.now() - start;
  const state = g.getState();
  assert(state.shots <= 100 && state.effects <= 100, "effect budget");
  assert(g.units.length <= 260, "benchmark has no new deployment orders");
  assert(elapsed < 15000, "simulation runtime " + elapsed);
  results.push({
    name: "滿載 30 秒模擬耗時 " + Math.round(elapsed) + " ms",
    ok: true,
  });
});
await test("升級總部可縮短訓練並增加部隊容量", () => {
  useBaseEconomyFixture();
  t.addBuilding("factory", t.base.x + 14, t.base.z);
  const startingLimit = Number(document.querySelector("#army").textContent.split(" / ")[1]);
  document.querySelector("#upgrade").click();
  assert(Number(document.querySelector("#army").textContent.split(" / ")[1]) === startingLimit + 4, "capacity increased");
  document.querySelector("#quickarmy").click();
  step(9.5);
  assert(g.units.length === 0, "training still underway");
  step(0.2);
  assert(g.units.length === 1, "first unit trained in 9.6 seconds");
});
await test("外環新大陸遠距座標（超過 1600）可正常存檔與讀回，且四國各 21 城", () => {
  const counts = {};
  for (const city of g.cities) counts[city.nation] = (counts[city.nation] ?? 0) + 1;
  assert(Object.values(counts).every((n) => n === 21), `four nations balanced (${JSON.stringify(counts)})`);
  const farEast = g.cities[74]; // 極東首府 (x=2085)
  const unit = g.addUnit("tank", false, farEast.x, farEast.z);
  assert(Math.abs(unit.x) > 1600, "outer-ring unit sits beyond previous 1600 bound");
  const campaign = JSON.parse(t.serializedCampaign());
  const restored = readCampaignFile(JSON.stringify({ format: "war-clash-campaign", version: 1, campaign }));
  assert(restored.cities.length === 84 && restored.units.some((u) => Math.abs(u.x) > 1600),
    "campaign validation and restore accept expanded outer-ring coordinates");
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
