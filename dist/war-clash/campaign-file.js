export const CITY_INFRASTRUCTURE_TYPES = Object.freeze([
  "power", "repair", "supply", "factory", "arms", "camp", "refinery", "airfield", "port", "radar", "missile",
]);
export const RECOVERY_BUILD_SECONDS = 30;
export const cleanRescueBuild = value => value === -1 ||
  Number.isFinite(value) && value >= 0 && value <= RECOVERY_BUILD_SECONDS ? value : undefined;
export const FORT_REPAIR_SECONDS = 12;
export function cleanFortRepairElapsed(value) {
  return Number.isFinite(value) && value >= 0 && value < FORT_REPAIR_SECONDS ? value : undefined;
}
import { WORLD_LAYOUT, knownCampaignLayout } from "./campaign-world.js";

export const ALLY_INVITE_SECONDS = 35;
export const ALLIED_DEFENSE_SECONDS = 150;
export const PLAYER_HQ_DEFENSE = "player-hq";
export const HQ_DEFENSE_DAMAGE_SECONDS = 15;
export const CITY_GROUND_TRAINING = Object.freeze({
  infantry: Object.freeze({facility:"camp",cost:60,seconds:12}),
  tank: Object.freeze({facility:"factory",cost:120,seconds:20}),
  apc: Object.freeze({facility:"factory",cost:90,seconds:16}),
  recon: Object.freeze({facility:"factory",cost:75,seconds:14}),
});
export const CITY_TRAINING = Object.freeze({
  ...CITY_GROUND_TRAINING,
  heli: Object.freeze({facility:"airfield",cost:180,seconds:24}),
  jet: Object.freeze({facility:"airfield",cost:240,seconds:30}),
  landing: Object.freeze({facility:"port",cost:160,seconds:24}),
  ship: Object.freeze({facility:"port",cost:260,seconds:32}),
});
export const CITY_PRODUCTION_WORK = Object.freeze({airfield:360,port:300,power:280});
export const FACILITY_REBUILD_SECONDS = 24;
export function isRebuildableFacility(type) {
  return BUILDINGS.has(type) && type !== "hq" && type !== "wall" && type !== "mine";
}
export function cleanFacilityRebuild(value) {
  return Number.isFinite(value) && value > 0 && value <= FACILITY_REBUILD_SECONDS ? value : undefined;
}
export function cleanCityTraining(value) {
  if (!value || !Object.hasOwn(CITY_TRAINING,value.type) || typeof value.owner !== "string" ||
      value.owner.length > 120 || !Number.isFinite(value.remaining) || value.remaining < 0 ||
      value.remaining > CITY_TRAINING[value.type].seconds) return undefined;
  const site=value.site;
  if (site!=null && (!Number.isFinite(site.x)||!Number.isFinite(site.z)||
      Math.abs(site.x)>10000||Math.abs(site.z)>10000)) return undefined;
  return {type:value.type,owner:value.owner,remaining:value.remaining,
    ...(site!=null && {site:{x:site.x,z:site.z}})};
}
const FERRY_TYPES = new Set(["landing", "troopship", "supplyship", "carrier"]);
export const isFerryType = (type) => FERRY_TYPES.has(type);

// 保存被迫滯留外海的救援任務可重新核對的原盟港名冊；舊存檔沒有此欄仍可載入。
export function cleanRescueRefuge(unit, cityCount) {
  const r = unit?.rescueRefuge;
  const validCity = i => Number.isInteger(i) && i >= 0 && i < cityCount;
  if (!r || unit.enemy !== true || unit.recoveryMission !== true || !isFerryType(unit.type) ||
      !(r.waiting === true ? ["rescueToIsland", "rescueReturn"] :
        ["rescueDeparture", "rescueToIsland", "rescueWaiting", "rescueBoarding", "rescueReturn"]).includes(unit.ferryStage) ||
      !validCity(r.alliance) || typeof r.victimFollows !== "boolean" || typeof r.waiting !== "boolean" ||
      !Array.isArray(r.ports) || !r.ports.length || r.ports.length > cityCount) return undefined;
  const seen = new Set();
  for (const p of r.ports) {
    if (!Array.isArray(p) || p.length !== 2 || !validCity(p[0]) || seen.has(p[0]) ||
        typeof p[1] !== "string" || !p[1] || p[1].length > 120) return undefined;
    seen.add(p[0]);
  }
  return { alliance:r.alliance, waiting:r.waiting, victimFollows:r.victimFollows, ports:r.ports.map(([i,nation]) => [i,nation]) };
}

export function isAiIslandVoyage(unit, layout) {
  const current = unit.aiIslandExpedition === true && unit.ferryOriginCity === unit.guardCity;
  // islands.1 stored the mission implicitly as a city-owned ferry headed to an ordinary island.
  const earlier = unit.aiIslandExpedition == null && unit.ferryOriginCity == null && unit.ferryIsland >= 3;
  return layout === WORLD_LAYOUT && unit.enemy === true && isFerryType(unit.type) &&
    Number.isInteger(unit.guardCity) && Number.isInteger(unit.ferryIsland) &&
    unit.ferryIsland >= 0 && unit.ferryIsland < 10 && unit.ferryDestination == null &&
    unit.ferryJointOrderId == null && !unit.ferrySupport && unit.raidGroup == null && !unit.recoveryMission &&
    ["boarding", "outbound", "crossing", "arrival", "returnCoast", "returnDock", "returnSea"].includes(unit.ferryStage) &&
    (current || earlier);
}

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
const AIRCRAFT_TYPES = new Set(["jet", "heli", "attackheli", "transportheli", "interceptor",
  "bomber", "drone", "stealthjet", "gunship", "tanker"]);
