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
  assert.ok(gameSrc.includes("const prevNation = c.nation;\n  c.formerAllianceId = c.allianceId;\n  c.owned = true;\n  if (prevNation) handleAICapitalShiftAndExile(c, prevNation);"), "玩家攻城應觸發 AI 遷都／政權覆滅檢查");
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
  assert.ok(gameSrc.includes("if (city.outpost) city.outpost = false; // Option B"), "升格自治城應互斥取消軍事據點");
  assert.ok(gameSrc.includes("city.autonomous = false; // Option B"), "設立軍事據點應互斥取消自治城");
  assert.ok(gameSrc.includes("(c.autonomous ? 0.8 : 1)"), "自治城市稅收應為 80%");
  assert.ok(gameSrc.includes("const baseDecay = city.abandoned ? -0.35 : -0.23;"), "撤出駐軍穩定度下降應為 -0.35/s");
  assert.ok(gameSrc.includes("function bestStagingFor(destination, minimum = 3)") &&
    gameSrc.includes("ferryCargo(isl).length >= minimum"), "跨島出兵應自動尋找最近有足夠兵力的外島據點");
  assert.ok(gameSrc.includes("ship.ferryOriginCity = staging.cityIndex;"), "海運船應紀錄出發外島據點並前往該據點岸邊接駁");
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
  assert.ok(gameSrc.includes("function addCityFacility(city, fType)"), "應支援於城市動態增建多座海陸空基地設施");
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
  assert.ok(gameSrc.includes("function steerLandUnit(u, vx, vz, step)") && gameSrc.includes("const STEER_OFFSETS ="), "應實裝 9 向扇形智慧繞障與建築脫困");
  assert.ok(gameSrc.includes("function turnToward(current, target, maxStep)"), "應具備分兵種平滑轉向函式");
  assert.ok(gameSrc.includes("const desiredYaw = Math.atan2(vx, vz) + Math.PI;"), "單位朝向應對齊實際行進向量而非直線目標，杜絕橫移");
  assert.ok(gameSrc.includes("moveThrottle = Math.max(0.12, Math.cos(turned.diff));"), "戰車與裝甲車大角度轉向時應先減速轉正車頭");
  assert.ok(gameSrc.includes("const turnTilt = clamp(") && gameSrc.includes("const wavePitch = Math.sin("), "應具備戰機轉彎側傾、直昇機前傾、軍艦海浪搖擺與裝甲避震動畫");
});

test("12. 0.6.5 海軍戰艦／航母防吃陸地與船艦防重疊間距解算驗證", () => {
  assert.ok(gameSrc.includes("function shipHullRadius(type)") && gameSrc.includes('if (type === "carrier") return 6.2;'), "應依艦種定義船體防碰撞半徑（航母 6.2）");
  assert.ok(gameSrc.includes("function seaHullClear(x, z, radius = 4.2)"), "應具備 8 點船體周界海岸防吃陸地檢查");
  assert.ok(gameSrc.includes("function resolveNavalSeparation(dt)") && gameSrc.includes("resolveNavalSeparation(dt);"), "主迴圈應持續執行船艦間距排斥解算，防止船隻互相重疊");
  assert.ok(gameSrc.includes("function findOpenSeaSpot("), "新造與增援船艦應自動避開陸地與既有船隻位置");
});

test("13. 0.6.6 專案瘦身清理與零配置效能優化驗證", () => {
  const files = fs.readdirSync(dir);
  assert.equal(files.some((f) => /^v0\d+-verify\.mjs$/.test(f)), false, "不應再殘留過時舊版 v0xx-verify.mjs 檔案");
  assert.ok(gameSrc.includes("const _seaUnitsBuf = [];") && gameSrc.includes("if (_navalSepAccum < 0.08) return;"), "船艦防重疊應使用重用緩衝區並節流至 12Hz");
  assert.ok(gameSrc.includes("if (!u._animCached)") && gameSrc.includes("u._rotors"), "單位動畫應快取旋翼與肢體陣列，消除每幀閉包配置");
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
  assert.ok(indexHtml.includes("35 塊陸地（含 6 座獨立地貌戰略小島）"), "新手戰役說明應同步為 35 塊陸地與最新規格");
  assert.ok(gameSrc.includes("🔒 需 3 艘海軍解鎖") && gameSrc.includes("🔒 需 3 城聯盟核潛開發"), "未解鎖潛艦卡片應清楚顯示鎖定樣式與解鎖條件");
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
  assert.ok(gameSrc.includes("!entry.facility || isBuildingPowered(trainingFacility(entry))"), "training checks per-facility power");
  assert.ok(gameSrc.includes("autonomousCity || isBuildingPowered(depot)"), "repair/resupply checks per-depot power");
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
