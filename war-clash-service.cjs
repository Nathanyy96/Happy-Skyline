"use strict";
const TYPES = new Set([
  "tank",
  "apc",
  "jet",
  "heli",
  "ship",
  "heavy",
  "recon",
  "artillery",
  "infantry",
  "attackheli",
  "transportheli",
  "interceptor",
  "bomber",
  "truck",
  "recovery",
  "destroyer",
  "carrier",
  "landing",
  "transport",
  "aa",
  "sam",
  "radartruck",
  "longmissile",
  "drone",
  "aainfantry",
  "cruiser",
  "submarine",
  "supplyship",
  "troopship",
  "ifv",
  "mlrs",
  "humvee",
  "tanker",
  "dieselsub",
  "ssbn",
  "midgetsub",
  "flametank",
  "railguntank",
  "stealthjet",
  "gunship",
]);
const BUILDINGS = new Set([
  "hq",
  "factory",
  "airfield",
  "port",
  "subpen",
  "refinery",
  "radar",
  "missile",
  "mine",
  "power",
  "camp",
  "arms",
  "supply",
  "repair",
  "wall",
]);
// Maximum HQ, outpost and fortress bonuses allow 128 training slots.
// Actual headcount can exceed that number when reserve units cost 0.7 slots.
const maxTrainingSlots = 56 + 4 * 3 + 24 + 36;
const maxPlayerUnits = Math.ceil(maxTrainingSlots / 0.7);

