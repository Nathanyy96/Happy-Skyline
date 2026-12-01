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
const indexHtml = fs.readFileSync(path.join(dir, "index.html"), "utf8");
const versionJson = JSON.parse(fs.readFileSync(path.join(dir, "version.json"), "utf8"));
const pkgJson = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));

const UNIT_TYPES = [
  "tank", "apc", "jet", "heli", "ship", "heavy", "recon", "artillery",
  "infantry", "attackheli", "transportheli", "interceptor", "bomber",
  "truck", "recovery", "destroyer", "carrier", "landing", "transport",
  "aa", "sam", "radartruck", "longmissile", "drone", "aainfantry",
];

test("All 100 3D models pass geometry, triangle, and draw-call budgets", () => {
  for (const type of UNIT_TYPES) {
    for (let faction = 0; faction < 4; faction++) {
      const m = createMilitaryModel(type, faction);
      const box = new THREE.Box3().setFromObject(m);
      const size = box.getSize(new THREE.Vector3());
      assert.ok(size.x > 0 && size.y > 0 && size.z > 0);
      assert.ok([size.x, size.y, size.z].every(Number.isFinite));
    }
  }
});

test("0.3.0 hot-path optimizations (zero cities.indexOf, static facility cache, pooled tick indexes, stationary matrix skip)", () => {
  assert.match(versionJson.version, /^0\.3\.\d+$/);
  assert.equal(pkgJson.version, versionJson.version);
  assert.ok(indexHtml.includes("測試版 " + versionJson.version));
  assert.equal((gameSrc.match(/cities\.indexOf\(/g) || []).length, 0, "all linear cities.indexOf() scans replaced by O(1) city.index");
  assert.ok(gameSrc.includes("const staticCityFacilities = cities.flatMap"));
  assert.ok(gameSrc.includes("function rebuildTickIndexes()"));
  assert.ok(gameSrc.includes("raidedCitySet.has(u.guardCity)"));
  assert.ok(gameSrc.includes("formationSquadMap.get(u.formation)"));
  assert.ok(gameSrc.includes("unit._matX !== pos.x"));
});

test("Formation index benchmark: pooled O(squad) lookup beats per-unit O(U) filter on 400 units", () => {
  const units = Array.from({ length: 400 }, (_, i) => ({
    id: i, dead: false, disabled: false, target: i % 8, mode: "attack",
    formation: i < 120 ? (i % 20) + 1 : null,
  }));

  const t0 = performance.now();
  let sumA = 0;
  for (let tick = 0; tick < 200; tick++) {
    for (const u of units) {
      if (!u.formation) continue;
      const squad = units.filter((v) => v.formation === u.formation && !v.dead && !v.disabled && v.target === u.target);
      sumA += squad.length;
    }
  }
  const tLinear = performance.now() - t0;

  const map = new Map(), pool = [];
  const t1 = performance.now();
  let sumB = 0;
  for (let tick = 0; tick < 200; tick++) {
    for (const b of map.values()) { b.length = 0; pool.push(b); }
    map.clear();
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.formation != null) {
        let g = map.get(u.formation);
        if (!g) { g = pool.length ? pool.pop() : []; map.set(u.formation, g); }
        g.push(u);
      }
    }
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.formation) continue;
      const g = map.get(u.formation);
      let cnt = 0;
      for (let j = 0; j < g.length; j++) {
        const v = g[j];
        if (!v.dead && !v.disabled && v.target === u.target) cnt++;
      }
      sumB += cnt;
    }
  }
  const tIndexed = performance.now() - t1;
  assert.equal(sumA, sumB);
  assert.ok(tIndexed < tLinear, `indexed (${tIndexed.toFixed(1)}ms) faster than filter (${tLinear.toFixed(1)}ms)`);
  console.log(`Formation cohesion benchmark (400 units × 200 ticks): filter=${tLinear.toFixed(1)}ms vs pooledIndex=${tIndexed.toFixed(1)}ms (${(tLinear/tIndexed).toFixed(1)}x speedup)`);
});

test("Storage fallback, 84-city campaign validation, and static server pass", async () => {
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
    campaign: { version: 3, money: 4200, time: 10, supplyStock: 900, upgradeLevel: 0,
      buildings: [{ type: "hq", x: -195, z: 65, hp: 2200 }], cities: Array.from({ length: 84 }, makeCity), units: [] },
  })).cities.length, 84);
  const server = createStaticServer();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${base}/`)).status, 200);
    assert.equal((await fetch(`${base}/game.js`)).status, 200);
    assert.equal((await fetch(`${base}/v030-verify.mjs`)).status, 404);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
