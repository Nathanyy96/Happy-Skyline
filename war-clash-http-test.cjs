const test = require("node:test"),
  assert = require("node:assert/strict");
const { createServer } = require("./server.cjs"),
  { createStore } = require("./save-service.cjs");
const { mkdtemp, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { backup } = require("node:sqlite");
test("War Clash routes, isolated authenticated cloud saves, validation and revisions", async () => {
  const directory = await mkdtemp(join(tmpdir(), "war-clash-save-"));
  const database = join(directory, "campaign.sqlite");
  const snapshot = join(directory, "restore.sqlite");
  let store, server, origin;
  async function start(filename) {
    store = createStore(filename);
    server = createServer({ store });
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    origin = "http://127.0.0.1:" + server.address().port;
  }
  async function stop() {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    server = undefined;
    store?.db.close();
    store = undefined;
  }
  let cookie = "";
  async function request(url, method = "GET", body, extra = {}) {
    return fetch(origin + url, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-City-Client": "bayfront",
        Origin: origin,
        Cookie: cookie,
        ...extra,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "manual",
    });
  }
  try {
    await start(database);
    assert.equal((await request("/war-clash")).status, 308);
    for (const p of [
      "/war-clash/",
      "/war-clash/game.js",
      "/war-clash/models.js",
      "/war-clash/navigation.js",
      "/war-clash/cloud.js",
      "/war-clash/campaign-file.js",
      "/war-clash/campaign-world.js",
      "/war-clash/campaign-world-data.js",
      "/war-clash/vendor/three.module.js",
    ]) {
      const r = await request(p);
      assert.equal(r.status, 200, p);
      assert.ok((await r.text()).length > 100);
      if (p.endsWith(".js"))
        assert.match(r.headers.get("content-type"), /javascript/);
    }
    const lobby = await (await request("/")).text();
    assert.match(lobby, /3 塊大陸、18 座島嶼的 84 座城市/);
    assert.match(lobby, /href="\/war-clash\/"/);
    assert.equal((await request("/api/war-clash/save")).status, 401);
    let r = await request("/api/session/login", "POST", {
      name: "wc-test-a",
      password: "test-password-only",
    });
    assert.equal(r.status, 200);
    cookie = r.headers.get("set-cookie").split(";")[0];
    assert.equal(
      (await (await request("/api/war-clash/save")).json()).save,
      null,
    );
    const state = {
      version: 3,
      upgradeLevel: 0,
      supplyStock: 900,
      money: 4200,
      time: 0,
      buildings: [{ type: "hq", x: -195, z: 65, hp: 2200 }],
      units: [
        {
          type: "tank",
          enemy: false,
          x: -190,
          z: 65,
          hp: 200,
          ammo: 20,
          target: null,
          mode: "idle",
        },
      ],
      cities: Array.from({ length: 18 }, () => ({
        hp: 180,
        fort: 80,
        owned: false,
        scouted: false,
        stock: 500,
      })),
    };
    const { readCampaignFile } = await import("./dist/war-clash/campaign-file.js");
    const pack = (campaign) =>
      JSON.stringify({ format: "war-clash-campaign", version: 1, campaign });
    assert.deepEqual(readCampaignFile(pack(state)), state);
    const expanded = { ...state,
      cities: [...state.cities, { ...state.cities[0], allyIndex: 19 }, { ...state.cities[0], allyIndex: 18 }],
      units: [{ ...state.units[0], target: 19, mode: "attack" }],
      scoutTimers: [{ index: 19, t: 2.5 }],
    };
    assert.deepEqual(readCampaignFile(pack(expanded)), expanded);
    require("./war-clash-service.cjs").validate(expanded);
    const continental = {
      ...state,
      cities: Array.from({ length: 36 }, (_, index) => ({
        ...state.cities[0],
        ...(index === 31 ? { reserveRoster: ["infantry", ["heavy", 80, 12]], requiresRescout: true } : {}),
        ...(index === 34 ? { owned: true, outpost: true, outpostRecruitAt: 120, formerAllianceId: 4 } : {}),
      })),
      units: Array.from({ length: 64 }, () => ({
        ...state.units[0], x: 1050, z: -430, target: 27, mode: "attack",
      })),
      attackOrders: [{ target: 27, limit: 6, expedite: true }],
      playerAlliance: 4,
      allianceOffer: null,
      rivalMissions: [
        { source: 5, target: 6, phase: "attack", deadline: 90, lastExchange: 20 },
        { source: 13, target: 14, phase: "scout", deadline: 120 },
      ],
      scoutTimers: [{ index: 27, t: 2.5 }],
    };
    assert.deepEqual(readCampaignFile(pack(continental)), continental);
    require("./war-clash-service.cjs").validate(continental);
    const rallying = {
      ...state,
      formations: [{ id: 7, t: 2.5 }],
      units: [{ ...state.units[0], formation: 7, rally: true, rallyX: -170, rallyZ: 65 }],
    };
    assert.deepEqual(readCampaignFile(pack(rallying)), rallying);
    const staffing = {
      ...state,
      rivalMissions: continental.rivalMissions.concat([
        { source: 21, target: 22, phase: "attack", deadline: 120, alliedJoint: true },
        { source: 29, target: 30, phase: "scout", deadline: 130 },
      ]),
      units: [...state.units, ...Array.from({ length: 301 }, () => ({ ...state.units[0], enemy: true, mode: "guard", guardCity: 3 }))],
      recruits: 6,
      recruitTimer: 8,
      recoveryUntil: 200,
      raidActive: false,
      allowRaids: true,
      training: [{ type: "infantry", remaining: 4, facility: "camp", facilityCity: 56 }],
      cities: Array.from({ length: 60 }, (_, index) => ({
        ...state.cities[0],
        ...(index === 56 ? { owned: true, autonomous: true, outpost: true,
          facilities: [{ type: "camp", hp: 475, ammo: 0 }] } : {}),
      })),
    };
    assert.deepEqual(readCampaignFile(pack(staffing)), staffing);
    r = await request("/api/war-clash/save", "PUT", { revision: 0, state: staffing });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).revision, 1);
    let saved = await (await request("/api/war-clash/save")).json();
    assert.deepEqual(saved.save.state, staffing);
    for (const invalid of [
      { units: [{ ...state.units[0], guardCity: 18 }] },
      { recruits: 61 },
      { recruitTimer: -1 },
      { recoveryUntil: -1 },
      { raidActive: "true" },
      { allowRaids: "true" },
      { training: [{ type: "tank", remaining: 13 }] },
      { training: [{ type: "unknown", remaining: 4 }] },
      { training: Array.from({ length: 129 }, () => ({ type: "tank", remaining: 4 })) },
      { attackOrders: [{ target: 28, limit: 6 }] },
      { cities: state.cities.map((city, index) => index === 0
        ? { ...city, reserveRoster: [["tank", -1, 15]] } : city) },
      { cities: state.cities.map((city, index) => index === 0
        ? { ...city, wallHp: [0, 401, 400, 400, 400, 400] } : city) },
      { cities: state.cities.map((city, index) => index === 0
        ? { ...city, owned: true, uprising: true, uprisingCapture: 31 } : city) },
      { rivalMissions: [{ source: 0, target: 1, phase: "scout", deadline: 50 },
        { source: 2, target: 1, phase: "scout", deadline: 50 }] },
    ]) {
      const invalidState = { ...state, ...invalid };
      assert.throws(() => readCampaignFile(pack(invalidState)));
      assert.throws(() => require("./war-clash-service.cjs").validate(invalidState));
    }
    const withExtraField = { ...state, cities: state.cities.map((city) => ({ ...city, mesh: null })) };
    assert.deepEqual(readCampaignFile(pack(withExtraField)), state);
    assert.throws(() => readCampaignFile(pack({ ...state, buildings: [] })));
    assert.throws(() => readCampaignFile(pack({ ...state, units: [{ ...state.units[0], resumeTarget: 99 }] })));
    assert.throws(() => readCampaignFile(" ".repeat(2 * 1024 * 1024 + 1)), /2 MiB/);
    assert.equal(
      (await (await request("/api/me/saves")).json()).length,
      0,
      "city saves remain separate",
    );
    await new Promise((r) => setTimeout(r, 1020));
    assert.equal(
      (await request("/api/war-clash/save", "PUT", { revision: 0, state }))
        .status,
      409,
    );
    const current = {
      ...staffing,
      campaignLayout: "continents-v1",
      cities: [...staffing.cities, ...Array.from({ length: 24 }, (_, i) => ({
        ...state.cities[0], ...(i === 0 ? { fortressTier: 3, wallHp: [0, 310, 400, 400, 400, 400], owned: true, uprising: true, uprisingCapture: 19.4 } : {}),
        ...(i === 1 ? { alliedDefenseDamageUntil: staffing.time + 12 } : {}),
      }))],
      buildings: [...state.buildings, { type: "wall", x: 10, z: 12, hp: 170 }, ...Array.from({ length: 118 }, () => ({
        type: "camp", x: 2300, z: -1500, hp: 400,
      }))],
      units: [
        ...Array.from({ length: 143 }, (_, index) => ({
          ...state.units[0], x: 3199, z: -3199, target: 83, mode: "attack", alliedReserve: index < 50,
          ...(index === 0 ? { type: "ssbn", hp: 2420 } : {}),
          ...(index === 1 ? { type: "landing", target: null, mode: "ferry", ferryIsland: 0, ferryStage: "pickup" } : {}),
          ...(index === 2 ? { target: null, mode: "embarking", ferryIndex: 1 } : {}),
          ...(index === 3 ? { target: null, mode: "retreat" } : {}),
        })),
        { ...state.units[0], autonomousHome: 56, guardCity: 56, mode: "guard" },
      ],
    };
    assert.deepEqual(readCampaignFile(pack(current)), current);
    for (const invalid of [
      { cities: current.cities.slice(0, 83) },
      { campaignLayout: "unknown-layout" },
      { cities: current.cities.slice(0, 60) },
      { cities: [{ ...current.cities[0], alliedDefenseDamageUntil: current.time + 16 }, ...current.cities.slice(1)] },
      { fuelStock: 2001 },
      { buildings: [...current.buildings, current.buildings[1]] },
      { units: [...current.units, ...Array(41).fill(current.units[0])] },
      { units: [{ ...current.units[0], x: 3200 }] },
      { units: [{ ...current.units[0], hp: 5001 }] },
      { units: [{ ...current.units[0], autonomousHome: 83 }] },
    ]) {
      assert.throws(() => readCampaignFile(pack({ ...current, ...invalid })));
      assert.throws(() => require("./war-clash-service.cjs").validate({ ...current, ...invalid }));
    }
    await new Promise((r) => setTimeout(r, 1020));
    assert.equal(
      (
        await request("/api/war-clash/save", "PUT", {
          revision: 1,
          state: { ...state, units: [{ ...state.units[0], x: 999999 }] },
        })
      ).status,
      422,
    );
    assert.equal(
      (
        await request(
          "/api/war-clash/save",
          "PUT",
          { revision: 1, state },
          { Origin: "https://unrelated.example" },
        )
      ).status,
      403,
    );
    await new Promise((resolve) => setTimeout(resolve, 1020));
    r = await request("/api/war-clash/save", "PUT", { revision: 1, state: current });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).revision, 2);
    saved = await (await request("/api/war-clash/save")).json();
    assert.deepEqual(saved.save.state, current);
    r = await request("/api/session/login", "POST", {
      name: "wc-test-b",
      password: "test-password-only",
    });
    cookie = r.headers.get("set-cookie").split(";")[0];
    assert.equal(
      (await (await request("/api/war-clash/save")).json()).save,
      null,
      "account isolation",
    );
    assert.equal((await request("/api/war-clash/save", "DELETE")).status, 405);
    await backup(store.db, snapshot);
    await stop();

    for (const filename of [database, snapshot]) {
      await start(filename);
      const login = await request("/api/session/login", "POST", {
        name: "wc-test-a",
        password: "test-password-only",
      });
      assert.equal(login.status, 200, "account survives restart or restore");
      cookie = login.headers.get("set-cookie").split(";")[0];
      const response = await request("/api/war-clash/save");
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), saved, "recruitment, training, recovery and revision survive");
      await stop();
    }
  } finally {
    await stop();
    await rm(directory, { recursive: true, force: true });
  }
});