export const AIR_OPERATION_PHASE_LIMITS = Object.freeze({ approach: 0, landing: 2.2, refuel: 0.5, takeoff: 2.6 });
function cleanAircraftOperation(unit, state) {
  const op = unit.aircraftOperation;
  if (!AIRCRAFT_TYPES.has(unit.type) || unit.disabled || unit.hp <= 0 || unit.mode === "aboard" ||
      !op || typeof op.phase !== "string" || !Object.hasOwn(AIR_OPERATION_PHASE_LIMITS, op.phase) ||
      !Number.isInteger(op.index) || op.index < 0 ||
      !Number.isFinite(op.elapsed) || op.elapsed < 0 || op.elapsed > AIR_OPERATION_PHASE_LIMITS[op.phase] ||
      typeof op.rtb !== "boolean" || (op.phase === "takeoff" && op.rtb) ||
      (op.fromCenter != null && (op.phase !== "takeoff" || typeof op.fromCenter !== "boolean"))) return undefined;
  const { kind, index, phase, elapsed, altitude, initialAltitude, rtb } = op;
  const minY = kind === "carrier" ? 1.45 : 0.65;
  if (!Number.isFinite(altitude) || altitude < minY || altitude > 10 ||
      (phase === "landing" ? !Number.isFinite(initialAltitude) || initialAltitude < altitude || initialAltitude > 10
        : initialAltitude != null)) return undefined;
  const site = kind === "city" ? state.cities[index] : kind === "airfield" ? state.buildings[index] :
    kind === "carrier" ? state.units[index] : null;
  if (!site || site.hp <= 0 || (kind === "city" ? site.abandoned || site.uprising :
      site.type !== kind || kind === "carrier" && site.disabled)) return undefined;
  // 所有權與地圖實際基地在遊戲還原時再次判斷；備份不接受座標或非白名單資料。
  return { kind, index, phase, elapsed, altitude, rtb,
    ...(phase === "landing" && { initialAltitude }),
    ...(phase === "takeoff" && op.fromCenter === true && { fromCenter:true }) };
}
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
export const MAX_TRAINING_SLOTS = 56 + 4 * 3 + 24 + 36;
const maxPlayerUnits = Math.ceil(MAX_TRAINING_SLOTS / 0.7);