function validate(state) {
  if (
    !state ||
    state.version !== 3 ||
    (state.campaignLayout !== undefined && !["legacy", "continents-v1"].includes(state.campaignLayout)) ||
    (state.campaignLayout === "continents-v1" && state.cities?.length !== 84) ||
    !Array.isArray(state.cities) ||
    ![18, 20, 28, 32, 36, 60, 84].includes(state.cities.length) ||
    !Array.isArray(state.units) ||
    !Array.isArray(state.buildings) ||
    state.buildings.length > 120
  )
    throw Error("存檔格式或數量無效");
  const ownUnits = state.units.filter(unit => unit && !unit.enemy && unit.allyTroop !== true && unit.autonomousHome == null);
  const fieldUnits = ownUnits.filter(unit => unit.type !== "recovery");
  const released = fieldUnits.filter(unit => unit.releasedAutonomous === true).length;
  if (fieldUnits.length - released > maxPlayerUnits || released > state.cities.length * 12)
    throw Error("我方部隊超過存檔上限");
  if (ownUnits.length - fieldUnits.length > maxPlayerUnits + state.cities.length + state.buildings.length)
    throw Error("救援車超過存檔上限");
  const walk = (o, depth = 0) => {
    if (depth > 8) throw Error("存檔層級無效");
    if (typeof o === "number" && !Number.isFinite(o))
      throw Error("存檔數字無效");
    if (typeof o === "string" && (o.length > 80 || /[<>\u0000-\u001f]/.test(o)))
      throw Error("存檔文字無效");
    if (o && typeof o === "object")
      for (const [k, v] of Object.entries(o)) {
        if (["__proto__", "prototype", "constructor"].includes(k))
          throw Error("存檔欄位無效");
        walk(v, depth + 1);
      }
  };
  walk(state);
  if (
    !Number.isFinite(state.money) ||
    state.money < 0 ||
    state.money > 1e10 ||
    !Number.isFinite(state.time) ||
    state.time < 0 ||
    !Number.isFinite(state.supplyStock) ||
    state.supplyStock < 0 ||
    state.supplyStock > 3000 ||
    (state.fuelStock !== undefined && (!Number.isFinite(state.fuelStock) ||
      state.fuelStock < 0 || state.fuelStock > 2000)) ||
    !Number.isInteger(state.upgradeLevel) ||
    state.upgradeLevel < 0 ||
    state.upgradeLevel > 3
  )
    throw Error("資源數值無效");
  if (state.rivalMissions !== undefined) {
    const fronts = state.rivalMissions;
    if (!Array.isArray(fronts) || fronts.length > 4 || fronts.some((front) =>
      !front || ![front.source, front.target].every((index) => Number.isInteger(index) &&
        index >= 0 && index < state.cities.length) || front.source === front.target ||
      !["scout", "attack"].includes(front.phase) || !Number.isFinite(front.deadline) ||
      (front.lastExchange != null && !Number.isFinite(front.lastExchange))) ||
      new Set(fronts.flatMap((front) => [front.source, front.target])).size !== fronts.length * 2)
      throw Error("城際攻勢資料無效");
  }

  if (state.attackOrders !== undefined && (
    !Array.isArray(state.attackOrders) || state.attackOrders.length > state.cities.length ||
    new Set(state.attackOrders.map((order) => order?.target)).size !== state.attackOrders.length ||
    state.attackOrders.some((order) => !Number.isInteger(order?.target) ||
      order.target < 0 || order.target >= state.cities.length || ![3, 4, 6].includes(order.limit) ||
      (order.expedite !== undefined && typeof order.expedite !== "boolean"))
  )) throw Error("進攻整備命令無效");

  if ([state.playerAlliance, state.allianceOffer].some((index) => index != null &&
      (!Number.isInteger(index) || index < 0 || index >= state.cities.length)) ||
      (state.nextPlayerOffer != null && !Number.isFinite(state.nextPlayerOffer))) throw Error("玩家聯盟資料無效");
  // Older saves lack recruitment fields and keep the original defaults.
  if (
    (state.recruits !== undefined && (!Number.isInteger(state.recruits) || state.recruits < 0 || state.recruits > 60)) ||
    (state.recruitTimer !== undefined && (!Number.isFinite(state.recruitTimer) || state.recruitTimer < 0 || state.recruitTimer > 18)) ||
    (state.recoveryUntil !== undefined && (!Number.isFinite(state.recoveryUntil) || state.recoveryUntil < 0)) ||
    (state.raidActive !== undefined && typeof state.raidActive !== "boolean") ||
    (state.allowRaids !== undefined && typeof state.allowRaids !== "boolean")
  ) throw Error("招募或整補資料無效");
  if (state.training !== undefined && (
    !Array.isArray(state.training) || state.training.length > maxTrainingSlots ||
    state.training.some((entry) =>
      !entry || !TYPES.has(entry.type) ||
      !Number.isFinite(entry.remaining) || entry.remaining < 0 || entry.remaining > 12 ||
      (entry.facility != null && !BUILDINGS.has(entry.facility)) ||
      (entry.facilityCity != null && (!entry.facility || !Number.isInteger(entry.facilityCity) ||
        entry.facilityCity < 0 || entry.facilityCity >= state.cities.length))
    )
  )) throw Error("訓練佇列資料無效");
  const world = state.campaignLayout === "continents-v1";
  const islandLimit = world ? 10 : 7;
  const ferryTypes = new Set(["landing", "troopship", "supplyship", "carrier"]);
  const voyageStages = ["boarding", "outbound", "crossing", "arrival", "returnCoast", "returnDock", "returnSea"];
  const aiIslandVoyage = (u) => world && u.enemy && ferryTypes.has(u.type) &&
    Number.isInteger(u.guardCity) && Number.isInteger(u.ferryIsland) &&
    u.ferryIsland >= 0 && u.ferryIsland < islandLimit && u.ferryDestination == null &&
    u.ferryJointOrderId == null && !u.ferrySupport && u.raidGroup == null && !u.recoveryMission &&
    voyageStages.includes(u.ferryStage) &&
    (u.aiIslandExpedition === true && u.ferryOriginCity === u.guardCity ||
      u.aiIslandExpedition == null && u.ferryOriginCity == null && u.ferryIsland >= 3);
  if (state.resourceIslandsState !== undefined && (
    !Array.isArray(state.resourceIslandsState) || state.resourceIslandsState.length > islandLimit ||
    state.resourceIslandsState.some((island) => island && (
      [island.aiControllerIndex, island.occupyingCity].some((owner) => owner != null &&
        (!Number.isInteger(owner) || owner < 0 || owner >= state.cities.length)) ||
      (island.contested != null && typeof island.contested !== "boolean") ||
      [[island.garrisonSupply, 30], [island.pirateShoreHp, 100], [island.specialCache, 80],
        [island.recontestAt, state.time + 80]].some(([value, max]) => value != null &&
          (!Number.isFinite(value) || value < 0 || value > max))
    ))
  )) throw Error("島嶼資料無效");
  for (const u of state.units)
    if (
      !TYPES.has(u.type) ||
      typeof u.enemy !== "boolean" ||
      (u.aiIslandExpedition != null && !aiIslandVoyage(u)) ||
      (u.ferryIsland != null && (u.ferryDestination != null ||
        !Number.isInteger(u.ferryIsland) || u.ferryIsland < 0 || u.ferryIsland >= islandLimit || !ferryTypes.has(u.type) ||
        !(u.recoveryMission === true
          ? ["rescueDeparture", "rescueToIsland", "rescueWaiting", "rescueBoarding", "rescueReturn"].includes(u.ferryStage)
          : u.enemy ? aiIslandVoyage(u) : u.ferryStage === "pickup" || voyageStages.includes(u.ferryStage)))) ||
      (u.resourceGuardIsland != null && (!Number.isInteger(u.resourceGuardIsland) ||
        u.resourceGuardIsland < 0 || u.resourceGuardIsland >= islandLimit)) ||
      (u.releasedAutonomous != null && (u.releasedAutonomous !== true ||
        u.enemy || u.autonomousHome != null || u.allyTroop === true)) ||
      (u.allyTroop != null && typeof u.allyTroop !== "boolean") ||
      (u.allyTroop === true && (u.enemy || !Number.isInteger(u.allyHome) ||
        u.allyHome < 0 || u.allyHome >= state.cities.length)) ||
      (u.reserveCity != null && (!u.enemy || !Number.isInteger(u.reserveCity) ||
        u.reserveCity < 0 || u.reserveCity >= state.cities.length)) ||
      (u.guardCity != null && (!Number.isInteger(u.guardCity) ||
        u.guardCity < 0 || u.guardCity >= state.cities.length)) ||
      (u.autonomousHome != null && (!Number.isInteger(u.autonomousHome) ||
        u.autonomousHome < 0 || u.autonomousHome >= state.cities.length ||
        state.cities[u.autonomousHome]?.autonomous !== true ||
        (u.enemy && u.mode !== "uprising"))) ||
      !Number.isFinite(u.hp) ||
      u.hp < 0 ||
      u.hp > 5000 ||
      !Number.isFinite(u.ammo) ||
      u.ammo < 0 ||
      u.ammo > 200 ||
      ![u.x, u.z].every((v) => Number.isFinite(v) && Math.abs(v) < 3200) ||
      !(
        u.target === null ||
        (Number.isInteger(u.target) && u.target >= 0 && u.target < state.cities.length)
      )
    )
      throw Error("部隊資料無效");
  for (const b of state.buildings)
    if (!BUILDINGS.has(b.type) || ![b.x, b.z, b.hp].every(Number.isFinite) ||
        (b.rebuildRemaining != null && (b.hp !== 0 || ["hq", "wall", "mine"].includes(b.type) ||
          !Number.isFinite(b.rebuildRemaining) || b.rebuildRemaining <= 0 || b.rebuildRemaining > 24)))
      throw Error("基地資料無效");
  if (state.buildings.filter((b) => b.type === "hq").length !== 1)
    throw Error("指揮中心資料無效");
  const validReserve = (entry) => {
    if (typeof entry === "string") return TYPES.has(entry);
    return Array.isArray(entry) && entry.length === 3 && TYPES.has(entry[0]) &&
      Number.isFinite(entry[1]) && entry[1] > 0 && entry[1] <= 2000 &&
      Number.isFinite(entry[2]) && entry[2] >= 0 && entry[2] <= 200;
  };
  for (const c of state.cities) {
    if (c?.wallHp !== undefined && (!Array.isArray(c.wallHp) || c.wallHp.length !== 6 ||
      c.wallHp.some((hp) => !Number.isFinite(hp) || hp < 0 || hp > 400)))
      throw Error("城牆耐久資料無效");
    if (
      !Number.isFinite(c.hp) ||
      c.hp < 0 ||
      !Number.isFinite(c.fort) ||
      c.fort < 0 ||
      typeof c.owned !== "boolean" ||
      typeof c.scouted !== "boolean" ||
      (c.alliedDefenseDamageUntil !== undefined && (!Number.isFinite(c.alliedDefenseDamageUntil) ||
        c.alliedDefenseDamageUntil < 0 || c.alliedDefenseDamageUntil > state.time + 15)) ||
      (c.uprisingCapture !== undefined && (!Number.isFinite(c.uprisingCapture) ||
        c.uprisingCapture < 0 || c.uprisingCapture > 30 || !c.owned || c.uprising !== true)) ||
      (c.outpost != null && typeof c.outpost !== "boolean") ||
      (c.autonomous != null && (typeof c.autonomous !== "boolean" || c.autonomous && !c.owned)) ||
      (c.aiFacilityWork?.openSite != null && (!world || c.aiFacilityWork.type !== "camp" ||
        c.aiFacilityWork.owner != null || c.aiFacilityWork.slot != null ||
        ![c.aiFacilityWork.openSite.x,c.aiFacilityWork.openSite.z].every(v => Number.isFinite(v) && Math.abs(v)<3200) ||
        !Number.isFinite(c.aiFacilityWork.remaining) || c.aiFacilityWork.remaining < 0 ||
        c.aiFacilityWork.remaining > (c.aiFacilityWork.campPhase === "survey" ? 12 : 24) ||
        (c.aiFacilityWork.campPhase != null && !["travel","survey","build"].includes(c.aiFacilityWork.campPhase)) ||
        (c.aiFacilityWork.campPaid != null && c.aiFacilityWork.campPaid !== true) ||
        (c.aiFacilityWork.campPhase === "build" && c.aiFacilityWork.campPaid !== true) ||
        (c.aiFacilityWork.builderIndex != null && (!Number.isInteger(c.aiFacilityWork.builderIndex) ||
          state.units[c.aiFacilityWork.builderIndex]?.mode !== "campWork")))) ||
      (c.facilities != null && (!Array.isArray(c.facilities) || c.facilities.length > 11 ||
        c.facilities.some((facility) => !facility || !BUILDINGS.has(facility.type) ||
          !Number.isFinite(facility.hp) || facility.hp < 0 || facility.hp > 500 ||
          !Number.isFinite(facility.ammo) || facility.ammo < 0 || facility.ammo > 200))) ||
      (c.outpostRecruitAt != null && !Number.isFinite(c.outpostRecruitAt)) ||
      (c.requiresRescout != null && typeof c.requiresRescout !== "boolean") ||
      (c.reserveRoster != null && (!Array.isArray(c.reserveRoster) || c.reserveRoster.length > 50 ||
        !c.reserveRoster.every(validReserve))) ||
      (c.formerAllianceId != null && (!Number.isInteger(c.formerAllianceId) ||
        c.formerAllianceId < 0 || c.formerAllianceId >= state.cities.length)) ||
      (c.allianceId != null && (!Number.isInteger(c.allianceId) ||
        c.allianceId < 0 || c.allianceId >= state.cities.length))
    )
      throw Error("城鎮資料無效");
  }
  return state;
}
function createWarClashApi(store) {
  store.db.exec(
    "CREATE TABLE IF NOT EXISTS war_clash_saves(uid TEXT PRIMARY KEY REFERENCES players(id),revision INTEGER NOT NULL,state TEXT NOT NULL,updated INTEGER NOT NULL)",
  );
  const rates = new Map();
  return async (req, res, pathname) => {
    if (pathname !== "/api/war-clash/save") return false;
    const send = (status, body) => {
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(JSON.stringify(body));
    };
    try {
      if (!["GET", "PUT"].includes(req.method)) {
        send(405, { message: "不支援此操作" });
        return true;
      }
      const cookie = (req.headers.cookie || "")
        .split(";")
        .map((s) => s.trim())
        .find((s) => s.startsWith("bayfront_session="))
        ?.split("=")[1];
      const user = store.auth(cookie);
      if (!user) {
        send(401, { message: "請先在大廳登入，即可同步獨立戰役存檔。" });
        return true;
      }
      if (req.method === "GET") {
        const row = store.db
          .prepare(
            "SELECT revision,state,updated FROM war_clash_saves WHERE uid=?",
          )
          .get(user.id);
        send(200, {
          owner: user.id,
          save: row
            ? {
                revision: row.revision,
                state: JSON.parse(row.state),
                updated: row.updated,
              }
            : null,
        });
        return true;
      }
      if (
        req.headers["x-city-client"] !== "bayfront" ||
        (req.headers.origin &&
          new URL(req.headers.origin).host !== req.headers.host)
      ) {
        send(403, { message: "不允許跨來源儲存" });
        return true;
      }
      if (!req.headers["content-type"]?.startsWith("application/json")) {
        send(415, { message: "需要 JSON 格式" });
        return true;
      }
      const t = Date.now(),
        rate = rates.get(user.id);
      if (rate && t - rate < 1000) {
        send(429, { message: "儲存過於頻繁，請稍候" });
        return true;
      }
      rates.set(user.id, t);
      if (rates.size > 2000)
        for (const [k, v] of rates) if (t - v > 60000) rates.delete(k);
      let n = 0,
        chunks = [];
      for await (const c of req) {
        n += c.length;
        if (n > 2 * 1024 * 1024) {
          send(413, { message: "戰役存檔超過 2 MiB 上限" });
          return true;
        }
        chunks.push(c);
      }
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString());
        validate(body.state);
      } catch (e) {
        send(422, { message: e.message || "存檔無效" });
        return true;
      }
      const old = store.db
        .prepare("SELECT revision FROM war_clash_saves WHERE uid=?")
        .get(user.id);
      if ((old?.revision ?? 0) !== body.revision) {
        send(409, { message: "其他裝置有較新存檔，請先載入雲端版本。" });
        return true;
      }
      const revision = (old?.revision ?? 0) + 1;
      store.db
        .prepare("INSERT OR REPLACE INTO war_clash_saves VALUES(?,?,?,?)")
        .run(user.id, revision, JSON.stringify(body.state), t);
      send(200, { owner: user.id, revision, updated: t });
    } catch {
      send(500, { message: "雲端存檔暫時無法使用，本機進度仍保留。" });
    }
    return true;
  };
}
module.exports = { createWarClashApi, validate };
