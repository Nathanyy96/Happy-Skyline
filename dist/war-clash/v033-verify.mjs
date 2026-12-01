import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "./vendor/three.module.js";
import { createMilitaryModel } from "./models.js";
import { readCampaignFile } from "./campaign-file.js";
import { persistCampaignRestore } from "./storage.js";
import { createStaticServer } from "./server.js";

const dir = path.dirname(fileURLToPath(import.meta.url));
const gameSrc = fs.readFileSync(path.join(dir, "game.js"), "utf8");
const navSrc = fs.readFileSync(path.join(dir, "navigation.js"), "utf8");
const indexHtml = fs.readFileSync(path.join(dir, "index.html"), "utf8");
const versionJson = JSON.parse(fs.readFileSync(path.join(dir, "version.json"), "utf8"));
const pkgJson = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));

const UNIT_TYPES = [
  "tank", "apc", "jet", "heli", "ship", "heavy", "recon", "artillery",
  "infantry", "attackheli", "transportheli", "interceptor", "bomber",
  "truck", "recovery", "destroyer", "carrier", "landing", "transport",
  "aa", "sam", "radartruck", "longmissile", "drone", "aainfantry",
];

test("All 100 3D models pass geometry & draw-call budgets in 0.3.3", () => {
  let maxTris = 0, maxMeshes = 0;
  for (const type of UNIT_TYPES) {
    for (let faction = 0; faction < 4; faction++) {
      const m = createMilitaryModel(type, faction);
      const box = new THREE.Box3().setFromObject(m);
      const size = box.getSize(new THREE.Vector3());
      assert.ok(size.x > 0 && size.y > 0 && size.z > 0);
      assert.ok([size.x, size.y, size.z].every(Number.isFinite));
      let tris = 0, meshes = 0;
      m.traverse((o) => {
        if (o.isMesh) { tris += o.geometry.attributes.position.count / 3; meshes++; }
      });
      maxTris = Math.max(maxTris, tris);
      maxMeshes = Math.max(maxMeshes, meshes);
      assert.ok(tris > 20 && tris < 150000);
      assert.ok(meshes < 20);
    }
  }
  console.log(`100 models (0.3.3): max=${maxTris} tris, max meshes=${maxMeshes}`);
});

test("0.3.3 irregular non-round islands, 84/84 city land checks, multi-biome minimap & multi-building functional cities pass", () => {
  assert.equal(versionJson.version, "0.3.3");
  assert.equal(pkgJson.version, "0.3.3");
  assert.ok(indexHtml.includes("0.3.3"));
  assert.ok(gameSrc.includes("function islandRadiusFactor(island, angle)"));
  assert.ok(gameSrc.includes("function makeIrregularIslandGeo(island, segments, ridge = false)"));
  assert.ok(navSrc.includes("function traceIsland(targetCtx, island, cx, cy, rx, rz, pad)"));
  assert.ok(gameSrc.includes("const targetFacCount = capital ? 4 : (isPortCity || isFortCity) ? 3 : 2;"));
  assert.ok(gameSrc.includes("entry.group.visible = cityFrustum.intersectsSphere(entry.bounds)"));

  // Extract islands & cities definitions and mathematically verify 100% of 84 cities + HQ sit on dry irregular land
  const islMatch = gameSrc.match(/const islands = \[([\s\S]*?)\];/);
  const cityMatch = gameSrc.match(/const cities = \[([\s\S]*?)\];/);
  assert.ok(islMatch && cityMatch);
  const islands = Function(`return [${islMatch[1]}];`)();
  const cities = Function(`return [${cityMatch[1]}];`)();
  assert.equal(islands.length, 29);
  assert.equal(cities.length, 84);

  function islandRadiusFactor(island, angle) {
    const sh = island.shape;
    const raw = 1.01 +
      sh.a2 * Math.cos(2 * angle + sh.p2) +
      sh.a3 * Math.sin(3 * angle + sh.p3) +
      sh.a4 * Math.cos(4 * angle + sh.p4) +
      sh.a5 * Math.sin(5 * angle + sh.p5);
    return Math.max(0.84, Math.min(1.13, raw));
  }
  for (let idx = 0; idx < islands.length; idx++) {
    const island = islands[idx];
    const h = (k) => Math.sin((idx + 1) * 12.9898 + k * 78.233) * 43758.5453;
    const frac = (k) => h(k) - Math.floor(h(k));
    island.shape = {
      a2: 0.055 + frac(1) * 0.045, p2: frac(2) * Math.PI * 2,
      a3: 0.075 + frac(3) * 0.055, p3: frac(4) * Math.PI * 2,
      a4: 0.04 + frac(5) * 0.035, p4: frac(6) * Math.PI * 2,
      a5: 0.025 + frac(7) * 0.025, p5: frac(8) * Math.PI * 2,
    };
    let minF = 9, maxF = 0;
    for (let sIdx = 0; sIdx < 48; sIdx++) {
      const f = islandRadiusFactor(island, (sIdx / 48) * Math.PI * 2);
      if (f < minF) minF = f;
      if (f > maxF) maxF = f;
    }
    assert.ok(maxF / minF >= 1.15, `Island ${idx} too round: ratio=${(maxF / minF).toFixed(3)}`);
    island.invRX = 1 / island.radiusX;
    island.invRZ = 1 / island.radiusZ;
  }
  const onLand = (x, z) => islands.some((isl) => {
    const nx = (x - isl.x) * isl.invRX, nz = (z - isl.z) * isl.invRZ;
    const rf = islandRadiusFactor(isl, Math.atan2(nz, nx));
    return nx * nx + nz * nz < rf * rf;
  });
  assert.ok(onLand(-195, 65), "Player HQ (-195, 65) must be on irregular land");
  const offLand = cities.filter((c) => !onLand(c.x, c.z)).map((c) => c.name);
  assert.deepEqual(offLand, [], `Cities fell into water on irregular coastlines: ${offLand.join(", ")}`);
  console.log(`29 irregular islands verified (non-round ratio >= 1.15), 84/84 cities + HQ strictly on dry land!`);
});

test("Storage fallback, 84-city campaign validation & static server security pass", async () => {
  const backing = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => (backing.has(k) ? backing.get(k) : null),
      setItem: (k, v) => { backing.set(k, String(v)); },
      removeItem: (k) => { backing.delete(k); },
    },
  };
  assert.equal(persistCampaignRestore({ version: 3 }), "restored");
  const makeCity = () => ({ hp: 100, fort: 50, owned: false, scouted: false, stock: 500 });
  assert.equal(readCampaignFile(JSON.stringify({
    format: "war-clash-campaign", version: 1,
    campaign: {
      version: 3, money: 4200, time: 10, supplyStock: 900, upgradeLevel: 0,
      buildings: [{ type: "hq", x: -195, z: 65, hp: 2200 }],
      cities: Array.from({ length: 84 }, makeCity), units: [],
    },
  })).cities.length, 84);

  const server = createStaticServer();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${base}/`)).status, 200);
    assert.equal((await fetch(`${base}/navigation.js`)).status, 200);
    assert.equal((await fetch(`${base}/game.js`)).status, 200);
    assert.equal((await fetch(`${base}/v033-verify.mjs`)).status, 404);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
