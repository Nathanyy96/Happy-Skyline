import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

const require = createRequire(import.meta.url);
const { validate } = require("./war-clash-service.cjs");
const server = createStaticServer();
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("http://127.0.0.1:" + server.address().port + "/?selftest&world", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !!window.warClash?.test);

  for (const islandId of ["resource", "pirate", "ruins"]) {
    const result = await page.evaluate(async (islandId) => {
      const g = window.warClash, t = g.test;
      const { readCampaignFile } = await import("./campaign-file.js");
      const check = (value, message) => { if (!value) throw Error(message); };
      const save = () => JSON.parse(t.serializedCampaign());
      const read = (state) => readCampaignFile(JSON.stringify({
        format: "war-clash-campaign", version: 1, campaign: state,
      }));
      t.clear();
      t.setRivalCheckDelay(10000);
      const island = g.islands.find(site => site.id === islandId);
      for (const site of g.islands.filter(site => site.resourceIsland && site !== island)) site.controller = "player";
      const distance = (city) => Math.hypot(city.landingPosition.x - island.landingPosition.x,
        city.landingPosition.z - island.landingPosition.z);
      const ports = g.cities.filter(city => city.port && t.cityIsland(city) !== island)
        .sort((a, b) => distance(a) - distance(b));
      const prepare = (home, type) => {
        const dock = home.landingPosition;
        Object.assign(home, { owned: false, stock: 500, allianceId: undefined });
        const ship = g.addUnit("landing", true, dock.x, dock.z, true);
        Object.assign(ship, { mode: "guard", guardCity: home.index });
        const squad = Array.from({ length: 5 }, () => {
          const unit = g.addUnit(type, true, dock.inland.x, dock.inland.z, true);
          return Object.assign(unit, { mode: "guard", guardCity: home.index });
        });
        return { ship, squad, dock };
      };
      const advance = (timeout, until, sample = () => {}) => {
        const end = g.getState().time + timeout;
        while (g.getState().time < end) {
          t.simulate(0.2);
          sample();
          if (until()) return true;
        }
        return false;
      };
      const sail = (fleet, expected) => {
        let cargo, sailed = 0, previous, defended = false, exchanged = false, contested = false, suspended = false;
        const incumbent = island.aiControllerIndex;
        const stages = new Set();
        const done = advance(390, () => island.aiControllerIndex === expected.index && !island.contested, () => {
          if (fleet.ship.ferryStage) stages.add(fleet.ship.ferryStage);
          if (!cargo && fleet.ship.ferryStage === "boarding")
            cargo = g.units.filter(unit => unit.ferry === fleet.ship);
          if (fleet.ship.ferryStage === "outbound") {
            if (previous) {
              const step = Math.hypot(fleet.ship.x - previous.x, fleet.ship.z - previous.z);
              check(step < 5, "渡海航程不得瞬移");
              sailed += step;
            }
            previous = { x: fleet.ship.x, z: fleet.ship.z };
          }
          if (island.controller === "pirate" && island.pirateShoreHp > 0 &&
              cargo?.some(unit => !unit.ferry && t.cityIsland(unit) === island)) defended = true;
          if (island.contested && cargo?.some(unit => unit.resourceTarget === island)) {
            contested = true;
            if (incumbent != null && !suspended) {
              check(island.aiControllerIndex === incumbent, "交戰中不按抵達順序改判島主");
              island.label.click();
              suspended = document.querySelector("#reward").textContent === "交戰中暫停";
            }
            if (cargo.some(unit => unit.lastAttacker?.enemy && unit.lastAttacker.guardCity !== expected.index) ||
                g.units.some(unit => unit.resourceTarget === island && unit.lastAttacker?.guardCity === expected.index)) exchanged = true;
          }
        });
        check(done, island.name + "未由" + expected.name + "接管，船況 " + [...stages] + "，守備 " + island.pirateShoreHp +
          "，駐島 " + g.units.filter(u => u.resourceTarget === island).map(u => [u.guardCity, u.hp, u.ammo, u.dead]));
        check(stages.has("boarding") && stages.has("outbound") && stages.has("returnCoast") && sailed > 12,
          "必須用原船載運部隊，真的過海後返港");
        check(cargo?.length >= 2 && cargo.every(unit => fleet.squad.includes(unit)), "使用現有陸軍");
        check(fleet.squad.filter(unit => unit.mode === "guard" && t.cityIsland(unit) === t.cityIsland(expected)).length >= 2,
          "派兵後保留兩支本城守軍");
        check(cargo.some(unit => !unit.dead && !unit.disabled && unit.resourceTarget === island && t.cityIsland(unit) === island),
          "接管必須有己方實體駐軍");
        return { city: expected.name, sailed: Math.round(sailed), defended, exchanged, contested, suspended };
      };

      const home = ports[0];
      const fleet = prepare(home, islandId === "pirate" ? "heavy" : "infantry");
      const first = sail(fleet, home);
      const capture = save();
      const islandRecord = capture.resourceIslandsState.find(site => site.name === island.name);
      check(islandRecord.aiControllerIndex === home.index, "備份保留原使用城邦");
      if (islandId === "pirate") {
        check(first.defended && island.pirateShoreHp === 0 && fleet.squad.some(u => u.hp < u.max),
          "海盜必須先抵抗，登陸部隊也要實際承受火力");
      }
      check(advance(165, () => !fleet.ship.ferryStage), "原船實際返港");
      check(Math.hypot(fleet.ship.x - fleet.dock.x, fleet.ship.z - fleet.dock.z) < 1.5, "原船停回原港");
      const cacheBefore = island.specialCache;
      const loyalty = island.loyalty;
      home.stock = 160;
      t.enableRivalCityEconomy();
      t.simulate(0.02);
      if (islandId === "resource")
        check(island.loyalty > loyalty && home.stock > 160, "資源聚落須以可見民心供應城邦");
      else check(cacheBefore > 0 && island.specialCache === 0 && home.stock > 160 + cacheBefore,
        "應回收特色島的實際庫存，轉入同一座城");

      let rival = null;
      if (islandId === "ruins") {
        const challenger = ports.find(city => city !== home && city.nation !== home.nation);
        const secondFleet = prepare(challenger, "heavy");
        // Keep the two city flags independent and keep consensual player raids off.
        const conquest = sail(secondFleet, challenger);
        check(conquest.contested && conquest.exchanged && conquest.suspended && island.specialCache === 0,
          "兩城須在島上真正交火後換手，發掘過的遺跡不能再次領取");
        rival = conquest;
      }
      const usingCity = g.cities[island.aiControllerIndex];
      island.label.click();
      t.updateHealthBars();
      check(g.units.some(unit => unit.resourceTarget === island && unit.guardCity === usingCity.index &&
        unit.tacticalVisible), "選取島嶼後顯示實際守軍");
      const panel = document.querySelector("#targetdesc").textContent;
      check(panel.includes(usingCity.name), "戰術欄須顯示新島主");
      const snapshot = save();
      const restored = read(snapshot);
      const savedIsland = snapshot.resourceIslandsState.find(site => site.name === island.name);
      const oldGuard = g.units.find(unit => unit.resourceTarget === island && unit.guardCity === usingCity.index);
      island.aiControllerIndex = undefined;
      island.specialCache = island.pirateShoreHp = 100;
      t.loadCampaignState(restored);
      check(island.aiControllerIndex === usingCity.index && island.specialCache === savedIsland.specialCache &&
        island.pirateShoreHp === savedIsland.pirateShoreHp && !g.units.includes(oldGuard) &&
        g.units.some(unit => unit.resourceTarget === island && unit.guardCity === usingCity.index),
      "讀檔延續島主、岸防、剩餘物資與實際守軍");
      return { island: island.name, first, rival, panel, stock: usingCity.stock, snapshot };
    }, islandId);
    validate(result.snapshot);
    delete result.snapshot;
    console.log(JSON.stringify(result));
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