function validate(state) {
  if (
    !state ||
    state.version !== 3 ||
    (state.campaignLayout !== undefined && !knownCampaignLayout(state.campaignLayout)) ||
    (state.campaignLayout === WORLD_LAYOUT && state.cities?.length !== 84) ||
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
  // 自治守軍改編後仍要存檔，即使一般部隊正滿編。
  if (fieldUnits.length - released > maxPlayerUnits || released > state.cities.length * 12)
    throw Error("我方部隊超過存檔上限");
  if (ownUnits.filter(unit => unit.type === "recovery").length > maxPlayerUnits + state.cities.length + state.buildings.length)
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
      (front.playerTarget != null && typeof front.playerTarget !== "boolean") ||
      (front.lastExchange != null && !Number.isFinite(front.lastExchange))) ||
      new Set(fronts.flatMap((front) => [front.source, front.target])).size !== fronts.length * 2)
      throw Error("城際攻勢資料無效");
  }

  if (state.attackOrders !== undefined && (
    !Array.isArray(state.attackOrders) || state.attackOrders.length > state.cities.length ||
    new Set(state.attackOrders.map((order) => order?.target)).size !== state.attackOrders.length ||
    state.attackOrders.some((order) => !Number.isInteger(order?.target) ||
      order.target < 0 || order.target >= state.cities.length || ![3, 4, 6].includes(order.limit) ||
      (order.expedite !== undefined && typeof order.expedite !== "boolean") ||
      (order.voyageFailed !== undefined && typeof order.voyageFailed !== "boolean"))
  )) throw Error("進攻整備命令無效");

  if ([state.playerAlliance, state.allianceOffer].some((index) => index != null &&
      (!Number.isInteger(index) || index < 0 || index >= state.cities.length)) ||
      (state.nextPlayerOffer != null && !Number.isFinite(state.nextPlayerOffer))) throw Error("玩家聯盟資料無效");
  const invite = state.allyOffensiveInvite;
  if (invite != null && (![invite.source, invite.target].every((index) =>
      Number.isInteger(index) && index >= 0 && index < state.cities.length) ||
      invite.source === invite.target || !Number.isFinite(invite.expires) || invite.expires < 0 ||
      invite.expires > state.time + ALLY_INVITE_SECONDS)) throw Error("盟軍邀請資料無效");
  // Older saves lack recruitment fields and keep the original defaults.
  if (
    (state.recruits !== undefined && (!Number.isInteger(state.recruits) || state.recruits < 0 || state.recruits > 60)) ||
    (state.recruitTimer !== undefined && (!Number.isFinite(state.recruitTimer) || state.recruitTimer < 0 || state.recruitTimer > 18)) ||
    (state.recoveryUntil !== undefined && (!Number.isFinite(state.recoveryUntil) || state.recoveryUntil < 0)) ||
    (state.raidActive !== undefined && typeof state.raidActive !== "boolean") ||
    (state.allowRaids !== undefined && typeof state.allowRaids !== "boolean")
  ) throw Error("招募或整補資料無效");
  if (state.training !== undefined && (
    !Array.isArray(state.training) || state.training.length > MAX_TRAINING_SLOTS ||
    state.training.some((entry) =>
      !entry || !TYPES.has(entry.type) ||
      !Number.isFinite(entry.remaining) || entry.remaining < 0 || entry.remaining > 12 ||
      (entry.facility != null && !BUILDINGS.has(entry.facility)) ||
      (entry.facilityCity != null && (!entry.facility || !Number.isInteger(entry.facilityCity) ||
        entry.facilityCity < 0 || entry.facilityCity >= state.cities.length))
    )
  )) throw Error("訓練佇列資料無效");
  const islandLimit = state.campaignLayout === WORLD_LAYOUT ? 10 : 7;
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
      (u.ferryDestination === PLAYER_HQ_DEFENSE && (!u.enemy || !isFerryType(u.type) ||
        u.ferrySupport || u.ferryJointOrderId != null || u.raidGroup != null ||
        !["boarding","outbound","crossing","arrival","aidStandby","pickup","returnCoast","returnSea","returnDock"].includes(u.ferryStage))) ||
      (u.aiIslandExpedition != null && !isAiIslandVoyage(u, state.campaignLayout)) ||
      (u.ferryIsland != null && (u.ferryDestination != null ||
        !Number.isInteger(u.ferryIsland) || u.ferryIsland < 0 || u.ferryIsland >= islandLimit ||
        !isFerryType(u.type) ||
        !(u.recoveryMission === true
          ? ["rescueDeparture", "rescueToIsland", "rescueWaiting", "rescueBoarding", "rescueReturn"].includes(u.ferryStage)
          : (!u.enemy || isAiIslandVoyage(u, state.campaignLayout)) &&
          ["boarding", "outbound", "crossing", "arrival", "pickup", "returnCoast", "returnDock", "returnSea"].includes(u.ferryStage)))) ||
      (u.ferryManifestSize != null && (!isFerryType(u.type) || !Number.isInteger(u.ferryManifestSize) ||
        u.ferryManifestSize < 1 || u.ferryManifestSize > 8)) ||
      (u.ferryLeftAshore != null && (u.enemy || !isFerryType(u.type) ||
        !["returnDock", "returnCoast", "returnSea"].includes(u.ferryStage) ||
        !Number.isInteger(u.ferryLeftAshore) || u.ferryLeftAshore < 1 ||
        !Number.isInteger(u.ferryManifestSize) || u.ferryLeftAshore > u.ferryManifestSize)) ||
      (u.resourceGuardIsland != null && (!Number.isInteger(u.resourceGuardIsland) ||
        u.resourceGuardIsland < 0 || u.resourceGuardIsland >= islandLimit ||
        u.enemy && (state.campaignLayout !== WORLD_LAYOUT || !Number.isInteger(u.guardCity) ||
          !["guard","disabled"].includes(u.mode) || AIRCRAFT_TYPES.has(u.type) || isFerryType(u.type)))) ||
      (u.reserveCity != null && (!u.enemy || !Number.isInteger(u.reserveCity) ||
        u.reserveCity < 0 || u.reserveCity >= state.cities.length)) ||
      (u.guardCity != null && (!Number.isInteger(u.guardCity) ||
        u.guardCity < 0 || u.guardCity >= state.cities.length)) ||
      (u.originCity != null && (!Number.isInteger(u.originCity) ||
        u.originCity < 0 || u.originCity >= state.cities.length)) ||
      (u.autonomousHome != null && (!Number.isInteger(u.autonomousHome) ||
        u.autonomousHome < 0 || u.autonomousHome >= state.cities.length ||
        state.cities[u.autonomousHome]?.autonomous !== true ||
        (u.enemy && u.mode !== "uprising"))) ||
      (u.releasedAutonomous != null && (u.releasedAutonomous !== true ||
        u.enemy || u.autonomousHome != null || u.allyTroop === true)) ||
      (u.allyTroop != null && typeof u.allyTroop !== "boolean") ||
      (u.allyHome != null && (!Number.isInteger(u.allyHome) || u.allyHome < 0 ||
        u.allyHome >= state.cities.length || u.allyTroop !== true || u.enemy)) ||
      (u.jointOccupation != null && typeof u.jointOccupation !== "boolean") ||
      (u.ferrySupport != null && (typeof u.ferrySupport !== "boolean" ||
        (u.ferrySupport && (u.enemy || !isFerryType(u.type) || !Number.isInteger(u.ferryDestination) ||
          u.ferryDestination < 0 || u.ferryDestination >= state.cities.length)))) ||
      (u.fuel != null && (!Number.isFinite(u.fuel) || u.fuel < 0 || u.fuel > 2000)) ||
      (u.launchCarrierIndex != null && (!Number.isInteger(u.launchCarrierIndex) ||
        state.units[u.launchCarrierIndex]?.type !== "carrier")) ||
      (u.alliedRepairCity != null && (u.enemy || !Number.isInteger(u.alliedRepairCity) ||
        u.alliedRepairCity < 0 || u.alliedRepairCity >= state.cities.length)) ||
      (u.recoveryTransport != null && typeof u.recoveryTransport !== "boolean") ||
      (u.recoveryStationKey != null && (u.type !== "recovery" || typeof u.recoveryStationKey !== "string" ||
        !/^(?:c:[0-9]{1,3}|b:-?[0-9]{1,5}\.[0-9]{2},-?[0-9]{1,5}\.[0-9]{2})$/.test(u.recoveryStationKey))) ||
      (u.recoveryMission != null && (typeof u.recoveryMission !== "boolean" || !isFerryType(u.type))) ||
      (u.rescueRefuge != null && !cleanRescueRefuge(u, state.cities.length)) ||
      (u.rescueTruckIndex != null && (!Number.isInteger(u.rescueTruckIndex) || u.rescueTruckIndex < 0 || u.rescueTruckIndex >= state.units.length)) ||
      (u.rescueVictimIndex != null && (!Number.isInteger(u.rescueVictimIndex) || u.rescueVictimIndex < 0 || u.rescueVictimIndex >= state.units.length)) ||
      (u.rescuePickup != null && (!Number.isFinite(u.rescuePickup.x) || !Number.isFinite(u.rescuePickup.z) ||
        Math.abs(u.rescuePickup.x) >= 3200 || Math.abs(u.rescuePickup.z) >= 3200)) ||
      !Number.isFinite(u.hp) ||
      u.hp < 0 ||
      u.hp > 5000 ||
      !Number.isFinite(u.ammo) ||
      u.ammo < 0 ||
      u.ammo > 200 ||
      ![u.x, u.z].every((v) => Number.isFinite(v) && Math.abs(v) < 3200) ||
      !(
        u.target === null ||
        (u.target === PLAYER_HQ_DEFENSE && u.enemy &&
          ["alliedSupport", "embarking", "aboard"].includes(u.mode)) ||
        (Number.isInteger(u.target) && u.target >= 0 && u.target < state.cities.length)
      )
    )
      throw Error("部隊資料無效");
  for (const b of state.buildings)
    if (!BUILDINGS.has(b.type) || ![b.x, b.z, b.hp].every(Number.isFinite) ||
        (b.rebuildRemaining != null && (b.hp !== 0 || !isRebuildableFacility(b.type) ||
          cleanFacilityRebuild(b.rebuildRemaining) == null)))
      throw Error("基地資料無效");
  if (state.buildings.filter((b) => b.type === "hq").length !== 1)
    throw Error("指揮中心資料無效");
  const validReserve = (entry) => {
    if (typeof entry === "string") return TYPES.has(entry);
    return Array.isArray(entry) && entry.length === 3 && TYPES.has(entry[0]) &&
      Number.isFinite(entry[1]) && entry[1] > 0 && entry[1] <= 5000 &&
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
      (c.autonomousAlertUntil !== undefined && (!c.owned || !c.autonomous ||
        !Number.isFinite(c.autonomousAlertUntil) || c.autonomousAlertUntil < 0 ||
        c.autonomousAlertUntil > state.time + 25)) ||
      (c.uprisingCapture !== undefined && (!Number.isFinite(c.uprisingCapture) ||
        c.uprisingCapture < 0 || c.uprisingCapture > 30 || !c.owned || c.uprising !== true)) ||
      (c.outpost != null && typeof c.outpost !== "boolean") ||
      (c.outpostRecruitAt != null && !Number.isFinite(c.outpostRecruitAt)) ||
      (c.requiresRescout != null && typeof c.requiresRescout !== "boolean") ||
      (c.reserveRoster != null && (!Array.isArray(c.reserveRoster) || c.reserveRoster.length > 50 ||
        !c.reserveRoster.every(validReserve))) ||
      (c.formerAllianceId != null && (!Number.isInteger(c.formerAllianceId) ||
        c.formerAllianceId < 0 || c.formerAllianceId >= state.cities.length)) ||
      (c.sharedBy != null && (!c.owned || !Number.isInteger(c.sharedBy) ||
        c.sharedBy < 0 || c.sharedBy >= state.cities.length)) ||
      (c.abandoned != null && typeof c.abandoned !== "boolean") ||
      (c.abandoned === true && !c.owned) ||
      (c.autonomous != null && (typeof c.autonomous !== "boolean" || c.autonomous && !c.owned)) ||
      (c.aiFacilityWork != null && (!(c.aiFacilityWork.owner == null ? CITY_INFRASTRUCTURE_TYPES.includes(c.aiFacilityWork.type) :
          typeof c.aiFacilityWork.owner === "string" && c.aiFacilityWork.owner.length <= 120 &&
            (Object.hasOwn(CITY_PRODUCTION_WORK,c.aiFacilityWork.type) ||
              c.aiFacilityWork.rebuild === true && isRebuildableFacility(c.aiFacilityWork.type))) ||
        (c.aiFacilityWork.campPhase != null
          ? !c.aiFacilityWork.openSite || !["travel","survey","build"].includes(c.aiFacilityWork.campPhase) ||
            !Number.isFinite(c.aiFacilityWork.remaining) || c.aiFacilityWork.remaining < 0 ||
            c.aiFacilityWork.remaining > (c.aiFacilityWork.campPhase === "survey" ? 12 : 24) ||
            (c.aiFacilityWork.campPaid != null && c.aiFacilityWork.campPaid !== true) ||
            (c.aiFacilityWork.campPhase === "build" && c.aiFacilityWork.campPaid !== true) ||
            (c.aiFacilityWork.builderIndex != null && (!Number.isInteger(c.aiFacilityWork.builderIndex) ||
              state.units[c.aiFacilityWork.builderIndex]?.mode !== "campWork"))
          : c.aiFacilityWork.owner == null ? ![12,24].includes(c.aiFacilityWork.remaining) :
            !Number.isFinite(c.aiFacilityWork.remaining) || c.aiFacilityWork.remaining<=0 || c.aiFacilityWork.remaining>24) ||
        (c.aiFacilityWork.openSite != null && (c.aiFacilityWork.type !== "camp" || state.campaignLayout !== WORLD_LAYOUT ||
          c.aiFacilityWork.owner != null || c.aiFacilityWork.slot != null ||
          ![c.aiFacilityWork.openSite.x,c.aiFacilityWork.openSite.z].every(v => Number.isFinite(v) && Math.abs(v)<3200))) ||
        (c.aiFacilityWork.relocate != null && (c.aiFacilityWork.relocate !== true ||
          c.aiFacilityWork.type!=="port" || c.aiFacilityWork.owner==null || !Number.isInteger(c.aiFacilityWork.slot))) ||
        (c.aiFacilityWork.rebuild != null && (c.aiFacilityWork.rebuild !== true ||
          !Number.isInteger(c.aiFacilityWork.slot))) ||
        (c.aiFacilityWork.slot != null && (!Number.isInteger(c.aiFacilityWork.slot) ||
          c.aiFacilityWork.slot < 0 || c.aiFacilityWork.slot >= 11)))) ||
      (c.facilities != null && (!Array.isArray(c.facilities) || c.facilities.length > 11 ||
        c.facilities.some((facility) => !facility || !BUILDINGS.has(facility.type) ||
          !Number.isFinite(facility.hp) || facility.hp < 0 || facility.hp > 500 ||
          !Number.isFinite(facility.ammo) || facility.ammo < 0 || facility.ammo > 200 ||
          (facility.aiSite != null && (!CITY_INFRASTRUCTURE_TYPES.includes(facility.type) && !Object.hasOwn(CITY_PRODUCTION_WORK,facility.type) ||
            ![facility.aiSite.x, facility.aiSite.z].every(v => Number.isFinite(v) && Math.abs(v) < 3200)))))) ||
      (c.allianceId != null && (!Number.isInteger(c.allianceId) ||
        c.allianceId < 0 || c.allianceId >= state.cities.length))
    )
      throw Error("城鎮資料無效");
  }
  return state;
}

