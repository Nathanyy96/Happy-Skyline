import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import * as THREE from "./vendor/three.module.js";
import * as modelsMod from "./models.js";
import * as navMod from "./navigation.js";
import * as cloudMod from "./cloud.js";
import * as audioMod from "./audio.js";
import * as worldMod from "./campaign-world.js";
import * as campMod from "./campaign-file.js";

const dir = path.dirname(fileURLToPath(import.meta.url));
const indexHtml = fs.readFileSync(path.join(dir, "index.html"), "utf8");
const storageScript = new vm.Script(fs.readFileSync(path.join(dir, "storage.js"), "utf8")
  .replace(/^export /gm, ""), { filename: "storage.js" });
const htmlIds = new Set([...indexHtml.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));

function bootRealEngine(initialCampaign, world = false, confirmAction = () => { throw Error("遊戲不得開啟瀏覽器確認框"); }) {
  class MockClassList {
    constructor(el) { this.el = el; this.set = new Set(); }
    add(...cs) { cs.forEach((c) => c && this.set.add(c)); }
    remove(...cs) { cs.forEach((c) => this.set.delete(c)); }
    toggle(c, force) {
      if (force === undefined) { this.set.has(c) ? this.set.delete(c) : this.set.add(c); }
      else if (force) this.set.add(c); else this.set.delete(c);
      return this.set.has(c);
    }
    contains(c) { return this.set.has(c); }
  }

  class MockElement {
    constructor(tag = "div", id = "") {
      this.tagName = tag.toUpperCase();
      this.id = id;
      this.classList = new MockClassList(this);
      this.style = { setProperty() {}, removeProperty() {} };
      this.dataset = {};
      this.attributes = {};
      this.children = [];
      this.childNodes = [];
      this._innerHTML = "";
      this._textContent = "";
      this.value = "";
      this.checked = false;
      this.disabled = false;
      this.hidden = false;
      this.open = false;
      this.listeners = new Map();
      this.width = 1440;
      this.height = 900;
      this.clientWidth = 1440;
      this.clientHeight = 900;
      this.scrollLeft = 0;
      this.parentElement = null;
      this.parentNode = null;
    }
    set className(v) { this.classList.set = new Set(String(v || "").split(/\s+/).filter(Boolean)); }
    get className() { return [...this.classList.set].join(" "); }
    set textContent(v) { this._textContent = String(v ?? ""); }
    get textContent() { return this._textContent || this.children.map((c) => c.textContent).join(" "); }
    set innerHTML(v) {
      this._innerHTML = String(v ?? "");
      this._textContent = this._innerHTML.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      this.children = [];
      this.childNodes = [];
      const tagRe = /<(button|input|select|label|span|div|small|strong|b|option)([^>]*)>([\s\S]*?)<\/\1>|<(input)([^>]*)\/?>/gi;
      let m;
      while ((m = tagRe.exec(this._innerHTML)) !== null) {
        const tag = (m[1] || m[4] || "div").toLowerCase();
        const attrs = m[2] || m[5] || "";
        const inner = m[3] || "";
        const child = new MockElement(tag);
        const idM = attrs.match(/\bid="([^"]+)"/);
        if (idM) { child.id = idM[1]; mockDoc._byId.set(child.id, child); }
        const clsM = attrs.match(/\bclass="([^"]+)"/);
        if (clsM) child.className = clsM[1];
        const valM = attrs.match(/\bvalue="([^"]*)"/);
        if (valM) child.value = valM[1];
        if (/\bdisabled\b/.test(attrs)) child.disabled = true;
        if (/\bchecked\b/.test(attrs)) child.checked = true;
        for (const dm of attrs.matchAll(/\bdata-([a-z0-9-]+)="([^"]*)"/gi)) {
          const camel = dm[1].replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
          child.dataset[camel] = dm[2];
          child.attributes["data-" + dm[1]] = dm[2];
        }
        if (inner.includes("<")) child.innerHTML = inner; else child._textContent = inner.trim();
        this.append(child);
      }
    }
    get innerHTML() { return this._innerHTML; }
    append(...nodes) {
      for (const n of nodes) {
        if (typeof n === "string") {
          this.childNodes.push({ nodeType: 3, textContent: n });
          this._textContent += n;
        } else if (n) {
          n.parentElement = this;
          n.parentNode = this;
          this.children.push(n);
          this.childNodes.push(n);
          if (n.id) mockDoc._byId.set(n.id, n);
        }
      }
    }
    appendChild(n) { this.append(n); return n; }
    prepend(...nodes) { this.append(...nodes); }
    insertBefore(n) { this.append(n); return n; }
    after(...nodes) { (this.parentElement || mockDoc.body).append(...nodes); }
    before(...nodes) { (this.parentElement || mockDoc.body).append(...nodes); }
    remove() {
      if (this.parentElement) {
        this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
      }
    }
    setAttribute(k, v) {
      this.attributes[k] = String(v);
      if (k === "id") { this.id = String(v); mockDoc._byId.set(this.id, this); }
      if (k.startsWith("data-")) this.dataset[k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase())] = String(v);
    }
    getAttribute(k) { return this.attributes[k] ?? null; }
    addEventListener(ev, fn) {
      if (!this.listeners.has(ev)) this.listeners.set(ev, []);
      this.listeners.get(ev).push(fn);
    }
    removeEventListener() {}
    dispatchEvent(ev) {
      const type = typeof ev === "string" ? ev : ev.type;
      const handler = this["on" + type];
      if (typeof handler === "function") handler(ev);
      for (const fn of (this.listeners.get(type) || [])) fn(ev);
    }
    click() {
      if (this.disabled) return;
      this.dispatchEvent({ type: "click", target: this, currentTarget: this, preventDefault() {}, stopPropagation() {} });
    }
    showModal() { this.open = true; }
    close() { this.open = false; }
    focus() {}
    getBoundingClientRect() { return { left: 0, top: 0, width: 1440, height: 900, right: 1440, bottom: 900 }; }
    getClientRects() { return [this.getBoundingClientRect()]; }
    getContext() {
      return {
        clearRect() {}, fillRect() {}, strokeRect() {}, beginPath() {}, closePath() {},
        moveTo() {}, lineTo() {}, arc() {}, fill() {}, stroke() {}, save() {}, restore() {},
        translate() {}, rotate() {}, scale() {}, fillText() {}, measureText: () => ({ width: 20 }),
        createLinearGradient: () => ({ addColorStop() {} }),
        createRadialGradient: () => ({ addColorStop() {} }),
        drawImage() {}, setLineDash() {},
        getImageData: () => ({ data: new Uint8ClampedArray(16) }),
        putImageData() {},
      };
    }
    _matches(sel) {
      sel = sel.trim();
      if (sel.startsWith("#")) return this.id === sel.slice(1);
      if (sel.startsWith(".")) return this.classList.contains(sel.slice(1));
      const attrM = sel.match(/^\[([a-z0-9-]+)(?:="([^"]*)")?\]$/i);
      if (attrM) {
        const k = attrM[1], v = attrM[2];
        return v === undefined ? k in this.attributes : this.attributes[k] === v;
      }
      if (sel.includes(".")) {
        const [t, ...cs] = sel.split(".");
        return (!t || this.tagName === t.toUpperCase()) && cs.every((c) => this.classList.contains(c));
      }
      return this.tagName === sel.toUpperCase();
    }
    querySelectorAll(sel) {
      const parts = sel.split(",").map((s) => s.trim());
      const out = [];
      const walk = (node) => {
        for (const c of node.children) {
          if (parts.some((p) => c._matches(p))) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    closest(sel) {
      let cur = this;
      while (cur) { if (cur._matches(sel)) return cur; cur = cur.parentElement; }
      return null;
    }
  }

  class MockOption extends MockElement {
    constructor(text = "", value = "") { super("option"); this.textContent = text; this.value = value; }
  }

  const mockDoc = {
    _byId: new Map(),
    head: new MockElement("head"),
    body: new MockElement("body"),
    documentElement: new MockElement("html"),
    createElement(tag) { return new MockElement(tag); },
    createTextNode(t) { return { nodeType: 3, textContent: String(t) }; },
    getElementById(id) { return this._byId.get(id) || null; },
    querySelector(sel) {
      if (sel.startsWith("#") && !sel.includes(" ")) return this._byId.get(sel.slice(1)) || null;
      if (sel === "aside.target" || sel === ".target") return this._byId.get("__aside_target__");
      if (sel === "canvas") return this._byId.get("__canvas__");
      if (sel === ".dock") return this._byId.get("__dock__");
      if (sel === ".dock nav") return this._byId.get("__dock_nav__");
      if (sel === ".dock-top") return this._byId.get("__dock_top__");
      if (sel === ".tactics") return this._byId.get("__tactics__");
      if (sel === ".map-label") return this._byId.get("__map_label__");
      if (sel === ".live") return this._byId.get("__live__");
      if (sel === "header") return this._byId.get("__header__");
      if (sel === "footer") return this._byId.get("__footer__");
      if (sel === ".mission") return this._byId.get("__mission__");
      if (sel === ".target-actions") return this._byId.get("__target_actions__");
      return this.body.querySelector(sel);
    },
    querySelectorAll(sel) {
      if (sel === ".tab") return this._tabs || [];
      return this.body.querySelectorAll(sel);
    },
    addEventListener() {},
    removeEventListener() {},
  };

  for (const id of htmlIds) {
    const el = new MockElement(id.includes("dialog") ? "dialog" : id === "targetcity" ? "select" : "div", id);
    if (id === "allyinvite") el.hidden = /<aside id="allyinvite"[^>]*\bhidden\b/.test(indexHtml);
    mockDoc._byId.set(id, el);
    mockDoc.body.append(el);
  }
  const asideTarget = new MockElement("aside"); asideTarget.className = "target";
  const targetActions = new MockElement("div"); targetActions.className = "target-actions";
  asideTarget.append(targetActions);
  const dockEl = new MockElement("div"); dockEl.className = "dock";
  const dockTop = new MockElement("div"); dockTop.className = "dock-top";
  const tacticsEl = new MockElement("div"); tacticsEl.className = "tactics";
  const mapLabelEl = new MockElement("div"); mapLabelEl.className = "map-label";
  const dockNav = new MockElement("nav");
  mockDoc._tabs = ["build", "unit", "alliance"].map((t) => {
    const b = new MockElement("button");
    b.className = "tab";
    b.dataset.tab = t;
    b.attributes["data-tab"] = t;
    dockNav.append(b);
    return b;
  });
  dockEl.append(dockNav);
  const liveEl = new MockElement("div"); liveEl.className = "live"; liveEl.textContent = "單人戰役 · 測試版 0.9.9";
  const canvasEl = new MockElement("canvas");
  const headerEl = new MockElement("header");
  const footerEl = new MockElement("footer");
  const missionEl = new MockElement("div"); missionEl.className = "mission";

  for (const [k, el] of [
    ["__aside_target__", asideTarget], ["__target_actions__", targetActions],
    ["__dock__", dockEl], ["__dock_nav__", dockNav], ["__dock_top__", dockTop], ["__tactics__", tacticsEl], ["__map_label__", mapLabelEl], ["__live__", liveEl],
    ["__canvas__", canvasEl], ["__header__", headerEl], ["__footer__", footerEl], ["__mission__", missionEl],
  ]) { mockDoc._byId.set(k, el); mockDoc.body.append(el); }

  const PatchedTHREE = {
    ...THREE,
    WebGLRenderer: class MockWebGLRenderer {
      constructor() {
        this.domElement = canvasEl;
        this.shadowMap = { enabled: false, type: 0 };
        this.toneMapping = 0;
        this.toneMappingExposure = 1;
      }
      setPixelRatio() {} getPixelRatio() { return 1; } setSize() {} getSize(t) { return t?.set?.(1440, 900); } setClearColor() {} render() {} dispose() {}
    },
    CanvasTexture: class MockCanvasTexture extends THREE.Texture {
      constructor(c) { super(c); this.needsUpdate = true; }
    },
  };

  const memStorage = new Map(initialCampaign ? [["warclash-save", JSON.stringify(initialCampaign)]] : []);
  const localStorageMock = {
    getItem: (k) => (memStorage.has(k) ? memStorage.get(k) : null),
    setItem: (k, v) => memStorage.set(k, String(v)),
    removeItem: (k) => memStorage.delete(k),
    clear: () => memStorage.clear(),
  };

  let gameSrc = fs.readFileSync(path.join(dir, "game.js"), "utf8");
  gameSrc = gameSrc.replace(/^\s*import\s+[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm, "");
  gameSrc = gameSrc.replace('localTest && campaignQuery.has("selftest") && !campaignQuery.has("world")', String(!world));
  gameSrc += `
;globalThis.__WC__ = {
  offMissionReturnContact: typeof offMissionReturnContact === "function" ? offMissionReturnContact : () => false,
  get time() { return time; }, set time(v) { time = v; },
  seedVoteRandom: (value) => { seed = value; },
  mapBounds, nearestEnemyFacilityTarget,navalPatrolSearch, wideReturnPatrolSearch, navalDepartureClear,
  indexFacilitiesForTest(facilities) {
    worldFacilities = facilities;
    rebuildFacilitySpatialGrid(facilities);
  },
  startAirportDeparture, updateAirportOperations, nearestAirBase, carrierAirBase, guardPost, landingShore,
  get money() { return money; }, set money(v) { money = v; },
  get fuelStock() { return fuelStock; }, set fuelStock(v) { fuelStock = v; },
  get playerAlliance() { return playerAlliance; },
  get playerCityName() { return playerCityName; }, get won() { return won; },
  triggerCityUprising, landAvoidanceWaypoint, warningZoneIntersects, cityPatrolScanRadius, advanceUnit, specs,
  campaignLayout, islands, cities, units, buildings, cityAvoidanceWaypoint, navalRoute, updateFerries, dispatchArmyEvacuations, placementIssue, developedIncome, cityStockCap, resourceIslands, waterRouteClear, ferryDock, groundCanMove, isSolidIslandLand, cityIsland, navalWaypoint, seaHullClear, retreatDestination, advanceWideReturnPatrols, currentWideReturnPatrol, wideReturnPatrolQueue, enqueueWideReturnPatrol,
  allianceGovernance, activeAllianceVotes, allianceJointTargets, attackOrders, updateAttackOrders, updatePlayerWarAttrition, showAllyInvite, rivalMissions, updateResourceIslandsAndAlliedOffensives,
  battleLogEntries, updateCityAlliances, alliedDefenseCalls, PLAYER_HQ_DEFENSE, headquartersDefenseSite, playerHQThreatened, cityUnderAttack, updateAllianceDefense, needsAlliedSupport, dispatchPlayerSupportToAlly,
  setDefenseRaids: (value) => { allowRaids = value; },
  setRaidClock: (value) => { lastEnemy = value; },
  setAutoMuster: (value) => { autoMuster = value; },
  friendlyCount, armyLimit, income, updateUI,
  joinPlayerAlliance, allianceJoiningFee, updateDiplomaticCommitments, activePlayerAlly, cityDiplomacy, areUnitsAllied,
  stageAllianceOffer(index) { allianceOffer = index; cities[index].scouted = true; updateUI(); },
  openAllianceVoteDialog, castPlayerAllianceVote,
  get playerDiplomacy() { return playerDiplomacy; }, setPlayerCityName, renamePlayerAlliance, renameOwnedCity,
  getAllianceName, getAllianceVoters, getAllianceGovernance, isJuniorAlliedCity, prestigeBreakdown, notePrestigeCapture, trackIgnoredPrestige,
  startAllianceVote, castPlayerAllianceVote, resolveAllianceVote, advanceAllianceBallots, updateActiveAllianceVotes, computeVoteTally, getVoteCooldownRemaining,
  elevateAutonomousCity, proposeDemoteElevatedCity,
  commitUnitsToAlliedReserve, releaseUnitsFromAlliedReserve, deployAllianceJointReserve,
  updateAllianceJointReserves, updateAllianceGovernanceVotes, getPlayerAlliedReserveStats, getAllianceJointOrderStatus, updateRivalMission, snapshotRivalPlanningGuards, activeJointUnitOrder, syncAiAlliedReserves, scheduleReserveVisits, reserveVisitMovement, reserveFulfilsMinimum,
  setCombatTestSeed(value) { seed = value; }, updateFuelEconomy, triggerCityUprising, updateOccupation, updateReserveGarrisons, updateTarget, renderAllianceTab, updateRivalCityEconomy, updateSupplyStationLanes, queueTraining, get training() { return training; }, queueCityGroundTraining, queueCityTraining, queueCityProductionWork, updateCityGroundTraining, cityTrainingFacility, cityTrainingHasPower, aiLocalInfrastructurePower, findAiCityFacilitySite, availableCampCrew, findOpenLandCampSite, openLandCampSiteLegal, guardPost,
  capture, occupyForCity, updateAutonomousSupport, addUnit, addCityFacility, applyFacilityCombatDamage, order, save, loadCampaignState, playerVoyageStatus, selectCity, selectResourceIsland, damageUnit, destroyCombatUnit, queryCombatGrid, COMBAT_GRID_CELL,
  populateCombatGrids, allWorldFacilities, facilityCombatMarks, positionFacilityCombatMarks, updateDefensiveFacilities, isBuildingPowered, updateEnemyPatrols, batchUnitModel, updateSpecialIslandsAndSalvage, get supplyStock() { return supplyStock; },
  ALLIED_RESERVE_MAX_RATIO, ALLIED_RESERVE_WEIGHT, UPRISING_CAPTURE_SECONDS, simulation, addBuilding, base, updateSmallIslandLabel, animateSmallIslandInhabitants, updateSmallIslandInhabitantActions, bribePirateStronghold, isPirateBribeActive, salvageDrops, shots, get pirateBribedByPlayer() { return pirateBribedByPlayer; }, set pirateBribedByPlayer(v) { pirateBribedByPlayer = v; }, get pirateBribeUntil() { return pirateBribeUntil; }, set pirateBribeUntil(v) { pirateBribeUntil = v; }, PIRATE_BRIBE_DURATION, isLandPointBlocked, syncCityUpgradeVisuals, buildSpecs,
};`;

  const sandbox = {
    THREE: PatchedTHREE,
    ...modelsMod, ...navMod, ...cloudMod, ...audioMod, ...campMod, ...worldMod,
    Option: MockOption, ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
    document: mockDoc, window: null, globalThis: null,
    navigator: { userAgent: "NodeE2E", clipboard: { writeText: async () => {} } },
    location: { search: "", href: "http://localhost/", protocol: "http:" },
    localStorage: localStorageMock,
    innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1,
    performance: { now: () => Date.now() },
    addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), confirm: confirmAction, alert() {}, prompt: () => "", requestAnimationFrame: () => 1, cancelAnimationFrame: () => {},
    setTimeout: () => 1, clearTimeout: () => {}, setInterval: () => 1, clearInterval: () => {},
    URL, URLSearchParams, Blob,
    Event: class Event { constructor(t) { this.type = t; } },
    CustomEvent: class CustomEvent { constructor(t, d) { this.type = t; this.detail = d?.detail; } },
    Audio: class Audio { play() { return Promise.resolve(); } pause() {} },
    console, Math, Date, JSON, Map, Set, Array, Object, Number, String, Boolean, RegExp, Error, Promise,
    Float32Array, Uint8Array, Uint16Array, Uint32Array, Int32Array,
    Infinity, NaN, isNaN, isFinite, parseInt, parseFloat, encodeURIComponent, decodeURIComponent,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  // The imported cloud helper runs in Node's realm. Match the game's
  // self-test location while booting to avoid creating real autosave timers.
  Object.assign(globalThis, {
    document: mockDoc, window: sandbox, innerWidth: 1440, innerHeight: 900,
    addEventListener() {}, removeEventListener() {},
  });
  const previousLocation = Object.getOwnPropertyDescriptor(globalThis, "location");
  try {
    globalThis.location = new URL("http://localhost/?selftest");
    const context = vm.createContext(sandbox);
    storageScript.runInContext(context);
    vm.runInContext(gameSrc, context, { filename: "game.js" });
  } finally {
    if (previousLocation) Object.defineProperty(globalThis, "location", previousLocation);
    else delete globalThis.location;
  }
  return { wc: sandbox.__WC__, mockDoc, asideTarget, localStorageMock };
}

test("E2E-G1. 真實引擎啟動、84城初始化、無啟動期崩潰與右側戰術欄收合展開", () => {
  const { wc, mockDoc, asideTarget } = bootRealEngine();
  assert.equal(wc.cities.length, 84, "應初始化 84 座城市");
  assert.ok(htmlIds.has("alliance-vote-dialog") && htmlIds.has("targettoggle"), "index.html 必須具備投票視窗與收合按鈕");
  const toggleBtn = mockDoc.getElementById("targettoggle");
  toggleBtn.click();
  assert.equal(asideTarget.classList.contains("collapsed"), true, "點擊後應往上收起");
  toggleBtn.click();
  assert.equal(asideTarget.classList.contains("collapsed"), false, "再點一次應展開");
});

test("E2E-G2. 主城自訂命名、正式結盟、獨立隨機聯盟名號（與城鎮名脫鉤）與聯盟更名", () => {
  const { wc, mockDoc } = bootRealEngine();
  assert.equal(wc.setPlayerCityName("星辰總部"), true);
  assert.equal(wc.playerCityName, "星辰總部");

  const ally1 = wc.cities.find((c) => !c.owned);
  const ally2 = wc.cities.find((c) => !c.owned && c !== ally1);
  wc.joinPlayerAlliance(ally1);
  wc.joinPlayerAlliance(ally2);
  const aName = wc.getAllianceName(wc.playerAlliance);
  const allCityNames = new Set(wc.cities.map((c) => c.name));
  assert.ok(aName.length >= 3 && !allCityNames.has(aName), `聯盟名號「${aName}」應與城鎮名脫鉤`);

  wc.renamePlayerAlliance("銀海防衛同盟");
  assert.equal(wc.getAllianceName(wc.playerAlliance), "銀海防衛同盟");
  mockDoc._tabs[2].click(); // 點擊底部「聯盟」分頁
  const filterText = mockDoc.getElementById("dockfilters").textContent;
  assert.ok(filterText.includes("銀海防衛同盟") && filterText.includes("星辰總部"), `聯盟摘要列應實際顯示新名稱: ${filterText}`);
});

test("E2E-G3. 加權聯盟投票（獨立1票／次等0.5票）、三大表決與分流冷卻（75s／360s）實機驗證", () => {
  const { wc } = bootRealEngine();
  const ally1 = wc.cities.find((c) => !c.owned);
  const ally2 = wc.cities.find((c) => !c.owned && c !== ally1);
  wc.joinPlayerAlliance(ally1);
  wc.joinPlayerAlliance(ally2);

  const c0 = wc.cities[0];
  Object.assign(c0, { owned: true, abandoned: false, uprising: false, autonomous: false, elevatedAlly: false, stability: 85, allianceId: undefined });
  let voters = wc.getAllianceVoters(wc.playerAlliance);
  assert.equal(voters.find((v) => v.id === "player")?.weight, 1);
  assert.equal(voters.find((v) => v.id === 0), undefined, "佔領城無投票權");
  c0.autonomous = true;
  voters = wc.getAllianceVoters(wc.playerAlliance);
  assert.equal(voters.find((v) => v.id === 0)?.weight, 0.5);

  const enemies = wc.cities.filter((c) => !c.owned && c.allianceId !== wc.playerAlliance).slice(0, 3);
  const atkVote = wc.startAllianceVote(wc.playerAlliance, "attack", "player", {
    candidateIndices: enemies.map((e) => e.index),
    playerChoice: `city_${enemies[0].index}`,
  });
  assert.ok(atkVote && atkVote.options.length === 4);
  assert.equal(wc.resolveAllianceVote(wc.playerAlliance), null, "不可提前結算");
  atkVote.pending = [];
  wc.time = atkVote.deadline;
  const atkRes = wc.resolveAllianceVote(wc.playerAlliance);
  assert.ok(atkRes?.winner);
  assert.ok(wc.getVoteCooldownRemaining(wc.playerAlliance, "attack") > 60, "進攻投票應進入 75s 冷卻");
  assert.equal(wc.getVoteCooldownRemaining(wc.playerAlliance, "governance"), 0, "進攻冷卻不應鎖定憲政投票");

  const govVote = wc.startAllianceVote(wc.playerAlliance, "governance", "player", { playerChoice: "federation" });
  assert.ok(govVote);
  govVote.pending = [];
  wc.time = govVote.deadline;
  wc.resolveAllianceVote(wc.playerAlliance);
  assert.ok(wc.getVoteCooldownRemaining(wc.playerAlliance, "governance") > 300, "運作方式投票應進入 360s 憲政冷卻");
  assert.ok(wc.getVoteCooldownRemaining(wc.playerAlliance, "leader") > 300, "首領改選同步進入 360s 憲政冷卻");
});

test("E2E-G4. 佔領城更名→自治(80%)→升格附屬獨立盟城(1票)→表決強制降格→30秒抗命起義雙結局", () => {
  const { wc } = bootRealEngine();
  const ally1 = wc.cities.find((c) => !c.owned);
  wc.joinPlayerAlliance(ally1);
  const c0 = wc.cities[0];
  Object.assign(c0, { owned: true, abandoned: false, uprising: false, autonomous: false, elevatedAlly: false, stability: 85, allianceId: undefined });

  wc.renameOwnedCity(0, "新光港");
  assert.equal(c0.name, "新光港");

  const incOcc = wc.income();
  c0.autonomous = true;
  const incAuto = wc.income();
  wc.elevateAutonomousCity(0);
  const incElev = wc.income();
  assert.ok(incOcc > incAuto);
  assert.equal(c0.owned,false);
  assert.equal(incElev, incOcc - wc.developedIncome(c0) + 8, "升格後改用一般正式盟友的共享收益");
  const vElev = wc.getAllianceVoters(wc.playerAlliance).find((v) => v.id === 0);
  assert.equal(vElev?.weight, 1);
  assert.equal(vElev?.isJunior, false);

  const demoteVote = wc.startAllianceVote(wc.playerAlliance, "demote", "player", { targetCityIndex: 0, playerChoice: "demote" });
  assert.equal(demoteVote?.votes[0], undefined, "開票時不能立即代投");
  demoteVote.pending = demoteVote.pending.filter((p) => p.voterId === 0);
  wc.time = demoteVote.pending[0].at;
  wc.advanceAllianceBallots(demoteVote);
  assert.equal(demoteVote.votes[0], "keep", "被提議降格的升格城應在排定時間反對");
  wc.time = demoteVote.deadline;
  const result = wc.resolveAllianceVote(wc.playerAlliance);
  assert.equal(result.totals.demote, 1, "玩家投下的完整票計入結算");
  assert.equal(result.totals.keep, 1, "升格城依法有完整反對票");
  // 隔離表決引發的援兵/叛軍與開局駐軍，分別驗證兩種結局。
  for (const u of wc.units) {
    if ((u.mode === "uprising" && u.target === 0) ||
        (!u.enemy && Math.hypot(u.x - c0.x, u.z - c0.z) < 20)) u.dead = true;
  }

  // 結局 A：抗命起義守滿 30 秒 -> 維持 1 票升格獨立盟城
  Object.assign(c0, { owned: true, autonomous: true, elevatedAlly: true, demoteDefiance: true, uprising: true, uprisingCapture: 29.8 });
  const rebel = wc.addUnit("infantry", true, c0.x, c0.z, true);
  Object.assign(rebel, { mode: "uprising", target: 0 });
  wc.updateOccupation(0.5, true);
  assert.equal(c0.owned, false);
  assert.equal(c0.elevatedAlly, true, "抗命成功應保住 1 票升格地位");
  assert.equal(c0.uprising, false);

  // 結局 B：30 秒內壓制抗命起義 -> 強制降格生效回 0.5 票
  Object.assign(c0, { owned:true, autonomous:true, elevatedAlly: false, demoteDefiance: true, uprising: true, uprisingCapture: 5 });
  for (const u of wc.units) if (u.enemy && u.mode === "uprising" && u.target === 0) u.dead = true;
  wc.updateOccupation(0.5, true);
  assert.equal(c0.elevatedAlly, false, "壓制成功應完成強制降格");
  assert.equal(wc.isJuniorAlliedCity(c0), true);
});

test("E2E-G5. 盟軍備戰共管軍（35%上限、70%編制權重實減、60s鎖定、聯盟作戰強制優先防挪用）", () => {
  const { wc } = bootRealEngine();
  const ally1 = wc.cities.find((c) => !c.owned);
  wc.joinPlayerAlliance(ally1);
  for (let k = 0; k < 10; k++) {
    const t = wc.addUnit("tank", false, 5 + k, 5, true);
    t.mode = "idle"; t.guardCity = null;
  }
  const fcBefore = wc.friendlyCount();
  const alreadyContributed = wc.getPlayerAlliedReserveStats().reserved;
  wc.commitUnitsToAlliedReserve();
  const reserved = wc.units.filter((u) => !u.enemy && !u.dead && u.alliedReserve);
  const totalCombat = wc.units.filter((u) => !u.enemy && !u.dead && !u.allyTroop && u.autonomousHome == null).length;
  assert.ok(reserved.length >= 1 && reserved.length <= Math.max(1, Math.floor(totalCombat * 0.35)), "編入數須在 35% 上限內");
  const fcAfter = wc.friendlyCount();
  const expectedDrop = Math.round((reserved.length - alreadyContributed) * 0.3 * 10) / 10;
  assert.ok(Math.abs((fcBefore - fcAfter) - expectedDrop) < 0.15, `權重 70% 應減少 ${expectedDrop}，實際減少 ${fcBefore - fcAfter}`);

  // 60 秒內不可撤出
  wc.releaseUnitsFromAlliedReserve();
  assert.equal(wc.units.filter((u) => !u.enemy && !u.dead && u.alliedReserve).length, reserved.length, "60s 鎖定期不可撤出");

  // 聯盟作戰鎖定防挪用
  const enemies = wc.cities.filter((c) => !c.owned && c.allianceId !== wc.playerAlliance);
  const targetA = enemies[0].index, targetB = enemies[1].index;
  for (const u of reserved) { u.x = enemies[0].x - 10; u.z = enemies[0].z - 10; }
  const dispatched = wc.deployAllianceJointReserve(wc.playerAlliance, targetA);
  assert.ok(dispatched >= 1);
  wc.order("attack", targetB, 20);
  assert.ok(reserved.every((u) => u.target === targetA && u.allianceOrderLocked), "聯盟作戰鎖定期間不得被挪用改打他城");
});

test("E2E-G6. 跨海盟軍港口共享補油與完整存檔還原驗證", () => {
  const { wc, localStorageMock } = bootRealEngine();
  wc.setPlayerCityName("星辰總部");
  const c0 = wc.cities[0];
  const ally1 = wc.cities.find((c) => !c.owned && c !== c0);
  wc.joinPlayerAlliance(ally1);
  wc.renamePlayerAlliance("蒼穹公約");
  c0.owned = true;
  wc.renameOwnedCity(0, "新光港");

  const ship = wc.addUnit("destroyer", false, ally1.navalPosition.x + 3, ally1.navalPosition.z + 3, true);
  ship.mode = "attack";
  wc.fuelStock = 500;
  wc.updateFuelEconomy(1.0);
  assert.ok(wc.fuelStock > 500, `盟港 28u 內應共享補油免油耗，實際 fuel=${wc.fuelStock}`);

  wc.save();
  const saved = JSON.parse(localStorageMock.getItem("warclash-save"));
  assert.equal(saved.playerCityName, "星辰總部");
  assert.ok(saved.allianceGovernance.some((g) => g.name === "蒼穹公約"));
  assert.equal(saved.cities[0].customName, "新光港");
});

test("E2E-G7. 真實主迴圈高壓模擬（30秒數百單位聯合作戰、陸地繞障 worldFacilities、AI 經濟與零 NaN）", () => {
  const { wc } = bootRealEngine();
  wc.money = 12000;
  wc.addBuilding("power", wc.base.x + 12, wc.base.z);
  wc.addBuilding("factory", wc.base.x - 12, wc.base.z);
  wc.addBuilding("refinery", wc.base.x + 14, wc.base.z + 10);
  const ally1 = wc.cities[1];
  wc.joinPlayerAlliance(ally1);
  for (let i = 0; i < 6; i++) wc.addUnit("tank", false, wc.base.x + 4 + i, wc.base.z + 4, true);
  wc.addUnit("infantry", false, wc.base.x + 2, wc.base.z + 2, true);
  wc.addUnit("truck", false, wc.base.x + 6, wc.base.z + 2, true);
  wc.commitUnitsToAlliedReserve();
  const enemy = wc.cities.find((c) => !c.owned && c.allianceId !== wc.playerAlliance);
  wc.order("attack", enemy.index, 6);

  for (let step = 0; step < 300; step++) {
    wc.simulation(0.1); // 30 full seconds of real simulation ticks
  }
  assert.ok(wc.time >= 29.9, `模擬時間應推進至 30s，實際 ${wc.time}`);
  assert.ok(Number.isFinite(wc.money) && Number.isFinite(wc.fuelStock), "金錢與燃油不可出現 NaN");
  for (const u of wc.units) {
    assert.ok(Number.isFinite(u.x) && Number.isFinite(u.z) && Number.isFinite(u.hp), "所有單位座標與血量不得出現 NaN");
  }
});

test("E2E-G8. 存檔／讀檔共管軍完整保留與退出聯盟釋放鎖定驗證", () => {
  const { wc, mockDoc, localStorageMock } = bootRealEngine();
  const c0 = wc.cities[0];
  const ally1 = wc.cities[1];
  wc.setPlayerCityName("極星司令部");
  wc.joinPlayerAlliance(ally1);
  wc.renamePlayerAlliance("曙光戰略公約");
  c0.owned = true;
  wc.renameOwnedCity(0, "東灣港");
  for (let i = 0; i < 6; i++) {
    const t = wc.addUnit("tank", false, wc.base.x + 4 + i, wc.base.z + 4, true);
    t.mode = "idle"; t.guardCity = null;
  }
  wc.commitUnitsToAlliedReserve();
  const resCount = wc.units.filter((u) => !u.enemy && !u.dead && u.alliedReserve).length;
  assert.ok(resCount >= 1);

  // Save -> verify alliedReserve persisted in save payload -> reload into same engine via loadCampaignState
  wc.save();
  const saved = JSON.parse(localStorageMock.getItem("warclash-save"));
  assert.ok(saved.units.some((u) => u.alliedReserve === true), "存檔應完整保留盟軍備戰旗標");
  wc.loadCampaignState(saved);
  assert.equal(wc.playerCityName, "極星司令部");
  assert.equal(wc.cities[0].name, "東灣港");
  assert.ok(wc.units.filter((u) => !u.enemy && !u.dead && u.alliedReserve).length >= 1, "讀檔後盟軍備戰部隊應完整還原");

  // Leave alliance -> verify all player alliedReserve & allianceOrderLocked flags are cleanly released!
  mockDoc.getElementById("leavealliance").click();
  assert.equal(mockDoc.getElementById("action-confirm-dialog").open, true);
  assert.equal(wc.playerDiplomacy.exitAt, undefined);
  mockDoc.getElementById("action-confirm-yes").click();
  assert.notEqual(wc.playerAlliance, null, "撤離期間仍保持停火");
  wc.time += 30;
  wc.updateDiplomaticCommitments();
  assert.equal(wc.playerAlliance, null);
  assert.equal(wc.units.filter((u) => !u.enemy && !u.dead && (u.alliedReserve || u.allianceOrderLocked)).length, 0, "退出聯盟後不得殘留共管軍或作戰鎖定");
});

test("E2E-G9. 海盜據點（哨塔／海盜旗／巡邏海盜／海盜快艇）與原住民聚落（茅草屋／營火圖騰／住民／獨木舟）3D 實體顯示與動態切換驗證", () => {
  const { wc } = bootRealEngine();
  const pirateIsl = wc.resourceIslands.find((isl) => isl.inhabitant === "pirate");
  const indigIsl = wc.resourceIslands.find((isl) => isl.inhabitant === "indigenous");
  assert.ok(pirateIsl && pirateIsl.inhabitantGroup, "開局應保證有至少一座具 3D 實體的海盜資源島");
  assert.ok(indigIsl && indigIsl.inhabitantGroup, "開局應保證有至少一座具 3D 實體的原住民資源島");
  assert.equal(pirateIsl.inhabitantGroup.userData.inhabitantType, "pirate");
  assert.equal(pirateIsl.inhabitantGroup.userData.anim.walkers.length, 4, "海盜島應有 4 名實體巡邏海盜");
  assert.equal(pirateIsl.inhabitantGroup.userData.anim.boats.length, 2, "海盜島應有 2 艘實體巡邏海盜快艇");
  assert.equal(indigIsl.inhabitantGroup.userData.inhabitantType, "indigenous");
  assert.equal(indigIsl.inhabitantGroup.userData.anim.walkers.length, 5, "原住民島應有 5 名實體島上住民");
  assert.equal(indigIsl.inhabitantGroup.userData.anim.boats.length, 2, "原住民島應有 2 艘實體獨木舟");
  assert.ok(indigIsl.inhabitantGroup.userData.anim.fire, "原住民聚落應有實體發光營火");

  // 驗證動態巡邏動畫會真實移動海盜快艇與住民座標
  const boatBefore = pirateIsl.inhabitantGroup.userData.anim.boats[0].mesh.position.x;
  wc.animateSmallIslandInhabitants(5.5);
  const boatAfter = pirateIsl.inhabitantGroup.userData.anim.boats[0].mesh.position.x;
  assert.notEqual(boatBefore, boatAfter, "海盜巡邏快艇應隨時間繞島移動");

  // 驗證海盜歸順轉為原住民時，3D 實體即時切換為原住民聚落
  pirateIsl.inhabitant = "indigenous";
  wc.updateSmallIslandLabel(pirateIsl);
  assert.equal(pirateIsl.inhabitantGroup.userData.inhabitantType, "indigenous", "歸順後 3D 模型應即時切換為原住民聚落");
});

test("E2E-G10. 海盜限時收買到期恢復攔截（非永久）與原住民平時居陸地、下水搶物資高速逃回岸邊驗證", () => {
  const { wc } = bootRealEngine();
  const pirateIsl = wc.resourceIslands.find((isl) => isl.inhabitant === "pirate");
  const indigIsl = wc.resourceIslands.find((isl) => isl.inhabitant === "indigenous");
  assert.ok(pirateIsl && indigIsl);

  // 1. 海盜快艇未收買時對靠近我方船艦開火扣血
  wc.animateSmallIslandInhabitants(wc.time);
  const bt = pirateIsl.inhabitantGroup.userData.anim.boats[0].mesh;
  const bx = pirateIsl.x + bt.position.x;
  const bz = pirateIsl.z + bt.position.z;
  const myShip = wc.addUnit("destroyer", false, bx + 10, bz + 10, true);
  const myHpBefore = myShip.hp;
  wc.simulation(0.05);
  for (let s = 0; s < 6; s++) wc.simulation(0.1);
  assert.ok(myShip.hp < myHpBefore, "未收買海盜快艇應開火攔截路過船艦");

  // 2. 收買海盜僅有效 180 秒（期間停火免打我軍）
  wc.money = 1000;
  wc.bribePirateStronghold();
  assert.equal(wc.isPirateBribeActive(pirateIsl), true, "收買後應進入有效停火期");
  pirateIsl._nextPirateShot = 0;
  wc.shots.length = 0;
  wc.updateSmallIslandInhabitantActions(0.05);
  assert.equal(wc.shots.length, 0, "停火期內不應攻擊玩家船艦");

  // 3. 超過 180 秒後停火自動到期，需重新交易且海盜快艇恢復攔截玩家船艦！
  wc.time = wc.pirateBribeUntil + 5;
  pirateIsl._nextPirateShot = 0;
  wc.updateSmallIslandInhabitantActions(0.05);
  assert.equal(wc.isPirateBribeActive(pirateIsl), false, "超過收買期限後協議應自動到期");
  assert.equal(pirateIsl.bribed, false, "到期後島嶼 bribed 旗標應重置以便重新交易");
  assert.ok(wc.shots.length >= 1, "協議到期後海盜快艇應恢復開火攔截玩家船艦");

  // 4. 原住民平時居陸地（獨木舟停在岸邊），出現海上物資時才下水搶奪並高速逃回岸上！
  const canoe = indigIsl.inhabitantGroup.userData.anim.boats[0];
  assert.equal(canoe.state, "shore", "無目標時原住民獨木舟應停泊岸邊");
  const drop = { x: indigIsl.x + canoe.shoreX + 12, z: indigIsl.z + canoe.shoreZ + 8, claimed: false, terrain: "sea" };
  wc.salvageDrops.push(drop);
  wc.updateSmallIslandInhabitantActions(0.2);
  assert.equal(canoe.state, "raid", "發現海上物資後原住民獨木舟應下水前往搶奪");
  for (let k = 0; k < 25; k++) wc.updateSmallIslandInhabitantActions(0.2);
  assert.equal(drop.claimed, true, "原住民獨木舟應成功搶走海上物資");
  assert.ok(canoe.state === "flee" || canoe.state === "shore", `搶到物資後應立刻逃回岸上，目前 state=${canoe.state}`);
  for (let k = 0; k < 30; k++) wc.updateSmallIslandInhabitantActions(0.2);
  assert.equal(canoe.state, "shore", "逃回岸邊後獨木舟應重新停泊回陸地岸邊");
});

test("E2E-G11. 84 座城市不再建立自帶城牆，仍可手動自建基地圍牆", () => {
  const { wc } = bootRealEngine();
  assert.equal(wc.cities.length, 84);
  assert.ok(wc.cities.every((c) => !c.wallGroup && !c.wallSegments));
  assert.equal(wc.buildSpecs.wall.cost, 90);
  assert.equal(wc.addBuilding("wall", wc.base.x + 15, wc.base.z + 15).hp, 260);
});

test("E2E-G12. 拿掉自帶城牆不影響廣場與 Lv.2/3 要塞地標", () => {
  const { wc } = bootRealEngine();
  const c0 = wc.cities[0];
  assert.ok(c0.beautificationGroup.children.length >= 6);
  c0.fortressTier = 2;
  wc.syncCityUpgradeVisuals(c0);
  assert.equal(c0.tierLandmarkGroup.userData.tier, 2);
  c0.fortressTier = 3;
  wc.syncCityUpgradeVisuals(c0);
  assert.equal(c0.tierLandmarkGroup.userData.tier, 3);
  assert.equal(c0.wallGroup, undefined);
});

test("E2E-G13. 舊自帶城牆資料可讀，城市等級與自建圍牆原樣保留", () => {
  const { wc, localStorageMock } = bootRealEngine();
  const city = wc.cities[0];
  city.fortressTier = 3;
  wc.addBuilding("wall", wc.base.x + 15, wc.base.z + 15).hp = 170;
  wc.save();
  const saved = JSON.parse(localStorageMock.getItem("warclash-save"));
  assert.equal(saved.cities[city.index].wallHp, undefined);
  saved.cities[city.index].wallHp = [0, 310, 400, 400, 400, 400];
  const { wc: restored, localStorageMock: restoredStorage } = bootRealEngine(saved);
  const loaded = restored.cities[city.index];
  assert.equal(loaded.tierLandmarkGroup.userData.tier, 3);
  assert.equal(loaded.wallSegments, undefined);
  assert.equal(restored.buildings.find((b) => b.type === "wall")?.hp, 170);
  restored.save();
  assert.equal(JSON.parse(restoredStorage.getItem("warclash-save")).cities[city.index].wallHp, undefined);
});

test("E2E-G14. 主基地、84 座城市與資源島的泊位可航行且陸端位於同島", () => {
  const { wc } = bootRealEngine();
  const ports = [
    { anchor: wc.base, berth: wc.ferryDock },
    ...[...wc.cities, ...wc.resourceIslands].map((anchor) => ({ anchor, berth: anchor.landingPosition })),
  ];
  for (const { anchor, berth } of ports) {
    const label = anchor.name ?? "主基地";
    assert.equal(wc.waterRouteClear(berth, berth), true, `${label} 泊位必須可通航`);
    assert.ok(wc.cityIsland(anchor), `${label} 必須位於一座島嶼`);
    assert.equal(wc.cityIsland(berth.inland), wc.cityIsland(anchor), `${label} 的陸端必須與目標在同一座島`);
    for (const dx of [-5, 0, 5]) {
      const x = berth.inland.x + dx, z = berth.inland.z + 2;
      assert.ok(wc.isSolidIslandLand(x, z) && wc.groundCanMove(berth.inland, x, z),
        `${label} 必須有足夠陸地讓部隊卸載 (${JSON.stringify(berth)}, ${x}, ${z})`);
    }
  }
  assert.equal(wc.resourceIslands.at(-1).harborOutpost, true, "新增外海小島不得改變舊存檔的資源島順序");
});

test("E2E-G15. 戰役檔往返保留名稱、自治狀態、聯盟命令與島嶼停火", () => {
  const { wc, localStorageMock } = bootRealEngine();
  const pirateIndex = wc.resourceIslands.findIndex((island) => island.inhabitant === "pirate");
  wc.save();
  const state = JSON.parse(localStorageMock.getItem("warclash-save"));
  state.time = 100;
  state.playerCityName = "海灣總部";
  state.cities[0] = { ...state.cities[0], owned: true, autonomous: true, elevatedAlly: true, customName: "新灰石鎮" };
  state.playerAlliance = 1;
  state.cities[1] = { ...state.cities[1], owned: false, allianceId: 1 };
  state.allianceGovernance = [{ id: 1, name: "北灣協定", mode: "hegemony", leaderId: "player", leaderIndex: null, lastAttackVoteAt: 95, lastConstitutionalVoteAt: 90 }];
  state.pirateBribedByPlayer = true;
  state.pirateBribeUntil = 140;
  Object.assign(state.resourceIslandsState[pirateIndex], { bribed: true, bribeUntil: 140 });
  const outpostIndex = state.resourceIslandsState.findIndex((_, i) => i !== pirateIndex);
  Object.assign(state.resourceIslandsState[outpostIndex], { outpost: true, controller: "player" });
  state.units.push({ type: "tank", enemy: false, x: wc.base.x, z: wc.base.z, hp: 30, ammo: 5, target: null, mode: "idle", alliedReserve: true, alliedReserveLockedUntil: 165, allianceOrderLocked: true });
  const imported = campMod.readCampaignFile(JSON.stringify({ format: "war-clash-campaign", version: 1, campaign: state }));
  const { wc: restored } = bootRealEngine(imported);
  assert.equal(restored.playerCityName, "海灣總部");
  assert.equal(restored.cities[0].name, "新灰石鎮");
  assert.equal(restored.cities[0].elevatedAlly, true);
  assert.equal(restored.cities[0].owned,false);
  assert.equal(restored.cities[0].allianceId,1);
  assert.equal(restored.allianceGovernance.get(1).name, "北灣協定");
  assert.equal(restored.allianceGovernance.get(1).leaderId, "player");
  assert.equal(restored.allianceGovernance.get(1).lastAttackVoteAt, 95);
  assert.equal(restored.resourceIslands[pirateIndex].bribeUntil, 140);
  assert.equal(restored.resourceIslands[outpostIndex].outpost, true);
  assert.ok(restored.units.some((unit) => unit.alliedReserve && unit.alliedReserveLockedUntil === 165 && !unit.allianceOrderLocked),
    "沒有對應決議的舊版鎖定清除，但保留備戰與時間");
  restored.time = 141;
  assert.equal(restored.isPirateBribeActive(restored.resourceIslands[pirateIndex]), false);
});

test("E2E-G16. 戰艦不在陸地出廠，舊戰役的陸上船艦可恢復航行", () => {
  const { wc } = bootRealEngine();
  const home = wc.cities[13], target = wc.cities[19];
  const ship = wc.addUnit("carrier", false, home.x, home.z);
  assert.ok(wc.seaHullClear(ship.x, ship.z, 6.2), "內陸座標應改用安全下水點");
  Object.assign(ship, { x: home.x, z: home.z, target: target.index, mode: "attack" });
  assert.ok(wc.isSolidIslandLand(ship.x, ship.z), "模擬舊存檔不合法的停船位置");
  assert.ok(wc.navalWaypoint(ship, target.navalPosition), "移出陸地後應能建立航線");
  assert.ok(wc.seaHullClear(ship.x, ship.z, 6.2), "恢復航線時須避免大型艦體卡岸");
});

test("E2E-G17. 每幀累計穩定度變化，叛亂佔領進度可跨備份延續", () => {
  const { wc, localStorageMock } = bootRealEngine();
  const city = wc.cities[1];
  Object.assign(city, { owned: true, abandoned: true, autonomous: false, outpost: false,
    fortressTier: 1, civicBuildings: [], stability: 70, uprising: false });
  for (let i = 0; i < 300; i++) wc.updateOccupation(1 / 30, false);
  assert.ok(Math.abs(city.stability - 68.8) < 1e-8, "十分之一以下的每幀變化不可被捨去");
  Object.assign(city, { uprising: true, uprisingCapture: 21.75 });
  wc.addUnit("infantry", true, city.x, city.z).mode = "uprising";
  wc.units.at(-1).target = city.index;
  wc.save();
  const state = JSON.parse(localStorageMock.getItem("warclash-save"));
  const imported = campMod.readCampaignFile(JSON.stringify({ format: "war-clash-campaign", version: 1, campaign: state }));
  const { wc: restored } = bootRealEngine(imported);
  const restoredCity = restored.cities[city.index];
  assert.equal(restoredCity.uprisingCapture, 21.75, "不能靠讀檔重置 30 秒緩衝");
  restored.updateOccupation(8, false);
  assert.equal(restoredCity.owned, true, "叛軍不足 30 秒不得佔領");
  restored.updateOccupation(0.5, false);
  assert.equal(restoredCity.owned, false, "恢復之後繼續計算佔領進度");
  delete imported.cities[city.index].uprisingCapture;
  restored.loadCampaignState(imported);
  assert.equal(restoredCity.uprisingCapture, 0, "舊存檔缺少欄位時須清除殘留的進度");
});

test("E2E-G18. 陸軍不能撤往不同島嶼，未設據點的己方城市也可接收撤退部隊", () => {
  const { wc } = bootRealEngine();
  const city = wc.cities[19];
  for (const c of wc.cities) c.owned = false;
  Object.assign(city, { owned: true, outpost: false, autonomous: false, uprising: false });
  const tank = wc.addUnit("tank", false, city.x, city.z);
  tank.returnHub = wc.base;
  assert.equal(wc.retreatDestination(tank), city, "同島佔領城應優先於隔海基地");
  city.owned = false;
  assert.equal(wc.retreatDestination(tank), null, "沒有同島友方據點時不得嘗試徒步渡海");
});

test("E2E-G19. 聯盟表決分批回覆、明確棄權、不投票與存讀檔", () => {
  const { wc, localStorageMock } = bootRealEngine();
  const [ally1, ally2, ally3] = wc.cities.filter((c) => c.index !== 0 && !c.owned);
  wc.joinPlayerAlliance(ally1);
  wc.joinPlayerAlliance(ally2);
  wc.joinPlayerAlliance(ally3);
  const aid = wc.playerAlliance;
  const v = wc.startAllianceVote(aid, "governance", "player");
  assert.equal(v.deadline - v.startedAt, 300);
  assert.equal(Object.keys(v.votes).length, 0);
  assert.ok(v.pending.every((p) => p.at >= v.startedAt + 30 && p.at < v.deadline));
  v.pending = [{ voterId: ally1.index, at: v.startedAt + 70, abstain: true },
    { voterId: ally2.index, at: v.startedAt + 180, abstain: false }];
  wc.time = v.startedAt + 69;
  wc.updateActiveAllianceVotes();
  assert.equal(Object.keys(v.votes).length, 0);
  assert.ok(wc.castPlayerAllianceVote("abstain"));
  assert.ok(wc.castPlayerAllianceVote(null));
  assert.ok(!Object.hasOwn(v.votes, "player"), "收回票後屬於未投");
  wc.time += 1;
  wc.updateActiveAllianceVotes();
  assert.equal(v.votes[ally1.index], "abstain");
  assert.equal(v.votes[ally2.index], undefined);
  wc.save();
  const saved = JSON.parse(localStorageMock.getItem("warclash-save"));
  const { wc: restored } = bootRealEngine(saved);
  const loaded = restored.activeAllianceVotes.get(aid);
  assert.equal(loaded.deadline, v.deadline);
  assert.equal(loaded.votes[ally1.index], "abstain");
  assert.equal(loaded.pending.length, 1);
  restored.time = v.startedAt + 180;
  restored.updateActiveAllianceVotes();
  assert.ok(["hegemony", "federation"].includes(loaded.votes[ally2.index]));
  assert.equal(loaded.votes[ally3.index], undefined);
  assert.equal(restored.computeVoteTally(loaded).notVoted.length >= 2, true);
  assert.equal(restored.resolveAllianceVote(aid), null);
  restored.time = loaded.deadline;
  assert.equal(restored.castPlayerAllianceVote("federation"), false, "過了期限不能補投");
  restored.updateActiveAllianceVotes();
  assert.equal(restored.activeAllianceVotes.has(aid), false);
});

test("E2E-G21. AI 聯盟也等到期限；零有效票不觸發出兵", () => {
  const { wc } = bootRealEngine();
  const [city, ally, enemy] = wc.cities.filter((c) => !c.owned);
  city.allianceId = ally.allianceId = city.index;
  enemy.allianceId = undefined;
  wc.allianceGovernance.set(city.index,{ mode: "federation", leaderId: null, name: "測試議會" });
  const vote = wc.startAllianceVote(city.index, "attack", city.index, {candidateIndices:[enemy.index],bypassCooldown:true});
  assert.ok(vote?.pending.length > 0, "AI 專屬聯盟同樣分時投票");
  vote.pending = [];
  vote.votes[city.index] = "abstain";
  wc.time = vote.deadline - 1;
  assert.equal(wc.resolveAllianceVote(city.index), null);
  wc.time = vote.deadline;
  const result = wc.resolveAllianceVote(city.index);
  assert.equal(result.winner, null, "僅有棄權不會決定進攻目標");
  assert.equal(wc.allianceJointTargets.has(city.index), false);
});

test("E2E-G22. 友軍與敵軍平時原地駐守，交戰移動不會覆蓋存檔駐點", () => {
  const { wc, localStorageMock } = bootRealEngine();
  const enemy = wc.cities[0], friendly = wc.cities[1];
  Object.assign(enemy, { owned: false, provokedUntil: 0 });
  Object.assign(friendly, { owned: true, abandoned: false, uprising: false });
  const defender = wc.addUnit("tank", true, enemy.x, enemy.z, true);
  const guard = wc.addUnit("tank", false, friendly.x, friendly.z, true);
  Object.assign(defender, { mode: "guard", guardCity: 0, cooldown: 500 });
  Object.assign(guard, { mode: "guard", guardCity: 1, cooldown: 500 });
  const before = [defender, guard].map((u) => [u.x,u.z,u.mesh.rotation.y]);
  for(let i=0;i<90;i++) wc.simulation(1/30);
  assert.deepEqual([defender,guard].map((u) => [u.x,u.z,u.mesh.rotation.y]),before,
    "和平雙方守軍不走動也不旋轉");
  guard.x += 8;
  wc.save();
  const record = JSON.parse(localStorageMock.getItem("warclash-save"));
  const stored = record.units.find((u) => !u.enemy && u.guardCity === 1 && u.type === "tank");
  assert.equal(stored.guardPostX, before[1][0]);
  assert.equal(stored.guardPostZ, before[1][1]);
  assert.notEqual(stored.x, stored.guardPostX);
  const { wc: reopened } = bootRealEngine(record);
  assert.equal(reopened.units.find((u) => !u.enemy && u.guardCity === 1 && u.type === "tank")?.guardAnchor?.x, before[1][0]);
});

function neighborGuardFixture() {
  const { wc } = bootRealEngine();
  const enemy = wc.cities[0], player = wc.cities[1];
  Object.assign(enemy, { owned: false, fort: 0, provokedUntil: 0, patrolContact: null });
  Object.assign(player, { owned: true, abandoned: false, uprising: false, defenseTarget: null });
  const distance = Math.hypot(player.x-enemy.x,player.z-enemy.z);
  const midpoint = { x:(enemy.x+player.x)/2, z:(enemy.z+player.z)/2 };
  const dx=(player.x-enemy.x)/distance,dz=(player.z-enemy.z)/distance;
  for (const u of wc.units) u.dead = true;
  const homeGuard = wc.addUnit("tank", false, midpoint.x-dx*1.5, midpoint.z-dz*1.5, true);
  const neighborGuard = wc.addUnit("tank", true, midpoint.x+dx*1.5, midpoint.z+dz*1.5, true);
  Object.assign(homeGuard,{mode:"guard",guardCity:1,cooldown:0,guardAnchor:{home:player,x:homeGuard.x,z:homeGuard.z}});
  Object.assign(neighborGuard,{mode:"guard",guardCity:0,cooldown:0,guardAnchor:{home:enemy,x:neighborGuard.x,z:neighborGuard.z}});
  return { wc, enemy, player, homeGuard, neighborGuard };
}
test("E2E-G24. 相鄰守軍小幅越過中線不互射，正式出兵仍可交戰", () => {
  const { wc, enemy, player, homeGuard, neighborGuard } = neighborGuardFixture();
  const step = (s) => { for(let i=0;i<s*30;i++) wc.simulation(1/30); };
  step(3);
  assert.equal(homeGuard.hp, homeGuard.max, "玩家守軍不得因邊界站位被攻擊");
  assert.equal(neighborGuard.hp, neighborGuard.max, "鄰城守軍不得因邊界站位被攻擊");
  assert.equal(enemy.patrolContact, null);
  assert.equal(player.defenseTarget, null);
  Object.assign(homeGuard,{mode:"attack",target:0,cooldown:0});
  step(2);
  assert.ok(neighborGuard.hp < neighborGuard.max, "正式出兵進攻鄰城時必須仍能命中");
});
test("E2E-G25. 鄰城邊界受實際攻擊時仍可還擊", () => {
  const { wc, homeGuard, neighborGuard } = neighborGuardFixture();
  wc.damageUnit(homeGuard, 12, neighborGuard);
  for(let i=0;i<45;i++) wc.simulation(1/30);
  assert.ok(neighborGuard.hp < neighborGuard.max, "守軍實際受擊後可向同一攻擊者還擊");
});

test("E2E-G26. 邊界緩衝對城防炮塔與下屬設施同樣生效", () => {
  const {wc, enemy, player, homeGuard, neighborGuard} = neighborGuardFixture();
  const d = Math.hypot(player.x-enemy.x,player.z-enemy.z);
  const dx=(player.x-enemy.x)/d,dz=(player.z-enemy.z)/d;
  // 進入炮塔 20 單位射程，但仍在中線 5 單位緩衝內。
  homeGuard.x -= dx*2.5; homeGuard.z -= dz*2.5;
  Object.assign(homeGuard.guardAnchor,{x:homeGuard.x,z:homeGuard.z});
  Object.assign(enemy,{advancedDefense:true,fort:80,maxfort:80,cooldown:0});
  const battery=wc.addBuilding("missile",neighborGuard.x+dx*4,neighborGuard.z+dz*4);
  battery.cityIndex=1;
  for(let i=0;i<60;i++) wc.simulation(1/30);
  assert.equal(homeGuard.hp,homeGuard.max,"城市炮塔不得向緩衝帶內的鄰城部隊開火");
  assert.equal(neighborGuard.hp,neighborGuard.max,"屬於鄰城的設施不得向緩衝帶開火");
  assert.equal(battery.ammo,30);
});
test("E2E-G27. 鄰城部隊深入城市時不能利用緩衝區免受防衛", () => {
  const {wc, enemy, player, homeGuard, neighborGuard} = neighborGuardFixture();
  const distance = Math.hypot(player.x-enemy.x,player.z-enemy.z);
  const dx=(player.x-enemy.x)/distance,dz=(player.z-enemy.z)/distance;
  const place = (u,off)=>{
    u.x=(enemy.x+player.x)/2+dx*off;
    u.z=(enemy.z+player.z)/2+dz*off;
    Object.assign(u.guardAnchor,{x:u.x,z:u.z});
  };
  place(homeGuard,-9);place(neighborGuard,-13);
  for(let i=0;i<45;i++) wc.simulation(1/30);
  assert.ok(homeGuard.hp<homeGuard.max,"越過緩衝而深入敵城時守軍仍可開火");
});

test("E2E-G28. 縮小空間網格查詢仍能找到跨格、負座標及非整數半徑目標", () => {
  const { wc } = bootRealEngine();
  const c = wc.COMBAT_GRID_CELL;
  const points = [{x:-c-1,z:-1},{x:-c+1,z:1},{x:-c+5,z:5},{x:-c-4,z:0},
    {x:c-1,z:c-1},{x:c+1,z:c+1},{x:0,z:0}];
  const grid=new Map();
  for (const p of points) {
    const key=(Math.floor(p.x/c)+512)*1024+(Math.floor(p.z/c)+512);
    if(!grid.has(key))grid.set(key,[]);
    grid.get(key).push(p);
  }
  for(const [x,z,r] of [[-c,0,4.5],[-c,0,4],[c,c,3],[0,0,2],[-c,0,c+1]]) {
    const expected=points.filter(p=>(p.x-x)**2+(p.z-z)**2<r*r);
    const actual=wc.queryCombatGrid(grid,x,z,r,[]);
    assert.equal(actual.length,expected.length);
    assert.ok(expected.every(p=>actual.includes(p)));
  }
});

test("E2E-G23. 降格表決的單城冷卻可從戰役備份還原", () => {
  const { wc, localStorageMock } = bootRealEngine();
  const ally = wc.cities.find((c) => c.index !== 0 && !c.owned);
  wc.joinPlayerAlliance(ally);
  Object.assign(wc.cities[0], { owned: true, autonomous: true, elevatedAlly: false, abandoned: false, uprising: false });
  assert.ok(wc.elevateAutonomousCity(0));
  const aid = wc.playerAlliance;
  const vote = wc.startAllianceVote(aid, "demote", "player", { targetCityIndex: 0 });
  assert.ok(vote);
  vote.pending = [];
  vote.votes[0] = "keep";
  wc.time = vote.deadline;
  wc.resolveAllianceVote(aid);
  assert.equal(wc.getVoteCooldownRemaining(aid, "demote", 0), 180);
  wc.time += 35;
  wc.save();
  const saved = JSON.parse(localStorageMock.getItem("warclash-save"));
  const campaign = campMod.readCampaignFile(JSON.stringify({ format: "war-clash-campaign", version: 1, campaign: saved }));
  const { wc: loaded } = bootRealEngine(campaign);
  assert.equal(loaded.getVoteCooldownRemaining(aid, "demote", 0), 145, "重新讀檔保留原單城表決冷卻");
  assert.equal(loaded.getVoteCooldownRemaining(aid, "demote", 1), 0, "不影響其他城鎮");
});

test("E2E-G20. 要塞和平駐軍維持 12 支，前線動員與遣返不會消耗名冊", () => {
  const { wc } = bootRealEngine();
  const home = wc.cities[0];
  Object.assign(home, { owned: false, fortressTier: 2, reserveRoster: Array(25).fill("tank") });
  for (const unit of wc.units) if (unit.guardCity === home.index) unit.dead = true;
  const guards = () => wc.units.filter((u) => !u.dead && u.reserveCity === home.index);
  for (let i = 0; i < 10; i++) { wc.time += 0.5; wc.updateReserveGarrisons(); }
  assert.equal(guards().length, 12);
  assert.equal(home.reserveRoster.length, 13);
  const intruder = wc.addUnit("tank", false, home.x + 30, home.z);
  Object.assign(intruder, { mode: "attack", target: home.index });
  for (let i = 0; i < 5; i++) { wc.time += 0.5; wc.updateReserveGarrisons(); }
  assert.equal(guards().length, 22);
  guards()[0].hp = 20;
  intruder.dead = true;
  wc.time += 0.5;
  wc.updateReserveGarrisons();
  assert.equal(guards().length, 12);
  assert.equal(home.reserveRoster.length, 13);
  assert.ok(home.reserveRoster.some((entry) => Array.isArray(entry) && entry[1] === 20));
});

test("新戰役按草案配置 84 城、18 島、三座大陸，航點與卸載點分別在正確的水陸", () => {
  const { wc } = bootRealEngine(undefined, true);
  assert.equal(wc.campaignLayout, "continents-v1");
  assert.equal(wc.islands.length, 21);
  assert.equal(wc.cities.length, 84);
  const groups = Object.groupBy(wc.cities, (city) => city._island.id);
  assert.deepEqual(Object.entries(groups).map(([id, cities]) => [id, cities.length]).sort(),
    [["bay", 3], ["baySmall", 2], ["east", 3], ["eastSmall", 1], ["main", 34], ["near", 2],
      ["nearSmall", 1], ["north", 3], ["northSmall", 1], ["south", 14], ["west", 20]]);
  for (const home of wc.cities) {
    assert.equal(wc.cityIsland({ x: home.x, z: home.z }), home._island, home.name);
    assert.equal(wc.cityIsland(home.landingPosition.inland), home._island, home.name);
    assert.ok(wc.waterRouteClear(home.navalPosition, home.navalPosition), home.name);
  }
  assert.ok(wc.waterRouteClear(wc.ferryDock, wc.ferryDock));
  const target = groups.east[0].landingPosition;
  const voyage = wc.navalRoute(wc.ferryDock, target);
  assert.ok(voyage.length > 1, "跨洋航程須能繞過陸地");
  assert.equal(voyage.at(-1), target);
  assert.ok(voyage.every((p, i) => wc.waterRouteClear(i ? voyage[i - 1] : wc.ferryDock, p)));
});


test("新舊地圖 84 座城市港口皆能雙向航行，曾斷線的六個新港也可互通", () => {
  const formerlyDisconnected = new Set(["西隘城", "暮谷堡", "曙光首府", "遠洋前哨", "熔岩要塞", "斷崖軍港"]);
  for (const world of [true, false]) {
    const { wc } = bootRealEngine(undefined, world);
    assert.equal(wc.cities.length, 84);
    const assertWaterRoute = (from, to, label) => {
      const route = wc.navalRoute(from, to);
      assert.equal(route.at(-1), to, label);
      assert.ok(route.every((point, index) =>
        wc.waterRouteClear(index ? route[index - 1] : from, point)), label);
    };
    for (const city of wc.cities) {
      const berth = city.harborOutpost.berth;
      assertWaterRoute(wc.ferryDock, berth, `${city.name} 由基地開往專屬港`);
      assertWaterRoute(berth, wc.ferryDock, `${city.name} 由專屬港返航`);
    }
    if (world) {
      const ports = wc.cities.filter((city) => formerlyDisconnected.has(city.name));
      assert.equal(ports.length, formerlyDisconnected.size);
      for (const from of ports) for (const to of ports) {
        if (from !== to) assertWaterRoute(from.navalPosition, to.navalPosition, `${from.name} 到 ${to.name}`);
      }
    }
  }
});

test("六個新圖艱險港都能卸載返航，斷崖軍港不會在非目標港外折返", () => {
  const { wc } = bootRealEngine(undefined, true);
  for (const unit of wc.units) unit.dead = true;
  for (const name of ["西隘城", "暮谷堡", "曙光首府", "遠洋前哨", "熔岩要塞", "斷崖軍港"]) {
    const home = wc.ferryDock;
    const city = wc.cities.find(c => c.name === name);
    const ship = wc.addUnit("landing", false, home.x, home.z, true);
    const cargo = wc.addUnit("infantry", false, home.x, home.z, true);
    Object.assign(ship, { mode: "ferry", ferryStage: "outbound", ferryDestination: city.index });
    Object.assign(cargo, { mode: "aboard", ferry: ship });
    let unloaded = false, closestUnrelatedPort = Infinity, usedBypassOnReturn = false;
    for (let t = 0; t < 400 && ship.ferryStage; t += 0.25) {
      wc.time += 0.25;
      wc.updateFerries(0.25);
      if (ship.ferryStage !== "returnCoast") continue;
      usedBypassOnReturn ||= !!ship.navalRoute?.patrolBypass;
      if (!cargo.ferry && wc.cityIsland(cargo) === city._island) unloaded = true;
      for (const other of wc.cities) {
        if (other === city) continue;
        closestUnrelatedPort = Math.min(closestUnrelatedPort,
          Math.hypot(ship.x - other.navalPosition.x, ship.z - other.navalPosition.z));
      }
    }
    assert.ok(unloaded, `${name}：不能跳過卸載直接返航`);
    assert.ok(!ship.ferryStage && Math.hypot(ship.x - home.x, ship.z - home.z) < 1.5, `${name}：應返抵原港`);
    assert.ok(closestUnrelatedPort >= 15, `${name}：返航不能穿過非目的港的 15u 警戒圈`);
    if (name === "斷崖軍港") assert.ok(usedBypassOnReturn, "應實際繞過造成來回折返的警戒區");
    ship.dead = true;
    cargo.dead = true;
  }
});

test("新版與舊版存檔按標記開啟，不重定位既有部隊或城市", () => {
  const { wc, localStorageMock } = bootRealEngine(undefined, true);
  wc.save();
  const fresh = JSON.parse(localStorageMock.getItem("warclash-save"));
  assert.equal(fresh.campaignLayout, "continents-v1");
  assert.equal(bootRealEngine(fresh).wc.campaignLayout, "continents-v1");
  const old = bootRealEngine();
  old.wc.save();
  const legacy = JSON.parse(old.localStorageMock.getItem("warclash-save"));
  delete legacy.campaignLayout;
  const restored = bootRealEngine(legacy, true).wc;
  assert.equal(restored.campaignLayout, "legacy");
  assert.equal(restored.cities[0].x, -140);
  assert.equal(restored.base.x, -195);
});

test("同一片主陸的部隊會繞過海灣，並保留跨半島的陸路", () => {
  const { wc } = bootRealEngine(undefined, true);
  const main = wc.islands.find((land) => land.id === "main");
  const cities = wc.cities.filter((city) => city._island === main);
  const southern = cities.reduce((a, b) => a.z > b.z ? a : b);
  const eastern = cities.reduce((a, b) => a.x > b.x ? a : b);
  assert.equal(worldMod.worldLandClear(main, southern, eastern), false, "直線穿過海灣");
  const route = worldMod.worldGroundRoute(main, southern, eastern);
  assert.ok(route.length >= 2);
  assert.deepEqual(route.at(-1), { x: eastern.x, z: eastern.z });
  assert.ok(route.every((p, i) => worldMod.worldLandClear(main, i ? route[i - 1] : southern, p)));
});

test("不規則擴張街廓增加可用土地，且既有城市中心和造型比例不需改動", () => {
  const { wc } = bootRealEngine(undefined, true);
  const developed = wc.cities.filter((city) => city.developmentPads.length);
  assert.ok(developed.length >= 20, `至少 20 城有實際街廓，目前 ${developed.length}`);
  const far = developed.find((city) => city.developmentPads.some((p) => Math.hypot(p.x - city.x, p.z - city.z) > 62));
  const pad = far.developmentPads.find((p) => Math.hypot(p.x - far.x, p.z - far.z) > 62);
  assert.equal(wc.cityIsland(pad), far._island);
  assert.match(wc.placementIssue("camp", pad.x, pad.z), /己方陸地/);
  far.owned = true;
  wc.money = 1000;
  assert.equal(wc.placementIssue("camp", pad.x, pad.z), "");
  far.uprising = true;
  assert.match(wc.placementIssue("camp", pad.x, pad.z), /己方陸地/);
  assert.ok(wc.developedIncome(far) > far.reward);
  assert.ok(wc.cityStockCap(far) > 500);
});

test("新世界跨洋運輸在海上備份及重讀後仍能卸載", () => {
  let { wc, localStorageMock } = bootRealEngine(undefined, true);
  const target = wc.cities.find((city) => city._island.id === "east" && city.port);
  let ship = wc.addUnit("landing", false, wc.ferryDock.x, wc.ferryDock.z);
  let cargo = [0, 1, 2].map((i) => wc.addUnit("infantry", false, wc.base.x + 5 + i * 3, wc.base.z + 5));
  Object.assign(ship, { mode: "ferry", ferryStage: "boarding", ferryDestination: target.index });
  for (const unit of cargo) Object.assign(unit, { mode: "embarking", ferry: ship });
  const milestones = new Set();
  let resumed = false;
  for (let i = 0; i < 3000; i++) {
    wc.time += 0.25;
    wc.updateFerries(0.25);
    milestones.add(ship.ferryStage);
    if (!resumed && ship.ferryStage === "outbound" && Math.hypot(ship.x - wc.ferryDock.x, ship.z - wc.ferryDock.z) > 100) {
      wc.save();
      const campaign = JSON.parse(localStorageMock.getItem("warclash-save"));
      const restored = campMod.readCampaignFile(JSON.stringify({ format: "war-clash-campaign", version: 1, campaign }));
      ({ wc, localStorageMock } = bootRealEngine(restored));
      ship = wc.units.find((u) => !u.enemy && u.ferryDestination === target.index && u.ferryStage === "outbound");
      assert.ok(ship, "重開後仍有原本的運輸艦");
      cargo = wc.units.filter((u) => u.ferry === ship && u.mode === "aboard");
      assert.equal(cargo.length, 3);
      resumed = true;
    }
    if (ship.ferryStage === "returnCoast") break;
  }
  assert.ok(resumed && milestones.has("outbound"), "步兵應登船，並在航行中完成重讀");
  assert.equal(ship.ferryStage, "returnCoast", "登陸艇應完成全航程");
  for (const unit of cargo) {
    assert.equal(unit.ferry, null);
    assert.equal(unit.mode, "attack");
    assert.equal(unit.target, target.index);
    assert.equal(wc.cityIsland(unit), wc.cities[target.index]._island);
  }
});

test("盟軍邀請的派兵支援按鈕會下達並儲存真正的進攻命令", () => {
  const { wc, mockDoc, localStorageMock } = bootRealEngine(undefined, true);
  wc.joinPlayerAlliance(wc.cities[0]);
  const destination = wc.cities[1];
  for (const unit of wc.units) if (!unit.enemy) unit.dead = true;
  const assigned = [0, 1, 2].map((n) => wc.addUnit("tank", false, wc.base.x + n * 3, wc.base.z + 8));
  mockDoc.getElementById("squad-size").value = "3";
  wc.selectCity(2);
  offerFromActiveAlly(wc, destination.index);
  assert.equal(mockDoc.getElementById("allyinvite").hidden, false);
  mockDoc.getElementById("allyjoin").click();
  assert.equal(mockDoc.getElementById("allyinvite").hidden, true);
  assert.equal(mockDoc.getElementById("targetcity").value, String(destination.index));
  assert.equal(wc.attackOrders.get(destination.index)?.limit, 3);
  for (const u of assigned) assert.equal(u.target, destination.index);
  const record = JSON.parse(localStorageMock.getItem("warclash-save"));
  assert.ok(record.attackOrders.some((order) => order.target === destination.index && order.limit === 3));
  assert.equal(bootRealEngine(record).wc.attackOrders.get(destination.index)?.limit, 3);
});

test("盟軍邀請婉拒或過期不會新增命令，接受也不改寫既有戰線設定", () => {
  const { wc, mockDoc } = bootRealEngine();
  wc.joinPlayerAlliance(wc.cities[0]);
  const panel = mockDoc.getElementById("allyinvite");
  offerFromActiveAlly(wc, 1);
  mockDoc.getElementById("allydecline").click();
  assert.equal(panel.hidden, true);
  assert.equal(wc.attackOrders.has(1), false);
  offerFromActiveAlly(wc, 1);
  wc.time += 35;
  mockDoc.getElementById("allyjoin").click();
  assert.equal(panel.hidden, true);
  assert.equal(wc.attackOrders.has(1), false);
  wc.attackOrders.set(1, { limit: 6, expedite: false });
  mockDoc.getElementById("squad-size").value = "3";
  offerFromActiveAlly(wc, 1);
  mockDoc.getElementById("allyjoin").click();
  assert.equal(panel.hidden, true);
  assert.equal(wc.attackOrders.get(1)?.limit, 6);
  offerFromActiveAlly(wc, 2);
  wc.joinPlayerAlliance(wc.cities[2]);
  mockDoc.getElementById("allyjoin").click();
  assert.equal(panel.hidden, true);
  assert.equal(wc.attackOrders.has(2), false);
});

function alliedOffensiveFixture() {
  const ctx = bootRealEngine(undefined, true);
  const { wc } = ctx;
  ctx.mockDoc.getElementById("allyinvite").hidden = true;
  wc.joinPlayerAlliance(wc.cities[0]);
  for (const unit of wc.units) unit.dead = true;
  const source = wc.cities[0];
  const guard = wc.addUnit("tank", true, source.x + 5, source.z + 5);
  Object.assign(guard, { guardCity: 0, mode: "guard" });
  wc.time = 50;
  return { ...ctx, guard, source };
}
const makeRivalMission = (source, target) => ({ source, target, phase: "attack", startedAt: 20, deadline: 500 });

test("盟軍邀請不改派現役遠征軍或登船部隊", () => {
  const { wc, mockDoc, guard, source } = alliedOffensiveFixture();
  const nearer = wc.cities.filter((c) => c !== source && c._island === source._island)
    .sort((a, b) => Math.hypot(a.x-source.x,a.z-source.z)-Math.hypot(b.x-source.x,b.z-source.z))[0];
  const existingTarget = wc.cities.find((c) => c !== nearer && c !== source && c._island === source._island);
  wc.rivalMissions.set(0, makeRivalMission(0, existingTarget.index));
  Object.assign(guard, { mode: "rivalAttack", target: existingTarget.index });
  const passenger = wc.addUnit("infantry", true, source.x + 3, source.z + 5);
  Object.assign(passenger, { mode: "embarking", guardCity: 0, target: existingTarget.index });
  wc.updateResourceIslandsAndAlliedOffensives();
  assert.equal(guard.target, existingTarget.index);
  assert.equal(passenger.mode, "embarking");
  assert.equal(mockDoc.getElementById("allyinvite").hidden, true);
});

test("盟軍提案不超過四條戰線，備份與重讀保留可用戰線", () => {
  const { wc, guard, mockDoc, localStorageMock } = alliedOffensiveFixture();
  for (let i=20;i<28;i+=2) wc.rivalMissions.set(i, makeRivalMission(i, i+1));
  wc.updateResourceIslandsAndAlliedOffensives();
  assert.equal(wc.rivalMissions.size, 4);
  assert.equal(guard.mode, "guard");
  assert.equal(mockDoc.getElementById("allyinvite").hidden, true);
  wc.save();
  const campaign = JSON.parse(localStorageMock.getItem("warclash-save"));
  const restored = campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign}));
  assert.equal(bootRealEngine(restored).wc.rivalMissions.size, 4);
});

test("自發盟軍邀請只派待命兵，避開已交火城鎮與無陸路的近岸島", () => {
  const { wc, mockDoc, guard, source } = alliedOffensiveFixture();
  const land = source._island;
  const sameLand = wc.cities.filter((c) => c !== source && c._island === land)
    .sort((a,b) => Math.hypot(a.x-source.x,a.z-source.z)-Math.hypot(b.x-source.x,b.z-source.z));
  const overlap = sameLand[0], free = sameLand[1];
  const otherLand = wc.cities.find((c) => c._island !== land);
  const distant = wc.cities.find((c) => c !== otherLand && c._island !== land);
  // 近岸島在畫面上更近，但陸軍不能跨海直走。
  otherLand.x = source.x + 20;
  otherLand.z = source.z + 20;
  wc.rivalMissions.set(distant.index, makeRivalMission(distant.index, overlap.index));
  const boarding = wc.addUnit("infantry", true, source.x + 3, source.z + 3);
  Object.assign(boarding, { guardCity: 0, mode: "embarking" });
  wc.updateResourceIslandsAndAlliedOffensives();
  assert.equal(wc.rivalMissions.get(0)?.target, free.index);
  assert.equal(guard.target, free.index);
  assert.equal(boarding.mode, "embarking");
  assert.equal(mockDoc.getElementById("allyinvite").hidden, false);
});

function offerFromActiveAlly(wc, target) {
  wc.rivalMissions.set(0, {
    source: 0, target, phase: "attack", startedAt: wc.time, deadline: wc.time + 80, alliedJoint: true,
  });
  wc.showAllyInvite(0, target);
}

test("盟軍尚未回覆的邀請可從戰役備份恢復，婉拒也會永久記下", () => {
  const { wc, localStorageMock, mockDoc } = bootRealEngine(undefined, true);
  wc.joinPlayerAlliance(wc.cities[0]);
  wc.time = 50;
  offerFromActiveAlly(wc, 1);
  wc.time += 12;
  wc.save();
  const record = () => JSON.parse(localStorageMock.getItem("warclash-save"));
  const data = JSON.stringify({format:"war-clash-campaign",version:1,campaign:record()});
  const restored = bootRealEngine(campMod.readCampaignFile(data));
  const panel = restored.mockDoc.getElementById("allyinvite");
  assert.equal(panel.hidden, false, "備份恢復時仍有 23 秒可回覆");
  assert.equal(restored.wc.battleLogEntries.some((item) => item.text?.includes("邀請我軍聯合進攻")), false);
  restored.mockDoc.getElementById("allydecline").click();
  assert.equal(panel.hidden, true);
  assert.equal(restored.wc.attackOrders.has(1), false);
  const declined = JSON.parse(restored.localStorageMock.getItem("warclash-save"));
  assert.equal(declined.allyOffensiveInvite, undefined);
  assert.equal(bootRealEngine(declined).mockDoc.getElementById("allyinvite").hidden, true);
});

test("同一邀請重讀後不重算期限，盟軍撤退後不能再派兵支援", () => {
  const { wc, localStorageMock, mockDoc } = bootRealEngine(undefined, true);
  wc.joinPlayerAlliance(wc.cities[0]);
  wc.time = 50;
  offerFromActiveAlly(wc, 1);
  wc.time = 84;
  wc.save();
  const record = JSON.parse(localStorageMock.getItem("warclash-save"));
  const aboutToExpire = bootRealEngine(record);
  assert.equal(aboutToExpire.mockDoc.getElementById("allyinvite").hidden, false);
  aboutToExpire.wc.time += 1;
  aboutToExpire.mockDoc.getElementById("allyjoin").click();
  assert.equal(aboutToExpire.wc.attackOrders.size, 0);
  assert.equal(bootRealEngine({ ...record, time: 85 }).mockDoc.getElementById("allyinvite").hidden, true);
  assert.equal(bootRealEngine({ ...record, rivalMissions: [] }).mockDoc.getElementById("allyinvite").hidden, true);
  wc.rivalMissions.delete(0);
  mockDoc.getElementById("allyjoin").click();
  assert.equal(mockDoc.getElementById("allyinvite").hidden, true);
  assert.equal(wc.attackOrders.size, 0);
});

test("敵方或失能的運輸艦不會讓玩家戰線誤判我軍已出發", () => {
  const { wc } = bootRealEngine(undefined, true);
  const target = wc.cities.find((city) => city._island !== wc.cityIsland(wc.base) && city.port);
  for (const u of wc.units) if (!u.enemy) u.dead = true;
  const shore = target.port;
  assert.ok(shore);
  const hostile = wc.addUnit("landing", true, shore.x, shore.z);
  const friendly = wc.addUnit("landing", false, shore.x + 5, shore.z);
  Object.assign(hostile, { ferryStage: "outbound", ferryDestination: target.index });
  Object.assign(friendly, { disabled: true, ferryStage: "outbound", ferryDestination: target.index });
  wc.attackOrders.set(target.index, { limit: 3 });
  wc.updateAttackOrders(false);
  assert.notEqual(wc.attackOrders.get(target.index).status, "海運部隊前往目的地");
  friendly.disabled = false;
  wc.updateAttackOrders(false);
  assert.equal(wc.attackOrders.get(target.index).status, "海運部隊前往目的地");
});

test("資源島主按鈕會讓陸軍實際登船，航行中匯出仍可卸載並佔領", () => {
  let ctx = bootRealEngine(undefined, true);
  let { wc } = ctx;
  for (const u of wc.units) if (!u.enemy) u.dead = true;
  const baseLand = wc.cityIsland(wc.base);
  const target = wc.resourceIslands.filter((isl) => isl.controller === "neutral" && wc.cityIsland(isl) !== baseLand)
    .sort((a, b) => Math.hypot(a.x - wc.base.x, a.z - wc.base.z) - Math.hypot(b.x - wc.base.x, b.z - wc.base.z))[0];
  assert.ok(target?.landingPosition);
  const targetIndex = wc.resourceIslands.indexOf(target);
  const dock = wc.ferryDock;
  let ferry = wc.addUnit("landing", false, dock.x, dock.z);
  const squad = [0, 1, 2].map(() => wc.addUnit("infantry", false, dock.inland.x, dock.inland.z));
  wc.selectResourceIsland(target);
  ctx.mockDoc.getElementById("squad-size").value = "3";
  ctx.mockDoc.getElementById("attack").click();
  assert.equal(ferry.ferryStage, "boarding", "主按鈕不能只讓船開走");
  assert.ok(squad.every((u) => u.mode === "embarking" && u.ferry === ferry));
  ctx.mockDoc.getElementById("attack").click();
  assert.equal(ferry.ferryStage, "boarding");
  let resumed = false;
  for (let i = 0; i < 3000; i++) {
    wc.time += 0.25;
    wc.updateFerries(0.25);
    if (!resumed && ferry.ferryStage === "outbound" && Math.hypot(ferry.x - dock.x, ferry.z - dock.z) > 25) {
      wc.save();
      const state = JSON.parse(ctx.localStorageMock.getItem("warclash-save"));
      const read = campMod.readCampaignFile(JSON.stringify({ format: "war-clash-campaign", version: 1, campaign: state }));
      ctx = bootRealEngine(read);
      wc = ctx.wc;
      ferry = wc.units.find((u) => !u.enemy && u.ferryIsland === targetIndex && u.ferryStage === "outbound");
      assert.ok(ferry);
      assert.equal(wc.units.filter((u) => u.ferry === ferry && u.mode === "aboard").length, 3);
      resumed = true;
    }
    if (ferry.ferryStage === "returnCoast") break;
  }
  assert.equal(resumed, true);
  const finalTarget = wc.resourceIslands[targetIndex];
  assert.equal(wc.units.filter((u) => !u.enemy && !u.ferry && u.type === "infantry" &&
    wc.cityIsland(u) === finalTarget).length, 3);
  wc.updateResourceIslandsAndAlliedOffensives();
  assert.equal(finalTarget.controller, "player");
});

test("表決進行中新盟城與次等城市依各自票權加入，備份重讀後如期投票", () => {
  const { wc, localStorageMock } = bootRealEngine(undefined, true);
  const [sponsor, newcomer, junior] = wc.cities.slice(0, 3);
  assert.ok(wc.joinPlayerAlliance(sponsor));
  const id = wc.playerAlliance;
  const vote = wc.startAllianceVote(id, "governance", "player", { playerChoice: "federation" });
  vote.pending.length = 0;
  wc.time = vote.startedAt + 100;
  wc.seedVoteRandom(100000);
  assert.ok(wc.joinPlayerAlliance(newcomer));
  const arrival = vote.pending.find((p) => p.voterId === newcomer.index);
  assert.ok(arrival?.at > wc.time && arrival.at < vote.deadline);
  assert.equal(vote.voterRoster.find((v) => v.id === newcomer.index)?.weight, 1);
  Object.assign(junior, { owned: true, autonomous: true, elevatedAlly: false, uprising: false, abandoned: false });
  wc.seedVoteRandom(100000);
  wc.updateActiveAllianceVotes();
  assert.equal(vote.voterRoster.find((v) => v.id === junior.index)?.weight, 0.5);
  assert.equal(vote.deadline, vote.startedAt + 300);
  assert.equal(vote.votes.player, "federation");
  wc.save();
  const original = JSON.parse(localStorageMock.getItem("warclash-save"));
  const read = campMod.readCampaignFile(JSON.stringify({ format: "war-clash-campaign", version: 1, campaign: original }));
  const reopened = bootRealEngine(read).wc;
  const restored = reopened.activeAllianceVotes.get(id);
  assert.equal(restored.pending.find((p) => p.voterId === newcomer.index)?.at, arrival.at);
  assert.equal(restored.voterRoster.find((v) => v.id === junior.index)?.weight, 0.5);
  reopened.time = arrival.at - 0.1;
  reopened.updateActiveAllianceVotes();
  assert.equal(restored.votes[newcomer.index], undefined);
  reopened.time = arrival.at;
  reopened.updateActiveAllianceVotes();
  assert.ok(["federation", "hegemony"].includes(restored.votes[newcomer.index]));
  assert.ok(reopened.computeVoteTally(restored).votersByOpt[restored.votes[newcomer.index]]
    .some((v) => v.id === newcomer.index && v.weight === 1));
});

test("AI 聯盟新成員可入冊，退出即取消票權，到期不吸收新成員", () => {
  const { wc } = bootRealEngine();
  const [leader, member, newcomer, after] = wc.cities.slice(0, 4);
  const id = leader.index;
  leader.allianceId = member.allianceId = id;
  const vote = wc.startAllianceVote(id, "governance", id, { bypassCooldown: true });
  assert.ok(vote);
  vote.votes[member.index] = "hegemony";
  wc.time = vote.deadline - 1;
  member.allianceId = undefined;
  newcomer.allianceId = id;
  wc.updateActiveAllianceVotes();
  assert.ok(vote.voterRoster.some((v) => v.id === newcomer.index));
  assert.equal(vote.votes[member.index], undefined);
  assert.ok(vote.pending.every((p) => p.at < vote.deadline));
  after.allianceId = id;
  wc.time = vote.deadline;
  wc.resolveAllianceVote(id);
  assert.ok(!vote.voterRoster.some((v) => v.id === after.index));
});

test("AI 首領選舉已開始後接受邀請：玩家主城與新獨立盟城可參選，既有選票與截止時間不變", () => {
  const { wc, mockDoc, localStorageMock } = bootRealEngine();
  const [sponsor, member, late, junior] = wc.cities;
  const id = sponsor.index;
  Object.assign(sponsor, {owned:false, allianceId:id, stock:500});
  Object.assign(member, {owned:false, allianceId:id, stock:500});
  Object.assign(late, {owned:false, allianceId:null, stock:500});
  Object.assign(junior, {owned:true, autonomous:true, outpost:false, uprising:false, abandoned:false});
  wc.money = 4200;
  const vote = wc.startAllianceVote(id, "leader", sponsor.index, {bypassCooldown:true});
  assert.ok(vote);
  const original = Array.from(vote.options, (option) => option.id);
  assert.equal(original.includes("player"), false, "開票時玩家尚未入盟");
  vote.votes[member.index] = String(sponsor.index);
  wc.time = vote.startedAt + 60;
  wc.stageAllianceOffer(sponsor.index);
  wc.selectCity(sponsor.index);
  mockDoc.getElementById("allianceoffer").click();
  assert.equal(wc.playerAlliance, id);
  assert.equal(vote.voterRoster.find((v) => v.id === "player")?.weight, 1);
  assert.ok(vote.options.some((o) => o.id === "player" && o.label.includes("玩家")), "接受邀請之後可推舉玩家主城");
  assert.equal(vote.voterRoster.find((v) => v.id === junior.index)?.weight, .5);
  assert.equal(vote.options.some((o) => o.leaderId === junior.index), false);
  assert.ok(wc.castPlayerAllianceVote("player"));
  assert.equal(wc.computeVoteTally(vote).totals.player, 1);
  assert.ok(wc.joinPlayerAlliance(late));
  assert.ok(vote.options.some((o) => o.leaderId === late.index));
  assert.deepEqual(Array.from(vote.options, (option) => option.id).slice(0,original.length), original);
  assert.equal(vote.votes[member.index], String(sponsor.index));
  assert.equal(vote.deadline, vote.startedAt + 300);
  wc.save();
  const read = campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,
    campaign: JSON.parse(localStorageMock.getItem("warclash-save"))}));
  const restoredEngine = bootRealEngine(read).wc;
  const restored = restoredEngine.activeAllianceVotes.get(id);
  assert.deepEqual(Array.from(restored.options, (o) => o.id), Array.from(vote.options, (o) => o.id));
  assert.equal(restored.votes.player, "player");
  assert.equal(restored.deadline, vote.deadline);
  const oldSave = JSON.parse(localStorageMock.getItem("warclash-save"));
  const oldVote = oldSave.activeAllianceVotes.find((r) => r.allianceId === id);
  oldVote.leaderCandidateIds = oldVote.leaderCandidateIds.filter((id) => id !== "player");
  delete oldVote.votes.player;
  const oldImported = campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:oldSave}));
  const recovered = bootRealEngine(oldImported).wc.activeAllianceVotes.get(id);
  assert.ok(recovered.options.some((o) => o.id === "player"), "舊檔漏列候選人也要補入進行中的選舉");
  assert.equal(recovered.votes[member.index], String(sponsor.index));
  assert.equal(recovered.deadline, vote.deadline);
  restoredEngine.time = restored.deadline;
  assert.equal(restoredEngine.castPlayerAllianceVote("player"), false, "截止後不可再投");
  const departed = restoredEngine.cities[sponsor.index];
  departed.allianceId = null;
  restoredEngine.resolveAllianceVote(id);
  assert.equal(restoredEngine.computeVoteTally(restored).excluded.has(String(sponsor.index)), true);
});

test("跨海外島作戰自動調動補給艦並補充艦隊彈藥", () => {
  const { wc, mockDoc } = bootRealEngine();
  const city = wc.cities[19];
  city.owned = false;
  const dock = wc.ferryDock;
  const transport = wc.addUnit("landing", false, dock.x, dock.z, true);
  const supplier = wc.addUnit("supplyship", false, dock.x, dock.z, true);
  for (let i = 0; i < 3; i++) wc.addUnit("tank", false, wc.base.x + i * 3, wc.base.z, true);
  wc.selectCity(city.index);
  mockDoc.getElementById("attack").click();
  assert.equal(transport.ferryStage, "boarding");
  assert.equal(supplier.target, city.index);
  assert.equal(supplier.mode, "attack");

  Object.assign(supplier, { x: city.navalPosition.x, z: city.navalPosition.z });
  const escort = wc.addUnit("destroyer", false, supplier.x + 3, supplier.z, true);
  escort.ammo = 2;
  const reserve = supplier.reserve;
  wc.simulation(1 / 30);
  assert.ok(escort.ammo > 2 && supplier.reserve < reserve);
});

for (const [world, shipCount] of [[false, 1], [false, 2], [true, 1], [true, 2]]) test(
  `${world ? "新" : "舊"}地圖同時撤退的兩座外島可由 ${shipCount} 艘船接回原部隊`, () => {
  const { wc, localStorageMock } = bootRealEngine(undefined, world);
  const islands = wc.resourceIslands.filter((island) => island.landingPosition).slice(0, 2);
  assert.equal(islands.length, 2);
  for (const unit of wc.units) unit.dead = true;
  const ships = ["landing", "troopship"].slice(0, shipCount).map((type) =>
    wc.addUnit(type, false, wc.ferryDock.x, wc.ferryDock.z, true));
  const tanks = islands.map((island) => {
    island.controller = "neutral";
    island.outpost = false;
    return Object.assign(wc.addUnit("tank", false, island.x, island.z, true), { mode: "retreat" });
  });
  wc.dispatchArmyEvacuations();
  const assigned = tanks.filter((tank) => ships.includes(tank.ferry));
  assert.equal(assigned.length, shipCount);
  assert.equal(new Set(assigned.map((tank) => tank.ferry.ferryIsland)).size, shipCount);
  assert.ok(tanks.filter((tank) => !tank.ferry).every((tank) => tank.mode === "retreat"));
  const campaign = JSON.parse(localStorageMock.getItem("warclash-save"));
  const imported = campMod.readCampaignFile(JSON.stringify({ format: "war-clash-campaign", version: 1, campaign }));
  assert.equal(imported.units.filter((unit) => unit.ferryStage === "pickup" && Number.isInteger(unit.ferryIsland)).length, shipCount);
  const restored = bootRealEngine(imported, world).wc;
  const restoredTanks = restored.units.filter((unit) => unit.type === "tank");
  assert.equal(restoredTanks.length, 2);
  assert.equal(restoredTanks.filter((tank) => tank.ferry?.ferryStage === "pickup").length, shipCount);
  assert.equal(restoredTanks.filter((tank) => tank.mode === "retreat" && !tank.ferry).length, 2 - shipCount);
  const aboard = new Set();
  for (let i = 0; i < 30000 && restoredTanks.some((tank) => tank.ferry || tank.mode === "retreat"); i++) {
    restored.updateFerries(0.1);
    if (i % 5 === 0) restored.dispatchArmyEvacuations();
    for (const tank of restoredTanks) if (tank.mode === "aboard") aboard.add(tank);
  }
  assert.equal(aboard.size, 2);
  assert.ok(restoredTanks.every((tank) => !tank.ferry && restored.cityIsland(tank) === restored.cityIsland(restored.base)));
});

function defenseFixture() {
  const ctx = bootRealEngine(undefined, true);
  const {wc} = ctx;
  for (const u of wc.units) u.dead = true;
  const source = wc.cities[0];
  const sameLand = wc.cities.filter((c) => c !== source && c._island === source._island);
  const [target, hostile] = sameLand;
  Object.assign(source, { allianceId: undefined, reserveRoster: [], stock: 0 });
  wc.joinPlayerAlliance(source);
  Object.assign(target, { owned: true, abandoned: false, uprising: false, reserveRoster: [] });
  Object.assign(hostile, { owned: false, allianceId: undefined });
  const addGuards = (city, n = 4) => Array.from({length:n}, (_, i) =>
    Object.assign(wc.addUnit("tank", true, city.x + 1 + i, city.z + 2, true),
      { guardCity: city.index, mode: "guard" }));
  const guards = addGuards(source);
  wc.time = 65;
  return { ...ctx, wc, source, target, hostile, guards, addGuards };
}

test("我方城市遇襲自動求援，敵方在途艦不會佔住盟軍名額", () => {
  const {wc, source, target, hostile, guards} = defenseFixture();
  wc.setDefenseRaids(true);
  const attacker = wc.addUnit("tank", true, hostile.x, hostile.z, true);
  Object.assign(attacker, { mode: "raid", guardCity: hostile.index, target: target.index });
  for (let i = 0; i < 14; i++) {
    const boat = wc.addUnit("landing", true, hostile.landingPosition.x, hostile.landingPosition.z, true);
    Object.assign(boat, { guardCity: hostile.index, ferryStage: "outbound", ferryDestination: target.index, raidGroup: 44 });
  }
  assert.ok(wc.updateAllianceDefense() > 0);
  const dispatched = guards.filter((u) => u.mode === "alliedSupport" && u.target === target.index);
  assert.equal(dispatched.length, 2);
  assert.ok(wc.alliedDefenseCalls.get(target.index) > wc.time);
  assert.equal(guards.filter((u) => u.guardCity === source.index && u.mode === "guard").length, 2);
});

test("玩家可從戰術欄請求協防，備份重讀會保留原求援期限", () => {
  const {wc, mockDoc, localStorageMock, target, guards} = defenseFixture();
  target.alliedDefenseDamageUntil = wc.time + 15;
  wc.selectCity(target.index);
  const request = mockDoc.getElementById("requestdefense");
  assert.equal(request.hidden, false);
  request.click();
  assert.ok(guards.some((u) => u.target === target.index && u.mode === "alliedSupport"));
  const until = wc.alliedDefenseCalls.get(target.index);
  assert.ok(until > wc.time);
  assert.equal(request.disabled, true);
  const state = JSON.parse(localStorageMock.getItem("warclash-save"));
  const imported = campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:state}));
  const restored = bootRealEngine(imported).wc;
  assert.equal(restored.alliedDefenseCalls.get(target.index), until);
  restored.time = until + 1;
  assert.equal(restored.needsAlliedSupport(target.index), false);
});

test("AI 盟城受攻可向玩家與其他盟城求援，回應會送到申請城", () => {
  const {wc, source, target, hostile, guards} = defenseFixture();
  Object.assign(target, { owned: false, allianceId: wc.playerAlliance });
  wc.rivalMissions.set(hostile.index, { source: hostile.index, target: target.index, phase:"attack", deadline:500 });
  wc.updateAllianceDefense();
  assert.ok(wc.alliedDefenseCalls.has(target.index));
  assert.ok(guards.some((u) => u.target === target.index && u.mode === "alliedSupport"));
  const playerJet = wc.addUnit("attackheli", false, wc.base.x, wc.base.z, true);
  wc.selectCity(hostile.index);
  wc.dispatchPlayerSupportToAlly();
  assert.equal(playerJet.guardCity, target.index, "應支援求援城市而非任意盟城");
  assert.equal(source.allianceId, target.allianceId);
});

test("跨海協防可同時派飛機與裝載原地面守軍", () => {
  const {wc, source, target, hostile, guards} = defenseFixture();
  target.owned = false;
  const overseas = wc.cities.find((c) => c._island !== source._island);
  Object.assign(overseas, { owned:true, abandoned:false, uprising:false });
  wc.rivalMissions.set(hostile.index,{source:hostile.index,target:overseas.index,phase:"attack",deadline:500});
  const air = Object.assign(wc.addUnit("attackheli", true, source.x, source.z, true),
    {guardCity:source.index,mode:"guard"});
  const boat = Object.assign(wc.addUnit("landing", true, source.landingPosition.x, source.landingPosition.z, true),
    {guardCity:source.index,mode:"guard"});
  wc.updateAllianceDefense();
  assert.equal(air.mode,"alliedSupport");
  assert.equal(air.target,overseas.index);
  assert.equal(boat.ferryStage,"boarding");
  assert.equal(boat.ferryDestination,overseas.index);
  assert.ok(guards.some((u)=>u.ferry===boat && u.mode==="embarking"));
});

test("共管軍可選確切數量；健康 AI 盟城按戰備提供，不改派正在出征的守軍", () => {
  const {wc, source, guards} = defenseFixture();
  source.stock = 0;
  const own = Array.from({length:10}, (_,i) => wc.addUnit("tank",false,wc.base.x+i,wc.base.z+3,true));
  for (const u of own) u.mode = "idle";
  wc.commitUnitsToAlliedReserve(2);
  assert.equal(own.filter((u)=>u.alliedReserve).length,2);
  const mission = guards[0];
  mission.mode = "rivalAttack";
  wc.syncAiAlliedReserves(wc.playerAlliance);
  assert.equal(guards.filter((u)=>u.alliedReserve).length,1);
  assert.equal(mission.alliedReserve,undefined);
});

test("接受跨海盟城求援可登船，備份重讀抵達後駐防而不是攻城", () => {
  let ctx=bootRealEngine(undefined,true);
  let {wc}=ctx;
  for(const u of wc.units) u.dead=true;
  const dest=wc.cities.find((c)=>c._island.id==="east" && c.port);
  Object.assign(dest,{owned:false,allianceId:undefined});
  wc.joinPlayerAlliance(dest);
  const dock=wc.ferryDock;
  let vessel=wc.addUnit("landing",false,dock.x,dock.z,true);
  wc.addUnit("infantry",false,dock.inland.x,dock.inland.z,true);
  assert.equal(wc.dispatchPlayerSupportToAlly(dest.index),1);
  assert.equal(vessel.ferrySupport,true);
  let reloaded=false;
  for(let i=0;i<3400;i++){
    wc.time+=.25;
    wc.updateFerries(.25);
    if(!reloaded && vessel.ferryStage==="outbound" && Math.hypot(vessel.x-dock.x,vessel.z-dock.z)>25){
      wc.save();
      const state=JSON.parse(ctx.localStorageMock.getItem("warclash-save"));
      const read=campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:state}));
      ctx=bootRealEngine(read);
      wc=ctx.wc;
      vessel=wc.units.find((u)=>u.ferrySupport&&u.ferryDestination===dest.index);
      assert.ok(vessel);
      reloaded=true;
    }
    if(vessel.ferryStage==="returnCoast") break;
  }
  assert.ok(reloaded);
  const unit=wc.units.find((u)=>!u.enemy&&u.type==="infantry"&&u.mode==="guard"&&u.guardCity===dest.index);
  assert.ok(unit);
  assert.equal(unit.target,null);
  assert.equal(wc.cityIsland(unit),wc.cities[dest.index]._island);
});

test("AI 新聯盟分批成立，世界外交冷卻可隨備份保留", () => {
  const {wc,localStorageMock}=bootRealEngine(undefined,true);
  for (const unit of wc.units) unit.dead=true;
  for (const city of wc.cities) Object.assign(city,{owned:false,allianceId:undefined,hp:1});
  const groups=()=>new Set(wc.cities.map(c=>c.allianceId).filter(id=>id!=null)).size;
  wc.time=45;
  wc.updateCityAlliances();
  assert.equal(groups(),1,"第一輪不應同時生成一批不同聯盟");
  wc.time=55;
  wc.updateCityAlliances();
  assert.equal(groups(),1);
  wc.save();
  const state=JSON.parse(localStorageMock.getItem("warclash-save"));
  assert.ok(state.nextWorldAllianceFoundingAt>=61 && state.nextWorldAllianceFoundingAt<72);
  const read=campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:state}));
  assert.equal(read.nextWorldAllianceFoundingAt,state.nextWorldAllianceFoundingAt);
  wc.time=75;
  wc.updateCityAlliances();
  assert.equal(groups(),2,"下一個外交窗口再允許另一個聯盟成立");
});

test("E2E-G29. 每座城市都有獨立且同島的機場；玩家與 AI 均可進場、落地補給並升空", () => {
  const { wc } = bootRealEngine();
  assert.equal(wc.cities.length, 84);
  assert.equal(new Set(wc.cities.map(c => `${c.airBase.x},${c.airBase.z}`)).size, 84);
  let padCount = 0;
  for (const c of wc.cities) {
    const b = c.airBase;
    assert.equal(b.cityIndex, c.index);
    if (!b.half) padCount++;
    for (const k of [-b.half, 0, b.half]) {
      assert.equal(wc.cityIsland({x:b.x + b.dx*k,z:b.z + b.dz*k}), wc.cityIsland(c));
    }
  }
  assert.ok(padCount <= 3, `過多城市只能使用起降坪：${padCount}`);
  wc.units.splice(0);
  const player = wc.cities.find(c => c.airBase.half > 0);
  const rival = wc.cities.find(c => Math.hypot(c.x-player.x,c.z-player.z)>120 && c.airBase.half>0);
  player.owned = true;
  wc.setDefenseRaids(false);
  const air = [[player,false],[rival,true]].map(([city,enemy]) => {
    const b = city.airBase;
    const u = wc.addUnit("jet", enemy, b.x-60, b.z, true);
    Object.assign(u,{guardCity:city.index, fuel:8, ammo:0});
    assert.equal(wc.nearestAirBase(u),b);
    return { b, u, phases: new Set(), x: u.x, min:Infinity, landed:false };
  });
  for(let i=0;i<390;i++) {
    wc.simulation(1/30);
    for(const a of air) {
      a.phases.add(a.u.flightState);
      a.min = Math.min(a.min,a.u.altitude);
      if (a.u.flightState === "refuel") {
        assert.ok(Math.hypot(a.u.x-a.b.x,a.u.z-a.b.z)<1e-6);
        assert.equal(a.u.altitude,a.b.deckY);
        a.landed = true;
      }
    }
  }
  for (const a of air) {
    assert.deepEqual([...a.phases].slice(0,5), ["approach","landing","refuel","takeoff","cruise"], JSON.stringify({enemy:a.u.enemy,x:a.u.x,z:a.u.z,bx:a.b.x,bz:a.b.z,hp:a.u.hp,dead:a.u.dead,disabled:a.u.disabled,mode:a.u.mode}));
    assert.ok(a.landed && a.u.fuel > 80 && a.u.ammo > 0);
  }
});

test("E2E-G30. 航母甲板可起飛、進場、著艦、跟隨船艦補給並重新起飛", () => {
  const { wc } = bootRealEngine();
  wc.units.splice(0);
  const shore = wc.cities[0].harborOutpost.berth;
  const ship = wc.addUnit("carrier",false,shore.x,shore.z,true);
  const u = wc.addUnit("jet",false,ship.x,ship.z,true);
  u.launchCarrier = ship;
  wc.startAirportDeparture(u,wc.carrierAirBase(ship));
  assert.equal(u.flightState,"takeoff");
  assert.equal(u.altitude,1.45);
  for(let i=0;i<85;i++) wc.simulation(1/30);
  assert.equal(u.flightState,"cruise");
  assert.equal(u.altitude,10);
  Object.assign(u,{x:ship.x+61,z:ship.z+20,fuel:6,ammo:0});
  let landed = false, depart = false;
  for(let i=0;i<430;i++){
    if (u.flightState === "refuel") { ship.x+=0.02; }
    wc.simulation(1/30);
    if (u.flightState === "refuel") {
      landed=true;
      assert.ok(Math.hypot(u.x-ship.x,u.z-ship.z)<0.35);
      assert.equal(u.altitude,1.45);
    }
    if (landed && u.flightState === "takeoff") depart=true;
  }
  assert.ok(landed && depart,JSON.stringify({landed,depart,x:u.x,z:u.z,sx:ship.x,sz:ship.z,hp:u.hp,dead:u.dead,phase:u.flightState,shipHP:ship.hp}));
  assert.equal(u.flightState,"cruise");
});

test("艦載機油量與原航母可經可攜備份重讀", () => {
  const {wc,localStorageMock} = bootRealEngine();
  wc.units.splice(0);
  const berth=wc.cities[0].harborOutpost.berth;
  const carrier=wc.addUnit("carrier",false,berth.x,berth.z,true);
  const plane=wc.addUnit("jet",false,berth.x+30,berth.z,true);
  Object.assign(plane,{fuel:42,launchCarrier:carrier});
  wc.save();
  const state=JSON.parse(localStorageMock.getItem("warclash-save"));
  const data=campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:state}));
  const restored=bootRealEngine(data).wc;
  const original=restored.units.find(u=>!u.enemy&&u.type==="jet");
  assert.equal(original.fuel,42);
  assert.ok(original.launchCarrier && original.launchCarrier.type === "carrier");
  assert.equal(original.launchCarrier.x,carrier.x);
});

test("盟軍進攻表決：候選城中途結盟後停投，不吞掉有效目標，備份前後結算一致", () => {
  const {wc, localStorageMock} = bootRealEngine();
  const [sponsor, formerTarget, remainingTarget] = wc.cities.slice(0, 3);
  assert.ok(wc.joinPlayerAlliance(sponsor));
  const id = wc.playerAlliance;
  const excluded = `city_${formerTarget.index}`, valid = `city_${remainingTarget.index}`;
  const vote = wc.startAllianceVote(id, "attack", "player", {
    candidateIndices: [formerTarget.index, remainingTarget.index], playerChoice: excluded,
  });
  assert.ok(vote);
  vote.pending.length = 0;
  vote.votes[sponsor.index] = valid;
  wc.time = vote.startedAt + 85;
  assert.ok(wc.joinPlayerAlliance(formerTarget));
  vote.pending.length = 0;
  assert.equal(wc.castPlayerAllianceVote(excluded), false, "已結盟的城市不可再投");
  wc.save();
  const state = JSON.parse(localStorageMock.getItem("warclash-save"));
  const imported = campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:state}));
  const reopened = bootRealEngine(imported).wc;
  const restored = reopened.activeAllianceVotes.get(id);
  assert.deepEqual(Array.from(restored.options, ({id}) => id), Array.from(vote.options, ({id}) => id));
  for (const [engine, active] of [[wc, vote], [reopened, restored]]) {
    assert.equal(engine.computeVoteTally(active).totals[excluded], 0);
    engine.time = active.deadline;
    assert.equal(engine.resolveAllianceVote(id).winner?.id, valid);
    assert.equal(engine.allianceJointTargets.get(id)?.targetIndex, remainingTarget.index);
  }
});

test("兩座盟城同時求援：可先處理第二城，派兵與婉拒不串單", () => {
  const {wc, mockDoc, source, target, hostile} = defenseFixture();
  const second = wc.cities.find((c) => ![source.index, target.index, hostile.index].includes(c.index));
  for (const city of [target, second]) {
    Object.assign(city, {owned:false, allianceId:wc.playerAlliance, alliedDefenseDamageUntil:wc.time + 60});
  }
  const aircraft = wc.addUnit("attackheli", false, wc.base.x, wc.base.z, true);
  wc.updateAllianceDefense();
  const panel = mockDoc.getElementById("allydefenseinvite");
  const title = mockDoc.getElementById("allydefense-title");
  const [first, next] = [target, second].sort((a, b) => a.index - b.index);
  assert.equal(panel.hidden, false);
  assert.ok(title.textContent.includes(first.name));
  mockDoc.getElementById("allydefense-next").click();
  assert.ok(title.textContent.includes(next.name));
  wc.time += 3;
  wc.updateAllianceDefense();
  assert.ok(title.textContent.includes(next.name), "更新不能改掉正在處理的求援");
  mockDoc.getElementById("allydefense-accept").click();
  assert.equal(aircraft.guardCity, next.index);
  assert.ok(title.textContent.includes(first.name));
  mockDoc.getElementById("allydefense-decline").click();
  wc.time += 3;
  wc.updateAllianceDefense();
  assert.equal(panel.hidden, true);
  assert.equal(aircraft.guardCity, next.index);
});

test("AI 聯盟的唯一攻打候選成為盟友時，逾時不出兵", () => {
  const {wc} = bootRealEngine();
  const [leader, member, target] = wc.cities.slice(0, 3);
  const id = leader.index;
  leader.allianceId = member.allianceId = id;
  const vote = wc.startAllianceVote(id, "attack", id, {bypassCooldown:true, candidateIndices:[target.index]});
  assert.ok(vote);
  vote.votes[leader.index] = `city_${target.index}`;
  vote.pending = [{voterId:member.index,at:vote.startedAt+100,abstain:false}];
  target.allianceId = id;
  wc.time = vote.deadline;
  const result = wc.resolveAllianceVote(id);
  assert.equal(result.winner, null);
  assert.equal(result.totals.reject_attack, 1, "AI 不應對已成為盟友的城市投出進攻票");
  assert.equal(wc.allianceJointTargets.has(id), false);
});

test("四個開局地區持續對帳 84 城，換旗和玩家佔領後仍算在原分區", () => {
  for (const world of [false, true]) {
    const { wc, mockDoc } = bootRealEngine(undefined, world);
    const cityNames = new Set(["南河港", "潮汐港"]);
    assert.equal(wc.cities.filter((c) => cityNames.has(c.name)).length, 2);
    const renamed = [...wc.cities.filter((c) => cityNames.has(c.name)),
      ...wc.cities.filter((c) => !cityNames.has(c.name)).slice(0, 15)];
    const unchanged = wc.cities.filter((c) => !renamed.includes(c));
    const captured = new Set([...renamed.slice(0, 4), ...unchanged.slice(0, 12)]);
    for (const c of wc.cities) {
      c.owned = captured.has(c);
      if (renamed.includes(c)) c.nation = "新興獨立城邦";
    }
    wc.updateUI();
    const numOwned = wc.cities.filter((c) => c.owned).length;
    assert.equal(numOwned, 16);
    const markup = mockDoc.getElementById("nationprogress").innerHTML;
    const groups = [...markup.matchAll(/<span>(\d+)\/(\d+)<\/span>/g)];
    assert.equal(groups.length, 4);
    assert.equal(groups.reduce((sum, m) => sum + Number(m[2]), 0), 84);
    assert.equal(groups.reduce((sum, m) => sum + Number(m[1]), 0), numOwned);
    assert.equal(mockDoc.getElementById("progress").textContent, `${numOwned} / 84`);
  }
});

test("聯合開發付款與三艘交付同步入帳，缺編制時不扣款不部分交付", () => {
  const { wc, mockDoc, localStorageMock } = bootRealEngine();
  wc.money = 2000;
  wc.joinPlayerAlliance(wc.cities[0]);
  wc.joinPlayerAlliance(wc.cities[1]);
  // 共管軍佔 0.7 編制；先補到真正不足 3 個名額，再移走 1 支未共管的戰車。
  while (wc.armyLimit() - wc.friendlyCount() >= 3)
    wc.addUnit("tank", false, wc.base.x, wc.base.z, true);
  const button = mockDoc.getElementById("nukesubdev");
  const count = wc.friendlyCount();
  const countHulls = () => wc.units.filter(u => !u.dead && !u.enemy && ["submarine","ssbn"].includes(u.type)).length;
  assert.ok(wc.armyLimit() - count >= 2 && wc.armyLimit() - count < 3);
  const originalHulls = countHulls();
  button.click();
  assert.equal(wc.money, 2000);
  assert.equal(wc.friendlyCount(), count);
  assert.equal(countHulls(), originalHulls, "拒絕研發不得交付部分艦艇");
  assert.equal(button.hidden, false);
  const tank = wc.units.find(u => u.type === "tank" && !u.enemy && !u.dead && !u.alliedReserve);
  tank.dead = true;
  assert.equal(wc.friendlyCount(), count - 1);
  assert.ok(wc.armyLimit() - wc.friendlyCount() >= 3);
  button.click();
  assert.equal(wc.money, 1100);
  assert.equal(wc.friendlyCount(), count + 2);
  assert.equal(countHulls(), originalHulls + 3);
  assert.equal(mockDoc.getElementById("money").textContent, "1,100");
  assert.equal(mockDoc.getElementById("army").textContent, `${count + 2} / ${wc.armyLimit()}`);
  assert.match(mockDoc.getElementById("unitinfo").textContent, /攻擊型 1／戰略型 1／盟軍共用 1/);
  assert.equal(button.hidden, true);
  button.click();
  assert.equal(wc.money, 1100);
  const state = JSON.parse(localStorageMock.getItem("warclash-save"));
  assert.equal(state.playerNukeSubUnlocked, true);
  assert.equal(state.units.filter((u) => ["submarine", "ssbn"].includes(u.type)).length, 3);
  assert.equal(state.units.filter((u) => u.sharedAlliedNukeSub).length, 1);
  const imported = campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:state}));
  const restored = bootRealEngine(imported);
  assert.match(restored.mockDoc.getElementById("unitinfo").textContent, /攻擊型 1／戰略型 1／盟軍共用 1/);
  assert.equal(restored.mockDoc.getElementById("nukesubdev").hidden, true);
});

test("據點與自治轉換需要確認，升格城不可繞過降格投票，徵兵原因與冷卻可見", () => {
  const {wc, mockDoc, localStorageMock} = bootRealEngine();
  const description = mockDoc.getElementById("action-confirm-description");
  const cancel = mockDoc.getElementById("action-confirm-no");
  const confirm = mockDoc.getElementById("action-confirm-yes");
  const c = wc.cities[0];
  Object.assign(c, { owned: true, abandoned: false, autonomous: true, uprising: false, outpost: false, elevatedAlly: false });
  wc.money = 1000;
  wc.selectCity(c.index);
  const outpost = mockDoc.getElementById("outpost");
  const recruit = mockDoc.getElementById("localrecruits");
  assert.match(recruit.textContent, /自治城市不徵調/);
  assert.equal(recruit.hidden, false);
  assert.equal(recruit.disabled, true);
  outpost.click();
  assert.equal(c.autonomous, true);
  assert.equal(wc.money, 1000);
  assert.match(description.textContent, /80% 改為 100%/);
  cancel.click();
  c.elevatedAlly = true;
  wc.updateTarget();
  assert.equal(outpost.disabled, true);
  assert.match(outpost.textContent, /表決降格/);
  outpost.click();
  assert.ok(c.autonomous && c.elevatedAlly);
  c.elevatedAlly = false;
  wc.updateTarget();
  outpost.click();
  confirm.click();
  assert.equal(c.autonomous, false);
  assert.equal(c.outpost, true);
  assert.equal(wc.money, 700);
  assert.equal(recruit.disabled, false);
  const before = JSON.parse(localStorageMock.getItem("warclash-save")).recruits;
  recruit.click();
  const after = JSON.parse(localStorageMock.getItem("warclash-save")).recruits;
  assert.equal(after - before, Math.min(60 - before, 6 + (c.developmentPads?.length ?? 0)));
  assert.match(recruit.textContent, /冷卻剩 90 秒|預備役已滿/);
  wc.time += 90;
  wc.updateTarget();
  if (after < 60) assert.equal(recruit.disabled, false);
  const autonomy = mockDoc.getElementById("autonomous");
  autonomy.click();
  assert.ok(c.outpost && !c.autonomous);
  assert.match(description.textContent, /100% 降為 80%/);
  cancel.click();
  autonomy.click();
  confirm.click();
  assert.ok(!c.outpost && c.autonomous);
});

test("收入面板對上金庫：基礎稅、要塞、自治、盟友分成與城市煉油廠分開", () => {
  const {wc, mockDoc} = bootRealEngine();
  const c = wc.cities[0];
  const ally = wc.cities.find((city) => !city.owned && city !== c);
  const mine = mockDoc.getElementById("rewardlabel");
  const reward = mockDoc.getElementById("reward");
  const detail = mockDoc.getElementById("rewarddetail");
  // 在空收入差額上測試同一個城的單獨貢獻。
  Object.assign(c, { owned: false, reward: 25, fortressTier: 2, developmentPads: [{}], facilities: [] });
  const baseline = wc.income();
  const stockRefinery = {type:"refinery", hp:100, mesh:{visible:false}};
  c.facilities.push(stockRefinery);
  Object.assign(c, { owned: true, scouted: true, autonomous: true, elevatedAlly: false });
  wc.selectCity(c.index);
  assert.ok(Math.abs(wc.income() - baseline - (28 * 1.35 * .8 + 14)) < 1e-8);
  assert.equal(mine.textContent, "我方實收");
  assert.equal(reward.textContent, "+$44.24 / 秒");
  assert.match(detail.textContent, /基礎 \$25.*開發 \+\$3.*要塞 Lv\.2 \+35%.*自治 80%.*煉油廠 \+\$14/);
  wc.joinPlayerAlliance(ally);
  const guard = wc.addUnit("tank", false, c.x, c.z, true);
  Object.assign(guard, { allyTroop:true, jointOccupation:true, allyHome:ally.index, mode:"guard", guardCity:c.index });
  c.sharedBy = ally.index;
  wc.updateTarget();
  assert.equal(reward.textContent, "+$29.12 / 秒");
  assert.match(detail.textContent, /共同駐守分成 50%/);
  guard.mode = "idle";
  wc.updateTarget();
  assert.equal(reward.textContent, "+$44.24 / 秒");
  wc.selectCity(ally.index);
  assert.equal(reward.textContent, "+$8 / 秒");
  assert.equal(mine.textContent, "盟友共享收入");
});

test("遠程命中暫停工事、停火後由可用維修站按進度逐步修復", () => {
  const {wc, mockDoc} = bootRealEngine();
  const c = wc.cities.find((city) => city.advancedDefense && !city.owned);
  assert.ok(c);
  const station = c.facilities.find(f => f.type === "repair");
  assert.ok(station);
  for (const u of wc.units) u.dead = true;
  wc.setAutoMuster(false);
  wc.time = 10;
  Object.assign(c, {fort:0, stock:200, scouted:true, rebuildDelay:11.99, lastFortAssaultAt:wc.time});
  wc.simulation(.1);
  assert.equal(c.rebuildDelay, 0);
  assert.equal(c.fort, 0, "交火中不得重建");
  wc.time += 2;
  wc.simulation(11.9);
  assert.equal(c.fort, 0);
  wc.simulation(.2);
  wc.selectCity(c.index);
  assert.ok(c.fort > 0 && c.fort < c.maxfort * .03, "開工只修極少量，不瞬間重建三成");
  assert.match(mockDoc.getElementById("fortdetail").textContent, /施工 \d+%/);
  station.hp = 0;
  const before = c.fort;
  const progress = c.fortRepairElapsed;
  wc.simulation(3);
  wc.selectCity(c.index);
  assert.equal(c.fort, before);
  assert.equal(c.fortRepairElapsed, progress);
  assert.match(mockDoc.getElementById("fortdetail").textContent, /暫停：維修站停用/);
  station.hp = station.max;
  const stock = c.stock;
  c.stock = 0;
  wc.simulation(.1);
  assert.equal(c.fort,before);
  assert.equal(c.fortRepairPause,"本城庫存不足");
  c.stock = stock;
  for (let step = 0; step < 25; step++) wc.simulation(.49);
  assert.ok(c.fort >= c.maxfort * .299, `fort=${c.fort} max=${c.maxfort} pause=${c.fortRepairPause}`);
  assert.ok(wc.battleLogEntries.some(entry => entry.text?.includes("維修站完成一段工事修復")));
});

test("玩家工事停火後自動用本城維修站、按工時耗庫，匯出匯入不跳進度或免費修", () => {
  const {wc, mockDoc, localStorageMock} = bootRealEngine(undefined,true);
  for (const u of wc.units) u.dead = true;
  wc.setAutoMuster(false);
  const city = wc.cities.find(c => c.maxfort > 0 && c.facilities.some(f => f.type === "repair" && f.localRescuePost));
  assert.ok(city);
  const idx=city.index;
  Object.assign(city,{owned:true,scouted:true,fort:0,stock:200,autonomous:false,rebuildDelay:0});
  // 不按任何排程按鈕；直轄城和 AI 共享停火等待、維修時間和本城庫存規則。
  wc.selectCity(idx);
  const stock = city.stock;
  for(let i=0;i<47;i++) wc.simulation(.25);
  assert.equal(city.fort,0);
  assert.equal(city.fortRepairElapsed,undefined);
  assert.ok(city.stock>=stock,"等待期間不支付修復成本");
  wc.updateUI();
  assert.match(mockDoc.getElementById("fortdetail").textContent,/停火等待/);
  for(let i=0;i<8;i++) wc.simulation(.25);
  wc.updateUI();
  assert.match(mockDoc.getElementById("fortdetail").textContent,/自動施工/);
  assert.ok(city.fort > 0 && city.fort < city.maxfort*.08);
  const stockDuringWork = city.stock;
  wc.simulation(.1);
  assert.ok(city.stock < stockDuringWork,"施工當下支付超過同時補充的庫存");
  wc.save();
  const snapshot=JSON.parse(localStorageMock.getItem("warclash-save"));
  const portable=campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:snapshot}));
  const restored=bootRealEngine(portable,true).wc;
  const res=restored.cities[idx];
  assert.equal(res.fort,city.fort);
  assert.equal(res.fortRepairElapsed,city.fortRepairElapsed);
  assert.equal(res.stock,city.stock);
  snapshot.cities[idx].fortRepairElapsed = 1e6;
  assert.equal(campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:snapshot})).cities[idx].fortRepairElapsed,undefined);
  const before = res.fort;
  restored.simulation(.5);
  assert.ok(res.fort > before);
  restored.triggerCityUprising(idx);
  assert.equal(res.uprising,true);
  const interrupted=res.fort;
  restored.simulation(.5);
  assert.equal(res.fort,interrupted,"叛變不能再由我方維修");
  assert.equal(res.fortRepairElapsed,undefined,"治理失效取消現有排程");
});

test("共管軍撤回統一只數自有部隊；AI 援軍不撤，分開顯示編制占用", () => {
  const {wc} = bootRealEngine();
  for (const unit of wc.units) unit.dead = true;
  const ally = wc.cities[0];
  assert.ok(wc.joinPlayerAlliance(ally));
  for (let i = 0; i < 13; i++) {
    const u = wc.addUnit("tank", false, wc.base.x + i, wc.base.z, true);
    Object.assign(u, {alliedReserve:true, alliedReserveLockedUntil:0});
  }
  const ai = wc.addUnit("tank", false, ally.x, ally.z, true);
  Object.assign(ai, {alliedReserve:true, allyTroop:true, allyHome:ally.index});
  wc.time += 65;
  const stats = wc.getPlayerAlliedReserveStats();
  assert.equal(stats.unlocked, 12);
  assert.equal(stats.releasedCapacity, 3.6);
  assert.equal(stats.aiReserved, 1);
  const used = wc.friendlyCount();
  assert.equal(wc.releaseUnitsFromAlliedReserve(), 12);
  assert.ok(Math.abs(wc.friendlyCount() - used - 3.6) < 0.01);
  assert.equal(wc.getPlayerAlliedReserveStats().reserved,1);
  assert.equal(ai.alliedReserve, true);
  assert.equal(wc.getPlayerAlliedReserveStats().unlocked, 0);
});

test("聯軍決議前進超過舊 180 秒不解鎖；存讀後維持同目標，無進度才結束並說明", () => {
  const {wc, localStorageMock, mockDoc} = bootRealEngine(undefined, true);
  for (const unit of wc.units) unit.dead = true;
  const baseIsland = wc.cityIsland(wc.base);
  const target = wc.cities.find((c) => !c.owned && wc.cityIsland(c) === baseIsland);
  const ally = wc.cities.find((c) => !c.owned && c !== target);
  const second = wc.cities.find((c) => !c.owned && c !== target && c !== ally);
  assert.ok(wc.joinPlayerAlliance(ally));
  const id = wc.playerAlliance;
  const unit = wc.addUnit("tank", false, target.x + 125, target.z, true);
  Object.assign(unit, { mode:"idle", alliedReserve:true });
  const vote = wc.startAllianceVote(id, "attack", "player", {candidateIndices:[target.index], playerChoice:`city_${target.index}`});
  vote.pending = [];
  wc.time = vote.deadline;
  wc.resolveAllianceVote(id);
  assert.equal(unit.allianceOrderLocked, true);
  assert.equal(wc.getAllianceJointOrderStatus(id).traveling, 1);
  const start = wc.time;
  for (const [delta, x] of [[2,120], [65,101], [125,70], [185,44]]) {
    unit.x = target.x + x;
    wc.time = start + delta;
    wc.updateAllianceJointReserves();
  }
  assert.equal(wc.order("attack", second.index, 6), undefined);
  assert.equal(wc.releaseUnitsFromAlliedReserve(), undefined);
  mockDoc.getElementById("retreat").click();
  assert.equal(unit.target, target.index);
  assert.equal(unit.allianceOrderLocked, true);
  wc.save();
  const state = JSON.parse(localStorageMock.getItem("warclash-save"));
  const portable = campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:state}));
  const reopened = bootRealEngine(portable).wc;
  const matched = reopened.units.find((u) => u.allianceOrderId === id);
  assert.equal(reopened.getAllianceJointOrderStatus(id).targetIndex, target.index);
  assert.equal(matched?.allianceOrderLocked, true);
  reopened.time = start + 190;
  reopened.updateAllianceJointReserves();
  assert.equal(matched.allianceOrderLocked, true);
  reopened.time = start + 320;
  reopened.updateAllianceJointReserves();
  assert.equal(reopened.getAllianceJointOrderStatus(id), null);
  assert.equal(matched.allianceOrderLocked, false);
  assert.ok(reopened.battleLogEntries.some((entry) => /戰線無進展/.test(entry.text)));
});

test("AI 共管軍跨島決議由自己的港口登船，卸載仍向得票城前進，不被普通 AI 戰線回收", () => {
  const {wc, localStorageMock} = bootRealEngine(undefined, true);
  for (const u of wc.units) u.dead = true;
  const from = wc.cities.find((c) => c._island.id === "west" && c.port);
  const to = wc.cities.find((c) => c._island.id === "east" && c.port);
  const second = wc.cities.find((c) => c !== from && c !== to);
  for (const c of [from, to, second]) Object.assign(c, {owned:false, allianceId:undefined});
  const aid = from.index;
  from.allianceId = aid;
  second.allianceId = aid;
  const dock = from.landingPosition;
  const ship = wc.addUnit("landing", true, dock.x, dock.z, true);
  Object.assign(ship, {guardCity:from.index, mode:"guard"});
  const tank = wc.addUnit("tank", true, dock.inland.x, dock.inland.z, true);
  Object.assign(tank, {guardCity:from.index, mode:"guard", alliedReserve:true});
  assert.equal(wc.deployAllianceJointReserve(aid,to.index), 1);
  assert.equal(wc.getAllianceJointOrderStatus(aid).boarding, 1);
  assert.equal(ship.ferryJointOrderId, aid);
  wc.save();
  const state = JSON.parse(localStorageMock.getItem("warclash-save"));
  const portable = campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:state}));
  const game = bootRealEngine(portable).wc;
  const vessel = game.units.find((u) => u.ferryJointOrderId === aid);
  const aboard = game.units.find((u) => u.ferry === vessel);
  assert.ok(aboard?.allianceOrderLocked && vessel.ferryDestination === to.index);
  for (let i=0; i<4500 && aboard.ferry; i++) {
    game.time += 0.25;
    game.updateFerries(0.25);
    game.updateAllianceJointReserves();
  }
  assert.equal(vessel.ferryStage, "aidStandby");
  assert.equal(aboard.mode, "rivalAttack");
  game.updateRivalMission();
  assert.equal(aboard.mode, "rivalAttack");
  assert.equal(aboard.target, to.index);
  assert.equal(aboard.allianceOrderLocked, true);
});

test("外交：申請後等待 AI 回覆才付盟費，退盟先停火撤離且讀檔後仍有入盟冷卻", () => {
  let ctx = bootRealEngine();
  let {wc, mockDoc, localStorageMock} = ctx;
  const [ally, neutral] = wc.cities;
  Object.assign(ally, {scouted:true,stock:500});
  Object.assign(neutral, {scouted:true,stock:500});
  wc.money = 4000;
  const startingMoney = wc.money;
  const fee = wc.allianceJoiningFee();
  const cityFee = wc.allianceJoiningFee(ally);
  wc.selectCity(ally.index);
  mockDoc.getElementById("inviteally").click();
  assert.equal(wc.playerAlliance, null, "申請不是立即結盟");
  assert.equal(wc.money, startingMoney);
  wc.time += 12;
  wc.updateDiplomaticCommitments();
  assert.ok(wc.activePlayerAlly(ally));
  assert.equal(wc.money, startingMoney - fee);
  assert.equal(ally.stock, 500 - cityFee);
  mockDoc.getElementById("leavealliance").click();
  assert.equal(mockDoc.getElementById("action-confirm-dialog").open, true);
  assert.equal(wc.playerDiplomacy.exitAt, undefined);
  mockDoc.getElementById("action-confirm-yes").click();
  assert.notEqual(wc.playerAlliance, null, "撤離窗口仍保持停火");
  assert.equal(wc.activePlayerAlly(ally), false, "撤離時不可再取得盟軍服務");
  assert.equal(wc.startAllianceVote(wc.playerAlliance, "governance", "player"), null);
  const until = wc.playerDiplomacy.exitAt;
  const imported = campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,
    campaign:JSON.parse(localStorageMock.getItem("warclash-save"))}));
  ctx = bootRealEngine(imported);
  ({wc,mockDoc} = ctx);
  assert.equal(wc.playerDiplomacy.exitAt, until);
  wc.time = until;
  wc.updateDiplomaticCommitments();
  assert.equal(wc.playerAlliance, null);
  assert.equal(wc.money, startingMoney - fee, "退出不另外扣款");
  wc.selectCity(neutral.index);
  mockDoc.getElementById("inviteally").click();
  assert.equal(wc.playerDiplomacy.application, undefined, "退盟後至少 180 秒不接受申請");
  wc.time = until + 180;
  wc.selectCity(neutral.index);
  mockDoc.getElementById("inviteally").click();
  assert.ok(wc.playerDiplomacy.application, "冷卻到期後可申請其他聯盟");
});

test("外交：結盟直接送出；A 城拒絕後 B 城仍可申請，且存檔只保留 A 城的冷卻", () => {
  const noBrowserConfirmation = () => { throw Error("結盟不應開啟瀏覽器確認框"); };
  let {wc, mockDoc, localStorageMock} = bootRealEngine(undefined, false, noBrowserConfirmation);
  let [a, b] = wc.cities;
  Object.assign(a, {scouted:false,stock:100,hp:a.max,allianceId:null});
  Object.assign(b, {scouted:true,stock:500,allianceId:null});
  wc.money = 4000;
  const startingMoney = wc.money;
  const click = (city) => {
    wc.selectCity(city.index);
    mockDoc.getElementById("inviteally").click();
    return mockDoc.getElementById("toast").textContent;
  };
  assert.ok(click(a).includes(a.name));
  assert.equal(wc.playerDiplomacy.application?.city, a.index);
  click(b);
  assert.equal(mockDoc.getElementById("inviteally").disabled, true);
  assert.match(mockDoc.getElementById("alliance-application-reason").textContent, /等待.*回覆/);
  assert.equal(wc.playerDiplomacy.application?.city, a.index, "待 A 回覆時不誤送 B");
  wc.time += 12;
  wc.updateDiplomaticCommitments();
  assert.match(mockDoc.getElementById("toast").textContent, /未接受/);
  assert.equal(wc.playerDiplomacy.application, undefined);
  assert.equal(wc.money, startingMoney);
  const imported = campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,
    campaign:JSON.parse(localStorageMock.getItem("warclash-save"))}));
  ({wc, mockDoc} = bootRealEngine(imported, false, noBrowserConfirmation));
  [a, b] = wc.cities;
  click(a);
  assert.match(mockDoc.getElementById("alliance-application-reason").textContent, new RegExp(a.name));
  assert.equal(wc.playerDiplomacy.application, undefined, "A 的冷卻經可攜存檔仍有效");
  assert.equal(mockDoc.getElementById("inviteally").textContent, "本城申請冷卻中");
  assert.ok(click(b).includes(b.name));
  assert.equal(wc.playerDiplomacy.application?.city, b.index, "B 未被 A 的拒絕連帶封鎖");
  assert.equal(wc.money, startingMoney);
  wc.time += 12;
  wc.updateDiplomaticCommitments();
  assert.ok(wc.activePlayerAlly(b));
  assert.equal(wc.activePlayerAlly(a), false);
  assert.ok(wc.money < startingMoney);
});

test("外交：獨立 AI 盟城可先警告再主動退出玩家盟；沒有新聯盟也能恢復獨立", () => {
  const {wc} = bootRealEngine();
  const [ally] = wc.cities;
  assert.ok(wc.joinPlayerAlliance(ally));
  const oldAlliance = wc.playerAlliance;
  wc.alliedDefenseCalls.set(ally.index, 400);
  ally.alliedDefenseDamageUntil = 400;
  for (const t of [30, 60, 90]) {
    wc.time = t;
    wc.updateDiplomaticCommitments();
  }
  assert.equal(wc.cityDiplomacy(ally).exitAt, 120);
  assert.equal(ally.allianceId, oldAlliance);
  assert.equal(wc.activePlayerAlly(ally), false);
  assert.ok(!wc.getAllianceVoters(oldAlliance).some((member) => member.id === ally.index),
    "進入撤離的盟城不會再投票");
  wc.time = 120;
  wc.updateCityAlliances();
  assert.equal(ally.allianceId, undefined, "可自行退盟，不用先找到下家");
  assert.equal(wc.playerAlliance, null);
  assert.equal(wc.cityDiplomacy(ally).rejoinUntil, 300);
  assert.ok(wc.battleLogEntries.some((entry) => JSON.stringify(entry).includes("考慮退盟")));
});

test("外交：受持續忽視的獨立 AI 城同樣可以離開 AI 聯盟；次等盟城不能走一般退盟", () => {
  const {wc} = bootRealEngine();
  const [member, subordinate, peer] = wc.cities;
  for (const c of [member, subordinate, peer]) c.allianceId = peer.index;
  subordinate.aiSubordinate = true;
  for (const c of [member, subordinate]) {
    c.alliedDefenseDamageUntil = 300;
    wc.alliedDefenseCalls.set(c.index, 250);
  }
  for (const t of [30, 60, 90, 120]) {
    wc.time = t;
    wc.updateDiplomaticCommitments();
  }
  assert.equal(member.allianceId, undefined);
  assert.equal(subordinate.allianceId, peer.index);
});

test("滿編仍可派現有部隊；先遣隊另需 4 個編制空額", () => {
  const {wc, mockDoc} = bootRealEngine(undefined, true);
  const same = wc.cities.find((c) => !c.owned && wc.cityIsland(c) === wc.cityIsland(wc.base));
  assert.ok(same);
  const force = Array.from({length: wc.armyLimit() - wc.friendlyCount()}, (_, i) =>
    wc.addUnit("tank", false, wc.base.x + i % 4, wc.base.z + i % 3, true));
  assert.equal(wc.friendlyCount(), wc.armyLimit());
  wc.selectCity(same.index);
  assert.match(mockDoc.getElementById("attackhint").textContent, /可直接派遣 [1-9]/);
  mockDoc.getElementById("quickarmy").click();
  assert.match(mockDoc.getElementById("toast").textContent, /需 4 個編制空額，目前有 0 個/);
  mockDoc.getElementById("attack").click();
  assert.ok(wc.units.some((u) => !u.enemy && u.mode === "attack" && u.target === same.index));
});

test("資源島登陸命令可在航行中撤回，回報數量且重讀仍可返航", () => {
  let ctx = bootRealEngine(undefined, true);
  let {wc} = ctx;
  for (const u of wc.units) if (!u.enemy) u.dead = true;
  const index = wc.resourceIslands.findIndex((isl) => isl.controller === "neutral" && wc.cityIsland(isl) !== wc.cityIsland(wc.base));
  assert.ok(index >= 0);
  const dest = wc.resourceIslands[index], dock = wc.ferryDock;
  let ferry = wc.addUnit("landing", false, dock.x, dock.z, true);
  for (let i=0;i<3;i++) wc.addUnit("infantry", false, dock.inland.x, dock.inland.z, true);
  wc.selectResourceIsland(dest);
  ctx.mockDoc.getElementById("attack").click();
  assert.equal(ferry.ferryStage, "boarding");
  assert.equal(ctx.mockDoc.getElementById("retreatfront").hidden, false);
  wc.time += 0.25; wc.updateFerries(0.25);
  assert.equal(ferry.ferryStage, "outbound");
  wc.time += 0.25; wc.updateFerries(0.25);
  ctx.mockDoc.getElementById("retreatfront").click();
  assert.equal(ferry.ferryStage, "returnDock");
  assert.match(ctx.mockDoc.getElementById("toast").textContent, /撤回 3 支部隊（含海運 3 支）/);
  wc.save();
  const saved = JSON.parse(ctx.localStorageMock.getItem("warclash-save"));
  ctx = bootRealEngine(campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:saved})));
  wc=ctx.wc;
  ferry=wc.units.find((u) => u.ferryIsland === index && u.ferryStage === "returnDock");
  assert.ok(ferry);
  assert.equal(ferry.ferryManifestSize, 3);
  for (let i=0; i<30 && ferry.ferryStage; i++) { wc.time += 0.25; wc.updateFerries(0.25); }
  assert.equal(ferry.ferryStage, undefined);
  wc.selectResourceIsland(wc.resourceIslands[index]);
  assert.match(ctx.mockDoc.getElementById("attackhint").textContent, /返航完成 · 3 支已安全卸載/);
});

test("跨海艦船沉沒會回報該批登船部隊的結局", () => {
  const {wc, mockDoc, localStorageMock} = bootRealEngine(undefined, true);
  const target = wc.cities.find(c => !c.owned && c._island?.id === "east"), dock=wc.ferryDock;
  assert.ok(target);
  for (const u of wc.units) if (!u.enemy) u.dead = true;
  const ferry = wc.addUnit("landing", false, dock.x, dock.z, true);
  const cargo = Array.from({length:3}, () => wc.addUnit("infantry", false, dock.inland.x, dock.inland.z, true));
  wc.selectCity(target.index);
  mockDoc.getElementById("attack").click();
  assert.equal(ferry.ferryStage, "boarding", `路線 ${wc.navalRoute(dock,target.landingPosition).length} ，${mockDoc.getElementById("toast").textContent}`);
  wc.time += 0.25; wc.updateFerries(0.25);
  assert.equal(ferry.ferryStage, "outbound");
  ferry.dead = true;
  wc.time += 0.25; wc.updateFerries(0.25);
  assert.ok(cargo.every((u) => u.dead));
  assert.equal(wc.attackOrders.get(target.index).voyageFailed, true);
  wc.selectCity(target.index);
  assert.match(mockDoc.getElementById("attackhint").textContent, /隨艦損失 3 支/);
  const saved = JSON.parse(localStorageMock.getItem("warclash-save"));
  const reopened = bootRealEngine(campMod.readCampaignFile(JSON.stringify({
    format:"war-clash-campaign",version:1,campaign:saved,
  })));
  reopened.wc.selectCity(target.index);
  assert.match(reopened.mockDoc.getElementById("attackhint").textContent, /隨艦損失 3 支/);
  assert.equal(reopened.wc.attackOrders.get(target.index)?.voyageFailed, true);
});

test("玩家通過跨海決議，只為指定共管軍登船且全軍撤回不能改派", () => {
  const {wc, mockDoc} = bootRealEngine(undefined, true);
  for (const u of wc.units) u.dead = true;
  const ally = wc.cities.find((c) => c._island.id === "west");
  const target = wc.cities.find((c) => c._island.id === "east" && c.port);
  Object.assign(ally, {owned:false, allianceId:undefined});
  Object.assign(target, {owned:false, allianceId:undefined});
  assert.ok(wc.joinPlayerAlliance(ally));
  const aid = wc.playerAlliance;
  const dock = wc.ferryDock;
  const ship = wc.addUnit("landing", false, dock.x, dock.z, true);
  ship.mode = "idle";
  const other = wc.addUnit("tank", false, dock.inland.x, dock.inland.z, true);
  other.mode = "idle";
  const joint = Array.from({length:2}, (_,i) =>
    Object.assign(wc.addUnit("tank", false, dock.inland.x + i, dock.inland.z, true), {mode:"idle", alliedReserve:true}));
  const vote = wc.startAllianceVote(aid, "attack", "player", {candidateIndices:[target.index],playerChoice:`city_${target.index}`});
  vote.pending = [];
  wc.time = vote.deadline;
  wc.resolveAllianceVote(aid);
  assert.equal(wc.getAllianceJointOrderStatus(aid).boarding, 2);
  assert.equal(ship.ferryJointOrderId, aid);
  assert.equal(ship.ferryDestination,target.index);
  assert.ok(joint.every((unit) => unit.ferry === ship && unit.allianceOrderId === aid));
  assert.equal(other.ferry, undefined);
  mockDoc.getElementById("retreat").click();
  assert.equal(ship.ferryStage,"boarding");
  for (let i=0; i<4500 && joint.some((unit) => unit.ferry); i++) {
    wc.time += 0.25;
    wc.updateFerries(0.25);
    wc.updateAllianceJointReserves();
  }
  assert.equal(ship.ferryStage,"returnCoast");
  assert.ok(joint.every((unit) => unit.mode === "attack" && unit.target === target.index && unit.allianceOrderLocked));
});

test("只靠佔領與升格十城即可直接成立正式聯盟，外盟權限與降格資格分開", () => {
  const ctx = bootRealEngine(undefined, true);
  const {wc, mockDoc, localStorageMock} = ctx;
  const home = wc.cityIsland(wc.base);
  const [ordinary, outpost, subject, ...remaining] = wc.cities.filter((city) => !city.owned && wc.cityIsland(city) === home);
  const independent = remaining.slice(0,10), regular = remaining[10];
  assert.ok(regular);
  for (const u of wc.units) u.dead = true;
  wc.money = 24000;
  const card = (ctx,id) => ctx.mockDoc.getElementById("cards").children.find(n=>n.dataset.allyAction===id);
  for (const city of [ordinary,outpost,subject,...independent]) {
    Object.assign(city,{hp:0,fort:0,stock:500});
    wc.capture(city);
  }
  wc.selectCity(outpost.index);
  mockDoc.getElementById("outpost").click();
  assert.equal(outpost.outpost,true);
  wc.selectCity(subject.index);
  mockDoc.getElementById("autonomous").click();
  assert.equal(wc.playerAlliance,null);
  assert.equal(wc.getAllianceVoters("player-local").find(v=>v.id===subject.index)?.weight,.5);
  assert.equal(wc.getAllianceVoters("player-local").find(v=>v.id===ordinary.index),undefined);
  assert.equal(wc.getAllianceVoters("player-local").find(v=>v.id===outpost.index),undefined);
  wc.renderAllianceTab();
  assert.match(mockDoc.getElementById("dockfilters").textContent,/自治城市 1 座/);
  assert.ok(card(ctx,"ally-vote-attack").disabled);
  const friendlyBefore = wc.friendlyCount();
  for (const city of independent) {
    wc.selectCity(city.index);
    mockDoc.getElementById("autonomous").click();
    mockDoc.getElementById("elevateally").click();
    mockDoc.getElementById("action-confirm-yes").click();
    assert.ok(!city.owned && !city.autonomous && city.elevatedAlly && wc.activePlayerAlly(city));
    assert.equal(wc.getAllianceVoters(wc.playerAlliance).find(v=>v.id===city.index)?.weight,1);
  }
  assert.equal(wc.friendlyCount(),friendlyBefore);
  wc.selectCity(ordinary.index);
  wc.renderAllianceTab();
  for (const key of ["ally-vote-attack","ally-vote-gov","ally-vote-leader","ally-assist","ally-joint"])
    assert.equal(card(ctx,key)?.disabled,false,key);
  assert.equal(card(ctx,"ally-request-defense")?.disabled,true,"已結盟但城市和平，不能濫發求援");
  ordinary.alliedDefenseDamageUntil = wc.time + 15;
  wc.renderAllianceTab();
  assert.equal(card(ctx,"ally-request-defense")?.disabled,false,"盟城權限有效，遇到威脅就開放求援");
  ordinary.alliedDefenseDamageUntil = 0;
  assert.equal(card(ctx,"ally-local-council"),undefined);
  const partner=independent[0];
  const air=wc.addUnit("attackheli",false,wc.base.x,wc.base.z,true);
  partner.alliedDefenseDamageUntil = wc.time + 15;
  wc.updateAllianceDefense(true);
  assert.ok(wc.alliedDefenseCalls.has(partner.index));
  wc.dispatchPlayerSupportToAlly(partner.index);
  assert.equal(air.guardCity,partner.index);
  assert.ok(wc.joinPlayerAlliance(regular));
  wc.selectCity(regular.index);
  assert.equal(mockDoc.getElementById("elevateally").hidden,true,"正常外交盟友沒有降格按鈕");
  wc.selectCity(independent[1].index);
  assert.equal(mockDoc.getElementById("elevateally").hidden,false);
  mockDoc.getElementById("elevateally").click();
  const vote = wc.activeAllianceVotes.get(wc.playerAlliance);
  assert.equal(vote?.type,"demote");
  assert.equal(vote.targetCityIndex,independent[1].index);
  assert.equal(wc.activeAllianceVotes.has("player-local"),false);
  wc.save();
  const portable = campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,
    campaign:JSON.parse(localStorageMock.getItem("warclash-save"))}));
  const restored = bootRealEngine(portable).wc;
  assert.equal(restored.getAllianceVoters(restored.playerAlliance).filter(v=>v.city?.elevatedAlly).length,10);
  assert.equal(restored.activeAllianceVotes.get(restored.playerAlliance)?.targetCityIndex,vote.targetCityIndex);
  const savedVote=restored.activeAllianceVotes.get(restored.playerAlliance);
  savedVote.pending.length=0; savedVote.votes.player="demote";
  restored.seedVoteRandom(100000);
  restored.time=savedVote.deadline;
  restored.resolveAllianceVote(restored.playerAlliance);
  const downgraded=restored.cities[independent[1].index];
  assert.ok(downgraded.owned && downgraded.autonomous);
  assert.equal(restored.getAllianceVoters(restored.playerAlliance).find(v=>v.id===downgraded.index)?.weight,.5);
});

test("表決進行中升格，同一張票立即改為 1 票而不重複計算", () => {
  const {wc}=bootRealEngine();
  const [outside, autonomous]=wc.cities;
  assert.ok(wc.joinPlayerAlliance(outside));
  Object.assign(autonomous,{owned:true,autonomous:true,outpost:false,uprising:false,abandoned:false,allianceId:undefined});
  const vote=wc.startAllianceVote(wc.playerAlliance,"governance","player");
  assert.ok(vote);
  vote.pending.length=0;
  vote.votes[autonomous.index]="federation";
  assert.equal(wc.computeVoteTally(vote).totals.federation,0.5);
  assert.ok(wc.elevateAutonomousCity(autonomous.index));
  assert.equal(wc.computeVoteTally(vote).totals.federation,1);
  assert.equal(vote.voterRoster.filter(v=>v.id===autonomous.index).length,1);
});

test("海運中止後沒有其他戰線時停止持久戰扣款", () => {
  const { wc, localStorageMock } = bootRealEngine(undefined, true);
  const target = wc.cities.find((city) => !city.owned).index;
  const request = { limit: 4, voyageFailed: false };
  wc.attackOrders.set(target, request);
  wc.updatePlayerWarAttrition(60);
  wc.save();
  const before = JSON.parse(localStorageMock.getItem("warclash-save"));
  request.voyageFailed = true;
  wc.updatePlayerWarAttrition(10);
  wc.save();
  const after = JSON.parse(localStorageMock.getItem("warclash-save"));
  assert.equal(after.money, before.money);
  assert.equal(after.supplyStock, before.supplyStock);
  assert.ok(after.playerWarDuration < before.playerWarDuration);
  assert.equal(after.attackOrders[0].voyageFailed, true);
  const otherTarget = wc.cities.find((city) => city.index !== target && !city.owned).index;
  wc.attackOrders.set(otherTarget, { limit: 4, voyageFailed: false });
  wc.updatePlayerWarAttrition(10);
  wc.save();
  const resumed = JSON.parse(localStorageMock.getItem("warclash-save"));
  assert.ok(resumed.money < after.money && resumed.supplyStock < after.supplyStock);
  assert.equal(resumed.playerWarDuration, after.playerWarDuration + 10);
});

for (const elevatedAlly of [false, true]) test(`${elevatedAlly ? "附屬獨立城" : "外交盟城"}單憑戰損求援可跨備份還原`, () => {
  const { wc, target, localStorageMock } = defenseFixture();
  Object.assign(target, { owned: false, allianceId: wc.playerAlliance, elevatedAlly,
    alliedDefenseDamageUntil: wc.time + 15 });
  wc.addUnit("attackheli", false, wc.base.x, wc.base.z, true);
  wc.updateAllianceDefense(true);
  const deadline = wc.alliedDefenseCalls.get(target.index);
  assert.ok(deadline > wc.time);
  const portable = (storage) => campMod.readCampaignFile(JSON.stringify({
    format: "war-clash-campaign", version: 1,
    campaign: JSON.parse(storage.getItem("warclash-save"))
  }));
  wc.save();
  const original = portable(localStorageMock);
  const restored = bootRealEngine(original, true);
  const panel = restored.mockDoc.getElementById("allydefenseinvite");
  restored.wc.updateAllianceDefense(true);
  assert.equal(restored.wc.alliedDefenseCalls.get(target.index), deadline);
  assert.equal(panel.hidden, false);
  for (const response of ["accept", "decline"]) {
    restored.wc.loadCampaignState(original);
    restored.wc.updateAllianceDefense(true);
    restored.mockDoc.getElementById("allydefense-" + response).click();
    if (response === "accept") assert.ok(restored.wc.units.some((unit) =>
      unit.type === "attackheli" && unit.guardCity === target.index));
    assert.equal(panel.hidden, true);
    restored.wc.loadCampaignState(portable(restored.localStorageMock));
    restored.wc.updateAllianceDefense(true);
    assert.equal(restored.wc.alliedDefenseCalls.get(target.index), deadline);
    assert.equal(panel.hidden, true);
  }
  restored.wc.loadCampaignState(original);
  restored.wc.time = original.cities[target.index].alliedDefenseDamageUntil;
  restored.wc.updateAllianceDefense(true);
  assert.equal(restored.wc.alliedDefenseCalls.has(target.index), false);
  assert.equal(panel.hidden, true);
});

test("最後盟城在共管軍海運途中退盟，跨存檔收回共管優惠與命令鎖定", () => {
  const { wc, localStorageMock } = bootRealEngine(undefined, true);
  for (const unit of wc.units) unit.dead = true;
  const ally = wc.cities.find((city) => city._island.id === "west");
  const target = wc.cities.find((city) => city._island.id === "east" && city.port);
  Object.assign(ally, { owned: false, allianceId: undefined });
  Object.assign(target, { owned: false, allianceId: undefined });
  assert.ok(wc.joinPlayerAlliance(ally));
  const aid = wc.playerAlliance;
  const dock = wc.ferryDock;
  const ship = wc.addUnit("landing", false, dock.x, dock.z, true);
  for (let i = 0; i < 2; i++) Object.assign(
    wc.addUnit("tank", false, dock.inland.x + i, dock.inland.z, true),
    { alliedReserve: true });
  const vote = wc.startAllianceVote(aid, "attack", "player", {
    candidateIndices: [target.index], playerChoice: `city_${target.index}`
  });
  vote.pending = [];
  wc.time = vote.deadline;
  wc.resolveAllianceVote(aid);
  for (let i = 0; i < 100 && ship.ferryStage === "boarding"; i++) {
    wc.time += 0.25;
    wc.updateFerries(0.25);
  }
  assert.equal(ship.ferryStage, "outbound");
  wc.save();
  const campaign = JSON.parse(localStorageMock.getItem("warclash-save"));
  campaign.allianceDiplomacy.ai = [[ally.index, { formerAlliance: aid, exitAt: wc.time + 1 }]];
  const restored = bootRealEngine(campMod.readCampaignFile(JSON.stringify({
    format: "war-clash-campaign", version: 1, campaign
  })), true).wc;
  const passengers = restored.units.filter((unit) => unit.type === "tank");
  assert.ok(passengers.every((unit) => unit.ferry?.ferryStage === "outbound"));
  restored.time += 12;
  restored.updateCityAlliances();
  assert.equal(restored.playerAlliance, null);
  assert.equal(restored.allianceJointTargets.has(aid), false);
  assert.ok(passengers.every((unit) => !unit.alliedReserve && !unit.allianceOrderLocked &&
    unit.alliedReserveLockedUntil === 0 && unit.ferry?.ferryStage.startsWith("return")));
});

test("同城不重開降格票，失去原盟資格後舊票無法變更城市歸屬", () => {
  const { wc, localStorageMock } = bootRealEngine(undefined, true);
  const [city, partner] = wc.cities;
  Object.assign(city, { owned: true, autonomous: true, abandoned: false, uprising: false });
  assert.ok(wc.elevateAutonomousCity(city.index));
  assert.ok(wc.joinPlayerAlliance(partner));
  const aid = wc.playerAlliance;
  assert.ok(wc.proposeDemoteElevatedCity(city.index));
  const vote = wc.activeAllianceVotes.get(aid);
  assert.equal(wc.proposeDemoteElevatedCity(city.index), false);
  assert.ok(wc.activeAllianceVotes.get(aid) === vote);
  vote.pending.length = 0;
  vote.votes.player = "demote";
  city.allianceId = undefined;
  wc.save();
  const portable = campMod.readCampaignFile(JSON.stringify({
    format: "war-clash-campaign", version: 1,
    campaign: JSON.parse(localStorageMock.getItem("warclash-save"))
  }));
  const restored = bootRealEngine(portable, true).wc;
  restored.time = vote.deadline + 1;
  restored.resolveAllianceVote(aid);
  assert.equal(restored.cities[city.index].owned, false);
  assert.equal(restored.cities[city.index].autonomous, false);
  assert.notEqual(restored.cities[city.index].allianceId, aid);
});

test("升格盟城失守再收復後，備份不恢復舊盟城身份", () => {
  const { wc, localStorageMock } = bootRealEngine(undefined, true);
  for (const unit of wc.units) unit.dead = true;
  const [city, hostile] = wc.cities;
  Object.assign(city, { owned: true, autonomous: true, abandoned: false, uprising: false });
  assert.ok(wc.elevateAutonomousCity(city.index));
  const attacker = wc.addUnit("tank", true, city.x, city.z, true);
  attacker.guardCity = hostile.index;
  wc.occupyForCity(city.index, attacker);
  assert.equal(city.elevatedAlly, false);
  assert.equal(city.owned, false);
  for (const unit of wc.units) if (unit.enemy) unit.dead = true;
  wc.capture(city);
  assert.equal(city.owned, true);
  wc.save();
  const restored = bootRealEngine(campMod.readCampaignFile(JSON.stringify({
    format: "war-clash-campaign", version: 1,
    campaign: JSON.parse(localStorageMock.getItem("warclash-save"))
  })), true).wc;
  const recovered = restored.cities[city.index];
  assert.equal(recovered.owned, true);
  assert.equal(recovered.autonomous, false);
  assert.equal(recovered.elevatedAlly, false);
  assert.equal(restored.getAllianceVoters(restored.playerAlliance).some((voter) => voter.id === city.index), false);
});

function verifyAffiliateHarborRetention(anotherAlly) {
  const { wc, localStorageMock } = bootRealEngine(undefined, true);
  for (const u of wc.units) u.dead = true;
  const [city, neutral, ally] = wc.cities;
  Object.assign(city, { owned: true, autonomous: true, abandoned: false, uprising: false });
  assert.ok(wc.elevateAutonomousCity(city.index));
  if (anotherAlly) assert.ok(wc.joinPlayerAlliance(ally));
  neutral.allianceId = undefined;
  const dock = city.navalPosition;
  const vessel = wc.addUnit("destroyer", true, dock.x, dock.z, true);
  const disabled = !anotherAlly, hp = 43, ammo = disabled ? 0 : vessel.ammo;
  Object.assign(vessel, { mode: "guard", guardCity: city.index, reserveCity: city.index,
    hp, ammo, disabled, alliedReserve: true, allianceOrderLocked: true,
    allianceOrderId: wc.playerAlliance });
  const playerTank = wc.addUnit("tank", false, wc.base.x, wc.base.z, true);
  assert.ok(wc.areUnitsAllied(playerTank, vessel));
  const demote = (engine, index) => {
    assert.ok(engine.proposeDemoteElevatedCity(index));
    const aid = engine.playerAlliance;
    const vote = engine.activeAllianceVotes.get(aid);
    vote.pending.length = 0;
    vote.votes.player = "demote";
    engine.seedVoteRandom(100000);
    engine.time = vote.deadline;
    engine.resolveAllianceVote(aid);
  };
  demote(wc, city.index);
  assert.ok(city.owned && city.autonomous && !city.uprising);
  wc.simulation(0.05);
  assert.equal(vessel.guardCity, city.index);
  assert.equal(vessel.autonomousHome, city.index);
  assert.equal(vessel.allyTroop, false);
  assert.equal(vessel.alliedReserve, false);
  assert.equal(vessel.allianceOrderLocked, false);
  assert.equal(vessel.allianceOrderId, undefined);
  assert.equal(vessel.hp, hp);
  assert.equal(vessel.ammo, ammo);
  assert.equal(vessel.disabled, disabled);
  assert.equal(!!playerTank.alliedReserve, anotherAlly, "正式同盟仍存在時唯一可用戰車履行最低份額");
  assert.equal(wc.friendlyCount(), anotherAlly ? wc.ALLIED_RESERVE_WEIGHT : 1, "本地港防艦不侵佔總部編制");
  assert.ok(wc.areUnitsAllied(playerTank, vessel));
  assert.ok(wc.battleLogEntries.some(e => JSON.stringify(e).includes("港防艦保留於原港")));
  wc.save();
  const restored = bootRealEngine(campMod.readCampaignFile(JSON.stringify({
    format: "war-clash-campaign", version: 1,
    campaign: JSON.parse(localStorageMock.getItem("warclash-save"))
  })), true).wc;
  restored.simulation(0.05);
  const ships = restored.units.filter(u => !u.dead && u.type === "destroyer" && u.guardCity === city.index);
  assert.equal(ships.length, 1, "讀檔不能複製守艦");
  const [ship] = ships;
  assert.equal(ship.autonomousHome, city.index);
  assert.equal(ship.guardCity, city.index);
  assert.equal(ship.enemy, false);
  assert.equal(ship.hp, hp);
  assert.equal(ship.ammo, ammo);
  assert.equal(ship.disabled, disabled);
  assert.ok(restored.elevateAutonomousCity(city.index));
  assert.equal(ship.autonomousHome, undefined);
  assert.equal(ship.guardCity, city.index);
  assert.equal(ship.enemy, true);
  assert.ok(!ship.dead);
  assert.equal(ship.hp, hp);
}
test("降格港防：有外部盟友仍保留原港守艦、讀檔與再升格不複製", () => verifyAffiliateHarborRetention(true));
test("降格港防：最後一座正式盟城降格不轉投鄰城", () => verifyAffiliateHarborRetention(false));

test("降格港防：抗命時守艦不計入陸上交戰，抗命成功仍屬原盟城", () => {
  const { wc } = bootRealEngine(undefined, true);
  for (const u of wc.units) u.dead = true;
  const [city] = wc.cities;
  Object.assign(city, { owned: true, autonomous: true, abandoned: false, uprising: false });
  assert.ok(wc.elevateAutonomousCity(city.index));
  const { x, z } = city.navalPosition;
  const ship = wc.addUnit("destroyer", true, x, z, true);
  Object.assign(ship, { mode: "guard", guardCity: city.index });
  assert.ok(wc.proposeDemoteElevatedCity(city.index));
  const aid = wc.playerAlliance, vote = wc.activeAllianceVotes.get(aid);
  vote.pending.length = 0;
  vote.votes.player = "demote";
  wc.seedVoteRandom(1);
  wc.time = vote.deadline;
  wc.resolveAllianceVote(aid);
  assert.ok(city.demoteDefiance && city.uprising, "低亂數觸發抗命起義");
  assert.equal(ship.enemy, false);
  assert.equal(ship.mode, "guard");
  assert.equal(ship.x, x);
  assert.equal(ship.z, z);
  // 即使守艦離市中心投影小於 20u，也不能當成進城阻止起義的陸軍。
  Object.assign(ship, { x: city.x, z: city.z });
  const rebel = wc.addUnit("infantry", true, city.x, city.z, true);
  Object.assign(rebel, { mode: "uprising", target: city.index });
  city.uprisingCapture = 29.9;
  wc.updateOccupation(0.2, true);
  assert.equal(city.uprising, false);
  assert.equal(city.owned, false);
  assert.equal(city.elevatedAlly, true);
  assert.equal(ship.guardCity, city.index);
  assert.equal(ship.autonomousHome, undefined);
  assert.equal(ship.enemy, true);
  assert.ok(!ship.dead);
});

test("空軍殘骸物資：敵機陸上掉落一包，只有地面部隊可領，回收不重複", () => {
  const { wc } = bootRealEngine(undefined, true);
  for (const u of wc.units) u.dead = true;
  const { x, z } = wc.base;
  assert.ok(wc.isSolidIslandLand(x, z));
  const plane = wc.addUnit("jet", true, x, z, true);
  plane.flares = 0;
  wc.damageUnit(plane, 1);
  assert.equal(wc.salvageDrops.length, 0, "受傷但尚未被擊毀不能掉落");
  wc.damageUnit(plane, 9999);
  wc.damageUnit(plane, 9999);
  assert.ok(plane.dead);
  assert.equal(wc.salvageDrops.length, 1, "同一架被擊毀的飛機只掉一包");
  const [drop] = wc.salvageDrops;
  assert.deepEqual([drop.x, drop.z, drop.terrain, drop.value, drop.supply], [x, z, "land", 160, 80]);
  assert.deepEqual([drop.mesh.position.x, drop.mesh.position.y, drop.mesh.position.z], [x, 0, z]);
  const m = wc.money, supplies = wc.supplyStock;
  wc.addUnit("attackheli", false, x, z, true);
  const wrongDomain = wc.addUnit("destroyer", false, x, z, true);
  const disabled = wc.addUnit("tank", false, x, z, true);
  disabled.disabled = true;
  const aboard = wc.addUnit("infantry", false, x, z, true);
  aboard.mode = "aboard";
  wc.populateCombatGrids();
  wc.updateSpecialIslandsAndSalvage();
  assert.equal(wc.salvageDrops.length, 1, "飛越、艦艇、失能或在船內的地面部隊不能回收陸上物資");
  wrongDomain.dead = true;
  wc.addUnit("tank", false, x + 3, z, true);
  wc.populateCombatGrids();
  wc.updateSpecialIslandsAndSalvage();
  wc.updateSpecialIslandsAndSalvage();
  assert.equal(wc.salvageDrops.length, 0);
  assert.equal(drop.claimed, true);
  assert.equal(wc.money, m + 160);
  assert.equal(wc.supplyStock, supplies + 80);
});

test("空軍殘骸物資：我方直升機在海上原位掉落，較近的敵艦可搶走", () => {
  const { wc } = bootRealEngine(undefined, true);
  for (const u of wc.units) u.dead = true;
  const city = wc.cities[0];
  const { x, z } = city.navalPosition;
  assert.ok(!wc.isSolidIslandLand(x, z));
  const plane = wc.addUnit("attackheli", false, x, z, true);
  plane.flares = 0;
  wc.damageUnit(plane, 9999);
  assert.ok(plane.dead);
  const [drop] = wc.salvageDrops;
  assert.deepEqual([drop.x, drop.z, drop.terrain, drop.value, drop.supply], [x, z, "sea", 160, 80]);
  const m = wc.money, supplies = wc.supplyStock;
  wc.addUnit("tank", false, x, z, true);
  wc.populateCombatGrids();
  wc.updateSpecialIslandsAndSalvage();
  assert.equal(wc.salvageDrops.length, 1, "地面部隊不能打撈海上物資");
  wc.addUnit("destroyer", false, x + 6, z, true);
  const enemy = wc.addUnit("destroyer", true, x + 1, z, true);
  enemy.guardCity = city.index;
  city.stock = 100;
  wc.populateCombatGrids();
  wc.updateSpecialIslandsAndSalvage();
  assert.equal(wc.salvageDrops.length, 0);
  assert.equal(drop.claimed, true);
  assert.equal(wc.money, m, "敵方先到時不應發放玩家資金");
  assert.equal(wc.supplyStock, supplies);
  assert.equal(city.stock, 180, "回收所得計入敵城庫存");
  assert.ok(wc.battleLogEntries.some(e => JSON.stringify(e).includes("搶先奪走")));
});

test("空軍殘骸物資：海上可由友艦回收，逾期或超量淘汰不能再領", () => {
  const { wc } = bootRealEngine();
  for (const u of wc.units) u.dead = true;
  const { x, z } = wc.cities[0].navalPosition;
  assert.ok(!wc.isSolidIslandLand(x, z));
  const crash = () => {
    const plane = wc.addUnit("jet", true, x, z, true);
    plane.flares = 0;
    wc.damageUnit(plane, 9999);
    return wc.salvageDrops.at(-1);
  };
  const old = crash();
  for (let i = 0; i < 12; i++) crash();
  assert.equal(wc.salvageDrops.length, 12);
  assert.equal(old.claimed, true, "淘汰的包即使仍被獨木舟追蹤也不能領取");
  const expired = [...wc.salvageDrops];
  wc.time += 181;
  wc.populateCombatGrids();
  wc.updateSpecialIslandsAndSalvage();
  assert.equal(wc.salvageDrops.length, 0);
  assert.ok(expired.every(d => d.claimed));
  const fresh = crash(), m = wc.money;
  wc.addUnit("destroyer", false, x + 2, z, true);
  wc.populateCombatGrids();
  wc.updateSpecialIslandsAndSalvage();
  assert.equal(fresh.claimed, true);
  assert.equal(wc.money, m + 160);
});
test("自治城補員直升機保留耐久彈藥，從自己的機場起飛", () => {
  const { wc } = bootRealEngine(undefined, true);
  wc.units.splice(0);
  wc.setDefenseRaids(false);
  const city = wc.cities[0];
  Object.assign(city, { owned: true, autonomous: true, uprising: false, abandoned: false,
    stock: 0, reserveRoster: ["tank", "tank", "tank", ["attackheli", 48, 3]] });
  wc.updateAutonomousSupport();
  const aircraft = wc.units.find(u => u.autonomousHome === city.index && u.type === "attackheli");
  assert.ok(aircraft);
  assert.equal(aircraft.flightState, "takeoff");
  assert.equal(aircraft.airOperation.airport, city.airBase);
  assert.equal(aircraft.x, city.airBase.x);
  assert.equal(aircraft.z, city.airBase.z);
  assert.equal(aircraft.altitude, city.airBase.deckY);
  assert.equal(aircraft.hp, 48);
  assert.equal(aircraft.ammo, 3);
  for (let i = 0; i < 85; i++) wc.simulation(1 / 30);
  assert.equal(aircraft.flightState, "cruise");
  assert.equal(aircraft.altitude, 10);
});

test("AI 航母供同城戰機進場、著艦、跟艦補給與重新起飛", () => {
  const { wc } = bootRealEngine(undefined, true);
  wc.units.splice(0);
  wc.setDefenseRaids(false);
  const city = wc.cities[0];
  const berth = city.navalPosition;
  const ship = wc.addUnit("carrier", true, berth.x, berth.z, true);
  Object.assign(ship, { guardCity: city.index, mode: "guard" });
  const jet = wc.addUnit("jet", true, ship.x + 35, ship.z + 15, true);
  Object.assign(jet, { guardCity: city.index, fuel: 8, ammo: 0 });
  assert.equal(wc.nearestAirBase(jet).ref, ship);
  const stages = new Set();
  let docked = false;
  for (let i = 0; i < 430; i++) {
    if (jet.flightState === "refuel") ship.x += 0.02;
    wc.simulation(1 / 30);
    stages.add(jet.flightState);
    if (jet.flightState === "refuel") {
      docked = true;
      assert.ok(Math.hypot(jet.x - ship.x, jet.z - ship.z) < 0.35);
      assert.equal(jet.altitude, 1.45);
    }
  }
  assert.ok(docked);
  assert.deepEqual([...stages].slice(0, 5), ["approach", "landing", "refuel", "takeoff", "cruise"]);
});


test("舊地圖守艦使用原城專屬泊位補彈，舊南岸存檔錨點會更新", () => {
  const { wc } = bootRealEngine();
  const home = wc.cities.find((city) => Math.hypot(city.x - city.navalPosition.x,
    wc.landingShore(city) + 9 - city.navalPosition.z) > 24);
  assert.ok(home, "需要一座原南岸與專屬泊位分開的城市");
  for (const unit of wc.units) unit.dead = true;
  const { x, z } = home.navalPosition;
  home.stock = 500;
  const ship = wc.addUnit("destroyer", true, x, z, true);
  Object.assign(ship, { mode: "guard", guardCity: home.index, ammo: 2,
    guardAnchor: { home, x: home.x, z: wc.landingShore(home) + 9 } });
  wc.simulation(0.05);
  assert.ok(ship.ammo > 2, "停在自己泊位時可從自己的城補彈");
  assert.ok(home.stock < 500);
  assert.equal(ship.guardAnchor.x, x);
  assert.equal(ship.guardAnchor.z, z);
});


test("陸路避警戒：玩家與 AI 走完城市、軍事據點及接岸點外的同一段路", () => {
  const { wc } = bootRealEngine(undefined, true);
  const start = { x:wc.base.x - 80, z:wc.base.z + 20 };
  const goal = { x:wc.base.x + 95, z:wc.base.z + 20 };
  const isl = wc.cityIsland(wc.base);
  assert.ok(isl && wc.cityIsland(start) === isl && wc.cityIsland(goal) === isl);
  for (const city of wc.cities) city._island = null;
  for (const [idx, x, place] of [[0, wc.base.x - 35, "city"], [1, wc.base.x + 43, "outpost"], [2, goal.x, "target"]]) {
    const city = wc.cities[idx];
    Object.assign(city, { x, z:goal.z, _island:isl, _nearestCityDist:90,
      outpost:place === "outpost", advancedDefense:false, buildingLots:[] });
    city._defHullCache = null;
    city.harborOutpost = { post: { x:x + (idx === 0 ? 17 : -17), z:goal.z + (idx === 0 ? 7 : -7) } };
  }
  for (const enemy of [false, true]) {
    const u = wc.addUnit("tank", enemy, start.x, start.z, true);
    Object.assign(u, { mode:enemy ? "rivalAttack" : "attack", target:2 });
    const point = wc.landAvoidanceWaypoint(u, goal.x, goal.z);
    assert.ok(point && point !== u, "應找到完整繞行路線");
    const { hazards } = u.landAvoidance;
    assert.ok(hazards.some(h => h.kind === "city" && h.x === wc.cities[0].x && h.radius === wc.cityPatrolScanRadius(wc.cities[0])));
    assert.ok(hazards.some(h => h.kind === "outpost" && h.x === wc.cities[1].x && h.radius >= 22));
    assert.equal(hazards.filter(h => h.kind === "shore").length, 2);
    assert.ok(!hazards.some(h => h.x === goal.x && h.z === goal.z), "可進入正式指定城市");
    for (let tick = 0; tick < 750 && Math.hypot(goal.x-u.x,goal.z-u.z) > 1; tick++) {
      const leg = wc.landAvoidanceWaypoint(u, goal.x, goal.z) ?? goal;
      const d = Math.hypot(leg.x-u.x, leg.z-u.z);
      if (d > 0.01) wc.advanceUnit(u, (leg.x-u.x)/d*Math.min(0.8,d), (leg.z-u.z)/d*Math.min(0.8,d));
      wc.time += 0.05;
      for (const h of hazards) assert.ok(Math.hypot(u.x-h.x,u.z-h.z) >= h.radius - 1e-6);
    }
    assert.ok(Math.hypot(goal.x-u.x,goal.z-u.z) <= 1, "雙方應能繞過並抵達，不可卡住");
  }
});

test("陸路避警戒：臨時落點在無關島嶼據點內時停步，正式目標可進出", () => {
  const { wc } = bootRealEngine(undefined, true);
  const post = wc.resourceIslands.find(p => p.landingPosition?.inland && wc.cityIsland(p) === p);
  assert.ok(post);
  post.outpost = true;
  for (const [dx, dz] of [[24,0],[-24,0],[0,24],[0,-24],[18,18]]) {
    const from = { x:post.x + dx, z:post.z + dz };
    if (wc.cityIsland(from) !== post) continue;
    const unit = wc.addUnit("tank", true, from.x, from.z, true);
    unit.mode = "embarking";
    assert.equal(wc.landAvoidanceWaypoint(unit, post.x, post.z), unit, "無關據點的中心不能當成路過航點進入");
    assert.equal(unit.landAvoidance.hazards.some(h => h.kind === "outpost" && h.x === post.x), true);
    wc.advanceUnit(unit, post.x - unit.x, post.z - unit.z);
    assert.equal(unit.x, from.x, "一步很大的移動也不准跨入警戒圈");
    assert.equal(unit.z, from.z);
    unit.resourceTarget = post;
    unit.landAvoidance = null;
    assert.notEqual(wc.landAvoidanceWaypoint(unit, post.x, post.z, null, post), unit,
      "正式指定的據點不可被自己的警戒圈阻擋");
    return;
  }
  assert.fail("必須能在同一座島上選到據點警戒圈外的起點");
});

test("海上避讓：AI 缺彈回自己的泊位，不闖入非任務小島據點", () => {
  const { wc } = bootRealEngine(undefined, true);
  for (const unit of wc.units) unit.dead = true;
  wc.setDefenseRaids(false);
  const depot = wc.cities[0];
  const outpost = wc.resourceIslands.find(i => i.resourceIsland);
  const point = { x:wc.mapBounds.minX + 230, z:wc.mapBounds.minZ + 30 };
  const source = { x:point.x - 55, z:point.z };
  const berth = { x:point.x + 55, z:point.z };
  assert.ok([point,source,berth].every(p => wc.waterRouteClear(p,p)));
  outpost.outpost = true;
  outpost.landingPosition = point;
  Object.assign(depot,{navalPosition:berth,stock:300});
  const ship = wc.addUnit("destroyer", true, source.x, source.z, true);
  Object.assign(ship,{mode:"idle",guardCity:depot.index,ammo:0});
  let clearance = Infinity;
  for (let i = 0; i < 240 && ship.ammo === 0; i++) {
    wc.simulation(.1);
    clearance = Math.min(clearance, Math.hypot(ship.x - point.x,ship.z - point.z));
  }
  assert.ok(clearance >= 18, `補彈航線不能穿過無關據點（最短距離 ${clearance}）`);
  assert.ok(ship.ammo > 0 && Math.hypot(ship.x - berth.x,ship.z - berth.z) <= 5,
    "AI 必須能通過安全路線抵達真正的補彈港");
});

test("舊圖艦艇撤退：無動力時不傳送，恢復後走安全航線回基地碼頭", () => {
  const { wc } = bootRealEngine();
  for (const unit of wc.units) unit.dead = true;
  wc.setDefenseRaids(false);
  // 保留所有城市及港站警戒幾何，只關閉與撤退無關的戰鬥與城防。
  for (const city of wc.cities) {
    Object.assign(city, { owned: true, uprising: false, outpost: false, autonomous: false, fort: 0 });
    for (const facility of city.facilities) facility.hp = 0;
  }
  for (const island of wc.resourceIslands) if (island.inhabitant === "pirate") {
    Object.assign(island, { bribed: true, bribeUntil: wc.time + 300, controller: "ally" });
  }
  wc.pirateBribedByPlayer = true;
  wc.pirateBribeUntil = wc.time + 300;
  const start = { x: 10, z: 215 };
  const ship = wc.addUnit("ship", false, start.x, start.z, true);
  ship.mode = "retreat";
  assert.equal(wc.retreatDestination(ship), wc.ferryDock, "舊泊位落在岸際安全邊界內時要換用基地碼頭");
  const speed = wc.specs.ship.speed;
  try {
    wc.specs.ship.speed = 0;
    for (let i = 0; i < 220; i++) wc.simulation(0.1);
    assert.equal(ship.mode, "retreat");
    assert.ok(Math.hypot(ship.x - start.x, ship.z - start.z) < 3, "滯留時不能跳回基地");
  } finally {
    wc.specs.ship.speed = speed;
  }
  for (let i = 0; i < 1600 && ship.mode === "retreat"; i++) {
    wc.simulation(0.1);
    assert.ok(!wc.isSolidIslandLand(ship.x, ship.z), "航行中不得穿越陸地");
  }
  assert.ok(!ship.dead, "受測艦未遭敵軍擊沉");
  assert.equal(ship.mode, "idle", `座標 ${ship.x.toFixed(2)}, ${ship.z.toFixed(2)}；航點 ${ship.navalRoute?.step}`);
  assert.ok(Math.hypot(ship.x - wc.ferryDock.x, ship.z - wc.ferryDock.z) < 6, "恢復航行後回到實際泊位");
});

test("取消外島接運：未登船陸軍留在外島，備份重讀後不能列為損失", () => {
  for (const [boarded, sunk] of [[0, false], [1, false], [1, true]]) {
    let ctx = bootRealEngine();
    let {wc, mockDoc, localStorageMock} = ctx;
    const targetIndex = 19;
    const dock = wc.ferryDock;
    const city = wc.cities[targetIndex];
    for (const u of wc.units) u.dead = true;
    const ship = wc.addUnit("landing", false, dock.x, dock.z, true);
    const cargo = Array.from({length:2}, (_, i) => Object.assign(
      wc.addUnit("tank", false, city.x + i, city.z, true),
      { ferry: ship, mode: i < boarded ? "aboard" : "embarking" }));
    Object.assign(ship, {mode:"ferry", ferryStage:"pickup", ferryDestination:targetIndex, ferryManifestSize:2});
    wc.selectCity(targetIndex);
    mockDoc.getElementById("retreatfront").click();
    assert.equal(ship.ferryStage, "returnDock");
    assert.match(mockDoc.getElementById("attackhint").textContent, new RegExp(`已登船 ${boarded}/2 支 · ${2 - boarded} 支留在外島`));
    assert.equal(cargo.filter(u => !u.ferry && !u.dead).length, 2 - boarded);
    wc.save();
    const saved = JSON.parse(localStorageMock.getItem("warclash-save"));
    ctx = bootRealEngine(campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:saved})));
    ({wc, mockDoc} = ctx);
    const reopened = wc.units.find(u => u.ferryStage === "returnDock");
    assert.ok(reopened, "取消後的返航要能繼續");
    if (sunk) reopened.dead = true;
    wc.time += 0.25;
    wc.updateFerries(0.25);
    assert.equal(reopened.ferryStage, undefined);
    assert.equal(wc.units.filter(u => u.type === "tank" && !u.enemy && !u.dead && wc.cityIsland(u) === wc.cityIsland(wc.cities[targetIndex])).length, 2 - boarded);
    wc.selectCity(targetIndex);
    const status = mockDoc.getElementById("attackhint").textContent;
    if (sunk) assert.match(status, /隨艦損失 1 支/);
    else assert.doesNotMatch(status, /損失|無部隊可繼續航行/);
    assert.match(status, new RegExp((2 - boarded) + " 支未登船，留在外島"));
    if (boarded && !sunk) assert.match(status, /1 支已安全卸載/);
  }
});

test("擱淺艦艇的航線只有能抵達目的地時才回報成功", () => {
  const { wc } = bootRealEngine(undefined, true);
  const grounded = wc.cities[0];
  assert.equal(wc.waterRouteClear(grounded, grounded), false);
  assert.equal(wc.navalRoute(grounded, grounded).length, 0);

  const berth = wc.ferryDock;
  assert.equal(wc.waterRouteClear(berth, berth), true);
  const route = wc.navalRoute(grounded, berth);
  assert.ok(route.length >= 2);
  assert.equal(route.at(-1), berth);
  for (let index = 1; index < route.length; index++) {
    assert.equal(wc.waterRouteClear(route[index - 1], route[index]), true);
  }
});

test("合法的大型訓練佇列經戰役備份重讀後不被截斷", () => {
  const { wc, localStorageMock } = bootRealEngine(undefined, true);
  wc.save();
  const campaign = JSON.parse(localStorageMock.getItem("warclash-save"));
  campaign.training = Array.from({ length: 128 }, () => ({
    type: "tank", remaining: 4, facility: "factory",
  }));
  const backup = campMod.readCampaignFile(JSON.stringify({
    format: "war-clash-campaign", version: 1, campaign,
  }));
  const restored = bootRealEngine(backup, true);
  restored.wc.save();
  const savedAgain = JSON.parse(restored.localStorageMock.getItem("warclash-save"));
  assert.deepEqual(savedAgain.training, campaign.training);
});

test("一般海運回報不會被同目的地的救援或共管航次取代", () => {
  const { wc } = bootRealEngine(undefined, true);
  const { x, z } = wc.ferryDock;
  const mission = { ferryStage: "crossing", ferryDestination: 19 };
  Object.assign(wc.addUnit("landing", false, x, z, true), mission, { recoveryMission: true });
  Object.assign(wc.addUnit("landing", false, x, z, true), mission, { ferryJointOrderId: 0 });
  assert.equal(wc.playerVoyageStatus(19), "");
  const ferry = Object.assign(wc.addUnit("landing", false, x, z, true), mission, { ferryManifestSize: 2 });
  Object.assign(wc.addUnit("tank", false, x, z, true), { ferry, mode: "aboard" });
  assert.match(wc.playerVoyageStatus(19), /海上航行 · 已登船 1\/2 支/);
});

test("登船期間艦艇沉沒，已登船的陸軍安全回到原港陸地", () => {
  const { wc } = bootRealEngine(undefined, true);
  const dock = wc.ferryDock;
  const ship = Object.assign(wc.addUnit("landing", false, dock.x, dock.z, true), {
    ferryStage: "boarding", ferryDestination: 19, ferryManifestSize: 2, dead: true,
  });
  const aboard = Object.assign(wc.addUnit("tank", false, dock.x, dock.z, true), {
    ferry: ship, mode: "aboard",
  });
  const ashore = Object.assign(wc.addUnit("tank", false, dock.inland.x, dock.inland.z, true), {
    ferry: ship, mode: "embarking",
  });
  wc.updateFerries(0.25);
  assert.ok(!aboard.dead);
  assert.equal(aboard.ferry, null);
  assert.equal(aboard.x, dock.inland.x);
  assert.equal(aboard.z, dock.inland.z);
  assert.equal(wc.isSolidIslandLand(aboard.x, aboard.z), true);
  assert.equal(ashore.ferry, null);
  assert.match(wc.playerVoyageStatus(19), /1 支未登船、1 支已安全離船/);
});

test("部隊更換陣營模型後，批次渲染使用新模型的零件", () => {
  const { wc } = bootRealEngine();
  const unit = wc.addUnit("tank", false, wc.base.x, wc.base.z, true);
  wc.batchUnitModel(unit, false);
  const oldParts = unit.meshParts;
  assert.ok(oldParts.length > 0);
  unit.mesh = modelsMod.createMilitaryModel("tank", 2);
  wc.batchUnitModel(unit, false);
  assert.notEqual(unit.meshParts, oldParts);
  assert.ok(unit.meshParts.length > 0);
  assert.ok(unit.meshParts.every((part) => part.parent === unit.mesh && part.visible));
  wc.batchUnitModel(unit, true);
  const beforePitch = unit.meshParts[0].matrixWorld.clone();
  unit.mesh.rotation.x = 0.25;
  wc.batchUnitModel(unit, true);
  assert.ok(!unit.meshParts[0].matrixWorld.equals(beforePitch));
});

test("救援運輸艦失能時保留已登船載具，修復後可繼續卸載", () => {
  const { wc } = bootRealEngine(undefined, true);
  const dock = wc.ferryDock;
  const ship = Object.assign(wc.addUnit("landing", false, dock.x, dock.z, true), {
    mode: "disabled", disabled: true, ferryStage: "rescueReturn",
    ferryDestination: 19, recoveryMission: true,
  });
  const truck = Object.assign(wc.addUnit("recovery", false, dock.x, dock.z, true), {
    ferry: ship, mode: "aboard", recoveryTransport: true,
  });
  const victim = Object.assign(wc.addUnit("tank", false, dock.x, dock.z, true), {
    ferry: ship, mode: "aboard", disabled: true, recoveryTransport: true,
  });
  Object.assign(ship, { rescueTruck: truck, rescueVictim: victim });
  wc.updateFerries(0.25);
  assert.equal(ship.ferryStage, "rescueReturn");
  assert.equal(truck.ferry, ship);
  assert.equal(victim.ferry, ship);
  assert.ok(!truck.dead && !victim.dead);

  Object.assign(ship, { disabled: false, mode: "ferry" });
  wc.updateFerries(0.25);
  assert.equal(ship.ferryStage, undefined);
  assert.equal(truck.tow, victim);
  assert.equal(victim.ferry, null);
  assert.equal(victim.x, dock.inland.x);
  assert.equal(victim.z, dock.inland.z);
});

test("救援艦於外島登船時下令全軍撤退，已登船的車輛可以安全離船", () => {
  const { wc, mockDoc } = bootRealEngine(undefined, true);
  const target = wc.cities[19];
  const dock = target.landingPosition;
  const ship = Object.assign(wc.addUnit("landing", false, dock.x, dock.z, true), {
    mode: "ferry", ferryStage: "rescueBoarding", ferryDestination: 19, recoveryMission: true,
  });
  const truck = Object.assign(wc.addUnit("recovery", false, dock.x, dock.z, true), {
    ferry: ship, mode: "aboard", recoveryTransport: true,
  });
  const victim = Object.assign(wc.addUnit("tank", false, dock.inland.x, dock.inland.z, true), {
    ferry: ship, mode: "embarking", disabled: true, recoveryTransport: true,
  });
  Object.assign(ship, { rescueTruck: truck, rescueVictim: victim });
  mockDoc.getElementById("retreat").click();
  assert.equal(ship.ferryStage, undefined);
  assert.ok(!truck.dead && !victim.dead);
  assert.equal(truck.ferry, null);
  assert.equal(truck.x, dock.inland.x);
  assert.equal(truck.z, dock.inland.z);
  assert.equal(victim.ferry, null);
});

test("勝利後升格城市會恢復正常戰役規則，目標欄不會指示攻擊盟城", () => {
  const { wc, mockDoc } = bootRealEngine(undefined, true);
  for (const unit of wc.units) unit.dead = true;
  for (const city of wc.cities) city.owned = city.index !== 1;

  wc.capture(wc.cities[1]);
  assert.equal(wc.won, true);
  const ally = wc.cities[0];
  ally.autonomous = true;
  assert.equal(wc.elevateAutonomousCity(ally.index), true);
  assert.equal(wc.won, false);
  assert.doesNotMatch(mockDoc.getElementById("objective").textContent, /偵查並佔領/);

  const enemy = wc.cities[2];
  enemy.owned = false;
  wc.updateUI();
  assert.equal(mockDoc.getElementById("objective").textContent, "目標：偵查並佔領" + enemy.name);
});

test("玩家撤出 B 城時，C 城跨海援軍未抵碼頭不可瞬移登船", () => {
  const {wc,mockDoc} = bootRealEngine(undefined,true);
  const B = wc.cities.find(c => !c.owned && c.landingPosition && c.island === wc.cities[0].island) ?? wc.cities[0];
  const C = wc.cities.find(c => !c.owned && c.landingPosition && wc.cityIsland(c) !== wc.cityIsland(B));
  assert.ok(C);
  for (const u of wc.units) u.dead=true;
  Object.assign(B,{owned:false,allianceId:C.index});
  Object.assign(C,{owned:false,allianceId:C.index});
  const d=B.landingPosition, inland=d.inland;
  const points = [[18,0],[-18,0],[0,18],[0,-18],[14,14],[-14,14]].map(([x,z])=>({x:inland.x+x,z:inland.z+z}));
  const pos=points.find(p=>{if(wc.cityIsland(p)!==wc.cityIsland(inland))return false;
    const provisional={...p,type:"tank",enemy:true,mode:"embarking",guardCity:C.index};
    return !wc.landAvoidanceWaypoint(provisional,inland.x,inland.z,null,inland);
  });
  assert.ok(pos,"找到從陸上到碼頭至少相隔 18 格的接運測試位置");
  const attacker=wc.addUnit("tank",false,B.x+12,B.z,true);
  Object.assign(attacker,{target:B.index,mode:"attack"});
  const reinforcement=wc.addUnit("tank",true,pos.x,pos.z,true);
  Object.assign(reinforcement,{mode:"alliedSupport",target:B.index,guardCity:C.index});
  const ferry=wc.addUnit("landing",true,d.x,d.z,true);
  Object.assign(ferry,{mode:"ferry",ferryStage:"aidStandby",ferryDestination:B.index,guardCity:C.index});
  mockDoc.getElementById("retreat").click();
  wc.updateFerries(1/30);
  assert.equal(reinforcement.mode,"embarking","玩家撤退後 C 城援軍必須到 B 城的碼頭登船");
  assert.equal(ferry.ferryStage,"pickup");
  const start={x:reinforcement.x,z:reinforcement.z};
  const speed=wc.specs.tank.speed;
  wc.specs.tank.speed=0;
  try {
    reinforcement.progressWatch={mode:"embarking",goal:inland,time:wc.time,distance:Math.hypot(start.x-inland.x,start.z-inland.z)};
    wc.time+=13;
    wc.updateFerries(1/30);
    assert.equal(reinforcement.mode,"embarking","不是玩家的部隊也不可用逾時直接登船");
    assert.ok(Math.hypot(reinforcement.x-start.x,reinforcement.z-start.z)<0.1);
    wc.time+=24;
    wc.updateFerries(1/30);
    assert.equal(reinforcement.ferry,null);
    assert.equal(reinforcement.mode,"alliedDefenseHold","到不了碼頭時援軍留在原島待接運");
    assert.ok(Math.hypot(reinforcement.x-start.x,reinforcement.z-start.z)<0.1);
    assert.ok(!reinforcement.dead);
  } finally {
    wc.specs.tank.speed=speed;
  }
});

test("關閉自動整軍，既有裝甲救援車有船仍會自動跨海接運", () => {
  const {wc}=bootRealEngine(undefined,true);
  const home=wc.cityIsland(wc.base);
  const target=wc.cities.find(c=>wc.cityIsland(c)!==home && c.landingPosition?.inland);
  assert.ok(target);
  for(const u of wc.units)u.dead=true;
  wc.setAutoMuster(false);
  const r=wc.addUnit("recovery",false,wc.ferryDock.inland.x,wc.ferryDock.inland.z,true);
  const ship=wc.addUnit("landing",false,wc.ferryDock.x,wc.ferryDock.z,true);
  const p=target.landingPosition.inland;
  const victim=wc.addUnit("heavy",false,p.x,p.z,true);
  Object.assign(victim,{disabled:true,mode:"disabled",hp:1,target:target.index});
  wc.simulation(1/30);
  assert.equal(ship.recoveryMission,true,"已造好的船和拖車，不依賴自動生產開關");
  assert.equal(ship.rescueTruck,r);
  assert.equal(ship.rescueVictim,victim);
  assert.equal(r.recoveryTransport,true);
  assert.equal(victim.disabled,true,"出發階段不能直接復活或搬移傷車");
  assert.ok(Math.hypot(victim.x-p.x,victim.z-p.z)<.1);
});

test("裝甲救援車可從玩家已佔領外島的港口出勤，不用瞬移回總部", () => {
  const {wc,localStorageMock}=bootRealEngine(undefined,true);
  const homeIsland=wc.cityIsland(wc.base);
  const station=wc.cities.find(c=>wc.cityIsland(c)!==homeIsland&&c.landingPosition?.inland);
  const casualtyCity=wc.cities.find(c=>wc.cityIsland(c)===homeIsland&&c.landingPosition?.inland);
  assert.ok(station && casualtyCity);
  for(const u of wc.units)u.dead=true;
  station.owned=true;station.uprising=false;station.abandoned=false;
  wc.setAutoMuster(false);
  const dock=station.landingPosition;
  const r=wc.addUnit("recovery",false,dock.inland.x,dock.inland.z,true);
  const ship=wc.addUnit("landing",false,dock.x,dock.z,true);
  const p=casualtyCity.landingPosition.inland;
  const victim=wc.addUnit("tank",false,p.x,p.z,true);
  Object.assign(victim,{disabled:true,mode:"disabled",hp:1});
  const before={x:r.x,z:r.z};
  wc.simulation(1/30);
  assert.equal(ship.recoveryMission,true);
  assert.equal(ship.ferryOriginCity,station.index);
  assert.equal(ship.rescueTruck,r);
  assert.equal(ship.rescueVictim,victim);
  assert.ok(Math.hypot(r.x-before.x,r.z-before.z)<.2);
  wc.updateFerries(1/30);
  assert.equal(ship.ferryStage,"rescueToIsland");
  assert.equal(r.mode,"aboard");
  wc.save();
  const saved=campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,
    campaign:JSON.parse(localStorageMock.getItem("warclash-save"))}));
  assert.ok(saved.units.some(u=>u.type==="landing"&&u.recoveryMission&&u.ferryOriginCity===station.index));
});

test("盟軍佔領 A 城後不會脫盟；沒有維修中心也會動員拖救仍在原地的玩家戰車", () => {
  let {wc, localStorageMock} = bootRealEngine(undefined, true);
  const land = wc.cityIsland(wc.base);
  const sites = wc.cities.filter((c) => c.index > 0 && !c.owned && wc.cityIsland(c) === land);
  const [origin, target] = sites;
  for (const u of wc.units) u.dead = true;
  assert.ok(wc.joinPlayerAlliance(origin));
  const id = wc.playerAlliance;
  assert.notEqual(origin.index, id, "覆蓋唯一 AI 盟友與聯盟編號不相同的情境");
  for (const c of [origin,target]) {
    c.facilities = [];
    c.stock = 600;
  }
  const armor = wc.addUnit("tank", false, target.x + 7, target.z + 4, true);
  Object.assign(armor,{disabled:true, hp:1, mode:"disabled", target:target.index});
  const occupier = wc.addUnit("tank", true, target.x, target.z, true);
  occupier.guardCity = origin.index;
  wc.occupyForCity(target.index, occupier);
  assert.equal(target.allianceId, id);
  assert.ok(wc.activePlayerAlly(target), "盟軍拿下 A 城仍是我方盟城");
  wc.time += 5;
  wc.updateReserveGarrisons();
  assert.ok(target.facilities.some((f) => f.type==="repair" && f.hp>0));
  assert.ok(wc.units.some((u) => u.type==="recovery" && u.enemy && u.guardCity===target.index));
  assert.equal(target.stock,600,"每城的首次救援站及配置車是基本設備，不扣調度庫存");
  wc.simulation(1/30);
  assert.ok(armor.beingTowed || !armor.disabled, "不是只顯示通知，已有實體拖車接單");
  for(let i=0;i<900 && armor.disabled;i++) wc.simulation(1/30);
  assert.equal(armor.disabled,false);
  assert.equal(armor.enemy,false);
  assert.equal(armor.mode,"repair");
  assert.equal(armor.alliedRepairCity,target.index);
  for(let i=0;i<90;i++) wc.simulation(1/30);
  assert.ok(armor.hp > armor.max*.12, "在盟城維修點繼續維修，不要求跑回遠處玩家基地");
  wc.save();
  const loaded = campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,
    campaign:JSON.parse(localStorageMock.getItem("warclash-save"))}));
  assert.ok(loaded.units.some((u)=>u.type==="tank" && !u.enemy && u.alliedRepairCity===target.index));
});

test("交戰期間同島盟城派車救援，但不會替無盟約的城市拖救", () => {
  const {wc}=bootRealEngine(undefined,true);
  const land=wc.cityIsland(wc.base);
  const [ally, enemy, neutral]=wc.cities.filter(c=>!c.owned && wc.cityIsland(c)===land);
  for (const u of wc.units) u.dead=true;
  assert.ok(wc.joinPlayerAlliance(ally));
  for (const c of [ally,neutral]) {
    c.facilities=[];
    c.stock=600;
    assert.ok(wc.addCityFacility(c,"repair"));
  }
  const disabled=wc.addUnit("tank",false,ally.x+24,ally.z+6,true);
  Object.assign(disabled,{target:enemy.index,disabled:true,mode:"disabled",hp:1});
  wc.time+=5;
  wc.updateReserveGarrisons();
  const truck=wc.units.find(u=>u.type==="recovery" && u.enemy && u.guardCity===ally.index);
  assert.ok(truck,"不必等目標城被佔領，同島後方正式盟城就應動員拖車");
  const neutralRescue=wc.units.find(u=>u.type==="recovery" && u.enemy && u.guardCity===neutral.index);
  assert.ok(neutralRescue,"無盟約城市也有自家的基本救援車");
  wc.simulation(1/30);
  assert.ok(truck.tow===disabled);
  assert.ok(neutralRescue.tow!==disabled,"派車權限不是全圖所有陣營共享");
});

test("拖救車失能會放開拖車，另一輛救援車可以接手", () => {
  const { wc } = bootRealEngine(undefined, true);
  const { x, z } = wc.base;
  const truck = wc.addUnit("recovery", false, x, z, true);
  const victim = Object.assign(wc.addUnit("tank", false, x + 8, z, true), {
    hp: 1, mode: "disabled", disabled: true, beingTowed: true, towing: true,
  });
  truck.tow = victim;
  wc.seedVoteRandom(1);
  wc.damageUnit(truck, 100000);
  assert.equal(truck.disabled, true);
  assert.ok(truck.tow === null, "失能拖車應釋放原本的載具");
  assert.equal(victim.beingTowed, false);
  assert.equal(victim.towing, false);

  const replacement = wc.addUnit("recovery", false, victim.x + 1, victim.z, true);
  wc.simulation(1 / 30);
  assert.ok(replacement.tow === victim, "替補拖車應接手原本的載具");
});

test("防空飛彈不會借用敵方雷達延伸射程", () => {
  const { wc } = bootRealEngine(undefined, true);
  const { x, z } = wc.base;
  for (const unit of wc.units) unit.dead = true;
  const battery = wc.addBuilding("missile", x, z);
  const radar = wc.addBuilding("radar", x - 4, z);
  radar.cityIndex = 0;
  assert.equal(wc.cities[radar.cityIndex].owned, false);
  const intruder = wc.addUnit("tank", true, x + 25, z, true);
  const initialAmmo = battery.ammo;
  wc.simulation(1 / 30);
  assert.equal(battery.ammo, initialAmmo, "敵方雷達不得提供我方射程加成");

  radar.cityIndex = undefined;
  wc.simulation(1 / 30);
  assert.equal(battery.ammo, initialAmmo - 1, "啟用我方雷達後，飛彈應能攻擊延伸射程內的目標");
  assert.ok(!intruder.dead);
});

test("壓制命令會優先攻擊射程內的工事，即使附近有守軍", () => {
  const { wc } = bootRealEngine(undefined, true);
  for (const unit of wc.units) unit.dead = true;
  const target = wc.cities[0];
  Object.assign(target, { scouted: true, fort: 80, maxfort: 80, reserveRoster: [] });
  const tank = wc.addUnit("tank", false, target.x - 45, target.z, true);
  const launcher = wc.addUnit("longmissile", false, target.x - 45, target.z, true);
  const defender = Object.assign(wc.addUnit("tank", true, target.x - 40, target.z, true), {
    mode: "guard", guardCity: target.index, cooldown: 1000,
  });
  assert.equal(wc.order("suppress", target.index, 1), true);
  assert.equal(launcher.mode, "suppress", "壓制優先派出射程較長的部隊");
  assert.notEqual(tank.mode, "suppress");
  tank.dead = true;
  launcher.formation = null;
  launcher.rally = false;
  const ammo = launcher.ammo;
  for (let frame = 0; frame < 60; frame++) wc.simulation(1 / 30);
  assert.ok(launcher.ammo < ammo, "長程部隊應已開火");
  assert.equal(target.fort, 0, "下達壓制時，守軍不能吸走射向工事的火力");
  assert.equal(defender.hp, defender.max);
});

test("工事尚未進入射程時，壓制部隊與守軍交火仍繼續推進", () => {
  const { wc } = bootRealEngine(undefined, true);
  for (const unit of wc.units) unit.dead = true;
  const target = wc.cities[0];
  Object.assign(target, { scouted: true, fort: 80, maxfort: 80, reserveRoster: [] });
  const distance = Math.hypot(wc.base.x - target.x, wc.base.z - target.z);
  const dx = (wc.base.x - target.x) / distance, dz = (wc.base.z - target.z) / distance;
  const launcher = wc.addUnit("longmissile", false, target.x + dx * 100, target.z + dz * 100, true);
  Object.assign(launcher, { mode: "suppress", target: target.index });
  const defender = wc.addUnit("heavy", true, target.x + dx * 71, target.z + dz * 71, true);
  Object.assign(defender, { mode: "guard", guardCity: target.index, cooldown: 1000, hp: 10000, max: 10000 });
  for (let frame = 0; frame < 120; frame++) wc.simulation(1 / 30);
  assert.ok(Math.hypot(launcher.x - target.x, launcher.z - target.z) < 99,
    "進入守軍射程不應讓整個壓制命令停在工事射程外");
  for (let frame = 0; frame < 150 && target.fort > 0; frame++) wc.simulation(1 / 30);
  assert.equal(target.fort, 0);
});

test("全軍撤退時部隊會邊還擊邊撤離，不會原地打光彈藥", () => {
  const { wc, mockDoc } = bootRealEngine(undefined, true);
  for (const unit of wc.units) unit.dead = true;
  const city = wc.cities[0];
  const distance = Math.hypot(wc.base.x - city.x, wc.base.z - city.z);
  const dx = (wc.base.x - city.x) / distance, dz = (wc.base.z - city.z) / distance;
  const launcher = wc.addUnit("longmissile", false, city.x + dx * 49, city.z + dz * 49, true);
  const defender = wc.addUnit("heavy", true, city.x + dx * 40, city.z + dz * 40, true);
  Object.assign(defender, { mode: "guard", guardCity: city.index, cooldown: 1000, hp: 10000, max: 10000 });
  const distanceToBase = () => Math.hypot(wc.base.x - launcher.x, wc.base.z - launcher.z);
  const start = distanceToBase(), ammo = launcher.ammo;
  mockDoc.getElementById("retreat").click();
  for (let frame = 0; frame < 120; frame++) wc.simulation(1 / 30);
  assert.ok(distanceToBase() < start - 1, "有敵人在射程內時也必須向基地撤離");
  assert.ok(launcher.ammo < ammo, "撤離途中仍可以還擊");
});

test("指定攻城途中不因鄰城守軍貼近而停下，受擊可邊行軍邊還擊", () => {
  const { wc } = bootRealEngine(undefined, true);
  for (const u of wc.units) u.dead = true;
  const target = wc.cities.find((city) => city.name === "灰石鎮");
  const other = wc.cities.find((city) => city.name === "紅河鎮");
  assert.ok(target && other);
  for (const mode of ["attack", "suppress"]) {
    const d = Math.hypot(target.x - other.x, target.z - other.z);
    const dx = (target.x - other.x) / d, dz = (target.z - other.z) / d;
    const unit = wc.addUnit("tank", false, other.x + dx * 15, other.z + dz * 15, true);
    const guard = wc.addUnit("tank", true, unit.x - dx * 9, unit.z - dz * 9, true);
    Object.assign(unit, { mode, target:target.index, rally:false, offsetX:0, offsetZ:0 });
    Object.assign(guard, { mode:"guard", guardCity:other.index, cooldown:1000, hp:10000, max:10000 });
    assert.equal(wc.cityIsland(unit), wc.cityIsland(target));
    const x = unit.x, z = unit.z, ammo = unit.ammo;
    wc.simulation(1/30);
    assert.ok(unit.localEngagement === null, "鄰城守軍未開火，不能吸走指定命令");
    assert.equal(unit.ammo, ammo);
    assert.ok(Math.hypot(unit.x-x, unit.z-z)>0, "部隊應沿真實路徑繼續前進");
    wc.damageUnit(unit, 1, guard);
    unit.cooldown = 0;
    const bx = unit.x, bz = unit.z;
    wc.simulation(1/30);
    assert.ok(unit.localEngagement === guard, "遭鄰城守軍擊中時仍可還擊");
    assert.equal(unit.ammo, ammo-1);
    assert.ok(Math.hypot(unit.x-bx, unit.z-bz)>0, "還擊不應中斷行軍");
    assert.equal(unit.target,target.index);
    unit.dead = guard.dead = true;
  }
});

test("指定目標城的守軍可接戰，原地待命仍維持自衛", () => {
  const { wc } = bootRealEngine(undefined, true);
  for (const u of wc.units) u.dead = true;
  const target = wc.cities.find((city) => city.name === "灰石鎮");
  const defender = wc.addUnit("tank", true, target.x - 12, target.z, true);
  const unit = wc.addUnit("tank", false, target.x - 20, target.z, true);
  Object.assign(defender, {mode:"guard",guardCity:target.index,cooldown:1000});
  Object.assign(unit, {mode:"attack",target:target.index,rally:false});
  wc.simulation(1/30);
  assert.ok(unit.localEngagement === defender,"指定城市的守軍仍是正當交戰對象");
  Object.assign(unit,{mode:"idle",target:null,cooldown:0});
  wc.simulation(1/30);
  assert.ok(unit.localEngagement === defender,"無攻城命令時保留原本的接戰");
});

test("AI 的指定攻城行軍也不會主動停下打另一座玩家城市的守軍", () => {
  const { wc } = bootRealEngine(undefined, true);
  for (const u of wc.units) u.dead = true;
  const target = wc.cities.find((city) => city.name === "灰石鎮");
  const other = wc.cities.find((city) => city.name === "紅河鎮");
  const source = wc.cities.find((city) => city !== target && city !== other && wc.cityIsland(city) === wc.cityIsland(target));
  assert.ok(source);
  target.owned = other.owned = true;
  const d = Math.hypot(target.x - other.x, target.z - other.z);
  const dx = (target.x - other.x) / d, dz = (target.z - other.z) / d;
  const traveler = wc.addUnit("tank", true, other.x + dx * 15, other.z + dz * 15, true);
  const guard = wc.addUnit("tank", false, traveler.x-dx*9, traveler.z-dz*9, true);
  Object.assign(traveler, { mode:"rivalAttack", guardCity:source.index, target:target.index, offsetX:0, offsetZ:0 });
  Object.assign(guard, { mode:"guard", guardCity:other.index, cooldown:1000 });
  wc.time = 50;
  wc.setDefenseRaids(true);
  wc.rivalMissions.set(source.index,{...makeRivalMission(source.index,target.index),playerTarget:true});
  const start = { x:traveler.x, z:traveler.z, ammo:traveler.ammo };
  wc.simulation(1/30);
  assert.equal(traveler.ammo, start.ammo, "AI 也不應主動攻擊無關城市的守軍");
  assert.ok(Math.hypot(traveler.x-start.x, traveler.z-start.z)>0);
  assert.equal(traveler.target,target.index);
  wc.damageUnit(traveler, 1, guard);
  traveler.cooldown = 0;
  const { x, z } = traveler;
  wc.simulation(1/30);
  assert.equal(traveler.ammo, start.ammo-1, "AI 直接受擊也能邊移動邊還擊");
  assert.ok(Math.hypot(traveler.x-x, traveler.z-z)>0);
});

test("目標城的盟軍增援不是路過守軍，部隊能改打真正參戰的對象", () => {
  const { wc } = bootRealEngine(undefined, true);
  for (const unit of wc.units) unit.dead = true;
  const target = wc.cities.find((city) => city.name === "灰石鎮");
  const origin = wc.cities.find((city) => city.name === "紅河鎮");
  target.allianceId = origin.allianceId = 400;
  const attacker = wc.addUnit("tank", false, target.x - 27, target.z, true);
  const relief = wc.addUnit("tank", true, target.x - 19, target.z, true);
  Object.assign(attacker, { mode:"attack", target:target.index, rally:false, cooldown:0 });
  Object.assign(relief, { mode:"alliedSupport", target:target.index, guardCity:origin.index, cooldown:1000 });
  const ammo=attacker.ammo;
  wc.simulation(1/30);
  assert.ok(attacker.localEngagement === relief,
    "援軍駐地雖不同，但正在支援目標城，應能立刻接戰");
  assert.equal(attacker.ammo,ammo-1);
  assert.equal(attacker.target,target.index,"當下改打援軍不應清掉正式目的地");
});

test("先遣隊排隊後顯示缺兵工廠或補給站，設施就緒才完成部署", () => {
  const { wc, mockDoc } = bootRealEngine(undefined,true);
  wc.setAutoMuster(false);
  const { x,z } = wc.base;
  wc.addBuilding("camp",x+12,z+5);
  const info=mockDoc.getElementById("traininginfo");
  mockDoc.getElementById("quickarmy").click();
  assert.match(info.textContent,/訓練 4.*暫停：需要兵工廠/);
  const present = new Set(wc.units);
  const deployed = [];
  const simulate = (steps) => {
    for (let i = 0; i < steps; i++) {
      wc.simulation(0.5);
      for (const unit of wc.units) {
        if (unit.enemy || unit.allyTroop || unit.autonomousHome != null || present.has(unit)) continue;
        present.add(unit);
        deployed.push(unit.type);
      }
    }
  };
  simulate(40);
  assert.deepEqual(deployed, [], "沒有兵工廠時不能出廠");
  wc.addBuilding("power",x+22,z-5);
  wc.addBuilding("factory",x-15,z+8);
  simulate(86);
  wc.updateUI();
  assert.match(info.textContent,/訓練 1.*暫停：需要前線補給站/);
  assert.deepEqual([...deployed].sort(), ["apc", "tank", "tank"]);
  wc.addBuilding("supply",x+4,z-16);
  simulate(30);
  wc.updateUI();
  assert.equal(info.hidden,true,info.textContent);
  assert.deepEqual([...deployed].sort(), ["apc", "tank", "tank", "truck"]);
});

test("前線裝甲救援：失能車沒有攻城目標時仍能進入事發警戒區，拖回後連續接救第二輛", () => {
  const { wc } = bootRealEngine(undefined,true);
  for (const u of wc.units) u.dead=true;
  wc.setAutoMuster(false);
  const site=wc.cities.find(c=>c.name==="灰石鎮");
  const land=wc.cityIsland(site);
  const radius=wc.cityPatrolScanRadius(site);
  const scene=[...Array(24).keys()].map(i=>{
    const dx=Math.cos(i*Math.PI/12),dz=Math.sin(i*Math.PI/12);
    return { start:{x:site.x+dx*(radius+14),z:site.z+dz*(radius+14)},
      victim:{x:site.x+dx*(radius-6),z:site.z+dz*(radius-6)}, dx,dz };
  }).find(({start,victim})=>wc.cityIsland(start)===land&&wc.cityIsland(victim)===land&&
    wc.cities.every(c=>c===site || !c._island || c._island!==land ||
      Math.hypot(c.x-start.x,c.z-start.z)>wc.cityPatrolScanRadius(c)+3 &&
      Math.hypot(c.x-victim.x,c.z-victim.z)>wc.cityPatrolScanRadius(c)+3));
  assert.ok(scene);
  const {start,victim:point,dx,dz}=scene;
  const garage=wc.addBuilding("repair",start.x+dx*4,start.z+dz*4);
  assert.ok(garage);
  const truck=wc.addUnit("recovery",false,start.x,start.z,true);
  const victims=[0,1].map(i=>Object.assign(wc.addUnit("tank",false,point.x-i*dx*3,point.z-i*dz*3,true),
    {mode:"disabled",target:null,resumeTarget:null,disabled:true,hp:1}));
  const shortest=Math.hypot(truck.x-victims[0].x,truck.z-victims[0].z);
  for(let i=0;i<330 && !victims[0].towing;i++)wc.simulation(.10);
  assert.ok(victims[0].towing || !victims[0].disabled,
    `拖救車不能停在事故區外；原距離 ${shortest.toFixed(1)}，現距離 ${Math.hypot(truck.x-point.x,truck.z-point.z).toFixed(1)}`);
  for(let i=0;i<350 && victims.some(u=>u.disabled);i++)wc.simulation(.10);
  assert.ok(victims.every(u=>!u.disabled),"同一台拖救車應完成兩次實際拖回，第二台不能永遠等候");
  assert.ok(victims.every(u=>Math.hypot(u.x-garage.x,u.z-garage.z)<8));
});

test("前線裝甲救援：重傷載具在外島找不到自己的維修點時會求拖救，不會停在自動送修狀態", () => {
  const {wc}=bootRealEngine(undefined,true);
  const home=wc.cityIsland(wc.base);
  const alliedCity=wc.cities.find(c=>wc.cityIsland(c)!==home && c.landingPosition?.inland);
  assert.ok(alliedCity);
  for(const unit of wc.units)unit.dead=true;
  wc.setAutoMuster(false);
  assert.ok(wc.joinPlayerAlliance(alliedCity));
  alliedCity.stock=650;
  alliedCity.facilities=[];
  assert.ok(wc.addCityFacility(alliedCity,"repair"));
  const workshop=alliedCity.facilities.find(f=>f.type==="repair");
  const tank=wc.addUnit("tank",false,workshop.x+2,workshop.z,true);
  Object.assign(tank,{hp:tank.max*.20,mode:"repair",target:null,resumeTarget:null});
  const hp=tank.hp;
  wc.simulation(1/30);
  assert.equal(tank.disabled,true,"沒有自軍維修點的重傷戰車應列入拖救，而非站在原地顯示送修");
  assert.ok(tank.hp>=hp,"轉成等待拖救不會壓低剩餘血量");
  wc.time+=1;
  wc.updateReserveGarrisons();
  const aid=wc.units.find(u=>u.type==="recovery"&&u.enemy&&u.guardCity===alliedCity.index);
  assert.ok(aid,"正式盟城應動員現有維修設施");
  for(let i=0;i<120 && tank.disabled;i++)wc.simulation(.1);
  assert.equal(tank.disabled,false);
  assert.ok(tank.hp>=hp);
  assert.equal(tank.alliedRepairCity,alliedCity.index);
});

test("自治城平時補到 4 支，受威脅增派至 8 支，解除後實體返駐才編回預備隊", () => {
  const {wc,localStorageMock}=bootRealEngine(undefined,true);
  for(const u of wc.units)u.dead=true;
  wc.setAutoMuster(false);
  const home=wc.cities.find(c=>c.name==="灰石鎮");
  const elsewhere=wc.cities.find(c=>c.name==="紅河鎮");
  Object.assign(home,{owned:true,autonomous:true,uprising:false,abandoned:false,stock:0,
    reserveRoster:Array(8).fill("tank")});
  const stationed=()=>wc.units.filter(u=>!u.dead&&u.autonomousHome===home.index);
  wc.updateAutonomousSupport();
  assert.equal(stationed().length,4);
  assert.equal(home.reserveRoster.length,4);
  const outgoing=stationed()[0];
  Object.assign(outgoing,{mode:"autonomousSupport",target:elsewhere.index});
  const before={x:outgoing.x,z:outgoing.z};
  home.alliedDefenseDamageUntil=wc.time+6;
  wc.time+=1;
  wc.updateAutonomousSupport();
  assert.equal(stationed().length,8);
  assert.equal(home.reserveRoster.length,0);
  assert.equal(outgoing.mode,"guard", "受威脅應召回，不能再外派");
  assert.equal(outgoing.target,null);
  assert.ok(Math.hypot(outgoing.x-before.x,outgoing.z-before.z)<.01);
  wc.save();
  const persisted=campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,
    campaign:JSON.parse(localStorageMock.getItem("warclash-save"))}));
  assert.equal(persisted.cities[home.index].autonomousAlertUntil,home.autonomousAlertUntil);
  const reloaded=bootRealEngine(persisted,true).wc;
  assert.equal(reloaded.cities[home.index].autonomousAlertUntil,home.autonomousAlertUntil);
  const extra=stationed().at(-1);
  extra.hp=74;extra.ammo=3;
  for(const unit of stationed().slice(4)){
    unit.x = elsewhere.x; unit.z = elsewhere.z;
  }
  wc.time+=27;
  wc.updateAutonomousSupport();
  assert.equal(stationed().length,8,"警報解除不能把遠方部隊直接移走");
  assert.equal(home.reserveRoster.length,0);
  // 其餘移動回駐已由引擎的 guard 模式處理；將本測試推進至已抵駐狀態，驗收預備隊儲存。
  for(const unit of stationed().slice(4)){
    unit.x=home.x; unit.z=home.z; unit.offsetX=0; unit.offsetZ=0;
    unit.guardAnchor={home,x:home.x,z:home.z};
    unit.guardReturning=false;
  }
  wc.time+=1;
  wc.updateAutonomousSupport();
  assert.equal(stationed().length,4);
  assert.equal(home.reserveRoster.length,4);
  assert.ok(home.reserveRoster.some(entry=>Array.isArray(entry)&&entry[1]===74&&entry[2]===3));
});

test("自治城收到手動求援或遇到無攻擊命令的路過兵，不會免費擴編", () => {
  const {wc,mockDoc}=bootRealEngine(undefined,true);
  for(const u of wc.units)u.dead=true;
  wc.setAutoMuster(false);
  const city=wc.cities.find(c=>c.name==="灰石鎮");
  Object.assign(city,{owned:true,autonomous:true,stock:0,reserveRoster:Array(8).fill("tank")});
  const neutral=wc.addUnit("tank",true,city.x+28,city.z,true);
  Object.assign(neutral,{guardCity:wc.cities.find(c=>c.name==="紅河鎮").index,mode:"idle",cooldown:1000});
  const ally=wc.cities.find(c=>c!==city && c.index!==neutral.guardCity && !c.owned);
  assert.ok(wc.joinPlayerAlliance(ally));
  wc.selectCity(city.index);
  assert.equal(mockDoc.getElementById("requestdefense").disabled,true);
  mockDoc.getElementById("requestdefense").click();
  assert.equal(wc.alliedDefenseCalls.has(city.index),false);
  wc.updateAutonomousSupport();
  assert.equal(wc.units.filter(u=>!u.dead&&u.autonomousHome===city.index).length,4);
  assert.equal(city.reserveRoster.length,4);
  assert.ok(!(city.autonomousAlertUntil>wc.time));
});

test("自治城戰術欄即時區分陸海空、待救援、預備與非本城單位", () => {
  const { wc, mockDoc } = bootRealEngine();
  const [city, other] = wc.cities;
  Object.assign(city, {owned:true, autonomous:true, uprising:false, abandoned:false, reserveRoster:["infantry"]});
  const add = (type, flags = {}) => Object.assign(wc.addUnit(type, false, city.x, city.z, true),
    {autonomousHome:city.index, guardCity:city.index, mode:"guard"}, flags);
  const naval = add("ship");
  add("infantry", {autonomousHome:other.index});
  add("tank", {dead:true});
  add("truck", {supplyStationId:42});
  add("recovery");
  const readout = mockDoc.getElementById("defense");
  wc.selectCity(city.index);
  assert.match(readout.textContent, /可用自治部隊 1 支（陸 0／空 0／海 1）.*預備 1 支/);
  assert.match(readout.textContent, /配屬補給車 1 輛（占編制）/);
  const infantry = add("infantry", {mode:"autonomousSupport"});
  add("heli");
  naval.disabled = true;
  wc.updateUI();
  assert.match(readout.textContent, /可用自治部隊 2 支（陸 1／空 1／海 0） · 待救援 1 支/);
  naval.disabled = false;
  infantry.dead = true;
  wc.updateUI();
  assert.match(readout.textContent, /可用自治部隊 2 支（陸 0／空 1／海 1）/);
  assert.doesNotMatch(readout.textContent, /待救援/);
});
test("自治城叛變：實際名冊與地圖票權同步，陸空軍倒戈但預備隊不計入可用兵力", () => {
  const { wc, mockDoc } = bootRealEngine();
  const [city, ally] = wc.cities;
  wc.joinPlayerAlliance(ally);
  wc.setDefenseRaids(false);
  Object.assign(city, { owned: true, autonomous: true, abandoned: false, outpost: false, uprising: false });
  for (let slot = 0; slot < 4; slot++) {
    const unit = wc.addUnit("infantry", false, city.x, city.z, true);
    Object.assign(unit, { autonomousHome: city.index, guardCity: city.index, mode: "guard" });
  }
  city.reserveRoster = Array.from({ length: 11 }, () => "infantry");
  const vote = wc.startAllianceVote(wc.playerAlliance, "governance", "player");
  assert.equal(vote.voterRoster.find((v) => v.id === city.index)?.weight, 0.5);
  vote.votes[city.index] = "federation";
  wc.selectCity(city.index);
  const badge = city.label.querySelector(".city-alliance");
  assert.match(badge.textContent, /0\.5 票/);
  assert.match(mockDoc.getElementById("defense").textContent, /可用自治部隊 4 支（陸 4／空 0／海 0）/);

  wc.triggerCityUprising(city.index);
  wc.updateActiveAllianceVotes();
  wc.updateTarget();
  assert.ok(!vote.voterRoster.some((v) => v.id === city.index));
  assert.ok(!Object.hasOwn(vote.votes, city.index));
  assert.match(badge.textContent, /叛變期間暫停投票/);
  assert.doesNotMatch(badge.textContent, /0\.5/);
  assert.match(mockDoc.getElementById("targetdesc").textContent, /叛變期間暫停投票/);
  assert.match(mockDoc.getElementById("defense").textContent, /可用自治部隊 0 支（陸 0／空 0／海 0） · 叛軍 4 支 · 預備 11 支（暫停調用）/);
  assert.equal(mockDoc.getElementById("localrecruits").disabled, true);

  for (const unit of wc.units) if (unit.enemy && unit.mode === "uprising" && unit.target === city.index) unit.dead = true;
  wc.updateOccupation(1, false);
  wc.time += 1;
  wc.updateActiveAllianceVotes();
  wc.updateTarget();
  assert.equal(vote.voterRoster.find((v) => v.id === city.index)?.weight, 0.5);
  assert.ok(!Object.hasOwn(vote.votes, city.index), "恢復資格不會還原已移除的舊票");
  assert.match(badge.textContent, /0\.5 票/);
  assert.doesNotMatch(mockDoc.getElementById("defense").textContent, /暫停調用/);
});
test("無城市的資源島可等待運輸、沿海路接回失能車，跨海中途存檔可續行", () => {
  let { wc, localStorageMock } = bootRealEngine(undefined, true);
  const islandIndex = wc.resourceIslands.findIndex(isl => isl.resourceIsland &&
    isl !== wc.cityIsland(wc.base) && !wc.cities.some(c => wc.cityIsland(c) === isl));
  assert.ok(islandIndex >= 0, "必須是沒有城市的資源島");
  const island = wc.resourceIslands[islandIndex];
  const p = island.landingPosition.inland;
  for (const u of wc.units) u.dead = true;
  wc.setAutoMuster(false);
  let truck = wc.addUnit("recovery", false, wc.ferryDock.inland.x, wc.ferryDock.inland.z, true);
  let victim = wc.addUnit("heavy", false, p.x, p.z, true);
  Object.assign(victim, { disabled: true, hp: 1, mode: "disabled" });
  wc.simulation(1/30);
  assert.equal(victim.recoveryWaitReason, "等待可用運輸艦");
  assert.deepEqual([victim.x, victim.z], [p.x, p.z]);
  let ship = wc.addUnit("troopship", false, wc.ferryDock.x, wc.ferryDock.z, true);
  const realBerth = island.landingPosition;
  // 即使有船，泊位在陸地上也不可預約或搬動傷車。
  island.landingPosition = { x: island.x, z: island.z, inland: p };
  wc.time += 0.6;
  wc.simulation(1/30);
  assert.equal(victim.recoveryWaitReason, "沒有連通的救援航線");
  assert.equal(ship.recoveryMission, undefined);
  assert.deepEqual([victim.x, victim.z], [p.x, p.z]);
  island.landingPosition = realBerth;
  wc.time += 0.6;
  wc.simulation(1/30);
  assert.equal(ship.recoveryMission, true);
  assert.equal(ship.ferryIsland, islandIndex);
  assert.equal(ship.ferryDestination, undefined);
  assert.equal(ship.rescueTruck, truck);
  assert.equal(ship.rescueVictim, victim);
  wc.updateFerries(1/30);
  assert.equal(ship.ferryStage, "rescueToIsland");
  const sail = (stage, limit) => {
    let steps = 0;
    while (ship.ferryStage === stage && steps++ < limit) {
      const { x, z } = ship;
      wc.updateFerries(0.25);
      assert.ok(Math.hypot(ship.x - x, ship.z - z) < 15, "船體沿航線逐步移動");
    }
    return steps;
  };
  const reload = (stage) => {
    wc.save();
    const saved = campMod.readCampaignFile(JSON.stringify({ format: "war-clash-campaign", version: 1,
      campaign: JSON.parse(localStorageMock.getItem("warclash-save")) }));
    const before = [ship.x, ship.z];
    ({ wc, localStorageMock } = bootRealEngine(saved, true));
    ship = wc.units.find(u => u.type === "troopship" && u.recoveryMission);
    assert.ok(ship, "存檔保留跨海救援任務");
    assert.equal(ship.ferryStage, stage);
    assert.equal(ship.ferryIsland, islandIndex);
    assert.deepEqual([ship.x, ship.z], before);
    ({ rescueTruck: truck, rescueVictim: victim } = ship);
    assert.equal(truck.ferry, ship);
    if (stage === "rescueReturn") assert.equal(victim.ferry, ship);
    wc.setAutoMuster(false);
  };
  for (let step = 0; step < 25; step++) wc.updateFerries(0.25);
  assert.ok(Math.hypot(ship.x - wc.ferryDock.x, ship.z - wc.ferryDock.z) > 10);
  assert.deepEqual([victim.x, victim.z], [p.x, p.z], "拖車未抵達之前傷車不動");
  reload("rescueToIsland");
  assert.ok(sail("rescueToIsland", 2000) > 10);
  assert.equal(ship.ferryStage, "rescueWaiting");
  assert.equal(wc.cityIsland(truck), wc.cityIsland(victim));
  for (let step = 0; step < 150 && ship.ferryStage !== "rescueReturn"; step++) wc.simulation(1/30);
  assert.equal(ship.ferryStage, "rescueReturn");
  assert.equal(truck.mode, "aboard");
  assert.equal(victim.mode, "aboard");
  for (let step = 0; step < 25; step++) wc.updateFerries(0.25);
  assert.ok(Math.hypot(ship.x - island.landingPosition.x, ship.z - island.landingPosition.z) > 10);
  reload("rescueReturn");
  assert.ok(sail("rescueReturn", 2000) > 10);
  assert.equal(ship.ferryStage, undefined);
  assert.equal(victim.ferry, null);
  assert.equal(truck.tow, victim);
  assert.equal(wc.cityIsland(victim), wc.cityIsland(wc.base), "傷車靠泊後才回到主島");
});

test("各城市至少一座救援站，每站配置一台救援車，不占玩家或自治城作戰編制", () => {
  const {wc,localStorageMock}=bootRealEngine(undefined,true);
  for(const u of wc.units)u.dead=true;
  wc.setAutoMuster(false);
  const own=wc.cities.find(c=>c.name==="灰石鎮");
  const free=wc.cities.find(c=>c.name==="紅河鎮");
  const ally=wc.cities.find(c=>c!==own&&c!==free);
  Object.assign(own,{owned:true,uprising:false,abandoned:false});
  Object.assign(free,{owned:true,autonomous:true,uprising:false,abandoned:false});
  wc.joinPlayerAlliance(ally);
  wc.addBuilding("power",wc.base.x+12,wc.base.z);
  const site=wc.addBuilding("repair",wc.base.x+22,wc.base.z);
  const existing=wc.addUnit("recovery",false,site.x,site.z,true);
  for(let i=0;i<wc.armyLimit();i++) wc.addUnit("tank",false,wc.base.x+2,wc.base.z+20,true);
  assert.equal(wc.friendlyCount(),wc.armyLimit(),"救援車不應占用坦克編制");
  wc.time+=1;
  wc.updateReserveGarrisons();
  const crew=(code)=>wc.units.filter(u=>!u.dead&&u.type==="recovery"&&u.recoveryStationKey===code);
  assert.equal(wc.cities.filter(c=>c.facilities.some(f=>f.type==="repair")).length,84);
  for(const city of wc.cities){
    const trucks=crew(`c:${city.index}`);
    assert.equal(trucks.length,1,`每城一台：${city.name}`);
    assert.equal(trucks[0].enemy,!city.owned);
  }
  assert.ok(existing.recoveryStationKey?.startsWith("b:"),"既有救援車應被接編，不另配一台");
  assert.equal(crew(existing.recoveryStationKey).length,1);
  assert.equal(wc.friendlyCount(),wc.armyLimit());
  assert.equal(crew(`c:${free.index}`)[0].autonomousHome,free.index);
  wc.time+=1;
  wc.updateReserveGarrisons();
  assert.ok(wc.cities.every(city=>crew(`c:${city.index}`).length===1),"不用每次更新都再配一台");
  wc.save();
  const state=campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,
    campaign:JSON.parse(localStorageMock.getItem("warclash-save"))}));
  const reload=bootRealEngine(state,true).wc;
  reload.time+=1;
  reload.updateReserveGarrisons();
  assert.equal(reload.units.filter(u=>!u.dead&&u.type==="recovery"&&u.recoveryStationKey===`c:${free.index}`).length,1);
});

test("救援車失能仍占本站配置，不會靠無限免費重發；被摧毀後以庫存補車", () => {
  const {wc}=bootRealEngine(undefined,true);
  const city=wc.cities.find(c=>c.name==="灰石鎮");
  city.stock=245;
  for(const u of wc.units)u.dead=true;
  wc.time+=1;wc.updateReserveGarrisons();
  const station=`c:${city.index}`;
  const crew=()=>wc.units.filter(u=>!u.dead&&u.recoveryStationKey===station);
  assert.equal(crew().length,1);
  const first=crew()[0];const initial=city.stock;
  first.disabled=true;first.mode="disabled";
  wc.time+=10;wc.updateReserveGarrisons();
  assert.equal(crew().length,1);
  first.dead=true;
  wc.time+=1;wc.updateReserveGarrisons();
  assert.equal(crew().length,0);
  wc.time+=31;wc.updateReserveGarrisons();
  assert.equal(crew().length,1);
  assert.notEqual(crew()[0],first);
  assert.equal(city.stock,initial-45,"補車使用本城庫存");
});

test("玩家、AI 修理站的救援車被摧毀後獨立補產，備份、停工與缺庫存都不能快轉或免費重發", () => {
  const {wc,localStorageMock}=bootRealEngine(undefined,true);
  for(const u of wc.units) u.dead=true;
  const [own,ai,other]=wc.cities;
  Object.assign(own,{owned:true,autonomous:false,uprising:false,abandoned:false,stock:245});
  ai.stock=245;other.stock=245;
  const crew=(w,c)=>w.units.filter(u=>!u.dead&&u.recoveryStationKey===`c:${c.index}`);
  const tick=(w,seconds)=>{ w.time+=seconds;w.updateReserveGarrisons(); };
  tick(wc,1);
  const playerTruck=crew(wc,own)[0], aiTruck=crew(wc,ai)[0], untouched=crew(wc,other)[0];
  assert.ok(playerTruck&&!playerTruck.enemy&&aiTruck?.enemy&&untouched);
  wc.setCombatTestSeed(125000); wc.damageUnit(playerTruck,99999);
  wc.setCombatTestSeed(125000); wc.damageUnit(aiTruck,99999);
  assert.ok(playerTruck.dead&&aiTruck.dead,"正常受擊路徑必須真的摧毀救援車");
  tick(wc,1);tick(wc,10);
  assert.equal(crew(wc,own).length,0);
  assert.equal(crew(wc,ai).length,0);
  assert.equal(crew(wc,other).length,1); assert.equal(crew(wc,other)[0],untouched);
  wc.save();
  const snapshot=JSON.parse(localStorageMock.getItem("warclash-save"));
  const portable=JSON.stringify({format:"war-clash-campaign",version:1,campaign:snapshot});
  const restored=bootRealEngine(campMod.readCampaignFile(portable),true).wc;
  const [owned,rival,neighbor]=restored.cities;
  const station=c=>c.facilities.find(f=>f.type==="repair");
  assert.equal(station(owned).rescueBuild,20);
  assert.equal(station(rival).rescueBuild,20);
  const preserved=crew(restored,neighbor)[0];
  station(owned).hp=0;
  rival.uprising=true;
  tick(restored,100);
  assert.equal(station(owned).rescueBuild,20);
  assert.equal(station(rival).rescueBuild,20);
  assert.equal(crew(restored,owned).length,0);
  assert.equal(crew(restored,rival).length,0);
  station(owned).hp=station(owned).max;
  rival.uprising=false;
  tick(restored,1);tick(restored,19);
  assert.equal(crew(restored,owned).length,0);
  assert.equal(crew(restored,rival).length,0);
  rival.stock=0;
  tick(restored,1);
  assert.equal(crew(restored,owned).length,1);
  assert.equal(owned.stock,200);
  assert.equal(crew(restored,rival).length,0);
  assert.equal(station(rival).rescueBuild,0);
  rival.stock=245;
  tick(restored,1);
  assert.equal(crew(restored,rival).length,1);
  assert.equal(rival.stock,200);
  assert.equal(crew(restored,neighbor).length,1); assert.equal(crew(restored,neighbor)[0],preserved);
  assert.equal(neighbor.stock,245);
  const renewed=crew(restored,owned)[0];
  const cap=restored.friendlyCount();
  station(owned).hp=0;
  tick(restored,1);
  assert.equal(renewed.recoveryStationKey,`c:${owned.index}`);
  station(owned).hp=station(owned).max;
  tick(restored,31);
  assert.equal(crew(restored,owned).length,1,"不得重複配發"); assert.equal(crew(restored,owned)[0],renewed);
  assert.equal(restored.friendlyCount(),cap);
});

test("可用部隊不混入失能、傷損或維修部隊，救援車另列後勤", () => {
  const {wc,mockDoc}=bootRealEngine(undefined,true);
  for(const u of wc.units)u.dead=true;
  const {x,z}=wc.base;
  wc.addUnit("tank",false,x+1,z);
  Object.assign(wc.addUnit("tank",false,x+3,z),{mode:"disabled",disabled:true,hp:1});
  Object.assign(wc.addUnit("tank",false,x+5,z),{mode:"repair",hp:25});
  Object.assign(wc.addUnit("tank",false,x+7,z),{mode:"idle",hp:30});
  Object.assign(wc.addUnit("tank",false,x+9,z),{mode:"resupply",ammo:0});
  Object.assign(wc.addUnit("tank",false,x+11,z),{mode:"attack",target:0});
  wc.addUnit("recovery",false,x+15,z);
  wc.updateUI();
  assert.match(mockDoc.getElementById("unitinfo").textContent,/待命可用 1 支 · 失能 1 支 · 傷損\/整補 3 支 · 後勤救援 1 台/);
  assert.match(mockDoc.getElementById("army").textContent,/^6 \/ /);
  assert.equal(mockDoc.getElementById("armyready").textContent,"1");
  assert.equal(mockDoc.getElementById("armydisabled").textContent,"1");
  const city=wc.cities[0];
  Object.assign(city,{owned:true, autonomous:false, uprising:false});
  Object.assign(wc.addUnit("tank",false,city.x,city.z,true),{mode:"guard",guardCity:city.index});
  Object.assign(wc.addUnit("tank",false,city.x,city.z,true),{mode:"disabled",guardCity:city.index,hp:1});
  Object.assign(wc.addUnit("tank",false,city.x,city.z,true),{mode:"guard",guardCity:city.index,ammo:0});
  Object.assign(wc.addUnit("recovery",false,city.x,city.z,true),{mode:"guard",guardCity:city.index});
  Object.assign(wc.addUnit("truck",false,city.x,city.z,true),{mode:"guard",guardCity:city.index,supplyStationId:42});
  wc.selectCity(city.index);
  wc.updateUI();
  assert.match(mockDoc.getElementById("defense").textContent,/可用駐軍 1 支 · 失能 1 支 · 整補 1 支 · 後勤 2 組/);
  assert.equal(mockDoc.getElementById("armyready").textContent,"1");
  assert.equal(mockDoc.getElementById("armydisabled").textContent,"2");
  assert.match(mockDoc.getElementById("army").textContent,/^10 \/ /);
});

test("起義救援站只停本城；卡在無關警戒圈的出勤車會解單，留給另一站接手", () => {
  const { wc } = bootRealEngine(undefined, true);
  wc.setAutoMuster(false);
  for (const u of wc.units) u.dead = true;
  const { x, z } = wc.base;
  const ground = wc.cityIsland(wc.base);
  const loc = (dx, dz) => ({ x:x+dx, z:z+dz });
  const incident = wc.cities[1], blocker = wc.cities[2], uprising = wc.cities[3];
  for (const c of wc.cities) c._island = null;
  for (const [c, p] of [[incident,loc(62,18)], [blocker,loc(50,18)], [uprising,loc(120,-75)]]) {
    Object.assign(c, p, { _island: ground, _nearestCityDist:90, _defHullCache:null,
      buildingLots:[], harborOutpost:null, advancedDefense:false });
  }
  assert.ok([loc(50,18),loc(50,49),loc(50,68),loc(56,18)].every(p=>wc.cityIsland(p)===ground));
  uprising.owned = true;
  uprising.autonomous = true;
  uprising.stock = 0;
  const make = (type, p, extra = {}) => Object.assign(wc.addUnit(type,false,p.x,p.z,true), extra);
  const parked = make("recovery",loc(56,18), { autonomousHome:uprising.index, recoveryStationKey:`c:${uprising.index}` });
  const bad = make("recovery",loc(50,49));
  const eligible = make("recovery",loc(50,68), { guardCity:blocker.index, originCity:blocker.index });
  const victim = make("tank",loc(50,18), { disabled:true, hp:1, mode:"disabled", target:incident.index });
  const parkedAt = [parked.x, parked.z], crashAt = [victim.x, victim.z];
  wc.triggerCityUprising(uprising.index);
  assert.equal(parked.enemy,false,"本城站車停用，不翻陣營、不被重新投放到城郊");
  assert.deepEqual([parked.x,parked.z],parkedAt);
  const route = wc.landAvoidanceWaypoint(bad,victim.x,victim.z,null,incident);
  assert.equal(route,bad,"實際警戒圈擋住首輛車，不是猜測路徑");
  assert.ok(bad.landAvoidance.hazards.some(h=>h.x===blocker.x&&h.z===blocker.z));
  assert.notEqual(wc.landAvoidanceWaypoint(eligible,victim.x,victim.z,null,incident),eligible,"另一輛本區車有原本就合法的路線");
  // 模擬在源城變更、警戒圈新增前，舊命令已把傷車鎖給最近的一台。
  Object.assign(bad,{ tow:victim, towPickupSite:incident });
  victim.beingTowed = true;
  wc.simulation(1/30);
  assert.equal(bad.tow,null,"遇到無安全陸路必須解除傷車的舊預約");
  assert.equal(victim.beingTowed,false);
  assert.deepEqual([victim.x,victim.z],crashAt);
  wc.simulation(1/30);
  assert.equal(eligible.tow,victim,"未起義的另一城主動接手");
  for(let i=0;i<420 && !victim.towing;i++) {
    wc.simulation(1/30);
    assert.ok(Math.hypot(bad.x-blocker.x,bad.z-blocker.z)>=wc.cityPatrolScanRadius(blocker),
      "未獲授權的車仍無權闖入後備警戒圈");
  }
  assert.ok(victim.towing || !victim.disabled, "新車須真的在地圖上走到傷車，不只顯示派遣");
  assert.deepEqual([parked.x,parked.z],parkedAt);
});

test("救援車會重找可走的窄陸橋，不因粗網格把兩座半島誤判不通", () => {
  const { wc } = bootRealEngine(undefined,true);
  wc.setAutoMuster(false);
  for(const u of wc.units)u.dead=true;
  // 製作不與正式地圖重疊的純測試島；下方只有一條 14u 的真實陸橋。
  const ox = -1900, oz = 1904;
  const outline = [[0,0],[140,0],[140,86],[110,86],[110,14],[30,14],[30,86],[0,86]]
    .map(([x,z])=>({x:ox+x,z:oz+z}));
  const edgeRows = new Map();
  const edges = outline.map((a,i) => {
    const b = outline[(i+1)%outline.length];
    const edge = { a,b,minX:Math.min(a.x,b.x),maxX:Math.max(a.x,b.x),
      minZ:Math.min(a.z,b.z),maxZ:Math.max(a.z,b.z) };
    for(let r=Math.floor(edge.minZ/24);r<=Math.floor(edge.maxZ/24);r++){
      if(!edgeRows.has(r))edgeRows.set(r,[]);
      edgeRows.get(r).push(edge);
    }
    return edge;
  });
  const island = { id:"測試窄陸橋",x:ox+70,z:oz+43,minX:ox,maxX:ox+140,minZ:oz,maxZ:oz+86, outline, edgeRows, edges };
  wc.islands.unshift(island);
  const p = {x:ox+18,z:oz+70}, q={x:ox+122,z:oz+70};
  assert.equal(wc.cityIsland(p),island);
  assert.equal(wc.cityIsland(q),island);
  assert.equal(worldMod.worldLandClear(island,p,q),false,"不能穿越中間的水域");
  assert.equal(worldMod.worldGroundRoute(island,p,q).length,0,"這個狹路恰好不在既有粗網格上");
  const rig=wc.addUnit("recovery",false,p.x,p.z,true);
  const victim=Object.assign(wc.addUnit("tank",false,q.x,q.z,true),{ hp:1,disabled:true,mode:"disabled" });
  const point=wc.landAvoidanceWaypoint(rig,q.x,q.z,null,victim);
  assert.ok(point && point!==rig,"細網格可重規劃到窄陸橋");
  for(let i=0;i<950 && !victim.towing;i++){
    const last={x:rig.x,z:rig.z};
    wc.simulation(1/30);
    assert.equal(wc.cityIsland(rig),island,"每一步都必須在實際陸地");
    assert.ok(Math.hypot(rig.x-last.x,rig.z-last.z)<2,"不能瞬移");
  }
  assert.ok(victim.towing || !victim.disabled,"道路不只是規劃出來，救援車要走到傷車");
});


test("防線只在敵對陸軍接觸時生效，雙方一致、耗用一次，新設城市設施可進入更新", () => {
  const { wc } = bootRealEngine();
  const playerCity = wc.cities.find(c => !c.facilities.some(f => f.type === "mine") && c.facilities.length < 8);
  Object.assign(playerCity, {owned:true, uprising:false, abandoned:false});
  wc.allWorldFacilities(); // 暖機快取後才增設，不能只改變清單與外觀。
  assert.equal(wc.addCityFacility(playerCity, "mine"), true);
  const mine = playerCity.facilities.find(f => f.type === "mine");
  assert.ok(wc.allWorldFacilities().includes(mine));
  const nearby = (type, enemy, pos) => wc.addUnit(type, enemy, pos.x, pos.z, true);
  const ally = wc.cities.find(c => c !== playerCity && !c.owned);
  wc.joinPlayerAlliance(ally);
  const friendly = nearby("infantry", false, mine);
  const alliedMarker = nearby("infantry", true, mine);
  alliedMarker.guardCity = ally.index;
  const air = nearby("jet", true, mine);
  const ship = nearby("destroyer", true, mine);
  const safe = nearby("infantry", true, mine);
  Object.assign(safe, { safePassageUntil: wc.time + 16 });
  wc.populateCombatGrids();
  wc.updateDefensiveFacilities([mine], 0.1, true);
  assert.ok(mine.hp > 0, "飛行、船艦、友盟、安全通行部隊均不得觸發");
  const foe = nearby("tank", true, mine), foeHp = foe.hp;
  wc.populateCombatGrids();
  wc.updateDefensiveFacilities([mine], 0.1, true);
  assert.ok(foe.hp < foeHp);
  assert.equal(mine.hp, 0);
  assert.equal(mine.mesh.visible, false);
  assert.ok([friendly, alliedMarker, air, ship, safe].every(u => u.hp === u.max));
  const second = nearby("tank", true, mine);
  wc.populateCombatGrids();
  wc.updateDefensiveFacilities([mine], 0.1, true);
  assert.equal(second.hp, second.max, "同一個已耗用圖塊不重複觸發");

  const enemyCity = wc.cities.find(c => c !== ally && !c.owned && c.facilities.some(f => f.type === "mine"));
  Object.assign(enemyCity, { scouted: false, allianceId: null, uprising: false });
  const enemyMine = enemyCity.facilities.find(f => f.type === "mine");
  const airOverEnemy = nearby("jet", false, enemyMine);
  wc.populateCombatGrids();
  wc.updateDefensiveFacilities([enemyMine], 0.1, true);
  assert.ok(enemyMine.hp > 0);
  const invader = nearby("tank", false, enemyMine), invaderHp = invader.hp;
  Object.assign(invader, { mode: "attack", target: enemyCity.index });
  wc.populateCombatGrids();
  wc.updateDefensiveFacilities([enemyMine], 0.1, true);
  assert.equal(enemyMine.hp, 0, "未偵查的 AI 防線不是裝飾");
  assert.ok(invader.hp < invaderHp);
  assert.equal(airOverEnemy.hp, airOverEnemy.max);
});

test("雷達需通電才偵查，且只延伸鄰近同陣營陣地", () => {
  const { wc } = bootRealEngine();
  for (const unit of wc.units) unit.dead = true;
  const target = wc.cities[0];
  Object.assign(target, { scouted:false, requiresRescout:false });
  const radar = wc.addBuilding("radar", target.x + 1, target.z);
  const post = wc.addBuilding("missile", target.x + 2, target.z);
  const distant = wc.addBuilding("missile", target.x + 45, target.z);
  const air = wc.addUnit("jet", true, post.x, post.z + 26, true);
  wc.populateCombatGrids();
  const overload = Array.from({length: 20}, (_, i) => wc.addBuilding("repair", wc.base.x + i, wc.base.z));
  assert.equal(wc.isBuildingPowered(radar), false);
  const ammo = post.ammo;
  wc.updateDefensiveFacilities([radar, post], 0.1, true);
  assert.equal(target.scouted, false);
  assert.equal(post.ammo, ammo);

  for (const b of overload) b.hp = 0;
  assert.ok(wc.isBuildingPowered(radar));
  air.safePassageUntil = wc.time + 20;
  const remoteAir = wc.addUnit("jet", true, distant.x, distant.z + 26, true);
  const remoteAmmo = distant.ammo;
  wc.populateCombatGrids();
  wc.updateDefensiveFacilities([radar, post, distant], 0.1, true);
  assert.equal(target.scouted, true);
  assert.equal(post.ammo, ammo, "安全通行中的空軍不觸發");
  assert.equal(distant.ammo, remoteAmmo, "遠處無雷達支援");
  air.safePassageUntil = undefined;
  wc.updateDefensiveFacilities([radar, post], 0.1, true);
  assert.equal(post.ammo, ammo - 1);
  assert.equal(remoteAir.hp, remoteAir.max);
});

test("AI 城實體雷達可發現進入警戒範圍的敵軍，失效後失去雷達偵查", () => {
  const { wc } = bootRealEngine();
  for (const unit of wc.units) unit.dead = true;
  const city = wc.cities.find(c => c.facilities.some(f => f.type === "radar"));
  const radar = city.facilities.find(f => f.type === "radar");
  Object.assign(city, {owned:false, advancedDefense:false, fort:0, allianceId:null, uprising:false, abandoned:false});
  const intruder = wc.addUnit("tank", false, city.x, city.z + 5, true);
  Object.assign(intruder, { mode:"attack", target:city.index });
  wc.populateCombatGrids();
  wc.updateEnemyPatrols();
  assert.ok(city.patrolContact === intruder, "完好的雷達可在沒有巡邏守軍時偵測");
  radar.hp = 0;
  wc.time += 1;
  wc.updateEnemyPatrols();
  assert.equal(city.patrolContact, null, "沒有雷達或守軍，就不能憑空偵測");
});

test("實際協防計入玩家及 AI 威望；同批撤回再派、空案、載入後都不重複加分", () => {
  const { wc, source, target, hostile, localStorageMock } = defenseFixture();
  Object.assign(target, { owned:false, allianceId:wc.playerAlliance });
  const voters = (engine) => Object.fromEntries(engine.getAllianceVoters(engine.playerAlliance)
    .map(v => [v.id, [v.diplomacyScore, v.weight]]));
  const start = voters(wc);
  const make = () => wc.addUnit("attackheli", false, wc.base.x, wc.base.z, true);
  const first = make();
  assert.equal(wc.dispatchPlayerSupportToAlly(target.index), 1);
  assert.equal(voters(wc).player[0], start.player[0], "和平調度不得刷威望");
  Object.assign(first, { mode:"idle", guardCity:undefined });
  wc.rivalMissions.set(hostile.index,{source:hostile.index,target:target.index,phase:"attack",deadline:500});
  assert.equal(wc.updateAllianceDefense(true), 2);
  assert.deepEqual(voters(wc)[source.index], [start[source.index][0] + 2, start[source.index][1]]);
  assert.equal(wc.dispatchPlayerSupportToAlly(target.index), 1);
  assert.deepEqual(voters(wc).player, [start.player[0] + 1, 1]);
  const oldPlayerScore = voters(wc).player[0];
  Object.assign(first, { mode:"idle", guardCity:undefined });
  assert.equal(wc.dispatchPlayerSupportToAlly(target.index), 1);
  assert.equal(voters(wc).player[0], oldPlayerScore);
  make(); make();
  assert.equal(wc.dispatchPlayerSupportToAlly(target.index), 2);
  assert.equal(voters(wc).player[0], oldPlayerScore + 2);
  assert.equal(wc.dispatchPlayerSupportToAlly(target.index), 0);
  wc.time += 4; // 同步刷新兩邊的現役兵力快照，避免剛增兵後拿舊分數與讀檔後的新分數相比。
  const savedVoters = voters(wc);
  wc.save();
  const state = JSON.parse(localStorageMock.getItem("warclash-save"));
  const read = campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:state}));
  assert.equal(read.allianceDiplomacy.player.defensePrestigeCalls[target.index].peak, 3);
  const loaded = bootRealEngine(read,true).wc;
  assert.equal(loaded.prestigeBreakdown("player").aid,3);
  assert.equal(loaded.prestigeBreakdown(loaded.cities[source.index]).aid,2);
  assert.deepEqual(voters(loaded).player, savedVoters.player);
  assert.deepEqual(voters(loaded)[source.index], savedVoters[source.index]);
});

function headquartersDefenseFixture(overseas = false) {
  const ctx = bootRealEngine(undefined,true);
  const {wc} = ctx;
  for (const u of wc.units) u.dead = true;
  for (const c of wc.cities) Object.assign(c,{owned:false,allianceId:undefined,reserveRoster:[],stock:0});
  const hq = wc.headquartersDefenseSite();
  const distance = (c) => Math.hypot(c.x-hq.x,c.z-hq.z);
  const ally = wc.cities.filter(c => (wc.cityIsland(c)!==wc.cityIsland(hq)) === overseas)
    .sort((a,b) => distance(a)-distance(b))[0];
  assert.ok(wc.joinPlayerAlliance(ally));
  const hostile = wc.cities.find(c=>c!==ally && wc.cityIsland(c)===wc.cityIsland(hq));
  const guards = Array.from({length:4},(_,i) => Object.assign(
    wc.addUnit("tank",true,ally.x+i,ally.z+2,true),{mode:"guard",guardCity:ally.index,cooldown:10000}));
  const passer = Object.assign(wc.addUnit("tank",true,hq.x+24,hq.z,true),{
    mode:"idle",target:null,guardCity:hostile.index,cooldown:10000,
  });
  wc.time = 60;
  wc.setDefenseRaids(true);
  wc.setRaidClock(wc.time);
  wc.selectCity(hostile.index);
  return {...ctx,wc,hq,ally,hostile,guards,passer};
}

test("總部協防：未佔城可手動求援，路過不觸發，陸軍實際移動並在威脅解除後返回", () => {
  const {wc,hq,ally,hostile,guards,passer,mockDoc,localStorageMock} = headquartersDefenseFixture();
  const request = mockDoc.getElementById("requesthqdefense");
  const panel = mockDoc.getElementById("allydefenseinvite");
  assert.equal(wc.cities.some(c=>c.owned),false);
  assert.ok(!request.hidden && request.disabled);
  request.click();
  assert.equal(wc.alliedDefenseCalls.has(wc.PLAYER_HQ_DEFENSE),false);
  passer.mode = "raid";
  passer.target = hostile.index; // 前往別處的敵軍不是總部威脅。
  wc.updateTarget();
  assert.equal(request.disabled,true);
  passer.target = null;
  wc.updateTarget();
  assert.equal(request.disabled,false);
  const origin = {x:guards[0].x,z:guards[0].z};
  request.click();
  const dispatched = guards.filter((unit) => unit.mode==="alliedSupport");
  assert.equal(dispatched.length,2);
  assert.ok(dispatched.every(u=>u.target===wc.PLAYER_HQ_DEFENSE));
  assert.ok(dispatched.some(u=>u.x===origin.x&&u.z===origin.z),"受理不應瞬移部隊");
  assert.equal(panel.hidden,true,"玩家自己的求援不能顯示成外部盟城邀請");
  assert.equal(request.disabled,true);
  assert.equal(wc.alliedDefenseCalls.size,1,"總部不是任一真實城的索引");
  assert.equal(wc.getAllianceVoters(wc.playerAlliance).find(v=>v.id===ally.index)?.prestige.aid, dispatched.length);
  const portable = campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,
    campaign:JSON.parse(localStorageMock.getItem("warclash-save"))}));
  const {wc:loaded} = bootRealEngine(portable,true);
  assert.equal(loaded.alliedDefenseCalls.get(wc.PLAYER_HQ_DEFENSE),wc.alliedDefenseCalls.get(wc.PLAYER_HQ_DEFENSE));
  assert.ok(loaded.units.some(u=>u.mode==="alliedSupport" && u.target===wc.PLAYER_HQ_DEFENSE));
  wc.simulation(0.2);
  const moving = dispatched[0];
  assert.notDeepEqual({x:moving.x,z:moving.z},origin,"部隊以真實行軍朝總部移動");
  passer.dead = true;
  wc.updateAllianceDefense(true);
  assert.equal(wc.alliedDefenseCalls.has(wc.PLAYER_HQ_DEFENSE),false);
  for(let i=0;i<80&&moving.mode!=="guard";i++) wc.simulation(0.25);
  assert.equal(moving.mode,"guard","支援解除後回本城崗位，而非留在總部");
  assert.equal(moving.guardCity,ally.index);
  assert.ok(Math.hypot(moving.x-hq.x,moving.z-hq.z)>10);
});

test("總部協防：跨海部隊與船艦可備份還原，解除威脅時載員原路返航", () => {
  const {wc,hq,ally,passer,mockDoc,localStorageMock} = headquartersDefenseFixture(true);
  assert.ok(hq.landingPosition);
  const ship = Object.assign(wc.addUnit("landing",true,ally.landingPosition.x,ally.landingPosition.z,true),{
    mode:"guard",guardCity:ally.index,
  });
  passer.mode = "raid";
  wc.updateTarget();
  mockDoc.getElementById("requesthqdefense").click();
  assert.equal(ship.ferryDestination,wc.PLAYER_HQ_DEFENSE);
  assert.equal(ship.ferryStage,"boarding");
  for (let i=0;i<160 && ship.ferryStage==="boarding";i++) {wc.time+=.25;wc.updateFerries(.25);}
  assert.ok(["outbound","crossing"].includes(ship.ferryStage),ship.ferryStage);
  wc.save();
  const portable = campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,
    campaign:JSON.parse(localStorageMock.getItem("warclash-save"))}));
  const {wc:loaded} = bootRealEngine(portable,true);
  const restored = loaded.units.find(u=>u.type==="landing" && u.ferryDestination===wc.PLAYER_HQ_DEFENSE);
  assert.ok(restored);
  assert.equal(loaded.units.filter(u=>u.ferry===restored && u.mode==="aboard").length,2);
  const raider = loaded.units.find(u=>u.mode==="raid" && u.target==null);
  raider.dead = true;
  loaded.updateAllianceDefense(true);
  for(let i=0;i<200 && restored.ferryStage;i++) {loaded.time+=.25;loaded.updateFerries(.25);}
  assert.equal(restored.ferryStage,undefined);
  assert.equal(loaded.units.filter(u=>!u.dead && u.type==="tank" && u.mode==="guard" && u.guardCity===ally.index).length,4,
    "沒有卸載到海面或被丟棄，所有原來守軍仍在");
});

test("總部協防：跨海援軍到總部卸載，威脅解除後接運原隊返回", () => {
  const {wc,hq,ally,passer,mockDoc} = headquartersDefenseFixture(true);
  const ship = Object.assign(wc.addUnit("landing",true,ally.landingPosition.x,ally.landingPosition.z,true),{
    mode:"guard",guardCity:ally.index,
  });
  passer.mode="raid";
  wc.updateTarget();
  mockDoc.getElementById("requesthqdefense").click();
  for(let i=0;i<1600 && ship.ferryStage!=="aidStandby";i++) {
    wc.time+=.25;
    wc.updateAllianceDefense();
    wc.updateFerries(.25);
  }
  assert.equal(ship.ferryStage,"aidStandby","船應完成航行，不能只是報告『已出發』");
  const unloaded = wc.units.filter(u=>u.mode==="alliedSupport" && u.target===wc.PLAYER_HQ_DEFENSE && !u.ferry);
  assert.equal(unloaded.length,2);
  assert.ok(unloaded.every(u=>wc.cityIsland(u)===wc.cityIsland(hq)));
  assert.notEqual(wc.cityIsland(ally),wc.cityIsland(hq));
  passer.dead=true;
  wc.updateAllianceDefense(true);
  for(let i=0;i<1800 && ship.ferryStage;i++) {wc.time+=.25;wc.updateFerries(.25);}
  assert.equal(ship.ferryStage,undefined);
  assert.ok(unloaded.every(u=>u.mode==="guard" && !u.dead && !u.ferry &&
    wc.cityIsland(u)===wc.cityIsland(ally)),"船應接回當初在總部卸載的原隊");
});

test("共管軍最低編入：本地議會不受約束，正式盟城無兵掛待補，有兵只補 1 支", () => {
  const {wc} = bootRealEngine(undefined,true);
  for (const unit of wc.units) unit.dead = true;
  for (const c of wc.cities) c.allianceId = undefined;
  const [ally, other, independent] = wc.cities.filter(c=>!c.owned);
  const make = (type,city=null,attributes={}) => Object.assign(
    wc.addUnit(type, !!city, city?.x ?? wc.base.x, city?.z ?? wc.base.z, true),
    {mode:city ? "guard" : "idle", guardCity:city?.index},attributes);
  const own = make("tank");
  assert.equal(wc.syncAiAlliedReserves(),false);
  assert.equal(own.alliedReserve,undefined);
  assert.equal(wc.getPlayerAlliedReserveStats().required,false);
  assert.ok(wc.joinPlayerAlliance(ally));
  other.allianceId = wc.playerAlliance;
  independent.allianceId = wc.playerAlliance + 100; // 沒有其他盟城的單獨旗標不是正式同盟
  const solitary = make("tank",independent);
  const wounded = make("tank",ally,{hp:1});
  const repair = make("tank",ally,{mode:"repair"});
  const empty = make("tank",other,{ammo:0});
  const eligible = make("tank",other);
  wc.updateAllianceGovernanceVotes();
  assert.equal(own.alliedReserve,true,"總部確實將一支既存可用部隊編入");
  assert.equal(eligible.alliedReserve,true,"單一可用 AI 戰車也能履行最低份額");
  assert.ok([solitary,wounded,repair,empty].every(u=>!u.alliedReserve));
  assert.deepEqual(Array.from(wc.getPlayerAlliedReserveStats().missingCities,c=>c.index),[ally.index]);
  const healthy = make("tank",ally);
  wc.time += 2.1;
  wc.updateAllianceGovernanceVotes();
  assert.equal(healthy.alliedReserve,true);
  assert.equal(wc.getPlayerAlliedReserveStats().missingCities.length,0);
  const extra = make("tank");
  wc.time += 2.1;
  wc.updateAllianceGovernanceVotes();
  assert.equal(wc.getPlayerAlliedReserveStats().reserved,1);
  assert.equal(extra.alliedReserve,undefined,"玩家的額外編入不會自動增加");
});

test("共管軍最低份額：重傷換人不造兵、鎖定聯軍不搶回、撤回留一支且備份能續用", () => {
  let {wc,localStorageMock}=bootRealEngine(undefined,true);
  for (const u of wc.units) u.dead=true;
  for (const c of wc.cities) c.allianceId=undefined;
  const ally = wc.cities.find(c=>!c.owned);
  const make = (i) => Object.assign(wc.addUnit("tank",false,wc.base.x+i,wc.base.z,true),{mode:"idle"});
  const first=make(1), relief=make(2);
  assert.ok(wc.joinPlayerAlliance(ally));
  const id=wc.playerAlliance;
  assert.equal(first.alliedReserve,true);
  assert.equal(wc.getPlayerAlliedReserveStats().maxAllowed,1);
  Object.assign(first,{hp:1, disabled:true, mode:"disabled"});
  const count=wc.units.length;
  wc.syncAiAlliedReserves(null,true);
  assert.equal(wc.units.length,count);
  assert.equal(first.alliedReserve,false);
  assert.equal(relief.alliedReserve,true);
  const reserveBeforeDeath=relief.alliedReserveLockedUntil;
  relief.dead=true;
  wc.syncAiAlliedReserves(null,true);
  assert.equal(wc.getPlayerAlliedReserveStats().missing,true);
  const replacement=make(3);
  wc.time+=1;
  wc.syncAiAlliedReserves(null,true);
  assert.ok(replacement.alliedReserveLockedUntil>reserveBeforeDeath);
  Object.assign(replacement,{allianceOrderLocked:true,allianceOrderId:id,hp:1});
  wc.allianceJointTargets.set(id,{targetIndex:wc.cities.find(c=>c!==ally && !c.owned).index});
  const extra=make(4);
  wc.syncAiAlliedReserves(null,true);
  assert.equal(replacement.allianceOrderLocked,true);
  assert.equal(replacement.alliedReserve,true);
  assert.ok(!extra.alliedReserve,"上限只有一支時，不能靠挪動已鎖定的部隊填補");
  assert.equal(wc.releaseUnitsFromAlliedReserve(),undefined);
  wc.allianceJointTargets.delete(id);
  Object.assign(replacement,{allianceOrderLocked:false,allianceOrderId:undefined,hp:replacement.max});
  for (let i=5;i<13;i++) make(i);
  wc.commitUnitsToAlliedReserve(2);
  wc.time+=65;
  assert.equal(wc.releaseUnitsFromAlliedReserve(),2);
  assert.equal(wc.getPlayerAlliedReserveStats().reserved,1);
  wc.save();
  const state=JSON.parse(localStorageMock.getItem("warclash-save"));
  const portable=campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:state}));
  ({wc}=bootRealEngine(portable,true));
  assert.equal(wc.getPlayerAlliedReserveStats().reserved,1);
  wc.syncAiAlliedReserves(null,true);
  assert.equal(wc.getPlayerAlliedReserveStats().reserved,1);
  assert.equal(wc.getPlayerAlliedReserveStats().unlocked,0);
  assert.equal(wc.getPlayerAlliedReserveStats().missing,false);
});

test("和平共管陸軍沿同島陸路輪訪，普通守軍不被調派且仍符合聯盟最低編制", () => {
  const { wc } = bootRealEngine(undefined, true);
  for (const u of wc.units) u.dead = true;
  wc.setDefenseRaids(false);
  const island = wc.cityIsland(wc.base);
  for (const c of wc.cities) Object.assign(c, { _island:null, allianceId:null, x:c.x+5000, z:c.z+5000 });
  const [a, b, neutral, junior] = wc.cities;
  const put = (c, x, z) => Object.assign(c, {
    x:wc.base.x+x,z:wc.base.z+z,_island:island,_nearestCityDist:100,_defHullCache:null,
    owned:false,abandoned:false,uprising:false,aiOutpost:false,aiSubordinate:false,
    elevation:false, advancedDefense:false, buildingLots:[],harborOutpost:null,port:false,
  });
  put(a,-85,20);
  put(b,75,20);
  put(neutral,-12,34);
  put(junior,0,-15);
  assert.ok(wc.isSolidIslandLand(a.x,a.z) && wc.isSolidIslandLand(b.x,b.z));
  wc.joinPlayerAlliance(a);
  wc.joinPlayerAlliance(b);
  Object.assign(junior, { allianceId:wc.playerAlliance, aiOutpost:true });
  const patrol = wc.addUnit("tank", true, a.x, a.z, true);
  const normal = wc.addUnit("tank", true, a.x+6, a.z, true);
  Object.assign(patrol, {mode:"guard",guardCity:a.index, alliedReserve:true, guardAnchor:{home:a,x:a.x,z:a.z}});
  Object.assign(normal, {mode:"guard",guardCity:a.index, guardAnchor:{home:a,x:normal.x,z:normal.z}});
  const player = wc.addUnit("infantry", false, wc.base.x-5,wc.base.z-13,true);
  Object.assign(player,{mode:"idle",alliedReserve:true,target:null});
  const airReserve = wc.addUnit("jet", false, wc.base.x+8,wc.base.z+13,true);
  Object.assign(airReserve,{mode:"idle",alliedReserve:true,target:null});
  wc.scheduleReserveVisits();
  assert.equal(airReserve.reserveVisit,undefined,"第一版不派海空軍走陸路");
  assert.ok(patrol.reserveVisit && [b.index,"player-hq"].includes(patrol.reserveVisit.cityIndex));
  assert.ok(player.reserveVisit && [a.index,b.index].includes(player.reserveVisit.cityIndex));
  const playerVisit = player.reserveVisit;
  player.mode = "guard";
  assert.equal(wc.reserveVisitMovement(player,null),null,"玩家持續駐防命令不能被巡訪取代");
  assert.equal(player.reserveVisit,null);
  Object.assign(player,{mode:"idle",reserveVisit:playerVisit,reserveVisitRetryAt:-Infinity});
  assert.equal(normal.reserveVisit,undefined);
  assert.ok(wc.reserveFulfilsMinimum(patrol,wc.playerAlliance));
  assert.ok(wc.reserveFulfilsMinimum(player,wc.playerAlliance));
  const old = {x:patrol.x,z:patrol.z};
  const guardPost = {x:normal.x,z:normal.z};
  const destination = patrol.reserveVisit.cityIndex;
  let prior = old;
  const warningRadius = wc.cityPatrolScanRadius(neutral);
  for (let i=0;i<560 && patrol.lastReserveVisitCity !== destination;i++) {
    wc.simulation(1/15);
    assert.ok(wc.cityIsland(patrol)===island,"沒有瞬移到別的陸塊");
    assert.ok(Math.hypot(patrol.x-prior.x,patrol.z-prior.z) <= wc.specs.tank.speed / 15 + 0.01);
    assert.ok(Math.hypot(patrol.x-neutral.x,patrol.z-neutral.z) >= warningRadius-0.01,"避開非目標城警戒範圍");
    prior = {x:patrol.x,z:patrol.z};
  }
  assert.ok(Math.hypot(patrol.x-old.x,patrol.z-old.z)>15,"正式遊戲更新必須實際行走");
  assert.equal(patrol.guardCity,a.index,"巡訪不改變城市隸屬");
  assert.equal(normal.reserveVisit,undefined);
  assert.ok(player.reserveVisit || player.lastReserveVisitCity != null);
  assert.equal(patrol.lastReserveVisitCity,destination,"實際抵達一站");
  assert.ok(patrol.reserveVisit.dwellUntil > wc.time);
  assert.ok(Math.hypot(normal.x-guardPost.x,normal.z-guardPost.z)<1,"普通守軍仍留原駐點");
  const stopped = {x:patrol.x,z:patrol.z};
  wc.simulation(1/15);
  assert.ok(Math.hypot(patrol.x-stopped.x,patrol.z-stopped.z)<0.1,"到訪時先停留，不連續兜圈");
  wc.time += 25;
  wc.scheduleReserveVisits();
  assert.notEqual(patrol.reserveVisit.cityIndex,destination,"停留結束會輪訪下一個正式站點");

  // 仍有決議目標（即使現在未交火），也不是和平狀態；不搶走正常任務。
  wc.allianceJointTargets.set(wc.playerAlliance,{targetIndex:neutral.index,nextCheckAt:wc.time+60});
  assert.equal(wc.reserveVisitMovement(patrol,null),null);
  assert.equal(patrol.reserveVisit,null);
  assert.equal(patrol.mode,"guard");
  wc.allianceJointTargets.delete(wc.playerAlliance);
  wc.time+=30;
  wc.scheduleReserveVisits();
  assert.ok(patrol.reserveVisit, "決議結束後且恢復和平，可再次輪訪");
  a.alliedDefenseDamageUntil = wc.time + 15;
  assert.equal(wc.reserveVisitMovement(patrol,null),null);
  assert.equal(patrol.reserveVisit,null,"本城實際遇襲即停止巡訪");
  a.alliedDefenseDamageUntil = 0;
  wc.time += 20;
  wc.scheduleReserveVisits();
  assert.ok(patrol.reserveVisit);
  patrol.hp = patrol.max * 0.75;
  assert.equal(wc.reserveVisitMovement(patrol,null),null);
  assert.equal(patrol.reserveVisit,null,"受損後停止巡訪並交由既有整補");

  patrol.hp = patrol.max;
  wc.time += 20;
  wc.scheduleReserveVisits();
  assert.ok(patrol.reserveVisit);
  assert.ok(wc.deployAllianceJointReserve(wc.playerAlliance, neutral.index) > 0,"既有表決出兵仍能調派巡訪中部隊");
  assert.equal(wc.reserveVisitMovement(patrol,null),null);
  assert.equal(patrol.target,neutral.index);
  assert.equal(patrol.allianceOrderLocked,true);
  assert.equal(patrol.mode,"attack");
});

test("寒川城盟軍拖救：接上傷車後最後一座維修站失效，不會永久假裝拖救", () => {
  const {wc} = bootRealEngine(undefined,true);
  for (const unit of wc.units) unit.dead=true;
  wc.setAutoMuster(false);
  const home=wc.cities.find(c=>c.name==="寒川城");
  assert.ok(home && wc.joinPlayerAlliance(home));
  home.facilities=[];
  assert.ok(wc.addCityFacility(home,"repair"));
  const repair=home.facilities.find(f=>f.type==="repair");
  const candidates=[14,16,18,21,25,28,32,36,40];
  const roadside=candidates.map(d=>({x:home.x-d,z:home.z+5})).find(p=>
    wc.cityIsland(p)===wc.cityIsland(home) && Math.hypot(p.x-repair.x,p.z-repair.z)>7);
  assert.ok(roadside);
  const truck=Object.assign(wc.addUnit("recovery",true,roadside.x,roadside.z,true),
    {mode:"guard",guardCity:home.index,cooldown:1000});
  const victim=Object.assign(wc.addUnit("tank",false,roadside.x-1,roadside.z,true),
    {mode:"disabled",target:null,disabled:true,hp:1});
  wc.simulation(.03);
  assert.equal(truck.tow,victim);
  assert.equal(victim.towing,true);
  repair.hp=0;
  const old={x:victim.x,z:victim.z};
  for(let i=0;i<38;i++) wc.simulation(.25);
  assert.ok(truck.tow !== victim || Math.hypot(victim.x-old.x,victim.z-old.z)>3,
    "維修站失效後必須改派或解掛，不得無限維持同一對拖救");
  assert.equal(victim.enemy,false);
  assert.ok(wc.cityIsland(victim)===wc.cityIsland(home),"傷車仍留在事故所在陸地");
});

test("寒川城盟軍拖救：原維修站失效後可按陸路改送另一座盟城", () => {
  const {wc} = bootRealEngine(undefined,true);
  for (const unit of wc.units) unit.dead=true;
  wc.setAutoMuster(false);
  const home=wc.cities.find(c=>c.name==="寒川城");
  const island = wc.cityIsland(home);
  const nearby = wc.cities.filter(c=>c!==home && wc.cityIsland(c)===island)
    .sort((a,b)=>Math.hypot(a.x-home.x,a.z-home.z)-Math.hypot(b.x-home.x,b.z-home.z));
  const alternate=nearby[0], outsider=nearby.at(-1);
  for(const city of [home,alternate,outsider]) {
    city.facilities=[];
    city.stock=600;
    assert.ok(wc.addCityFacility(city,"repair"));
  }
  assert.ok(wc.joinPlayerAlliance(home));
  assert.ok(wc.joinPlayerAlliance(alternate));
  const original=home.facilities.find(f=>f.type==="repair");
  const alternateShop=alternate.facilities.find(f=>f.type==="repair");
  const roadside=Array.from({length:25},(_,i)=>({x:home.x-14-i,z:home.z+5}))
    .find(p=>wc.cityIsland(p)===island && Math.hypot(p.x-original.x,p.z-original.z)>7);
  assert.ok(roadside);
  const truck=Object.assign(wc.addUnit("recovery",true,roadside.x,roadside.z,true),
    {mode:"guard",guardCity:home.index,cooldown:1000});
  const victim=Object.assign(wc.addUnit("tank",false,roadside.x-1,roadside.z,true),
    {mode:"disabled",target:null,disabled:true,hp:1});
  wc.simulation(.03);
  assert.equal(truck.tow,victim);
  original.hp=0;
  const initialDistance=Math.hypot(truck.x-alternateShop.x,truck.z-alternateShop.z);
  for(let i=0;i<1000&&victim.disabled;i++) {
    wc.simulation(.125);
    assert.equal(wc.cityIsland(victim),island,"拖運不應把傷車丟進水裡或跨到別島");
  }
  assert.equal(victim.disabled,false,"另一個有路可達的維修站應接手；不能只清畫面狀態");
  assert.equal(victim.alliedRepairCity,alternate.index);
  assert.ok(initialDistance>10&&Math.hypot(truck.x-alternateShop.x,truck.z-alternateShop.z)<8);
  // 名冊第一座維修站不是實際卸車那座；傷車要留在安全抵達的工位維修。
  alternate.facilities.unshift({...alternateShop,x:alternateShop.x+65,z:alternateShop.z});
  const damage = victim.hp;
  for(let i=0;i<120&&victim.hp<=damage;i++) wc.simulation(.125);
  assert.ok(victim.hp>damage,"留在實際交接的維修站補修，不走回名冊中第一座");
  assert.ok(Math.hypot(victim.x-alternateShop.x,victim.z-alternateShop.z)<10);
});

test("動態威望：玩家與 AI 使用同一個兵力、治理及奪城規則；重佔不刷分，事件按遊戲時間衰減與讀檔保存", () => {
  const {wc, localStorageMock} = bootRealEngine(undefined,true);
  for(const u of wc.units) u.dead = true;
  const [ai, conquered, rival, autonomous, dependency] = wc.cities;
  for(const c of wc.cities) Object.assign(c,{owned:false, allianceId:undefined, aiSubordinate:false, uprising:false, abandoned:false});
  wc.joinPlayerAlliance(ai);
  wc.time = 72;
  const make = (enemy, home) => {
    const u=wc.addUnit("tank",enemy, home.x,home.z,true);
    if(enemy) Object.assign(u,{mode:"guard",guardCity:home.index});
    return u;
  };
  const troops = Array.from({length:9},()=>make(false,wc.base));
  const aiTroops = Array.from({length:9},()=>make(true,ai));
  for(const u of troops.slice(0,3)) u.alliedReserve = true;
  for(const u of aiTroops.slice(0,3)) u.alliedReserve = true;
  Object.assign(autonomous,{owned:true, autonomous:true, stability:85, hp:autonomous.max, stock:150, outpost:false});
  Object.assign(dependency,{owned:false, aiSubordinate:true, sovereignCity:ai.index, hp:dependency.max, stock:150, aiOutpost:false});
  const observed = p=>[p.force,p.government,p.reserves,p.captures,p.aid,p.missed];
  assert.deepEqual(observed(wc.prestigeBreakdown("player")),[3,2,4,0,0,0]);
  assert.deepEqual(observed(wc.prestigeBreakdown(ai)),[3,2,4,0,0,0]);

  wc.capture(conquered);
  assert.equal(wc.prestigeBreakdown("player").captures,3);
  wc.notePrestigeCapture("player",conquered);
  assert.equal(wc.prestigeBreakdown("player").captures,3);
  wc.occupyForCity(rival.index,aiTroops[0]);
  assert.equal(wc.prestigeBreakdown(ai).captures,3);
  wc.notePrestigeCapture(ai,rival);
  assert.equal(wc.prestigeBreakdown(ai).captures,3);

  for(const u of troops.slice(0,3)) u.hp = 1;
  for(const u of aiTroops.slice(0,3)) u.hp = 1;
  autonomous.stability = 73;
  dependency.stock = 99;
  wc.time += 120;
  assert.deepEqual(observed(wc.prestigeBreakdown("player")),[2,0,0,2,0,0]);
  assert.deepEqual(observed(wc.prestigeBreakdown(ai)),[2,0,0,2,0,0]);
  wc.save();
  const saved = JSON.parse(localStorageMock.getItem("warclash-save"));
  const read = campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:saved}));
  const loaded = bootRealEngine(read,true).wc;
  assert.equal(loaded.prestigeBreakdown("player").captures,2);
  assert.equal(loaded.prestigeBreakdown(loaded.cities[ai.index]).captures,2);
  loaded.notePrestigeCapture("player",loaded.cities[conquered.index]);
  assert.equal(loaded.prestigeBreakdown("player").captures,2,"重讀也不得重刷同一城");
  loaded.time += 240;
  assert.equal(loaded.prestigeBreakdown("player").captures,0);
});

test("真正遇襲且有安全可達兵力：未援每場只扣一次；平亂、無路、無兵與自衛均不扣，重載不重扣", () => {
  const {wc, localStorageMock} = bootRealEngine(undefined,true);
  for(const u of wc.units) u.dead=true;
  const hq = wc.headquartersDefenseSite();
  const island=wc.cityIsland(hq), [ally,rival,home]=wc.cities;
  for(const c of wc.cities) Object.assign(c,{_island:null,allianceId:undefined,x:c.x+5000,z:c.z+5000});
  const set=(c,x,z,owned=false)=>Object.assign(c,{x:hq.x+x,z:hq.z+z,_island:island,owned,abandoned:false,
    uprising:false,aiOutpost:false,aiSubordinate:false,_nearestCityDist:100,_defHullCache:null,harborOutpost:null,buildingLots:[]});
  set(ally,76,20);set(rival,119,70);set(home,-88,20,true);
  assert.ok(wc.joinPlayerAlliance(ally));
  wc.time=100;
  const troop=wc.addUnit("tank",false,hq.x+46,hq.z+16,true);
  const threat=()=>wc.rivalMissions.set(rival.index,{source:rival.index,target:ally.index,phase:"attack",deadline:1000});
  const record=()=>wc.prestigeBreakdown("player").missed;
  const check=()=>wc.updateAllianceDefense(true);
  check();
  wc.time+=40;
  check();
  assert.equal(record(),0,"無真正威脅，不扣");
  threat();
  check();
  wc.time+=35;
  check();
  assert.equal(record(),0);
  wc.time+=1;
  check();
  assert.equal(record(),3);
  wc.time+=40;
  check();
  assert.equal(record(),3,"同一次真實攻擊不能重扣");
  wc.save();
  const saved=JSON.parse(localStorageMock.getItem("warclash-save"));
  const read=campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:saved}));
  assert.equal(read.allianceDiplomacy.player.prestigeIgnoredThreats[ally.index],true);
  wc.rivalMissions.clear(); check(); // 第一場戰鬥結束
  threat(); troop.disabled=true; check(); wc.time+=40;check();
  assert.equal(record(),3,"沒有可派部隊，不扣");
  troop.disabled=false;
  const old=troop.x;
  troop.x+=5000;
  check();wc.time+=40;check();
  assert.ok(record()<=3,"沒有經驗證安全陸路，不扣");
  troop.x=old;
  home.alliedDefenseDamageUntil=wc.time+500;
  check();wc.time+=40;check();
  assert.ok(record()<=3,"正在自衛不扣");
  home.alliedDefenseDamageUntil=0;
  check();
  const before=record();
  wc.time+=36;
  check();
  assert.equal(record(),before+3,"另一次事件才可扣分");
});

test("AI 城也逾期未援扣威望；首領選票的候選總分及分項更新，不改已投選票或票重", () => {
  const {wc} = bootRealEngine(undefined,true);
  for(const u of wc.units) u.dead=true;
  const island=wc.cityIsland(wc.base), [source,destination,rival,other]=wc.cities;
  for(const c of wc.cities) Object.assign(c,{_island:null,allianceId:undefined,x:c.x+5000,z:c.z+5000});
  const put=(c,x,z)=>Object.assign(c,{x:wc.base.x+x,z:wc.base.z+z,_island:island,owned:false,
    allianceId:undefined,abandoned:false,uprising:false,aiSubordinate:false,aiOutpost:false,
    _nearestCityDist:100,_defHullCache:null,harborOutpost:null,buildingLots:[]});
  put(source,38,15); put(destination,75,20); put(rival,128,84); put(other,-78,20);
  assert.ok(wc.joinPlayerAlliance(source));
  destination.allianceId = wc.playerAlliance;
  for(let i=0;i<3;i++) {
    const u=wc.addUnit("tank",true,source.x+i,source.z,true);
    Object.assign(u,{mode:"guard",guardCity:source.index});
  }
  wc.rivalMissions.set(rival.index,{source:rival.index,target:destination.index,phase:"attack",deadline:500});
  wc.alliedDefenseCalls.set(destination.index,200);
  wc.time=80;
  wc.trackIgnoredPrestige(new Set([destination.index])); // 測試 AI 這次沒有執行通常的自動派援。
  wc.time+=36;
  wc.trackIgnoredPrestige(new Set([destination.index]));
  assert.equal(wc.prestigeBreakdown(source).missed,3);
  assert.equal(wc.prestigeBreakdown("player").missed,0,"沒有可派兵的玩家不扣分");

  const vote=wc.startAllianceVote(wc.playerAlliance,"leader","player",{playerChoice:String(source.index)});
  assert.ok(vote);
  const option=vote.options.find(o=>o.leaderId===source.index);
  assert.match(option.prestigeDetail,/未援 −3/);
  const original=option.diplomacyScore;
  wc.notePrestigeCapture(source,other);
  wc.time+=2;
  wc.updateActiveAllianceVotes();
  assert.equal(option.diplomacyScore, original+3);
  assert.match(option.prestigeDetail,/奪城 \+3/);
  assert.equal(vote.votes.player,String(source.index));
  assert.equal(vote.voterRoster.find(v=>v.id===source.index).weight,1);
});

test("外交戰術欄：外盟衝突和交戰顯示不同原因，未偵查不封鎖申請", () => {
  const {wc, mockDoc} = bootRealEngine();
  const [ally, rival, rivalPeer, independent] = wc.cities;
  assert.ok(wc.joinPlayerAlliance(ally, true));
  Object.assign(rival, {allianceId:rival.index, scouted:false, stock:500});
  Object.assign(rivalPeer, {allianceId:rival.index});
  Object.assign(independent, {allianceId:null, scouted:false, stock:500});
  wc.money = 4000;
  const button = mockDoc.getElementById("inviteally");
  const reason = mockDoc.getElementById("alliance-application-reason");
  const select = (city) => wc.selectCity(city.index);
  select(rival);
  assert.equal(button.hidden, false);
  assert.equal(button.disabled, true);
  assert.equal(reason.hidden, false);
  assert.equal(button.textContent, "對方已屬其他聯盟");
  assert.ok(reason.textContent.includes(wc.getAllianceName(rival.index)));
  button.click();
  assert.equal(wc.playerDiplomacy.application, undefined);
  button.onclick();
  assert.equal(mockDoc.getElementById("toast").textContent, reason.textContent, "事件層仍使用同一個具體原因");
  wc.units.push({enemy:false, dead:false, target:independent.index, mode:"suppress"});
  select(independent);
  assert.equal(button.textContent, "我方正對該城出兵");
  assert.equal(button.disabled, true);
  wc.units.pop();
  ally.owned = true; // 保持盟籍設定，模擬我方直轄城市被第三方攻打。
  wc.rivalMissions.set(independent.index, {source:independent.index, target:ally.index, phase:"attack"});
  select(independent);
  assert.equal(button.textContent, "對方正攻打我方");
  assert.equal(button.disabled, true);
  wc.rivalMissions.clear();
  ally.owned = false;
  select(independent);
  assert.equal(button.disabled, false);
  assert.equal(reason.hidden, true);
  assert.equal(independent.scouted, false);
  button.click();
  assert.equal(wc.playerDiplomacy.application?.city, independent.index);
  assert.equal(button.textContent, "結盟申請待回覆");
  assert.equal(button.disabled, true);
  select(rivalPeer);
  assert.equal(button.textContent, "對方已屬其他聯盟");
  wc.time += 12;
  wc.updateDiplomaticCommitments();
  assert.ok(wc.activePlayerAlly(independent));
});

test("外交戰術欄：未加入聯盟時可以申請加入未偵查獨立城邦的既有聯盟", () => {
  const {wc, mockDoc} = bootRealEngine();
  const [city, peer] = wc.cities;
  Object.assign(city, {allianceId:city.index, scouted:false, stock:500});
  Object.assign(peer, {allianceId:city.index});
  wc.money = 4000;
  wc.selectCity(city.index);
  const button = mockDoc.getElementById("inviteally");
  assert.equal(button.disabled, false);
  assert.match(button.textContent, /申請結盟/);
  button.click();
  assert.equal(wc.playerDiplomacy.application?.city, city.index);
  wc.time += 12;
  wc.updateDiplomaticCommitments();
  assert.equal(wc.playerAlliance, city.index);
  assert.ok(wc.activePlayerAlly(peer));
});

test("外交：寒川城最後盟友確實退盟後，玩家既有聯盟仍可邀其加入", () => {
  const {wc, mockDoc} = bootRealEngine(undefined, true);
  const hanchuan = wc.cities.find((c) => c.name === "寒川城");
  assert.ok(hanchuan);
  const [ally, formerPeer] = wc.cities.filter((c) => c !== hanchuan);
  assert.ok(wc.joinPlayerAlliance(ally, true));
  const old = formerPeer.index;
  Object.assign(hanchuan, {allianceId:old, stock:500, scouted:false});
  formerPeer.allianceId = old;
  formerPeer.alliedDefenseDamageUntil = 300;
  wc.alliedDefenseCalls.set(formerPeer.index, 300);
  wc.money = 4000;
  const button = mockDoc.getElementById("inviteally");
  const explanation = mockDoc.getElementById("alliance-application-reason");
  wc.selectCity(hanchuan.index);
  assert.equal(button.textContent, "對方已屬其他聯盟");
  for (const t of [30, 60, 90, 120]) { wc.time = t; wc.updateDiplomaticCommitments(); }
  assert.equal(formerPeer.allianceId, undefined, "最後盟友從真實外交流程完成退盟");
  assert.equal(hanchuan.allianceId, old, "舊欄位仍是原 ID");
  assert.equal(wc.getAllianceName(old), "", "原聯盟已經沒有足夠成員");
  wc.selectCity(hanchuan.index);
  assert.equal(button.disabled, false, "不能讓已解散聯盟的舊 ID 阻擋申請");
  const cityFee = wc.allianceJoiningFee(hanchuan);
  button.click();
  assert.equal(wc.playerDiplomacy.application?.city, hanchuan.index);
  wc.time += 12;
  wc.updateDiplomaticCommitments();
  assert.ok(wc.activePlayerAlly(hanchuan));
  assert.equal(hanchuan.stock, 500 - cityFee, "按仍獨立的城邦收取正常入盟費");
  wc.selectCity(formerPeer.index);
  assert.equal(button.disabled, true);
  assert.equal(button.textContent, "對方退盟冷卻中");
  assert.match(explanation.textContent, /168 秒/);
  wc.time = 300;
  wc.selectCity(formerPeer.index);
  assert.equal(button.disabled, false, "是自己退盟時，正常冷卻會到期");
});

test("灰石鎮偵查按鈕完成後，戰報區分城鎮耐久與駐軍支數", () => {
  const {wc,mockDoc}=bootRealEngine(undefined,true);
  const city=wc.cities.find(c=>c.name==="灰石鎮");
  assert.ok(city && !city.owned);
  city.scouted=false;
  city.fort=80;
  city.hp=180;
  wc.money=400;
  wc.selectCity(city.index);
  mockDoc.getElementById("scout").click();
  assert.equal(wc.money,300);
  assert.match(mockDoc.getElementById("toast").textContent,/4 秒後回報/);
  for(let step=0;step<42;step++) wc.simulation(.1);
  assert.equal(city.scouted,true);
  const msg=mockDoc.getElementById("toast").textContent;
  assert.match(msg,/灰石鎮偵查完成：工事耐久 80，城鎮耐久 180／\d+/);
  assert.doesNotMatch(msg,/守軍 180/);
});

function facilityFightFixture() {
  const ctx = bootRealEngine(undefined,true), {wc} = ctx;
  for (const unit of wc.units) unit.dead = true;
  const city = wc.cities.find(c => !c.owned && c.facilities.some(f => f.type === "factory") &&
    Math.hypot(c.x-wc.base.x,c.z-wc.base.z)>120);
  Object.assign(city,{owned:false,scouted:true,allianceId:undefined,fort:2000,maxfort:2000,
    abandoned:false,uprising:false,reserveRoster:[],stock:0});
  const factory = city.facilities.find(f=>f.type==="factory");
  return {...ctx,city,factory};
}
test("建築命中分流：實際玩家城砲戰只傷工事、敵襲可傷害未受保護的功能設施",()=>{
  const {wc,city,factory} = facilityFightFixture();
  wc.setDefenseRaids(false);
  const attacker=wc.addUnit("tank",false,city.x+8,city.z+4,true);
  Object.assign(attacker,{mode:"suppress",target:city.index});
  const oldFort=city.fort, oldFacility=factory.hp;
  for(let i=0;i<44;i++) wc.simulation(1/20);
  assert.ok(city.fort<oldFort,"城防懲罰與攻城炮手真實執行");
  assert.equal(factory.hp,oldFacility,"壓制工事不是命中廠房；功能設施不能假報中彈");
  assert.equal(wc.facilityCombatMarks.size,0,"不把城市工事受損標成設施被打");

  attacker.dead=true;
  const placed=wc.addBuilding("repair",city.x+4,city.z);
  const startingHp=placed.hp;
  const owner=wc.cities.find(c=>!c.owned&&c!==city);
  const addRaid=(facility,id)=>[0,1].map(i=>Object.assign(wc.addUnit("tank",true,facility.x+1+i,facility.z,true),
    {mode:"raid",raidGroup:id,guardCity:owner.index,target:null}));
  const raiders = addRaid(placed,1234);
  wc.setDefenseRaids(true);
  for(let i=0;i<44;i++) wc.simulation(1/20);
  assert.ok(raiders.some(u=>u.ammo<wc.specs.tank.ammo));
  assert.ok(placed.hp<startingHp && placed.hp>0,"實際命中操作設施");
  wc.positionFacilityCombatMarks(1000,true);
  const marker=wc.facilityCombatMarks.get(placed);
  assert.match(marker.caption.textContent,/維修/);
  assert.equal(marker.status.textContent,`受擊 · ${Math.ceil(placed.hp)} / ${placed.max}`);
  assert.equal(wc.battleLogEntries.filter(e=>e.rawText.includes("設施遭到命中：") && e.rawText.includes("維修")).length,1);
});

test("敵軍命中會停用玩家建造的真實建築",()=>{
  const {wc,city} = facilityFightFixture();
  const owner=wc.cities.find(c=>!c.owned&&c!==city);
  const addRaid=(facility,id)=>[0,1].map(i=>Object.assign(wc.addUnit("tank",true,facility.x+1+i,facility.z,true),
    {mode:"raid",raidGroup:id,guardCity:owner.index,target:null}));
  wc.setDefenseRaids(true);
  const placed=wc.addBuilding("factory",city.x+4,city.z);
  placed.hp=12;
  addRaid(placed,2234);
  for(let i=0;i<44;i++) wc.simulation(1/20);
  assert.equal(placed.hp,0);
  assert.match(wc.facilityCombatMarks.get(placed).status.textContent,/已摧毀 · 0/);
  assert.ok(wc.buildings.includes(placed) && placed.foundation?.parent && !placed.mesh.visible,
    "被摧毀的設施保留原址地基，正常模型停用");
  assert.equal(wc.isBuildingPowered(placed),false);

});
test("接管的城市內功能設施：使用真實戰場座標命中，及時停用並標示",()=>{
  const {wc,city,factory} = facilityFightFixture();
  const owner=wc.cities.find(c=>!c.owned&&c!==city);
  city.owned=true;
  factory.hp=83;
  wc.setDefenseRaids(true);
  for(const i of [1,2]) Object.assign(wc.addUnit("tank",true,factory.x+i,factory.z,true),
    {mode:"raid",raidGroup:3234,guardCity:owner.index,target:null});
  let shot;
  for(let i=0;i<30&&!shot;i++) {
    wc.simulation(.02);
    shot = wc.shots.find(p=>Math.hypot(p.end.x-factory.x,p.end.z-factory.z)<.01);
  }
  assert.ok(shot,"子模型的本地座標不能被誤用為戰場命中點");
  assert.ok(shot.duration<1,"鄰近施設不能在數十秒後才結算中彈");
  for(let i=0;i<44;i++) wc.simulation(1/20);
  assert.ok(factory.hp<=0,"接管的嵌入式城市工廠也真正失去耐久");
  assert.equal(factory.mesh.visible,false);
  assert.match(wc.facilityCombatMarks.get(factory).caption.textContent,/兵工廠/);
  assert.ok(wc.battleLogEntries.some(e=>e.rawText.includes(`設施已摧毀：${city.name} · 兵工廠`)));
  wc.time+=8;
  wc.positionFacilityCombatMarks(1e9,true);
  assert.equal(wc.facilityCombatMarks.size,0,"圖標不會永久留在場上");
});

test("世界戰役：AI 修復原址維修中心需付庫存和工期，受攻及存讀不會跳工，也不重複發車", () => {
  let {wc,localStorageMock}=bootRealEngine(undefined,true);
  const city=wc.cities.find(c=>c.facilities.some(f=>f.type==="repair" && f.localRescuePost));
  const id=city.index;
  const repair=city.facilities.find(f=>f.type==="repair");
  const location=[repair.x,repair.z];
  wc.updateReserveGarrisons();
  assert.equal(wc.units.filter(u=>!u.dead && u.type==="recovery" && u.guardCity===id).length,1);
  repair.hp=0;
  city.stock=50;
  wc.time=12; wc.updateRivalCityEconomy();
  assert.equal(city.aiFacilityWork,undefined,"城庫不足不能開工");
  assert.equal(repair.hp,0);
  city.stock=490;
  wc.time=24; wc.updateRivalCityEconomy();
  assert.equal(city.aiFacilityWork?.type,"repair");
  assert.equal(city.aiFacilityWork?.remaining,24);
  assert.equal(repair.hp,0,"付費後仍需工期");
  assert.ok(city.stock<490-wc.buildSpecs.repair.cost*.8+100,"成本出自城市庫存而不是玩家資金");
  city.alliedDefenseDamageUntil=38;
  wc.time=36; wc.updateRivalCityEconomy();
  assert.equal(city.aiFacilityWork.remaining,24,"受攻不消耗工期");
  wc.time=48; wc.updateRivalCityEconomy();
  assert.equal(city.aiFacilityWork.remaining,12);
  const stockAtSave=city.stock;
  wc.save();
  const saved=campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,
    campaign:JSON.parse(localStorageMock.getItem("warclash-save"))}));
  ({wc}=bootRealEngine(saved,true));
  const restored=wc.cities[id], restoredRepair=restored.facilities.find(f=>f.type==="repair");
  assert.equal(restored.aiFacilityWork.remaining,12);
  assert.equal(restored.stock,stockAtSave);
  assert.equal(restoredRepair.hp,0);
  wc.time=60; wc.updateRivalCityEconomy();
  assert.equal(restoredRepair.hp,restoredRepair.max);
  assert.deepEqual([restoredRepair.x,restoredRepair.z],location);
  assert.equal(restored.facilities.filter(f=>f.type==="repair").length,1);
  wc.updateReserveGarrisons();
  assert.equal(wc.units.filter(u=>!u.dead && u.type==="recovery" && u.guardCity===id).length,1);
});

test("世界戰役：AI 缺必要設施才在原生地圖找空陸地施工，保留位置、庫存和玩家建設權", () => {
  let {wc,localStorageMock}=bootRealEngine(undefined,true);
  const target=wc.cities.find(c=>!c.facilities.some(f=>f.type==="factory") &&
    c.facilities.some(f=>["supply","arms","refinery"].includes(f.type)) &&
    wc.cityTrainingFacility(c,"infantry") && wc.cityTrainingHasPower(c,{type:"factory"}) && wc.findAiCityFacilitySite(c));
  assert.ok(target,"必須從未重排的世界地圖找到真實城鎮");
  const ordinary=wc.cities.find(c=>c!==target && c.facilities.some(f=>f.type==="repair"));
  const defeated=wc.cities.find(c=>c!==target && c!==ordinary && c.facilities.some(f=>f.type==="repair"));
  const uprising=wc.cities.find(c=>c!==target && c!==ordinary && c!==defeated && c.facilities.some(f=>f.type==="repair"));
  const findShop=c=>c.facilities.find(f=>f.type==="repair");
  Object.assign(ordinary,{owned:true,autonomous:false,stock:500});
  Object.assign(defeated,{hp:0,stock:500});
  Object.assign(uprising,{owned:true,autonomous:true,uprising:true,stock:500});
  for(const city of [ordinary,defeated,uprising]) findShop(city).hp=0;
  target.stock=500;
  target.fortressTier=2; // 遊戲既有的 AI 升格條件；不移動城市、不改變任何地形。
  const id=target.index, allowance=wc.money;
  const projectStart=120+id%7*12;
  wc.time=projectStart; wc.updateRivalCityEconomy();
  assert.equal(target.aiFacilityWork?.type,"factory");
  assert.equal(target.facilities.some(f=>f.type==="factory"),false,"不瞬間新增");
  for(const city of [ordinary,defeated,uprising]) {
    assert.equal(city.aiFacilityWork,undefined);
    assert.equal(findShop(city).hp,0);
  }
  assert.equal(wc.money,allowance,"獨立或自治規則都不能更動玩家資金");
  wc.time=projectStart+12; wc.updateRivalCityEconomy();
  wc.time=projectStart+24; wc.updateRivalCityEconomy();
  const facility=target.facilities.find(f=>f.type==="factory");
  assert.ok(facility?.hp===facility.max);
  assert.notEqual(facility.x,target.x);
  assert.equal(wc.cityIsland(facility),wc.cityIsland(target));
  assert.ok(Math.hypot(facility.x-target.x,facility.z-target.z)<=56);
  assert.ok(target.facilities.every(f=>f===facility || Math.hypot(f.x-facility.x,f.z-facility.z)>=8));
  const point=[facility.x,facility.z];
  wc.save();
  const saved=campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,
    campaign:JSON.parse(localStorageMock.getItem("warclash-save"))}));
  ({wc}=bootRealEngine(saved,true));
  const matches=wc.cities[id].facilities.filter(f=>f.type==="factory");
  assert.equal(matches.length,1);
  assert.deepEqual([matches[0].x,matches[0].z],point);
  assert.equal(wc.cities[id].stock,saved.cities[id].stock);
});


test("世界戰役：發電站完工後才補足低電力，讓城庫另排補給站", () => {
  const {wc}=bootRealEngine(undefined,true);
  const city=wc.cities.find(c=>!c.facilities.some(f=>f.type==="power") &&
    !c.facilities.some(f=>["supply","refinery","arms"].includes(f.type)) &&
    wc.cityTrainingFacility(c,"infantry") && wc.aiLocalInfrastructurePower(c)<5 && wc.findAiCityFacilitySite(c));
  assert.ok(city,"使用真實開局設施及地形，不重排世界");
  city.fortressTier=2;
  city.stock=490;
  const projectStart=120+city.index%7*12;
  wc.time=projectStart; wc.updateRivalCityEconomy();
  assert.equal(city.aiFacilityWork?.type,"power");
  assert.equal(city.facilities.some(f=>f.type==="supply"),false);
  wc.time=projectStart+12; wc.updateRivalCityEconomy();
  wc.time=projectStart+24; wc.updateRivalCityEconomy();
  assert.ok(city.facilities.some(f=>f.type==="power" && f.hp>0));
  assert.ok(wc.aiLocalInfrastructurePower(city)>=5);
  assert.equal(city.facilities.some(f=>f.type==="supply"),false);
  city.stock=490;
  wc.time=projectStart+36; wc.updateRivalCityEconomy();
  assert.equal(city.aiFacilityWork?.type,"supply");
  wc.time=projectStart+48; wc.updateRivalCityEconomy();
  wc.time=projectStart+60; wc.updateRivalCityEconomy();
  assert.ok(city.facilities.some(f=>f.type==="supply" && f.hp>0));
});

function hanchuanRecoveryCourse(dx, dz, blocked = false) {
  const {wc} = bootRealEngine(undefined, true);
  const home = wc.cities.find(c => c.name === "寒川城");
  assert.ok(home);
  const station = home.facilities.find(f => f.type === "repair");
  assert.equal(station?.hp,500,"以地圖正常產生且完好無損的維修站測試");
  const island = wc.cityIsland(home);
  wc.joinPlayerAlliance(home,true);
  wc.setDefenseRaids(false);
  for (const u of wc.units) u.dead=true;
  if (blocked) {
    // 人為重現真正沒有通路的路障，只在測試中封住維修範圍，不挪動或破壞維修站。
    home.districtHalfWidth = Math.max(home.districtHalfWidth, Math.abs(station.x-home.x)+13);
    home.districtHalfDepth = Math.max(home.districtHalfDepth, Math.abs(station.z-home.z)+13);
    home.buildingLots.push({x:station.x-home.x,z:station.z-home.z,halfWidth:12,halfDepth:12});
    assert.equal(wc.isLandPointBlocked({x:station.x+5,z:station.z},station.x+5,station.z,0,0),true);
  }
  const origin={x:home.x+dx,z:home.z+dz};
  const truck=Object.assign(wc.addUnit("recovery",true,origin.x,origin.z,true),{mode:"guard",guardCity:home.index});
  const wreck=Object.assign(wc.addUnit("tank",false,origin.x-1,origin.z,true),{mode:"disabled",disabled:true,hp:1});
  return {wc,home,station,island,truck,wreck};
}
test("寒川城拖救窄路：完好維修站的回程卡住後實際沿街廓繞行，不瞬移", () => {
  const {wc,station,island,truck,wreck}=hanchuanRecoveryCourse(5.4,-9.1);
  wc.simulation(.125);
  assert.equal(truck.tow,wreck);
  assert.equal(wreck.towing,true);
  let tookDetour=false, detourMoves=0;
  for(let i=0;i<300&&wreck.disabled;i++) {
    const from={x:truck.x,z:truck.z}, cargoFrom={x:wreck.x,z:wreck.z};
    const escaping=!!truck.towLocalDetour;
    tookDetour ||= escaping;
    wc.simulation(.125);
    const step=Math.hypot(truck.x-from.x,truck.z-from.z);
    assert.ok(step<=wc.specs.recovery.speed*.125+1e-7,"拖車不得比正常速度更快");
    if(escaping&&step>1e-8&&wreck.disabled) {
      detourMoves++;
      assert.equal(wc.cityIsland(truck),island);
      assert.equal(wc.cityIsland(wreck),island);
      assert.ok(worldMod.worldLandClear(island,from,truck));
      assert.ok(worldMod.worldLandClear(island,cargoFrom,wreck));
      for (const boundary of truck.landAvoidance?.hazards ?? []) {
        assert.equal(wc.warningZoneIntersects(from,truck,boundary),false);
        assert.equal(wc.warningZoneIntersects(cargoFrom,wreck,boundary),false);
      }
      assert.ok(Math.abs((truck.x-from.x)-(wreck.x-cargoFrom.x))<1e-7 &&
        Math.abs((truck.z-from.z)-(wreck.z-cargoFrom.z))<1e-7,"傷車與拖車同速連續移動");
    }
  }
  assert.ok(tookDetour && detourMoves>8,"普通路線卡住後走過多個有效物理步驟");
  assert.equal(wreck.disabled,false,"安全繞行後完成卸車");
  assert.ok(Math.hypot(truck.x-station.x,truck.z-station.z)<=5.5);
  assert.equal(station.hp,500);
});
test("寒川城拖救窄路：完好維修站若確實無通路，仍解掛等待而不穿越障礙", () => {
  const {wc,station,island,truck,wreck}=hanchuanRecoveryCourse(5.4,-9.1,true);
  wc.simulation(.125);
  assert.equal(truck.tow,wreck);
  let tookDetour=false;
  for(let i=0;i<120&&truck.tow;i++) {
    wc.simulation(.125);
    tookDetour ||= !!truck.towLocalDetour;
  }
  assert.equal(tookDetour,false,"局部搜索找不到完整合法路徑不得開啟強制繞行");
  assert.equal(truck.tow,null);
  assert.equal(wreck.towing,false);
  assert.equal(wreck.disabled,true);
  assert.equal(wc.cityIsland(wreck),island);
  assert.equal(station.hp,500);
  assert.equal(truck.recoveryStoppedNotice?.text,"拖救路線受阻");
  assert.equal(wreck.beingTowed,false);
  const stopped={x:wreck.x,z:wreck.z};
  for(let i=0;i<24;i++) wc.simulation(.125);
  assert.equal(truck.tow,null,"不能下一秒就重覆嘗試同一路線");
  assert.equal(wreck.x,stopped.x);
  assert.equal(wreck.z,stopped.z);
});

test("王國和正式盟城以本地訓練營與庫存排程，不再立刻增加預備數字", () => {
  const { wc } = bootRealEngine(undefined, true);
  const ai = wc.cities.find(c => c.facilities.some(f => f.type === "camp" && f.hp > 0));
  const ally = wc.cities.find(c => c !== ai && c.facilities.some(f => f.type === "camp" && f.hp > 0));
  assert.ok(ai && ally && wc.joinPlayerAlliance(ally));
  for (const u of wc.units) u.dead = true;
  for (const c of [ai,ally]) Object.assign(c,{reserveRoster:[],stock:500});
  wc.time += 13;
  wc.updateRivalCityEconomy();
  for (const c of [ai,ally]) {
    assert.equal(c.cityTraining?.type,"infantry");
    assert.equal(c.cityTraining.remaining,12);
    assert.equal(c.reserveRoster.length,0);
  }
  assert.ok(!wc.units.some(u=>!u.dead&&(u.guardCity===ai.index || u.guardCity===ally.index)));
  wc.updateCityGroundTraining(11);
  for (const c of [ai,ally]) assert.equal(c.cityTraining.remaining,1);
  wc.updateCityGroundTraining(1);
  for (const c of [ai,ally]) {
    const troops = wc.units.filter(u=>!u.dead&&u.guardCity===c.index);
    assert.equal(troops.length,1);
    assert.equal(troops[0].type,"infantry");
    assert.equal(troops[0].enemy,true);
    assert.equal(troops[0].originCity,c.index);
    assert.equal(wc.cityIsland(troops[0]),wc.cityIsland(c));
    const camp=c.facilities.find(f=>f.type==="camp"&&f.hp>0);
    assert.ok(Math.hypot(troops[0].x-camp.x,troops[0].z-camp.z)<=5.1);
    assert.equal(c.cityTraining,undefined);
  }
});

test("直轄城不按鈕也會自動補充陸軍，保留本城庫存、總部編制及設施規則", () => {
  const {wc,mockDoc}=bootRealEngine(undefined,true);
  for(const u of wc.units) u.dead=true;
  const candidates=wc.cities.filter(c=>c.facilities.some(f=>f.type==="camp"&&f.hp>0));
  const [city,post,halt,low]=candidates;
  assert.ok(low);
  for(const c of [city,post,halt,low]) Object.assign(c,{owned:true,autonomous:false,abandoned:false,uprising:false,
    outpost:false,stock:500,reserveRoster:[]});
  post.outpost=true;
  halt.uprising=true;
  low.stock=0;
  wc.time=12;
  wc.updateRivalCityEconomy();
  wc.selectCity(city.index);
  assert.equal(city.cityTraining?.type,"infantry");
  assert.equal(city.cityTraining.remaining,12);
  assert.equal(city.stock,440,"只用本城庫存付款");
  assert.match(mockDoc.getElementById("citytrainingstatus").textContent,/剩 12 秒.*陸軍自動補充已啟用/);
  for(const c of [post,halt,low]) assert.equal(c.cityTraining,undefined);
  assert.equal(post.aiFacilityWork,undefined,"據點不會被自動蓋設施");
  low.abandoned=true;
  const owns=()=>wc.units.filter(u=>!u.dead&&!u.enemy&&u.originCity===city.index);
  wc.updateCityGroundTraining(11.9);
  assert.equal(owns().length,0);
  wc.updateCityGroundTraining(.2);
  assert.equal(owns().length,1);
  assert.equal(wc.cityIsland(owns()[0]),wc.cityIsland(city));
  for(let i=0;i<3;i++) Object.assign(wc.addUnit("tank",false,city.x,city.z,true),{
    guardCity:city.index,originCity:city.index,disabled:i===0});
  wc.time=24;
  wc.updateRivalCityEconomy();
  wc.updateUI();
  assert.equal(city.cityTraining,undefined,"平時目標計入尚待救援的原有部隊");
  assert.match(mockDoc.getElementById("citytrainingstatus").textContent,/已達平時補充目標 4[/]4 支/);
  Object.assign(low,{abandoned:false,stock:500});
  // 填滿軍令線的預留槽，未達平時守備目標也不得占掉玩家的四個空額。
  for(let j=wc.friendlyCount();j<wc.armyLimit()-4;j++) wc.addUnit("tank",false,wc.base.x,wc.base.z,true);
  wc.time=36;
  wc.updateRivalCityEconomy();
  wc.selectCity(low.index);
  assert.equal(low.cityTraining,undefined);
  assert.match(mockDoc.getElementById("citytrainingstatus").textContent,/保留全軍 4 個編制給玩家/);
});

test("自治與直轄生產等營區、供電與遊戲時間，便攜存檔保留訂單且不重複扣款", () => {
  const original=bootRealEngine(undefined,true);
  const {wc,mockDoc,localStorageMock}=original;
  for(const unit of wc.units) unit.dead=true;
  const city=wc.cities.find(c=>c.facilities.some(f=>f.type==="camp") && wc.cityIsland(c));
  const autonomous=wc.cities.find(c=>c!==city && c.facilities.some(f=>f.type==="camp"));
  assert.ok(city&&autonomous);
  Object.assign(city,{owned:true,autonomous:false,abandoned:false,uprising:false,stock:500,reserveRoster:[]});
  Object.assign(autonomous,{owned:true,autonomous:true,abandoned:false,uprising:false,stock:300,reserveRoster:[]});
  wc.selectCity(city.index);
  wc.updateAutonomousSupport();
  assert.ok(!wc.units.some(u=>!u.dead&&u.autonomousHome===autonomous.index),"自治城不能臨時生成兵員");
  wc.time += 13;
  wc.updateRivalCityEconomy();
  wc.updateUI();
  assert.equal(city.cityTraining?.type,"infantry");
  assert.equal(city.stock,440);
  assert.match(mockDoc.getElementById("citytrainingstatus").textContent,/剩 12 秒/);
  assert.ok(autonomous.cityTraining);
  assert.ok(!wc.units.some(u=>!u.dead&&u.autonomousHome===autonomous.index));
  wc.updateCityGroundTraining(5);
  assert.equal(city.cityTraining.remaining,7);
  const camp=city.facilities.find(f=>f.type==="camp");
  const hp=camp.hp;
  camp.hp=0;
  wc.updateCityGroundTraining(10);
  assert.equal(city.cityTraining.remaining,7,"設施失效時不得縮短剩餘時間");
  camp.hp=hp;
  city.uprising=true;
  wc.updateCityGroundTraining(5);
  assert.equal(city.cityTraining.remaining,7);
  city.uprising=false;
  wc.save();
  const state=campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:JSON.parse(localStorageMock.getItem("warclash-save"))}));
  const restored=bootRealEngine(state,true).wc;
  const reloadCity=restored.cities[city.index];
  assert.equal(reloadCity.cityTraining.remaining,7);
  const stock=reloadCity.stock;
  restored.updateCityGroundTraining(7);
  assert.equal(reloadCity.stock,stock);
  assert.equal(reloadCity.cityTraining,undefined);
  assert.ok(restored.units.some(u=>!u.dead&&!u.enemy&&u.guardCity===city.index&&u.originCity===city.index&&u.type==="infantry"));
  assert.ok(restored.units.some(u=>!u.dead&&!u.enemy&&u.autonomousHome===autonomous.index));
});

test("本地兵工廠缺電不製造坦克，換方不承接原方未完工裝甲", () => {
  const {wc}=bootRealEngine(undefined,true);
  for(const unit of wc.units) unit.dead=true;
  const city=wc.cities.find(c=>c.facilities.some(f=>f.type==="factory"&&f.hp>0 && wc.cityIsland(f)===wc.cityIsland(c)));
  assert.ok(city);
  Object.assign(city,{owned:true,autonomous:false,uprising:false,abandoned:false,stock:500,civicBuildings:[]});
  for(const f of city.facilities) if(f.type==="power") f.hp=0;
  assert.equal(wc.queueCityGroundTraining(city,"tank"),false);
  assert.equal(city.stock,500);
  if (!city.facilities.some(f=>f.type==="power")) assert.ok(wc.addCityFacility(city,"power"));
  for(const f of city.facilities) if (f.type==="power") f.hp=f.max;
  assert.equal(wc.queueCityGroundTraining(city,"tank"),true);
  assert.equal(city.stock,380);
  assert.equal(city.cityTraining.remaining,20);
  wc.updateCityGroundTraining(19);
  assert.equal(city.cityTraining.remaining,1);
  city.owned=false;
  wc.updateCityGroundTraining(1);
  assert.equal(city.cityTraining,undefined);
  assert.ok(!wc.units.some(u=>!u.dead&&u.originCity===city.index));
});

test("玩家用建設列增設的同城訓練營可排程；編制暫滿時不強塞部隊", () => {
  const {wc}=bootRealEngine(undefined,true);
  for(const unit of wc.units) unit.dead=true;
  const city=wc.cities.find(c => wc.cityIsland(c) && Math.hypot(c.x-wc.base.x,c.z-wc.base.z)>70);
  for(const other of wc.cities) other.owned=false;
  Object.assign(city,{owned:true,autonomous:false,uprising:false,abandoned:false,stock:500});
  for(const f of city.facilities) if(f.type==="camp") f.hp=0;
  wc.addBuilding("camp",wc.base.x,wc.base.z);
  assert.equal(wc.queueCityGroundTraining(city,"infantry"),false,"不能借用遠處總部或其他城市");
  const camp=wc.addBuilding("camp",city.x,city.z);
  assert.equal(wc.queueCityGroundTraining(city,"infantry"),true);
  assert.equal(city.stock,440);
  for(let n=0;n<wc.armyLimit();n++) wc.addUnit("tank", false, wc.base.x, wc.base.z, true);
  wc.updateCityGroundTraining(12);
  assert.equal(city.cityTraining.remaining,0);
  assert.ok(!wc.units.some(u=>!u.dead&&u.originCity===city.index));
  wc.units.find(u=>!u.dead&&u.type==="tank").dead=true;
  wc.updateCityGroundTraining(1);
  const deployed=wc.units.find(u=>!u.dead&&u.originCity===city.index&&u.type==="infantry");
  assert.ok(deployed);
  assert.ok(Math.hypot(deployed.x-camp.x,deployed.z-camp.z)<=5.1);
  assert.equal(wc.friendlyCount(),wc.armyLimit());
  assert.equal(city.stock,440);
});

test("城市缺本地訓練時分批付費設營，完工後才從實際營地訓練步兵", () => {
  const {wc}=bootRealEngine(undefined,true);
  const eligible=c=>!c.facilities.some(f=>f.type==="camp") &&
    (!wc.cityTrainingFacility(c,"tank") || !wc.cityTrainingHasPower(c,wc.cityTrainingFacility(c,"tank"))) &&
    wc.findAiCityFacilitySite(c) && c.hp > 0;
  const members=wc.cities.filter(eligible).sort((a,b)=>a.index%7-b.index%7);
  const first=members[0], later=members.find(c=>c.index%7>=first.index%7+2);
  assert.ok(first && later);
  for(const c of [first,later]) Object.assign(c,{stock:485,reserveRoster:[]});
  for(const u of wc.units) u.dead=true;
  const firstStart=120+first.index%7*12;
  wc.time=firstStart; wc.updateRivalCityEconomy();
  assert.equal(first.aiFacilityWork?.type,"camp");
  assert.equal(later.aiFacilityWork,undefined,"不同城市的早期施工應分批");
  assert.equal(first.cityTraining,undefined,"沒有可用生產設施不能只增兵力");
  assert.ok(first.stock<485-100);
  wc.time=firstStart+12; wc.updateRivalCityEconomy();
  assert.equal(wc.cityTrainingFacility(first,"infantry"),null);
  wc.time=firstStart+24; wc.updateRivalCityEconomy();
  const camp=wc.cityTrainingFacility(first,"infantry");
  assert.ok(camp?.hp>0 && wc.cityTrainingHasPower(first,camp));
  assert.equal(wc.cityIsland(camp),wc.cityIsland(first));
  first.stock=480;
  assert.ok(first.cityTraining || wc.queueCityGroundTraining(first,"infantry"));
  wc.updateCityGroundTraining(12);
  const soldier=wc.units.find(u=>!u.dead && u.type==="infantry" && u.originCity===first.index);
  assert.ok(soldier);
  assert.ok(Math.hypot(soldier.x-camp.x,soldier.z-camp.z)<=6);
});

test("開放陸地外圍營：選未佔陸址、付費等工期、原地訓練並保留駐防與存檔", () => {
  const {wc,localStorageMock}=bootRealEngine(undefined,true);
  const eligible=c=>!c.owned && !c.facilities.some(f=>f.type==="camp" || f.hp<=0) &&
    (!wc.cityTrainingFacility(c,"tank") || !wc.cityTrainingHasPower(c,wc.cityTrainingFacility(c,"tank")));
  const candidate=wc.cities.filter(eligible).map(c=>[c,wc.availableCampCrew(c)])
    .filter(([,crew])=>crew.length>=2).map(([c,crew])=>[c,wc.findOpenLandCampSite(c,false,crew)?.site])
    .find(([,site])=>site);
  assert.ok(candidate,"84 城原生地圖至少有一個真正可擴建的空地");
  const [city,site]=candidate;
  assert.ok(Math.hypot(site.x-city.x,site.z-city.z)>60);
  assert.ok(wc.openLandCampSiteLegal(city,site));
  assert.equal(wc.openLandCampSiteLegal(city,{x:site.x,z:100000}),false);
  for(const neighbor of wc.cities) if(neighbor!==city) {
    const same=wc.cityIsland(neighbor)===wc.cityIsland(city);
    if(same && Math.hypot(neighbor.x-city.x,neighbor.z-city.z)<100)
      assert.equal(wc.openLandCampSiteLegal(city,neighbor),false);
  }
  for(const u of wc.units) if(u.guardCity!==city.index) u.dead=true;
  const originalUnits=new Set(wc.units);
  Object.assign(city,{stock:485,reserveRoster:[],scouted:true});
  wc.time=120+city.index%7*12;
  wc.updateRivalCityEconomy();
  assert.equal(city.aiFacilityWork?.type,"camp");
  assert.ok(city.aiFacilityWork.openSite);
  const job=city.aiFacilityWork, chosen=job.openSite;
  const crew=job.builder, start={x:crew.x,z:crew.z}, funds=city.stock;
  assert.equal(job.campPhase,"travel");
  assert.ok(funds>=485,"預約空地時不扣施工預算");
  assert.equal(wc.cityTrainingFacility(city,"infantry"),null);
  const work=(seconds)=>{ for(let i=0;i<seconds*8;i++) {
    wc.time+=0.125;
    wc.updateCityGroundTraining(0.125);
  }};
  work(1);
  assert.ok(Math.hypot(crew.x-start.x,crew.z-start.z)>0.5);
  assert.equal(city.stock,funds);
  wc.save();
  const saved=()=>campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,
    campaign:JSON.parse(localStorageMock.getItem("warclash-save"))}));
  const inProgress=saved();
  const record=inProgress.cities[city.index].aiFacilityWork;
  assert.equal(record.openSite.x,chosen.x);
  assert.equal(inProgress.units[record.builderIndex].mode,"campWork");
  for(let i=0;i<65 && !job.campPaid;i++) work(1);
  assert.equal(job.campPhase,"build");
  assert.equal(funds-city.stock,wc.buildSpecs.camp.cost);
  assert.ok(Math.hypot(crew.x-chosen.x,crew.z-chosen.z)<=5.5);
  work(12);
  assert.equal(wc.cityTrainingFacility(city,"infantry"),null);
  work(12);
  const camp=wc.cityTrainingFacility(city,"infantry");
  assert.ok(camp);
  assert.ok(Math.hypot(camp.x-chosen.x,camp.z-chosen.z)<1e-6);
  assert.equal(wc.cityIsland(camp),wc.cityIsland(city));
  assert.ok(city.cityTraining || wc.queueCityGroundTraining(city,"infantry"));
  wc.updateCityGroundTraining(11);
  assert.ok(!wc.units.some(u=>!originalUnits.has(u)&&!u.dead&&u.originCity===city.index));
  wc.updateCityGroundTraining(1);
  const guard=wc.units.find(u=>!originalUnits.has(u)&&!u.dead&&u.originCity===city.index);
  assert.ok(guard && guard.guardCity===city.index);
  assert.ok(Math.hypot(guard.x-camp.x,guard.z-camp.z)<=5.1);
  assert.equal(wc.guardPost(guard,city).x,guard.x);
  const contact = Array.from({length:16},(_,k)=>({x:guard.x+7*Math.cos(k*Math.PI/8),
    z:guard.z+7*Math.sin(k*Math.PI/8)})).find(p=>wc.cityIsland(p)===wc.cityIsland(city)&&
      wc.isSolidIslandLand(p.x,p.z)&&Math.hypot(p.x-camp.x,p.z-camp.z)>7);
  const aggressor=wc.addUnit("tank",false,contact.x,contact.z,true);
  Object.assign(aggressor,{mode:"attack",target:city.index,cooldown:100});
  guard.cooldown=0;
  wc.setAutoMuster(false);
  const health=aggressor.hp;
  for(let i=0;i<6;i++) wc.simulation(.125);
  assert.ok(aggressor.hp<health,"外圍守軍在現地切實向入侵者還擊");
  assert.ok(Math.hypot(guard.x-camp.x,guard.z-camp.z)<9);

  wc.save();
  const restored=bootRealEngine(saved(),true).wc;
  const restoredCamp=restored.cityTrainingFacility(restored.cities[city.index],"infantry");
  assert.ok(restoredCamp);
  assert.equal(restoredCamp.x,camp.x);
  camp.hp=0;
  assert.ok(Math.hypot(wc.guardPost(guard,city).x-city.x,wc.guardPost(guard,city).z-city.z)<24,
    "營地被摧毀，守軍不滯留在失效營地");
  aggressor.dead=true;
  city.stock=480;
  wc.time+=12;
  wc.updateRivalCityEconomy();
  assert.equal(city.aiFacilityWork?.rebuild,true);
  assert.equal(city.aiFacilityWork?.slot,city.facilities.indexOf(camp));
  assert.ok(city.stock<400,"以本城庫存支付原地重建");
  wc.time+=12;wc.updateRivalCityEconomy();
  assert.equal(camp.hp,0);
  wc.time+=12;wc.updateRivalCityEconomy();
  assert.equal(camp.hp,camp.max);
  assert.equal(camp.x,chosen.x);

});

test("84 城覆蓋：和平、庫存足夠且編制未滿時，每座原生城址都能本地生產陸軍", () => {
  const {wc}=bootRealEngine(undefined,true);
  assert.equal(wc.campaignLayout,"continents-v1");
  assert.equal(wc.cities.length,84);
  const initialUnits=new Set(wc.units), enqueued=new Set();
  const pipeline=(c)=>["infantry","tank"].some(type=>{
    const facility=wc.cityTrainingFacility(c,type);
    return facility && wc.cityTrainingHasPower(c,facility);
  });
  const currentRoster=(city)=>wc.units.filter(u=>!u.dead && wc.specs[u.type]?.damage>0 &&
    (u.autonomousHome ?? (u.allyTroop ? u.allyHome : u.enemy ? u.guardCity : null))===city.index).length +
    (city.reserveRoster?.length ?? 0);
  const initial=wc.cities.filter(pipeline);
  const originalFull=new Set(wc.cities.filter(c=>currentRoster(c)>=50).map(c=>c.index));
  // 先保留所有原生城址、地貌、建築、名冊與駐軍；僅提供和平和持續補足本地庫存。
  wc.rivalMissions.clear();
  const tick=(step)=>{
    wc.time=step;
    for(const c of wc.cities) c.stock=wc.cityStockCap(c);
    wc.updateCityGroundTraining(12);
    wc.updateRivalCityEconomy();
    for(const c of wc.cities) if(c.cityTraining) enqueued.add(c.index);
  };
  const produce=()=>new Set(wc.units
    .filter(u=>!initialUnits.has(u)&&!u.dead&&Object.hasOwn(campMod.CITY_GROUND_TRAINING,u.type) &&
      wc.specs[u.type]?.domain==="land" && Number.isInteger(u.originCity))
    .map(u=>u.originCity));
  for(let step=12;step<=360;step+=12) tick(step);
  const natural=produce(), ready=wc.cities.filter(pipeline);
  const omissions=wc.cities.filter(c=>!natural.has(c.index)).map(c=>({
    city:c.name,id:c.index,ready:pipeline(c),enqueued:enqueued.has(c.index),
    roster:currentRoster(c),initiallyFull:originalFull.has(c.index)
  }));
  console.log("原生名冊的陸軍生產覆蓋",JSON.stringify({initial:initial.length,ready:ready.length,
    enqueued:enqueued.size,produced:natural.size,omissions}));
  assert.equal(ready.length,84,"不能有城鎮被地形或選址漏掉");
  assert.equal(enqueued.size,natural.size);
  assert.ok(omissions.every(c=>c.ready && !c.enqueued && c.initiallyFull && c.roster===50),
    JSON.stringify(omissions));
  assert.equal(natural.size+originalFull.size,84,"原生滿編城才應暫停新訓練");

  // 獨立第二階段：每個滿編城只騰出一個預備名額，仍由城市自動排程／實際出兵。
  for(const id of originalFull) {
    const city=wc.cities[id];
    assert.ok(city.reserveRoster.pop(),"滿編城須能移除一個原有預備名額");
    assert.equal(currentRoster(city),49);
  }
  for(let step=372;step<=420;step+=12) tick(step);
  const withVacancy=produce();
  console.log("各騰出一個名額後",JSON.stringify({enqueued:enqueued.size,produced:withVacancy.size}));
  assert.equal(enqueued.size,84);
  assert.equal(withVacancy.size,84);
});

test("寒川城本地訓練不搶付費重建預算；電源復原後原址維修中心仍能修竣", () => {
  const {wc}=bootRealEngine(undefined,true);
  const home=wc.cities.find(c=>c.name==="寒川城");
  const repair=home.facilities.find(f=>f.type==="repair");
  const original=[repair.x,repair.z];
  assert.equal(repair.hp,repair.max);
  assert.ok(!repair.localRescuePost);
  assert.equal(home.facilities.some(f=>f.type==="power"),false);
  const healthy=wc.cities.find(c=>c!==home && c.reserveRoster.length<48 && wc.cityTrainingFacility(c,"infantry"));
  assert.ok(healthy);
  for(const u of wc.units)u.dead=true;
  Object.assign(home,{stock:490,scouted:true,abandoned:false,uprising:false});
  repair.hp=0;
  const stages=[];
  let watchedHealthy=false;
  for(let time=130;time<=370 && !repair.hp;time+=12){
    wc.time=time;
    wc.updateCityGroundTraining(12);
    wc.updateRivalCityEconomy();
    stages.push([time,home.stock,home.aiFacilityWork?.type ?? null,repair.hp,home.cityTraining?.type ?? null]);
    watchedHealthy ||= !!healthy.cityTraining;
  }
  assert.equal(stages[0][2],"power");
  assert.ok(stages.some(row=>row[2]==="repair"),JSON.stringify(stages));
  assert.equal(repair.hp,repair.max,JSON.stringify(stages));
  assert.ok(watchedHealthy,"健康城市仍能訓練");
  assert.ok(stages.every(row=>row[4]===null),"只能保留已付費的既有訓練，不排新訂單來打斷必修");
  assert.deepEqual([repair.x,repair.z],original);
  assert.equal(home.facilities.filter(f=>f.type==="repair").length,1);
  const last=stages.at(-1)[0];
  for(let time=last+12;time<=last+180 && !home.cityTraining;time+=12){
    wc.time=time;
    wc.updateCityGroundTraining(12);
    wc.updateRivalCityEconomy();
  }
  assert.ok(home.cityTraining,"修竣後可再次排本地訓練");
});

function preparedLocalSiege(enemy = false) {
  const ctx = facilityFightFixture();
  const { wc, city, factory } = ctx;
  const home = wc.cities.find(c => c !== city && !c.owned &&
    Math.hypot(c.x - city.x, c.z - city.z) > 80);
  const neighbor = wc.cities.find(c => c !== city && c !== home && !c.owned);
  Object.assign(city, { owned:enemy, fort:0, maxfort:0, hp:city.max, scouted:true, allianceId:undefined });
  Object.assign(home,{owned:false,allianceId:undefined,stock:0,reserveRoster:[]});
  const attacker = wc.addUnit("tank",enemy,factory.x+5,factory.z,true);
  Object.assign(attacker,{mode:enemy ? "rivalAttack" : "attack",target:city.index,
    ...(enemy ? {guardCity:home.index} : {}),rally:false,cooldown:0});
  if(enemy) {
    wc.setDefenseRaids(true);
    wc.rivalMissions.set(home.index,{source:home.index,target:city.index,phase:"attack",deadline:300,playerTarget:true});
  }
  const unrelated = wc.addBuilding("factory",attacker.x+1,attacker.z);
  unrelated.cityIndex = neighbor.index;
  const standalone = wc.addBuilding("supply",attacker.x+2,attacker.z);
  const friendly = wc.addBuilding("factory",attacker.x,attacker.z+2);
  friendly.cityIndex = home.index;
  return {...ctx, home, neighbor, attacker, unrelated, standalone, friendly};
}
for(const enemy of [false,true]) test(`一般攻城：${enemy ? "AI" : "玩家"}實際命中並停用目標城設施，不碰旁城、原城或無所屬設施`,()=>{
  const { wc, city, factory, attacker, unrelated, standalone, friendly } = preparedLocalSiege(enemy);
  const mode=attacker.mode, target=attacker.target, cityHp=city.hp;
  factory.hp=12;
  for(let i=0;i<45 && factory.hp>0;i++) wc.simulation(.025);
  assert.equal(factory.hp,0,"實際射擊摧毀設施");
  assert.equal(city.hp,cityHp,"對設施的那一發不能扣成城鎮耐久");
  assert.equal(attacker.target,target,"不得改派到另一城市");
  assert.equal(attacker.mode,mode,"不得另建追逐任務");
  assert.equal(unrelated.hp,unrelated.max);
  assert.equal(friendly.hp,friendly.max);
  assert.equal(standalone.hp,standalone.max);
  const mark=wc.facilityCombatMarks.get(factory);
  assert.ok(mark);
  assert.match(mark.caption.textContent,/兵工廠/);
  assert.match(mark.status.textContent,/已摧毀 · 0/);
});

test("一般攻城先打射程內工事與真正守軍；壓制命令、停火中和港外無關建築不會改打設施",()=>{
  {
    const {wc,city,factory,attacker}=preparedLocalSiege();
    city.fort=120;
    city.maxfort=120;
    Object.assign(attacker,{x:city.x+8,z:city.z});
    for(let i=0;i<24;i++) wc.simulation(.025);
    assert.ok(city.fort<120); assert.equal(factory.hp,factory.max);
  }
  {
    const {wc,city,factory,attacker}=preparedLocalSiege();
    Object.assign(attacker,{mode:"suppress",x:city.x+8,z:city.z});
    for(let i=0;i<24;i++) wc.simulation(.025);
    assert.equal(factory.hp,factory.max);
  }
  {
    const {wc,city,factory,attacker}=preparedLocalSiege();
    const defender=Object.assign(wc.addUnit("tank",true,attacker.x+5,attacker.z,true),
      {mode:"guard",guardCity:city.index,cooldown:1000});
    const hp=defender.hp;
    for(let i=0;i<24;i++) wc.simulation(.025);
    assert.ok(defender.hp<hp); assert.equal(factory.hp,factory.max);
  }
  {
    const {wc,city,factory,attacker}=preparedLocalSiege();
    attacker.safePassageUntil=wc.time+150;
    for(let i=0;i<24;i++) wc.simulation(.025);
    assert.equal(factory.hp,factory.max);
    assert.equal(wc.facilityCombatMarks.size,0);
  }
  {
    const {wc,city,factory,attacker,unrelated,standalone}=preparedLocalSiege(true);
    wc.setDefenseRaids(true);
    attacker.mode="raid";attacker.raidGroup=3339;
    Object.assign(wc.addUnit("tank",true,attacker.x+3,attacker.z,true),
      {mode:"raid",raidGroup:3339,target:city.index,guardCity:attacker.guardCity,cooldown:1000});
    factory.hp=0;
    const closeFacility = wc.addBuilding("factory",attacker.x,attacker.z+3);
    closeFacility.cityIndex=city.index;
    closeFacility.x += 140; closeFacility.z += 140;
    for(let i=0;i<24;i++) wc.simulation(.025);
    assert.equal(closeFacility.hp,closeFacility.max);
    assert.equal(standalone.hp,standalone.max,"指定攻城的 AI 不會使用舊的無目標建築攻擊去打旁邊物件");
    assert.equal(unrelated.hp,unrelated.max);
    assert.equal(attacker.target,city.index);
  }
});

test("普通攻城飛行中的投射物不會命中新盟城；原攻城目標可照舊存讀檔",()=>{
  const {wc,city,factory,attacker,localStorageMock}=preparedLocalSiege();
  let shot=null;
  for(let i=0;i<12&&!shot;i++){
    wc.simulation(.008);
    shot=wc.shots.find(p=>Math.hypot(p.end.x-factory.x,p.end.z-factory.z)<.01);
  }
  assert.ok(shot);
  wc.save();
  const saved=JSON.parse(localStorageMock.getItem("warclash-save"));
  const rec=saved.units.find(u=>u.type==="tank"&&!u.enemy&&u.target===city.index);
  assert.equal(rec.mode,"attack"); assert.equal(rec.target,city.index);
  const portable=campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:saved}));
  const restored=bootRealEngine(portable,true).wc;
  assert.ok(restored.units.some(u=>u.mode==="attack"&&!u.enemy&&u.target===city.index));
  wc.joinPlayerAlliance(city);
  for(let i=0;i<24;i++) wc.simulation(.025);
  assert.equal(factory.hp,factory.max,"外交已改變的舊投射物不能擊中");
  assert.ok(!wc.facilityCombatMarks.has(factory));
});

test("城際 AI 使用同一設施規則；一座城的遠處守軍不妨礙合法近身命中",()=>{
  const {wc,city,factory,home,attacker,standalone}=preparedLocalSiege(true);
  city.owned=false;
  wc.rivalMissions.get(home.index).playerTarget=false;
  const guard = wc.addUnit("tank",true,city.x-18,city.z-6,true);
  Object.assign(guard,{mode:"guard",guardCity:city.index,cooldown:1000,
    guardAnchor:{home:city,x:guard.x,z:guard.z}});
  for(let i=0;i<32;i++) wc.simulation(.025);
  assert.equal(attacker.mode,"rivalAttack");
  assert.ok(factory.hp<factory.max,"第三方正式城際戰事也能打近處設施");
  assert.equal(standalone.hp,standalone.max);
  assert.equal(guard.hp,guard.max);
});

test("普通攻城投射物不追打途中移動的設施，也不在新停火期間結算舊命中",()=>{
  for (const invalidation of ["move","ceasefire"]) {
    const {wc,factory,attacker}=preparedLocalSiege();
    let shot=null;
    for(let i=0;i<12&&!shot;i++){
      wc.simulation(.008);
      shot=wc.shots.find(p=>Math.hypot(p.end.x-factory.x,p.end.z-factory.z)<.01);
    }
    assert.ok(shot);
    if(invalidation==="move") factory.x+=80;
    else attacker.safePassageUntil=wc.time+6;
    for(let i=0;i<24;i++) wc.simulation(.025);
    assert.equal(factory.hp,factory.max);
    assert.ok(!wc.facilityCombatMarks.has(factory));
  }
});


test("成熟獨立城市使用同一本地預算與工位排程新艦及新機，保留待命名冊而不免費瞬間出兵", () => {
  const {wc}=bootRealEngine(undefined,true);
  const city=wc.cities[0], i=city.index;
  city.fortressTier=2; city.maritimePower=true; city.reserveRoster=[];
  city.owned=false; city.abandoned=false; city.uprising=false; city.hp=city.max; city.stock=900;
  wc.rivalMissions.clear();
  for(const u of wc.units) if(u.guardCity===i) u.dead=true;
  for(const type of ["infantry","tank","tank","tank"]) {
    const unit=wc.addUnit(type,true,city.x,city.z,true);
    Object.assign(unit,{guardCity:i,mode:"guard"});
  }
  for(const kind of ["port","power","airfield"]){
    city.stock=900;
    assert.equal(wc.queueCityProductionWork(city,kind),true,kind);
    assert.equal(city.facilities.some(f=>f.type===kind),false,kind);
    wc.updateCityGroundTraining(23);
    assert.equal(city.facilities.some(f=>f.type===kind),false,kind);
    wc.updateCityGroundTraining(1);
    assert.equal(city.facilities.some(f=>f.type===kind),true,kind);
    assert.equal(city.aiFacilityWork,undefined,kind);
  }
  const produced=type=>wc.units.filter(u=>!u.dead&&u.enemy&&u.originCity===i&&u.type===type);
  city.stock=850;
  wc.time=576;
  wc.updateRivalCityEconomy();
  assert.equal(city.cityTraining.type,"ship");
  assert.equal(city.cityTraining.remaining,32);
  assert.ok(city.stock<850,"新船排程要扣本地庫存");
  assert.equal(produced("ship").length,0);
  wc.updateCityGroundTraining(7);
  const port=city.facilities.find(f=>f.type==="port");
  const hp=port.hp;
  port.hp=0;
  wc.updateCityGroundTraining(15);
  assert.equal(city.cityTraining.remaining,25,"工位停工不扣時、不跳到別城");
  assert.equal(produced("ship").length,0);
  port.hp=hp;
  const berth=city.navalPosition;
  wc.addUnit("carrier",true,berth.x,berth.z,true);
  wc.updateCityGroundTraining(24);
  assert.equal(produced("ship").length,0);
  wc.updateCityGroundTraining(1);
  const [ship]=produced("ship");
  assert.ok(ship && !wc.isSolidIslandLand(ship.x,ship.z));
  assert.ok(Math.hypot(ship.x-berth.x,ship.z-berth.z)>1,"泊位已佔，改選同一港口的安全水面");
  assert.ok(Math.hypot(ship.x-city.navalPosition.x,ship.z-city.navalPosition.z)<=32);
  const second=wc.addUnit("ship",true,ship.x+20,ship.z);
  Object.assign(second,{guardCity:i,mode:"guard"});
  city.stock=850;
  wc.time=648;
  wc.updateRivalCityEconomy();
  assert.equal(city.cityTraining.type,"jet");
  assert.equal(city.cityTraining.remaining,30);
  assert.ok(city.stock<850,"新機排程要扣本地庫存");
  wc.updateCityGroundTraining(29);
  assert.equal(produced("jet").length,0);
  wc.updateCityGroundTraining(1);
  const [jet]=produced("jet");
  assert.equal(jet.flightState,"takeoff");
  assert.equal(jet.airOperation.airport,city.airBase);
});


test("空海軍地方產線：新舊地圖各 84 城可用真正的本地工位製造戰機與巡防艦", () => {
  for(const world of [true,false]){
    const {wc}=bootRealEngine(undefined,world);
    wc.units.length=0; wc.rivalMissions.clear();
    const claims=wc.cities;
    for(const city of claims) city.reserveRoster=[];
    const missing=[];
    for(const kind of ["power","airfield","port"]){
      for(const city of claims){
        city.stock=500;
        if(city.facilities.some(f=>f.type===kind&&f.hp>0)) continue;
        if(!wc.queueCityProductionWork(city,kind)) missing.push([city.name,kind,"無可建工位"]);
      }
      wc.updateCityGroundTraining(24);
      for(const city of claims) if(!city.facilities.some(f=>f.type===kind&&f.hp>0))
        missing.push([city.name,kind,"未完工"]);
    }
    for(const type of ["jet","ship"]){
      for(const city of claims){
        city.stock=500;
        if(!wc.queueCityTraining(city,type)) missing.push([city.name,type,"無法排程"]);
      }
      wc.updateCityGroundTraining(type==="jet"?30:32);
      for(const city of claims){
        const unit=wc.units.find(u=>u.type===type&&u.originCity===city.index&&!u.dead);
        if(!unit) missing.push([city.name,type,"未製成"]);
        else if(type==="jet"&&unit.airOperation?.airport!==city.airBase)
          missing.push([city.name,type,"並未從本城機場起飛"]);
        else if(type==="ship"&&(wc.isSolidIslandLand(unit.x,unit.z)||
                Math.hypot(unit.x-city.navalPosition.x,unit.z-city.navalPosition.z)>32))
          missing.push([city.name,type,"出廠水域錯誤"]);
      }
    }
    assert.deepEqual(missing,[],`${wc.campaignLayout}：${JSON.stringify(missing)}`);
  }
});

test("新地圖島嶼索引保留海岸與網格邊界的原始陸地判定", () => {
  const { wc } = bootRealEngine(undefined, true);
  const check = (x, z) => {
    const original = wc.islands.find(island => worldMod.worldContains(island, x, z));
    assert.equal(wc.cityIsland({ x, z }), original, `island at ${x}, ${z}`);
    assert.equal(wc.isSolidIslandLand(x, z), !!original, `land at ${x}, ${z}`);
  };
  for (let x = -2304; x <= 2304; x += 64) {
    for (let z = -1536; z <= 1536; z += 64) {
      check(x, z);
      check(x - 0.001, z + 0.001);
    }
  }
  for (const island of wc.islands) {
    for (const { x, z } of island.outline) {
      check(x, z);
      check(x + 0.001, z - 0.001);
    }
  }
});

test("敵軍設施選擇跨網格邊界並保留同距離優先順序", () => {
  const { wc } = bootRealEngine();
  const unit = { x: 32, z: 0 };
  const first = { x: 36, z: 0, hp: 10 };
  const tied = { x: 28, z: 0, hp: 10 };
  const destroyed = { x: 33, z: 0, hp: 0 };
  const unowned = { x: 31, z: 0, hp: 10, cityIndex: 1 };
  wc.cities[1].owned = false;
  wc.indexFacilitiesForTest([first, tied, destroyed, unowned]);
  assert.equal(wc.nearestEnemyFacilityTarget(unit, 10, true), first);
  assert.equal(wc.nearestEnemyFacilityTarget(unit, 4, true), null, "maximum range is exclusive");
  assert.equal(wc.nearestEnemyFacilityTarget(unit, 10, false, null), null);
  first.hp = 0;
  assert.equal(wc.nearestEnemyFacilityTarget(unit, 10, true), tied);
  wc.cities[1].owned = true;
  assert.equal(wc.nearestEnemyFacilityTarget(unit, 10, true), unowned);
});

test("固定港口可重用岸線檢查而保持相同航線", () => {
  const { wc } = bootRealEngine(undefined, true);
  const start = wc.cities[0].landingPosition;
  const berth = wc.cities[18].landingPosition;
  const route = (destination) => Array.from(wc.navalRoute(start, destination), ({ x, z }) => [x, z]);
  const uncached = route({ ...berth });
  assert.ok(uncached.length > 1, "use a voyage that needs intermediate waypoints");
  assert.deepEqual(route(berth), uncached);
  assert.deepEqual(route(berth), uncached);
});

test("總部飛彈陣地不選裝甲救援車，仍會攔截逼近的作戰部隊", () => {
  const { wc } = bootRealEngine(undefined, true);
  for (const unit of wc.units) unit.dead = true;
  const { x, z } = wc.base;
  const battery = wc.addBuilding("missile", x, z);
  const truck = wc.addUnit("recovery", true, x + 7, z, true);
  const ammo = battery.ammo;
  wc.simulation(1 / 30);
  assert.equal(battery.ammo, ammo, "站在射程內不代表是防禦陣地的作戰目標");
  const tank = Object.assign(wc.addUnit("tank", true, x + 9, z, true), {
    mode: "raid", target: null, cooldown: 1000,
  });
  wc.simulation(1 / 30);
  assert.equal(battery.ammo, ammo - 1, "仍應攔截逼近的敵方作戰部隊");
  assert.ok(!truck.dead && !tank.dead);
});

test("飛彈陣地不跨進未參與交戰的外城警戒區開火", () => {
  const { wc } = bootRealEngine(undefined, true);
  for (const unit of wc.units) unit.dead = true;
  const neighbor = wc.cities.find(city => !city.owned);
  const battery = wc.addBuilding("missile", neighbor.x - 18, neighbor.z);
  const guard = Object.assign(wc.addUnit("tank", true, neighbor.x, neighbor.z, true), {
    mode: "guard", guardCity: neighbor.index, cooldown: 1000,
  });
  const ammo = battery.ammo;
  wc.simulation(1 / 30);
  assert.equal(battery.ammo, ammo, "位於自己城市內、沒有參戰的守軍不應引發總部陣地開火");
});

test("玩家佔領城受城外砲擊時，駐軍在確認命中後朝來襲團隊防守", () => {
  const {wc}=bootRealEngine(undefined,true);
  for (const u of wc.units) u.dead=true;
  wc.setAutoMuster(false);
  wc.setDefenseRaids(true);
  wc.setRaidClock(999999);
  const city=wc.cities.find(c=>c.name==="灰石鎮") ?? wc.cities[0];
  Object.assign(city,{owned:true,abandoned:false,uprising:false,stock:0,hp:city.max});
  const island=wc.cityIsland(city);
  const line=Array.from({length:24},(_,i)=>i*Math.PI/12).map(angle=>({
    guard:{x:city.x-7*Math.cos(angle),z:city.z-7*Math.sin(angle)},
    enemy:{x:city.x+28*Math.cos(angle),z:city.z+28*Math.sin(angle)},
  })).find(({guard,enemy})=>wc.cityIsland(guard)===island && wc.cityIsland(enemy)===island &&
    !wc.isLandPointBlocked(guard,guard.x,guard.z,0,0)&&
    !wc.isLandPointBlocked(enemy,enemy.x,enemy.z,0,0)&&worldMod.worldLandClear(island,guard,enemy));
  assert.ok(line,"該城內外有實際同島地面");
  const guard=Object.assign(wc.addUnit("tank",false,line.guard.x,line.guard.z,true),
    {mode:"guard",guardCity:city.index});
  const enemy=Object.assign(wc.addUnit("artillery",true,line.enemy.x,line.enemy.z,true),
    {mode:"raid",target:city.index,raidGroup:12345});
  Object.assign(wc.addUnit("artillery",true,line.enemy.x+.5,line.enemy.z+.5,true),
    {mode:"raid",target:city.index,raidGroup:12345,cooldown:1000});
  const initial=city.hp;
  for(let i=0;i<28 && city.hp===initial;i++) wc.simulation(.125);
  assert.ok(city.hp<initial,"先確定是引擎真的結算城市受擊");
  assert.ok(city.defenseTarget === enemy,"城外命中城市後應記住實際攻擊者");
  assert.ok(Math.hypot(enemy.x-city.x,enemy.z-city.z)>city._defHullCache.radius,"敵人仍在原本警戒區外");
  const prior=Math.hypot(guard.x-enemy.x,guard.z-enemy.z);
  for(let i=0;i<12;i++) wc.simulation(.125);
  assert.ok(Math.hypot(guard.x-enemy.x,guard.z-enemy.z)<prior-1,"守軍必須縮短與攻擊者的距離");
});

test("玩家主城防守：同島待命戰車主動截擊真正的總部突襲，無關敵軍不觸發", () => {
  const {wc}=bootRealEngine(undefined,true);
  for (const unit of wc.units) unit.dead=true;
  wc.setAutoMuster(false);
  wc.setDefenseRaids(true);
  wc.setRaidClock(999999);
  const site=wc.headquartersDefenseSite(), island=wc.cityIsland(site);
  const line=Array.from({length:24},(_,i)=>i*Math.PI/12).map(angle=>({
    start:{x:site.x-10*Math.cos(angle),z:site.z-10*Math.sin(angle)},
    hostile:{x:site.x+38*Math.cos(angle),z:site.z+38*Math.sin(angle)},
  })).find(({start,hostile})=>wc.cityIsland(start)===island && wc.cityIsland(hostile)===island &&
    !wc.isLandPointBlocked(start,start.x,start.z,0,0) && !wc.isLandPointBlocked(hostile,hostile.x,hostile.z,0,0) &&
    worldMod.worldLandClear(island,start,hostile));
  assert.ok(line);
  const {start,hostile}=line;
  const defender=wc.addUnit("tank",false,start.x,start.z,true);
  const raider=Object.assign(wc.addUnit("tank",true,hostile.x,hostile.z,true),{mode:"rivalScout",target:0,recoveryTransport:true});
  assert.ok(Math.hypot(raider.x-defender.x,raider.z-defender.z)>wc.specs.tank.range);
  for(let i=0;i<8;i++) wc.simulation(.125);
  assert.ok(Math.hypot(defender.x-start.x,defender.z-start.z)<.01,"不是總部威脅時不離開駐地");
  Object.assign(raider,{mode:"raid",target:null,recoveryTransport:false,raidGroup:994,cooldown:1000});
  const wingman=wc.addUnit("tank",true,raider.x,raider.z,true);
  Object.assign(wingman,{mode:"raid",target:null,raidGroup:994,cooldown:1000});
  assert.ok(wc.playerHQThreatened(site));
  for(let i=0;i<16;i++) wc.simulation(.125);
  assert.ok(Math.hypot(defender.x-start.x,defender.z-start.z)>1, JSON.stringify({target:defender.hqDefenseTarget?.mode, origin:defender.hqDefenseOrigin,route:defender.landAvoidance, raider:[raider.x,raider.z], def:[defender.x,defender.z],start,mode:defender.mode}));
  assert.ok(defender.hqDefenseTarget===raider || defender.hqDefenseTarget===wingman,"鎖定真正的總部突襲部隊");
  assert.equal(defender.mode,"idle","不改寫既有正式指令或戰役名冊");
  assert.ok(defender.target == null);
  const ammo=defender.ammo;
  for(let i=0;i<120&&defender.ammo>ammo-2;i++) wc.simulation(.125);
  assert.ok(defender.ammo<=ammo-2,"守軍必須實際連續開火，不能打一發就回去例行補給");
  assert.ok(Math.hypot(defender.x-start.x,defender.z-start.z)>2);
  raider.dead=wingman.dead=true;
  for(let i=0;i<160&&defender.hqDefenseOrigin;i++) wc.simulation(.125);
  assert.equal(defender.hqDefenseTarget,null);
  assert.equal(defender.hqDefenseOrigin,null,"戰鬥解除後應實際返回原本待命位置");
  assert.ok(Math.hypot(defender.x-start.x,defender.z-start.z)<=2.1);
});

test("前線補給站獨立產線並行，不占普通訓練佇列；滿編暫停、存檔續接", () => {
  const { wc, localStorageMock } = bootRealEngine();
  const origin = wc.base;
  wc.addBuilding("power",origin.x + 12,origin.z);
  const make = (x,z) => wc.addBuilding("supply",x,z);
  const a = make(origin.x - 18,origin.z);
  const b = make(origin.x + 22,origin.z + 8);
  wc.queueTraining(["infantry"],0);
  assert.equal(wc.training.length,1);
  const originalJob = wc.training[0];
  const trucks = () => wc.units.filter(u=>!u.dead && !u.enemy && u.type==="truck");
  const initial = wc.friendlyCount();
  wc.updateSupplyStationLanes(8);
  assert.equal(trucks().length,0);
  assert.equal(a.supplyLane.remaining,12);
  assert.equal(b.supplyLane.remaining,12);
  wc.save();
  const {wc: restored,localStorageMock: restoredStorage} = bootRealEngine(JSON.parse(localStorageMock.getItem("warclash-save")));
  assert.ok(restored.buildings.filter(f=>f.type==="supply").every(f=>f.supplyLane.remaining===12));
  restored.updateSupplyStationLanes(12);
  assert.equal(restored.units.filter(u=>!u.enemy && !u.dead && u.supplyStationId).length,2);
  assert.equal(restored.friendlyCount(),initial+2);
  assert.equal(restored.training.length,1);
  restored.save();
  const {wc: loaded} = bootRealEngine(JSON.parse(restoredStorage.getItem("warclash-save")));
  loaded.updateSupplyStationLanes(90);
  assert.equal(loaded.units.filter(u=>!u.enemy && !u.dead && u.supplyStationId).length,2);
  assert.equal(loaded.training.length,1);
  // 普通訓練先占一個名額；兩條補給車產線只能使用最後一格。
  while (wc.friendlyCount() < wc.armyLimit()-2) wc.addUnit("infantry");
  wc.updateSupplyStationLanes(12);
  assert.equal(trucks().length,1);
  assert.equal(wc.friendlyCount()+wc.training.length,wc.armyLimit());
  assert.strictEqual(wc.training[0],originalJob);
  wc.updateSupplyStationLanes(60);
  assert.equal(trucks().length,1);
  assert.equal(b.supplyLane.remaining,12);
  wc.units.find(u=>!u.enemy && u.type==="infantry" && !u.dead).dead=true;
  wc.updateSupplyStationLanes(12);
  assert.equal(trucks().length,2);
});

test("城邦前線補給站遵守本城編制、供電和停機規則", () => {
  const {wc}=bootRealEngine();
  const city=wc.cities.find(c=>!c.owned && !c.abandoned && !c.uprising && c.hp>0 &&
    c.facilities.some(f=>f.type==="supply" && f.hp>0));
  assert.ok(city,"使用地圖現有的城邦補給站");
  const facility=city.facilities.find(f=>f.type==="supply" && f.hp>0);
  assert.equal(wc.cityTrainingHasPower(city,facility),true);
  const assigned = () => wc.units.filter(u=>!u.dead && u.enemy &&
    u.supplyStationId===facility.supplyLane?.id && u.type==="truck");
  city.reserveRoster=Array.from({length:50},()=>"infantry");
  wc.updateSupplyStationLanes(45);
  assert.equal(assigned().length,0);
  assert.equal(facility.supplyLane.remaining,20);
  city.reserveRoster=[];
  city.uprising=true;
  wc.updateSupplyStationLanes(45);
  assert.equal(assigned().length,0);
  assert.equal(facility.supplyLane.remaining,20);
  city.uprising=false;
  wc.updateSupplyStationLanes(20);
  assert.equal(assigned().length,1);
  assert.equal(assigned()[0].guardCity,city.index);
  assert.equal(wc.cityIsland(assigned()[0]),wc.cityIsland(city));
  assigned()[0].disabled=true;
  wc.updateSupplyStationLanes(40);
  assert.equal(assigned().length,1,"失能未報廢的補給車仍然占名額");
});

test("持有兩座實際攻佔城市可自行研發；總部、盟友及失守城市不計", () => {
  const {wc,mockDoc,localStorageMock}=bootRealEngine();
  const btn=mockDoc.getElementById("nukesubdev");
  const [friendly,a,b,attackerCity]=wc.cities;
  wc.money=3000;
  wc.updateUI();
  assert.match(btn.textContent,/佔領 0\/2/);
  assert.match(btn.title,/0\/2/);
  wc.stageAllianceOffer(friendly.index);
  assert.equal(wc.playerAlliance,null);
  wc.updateUI();
  assert.match(btn.textContent,/佔領 0\/2/);
  const seize=c=>{
    for(const u of wc.units) if(u.enemy && u.guardCity===c.index) u.disabled=true;
    wc.capture(c);
    assert.equal(c.owned,true);
    assert.equal(c.playerConquered,true);
    wc.updateUI();
  };
  seize(a);
  assert.match(btn.textContent,/佔領 1\/2/);
  const balance=wc.money;
  btn.click();
  assert.equal(wc.money,balance);
  assert.equal(wc.units.filter(u=>!u.dead && !u.enemy && ["submarine","ssbn"].includes(u.type)).length,0);
  seize(b);
  assert.match(btn.textContent,/佔領 2\/2/);
  assert.match(btn.title,/自行研發/);
  wc.occupyForCity(b.index,{guardCity:attackerCity.index});
  wc.updateUI();
  assert.match(btn.title,/1\/2/);
  const uninsured=wc.money;
  btn.click();
  assert.equal(wc.money,uninsured);
  seize(b);
  a.autonomous=true;
  wc.updateUI();
  assert.match(btn.title,/2\/2.*自行研發/);
  wc.save();
  const raw=JSON.parse(localStorageMock.getItem("warclash-save"));
  assert.equal(raw.cities[a.index].playerConquered,true);
  for(const city of raw.cities) delete city.playerConquered; // 舊存檔無欄位。
  const imported=campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:raw}));
  const prior=bootRealEngine(imported);
  assert.match(prior.mockDoc.getElementById("nukesubdev").title,/2\/2.*自行研發/);
  while(wc.armyLimit()-wc.friendlyCount()>1)
    wc.addUnit("tank",false,wc.base.x,wc.base.z,true);
  wc.updateUI();
  assert.match(btn.title,/需 2 個空餘編制名額/);
  const before=wc.money;
  btn.click();
  assert.equal(wc.money,before);
  wc.units.find(u=>u.type==="tank" && !u.dead && !u.enemy && !u.alliedReserve && u.autonomousHome==null).dead=true;
  const count=wc.friendlyCount();
  btn.click();
  assert.equal(wc.money,before-900);
  assert.equal(wc.friendlyCount(),count+2);
  assert.equal(friendly.nukeSubUnlocked,undefined);
  assert.equal(btn.hidden,true);
  const save=JSON.parse(localStorageMock.getItem("warclash-save"));
  assert.equal(save.playerNukeSubUnlocked,true);
  assert.equal(save.units.filter(u=>u.sharedAlliedNukeSub).length,0);
  assert.equal(save.units.filter(u=>["submarine","ssbn"].includes(u.type)).length,2);
});

test("攻佔與聯盟兩條路線皆符合時維持聯合開發", () => {
  const {wc,mockDoc,localStorageMock}=bootRealEngine();
  const [ally1,ally2,a,b]=wc.cities;
  wc.money=3000;
  assert.ok(wc.joinPlayerAlliance(ally1));
  assert.ok(wc.joinPlayerAlliance(ally2));
  wc.updateUI();
  assert.match(mockDoc.getElementById("nukesubdev").title,/0\/2.*聯合開發/);
  for(const c of [a,b]){
    for(const u of wc.units) if(u.enemy && u.guardCity===c.index)u.disabled=true;
    wc.capture(c);
    assert.equal(c.playerConquered,true);
  }
  wc.updateUI();
  const btn=mockDoc.getElementById("nukesubdev");
  assert.match(btn.title,/2\/2.*聯合開發/);
  btn.click();
  const save=JSON.parse(localStorageMock.getItem("warclash-save"));
  assert.equal(save.units.filter(u=>u.sharedAlliedNukeSub).length,1);
  assert.equal(save.cities[ally1.index].nukeSubUnlocked,true);
  assert.equal(save.cities[ally2.index].nukeSubUnlocked,true);
});

test("玩家軍事據點地圖標示與戰術欄一致，不被寫成次等盟軍", () => {
  const { wc, mockDoc } = bootRealEngine(undefined,true);
  const city = wc.cities.find(c=>c.name==="赤岩城") ?? wc.cities[5];
  Object.assign(city,{owned:true,outpost:true,autonomous:false,scouted:true,uprising:false,abandoned:false});
  wc.selectCity(city.index);
  assert.match(mockDoc.getElementById("targetdesc").textContent,/軍事據點（無投票權）/);
  assert.equal(city.label.querySelector("small").textContent,"我方據點");
  assert.doesNotMatch(city.label.querySelector(".city-alliance").textContent,/次等盟軍/);
  Object.assign(city,{outpost:false,autonomous:true});
  wc.selectCity(city.index);
  assert.match(mockDoc.getElementById("targetdesc").textContent,/自治城市（0\.5 票/);
  assert.equal(city.label.querySelector("small").textContent,"我方自治");
});

test("佔領後清除前一場攻城標示，重新遭敵城攻擊才顯示交戰", () => {
  const {wc,mockDoc}=bootRealEngine(undefined,true);
  for(const unit of wc.units) unit.dead=true;
  const city=wc.cities[0];
  wc.setDefenseRaids(true);
  wc.setRaidClock(999999);
  Object.assign(city,{owned:false,scouted:true,fort:0,lastFortAssaultAt:wc.time,fortRepairPause:"交戰中"});
  wc.capture(city);
  wc.selectCity(city.index);
  const repair=mockDoc.getElementById("fortdetail");
  assert.ok(city.owned);
  assert.doesNotMatch(repair.textContent,/交戰中/,"剛接管不應顯示前一任的交戰狀態");
  assert.match(repair.textContent,/符合條件後自動修復/);
  const attacker=Object.assign(wc.addUnit("artillery",true,city.x-20,city.z,true),{
    mode:"raid",target:city.index,raidGroup:294,cooldown:1000,
  });
  const wingman=Object.assign(wc.addUnit("artillery",true,city.x-20,city.z+1,true),{
    mode:"raid",target:city.index,raidGroup:294,cooldown:1000,
  });
  wc.simulation(.125); wc.updateUI();
  assert.match(repair.textContent,/遭敵軍攻擊/);
  attacker.dead=wingman.dead=true;
  wc.simulation(.125); wc.updateUI();
  assert.doesNotMatch(repair.textContent,/交戰中|遭敵軍攻擊/);
  assert.match(repair.textContent,/停火等待|剛受攻擊，確認停火中/);
});

test("跨海拖救完整驗收：退盟不會讓未沉沒的船連同已登船車輛被判定損失", () => {
  let {wc,localStorageMock} = bootRealEngine(undefined, true);
  const islandIndex = wc.resourceIslands.findIndex(isl => isl.resourceIsland &&
    isl !== wc.cityIsland(wc.base) && !wc.cities.some(c => wc.cityIsland(c) === isl));
  const p = wc.resourceIslands[islandIndex].landingPosition.inland;
  const ally = wc.cities.find(c => !c.owned);
  wc.joinPlayerAlliance(ally);
  assert.equal(wc.activePlayerAlly(ally), true);
  for (const u of wc.units) u.dead = true;
  wc.setAutoMuster(false);
  let truck = wc.addUnit("recovery", false, wc.ferryDock.inland.x, wc.ferryDock.inland.z, true);
  let victim = wc.addUnit("heavy", true, p.x, p.z, true);
  Object.assign(victim,{guardCity:ally.index,disabled:true,hp:1,mode:"disabled"});
  let ship = wc.addUnit("troopship", false, wc.ferryDock.x, wc.ferryDock.z, true);
  wc.simulation(1/30);
  assert.equal(ship.rescueVictim,victim);
  for (let i=0; i<2000 && ["rescueDeparture","rescueToIsland"].includes(ship.ferryStage); i++) wc.updateFerries(.25);
  for (let i=0; i<300 && ship.ferryStage !== "rescueReturn"; i++) wc.simulation(1/30);
  assert.equal(ship.ferryStage,"rescueReturn");
  for(let i=0;i<15;i++) wc.updateFerries(.25);
  assert.equal(victim.mode,"aboard");
  assert.equal(truck.mode,"aboard");
  const hp = ship.hp;
  wc.playerDiplomacy.exitAt=wc.time+30;
  assert.equal(wc.activePlayerAlly(ally),false);
  wc.updateFerries(.25);
  assert.equal(ship.hp,hp);
  assert.ok(!truck.dead,"船仍完好，友方救援車不能直接消失");
  assert.ok(!victim.dead,"退盟不等於船沉沒");
  const position=[ship.x,ship.z];
  wc.time+=31;
  wc.updateDiplomaticCommitments();
  assert.equal(wc.activePlayerAlly(ally),false);
  wc.save();
  const saved=campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,
    campaign:JSON.parse(localStorageMock.getItem("warclash-save"))}));
  ({wc,localStorageMock}=bootRealEngine(saved,true));
  ship=wc.units.find(u=>u.recoveryMission);
  assert.ok(ship,"退盟後海上讀檔仍保留原船");
  assert.deepEqual([ship.x,ship.z],position);
  ({rescueTruck:truck,rescueVictim:victim}=ship);
  assert.equal(truck.ferry,ship);
  assert.equal(victim.ferry,ship);
  for(let i=0;i<2000&&ship.ferryStage==="rescueReturn";i++){
    const [x,z]=[ship.x,ship.z];
    wc.updateFerries(.25);
    assert.ok(Math.hypot(ship.x-x,ship.z-z)<15);
  }
  assert.equal(ship.ferryStage,undefined,"逐步返航後才卸船");
  assert.ok(!victim.dead);
  assert.equal(victim.disabled,true);
  assert.equal(victim.mode,"disabled");
  assert.equal(victim.ferry,null);
  assert.notEqual(truck.tow,victim,"退盟後不自動接著修");
  assert.equal(wc.cityIsland(victim),wc.cityIsland(wc.base));
});

test("受損飛機在機場整補到能出勤才再次起飛，保留原出擊目標", () => {
  const {wc}=bootRealEngine(undefined,true);
  for(const u of wc.units) u.dead=true;
  wc.setAutoMuster(false);
  const home=wc.cities[0], target=wc.cities[1];
  Object.assign(home,{owned:true,abandoned:false,uprising:false,stock:0});
  const heli=wc.addUnit("heli",false,home.airBase.x,home.airBase.z,true);
  Object.assign(heli,{mode:"attack",target:target.index,guardCity:home.index,hp:1,fuel:100,rtb:true,altitude:10});
  const hpLimit=heli.max*.28;
  let seenRefuel=false, seenTakeoff=false;
  for(let i=0;i<600&&!seenTakeoff;i++){
    wc.simulation(1/30);
    if(heli.flightState==="refuel") seenRefuel=true;
    if(heli.flightState==="takeoff"){
      seenTakeoff=true;
      assert.ok(heli.hp>=hpLimit,`耐久 ${heli.hp.toFixed(1)} 未達出勤門檻 ${hpLimit}`);
      assert.equal(heli.target,target.index);
    }
  }
  assert.ok(seenRefuel&&seenTakeoff);
});

test("滿油仍到不了目標：航空部隊保留戰線，停機待命不反覆起飛", () => {
  const {wc}=bootRealEngine(undefined,true);
  for(const u of wc.units) u.dead=true;
  wc.setAutoMuster(false);
  wc.setDefenseRaids(false);
  const home=wc.cities[0], spec=wc.specs.heli;
  const target=wc.cities.filter(c=>c!==home).sort((a,b)=>
    Math.hypot(b.x-home.airBase.x,b.z-home.airBase.z)-Math.hypot(a.x-home.airBase.x,a.z-home.airBase.z))[0];
  const d=Math.hypot(target.x-home.airBase.x,target.z-home.airBase.z);
  assert.ok(d>spec.speed*(spec.fuelMax??100)*.78/.65+spec.range+10,`真實地圖距離 ${d}`);
  for(const enemy of [false,true]){
    for(const u of wc.units)u.dead=true;
    Object.assign(home,{owned:!enemy,abandoned:false,uprising:false});
    Object.assign(target,{owned:enemy,abandoned:false,uprising:false});
    const heli=wc.addUnit("heli",enemy,home.airBase.x,home.airBase.z,true);
    Object.assign(heli,{mode:enemy?"rivalAttack":"attack",target:target.index,guardCity:home.index,
      hp:heli.max,fuel:6,rtb:true,altitude:10});
    const stages=new Set();
    for(let i=0;i<150;i++){
      // 城邦自己是否發起遠征由另外的 AI 規則決定；固定 AI 已接到命令，驗機場閘門。
      if(enemy){wc.time+=.1;wc.updateAirportOperations(heli,spec,.1);}
      else wc.simulation(.1);
      stages.add(heli.flightState);
    }
    assert.ok(stages.has("refuel"));
    assert.ok(!stages.has("takeoff"),`航程不足不應再出發（${enemy?"AI":"玩家"}）：${[...stages]}，${heli.mode} ${heli.target} ${heli.airOperation?.airport?.cityIndex}`);
    assert.equal(heli.target,target.index);
    assert.equal(heli.flightState,"refuel");
  }
});

test("空軍編隊出擊：僚機返航補給不能把領先飛機拖回去繞圈", () => {
  const {wc}=bootRealEngine();
  for(const u of wc.units)u.dead=true;
  wc.setAutoMuster(false);
  wc.setDefenseRaids(false);
  const [target,home]=wc.cities;
  Object.assign(target,{owned:false,x:100,z:90,harborOutpost:null});
  Object.assign(home,{owned:true,x:-110,z:90,harborOutpost:null});
  for(const c of wc.cities.slice(2)){c.x+=10000;c.z+=10000;c.harborOutpost=null;}
  // 只安排兩架戰機，測試既有小隊中心是否會把出擊中的領機拉向回航僚機。
  const lead=wc.addUnit("jet",false,0,90,true), wing=wc.addUnit("jet",false,-85,90,true);
  for(const u of [lead,wing])Object.assign(u,{formation:420,mode:"attack",target:target.index,
    guardCity:home.index,offsetX:0,offsetZ:0,altitude:10});
  wing.rtb=true;
  wing.fuel=10;
  let min=lead.x;
  for(let i=0;i<20;i++){wc.simulation(1/30);min=Math.min(min,lead.x);}
  assert.ok(lead.x>4 && min>=-0.1,`領機 ${lead.x.toFixed(2)}，曾折返至 ${min.toFixed(2)}`);
  assert.equal(lead.target,target.index);
  assert.equal(wing.target,target.index);
});

test("城邦按城市型態補足不同陸軍並從本地工位部署，可攜存檔保留兩種新訂單", () => {
  const {wc,mockDoc,localStorageMock}=bootRealEngine(undefined,true);
  const cityWithFacilities=(kind)=>wc.cities.find(c=>!c.owned && !c.abandoned &&
    c.archetype===kind && (kind==="citadel" || (c.fortressTier??1)<2 && !c.isRelocatedCapital) &&
    (kind!=="terraced" || !c.maritimePower) && wc.cityTrainingFacility(c,"infantry") &&
    wc.cityTrainingHasPower(c,{type:"factory"}) && wc.findAiCityFacilitySite(c));
  const cases=[["citadel","tank"],["crescent","apc"],["terraced","recon"]].map(([kind,type])=>[cityWithFacilities(kind),type]);
  assert.ok(cases.every(([city])=>city),"三種原生城市皆有本地營區和足夠供電");
  for(const [c] of cases)
    if(!wc.cityTrainingFacility(c,"tank")) assert.ok(wc.addCityFacility(c,"factory",null,wc.findAiCityFacilitySite(c)));
  for(const u of wc.units) u.dead=true;
  for(const [c] of cases) Object.assign(c,{scouted:true,stock:500,reserveRoster:[],cityTraining:undefined});
  wc.time=13;
  wc.updateRivalCityEconomy();
  for(const [c] of cases) assert.equal(c.cityTraining?.type,"infantry");
  wc.updateCityGroundTraining(12);
  wc.time=25;
  wc.updateRivalCityEconomy();
  for(const [c,type] of cases){
    assert.equal(c.cityTraining?.type,type,c.name);
    wc.selectCity(c.index);
    assert.match(mockDoc.getElementById("citytrainingstatus").textContent,/本城軍事生產.*剩/);
  }
  wc.updateCityGroundTraining(5);
  wc.save();
  const state=JSON.parse(localStorageMock.getItem("warclash-save"));
  const portable=campMod.readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:state}));
  const {wc: loaded}=bootRealEngine(portable,true);
  for(const [c,type] of cases){
    const restored=loaded.cities[c.index];
    assert.equal(restored.cityTraining.type,type);
    assert.equal(restored.cityTraining.remaining,c.cityTraining.remaining);
    assert.equal(restored.stock,c.stock,"讀檔不重扣本城庫存");
  }
  loaded.updateCityGroundTraining(14);
  for(const [c,type] of cases){
    const current=loaded.cities[c.index];
    assert.equal(loaded.units.filter(u=>!u.dead && u.originCity===c.index && u.type===type).length,type==="tank"?0:1);
    if(type!=="tank"){
      const deployed=loaded.units.find(u=>!u.dead && u.originCity===c.index && u.type===type);
      const facility=loaded.cityTrainingFacility(current,type);
      assert.equal(loaded.cityIsland(deployed),loaded.cityIsland(current));
      assert.ok(Math.hypot(deployed.x-facility.x,deployed.z-facility.z)<5.1);
    }
  }
  loaded.updateCityGroundTraining(1);
  const tankCity=cases[0][0];
  assert.equal(loaded.units.filter(u=>!u.dead && u.originCity===tankCity.index && u.type==="tank").length,1);
  assert.ok(cases.every(([c])=>loaded.cities[c.index].cityTraining==null));
});

test("跨海拖救艦沉沒：戰報區分仍在陸上的傷車與實際隨艦損失",()=>{
  for(const boarded of [false,true]){
    const {wc}=bootRealEngine(undefined,true);
    const island=wc.resourceIslands.find(isl=>isl.resourceIsland &&
      isl!==wc.cityIsland(wc.base) && !wc.cities.some(c=>wc.cityIsland(c)===isl));
    const p=island.landingPosition.inland;
    for(const u of wc.units)u.dead=true;
    wc.setAutoMuster(false);
    const truck=wc.addUnit("recovery",false,wc.ferryDock.inland.x,wc.ferryDock.inland.z,true);
    const victim=wc.addUnit("heavy",false,p.x,p.z,true);
    Object.assign(victim,{disabled:true,hp:1,mode:"disabled"});
    const ship=wc.addUnit("troopship",false,wc.ferryDock.x,wc.ferryDock.z,true);
    wc.simulation(1/30);
    assert.equal(ship.rescueVictim,victim);
    assert.equal(ship.rescueTruck,truck);
    for(let i=0;i<2000 && ["rescueDeparture","rescueToIsland"].includes(ship.ferryStage);i++) wc.updateFerries(.25);
    assert.equal(ship.ferryStage,"rescueWaiting");
    if(boarded){
      for(let i=0;i<300&&ship.ferryStage!=="rescueReturn";i++) wc.simulation(1/30);
      assert.equal(ship.ferryStage,"rescueReturn");
      for(let i=0;i<25;i++) wc.updateFerries(.25);
      assert.ok(Math.hypot(ship.x-island.landingPosition.x,ship.z-island.landingPosition.z)>10);
      assert.equal(truck.mode,"aboard");
      assert.equal(victim.mode,"aboard");
    }
    const [x,z]=[victim.x,victim.z];
    wc.damageUnit(ship,ship.max+100);
    wc.updateFerries(.25);
    assert.ok(ship.dead);
    assert.equal(Boolean(truck.dead),boarded);
    assert.equal(Boolean(victim.dead),boarded);
    assert.ok(victim.ferry==null);
    assert.equal(victim.recoveryTransport,false);
    if(!boarded) assert.deepEqual([victim.x,victim.z],[x,z]);
    const find=()=>wc.battleLogEntries.filter(e=>e.rawText.includes("救援運輸艦沉沒"));
    assert.equal(find().length,1,"救援失敗必須有可查的戰報");
    assert.match(find()[0].rawText,boarded ? /2 輛隨艦損失/ : /1 輛失能載具仍在島上，可再派救援/);
    wc.updateFerries(.25);
    assert.equal(find().length,1,"重複畫格不應再次通報");
  }
});

for (const withAlliedBerth of [false, true]) {
  test(`AI 跨海拖救返航遇出發城市失守：${withAlliedBerth ? "合法盟港接運" : "無盟港保留船上載具"}`, () => {
    let { wc, localStorageMock } = bootRealEngine();
    wc.setAutoMuster(false);
    for (const unit of wc.units) unit.dead = true;
    const home = wc.cities[4], target = wc.cities[19];
    home.owned = false;
    home.facilities[0].hp = home.facilities[0].max;
    let ship = Object.assign(wc.addUnit("carrier", true, home.landingPosition.x, home.landingPosition.z),
      { mode: "guard", guardCity: 4 });
    const repair = home.facilities[0];
    let truck = Object.assign(wc.addUnit("recovery", true, repair.x, repair.z),
      { mode: "guard", guardCity: 4 });
    let victim = Object.assign(wc.addUnit("tank", true, target.x, target.z),
      { mode: "disabled", guardCity: 4, disabled: true, hp: 1 });
    wc.simulation(1/30);
    assert.equal(ship.rescueVictim, victim);
    for (let i = 0; i < 2000 && ["rescueDeparture", "rescueToIsland"].includes(ship.ferryStage); i++)
      wc.updateFerries(.25);
    assert.equal(ship.ferryStage, "rescueWaiting");
    for (let i = 0; i < 900 && ship.ferryStage !== "rescueReturn"; i++) wc.simulation(1/30);
    assert.equal(ship.ferryStage, "rescueReturn");
    for (let i = 0; i < 20; i++) wc.updateFerries(.25);
    for (const unit of [truck, victim]) {
      assert.equal(unit.ferry, ship);
      assert.equal(unit.mode, "aboard");
    }
    const [x,z,hp] = [ship.x,ship.z,ship.hp];
    for (const u of wc.units) if (u !== ship && u !== truck && u !== victim && u.enemy &&
      wc.specs[u.type].domain === "land" && Math.hypot(u.x-home.x,u.z-home.z) < 13) u.dead = true;
    const refuge = withAlliedBerth ? wc.cities[2] : null;
    if (refuge) {
      for (const c of wc.cities) if (c.allianceId === home.index) c.allianceId = undefined;
      home.allianceId = refuge.allianceId = home.index;
      refuge.owned = false;
      assert.ok(wc.navalRoute(ship, refuge.landingPosition).length > 0, "盟城必須有連通的合法海路");
    } else home.allianceId = undefined;
    wc.capture(home);
    assert.equal(home.owned,true);
    assert.ok(!ship.dead);
    assert.ok(!truck.dead);
    assert.ok(!victim.dead);
    wc.updateFerries(.25);
    assert.equal(ship.hp,hp);
    assert.ok(Math.hypot(ship.x-x,ship.z-z) < 15);
    assert.ok(!truck.dead,"失守不能使尚在船上的拖車直接消失");
    assert.ok(!victim.dead,"失守不能使尚在船上的傷車直接消失");
    assert.equal(truck.ferry,ship);
    assert.equal(victim.ferry, ship);
    assert.equal(ship.guardCity, refuge?.index ?? home.index);
    const savedPosition = [ship.x, ship.z];
    wc.save();
    const campaign = campMod.readCampaignFile(JSON.stringify({
      format: "war-clash-campaign", version: 1, campaign: JSON.parse(localStorageMock.getItem("warclash-save")),
    }));
    ({ wc } = bootRealEngine(campaign));
    ship = wc.units.find(u => u.recoveryMission);
    assert.ok(ship, "攜帶失能載具的返航任務應能合法讀回");
    ({ rescueTruck: truck, rescueVictim: victim } = ship);
    assert.equal(ship.ferryStage, "rescueReturn");
    assert.equal(truck.ferry, ship);
    assert.equal(victim.ferry, ship);
    assert.equal(truck.mode, "aboard");
    assert.equal(victim.mode, "aboard");
    assert.deepEqual([ship.x, ship.z], savedPosition);
    if (!refuge) {
      for (let i = 0; i < 36; i++) wc.updateFerries(.25);
      assert.deepEqual([ship.x, ship.z], savedPosition, "無盟港不應改靠敵港或把船瞬移");
      assert.equal(ship.ferryStage, "rescueReturn");
      assert.equal(truck.ferry, ship);
      assert.equal(victim.ferry, ship);
      assert.ok(!truck.dead && !victim.dead);
      wc.damageUnit(ship, ship.max + 100);
      wc.updateFerries(.25);
      assert.ok(ship.dead && truck.dead && victim.dead, "真正沉船仍須清除船上載具");
    } else {
      let steps = 0;
      for (; steps < 2000 && ship.ferryStage === "rescueReturn"; steps++) {
        const before = [ship.x, ship.z];
        wc.updateFerries(.25);
        assert.ok(Math.hypot(ship.x-before[0], ship.z-before[1]) < 15, "返航逐步移動，不能瞬移");
      }
      assert.ok(steps > 1 && steps < 2000);
      assert.equal(ship.ferryStage, undefined);
      assert.equal(victim.mode, "disabled");
      assert.ok(!victim.dead && !truck.dead);
      assert.equal(victim.ferry, null);
      assert.equal(truck.ferry, null);
      assert.equal(wc.cityIsland(victim), wc.cityIsland(wc.cities[refuge.index]));
      assert.equal(truck.tow, victim, "合法盟港卸船後續拖救");
    }
  });
}

for (const withAlliedBerth of [false, true]) {
  test(`AI 跨海拖救途中遇出發城市失守：${withAlliedBerth ? "合法盟港接運" : "無盟港保留船上載具"}`, () => {
    let { wc, localStorageMock } = bootRealEngine();
    wc.setAutoMuster(false);
    for (const unit of wc.units) unit.dead = true;
    const home = wc.cities[4], target = wc.cities[19];
    home.owned = false;
    home.facilities[0].hp = home.facilities[0].max;
    let ship = Object.assign(wc.addUnit("carrier", true, home.landingPosition.x, home.landingPosition.z),
      { mode: "guard", guardCity: 4 });
    const repair = home.facilities[0];
    let truck = Object.assign(wc.addUnit("recovery", true, repair.x, repair.z),
      { mode: "guard", guardCity: 4 });
    let victim = Object.assign(wc.addUnit("tank", true, target.x, target.z),
      { mode: "disabled", guardCity: 4, disabled: true, hp: 1 });
    wc.simulation(1/30);
    assert.equal(ship.rescueVictim, victim);
    for (let i = 0; i < 2000 && ship.ferryStage === "rescueDeparture"; i++) wc.updateFerries(.25);
    assert.equal(ship.ferryStage, "rescueToIsland");
    for (let i = 0; i < 20; i++) wc.updateFerries(.25);
    assert.equal(ship.ferryStage, "rescueToIsland");
    assert.equal(truck.ferry, ship);
    assert.equal(truck.mode, "aboard");
    assert.notEqual(victim.ferry, ship);
    const casualtyPosition = [victim.x, victim.z];
    const [x,z,hp] = [ship.x,ship.z,ship.hp];
    for (const u of wc.units) if (u !== ship && u !== truck && u !== victim && u.enemy &&
      wc.specs[u.type].domain === "land" && Math.hypot(u.x-home.x,u.z-home.z) < 13) u.dead = true;
    const refuge = withAlliedBerth ? wc.cities[2] : null;
    if (refuge) {
      for (const c of wc.cities) if (c.allianceId === home.index) c.allianceId = undefined;
      home.allianceId = refuge.allianceId = home.index;
      refuge.owned = false;
      assert.ok(wc.navalRoute(ship, refuge.landingPosition).length > 0, "盟城必須有連通的合法海路");
    } else home.allianceId = undefined;
    wc.capture(home);
    assert.equal(home.owned,true);
    assert.ok(!ship.dead);
    assert.ok(!truck.dead);
    assert.ok(!victim.dead);
    wc.updateFerries(.25);
    assert.equal(ship.hp,hp);
    assert.ok(Math.hypot(ship.x-x,ship.z-z) < 15);
    assert.ok(!truck.dead,"失守不能使尚在船上的拖車直接消失");
    assert.ok(!victim.dead,"失守不能使尚在船上的傷車直接消失");
    assert.equal(truck.ferry,ship);
    assert.notEqual(victim.ferry, ship);
    assert.deepEqual([victim.x,victim.z], casualtyPosition, "失能載具應留在事故地");
    if (refuge) {
      if (!refuge.facilities.some(f => f.type === "port")) assert.ok(wc.addCityFacility(refuge, "port"));
      const port = refuge.facilities.find(f => f.type === "port");
      assert.ok(port?.hp > 0);
      wc.applyFacilityCombatDamage(port, port.hp + 1);
      assert.equal(port.hp, 0, "摧毀造船設施");
      for (let i = 0; i < 2000 && ship.ferryStage === "rescueToIsland"; i++) wc.updateFerries(.25);
      assert.equal(ship.ferryStage, "rescueWaiting");
      for (let i = 0; i < 900 && ship.ferryStage !== "rescueReturn"; i++) wc.simulation(1/30);
      assert.equal(ship.ferryStage, "rescueReturn");
      for (let i = 0; i < 2000 && ship.ferryStage === "rescueReturn"; i++) {
        const old = [ship.x, ship.z];
        wc.updateFerries(.25);
        assert.ok(Math.hypot(ship.x-old[0], ship.z-old[1]) < 15);
      }
      assert.equal(ship.ferryStage, undefined);
      assert.equal(wc.cityIsland(victim), wc.cityIsland(refuge), "固定泊位不等於造船設施");
      assert.equal(truck.tow, victim);
      return;
    }
    assert.equal(ship.ferryStage, "rescueToIsland");
    const savedPosition = [ship.x, ship.z];
    wc.save();
    const campaign = campMod.readCampaignFile(JSON.stringify({
      format: "war-clash-campaign", version: 1, campaign: JSON.parse(localStorageMock.getItem("warclash-save")),
    }));
    ({ wc } = bootRealEngine(campaign));
    ship = wc.units.find(u => u.recoveryMission);
    assert.ok(ship, "需保留載著拖車的外航救援");
    ({ rescueTruck: truck, rescueVictim: victim } = ship);
    for (let i = 0; i < 36; i++) wc.updateFerries(.25);
    assert.deepEqual([ship.x,ship.z], savedPosition);
    assert.deepEqual([victim.x,victim.z], casualtyPosition);
    assert.equal(truck.ferry, ship);
    assert.equal(truck.mode, "aboard");
    wc.damageUnit(ship, ship.max + 100);
    wc.updateFerries(.25);
    assert.ok(ship.dead && truck.dead && !victim.dead, "真正沉船只損失船上的拖車");
    assert.equal(victim.recoveryTransport, false);
  });
}

for (const [scenario, immediateLoad] of [["無盟港", false], ["合法盟港", false], ["玩家基地", false],
  ["無盟港", true], ["合法盟港", true]]) {
  test("救援戰損：" + (immediateLoad ? "舊檔缺傷車紀錄不可追認戰損，" : "傷車確定報廢時兩車結算、船不沉，") + scenario, () => {
    const ai = scenario !== "玩家基地";
    let { wc, localStorageMock } = bootRealEngine(undefined, !ai);
    wc.setAutoMuster(false);
    for (const unit of wc.units) unit.dead = true;
    const home = ai ? wc.cities[4] : null;
    const accident = ai ? wc.cities[19] :
      wc.resourceIslands.find(isl => isl.resourceIsland && isl !== wc.cityIsland(wc.base) &&
        !wc.cities.some(c => wc.cityIsland(c) === isl));
    const dock = home?.landingPosition ?? wc.ferryDock;
    const point = home?.facilities[0] ?? dock.inland;
    const victimPoint = ai ? accident : accident.landingPosition.inland;
    if (home) {
      home.owned = false;
      home.facilities[0].hp = home.facilities[0].max;
    }
    let ship = wc.addUnit(ai ? "carrier" : "troopship", ai, dock.x, dock.z, !ai);
    let truck = wc.addUnit("recovery", ai, point.x, point.z, !ai);
    const victim = Object.assign(wc.addUnit("tank", ai, victimPoint.x, victimPoint.z, !ai),
      { mode: "disabled", disabled: true, hp: 1 });
    if (ai) {
      for (const unit of [ship, truck, victim]) unit.guardCity = 4;
      ship.mode = truck.mode = "guard";
    }
    wc.simulation(1/30);
    assert.ok(ship.rescueVictim === victim, "救援任務確實選中該岸上傷車");
    for (let i=0; i<2000 && ship.ferryStage==="rescueDeparture"; i++) wc.updateFerries(.25);
    assert.equal(ship.ferryStage, "rescueToIsland");
    for (let i=0; i<20; i++) wc.updateFerries(.25);
    assert.equal(ship.ferryStage, "rescueToIsland");
    assert.equal(truck.mode, "aboard");
    assert.ok(truck.ferry === ship, "拖車確實綁定同一艘救援艦");
    assert.ok(victim.ferry !== ship, "岸上傷車沒有登船");

    const removeGuardsThenCapture = city => {
      for (const u of wc.units) if (u !== ship && u !== truck && u !== victim && u.enemy &&
        wc.specs[u.type].domain === "land" && Math.hypot(u.x-city.x,u.z-city.z)<13) u.dead = true;
      wc.capture(city);
      assert.equal(city.owned, true);
    };
    const refuge = scenario === "合法盟港" ? wc.cities[2] : null;
    if (ai) {
      if (refuge) {
        for (const c of wc.cities) if (c.allianceId === home.index) c.allianceId = undefined;
        home.allianceId = refuge.allianceId = home.index;
        refuge.owned = false;
        assert.ok(wc.navalRoute(ship, refuge.landingPosition).length > 0);
      } else home.allianceId = undefined;
      removeGuardsThenCapture(home);
      wc.updateFerries(.25);
      assert.ok(truck.ferry === ship, "拖車確實綁定同一艘救援艦");
      assert.ok(!victim.dead);
    }
    const before = [ship.x, ship.z, ship.hp];
    if (!immediateLoad) {
      if (ai) removeGuardsThenCapture(accident);
      else wc.destroyCombatUnit(victim);
      assert.ok(victim.dead && truck.dead, "確定報廢的傷車和拖車均列戰損");
      assert.ok(!ship.dead, "運輸艦沒有沉沒");
      assert.equal(ship.ferryStage, undefined);
      assert.ok(!ship.recoveryMission && !ship.navalRoute && !truck.ferry && !victim.ferry);
      assert.deepEqual([ship.x, ship.z, ship.hp], before);
      assert.equal(truck.recoveryTransport, false);
      assert.equal(victim.recoveryTransport, false);
      const warLosses = () => wc.battleLogEntries.filter(e => e.rawText.includes("傷車與救援車共 2 輛列為戰損"));
      assert.equal(warLosses().length, 1);
      assert.equal(wc.battleLogEntries.filter(e => e.rawText.includes("救援運輸艦沉沒")).length, 0);
      if (!ai) wc.save();
      const state = JSON.parse(localStorageMock.getItem("warclash-save"));
      assert.ok(!state.units.some(u => u.recoveryMission), "已結算才存檔，不可復活拖車或船運");
      assert.ok(state.units.some(u => u.type === ship.type && u.x===before[0] && u.z===before[1]));
      assert.ok(!state.units.some(u => u.type === "recovery" && u.x===truck.x && u.z===truck.z));
      for (let i=0;i<10;i++) wc.updateFerries(.25);
      assert.equal(warLosses().length,1);
      return;
    }
    // 焚毀或退出的原因未保留在舊檔：仿先前存檔的單車名冊，不補記無證據的戰損。
    victim.dead = true;
    wc.save();
    assert.ok(victim.dead);
    if (immediateLoad) {
      const state = JSON.parse(localStorageMock.getItem("warclash-save"));
      const vesselIndex = state.units.findIndex(u => u.recoveryMission);
      const vessel = state.units[vesselIndex];
      const truckRecord = state.units[vessel?.rescueTruckIndex];
      assert.equal(vessel?.ferryStage, "rescueToIsland");
      assert.equal(vessel.rescueVictimIndex, undefined, "傷車已不在自動存檔名冊");
      assert.equal(truckRecord?.ferryIndex, vesselIndex);
      const rawPosition = [vessel.x, vessel.z, truckRecord.x, truckRecord.z];
      ({wc,localStorageMock}=bootRealEngine(campMod.readCampaignFile(JSON.stringify({
        format:"war-clash-campaign",version:1,campaign:state
      }))));
      ship = wc.units.find(u=>u.recoveryMission);
      assert.ok(ship, "異常發生當下的存檔不能丟掉完好的救援船及拖車");
      truck = ship.rescueTruck;
      assert.equal(ship.rescueVictim,null);
      assert.equal(ship.ferryStage,"rescueReturn");
      assert.ok(truck?.ferry===ship && truck.mode==="aboard");
      assert.deepEqual([ship.x,ship.z,truck.x,truck.z],rawPosition);
    }
    wc.updateFerries(.25);
    assert.ok(!ship.dead && !truck.dead, "事故地的傷車消失不能判成乘員隨船沉沒");
    assert.equal(ship.ferryStage,"rescueReturn");
    assert.equal(ship.rescueVictim,null);
    if (!immediateLoad) assert.equal(victim.recoveryTransport,false);
    assert.ok(truck.ferry === ship, "拖車仍綁定同一艘救援艦");
    assert.equal(truck.mode,"aboard");
    assert.equal(ship.hp,before[2]);
    assert.ok(Math.hypot(ship.x-before[0],ship.z-before[1]) < 15);
    const atSave = [ship.x, ship.z, truck.x, truck.z];
    wc.save();
    const campaign = campMod.readCampaignFile(JSON.stringify({
      format:"war-clash-campaign",version:1,campaign:JSON.parse(localStorageMock.getItem("warclash-save")),
    }));
    ({wc, localStorageMock} = bootRealEngine(campaign, !ai));
    ship = wc.units.find(u => u.recoveryMission && u.ferryStage === "rescueReturn");
    assert.ok(ship, "未把已無岸上傷車的返航任務誤判成無效存檔");
    assert.equal(ship.rescueVictim, null);
    truck = ship.rescueTruck;
    assert.deepEqual([ship.x,ship.z,truck.x,truck.z],atSave);
    assert.ok(truck.ferry === ship, "拖車仍綁定同一艘救援艦");
    assert.equal(truck.mode,"aboard");
    if (scenario === "無盟港") {
      for (let i=0; i<36; i++) wc.updateFerries(.25);
      assert.deepEqual([ship.x,ship.z,truck.x,truck.z],atSave,"沒有合法碼頭，不靠敵岸或瞬移");
      assert.ok(!ship.dead && !truck.dead);
      wc.damageUnit(ship, ship.max + 100);
      wc.updateFerries(.25);
      assert.ok(ship.dead && truck.dead,"真正沉船仍會損失船上拖車");
      return;
    }
    let traversed = false;
    for (let i=0; i<2000 && ship.ferryStage==="rescueReturn"; i++) {
      const [x,z] = [ship.x,ship.z];
      wc.updateFerries(.25);
      const moved = Math.hypot(ship.x-x,ship.z-z);
      assert.ok(moved < 15, "每個畫格按正常速度航行，不得瞬移");
      traversed ||= moved > 0;
    }
    assert.ok(traversed, "有可用港口須真的沿海路返航");
    assert.equal(ship.ferryStage, undefined);
    assert.ok(!ship.dead && !truck.dead);
    assert.equal(truck.ferry,null);
    assert.equal(truck.recoveryTransport,false);
    assert.ok(wc.cityIsland(truck) === wc.cityIsland(refuge ? wc.cities[refuge.index] : wc.base), "卸船地是合法泊位所在陸地");
  });
}

test("救援戰損：沉船當格終止航程，已登船才算隨艦損失，不到港", () => {
  const {wc, localStorageMock}=bootRealEngine(undefined,true);
  const island=wc.resourceIslands.find(isl=>isl.resourceIsland && isl!==wc.cityIsland(wc.base) &&
    !wc.cities.some(c=>wc.cityIsland(c)===isl));
  const p=island.landingPosition.inland;
  for (const u of wc.units) u.dead=true;
  wc.setAutoMuster(false);
  const truck=wc.addUnit("recovery",false,wc.ferryDock.inland.x,wc.ferryDock.inland.z,true);
  const victim=Object.assign(wc.addUnit("tank",false,p.x,p.z,true),{disabled:true,hp:1,mode:"disabled"});
  const ship=wc.addUnit("troopship",false,wc.ferryDock.x,wc.ferryDock.z,true);
  wc.simulation(1/30);
  assert.equal(ship.rescueTruck,truck);
  assert.equal(ship.rescueVictim,victim);
  for(let i=0;i<2000 && ["rescueDeparture","rescueToIsland"].includes(ship.ferryStage);i++) wc.updateFerries(.25);
  assert.equal(ship.ferryStage,"rescueWaiting");
  // 用真實任務抵達外島，再固定到兩台車登船之間的同一格。
  ship.ferryStage="rescueBoarding";
  Object.assign(truck,{mode:"aboard",ferry:ship,x:ship.x,z:ship.z});
  Object.assign(victim,{mode:"embarking",ferry:ship});
  ship.navalRoute={target:wc.ferryDock,route:[wc.ferryDock],step:0};
  const at=[ship.x,ship.z], victimAt=[victim.x,victim.z];
  wc.damageUnit(ship,ship.max+100);
  assert.ok(ship.dead);
  assert.ok(truck.dead,"已上船拖車不能被強制移回岸上");
  assert.ok(!victim.dead,"還沒登船的戰車不會隨艦損失");
  assert.equal(ship.ferryStage,undefined,"當格結束航程，不等待下一個模擬步");
  assert.ok(!ship.navalRoute);
  wc.save();
  const state=JSON.parse(localStorageMock.getItem("warclash-save"));
  assert.ok(!state.units.some(u=>u.recoveryMission));
  const report=()=>wc.battleLogEntries.filter(e=>e.rawText.includes("救援運輸艦沉沒"));
  assert.equal(report().length,1);
  assert.match(report()[0].rawText,/1 輛隨艦損失/);
  for(let i=0;i<10;i++)wc.updateFerries(.25);
  assert.deepEqual([ship.x,ship.z],at);
  assert.deepEqual([truck.x,truck.z],at,"沉船時不能把車搬回岸上");
  assert.deepEqual([victim.x,victim.z],victimAt);
  assert.equal(report().length,1);
});

test("城際戰線規劃的單次守軍快照依照原本條件、城市與部隊順序", () => {
  const { wc } = bootRealEngine(undefined, true);
  const a = wc.cities.find(c => !c.owned);
  const add = (type, state = {}, enemy = true) => Object.assign(
    wc.addUnit(type, enemy, a.x + 5, a.z + 2, true),
    { guardCity: a.index, mode: "guard" }, state
  );
  const tank = add("tank");
  const infantry = add("infantry");
  const air = add("jet");
  const disabled = add("tank", { disabled:true });
  const sea = add("ship");
  const friend = add("tank", {}, false);
  const scout = add("tank", {mode:"rivalScout"});
  const camp = add("tank", {resourceTarget:wc.resourceIslands[0]});
  const reference = index => wc.units.filter(u => u.enemy && !u.dead && !u.disabled &&
    !wc.activeJointUnitOrder(u) && u.guardCity === index && u.mode === "guard" &&
    !u.resourceTarget && wc.specs[u.type].domain !== "sea");
  const groups = wc.snapshotRivalPlanningGuards();
  for (const city of wc.cities) assert.deepEqual(Array.from(groups.get(city.index) ?? []),
    Array.from(reference(city.index)));
  assert.deepEqual(Array.from(groups.get(a.index)).slice(-3), [tank, infantry, air]);
  for (const u of [disabled,sea,friend,scout,camp]) assert.ok(!groups.get(a.index).includes(u));
  tank.mode = "rivalAttack";
  assert.ok(!wc.snapshotRivalPlanningGuards().get(a.index).includes(tank));
});

test("真正失守隔離原盟港：閉港等候及讀檔，重開後安全卸載", () => {
  let {wc,localStorageMock}=bootRealEngine(undefined,true);
  wc.setAutoMuster(false);
  for(const u of wc.units)u.dead=true;
  const home=wc.cities[13],refuge=wc.cities[31],accident=wc.cities[69],group=home.index;
  for(const c of wc.cities) if(c.allianceId===group)c.allianceId=undefined;
  home.owned=refuge.owned=false;
  home.allianceId=refuge.allianceId=group;

  const repair=home.facilities[0],dock=home.landingPosition;
  repair.hp=repair.max;
  let ship=Object.assign(wc.addUnit("carrier",true,dock.x,dock.z,true),{mode:"guard",guardCity:13});
  let truck=Object.assign(wc.addUnit("recovery",true,repair.x,repair.z,true),{mode:"guard",guardCity:13});
  let victim=Object.assign(wc.addUnit("tank",true,accident.x,accident.z,true),
    {mode:"disabled",guardCity:13,disabled:true,hp:1});
  wc.simulation(1/30);
  assert.equal(ship.rescueTruck,truck);
  assert.equal(ship.rescueVictim,victim);
  // 建立合法海上返航存檔情境；既有題目另驗接運與登船。
  const atSea=accident.landingPosition;
  Object.assign(ship,{x:atSea.x,z:atSea.z,ferryStage:"rescueReturn",navalRoute:null});
  for (const u of [truck,victim]) Object.assign(u,{x:atSea.x,z:atSea.z,mode:"aboard",ferry:ship,recoveryTransport:true});
  assert.equal(truck.mode,"aboard");assert.equal(victim.mode,"aboard");
  for(const u of wc.units) if(u!==ship&&u!==victim&&u!==truck&&u.enemy&&wc.specs[u.type].domain==="land"&&
    Math.hypot(u.x-home.x,u.z-home.z)<13) u.dead=true;
  // 備援城先退盟，已完成合法出航的任務回不了原港。
  refuge.allianceId=undefined;
  wc.capture(home);
  assert.equal(home.owned,true);
  const at=[ship.x,ship.z];
  for(let i=0;i<5;i++)wc.updateFerries(.25);
  assert.deepEqual([ship.x,ship.z],at);
  assert.equal(ship.rescueRefuge?.alliance,group);
  assert.equal(ship.rescueRefuge?.ports[0][0],refuge.index);
  wc.save();
  const envelope={format:"war-clash-campaign",version:1,campaign:JSON.parse(localStorageMock.getItem("warclash-save"))};
  const port=campMod.readCampaignFile(JSON.stringify(envelope));
  const record=port.units.find(u=>u.recoveryMission);
  assert.deepEqual(record.rescueRefuge,{alliance:group,waiting:true,victimFollows:true,ports:[[refuge.index,refuge.nation]]});
  const bad=structuredClone(envelope);
  bad.campaign.units.find(u=>u.recoveryMission).rescueRefuge.ports.push([refuge.index,"重複"]);
  assert.throws(()=>campMod.readCampaignFile(JSON.stringify(bad)),/部隊資料無效/);
  ({wc}=bootRealEngine(port,true));
  ship=wc.units.find(u=>u.recoveryMission);
  assert.deepEqual([ship.x,ship.z],at);
  ({rescueTruck:truck,rescueVictim:victim}=ship);
  assert.equal(truck.ferry,ship);assert.equal(victim.ferry,ship);
  const harbor=wc.cities[refuge.index],nation=harbor.nation;
  harbor.allianceId=group;
  harbor.nation="測試易主";
  for(let k=0;k<70;k++) wc.simulation(1/30);
  assert.deepEqual([ship.x,ship.z],at,"已易主的港口不能因代號相同而接船");
  harbor.nation=nation;
  for(let k=0;k<80&&ship.guardCity!==harbor.index;k++) wc.simulation(1/30);
  assert.equal(ship.guardCity,harbor.index);
  assert.equal(truck.guardCity,harbor.index);
  assert.equal(victim.guardCity,harbor.index);
  assert.equal(ship.rescueRefuge,undefined);
  let steps=0;
  for(;steps<2000&&ship.ferryStage==="rescueReturn";steps++){
    const before=[ship.x,ship.z];
    wc.updateFerries(.25);
    assert.ok(Math.hypot(ship.x-before[0],ship.z-before[1])<15);
  }
  assert.ok(steps>1&&steps<2000);
  assert.equal(ship.ferryStage,undefined);
  assert.ok(!ship.dead&&!truck.dead&&!victim.dead);
  assert.equal(truck.ferry,null);assert.equal(victim.ferry,null);
  assert.equal(wc.cityIsland(truck),wc.cityIsland(harbor));
  assert.equal(wc.cityIsland(victim),wc.cityIsland(harbor));
  assert.equal(truck.tow,victim);
});

for (const reload of [false, true]) test(`兩艘普通運輸艦在同一出航泊位依序登船（${reload ? "讀檔" : "不中斷"}）`, () => {
  let ctx = bootRealEngine(undefined, true);
  let { wc } = ctx;
  for (const unit of wc.units) unit.dead = true;
  const dock = wc.ferryDock;
  // 這兩個資源島是固定世界的兩個獨立跨海目標。
  const targets = ["近岸小島", "離岸大島"].map(name => wc.resourceIslands.find(o => o.name === name));
  assert.ok(targets.every(x => x?.landingPosition?.inland && wc.cityIsland(x) !== wc.cityIsland(wc.base)));
  const targetIDs = targets.map(t => wc.resourceIslands.indexOf(t));
  let ships = [wc.addUnit("troopship", false, dock.x + 11, dock.z),
    wc.addUnit("landing", false, dock.x + 19, dock.z)];
  for (let i = 0; i < 7; i++) wc.addUnit(i < 4 ? "tank" : "apc", false, dock.inland.x, dock.inland.z);
  for (const target of targets) {
    wc.selectResourceIsland(target);
    ctx.mockDoc.getElementById("squad-size").value = "4";
    ctx.mockDoc.getElementById("attack").click();
  }
  assert.deepEqual(ships.map(s => s.ferryStage), ["boarding", "boarding"]);
  let reloaded = !reload, sawWaiting = false;
  for (let step = 0; step < 390; step++) {
    wc.simulation(1/30);
    const [first, second] = ships;
    if (ships.some(s => s.ferryStage === "boarding") &&
        Math.max(...ships.map(s => Math.hypot(s.x - wc.ferryDock.x, s.z - wc.ferryDock.z))) < 28)
      assert.ok(Math.hypot(first.x - second.x, first.z - second.z) >= 6.35, JSON.stringify({t:wc.time,dock:{x:wc.ferryDock.x,z:wc.ferryDock.z},ships:ships.map(s=>[s.x,s.z,s.ferryStage,s.rescueBerthHold?.point])}));
    if (ships.some(s => s.rescueBerthHold)) sawWaiting = true;
    if (!reloaded && first.ferryStage === "outbound" && second.rescueBerthHold) {
      wc.save();
      const stored = JSON.parse(ctx.localStorageMock.getItem("warclash-save"));
      const read = campMod.readCampaignFile(JSON.stringify({ format: "war-clash-campaign", version: 1, campaign: stored }));
      ctx = bootRealEngine(read, true);
      wc = ctx.wc;
      ships = targetIDs.map((id) => wc.units.find(s => !s.enemy && !s.dead && s.ferryIsland === id));
      assert.deepEqual(ships.map(s => s?.ferryStage), ["outbound", "boarding"]);
      assert.deepEqual(ships.map(s => wc.units.filter(u => !u.dead && u.ferry === s).length), [4, 3]);
      reloaded = true;
    }
    if (reloaded && ships.every(s => s.ferryStage === "outbound")) break;
  }
  assert.ok(reloaded && sawWaiting);
  assert.deepEqual(ships.map(s => s.ferryStage), ["outbound", "outbound"]);
  const cargo = ships.map(s => wc.units.filter(u => !u.dead && u.ferry === s && u.mode === "aboard"));
  assert.deepEqual(cargo.map(row => row.length), [4, 3]);
  assert.ok(cargo[0].every(u => u.type === "tank") && cargo[1].every(u => u.type === "apc"));
});

test("普通運輸艇返港沿用去程的非目的港口避讓；不攔自己的泊位", () => {
  const { wc } = bootRealEngine(undefined, true);
  const city = wc.cities.find(c => c.name === "極北首府");
  const berth = city?.harborOutpost?.berth ?? city?.navalPosition;
  assert.ok(berth && city.landingPosition);
  for (const unit of wc.units) unit.dead = true;
  const guard = wc.addUnit("destroyer", true, berth.x + 8, berth.z, true);
  Object.assign(guard, { mode: "guard", guardCity: city.index, guardAnchor: null });
  assert.ok(!guard.dead);
  const boat = wc.addUnit("landing", false, berth.x - 60, berth.z, true);
  wc.populateCombatGrids();
  const goal = { x: berth.x + 100, z: berth.z };
  const getHarbor = (stage, destination=goal) => {
    boat.ferryStage = stage;
    return wc.cityAvoidanceWaypoint(boat, goal.x, goal.z, null, destination, [goal])
      .find(h => h.x === berth.x && h.z === berth.z);
  };
  const outbound = getHarbor("outbound");
  assert.ok(outbound?.radius > 15, "旁港有未停用的作戰守軍");
  for (const stage of ["returnCoast","returnSea","returnDock"]) {
    assert.equal(getHarbor(stage)?.radius, outbound.radius, "所有通常返航階段繼承同一個港口避讓");
  }
  assert.equal(getHarbor("returnDock",city.landingPosition), undefined, "真正要靠泊的港口不能被排除");
  guard.disabled = true;
  wc.populateCombatGrids();
  assert.equal(getHarbor("returnDock")?.radius, 15, "守軍失能後不保留擴張圈");
});


test("返港繞行中新增另一港口守軍時，不再沿過期的繞行航點前進", () => {
  const { wc } = bootRealEngine(undefined, true);
  const city = wc.cities.find(c => c.name === "蒼洋新都");
  const berth = city?.navalPosition;
  assert.ok(berth);
  for(const unit of wc.units) unit.dead=true;
  const start={ x:berth.x+120,z:berth.z }, unsafe={ x:berth.x+55,z:berth.z };
  const boat=wc.addUnit("landing",false,start.x,start.z,true);
  const dest=wc.ferryDock;
  boat.ferryStage="returnCoast";
  boat.navalRoute={target:dest,route:[dest],step:0,patrolBypass:{route:[unsafe],step:0,resume:1}};
  wc.populateCombatGrids();
  assert.equal(wc.navalWaypoint(boat,dest),unsafe,"未有守軍時，先前繞行點仍可使用");
  const guard=wc.addUnit("destroyer",true,berth.x+18,berth.z,true);
  Object.assign(guard,{mode:"guard",guardCity:city.index});
  wc.populateCombatGrids();
  wc.time+=0.34;
  const next=wc.navalWaypoint(boat,dest);
  assert.notEqual(next,unsafe,"新岸防成立後不再航向已進入射程的航點");
  assert.equal(boat.ferryStage,"returnCoast","重新找路本身不代表任務完成或消失");
});


test("雙港警戒重疊時，卡住的返航艇改走更寬的合法水路",()=>{
 const {wc}=bootRealEngine(undefined,true);
 const c=wc.cities.find(x=>x.name==="蒼洋新都"),b=c.navalPosition;
 const st={x:889.1684547817638,z:497.46974486297114};
 const boat=wc.addUnit("landing",false,st.x,st.z,true);
 boat.ferryStage="returnCoast";
 const guard=wc.addUnit("destroyer",true,b.x+18,b.z,true);
 Object.assign(guard,{guardCity:c.index,mode:"guard"});
 wc.populateCombatGrids();
 const initial=wc.navalWaypoint(boat,wc.ferryDock);
 assert.deepEqual([initial.x,initial.z],[st.x,st.z],"等待時不得跳過尚未檢查的航段");
 assert.ok(wc.currentWideReturnPatrol(boat)?.work);
 const costs=[];
 let n=0;
 while (wc.currentWideReturnPatrol(boat)?.work && n++ < 320) {
  const at=performance.now();
  const ops=wc.advanceWideReturnPatrols();
  assert.ok(ops<=512,"整幀工作量有共同上限");
  costs.push(performance.now()-at);
 }
 const next=wc.navalWaypoint(boat,wc.ferryDock);
 console.log("寬域分段避讓專項",JSON.stringify({slices:n,maxMs:Math.max(...costs),st,next,routeLength:boat.navalRoute?.patrolBypass?.route.length||0}));
 assert.ok(n>1 && n<320,"大型規劃跨幀完成而非永遠拖延");
 assert.ok(next&&Math.hypot(next.x-st.x,next.z-st.z)>5,"不得一直把原位置當成下一個航點");
 const bypass=boat.navalRoute.patrolBypass;
 assert.ok(bypass?.route.length>=2);
 const row=[st,...bypass.route];
 const hazard={x:b.x,z:b.z,radius:wc.specs.destroyer.range+18+5};
 for(let i=1;i<row.length;i++){
  assert.ok(wc.waterRouteClear(row[i-1],row[i]),"每段必須使用合法海面，不能直接跨陸地");
  assert.ok(!wc.warningZoneIntersects(row[i-1],row[i],hazard),"不能穿入另一個駐守港警戒區");
 }
});



test("多艘返航艇共享搜尋上限，舊航程取消不串到新航程",()=>{
 const {wc}=bootRealEngine(undefined,true);
 const c=wc.cities.find(x=>x.name==="蒼洋新都"),b=c.navalPosition;
 const st={x:889.1684547817638,z:497.46974486297114};
 const a=wc.addUnit("landing",false,st.x,st.z,true);
 const bboat=wc.addUnit("landing",false,st.x,st.z,true);
 const freed=wc.addUnit("landing",false,st.x,st.z,true);
 for(const unit of [a,bboat,freed]) unit.ferryStage="returnCoast";
 const guard=wc.addUnit("destroyer",true,b.x+18,b.z,true);
 Object.assign(guard,{guardCity:c.index,mode:"guard"});
 wc.populateCombatGrids();
 for(const unit of [a,bboat,freed]) wc.navalWaypoint(unit,wc.ferryDock);
 assert.equal(wc.wideReturnPatrolQueue.size,3);
 const first=wc.currentWideReturnPatrol(a),second=wc.currentWideReturnPatrol(bboat);
 // 固定假時間讓每次量額看得到輪轉，不受測試機負載影響。
 let checks=0;
 const n=wc.advanceWideReturnPatrols(()=>checks++/22);
 assert.ok(n>32&&n<=44);
 assert.equal(wc.wideReturnPatrolQueue.keys().next().value,freed,"第二艘後輪到第三艘，不重新從第一艘開始");
 assert.equal(wc.currentWideReturnPatrol(a),first);
 assert.equal(wc.currentWideReturnPatrol(bboat),second);
 freed.navalRoute=null;
 wc.advanceWideReturnPatrols(()=>0);
 assert.equal(wc.currentWideReturnPatrol(freed),null,"改換航程後舊規劃被丟棄");
 assert.equal(wc.wideReturnPatrolQueue.has(freed),false);
 a.dead=true;
 wc.advanceWideReturnPatrols(()=>0);
 assert.equal(wc.wideReturnPatrolQueue.has(a),false);
 bboat.x+=1;
 assert.equal(wc.currentWideReturnPatrol(bboat),null,"船實際位置改變後，舊規劃不能生效");
});

test("等待規劃時新增港口威脅，套用前用目前守軍阻擋過期航段",()=>{
 const {wc}=bootRealEngine(undefined,true);
 const c=wc.cities.find(x=>x.name==="蒼洋新都"),b=c.navalPosition;
 const st={x:b.x+135,z:b.z}, first={x:b.x+60,z:b.z};
 const boat=wc.addUnit("landing",false,st.x,st.z,true);
 const voyage={target:wc.ferryDock,route:[b],step:0};
 boat.ferryStage="returnCoast";
 boat.navalRoute=voyage;
 wc.enqueueWideReturnPatrol(boat,voyage,[]);
 const job=wc.currentWideReturnPatrol(boat);
 job.work=null;
 job.result={route:[first],step:0,resume:1};
 wc.wideReturnPatrolQueue.delete(boat);
 const guard=wc.addUnit("destroyer",true,b.x+18,b.z,true);
 Object.assign(guard,{guardCity:c.index,mode:"guard"});
 wc.populateCombatGrids();
 const live=wc.cityAvoidanceWaypoint(boat,first.x,first.z,null,wc.ferryDock,[first]);
 assert.ok(live.some(h=>wc.warningZoneIntersects(boat,first,h)),"測試的首段確實撞進新警戒");
 assert.notEqual(wc.navalWaypoint(boat,wc.ferryDock),first);
 assert.notEqual(voyage.patrolBypass,job.result);
 assert.deepEqual([boat.x,boat.z],[st.x,st.z],"檢查本身不移動船舶");
});

test("三倍速延後取得較長航線，進度偵測不能在首次航行時就清除新路",()=>{
 const {wc}=bootRealEngine(undefined,true);
 const c=wc.cities.find(x=>x.name==="蒼洋新都"),p=c.navalPosition;
 const origin={x:889.1684547817638,z:497.46974486297114};
 const ship=wc.addUnit("landing",false,origin.x,origin.z,true);
 Object.assign(ship,{ferryStage:"returnCoast",ferryIsland:wc.resourceIslands.findIndex(x=>x.name==="海盜島"),ferryManifestSize:3});
 const guard=wc.addUnit("destroyer",true,p.x+18,p.z,true);
 Object.assign(guard,{guardCity:c.index,mode:"guard"});
 wc.populateCombatGrids();
 wc.time=181;
 wc.navalWaypoint(ship,wc.ferryDock);
 const job=wc.currentWideReturnPatrol(ship);
 assert.ok(job?.work);
 for(let i=0;i<400&&job.work;i++)wc.advanceWideReturnPatrols(()=>0);
 assert.ok(job.result?.route.length>=2);
 // 模擬較少畫面幀、每幀多次戰役步進後才採用結果，起初的較短 ETA 已過期。
 wc.time=197;
 ship.ferryProgress={stage:"returnCoast",sample:195,lastStep:166,remaining:100,blocked:false};
 wc.updateFerries(1/30);
 assert.equal(ship.navalRoute?.patrolBypass,job.result,"第一次用新 ETA 不能清除已驗證可通行的航路");
 assert.equal(ship.ferryProgress.lastStep,166,"找到新路不等於船已實際移動足夠距離");
 assert.ok(!ship.ferryProgress.blocked);
 for(let i=0;i<70;i++){wc.time+=1/30;wc.updateFerries(1/30);}
 assert.ok(Math.hypot(ship.x-origin.x,ship.z-origin.z)>25);
 assert.equal(ship.ferryStage,"returnCoast");
});

test("跨海返航：重播實玩警戒快照，首輪失敗後仍能分段找回原港",()=>{
 const {wc}=bootRealEngine(undefined,true);
 const frozen=JSON.parse(fs.readFileSync(path.join(dir,"fixtures","ferry-return-frozen.json"),"utf8"));
 const {origin,v,h}=frozen;
 assert.ok(h.length===92);
 function finish(g) {
  let r,n=0;
  do {r=g.next();n++;}while(!r.done&&n<90000);
  assert.ok(r.done,"搜尋應有上限");
  return {result:r.value,operations:n};
 }
 assert.equal(finish(wc.navalPatrolSearch(origin,v,h,true)).result,null,"保留未加備用路網時的失敗");
 const {result,operations}=finish(wc.wideReturnPatrolSearch(origin,v,h));
 assert.ok(result?.route.length>=2);
 assert.ok(operations<55000,"備用嘗試也必須能在有限的幀內分段完成");
 assert.equal(result.route.at(-1).x,wc.ferryDock.x);
 assert.equal(result.route.at(-1).z,wc.ferryDock.z);
 const row=[origin,...result.route];
 for(let i=1;i<row.length;i++) {
  assert.ok(i===1?wc.navalDepartureClear(row[i-1],row[i]):wc.waterRouteClear(row[i-1],row[i]),"所有航段依舊驗證岸線");
  assert.ok(!h.some(r=>wc.warningZoneIntersects(row[i-1],row[i],r)),"所有航段仍避開原來的遊戲警戒圈");
 }
});

test("跨海返航：路過其他戰線的協防單位不交火，涉及守城、主動戰線及還擊照常", () => {
 const {wc}=bootRealEngine(undefined,true);
 const defended=wc.cities[83];
 wc.time=167;
 const ferry={type:"landing",mode:"ferry",ferryStage:"returnCoast",enemy:false,x:0.54,z:404.38};
 const support={type:"attackheli",mode:"alliedSupport",target:83,guardCity:7,enemy:true};
 assert.equal(wc.offMissionReturnContact(support,ferry),true,"返航時遠離另一支援目標，不因相遇開打");
 assert.equal(wc.offMissionReturnContact({type:"landing",mode:"ferry",ferryStage:"outbound",ferryDestination:83,enemy:true,guardCity:14},ferry),true);
 assert.equal(wc.offMissionReturnContact({...support,enemy:false},{...ferry,enemy:true}),true,"反方返港一樣");
 assert.equal(wc.offMissionReturnContact(support,{...ferry,x:defended.x,z:defended.z}),false,"支援城本地戰鬥仍可發生");
 assert.equal(wc.offMissionReturnContact({...support,lastAttacker:ferry,lastAttackedAt:166},ferry),false,"允許實際還擊");
 assert.equal(wc.offMissionReturnContact({...support,mode:"rivalAttack"},ferry),false,"不是全域禁打");
 assert.equal(wc.offMissionReturnContact({type:"landing",mode:"ferry",ferryStage:"outbound",ferryDestination:83,enemy:true,raidGroup:32},ferry),false,"主動進攻的運輸不誤判為協防");
 assert.equal(wc.offMissionReturnContact(support,{...ferry,ferryStage:"outbound"}),false,"未放寬去程");
});

test("跨海返航：在回報座標開啟真實戰役步進，無關協防不打、還擊仍能命中", () => {
 const fixture = (retaliate) => {
   const {wc} = bootRealEngine(undefined,true);
   for (const u of wc.units) u.dead=true;
   const home=wc.cities[7], objective=wc.cities[83];
   home.allianceId=objective.allianceId=30001;
   objective.alliedDefenseDamageUntil=20;
   const ship=wc.addUnit("landing",false,0.542,404.377,true);
   Object.assign(ship,{mode:"ferry",ferryStage:"returnCoast",ferryIsland:0,ferryManifestSize:0});
   const support=wc.addUnit("attackheli",true,6.542,404.377,true);
   Object.assign(support,{mode:"alliedSupport",target:83,guardCity:7,flightState:"cruise",fuel:999});
   if(retaliate){support.lastAttackedAt=wc.time; support.lastAttacker=ship;}
   const ammo=support.ammo;
   for(let i=0;i<45;i++)wc.simulation(1/30);
   assert.equal(support.mode,"alliedSupport","仍有實際協防任務");
   return {ship,support,ammo};
 };
 const passage=fixture(false);
 assert.equal(passage.support.ammo,passage.ammo,"不得向無關返航艇發射");
 assert.equal(passage.ship.hp,passage.ship.max);
 const retaliating=fixture(true);
 assert.ok(retaliating.support.ammo<retaliating.ammo,"有交火對象就可還擊");
 assert.ok(retaliating.ship.hp<retaliating.ship.max,"還擊確實扣耐久");
});
