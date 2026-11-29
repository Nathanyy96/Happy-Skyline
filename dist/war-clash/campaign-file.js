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
]);
const BUILDINGS = new Set([
  "hq",
  "factory",
  "airfield",
  "port",
  "refinery",
  "radar",
  "missile",
  "mine",
  "power",
  "camp",
  "arms",
  "supply",
  "repair",
]);
function validate(state) {
  if (
    !state ||
    state.version !== 3 ||
    !Array.isArray(state.cities) ||
    ![18, 20, 28, 32, 36].includes(state.cities.length) ||
    !Array.isArray(state.units) ||
    state.units.length > 260 ||
    !Array.isArray(state.buildings) ||
    state.buildings.length > 90
  )
    throw Error("存檔格式或數量無效");
  if (state.units.filter((unit) => !unit.enemy).length > 84) throw Error("我方部隊超過八十四支上限");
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
    !Number.isInteger(state.upgradeLevel) ||
    state.upgradeLevel < 0 ||
    state.upgradeLevel > 3
  )
    throw Error("資源數值無效");
  if (state.rivalMissions !== undefined) {
    const fronts = state.rivalMissions;
    if (!Array.isArray(fronts) || fronts.length > 3 || fronts.some((front) =>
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
  const limit = 84;
  // Older saves lack recruitment fields and keep the original defaults.
  if (
    (state.recruits !== undefined && (!Number.isInteger(state.recruits) || state.recruits < 0 || state.recruits > 60)) ||
    (state.recruitTimer !== undefined && (!Number.isFinite(state.recruitTimer) || state.recruitTimer < 0 || state.recruitTimer > 18)) ||
    (state.recoveryUntil !== undefined && (!Number.isFinite(state.recoveryUntil) || state.recoveryUntil < 0)) ||
    (state.raidActive !== undefined && typeof state.raidActive !== "boolean") ||
    (state.allowRaids !== undefined && typeof state.allowRaids !== "boolean")
  ) throw Error("招募或整補資料無效");
  if (state.training !== undefined && (
    !Array.isArray(state.training) || state.training.length > limit ||
    state.training.some((entry) =>
      !entry || !TYPES.has(entry.type) ||
      !Number.isFinite(entry.remaining) || entry.remaining < 0 || entry.remaining > 12 ||
      (entry.facility != null && !BUILDINGS.has(entry.facility))
    )
  )) throw Error("訓練佇列資料無效");
  for (const u of state.units)
    if (
      !TYPES.has(u.type) ||
      typeof u.enemy !== "boolean" ||
      (u.reserveCity != null && (!u.enemy || !Number.isInteger(u.reserveCity) ||
        u.reserveCity < 0 || u.reserveCity >= state.cities.length)) ||
      (u.guardCity != null && (!Number.isInteger(u.guardCity) ||
        u.guardCity < 0 || u.guardCity >= state.cities.length)) ||
      !Number.isFinite(u.hp) ||
      u.hp < 0 ||
      u.hp > 2000 ||
      !Number.isFinite(u.ammo) ||
      u.ammo < 0 ||
      u.ammo > 200 ||
      ![u.x, u.z].every((v) => Number.isFinite(v) && Math.abs(v) < 1600) ||
      !(
        u.target === null ||
        (Number.isInteger(u.target) && u.target >= 0 && u.target < state.cities.length)
      )
    )
      throw Error("部隊資料無效");
  for (const b of state.buildings)
    if (!BUILDINGS.has(b.type) || ![b.x, b.z, b.hp].every(Number.isFinite))
      throw Error("基地資料無效");
  if (state.buildings.filter((b) => b.type === "hq").length !== 1)
    throw Error("指揮中心資料無效");
  const validReserve = (entry) => {
    if (typeof entry === "string") return TYPES.has(entry);
    return Array.isArray(entry) && entry.length === 3 && TYPES.has(entry[0]) &&
      Number.isFinite(entry[1]) && entry[1] > 0 && entry[1] <= 2000 &&
      Number.isFinite(entry[2]) && entry[2] >= 0 && entry[2] <= 200;
  };
  for (const c of state.cities)
    if (
      !Number.isFinite(c.hp) ||
      c.hp < 0 ||
      !Number.isFinite(c.fort) ||
      c.fort < 0 ||
      typeof c.owned !== "boolean" ||
      typeof c.scouted !== "boolean" ||
      (c.outpost != null && typeof c.outpost !== "boolean") ||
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
  return state;
}

export const MAX_CAMPAIGN_BYTES = 128 * 1024;

const fields = (value, keys) => Object.fromEntries(
  keys.filter((key) => Object.hasOwn(value, key)).map((key) => [key, value[key]]),
);

export function readCampaignFile(json) {
  if (new TextEncoder().encode(json).length > MAX_CAMPAIGN_BYTES)
    throw Error("備份檔超過 128 KiB。");
  const file = JSON.parse(json);
  if (file?.format !== "war-clash-campaign" || file.version !== 1)
    throw Error("這不是支援的 War Clash 備份檔。");
  const state = validate(file.campaign);
  return {
    ...fields(state, ["version", "money", "time", "supplyStock", "upgradeLevel", "lastEnemy", "recruits", "recruitTimer", "recoveryUntil", "raidActive", "allowRaids", "garrisonRoster", "nextRivalCheck", "playerAlliance", "allianceOffer", "nextPlayerOffer"]),
    ...(state.view && typeof state.view === "object" && {
      view: fields(state.view, ["x", "z", "yaw", "zoom", "selected", "overview"]),
    }),
    ...(state.rivalMission && typeof state.rivalMission === "object" && {
      rivalMission: fields(state.rivalMission, ["source", "target", "phase", "deadline", "lastExchange"]),
    }),
    ...(Array.isArray(state.rivalMissions) && {
      rivalMissions: state.rivalMissions.map((mission) =>
        fields(mission, ["source", "target", "phase", "deadline", "lastExchange"])),
    }),
    ...(Array.isArray(state.attackOrders) && {
      attackOrders: state.attackOrders.map((order) => fields(order, ["target", "limit", "expedite"])),
    }),

    ...(Array.isArray(state.scoutTimers) && {
      scoutTimers: state.scoutTimers.filter(Boolean).slice(0, state.cities.length)
        .map((timer) => fields(timer, ["index", "t"])),
    }),
    ...(Array.isArray(state.formations) && {
      formations: state.formations.filter(Boolean).slice(0, 260)
        .map((formation) => fields(formation, ["id", "t"])),
    }),
    ...(Array.isArray(state.training) && { training: state.training.filter(Boolean).slice(0, 84).map((entry) => fields(entry, ["type", "remaining", "facility"])) }),
    cities: state.cities.map((city) =>
      fields(city, ["hp", "fort", "owned", "scouted", "stock", "stability", "uprising", "allyIndex", "allianceId", "rebuildDelay", "reserveRoster", "requiresRescout", "outpost", "outpostRecruitAt", "formerAllianceId"])),
    buildings: state.buildings.map((building) => fields(building, ["type", "x", "z", "hp", "ammo"])),
    units: state.units.map((unit) => {
      const result = fields(unit, ["type", "enemy", "x", "z", "hp", "ammo", "target", "mode",
        "disabled", "reserve", "unloaded", "formation", "resumeTarget", "raidGroup", "guardCity",
        "rally", "rallyX", "rallyZ", "towIndex", "towAttached", "ferryIndex", "ferryStage",
        "ferryDestination", "reserveCity"]);
      if (result.resumeTarget != null && (!Number.isInteger(result.resumeTarget) || result.resumeTarget < 0 || result.resumeTarget >= state.cities.length))
        throw Error("部隊的返回目標無效。");
      return result;
    }),
  };
}

