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
const gameSrc = fs.readFileSync(path.join(dir, "game.js"), "utf8").replace(/\r\n/g, "\n");
const indexHtml = fs.readFileSync(path.join(dir, "index.html"), "utf8");
const versionJson = JSON.parse(fs.readFileSync(path.join(dir, "version.json"), "utf8"));
const pkgJson = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));

const UNIT_TYPES = [
  "tank", "apc", "jet", "heli", "ship", "heavy", "recon", "artillery",
  "infantry", "attackheli", "transportheli", "interceptor", "bomber",
  "truck", "recovery", "destroyer", "carrier", "troopship", "landing", "transport",
  "aa", "sam", "radartruck", "longmissile", "drone", "aainfantry",
  "ifv", "mlrs", "humvee", "cruiser", "submarine", "supplyship", "tanker",
  "dieselsub", "ssbn", "midgetsub", "flametank", "railguntank", "stealthjet", "gunship",
];

test("1. 版本同步與全部 40 兵種 / 160 組 3D 模型生成驗證", () => {
  assert.equal(versionJson.version, pkgJson.version, "version.json 與 package.json 版本應一致");
  assert.ok(indexHtml.includes(`測試版 ${versionJson.version}`), "index.html 版本標示應同步");
  let maxTris = 0;
  for (const type of UNIT_TYPES) {
    for (let faction = 0; faction < 4; faction++) {
      const m = createMilitaryModel(type, faction);
      assert.ok(m instanceof THREE.Object3D, `${type} faction ${faction} 應為 Object3D`);
      let tris = 0;
      m.traverse((child) => {
        if (child.isMesh && child.geometry) {
          const idx = child.geometry.index;
          const pos = child.geometry.attributes.position;
          tris += idx ? idx.count / 3 : pos ? pos.count / 3 : 0;
        }
      });
      assert.ok(tris > 0 && tris <= 6000, `${type} faction ${faction} 三角面數異常: ${tris}`);
      if (tris > maxTris) maxTris = tris;
    }
  }
  assert.equal(UNIT_TYPES.length * 4, 160);
});

test("2. 0.5.6 七項漏洞修復完整性驗證", () => {
  // Fix 1: Multi-outpost return wired in retreatDestination & AI returnHome
  assert.ok(gameSrc.includes("if (unit.returnHub)"), "retreatDestination 應讀取 unit.returnHub");
  assert.ok(gameSrc.includes("const hub = chooseReturnOutpost(unit);"), "AI returnHome 應呼叫 chooseReturnOutpost");
  assert.ok(gameSrc.includes("unit.returnHub = null;"), "recallUnit 應重置 returnHub");
  // Fix 2 & 3: AI capture updates city.nation + exile revival uses originNation
  assert.ok(gameSrc.includes("city.nation = origin.nation;"), "occupyForCity 應更新 city.nation");
  assert.ok(gameSrc.includes("if (!u.originNation) u.originNation = prevNation;"), "流亡檢查應標記單位 originNation");
  assert.ok(gameSrc.includes("u.originNation === reviving"), "復國檢查應比對 u.originNation");
  // Fix 4: Player capture triggers AI capital shift / exile
  assert.ok(gameSrc.includes("const prevNation = c.nation;\n  c.formerAllianceId = c.allianceId;\n  c.owned = true;\n  c.elevatedAlly = false;\n  c.demoteDefiance = false;\n  if (prevNation) handleAICapitalShiftAndExile(c, prevNation);"), "玩家攻城應觸發 AI 遷都／政權覆滅檢查");
  // Fix 5: Auto-dissolve scraps shared allied nuclear subs
  assert.ok(gameSrc.includes('scrapSharedAlliedNuclearSubs("聯盟瓦解");'), "聯盟自然瓦解應廢棄共用核潛艦");
  // Fix 6: Save/Load includes 0.5.x fields
  for (const key of ["basePos", "playerNukeSubUnlocked", "resourceIslandsState", "extinctNations", "sharedAlliedNukeSub", "originNation", "aiOutpost", "isRelocatedCapital"]) {
    assert.ok(gameSrc.includes(key), `存檔／讀檔應包含 ${key}`);
  }
  // Fix 7: Capital relocation excludes uprising, subpen coastal check, per-island pirate bribe
  assert.ok(gameSrc.includes("c.owned && c.hp > 0 && !c.uprising"), "玩家遷都應排除叛變中城市");
  assert.ok(gameSrc.includes('if (key === "subpen")'), "subpen 應受領地近岸 68 格檢查");
  assert.ok(gameSrc.includes("pirateIsl.bribed = true;"), "海盜收買應獨立追蹤各海盜島");
});