export function restoreCityRecords(cities, savedCities) {
  cities.forEach((city, index) => {
    if (savedCities[index]) {
      const { facilities, ...record } = savedCities[index];
      Object.assign(city, { autonomous: false, abandoned: false, sharedBy: undefined, aiFacilityWork: undefined }, record);
    }
    else Object.assign(city, {
      hp: city.max,
      fort: city.maxfort,
      owned: false,
      autonomous: false,
      abandoned: false,
      sharedBy: undefined,
      scouted: false,
      stock: 500,
      stability: undefined,
      uprising: false,
      allianceId: undefined,
      rebuildDelay: 0,
      aiFacilityWork: undefined,
      reserveRoster: undefined,
      requiresRescout: false,
      outpost: false,
      outpostRecruitAt: undefined,
      formerAllianceId: undefined,
    });
  });
  return cities;
}

export const MAX_CAMPAIGN_BYTES = 2 * 1024 * 1024;

const fields = (value, keys) => Object.fromEntries(
  keys.filter((key) => Object.hasOwn(value, key)).map((key) => [key, value[key]]),
);

// 投票備份僅保留可驗證的索引、選項代號、時鐘與回覆排程；名稱由戰役重新產生。
export function cleanAllianceJointOrders(value, cityCount, time) {
  if (!Array.isArray(value)) return [];
  const cityIndex = (index) => Number.isInteger(index) && index >= 0 && index < cityCount;
  const seen = new Set();
  return value.slice(0, cityCount).flatMap((order) => {
    const {allianceId, targetIndex, startedAt, lastProgressAt} = order ?? {};
    if (!cityIndex(allianceId) || seen.has(allianceId) || !cityIndex(targetIndex) ||
        !Number.isFinite(startedAt) || startedAt < 0 || startedAt > time ||
        !Number.isFinite(lastProgressAt) || lastProgressAt < startedAt || lastProgressAt > time) return [];
    seen.add(allianceId);
    return [{allianceId, targetIndex, startedAt, lastProgressAt}];
  });
}
export function cleanPlayerVoyageReports(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 92).filter((entry) => Array.isArray(entry) && entry.length === 2 &&
    typeof entry[0] === "string" && /^(?:city:(?:[0-7]?\d|8[0-3])|island:[0-6])$/.test(entry[0]) &&
    typeof entry[1] === "string" && entry[1].length > 0 && entry[1].length <= 140 &&
    !/[\r\n<>]/.test(entry[1]));
}
export function cleanAllianceVoteRecords(value) {
  if (!Array.isArray(value)) return [];
  const cityId = (id) => Number.isInteger(id) && id >= 0 && id < 84;
  const voterId = (id) => id === "player" || cityId(id);
  const asId = (id) => id === "player" ? id : /^\d{1,2}$/.test(id) ? Number(id) : null;
  const optionId = (id) => typeof id === "string" &&
    /^(?:abstain|reject_attack|demote|keep|hegemony|federation|player|city_\d{1,2}|\d{1,2})$/.test(id);
  return value.slice(0, 85).filter((v) => v && (v.allianceId === "player-local" || cityId(v.allianceId)) &&
    ["attack", "governance", "leader", "demote"].includes(v.type) &&
    voterId(v.initiatorId) && Number.isFinite(v.startedAt) && v.startedAt >= 0 &&
    Number.isFinite(v.deadline) && v.deadline > v.startedAt && v.deadline - v.startedAt <= 301)
    .map((v) => ({
      allianceId: v.allianceId, type: v.type, initiatorId: v.initiatorId,
      startedAt: v.startedAt, deadline: v.deadline,
      targetCityIndex: cityId(v.targetCityIndex) ? v.targetCityIndex : null,
      candidateIndices: Array.isArray(v.candidateIndices) ? [...new Set(v.candidateIndices.filter(cityId))].slice(0, 4) : [],
      ...(Array.isArray(v.leaderCandidateIds) && {
        leaderCandidateIds: [...new Set(v.leaderCandidateIds.filter(voterId))].slice(0, 85),
      }),
      roster: Array.isArray(v.roster) ? v.roster.slice(0, 85).filter((r) =>
        r && voterId(r.id) && (r.weight === 0.5 || r.weight === 1)).map(({id, weight}) => ({id, weight})) : [],
      votes: Object.fromEntries(Object.entries(v.votes && typeof v.votes === "object" ? v.votes : {})
        .slice(0, 85).filter(([id, choice]) => voterId(asId(id)) && optionId(choice))),
      pending: (Array.isArray(v.pending) ? v.pending : []).slice(0, 84).filter((r) =>
        r && cityId(r.voterId) && Number.isFinite(r.at) && r.at >= v.startedAt && r.at <= v.deadline)
        .map(({voterId, at, abstain}) => ({voterId, at, abstain: abstain === true})).sort((a,b) => a.at - b.at),
    }));
}
// 相容舊存檔，也限制可攜存檔裡的外交索引與計時器。
export function cleanAllianceDiplomacy(value, time, cityCount) {
  const cityId = (id) => Number.isInteger(id) && id >= 0 && id < cityCount;
  const date = (t, max) => Number.isFinite(t) && t >= 0 && t <= time + max;
  const read = (record, isPlayer) => {
    if (!record || typeof record !== "object") return {};
    return {
      ...(cityId(record.formerAlliance) && {formerAlliance:record.formerAlliance}),
      ...(cityId(record.formerAlliance) && date(record.exitAt, 30) && record.exitAt > 0 && {exitAt:record.exitAt}),
      ...(date(record.rejoinUntil, 180) && record.rejoinUntil > time && {rejoinUntil:record.rejoinUntil}),
      ...(date(record.trustUntil, 600) && record.trustUntil > time && {trustUntil:record.trustUntil}),
      ...(!isPlayer && date(record.warningAt, 0) && {warningAt:record.warningAt}),
      ...(!isPlayer && Number.isInteger(record.grievances) && record.grievances >= 0 &&
        record.grievances <= 6 && {grievances:record.grievances}),
      ...(Number.isInteger(record.defensePrestige) && record.defensePrestige > 0 &&
        record.defensePrestige <= 20 && {defensePrestige:record.defensePrestige,
          defensePrestigeAt:date(record.defensePrestigeAt,0) ? record.defensePrestigeAt : time}),
      ...Object.fromEntries([["capturePrestige",18],["missedPrestige",15]].flatMap(([key,limit]) =>
        Number.isInteger(record[key]) && record[key] > 0 && record[key] <= limit
          ? [[key,record[key]],[key+"At",date(record[key+"At"],0) ? record[key+"At"] : time]] : [])),
      ...(date(record.prestigeGovernanceSince,0) && {prestigeGovernanceSince:record.prestigeGovernanceSince}),
      ...(record.prestigeAidIncidents && typeof record.prestigeAidIncidents === "object" && {
        prestigeAidIncidents:Object.fromEntries(Object.entries(record.prestigeAidIncidents).slice(0,cityCount+1)
          .filter(([id,info]) => (id === PLAYER_HQ_DEFENSE || /^(0|[1-9]\d*)$/.test(id) && cityId(Number(id))) &&
            Number.isInteger(info?.peak) && info.peak > 0 && info.peak <= 1000 &&
            Number.isInteger(info.credited) && info.credited > 0 && info.credited <= 6 && info.credited <= info.peak)
          .map(([id,info]) => [id,{peak:info.peak,credited:info.credited}])),
      }),
      ...(Array.isArray(record.prestigeCapturedCities) && {
        prestigeCapturedCities:[...new Set(record.prestigeCapturedCities.filter(cityId))].slice(0,cityCount),
      }),
      ...(record.prestigeIgnoredThreats && typeof record.prestigeIgnoredThreats === "object" && {
        prestigeIgnoredThreats:Object.fromEntries(Object.entries(record.prestigeIgnoredThreats).slice(0,cityCount+1)
          .filter(([id,seen]) => seen === true &&
            (id === PLAYER_HQ_DEFENSE || /^(0|[1-9]\d*)$/.test(id) && cityId(Number(id))))),
      }),
      ...(record.defensePrestigeCalls && typeof record.defensePrestigeCalls === "object" && {
        defensePrestigeCalls: Object.fromEntries(Object.entries(record.defensePrestigeCalls).slice(0, cityCount + 1)
          .filter(([id, info]) => (id === PLAYER_HQ_DEFENSE || /^(0|[1-9]\d*)$/.test(id) && cityId(Number(id))) &&
            date(info?.until, ALLIED_DEFENSE_SECONDS) && info.until > time &&
            Number.isInteger(info.peak) && info.peak > 0 && info.peak <= 1000 &&
            Number.isInteger(info.credited) && info.credited > 0 && info.credited <= 6 && info.credited <= info.peak)
          .map(([id, info]) => [id, {until:info.until, peak:info.peak, credited:info.credited}])),
      }),
      // 舊版的全域 applyAfter 沒有城邦索引，不能帶到新版阻擋其他城市。
      ...(isPlayer && record.retryAfterByCity && typeof record.retryAfterByCity === "object" && {
        retryAfterByCity: Object.fromEntries(Object.entries(record.retryAfterByCity)
          .slice(0, cityCount)
          .filter(([id, at]) => /^(0|[1-9]\d*)$/.test(id) && cityId(Number(id)) && date(at, 90) && at > time)),
      }),
      ...(isPlayer && cityId(record.application?.city) && date(record.application.at, 12) &&
        {application:{city:record.application.city,at:record.application.at}}),
    };
  };
  const ai = new Map();
  for (const item of Array.isArray(value?.ai) ? value.ai.slice(0, cityCount) : []) {
    if (Array.isArray(item) && cityId(item[0]) && !ai.has(item[0])) ai.set(item[0], read(item[1], false));
  }
  return {player:read(value?.player, true),ai:[...ai],reviewAt:date(value?.reviewAt, 30) ? value.reviewAt : time};
}
export function readCampaignFile(json) {
  if (new TextEncoder().encode(json).length > MAX_CAMPAIGN_BYTES)
    throw Error("備份檔超過 2 MiB。");
  const file = JSON.parse(json);
  if (file?.format !== "war-clash-campaign" || file.version !== 1)
    throw Error("這不是支援的 War Clash 備份檔。");
  const state = validate(file.campaign);
  return {
    ...fields(state, ["version", "campaignLayout", "money", "time", "supplyStock", "fuelStock", "upgradeLevel", "lastEnemy", "recruits", "recruitTimer", "recoveryUntil", "raidActive", "allowRaids", "garrisonRoster", "nextRivalCheck", "playerAlliance", "allianceOffer", "nextPlayerOffer", "playerNukeSubUnlocked", "playerDieselSubAutoDeployed", "pirateBribedByPlayer", "pirateBribeUntil", "playerCityName", "playerWarDuration", "emergentCount", "dynastyCount"]),
    ...(state.allianceDiplomacy && {
      allianceDiplomacy: cleanAllianceDiplomacy(state.allianceDiplomacy, state.time, state.cities.length),
    }),
    ...(Number.isFinite(state.nextWorldAllianceFoundingAt) && state.nextWorldAllianceFoundingAt >= 0 &&
      state.nextWorldAllianceFoundingAt <= state.time + 45 && { nextWorldAllianceFoundingAt: state.nextWorldAllianceFoundingAt }),
    ...(Number.isFinite(state.hqDefenseDamageUntil) && state.hqDefenseDamageUntil > state.time &&
      state.hqDefenseDamageUntil <= state.time + HQ_DEFENSE_DAMAGE_SECONDS &&
      {hqDefenseDamageUntil:state.hqDefenseDamageUntil}),
    ...(Array.isArray(state.manualDefenseCalls) && {
      manualDefenseCalls: [...new Set(state.manualDefenseCalls.filter((index) =>
        index === PLAYER_HQ_DEFENSE || Number.isInteger(index) && index >= 0 && index < state.cities.length))].slice(0, 85),
    }),
    ...Object.fromEntries(["alliedDefenseCalls", "defensePlayerReplies"].flatMap((key) =>
      Array.isArray(state[key]) ? [[key, state[key].slice(0, 85).flatMap((entry) => {
        const [index, until] = Array.isArray(entry) ? entry : [];
        return (index === PLAYER_HQ_DEFENSE && key === "alliedDefenseCalls" ||
          Number.isInteger(index) && index >= 0 && index < state.cities.length) &&
          Number.isFinite(until) && until > state.time && until <= state.time + ALLIED_DEFENSE_SECONDS ? [[index, until]] : [];
      })]] : [])),
    ...(state.allyOffensiveInvite && {
      allyOffensiveInvite: fields(state.allyOffensiveInvite, ["source", "target", "expires"]),
    }),
    ...(state.basePos && typeof state.basePos === "object" && Number.isFinite(state.basePos.x) && Number.isFinite(state.basePos.z) && {
      basePos: { x: state.basePos.x, z: state.basePos.z },
    }),
    ...(Array.isArray(state.extinctNations) && {
      extinctNations: state.extinctNations.filter((n) => typeof n === "string").slice(0, 32),
    }),
    ...(Array.isArray(state.activeAllianceVotes) && { activeAllianceVotes: cleanAllianceVoteRecords(state.activeAllianceVotes) }),
    ...(Array.isArray(state.allianceJointOrders) && {
      allianceJointOrders: cleanAllianceJointOrders(state.allianceJointOrders, state.cities.length, state.time),
    }),
    ...(Array.isArray(state.playerVoyageReports) && { playerVoyageReports: cleanPlayerVoyageReports(state.playerVoyageReports) }),
    ...(Array.isArray(state.allianceGovernance) && {
      allianceGovernance: state.allianceGovernance.slice(0, 84).map((g) => ({
        id: Number.isInteger(g?.id) ? g.id : 0,
        mode: g?.mode === "federation" ? "federation" : "hegemony",
        leaderIndex: Number.isInteger(g?.leaderIndex) ? g.leaderIndex : null,
        ...(typeof g?.name === "string" && { name: g.name }),
        ...(g?.leaderId === "player" || Number.isInteger(g?.leaderId) ? { leaderId: g.leaderId } : {}),
        ...(Number.isFinite(g?.lastAttackVoteAt) && { lastAttackVoteAt: g.lastAttackVoteAt }),
        ...(Number.isFinite(g?.lastConstitutionalVoteAt) && { lastConstitutionalVoteAt: g.lastConstitutionalVoteAt }),
      })),
    }),
    ...(Array.isArray(state.resourceIslandsState) && {
      resourceIslandsState: state.resourceIslandsState.slice(0, 12).map((isl) =>
        isl && typeof isl === "object" ? fields(isl, ["name", "inhabitant", "controller", "loyalty", "bribed", "bribeUntil", "outpost", "aiControllerIndex", "occupyingCity",
          "contested", "garrisonSupply", "pirateShoreHp", "specialCache", "recontestAt"]) : null),
    }),
    ...(state.view && typeof state.view === "object" && {
      view: fields(state.view, ["x", "z", "yaw", "zoom", "selected", "overview"]),
    }),
    ...(state.rivalMission && typeof state.rivalMission === "object" && {
      rivalMission: fields(state.rivalMission, ["source", "target", "phase", "deadline", "lastExchange", "playerTarget"]),
    }),
    ...(Array.isArray(state.rivalMissions) && {
      rivalMissions: state.rivalMissions.map((mission) =>
        fields(mission, ["source", "target", "phase", "deadline", "startedAt", "attritionSpent", "lastExchange", "playerTarget", "alliedJoint"])),
    }),
    ...(Array.isArray(state.attackOrders) && {
      attackOrders: state.attackOrders.map((order) => fields(order, ["target", "limit", "expedite", "voyageFailed"])),
    }),

    ...(Array.isArray(state.scoutTimers) && {
      scoutTimers: state.scoutTimers.filter(Boolean).slice(0, state.cities.length)
        .map((timer) => fields(timer, ["index", "t"])),
    }),
    ...(Array.isArray(state.formations) && {
      formations: state.formations.filter(Boolean)
        .map((formation) => fields(formation, ["id", "t"])),
    }),
    ...(Array.isArray(state.training) && { training: state.training.filter(Boolean).slice(0, MAX_TRAINING_SLOTS).map((entry) =>
      fields(entry, ["type", "remaining", "facility", "facilityCity"])) }),
    cities: state.cities.map((city) => ({
      ...fields(city, ["hp", "fort", "owned", "scouted", "stock", "stability", "uprising", "uprisingCapture", "alliedDefenseDamageUntil", "autonomousAlertUntil", "allyIndex",
        "allianceId", "rebuildDelay", "reserveRoster", "requiresRescout", "outpost", "outpostRecruitAt",
        "formerAllianceId", "sharedBy", "abandoned", "autonomous", "nation", "aiOutpost", "isRelocatedCapital", "nukeSubUnlocked", "fortressTier", "dynastyName", "maritimePower",
        "customName", "elevatedAlly", "demoteDefiance", "aiSubordinate", "aiElevatedAlly", "sovereignCity"]),
      ...(cleanCityTraining(city.cityTraining) && { cityTraining: cleanCityTraining(city.cityTraining) }),
      ...(Number.isFinite(city.lastDemoteVoteAt) && city.lastDemoteVoteAt >= 0 &&
        city.lastDemoteVoteAt <= state.time && { lastDemoteVoteAt: city.lastDemoteVoteAt }),
      ...(cleanFortRepairElapsed(city.fortRepairElapsed) != null && { fortRepairElapsed: city.fortRepairElapsed }),
      ...(Number.isFinite(city.lastFortAssaultAt) && city.lastFortAssaultAt <= state.time &&
        city.lastFortAssaultAt >= Math.max(0,state.time-2) && { lastFortAssaultAt: city.lastFortAssaultAt }),
      ...(Array.isArray(city.wallHp) && { wallHp: [...city.wallHp] }),
      ...(city.aiFacilityWork && { aiFacilityWork: {...fields(city.aiFacilityWork, ["type", "remaining", "slot", "rebuild", "owner", "relocate",
        "campPhase", "campPaid", "builderIndex"]),
        ...(city.aiFacilityWork.openSite && {openSite:fields(city.aiFacilityWork.openSite,["x","z"])})} }),
      ...(Array.isArray(city.facilities) && { facilities: city.facilities.map((facility) => ({
        ...fields(facility, ["type", "hp", "ammo"]),
        ...(facility.type === "repair" && cleanRescueBuild(facility.rescueBuild) != null &&
          {rescueBuild:facility.rescueBuild}),
        ...(facility.aiSite && { aiSite: fields(facility.aiSite, ["x", "z"]) }),
      })) }),
    })),
    buildings: state.buildings.map((building) => ({
      ...fields(building, ["type", "x", "z", "hp", "ammo", "rebuildRemaining"]),
      ...(building.type === "repair" && cleanRescueBuild(building.rescueBuild) != null &&
        {rescueBuild:building.rescueBuild}),
    })),
    units: state.units.map((unit) => {
      const result = fields(unit, ["type", "enemy", "x", "z", "hp", "ammo", "target", "mode",
        "disabled", "reserve", "unloaded", "formation", "resumeTarget", "raidGroup", "guardCity", "guardPostX", "guardPostZ",
        "allyTroop", "allyHome", "jointOccupation", "recoveryTransport", "recoveryStationKey", "recoveryMission", "alliedRepairCity", "rescueTruckIndex", "rescueVictimIndex", "rescuePickup", "rally", "rallyX", "rallyZ", "towIndex", "towAttached", "ferryIndex", "ferryStage", "ferrySupport", "fuel", "launchCarrierIndex",
        "ferryDestination", "ferryIsland", "ferryOriginCity", "aiIslandExpedition", "ferryManifestSize", "ferryLeftAshore", "resourceGuardIsland",
        "reserveCity", "originCity", "autonomousHome", "releasedAutonomous",
        "sharedAlliedNukeSub", "originNation", "kills", "vetLevel",
        "alliedReserve", "alliedReserveLockedUntil", "allianceOrderLocked"]);
      const refuge = cleanRescueRefuge(unit, state.cities.length);
      if (refuge) result.rescueRefuge = refuge;
      const aircraftOperation = cleanAircraftOperation(unit, state);
      if (aircraftOperation) result.aircraftOperation = aircraftOperation;
      if (unit.type === "carrier" && Number.isFinite(unit.carrierYaw) &&
          Math.abs(unit.carrierYaw) < 2 * Math.PI) result.carrierYaw = unit.carrierYaw;
      if (Number.isFinite(unit.safePassageUntil) && unit.safePassageUntil > state.time &&
          unit.safePassageUntil <= state.time + 75) result.safePassageUntil = unit.safePassageUntil;
      if (result.resumeTarget != null && (!Number.isInteger(result.resumeTarget) || result.resumeTarget < 0 || result.resumeTarget >= state.cities.length))
        throw Error("部隊的返回目標無效。");
      for (const key of ["allianceOrderId", "ferryJointOrderId"]) {
        const id = unit[key];
        if (Number.isInteger(id) && id >= 0 && id < state.cities.length &&
            (key !== "ferryJointOrderId" || (isFerryType(unit.type) && Number.isInteger(unit.ferryDestination))))
          result[key] = id;
      }
      return result;
    }),
  };
}

