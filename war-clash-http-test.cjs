const test = require("node:test"),
  assert = require("node:assert/strict");
const { createServer } = require("./server.cjs"),
  { createStore } = require("./save-service.cjs");
test("War Clash routes, isolated authenticated cloud saves, validation and revisions", async () => {
  const store = createStore(":memory:"),
    server = createServer({ store });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = "http://127.0.0.1:" + server.address().port;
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
    assert.equal((await request("/war-clash")).status, 308);
    for (const p of [
      "/war-clash/",
      "/war-clash/game.js",
      "/war-clash/models.js",
      "/war-clash/navigation.js",
      "/war-clash/cloud.js",
      "/war-clash/vendor/three.module.js",
    ]) {
      const r = await request(p);
      assert.equal(r.status, 200, p);
      assert.ok((await r.text()).length > 100);
      if (p.endsWith(".js"))
        assert.match(r.headers.get("content-type"), /javascript/);
    }
    assert.match(await (await request("/")).text(), /href="\/war-clash\/"/);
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
    r = await request("/api/war-clash/save", "PUT", { revision: 0, state });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).revision, 1);
    const saved = await (await request("/api/war-clash/save")).json();
    assert.deepEqual(saved.save.state, state);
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
  } finally {
    await new Promise((r) => server.close(r));
    store.db.close();
  }
});