test("3. 方案 B 政策互斥、佔領穩定度節奏、跨島據點出兵與 300 秒持久戰驗證", () => {
  assert.match(gameSrc, /function setCityAutonomy\(city\)[\s\S]*?if \(city\.autonomous\) \{[\s\S]*?city\.outpost = false/, "升格自治城應互斥取消軍事據點");
  assert.match(gameSrc, /function setCityOutpost\(city\)[\s\S]*?if \(city\.autonomous\) \{[\s\S]*?city\.autonomous = false/, "設立軍事據點應互斥取消自治城");
  assert.ok(gameSrc.includes("city.autonomous ? 0.8 : 1"), "自治城市稅收應為 80%");
  assert.ok(gameSrc.includes("const baseDecay = city.abandoned ? -0.12 : -0.065;"), "撤出駐軍穩定度下降應為 -0.12/s（v0.8.9 放緩）");
  assert.match(gameSrc, /function ferryStagingOptions\(destination, minimum = 3, options = null\)/, "跨島出兵應尋找有兵力的接駁港");
  assert.match(gameSrc, /navalRoute\(candidate\.dock, destination\.landingPosition\)\.length/, "發船前必須驗證接駁港和登陸港連通");
  assert.match(gameSrc, /ferryOriginCity: staging\.cityIndex/, "海運船應紀錄出發外島據點並前往該據點岸邊接駁");
  assert.ok(gameSrc.includes("warElapsed >= 300"), "持久戰膠著門檻應維持 300 秒");
  assert.ok(!gameSrc.includes("mission.deadline = time + 110;"), "不應強制倒數關閉進行中的戰爭");
});

test("4. 儲存降級、84 城存檔解析與靜態伺服器安全性檢查", async () => {
  const broken = { setItem() { throw new Error("quota"); }, getItem() { return null; }, removeItem() {} };
  const resFallback = persistCampaignRestore(broken, JSON.stringify({ version: 3 }));
  assert.ok(typeof resFallback === "string" || typeof resFallback === "boolean");
  const sample = JSON.stringify({
    format: "war-clash-campaign",
    version: 1,
    campaign: {
      version: 3, money: 4200, time: 10, supplyStock: 900, upgradeLevel: 0,
      buildings: [{ type: "hq", x: -195, z: 65, hp: 2200 }],
      cities: Array.from({ length: 84 }, () => ({ hp: 100, fort: 50, owned: false, scouted: false, stock: 500 })),
      units: [],
    },
  });
  const parsed = readCampaignFile(sample);
  assert.equal(parsed.cities.length, 84);

  const server = createStaticServer(dir);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    const r1 = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(r1.status, 200);
    const r2 = await fetch(`http://127.0.0.1:${port}/regression-verify.mjs`);
    assert.equal(r2.status, 404, "測試腳本不應對外暴露");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("5. 0.5.7 深度健檢修復：備份檔全欄位保留、小島建港、外島就地補兵、海運中斷安全與完整重置", () => {
  const simTests = fs.readFileSync(path.join(dir, "simulation-tests.js"), "utf8");
  assert.ok(simTests.includes("promotion establishes autonomy and clears outpost"), "simulation-tests.js 應與方案 B 互斥政策同步");
  assert.ok(gameSrc.includes("function resolvePortAnchor(point)"), "建港應支援依游標定位受控小島與佔領城");
  assert.ok(gameSrc.includes("const stagingOutpost = overseas ?"), "跨海自動補兵應優先選擇有設施的外島據點");
  assert.ok(gameSrc.includes('if (stage === "boarding") { recallFerry(ship); continue; }'), "外島據點於登船途中失守時應安全召回運輸船");
  assert.ok(gameSrc.includes("nextEmergentCheck = time + 120;") && gameSrc.includes("salvageDrops.length = 0;"), "clear() 應完整重置 0.4.x–0.5.x 狀態");

  // Round-trip campaign-file.js verification for ALL 0.5.x fields + HP > 2000 unit
  const fullCampaign = JSON.stringify({
    format: "war-clash-campaign",
    version: 1,
    campaign: {
      version: 3,
      money: 4200,
      time: 360,
      supplyStock: 900,
      upgradeLevel: 2,
      basePos: { x: 120, z: -80 },
      playerNukeSubUnlocked: true,
      playerDieselSubAutoDeployed: true,
      pirateBribedByPlayer: true,
      playerWarDuration: 210,
      extinctNations: ["赤鋼聯邦"],
      emergentCount: 1,
      resourceIslandsState: [{ name: "雙峰島", inhabitant: "indigenous", controller: "player", loyalty: 85, bribed: false }],
      rivalMissions: [{ source: 10, target: 11, phase: "attack", deadline: 999999, startedAt: 50, attritionSpent: 120, playerTarget: false, alliedJoint: true }],
      buildings: [{ type: "hq", x: 120, z: -80, hp: 2200 }, { type: "subpen", x: 145, z: -70, hp: 500 }],
      cities: Array.from({ length: 84 }, (_, i) => ({
        hp: 100, fort: 50, owned: i === 0, scouted: true, stock: 500,
        nation: i === 5 ? "新星共和國" : "蒼穹同盟",
        aiOutpost: i === 5,
        isRelocatedCapital: i === 5,
        nukeSubUnlocked: i === 2,
      })),
      units: [{
        type: "ssbn", enemy: false, x: 150, z: -60, hp: 2420, ammo: 12,
        target: null, mode: "idle", sharedAlliedNukeSub: true, originNation: "玩家",
        kills: 5, vetLevel: 2, ferryOriginCity: 0,
      }],
    },
  });
  const parsed = readCampaignFile(fullCampaign);
  assert.deepEqual(parsed.basePos, { x: 120, z: -80 });
  assert.equal(parsed.playerNukeSubUnlocked, true);
  assert.equal(parsed.playerWarDuration, 210);
  assert.deepEqual(parsed.extinctNations, ["赤鋼聯邦"]);
  assert.equal(parsed.resourceIslandsState[0].loyalty, 85);
  assert.equal(parsed.rivalMissions[0].startedAt, 50);
  assert.equal(parsed.cities[5].nation, "新星共和國");
  assert.equal(parsed.cities[5].aiOutpost, true);
  assert.equal(parsed.units[0].hp, 2420);
  assert.equal(parsed.units[0].sharedAlliedNukeSub, true);
  assert.equal(parsed.units[0].ferryOriginCity, 0);
});

test("6. 0.5.8 海盜襲擾、潛艦海下偵察隱蔽、不沉航空母艦、跨島海底輸油管與小地圖升級驗證", () => {
  const navSrc = fs.readFileSync(path.join(dir, "navigation.js"), "utf8");
  assert.ok(gameSrc.includes("n *= 0.55;"), "潛艦面對非反潛單位應享有 -45% 水下隱蔽減傷");
  assert.ok(gameSrc.includes("海下偵察：我方潛艦自深海偵獲"), "潛艦應具備 125 格海下自動偵察敵城能力");
  assert.ok(gameSrc.includes("海盜劫掠：") && gameSrc.includes("海盜私掠："), "海盜島應具備劫掠無護航船與收買後私掠敵城機制");
  assert.ok(gameSrc.includes("const activePipelines = [];") && gameSrc.includes("輸油管遇襲："), "跨島海底輸油管與敵軍破壞搶修機制應實裝");
  assert.ok(navSrc.includes("activePipelines = []") && navSrc.includes("salvageDrops = []"), "戰術小地圖應繪製輸油管、漂流物資、小島控制色塊與據點／遷都標記");
});

test("7. 0.5.9 跨島戰術浮橋、3D 海上基建視覺與原住民搶修／剪管互動驗證", () => {
  const navSrc = fs.readFileSync(path.join(dir, "navigation.js"), "utf8");
  assert.ok(gameSrc.includes("function onPontoonBridge(x, z)") && gameSrc.includes("if (activePontoons.length && onPontoonBridge(x, z)) return true;"), "陸地判定應支援完整戰術浮橋直接過海");
  assert.ok(gameSrc.includes("function syncSeaInfraMeshes()"), "應具備 3D 輸油管浮標與浮橋模型同步繪製");
  assert.ok(gameSrc.includes("戰術浮橋遇襲："), "敵潛艦與轟炸機應可破壞戰術浮橋並觸發搶修警報");
  assert.ok(gameSrc.includes("b.hp = Math.min(b.max, b.hp + 28);") && gameSrc.includes("剪斷輸油管並騷擾設施"), "原住民高民心應協助搶修設施與輸油管，低民心應可游擊破壞輸油管與設施");
  assert.ok(navSrc.includes("activePontoons = []"), "戰術小地圖應繪製跨島戰術浮橋");
});

test("8. 0.6.0 強權王朝崛起、海島海軍反登陸聯盟與玩家島嶼強城擴建驗證", () => {
  const navSrc = fs.readFileSync(path.join(dir, "navigation.js"), "utf8");
  assert.ok(gameSrc.includes("function updateRivalDynastiesAndIslandFortresses()"), "應實裝強權王朝與海島強權成長系統");
  assert.match(gameSrc, /function addCityFacility\(city, fType(?:, restoredSlot = null(?:, aiSite = null)?)?\)/, "應支援於城市動態增建多座海陸空基地設施");
  assert.ok(gameSrc.includes("upgradecity: [\"擴建強城 Lv.2 $700\""), "玩家應可於城市面板升級 Lv.2/Lv.3 強城");
  assert.ok(gameSrc.includes("const maxPortsOnIsland = cities.some"), "強城所在島嶼應支援最多 2 座港口");
  assert.ok(gameSrc.includes("const desiredFleet = (c.fortressTier ?? 1) >= 3 ? 5 : 3;"), "海島強權應主動編列強力海軍反登陸艦隊");
  assert.ok(navSrc.includes("c.dynastyName") && navSrc.includes("c.fortressTier"), "戰術小地圖應標示強權王朝與強城外框");

  const sample060 = JSON.stringify({
    format: "war-clash-campaign", version: 1,
    campaign: {
      version: 3, money: 5000, time: 400, supplyStock: 900, upgradeLevel: 2, dynastyCount: 2,
      buildings: [{ type: "hq", x: -195, z: 65, hp: 2200 }],
      cities: Array.from({ length: 84 }, (_, i) => ({
        hp: 140, fort: 120, owned: i === 0, scouted: true, stock: 750,
        fortressTier: i === 0 ? 3 : i === 12 ? 3 : 1,
        dynastyName: i === 12 ? "蒼海霸權王朝" : undefined,
        maritimePower: i === 12,
      })),
      units: [],
    },
  });
  const parsed = readCampaignFile(sample060);
  assert.equal(parsed.dynastyCount, 2);
  assert.equal(parsed.cities[0].fortressTier, 3);
  assert.equal(parsed.cities[12].dynastyName, "蒼海霸權王朝");
  assert.equal(parsed.cities[12].maritimePower, true);
});

test("9. 0.6.1 城市 3D 模型升級與 5 款可用功能建築加成驗證", () => {
  assert.ok(gameSrc.includes("function buildCivicArchitecture("), "應具備獨立 3D 城市功能建築建模函式");
  for (const key of ["hospital", "techlab", "tradehub", "powergrid", "depot"]) {
    assert.ok(gameSrc.includes(`${key}: { name:`), `應定義城市功能建築 ${key}`);
  }
  assert.ok(gameSrc.includes('city.civicBuildings?.includes("powergrid")) available += 12;'), "變電站應為全國電網提供 +12 供電");
  assert.ok(gameSrc.includes('c.civicBuildings?.includes("techlab")) techLabs++'), "科技研發中心應加速全軍訓練");
  assert.ok(gameSrc.includes("if (hasHospital") && gameSrc.includes("p.hp = Math.min(p.max, p.hp + 2.0);"), "軍醫院應以 4Hz 節流穩定治療周邊 34 格我軍（等效 +8 HP/s）");
  assert.ok(gameSrc.includes("功能建築："), "城市詳情面板應顯示偵察／接管的功能建築");
});

test("10. 0.6.3 移除雲朵、5 種特色城市版型與擬真多層次建築美化驗證", () => {
  assert.ok(!gameSrc.includes("skyClouds"), "應徹底移除高空雲朵，保持戰場視野清晰");
  assert.ok(!gameSrc.includes("scene.add(optimizedHighways)"), "已移除不好看的城市間連線公路");
  assert.ok(gameSrc.includes("const scenicGroup = new THREE.Group();") && gameSrc.includes("optimizedScenic"), "保留海岸燈塔與外海礁石群");
  assert.ok(gameSrc.includes("function pickCityArchetype(") && gameSrc.includes("function buildOrganicCityBase("), "應具備 5 種多元特色城市輪廓（環形放射、八角星堡、半月港灣、階梯山城、林蔭大都會）");
  assert.ok(gameSrc.includes("function buildRealisticUrbanBuilding("), "應具備商業裙樓、立面壁柱、圓柱玻璃塔、斜頂煙囪與屋頂露台等擬真建築建模");
});

test("11. 0.6.4 擬真單位移動物理、杜絕戰車橫移與 9 向扇形防卡牆繞障驗證", () => {
  assert.ok(gameSrc.includes("function steerLandUnit(u, vx, vz, step") && gameSrc.includes("const STEER_OFFSETS ="), "應實裝 9 向扇形智慧繞障與建築脫困");
  assert.ok(gameSrc.includes("function turnToward(current, target, maxStep)"), "應具備分兵種平滑轉向函式");
  assert.ok(gameSrc.includes("const desiredYaw = Math.atan2(vx, vz) + Math.PI;"), "單位朝向應對齊實際行進向量而非直線目標，杜絕橫移");
  assert.ok(gameSrc.includes("moveThrottle = Math.max(0.12, Math.cos(turned.diff));"), "戰車與裝甲車大角度轉向時應先減速轉正車頭");
  assert.ok(gameSrc.includes("const turnTilt = clamp(") && gameSrc.includes("const wavePitch = Math.sin("), "應具備戰機轉彎側傾、直昇機前傾、軍艦海浪搖擺與裝甲避震動畫");
});

test("12. 0.6.5 海軍戰艦／航母防吃陸地與船艦防重疊間距解算驗證", () => {
  assert.ok(gameSrc.includes("function shipHullRadius(type)") && gameSrc.includes('const MAX_SHIP_HULL_RADIUS = 6.2;') && gameSrc.includes('if (type === "carrier") return MAX_SHIP_HULL_RADIUS;'), "應依艦種定義船體防碰撞半徑（航母 6.2）");
  assert.ok(gameSrc.includes("function seaHullClear(x, z, radius = 4.2)"), "應具備 8 點船體周界海岸防吃陸地檢查");
  assert.ok(gameSrc.includes("function resolveNavalSeparation(dt)") && gameSrc.includes("resolveNavalSeparation(dt);"), "主迴圈應持續執行船艦間距排斥解算，防止船隻互相重疊");
  assert.ok(gameSrc.includes("function findOpenSeaSpot("), "新造與增援船艦應自動避開陸地與既有船隻位置");
});

test("13. 0.6.6 專案瘦身清理與零配置效能優化驗證", () => {
  const files = fs.readdirSync(dir);
  assert.equal(files.some((f) => /^v0\d+-verify\.mjs$/.test(f)), false, "不應再殘留過時舊版 v0xx-verify.mjs 檔案");
  assert.ok(gameSrc.includes("const _seaUnitsBuf = [];") && gameSrc.includes("if (_navalSepAccum < 0.08) return;"), "船艦防重疊應使用重用緩衝區並節流至 12Hz");
  assert.ok(gameSrc.includes("if (u._animCached !== u.mesh)") && gameSrc.includes("u._rotors"), "單位動畫應快取旋翼與肢體陣列，消除每幀閉包配置");
  assert.ok(gameSrc.includes("let activeCombatCount = 0;"), "玩家持久戰損耗應使用零配置計數迴圈取代 filter");
});

test("14. 0.6.7 武器專屬彈道特效、王牌晉升光效與圍城戰火濃煙驗證", () => {
  assert.ok(gameSrc.includes("function projectile(from, to, color, hit, weaponType = null)"), "projectile 應支援分武器類型專屬彈道");
  assert.ok(gameSrc.includes('const isRail = weaponType === "railguntank";') && gameSrc.includes("seaSkim: isTorpedo"), "應區分磁軌電漿束、魚雷貼海航跡、烈焰流與高拋彈道");
  assert.ok(gameSrc.includes("attacker.vetLevel = nextVet;"), "老兵與王牌晉升應同步寫入 vetLevel 供存檔保留");
  assert.ok(gameSrc.includes("updateSiegeSmokeNext = time + 1.15;"), "受圍城或叛變城市應於視野內產生輕量戰火濃煙");
});

test("15. 0.6.8 操作面板整頓、HUD 補給／預備役、鎖定兵種標示與快捷鍵驗證", () => {
  const cssSrc = fs.readFileSync(path.join(dir, "style.css"), "utf8");
  assert.ok(indexHtml.includes('id="hudsupply"') && indexHtml.includes('id="hudrecruits"'), "頂部 HUD 應即時顯示補給與預備役");
  assert.ok(indexHtml.includes('id="globalops"') && !indexHtml.includes('id="logtoggle"'), "應獨立全域戰略行動條並移除頁尾重複戰報按鈕");
  assert.ok(indexHtml.includes("3 塊大陸、18 座島嶼與 84 座城市") && gameSrc.includes("原群島地圖，共有 35 塊陸地與 84 座城市"), "新舊戰役說明都應同步各自正確的地理規格");
  assert.ok(gameSrc.includes("🔒 需 3 艘海軍解鎖") && gameSrc.includes("🔒 科技未解鎖：需總部與 2 座 AI 盟城聯合開發"), "未解鎖潛艦卡片應清楚顯示鎖定樣式與解鎖條件");
  assert.ok(gameSrc.includes('e.code === "Digit1"') && gameSrc.includes('e.code === "KeyB"'), "應支援 1/2 倍速與 B/U 分頁快捷鍵");
  assert.ok(cssSrc.includes(".card.locked") && cssSrc.includes("grid-template-columns: 1fr 1fr;"), "樣式應具備鎖定卡片與雙欄整齊戰術按鈕網格");
});

test("16. 0.6.9 電腦版 Q/E 旋轉、Tab 巡檢重鎮、1/2/3x 三段倍速與即時戰線情勢條驗證", () => {
  assert.ok(gameSrc.includes('"KeyQ"') && gameSrc.includes('"KeyE"') && gameSrc.includes('const rot = (keys.has("KeyE") ? 1 : 0) - (keys.has("KeyQ") ? 1 : 0);'), "應支援 Q/E 鍵平滑旋轉鏡頭");
  assert.ok(gameSrc.includes("function focusNextOwnedStronghold()") && gameSrc.includes('e.code === "Tab"'), "應支援 Tab 鍵輪巡我方強城與軍事據點");
  assert.ok(gameSrc.includes("simSpeed === 3 ? 11") && gameSrc.includes('e.code === "Digit3"'), "應支援 1x/2x/3x 固定步進戰場倍速");
  assert.ok(indexHtml.includes('id="warstatus"') && gameSrc.includes("活躍戰線 ${activeFronts} 條"), "左側面板應具備可點擊跳轉前線的即時戰線與持久戰情勢條");
});

test("17. 0.7.0 軍規指揮中心 UI 美化、滑鼠滾輪橫向捲動製造列與 C 鍵收合驗證", () => {
  const cssSrc = fs.readFileSync(path.join(dir, "style.css"), "utf8");
  assert.ok(cssSrc.includes("0.7.0 Modern Military Tactical Command-Center UI Overhaul") && cssSrc.includes(".card:hover:not(.locked)"), "應具備現代軍規漸層面板、膠囊資源欄與卡片懸停微動效");
  assert.ok(gameSrc.includes("cardsStrip.scrollLeft += e.deltaY * 1.15;"), "電腦版滑鼠滾輪應可直接橫向捲動 39 兵種製造列");
  assert.ok(gameSrc.includes('e.code === "KeyC"') && cssSrc.includes(".dock.collapsed #cards"), "應支援 C 鍵一鍵收合／展開底部指揮列");
});

test("18. 0.7.1 Shift 連續建造、右鍵取消、雙擊城鎮聚焦與 Enter/R/T/Slash 快捷鍵驗證", () => {
  assert.ok(gameSrc.includes("btn.ondblclick = () => {") && gameSrc.includes("focusSelectedCity();"), "應支援雙擊城鎮標籤立即聚焦");
  assert.ok(gameSrc.includes("const chainBuild = (keys.has(\"ShiftLeft\") || keys.has(\"ShiftRight\"))"), "應支援按住 Shift 連續放置建築");
  assert.ok(gameSrc.includes("if (placement && !dragged) {") && gameSrc.includes("已取消建造模式。"), "應支援右鍵一鍵取消建造模式");
  assert.ok(gameSrc.includes('e.code === "Enter"') && gameSrc.includes('e.code === "KeyR"') && gameSrc.includes('e.code === "Slash"'), "應支援 Enter 開戰、R 偵查、T 聚焦與 / 指南快捷鍵");
  assert.ok(indexHtml.includes("電腦版快捷鍵："), "操作指南應內含完整電腦版快捷鍵速查表");
});

test("19. 0.7.2 航母救援靠岸修復、專職軍隊運輸艦（troopship）與戰備燃油（fuelStock）系統驗證", () => {
  assert.ok(gameSrc.includes("if (isShipNearAssignedStation(unit)) return;") && gameSrc.includes('const r = isShipNearAssignedStation(unit) ? 1.35 : shipHullRadius(unit.type);'), "靠岸接駁／救援與就位戰艦不應被防碰撞推離目標點");
  assert.ok(gameSrc.includes('name: "軍隊運輸艦"') && gameSrc.includes('request.limit >= 6 ? "troopship" : "landing"'), "應新增專職軍隊運輸艦並優先派駐運輸，航母回歸主力戰艦");
  assert.ok(gameSrc.includes("function updateFuelEconomy(dt)") && indexHtml.includes('id="hudfuel"'), "應具備由煉油廠與輸油管產出的戰備燃油系統與頂部 HUD 顯示");
  const sample072 = JSON.stringify({
    format: "war-clash-campaign", version: 1,
    campaign: {
      version: 3, money: 4200, time: 120, supplyStock: 900, fuelStock: 750, upgradeLevel: 1,
      buildings: [{ type: "hq", x: -195, z: 65, hp: 2200 }],
      cities: Array.from({ length: 84 }, () => ({ hp: 100, fort: 50, owned: false, scouted: false, stock: 500 })),
      units: [{ type: "troopship", enemy: false, x: -240, z: 90, hp: 360, ammo: 18, target: null, mode: "idle" }],
    },
  });
  const parsed = readCampaignFile(sample072);
  assert.equal(parsed.fuelStock, 750);
  assert.equal(parsed.units[0].type, "troopship");
});

test("20. v0.7.2 電力不足採分級供電：部分高優先設施維持運作，僅超額低優先設施停機", () => {
  assert.ok(gameSrc.includes("const POWER_PRIORITY = {"), "POWER_PRIORITY map present");
  assert.ok(gameSrc.includes("function computePowerAllocation("), "computePowerAllocation present");
  assert.ok(gameSrc.includes("function hasPoweredFacility("), "hasPoweredFacility present");
  assert.ok(gameSrc.includes("function isBuildingPowered("), "isBuildingPowered present");
  assert.match(gameSrc, /return canTrain\(entry\) && hasPoweredFacility\(trainingRequirement\(entry\)\)/, "訓練按各設施供電判斷");
  assert.match(gameSrc, /training.find\(trainingReady\)/, "訓練顯示與實際部署共用相同門檻");
  assert.ok(gameSrc.includes("autonomousCity || alliedWorkshop || isBuildingPowered(depot)"), "repair/resupply checks per-depot power");
  assert.ok(gameSrc.includes("${p.offlineCount}設施停機"), "HUD shows partial offline facility count");
});

test("21. v0.7.2 航母救援停泊放行與左側欄位 .cloudtools 防重疊修復", () => {
  assert.ok(gameSrc.includes("if (isShipNearAssignedStation(unit)) return;"), "pushShipOffLand skips active ferryStage & docked vessels");
  assert.ok(gameSrc.includes('const r = isShipNearAssignedStation(unit) ? 1.35 : shipHullRadius(unit.type);'), "advanceUnit relaxes hull radius during ferryStage & docking");
  assert.ok(gameSrc.includes('!u.recoveryTransport && u.mode !== "embarking" && u.mode !== "aboard"'), "recoveryTransport protected from repair interruption");
  const cssSrc = fs.readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.ok(cssSrc.includes(".mission .cloudtools"), "sidebar cloudtools static grid rule present");
  assert.ok(cssSrc.includes("grid-template-columns: 1fr 1fr;"), "cloudtools arranged in 2-col grid without overlap");
});

test("22. v0.7.3 城市底盤防出海校正、84 城零重疊邊界、去空十字方塊與點擊建築移動／拆除", () => {
  assert.ok(gameSrc.includes("roundPadGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 24)"), "roundPadGeo diameter=1.0 present");
  assert.ok(gameSrc.includes("function maxCityHalfExtent(city, index)"), "84-city pairwise & shoreline clamping present");
  assert.ok(gameSrc.includes("function buildOrganicCityBase(") && gameSrc.includes("function cityOrganicRadius(") && gameSrc.includes("function citySectorDensity("), "truly organic irregular city contour & varied density present");
  assert.ok(gameSrc.includes("autoBuild = false;"), "interactive manual placement enabled by default");
  assert.ok(gameSrc.includes("function openBuildingPanel(building)") && gameSrc.includes("function startMoveBuilding(building)") && gameSrc.includes("function finishMoveBuilding(point)"), "direct click-to-move & demolish building panel present");
  assert.ok(indexHtml.includes('id="buildingpanel"') && indexHtml.includes('id="bp-move"') && indexHtml.includes('id="bp-demolish"'), "buildingpanel DOM controls present");
});

test("23. v0.7.4 瀏覽器 ?selftest 全套相容性修復（建築切線繞障、近岸就位與自動建造測試對齊）", () => {
  assert.ok(gameSrc.includes("const tangentOffsets = [Math.PI / 2, -Math.PI / 2"), "steerLandUnit uses tangential slide on building facade");
  assert.ok(gameSrc.includes("const waterOffsets = [0.35, -0.35, 0.65, -0.65]"), "steerLandUnit avoids sideways beach drift");
  assert.ok(gameSrc.includes("function isShipNearAssignedStation(unit)"), "naval station-keeping & docking clearance helper present");
  const simSrc = fs.readFileSync(new URL("./simulation-tests.js", import.meta.url), "utf8");
  assert.ok(simSrc.includes('#bp-demolish') && simSrc.includes('#buildingpanel'), "Test 3 aligned with direct building panel");
  assert.ok(simSrc.includes('t.addBuilding("repair", t.base.x + 20, t.base.z + 12 * i)'), "Test 2 aligned with partial power priority");
});

test("24. v0.7.7 視覺美化升級：柔化陰影、512px 動態海浪、船艦尾波／戰機尾跡池與三段天光氛圍切換", () => {
  assert.ok(gameSrc.includes("THREE.PCFSoftShadowMap") && gameSrc.includes("sun.shadow.mapSize.set(2048, 2048)"), "soft 2048 shadow map enabled");
  assert.ok(gameSrc.includes("seaCanvas.width = seaCanvas.height = 512"), "512px detailed wave texture present");
  assert.ok(gameSrc.includes("const ATMOSPHERE_PRESETS = [") && gameSrc.includes("function applyAtmosphere("), "Day/Sunset/Night atmosphere presets present");
  assert.ok(gameSrc.includes("function updateBattleTrails(dt)") && gameSrc.includes("selectedBuildingRing"), "zero-alloc naval wakes, aircraft contrails & 3D building selection ring present");
  assert.ok(indexHtml.includes('id="lightingtoggle"'), "HUD lighting toggle button present");
});

test("25. v0.7.8 3D 建築動態動畫（雷達／衛星／煉油火炬／能量核心）與底部快速分類篩選列驗證", () => {
  assert.ok(gameSrc.includes("function animateBuildings(dt)") && gameSrc.includes('bAnim: "radar"') && gameSrc.includes('bAnim: "flare"') && gameSrc.includes('bAnim: "core"'), "animated 3D building parts & update loop present");
  assert.ok(gameSrc.includes("function renderDockFilters()") && indexHtml.includes('id="dockfilters"'), "dock category filter bar present");
  assert.ok(indexHtml.includes('id="bp-focus"') && gameSrc.includes('$("#bp-focus")?.addEventListener'), "building panel focus action present");
});

test("26. v0.7.9 / v0.8.1 城市守軍主動防守出動範圍（依最外圍建築邊界多邊形主動迎敵 + 3D 警戒邊界）", () => {
  const src = fs.readFileSync(new URL("./game.js", import.meta.url), "utf8");
  assert.ok(src.includes("function cityDefenseHull("), "cityDefenseHull exists");
  assert.ok(src.includes("function updatePlayerGarrisonDefense("), "updatePlayerGarrisonDefense exists");
  assert.ok(src.includes("const scanRad = cityPatrolScanRadius(city);") &&
    src.includes("return Math.min(defInfo.maxSafeR, defInfo.radius + (city.advancedDefense && city.fort > 0 ? 8 : 4));") &&
    src.includes("const radius = cityPatrolScanRadius(city);"), "巡邏偵測與行軍避讓共用相同警戒半徑");
  assert.ok(src.includes("const defenseRadiusRing = new THREE.LineLoop("), "3D LineLoop perimeter ring exists");
});

test("27. v0.7.9 補給車隊視戰況主動撤離戰場（前線坦克失能或無護衛遇敵時撤回安全據點）", () => {
  assert.ok(gameSrc.includes("let hasFriendlyEscort = false;") && gameSrc.includes("let enemyDanger = false;"), "supply truck escort & enemy danger detection present");
  assert.ok(gameSrc.includes("if (enemyDanger || (!lead && !assigned && farFromSafe))"), "supply truck withdraws when front collapses or unescorted near enemies");
  assert.ok(!gameSrc.includes("if ((needAmmo > 0 ||"), "fixed latent needAmmo ReferenceError in truck supply pulse");
});

test("28. v0.8.0 事件紀錄自動迭代上限（40 則滾動覆寫、20 秒重複折疊與逾期清理）", () => {
  assert.ok(gameSrc.includes("const MAX_BATTLE_LOG_ENTRIES = 40;"), "rolling event log max cap 40 present");
  assert.ok(gameSrc.includes("battleLogEntries.splice(0, battleLogEntries.length - MAX_BATTLE_LOG_ENTRIES)"), "hard rolling cap trims oldest entries");
  assert.ok(gameSrc.includes("prev.rawText === text") && gameSrc.includes("（×${prev.count}）"), "recent duplicate event folding present");
  assert.ok(gameSrc.includes("unreadEventCount = Math.min(MAX_BATTLE_LOG_ENTRIES"), "unread badge capped to rolling max");
});

test("29. v0.8.1 城市最外圍建築連線防禦邊界與資源島整合右側戰術欄（取消點擊放大）", () => {
  const src = fs.readFileSync(new URL("./game.js", import.meta.url), "utf8");
  assert.match(src, /function computeConvexHull2D\(/);
  assert.match(src, /function cityDefenseHull\(/);
  assert.match(src, /function pointInCityDefenseZone\(/);
  assert.match(src, /new THREE\.LineLoop\(/);
  assert.doesNotMatch(src, /return \(city\.outpost \|\| \(city\.fortressLevel \?\? 1\) >= 2 \|\| hasLocalRadar\) \? 82 : 62;/);
  assert.match(src, /function selectResourceIsland\(/);
  assert.match(src, /function dispatchToResourceIsland\(/);
  assert.match(src, /rTag\.onclick = \(ev\) =>/);
  assert.match(src, /if \(selectedResourceIsland\) return dispatchToResourceIsland\(selectedResourceIsland\);/);
});

test("30. v0.8.1 陸海空主動避開非目標敵城、受擊反擊與海軍優先反擊敵艦驗證", () => {
  const src = fs.readFileSync(new URL("./game.js", import.meta.url), "utf8");
  assert.ok(src.includes("const margin = upgraded ? 3.0 : 2.5;"), "2.5-3.0u outermost-building boundary");
  assert.ok(src.includes("u.lastAttacker = attacker;"), "records attacker for retaliation");
  assert.ok(src.includes("hc.retaliationUntil = Math.max"), "city retaliation triggered when shot from outside boundary");
  assert.ok(src.includes("if (v === recentAttacker) score *= 0.18;"), "retaliation top priority");
  assert.ok(src.includes('else if (s.domain === "sea" && domain === "sea"'), "naval warship prioritizes enemy warships");
  assert.match(src, /assignedCityAttack && v !== recentAttacker && unrelatedCityContact\(v, u.target\)/, "指定戰線不主動打無關城市守軍");
  assert.match(src, /!fighting \|\| passingRetaliation/, "還擊不阻斷行軍");
  assert.ok(src.includes('const validPoint = (pt) => dom === "air" ? true : dom === "sea"'), "all-domain land/sea/air city avoidance");
});

test("31. v0.8.2 全艦種／潛艦可派發開戰、取消神盾艦與匿蹤戰機純防空鎖定、滿編防死鎖與外島據點／港口自動分派待命", () => {
  const src = fs.readFileSync(new URL("./game.js", import.meta.url), "utf8");
  assert.ok(src.includes("function distributeIdleForcesToOutposts()"), "forward outpost distribution exists");
  assert.ok(src.includes("function allOperationalFacilities("), "load-balanced multi-island training facility exists");
  assert.ok(src.includes('["cruiser", "destroyer", "ship", "carrier", "submarine", "dieselsub", "midgetsub", "ssbn", "supplyship"]'), "sendFerry dispatches all warships & subs");
  assert.ok(src.includes("const nearCap = friendlyCount() >= armyLimit() - 2;"), "full-army deadlock guard exists");
  const cruiserBlock = src.slice(src.indexOf("  cruiser: {"), src.indexOf("  flametank: {"));
  assert.ok(!cruiserBlock.includes("antiAir: true"), "cruiser is multi-role, not antiAir-only");
  const stealthBlock = src.slice(src.indexOf("  stealthjet: {"), src.indexOf("  gunship: {"));
  assert.ok(!stealthBlock.includes("antiAir: true"), "stealthjet is multi-role, not antiAir-only");
  assert.ok(!src.includes('Math.hypot(city.x - u.x, city.z - u.z) > navalSupportRange(u.type)'), "naval ships no longer auto-recall on arrival");
});

test("32. v0.8.3 真實 AI 擴張征服、解除援軍／現役上限鎖死、去系統強行合併王朝與首都轉移驗證", () => {
  const src = fs.readFileSync(new URL("./game.js", import.meta.url), "utf8");
  assert.ok(src.includes("function peacetimeGarrisonSize(city)") && src.includes("? 12 : 8;"), "peacetime garrison raised to 8");
  assert.ok(src.includes("const limit = frontline.has(index) || spotting.has(index) ? 22 : peacetimeGarrisonSize(city);"), "frontline mobilization raised to 22");
  assert.ok(src.includes("mission.nextReinforceAt = time + 8;"), "AI active mid-war reinforcements every 8s");
  assert.ok(src.includes("return Math.max(0, 20 - committed);"), "allied war reinforcement slot unlocked");
  assert.ok(src.includes("透過實戰擴張已實質控制"), "organic conquest-driven superpower rise");
  assert.ok(!src.includes("整合周邊 ${block.length} 座城池成立"), "artificial system dynasty merging removed");
  assert.ok(src.includes("function electAllianceLeader("), "alliance leader election replaces legacy nation relocation");
});

test("33. v0.8.4 盟軍聯合作戰持續增援（AI 進攻／防禦多盟友接力＋玩家盟友戰中自動續派＋22 支前線規模）", () => {
  const src = fs.readFileSync(new URL("./game.js", import.meta.url), "utf8");
  assert.ok(src.includes("function updatePlayerAlliedReinforcements()"), "player allied continuous reinforcement loop exists");
  assert.ok(src.includes("for (const ally of allianceMembers(originCity))"), "AI allied joint offensive reinforcements exist");
  assert.ok(src.includes("if (committed >= 14) continue;") &&
    src.includes("canSupportCity(city, cities[unit.guardCity])"), "協防同時至多 14 支，且名額只計盟軍");
  assert.ok(src.includes("peacetimeGarrisonSize(home)") && src.includes("peacetimeGarrisonSize(city)"), "stronghold peacetime garrison 12");
  assert.ok(src.includes("mission.nextReinforceAt = time + 8;"), "8s mid-war reinforcement cadence");
});

test("34. v0.8.5 獨立城邦、聯盟雙軌治理（首領制／聯邦自治制）、地圖首領標示與城邦投票改選驗證", () => {
  const src = fs.readFileSync(new URL("./game.js", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.ok(src.includes("const allianceGovernance = new Map()"), "allianceGovernance map exists");
  assert.ok(src.includes("function cityDiplomacyScore("), "city diplomacy/cleverness trait exists");
  assert.ok(src.includes("function electAllianceLeader("), "electAllianceLeader exists");
  assert.ok(src.includes("function updateAllianceGovernanceVotes()"), "periodic city-state voting exists");
  assert.ok(src.includes("👑 ${aName}首領"), "map leader crown badge exists");
  assert.ok(src.includes("🤝 ${aName}（${total}城·聯邦平分權力）"), "map federation badge exists");
  assert.ok(src.includes("婉拒參與"), "federation member can decline offense");
  assert.ok(css.includes(".city-label.alliance-leader"), "CSS leader highlight exists");
});

test("35. v0.8.6 同盟雙向補給／加油／野戰搶修與全面消除舊國家邏輯矛盾驗證", () => {
  const src = fs.readFileSync(new URL("./game.js", import.meta.url), "utf8");
  assert.ok(src.includes("function areUnitsAllied(u, v)"), "areUnitsAllied helper exists");
  assert.ok(src.includes("if (v === u || !areUnitsAllied(u, v) || v.dead || v.disabled"), "supply truck uses areUnitsAllied");
  assert.ok(src.includes("if (v === u || v.dead || v.disabled || !areUnitsAllied(u, v)) continue;"), "multi-domain logistics uses areUnitsAllied across both grids");
  assert.ok(!src.includes("(!playerTarget && !reclaim && city.nation === other.nation)"), "rival war no longer blocked by legacy nation");
  assert.ok(!src.includes("other.nation === ally.nation"), "ally offense no longer blocked by legacy nation");
  assert.ok(!src.includes("sister.nation !== city.nation"), "alert sharing uses citiesAllied instead of nation");
  assert.ok(!src.includes("if (!c.owned && c.nation === nation)"), "chooseReturnOutpost uses citiesAllied instead of nation");
});

test("36. v0.8.7 潛艦待命／維修自動靠泊岩洞潛艦基地與加油機／航母連動全域戰備燃油（fuelStock）驗證", () => {
  const src = fs.readFileSync(new URL("./game.js", import.meta.url), "utf8");
  assert.ok(src.includes("function nearestPlayerSubPen(u)"), "nearestPlayerSubPen exists");
  assert.ok(src.includes("sub.stationAnchor = { x: pen.x, z: pen.z, isSubPen: true };"), "idle submarines auto-dock into Sub Pens");
  assert.ok(src.includes("const subPenDepot = !u.enemy && isSubmarineUnit(u) ? nearestPlayerSubPen(u) : null;"), "repairing/resupplying submarines route to Sub Pen");
  assert.ok(src.includes("fuelStock = Math.max(0, fuelStock - loaded);"), "aerial tanker draws directly from strategic fuelStock");
  assert.ok(src.includes('(b.type === "refinery" || b.type === "airfield"'), "tanker can reload fuel at forward refineries & airfields");
});

test("37. v0.8.9 自治城市免穩定度衰減、30 秒叛變防線緩衝、據點／強城減緩衰減、畫面取整與敵城策反攔截機制驗證", () => {
  const src = fs.readFileSync(new URL("./game.js", import.meta.url), "utf8");
  assert.ok(src.includes("const UPRISING_CAPTURE_SECONDS = 30;"), "30s uprising capture buffer exists");
  assert.ok(gameSrc.includes("if (city.autonomous) {\n      city.stability = 100;\n      continue;\n    }"), "autonomous city exempt from stability decay");
  assert.ok(src.includes("Math.round(c.stability)") && !src.includes("city.stability = Math.round"), "穩定度僅在介面取整");
  assert.ok(src.includes("const tierBonus = (city.fortressTier ?? 1) >= 3 ? 0.065"), "outpost & fortressTier slow stability decay");
  assert.ok(src.includes("function updateEnemyInciteUprisings()"), "enemy-sponsored interceptable uprising convoys exist");
  assert.ok(src.includes('u.mode === "inciteUprising"'), "inciteUprising unit movement handled");
});

test("38. v0.9.0 跨海／遠程敵城亦可派遣海空軍或兩棲登陸策反部隊支援叛變驗證", () => {
  const src = fs.readFileSync(new URL("./game.js", import.meta.url), "utf8");
  assert.ok(src.includes("跨海遠程派遣"), "cross-sea distant inciteUprising dispatch message exists");
  assert.ok(src.includes("crossSea: !sameIsland"), "cross-sea incite mission tracked");
  assert.ok(src.includes('if (s.domain === "sea" && city.navalPosition)'), "navalWaypoint used for cross-sea inciteUprising ships");
});

test("39. v0.9.1 底部指揮列新增「聯盟」分頁（派兵支援、請求助攻、共同佔領、退出聯盟）與右側側欄精簡驗證", () => {
  const src = fs.readFileSync(new URL("./game.js", import.meta.url), "utf8");
  const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.ok(html.includes('data-tab="alliance">聯盟</button>'), "alliance tab exists in bottom dock");
  assert.ok(src.includes("function renderAllianceTab()"), "renderAllianceTab exists");
  assert.ok(src.includes("function dispatchPlayerSupportToAlly("), "dispatchPlayerSupportToAlly exists");
  assert.ok(src.includes("function triggerAllianceOffenseFromDock("), "triggerAllianceOffenseFromDock exists");
  assert.ok(src.includes('id: "ally-leave"'), "leave alliance button moved into alliance tab");
  assert.ok(src.includes('$("#invitewar").hidden = true;'), "right sidebar streamlined");
});

test("40. v0.9.2 右側戰術情報欄支援往上收起／展開按鈕（#targettoggle）與 V 快捷鍵驗證", () => {
  const src = fs.readFileSync(new URL("./game.js", import.meta.url), "utf8");
  const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const css = fs.readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.ok(html.includes('id="targettoggle"'), "targettoggle button exists in HTML");
  assert.ok(src.includes("function toggleTargetPanel("), "toggleTargetPanel exists");
  assert.ok(src.includes('e.code === "KeyV"'), "KeyV shortcut exists");
  assert.ok(css.includes("aside.target.collapsed"), "collapsed CSS rule exists");
});

test("41. v0.9.3 補給卡車（truck）、雷達車（radartruck）與返修單位平滑轉向杜絕橫移驗證", () => {
  const src = fs.readFileSync(new URL("./game.js", import.meta.url), "utf8");
  assert.ok(!src.includes("advanceUnit(u, (lead.x - u.x) / closest * s.speed * dt"), "truck no longer moves without rotating yaw");
  assert.ok(src.includes("const turned = turnToward(unit.mesh.rotation.y, desiredYaw,") &&
    src.includes('unit.type === "radartruck" ? 4.8 : 4.6') &&
    src.includes("marchLandToward(u, {x:lead.x, z:lead.z + 5}, dt"), "補給車沿安全航點平滑轉向");
  assert.ok(src.includes("const throttle = Math.abs(turned.diff) > 0.45 ? Math.max(0.12, Math.cos(turned.diff)) : 1;"), "truck throttles forward while turning");
});

test("42. v0.9.4 裝甲優先自動整軍（有兵工廠減少人力步兵）與步兵戰場指揮光環（+15% 火力／後排指揮）驗證", () => {
  const src = fs.readFileSync(new URL("./game.js", import.meta.url), "utf8");
  assert.ok(src.includes("const musterMix = { infantry: 2, tank: 7, heavy: 4"), "musterMix prioritizes tanks & heavy armor over infantry");
  assert.ok(src.includes('!(type === "infantry" && hasFactory && cmdCount >= cmdTarget)'), "auto-muster matches infantry command squads to active front count");
  assert.ok(src.includes('hasFactory ? (city.advancedDefense && money >= 380 ? "heavy" : "tank") : "infantry"'), "attack prep trains tanks instead of infantry when factory exists");
  assert.ok(src.includes("commandRadius: 20"), "infantry has 20u battlefield command aura");
  assert.ok(src.includes('const armorLead = units.find('), "infantry holds rear-echelon command position behind armor");
});

test("43. v0.9.5 依開啟戰線數動態編制人力指揮班（1 戰線 1 組）與多線無指揮官射速衰減平衡驗證", () => {
  const src = fs.readFileSync(new URL("./game.js", import.meta.url), "utf8");
  assert.ok(src.includes("function activePlayerFrontCount()"), "activePlayerFrontCount exists");
  assert.ok(src.includes("function desiredCommandSquads()"), "desiredCommandSquads exists");
  assert.ok(src.includes("const needCmdForFront = !frontHasCmd && totalCmd < desiredCommandSquads()"), "each active front requests 1 command squad");
  assert.ok(src.includes('else if (!u.enemy && ["attack", "suppress"].includes(u.mode) && activePlayerFrontCount() >= 3)'), "multi-front uncommanded penalty exists");
});

test("44. v0.9.6 全城對稱制度驗證（AI 城市同步套用步兵指揮光環、後排指揮、裝甲優先整軍、多線懲罰與界外反擊）", () => {
  const src = fs.readFileSync(new URL("./game.js", import.meta.url), "utf8");
  assert.ok(src.includes("const cmdGrid = u.enemy ? enemyGrid : friendlyGrid;"), "infantry command aura symmetric for player & AI");
  assert.ok(src.includes('else if (u.enemy && ["rivalAttack", "raid"].includes(u.mode) && rivalMissions.size >= 3)'), "multi-front uncommanded penalty symmetric for AI");
  assert.ok(src.includes('cityCmdCount < Math.max(1, cityActiveFronts) ? ["infantry", "tank"] : ["tank", "infantry"]') &&
    src.includes("queueCityGroundTraining(city,type)"), "AI 城市保留先補指揮班、後補裝甲，並使用本地耗時訓練");
  assert.ok(src.includes("else if (u.enemy && hc && !hc.owned) {"), "AI cities also trigger retaliationUntil when shot outside boundary");
  assert.ok(src.includes("allianceGovernance.clear();"), "resetState cleanly clears allianceGovernance & allied war fronts");
});

test("45. Junior allied cities (0.5 vote, no independent attack/vote-init/command) & weighted alliance voting system (v0.9.7)", () => {
  const gameJs = fs.readFileSync(path.join(dir, "game.js"), "utf8");
  const indexHtml = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  const styleCss = fs.readFileSync(path.join(dir, "style.css"), "utf8");

  // 1. Junior allied city classification & 0.5 vs 1 vote weights
  assert.match(gameJs, /function isJuniorAlliedCity\(city\)[\s\S]*if \(city\.owned\) return true;[\s\S]*city\.aiSubordinate \|\| city\.aiOutpost/);
  assert.match(gameJs, /function juniorCityRoleLabel\(city\)[\s\S]*自治城市[\s\S]*軍事據點[\s\S]*佔領城市/);
  assert.match(gameJs, /function cityVoteWeight\(city\)[\s\S]*if \(city\.owned\) return city\.autonomous && !city\.outpost \? 0\.5 : 0;/);

  // 2. Junior city restrictions: no independent attack, no initiating votes, no leadership/command
  assert.match(gameJs, /if \(!actor \|\| actor\.isJunior\) return false;/);
  assert.match(gameJs, /const eligibleCities = \(members \|\| \[\]\)\.filter\(\(c\) => c && !isJuniorAlliedCity\(c\)\);/);
  assert.match(gameJs, /if \(city\.owned \|\| isJuniorAlliedCity\(city\) \|\| busy\.has\(source\)\) continue;/);
  assert.match(gameJs, /const allies = cities\.filter\(\(city\) => !city\.owned && playerAllied\(city\) &&\s+!isJuniorAlliedCity\(city\) && !busy\.has\(city\.index\)\);/);
  assert.match(gameJs, /city\.aiSubordinate = true;\s*city\.sovereignCity = origin\.index;/);

  // 3. Weighted voting system covering attack target selection, governance mode, and leader election
  assert.match(gameJs, /function getAllianceVoters\(allianceId\)/);
  assert.match(gameJs, /weight: .*0\.5/);
  assert.match(gameJs, /function startAllianceVote\(allianceId, type, initiatorId, extra = \{\}\)/);
  assert.match(gameJs, /type === "attack"/);
  assert.match(gameJs, /type === "governance"/);
  assert.match(gameJs, /type === "leader"/);
  assert.match(gameJs, /function castPlayerAllianceVote\(optionId\)/);
  assert.match(gameJs, /function resolveAllianceVote\(allianceId\)/);
  assert.match(gameJs, /function updateActiveAllianceVotes\(\)/);
  assert.match(gameJs, /activeAllianceVotes\.clear\(\)/);

  // 4. UI: Alliance tab voting cards + vote dialog + junior badge CSS + version 0.9.7
  assert.match(gameJs, /id: "ally-vote-attack"/);
  assert.match(gameJs, /id: "ally-vote-gov"/);
  assert.match(gameJs, /id: "ally-vote-leader"/);
  assert.match(indexHtml, /id="alliance-vote-dialog"/);
  assert.match(indexHtml, /測試版 \d+\.\d+\.\d+/);
  assert.match(styleCss, /#alliance-vote-dialog/);
  assert.match(styleCss, /\.city-label\.junior-ally/);
});

test("46. Independent random alliance naming pool (decoupled from city names) & player custom city/alliance naming (v0.9.8)", () => {
  const gameJs = fs.readFileSync(path.join(dir, "game.js"), "utf8");
  const indexHtml = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  const styleCss = fs.readFileSync(path.join(dir, "style.css"), "utf8");

  // 1. Independent alliance name pool (32 curated + prefix x suffix fallback)
  assert.match(gameJs, /const INDEPENDENT_ALLIANCE_NAMES = \[/);
  assert.match(gameJs, /const ALLIANCE_NAME_PREFIXES = \[/);
  assert.match(gameJs, /const ALLIANCE_NAME_SUFFIXES = \[/);
  assert.match(gameJs, /function generateUniqueAllianceName\(\)/);
  assert.match(gameJs, /function getAllianceName\(allianceId\)/);
  assert.match(gameJs, /name: generateUniqueAllianceName\(\)/);

  // 2. Player custom main city, owned city, and alliance renaming + sanitization
  assert.match(gameJs, /let playerCityName = "我軍總部";/);
  assert.match(gameJs, /function sanitizeCustomName\(raw, maxLen = 12\)/);
  assert.match(gameJs, /function escapeHtmlText\(str\)/);
  assert.match(gameJs, /function setPlayerCityName\(raw\)/);
  assert.match(gameJs, /function renamePlayerAlliance\(raw\)/);
  assert.match(gameJs, /function renameOwnedCity\(cityIndex, raw\)/);

  // 3. UI & persistence & version 0.9.8
  assert.match(gameJs, /id: "ally-rename-home"/);
  assert.match(gameJs, /id: "ally-rename-alliance"/);
  assert.match(gameJs, /renamecity: \["重新命名城市"/);
  assert.match(gameJs, /playerCityName = sanitizeCustomName\(s\.playerCityName, 12\) \|\| "我軍總部";/);
  assert.match(indexHtml, /測試版 \d+\.\d+\.\d+/);
  assert.match(styleCss, /\.av-input/);
});

test("47. Elevated autonomous ally, demotion vote + 30s defiance uprising, split vote cooldowns, Allied Joint Reserve (35% cap / 70% weight), & allied port fuel sharing (v0.9.9)", () => {
  const gameJs = fs.readFileSync(path.join(dir, "game.js"), "utf8");
  const indexHtml = fs.readFileSync(path.join(dir, "index.html"), "utf8");

  // 1. Split vote cooldowns (75s attack, 360s constitutional, 180s demote)
  assert.match(gameJs, /const VOTE_COOLDOWN_ATTACK = 75;/);
  assert.match(gameJs, /const VOTE_COOLDOWN_CONSTITUTIONAL = 360;/);
  assert.match(gameJs, /const VOTE_COOLDOWN_DEMOTE = 180;/);
  assert.match(gameJs, /function getVoteCooldownRemaining\(allianceId, type, targetCityIndex = null\)/);

  // 2. Elevated independent ally + forced demotion vote + 30s defiance uprising
  assert.match(gameJs, /function elevateAutonomousCity\(cityIndex\)/);
  assert.match(gameJs, /function proposeDemoteElevatedCity\(cityIndex\)/);
  assert.match(gameJs, /city\.autonomous \? 0\.8 : 1/);
  assert.match(gameJs, /type === "demote"/);
  assert.match(gameJs, /if \(demoteScore >= keepScore\)/);
  assert.match(gameJs, /if \(city\.demoteDefiance\)/);
  assert.match(gameJs, /elevateally: \["升格附屬獨立城市"/);

  // 3. Allied Joint Reserve (max 35% cap, 70% weight, 60s lock, priority alliance command)
  assert.match(gameJs, /const ALLIED_RESERVE_MAX_RATIO = 0\.35;/);
  assert.match(gameJs, /const ALLIED_RESERVE_WEIGHT = 0\.7;/);
  assert.match(gameJs, /const ALLIED_RESERVE_LOCK_SECONDS = 60;/);
  assert.match(gameJs, /count \+= unit\.alliedReserve \? ALLIED_RESERVE_WEIGHT : 1;/);
  assert.match(gameJs, /function commitUnitsToAlliedReserve\(requested = 1\)/);
  assert.match(gameJs, /function releaseUnitsFromAlliedReserve\(\)/);
  assert.match(gameJs, /function deployAllianceJointReserve\(allianceId, targetIndex\)/);
  assert.match(gameJs, /function syncAiAlliedReserves\(alliance = null, minimumOnly = false\)/);
  assert.match(gameJs, /if \(u\.allianceOrderLocked && u\.target !== city\.index\) \{ unavailable\.lock\+\+; continue; \}/);
  assert.match(gameJs, /id: "ally-reserve-commit"/);
  assert.match(gameJs, /id: "ally-reserve-release"/);

  // 4. Cross-sea allied port & forward outpost fuel sharing + version 0.9.9
  assert.match(gameJs, /const alliedFuelHubs = \[\];/);
  assert.match(gameJs, /if \(nearAlliedFuelHub\) continue;/);
  assert.match(indexHtml, /測試版 \d+\.\d+\.\d+/);
});

test("48. 戰役備份保留自建圍牆與城市城牆損傷，並相容舊存檔", () => {
  const city = { hp: 100, fort: 0, owned: true, scouted: true };
  const campaign = {
    version: 3, money: 500, time: 0, supplyStock: 900, upgradeLevel: 0,
    buildings: [{ type: "hq", x: 0, z: 0, hp: 2200 }],
    cities: Array.from({ length: 84 }, () => ({ ...city })),
    units: [],
  };
  const parse = () => readCampaignFile(JSON.stringify({
    format: "war-clash-campaign", version: 1, campaign,
  }));
  assert.equal(parse().cities[0].wallHp, undefined, "舊版存檔不需有城牆欄位");
  campaign.buildings.push({ type: "wall", x: 12, z: 13, hp: 170 });
  campaign.cities[0].fortressTier = 3;
  campaign.cities[0].wallHp = [0, 310, 400, 400, 400, 400];
  assert.deepEqual(parse().buildings[1], campaign.buildings[1]);
  assert.deepEqual(parse().cities[0].wallHp, campaign.cities[0].wallHp);
  for (const invalid of [[0], [0, 310, 400, 400, 400, 401], [0, -1, 400, 400, 400, 400]]) {
    campaign.cities[0].wallHp = invalid;
    assert.throws(parse, /城牆耐久資料無效/);
  }
});

test("49. 四種運輸艦的跨海救援均可備份，普通戰車不能成為救援船", () => {
  const state = { version: 3, money: 4200, time: 50, supplyStock: 900, upgradeLevel: 0,
    buildings: [{ type: "hq", x: 100, z: 100, hp: 500 }],
    cities: Array.from({ length: 84 }, () => ({ hp: 300, fort: 0, owned: false, scouted: true, stock: 500 })),
    units: [{ type: "carrier", x: 0, z: 0, enemy: false, hp: 300, ammo: 20, target: null,
      recoveryMission: true, ferryStage: "rescueReturn", ferryDestination: 0, rescueTruckIndex: 1, rescueVictimIndex: 2 },
    { type: "recovery", x: 0, z: 0, enemy: false, hp: 100, ammo: 0, target: null, recoveryTransport: true, ferryIndex: 0, towIndex: 2 },
    { type: "tank", x: 0, z: 0, enemy: false, hp: 1, ammo: 0, target: null, disabled: true, recoveryTransport: true, ferryIndex: 0 }] };
  const pack = () => JSON.stringify({ format: "war-clash-campaign", version: 1, campaign: state });
  for (const type of ["landing", "troopship", "supplyship", "carrier"]) {
    state.units[0].type = type;
    const read = readCampaignFile(pack());
    assert.equal(read.units[0].type, type);
    assert.equal(read.units[0].ferryStage, "rescueReturn");
    assert.equal(read.units[0].rescueVictimIndex, 2);
  }
  state.units[0].type = "tank";
  assert.throws(() => readCampaignFile(pack()), /部隊資料無效/);
});

test("50. 發行資訊同步，多城求援切換鍵有預設隱藏與事件綁定", () => {
  const build = JSON.parse(fs.readFileSync(path.join(dir, "build.json"), "utf8"));
  assert.equal(build.version, versionJson.version);
  assert.match(indexHtml, /<button id="allydefense-next"[^>]+\bhidden>下一座求援城市<\/button>/);
  assert.match(gameSrc, /\$\("#allydefense-next"\)\?\.addEventListener\("click", \(\) => refreshPlayerDefenseInvite\(true\)\)/);
});

test("51. 聯軍決議、外交、海運結局可經可攜備份匯入", () => {
  const state = readCampaignFile(JSON.stringify({format:"war-clash-campaign", version:1, campaign:{
    version:3, money:4200, time:60, supplyStock:900, upgradeLevel:0,
    buildings:[{type:"hq", x:-195, z:65, hp:2200}],
    cities:Array.from({length:84}, () => ({hp:100, fort:50, owned:false, scouted:false, stock:500})),
    units:[],
    allianceJointOrders:[{allianceId:0,targetIndex:1,startedAt:10,lastProgressAt:50}],
    allianceDiplomacy:{player:{rejoinUntil:180,applyAfter:120,retryAfterByCity:{0:100,1:60,2:151,84:100,bad:100}},ai:[],reviewAt:65},
    playerVoyageReports:[["city:1","已安全卸載 3 支"]],
  }}));
  assert.equal(state.allianceJointOrders[0].targetIndex, 1);
  assert.equal(state.allianceDiplomacy.player.rejoinUntil, 180);
  assert.deepEqual(state.allianceDiplomacy.player.retryAfterByCity, {"0":100});
  assert.equal(state.allianceDiplomacy.player.applyAfter, undefined, "舊版無指定城市的冷卻不能套到其他城");
  assert.deepEqual(state.playerVoyageReports, [["city:1","已安全卸載 3 支"]]);
});

test("52. 遊戲內指南三章與聯盟入口，說明口徑與引擎一致", () => {
  for (const section of ["play","systems","alliance"])
    assert.ok(indexHtml.includes(`data-help-section="${section}" aria-controls="help-${section}"`));
  assert.match(indexHtml, /升格為附屬獨立城市後，自動成立或加入你的正式聯盟/);
  assert.match(indexHtml, /自治城各 0.5 票；佔領城與據點不投票/);
  assert.match(indexHtml, /反對平票就不出兵/);
  assert.match(gameSrc, /totals\[REJECT_ATTACK\] >= \(totals\[winner\?\.id\] \?\? 0\)/);
  assert.match(gameSrc, /id: "ally-guide"[\s\S]+?onClick: \(\) => openHelpGuide\("alliance"\)/);
});


test("53. 遊戲確認不呼叫瀏覽器視窗，還原備份須先取得遊戲內確認", () => {
  const cloud = fs.readFileSync(path.join(dir, "cloud.js"), "utf8");
  assert.doesNotMatch(gameSrc + cloud, /\b(?:window\.)?(?:confirm|alert|prompt)\s*\(/);
  assert.match(indexHtml, /<dialog id="action-confirm-dialog" aria-labelledby="action-confirm-title"/);
  assert.match(cloud, /confirmInGame\("還原戰役備份"[\s\S]*?\(\) => replaceState/);
});

test("Test 54：全軍撤退確認下令，不保證每支部隊都返回總部", () => {
  const handler = gameSrc.match(/\$\("#retreat"\)\.onclick = \(\) => \{([\s\S]*?)\n\};/)?.[1];
  assert.ok(handler, "須保留全軍撤退操作");
  assert.match(handler, /已下令全軍撤退。/);
  assert.match(handler, /已下令可調部隊撤退；執行決議的共管軍不改派。/);
  assert.doesNotMatch(handler, /撤退至基地/);
  assert.match(handler, /recallFerry\(ship, "收到全軍撤退命令"\)/);
  assert.match(handler, /\.forEach\(recallUnit\)/);
});
