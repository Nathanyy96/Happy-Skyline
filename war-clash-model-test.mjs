import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "./dist/war-clash/vendor/three.module.js";
import { createMilitaryModel } from "./dist/war-clash/models.js";
const types = [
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
];
test("All 25 models across four factions have finite, budgeted geometry and independent transforms", () => {
  for (const type of types)
    for (let faction = 0; faction < 4; faction++) {
      const a = createMilitaryModel(type, faction),
        b = createMilitaryModel(type, faction);
      assert.notEqual(a, b);
      let count = 0,
        vertices = 0;
      a.traverse((o) => {
        if (!o.isMesh) return;
        count++;
        const p = o.geometry.attributes.position;
        vertices += p.count;
        assert.ok([...p.array].every(Number.isFinite), type + " positions");
        assert.equal(
          o.geometry.attributes.normal.count,
          p.count,
          type + " normals",
        );
        if (o.material.vertexColors)
          assert.equal(
            o.geometry.attributes.color.count,
            p.count,
            type + " vertex colors",
          );
      });
      assert.ok(count > 0 && count < 20, type + " draw budget");
      assert.ok(vertices > 60 && vertices < 450000, type + " vertex budget");
      const size = new THREE.Box3()
        .setFromObject(a)
        .getSize(new THREE.Vector3());
      assert.ok(size.x > 0 && size.y > 0 && size.z > 0);
      a.position.x = 150;
      assert.equal(b.position.x, 0, "cached transforms must not leak");
    }
});
test("Storage fallback preserves current-session data when browser storage is denied", async () => {
  globalThis.window = {
    get localStorage() {
      throw Error("blocked");
    },
  };
  try {
    const { gameStorage } = await import("./dist/war-clash/storage.js?test");
    assert.equal(gameStorage.getItem("missing"), null);
    assert.equal(gameStorage.setItem("campaign", "payload"), false);
    assert.equal(gameStorage.getItem("campaign"), "payload");
    assert.equal(gameStorage.persistent, false);
    gameStorage.removeItem("campaign");
    assert.equal(gameStorage.getItem("campaign"), null);
  } finally {
    delete globalThis.window;
  }
});
test("Campaign restore preserves the active save on either storage failure", async () => {
  const active = "warclash-save";
  const backup = "warclash-local-before-cloud";
  const oldCampaign = '{"money":4200}';
  const replacement = { money: 7600 };
  const disk = new Map([[active, oldCampaign], [backup, "{}"]]);
  let rejectedKey = backup;
  globalThis.window = {
    localStorage: {
      getItem: (key) => disk.get(key) ?? null,
      setItem(key, value) {
        if (key === rejectedKey) throw Error("Storage quota exceeded");
        disk.set(key, value);
      },
    },
  };
  try {
    const { gameStorage, persistCampaignRestore } =
      await import("./dist/war-clash/storage.js?restore-test");
    assert.equal(persistCampaignRestore(replacement), "backup-failed");
    assert.equal(disk.get(active), oldCampaign);
    assert.equal(disk.get(backup), "{}");
    rejectedKey = active;
    assert.equal(persistCampaignRestore(replacement), "restore-failed");
    assert.equal(disk.get(active), oldCampaign);
    assert.equal(disk.get(backup), oldCampaign);
    assert.equal(gameStorage.getItem(active), oldCampaign);
    rejectedKey = null;
    assert.equal(persistCampaignRestore(replacement), "restored");
    assert.deepEqual(JSON.parse(disk.get(active)), replacement);
    assert.equal(disk.get(backup), oldCampaign);
  } finally {
    delete globalThis.window;
  }
});

test("Storage fallback exposes the latest in-memory save when a write is denied but reads succeed", async () => {
  const disk = new Map([["campaign", "old"]]);
  let denied = true;
  globalThis.window = { localStorage: {
    getItem: key => disk.get(key) ?? null,
    setItem(key, value) {
      if (denied) throw Error("quota");
      disk.set(key, value);
    },
    removeItem(key) {
      if (denied) throw Error("denied");
      disk.delete(key);
    },
  } };
  try {
    const { gameStorage } = await import("./dist/war-clash/storage.js?partial-denial-test");
    assert.equal(gameStorage.getItem("campaign"), "old");
    assert.equal(gameStorage.setItem("campaign", "latest"), false);
    assert.equal(gameStorage.getItem("campaign"), "latest");
    assert.equal(disk.get("campaign"), "old");
    assert.equal(gameStorage.removeItem("campaign"), false);
    assert.equal(gameStorage.getItem("campaign"), null);
    denied = false;
    assert.equal(gameStorage.setItem("campaign", "recovered"), true);
    assert.equal(gameStorage.getItem("campaign"), "recovered");
    assert.equal(disk.get("campaign"), "recovered");
  } finally {
    delete globalThis.window;
  }
});

test("Storage reflects a successful external deletion instead of resurrecting the cached save", async () => {
  const disk = new Map([["campaign", "old"]]);
  globalThis.window = { localStorage: {
    getItem: key => disk.get(key) ?? null,
    setItem: (key, value) => disk.set(key, value),
    removeItem: key => disk.delete(key),
  } };
  try {
    const { gameStorage } = await import("./dist/war-clash/storage.js?external-delete-test");
    assert.equal(gameStorage.getItem("campaign"), "old");
    disk.delete("campaign");
    assert.equal(gameStorage.getItem("campaign"), null);
  } finally {
    delete globalThis.window;
  }
});
