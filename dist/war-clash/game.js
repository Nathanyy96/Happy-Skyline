import { gameStorage, persistCampaignRestore } from "./storage.js";
import { AIR_OPERATION_PHASE_LIMITS, ALLIED_DEFENSE_SECONDS, ALLY_INVITE_SECONDS, PLAYER_HQ_DEFENSE, HQ_DEFENSE_DAMAGE_SECONDS, CITY_INFRASTRUCTURE_TYPES, FORT_REPAIR_SECONDS, cleanFortRepairElapsed, RECOVERY_BUILD_SECONDS, cleanRescueBuild, cleanRescueRefuge, FACILITY_REBUILD_SECONDS, isRebuildableFacility, cleanFacilityRebuild, MAX_TRAINING_SLOTS, CITY_GROUND_TRAINING, CITY_TRAINING, CITY_PRODUCTION_WORK, cleanCityTraining, cleanAllianceVoteRecords, cleanAllianceJointOrders, cleanAllianceDiplomacy, cleanPlayerVoyageReports, isFerryType, isAiIslandVoyage, restoreCityRecords } from "./campaign-file.js";
import { WORLD_BASE, WORLD_LAYOUT, chooseCampaignLayout, savedCampaignLayout, createWorldLandmasses, placeWorldCities, worldContains, worldWaterClear, coastDistance, worldBerth, worldWaterWaypoints, worldLandClear, worldGroundRoute } from "./campaign-world.js";
import * as THREE from "./vendor/three.module.js";
import { createMilitaryModel, optimizeStatic } from "./models.js";
import { installNavigation } from "./navigation.js";
import { installCloud } from "./cloud.js";
import { createBattleAudio } from "./audio.js";
const $ = (s) => document.querySelector(s),
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let initialCampaign = null;
let invalidCampaignJSON = false;
try { initialCampaign = JSON.parse(gameStorage.getItem("warclash-save")); }
catch { invalidCampaignJSON = true; }
const localTest = ["localhost", "127.0.0.1"].includes(location.hostname);
const campaignQuery = new URLSearchParams(location.search);
const campaignLayout = chooseCampaignLayout(initialCampaign,
  localTest && campaignQuery.has("selftest") && !campaignQuery.has("world"));
const worldCampaign = campaignLayout === WORLD_LAYOUT;
const startingBase = worldCampaign ? WORLD_BASE : { x: -195, z: 65 };
if (worldCampaign) {
  $("#app").classList.add("world-campaign");
  $("#campaign-title").textContent = "世界爭霸";
  $("#campaign-map-name").textContent = "新世界";
} else $("#campaign-geography").textContent = "這份戰役保留原群島地圖，共有 35 塊陸地與 84 座城市。";
const scene = new THREE.Scene();
scene.background = new THREE.Color("#4a7080");
scene.fog = new THREE.Fog("#5c8391", 460, 1450);
function createRenderer() {
  try {
    return new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: "high-performance",
    });
  } catch (e) {
    document.body.innerHTML =
      '<main style="padding:40px;color:#e9f0d9;font:18px sans-serif"><h1>無法啟動 3D 戰場</h1><p>請使用支援 WebGL 2 的新版瀏覽器，並開啟硬體加速後重新整理。本機存檔會保留。</p><a style="color:#d9ee91" href="/">返回遊戲大廳</a></main>';
    throw e;
  }
}
const renderer = createRenderer();
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setClearColor("#4a7080");
$("#world").append(renderer.domElement);
const camera = new THREE.PerspectiveCamera(
  44,
  innerWidth / innerHeight,
  0.5,
  18000,
);
let zoom = 155,
  yaw = 0.26,
  focus = new THREE.Vector3(startingBase.x + (worldCampaign ? -24 : 45), 0, startingBase.z - 15);
let cityLabelsDirty = true;
const mapBounds = worldCampaign ? { minX: -2050, maxX: 2050, minZ: -1190, maxZ: 1190 }
  : { minX: -1960, maxX: 2320, minZ: -1520, maxZ: 1600 };
const overviewZoom = () => worldCampaign
  ? Math.max(4770, 3990 / (2 * Math.tan(Math.PI * 22 / 180) * camera.aspect * (camera.aspect < 1 ? 0.86 : 0.56)))
  : Math.max(5100, 5600 / Math.min(1, camera.aspect));
const maxCameraZoom = () => Math.max(650, overviewZoom() * 1.15);
let overviewActive = false;
let strategicCityPins = null;
const strategicCityPinColors = [];
function cameraUpdate(keepOverview = false) {
  overviewActive = keepOverview;
  $("#app").classList.toggle("overview-active", keepOverview);
  cityLabelsDirty = true;
  if (worldCampaign && keepOverview) {
    // 北向朝上，並讓大陸不被底部指揮列遮住。
    const centerZ = focus.z + (camera.aspect < 1 ? 0.085 : 0.105) * zoom;
    camera.position.set(focus.x, zoom, centerZ);
    camera.up.set(0, 0, -1);
    camera.lookAt(focus.x, 0, centerZ);
  } else {
    camera.up.set(0, 1, 0);
    camera.position.set(
      focus.x + Math.sin(yaw) * zoom * 0.72,
      zoom * 0.9,
      focus.z + Math.cos(yaw) * zoom * 0.72,
    );
    camera.lookAt(focus);
  }
  scene.fog.near = Math.max(400, zoom * 1.15);
  scene.fog.far = Math.max(1200, zoom * 2);
  if (typeof sun !== "undefined" && renderer.shadowMap.enabled && zoom < 520) {
    const sx = Math.round(focus.x / 8) * 8;
    const sz = Math.round(focus.z / 8) * 8;
    if (sun.target.position.x !== sx || sun.target.position.z !== sz) {
      sun.target.position.set(sx, 0, sz);
      sun.position.set(sx - 160, 300, sz + 160);
      sun.target.updateMatrixWorld();
    }
  }
}
const hemiLight = new THREE.HemisphereLight("#d8eef8", "#3a4d40", 1.65);
scene.add(hemiLight);
const rimLight = new THREE.DirectionalLight("#8ab8ce", 0.55);
rimLight.position.set(220, 180, -240);
scene.add(rimLight);
const sun = new THREE.DirectionalLight("#fff3db", 2.35);
sun.position.set(-160, 300, 160);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, {
  left: -260,
  right: 260,
  top: 200,
  bottom: -200,
  far: 650,
});
sun.shadow.bias = -0.002;
scene.add(sun, sun.target);
cameraUpdate();
const mats = {};
function mat(c) {
  return (mats[c] ??= new THREE.MeshStandardMaterial({
    color: c,
    roughness: 0.95,
    flatShading: true,
  }));
}
const boxgeo = new THREE.BoxGeometry(1, 1, 1),
  cylgeo = new THREE.CylinderGeometry(1, 1, 1, 8),
  roundPadGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 24),
  conegeo = new THREE.ConeGeometry(1, 1, 5),
  spheregeo = new THREE.IcosahedronGeometry(1, 0);
const rockGeo = new THREE.DodecahedronGeometry(1, 0);

function box(g, x, y, z, w, h, d, c, geo = boxgeo) {
  const m = new THREE.Mesh(geo, mat(c));
  m.position.set(x, y, z);
  m.scale.set(w, h, d);
  m.castShadow = true;
  m.receiveShadow = true;
  g.add(m);
  return m;
}
const terrain = new THREE.Group();
scene.add(terrain);
const seaCanvas = document.createElement("canvas");
seaCanvas.width = seaCanvas.height = 512;
const sctx = seaCanvas.getContext("2d");
const seaGrad = sctx.createLinearGradient(0, 0, 512, 512);
seaGrad.addColorStop(0, "#1d4354");
seaGrad.addColorStop(0.5, "#27586c");
seaGrad.addColorStop(1, "#1b3f4f");
sctx.fillStyle = seaGrad;
sctx.fillRect(0, 0, 512, 512);
for (let i = 0; i < 950; i++) {
  const sx = (i * 97) % 512;
  const sy = (i * 173) % 512;
  const sw = 16 + (i % 38);
  sctx.fillStyle = i % 5 === 0 ? "rgba(215, 244, 255, 0.13)" : i % 2 === 0 ? "rgba(165, 220, 236, 0.07)" : "rgba(12, 34, 46, 0.16)";
  sctx.fillRect(sx, sy, sw, i % 5 === 0 ? 1.5 : 2.5);
}
const seaTex = new THREE.CanvasTexture(seaCanvas);
seaTex.wrapS = seaTex.wrapT = THREE.RepeatWrapping;
seaTex.repeat.set(worldCampaign ? 148 : 40, worldCampaign ? 148 : 32);
const seaDetailedMat = new THREE.MeshStandardMaterial({
  color: "#2b6075",
  map: seaTex,
  roughness: 0.32,
  metalness: 0.24,
});
const seaMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(worldCampaign ? 20000 : mapBounds.maxX - mapBounds.minX + 1400,
    worldCampaign ? 20000 : mapBounds.maxZ - mapBounds.minZ + 1400),
  seaDetailedMat,
);
seaMesh.rotation.x = -Math.PI / 2;
seaMesh.position.set((mapBounds.minX + mapBounds.maxX) / 2, -0.95, (mapBounds.minZ + mapBounds.maxZ) / 2);
seaMesh.receiveShadow = true;
seaMesh.castShadow = false;
scene.add(seaMesh);
const sea = seaMesh;
const legacyIslands = [
  { x: 0, z: 0, radiusX: 245, radiusZ: 155 },
  { x: 290, z: 30, radiusX: 48, radiusZ: 75 },
  { x: -200, z: 145, radiusX: 40, radiusZ: 32, harborOutpost: true, name: "基地外海小島", bonusIncome: 8 },
  { x: -440, z: -190, radiusX: 28, radiusZ: 52 },
  { x: 125, z: 185, radiusX: 41, radiusZ: 28 },
  { x: 720, z: -200, radiusX: 272, radiusZ: 237 },
  { x: -355, z: -365, radiusX: 100, radiusZ: 98 },
  { x: -520, z: 170, radiusX: 70, radiusZ: 108 },
  { x: 480, z: 300, radiusX: 106, radiusZ: 78 },
  { x: -530, z: -80, radiusX: 85, radiusZ: 60 },
  { x: 180, z: -400, radiusX: 118, radiusZ: 88 },
  { x: 820, z: 310, radiusX: 140, radiusZ: 105 },
  { x: 456, z: -438, radiusX: 125, radiusZ: 104 },
  { x: -980, z: -160, radiusX: 230, radiusZ: 190 },
  { x: -990, z: 500, radiusX: 210, radiusZ: 190 },
  { x: -470, z: 820, radiusX: 155, radiusZ: 125 },
  { x: 80, z: -820, radiusX: 180, radiusZ: 130 },
  { x: 520, z: -820, radiusX: 200, radiusZ: 145 },
  { x: 1320, z: -170, radiusX: 265, radiusZ: 230 },
  { x: 1330, z: 470, radiusX: 235, radiusZ: 200 },
  { x: 850, z: 880, radiusX: 180, radiusZ: 140 },
  { x: -1620, z: -480, radiusX: 250, radiusZ: 200 },
  { x: -1580, z: 980, radiusX: 240, radiusZ: 195 },
  { x: -640, z: -1240, radiusX: 270, radiusZ: 200 },
  { x: 1180, z: -1160, radiusX: 255, radiusZ: 195 },
  { x: 1960, z: -480, radiusX: 265, radiusZ: 215 },
  { x: 1940, z: 920, radiusX: 255, radiusZ: 205 },
  { x: 140, z: 1280, radiusX: 280, radiusZ: 205 },
  { x: 1320, z: 1320, radiusX: 260, radiusZ: 195 },
  { x: -450, z: -700, radiusX: 56, radiusZ: 44, resourceIsland: true, landmark: "twinSpire", name: "蒼石雙峰礁", bonusIncome: 22 },
  { x: 150, z: 620, radiusX: 66, radiusZ: 50, resourceIsland: true, landmark: "basaltMesa", name: "黑金玄武台", bonusIncome: 26 },
  { x: -160, z: 520, radiusX: 52, radiusZ: 40, resourceIsland: true, landmark: "lagoonReef", name: "翡翠環礁島", bonusIncome: 18 },
  { x: -1060, z: -760, radiusX: 74, radiusZ: 56, resourceIsland: true, landmark: "crystalGlacier", name: "北霜冰晶岩", bonusIncome: 28 },
  { x: 1060, z: -640, radiusX: 82, radiusZ: 62, resourceIsland: true, landmark: "seaArch", name: "東曜海拱岬", bonusIncome: 30 },
  { x: -780, z: 190, radiusX: 62, radiusZ: 48, resourceIsland: true, landmark: "coralTerrace", name: "南珊瑚疊岩島", bonusIncome: 24 },
];
const islands = worldCampaign ? createWorldLandmasses() : legacyIslands;
const worldIslandCellSize = 128;
const worldIslandColumns = new Map();
let indexedWorldIslands = -1;
function rebuildWorldIslandIndex() {
  worldIslandColumns.clear();
  indexedWorldIslands = islands.length;
  // Broad phase only. Preserve island order and defer coast edges to worldContains.
  for (const island of islands) {
    const minX = Math.floor(island.minX / worldIslandCellSize);
    const maxX = Math.floor(island.maxX / worldIslandCellSize);
    const minZ = Math.floor(island.minZ / worldIslandCellSize);
    const maxZ = Math.floor(island.maxZ / worldIslandCellSize);
    for (let gx = minX; gx <= maxX; gx++) {
      let column = worldIslandColumns.get(gx);
      if (!column) worldIslandColumns.set(gx, column = new Map());
      for (let gz = minZ; gz <= maxZ; gz++) {
        let bucket = column.get(gz);
        if (!bucket) column.set(gz, bucket = []);
        bucket.push(island);
      }
    }
  }
}
function worldIslandAt(x, z) {
  if (indexedWorldIslands !== islands.length) rebuildWorldIslandIndex();
  const column = worldIslandColumns.get(Math.floor(x / worldIslandCellSize));
  const candidates = column?.get(Math.floor(z / worldIslandCellSize));
  if (!candidates) return undefined;
  for (const island of candidates) {
    if (worldContains(island, x, z)) return island;
  }
  return undefined;
}
function islandRadiusFactor(island, angle) {
  const sh = island.shape;
  if (!sh) return 1;
  const raw = 1.01 +
    sh.a2 * Math.cos(2 * angle + sh.p2) +
    sh.a3 * Math.sin(3 * angle + sh.p3) +
    sh.a4 * Math.cos(4 * angle + sh.p4) +
    sh.a5 * Math.sin(5 * angle + sh.p5);
  return Math.max(0.84, Math.min(1.13, raw));
}
for (let idx = 0; idx < islands.length; idx++) {
  const island = islands[idx];
  if (island.outline) continue;
  const h = (k) => Math.sin((idx + 1) * 12.9898 + k * 78.233) * 43758.5453;
  const frac = (k) => h(k) - Math.floor(h(k));
  island.shape = {
    a2: 0.055 + frac(1) * 0.045,
    p2: frac(2) * Math.PI * 2,
    a3: 0.075 + frac(3) * 0.055,
    p3: frac(4) * Math.PI * 2,
    a4: 0.04 + frac(5) * 0.035,
    p4: frac(6) * Math.PI * 2,
    a5: 0.025 + frac(7) * 0.025,
    p5: frac(8) * Math.PI * 2,
  };
  let maxF = 1;
  const contour = [];
  const segs = 48;
  for (let sIdx = 0; sIdx < segs; sIdx++) {
    const a = (sIdx / segs) * Math.PI * 2;
    const f = islandRadiusFactor(island, a);
    if (f > maxF) maxF = f;
    contour.push([Math.cos(a) * f, Math.sin(a) * f]);
  }
  island.maxFactor = maxF;
  island.contour = contour;
  island.minX = island.x - island.radiusX * maxF;
  island.maxX = island.x + island.radiusX * maxF;
  island.minZ = island.z - island.radiusZ * maxF;
  island.maxZ = island.z + island.radiusZ * maxF;
  island.padRX = island.radiusX * maxF + 3;
  island.padRZ = island.radiusZ * maxF + 3;
  island.invRX = 1 / island.radiusX;
  island.invRZ = 1 / island.radiusZ;
}
const activePontoons = [];
function onPontoonBridge(x, z) {
  for (let i = 0; i < activePontoons.length; i++) {
    const b = activePontoons[i];
    if (b.sabotaged) continue;
    const dx = b.x2 - b.x1, dz = b.z2 - b.z1;
    const lenSq = dx * dx + dz * dz || 1;
    const t = clamp(((x - b.x1) * dx + (z - b.z1) * dz) / lenSq, 0, 1);
    const px = b.x1 + dx * t, pz = b.z1 + dz * t;
    if ((x - px) * (x - px) + (z - pz) * (z - pz) <= 64) return true;
  }
  return false;
}
function land(x, z) {
  if (worldCampaign) return isSolidIslandLand(x, z) || (activePontoons.length > 0 && onPontoonBridge(x, z));
  for (let i = 0; i < islands.length; i++) {
    const island = islands[i];
    if (x <= island.minX || x >= island.maxX || z <= island.minZ || z >= island.maxZ) continue;
    const nx = (x - island.x) * island.invRX;
    const nz = (z - island.z) * island.invRZ;
    const rf = islandRadiusFactor(island, Math.atan2(nz, nx));
    if (nx * nx + nz * nz < rf * rf) return true;
  }
  if (activePontoons.length && onPontoonBridge(x, z)) return true;
  return false;
}
function landingShore(city) {
  if (worldCampaign) return (city.landingPosition ?? worldBerth(islands, cityIsland(city), city))?.shoreZ ?? null;
  const island = city._island ?? islands.find((entry) => {
    if (city.x <= entry.minX || city.x >= entry.maxX || city.z <= entry.minZ || city.z >= entry.maxZ) return false;
    const nx = (city.x - entry.x) * entry.invRX, nz = (city.z - entry.z) * entry.invRZ;
    const rf = islandRadiusFactor(entry, Math.atan2(nz, nx));
    return nx * nx + nz * nz < rf * rf;
  });
  if (!island) return null;
  const lateral = clamp((city.x - island.x) * island.invRX, -0.96, 0.96);
  const baseZ = Math.sqrt(Math.max(0, 1 - lateral * lateral));
  const rf = islandRadiusFactor(island, Math.atan2(baseZ, lateral));
  return island.z + island.radiusZ * baseZ * rf;
}
const worldBaseHarbor = worldCampaign ? worldBerth(islands, cityIsland(startingBase), startingBase) : null;
const fleetHarbor = worldCampaign ? { x: worldBaseHarbor.x, z: worldBaseHarbor.z }
  : { x: -155, z: landingShore({ x: -155, z: 0 }) + 14 };
// 海岸的視覺邊界與航道安全範圍不同；碼頭要位於實際可通航的位置。
// 陸端留出空間給步兵編隊，同時滿足海岸地形與地面移動判定。
function ferryRampClear(point, island) {
  if (worldCampaign) return [-6, 0, 6].every((dx) => [-4, 0, 4].every((dz) =>
    worldContains(island, point.x + dx, point.z + dz)));
  return [-6, 0, 6].every((dx) => [-4, 0, 4].every((dz) => {
    const x = point.x + dx, z = point.z + dz;
    return isSolidIslandLand(x, z) &&
      ((x - island.x) * island.invRX) ** 2 + ((z - island.z) * island.invRZ) ** 2 < 1;
  }));
}
function southFerryBerth(anchor, firstOffset = 10, available = null) {
  const coast = cityIsland(anchor);
  if (!coast) return null;
  if (worldCampaign) return worldBerth(islands, coast, anchor, available);
  let best = null;
  let score = Infinity;
  for (const offset of [0, 8, -8, 16, -16, 24, -24, 32, -32, 40, -40]) {
    const x = anchor.x + offset;
    if (!land(x, anchor.z)) continue;
    const shoreZ = landingShore({ x, z: anchor.z });
    if (shoreZ == null) continue;
    let inland = null;
    const maxInland = Math.max(28, shoreZ - anchor.z + 12);
    for (let depth = 6; depth <= maxInland; depth += 2) {
      const candidate = { x, z: shoreZ - depth };
      if (ferryRampClear(candidate, coast)) { inland = candidate; break; }
    }
    if (!inland) continue;
    for (let depth = firstOffset; depth <= 58; depth += 2) {
      const cost = Math.hypot(offset, depth - firstOffset);
      if (cost >= score) break;
      const point = { x, z: shoreZ + depth, shoreZ, inland };
      if ((available && !available(point)) || !waterRouteClear(point, point)) continue;
      best = point;
      score = cost;
      break;
    }
  }
  return best;
}
const ferryDock = worldCampaign ? worldBaseHarbor : southFerryBerth({ x: -160, z: 0 });
// 舊圖的原軍港有時貼在海岸安全邊界內；使用已驗證可通航的主基地碼頭。
const defaultServiceBerth = waterRouteClear(fleetHarbor, fleetHarbor) ? fleetHarbor : ferryDock ?? fleetHarbor;
function waterRouteClear(from, to) {
  if (worldCampaign) return worldWaterClear(islands, from, to, 7);
  const segMinX = from.x < to.x ? from.x : to.x;
  const segMaxX = from.x > to.x ? from.x : to.x;
  const segMinZ = from.z < to.z ? from.z : to.z;
  const segMaxZ = from.z > to.z ? from.z : to.z;
  for (let i = 0; i < islands.length; i++) {
    const island = islands[i];
    if (segMaxX < island.minX - 3 || segMinX > island.maxX + 3 ||
        segMaxZ < island.minZ - 3 || segMinZ > island.maxZ + 3) continue;
    const rx = island.padRX, rz = island.padRZ;
    const x = (from.x - island.x) / rx, z = (from.z - island.z) / rz;
    const dx = (to.x - from.x) / rx, dz = (to.z - from.z) / rz;
    const t = clamp(-(x * dx + z * dz) / (dx * dx + dz * dz || 1), 0, 1);
    if ((x + dx * t) ** 2 + (z + dz * t) ** 2 < 1) return false;
  }
  return true;
}
const seaWaypoints = worldCampaign ? worldWaterWaypoints(islands) : islands.flatMap((island) => {
  const count = Math.max(island.radiusX, island.radiusZ) < 130 ? 16 : 20;
  return Array.from({ length: count }, (_, i) => {
    const angle = (i * Math.PI * 2) / count;
    const rf = islandRadiusFactor(island, angle);
    return { x: island.x + Math.cos(angle) * (island.radiusX * Math.max(rf, island.maxFactor) + 12),
      z: island.z + Math.sin(angle) * (island.radiusZ * Math.max(rf, island.maxFactor) + 12) };
  });
}).filter((point) => waterRouteClear(point, point));
let seaConnections;
// 部分凹岸的泊位在開放水面上，卻只能直視未接通遠洋的稀疏航點。只有一般
// 航線失敗才補找短接駁，每一段仍須通過原本的海岸安全距離與水路檢查。
const berthApproachLinks = new WeakMap();
const berthWaypointClearance = new WeakMap();
function navalEndpointLinks(endpoint) {
  const stableBerth = endpoint.inland != null;
  if (stableBerth && berthApproachLinks.has(endpoint)) return berthApproachLinks.get(endpoint);
  const local = seaWaypoints.flatMap((point, index) =>
    Math.hypot(point.x - endpoint.x, point.z - endpoint.z) <= 175 &&
    !waterRouteClear(endpoint, point) ? [{ point, index }] : []);
  const links = new Map();
  for (const radius of [10, 22, 38, 55, 75]) {
    for (let i = 0; i < 48; i++) {
      const angle = i * Math.PI / 24;
      const point = { x: endpoint.x + radius * Math.cos(angle), z: endpoint.z + radius * Math.sin(angle) };
      if (!waterRouteClear(endpoint, point)) continue;
      for (const node of local) {
        const distance = radius + Math.hypot(point.x - node.point.x, point.z - node.point.z);
        if (distance >= (links.get(node.index)?.distance ?? Infinity) ||
            !waterRouteClear(point, node.point)) continue;
        links.set(node.index, { point, distance });
      }
    }
  }
  if (stableBerth) berthApproachLinks.set(endpoint, links);
  return links;
}
function navalRoute(from, destination, useApproaches = false) {
  // Legacy saves can contain ships stopped on the wrong side of the shoreline.
  if (!waterRouteClear(from, from)) {
    const exit = seaWaypoints.reduce((closest, point) =>
      Math.hypot(point.x - from.x, point.z - from.z) <
      Math.hypot(closest.x - from.x, closest.z - from.z) ? point : closest, seaWaypoints[0]);
    if (!exit) return [];
    const route = navalRoute(exit, destination, useApproaches);
    return route.length ? [exit, ...route] : [];
  }
  if (waterRouteClear(from, destination)) return [destination];
  if (!seaConnections) {
    seaConnections = seaWaypoints.map(() => []);
    for (let index = 0; index < seaWaypoints.length; index++) {
      const point = seaWaypoints[index];
      for (let nextIndex = index + 1; nextIndex < seaWaypoints.length; nextIndex++) {
        const next = seaWaypoints[nextIndex];
        if (!waterRouteClear(point, next)) continue;
        const distance = Math.hypot(point.x - next.x, point.z - next.z);
        seaConnections[index].push({ index: nextIndex, distance });
        seaConnections[nextIndex].push({ index, distance });
      }
    }
  }
  const fromApproaches = useApproaches ? navalEndpointLinks(from) : null;
  const toApproaches = useApproaches ? navalEndpointLinks(destination) : null;
  const distances = seaWaypoints.map((point, index) => waterRouteClear(from, point)
    ? Math.hypot(from.x - point.x, from.z - point.z) : fromApproaches?.get(index)?.distance ?? Infinity);
  // Many fleets share a fixed berth. Reuse only the static terrain check.
  let berthClearance = null;
  if (destination.inland != null) {
    let record = berthWaypointClearance.get(destination);
    if (!record || record.x !== destination.x || record.z !== destination.z) {
      record = { x: destination.x, z: destination.z, edges: new Uint8Array(seaWaypoints.length) };
      berthWaypointClearance.set(destination, record);
    }
    berthClearance = record.edges;
  }
  const via = distances.map(() => -1);
  const visited = new Uint8Array(distances.length);
  let finish = -1, best = Infinity;
  while (true) {
    let current = -1, distance = best;
    for (let index = 0; index < distances.length; index++) {
      if (!visited[index] && distances[index] < distance) {
        current = index;
        distance = distances[index];
      }
    }
    if (current < 0) break;
    visited[current] = 1;
    const point = seaWaypoints[current];
    const approach = toApproaches?.get(current);
    const total = distance + (approach?.distance ?? Math.hypot(point.x - destination.x, point.z - destination.z));
    if (total < best) {
      let clear = !!approach;
      if (!approach) {
        const cached = berthClearance?.[current] ?? 0;
        clear = cached ? cached === 1 : waterRouteClear(point, destination);
        if (!cached && berthClearance) berthClearance[current] = clear ? 1 : 2;
      }
      if (clear) { best = total; finish = current; }
    }
    for (const edge of seaConnections[current]) {
      const cost = distance + edge.distance;
      if (cost >= distances[edge.index]) continue;
      distances[edge.index] = cost;
      via[edge.index] = current;
    }
  }
  if (finish < 0) return !useApproaches ? navalRoute(from, destination, true) : [];
  const route = [destination];
  if (toApproaches?.has(finish)) route.unshift(toApproaches.get(finish).point);
  for (let current = finish; current >= 0; current = via[current]) {
    route.unshift(seaWaypoints[current]);
    if (via[current] < 0 && fromApproaches?.has(current)) route.unshift(fromApproaches.get(current).point);
  }
  return route;
}
function navalDepartureClear(unit, to) {
  if (waterRouteClear(unit, to)) return true;
  if (waterRouteClear(unit, unit) || !waterRouteClear(to, to)) return false;
  // 靠泊或從舊存檔復位時，船身可能在安全海面，但仍位於規劃器的岸邊緩衝帶。
  const radius = shipHullRadius(unit.type);
  const distance = Math.hypot(to.x - unit.x, to.z - unit.z);
  const samples = Math.ceil(distance / 1.5);
  for (let i = 1; i <= samples; i++) {
    const fraction = i / samples;
    const point = { x: unit.x + (to.x - unit.x) * fraction, z: unit.z + (to.z - unit.z) * fraction };
    if (!seaHullClear(point.x, point.z, radius)) return false;
    if (waterRouteClear(point, point)) return waterRouteClear(point, to);
  }
  return false;
}
// 用有限的本地航點圖繞過警戒圈；中途航點在圈內時可改接後方航點。
function* navalPatrolSearch(unit, voyage, hazards, wider = false, coarseReturnFallback = false) {
  const from = { x: unit.x, z: unit.z };
  const ends = voyage.route.slice(voyage.step, voyage.step + 12);
  const near = (a, b, pad) => Math.hypot(a.x - b.x, a.z - b.z) < pad;
  const blocked = (a, b) => hazards.some((h) => {
    const dx = b.x - a.x, dz = b.z - a.z, ox = a.x - h.x, oz = a.z - h.z;
    const radius2 = h.radius ** 2, dot = ox * dx + oz * dz;
    // 已在圈內的船可離開，但不可再往圈內靠近。
    if (ox * ox + oz * oz < radius2 && dot >= 0) return false;
    const t = clamp(-dot / (dx * dx + dz * dz || 1), 0, 1);
    return (ox + t * dx) ** 2 + (oz + t * dz) ** 2 < radius2;
  });
  const navigable = (a, b) => !blocked(a, b) && (a === from ? navalDepartureClear(unit, b) : waterRouteClear(a, b));
  // 寬域警戒快照以船位左右各 240，再加一層 240；其他航點各加 240。
  const scan = coarseReturnFallback ? {
    lowX: Math.min(from.x - 480, ...ends.map(p => p.x - 240)),
    highX: Math.max(from.x + 480, ...ends.map(p => p.x + 240)),
    lowZ: Math.min(from.z - 480, ...ends.map(p => p.z - 240)),
    highZ: Math.max(from.z + 480, ...ends.map(p => p.z + 240)),
  } : null;
  const landSafe = (a) => (!scan || (a.x >= scan.lowX && a.x <= scan.highX &&
    a.z >= scan.lowZ && a.z <= scan.highZ)) && !hazards.some(h => near(a, h, h.radius + 1.4)) &&
    waterRouteClear(a, a);
  const points = [from];
  const goals = new Map();
  for (const [i, goal] of ends.entries()) {
    if (wider) yield;
    if (landSafe(goal)) {
      goals.set(points.length, voyage.step + i);
      points.push(goal);
    }
  }
  if (!goals.size) return null;
  const distanceToLeg = (p, q) => {
    const dx = q.x - from.x, dz = q.z - from.z;
    const a = clamp(((p.x - from.x) * dx + (p.z - from.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    return Math.hypot(p.x - (from.x + dx * a), p.z - (from.z + dz * a));
  };
  const proximity = (h) => wider ? Math.min(...ends.map(goal => distanceToLeg(h, goal))) - h.radius :
    Math.min(Math.hypot(h.x - from.x, h.z - from.z), ...ends.map(goal => Math.hypot(h.x - goal.x, h.z - goal.z))) - h.radius;
  const ringHazards = hazards.map(h => ({ h, gap: proximity(h) }))
    .filter(({ gap }) => gap <= (wider ? 400 : 180))
    .sort((a, b) => a.gap - b.gap).slice(0, wider ? 16 : 10);
  for (const { h } of ringHazards) {
    // 固定 24 個角度，加寬於警戒圈外；以原海岸碰撞檢查剔除無法通過的切線。
    const radius = h.radius + 6;
    for (let i = 0; i < 24; i++) {
      if (wider) yield;
      const angle = i * Math.PI / 12;
      const p = { x: h.x + radius * Math.cos(angle), z: h.z + radius * Math.sin(angle) };
      if (landSafe(p)) points.push(p);
    }
  }
  // 岸邊的警戒圈外緣可能落在陸地。把附近既有海岸航點也接入，
  // 讓船舶可以先貼安全水道離岸，再繞行警戒圈。
  if (wider) {
    const coast = [];
    for (let i = 0; i < seaWaypoints.length; i++) {
      if (i % 16 === 0) yield;
      const point = seaWaypoints[i], distance = Math.min(...ends.map(goal => distanceToLeg(point, goal)));
      if (distance <= 440) coast.push({ point, distance });
    }
    coast.sort((a, b) => a.distance - b.distance);
    for (const { point } of coast.slice(0, 100)) {
      yield;
      if (landSafe(point)) points.push(point);
    }
  } else {
    for (const point of seaWaypoints) {
      if ((near(point, from, 180) || ends.some(goal => near(point, goal, 95))) && landSafe(point))
        points.push(point);
    }
  }
  if (wider && coarseReturnFallback) {
    // 首輪失敗才補較遠的水面候選。限制在現有警戒快照已覆蓋的範圍內，不縮減任何警戒圈。
    const interval = 90, corridor = 560;
    const {lowX, highX, lowZ, highZ} = scan;
    for (let z = Math.ceil(lowZ / interval) * interval; z <= highZ; z += interval) {
      for (let x = Math.ceil(lowX / interval) * interval; x <= highX; x += interval) {
        yield;
        const point = { x, z };
        if (ends.some(goal => distanceToLeg(point, goal) <= corridor) && landSafe(point)) points.push(point);
      }
    }
  }
  const distance = Array(points.length).fill(Infinity);
  const via = Array(points.length).fill(-1);
  const visited = Array(points.length).fill(false);
  const estimate = [];
  if (coarseReturnFallback) {
    const routeGoals = [...goals.keys()].map(i => points[i]);
    for (let i = 0; i < points.length; i++) {
      if (i % 16 === 0) yield;
      estimate[i] = Math.min(...routeGoals.map(p => Math.hypot(p.x - points[i].x, p.z - points[i].z)));
    }
  }
  distance[0] = 0;
  while (true) {
    let current = -1;
    for (let i = 0; i < points.length; i++)
      if (!visited[i] && distance[i] + (estimate[i] ?? 0) <
          (current < 0 ? Infinity : distance[current] + (estimate[current] ?? 0))) current = i;
    if (current < 0) return null;
    if (goals.has(current)) {
      const route = [];
      for (let i = current; i > 0; i = via[i]) route.unshift(points[i]);
      return { route, step: 0, resume: goals.get(current) + 1 };
    }
    visited[current] = true;
    for (let i = 1; i < points.length; i++) {
      if (wider && i % 32 === 1) yield;
      if (visited[i]) continue;
      const d = distance[current] + Math.hypot(points[current].x - points[i].x, points[current].z - points[i].z);
      if (!(d < distance[i])) continue;
      // 一個航點可以檢查數百條邊，必須在驗證每一條昂貴水路前讓出時間。
      if (wider) yield;
      if (navigable(points[current], points[i])) { distance[i] = d; via[i] = current; }
    }
  }
}
function navalPatrolBypass(unit, voyage, hazards) {
  // 原本的小範圍搜尋仍即時回覆；只有寬域返航升級為跨幀工作。
  return navalPatrolSearch(unit, voyage, hazards).next().value;
}
const WIDE_RETURN_SLICE_MS = 2, WIDE_RETURN_SLICE_OPS = 512, WIDE_RETURN_QUANTUM = 32;
const wideReturnPatrolQueue = new Map(), wideReturnPatrolJobs = new WeakMap();
function* wideReturnPatrolSearch(start, voyage, hazards) {
  const ordinary = yield* navalPatrolSearch(start, voyage, hazards, true);
  return ordinary ?? (yield* navalPatrolSearch(start, voyage, hazards, true, true));
}


function currentWideReturnPatrol(unit) {
  const job = wideReturnPatrolJobs.get(unit);
  if (!job) return null;
  if (!unit.dead && !unit.disabled && unit.navalRoute === job.voyage &&
      job.voyage.step === job.step && !job.voyage.patrolBypass && unit.ferryStage === job.stage &&
      unit.ferryIsland === job.island && unit.mode === job.mode && unit.target === job.target &&
      Math.hypot(unit.x - job.start.x, unit.z - job.start.z) < 0.75 &&
      time < job.expiresAt) return job;
  wideReturnPatrolJobs.delete(unit);
  wideReturnPatrolQueue.delete(unit);
  return null;
}
function dropWideReturnPatrol(unit) {
  wideReturnPatrolJobs.delete(unit);
  wideReturnPatrolQueue.delete(unit);
}
function enqueueWideReturnPatrol(unit, voyage, hazards) {
  const start = { x: unit.x, z: unit.z, type: unit.type };
  const job = {
    start, voyage, step: voyage.step, stage: unit.ferryStage, island: unit.ferryIsland,
    mode: unit.mode, target: unit.target, expiresAt: time + 45,
    work: wideReturnPatrolSearch(start, { route: voyage.route, step: voyage.step }, hazards),
    result: null,
  };
  wideReturnPatrolJobs.set(unit, job);
  wideReturnPatrolQueue.set(unit, job);
}
function wideReturnPatrolPending(unit) {
  return !!currentWideReturnPatrol(unit)?.work;
}
function advanceWideReturnPatrols(now = () => performance.now()) {
  if (!wideReturnPatrolQueue.size) return 0;
  const deadline = now() + WIDE_RETURN_SLICE_MS;
  let visited = 0, operations = 0;
  while (wideReturnPatrolQueue.size && visited < WIDE_RETURN_SLICE_OPS &&
      operations < WIDE_RETURN_SLICE_OPS && now() < deadline) {
    const [unit, job] = wideReturnPatrolQueue.entries().next().value;
    // 每個量額都從佇列尾端重排，三倍速的數次模擬不會增加本幀預算。
    wideReturnPatrolQueue.delete(unit);
    visited++;
    if (currentWideReturnPatrol(unit) !== job || !units.includes(unit)) {
      dropWideReturnPatrol(unit);
      continue;
    }
    for (let i = 0; i < WIDE_RETURN_QUANTUM &&
        operations < WIDE_RETURN_SLICE_OPS && now() < deadline; i++) {
      const step = job.work.next();
      operations++;
      if (step.done) {
        job.work = null;
        job.result = step.value;
        break;
      }
    }
    if (job.work) wideReturnPatrolQueue.set(unit, job);
  }
  return operations;
}

function regularSeaFerryTravel(unit) {
  return unit.ferryStage === "outbound" || !!unit.ferryStage?.startsWith("return");
}
function navalWaypoint(unit, target) {
  if (unit.navalRoute?.target !== target) {
    dropWideReturnPatrol(unit);
    // 舊存檔的船艦可能已落在陸地，先移到最近的安全海面再重算航線。
    const radius = isShipNearAssignedStation(unit) ? 1.35 : shipHullRadius(unit.type);
    if (!seaHullClear(unit.x, unit.z, radius)) {
      const open = isSolidIslandLand(unit.x, unit.z) ? recoverBeachedShip(unit, radius, target)
        : findOpenSeaSpot(unit.x, unit.z, radius, unit);
      unit.x = open.x;
      unit.z = open.z;
    }
    unit.navalRoute = { target, route: navalRoute(unit, target), step: 0 };
  }
  const voyage = unit.navalRoute;
  const bypass = voyage.patrolBypass;
  if (bypass) {
    while (bypass.route[bypass.step] && Math.hypot(unit.x - bypass.route[bypass.step].x, unit.z - bypass.route[bypass.step].z) < 1.25)
      bypass.step++;
    const next = bypass.route[bypass.step];
    if (next) {
      // 航線繞過一座港口時，另一座港口仍可能造出或換上守軍。
      // 只為正在繞行的普通運輸艦定期重查下一段，不每格掃全圖。
      if (!regularSeaFerryTravel(unit) ||
          (bypass.checkedStep === bypass.step && time < (bypass.recheckAt ?? 0))) return next;
      bypass.checkedStep = bypass.step;
      bypass.recheckAt = time + 0.32;
      const hazards = cityAvoidanceWaypoint(unit, next.x, next.z, null, target, [next]);
      if (!hazards.some(hazard => warningZoneIntersects(unit, next, hazard))) return next;
      // 原接回點只在完整繞過後才成立。若新守軍擋住，從目前位置重新求路。
      voyage.patrolRetryStep = null;
      voyage.patrolRetryAt = 0;
    } else {
      voyage.step = bypass.resume;
    }
    voyage.patrolBypass = null;
    unit.cityAvoidance = null;
  }
  let point = voyage.route[voyage.step];
  while (point && Math.hypot(unit.x - point.x, unit.z - point.z) < 1.25)
    point = voyage.route[++voyage.step];
  if (point) {
    // 常規航線先讓船避開陸地，再避讓非目的港的警戒圈；海運、拖救也共用這條路徑。
    const detour = cityAvoidanceWaypoint(unit, point.x, point.z, null, target);
    const wideJob = currentWideReturnPatrol(unit);
    if (wideJob) {
      if (!unit.cityAvoidance?.navalBlocked) {
        dropWideReturnPatrol(unit);
      } else if (wideJob.work) {
        // 保持船的實際位置，不把等待當成已抵達，也不硬闖。
        return { x: unit.x, z: unit.z };
      } else {
        dropWideReturnPatrol(unit);
        const route = wideJob.result, first = route?.route[0];
        if (first) {
          // 等候期間港口或守軍可能換人；目前段用即時狀態驗證，後續段依原規則重查。
          const liveHazards = cityAvoidanceWaypoint(unit, first.x, first.z, null, target, [first]);
          if (navalDepartureClear(unit, first) && !liveHazards.some(h => warningZoneIntersects(unit, first, h))) {
            voyage.patrolBypass = route;
            if (unit.ferryProgress?.stage === unit.ferryStage) {
              // 新航線比原先直走估算長；須給實際行駛至少一個量測窗口，不能在第一步刪掉它。
              unit.ferryProgress.rerouteAcceptedAt = time;
              unit.ferryProgress.remaining = Infinity;
              unit.ferryProgress.blocked = false;
            }
            return first;
          }
          voyage.patrolRetryAt = 0;
        }
      }
    }
    if (unit.cityAvoidance?.navalBlocked &&
        (voyage.patrolRetryStep !== voyage.step || time >= voyage.patrolRetryAt)) {
      voyage.patrolRetryStep = voyage.step;
      voyage.patrolRetryAt = time + 4;
      const lookahead = voyage.route.slice(voyage.step, voyage.step + 12);
      const hazards = cityAvoidanceWaypoint(unit, point.x, point.z, null, target, lookahead);
      const route = navalPatrolBypass(unit, voyage, hazards);
      if (!route && unit.ferryStage?.startsWith("return") && time >= (unit.nextWideReturnSearch ?? 0)) {
        // 狹灣出口被兩個港口的警戒範圍夾住時，才嘗試較大但有限的海岸航點網。
        unit.nextWideReturnSearch = time + 12;
        const wide = [...lookahead, {x:unit.x-240,z:unit.z-240}, {x:unit.x+240,z:unit.z+240}];
        const wideHazards = cityAvoidanceWaypoint(unit, point.x, point.z, null, target, wide);
        enqueueWideReturnPatrol(unit, voyage, wideHazards);
        return { x: unit.x, z: unit.z };
      }
      if (route?.route.length) {
        voyage.patrolBypass = route;
        return route.route[0];
      }
    }
    if (detour) return detour;
    // 已經確認直接航段遇到非目的地警戒圈時，不跨圈硬闖；等待重新規劃。
    if (unit.cityAvoidance?.navalBlocked) return { x: unit.x, z: unit.z };
  }
  return point ?? null;
}
function makeIrregularIslandGeo(island, segments, ridge = false) {
  if (island.outline) {
    const shape = new THREE.Shape();
    for (const [i, p] of island.outline.entries()) {
      const x = (p.x - island.x) / island.radiusX, z = (p.z - island.z) / island.radiusZ;
      if (i === 0) shape.moveTo(x, -z);
      else shape.lineTo(x, -z);
    }
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, -0.5, 0);
    return geometry;
  }
  const geo = new THREE.CylinderGeometry(1, ridge ? 1.12 : 1.045, 1, segments);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i), vz = pos.getZ(i);
    const r = Math.hypot(vx, vz);
    if (r > 0.05) {
      const a = Math.atan2(vz, vx);
      const wave = ridge
        ? islandRadiusFactor(island, a + 0.55) * (0.88 + 0.16 * Math.sin(3 * a - 0.8))
        : islandRadiusFactor(island, a);
      pos.setX(i, vx * wave);
      pos.setZ(i, vz * wave);
    }
  }
  geo.computeVertexNormals();
  return geo;
}
function islandBiome(island) {
  if (island.z < -340) return "tundra";
  if (island.x < -420) return "redrock";
  if (island.x > 420) return "golden";
  return "archipelago";
}
const BIOME_PALETTES = {
  tundra: { land: "#6d8473", ridge: "#c2d0d4", beach: "#adb9b1", shallow: "#317084" },
  redrock: { land: "#8a7859", ridge: "#976d4f", beach: "#d4bd91", shallow: "#387586" },
  golden: { land: "#7c9156", ridge: "#617c47", beach: "#dfd09f", shallow: "#397c88" },
  archipelago: { land: "#648556", ridge: "#4e6d45", beach: "#d2c59a", shallow: "#347a8c" },
};
// Per-island irregular coastline & ridge geometries built below.
const sandCanvas = document.createElement("canvas");
sandCanvas.width = sandCanvas.height = 256;
const sc = sandCanvas.getContext("2d");
sc.fillStyle = "#d8cca8";
sc.fillRect(0, 0, 256, 256);
for (let y = 0; y < 256; y += 6) {
  sc.fillStyle = y % 12 === 0 ? "rgba(255,250,235,0.16)" : "rgba(130,112,78,0.12)";
  sc.fillRect(0, y, 256, 3);
}
for (let i = 0; i < 3600; i++) {
  const v = 165 + ((i * 53) % 60);
  sc.fillStyle = `rgba(${v},${v - 8},${v - 24},0.22)`;
  sc.fillRect((i * 73) % 256, (i * 137) % 256, 2, 2);
}
const sandTex = new THREE.CanvasTexture(sandCanvas);
sandTex.wrapS = sandTex.wrapT = THREE.RepeatWrapping;
sandTex.repeat.set(12, 12);
const islandFoamMat = new THREE.MeshBasicMaterial({
  color: "#c8eef5",
  transparent: true,
  opacity: 0.3,
  depthWrite: false,
});
const biomeShallowMats = {};
const biomeBeachMats = {};
const biomeRidgeMats = {};
for (const [key, pal] of Object.entries(BIOME_PALETTES)) {
  biomeShallowMats[key] = new THREE.MeshStandardMaterial({ color: pal.shallow, roughness: 0.52, metalness: 0.12 });
  biomeBeachMats[key] = new THREE.MeshStandardMaterial({ color: pal.beach, map: sandTex, roughness: 0.9, flatShading: true });
  biomeRidgeMats[key] = new THREE.MeshStandardMaterial({ color: pal.ridge, roughness: 0.93, flatShading: true });
}
const islandMeshes = [];
const islandEntries = [];
for (let idx = 0; idx < islands.length; idx++) {
  const island = islands[idx];
  const { x: cx, z: cz, radiusX, radiusZ } = island;
  const biome = islandBiome(island);
  const group = new THREE.Group();
  group.position.set(cx, 0, cz);
  const coastGeo = makeIrregularIslandGeo(island, 64, false);

  const shallow = new THREE.Mesh(coastGeo, biomeShallowMats[biome]);
  shallow.position.set(0, -0.82, 0);
  shallow.scale.set(radiusX * (worldCampaign ? 1.009 : 1.07), 0.3, radiusZ * (worldCampaign ? 1.009 : 1.07));
  shallow.receiveShadow = true;
  group.add(shallow);

  const foam = new THREE.Mesh(coastGeo, islandFoamMat);
  foam.position.set(0, -0.66, 0);
  foam.scale.set(radiusX * (worldCampaign ? 1.005 : 1.032), 0.08, radiusZ * (worldCampaign ? 1.005 : 1.032));
  group.add(foam);

  const beach = new THREE.Mesh(coastGeo, biomeBeachMats[biome]);
  beach.position.set(0, -0.52, 0);
  beach.scale.set(radiusX * (worldCampaign ? 1.002 : 1.014), 0.85, radiusZ * (worldCampaign ? 1.002 : 1.014));
  beach.receiveShadow = true;
  group.add(beach);

  const landmass = new THREE.Mesh(coastGeo, mat(BIOME_PALETTES[biome].land));
  landmass.position.set(0, -0.35, 0);
  landmass.scale.set(radiusX * (worldCampaign ? 1 : 0.985), 0.9, radiusZ * (worldCampaign ? 1 : 0.985));
  landmass.receiveShadow = true;
  landmass.userData.biome = biome;
  group.add(landmass);
  islandMeshes.push(landmass);

  if (!worldCampaign && radiusX >= 90 && radiusZ >= 80) {
    const ridgeGeo = makeIrregularIslandGeo(island, 40, true);
    const ridge = new THREE.Mesh(ridgeGeo, biomeRidgeMats[biome]);
    ridge.position.set(radiusX * 0.04, -0.17, -radiusZ * 0.03);
    ridge.scale.set(radiusX * 0.58, 0.68, radiusZ * 0.58);
    ridge.receiveShadow = true;
    group.add(ridge);
  }
  if (island.resourceIsland) {
    // Pure unique natural 3D geological silhouette per small island (no pre-built facilities)
    const lm = island.landmark;
    if (lm === "twinSpire") {
      box(group, -12, 3.6, -8, 4.4, 7.2, 4.4, "#5c6b73", conegeo);
      box(group, -6, 2.4, -12, 3.6, 4.8, 3.6, "#708087", conegeo);
      box(group, 14, 1.4, 9, 4.8, 2.6, 4.2, "#637275", rockGeo);
    } else if (lm === "basaltMesa") {
      box(group, -11, 1.5, -10, 11, 3.0, 9, "#3d4449");
      box(group, -11, 3.4, -10, 7.5, 1.4, 6.2, "#4f595e");
      box(group, 12, 0.9, 8, 5.2, 1.8, 5.2, "#475257", cylgeo);
    } else if (lm === "lagoonReef") {
      box(group, 0, 0.14, 0, 14, 0.12, 11, "#2c8294", cylgeo);
      for (const [rx, rz] of [[-12, -4], [-8, 10], [10, 8], [13, -5]]) {
        box(group, rx, 1.3, rz, 3.8, 2.6, 3.6, "#5c7a62", rockGeo);
      }
    } else if (lm === "crystalGlacier") {
      for (const [cx2, cz2, ch] of [[-13, -9, 6.4], [-9, -13, 4.2], [-15, -4, 3.8], [12, 10, 4.8]]) {
        box(group, cx2, ch * 0.5, cz2, 2.6, ch, 2.6, "#bae6fd", conegeo);
      }
    } else if (lm === "seaArch") {
      box(group, -15, 2.8, -6, 3.8, 5.6, 4.2, "#786958");
      box(group, -5, 2.8, -6, 3.8, 5.6, 4.2, "#786958");
      box(group, -10, 5.4, -6, 14.2, 1.6, 4.0, "#8c7a66");
    } else {
      box(group, -12, 1.1, -8, 10.5, 2.1, 8.5, "#8f785c", cylgeo);
      box(group, -12, 2.5, -8, 6.4, 1.4, 5.4, "#a68b6a", cylgeo);
      box(group, 11, 1.0, 9, 4.2, 1.8, 4.2, "#d97706", rockGeo);
    }
  }
  if (island.resourceIsland || island.harborOutpost || worldCampaign && island.kind === "empty") {
    const rTag = document.createElement("button");
    rTag.type = "button";
    rTag.className = "resource-label";
    rTag.title = "點擊在右側戰術欄操作（增派守軍／設立據點），雙擊定位視角";
    rTag.onclick = (ev) => {
      ev.stopPropagation();
      selectResourceIsland(island);
    };
    rTag.ondblclick = (ev) => {
      ev.stopPropagation();
      selectResourceIsland(island);
      overviewActive = false;
      focus.set(island.x, 0, island.z);
      cameraUpdate();
    };
    $("#citylabels").append(rTag);
    island.label = rTag;
  }
  scene.add(group);
  islandEntries.push({
    group,
    bounds: new THREE.Sphere(new THREE.Vector3(cx, 0, cz), Math.max(radiusX, radiusZ) * (island.maxFactor + 0.14)),
  });
}
const PIRATE_BRIBE_DURATION = 180; // 收買海盜僅換取 180 秒停火，非永久
let pirateBribedByPlayer = false;
let pirateBribeUntil = 0;
function isPirateBribeActive(isl = null) {
  if (isl && isl.bribeUntil > 0 && time < isl.bribeUntil) return true;
  return pirateBribeUntil > 0 && time < pirateBribeUntil;
}
// 沿用原有資源島索引，基地外海小島附加於末尾，避免舊存檔錯置。
const PIRATE_SHORE_HP = 100;
const resourceIslands = islands.filter((isl) => isl.resourceIsland)
  .concat(islands.filter((isl) => isl.harborOutpost))
  .concat(worldCampaign ? islands.filter(isl => isl.kind === "empty" && !isl.resourceIsland) : []);
for (const island of resourceIslands) {
  if (worldCampaign && island.kind === "empty") {
    island.resourceIsland = true;
    island.fixedInhabitant = "empty";
    island.bonusIncome = 8;
  }
  island.landingPosition = southFerryBerth(island, 12);
  island.shoreZ = island.landingPosition.shoreZ;
}

function buildPirateIslandVisuals(isl) {
  const root = new THREE.Group();
  root.position.set(isl.x, 0, isl.z);
  root.userData.inhabitantType = "pirate";
  const anim = { kind: "pirate", walkers: [], boats: [], flag: null };

  // 海盜原木哨塔與木棧堡壘
  box(root, -4.5, 1.3, 3.5, 3.6, 2.6, 3.6, "#4a3728");
  box(root, -4.5, 2.9, 3.5, 4.2, 0.5, 4.2, "#2f241d");
  box(root, -4.5, 4.4, 3.5, 2.2, 2.6, 2.2, "#5c4330");
  box(root, -4.5, 6.0, 3.5, 2.8, 0.4, 2.8, "#1f2937");
  // 防禦工事與木棧碼頭
  box(root, 4.2, 0.7, 5.8, 4.8, 1.4, 2.2, "#5c4532");
  box(root, 9.5, 0.35, 8.2, 6.2, 0.5, 2.6, "#6b4f35");
  // 海盜高旗桿＋黑底紅骷髏海盜旗
  box(root, -4.5, 7.6, 3.5, 0.2, 3.4, 0.2, "#1e293b");
  const flagGrp = new THREE.Group();
  flagGrp.position.set(-4.5, 8.7, 3.5);
  box(flagGrp, 1.2, 0, 0, 2.4, 1.4, 0.12, "#111827");
  box(flagGrp, 1.2, 0.05, 0.08, 0.85, 0.75, 0.08, "#ef4444");
  box(flagGrp, 1.2, 0.05, -0.08, 0.85, 0.75, 0.08, "#ef4444");
  root.add(flagGrp);
  anim.flag = flagGrp;

  // 4 名立體海盜人物（深黑衣裝＋紅頭巾）於據點與碼頭巡邏
  const patrolSpots = [
    { x: -1.5, z: 5.5, r: 2.8, spd: 0.9, ph: 0 },
    { x: 2.5, z: 4.5, r: 2.4, spd: 1.1, ph: 1.7 },
    { x: 6.5, z: 6.8, r: 2.2, spd: 0.85, ph: 3.1 },
    { x: -6.2, z: 1.2, r: 2.5, spd: 1.0, ph: 4.6 },
  ];
  for (const p of patrolSpots) {
    const pirate = new THREE.Group();
    box(pirate, 0, 0.65, 0, 0.55, 1.0, 0.42, "#1e293b"); // 黑外套身軀
    box(pirate, 0, 1.38, 0, 0.42, 0.42, 0.42, "#d6a47c"); // 頭部
    box(pirate, 0, 1.66, 0, 0.52, 0.22, 0.52, "#dc2626"); // 鮮紅海盜頭巾
    box(pirate, 0.38, 0.72, 0.2, 0.14, 0.14, 0.75, "#475569"); // 武器
    pirate.position.set(p.x, 0.18, p.z);
    root.add(pirate);
    anim.walkers.push({ mesh: pirate, cx: p.x, cz: p.z, r: p.r, spd: p.spd, ph: p.ph });
  }

  // 2 艘武裝海盜巡邏快艇（黑紅船身＋白帆）：大部分時間在海上巡航攔截，定期折返據點
  const orbitRx = (isl.radiusX ?? 22) + 9.5;
  const orbitRz = (isl.radiusZ ?? 20) + 9.5;
  for (let b = 0; b < 2; b++) {
    const boat = new THREE.Group();
    box(boat, 0, 0.42, 0, 1.6, 0.72, 4.2, "#1f2937"); // 黑色船體
    box(boat, 0, 0.82, 0.1, 1.35, 0.22, 3.4, "#b91c1c"); // 紅色船舷條紋
    box(boat, 0, 1.85, -0.2, 0.16, 2.2, 0.16, "#78350f"); // 桅杆
    box(boat, 0, 2.05, 0.05, 0.1, 1.5, 1.6, "#f8fafc"); // 白帆
    box(boat, 0, 2.95, 0.2, 0.08, 0.48, 0.85, "#111827"); // 頂端小黑旗
    root.add(boat);
    anim.boats.push({ mesh: boat, role: "pirate", rx: orbitRx + b * 3.0, rz: orbitRz + b * 3.0, spd: 0.3 + b * 0.07, ph: b * Math.PI });
  }

  root.userData.anim = anim;
  return root;
}

function buildIndigenousIslandVisuals(isl) {
  const root = new THREE.Group();
  root.position.set(isl.x, 0, isl.z);
  root.userData.inhabitantType = "indigenous";
  const anim = { kind: "indigenous", walkers: [], boats: [], fire: null };

  // 4 座原住民高腳茅草屋環繞中央廣場
  const hutSpots = [
    [-5.5, -3.5, 0.4],
    [5.2, -4.2, -0.6],
    [-4.8, 5.2, 2.1],
    [5.8, 4.4, -2.2],
  ];
  for (const [hx, hz, rot] of hutSpots) {
    const hut = new THREE.Group();
    hut.position.set(hx, 0.15, hz);
    hut.rotation.y = rot;
    box(hut, 0, 0.9, 0, 2.6, 1.6, 2.4, "#92623a"); // 木牆
    box(hut, 0, 2.35, 0, 3.6, 1.7, 3.6, "#d4a359", conegeo); // 金黃圓錐茅草頂
    box(hut, 0, 0.65, 1.22, 0.72, 1.1, 0.12, "#3f2614"); // 門洞
    root.add(hut);
  }

  // 中央彩繪圖騰柱與發光營火
  box(root, 0, 2.4, -0.6, 0.65, 4.6, 0.65, "#7c4a26", cylgeo);
  box(root, 0, 3.6, -0.6, 1.8, 0.45, 0.3, "#eab308"); // 圖騰羽翼飾板
  box(root, 0, 2.3, -0.22, 0.48, 0.6, 0.15, "#ef4444"); // 紅彩紋
  box(root, 0, 3.0, -0.22, 0.48, 0.5, 0.15, "#38bdf8"); // 藍彩紋
  const fire = new THREE.Group();
  fire.position.set(0.5, 0.35, 1.6);
  box(fire, 0, 0, 0, 1.3, 0.32, 1.3, "#57534e", cylgeo); // 石圍爐
  box(fire, 0, 0.65, 0, 0.95, 1.15, 0.95, "#f97316", conegeo); // 營火外焰
  box(fire, 0, 0.85, 0, 0.55, 0.85, 0.55, "#fde047", conegeo); // 營火內焰
  root.add(fire);
  anim.fire = fire;

  // 5 名島上原住民人物（彩衣飾羽）於聚落廣場與岸邊走動
  const villagerColors = ["#16a34a", "#eab308", "#0284c7", "#ea580c", "#14b8a6"];
  for (let v = 0; v < 5; v++) {
    const ang = (v / 5) * Math.PI * 2;
    const vx = Math.cos(ang) * 3.6, vz = Math.sin(ang) * 3.6;
    const villager = new THREE.Group();
    box(villager, 0, 0.62, 0, 0.5, 0.95, 0.4, villagerColors[v]); // 部落彩衣
    box(villager, 0, 1.32, 0, 0.4, 0.4, 0.4, "#b07d52"); // 頭部
    box(villager, 0, 1.62, 0, 0.35, 0.25, 0.35, "#facc15"); // 羽飾頭環
    villager.position.set(vx, 0.18, vz);
    root.add(villager);
    anim.walkers.push({ mesh: villager, cx: vx, cz: vz, r: 2.0 + (v % 2) * 0.9, spd: 0.65 + v * 0.08, ph: ang });
  }

  // 2 艘原住民原木獨木舟：平時停泊岸邊（原住民大多待在陸地上），發現海上物資或路過船隻才下水搶奪並逃回岸上
  const shoreRx = (isl.radiusX ?? 22) * 0.92;
  const shoreRz = (isl.radiusZ ?? 20) * 0.92;
  for (let b = 0; b < 2; b++) {
    const ang = b * Math.PI + 0.65;
    const sx = Math.cos(ang) * shoreRx;
    const sz = Math.sin(ang) * shoreRz;
    const canoe = new THREE.Group();
    box(canoe, 0, 0.26, 0, 0.85, 0.42, 3.2, "#9a5b2c"); // 原木舟身
    box(canoe, 0.72, 0.22, 0, 0.2, 0.18, 2.4, "#c2854b"); // 舷外浮木
    box(canoe, 0, 0.72, 0.2, 0.42, 0.55, 0.35, "#eab308"); // 划舟住民
    canoe.position.set(sx, 0.14, sz);
    canoe.rotation.y = Math.atan2(sx, sz);
    root.add(canoe);
    anim.boats.push({
      mesh: canoe, role: "canoe", state: "shore",
      shoreX: sx, shoreZ: sz, tx: sx, tz: sz,
      targetDrop: null, targetShip: null, carryLoot: false, nextLaunchAt: 0,
    });
  }

  root.userData.anim = anim;
  return root;
}

function syncSmallIslandInhabitantVisuals(isl) {
  if (!isl) return;
  const want = isl.inhabitant === "pirate" || isl.inhabitant === "indigenous" ? isl.inhabitant : null;
  if (isl.inhabitantGroup && isl.inhabitantGroup.userData.inhabitantType === want) return;
  if (isl.inhabitantGroup) {
    scene.remove(isl.inhabitantGroup);
    isl.inhabitantGroup = null;
  }
  if (want === "pirate") {
    isl.inhabitantGroup = buildPirateIslandVisuals(isl);
    scene.add(isl.inhabitantGroup);
  } else if (want === "indigenous") {
    isl.inhabitantGroup = buildIndigenousIslandVisuals(isl);
    scene.add(isl.inhabitantGroup);
  }
}

function animateSmallIslandInhabitants(t) {
  for (let i = 0; i < resourceIslands.length; i++) {
    const grp = resourceIslands[i].inhabitantGroup;
    const anim = grp?.userData?.anim;
    if (!anim) continue;
    for (let w = 0; w < anim.walkers.length; w++) {
      const wk = anim.walkers[w];
      const a = t * wk.spd + wk.ph;
      const nx = wk.cx + Math.cos(a) * wk.r;
      const nz = wk.cz + Math.sin(a * 0.85) * wk.r;
      wk.mesh.rotation.y = Math.atan2(nx - wk.mesh.position.x, nz - wk.mesh.position.z);
      wk.mesh.position.set(nx, 0.18 + Math.abs(Math.sin(t * 5.2 + w)) * 0.12, nz);
    }
    for (let b = 0; b < anim.boats.length; b++) {
      const bt = anim.boats[b];
      if (bt.role === "canoe") {
        if (bt.state === "shore") {
          bt.mesh.position.set(bt.shoreX, 0.14 + Math.sin(t * 1.4 + b) * 0.03, bt.shoreZ);
        }
        continue;
      }
      const a = t * bt.spd + bt.ph;
      const coveDip = 0.82 + 0.18 * Math.sin(t * 0.35 + b * 2.1);
      const bx = Math.cos(a) * bt.rx * coveDip;
      const bz = Math.sin(a) * bt.rz * coveDip;
      const dx = -Math.sin(a) * bt.rx;
      const dz = Math.cos(a) * bt.rz;
      bt.mesh.position.set(bx, 0.1 + Math.sin(t * 2.4 + b) * 0.08, bz);
      bt.mesh.rotation.y = Math.atan2(dx, dz);
    }
    if (anim.flag) {
      anim.flag.rotation.y = Math.sin(t * 3.1 + i) * 0.25;
    }
    if (anim.fire) {
      const s = 0.88 + Math.sin(t * 9.5 + i) * 0.14;
      anim.fire.scale.set(1, s, 1);
    }
  }
}

function updateSmallIslandInhabitantActions(dt) {
  if (resetting || !dt) return;
  if (pirateBribedByPlayer && time >= pirateBribeUntil && !resourceIslands.some((r) => r.bribed && time < (r.bribeUntil ?? 0))) {
    pirateBribedByPlayer = false;
  }
  for (let i = 0; i < resourceIslands.length; i++) {
    const isl = resourceIslands[i];
    if (isl.inhabitant === "pirate" && isl.bribed && time >= (isl.bribeUntil ?? 0)) {
      isl.bribed = false;
      isl.bribeUntil = 0;
      if (isl.controller === "ally") isl.controller = "pirate";
      updateSmallIslandLabel(isl);
      logBattle(`海盜協議到期：${isl.name} 的停火交易已屆滿，海盜快艇恢復攔截我方船艦，如需安全航道請重新交易！`, "warn", isl);
      notify(`${isl.name} 海盜收買協議已到期，需重新交易！`);
    }
    const anim = isl.inhabitantGroup?.userData?.anim;
    if (!anim) continue;

    // 1. 海盜巡邏快艇實際開火攔截（收買有效期間不打我軍，到期後恢復攔截）
    if (isl.inhabitant === "pirate" && anim.boats?.length) {
      if (time >= (isl._nextPirateShot ?? 0)) {
        const bribedForPlayer = isPirateBribeActive(isl);
        let fired = false;
        for (let b = 0; b < anim.boats.length && !fired; b++) {
          const bt = anim.boats[b].mesh;
          const bx = isl.x + bt.position.x;
          const bz = isl.z + bt.position.z;
          const candEnemy = queryCombatGrid(enemyGrid, bx, bz, 26).filter((u) => !u.dead && !u.disabled && !playerAllied(cities[u.guardCity]));
          const candFriend = bribedForPlayer ? [] : queryCombatGrid(friendlyGrid, bx, bz, 26).filter((u) => !u.dead && !u.disabled);
          const target = candEnemy[0] ?? candFriend[0];
          if (target) {
            const from = new THREE.Vector3(bx, 1.3, bz);
            const to = new THREE.Vector3(target.x, specs[target.type]?.domain === "air" ? 8 : 0.8, target.z);
            const dmg = 9;
            projectile(from, to, "#fb923c", () => {
              if (!target.dead) {
                target.hp = Math.max(0, target.hp - dmg);
                if (target.hp <= 0) destroyCombatUnit(target);
              }
            }, "ship");
            isl._nextPirateShot = time + 1.8;
            fired = true;
          }
        }
      }
    }

    // 2. 原住民平時居陸地；發現海上物資或路過船隻時才划獨木舟下水搶物資並高速逃回岸邊
    if (isl.inhabitant === "indigenous" && anim.boats?.length) {
      const searchR = Math.max(isl.radiusX ?? 22, isl.radiusZ ?? 20) + 34;
      for (let b = 0; b < anim.boats.length; b++) {
        const bt = anim.boats[b];
        if (bt.role !== "canoe") continue;
        if (bt.state === "shore" && time >= (bt.nextLaunchAt ?? 0)) {
          const drop = salvageDrops.find((d) => !d.claimed && d.terrain === "sea" &&
            Math.hypot(d.x - isl.x, d.z - isl.z) <= searchR);
          if (drop) {
            bt.state = "raid";
            bt.targetDrop = drop;
            bt.targetShip = null;
            bt.tx = drop.x - isl.x;
            bt.tz = drop.z - isl.z;
            bt.carryLoot = false;
          } else if (isl.controller !== "player" || (isl.loyalty ?? 68) < 60) {
            const ships = [
              ...queryCombatGrid(friendlyGrid, isl.x, isl.z, searchR),
              ...queryCombatGrid(enemyGrid, isl.x, isl.z, searchR),
            ].filter((u) => !u.dead && !u.disabled && specs[u.type]?.domain === "sea");
            const prey = ships.find((u) => ["supplyship", "troopship", "landing", "tanker"].includes(u.type)) ?? ships[0];
            if (prey) {
              bt.state = "raid";
              bt.targetDrop = null;
              bt.targetShip = prey;
              bt.tx = prey.x - isl.x;
              bt.tz = prey.z - isl.z;
              bt.carryLoot = false;
            }
          }
        } else if (bt.state === "raid") {
          if (bt.targetShip && !bt.targetShip.dead) {
            bt.tx = bt.targetShip.x - isl.x;
            bt.tz = bt.targetShip.z - isl.z;
          } else if (bt.targetDrop && !bt.targetDrop.claimed) {
            bt.tx = bt.targetDrop.x - isl.x;
            bt.tz = bt.targetDrop.z - isl.z;
          } else {
            bt.state = "flee";
          }
          const dx = bt.tx - bt.mesh.position.x;
          const dz = bt.tz - bt.mesh.position.z;
          const dist = Math.hypot(dx, dz);
          const spd = 11.5 * dt;
          if (dist <= Math.max(3.5, spd)) {
            if (bt.targetDrop && !bt.targetDrop.claimed) {
              discardSalvageDrop(salvageDrops.indexOf(bt.targetDrop));
              bt.carryLoot = true;
              if (isl.controller === "player" && (isl.loyalty ?? 68) >= 65) {
                money += 80;
                supplyStock = Math.min(3000, supplyStock + 45);
                logBattle(`原住民打撈：${isl.name} 原住民划獨木舟下水搶收海上物資送回我方（+$80、補給 +45）！`, "ally", isl);
              } else {
                logBattle(`原住民搶物資：${isl.name} 原住民划獨木舟下水搶走海上漂浮物資並逃回島上！`, "warn", isl);
              }
            } else if (bt.targetShip && !bt.targetShip.dead) {
              bt.carryLoot = true;
              if (!bt.targetShip.enemy) {
                supplyStock = Math.max(0, supplyStock - 35);
                money = Math.max(0, money - 40);
                logBattle(`原住民劫掠逃逸：${isl.name} 原住民下水趁隙搶走我方船艦物資（-$40、補給 -35）後迅速逃回岸上！`, "warn", isl);
              }
            }
            bt.targetDrop = null;
            bt.targetShip = null;
            bt.state = "flee";
          } else {
            bt.mesh.position.x += (dx / dist) * spd;
            bt.mesh.position.z += (dz / dist) * spd;
            bt.mesh.position.y = 0.12 + Math.sin(time * 4 + b) * 0.05;
            bt.mesh.rotation.y = Math.atan2(dx, dz);
          }
        } else if (bt.state === "flee") {
          const dx = bt.shoreX - bt.mesh.position.x;
          const dz = bt.shoreZ - bt.mesh.position.z;
          const dist = Math.hypot(dx, dz);
          const fleeSpd = 15.0 * dt;
          if (dist <= Math.max(1.2, fleeSpd)) {
            bt.mesh.position.set(bt.shoreX, 0.14, bt.shoreZ);
            bt.state = "shore";
            bt.carryLoot = false;
            bt.nextLaunchAt = time + 18;
          } else {
            bt.mesh.position.x += (dx / dist) * fleeSpd;
            bt.mesh.position.z += (dz / dist) * fleeSpd;
            bt.mesh.position.y = 0.12 + Math.sin(time * 5 + b) * 0.05;
            bt.mesh.rotation.y = Math.atan2(dx, dz);
          }
        }
      }
    }
  }
}

function updateSmallIslandLabel(isl) {
  if (!isl) return;
  syncSmallIslandInhabitantVisuals(isl);
  if (!isl.label) return;
  const bribeRem = isl.inhabitant === "pirate" && isPirateBribeActive(isl)
    ? Math.max(0, Math.ceil(Math.max(pirateBribeUntil, isl.bribeUntil ?? 0) - time)) : 0;
  const roleTxt = isl.inhabitant === "pirate" ? (bribeRem > 0 ? `🏴‍☠️ 海盜據點(已收買·剩${bribeRem}s)` : "🏴‍☠️ 海盜據點")
    : isl.inhabitant === "indigenous" ? `🏕 原住民聚落(民心${Math.round(isl.loyalty ?? 68)})`
    : "空資源島";
  const localOwner = isl.controller === "enemy" ? aiIslandOwner(isl) : null;
  const ctrlTxt = isl.controller === "player" ? "我軍控制"
    : isl.controller === "ally" ? "盟軍共享"
    : isl.controller === "pirate" ? "海盜盤據"
    : isl.controller === "enemy" ? localOwner?.name ?? "敵軍控制"
    : "中立可佔領";
  isl.label.textContent = `${isl.name} · ${roleTxt} · ${ctrlTxt} +$${isl.bonusIncome}`;
}
function rollSmallIslandInhabitants() {
  const pool = ["empty", "pirate", "indigenous"];
  for (let i = 0; i < resourceIslands.length; i++) {
    const isl = resourceIslands[i];
    const kind = isl.fixedInhabitant ?? (isl.harborOutpost ? "empty" : i === 0 ? "pirate" : i === 1 ? "indigenous"
      : pool[Math.floor(Math.random() * pool.length)]);
    isl.inhabitant = kind;
    isl.controller = kind === "pirate" ? "pirate" : "neutral";
    isl.aiControllerIndex = undefined;
    isl.contested = false;
    isl.recontestAt = undefined;
    isl.garrisonSupply = undefined;
    isl.pirateShoreHp = worldCampaign && kind === "pirate" ? PIRATE_SHORE_HP : undefined;
    isl.specialCache = isl.id === "ruins" ? 80 : isl.id === "pirate" ? 45 : undefined;
    isl.loyalty = kind === "indigenous" ? 68 : undefined;
    updateSmallIslandLabel(isl);
  }
}
rollSmallIslandInhabitants();

let seed = 29;
function rand() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
for (let i = 0; i < 3400; i++) {
  const x = rand() * (mapBounds.maxX - mapBounds.minX) + mapBounds.minX,
    z = rand() * (mapBounds.maxZ - mapBounds.minZ) + mapBounds.minZ;
  if (!land(x, z) || (worldCampaign ? Math.hypot(x - startingBase.x, z - startingBase.z) < 48 : Math.abs(z) < 8 || (x < -155 && z > 35))) continue;
  const tree = new THREE.Group();
  tree.userData.vegetation = true;
  const scTree = 0.8 + rand() * 0.45;
  const isTundra = z < -340;
  const isRedrock = x < -420 && !isTundra;
  box(tree, 0, 0.55, 0, 0.24, 1.3, 0.24, "#594e3f");
  if (i % 2 === 0 || isTundra) {
    box(tree, 0, 1.6, 0, 1.15, 1.9, 1.15, isTundra ? "#2d4843" : isRedrock ? "#48583c" : "#334d3e", conegeo);
    box(tree, 0, 2.45, 0, 0.85, 1.5, 0.85, isTundra ? "#b6c9cd" : isRedrock ? "#5d6b47" : "#42634c", conegeo);
  } else {
    box(tree, 0, 1.45, 0, 1.25, 1.2, 1.2, isRedrock ? "#55613e" : "#3f5b43", spheregeo);
    box(tree, 0.28, 1.95, -0.15, 0.88, 0.95, 0.88, isRedrock ? "#6d7448" : "#51704d", spheregeo);
  }
  tree.position.set(x, 0, z);
  tree.rotation.y = rand() * Math.PI * 2;
  tree.scale.set(scTree, scTree * (0.9 + rand() * 0.25), scTree);
  terrain.add(tree);
}
// Instanced natural rock outcrops & highland crags (auto-batched into 2 draw calls)
for (let i = 0; i < 620; i++) {
  const x = rand() * (mapBounds.maxX - mapBounds.minX) + mapBounds.minX,
    z = rand() * (mapBounds.maxZ - mapBounds.minZ) + mapBounds.minZ;
  if (!land(x, z) || Math.abs(z) < 12 || (x < -150 && z > 30)) continue;
  const rock = new THREE.Group();
  rock.userData.vegetation = true;
  const rockCol = z < -340 ? "#7a858a" : x < -420 ? "#856750" : "#6c7066";
  const sx = 0.75 + rand() * 1.15, sy = 0.42 + rand() * 0.65, sz = 0.75 + rand() * 1.15;
  box(rock, 0, sy * 0.4, 0, sx, sy, sz, rockCol, rockGeo);
  if (i % 3 === 0) box(rock, sx * 0.45, sy * 0.25, sz * 0.2, sx * 0.58, sy * 0.55, sz * 0.58, rockCol, rockGeo);
  rock.position.set(x, 0, z);
  rock.rotation.y = rand() * Math.PI * 2;
  terrain.add(rock);
}
// Sculpted multi-biome islands, surf rings & instanced natural outcrops above.
const scenicGroup = new THREE.Group();
for (let ii = 0; ii < islands.length; ii++) {
  const isl = islands[ii];
  if (isl.resourceIsland) continue;
  const ang = (ii * 2.17) % (Math.PI * 2);
  const rf = islandRadiusFactor(isl, ang);
  const lx = isl.x + Math.cos(ang) * isl.radiusX * rf * 0.88;
  const lz = isl.z + Math.sin(ang) * isl.radiusZ * rf * 0.88;
  if (land(lx, lz)) {
    box(scenicGroup, lx, 1.4, lz, 1.35, 2.8, 1.35, "#f1f5f9", cylgeo);
    box(scenicGroup, lx, 2.9, lz, 1.15, 0.95, 1.15, "#dc2626", cylgeo);
    box(scenicGroup, lx, 3.9, lz, 1.0, 1.0, 1.0, "#f8fafc", cylgeo);
    box(scenicGroup, lx, 4.75, lz, 1.1, 0.7, 1.1, "#fef08a", spheregeo);
    box(scenicGroup, lx, 5.25, lz, 1.25, 0.45, 1.25, "#b91c1c", conegeo);
  }
  const sx = isl.x + Math.cos(ang + 0.6) * isl.radiusX * (rf + 0.14);
  const sz = isl.z + Math.sin(ang + 0.6) * isl.radiusZ * (rf + 0.14);
  if (!land(sx, sz)) {
    box(scenicGroup, sx, 0.55, sz, 3.2, 2.2, 2.8, "#57656b", rockGeo);
    box(scenicGroup, sx + 2.1, 0.15, sz - 1.4, 2.0, 1.1, 1.8, "#6c7a7e", rockGeo);
  }
}
const optimizedScenic = optimizeStatic(scenicGroup);
optimizedScenic.traverse((o) => { o.castShadow = false; });
scene.add(optimizedScenic);

const legacyCityRoster = [
  { name: "灰石鎮", nation: "赤岩聯邦", x: -140, z: 65, hp: 180, reward: 15 },
  { name: "橡木驛", nation: "赤岩聯邦", x: -115, z: 28, hp: 260, reward: 18 },
  { name: "紅河鎮", nation: "赤岩聯邦", x: -150, z: -8, hp: 320, reward: 20 },
  { name: "赤岩城", nation: "赤岩聯邦", x: -85, z: 65, hp: 420, reward: 25 },
  { name: "北嶺要塞", nation: "赤岩聯邦", x: -90, z: -60, hp: 550, reward: 28 },
  { name: "赤岩首府", nation: "赤岩聯邦", x: -40, z: 15, hp: 650, reward: 32 },
  { name: "松嶺鎮", nation: "北境同盟", x: -30, z: -85, hp: 400, reward: 24 },
  { name: "寒川城", nation: "北境同盟", x: 20, z: -100, hp: 550, reward: 28 },
  { name: "雪松堡", nation: "北境同盟", x: 55, z: -45, hp: 650, reward: 30 },
  { name: "北境首都", nation: "北境同盟", x: 80, z: -95, hp: 800, reward: 40 },
  { name: "麥原鎮", nation: "金原公國", x: -40, z: 100, hp: 450, reward: 25 },
  { name: "金穗城", nation: "金原公國", x: 30, z: 65, hp: 600, reward: 30 },
  { name: "南河港", nation: "金原公國", x: 60, z: 120, hp: 700, reward: 35 },
  { name: "金原首都", nation: "金原公國", x: 105, z: 55, hp: 850, reward: 42 },
  { name: "潮汐港", nation: "蒼海共和國", x: 175, z: 5, hp: 650, reward: 35 },
  { name: "霧灣城", nation: "蒼海共和國", x: 155, z: -65, hp: 800, reward: 40 },
  { name: "海峽堡", nation: "蒼海共和國", x: 280, z: -10, hp: 900, reward: 45 },
  {
    name: "蒼海首都",
    nation: "蒼海共和國",
    x: 295,
    z: 65,
    hp: 1100,
    reward: 55,
  },
  { name: "望潮堡", nation: "北境同盟", x: -440, z: -190, hp: 980, reward: 49 },
  { name: "白沙港", nation: "金原公國", x: 125, z: 185, hp: 1020, reward: 51 },
  { name: "鐵崖城", nation: "赤岩聯邦", x: 600, z: -240, hp: 1240, reward: 58 },
  { name: "霜原首府", nation: "北境同盟", x: 745, z: -310, hp: 1620, reward: 72 },
  { name: "東眺海軍港", nation: "蒼海共和國", x: 850, z: -200, hp: 1450, reward: 65 },
  { name: "金谷首府", nation: "金原公國", x: 700, z: -70, hp: 1560, reward: 70 },
  { name: "極光堡", nation: "北境同盟", x: -390, z: -385, hp: 1210, reward: 58 },
  { name: "冰風軍港", nation: "蒼海共和國", x: -328, z: -335, hp: 1370, reward: 63 },
  { name: "西岬首府", nation: "赤岩聯邦", x: -520, z: 170, hp: 1550, reward: 69 },
  { name: "珊瑚灣港", nation: "金原公國", x: 480, z: 300, hp: 1350, reward: 62 },
  { name: "玄石港", nation: "赤岩聯邦", x: -535, z: -82, hp: 1420, reward: 65 },
  { name: "白杉首府", nation: "北境同盟", x: 130, z: -425, hp: 1640, reward: 73 },
  { name: "北辰軍港", nation: "蒼海共和國", x: 229, z: -382, hp: 1510, reward: 67 },
  { name: "琥珀首府", nation: "金原公國", x: 830, z: 310, hp: 1680, reward: 74 },
  { name: "銀礁軍港", nation: "蒼海共和國", x: 388, z: -458, hp: 1520, reward: 71 },
  { name: "銀嶺首府", nation: "北境同盟", x: 512, z: -430, hp: 1800, reward: 80 },
  { name: "東原首府", nation: "赤岩聯邦", x: 585, z: -120, hp: 1740, reward: 78 },
  { name: "琥珀海港", nation: "金原公國", x: 915, z: 326, hp: 1510, reward: 70 },
  { name: "灰燼前哨", nation: "赤岩聯邦", x: -1040, z: -190, hp: 1420, reward: 65 },
  { name: "西隘城", nation: "赤岩聯邦", x: -965, z: -125, hp: 1560, reward: 70 },
  { name: "黑岩港", nation: "赤岩聯邦", x: -900, z: -185, hp: 1500, reward: 68 },
  { name: "暮谷堡", nation: "赤岩聯邦", x: -1040, z: 455, hp: 1480, reward: 66 },
  { name: "西原城", nation: "赤岩聯邦", x: -970, z: 510, hp: 1640, reward: 72 },
  { name: "燼海首府", nation: "赤岩聯邦", x: -925, z: 555, hp: 1860, reward: 82 },
  { name: "霜月鎮", nation: "北境同盟", x: -520, z: 800, hp: 1380, reward: 62 },
  { name: "冰脊堡", nation: "北境同盟", x: -470, z: 840, hp: 1570, reward: 70 },
  { name: "雪原首府", nation: "北境同盟", x: -420, z: 790, hp: 1880, reward: 84 },
  { name: "極北哨城", nation: "北境同盟", x: 30, z: -835, hp: 1440, reward: 65 },
  { name: "長夜港", nation: "北境同盟", x: 80, z: -780, hp: 1600, reward: 72 },
  { name: "曙光首府", nation: "北境同盟", x: 130, z: -850, hp: 1920, reward: 86 },
  { name: "金砂港", nation: "金原公國", x: 450, z: -850, hp: 1460, reward: 66 },
  { name: "豐原城", nation: "金原公國", x: 520, z: -790, hp: 1650, reward: 74 },
  { name: "金穗首府", nation: "金原公國", x: 585, z: -840, hp: 1940, reward: 88 },
  { name: "東陲堡", nation: "金原公國", x: 1240, z: -215, hp: 1510, reward: 68 },
  { name: "琥珀灣城", nation: "金原公國", x: 1320, z: -140, hp: 1710, reward: 76 },
  { name: "東原新都", nation: "金原公國", x: 1400, z: -195, hp: 1980, reward: 90 },
  { name: "南潮港", nation: "蒼海共和國", x: 1250, z: 430, hp: 1500, reward: 68 },
  { name: "珊瑚城", nation: "蒼海共和國", x: 1330, z: 490, hp: 1740, reward: 78 },
  { name: "南海首府", nation: "蒼海共和國", x: 1410, z: 450, hp: 2020, reward: 92 },
  { name: "遠洋前哨", nation: "蒼海共和國", x: 790, z: 860, hp: 1540, reward: 70 },
  { name: "白浪港", nation: "蒼海共和國", x: 850, z: 910, hp: 1780, reward: 80 },
  { name: "蒼穹海港", nation: "蒼海共和國", x: 910, z: 850, hp: 2060, reward: 94 },
  { name: "熔岩要塞", nation: "赤岩聯邦", x: -1720, z: -530, hp: 1780, reward: 80 },
  { name: "赤崖港", nation: "赤岩聯邦", x: -1610, z: -420, hp: 1920, reward: 86 },
  { name: "西極首府", nation: "赤岩聯邦", x: -1500, z: -510, hp: 2180, reward: 98 },
  { name: "斷崖軍港", nation: "赤岩聯邦", x: -1660, z: 950, hp: 1860, reward: 84 },
  { name: "南熔首府", nation: "赤岩聯邦", x: -1495, z: 1010, hp: 2140, reward: 96 },
  { name: "寒星哨城", nation: "北境同盟", x: -760, z: -1275, hp: 1820, reward: 82 },
  { name: "永冬港", nation: "北境同盟", x: -635, z: -1180, hp: 1960, reward: 88 },
  { name: "極北首府", nation: "北境同盟", x: -510, z: -1265, hp: 2220, reward: 100 },
  { name: "霜鋒堡", nation: "北境同盟", x: 1065, z: -1195, hp: 1850, reward: 84 },
  { name: "冰峽軍港", nation: "北境同盟", x: 1185, z: -1100, hp: 1990, reward: 90 },
  { name: "雪冠首府", nation: "北境同盟", x: 1305, z: -1185, hp: 2240, reward: 102 },
  { name: "旭日哨城", nation: "金原公國", x: 1840, z: -525, hp: 1880, reward: 85 },
  { name: "金港灣", nation: "金原公國", x: 1965, z: -415, hp: 2020, reward: 92 },
  { name: "極東首府", nation: "金原公國", x: 2085, z: -505, hp: 2280, reward: 104 },
  { name: "豐收堡", nation: "金原公國", x: 1825, z: 880, hp: 1900, reward: 86 },
  { name: "琥珀外港", nation: "金原公國", x: 1945, z: 985, hp: 2060, reward: 94 },
  { name: "南原首府", nation: "金原公國", x: 2060, z: 895, hp: 2320, reward: 106 },
  { name: "潮音哨城", nation: "蒼海共和國", x: -15, z: 1255, hp: 1840, reward: 84 },
  { name: "深藍軍港", nation: "蒼海共和國", x: 95, z: 1345, hp: 1980, reward: 90 },
  { name: "海角要塞", nation: "蒼海共和國", x: 205, z: 1215, hp: 2120, reward: 96 },
  { name: "遠南首府", nation: "蒼海共和國", x: 305, z: 1305, hp: 2360, reward: 108 },
  { name: "碧波港", nation: "蒼海共和國", x: 1200, z: 1355, hp: 1960, reward: 88 },
  { name: "群礁堡", nation: "蒼海共和國", x: 1325, z: 1255, hp: 2140, reward: 96 },
  { name: "蒼洋新都", nation: "蒼海共和國", x: 1445, z: 1335, hp: 2420, reward: 112 },
];
const cities = worldCampaign ? placeWorldCities(legacyCityRoster, islands) : legacyCityRoster;
// 固定在開局的地圖分區；易主、復國和新興勢力不會把城市移出佔領進度。
const campaignCityRegions = cities.map((city) => city.nation);
const campaignRegionLabels = new Map([["赤岩聯邦", "赤岩"], ["北境同盟", "北境"],
  ["金原公國", "金原"], ["蒼海共和國", "蒼海"]]);
const legacyCityCount = 18;
const watchtideIndex = 18;
// 每城保有一座專屬岸邊據點。港口由固定地圖重建，不占建築／駐軍名額與存檔容量。
const mappedHarbors = [ferryDock, ...resourceIslands.map((island) => island.landingPosition)].filter(Boolean);
function separatedHarbor(berth, gap) {
  return !mappedHarbors.some((other) =>
    Math.hypot(berth.x - other.x, berth.z - other.z) < gap ||
    Math.hypot(berth.inland.x - other.inland.x, berth.inland.z - other.inland.z) < gap);
}
function legacySideBerth(city, available) {
  const island = city._island;
  if (!island) return null;
  let best = null, score = Infinity;
  // 只有原南岸無位置時才檢查其他海岸，保留經典地圖原有登陸路線。
  for (let sector = 0; sector < 72; sector++) {
    const angle = sector * Math.PI / 36;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const factor = islandRadiusFactor(island, angle);
    const sx = island.x + dx * island.radiusX * factor, sz = island.z + dz * island.radiusZ * factor;
    let inland;
    for (let depth = 6; depth <= 34; depth += 2) {
      inland = { x: sx - dx * depth, z: sz - dz * depth };
      if (ferryRampClear(inland, island)) break;
      inland = null;
    }
    if (!inland || cityIsland(inland) !== island) continue;
    for (let depth = 14; depth <= 52; depth += 3) {
      const berth = { x: sx + dx * depth, z: sz + dz * depth, inland, shoreZ: sz };
      const cost = Math.hypot(sx - city.x, sz - city.z) + depth;
      if (cost >= score) break;
      if (available(berth) && waterRouteClear(berth, berth) && seaHullClear(berth.x, berth.z)) {
        best = berth;
        score = cost;
        break;
      }
    }
  }
  return best;
}
for (const [index, city] of cities.entries()) {
  city.index = index;
  if (!worldCampaign) city._island = cityIsland(city) ?? null;
  const original = southFerryBerth(city, 14);
  let berth;
  for (const gap of [24, 14, 7, 1]) {
    const available = (candidate) => separatedHarbor(candidate, gap) &&
      cityIsland(candidate.inland) === city._island && seaHullClear(candidate.x, candidate.z);
    berth = original && available(original) ? original :
      southFerryBerth(city, 14, available) ?? (!worldCampaign ? legacySideBerth(city, available) : null);
    if (berth) break;
  }
  if (!berth) throw Error(`找不到 ${city.name} 的專屬可航行泊位`);
  city.landingPosition = berth;
  city.navalPosition = berth;
  city.harborOutpost = { id: index, berth, post: berth.inland };
  mappedHarbors.push(berth);
}
// 港口標示僅用三個批次，既不碰撞也不阻礙卸載。
const harborMarker = new THREE.Object3D();
for (const [part, color] of [["platform", "#718896"], ["tower", "#25475a"], ["beacon", "#74e0ff"]]) {
  const batch = new THREE.InstancedMesh(boxgeo, mat(color), cities.length);
  batch.name = `城市港口據點：${part}`;
  for (const city of cities) {
    const { post, berth } = city.harborOutpost;
    const [x, z] = part === "beacon" ? [berth.x, berth.z] : [post.x, post.z];
    harborMarker.position.set(x, part === "tower" ? 1.65 : 0.32, z);
    if (part === "platform") harborMarker.scale.set(5.2, 0.5, 4.4);
    else if (part === "tower") harborMarker.scale.set(2.2, 2.2, 1.8);
    else harborMarker.scale.set(1.5, 0.8, 1.5);
    harborMarker.updateMatrix();
    batch.setMatrixAt(city.index, harborMarker.matrix);
  }
  batch.instanceMatrix.needsUpdate = true;
  batch.computeBoundingSphere();
  // 保留實例矩陣；其餘地景的通用批次合併僅處理單一矩陣。
  scene.add(batch);
}
const base = { ...startingBase };
let nextAllianceCheck = 45;
let nextWorldAllianceFoundingAt = 45;
let nextRivalCheck = 20;
const cityEconomyInterval = 12;
let nextCityEconomy = cityEconomyInterval;
const rivalMissions = new Map();
const maxRivalFronts = 4;
let nextGarrisonCheck = 0;
let autoGarrison = gameStorage.getItem("warclash-auto-garrison") !== "0";
function cityIsland(point) {
  if (!point) return undefined;
  if (point._island !== undefined) return point._island ?? undefined;
  if (worldCampaign) return worldIslandAt(point.x, point.z);
  for (let i = 0; i < islands.length; i++) {
    const island = islands[i];
    if (point.x <= island.minX || point.x >= island.maxX ||
        point.z <= island.minZ || point.z >= island.maxZ) continue;
    const nx = (point.x - island.x) * island.invRX;
    const nz = (point.z - island.z) * island.invRZ;
    if (nx * nx + nz * nz < 1) {
      if (point.buildingLots) point._island = island;
      return island;
    }
  }
  if (point.buildingLots) point._island = null;
  return undefined;
}
function groundCanMove(unit, x, z) {
  const shoreGap = (island, px, pz) =>
    Math.hypot((px - island.x) / island.radiusX, (pz - island.z) / island.radiusZ);
  const island = cityIsland(unit);
  if (worldCampaign) {
    if (island) return worldContains(island, x, z) || onPontoonBridge(x, z);
    return !!cityIsland({ x, z }) || onPontoonBridge(x, z);
  }
  if (island) return shoreGap(island, x, z) < 1;
  // A legacy save or a landing can leave a unit just outside the coast.
  return islands.some((coast) => {
    const start = shoreGap(coast, unit.x, unit.z);
    return (start - 1) * Math.max(coast.radiusX, coast.radiusZ) < 12 &&
      shoreGap(coast, x, z) < start;
  });
}
function observeProgress(unit, goal, distance, seconds = 8) {
  const watch = unit.progressWatch;
  if (!watch || watch.mode !== unit.mode || watch.goal !== goal || distance < watch.distance - 0.75) {
    unit.progressWatch = { mode: unit.mode, goal, distance, time };
    return false;
  }
  if (time - watch.time < seconds) return false;
  unit.progressWatch = null;
  return true;
}
function retreatDestination(unit) {
  const domain = specs[unit.type].domain;
  if (domain === "sea") return navalServiceBerth(unit);
  if (unit.returnHub) {
    const hub = unit.returnHub;
    const stillValid = hub === base ||
      (hub.cityIndex != null && cities[hub.cityIndex]?.owned && !cities[hub.cityIndex]?.uprising && !cities[hub.cityIndex]?.abandoned) ||
      (hub.smallIsland && (hub.smallIsland.controller === "player" || hub.smallIsland.controller === "ally"));
    if (stillValid && (domain !== "land" || cityIsland(hub) === cityIsland(unit))) return hub;
    unit.returnHub = null;
  }
  const chosen = chooseReturnOutpost(unit);
  if (chosen) {
    unit.returnHub = chosen;
    return chosen;
  }
  const island = cityIsland(unit);
  const choices = cities.filter((city) => city.owned && !city.uprising && !city.abandoned &&
    (domain === "air" || (island && cityIsland(city) === island)));
  if (domain === "air" || island === cityIsland(base)) choices.push(base);
  return choices.reduce((best, point) => !best ||
    Math.hypot(unit.x - point.x, unit.z - point.z) < Math.hypot(unit.x - best.x, unit.z - best.z)
    ? point : best, null);
}
function navalServiceBerth(unit) {
  const available = (port) => {
    if (port.type !== "port" || port.hp <= 0) return false;
    const island = portIsland(port);
    return waterRouteClear(port, port) && (island === cityIsland(base) ||
      cities.some((city) => city.owned && !city.uprising && cityIsland(city) === island));
  };
  const previous = unit.serviceBerth;
  const home = cities[unit.originCity];
  if (home?.owned && !home.abandoned && !home.uprising) {
    const shipyard = home.facilities.find(port => port.type === "port" && port.hp > 0 && isCityShipyardSite(home,port));
    if (shipyard) {
      if (previous?.mode === unit.mode && previous.shipyard === shipyard) return previous.point;
      const berth = cityNavalDeploymentPoint(home, unit.type, false);
      if (berth) {
        const point = { ...berth, cityIndex: home.index };
        unit.serviceBerth = { mode: unit.mode, point, shipyard };
        return point;
      }
    }
  }
  if (previous?.mode === unit.mode &&
      (previous.point === defaultServiceBerth || (buildings.includes(previous.point) && available(previous.point))))
    return previous.point;
  const point = buildings.filter(available).reduce((nearest, port) =>
    Math.hypot(unit.x - port.x, unit.z - port.z) < Math.hypot(unit.x - nearest.x, unit.z - nearest.z)
      ? port : nearest, defaultServiceBerth);
  unit.serviceBerth = { mode: unit.mode, point };
  return point;
}
function finishRetreat(unit) {
  Object.assign(unit, { mode: "idle", target: null, resumeTarget: null, formation: null,
    rally: false, unloaded: false, progressWatch: null, serviceBerth: null });
}
const MAX_SHIP_HULL_RADIUS = 6.2;
function shipHullRadius(type) {
  if (type === "carrier") return MAX_SHIP_HULL_RADIUS;
  if (type === "cruiser" || type === "ssbn") return 4.6;
  if (type === "troopship") return 4.2;
  if (type === "destroyer" || type === "supplyship" || type === "transport" || type === "submarine") return 3.4;
  return 2.2;
}
function isShipNearAssignedStation(unit) {
  if (unit.ferryStage) return true;
  const clearingBerth = unit.rescueBerthExit?.destination;
  if (clearingBerth && Math.hypot(unit.x - clearingBerth.x, unit.z - clearingBerth.z) < 9) return true;
  if (unit.mode === "retreat" || unit.mode === "repair" || unit.mode === "resupply") return true;
  const targetCity = Number.isInteger(unit.target) ? cities[unit.target] : null;
  const station = unit.type === "landing" ? targetCity?.landingPosition : targetCity?.navalPosition;
  if (station && Math.hypot(unit.x - station.x, unit.z - station.z) < 16) return true;
  return false;
}
function isSolidIslandLand(x, z) {
  if (worldCampaign) return worldIslandAt(x, z) !== undefined;
  for (let i = 0; i < islands.length; i++) {
    const island = islands[i];
    if (x <= island.minX || x >= island.maxX || z <= island.minZ || z >= island.maxZ) continue;
    const nx = (x - island.x) * island.invRX;
    const nz = (z - island.z) * island.invRZ;
    const rf = islandRadiusFactor(island, Math.atan2(nz, nx));
    if (nx * nx + nz * nz < rf * rf) return true;
  }
  return false;
}
function seaHullClear(x, z, radius = 4.2) {
  if (isSolidIslandLand(x, z)) return false;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    if (isSolidIslandLand(x + Math.cos(a) * radius, z + Math.sin(a) * radius)) return false;
  }
  return true;
}
function findOpenSeaSpot(x, z, radius = 4.5, ignoreUnit = null, allowed = () => true) {
  const occupied = (px, pz) => units.some((other) => other !== ignoreUnit && !other.dead &&
    specs[other.type]?.domain === "sea" &&
    Math.hypot(other.x - px, other.z - pz) < (radius + shipHullRadius(other.type) + 1.0));
  if (allowed(x, z) && seaHullClear(x, z, radius) && !occupied(x, z)) return { x, z };
  for (let ring = 4; ring <= 44; ring += 4) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const cx = x + Math.cos(a) * ring, cz = z + Math.sin(a) * ring;
      if (allowed(cx, cz) && seaHullClear(cx, cz, radius) && !occupied(cx, cz)) return { x: cx, z: cz };
    }
  }
  if (!seaHullClear(x, z, radius)) {
    let nearest = null, distance = Infinity;
    for (const point of seaWaypoints) {
      const d = Math.hypot(point.x - x, point.z - z);
      if (d < distance && allowed(point.x, point.z) && seaHullClear(point.x, point.z, radius) && !occupied(point.x, point.z)) {
        nearest = point;
        distance = d;
      }
    }
    if (nearest) return { x: nearest.x, z: nearest.z };
  }
  return { x, z };
}
// 舊存檔整艘船擱在陸地時，同時確認移出的落點能接上航道，且不落入無關警戒圈。
function recoverBeachedShip(unit, radius, destination) {
  const hazards = cityAvoidanceWaypoint(unit, unit.x, unit.z, null, destination, [unit]);
  const outsidePatrols = (x, z) => hazards.every(h => Math.hypot(x - h.x, z - h.z) >= h.radius + 2) &&
    waterRouteClear({x, z}, {x, z});
  return findOpenSeaSpot(unit.x, unit.z, radius, unit, outsidePatrols);
}
function pushShipOffLand(unit, dt = 0.05) {
  if (isShipNearAssignedStation(unit)) return;
  const r = shipHullRadius(unit.type);
  if (seaHullClear(unit.x, unit.z, r)) return;
  if (isSolidIslandLand(unit.x, unit.z)) {
    const city = cities[unit.target ?? unit.guardCity];
    const destination = unit.navalRoute?.target ??
      (unit.type === "landing" ? city?.landingPosition : city?.navalPosition) ?? defaultServiceBerth;
    const open = recoverBeachedShip(unit, r, destination);
    unit.x = open.x;
    unit.z = open.z;
    return;
  }
  let pushX = 0, pushZ = 0;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const cx = Math.cos(a), cz = Math.sin(a);
    if (isSolidIslandLand(unit.x + cx * r, unit.z + cz * r)) {
      pushX -= cx;
      pushZ -= cz;
    }
  }
  const len = Math.hypot(pushX, pushZ);
  if (len > 0.001) {
    const step = Math.min(3.5, Math.max(0.8, 14 * dt));
    unit.x += (pushX / len) * step;
    unit.z += (pushZ / len) * step;
  } else {
    const open = findOpenSeaSpot(unit.x, unit.z, r, unit);
    unit.x = open.x;
    unit.z = open.z;
  }
}
const _seaUnitsBuf = [];
let _navalSepAccum = 0;
function resolveNavalSeparation(dt) {
  _navalSepAccum += dt;
  if (_navalSepAccum < 0.08) return;
  const stepDt = _navalSepAccum;
  _navalSepAccum = 0;
  _seaUnitsBuf.length = 0;
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (!u.dead && !u.disabled && specs[u.type]?.domain === "sea") _seaUnitsBuf.push(u);
  }
  const len = _seaUnitsBuf.length;
  for (let i = 0; i < len; i++) {
    const a = _seaUnitsBuf[i];
    const rA = isShipNearAssignedStation(a) ? 1.35 : shipHullRadius(a.type);
    pushShipOffLand(a, stepDt);
    const maxPairDistance = rA + MAX_SHIP_HULL_RADIUS + 1.4;
    const maxPairDistanceSq = maxPairDistance * maxPairDistance;
    for (let j = i + 1; j < len; j++) {
      const b = _seaUnitsBuf[j];
      let dx = b.x - a.x, dz = b.z - a.z;
      const distSq = dx * dx + dz * dz;
      if (distSq >= maxPairDistanceSq) continue;
      const rB = isShipNearAssignedStation(b) ? 1.35 : shipHullRadius(b.type);
      const minDist = rA + rB + 1.4;
      if (distSq >= minDist * minDist) continue;
      let dist = Math.sqrt(distSq);
      if (dist < 0.01) {
        const ang = (i * 1.7 + j * 2.3) % (Math.PI * 2);
        dx = Math.cos(ang); dz = Math.sin(ang); dist = 1;
      }
      const overlap = minDist - dist;
      const push = Math.min(overlap * 0.52, Math.max(0.45, 10 * stepDt));
      const invD = 1 / dist;
      const nx = dx * invD, nz = dz * invD;
      const ax = a.x - nx * push, az = a.z - nz * push;
      const bx = b.x + nx * push, bz = b.z + nz * push;
      if (seaHullClear(ax, az, rA)) { a.x = ax; a.z = az; }
      if (seaHullClear(bx, bz, rB)) { b.x = bx; b.z = bz; }
    }
  }
}
function advanceUnit(unit, dx, dz) {
  const ff = fuelSpeedFactor(unit);
  if (ff < 1) { dx *= ff; dz *= ff; }
  const x = unit.x + dx, z = unit.z + dz;
  const domain = specs[unit.type].domain;
  if (domain === "land" && (!groundCanMove(unit, x, z) ||
      unit.landAvoidance?.hazards.some((hazard) => warningZoneIntersects(unit, {x, z}, hazard)))) return;
  if (domain === "air" && unit.cityAvoidance?.mode === unit.mode && unit.cityAvoidance.target === unit.target &&
      unit.cityAvoidance.hazards.some(h => warningZoneIntersects(unit,{x,z},h))) return;
  if (domain === "sea") {
    const r = isShipNearAssignedStation(unit) ? 1.35 : shipHullRadius(unit.type);
    if (!seaHullClear(x, z, r)) {
      // Slide tangentially along coastline instead of clipping hull into land
      const tx1 = unit.x - dz, tz1 = unit.z + dx;
      const tx2 = unit.x + dz, tz2 = unit.z - dx;
      if (seaHullClear(tx1, tz1, r)) { unit.x = tx1; unit.z = tz1; return; }
      if (seaHullClear(tx2, tz2, r)) { unit.x = tx2; unit.z = tz2; return; }
      pushShipOffLand(unit, 0.05);
      return;
    }
  }
  unit.x = x;
  unit.z = z;
  // 拖車在派遣、拖行與回站分支會提前結束這一幀，不會經過一般部隊的模型更新。
  if (unit.type === "recovery") unit.mesh.position.set(x, 0.25, z);
}
function citiesAllied(first, second) {
  return first !== second && first && second && !first.owned && !second.owned &&
    first.allianceId != null && first.allianceId === second.allianceId;
}
function canRecoverUnit(truck, victim) {
  const home = cities[truck.guardCity], origin = cities[victim.guardCity];
  if (truck.enemy !== victim.enemy) return activePlayerAlly(truck.enemy ? home : origin);
  if (!truck.enemy) return true;
  return !!home && !!origin && !home.owned && !origin.owned &&
    (home === origin || citiesAllied(home, origin));
}
function groundTravelWaypoint(unit, island, goal) {
  let plan = unit.groundRoute;
  if (!plan || plan.island !== island || Math.hypot(plan.x - goal.x, plan.z - goal.z) >= 8 ||
      plan.mode !== unit.mode || plan.target !== unit.target || (plan.failed && time > plan.retry)) {
    const route = worldGroundRoute(island, unit, goal);
    const failed = !route.length;
    plan = unit.groundRoute = { island, x: goal.x, z: goal.z, route: route.slice(0, -1), step: 0,
      failed, retry: time + 4, mode: unit.mode, target: unit.target };
  }
  while (plan.route[plan.step] && Math.hypot(unit.x - plan.route[plan.step].x,
    unit.z - plan.route[plan.step].z) < 1.7) plan.step++;
  return plan.route[plan.step] ?? (plan.failed ? { x: unit.x, z: unit.z } : null);
}
const hostileCityClearance = 36;
function warningZoneIntersects(from, to, hazard) {
  const dx = to.x - from.x, dz = to.z - from.z;
  const ox = from.x - hazard.x, oz = from.z - hazard.z;
  const limit = hazard.radius ** 2;
  const projected = ox * dx + oz * dz;
  // 原本在圈內的部隊可以離開，但不能繼續往中心深入。
  if (ox * ox + oz * oz < limit && projected >= 0) return false;
  const fraction = clamp(-projected / (dx * dx + dz * dz || 1), 0, 1);
  return (ox + dx * fraction) ** 2 + (oz + dz * fraction) ** 2 < limit;
}
// 空軍巡航沒有地形障礙；在重疊警戒區之間找完整的安全折線。
function airPatrolBypass(unit, goal, hazards) {
  const inside = (spot, h, pad=0) => (spot.x-h.x)**2 + (spot.z-h.z)**2 < (h.radius+pad)**2;
  if (hazards.some(h => inside(goal, h))) return null;
  const start = { x:unit.x, z:unit.z };
  const legDistance = (hazard) => {
    const dx=goal.x-start.x, dz=goal.z-start.z;
    const t=clamp(((hazard.x-start.x)*dx+(hazard.z-start.z)*dz)/(dx*dx+dz*dz || 1),0,1);
    return Math.hypot(start.x+t*dx-hazard.x,start.z+t*dz-hazard.z)-hazard.radius;
  };
  const points = [start, goal];
  const rings = hazards.map(h => ({h, gap:legDistance(h)})).filter(v => v.gap < 95)
    .sort((a,b) => a.gap-b.gap).slice(0,8);
  for (const {h} of rings) {
    for (let i=0;i<16;i++) {
      const angle=i*Math.PI/8, radius=h.radius+7;
      const spot={x:h.x+Math.cos(angle)*radius,z:h.z+Math.sin(angle)*radius};
      if (!hazards.some(zone => inside(spot,zone,1))) points.push(spot);
    }
  }
  const costs=points.map(() => Infinity), prior=points.map(() => -1), visited=points.map(() => false);
  costs[0]=0;
  while (true) {
    let at=-1;
    for (let i=0;i<points.length;i++)
      if (!visited[i] && costs[i] < (at<0 ? Infinity : costs[at])) at=i;
    if (at<0) return null;
    if (at===1) {
      const route=[];
      for (let i=at;i>0;i=prior[i]) route.unshift(points[i]);
      return route;
    }
    visited[at]=true;
    for (let i=1;i<points.length;i++) {
      if (visited[i]) continue;
      const a=points[at], b=points[i];
      const total=costs[at]+Math.hypot(b.x-a.x,b.z-a.z);
      if (total<costs[i] && !hazards.some(h => warningZoneIntersects(a,b,h))) {
        costs[i]=total;
        prior[i]=at;
      }
    }
  }
}
function portGuardAvoidanceRadius(transport, city, berth) {
  // 只查附近格子的駐守水面部隊，不讓出航船為每個港口掃描世界全軍。
  let radius = 15;
  for (const grid of [enemyGrid, friendlyGrid]) {
    const contacts = queryCombatGrid(grid, berth.x, berth.z, 26, _portGuardAvoidanceContacts);
    for (const guard of contacts) {
      const spec = specs[guard.type];
      if (guard.dead || guard.disabled || guard.mode !== "guard" || unitBorderHome(guard) !== city ||
          spec?.domain !== "sea" || spec.damage <= 0 || spec.antiAir ||
          areUnitsAllied(transport, guard)) continue;
      radius = Math.max(radius, spec.range + Math.hypot(guard.x - berth.x, guard.z - berth.z) + 5);
    }
  }
  return radius;
}
const _portGuardAvoidanceContacts = [];
function cityAvoidanceWaypoint(unit, x, z, refuge = null, routeDestination = null, navalLookahead = null) {
  if (specs[unit.type]?.domain === "land")
    return landAvoidanceWaypoint(unit, x, z, refuge, routeDestination);
  const previous = unit.cityAvoidance;
  if (!navalLookahead && previous && previous.mode === unit.mode && previous.target === unit.target && previous.refuge === refuge &&
      previous.destination === routeDestination &&
      time < previous.until && Math.hypot(x - previous.x, z - previous.z) < 6 &&
      (previous.airRoute || !previous.point || Math.hypot(unit.x - previous.point.x, unit.z - previous.point.z) > 2)) {
    if (previous.airRoute) {
      while (previous.airRoute[previous.step] && Math.hypot(unit.x-previous.airRoute[previous.step].x,
        unit.z-previous.airRoute[previous.step].z) < 1.25) previous.step++;
      return previous.airRoute[previous.step] ?? null;
    }
    return previous.point;
  }

  const dom = specs[unit.type]?.domain ?? "land";
  const island = dom === "land" ? cityIsland(unit) : null;
  const home = cities[unit.guardCity ?? unit.allyHome ?? unit.autonomousHome ?? unit.originCity ?? unit.reserveCity];
  const target = cities[unit.target];
  const goal = { x, z };
  const destination = routeDestination ?? goal;
  const near = (a, b, radius) => !!a && !!b && (a.x - b.x) ** 2 + (a.z - b.z) ** 2 < radius ** 2;
  const avoids = (city) => {
    if (city === target || city === home || city === refuge) return false;
    if (dom === "land" && cityIsland(city) !== island) return false;
    return true;
  };
  const hazards = [];
  const xs = navalLookahead?.map(point => point.x) ?? [];
  const zs = navalLookahead?.map(point => point.z) ?? [];
  const pad = navalLookahead ? 240 : 0;
  const minX = Math.min(unit.x, x, ...xs) - pad, maxX = Math.max(unit.x, x, ...xs) + pad;
  const minZ = Math.min(unit.z, z, ...zs) - pad, maxZ = Math.max(unit.z, z, ...zs) + pad;
  const nearLeg = (point, margin) => point &&
    point.x >= minX - margin && point.x <= maxX + margin &&
    point.z >= minZ - margin && point.z <= maxZ + margin;
  const addHazard = (point, radius) => {
    // 忽略遠離這一段路線的標記，不把整張地圖加入每個單位的迴避計算。
    if (!nearLeg(point, radius * 2 + 20)) return;
    // 正式的駐防點、修理設施或返港位置不能被旁邊重疊的警戒圈封死。
    const room = dom === "air" && target && target !== refuge ? Infinity :
      Math.hypot(destination.x - point.x, destination.z - point.z) - 3;
    if (room < 5) return;
    hazards.push({ x: point.x, z: point.z, radius: Math.min(radius, room) });
  };
  if (dom !== "land" || island) {
    for (const city of cities) {
      if (!avoids(city)) continue;
      const harbor = city.harborOutpost;
      // 港口的正式靠泊與離泊是有效目的，不將同一據點視為無關港口。
      if (near(destination, harbor?.berth, 2.5) || near(destination, harbor?.post, 2.5) ||
          near(destination, city.landingPosition?.inland, 2.5) ||
          near(destination, city.landingPosition, 2.5) || near(destination, city.navalPosition, 2.5)) continue;
      // 艦艇在水上優先避讓港口，既有較靠岸的城市防區也一起納入。
      if (nearLeg(city, (city._defHullCache?.radius ?? 40) * 2 + 46)) {
        addHazard(city, Math.max(cityDefenseRadius(city) + (dom === "sea" ? 12 : dom === "air" ? 10 : 6),
          dom === "land" ? 22 : 28));
      }
      const berth = harbor?.berth ?? (dom === "sea" ? city.navalPosition : null);
      // 裝卸不會讓無關港口安全：同一艘運輸艦去程與返程都用附近水面守軍的實際射程。
      const guardRadius = dom === "sea" && regularSeaFerryTravel(unit) && nearLeg(berth, 180)
        ? portGuardAvoidanceRadius(unit, city, berth) : 15;
      addHazard(dom === "land" ? harbor?.post : berth, dom === "air" ? 13 : guardRadius);
    }
    for (const place of resourceIslands) {
      if (!place.outpost || place === unit.resourceTarget || place === refuge ||
          (dom === "land" && island !== place) || near(destination, place.landingPosition, 4)) continue;
      addHazard(dom === "sea" ? place.landingPosition : place, 18);
    }
    for (const port of buildings) {
      if (port.type !== "port" || port.hp <= 0 || port === routeDestination || port === refuge ||
          (dom === "land" && island !== portIsland(port))) continue;
      addHazard(port, dom === "land" ? 10 : 15);
    }
  }
  const intersects = (from, to, city) => {
    const dx = to.x - from.x, dz = to.z - from.z;
    const ox = from.x - city.x, oz = from.z - city.z;
    const limit = city.radius ** 2;
    const projected = ox * dx + oz * dz;
    if (ox * ox + oz * oz < limit && projected >= 0) return false;
    const fraction = clamp(-projected / (dx * dx + dz * dz || 1), 0, 1);
    return (ox + dx * fraction) ** 2 + (oz + dz * fraction) ** 2 < limit;
  };
  if (navalLookahead) return hazards;
  const blocker = hazards.find((city) => intersects(unit, goal, city));
  if (dom === "air") {
    const airRoute = blocker ? airPatrolBypass(unit, goal, hazards) : null;
    const point = airRoute?.[0] ?? (blocker ? unit : null);
    unit.cityAvoidance = { mode:unit.mode,target:unit.target,refuge,destination:routeDestination,
      x,z,point,hazards,airRoute,step:0,until:time+(blocker ? airRoute ? 5 : 2 : 0.75) };
    return point;
  }
  let point = null;
  if (blocker) {
    let best = Infinity;
    const radius = blocker.radius + 5;
    const ring = Array.from({ length: 12 }, (_, index) => {
      const angle = (index * Math.PI) / 6;
      return { x: blocker.x + radius * Math.cos(angle), z: blocker.z + radius * Math.sin(angle) };
    });
    const validPoint = (pt) => dom === "air" ? true : dom === "sea" ? waterRouteClear(pt, pt) : cityIsland(pt) === island;
    const accessible = ring.map((candidate) => Math.hypot(unit.x - candidate.x, unit.z - candidate.z) > 2 &&
      validPoint(candidate) &&
      (dom !== "sea" || navalDepartureClear(unit, candidate)) &&
      (!worldCampaign || !island || worldLandClear(island, unit, candidate)) &&
      !hazards.some((hazard) => intersects(unit, candidate, hazard)));
    const exits = ring.map((candidate) => !intersects(candidate, goal, blocker));
    for (let i = 0; i < ring.length; i++) {
      if (!accessible[i]) continue;
      for (const direction of [-1, 1]) {
        for (let step = 0; step < ring.length; step++) {
          const index = (i + direction * step + ring.length) % ring.length;
          const candidate = ring[index];
          if (!validPoint(candidate) || hazards.some((hazard) => hazard !== blocker &&
              Math.hypot(candidate.x - hazard.x, candidate.z - hazard.z) < hazard.radius)) break;
          if (!exits[index]) continue;
          const score = Math.hypot(unit.x - ring[i].x, unit.z - ring[i].z) +
            step * radius * Math.PI / 6 + Math.hypot(x - candidate.x, z - candidate.z);
          if (score < best) {
            best = score;
            point = ring[i];
          }
          break;
        }
      }
    }
  }
  const tracked = !blocker || point ? hazards : [];
  if (!point && worldCampaign && island && worldContains(island, x, z))
    point = groundTravelWaypoint(unit, island, goal);
  // 若港灣或山脊太窄，沿原來可通行的航道走，不讓部隊無限卡在警戒圈外。
  unit.cityAvoidance = { mode: unit.mode, target: unit.target, refuge, destination: routeDestination,
    x, z, point, hazards: tracked, navalBlocked: dom === "sea" && !!blocker, until: time + 0.75 };
  return point;
}
function landAvoidanceWaypoint(unit, x, z, refuge = null, routeDestination = null) {
  const previous = unit.landAvoidance;
  const island = cityIsland(unit);
  if (!island) { unit.landAvoidance = null; return null; }
  const goal = { x, z };
  const explicitCity = cities[routeDestination?.index] === routeDestination ? routeDestination :
    cities[routeDestination?.cityIndex];
  const authorized = explicitCity ?? cities[unit.target];
  const home = cities[unit.guardCity ?? unit.allyHome ?? unit.autonomousHome ?? unit.originCity ?? unit.reserveCity];
  const samePoint = (a, b) => !!a && !!b && (a.x - b.x) ** 2 + (a.z - b.z) ** 2 < 2.5 ** 2;
  const isDestination = (point) => !!routeDestination &&
    (routeDestination === point || samePoint(routeDestination, point));
  if (previous?.island === island && previous.mode === unit.mode && previous.target === unit.target &&
      previous.refuge === refuge && previous.destination === routeDestination &&
      Math.hypot(previous.x - x, previous.z - z) < 3 && time < previous.until) {
    while (previous.route[previous.step] && samePoint(unit, previous.route[previous.step])) previous.step++;
    return previous.route[previous.step] ?? (previous.blocked ? unit : null);
  }

  const hazards = [];
  const add = (place, radius, kind) => {
    if (!place || place === refuge || isDestination(place)) return;
    // 較大的備用邊界只能避得更遠，不把終點位置拿來縮小無關的警戒範圍。
    if (place.x < Math.min(unit.x, x) - radius - 100 || place.x > Math.max(unit.x, x) + radius + 100 ||
        place.z < Math.min(unit.z, z) - radius - 100 || place.z > Math.max(unit.z, z) + radius + 100) return;
    hazards.push({ x:place.x, z:place.z, radius, kind });
  };
  for (const city of cities) {
    if (city === authorized || city === home || city === refuge || cityIsland(city) !== island) continue;
    const inbound = city.harborOutpost?.post;
    // 真正的泊位或接岸點可進入歸屬城市，不把一般臨時航點誤當成目的地。
    if (routeDestination && isDestination(inbound)) continue;
    if (Math.hypot(city.x - unit.x, city.z - unit.z) < 120 + Math.hypot(x - unit.x, z - unit.z)) {
      const radius = cityPatrolScanRadius(city);
      const outpost = city.outpost || city.aiOutpost;
      add(city, outpost ? Math.max(22, radius) : radius, outpost ? "outpost" : "city");
    }
    add(inbound, 15, "shore");
  }
  for (const place of resourceIslands) {
    if (place.outpost && island === place && place !== unit.resourceTarget && !isDestination(place.landingPosition?.inland))
      add(place, 18, "outpost");
  }
  for (const port of buildings) {
    if (port.type === "port" && port.hp > 0 && portIsland(port) === island && !isDestination(port.landingPosition?.inland))
      add(port, 10, "port");
  }
  const onIsland = cityIsland(goal) === island;
  const safe = (a, b) => !hazards.some((hazard) => warningZoneIntersects(a, b, hazard));
  let route = [], blocked = false;
  if (!safe(unit, goal) || (worldCampaign && onIsland && !worldLandClear(island, unit, goal))) {
    // 先考慮貼警戒邊界的完整多段路，再嘗試陸路網格；沒有安全路才原地等待重算。
    const start = { x: unit.x, z: unit.z };
    const nodes = [start, goal];
    for (const h of hazards) {
      if (!warningZoneIntersects(start, goal, { ...h, radius:h.radius + 28 })) continue;
      for (let i = 0; i < 12; i++) {
        const angle = i * Math.PI / 6;
        const point = { x:h.x + (h.radius + 5) * Math.cos(angle), z:h.z + (h.radius + 5) * Math.sin(angle) };
        if (cityIsland(point) === island && !hazards.some(zone =>
            (point.x - zone.x) ** 2 + (point.z - zone.z) ** 2 < (zone.radius + 1) ** 2))
          nodes.push(point);
      }
      if (nodes.length > 110) break;
    }
    const terrainClear = (a, b) => worldCampaign ? worldLandClear(island, a, b) : cityIsland(b) === island;
    if (onIsland && nodes.length > 2 && !hazards.some(h => (goal.x-h.x)**2 + (goal.z-h.z)**2 < h.radius**2)) {
      const cost = nodes.map(() => Infinity), via = nodes.map(() => -1), done = new Set();
      cost[0] = 0;
      for (let i = 0; i < nodes.length; i++) {
        let at = -1, best = Infinity;
        for (let k = 0; k < nodes.length; k++) {
          if (!done.has(k) && cost[k] < best) { at = k; best = cost[k]; }
        }
        if (at < 0 || at === 1) break;
        done.add(at);
        for (let k = 1; k < nodes.length; k++) {
          if (done.has(k)) continue;
          const next = best + Math.hypot(nodes[at].x - nodes[k].x, nodes[at].z - nodes[k].z);
          if (next >= cost[k] || !safe(nodes[at], nodes[k]) || !terrainClear(nodes[at], nodes[k])) continue;
          cost[k] = next;
          via[k] = at;
        }
      }
      for (let at = via[1]; at > 0; at = via[at]) route.unshift(nodes[at]);
    }
    if (!route.length && onIsland && worldCampaign && !hazards.some(h =>
        (goal.x-h.x)**2 + (goal.z-h.z)**2 < h.radius**2)) {
      const ordinary = worldGroundRoute(island, unit, goal, safe);
      // 救援優先用普通網格；狹窄的真實陸路才補做細網格，仍驗證每段地形與警戒圈。
      route = (ordinary.length || unit.type !== "recovery" ? ordinary :
        worldGroundRoute(island, unit, goal, safe, 12)).slice(0, -1);
    }
    blocked = !route.length;
  }
  unit.landAvoidance = { island, mode:unit.mode, target:unit.target, refuge, destination:routeDestination, x, z,
    hazards, route, step:0, blocked, until:time + (blocked ? 2 : route.length ? 5 : 0.75) };
  return route[0] ?? (blocked ? unit : null);
}
function marchLandToward(unit, goal, dt, routeDestination = goal) {
  const next = landAvoidanceWaypoint(unit, goal.x, goal.z, null, routeDestination) ?? goal;
  const dx = next.x - unit.x, dz = next.z - unit.z, distance = Math.hypot(dx, dz);
  if (distance <= 0.05) return;
  const step = Math.min(specs[unit.type].speed * dt, distance);
  // 正式維修或拖救會合點的最後幾格可貼靠，仍由 advanceUnit 檢查地形與警戒區。
  const vx0 = dx / distance, vz0 = dz / distance;
  const {vx, vz} = next === goal && routeDestination === goal && distance <= 6
    ? {vx:vx0, vz:vz0} : steerLandUnit(unit, vx0, vz0, step);
  if (!vx && !vz) return;
  const desiredYaw = Math.atan2(vx, vz) + Math.PI;
  const turned = turnToward(unit.mesh.rotation.y, desiredYaw, (unit.type === "radartruck" ? 4.8 : 4.6) * dt);
  unit.mesh.rotation.y = turned.angle;
  const throttle = Math.abs(turned.diff) > 0.45 ? Math.max(0.12, Math.cos(turned.diff)) : 1;
  advanceUnit(unit, vx * step * throttle, vz * step * throttle);
}
const LEADERSHIP_TRAITS = ["戰略智囊", "外交斡旋者", "後勤樞紐", "貿易名城", "威望重鎮"];
const INDEPENDENT_ALLIANCE_NAMES = [
  "銀海公約", "蒼穹防衛陣線", "曙光同盟", "鐵翼協約", "北辰自由聯邦",
  "星火條約組織", "瀚海共同體", "黑潮防務協議", "赤道商業同盟", "翠嶺互助陣線",
  "天穹戰略聯盟", "玄武防衛共同體", "晨曦公約", "青鋒同盟", "曜石陣線",
  "碧海自由協約", "金錨海事同盟", "霜風防務聯邦", "長空戰略公約", "藍盾和平組織",
  "赤焰防衛同盟", "極星共同體", "銀翼聯合陣線", "蒼藍條約組織", "風暴協約",
  "海神防務同盟", "星海互助聯邦", "鐵衛公約", "雲海戰略同盟", "白晝協議",
  "深海防衛陣線", "新紀元聯邦",
];
const ALLIANCE_NAME_PREFIXES = [
  "極星", "銀翼", "碧海", "赤焰", "霜風", "藍盾", "長空", "金錨", "北辰", "蒼穹",
  "天穹", "玄武", "青鋒", "曜石", "晨曦", "星海", "鐵翼", "瀚海", "雲海", "曙光",
];
const ALLIANCE_NAME_SUFFIXES = [
  "同盟", "公約", "聯邦", "協約", "陣線", "共同體", "條約組織", "防務議會", "戰略聯盟", "互助會",
];
let playerCityName = "我軍總部";
function sanitizeCustomName(raw, maxLen = 12) {
  if (typeof raw !== "string") return "";
  return raw.replace(/[<>&"'`\r\n\t]/g, "").trim().slice(0, maxLen);
}
function escapeHtmlText(str) {
  return String(str ?? "").replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}
function generateUniqueAllianceName() {
  const used = new Set();
  for (const g of allianceGovernance.values()) if (g?.name) used.add(g.name);
  const pool = INDEPENDENT_ALLIANCE_NAMES.filter((n) => !used.has(n));
  if (pool.length) return pool[Math.floor(rand() * pool.length)];
  for (let attempt = 0; attempt < 80; attempt++) {
    const p = ALLIANCE_NAME_PREFIXES[Math.floor(rand() * ALLIANCE_NAME_PREFIXES.length)];
    const s = ALLIANCE_NAME_SUFFIXES[Math.floor(rand() * ALLIANCE_NAME_SUFFIXES.length)];
    const candidate = p + s;
    if (!used.has(candidate)) return candidate;
  }
  return `自由陣線-${allianceGovernance.size + 1}`;
}
function getAllianceName(allianceId) {
  if (allianceId == null) return "";
  const gov = getAllianceGovernance(allianceId);
  if (!gov) return "";
  if (!gov.name) gov.name = generateUniqueAllianceName();
  return gov.name;
}
function setPlayerCityName(raw) {
  const clean = sanitizeCustomName(raw, 12);
  if (!clean) return false;
  playerCityName = clean;
  updateTarget();
  if (tab === "alliance") renderAllianceTab();
  save();
  notify(`主城已更名為「${playerCityName}」。`);
  return true;
}
function renamePlayerAlliance(raw) {
  if (playerAlliance == null) return false;
  const gov = getAllianceGovernance(playerAlliance);
  if (!gov) return false;
  if (gov.mode === "hegemony" && gov.leaderId !== "player") {
    notify("首領制下需由聯盟首領才能變更聯盟名稱。");
    return false;
  }
  const clean = sanitizeCustomName(raw, 14);
  if (!clean) return false;
  gov.name = clean;
  updateTarget();
  if (tab === "alliance") renderAllianceTab();
  save();
  logBattle(`聯盟更名：我方所屬聯盟正式更名為「${clean}」！`, "ally", base);
  notify(`聯盟名稱已更新為「${clean}」。`);
  return true;
}
function renameOwnedCity(cityIndex, raw) {
  const c = cities[cityIndex];
  if (!c || !c.owned) return false;
  if (!c.originalName) c.originalName = c.name;
  const clean = sanitizeCustomName(raw, 12);
  if (!clean) return false;
  c.customName = clean;
  c.name = clean;
  updateCityLabelName(c);
  updateTarget();
  if (tab === "alliance") renderAllianceTab();
  save();
  notify(`城市已更名為「${clean}」。`);
  return true;
}
function updateCityLabelName(c) {
  if (!c?.label) return;
  for (const node of c.label.childNodes) {
    if (node.nodeType === 3 && node.textContent.trim()) {
      node.textContent = c.name;
      return;
    }
  }
  const strong = c.label.querySelector("b, strong");
  if (strong) strong.textContent = c.name;
}

const VOTE_COOLDOWN_ATTACK = 75;
const VOTE_COOLDOWN_CONSTITUTIONAL = 360;
const VOTE_COOLDOWN_DEMOTE = 180;
const ALLIED_RESERVE_MAX_RATIO = 0.35; // 每城最多將 35%（30~40%）部隊編入盟軍備戰
const ALLIED_RESERVE_WEIGHT = 0.7;     // 盟軍備戰部隊佔軍隊上限權重降為 70%
const ALLIED_RESERVE_LOCK_SECONDS = 60;
const allianceGovernance = new Map(); // allianceId -> { name, mode, leaderId, leaderIndex, lastVoteAt, lastAttackVoteAt, lastConstitutionalVoteAt }
const activeAllianceVotes = new Map(); // allianceId -> voteObj
const allianceJointTargets = new Map(); // allianceId -> 正在執行的決議
const JOINT_ORDER_STALL_SECONDS = 120;
const JOINT_ORDER_MAX_SECONDS = 1200;
let allianceVoteSeq = 1;
const ALLIANCE_VOTE_SECONDS = 300;
const ABSTAIN_VOTE = "abstain";
const REJECT_ATTACK = "reject_attack";
let playerAlliance = null;
let allianceOffer = null;
let nextPlayerOffer = 90;
const DIPLOMACY_EXIT_SECONDS = 30;
const DIPLOMACY_REJOIN_SECONDS = 180;
const DIPLOMACY_TRUST_SECONDS = 600;
const DIPLOMACY_REVIEW_SECONDS = 30;
const ALLIANCE_APPLICATION_RETRY_SECONDS = 90;
const DEFENSE_PRESTIGE_MAX = 20;
const DEFENSE_PRESTIGE_PER_CALL_MAX = 6;
let playerDiplomacy = {};
let aiDiplomacy = new Map();
const cityDiplomacy = (city) => aiDiplomacy.get(city?.index) ?? {};
const activePlayerAlly = (city) => playerAllied(city) && !playerDiplomacy.exitAt && !cityDiplomacy(city).exitAt;
const playerAllied = (city) => !!city && !city.owned &&
  playerAlliance != null && city.allianceId === playerAlliance;

function isJuniorAlliedCity(city) {
  if (!city) return false;
  if (city.owned) return true; // 自治有半票，佔領與據點無票，都不能發起正式議案。
  return !!((city.aiSubordinate || city.aiOutpost) && !city.aiElevatedAlly);
}
function juniorCityRoleLabel(city) {
  if (!city) return "";
  if (city.elevatedAlly && !city.owned) return "附屬獨立城市";
  if (!city.owned && city.aiElevatedAlly) return "升格獨立盟城";
  if (!isJuniorAlliedCity(city)) return "";
  if (city.owned) {
    if (city.autonomous && !city.outpost) return "自治城市";
    if (city.outpost) return "軍事據點";
    return "佔領城市";
  }
  if (city.aiOutpost) return "次等盟軍·據點";
  return city.autonomous ? "次等盟軍·自治" : "次等盟軍·佔領";
}
function getVoteCooldownRemaining(allianceId, type, targetCityIndex = null) {
  if (type === "demote" && Number.isInteger(targetCityIndex)) {
    const tc = cities[targetCityIndex];
    const last = tc?.lastDemoteVoteAt ?? -9999;
    return Math.max(0, Math.ceil(VOTE_COOLDOWN_DEMOTE - (time - last)));
  }
  const gov = allianceId === "player-local" ? null : getAllianceGovernance(allianceId);
  if (!gov) return 0;
  if (type === "attack") {
    const last = gov.lastAttackVoteAt ?? -9999;
    return Math.max(0, Math.ceil(VOTE_COOLDOWN_ATTACK - (time - last)));
  }
  if (type === "governance" || type === "leader") {
    const last = gov.lastConstitutionalVoteAt ?? -9999;
    return Math.max(0, Math.ceil(VOTE_COOLDOWN_CONSTITUTIONAL - (time - last)));
  }
  return 0;
}
function cityVoteWeight(city) {
  if (!city || city.abandoned || city.uprising) return 0;
  if (city.owned) return city.autonomous && !city.outpost ? 0.5 : 0;
  if (isJuniorAlliedCity(city)) return city.autonomous && !city.aiOutpost ? 0.5 : 0;
  return 1;
}
function cityVoteStatus(city) {
  if (city.uprising) return "叛變期間暫停投票";
  const weight = cityVoteWeight(city);
  return weight ? `${weight} 票` : "無投票權";
}
const PRESTIGE_DECAY_SECONDS = 120;
const PRESTIGE_MISSED_GRACE = 36;
let nextPrestigePanelRefresh = 0;
let prestigeRosterTick = null;
let prestigeRoster = new Map();
function earnedPrestige(record, field) {
  const score = record[field] ?? 0;
  return Math.max(0, score - Math.floor(Math.max(0, time - (record[field + "At"] ?? time)) / PRESTIGE_DECAY_SECONDS));
}
function applyEarnedPrestige(record, field, amount, limit) {
  const current = earnedPrestige(record, field);
  if (current >= limit) return;
  const elapsed = record[field + "At"] == null ? 0 : time - record[field + "At"];
  record[field] = Math.min(limit, current + amount);
  record[field + "At"] = current ? time - Math.max(0, elapsed) % PRESTIGE_DECAY_SECONDS : time;
}
function prestigeActorRecord(actor) {
  return actor === "player" ? playerDiplomacy : cityDiplomacy(actor);
}
function commitPrestigeActor(actor, record) {
  if (actor !== "player") aiDiplomacy.set(actor.index, record);
}
function notePrestigeCapture(actor, target) {
  if (!actor || !target || actor === target) return;
  const record = prestigeActorRecord(actor);
  const captures = record.prestigeCapturedCities ?? (record.prestigeCapturedCities = []);
  if (captures.includes(target.index)) return;
  captures.push(target.index);
  applyEarnedPrestige(record, "capturePrestige", 3, 18);
  commitPrestigeActor(actor, record);
}
function startPrestigeGovernance(city) {
  const record = cityDiplomacy(city);
  record.prestigeGovernanceSince = time;
  aiDiplomacy.set(city.index,record);
  prestigeRosterTick = null;
}
function prestigeReadiness() {
  const tick = Math.floor(time / 4);
  if (tick === prestigeRosterTick) return prestigeRoster;
  prestigeRosterTick = tick;
  prestigeRoster = new Map();
  const data = (id) => {
    if (!prestigeRoster.has(id)) prestigeRoster.set(id, {force:0, reserves:0, government:0});
    return prestigeRoster.get(id);
  };
  const playerHasAlliance = playerReserveMinimumRequired();
  for (const u of units) {
    if (!(specs[u.type]?.damage > 0) || !reserveIsHealthy(u) || u.hp < u.max * .65 ||
        u.ferry || u.ferryStage || u.mode === "aboard" || u.safePassageUntil > time) continue;
    const home = cities[u.allyTroop ? u.allyHome : u.guardCity ?? u.originCity];
    if (u.autonomousHome != null && !u.enemy) continue;
    const id = u.enemy || u.allyTroop ? (home && !home.owned ? home.index : null) : "player";
    if (id == null) continue;
    data(id).force++;
    if (u.alliedReserve && (reserveCanBeAssigned(u) || activeJointUnitOrder(u)) &&
        (id === "player" ? playerHasAlliance : eligibleReserveCity(home))) data(id).reserves++;
  }
  for (const c of cities) {
    if (c.abandoned || c.uprising || c.outpost || c.aiOutpost || c.stock < 100 ||
        c.hp < c.max * .75 || (c.alliedDefenseDamageUntil ?? 0) > time ||
        time - (cityDiplomacy(c).prestigeGovernanceSince ?? -Infinity) < 180) continue;
    if (c.owned && c.autonomous && (c.stability ?? 0) >= 75) data("player").government++;
    else if (!c.owned && c.aiSubordinate && Number.isInteger(c.sovereignCity) &&
        cities[c.sovereignCity] && !cities[c.sovereignCity].owned && !cityDiplomacy(c).exitAt)
      data(c.sovereignCity).government++;
  }
  return prestigeRoster;
}
function prestigeBreakdown(actor) {
  const player = actor === "player";
  if (!player && !actor) return { base:40, force:0, government:0, reserves:0, captures:0, aid:0, missed:0, total:40 };
  if (!player && !Number.isFinite(actor.diplomacyScore)) {
    const h = ((actor.index + 1) * 73 + Math.abs(Math.round(actor.x * 3 + actor.z * 5))) % 64;
    actor.diplomacyScore = 36 + h;
    actor.leadershipTrait = LEADERSHIP_TRAITS[(actor.index + h) % LEADERSHIP_TRAITS.length];
  }
  const base = player ? 78 : actor.diplomacyScore;
  const record = prestigeActorRecord(actor);
  const ready = prestigeReadiness().get(player ? "player" : actor.index);
  const force = Math.min(12, Math.floor((ready?.force ?? 0) / 3));
  const government = Math.min(10, (ready?.government ?? 0) * 2);
  const reserves = Math.min(10, Math.max(0, (ready?.reserves ?? 0) - 1) * 2);
  const captures = earnedPrestige(record, "capturePrestige");
  const aid = earnedPrestige(record, "defensePrestige");
  const missed = earnedPrestige(record, "missedPrestige");
  return {base,force,government,reserves,captures,aid,missed,total:Math.max(0,base+force+government+reserves+captures+aid-missed)};
}
function prestigeDetail(p) {
  return `基礎 ${p.base} · 可用兵力 +${p.force} · 治理 +${p.government} · 備戰 +${p.reserves} · 奪城 +${p.captures} · 協防 +${p.aid} · 未援 −${p.missed}`;
}
function selectedAllyPrestige() {
  const city = selectedResourceIsland ? null : cities[selected];
  if (!activePlayerAlly(city)) return "";
  const p = prestigeBreakdown(city);
  return `${city.name} 威望 ${p.total}`;
}
function cityDiplomacyScore(city) { return prestigeBreakdown(city).total; }
function playerDiplomacyScore() { return prestigeBreakdown("player").total; }
function recordDefensePrestige(origin, destination, newlySent) {
  const until = alliedDefenseCalls.get(destination.index);
  if (!newlySent || !(until > time) || !cityUnderAttack(destination.index)) return;
  const player = origin === "player";
  const record = player ? playerDiplomacy : cityDiplomacy(origin);
  const current = earnedPrestige(record, "defensePrestige");
  if (current >= DEFENSE_PRESTIGE_MAX) return;
  // 同一次求援只計同時投入的最高數量；撤回、再派、重新載入都不能重複計分。
  const deployed = units.reduce((sum, unit) => {
    if (unit.dead || unit.disabled || (player ? unit.enemy || unit.allyTroop : !unit.enemy || unit.guardCity !== origin.index)) return sum;
    const ferry = unit.ferry;
    const ferryAid = ferry?.ferryDestination === destination.index &&
      (player ? ferry.ferrySupport === true : ferry.raidGroup == null && ferry.guardCity === origin.index);
    const fieldAid = player ? unit.mode === "guard" && unit.guardCity === destination.index :
      unit.mode === "alliedSupport" && unit.target === destination.index;
    return sum + Number(fieldAid || ferryAid);
  }, 0);
  const entries = record.defensePrestigeCalls ?? (record.defensePrestigeCalls = {});
  const incidents = record.prestigeAidIncidents ?? (record.prestigeAidIncidents = {});
  const prev = incidents[destination.index] ?? (entries[destination.index]?.until === until ? entries[destination.index] : null);
  const peak = prev?.peak ?? 0;
  const credited = prev?.credited ?? 0;
  const increase = Math.max(0, Math.min(newlySent, DEFENSE_PRESTIGE_PER_CALL_MAX - credited, deployed - peak));
  if (!increase) return;
  applyEarnedPrestige(record, "defensePrestige", increase, DEFENSE_PRESTIGE_MAX);
  entries[destination.index] = { until, peak: deployed, credited: credited + increase };
  incidents[destination.index] = { peak:deployed, credited:credited + increase };
  if (!player) aiDiplomacy.set(origin.index, record);
}
function getAllianceVoters(allianceId) {
  if (allianceId == null) return [];
  const voters = [];
  const isPlayerScope = allianceId === "player-local" || (playerAlliance != null && allianceId === playerAlliance);
  if (isPlayerScope && (allianceId === "player-local" || !playerDiplomacy.exitAt)) {
    voters.push({
      id: "player",
      name: playerCityName,
      isPlayer: true,
      isJunior: false,
      role: "獨立主權",
      weight: 1,
      diplomacyScore: playerDiplomacyScore(),
      prestige: prestigeBreakdown("player"),
      sovereignId: null,
      city: null,
    });
    for (let i = 0; i < cities.length; i++) {
      const c = cities[i];
      if (!c.owned || !cityVoteWeight(c)) continue;
      voters.push({
        id: i,
        name: c.name,
        isPlayer: false,
        isJunior: true,
        role: juniorCityRoleLabel(c),
        weight: 0.5,
        diplomacyScore: cityDiplomacyScore(c),
        prestige: prestigeBreakdown(c),
        sovereignId: "player",
        city: c,
      });
    }
  }
  if (allianceId === "player-local") return voters;
  for (let i = 0; i < cities.length; i++) {
    const c = cities[i];
    if (c.owned || c.allianceId !== allianceId || cityDiplomacy(c).exitAt) continue;
    const junior = isJuniorAlliedCity(c);
    const weight = cityVoteWeight(c);
    if (!weight) continue;
    voters.push({
      id: i,
      name: c.name,
      isPlayer: false,
      isJunior: junior,
      role: junior || c.elevatedAlly || c.aiElevatedAlly ? juniorCityRoleLabel(c) : "獨立城邦",
      weight,
      diplomacyScore: cityDiplomacyScore(c),
      prestige: prestigeBreakdown(c),
      sovereignId: junior ? (Number.isInteger(c.sovereignCity) ? c.sovereignCity : null) : null,
      city: c,
    });
  }
  return voters;
}
function electAllianceLeader(members, includePlayer = false) {
  const pool = [];
  if (includePlayer) {
    pool.push({
      id: "player",
      name: playerCityName,
      score: playerDiplomacyScore(),
      city: null,
    });
  }
  const eligibleCities = (members || []).filter((c) => c && !isJuniorAlliedCity(c));
  const list = eligibleCities.length ? eligibleCities : (members || []);
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (!c) continue;
    const score = cityDiplomacyScore(c);
    pool.push({ id: c.index, name: c.name, score, city: c });
  }
  if (!pool.length) return null;
  pool.sort((a, b) => b.score - a.score);
  return pool[0];
}
function getAllianceGovernance(allianceId) {
  if (allianceId == null) return null;
  const includesPlayer = playerAlliance != null && allianceId === playerAlliance && !playerDiplomacy.exitAt;
  const aiMembers = cities.filter((c) => !c.owned && c.allianceId === allianceId);
  const fullMembersCount = aiMembers.filter((c) => !isJuniorAlliedCity(c)).length + (includesPlayer ? 1 : 0);
  const totalCount = aiMembers.length + (includesPlayer ? 1 : 0);
  if (totalCount < 2 || fullMembersCount < 1) {
    allianceGovernance.delete(allianceId);
    return null;
  }
  let gov = allianceGovernance.get(allianceId);
  const isValidLeader = (lid) => {
    if (lid === "player") return includesPlayer;
    const cur = Number.isInteger(lid) ? cities[lid] : null;
    return !!cur && !cur.owned && cur.allianceId === allianceId && !isJuniorAlliedCity(cur);
  };
  if (!gov) {
    const isFed = !includesPlayer && ((allianceId * 37 + totalCount * 13) % 10 >= 6);
    const picked = isFed ? null : electAllianceLeader(aiMembers, includesPlayer);
    const lid = picked ? picked.id : null;
    gov = {
      name: generateUniqueAllianceName(),
      mode: isFed ? "federation" : "hegemony",
      leaderId: lid,
      leaderIndex: Number.isInteger(lid) ? lid : null,
      lastVoteAt: time,
    };
    allianceGovernance.set(allianceId, gov);
  } else {
    if (!gov.name) gov.name = generateUniqueAllianceName();
    if (gov.leaderId === undefined) gov.leaderId = Number.isInteger(gov.leaderIndex) ? gov.leaderIndex : null;
    if (gov.mode === "hegemony" && !isValidLeader(gov.leaderId)) {
      const next = electAllianceLeader(aiMembers, includesPlayer);
      gov.leaderId = next ? next.id : null;
      gov.leaderIndex = Number.isInteger(gov.leaderId) ? gov.leaderId : null;
    }
  }
  return gov;
}
function allianceLeaderName(allianceId) {
  const gov = getAllianceGovernance(allianceId);
  if (!gov || gov.mode !== "hegemony") return null;
  if (gov.leaderId === "player") return playerCityName;
  return cities[gov.leaderId]?.name ?? cities[gov.leaderIndex]?.name ?? null;
}
function canInitiateAllianceVote(actorId, allianceId, voteType = "attack") {
  if (allianceId == null || (actorId === "player" ? playerDiplomacy.exitAt && allianceId !== "player-local" :
      cityDiplomacy(cities[actorId]).exitAt)) return false;
  if (voteType === "demote") return actorId === "player" || (Number.isInteger(actorId) && !isJuniorAlliedCity(cities[actorId]));
  const gov = getAllianceGovernance(allianceId);
  if (!gov) return false;
  const voters = getAllianceVoters(allianceId);
  const actor = voters.find((v) => v.id === actorId);
  if (!actor || actor.isJunior) return false; // 次等盟軍城市無發起投票與指揮權
  if (gov.mode === "federation") return true; // 聯邦平分權力：所有獨立成員皆可發起
  if (gov.leaderId === actorId) return true; // 首領制：首領可發起所有投票
  return voteType === "governance" || voteType === "leader"; // 非首領獨立城邦仍可提議改制或改選首領
}
function isAllianceLeader(city) {
  if (!city || city.owned || city.allianceId == null || isJuniorAlliedCity(city)) return false;
  const gov = getAllianceGovernance(city.allianceId);
  return !!gov && gov.mode === "hegemony" && gov.leaderId === city.index;
}
function allianceMembers(city) {
  return cities.filter((candidate) => citiesAllied(city, candidate));
}
function allianceLabel(city, members = allianceMembers(city)) {
  if (!city) return "";
  if (city.owned) return `${juniorCityRoleLabel(city)}（${cityVoteStatus(city)}）`;
  if (city.uprising || city.abandoned) return cityVoteStatus(city);
  if (!members.length && !playerAllied(city)) {
    return isJuniorAlliedCity(city) ? `${juniorCityRoleLabel(city)}（${cityVoteStatus(city)}）` : "";
  }
  const gov = getAllianceGovernance(city.allianceId);
  const aName = gov?.name || getAllianceName(city.allianceId) || "自由同盟";
  const total = getAllianceVoters(city.allianceId).length || (members.length + 1);
  if (isJuniorAlliedCity(city)) {
    return `${juniorCityRoleLabel(city)} · ${aName}（${cityVoteStatus(city)}）`;
  }
  if (gov?.mode === "federation") {
    return `🤝 ${aName}（${total}城·聯邦平分權力）`;
  }
  const leader = cities[gov?.leaderIndex ?? city.allianceId] ?? cities[city.allianceId];
  if (gov?.leaderId === city.index && leader) {
    return `👑 ${aName}首領（${total}城）`;
  }
  return `${aName}（${total}城·首領制）`;
}
function allianceJoiningFee(city = null) {
  // 盟費相當於少量日常收入，而非固定向每座城課同樣的費用。
  const revenue = city ? developedIncome(city) : income();
  return Math.max(50, Math.min(600, Math.ceil(revenue * 4 / 10) * 10));
}
function cityDiplomaticTrustAllows(city, allianceId, needy = false) {
  const status = cityDiplomacy(city);
  if (city.owned || city.uprising || city.abandoned || isJuniorAlliedCity(city) ||
      status.exitAt || (status.rejoinUntil ?? 0) > time) return false;
  return status.formerAlliance !== allianceId || (status.trustUntil ?? 0) <= time || needy;
}
function currentTreatyAllianceId(city) {
  // 最後一位盟友退盟後，剩下的城可能仍有舊編號，但沒有現行盟籍。
  if (city?.allianceId == null) return null;
  return playerAllied(city) || cities.some((peer) => citiesAllied(city, peer)) ? city.allianceId : null;
}
function playerAllianceProposalBlock(city, describeAlliance = true) {
  const block = (label, reason) => ({label, reason});
  if (!city) return block("沒有可申請的城邦", "請先選取一座城市。");
  if (playerAllied(city)) return block("已是盟友", `${city.name} 已在我方聯盟。`);
  if (playerDiplomacy.exitAt) return block("退盟撤離中", "我方正從原聯盟撤離，暫不能申請結盟。");
  const wait = Math.ceil((playerDiplomacy.rejoinUntil ?? 0) - time);
  if (wait > 0) return block("退盟冷卻中", `我方退盟後尚須等待 ${wait} 秒才能申請入盟。`);
  const currentAlliance = currentTreatyAllianceId(city);
  if (Number.isInteger(playerAlliance) && currentAlliance != null && currentAlliance !== playerAlliance) {
    const otherAlliance = describeAlliance ? getAllianceName(currentAlliance) : "";
    const group = otherAlliance ? `另一個聯盟「${otherAlliance}」` : "另一個聯盟";
    return block("對方已屬其他聯盟", `${city.name} 已隸屬${group}，而我方已有聯盟，不能直接結盟。`);
  }
  if (city.owned || isJuniorAlliedCity(city))
    return block("城市不能獨立締約", `${city.name} 不是有權獨立締約的城邦。`);
  if (city.uprising) return block("城市起義中", `${city.name} 正發生起義，暫不能結盟。`);
  if (city.abandoned) return block("城市已廢棄", `${city.name} 已廢棄，暫不能結盟。`);
  const status = cityDiplomacy(city);
  if (status.exitAt) return block("對方正在退盟", `${city.name} 正從原聯盟撤離，暫不能結盟。`);
  const cityWait = Math.ceil((status.rejoinUntil ?? 0) - time);
  if (cityWait > 0) return block("對方退盟冷卻中", `${city.name} 退盟後尚須等待 ${cityWait} 秒。`);
  if (!cityDiplomaticTrustAllows(city, playerAlliance ?? currentAlliance))
    return block("對方互信尚未恢復", `${city.name} 對原聯盟的信任尚未恢復，暫不能結盟。`);
  if (units.some((unit) => !unit.enemy && !unit.dead &&
      (unit.target === city.index && ["attack", "suppress"].includes(unit.mode) ||
       unit.ferryDestination === city.index && approachingLanding(unit))))
    return block("我方正對該城出兵", `我方正在進攻、壓制或登陸 ${city.name}，暫不能結盟。`);
  if ([...rivalMissions.values()].some((front) => front.source === city.index &&
      front.phase === "attack" && cities[front.target]?.owned))
    return block("對方正攻打我方", `${city.name} 正在攻打我方城市，暫不能結盟。`);
  return null;
}
function playerAllianceProposalEligible(city) {
  return !playerAllianceProposalBlock(city, false);
}
function playerAllianceProposalFee(city) {
  // 已存在的聯盟由申請入盟者繳費；創立新盟時雙方均繳費。
  return playerAlliance == null ? allianceJoiningFee() : 0;
}
function playerAllianceCommitReason(city) {
  const block = playerAllianceProposalBlock(city);
  if (block) return block.reason;
  const playerFee = playerAllianceProposalFee(city);
  const currentAlliance = currentTreatyAllianceId(city);
  const cityFee = currentAlliance == null ? allianceJoiningFee(city) : 0;
  if (money < playerFee) return `需準備 $${playerFee} 入盟費。`;
  if (city.stock < cityFee) return `${city.name} 目前無力支付入盟費。`;
  const rejoin = playerDiplomacy.formerAlliance != null &&
    playerDiplomacy.formerAlliance === currentAlliance && (playerDiplomacy.trustUntil ?? 0) > time;
  // 舊盟在信任受損期間不主動送邀請；主動申請也須等雙方互信恢復。
  return rejoin && !cityUnderAttack(city.index) ? "舊盟友對我方信任尚未恢復，暫不接受重新入盟。" : "";
}
function commitPlayerAllianceProposal(city, report = true) {
  const reason = playerAllianceCommitReason(city);
  if (reason) {
    if (report) notify(reason);
    return false;
  }
  const playerFee = playerAllianceProposalFee(city);
  const cityFee = currentTreatyAllianceId(city) == null ? allianceJoiningFee(city) : 0;
  if (!joinPlayerAlliance(city)) return false;
  money -= playerFee;
  city.stock -= cityFee;
  delete playerDiplomacy.application;
  logBattle(`外交：${playerCityName} 與 ${city.name} 同意結盟${playerFee ? `（我方支付入盟費 $${playerFee}）` : ""}。`, "ally", city);
  notify(`已與 ${city.name} 結盟${playerFee ? `，已支付 $${playerFee}` : ""}。`);
  updateUI();
  save();
  return true;
}
function allianceApplicationRetrySeconds(city) {
  return Math.max(0, Math.ceil((playerDiplomacy.retryAfterByCity?.[city.index] ?? 0) - time));
}
function playerAllianceApplicationState(city) {
  const pending = playerDiplomacy.application;
  if (city && pending?.city === city.index)
    return {label:"結盟申請待回覆", reason:`正等待 ${city.name} 回覆，約 ${Math.max(0, Math.ceil(pending.at - time))} 秒。`};
  const block = playerAllianceProposalBlock(city);
  if (block) return block;
  if (pending)
    return {label:"另有結盟申請待回覆", reason:`正等待 ${cities[pending.city]?.name ?? "另一座城市"} 回覆，暫不能送新申請。`};
  const retryIn = allianceApplicationRetrySeconds(city);
  if (retryIn)
    return {label:"本城申請冷卻中", reason:`${city.name} 尚須等待 ${retryIn} 秒才能再申請；其他城邦不受影響。`};
  const fee = playerAllianceProposalFee(city);
  if (money < fee)
    return {label:`需準備盟費 $${fee}`, reason:`財庫不足，申請前須備妥入盟費 $${fee}，對方同意後才扣款。`};
  return {label:fee ? `申請結盟（同意後 $${fee}）` : "申請結盟", reason:"", fee};
}
function requestPlayerAlliance(city) {
  const {reason, fee} = playerAllianceApplicationState(city);
  if (reason) return notify(reason);
  playerDiplomacy.application = { city: city.index, at: time + 12 };
  const feeNotice = fee ? `同意後才扣入盟費 $${fee}。` : "我方不需支付入盟費。";
  notify(`已向 ${city.name} 送出結盟申請，等待回覆。${feeNotice}`, "info", city);
  updateUI();
  save();
}
function playerAllianceOfferBlock(city) {
  return playerDiplomacy.application ? "另有結盟申請待回覆，暫不能接受邀請。" : playerAllianceCommitReason(city);
}
function acceptPlayerAllianceOffer(index) {
  if (campaignDefeated()) return showDefeat();
  if (index !== allianceOffer || !cities[index] || playerDiplomacy.application) return false;
  return commitPlayerAllianceProposal(cities[index]);
}
function joinPlayerAlliance(city, silent = false) {
  if (!city || city.owned || isJuniorAlliedCity(city)) return false;
  const currentAlliance = currentTreatyAllianceId(city);
  if (playerAlliance != null && currentAlliance != null && currentAlliance !== playerAlliance) return false;
  const free = cities.findIndex((_, index) => !cities.some((member) => member.allianceId === index));
  const alliance = playerAlliance ?? currentAlliance ?? (free >= 0 ? free : null);
  if (alliance == null) return false;
  const hadGov = allianceGovernance.has(alliance);
  playerAlliance = city.allianceId = alliance;
  city.allianceChangedAt = time;
  allianceOffer = null;
  if (!hadGov) {
    allianceGovernance.set(alliance, { name: generateUniqueAllianceName(), mode: "hegemony", leaderId: "player", leaderIndex: null, lastVoteAt: time });
  } else {
    getAllianceGovernance(alliance);
  }
  for (const unit of units) {
    const target = cities[unit.target ?? unit.resumeTarget];
    if (!unit.enemy && playerAllied(target)) recallUnit(unit);
    if (!unit.enemy && playerAllied(cities[unit.ferryDestination])) recallFerry(unit);
  }
  const activeVote = activeAllianceVotes.get(alliance);
  if (activeVote && time < activeVote.deadline && syncAllianceVoterRoster(activeVote)) {
    renderAllianceVoteDialogContent();
  }
  syncAiAlliedReserves(alliance);
  if (!silent) {
    updateUI();
    save();
  }
  return true;
}

function formatVoteScore(val) {
  return Number.isInteger(val) ? String(val) : val.toFixed(1);
}
function ballotChoices(vote) {
  return [...vote.options, { id: ABSTAIN_VOTE, label: "棄權" }];
}
function allianceAttackTargetEligible(allianceId, index) {
  const city = cities[index];
  if (!city) return false;
  if (allianceId === playerAlliance) return !city.owned && !playerAllied(city);
  return city.owned || city.allianceId !== allianceId;
}
function allianceBallotOptionEligible(vote, option) {
  if (vote.type === "leader" && option.leaderId != null) {
    return vote.voterRoster.some((v) => v.id === option.leaderId && !v.isJunior);
  }
  return vote.type !== "attack" || !Number.isInteger(option.targetIndex) ||
    allianceAttackTargetEligible(vote.allianceId, option.targetIndex);
}
function allianceLeaderOption(voter) {
  return {
    id: String(voter.id),
    label: `👑 ${voter.name}（${voter.isPlayer ? "玩家 · " : ""}威望 ${voter.diplomacyScore}）`,
    diplomacyScore: voter.diplomacyScore,
    prestigeDetail: prestigeDetail(voter.prestige ?? prestigeBreakdown(voter.isPlayer ? "player" : voter.city)),
    leaderId: voter.id,
  };
}
function syncAllianceLeaderOptions(vote, voters, allowNew) {
  if (vote.type !== "leader") return false;
  const existing = new Set(vote.options.map((o) => o.leaderId));
  let changed = false;
  for (const v of voters) {
    if (v.isJunior) continue;
    const option = allianceLeaderOption(v);
    if (!existing.has(v.id)) {
      if (allowNew) {
        vote.options.push(option);
        changed = true;
      }
    } else {
      const old = vote.options.find((o) => o.leaderId === v.id);
      if (old.label !== option.label || old.diplomacyScore !== option.diplomacyScore || old.prestigeDetail !== option.prestigeDetail) {
        Object.assign(old, option);
        changed = true;
      }
    }
  }
  return changed;
}
function councilVoterRole(voter) {
  if (voter.isPlayer) return "主城";
  if (voter.isJunior) return voter.role;
  return ["附屬獨立城市", "升格獨立盟城"].includes(voter.role) ? voter.role : "獨立城邦";
}
function voteTimeLabel(seconds) {
  const n = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
}
function computeVoteTally(vote) {
  const totals = Object.create(null);
  const votersByOpt = Object.create(null);
  const excluded = new Set();
  let excludedWeight = 0;
  for (const opt of ballotChoices(vote)) {
    totals[opt.id] = 0;
    votersByOpt[opt.id] = [];
    if (!allianceBallotOptionEligible(vote, opt)) excluded.add(opt.id);
  }
  for (const [vid, choice] of Object.entries(vote.votes)) {
    const voter = vote.voterRoster.find((v) => String(v.id) === String(vid));
    if (!voter || !Object.hasOwn(totals, choice)) continue;
    if (excluded.has(choice)) { excludedWeight += voter.weight; continue; }
    totals[choice] = Math.round((totals[choice] + voter.weight) * 10) / 10;
    votersByOpt[choice].push(voter);
  }
  const notVoted = vote.voterRoster.filter((v) => !Object.hasOwn(vote.votes, v.id));
  return { totals, votersByOpt, notVoted, excluded, excludedWeight };
}
function pickAiVoteOption(voter, vote) {
  if (vote.type === "attack") {
    // 次等盟軍城市大多追隨宗主國／首領投票意向（除非自治或穩定度偏低時按就近威脅自決）
    const options = vote.options.filter((o) => allianceBallotOptionEligible(vote, o));
    if (voter.isJunior && voter.sovereignId != null && options.some((o) => o.id === vote.votes[voter.sovereignId])) {
      const autonomousOrRestless = voter.city && (voter.city.autonomous || (voter.city.stability ?? 100) < 55);
      if (!autonomousOrRestless || rand() < 0.72) return vote.votes[voter.sovereignId];
    }
    let bestOpt = REJECT_ATTACK, bestScore = -Infinity;
    const refX = voter.city ? voter.city.x : base.x;
    const refZ = voter.city ? voter.city.z : base.z;
    const refIsl = voter.city ? cityIsland(voter.city) : cityIsland(base);
    for (const opt of options) {
      const tc = cities[opt.targetIndex];
      if (!tc) continue;
      const dist = Math.hypot(tc.x - refX, tc.z - refZ);
      const sameIsl = cityIsland(tc) === refIsl ? 38 : 0;
      const weakBonus = (1 - tc.hp / Math.max(1, tc.max)) * 30;
      const score = sameIsl + weakBonus - dist * 0.12 + rand() * 14;
      if (score > bestScore) { bestScore = score; bestOpt = opt.id; }
    }
    return bestOpt;
  }
  if (vote.type === "governance") {
    if (voter.isJunior && voter.sovereignId != null && ["hegemony", "federation"].includes(vote.votes[voter.sovereignId]) && rand() < 0.75) {
      return vote.votes[voter.sovereignId];
    }
    // 獨立高威望城邦偏好首領制，中等或追求自主的城邦偏好聯邦平分權力
    const gov = getAllianceGovernance(vote.allianceId);
    const wantsHegemony = (gov?.leaderId === voter.id) || (voter.diplomacyScore >= 68 && rand() < 0.65);
    return wantsHegemony ? "hegemony" : "federation";
  }
  if (vote.type === "leader") {
    const options = vote.options.filter((o) => allianceBallotOptionEligible(vote, o));
    if (voter.isJunior && voter.sovereignId != null && options.some((o) => o.leaderId === voter.sovereignId)) {
      if (!voter.city?.autonomous || rand() < 0.78) return String(voter.sovereignId);
    }
    let bestOpt = ABSTAIN_VOTE, bestScore = -Infinity;
    for (const opt of options) {
      const selfBonus = opt.leaderId === voter.id ? 18 : 0;
      const score = (opt.diplomacyScore ?? 55) + selfBonus + rand() * 20;
      if (score > bestScore) { bestScore = score; bestOpt = opt.id; }
    }
    return bestOpt;
  }
  if (vote.type === "demote") {
    if (voter.id === vote.targetCityIndex) return "keep"; // 被提議降格的升格城必然反對降格
    if (voter.isJunior && voter.sovereignId != null && vote.options.some((o) => o.id === vote.votes[voter.sovereignId])) {
      return vote.votes[voter.sovereignId];
    }
    // 獨立盟城依自身威望與同情心判斷是否支持宗主國收回權力
    return rand() < 0.56 ? "demote" : "keep";
  }
  return vote.options[0]?.id;
}
// 在表決截止前，以目前的盟員資格補登或移除名單，不重設已投票或剩餘時間。
function syncAllianceVoterRoster(vote, allowNew = time < vote.deadline) {
  const current = new Map(getAllianceVoters(vote.allianceId).map((v) => [v.id, v]));
  const previous = new Map(vote.voterRoster.map((v) => [v.id, v]));
  const kept = vote.voterRoster.filter((v) => current.has(v.id)).map((v) => {
    const live = current.get(v.id);
    return live.weight !== v.weight || live.role !== v.role || live.name !== v.name || live.diplomacyScore !== v.diplomacyScore ||
      prestigeDetail(live.prestige) !== prestigeDetail(v.prestige ?? live.prestige) ? live : v;
  });
  const added = allowNew ? [...current.values()].filter((v) => !previous.has(v.id)) : [];
  // 投票權與被推舉的資格分開。截止前的正式盟員皆可列入首領候選；不重投也不延長時間。
  const candidatesChanged = syncAllianceLeaderOptions(vote, kept.concat(added), allowNew);
  if (kept.length === vote.voterRoster.length && !added.length &&
      kept.every((v,i) => v === vote.voterRoster[i])) return candidatesChanged;
  const ids = new Set(kept.map((v) => String(v.id)));
  for (const id of Object.keys(vote.votes)) if (!ids.has(id)) delete vote.votes[id];
  vote.pending = vote.pending.filter(({voterId}) => ids.has(String(voterId)));
  // 新城與原盟城一樣可以稍後才回覆、明確棄權，或全程不投。
  for (const v of added) {
    if (v.isPlayer) continue;
    const participation = rand();
    if (participation < 0.17) continue;
    const remaining = vote.deadline - time;
    const delay = Math.min(30 + 90 * rand(), remaining * 0.8);
    vote.pending.push({ voterId: v.id, at: time + delay, abstain: participation < 0.33 });
  }
  vote.pending.sort((a, b) => a.at - b.at);
  vote.voterRoster = kept.concat(added);
  return true;
}
function startAllianceVote(allianceId, type, initiatorId, extra = {}) {
  if (allianceId == null || activeAllianceVotes.has(allianceId)) return null;
  if (!extra.restored && type === "attack" && allianceJointTargets.has(allianceId)) {
    if (initiatorId === "player") notify("本聯盟已有一項進攻決議正在執行。");
    return null;
  }
  if (!extra.restored && !canInitiateAllianceVote(initiatorId, allianceId, type)) {
    if (initiatorId === "player") notify("目前不具備此項投票發起權限（首領制之進攻表決需由聯盟首領發起，次等城市無權發起投票）。");
    return null;
  }
  if (!extra.restored && !extra.bypassCooldown) {
    const cd = getVoteCooldownRemaining(allianceId, type, extra.targetCityIndex);
    if (cd > 0) {
      if (initiatorId === "player") notify(`此項聯盟表決冷卻中，尚餘 ${cd} 秒。`);
      return null;
    }
  }
  const voters = getAllianceVoters(allianceId);
  if (voters.length < 2) return null;
  const initiator = voters.find((v) => v.id === initiatorId);
  let options = [];
  let title = "";
  if (type === "attack") {
    const raw = Array.isArray(extra.candidateIndices) ? extra.candidateIndices : [];
    const unique = [...new Set(raw)].filter((idx) => {
      const c = cities[idx];
      // 讀檔仍保留原始選項；依當前外交狀態顯示、停投及排除計票。
      return !!c && (extra.restored || allianceAttackTargetEligible(allianceId, idx));
    }).slice(0, 4);
    if (unique.length < 1) {
      if (initiatorId === "player") notify("請至少選擇 1 座敵對城市作為表決進攻候選目標。");
      return null;
    }
    options = unique.map((idx) => ({
      id: `city_${idx}`,
      label: `攻打 ${cities[idx].name}`,
      targetIndex: idx,
    }));
    options.push({ id: REJECT_ATTACK, label: "反對出兵（維持現狀）" });
    title = `聯軍進攻目標表決（${unique.length} 個候選城市）`;
  } else if (type === "governance") {
    options = [
      { id: "federation", label: "🤝 聯邦自治制（各獨立城邦平分權力）" },
      { id: "hegemony", label: "👑 首領制（由聯盟首領統籌進攻與決策）" },
    ];
    title = "聯盟運作方式表決";
  } else if (type === "leader") {
    const savedCandidates = extra.restored?.leaderCandidateIds ??
      extra.restored?.roster.filter((v) => v.weight === 1).map((v) => v.id);
    const eligible = new Map(voters.filter((v) => !v.isJunior).map((v) => [v.id, v]));
    const candidateOrder = savedCandidates ?? [...eligible.keys()];
    options = candidateOrder.flatMap((id) => eligible.has(id) ? [allianceLeaderOption(eligible.get(id))] : []);
    // 舊備份可能未收錄晚入盟的合資格成員，由同步程序補入仍在期限內的選舉。
    if (!options.length && !extra.restored) return null;
    title = "聯盟首領選舉投票";
  } else if (type === "demote") {
    const targetCity = cities[extra.targetCityIndex];
    if (!targetCity || !isDemotableAllianceCity(targetCity, allianceId, initiatorId)) return null;
    if (!extra.restored && [...activeAllianceVotes.values()].some((v) => v.type === "demote" &&
        !v.resolved && v.targetCityIndex === targetCity.index)) return null;
    options = [
      { id: "demote", label: `同意將 ${targetCity.name} 強制降格（回到自治城市，0.5 票）` },
      { id: "keep", label: `反對降格，維持 ${targetCity.name} 升格獨立盟城（1 票）` },
    ];
    title = `強制降格表決：${targetCity.name}`;
  } else {
    return null;
  }

  const vote = {
    id: allianceVoteSeq++,
    allianceId,
    type,
    title,
    initiatorId,
    initiatorName: initiator?.name ?? "聯盟成員",
    targetCityIndex: extra.targetCityIndex ?? null,
    options,
    voterRoster: voters,
    votes: Object.create(null),
    pending: [],
    startedAt: time,
    deadline: time + ALLIANCE_VOTE_SECONDS,
    resolved: false,
  };
  if (extra.restored) {
    const record = extra.restored;
    const eligible = new Map(voters.map((voter) => [voter.id, voter]));
    vote.voterRoster = record.roster.flatMap(({id, weight}) => eligible.has(id) ? [{...eligible.get(id), weight}] : []);
    vote.startedAt = record.startedAt;
    vote.deadline = record.deadline;
    const choices = new Set(ballotChoices(vote).map((option) => option.id));
    for (const v of vote.voterRoster) {
      if (choices.has(record.votes[v.id])) vote.votes[v.id] = record.votes[v.id];
    }
    const scheduled = new Set();
    vote.pending = record.pending.filter(({voterId}) => {
      if (!vote.voterRoster.some((v) => v.id === voterId) || scheduled.has(voterId) ||
          Object.hasOwn(vote.votes, voterId)) return false;
      scheduled.add(voterId);
      return true;
    });
    syncAllianceVoterRoster(vote);
    activeAllianceVotes.set(allianceId, vote);
    return vote;
  }
  if (initiatorId === "player" && extra.playerChoice && options.some((o) => o.id === extra.playerChoice)) {
    vote.votes["player"] = extra.playerChoice;
  }
  // AI 有各自的回覆時間，也可以棄權或整場不回覆。
  const participants = voters.filter((v) => !v.isPlayer).map((v) => ({ v, order: rand() }))
    .sort((a, b) => a.order - b.order);
  vote.pending = participants.flatMap(({ v }, i) => {
    const mustReply = v.id === initiatorId || (type === "demote" && v.id === vote.targetCityIndex);
    const participation = rand();
    if (!mustReply && participation < 0.17) return [];
    const delay = 30 + 220 * (i + rand()) / Math.max(1, participants.length);
    return [{ voterId: v.id, at: time + delay,
      abstain: !mustReply && participation < 0.33 }];
  });
  activeAllianceVotes.set(allianceId, vote);
  if (allianceId !== playerAlliance && allianceId !== "player-local") return vote;
  logBattle(`聯盟投票開啟：${vote.initiatorName} 發起「${vote.title}」（獨立城市 1 票、次等盟城 0.5 票），請至底部「聯盟」分頁投票！`, "ally", base);
  notify(`${vote.initiatorName} 發起「${vote.title}」，5 分鐘內可前往「聯盟」分頁投票。`);
  if (tab === "alliance") renderAllianceTab();
  return vote;
}
function getPlayerActiveVoteKey() {
  if (!playerDiplomacy.exitAt && playerAlliance != null && activeAllianceVotes.has(playerAlliance)) return playerAlliance;
  if (activeAllianceVotes.has("player-local")) return "player-local";
  return playerDiplomacy.exitAt ? null : playerAlliance;
}
function castPlayerAllianceVote(optionId) {
  const key = getPlayerActiveVoteKey();
  if (key == null) return false;
  const vote = activeAllianceVotes.get(key);
  if (!vote || vote.resolved || time >= vote.deadline) return false;
  syncAllianceVoterRoster(vote);
  if (!vote.voterRoster.some((v) => v.isPlayer) ||
      (optionId != null && !ballotChoices(vote).some((o) => o.id === optionId &&
        allianceBallotOptionEligible(vote, o)))) return false;
  if (optionId == null) delete vote.votes.player;
  else vote.votes.player = optionId;
  if (tab === "alliance") renderAllianceTab();
  renderAllianceVoteDialogContent();
  save();
  return true;
}
function advanceAllianceBallots(vote) {
  if (!vote.pending.length || vote.pending[0].at > time) return false;
  const eligible = new Set(getAllianceVoters(vote.allianceId).map((v) => v.id));
  let changed = false;
  while (vote.pending.length && vote.pending[0].at <= Math.min(time, vote.deadline)) {
    const pending = vote.pending.shift();
    const voter = vote.voterRoster.find((v) => v.id === pending.voterId);
    if (!voter || !eligible.has(voter.id)) continue;
    let choice = pending.abstain ? ABSTAIN_VOTE : pickAiVoteOption(voter, vote);
    if (!pending.abstain && vote.type === "attack" && voter.id !== vote.initiatorId &&
        rand() < 0.2) choice = REJECT_ATTACK;
    if (ballotChoices(vote).some((option) => option.id === choice)) {
      vote.votes[voter.id] = choice;
      changed = true;
    }
  }
  return changed;
}
function resolveAllianceVote(allianceId) {
  const vote = activeAllianceVotes.get(allianceId);
  if (!vote || vote.resolved || time < vote.deadline) return null;
  syncAllianceVoterRoster(vote, false);
  advanceAllianceBallots(vote);
  vote.resolved = true;
  const eligibleLeaders = vote.type === "leader"
    ? new Set(getAllianceVoters(allianceId).filter((v) => !v.isJunior).map((v) => v.id)) : null;
  const { totals, notVoted, excluded, excludedWeight } = computeVoteTally(vote);
  const gov = getAllianceGovernance(allianceId);
  const sorted = vote.options.filter((o) => !excluded.has(o.id) &&
    (!eligibleLeaders || eligibleLeaders.has(o.leaderId))).sort((a, b) => {
    const diff = (totals[b.id] ?? 0) - (totals[a.id] ?? 0);
    if (diff !== 0) return diff;
    const leaderChoice = gov?.leaderId != null ? vote.votes[gov.leaderId] : vote.votes[vote.initiatorId];
    if (a.id === leaderChoice) return -1;
    if (b.id === leaderChoice) return 1;
    return 0;
  });
  const votesCast = sorted.reduce((sum, opt) => sum + totals[opt.id], 0);
  const winner = votesCast > 0 ? sorted[0] : null;
  const tallySummary = sorted.map((o) => `${o.label} ${formatVoteScore(totals[o.id])}票`).join(" ／ ") +
    ` ／ 棄權 ${formatVoteScore(totals[ABSTAIN_VOTE])}票 ／ 未投 ${notVoted.length}城` +
    (excludedWeight ? ` ／ 失效選項 ${formatVoteScore(excludedWeight)}票未計` : "");
  activeAllianceVotes.delete(allianceId);
  if (gov) {
    gov.lastVoteAt = time;
    if (vote.type === "attack") gov.lastAttackVoteAt = time;
    if (vote.type === "governance" || vote.type === "leader") gov.lastConstitutionalVoteAt = time;
  }
  if (vote.type === "demote" && cities[vote.targetCityIndex]) cities[vote.targetCityIndex].lastDemoteVoteAt = time;
  const attackRejected = vote.type === "attack" && (!Number.isInteger(winner?.targetIndex) ||
    totals[REJECT_ATTACK] >= (totals[winner?.id] ?? 0));
  if (!winner || attackRejected) {
    if (allianceId === playerAlliance || allianceId === "player-local") {
      logBattle(`表決到期：「${vote.title}」未通過（${tallySummary}）。`, "info", base);
      notify(!winner ? "表決已截止，沒有有效贊成或反對票，維持現狀。" : "表決已截止，聯軍不出兵。");
      if (tab === "alliance") renderAllianceTab();
    }
    save();
    return { winner: null, totals, tallySummary };
  }

  if (vote.type === "demote") {
    const tc = cities[vote.targetCityIndex];
    if (!isDemotableAllianceCity(tc, allianceId, vote.initiatorId)) {
      logBattle(`降格表決中止：${tc?.name ?? "目標城市"}已失去原本的盟城資格。`, "info", tc ?? base);
      if (tab === "alliance") renderAllianceTab();
      save();
      return { winner: null, totals, tallySummary };
    }
    if (tc) {
      tc.lastDemoteVoteAt = time;
      const demoteScore = totals["demote"] ?? 0;
      const keepScore = totals["keep"] ?? 0;
      if (demoteScore >= keepScore) {
        // 過半或平票通過強制降格，但有一定機率觸發 30 秒抗命起義
        const playerAffiliate = tc.elevatedAlly && activePlayerAlly(tc) && allianceId === playerAlliance;
        if (playerAffiliate && rand() < 0.45) {
          restoreAffiliateAutonomy(tc);
          tc.demoteDefiance = true;
          triggerCityUprising(tc.index, null, true);
          logBattle(`抗命起義：聯盟表決通過降格 ${tc.name}（${tallySummary}），但該城拒絕交權並舉兵抗命！30 秒內壓制即可降格，否則將保住 1 票升格地位！`, "warn", tc);
        } else {
          if (playerAffiliate) restoreAffiliateAutonomy(tc);
          tc.elevatedAlly = false;
          tc.aiElevatedAlly = false;
          tc.demoteDefiance = false;
          logBattle(`降格生效：表決通過（${tallySummary}），${tc.name} 接受降格並恢復為次等盟城（0.5 票）。`, "ally", tc);
          if (tc.owned) notify(`${tc.name} 已接受強制降格，票權恢復為 0.5 票。`);
        }
      } else {
        logBattle(`降格否決：表決未過半（${tallySummary}），${tc.name} 維持升格獨立盟城（1 票）地位！`, "info", tc);
        if (tc.owned) notify(`強制降格 ${tc.name} 表決未過半，維持 1 票升格地位。`);
      }
    }
    updateTarget();
    if (tab === "alliance") renderAllianceTab();
    save();
    return { winner, totals, tallySummary };
  }
  if (!gov) return null;

  if (vote.type === "attack") {
    gov.lastAttackVoteAt = time;
    const targetIdx = winner.targetIndex;
    deployAllianceJointReserve(allianceId, targetIdx);
    const targetCity = cities[targetIdx];
    if (targetCity) {
      if (allianceId === playerAlliance) {
        const allies = cities.map((c, i) => ({ city: c, index: i }))
          .filter(({ city }) => !city.owned && playerAllied(city) && !isJuniorAlliedCity(city));
        const replies = allies.map(({ city, index }) => {
          const cnt = dispatchAlliedWar(index, targetIdx, false);
          return cnt ? `${city.name}派出 ${cnt} 支` : null;
        }).filter(Boolean);
        logBattle(`聯盟表決通過：以「${tallySummary}」決議聯軍攻打 ${targetCity.name}${replies.length ? `（${replies.join("、")}）` : "（共管軍的動員進度可在聯盟分頁查看）"}！`, "ally", targetCity);
        notify(`聯盟投票通過：聯軍目標鎖定 ${targetCity.name}（${formatVoteScore(totals[winner.id] ?? 0)} 票勝出）！`);
      } else {
        const attackers = cities.filter((c) => !c.owned && c.allianceId === allianceId && !isJuniorAlliedCity(c) &&
          !rivalMissions.has(c.index) && !(typeof cityDiplomacy === "function" && cityDiplomacy(c).exitAt));
        attackers.sort((a, b) => Number(b.index === gov.leaderId) - Number(a.index === gov.leaderId) ||
          Math.hypot(a.x - targetCity.x, a.z - targetCity.z) - Math.hypot(b.x - targetCity.x, b.z - targetCity.z));
        const targetIsland = cityIsland(targetCity);
        for (const lead of attackers) {
          const guards = rivalGuards(lead.index).filter((g) => specs[g.type].damage > 0 && g.ammo >= 1 &&
            (specs[g.type].domain === "air" || cityIsland(g) === targetIsland));
          if (guards.some((g) => !specs[g.type].antiAir)) {
            const squad = [...guards.filter((g) => !specs[g.type].antiAir), ...guards.filter((g) => specs[g.type].antiAir)];
            for (const g of squad.slice(0, 4)) { g.mode = "rivalAttack"; g.target = targetIdx; }
            rivalMissions.set(lead.index, {
              source: lead.index, target: targetIdx, phase: "attack",
              startedAt: time, attritionSpent: 0, deadline: time + 999999,
              playerTarget: !!targetCity.owned,
            });
            logBattle(`敵盟表決開戰：${lead.name} 所屬聯盟表決通過（${tallySummary}），集結聯軍進攻 ${targetCity.name}！`, targetCity.owned ? "warn" : "info", targetCity);
            break;
          }
        }
      }
    }
  } else if (vote.type === "governance") {
    gov.lastConstitutionalVoteAt = time;
    if (winner.id === "federation") {
      gov.mode = "federation";
      gov.leaderId = null;
      gov.leaderIndex = null;
      logBattle(`聯盟體制表決通過：採行「聯邦自治制（平分權力）」（${tallySummary}）！`, "ally", base);
      if (allianceId === playerAlliance) notify("聯盟表決通過：改行「聯邦自治制（平分權力）」。");
    } else {
      const aiMembers = cities.filter((c) => !c.owned && c.allianceId === allianceId);
      const picked = electAllianceLeader(aiMembers, allianceId === playerAlliance);
      gov.mode = "hegemony";
      gov.leaderId = picked ? picked.id : null;
      gov.leaderIndex = Number.isInteger(gov.leaderId) ? gov.leaderId : null;
      const lName = allianceLeaderName(allianceId) ?? "盟主";
      logBattle(`聯盟體制表決通過：採行「首領制」，由 ${lName} 擔任首領（${tallySummary}）！`, "ally", Number.isInteger(gov.leaderIndex) ? cities[gov.leaderIndex] : base);
      if (allianceId === playerAlliance) notify(`聯盟表決通過：採行「首領制」，首領為 ${lName}。`);
    }
  } else if (vote.type === "leader") {
    gov.lastConstitutionalVoteAt = time;
    gov.mode = "hegemony";
    gov.leaderId = winner.leaderId;
    gov.leaderIndex = Number.isInteger(winner.leaderId) ? winner.leaderId : null;
    const lName = allianceLeaderName(allianceId) ?? winner.label;
    logBattle(`聯盟首領改選結果：${lName} 當選新任聯盟首領（${tallySummary}）！`, "ally", Number.isInteger(gov.leaderIndex) ? cities[gov.leaderIndex] : base);
    if (allianceId === playerAlliance) notify(`聯盟首領表決完成：由 ${lName} 當選聯盟首領！`);
  }
  updateTarget();
  if (tab === "alliance") renderAllianceTab();
  save();
  return { winner, totals, tallySummary };
}
function updateActiveAllianceVotes() {
  if (resetting) return;
  for (const [aid, vote] of [...activeAllianceVotes.entries()]) {
    if (vote.resolved) { activeAllianceVotes.delete(aid); continue; }
    if (time < vote.deadline) {
      let rosterChanged = false, choicesChanged = false;
      if (time >= (vote.nextRosterCheckAt ?? 0) || vote.deadline - time <= 0.5) {
        vote.nextRosterCheckAt = time + 0.5;
        rosterChanged = syncAllianceVoterRoster(vote);
        if (vote.type === "attack" && aid === playerAlliance) {
          const optionState = vote.options.map((o) => allianceBallotOptionEligible(vote, o) ? "1" : "0").join("");
          choicesChanged = vote.optionState !== optionState;
          vote.optionState = optionState;
        }
      }
      const ballotChanged = advanceAllianceBallots(vote);
      if ((rosterChanged || ballotChanged || choicesChanged) && (aid === playerAlliance || aid === "player-local")) {
        if (tab === "alliance") renderAllianceTab();
        renderAllianceVoteDialogContent();
        save();
      }
      if (aid === playerAlliance || aid === "player-local") updateVoteCountdown(vote);
    } else {
      resolveAllianceVote(aid);
      const dlg = $("#alliance-vote-dialog");
      if (dlg?.open && (aid === playerAlliance || aid === "player-local") &&
          $("#alliance-vote-subtitle")?.dataset.activeVoteId === String(vote.id)) dlg.close();
    }
  }
  updateAllianceJointReserves();
}

function isPlayerReserveCombatUnit(unit) {
  return !unit.enemy && !unit.dead && !unit.allyTroop && unit.autonomousHome == null && specs[unit.type]?.damage > 0;
}
function eligibleReserveCity(city) {
  return !!city && !city.owned && city.allianceId != null && !city.uprising && !city.abandoned &&
    !cityDiplomacy(city).exitAt;
}
function playerReserveMinimumRequired() {
  return playerAlliance != null && !playerDiplomacy.exitAt &&
    cities.some(c => c.allianceId === playerAlliance && eligibleReserveCity(c));
}
function reserveIsHealthy(unit) {
  return !unit.dead && !unit.disabled && !unit.beingTowed && !unit.recoveryTransport &&
    !unit.rtb && !["disabled", "repair", "resupply"].includes(unit.mode) &&
    unit.ammo >= 1 && unit.hp > unit.max * .35;
}
function reserveCanBeAssigned(unit) {
  return reserveIsHealthy(unit) && !unit.ferry && !unit.ferryStage && !unit.allianceOrderLocked && !unit.resourceTarget &&
    !(unit.safePassageUntil > time) && !unit.rally && ["idle", "guard"].includes(unit.mode);
}
function reserveFulfilsMinimum(unit, allianceId) {
  return unit.alliedReserve && reserveIsHealthy(unit) && (reserveCanBeAssigned(unit) ||
    unit.allianceOrderLocked && unit.allianceOrderId === allianceId && allianceJointTargets.has(allianceId));
}
function reserveCap(count) {
  return count ? Math.max(1, Math.floor(count * ALLIED_RESERVE_MAX_RATIO)) : 0;
}
function assignAllyReserve(unit) {
  unit.alliedReserve = true;
  unit.alliedReserveLockedUntil = time + ALLIED_RESERVE_LOCK_SECONDS;
}
function getWithdrawablePlayerReserves(reserved, opActive) {
  if (opActive) return [];
  const unlocked = reserved.filter(u => !u.allianceOrderLocked && time >= (u.alliedReserveLockedUntil ?? 0));
  if (!playerReserveMinimumRequired() || !unlocked.length) return unlocked;
  const contributors = reserved.filter(u => reserveFulfilsMinimum(u, playerAlliance));
  const mustKeep = contributors.length ? contributors : reserved;
  // 已鎖定且仍可履行義務的部隊不用再扣第二支；否則保留一支。
  if (mustKeep.some(u => !unlocked.includes(u))) return unlocked;
  return unlocked.filter(u => u !== mustKeep[0]);
}
function reserveCapacityDelta(count) {
  return Math.round(count * (1 - ALLIED_RESERVE_WEIGHT) * 10) / 10;
}
function getPlayerAlliedReserveStats() {
  const combat = units.filter(isPlayerReserveCombatUnit);
  const reserved = combat.filter((u) => u.alliedReserve);
  const maxAllowed = reserveCap(combat.length);
  const opActive = playerAlliance != null && allianceJointTargets.has(playerAlliance);
  const unlocked = getWithdrawablePlayerReserves(reserved, opActive);
  const ready = combat.filter(u => !u.alliedReserve && reserveCanBeAssigned(u)).length;
  const required = playerReserveMinimumRequired();
  const missing = required && !reserved.some(u => reserveFulfilsMinimum(u, playerAlliance));
  const members = cities.filter(c => c.allianceId === playerAlliance && eligibleReserveCity(c));
  const memberIds = new Set(members.map(c => c.index));
  const contributing = new Set();
  let aiReserved = 0;
  for (const u of units) {
    if (u.dead || !u.alliedReserve) continue;
    const index = u.allyTroop ? u.allyHome : u.enemy ? u.guardCity : null;
    if (!memberIds.has(index)) continue;
    aiReserved++;
    if (specs[u.type]?.damage > 0 && reserveFulfilsMinimum(u, playerAlliance)) contributing.add(index);
  }
  const missingCities = members.filter(c => !contributing.has(c.index));
  return { total: combat.length, reserved: reserved.length, maxAllowed, unlocked: unlocked.length,
    releasedCapacity: reserveCapacityDelta(unlocked.length),
    opActive, required, missing, missingCities, ready: Math.max(0, Math.min(ready, maxAllowed - reserved.length)), aiReserved };
}
function openAlliedReservePicker() {
  const {ready} = getPlayerAlliedReserveStats();
  if (playerAlliance == null || !ready) return notify("目前沒有可編入盟軍備戰的待命部隊。");
  const dialog = $("#allied-reserve-dialog");
  const count = $("#allied-reserve-count");
  count.innerHTML = "";
  for (let n=1; n<=ready; n++) {
    const option = document.createElement("option");
    option.value = String(n);
    option.textContent = `${n} 支`;
    count.append(option);
  }
  count.value = "1";
  dialog.showModal();
}
function commitUnitsToAlliedReserve(requested = 1) {
  if (playerDiplomacy.exitAt) return notify("撤離期間不能再編入共管軍。");
  if (playerAlliance == null) return notify("需先加入聯盟才能編入盟軍備戰部隊。");
  const combat = units.filter(isPlayerReserveCombatUnit);
  const maxAllowed = reserveCap(combat.length);
  const current = combat.filter((u) => u.alliedReserve).length;
  const slots = Math.min(Math.max(0, maxAllowed - current),
    Number.isInteger(requested) ? Math.max(0, requested) : 1);
  if (slots <= 0) return notify(`已達盟軍備戰上限（最多 ${Math.round(ALLIED_RESERVE_MAX_RATIO * 100)}% 部隊，目前 ${current}/${maxAllowed} 支）。`);
  const candidates = combat.filter(u => !u.alliedReserve && reserveCanBeAssigned(u)).slice(0, slots);
  if (!candidates.length) return notify("目前沒有可編入盟軍備戰的可用作戰部隊。");
  for (const u of candidates) assignAllyReserve(u);
  const activeOp = allianceJointTargets.get(playerAlliance);
  if (activeOp) deployAllianceJointReserve(playerAlliance, activeOp.targetIndex);
  logBattle(`盟軍備戰：我方將 ${candidates.length} 支部隊編入聯盟共管軍（權重降為 70%，聯盟作戰時強制優先服從聯盟指令）！`, "ally", base);
  notify(`已將 ${candidates.length} 支部隊編入盟軍備戰（佔編制權重 70%，60 秒內不可撤出）。`);
  updateUI();
  save();
}
$("#allied-reserve-confirm")?.addEventListener("click", () => {
  commitUnitsToAlliedReserve(Number($("#allied-reserve-count").value));
  $("#allied-reserve-dialog").close();
});

function releaseUnitsFromAlliedReserve() {
  const opActive = playerAlliance != null && allianceJointTargets.has(playerAlliance);
  if (opActive) return notify("聯盟聯合進攻作戰進行中，目前不可撤回備戰部隊。");
  const reserved = units.filter((u) => isPlayerReserveCombatUnit(u) && u.alliedReserve);
  if (!reserved.length) return notify("目前沒有編入盟軍備戰的我方部隊。");
  const unlocked = getWithdrawablePlayerReserves(reserved, opActive);
  if (!unlocked.length) return notify(playerReserveMinimumRequired() && reserved.length === 1
    ? "正式聯盟至少要保留 1 支可用部隊；退盟可解除共管義務。" : "盟軍備戰部隊尚在編入冷卻期內，或仍在執行聯軍任務。");
  for (const u of unlocked) {
    u.alliedReserve = false;
    u.alliedReserveLockedUntil = 0;
  }
  notify(`已撤回 ${unlocked.length} 支自有部隊；編制占用增加 ${reserveCapacityDelta(unlocked.length)}。`);
  updateUI();
  save();
  return unlocked.length;
}
function jointReserveMember(unit, allianceId) {
  if (allianceId === playerAlliance && isPlayerReserveCombatUnit(unit))
    return !(typeof playerDiplomacy !== "undefined" && playerDiplomacy.exitAt);
  const home = cities[unit.allyTroop ? unit.allyHome : unit.guardCity];
  return !!home && !home.owned && home.allianceId === allianceId && (unit.allyTroop || unit.enemy) &&
    !(typeof cityDiplomacy === "function" && cityDiplomacy(home).exitAt);
}
function activeJointUnitOrder(unit) {
  return unit?.allianceOrderLocked && jointReserveMember(unit, unit.allianceOrderId)
    ? allianceJointTargets.get(unit.allianceOrderId) : null;
}
function activeJointRivalMission(unit) {
  const order = activeJointUnitOrder(unit);
  return order && order.targetIndex === unit.target ? order : rivalMissions.get(unit.guardCity);
}
function jointUnitAtFront(unit, target) {
  if (unit.ferry || unit.target !== target.index ||
      !["attack", "suppress", "rivalAttack"].includes(unit.mode)) return false;
  const spec = specs[unit.type];
  return (spec.domain !== "land" || cityIsland(unit) === cityIsland(target)) &&
    Math.hypot(unit.x - target.x, unit.z - target.z) <= Math.max(16, spec.range + (spec.domain === "sea" ? 0 : 4));
}
function getAllianceJointOrderStatus(allianceId) {
  const op = allianceJointTargets.get(allianceId);
  if (!op) return null;
  const target = cities[op.targetIndex];
  let boarding = 0, traveling = 0, engaged = 0, waiting = 0;
  for (const u of units) {
    if (u.dead || u.disabled || u.allianceOrderId !== allianceId || !u.allianceOrderLocked) continue;
    if (u.ferry?.ferryStage === "boarding" || u.ferry?.ferryStage === "pickup") boarding++;
    else if (u.ferry?.ferryStage && !u.ferry.ferryStage.startsWith("return")) traveling++;
    else if (jointUnitAtFront(u, target)) engaged++;
    else if (u.target === op.targetIndex && ["attack", "suppress", "rivalAttack"].includes(u.mode)) traveling++;
    else waiting++;
  }
  const sent = boarding + traveling + engaged;
  const phases = [engaged ? `前線 ${engaged} 支` : "", boarding ? `登船中 ${boarding} 支` : "",
    traveling ? `前往目標途中 ${traveling} 支` : "", waiting ? `等待航線、運輸或整補 ${waiting} 支` : ""];
  const status = phases.filter(Boolean).join("，") || "等待可用共管軍";
  return { targetIndex: op.targetIndex, status, sent, boarding, traveling, engaged, waiting, locked: sent + waiting };
}
function startAiJointFerry(ship, cargo, allianceId, targetIndex) {
  const cap = ship.type === "landing" ? 3 : ship.type === "supplyship" ? 4 : 8;
  cargo = cargo.slice(0, cap);
  Object.assign(ship, { mode: "ferry", ferryStage: "boarding", ferryDestination: targetIndex,
    ferryJointOrderId: allianceId, progressWatch: null });
  for (const unit of cargo) Object.assign(unit, { mode: "embarking", ferry: ship, target: targetIndex,
    progressWatch: null, rally: false, formation: null });
  return cargo.length;
}
function dispatchJointOrder(allianceId, op) {
  const target = cities[op.targetIndex];
  const waitingPlayer = [], waitingAi = new Map(), threatenedOrigins = new Map();
  let dispatched = 0;
  for (const u of units) {
    if (!u.alliedReserve || u.dead || u.disabled || !jointReserveMember(u, allianceId)) continue;
    if (u.allianceOrderLocked && u.allianceOrderId !== allianceId) continue;
    const spec = specs[u.type];
    if (!(spec?.damage > 0) || !["idle", "guard"].includes(u.mode) || u.safePassageUntil > time) continue;
    if (u.ferry || u.ferryStage || u.rtb || u.ammo < 1 || u.hp <= u.max * 0.35) continue;
    if (spec.domain === "sea" && (!target.navalPosition ||
        Math.hypot(target.x - target.navalPosition.x, target.z - target.navalPosition.z) > navalSupportRange(u.type))) continue;
    const home = cities[u.allyTroop ? u.allyHome : u.guardCity];
    if (u.enemy) {
      if (!threatenedOrigins.has(home.index)) threatenedOrigins.set(home.index, cityUnderAttack(home.index));
      if (threatenedOrigins.get(home.index)) continue;
    }
    const overseas = spec.domain === "land" && cityIsland(u) !== cityIsland(target);
    if (overseas && u.allyTroop) continue;
    clearReserveVisit(u);
    Object.assign(u, { allianceOrderLocked: true, allianceOrderId: allianceId, rally: false, formation: null });
    if (overseas) {
      if (u.enemy) {
        if (cityIsland(u) === cityIsland(home)) {
          const cargo = waitingAi.get(home.index) ?? [];
          cargo.push(u);
          waitingAi.set(home.index, cargo);
        }
      } else {
        u.mode = "idle";
        u.target = u.guardCity = null;
        waitingPlayer.push(u);
      }
      continue;
    }
    if (allianceId === playerAlliance && u.enemy) {
      u.allyTroop = true;
      u.allyHome = u.guardCity;
      u.enemy = false;
      u.reserveCity = undefined;
    }
    Object.assign(u, { mode: u.enemy ? "rivalAttack" : "attack", target: op.targetIndex,
      stationAnchor: null, resumeTarget: null });
    if (!u.enemy) u.guardCity = null;
    dispatched++;
  }
  if (waitingPlayer.length && typeof sendFerry === "function") {
    const count = sendFerry(op.targetIndex, true, 8, false, false, { jointOrderId: allianceId, units: waitingPlayer });
    if (Number.isInteger(count)) dispatched += count;
  }
  for (const [home, cargo] of waitingAi) {
    const ship = units.find((v) => v.enemy && v.guardCity === home && !v.dead && !v.disabled &&
      isFerry(v) && v.mode === "guard" && !v.ferryStage && !v.allianceOrderLocked);
    if (ship) dispatched += startAiJointFerry(ship, cargo, allianceId, op.targetIndex);
  }
  if (dispatched > 0) {
    op.lastProgressAt = time;
    if (allianceId === playerAlliance) logBattle(
      `盟軍備戰動員：${dispatched} 支共管軍已接到 ${target.name} 的出發命令；前往或登船途中不可改派。`,
      "ally", target);
  }
  return dispatched;
}
function deployAllianceJointReserve(allianceId, targetIndex) {
  if (!Number.isInteger(allianceId) || !allianceAttackTargetEligible(allianceId, targetIndex)) return 0;
  if (allianceId === playerAlliance && typeof playerDiplomacy !== "undefined" && playerDiplomacy.exitAt) return 0;
  let op = allianceJointTargets.get(allianceId);
  if (op?.targetIndex !== targetIndex && op) return 0;
  if (!op) {
    op = { targetIndex, target: targetIndex, phase: "attack", startedAt: time, lastProgressAt: time,
      playerTarget: cities[targetIndex].owned, nextCheckAt: time + 2, observations: new WeakMap() };
    allianceJointTargets.set(allianceId, op);
  }
  return dispatchJointOrder(allianceId, op);
}
function clearJointUnitLock(unit) {
  unit.allianceOrderLocked = false;
  unit.allianceOrderId = undefined;
}
function finishAllianceJointOrder(allianceId, reason) {
  const op = allianceJointTargets.get(allianceId);
  if (!op) return;
  allianceJointTargets.delete(allianceId);
  const target = cities[op.targetIndex];
  for (const ship of units) {
    if (ship.ferryJointOrderId !== allianceId) continue;
    if (ship.enemy && ship.ferryStage === "aidStandby") {
      const cargo = units.filter((u) => !u.dead && !u.disabled && u.enemy && u.allianceOrderId === allianceId &&
        u.guardCity === ship.guardCity && specs[u.type].domain === "land" && cityIsland(u) === cityIsland(target));
      for (const unit of cargo) Object.assign(unit, { mode: "embarking", ferry: ship, target: null });
      ship.ferryStage = cargo.length ? "pickup" : "returnDock";
    } else if (ship.ferryStage && !ship.ferryStage.startsWith("return")) recallFerry(ship);
  }
  for (const u of units) {
    if (u.allianceOrderId !== allianceId) continue;
    clearJointUnitLock(u);
    if (u.ferry || u.ferryStage || u.dead || u.disabled) continue;
    if (u.allyTroop) returnAlliedTroop(u);
    else if (u.enemy && u.mode === "rivalAttack") Object.assign(u, { mode: "guard", target: null });
    else if (u.target === op.targetIndex || u.resumeTarget === op.targetIndex) recallUnit(u);
  }
  if (allianceId === playerAlliance && target) {
    logBattle(`聯軍決議結束：${target.name} · ${reason}。共管軍已解除命令鎖定。`, "ally", target);
    notify(`${target.name}聯軍決議結束：${reason}。`);
  }
  save();
}
function updateAllianceJointReserves() {
  for (const [aid, op] of allianceJointTargets) {
    const target = cities[op.targetIndex];
    if (!allianceAttackTargetEligible(aid, op.targetIndex)) {
      finishAllianceJointOrder(aid, "目標已控制或完成停火");
      continue;
    }
    if (time < op.nextCheckAt) continue;
    op.nextCheckAt = time + 2;
    if (!getAllianceGovernance(aid)) {
      finishAllianceJointOrder(aid, "聯盟已無法維持決議");
      continue;
    }
    let madeProgress = op.targetHp > target.hp || op.targetFort > target.fort;
    op.playerTarget = target.owned;
    op.targetHp = target.hp;
    op.targetFort = target.fort;
    for (const u of units) {
      if (u.allianceOrderId !== aid) continue;
      if (!jointReserveMember(u, aid)) {
        const evacuation = u.enemy && !u.ferry && cityIsland(u) !== cityIsland(cities[u.guardCity] ?? target) &&
          units.find((ship) => ship.ferryJointOrderId === aid && ship.guardCity === u.guardCity &&
            ["aidStandby", "pickup"].includes(ship.ferryStage));
        clearJointUnitLock(u);
        if (evacuation) {
          Object.assign(u, {mode:"embarking", ferry:evacuation, target:null});
          evacuation.ferryStage = "pickup";
        } else if (!u.ferry) {
          if (u.allyTroop) returnAlliedTroop(u);
          else if (u.enemy && u.mode === "rivalAttack") Object.assign(u, {mode:"guard",target:null});
          else if (!u.enemy && u.target === op.targetIndex) recallUnit(u);
        } else if (!u.ferry.ferryStage?.startsWith("return")) recallFerry(u.ferry);
        continue;
      }
      if (u.dead || u.disabled) continue;
      const tracked = u.ferry?.ferryStage?.startsWith("return") ? u : (u.ferry ?? u);
      const onFront = jointUnitAtFront(u, target);
      const prev = op.observations.get(u);
      if (prev && ((tracked === u && !u.ferry && u.target === op.targetIndex &&
          Math.hypot(u.x - target.x, u.z - target.z) < prev.distance - 1.5) ||
          (u.ferry === tracked && (Math.hypot(tracked.x - prev.x, tracked.z - prev.z) > 1.5 ||
            (u.mode === "embarking" && Math.hypot(u.x - prev.ux, u.z - prev.uz) > 1.5))) ||
          tracked.ferryStage !== prev.stage || (onFront && !prev.onFront) ||
          (u.lastCombatAt ?? -1) > (prev.lastCombatAt ?? -1))) madeProgress = true;
      op.observations.set(u, { x:tracked.x, z:tracked.z, stage:tracked.ferryStage, ux:u.x, uz:u.z,
        distance:Math.hypot(u.x - target.x, u.z - target.z), onFront, lastCombatAt:u.lastCombatAt });
    }
    if (madeProgress) op.lastProgressAt = time;
    if (time - op.startedAt >= JOINT_ORDER_MAX_SECONDS) {
      finishAllianceJointOrder(aid, "達作戰時限，已停止推進");
    } else if (time - op.lastProgressAt >= JOINT_ORDER_STALL_SECONDS) {
      const status = getAllianceJointOrderStatus(aid);
      finishAllianceJointOrder(aid, status.waiting && !status.sent ? "未能取得可用運輸、航線或兵力"
        : !status.locked ? "無可用部隊繼續作戰" : "戰線無進展，已停止推進");
    } else dispatchJointOrder(aid, op);
  }
}
const RESERVE_VISIT_DWELL = 24;
const RESERVE_VISIT_RETRY = 18;
let nextReserveVisitCheck = 0;
let reserveVisitCursor = 0;
function isFormalVisitCity(city, allianceId) {
  if (city?.index === PLAYER_HQ_DEFENSE)
    return allianceId != null && allianceId === playerAlliance && !playerDiplomacy.exitAt;
  return eligibleReserveCity(city) && city.allianceId === allianceId && !isJuniorAlliedCity(city);
}
function clearReserveVisit(unit) {
  if (!unit.reserveVisit) return;
  unit.reserveVisit = null;
  unit.landAvoidance = null;
  unit.reserveVisitRetryAt = time + RESERVE_VISIT_RETRY;
}
function reserveVisitAlliance(unit) {
  if (!unit.alliedReserve || unit.allyTroop || specs[unit.type]?.domain !== "land") return null;
  if (isPlayerReserveCombatUnit(unit)) return playerDiplomacy.exitAt ? null : playerAlliance;
  const home = cities[unit.guardCity];
  return isFormalVisitCity(home, home?.allianceId) ? home.allianceId : null;
}
function visitSiteQuiet(city) {
  return !city || (!city.uprising && !city.abandoned && !raidedCitySet.has(city.index) &&
    !(city.alliedDefenseDamageUntil > time) && !(city.retaliationUntil > time));
}
function canVisitWithReserve(unit, allianceId) {
  return allianceId != null && !allianceJointTargets.has(allianceId) &&
    // 玩家指定駐防是持續命令，不因冷卻結束而被和平巡訪取代。
    (unit.enemy || unit.mode === "idle") &&
    reserveCanBeAssigned(unit) && !(unit.guardReturning && !unit.reserveVisit) &&
    unit.target == null && unit.resumeTarget == null && !unit.tow && !unit.resourceTarget &&
    !unit.recoveryMission && !unit.formation && !unit.returnHub &&
    unit.hp >= unit.max - 0.01 && unit.ammo >= specs[unit.type].ammo - 0.01 &&
    time - (unit.lastCombatAt ?? -Infinity) >= 8 && visitSiteQuiet(cities[unit.guardCity]);
}
function scheduleReserveVisits() {
  if (time < nextReserveVisitCheck || !units.length) return;
  nextReserveVisitCheck = time + 4;
  const threats = new Map();
  const threatened = (index) => {
    if (index == null) return false;
    if (!threats.has(index)) threats.set(index, cityUnderAttack(index));
    return threats.get(index);
  };
  const occupiedTours = new Set(), choices = [];
  for (const u of units) {
    const tour = u.reserveVisit;
    if (!tour) continue;
    const aid = reserveVisitAlliance(u), dest = alliedDefenseDestination(tour.cityIndex);
    if (!canVisitWithReserve(u, aid) || !isFormalVisitCity(dest, aid) ||
        threatened(dest.index) || threatened(u.enemy || u.guardCity != null ? u.guardCity : PLAYER_HQ_DEFENSE)) {
      clearReserveVisit(u);
    } else {
      occupiedTours.add(u.enemy ? u.guardCity : "player");
    }
  }
  for (let i = 0; i < units.length; i++) {
    const u = units[(i + reserveVisitCursor) % units.length];
    if (!u.alliedReserve || (u.reserveVisit && !(u.reserveVisit.dwellUntil <= time)) ||
        time < (u.reserveVisitRetryAt ?? -Infinity)) continue;
    const aid = reserveVisitAlliance(u), origin = u.enemy ? u.guardCity : "player";
    if ((!u.reserveVisit && occupiedTours.has(origin)) || !canVisitWithReserve(u, aid)) continue;
    if (threatened(u.enemy || u.guardCity != null ? u.guardCity : PLAYER_HQ_DEFENSE)) continue;
    const island = cityIsland(u);
    if (!island) continue;
    const last = u.reserveVisit?.cityIndex ?? u.lastReserveVisitCity ?? u.guardCity ?? PLAYER_HQ_DEFENSE;
    choices.push({u, aid, origin, island, last});
    if (choices.length >= 10) break;
  }
  let plans = 0;
  for (const {u, aid, origin, island, last} of choices) {
    if (plans >= 3) break;
    if (!u.reserveVisit && occupiedTours.has(origin)) continue;
    const stops = cities.filter(c => isFormalVisitCity(c, aid) && cityIsland(c) === island);
    if (!stops.length) continue;
    const hq = headquartersDefenseSite();
    if (isFormalVisitCity(hq, aid) && cityIsland(hq) === island) stops.unshift(hq);
    const stopAfter = stops.findIndex(c => c.index === (u.reserveVisitScanAfter ?? last)) + 1;
    const clockwise = stops.slice(stopAfter).concat(stops.slice(0, stopAfter)).filter(c => c.index !== last);
    let started = false;
    for (const dest of clockwise.slice(0, 4)) {
      u.reserveVisitScanAfter = dest.index;
      if (!visitSiteQuiet(dest) || threatened(dest.index) ||
          (dest.index === u.failedReserveVisitCity && time < u.failedReserveVisitUntil)) continue;
      const point = findLandGuardPost(u, dest, Math.atan2(u.z - dest.z, u.x - dest.x), 12);
      if (Math.hypot(u.x - point.x, u.z - point.z) < 8) continue;
      if (landAvoidanceWaypoint(u, point.x, point.z, null, dest) === u) continue;
      u.reserveVisit = { allianceId:aid, cityIndex:dest.index, x:point.x, z:point.z,
        checkedAt:time, progressX:u.x, progressZ:u.z };
      u.guardReturning = false;
      u.reserveVisitScanAfter = null;
      occupiedTours.add(origin);
      plans++;
      started = true;
      break;
    }
    if (!started) u.reserveVisitRetryAt = time + RESERVE_VISIT_RETRY;
  }
  reserveVisitCursor = (reserveVisitCursor + 11) % units.length;
}
function reserveVisitMovement(unit, nearbyHostile) {
  const visit = unit.reserveVisit;
  if (!visit) return null;
  const aid = reserveVisitAlliance(unit), dest = alliedDefenseDestination(visit.cityIndex);
  if (!canVisitWithReserve(unit, aid) || aid !== visit.allianceId || !isFormalVisitCity(dest, aid) ||
      !visitSiteQuiet(dest) || nearbyHostile || cityIsland(unit) !== cityIsland(dest)) {
    clearReserveVisit(unit);
    return null;
  }
  if (visit.dwellUntil != null || Math.hypot(unit.x - visit.x, unit.z - visit.z) <= 4) {
    if (visit.dwellUntil == null) {
      visit.dwellUntil = time + RESERVE_VISIT_DWELL;
      unit.lastReserveVisitCity = dest.index;
      unit.landAvoidance = null;
    }
    return { dest, x:unit.x, z:unit.z };
  }
  if (time - visit.checkedAt >= 12) {
    if (Math.hypot(unit.x - visit.progressX, unit.z - visit.progressZ) < 2) {
      unit.failedReserveVisitCity = dest.index;
      unit.failedReserveVisitUntil = time + 90;
      clearReserveVisit(unit);
      return null;
    }
    Object.assign(visit, { checkedAt:time, progressX:unit.x, progressZ:unit.z });
  }
  return { dest, x:visit.x, z:visit.z };
}
function ensureReserveMinimum(combat, cap, allianceId) {
  if (combat.some(u => reserveFulfilsMinimum(u, allianceId))) return false;
  const candidate = combat.find(u => !u.alliedReserve && reserveCanBeAssigned(u));
  if (!candidate || !cap) return false;
  const toReplace = combat.filter(u => u.alliedReserve).length - cap + 1;
  if (toReplace > 0) {
    // 失格名額可移交給健康替補；已在進行聯軍任務的部隊不解除鎖定。
    const unavailable = combat.filter(u => u.alliedReserve && !u.allianceOrderLocked);
    if (unavailable.length < toReplace) return false;
    for (const u of unavailable.slice(0, toReplace)) {
      u.alliedReserve = false;
      u.alliedReserveLockedUntil = 0;
    }
  }
  assignAllyReserve(candidate);
  return true;
}
function syncAiAlliedReserves(alliance = null, minimumOnly = false) {
  const groups = new Map(), roster = new Map();
  const allMembers = cities.filter(eligibleReserveCity);
  for (const c of allMembers) {
    const members = groups.get(c.allianceId) ?? [];
    members.push(c);
    groups.set(c.allianceId, members);
  }
  for (const unit of units) {
    if (unit.dead || !(specs[unit.type]?.damage > 0)) continue;
    const index = unit.allyTroop ? unit.allyHome : unit.enemy ? unit.guardCity : null;
    if (index == null) continue;
    const combat = roster.get(index) ?? [];
    combat.push(unit);
    roster.set(index, combat);
  }
  let changed = false;
  const playerActive = playerAlliance != null && !playerDiplomacy.exitAt && groups.has(playerAlliance);
  if (playerActive && (alliance == null || alliance === playerAlliance)) {
    const combat = units.filter(isPlayerReserveCombatUnit);
    changed = ensureReserveMinimum(combat, reserveCap(combat.length), playerAlliance);
  }
  for (const [id, members] of groups) {
    if (alliance != null && id !== alliance || members.length < 2 && !(playerActive && id === playerAlliance)) continue;
    for (const c of members) {
      const combat = roster.get(c.index) ?? [];
      const cap = reserveCap(combat.filter(u => !u.disabled).length);
      changed = ensureReserveMinimum(combat, cap, id) || changed;
      // 捐編一支不代表離城。出征仍檢查本城遇襲；額外捐編仍保留兩支守軍。
      if (minimumOnly || cityUnderAttack(c.index) || cap <= 1) continue;
      const guards = combat.filter(u => u.enemy && u.guardCity === c.index && u.mode === "guard" &&
        (reserveCanBeAssigned(u) || reserveFulfilsMinimum(u,id)));
      const goal = Math.min(cap, guards.length - 2, c.stock >= 120 ? 2 : 1);
      let current = combat.filter(u => u.alliedReserve).length;
      for (const guard of guards) {
        if (current >= goal) break;
        if (guard.alliedReserve || !reserveCanBeAssigned(guard)) continue;
        assignAllyReserve(guard);
        current++;
        changed = true;
      }
    }
  }
  if (changed && tab === "alliance") renderAllianceTab();
  return changed;
}
function activateAffiliateCity(city, joinAlliance = true) {
  if (!city.owned || !city.autonomous || city.outpost || city.abandoned || city.uprising) return false;
  // 轉成真正由城市自行管理的盟城，與普通盟城共用外交、軍事與經濟流程。
  if (joinAlliance && playerAlliance == null && !cities.some((_, i) => !cities.some((c) => c.allianceId === i))) return false;
  // 港防艦沿用同一艘船和泊位，不能當成陸軍名冊補員。
  demobilizeAutonomousGarrison(city.index, true);
  won = false;
  Object.assign(city, {owned:false, autonomous:false, outpost:false, elevatedAlly:true,
    aiOutpost:false, aiSubordinate:false, aiElevatedAlly:false, sharedBy:undefined, allianceId:undefined,
    sovereignCity:undefined, scouted:true, stability:undefined});
  city.flag.material = mat("#b96855");
  operationalFacilityKey = "";
  restoreIndependentHarborFleet(city);
  return !joinAlliance || joinPlayerAlliance(city, true);
}
function restoreIndependentHarborFleet(city) {
  for (const ship of units) {
    if (ship.dead || ship.autonomousHome !== city.index || specs[ship.type].domain !== "sea") continue;
    restoreAlliedTroop(ship, city);
    Object.assign(ship, {autonomousHome:undefined, reserveCity:city.index,
      mode:ship.disabled ? "disabled" : "guard", navalRoute:null});
  }
}
function restoreAffiliateAutonomy(city) {
  // 先召回原盟城外派部隊；只把所屬正規守軍併入自治名冊，不重複增加兵力。
  stopOutgoingAllianceAssignments(city);
  city.reserveRoster ??= [];
  let navalGuards = 0;
  for (const unit of units) {
    if (unit.dead || unit.ferry || unit.ferryStage ||
        !(unit.enemy && (unit.reserveCity ?? unit.guardCity) === city.index)) continue;
    if (specs[unit.type].domain === "sea") {
      // 降格只改治理身分。港防艦留在原城，不進入敵方守軍的鄰城補位流程。
      scene.remove(unit.mesh);
      unit.mesh = createMilitaryModel(unit.type, 0);
      unit.mesh.position.set(unit.x, -0.6, unit.z);
      scene.add(unit.mesh);
      Object.assign(unit, {enemy:false, autonomousHome:city.index, originCity:city.index,
        reserveCity:undefined, allyTroop:false, allyHome:undefined, alliedReserve:false,
        alliedReserveLockedUntil:0, allianceOrderLocked:false, allianceOrderId:undefined, raidGroup:undefined});
      postGarrison(unit, city.index, true);
      if (unit.disabled) unit.mode = "disabled";
      unit.navalRoute = null;
      navalGuards++;
    } else {
      if (city.reserveRoster.length < 50)
        city.reserveRoster.push([unit.type, Math.max(0.01, unit.hp), Math.max(0, unit.ammo)]);
      unit.dead = true;
    }
  }
  Object.assign(city, {owned:true, autonomous:true, outpost:false, elevatedAlly:false, allianceId:undefined,
    aiOutpost:false, aiSubordinate:false, aiElevatedAlly:false, stability:100, uprising:false});
  aiDiplomacy.delete(city.index);
  city.flag.material = mat("#d9ee91");
  operationalFacilityKey = "";
  replenishAutonomousGarrison(city.index);
  if (navalGuards) logBattle(`${city.name} 的 ${navalGuards} 支港防艦保留於原港，改隸自治守軍。`, "ally", city);
}
function isDemotableAllianceCity(city, allianceId, actor) {
  if (!city || city.owned || city.uprising || cityDiplomacy(city).exitAt || city.allianceId !== allianceId) return false;
  if (actor === "player") return city.elevatedAlly && activePlayerAlly(city);
  return !!city.aiElevatedAlly;
}
function elevateAutonomousCity(cityIndex) {
  const city = cities[cityIndex];
  if (playerDiplomacy.exitAt || (playerDiplomacy.rejoinUntil ?? 0) > time) {
    notify("退盟撤離或入盟冷卻期間，不能升格為正式盟城。");
    return false;
  }
  if (!city || !activateAffiliateCity(city)) return false;
  logBattle(`城市升格：${city.name} 成為附屬獨立城市，直接加入玩家聯盟，擁有完整 1 票。`, "ally", city);
  notify(`${city.name} 已是正式盟城（1 票），由城邦自行治理與派兵。`);
  updateUI();
  save();
  return true;
}
function proposeDemoteElevatedCity(cityIndex) {
  const c = cities[cityIndex], aid = playerAlliance;
  if (aid == null || !isDemotableAllianceCity(c, aid, "player")) return false;
  const current = activeAllianceVotes.get(aid);
  if (current) {
    openAllianceVoteDialog(current.type);
    return false;
  }
  const vote = startAllianceVote(aid, "demote", "player", { targetCityIndex: cityIndex });
  if (vote) openAllianceVoteDialog("demote");
  return !!vote;
}
if (innerWidth < 560) {
  zoom = 190;
  focus.set(base.x + 10, 0, base.z);
  cameraUpdate();
}
const buildings = [],
  units = [],
  effects = [],
  shots = [];
let money = 4200,
  time = 0,
  paused = false,
  selected = 0,
  placement = null,
  tab = "build",
  lastEnemy = 0,
  lastSave = 0,
  lastUI = 0,
  won = false,
  scoutTimers = [];
let toastTime = 10;
let recruits = 12, recruitTimer = 0, recoveryUntil = 0, raidActive = false;
const recoveryDuration = 90;
let allowRaids = false;
let autoMuster = gameStorage.getItem("warclash-auto-muster") !== "0";
const training = [];
let selectedResourceIsland = null;
const outpostBonus = () => Math.min(24, 2 * (cities.filter((city) => city.owned && city.outpost).length +
  resourceIslands.filter((isl) => isl.controller === "player" && isl.outpost).length));
const fortressBonus = () => Math.min(36, cities.reduce((sum, city) =>
  sum + (city.owned && (city.fortressTier ?? 1) >= 2 ? ((city.fortressTier ?? 1) === 3 ? 6 : 3) : 0), 0));
const armyLimit = () => 56 + 4 * upgradeLevel + outpostBonus() + fortressBonus();
const isCombatRosterType = type => type !== "recovery";
const unitIncapacitated = unit => unit.disabled || unit.mode === "disabled";
const combatTrainingCount = () => training.reduce((n, entry) => n + Number(isCombatRosterType(entry.type)), 0) +
  cities.reduce((n, city) => n + Number(city.owned && !city.autonomous && !!city.cityTraining), 0);
function friendlyCount() {
  let count = 0;
  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    if (!unit.enemy && !unit.dead && !unit.allyTroop && unit.autonomousHome == null &&
        isCombatRosterType(unit.type)) {
      count += unit.alliedReserve ? ALLIED_RESERVE_WEIGHT : 1;
    }
  }
  return Math.round(count * 10) / 10;
}
const reserveLimit = 60;
const musterMix = { infantry: 2, tank: 7, heavy: 4, apc: 4, attackheli: 3,
  interceptor: 2, troopship: 2, landing: 1, carrier: 1, destroyer: 1, truck: 2, recovery: 1 };
function activePlayerFrontCount() {
  const fronts = new Set(attackOrders.keys());
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (!u.enemy && !u.dead && !u.disabled && !u.allyTroop && u.target != null && ["attack", "suppress"].includes(u.mode)) {
      fronts.add(u.target);
    }
  }
  return fronts.size;
}
function desiredCommandSquads() {
  return Math.max(1, Math.min(8, activePlayerFrontCount() || 1));
}
function queueTraining(types, cost, facility = null) {
  const anchor = cities[selected]?.owned ? cities[selected] : base;
  const productionFacility = facility ? findOperationalFacility(facility, anchor, true) : null;
  if (facility && !productionFacility) return notify(`沒有可用的${buildSpecs[facility].name}。`);
  if (money < cost) return notify("資金不足。");
  if (recruits < types.length) return notify("預備役不足。建造步兵訓練營後可招募。");
  const combatSlots = types.filter(isCombatRosterType).length;
  const freeSlots = Math.max(0, Math.floor(armyLimit() - friendlyCount() - combatTrainingCount() + 1e-6));
  if (freeSlots < combatSlots)
    return notify(`訓練需 ${combatSlots} 個編制空額，目前有 ${freeSlots} 個。已部署的可用部隊不需空額即可出兵。`);
  money -= cost;
  recruits -= types.length;
  for (const type of types) training.push({ type, remaining: 12, facility,
    facilityCity: Number.isInteger(productionFacility?.cityIndex) ? productionFacility.cityIndex : undefined });
  const note = training.find(trainingReady) ? "完成後部署。" : `${trainingBlockedText(training[0])}。`;
  notify(`已加入訓練佇列。${note}`);
  updateUI();
}
function canTrain(entry) {
  if (!entry.facility) return true;
  if (Number.isInteger(entry.facilityCity)) {
    const city = cities[entry.facilityCity];
    return !!city?.owned && !city.uprising && city.facilities.some((building) =>
      building.type === entry.facility && building.hp > 0);
  }
  return operationalBuildings().some((building) =>
    building.type === entry.facility && building.hp > 0);
}
function trainingRequirement(entry) {
  return entry.facility || specs[entry.type]?.need;
}
function trainingReady(entry) {
  return canTrain(entry) && hasPoweredFacility(trainingRequirement(entry));
}
function trainingBlockedText(entry) {
  const type = trainingRequirement(entry);
  const name = buildSpecs[type]?.name ?? "可用生產設施";
  if (!canTrain(entry) || !operationalBuildings().some((b) => b.type === type && b.hp > 0))
    return `暫停：需要${name}`;
  return `暫停：${name}未供電`;
}
function trainingRate(entry) {
  let techLabs = 0;
  for (let i = 0; i < cities.length; i++) {
    const c = cities[i];
    if (c.owned && !c.uprising && c.civicBuildings?.includes("techlab")) techLabs++;
  }
  return 1 + upgradeLevel * 0.25 + (Number.isInteger(entry.facilityCity) ? 0.5 : 0) + Math.min(0.4, techLabs * 0.08);
}
function allOperationalFacilities(type) {
  const list = [];
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (b.type === type && b.hp > 0 && isBuildingPowered(b)) list.push(b);
  }
  for (let i = 0; i < cities.length; i++) {
    const c = cities[i];
    if (!c.owned || c.uprising || c.abandoned) continue;
    for (const f of c.facilities ?? []) {
      if (f.type === type && f.hp > 0) list.push({ ...f, cityIndex: i });
    }
  }
  return list;
}
function trainingFacility(entry) {
  if (Number.isInteger(entry.facilityCity)) {
    const city = cities[entry.facilityCity];
    return city?.owned && !city.uprising ? city.facilities.find((building) =>
      building.type === entry.facility && building.hp > 0) ?? null : null;
  }
  if (!entry.facility) return null;
  const pool = allOperationalFacilities(entry.facility);
  if (pool.length <= 1) return pool[0] ?? findOperationalFacility(entry.facility, base, true);
  // Load-balance newly trained units across home base AND forward island bases/ports/outposts
  let best = pool[0], bestLoad = Infinity;
  for (let i = 0; i < pool.length; i++) {
    const fac = pool[i];
    let nearIdle = 0;
    for (let j = 0; j < units.length; j++) {
      const u = units[j];
      if (!u.enemy && !u.dead && !u.disabled && u.mode === "idle" &&
          Math.hypot(u.x - fac.x, u.z - fac.z) < 42) nearIdle++;
    }
    if (nearIdle < bestLoad) {
      bestLoad = nearIdle;
      best = fac;
    }
  }
  return best;
}

const specs = {
  tank: {
    name: "主力坦克",
    cost: 220,
    hp: 215,
    damage: 52,
    reload: 1.5,
    armorClass: "armor",
    speed: 3.6,
    range: 11,
    need: "factory",
    domain: "land",
  },
  apc: {
    name: "裝甲戰車",
    cost: 150,
    hp: 130,
    damage: 22,
    reload: 0.65,
    armorClass: "light",
    speed: 5.7,
    range: 9.5,
    need: "factory",
    domain: "land",
  },
  jet: {
    name: "多用途戰機",
    cost: 380,
    hp: 130,
    damage: 74,
    reload: 1.45,
    armorClass: "air",
    speed: 11,
    range: 17,
    need: "airfield",
    domain: "air",
  },
  heli: {
    name: "武裝直升機",
    cost: 290,
    hp: 165,
    damage: 44,
    reload: 1.05,
    armorClass: "air",
    speed: 6.2,
    range: 13.5,
    need: "airfield",
    domain: "air",
  },
  ship: {
    name: "飛彈巡防艦",
    cost: 460,
    hp: 380,
    damage: 92,
    reload: 1.75,
    armorClass: "naval",
    speed: 4.5,
    range: 55,
    need: "port",
    domain: "sea",
  },
};
Object.assign(specs, {
  heavy: {
    name: "重型主戰坦克",
    cost: 360,
    hp: 380,
    damage: 88,
    reload: 1.85,
    armorClass: "heavy",
    speed: 2.8,
    range: 14,
    need: "factory",
    domain: "land",
  },
  recon: {
    name: "輪式偵察戰車",
    cost: 170,
    hp: 100,
    damage: 16,
    reload: 0.75,
    armorClass: "light",
    speed: 6.5,
    range: 10,
    need: "factory",
    domain: "land",
  },
  artillery: {
    name: "自走榴彈砲",
    cost: 340,
    hp: 115,
    damage: 105,
    reload: 2.25,
    armorClass: "light",
    speed: 2.7,
    range: 30,
    need: "arms",
    domain: "land",
  },
  infantry: {
    name: "步兵指揮班",
    desc: "戰場前線指揮與砲火校準：為 20 格內友軍提供 +15% 火力與 +12% 射速加成（退居裝甲後方指揮）",
    cost: 90,
    hp: 110,
    damage: 14,
    reload: 0.55,
    commandRadius: 20,
    armorClass: "soft",
    speed: 3.0,
    range: 12,
    need: "camp",
    domain: "land",
  },
  attackheli: {
    name: "重型攻擊直升機",
    cost: 440,
    hp: 235,
    damage: 78,
    reload: 1.15,
    armorClass: "air",
    speed: 5.8,
    range: 17,
    need: "airfield",
    domain: "air",
  },
  transportheli: {
    name: "運輸支援直升機",
    desc: "空運步兵並提供 15 格內友軍空投彈藥補給",
    cost: 300,
    hp: 190,
    damage: 12,
    reload: 0.9,
    armorClass: "air",
    supplyRadius: 15,
    supplyRate: 7,
    supplyMax: 120,
    speed: 7,
    range: 10,
    need: "airfield",
    domain: "air",
  },
  interceptor: {
    name: "制空攔截戰機",
    cost: 420,
    hp: 145,
    damage: 86,
    reload: 1.25,
    armorClass: "air",
    speed: 13,
    range: 20,
    need: "airfield",
    domain: "air",
  },
  bomber: {
    name: "戰術轟炸機",
    cost: 580,
    hp: 230,
    damage: 165,
    reload: 2.4,
    armorClass: "air",
    speed: 8,
    range: 24,
    need: "airfield",
    domain: "air",
  },
  truck: {
    name: "彈藥補給卡車",
    desc: "16 格內高速彈藥補給並提供野戰緊急搶修",
    cost: 160,
    hp: 110,
    damage: 0,
    armorClass: "light",
    supplyRadius: 16,
    supplyRate: 9,
    supplyRepair: 6,
    supplyMax: 120,
    speed: 4,
    range: 0,
    need: "supply",
    domain: "land",
  },
  recovery: {
    name: "裝甲救援拖車",
    desc: "所受傷害降低 75% · 出勤救援時降低 90%",
    cost: 230,
    hp: 190,
    damage: 0,
    armorClass: "armor",
    speed: 3.5,
    range: 0,
    need: "repair",
    domain: "land",
  },
  destroyer: {
    name: "防空飛彈驅逐艦",
    cost: 640,
    hp: 540,
    damage: 135,
    reload: 1.95,
    armorClass: "naval",
    speed: 3.6,
    range: 70,
    need: "port",
    domain: "sea",
  },
});
Object.assign(specs, {
  carrier: {
    name: "遠征航空母艦",
    desc: "艦載機打擊 · 22 格內海上／沿岸友軍彈藥補給與搶修",
    cost: 900,
    hp: 1200,
    damage: 85,
    reload: 1.7,
    armorClass: "naval",
    supplyRadius: 22,
    supplyRate: 10,
    supplyRepair: 8,
    supplyMax: 240,
    speed: 7,
    range: 45,
    aircraftRange: 110,
    need: "port",
    domain: "sea",
  },
  troopship: {
    name: "軍隊運輸艦",
    cost: 340,
    hp: 360,
    damage: 14,
    reload: 1.5,
    armorClass: "naval",
    speed: 6.2,
    range: 26,
    need: "port",
    domain: "sea",
    antiAir: true,
    cap: 8,
    desc: "專職跨海陸軍載運艦，一次可運載 8 支陸軍，並配備近防防空火力",
  },
  landing: {
    name: "機械化登陸艇",
    cost: 260,
    hp: 300,
    damage: 18,
    reload: 1.1,
    armorClass: "naval",
    speed: 11,
    range: 16,
    need: "port",
    domain: "sea",
  },
  transport: {
    name: "步兵運輸裝甲車",
    desc: "部署步兵並為 11 格內友軍步兵班即時補充彈藥",
    cost: 180,
    hp: 180,
    damage: 18,
    reload: 0.7,
    armorClass: "light",
    supplyRadius: 11,
    supplyRate: 5,
    supplyMax: 80,
    speed: 11,
    range: 12,
    need: "factory",
    domain: "land",
  },
  aa: {
    name: "雙聯防空砲車",
    cost: 220,
    hp: 170,
    damage: 44,
    reload: 0.75,
    armorClass: "light",
    speed: 10,
    range: 24,
    need: "factory",
    domain: "land",
    antiAir: true,
  },
  sam: {
    name: "地對空導彈車",
    cost: 320,
    hp: 150,
    damage: 98,
    reload: 1.65,
    armorClass: "light",
    speed: 8,
    range: 45,
    need: "arms",
    domain: "land",
    antiAir: true,
  },
  radartruck: {
    name: "機動相控陣雷達",
    cost: 200,
    hp: 130,
    damage: 0,
    armorClass: "light",
    speed: 10,
    range: 0,
    need: "factory",
    domain: "land",
  },
  longmissile: {
    name: "戰術長程導彈車",
    cost: 520,
    hp: 150,
    damage: 185,
    reload: 3.1,
    armorClass: "light",
    speed: 7,
    range: 85,
    need: "arms",
    domain: "land",
  },
  drone: {
    name: "長航時偵察無人機",
    cost: 160,
    hp: 70,
    damage: 0,
    armorClass: "air",
    speed: 22,
    range: 0,
    need: "airfield",
    domain: "air",
  },
  aainfantry: {
    name: "攜行防空步兵班",
    cost: 130,
    hp: 100,
    damage: 56,
    reload: 1.35,
    armorClass: "soft",
    speed: 7,
    range: 20,
    need: "camp",
    domain: "land",
    antiAir: true,
  },
  ifv: {
    name: "履帶步兵戰車",
    cost: 210,
    hp: 215,
    damage: 30,
    reload: 0.85,
    armorClass: "light",
    speed: 7.5,
    range: 21,
    need: "factory",
    domain: "land",
    desc: "30mm 機砲與反戰車飛彈，擅長反步兵與輕甲支援",
  },
  mlrs: {
    name: "多管火箭砲車",
    cost: 360,
    hp: 155,
    damage: 66,
    reload: 2.35,
    armorClass: "light",
    speed: 6.4,
    range: 46,
    need: "factory",
    domain: "land",
    desc: "遠程 12 聯裝飽和火箭打擊，重創城防與集群裝甲",
  },
  humvee: {
    name: "輕型武裝突擊車",
    cost: 130,
    hp: 125,
    damage: 19,
    reload: 0.58,
    armorClass: "light",
    speed: 10.8,
    range: 18,
    need: "factory",
    domain: "land",
    desc: "高速 4×4 突擊偵察車，擅長側翼穿插與壓制步兵",
  },
  cruiser: {
    name: "神盾飛彈巡洋艦",
    cost: 520,
    hp: 480,
    damage: 58,
    reload: 1.45,
    armorClass: "naval",
    speed: 5.5,
    range: 48,
    need: "port",
    domain: "sea",
    desc: "航母編隊核心防空與巡弋飛彈護衛主力艦（全能對海／對空／對岸打擊）",
  },
  flametank: {
    name: "重裝噴火攻堅坦克",
    cost: 290,
    hp: 340,
    damage: 44,
    reload: 0.95,
    armorClass: "heavy",
    speed: 6.4,
    range: 15,
    need: "factory",
    domain: "land",
    desc: "前掛裝甲推土鏟與雙聯高壓噴火器，近距毀滅步兵與城防工事",
  },
  railguntank: {
    name: "電磁軌道主戰坦克",
    cost: 460,
    hp: 410,
    damage: 78,
    reload: 2.05,
    armorClass: "heavy",
    speed: 6.8,
    range: 34,
    need: "factory",
    domain: "land",
    desc: "雙軌超高速電磁砲，遠距穿透敵方重型裝甲與堡壘（對重甲 1.55×）",
  },
  stealthjet: {
    name: "五代匿蹤制空戰機",
    cost: 430,
    hp: 195,
    damage: 54,
    reload: 1.05,
    armorClass: "air",
    speed: 25,
    range: 32,
    need: "airfield",
    domain: "air",
    fuelMax: 135,
    flares: 6,
    desc: "低可偵測度五代隱身多用途戰機，配備 6 枚熱焰干擾彈與制空／精準對地對海火力",
  },
  gunship: {
    name: "重型砲艇對地支援機",
    cost: 410,
    hp: 260,
    damage: 64,
    reload: 1.25,
    armorClass: "air",
    speed: 14,
    range: 30,
    need: "airfield",
    domain: "air",
    fuelMax: 150,
    flares: 5,
    desc: "AC-130 級側射 105mm 重砲空中砲艇，盤旋壓制地面集群與城防",
  },
  midgetsub: {
    name: "特種微型突擊潛艦",
    cost: 220,
    hp: 145,
    damage: 38,
    reload: 1.35,
    armorClass: "naval",
    speed: 7.4,
    range: 24,
    need: "port",
    domain: "sea",
    desc: "解鎖條件：擁有 3 支海軍單位；高速隱匿近海魚雷突擊潛艦",
  },
  ssbn: {
    name: "戰略彈道飛彈核潛艦",
    cost: 620,
    hp: 380,
    damage: 115,
    reload: 2.8,
    armorClass: "naval",
    speed: 5.2,
    range: 62,
    need: "port",
    domain: "sea",
    desc: "解鎖條件：持有 2 座已攻佔的城市，或加入符合條件的聯盟並完成核潛開發",
  },
  dieselsub: {
    name: "常規戰鬥潛艦",
    cost: 290,
    hp: 210,
    damage: 48,
    reload: 1.8,
    armorClass: "naval",
    speed: 5.8,
    range: 30,
    need: "port",
    domain: "sea",
    desc: "解鎖條件：擁有 3 支海軍單位；具備水下視野優勢與高穿甲魚雷",
  },
  submarine: {
    name: "攻擊型核潛艦",
    cost: 440,
    hp: 300,
    damage: 74,
    reload: 2.05,
    armorClass: "naval",
    speed: 6.1,
    range: 36,
    need: "port",
    domain: "sea",
    desc: "水下隱匿獵殺主力，對敵方大型艦艇與航母具備高穿甲魚雷",
  },
  tanker: {
    name: "空中加油補給機",
    cost: 340,
    hp: 165,
    damage: 0,
    armorClass: "air",
    speed: 15,
    range: 0,
    need: "airfield",
    domain: "air",
    supplyMax: 220,
    supplyRadius: 28,
    supplyRate: 16,
    fuelMax: 190,
    flares: 6,
    desc: "空中加油、彈藥與干擾彈補給機，支援戰機與轟炸機遠程續航",
  },
  supplyship: {
    name: "艦隊快速補給艦",
    cost: 340,
    hp: 380,
    damage: 10,
    reload: 1.5,
    armorClass: "naval",
    speed: 5.6,
    range: 15,
    need: "port",
    domain: "sea",
    supplyMax: 320,
    supplyRadius: 26,
    supplyRate: 14,
    supplyRepair: 10,
    desc: "航母戰鬥群海上油彈補給與艦體野戰搶修（+10 HP/秒）",
  },
});
function combatMultiplier(attackerType, victimType) {
  const atk = specs[attackerType], def = specs[victimType];
  if (!atk || !def) return 1;
  const cls = def.armorClass ?? "light";
  if (attackerType === "ssbn") return cls === "naval" ? 1.5 : 1.35;
  if (attackerType === "midgetsub") return cls === "naval" ? 1.45 : 0.75;
  if (attackerType === "railguntank") return cls === "heavy" ? 1.55 : 1.15;
  if (attackerType === "flametank") return cls === "soft" ? 1.65 : cls === "light" ? 1.25 : 0.85;
  if (attackerType === "stealthjet") return cls === "air" ? 1.55 : 1.1;
  if (attackerType === "gunship") return cls === "soft" ? 1.5 : cls === "light" ? 1.35 : 1.1;
  if (attackerType === "dieselsub") return cls === "naval" ? 1.4 : 0.8;
  if (attackerType === "submarine") return cls === "naval" ? 1.55 : 0.85;
  if (attackerType === "cruiser") return cls === "air" ? 1.45 : cls === "naval" ? 1.3 : 1.05;
  if (attackerType === "mlrs") return cls === "heavy" ? 1.25 : cls === "soft" ? 1.45 : 1.15;
  if (attackerType === "ifv") return cls === "soft" ? 1.4 : cls === "light" ? 1.25 : 0.95;
  if (attackerType === "humvee") return cls === "soft" ? 1.45 : cls === "heavy" ? 0.5 : 0.95;
  if (attackerType === "infantry") {
    if (cls === "soft") return 1.45;
    if (cls === "armor" || cls === "heavy" || cls === "naval") return 0.35;
    return 0.75;
  }
  if (attackerType === "apc" || attackerType === "recon" || attackerType === "transport") {
    if (cls === "soft") return 1.35;
    if (cls === "heavy" || cls === "naval") return 0.55;
    return 1;
  }
  if (attackerType === "tank" || attackerType === "heavy") {
    if (cls === "armor" || cls === "heavy") return 1.35;
    if (cls === "soft") return 0.85;
    return 1.1;
  }
  if (attackerType === "artillery" || attackerType === "longmissile") {
    return cls === "soft" ? 1.4 : 1.25;
  }
  if (attackerType === "interceptor") return cls === "air" ? 1.65 : 0.75;
  if (attackerType === "jet") return cls === "air" ? 1.25 : 1.2;
  if (attackerType === "bomber") return cls === "naval" || cls === "heavy" || cls === "armor" ? 1.35 : 1.15;
  if (attackerType === "attackheli" || attackerType === "heli") {
    return cls === "armor" || cls === "heavy" ? 1.35 : 1.05;
  }
  if (atk.antiAir) return cls === "air" ? 1.55 : 0.6;
  if (atk.domain === "sea") return cls === "naval" ? 1.4 : cls === "armor" || cls === "heavy" ? 1.25 : 1.1;
  return 1;
}
for (const v of Object.values(specs)) {
  v.speed *= v.speed < 15 ? 2 : 1;
}
for (const [k, v] of Object.entries(specs))
  v.ammo =
    v.damage === 0
      ? 0
      : k === "infantry"
        ? 60
        : v.domain === "air"
          ? 12
          : v.domain === "sea"
            ? 24
            : 20;
const buildSpecs = {
  factory: { name: "兵工廠", cost: 350, desc: "生產坦克與裝甲戰車" },
  airfield: { name: "空軍基地", cost: 600, desc: "生產戰機與武裝直升機" },
  port: { name: "軍事港口", cost: 500, desc: "生產飛彈巡防艦" },
  subpen: { name: "岩洞潛艦基地", cost: 550, desc: "建造於海岸的防空潛艦岩洞船塢，停泊潛艦免疫空襲並自動搶修補彈" },
  refinery: { name: "戰備煉油廠", cost: 280, desc: "每秒產出 +6 戰備燃油（供加油機／航母／海空軍）與 +$14 資金" },
  radar: { name: "防空雷達", cost: 300, desc: "通電後偵查附近城市，附近同陣營陣地射程 +50%" },
  missile: { name: "飛彈陣地", cost: 320, desc: "自動攔截附近敵方作戰部隊；不追打救援車或在外城待命的守軍。射程 20，友方雷達支援時 30" },
  mine: { name: "地雷防線", cost: 120, desc: "敵方陸軍接近時引爆一次・範圍傷害" },
  wall: { name: "防禦城牆", cost: 90, desc: "阻擋敵軍陸路推進並吸收攻城火力（260 血量，擊毀即消失）" },
};
Object.assign(buildSpecs, {
  power: { name: "燃氣發電站", cost: 260, desc: "供電 +80 · 支援軍事生產" },
  camp: { name: "步兵訓練營", cost: 220, desc: "訓練實體步兵火力班" },
  arms: { name: "軍備製造廠", cost: 480, desc: "生產彈藥 · 解鎖自走砲" },
  supply: { name: "前線補給站", cost: 240, desc: "補充有限彈藥 · 獨立產線每站最多配發 1 輛補給車（20 秒，占正常編制）" },
  repair: {
    name: "裝甲維修中心",
    cost: 380,
    desc: "維修受損載具 · 生產救援拖車",
  },
});
let battleAudio = null;
let supplyStock = 900,
  fuelStock = 600,
  lastLowFuelAlert = -999,
  formationId = 0,
  upgradeLevel = 0,
  unitFilter = "all",
  autoBuild = false;
const formations = [];
const attackOrders = new Map();
let nextAttackCheck = 0;
const powerCosts = {
  factory: 15,
  airfield: 25,
  radar: 10,
  missile: 5,
  arms: 20,
  repair: 15,
  supply: 5,
  camp: 5,
  refinery: 5,
};
function powerBalance(excludedBuilding = null) {
  let available = 60;
  let used = 0;
  for (const building of operationalBuildings()) {
    if (building === excludedBuilding || building.hp <= 0) continue;
    const city = cities[building.cityIndex];
    if (city?.uprising) continue;
    if (building.type === "power") available += 80;
    used += building.localRescuePost ? 0 : powerCosts[building.type] ?? 0;
  }
  for (let i = 0; i < cities.length; i++) {
    const city = cities[i];
    if (city.owned && !city.uprising && city.civicBuildings?.includes("powergrid")) available += 12;
  }
  return { available, used };
}
function releaseTow(unit) {
  if (!unit.tow) return;
  unit.tow.beingTowed = false;
  unit.tow.towing = false;
  if (unit.tow.disabled) unit.tow.recoveryInterruptedAt = time;
  unit.tow = null;
  unit.towRepairFallback = null;
  unit.towRepairRoute = null;
  unit.failedTowRepairSites = null;
  unit.towPickupSite = null;
  unit.recoveryTowWatch = null;
  unit.recoveryTowMotion = null;
  unit.towLocalDetour = null;
  unit.towLocalAttempts = null;
}
// 失能、撤軍和讀檔都可能清掉攻城目標。拖救按事故位置取得通行資格，不沿用舊戰線。
function recoveryPickupSite(victim) {
  const island = cityIsland(victim);
  if (!island) return null;
  const distance = (point) => Math.hypot(point.x - victim.x, point.z - victim.z);
  const inside = (city) => cityIsland(city) === island &&
    (distance(city) < cityPatrolScanRadius(city) ||
      (city.harborOutpost?.post && distance(city.harborOutpost.post) < 15));
  const ordered = cities[victim.target ?? victim.resumeTarget];
  if (ordered && inside(ordered)) return ordered;
  const incidentCity = cities.reduce((best, city) =>
    inside(city) && (!best || distance(city) < distance(best)) ? city : best, null);
  if (incidentCity) return incidentCity;
  return resourceIslands.find((place) => place === island && place.outpost && distance(place) < 18) ??
    buildings.find((port) => port.type === "port" && port.hp > 0 &&
      portIsland(port) === island && distance(port) < 10) ?? null;
}
function recoveryCrewHome(truck) {
  const station = truck.recoveryStationKey;
  return cities[station?.startsWith("c:") ? Number(station.slice(2)) :
    truck.autonomousHome ?? truck.guardCity ?? truck.originCity];
}
function recoveryCrewOnHold(truck) {
  const city = recoveryCrewHome(truck);
  return !!city && (city.uprising || city.abandoned);
}
const recoveryRouteRetries = new WeakMap();
function delayRecoveryPair(truck, victim, seconds) {
  let retries = recoveryRouteRetries.get(truck);
  if (!retries) recoveryRouteRetries.set(truck, retries = new WeakMap());
  retries.set(victim, time + seconds);
}
function recoveryPairDeferred(truck, victim) {
  return time < (recoveryRouteRetries.get(truck)?.get(victim) ?? -Infinity);
}
function recoveryRouteAvailable(truck, victim, incident = recoveryPickupSite(victim) ?? victim) {
  if (recoveryCrewOnHold(truck) || recoveryPairDeferred(truck, victim) ||
      !canRecoverUnit(truck, victim) || cityIsland(truck) !== cityIsland(victim)) return false;
  if (Math.hypot(truck.x - victim.x, truck.z - victim.z) <= 2) return true;
  if (landAvoidanceWaypoint(truck, victim.x, victim.z, null, incident) !== truck) return true;
  delayRecoveryPair(truck, victim, 3);
  return false;
}
function recoveryTowStalled(truck, goal) {
  const plan = truck.landAvoidance;
  if (plan?.blocked && Math.hypot(plan.x - goal.x, plan.z - goal.z) < 3) return true;
  // 不因重尋路改換航點就重算原地卡住的時間。
  const motion = truck.recoveryTowMotion;
  if (!motion || motion.goal !== goal || Math.hypot(truck.x-motion.x, truck.z-motion.z) >= 1.75)
    truck.recoveryTowMotion = { goal, x:truck.x, z:truck.z, time };
  else if (time-motion.time >= 8) return true;
  const waypoint = plan?.route[plan.step] ?? goal;
  const distance = Math.hypot(truck.x - waypoint.x, truck.z - waypoint.z);
  const watch = truck.recoveryTowWatch;
  if (!watch || watch.goal !== goal || Math.hypot(watch.x - waypoint.x, watch.z - waypoint.z) > 3 ||
      distance < watch.distance - 0.5) {
    truck.recoveryTowWatch = { goal, x:waypoint.x, z:waypoint.z, distance, time };
    return false;
  }
  return time - watch.time >= 8;
}
// 小街廓的地圖主路線不包含樓宇；拖救卡住後才查細路，不放寬任何通行規則。
function groundRecoverySegmentClear(start, end, island, hazards) {
  if (cityIsland(start) !== island || cityIsland(end) !== island ||
      worldCampaign && !worldLandClear(island, start, end) ||
      hazards.some((hazard) => warningZoneIntersects(start, end, hazard))) return false;
  const dx = end.x - start.x, dz = end.z - start.z;
  const d = Math.hypot(dx, dz);
  const pieces = Math.max(1, Math.ceil(d / 0.4));
  for (let i = 0; i <= pieces; i++) {
    if (isLandPointBlocked(start, start.x + dx*i/pieces, start.z + dz*i/pieces, dx/d || 0, dz/d || 0))
      return false;
  }
  return true;
}
function groundRecoveryPairClear(from, to, offset, island, hazards) {
  const cargo = (p) => ({x:p.x + offset.x, z:p.z + offset.z});
  return groundRecoverySegmentClear(from,to,island,hazards) &&
    groundRecoverySegmentClear(cargo(from),cargo(to),island,hazards);
}
function startGroundRecoveryDetour(truck, victim, site) {
  if (truck.recoveryTransport || !canRecoverUnit(truck,victim) ||
      Math.hypot(truck.x-site.x,truck.z-site.z) > 40) return false;
  const hauling = !!victim.towing;
  // 未掛接時只驗證拖車的街道路線；掛接後必須同時清查兩輛車。
  if (!hauling && site !== victim) return false;
  const island = cityIsland(truck);
  if (!island || cityIsland(victim) !== island || cityIsland(site) !== island) return false;
  const attempted = (truck.towLocalAttempts ??= new Set());
  if (attempted.has(site)) return false;
  attempted.add(site);
  const offset = hauling ? {x:victim.x - truck.x,z:victim.z - truck.z} : null;
  if (offset && Math.hypot(offset.x,offset.z) > 3) return false;
  const radius = hauling ? 5.45 : 1.85;
  const hazards = truck.landAvoidance?.hazards ?? [];
  const clear = (from,to) => offset ? groundRecoveryPairClear(from,to,offset,island,hazards) :
    groundRecoverySegmentClear(from,to,island,hazards);
  const anchor = {x:truck.x,z:truck.z,ix:0,iz:0,g:0,f:0};
  const distance = (p) => Math.hypot(p.x-site.x,p.z-site.z);
  const key = (ix,iz) => (ix + 20)*41 + iz + 20;
  const best = new Map([[key(0,0),0]]);
  const open = [anchor];
  const directions = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  // 只為目前這一個街廓走一次有上限的查詢，絕不跑全地圖細網格。
  for (let count=0;count<450 && open.length;count++) {
    let low=0;
    for(let i=1;i<open.length;i++) if(open[i].f<open[low].f) low=i;
    const [p]=open.splice(low,1);
    if (p.g !== best.get(key(p.ix,p.iz))) continue;
    if (p.via && distance(p)<=radius) {
      const route=[];
      for (let point=p;point.via;point=point.via) route.unshift(point);
      truck.towLocalDetour={site,island,hauling,route,until:time+22};
      return true;
    }
    for (const [dx,dz] of directions) {
      const ix=p.ix+dx, iz=p.iz+dz;
      if (Math.abs(ix)>20 || Math.abs(iz)>20) continue;
      const g=p.g+Math.hypot(dx,dz)*2, id=key(ix,iz);
      if (g >= (best.get(id) ?? Infinity)) continue;
      const next={x:anchor.x+ix*2,z:anchor.z+iz*2,ix,iz,g,via:p};
      if (!clear(p,next)) continue;
      next.f=g+Math.max(0,distance(next)-radius);
      best.set(id,g);
      open.push(next);
    }
  }
  return false;
}
function followGroundRecoveryDetour(truck,victim,site,dt) {
  const plan=truck.towLocalDetour;
  if (plan.site!==site || plan.until<=time || plan.hauling!==!!victim.towing || !canRecoverUnit(truck,victim)) return false;
  const goal=plan.route[0];
  if (!goal) return false;
  landAvoidanceWaypoint(truck,site.x,site.z,null,plan.hauling ? site : truck.towPickupSite); // 重查當前警戒圈。
  const dx=goal.x-truck.x,dz=goal.z-truck.z,d=Math.hypot(dx,dz);
  if (d<0.025) { plan.route.shift(); return true; }
  const turned=turnToward(truck.mesh.rotation.y,Math.atan2(dx,dz)+Math.PI,4.6*dt);
  truck.mesh.rotation.y=turned.angle;
  if (Math.abs(turned.diff)>0.45) return true;
  const speed=Math.min(specs[truck.type].speed*dt,d);
  const ff=fuelSpeedFactor(truck);
  const x=truck.x,z=truck.z;
  const to={x:x+dx/d*speed*ff,z:z+dz/d*speed*ff};
  const hazards=truck.landAvoidance?.hazards ?? [];
  const offset={x:victim.x-x,z:victim.z-z};
  if (!(plan.hauling ? groundRecoveryPairClear(truck,to,offset,plan.island,hazards) :
    groundRecoverySegmentClear(truck,to,plan.island,hazards))) return false;
  advanceUnit(truck,dx/d*speed,dz/d*speed);
  if (plan.hauling) {
    victim.x+=truck.x-x;
    victim.z+=truck.z-z;
  }
  if (Math.hypot(truck.x-goal.x,truck.z-goal.z)<0.025) plan.route.shift();
  return true;
}
function cancelGroundRecovery(truck, reason = null) {
  const victim = truck.tow;
  if (victim) {
    if (reason && victim.towing && !victim.enemy) {
      truck.recoveryStoppedNotice = { text:reason, until:time + 18 };
      logBattle(`${reason}；傷車已停在原地等待其他救援。`, "warn", victim);
    }
    delayRecoveryPair(truck, victim, 18);
    releaseTow(truck);
  }
  if (truck.recoveryTransport) {
    const ship = units.find(s => s.recoveryMission && s.rescueTruck === truck);
    if (ship?.ferryStage === "rescueWaiting")
      releaseFerry(ship, units.filter(u => !u.dead && u.ferry === ship));
  }
  truck.landAvoidance = null;
}
function awaitFieldRecovery(unit) {
  if (unit.enemy || unit.type === "infantry" || unit.type === "recovery" ||
      specs[unit.type]?.domain !== "land" || unit.hp >= unit.max * 0.28 ||
      unit.ferry || unit.recoveryTransport || !cityIsland(unit)) return false;
  // 只改救援狀態，不扣剩餘血量，也不移動傷車。
  unit.disabled = true;
  unit.mode = "disabled";
  unit.mesh.rotation.z = 0.13;
  return true;
}
function uprisingFacilityRestricted(unit, building) {
  const city = Number.isInteger(building.cityIndex) ? cities[building.cityIndex] : null;
  return !!city?.uprising && (!unit?.enemy || unit.guardCity !== building.cityIndex);
}
function nearestServiceFacility(unit, facility, domain) {
  if (domain === "sea") return navalServiceBerth(unit);
  let depot = null;
  let nearestDistance = Infinity;
  const island = domain === "land" ? cityIsland(unit) : null;
  for (const building of operationalBuildings()) {
    if (building.type !== facility || building.hp <= 0 ||
        (island && cityIsland(building) !== island) || uprisingFacilityRestricted(unit, building)) continue;
    const dx = building.x - unit.x;
    const dz = building.z - unit.z;
    const distance = dx * dx + dz * dz;
    if (distance < nearestDistance) {
      depot = building;
      nearestDistance = distance;
    }
  }
  if (depot) return depot;
  const hq = operationalBuildings().find((building) => building.type === "hq" && building.hp > 0 &&
    (!island || cityIsland(building) === island));
  const local = island ? retreatDestination(unit) : null;
  if (local && (!hq || Math.hypot(unit.x - local.x, unit.z - local.z) <
      Math.hypot(unit.x - hq.x, unit.z - hq.z))) return local;
  return hq ?? null;
}
const POWER_PRIORITY = {
  hq: 0,
  power: 0,
  refinery: 1,
  supply: 1,
  repair: 1,
  radar: 2,
  missile: 2,
  sam: 2,
  turret: 2,
  mine: 2,
  camp: 3,
  factory: 3,
  arms: 4,
  port: 4,
  airfield: 4,
  subpen: 4,
};
function computePowerAllocation(excludedBuilding = null) {
  const { available, used } = powerBalance(excludedBuilding);
  const poweredSet = new Set();
  const candidates = [];
  const ops = operationalBuildings();
  for (let i = 0; i < ops.length; i++) {
    const b = ops[i];
    if (b === excludedBuilding || b.hp <= 0) continue;
    const city = cities[b.cityIndex];
    if (city?.uprising) continue;
    const cost = b.localRescuePost ? 0 : powerCosts[b.type] ?? 0;
    if (cost <= 0) {
      poweredSet.add(b);
    } else {
      candidates.push({ b, cost, prio: POWER_PRIORITY[b.type] ?? 5, idx: i });
    }
  }
  candidates.sort((a, b) => a.prio - b.prio || a.idx - b.idx);
  let allocated = 0, onlineCount = 0, offlineCount = 0;
  for (let i = 0; i < candidates.length; i++) {
    const item = candidates[i];
    if (allocated + item.cost <= available) {
      allocated += item.cost;
      poweredSet.add(item.b);
      onlineCount++;
    } else {
      offlineCount++;
    }
  }
  return { available, used, allocated, onlineCount, offlineCount, poweredSet, ratio: used > 0 ? Math.min(1, available / used) : 1 };
}
function isBuildingPowered(building) {
  if (!building || building.hp <= 0) return false;
  if ((powerCosts[building.type] ?? 0) <= 0) return true;
  return computePowerAllocation().poweredSet.has(building);
}
function hasPoweredFacility(type) {
  if (!type) return true;
  const alloc = computePowerAllocation();
  const ops = operationalBuildings();
  for (let i = 0; i < ops.length; i++) {
    const b = ops[i];
    if (b.type === type && b.hp > 0 && alloc.poweredSet.has(b)) return true;
  }
  return false;
}
function updateFuelEconomy(dt) {
  const alloc = computePowerAllocation();
  let refineries = 0;
  const ops = operationalBuildings();
  for (let i = 0; i < ops.length; i++) {
    const b = ops[i];
    if (b.type === "refinery" && b.hp > 0 && alloc.poweredSet.has(b)) refineries++;
  }
  let pipelines = 0;
  for (let i = 0; i < activePipelines.length; i++) {
    if (!activePipelines[i].sabotaged) pipelines++;
  }
  const alliedFuelHubs = [];
  for (let ci = 0; ci < cities.length; ci++) {
    const c = cities[ci];
    if ((c.owned && c.outpost && !c.uprising) || (!c.owned && playerAllied(c))) {
      alliedFuelHubs.push({ x: c.navalPosition?.x ?? c.x, z: c.navalPosition?.z ?? c.z });
    }
  }
  for (let ri = 0; ri < resourceIslands.length; ri++) {
    const isl = resourceIslands[ri];
    if (isl.controller === "player" && isl.outpost) alliedFuelHubs.push({ x: isl.x, z: isl.z });
  }
  const prod = (2.0 + refineries * 6.0 + pipelines * 4.0 + Math.min(4, alliedFuelHubs.length) * 0.9) * dt;
  let drain = 0;
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.enemy || u.dead || u.disabled || u.allyTroop) continue;
    const s = specs[u.type];
    if (!s || u.type === "infantry" || u.type === "sniper" || u.type === "medic" || u.type === "atgm" || u.type === "engineer" || u.type === "mortar") continue;
    const active = u.mode !== "idle" && u.mode !== "guard" && u.mode !== "aboard";
    if (!active) continue;
    const nearAlliedFuelHub = (s.domain === "sea" || s.domain === "air") &&
      alliedFuelHubs.some((h) => Math.hypot(u.x - h.x, u.z - h.z) <= 28);
    if (nearAlliedFuelHub) continue; // 盟軍港口與外島據點共享補油，免巡航油耗
    drain += (s.domain === "air" ? 0.23 : s.domain === "sea" ? 0.13 : 0.07) * dt;
  }
  fuelStock = Math.max(0, Math.min(2000, fuelStock + prod - drain));
  if (fuelStock < 40 && time - lastLowFuelAlert >= 45) {
    lastLowFuelAlert = time;
    notify("戰備燃油不足（<40），機械化與海空單位航速下降 25%，請增建煉油廠或保護海底輸油管！");
  }
}
function fuelSpeedFactor(unit) {
  if (unit.enemy || unit.allyTroop) return 1;
  const s = specs[unit.type];
  if (!s) return 1;
  if (unit.type === "infantry" || unit.type === "sniper" || unit.type === "medic" || unit.type === "atgm" || unit.type === "engineer" || unit.type === "mortar") return 1;
  return fuelStock < 40 ? 0.75 : 1;
}
function powered() {
  const p = powerBalance();
  return p.available >= p.used;
}
const buildingTemplates = new Map();
const scoutTypes = new Set(["recon", "drone", "radartruck"]);
function buildingModel(type) {
  if (buildingTemplates.has(type))
    return buildingTemplates.get(type).clone(true);
  const g = new THREE.Group(),
    c = "#5f785c",
    steel = "#475753",
    trim = "#98a88d",
    glass = "#68929b";
  box(g, 0, 0.14, 0, 5.4, 0.24, 5.4, "#858f7c");
  box(g, 0, 0.27, 0, 4.9, 0.06, 4.9, "#a4ad96");
  // Corner safety bollards on base pad
  for (const sx of [-2.45, 2.45]) for (const sz of [-2.45, 2.45]) {
    box(g, sx, 0.38, sz, 0.18, 0.26, 0.18, "#d4c37b");
  }
  if (type === "wall") {
    box(g, 0, 1.05, 0, 6.2, 2.0, 1.35, "#7c847d"); // 主體石造城牆
    box(g, 0, 2.18, 0, 6.4, 0.22, 1.55, "#9aa39b"); // 城牆頂冠
    for (let k = -2.4; k <= 2.41; k += 1.2) {
      box(g, k, 2.52, 0, 0.62, 0.46, 1.4, "#8d968e"); // 城堞垛口
    }
    for (const sx of [-2.85, 2.85]) {
      box(g, sx, 1.45, 0, 1.25, 2.8, 1.75, "#67706a"); // 雙側角樓堡壘柱
      box(g, sx, 2.95, 0, 1.4, 0.25, 1.9, "#a3ada4");
    }
    return g;
  }
  if (type === "hq") {
    box(g, 0, 0.9, 0, 4.4, 1.3, 3.6, c);
    box(g, 0, 1.85, 0.15, 3.1, 0.9, 2.5, "#6f8a6b");
    box(g, 0, 1.9, -1.12, 2.4, 0.38, 0.08, glass);
    box(g, 0, 1.05, -1.86, 2.3, 0.14, 0.55, trim); // armored entrance canopy
    box(g, -1.1, 2.55, 0.2, 0.9, 0.65, 0.9, "#d2dcc0", spheregeo);
    const satRig = new THREE.Group();
    satRig.position.set(0.35, 2.72, 0.65);
    satRig.userData = { rotor: true, bAnim: "sat" };
    const sat = box(satRig, 0, 0, 0, 0.95, 0.16, 0.95, "#e2ecd2", cylgeo);
    sat.rotation.x = 0.45;
    box(satRig, 0, 0.28, -0.1, 0.1, 0.42, 0.1, "#38bdf8", cylgeo);
    g.add(satRig);
    box(g, -2.05, 0.82, 0, 0.55, 1.1, 3.1, "#4d6152");
    box(g, 2.05, 0.82, 0, 0.55, 1.1, 3.1, "#4d6152");
    box(g, 1.55, 3.2, 0.2, 0.12, 3.6, 0.12, "#c8d4b8");
    box(g, 2.15, 4.4, 0.2, 1.2, 0.72, 0.08, "#d9ee91");
    box(g, 0, 0.32, -2.15, 2.4, 0.05, 0.65, "#d8ce8a");
  } else if (type === "factory") {
    box(g, 0, 1.15, 0.2, 4.3, 1.9, 3.6, c);
    for (const z of [-0.7, 0.3, 1.3]) {
      box(g, 0, 2.32, z, 4.5, 0.42, 0.85, trim);
      box(g, 0, 2.42, z - 0.44, 3.8, 0.16, 0.06, glass);
    }
    box(g, -0.85, 1.0, -1.65, 1.75, 1.55, 0.14, "#243531");
    box(g, -0.85, 0.32, -2.05, 1.9, 0.06, 0.7, "#c9bc78"); // loading bay stripe
    box(g, 1.25, 1.4, -1.65, 1.1, 0.45, 0.1, glass);
    box(g, 1.65, 3.1, 1.25, 0.55, 2.5, 0.55, steel, cylgeo);
    box(g, 1.65, 4.35, 1.25, 0.66, 0.18, 0.66, "#c29265", cylgeo);
  } else if (type === "airfield") {
    box(g, 0, 0.34, 0, 7.4, 0.28, 5.4, "#5d6b63");
    box(g, -1.1, 1.1, 1.1, 3.3, 1.65, 3.1, c);
    box(g, -1.1, 1.98, 1.1, 3.5, 0.55, 3.2, trim, cylgeo).rotation.x = Math.PI / 2;
    box(g, -1.1, 1.0, -0.48, 2.4, 1.4, 0.12, "#243531");
    box(g, 4, 0.18, -1, 5.4, 0.12, 24, "#434e4b");
    for (let i = -10; i <= 10; i += 2)
      box(g, 4, 0.26, i - 1, 0.14, 0.02, 0.8, "#e6e7ca");
    for (const tz of [-11.5, 9.5]) for (const tx of [2.4, 3.2, 4.8, 5.6]) {
      box(g, tx, 0.26, tz, 0.38, 0.02, 1.35, "#eef0d4"); // runway threshold piano keys
    }
    for (const x of [1.6, 6.4])
      for (let i = -11; i < 12; i += 3)
        box(g, x, 0.34, i, 0.14, 0.14, 0.14, "#e6d88b");
    box(g, -2.3, 3.1, 2.1, 0.9, 5.2, 0.9, "#738274");
    box(g, -2.3, 5.85, 2.1, 2.0, 0.85, 2.0, glass);
    box(g, -2.3, 6.42, 2.1, 2.15, 0.18, 2.15, trim);
    const atcRig = new THREE.Group();
    atcRig.position.set(-2.3, 6.85, 2.1);
    atcRig.userData = { rotor: true, bAnim: "radar" };
    box(atcRig, 0, 0, 0, 1.35, 0.38, 0.24, "#e2ecd0");
    box(atcRig, 0, 0.32, 0, 0.16, 0.22, 0.16, "#f43f5e", spheregeo);
    g.add(atcRig);
  } else if (type === "subpen") {
    // Buildable Coastal Rock-Vaulted Submarine Pen (reinforced concrete arch carved into coastal rock + blast doors)
    box(g, 0, 1.85, 0, 7.6, 3.6, 8.8, "#525b56");
    box(g, 0, 3.85, 0, 6.4, 1.35, 8.2, "#677066");
    box(g, 0, 1.25, -4.45, 5.2, 2.35, 0.25, "#1e293b");
    box(g, -2.9, 1.4, -4.55, 1.1, 2.7, 0.55, "#7c857d");
    box(g, 2.9, 1.4, -4.55, 1.1, 2.7, 0.55, "#7c857d");
    box(g, 0, 4.7, 1.2, 0.22, 1.6, 0.22, "#cbd5e1", cylgeo);
    box(g, 0, 5.3, 1.2, 1.2, 0.3, 0.14, "#38bdf8");
  } else if (type === "port") {
    box(g, 0, 0.22, 0, 5.6, 0.44, 7.6, "#7b8577");
    box(g, -1.2, 1.15, -1.3, 2.4, 1.65, 2.4, c);
    box(g, -1.2, 2.05, -1.3, 2.6, 0.22, 2.6, trim);
    for (const z of [-0.2, 2.0]) {
      box(g, 1.25, 2.9, z, 0.28, 5.4, 0.28, "#d95b43");
      box(g, 1.25, 4.1, z, 0.32, 0.9, 0.32, "#f1f5f9");
      box(g, -0.1, 5.5, z, 4.2, 0.28, 0.28, "#d95b43");
      box(g, 1.75, 5.85, z, 0.24, 0.24, 0.24, z < 0 ? "#22c55e" : "#ef4444", spheregeo);
    }
    box(g, -1.5, 0.9, 2.0, 1.1, 1.3, 1.1, "#9ea894", cylgeo);
    // Stacked maritime cargo containers
    box(g, -1.3, 0.72, 0.45, 1.1, 0.56, 0.6, "#a65c4b");
    box(g, -1.3, 1.28, 0.45, 1.05, 0.54, 0.58, "#4c7885");
    box(g, 0.1, 0.72, -2.55, 1.15, 0.56, 0.62, "#6a8058");
  } else if (type === "refinery") {
    for (const x of [-1.25, 0.1, 1.35]) {
      const h = x === 0.1 ? 3.5 : 2.7;
      box(g, x, h / 2 + 0.25, -0.2, 0.95, h, 0.95, "#a3b099", cylgeo);
      box(g, x, h + 0.32, -0.2, 1.05, 0.14, 1.05, "#d4b572", cylgeo);
    }
    box(g, 0, 2.1, -0.2, 3.0, 0.16, 0.16, steel);
    box(g, 0, 0.75, 1.55, 3.4, 0.95, 1.1, c);
    box(g, 0, 0.95, 2.12, 2.1, 0.32, 0.06, glass);
    box(g, -1.85, 2.4, 1.35, 0.2, 4.4, 0.2, steel, cylgeo);
    const flare = box(g, -1.85, 4.85, 1.35, 0.42, 0.65, 0.42, "#fb923c", conegeo);
    flare.userData = { rotor: true, bAnim: "flare" };
  } else if (type === "radar") {
    box(g, 0, 0.85, 0, 2.1, 1.3, 2.1, c);
    box(g, 0, 2.1, 0, 0.65, 1.5, 0.65, steel, cylgeo);
    const radarRig = new THREE.Group();
    radarRig.position.set(0, 3.3, 0);
    radarRig.userData = { rotor: true, bAnim: "radar" };
    const dish = box(radarRig, 0, 0, 0, 2.9, 1.25, 0.24, "#d9e6c6");
    dish.rotation.x = -0.32;
    box(radarRig, 0, 0.12, -0.35, 0.16, 0.16, 0.72, "#38bdf8");
    box(radarRig, 0, 0.82, 0.15, 0.32, 0.32, 0.32, "#ef4444", spheregeo);
    g.add(radarRig);
  } else if (type === "missile") {
    box(g, 0, 0.65, 0, 3.2, 0.85, 3.2, steel, cylgeo);
    box(g, 0, 1.2, 0, 2.2, 0.55, 2.2, c);
    for (let i = 0; i < 4; i++) {
      const m = box(g, -0.82 + i * 0.55, 1.85, -0.1, 0.38, 0.38, 2.5, "#d8dec0");
      m.rotation.x = -0.52;
      const tip = box(g, -0.82 + i * 0.55, 2.48, -1.15, 0.32, 0.45, 0.32, "#ef4444", conegeo);
      tip.rotation.x = -Math.PI / 2 - 0.52;
    }
    box(g, 0, 2.2, 1.1, 0.6, 0.45, 0.6, "#8fa49a", spheregeo);
  } else if (type === "power") {
    for (const x of [-1.25, 1.25]) {
      box(g, x, 1.05, -0.3, 1.65, 1.6, 2.9, "#607062");
      box(g, x, 2.55, 0.95, 0.75, 2.4, 0.75, "#b0b6ac", cylgeo);
      box(g, x, 3.78, 0.95, 0.82, 0.16, 0.82, "#d89f6b", cylgeo);
    }
    box(g, 0, 0.72, -1.9, 4.2, 0.85, 0.9, steel);
    for (const x of [-1.2, 0, 1.2]) box(g, x, 1.4, -1.9, 0.18, 0.65, 0.18, "#d4e0c8", cylgeo);
    const core = box(g, 0, 1.95, -0.3, 0.75, 1.15, 0.75, "#38bdf8", cylgeo);
    core.userData = { rotor: true, bAnim: "core" };
  } else if (type === "camp") {
    for (const x of [-1.3, 1.3]) {
      box(g, x, 0.75, 0.1, 1.9, 1.05, 3.2, "#637457");
      box(g, x, 1.45, 0.1, 2.1, 0.55, 3.35, "#7e8a64", gabledRoof);
    }
    box(g, 0, 2.1, 1.5, 0.75, 3.2, 0.75, steel);
    box(g, 0, 3.8, 1.5, 1.25, 0.5, 1.25, trim);
    box(g, 0, 0.32, -1.9, 4.2, 0.1, 0.7, "#b6b496");
  } else if (type === "arms") {
    box(g, 0, 1.1, 0, 4.6, 1.9, 4.0, "#667462");
    for (const x of [-1.5, 0, 1.5]) box(g, x, 2.28, 0, 1.35, 0.52, 4.2, trim);
    box(g, 1.75, 3.15, 1.45, 0.58, 2.4, 0.58, steel, cylgeo);
    box(g, -1.4, 0.95, -2.05, 1.5, 1.35, 0.12, "#243531");
  } else if (type === "supply") {
    box(g, 0, 1.1, 1.05, 4.3, 1.75, 2.1, "#6c7a5c");
    box(g, 0, 2.1, 1.05, 4.5, 0.45, 2.25, trim, gabledRoof);
    for (let i = 0; i < 6; i++)
      box(
        g,
        ((i % 3) - 1) * 1.25,
        0.58,
        Math.floor(i / 3) * 1.15 - 1.55,
        0.92,
        0.78,
        0.82,
        i % 2 ? "#b8a979" : "#87966e",
      );
  } else if (type === "repair") {
    box(g, 0, 1.2, 0.55, 4.6, 2.0, 3.6, "#677763");
    box(g, 0, 2.38, 0.55, 5.0, 0.42, 4.0, trim);
    box(g, 0, 1.1, -1.32, 3.1, 1.85, 0.14, "#22322d");
    for (const x of [-1.95, 1.95]) box(g, x, 2.4, -1.65, 0.2, 4.2, 0.2, "#c8b878");
    box(g, 0, 4.4, -1.65, 4.2, 0.22, 0.24, "#c8b878");
  } else if (type === "mine") {
    for (let i = -1; i <= 1; i++) {
      box(g, i * 1.45, 0.42, 0, 0.72, 0.65, 0.72, "#786e56", conegeo);
      box(g, i * 1.45, 0.28, 1.1, 0.55, 0.25, 0.55, "#5b5241", cylgeo);
    }
  }
  const out = optimizeStatic(g);
  buildingTemplates.set(type, out);
  return out.clone(true);
}
let operationalFacilityKey = "";
function addBuilding(type, x, z) {
  operationalFacilityKey = "";
  const mesh = buildingModel(type);
  mesh.position.set(x, 0, z);
  scene.add(mesh);
  buildings.push({
    type,
    x,
    z,
    hp: type === "hq" ? 2200 : type === "wall" ? 260 : 500,
    max: type === "hq" ? 2200 : type === "wall" ? 260 : 500,
    ammo: type === "missile" ? 30 : 0,
    mesh,
    bounds: new THREE.Sphere(new THREE.Vector3(x, 2, z), type === "airfield" ? 18 : 6),
    cooldown: 0,
  });
  return buildings.at(-1);
}
addBuilding("hq", base.x, base.z);
for (let i = 0; i < 42; i++) {
  const x = -230 + i * 11,
    z = -143 + Math.sin(i * 0.7) * 9;
  if (!land(x, z)) continue;
  const h = 7 + rand() * 13;
  box(
    terrain,
    x,
    h * 0.25,
    z,
    9 + rand() * 8,
    h,
    7 + rand() * 9,
    "#626b5c",
    spheregeo,
  );
}
for (const c of cities) {
  for (let i = -3; i <= 3; i++)
    box(terrain, c.x + i * 3, 0.16, c.z + 10, 3, 0.08, 2, "#858a7c");
}
// Base perimeter and landing strips are physical world objects.
for (let i = -3; i <= 3; i++) {
  box(terrain, base.x - 14, 0.6, base.z + i * 4, 0.5, 1.2, 2.4, "#b4b59a");
  box(terrain, base.x + 14, 0.6, base.z + i * 4, 0.5, 1.2, 2.4, "#b4b59a");
}
const ring = new THREE.Group();
const ringInner = new THREE.Mesh(
  new THREE.RingGeometry(3.7, 4.15, 48),
  new THREE.MeshBasicMaterial({ color: "#e4f796", side: THREE.DoubleSide }),
);
ringInner.rotation.x = -Math.PI / 2;
const ringOuter = new THREE.Mesh(
  new THREE.RingGeometry(5.1, 5.35, 48),
  new THREE.MeshBasicMaterial({ color: "#8fe6ff", transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
);
ringOuter.rotation.x = -Math.PI / 2;
ring.add(ringInner, ringOuter);
ring.position.y = 0.3;
scene.add(ring);
const ghost = new THREE.Group();
let touchBuildSite = null;
let demolishing = false;
let demolitionTarget = null;
const ghostMaterial = new THREE.MeshBasicMaterial({
  color: "#a5ef99", transparent: true, opacity: 0.5, depthWrite: false,
});
ghost.visible = false;
scene.add(ghost);
function createCitySurfaceTexture() {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const sample = (x, y) => {
    const hash = Math.imul(x + 37, 374761393) ^ Math.imul(y + 13, 668265263);
    return (Math.imul(hash ^ (hash >>> 13), 1274126177) >>> 24) / 255;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const stain = sample(x >> 3, y >> 3);
      const vertical = sample(x >> 2, y >> 5);
      const grain = sample(x, y);
      const shade = Math.round(225 + grain * 24 - stain * 21 - vertical * 11);
      const offset = (y * size + x) * 4;
      data.set([shade, shade, shade, 255], offset);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
const citySurfaceTexture = createCitySurfaceTexture();
let citySurfaceMaterial;
const roofProfile = new THREE.Shape();
roofProfile.moveTo(-0.5, 0);
roofProfile.lineTo(0.5, 0);
roofProfile.lineTo(0, 1);
roofProfile.closePath();
const gabledRoof = new THREE.ExtrudeGeometry(roofProfile, { depth: 1, bevelEnabled: false });
gabledRoof.translate(0, 0, -0.5);
const streetFacingWindow = new THREE.PlaneGeometry(1, 1).rotateY(Math.PI);
const sideFacingWindow = new THREE.PlaneGeometry(1, 1).rotateY(Math.PI / 2);
const cityArchitecture = {
    赤岩聯邦: { walls: ["#b87b60", "#c2997a", "#c9b095"], roof: "#6e4638", rooftop: "#9e775e", height: 0.95 },
    北境同盟: { walls: ["#b4bcc0", "#96a6b0", "#c4cccf"], roof: "#3f5361", rooftop: "#738794", height: 1.15 },
    金原公國: { walls: ["#d4b684", "#bda986", "#dcc79f"], roof: "#84643f", rooftop: "#b39770", height: 0.9 },
    蒼海共和國: { walls: ["#a8bdc2", "#bac6bd", "#859fa8"], roof: "#375c68", rooftop: "#6d8f96", height: 1.25 },
};
const cityLotSpacing = { x: 6.4, z: 6.6 };
const cityAvenueWidth = 6.4;
function maxCityHalfExtent(city, index) {
  // 1. Pairwise Euclidean clearance against every other city (guarantee >= 4u green gap, no overlap)
  let pairCap = Infinity;
  for (let j = 0; j < cities.length; j++) {
    if (j === index) continue;
    const other = cities[j];
    const dist = Math.hypot(city.x - other.x, city.z - other.z);
    if (dist < pairCap) pairCap = dist;
  }
  const safePairHalf = Math.max(15.5, pairCap * 0.45 - 1.5);
  // 2. Island shoreline clearance across 16 directions (guarantee 0 ocean overhang)
  let shoreCap = 54;
  for (let k = 0; k < 16; k++) {
    const ang = (k / 16) * Math.PI * 2;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    let r = 10;
    while (r < shoreCap && land(city.x + ca * (r + 2.5), city.z + sa * (r + 2.5))) r += 2;
    if (r < shoreCap) shoreCap = r;
  }
  const safeShoreHalf = Math.max(14, shoreCap - 2);
  return Math.min(safePairHalf, safeShoreHalf);
}
const urbanDistricts = cities.map((city, index) => {
  const capital = city.name.includes("首");
  const targetR = index >= 32 ? (capital ? 36 : 28) : index >= 20 ? (capital ? 32 : 25) : capital ? 24 : 20;
  const maxHalf = Math.min(targetR, maxCityHalfExtent(city, index));
  const columns = Math.max(5, Math.floor((maxHalf * 2 - 3.6) / cityLotSpacing.x));
  const rows = Math.max(5, Math.floor((maxHalf * 2 - 3.6) / cityLotSpacing.z));
  return {
    x: city.x, z: city.z, rows, columns,
    halfWidth: maxHalf,
    halfDepth: maxHalf,
  };
});
const cityFacilityTypes = ["camp", "factory", "arms", "supply", "repair", "power", "refinery", "airfield", "radar", "missile", "mine"];
const civicBuildingSpecs = {
  hospital: { name: "軍民聯合醫院", effect: "周邊我軍自動回血 +8/s、穩定 +0.08/s" },
  techlab: { name: "科技研發中心", effect: "全軍訓練加速 +8%、研發分紅" },
  tradehub: { name: "商業金融中心", effect: "持續商業稅收分紅 +$4.5/s" },
  powergrid: { name: "民生電網變電站", effect: "全國電網供電 +12" },
  depot: { name: "戰備糧倉物流站", effect: "穩定補給產出 +2.5/s、穩定 +0.06/s" },
};
const civicBuildingKeys = Object.keys(civicBuildingSpecs);
function buildCivicArchitecture(houses, details, x, z, type, skyline) {
  if (type === "hospital") {
    box(houses, x, 1.45, z, 3.0, 2.9, 2.6, "#e8edf0");
    box(houses, x, 3.0, z, 3.15, 0.22, 2.75, "#cfd9df");
    box(details, x, 3.16, z, 1.35, 0.08, 0.36, "#e11d48");
    box(details, x, 3.16, z, 0.36, 0.08, 1.35, "#e11d48");
    box(details, x, 1.2, z - 1.32, 2.2, 0.45, 0.06, "#38bdf8");
  } else if (type === "techlab") {
    box(houses, x, 1.8, z, 2.6, 3.6, 2.6, "#94a3b8");
    box(houses, x, 3.85, z, 1.75, 1.35, 1.75, "#38bdf8", spheregeo);
    box(details, x + 0.9, 4.4, z + 0.8, 0.1, 1.9, 0.1, "#e2e8f0");
    box(details, x - 0.9, 4.1, z - 0.8, 0.1, 1.4, 0.1, "#e2e8f0");
    box(details, x, 1.8, z - 1.32, 2.1, 2.2, 0.06, "#0ea5e9");
  } else if (type === "tradehub") {
    box(houses, x - 0.55, 2.7, z, 1.45, 5.4, 1.7, "#cbd5e1");
    box(houses, x + 0.65, 3.5, z + 0.1, 1.35, 7.0, 1.6, "#94a3b8");
    box(houses, x + 0.65, 7.25, z + 0.1, 0.9, 0.55, 1.1, "#f59e0b");
    box(details, x + 0.65, 8.1, z + 0.1, 0.1, 1.3, 0.1, "#fde047");
    box(details, x + 0.65, 3.6, z - 0.72, 1.0, 5.2, 0.06, "#38bdf8");
  } else if (type === "powergrid") {
    box(houses, x - 0.8, 1.65, z, 1.15, 3.3, 1.15, "#a8b2b8", cylgeo);
    box(houses, x + 0.8, 1.65, z, 1.15, 3.3, 1.15, "#a8b2b8", cylgeo);
    box(houses, x, 0.7, z + 0.9, 2.6, 1.4, 1.0, "#64748b");
    box(details, x, 1.55, z + 0.9, 0.85, 0.5, 0.6, "#22d3ee");
    box(details, x, 2.8, z - 0.9, 0.16, 3.4, 0.16, "#94a3b8");
  } else {
    box(houses, x - 0.75, 1.2, z, 1.25, 2.4, 2.6, "#b8a88a", cylgeo);
    box(houses, x + 0.75, 1.2, z, 1.25, 2.4, 2.6, "#b8a88a", cylgeo);
    box(details, x - 0.6, 0.48, z - 1.55, 1.1, 0.62, 0.55, "#d97706");
    box(details, x + 0.7, 0.48, z - 1.55, 1.1, 0.62, 0.55, "#2563eb");
  }
}
function pickCityArchetype(city, idx, capital) {
  if (city.name.includes("港") || city.name.includes("灣") || city.name.includes("潮")) return "crescent";
  if (city.name.includes("堡") || city.name.includes("塞") || city.name.includes("嶺")) return "citadel";
  if (capital) return "radial";
  return ["radial", "terraced", "avenue", "citadel", "crescent"][idx % 5];
}
function cityOrganicRadius(cityIdx, angle, maxR) {
  const s = (cityIdx + 1) * 1.6180339;
  const wave =
    0.88
    + 0.09 * Math.sin(angle * 2 + s * 3.1)
    + 0.06 * Math.cos(angle * 3 - s * 5.7)
    + 0.03 * Math.sin(angle * 5 + s * 2.3);
  return maxR * Math.max(0.74, Math.min(0.99, wave));
}
function citySectorDensity(cityIdx, angle) {
  const s = (cityIdx + 1) * 2.173;
  const v = 0.5 + 0.32 * Math.sin(angle * 2 + s * 1.9) + 0.18 * Math.cos(angle * 3 - s * 3.7);
  return Math.max(0.18, Math.min(1.0, v));
}
function buildOrganicCityBase(houses, details, city, cityIdx, maxR, skyline) {
  // No giant gray base slab under cities (per user feedback) — buildings & paved avenues sit cleanly on natural island grass!
  // Only subtle paved central avenues bounded strictly inside the city & island shoreline + central stone fountain plaza
  const halfLen = Math.max(8, maxR * 0.86);
  const clampRoadLen = (dx, dz) => {
    let l = halfLen;
    while (l > 6 && !land(city.x + dx * (l + 2), city.z + dz * (l + 2))) l -= 1.5;
    return l;
  };
  const lenE = clampRoadLen(1, 0), lenW = clampRoadLen(-1, 0);
  const lenS = clampRoadLen(0, 1), lenN = clampRoadLen(0, -1);
  const wEW = lenE + lenW, cEW = (lenE - lenW) * 0.5;
  const wNS = lenS + lenN, cNS = (lenS - lenN) * 0.5;
  box(houses, cEW, 0.14, 0, wEW, 0.025, 2.8, "#4a504d");
  box(houses, 0, 0.142, cNS, 2.8, 0.025, wNS, "#4a504d");
  for (let x = -lenW + 1.5; x < lenE - 1.5; x += 2.4) {
    if (Math.abs(x) > 3.2) box(details, x, 0.16, 0, 0.9, 0.012, 0.05, "#c2b593");
  }
  for (let z = -lenN + 1.5; z < lenS - 1.5; z += 2.4) {
    if (Math.abs(z) > 3.2) box(details, 0, 0.16, z, 0.05, 0.012, 0.9, "#c2b593");
  }
  // Central fountain stone ring only (small, crisp, directly on grass)
  box(details, 0, 0.16, 0, 5.4, 0.06, 5.4, "#8b9286", roundPadGeo);
  return { outerPts: [], roadAngles: [0, Math.PI / 2, Math.PI, -Math.PI / 2] };
}
function buildRealisticUrbanBuilding(houses, details, x, z, width, depth, h, j, row, broad, skyline, nation) {
  const wallCol = skyline.walls[j % 3];
  const trimCol = skyline.walls[(j + 1) % 3];
  // 1. Ground-floor commercial podium + entrance awning + dark glass lobby
  const podH = Math.min(1.15, h * 0.35);
  box(houses, x, podH / 2, z, width + 0.22, podH, depth + 0.22, "#7e847c");
  box(details, x, podH + 0.04, z - depth / 2 - 0.18, width * 0.7, 0.08, 0.32, skyline.roof);
  box(details, x, podH * 0.45, z - depth / 2 - 0.13, width * 0.44, podH * 0.78, 0.06, "#2c3d42");

  // 2. Main shaft (cylindrical glass tower for modern corner towers, or detailed pilastered block)
  if (h >= 6.5 && j % 5 === 0) {
    const rad = Math.min(width, depth) * 0.96;
    box(houses, x, h / 2, z, rad, h, rad, wallCol, cylgeo);
    box(houses, x, h + 0.18, z, rad * 0.82, 0.36, rad * 0.82, skyline.roof, cylgeo);
    box(details, x, h + 0.95, z, 0.1, 1.4, 0.1, "#cbd5e1");
    for (let fl = 1.4; fl < h - 0.4; fl += 1.25) {
      box(details, x, fl, z, rad + 0.08, 0.12, rad + 0.08, "#94a3b8", cylgeo);
    }
    return;
  }
  box(houses, x, h / 2, z, width, h, depth, wallCol);
  // Architectural cornice & vertical corner pilasters for realistic depth
  box(details, x, h * 0.52, z, width + 0.12, 0.14, depth + 0.12, trimCol);
  for (const sx of [-1, 1]) {
    box(details, x + sx * (width * 0.48), h / 2, z - depth / 2 - 0.01, 0.18, h * 0.94, 0.12, trimCol);
  }

  // 3. Varied realistic roofs: pitched residential w/ chimney, Art-Deco stepped penthouse, or rooftop terrace/helipad/solar
  if (h < 5 && (j + row) % 3 !== 0) {
    const pitch = nation === "北境同盟" ? 1.15 : 0.78;
    box(houses, x, h, z, width + 0.28, pitch, depth + 0.28, skyline.roof, gabledRoof);
    if (j % 2 === 0) box(details, x + width * 0.26, h + pitch * 0.55, z + depth * 0.18, 0.28, 0.65, 0.28, "#7b6c63");
  } else {
    // Parapet roof rim
    box(houses, x, h + 0.12, z, width + 0.2, 0.24, depth + 0.2, skyline.roof);
    if (h >= 5.8 && (j + row) % 3 !== 1) {
      const upper = broad ? 1.85 : 1.25;
      const uw = width * 0.68, ud = depth * 0.7;
      box(houses, x, h + 0.24 + upper / 2, z, uw, upper, ud, trimCol);
      box(houses, x, h + 0.3 + upper, z, uw + 0.14, 0.16, ud + 0.14, skyline.roof);
      // Rooftop terrace greenery + comms mast
      box(details, x - width * 0.36, h + 0.38, z - depth * 0.32, 0.42, 0.36, 0.42, "#4a7c4d", spheregeo);
      box(details, x + uw * 0.25, h + 0.35 + upper + 0.6, z, 0.08, 1.2, 0.08, "#cbd5e1");
      box(details, x, h + 0.75, z - ud / 2 - 0.02, uw * 0.74, 0.32, 1, "#d9bd78", streetFacingWindow);
    } else if (broad && j % 4 === 0) {
      if (j % 8 === 0) {
        // Rooftop helipad ring or blue solar panel array
        box(details, x, h + 0.28, z, 1.45, 0.06, 1.45, "#e2e8f0", cylgeo);
        box(details, x, h + 0.31, z, 0.85, 0.06, 0.2, "#facc15");
      } else {
        box(details, x - 0.45, h + 0.3, z, 0.72, 0.08, 1.4, "#1e3a8a");
        box(details, x + 0.45, h + 0.3, z, 0.72, 0.08, 1.4, "#1d4ed8");
      }
    } else if (j % 3 === 0) {
      const loft = broad ? 0.85 : 0.48;
      box(houses, x + width * 0.12, h + 0.24 + loft / 2, z, width * 0.54, loft, depth * 0.52, skyline.rooftop);
      // HVAC unit detail
      box(details, x - width * 0.25, h + 0.36, z + depth * 0.18, 0.44, 0.26, 0.44, "#94a3b8");
    }
  }

  // 4. Layered realistic windows (cool glass + warm lit interior accents)
  for (let floor = 1.25; floor < h - 0.2; floor += 1.18) {
    const litFront = ((j + Math.floor(floor)) % 4 === 0) ? "#d9bd78" : "#557178";
    const litSide = ((j + Math.floor(floor)) % 5 === 1) ? "#d4b472" : "#557178";
    box(details, x, floor, z - depth / 2 - 0.02, width * 0.72, 0.34, 1, litFront, streetFacingWindow);
    box(details, x + width / 2 + 0.02, floor, z, 1, 0.34, depth * 0.72, litSide, sideFacingWindow);
  }
}
const builtCityLots = [];
function placeCityLot(city, x, z, width, depth) {
  const wx = city.x + x, wz = city.z + z;
  const halfWidth = width / 2, halfDepth = depth / 2;
  const gap = 3.4;
  if (![-halfWidth, halfWidth].every((dx) => [-halfDepth, halfDepth].every((dz) => land(wx + dx, wz + dz))) ||
      builtCityLots.some((lot) =>
        Math.abs(lot.x - wx) < lot.halfWidth + halfWidth + gap &&
        Math.abs(lot.z - wz) < lot.halfDepth + halfDepth + gap)) return false;
  for (const area of urbanDistricts) {
    const dx = Math.abs(area.x - wx), dz = Math.abs(area.z - wz);
    if ((dx < cityAvenueWidth / 2 + halfWidth && dz < area.halfDepth + halfDepth) ||
        (dz < cityAvenueWidth / 2 + halfDepth && dx < area.halfWidth + halfWidth)) return false;
  }
  builtCityLots.push({ x: wx, z: wz, halfWidth, halfDepth });
  city.buildingLots.push({ x, z, halfWidth, halfDepth });
  return true;
}
for (const c of cities) {
  const isCap = c.name.includes("首");
  const coreHalf = isCap ? 14 : 11;
  urbanDistricts.push({ x: c.x, z: c.z, halfWidth: coreHalf, halfDepth: coreHalf, ownerCity: c });
}
function clearOfOtherCities(city, worldX, worldZ, minDist = 35) {
  const minSq = minDist * minDist;
  for (let i = 0; i < cities.length; i++) {
    const other = cities[i];
    if (other === city) continue;
    const dx = worldX - other.x, dz = worldZ - other.z;
    if (dx * dx + dz * dz < minSq) return false;
  }
  return true;
}
function addOuterDistricts(city, houses, skyline, capital) {
  const seedBase = (city.index + 1) * 1.6180339;
  const baseAngle = (seedBase * Math.PI * 2) % (Math.PI * 2);
  const candidates = [];
  const lobeCount = capital ? 12 : 9;
  for (let k = 0; k < lobeCount; k++) {
    const jitter = Math.sin(seedBase * 7 + k * 2.3) * 0.34;
    const ang = baseAngle + (k / lobeCount) * Math.PI * 2 + jitter;
    const ring = k < 5 ? (28 + (k % 3) * 7) : k < 9 ? (48 + (k % 3) * 10) : (72 + (k % 2) * 14);
    const hw = 7 + ((city.index + k * 3) % 5);
    const hd = 7 + ((city.index * 2 + k * 5) % 5);
    candidates.push([Math.round(Math.cos(ang) * ring), Math.round(Math.sin(ang) * ring), hw, hd]);
  }
  const isl = city._island;
  if (isl) {
    const outAng = Math.atan2(city.z - isl.z, city.x - isl.x);
    for (const step of [36, 56, 78, 96]) {
      candidates.push([Math.round(Math.cos(outAng) * step), Math.round(Math.sin(outAng) * step), 9, 8]);
    }
  }
  const maxLobes = capital ? (5 + (city.index % 3)) : (2 + (city.index % 4));
  let count = 0;
  for (const [x, z, hw, hd] of candidates) {
    const worldX = city.x + x, worldZ = city.z + z;
    if (Math.hypot(worldX - base.x, worldZ - base.z) < 32 ||
        !clearOfOtherCities(city, worldX, worldZ, 44) ||
        ![-hw - 3, hw + 3].every((dx) => [-hd - 3, hd + 3].every((dz) => land(worldX + dx, worldZ + dz))) ||
        urbanDistricts.some((area) =>
          area.ownerCity !== city &&
          Math.abs(area.x - worldX) < area.halfWidth + hw + 6 &&
          Math.abs(area.z - worldZ) < area.halfDepth + hd + 6) ||
        urbanDistricts.some((area) =>
          area.ownerCity === city &&
          Math.abs(area.x - worldX) < area.halfWidth + hw + 2 &&
          Math.abs(area.z - worldZ) < area.halfDepth + hd + 2)) continue;
    const w = hw * 2, d = hd * 2;
    const industrial = city.nation === "金原公國" ? count % 2 === 1
      : city.nation === "蒼海共和國" ? count % 2 === 0 : count % 3 === 2;
    const cols = industrial ? 2 : Math.max(2, Math.floor(w / 5.5));
    const rows = Math.max(2, Math.floor(d / 5.5));
    // Pre-verify at least 4 buildings fit before placing any concrete pad (no empty cross-road squares!)
    const plannedLots = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const px = x + ((col + 0.5) / cols - 0.5) * (w - 3.2);
        const pz = z + ((row + 0.5) / rows - 0.5) * (d - 3.2);
        const width = industrial ? Math.min(4.8, (w - 4) / cols) : 2.35;
        const depth = industrial ? 2.1 : 1.95;
        const h = industrial ? (city.nation === "蒼海共和國" ? 2.3 : 1.65)
          : (1.55 + ((row * 3 + col + count + city.index) % 4) * 0.58) * skyline.height;
        plannedLots.push({ px, pz, width, depth, h, row, col });
      }
    }
    if (plannedLots.length < 4) continue;
    const placedLots = [];
    for (const lot of plannedLots) {
      if (placeCityLot(city, lot.px, lot.pz, lot.width, lot.depth)) placedLots.push(lot);
    }
    if (placedLots.length < 3) continue;
    urbanDistricts.push({ x: worldX, z: worldZ, halfWidth: hw, halfDepth: hd, ownerCity: city });
    city.districtHalfWidth = Math.max(city.districtHalfWidth, Math.abs(x) + hw);
    city.districtHalfDepth = Math.max(city.districtHalfDepth, Math.abs(z) + hd);
    box(houses, x, 0.11, z, w, 0.12, d, "#777c70");
    box(houses, x, 0.178, z, w, 0.022, Math.min(cityAvenueWidth, d * 0.25), "#474d49");
    box(houses, x, 0.181, z, Math.min(cityAvenueWidth, w * 0.25), 0.022, d, "#474d49");
    for (const lot of placedLots) {
      box(houses, lot.px, lot.h / 2, lot.pz, lot.width, lot.h, lot.depth, skyline.walls[(lot.row + lot.col + count) % 3]);
      box(houses, lot.px, lot.h, lot.pz, lot.width + 0.16, industrial ? 0.24 : 0.62, lot.depth + 0.15,
        skyline.roof, industrial ? boxgeo : gabledRoof);
    }
    count++;
    if (count >= maxLobes) break;
  }
  if (isl && (capital || city.name.includes("港") || city.index % 3 === 0)) {
    const outAng = Math.atan2(city.z - isl.z, city.x - isl.x);
    const rf = islandRadiusFactor(isl, outAng);
    const edgeX = isl.x + Math.cos(outAng) * (isl.radiusX * rf * 0.94);
    const edgeZ = isl.z + Math.sin(outAng) * (isl.radiusZ * rf * 0.94);
    const relX = edgeX - city.x, relZ = edgeZ - city.z;
    if (Math.hypot(relX, relZ) < 130 && clearOfOtherCities(city, edgeX, edgeZ, 30) && land(edgeX, edgeZ)) {
      box(houses, relX, 0.18, relZ, 4.2, 0.24, 4.2, "#737a6f");
      box(houses, relX, 1.2, relZ, 1.35, 1.9, 1.35, skyline.walls[0]);
      box(houses, relX, 2.35, relZ, 1.6, 0.35, 1.6, skyline.roof);
      city.frontierBeacon = { x: edgeX, z: edgeZ };
    }
  }
}
// 城區沿少數道路伸展；新增街廓及空地，不放大個別建物。
function buildConnectedDistricts(city, houses, skyline, capital) {
  const pads = [];
  if (!worldCampaign || (!capital && city.index % 3 !== 1)) return pads;
  const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const island = city._island;
  const good = (x, z) => worldContains(island, x, z) && clearOfOtherCities(city, x, z, 51) &&
    Math.hypot(x - base.x, z - base.z) > 46;
  for (let k = 0; k < 4 && pads.length < (capital ? 2 : 1); k++) {
    const [dx, dz] = directions[(k + city.index) % directions.length];
    const local = (d, side = 0) => [dx * d - dz * side, dz * d + dx * side];
    const world = (d, side = 0) => {
      const [x, z] = local(d, side);
      return { x: city.x + x, z: city.z + z };
    };
    const roadStart = Math.min(dx ? city.districtHalfWidth : city.districtHalfDepth, 34) - 1;
    for (const end of island.kind === "large" ? [74, 63] : [55, 47]) {
      const first = end - 25;
      const corners = [world(first - 4, -16), world(first - 4, 16), world(end + 9, 16), world(end + 9, -16)];
      if (!corners.every((p) => good(p.x, p.z)) || !corners.every((p, i) =>
        worldLandClear(island, p, corners[(i + 1) % 4])) ||
        ![-2, 0, 2].every((side) => worldLandClear(island, world(roadStart, side), world(end + 8, side)))) continue;
      const startLot = city.buildingLots.length, startGlobal = builtCityLots.length;
      const newLots = [];
      for (const d of [first, first + 8]) for (const side of [-8, 8]) {
        const [x, z] = local(d, side);
        if (placeCityLot(city, x, z, 3.8, 3.5)) newLots.push({ x, z });
      }
      if (newLots.length !== 4) {
        city.buildingLots.length = startLot;
        builtCityLots.length = startGlobal;
        continue;
      }
      const [roadX, roadZ] = local((roadStart + end + 8) / 2);
      const length = end + 8 - roadStart;
      box(houses, roadX, 0.17, roadZ, dx ? length : 4.4, 0.04, dx ? 4.4 : length, "#4a504d");
      for (const [index, { x, z }] of newLots.entries()) {
        const h = 2.1 + ((city.index + index) % 3) * 0.28;
        box(houses, x, h / 2, z, 3.8, h, 3.5, skyline.walls[index % 3]);
        box(houses, x, h, z, 4.0, 0.72, 3.7, skyline.roof, gabledRoof);
      }
      const site = world(end, (k % 2 ? 1 : -1) * 8);
      const [padX, padZ] = local(end, (k % 2 ? 1 : -1) * 8);
      box(houses, padX, 0.105, padZ, 13, 0.06, 13, "#8b8e73");
      pads.push({ ...site, radius: 6 });
      city.districtHalfWidth = Math.max(city.districtHalfWidth, Math.abs(padX) + 11);
      city.districtHalfDepth = Math.max(city.districtHalfDepth, Math.abs(padZ) + 11);
      break;
    }
  }
  return pads;
}
function urbanGrowth(city) { return city.developmentPads?.length ?? 0; }
function developedIncome(city) { return Math.round(city.reward * (1 + 0.10 * urbanGrowth(city))); }
// 與全軍金庫共用同一公式，避免戰術欄及佔領戰報顯示未分成的基礎收入。
function cityTaxIncome(city, projected = false, detailed = true) {
  const baseTax = developedIncome(city);
  const tier = city.fortressTier ?? 1;
  const tierFactor = tier === 3 ? 1.75 : tier === 2 ? 1.35 : 1;
  const governmentFactor = projected ? 1 : city.autonomous ? 0.8 : 1;
  const shared = !projected && city.sharedBy != null && units.some((unit) =>
    !unit.enemy && !unit.dead && !unit.disabled && unit.allyTroop && unit.jointOccupation &&
    unit.allyHome === city.sharedBy && unit.mode === "guard" && unit.guardCity === city.index);
  const tax = baseTax * tierFactor * governmentFactor * (shared ? 0.5 : 1);
  const refinery = city.facilities?.some((facility) => facility.type === "refinery" && facility.hp > 0) ? 14 : 0;
  const total = tax + refinery;
  return detailed ? {baseTax, tier, tierFactor, governmentFactor, shared, tax, refinery, total} : total;
}
function incomeAmount(value) {
  return Number.isInteger(Math.round(value * 100) / 100) ? String(Math.round(value)) : value.toFixed(2);
}
function displayTargetIncome(subject, isIsland = false) {
  const label = $("#rewardlabel"), reward = $("#reward"), note = $("#rewarddetail");
  if (isIsland) {
    const own = subject.controller === "player", ally = subject.controller === "ally";
    const localOwner = subject.controller === "enemy" ? aiIslandOwner(subject) : null;
    if (localOwner) {
      setText(label, `${localOwner.name}取得補給`);
      setText(reward, subject.contested ? "交戰中暫停" : `+${islandSupplyYield(subject)} 庫存 / 12 秒`);
      const cache = subject.specialCache > 0 ? `，可回收 ${subject.specialCache} 庫存` : "";
      const use = subject.id === "resource" ? "聚落民心影響產量"
        : subject.id === "pirate" ? "海盜倉庫" : subject.id === "ruins" ? "遺跡發掘" : "島上駐軍";
      setText(note, `${use}${cache}。補給不超過城市庫存上限。`);
      return;
    }
    const amount = ally ? Math.round(subject.bonusIncome * 0.6) : subject.bonusIncome;
    setText(label, own ? "我方實收" : ally ? "盟友共享收入" : "佔領後預估");
    setText(reward, `+$${incomeAmount(amount)} / 秒`);
    setText(note, ally ? `資源島基礎 +$${subject.bonusIncome}，盟友共享 60%。` : "資源島固定收益。");
  } else if (playerAllied(subject)) {
    setText(label, "盟友共享收入");
    setText(reward, "+$8 / 秒");
    setText(note, "盟城提供的聯盟分紅，不是佔領稅收。");
  } else {
    const info = cityTaxIncome(subject, !subject.owned);
    setText(label, subject.owned ? "我方實收" : "佔領後預估");
    setText(reward, `+$${incomeAmount(info.total)} / 秒`);
    const parts = [`基礎 $${subject.reward}`];
    if (info.baseTax !== subject.reward) parts.push(`城市開發 +$${info.baseTax - subject.reward}`);
    if (info.tier > 1) parts.push(`要塞 Lv.${info.tier} +${Math.round((info.tierFactor - 1) * 100)}%`);
    if (info.governmentFactor !== 1) parts.push("自治 80%");
    if (info.shared) parts.push("盟友共同駐守分成 50%");
    if (info.refinery) parts.push(`煉油廠 +$${info.refinery}`);
    if (!subject.owned) parts.push("按一般佔領、不分成估算");
    setText(note, parts.join("；") + "。");
  }
}
function localRecruitmentRule(subject, isIsland = false) {
  const mine = isIsland ? subject.controller === "player" : subject.owned;
  const remaining = Math.max(0, Math.ceil((subject.outpostRecruitAt ?? 0) - time));
  let reason = "";
  if (!mine) reason = "須先由我方控制";
  else if (!isIsland && subject.uprising) reason = "起義期間暫停";
  else if (!isIsland && subject.abandoned) reason = "撤軍期間暫停";
  else if (!isIsland && subject.autonomous) reason = "自治城市不徵調";
  else if (!subject.outpost) reason = "須先設軍事據點";
  else if (recruits >= reserveLimit) reason = `預備役已滿 ${reserveLimit}/${reserveLimit}`;
  else if (remaining) reason = `冷卻剩 ${remaining} 秒`;
  return {mine, reason, count: Math.min(isIsland ? 6 : 6 + urbanGrowth(subject), Math.max(0, reserveLimit - recruits))};
}
function showLocalRecruitment(subject, isIsland = false) {
  const button = $("#localrecruits"), rule = localRecruitmentRule(subject, isIsland);
  button.hidden = !rule.mine;
  button.disabled = !!rule.reason;
  setText(button, rule.reason ? `調用本地兵員（${rule.reason}）` : `調用本地兵員 +${rule.count} 名`);
  button.title = "我方軍事據點可補充預備役，不會直接生成部隊。每處據點冷卻 90 秒。";
}

function cityStockCap(city) {
  return (worldCampaign && ((city.fortressTier ?? 1) >= 2 || city.dynastyName) ? 900 : 500) + 60 * urbanGrowth(city);
}
function withinDevelopmentPad(city, x, z) {
  return city.developmentPads?.some((p) => Math.hypot(x - p.x, z - p.z) <= p.radius) ?? false;
}
for (const [i, c] of cities.entries()) {
  c.max = c.hp;
  c.stock = 500;
  c.owned = false;
  c.playerConquered = false;
  c.scouted = false;
  c.fort = 80 + i * 28;
  c.maxfort = c.fort;
  c.advancedDefense = i >= 6;
  c.mesh = new THREE.Group();
  c.mesh.position.set(c.x, 0, c.z);
  const houses = new THREE.Group();
  const details = new THREE.Group();
  const skyline = cityArchitecture[c.nation];
  const capital = c.name.includes("首");
  const { rows, columns, halfWidth, halfDepth } = urbanDistricts[i];
  const districtWidth = halfWidth * 2;
  const districtDepth = halfDepth * 2;
  const avenueEdge = cityAvenueWidth / 2;
  c.buildingLots = [];
  c.facilities = [];
  c.civicBuildings = [];
  c.districtHalfWidth = districtWidth / 2;
  c.districtHalfDepth = districtDepth / 2;
  c.archetype = pickCityArchetype(c, i, capital);
  const maxR = Math.min(halfWidth, halfDepth);
  const { roadAngles } = buildOrganicCityBase(houses, details, c, i, maxR, skyline);
  let facilityOffset;
  // Rich 3D city skyline inside organic irregular contour (dense core -> varied-density mid-ring -> sparse organic fringe)
  const targetCivic = capital ? 3 : 2;
  let placedCount = 0;
  const stepX = 5.95, stepZ = 6.05;
  const maxStep = Math.ceil(maxR / 5.8) + 1;
  const candidates = [];
  for (let gx = -maxStep; gx <= maxStep; gx++) {
    for (let gz = -maxStep; gz <= maxStep; gz++) {
      if (gx === 0 || gz === 0) continue; // keep central avenues passable for armor
      const sx = Math.sign(gx), sz = Math.sign(gz);
      const baseX = sx * ((Math.abs(gx) - 1) * stepX + 4.95);
      const baseZ = sz * ((Math.abs(gz) - 1) * stepZ + 5.05);
      const jHash = Math.sin((i + 1) * 13.7 + gx * 7.3 + gz * 11.1);
      const jHash2 = Math.cos((i + 1) * 9.1 + gx * 5.9 - gz * 8.3);
      const x = baseX + jHash * 0.45;
      const z = baseZ + jHash2 * 0.45;
      const r = Math.hypot(x, z);
      const ang = Math.atan2(z, x);
      const localMax = cityOrganicRadius(i, ang, maxR) - 1.2;
      if (r > localMax) continue;
      candidates.push({ x, z, r, rNorm: r / Math.max(1, localMax), ang, gx, gz, hash: Math.abs(jHash) });
    }
  }
  // Place from downtown core outward so center is always dense and rich
  candidates.sort((a, b) => a.r - b.r);
  for (let j = 0; j < candidates.length; j++) {
    const { x, z, rNorm, ang, gx, gz, hash } = candidates[j];
    const sectorDens = citySectorDensity(i, ang);
    // Varied density: dense core, irregular sector density mid-ring, sparse organic fringe with tree pockets
    const keepChance = rNorm < 0.62 ? 1.0 : rNorm < 0.86 ? (0.68 + sectorDens * 0.32) : (0.45 + sectorDens * 0.45);
    if (hash > keepChance && placedCount >= 12) {
      if (hash < keepChance + 0.18 && land(c.x + x, c.z + z)) {
        box(details, x, 0.65, z, 0.9, 1.0, 0.9, "#427347", spheregeo);
        box(details, x + 0.85, 0.52, z - 0.55, 0.72, 0.78, 0.72, "#528252", spheregeo);
      }
      continue;
    }
    if (!land(c.x + x, c.z + z)) continue;
    const densityBoost = rNorm < 0.46 ? 1.3 : rNorm < 0.76 ? (0.76 + sectorDens * 0.42) : 0.56;
    const h = (2.0 + rand() * (capital ? 8.6 : 4.4)) * densityBoost * skyline.height;
    const broad = rNorm < 0.5 ? j % 3 === 0 : j % 5 === 0;
    const width = broad ? 2.45 : 2.05;
    const depth = j % 4 === 0 ? 2.55 : 2.15;
    if (!placeCityLot(c, x, z, width, depth)) continue;
    placedCount++;
    if (!facilityOffset) {
      facilityOffset = { x, z };
      continue;
    }
    if (c.civicBuildings.length < targetCivic && placedCount >= 2 && placedCount <= 8) {
      const cType = civicBuildingKeys[(i + c.civicBuildings.length * 2) % civicBuildingKeys.length];
      if (!c.civicBuildings.includes(cType)) {
        c.civicBuildings.push(cType);
        buildCivicArchitecture(houses, details, x, z, cType, skyline);
        continue;
      }
    }
    if (j % 11 === 3 && rNorm > 0.4) {
      box(details, x, 0.23, z, 2.7, 0.11, 2.7, "#4d7c4f", roundPadGeo);
      box(details, x - 0.65, 0.82, z - 0.55, 0.85, 0.95, 0.85, "#3f6e44", spheregeo);
      box(details, x + 0.7, 0.72, z + 0.6, 0.75, 0.82, 0.75, "#528252", spheregeo);
      continue;
    }
    if (j % 13 === 5 && rNorm < 0.68) {
      box(houses, x, 0.85, z, 2.55, 1.7, 2.55, skyline.walls[1], roundPadGeo);
      box(houses, x, 1.95, z, 2.3, 1.15, 2.3, skyline.roof, spheregeo);
      continue;
    }
    const lotGroup = new THREE.Group();
    const detGroup = new THREE.Group();
    const rotY = 0;
    lotGroup.position.set(x, 0, z);
    lotGroup.rotation.y = rotY;
    detGroup.position.set(x, 0, z);
    detGroup.rotation.y = rotY;
    buildRealisticUrbanBuilding(lotGroup, detGroup, 0, 0, width, depth, h, j, Math.abs(gz), broad, skyline, c.nation);
    houses.add(lotGroup);
    details.add(detGroup);
  }
  c.developmentPads = buildConnectedDistricts(c, houses, skyline, capital);
  c.streetDetails = optimizeStatic(details);
  c.streetDetails.traverse((object) => { object.castShadow = false; });
  const buildingsMesh = optimizeStatic(houses);
  for (const part of buildingsMesh.children) {
    if (!part.isMesh) continue;
    if (!citySurfaceMaterial) {
      citySurfaceMaterial = part.material.clone();
      citySurfaceMaterial.map = citySurfaceTexture;
    }
    part.material = citySurfaceMaterial;
  }
  c.mesh.add(buildingsMesh, c.streetDetails);
  c.defMesh = new THREE.Group();
  for (const x of [-5.2, 5.2]) {
    box(c.defMesh, x, 0.42, 0, 1.5, 0.85, 5.4, "#86856f");
    box(c.defMesh, x, 1.05, 0, 1.35, 0.72, 1.55, "#677266");
    box(c.defMesh, x, 1.5, 0, 0.9, 0.42, 0.9, "#b36250", cylgeo);
    box(c.defMesh, x, 1.55, -0.95, 0.16, 0.16, 1.65, "#3e4b47");
  }
  const mobileSAM = createMilitaryModel(
    i % 2 ? "sam" : "aa",
    i > 13 ? 2 : i > 9 ? 3 : 1,
  );
  mobileSAM.position.set(8, 0, -5);
  c.defMesh.add(mobileSAM);
  if (c.advancedDefense) {
    const radar = buildingModel("radar");
    radar.position.set(-8, 0, -5);
    c.defMesh.add(radar);
  }
  c.defMesh.visible = false;
  c.mesh.add(c.defMesh);
  buildCityBeautification(c);
  syncCityUpgradeVisuals(c);
  const primaryType = cityFacilityTypes[i % cityFacilityTypes.length];
  facilityOffset ??= { x: 0, z: 0 };
  const isPortCity = worldCampaign ? c.port : c.name.includes("港") || c.name.includes("灣");
  const isFortCity = c.name.includes("堡") || c.name.includes("塞") || c.name.includes("城");
  const extraPool = capital
    ? ["factory", "airfield", "radar", "supply", "refinery"]
    : isPortCity
      ? ["refinery", "supply", "repair", "arms"]
      : isFortCity
        ? ["factory", "repair", "radar", "camp", "supply"]
        : ["supply", "refinery", "mine", "camp"];
  const targetFacCount = capital ? 4 : (isPortCity || isFortCity) ? 3 : 2;
  const assignedTypes = [primaryType];
  for (const cand of extraPool) {
    if (assignedTypes.length >= targetFacCount) break;
    if (!assignedTypes.includes(cand)) assignedTypes.push(cand);
  }
  const addedRescuePost = !assignedTypes.includes("repair");
  if (addedRescuePost) assignedTypes.push("repair");
  const baseFacRing = Math.min(22, Math.max(13, Math.min(c.districtHalfWidth, c.districtHalfDepth) + 2.8));
  const candidateFacOffsets = [
    facilityOffset,
    { x: baseFacRing, z: -3.6 },
    { x: -baseFacRing, z: 3.6 },
    { x: 0, z: baseFacRing },
    { x: 0, z: -baseFacRing },
    { x: baseFacRing * 0.78, z: baseFacRing * 0.78 },
    { x: -baseFacRing * 0.78, z: -baseFacRing * 0.78 },
  ];
  const facOffsets = [facilityOffset];
  for (let oi = 1; oi < candidateFacOffsets.length && facOffsets.length < assignedTypes.length; oi++) {
    const cand = candidateFacOffsets[oi];
    const wx = c.x + cand.x, wz = c.z + cand.z;
    if (land(wx, wz) && clearOfOtherCities(c, wx, wz, 28)) facOffsets.push(cand);
  }
  while (facOffsets.length < assignedTypes.length) {
    const a = (facOffsets.length * 1.9) + i * 0.7;
    facOffsets.push({ x: Math.cos(a) * 11, z: Math.sin(a) * 11 });
  }
  for (let slotIdx = 0; slotIdx < assignedTypes.length; slotIdx++) {
    const fType = assignedTypes[slotIdx];
    const off = facOffsets[slotIdx];
    const fMesh = buildingModel(fType);
    fMesh.scale.setScalar(fType === "airfield" ? 0.44 : 0.68);
    fMesh.position.set(off.x, 0.2, off.z);
    fMesh.visible = false;
    c.mesh.add(fMesh);
    c.facilities.push({
      type: fType,
      cityIndex: i,
      x: c.x + off.x,
      z: c.z + off.z,
      hp: 500,
      max: 500,
      ammo: 0,
      cooldown: 0,
      localRescuePost: fType === "repair" && addedRescuePost,
      mesh: fMesh,
    });
  }
  box(c.mesh, 0, 0.22, 0, 5.6, 0.16, 5.6, "#9ca494", cylgeo);
  box(c.mesh, 0, 0.32, 0, 3.8, 0.08, 3.8, "#60a5fa", cylgeo);
  if (capital) {
    box(c.mesh, 0, 1.35, 0, 3.2, 2.1, 3.2, skyline.walls[0]);
    box(c.mesh, 0, 2.85, 0, 1.75, 1.3, 1.75, skyline.roof, spheregeo);
    box(c.mesh, 0, 5.2, 0, 0.14, 4.2, 0.14, "#d0d9be");
    c.flag = box(c.mesh, 0.8, 6.8, 0, 1.6, 0.9, 0.08, "#b96855");
  } else {
    box(c.mesh, 0, 0.95, 0, 1.7, 1.4, 1.7, skyline.rooftop);
    box(c.mesh, 0, 4.3, 0, 0.13, 5.4, 0.13, "#c4ceb2");
    c.flag = box(c.mesh, 0.75, 6.3, 0, 1.45, 0.85, 0.07, "#b96855");
  }
  scene.add(c.mesh);
  const btn = document.createElement("button");
  btn.className = worldCampaign && c.port ? "city-label world-port" : "city-label";
  btn.innerHTML = `<b class="city-alliance" aria-hidden="true" hidden></b><span></span>${c.name}<small>未偵查</small>`;
  const fortBadge = document.createElement("em");
  fortBadge.className = "city-fort-work";
  fortBadge.hidden = true;
  btn.append(fortBadge);
  c.fortRepairBadge = fortBadge;
  btn.title = c.name;
  btn.onclick = (event) => {
    if (event.detail && dragged) return;
    selectCity(i);
    if (overviewActive) focusSelectedCity();
  };
  btn.ondblclick = () => {
    selectCity(i);
    focusSelectedCity();
  };
  $("#citylabels").append(btn);
  c.label = btn;
  c.bounds = new THREE.Sphere(
    new THREE.Vector3(c.x, 4, c.z),
    Math.hypot(c.districtHalfWidth, c.districtHalfDepth) + 26,
  );
}
const cityGridCellSize = 160;
const citySpatialGrid = new Map();
for (let i = 0; i < cities.length; i++) {
  const city = cities[i];
  const padX = city.districtHalfWidth + 14;
  const padZ = city.districtHalfDepth + 14;
  const gx0 = Math.floor((city.x - padX) / cityGridCellSize);
  const gx1 = Math.floor((city.x + padX) / cityGridCellSize);
  const gz0 = Math.floor((city.z - padZ) / cityGridCellSize);
  const gz1 = Math.floor((city.z + padZ) / cityGridCellSize);
  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      const key = (gx + 512) * 1024 + (gz + 512);
      let bucket = citySpatialGrid.get(key);
      if (!bucket) { bucket = []; citySpatialGrid.set(key, bucket); }
      bucket.push(city);
    }
  }
}
let operationalFacilityCache = [];
let operationalBuildingsCount = -1;
const operationalOwnedState = new Uint8Array(cities.length);
function operationalBuildings() {
  let dirty = operationalFacilityKey === "" || buildings.length !== operationalBuildingsCount;
  if (!dirty) {
    for (let i = 0; i < cities.length; i++) {
      const code = cities[i].owned ? (cities[i].uprising ? 2 : 1) : 0;
      if (operationalOwnedState[i] !== code) { dirty = true; break; }
    }
  }
  if (dirty) {
    operationalFacilityKey = "ok";
    operationalBuildingsCount = buildings.length;
    operationalFacilityCache = buildings.slice();
    for (let i = 0; i < cities.length; i++) {
      const city = cities[i];
      operationalOwnedState[i] = city.owned ? (city.uprising ? 2 : 1) : 0;
      if (city.owned && city.facilities) {
        for (let j = 0; j < city.facilities.length; j++) operationalFacilityCache.push(city.facilities[j]);
      }
    }
  }
  return operationalFacilityCache;
}
function findOperationalFacility(type, anchor = base, anyIsland = false) {
  const island = cityIsland(anchor);
  return operationalBuildings().filter((building) => building.type === type && building.hp > 0 &&
    !uprisingFacilityRestricted(null, building) &&
    (anyIsland || !island || (type === "port" ? portIsland(building) : cityIsland(building)) === island)).reduce((nearest, building) =>
    !nearest || Math.hypot(building.x - anchor.x, building.z - anchor.z) <
      Math.hypot(nearest.x - anchor.x, nearest.z - anchor.z) ? building : nearest, null);
}
function hasOperationalFacility(type) {
  return operationalBuildings().some((building) => building.type === type && building.hp > 0 &&
    !uprisingFacilityRestricted(null, building));
}
function hasRecruitmentCamp() {
  return operationalBuildings().some((building) => building.type === "camp" && building.hp > 0 &&
    !facilityCity(building)?.autonomous && !uprisingFacilityRestricted(null, building));
}
// 各城市的航空設施與工廠分離，不修改既有存檔或生產門檻。
const mappedAirBases = [];
for (const city of cities) {
  const island = cityIsland(city);
  let airport;
  search: for (const half of [8, 4, 0]) {
    for (const radius of [23, 30, 16, 38, 12, 8, 0]) {
      for (let i = 0; i < 16; i++) {
        const angle = (i + city.index * 3) * Math.PI / 8;
        const x = city.x + radius * Math.cos(angle), z = city.z + radius * Math.sin(angle);
        if (mappedAirBases.some((b) => Math.hypot(x - b.x, z - b.z) < b.half + half + 5)) continue;
        const dx = -Math.sin(angle), dz = Math.cos(angle);
        let clear = true;
        for (let along = -half; along <= half && clear; along += 2) {
          for (const across of [-2, 0, 2]) {
            const sx = x + dx * along + dz * across, sz = z + dz * along - dx * across;
            if (cityIsland({ x: sx, z: sz }) !== island || !land(sx, sz) ||
                cityBuildingAt(sx, sz, 0.4) ||
                city.facilities.some((f) => Math.hypot(sx - f.x, sz - f.z) < 4)) { clear = false; break; }
          }
        }
        if (!clear) continue;
        airport = { x, z, dx, dz, half, deckY: 0.65, cityIndex: city.index };
        break search;
      }
    }
  }
  // 極小的舊版島嶼若無空地，使用城市中心的高架垂直起降坪。
  city.airBase = airport ?? { x: city.x, z: city.z, dx: 0, dz: -1, half: 0, deckY: 3.5, cityIndex: city.index };
  mappedAirBases.push(city.airBase);
}
const airMarker = new THREE.Object3D();
for (const stripe of [false, true]) {
  const mesh = new THREE.InstancedMesh(boxgeo, mat(stripe ? "#ffe8ad" : "#48556a"), cities.length);
  mesh.name = stripe ? "城市空軍基地：中心線" : "城市空軍基地：起降道";
  for (const city of cities) {
    const strip = city.airBase;
    airMarker.position.set(strip.x, strip.deckY - (stripe ? 0.43 : 0.57), strip.z);
    airMarker.rotation.y = Math.atan2(strip.dx, strip.dz);
    airMarker.scale.set(stripe ? 0.26 : 4.6, stripe ? 0.08 : 0.22,
      strip.half ? strip.half * (stripe ? 1.65 : 2) : (stripe ? 2.2 : 4.6));
    airMarker.updateMatrix();
    mesh.setMatrixAt(city.index, airMarker.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  scene.add(mesh);
}
let cityFacilityRevision = 0;
let cityFacilityCacheRevision = -1;
let cityFacilityCache = [];
let worldFacilityCityRevision = -1;
let worldFacilityCache = [];
let worldFacilityBuildingsCount = -1;
function allCityFacilities() {
  if (cityFacilityCacheRevision !== cityFacilityRevision) {
    cityFacilityCacheRevision = cityFacilityRevision;
    cityFacilityCache = cities.flatMap((city) => city.facilities ?? []);
  }
  return cityFacilityCache;
}
function allWorldFacilities() {
  if (worldFacilityBuildingsCount !== buildings.length || worldFacilityCityRevision !== cityFacilityRevision || operationalFacilityKey === "") {
    worldFacilityBuildingsCount = buildings.length;
    worldFacilityCityRevision = cityFacilityRevision;
    worldFacilityCache = buildings.concat(allCityFacilities());
  }
  return worldFacilityCache;
}
function facilityCity(facility) {
  if (Number.isInteger(facility?.cityIndex)) return cities[facility.cityIndex] ?? null;
  return cities.includes(facility) ? facility : null;
}
function facilityStock(facility) {
  return facilityCity(facility)?.stock ?? supplyStock;
}
function consumeFacilityStock(facility, amount) {
  const city = facilityCity(facility);
  if (city) {
    const used = Math.min(city.stock, amount);
    city.stock -= used;
    return used;
  }
  const used = Math.min(supplyStock, amount);
  supplyStock -= used;
  return used;
}
const targetCity = $("#targetcity");
const targetNations = new Map();
const targetOptions = cities.map((city, index) => {
  if (!targetNations.has(city.nation)) {
    const group = document.createElement("optgroup");
    group.label = city.nation;
    targetNations.set(city.nation, group);
    targetCity.append(group);
  }
  const option = new Option(city.name, String(index));
  targetNations.get(city.nation).append(option);
  return option;
});
// Inter-city highway connecting lines removed per user preference (v0.7.5)
targetCity.onchange = () => {
  const index = Number(targetCity.value);
  selectCity(index);
  focusSelectedCity();
};
$("#focuscity").onclick = focusSelectedCity;
function selectNextEnemyCity() {
  const current = selectedResourceIsland ? -1 : selected;
  const isEnemy = (city) => city && !city.owned && !playerAllied(city);
  const origin = Number.isInteger(current) && current >= 0 && current < cities.length ? current : -1;
  // 與城鎮選單順序一致，不會選回當前城或只在兩個鄰近城之間往返。
  for (let step = 1; step <= cities.length; step++) {
    const idx = (origin + step) % cities.length;
    if (idx === origin || !isEnemy(cities[idx])) continue;
    selectCity(idx);
    focusSelectedCity();
    return;
  }
  notify(isEnemy(cities[origin]) ? "沒有其他未佔領的敵城。" : "所有敵方城鎮皆已控制或結盟。");
}
let resourceFocusIdx = -1;
function focusNextResourceIsland() {
  if (!resourceIslands.length) return;
  resourceFocusIdx = (resourceFocusIdx + 1) % resourceIslands.length;
  const isl = resourceIslands[resourceFocusIdx];
  selectResourceIsland(isl);
  overviewActive = false;
  focus.set(isl.x, 0, isl.z);
  cameraUpdate();
}
function focusActiveFront() {
  let hot = null, latest = -1;
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (!u.dead && (u.lastCombatAt ?? -1) > latest) {
      latest = u.lastCombatAt;
      hot = u;
    }
  }
  if (!hot) return notify("目前戰場暫無交火熱點。");
  overviewActive = false;
  focus.set(hot.x, 0, hot.z);
  zoom = Math.min(zoom, 130);
  cameraUpdate();
  notify("已切換至最新交火前線。");
}
if ($("#nextcity")) $("#nextcity").onclick = selectNextEnemyCity;
if ($("#nextresource")) $("#nextresource").onclick = focusNextResourceIsland;
function focusSelectedCity() {
  const city = cities[selected];
  focus.set(city.x, 0, city.z);
  zoom = Math.min(zoom, camera.aspect < 0.85 ? 100 : 72);
  cameraUpdate();
}
const battleLogEntries = [];
const playerVoyageReports = new Map();
const battleStats = { defeated: 0, captured: 0 };
let battleLogFilter = "all";
let unreadEventCount = 0;

function inferEventCategory(text, level) {
  if (level === "warn" || /警告|突襲|討伐|警戒|奪取|陣亡|受損|入侵/.test(text)) return "warn";
  if (level === "ally" || /盟軍|盟友|同盟|邀請|婉拒|聯合進攻/.test(text)) return "ally";
  if (level === "resource" || /資源島|礦|油|資金|中轉站|收入|補給/.test(text)) return "resource";
  return "info";
}
function updateEventBadge() {
  const badge = $("#eventbadge");
  if (!badge) return;
  badge.hidden = unreadEventCount <= 0;
  badge.textContent = unreadEventCount > 99 ? "99+" : String(unreadEventCount);
}
function renderBattleLog() {
  const statsEl = $("#battlestats");
  if (statsEl) statsEl.textContent = `擊毀 ${battleStats.defeated} · 佔領 ${battleStats.captured}`;
  const list = $("#battleloglist");
  if (!list || $("#battlelog")?.hidden) return;
  list.innerHTML = "";
  let shown = 0;
  for (let i = battleLogEntries.length - 1; i >= 0; i--) {
    const entry = battleLogEntries[i];
    if (battleLogFilter !== "all" && entry.category !== battleLogFilter) continue;
    const li = document.createElement("li");
    li.className = `lv-${entry.category}${entry.loc ? " has-loc" : ""}`;
    if (entry.loc) {
      li.title = "點擊定位事件地點";
      li.onclick = () => {
        overviewActive = false;
        focus.set(entry.loc.x, 0, entry.loc.z);
        zoom = Math.min(zoom, 135);
        cameraUpdate();
      };
    }
    const tm = document.createElement("time");
    tm.textContent = entry.clock;
    const span = document.createElement("span");
    span.textContent = entry.text;
    li.append(tm, span);
    list.append(li);
    shown++;
  }
  if (!shown) {
    const empty = document.createElement("li");
    empty.textContent = "目前此分類尚無事件紀錄";
    list.append(empty);
  }
}
const logToggle = $("#logtoggle");
const eventTabBtn = $("#eventtab");
const battleLogPanel = $("#battlelog");
let setEventLogOpen = () => {};
if (battleLogPanel) {
  setEventLogOpen = (open) => {
    battleLogPanel.hidden = !open;
    if (logToggle) logToggle.setAttribute("aria-expanded", String(open));
    if (eventTabBtn) eventTabBtn.setAttribute("aria-expanded", String(open));
    if (open) {
      unreadEventCount = 0;
      updateEventBadge();
      renderBattleLog();
    }
  };
  if (logToggle) logToggle.onclick = () => setEventLogOpen(battleLogPanel.hidden);
  if (eventTabBtn) eventTabBtn.onclick = () => setEventLogOpen(battleLogPanel.hidden);
  const closeLog = $("#closelog");
  if (closeLog) closeLog.onclick = () => setEventLogOpen(false);
  const clearLog = $("#clearlog");
  if (clearLog) {
    clearLog.onclick = () => {
      battleLogEntries.length = 0;
      unreadEventCount = 0;
      updateEventBadge();
      renderBattleLog();
    };
  }
  battleLogPanel.querySelectorAll("[data-logfilter]").forEach((btn) => {
    btn.onclick = () => {
      battleLogFilter = btn.dataset.logfilter || "all";
      battleLogPanel.querySelectorAll("[data-logfilter]").forEach((b) =>
        b.classList.toggle("active", b === btn));
      renderBattleLog();
    };
  });
}
const MAX_BATTLE_LOG_ENTRIES = 40;
function recordEvent(text, level = "info", loc = null) {
  if (!text) return;
  const nowSec = Math.floor(time);
  const mm = String(Math.floor(nowSec / 60)).padStart(2, "0");
  const ss = String(nowSec % 60).padStart(2, "0");
  const clockStr = `${mm}:${ss}`;
  const category = inferEventCategory(text, level);
  const cleanLoc = loc && Number.isFinite(loc.x) && Number.isFinite(loc.z) ? { x: loc.x, z: loc.z } : null;
  // 1. Fold duplicate message within 20s into an existing entry (×N) & bump to latest
  for (let i = battleLogEntries.length - 1; i >= Math.max(0, battleLogEntries.length - 12); i--) {
    const prev = battleLogEntries[i];
    if (prev.rawText === text && (time - (prev.at ?? 0)) <= 20) {
      prev.count = (prev.count ?? 1) + 1;
      prev.clock = clockStr;
      prev.at = time;
      prev.text = `${text}（×${prev.count}）`;
      if (cleanLoc) prev.loc = cleanLoc;
      battleLogEntries.splice(i, 1);
      battleLogEntries.push(prev);
      renderBattleLog();
      return;
    }
  }
  // 2. Push new entry
  battleLogEntries.push({ text, rawText: text, count: 1, clock: clockStr, at: time, category, loc: cleanLoc });
  // 3. Auto-prune stale routine info entries (> 180s old) when log exceeds 16 items
  if (battleLogEntries.length > 16) {
    for (let i = 0; i < battleLogEntries.length - 12; ) {
      if (battleLogEntries[i].category === "info" && time - (battleLogEntries[i].at ?? 0) > 180) {
        battleLogEntries.splice(i, 1);
      } else {
        i++;
      }
    }
  }
  // 4. Hard rolling cap: always keep only the latest MAX_BATTLE_LOG_ENTRIES (40) entries
  if (battleLogEntries.length > MAX_BATTLE_LOG_ENTRIES) {
    battleLogEntries.splice(0, battleLogEntries.length - MAX_BATTLE_LOG_ENTRIES);
  }
  if (battleLogPanel && !battleLogPanel.hidden) {
    renderBattleLog();
  } else {
    unreadEventCount = Math.min(MAX_BATTLE_LOG_ENTRIES, unreadEventCount + 1);
    updateEventBadge();
  }
}
function logBattle(text, level = "info", loc = null) {
  recordEvent(text, level, loc);
  const toastEl = $("#toast");
  if (toastEl && (!toastTime || level === "warn")) {
    toastEl.textContent = text;
    toastEl.style.opacity = 1;
    toastTime = 5;
  }
}
function notify(t, level = "info", loc = null) {
  $("#toast").textContent = t;
  $("#toast").style.opacity = 1;
  toastTime = 6;
  recordEvent(t, level, loc);
}
// 有後果的操作在遊戲內確認；對話框開啟時暫停戰役，取消不執行任何改動。
function confirmInGame(title, message, label, action) {
  const dlg = $("#action-confirm-dialog");
  if (!dlg || dlg.open) return false;
  const wasPaused = paused;
  paused = true;
  $("#action-confirm-title").textContent = title;
  $("#action-confirm-description").textContent = message;
  const yes = $("#action-confirm-yes");
  const no = $("#action-confirm-no");
  yes.textContent = label;
  let completed = false;
  const finish = (accepted) => {
    if (completed) return;
    completed = true;
    yes.onclick = no.onclick = dlg.oncancel = null;
    dlg.close();
    paused = wasPaused;
    if (accepted) action();
  };
  yes.onclick = () => finish(true);
  no.onclick = () => finish(false);
  dlg.oncancel = (event) => { event.preventDefault(); finish(false); };
  dlg.showModal();
  return true;
}
function toggleTargetPanel(announce = false) {
  const panel = document.querySelector("aside.target");
  const btn = $("#targettoggle");
  const mini = $("#targetmini");
  if (!panel) return;
  const collapsed = panel.classList.toggle("collapsed");
  if (btn) {
    btn.textContent = collapsed ? "▼" : "▲";
    btn.setAttribute("aria-expanded", String(!collapsed));
  }
  if (mini) mini.hidden = !collapsed;
  if (announce) notify(collapsed ? "已往上收起右側戰術情報欄（按 V 展開）。" : "已展開右側戰術情報欄。");
}
if ($("#targettoggle")) {
  $("#targettoggle").onclick = () => toggleTargetPanel(false);
}
function selectCity(i) {
  selectedResourceIsland = null;
  selected = i;
  for (let k = 0; k < resourceIslands.length; k++) {
    resourceIslands[k].label?.classList.remove("selected");
  }
  updateTarget();
  if (tab === "alliance") renderAllianceTab();
}
function selectResourceIsland(isl) {
  if (!isl) return;
  selectedResourceIsland = isl;
  for (let k = 0; k < resourceIslands.length; k++) {
    resourceIslands[k].label?.classList.toggle("selected", resourceIslands[k] === isl);
  }
  updateTarget();
  if (tab === "alliance") renderAllianceTab();
}
function dispatchToResourceIsland(isl) {
  if (!isl) return;
  const want = Math.max(2, Math.min(8, Number($("#squad-size")?.value || 4)));
  const islandIndex = resourceIslands.indexOf(isl);
  if (units.some((unit) => !unit.enemy && !unit.dead && !unit.disabled &&
      unit.ferryIsland === islandIndex && ["boarding", "outbound", "crossing", "arrival"].includes(unit.ferryStage))) {
    return notify(`已有登陸部隊正在前往 ${isl.name}。`);
  }
  // 需要跨海的陸軍必須進入同一套登船與航行流程，不能只設定駐防目的地。
  if (islandIndex >= 0 && sendFerry(islandIndex, true, want, true)) {
    updateTarget();
    return;
  }
  const candidates = [];
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (!readyToFight(u) || u.ferry || u.ferryStage || u.allianceOrderLocked) continue;
    if (isFerry(u)) continue;
    const sp = specs[u.type];
    if (!sp || sp.damage <= 0 || sp.supplyRadius || sp.repairRate) continue;
    if (u.mode === "idle" || u.mode === "guard" || u.resourceTarget === isl) {
      const sameIsl = sp.domain === "land" && cityIsland(u) === isl;
      const canCross = sp.domain === "air" || sp.domain === "sea" || sameIsl;
      if (canCross) {
        candidates.push({ u, dist: Math.hypot(u.x - isl.x, u.z - isl.z), sameIsl });
      }
    }
  }
  candidates.sort((a, b) => (b.sameIsl - a.sameIsl) || (a.dist - b.dist));
  const picked = candidates.slice(0, want).map((x) => x.u);
  if (!picked.length) {
    notify(`目前無可用於前往 ${isl.name} 的空軍、海軍或登陸駐防部隊，請先訓練空海單位或兩棲運輸艦。`);
    return;
  }
  playerVoyageReports.delete(ferryMissionKey(islandIndex, true));
  for (const u of picked) {
    u.resourceTarget = isl;
    u.mode = "guard";
    u.guardCity = undefined;
    u.target = null;
    u.rally = false;
  }
  const verb = isl.controller === "player" ? "增派守軍" : "跨海奪島增援";
  notify(`已向 ${isl.name} ${verb}（共 ${picked.length} 支部隊出發）。`);
  updateTarget();
  save();
}
let focusedHarborCity = null;
const focusedHarborLabel = document.createElement("div");
focusedHarborLabel.id = "focused-harbor-label";
focusedHarborLabel.hidden = true;
$("#citylabels").append(focusedHarborLabel);
$("#focusharbor")?.addEventListener("click", () => {
  const city = !selectedResourceIsland && cities[selected];
  const post = city?.harborOutpost?.post;
  if (!post) return;
  focusedHarborCity = city.index;
  focusedHarborLabel.textContent = `⚓ ${city.name}港口據點`;
  focus.set(post.x, 0, post.z);
  zoom = Math.min(zoom, 86);
  cameraUpdate();
  positionCityLabels();
  notify(`已定位 ${city.name} 的專屬港口：青色標記是海上泊位。`, "info", post);
});
function updateSelectedAllyPrestigeChip() {
  const el = $("#ally-city-prestige");
  if (!el) return;
  const detail = selectedAllyPrestige();
  el.hidden = !detail;
  el.classList.toggle("ally-summary-pill", !!detail);
  setText(el,detail);
}
function updateAutonomousDefenseReadout(city) {
  if (!city?.owned || !city.autonomous) return false;
  const ready = {land:0, air:0, sea:0};
  let disabled = 0, support = 0, supportDisabled = 0;
  for (const unit of units) {
    if (unit.dead || unit.enemy || unit.autonomousHome !== city.index || !isCombatRosterType(unit.type)) continue;
    if (unit.type === "truck" && unit.supplyStationId != null) {
      support++;
      if (unit.disabled) supportDisabled++;
      continue;
    }
    if (unitIncapacitated(unit)) disabled++;
    else ready[specs[unit.type].domain]++;
  }
  const roster = `可用自治部隊 ${ready.land + ready.air + ready.sea} 支（陸 ${ready.land}／空 ${ready.air}／海 ${ready.sea}）`;
  const pending = disabled ? ` · 待救援 ${disabled} 支` : "";
  const status = city.uprising ? `叛軍 ${uprisingUnits(city.index).length} 支` :
    autonomousDefenseAlert(city) ? "陸空警戒（最多 8 支）" : "陸空平時（基本 4 支）";
  const reserve = `預備 ${city.reserveRoster?.length ?? 0} 支${city.uprising ? "（暫停調用）" : ""}`;
  const supportText = support ? ` · 配屬補給車 ${support} 輛（占編制${supportDisabled ? `；失能 ${supportDisabled} 輛` : ""}）` : "";
  setText($("#defense"), `${roster}${pending} · ${status} · ${reserve}${supportText}`);
  return true;
}
function updateTarget() {
  updateSelectedAllyPrestigeChip();
  const harborButton = $("#focusharbor");
  if (harborButton) {
    const city = !selectedResourceIsland && cities[selected];
    harborButton.hidden = !city?.harborOutpost;
    if (city?.harborOutpost) {
      const distance = Math.round(Math.hypot(city.x - city.harborOutpost.post.x, city.z - city.harborOutpost.post.z));
      harborButton.title = `${city.name}的專屬港口 · 離市中心 ${distance} 格`;
      harborButton.setAttribute("aria-label", `定位${city.name}港口據點`);
    }
    if (focusedHarborCity !== city?.index) {
      focusedHarborCity = null;
      focusedHarborLabel.hidden = true;
    }
  }
  updateDefenseRequestControls();
  showCityGroundTraining(selectedResourceIsland ? null : cities[selected]);
  if (selectedResourceIsland) {
    const isl = selectedResourceIsland;
    ring.position.set(isl.x, 0.25, isl.z);
    const owned = isl.controller === "player";
    const localOwner = isl.controller === "enemy" ? aiIslandOwner(isl) : null;
    const statusTxt = owned ? "我軍控制"
      : isl.controller === "ally" ? "盟軍共享"
      : isl.controller === "pirate" ? "海盜盤據"
      : isl.controller === "enemy" ? localOwner ? `${localOwner.name}控制` : "敵軍控制"
      : "中立可佔領";
    const roleTxt = isl.inhabitant === "pirate" ? "海盜據點"
      : isl.inhabitant === "indigenous" ? `原住民聚落（民心 ${Math.round(isl.loyalty ?? 68)}%）`
      : isl.id === "ruins" ? "遺跡補給點" : isl.id === "pirate" ? "海盜倉庫"
      : isl.kind === "empty" ? "普通空島" : "戰略資源島";
    const garrisonCount = units.filter(u => !u.dead && !u.disabled &&
      (localOwner ? u.enemy && u.resourceTarget === isl && u.guardCity === localOwner.index &&
        cityIsland(u) === isl : !u.enemy &&
        (u.resourceTarget === isl || Math.hypot(u.x-isl.x,u.z-isl.z)<Math.max(isl.rx??34,isl.rz??34)+10))).length;
    $("#allegiance").textContent = statusTxt;
    $("#allegiance").className = owned ? "ally" : isl.controller === "ally" ? "ally" : "enemy";
    $("#targetname").textContent = isl.name;
    if ($("#targetmini")) $("#targetmini").textContent = `· ${isl.name}`;
    let desc = `${roleTxt} · ${statusTxt} · 島嶼駐軍 ${garrisonCount} 支`;
    if (isl.contested) desc += " · 登陸交戰中";
    if (owned && isl.outpost) desc += " · 軍事據點（前線回防、跨海跳板、本地徵兵）";
    $("#targetdesc").textContent = desc;
    const shoreHp = pirateShoreActive(isl) ? Math.ceil(isl.pirateShoreHp ?? PIRATE_SHORE_HP) : null;
    $("#defense").textContent = shoreHp != null ? `海盜岸防 ${shoreHp}／${PIRATE_SHORE_HP}`
      : garrisonCount ? `駐軍 ${garrisonCount}` : "無固定城防";
    $("#defensebar").style.width = shoreHp != null ? `${shoreHp}%` : `${Math.min(100, garrisonCount * 16)}%`;
    displayTargetIncome(isl, true);
    $("#fortdetail").hidden = true;
    $("#scout").disabled = true;
    $("#scout").textContent = "島嶼情報已掌握";
    for (const id of ["#stabilizecity", "#abandoncity", "#upgradecity", "#autonomous", "#elevateally", "#renamecity", "#inviteally", "#alliance-application-reason", "#invitewar", "#allianceoffer", "#rejectalliance", "#squad-size"]) {
      const el = $(id);
      if (el) el.hidden = true;
    }
    $("#leavealliance").hidden = true;
    $("#outpost").hidden = !owned;
    $("#outpost").disabled = !owned;
    $("#outpost").textContent = isl.outpost ? "撤除據點" : "設立據點 $300";
    showLocalRecruitment(isl, true);
    $("#attack").disabled = false;
    $("#attack").innerHTML = owned ? "增派守軍" : "跨海奪島 · 派遣部隊 <span>→</span>";
    $("#suppress").disabled = true;
    const voyage = playerVoyageStatus(resourceIslands.indexOf(isl), true);
    const hasIslandFront = units.some((u) => !u.enemy && !u.dead && !u.allianceOrderLocked &&
      (u.resourceTarget === isl || u.ferry?.ferryIsland === resourceIslands.indexOf(isl) &&
        !u.ferry.ferryStage?.startsWith("return")));
    $("#retreatfront").hidden = !hasIslandFront;
    $("#retreatfront").textContent = "撤回登陸部隊";
    $("#attackhint").textContent = voyage ||
      (owned ? "從右側欄直接增派守軍或設立島嶼據點（雙擊標籤定位視角）" : "派遣海空或兩棲部隊登陸佔領此資源島");
    return;
  }
  const c = cities[selected];
  const scout = scoutTimers.find((mission) => mission.index === selected);
  const scoutButton = $("#scout");
  scoutButton.disabled = !!scout || c.scouted || c.owned;
  scoutButton.textContent = scout ? `偵查剩 ${Math.ceil(scout.t)} 秒`
    : c.owned || c.scouted ? "情報已掌握" : "偵查 $100";
  ring.position.set(c.x, 0.25, c.z);
  $("#targetname").textContent = c.name;
  if ($("#targetmini")) $("#targetmini").textContent = `· ${c.name}`;
  targetCity.value = String(selected);
  const govInfo = !c.owned && c.allianceId != null ? getAllianceGovernance(c.allianceId) : null;
  cityDiplomacyScore(c);
  const polityPrefix = c.owned
    ? `${juniorCityRoleLabel(c)}（${cityVoteStatus(c)}）`
    : c.uprising || c.abandoned ? cityVoteStatus(c)
    : isJuniorAlliedCity(c)
      ? `${juniorCityRoleLabel(c)}（${cityVoteStatus(c)} · 無進攻提案權）`
      : govInfo?.mode === "federation" ? `獨立城邦（1票 · 聯邦平分權力 · ${c.leadershipTrait}）`
      : govInfo?.mode === "hegemony"
        ? (govInfo.leaderId === selected
          ? `👑 聯盟首領城市（1票 · 首領制 · ${c.leadershipTrait} · 威望 ${cityDiplomacyScore(c)}）`
          : `獨立城邦（1票 · 首領制 · 盟主 ${allianceLeaderName(c.allianceId) ?? "未知"}）`)
      : `獨立城邦（1票 · ${c.leadershipTrait}）`;
  $("#targetdesc").textContent =
    polityPrefix +
    " · " +
    (c.owned ? `城鎮耐久 ${Math.ceil(c.hp)} / ${c.max} · 陸軍駐防減傷 25%`
      : c.scouted ? "城市地形 · 守軍減傷 25%" : "情報不足 · 需要偵查");
  if (c.owned && !c.autonomous && Number.isFinite(c.stability)) {
    $("#targetdesc").textContent += ` · 穩定 ${Math.round(c.stability)}%`;
  }
  if (!c.owned && c.elevatedAlly && !c.uprising && !c.abandoned) $("#targetdesc").textContent += playerAllied(c)
    ? " · 附屬獨立城市（正式盟城，1 票 · 可提案降格）" : " · 附屬獨立城市（目前不在玩家聯盟）";
  else if (c.owned && c.autonomous && !c.uprising) $("#targetdesc").textContent += " · 自治城市（免穩定度衰減、自動民兵協防、稅收 80%）";
  if (c.owned && c.uprising) {
    const remSec = Math.max(0, Math.ceil(UPRISING_CAPTURE_SECONDS - (c.uprisingCapture ?? 0)));
    $("#targetdesc").textContent += ` · ⚠ 叛變進行中（防線緩衝剩 ${remSec} 秒）`;
  }
  if (c.owned && c.outpost) $("#targetdesc").textContent += " · 軍事據點（前線回防、跨海跳板、本地徵兵）";
  if ((c.fortressTier ?? 1) >= 2) {
    $("#targetdesc").textContent += c.fortressTier === 3
      ? " · 要塞都城 Lv.3（多基地強城、稅收 +75%、人口 +6）"
      : " · 區域重鎮 Lv.2（強城防禦、稅收 +35%、人口 +3）";
  }
  if (!c.owned && c.dynastyName) $("#targetdesc").textContent += ` · 強權王朝【${c.dynastyName}】`;
  if (!c.owned && c.maritimePower) $("#targetdesc").textContent += " · 海島海軍強權（重裝艦隊反登陸，建議聯軍合攻）";
  if (c.owned && c.abandoned) $("#targetdesc").textContent += " · 已撤出駐軍，仍屬我方（穩定度持續變化）";
  if (c.owned || c.scouted) {
    const facilities = (c.facilities ?? []).filter((facility) => facility.hp > 0)
      .map((facility) => buildSpecs[facility.type]?.name).filter(Boolean);
    if (facilities.length) $("#targetdesc").textContent +=
      ` · ${c.owned ? "接管軍事基地" : "現役設施"}：${facilities.join("、")}`;
  }

  if ((c.owned || c.scouted) && c.aiFacilityWork) {
    const job = c.aiFacilityWork;
    $("#targetdesc").textContent += job.openSite ? ` · ${openCampWorkDescription(c)}` :
      ` · 城市工程：${buildSpecs[job.type]?.name ?? "設施"}${c.uprising || cityUnderAttack(c.index) ? "（暫停）" : "（施工中）"}`;
  }
  if ((c.owned || c.scouted) && c.civicBuildings?.length) {
    const civicNames = c.civicBuildings.map((k) => civicBuildingSpecs[k]?.name).filter(Boolean);
    if (civicNames.length) $("#targetdesc").textContent += ` · 功能建築：${civicNames.join("、")}`;
  }
  showCityFacilities(c);
  const allies = allianceMembers(c);
  if (c.sharedBy != null) $("#targetdesc").textContent += ` · 與${cities[c.sharedBy]?.name ?? "盟友"}共同駐守（收入五成支援盟軍）`;
  if (playerAllied(c)) $("#targetdesc").textContent += " · 玩家盟友";
  if (allianceOffer === selected) $("#targetdesc").textContent += playerAlliance == null
    ? " · 對方邀請你加入聯盟" : " · 對方申請加入你的聯盟";
  if (cityDiplomacy(c).exitAt) $("#targetdesc").textContent += " · 已宣布退盟，暫時停火撤離";
  else if (cityDiplomacy(c).warningAt != null) $("#targetdesc").textContent += " · 對同盟不滿，正在考慮退盟";
  if (allies.length) $("#targetdesc").textContent +=
    ` · ${allianceLabel(c, allies)} · 盟友 ${allies.map((city) => city.name).join("、")}`;
  if (c.scouted && !c.owned) {
    $("#targetdesc").textContent += (c.alertUntil ?? 0) > time
      ? " · 敵軍警戒中"
      : " · 原地待命";
  }
  const rivalMission = [...rivalMissions.values()].find((mission) =>
    mission.target === selected || mission.source === selected);
  if (rivalMission) {
    const status = rivalMission.phase === "scout" ? "偵查途中"
      : time - (rivalMission.lastExchange ?? -Infinity) <= 5 ? "城際交火中"
      : "城際部隊行進中";
    $("#targetdesc").textContent += ` · ${status}`;
  }
  $("#stabilizecity").hidden = !c.owned || !Number.isFinite(c.stability) || c.uprising;
  $("#abandoncity").hidden = !c.owned;
  if ($("#upgradecity")) {
    const tier = c.fortressTier ?? 1;
    $("#upgradecity").hidden = !c.owned;
    $("#upgradecity").disabled = c.uprising || c.abandoned || tier >= 3;
    $("#upgradecity").textContent = tier >= 3 ? "要塞都城 Lv.3（已滿級）"
      : tier === 2 ? "升級要塞都城 Lv.3 $1400" : "擴建強城 Lv.2 $700";
  }
  $("#outpost").hidden = !c.owned;
  $("#autonomous").hidden = !c.owned;
  if ($("#elevateally")) {
    const canDemote = isDemotableAllianceCity(c, playerAlliance, "player");
    $("#elevateally").hidden = !canDemote && (!c.owned || !c.autonomous || c.abandoned);
    $("#elevateally").disabled = !!(c.uprising || playerDiplomacy.exitAt || (playerDiplomacy.rejoinUntil ?? 0) > time);
    $("#elevateally").textContent = canDemote ? "提議降格為自治城市（須表決）" : "升格附屬獨立城市（直接結盟，1 票）";
  }
  if ($("#renamecity")) $("#renamecity").hidden = !c.owned;
  $("#autonomous").disabled = c.uprising || c.abandoned;
  $("#autonomous").textContent = c.elevatedAlly ? "提議降格（須表決）" : c.autonomous
    ? "降格為一般佔領城市" : c.outpost ? "改設自治城（撤除據點）" : "升格為自治城市";
  $("#outpost").disabled = c.uprising || (c.elevatedAlly && !c.outpost);
  $("#outpost").textContent = c.outpost ? "撤除據點" : c.elevatedAlly
    ? "設立據點（須先表決降格）" : c.autonomous ? "改設據點 $300（取消自治）" : "設立據點 $300";
  showLocalRecruitment(c);
  const applicationButton = $("#inviteally");
  const applicationReason = $("#alliance-application-reason");
  applicationButton.hidden = c.owned || playerAllied(c);
  const application = applicationButton.hidden ? null : playerAllianceApplicationState(c);
  applicationButton.disabled = !application || !!application.reason;
  if (application) setText(applicationButton, application.label);
  applicationButton.title = application?.reason ?? "";
  setText(applicationReason, application?.reason ?? "");
  applicationReason.hidden = !application?.reason;
  const entryFee = playerAllianceProposalFee(c);
  // Streamlined right sidebar: alliance war ops & leave-alliance are now centralized in the bottom `聯盟` tab
  $("#invitewar").hidden = true;
  $("#leavealliance").hidden = true;
  const offerButton = $("#allianceoffer");
  offerButton.hidden = allianceOffer !== selected;
  const offerBlock = offerButton.hidden ? "" : playerAllianceOfferBlock(c);
  offerButton.disabled = !!offerBlock;
  offerButton.title = offerBlock;
  setText(offerButton, offerBlock || (entryFee ? `接受結盟邀請（$${entryFee}）` : "接受結盟邀請"));
  $("#rejectalliance").hidden = allianceOffer !== selected;
  $("#attack").disabled = playerAllied(c);
  $("#suppress").disabled = playerAllied(c);
  $("#squad-size").hidden = c.owned;
  const raidTargets = new Set();
  const activeFronts = new Set();
  for (const unit of units) {
    if (allowRaids && unit.enemy && !unit.dead && unit.ferryStage && unit.raidGroup != null &&
        unit.ferryStage !== "pickup" && !unit.ferryStage.startsWith("return"))
      raidTargets.add(unit.ferryDestination);
    if (unit.enemy && !unit.dead && unit.mode === "raid" && unit.target != null) {
      raidTargets.add(unit.target);
    }
    const front = unitFront(unit);
    if (front != null) activeFronts.add(front);
  }
  const recovering = (city) => time < recoveryUntil && city.owned && city.hp < city.max;
  const raidTarget = c.owned && raidTargets.has(selected);
  $("#allegiance").textContent = c.owned
    ? (c.uprising ? "叛變中" : raidTarget ? "反攻目標" : recovering(c) ? "城鎮整補中" : "我方領土")
    : c.scouted
      ? "已偵查"
      : "未知防禦";
  if (!updateAutonomousDefenseReadout(c)) {
    if (c.owned) {
      const counts = {ready:0, disabled:0, service:0, logistics:0};
      for (const unit of units) {
        if (unit.enemy || unit.dead || unit.guardCity !== c.index) continue;
        if (!isCombatRosterType(unit.type) || specs[unit.type].damage <= 0) {
          if (unit.mode === "guard" || !isCombatRosterType(unit.type) || unit.supplyStationId != null) counts.logistics++;
        } else if (unitIncapacitated(unit)) counts.disabled++;
        else if (unit.mode === "repair" || unit.mode === "resupply" ||
                 (unit.mode === "guard" && (unit.ammo < 1 || unit.hp <= unit.max * .35))) counts.service++;
        else if (unit.mode === "guard" && !unit.ferry && !unit.ferryStage) counts.ready++;
      }
      const state = `可用駐軍 ${counts.ready} 支 · 失能 ${counts.disabled} 支` +
        (counts.service ? ` · 整補 ${counts.service} 支` : "") +
        (counts.logistics ? ` · 後勤 ${counts.logistics} 組` : "");
      setText($("#defense"), state + (c.uprising ?
        ` · 叛軍 ${uprisingUnits(selected).length} 支 · 預備 ${c.reserveRoster?.length ?? 0} 支（暫停調用）` : ""));
    } else {
      const stationed = c.scouted ? units.filter((unit) => unit.enemy && !unit.dead &&
        !unit.disabled && !unit.ferry && !unit.ferryStage && !aiIslandGuard(unit) &&
        unit.mode === "guard" && unit.guardCity === selected).length : 0;
      setText($("#defense"), c.scouted ?
        `駐軍 ${stationed} 支 · 預備 ${c.reserveRoster?.length ?? 0} 支 · 工事 ${Math.ceil(c.fort)}` : "未知");
    }
  }
  $("#defensebar").style.width = (clamp(c.hp / c.max, 0, 1) * 100) + "%";
  displayTargetIncome(c);
  updateFortRepairReadout(c);
  $("#recallguard").hidden = !c.owned || !units.some((unit) => !unit.enemy && !unit.dead &&
    unit.guardCity === selected && unit.autonomousHome == null);
  const front = c.owned ? [] : units.filter((unit) => assignedToFront(unit, selected));
  const order = attackOrders.get(selected);
  $("#retreatfront").hidden = !front.some((u) => !u.allianceOrderLocked) && !order;
  $("#retreatfront").textContent = "撤回本戰線";
  const phases = { advance: 0, rally: 0, service: 0, disabled: 0 };
  for (const unit of front) {
    if (unit.disabled) phases.disabled++;
    else if (unit.mode === "resupply" || unit.mode === "repair") phases.service++;
    else if (unit.rally || unit.mode === "reinforce") phases.rally++;
    else phases.advance++;
  }
  const status = [
    phases.advance && `出擊 ${phases.advance}`,
    phases.rally && `集結 ${phases.rally}`,
    phases.service && `整補 ${phases.service}`,
    phases.disabled && `待救援 ${phases.disabled}`,
  ].filter(Boolean);
  const voyage = playerVoyageStatus(selected);
  if (voyage) status.push(voyage);
  else if (order && order.status !== "") status.push(order.status ?? "已接受命令 · 準備出擊");
  $("#attackhint").textContent = status.length ? status.join(" · ")
    : c.owned ? "指派待命陸軍駐守此城" : playerAllied(c) ? "目前為盟城" : frontDispatchReadiness(c).label;
  $("#attack").innerHTML = c.owned
    ? "指派駐軍"
    : "開戰 · 派遣部隊 <span>→</span>";
  cities.forEach((c, i) => {
    const alliance = allianceLabel(c);
    const badge = c.label.querySelector(".city-alliance");
    badge.hidden = !alliance;
    if (badge.textContent !== alliance) badge.textContent = alliance;
    c.label.title = alliance ? `${c.name} · ${alliance}` : c.name;
    c.label.classList.toggle("selected", i === selected);
    c.label.classList.toggle("owned", c.owned);
    c.label.classList.toggle("alliance-leader", isAllianceLeader(c));
    c.label.classList.toggle("junior-ally", isJuniorAlliedCity(c));
    c.raidTarget = c.owned && raidTargets.has(i);
    c.activeFront = !c.owned && activeFronts.has(i);
    c.label.classList.toggle("raid-target", c.raidTarget);
    const repairing = !c.raidTarget && recovering(c);
    c.label.classList.toggle("recovering", repairing);
    const status = c.uprising ? "叛變中" : c.raidTarget ? "反攻目標" : allianceOffer === i ? "結盟邀請"
      : c.owned && c.outpost ? "我方據點"
      : c.owned && c.autonomous ? "我方自治"
      : c.owned && c.stability <= 20 ? "佔領中·叛變風險"
      : c.owned ? "我方佔領"
      : playerAllied(c) ? (isJuniorAlliedCity(c) ? `次等盟軍 · ${cityVoteStatus(c)}` : `玩家盟友 · ${cityVoteStatus(c)}`)
      : isJuniorAlliedCity(c) ? `次等盟軍 · ${cityVoteStatus(c)}`
      : c.activeFront ? "我方戰線" : repairing ? "整補中"
      : c.scouted ? "已偵查" : "未偵查";
    c.label.querySelector("small").textContent = status;
    c.label.setAttribute("aria-label", `${c.name}，${status}${alliance ? `，${alliance}` : ""}`);
    const optionLabel = c.name + " · " + status + (repairing && status !== "整補中" ? " · 整補中" : "");
    if (targetOptions[i].textContent !== optionLabel) {
      targetOptions[i].textContent = optionLabel;
    }
  });
}
function addUnit(type, enemy = false, x = null, z = null, restoring = false) {
  if (!restoring && !enemy && isCombatRosterType(type) && friendlyCount() >= armyLimit()) return null;
  const s = specs[type],
    mesh = createMilitaryModel(type, enemy ? (x > 130 ? 2 : x > 0 ? 3 : 1) : 0);
  const isSea = s.domain === "sea";
  const dock = isSea && !enemy && x == null
    ? buildings.filter((building) => building.type === "port" && building.hp > 0)
      .reduce((nearest, port) => !nearest || Math.hypot(port.x - base.x, port.z - base.z) <
        Math.hypot(nearest.x - base.x, nearest.z - base.z) ? port : nearest, null) ?? fleetHarbor
    : fleetHarbor;
  if (!restoring && isSea) {
    const spot = findOpenSeaSpot(x ?? dock.x, z ?? dock.z, shipHullRadius(type));
    x = spot.x;
    z = spot.z;
  }
  const unit = {
    type,
    enemy,
    hp: enemy ? s.hp / Math.pow(1.1, upgradeLevel) : s.hp,
    max: enemy ? s.hp / Math.pow(1.1, upgradeLevel) : s.hp,
    ammo: s.ammo,
    reserve: s.supplyMax ?? 120,
    disabled: false,
    x: x ?? (isSea ? dock.x : base.x + rand() * 14 - 7),
    z: z ?? (isSea ? dock.z : base.z + rand() * 14 - 7),
    target: null,
    mode: "idle",
    cooldown: rand(),
    mesh,
    offsetX: (rand() - 0.5) * 9,
    offsetZ: (rand() - 0.5) * 9,
  };
  mesh.position.set(unit.x, s.domain === "air" ? 10 : isSea ? -0.6 : 0.25, unit.z);
  scene.add(mesh);
  units.push(unit);
  return unit;
}
addUnit("tank");
addUnit("apc");
addUnit("infantry");
const icons = {
  hq: '<g fill="currentColor" opacity="0.24"><rect x="11" y="14" width="38" height="16" rx="1.5"/><rect x="20" y="8" width="20" height="7"/></g><path d="M9 30h42M11 30V14h38v16M20 14V8h20v6M30 8V3m-5 2h10M24 30v-8h12v8M15 19h4m22 0h4"/>',
  power: '<g fill="currentColor" opacity="0.24"><rect x="10" y="16" width="22" height="14"/><path d="M36 30l4-18h10l4 18z"/></g><path d="M8 30h44M10 30V16h22v14M36 30l4-18h10l4 18M21 18l-4 6h5l-3 5"/>',
  camp: '<g fill="currentColor" opacity="0.24"><path d="M9 30l12-13 12 13zM28 30l11-11 11 11z"/></g><path d="M7 30h46M9 30l12-13 12 13M28 30l11-11 11 11M21 17V9m0 0h7l-2 3 2 3h-7"/>',
  factory: '<g fill="currentColor" opacity="0.24"><path d="M8 30V16l12 5v-5l12 5V11h14v19z"/></g><path d="M7 30h46M8 30V16l12 5v-5l12 5V11h14v19M36 11V5h6v6M14 30v-6h6v6m8-5h6m6 0h4"/>',
  arms: '<g fill="currentColor" opacity="0.24"><rect x="10" y="14" width="40" height="16" rx="2"/></g><path d="M8 30h44M10 30V14h40v16M16 14l4-6h20l4 6M19 22h22M24 18v8m12-8v8"/>',
  supply: '<g fill="currentColor" opacity="0.24"><rect x="9" y="17" width="18" height="13"/><rect x="30" y="13" width="20" height="17"/></g><path d="M7 30h46M9 30V17h18v13M30 30V13h20v17M13 22h10M35 19h10m-10 5h10"/>',
  repair: '<g fill="currentColor" opacity="0.24"><path d="M10 30V14l14-6 14 6v16z"/></g><path d="M8 30h44M10 30V14l14-6 14 6v16M42 29V15h9v15M20 20l8 8m0-8l-8 8"/>',
  airfield: '<g fill="currentColor" opacity="0.22"><path d="M8 29h44v3H8zM11 27V17l9-6 9 6v10z"/></g><path d="M7 29h46M11 27V17l9-6 9 6v10M41 5v22m-7-13 7-3 7 3M15 29h6m8 0h6m8 0h6"/>',
  subpen: '<g fill="currentColor" opacity="0.28"><path d="M8 29V15q22-11 44 0v14z"/><path d="M16 29v-9h28v9z" opacity="0.5"/></g><path d="M7 29h46M8 29V15q22-11 44 0v14M16 29v-9h28v9M20 26h20M26 23v-2h8v2"/>',
  port: '<g fill="currentColor" opacity="0.24"><rect x="14" y="18" width="16" height="10"/><rect x="33" y="21" width="14" height="7"/></g><path d="M8 28h44M15 28V7h5v21M20 8h24v4H20m18 0v8m-4 0h8M7 32q4-2 8 0t8 0 8 0 8 0 8 0 8 0"/>',
  refinery: '<g fill="currentColor" opacity="0.24"><rect x="10" y="11" width="12" height="19" rx="4"/><rect x="30" y="11" width="12" height="19" rx="4"/></g><path d="M8 30h44M10 30V11q6-6 12 0v19M30 30V11q6-6 12 0v19M10 16h12m8 0h12M22 24h8M45 30V8l4 3v19"/>',
  radar: '<g fill="currentColor" opacity="0.24"><path d="M14 9q12 18 24 0z"/></g><path d="M26 30V17M16 30h20M14 9q12 18 24 0ZM26 15l11-11m5 1q9 7 0 14"/>',
  missile: '<g fill="currentColor" opacity="0.24"><rect x="14" y="21" width="30" height="9"/></g><path d="M10 30h40M14 30v-9h30v9M20 21l9-15 4 2-9 13M32 21l9-15 4 2-9 13"/>',
  mine: '<g fill="currentColor" opacity="0.26"><circle cx="20" cy="24" r="6"/><circle cx="40" cy="24" r="6"/></g><path d="M10 30h40M20 18v-5m-6 8-3-3m15 3 3-3M40 18v-5m-6 8-3-3m15 3 3-3"/>',
  tank: '<g fill="currentColor" opacity="0.28"><rect x="10" y="23" width="38" height="8" rx="4"/><path d="M14 23l4-7h22l5 7zM22 16v-6h15l2 6z"/></g><path d="M10 27a4 4 0 0 1 4-4h30a4 4 0 0 1 0 8H14a4 4 0 0 1-4-4ZM16 27h2m7 0h2m7 0h2m7 0h2M14 23l4-7h22l5 7M22 16v-6h15l2 6M39 12h15"/>',
  heavy: '<g fill="currentColor" opacity="0.32"><rect x="7" y="23" width="44" height="9" rx="4"/><path d="M10 23l5-8h26l6 8zM18 15V8h20l3 7z"/></g><path d="M7 27.5a4.5 4.5 0 0 1 4.5-4.5h35a4.5 4.5 0 0 1 0 9h-35A4.5 4.5 0 0 1 7 27.5ZM13 27.5h3m6 0h3m6 0h3m6 0h3M10 23l5-8h26l6 8M18 15V8h20l3 7M41 10h16M41 13h14"/>',
  ifv: '<g fill="currentColor" opacity="0.28"><rect x="10" y="24" width="38" height="7" rx="3.5"/><path d="M12 24v-9h27l8 9zM21 15v-5h11v5z"/></g><path d="M10 27.5a3.5 3.5 0 0 1 3.5-3.5h31a3.5 3.5 0 0 1 0 7h-31a3.5 3.5 0 0 1-3.5-3.5ZM12 24v-9h27l8 9M21 15v-5h11v5M32 12h16M18 10h6v3h-6"/>',
  apc: '<g fill="currentColor" opacity="0.28"><path d="M9 24V13h30l10 11z"/></g><path d="M9 24V13h30l10 11ZM14 27a3 3 0 1 0 6 0 3 3 0 1 0-6 0Zm13 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0Zm14 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0ZM22 13V8h11v5M33 10h9"/>',
  recon: '<g fill="currentColor" opacity="0.26"><path d="M12 23l4-9h21l11 9z"/></g><path d="M12 23l4-9h21l11 9ZM15 26.5a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0Zm22 0a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0ZM23 14l4-5h7l2 5M36 11h11M20 11l-4-6"/>',
  humvee: '<g fill="currentColor" opacity="0.28"><path d="M11 24v-7h7l4-6h17l4 6h6v7z"/></g><path d="M11 24v-7h7l4-6h17l4 6h6v7ZM15 27a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0Zm24 0a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0ZM29 11V7h6v4M35 8h11"/>',
  artillery: '<g fill="currentColor" opacity="0.28"><rect x="9" y="24" width="38" height="7" rx="3.5"/><path d="M12 24v-8h26l6 8zM15 16v-6h14v6z"/></g><path d="M9 27.5a3.5 3.5 0 0 1 3.5-3.5h31a3.5 3.5 0 0 1 0 7h-31A3.5 3.5 0 0 1 9 27.5ZM12 24v-8h26l6 8M15 16v-6h14v6M29 12l24-8"/>',
  mlrs: '<g fill="currentColor" opacity="0.3"><path d="M10 24v-6h26v6zM38 24V13h10l3 5v6zM11 17l17-10 4 6-17 10z"/></g><path d="M10 24v-6h41v6M38 18v-5h10l3 5M11 17l17-10 4 6-17 10ZM15 14l14-8M14 27.5a3 3 0 1 0 6 0 3 3 0 1 0-6 0Zm13 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0Zm14 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0Z"/>',
  infantry: '<g fill="currentColor" opacity="0.3"><circle cx="22" cy="8" r="3.2"/><path d="M17 13h10l1 10h-12z"/><circle cx="37" cy="10" r="2.8"/><path d="M33 14h8l1 9h-10z"/></g><path d="M22 11v12m-4 8 4-8 4 8M18 16h12l8-2m-11 2v3M37 13v10m-3 8 3-8 3 8M34 17h12l6-2"/>',
  aainfantry: '<g fill="currentColor" opacity="0.3"><circle cx="24" cy="9" r="3.2"/><path d="M19 14h10l1 9h-12z"/></g><path d="M24 12v11m-4 8 4-8 4 8M13 15l28-8 2 4-28 8ZM41 7l5-2m-2-2 4 4"/>',
  transport: '<g fill="currentColor" opacity="0.26"><rect x="8" y="13" width="38" height="12" rx="2"/></g><path d="M8 25V13h36l7 7v5ZM14 28a3 3 0 1 0 6 0 3 3 0 1 0-6 0Zm13 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0Zm14 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0ZM14 17h6m5 0h6m5 0h5"/>',
  truck: '<g fill="currentColor" opacity="0.26"><rect x="8" y="12" width="26" height="13" rx="1.5"/><path d="M36 25V15h11l4 5v5z"/></g><path d="M8 25V12h26v13M36 25V15h11l4 5v5H8M14 28a3 3 0 1 0 6 0 3 3 0 1 0-6 0Zm26 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0ZM15 16v5m6-5v5m6-5v5"/>',
  recovery: '<g fill="currentColor" opacity="0.28"><rect x="9" y="18" width="24" height="7"/><path d="M35 25V15h12l4 5v5z"/></g><path d="M9 25v-7h24v7M35 25V15h12l4 5v5H9M24 18L11 7v11M11 7h-4v7M14 28a3 3 0 1 0 6 0 3 3 0 1 0-6 0Zm26 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0Z"/>',
  aa: '<g fill="currentColor" opacity="0.28"><rect x="10" y="23" width="38" height="7" rx="3"/><path d="M13 23v-7h30l5 7zM21 16v-5h14v5z"/></g><path d="M10 26.5a3.5 3.5 0 0 1 3.5-3.5h31a3.5 3.5 0 0 1 0 7h-31A3.5 3.5 0 0 1 10 26.5ZM13 23v-7h30l5 7M21 16v-5h14v5M32 11l14-7M35 13l14-7"/>',
  sam: '<g fill="currentColor" opacity="0.28"><rect x="9" y="18" width="40" height="7"/><path d="M12 17l13-11 4 4-13 11z"/></g><path d="M9 25v-7h40v7M37 18v-5h9l3 5M12 17l13-11 4 4-13 11M20 17l13-11 4 4-13 11M14 28a3 3 0 1 0 6 0 3 3 0 1 0-6 0Zm13 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0Zm14 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0Z"/>',
  radartruck: '<g fill="currentColor" opacity="0.28"><rect x="10" y="19" width="38" height="6"/><rect x="16" y="7" width="14" height="9" rx="1"/></g><path d="M10 25v-6h38v6M38 19v-5h8l2 5M23 19v-3M16 7h14v9H16ZM33 8q6 4 0 8M15 28a3 3 0 1 0 6 0 3 3 0 1 0-6 0Zm24 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0Z"/>',
  longmissile: '<g fill="currentColor" opacity="0.3"><rect x="6" y="20" width="46" height="6"/><path d="M10 19l28-11 3 5-28 11z"/></g><path d="M6 26v-6h46v6M42 20v-5h8l2 5M10 19l28-11 3 5-28 11ZM11 29a2.8 2.8 0 1 0 5.6 0 2.8 2.8 0 1 0-5.6 0Zm12 0a2.8 2.8 0 1 0 5.6 0 2.8 2.8 0 1 0-5.6 0Zm12 0a2.8 2.8 0 1 0 5.6 0 2.8 2.8 0 1 0-5.6 0Zm11 0a2.8 2.8 0 1 0 5.6 0 2.8 2.8 0 1 0-5.6 0Z"/>',
  jet: '<g fill="currentColor" opacity="0.3"><path d="M30 3l4 13 18 7v3l-18-3v7l5 2v2l-9-2-9 2v-2l5-2v-7L8 26v-3l18-7z"/></g><path d="M30 3l4 13 18 7v3l-18-3v7l5 2v2l-9-2-9 2v-2l5-2v-7L8 26v-3l18-7ZM30 9v14"/>',
  interceptor: '<g fill="currentColor" opacity="0.3"><path d="M30 2l3 14 21 9v2l-21-5v8l6 3v1l-9-2-9 2v-1l6-3v-8L6 27v-2l21-9z"/></g><path d="M30 2l3 14 21 9v2l-21-5v8l6 3v1l-9-2-9 2v-1l6-3v-8L6 27v-2l21-9ZM25 18l-8 5m18-5 8 5"/>',
  bomber: '<g fill="currentColor" opacity="0.32"><path d="M30 4l6 10 21 8v4l-16-2-6 5-5-3-5 3-6-5-16 2v-4l21-8z"/></g><path d="M30 4l6 10 21 8v4l-16-2-6 5-5-3-5 3-6-5-16 2v-4l21-8ZM22 19h16"/>',
  tanker: '<g fill="currentColor" opacity="0.3"><path d="M30 4l3 10 23 7v4l-23-3v8l8 3v2l-11-2-11 2v-2l8-3v-8L4 25v-4l23-7z"/></g><path d="M30 4l3 10 23 7v4l-23-3v8l8 3v2l-11-2-11 2v-2l8-3v-8L4 25v-4l23-7ZM18 20v5m24-5v5M30 28v7"/>',
  drone: '<g fill="currentColor" opacity="0.28"><path d="M30 5l3 11 23 3v3l-23 1v7l6 3-9-1-9 1 6-3v-7L4 22v-3l23-3z"/></g><path d="M30 5l3 11 23 3v3l-23 1v7l6 3-9-1-9 1 6-3v-7L4 22v-3l23-3Z"/>',
  heli: '<g fill="currentColor" opacity="0.28"><path d="M16 21q2-8 14-8l8 7h14v4H34q-13 6-18-3z"/></g><path d="M9 6h42M28 6v7M16 21q2-8 14-8l8 7h14v4H34q-13 6-18-3ZM16 30h23m-16-5v5m10-5v5M51 16v9"/>',
  attackheli: '<g fill="currentColor" opacity="0.32"><path d="M11 22l9-8h14l7 5h12v3H37l-7 5H15z"/></g><path d="M8 6h44M27 6v8M11 22l9-8h14l7 5h12v3H37l-7 5H15ZM18 25h14M13 24l-5 2M52 15v9M23 24v5m8-5v5"/>',
  transportheli: '<g fill="currentColor" opacity="0.28"><rect x="12" y="14" width="36" height="11" rx="4"/></g><path d="M6 7h20M34 7h20M16 7v7M44 7v7M12 20a5 5 0 0 1 5-6h26a5 5 0 0 1 0 11H17a5 5 0 0 1-5-5ZM16 29h28m-22-4v4m16-4v4"/>',
  ship: '<g fill="currentColor" opacity="0.28"><path d="M7 23h46l-6 8H13zM18 23v-7h18v7z"/></g><path d="M7 23h46l-6 8H13ZM18 23v-7h18v7M23 16v-5h9v5M27 11V5m0 3h9M41 23v-4h5v4"/>',
  destroyer: '<g fill="currentColor" opacity="0.3"><path d="M5 23h50l-6 8H11zM16 23v-8h22v8zM22 15v-5h11v5z"/></g><path d="M5 23h50l-6 8H11ZM16 23v-8h22v8M22 15v-5h11v5M27 10V4m-4 3h8M42 23v-4h6v4m2-2h5"/>',
  cruiser: '<g fill="currentColor" opacity="0.32"><path d="M4 23h52l-6 8H10zM14 23v-9h26v9zM20 14V8h14v6z"/></g><path d="M4 23h52l-6 8H10ZM14 23v-9h26v9M20 14V8h14v6M27 8V2m-5 3h10M9 23v-4h5v4M43 23v-4h6v4m2-2h5"/>',
  carrier: '<g fill="currentColor" opacity="0.32"><path d="M3 21h54l-5 10H8zM36 21v-9h10v9z"/></g><path d="M3 21h54l-5 10H8ZM3 21h54M36 21v-9h10v9M41 12V5m-3 3h6M10 19l6-3 3 3M21 19l6-3 3 3"/>',
  flametank: '<g fill="currentColor" opacity="0.3"><rect x="9" y="23" width="38" height="8" rx="4"/><path d="M12 23l4-7h22l5 7zM20 16v-6h14l2 6z"/></g><path d="M9 27a4 4 0 0 1 4-4h30a4 4 0 0 1 0 8H13a4 4 0 0 1-4-4ZM12 23l4-7h22l5 7M20 16v-6h14l2 6M36 12h11m0-3 8 3-8 3M9 23l-4 7h4"/>',
  railguntank: '<g fill="currentColor" opacity="0.32"><rect x="8" y="23" width="40" height="8" rx="4"/><path d="M11 23l5-8h24l6 8zM19 15V8h18l2 7z"/></g><path d="M8 27a4 4 0 0 1 4-4h32a4 4 0 0 1 0 8H12a4 4 0 0 1-4-4ZM11 23l5-8h24l6 8M19 15V8h18l2 7M39 10h18M39 13h18M14 11h4v3h-4"/>',
  stealthjet: '<g fill="currentColor" opacity="0.34"><path d="M30 2l5 12 20 8-5 4-15-4v7l6 4-11-3-11 3 6-4v-7l-15 4-5-4 20-8z"/></g><path d="M30 2l5 12 20 8-5 4-15-4v7l6 4-11-3-11 3 6-4v-7l-15 4-5-4 20-8ZM30 8v15"/>',
  gunship: '<g fill="currentColor" opacity="0.32"><path d="M30 5l4 10 22 6v4l-22-2v8l7 2v2l-11-2-11 2v-2l7-2v-8L4 25v-4l22-6z"/></g><path d="M30 5l4 10 22 6v4l-22-2v8l7 2v2l-11-2-11 2v-2l7-2v-8L4 25v-4l22-6ZM13 18v5m8-6v5m18-5v5m8-4v5M26 20l-9 3"/>',
  midgetsub: '<g fill="currentColor" opacity="0.28"><path d="M15 24q4-4 12-4h10q6 0 8 4-2 4-8 4H27q-8 0-12-4zM26 20v-5h5v5z"/></g><path d="M15 24q4-4 12-4h10q6 0 8 4-2 4-8 4H27q-8 0-12-4ZM26 20v-5h5v5M28 15v-4h3M18 27h16"/>',
  ssbn: '<g fill="currentColor" opacity="0.34"><path d="M4 24q5-7 20-7h20q10 0 12 7-2 7-12 7H24q-15 0-20-7zM16 17v-4h18v4zM36 17v-7h8v7z"/></g><path d="M4 24q5-7 20-7h20q10 0 12 7-2 7-12 7H24q-15 0-20-7ZM16 17v-4h18v4M36 17v-7h8v7M40 10V5h3M20 13v4m5-4v4m5-4v4"/>',
  dieselsub: '<g fill="currentColor" opacity="0.28"><path d="M11 24q4-5 15-5h14q7 0 9 5-2 5-9 5H26q-11 0-15-5zM24 19v-6h6v6z"/></g><path d="M11 24q4-5 15-5h14q7 0 9 5-2 5-9 5H26q-11 0-15-5ZM24 19v-6h6v6M27 13V8h2M14 24H9"/>',
  submarine: '<g fill="currentColor" opacity="0.32"><path d="M7 24q4-6 18-6h18q9 0 11 6-2 6-11 6H25q-14 0-18-6zM23 18v-7h8v7z"/></g><path d="M7 24q4-6 18-6h18q9 0 11 6-2 6-11 6H25q-14 0-18-6ZM23 18v-7h8v7M27 11V6h3M11 24H6m3-4v8"/>',
  supplyship: '<g fill="currentColor" opacity="0.28"><path d="M6 23h48l-5 8H11zM37 23v-9h10v9zM14 23v-6h18v6z"/></g><path d="M6 23h48l-5 8H11ZM37 23v-9h10v9M16 23V11m11 12V11M14 12h15M14 23v-5h18v5"/>',
  troopship: '<g fill="currentColor" opacity="0.28"><path d="M5 23h50l-5 8H10zM32 23v-10h14v10zM13 23v-5h16v5z"/></g><path d="M5 23h50l-5 8H10ZM32 23v-10h14v10M39 13V8M16 23v-5h12v5M20 18v-5m4 5v-5"/>',
  landing: '<g fill="currentColor" opacity="0.28"><path d="M8 22h40l-4 9H12zM35 22v-7h9v7z"/></g><path d="M8 22h40l-4 9H12ZM8 22l-5 6M35 22v-7h9v7M15 22v-4h15v4"/>',
};
let buildFilter = "all";
const BUILD_CATS = {
  energy: new Set(["power", "refinery", "supply", "repair"]),
  prod: new Set(["camp", "factory", "arms", "port", "airfield", "subpen"]),
  def: new Set(["radar", "missile", "mine", "wall"]),
};
function renderDockFilters() {
  const host = $("#dockfilters");
  if (!host) return;
  const opts = tab === "build"
    ? [["all", "全部"], ["energy", "能源後勤"], ["prod", "生產設施"], ["def", "防禦情報"]]
    : [["all", "全部"], ["land", "陸軍"], ["sea", "海軍"], ["air", "空軍"], ["support", "後勤支援"]];
  const cur = tab === "build" ? buildFilter : unitFilter;
  host.innerHTML = opts
    .map(([id, label]) => `<button type="button" data-f="${id}" class="${cur === id ? "active" : ""}">${label}</button>`)
    .join("");
  host.querySelectorAll("button").forEach((btn) => {
    btn.onclick = () => {
      if (tab === "build") buildFilter = btn.dataset.f;
      else unitFilter = btn.dataset.f;
      renderCards();
    };
  });
}
let allyFocusCycleIdx = -1;
if ($("#requestdefense")) $("#requestdefense").onclick = () => requestPlayerAlliedDefense();
if ($("#requesthqdefense")) $("#requesthqdefense").onclick = () => requestPlayerAlliedDefense(headquartersDefenseSite());
function dispatchPlayerSupportToAlly(destinationIndex = null) {
  if (campaignDefeated()) return showDefeat();
  const allies = cities.filter(activePlayerAlly);
  if (!allies.length) return notify("目前尚未加入聯盟，請先點擊目標城邦邀請結盟。");
  const selCity = !selectedResourceIsland ? cities[selected] : null;
  const requested = allies.filter((c) => alliedDefenseCallActive(c.index)).sort((a, b) =>
    Number(cityUnderAttack(b.index)) - Number(cityUnderAttack(a.index)));
  const threatenedAlly = allies.find((c) => cityUnderAttack(c.index));
  const direct = cities[destinationIndex];
  if (destinationIndex != null && !activePlayerAlly(direct)) return 0;
  const dest = direct ?? ((activePlayerAlly(selCity) && alliedDefenseCallActive(selCity.index)) ? selCity :
    requested[0] ?? threatenedAlly ?? (activePlayerAlly(selCity) ? selCity : allies[0]));
  const destIsl = cityIsland(dest);
  const candidates = units.filter((u) => readyToFight(u) && !u.allianceOrderLocked && u.guardCity == null && u.mode === "idle" &&
    (specs[u.type].domain === "air" ||
      (specs[u.type].domain === "sea" && !isFerry(u)) ||
      (specs[u.type].domain === "land" && cityIsland(u) === destIsl)))
    .sort((a, b) => Math.hypot(a.x - dest.x, a.z - dest.z) - Math.hypot(b.x - dest.x, b.z - dest.z))
    .slice(0, 4);
  const transportSent = candidates.length < 4 && !units.some((u) =>
    !u.dead && !u.enemy && u.ferrySupport && u.ferryDestination === dest.index)
    ? Number(sendFerry(dest.index, true, 4 - candidates.length, false, true)) || 0 : 0;
  const sent = candidates.length + transportSent;
  if (!sent) {
    notify(`目前沒有可派往 ${dest.name} 的部隊；跨海陸軍須有待命運輸艦。`);
    return 0;
  }
  for (const u of candidates) {
    clearReserveVisit(u);
    u.stationAnchor = null;
    u.mode = "guard";
    u.guardCity = dest.index;
    u.target = null;
    u.rally = false;
  }
  recordDefensePrestige("player", dest, sent);
  logBattle(`同盟協防：我軍派出 ${sent} 支部隊前往支援盟城 ${dest.name}！`, "ally", dest);
  notify(`已派出 ${sent} 支部隊前往支援盟城 ${dest.name}${transportSent ? "（含海運）" : ""}。`);
  updateTarget();
  save();
  return sent;
}
function triggerAllianceOffenseFromDock(joint) {
  if (campaignDefeated()) return showDefeat();
  const ally = cities.find(activePlayerAlly);
  if (!ally) return notify("目前尚未結盟，請先與城邦結盟後再請求盟軍參戰。");
  openAlliedWarInvite(ally.index, joint);
}
let voteDialogDraftMode = "attack";
let voteDialogSelectedTargets = new Set();

function updateVoteCountdown(vote) {
  const remaining = Math.ceil(vote.deadline - time);
  if (vote.lastShownSeconds === remaining) return;
  vote.lastShownSeconds = remaining;
  const subtitle = $("#alliance-vote-subtitle");
  if (subtitle?.dataset.activeVoteId === String(vote.id)) {
    vote.lastShownSeconds = remaining;
    subtitle.textContent = `發起者：${vote.initiatorName} · 剩餘 ${voteTimeLabel(remaining)} · 到期自動結算`;
  }
}
function renderAllianceVoteDialogContent() {
  const dlg = $("#alliance-vote-dialog");
  if (!dlg || !dlg.open) return;
  const titleEl = $("#alliance-vote-title");
  const subEl = $("#alliance-vote-subtitle");
  const bodyEl = $("#alliance-vote-body");
  const actEl = $("#alliance-vote-actions");
  const isAllianceRename = voteDialogDraftMode === "rename-alliance";
  const isLocalCouncil = voteDialogDraftMode === "local-council";
  if (isLocalCouncil && playerAlliance != null) { dlg.close(); return; }
  const isRenameFree = voteDialogDraftMode === "rename-home" || voteDialogDraftMode === "rename-city";
  if (isAllianceRename && playerAlliance == null) { dlg.close(); return; }
  const voteKey = isLocalCouncil ? "player-local" : getPlayerActiveVoteKey();
  const isLocalDemote = voteKey === "player-local";
  if (!isRenameFree && !isLocalDemote && playerAlliance == null) { dlg.close(); return; }
  const gov = playerAlliance != null ? getAllianceGovernance(playerAlliance) : null;
  const voters = voteKey != null ? getAllianceVoters(voteKey) : [];
  const activeVote = !isRenameFree && !isAllianceRename && !isLocalCouncil && voteKey != null ? activeAllianceVotes.get(voteKey) : null;
  const totalWeight = (activeVote?.voterRoster ?? voters).reduce((sum, v) => sum + v.weight, 0);
  delete subEl.dataset.activeVoteId;
  const rosterHtml = `<div class="av-roster"><b>參與表決名單（總票數 ${formatVoteScore(totalWeight)}）</b>：${(activeVote?.voterRoster ?? voters).map((v) =>
    `${escapeHtmlText(v.name)}（${escapeHtmlText(councilVoterRole(v))} · ${formatVoteScore(v.weight)}票）`).join("、")}</div>`;

  if (activeVote && !activeVote.resolved) {
    const { totals, votersByOpt, notVoted, excluded, excludedWeight } = computeVoteTally(activeVote);
    titleEl.textContent = `🗳 ${activeVote.title}`;
    subEl.dataset.activeVoteId = String(activeVote.id);
    activeVote.lastShownSeconds = null;
    updateVoteCountdown(activeVote);
    const choices = ballotChoices(activeVote);
    const ballotKey = `${activeVote.id}:${choices.map((o) => o.id).join(",")}`;
    if (bodyEl.dataset.activeBallot !== ballotKey) {
      bodyEl.dataset.activeBallot = ballotKey;
      bodyEl.innerHTML = "";
      for (const opt of choices) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.setAttribute("data-vote-opt", opt.id);
        btn.className = "av-opt-btn";
        btn.onclick = () => castPlayerAllianceVote(opt.id);
        const row = document.createElement("div");
        row.className = "av-opt-row";
        row.append(document.createElement("span"), document.createElement("span"));
        const bar = document.createElement("div");
        bar.className = "av-opt-bar";
        bar.append(document.createElement("span"));
        const list = document.createElement("div");
        list.className = "av-voters";
        btn.append(row, bar, list);
        bodyEl.append(btn);
      }
      const remaining = document.createElement("div"), roster = document.createElement("div");
      remaining.className = roster.className = "av-roster";
      bodyEl.append(remaining, roster);
      actEl.innerHTML = '<button type="button" id="av-withdraw">收回我的票</button><button type="button" id="av-cancel">稍後再看</button>';
      $("#av-withdraw").onclick = () => castPlayerAllianceVote(null);
      $("#av-cancel").onclick = () => dlg.close();
    }
    for (const [index, opt] of choices.entries()) {
      const btn = bodyEl.children[index];
      const [row, bar, list] = btn.children;
      const score = totals[opt.id] ?? 0;
      const pct = totalWeight > 0 ? Math.min(100, Math.round((score / totalWeight) * 100)) : 0;
      const isPlayerChoice = activeVote.votes.player === opt.id;
      btn.disabled = excluded.has(opt.id);
      btn.classList.toggle("voted", isPlayerChoice && !btn.disabled);
      setText(row.children[0], `${isPlayerChoice && !btn.disabled ? "✅ " : ""}${opt.label}`);
      setText(row.children[1], btn.disabled ? (activeVote.type === "leader" ? "已不具候選資格" : "已成為我方或盟友") : `${formatVoteScore(score)} 票（${pct}%）`);
      if (bar.children[0].style.width !== `${pct}%`) bar.children[0].style.width = `${pct}%`;
      setText(list, btn.disabled
        ? (isPlayerChoice ? "你原先的票目前不計，可在截止前改投。" : "此選項目前不計票。")
        : (votersByOpt[opt.id] ?? []).map((v) => `${v.name}(${v.weight})`).join("、") || "尚無投票");
    }
    setText(bodyEl.children[choices.length], `尚未投票：${notVoted.length} 城。棄權與未投票都不計入決議；期限到就結算。` +
      (excludedWeight ? ` 另有 ${formatVoteScore(excludedWeight)} 票投給目前失效的選項。` : ""));
    setText(bodyEl.children[choices.length + 1], `參與表決名單（總票數 ${formatVoteScore(totalWeight)}）：` +
      activeVote.voterRoster.map((v) => `${v.name}（${councilVoterRole(v)} · ${formatVoteScore(v.weight)}票）`).join("、"));
    $("#av-withdraw").hidden = !Object.hasOwn(activeVote.votes, "player");
    return;
  }

  delete bodyEl.dataset.activeBallot;
  if (isLocalCouncil) {
    titleEl.textContent = "本地議會";
    subEl.textContent = "正常自治城市各 0.5 票，叛變期間暫停投票；佔領城市和軍事據點沒有投票權。升格會直接成立或加入正式聯盟。";
    bodyEl.innerHTML = `<div class="av-roster">名冊票數：<b>${formatVoteScore(totalWeight)}</b> 票</div>
      <ul class="av-local-roster">${voters.map((v) =>
        `<li>${escapeHtmlText(v.name)}：${escapeHtmlText(councilVoterRole(v))}（${formatVoteScore(v.weight)} 票）</li>`).join("")}</ul>
      <p>降格是正式聯盟表決。選中附屬獨立城市，從右側戰術欄提出。</p>`;
    actEl.innerHTML = '<button type="button" id="av-cancel">返回</button>';
    $("#av-cancel").onclick = () => dlg.close();
    return;
  }
  // 發起新投票畫面
  if (voteDialogDraftMode === "attack") {
    const enemies = cities.map((c, idx) => ({ c, idx })).filter(({ c }) => !c.owned && !playerAllied(c));
    if (!voteDialogSelectedTargets.size) {
      enemies.slice(0, Math.min(3, enemies.length)).forEach(({ idx }) => voteDialogSelectedTargets.add(idx));
    }
    titleEl.textContent = "🗳 發起進攻目標投票";
    subEl.textContent = "勾選 1～4 座候選敵城放入選票，由聯盟全體獨立城市（1 票）與次等盟城（0.5 票）表決決定要攻打誰：";
    bodyEl.innerHTML = `<div class="av-check-grid">${enemies.map(({ c, idx }) => {
      const checked = voteDialogSelectedTargets.has(idx) ? "checked" : "";
      return `<label class="av-check-item"><input type="checkbox" data-cand-idx="${idx}" ${checked}><span>${c.name}（${c.scouted ? `耐久 ${Math.ceil(c.hp)}` : "未偵查"}）</span></label>`;
    }).join("")}</div>` + rosterHtml;
    bodyEl.querySelectorAll("[data-cand-idx]").forEach((cb) => {
      cb.onchange = () => {
        const idx = Number(cb.dataset.candIdx);
        if (cb.checked) {
          if (voteDialogSelectedTargets.size >= 4) { cb.checked = false; notify("最多選擇 4 座候選城市參與表決。"); return; }
          voteDialogSelectedTargets.add(idx);
        } else {
          voteDialogSelectedTargets.delete(idx);
        }
        const go = $("#av-start-btn");
        if (go) go.disabled = voteDialogSelectedTargets.size < 1;
      };
    });
    actEl.innerHTML = `<button type="button" id="av-cancel">取消</button><button type="button" id="av-start-btn" class="primary" ${voteDialogSelectedTargets.size < 1 ? "disabled" : ""}>正式發起投票</button>`;
    $("#av-cancel").onclick = () => dlg.close();
    $("#av-start-btn").onclick = () => {
      const picked = [...voteDialogSelectedTargets];
      startAllianceVote(playerAlliance, "attack", "player", { candidateIndices: picked });
      renderAllianceVoteDialogContent();
    };
    return;
  }

  if (voteDialogDraftMode === "governance") {
    titleEl.textContent = "🗳 表決聯盟運作方式";
    subEl.textContent = `目前制度：${gov?.mode === "federation" ? "聯邦自治制（平分權力）" : `首領制（首領：${allianceLeaderName(playerAlliance) ?? "未定"}）`}。選擇你要投下的選項並發起表決：`;
    bodyEl.innerHTML = `<button type="button" class="av-opt-btn" data-start-gov="federation"><div class="av-opt-row"><span>🤝 聯邦自治制（平分權力）</span><span>我方投 1 票</span></div><div class="av-voters">各獨立盟城皆可發起投票與共同表決，平分聯盟權力</div></button>
      <button type="button" class="av-opt-btn" data-start-gov="hegemony"><div class="av-opt-row"><span>👑 首領制（聯盟首領統籌）</span><span>我方投 1 票</span></div><div class="av-voters">由聯盟首領統一發起進攻表決與統籌聯軍作戰</div></button>` + rosterHtml;
    bodyEl.querySelectorAll("[data-start-gov]").forEach((btn) => {
      btn.onclick = () => {
        startAllianceVote(playerAlliance, "governance", "player", { playerChoice: btn.dataset.startGov });
        renderAllianceVoteDialogContent();
      };
    });
    actEl.innerHTML = `<button type="button" id="av-cancel">取消</button>`;
    $("#av-cancel").onclick = () => dlg.close();
    return;
  }

  if (voteDialogDraftMode === "leader") {
    const eligible = voters.filter((v) => !v.isJunior);
    titleEl.textContent = "🗳 表決聯盟首領人選";
    subEl.textContent = "僅獨立主權城市具備首領候選資格（次等盟城無指揮權，但可投 0.5 票參與選舉）：";
    bodyEl.innerHTML = eligible.map((v) =>
      `<button type="button" class="av-opt-btn" data-start-leader="${v.id}"><div class="av-opt-row"><span>👑 ${v.name}${v.isPlayer ? "（玩家）" : ""} · 威望 ${v.diplomacyScore}</span><span>推舉並投 1 票</span></div></button>`
    ).join("") + rosterHtml;
    bodyEl.querySelectorAll("[data-start-leader]").forEach((btn) => {
      btn.onclick = () => {
        startAllianceVote(playerAlliance, "leader", "player", { playerChoice: btn.dataset.startLeader });
        renderAllianceVoteDialogContent();
      };
    });
    actEl.innerHTML = `<button type="button" id="av-cancel">取消</button>`;
    $("#av-cancel").onclick = () => dlg.close();
    return;
  }

  if (voteDialogDraftMode === "rename-home") {
    titleEl.textContent = "✏️ 命名我方主城";
    subEl.textContent = "自訂你的主城名稱（1～12 字），將同步顯示於聯盟議會、首領頭銜與戰報中：";
    bodyEl.innerHTML = `<input id="av-name-input" class="av-input" type="text" maxlength="12" value="${escapeHtmlText(playerCityName)}" placeholder="輸入主城名稱（例如：晨曦要塞）">`;
    actEl.innerHTML = `<button type="button" id="av-cancel">取消</button><button type="button" id="av-save-name" class="primary">儲存名稱</button>`;
    $("#av-cancel").onclick = () => dlg.close();
    $("#av-save-name").onclick = () => {
      if (setPlayerCityName($("#av-name-input").value)) dlg.close();
    };
    return;
  }

  if (voteDialogDraftMode === "rename-alliance" && playerAlliance != null) {
    if (bodyEl.dataset.renameAlliance === String(playerAlliance)) return;
    bodyEl.dataset.renameAlliance = String(playerAlliance);
    const curName = getAllianceName(playerAlliance);
    titleEl.textContent = "✏️ 變更聯盟名稱";
    subEl.textContent = "聯盟名稱與城鎮名稱完全獨立，可自行輸入或隨機抽選一組新名號（1～14 字）：";
    bodyEl.innerHTML = `<input id="av-name-input" class="av-input" type="text" maxlength="14" value="${escapeHtmlText(curName)}" placeholder="輸入聯盟名稱（例如：蒼穹防衛陣線）">`;
    actEl.innerHTML = `<button type="button" id="av-rand-name">🎲 隨機換名</button><button type="button" id="av-cancel">取消</button><button type="button" id="av-save-name" class="primary">確認更名</button>`;
    $("#av-rand-name").onclick = () => { $("#av-name-input").value = generateUniqueAllianceName(); };
    $("#av-cancel").onclick = () => dlg.close();
    $("#av-save-name").onclick = () => {
      if (renamePlayerAlliance($("#av-name-input").value)) dlg.close();
    };
    return;
  }

  if (voteDialogDraftMode === "rename-city") {
    const c = cities[selected];
    if (!c || !c.owned) { dlg.close(); return; }
    const orig = c.originalName ?? c.name;
    titleEl.textContent = `✏️ 重新命名「${c.name}」`;
    subEl.textContent = `原名：${orig}（1～12 字），更名後將同步顯示於地圖標籤與聯盟次等盟城名單：`;
    bodyEl.innerHTML = `<input id="av-name-input" class="av-input" type="text" maxlength="12" value="${escapeHtmlText(c.name)}" placeholder="輸入新的城市名稱">`;
    actEl.innerHTML = `<button type="button" id="av-reset-city-name">恢復原名</button><button type="button" id="av-cancel">取消</button><button type="button" id="av-save-name" class="primary">確認更名</button>`;
    $("#av-reset-city-name").onclick = () => {
      renameOwnedCity(selected, orig);
      c.customName = undefined;
      dlg.close();
    };
    $("#av-cancel").onclick = () => dlg.close();
    $("#av-save-name").onclick = () => {
      if (renameOwnedCity(selected, $("#av-name-input").value)) dlg.close();
    };
  }
}

function openAllianceVoteDialog(mode = "attack") {
  const isRenameFree = mode === "rename-home" || mode === "rename-city" || mode === "demote" || mode === "local-council";
  if (!isRenameFree && playerAlliance == null) return notify("需先加入聯盟才能發起或參與聯盟投票。");
  const dlg = $("#alliance-vote-dialog");
  if (!dlg) return;
  voteDialogDraftMode = mode;
  delete $("#alliance-vote-body").dataset.renameAlliance;
  if (mode === "attack") voteDialogSelectedTargets.clear();
  if (!dlg.open) dlg.showModal();
  renderAllianceVoteDialogContent();
}

const avCloseBtn = $("#alliance-vote-close");
if (avCloseBtn) avCloseBtn.onclick = () => $("#alliance-vote-dialog")?.close();

function renderAllianceTab() {
  const filterBar = $("#dockfilters");
  const allies = cities.filter(activePlayerAlly);
  const localOnly = playerAlliance == null;
  const voters = getAllianceVoters(localOnly ? "player-local" : playerAlliance);
  const affiliateCount = voters.filter((v) => v.city?.elevatedAlly && !v.city.owned).length;
  const noVoteOwned = cities.filter((c) => c.owned && (!c.autonomous || c.outpost)).length;
  const suspendedOwned = cities.filter((c) => c.owned && c.autonomous && !c.outpost && c.uprising).length;
  const suspendedText = suspendedOwned ? ` · 叛變暫停投票 ${suspendedOwned} 座` : "";
  const fullCount = voters.filter((v) => !v.isJunior).length;
  const juniorCount = voters.filter((v) => v.isJunior).length;
  const totalWeight = Math.round(voters.reduce((s, v) => s + v.weight, 0) * 10) / 10;
  const gov = playerAlliance != null ? getAllianceGovernance(playerAlliance) : null;
  const activeVoteKey = getPlayerActiveVoteKey();
  const activeVote = activeVoteKey != null ? activeAllianceVotes.get(activeVoteKey) : null;
  const reserveStats = getPlayerAlliedReserveStats();
  const jointOrder = getAllianceJointOrderStatus(playerAlliance);
  const targetEnemy = cities[jointOrder?.targetIndex];
  const prestige = prestigeBreakdown("player");
  const selectedPrestige = selectedAllyPrestige();
  const prestigeLine = `<span class="ally-summary-pill" id="alliance-prestige"><b>威望 ${prestige.total}</b></span><span id="ally-city-prestige"${selectedPrestige ? ' class="ally-summary-pill"' : " hidden"}>${escapeHtmlText(selectedPrestige)}</span>`;
  const jointLabel = targetEnemy ? `聯軍目標：${targetEnemy.name}${jointOrder.status ? `（${jointOrder.status}）` : ""}` :
    activeVote?.type === "attack" && !activeVote.resolved ? "聯軍目標：表決中" : "聯軍目標：尚未指定";
  if (filterBar) {
    if (allies.length) {
      const aName = escapeHtmlText(getAllianceName(playerAlliance) || "自由同盟");
      const lName = escapeHtmlText(allianceLeaderName(playerAlliance) ?? playerCityName);
      const modePill = gov?.mode === "federation"
        ? `🤝 ${aName}（聯邦平分權力）`
        : `👑 ${aName}（首領：${lName}）`;
      filterBar.innerHTML = `<span class="ally-summary-pill">${modePill} · 完整票 <b>${fullCount}</b>（含附屬獨立 ${affiliateCount}）· 自治 <b>${juniorCount}</b>（各 0.5 票）· 佔領／據點 ${noVoteOwned}（無票）${suspendedText} · 共 <b>${formatVoteScore(totalWeight)}</b> 票 · 🛡 盟軍備戰 <b>${reserveStats.reserved}/${reserveStats.maxAllowed}</b>（權重70%） · ${escapeHtmlText(jointLabel)}</span>${prestigeLine}`;
    } else {
      const localOverview = localOnly
        ? ` · 本地名冊：自治城市 <b>${juniorCount}</b> 座（各 0.5 票）· 佔領／據點 ${noVoteOwned}（無票）${suspendedText} · 共 <b>${formatVoteScore(totalWeight)}</b> 票（含主城 1 票）`
        : " · 暫無可用的外部盟友";
      filterBar.innerHTML = `<span class="ally-summary-pill muted">主城：<b>${escapeHtmlText(playerCityName)}</b> · ${localOnly ? "尚未加入聯盟" : escapeHtmlText(getAllianceName(playerAlliance))}${localOverview}</span>${prestigeLine}`;
    }
  }
  $("#dockhint").textContent = allies.length
    ? "直接從此處發起聯盟投票（進攻目標／運作方式／首領選舉）、調度同盟協防與管理聯盟"
    : localOnly && voters.length > 1
      ? "自治城可升格為正式盟城，不需另外邀請城邦；升格前可查看本地票權。"
      : "點選地圖上的獨立城邦並在右側欄點「申請結盟」，等對方同意後才會組建聯盟";
  const cards = [{
    id: "ally-guide",
    badge: "指南",
    title: "聯盟玩法與規則",
    desc: "查看入盟、協防、投票與威望規則。",
    status: localOnly ? "目前：未對外結盟" : playerDiplomacy.exitAt ? "目前：退盟撤離中" : "目前：正式聯盟",
    cls: "domain-alliance",
    disabled: false,
    onClick: () => openHelpGuide("alliance"),
  }];
  if (localOnly && voters.length > 1) {
    cards.push({
      id: "ally-local-council",
      badge: "內政",
      title: "本地議會",
      desc: "查看主城和自治城市的票權；可在城市戰術欄升格，直接成立或加入正式聯盟",
      status: `自治 ${juniorCount} 座 · 佔領／據點 ${noVoteOwned} 座無票 · 名冊 ${formatVoteScore(totalWeight)} 票`,
      cls: "domain-alliance",
      disabled: false,
      onClick: () => openAllianceVoteDialog("local-council"),
    });
  }
  if (activeVote && !activeVote.resolved) {
    const rem = Math.max(0, Math.ceil(activeVote.deadline - time));
    cards.push({
      id: "ally-active-vote",
      badge: `投票 ${voteTimeLabel(rem)}`,
      title: `🗳 ${activeVote.title}`,
      desc: `由 ${activeVote.initiatorName} 發起，點擊查看即時加權票數並投下你的 1 票`,
      status: activeVote.votes.player === ABSTAIN_VOTE ? "已棄權 · 截止前可調整" :
        activeVote.votes.player ? (activeVote.options.some((o) => o.id === activeVote.votes.player &&
          !allianceBallotOptionEligible(activeVote, o)) ? (activeVote.type === "leader" ? "原投候選人已失去資格 · 可改投" : "原投目標目前無效 · 可改投") : "✅ 已投票 · 截止前可調整") :
          "尚未投票 · 可選擇不參與",
      cls: "domain-alliance highlight",
      disabled: false,
      onClick: () => openAllianceVoteDialog(activeVote.type),
    });
  }
  if (allianceOffer != null && cities[allianceOffer] && !cities[allianceOffer].owned) {
    const offerCity = cities[allianceOffer];
    const block = playerAllianceOfferBlock(offerCity);
    cards.push({
      id: "accept-offer",
      badge: "邀請",
      title: `接受 ${offerCity.name} 結盟`,
      desc: playerAlliance == null ? `加入對方聯盟並支付 $${playerAllianceProposalFee(offerCity)} 入盟費，建立聯防關係` : "允許該城加入我方聯盟，由對方支付盟費",
      status: block || "待回應的結盟邀請",
      cls: "domain-alliance highlight",
      disabled: !!block,
      onClick: () => acceptPlayerAllianceOffer(offerCity.index),
    });
    cards.push({
      id: "reject-offer",
      badge: "婉拒",
      title: `婉拒 ${offerCity.name} 邀請`,
      desc: "維持目前外交狀態並關閉此結盟邀請",
      status: "可稍後重新邀請",
      cls: "domain-alliance",
      disabled: false,
      onClick: () => declinePlayerAllianceOffer(offerCity.index),
    });
  }
  const atkCd = playerAlliance != null ? getVoteCooldownRemaining(playerAlliance, "attack") : 0;
  const conCd = playerAlliance != null ? getVoteCooldownRemaining(playerAlliance, "governance") : 0;
  const canAttackVote = playerAlliance != null && canInitiateAllianceVote("player", playerAlliance, "attack") && !activeVote && !jointOrder && atkCd === 0;
  const canGovVote = playerAlliance != null && canInitiateAllianceVote("player", playerAlliance, "governance") && !activeVote && conCd === 0;
  const canLeaderVote = playerAlliance != null && canInitiateAllianceVote("player", playerAlliance, "leader") && !activeVote && conCd === 0;
  const defenseCity = playerDefenseCity();
  const mappedCityThreatened = !!defenseCity && cityUnderAttack(defenseCity.index);
  const aidNeeded = allies.filter(pendingPlayerDefense);
  const hqDefense = headquartersDefenseSite();
  const hqThreatened = playerHQThreatened(hqDefense);
  cards.push(
    {
      id: "ally-request-hq-defense",
      badge: "求援",
      title: "請求協防指揮總部",
      desc: "指揮總部遭到攻擊時，向盟友請求可實際抵達的援軍，不必先佔領城市",
      status: !allies.length ? "需先結盟" : !hqDefense ? "目前沒有運作中的指揮總部" :
        !hqThreatened ? "總部目前未受威脅" : alliedDefenseCallActive(PLAYER_HQ_DEFENSE) ? "總部協防請求進行中" : "向盟友請求總部協防",
      cls: "domain-alliance",
      disabled: !allies.length || !hqThreatened || alliedDefenseCallActive(PLAYER_HQ_DEFENSE),
      onClick: () => requestPlayerAlliedDefense(headquartersDefenseSite()),
    },
    {
      id: "ally-request-defense",
      badge: "求援",
      title: defenseCity ? `請求協防 ${defenseCity.name}` : "請求盟軍協防",
      desc: "讓有可用兵力的盟軍保衛我方所選城市；跨海時可搭運輸艦",
      status: !allies.length ? "需先結盟" : !defenseCity ? "請先選取我方城市" :
        !mappedCityThreatened ? "選取城市目前未受威脅" :
          alliedDefenseCallActive(defenseCity.index) ? "協防請求進行中" : "點擊向盟友請求防禦支援",
      cls: "domain-alliance",
      disabled: !allies.length || !mappedCityThreatened || alliedDefenseCallActive(defenseCity?.index),
      onClick: () => requestPlayerAlliedDefense(defenseCity),
    },
    {
      id: "ally-vote-attack",
      badge: atkCd > 0 ? `${atkCd}s` : "表決",
      title: "發起進攻目標投票",
      desc: "挑選 1～4 座敵城交由全盟加權表決，通過後盟軍備戰部隊強制優先出擊（冷卻 75 秒）",
      status: !allies.length ? "🔒 需先結盟" : activeVote ? "已有進行中的投票" : jointOrder ? "聯軍正在執行上一項決議" : atkCd > 0 ? `冷卻中（剩 ${atkCd} 秒）` : canAttackVote ? "點擊挑選候選敵城" : "🔒 首領制需由聯盟首領發起",
      cls: "domain-alliance",
      disabled: !canAttackVote,
      onClick: () => openAllianceVoteDialog("attack"),
    },
    {
      id: "ally-vote-gov",
      badge: conCd > 0 ? `${conCd}s` : "體制",
      title: "表決聯盟運作方式",
      desc: "全盟投票決定「聯邦平分權力」或「首領制」（憲政冷卻 360 秒，首領失守豁免）",
      status: !allies.length ? "🔒 需先結盟" : activeVote ? "已有進行中的投票" : conCd > 0 ? `憲政冷卻中（剩 ${conCd} 秒）` : (gov?.mode === "federation" ? "目前：聯邦平分權力" : "目前：首領制"),
      cls: "domain-alliance",
      disabled: !canGovVote,
      onClick: () => openAllianceVoteDialog("governance"),
    },
    {
      id: "ally-vote-leader",
      badge: conCd > 0 ? `${conCd}s` : "首領",
      title: "表決聯盟首領",
      desc: "投票決定由哪座獨立主權城市擔任聯盟首領（含升格獨立盟城，次等城投 0.5 票）",
      status: !allies.length ? "🔒 需先結盟" : activeVote ? "已有進行中的投票" : conCd > 0 ? `憲政冷卻中（剩 ${conCd} 秒）` : `目前首領：${allianceLeaderName(playerAlliance) ?? "無（聯邦制）"}`,
      cls: "domain-alliance",
      disabled: !canLeaderVote,
      onClick: () => openAllianceVoteDialog("leader"),
    },
    {
      id: "ally-reserve-commit",
      badge: "70%權重",
      title: "編入盟軍備戰（共管軍）",
      desc: "正式盟城有可用兵力時自動編入至少 1 支；其餘由玩家選擇，最多 35%（首支例外）。",
      status: !allies.length ? "🔒 需先結盟" :
        `我方 ${reserveStats.reserved} / ${reserveStats.maxAllowed} 支${reserveStats.missing ? "（缺 1 支可用部隊，待自動補編）" : ""} · AI 盟城共提供 ${reserveStats.aiReserved} 支` +
        (reserveStats.missingCities.length ? ` · 待補：${reserveStats.missingCities.map(c=>c.name).join("、")}` : ""),
      cls: "domain-alliance",
      disabled: !allies.length || !reserveStats.ready,
      onClick: openAlliedReservePicker,
    },
    {
      id: "ally-reserve-release",
      badge: "撤回",
      title: "撤出盟軍備戰",
      desc: "保留最低 1 支，其餘未鎖定部隊可撤回；編入後 60 秒或聯軍作戰期間不可撤。",
      status: !allies.length ? "🔒 需先結盟" : reserveStats.opActive && !reserveStats.unlocked ? "🔒 聯軍作戰中，鎖定部隊不可撤回" :
        `可撤回 ${reserveStats.unlocked} 支${reserveStats.unlocked ? ` · 編制占用 +${reserveStats.releasedCapacity}` : ""}`,
      cls: "domain-alliance",
      disabled: !allies.length || reserveStats.unlocked === 0,
      onClick: releaseUnitsFromAlliedReserve,
    },
    {
      id: "ally-reinforce",
      badge: "協防",
      title: aidNeeded.length ? `回應盟城求援（${aidNeeded.length} 城）` : "派兵支援盟友",
      desc: allies.length ? "調派最多 4 支待命部隊前往受威脅或選定的盟城協防" : "需先與城邦結盟",
      status: aidNeeded.length ? `待協防：${aidNeeded.map((c) => c.name).join("、")}` :
        allies.length ? `可支援 ${allies.length} 座盟城` : "🔒 尚未結盟",
      cls: "domain-alliance",
      disabled: !allies.length,
      onClick: () => aidNeeded.length ? refreshPlayerDefenseInvite() : dispatchPlayerSupportToAlly(),
    },
    {
      id: "ally-assist",
      badge: "助攻",
      title: "請求援軍協助攻打",
      desc: "呼叫全體盟軍協同進攻敵城，並在戰中每 12 秒自動續派援軍",
      status: allies.length ? "點擊選擇進攻目標" : "🔒 尚未結盟",
      cls: "domain-alliance",
      disabled: !allies.length,
      onClick: () => triggerAllianceOffenseFromDock(false),
    },
    {
      id: "ally-joint",
      badge: "佔領",
      title: "請求共同佔領",
      desc: "與盟軍合攻並由盟軍共同駐防城池（分擔防務，收入共享五成）",
      status: allies.length ? "點擊選擇共同佔領目標" : "🔒 尚未結盟",
      cls: "domain-alliance",
      disabled: !allies.length,
      onClick: () => triggerAllianceOffenseFromDock(true),
    },
    {
      id: "ally-nukesub",
      badge: "$900",
      title: "核潛開發",
      desc: "持有 2 座已攻佔城市可自行研發；或由總部與 2 座 AI 盟城聯合開發。自行研發需 2 個編制名額，聯合開發需 3 個。",
      status: alliedNuclearDevelopmentStatus(),
      cls: "domain-alliance",
      disabled: playerNukeSubUnlocked,
      onClick: developAlliedNuclearSub,
    },
    {
      id: "ally-focus",
      badge: "巡檢",
      title: "巡檢盟軍城池",
      desc: "依序切換視角查看各盟友城市的防線與即時駐軍狀況",
      status: allies.length ? `共 ${allies.length} 座盟城` : "🔒 尚未結盟",
      cls: "domain-alliance",
      disabled: !allies.length,
      onClick: () => {
        if (!allies.length) return;
        allyFocusCycleIdx = (allyFocusCycleIdx + 1) % allies.length;
        const c = allies[allyFocusCycleIdx];
        selectCity(c.index);
        focusSelectedCity();
      },
    },
    {
      id: "ally-rename-home",
      badge: "命名",
      title: `命名主城（${playerCityName}）`,
      desc: "為自己的主城取專屬名稱，將同步顯示於聯盟首領稱號、投票名單與戰報",
      status: "點擊自訂主城名稱",
      cls: "domain-alliance",
      disabled: false,
      onClick: () => openAllianceVoteDialog("rename-home"),
    },
    {
      id: "ally-rename-alliance",
      badge: "更名",
      title: allies.length ? `聯盟更名（${getAllianceName(playerAlliance)}）` : "聯盟更名",
      desc: "聯盟名稱與城鎮名稱獨立，可自訂專屬名號或從獨立詞庫隨機換名",
      status: !allies.length ? "🔒 需先結盟" : (gov?.mode === "hegemony" && gov?.leaderId !== "player" ? "🔒 需由聯盟首領更名" : "點擊更名或隨機換名"),
      cls: "domain-alliance",
      disabled: !allies.length || (gov?.mode === "hegemony" && gov?.leaderId !== "player"),
      onClick: () => openAllianceVoteDialog("rename-alliance"),
    },
    {
      id: "ally-leave",
      badge: "外交",
      title: "退出聯盟",
      desc: "啟動停火護送安全撤回雙邊駐軍並解除當前同盟關係",
      status: playerDiplomacy.exitAt ? `撤離中（約 ${Math.max(0, Math.ceil(playerDiplomacy.exitAt - time))} 秒）` :
        (playerDiplomacy.rejoinUntil ?? 0) > time ? `入盟冷卻（約 ${Math.ceil(playerDiplomacy.rejoinUntil - time)} 秒）` :
          playerAlliance != null ? "退出目前所屬聯盟" : "目前無所屬聯盟",
      cls: "domain-alliance danger",
      disabled: playerAlliance == null || !!playerDiplomacy.exitAt,
      onClick: () => {
        $("#leavealliance")?.click();
        renderCards();
      },
    },
  );
  const container = $("#cards");
  const existing = new Map([...container.children].map((btn) => [btn.dataset.allyAction, btn]));
  const wanted = new Set(cards.map((c) => c.id));
  for (const node of [...container.children]) {
    if (!wanted.has(node.dataset.allyAction)) node.remove();
  }
  cards.forEach((item, index) => {
    let btn = existing.get(item.id);
    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("data-ally-action", item.id);
      const badge = document.createElement("span");
      badge.className = "price";
      btn.append(badge, document.createElement("h3"), document.createElement("p"), document.createElement("small"));
    }
    const classes = `card ${item.cls}${item.disabled ? " locked" : ""}`;
    if (btn.className !== classes) btn.className = classes;
    if (btn.disabled !== item.disabled) btn.disabled = item.disabled;
    [item.badge, item.title, item.desc, item.status].forEach((value, i) => setText(btn.children[i], value));
    btn.onclick = () => { item.onClick(); if (tab === "alliance") renderAllianceTab(); };
    if (container.children[index] !== btn) container.insertBefore(btn, container.children[index] ?? null);
  });
}
function renderCards() {
  if (tab === "alliance") {
    renderAllianceTab();
    return;
  }
  renderDockFilters();
  const entries =
    tab === "build"
      ? Object.fromEntries(
          Object.entries(buildSpecs).filter(
            ([k]) => buildFilter === "all" || BUILD_CATS[buildFilter]?.has(k),
          ),
        )
      : Object.fromEntries(
          Object.entries(specs).filter(
            ([k, v]) =>
              unitFilter === "all" ||
              v.domain === unitFilter ||
              (unitFilter === "support" && v.damage === 0),
          ),
        );
  $("#cards").innerHTML = Object.entries(entries)
    .map(
      ([key, s]) =>
        (() => {
          const needDiesel = tab !== "build" && (key === "dieselsub" || key === "midgetsub") && countFriendlyNavalUnits() < 3;
          const nuclear = tab !== "build" && (key === "submarine" || key === "ssbn");
          const needNuke = nuclear && !playerNukeSubUnlocked;
          const needFac = tab !== "build" && !hasOperationalFacility(s.need);
          const needPower = nuclear && !needNuke && !needFac && !hasPoweredFacility(s.need);
          const locked = needDiesel || needNuke || needFac || needPower;
          const statusLabel = tab === "build"
            ? `<strong data-building-count="${key}"></strong>`
            : needDiesel ? "🔒 需 3 艘海軍解鎖"
            : nuclear ? (needNuke ? "🔒 科技未解鎖：需總部與 2 座 AI 盟城聯合開發"
              : needFac ? "科技已解鎖 · 生產需可用軍事港口"
              : needPower ? "科技已解鎖 · 港口缺電" : "科技已解鎖 · 可於港口生產")
            : needFac ? `🔒 需要${buildSpecs[s.need].name}`
            : "設施生產 · 城市設施加速";
          const domClass = tab === "build" ? "domain-build" : `domain-${s.domain ?? "land"}`;
          const pwrBadge = tab === "build"
            ? (key === "power" ? `<span class="pwr-tag gen">⚡+80</span>` : (powerCosts[key] ? `<span class="pwr-tag">⚡-${powerCosts[key]}</span>` : ""))
            : "";
          const tip = tab === "build"
            ? `${s.name}｜費用 $${s.cost}${key === "power" ? "｜發電 +80" : powerCosts[key] ? `｜耗電 ${powerCosts[key]}` : ""}`
            : `${s.name}｜費用 $${s.cost}｜耐久 ${s.hp}｜火力 ${s.damage}｜射程 ${s.range}${s.cap ? `｜載運 ${s.cap} 支` : ""}`;
          return `<button class="card ${domClass} ${placement === key ? "active" : ""} ${locked ? "locked" : ""}" data-item="${key}" title="${tip}" aria-label="${s.name}，${s.cost} 資金"><div class="icon"><svg viewBox="0 0 60 36">${icons[key] ?? icons[{ heavy: "tank", recon: "apc", artillery: "tank", infantry: "apc", attackheli: "heli", transportheli: "heli", interceptor: "jet", bomber: "jet", truck: "apc", recovery: "apc", destroyer: "ship", power: "refinery", camp: "factory", arms: "factory", supply: "refinery", repair: "factory" }[key]] ?? icons.ship}</svg></div><span class="price">${s.cost}</span><h3>${s.name}${pwrBadge}</h3><p>${(nuclear && key === "ssbn" && !needNuke ? "戰略彈道飛彈核潛艦（科技已解鎖）" : s.desc) ?? `${s.domain === "land" ? "陸軍" : s.domain === "air" ? "空軍" : "海軍"} · 火力 ${s.damage} / 裝甲 ${s.hp}${s.domain === "sea" ? ` · 射程 ${s.range}${s.aircraftRange ? ` · 艦載機 ${s.aircraftRange}` : ""}` : ""}`}</p><small>${statusLabel}</small></button>`;
        })(),
    )
    .join("");
  updateBuildingCounts();
  $("#cards")
    .querySelectorAll("button")
    .forEach(
      (b) =>
        (b.onclick = () => {
          if (campaignDefeated()) return showDefeat();
          const key = b.dataset.item,
            s = entries[key];
          if (tab !== "build" && (key === "dieselsub" || key === "midgetsub") && countFriendlyNavalUnits() < 3)
            return notify("解鎖常規／微型戰鬥潛艦需先擁有至少 3 支海軍單位。");
          if (tab !== "build" && (key === "submarine" || key === "ssbn") && !playerNukeSubUnlocked)
            return notify("請先完成「核潛開發」；可自行研發或與盟城聯合開發。後續生產仍需可運作且有電的軍事港口。");
          if (money < s.cost)
            return notify("資金不足，請等待收入或佔領更多城鎮。");
          if (tab !== "build" && !hasOperationalFacility(s.need))
            return notify(`請先建造或佔領${buildSpecs[s.need].name}。`);
          if (tab !== "build" && !hasPoweredFacility(s.need))
            return notify(`${buildSpecs[s.need]?.name ?? "生產設施"}因電力不足暫時停機，請建造燃氣發電站（優先度較高設施仍維持運作）。`);
          if (tab === "build" && autoBuild) {
            quickBuild(key);
            return;
          }
          if (tab === "build") {
            placement = key;
            touchBuildSite = null;
            $("#confirmbuild").hidden = true;
            ghost.clear();
            const preview = buildingModel(key);
            preview.traverse((part) => {
              if (!part.isMesh) return;
              part.material = ghostMaterial;
              part.castShadow = false;
            });
            ghost.add(preview);
            ghost.visible = false;
            $("#cancel").hidden = false;
            $("#dockhint").textContent = "點選基地周圍空地放置 · Esc 取消";
            renderCards();
            notify(
              (key === "port" || key === "subpen")
                ? "海岸設施會建在目前選取的己方島嶼海岸。點選地圖確認。"
                : "點選基地、已佔領城市或受控小島 62 格範圍內的陸地放置建築。",
            );
          } else {
            queueTraining([key], s.cost, s.need);
          }
        }),
    );
}
function updateBuildingCounts() {
  if (tab !== "build") return;
  const counts = {};
  for (const building of operationalBuildings()) if (building.hp > 0)
    counts[building.type] = (counts[building.type] ?? 0) + 1;
  for (const badge of $("#cards").querySelectorAll("[data-building-count]")) {
    const type = badge.dataset.buildingCount;
    const label = `已建 ${counts[type] ?? 0} 座`;
    if (badge.textContent === label) continue;
    badge.textContent = label;
    badge.closest("button").setAttribute("aria-label", `${buildSpecs[type].name}，${buildSpecs[type].cost} 資金，${label}`);
  }
}
function closeBuildingPanel() {
  selectedBuilding = null;
  const panel = $("#buildingpanel");
  if (panel) panel.hidden = true;
}
function cityFacilityHome(facility) {
  const city = facilityCity(facility);
  return city?.facilities.includes(facility) ? city : null;
}
function baseRebuildBlock(building) {
  if (building.type === "port") {
    const island = portIsland(building);
    if (!island || !waterRouteClear(building, building) || (island !== cityIsland(base) &&
        !cities.some(city => city.owned && !city.uprising && !city.abandoned && cityIsland(city) === island) &&
        !((island.controller === "player" || island.controller === "ally") && island.resourceIsland)))
      return "原泊位目前無法使用";
  } else {
    const issue = placementIssue(building.type, building.x, building.z, building);
    if (issue) return issue;
  }
  return playerHQThreatened() ? "基地受攻，工程暫停" : "";
}
function baseRebuildCost(building) {
  return Math.ceil(buildSpecs[building.type].cost * 0.8);
}
function queueFacilityRebuild(building) {
  if (!building || building.hp !== 0 || !isRebuildableFacility(building.type) || campaignDefeated()) return;
  const city = cityFacilityHome(building);
  if (city) {
    if (!city.owned || city.autonomous || !queueCityProductionWork(city, building.type, building)) return;
  } else {
    if (!buildings.includes(building) || building.rebuildRemaining || money < baseRebuildCost(building) ||
        baseRebuildBlock(building)) return;
    money -= baseRebuildCost(building);
    building.rebuildRemaining = FACILITY_REBUILD_SECONDS;
  }
  logBattle(`${facilityCombatName(building)}開始原址重建。`, "info", building);
  updateUI();
  save();
}
function openBuildingPanel(building) {
  const city = cityFacilityHome(building);
  if (!building || (!city && !buildings.includes(building)) || (city && !city.owned && !city.scouted))
    return closeBuildingPanel();
  selectedBuilding = building;
  const panel = $("#buildingpanel");
  if (!panel) return;
  const spec = buildSpecs[building.type];
  const isPowered = city && !city.owned ? building.type === "radar"
    ? aiLocalInfrastructurePower(city) >= 0 : aiInfrastructureHasPower(city,building.type,building)
    : isBuildingPowered(building);
  setText($("#bp-name"), city ? `${city.name} · ${facilityCombatName(building)}` : facilityCombatName(building));
  const pwrInfo = building.type === "power" ? "發電 +80" : (powerCosts[building.type] ? `耗電 ${powerCosts[building.type]}` : "免耗電");
  const destroyed = building.hp <= 0;
  const cityJob = city?.aiFacilityWork;
  const cityWorkHere = cityJob?.slot != null && city.facilities[cityJob.slot] === building;
  const remaining = cityWorkHere ? cityJob.remaining : building.rebuildRemaining;
  const canRebuild = destroyed && isRebuildableFacility(building.type) && (!city || city.owned && !city.autonomous);
  const cityPlan = canRebuild && city ? cityProductionWorkPlan(city, building.type, building) : null;
  const block = canRebuild && (city ? cityProductionWorkBlock(city, building.type, cityPlan, cityWorkHere) :
    baseRebuildBlock(building));
  const live = city?.abandoned || city?.uprising ? "城市停用" : building.type === "airfield" && city
    ? cityTrainingHasPower(city,building) ? "航空工位運作中" : "工位缺電停機"
    : isPowered ? "供電運作中" : "電力不足停機";
  const state = destroyed
    ? remaining != null ? `原址重建剩 ${Math.ceil(remaining)} 秒${block ? ` · ${block}` : ""}`
      : `已摧毀 · 原址地基${block ? ` · ${block}` : ""}`
    : live;
  setText($("#bp-meta"), `耐久 ${Math.round(building.hp)} / ${Math.round(building.max)} · ${pwrInfo} · ${state}`);
  setText($("#bp-desc"), spec?.desc ?? "");
  const rebuild = $("#bp-rebuild");
  rebuild.hidden = !canRebuild;
  rebuild.disabled = !canRebuild || !!block || remaining != null || (!city && money < baseRebuildCost(building));
  rebuild.title = block || "";
  setText(rebuild, city ? `原址重建 · 庫存 ${cityPlan?.cost ?? 0}` :
    canRebuild ? `原址重建 $${baseRebuildCost(building)}` : "原址重建");
  const isHQ = building.type === "hq";
  $("#bp-move").disabled = isHQ || destroyed || !!city;
  $("#bp-move").title = isHQ || city ? "固定工位無法移動" : "點選後在地圖上選擇新地點移動此建築";
  $("#bp-demolish").disabled = isHQ || !!city;
  $("#bp-demolish").title = isHQ || city ? "固定工位無法拆除" : "拆除此建築設施";
  panel.hidden = false;
}
function startMoveBuilding(building) {
  if (!building || building.type === "hq" || building.hp <= 0 || cityFacilityHome(building))
    return notify("此工位無法移動。");
  cancel();
  movingBuilding = building;
  ghost.clear();
  const preview = buildingModel(building.type);
  preview.traverse((part) => { if (part.isMesh) part.material = ghostMaterial; });
  ghost.add(preview);
  ghost.visible = true;
  ghost.position.set(building.x, 0.02, building.z);
  $("#cancel").hidden = false;
  $("#dockhint").textContent = `移動${buildSpecs[building.type].name}：點選新地點放置（右鍵或 Esc 取消）`;
  notify(`已進入移動模式，點選新空地即可移動${buildSpecs[building.type].name}。`);
}
function finishMoveBuilding(point) {
  const b = movingBuilding;
  if (!b) return;
  if (b.hp <= 0) return cancel();
  let targetPt = point.clone();
  if (b.type === "port") {
    const berth = freeSpot("port", resolvePortAnchor(targetPt));
    if (!berth) return notify("此處附近沒有可用的海岸港口泊位。");
    targetPt.set(berth.x, 0, berth.z);
  }
  const issue = placementIssue(b.type, targetPt.x, targetPt.z, b);
  if (issue) return notify(issue);
  b.x = targetPt.x;
  b.z = targetPt.z;
  b.mesh.position.set(b.x, 0, b.z);
  const ownedCity = cities.findIndex((c) => c.owned && (Math.hypot(c.x - b.x, c.z - b.z) < 62 || withinDevelopmentPad(c, b.x, b.z)));
  b.cityIndex = ownedCity >= 0 ? ownedCity : undefined;
  operationalFacilityKey = "";
  const name = buildSpecs[b.type].name;
  cancel();
  updateUI();
  save();
  notify(`已將${name}移動至新位置。`);
}
function openDemolishForBuilding(building) {
  if (!building) return;
  if (building.type === "hq") return notify("指揮總部無法拆除。");
  demolitionTarget = building;
  $("#demolish-title").textContent = `拆除${buildSpecs[building.type].name}？`;
  const before = powerBalance();
  const after = powerBalance(building);
  const effects = [];
  if (before.used !== after.used || before.available !== after.available) {
    effects.push(`電力 ${before.used} / ${before.available} → ${after.used} / ${after.available}`);
    if (after.used > after.available) effects.push("拆除後將部分缺電。");
  }
  if (building.type === "camp" && !buildings.some((item) =>
    item !== building && item.type === "camp" && item.hp > 0)) {
    effects.push("招募與需要訓練營的訓練將暫停。");
  }
  $("#demolish-effects").textContent = effects.join(" ");
  $("#demolish-dialog").showModal();
}
function cancel() {
  demolishing = false;
  movingBuilding = null;
  closeBuildingPanel();
  $("#demolish")?.setAttribute("aria-pressed", "false");
  placement = null;
  touchBuildSite = null;
  $("#confirmbuild").hidden = true;
  ghost.visible = false;
  $("#cancel").hidden = true;
  $("#dockhint").textContent = "選擇建築，再點選基地附近的陸地";
  renderCards();
}
$("#cancel").onclick = cancel;
$("#confirmbuild").onclick = () => {
  if (placement && touchBuildSite) buildAt(touchBuildSite);
};
$(".dock nav")
  .querySelectorAll("button")
  .forEach(
    (b) =>
      (b.onclick = () => {
        tab = b.dataset.tab;
        cancel();
        $(".dock nav")
          .querySelectorAll("button")
          .forEach((t) => t.classList.toggle("active", t === b));
        renderCards();
      }),
  );
let selectedBuilding = null;
let movingBuilding = null;
function hasBuildingSpace(key, x, z, ignoreBuilding = null) {
  if (cityBuildingAt(x, z, key === "airfield" ? 9 : 3)) return false;
  return buildings.every((building) => {
    if (building === ignoreBuilding) return true;
    const clearance = key === "airfield" || building.type === "airfield" ? 17 : 7;
    return Math.hypot(building.x - x, building.z - z) >= clearance;
  });
}
// 跑道沿建築座標 +4 X、-1 Z，寬 5.4、長 24；原點在陸地並不代表跑道可用。
function airfieldRunwayFits(x, z, island = cityIsland({ x, z })) {
  if (!island) return false;
  const corners = [[1.3, -13], [6.7, -13], [6.7, 11], [1.3, 11]].map(([dx, dz]) =>
    ({ x: x + dx, z: z + dz }));
  // 新世界海岸線可能凹陷，除了角落之外也要檢查跑道長邊不會越過岸線。
  if (worldCampaign) return corners.every((point, index) =>
    worldLandClear(island, point, corners[(index + 1) % corners.length]));
  // 舊群島的實際海岸受島形起伏影響，不能用 cityIsland 的粗略橢圓。
  // 直接抽樣同一島的實際輪廓；不認列浮橋或鄰近島嶼。
  for (let i = 0; i <= 6; i++) for (let j = 0; j <= 24; j++) {
    const px = x + 1.3 + i * 0.9, pz = z - 13 + j;
    if (px <= island.minX || px >= island.maxX || pz <= island.minZ || pz >= island.maxZ) return false;
    const nx = (px - island.x) * island.invRX, nz = (pz - island.z) * island.invRZ;
    const rf = islandRadiusFactor(island, Math.atan2(nz, nx));
    if (nx * nx + nz * nz >= rf * rf) return false;
  }
  return true;
}
function placementIssue(key, x, z, ignoreBuilding = null) {
  if (!ignoreBuilding && buildings.length >= 120) return "已達建築上限 120。";
  const controlledAnchors = [base, ...cities.filter((city) => city.owned && !city.uprising),
    ...resourceIslands.filter((isl) => isl.controller === "player" || isl.controller === "ally")];
  if (key === "subpen") {
    if (!controlledAnchors.some((anchor) => Math.hypot(x - anchor.x, z - anchor.z) < 68)) {
      return "岩洞潛艦基地必須建於基地、已佔領城市或受控小島周圍 68 格內的近岸位置。";
    }
  } else if (key !== "port" && (!land(x, z) ||
      !controlledAnchors.some((anchor) => Math.hypot(x - anchor.x, z - anchor.z) < 62 || withinDevelopmentPad(anchor, x, z)))) {
    return worldCampaign ? "請選擇己方陸地、已佔領城市的開發用地或受控小島。"
      : "請選擇基地、已佔領城市或受控小島周圍 62 格內的陸地。";
  }
  if (key === "airfield") {
    const island = cityIsland({ x, z });
    if (!island || !controlledAnchors.some((anchor) => cityIsland(anchor) === island &&
          (Math.hypot(x - anchor.x, z - anchor.z) < 62 || withinDevelopmentPad(anchor, x, z))) ||
        !airfieldRunwayFits(x, z, island)) return "空軍基地的整條跑道須位於同一片己方可建陸地。";
  }
  if (!hasBuildingSpace(key, x, z, ignoreBuilding)) return "此處已有建築，請選擇其他空地。";
  return !ignoreBuilding && money < buildSpecs[key].cost ? "資金不足。" : "";
}
function resolvePortAnchor(point) {
  const anchors = [
    ...resourceIslands.filter((isl) => isl.controller === "player" || isl.controller === "ally"),
    ...cities.filter((c) => c.owned && !c.uprising),
    base,
  ];
  let best = null, bestD = 72;
  for (const a of anchors) {
    const d = Math.hypot(point.x - a.x, point.z - a.z);
    if (d < bestD) { bestD = d; best = a; }
  }
  return best ?? (cities[selected]?.owned ? cities[selected] : base);
}
function previewBuild(point) {
  if (placement === "port") {
    const berth = freeSpot("port", resolvePortAnchor(point));
    if (!berth) {
      ghost.visible = false;
      $("#dockhint").textContent = "這座島已有港口，或沒有空的泊位。";
      return $("#dockhint").textContent;
    }
    point.set(berth.x, 0, berth.z);
  }
  ghost.visible = true;
  ghost.position.set(point.x, 0.02, point.z);
  const issue = placementIssue(placement, point.x, point.z);
  ghostMaterial.color.set(issue ? "#ff806f" : "#a5ef99");
  $("#dockhint").textContent = issue || "可建造 · 點選確認";
  return issue;
}
function buildAt(point) {
  if (campaignDefeated()) return showDefeat();
  if (placement === "port") {
    const berth = freeSpot("port", resolvePortAnchor(point));
    if (!berth) return notify("這座島已有港口，或沒有空的泊位。");
    point.set(berth.x, 0, berth.z);
  }
  const { x, z } = point;
  const issue = placementIssue(placement, x, z);
  if (issue) return notify(issue);
  const spec = buildSpecs[placement];
  money -= spec.cost;
  addBuilding(placement, x, z);
  const chainBuild = (keys.has("ShiftLeft") || keys.has("ShiftRight")) && money >= spec.cost && placement !== "port";
  if (chainBuild) {
    notify(`${spec.name}建造完成（按住 Shift 可連續放置，右鍵或 Esc 結束）。`);
  } else {
    notify(`${spec.name}建造完成。`);
    cancel();
  }
  updateUI();
}
function cityBuildingAt(x, z, clearance = 0) {
  const gx = Math.floor(x / cityGridCellSize);
  const gz = Math.floor(z / cityGridCellSize);
  const bucket = citySpatialGrid.get((gx + 512) * 1024 + (gz + 512));
  if (!bucket) return false;
  for (let i = 0; i < bucket.length; i++) {
    const city = bucket[i];
    const localX = x - city.x;
    const localZ = z - city.z;
    if (Math.abs(localX) > city.districtHalfWidth + clearance ||
        Math.abs(localZ) > city.districtHalfDepth + clearance) continue;
    const lots = city.buildingLots;
    for (let j = 0; j < lots.length; j++) {
      const lot = lots[j];
      if (Math.abs(localX - lot.x) < lot.halfWidth + clearance &&
          Math.abs(localZ - lot.z) < lot.halfDepth + clearance) return true;
    }
  }
  return false;
}

function portIsland(port) {
  if (port.x === fleetHarbor.x && port.z === fleetHarbor.z) return cityIsland(base);
  const distance = (island) => worldCampaign ? coastDistance(island, port) : Math.abs(Math.hypot((port.x - island.x) / island.radiusX,
    (port.z - island.z) / island.radiusZ) - 1) * Math.min(island.radiusX, island.radiusZ);
  return islands.reduce((nearest, island) => distance(island) < distance(nearest) ? island : nearest);
}
function freeSpot(key, anchor = cities[selected].owned ? cities[selected] : base) {
  if (key === "port") {
    const island = cityIsland(anchor);
    const maxPortsOnIsland = cities.some((c) => c.owned && (c.fortressTier ?? 1) >= 2 && cityIsland(c) === island) ? 2 : 1;
    if (!island || buildings.filter((building) => building.type === "port" &&
        portIsland(building) === island).length >= maxPortsOnIsland) return null;
    if (island === cityIsland(base) && hasBuildingSpace(key, fleetHarbor.x, fleetHarbor.z)) return fleetHarbor;
    if (worldCampaign) {
      const berth = anchor.navalPosition ?? anchor.landingPosition ?? worldBerth(islands, island, anchor);
      if (berth && hasBuildingSpace(key, berth.x, berth.z)) return berth;
    }
    return seaWaypoints.filter((point) => portIsland(point) === island &&
      hasBuildingSpace(key, point.x, point.z)).reduce((nearest, point) =>
      !nearest || Math.hypot(point.x - anchor.x, point.z - anchor.z) <
      Math.hypot(nearest.x - anchor.x, nearest.z - anchor.z) ? point : nearest, null);
  }
  for (let radius = 10; radius < 52; radius += 8)
    for (let a = 0; a < Math.PI * 2; a += 0.65) {
      const x = anchor.x + Math.cos(a) * radius,
        z = anchor.z + Math.sin(a) * radius;
      if (land(x, z) && hasBuildingSpace(key, x, z) &&
          (key !== "airfield" || !placementIssue(key, x, z)))
        return { x, z };
    }
  return null;
}
function quickBuild(key) {
  const p = freeSpot(key),
    cost = buildSpecs[key].cost;
  if (!p) return notify(key === "port"
    ? "這座島已有港口，或沒有空的泊位。"
    : "此區域沒有足夠空間，請選擇另一座已佔領城市。");
  if (buildings.length >= 120)
    return notify("建築上限 120，保留效能空間供實際部隊交戰。");
  if (money < cost) return notify("資金不足，稍候即可繼續。");
  money -= cost;
  addBuilding(key, p.x, p.z);
  notify(buildSpecs[key].name + "已自動配置完成。");
  renderCards();
  updateUI();
}
const toolsbar = document.createElement("div");
toolsbar.className = "quicktools";
toolsbar.innerHTML =
  '<button id="quickarmy">組建先遣隊 $650</button><button id="upgrade">總部升級 $250</button><button id="autobuild">自動配置：關</button><select id="unitfilter" aria-label="兵種分類"><option value="all">全部兵種</option><option value="land">陸軍</option><option value="air">空軍</option><option value="sea">海軍</option><option value="support">後勤與偵查</option></select>';
$(".dock-top").after(toolsbar);
$("#unitfilter").onchange = (e) => {
  unitFilter = e.target.value;
  tab = "units";
  $(".dock nav")
    .querySelectorAll("button")
    .forEach((b) => b.classList.toggle("active", b.dataset.tab === "units"));
  renderCards();
};
$("#autobuild").onclick = () => {
  autoBuild = !autoBuild;
  $("#autobuild").textContent = "自動配置：" + (autoBuild ? "開" : "關");
  cancel();
};
$("#quickarmy").onclick = () => {
  if (campaignDefeated()) return showDefeat();
  queueTraining(["tank", "tank", "apc", "truck"], 650);
};
function applyUpgrade(charge = true) {
  if (charge && campaignDefeated()) return showDefeat();
  if (upgradeLevel >= 3) return notify("已完成全部 3 階升級。");
  const cost = 250 + upgradeLevel * 150;
  if (charge && money < cost) return notify("升級需要 " + cost + " 資金。");
  if (charge) money -= cost;
  upgradeLevel++;
  for (const spec of Object.values(specs)) {
    spec.damage *= 1.14;
    spec.hp = Math.round(spec.hp * 1.1);
  }
  for (const u of units)
    if (!u.enemy) {
      u.max = Math.round(u.max * 1.1);
      u.hp = Math.min(u.max, u.hp + u.max * 0.1);
    }
  $("#upgrade").textContent =
    upgradeLevel === 3
      ? "全軍已滿級"
      : "總部升級 $" + (250 + upgradeLevel * 150);
  if (charge) {
    notify("總部升至 " + upgradeLevel + " 階：訓練加速、兵力上限 +4、火力 +14%、耐久 +10%。");
    updateUI();
  }
}
$("#upgrade").onclick = () => applyUpgrade();
const recruitButton = document.createElement("button");
recruitButton.id = "recruit";
recruitButton.textContent = "招募 6 人 $120";
toolsbar.append(recruitButton);
const trainInfantry = document.createElement("button");
trainInfantry.textContent = "訓練步兵 $90";
toolsbar.append(trainInfantry);
let latestDeployedInfantry = null;
const locateInfantry = document.createElement("button");
locateInfantry.textContent = "定位新兵";
locateInfantry.hidden = true;
toolsbar.append(locateInfantry);
locateInfantry.onclick = () => {
  const unit = latestDeployedInfantry;
  if (!unit || unit.dead) return;
  focus.set(unit.x, 0, unit.z);
  zoom = 48;
  cameraUpdate();
  inspected = unit;
  unitPanel.hidden = false;
};
trainInfantry.onclick = () => {
  if (campaignDefeated()) return showDefeat();
  if (!hasOperationalFacility("camp"))
    return notify("請先建造或佔領訓練營，或按「建營並招募」。");
  if (!hasPoweredFacility("camp")) return notify("訓練營因供電不足暫時停機，請先建造或佔領燃氣發電站。");
  queueTraining(["infantry"], specs.infantry.cost, "camp");
};
recruitButton.onclick = () => {
  if (campaignDefeated()) return showDefeat();
  const hasCamp = hasRecruitmentCamp();
  if (recruitTimer > 0) {
    if (!hasCamp) {
      quickBuild("camp");
      save();
      return;
    }
    if (!hasPoweredFacility("camp")) return notify("招募進度已保留，訓練營恢復供電後會自動繼續。");
    return notify(paused ? "招募進度已保留，繼續遊戲後恢復倒數。" : "招募仍在進行。");
  }
  if (recruits > 54) return notify("預備役已接近上限。");
  const cost = 120 + (hasCamp ? 0 : buildSpecs.camp.cost);
  if (money < cost) return notify(`需要 ${cost} 資金才可開始招募。`);
  const balance = powerBalance();
  if (balance.used + (hasCamp ? 0 : 5) > balance.available)
    return notify("供電不足，請先建造燃氣發電站。");
  if (!hasCamp) {
    quickBuild("camp");
    if (!hasRecruitmentCamp()) return;
  }
  startRecruitment();
  notify(paused ? "招募已排入。恢復遊戲後開始計時。" : "已開始招募，18 秒後有 6 人加入預備役。");
  updateUI();
  save();
};
function startRecruitment() {
  money -= 120;
  recruitTimer = 18;
}
const toolbarStyle = document.createElement("style");
toolbarStyle.textContent =
  ".quicktools{display:flex;gap:8px;padding:8px 18px 0;align-items:center}.quicktools button,.quicktools select{font:inherit;font-size:11px;padding:6px 10px;background:#24352f;color:#dce7c9;border:1px solid #ffffff24}.quicktools select{margin-left:auto}.quicktools #quickarmy{color:#d9ee91}#toast{bottom:308px}#unitpanel{bottom:315px!important}.dock-top #dockhint{font-size:11px}.target{max-height:calc(100vh - 480px)}@media(max-width:560px){.quicktools{gap:5px;padding:6px 8px 0;flex-wrap:wrap}.quicktools button,.quicktools select{font-size:11px;padding:6px}.quicktools select{max-width:105px}#toast{bottom:285px}.target{max-height:calc(100vh - 405px)}#unitpanel{bottom:287px!important}}";
document.head.append(toolbarStyle);
const extra = document.createElement("div");
extra.className = "tactics";
extra.innerHTML =
  '<button id="scout">偵查 $100</button><button id="suppress">壓制工事</button><button id="retreat">全軍撤退</button><button id="retreatfront" hidden>撤回本戰線</button><button id="recallguard" hidden>召回本城駐軍</button><button id="stabilizecity" hidden>安定城市 $180</button>';
$(".target").append(extra);
const squadSize = document.createElement("select");
squadSize.id = "squad-size";
squadSize.setAttribute("aria-label", "每次派遣上限");
squadSize.innerHTML = '<option value="3">派遣最多 3 支</option><option value="4" selected>派遣最多 4 支</option><option value="6">派遣最多 6 支</option>';
extra.prepend(squadSize);
function openAlliedWarInvite(allyIndex, preferredJoint = null) {
  const ally = cities[allyIndex];
  if (!activePlayerAlly(ally)) return notify("必須先與這座城市結盟，並且未在撤離期，才能邀請參戰。");
  const targets = cities.map((city, index) => ({ city, index })).filter(({ city }) =>
    !city.owned && !playerAllied(city) && city.sharedBy == null);
  if (!targets.length) return notify("目前沒有可邀請盟軍進攻的目標。");
  const dialog = document.createElement("dialog");
  dialog.className = "allied-war-dialog";
  dialog.innerHTML = '<h2>邀請聯盟參戰</h2><p>邀請會送達所有盟城，各城自行決定是否出兵。</p><label>目標城鎮 <select aria-label="盟軍進攻目標"></select></label><div class="ally-actions"><button data-join>邀請助攻</button><button class="primary" data-joint>提議共同佔領</button></div><form method="dialog"><button>取消</button></form>';
  const select = dialog.querySelector("select");
  const pick = document.createElement("option");
  pick.value = "";
  pick.textContent = "請選擇目標城市";
  select.append(pick);
  select.value = "";
  const heading = dialog.querySelector("h2");
  if (preferredJoint != null) setText(heading, preferredJoint ? "選擇共同佔領目標" : "選擇盟軍助攻目標");
  for (const { city, index } of targets) {
    const option = document.createElement("option");
    option.value = String(index);
    const aLbl = allianceLabel(city);
    option.textContent = aLbl ? `${city.name} · ${aLbl}` : `${city.name} · 獨立城邦`;
    select.append(option);
  }
  const wasPaused = paused;
  paused = true;
  document.body.append(dialog);
  dialog.addEventListener("close", () => {
    paused = wasPaused;
    dialog.remove();
  }, { once: true });
  const actions = [];
  for (const [selector, joint] of [["[data-join]", false], ["[data-joint]", true]]) {
    const action = dialog.querySelector(selector);
    action.hidden = preferredJoint != null && preferredJoint !== joint;
    action.disabled = true;
    actions.push(action);
    action.onclick = () => {
      const target = Number(select.value);
      const destination = cities[target];
      if (!select.value || !destination || destination.owned || playerAllied(destination) || destination.sharedBy != null)
        return notify("請選擇仍可進攻的敵方城市。");
      dialog.close();
      const allies = cities.map((city, index) => ({ city, index }))
        .filter(({ city }) => activePlayerAlly(city))
        .sort((a, b) => ((a.city.x - destination.x) ** 2 + (a.city.z - destination.z) ** 2) -
          ((b.city.x - destination.x) ** 2 + (b.city.z - destination.z) ** 2));
      const replies = allies.map(({ city, index }) => {
        const count = dispatchAlliedWar(index, target, joint);
        if (count) return `${city.name}派出 ${count} 支`;
        return `${city.name}${alliedAttackSlots(target) ? "婉拒" : "留守（援軍已滿）"}`;
      });
      notify(`參戰回覆：${replies.join("、")}。`);
      updateUI();
      save();
    };
  }
  select.onchange = () => { for (const action of actions) action.disabled = !select.value; };
  dialog.showModal();
}
function alliedAttackSlots(targetIndex) {
  const committed = units.filter((unit) => unit.allyTroop && !unit.dead && unit.mode !== "allyReturn" &&
    (unit.target === targetIndex || unit.resumeTarget === targetIndex)).length;
  return Math.max(0, 20 - committed);
}
const playerAlliedWarFronts = new Map();
let nextPlayerAllyReinforce = 0;
function updatePlayerAlliedReinforcements() {
  if (resetting || time < nextPlayerAllyReinforce || !playerAlliedWarFronts.size) return;
  nextPlayerAllyReinforce = time + 12;
  for (const [targetIndex, entry] of playerAlliedWarFronts) {
    const target = cities[targetIndex];
    if (!target || target.owned || playerAllied(target)) {
      playerAlliedWarFronts.delete(targetIndex);
      continue;
    }
    const stillFighting = attackOrders.has(targetIndex) || units.some((u) => !u.dead && !u.disabled &&
      !u.enemy && u.target === targetIndex && ["attack", "suppress"].includes(u.mode));
    if (!stillFighting) {
      playerAlliedWarFronts.delete(targetIndex);
      continue;
    }
    for (const allyIndex of entry.allies) {
      const ally = cities[allyIndex];
      if (!activePlayerAlly(ally) || ally.stock < 40) continue;
      const onFront = units.filter((u) => u.allyTroop && !u.dead && !u.disabled &&
        u.allyHome === allyIndex && u.target === targetIndex).length;
      if (onFront >= 8) continue;
      if (ally.reserveRoster?.length) {
        for (let r = 0; r < 3 && ally.reserveRoster.length; r++) {
          const e = ally.reserveRoster.shift();
          const [rType, rHp, rAmmo] = Array.isArray(e) ? e : [e];
          if (!specs[rType] || specs[rType].damage <= 0) continue;
          const u = addUnit(rType, true, ally.x + (rand() - 0.5) * 10, ally.z + (rand() - 0.5) * 10, true);
          if (u) {
            Object.assign(u, { mode: "guard", guardCity: allyIndex, reserveCity: allyIndex });
            if (rHp != null) u.hp = Math.min(u.max, rHp);
            if (rAmmo != null) u.ammo = Math.min(specs[rType].ammo, rAmmo);
          }
        }
      }
      dispatchAlliedWar(allyIndex, targetIndex, entry.jointOccupation, true);
    }
  }
}
function dispatchAlliedWar(allyIndex, targetIndex, jointOccupation, isFollowUp = false) {
  const ally = cities[allyIndex], target = cities[targetIndex];
  if (!activePlayerAlly(ally) || !target || target.owned || playerAllied(target) || target.sharedBy != null)
    return 0;
  const guards = rivalGuards(allyIndex);
  const ready = guards.filter((unit) => unit.ammo >= 1 && unit.hp > unit.max * 0.35 &&
    specs[unit.type].damage > 0 && (specs[unit.type].domain === "air" || cityIsland(unit) === cityIsland(target)));
  const attackers = ready.filter((unit) => !specs[unit.type].antiAir);
  const support = ready.filter((unit) => specs[unit.type].antiAir);
  const homeThreatened = needsAlliedSupport(allyIndex) || [...rivalMissions.values()].some((mission) =>
    mission.target === allyIndex && mission.phase === "attack");
  const alreadyEngaged = !isFollowUp && units.some((unit) => unit.allyTroop && !unit.dead &&
    unit.allyHome === allyIndex && unit.target === targetIndex);
  if (homeThreatened || alreadyEngaged || ally.stock < 40 || !attackers.length) return 0;
  const keepAtHome = Math.max(1, Math.ceil(guards.length * 0.3));
  const targetDefenders = rivalGuards(targetIndex).length;
  const playerForce = units.filter((unit) => !unit.enemy && !unit.allyTroop && !unit.dead &&
    unit.target === targetIndex && ["attack", "suppress"].includes(unit.mode)).length;
  const requested = Math.max(5, Math.min(14, 5 + Math.floor(Math.max(targetDefenders, playerForce) / 2)));
  const squad = [...attackers, ...support]
    .slice(0, Math.min(requested, guards.length - keepAtHome, alliedAttackSlots(targetIndex)));
  if (!squad.length) return 0;
  for (const unit of squad) {
    scene.remove(unit.mesh);
    unit.enemy = false;
    unit.mesh = createMilitaryModel(unit.type, 0);
    unit.mesh.position.set(unit.x, specs[unit.type].domain === "air" ? 10 : 0.25, unit.z);
    scene.add(unit.mesh);
    Object.assign(unit, { allyTroop: true, allyHome: allyIndex, jointOccupation: jointOccupation && specs[unit.type].domain === "land",
      mode: "attack", target: targetIndex, rally: false, formation: null });
  }
  if (squad.length) {
    let front = playerAlliedWarFronts.get(targetIndex);
    if (!front) {
      front = { allies: new Set(), jointOccupation: !!jointOccupation };
      playerAlliedWarFronts.set(targetIndex, front);
    }
    front.allies.add(allyIndex);
  }
  return squad.length;
}
function returnAlliedTroop(unit) {
  const home = cities[unit.allyHome];
  if (!home || home.owned) {
    Object.assign(unit, { allyTroop: false, allyHome: undefined, jointOccupation: false,
      mode: "idle", target: null, guardCity: undefined });
    return;
  }
  Object.assign(unit, { mode: "allyReturn", target: null, guardCity: unit.allyHome,
    jointOccupation: false, rally: false, formation: null });
}
function restoreAlliedTroop(unit, home) {
  scene.remove(unit.mesh);
  unit.enemy = true;
  unit.allyTroop = false;
  unit.allyHome = undefined;
  unit.jointOccupation = false;
  unit.mesh = createMilitaryModel(unit.type, home.x > 130 ? 2 : home.x > 0 ? 3 : 1);
  const domain = specs[unit.type].domain;
  unit.mesh.position.set(unit.x, domain === "air" ? 10 : domain === "sea" ? -0.6 : 0.25, unit.z);
  scene.add(unit.mesh);
  Object.assign(unit, { mode: "guard", target: null, guardCity: home.index, formation: null });
}
function addCityFacility(city, fType, restoredSlot = null, aiSite = null) {
  const restoring = Number.isInteger(restoredSlot);
  if (!city || !buildSpecs[fType] || (city.facilities?.length ?? 0) >= (restoring ? 11 : 8)) return false;
  const remoteCamp = fType === "camp" && aiSite && isRemoteCampSite(city,aiSite);
  if (!restoring && city.facilities.some(f => f.type === fType &&
      (remoteCamp ? isOpenLandCamp(city,f) && isRemoteCampSite(city,f) : f.hp > 0))) return false;
  const slotIdx = restoring ? restoredSlot : city.facilities.length;
  const angle = (slotIdx / 8) * Math.PI * 2 + 0.4;
  const radius = 11 + (slotIdx >= 4 ? 5 : 0);
  const off = aiSite ? { x: aiSite.x - city.x, z: aiSite.z - city.z } :
    { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius };
  // 城市已經有跑道；新航空工位是獨立的維修／組裝機庫而非第二條裝飾跑道。
  const fMesh = buildingModel(fType === "airfield" && aiSite ? "factory" : fType);
  fMesh.scale.setScalar(fType === "airfield" && !aiSite ? 0.44 : 0.68);
  fMesh.position.set(off.x, 0.2, off.z);
  fMesh.visible = !!(city.owned || city.scouted);
  city.mesh.add(fMesh);
  city.facilities.push({
    type: fType,
    cityIndex: city.index,
    x: city.x + off.x,
    z: city.z + off.z,
    aiSite: aiSite ? { x: aiSite.x, z: aiSite.z } : undefined,
    hp: 500,
    max: 500,
    ammo: aiSite ? 0 : 40,
    cooldown: 0,
    mesh: fMesh,
  });
  operationalFacilityKey = "";
  cityFacilityRevision++;
  return true;
}
function declinePlayerAllianceOffer(index) {
  if (campaignDefeated()) return showDefeat();
  if (allianceOffer == null || allianceOffer !== index || !cities[index]) return false;
  allianceOffer = null;
  nextPlayerOffer = time + 120;
  notify(`已婉拒 ${cities[index].name} 的結盟邀請。`);
  updateUI();
  save();
  return true;
}
function setCityAutonomy(city) {
  if (campaignDefeated() || !city.owned || city.abandoned || city.uprising || city.elevatedAlly) return;
  const index = city.index;
  city.autonomous = !city.autonomous;
  if (city.autonomous) {
    startPrestigeGovernance(city);
    city.stability = Math.max(70, city.stability ?? 70);
    city.abandoned = false;
    city.outpost = false;
    replenishAutonomousGarrison(index);
    for (const unit of units) if (!unit.enemy && unit.target === index &&
        ["attack", "suppress"].includes(unit.mode)) recallUnit(unit);
  } else {
    releaseAutonomousGarrison(city);
  }
  updateCityProductionGovernment(city);
  updateUI();
  save();
  notify(`${city.name}已${city.autonomous ? "轉為自治城市（高穩定、自動民兵協防、稅收 80%）" : "降格為一般佔領城市"}。`);
}
function setCityOutpost(city) {
  if (campaignDefeated() || !city.owned || city.uprising || city.outpost || city.elevatedAlly) return;
  if (money < 300) return notify("設立軍事據點需要 $300。");
  money -= 300;
  if (city.autonomous) {
    releaseAutonomousGarrison(city);
    city.autonomous = false;
    updateCityProductionGovernment(city);
  }
  city.abandoned = false;
  city.outpost = true;
  city.stability = Math.min(100, (city.stability ?? 70) + 20);
  updateUI();
  save();
  notify(`${city.name}已設為軍事據點（可前線回防、跨海跳板與本地徵兵，維持全額稅收）。`);
}
const cityActions = {
  upgradecity: ["擴建強城 Lv.2 $700", () => {
    const city = cities[selected];
    if (!city.owned || city.uprising || city.abandoned) return;
    const tier = city.fortressTier ?? 1;
    if (tier >= 3) return notify(`${city.name} 已達最高等級「島嶼要塞都城 Lv.3」。`);
    const cost = tier === 1 ? 700 : 1400;
    if (money < cost) return notify(`擴建 ${city.name} 至 Lv.${tier + 1} 需要 $${cost}。`);
    money -= cost;
    city.fortressTier = tier + 1;
    const baseMax = city.baseMax ?? (city.baseMax = city.max);
    city.max = Math.round(baseMax * (city.fortressTier === 3 ? 1.8 : 1.4));
    city.hp = city.max;
    city.fort = Math.min(200, (city.fort ?? 0) + (city.fortressTier === 3 ? 80 : 40));
    city.defMesh.visible = true;
    syncCityUpgradeVisuals(city);
    city.stability = Math.min(100, (city.stability ?? 70) + (city.fortressTier === 3 ? 30 : 15));
    const desired = city.fortressTier === 2
      ? ["factory", "airfield", "port", "arms"]
      : ["airfield", "port", "missile", "repair", "factory"];
    let builtCount = 0;
    const limit = city.fortressTier === 3 ? 2 : 1;
    for (const fType of desired) {
      if (builtCount >= limit) break;
      if (addCityFacility(city, fType)) builtCount++;
    }
    const title = city.fortressTier === 3 ? "島嶼要塞都城 Lv.3" : "區域軍事重鎮 Lv.2";
    logBattle(`強城擴建：${city.name} 升級為「${title}」（稅收與人口上限提升，並新增 ${builtCount} 座海陸空基地設施）！`, "resource", city);
    notify(`${city.name} 已升級為 ${title}！`);
  }],
  autonomous: ["升格自治城市", () => {
    const index = selected;
    const city = cities[index];
    if (!city.owned || city.abandoned || city.uprising) return;
    if (city.elevatedAlly) {
      proposeDemoteElevatedCity(index);
      return;
    }
    if (!city.autonomous && city.outpost) {
      return confirmInGame("改設自治城市",
        `${city.name} 的軍事據點會撤除，停止本地徵兵，稅收由 100% 降為 80%（未計其他加成與分成）。`,
        "確認改設", () => setCityAutonomy(city));
    }
    setCityAutonomy(city);
  }],
  outpost: ["設立軍事據點 $300", () => {
    if (selectedResourceIsland) {
      const isl = selectedResourceIsland;
      if (isl.controller !== "player") return notify("須先控制此資源島才能設立據點。");
      if (isl.outpost) {
        isl.outpost = false;
        updateSmallIslandLabel(isl);
        updateTarget();
        save();
        notify(`${isl.name} 軍事據點已撤除。`);
        return;
      }
      if (money < 300) return notify("設立軍事據點需要 $300。");
      money -= 300;
      isl.outpost = true;
      updateSmallIslandLabel(isl);
      updateTarget();
      save();
      notify(`${isl.name} 已設為海上軍事據點（可前線回防、跨海跳板與本地徵兵，人口上限 +2）。`);
      return;
    }
    const city = cities[selected];
    if (!city.owned || city.uprising) return;
    if (city.outpost) {
      city.outpost = false;
      notify(`${city.name}軍事據點已撤除。`);
      return;
    }
    if (city.elevatedAlly) return notify("升格獨立盟城須先經降格表決，不能直接改設據點。");
    if (money < 300) return notify("設立軍事據點需要 $300。");
    if (city.autonomous) {
      return confirmInGame("改設軍事據點",
        `花 $300 將 ${city.name} 改設為軍事據點。自治權和自動民兵協防將取消，稅收由 80% 改為 100%（未計其他加成與分成）。`,
        "確認改設", () => setCityOutpost(city));
    }
    setCityOutpost(city);
  }],
  localrecruits: ["調用本地兵員", () => {
    const isl = selectedResourceIsland;
    const subject = isl ?? cities[selected];
    const rule = localRecruitmentRule(subject, !!isl);
    if (rule.reason) return notify(`不能調用${subject.name}的兵員：${rule.reason}。`);
    recruits += rule.count;
    subject.outpostRecruitAt = time + 90;
    notify(`${subject.name}提供 ${rule.count} 名預備役，可用於部隊訓練。此據點冷卻 90 秒。`);
  }],
  inviteally: ["申請結盟", () => requestPlayerAlliance(cities[selected])],
  elevateally: ["升格附屬獨立城市", () => {
    const c = cities[selected];
    if (!c) return;
    if (isDemotableAllianceCity(c, playerAlliance, "player")) proposeDemoteElevatedCity(selected);
    else if (c.owned && c.autonomous && !c.uprising && !c.abandoned)
      confirmInGame("升格附屬獨立城市",
        `${c.name} 將改由自己的政府與守軍管理，和一般正式盟城一樣，不再按直轄自治城收稅。`,
        "確認升格", () => elevateAutonomousCity(c.index));
  }],
  renamecity: ["重新命名城市", () => openAllianceVoteDialog("rename-city")],
  invitewar: ["邀請聯盟參戰", () => openAlliedWarInvite(selected)],
  leavealliance: ["退出聯盟", () => beginPlayerAllianceExit()],
  allianceoffer: ["接受結盟邀請", () => acceptPlayerAllianceOffer(selected)],
  rejectalliance: ["拒絕結盟邀請", () => declinePlayerAllianceOffer(selected)],
};
for (const [id, [label, action]] of Object.entries(cityActions)) {
  const button = document.createElement("button");
  button.id = id;
  button.textContent = label;
  button.onclick = () => {
    if (campaignDefeated()) return showDefeat();
    action();
    updateUI();
    save();
  };
  extra.append(button);
  if (id === "inviteally") {
    const explanation = document.createElement("p");
    explanation.id = "alliance-application-reason";
    explanation.hidden = true;
    button.setAttribute("aria-describedby", explanation.id);
    extra.append(explanation);
  }
}
const abandonButton = document.createElement("button");
abandonButton.id = "abandoncity";
abandonButton.textContent = "撤出駐軍";
extra.append(abandonButton);
abandonButton.onclick = () => {
  const city = cities[selected];
  if (campaignDefeated() || !city?.owned) return;
  confirmInGame("撤出駐軍", `從 ${city.name} 撤出駐軍後，城市仍屬我方，但穩定度會持續下降。`,
    "確認撤軍", () => abandonCityGarrison(city));
};
function abandonCityGarrison(city) {
  if (campaignDefeated() || !city.owned) return;
  const index = city.index;
  if (city.autonomous) {
    releaseAutonomousGarrison(city);
    city.autonomous = false;
    if (city.cityTraining) city.cityTraining.owner = cityTrainingOwner(city);
  }
  city.abandoned = true;
  city.sharedBy = undefined;
  attackOrders.delete(index);
  for (const unit of units) {
    if (unit.enemy || unit.dead) continue;
    if (unit.ferryDestination === index && unit.ferryStage !== "pickup") recallFerry(unit);
    if (unit.resumeTarget === index) unit.resumeTarget = null;
    if (unit.guardCity === index) {
      unit.guardCity = undefined;
      if (!unit.disabled && (unit.mode === "guard" || unit.mode === "redeploy")) {
        unit.excludedGarrisonCity = index;
        sendToOwnedCity(unit);
        unit.excludedGarrisonCity = undefined;
      }
    } else if (unit.target === index && !unit.disabled) {
      if (specs[unit.type].domain === "sea") recallUnit(unit);
      else {
        unit.excludedGarrisonCity = index;
        sendToOwnedCity(unit);
        unit.excludedGarrisonCity = undefined;
      }
    }
  }
  notify(`${city.name}已撤出駐軍；城市仍屬我方，穩定度會繼續變化。`);
  updateUI();
  save();
}
$("#stabilizecity").onclick = () => {
  const city = cities[selected];
  if (!city.owned || city.uprising || !Number.isFinite(city.stability)) return;
  if (city.stability >= 100) return notify("城市目前已穩定。");
  if (money < 180) return notify("安定城市需要 $180。");
  money -= 180;
  city.stability = Math.min(100, city.stability + 35);
  updateUI();
  save();
  notify(`${city.name}已獲得民生整備，穩定度提升。`);
};
const extraStyle = document.createElement("style");
extraStyle.textContent =
  ".tactics{display:flex;gap:5px;flex-wrap:wrap;margin-top:13px}.tactics button{flex:1;padding:6px 3px;font-size:11px;white-space:nowrap}.target{max-height:calc(100vh - 440px);overflow:auto;scrollbar-width:thin;scrollbar-color:#758b73 #142326}@media(max-height:850px){.target{top:145px;max-height:calc(100vh - 420px)}.target p{margin-bottom:10px}.target h2{margin-top:10px}.target .primary{margin-top:12px}.target small{margin-top:8px}}@media(max-width:560px){.target{top:119px;max-height:calc(100vh - 365px)}.tactics{margin-top:9px}.tactics button{font-size:11px}.target-stat{font-size:11px}.mission{pointer-events:none}.mission button{pointer-events:auto}}:is(.allied-war-dialog,.allied-reserve-dialog){max-width:min(92vw,520px);background:#193035;color:#e5ecd3;border:1px solid #bfd69380;border-radius:14px;padding:24px;font:14px sans-serif}:is(.allied-war-dialog,.allied-reserve-dialog)::backdrop{background:#07110ed9}:is(.allied-war-dialog,.allied-reserve-dialog) p{line-height:1.7;color:#c7d6cd}:is(.allied-war-dialog,.allied-reserve-dialog) label{display:grid;gap:8px}:is(.allied-war-dialog,.allied-reserve-dialog) select{padding:10px;background:#24352f;color:#e5ecd3;border:1px solid #ffffff36}:is(.allied-war-dialog,.allied-reserve-dialog) .ally-actions{display:grid;gap:8px;margin:18px 0}:is(.allied-war-dialog,.allied-reserve-dialog) button{padding:10px;background:#24352f;color:#e5ecd3;border:1px solid #ffffff24;border-radius:8px}:is(.allied-war-dialog,.allied-reserve-dialog) form{text-align:right}:is(.allied-war-dialog,.allied-reserve-dialog) .primary{background:#d9ee91;color:#1a2c26}";
document.head.append(extraStyle);
$("#scout").onclick = () => {
  if (campaignDefeated()) return showDefeat();
  const c = cities[selected];
  if (c.owned || c.scouted) return notify("此區域情報已掌握。");
  if (scoutTimers.some((mission) => mission.index === selected)) return;
  if (money < 100) return notify("偵查需要 100 資金。");
  money -= 100;
  scoutTimers.push({ index: selected, t: 4 });
  notify(`偵查小隊前往${c.name}，4 秒後回報。`);
  updateTarget();
  save();
};
function readyToFight(u) {
  return !u.enemy && !u.allyTroop && u.autonomousHome == null && !u.dead && !unitIncapacitated(u) && u.ammo >= 1 &&
    u.hp > u.max * 0.35 && specs[u.type].damage > 0;
}
function enemyRepairEligible(city, home, island) {
  return !!home && !home.owned && !city.owned && !city.uprising && !city.abandoned &&
    (city === home || citiesAllied(home, city)) && cityIsland(city) === island;
}
function enemyRepairFacility(unit, anchor = unit) {
  const home = cities[unit.guardCity];
  if (!home || home.owned) return null;
  const island = cityIsland(anchor);
  return cities.reduce((nearest, city) => {
    if (!enemyRepairEligible(city, home, island)) return nearest;
    const repair = city.facilities.find((facility) => facility.type === "repair" && facility.hp > 0);
    if (!repair) return nearest;
    return !nearest || Math.hypot(anchor.x - repair.x, anchor.z - repair.z) <
      Math.hypot(anchor.x - nearest.x, anchor.z - nearest.z) ? repair : nearest;
  }, null);
}
function towRepairDestination(truck, victim, inPlace = false) {
  const island = cityIsland(truck);
  if (!island) return null;
  const home = cities[truck.guardCity];
  const current = truck.towRepairRoute;
  const cityWorkshop = (f) => f.hp > 0 && f.type === "repair" &&
    enemyRepairEligible(cities[f.cityIndex] ?? {}, home, island) &&
    cities[f.cityIndex]?.facilities.includes(f);
  const playerWorkshop = (f) => f.hp > 0 &&
    (f.type === "hq" || f.type === "repair") && cityIsland(f) === island &&
    operationalBuildings().includes(f) && !uprisingFacilityRestricted(null, f);
  const playerFallback = !truck.enemy || (!victim.enemy && activePlayerAlly(home));
  if (!inPlace && current && (truck.enemy && cityWorkshop(current) || playerFallback && playerWorkshop(current))) return current;
  const eligible = [];
  if (truck.enemy && home) {
    for (const c of cities) if (enemyRepairEligible(c,home,island)) {
      for (const f of c.facilities) if (f.type === "repair" && f.hp > 0) eligible.push(f);
    }
  }
  if (playerFallback) {
    const workshops = operationalBuildings().filter(playerWorkshop);
    const allRepair = workshops.filter(f => f.type === "repair");
    const hq = workshops.find(f => f.type === "hq");
    eligible.sort((a,b) => Math.hypot(truck.x-a.x,truck.z-a.z) - Math.hypot(truck.x-b.x,truck.z-b.z));
    allRepair.sort((a,b) => Math.hypot(truck.x-a.x,truck.z-a.z) - Math.hypot(truck.x-b.x,truck.z-b.z));
    eligible.push(...allRepair,...(hq?[hq]:[]));
  } else eligible.sort((a,b) => Math.hypot(truck.x-a.x,truck.z-a.z) - Math.hypot(truck.x-b.x,truck.z-b.z));
  const destination = eligible.find(site => !truck.failedTowRepairSites?.has(site) &&
    (!inPlace || site.type === "repair" &&
      (site.x - victim.x) ** 2 + (site.z - victim.z) ** 2 < facilityBlockRadiusSquared) &&
    (Math.hypot(truck.x-site.x,truck.z-site.z) <= 5.5 ||
     !inPlace && landAvoidanceWaypoint(truck,site.x,site.z,null,site) !== truck)) ?? null;
  if (!inPlace) truck.towRepairRoute = destination;
  return destination;
}
function navalSupportRange(type) {
  return specs[type].aircraftRange ?? specs[type].range;
}
function canReachCityForOrder(unit, city, automatic) {
  const spec = specs[unit.type];
  if (spec.domain === "air") return true;
  if (spec.domain === "land") {
    const island = cityIsland(city);
    if (!island || cityIsland(unit) !== island) return false;
    if (!worldCampaign) return true;
    // 同一洲仍可能隔著海灣；只有既有陸路服務能找到入口才算陸路可達。
    return !groundTravelWaypoint(unit, island, city) || !unit.groundRoute.failed;
  }
  if (unit.type === "landing") return !automatic;
  return spec.damage > 0 && unit.type !== "troopship" && unit.type !== "supplyship" &&
    Math.hypot(city.navalPosition.x - city.x, city.navalPosition.z - city.z) <= navalSupportRange(unit.type);
}
function frontDispatchReadiness(city, mode = "attack", automatic = false) {
  const available = [], unavailable = { route: 0, supply: 0, lock: 0, support: 0 };
  for (const u of units) {
    if (u.enemy || u.dead || u.allyTroop || u.autonomousHome != null || u.guardCity != null ||
        u.ferry || u.ferryStage || !(u.mode === "idle" ||
          (u.mode === "reinforce" && u.resumeTarget === city.index) ||
          (["attack", "suppress"].includes(u.mode) && u.mode !== mode && u.target === city.index))) continue;
    if (u.allianceOrderLocked && u.target !== city.index) { unavailable.lock++; continue; }
    if (specs[u.type].damage <= 0) { unavailable.support++; continue; }
    if (!readyToFight(u)) { unavailable.supply++; continue; }
    if (!canReachCityForOrder(u, city, automatic)) { unavailable.route++; continue; }
    available.push(u);
  }
  const reasons = [
    unavailable.route && `${unavailable.route} 支無可用路線、需海運或不在艦砲射程`,
    unavailable.supply && `${unavailable.supply} 支待修或待補彈`,
    unavailable.lock && `${unavailable.lock} 支鎖定於別的戰線`,
    unavailable.support && `${unavailable.support} 支為後勤或運輸`,
    available.length && available.every((u) => specs[u.type].antiAir) ? "僅防空，需搭配對地部隊" : "",
  ].filter(Boolean);
  return { available, label: `此目標可直接派遣 ${available.length} 支${reasons.length ? `（${reasons.join("；")}）` : ""}` };
}
function selectedSquadSize() {
  const count = Number(squadSize.value);
  return [3, 4, 6].includes(count) ? count : 4;
}
function order(mode, target = selected, limit = selectedSquadSize(), automatic = false) {
  if (playerAllied(cities[target])) return false;
  if (campaignDefeated()) return false;
  const c = cities[target];
  if (c.owned || playerAllied(c)) return;
  const canReach = (u) => canReachCityForOrder(u, c, automatic);
  const available = frontDispatchReadiness(c, mode, automatic).available;
  const reinforcements = new Set();
  if (mode === "attack" && (available.length < limit ||
      available.every((unit) => specs[unit.type].antiAir))) {
    const threatened = new Set(units.filter((unit) => unit.enemy && !unit.dead &&
      unit.mode === "raid").map((unit) => unit.target));
    const spare = [];
    for (const [index, city] of cities.entries()) {
      if (!city.owned || city.uprising || threatened.has(index)) continue;
      const guards = units.filter((unit) => unit.guardCity === index &&
        unit.mode === "guard" && readyToFight(unit));
      // Keep a general-purpose defender when the city has one.
      const defender = guards.find((unit) => !specs[unit.type].antiAir) ?? guards[0];
      spare.push(...guards.filter((unit) => unit !== defender && !unit.allianceOrderLocked &&
        !unit.ferry && !unit.ferryStage && canReach(unit)));
    }
    spare.sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z));
    for (const unit of spare) {
      if (available.length >= limit &&
          (specs[unit.type].antiAir || available.some((candidate) => !specs[candidate.type].antiAir))) continue;
      reinforcements.add(unit);
      available.push(unit);
    }
  }
  const nearCap = friendlyCount() >= armyLimit() - 2;
  const minAuto = nearCap ? 1 : 2;
  if (automatic && (available.length < minAuto ||
      available.every((unit) => specs[unit.type].antiAir))) return false;
  if (!available.length) return notify(frontDispatchReadiness(c, mode, automatic).label);
  if (!available.some((u) => !specs[u.type].antiAir))
    return notify("防空單位需要搭配坦克、步兵或其他對地部隊攻城。");
  if (mode === "suppress" && !c.scouted)
    return notify("必須先偵查才能精準攻擊防禦設施。");
  available.sort((a, b) => {
    const first = specs[a.type], second = specs[b.type];
    const antiAirOrder = Number(first.antiAir === true) - Number(second.antiAir === true);
    return antiAirOrder || (mode === "suppress" ? second.range - first.range : 0);
  });
  const squad = available.slice(0, limit);
  const calledUp = squad.filter((unit) => reinforcements.has(unit)).length;
  const id = ++formationId;
  const rallyUnits = squad.filter((unit) => specs[unit.type].domain === "land");
  if (!rallyUnits.length) rallyUnits.push(...squad);
  const rallyX = rallyUnits.reduce((a, u) => a + u.x, 0) / rallyUnits.length,
    rallyZ = rallyUnits.reduce((a, u) => a + u.z, 0) / rallyUnits.length;
  formations.push({ id, t: 5, launched: false });
  for (const u of squad) {
    clearReserveVisit(u);
    if (reinforcements.has(u)) {
      u.originCity ??= u.guardCity;
      u.guardCity = undefined;
    }
    u.stationAnchor = null;
    u.target = target;
    u.mode = mode;
    u.formation = id;
    u.rally = specs[u.type].domain !== "sea";
    u.rallyX = rallyX;
    u.rallyZ = rallyZ;
  }
  notify(
    `${squad.length} 支部隊${calledUp ? `（含 ${calledUp} 支外城駐軍）` : ""}先集結，再協同前往${c.name}${mode === "suppress" ? "壓制防禦設施" : "進攻"}。`,
  );
  updateTarget();
  return true;
}
function assignGarrison() {
  if (campaignDefeated()) return showDefeat();
  const city = cities[selected];
  let nearest = null;
  let distance = Infinity;
  for (const unit of units) {
    const spec = specs[unit.type];
    if (unit.enemy || unit.dead || unit.disabled || unit.mode !== "idle" || activeJointUnitOrder(unit) ||
      unit.ammo < 1 || unit.hp <= unit.max * 0.35 || spec.damage <= 0 ||
      (spec.domain === "land" && cityIsland(unit) !== cityIsland(city)) ||
      (spec.domain === "sea" && (unit.type === "troopship" || unit.type === "landing" || unit.type === "supplyship"))) continue;
    const candidateDistance = Math.hypot(unit.x - city.x, unit.z - city.z);
    if (candidateDistance < distance) {
      nearest = unit;
      distance = candidateDistance;
    }
  }
  if (!nearest) return notify("需要一支有彈藥且狀態良好的待命部隊。");
  postGarrison(nearest, selected, true);
  notify(`${specs[nearest.type].name}已奉命前往${city.name}駐防。`);
  updateTarget();
}
function postGarrison(unit, index, moveToPost = false) {
  clearReserveVisit(unit);
  const city = cities[index];
  city.abandoned = false;
  Object.assign(unit, { mode: "guard", guardCity: index, target: null, resumeTarget: null,
    formation: null, rally: false, lastCombatAt: time, guardAnchor: null });
  if (moveToPost) {
    const harborZ = specs[unit.type].domain === "sea" ? landingShore(city) + 9 : city.z;
    guardPost(unit, city, harborZ, true);
  }
}
function sendToOwnedCity(unit, captured = null) {
  const spec = specs[unit.type];
  const island = cityIsland(unit) ?? (captured && cityIsland(captured));
  const excluded = unit.excludedGarrisonCity;
  const reachable = cities.filter((city) => city.owned && !city.abandoned && !city.uprising &&
    city.index !== excluded && (spec.domain === "air" || cityIsland(city) === island));
  const postings = new Set(units.filter((other) => !other.enemy && !other.dead && !other.disabled &&
    (other.mode === "guard" || other.mode === "redeploy")).map((other) => other.guardCity));
  const availablePosts = autoGarrison && spec.damage > 0
    ? reachable.filter((city) => !postings.has(city.index)) : [];
  const nearest = (availablePosts.length ? availablePosts : reachable).reduce((closest, city) =>
    !closest || Math.hypot(city.x - unit.x, city.z - unit.z) <
      Math.hypot(closest.x - unit.x, closest.z - unit.z) ? city : closest, null);
  if (!nearest) {
    if (spec.domain !== "land" || island === cityIsland(base)) return recallUnit(unit);
    Object.assign(unit, { mode: "idle", guardCity: undefined, target: null,
      resumeTarget: null, formation: null, rally: false });
    return;
  }
  unit.mode = "redeploy";
  unit.guardCity = nearest.index;
  unit.target = null;
  unit.resumeTarget = null;
  unit.formation = null;
  unit.rally = false;
}
function queueAttackOrder(target, preserveExisting = false) {
  if (!preserveExisting || !attackOrders.has(target)) {
    playerVoyageReports.delete(ferryMissionKey(target));
    attackOrders.set(target, { limit: selectedSquadSize(), expedite: true });
  }
  updateAttackOrders();
  updateTarget();
  save();
}
$("#attack").onclick = () => {
  if (campaignDefeated()) return showDefeat();
  if (selectedResourceIsland) return dispatchToResourceIsland(selectedResourceIsland);
  if (cities[selected].owned) return assignGarrison();
  queueAttackOrder(selected);
};
$("#suppress").onclick = () => order("suppress");
function unitFront(unit) {
  if (unit.enemy || unit.dead) return null;
  return (unit.ferry?.ferryStage && !unit.ferry.ferryStage.startsWith("return") && !unit.ferry.ferrySupport
    ? unit.ferry.ferryDestination : undefined) ?? unit.target ?? (["reinforce", "repair", "resupply", "disabled"].includes(unit.mode)
    ? unit.resumeTarget ?? null : null);
}
function assignedToFront(unit, target) {
  return unitFront(unit) === target;
}
$("#retreatfront").onclick = () => {
  if (campaignDefeated()) return showDefeat();
  const island = selectedResourceIsland;
  const islandIndex = island ? resourceIslands.indexOf(island) : -1;
  const dest = island ?? cities[selected];
  if (!island) attackOrders.delete(selected);
  const front = units.filter((u) => !u.enemy && !u.dead && !activeJointUnitOrder(u) && !u.ferryStage &&
    (island ? u.resourceTarget === island || u.ferry?.ferryIsland === islandIndex &&
      !u.ferry.ferryStage?.startsWith("return") : assignedToFront(u, selected)));
  const onFerries = front.filter((u) => u.ferry);
  const embarking = new Set(onFerries.map((u) => u.ferry));
  for (const ship of embarking) if (!allianceJointTargets.has(ship.ferryJointOrderId)) recallFerry(ship, "收到撤退命令");
  for (const u of front) if (!onFerries.includes(u)) recallUnit(u);
  notify(front.length ? `${dest.name}：已下令撤回 ${front.length} 支部隊${onFerries.length ? `（含海運 ${onFerries.length} 支）` : ""}。`
    : `${dest.name}：已取消出兵準備，沒有可撤回部隊。`);
  updateTarget();
  save();
};
function recallUnit(unit) {
  const op = activeJointUnitOrder(unit);
  if (op && allianceAttackTargetEligible(unit.allianceOrderId, op.targetIndex)) return;
  if (unit.ferry || unit.ferryStage) return;
  clearReserveVisit(unit);
  unit.resourceTarget = null;
  if (unit.autonomousHome != null) {
    if (!unit.disabled) unit.mode = "guard";
    unit.target = null;
    unit.resumeTarget = null;
    return;
  }
  unit.mode = "retreat";
  unit.returnHub = null;
  unit.serviceBerth = null;
  unit.target = null;
  unit.guardCity = undefined;
  unit.resumeTarget = null;
  unit.rally = false;
}
$("#recallguard").onclick = () => {
  if (campaignDefeated()) return showDefeat();
  const city = cities[selected];
  if (!city.owned) return;
  const garrison = units.filter((unit) => !unit.enemy && !unit.dead && unit.guardCity === selected &&
    unit.autonomousHome == null);
  garrison.forEach(recallUnit);
  notify(`${city.name}的 ${garrison.length} 支駐軍已奉命返回基地。`);
  updateTarget();
};
$("#retreat").onclick = () => {
  if (campaignDefeated()) return showDefeat();
  attackOrders.clear();
  units.filter((ship) => !ship.enemy && ship.ferryStage && !allianceJointTargets.has(ship.ferryJointOrderId))
    .forEach((ship) => recallFerry(ship, "收到全軍撤退命令"));
  units.filter((unit) => !unit.enemy).forEach(recallUnit);
  notify(allianceJointTargets.has(playerAlliance) ? "可調部隊撤退至基地；執行決議的共管軍不改派。" : "全軍撤退至基地。");
  updateTarget();
  save();
};
const effectMeshPool = [];
const shotMeshPool = [];
const muzzleOffset = new THREE.Vector3(0, 1, 0);
const scratchFrom = new THREE.Vector3();
const scratchTo = new THREE.Vector3();
const glowMats = {};
function glowMat(c) {
  return (glowMats[c] ??= new THREE.MeshBasicMaterial({ color: c }));
}
function acquirePooledMesh(pool, color) {
  const material = glowMat(color);
  if (pool.length) {
    const m = pool.pop();
    m.material = material;
    m.visible = true;
    if (m.parent !== scene) scene.add(m);
    return m;
  }
  const m = new THREE.Mesh(spheregeo, material);
  scene.add(m);
  return m;
}
function releasePooledMesh(pool, m) {
  m.visible = false;
  if (pool.length < 128) pool.push(m);
  else scene.remove(m);
}
const explosionPalette = ["#ffe082", "#ff964f", "#f26b44", "#5c6460"];
function explode(x, y, z, color = "#edb66e", count = 8) {
  if (Math.hypot(x - focus.x, z - focus.z) < 120) battleAudio?.explosion();
  for (let i = 0; i < count && effects.length < 100; i++) {
    const m = acquirePooledMesh(effectMeshPool, color === "#edb66e" ? explosionPalette[i % explosionPalette.length] : color);
    const s = 0.2 + rand() * 0.45;
    m.scale.setScalar(s);
    m.position.set(x, y, z);
    effects.push({
      mesh: m,
      vx: (rand() - 0.5) * 8,
      vy: 2 + rand() * 5,
      vz: (rand() - 0.5) * 8,
      t: 0.4 + rand() * 0.5,
    });
  }
}
const _projA = new THREE.Vector3();
const _projB = new THREE.Vector3();
function projectile(from, to, color, hit, weaponType = null) {
  const fdx = from.x - focus.x, fdz = from.z - focus.z;
  const focusD2 = fdx * fdx + fdz * fdz;
  if (focusD2 < 14400) battleAudio?.shot();
  if (shots.length >= 100) {
    hit();
    return;
  }
  const isRail = weaponType === "railguntank";
  const isFlame = weaponType === "flametank";
  const isTorpedo = weaponType === "dieselsub" || weaponType === "midgetsub" || weaponType === "submarine";
  const isBallistic = weaponType === "artillery" || weaponType === "mlrs" || weaponType === "longmissile" || weaponType === "ssbn";
  const isHeavyGun = weaponType === "tank" || weaponType === "heavy" || weaponType === "cruiser" || weaponType === "destroyer";
  const projColor = isRail ? "#38bdf8" : isFlame ? "#fb923c" : isTorpedo ? "#e0f2fe" : isBallistic ? "#f97316" : color;
  const m = acquirePooledMesh(shotMeshPool, projColor);
  if (isRail) m.scale.set(0.18, 0.18, 3.6);
  else if (isFlame) m.scale.set(0.55, 0.45, 1.35);
  else if (isTorpedo) m.scale.set(0.18, 0.14, 1.25);
  else if (isBallistic) m.scale.set(0.26, 0.26, 1.35);
  else if (isHeavyGun) m.scale.set(0.22, 0.22, 1.15);
  else m.scale.set(0.14, 0.14, 0.68);
  m.position.copy(from);
  m.lookAt(to);
  if (effects.length < 96 && focusD2 < 22500) {
    const flashCol = isRail ? "#7dd3fc" : isFlame ? "#f97316" : isTorpedo ? "#bae6fd" : "#fff2b2";
    const flash = acquirePooledMesh(effectMeshPool, flashCol);
    flash.scale.setScalar(isHeavyGun || isBallistic ? 0.56 : isFlame ? 0.65 : 0.38);
    flash.position.copy(from);
    effects.push({ mesh: flash, vx: 0, vy: isFlame ? 1.2 : 0.5, vz: 0, t: isFlame ? 0.18 : 0.08 });
  }
  const speed = isRail ? 115 : isTorpedo ? 28 : isBallistic ? 32 : isFlame ? 36 : 46;
  const arcHeight = isTorpedo ? 0 : isRail ? 0.05 : isFlame ? 0.25 : isBallistic ? (weaponType === "ssbn" || weaponType === "longmissile" ? 11.5 : 6.8) : isHeavyGun ? 1.6 : 1.1;
  shots.push({
    mesh: m,
    start: from.clone(),
    end: to.clone(),
    t: 0,
    duration: Math.max(0.09, from.distanceTo(to) / speed),
    arcHeight,
    seaSkim: isTorpedo,
    trailColor: isTorpedo ? "#e0f2fe" : isBallistic ? "#fdba74" : isFlame ? "#fb923c" : null,
    hit,
  });
}
function awardKillExperience(attacker) {
  if (!attacker || attacker.dead || attacker.disabled) return;
  attacker.kills = (attacker.kills ?? 0) + 1;
  const prevVet = attacker.vet ?? 0;
  const nextVet = attacker.kills >= 5 ? 2 : attacker.kills >= 2 ? 1 : 0;
  if (nextVet > prevVet) {
    attacker.vet = nextVet;
    attacker.vetLevel = nextVet;
    const hpBoost = nextVet === 2 ? 1.3 : 1.15;
    const baseMax = specs[attacker.type]?.hp ?? attacker.max;
    attacker.max = Math.round(baseMax * hpBoost);
    attacker.hp = Math.min(attacker.max, attacker.hp + attacker.max * (nextVet === 2 ? 0.3 : 0.2));
    if (effects.length < 96) {
      for (let k = 0; k < 4; k++) {
        const spark = acquirePooledMesh(effectMeshPool, nextVet === 2 ? "#fde047" : "#bae6fd");
        spark.scale.setScalar(0.45);
        spark.position.set(attacker.x, (attacker.mesh?.position.y ?? 1) + 1.8, attacker.z);
        const a = (k / 4) * Math.PI * 2;
        effects.push({ mesh: spark, vx: Math.cos(a) * 3.5, vy: 4.5, vz: Math.sin(a) * 3.5, t: 0.48 });
      }
    }
    if (!attacker.enemy) {
      const rank = nextVet === 2 ? "★★ 王牌" : "★ 精銳";
      logBattle(`${rank}單位誕生：${specs[attacker.type]?.name ?? attacker.type}（擊殺 ${attacker.kills}）`, "info");
    }
  }
}
function emitSupplyPulse(x, z, color) {
  if (effects.length >= 92) return;
  const dx = x - focus.x, dz = z - focus.z;
  if (dx * dx + dz * dz > 280 * 280) return;
  const m = acquirePooledMesh(effectMeshPool, color);
  m.scale.set(0.32, 0.32, 0.32);
  m.position.set(x, 1.35, z);
  effects.push({ mesh: m, vx: 0, vy: 2.2, vz: 0, t: 0.42 });
}
function emitMotionTrail(u, s) {
  const lowDetail = qualityMode === 1 || (qualityMode === 0 && autoLow);
  if (lowDetail || effects.length >= 90) return;
  const dx = u.x - focus.x, dz = u.z - focus.z;
  if (dx * dx + dz * dz > 260 * 260) return;
  if (s.domain === "sea" && !["submarine", "dieselsub", "ssbn", "midgetsub"].includes(u.type)) {
    if ((u._wakeAt ?? 0) > time) return;
    u._wakeAt = time + 0.36;
    const m = acquirePooledMesh(effectMeshPool, "#d8f3f8");
    m.scale.set(0.55, 0.08, 0.55);
    m.position.set(u.x, 0.08, u.z);
    effects.push({ mesh: m, vx: 0, vy: 0.02, vz: 0, t: 0.55 });
  } else if (u.type === "jet" || u.type === "interceptor" || u.type === "bomber" || u.type === "stealthjet" || u.type === "gunship") {
    if ((u._wakeAt ?? 0) > time) return;
    u._wakeAt = time + 0.28;
    const m = acquirePooledMesh(effectMeshPool, "#e2e8f0");
    m.scale.set(0.24, 0.14, 0.24);
    m.position.set(u.x, u.mesh.position.y - 0.1, u.z);
    effects.push({ mesh: m, vx: 0, vy: 0, vz: 0, t: 0.45 });
  }
}
function emitCountermeasureFlares(u) {
  if (effects.length >= 90) return;
  for (let i = 0; i < 3; i++) {
    const m = acquirePooledMesh(effectMeshPool, i === 0 ? "#fef08a" : "#fb923c");
    m.scale.set(0.28, 0.28, 0.28);
    m.position.set(u.x + (i - 1) * 0.7, Math.max(1, u.mesh.position.y - 0.3), u.z + (i - 1) * 0.5);
    effects.push({ mesh: m, vx: (i - 1) * 2.4, vy: -3.2 - i * 0.6, vz: (i - 1) * 1.8, t: 0.72 });
  }
}
function isProtectedBySafePassage(u) {
  return !!(u && (u.safePassageUntil ?? 0) > time);
}
function areUnitsAllied(u, v) {
  if (!u || !v || u === v) return false;
  if (!u.enemy && !v.enemy) return true;
  if (!u.enemy && v.enemy) return playerAllied(cities[v.guardCity]);
  if (u.enemy && !v.enemy) return !!(u.allyTroop || playerAllied(cities[u.guardCity]));
  // Both enemy: allied if same city or their home cities are in the same active alliance
  const hcU = cities[u.guardCity], hcV = cities[v.guardCity];
  return !!hcU && !!hcV && (hcU === hcV || citiesAllied(hcU, hcV));
}
function sameSideOrAlliedCarrier(u, ship) {
  if (!ship || ship.dead || ship.disabled || ship.type !== "carrier") return false;
  if (areUnitsAllied(u, ship)) return true;
  if (isProtectedBySafePassage(u) && u.safePassageCarrier === ship) return true;
  return false;
}
function triggerSafePassageExtrication(reasonLabel = "陣營變動", affected = () => true) {
  let airCount = 0;
  let groundCount = 0;
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.dead || u.disabled || !affected(u)) continue;
    const s = specs[u.type];
    // 1. Aircraft (player on allied carrier/airfield OR ally on player carrier/airfield): finish refuel then return home under ceasefire
    if (s.domain === "air") {
      const hostCarrier = units.find((ship) =>
        ship.type === "carrier" && !ship.dead && !ship.disabled && ship.enemy !== u.enemy &&
        ((ship.x - u.x) ** 2 + (ship.z - u.z) ** 2) < 30 * 30);
      const onForeignDeck = hostCarrier || u.flightState === "refuel" || u.flightState === "landing";
      if (hostCarrier || (u.allyTroop && onForeignDeck)) {
        u.safePassageUntil = Math.max(u.safePassageUntil ?? 0, time + 48);
        u.safePassageCarrier = hostCarrier ?? null;
        u.safePassagePhase = "airReturn";
        u.rtb = true;
        if (hostCarrier) hostCarrier.safePassageUntil = Math.max(hostCarrier.safePassageUntil ?? 0, time + 24);
        airCount++;
      }
    }
    // 2. Ground troops aboard or embarking on a former ally's carrier/ferry: safely escort back to home base/city under ceasefire
    if (s.domain === "land" && u.ferry && !u.ferry.dead && u.ferry.enemy !== u.enemy) {
      const ship = u.ferry;
      u.safePassageUntil = Math.max(u.safePassageUntil ?? 0, time + 75);
      ship.safePassageUntil = Math.max(ship.safePassageUntil ?? 0, time + 75);
      ship.safePassageEscort = true;
      const homeIdx = Number.isInteger(u.allyHome) ? u.allyHome
        : Number.isInteger(u.guardCity) ? u.guardCity : null;
      ship.ferryStage = "return";
      ship.ferryDestination = homeIdx;
      groundCount++;
    }
  }
  if (airCount > 0 || groundCount > 0) {
    logBattle(`停火護送協議（${reasonLabel}）：${airCount} 架戰機將完成補給後安全返航，${groundCount} 支搭載陸軍將由艦艇護送回原據點（期間雙方互不開火）。`, "ally");
  }
}
function canUseCityAirBase(u, city) {
  if (!city || city.uprising || city.abandoned) return false;
  const home = cities[u.guardCity ?? u.originCity ?? u.allyHome];
  if (city.owned) return !u.enemy || u.allyTroop || playerAllied(home);
  if (!u.enemy || u.allyTroop) return playerAllied(city);
  return !!home && !home.owned && (home === city || citiesAllied(home, city));
}
function carrierAirBase(ship) {
  return { x: ship.x, z: ship.z, deckY: 1.45, half: 5, isCarrier: true, ref: ship };
}
function constructionAirBase(b) {
  return { x: b.x + 4, z: b.z - 1, deckY: 0.65, half: 10, dx: 0, dz: -1, ref: b };
}
function nearestAirBase(u) {
  if (u.safePassageCarrier && sameSideOrAlliedCarrier(u, u.safePassageCarrier)) return carrierAirBase(u.safePassageCarrier);
  if (u.launchCarrier && sameSideOrAlliedCarrier(u, u.launchCarrier)) return carrierAirBase(u.launchCarrier);
  let best = null, bestD2 = Infinity;
  const consider = (base) => {
    const d2 = (base.x - u.x) ** 2 + (base.z - u.z) ** 2;
    if (d2 < bestD2) { bestD2 = d2; best = base; }
  };
  for (const city of cities) if (canUseCityAirBase(u, city)) consider(city.airBase);
  if (!u.enemy || u.allyTroop || playerAllied(cities[u.guardCity ?? u.originCity])) {
    for (const b of buildings) if (b.type === "airfield" && b.hp > 0) consider(constructionAirBase(b));
  }
  for (const ship of units) if (sameSideOrAlliedCarrier(u, ship)) consider(carrierAirBase(ship));
  return best;
}
function airBaseAvailable(u, airport) {
  return airport && (airport.isCarrier ? sameSideOrAlliedCarrier(u, airport.ref)
    : airport.ref ? airport.ref.hp > 0 &&
        (!u.enemy || u.allyTroop || playerAllied(cities[u.guardCity ?? u.originCity]))
    : canUseCityAirBase(u, cities[airport.cityIndex]));
}
function airStripPose(airport) {
  if (!airport.isCarrier) return airport;
  const ship = airport.ref;
  const angle = (ship.mesh.rotation.y ?? 0) + Math.PI;
  return { x: ship.x, z: ship.z, dx: Math.sin(angle), dz: Math.cos(angle) };
}
function showAirportAircraft(u, dx, dz, pitch = 0) {
  u.mesh.position.set(u.x, u.altitude, u.z);
  u.mesh.rotation.x = pitch;
  u.mesh.rotation.y = Math.atan2(dx, dz) + Math.PI;
  u.mesh.rotation.z = 0;
}
function aircraftStripHalf(u, airport) {
  return ["heli", "transportheli", "attackheli", "gunship"].includes(u.type) ? 0 : airport.half;
}
function serializeAirOperation(op, altitude, rtb, savedUnitIndex, savedBuildingIndex) {
  if (!op || !Number.isFinite(altitude) || !Object.hasOwn(AIR_OPERATION_PHASE_LIMITS, op.phase)) return undefined;
  const airport = op.airport;
  const kind = airport.isCarrier ? "carrier" : airport.ref ? "airfield" : "city";
  const index = kind === "carrier" ? savedUnitIndex.get(airport.ref) :
    kind === "airfield" ? savedBuildingIndex.get(airport.ref) : airport.cityIndex;
  if (!Number.isInteger(index)) return undefined;
  return { kind, index, phase: op.phase,
    elapsed: clamp(op.elapsed, 0, AIR_OPERATION_PHASE_LIMITS[op.phase]), altitude, rtb: rtb === true,
    initialAltitude: op.phase === "landing" ? op.initialAltitude : undefined,
    fromCenter: op.phase === "takeoff" && op.fromCenter === true || undefined };
}
function restoreAirOperation(u, record, restoredUnits) {
  if (!u || specs[u.type].domain !== "air" || u.disabled || u.mode === "aboard" ||
      !record || typeof record.phase !== "string" || !Object.hasOwn(AIR_OPERATION_PHASE_LIMITS, record.phase) ||
      !Number.isInteger(record.index) || record.index < 0 ||
      !Number.isFinite(record.elapsed) || record.elapsed < 0 || record.elapsed > AIR_OPERATION_PHASE_LIMITS[record.phase] ||
      !Number.isFinite(record.altitude)) return;
  const carrier = record.kind === "carrier" ? restoredUnits[record.index] : null;
  const building = record.kind === "airfield" ? buildings[record.index] : null;
  const airport = carrier?.type === "carrier" ? carrierAirBase(carrier) :
    building?.type === "airfield" ? constructionAirBase(building) :
    record.kind === "city" ? cities[record.index]?.airBase : null;
  if (!airBaseAvailable(u, airport) || record.altitude < airport.deckY || record.altitude > 10 ||
      (record.phase === "landing" && (!Number.isFinite(record.initialAltitude) ||
        record.initialAltitude < airport.deckY || record.initialAltitude > 10))) return;
  u.airOperation = { airport, phase: record.phase, elapsed: record.elapsed,
    half: aircraftStripHalf(u, airport), initialAltitude: record.initialAltitude,
    fromCenter: record.phase === "takeoff" && record.fromCenter === true };
  u.rtb = record.phase !== "takeoff" && record.rtb === true;
  u.flightState = record.phase;
  u.altitude = record.phase === "refuel" ? airport.deckY : record.altitude;
  const pose = airStripPose(airport);
  showAirportAircraft(u, pose.dx, pose.dz,
    record.phase === "landing" ? -0.14 * (1 - record.elapsed / 2.2) :
    record.phase === "takeoff" && u.airOperation.half && u.altitude > airport.deckY ? 0.2 : 0);
}
function startAirportDeparture(u, airport) {
  if (!u || specs[u.type].domain !== "air" || !airport) return;
  const pose = airStripPose(airport);
  const half = aircraftStripHalf(u, airport);
  u.airOperation = { phase: "takeoff", airport, elapsed: 0, half };
  u.flightState = "takeoff";
  u.x = pose.x - pose.dx * half;
  u.z = pose.z - pose.dz * half;
  u.altitude = airport.deckY;
  showAirportAircraft(u, pose.dx, pose.dz);
}
const AIR_SORTIE_FUEL_BURN = 0.65;
const AIR_SORTIE_RESERVE = 0.22;
const AIR_SORTIE_MIN_HEALTH = 0.28;
function airportSortieFuelNeeded(u, s, pose, half, fuelMax) {
  if (!["attack", "suppress", "rivalAttack", "raid", "alliedSupport", "autonomousSupport"].includes(u.mode))
    return 0;
  const target = alliedDefenseDestination(u.target);
  if (!target) return 0;
  const reach = s.range + (u.enemy ? 0 : 4);
  const roll = half ? half + 6 : 0;
  const x = pose.x + pose.dx * roll, z = pose.z + pose.dz * roll;
  // 先排除滿油連直線都到不了的任務。仍由原有偵測及繞行判定實際航路。
  const minimumCruise = Math.max(0, Math.hypot(target.x - x, target.z - z) - reach);
  return minimumCruise * AIR_SORTIE_FUEL_BURN / s.speed + fuelMax * AIR_SORTIE_RESERVE;
}
function updateAirportOperations(u, s, dt) {
  u.flightHoldReason = null;
  const fuelMax = s.fuelMax ?? 100;
  u.fuel ??= fuelMax;
  u.flares ??= s.flares ?? 4;
  u.altitude ??= 10;
  // 清理舊版交給地面補給站的航空存檔，避免兩種移動互相抵消。
  if (u.mode === "resupply" || u.mode === "repair") {
    u.target = u.resumeTarget ?? null;
    u.mode = u.target != null ? "attack" : Number.isInteger(u.guardCity) ? "guard" : "idle";
    u.resumeTarget = null;
    u.rtb = true;
  }
  let op = u.airOperation;
  if (op && !airBaseAvailable(u, op.airport)) op = u.airOperation = null;
  if (u.rtb && op?.phase === "takeoff" && u.safePassagePhase === "airReturn") op = u.airOperation = null;
  if (!op) {
    if ((u.rtb || u.fuel < fuelMax * AIR_SORTIE_RESERVE || u.hp < u.max * AIR_SORTIE_MIN_HEALTH || (s.damage > 0 && u.ammo < 1)) &&
        time >= (u.nextAirportSearch ?? 0)) {
      u.nextAirportSearch = time + 1;
      const airport = nearestAirBase(u);
      if (airport) {
        const half = aircraftStripHalf(u, airport);
        op = u.airOperation = { phase: "approach", airport, elapsed: 0, half };
        u.rtb = true;
      }
    }
    if (!op) {
      u.flightState = "cruise";
      u.altitude = Math.min(10, u.altitude + dt * 3.2);
      u.fuel = Math.max(0, u.fuel - dt * AIR_SORTIE_FUEL_BURN);
      u.mesh.rotation.x = 0;
      return false;
    }
  }
  const airport = op.airport, pose = airStripPose(airport);
  op.elapsed += dt;
  u.flightState = op.phase;
  if (op.phase === "approach") {
    const x = pose.x - pose.dx * (op.half + 8), z = pose.z - pose.dz * (op.half + 8);
    const dx = x - u.x, dz = z - u.z, d = Math.hypot(dx, dz);
    const step = Math.max(14, s.speed ?? 0) * dt;
    if (d > step) {
      u.x += dx * step / d; u.z += dz * step / d;
      u.altitude = Math.min(10, u.altitude + dt * 3.2);
      showAirportAircraft(u, dx, dz);
      return true;
    }
    u.x = x; u.z = z;
    op.phase = "landing"; op.elapsed = 0; op.initialAltitude = u.altitude;
    u.flightState = "landing";
  }
  if (op.phase === "landing") {
    const t = Math.min(1, op.elapsed / 2.2);
    const d = -(op.half + 8) + (op.half + 8) * t;
    u.x = pose.x + pose.dx * d; u.z = pose.z + pose.dz * d;
    u.altitude = t === 1 ? airport.deckY : op.initialAltitude + (airport.deckY - op.initialAltitude) * t;
    showAirportAircraft(u, pose.dx, pose.dz, -0.14 * (1 - t));
    if (t === 1) { op.phase = "refuel"; op.elapsed = 0; u.flightState = "refuel"; }
    return true;
  }
  if (op.phase === "refuel") {
    u.x = pose.x; u.z = pose.z; u.altitude = airport.deckY;
    showAirportAircraft(u, pose.dx, pose.dz);
    u.fuel = Math.min(fuelMax, u.fuel + dt * 36);
    if (s.ammo) u.ammo = Math.min(s.ammo, u.ammo + dt * 6);
    u.flares = Math.min(s.flares ?? 4, u.flares + dt * 2);
    u.hp = Math.min(u.max, u.hp + dt * 14);
    if (op.elapsed >= 0.5 && u.fuel >= fuelMax * 0.96 && (!s.ammo || u.ammo >= s.ammo * 0.95)) {
      if (u.hp < u.max * AIR_SORTIE_MIN_HEALTH) {
        u.flightHoldReason = "機體仍在維修，完成後再起飛";
        return true;
      }
      const requiredFuel = u.safePassagePhase ? 0 : airportSortieFuelNeeded(u, s, pose, op.half, fuelMax);
      if (requiredFuel > fuelMax) {
        u.flightHoldReason = "滿油也無法抵達目標，停機等待改派";
        return true;
      }
      if (u.fuel < requiredFuel) return true;
      // 補給後自停機位置起飛，避免瞬移至跑道另一端。
      op.phase = "takeoff"; op.elapsed = 0; op.fromCenter = true;
      u.rtb = false;
      if (u.safePassagePhase === "airReturn") {
        u.safePassageUntil = Math.max(u.safePassageUntil ?? 0, time + 14);
        u.safePassagePhase = "departing";
      }
    }
    return true;
  }
  const t = Math.min(1, op.elapsed / 2.6);
  const roll = op.fromCenter ? 0 : -op.half;
  const d = roll + (op.half + 6 - roll) * t;
  const rise = op.half ? Math.max(0, (t - 0.25) / 0.75) : t;
  u.x = pose.x + pose.dx * (op.half ? d : 0); u.z = pose.z + pose.dz * (op.half ? d : 0);
  u.altitude = airport.deckY + (10 - airport.deckY) * rise;
  showAirportAircraft(u, pose.dx, pose.dz, rise > 0 && op.half ? 0.2 : 0);
  if (t === 1) {
    u.airOperation = null;
    u.flightState = "cruise";
    u.safePassageCarrier = null;
  }
  return true;
}
function damageUnit(u, n, attacker = null) {
  if (u.dead || u.disabled) return;
  if (isProtectedBySafePassage(u) || isProtectedBySafePassage(attacker)) return;
  // Submarines docked inside a buildable coastal Sub Pen (`subpen`) are immune to air strikes,
  // and enjoy -45% underwater stealth damage reduction against non-ASW units!
  const isSub = ["submarine", "dieselsub", "ssbn", "midgetsub"].includes(u.type);
  if (isSub && attacker && specs[attacker.type]?.domain === "air" &&
      buildings.some((b) => b.type === "subpen" && b.hp > 0 && ((b.x - u.x) ** 2 + (b.z - u.z) ** 2) < 16 * 16)) {
    return;
  }
  if (isSub && attacker && !["destroyer", "cruiser", "submarine", "dieselsub", "ssbn", "midgetsub", "heli", "attackheli"].includes(attacker.type)) {
    n *= 0.55;
  }
  if (u.enemy && Number.isInteger(u.guardCity) && cities[u.guardCity]) provokeCity(cities[u.guardCity], 35);
  if (specs[u.type]?.domain === "air") {
    if (u.flares == null) u.flares = specs[u.type].flares ?? 4;
    if (u.flares > 0 && (u._flareCd ?? 0) <= time && n >= 12) {
      u.flares--;
      u._flareCd = time + 4.5;
      emitCountermeasureFlares(u);
      n *= 0.3;
    }
  }
  u.lastCombatAt = time;
  if (attacker && attacker !== u && !attacker.dead && !attacker.disabled) {
    u.lastAttacker = attacker;
    u.lastAttackedAt = time;
    if (u.mode === "guard" && Number.isInteger(u.guardCity)) {
      const hc = cities[u.guardCity];
      if (!u.enemy && hc?.owned && !hc.uprising) {
        hc.defenseTarget = attacker;
        hc.defenseAlertUntil = Math.max(hc.defenseAlertUntil ?? 0, time + 10);
        hc.retaliationUntil = Math.max(hc.retaliationUntil ?? 0, time + 10);
      } else if (u.enemy && hc && !hc.owned) {
        hc.patrolContact = attacker;
        hc.alertUntil = Math.max(hc.alertUntil ?? 0, time + 12);
        hc.retaliationUntil = Math.max(hc.retaliationUntil ?? 0, time + 10);
      }
    }
  }
  const post = cities[u.guardCity];
  const inDefensiveTerrain = u.mode === "guard" && specs[u.type].domain === "land" &&
    post && post.owned !== u.enemy && Math.hypot(u.x - post.x, u.z - post.z) <= 13;
  const recoveryArmor = !u.enemy && u.type === "recovery" ? (u.tow ? 0.10 : 0.25) : 1;
  u.hp -= n * recoveryArmor * (inDefensiveTerrain ? 0.75 : 1);
  if (u.hp <= 0) {
    if (attacker) awardKillExperience(attacker);
    if (
      specs[u.type].domain === "land" &&
      u.type !== "infantry" &&
      (!u.enemy || units.some((truck) => !truck.dead && !truck.disabled &&
        truck.type === "recovery" && canRecoverUnit(truck, u) &&
        (cityIsland(truck) === cityIsland(u) || units.some((ship) => ship.enemy && !ship.dead &&
          ship.type === "carrier" && ship.guardCity === truck.guardCity)) &&
        (truck.enemy ? enemyRepairFacility(truck) : nearestServiceFacility(truck, "repair", "land")))) &&
      rand() < 0.75
    ) {
      u.hp = 1;
      u.disabled = true;
      u.mode = "disabled";
      releaseTow(u);
      u.mesh.rotation.z = 0.13;
      if (!u.enemy) notify(
        u.type === "recovery"
          ? "救援車失去動力。"
          : "我方載具失去動力，派出裝甲救援拖車可回收維修。",
      );
    } else destroyCombatUnit(u);
  }
}
function destroyCombatUnit(u) {
  if (u.dead) return;
  u.dead = true;
  const domain = specs[u.type].domain;
  if (domain === "air") {
    const terrain = isSolidIslandLand(u.x, u.z) ? "land" : "sea";
    const label = terrain === "land" ? "空軍殘骸物資（陸上）" : "空軍殘骸物資（海上）";
    spawnSalvageDrop(u.x, u.z, label, u.enemy, terrain);
  } else if (["truck", "supplyship", "tanker", "carrier", "transport", "cruiser", "heavy"].includes(u.type)) {
    spawnSalvageDrop(u.x, u.z, domain === "sea" ? "海上漂流補給物資" : "戰場報廢補給車隊", u.enemy);
  }
  if (u.enemy) battleStats.defeated++;
  explode(u.x, u.mesh.position.y + 1, u.z);
  if (u.recoveryMission && u.ferryStage) {
    // 沉沒當格清理登船名冊；不可將已登船車輛移到岸上或留下待靠港的任務。
    releaseFerry(u, units.filter((unit) => !unit.dead && unit.ferry === u));
    u.navalRoute = null;
  } else if (u.recoveryTransport) {
    settleRescueVehicleLoss(u);
  }
}
function unrelatedCityContact(other, cityIndex) {
  if (!Number.isInteger(other.guardCity) || other.guardCity === cityIndex) return false;
  const defendingDestination = other.target === cityIndex &&
    (other.mode === "alliedSupport" || other.mode === "autonomousSupport");
  return !defendingDestination;
}

// 協防部隊前往另一戰線時，不把路過的返航運輸船當成目標；本地應戰與還擊不受限。
function offMissionReturnContact(support, ferry) {
  if (!ferry.ferryStage?.startsWith("return") || !isFerry(ferry)) return false;
  const supportShip = support.mode === "ferry" && support.ferryDestination != null &&
    (support.enemy || support.ferrySupport) && support.raidGroup == null &&
    support.inciteTarget == null && !support.recoveryMission && !activeJointUnitOrder(support);
  const target = support.mode === "alliedSupport" ? support.target :
    supportShip ? support.ferryDestination : null;
  if (target == null) return false;
  const city = alliedDefenseDestination(target);
  if (!city) return false;
  if (support.lastAttacker === ferry && time - (support.lastAttackedAt ?? -Infinity) <= 7 ||
      ferry.lastAttacker === support && time - (ferry.lastAttackedAt ?? -Infinity) <= 7 ||
      city.defenseTarget === ferry && (city.retaliationUntil ?? 0) > time) return false;
  const radius = city === hqAidSite ? 72 : cityPatrolScanRadius(city);
  if ((ferry.x - city.x) ** 2 + (ferry.z - city.z) ** 2 <= radius ** 2) return false;
  const port = city.navalPosition ?? city.landingPosition;
  if (port && (ferry.x - port.x) ** 2 + (ferry.z - port.z) ** 2 <= radius ** 2) return false;
  return true;
}
function hostileCityDefender(unit, city) {
  const spec = specs[unit.type];
  return unit.enemy && !unit.dead && !unit.ferry && unit.mode !== "aboard" &&
    spec.domain === "land" && spec.damage > 0 && !playerAllied(cities[unit.guardCity]) &&
    Math.hypot(unit.x - city.x, unit.z - city.z) < 13;
}
function resetCityOccupationState(city) {
  const index = city.index;
  stopOpenCampWork(city);
  alliedDefenseCalls.delete(index);
  manualDefenseCalls.delete(index);
  defensePlayerReplies.delete(index);
  defenseAiReplies.delete(index);
  attackOrders.delete(index);
  rivalMissions.delete(index);
  Object.assign(city, {
    cityTraining: undefined, aiFacilityWork: undefined,
    patrolContact: null, defenseTarget: null, defenseAlertUntil: 0, alertUntil: 0,
    retaliationUntil: 0, autonomousAlertUntil: 0, alliedDefenseDamageUntil: 0,
    fort: 0, hp: city.max, fortRepairElapsed: undefined, fortRepairPause: "",
    lastFortAssaultAt: undefined, lastFortRepairAt: undefined, rebuildDelay: 0,
    elevatedAlly: false, demoteDefiance: false, isRelocatedCapital: false, lastDemoteVoteAt: undefined,
    abandoned: false, autonomous: false, outpost: false, outpostRecruitAt: undefined,
    aiOutpost: false, aiSubordinate: false, aiElevatedAlly: false, sovereignCity: undefined,
    sharedBy: undefined, uprising: false, uprisingCapture: undefined,
  });
  city.defMesh.visible = false;
  for (const facility of city.facilities ?? []) {
    facility.lastCombatAt = -Infinity;
    facility.supplyLane = undefined;
    facility.rescueBuild = undefined;
    facility.lastRescueBuildCheck = undefined;
  }
  operationalFacilityKey = "";
}
function relocateOccupiedGarrison(city, winner = null, attacker = null) {
  const { index, nation, allianceId } = city;
  const candidates = city.owned ? [] : cities.filter((other) => !other.owned && !other.uprising &&
    other !== city && other !== winner && (!winner || !citiesAllied(other, winner)) &&
    (allianceId != null ? other.allianceId === allianceId : other.nation === nation));
  // 即使盟港暫時關閉，也能保存原聯盟中當時確實存在的泊位。
  const knownPorts = !city.owned && allianceId != null ? cities.filter(other =>
    !other.owned && other !== city && other !== winner && other.landingPosition?.inland &&
    other.allianceId === allianceId && (!winner || !citiesAllied(other, winner))) : [];
  const rescueRefuges = new Map();
  for (const ship of units) {
    if (ship.dead || !ship.enemy || !ship.recoveryMission || ship.guardCity !== index) continue;
    const port = candidates.filter(other => allianceId != null && other.landingPosition).sort((a, b) =>
      Math.hypot(a.x-ship.x,a.z-ship.z) - Math.hypot(b.x-ship.x,b.z-ship.z))
      .find(other => navalRoute(ship, other.landingPosition).length);
    // 船、拖車和事故地的傷車共用返航身分。沒有安全港時，已登船的拖車原地待命。
    const original = ship.rescueRefuge && ship.rescueRefuge.alliance === allianceId ? ship.rescueRefuge.ports : [];
    // 原盟城可能先退出、稍後再回到同一聯盟；保留出航時已知道的泊位。
    const recorded = new Map(original);
    for (const c of knownPorts) recorded.set(c.index,c.nation);
    if (winner) recorded.delete(winner.index);
    const canWait = !port && recorded.size &&
      ["rescueToIsland", "rescueReturn"].includes(ship.ferryStage) &&
      ship.rescueTruck?.ferry === ship && ship.rescueTruck.mode === "aboard";
    if (canWait) {
      ship.rescueRefuge = { alliance:allianceId, waiting:true, victimFollows:ship.rescueVictim?.guardCity === index,
        ports:Array.from(recorded) };
      ship.rescueRefugeRetryAt = undefined;
    }
    const post = port?.index ?? (winner && !canWait ? undefined : index);
    rescueRefuges.set(ship, post);
    if (ship.rescueTruck?.guardCity === index) rescueRefuges.set(ship.rescueTruck, post);
    if (ship.rescueVictim?.guardCity === index) rescueRefuges.set(ship.rescueVictim, post);
  }
  for (const unit of units) {
    if (unit.dead || unit === attacker) continue;
    const wasAutonomous = unit.autonomousHome === index;
    if (!wasAutonomous && unit.guardCity !== index &&
        !(unit.enemy && unit.type === "recovery" && unit.originCity === index)) continue;
    if (wasAutonomous) releaseAutonomousUnit(unit);
    if (unit.reserveCity === index) unit.reserveCity = undefined;
    if (unit.recoveryStationKey === `c:${index}`) unit.recoveryStationKey = undefined;
    clearReserveVisit(unit);
    unit.guardAnchor = undefined;
    const inTransit = unit.ferry || unit.ferryStage || unit.tow || unit.beingTowed || unit.recoveryTransport;
    if (!unit.enemy) {
      unit.guardCity = undefined;
      if (!inTransit && !unit.disabled) {
        if (unit.allyTroop) returnAlliedTroop(unit);
        else if (specs[unit.type].domain === "sea") recallUnit(unit);
        else sendToOwnedCity(unit);
      }
      continue;
    }
    unit.originNation ??= nation;
    if (unit.originCity === index) unit.originCity = undefined;
    if (rescueRefuges.has(unit)) {
      unit.guardCity = rescueRefuges.get(unit);
      continue;
    }
    const domain = specs[unit.type].domain;
    const island = domain === "land" ? cityIsland(unit) : null;
    let refuge;
    let distance = Infinity;
    for (const other of candidates) {
      if (domain === "land" && (!island || cityIsland(other) !== island)) continue;
      if (domain === "air" && !other.airBase) continue;
      if (domain === "sea" && !other.navalPosition) continue;
      const squared = (other.x - unit.x) ** 2 + (other.z - unit.z) ** 2;
      if (squared < distance) {
        refuge = other;
        distance = squared;
      }
    }
    unit.guardCity = refuge?.index;
    if (!unit.disabled && !inTransit) {
      Object.assign(unit, { mode: refuge ? "guard" : "routed", target: null, resumeTarget: null,
        raidGroup: undefined, formation: null, rally: false, resourceTarget: null });
    }
  }
}
function capture(c) {
  if (c.owned || playerAllied(c)) return;
  const defenders = units.filter((unit) => hostileCityDefender(unit, c));
  if (defenders.some((unit) => !unit.disabled)) {
    c.hp = 1;
    return;
  }
  // Incapacitated defenders cannot contest occupation. Retire these stale map
  // objects as part of capture so they cannot keep a conquered city obstructed.
  for (const unit of defenders) unit.dead = true;
  // 攻佔會立即存檔；已確定報廢的救援目標，要在這一格結算。
  for (const unit of defenders) if (unit.recoveryTransport) settleRescueVehicleLoss(unit);
  notePrestigeCapture("player", c);
  startPrestigeGovernance(c);
  const prevNation = c.nation;
  c.formerAllianceId = c.allianceId;
  relocateOccupiedGarrison(c);
  resetCityOccupationState(c);
  c.owned = true;
  c.allianceId = undefined;
  c.playerConquered = true;
  c.reserveRoster ??= [];
  c.stability = 70;
  c.flag.material = mat("#d9ee91");
  c.scouted = true;
  c.requiresRescout = false;
  showCityFacilities(c);
  if (prevNation) handleAICapitalShiftAndExile(c, prevNation);
  money += 250;
  const occupiers = units.filter((u) => !u.enemy && !u.dead && !u.disabled &&
    cities[u.target] === c);
  const alliedOccupiers = occupiers.filter((unit) => unit.allyTroop);
  const jointGarrison = alliedOccupiers.find((unit) => unit.jointOccupation);
  for (const unit of occupiers) {
    if (unit.allyTroop) {
      if (unit === jointGarrison) Object.assign(unit, { mode: "guard", target: null,
        guardCity: c.index, rally: false, formation: null });
      else returnAlliedTroop(unit);
      continue;
    }
    unit.mode = "idle";
    unit.target = null;
    unit.rally = false;
    unit.formation = null;
  }
  if (autoGarrison) {
    const guard = occupiers.find((unit) => !unit.allyTroop && specs[unit.type].domain === "land" &&
      specs[unit.type].damage > 0 && unit.ammo >= 1 &&
      Math.hypot(unit.x - c.x, unit.z - c.z) < 28)
      ?? occupiers.find((unit) => !unit.allyTroop && specs[unit.type].domain === "air" &&
        specs[unit.type].damage > 0 && unit.ammo >= 1);
    if (guard) postGarrison(guard, c.index);
  }
  for (const unit of occupiers) {
    if (unit.allyTroop || unit.mode === "guard") continue;
    if (specs[unit.type].domain === "sea") recallUnit(unit);
    else sendToOwnedCity(unit, c);
  }
  c.sharedBy = jointGarrison?.allyHome;
  const nationDone = cities
    .filter((x) => x.nation === c.nation)
    .every((x) => x.owned);
  const revenue = cityTaxIncome(c);
  const bonusDetail = [
    revenue.tier > 1 && `要塞 Lv.${revenue.tier}`,
    revenue.shared && "已扣盟友駐守分成",
    revenue.refinery > 0 && `含煉油廠 +$${revenue.refinery}`,
  ].filter(Boolean);
  const rewardText = `每秒實收 +$${incomeAmount(revenue.total)}${bonusDetail.length ? `（${bonusDetail.join("、")}）` : ""}；一次性佔領獎勵 $250。`;
  notify(nationDone ? `${c.nation}全境已控制！${c.name}${rewardText}`
    : `成功佔領${c.name}！${rewardText}`);
  logBattle(`${c.name}已佔領。${rewardText}`, "resource", c);
  updateTarget();
  save();
  if (cities.every((x) => x.owned)) {
    won = true;
    showHelp(true);
  }
}
let ray = new THREE.Raycaster(),
  pointer = new THREE.Vector2(),
  down = null,
  dragged = false;
const touchPoints = new Map();
function panCamera(dx, dy) {
  const scale = zoom / Math.max(1, innerHeight);
  focus.x = clamp(focus.x - (dx * Math.cos(yaw) + dy * Math.sin(yaw)) * scale, mapBounds.minX, mapBounds.maxX);
  focus.z = clamp(focus.z + (dx * Math.sin(yaw) - dy * Math.cos(yaw)) * scale, mapBounds.minZ, mapBounds.maxZ);
}
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const groundHit = new THREE.Vector3();
function worldPoint(e) {
  pointer.set(
    (e.clientX / innerWidth) * 2 - 1,
    (-e.clientY / innerHeight) * 2 + 1,
  );
  ray.setFromCamera(pointer, camera);
  return ray.ray.intersectPlane(plane, groundHit);
}
function getGroundFootprint() {
  camera.updateMatrixWorld();
  const corners = [[0, 0], [innerWidth, 0], [innerWidth, innerHeight], [0, innerHeight]];
  const footprint = [];
  for (const [clientX, clientY] of corners) {
    const point = worldPoint({ clientX, clientY });
    if (!point) return null;
    footprint.push({ x: point.x, z: point.z });
  }
  return footprint;
}
function anchorCameraToGround(before, clientX, clientY) {
  camera.updateMatrixWorld();
  const after = worldPoint({ clientX, clientY });
  if (!before || !after) return false;
  focus.x = clamp(focus.x + before.x - after.x, mapBounds.minX, mapBounds.maxX);
  focus.z = clamp(focus.z + before.z - after.z, mapBounds.minZ, mapBounds.maxZ);
  cameraUpdate();
  return true;
}
function beginMapPointer(e) {
  if (e.pointerType === "touch") {
    if (!touchPoints.size) dragged = false;
    touchPoints.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touchPoints.size > 1) dragged = true;
  } else {
    if (e.button < 0 || e.button > 2) return;
    down = { x: e.clientX, y: e.clientY, button: e.button };
    dragged = false;
    if (e.button === 1) e.preventDefault();
  }
  e.currentTarget.setPointerCapture(e.pointerId);
}
function moveMapPointer(e) {
  if ((placement || movingBuilding) && e.pointerType !== "touch") {
    const point = worldPoint(e);
    ghost.visible = !!point;
    if (point) {
      if (movingBuilding) {
        const key = movingBuilding.type;
        const issue = placementIssue(key, point.x, point.z, movingBuilding);
        ghost.position.set(point.x, 0.02, point.z);
        ghostMaterial.color.set(issue ? "#ff806f" : "#6ee7b7");
        $("#dockhint").textContent = issue || `移動${buildSpecs[key].name} · 點選確認新位置`;
      } else {
        previewBuild(point);
      }
    }
  }
  if (e.pointerType === "touch") {
    const previous = touchPoints.get(e.pointerId);
    if (!previous) return;
    const current = { x: e.clientX, y: e.clientY };
    const dx = current.x - previous.x;
    const dy = current.y - previous.y;
    if (!dragged && Math.hypot(dx, dy) < 5) return;
    dragged = true;
    let partner;
    for (const [id, point] of touchPoints) {
      if (id !== e.pointerId) {
        partner = point;
        break;
      }
    }
    if (partner) {
      camera.updateMatrixWorld();
      const anchor = worldPoint({
        clientX: (previous.x + partner.x) / 2,
        clientY: (previous.y + partner.y) / 2,
      })?.clone();
      const beforeX = previous.x - partner.x, beforeY = previous.y - partner.y;
      const afterX = current.x - partner.x, afterY = current.y - partner.y;
      const prior = Math.hypot(beforeX, beforeY), next = Math.hypot(afterX, afterY);
      if (prior > 10 && next > 10) {
        zoom = clamp(zoom * prior / next, 28, maxCameraZoom());
      }
      cameraUpdate();
      if (!anchorCameraToGround(anchor, (current.x + partner.x) / 2, (current.y + partner.y) / 2)) {
        panCamera(dx / 2, dy / 2);
      }
    } else {
      yaw -= dx * 2 * Math.PI / Math.max(1, innerHeight);
    }
    touchPoints.set(e.pointerId, current);
    cameraUpdate();
    return;
  }
  if (down) {
    let dx = e.clientX - down.x,
      dy = e.clientY - down.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) dragged = true;
    if (dragged && down.button !== 0) {
      if (down.button === 1) yaw -= dx * 2 * Math.PI / Math.max(1, innerHeight);
      else {
        camera.updateMatrixWorld();
        const before = worldPoint({ clientX: down.x, clientY: down.y })?.clone();
        if (!anchorCameraToGround(before, e.clientX, e.clientY)) panCamera(dx, dy);
      }
      cameraUpdate();
    }
    if (dragged) { down.x = e.clientX; down.y = e.clientY; }
  }
}
function endMapPointer(e) {
  if (e.pointerType === "touch") {
    if (!touchPoints.delete(e.pointerId) || touchPoints.size) return;
  }
  down = null;
  if (e.currentTarget !== renderer.domElement) return;
  if (dragged || (e.pointerType !== "touch" && e.button !== 0)) return;
  const p = worldPoint(e);
  if (!p) return;
  if (movingBuilding) {
    finishMoveBuilding(p);
  } else if (placement) {
    if (e.pointerType === "touch") {
      const issue = previewBuild(p);
      touchBuildSite = p.clone();
      const confirm = $("#confirmbuild");
      confirm.hidden = false;
      confirm.disabled = !!issue;
      notify(issue || "已選定空地，按「確認建造」施工。");
    } else {
      buildAt(p);
    }
  } else {
    // Direct click on any player building -> open Move / Demolish action panel
    let clickedBuilding = null, bDist = Infinity;
    for (const item of allWorldFacilities()) {
      const city = cityFacilityHome(item);
      if (city && !city.owned && !city.scouted || item.hp <= 0 && !item.foundation) continue;
      const d = Math.hypot(item.x - p.x, item.z - p.z);
      const hitR = item.type === "airfield" ? 10 : item.type === "hq" ? 5.5 : 4.5;
      if (d < bDist && d < hitR) {
        clickedBuilding = item;
        bDist = d;
      }
    }
    if (clickedBuilding) {
      openBuildingPanel(clickedBuilding);
      return;
    }
    closeBuildingPanel();
    const clickedIsland = cityIsland(p);
    if (clickedIsland?.resourceIsland || clickedIsland?.harborOutpost) {
      selectResourceIsland(clickedIsland);
      return;
    }
    let nearest = -1,
      dist = 9;
    cities.forEach((c, i) => {
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < dist) {
        dist = d;
        nearest = i;
      }
    });
    if (nearest >= 0) {
      selectCity(nearest);
    } else {
      let hitRes = null, resDist = Infinity;
      for (let i = 0; i < resourceIslands.length; i++) {
        const isl = resourceIslands[i];
        const rx = isl.rx ?? 32, rz = isl.rz ?? 32;
        const d = Math.hypot(isl.x - p.x, isl.z - p.z);
        if (d < Math.max(rx, rz) * 0.92 && d < resDist) {
          resDist = d;
          hitRes = isl;
        }
      }
      if (hitRes) selectResourceIsland(hitRes);
    }
  }
}
for (const surface of [renderer.domElement, ...cities.map((city) => city.label)]) {
  surface.addEventListener("pointerdown", beginMapPointer);
  surface.addEventListener("pointermove", moveMapPointer);
  surface.addEventListener("pointerup", endMapPointer);
  for (const eventName of ["pointercancel", "lostpointercapture"]) {
    surface.addEventListener(eventName, (event) => {
      if (!touchPoints.delete(event.pointerId) && !down) return;
      down = null;
      dragged = true;
    });
  }
}
renderer.domElement.addEventListener("contextmenu", (event) => {
  event.preventDefault();
  if (placement && !dragged) {
    cancel();
    notify("已取消建造模式。");
  } else if (movingBuilding && !dragged) {
    cancel();
    notify("已取消移動建築。");
  }
});
renderer.domElement.addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
  paused = true;
  save();
  notify("顯示裝置暫時中斷，已保存進度。恢復後可按繼續。");
});
renderer.domElement.addEventListener("webglcontextrestored", () =>
  notify("3D 顯示已恢復，請按右上角繼續。"),
);
renderer.domElement.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const nextZoom = clamp(zoom + e.deltaY * 0.12, 28, maxCameraZoom());
    if (nextZoom === zoom) return;
    camera.updateMatrixWorld();
    const before = worldPoint(e)?.clone();
    zoom = nextZoom;
    cameraUpdate();
    anchorCameraToGround(before, e.clientX, e.clientY);
  },
  { passive: false },
);
const keys = new Set();
addEventListener("keydown", (e) => {
  if ($("#action-confirm-dialog").open) return;
  if (!$("#overlay")?.hidden) return;
  if (e.key === "Escape") cancel();
  if (e.code === "KeyM" && !e.ctrlKey && !e.metaKey && !e.altKey) applyAtmosphere(atmosphereIdx + 1, true);
  if (e.defaultPrevented || e.target.closest?.(
    "button, a[href], input, select, textarea, [contenteditable]",
  )) return;
  if (
    [
      "KeyW",
      "KeyA",
      "KeyS",
      "KeyD",
      "ShiftLeft",
      "ShiftRight",
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      "KeyQ",
      "KeyE",
    ].includes(e.code)
  ) {
    keys.add(e.code);
    e.preventDefault();
  }
  if (e.code === "Space") {
    e.preventDefault();
    togglePause();
  } else if (e.code === "KeyH" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    $("#homeview")?.click();
  } else if (e.code === "KeyM" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    $("#overview")?.click();
  } else if (e.code === "KeyN" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    selectNextEnemyCity();
  } else if (e.code === "KeyG" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    focusNextResourceIsland();
  } else if (e.code === "KeyF" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    focusActiveFront();
  } else if (e.code === "KeyL" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    setEventLogOpen(battleLogPanel ? battleLogPanel.hidden : false);
  } else if (e.code === "Digit1" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    simSpeed = 1; applySimSpeed();
  } else if (e.code === "Digit2" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    simSpeed = 2; applySimSpeed();
  } else if (e.code === "KeyB" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    document.querySelector('.tab[data-tab="build"]')?.click();
  } else if (e.code === "KeyU" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    document.querySelector('.tab[data-tab="units"]')?.click();
  } else if (e.code === "Digit3" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    simSpeed = 3; gameStorage.setItem("warclash-speed", "3"); applySimSpeed();
  } else if (e.code === "KeyV" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    $("#viewporttoggle")?.click();
  } else if (e.code === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    focusNextOwnedStronghold();
  } else if (e.code === "KeyC" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const dockEl = document.querySelector(".dock");
    if (dockEl) {
      dockEl.classList.toggle("collapsed");
      notify(dockEl.classList.contains("collapsed") ? "已收合底部指揮列（按 C 展開）。" : "已展開底部指揮列。");
    }
  } else if (e.code === "KeyV" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    toggleTargetPanel(true);
  } else if (e.code === "Enter" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    $("#attack")?.click();
  } else if (e.code === "KeyR" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    $("#scout")?.click();
  } else if (e.code === "KeyT" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    focusSelectedCity();
  } else if (e.code === "Slash" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    openHelpGuide();
  }
});
addEventListener("keyup", (e) => keys.delete(e.code));
function resetCameraInput() {
  keys.clear();
  touchPoints.clear();
  down = null;
  dragged = true;
}
addEventListener("blur", resetCameraInput);
const cardsStrip = $("#cards");
if (cardsStrip) {
  cardsStrip.addEventListener("wheel", (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      cardsStrip.scrollLeft += e.deltaY * 1.15;
      e.preventDefault();
    }
  }, { passive: false });
}
function togglePause() {
  if (campaignDefeated()) return showDefeat();
  if (navigation?.isActive()) return;
  paused = !paused;
  $("#pause").textContent = paused ? "▶" : "Ⅱ";
  $("#pause").setAttribute("aria-label", paused ? "繼續遊戲" : "暫停遊戲");
  $("#state").textContent = paused ? "作戰已暫停" : "作戰進行中";
  updateUI();
}
$("#pause").onclick = togglePause;
const savedSpeed = Number(gameStorage.getItem("warclash-speed"));
let simSpeed = [1, 2, 3].includes(savedSpeed) ? savedSpeed : 1;
const speedButton = $("#speedtoggle");
function applySimSpeed() {
  if (!speedButton) return;
  speedButton.textContent = simSpeed + "x";
  speedButton.classList.toggle("fast", simSpeed > 1);
  speedButton.setAttribute("aria-pressed", String(simSpeed > 1));
}
if (speedButton) {
  applySimSpeed();
  speedButton.onclick = () => {
    simSpeed = simSpeed === 1 ? 2 : simSpeed === 2 ? 3 : 1;
    gameStorage.setItem("warclash-speed", String(simSpeed));
    applySimSpeed();
    notify(simSpeed === 1 ? "已恢復 1x 標準速度。" : `已切換為 ${simSpeed}x 戰場加速。`);
  };
}
let ownedStrongholdCursor = 0;
function focusNextOwnedStronghold() {
  const owned = cities.filter((c) => c.owned && !c.uprising);
  if (!owned.length) {
    focus.set(base.x, 0, base.z);
    cameraUpdate();
    return;
  }
  owned.sort((a, b) => ((b.fortressTier ?? 1) - (a.fortressTier ?? 1)) || (Number(!!b.outpost) - Number(!!a.outpost)));
  const pick = owned[ownedStrongholdCursor % owned.length];
  ownedStrongholdCursor++;
  selectCity(pick.index);
  focusSelectedCity();
  notify(`已切換至我方重鎮：${pick.name}${pick.fortressTier >= 2 ? `（Lv.${pick.fortressTier}）` : pick.outpost ? "（軍事據點）" : ""}`);
}
if ($("#warstatus")) $("#warstatus").onclick = () => focusActiveFront();
const logistics = document.createElement("div");
logistics.className = "logistics";
logistics.id = "base-logistics";
logistics.innerHTML =
  '<label for="allowraids"><input id="allowraids" type="checkbox"> 允許敵方攻擊我的城市與基地</label><span id="raidstatus"></span><span id="powerinfo"></span><span id="supplyinfo"></span><span id="unitinfo"></span><span id="traininginfo" hidden></span><button id="quality">畫質：自動</button>';
$(".mission").append(logistics);
const endRecovery = document.createElement("button");
endRecovery.id = "endrecovery";
endRecovery.textContent = "提前解除整補保護";
endRecovery.hidden = true;
$("#raidstatus").after(endRecovery);
endRecovery.onclick = () => {
  if (time >= recoveryUntil) return;
  recoveryUntil = time;
  updateUI();
  save();
  notify(allowRaids ? "整補保護已解除，敵方可再次反攻。" : "整補期已結束。敵方反攻維持關閉。");
};
const demolishButton = document.createElement("button");
const demolishDialog = $("#demolish-dialog");
$("#keep-facility").onclick = () => demolishDialog.close();
demolishDialog.addEventListener("close", () => {
  if (!demolishDialog.open) demolitionTarget = null;
});
$("#confirm-demolish").onclick = () => {
  const building = demolitionTarget;
  demolishDialog.close();
  const index = buildings.indexOf(building);
  if (index < 0) return notify("此設施已不存在。");
  removeFacilityFoundation(building);
  scene.remove(building.mesh);
  buildings.splice(index, 1);
  cancel();
  updateUI();
  save();
  notify(`已拆除${buildSpecs[building.type].name}。`);
};
demolishButton.id = "demolish";
demolishButton.hidden = true;
$("#bp-focus")?.addEventListener("click", () => { if (selectedBuilding) { focus.set(selectedBuilding.x, 0, selectedBuilding.z); zoom = Math.min(zoom, 105); cameraUpdate(); } });
$("#bp-move")?.addEventListener("click", () => { if (selectedBuilding) startMoveBuilding(selectedBuilding); });
$("#bp-demolish")?.addEventListener("click", () => { if (selectedBuilding) openDemolishForBuilding(selectedBuilding); });
$("#bp-close")?.addEventListener("click", closeBuildingPanel);
$("#bp-rebuild")?.addEventListener("click", () => queueFacilityRebuild(selectedBuilding));
demolishButton.onclick = () => {
  const wasActive = demolishing;
  cancel();
  if (wasActive) return;
  demolishing = true;
  demolishButton.setAttribute("aria-pressed", "true");
  $("#cancel").hidden = false;
  notify("點選地圖上要拆除的設施，再確認拆除。");
};
const raidSetting = $("#allowraids");
const musterLabel = document.createElement("label");
musterLabel.htmlFor = "automuster";
musterLabel.innerHTML = '<input type="checkbox" id="automuster"> 自動招募及補充陸海空兵力';
logistics.append(musterLabel);
const musterStatus = document.createElement("span");
musterStatus.id = "musterstatus";
logistics.append(musterStatus);
const musterSetting = $("#automuster");
const garrisonLabel = document.createElement("label");
garrisonLabel.htmlFor = "autogarrison";
garrisonLabel.innerHTML = '<input type="checkbox" id="autogarrison"> 閒置部隊自動駐防';
logistics.append(garrisonLabel);
const garrisonSetting = $("#autogarrison");
let showIdleUnits = gameStorage.getItem("warclash-show-idle") === "1";
let hideOffscreenBattle = gameStorage.getItem("warclash-hide-offscreen") !== "0";
const offscreenLabel = document.createElement("label");
offscreenLabel.htmlFor = "hideoffscreenbattle";
offscreenLabel.innerHTML = '<input type="checkbox" id="hideoffscreenbattle"> 鏡頭外戰鬥不繪製（戰事照常）';
$(".logistics").append(offscreenLabel);
const offscreenToggle = $("#hideoffscreenbattle");
offscreenToggle.checked = hideOffscreenBattle;
offscreenToggle.onchange = () => {
  hideOffscreenBattle = offscreenToggle.checked;
  gameStorage.setItem("warclash-hide-offscreen", hideOffscreenBattle ? "1" : "0");
  cityLabelsDirty = true;
};
const idleLabel = document.createElement("label");
idleLabel.innerHTML = '<input type="checkbox" id="showidleunits"> 顯示待命與未參戰守軍（可能降低幀率）';
logistics.append(idleLabel);
const idleSetting = $("#showidleunits");
idleSetting.checked = showIdleUnits;
idleSetting.onchange = () => {
  showIdleUnits = idleSetting.checked;
  gameStorage.setItem("warclash-show-idle", showIdleUnits ? "1" : "0");
};
garrisonSetting.checked = autoGarrison;
garrisonSetting.onchange = () => {
  autoGarrison = garrisonSetting.checked;
  gameStorage.setItem("warclash-auto-garrison", autoGarrison ? "1" : "0");
};
musterSetting.checked = autoMuster;
musterSetting.onchange = () => {
  autoMuster = musterSetting.checked;
  gameStorage.setItem("warclash-auto-muster", autoMuster ? "1" : "0");
  updateUI();
};
raidSetting.checked = allowRaids;
raidSetting.onchange = () => {
  allowRaids = raidSetting.checked;
  if (allowRaids) {
    lastEnemy = time;
    notify("已允許敵方反攻。90 秒後，敵城駐軍可出擊。");
  } else {
    for (const unit of units) {
      if (unit.enemy && unit.mode === "raid") unit.mode = "raidRetreat";
    }
    notify("敵方反攻已停用，進攻中的部隊會撤離。");
  }
  updateUI();
  save();
};
const ls = document.createElement("style");
ls.textContent =
  ".logistics{margin-top:16px;display:flex;flex-direction:column;gap:8px;padding-top:13px;border-top:1px solid #ffffff25;font-size:11px;color:#d9e2cc}.logistics button{font-size:11px;padding:6px;align-self:flex-start}.logistics span{line-height:1.6}@media(max-width:560px){.logistics{max-width:145px;font-size:11px;margin-top:10px;gap:3px}.logistics button{pointer-events:auto}#unitinfo{display:none}}";
document.head.append(ls);
const savedQuality = gameStorage.getItem("warclash-quality");
let qualityMode = savedQuality === "1" ? 1 : savedQuality === "2" ? 2 : 0;
let autoLow = 0;
let renderDensity = devicePixelRatio;
function updateRenderResolution() {
  renderDensity = devicePixelRatio;
  const low = qualityMode === 1 || (qualityMode === 0 && autoLow);
  const limit = qualityMode === 0 && autoLow === 2
    ? 0.75 : low ? 1 : qualityMode === 2 ? 2 : 1.5;
  const ratio = Math.min(renderDensity, limit);
  if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
}
function applyQuality() {
  cityLabelsDirty = true;
  const low = qualityMode === 1 || (qualityMode === 0 && autoLow);
  updateRenderResolution();
  renderer.shadowMap.enabled = !low;
  document.body.classList.toggle("eco-ui", !!low);
  $("#quality").textContent = "畫質：" + [
    autoLow ? "自動（省效能）" : "自動",
    "省效能",
    "精細",
  ][qualityMode];
}
$("#quality").onclick = () => {
  qualityMode = (qualityMode + 1) % 3;
  gameStorage.setItem("warclash-quality", String(qualityMode));
  frames = 0;
  perf = 0;
  applyQuality();
};
applyQuality();
let helpWasPaused = false;
let helpReturnFocus = null;
function relocatePlayerCapitalIfNeeded() {
  const deadHq = buildings.find((b) => b.type === "hq" && b.hp <= 0);
  if (!deadHq) return false;
  // Can relocate capital to any remaining owned city (excluding uprising cities, prioritizing non-abandoned outposts)
  const fallback = cities
    .filter((c) => c.owned && c.hp > 0 && !c.uprising)
    .sort((a, b) => (Number(!b.abandoned) - Number(!a.abandoned)) || (Number(!!b.outpost) - Number(!!a.outpost)) || (b.hp - a.hp))[0]
    ?? resourceIslands.find((isl) => isl.controller === "player" && isl.outpost);
  if (!fallback) return false;
  if (fallback.abandoned) {
    fallback.abandoned = false;
    fallback.stability = Math.max(70, fallback.stability ?? 70);
  }
  const idx = buildings.indexOf(deadHq);
  if (idx >= 0) {
    scene.remove(deadHq.mesh);
    buildings.splice(idx, 1);
  }
  base.x = fallback.x;
  base.z = fallback.z;
  hqDefenseDamageUntil = 0;
  hqDefenseAttacker = hqDefenseContact = null;
  alliedDefenseCalls.delete(PLAYER_HQ_DEFENSE);
  manualDefenseCalls.delete(PLAYER_HQ_DEFENSE);
  defenseAiReplies.delete(PLAYER_HQ_DEFENSE);
  addBuilding("hq", fallback.x, fallback.z);
  logBattle(`首都轉移：原指揮部失守，已將新首都遷往 ${fallback.name}（${fallback.autonomous ? "自治城" : fallback.outpost ? "前線據點" : "佔領城"}）繼續作戰！`, "warn", fallback);
  notify(`新首都已轉移至 ${fallback.name}，戰役繼續！`);
  return true;
}
function campaignDefeated() {
  if (won) return false;
  if (buildings.some((building) => building.type === "hq" && building.hp <= 0)) {
    if (relocatePlayerCapitalIfNeeded()) return false;
    return true;
  }
  return false;
}

function restartCampaign() {
  if (!gameStorage.removeItem("warclash-save")) {
    notify("無法清除本機戰役，請檢查瀏覽器的儲存設定。");
    return;
  }
  gameStorage.removeItem("warclash-cloud-sync");
  gameStorage.removeItem("warclash-allow-raids");
  resetting = true;
  location.reload();
}

function showDefeat() {
  if (placement) cancel();
  paused = true;
  showHelp(false, false);
  $("#overlaytitle").textContent = "基地已失守。";
  $("#overlaytext").textContent = "敵軍摧毀了指揮中心。你可以重新部署，或關閉此視窗以備份戰役。";
  $("#begin").textContent = "重新部署";
  $("#begin").onclick = restartCampaign;
}
function setHelpSection(section = "play") {
  for (const key of ["play", "systems", "alliance"]) {
    $(`#help-${key}`).hidden = key !== section;
    $(`[data-help-section="${key}"]`)?.setAttribute("aria-pressed", String(key === section));
  }
  $("#help-content").scrollTop = 0;
}
function openHelpGuide(section = "play") {
  $("#overlaytitle").textContent = "戰役玩法指南";
  $("#overlaytext").textContent = "從開局操作到聯盟權限，依章節查閱。開啟指南會暫停戰場。";
  $("#begin").textContent = "返回戰場 →";
  $("#begin").onclick = closeHelp;
  showHelp();
  setHelpSection(section);
}
function showHelp(victory = false, showGuide = !victory) {
  const overlay = $("#overlay");
  if (overlay.hidden) {
    helpWasPaused = paused;
    helpReturnFocus = document.activeElement;
  }
  paused = true;
  resetCameraInput();
  $("#help-nav").hidden = !showGuide;
  $("#help-content").hidden = !showGuide;
  if (showGuide) setHelpSection("play");
  overlay.hidden = false;
  $("#closehelp").focus();
  if (victory) {
    $("#overlaytitle").textContent = "群島已統一。";
    $("#overlaytext").textContent =
      `你已控制 ${cities.length} 座城鎮與四個國家。可以繼續建設，或重新開始戰役。`;
  }
}
function closeHelp() {
  $("#overlay").hidden = true;
  paused = helpWasPaused;
  gameStorage.setItem("warclash-seen", "1");
  if (helpReturnFocus?.isConnected && helpReturnFocus !== document.body)
    helpReturnFocus.focus();
  else $("#help").focus();
  helpReturnFocus = null;
}
for (const button of $("#help-nav").querySelectorAll("button"))
  button.onclick = () => setHelpSection(button.dataset.helpSection);
$("#overlay").addEventListener("keydown", (event) => {
  if (event.key === "Escape" || (event.code === "Slash" && !event.ctrlKey && !event.metaKey && !event.altKey)) {
    event.preventDefault();
    event.stopPropagation();
    closeHelp();
  } else if (event.key === "Tab") {
    event.preventDefault();
    const controls = [$("#closehelp"), ...$("#help-nav").querySelectorAll("button"), $("#help-content"), $("#begin")]
      .filter((control) => control && !control.closest("[hidden]"));
    if (!controls.length) return;
    const current = controls.indexOf(document.activeElement);
    const index = current < 0 ? (event.shiftKey ? controls.length - 1 : 0) :
      (current + (event.shiftKey ? -1 : 1) + controls.length) % controls.length;
    controls[index].focus();
  }
});
$("#help").onclick = () => openHelpGuide();
$("#closehelp").onclick = closeHelp;
$("#begin").onclick = closeHelp;
$("#reset").onclick = () => {
  showHelp(false, false);
  $("#overlaytitle").textContent = "重新開始戰役？";
  $("#overlaytext").textContent = "這會清除本機存檔，重新建立基地與軍隊。";
  $("#begin").textContent = "確認重新開始";
  $("#begin").onclick = restartCampaign;
};
function resourceIslandIncome() {
  let sum = 0;
  for (let i = 0; i < resourceIslands.length; i++) {
    const isl = resourceIslands[i];
    if (isl.controller === "player") sum += isl.bonusIncome;
    else if (isl.controller === "ally") sum += Math.round(isl.bonusIncome * 0.6);
  }
  return sum;
}
function alliedSharedIncome() {
  let sum = 0;
  for (let i = 0; i < cities.length; i++) {
    if (activePlayerAlly(cities[i])) sum += 8;
  }
  return sum;
}
function income() {
  return (
    resourceIslandIncome() +
    alliedSharedIncome() +
    24 +
    buildings.filter((b) => b.type === "refinery" && b.hp > 0).length * 14 +
    cities.reduce((sum, city) => sum + (city.owned ? cityTaxIncome(city, false, false) : 0), 0)
  );
}
function setText(el, val) {
  if (el && el.textContent !== val) el.textContent = val;
}
const FORT_REPAIR_QUIET = 12;
const FORT_REPAIR_COST = 25;
const FORT_REPAIR_SHARE = 0.3;
function fortWorkshopState(c, poweredSet) {
  const working = f => f.type === "repair" && f.hp > 0;
  if (!c.facilities.some(working)) return "維修站停用";
  // AI 城不使用玩家的總部電網；本城基本救援站亦不耗電。
  if (c.owned && !c.facilities.some(f => working(f) && poweredSet.has(f))) return "維修站缺電";
  return "";
}
function advanceFortRepair(c, dt, getPower) {
  if (c.abandoned || c.uprising || c.maxfort <= 0 || c.fort >= c.maxfort - 1e-6) {
    c.fortRepairElapsed = undefined;
    c.fortRepairPause = "";
    c.rebuildDelay = 0;
    return;
  }
  const recent = time - (c.lastFortAssaultAt ?? -Infinity) < 2 || (c.alliedDefenseDamageUntil ?? 0) > time;
  const nearPlayers = !c.owned && !playerAllied(c) && queryCombatGrid(friendlyGrid, c.x, c.z, 35)
    .some(u => !u.dead && !u.disabled && u.target === c.index &&
      (u.mode === "attack" || u.mode === "suppress") && !isProtectedNeighborContact(c,u));
  const rivalAttacking = queryCombatGrid(enemyGrid, c.x, c.z, 35).some(u =>
    !u.dead && !u.disabled && u.target === c.index &&
    (c.owned ? !playerAllied(unitBorderHome(u)) && (u.mode === "rivalAttack" || u.mode === "raid" && allowRaids) :
      u.mode === "rivalAttack" && !canSupportCity(c, unitBorderHome(u))));
  const activelyAttacked = !!nearPlayers || rivalAttacking;
  const underPressure = recent || activelyAttacked;
  const quiet = c.rebuildDelay ?? 0;
  c.rebuildDelay = underPressure ? 0 : Math.min(FORT_REPAIR_QUIET, quiet + dt);
  const battleLabel = activelyAttacked ? (c.owned ? "遭敵軍攻擊" : "交戰中") :
    recent ? "剛受攻擊，確認停火中" : "";
  const stop = underPressure ? battleLabel
    : c.rebuildDelay < FORT_REPAIR_QUIET ? `停火等待 ${Math.ceil(FORT_REPAIR_QUIET-c.rebuildDelay)} 秒`
    : fortWorkshopState(c,c.owned ? getPower() : null) ||
      (c.stock < FORT_REPAIR_COST / FORT_REPAIR_SECONDS * 0.25 ? "本城庫存不足" : "");
  c.fortRepairPause = stop;
  if (stop) return;
  const remaining = FORT_REPAIR_SECONDS - (c.fortRepairElapsed ?? 0);
  const rate = c.maxfort * FORT_REPAIR_SHARE / FORT_REPAIR_SECONDS;
  const perSec = FORT_REPAIR_COST / FORT_REPAIR_SECONDS;
  const work = Math.min(dt, Math.max(0, dt - (FORT_REPAIR_QUIET - quiet)), remaining, (c.maxfort - c.fort) / rate, c.stock / perSec);
  if (work <= 0) return;
  if (c.fortRepairElapsed == null) c.fortRepairElapsed = 0;
  c.stock = Math.max(0,c.stock - work * perSec);
  c.fort += work * rate;
  c.fortRepairElapsed += work;
  c.defMesh.visible = c.scouted || c.owned;
  if (c.fortRepairElapsed >= FORT_REPAIR_SECONDS - 1e-6 || c.fort >= c.maxfort - 1e-6) {
    c.fort = Math.min(c.maxfort,c.fort);
    c.fortRepairElapsed = undefined;
    c.lastFortRepairAt = time;
    if (c.scouted || c.owned) logBattle(`${c.name}維修站完成一段工事修復，已使用本城庫存。`, "info", c);
  }
}
function updateFortRepairReadout(city) {
  const note = $("#fortdetail");
  const present = !!city && city.maxfort > 0 && (city.owned || city.scouted);
  note.hidden = !present;
  if (!present) return;
  const busy = city.fortRepairElapsed != null;
  const complete = city.fort >= city.maxfort - 1e-6;
  const cannot = city.uprising ? "叛變中" : city.abandoned ? "無人管理" : "";
  const pause = cannot || city.fortRepairPause;
  const progress = busy ? ` · 自動施工 ${Math.floor(city.fortRepairElapsed / FORT_REPAIR_SECONDS * 100)}%` : "";
  const recent = (city.lastFortRepairAt ?? -Infinity) + 8 > time;
  const stock = city.owned && !complete ? ` · 本城庫存 ${Math.floor(city.stock)}` : "";
  const state = pause && !complete ? ` · ${busy ? "暫停：" : ""}${pause}` :
    recent ? " · 維修站完成一段修復" : !complete && !busy ? " · 符合條件後自動修復" : "";
  setText(note, `工事耐久 ${Math.ceil(city.fort)}／${city.maxfort}${progress}${state}${stock}`);
}
function updateFortRepairLabels() {
  for (const c of cities) {
    const badge = c.fortRepairBadge;
    if (!badge) continue;
    const visible = (c.owned || c.scouted) && c.fortRepairElapsed != null;
    badge.hidden = !visible;
    if (visible) {
      const percent = Math.floor(c.fortRepairElapsed / FORT_REPAIR_SECONDS * 100);
      setText(badge, c.fortRepairPause ? `工事暫停 ${percent}%` : `工事修復 ${percent}%`);
    }
  }
}
function updateUI() {
  if (selectedBuilding) openBuildingPanel(selectedBuilding);
  if (!selectedResourceIsland) updateFortRepairReadout(cities[selected]);
  updateFortRepairLabels();
  updateBuildingCounts();
  showCityGroundTraining(selectedResourceIsland ? null : cities[selected]);
  const island = selectedResourceIsland;
  const voyage = playerVoyageStatus(island ? resourceIslands.indexOf(island) : selected, !!island);
  if (voyage && (island || !cities[selected]?.owned)) setText($("#attackhint"), voyage);
  else if (!island && attackOrders.get(selected)?.status) setText($("#attackhint"), attackOrders.get(selected).status);
  if (alliedDefenseCalls.size || visibleDefenseCity != null) refreshPlayerDefenseInvite();
  if (tab === "alliance") renderAllianceTab();
  locateInfantry.hidden = !latestDeployedInfantry || latestDeployedInfantry.dead;
  const p = computePowerAllocation();
  const hasPower = p.available >= p.used;
  const hasCamp = hasRecruitmentCamp();
  musterStatus.textContent = !autoMuster ? "自動補兵已關閉"
    : paused ? "自動補兵暫停 · 請繼續遊戲"
    : `${musterProgress || "準備補充陸海空兵力"} · 預備役 ${recruits}/${reserveLimit}`;
  setText($("#powerlevel"), `${p.used} / ${p.available}${hasPower ? "" : ` · ${p.offlineCount}設施停機`}`);
  $("#hud-power").classList.toggle("power-shortage", !hasPower);
  $("#hud-power").title = hasPower
    ? `供電正常：所有 ${p.onlineCount} 座耗電設施運作中`
    : `電力不足：採分級供電，${p.onlineCount} 座高優先設施繼續運作，${p.offlineCount} 座低優先設施暫時停機`;
  setText($("#hudsupply"), String(Math.floor(supplyStock)));
  $("#hud-supply")?.classList.toggle("supply-low", supplyStock < 200);
  setText($("#hudfuel"), String(Math.floor(fuelStock)));
  $("#hud-fuel")?.classList.toggle("fuel-low", fuelStock < 40);
  setText($("#hudrecruits"), `${recruits}/${reserveLimit}`);
  const nukeBtn = $("#nukesubdev");
  const bribeBtn = $("#piratebribe");
  if (nukeBtn) {
    nukeBtn.hidden = playerNukeSubUnlocked;
    if (!playerNukeSubUnlocked) {
      const plan = nuclearDevelopmentPlan();
      nukeBtn.title = alliedNuclearDevelopmentStatus(plan);
      const action = plan.allied ? "核潛聯合開發" : plan.eligible ? "核潛自行研發" : "核潛開發";
      setText(nukeBtn, `${action} $900 · 佔領 ${Math.min(2,plan.held)}/2`);
    }
  }
  if (bribeBtn) {
    const hasPirate = resourceIslands.some((isl) => isl.inhabitant === "pirate" && isl.controller === "pirate" && !isl.bribed);
    bribeBtn.hidden = !hasPirate;
  }
  const gOps = $("#globalops");
  if (gOps) gOps.hidden = (!nukeBtn || nukeBtn.hidden) && (!bribeBtn || bribeBtn.hidden);
  const warEl = $("#warstatus");
  if (warEl) {
    const activeFronts = activePlayerAttackOrderCount() + [...rivalMissions.values()].filter((m) => m.phase === "attack").length;
    if (activeFronts > 0 || playerWarDuration > 30) {
      const warScale = 1 + Math.min(2.0, Math.max(0, playerWarDuration - 180) / 240);
      const durTxt = playerWarDuration > 30 ? ` · 持久戰 ${Math.floor(playerWarDuration)}s（${warScale.toFixed(1)}x）` : "";
      setText(warEl, `活躍戰線 ${activeFronts} 條${durTxt}`);
      warEl.hidden = false;
    } else {
      warEl.hidden = true;
    }
  }
  $("#powerinfo").textContent =
    "電力 " +
    p.used +
    " / " +
    p.available +
    (hasPower ? " · 正常" : " · 供電不足");
  const hq = operationalBuildings().find((building) => building.type === "hq");
  const recoverySeconds = Math.ceil(recoveryUntil - time);
  endRecovery.hidden = recoverySeconds <= 0;
  $("#supplyinfo").textContent =
    "彈藥庫存 " +
    Math.floor(supplyStock) +
    " · 基地耐久 " +
    Math.max(0, Math.ceil(hq?.hp ?? 0)) + (hq ? ` / ${hq.max}` : "");
  $("#raidstatus").textContent = !allowRaids ? "攻擊保護已啟用"
    : recoverySeconds > 0 ? `整補保護剩 ${recoverySeconds} 秒`
    : raidActive ? "敵方部隊行動中"
    : time - lastEnemy < 90 ? `準備時間剩 ${Math.ceil(90 - (time - lastEnemy))} 秒`
    : "敵方駐軍可出擊";
  if (recoverySeconds > 0) $("#supplyinfo").textContent += ` · 整補剩 ${recoverySeconds} 秒`;
  if (recoverySeconds > 0 && hq?.hp > 0 && hq.hp < hq.max) {
    $("#supplyinfo").textContent += " · 基地修復中";
  }
  const recruitStatus = recruitTimer <= 0
    ? (hasCamp ? "招募 6 人 $120" : "建營並招募 $340")
    : !hasCamp ? `重建訓練營 $${buildSpecs.camp.cost} · 續招募`
    : !hasPower ? "招募暫停：缺電"
    : paused ? "招募暫停：請繼續遊戲"
    : `招募剩 ${Math.ceil(recruitTimer)} 秒`;
  recruitButton.textContent = `預備役 ${recruits} · ${recruitStatus}`;
  const friendly = units.filter((u) => !u.enemy && !u.dead);
  const nuclearRoster = playerNukeSubUnlocked ? nuclearSubRosterLabel(friendly) : "";
  const ownCombatants = friendly.filter(u => !u.allyTroop && u.autonomousHome == null &&
    isCombatRosterType(u.type) && specs[u.type]?.damage > 0);
  const available = ownCombatants.filter(u => u.mode === "idle" && u.guardCity == null &&
    !u.ferry && !u.ferryStage && !u.allianceOrderLocked && readyToFight(u)).length;
  const disabled = ownCombatants.filter(unitIncapacitated).length;
  const servicing = ownCombatants.filter(u => !unitIncapacitated(u) &&
    (["resupply","repair"].includes(u.mode) || u.hp <= u.max * 0.35 || u.ammo < 1)).length;
  const recovery = friendly.filter(u => u.type === "recovery").length;
  setText($("#unitinfo"),
    `待命可用 ${available} 支 · 失能 ${disabled} 支 · 傷損/整補 ${servicing} 支` +
    (recovery ? ` · 後勤救援 ${recovery} 台` : "") +
    (friendly.some((u) => u.allyTroop) ? ` · 盟軍 ${friendly.filter((u) => u.allyTroop).length}` : "") +
    (nuclearRoster ? ` · 核潛艦 ${nuclearRoster}` : ""));
  const trainingInfo = $("#traininginfo");
  trainingInfo.hidden = training.length === 0;
  if (training.length) {
    const available = training.find(trainingReady);
    const next = available ?? training[0];
    const seconds = Math.ceil(next.remaining / trainingRate(next));
    const status = !available ? trainingBlockedText(next)
      : seconds > 0 ? `剩 ${seconds} 秒${Number.isInteger(next.facilityCity) ? " · 城市設施加速" : ""}` : "等待部署空間";
    trainingInfo.textContent = `訓練 ${training.length} · ${specs[next.type].name} ${status}`;
  }
  setText($("#money"), Math.floor(money).toLocaleString());
  setText($("#income"), "+" + incomeAmount(income()));
  setText($("#army"), friendlyCount() + " / " + armyLimit());
  setText($("#armyready"), String(available));
  setText($("#armydisabled"), String(disabled));
  let n = 0;
  for (let i = 0; i < cities.length; i++) if (cities[i].owned) n++;
  setText($("#progress"), n + " / " + cities.length);
  const pct = ((n / cities.length) * 100).toFixed(2) + "%";
  const pb = $("#progressbar");
  if (pb && pb.style.width !== pct) pb.style.width = pct;
  const nationEl = $("#nationprogress");
  if (nationEl) {
    const progress = new Map([...campaignRegionLabels.keys()].map((region) => [region, [0, 0]]));
    for (let i = 0; i < cities.length; i++) {
      const region = campaignCityRegions[i];
      const counts = progress.get(region) ?? [0, 0];
      if (!progress.has(region)) progress.set(region, counts);
      counts[1]++;
      if (cities[i].owned) counts[0]++;
    }
    const html = [...progress].map(([region, [owned, total]]) => {
      const label = campaignRegionLabels.get(region) ?? "其他開局地區";
      const done = total > 0 && owned === total;
      return `<span class="nation-chip${done ? " done" : ""}"><b>${label}</b><span>${owned}/${total}</span></span>`;
    }).join("");
    if (nationEl.dataset.snap !== html) {
      nationEl.dataset.snap = html;
      nationEl.innerHTML = html;
    }
  }
  setText($("#clock"), `${Math.floor(time / 60).toString().padStart(2, "0")}:${Math.floor(time % 60).toString().padStart(2, "0")}`);
  const nextEnemy = n < cities.length && cities.find((city) => !city.owned && !playerAllied(city));
  setText($("#objective"), n === cities.length
    ? "戰役完成：四國全境已控制"
    : nextEnemy ? `目標：偵查並佔領${nextEnemy.name}` : "目前無敵對城市，未直轄城市均為盟城");
  updateTarget();
}
let resetting = false,
  saveWarning = false;
let loadedCampaign = false;
let upgradedGarrisons = false;
let reinforcedGarrisons = false;
let coastalFerriesProvisioned = false;
let loadedCityCount = 0;
function save() {
  if (resetting) return;
  try {
    const savedUnits = units.filter((unit) => !unit.dead);
    const savedUnitIndex = new Map(savedUnits.map((unit, index) => [unit, index]));
    const savedBuildingIndex = new Map(buildings.map((building, index) => [building, index]));
    gameStorage.setItem(
      "warclash-save",
      JSON.stringify({
        version: 3,
        campaignLayout,
        garrisonRoster: 3,
        rivalMissions: [...rivalMissions.values()].map(({ source, target, phase, deadline, startedAt, attritionSpent, lastExchange, playerTarget, alliedJoint }) =>
          ({ source, target, phase, deadline, startedAt, attritionSpent, lastExchange, playerTarget, alliedJoint })), nextRivalCheck,
        playerAlliance, allianceOffer, nextPlayerOffer, nextWorldAllianceFoundingAt,
        allianceDiplomacy: { player: playerDiplomacy, ai: [...aiDiplomacy], reviewAt: nextDiplomacyReview },
        allyOffensiveInvite: activeAllyInvite(allyOffensiveInvite) ? allyOffensiveInvite : undefined,
        manualDefenseCalls: [...manualDefenseCalls].filter(alliedDefenseCallActive),
        hqDefenseDamageUntil: hqDefenseDamageUntil > time ? hqDefenseDamageUntil : undefined,
        alliedDefenseCalls: [...alliedDefenseCalls].filter(([, until]) => until > time),
        defensePlayerReplies: [...defensePlayerReplies].filter(([index, until]) =>
          until > time && alliedDefenseCalls.get(index) === until),
        view: { x: focus.x, z: focus.z, yaw, zoom, selected, overview: overviewActive },
        scoutTimers,
        playerVoyageReports: [...playerVoyageReports],
        attackOrders: [...attackOrders].map(([target, { limit, expedite, voyageFailed }]) =>
          ({ target, limit, expedite: !!expedite, voyageFailed: voyageFailed === true || undefined })),
        lastEnemy,
        recruits, recruitTimer, recoveryUntil, raidActive, allowRaids,
        training: training.map(({ type, remaining, facility, facilityCity }) =>
          ({ type, remaining, facility, facilityCity })),
        formations: formations.filter((formation) => !formation.launched)
          .map(({ id, t }) => ({ id, t })),
        upgradeLevel,
        supplyStock,
        fuelStock,
        money,
        time,
        basePos: { x: base.x, z: base.z },
        playerNukeSubUnlocked,
        playerDieselSubAutoDeployed,
        pirateBribedByPlayer,
        pirateBribeUntil,
        playerCityName,
        playerWarDuration,
        extinctNations: [...extinctNations],
        activeAllianceVotes: [...activeAllianceVotes.values()].map((vote) => ({
          allianceId: vote.allianceId, type: vote.type, initiatorId: vote.initiatorId,
          targetCityIndex: vote.targetCityIndex, startedAt: vote.startedAt, deadline: vote.deadline,
          candidateIndices: vote.options.map((o) => o.targetIndex).filter(Number.isInteger),
          leaderCandidateIds: vote.type === "leader" ? vote.options.map((o) => o.leaderId) : undefined,
          roster: vote.voterRoster.map(({id,weight}) => ({id,weight})),
          votes: vote.votes, pending: vote.pending,
        })),
        allianceJointOrders: [...allianceJointTargets].map(([allianceId, {targetIndex, startedAt, lastProgressAt}]) =>
          ({allianceId, targetIndex, startedAt, lastProgressAt})),
        allianceGovernance: [...allianceGovernance.entries()].map(([id, g]) => ({ id, name: g.name, mode: g.mode, leaderId: g.leaderId ?? g.leaderIndex ?? null, leaderIndex: g.leaderIndex, lastAttackVoteAt: g.lastAttackVoteAt ?? -9999, lastConstitutionalVoteAt: g.lastConstitutionalVoteAt ?? -9999 })),
        emergentCount,
        dynastyCount,
        resourceIslandsState: resourceIslands.map(({
          name, inhabitant, controller, loyalty, bribed, bribeUntil, outpost, aiControllerIndex, contested,
          garrisonSupply, pirateShoreHp, specialCache, recontestAt,
        }) => ({
          name, inhabitant, controller, loyalty, bribed: !!bribed, bribeUntil: Number.isFinite(bribeUntil) ? bribeUntil : 0,
          outpost: !!outpost, aiControllerIndex, contested: contested || undefined,
          garrisonSupply, pirateShoreHp, specialCache, recontestAt,
        })),
        buildings: buildings.map(({ type, x, z, hp, ammo, supplyLane, rescueBuild, rebuildRemaining }) => ({
          supplyLane,
          rescueBuild,
          rebuildRemaining,
          type,
          x,
          z,
          hp,
          ammo,
        })),
        cities: cities.map(({ hp, fort, owned, playerConquered, scouted, stock, stability, uprising, uprisingCapture, alliedDefenseDamageUntil, autonomousAlertUntil, allianceId, rebuildDelay, fortRepairElapsed, lastFortAssaultAt, reserveRoster, cityTraining, requiresRescout, outpost, outpostRecruitAt, formerAllianceId, sharedBy, abandoned, autonomous, elevatedAlly, demoteDefiance, nation, aiOutpost, aiSubordinate, aiElevatedAlly, sovereignCity, isRelocatedCapital, nukeSubUnlocked, fortressTier, dynastyName, maritimePower, customName, lastDemoteVoteAt, facilities, aiFacilityWork }) => ({
          hp,
          fort,
          owned,
          playerConquered: !!playerConquered,
          scouted,
          stock,
          stability,
          uprising,
          uprisingCapture: uprising ? uprisingCapture ?? 0 : undefined,
          alliedDefenseDamageUntil: alliedDefenseDamageUntil > time ? alliedDefenseDamageUntil : undefined,
          autonomousAlertUntil: owned && autonomous && autonomousAlertUntil > time
            ? autonomousAlertUntil : undefined,
          allianceId,
          rebuildDelay,
          fortRepairElapsed,
          lastFortAssaultAt: lastFortAssaultAt >= 0 && time-lastFortAssaultAt < 2 ? lastFortAssaultAt : undefined,
          reserveRoster,
          cityTraining: cleanCityTraining(cityTraining),
          requiresRescout,
          outpost, outpostRecruitAt, autonomous, elevatedAlly: !!elevatedAlly, demoteDefiance: !!demoteDefiance,
          lastDemoteVoteAt: Number.isFinite(lastDemoteVoteAt) && lastDemoteVoteAt >= 0 ? lastDemoteVoteAt : undefined,
          nation, aiOutpost: !!aiOutpost, aiSubordinate: !!aiSubordinate, aiElevatedAlly: !!aiElevatedAlly, sovereignCity: Number.isInteger(sovereignCity) ? sovereignCity : undefined, isRelocatedCapital: !!isRelocatedCapital, nukeSubUnlocked: !!nukeSubUnlocked,
          fortressTier: fortressTier ?? 1, dynastyName: dynastyName || undefined, maritimePower: !!maritimePower, customName: customName || undefined,
          facilities: facilities.map(({ type, hp, ammo, aiSite, supplyLane, rescueBuild }) => ({ type, hp, ammo, aiSite, supplyLane, rescueBuild })),
          aiFacilityWork: aiFacilityWork?.openSite ? {
            ...aiFacilityWork, builder: undefined,
            builderIndex: aiFacilityWork.builder?.mode === "campWork" && !aiFacilityWork.builder.disabled
              ? savedUnitIndex.get(aiFacilityWork.builder) : undefined,
          } : aiFacilityWork,
          formerAllianceId,
          sharedBy,
          abandoned,
        })),
        units: savedUnits
          .map(
            ({
              safePassageUntil,
              mesh,
              airOperation,
              altitude,
              rtb,
              type,
              enemy,
              allyTroop,
              allyHome,
              autonomousHome,
              releasedAutonomous,
              jointOccupation,
              alliedReserve,
              alliedReserveLockedUntil,
              allianceOrderLocked,
              allianceOrderId,
              x,
              z,
              hp,
              target,
              mode,
              ammo,
              disabled,
              reserve,
              unloaded,
              formation,
              resumeTarget,
              raidGroup,
              reserveCity,
              originCity,
              fuel,
              launchCarrier,
              recoveryTransport,
              recoveryStationKey,
              supplyStationId,
              recoveryMission,
              rescueRefuge,
              alliedRepairCity,
              rescueTruck,
              rescueVictim,
              rescuePickup,
              guardCity,
              guardAnchor,
              rally,
              rallyX,
              rallyZ,
              tow,
              ferry,
              ferryStage,
              ferrySupport,
              ferryJointOrderId,
              aiIslandExpedition,
              ferryDestination,
              ferryIsland,
              ferryOriginCity,
              ferryManifestSize,
              ferryLeftAshore,
              resourceTarget,
              sharedAlliedNukeSub,
              originNation,
              kills,
              vetLevel,
            }) => ({
              type,
              enemy,
              allyTroop,
              allyHome,
              autonomousHome,
              releasedAutonomous: !enemy && releasedAutonomous === true ? true : undefined,
              jointOccupation,
              alliedReserve,
              alliedReserveLockedUntil,
              allianceOrderLocked,
              allianceOrderId,
              safePassageUntil: safePassageUntil > time ? safePassageUntil : undefined,
              x,
              z,
              hp,
              target,
              mode,
              ammo,
              disabled,
              reserve,
              unloaded: !!unloaded,
              formation: formation ?? null,
              resumeTarget: resumeTarget ?? null,
              raidGroup: raidGroup ?? null,
              reserveCity,
              originCity,
              fuel: Number.isFinite(fuel) && specs[type].domain === "air" ? fuel : undefined,
              launchCarrierIndex: savedUnitIndex.get(launchCarrier),
              aircraftOperation: specs[type].domain === "air" ?
                serializeAirOperation(airOperation, altitude, rtb, savedUnitIndex, savedBuildingIndex) : undefined,
              carrierYaw: type === "carrier" && Number.isFinite(mesh.rotation.y) ?
                mesh.rotation.y % (2 * Math.PI) : undefined,
              sharedAlliedNukeSub: sharedAlliedNukeSub || undefined,
              originNation: originNation || undefined,
              kills: kills || 0,
              vetLevel: vetLevel || 0,
              recoveryTransport: recoveryTransport || undefined,
              recoveryStationKey: type === "recovery" ? recoveryStationKey : undefined,
              supplyStationId: type === "truck" ? supplyStationId : undefined,
              recoveryMission: recoveryMission || undefined,
              rescueRefuge: recoveryMission && enemy ? rescueRefuge : undefined,
              alliedRepairCity: !enemy && Number.isInteger(alliedRepairCity) ? alliedRepairCity : undefined,
              rescueTruckIndex: savedUnitIndex.get(rescueTruck),
              rescueVictimIndex: savedUnitIndex.get(rescueVictim),
              rescuePickup,
              guardCity: guardCity >= 0 ? guardCity : undefined,
              guardPostX: guardAnchor?.home === cities[guardCity] ? guardAnchor?.x : undefined,
              guardPostZ: guardAnchor?.home === cities[guardCity] ? guardAnchor?.z : undefined,
              rally: !!rally,
              rallyX,
              rallyZ,
              towIndex: savedUnitIndex.get(tow),
              towAttached: tow?.towing || undefined,
              ferryIndex: savedUnitIndex.get(ferry),
              ferryStage,
              ferrySupport: ferrySupport === true || undefined,
              ferryJointOrderId,
              aiIslandExpedition: aiIslandExpedition === true || undefined,
              ferryDestination,
              ferryIsland,
              ferryOriginCity: Number.isInteger(ferryOriginCity) ? ferryOriginCity : undefined,
              ferryManifestSize,
              ferryLeftAshore,
              resourceGuardIsland: resourceTarget && (!enemy || specs[type].domain === "land" &&
                (mode === "guard" || mode === "disabled")) ? resourceIslands.indexOf(resourceTarget) : undefined,
            }),
          ),
      }),
    );
    if (!gameStorage.persistent && !saveWarning) {
      saveWarning = true;
      notify("本機儲存空間不可用，進度暫存於記憶體；離開前請上傳雲端存檔。");
    }
  } catch {
    notify("本機存檔失敗，請上傳雲端以保留進度。");
  }
}
function loadCampaignState(s) {
  if (
    s &&
    s.version === 3 &&
    savedCampaignLayout(s) === campaignLayout &&
    (!worldCampaign || s.cities?.length === 84) &&
    Array.isArray(s.buildings) &&
    Array.isArray(s.cities) && [legacyCityCount, 20, 28, 32, 36, 60, cities.length].includes(s.cities.length)
  ) {
    time = Number.isFinite(s.time) && s.time >= 0 ? s.time : 0;
    nextWorldAllianceFoundingAt = Number.isFinite(s.nextWorldAllianceFoundingAt) ?
      clamp(s.nextWorldAllianceFoundingAt, time, time + 45) : Math.max(45, time);
    money = s.money;
    supplyStock = s.supplyStock ?? 900;
    fuelStock = Number.isFinite(s.fuelStock) ? s.fuelStock : 600;
    if (s.basePos && Number.isFinite(s.basePos.x) && Number.isFinite(s.basePos.z)) {
      base.x = s.basePos.x;
      base.z = s.basePos.z;
    }
    playerNukeSubUnlocked = s.playerNukeSubUnlocked === true;
    playerDieselSubAutoDeployed = s.playerDieselSubAutoDeployed === true;
    pirateBribedByPlayer = s.pirateBribedByPlayer === true;
    pirateBribeUntil = Number.isFinite(s.pirateBribeUntil) ? s.pirateBribeUntil : (pirateBribedByPlayer ? time + PIRATE_BRIBE_DURATION : 0);
    playerCityName = sanitizeCustomName(s.playerCityName, 12) || "我軍總部";
    playerWarDuration = Number.isFinite(s.playerWarDuration) ? Math.max(0, s.playerWarDuration) : 0;
    extinctNations.clear();
    if (Array.isArray(s.extinctNations)) s.extinctNations.forEach((n) => typeof n === "string" && extinctNations.add(n));
    allianceGovernance.clear();
    if (Array.isArray(s.allianceGovernance)) {
      for (const g of s.allianceGovernance) {
        if (g && Number.isInteger(g.id) && (g.mode === "hegemony" || g.mode === "federation")) {
          const lid = g.leaderId === "player" ? "player" : (Number.isInteger(g.leaderId) ? g.leaderId : (Number.isInteger(g.leaderIndex) ? g.leaderIndex : null));
          const gName = sanitizeCustomName(g.name, 14) || generateUniqueAllianceName();
          allianceGovernance.set(g.id, { name: gName, mode: g.mode, leaderId: lid, leaderIndex: Number.isInteger(lid) ? lid : null, lastVoteAt: time, lastAttackVoteAt: Number.isFinite(g.lastAttackVoteAt) ? g.lastAttackVoteAt : -9999, lastConstitutionalVoteAt: Number.isFinite(g.lastConstitutionalVoteAt) ? g.lastConstitutionalVoteAt : -9999 });
        }
      }
    }
    emergentCount = Number.isInteger(s.emergentCount) ? s.emergentCount : 0;
    dynastyCount = Number.isInteger(s.dynastyCount) ? s.dynastyCount : 0;
    if (Array.isArray(s.resourceIslandsState)) {
      s.resourceIslandsState.forEach((savedIsl, idx) => {
        const isl = resourceIslands[idx];
        if (!isl || !savedIsl) return;
        if (["empty", "pirate", "indigenous"].includes(savedIsl.inhabitant)) isl.inhabitant = savedIsl.inhabitant;
        if (["neutral", "player", "ally", "enemy", "pirate"].includes(savedIsl.controller)) isl.controller = savedIsl.controller;
        if (Number.isFinite(savedIsl.loyalty)) isl.loyalty = clamp(savedIsl.loyalty, 0, 100);
        isl.bribed = savedIsl.bribed === true;
        isl.bribeUntil = Number.isFinite(savedIsl.bribeUntil) ? Math.max(0, savedIsl.bribeUntil) : 0;
        isl.outpost = savedIsl.outpost === true;
        isl.aiControllerIndex = isl.controller === "enemy"
          ? savedIsl.aiControllerIndex ?? savedIsl.occupyingCity : undefined;
        isl.contested = savedIsl.contested === true;
        isl.garrisonSupply = Number.isFinite(savedIsl.garrisonSupply) ? clamp(savedIsl.garrisonSupply, 0, 30) : undefined;
        isl.pirateShoreHp = Number.isFinite(savedIsl.pirateShoreHp) ? clamp(savedIsl.pirateShoreHp, 0, PIRATE_SHORE_HP)
          : worldCampaign && isl.inhabitant === "pirate" ? PIRATE_SHORE_HP : undefined;
        isl.specialCache = (isl.id === "ruins" || isl.id === "pirate") ? Number.isFinite(savedIsl.specialCache)
          ? clamp(savedIsl.specialCache, 0, isl.id === "ruins" ? 80 : 45) : (isl.id === "ruins" ? 80 : 45) : undefined;
        isl.recontestAt = Number.isFinite(savedIsl.recontestAt) ? clamp(savedIsl.recontestAt, 0, time + 80) : undefined;
        updateSmallIslandLabel(isl);
      });
    }
    for (let j = 0; j < (s.upgradeLevel ?? 0); j++) applyUpgrade(false);
    nextCityEconomy = (Math.floor(time / cityEconomyInterval) + 1) * cityEconomyInterval;
    lastEnemy = s.lastEnemy ?? 0;
    recruits = Number.isInteger(s.recruits) ? clamp(s.recruits, 0, 60) : 12;
    recruitTimer = Number.isFinite(s.recruitTimer) ? clamp(s.recruitTimer, 0, 18) : 0;
    recoveryUntil = Number.isFinite(s.recoveryUntil) ? s.recoveryUntil : 0;
    raidActive = s.raidActive === true;
    allowRaids = typeof s.allowRaids === "boolean"
      ? s.allowRaids : gameStorage.getItem("warclash-allow-raids") === "1";
    raidSetting.checked = allowRaids;
    playerVoyageReports.clear();
    for (const [key, report] of cleanPlayerVoyageReports(s.playerVoyageReports)) playerVoyageReports.set(key, report);
    if (Array.isArray(s.attackOrders)) {
      for (const { target, limit, expedite, voyageFailed } of s.attackOrders.filter(Boolean)) {
        if (Number.isInteger(target) && target >= 0 && target < s.cities.length &&
            [3, 4, 6].includes(limit)) attackOrders.set(target, { limit, expedite: expedite === true,
              voyageFailed: voyageFailed === true, status: voyageFailed === true ? "海運中止 · 可重新下令" : undefined });
      }
    }
    if (Array.isArray(s.training))
      for (const entry of s.training.slice(0, MAX_TRAINING_SLOTS))
        if (Object.hasOwn(specs, entry?.type) && Number.isFinite(entry.remaining))
          training.push({
            type: entry.type,
            remaining: clamp(entry.remaining, 0, 12),
            facility: entry.facility === specs[entry.type].need ||
              (entry.type === "infantry" && entry.facility === "hq") ? entry.facility : null,
            facilityCity: Number.isInteger(entry.facilityCity) && entry.facilityCity >= 0 &&
              entry.facilityCity < cities.length ? entry.facilityCity : undefined,
          });
    for (const b of buildings) {
      removeFacilityFoundation(b);
      scene.remove(b.mesh);
    }
    buildings.length = 0;
    const watchtide = cities[watchtideIndex];
    const movedIslandPosition = (x, z, harbor = false) => {
      if (s.cities.length > 20 || s.cities.length <= watchtideIndex) return { x, z };
      const onOldIsland = ((x + 282) / 29) ** 2 + ((z + 110) / 53) ** 2 < 1;
      if (!onOldIsland && !(harbor && Math.abs(x + 282) < 21 && Math.abs(z + 58) < 29)) return { x, z };
      return { x: x + watchtide.x + 282, z: z + watchtide.z + 110 };
    };
    s.buildings.forEach((b) => {
      const { x, z } = b.type === "port" && b.x === -200 && b.z === 155
        ? fleetHarbor : movedIslandPosition(b.x, b.z);
      const building = Object.assign(addBuilding(b.type, x, z), {
        rebuildRemaining: b.hp === 0 && isRebuildableFacility(b.type) ? cleanFacilityRebuild(b.rebuildRemaining) : undefined,
        supplyLane: b.type === "supply" ? cleanSupplyLane(b.supplyLane) : undefined,
        rescueBuild: b.type === "repair" ? cleanRescueBuild(b.rescueBuild) : undefined,
        hp: b.hp,
        ammo: b.ammo ?? (b.type === "missile" ? 30 : 0),
      });
      syncFacilityFoundation(building);
    });
    restoreCityRecords(cities, s.cities);
    hqDefenseDamageUntil = Number.isFinite(s.hqDefenseDamageUntil) && s.hqDefenseDamageUntil > time &&
      s.hqDefenseDamageUntil <= time + HQ_DEFENSE_DAMAGE_SECONDS ? s.hqDefenseDamageUntil : 0;
    alliedDefenseCalls.clear();
    for (const entry of Array.isArray(s.alliedDefenseCalls) ? s.alliedDefenseCalls : []) {
      const [index, until] = Array.isArray(entry) ? entry : [];
      if ((index === PLAYER_HQ_DEFENSE || Number.isInteger(index) && cities[index]) && Number.isFinite(until) &&
          until > time && until <= time + ALLIED_DEFENSE_SECONDS) alliedDefenseCalls.set(index, until);
    }
    manualDefenseCalls.clear();
    for (const index of Array.isArray(s.manualDefenseCalls) ? s.manualDefenseCalls : [])
      if (alliedDefenseCalls.has(index)) manualDefenseCalls.add(index);
    defensePlayerReplies.clear();
    defenseAiReplies.clear();
    visibleDefenseCity = null;
    for (const entry of Array.isArray(s.defensePlayerReplies) ? s.defensePlayerReplies : []) {
      const [index, until] = Array.isArray(entry) ? entry : [];
      if (Number.isInteger(index) && alliedDefenseCalls.get(index) === until) defensePlayerReplies.set(index, until);
    }
    nextAllianceDefenseCheck = time;
    playerAlliance = Number.isInteger(s.playerAlliance) && cities[s.playerAlliance] ? s.playerAlliance : null;
    // 清除上一場戰役的動態設施，再依存檔復原所有城的營地與本地工位。
    for (const city of cities) {
      const dynamic = city.facilities.filter(f=>f.aiSite);
      if (!dynamic.length) continue;
      for (const facility of dynamic) {
        removeFacilityFoundation(facility);
        city.mesh.remove(facility.mesh);
      }
      city.facilities = city.facilities.filter(f=>!f.aiSite);
      cityFacilityRevision++;
      operationalFacilityKey = "";
    }
    cities.forEach((c, i) => {
      c.stock = Number.isFinite(c.stock) ? c.stock : 500;
      const savedFacilities = [...(s.cities[i]?.facilities ?? [])];
      if (c.aiFacilityWork) {
        c.aiFacilityWork = { ...c.aiFacilityWork };
        const job = c.aiFacilityWork;
        if (job.openSite && !job.campPhase) {
          // 舊版已扣款，續案仍由實體部隊走到工地，保留已付工期。
          job.campPhase = "travel";
          job.campPaid = true;
        }
      }
      // 依設施種類復原，不讓新增的基本救援站把舊存檔的動態設施向後擠掉。
      const matchingSlots = new Map();
      for (const [slot, savedFacility] of savedFacilities.entries()) {
        const occurrence = (matchingSlots.get(savedFacility.type) ?? 0) + 1;
        matchingSlots.set(savedFacility.type, occurrence);
        if (c.facilities.filter(f => f.type === savedFacility.type).length < occurrence) {
          const site = savedFacility.aiSite;
          if (!site) addCityFacility(c, savedFacility.type, slot);
          else if ((savedFacility.type === "port" ? isCityShipyardSite(c,site) :
              (Math.hypot(site.x - c.x, site.z - c.z) <= 56 ||
                savedFacility.type === "camp" && openLandCampSiteLegal(c,site,true))) &&
              cityIsland(site) === cityIsland(c) && isSolidIslandLand(site.x, site.z))
            addCityFacility(c, savedFacility.type, slot, site);
        }
      }
      if (Number.isInteger(c.aiFacilityWork?.slot)) {
        const slot = c.aiFacilityWork.slot;
        const type = c.aiFacilityWork.type;
        const occurrence = savedFacilities.slice(0, slot).filter(f => f.type === type).length;
        const installed = savedFacilities[slot]?.type === type
          ? c.facilities.filter(f => f.type === type)[occurrence] : null;
        if (installed) c.aiFacilityWork.slot = c.facilities.indexOf(installed);
        else c.aiFacilityWork = undefined;
      }
      for (const facility of c.facilities) {
        facility.hp = facility.max;
        facility.ammo = 0;
        facility.supplyLane = undefined;
        facility.rescueBuild = undefined;
        facility.lastRescueBuildCheck = undefined;
        const index = savedFacilities.findIndex((record) => record.type === facility.type);
        const savedFacility = index >= 0 ? savedFacilities.splice(index,1)[0] : null;
        if (savedFacility) {
          facility.supplyLane = facility.type === "supply" ? cleanSupplyLane(savedFacility.supplyLane) : undefined;
          facility.rescueBuild = facility.type === "repair" ? cleanRescueBuild(savedFacility.rescueBuild) : undefined;
          facility.hp = clamp(Number.isFinite(savedFacility.hp) ? savedFacility.hp : facility.hp, 0, facility.max);
          facility.ammo = clamp(Number.isFinite(savedFacility.ammo) ? savedFacility.ammo : facility.ammo, 0, 200);
        }
      }
      c.rebuildDelay = Number.isFinite(c.rebuildDelay) ? clamp(c.rebuildDelay, 0, FORT_REPAIR_QUIET) : 0;
      c.fortRepairElapsed = cleanFortRepairElapsed(s.cities[i]?.fortRepairElapsed);
      c.lastFortAssaultAt = Number.isFinite(s.cities[i]?.lastFortAssaultAt) && s.cities[i].lastFortAssaultAt <= time
        && s.cities[i].lastFortAssaultAt >= Math.max(0,time-2) ? s.cities[i].lastFortAssaultAt : undefined;
      c.fortRepairPause = "";
      c.stability = c.owned ? (Number.isFinite(c.stability) ? clamp(c.stability, 0, 100) : 70) : undefined;
      c.autonomous = c.owned && c.autonomous === true;
      c.elevatedAlly = (!c.owned || c.autonomous) && s.cities[i]?.elevatedAlly === true;
      c.demoteDefiance = c.owned && s.cities[i]?.demoteDefiance === true;
      const demoteAt = s.cities[i]?.lastDemoteVoteAt;
      c.lastDemoteVoteAt = Number.isFinite(demoteAt) && demoteAt >= 0 && demoteAt <= time ? demoteAt : -9999;
      if (c.autonomous && c.outpost) c.outpost = false;
      c.uprising = c.owned && c.uprising === true;
      const damageUntil = s.cities[i]?.alliedDefenseDamageUntil;
      c.alliedDefenseDamageUntil = Number.isFinite(damageUntil) && damageUntil > time && damageUntil <= time + 15 ? damageUntil : 0;
      const alertUntil = s.cities[i]?.autonomousAlertUntil;
      c.autonomousAlertUntil = c.autonomous && Number.isFinite(alertUntil) && alertUntil > time &&
        alertUntil <= time + AUTONOMOUS_ALERT_HOLD ? alertUntil : 0;
      const savedCapture = s.cities[i]?.uprisingCapture;
      c.uprisingCapture = c.uprising && Number.isFinite(savedCapture) ? clamp(savedCapture, 0, UPRISING_CAPTURE_SECONDS) : 0;
      if (typeof s.cities[i]?.nation === "string" && s.cities[i].nation) c.nation = s.cities[i].nation;
      c.aiOutpost = s.cities[i]?.aiOutpost === true;
      c.aiSubordinate = !c.owned && s.cities[i]?.aiSubordinate === true;
      c.aiElevatedAlly = !c.owned && c.aiSubordinate && s.cities[i]?.aiElevatedAlly === true;
      c.sovereignCity = !c.owned && Number.isInteger(s.cities[i]?.sovereignCity) ? s.cities[i].sovereignCity : undefined;
      c.isRelocatedCapital = s.cities[i]?.isRelocatedCapital === true;
      c.nukeSubUnlocked = s.cities[i]?.nukeSubUnlocked === true;
      // 舊戰役沒有征服欄位；一般城市開局不屬玩家，升格盟城同樣由玩家治理城轉換。
      const savedCity = s.cities[i];
      c.playerConquered = typeof savedCity?.playerConquered === "boolean"
        ? savedCity.playerConquered : !!(savedCity?.owned || savedCity?.elevatedAlly);
      c.fortressTier = Number.isInteger(s.cities[i]?.fortressTier) ? clamp(s.cities[i].fortressTier, 1, 3) : 1;
      c.dynastyName = typeof s.cities[i]?.dynastyName === "string" ? s.cities[i].dynastyName : undefined;
      c.maritimePower = s.cities[i]?.maritimePower === true;
      syncCityUpgradeVisuals(c);
      if (!c.originalName) c.originalName = c.name;
      const savedCustom = sanitizeCustomName(s.cities[i]?.customName, 12);
      if (c.owned && savedCustom) { c.customName = savedCustom; c.name = savedCustom; updateCityLabelName(c); }
      else { c.customName = undefined; c.name = c.originalName; updateCityLabelName(c); }
      c.sharedBy = c.owned && Number.isInteger(c.sharedBy) && cities[c.sharedBy] ? c.sharedBy : undefined;
      c.abandoned = c.owned && c.abandoned === true;
      const formerAlly = c.allyIndex;
      c.allianceId = c.owned ? undefined
        : Number.isInteger(c.allianceId) && cities[c.allianceId] ? c.allianceId
        : formerAlly !== i && !s.cities[formerAlly]?.owned && s.cities[formerAlly]?.allyIndex === i
          ? Math.min(i, formerAlly) : undefined;
      delete c.allyIndex;
      c.reserveRoster = Array.isArray(c.reserveRoster) ? c.reserveRoster.filter(validReserveEntry).slice(0, 50) : undefined;
      c.cityTraining = cleanCityTraining(s.cities[i]?.cityTraining);
      c.defMesh.visible = c.scouted && c.fort > 0;
      showCityFacilities(c);
      operationalFacilityKey = "";
      c.flag.material = mat(c.owned ? "#d9ee91" : "#b96855");
    });
    won = cities.every((city) => city.owned);
    for (const u of units) scene.remove(u.mesh);
    units.length = 0;
    const unitRecords = s.units;
    const restoredUnits = unitRecords.map((u) => {
      if (!u || !Object.hasOwn(specs, u.type)) return null;
      const { x, z } = u.mode === "aboard" ? u :
        movedIslandPosition(u.x, u.z, u.guardCity === watchtideIndex && specs[u.type].domain === "sea");
      const rally = Number.isFinite(u.rallyX) && Number.isFinite(u.rallyZ)
        ? movedIslandPosition(u.rallyX, u.rallyZ) : null;
      const unit = addUnit(u.type, u.enemy, x, z, true);
      if (!unit) return null;
      if (u.type === "carrier" && Number.isFinite(u.carrierYaw)) unit.mesh.rotation.y = u.carrierYaw % (2 * Math.PI);
      return Object.assign(unit, {
        alliedReserve: u.alliedReserve === true,
        alliedReserveLockedUntil: Number.isFinite(u.alliedReserveLockedUntil) ? u.alliedReserveLockedUntil : 0,
        allianceOrderLocked: u.allianceOrderLocked === true,
        allianceOrderId: Number.isInteger(u.allianceOrderId) && cities[u.allianceOrderId] ? u.allianceOrderId : undefined,
        safePassageUntil: Number.isFinite(u.safePassageUntil) && u.safePassageUntil > time &&
          u.safePassageUntil <= time + 75 ? u.safePassageUntil : undefined,
        allyTroop: u.allyTroop === true,
        allyHome: Number.isInteger(u.allyHome) && cities[u.allyHome] ? u.allyHome : undefined,
        autonomousHome: Number.isInteger(u.autonomousHome) && cities[u.autonomousHome]?.autonomous
          ? u.autonomousHome : undefined,
        jointOccupation: u.jointOccupation === true,
        alliedRepairCity: !u.enemy && Number.isInteger(u.alliedRepairCity) && cities[u.alliedRepairCity] ? u.alliedRepairCity : undefined,
        resourceTarget: Number.isInteger(u.resourceGuardIsland) && resourceIslands[u.resourceGuardIsland] || undefined,
        hp: u.hp,
        target: u.target !== PLAYER_HQ_DEFENSE || u.enemy && ["alliedSupport", "embarking", "aboard"].includes(u.mode)
          ? u.target : null,
        mode: u.mode,
        ammo: u.ammo ?? specs[u.type].ammo,
        disabled: u.disabled ?? false,
        reserve: u.reserve ?? 120,
        unloaded: u.unloaded ?? false,
        formation: u.formation ?? null,
        resumeTarget: u.resumeTarget ?? null,
        raidGroup: Number.isSafeInteger(u.raidGroup) ? u.raidGroup : undefined,
        reserveCity: u.enemy && Number.isInteger(u.reserveCity) && cities[u.reserveCity]
          ? u.reserveCity : undefined,
        recoveryTransport: u.recoveryTransport === true,
        supplyStationId: u.type === "truck" && validSupplyStationId(u.supplyStationId) ? u.supplyStationId : undefined,
        recoveryStationKey: u.type === "recovery" && typeof u.recoveryStationKey === "string" ? u.recoveryStationKey : undefined,
        fuel: specs[u.type].domain === "air" && Number.isFinite(u.fuel) ? clamp(u.fuel, 0, specs[u.type].fuelMax ?? 100) : undefined,
        releasedAutonomous: u.releasedAutonomous === true && !u.enemy,
        originCity: Number.isInteger(u.originCity) && cities[u.originCity] ? u.originCity : undefined,
        sharedAlliedNukeSub: u.sharedAlliedNukeSub === true,
        originNation: typeof u.originNation === "string" ? u.originNation : undefined,
        kills: Number.isFinite(u.kills) ? u.kills : 0,
        vetLevel: Number.isFinite(u.vetLevel) ? u.vetLevel : 0,
        guardCity: Number.isInteger(u.guardCity) && cities[u.guardCity]
          ? u.guardCity : undefined,
        guardAnchor: cities[u.guardCity] && Number.isFinite(u.guardPostX) && Number.isFinite(u.guardPostZ)
          ? { home: cities[u.guardCity], ...movedIslandPosition(u.guardPostX, u.guardPostZ,
            u.guardCity === watchtideIndex && specs[u.type].domain === "sea") } : null,
        rally: u.rally === true,
        rallyX: rally?.x,
        rallyZ: rally?.z,
      });
    });
    const builders = new Set();
    for (const city of cities) {
      const job = city.aiFacilityWork;
      if (!job?.openSite) continue;
      const builder = restoredUnits[job.builderIndex];
      delete job.builderIndex;
      if (builder?.mode === "campWork" && builder.guardCity === city.index &&
          builder.enemy === !city.owned && !builder.disabled && cityIsland(builder) === cityIsland(city)) {
        job.builder = builder;
        builders.add(builder);
      }
    }
    for (const unit of restoredUnits)
      if (unit?.mode === "campWork" && !builders.has(unit)) unit.mode = unit.disabled ? "disabled" : "guard";
    unitRecords.forEach((record, index) =>
      restoreAirOperation(restoredUnits[index], record?.aircraftOperation, restoredUnits));
    unitRecords.forEach((record, index) => {
      const truck = restoredUnits[index];
      const carrier = restoredUnits[record?.launchCarrierIndex];
      if (truck && specs[truck.type].domain === "air" && sameSideOrAlliedCarrier(truck, carrier)) truck.launchCarrier = carrier;
      if (!truck || truck.type !== "recovery" || truck.disabled ||
          !Number.isInteger(record.towIndex)) return;
      const victim = restoredUnits[record.towIndex];
      if (!victim || victim === truck || !canRecoverUnit(truck, victim) ||
          !victim.disabled || victim.beingTowed) return;
      truck.tow = victim;
      victim.beingTowed = true;
      victim.towing = record.towAttached === true;
    });
    unitRecords.forEach((record, index) => {
      const unit = restoredUnits[index];
      if (!unit || (unit.enemy && !cities[unit.guardCity])) return;
      if (record.recoveryMission === true) {
        const truck = restoredUnits[record.rescueTruckIndex];
        const victim = restoredUnits[record.rescueVictimIndex];
        const aboardThisFerry = (cargoIndex) => unitRecords[cargoIndex]?.mode === "aboard" &&
          unitRecords[cargoIndex]?.ferryIndex === index;
        const returningWithCargo = record.ferryStage === "rescueReturn" &&
          [record.rescueTruckIndex, record.rescueVictimIndex].every(aboardThisFerry);
        // 佔領會在同一格立即自動存檔：傷車已不在名冊，返航狀態仍可能尚未更新。
        // 只把明確綁在這艘船上的健康拖車讀成單車返航，不能接收任何無關載具。
        const returningWithTruckOnly = ["rescueToIsland", "rescueReturn"].includes(record.ferryStage) &&
          record.rescueVictimIndex == null && !truck?.disabled && aboardThisFerry(record.rescueTruckIndex);
        // 已登船的拖車在原城失守後仍須讀回，不能因傷車尚未接運而消失。
        const home = cities[unit.guardCity];
        const rescueRefuge = cleanRescueRefuge(record, cities.length);
        const holdingRescueTruck = unit.enemy && (rescueRefuge?.waiting || !home || home.owned) &&
          ["rescueToIsland", "rescueReturn"].includes(record.ferryStage) &&
          aboardThisFerry(record.rescueTruckIndex);
        const hasRescuePair = truck && victim?.disabled && truck !== victim && victim.recoveryTransport &&
          (canRecoverUnit(truck, victim) || returningWithCargo || holdingRescueTruck);
        if (isFerry(unit) && truck?.type === "recovery" &&
            truck.enemy === unit.enemy && truck.recoveryTransport && (returningWithTruckOnly || hasRescuePair)) {
          unit.recoveryMission = true;
          unit.rescueRefuge = rescueRefuge;
          unit.rescueTruck = truck;
          unit.rescueVictim = returningWithTruckOnly ? null : victim;
          const destination = resourceIslands[record.ferryIsland] ?? cities[record.ferryDestination];
          truck.rescuePickup = returningWithTruckOnly ? null :
            destination?.landingPosition.inland ?? unitRecords[record.rescueTruckIndex]?.rescuePickup;
        } else {
          if (truck) truck.recoveryTransport = false;
          if (victim) victim.recoveryTransport = false;
        }
      }
      const islandExpedition = isAiIslandVoyage(record, campaignLayout) && !!cities[record.guardCity];
      if (isFerry(unit) && ["boarding", "outbound", "crossing", "arrival", "pickup", "rescueDeparture", "rescueToIsland", "rescueWaiting", "rescueBoarding", "rescueReturn",
        "returnCoast", "returnSea", "returnDock", "aidStandby"].includes(record.ferryStage) &&
          (cities[record.ferryDestination] ||
            (unit.recoveryMission && !unit.rescueVictim) ||
            (unit.enemy && record.ferryDestination === PLAYER_HQ_DEFENSE && record.raidGroup == null &&
              record.ferryJointOrderId == null && ["boarding","outbound","crossing","arrival","aidStandby","pickup",
                "returnCoast","returnSea","returnDock"].includes(record.ferryStage)) ||
            (resourceIslands[record.ferryIsland] && (unit.recoveryMission ||
              (!unit.enemy || islandExpedition) && ["boarding", "outbound", "crossing", "arrival", "pickup", "returnDock", "returnCoast", "returnSea"].includes(record.ferryStage))))) {
        unit.aiIslandExpedition = islandExpedition || undefined;
        unit.ferryStage = unit.recoveryMission && !unit.rescueVictim ? "rescueReturn" :
          s.cities.length <= 20 && record.ferryDestination === watchtideIndex &&
          record.ferryStage === "arrival" ? "crossing" : record.ferryStage;
        unit.ferryDestination = record.ferryDestination;
        unit.ferrySupport = !unit.enemy && record.ferrySupport === true && Number.isInteger(record.ferryDestination);
        unit.ferryJointOrderId = Number.isInteger(record.ferryJointOrderId) && cities[record.ferryJointOrderId] &&
          Number.isInteger(record.ferryDestination) ? record.ferryJointOrderId : undefined;
        unit.ferryIsland = record.ferryIsland;
        if (Number.isInteger(record.ferryManifestSize) && record.ferryManifestSize >= 1 && record.ferryManifestSize <= 8)
          unit.ferryManifestSize = record.ferryManifestSize;
        if (Number.isInteger(record.ferryLeftAshore) && record.ferryLeftAshore > 0 &&
            record.ferryLeftAshore <= unit.ferryManifestSize) unit.ferryLeftAshore = record.ferryLeftAshore;
        if (islandExpedition) unit.ferryOriginCity = record.guardCity;
        else if (Number.isInteger(record.ferryOriginCity) && cities[record.ferryOriginCity]?.owned)
          unit.ferryOriginCity = record.ferryOriginCity;
      }
    });
    for (const island of resourceIslands) {
      if (island.controller !== "enemy") continue;
      const sponsors = new Set(restoredUnits.filter(u => u && !u.disabled && aiIslandGuard(u) &&
        u.resourceTarget === island && cityIsland(u) === island && aiIslandOriginEligible(cities[u.guardCity])).map(u=>u.guardCity));
      if (!sponsors.has(island.aiControllerIndex))
        island.aiControllerIndex = sponsors.size === 1 ? sponsors.values().next().value : undefined;
      updateSmallIslandLabel(island);
    }
    nextResourceCheck = time;
    unitRecords.forEach((record, index) => {
      const unit = restoredUnits[index];
      if (!unit || !["embarking", "aboard"].includes(unit.mode)) return;
      const ferry = Number.isInteger(record.ferryIndex) ? restoredUnits[record.ferryIndex] : null;
      if (specs[unit.type].domain === "land" && ferry?.ferryStage && (unit.enemy === ferry.enemy || ferry.rescueVictim === unit) &&
          (!ferry.aiIslandExpedition || unit.guardCity === ferry.guardCity)) unit.ferry = ferry;
      else unit.mode = "idle";
    });
    formationId = units.reduce((max, unit) =>
      Number.isSafeInteger(unit.formation) ? Math.max(max, unit.formation) : max, formationId);
    const pending = new Map();
    if (Array.isArray(s.formations)) {
      for (const { id, t } of s.formations.filter(Boolean)) {
        if (Number.isSafeInteger(id) && id > 0 && Number.isFinite(t) &&
            units.some((unit) => unit.rally && unit.formation === id))
          pending.set(id, { id, t: Math.min(5, Math.max(0, t)), launched: false });
      }
    }
    formations.push(...pending.values());
    for (const unit of units) {
      if (unit.rally && !pending.has(unit.formation)) unit.rally = false;
    }
    if (Array.isArray(s.scoutTimers)) {
      const targets = new Set();
      for (const mission of s.scoutTimers) {
        const { index, t } = mission ?? {};
        const city = Number.isInteger(index) ? cities[index] : null;
        if (!city || city.owned || city.scouted || targets.has(index) ||
            !Number.isFinite(t) || t <= 0) continue;
        targets.add(index);
        scoutTimers.push({ index, t: Math.min(4, t) });
      }
    }
    const view = s.view;
    if (Number.isInteger(view?.selected) && cities[view.selected]) selected = view.selected;
    if ([view?.x, view?.z, view?.yaw, view?.zoom].every(Number.isFinite)) {
      const overview = view.overview === true;
      const { x, z } = movedIslandPosition(view.x, view.z);
      focus.set(overview ? (mapBounds.minX + mapBounds.maxX) / 2 : clamp(x, mapBounds.minX, mapBounds.maxX), 0,
        overview ? (mapBounds.minZ + mapBounds.maxZ) / 2 : clamp(z, mapBounds.minZ, mapBounds.maxZ));
      yaw = view.yaw % (2 * Math.PI);
      zoom = overview ? overviewZoom() : clamp(view.zoom, 28, maxCameraZoom());
      cameraUpdate(overview);
    }
    upgradedGarrisons = s.garrisonRoster >= 1;
    reinforcedGarrisons = s.garrisonRoster >= 2;
    coastalFerriesProvisioned = s.garrisonRoster >= 3;
    loadedCityCount = s.cities.length;
    for (const mission of (Array.isArray(s.rivalMissions) ? s.rivalMissions : [s.rivalMission]).slice(0, maxRivalFronts)) {
      if (Number.isInteger(mission?.source) && Number.isInteger(mission?.target) &&
          cities[mission.source] && cities[mission.target] && mission.source !== mission.target &&
          ["scout", "attack"].includes(mission.phase) &&
          (mission.phase === "attack" || Number.isFinite(mission.deadline)) &&
          (mission.playerTarget == null || typeof mission.playerTarget === "boolean")) {
        if (mission.phase === "attack" && !Number.isFinite(mission.startedAt)) mission.startedAt = time;
        if (mission.phase === "attack" && !Number.isFinite(mission.deadline)) mission.deadline = time + 999999;
        if (!rivalMissions.has(mission.source) && ![...rivalMissions.values()].some((front) =>
          [front.source, front.target].some((index) => index === mission.source || index === mission.target)))
          rivalMissions.set(mission.source, mission);
      }
    }
    dismissAllyInvite();
    if (activeAllyInvite(s.allyOffensiveInvite)) {
      const { source, target, expires } = s.allyOffensiveInvite;
      allyOffensiveInvite = { source, target, expires };
      renderAllyInvite();
    }
    if (Number.isFinite(s.nextRivalCheck)) nextRivalCheck = Math.min(s.nextRivalCheck, time + 55);
    allianceOffer = Number.isInteger(s.allianceOffer) && cities[s.allianceOffer] ? s.allianceOffer : null;
    if (Number.isFinite(s.nextPlayerOffer)) nextPlayerOffer = s.nextPlayerOffer;
    const savedDiplomacy = cleanAllianceDiplomacy(s.allianceDiplomacy, time, cities.length);
    playerDiplomacy = savedDiplomacy.player;
    aiDiplomacy = new Map(savedDiplomacy.ai);
    prestigeRosterTick = null;
    prestigeMissedWindows.clear();
    nextDiplomacyReview = savedDiplomacy.reviewAt;
    nextDiplomacyTick = time;
    for (const c of cities) if (c.owned && c.elevatedAlly && !c.demoteDefiance)
      activateAffiliateCity(c, playerAlliance != null || (playerDiplomacy.rejoinUntil ?? 0) <= time);
    allianceJointTargets.clear();
    for (const {allianceId, targetIndex, startedAt, lastProgressAt} of cleanAllianceJointOrders(s.allianceJointOrders, s.cities.length, time)) {
      if (!allianceAttackTargetEligible(allianceId, targetIndex) || !getAllianceGovernance(allianceId)) continue;
      allianceJointTargets.set(allianceId, {targetIndex, target:targetIndex, phase:"attack", startedAt, lastProgressAt,
        playerTarget:cities[targetIndex].owned, nextCheckAt:time, observations:new WeakMap()});
    }
    // 舊版只存部隊旗標，不存決議，不能讓讀檔後有永久鎖定。
    for (const u of units) if (u.allianceOrderLocked && !activeJointUnitOrder(u)) clearJointUnitLock(u);
    activeAllianceVotes.clear();
    const savedVotes = cleanAllianceVoteRecords(s.activeAllianceVotes)
      .sort((a,b) => Number(a.allianceId === "player-local") - Number(b.allianceId === "player-local"));
    for (const raw of savedVotes) {
      const record = raw.allianceId === "player-local" && raw.type === "demote" && playerAlliance != null
        ? {...raw, allianceId:playerAlliance} : raw;
      if (record.startedAt > time || record.deadline < time - ALLIANCE_VOTE_SECONDS ||
          (record.initiatorId === "player" && record.allianceId !== playerAlliance && record.allianceId !== "player-local")) continue;
      startAllianceVote(record.allianceId, record.type, record.initiatorId, {
        candidateIndices: record.candidateIndices, targetCityIndex: record.targetCityIndex, restored: record,
      });
    }
    loadedCampaign = true;
  }
}
function approachingLanding(ship) {
  if (ship.enemy || ship.dead || !["outbound", "crossing", "arrival"].includes(ship.ferryStage)) return false;
  const city = cities[ship.ferryDestination];
  return !!city && Math.hypot(ship.x - city.x, ship.z - city.z) < 150;
}
let hqDefenseDamageUntil = 0;
let hqDefenseAttacker = null;
let hqDefenseContact = null;
const hqAidSite = {index:PLAYER_HQ_DEFENSE, owned:true, scouted:true};
function headquartersDefenseSite() {
  const hq = buildings.find((b) => b.type === "hq" && b.hp > 0);
  if (!hq) return null;
  if (hqAidSite.building === hq) return hqAidSite;
  const home = cityIsland(hq);
  const dock = cityIsland(ferryDock.inland) === home ? ferryDock :
    cities.find((city) => city.owned && Math.hypot(city.x - hq.x, city.z - hq.z) < 8)?.landingPosition ??
    resourceIslands.find((island) => island.controller === "player" &&
      Math.hypot(island.x - hq.x, island.z - hq.z) < 8)?.landingPosition;
  return Object.assign(hqAidSite, {
    name:"指揮總部",x:hq.x,z:hq.z, building:hq, landingPosition:dock, navalPosition:dock,
  });
}
function alliedDefenseDestination(index) {
  return index === PLAYER_HQ_DEFENSE ? headquartersDefenseSite() : cities[index];
}
function playerHQThreatened(hq = headquartersDefenseSite()) {
  if (!hq) return false;
  if (hqDefenseDamageUntil > time) return true;
  if (!allowRaids) return false;
  const island = cityIsland(hq);
  return units.some((unit) => unit.enemy && !unit.dead && !unit.disabled && !unit.ferry &&
    unit.mode === "raid" && unit.target == null && unit.ammo >= 1 &&
    specs[unit.type].damage > 0 && !specs[unit.type].antiAir &&
    !playerAllied(cities[unit.guardCity]) &&
    (specs[unit.type].domain !== "land" || cityIsland(unit) === island) &&
    Math.hypot(unit.x - hq.x, unit.z - hq.z) <= 72);
}
function validHQGroundThreat(unit, hq) {
  return !!unit && unit.enemy && !unit.dead && !unit.disabled && !unit.allyTroop &&
    unit.mode !== "aboard" && unit.mode !== "raidRetreat" && !unit.ferry && !isProtectedBySafePassage(unit) &&
    specs[unit.type].damage > 0 && !playerAllied(cities[unit.guardCity]) &&
    cityIsland(unit) === cityIsland(hq) && Math.hypot(unit.x-hq.x,unit.z-hq.z) <= 72;
}
function scanHQDefenseContact() {
  const hq = headquartersDefenseSite();
  if (!hq) return null;
  if (hqDefenseDamageUntil > time && validHQGroundThreat(hqDefenseAttacker,hq))
    return {hq,hostile:hqDefenseAttacker};
  if (!allowRaids) return null;
  let hostile = null, best = Infinity;
  queryCombatGrid(enemyGrid,hq.x,hq.z,72,_playerDefCandidates);
  for (const unit of _playerDefCandidates) {
    if (unit.mode !== "raid" || unit.target != null || unit.ammo < 1 ||
        specs[unit.type].antiAir || !validHQGroundThreat(unit,hq)) continue;
    const distance = (unit.x-hq.x)**2 + (unit.z-hq.z)**2;
    if (distance < best) { best=distance; hostile=unit; }
  }
  return hostile ? {hq,hostile} : null;
}
// 總部不是地圖城市；近處待命陸軍自衛，保留城市駐軍、聯軍與戰線的原命令。
function homeDefenseOrder(unit, spec, cannotHitAir) {
  const available = spec.domain === "land" && isPlayerReserveCombatUnit(unit) &&
    unit.mode === "idle" && unit.target == null && unit.guardCity == null && !unit.rally &&
    !unit.ferry && !unit.ferryStage && !unit.recoveryTransport && !unit.beingTowed &&
    !unit.reserveVisit && !unit.alliedReserve && !unit.allianceOrderLocked &&
    !isProtectedBySafePassage(unit);
  if (!available) {
    unit.hqDefenseOrigin = unit.hqDefenseTarget = null;
    return null;
  }
  const hq = hqDefenseContact?.hq;
  const hostile = hqDefenseContact?.hostile;
  const domain = hostile && specs[hostile.type].domain;
  if (hq && unit.ammo >= 1 && validHQGroundThreat(hostile,hq) && cityIsland(unit) === cityIsland(hq) &&
      Math.hypot(unit.x-hq.x,unit.z-hq.z) <= (unit.hqDefenseOrigin ? 78 : 62) &&
      domain !== "sea" && (!spec.antiAir || domain === "air") && (!cannotHitAir || domain !== "air")) {
    unit.hqDefenseOrigin ??= {x:unit.x,z:unit.z};
    unit.hqDefenseTarget = hostile;
    return Math.hypot(hostile.x-unit.x,hostile.z-unit.z) > Math.max(6,spec.range*.82) ? hostile : unit;
  }
  unit.hqDefenseTarget = null;
  if (!unit.hqDefenseOrigin) return null;
  if (Math.hypot(unit.x-unit.hqDefenseOrigin.x,unit.z-unit.hqDefenseOrigin.z) <= 2) {
    unit.hqDefenseOrigin = null;
    return null;
  }
  return unit.hqDefenseOrigin;
}
function updateDefenseRequestControls() {
  const allies = cities.some(activePlayerAlly);
  const city = selectedResourceIsland ? null : cities[selected];
  for (const [btn, dest, label] of [[ $("#requestdefense"), city?.owned && !city.abandoned && !city.uprising ? city : null, "請求城市協防" ],
    [ $("#requesthqdefense"), headquartersDefenseSite(), "請求總部協防" ]]) {
    if (!btn) continue;
    btn.hidden = !allies || !dest;
    if (btn.hidden) continue;
    const threatened = cityUnderAttack(dest.index);
    const active = threatened && alliedDefenseCallActive(dest.index);
    btn.disabled = !threatened || active;
    btn.title = !threatened ? "目前未受威脅，不能請求協防" : active ? "協防已受理" : "";
    setText(btn, active ? `${dest.name}協防中` : label);
  }
}

const alliedDefenseCalls = new Map();
const manualDefenseCalls = new Set();
const defensePlayerReplies = new Map();
const defenseAiReplies = new Map();
let visibleDefenseCity = null;
function pendingPlayerDefense(city) {
  return activePlayerAlly(city) && alliedDefenseCallActive(city.index) && cityUnderAttack(city.index) &&
    defensePlayerReplies.get(city.index) !== alliedDefenseCalls.get(city.index);
}
function refreshPlayerDefenseInvite(next = false) {
  const panel = $("#allydefenseinvite");
  if (!panel) return;
  const pending = [...alliedDefenseCalls.keys()].map((i) => cities[i])
    .filter(pendingPlayerDefense).sort((a, b) => a.index - b.index);
  const current = pending.findIndex((city) => city.index === visibleDefenseCity);
  const index = current < 0 ? 0 : next ? (current + 1) % pending.length : current;
  const city = pending[index];
  visibleDefenseCity = city?.index ?? null;
  panel.hidden = !city;
  const nextButton = $("#allydefense-next");
  if (nextButton) nextButton.hidden = pending.length < 2;
  if (!city) return;
  setText($("#allydefense-title"), `盟城求援：${city.name}`);
  const count = pending.length > 1 ? `（${index + 1}/${pending.length}）` : "";
  setText($("#allydefense-desc"), `${city.name} 請求防禦支援${count}。可定位城市，選擇派兵或婉拒。`);
}
function respondToDefenseInvite(accept) {
  const city = cities[visibleDefenseCity];
  if (!pendingPlayerDefense(city)) return refreshPlayerDefenseInvite();
  if (accept && !dispatchPlayerSupportToAlly(city.index)) return;
  defensePlayerReplies.set(city.index, alliedDefenseCalls.get(city.index));
  if (!accept) logBattle(`已婉拒 ${city.name} 的協防請求。`, "info", city);
  refreshPlayerDefenseInvite();
  if (tab === "alliance") renderAllianceTab();
  save();
}
$("#allydefense-accept")?.addEventListener("click", () => respondToDefenseInvite(true));
$("#allydefense-decline")?.addEventListener("click", () => respondToDefenseInvite(false));
$("#allydefense-next")?.addEventListener("click", () => refreshPlayerDefenseInvite(true));
$("#allydefense-locate")?.addEventListener("click", () => {
  const city = cities[visibleDefenseCity];
  if (!pendingPlayerDefense(city)) return;
  selectCity(city.index);
  focusSelectedCity();
});
let nextAllianceDefenseCheck = 0;
function alliedDefenseCallActive(index) {
  return (alliedDefenseCalls.get(index) ?? 0) > time;
}
function cityUnderAttack(index) {
  if (index === PLAYER_HQ_DEFENSE) return playerHQThreatened();
  const city = cities[index];
  if (!city || city.abandoned || city.uprising) return false;
  if ((city.alliedDefenseDamageUntil ?? 0) > time) return true;
  if (city.owned && (city.retaliationUntil ?? 0) > time &&
      city.defenseTarget && !city.defenseTarget.dead && !city.defenseTarget.disabled &&
      !playerAllied(cities[city.defenseTarget.guardCity])) return true;
  for (const mission of rivalMissions.values())
    if (mission.phase === "attack" && mission.target === index &&
        !canSupportCity(city, cities[mission.source])) return true;
  return units.some((unit) => {
    if (unit.dead || unit.disabled) return false;
    if (!unit.enemy) return !city.owned && !playerAllied(city) &&
      (unit.target === index && ["attack", "suppress"].includes(unit.mode) ||
       unit.ferryDestination === index && approachingLanding(unit));
    return city.owned && allowRaids && !playerAllied(cities[unit.guardCity]) &&
      (unit.mode === "raid" && unit.target === index || unit.raidGroup != null &&
       unit.ferryDestination === index && ["boarding", "outbound", "crossing", "arrival"].includes(unit.ferryStage));
  });
}
function needsAlliedSupport(index) {
  return cityUnderAttack(index) && (index !== PLAYER_HQ_DEFENSE || manualDefenseCalls.has(index));
}
function playerDefenseCity() {
  const current = !selectedResourceIsland ? cities[selected] : null;
  if (current?.owned && !current.uprising && !current.abandoned) return current;
  return cities.find((city) => city.owned && cityUnderAttack(city.index)) ?? null;
}
function requestPlayerAlliedDefense(city = playerDefenseCity()) {
  if (campaignDefeated()) return showDefeat();
  if (!city?.owned || city.abandoned || city.uprising) return notify("請先選擇指揮總部或一座由我方控制的城市。");
  if (!cities.some(activePlayerAlly)) return notify("沒有可提供協防的盟友（未結盟或撤離中）。");
  if (!cityUnderAttack(city.index)) return notify(`${city.name}目前未受威脅，不能請求協防。`);
  if (alliedDefenseCallActive(city.index)) return notify(`${city.name}的協防請求仍有效。`);
  alliedDefenseCalls.set(city.index, time + ALLIED_DEFENSE_SECONDS);
  manualDefenseCalls.add(city.index);
  defenseAiReplies.delete(city.index);
  logBattle(`${city.name} 向聯盟請求協防。`, "ally", city);
  const sent = updateAllianceDefense(true, city.index);
  notify(sent ? `盟友已派兵支援 ${city.name}。` : `已向聯盟請求協防 ${city.name}，等待可用部隊。`);
  updateTarget();
  if (tab === "alliance") renderAllianceTab();
  save();
}
const AUTONOMOUS_PEACE_GARRISON = 4;
const AUTONOMOUS_ALERT_GARRISON = 8;
const AUTONOMOUS_ALERT_HOLD = 25;
function autonomousGarrison(index) {
  return units.filter((unit) => !unit.dead && unit.autonomousHome === index &&
    isCombatRosterType(unit.type) && specs[unit.type].domain !== "sea");
}
function autonomousDefenseAlert(city) {
  return !!city && (city.autonomousAlertUntil ?? 0) > time;
}
function replenishAutonomousGarrison(index) {
  const city = cities[index];
  city.reserveRoster ??= [];
  const garrison = autonomousGarrison(index);
  const capacity = autonomousDefenseAlert(city) ? AUTONOMOUS_ALERT_GARRISON : AUTONOMOUS_PEACE_GARRISON;
  for (let slot = garrison.length; slot < capacity && city.reserveRoster.length; slot++) {
    const wantsAircraft = slot === 3 && !garrison.some((unit) => specs[unit.type].domain === "air");
    const air = wantsAircraft
      ? city.reserveRoster.findIndex((entry) => specs[typeof entry === "string" ? entry : entry[0]].domain === "air")
      : -1;
    const at = air >= 0 ? air : 0;
    const entry = city.reserveRoster[at];
    const [type, hp, ammo] = Array.isArray(entry) ? entry : [entry];
    if (specs[type].domain === "sea") {
      // 不從陸上生成已訓練海軍；留給港口調度。
      break;
    }
    const unit = addUnit(type, false, city.x + (slot % 4 - 1.5) * 3, city.z + 5 + Math.floor(slot / 4) * 4, true);
    city.reserveRoster.splice(at, 1);
    Object.assign(unit, { autonomousHome: index, originCity: index, guardCity: index, mode: "guard" });
    if (hp != null) unit.hp = Math.min(unit.max, hp);
    if (ammo != null) unit.ammo = Math.min(specs[type].ammo, ammo);
    startAirportDeparture(unit, city.airBase);
  }
}
function standDownAutonomousExtras(index) {
  const city = cities[index];
  const garrison = autonomousGarrison(index);
  let excess = garrison.length - AUTONOMOUS_PEACE_GARRISON;
  // 交戰、運輸或返程中的守軍保留實體；回到自己駐點後才編回預備隊。
  for (const unit of garrison.slice(AUTONOMOUS_PEACE_GARRISON).reverse()) {
    if (excess <= 0 || city.reserveRoster.length >= 50) break;
    if (unit.mode === "autonomousSupport") recallUnit(unit);
    if (unit.mode !== "guard" || unit.disabled || unit.beingTowed || unit.ferry || unit.airOperation ||
        unit.guardReturning || time - (unit.lastCombatAt ?? -Infinity) < 6) continue;
    const post = guardPost(unit, city);
    if (Math.hypot(unit.x - post.x, unit.z - post.z) > 3) continue;
    city.reserveRoster.push([unit.type, Math.max(0.01, Number(unit.hp.toFixed(2))), Number(unit.ammo.toFixed(2))]);
    unit.dead = true;
    excess--;
  }
  return excess > 0;
}
function releaseAutonomousUnit(unit) {
  unit.autonomousHome = undefined;
  if (!unit.enemy) unit.releasedAutonomous = true;
}
function releaseAutonomousGarrison(city) {
  city.autonomousAlertUntil = 0;
  city.reserveRoster ??= [];
  for (const unit of units) {
    if (unit.dead || unit.autonomousHome !== city.index) continue;
    releaseAutonomousUnit(unit);
    const locallyPosted = unit.mode === "guard" && unit.guardCity === city.index &&
      Math.hypot(unit.x - city.x, unit.z - city.z) <= 24 && cityIsland(unit) === cityIsland(city);
    // 艦艇、在外部隊與正在接受服務的部隊繼續以原位置和狀態服役。
    if (!locallyPosted || specs[unit.type].domain !== "land" || unit.disabled ||
        unit.type === "recovery" || unit.ferry || unit.ferryStage || unit.tow ||
        unit.beingTowed || unit.recoveryTransport || city.reserveRoster.length >= 50) continue;
    city.reserveRoster.push([unit.type, Number(unit.hp.toFixed(2)), Number(unit.ammo.toFixed(2))]);
    unit.dead = true;
  }
}
function demobilizeAutonomousGarrison(index, preserveFleet = false) {
  const city = cities[index];
  city.autonomousAlertUntil = 0;
  city.reserveRoster ??= [];
  for (const unit of units) {
    if (unit.dead || unit.autonomousHome !== index ||
        (preserveFleet && specs[unit.type].domain === "sea")) continue;
    // 陸軍名冊不能生成海軍；若自治身分消失，撤下原自治守軍。
    if (specs[unit.type].domain !== "sea" && city.reserveRoster.length < 50) {
      city.reserveRoster.push([unit.type, Math.max(0.01, Number(unit.hp.toFixed(2))), Number(unit.ammo.toFixed(2))]);
    }
    unit.dead = true;
  }
}
let nextAutonomousCheck = 0;
function updateAutonomousSupport() {
  if (resetting || time < nextAutonomousCheck) return;
  nextAutonomousCheck = time + 0.5;
  const autonomy = cities.flatMap((city, index) =>
    city.autonomous && city.owned && !city.uprising && !city.abandoned ? [index] : []);
  if (!autonomy.length) return;
  const fronts = new Set(attackOrders.keys());
  for (const unit of units) {
    if (!unit.enemy && !unit.dead && !unit.disabled && ["attack", "suppress"].includes(unit.mode))
      fronts.add(unit.target);
  }
  const realThreats = new Set(cities.flatMap((city, index) =>
    city.owned && cityUnderAttack(index) ? [index] : []));
  const defenses = cities.flatMap((city, index) => city.owned &&
    (realThreats.has(index) || manualDefenseCalls.has(index) && alliedDefenseCallActive(index)) ? [index] : []);
  for (const index of autonomy) {
    const city = cities[index];
    if (realThreats.has(index)) {
      if (!autonomousDefenseAlert(city)) logBattle(`${city.name} 自治守軍進入警戒，動員本地預備隊。`, "ally", city);
      city.autonomousAlertUntil = time + AUTONOMOUS_ALERT_HOLD;
    }
  }
  const destinations = [...new Set([...defenses, ...fronts])].filter((index) =>
    cities[index] && (defenses.includes(index) || (!cities[index].owned && !playerAllied(cities[index]))));
  const assigned = new Map();
  for (const unit of units) {
    if (unit.dead || unit.mode !== "autonomousSupport") continue;
    if (!destinations.includes(unit.target) || defenses.includes(unit.autonomousHome) ||
        autonomousDefenseAlert(cities[unit.autonomousHome]) ||
        (defenses.length && !defenses.includes(unit.target)))
      Object.assign(unit, { mode: "guard", target: null });
    else assigned.set(unit.target, (assigned.get(unit.target) ?? 0) + 1);
  }
  for (const index of autonomy) {
    replenishAutonomousGarrison(index);
    if (defenses.includes(index) || autonomousDefenseAlert(cities[index]) || standDownAutonomousExtras(index)) continue;
    const guards = units.filter((unit) => unit.autonomousHome === index && unit.mode === "guard" &&
      !unit.enemy && !unit.dead && !unit.disabled && unit.ammo >= 1 &&
      specs[unit.type].domain !== "sea" && specs[unit.type].damage > 0);
    const available = guards.slice(1);
    for (const unit of available) {
      const target = destinations.find((candidate) => candidate !== index &&
        (assigned.get(candidate) ?? 0) < 4 &&
        (specs[unit.type].domain === "air" || cityIsland(unit) === cityIsland(cities[candidate])));
      if (target != null) {
        Object.assign(unit, { target, mode: "autonomousSupport" });
        assigned.set(target, (assigned.get(target) ?? 0) + 1);
      }
    }
  }
}
const supportingAllies = (city) => city.owned ? cities.filter(activePlayerAlly) :
  cityDiplomacy(city).exitAt ? [] : allianceMembers(city).filter((ally) => !cityDiplomacy(ally).exitAt);
const canSupportCity = (city, home) => !!city && !cityDiplomacy(city).exitAt && !cityDiplomacy(home).exitAt &&
  (city.owned ? activePlayerAlly(home) : citiesAllied(city, home));
const alliedAgainstRaid = (unit, raider) => {
  if (unit.mode !== "alliedSupport" || !playerAllied(cities[unit.guardCity]) ||
      playerAllied(cities[raider.guardCity])) return false;
  const city = alliedDefenseDestination(unit.target);
  const raidTarget = raider.mode === "raid" && raider.target == null ? PLAYER_HQ_DEFENSE : raider.target;
  return !!city?.owned && (["raid", "rivalAttack"].includes(raider.mode) && unit.target === raidTarget ||
    (city.retaliationUntil ?? 0) > time && city.defenseTarget === raider);
};
function stopOutgoingAllianceAssignments(departingCity = null) {
  const isAffectedCity = (city) => departingCity ? city === departingCity : playerAllied(city);
  for (const u of units) {
    if (u.dead) continue;
    const ownedAlly = u.allyTroop && isAffectedCity(cities[u.allyHome]);
    const theirSupport = u.enemy && u.mode === "alliedSupport" &&
      (departingCity ? cities[u.guardCity] === departingCity || cities[u.target] === departingCity :
        isAffectedCity(cities[u.guardCity]) && alliedDefenseDestination(u.target)?.owned);
    const ourSupport = !u.enemy && !u.allyTroop && isAffectedCity(cities[u.guardCity]);
    const theirSeaSupport = u.ferryStage && (u.ferrySupport && isAffectedCity(cities[u.ferryDestination]) ||
      u.enemy && u.raidGroup == null && (departingCity ? u.guardCity === departingCity.index || u.ferryDestination === departingCity.index :
        isAffectedCity(cities[u.guardCity]) && alliedDefenseDestination(u.ferryDestination)?.owned));
    if (ownedAlly || theirSupport || ourSupport || theirSeaSupport) {
      u.safePassageUntil = Math.max(u.safePassageUntil ?? 0, time + DIPLOMACY_EXIT_SECONDS);
      u.allianceOrderLocked = false;
      if (theirSeaSupport) recallFerry(u);
      if (u.ferry) {
        u.ferry.safePassageUntil = Math.max(u.ferry.safePassageUntil ?? 0, time + DIPLOMACY_EXIT_SECONDS);
        if (ownedAlly || ourSupport) recallFerry(u.ferry);
      } else if (ownedAlly) returnAlliedTroop(u);
      else if (ourSupport) {
        u.guardCity = undefined;
        recallUnit(u);
      } else if (theirSupport && !units.some((ship) => !ship.dead && ship.enemy &&
          ship.guardCity === u.guardCity && ship.ferryDestination === u.target && ship.ferryStage === "aidStandby")) {
        Object.assign(u, {mode:"alliedDefenseReturn", target:null});
      }
    }
  }
  for (const [target, front] of playerAlliedWarFronts) {
    if (departingCity) front.allies.delete(departingCity.index);
    else front.allies.clear();
    if (!front.allies.size) playerAlliedWarFronts.delete(target);
  }
}
function beginPlayerAllianceExit() {
  if (playerAlliance == null || playerDiplomacy.exitAt) return false;
  const alliance = playerAlliance;
  return confirmInGame("退出聯盟", "退出後有 30 秒安全撤離；3 分鐘內不能加入聯盟，舊盟友信任也會降低。不收退盟費。",
    "確認退出", () => commitPlayerAllianceExit(alliance));
}
function commitPlayerAllianceExit(alliance) {
  if (campaignDefeated() || playerAlliance !== alliance || playerDiplomacy.exitAt) return false;
  playerDiplomacy.exitAt = time + DIPLOMACY_EXIT_SECONDS;
  playerDiplomacy.formerAlliance = playerAlliance;
  delete playerDiplomacy.application;
  allianceOffer = null;
  triggerSafePassageExtrication("我方啟動退盟撤離");
  stopOutgoingAllianceAssignments();
  const op = allianceJointTargets.get(playerAlliance);
  for (const u of units) {
    if (u.enemy || u.allyTroop || !u.alliedReserve) continue;
    u.alliedReserve = false;
    u.alliedReserveLockedUntil = 0;
    if (u.allianceOrderLocked && u.target === op?.targetIndex) recallUnit(u);
    u.allianceOrderLocked = false;
  }
  for (const city of cities) if (city.sharedBy != null) city.sharedBy = undefined;
  notify("已通知盟友退盟：30 秒內僅保留停火與撤離，不再派遣聯軍。");
  logBattle(`${playerCityName} 宣布退出聯盟，雙方進入 30 秒撤離期。`, "ally", base);
  updateUI();
  save();
  return true;
}
function beginAiAllianceExit(city, status, reason) {
  status.exitAt = time + DIPLOMACY_EXIT_SECONDS;
  status.formerAlliance = city.allianceId;
  delete status.warningAt;
  if (playerAllied(city)) {
    triggerSafePassageExtrication(`${city.name} 啟動退盟撤離`, (unit) =>
      cities[unit.allyHome ?? unit.guardCity] === city || cities[unit.ferry?.guardCity] === city);
    notify(`${city.name} 因${reason}正式宣布退盟，雙方有 30 秒安全撤離。`);
  }
  stopOutgoingAllianceAssignments(city);
  for (const owned of cities) if (owned.sharedBy === city.index) owned.sharedBy = undefined;
  logBattle(`外交：${city.name} 因${reason}宣布退出，30 秒後恢復獨立。`, "ally", city);
}
let nextDiplomacyReview = 0;
let nextDiplomacyTick = 0;
function updateDiplomaticCommitments() {
  if (resetting || time < nextDiplomacyTick) return;
  nextDiplomacyTick = time + 0.2;
  let changed = false;
  if (playerDiplomacy.exitAt && time >= playerDiplomacy.exitAt) {
    if (!cities.some((c) => playerAllied(c) && allianceMembers(c).some((p) => !cityDiplomacy(p).exitAt)) &&
        typeof finishAllianceJointOrder === "function") finishAllianceJointOrder(playerAlliance, "聯盟成員不足");
    const exitAt = playerDiplomacy.exitAt;
    delete playerDiplomacy.exitAt;
    playerDiplomacy.rejoinUntil = exitAt + DIPLOMACY_REJOIN_SECONDS;
    playerDiplomacy.trustUntil = exitAt + DIPLOMACY_TRUST_SECONDS;
    playerAlliance = null;
    nextPlayerOffer = playerDiplomacy.rejoinUntil;
    scrapSharedAlliedNuclearSubs("退出聯盟");
    logBattle("我方已退出聯盟；3 分鐘內無法加入其他聯盟。", "info", base);
    notify("已退出聯盟；未扣款。3 分鐘內無法入盟。");
    changed = true;
  }
  for (const [index, status] of aiDiplomacy) {
    if (!status.exitAt || time < status.exitAt) continue;
    const city = cities[index], exitAt = status.exitAt;
    delete status.exitAt;
    status.grievances = 0;
    if (city.owned || city.allianceId !== status.formerAlliance) { changed = true; continue; }
    city.allianceId = undefined;
    city.allianceChangedAt = time;
    for (const unit of units) {
      if (unit.guardCity !== index && unit.allyHome !== index) continue;
      unit.alliedReserve = false;
      unit.alliedReserveLockedUntil = 0;
      if (unit.allianceOrderLocked && unit.mode === "rivalAttack")
        Object.assign(unit, {mode:"guard", target:null});
      unit.allianceOrderLocked = false;
    }
    status.rejoinUntil = exitAt + DIPLOMACY_REJOIN_SECONDS;
    status.trustUntil = exitAt + DIPLOMACY_TRUST_SECONDS;
    logBattle(`外交：${city.name} 撤離期結束，現為獨立城邦。`, "info", city);
    changed = true;
  }
  if (playerDiplomacy.application?.at <= time) {
    const city = cities[playerDiplomacy.application.city];
    delete playerDiplomacy.application;
    // 對方需要自衛、仍有財力且未與我方開戰才可能同意；重複邀請不能洗結果。
    const receptive = city && (city.scouted || city.stock >= 180 || city.hp < city.max * 0.75);
    const reason = city ? playerAllianceCommitReason(city) : "";
    if (!(receptive && !reason && commitPlayerAllianceProposal(city, false))) {
      if (city) {
        playerDiplomacy.retryAfterByCity ??= {};
        playerDiplomacy.retryAfterByCity[city.index] = time + ALLIANCE_APPLICATION_RETRY_SECONDS;
        notify(`${city.name} 未接受本次結盟。${reason}${ALLIANCE_APPLICATION_RETRY_SECONDS} 秒後可再向該城申請；仍可申請其他城邦。`, "info", city);
      }
    }
    changed = true;
  }
  if (time >= nextDiplomacyReview) {
    nextDiplomacyReview = time + DIPLOMACY_REVIEW_SECONDS;
    for (const city of cities) {
      if (city.allianceId == null || city.owned || city.uprising || city.abandoned || isJuniorAlliedCity(city)) continue;
      const status = cityDiplomacy(city);
      if (status.exitAt) continue;
      const peers = allianceMembers(city);
      const aid = cityUnderAttack(city.index) && alliedDefenseCallActive(city.index);
      const helped = aid && units.some((u) => !u.dead && !u.disabled && (u.mode === "alliedSupport" && u.target === city.index ||
        !u.enemy && u.guardCity === city.index && activePlayerAlly(city) ||
        u.ferry?.ferryDestination === city.index &&
          (u.ferry.ferrySupport || peers.includes(cities[u.guardCity]) || peers.includes(cities[u.ferry.guardCity]))));
      const distantPartners = peers.length > 0 && peers.every((peer) => (
        cityIsland(peer) !== cityIsland(city) && Math.hypot(peer.x - city.x, peer.z - city.z) > 420));
      const unsupported = aid && !helped;
      const isolated = distantPartners && city.stock < 260;
      const next = Math.max(0, Math.min(6, (status.grievances ?? 0) + (unsupported ? 2 : isolated && !helped ? 1 : -2)));
      if (!next && !status.grievances) continue;
      status.grievances = next;
      aiDiplomacy.set(city.index, status);
      if (next < 2) { delete status.warningAt; continue; }
      const reason = unsupported ? "求援未獲回應" : "長期無法取得同盟支援";
      if (status.warningAt == null) {
        status.warningAt = time;
        logBattle(`外交警告：${city.name} 因${reason}，正在考慮退盟。`, "warn", city);
        if (playerAllied(city)) notify(`${city.name} 對同盟不滿；若情況沒有改善，可能選擇退盟。`);
        changed = true;
      } else if ((unsupported || isolated && !helped) && next >= 4 && time >= status.warningAt + 60) {
        beginAiAllianceExit(city, status, reason);
        changed = true;
      }
    }
  }
  if (changed) { updateUI(); save(); }
}
function updateCityAlliances() {
  if (resetting) return;
  updateDiplomaticCommitments();
  if (time < nextAllianceCheck) return;
  nextAllianceCheck = time + 10;
  if (playerAlliance != null && !playerDiplomacy.exitAt && !cities.some(playerAllied)) {
    finishAllianceJointOrder(playerAlliance, "聯盟已無成員");
    scrapSharedAlliedNuclearSubs("聯盟瓦解");
    for (const unit of units) if (isPlayerReserveCombatUnit(unit) && unit.alliedReserve) {
      unit.alliedReserve = false;
      unit.alliedReserveLockedUntil = 0;
      clearJointUnitLock(unit);
    }
    playerAlliance = null;
    updateUI();
    save();
  }
  const canInvitePlayer = (city) => {
    if (!city?.scouted || !playerAllianceProposalEligible(city)) return false;
    const currentAlliance = currentTreatyAllianceId(city);
    return (!Number.isInteger(playerAlliance) ? currentAlliance != null : city.stock >= allianceJoiningFee(city)) &&
      (playerDiplomacy.formerAlliance == null || playerDiplomacy.formerAlliance !== currentAlliance ||
        (playerDiplomacy.trustUntil ?? 0) <= time);
  };
  if (allianceOffer != null && !canInvitePlayer(cities[allianceOffer])) allianceOffer = null;
  if (!playerDiplomacy.application && allianceOffer == null && time >= nextPlayerOffer) {
    nextPlayerOffer = time + 90;
    const index = cities.findIndex(canInvitePlayer);
    if (index >= 0) {
      allianceOffer = index;
      notify(playerAlliance == null
        ? `${cities[index].name} 邀請你加入聯盟。可接受或婉拒。`
        : `${cities[index].name} 申請加入你的聯盟。可接受或婉拒。`);
      updateTarget();
    }
  }
  const threatened = new Set(units.filter((unit) => !unit.enemy && !unit.dead && !unit.disabled &&
    (unit.mode === "attack" || unit.mode === "suppress")).map((unit) => unit.target));
  for (const mission of rivalMissions.values()) if (mission.phase === "attack") threatened.add(mission.target);
  for (const ship of units) if (approachingLanding(ship)) threatened.add(ship.ferryDestination);
  for (const [index, city] of cities.entries()) {
    if (city.owned && needsAlliedSupport(index)) threatened.add(index);
  }
  if (typeof updateCityAlliances._seed !== "number") {
    updateCityAlliances._seed = Math.random() * 10000;
    for (let i = 0; i < cities.length; i++) {
      cities[i]._diploBias = (Math.random() - 0.5) * 90;
      cities[i]._independence = 0.25 + Math.random() * 0.55;
    }
  }
  const cycle = Math.floor(time / 35);
  let diplomacyChanged = false;
  let diplomaticMoves = 0;
  const cityStrength = (cIdx) => {
    let str = (cities[cIdx].hp / Math.max(1, cities[cIdx].max)) * 40;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.dead && !u.disabled && u.guardCity === cIdx) str += 18;
    }
    return str;
  };
  const score = (city, other, oIdx) => {
    const sameIsland = cityIsland(city) === cityIsland(other);
    const distance = Math.hypot(city.x - other.x, city.z - other.z);
    if (distance > (sameIsland ? 240 : 560)) return Infinity;
    const partnerPower = cityStrength(oIdx);
    const randAffinity = Math.sin(updateCityAlliances._seed + oIdx * 5.7 + city.index * 3.1 + cycle * 2.1) * 75 + (other._diploBias ?? 0);
    return distance + (sameIsland ? 0 : 45) - partnerPower * 0.65 +
      (threatened.has(oIdx) ? 45 : 0) + randAffinity;
  };
  for (const [index, city] of cities.entries()) {
    if (diplomaticMoves >= 3) break;
    if (!cityDiplomaticTrustAllows(city, null) || playerAllied(city) || city.stock < allianceJoiningFee(city)) continue;
      const existing = allianceMembers(city);
    if (existing.length && time < (city.allianceChangedAt ?? 0) + 45) continue;
    const myStr = cityStrength(index);
    const underThreat = threatened.has(index) || city.hp < city.max * 0.85 || myStr < 75;
    const activeUnownedCount = cities.reduce((acc, c) => acc + (c.owned ? 0 : 1), 0);
    if (activeUnownedCount >= 6 && !existing.length && !underThreat && Math.random() < (city._independence ?? 0.5)) continue;
    let best = existing.length
      ? Math.min(...existing.map((other) => score(city, other, other.index))) - (underThreat ? 8 : 26)
      : (activeUnownedCount >= 6 ? 380 : Infinity);
    let partner = -1;
    for (const [j, candidate] of cities.entries()) {
      // 玩家盟會的新成員須由玩家回覆邀請，AI 不得自行把城邦塞進玩家的聯盟。
      if (index === j || playerAllied(candidate) || citiesAllied(city, candidate) ||
          !cityDiplomaticTrustAllows(candidate, city.allianceId, threatened.has(candidate.index)) ||
          !cityDiplomaticTrustAllows(city, candidate.allianceId, underThreat) ||
          rivalMissions.get(index)?.target === j || rivalMissions.get(j)?.target === index) continue;
      if (candidate.allianceId == null && candidate.stock < allianceJoiningFee(candidate)) continue;
      const partners = allianceMembers(candidate).length;
      if (partners >= 5 || (!partners && !playerAllied(candidate) && time < nextWorldAllianceFoundingAt)) continue;
      // 雙方各自評估安全與距離；受到威脅的盟城較願意接受新成員。
      const rating = score(city, candidate, j);
      const sponsorRating = score(candidate, city, index);
      if (rating >= best || sponsorRating > (threatened.has(j) ? 400 : 300)) continue;
      best = rating;
      partner = j;
    }
    if (partner < 0) continue;
    const candidate = cities[partner];
    const switching = existing.length > 0 && city.allianceId !== candidate.allianceId;
    // 改投必須先走公開的退盟、撤離與冷卻流程，不允許一次評估直接跳盟。
    if (switching) continue;
    if (!allianceMembers(candidate).length) {
      const occupied = new Set(cities.filter((member) => !member.owned).map((member) => member.allianceId));
      occupied.add(playerAlliance);
      candidate.allianceId = [Math.min(index, partner), Math.max(index, partner), ...cities.keys()]
        .find((id) => !occupied.has(id));
      if (candidate.allianceId == null) continue;
      candidate.stock -= allianceJoiningFee(candidate);
      candidate.allianceChangedAt = time;
      // 已有聯盟仍可接受新成員，但全地圖不能在同一輪接連創立不同聯盟。
      nextWorldAllianceFoundingAt = time + 16 + rand() * 10;
    }
    city.allianceId = candidate.allianceId;
    city.stock -= allianceJoiningFee(city);
    city.allianceChangedAt = time;
    diplomacyChanged = true;
    diplomaticMoves++;
  }
  if (diplomacyChanged) updateTarget();
}
// 只對仍需要援助、確實可到達的協防機會計責任；海空航線不確定時不扣分。
const prestigeMissedWindows = new Map();
function hasPrestigeSupport(destination) {
  return units.some(u => !u.dead && !u.disabled && (
    u.enemy && canSupportCity(destination, cities[u.guardCity]) &&
      (u.mode === "alliedSupport" && u.target === destination.index ||
      u.ferry?.ferryDestination === destination.index && u.ferry.raidGroup == null) ||
    !u.enemy && !u.allyTroop && !destination.owned && activePlayerAlly(destination) &&
      (u.mode === "guard" && u.guardCity === destination.index ||
      u.ferry?.ferrySupport && u.ferry.ferryDestination === destination.index)));
}
function verifiedPrestigeAidRoute(unit, destination) {
  if (specs[unit.type]?.domain !== "land" || specs[unit.type].antiAir || !reserveIsHealthy(unit) ||
      unit.ferry || unit.ferryStage || activeJointUnitOrder(unit) || unit.safePassageUntil > time) return false;
  const island = cityIsland(unit);
  if (!island || island !== cityIsland(destination) ||
      Math.hypot(unit.x - destination.x, unit.z - destination.z) > 180) return false;
  // 對複製的路線狀態查詢，不能移動玩家或洗掉真實命令。
  const probe = {x:unit.x,z:unit.z,type:unit.type,mode:unit.mode,guardCity:unit.guardCity,
    originCity:unit.originCity,target:null};
  return landAvoidanceWaypoint(probe,destination.x,destination.z,null,destination) !== probe;
}
function trackIgnoredPrestige(threatened) {
  const windows = new Set();
  let changed = false;
  const records = [playerDiplomacy, ...aiDiplomacy.values()];
  const hqAttacked = cityUnderAttack(PLAYER_HQ_DEFENSE);
  const isThreatened = (index) => index === PLAYER_HQ_DEFENSE ? hqAttacked : threatened.has(index);
  const ongoing = new Set([...alliedDefenseCalls.keys()].filter(isThreatened));
  for (const record of records) for (const events of [record.prestigeIgnoredThreats,record.prestigeAidIncidents]) if (events) {
    for (const id of Object.keys(events)) {
      const idx = id === PLAYER_HQ_DEFENSE ? id : Number(id);
      // 求援重發但原戰鬥還沒結束，仍是同一次事件。
      if (!isThreatened(idx)) {
        delete events[id];
        changed = true;
      }
    }
  }
  const playerBusy = hqAttacked || [...threatened].some(index => cities[index]?.owned);
  for (const idx of ongoing) {
    const destination = alliedDefenseDestination(idx);
    if (!destination || !needsAlliedSupport(idx) || hasPrestigeSupport(destination) ||
        destination.abandoned || destination.uprising || cityDiplomacy(destination).exitAt) continue;
    const actors = supportingAllies(destination);
    if (!playerBusy && !destination.owned && activePlayerAlly(destination)) actors.push("player");
    for (const actor of actors) {
      const player = actor === "player";
      if (!player && (actor.abandoned || actor.uprising || threatened.has(actor.index))) continue;
      const record = prestigeActorRecord(actor);
      if (record.prestigeIgnoredThreats?.[idx] || record.prestigeAidIncidents?.[idx] ||
          record.defensePrestigeCalls?.[idx]?.until === alliedDefenseCalls.get(idx)) continue;
      const ready = player ? units.filter(u => isPlayerReserveCombatUnit(u) && u.mode === "idle" && u.guardCity == null) :
        rivalGuards(actor.index).filter(u => reserveIsHealthy(u) && !specs[u.type].antiAir && !u.ferry);
      // 電腦城保有守軍；玩家忙於自衛、無多餘兵力時也不列入。
      if ((!player && ready.length <= (ready.length >= 3 ? 2 : 1)) ||
          !ready.some(u => verifiedPrestigeAidRoute(u,destination))) continue;
      const key = `${player ? "player" : actor.index}:${idx}`;
      windows.add(key);
      const since = prestigeMissedWindows.get(key);
      if (since == null) {
        prestigeMissedWindows.set(key,time);
      } else if (time - since >= PRESTIGE_MISSED_GRACE) {
        (record.prestigeIgnoredThreats ??= {})[idx] = true;
        const before = earnedPrestige(record,"missedPrestige");
        applyEarnedPrestige(record,"missedPrestige",3,15);
        commitPrestigeActor(actor,record);
        windows.delete(key);
        changed = true;
        const penalty = earnedPrestige(record,"missedPrestige") - before;
        if (player && penalty > 0) logBattle(`${destination.name}仍需協防且我方有安全陸路及可用兵力，逾期未援：威望 −${penalty}。`,"warn",destination);
      }
    }
  }
  for (const key of prestigeMissedWindows.keys()) if (!windows.has(key)) prestigeMissedWindows.delete(key);
  if (changed) save();
}
function updateAllianceDefense(now = false, focusIndex = null) {
  if (resetting || (!now && time < nextAllianceDefenseCheck)) return 0;
  nextAllianceDefenseCheck = time + 2;
  const threatened = new Set();
  for (const [index, until] of alliedDefenseCalls) {
    const city = alliedDefenseDestination(index);
    const ongoingHQ = index === PLAYER_HQ_DEFENSE && manualDefenseCalls.has(index) && cities.some(activePlayerAlly);
    if ((!ongoingHQ && until <= time) || !city || city.abandoned || city.uprising ||
        (index === PLAYER_HQ_DEFENSE && !ongoingHQ) || (!city.owned && city.allianceId == null) || !cityUnderAttack(index)) {
      alliedDefenseCalls.delete(index);
      manualDefenseCalls.delete(index);
      defenseAiReplies.delete(index);
      defensePlayerReplies.delete(index);
    } else if (ongoingHQ && until <= time) {
      // 戰況未解除時不讓跨海援軍因面板的回覆期限而中斷。
      alliedDefenseCalls.set(index, time + ALLIED_DEFENSE_SECONDS);
    }
  }
  for (const city of cities) {
    if (!cityUnderAttack(city.index)) continue;
    threatened.add(city.index);
    if (!alliedDefenseCallActive(city.index) &&
        (city.owned ? cities.some(activePlayerAlly) : city.allianceId != null && !cityDiplomacy(city).exitAt)) {
      alliedDefenseCalls.set(city.index, time + ALLIED_DEFENSE_SECONDS);
      defenseAiReplies.delete(city.index);
      if (!city.owned && playerAllied(city)) {
        logBattle(`${city.name} 遭到攻擊，已向聯盟請求協防。`, "ally", city);
        notify(`盟城 ${city.name} 請求協防，可從「聯盟」分頁派出援軍。`);
      } else if (city.owned) logBattle(`${city.name} 遭到攻擊，已向聯盟求援。`, "ally", city);
    }
  }
  const destinations = focusIndex == null ? [...new Set([...threatened, ...manualDefenseCalls])] : [focusIndex];
  let sent = 0;
  for (const index of destinations) {
    const city = alliedDefenseDestination(index);
    if (!city || city.abandoned || city.uprising || !needsAlliedSupport(index)) continue;
    const supportOrigins = supportingAllies(city);
    if (!supportOrigins.length) continue;
    let committed = units.filter((unit) => unit.enemy && !unit.dead && !unit.disabled &&
      canSupportCity(city, cities[unit.guardCity]) &&
      (unit.mode === "alliedSupport" && unit.target === index ||
       unit.ferry?.ferryDestination === index && unit.ferry.raidGroup == null)).length;
    if (committed >= 14) continue;
    for (const ally of supportOrigins) {
      const source = ally.index;
      if (committed >= 14) break;
      const reply = (message) => {
        if (!alliedDefenseCallActive(index) || (!city.owned && !playerAllied(city))) return;
        let replies = defenseAiReplies.get(index);
        if (!replies) defenseAiReplies.set(index, replies = new Map());
        if (replies.get(source) === message) return;
        replies.set(source, message);
        logBattle(`${ally.name} 回覆 ${city.name}：${message}。`, "ally", city);
      };
      if (threatened.has(source) || ally.uprising || ally.abandoned) {
        reply("婉拒協防，本城需留守");
        continue;
      }
      const ready = () => rivalGuards(source).filter((u) => u.ammo >= 1 && u.hp > u.max * .35 &&
        specs[u.type].damage > 0 && !specs[u.type].antiAir && !u.ferry && !u.allianceOrderLocked);
      const reserves = ready();
      const away = units.filter((unit) => unit.enemy && !unit.dead && !unit.disabled && unit.guardCity === source &&
        (unit.mode === "alliedSupport" || unit.mode === "alliedDefenseReturn" ||
          unit.mode === "embarking" || unit.mode === "aboard")).length;
      const sameLand = cityIsland(city) === cityIsland(ally);
      const keep = reserves.length + away >= 3 ? 2 : 1;
      let slots = Math.min(6 - away, reserves.length - keep, 14 - committed);
      if (slots <= 0) {
        if (!away) reply("婉拒協防，目前沒有可派兵力");
        continue;
      }
      const squad = reserves.filter((u) => specs[u.type].domain === "air" ||
        (sameLand && specs[u.type].domain === "land" && cityIsland(u) === cityIsland(city))).slice(0, slots);
      for (const u of squad) {
        clearReserveVisit(u);
        Object.assign(u, { mode: "alliedSupport", target: index });
      }
      slots -= squad.length;
      let embarked = 0;
      if (!sameLand && slots > 0 && city.landingPosition) {
        const ship = units.find((u) => u.enemy && !u.dead && !u.disabled && u.guardCity === source &&
          u.mode === "guard" && !u.ferryStage && isFerry(u));
        if (ship) {
          const cap = ship.type === "landing" ? 3 : ship.type === "supplyship" ? 4 : 8;
          const cargo = reserves.filter((u) => u.mode === "guard" && specs[u.type].domain === "land" &&
            cityIsland(u) === cityIsland(ally)).slice(0, Math.min(cap, slots));
          if (cargo.length) {
            Object.assign(ship, { mode: "ferry", ferryStage: "boarding", ferryDestination: index });
            for (const u of cargo) Object.assign(u, { mode: "embarking", ferry: ship, target: index });
            embarked = cargo.length;
          }
        }
      }
      const count = squad.length + embarked;
      committed += count;
      sent += count;
      if (count) {
        recordDefensePrestige(ally, city, count);
        reply("接受協防，援軍已出發");
      }
      else if (!away) reply("婉拒協防，目前無可走的陸路或運輸艦");
      if (count && (city.owned || playerAllied(city) || city.scouted))
        notify(`${ally.name} 派出 ${count} 支援軍前往 ${city.name}${embarked ? "（含海運）" : ""}。`);
    }
  }
  trackIgnoredPrestige(threatened);
  if (tab === "alliance" && time >= nextPrestigePanelRefresh) {
    const p = prestigeBreakdown("player");
    const el = $("#alliance-prestige");
    if (el) setText(el, `威望 ${p.total}`);
    updateSelectedAllyPrestigeChip();
    nextPrestigePanelRefresh = time + 4;
  }
  updateDefenseRequestControls();
  refreshPlayerDefenseInvite();
  return sent;
}

function isAvailableRivalGuard(unit) {
  return unit.enemy && !unit.dead && !unit.disabled && unit.mode === "guard" &&
    !unit.resourceTarget && specs[unit.type].domain !== "sea" && !activeJointUnitOrder(unit);
}
function rivalGuards(index) {
  return units.filter((unit) => unit.guardCity === index && isAvailableRivalGuard(unit));
}
function snapshotRivalPlanningGuards() {
  const byCity = new Map();
  for (const unit of units) {
    if (!Number.isInteger(unit.guardCity) || !isAvailableRivalGuard(unit)) continue;
    let guards = byCity.get(unit.guardCity);
    if (!guards) byCity.set(unit.guardCity, guards = []);
    guards.push(unit);
  }
  return byCity;
}
function validReserveEntry(entry) {
  if (typeof entry === "string") return Object.hasOwn(specs, entry);
  return Array.isArray(entry) && entry.length === 3 && Object.hasOwn(specs, entry[0]) &&
    Number.isFinite(entry[1]) && entry[1] > 0 && entry[1] <= 2000 &&
    Number.isFinite(entry[2]) && entry[2] >= 0 && entry[2] <= 200;
}
function seedCityReserve(index) {
  const city = cities[index];
  const standing = units.filter((unit) => unit.enemy && !unit.dead && unit.guardCity === index).length;
  const rosterSize = Math.min(50, 25 + index * 17 % 26 + 3 * urbanGrowth(city));
  const mix = ["infantry", "tank", "apc", "heavy", "tank", "aa",
    index % 2 ? "attackheli" : "artillery", "ifv"];
  city.reserveRoster = city.owned ? [] : Array.from({ length: Math.max(0, rosterSize - standing) },
    (_, slot) => mix[(slot + index) % mix.length]);
}
let nextReserveCheck = 0;
let updateSiegeSmokeNext = 0;
const CITY_INFRASTRUCTURE_STOCK_FLOOR = 70;
function aiLocalInfrastructurePower(city) {
  let available = 40 + (city.civicBuildings?.includes("powergrid") ? 12 : 0);
  let demand = 0;
  for (const facility of city.facilities) {
    if (facility.hp <= 0) continue;
    if (facility.type === "power") available += 80;
    demand += facility.localRescuePost ? 0 : powerCosts[facility.type] ?? 0;
  }
  return available - demand;
}
function aiInfrastructureHasPower(city, type, facility) {
  // 訓練設施與實際生產共用本城供電（不改動其他舊設施的既有行為）。
  if (type === "camp" || type === "factory" || type === "airfield") return cityTrainingHasPower(city, { type });
  const demand = facility?.localRescuePost ? 0 : powerCosts[type] ?? 0;
  return demand <= 0 || aiLocalInfrastructurePower(city) >= demand;
}
function findAiCityFacilitySite(city, avoidRunway = false, ensureSolidLand = avoidRunway) {
  const island = cityIsland(city);
  if (!island || city.facilities.length >= 8) return null;
  const reserved = [city.harborOutpost?.post, city.landingPosition?.inland, ...city.facilities, ...buildings].filter(Boolean);
  // 產線機庫要避開既有跑道、電站與街廓；狹窄舊島允許較細的候選格，但不放寬足跡規則。
  const steps=avoidRunway?48:16;
  for (const radius of avoidRunway?[14,18,22,25,28,31,35,39,43,47,52,55]:[22,28,35,43,52])
    for (let step=0;step<steps;step++) {
    const angle=(step+city.index*.31)*2*Math.PI/steps;
    const site = { x: city.x + Math.cos(angle) * radius, z: city.z + Math.sin(angle) * radius };
    if (avoidRunway && city.airBase) {
      const b=city.airBase, dx=site.x-b.x,dz=site.z-b.z;
      if (Math.abs(dx*b.dx+dz*b.dz)<b.half+9 && Math.abs(dx*b.dz-dz*b.dx)<9) continue;
    }
    if (!clearOfOtherCities(city, site.x, site.z, 28) || cityBuildingAt(site.x, site.z, 3) ||
        reserved.some(p => Math.hypot(site.x - p.x, site.z - p.z) < 8) ||
        ![[0,0],[-2.5,-2.5],[-2.5,2.5],[2.5,-2.5],[2.5,2.5]].every(([dx,dz]) =>
          cityIsland({x:site.x+dx,z:site.z+dz}) === island &&
          (!ensureSolidLand || isSolidIslandLand(site.x+dx,site.z+dz)))) continue;
    return site;
  }
  return null;
}
const OPEN_CAMP_MIN_DISTANCE = 60;
const OPEN_CAMP_MAX_DISTANCE = 86;
const REMOTE_CAMP_MIN_DISTANCE = 100;
const REMOTE_CAMP_MAX_DISTANCE = 168;
const CAMP_CLAIM_RADIUS = 12;
const CAMP_SURVEY_SECONDS = 12;
const CAMP_BUILD_SECONDS = 24;

function campDistance(city, point) {
  return Math.hypot(point.x - city.x, point.z - city.z);
}
function isRemoteCampSite(city, site) {
  const distance = campDistance(city, site);
  return distance >= REMOTE_CAMP_MIN_DISTANCE && distance <= REMOTE_CAMP_MAX_DISTANCE;
}
function isOpenLandCamp(city, facility) {
  return facility?.type === "camp" && !!facility.aiSite && campDistance(city, facility) >= OPEN_CAMP_MIN_DISTANCE;
}
function campExclusions(city) {
  const circles = [{ center: base, radius: 30 }];
  const runways = [];
  for (const other of cities) {
    if (campDistance(city, other) > REMOTE_CAMP_MAX_DISTANCE * 2 + 45) continue;
    if (other !== city) {
      circles.push({ center: other, radius: cityDefenseRadius(other) + 8 });
      for (const pad of other.developmentPads ?? []) circles.push({ center: pad, radius: pad.radius + 6 });
      const reserved = other.aiFacilityWork?.openSite;
      if (reserved) circles.push({ center: reserved, radius: CAMP_CLAIM_RADIUS });
    }
    const harbor = other.harborOutpost?.post;
    if (harbor) circles.push({ center: harbor, radius: 10 });
    if (other.airBase) runways.push(other.airBase);
    for (const facility of other.facilities) {
      const claim = isOpenLandCamp(other, facility) && !other.abandoned;
      if (facility.hp > 0 || claim)
        circles.push({ center: facility, radius: claim ? CAMP_CLAIM_RADIUS : 6 });
    }
  }
  for (const building of buildings) if (building.hp > 0) circles.push({ center: building, radius: 6 });
  return { city, island: cityIsland(city), circles, runways };
}

function campPointClear(context, x, z, clearance = 0) {
  if (!worldContains(context.island, x, z) || !isSolidIslandLand(x, z)) return false;
  for (const { center, radius } of context.circles)
    if ((x-center.x)**2 + (z-center.z)**2 < (radius + clearance)**2) return false;
  for (const runway of context.runways) {
    const dx = x - runway.x, dz = z - runway.z;
    if (Math.abs(dx*runway.dx + dz*runway.dz) < runway.half + 4 + clearance &&
        Math.abs(dx*runway.dz - dz*runway.dx) < 5 + clearance) return false;
  }
  return !cityBuildingAt(x,z,clearance);
}

function campCorridorClear(context, from, to) {
  const steps = Math.ceil(Math.hypot(to.x-from.x,to.z-from.z)/0.75);
  for (let i=1; i<=steps; i++) {
    const t=i/steps;
    if (!campPointClear(context, from.x+(to.x-from.x)*t, from.z+(to.z-from.z)*t, 0.5)) return false;
  }
  return true;
}

function campConstructionRoute(context, builder, site) {
  const clear = (a,b) => campDistance(context.city,b) <= REMOTE_CAMP_MAX_DISTANCE + 12 &&
    campCorridorClear(context,a,b);
  if (clear(builder,site)) return [site];
  return worldGroundRoute(context.island,builder,site,clear,8);
}

function openLandCampSiteLegal(city, site, restoring = false, context = null) {
  if (!worldCampaign || !site || !Number.isFinite(site.x) || !Number.isFinite(site.z)) return false;
  const distance = campDistance(city, site);
  const remote = isRemoteCampSite(city, site);
  if (!remote && (distance < OPEN_CAMP_MIN_DISTANCE || distance > OPEN_CAMP_MAX_DISTANCE)) return false;
  const ground = context?.island ?? cityIsland(city);
  if (!ground) return false;
  const margin = remote ? CAMP_CLAIM_RADIUS : 4;
  const offsets = [[0,0],[-margin,0],[margin,0],[0,-margin],[0,margin],[-4,-4],[-4,4],[4,-4],[4,4]];
  if (restoring) return offsets.every(([x,z]) => worldContains(ground,site.x+x,site.z+z) &&
    isSolidIslandLand(site.x+x,site.z+z));
  context ??= campExclusions(city);
  return offsets.every(([dx,dz]) => campPointClear(context, site.x+dx, site.z+dz, 3));
}

function availableCampCrew(city) {
  const ground = cityIsland(city);
  return units.filter(unit => unit.guardCity === city.index && unit.enemy === !city.owned &&
    !unit.dead && !unit.disabled && unit.mode === "guard" && !unit.ferry && !unit.resourceTarget &&
    !unit.allianceOrderLocked && !unit.alliedReserve && !unit.reserveVisit && specs[unit.type].domain === "land" &&
    specs[unit.type].damage > 0 && unit.hp > unit.max * 0.55 && unit.ammo >= 1 &&
    campDistance(city,unit) < 34 && cityIsland(unit) === ground);
}

function findOpenLandCampSite(city, remote = false, crew = null) {
  if (!worldCampaign || city.facilities.length >= 8 || !cityIsland(city)) return null;
  const context = campExclusions(city);
  for (const radius of remote ? [106,126,146,166] : [62,70,78]) for (let i=0;i<24;i++) {
    const angle = (i/24)*Math.PI*2 + city.index*.19;
    const site = {x:city.x+Math.cos(angle)*radius,z:city.z+Math.sin(angle)*radius};
    if (!openLandCampSiteLegal(city,site,false,context)) continue;
    if (!crew) return site;
    const builder = crew.find(unit => campCorridorClear(context, unit, site));
    if (builder) return { site, builder };
  }
  return null;
}
function nextAiCityFacilityWork(city) {
  const existing = (type) => city.facilities.find(f => f.type === type);
  // 有原地基就先修復，不另占用一個據點；復原後才考慮擴建。
  let type = CITY_INFRASTRUCTURE_TYPES.find(key => city.facilities.some(f=>f.type===key && f.hp<=0));
  const mandatory = !!type;
  if (!type) type = CITY_INFRASTRUCTURE_TYPES.find(key => {
    return city.facilities.some(f=>f.type===key && f.hp>0 && f.hp<f.max*.6);
  });
  if (!type && time >= 120 + (city.index % 7) * cityEconomyInterval) {
    const factory = cityTrainingFacility(city, "tank");
    const needsCamp = !existing("camp") && !cityTrainingFacility(city, "infantry") &&
      (!factory || !cityTrainingHasPower(city, factory));
    if (needsCamp) type = "camp"; // 獨立與自治城可以用本城庫存設營，直轄城仍由玩家決定。
  }
  if (!type && !city.owned && time >= 120 + (city.index % 7) * cityEconomyInterval) {
    const established = (city.fortressTier ?? 1) >= 2 || city.isRelocatedCapital ||
      city.dynastyName || city.name.includes("首");
    if (!existing("repair")) type = "repair";
    else if (established && !existing("power") && (aiLocalInfrastructurePower(city) < 0 ||
        existing("factory")?.hp > 0 && !cityTrainingHasPower(city, {type:"factory"}))) type = "power";
    else if (established && !["supply","arms","refinery"].some(key => existing(key)?.hp > 0)) type = "supply";
    else if (established && !existing("factory")) type = "factory";
    else if ((city.fortressTier ?? 1) >= 2 && existing("factory")?.hp > 0 && !existing("arms"))
      type = "arms";
  }
  const mature = !type && !city.owned && worldCampaign && time >= 240 &&
    Math.floor(time / cityEconomyInterval) % 7 === city.index % 7 && existing("camp")?.hp > 0 &&
    !city.facilities.some(f=>isOpenLandCamp(city,f) && isRemoteCampSite(city,f));
  if (mature) return openCampDevelopmentPlan(city, true);
  if (!type) return null;
  let facility = city.facilities.find(f=>f.type===type && f.hp<=0) ??
    city.facilities.find(f=>f.type===type && f.hp<f.max*.6) ?? existing(type);
  if (type !== "power" && (!facility || facility.hp <= 0) && !aiInfrastructureHasPower(city,type,facility)) {
    if (existing("power")?.hp > 0 || city.owned && !existing("power")) return null;
    type = "power";
    facility = existing(type);
  }
  const openCamp = !facility && type === "camp" ? openCampDevelopmentPlan(city, false) : null;
  if (openCamp) return openCamp;
  if (!facility && !findAiCityFacilitySite(city)) return null;
  const price = buildSpecs[type].cost;
  const cost = !facility ? price : facility.hp <= 0 ? Math.ceil(price * .8) :
    Math.max(25, Math.ceil(price * .55 * (1 - facility.hp / facility.max)));
  return { cost, mandatory, job: { type, remaining: facility?.hp > 0 ? 12 : 24,
    slot: facility ? city.facilities.indexOf(facility) : undefined,
    rebuild: facility?.hp <= 0 || undefined } };
}
function openCampDevelopmentPlan(city, remote) {
  const cost = buildSpecs.camp.cost;
  if (!worldCampaign || city.stock < cost + CITY_INFRASTRUCTURE_STOCK_FLOOR || city.facilities.length >= 8 ||
      !aiInfrastructureHasPower(city,"camp")) return null;
  const crew = availableCampCrew(city);
  if (crew.length < 2) return null;
  const plan = findOpenLandCampSite(city,remote,crew);
  return plan ? { cost, job:{ type:"camp", remaining:CAMP_BUILD_SECONDS, openSite:plan.site,
    campPhase:"travel", builder:plan.builder } } : null;
}

function openCampWorkDescription(city) {
  const job = city.aiFacilityWork;
  const name = isRemoteCampSite(city,job.openSite) ? "遠地訓練營" : "外圍訓練營";
  if (city.uprising || campWorkChecks.get(job)?.paused) return name + "：工程暫停";
  if (!job.builder || job.builder.dead || job.builder.disabled) return name + "：等待施工隊";
  if (campDistance(job.openSite,job.builder) > 5.5) return name + "：施工隊徒步前往";
  if (job.campPhase === "survey")
    return name + (job.remaining > 0 ? `：現地勘查剩 ${Math.ceil(job.remaining)} 秒` : "：等待本城庫存");
  return name + `：施工剩 ${Math.ceil(job.remaining)} 秒`;
}

function stopOpenCampWork(city) {
  const job = city.aiFacilityWork;
  if (!job?.openSite) return;
  if (job.builder?.mode === "campWork") job.builder.mode = "guard";
  city.aiFacilityWork = undefined;
}

function assignOpenCampCrew(job, builder) {
  job.builder = builder;
  Object.assign(builder,{mode:"campWork",landAvoidance:null,progressWatch:null});
}
function campHasOpposition(builder,site) {
  return !!builder && units.some(u=>u!==builder && !u.dead && !u.disabled && !u.ferry &&
    specs[u.type].domain === "land" && specs[u.type].damage > 0 &&
    (u.x-site.x)**2+(u.z-site.z)**2 < CAMP_CLAIM_RADIUS**2 && !areUnitsAllied(builder,u));
}

const campWorkChecks = new WeakMap();
const campRoutes = new WeakMap();

function advanceCampCrew(job, builder, context, dt) {
  const site = job.openSite;
  let travel = campRoutes.get(job);
  if (!travel || travel.builder !== builder || !travel.route.length && travel.retry <= time) {
    travel = { builder, route: campConstructionRoute(context,builder,site), leg:0, retry:time+6 };
    campRoutes.set(job,travel);
  }
  if (!travel.route.length) return false;
  let waypoint = travel.route[travel.leg];
  if (travel.leg < travel.route.length-1 && campDistance(waypoint,builder) < 0.2)
    waypoint = travel.route[++travel.leg];
  const stopRadius = travel.leg === travel.route.length-1 ? 5.25 : 0;
  const distance = campDistance(waypoint,builder);
  const step = Math.min(distance - stopRadius, specs[builder.type].speed * dt);
  if (step <= 0) return true;
  const dx = (waypoint.x-builder.x)/distance, dz = (waypoint.z-builder.z)/distance;
  if (campPointClear(context,builder.x+dx*step,builder.z+dz*step,0.5)) {
    builder.mesh.rotation.y = turnToward(builder.mesh.rotation.y,Math.atan2(dx,dz)+Math.PI,dt*6).angle;
    advanceUnit(builder,dx*step,dz*step);
    builder.mesh.position.set(builder.x,.25,builder.z);
  }
  if (observeProgress(builder,waypoint,campDistance(waypoint,builder))) campRoutes.delete(job);
  return true;
}

function updateOpenCampWork(city, dt) {
  const job = city.aiFacilityWork, site = job.openSite;
  if (city.abandoned || city.hp <= 0 || city.owned && !city.autonomous || city.facilities.length >= 8) {
    stopOpenCampWork(city);
    return;
  }
  let check = campWorkChecks.get(job);
  if (!check || time >= check.next) {
    const context = campExclusions(city);
    const legal = openLandCampSiteLegal(city,site,false,context);
    if (!legal && !job.campPaid) {
      stopOpenCampWork(city);
      return;
    }
    check = { context, next: time + 1, paused: !legal || city.uprising || cityUnderAttack(city.index) ||
      !aiInfrastructureHasPower(city,"camp") || campHasOpposition(job.builder,site) };
    campWorkChecks.set(job,check);
  }
  if (check.paused) return;
  let builder = job.builder;
  if (!builder || builder.dead || builder.disabled || builder.mode !== "campWork" ||
      builder.guardCity !== city.index || builder.enemy === city.owned) {
    const waiting = campRoutes.get(job);
    if (waiting?.retry > time) return;
    const crew = availableCampCrew(city);
    let route = [];
    builder = crew.length >= 2 ? crew.find(u=>{
      route = campConstructionRoute(check.context,u,site);
      return route.length;
    }) : null;
    if (!builder) {
      job.builder = undefined;
      campRoutes.set(job,{ route:[], retry:time+6 });
      return;
    }
    assignOpenCampCrew(job,builder);
    campRoutes.set(job,{ builder, route, leg:0 });
  }
  if ((builder.lastAttackedAt ?? -Infinity) > time - 4) return;
  if (campDistance(site,builder) > 5.5) {
    if (!advanceCampCrew(job,builder,check.context,dt) && !job.campPaid) stopOpenCampWork(city);
    return;
  }
  if (job.campPhase === "travel") {
    job.campPhase = job.campPaid ? "build" : "survey";
    if (!job.campPaid) job.remaining = isRemoteCampSite(city,site) ? CAMP_SURVEY_SECONDS : 0;
  }
  job.remaining = Math.max(0,job.remaining-dt);
  if (job.remaining > 0 || campHasOpposition(builder,site)) return;
  if (job.campPhase === "survey") {
    const cost = buildSpecs.camp.cost;
    if (city.stock < cost + CITY_INFRASTRUCTURE_STOCK_FLOOR) return;
    city.stock -= cost;
    Object.assign(job,{campPhase:"build",campPaid:true,remaining:CAMP_BUILD_SECONDS});
    return;
  }
  if (!openLandCampSiteLegal(city,site) || !addCityFacility(city,"camp",null,site)) {
    stopOpenCampWork(city);
    return;
  }
  builder.guardAnchor = { home:city, x:builder.x, z:builder.z };
  stopOpenCampWork(city);
  const activity = isRemoteCampSite(city,site) ? "取得無主地塊並建成遠地訓練營" : "建成外圍訓練營";
  logBattle(`${city.name}${activity}，原施工隊留守。`,"resource",site);
  if (cities[selected] === city && !selectedResourceIsland) updateTarget();
}

function isCityShipyardSite(city, site) {
  const post=city.harborOutpost?.post;
  return !!post && Math.hypot(site.x-post.x,site.z-post.z)<1;
}
function cityNavalDeploymentPoint(city, type, checkTraffic = true) {
  const berth=city.harborOutpost?.berth;
  if (!berth || !waterRouteClear(berth,berth)) return null;
  const radius=shipHullRadius(type);
  const safe=(x,z)=>seaHullClear(x,z,radius) && waterRouteClear(berth,{x,z}) &&
    (!checkTraffic || !units.some(u=>!u.dead && specs[u.type]?.domain === "sea" &&
      Math.hypot(x-u.x,z-u.z)<radius+shipHullRadius(u.type)+1));
  if (safe(berth.x,berth.z)) return {x:berth.x,z:berth.z};
  for(let ring=4;ring<=32;ring+=4) for(let step=0;step<16;step++){
    const angle=step*Math.PI/8;
    const x=berth.x+ring*Math.cos(angle),z=berth.z+ring*Math.sin(angle);
    if(safe(x,z)) return {x,z};
  }
  return null;
}
function cityProductionWorkPlan(city,type,foundation = null) {
  if (!city || (foundation ? !city.facilities.includes(foundation) || foundation.type !== type ||
      foundation.hp !== 0 || !isRebuildableFacility(type) : !Object.hasOwn(CITY_PRODUCTION_WORK,type))) return null;
  const existing=foundation ?? city.facilities.find(f=>f.type===type && (type!=="port" || isCityShipyardSite(city,f))) ??
    (type==="port" ? city.facilities.find(f=>f.type===type) : null);
  const relocate=type==="port" && !!existing && !isCityShipyardSite(city,existing);
  if (existing?.hp>0 && !relocate) return null;
  if (type==="port" && !cityNavalDeploymentPoint(city,"ship",false)) return null;
  const site=type==="port" ? city.harborOutpost?.post : findAiCityFacilitySite(city,type==="airfield",true);
  if (!existing && (!site || city.facilities.length>=8 ||
      city.facilities.some(f=>f.type===type && f.hp>0))) return null;
  const price = CITY_PRODUCTION_WORK[type] ?? buildSpecs[type].cost;
  const cost = existing && !relocate ? Math.ceil(price * .8) : price;
  return {cost,job:{type,remaining:FACILITY_REBUILD_SECONDS,owner:cityTrainingOwner(city),
    slot: existing ? city.facilities.indexOf(existing) : undefined,
    rebuild:existing?.hp<=0 || undefined,relocate:relocate || undefined}};
}
function cityProductionWorkBlock(city, type, plan, continuing = false) {
  if (city.abandoned || city.uprising || city.hp <= 0) return "城市暫停施工";
  if (cityUnderAttack(city.index)) return "城市受攻，工程暫停";
  if (time - (city.lastFortAssaultAt ?? -Infinity) < cityEconomyInterval) return "等待停火穩定";
  if (type === "airfield" && !cityTrainingHasPower(city,{type})) return "航空工位需本城足夠供電";
  if (plan?.job.rebuild && type !== "airfield" &&
      !aiInfrastructureHasPower(city,type,city.facilities[plan.job.slot])) return "本城供電不足，工程暫停";
  if (continuing) return "";
  if (city.aiFacilityWork) return "本城已有施工排程";
  if (!plan) return "無可用工位或出海航道";
  if (city.stock < plan.cost + CITY_INFRASTRUCTURE_STOCK_FLOOR) return "本城庫存不足";
  return "";
}
function queueCityProductionWork(city,type,foundation = null) {
  if (!city) return false;
  const plan=cityProductionWorkPlan(city,type,foundation);
  if (cityProductionWorkBlock(city,type,plan)) return false;
  city.stock-=plan.cost;
  city.aiFacilityWork=plan.job;
  return true;
}
function updateAiCityInfrastructure(city, paidDt = null) {
  if (city.abandoned || city.hp <= 0 || (city.owned && !city.autonomous && city.aiFacilityWork?.owner==null) ||
      (city.aiFacilityWork?.owner!=null && city.aiFacilityWork.owner!==cityTrainingOwner(city))) {
    if (city.aiFacilityWork?.openSite) stopOpenCampWork(city);
    else city.aiFacilityWork = undefined;
    return;
  }
  if (city.uprising || cityUnderAttack(city.index) || time - (city.lastFortAssaultAt ?? -Infinity) < cityEconomyInterval) return;
  const job = city.aiFacilityWork;
  if (job?.openSite) return 0;
  if ((job?.owner!=null) !== (paidDt!=null)) return 0;
  if (job && !(job.owner==null ? CITY_INFRASTRUCTURE_TYPES.includes(job.type) :
      Object.hasOwn(CITY_PRODUCTION_WORK,job.type) || job.rebuild === true && isRebuildableFacility(job.type))) {
    city.aiFacilityWork = undefined;
    return;
  }
  if (!job) {
    const plan = nextAiCityFacilityWork(city);
    if (!plan) return 0;
    const required = plan.cost + CITY_INFRASTRUCTURE_STOCK_FLOOR;
    if (city.stock < required) return plan.mandatory ? required : 0;
    city.aiFacilityWork = plan.job;
    if (plan.job.openSite) assignOpenCampCrew(plan.job,plan.job.builder);
    else city.stock -= plan.cost;
    return 0;
  }
  const facility = Number.isInteger(job.slot) ? city.facilities[job.slot] : null;
  if (Number.isInteger(job.slot) && (facility?.type !== job.type || facility.hp <= 0 && !job.rebuild) ||
      job.slot == null && city.facilities.some(f => f.type === job.type &&
        (job.type!=="port" || isCityShipyardSite(city,f)))) {
    city.aiFacilityWork = undefined;
    return;
  }
  // 失去供電時不能完工；放棄現有施工計畫，下一輪可以優先安排發電站。
  if (job.type !== "power" && (!facility || facility.hp <= 0) &&
      !(job.owner!=null && job.type==="airfield" ? cityTrainingHasPower(city,{type:job.type}) :
        aiInfrastructureHasPower(city,job.type,facility))) {
    if(job.owner!=null) return; // 本城已付款，暫停等恢復，不重扣工程預算。
    city.aiFacilityWork = undefined;
    return;
  }
  const paidSite=job.owner!=null && job.type==="port" ? city.harborOutpost?.post : null;
  if (job.owner!=null && (!facility && city.facilities.length>=8 ||
      job.type==="port" && !cityNavalDeploymentPoint(city,"ship",false))) return;
  const site=facility ? null : paidSite ?? findAiCityFacilitySite(city,job.owner!=null && job.type==="airfield",job.owner!=null);
  if(job.owner!=null && !facility && !site) return;
  job.remaining = Math.max(0, job.remaining - (paidDt ?? cityEconomyInterval));
  if (job.remaining > 0) return;
  city.aiFacilityWork = undefined;
  const rebuilding = facility?.hp <= 0;
  if (facility) {
    if(job.relocate===true && paidSite){
      Object.assign(facility,{x:paidSite.x,z:paidSite.z,aiSite:{x:paidSite.x,z:paidSite.z}});
      facility.mesh.position.set(paidSite.x-city.x,.2,paidSite.z-city.z);
      cityFacilityRevision++;
      operationalFacilityKey="";
    }
    facility.hp = rebuilding ? facility.max : Math.min(facility.max, facility.hp + facility.max * .6);
    if (rebuilding) completeFacilityRebuild(facility);
    facility.mesh.visible = !!(city.owned || city.scouted);
  } else {
    if (!site || !addCityFacility(city, job.type, null, site)) return;
  }
  if (city.owned || city.scouted)
    logBattle(`${city.name} 已${!facility ? "建成" : rebuilding ? "重建" : "修復"}${buildSpecs[job.type].name}。`, city.owned || playerAllied(city) ? "ally" : "info", city);
  if(job.owner!=null) return 0;
  const next = nextAiCityFacilityWork(city);
  return next?.mandatory ? next.cost + CITY_INFRASTRUCTURE_STOCK_FLOOR : 0;
}
function updateCityProductionGovernment(city) {
  const owner = cityTrainingOwner(city);
  if (city.cityTraining) city.cityTraining.owner = owner;
  if (city.aiFacilityWork?.owner != null) city.aiFacilityWork.owner = owner;
  for (const facility of city.facilities ?? []) {
    if (facility.supplyLane) facility.supplyLane.owner = owner;
  }
}
function cityTrainingOwner(city) {
  return city.owned ? city.autonomous ? "自治" : "直轄" : `城邦:${city.nation ?? ""}`;
}
function cityTrainingSites(city, type) {
  const island = cityIsland(city);
  if (!island) return [];
  const usable = f => f.type === type && f.hp > 0 && cityIsland(f) === island &&
    isSolidIslandLand(f.x,f.z);
  const local = city.facilities.filter(f=>usable(f) && (type!=="port" || isCityShipyardSite(city,f)));
  if (!city.owned || type==="port") return local;
  // 直接用建設列在本城附近落地的基地也可支援；不可借用鄰城或總部的遠方設施。
  for (const f of buildings) {
    if (f.type !== type || f.hp <= 0) continue;
    const distance = Math.hypot(f.x-city.x,f.z-city.z);
    if ((distance > 48 && !withinDevelopmentPad(city,f.x,f.z)) ||
        distance >= Math.hypot(f.x-base.x,f.z-base.z) || !usable(f)) continue;
    if (cities.some(other => other !== city && other.owned && !other.abandoned &&
        Math.hypot(f.x-other.x,f.z-other.z) < distance)) continue;
    local.push(f);
  }
  return local;
}
function cityTrainingFacility(city,type,site=null) {
  const detail=CITY_TRAINING[type];
  if (!detail) return null;
  const facilities=cityTrainingSites(city,detail.facility);
  if (site) return facilities.find(f=>Math.hypot(site.x-f.x,site.z-f.z)<.05) ?? null;
  const remoteCamp = type === "infantry" && facilities.find(f=>isOpenLandCamp(city,f) && isRemoteCampSite(city,f));
  return remoteCamp || facilities[0] || null;
}
function cityTrainingHasPower(city, facility) {
  // 本地基礎電力可維持小型訓練營，重型生產需要本地電源。
  const available = 5 + (city.civicBuildings?.includes("powergrid") ? 12 : 0) +
    cityTrainingSites(city,"power").length * 80;
  return available >= (powerCosts[facility.type] ?? 0);
}
function cityTrainingBlock(city, type) {
  if (city.uprising || city.abandoned || city.hp <= 0) return "城市暫停生產";
  const detail = CITY_TRAINING[type];
  const site=city.cityTraining?.type===type ? city.cityTraining.site : null;
  const facility = cityTrainingFacility(city,type,site);
  if (!facility) return `需要本城可用的${buildSpecs[detail.facility].name}`;
  if (!cityTrainingHasPower(city, facility)) return `本城${buildSpecs[detail.facility].name}缺電`;
  if (detail.facility==="airfield" && !cityTrainingAirstrip(city,facility)) return "缺少本城可安全起飛的跑道";
  if (detail.facility==="port" && !cityNavalDeploymentPoint(city,type,false)) return "本城造船廠缺少可用下水航道";
  return "";
}
function queueCityTraining(city, type) {
  if (!city || !Object.hasOwn(CITY_TRAINING, type) || city.cityTraining || cityTrainingBlock(city, type))
    return false;
  const detail = CITY_TRAINING[type];
  if (city.stock < detail.cost || (city.owned && !city.autonomous &&
      friendlyCount() + combatTrainingCount() + 1 > armyLimit() + 1e-6)) return false;
  const facility=cityTrainingFacility(city,type);
  city.stock -= detail.cost;
  const site=specs[type].domain==="land" && !isOpenLandCamp(city,facility) ? undefined : {x:facility.x,z:facility.z};
  city.cityTraining = { type, remaining: detail.seconds, owner: cityTrainingOwner(city),...(site && {site}) };
  return true;
}
function queueCityGroundTraining(city,type) {
  return Object.hasOwn(CITY_GROUND_TRAINING,type) && queueCityTraining(city,type);
}
const DIRECT_CITY_GROUND_TARGET = 4;
const DIRECT_CITY_HQ_HEADROOM = 4;
const directCityAutoTraining = city => !!city?.owned && !city.autonomous && !city.outpost;
function directCityGroundRosterUnit(unit) {
  return !unit.dead && !unit.enemy && !unit.allyTroop && unit.autonomousHome == null &&
    specs[unit.type].domain === "land" && specs[unit.type].damage > 0;
}
function directCityAutoTrainingPlan(city, count, commanderCount) {
  if (city.uprising || city.abandoned || city.hp <= 0) return { reason:"城市暫停生產" };
  if (count >= DIRECT_CITY_GROUND_TARGET) return { reason:`已達平時補充目標 ${count}/${DIRECT_CITY_GROUND_TARGET} 支` };
  if (friendlyCount() + combatTrainingCount() + 1 + DIRECT_CITY_HQ_HEADROOM > armyLimit() + 1e-6)
    return { reason:`保留全軍 ${DIRECT_CITY_HQ_HEADROOM} 個編制給玩家` };
  const options = commanderCount > 0 ? ["tank","infantry"] : ["infantry","tank"];
  let minimum = Infinity;
  const blocked = [];
  for (const type of options) {
    const reason = cityTrainingBlock(city,type);
    if (reason) { blocked.push(reason); continue; }
    const stockRequired = CITY_GROUND_TRAINING[type].cost + CITY_INFRASTRUCTURE_STOCK_FLOOR;
    if (city.stock >= stockRequired) return {type};
    minimum = Math.min(minimum,stockRequired);
  }
  return {reason:Number.isFinite(minimum) ? `庫存需達 ${minimum}（預留 ${CITY_INFRASTRUCTURE_STOCK_FLOOR}）` : blocked.join("／")};
}
function showCityGroundTraining(city) {
  const status = $("#citytrainingstatus");
  const section = $("#cityairsea");
  const canOrder = !!city?.owned && !city.autonomous && !city.abandoned && !city.uprising;
  if (section) section.hidden = !canOrder;
  if (canOrder) {
    for (const type of ["heli","jet","landing","ship"]) {
      const btn = $(`#citytrain${type}`);
      if(!btn) continue;
      const detail=CITY_TRAINING[type], block=cityTrainingBlock(city,type);
      btn.disabled=!!city.cityTraining || !!block || city.stock<detail.cost ||
        friendlyCount()+combatTrainingCount()+1>armyLimit()+1e-6;
      btn.title=block || `${detail.seconds} 秒 · 從本城工位起飛或下水`;
    }
    for(const [type,name] of [["airfield","航空工位"],["port","造船廠"],["power","發電站"]]) {
      const btn=$(`#citybuild${type}`);
      if(!btn) continue;
      const plan=cityProductionWorkPlan(city,type);
      const block = cityProductionWorkBlock(city,type,plan);
      btn.disabled=!!block;
      setText(btn,`本城排程${plan?.job.relocate?"遷建":plan?.job.rebuild?"重建":"建造"}${name}${plan?` · 庫存 ${plan.cost}`:""}`);
      btn.title=block || `城市工程 · 保留基本庫存 ${CITY_INFRASTRUCTURE_STOCK_FLOOR}`;
    }
    const a=cityTrainingBlock(city,"jet"), b=cityTrainingBlock(city,"ship");
    setText($("#cityairseastatus"),`城市跑道與泊位不等於生產。空軍：${a||"可生產"}；海軍：${b||"可生產"}。`);
  }
  if (!status) return;
  status.hidden = !city || (!city.owned && !city.scouted && !playerAllied(city));
  if (status.hidden) return;
  const job = city.cityTraining;
  const info = job
    ? `${specs[job.type].name} · ${cityTrainingBlock(city,job.type) || (job.remaining > 0
      ? `剩 ${Math.ceil(job.remaining)} 秒`
      : "完成，等待安全部署或編制空額")}`
    : "無排程";
  let automation = "";
  const directAuto = directCityAutoTraining(city);
  if (directAuto) {
    if (job) automation = " · 陸軍自動補充已啟用";
    else {
      const own = units.filter(unit => directCityGroundRosterUnit(unit) &&
        (unit.guardCity ?? unit.originCity) === city.index);
      const plan = directCityAutoTrainingPlan(city,own.length,own.filter(unit => unit.type === "infantry").length);
      automation = ` · 陸軍自動補充：${plan.reason || `下一輪訓練${specs[plan.type].name}`}`;
    }
  }
  if (city.owned && !city.autonomous && city.outpost) automation = " · 軍事據點不自動補充陸軍";
  const campWork = city.aiFacilityWork?.openSite ? openCampWorkDescription(city) : "";
  const remoteCamp = city.facilities.find(f=>isOpenLandCamp(city,f) && isRemoteCampSite(city,f));
  const claim = remoteCamp && !city.abandoned
    ? ` · ${city.owned ? "我方" : ""}遠地領土：${remoteCamp.hp > 0 ? "營地可用" : "營地待重建"}` : "";
  const work = (campWork ? ` · ${campWork}` : "") + claim;
  setText(status, `本城軍事生產：${directAuto && !job ? "無產製中訂單" : info}${automation}${work} · 庫存 ${Math.floor(city.stock)}`);
}
function orderCityTraining(type) {
  const city = !selectedResourceIsland && cities[selected];
  if (!city?.owned || city.autonomous || campaignDefeated()) return;
  if (!queueCityTraining(city,type)) {
    notify(cityTrainingBlock(city,type) || "本城訓練中，或本城庫存／全軍編制不足。");
    return;
  }
  notify(`${city.name}開始訓練${specs[type].name}（使用本城庫存 ${CITY_TRAINING[type].cost}）。`, "info", city);
  showCityGroundTraining(city);
  save();
}
for(const type of ["heli","jet","landing","ship"]) $(`#citytrain${type}`)?.addEventListener("click",()=>orderCityTraining(type));
for(const type of Object.keys(CITY_PRODUCTION_WORK)) $(`#citybuild${type}`)?.addEventListener("click",()=>{
  const city=!selectedResourceIsland && cities[selected];
  if (!city?.owned || city.autonomous || campaignDefeated() || !queueCityProductionWork(city,type)) return;
  notify(`${city.name}開始本城${buildSpecs[type].name}工程，已支付本地庫存。`,"info",city);
  updateTarget();
  save();
});
function cityTrainingAirstrip(city,facility) {
  if(city.facilities.includes(facility)) return canUseCityAirBase({enemy:!city.owned,guardCity:city.index},city) ? city.airBase : null;
  // 玩家獨立興建的跑道也必須在本城同一實際地塊，不能借用海岸、浮橋或鄰城。
  if (!airfieldRunwayFits(facility.x,facility.z,cityIsland(city))) return null;
  if (!worldCampaign) {
    const island=cityIsland(city);
    for(let i=0;i<=6;i++) for(let j=0;j<=24;j++) {
      const x=facility.x+1.3+i*.9,z=facility.z-13+j;
      const nx=(x-island.x)*island.invRX,nz=(z-island.z)*island.invRZ;
      if(nx*nx+nz*nz>=islandRadiusFactor(island,Math.atan2(nz,nx))**2) return null;
    }
  }
  return constructionAirBase(facility);
}
function cityTrainingDeploymentPoint(city, facility) {
  // 部隊要走出本城實際工位；沒有相連陸地則不改用總部傳送。
  const island = cityIsland(city);
  const angle = Math.atan2(city.z - facility.z, city.x - facility.x);
  for (let i = 0; i < 8; i++) {
    const heading = angle + i * Math.PI / 4;
    const x = facility.x + 5 * Math.cos(heading), z = facility.z + 5 * Math.sin(heading);
    if (isSolidIslandLand(x,z) && cityIsland({x,z}) === island &&
        !city.facilities.some(f => f.hp > 0 && Math.hypot(f.x-x,f.z-z) < 3.5)) return {x,z};
  }
  return null;
}
function updateCityGroundTraining(dt) {
  for (const city of cities) {
    if (city.aiFacilityWork?.openSite) updateOpenCampWork(city,dt);
    else if (city.aiFacilityWork?.owner!=null) updateAiCityInfrastructure(city,dt);
    const job = city.cityTraining;
    if (!job) continue;
    if (job.owner !== cityTrainingOwner(city) || city.abandoned) {
      delete city.cityTraining;
      continue;
    }
    if (cityTrainingBlock(city,job.type)) continue;
    job.remaining = Math.max(0, job.remaining - dt);
    if (job.remaining) continue;
    if (city.owned && city.autonomous && autonomousGarrison(city.index).length >=
          (autonomousDefenseAlert(city) ? AUTONOMOUS_ALERT_GARRISON : AUTONOMOUS_PEACE_GARRISON)) continue;
    if (city.owned && !city.autonomous && friendlyCount() + 1 > armyLimit() + 1e-6) continue;
    const facility = cityTrainingFacility(city,job.type,job.site);
    const domain=specs[job.type].domain;
    const runway=domain==="air" ? cityTrainingAirstrip(city,facility) : null;
    const gate=domain==="sea" ? cityNavalDeploymentPoint(city,job.type) :
      domain==="air" ? runway : cityTrainingDeploymentPoint(city,facility);
    if (!gate) continue;
    // 水上部署點已依船體和航路驗證；不可由普通生成器擅自改到別處。
    const unit = addUnit(job.type, !city.owned, gate.x, gate.z, domain==="sea" || city.owned && city.autonomous);
    if (!unit) continue;
    Object.assign(unit, { mode: "guard", guardCity: city.index, originCity: city.index,
      autonomousHome: city.owned && city.autonomous ? city.index : undefined,
      reserveCity: !city.owned ? city.index : undefined });
    if(runway) startAirportDeparture(unit,runway);
    if(isOpenLandCamp(city,facility)) unit.guardAnchor = {home:city,x:gate.x,z:gate.z};
    delete city.cityTraining;
    if (city.owned || playerAllied(city)) logBattle(`${city.name}完成${specs[job.type].name}訓練，已由本城設施部署。`,"info",city);
  }
}
const SUPPLY_STATION_BUILD_SECONDS = 20;
let supplyStationSequence = 0;
const activeSupplyStations = new Map();
const validSupplyStationId = id => Number.isSafeInteger(id) && id > 0 && id < 1e9;
function cleanSupplyLane(lane) {
  if (!validSupplyStationId(lane?.id)) return undefined;
  return { id:lane.id, owner:typeof lane.owner === "string" ? lane.owner : null,
    remaining:clamp(Number.isFinite(lane.remaining) ? lane.remaining : SUPPLY_STATION_BUILD_SECONDS,
      0,SUPPLY_STATION_BUILD_SECONDS) };
}
function updateSupplyStationLanes(dt) {
  activeSupplyStations.clear();
  const stations = [];
  for (const facility of buildings) if (facility.type === "supply") stations.push({facility,city:null});
  for (const city of cities) for (const facility of city.facilities)
    if (facility.type === "supply") stations.push({facility,city});
  if (!stations.length) return;
  const power = stations.some(({city})=>!city || city.owned) ? computePowerAllocation() : null;
  // 站點編號跟著設施搬遷及存檔；新站不得接收已拆除站點的車輛。
  const ids = new Set();
  const crew = new Map(), localCount = new Map();
  for (const u of units) {
    if (validSupplyStationId(u.supplyStationId)) supplyStationSequence = Math.max(supplyStationSequence,u.supplyStationId);
    if (u.dead) continue;
    if (validSupplyStationId(u.supplyStationId) && u.type === "truck") crew.set(u.supplyStationId,u);
    const k = u.autonomousHome ?? (u.enemy ? u.guardCity : null);
    if (Number.isInteger(k) && isCombatRosterType(u.type)) localCount.set(k,(localCount.get(k) ?? 0)+1);
  }
  for (const {facility} of stations)
    if (validSupplyStationId(facility.supplyLane?.id)) supplyStationSequence = Math.max(supplyStationSequence,facility.supplyLane.id);
  let playerSlots = Math.floor(armyLimit()-friendlyCount()-combatTrainingCount()+1e-6);
  for (const {facility,city} of stations) {
    const owner = city ? cityTrainingOwner(city) : "基地";
    let lane = facility.supplyLane;
    if (!lane || ids.has(lane.id) || lane.owner !== owner) {
      lane = facility.supplyLane = {id:++supplyStationSequence,owner,remaining:SUPPLY_STATION_BUILD_SECONDS};
    }
    ids.add(lane.id);
    if (facility.hp <= 0 || (city && (city.uprising || city.abandoned || city.hp <= 0)) ||
        !(city && !city.owned ? cityTrainingHasPower(city,facility) :
          (powerCosts.supply ?? 0) <= 0 || power?.poweredSet.has(facility))) continue;
    const stationed = crew.get(lane.id);
    if (stationed) {
      lane.remaining = SUPPLY_STATION_BUILD_SECONDS;
      activeSupplyStations.set(lane.id,{facility,city});
      continue;
    }
    const local = !!city && (!city.owned || city.autonomous);
    const limit = city?.owned ? (autonomousDefenseAlert(city) ? AUTONOMOUS_ALERT_GARRISON : AUTONOMOUS_PEACE_GARRISON) : 50;
    if (local ? (localCount.get(city.index)??0)+(city.reserveRoster?.length??0)+Number(!!city.cityTraining)>=limit : playerSlots<1)
      continue;
    lane.remaining = Math.max(0,lane.remaining-dt);
    if (lane.remaining > 0) continue;
    const gate = city ? cityTrainingDeploymentPoint(city,facility) : cityTrainingDeploymentPoint(
      {x:facility.x,z:facility.z,facilities:buildings},facility);
    if (!gate) continue;
    const unit = addUnit("truck",!!city && !city.owned,gate.x,gate.z,!!city?.autonomous);
    if (!unit) continue;
    Object.assign(unit,{mode:city ? "guard" : "idle", guardCity:city?.index,originCity:city?.index,
      autonomousHome:city?.owned && city.autonomous ? city.index : undefined,supplyStationId:lane.id});
    if (local) localCount.set(city.index,(localCount.get(city.index)??0)+1);
    else playerSlots--;
    activeSupplyStations.set(lane.id,{facility,city});
    lane.remaining = SUPPLY_STATION_BUILD_SECONDS;
  }
}
function aiCityProductionBudget(city, reconstructionBudget) {
  return Math.max(city.owned ? 0 : 200,reconstructionBudget??0);
}
function tryMatureCityAirSeaProduction(city,index,minimum,cityCmdCount,groundCount,airCount,seaCount) {
  // 地面編制與必要重建先有保障；只有成熟且有足夠庫存的地方政府偶爾增加空海軍。
  if (time<540 || cityCmdCount<1 || groundCount<3 ||
      !((city.fortressTier??1)>=2 || city.maritimePower || city.isRelocatedCapital) ||
      (Math.floor(time/cityEconomyInterval)+index)%6!==0) return false;
  const types=city.maritimePower && seaCount<2 ? ["ship","jet"] : ["jet"];
  for (const type of types) {
    if(type==="jet" && airCount>=2) continue;
    const detail=CITY_TRAINING[type];
    if(city.stock>=minimum+detail.cost && queueCityTraining(city,type)) return true;
    if(city.aiFacilityWork || cityTrainingFacility(city,type)) continue;
    const plan=cityProductionWorkPlan(city,detail.facility);
    if(plan && city.stock>=minimum+plan.cost) queueCityProductionWork(city,detail.facility);
  }
  return false;
}
// 城邦補最欠缺的陸軍類別，不逐城複製同一份坦克清單。權重反映既有城市型態；
// 所有類別仍需原本的本地工位、供電、工時、費用及編制空額。
const RIVAL_GROUND_TYPES = ["tank", "apc", "recon"];
const RIVAL_GROUND_MIX = {
  stronghold:[4,2,1], port:[1,4,2], rural:[1,2,4], urban:[2,3,2],
};
function rivalGroundTrainingChoices(city, stationed, roster, needsCommander) {
  if (city.owned) return needsCommander ? ["infantry","tank"] : ["tank","infantry"];
  const profile = city.isRelocatedCapital || (city.fortressTier ?? 1) >= 2 || city.archetype === "citadel"
    ? "stronghold" : city.maritimePower || city.archetype === "crescent" ? "port"
    : city.archetype === "terraced" ? "rural" : "urban";
  const weights = RIVAL_GROUND_MIX[profile], totals = RIVAL_GROUND_TYPES.map(type=>stationed?.[type] ?? 0);
  for (const entry of roster) {
    const index = RIVAL_GROUND_TYPES.indexOf(Array.isArray(entry) ? entry[0] : entry);
    if (index >= 0) totals[index]++;
  }
  const vehicles = [0,1,2].sort((a,b)=>(totals[a]+1)/weights[a]-(totals[b]+1)/weights[b])
    .map(index=>RIVAL_GROUND_TYPES[index]);
  return needsCommander ? ["infantry",...vehicles] : [...vehicles,"infantry"];
}
function updateRivalCityEconomy() {
  if (time < nextCityEconomy) return;
  nextCityEconomy = (Math.floor(time / cityEconomyInterval) + 1) * cityEconomyInterval;
  const standing = new Map(), commanders = new Map();
  const ground = new Map(), aircraft = new Map(), ships = new Map(), vehicleMix = new Map();
  const directGuard = new Map(), directCommanders = new Map();
  for (const unit of units) {
    if (unit.dead || (!(specs[unit.type]?.damage > 0) && !unit.supplyStationId)) continue;
    if (directCityGroundRosterUnit(unit)) {
      const home = unit.guardCity ?? unit.originCity;
      if (Number.isInteger(home)) {
        directGuard.set(home,(directGuard.get(home)??0)+1);
        if (unit.type === "infantry") directCommanders.set(home,(directCommanders.get(home)??0)+1);
      }
    }
    const cityId = unit.autonomousHome ?? (unit.allyTroop ? unit.allyHome : unit.enemy ? unit.guardCity : null);
    if (!Number.isInteger(cityId)) continue;
    standing.set(cityId, (standing.get(cityId) ?? 0) + 1);
    if (unit.supplyStationId && specs[unit.type].damage <= 0) continue;
    const domain=specs[unit.type].domain;
    const branch=domain==="sea"?ships:domain==="air"?aircraft:ground;
    branch.set(cityId,(branch.get(cityId)??0)+1);
    if (unit.type === "infantry") commanders.set(cityId, (commanders.get(cityId) ?? 0) + 1);
    else if (RIVAL_GROUND_TYPES.includes(unit.type)) {
      let counts = vehicleMix.get(cityId);
      if (!counts) { counts = Object.create(null); vehicleMix.set(cityId,counts); }
      counts[unit.type] = (counts[unit.type] ?? 0)+1;
    }
  }
  for (const [index, city] of cities.entries()) {
    const reconstructionBudget = updateAiCityInfrastructure(city) ?? 0;
    if (city.uprising || city.abandoned || city.hp <= 0) continue;
    const operational = (type) => city.facilities.some((facility) => facility.type === type && facility.hp > 0);
    const tier = city.fortressTier ?? 1;
    const isDynasty = !!city.dynastyName;
    const stockCap = worldCampaign ? cityStockCap(city) : isDynasty || tier >= 2 ? 900 : 500;
    const production = (operational("arms") ? 80 : operational("supply") || operational("refinery") ? 40 : 20)
      * (tier === 3 ? 1.65 : tier === 2 ? 1.3 : 1) * (isDynasty ? 1.25 : 1) * (1 + 0.10 * urbanGrowth(city));
    city.stock += Math.max(0, Math.min(production, stockCap - city.stock));
    if (!city.owned) collectIslandSupplies(city, stockCap);
    if (city.cityTraining) continue;
    if (city.owned && !city.autonomous) {
      if (directCityAutoTraining(city)) {
        const plan = directCityAutoTrainingPlan(city,directGuard.get(index)??0,directCommanders.get(index)??0);
        if (plan.type) queueCityGroundTraining(city,plan.type);
      }
      continue;
    }
    const roster = city.reserveRoster ?? [];
    const count = standing.get(index) ?? 0;
    const ceiling = city.owned ? (autonomousDefenseAlert(city) ? AUTONOMOUS_ALERT_GARRISON : AUTONOMOUS_PEACE_GARRISON) : 50;
    if (count + roster.length >= ceiling) continue;
    const cityCmdCount = (commanders.get(index) ?? 0) +
      roster.filter(entry => (Array.isArray(entry) ? entry[0] : entry) === "infantry").length;
    const cityActiveFronts = rivalMissions.has(index) ? 1 : 0;
    const choices = rivalGroundTrainingChoices(city,vehicleMix.get(index),roster,
      cityCmdCount < Math.max(1, cityActiveFronts));
    // 新訓練不應反覆侵蝕重建必要設施的城市預算；既有守軍動員不變。
    const minimum = aiCityProductionBudget(city,reconstructionBudget);
    if (tryMatureCityAirSeaProduction(city,index,minimum,cityCmdCount,ground.get(index)??0,
        aircraft.get(index)??0,ships.get(index)??0)) continue;
    for (const type of choices) {
      if (city.stock >= minimum + CITY_GROUND_TRAINING[type].cost && queueCityGroundTraining(city,type)) break;
    }
  }
}
function peacetimeGarrisonSize(city) {
  return city.isRelocatedCapital || city.aiOutpost || city.name.includes("首") ||
    (city.fortressTier ?? 1) >= 2 ? 12 : 8;
}
const ALLY_RECOVERY_RANGE = 220;
const CITY_RECOVERY_TRUCK_STOCK = 45;
const buildingRecoveryKey = building => `b:${building.x.toFixed(2)},${building.z.toFixed(2)}`;
function recoveryStationFacility(key) {
  const eligible = b => b.type === "repair" && b.hp > 0;
  if (key?.startsWith("c:")) {
    const city = cities[Number(key.slice(2))];
    return city?.facilities.find(eligible);
  }
  if (key?.startsWith("b:")) return buildings.find(b => eligible(b) && buildingRecoveryKey(b) === key);
  return null;
}
function updateRecoveryStations() {
  const stations = [];
  for (const city of cities) {
    // 基本設施隨開局地圖生成；沒有資料的舊城同樣有一座。
    if (!city.abandoned && !city.uprising && !city.facilities.some(f => f.type === "repair"))
      addCityFacility(city, "repair", city.facilities.length);
    const facility = city.facilities.find(f => f.type === "repair");
    if (facility) stations.push({key:`c:${city.index}`,city,facility,enemy:!city.owned});
  }
  for (const facility of buildings) {
    if (facility.type === "repair") stations.push({key:buildingRecoveryKey(facility),city:null,facility,enemy:false});
  }
  const owners = new Map(stations.map(s => [s.key,s.enemy]));
  const crew = units.filter(u => u.type === "recovery" && !u.dead);
  const assigned = new Set();
  let stockPower;
  for (const unit of crew) {
    if (unit.recoveryStationKey && owners.get(unit.recoveryStationKey) !== unit.enemy)
      unit.recoveryStationKey = undefined;
  }
  for (const {key,city,facility,enemy} of stations) {
    let unit = crew.find(u=>u.recoveryStationKey === key && u.enemy === enemy && !assigned.has(u));
    if (!unit && facility.hp > 0 && !city?.abandoned && !city?.uprising) {
      // 接編同城／同基地的現役車，包括仍待救的失能車，避免配發重複名額。
      unit = crew.find(u=>u.recoveryStationKey == null && u.enemy === enemy && !assigned.has(u) &&
        (city ? u.guardCity === city.index || u.autonomousHome === city.index || u.originCity === city.index
          : u.guardCity == null && cityIsland(u) === cityIsland(facility) &&
            Math.hypot(u.x-facility.x,u.z-facility.z) < 45));
    }
    if (unit) {
      unit.recoveryStationKey = key;
      assigned.add(unit);
      facility.rescueBuild = -1; // 已有在役（含失能）配置。
      facility.lastRescueBuildCheck = undefined;
      continue;
    }
    const pending = facility.rescueBuild;
    // 地圖附帶的首台配置沿用原規則；失車後是維修站產製，受供電限制。
    const active = facility.hp > 0 && !city?.abandoned && !city?.uprising &&
      (pending == null || facility.localRescuePost || (powerCosts.repair ?? 0) <= 0 ||
        (enemy ? aiInfrastructureHasPower(city,"repair",facility) :
          (stockPower ??= computePowerAllocation().poweredSet).has(facility)));
    const lastCheck = facility.lastRescueBuildCheck;
    facility.lastRescueBuildCheck = active ? time : undefined;
    if (pending === -1) facility.rescueBuild = RECOVERY_BUILD_SECONDS;
    else if (active && pending != null && lastCheck != null)
      facility.rescueBuild = Math.max(0,pending-Math.max(0,time-lastCheck));
    if (!active) continue;
    const replacing = facility.rescueBuild != null;
    if (replacing && (facility.rescueBuild > 0 || facilityStock(facility) < CITY_RECOVERY_TRUCK_STOCK)) continue;
    unit = addUnit("recovery",enemy,facility.x,facility.z,true);
    if (!unit) continue;
    if (replacing) consumeFacilityStock(facility,CITY_RECOVERY_TRUCK_STOCK);
    Object.assign(unit,{mode:enemy || city ? "guard" : "idle",guardCity:city?.index,
      autonomousHome:city?.autonomous ? city.index : undefined,originCity:city?.index,recoveryStationKey:key});
    assigned.add(unit);
    facility.rescueBuild = -1;
    facility.lastRescueBuildCheck = undefined;
  }
}
function playerAlliedRecoveryPosts() {
  const posts = new Set();
  if (playerAlliance == null || playerDiplomacy.exitAt) return posts;
  const allies = cities.filter(c => activePlayerAlly(c) && !c.uprising && !c.abandoned);
  if (!allies.length) return posts;
  const trucks = units.filter(u => u.type === "recovery" && u.enemy && !u.dead && !u.disabled);
  const workshop = c => c.facilities.some(f => f.type === "repair" && f.hp > 0);
  for (const casualty of units) {
    if (casualty.enemy || casualty.dead || !casualty.disabled || casualty.beingTowed ||
        casualty.mode === "aboard" || casualty.ferry || casualty.recoveryTransport ||
        specs[casualty.type]?.domain !== "land") continue;
    const island = cityIsland(casualty);
    if (!island || trucks.some(t => canRecoverUnit(t, casualty) && cityIsland(t) === island &&
        !t.ferry && !t.recoveryTransport && enemyRepairFacility(t) &&
        (t.tow === casualty || Math.hypot(t.x - casualty.x, t.z - casualty.z) <= ALLY_RECOVERY_RANGE))) continue;
    const reachable = allies.filter(c => cityIsland(c) === island &&
      Math.hypot(c.x - casualty.x, c.z - casualty.z) <= ALLY_RECOVERY_RANGE);
    const distance = c => Math.hypot(c.x - casualty.x, c.z - casualty.z);
    const existing = reachable.filter(c => workshop(c) && c.stock >= CITY_RECOVERY_TRUCK_STOCK)
      .sort((a,b) => distance(a) - distance(b))[0];
    // 先使用同一陸地上已有的維修設施；沒有維修中心時，可由盟城用自己的庫存建立。
    const construction = existing ? null : reachable.filter(c => !c.facilities.some(f => f.type === "repair") &&
      c.facilities.length < 8 && c.stock >= buildSpecs.repair.cost + CITY_RECOVERY_TRUCK_STOCK &&
      !cityUnderAttack(c.index)).sort((a,b) => distance(a) - distance(b))[0];
    const sponsor = existing ?? construction;
    if (sponsor) posts.add(sponsor.index);
  }
  return posts;
}
function updateReserveGarrisons() {
  if (time < nextReserveCheck) return;
  nextReserveCheck = time + 0.5;
  const frontline = new Set();
  const spotting = new Set(scoutTimers.map(({ index }) => index));
  for (const mission of rivalMissions.values()) {
    if (mission.phase === "attack") {
      frontline.add(mission.source);
      frontline.add(mission.target);
    } else {
      spotting.add(mission.source);
      spotting.add(mission.target);
    }
  }
  for (const unit of units) {
    if (unit.dead || unit.disabled || unit.mode === "aboard") continue;
    if (!unit.enemy && ["attack", "suppress"].includes(unit.mode)) {
      const city = cities[unit.target];
      if (city && Math.hypot(city.x - unit.x, city.z - unit.z) < 80) frontline.add(unit.target);
    } else if (unit.enemy && ["raid", "alliedSupport"].includes(unit.mode)) {
      if (unit.mode === "raid") frontline.add(unit.guardCity);
      else frontline.add(unit.target);
    }
    if (approachingLanding(unit)) frontline.add(unit.ferryDestination);
  }
  const standing = new Map();
  const deployed = new Map();
  const helpingAllies = new Map();
  const peacePresent = (index) => (standing.get(index) ?? 0) + (helpingAllies.get(index) ?? 0);
  for (const unit of units) {
    if (!unit.enemy || unit.dead || unit.guardCity == null || !isCombatRosterType(unit.type)) continue;
    deployed.set(unit.guardCity, (deployed.get(unit.guardCity) ?? 0) + 1);
    if (!unit.disabled && unit.mode === "guard" && !aiIslandGuard(unit))
      standing.set(unit.guardCity, (standing.get(unit.guardCity) ?? 0) + 1);
    if (!unit.disabled && (unit.mode === "alliedSupport" ||
        (unit.mode === "embarking" || unit.mode === "aboard") && unit.ferry &&
        canSupportCity(cities[unit.ferry.ferryDestination], cities[unit.guardCity]))) {
      helpingAllies.set(unit.guardCity, (helpingAllies.get(unit.guardCity) ?? 0) + 1);
    }
  }
  for (const unit of units) {
    const index = unit.reserveCity;
    const home = cities[index];
    if (!home || home.owned || unit.dead || unit.disabled || unit.mode !== "guard" || aiIslandGuard(unit) ||
        !isCombatRosterType(unit.type) || unit.guardCity !== index || frontline.has(index) || spotting.has(index) ||
        (standing.get(index) ?? 0) <= peacetimeGarrisonSize(home) ||
        Math.hypot(unit.x - home.x, unit.z - home.z) > 27) continue;
    const spec = specs[unit.type];
    home.reserveRoster.push(unit.hp >= unit.max && unit.ammo >= spec.ammo
      ? unit.type : [unit.type, Math.max(0.01, Number(unit.hp.toFixed(2))), Number(unit.ammo.toFixed(2))]);
    unit.dead = true;
    standing.set(index, standing.get(index) - 1);
    deployed.set(index, deployed.get(index) - 1);
  }
  const alliedRecoveryPosts = playerAlliedRecoveryPosts();
  updateRecoveryStations();
  const activated = new Set([...frontline, ...spotting, ...alliedRecoveryPosts]);
  for (const [index, city] of cities.entries()) {
    if (!city.owned && city.reserveRoster?.length && peacePresent(index) < peacetimeGarrisonSize(city)) activated.add(index);
  }
  const candidates = [...activated].map((index) => ({
    index,
    count: deployed.get(index) ?? 0,
  })).sort((a, b) => a.count - b.count);
  for (const { index, count } of candidates) {
    const city = cities[index];
    if (!city || city.owned) continue;
    let repair = city.facilities.find((facility) => facility.type === "repair" && facility.hp > 0);
    if (alliedRecoveryPosts.has(index) && !repair && !city.facilities.some(f => f.type === "repair") &&
        city.stock >= buildSpecs.repair.cost + CITY_RECOVERY_TRUCK_STOCK && addCityFacility(city, "repair")) {
      city.stock -= buildSpecs.repair.cost;
      repair = city.facilities.find((f) => f.type === "repair" && f.hp > 0);
      logBattle(`${city.name} 建立戰地維修中心，準備回收失能盟軍載具。`, "ally", city);
    }
    if (frontline.has(index) && repair && !repair.localRescuePost && city.stock >= 300 &&
        waterRouteClear(city.landingPosition, city.landingPosition) &&
        !units.some((unit) => unit.enemy && !unit.dead && unit.type === "carrier" && unit.guardCity === index)) {
      const dock = city.landingPosition;
      const carrier = addUnit("carrier", true, dock.x, dock.z);
      if (carrier) {
        Object.assign(carrier, { mode: "guard", guardCity: index });
        city.stock -= 300;
      }
    }
    if (!city.reserveRoster?.length) continue;
    const limit = frontline.has(index) || spotting.has(index) ? 22 : peacetimeGarrisonSize(city);
    const present = frontline.has(index) || spotting.has(index) ? count : peacePresent(index);
    const batch = Math.min(6, Math.max(0, limit - present), city.reserveRoster.length);
    for (let slot = 0; slot < batch; slot++) {
      const entry = city.reserveRoster[0];
      const [type, hp, ammo] = typeof entry === "string" ? [entry] : entry;
      const unit = addUnit(type, true, city.x + (slot - 1) * 4, city.z + 5);
      if (!unit) break;
      Object.assign(unit, { mode: "guard", guardCity: index, reserveCity: index });
      startAirportDeparture(unit, city.airBase);
      if (hp != null) unit.hp = Math.min(unit.max, hp);
      if (ammo != null) unit.ammo = Math.min(specs[type].ammo, ammo);
      city.reserveRoster.shift();
    }
  }
}
function occupyForCity(target, attacker, establishOutpost = false) {
  const city = cities[target];
  const origin = cities[attacker.guardCity];
  const previousNation = city.nation;
  const previousAlliance = city.owned ? undefined : city.allianceId;
  // 撤離時不得把剛失守的城市選為回防地點。
  city.abandoned = true;
  relocateOccupiedGarrison(city, origin, attacker);
  resetCityOccupationState(city);
  if (!city.owned) city.formerAllianceId = previousAlliance;
  city.allianceId = undefined;
  if (origin && !origin.owned) {
    notePrestigeCapture(origin, city);
    startPrestigeGovernance(city);
    if (!playerAllied(origin) && !allianceMembers(origin).length) {
      const occupied = new Set(cities.filter((member) => !member.owned && member !== origin)
        .map((member) => member.allianceId));
      origin.allianceId = [attacker.guardCity, ...cities.keys()].find((index) => !occupied.has(index));
    }
    city.nation = origin.nation;
    city.allianceId = origin.allianceId;
    city.aiSubordinate = true;
    city.sovereignCity = origin.index;
    city.allianceChangedAt = origin.allianceChangedAt = time;
  }
  city.owned = false;
  city.aiOutpost = establishOutpost;
  city.stability = undefined;
  won = false;
  city.flag.material = mat("#b96855");
  clearReserveVisit(attacker);
  Object.assign(attacker, { mode: "guard", guardCity: target, target: null, resumeTarget: null,
    reserveCity: undefined, guardAnchor: undefined, raidGroup: undefined, formation: null, rally: false });
  if (previousAlliance != null && previousAlliance !== city.allianceId)
    handleAICapitalShiftAndExile(city, previousNation);
  if (city.scouted) notify(`${city.name}遭佔領${city.allianceId == null ? "" : `，加入${allianceLabel(city)}`}。`);
  updateTarget();
  save();
}
let playerWarDuration = 0;
let nextWarAttritionNotice = 0;
function activePlayerAttackOrderCount() {
  let count = 0;
  for (const request of attackOrders.values()) if (!request.voyageFailed) count++;
  return count;
}
function updatePlayerWarAttrition(dt = 0) {
  if (resetting || !dt) return;
  let activeCombatCount = 0;
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (!u.enemy && !u.dead && !u.disabled &&
        (u.mode === "attack" || u.mode === "suppress" || (u.mode === "guard" && u.cooldown > 0))) {
      activeCombatCount++;
    }
  }
  if (activeCombatCount > 0 || activePlayerAttackOrderCount() > 0) {
    playerWarDuration += dt;
    if (playerWarDuration > 30) {
      // Normal campaign battles take 200-400s: keep base upkeep for first 180s, then escalate over 240s intervals (up to 3.0x at 660s)
      const warScale = 1 + Math.min(2.0, Math.max(0, playerWarDuration - 180) / 240);
      const moneyDrain = (0.25 + activeCombatCount * 0.10) * warScale * dt;
      const supplyDrain = (0.55 + activeCombatCount * 0.22) * warScale * dt;
      money = Math.max(0, money - moneyDrain);
      supplyStock = Math.max(0, supplyStock - supplyDrain);
      if (playerWarDuration >= 300 && time >= nextWarAttritionNotice) {
        nextWarAttritionNotice = time + 120;
        logBattle(`持久戰資源損耗：前線持續作戰 ${Math.floor(playerWarDuration)} 秒，軍費與補給消耗提升至 ${warScale.toFixed(1)} 倍，請留意後勤補給！`, "warn", base);
      }
    }
  } else {
    playerWarDuration = Math.max(0, playerWarDuration - dt * 2.5);
  }
}
function updateRivalMission(dt = 0) {
  if (resetting) return;
  // Older saves or a captured city can leave a rival order pointing at a
  // mission that no longer exists. Recover the unit to its standing garrison
  // rather than letting a stale assault reference strand it on the map.
  for (const unit of units) {
    if (!unit.enemy || !["rivalScout", "rivalAttack"].includes(unit.mode)) continue;
    if (activeJointUnitOrder(unit)?.targetIndex === unit.target) continue;
    const mission = rivalMissions.get(unit.guardCity);
    const expectedPhase = unit.mode === "rivalScout" ? "scout" : "attack";
    if (!mission || mission.source !== unit.guardCity || mission.target !== unit.target ||
        mission.phase !== expectedPhase) {
      unit.mode = "guard";
      unit.target = null;
      unit.raidGroup = undefined;
    }
  }
  for (const [source, mission] of rivalMissions) {
    const { target, phase, deadline } = mission;
    const originCity = cities[source];
    const destination = cities[target];
    const away = units.filter((unit) => !unit.dead && unit.guardCity === source &&
      unit.target === target && (unit.mode === "rivalScout" || unit.mode === "rivalAttack") && !activeJointUnitOrder(unit));
    const combatAway = away.filter((unit) => !unit.disabled);
    const returnHome = () => away.forEach((unit) => {
      unit.mode = "guard";
      unit.target = null;
      const hub = chooseReturnOutpost(unit);
      if (hub && Number.isInteger(hub.cityIndex) && cities[hub.cityIndex] && !cities[hub.cityIndex].owned) {
        unit.guardCity = hub.cityIndex;
      }
    });
    const warElapsed = phase === "attack" ? Math.max(0, time - (mission.startedAt ?? time)) : 0;
    // Realistic war attrition + active mid-war AI reinforcement waves (prevents artificial endless stalemates)
    if (phase === "attack" && dt > 0 && away.length) {
      const escalation = 1 + Math.min(1.5, Math.max(0, warElapsed - 240) / 300);
      const attackerDrain = (0.35 + away.length * 0.12) * escalation * dt;
      originCity.stock = Math.max(0, originCity.stock - attackerDrain);
      mission.attritionSpent = (mission.attritionSpent ?? 0) + attackerDrain;
      if (!destination.owned) {
        const defenderDrain = (0.30 + away.length * 0.12) * escalation * dt;
        destination.stock = Math.max(0, destination.stock - defenderDrain);
      }
      // Continuous mid-war reinforcement wave every 8s (up to 18 active attackers) + Allied Joint Offensive Support!
      if (time >= (mission.nextReinforceAt ?? 0) && combatAway.length < 18 && originCity.stock >= 35) {
        mission.nextReinforceAt = time + 8;
        let sent = 0;
        const maxWave = Math.min(6, 18 - combatAway.length);
        if (originCity.reserveRoster?.length) {
          for (let r = 0; r < maxWave && originCity.reserveRoster.length && sent < maxWave; r++) {
            const entry = originCity.reserveRoster.shift();
            const [rType, rHp, rAmmo] = Array.isArray(entry) ? entry : [entry];
            if (!specs[rType] || specs[rType].damage <= 0) continue;
            const spawned = addUnit(rType, true, originCity.x + (rand() - 0.5) * 10, originCity.z + (rand() - 0.5) * 10, true);
            if (spawned) {
              Object.assign(spawned, { mode: "rivalAttack", guardCity: source, target, reserveCity: source });
              if (rHp != null) spawned.hp = Math.min(spawned.max, rHp);
              if (rAmmo != null) spawned.ammo = Math.min(specs[rType].ammo, rAmmo);
              sent++;
            }
          }
        }
        if (sent < maxWave) {
          const spare = rivalGuards(source).filter((u) => specs[u.type].damage > 0 && u.ammo >= 1 && u.hp > u.max * 0.45);
          for (let sIdx = 0; sIdx < Math.max(0, spare.length - 2) && sent < maxWave; sIdx++) {
            spare[sIdx].mode = "rivalAttack";
            spare[sIdx].target = target;
            sent++;
          }
        }
        // Allied Joint Offensive Reinforcements: Hegemony obeys leader (~95%), Federation decides independently (~58%, may decline!)
        const originGov = getAllianceGovernance(originCity.allianceId);
        for (const ally of allianceMembers(originCity)) {
          if (combatAway.length + sent >= 18) break;
          if (ally.owned || ally === destination || ally.stock < 40) continue;
          if (originGov?.mode === "federation") {
            const allyKey = `fed_off_${source}_${ally.index}`;
            if (mission[allyKey] === undefined) {
              const willing = ally.stock >= 120 && rivalGuards(ally.index).length >= 5 && rand() < 0.58;
              mission[allyKey] = willing;
              if (!willing && destination.scouted) {
                logBattle(`聯邦自治：${ally.name} 評估自身防務後，婉拒參與 ${originCity.name} 對 ${destination.name} 的進攻行動。`, "info", ally);
              }
            }
            if (!mission[allyKey]) continue;
          }
          const sameIsland = cityIsland(ally) === cityIsland(destination);
          let allySent = 0;
          if (ally.reserveRoster?.length) {
            for (let r = 0; r < 2 && ally.reserveRoster.length && (combatAway.length + sent) < 18; r++) {
              const e = ally.reserveRoster[0];
              const [rType, rHp, rAmmo] = Array.isArray(e) ? e : [e];
              if (!specs[rType] || specs[rType].damage <= 0) { ally.reserveRoster.shift(); continue; }
              if (!sameIsland && specs[rType].domain !== "air") break;
              ally.reserveRoster.shift();
              const u = addUnit(rType, true, ally.x + (rand() - 0.5) * 10, ally.z + (rand() - 0.5) * 10, true);
              if (u) {
                Object.assign(u, { mode: "rivalAttack", guardCity: source, target, reserveCity: ally.index });
                if (rHp != null) u.hp = Math.min(u.max, rHp);
                if (rAmmo != null) u.ammo = Math.min(specs[rType].ammo, rAmmo);
                sent++;
                allySent++;
              }
            }
          }
          if (allySent < 3 && (combatAway.length + sent) < 18) {
            const allySpare = rivalGuards(ally.index).filter((u) =>
              specs[u.type].damage > 0 && u.ammo >= 1 && u.hp > u.max * 0.45 &&
              (sameIsland || specs[u.type].domain === "air"));
            for (let ai = 0; ai < Math.max(0, allySpare.length - 3) && allySent < 3 && (combatAway.length + sent) < 18; ai++) {
              allySpare[ai].mode = "rivalAttack";
              allySpare[ai].guardCity = source;
              allySpare[ai].target = target;
              sent++;
              allySent++;
            }
          }
        }
      }
      if (warElapsed >= 300 && !mission.protractedWarned) {
        mission.protractedWarned = true;
        logBattle(`持久戰消耗：${originCity.name} 與 ${destination.name} 戰事膠著逾 300 秒，雙方軍備與補給損耗持續加劇！`, "warn", destination);
      }
    }
    const scoutTimedOut = phase === "scout" && time >= deadline;
    const allOutOfAmmo = phase === "attack" && combatAway.length > 0 &&
      combatAway.every((u) => (u.ammo ?? 0) <= 0);
    const avgHpRatio = combatAway.length > 0
      ? combatAway.reduce((sum, u) => sum + (u.hp / Math.max(1, u.max)), 0) / combatAway.length
      : 0;
    const logisticsRetreat = phase === "attack" && (
      (warElapsed >= 240 && originCity.stock <= 15 && !(originCity.reserveRoster?.length)) ||
      allOutOfAmmo ||
      (warElapsed >= 260 && avgHpRatio < 0.20 && originCity.stock < 40)
    );
    if (originCity.owned || (destination.owned && (!mission.playerTarget || !allowRaids)) ||
        (!destination.owned && citiesAllied(originCity, destination)) ||
        scoutTimedOut || !away.length || (phase === "attack" && !combatAway.length)) {
      if (phase === "attack" && (!away.length || !combatAway.length)) {
        logBattle(`${originCity.name} 對 ${destination.name} 的遠征軍全數陣亡或失能，戰事結束！`, "warn", destination);
      }
      returnHome();
      rivalMissions.delete(source);
    } else if (logisticsRetreat) {
      const reason = allOutOfAmmo ? "彈藥耗盡" : originCity.stock <= 35 ? "後勤補給枯竭" : "戰損過重且補給吃緊";
      logBattle(`${originCity.name} 因持久戰${reason}，自 ${destination.name} 戰線主動撤軍！`, "warn", destination);
      returnHome();
      rivalMissions.delete(source);
    } else if (phase === "attack" && (!destination.owned || destination.hp <= 0) &&
        !units.some((unit) => !unit.enemy && !unit.dead && !unit.disabled &&
          specs[unit.type].damage > 0 && Math.hypot(unit.x - destination.x, unit.z - destination.z) < 13) &&
        !units.some((unit) => unit.enemy && !unit.dead && !unit.disabled &&
          specs[unit.type].domain !== "sea" &&
          (unit.guardCity === target || unit.mode === "alliedSupport" && unit.target === target))) {
      const occupier = away.find((unit) => !unit.disabled && specs[unit.type].domain === "land" &&
        Math.hypot(unit.x - destination.x, unit.z - destination.z) < 16);
      if (!occupier) continue;
      returnHome();
      occupyForCity(target, occupier, true);
      logBattle(`${originCity.name} 攻佔了 ${destination.name} 並設立前線據點！`, "warn", destination);
      rivalMissions.delete(source);
    } else if (phase === "scout" && away.some((unit) =>
      Math.hypot(unit.x - destination.x, unit.z - destination.z) < 16)) {
      returnHome();
      const homeGuards = rivalGuards(source);
      const reserves = homeGuards.filter((unit) =>
        specs[unit.type].damage > 0 && !specs[unit.type].antiAir && unit.ammo > 0);
      reserves.sort((a, b) => Number(specs[b.type].domain === "land") - Number(specs[a.type].domain === "land"));
      if (homeGuards.length < 2 || reserves.length < 2) {
        rivalMissions.delete(source);
        continue;
      }
      const commitment = Math.max(3, Math.min(8, Math.ceil(reserves.length * 0.72)));
      for (const unit of reserves.slice(0, commitment)) {
        unit.mode = "rivalAttack";
        unit.target = target;
      }
      // Also mobilize up to 4 units from reserveRoster directly into the initial assault wave
      let mobilized = 0;
      if (originCity.reserveRoster?.length) {
        for (let r = 0; r < 4 && originCity.reserveRoster.length && (commitment + mobilized) < 10; r++) {
          const entry = originCity.reserveRoster.shift();
          const [rType, rHp, rAmmo] = Array.isArray(entry) ? entry : [entry];
          if (!specs[rType] || specs[rType].damage <= 0) continue;
          const u = addUnit(rType, true, originCity.x + (rand() - 0.5) * 10, originCity.z + (rand() - 0.5) * 10, true);
          if (u) {
            Object.assign(u, { mode: "rivalAttack", guardCity: source, target, reserveCity: source });
            if (rHp != null) u.hp = Math.min(u.max, rHp);
            if (rAmmo != null) u.ammo = Math.min(specs[rType].ammo, rAmmo);
            mobilized++;
          }
        }
      }
      mission.phase = "attack";
      mission.startedAt = time;
      mission.nextReinforceAt = time + 8;
      mission.attritionSpent = 0;
      mission.deadline = time + 999999;
      mission.playerTarget = destination.owned;
      const originTag = isAllianceLeader(originCity) ? "（聯盟首領）" : originCity.allianceId != null ? "（聯盟成員）" : "（獨立城邦）";
      logBattle(`${originCity.name}${originTag}出兵討伐 ${destination.name}！`, "warn", destination);
    }
  }
  if (time < nextRivalCheck || rivalMissions.size >= maxRivalFronts) return;
  nextRivalCheck = time + 32;
  const busy = new Set([...rivalMissions.values()].flatMap(({ source, target }) => [source, target]));
  // 候選蒐集階段不會更動部隊；每輪只讀一次守軍，之後再依既有排序出兵。
  const planningGuards = snapshotRivalPlanningGuards();
  const candidates = [];
  for (const [source, city] of cities.entries()) {
    if (city.owned || isJuniorAlliedCity(city) || busy.has(source)) continue; // 次等盟軍城市不得獨立發動進攻
    if (city.stock < 340) continue;
    const guards = planningGuards.get(source);
    if (!guards || guards.length < 2) continue;
    const originIsland = cityIsland(city);
    const canCross = guards.some((g) => specs[g.type].domain === "air" || isFerry(g));
    for (const [target, other] of cities.entries()) {
      const reclaim = city.allianceId != null && other.formerAllianceId === city.allianceId;
      const playerTarget = allowRaids && other.owned && !playerAllied(city);
      if (source === target || (other.owned && !playerTarget) || busy.has(target) ||
          (!playerTarget && (!planningGuards.has(target) || citiesAllied(city, other)))) continue;
      const distance = Math.hypot(city.x - other.x, city.z - other.z);
      if (distance > 480) continue;
      const crossing = originIsland !== cityIsland(other);
      if (crossing && !canCross) continue;
      candidates.push({ source, target, guards, reclaim, playerTarget, score: distance + (crossing ? 160 : 0) });
    }
  }
  // 優先安排距離近的戰線，避免較遠配對先佔用兩座城而阻斷鄰近戰線。
  candidates.sort((a, b) => a.score - b.score || a.source - b.source || a.target - b.target);
  while (candidates.length && rivalMissions.size < maxRivalFronts) {
    const priority = candidates.findIndex((candidate) => candidate.playerTarget &&
      !busy.has(candidate.source) && !busy.has(candidate.target));
    const reclaim = candidates.findIndex((candidate) => candidate.reclaim &&
      !busy.has(candidate.source) && !busy.has(candidate.target));
    const { source, target, guards, playerTarget } = candidates.splice(priority >= 0 ? priority : reclaim < 0
      ? 0 : reclaim, 1)[0];
    if (busy.has(source) || busy.has(target)) continue;
    const scout = guards.find((unit) => specs[unit.type].domain === "air") ?? guards.find((unit) =>
      specs[unit.type].domain === "land") ?? guards[0];
    scout.mode = "rivalScout";
    scout.target = target;
    rivalMissions.set(source, { source, target, phase: "scout", deadline: time + 90,
      playerTarget: playerTarget === true });
    busy.add(source);
    busy.add(target);
  }
}

let nextResourceCheck = 8;
let nextResourceContest = 65;
let nextAllyOffensive = 45;
let allyOffensiveInvite = null;

function dismissAllyInvite() {
  allyOffensiveInvite = null;
  const el = $("#allyinvite");
  if (el) el.hidden = true;
}
function activeAllyInvite(invite) {
  if (!invite) return false;
  const { source, target, expires } = invite;
  if (!Number.isInteger(source) || !Number.isInteger(target) ||
      !Number.isFinite(expires) || expires <= time || expires > time + ALLY_INVITE_SECONDS) return false;
  const sponsor = cities[source], destination = cities[target];
  if (!activePlayerAlly(sponsor) || !destination || destination.owned ||
      playerAllied(destination) || citiesAllied(sponsor, destination)) return false;
  const mission = rivalMissions.get(source);
  return mission?.target === target && mission.phase === "attack" && mission.alliedJoint === true;
}
function renderAllyInvite() {
  const el = $("#allyinvite");
  if (!el) return;
  const { source, target } = allyOffensiveInvite;
  $("#allyinvitetitle").textContent = `盟軍聯合作戰邀請：${cities[source].name}`;
  $("#allyinvitedesc").textContent = `${cities[source].name}（盟友）正主動發起對 ${cities[target].name} 的進攻，邀請我軍派兵支援。`;
  el.hidden = false;
}
function showAllyInvite(source, target) {
  allyOffensiveInvite = { source, target, expires: time + ALLY_INVITE_SECONDS };
  renderAllyInvite();
  logBattle(`${cities[source].name} 邀請我軍聯合進攻 ${cities[target].name}`, "ally", cities[target]);
}
if ($("#allyjoin")) {
  $("#allyjoin").onclick = () => {
    if (!allyOffensiveInvite) return;
    const invite = allyOffensiveInvite;
    dismissAllyInvite();
    if (campaignDefeated()) return showDefeat();
    if (!activeAllyInvite(invite)) {
      save();
      notify("這項盟軍邀請已失效，沒有下達進攻命令。");
      return;
    }
    const { source, target } = invite;
    const sponsor = cities[source], destination = cities[target];
    selectCity(target);
    queueAttackOrder(target, true);
    logBattle(`已響應 ${sponsor.name} 邀請，加入聯合進攻 ${destination.name}！`, "ally", destination);
    const status = attackOrders.get(target)?.status;
    notify(status ? `已接受盟軍邀請：${destination.name} · ${status}`
      : `已接受盟軍邀請，支援命令已下達：${destination.name}`);
  };
}
if ($("#allydecline")) {
  $("#allydecline").onclick = () => {
    if (!allyOffensiveInvite) return;
    const invite = allyOffensiveInvite;
    dismissAllyInvite();
    save();
    if (!activeAllyInvite(invite)) return notify("這項盟軍邀請已失效。");
    const { source, target } = invite;
    logBattle(`已婉拒 ${cities[source].name} 的參戰邀請，盟軍將獨立進攻 ${cities[target].name}。`, "info");
    notify("已婉拒本次聯合作戰邀請。");
  };
}


// === v0.5.0: Submarine Tech Unlock, Allied Joint Nuke Sub, Salvage Drops, Indigenous Loyalty, Pirate Stronghold & Wonders ===

// === v0.5.2: Multi-Outpost Balanced Return, AI Capital Relocation, Annihilation/Revival & Emergent City-States ===
const extinctNations = new Set();
const emergentNationNames = ["新星自由邦", "蒼瀾自治聯邦", "赤陽獨立城邦", "銀潮海峽國", "極光新域"];
const rivalDynastyNames = ["蒼海霸權王朝", "赤鋼帝國同盟", "北境極光王國", "南洋群島大聯盟"];
let emergentCount = 0;
let dynastyCount = 0;
let nextEmergentCheck = 120;
let nextDynastyCheck = 180;

function updateRivalDynastiesAndIslandFortresses() {
  if (resetting || time < nextDynastyCheck) return;
  nextDynastyCheck = time + 95;
  const playerCities = cities.filter((c) => c.owned).length;
  const baseIsl = cityIsland(base);

  // 1. Organic Great Power rise: ONLY active Alliances that genuinely expand via conquest (3+ cities with real conquest outposts) earn Regional Power status!
  const allianceGroups = new Map();
  for (let i = 0; i < cities.length; i++) {
    const c = cities[i];
    if (c.owned || c.allianceId == null) continue;
    if (!allianceGroups.has(c.allianceId)) allianceGroups.set(c.allianceId, []);
    allianceGroups.get(c.allianceId).push(c);
  }
  for (const [aid, list] of allianceGroups) {
    if (list.length < 3 || list.some((c) => c.dynastyName)) continue;
    const hasConquest = list.some((c) => c.aiOutpost);
    if (!hasConquest) continue;
    const gov = getAllianceGovernance(aid);
    const leadCity = (gov?.mode === "hegemony" && cities[gov.leaderIndex]) ? cities[gov.leaderIndex] : list[0];
    const powerName = gov?.name || getAllianceName(aid) || `${leadCity.name}同盟`;
    dynastyCount++;
    for (let bi = 0; bi < list.length; bi++) {
      const member = list[bi];
      member.dynastyName = powerName;
      member.fortressTier = Math.max(member.fortressTier ?? 1, member === leadCity ? 2 : 1);
      member.maritimePower = cityIsland(member) !== baseIsl;
    }
    logBattle(`實戰崛起：【${powerName}】透過實戰擴張已實質控制 ${list.length} 座城池，自然躍升為區域強權！`, "warn", leadCity);
  }

  // 2. Island Maritime Alliances & Fortress Cities build strong naval defense fleets (making solo landings hard!)
  for (let i = 0; i < cities.length; i++) {
    const c = cities[i];
    if (c.owned || playerAllied(c)) continue;
    const isIslandPower = cityIsland(c) !== baseIsl && (c.dynastyName || allianceMembers(c).length >= 1 || c.stock >= 420);
    if (!isIslandPower) continue;
    c.maritimePower = true;
    // Grow island city into multi-base fortress over time
    if ((c.fortressTier ?? 1) < 2 && c.stock >= 450) {
      c.fortressTier = 2;
      c.stock -= 200;
      const bMax = c.baseMax ?? (c.baseMax = c.max);
      c.max = Math.round(bMax * 1.4);
      c.hp = Math.min(c.max, c.hp + 40);
      syncCityUpgradeVisuals(c);
      // 標準設施可在實際位置施工時，改用地方工程預算，不再隨升格瞬間贈送。
      for(const type of ["port","airfield"]) if(!cityProductionWorkPlan(c,type) &&
          c.facilities.every(f=>f.type!==type)) addCityFacility(c,type);
      // 兵工廠改由城市的預算與工程工期處理，舊廠遺址不可用擴城繞過重建。
    }
    // Maintain strong anti-landing coastal naval defense fleet (destroyers, cruisers, subs, carriers)
    const desiredFleet = (c.fortressTier ?? 1) >= 3 ? 5 : 3;
    const navalGuards = units.filter((u) => u.enemy && !u.dead && u.guardCity === i && specs[u.type]?.domain === "sea");
    if (navalGuards.length < desiredFleet && c.stock >= 180 && c.navalPosition) {
      const navalTypes = (c.fortressTier ?? 1) >= 3
        ? ["cruiser", "destroyer", "dieselsub", "carrier"]
        : ["destroyer", "dieselsub", "ship"];
      const pick = navalTypes[navalGuards.length % navalTypes.length];
      if(pick==="ship") {
        // 標準巡防艦有實體產線時才替換舊分支；進階艦種與既有海軍動員留待同功能替換。
        const site=cityTrainingFacility(c,pick), work=cityProductionWorkPlan(c,"port");
        if(site || work) {
          const reconstruction=nextAiCityFacilityWork(c);
          const minimum=aiCityProductionBudget(c,reconstruction?.mandatory ?
            reconstruction.cost+CITY_INFRASTRUCTURE_STOCK_FLOOR : 0);
          const roster=(c.reserveRoster?.length??0)+units.reduce((n,u)=>n+Number(!u.dead &&
            u.enemy && (u.allyHome??u.guardCity)===i && specs[u.type]?.damage>0),0);
          if(site && roster<50 && c.stock>=minimum+CITY_TRAINING[pick].cost) queueCityTraining(c,pick);
          else if(!site && work && c.stock>=minimum+work.cost) queueCityProductionWork(c,"port");
          continue;
        }
      }
      const angle = navalGuards.length * 1.3;
      const open = findOpenSeaSpot(c.navalPosition.x + Math.cos(angle) * 18, c.navalPosition.z + Math.sin(angle) * 18, shipHullRadius(pick));
      const ship = addUnit(pick, true, open.x, open.z);
      if (ship) {
        Object.assign(ship, { mode: "guard", guardCity: i, originNation: c.nation });
        c.stock -= 140;
      }
    }
  }
}

function chooseReturnOutpost(u) {
  const s = specs[u.type];
  const hubs = [];
  if (!u.enemy) {
    hubs.push(base);
    for (let i = 0; i < cities.length; i++) {
      const c = cities[i];
      if (c.owned && !c.uprising && !c.abandoned && (c.outpost || c.autonomous)) {
        hubs.push({ x: c.x, z: c.z, island: cityIsland(c), cityIndex: i });
      }
    }
    for (let i = 0; i < resourceIslands.length; i++) {
      const isl = resourceIslands[i];
      if (isl.controller === "player") hubs.push({ x: isl.x, z: isl.z, island: isl, smallIsland: isl });
    }
  } else {
    const homeCity = cities[u.guardCity];
    for (let i = 0; i < cities.length; i++) {
      const c = cities[i];
      if (!c.owned && homeCity && (c === homeCity || citiesAllied(homeCity, c))) {
        hubs.push({ x: c.x, z: c.z, island: cityIsland(c), cityIndex: i, isOutpost: !!c.aiOutpost });
      }
    }
  }
  const uIsl = cityIsland(u);
  const valid = hubs.filter((h) => s.domain !== "land" || (h === base ? cityIsland(base) : h.island) === uIsl);
  // 陸軍不能把不同島嶼的基地當作撤退目的地。
  const pool = s.domain === "land" ? valid : hubs;
  if (!pool.length) return null;
  // Balance distribution across multiple outposts by distance + stationed load
  let best = pool[0], bestScore = Infinity;
  for (let i = 0; i < pool.length; i++) {
    const h = pool[i];
    const dist = Math.hypot(h.x - u.x, h.z - u.z);
    const stationed = queryCombatGrid(u.enemy ? enemyGrid : friendlyGrid, h.x, h.z, 26).length;
    const score = dist + stationed * 22;
    if (score < bestScore) { bestScore = score; best = h; }
  }
  return best;
}

function handleAICapitalShiftAndExile(lostCity, prevNation) {
  if (!lostCity) return;
  const oldAllianceId = lostCity.formerAllianceId ?? lostCity.allianceId;
  if (oldAllianceId == null) return;
  const remaining = cities.filter((c) => !c.owned && c.allianceId === oldAllianceId && c !== lostCity);
  if (remaining.length > 0) {
    const refuge = remaining.sort((a, b) => Math.hypot(a.x - lostCity.x, a.z - lostCity.z) - Math.hypot(b.x - lostCity.x, b.z - lostCity.z))[0];
    const gov = allianceGovernance.get(oldAllianceId);
    const includesPlayer = playerAlliance != null && oldAllianceId === playerAlliance;
    if (gov && gov.mode === "hegemony" && (gov.leaderId === lostCity.index || gov.leaderIndex === lostCity.index)) {
      if (remaining.length >= 2 && rand() < 0.32) {
        gov.mode = "federation";
        gov.leaderId = null;
        gov.leaderIndex = null;
        gov.lastVoteAt = time;
        logBattle(`聯盟政體轉型：原聯盟首領 ${lostCity.name} 失守，剩餘 ${remaining.length} 座城邦投票改行「聯邦自治制」，各自獨立並視情況協防！`, "ally", remaining[0]);
      } else {
        const picked = electAllianceLeader(remaining, includesPlayer);
        gov.leaderId = picked ? picked.id : null;
        gov.leaderIndex = Number.isInteger(gov.leaderId) ? gov.leaderId : null;
        gov.lastVoteAt = time;
        if (picked) {
          if (picked.city) {
            picked.city.isRelocatedCapital = true;
            picked.city.aiSubordinate = false;
            picked.city.sovereignCity = undefined;
          }
          logBattle(`盟主改選：原首領城市 ${lostCity.name} 失守，聯盟成員投票推舉 ${picked.name} 出任新任聯盟首領！`, "ally", picked.city ?? base);
        }
      }
      updateTarget();
    }
  } else {
    allianceGovernance.delete(oldAllianceId);
  }
}
let nextAllianceVoteCheck = 135;
let nextReserveMinimumCheck = 0;
function updateAllianceGovernanceVotes() {
  if (resetting) return;
  if (time >= nextReserveMinimumCheck || time < nextReserveMinimumCheck - 2) {
    nextReserveMinimumCheck = time + 2;
    if (syncAiAlliedReserves(null, true)) save();
  }
  updateActiveAllianceVotes();
  if (time < nextAllianceVoteCheck) return;
  nextAllianceVoteCheck = time + 90;
  syncAiAlliedReserves();
  // AI 宗主對稱：穩定存續的附庸城有一定機率獲准升格為 1 票獨立盟城
  for (let i = 0; i < cities.length; i++) {
    const c = cities[i];
    if (!c.owned && c.aiSubordinate && !c.aiElevatedAlly && c.hp > c.max * 0.85 && c.stock > 260 && rand() < 0.08) {
      c.aiElevatedAlly = true;
      logBattle(`城邦升格：${c.name} 獲盟主同意升格為附庸獨立盟城（恢復 1 票與聯盟參選權）！`, "info", c);
    }
  }
  const allianceIds = new Set();
  for (let i = 0; i < cities.length; i++) {
    const c = cities[i];
    if (!c.owned && c.allianceId != null) allianceIds.add(c.allianceId);
  }
  if (playerAlliance != null) allianceIds.add(playerAlliance);
  for (const aid of allianceIds) {
    if (activeAllianceVotes.has(aid)) continue;
    const gov = getAllianceGovernance(aid);
    if (!gov) continue;
    const voters = getAllianceVoters(aid);
    const fullAi = voters.filter((v) => !v.isPlayer && !v.isJunior);
    if (voters.length < 2 || !fullAi.length) continue;
    if (rand() > 0.45) continue;
    // 決定發起者（首領制優先由首領發起，聯邦制由獨立 AI 成員發起；次等城市不得發起）
    const initiator = (gov.mode === "hegemony" && Number.isInteger(gov.leaderId))
      ? fullAi.find((v) => v.id === gov.leaderId) ?? fullAi[0]
      : fullAi[Math.floor(rand() * fullAi.length)];
    if (!initiator) continue;
    const roll = rand();
    if (roll < 0.38 && canInitiateAllianceVote(initiator.id, aid, "attack")) {
      // 挑選 2~3 座鄰近敵城發起進攻目標投票
      const enemyCands = cities
        .map((c, idx) => ({ c, idx }))
        .filter(({ c }) => aid === playerAlliance ? (!c.owned && !playerAllied(c)) : (c.allianceId !== aid))
        .sort((a, b) => Math.hypot(a.c.x - initiator.city.x, a.c.z - initiator.city.z) - Math.hypot(b.c.x - initiator.city.x, b.c.z - initiator.city.z))
        .slice(0, 3)
        .map((x) => x.idx);
      if (enemyCands.length >= 2) {
        startAllianceVote(aid, "attack", initiator.id, { candidateIndices: enemyCands });
        continue;
      }
    }
    if (roll < 0.70) {
      startAllianceVote(aid, "governance", initiator.id);
    } else {
      startAllianceVote(aid, "leader", initiator.id);
    }
  }
}

function updateSubPensAndEmergentPolitics(dt) {
  // 1. Submarines docked near a buildable `subpen` auto-repair & rearm torpedoes
  for (let bi = 0; bi < buildings.length; bi++) {
    const b = buildings[bi];
    if (b.type !== "subpen" || b.hp <= 0) continue;
    const docked = queryCombatGrid(friendlyGrid, b.x, b.z, 18);
    for (let si = 0; si < docked.length; si++) {
      const sub = docked[si];
      if (!["submarine", "dieselsub", "ssbn", "midgetsub"].includes(sub.type)) continue;
      if (sub.hp < sub.max) sub.hp = Math.min(sub.max, sub.hp + 18 * dt);
      const cap = specs[sub.type].ammo ?? 6;
      if (sub.ammo < cap) sub.ammo = Math.min(cap, sub.ammo + 2.5 * dt);
    }
  }
  // 2. Emergent world politics: exile nation revival OR new independent city-state emergence (gentle cadence)
  if (time < nextEmergentCheck) return;
  nextEmergentCheck = time + 115;
  // Check if an extinct nation has surviving units or can revive on a neutral/weak frontier
  if (extinctNations.size > 0) {
    const reviving = [...extinctNations][0];
    const survivor = units.find((u) => u.enemy && !u.dead && (u.originNation === reviving || cities[u.guardCity]?.nation === reviving));
    const weakTarget = cities.find((c) => !c.owned && c.hp < c.max * 0.55);
    if (survivor && weakTarget) {
      weakTarget.nation = reviving;
      weakTarget.isRelocatedCapital = true;
      extinctNations.delete(reviving);
      logBattle(`復國重燃：${reviving} 殘部成功奪回 ${weakTarget.name}，宣布恢復獨立！`, "ally", weakTarget);
      return;
    }
  }
  // Occasionally a prosperous frontier city declares independence as a brand-new city-state faction
  if (emergentCount < emergentNationNames.length) {
    const candidate = cities.find((c) => !c.owned && !c.isRelocatedCapital && c.stock >= 420 && !c.name.includes("首") && rand() < 0.35);
    if (candidate) {
      const newNation = emergentNationNames[emergentCount++];
      candidate.nation = newNation;
      candidate.allianceId = undefined;
      candidate.isRelocatedCapital = true;
      logBattle(`新興獨立城邦：${candidate.name} 資源充沛宣布獨立，成立「${newNation}」並可對外結盟與擴張！`, "ally", candidate);
    }
  }
}

let playerNukeSubUnlocked = false;
let playerDieselSubAutoDeployed = false;
const salvageDrops = [];
const activePipelines = [];
let seaInfraGroup = null;
let lastSeaInfraSig = "";
function syncSeaInfraMeshes() {
  const sig = activePipelines.map((p) => `${Math.round(p.x1)},${Math.round(p.z1)}-${Math.round(p.x2)},${Math.round(p.z2)}:${p.sabotaged ? 1 : 0}`).join("|") +
    "#" + activePontoons.map((b) => `${Math.round(b.x1)},${Math.round(b.z1)}-${Math.round(b.x2)},${Math.round(b.z2)}:${b.sabotaged ? 1 : 0}`).join("|");
  if (sig === lastSeaInfraSig) return;
  lastSeaInfraSig = sig;
  if (seaInfraGroup) scene.remove(seaInfraGroup);
  seaInfraGroup = new THREE.Group();
  for (let i = 0; i < activePipelines.length; i++) {
    const p = activePipelines[i];
    const len = Math.hypot(p.x2 - p.x1, p.z2 - p.z1);
    const steps = Math.max(3, Math.floor(len / 28));
    const col = p.sabotaged ? "#ef4444" : "#38bdf8";
    for (let s = 1; s < steps; s++) {
      const f = s / steps;
      box(seaInfraGroup, p.x1 + (p.x2 - p.x1) * f, 0.35, p.z1 + (p.z2 - p.z1) * f, 1.4, 0.7, 1.4, col, spheregeo);
    }
  }
  for (let i = 0; i < activePontoons.length; i++) {
    const b = activePontoons[i];
    const dx = b.x2 - b.x1, dz = b.z2 - b.z1;
    const len = Math.hypot(dx, dz) || 1;
    const deck = new THREE.Group();
    const col = b.sabotaged ? "#991b1b" : "#94a3b8";
    box(deck, 0, 0.28, 0, 6.4, 0.45, len, col);
    box(deck, -3.1, 0.55, 0, 0.45, 0.35, len, b.sabotaged ? "#ef4444" : "#facc15");
    box(deck, 3.1, 0.55, 0, 0.45, 0.35, len, b.sabotaged ? "#ef4444" : "#facc15");
    deck.position.set((b.x1 + b.x2) * 0.5, 0, (b.z1 + b.z2) * 0.5);
    deck.rotation.y = Math.atan2(dx, dz);
    seaInfraGroup.add(deck);
  }
  scene.add(seaInfraGroup);
}
let nextSpecialIslandTick = 6;

function countFriendlyNavalUnits() {
  let n = 0;
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (!u.enemy && !u.dead && !u.disabled && specs[u.type]?.domain === "sea") n++;
  }
  return n;
}
const ALLIED_NUCLEAR_RESEARCH_COST = 900;
const ALLIED_NUCLEAR_DELIVERY_SIZE = 3;
function nuclearSubRosterLabel(friendly = units) {
  let attack = 0, strategic = 0, shared = 0;
  for (const u of friendly) {
    if (u.enemy || u.dead || u.allyTroop) continue;
    if (u.sharedAlliedNukeSub) shared++;
    else if (u.type === "submarine") attack++;
    else if (u.type === "ssbn") strategic++;
  }
  return `攻擊型 ${attack}／戰略型 ${strategic}／盟軍共用 ${shared}`;
}
function heldConqueredCities() {
  // 總部不是 cities 的元素；獨立盟城、升格盟城及失去主權的城都不計入。
  return cities.reduce((n,c)=>n+Number(c.playerConquered && c.owned && !c.abandoned && c.hp>0),0);
}
function nuclearDevelopmentPlan() {
  const partners = playerAlliance == null ? [] : cities.filter(activePlayerAlly);
  const held = heldConqueredCities();
  const free = armyLimit() - friendlyCount() - combatTrainingCount();
  // 若兩條路線皆可走，預設維持既有聯合開發。
  const allied = partners.length >= 2;
  const size = allied ? ALLIED_NUCLEAR_DELIVERY_SIZE : 2;
  return {held,allied,partners,size,free,eligible:allied || held>=2};
}
function alliedNuclearDevelopmentStatus(plan = nuclearDevelopmentPlan()) {
  if (playerNukeSubUnlocked) return "科技已解鎖 · " + nuclearSubRosterLabel();
  const progress = "持有已攻佔城市 " + Math.min(2,plan.held) + "/2";
  if (!plan.eligible) return progress + " · 自行研發需 2 城，或由總部與至少 2 座 AI 盟城聯合研發";
  if (plan.free < plan.size) return progress + " · 需 " + plan.size + " 個空餘編制名額（含訓練佇列）";
  if (money < ALLIED_NUCLEAR_RESEARCH_COST) return progress + " · 研發需 $900，目前資金不足";
  return progress + " · " + (plan.allied ? "聯合開發" : "自行研發") + "：付款 $900，即時解鎖並交付 " + plan.size + " 艘";
}
function scrapSharedAlliedNuclearSubs(reason = "聯盟解散") {
  let removed = 0;
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (!u.dead && u.sharedAlliedNukeSub) {
      u.dead = true;
      u.hp = 0;
      scene.remove(u.mesh);
      removed++;
    }
  }
  if (removed > 0) {
    logBattle(`${reason}：盟軍共用核潛艦已自動廢棄報廢（已參與開發的城市與我軍仍保留各自核潛艦權限）。`, "ally");
  }
}
function developAlliedNuclearSub() {
  if (campaignDefeated()) return showDefeat();
  const plan = nuclearDevelopmentPlan();
  if (playerNukeSubUnlocked || !plan.eligible || plan.free < plan.size ||
      money < ALLIED_NUCLEAR_RESEARCH_COST) return notify(alliedNuclearDevelopmentStatus());
  // 先確認編制足以完整交付；資金、科技與艦艇在同一次操作更新。
  const attackSub = addUnit("submarine", false, fleetHarbor.x, fleetHarbor.z);
  const strategicSub = addUnit("ssbn", false, fleetHarbor.x - 8, fleetHarbor.z + 5);
  const sharedSub = plan.allied ? addUnit("submarine", false, fleetHarbor.x + 8, fleetHarbor.z + 4) : null;
  if (!attackSub || !strategicSub || plan.allied && !sharedSub) {
    for (const unit of [attackSub, strategicSub, sharedSub]) {
      if (!unit) continue;
      unit.dead = true;
      unit.hp = 0;
      scene.remove(unit.mesh);
    }
    return notify("研發未付款：艦艇尚未能完整交付。");
  }
  money -= ALLIED_NUCLEAR_RESEARCH_COST;
  playerNukeSubUnlocked = true;
  if (sharedSub) {
    sharedSub.sharedAlliedNukeSub = true;
    for (const c of plan.partners) c.nukeSubUnlocked = true;
    logBattle("聯盟聯合核潛艦開發完成：已付款 $900，我軍與 " + plan.partners.length + " 座盟城解鎖科技，交付攻擊型、戰略型與盟軍共用各 1 艘（退盟撤銷共用艦）。", "ally");
    notify("已付款 $900：交付攻擊型、戰略型與盟軍共用各 1 艘，皆計入目前部隊編制。");
  } else {
    logBattle("自行核潛艦研發完成：已付款 $900，解鎖科技並交付我軍兩艘，均列入部隊編制。", "info");
    notify("自行研發完成：已付款 $900，交付攻擊型與戰略型各 1 艘，不受聯盟異動影響。");
  }
  updateUI();
  if (tab === "units") renderCards();
  save();
  return true;
}
function bribePirateStronghold() {
  const pirateIsl = resourceIslands.find((isl) => isl.inhabitant === "pirate" && !isPirateBribeActive(isl))
    ?? resourceIslands.find((isl) => isl.inhabitant === "pirate");
  if (!pirateIsl) return notify("目前沒有可交易的海盜據點島。");
  if (money < 450) return notify(`與 ${pirateIsl.name} 海盜交易停火需要 $450 資金。`);
  money -= 450;
  const until = Math.max(time, pirateIsl.bribeUntil ?? 0) + PIRATE_BRIBE_DURATION;
  pirateBribedByPlayer = true;
  pirateBribeUntil = Math.max(pirateBribeUntil, until);
  pirateIsl.bribed = true;
  pirateIsl.bribeUntil = until;
  pirateIsl.controller = "ally";
  updateSmallIslandLabel(pirateIsl);
  logBattle(`海盜停火交易：已支付 $450 與 ${pirateIsl.name} 達成 ${PIRATE_BRIBE_DURATION} 秒不受侵擾協議（到期需重新交易），期間海盜快艇僅攔截敵艦！`, "ally", pirateIsl);
  notify(`${pirateIsl.name} 海盜達成 ${PIRATE_BRIBE_DURATION} 秒停火協議（到期需重新交易）！`);
}
if ($("#nukesubdev")) $("#nukesubdev").onclick = developAlliedNuclearSub;
if ($("#piratebribe")) $("#piratebribe").onclick = bribePirateStronghold;

function discardSalvageDrop(index) {
  const drop = salvageDrops[index];
  if (!drop) return;
  // 獨木舟可能仍持有舊物資的參照，先標記再移除，避免重複領取。
  drop.claimed = true;
  if (drop.mesh) scene.remove(drop.mesh);
  salvageDrops.splice(index, 1);
}
function spawnSalvageDrop(x, z, label, fromEnemy, terrain = isSolidIslandLand(x, z) ? "land" : "sea") {
  if (salvageDrops.length >= 12) discardSalvageDrop(0);
  const mesh = new THREE.Group();
  mesh.name = `戰場物資：${label}`;
  box(mesh, 0, 0.55, 0, 2.2, 1.1, 2.2, "#fbbf24");
  box(mesh, 0, 1.35, 0, 0.9, 0.7, 0.9, "#38bdf8", spheregeo);
  mesh.position.set(x, 0, z);
  scene.add(mesh);
  salvageDrops.push({ x, z, label, fromEnemy, terrain, value: 160, supply: 80, mesh, createdAt: time });
  logBattle(`戰場遺留物資：${label} 散落於前線，雙方部隊皆可搶奪（小心引發鄰城反擊）！`, "resource", { x, z });
}

function updateSpecialIslandsAndSalvage() {
  // 陸上由地面部隊回收，海上由艦艇打撈；同時抵達先比較距離。
  for (let i = salvageDrops.length - 1; i >= 0; i--) {
    const drop = salvageDrops[i];
    if (time - drop.createdAt > 180) { discardSalvageDrop(i); continue; }
    let collector = null, best = 12 ** 2;
    for (const grid of [friendlyGrid, enemyGrid]) {
      for (const unit of queryCombatGrid(grid, drop.x, drop.z, 12)) {
        if (unit.dead || unit.disabled || unit.mode === "aboard" ||
            specs[unit.type].domain !== drop.terrain) continue;
        const d2 = (unit.x - drop.x) ** 2 + (unit.z - drop.z) ** 2;
        if (d2 < best || d2 === best && collector && units.indexOf(unit) < units.indexOf(collector)) {
          collector = unit;
          best = d2;
        }
      }
    }
    if (!collector) continue;
    discardSalvageDrop(i);
    const home = unitBorderHome(collector);
    if (!collector.enemy || collector.allyTroop || playerAllied(home)) {
      money += drop.value;
      supplyStock = Math.min(3000, supplyStock + drop.supply);
      logBattle(`我方回收「${drop.label}」（+$${drop.value} 資金、+${drop.supply} 補給）！`, "resource", drop);
      // Looting wreckage near an unengaged enemy city risks escalating into a larger war!
      for (let ci = 0; ci < cities.length; ci++) {
        const c = cities[ci];
        if (!c.owned && !playerAllied(c) && ((c.x - drop.x) ** 2 + (c.z - drop.z) ** 2) < 95 * 95) {
          provokeCity(c, 48);
          logBattle(`爭奪物資引爆衝突：${c.name} 視為挑釁並進入全面開戰狀態！`, "warn", c);
          break;
        }
      }
    } else {
      // 城邦使用本地庫存，不會把敵軍回收的資金加到玩家帳上。
      if (home && !home.owned) home.stock = Math.min(cityStockCap(home), home.stock + drop.supply);
      logBattle(`${home?.name ?? "敵軍"}搶先奪走了戰場遺留物資「${drop.label}」！`, "warn", drop);
    }
  }

  // 2. Periodic special island effects (indigenous loyalty, wonder coastal cannon, pirate raids, underwater sub recon)
  if (!playerDieselSubAutoDeployed && countFriendlyNavalUnits() >= 3) {
    playerDieselSubAutoDeployed = true;
    addUnit("dieselsub", false, fleetHarbor.x + 5, fleetHarbor.z - 4);
    addUnit("midgetsub", false, fleetHarbor.x - 5, fleetHarbor.z - 4);
    logBattle("海軍規模達 3 艘：已解鎖並自動部署「常規戰鬥潛艦」與「特種微型突擊潛艦」各 1 艘！（可於製造列表自由挑選款式與數量）", "info", fleetHarbor);
  }
  if (time < nextSpecialIslandTick) return;
  nextSpecialIslandTick = time + 4;
  // 2a. Submarine underwater recon: player subs passively scout enemy coastal cities within 125u
  for (let ui = 0; ui < units.length; ui++) {
    const sub = units[ui];
    if (sub.dead || sub.disabled || sub.enemy || !["dieselsub", "midgetsub", "submarine", "ssbn"].includes(sub.type)) continue;
    for (let ci = 0; ci < cities.length; ci++) {
      const c = cities[ci];
      if (!c.owned && !c.scouted && ((c.x - sub.x) ** 2 + (c.z - sub.z) ** 2) < 125 * 125) {
        c.scouted = true;
        c.requiresRescout = false;
        logBattle(`海下偵察：我方潛艦自深海偵獲 ${c.name} 防務情報！`, "info", c);
      }
    }
  }

  // 2b. Refresh cross-island undersea pipelines & tactical pontoon bridges for controlled small islands
  activePipelines.length = 0;
  activePontoons.length = 0;
  for (let i = 0; i < resourceIslands.length; i++) {
    const isl = resourceIslands[i];
    // Indigenous Island Lightweight Loyalty System (repair runways/depots, guard pipelines, or guerrilla sabotage)
    if (isl.inhabitant === "indigenous") {
      if (isl.controller === "player" || isl.controller === "ally") {
        const supplied = supplyStock >= 120;
        isl.loyalty = clamp((isl.loyalty ?? 68) + (supplied ? 2.5 : -6), 0, 100);
        if (isl.loyalty >= 55) supplyStock = Math.min(3000, supplyStock + 10);
        if (isl.loyalty >= 65) {
          // Loyal residents actively repair damaged runways, ports, depots on the island & speed up pipeline repairs
          for (let bi = 0; bi < buildings.length; bi++) {
            const b = buildings[bi];
            if (b.hp > 0 && b.hp < b.max && ((b.x - isl.x) ** 2 + (b.z - isl.z) ** 2) < 52 * 52) {
              b.hp = Math.min(b.max, b.hp + 28);
            }
          }
          if ((isl.pipelineCutUntil ?? 0) > time) isl.pipelineCutUntil -= 3.0;
        }
        updateSmallIslandLabel(isl);
        if (isl.loyalty >= 82 && rand() < 0.25 && friendlyCount() < armyLimit() - 2) {
          const militia = addUnit("infantry", false, isl.x + 5, isl.z + 4);
          if (militia) logBattle(`${isl.name} 島上居民民心高昂，主動搶修設施、協助補給並組建 1 支民兵班駐防！`, "ally", isl);
        } else if (isl.loyalty < 28 && rand() < 0.35) {
          isl.loyalty = 42;
          isl.pipelineCutUntil = Math.max(isl.pipelineCutUntil ?? 0, time + 35);
          const localDepot = buildings.find((b) => b.hp > 40 && ["supply", "refinery", "airfield"].includes(b.type) &&
            ((b.x - isl.x) ** 2 + (b.z - isl.z) ** 2) < 52 * 52);
          if (localDepot) localDepot.hp = Math.max(20, localDepot.hp - 35);
          const rebel = addUnit("infantry", true, isl.x - 6, isl.z + 5);
          if (rebel) rebel.resourceTarget = isl;
          logBattle(`民心動搖：${isl.name} 島上居民因補給不足發動游擊破壞（剪斷輸油管並騷擾設施）！`, "warn", isl);
        }
      }
    }

    // Pirate Stronghold Active Raiding & Bribed Privateer Attacks
    if (isl.inhabitant === "pirate" && isl.controller === "pirate" && (isl._raidCd ?? 0) <= time) {
      const victim = units.find((u) => !u.dead && !u.disabled &&
        ["supplyship", "transport", "landing"].includes(u.type) &&
        ((u.x - isl.x) ** 2 + (u.z - isl.z) ** 2) < 95 * 95);
      if (victim) {
        const escorted = units.some((e) => !e.dead && !e.disabled && e.enemy === victim.enemy &&
          ["destroyer", "cruiser", "carrier"].includes(e.type) &&
          ((e.x - victim.x) ** 2 + (e.z - victim.z) ** 2) < 40 * 40);
        if (!escorted) {
          isl._raidCd = time + 28;
          victim.hp = Math.max(10, victim.hp - 32);
          if (!victim.enemy) {
            money = Math.max(0, money - 90);
            supplyStock = Math.max(0, supplyStock - 60);
            logBattle(`海盜劫掠：${isl.name} 海盜攔截我方無護航運輸船（損失 $90、60 補給），建議派驅逐艦護航、清剿或收買！`, "warn", victim);
          }
        }
      }
    } else if (isl.inhabitant === "pirate" && isl.bribed && isl.controller === "ally" && (isl._raidCd ?? 0) <= time) {
      const targetCity = cities
        .filter((c) => !c.owned && !playerAllied(c) && c.stock >= 60)
        .sort((a, b) => Math.hypot(a.x - isl.x, a.z - isl.z) - Math.hypot(b.x - isl.x, b.z - isl.z))[0];
      if (targetCity) {
        isl._raidCd = time + 36;
        targetCity.stock = Math.max(0, targetCity.stock - 55);
        money += 45;
        logBattle(`海盜私掠：受雇於我方的 ${isl.name} 海盜襲擾 ${targetCity.name} 航線（敵城物資 -55，我方獲 $45 分紅）！`, "ally", targetCity);
      }
    }

    // Unsinkable Aircraft Carrier Forward Hub & Cross-Island Undersea Pipeline
    if (isl.controller === "player" || isl.controller === "ally") {
      const hasHubBuilding = buildings.some((b) => b.hp > 0 &&
        ["airfield", "port", "subpen", "supply", "refinery"].includes(b.type) &&
        ((b.x - isl.x) ** 2 + (b.z - isl.z) ** 2) < 45 * 45);
      if (hasHubBuilding) {
        const nearbyUnits = queryCombatGrid(friendlyGrid, isl.x, isl.z, 38);
        for (let ni = 0; ni < nearbyUnits.length; ni++) {
          const nu = nearbyUnits[ni];
          if (nu.dead || nu.disabled) continue;
          const sp = specs[nu.type];
          if (sp.domain === "air" || sp.domain === "sea") {
            if (nu.hp < nu.max) nu.hp = Math.min(nu.max, nu.hp + 14);
            if (sp.ammo && nu.ammo < sp.ammo) nu.ammo = Math.min(sp.ammo, nu.ammo + 2.5);
            if (nu.fuel != null && nu.fuel < 100) nu.fuel = Math.min(100, nu.fuel + 25);
          }
        }
      }
      // Undersea Pipeline to nearest owned city or base within 260u
      const linkTarget = [base, ...cities.filter((c) => c.owned && !c.uprising)]
        .filter((a) => Math.hypot(a.x - isl.x, a.z - isl.z) <= 260)
        .sort((a, b) => Math.hypot(a.x - isl.x, a.z - isl.z) - Math.hypot(b.x - isl.x, b.z - isl.z))[0];
      if (linkTarget) {
        const midX = (isl.x + linkTarget.x) * 0.5;
        const midZ = (isl.z + linkTarget.z) * 0.5;
        const sabotaged = (isl.pipelineCutUntil ?? 0) > time;
        if (!sabotaged) {
          const raider = queryCombatGrid(enemyGrid, midX, midZ, 35)
            .find((e) => !e.dead && !e.disabled && ["submarine", "dieselsub", "ssbn", "midgetsub", "bomber"].includes(e.type));
          if (raider) {
            isl.pipelineCutUntil = time + 45;
            logBattle(`輸油管遇襲：敵方${specs[raider.type].name}破壞了 ${isl.name} 海底輸油管（搶修需 45 秒）！`, "warn", { x: midX, z: midZ });
          } else {
            supplyStock = Math.min(3000, supplyStock + 12);
            money += 8;
          }
        }
        activePipelines.push({ x1: isl.x, z1: isl.z, x2: linkTarget.x, z2: linkTarget.z, sabotaged: (isl.pipelineCutUntil ?? 0) > time });
        // Short-range Tactical Pontoon Bridge when link distance <= 210u (allows direct land crossing!)
        if (Math.hypot(linkTarget.x - isl.x, linkTarget.z - isl.z) <= 210) {
          const bridgeCut = (isl.pontoonCutUntil ?? 0) > time;
          if (!bridgeCut) {
            const bridgeRaider = queryCombatGrid(enemyGrid, midX, midZ, 32)
              .find((e) => !e.dead && !e.disabled && ["submarine", "dieselsub", "ssbn", "midgetsub", "bomber"].includes(e.type));
            if (bridgeRaider) {
              isl.pontoonCutUntil = time + 50;
              logBattle(`戰術浮橋遇襲：敵方${specs[bridgeRaider.type].name}炸毀了 ${isl.name} 跨海浮橋（搶修需 50 秒）！`, "warn", { x: midX, z: midZ });
            }
          }
          activePontoons.push({ x1: isl.x, z1: isl.z, x2: linkTarget.x, z2: linkTarget.z, sabotaged: (isl.pontoonCutUntil ?? 0) > time });
        }
      }
    }
  }
  syncSeaInfraMeshes();
}

function aiIslandOriginEligible(city) {
  return !!city && !city.owned && !city.uprising && !city.abandoned && city.hp > 0;
}
function aiIslandOwner(island) {
  const city=cities[island.aiControllerIndex];
  return aiIslandOriginEligible(city) ? city : null;
}
function islandSupplyYield(island) {
  return island.inhabitant === "indigenous" && island.id === "resource"
    ? Math.floor(island.bonusIncome * (island.loyalty ?? 68) / 100) : island.bonusIncome;
}

function collectIslandSupplies(city, stockCap) {
  for (const island of resourceIslands) {
    if (island.controller !== "enemy" || island.aiControllerIndex !== city.index || island.contested) continue;
    if (island.id === "resource" && island.inhabitant === "indigenous") {
      island.loyalty = clamp((island.loyalty ?? 68) + (city.stock >= 120 ? 4 : -6), 0, 100);
      updateSmallIslandLabel(island);
    }
    const regular = Math.max(0, Math.min(stockCap - city.stock, islandSupplyYield(island)));
    city.stock += regular;
    const recovered = Math.max(0, Math.min(Math.floor(stockCap - city.stock), island.specialCache ?? 0));
    if (!recovered) continue;
    city.stock += recovered;
    island.specialCache -= recovered;
    const source = island.id === "ruins" ? "發掘遺跡" : "接收海盜倉庫";
    logBattle(`${city.name}在${island.name}${source}，本城庫存增加 ${recovered}。`, "resource", island);
  }
}

function aiIslandGuard(unit) {
  return unit.enemy && unit.mode === "guard" && unit.resourceTarget &&
    specs[unit.type]?.domain === "land";
}
function expeditionTargetAllowed(city, island) {
  if (!aiIslandOriginEligible(city) || playerAllied(city) || !island?.landingPosition) return false;
  if (island.controller === "neutral" || island.controller === "pirate") return true;
  if (island.controller === "player") return allowRaids;
  const holder = aiIslandOwner(island);
  return !!holder && holder !== city && !citiesAllied(city, holder);
}

function islandRivalsInCombat(a, b) {
  const island = a.resourceTarget;
  if (!island || island !== b.resourceTarget || a.guardCity === b.guardCity ||
      !aiIslandGuard(a) || !aiIslandGuard(b) || cityIsland(a) !== island || cityIsland(b) !== island) return null;
  const home = cities[a.guardCity], rival = cities[b.guardCity];
  return aiIslandOriginEligible(home) && aiIslandOriginEligible(rival) &&
    !citiesAllied(home, rival) && !(playerAllied(home) && playerAllied(rival)) ? island : null;
}
function dispatchAiIslandExpedition() {
  if (!worldCampaign) return false;
  const voyages = units.filter(u => u.aiIslandExpedition && !u.dead && u.ferryStage);
  if (voyages.some(u => !u.disabled && aiIslandOriginEligible(cities[u.guardCity]))) return false;
  const destinations = resourceIslands.filter((island, index) =>
    !island.contested && time >= (island.recontestAt ?? 0) && !voyages.some(u => u.ferryIsland === index));
  if (!destinations.length) return false;
  const spares = new Map();
  for (const u of units) {
    if (!u.enemy || u.dead || u.disabled || u.mode !== "guard" || u.ferry || u.ferryStage ||
        u.target != null || u.resourceTarget || u.allianceOrderLocked || u.alliedReserve || u.ammo < 1 ||
        u.hp < u.max*.55 || specs[u.type]?.domain !== "land" || specs[u.type].damage <= 0) continue;
    const city=cities[u.guardCity];
    if (!aiIslandOriginEligible(city) || !city.port || playerAllied(city) ||
        isProtectedBySafePassage(u) || !city.landingPosition?.inland || cityIsland(u)!==cityIsland(city) ||
        Math.hypot(u.x-city.landingPosition.inland.x,u.z-city.landingPosition.inland.z)>125) continue;
    if (!spares.has(city.index)) spares.set(city.index,[]);
    spares.get(city.index).push(u);
  }
  const candidates=[];
  for (const ship of units) {
    if (!ship.enemy || ship.dead || ship.disabled || ship.mode !== "guard" || ship.ferryStage || ship.rescueBerthExit ||
        ship.target != null || ship.allianceOrderLocked || ship.alliedReserve || ship.ferry ||
        !["landing","troopship"].includes(ship.type) || time-(ship.lastIslandExpeditionAt??-Infinity)<120) continue;
    const city=cities[ship.guardCity], cargo=spares.get(ship.guardCity);
    if (!city || !cargo || cargo.length<3 || rivalMissions.has(city.index) || cityUnderAttack(city.index)) continue;
    for (const island of destinations) {
      if (!expeditionTargetAllowed(city, island) || cityIsland(city) === island) continue;
      const index = resourceIslands.indexOf(island);
      const distance = Math.hypot(city.landingPosition.x - island.landingPosition.x,
        city.landingPosition.z - island.landingPosition.z);
      const priority = island.kind === "special" && time >= 120 ? 0 : 1;
      const opposition = island.controller === "neutral" ? 0 : 1;
      candidates.push({ship,city,cargo,index,island,distance,priority,opposition});
    }
  }
  candidates.sort((a,b)=>a.priority-b.priority || a.opposition-b.opposition ||
    a.distance-b.distance || a.index-b.index || a.city.index-b.city.index);
  for (const {ship,city,cargo,index,island} of candidates.slice(0,12)) {
    const dock=city.landingPosition;
    if (!connectedRecoveryBerths(dock, island.landingPosition) ||
        Math.hypot(ship.x-dock.x,ship.z-dock.z)>1.5 && !navalRoute(ship,dock).length) continue;
    const limit = island.controller === "neutral" ? 2 : 3;
    const ready = cargo.slice().sort((a,b)=>Math.hypot(a.x-dock.inland.x,a.z-dock.inland.z)-
      Math.hypot(b.x-dock.inland.x,b.z-dock.inland.z));
    const troops = ready.slice(0, Math.min(limit, ferryCapacity(ship), cargo.length - 2));
    Object.assign(ship,{mode:"ferry",ferryStage:"boarding",ferryIsland:index,
      ferryOriginCity:city.index,aiIslandExpedition:true,lastIslandExpeditionAt:time});
    for (const unit of troops) Object.assign(unit,{mode:"embarking",ferry:ship});
    logBattle(`${city.name}派出${troops.length}支陸軍前往${island.name}。`,"resource",island);
    save();
    return true;
  }
  return trainIslandExpeditionTransport(spares, destinations);
}

function trainIslandExpeditionTransport(spares, destinations) {
  if (cities.some(city => !city.owned && city.cityTraining?.type === "landing")) return false;
  const portsWithTransport = new Set(units.filter(u => u.enemy && !u.dead && isFerry(u)).map(u => u.guardCity));
  const candidates = [];
  for (const [index, guards] of spares) {
    const home = cities[index];
    if (guards.length < 3 || home.cityTraining || portsWithTransport.has(index) ||
        rivalMissions.has(index) || cityUnderAttack(index)) continue;
    const dock = home.landingPosition;
    for (const island of destinations) {
      if (!expeditionTargetAllowed(home, island)) continue;
      const distance = Math.hypot(dock.x - island.landingPosition.x, dock.z - island.landingPosition.z);
      if (distance <= 360) candidates.push({ home, dock, island, distance });
    }
  }
  candidates.sort((a, b) => a.distance - b.distance);
  for (const { home, dock, island } of candidates) {
    const repair = nextAiCityFacilityWork(home);
    const reserve = aiCityProductionBudget(home, repair?.mandatory ? repair.cost + CITY_INFRASTRUCTURE_STOCK_FLOOR : 0);
    if (home.stock < reserve + CITY_TRAINING.landing.cost || !connectedRecoveryBerths(dock, island.landingPosition)) continue;
    const headcount = (home.reserveRoster?.length ?? 0) + units.filter(u =>
      u.enemy && !u.dead && u.guardCity === home.index && isCombatRosterType(u.type)).length;
    if (headcount >= 50) continue;
    const portWork = cityProductionWorkPlan(home, "port");
    if (queueCityTraining(home, "landing") ||
        portWork && home.stock >= reserve + portWork.cost && queueCityProductionWork(home, "port")) {
      save();
      return true;
    }
  }
  return false;
}

function pirateShoreActive(island) {
  return worldCampaign && island?.controller === "pirate" && island.inhabitant === "pirate" &&
    (island.pirateShoreHp ?? PIRATE_SHORE_HP) > 0;
}

function pirateShorePosition(island) {
  return { x: island.x - 4.5, z: island.z + 3.5 };
}

function updatePirateShoreFire(island, landed) {
  const fort = pirateShorePosition(island);
  let nearest = null, distance = 30 ** 2;
  for (const unit of landed) {
    const d2 = (unit.x - fort.x) ** 2 + (unit.z - fort.z) ** 2;
    if (d2 < distance && !isProtectedBySafePassage(unit)) {
      distance = d2;
      nearest = unit;
    }
  }
  if (!nearest) return;
  projectile(_projB.set(fort.x, 3, fort.z), nearest.mesh.position.clone(), "#ef9372", () => {
    if (pirateShoreActive(island) && cityIsland(nearest) === island) damageUnit(nearest, 10);
  });
}

function updateResourceIslandsAndAlliedOffensives() {
  if (allyOffensiveInvite && !activeAllyInvite(allyOffensiveInvite)) dismissAllyInvite();
  updateSpecialIslandsAndSalvage();

  if (time >= nextResourceCheck) {
    nextResourceCheck = time + 2.5;
    let changed = false;
    for (let i = 0; i < resourceIslands.length; i++) {
      const isl = resourceIslands[i];
      let playerPresence = 0, allyPresence = 0, enemyPresence = 0;
      const sponsors = new Set();
      const defendingPirates = pirateShoreActive(isl);
      const invaders = defendingPirates ? [] : null;
      for (let bIdx = 0; bIdx < buildings.length; bIdx++) {
        const b = buildings[bIdx];
        if (b.hp > 0 && cityIsland(b) === isl) playerPresence += 2;
      }
      for (let uIdx = 0; uIdx < units.length; uIdx++) {
        const u = units[uIdx];
        if (u.dead || u.disabled || u.mode === "aboard" || specs[u.type].domain !== "land" || cityIsland(u) !== isl) continue;
        if (defendingPirates && specs[u.type].damage > 0) invaders.push(u);
        const home = cities[u.guardCity];
        if (!u.enemy || worldCampaign && aiIslandGuard(u) && playerAllied(home)) {
          if (u.allyTroop || u.enemy) allyPresence++;
          else playerPresence++;
        } else {
          enemyPresence++;
          if (aiIslandGuard(u) && u.resourceTarget === isl && aiIslandOriginEligible(home)) sponsors.add(u.guardCity);
        }
      }
      if (defendingPirates) updatePirateShoreFire(isl, invaders);
      const previousSponsor = isl.aiControllerIndex;
      const prev = isl.controller;
      const wasContested = isl.contested;
      const lead = sponsors.has(previousSponsor) ? previousSponsor : sponsors.values().next().value;
      const rivalsAshore = [...sponsors].some(index => index !== lead && !citiesAllied(cities[lead], cities[index]));
      isl.contested = (defendingPirates && invaders.length > 0) ||
        (enemyPresence > 0 && (playerPresence > 0 || allyPresence > 0 || rivalsAshore));
      if (!isl.contested && !defendingPirates) {
        if (playerPresence > 0) isl.controller = "player";
        else if (allyPresence > 0) isl.controller = "ally";
        else if (enemyPresence > 0) isl.controller = "enemy";
        else if (prev !== "player" && prev !== "pirate") isl.controller = "neutral";
        isl.aiControllerIndex = isl.controller === "enemy" ? lead : undefined;
      }
      if (isl.contested && !wasContested && rivalsAshore)
        logBattle(`${isl.name}爆發城邦登陸戰，島上物資暫停出庫。`, "warn", isl);
      if (isl.aiControllerIndex !== previousSponsor || isl.controller !== prev) {
        changed = true;
        if (worldCampaign) {
          isl.garrisonSupply = undefined;
          isl.recontestAt = time + 80;
        }
        const owner = aiIslandOwner(isl);
        if (owner) {
          isl.garrisonSupply = Math.max(0, Math.min(30, Math.floor(owner.stock)));
          owner.stock -= isl.garrisonSupply;
          logBattle(previousSponsor != null
            ? `${owner.name}在登陸戰後從${cities[previousSponsor].name}手中取得${isl.name}。`
            : `${owner.name}已在${isl.name}建立駐軍，定期取得島上補給。`, "resource", isl);
        }
        // When a Pirate Island is defeated & captured, defeated pirates automatically choose to submit as residents OR wander!
        if (prev === "pirate" && (isl.controller === "player" || isl.controller === "enemy" || isl.controller === "ally")) {
          if (Math.random() < 0.55) {
            isl.inhabitant = "indigenous";
            isl.loyalty = 64;
            logBattle(`海盜歸順：${isl.name} 海盜戰敗後選擇服從，轉為島上居民協助佔領者進行補給工作！`, "ally", isl);
          } else {
            isl.inhabitant = "empty";
            const refuge = resourceIslands.find((o) => o !== isl && o.kind !== "empty" && o.inhabitant === "empty" && o.controller === "neutral");
            if (refuge) {
              refuge.inhabitant = "pirate";
              refuge.controller = "pirate";
              if (worldCampaign) refuge.pirateShoreHp = PIRATE_SHORE_HP;
              updateSmallIslandLabel(refuge);
            }
            logBattle(`海盜流浪：${isl.name} 海盜戰敗後選擇出走流浪${refuge ? `，餘部轉進 ${refuge.name}` : "，餘部撤往外海"}！`, "warn", isl);
          }
        }
        updateSmallIslandLabel(isl);
        if (selectedResourceIsland === isl) updateTarget();
        if (isl.controller === "player") logBattle(`已控制小島 ${isl.name}（可自由建造軍事據點、岩洞潛艦基地與跑道）`, "resource", isl);
        else if (isl.controller === "enemy" && prev === "player") logBattle(`警告：敵軍奪取了小島 ${isl.name}！`, "warn", isl);
      } else if (isl.contested !== wasContested && selectedResourceIsland === isl) updateTarget();
    }
    if (changed) save();
  }

  if (time >= nextResourceContest && resourceIslands.length) {
    nextResourceContest = time + 68;
    dispatchAiIslandExpedition();
    const contested = !worldCampaign && allowRaids && resourceIslands.find(isl => isl.controller === "player");
    if (contested) {
      let nearestEnemy = null, bestD2 = Infinity;
      for (let i = 0; i < cities.length; i++) {
        const c = cities[i];
        if (c.owned || playerAllied(c)) continue;
        const d2 = (c.x - contested.x) ** 2 + (c.z - contested.z) ** 2;
        if (d2 < bestD2) { bestD2 = d2; nearestEnemy = i; }
      }
      if (nearestEnemy != null) {
        const raiders = units.filter((u) => u.enemy && !u.dead && !u.disabled &&
          u.mode === "guard" && u.guardCity === nearestEnemy && specs[u.type].domain === "air");
        if (raiders.length) {
          for (const r of raiders.slice(0, 2)) {
            r.mode = "raid";
            r.resourceTarget = contested;
          }
          logBattle(`${cities[nearestEnemy].name} 派遣部隊爭奪資源島 ${contested.name}！`, "warn", contested);
        }
      }
    }
  }

  if (time >= nextAllyOffensive) {
    nextAllyOffensive = time + 52;
    if (allyOffensiveInvite || rivalMissions.size >= maxRivalFronts) return;
    // 援軍邀請與其他 AI 戰線共用上限；正在使用的起點與目標都不得重複。
    const busy = new Set([...rivalMissions.values()].flatMap(({ source, target }) => [source, target]));
    const allies = cities.filter((city) => !city.owned && playerAllied(city) &&
      !isJuniorAlliedCity(city) && !busy.has(city.index));
    if (!allies.length) return;
    const first = Math.floor(rand() * allies.length);
    for (let offset = 0; offset < allies.length; offset++) {
      const ally = allies[(first + offset) % allies.length];
      const island = cityIsland(ally);
      if (!island) continue;
      // 此類自發邀請沿陸路出兵；跨海支援交由已有泊位與登船流程的運輸任務。
      const attackers = rivalGuards(ally.index).filter((unit) => {
        const spec = specs[unit.type];
        return unit.ammo >= 1 && unit.hp > unit.max * 0.35 && spec.damage > 0 &&
          !spec.antiAir && !unit.ferry && !unit.ferryStage && !unit.allianceOrderLocked &&
          (spec.domain === "air" || cityIsland(unit) === island);
      }).slice(0, 3);
      if (!attackers.length) continue;
      let targetIdx = -1, bestD2 = 280 * 280;
      for (const other of cities) {
        if (other === ally || other.owned || busy.has(other.index) || playerAllied(other) ||
            citiesAllied(ally, other) || cityIsland(other) !== island) continue;
        const d2 = (other.x - ally.x) ** 2 + (other.z - ally.z) ** 2;
        if (d2 < bestD2) { bestD2 = d2; targetIdx = other.index; }
      }
      if (targetIdx < 0) continue;
      rivalMissions.set(ally.index, {
        source: ally.index, target: targetIdx, phase: "attack",
        startedAt: time, attritionSpent: 0, deadline: time + 999999,
        playerTarget: false, alliedJoint: true,
      });
      for (const unit of attackers) Object.assign(unit, { mode: "rivalAttack", target: targetIdx });
      showAllyInvite(ally.index, targetIdx);
      save();
      break;
    }
  }
}

function attacksRival(unit, defender) {
  if (unit.mode !== "rivalAttack") return null;
  const mission = activeJointRivalMission(unit);
  if (mission?.phase !== "attack" || mission.target !== unit.target ||
      (mission.playerTarget && !cities[mission.target]?.owned)) return null;
  return (defender.guardCity === unit.target && defender.mode === "guard" ||
    defender.mode === "alliedSupport" && defender.target === unit.target ||
    defender.mode === "guard" && !defender.enemy && defender.guardCity === unit.target) ? mission : null;
}
function rivalEngagementActive(mission, attacker, defender) {
  return !!mission && (activeJointUnitOrder(attacker) === mission || activeJointUnitOrder(defender) === mission ||
    rivalMissions.get(mission.source) === mission);
}
function rivalsInCombat(attacker, target) {
  return attacker.enemy && target.enemy && (attacksRival(attacker, target) ?? attacksRival(target, attacker));
}
const UPRISING_CAPTURE_SECONDS = 30;
let nextInciteCheck = 150;
function triggerCityUprising(index, sponsorCity = null, isDemoteDefiance = false) {
  const city = cities[index];
  if (!city || !city.owned || city.uprising) return;
  if (city.autonomous) {
    replenishAutonomousGarrison(index);
    let slot = 0;
    for (const unit of units) {
      // 港防艦不參與爭奪陸上市中心，守在原港等治理結果。
      if (unit.dead || unit.autonomousHome !== index || unit.type === "recovery" || specs[unit.type].domain === "sea") continue;
      scene.remove(unit.mesh);
      unit.mesh = createMilitaryModel(unit.type, city.x > 130 ? 2 : city.x > 0 ? 3 : 1);
      // Push autonomous rebels out to perimeter (15u) so they cannot 0-second insta-capture the center
      const ang = (slot++ / 4) * Math.PI * 2;
      const rx = city.x + Math.cos(ang) * 15, rz = city.z + Math.sin(ang) * 15;
      if (specs[unit.type].domain === "air" || land(rx, rz)) { unit.x = rx; unit.z = rz; }
      unit.mesh.position.set(unit.x, specs[unit.type].domain === "air" ? 8 : 0.25, unit.z);
      scene.add(unit.mesh);
      Object.assign(unit, { enemy: true, mode: "uprising", target: index, lastCombatAt: time });
    }
  } else {
    for (const [slot, type] of ["infantry", "apc"].entries()) {
      const ang = slot * Math.PI * 0.65 + 0.4;
      const sx = city.x + Math.cos(ang) * 16, sz = city.z + Math.sin(ang) * 16;
      const unit = addUnit(type, true, land(sx, sz) ? sx : city.x + 12, land(sx, sz) ? sz : city.z + (slot ? 4 : -4));
      if (unit) Object.assign(unit, { mode: "uprising", target: index });
    }
  }
  city.uprising = true;
  city.uprisingCapture = 0;
  city.uprisingStartedAt = time;
  operationalFacilityKey = "";
  const cause = isDemoteDefiance ? "因抗拒強制降格而" : (sponsorCity ? `受 ${sponsorCity.name} 策反支援而` : "");
  logBattle(`叛變警報：${city.name}${cause}爆發叛變！你有 ${UPRISING_CAPTURE_SECONDS} 秒防線緩衝時間馳援平亂。`, "warn", city);
  notify(`${city.name}${cause}爆發叛變！保衛市中心（${UPRISING_CAPTURE_SECONDS} 秒緩衝）可阻止城市獨立。`);
}
function updateEnemyInciteUprisings() {
  if (resetting || !allowRaids) return;
  // Track active enemy rebel-support convoys (same-island OR distant cross-sea air/naval/amphibious!)
  for (let i = 0; i < cities.length; i++) {
    const city = cities[i];
    if (!city.inciteMission) continue;
    const m = city.inciteMission;
    const convoy = units.filter((u) => u.enemy && !u.dead && !u.disabled &&
      ((u.mode === "inciteUprising" && u.target === i) || (u.inciteTarget === i && (u.ferryStage || u.mode === "embarking" || u.mode === "aboard"))));
    if (!city.owned || city.uprising) {
      for (const u of convoy) {
        u.inciteTarget = undefined;
        if (u.mode === "inciteUprising") { u.mode = "guard"; u.target = null; }
      }
      city.inciteMission = null;
      continue;
    }
    if (!convoy.length) {
      logBattle(`攔截成功：我軍在途中殲滅 ${cities[m.sponsor]?.name ?? "敵城"} 派往 ${city.name} 的策反支援部隊，化解叛變危機！`, "ally", city);
      city.inciteMission = null;
      continue;
    }
    const arrived = convoy.some((u) => {
      if (u.mode === "embarking" || u.mode === "aboard") return false;
      const hitDist = specs[u.type]?.domain === "sea" ? 26 : 18;
      return Math.hypot(u.x - city.x, u.z - city.z) <= hitDist ||
        (specs[u.type]?.domain === "sea" && city.navalPosition && Math.hypot(u.x - city.navalPosition.x, u.z - city.navalPosition.z) <= 14);
    });
    if (arrived) {
      const sponsor = cities[m.sponsor];
      for (const u of convoy) {
        u.inciteTarget = undefined;
        if (u.mode === "inciteUprising") u.mode = "uprising";
      }
      city.inciteMission = null;
      triggerCityUprising(i, sponsor);
    }
  }
  if (time < nextInciteCheck) return;
  nextInciteCheck = time + 110;
  // Any hostile city anywhere on the map (same island OR distant across the sea!) can sponsor an uprising
  const targets = cities.filter((c) => c.owned && !c.uprising && !c.inciteMission && (c.autonomous || (c.stability ?? 100) < 92));
  if (!targets.length || rand() > 0.48) return;
  const target = targets[Math.floor(rand() * targets.length)];
  const tIsl = cityIsland(target);
  const eligibleSponsors = cities.filter((s) => !s.owned && !playerAllied(s) && s.stock >= 220 &&
    units.some((u) => u.enemy && !u.dead && !u.disabled && u.guardCity === s.index && u.mode === "guard" && !u.resourceTarget && specs[u.type].damage > 0));
  if (!eligibleSponsors.length) return;
  // Shuffle / pick any eligible sponsor (both nearby and distant cross-sea cities!)
  const sponsor = eligibleSponsors[Math.floor(rand() * eligibleSponsors.length)];
  const sameIsland = cityIsland(sponsor) === tIsl;
  const allGuards = units.filter((u) => u.enemy && !u.dead && !u.disabled && u.guardCity === sponsor.index && u.mode === "guard" && !u.resourceTarget && u.ammo >= 1);
  let dispatched = 0;
  if (sameIsland) {
    const squad = allGuards.filter((u) => specs[u.type].damage > 0 && !specs[u.type].antiAir).slice(0, 3);
    if (squad.length < 2) return;
    for (const u of squad) { u.mode = "inciteUprising"; u.target = target.index; }
    dispatched = squad.length;
  } else {
    // Cross-sea / distant sponsor: send air units, naval raiders, and/or amphibious ferry cargo!
    const airNaval = allGuards.filter((u) => specs[u.type].damage > 0 && !specs[u.type].antiAir &&
      (specs[u.type].domain === "air" || (specs[u.type].domain === "sea" && !isFerry(u)))).slice(0, 3);
    for (const u of airNaval) { u.mode = "inciteUprising"; u.target = target.index; dispatched++; }
    const ferryShip = allGuards.find((u) => isFerry(u) && !u.ferryStage);
    const landCargo = ferryShip ? allGuards.filter((u) => specs[u.type].domain === "land" && specs[u.type].damage > 0 && !specs[u.type].antiAir).slice(0, 3) : [];
    if (ferryShip && landCargo.length >= 2) {
      Object.assign(ferryShip, { mode: "ferry", ferryStage: "boarding", ferryDestination: target.index, inciteTarget: target.index });
      for (const lc of landCargo) {
        Object.assign(lc, { mode: "embarking", ferry: ferryShip, inciteTarget: target.index });
        dispatched++;
      }
    }
    if (dispatched < 1) return;
  }
  target.inciteMission = { sponsor: sponsor.index, startedAt: time, crossSea: !sameIsland };
  const routeTxt = sameIsland ? "派遣" : "跨海遠程派遣";
  logBattle(`情報預警：${sponsor.name} 正${routeTxt} ${dispatched} 支策反支援部隊前往 ${target.name} 煽動叛變，可派軍在途中攔截殲滅！`, "warn", target);
  notify(`預警：${sponsor.name} ${routeTxt}策反部隊前往 ${target.name}，請派軍攔截！`);
}
function uprisingUnits(index) {
  return units.filter((unit) => unit.enemy && !unit.dead &&
    unit.mode === "uprising" && unit.target === index);
}
function updateOccupation(dt, hasPower) {
  updateEnemyInciteUprisings();
  for (const [index, city] of cities.entries()) {
    if (city.sharedBy != null && !units.some((unit) => !unit.enemy && !unit.dead && !unit.disabled &&
        unit.allyTroop && unit.jointOccupation && unit.allyHome === city.sharedBy &&
        unit.mode === "guard" && unit.guardCity === index)) {
      city.sharedBy = undefined;
      notify(`${city.name}的盟軍駐防已撤離，城市收入恢復全額。`);
    }
    if (!city.owned) continue;
    if (!Number.isFinite(city.stability)) city.stability = 100;
    if (city.uprising) {
      const rebels = uprisingUnits(index);
      if (!rebels.length) {
        city.uprising = false;
        city.uprisingCapture = 0;
        operationalFacilityKey = "";
        city.stability = city.autonomous ? 100 : 50;
        if (city.demoteDefiance) {
          city.demoteDefiance = false;
          city.elevatedAlly = false;
          logBattle(`抗命平息：我軍成功壓制 ${city.name}，強制降格正式生效（恢復為 0.5 票自治城、稅收 80%）！`, "ally", city);
          notify(`${city.name} 的抗命起義已平息，降格生效。`);
        } else {
          notify(`${city.name}的叛變已平息。`);
        }
      } else {
        const rebelAtCenter = rebels.some((unit) => !unit.disabled && specs[unit.type].domain === "land" &&
          Math.hypot(unit.x - city.x, unit.z - city.z) < 7);
        const playerDefending = units.some((unit) => !unit.enemy && !unit.dead && !unit.disabled &&
          !(unit.autonomousHome === index && specs[unit.type].domain === "sea") &&
          specs[unit.type].damage > 0 && Math.hypot(unit.x - city.x, unit.z - city.z) < 20);
        if (rebelAtCenter && !playerDefending) {
          city.uprisingCapture = Math.min(UPRISING_CAPTURE_SECONDS, (city.uprisingCapture ?? 0) + dt);
        } else if (playerDefending) {
          city.uprisingCapture = Math.max(0, (city.uprisingCapture ?? 0) - dt * 1.5);
        }
        if ((city.uprisingCapture ?? 0) >= UPRISING_CAPTURE_SECONDS) {
          if (city.demoteDefiance) {
            // 抗命起義成功：維持原升格獨立盟城（1票完整），不變成敵城
            city.uprising = false;
            city.uprisingCapture = 0;
            city.demoteDefiance = false;
            city.elevatedAlly = true;
            for (const unit of rebels) {
              scene.remove(unit.mesh);
              unit.enemy = false;
              unit.mesh = createMilitaryModel(unit.type, 0);
              unit.mesh.position.set(unit.x, specs[unit.type].domain === "air" ? 8 : 0.25, unit.z);
              scene.add(unit.mesh);
              Object.assign(unit, { mode: "guard", guardCity: index, autonomousHome: index, target: null });
            }
            activateAffiliateCity(city);
            logBattle(`抗命成功：${city.name} 守住防線超過 ${UPRISING_CAPTURE_SECONDS} 秒，迫使宗主承認其「升格獨立盟城（1 票）」地位！`, "warn", city);
            notify(`${city.name} 抗命成功，維持 1 票升格獨立盟城地位！`);
            continue;
          }
          city.owned = false;
          operationalFacilityKey = "";
          city.abandoned = false;
          city.outpost = false;
          const wasAutonomous = city.autonomous;
          city.autonomous = false;
          city.uprising = false;
          city.uprisingCapture = 0;
          city.scouted = false;
          city.requiresRescout = true;
          city.defMesh.visible = false;
          city.stability = undefined;
          city.hp = city.max;
          city.flag.material = mat("#b96855");
          won = false;
          for (const unit of rebels) {
            unit.mode = unit.disabled ? "disabled" : "guard";
            unit.target = null;
            unit.guardCity = index;
            unit.autonomousHome = undefined;
          }
          if (wasAutonomous) restoreIndependentHarborFleet(city);
          else seedCityReserve(index);
          logBattle(`城市淪陷：${city.name} 超過 ${UPRISING_CAPTURE_SECONDS} 秒未能平亂，叛軍奪下市中心宣布獨立！`, "warn", city);
          notify(`${city.name}的叛軍奪下市中心，城市重新獨立。`);
        }
      }
      continue;
    }
    const served = hasPower && buildings.some((building) => building.hp > 0 &&
      (building.type === "supply" || building.type === "camp") &&
      Math.hypot(building.x - city.x, building.z - city.z) < 30);
    const civics = city.civicBuildings ?? [];
    const hasHospital = civics.includes("hospital");
    const hasDepot = civics.includes("depot");
    if (hasPower && !city.abandoned) {
      if (civics.includes("tradehub")) money += 4.5 * dt;
      if (civics.includes("techlab")) money += 2.5 * dt;
      if (hasDepot) supplyStock = Math.min(3000, supplyStock + 2.5 * dt);
      if (hasHospital && time >= (city._nextHospitalHeal ?? 0)) {
        city._nextHospitalHeal = time + 0.25;
        const patients = queryCombatGrid(friendlyGrid, city.x, city.z, 34);
        for (let pi = 0; pi < patients.length; pi++) {
          const p = patients[pi];
          if (!p.dead && !p.disabled && p.hp < p.max) p.hp = Math.min(p.max, p.hp + 2.0);
        }
      }
    }
    // Autonomous cities have NO passive stability decay (can only rebel if externally incited!)
    if (city.autonomous) {
      city.stability = 100;
      continue;
    }
    const baseDecay = city.abandoned ? -0.12 : -0.065;
    const tierBonus = (city.fortressTier ?? 1) >= 3 ? 0.065 : (city.fortressTier ?? 1) === 2 ? 0.035 : 0;
    // 穩定度保留每一步的小數變化，只在介面取整，避免 30 FPS 下流失永遠為零。
    city.stability = clamp(city.stability + ((served ? 0.35 : baseDecay) + (city.outpost ? 0.045 : 0) +
      tierBonus + (hasHospital ? 0.04 : 0) + (hasDepot ? 0.03 : 0)) * dt, 0, 100);
    if (city.stability > 0) continue;
    triggerCityUprising(index, null);
  }
}
function isFerry(unit) {
  return isFerryType(unit.type);
}
function isCarrierIdleAndSafe(carrier) {
  if (!carrier || carrier.type !== "carrier" || carrier.dead || carrier.disabled || carrier.mode !== "idle" || carrier.target) return false;
  if (time - (carrier.lastCombatAt ?? -Infinity) < 8) return false;
  for (let i = 0; i < units.length; i++) {
    const e = units[i];
    if (e.enemy === carrier.enemy || e.dead || e.disabled) continue;
    if (Math.hypot(e.x - carrier.x, e.z - carrier.z) < 120) return false;
  }
  return true;
}
function ferryCapacity(ship) {
  return ship.type === "troopship" || ship.type === "carrier" ? 8 : ship.type === "supplyship" ? 4 : 3;
}
function ferryCargo(sourceIsland, options = null) {
  const allowed = options?.units ? new Set(options.units) : null;
  return units.filter((unit) => readyToFight(unit) && !unit.ferry && !unit.ferryStage &&
    (allowed ? allowed.has(unit) : !unit.allianceOrderLocked) && unit.mode === "idle" && unit.guardCity == null &&
    specs[unit.type].domain === "land" && !specs[unit.type].antiAir && cityIsland(unit) === sourceIsland);
}
function ferryStagingOptions(destination, minimum = 3, options = null) {
  const destinationIsland = cityIsland(destination);
  const baseIsland = cityIsland(base);
  const cargoByIsland = new Map();
  return [
    { anchor: base, cityIndex: null, label: "主基地", dock: ferryDock },
    ...cities.filter((city) => city.owned && !city.uprising && !city.abandoned && city.landingPosition &&
      cityIsland(city) !== baseIsland)
      .map((city) => ({ anchor: city, cityIndex: city.index, label: city.outpost ? `${city.name}據點` : city.name,
        dock: city.landingPosition })),
  ].flatMap((item) => {
    const launchIsland = cityIsland(item.anchor);
    if (!launchIsland || launchIsland === destinationIsland) return [];
    if (!cargoByIsland.has(launchIsland)) cargoByIsland.set(launchIsland, ferryCargo(launchIsland, options));
    const cargo = cargoByIsland.get(launchIsland);
    return cargo.length >= minimum ? [{ ...item, cargo }] : [];
  }).sort((a, b) => Math.hypot(a.dock.x - destination.landingPosition.x, a.dock.z - destination.landingPosition.z) -
    Math.hypot(b.dock.x - destination.landingPosition.x, b.dock.z - destination.landingPosition.z));
}
function sendFerry(index, automatic = false, limit = 6, toIsland = false, forDefense = false, options = null) {
  const destination = toIsland ? resourceIslands[index] : cities[index];
  if (!destination?.landingPosition || (forDefense ? toIsland || !playerAllied(destination) :
      !toIsland && playerAllied(destination))) return false;
  if (campaignDefeated()) return showDefeat();
  const minimum = toIsland || forDefense || options ? 1 : 3;
  const ships = units.filter((unit) => !unit.enemy && !unit.dead && !unit.disabled && !unit.allyTroop &&
    !unit.allianceOrderLocked && !unit.ferryStage && !unit.rescueBerthExit && isFerry(unit) && unit.mode === "idle" &&
    (unit.type !== "carrier" || isCarrierIdleAndSafe(unit)) && (!options?.ship || unit === options.ship));
  const priority = limit >= 4 ? ["troopship","landing","supplyship","carrier"] : ["landing","troopship","supplyship","carrier"];
  ships.sort((a,b) => priority.indexOf(a.type) - priority.indexOf(b.type));
  if (!ships.length) return automatic ? false : notify("需要待命的運輸艦；安全且閒置的航母也能支援。");
  const stagingOptions = ferryStagingOptions(destination, minimum, options);
  if (!stagingOptions.length) return automatic ? false : notify(`需要其他陸地的可用部隊：至少 ${minimum} 支待命陸軍。`);
  // 先驗證兩段航線。不接受只有泊位座標、卻沒有連通水路的命令。
  let ship, staging;
  for (const candidate of stagingOptions) {
    if (!navalRoute(candidate.dock, destination.landingPosition).length) continue;
    ship = ships.find((unit) => ferryCapacity(unit) >= minimum &&
      (Math.hypot(unit.x - candidate.dock.x, unit.z - candidate.dock.z) < 1.5 ||
        navalRoute(unit, candidate.dock).length > 0));
    if (ship) { staging = candidate; break; }
  }
  if (!staging || !ship) return automatic ? false : notify(`${destination.name}：目前沒有連通的運輸航線。`, "warn", destination);
  const cargo = staging.cargo.slice(0, Math.min(limit, ferryCapacity(ship)));
  if (cargo.length < minimum) return false;
  for (let ei = 0; !options && !toIsland && !forDefense && ei < units.length; ei++) {
    const escort = units[ei];
    if (escort === ship || escort.enemy || escort.dead || escort.disabled || escort.allianceOrderLocked ||
        escort.ferryStage || escort.mode !== "idle") continue;
    if (["cruiser", "destroyer", "ship", "carrier", "submarine", "dieselsub", "midgetsub", "ssbn", "supplyship"].includes(escort.type)) {
      escort.mode = "attack";
      escort.target = index;
    }
  }
  playerVoyageReports.delete(ferryMissionKey(index, toIsland));
  Object.assign(ship, { ferryStage: "boarding", ferrySupport: forDefense || undefined,
    ferryDestination: toIsland ? undefined : index, ferryIsland: toIsland ? index : undefined,
    ferryOriginCity: staging.cityIndex, ferryJointOrderId: options?.jointOrderId ?? options?.allianceId,
    ferryManifestSize: cargo.length, ferryLeftAshore: undefined, ferryVoyageReport: null, ferryProgress: null, mode: "ferry" });
  for (const unit of cargo) Object.assign(unit, { mode: "embarking", ferry: ship, resourceTarget: null });
  notify(`${destination.name}：${cargo.length} 支陸軍自${staging.label}準備登上${specs[ship.type].name}。`, "info", destination);
  save();
  return forDefense || options ? cargo.length : true;
}
function prepareFacility(type, anchor = base) {
  if (findOperationalFacility(type, anchor)) return "";
  const spot = freeSpot(type, anchor);
  if (!spot || buildings.length >= 120) return `等待${buildSpecs[type].name}建造空間`;
  const cost = buildSpecs[type].cost;
  if (money < cost) return `籌措${buildSpecs[type].name}資金 $${cost}`;
  money -= cost;
  addBuilding(type, spot.x, spot.z);
  renderCards();
  return "";
}
function preparePower(anchor = base) {
  const { available, used } = powerBalance();
  if (available >= used) return "";
  const spot = freeSpot("power", anchor);
  if (!spot || buildings.length >= 120) return "等待發電站建造空間";
  const cost = buildSpecs.power.cost;
  if (money < cost) return `籌措發電站資金 $${cost}`;
  money -= cost;
  addBuilding("power", spot.x, spot.z);
  renderCards();
  return powered() ? "" : "正在增建發電站";
}
function recruitAutomatically() {
  const anchor = cities[selected]?.owned ? cities[selected] : base;
  if (!hasRecruitmentCamp()) {
    quickBuild("camp");
    if (!hasRecruitmentCamp()) return "等待可用訓練營";
  }
  const status = preparePower(anchor);
  if (status) return status;
  if (recruitTimer > 0) return `招募預備役 · 剩 ${Math.ceil(recruitTimer)} 秒`;
  if (money < 120) return "籌措招募資金 $120";
  startRecruitment();
  return "招募預備役 · 剩 18 秒";
}
function trainAutomatically(type, anchor = base) {
  const powerStatus = preparePower(anchor);
  if (powerStatus) return powerStatus;
  const queued = training.find(canTrain);
  if (queued) return `訓練${specs[queued.type].name} · 剩 ${Math.ceil(queued.remaining / trainingRate(queued))} 秒`;
  const spec = specs[type];
  const facility = type === "infantry" ? "hq" : spec.need;
  if (isCombatRosterType(type) && friendlyCount() + combatTrainingCount() >= armyLimit())
    return "等待作戰部隊返回或可用兵力名額";
  const status = (facility === "hq" || findOperationalFacility(facility, anchor)
    ? "" : prepareFacility(facility, anchor)) || preparePower(anchor);
  if (status) return status;
  if (!recruits) return recruitAutomatically();
  if (money < spec.cost) return `籌措${spec.name}訓練資金 $${spec.cost}`;
  money -= spec.cost;
  recruits--;
  const productionFacility = facility === "hq" ? null : findOperationalFacility(facility, anchor, true);
  training.push({ type, remaining: 12, facility,
    facilityCity: Number.isInteger(productionFacility?.cityIndex) ? productionFacility.cityIndex : undefined });
  return `正在訓練${spec.name}${Number.isInteger(productionFacility?.cityIndex) ? `（${cities[productionFacility.cityIndex].name}設施加速）` : ""}`;
}
function updateAttackOrders(preparationAllowed = !paused) {
  for (const [target, request] of attackOrders) {
    const city = cities[target];
    if (city.owned || playerAllied(city)) {
      attackOrders.delete(target);
      continue;
    }
    const localLand = frontDispatchReadiness(city, "attack", true).available
      .some((u) => specs[u.type].domain === "land") || units.some((u) =>
        u.mode === "guard" && u.guardCity != null && cities[u.guardCity]?.owned &&
        readyToFight(u) && !u.allianceOrderLocked && canReachCityForOrder(u, city, true));
    const overseas = !localLand && cityIsland(city) !== cityIsland(base);
    const ferryEnRoute = units.some((unit) => !unit.enemy && !unit.dead && !unit.disabled &&
      isFerry(unit) && !unit.ferrySupport && unit.ferryDestination === target &&
      ["boarding", "outbound", "crossing", "arrival"].includes(unit.ferryStage));
    if (request.voyageFailed) continue;
    const readyAtFront = units.filter((unit) => readyToFight(unit) && unit.target === target &&
      ["attack", "suppress"].includes(unit.mode)).length;
    if (ferryEnRoute || (!request.expedite && readyAtFront >= 3)) {
      request.needsSupport = false;
      request.status = ferryEnRoute ? "海運部隊前往目的地" : "";
      continue;
    }
    if ((!localLand && sendFerry(target, true, request.limit)) ||
        order("attack", target, request.limit, true)) {
      request.expedite = false;
      request.needsSupport = false;
      request.status = "";
      continue;
    }
    if (!preparationAllowed) {
      request.status = `${frontDispatchReadiness(city, "attack", true).label} · 已接受命令，恢復遊戲後繼續整備`;
      continue;
    }
    const transportNeeded = overseas && !units.some((unit) =>
      !unit.enemy && !unit.dead && !unit.disabled && isFerry(unit) && unit.mode === "idle");
    const hasFactory = hasOperationalFacility("factory");
    const frontHasCmd = units.some((u) => !u.enemy && !u.dead && !u.disabled && u.type === "infantry" && u.target === target && ["attack", "suppress"].includes(u.mode));
    const totalCmd = units.filter((u) => !u.enemy && !u.dead && u.type === "infantry").length + training.filter((t) => t.type === "infantry").length;
    const needCmdForFront = !frontHasCmd && totalCmd < desiredCommandSquads() && hasOperationalFacility("camp");
    const type = transportNeeded ? (request.limit >= 6 ? "troopship" : "landing")
      : needCmdForFront ? "infantry"
      : hasFactory ? (city.advancedDefense && money >= 380 ? "heavy" : "tank") : "infantry";
    request.needsSupport = true;
    const stagingOutpost = overseas ? cities
      .filter((c) => c.owned && !c.uprising && !c.abandoned && c.outpost &&
        c.facilities.some((f) => (f.type === "factory" || f.type === "camp") && f.hp > 0))
      .sort((a, b) => Math.hypot(a.x - city.x, a.z - city.z) - Math.hypot(b.x - city.x, b.z - city.z))[0] : null;
    const productionCity = overseas ? (stagingOutpost ?? base) : cities.find((candidate) => candidate.owned &&
      cityIsland(candidate) === cityIsland(city)) ?? base;
    const preparation = trainAutomatically(type, productionCity);
    request.status = `${frontDispatchReadiness(city, "attack", true).label} · ${preparation}`;
  }
}
let musterProgress = "";
function recoveryStagingArea() {
  for (const unit of units) {
    if (unit.enemy || unit.dead || !unit.disabled || unit.beingTowed ||
        specs[unit.type].domain !== "land" || unit.type === "recovery") continue;
    const island = cityIsland(unit);
    if (!island) continue;
    const rescueVehicle = units.some((vehicle) => vehicle.type === "recovery" && !vehicle.enemy &&
      !vehicle.dead && !vehicle.disabled && !vehicle.tow && !vehicle.recoveryTransport &&
      recoveryRouteAvailable(vehicle, unit));
    if (rescueVehicle) continue;
    const staging = island === cityIsland(base) ? base :
      cities.find((city) => city.owned && !city.uprising && !city.abandoned && cityIsland(city) === island);
    if (staging) return staging;
    if (units.some((vehicle) => isFerry(vehicle) && !vehicle.enemy && !vehicle.dead &&
        !vehicle.disabled && vehicle.ferryStage && vehicle.ferryDestination != null &&
        cityIsland(cities[vehicle.ferryDestination]) === island))
      return { ...unit, x: unit.x, z: unit.z, remoteRescueSite: true };
  }
  return null;
}
function playerRecoveryDepartures(truck) {
  const isle = cityIsland(truck);
  if (!isle) return [];
  const options = isle === cityIsland(base) ? [{ dock:ferryDock, cityIndex:undefined }] : [];
  for (const city of cities) {
    if (!city.owned || city.uprising || city.abandoned || cityIsland(city) !== isle || !city.landingPosition?.inland) continue;
    options.push({ dock:city.landingPosition, cityIndex:city.index });
  }
  return options.sort((a,b) =>
    Math.hypot(truck.x - a.dock.inland.x, truck.z - a.dock.inland.z) -
    Math.hypot(truck.x - b.dock.inland.x, truck.z - b.dock.inland.z));
}
function recoveryBerths(victim, island) {
  const resourceIndex = resourceIslands.indexOf(island);
  const choices = cities.filter((city) => city.landingPosition?.inland && cityIsland(city) === island)
    .map((city) => ({ site: city, cityIndex: city.index }));
  if (resourceIndex >= 0 && island.landingPosition?.inland)
    choices.push({ site: island, resourceIndex });
  const distance = ({ site }) => Math.hypot(site.landingPosition.inland.x - victim.x, site.landingPosition.inland.z - victim.z);
  return choices.sort((a, b) => distance(a) - distance(b));
}
const recoverySeaConnections = new WeakMap();
function connectedRecoveryBerths(from, to) {
  let links = recoverySeaConnections.get(from);
  if (!links) recoverySeaConnections.set(from, links = new WeakMap());
  if (!links.has(to)) links.set(to, navalRoute(from, to).length > 0 && navalRoute(to, from).length > 0);
  return links.get(to);
}
function dispatchCarrierRecovery(enemy) {
  const trucks = units.filter((unit) => unit.type === "recovery" && unit.enemy === enemy &&
    !unit.dead && !unit.disabled && !recoveryCrewOnHold(unit) && !unit.tow && !unit.recoveryTransport && !unit.ferry && !unit.ferryStage);
  if (enemy && !trucks.length) return false;
  const order = { troopship:0, landing:1, supplyship:2, carrier:3 };
  const ships = units.filter((vessel) => isFerry(vessel) && vessel.enemy === enemy &&
    !vessel.dead && !vessel.disabled && !vessel.ferryStage && !vessel.rescueBerthExit && !vessel.allianceOrderLocked &&
    (enemy ? vessel.mode === "guard" : vessel.mode === "idle" &&
      (vessel.type !== "carrier" || isCarrierIdleAndSafe(vessel))));
  for (const victim of units) {
    if (victim.dead || !victim.disabled || victim.beingTowed || victim.ferry ||
        victim.recoveryTransport || specs[victim.type]?.domain !== "land") continue;
    if (!enemy && !victim.enemy) victim.recoveryWaitReason = null;
    if (victim.enemy !== enemy && !activePlayerAlly(cities[victim.guardCity]) && !enemy) continue;
    const island = cityIsland(victim);
    if (!island ||
        trucks.some((truck) => recoveryRouteAvailable(truck, victim) &&
          (!enemy || enemyRepairFacility(truck)))) continue;
    const destinations = recoveryBerths(victim, island);
    let departureFound = false, shipFound = false;
    for (const truck of trucks) {
      if (cityIsland(truck) === island || recoveryPairDeferred(truck, victim) || !canRecoverUnit(truck, victim)) continue;
      const source = enemy ? cities[truck.guardCity] : null;
      if (enemy && !enemyRepairFacility(truck)) continue;
      const departures = enemy ? source?.landingPosition?.inland ? [{ dock: source.landingPosition }] : []
        : playerRecoveryDepartures(truck);
      for (const departure of departures) {
        if (cityIsland(truck) !== cityIsland(departure.dock.inland)) continue;
        departureFound = true;
        const available = ships.filter((vessel) => !enemy || vessel.guardCity === truck.guardCity);
        if (!available.length) continue;
        shipFound = true;
        for (const destination of destinations) {
          if (!connectedRecoveryBerths(departure.dock, destination.site.landingPosition)) continue;
          const ranked = [...available].sort((a,b) => order[a.type] - order[b.type] ||
            Math.hypot(a.x-departure.dock.x,a.z-departure.dock.z) - Math.hypot(b.x-departure.dock.x,b.z-departure.dock.z));
          const ship = ranked.find((vessel) => navalRoute(vessel, departure.dock).length > 0);
          if (!ship) continue;
          const allies = enemy && Number.isInteger(source?.allianceId) ? cities.filter(c =>
            citiesAllied(source,c) && c.landingPosition?.inland).map(c => [c.index,c.nation]) : [];
          Object.assign(ship, { mode: "ferry", ferryStage: "rescueDeparture", ferryDestination: destination.cityIndex,
            ferryIsland: destination.resourceIndex, ferryOriginCity: departure.cityIndex,
            recoveryMission: true, rescueTruck: truck, rescueVictim: victim,
            rescueRefuge: allies.length ? { alliance:source.allianceId, waiting:false, victimFollows:false, ports:allies } : undefined });
          Object.assign(truck, { recoveryTransport: true,
            rescuePickup: destination.site.landingPosition.inland, ferry: ship, mode: "embarking" });
          victim.recoveryTransport = true;
          victim.recoveryWaitReason = null;
          if (!enemy) logBattle(`裝甲救援拖車將從${cities[departure.cityIndex]?.name ?? "總部港口"}搭船出發，前往${destination.site.name}接運失能部隊。`, "ally", destination.site);
          return true;
        }
      }
    }
    if (!enemy && !victim.enemy) victim.recoveryWaitReason = !destinations.length ? "事故地沒有可用登陸點" :
      !departureFound ? "等待有出發港的救援車" : !shipFound ? "等待可用運輸艦" : "沒有連通的救援航線";
  }
  return false;
}
function updateMuster() {
  if (recruits < reserveLimit) recruitAutomatically();
  const rescueSite = recoveryStagingArea();
  if (rescueSite) {
    const trainingSite = cityIsland(rescueSite) === cityIsland(base) || rescueSite.remoteRescueSite
      ? base : rescueSite;
    musterProgress = trainAutomatically("recovery", trainingSite);
    return;
  }
  if ([...attackOrders.values()].some((order) => order.needsSupport)) return;
  const counts = {};
  for (const unit of units) if (!unit.enemy && !unit.dead) counts[unit.type] = (counts[unit.type] ?? 0) + 1;
  const hasFactory = hasOperationalFacility("factory");
  const cmdTarget = desiredCommandSquads();
  const cmdCount = (counts.infantry ?? 0) + training.filter((t) => t.type === "infantry").length;
  if (cmdCount < cmdTarget && hasOperationalFacility("camp")) {
    musterProgress = friendlyCount() >= armyLimit() ? "陸海空兵力已滿編" : trainAutomatically("infantry");
    return;
  }
  const eligibleTypes = Object.keys(musterMix).filter((type) => !(type === "infantry" && hasFactory && cmdCount >= cmdTarget));
  const selectedType = (eligibleTypes.length ? eligibleTypes : Object.keys(musterMix)).reduce((best, type) =>
    (counts[type] ?? 0) / musterMix[type] < (counts[best] ?? 0) / musterMix[best] ? type : best);
  musterProgress = friendlyCount() >= armyLimit() ? "陸海空兵力已滿編" : trainAutomatically(selectedType);
}
function dispatchArmyEvacuations() {
  const requests = new Map();
  for (const unit of units) {
    if (unit.enemy || unit.dead || unit.disabled || unit.ferry || unit.allianceOrderLocked || unit.mode !== "retreat" ||
        specs[unit.type].domain !== "land" || retreatDestination(unit)) continue;
    const island = cityIsland(unit);
    if (!island) continue;
    if (!requests.has(island)) requests.set(island, []);
    requests.get(island).push(unit);
  }
  if (!requests.size) return;
  const ferries = units.filter((ship) => !ship.enemy && !ship.dead && !ship.disabled && !ship.ferryStage &&
    !ship.allianceOrderLocked && !ship.allyTroop && isFerry(ship) &&
    // 全軍撤退也會通知空的運輸艦；撤回中的空艦可接人，不必先繞回基地一次。
    (ship.mode === "idle" || ship.mode === "retreat" && ship.type !== "carrier"));
  for (const [island, army] of requests) {
    if (units.some((ship) => !ship.enemy && !ship.dead && !ship.disabled && ship.ferryStage === "pickup" &&
        (resourceIslands[ship.ferryIsland] ?? cityIsland(cities[ship.ferryDestination])) === island)) continue;
    const resourceIndex = resourceIslands.indexOf(island);
    const city = resourceIndex >= 0 ? island : cities.find((candidate) =>
      cityIsland(candidate) === island && candidate.landingPosition);
    if (!city?.landingPosition) continue;
    const ship = ferries.find((unit) => unit.type === "troopship")
      ?? ferries.find((unit) => unit.type === "landing")
      ?? ferries.find((unit) => unit.type === "supplyship")
      ?? ferries.find((unit) => unit.type === "carrier" && isCarrierIdleAndSafe(unit));
    if (!ship) break;
    ferries.splice(ferries.indexOf(ship), 1);
    const cargo = army.slice(0, ferryCapacity(ship));
    Object.assign(ship, { mode: "ferry", ferryStage: "pickup", ferryManifestSize: cargo.length, ferryLeftAshore: undefined,
      ferryVoyageReport: null, ferryProgress: null,
      ferryDestination: resourceIndex < 0 ? city.index : undefined,
      ferryIsland: resourceIndex >= 0 ? resourceIndex : undefined });
    for (const unit of cargo) Object.assign(unit, { mode: "embarking", ferry: ship });
    notify(`運輸艦已前往 ${city.name} 接回 ${cargo.length} 支陸軍。`);
    save();
  }
}
function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
function turnToward(current, target, maxStep) {
  const diff = wrapAngle(target - current);
  if (Math.abs(diff) <= maxStep) return { angle: target, diff, delta: diff };
  const step = Math.sign(diff) * maxStep;
  return { angle: wrapAngle(current + step), diff, delta: step };
}
const STEER_OFFSETS = [0, 0.56, -0.56, 1.12, -1.12, 1.68, -1.68, 2.3, -2.3];
function buildCityBeautification(c) {
  if (!c || !c.mesh) return;
  if (c.beautificationGroup) c.mesh.remove(c.beautificationGroup);
  const bg = new THREE.Group();
  const isTundra = c.z < -340;
  const isDesert = c.x < -420 && !isTundra;
  const leafCol = isTundra ? "#355e59" : isDesert ? "#6e7d47" : "#2f6b43";
  const stoneCol = isTundra ? "#94a3b8" : isDesert ? "#c7a983" : "#9ca398";

  // 中央市民廣場石台與景觀噴泉／紀念方尖碑
  box(bg, 0, 0.16, 0, 5.2, 0.24, 5.2, stoneCol);
  if (c.index % 2 === 0) {
    // 藍色水池噴泉
    box(bg, 0, 0.34, 0, 3.2, 0.24, 3.2, "#cbd5e1", cylgeo);
    box(bg, 0, 0.44, 0, 2.5, 0.14, 2.5, "#38bdf8", cylgeo);
    box(bg, 0, 0.95, 0, 0.55, 1.0, 0.55, "#e2e8f0", cylgeo);
    box(bg, 0, 1.55, 0, 0.85, 0.3, 0.85, "#7dd3fc", conegeo);
  } else {
    // 城市方尖碑紀念塔
    box(bg, 0, 0.5, 0, 1.6, 0.55, 1.6, "#64748b");
    box(bg, 0, 1.85, 0, 0.85, 2.3, 0.85, "#cbd5e1");
    box(bg, 0, 3.25, 0, 0.85, 0.65, 0.85, "#facc15", conegeo);
  }

  // 環城綠化行道樹與暖光路燈（依生物群系自動配色）
  const r = Math.max(c.districtHalfWidth ?? 11, c.districtHalfDepth ?? 11) + 0.8;
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.25;
    const tx = Math.cos(a) * r;
    const tz = Math.sin(a) * r;
    box(bg, tx, 0.45, tz, 0.22, 0.9, 0.22, "#5c4838");
    box(bg, tx, 1.25, tz, 1.05, 1.35, 1.05, leafCol, conegeo);
    if (k % 2 === 0) {
      const lx = Math.cos(a + 0.35) * (r - 1.2);
      const lz = Math.sin(a + 0.35) * (r - 1.2);
      box(bg, lx, 0.95, lz, 0.12, 1.9, 0.12, "#334155");
      box(bg, lx, 1.95, lz, 0.28, 0.24, 0.28, "#fef08a");
    }
  }
  c.beautificationGroup = bg;
  c.mesh.add(bg);
}

function syncCityUpgradeVisuals(c) {
  if (!c || !c.mesh) return;
  const tier = c.fortressTier ?? 1;
  if (c.tierLandmarkGroup && c.tierLandmarkGroup.userData.tier === tier) return;
  if (c.tierLandmarkGroup) {
    c.mesh.remove(c.tierLandmarkGroup);
    c.tierLandmarkGroup = null;
  }
  if (tier < 2) return;
  const lg = new THREE.Group();
  lg.userData.tier = tier;
  // Lv.2 區域重鎮：雙座通訊雷達塔＋金頂市政廳塔尖
  for (const sx of [-4.4, 4.4]) {
    box(lg, sx, 2.2, -3.6, 0.9, 4.4, 0.9, "#475569");
    box(lg, sx, 4.6, -3.6, 1.4, 0.35, 1.4, "#94a3b8");
    box(lg, sx, 5.1, -3.6, 0.25, 0.9, 0.25, "#38bdf8");
  }
  box(lg, 0, 3.8, -1.8, 2.0, 2.4, 2.0, "#64748b");
  box(lg, 0, 5.4, -1.8, 2.3, 0.9, 2.3, "#eab308", conegeo);

  // Lv.3 要塞都城：宏偉指揮主塔＋雙座防空碉堡＋金色光標
  if (tier >= 3) {
    box(lg, 0, 5.6, 1.8, 2.8, 5.2, 2.8, "#334155");
    box(lg, 0, 8.6, 1.8, 3.2, 0.55, 3.2, "#facc15");
    box(lg, 0, 9.6, 1.8, 0.4, 1.8, 0.4, "#fef08a");
    for (const bx of [-5.8, 5.8]) {
      box(lg, bx, 1.3, 4.2, 2.2, 2.4, 2.2, "#475569", cylgeo);
      box(lg, bx, 2.75, 4.2, 1.3, 0.65, 1.3, "#94a3b8", cylgeo);
    }
  }
  c.tierLandmarkGroup = lg;
  c.mesh.add(lg);
}

let worldFacilities = [];
const facilitySpatialGrid = new Map();
const facilityBucketPool = [];
const facilityGridCell = 32;
const facilityBlockRadiusSquared = 13.5;
function rebuildFacilitySpatialGrid(list) {
  for (const bucket of facilitySpatialGrid.values()) {
    bucket.length = 0;
    facilityBucketPool.push(bucket);
  }
  facilitySpatialGrid.clear();
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    const gx = Math.floor(b.x / facilityGridCell);
    const gz = Math.floor(b.z / facilityGridCell);
    const key = (gx + 512) * 1024 + (gz + 512);
    let bucket = facilitySpatialGrid.get(key);
    if (!bucket) { bucket = facilityBucketPool.pop() ?? []; facilitySpatialGrid.set(key, bucket); }
    bucket.push(b);
  }
}
// 一般攻城只會順手打目前目標城的實體設施；不建立新的戰線、航點或攻城命令。
function citySiegeFacilityOrderValid(unit, city, previousMission) {
  if (!city || cities[unit.target] !== city || city.hp <= 0 || city.abandoned || city.uprising ||
      unit.rally || unit.ferry || unit.ferryStage || isProtectedBySafePassage(unit)) return false;
  if (!unit.enemy) return unit.mode === "attack" && !city.owned && !playerAllied(city);
  const home = cities[unit.guardCity ?? unit.originCity];
  if (!home || home === city || (city.owned ? playerAllied(home) : citiesAllied(home, city))) return false;
  if (unit.mode === "raid") return allowRaids && city.owned;
  if (unit.mode !== "rivalAttack") return false;
  const mission = activeJointRivalMission(unit);
  const joint = activeJointUnitOrder(unit);
  return !!mission && mission.phase === "attack" && mission.target === city.index &&
    (previousMission === undefined || previousMission === mission) &&
    (!mission.playerTarget || city.owned) &&
    (!joint || allianceAttackTargetEligible(unit.allianceOrderId, city.index));
}
function localSiegeFacility(unit, city) {
  if (!citySiegeFacilityOrderValid(unit,city,undefined)) return null;
  const spec = specs[unit.type];
  if (!(spec?.damage > 0) || spec.antiAir) return null;
  if (spec.domain === "land") {
    const island = cityIsland(unit);
    if (!island || island !== cityIsland(city)) return null;
  }
  const range = spec.range;
  const fortRange = range + (spec.domain === "sea" ? 0 : 4);
  if (city.fort > 0 && (city.x - unit.x) ** 2 + (city.z - unit.z) ** 2 < fortRange ** 2) return null;
  const gx0 = Math.floor((unit.x-range) / facilityGridCell), gx1 = Math.floor((unit.x+range) / facilityGridCell);
  const gz0 = Math.floor((unit.z-range) / facilityGridCell), gz1 = Math.floor((unit.z+range) / facilityGridCell);
  let nearest = null, best = range ** 2;
  for (let gx = gx0; gx <= gx1; gx++) {
    const row = (gx + 512) * 1024;
    for (let gz = gz0; gz <= gz1; gz++) {
      const bucket = facilitySpatialGrid.get(row + gz + 512);
      if (!bucket) continue;
      for (const f of bucket) {
        if (f.cityIndex !== city.index || !(f.hp > 0) || !Object.hasOwn(buildSpecs,f.type)) continue;
        const dx = f.x - unit.x, dz = f.z - unit.z, distance = dx * dx + dz * dz;
        if (distance < best) {
          nearest = f;
          best = distance;
        }
      }
    }
  }
  return nearest;
}
function fireAtSiegeFacility(unit, city, facility, spec) {
  const wasOwned = city.owned, alliance = city.allianceId, sovereign = city.sovereignCity;
  const originalMode = unit.mode, originalEnemy = unit.enemy;
  const mission = unit.enemy && unit.mode === "rivalAttack" ? activeJointRivalMission(unit) : undefined;
  const x = facility.x, z = facility.z;
  unit.lastCombatAt = time;
  unit.ammo--;
  projectile(scratchFrom.copy(unit.mesh.position).add(muzzleOffset), _projB.set(x,(facility.mesh.position.y ?? 0)+1,z),
    unit.enemy ? "#ef9372" : "#edf2b0", () => {
      if (city.owned !== wasOwned || city.allianceId !== alliance || city.sovereignCity !== sovereign ||
          unit.mode !== originalMode || unit.enemy !== originalEnemy || facility.cityIndex !== city.index ||
          (facility.x-x) ** 2+(facility.z-z) ** 2 > 0.01 ||
          !citySiegeFacilityOrderValid(unit,city,mission) ||
          !applyFacilityCombatDamage(facility,spec.damage * 0.75)) return;
      city.alliedDefenseDamageUntil = time + 15;
      reactToOwnedCityHit(city, unit);
      if (mission) mission.lastExchange = time;
    });
  unit.cooldown = spec.reload ?? 1.3;
}
function nearestEnemyFacilityTarget(unit, range, raid, defendedCity) {
  const minX = Math.floor((unit.x - range) / facilityGridCell);
  const maxX = Math.floor((unit.x + range) / facilityGridCell);
  const minZ = Math.floor((unit.z - range) / facilityGridCell);
  const maxZ = Math.floor((unit.z + range) / facilityGridCell);
  let nearest = null;
  let nearestDistance = range;
  for (let gx = minX; gx <= maxX; gx++) {
    const rowBase = (gx + 512) * 1024;
    for (let gz = minZ; gz <= maxZ; gz++) {
      const bucket = facilitySpatialGrid.get(rowBase + gz + 512);
      if (!bucket) continue;
      for (const facility of bucket) {
        const city = cities[facility.cityIndex];
        if (facility.hp <= 0 || (facility.cityIndex != null && !city?.owned)) continue;
        const distance = Math.hypot(facility.x - unit.x, facility.z - unit.z);
        if (distance > nearestDistance || distance >= range) continue;
        if (!raid && (!defendedCity || defendedCity.owned ||
            pointOnNeighborSide(defendedCity, city, facility.x, facility.z) ||
            Math.hypot(facility.x - defendedCity.x, facility.z - defendedCity.z) >= 34 ||
            Math.hypot(facility.x - base.x, facility.z - base.z) <= 26 || protectsFacility(facility))) continue;
        // Preserve facility order when the previous stable distance sort would tie.
        if (distance === nearestDistance && worldFacilities.indexOf(facility) >= worldFacilities.indexOf(nearest)) continue;
        nearest = facility;
        nearestDistance = distance;
      }
    }
  }
  return nearest;
}
function isLandPointBlocked(u, x, z, vx, vz) {
  if (!land(x, z)) return true;
  if (cityBuildingAt(x, z, 0.42)) return true;
  // 阻擋半徑小於 4；只搜尋與查詢範圍相交的網格。
  const gx0 = Math.floor((x-4) / facilityGridCell), gx1 = Math.floor((x+4) / facilityGridCell);
  const gz0 = Math.floor((z-4) / facilityGridCell), gz1 = Math.floor((z+4) / facilityGridCell);
  for (let gx = gx0; gx <= gx1; gx++) {
    const rowBase = (gx + 512) * 1024;
    for (let gz = gz0; gz <= gz1; gz++) {
      const bucket = facilitySpatialGrid.get(rowBase + gz + 512);
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const b = bucket[i];
        if (u) {
          const rx = u.x - b.x, rz = u.z - b.z;
          if (rx * rx + rz * rz < 16 && rx * vx + rz * vz >= 0) continue;
        }
        const dx = x - b.x, dz = z - b.z;
        if (dx * dx + dz * dz < facilityBlockRadiusSquared) return true;
      }
    }
  }
  return false;
}
function steerLandUnit(u, vx, vz, step) {
  const probe = Math.max(step, 1.15);
  const nx = u.x + vx * probe, nz = u.z + vz * probe;
  if (!isLandPointBlocked(u, nx, nz, vx, vz)) {
    return { vx, vz, steered: false };
  }
  if (cityBuildingAt(u.x, u.z, 0.22)) {
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2;
      const cx = Math.cos(ang), cz = Math.sin(ang);
      if (land(u.x + cx * 2.2, u.z + cz * 2.2) && !cityBuildingAt(u.x + cx * 2.2, u.z + cz * 2.2, 0.25)) {
        return { vx: cx, vz: cz, steered: true };
      }
    }
  }
  // If directly blocked by a building facade, slide tangentially (+90/-90 deg) first so units clear corners cleanly
  const hitBuilding = land(nx, nz);
  const baseAng = Math.atan2(vz, vx);
  const side = u._steerSide ?? (u._steerSide = (u.offsetX ?? 0) >= 0 ? 1 : -1);
  if (hitBuilding) {
    const tangentOffsets = [Math.PI / 2, -Math.PI / 2, Math.PI * 0.38, -Math.PI * 0.38, Math.PI * 0.65, -Math.PI * 0.65];
    for (let i = 0; i < tangentOffsets.length; i++) {
      const off = tangentOffsets[i] * side;
      const candAng = baseAng + off;
      const cvx = Math.cos(candAng), cvz = Math.sin(candAng);
      if (!isLandPointBlocked(u, u.x + cvx * probe, u.z + cvz * probe, cvx, cvz)) {
        u._steerSide = off >= 0 ? 1 : -1;
        return { vx: cvx, vz: cvz, steered: true };
      }
    }
    return { vx: 0, vz: 0, steered: true };
  }
  // Blocked by water/shoreline: only check narrow forward deflection (do not drift sideways along beaches)
  const waterOffsets = [0.35, -0.35, 0.65, -0.65];
  for (let i = 0; i < waterOffsets.length; i++) {
    const off = waterOffsets[i] * side;
    const candAng = baseAng + off;
    const cvx = Math.cos(candAng), cvz = Math.sin(candAng);
    if (!isLandPointBlocked(u, u.x + cvx * probe, u.z + cvz * probe, cvx, cvz)) {
      u._steerSide = off >= 0 ? 1 : -1;
      return { vx: cvx, vz: cvz, steered: true };
    }
  }
  return { vx: 0, vz: 0, steered: true };
}
function ferryBoardingPoint(ramp) {
  if (!isLandPointBlocked(null, ramp.x, ramp.z, 0, 0)) return ramp;
  const island = cityIsland(ramp);
  for (const radius of [4, 7, 10]) {
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      const x = ramp.x + Math.cos(angle) * radius;
      const z = ramp.z + Math.sin(angle) * radius;
      if (!groundCanMove(ramp, x, z) || !isSolidIslandLand(x, z) || cityIsland({ x, z }) !== island) continue;
      if (!isLandPointBlocked(null, x, z, 0, 0)) return { x, z };
    }
  }
  return ramp;
}
function moveFerryUnit(unit, x, z, dt, routeDestination = null) {
  if (Math.hypot(x - unit.x, z - unit.z) < 1.2) return true;
  if (specs[unit.type].domain === "land") {
    const detour = cityAvoidanceWaypoint(unit, x, z, null, routeDestination);
    if (detour) ({ x, z } = detour);
  }
  const dx = x - unit.x, dz = z - unit.z, d = Math.hypot(dx, dz);
  if (d < 0.05) return false;
  let vx = dx / d, vz = dz / d;
  const step = Math.min(d, specs[unit.type].speed * dt);
  if (specs[unit.type].domain === "land") {
    const res = steerLandUnit(unit, vx, vz, step);
    vx = res.vx; vz = res.vz;
  }
  advanceUnit(unit, vx * step, vz * step);
  if (vx !== 0 || vz !== 0) {
    const desiredYaw = Math.atan2(vx, vz) + Math.PI;
    const turnRate = specs[unit.type].domain === "sea" ? 1.8 : 4.2;
    unit.mesh.rotation.y = turnToward(unit.mesh.rotation.y, desiredYaw, turnRate * dt).angle;
  }
  return false;
}
function ferryMissionKey(index, resource = false) {
  return `${resource ? "island" : "city"}:${index}`;
}
function ferryMissionDestination(ship) {
  return resourceIslands[ship.ferryIsland] ?? cities[ship.ferryDestination];
}
function ordinaryPlayerFerry(ship) {
  return !ship.enemy && !ship.recoveryMission && ship.ferryJointOrderId == null;
}
function recordFerryOutcome(ship, summary, level = "info") {
  const dest = ferryMissionDestination(ship);
  if (!dest || !ordinaryPlayerFerry(ship) || ship.ferryVoyageReport) return;
  ship.ferryVoyageReport = true;
  const onIsland = Number.isInteger(ship.ferryIsland);
  playerVoyageReports.set(ferryMissionKey(onIsland ? ship.ferryIsland : ship.ferryDestination, onIsland), summary);
  logBattle(`${dest.name}：${summary}`, level, dest);
}
function playerVoyageStatus(index, resource = false) {
  let ship = null;
  for (const unit of units) {
    if (unit.dead || !unit.ferryStage || !ordinaryPlayerFerry(unit) ||
        (resource ? unit.ferryIsland : unit.ferryDestination) !== index) continue;
    if (!unit.ferryStage.startsWith("return")) {
      ship = unit;
      break;
    }
    if (!ship && !unit.ferryVoyageReport &&
        (unit.ferryManifestSize || units.some((cargo) => !cargo.dead && cargo.ferry === unit))) ship = unit;
  }
  if (!ship) return playerVoyageReports.get(ferryMissionKey(index, resource)) ?? "";
  let cargoCount = 0, aboard = 0;
  for (const unit of units) {
    if (unit.dead || unit.ferry !== ship) continue;
    cargoCount++;
    if (unit.mode === "aboard") aboard++;
  }
  const stage = ship.ferryStage;
  if (ship.disabled) return `${specs[ship.type].name}失能待救援 · 船上 ${aboard} 支`;
  const phases = { boarding: "集合登船", outbound: "海上航行", crossing: "海上航行",
    arrival: "靠岸卸載", pickup: "接運撤退部隊", returnDock: "返航", returnSea: "返航", returnCoast: "返航" };
  const phase = phases[stage] ?? "執行海運";
  const eta = ship.ferryProgress?.eta;
  const waitingForTroops = ship.ferryProgress?.atBerth && (stage === "boarding" || stage === "pickup") && aboard < cargoCount;
  const left = ship.ferryLeftAshore ?? 0;
  return `${phase} · 已登船 ${aboard}/${ship.ferryManifestSize ?? cargoCount} 支${left ? ` · ${left} 支留在外島` : ""}${waitingForTroops
    ? " · 船已靠岸，等待陸軍抵達登船點"
    : ship.ferryProgress?.blocked ? " · 航線受阻，正在重新尋路"
    : Number.isFinite(eta) ? ` · 本段約 ${Math.ceil(eta)} 秒` : ""}`;
}
function ferryTravelEta(ship, waypoint, destination) {
  if (!waypoint) return null;
  let x = ship.x, z = ship.z, distance = 0;
  const plan = ship.navalRoute;
  const bypass = plan?.patrolBypass;
  const legs = plan?.target === destination
    ? bypass ? [...bypass.route.slice(bypass.step), ...plan.route.slice(bypass.resume)] : plan.route.slice(plan.step)
    : [destination];
  for (const point of legs[0] === waypoint ? legs : [waypoint, ...legs]) {
    distance += Math.hypot(point.x - x, point.z - z);
    x = point.x;
    z = point.z;
  }
  return distance / Math.max(0.1, specs[ship.type].speed * fuelSpeedFactor(ship));
}
function settleRescueVehicleLoss(victim) {
  if (!victim?.dead) return;
  const ship = units.find((unit) => !unit.dead && unit.recoveryMission && unit.rescueVictim === victim);
  if (!ship) return;
  const truck = ship.rescueTruck;
  const truckLost = !!truck && !truck.dead;
  const destination = ferryMissionDestination(ship);
  // 健康船隻不是戰損。兩台車結算完後，撤銷這一趟救援與靠泊任務。
  for (const vehicle of [truck, victim]) {
    if (vehicle?.ferry === ship) vehicle.ferry = null;
  }
  releaseFerry(ship, []);
  ship.navalRoute = null;
  if (truckLost) destroyCombatUnit(truck);
  const result = truckLost ? "傷車與救援車共 2 輛列為戰損" : "傷車列為戰損";
  const location = destination?.name ? `${destination.name}：` : "";
  logBattle(`${location}${result}；救援運輸艦未沉沒，任務已停止。`, "warn", ship);
}
function releaseFerry(ship, cargo) {
  ship.rescueBerthHold = ship.rescueBerthApproach = null;
  ship.rescueRefuge = ship.rescueRefugeRetryAt = undefined;
  const rescueSunk = ship.dead && ship.recoveryMission;
  const count = ship.ferryManifestSize ?? cargo.length;
  const aboard = cargo.filter((unit) => unit.mode === "aboard").length;
  let boardingInland = null;
  if (aboard && ship.ferryStage === "boarding") {
    boardingInland = (cities[ship.enemy ? ship.guardCity : ship.ferryOriginCity]?.landingPosition ?? ferryDock).inland;
  } else if (aboard && !ship.dead && ship.recoveryMission && ship.ferryStage === "rescueBoarding") {
    boardingInland = ferryMissionDestination(ship)?.landingPosition?.inland ?? null;
  }
  const sunk = boardingInland ? 0 : aboard;
  if (rescueSunk) {
    const destination = ferryMissionDestination(ship);
    const passenger = ship.rescueVictim;
    const ashore = passenger && passenger.disabled && !passenger.dead && (passenger.mode !== "aboard" || !!boardingInland);
    const report = ["救援運輸艦沉沒"];
    if (sunk) report.push(`${sunk} 輛隨艦損失`);
    if (ashore) report.push("1 輛失能載具仍在島上，可再派救援");
    if (boardingInland && aboard) report.push(`${aboard} 輛已安全離船`);
    logBattle(`${destination?.name ? `${destination.name}：` : ""}${report.join(" · ")}。`, "warn", ship);
  }
  const left = ship.ferryLeftAshore ?? 0;
  const lost = Math.max(0, count - cargo.length - left) + sunk;
  if (count && !ship.ferryVoyageReport && (ship.dead || !cargo.length) && ordinaryPlayerFerry(ship)) {
    const request = attackOrders.get(ship.ferryDestination);
    if (request) Object.assign(request, { status: "海運中止 · 可重新下令", voyageFailed: true });
  }
  if (count) recordFerryOutcome(ship, ship.dead || !cargo.length
    ? `船運中止 · ${sunk ? `隨艦損失 ${sunk} 支` : lost ? `途中損失 ${lost} 支` : "無部隊可繼續航行"}${cargo.length > aboard ? `、${cargo.length - aboard} 支未登船` : ""}${boardingInland ? `、${aboard} 支已安全離船` : ""}${sunk && lost > sunk ? `、先前損失 ${lost - sunk} 支` : ""}${left ? `、${left} 支未登船，留在外島` : ""}`
    : `船運取消 · ${cargo.length - sunk} 支留在出發地${lost ? `、${lost} 支損失` : ""}`, "warn");
  ship.ferryManifestSize = undefined;
  ship.ferryLeftAshore = undefined;
  ship.ferryProgress = null;
  if (ship.recoveryMission) {
    const truck = ship.rescueTruck;
    const victim = ship.rescueVictim;
    if (truck) {
      releaseTow(truck);
      truck.recoveryTransport = false;
      truck.rescuePickup = null;
    }
    if (victim) victim.recoveryTransport = false;
    ship.recoveryMission = false;
    ship.rescueTruck = ship.rescueVictim = null;
  }
  for (const unit of cargo) {
    if (unit.mode === "aboard") {
      if (boardingInland) {
        unit.x = boardingInland.x;
        unit.z = boardingInland.z;
      } else if (rescueSunk) {
        unit.ferry = null;
        destroyCombatUnit(unit);
      } else unit.dead = true;
    }
    unit.ferry = null;
    unit.mode = unit.disabled ? "disabled" : unit.enemy ? "guard" : ship.ferryStage === "pickup" ? "retreat" : "idle";
  }
  ship.ferryStage = undefined;
  ship.ferryDestination = undefined;
  ship.ferrySupport = undefined;
  ship.ferryJointOrderId = undefined;
  ship.ferryIsland = undefined;
  ship.aiIslandExpedition = undefined;
  ship.ferryOriginCity = undefined;
  if (ship.enemy) ship.raidGroup = undefined;
  ship.mode = ship.enemy ? "guard" : "idle";
}
function recallFerry(ship, reason = "航行條件已變更") {
  if (ordinaryPlayerFerry(ship) && ["boarding", "outbound", "crossing", "arrival"].includes(ship.ferryStage)) {
    const dest = ferryMissionDestination(ship), returning = ship.ferryStage !== "boarding";
    const action = returning ? "已下令返航" : "已停止登船";
    if (dest) {
      const request = attackOrders.get(ship.ferryDestination);
      if (request) Object.assign(request, { status: `${reason} · ${action}`, voyageFailed: true });
      logBattle(`${dest.name}：${reason}，${action}。`, reason === "收到撤退命令" ? "info" : "warn", dest);
    }
    ship.ferryProgress = null;
  }
  if (ship.recoveryMission && ship.ferryStage === "rescueToIsland")
    ship.ferryStage = "rescueReturn";
  else if (ship.recoveryMission && ship.ferryStage !== "rescueReturn")
    releaseFerry(ship, units.filter((unit) => unit.ferry === ship));
  else if (ship.ferryStage === "boarding") releaseFerry(ship, units.filter((unit) => unit.ferry === ship));
  else if (ship.ferryStage === "outbound") ship.ferryStage = "returnDock";
  else if (ship.ferryStage === "crossing") ship.ferryStage = "returnSea";
  else if (ship.ferryStage === "arrival") ship.ferryStage = "returnCoast";
  else if (ship.ferryStage === "pickup") {
    let left = 0;
    for (const unit of units) {
      if (unit.ferry !== ship || unit.mode === "aboard") continue;
      unit.ferry = null;
      unit.mode = unit.disabled ? "disabled" : ship.enemy
        ? (ship.raidGroup == null ? "alliedDefenseHold" : "raidRetreat")
        : "retreat";
      if (!unit.dead) left++;
    }
    if (ordinaryPlayerFerry(ship) && left) {
      ship.ferryManifestSize ??= left + units.filter(u => !u.dead && u.ferry === ship).length;
      ship.ferryLeftAshore = Math.min(ship.ferryManifestSize, (ship.ferryLeftAshore ?? 0) + left);
    }
    ship.ferryStage = "returnDock";
  }
}
function retryRescueRefuge(ship, truck, victim) {
  const waiting = ship.rescueRefuge;
  if (!waiting || time < (ship.rescueRefugeRetryAt ?? 0)) return false;
  // 找港不應每格掃全圖。只核對原本記下的盟港，阻止易主或退出的港口接船。
  ship.rescueRefugeRetryAt = time + 2;
  const candidate = waiting.ports
    .map(([index,nation]) => ({ port:cities[index], nation }))
    .filter(({port,nation}) => port && !port.owned && !port.uprising && !port.abandoned &&
      port.nation === nation && port.allianceId === waiting.alliance && !activePlayerAlly(port) &&
      port.landingPosition?.inland)
    .sort(({port:a},{port:b}) => Math.hypot(a.x-ship.x,a.z-ship.z)-Math.hypot(b.x-ship.x,b.z-ship.z))
    .find(({port}) => navalRoute(ship,port.landingPosition).length)?.port;
  if (!candidate) return false;
  ship.guardCity = truck.guardCity = candidate.index;
  if (waiting.victimFollows && victim) victim.guardCity = candidate.index;
  ship.rescueRefuge = ship.rescueRefugeRetryAt = undefined;
  ship.navalRoute = ship.progressWatch = null;
  return true;
}
function rescueReturnDock(ship) {
  const home = cities[ship.enemy ? ship.guardCity : ship.ferryOriginCity];
  if (ship.enemy) return home && !home.owned && !ship.rescueRefuge?.waiting ? home.landingPosition : null;
  return home?.owned && !home.uprising && !home.abandoned ? home.landingPosition ?? ferryDock : ferryDock;
}
function returningFerryDock(ship) {
  if (ship.recoveryMission) return ship.ferryStage === "rescueReturn" ? rescueReturnDock(ship) : null;
  if (!ship.ferryStage?.startsWith("return")) return null;
  const home = cities[ship.enemy ? ship.guardCity : ship.ferryOriginCity];
  return (ship.enemy || home?.owned && !home.uprising ? home?.landingPosition : null) ?? ferryDock;
}
function nearbyOrdinaryDepartureDock(ship) {
  if (!ordinaryPlayerFerry(ship) || !["outbound", "crossing"].includes(ship.ferryStage)) return null;
  const origin = cities[ship.ferryOriginCity];
  if (origin && (!origin.owned || origin.uprising)) return null;
  const dock = origin?.landingPosition ?? ferryDock;
  // 只鎖真正仍在起航泊位附近的船；重讀存檔也可用船的位置重建。
  return Math.hypot(ship.x - dock.x, ship.z - dock.z) < (ship.disabled ? 7 : 30) ? dock : null;
}
function clearBerthAfterReturn(ship, dock) {
  if (units.some(other => other !== ship && !other.dead && returningFerryDock(other) === dock)) {
    ship.rescueBerthExit = {destination:dock, point:null, retryAt:time};
  }
}
function distinctRescueAnchorage(ship, dock, clearing = false, departure = null) {
  const radius = shipHullRadius(ship.type);
  const dx = ship.x - dock.x, dz = ship.z - dock.z;
  const distance = Math.hypot(dx, dz);
  const seaX = dock.x - (dock.inland?.x ?? dock.x - 1), seaZ = dock.z - (dock.inland?.z ?? dock.z);
  const seaward = Math.hypot(seaX, seaZ) || 1;
  const ux = distance > 1 ? dx / distance : seaX / seaward;
  const uz = distance > 1 ? dz / distance : seaZ / seaward;
  const candidates = [17, 25, 34].flatMap(along =>
    (clearing ? [11, 18, 26] : [12, 19]).flatMap(lateral => [-1, 1].map(side => ({
      x: dock.x + ux * along - uz * lateral * side,
      z: dock.z + uz * along + ux * lateral * side,
    }))));
  if (clearing) {
    // 狹灣港入口不一定與陸端連線同向；外圈依順序檢查其他合法出口。
    const facing = Math.atan2(uz, ux);
    for (const span of [13, 18, 26, 36, 44]) {
      for (let step = 0; step < 24; step++) {
        const angle = facing + (step % 2 ? -1 : 1) * Math.ceil(step / 2) * Math.PI / 12;
        candidates.push({x:dock.x + Math.cos(angle) * span, z:dock.z + Math.sin(angle) * span});
      }
    }
  }
  const occupied = units.filter(other => other !== ship && !other.dead && specs[other.type]?.domain === "sea");
  const tooClose = (p, other, at) => at &&
    Math.hypot(at.x - p.x, at.z - p.z) < radius + shipHullRadius(other.type) + 1;
  const safePath = (p, other) => {
    const vx = p.x - ship.x, vz = p.z - ship.z;
    const squared = vx * vx + vz * vz || 1;
    const ratio = clamp(((other.x - ship.x) * vx + (other.z - ship.z) * vz) / squared, 0, 1);
    const nearest = {x:ship.x + ratio * vx, z:ship.z + ratio * vz};
    return !tooClose(nearest, other, other) || ratio <= 0.01 && !tooClose(p, other, other);
  };
  const reservesBerthLane = (p, other) => {
    if (!clearing || returningFerryDock(other) !== dock || Math.hypot(other.x - dock.x, other.z - dock.z) > 50) return false;
    return [other, other.rescueBerthHold?.point].some(start => {
      if (!start) return false;
      const vx = dock.x - start.x, vz = dock.z - start.z;
      const ratio = clamp(((p.x - start.x) * vx + (p.z - start.z) * vz) / (vx * vx + vz * vz || 1), 0, 1);
      return tooClose(p, other, {x:start.x + ratio * vx, z:start.z + ratio * vz});
    });
  };
  const hullPassage = p => {
    if (!clearing) return true;
    const x = p.x - ship.x, z = p.z - ship.z;
    const steps = Math.max(1, Math.ceil(Math.hypot(x, z) / 0.8));
    for (let i = 1; i <= steps; i++) {
      const px = ship.x + x * i / steps, pz = ship.z + z * i / steps;
      const radiusHere = Math.hypot(px - dock.x, pz - dock.z) < 9 ? 1.35 : radius;
      if (!seaHullClear(px, pz, radiusHere)) return false;
    }
    return true;
  };
  const departureTarget = departure && ferryMissionDestination(departure)?.landingPosition;
  const departureLeg = departureTarget && navalRoute(dock, departureTarget)
    .find(waypoint => Math.hypot(waypoint.x - dock.x, waypoint.z - dock.z) > 2);
  const clearDepartureLane = point => {
    if (!departureLeg) return true;
    const dx = departureLeg.x - dock.x, dz = departureLeg.z - dock.z;
    const length = Math.hypot(dx, dz), margin = radius + shipHullRadius(departure.type) + 1;
    const side = p => ((p.x - dock.x) * dz - (p.z - dock.z) * dx) / length;
    const along = p => ((p.x - dock.x) * dx + (p.z - dock.z) * dz) / length;
    const current = side(ship), goal = side(point);
    if (Math.abs(goal) < margin && along(point) >= -margin && along(point) < Math.min(45, length) + margin)
      return false;
    if (current * goal < 0) {
      const fraction = current / (current - goal);
      const crossing = along(ship) + fraction * (along(point) - along(ship));
      if (crossing >= -margin && crossing < Math.min(45, length) + margin) return false;
    }
    return true;
  };
  return candidates.find(p => clearDepartureLane(p) && seaHullClear(p.x, p.z, radius) &&
    waterRouteClear(ship, p) && (clearing || waterRouteClear(p, dock)) && hullPassage(p) &&
    occupied.every(other => !tooClose(p, other, other) && safePath(p, other) &&
      !tooClose(p, other, other.rescueBerthHold?.point) && !reservesBerthLane(p, other)));
}
function clearRescueBerth(ship, dt) {
  const exit = ship.rescueBerthExit;
  if (!exit) return false;
  if (ship.dead || ship.disabled || ship.ferryStage || ship.rally || ship.target != null ||
      !(ship.enemy ? ship.mode === "guard" : ship.mode === "idle")) {
    ship.rescueBerthExit = null;
    return false;
  }
  if (!exit.point && time >= exit.retryAt) {
    exit.point = distinctRescueAnchorage(ship, exit.destination, true);
    exit.retryAt = time + 2;
  }
  if (exit.point && moveFerryUnit(ship, exit.point.x, exit.point.z, dt)) {
    const home = ship.enemy ? cities[ship.guardCity] : null;
    if (home && !home.owned && home.landingPosition === exit.destination) {
      // 保留原母城與守備身分；改到同港的安全水面，避免巡防立刻回堵泊位。
      ship.guardAnchor = {home, x:exit.point.x, z:exit.point.z,
        navalPost:home.navalPosition ?? home.landingPosition};
    }
    ship.rescueBerthExit = null;
    ship.navalRoute = null;
  }
  return true;
}
function occupyRescueBerth(ship, destination, city, cargo, dt) {
  const inbound = ship.ferryStage === "rescueToIsland";
  const returning = returningFerryDock(ship) === destination;
  const dockDistance = Math.hypot(ship.x - destination.x, ship.z - destination.z);
  const pendingHold = ship.rescueBerthHold?.destination === destination ? ship.rescueBerthHold : null;
  const inBerthQueue = !!pendingHold || dockDistance < 26 || ship.rescueBerthApproach === destination;
  let blocked = false, clearingLock = false, departure = null;
  if (inBerthQueue) {
    for (const other of units) {
      if (other === ship || other.dead) continue;
      if ((!other.disabled || Math.hypot(other.x - destination.x, other.z - destination.z) < 7) &&
          (other.rescueBerthApproach === destination || other.rescueBerthExit?.destination === destination)) {
        blocked = true;
        clearingLock = other.rescueBerthExit?.destination === destination;
        if (ship.ferryStage === "boarding" && other.ferryStage === "boarding" &&
            ordinaryPlayerFerry(ship) && ordinaryPlayerFerry(other)) departure = other;
        break;
      }
      if (nearbyOrdinaryDepartureDock(other) === destination) {
        blocked = true;
        clearingLock = true;
        if (ship.ferryStage === "boarding" && ordinaryPlayerFerry(ship)) departure = other;
        break;
      }
      if (inbound && other.recoveryMission && ferryMissionDestination(other) === city &&
          ["rescueWaiting", "rescueBoarding", "rescueReturn"].includes(other.ferryStage) &&
          Math.hypot(other.x - destination.x, other.z - destination.z) <
            (other.ferryStage === "rescueReturn" ? 28 : 16)) {
        blocked = true;
        break;
      }
      if (returning && !other.ferryStage && isFerry(other) && other.enemy === ship.enemy &&
          !other.disabled && !other.rally && other.target == null &&
          (other.enemy ? other.mode === "guard" : other.mode === "idle") &&
          Math.hypot(other.x - destination.x, other.z - destination.z) < 6) {
        // 卸載後存檔重開，靠泊船可能已是待命；從現場位置重建清泊，不改存檔格式。
        other.rescueBerthExit = {destination, point:null, retryAt:time};
        blocked = clearingLock = true;
        break;
      }
    }
  }
  if (blocked) {
    ship.rescueBerthApproach = null;
    if (!pendingHold || !pendingHold.point && time >= pendingHold.retryAt) {
      ship.rescueBerthHold = {destination, point:distinctRescueAnchorage(ship, destination, false, departure), retryAt:time + 2};
    }
    const hold = ship.rescueBerthHold.point;
    // 前船正在清泊時保留等候位置，但不讓後船橫穿移動中的出港路徑。
    if (hold && !clearingLock && Math.hypot(ship.x - hold.x, ship.z - hold.z) > 1.4) {
      moveFerryUnit(ship, hold.x, hold.z, dt);
    }
    for (const vehicle of cargo) if (vehicle.mode === "aboard") {
      vehicle.x = ship.x;
      vehicle.z = ship.z;
    }
    ship.progressWatch = null;
    return false;
  }
  ship.rescueBerthApproach = inBerthQueue ? destination : null;
  if (pendingHold) ship.navalRoute = null;
  ship.rescueBerthHold = null;
  return true;
}
function updateFerries(dt) {
  for (const ship of units) {
    if (clearRescueBerth(ship, dt)) continue;
    if (!ship.ferryStage) continue;
    if (ship.recoveryMission) {
      const truck = ship.rescueTruck;
      const victim = ship.rescueVictim;
      const cargo = units.filter((unit) => !unit.dead && unit.ferry === ship);
      if (ship.dead) {
        releaseFerry(ship, cargo);
        ship.navalRoute = null;
        continue;
      }
      if (victim?.dead) {
        settleRescueVehicleLoss(victim);
        continue;
      }
      const city = ferryMissionDestination(ship);
      const truckAboard = truck?.ferry === ship && truck.mode === "aboard" && !truck.dead && !truck.disabled;
      const returningWithTruckOnly = ship.ferryStage === "rescueReturn" && truckAboard && !victim;
      const returningWithCargo = ship.ferryStage === "rescueReturn" && [truck, victim].every((unit) =>
        unit && unit.ferry === ship && unit.mode === "aboard");
      let home = ship.enemy ? cities[ship.guardCity] : cities[ship.ferryOriginCity];
      const holdingRescueTruck = ship.enemy && (ship.rescueRefuge?.waiting || !home || home.owned) &&
        ["rescueToIsland", "rescueReturn"].includes(ship.ferryStage) &&
        truck?.ferry === ship && truck.mode === "aboard";
      if (!truck || truck.dead || truck.disabled ||
          (!returningWithTruckOnly && (!city || !victim ||
            (!returningWithCargo && !holdingRescueTruck && !canRecoverUnit(truck, victim))))) {
        releaseFerry(ship, cargo);
        continue;
      }
      if (ship.rescueRefuge?.waiting) {
        if (ship.disabled || !retryRescueRefuge(ship, truck, victim)) continue;
        home = cities[ship.guardCity];
      }
      if (ship.enemy ? !home || home.owned : home && (!home.owned || home.uprising || home.abandoned)) {
        // 失守後有合法盟城時，遷都會更新 guardCity，下一次照常往盟城靠岸。
        // 尚無合法 AI 港口時留在海上；不能套用沉船時的乘員清理。
        if (holdingRescueTruck) continue;
        // 未出航時取消；航行中改回玩家港口，不把已登船的車移到敵方岸上。
        if (ship.enemy || ship.ferryStage === "rescueDeparture") {
          releaseFerry(ship, cargo);
          continue;
        }
        ship.ferryOriginCity = undefined;
      }
      if (ship.disabled) continue;
      const dock = !ship.enemy && ship.ferryOriginCity == null ? ferryDock : home?.landingPosition ?? ferryDock;
      const homeInland = dock.inland;
      if (ship.ferryStage === "rescueDeparture") {
        const waypoint = navalWaypoint(ship, dock);
        if (waypoint) moveFerryUnit(ship, waypoint.x, waypoint.z, dt);
        const boardingPoint = ferryBoardingPoint(homeInland);
        moveFerryUnit(truck, boardingPoint.x, boardingPoint.z, dt, homeInland);
        if (Math.hypot(ship.x - dock.x, ship.z - dock.z) < 1.5 &&
            Math.hypot(truck.x - boardingPoint.x, truck.z - boardingPoint.z) < 2) {
          truck.mode = "aboard";
          ship.ferryStage = "rescueToIsland";
        }
        continue;
      }
      if (ship.ferryStage === "rescueWaiting") {
        if (!victim.disabled) {
          releaseFerry(ship, cargo);
          continue;
        }
        if (truck.tow === victim && victim.towing &&
            cityIsland(truck) === cityIsland(victim) &&
            Math.hypot(truck.x - truck.rescuePickup.x, truck.z - truck.rescuePickup.z) < 3) {
          ship.ferryStage = "rescueBoarding";
          for (const unit of [truck, victim]) Object.assign(unit, { ferry: ship, mode: "embarking" });
        }
        continue;
      }
      if (ship.ferryStage === "rescueBoarding") {
        const shore = city.landingPosition.inland;
        const { x: shoreX, z: shoreZ } = ferryBoardingPoint(shore);
        for (const unit of [truck, victim]) {
          if (unit.mode !== "embarking") continue;
          if (moveFerryUnit(unit, shoreX, shoreZ, dt, shore) ||
              cityIsland(unit) === cityIsland(city) && Math.hypot(unit.x - shoreX, unit.z - shoreZ) < 1.5) {
            unit.mode = "aboard";
            unit.x = ship.x;
            unit.z = ship.z;
          }
        }
        if (truck.mode === "aboard" && victim.mode === "aboard") ship.ferryStage = "rescueReturn";
        continue;
      }
      if (ship.ferryStage === "rescueToIsland" && Math.hypot(ship.x - city.landingPosition.x,
          ship.z - city.landingPosition.z) >= 1.5) {
        truck.x = ship.x;
        truck.z = ship.z;
      }
      const destination = ship.ferryStage === "rescueToIsland" ? city.landingPosition : dock;
      if (!occupyRescueBerth(ship, destination, city, cargo, dt)) continue;
      const waypoint = navalWaypoint(ship, destination);
      if (waypoint) moveFerryUnit(ship, waypoint.x, waypoint.z, dt);
      const leg = waypoint ?? destination;
      if (Math.hypot(ship.x - destination.x, ship.z - destination.z) >= 1.5 &&
          observeProgress(ship, leg, Math.hypot(ship.x - leg.x, ship.z - leg.z), 15)) {
        ship.navalRoute = null;
        if (ship.ferryStage === "rescueToIsland") {
          ship.ferryStage = "rescueReturn";
          if (!ship.enemy) notify("救援航線受阻，運輸艦正沿海路返航。");
        }
      }
      if (ship.ferryStage === "rescueToIsland") {
        truck.x = ship.x;
        truck.z = ship.z;
      }
      if (Math.hypot(ship.x - destination.x, ship.z - destination.z) < 1.5) {
        ship.x = destination.x;
        ship.z = destination.z;
        if (ship.ferryStage === "rescueToIsland") {
          const pickup = truck.rescuePickup;
          truck.x = pickup.x;
          truck.z = pickup.z;
          truck.mode = "idle";
          truck.target = null;
          truck.ferry = null;
          ship.ferryStage = "rescueWaiting";
          continue;
        }
        for (const unit of cargo) {
          unit.x = homeInland.x;
          unit.z = homeInland.z;
          unit.ferry = null;
          unit.recoveryTransport = false;
        }
        truck.mode = ship.enemy ? "guard" : "idle";
        if (cargo.includes(victim) && canRecoverUnit(truck, victim)) {
          // 同盟有效時，原拖車從泊位繼續拖往維修設施。
          truck.tow = victim;
          victim.mode = "disabled";
          victim.towing = true;
        }
        const landedVictim = cargo.includes(victim);
        if (landedVictim && truck.tow !== victim) {
          releaseTow(truck);
          victim.mode = "disabled";
          victim.beingTowed = false;
          victim.towing = false;
        }
        ship.recoveryMission = false;
        ship.rescueTruck = ship.rescueVictim = null;
        truck.rescuePickup = null;
        truck.recoveryTransport = false;
        if (victim) victim.recoveryTransport = false;
        releaseFerry(ship, []);
        clearBerthAfterReturn(ship, dock);
        save();
        if (landedVictim && !ship.enemy) notify(truck.tow === victim
          ? "外島失能載具已由運輸艦接回，正拖往維修設施。"
          : "運輸艦已靠港並卸下失能載具；因聯盟狀態變更，已停止拖救。");
      } else {
        truck.x = ship.x;
        truck.z = ship.z;
        if (victim?.ferry === ship) {
          victim.x = ship.x;
          victim.z = ship.z;
        }
      }
      continue;
    }
    const cargo = [];
    for (const unit of units) {
      if (unit.ferry !== ship) continue;
      if (unit.disabled && unit.mode !== "aboard") unit.ferry = null;
      else if (!unit.dead) cargo.push(unit);
    }
    if (ship.dead || (!cargo.length && ship.ferryStage !== "aidStandby" && !ship.ferryStage.startsWith("return"))) {
      const reportLoss = ordinaryPlayerFerry(ship) && (cargo.length || ship.ferryManifestSize);
      releaseFerry(ship, cargo);
      if (reportLoss) save();
      continue;
    }
    const island = resourceIslands[ship.ferryIsland];
    const hqVoyage = ship.ferryDestination === PLAYER_HQ_DEFENSE;
    const liveHQ = hqVoyage ? headquartersDefenseSite() : null;
    // 援軍已在海上時，總部失守或遷移不會讓船與載員憑空消失。
    if (hqVoyage && (!liveHQ || !liveHQ.landingPosition) &&
        ["boarding","outbound","crossing","arrival"].includes(ship.ferryStage)) {
      recallFerry(ship);
      continue;
    }
    const city = island ?? (hqVoyage ? liveHQ ?? hqAidSite : cities[ship.ferryDestination]);
    if (!city) {
      releaseFerry(ship, cargo);
      continue;
    }
    const jointTag = ship.ferryJointOrderId;
    const jointOp = allianceJointTargets.get(jointTag);
    const jointVoyage = Number.isInteger(jointTag);
    const jointValid = jointVoyage && jointOp?.targetIndex === ship.ferryDestination &&
      allianceAttackTargetEligible(jointTag, ship.ferryDestination) && (!ship.enemy || jointReserveMember(ship, jointTag));
    if (jointVoyage && ["boarding", "outbound", "crossing", "arrival"].includes(ship.ferryStage) && !jointValid) {
      recallFerry(ship);
      continue;
    }
    if (ship.ferrySupport && ["boarding", "outbound"].includes(ship.ferryStage) && !playerAllied(city)) {
      recallFerry(ship);
      continue;
    }
    const home = ship.enemy ? cities[ship.guardCity] : null;
    if (ship.aiIslandExpedition && !aiIslandOriginEligible(home)) {
      if (!cargo.some(unit=>unit.mode==="aboard")) releaseFerry(ship,cargo);
      // 已登船者不在新敵方港口卸載，等原港恢復；不移動或刪除人船。
      continue;
    }
    const invading = ship.enemy && ship.raidGroup != null;
    const raidAllowed = invading && allowRaids && city.owned && !home?.owned &&
      !playerAllied(home) && time - lastEnemy < 150;
    if (home && ["boarding", "outbound", "crossing", "arrival"].includes(ship.ferryStage) &&
        !(ship.aiIslandExpedition ? expeditionTargetAllowed(home, island) :
          invading ? raidAllowed : jointValid || canSupportCity(city, home) &&
          (ship.ferryDestination !== PLAYER_HQ_DEFENSE || needsAlliedSupport(PLAYER_HQ_DEFENSE)))) {
      recallFerry(ship);
      continue;
    }
    if (ship.ferryStage === "aidStandby") {
      if (jointVoyage && !jointValid) {
        const survivors = units.filter((u) => !u.dead && !u.disabled && u.enemy && u.guardCity === ship.guardCity &&
          u.allianceOrderId === jointTag && specs[u.type].domain === "land" && cityIsland(u) === cityIsland(city));
        for (const unit of survivors) Object.assign(unit, {mode:"embarking", ferry:ship, target:null});
        ship.ferryStage = survivors.length ? "pickup" : "returnDock";
        continue;
      }
      if (jointValid) continue;
      const survivors = units.filter((unit) => !unit.dead && !unit.disabled && unit.enemy &&
        unit.guardCity === ship.guardCity && unit.target === ship.ferryDestination &&
        (invading ? unit.raidGroup === ship.raidGroup && ["raid", "raidRetreat"].includes(unit.mode)
          : unit.mode === "alliedSupport") && specs[unit.type].domain === "land");
      if (survivors.length && (invading ? raidAllowed && survivors.some((unit) => unit.mode === "raid")
        : canSupportCity(city, home) && needsAlliedSupport(ship.ferryDestination))) continue;
      for (const unit of survivors) Object.assign(unit, { mode: "embarking", ferry: ship, target: null });
      ship.ferryStage = survivors.length ? "pickup" : "returnDock";
      continue;
    }
    if ((ordinaryPlayerFerry(ship) || ship.aiIslandExpedition) && ship.disabled) {
      if (!ship.ferryDisabledNotice) {
        ship.ferryDisabledNotice = true;
        logBattle(`${city.name}：運輸艦失能，${cargo.length} 支部隊暫停航行、等待修復。`, "warn", city);
      }
      continue;
    }
    ship.ferryDisabledNotice = false;
    if (ordinaryPlayerFerry(ship) && ship.ferryManifestSize == null && cargo.length)
      ship.ferryManifestSize = cargo.length;
    const stage = ship.ferryStage;
    const returning = stage.startsWith("return");
    let originCity = ship.enemy ? home : (Number.isInteger(ship.ferryOriginCity) ? cities[ship.ferryOriginCity] : null);
    if (!ship.enemy && originCity && (!originCity.owned || originCity.uprising)) {
      if (stage === "boarding") { recallFerry(ship); continue; }
      ship.ferryOriginCity = undefined;
      originCity = null;
    }
    const dock = originCity?.landingPosition ?? ferryDock;
    const homeInland = dock.inland;
    const destination = returning || stage === "boarding" ? dock : city.landingPosition;
    // 一般返航與拖救共用同一個實際泊位；保留排隊中船載的陸軍，等待不算航路失效。
    const boardingAtOrigin = stage === "boarding" && ordinaryPlayerFerry(ship);
    if ((returning || boardingAtOrigin) && !occupyRescueBerth(ship, destination, city, cargo, dt)) {
      ship.ferryProgress = null;
      continue;
    }
    const waypoint = navalWaypoint(ship, destination);
    if (waypoint) moveFerryUnit(ship, waypoint.x, waypoint.z, dt);
    const docked = Math.hypot(ship.x - destination.x, ship.z - destination.z) < 1.5;
    const leg = waypoint ?? destination;
    if (ordinaryPlayerFerry(ship)) {
      const progress = ship.ferryProgress?.stage === stage ? ship.ferryProgress
        : (ship.ferryProgress = { stage, sample: time - 1, lastStep: time, remaining: Infinity });
      if (time >= progress.sample + 1) {
        progress.sample = time;
        progress.atBerth = docked;
        progress.eta = ferryTravelEta(ship, waypoint, destination);
        const remaining = Number.isFinite(progress.eta)
          ? progress.eta * Math.max(0.1, specs[ship.type].speed * fuelSpeedFactor(ship)) : Infinity;
        if (progress.remaining === Infinity) progress.remaining = remaining;
        else if (remaining < progress.remaining - 1.5) {
          Object.assign(progress, { remaining, lastStep: time, blocked: false });
        }
        const stalledFor = time - Math.max(progress.lastStep, progress.rerouteAcceptedAt ?? -Infinity);
        const waiting = !docked && !wideReturnPatrolPending(ship) && stalledFor >= 12;
        if (waiting && !progress.blocked) {
          ship.navalRoute = null;
          progress.blocked = true;
          progress.remaining = Infinity;
        }
        if (waiting && stalledFor >= 25) {
          if (!returning) { recallFerry(ship, "航線受阻，重新尋路仍無進展"); continue; }
          if (!progress.notified) {
            progress.notified = true;
            logBattle(`${city.name}：返航路線受阻，運輸艦保留船上部隊並等待通航。`, "warn", city);
          }
          if (!progress.retryAt || time >= progress.retryAt) {
            progress.retryAt = time + 12;
            ship.navalRoute = null;
          }
        }
      }
    } else if (!docked && !wideReturnPatrolPending(ship) &&
        observeProgress(ship, leg, Math.hypot(ship.x - leg.x, ship.z - leg.z), 12)) {
      ship.navalRoute = null;
      if (!returning) recallFerry(ship);
      continue;
    }
    if (docked) {
      ship.x = destination.x;
      ship.z = destination.z;
    }
    if (returning) {
      if (docked) {
        for (const unit of cargo) {
          const wasAboard = unit.mode === "aboard";
          // 舊存檔或被中止的接運可能仍連到艦艇；未登船者不得在返航時被傳送。
          if (wasAboard) {
            unit.x = homeInland.x;
            unit.z = homeInland.z;
          }
          unit.ferry = null;
          if (invading) unit.raidGroup = undefined;
          unit.mode = unit.disabled ? "disabled" : unit.enemy
            ? (wasAboard ? "guard" : "alliedDefenseHold") : (wasAboard ? "idle" : "retreat");
        }
        const left = ship.ferryLeftAshore ?? 0;
        const lost = Math.max(0, (ship.ferryManifestSize ?? cargo.length) - cargo.length - left);
        if (cargo.length || left) {
          const parts = [cargo.length ? `${cargo.length} 支已安全卸載` : "無部隊登船"];
          if (left) parts.push(`${left} 支未登船，留在外島`);
          if (lost) parts.push(`途中損失 ${lost} 支`);
          recordFerryOutcome(ship, `返航完成 · ${parts.join("、")}`);
        }
        releaseFerry(ship, []);
        clearBerthAfterReturn(ship, dock);
        save();
      }
    } else if (stage === "boarding" || stage === "pickup") {
      const inland = stage === "boarding" ? homeInland : destination.inland;
      const goal = ferryBoardingPoint(inland);
      for (const unit of cargo) {
        if (unit.mode !== "embarking") continue;
        moveFerryUnit(unit, goal.x, goal.z, dt, inland);
        const distance = Math.hypot(unit.x - goal.x, unit.z - goal.z);
        if (docked && distance < 2.8) {
          unit.mode = "aboard";
          unit.progressWatch = null;
        } else if (docked && observeProgress(unit, inland, distance, 35)) {
          // 沒到碼頭的部隊不能瞬移上船；保留它並中止受阻的航次。
          recallFerry(ship, "陸軍無法抵達登船點");
          break;
        }
      }
      if (ship.ferryStage === stage && cargo.every((unit) => unit.mode === "aboard")) {
        if (boardingAtOrigin) ship.rescueBerthApproach = null;
        ship.ferryStage = stage === "pickup" ? "returnDock" : "outbound";
        if (ordinaryPlayerFerry(ship) && stage === "boarding")
          logBattle(`${city.name}：${cargo.length} 支部隊完成登船，運輸艦已啟航。`, "info", city);
      }
    } else if (docked) {
      const formation = ++formationId;
      cargo.forEach((unit, index) => {
        unit.ferry = null;
        const inland = destination.inland;
        const offset = (index % 7 - (Math.min(cargo.length, 7) - 1) / 2) * 1.5;
        const x = inland.x + offset, z = inland.z + (Math.floor(index / 7) % 3) * 1.5;
        const spawn = isSolidIslandLand(x, z) && groundCanMove(inland, x, z) ? { x, z } : inland;
        unit.x = spawn.x;
        unit.z = spawn.z;
        unit.target = city.owned || island ? null : ship.ferryDestination;
        unit.mode = invading ? "raid" : ship.enemy ? jointValid ? "rivalAttack" : "alliedSupport"
          : city.owned || island ? "idle" : "attack";
        if (invading) unit.raidGroup = ship.raidGroup;
        if (ship.enemy) unit.target = ship.ferryDestination;
        if (ship.ferrySupport) Object.assign(unit, {
          mode: "guard", target: null, guardCity: ship.ferryDestination, guardAnchor: null,
        });
        unit.formation = jointValid || ship.enemy || ship.ferrySupport || city.owned || island ? null : formation;
        if (island && (!ship.enemy || ship.aiIslandExpedition)) Object.assign(unit,
          { mode:"guard",target:null,resourceTarget:island,guardAnchor:null });
      });
      ship.ferryStage = ship.enemy && !ship.aiIslandExpedition ? "aidStandby" : "returnCoast";
      recordFerryOutcome(ship, `已登陸 · ${cargo.length} 支已卸載${ship.ferryManifestSize > cargo.length
        ? `、途中損失 ${ship.ferryManifestSize - cargo.length} 支` : ""}`);
      ship.ferryManifestSize = undefined;
      if (!ordinaryPlayerFerry(ship)) notify(`${cargo.length} 支陸軍已在${city.name}卸載。`);
      save();
    }
    for (const unit of cargo) {
      if (unit.mode === "aboard") {
        unit.x = ship.x;
        unit.z = ship.z;
      }
    }
  }
}
const autoGarrisonGuardCounts = new Uint16Array(cities.length);
function updateAutomaticGarrisons() {
  if (!autoGarrison || time < nextGarrisonCheck) return;
  nextGarrisonCheck = time + 6;
  autoGarrisonGuardCounts.fill(0);
  const reserves = [];
  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    if (unit.dead || unit.disabled || unit.enemy) continue;
    if (unit.guardCity != null && unit.guardCity >= 0 && unit.guardCity < cities.length) {
      autoGarrisonGuardCounts[unit.guardCity]++;
    }
    if (unit.mode === "idle" && !unit.reserveVisit && !activeJointUnitOrder(unit) && unit.ammo > 0 && unit.hp > unit.max * 0.35 &&
        specs[unit.type].damage > 0 && specs[unit.type].domain !== "sea") {
      reserves.push(unit);
    }
  }
  if (reserves.length <= 3) return;
  let assignment = null;
  for (let index = 0; index < cities.length; index++) {
    const city = cities[index];
    if (!city.owned || city.abandoned) continue;
    const threatened = city.uprising || raidedCitySet.has(index);
    if (autoGarrisonGuardCounts[index] >= (threatened ? 2 : 1)) continue;
    const cityIsl = cityIsland(city);
    for (let j = 0; j < reserves.length; j++) {
      const unit = reserves[j];
      if (specs[unit.type].domain === "land" && cityIsland(unit) !== cityIsl) continue;
      const dx = unit.x - city.x, dz = unit.z - city.z;
      const d2 = dx * dx + dz * dz;
      if (!assignment || (threatened && !assignment.threatened) ||
          (threatened === assignment.threatened && d2 < assignment.d2)) {
        assignment = { unit, index, d2, threatened };
      }
    }
  }
  if (assignment) postGarrison(assignment.unit, assignment.index);
}
const _protBuf = [];
function protectsFacility(building) {
  const near = queryCombatGrid(friendlyGrid, building.x, building.z, 20, _protBuf);
  for (let i = 0; i < near.length; i++) {
    const unit = near[i];
    if (unit.mode !== "guard") continue;
    const gc = cities[unit.guardCity];
    if (!gc?.owned) continue;
    const dx = gc.x - building.x, dz = gc.z - building.z;
    if (dx * dx + dz * dz < 784) return true;
  }
  return false;
}
function repairSiteWithNearbyCrew(site, dt) {
  if (site.hp <= 0 || site.hp >= site.max || money <= 0) return;
  const near = queryCombatGrid(friendlyGrid, site.x, site.z, 22);
  let hasCrew = false;
  for (let i = 0; i < near.length; i++) {
    const u = near[i];
    if (!u.ferry && specs[u.type].domain === "land") { hasCrew = true; break; }
  }
  if (!hasCrew) return;
  const restored = Math.min(site.max - site.hp, site.max * 0.003 * dt,
    money / 0.45, facilityStock(site) / 0.2);
  site.hp += restored;
  money = Math.max(0, money - restored * 0.45);
  consumeFacilityStock(site, restored * 0.2);
}
function repairDuringBattle(dt, hasPower) {
  if (!hasPower || money <= 0 || friendlyGrid.size === 0) return;
  for (let i = 0; i < buildings.length; i++) repairSiteWithNearbyCrew(buildings[i], dt);
  for (let i = 0; i < cities.length; i++) {
    const city = cities[i];
    if (!city.owned) continue;
    repairSiteWithNearbyCrew(city, dt);
    const facs = city.facilities;
    if (facs) {
      for (let j = 0; j < facs.length; j++) repairSiteWithNearbyCrew(facs[j], dt);
    }
  }
}
let nextPatrolScan = 0;
// 相鄰城鎮以連線中點劃出緩衝；站位、返駐或路過不等於宣戰。
const ADJACENT_CITY_RANGE_SQ = 64 ** 2;
const CITY_BORDER_GRACE = 5;
function unitBorderHome(unit) {
  return cities[unit.guardCity ?? unit.autonomousHome ?? unit.allyHome ?? unit.originCity];
}
function orderedAgainstCity(unit, city) {
  return unit.target === city.index && (unit.mode === "attack" || unit.mode === "suppress" ||
    unit.mode === "raid" || unit.mode === "rivalAttack" ||
    unit.mode === "uprising" || unit.mode === "inciteUprising");
}
function pointOnNeighborSide(city, neighbor, x, z) {
  if (!city || !neighbor || city === neighbor) return false;
  const dx = neighbor.x - city.x, dz = neighbor.z - city.z;
  const d2 = dx * dx + dz * dz;
  if (d2 < 1 || d2 > ADJACENT_CITY_RANGE_SQ) return false;
  return (x - city.x) * dx + (z - city.z) * dz >= d2 * 0.5 - CITY_BORDER_GRACE * Math.sqrt(d2);
}
function isProtectedNeighborContact(city, unit) {
  const neighbor = unitBorderHome(unit);
  if (!neighbor || !city || neighbor === city || orderedAgainstCity(unit, city)) return false;
  if ((city.retaliationUntil ?? 0) > time && (city.defenseTarget === unit || city.patrolContact === unit)) return false;
  return pointOnNeighborSide(city, neighbor, unit.x, unit.z);
}
function isProtectedNeighborPair(unit, other, home) {
  const neighbor = unitBorderHome(other);
  if (!home || !neighbor || home === neighbor || orderedAgainstCity(unit, neighbor) || orderedAgainstCity(other, home)) return false;
  // 只對真正造成過傷害的單位放行還擊，不讓旁邊無關守軍一起開火。
  if ((unit.lastAttacker === other && time - (unit.lastAttackedAt ?? -Infinity) <= 7) ||
      (other.lastAttacker === unit && time - (other.lastAttackedAt ?? -Infinity) <= 7)) return false;
  return pointOnNeighborSide(home, neighbor, other.x, other.z) &&
    pointOnNeighborSide(neighbor, home, unit.x, unit.z);
}
function cityHostileActive(city) {
  if (!city) return false;
  return attackOrders.has(city.index) ||
    (city.provokedUntil ?? 0) > time ||
    city.hp < city.max ||
    city.fort < city.maxfort ||
    raidedCitySet.has(city.index);
}
function provokeCity(city, duration = 35) {
  if (!city || city.owned || playerAllied(city)) return;
  city.provokedUntil = Math.max(city.provokedUntil ?? 0, time + duration);
  city.alertUntil = Math.max(city.alertUntil ?? 0, time + 14);
}
const SUBMARINE_TYPES = new Set(["submarine", "dieselsub", "ssbn", "midgetsub"]);
function isSubmarineUnit(u) {
  return !!u && SUBMARINE_TYPES.has(u.type);
}
function nearestPlayerSubPen(u) {
  let best = null, bestD2 = Infinity;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (b.type !== "subpen" || b.hp <= 0 || !isBuildingPowered(b)) continue;
    const d2 = (b.x - u.x) ** 2 + (b.z - u.z) ** 2;
    if (d2 < bestD2) { bestD2 = d2; best = b; }
  }
  return best;
}
let nextForwardDistribute = 0;
function distributeIdleForcesToOutposts() {
  if (time < nextForwardDistribute) return;
  nextForwardDistribute = time + 4.0;
  const baseIsl = cityIsland(base);
  // Collect forward sea hubs (forward ports & other-island outposts) and forward air hubs (forward airfields & outposts)
  const seaHubs = [{ x: base.x, z: base.z, isBase: true, island: baseIsl }];
  const airHubs = [{ x: base.x, z: base.z, isBase: true, island: baseIsl }];
  const seenSea = new Set();
  const seenAir = new Set();
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (b.hp <= 0 || !isBuildingPowered(b)) continue;
    const bIsl = cityIsland(b);
    if (bIsl && bIsl !== baseIsl) {
      const key = `${Math.round(b.x / 40)}_${Math.round(b.z / 40)}`;
      if (b.type === "port" && !seenSea.has(key)) {
        seenSea.add(key);
        seaHubs.push({ x: b.x, z: b.z, isBase: false, island: bIsl });
      }
      if (b.type === "airfield" && !seenAir.has(key)) {
        seenAir.add(key);
        airHubs.push({ x: b.x, z: b.z, isBase: false, island: bIsl });
      }
    }
  }
  for (let i = 0; i < cities.length; i++) {
    const c = cities[i];
    if (!c.owned || c.uprising || c.abandoned || !c.outpost) continue;
    const cIsl = cityIsland(c);
    if (cIsl && cIsl !== baseIsl) {
      const key = `city_${c.index}`;
      if (c.navalPosition && !seenSea.has(key)) {
        seenSea.add(key);
        seaHubs.push({ x: c.navalPosition.x, z: c.navalPosition.z, isBase: false, island: cIsl });
      }
      if (!seenAir.has(key)) {
        seenAir.add(key);
        airHubs.push({ x: c.x, z: c.z, isBase: false, island: cIsl });
      }
    }
  }
  for (let i = 0; i < resourceIslands.length; i++) {
    const isl = resourceIslands[i];
    if (isl.controller !== "player" || !isl.outpost) continue;
    const key = `res_${i}`;
    if (!seenSea.has(key)) {
      seenSea.add(key);
      seaHubs.push({ x: isl.x + (isl.rx ?? 30) + 12, z: isl.z, isBase: false, island: isl });
    }
    if (!seenAir.has(key)) {
      seenAir.add(key);
      airHubs.push({ x: isl.x, z: isl.z, isBase: false, island: isl });
    }
  }
  const assignDomain = (dom, hubs) => {
    if (hubs.length <= 1) return;
    const idleList = [];
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.enemy || u.dead || u.disabled || u.allyTroop || u.mode !== "idle" || u.ferryStage) continue;
      if (specs[u.type]?.domain !== dom || specs[u.type]?.damage <= 0) continue;
      idleList.push(u);
    }
    if (idleList.length < 2) return;
    const counts = new Array(hubs.length).fill(0);
    for (const u of idleList) {
      if (u.stationAnchor) {
        const idx = hubs.findIndex((h) => Math.hypot(h.x - u.stationAnchor.x, h.z - u.stationAnchor.z) < 28);
        if (idx >= 0) counts[idx]++;
        else u.stationAnchor = null;
      }
    }
    // Keep ~35-40% at main base, distribute remaining idle sea/air units evenly to forward ports/outposts
    for (let i = 0; i < idleList.length; i++) {
      const u = idleList[i];
      if (u.stationAnchor) continue;
      let pick = 0, bestScore = Infinity;
      for (let h = 0; h < hubs.length; h++) {
        // Slight weight so main base keeps ~35-40%, forward outposts share the rest
        const weight = h === 0 ? 0.85 : 1.0;
        const sc = counts[h] * weight;
        if (sc < bestScore) { bestScore = sc; pick = h; }
      }
      counts[pick]++;
      if (pick > 0) {
        u.stationAnchor = { x: hubs[pick].x, z: hubs[pick].z };
      } else {
        u.stationAnchor = { x: base.x, z: base.z };
      }
    }
  };
  // Idle player submarines prioritize docking inside intact coastal Sub Pens (`subpen`) for air-strike immunity & auto-rearm!
  const subPens = buildings.filter((b) => b.type === "subpen" && b.hp > 0 && isBuildingPowered(b));
  if (subPens.length) {
    const idleSubs = units.filter((u) => !u.enemy && !u.dead && !u.disabled && !u.allyTroop &&
      u.mode === "idle" && !u.ferryStage && isSubmarineUnit(u));
    for (let si = 0; si < idleSubs.length; si++) {
      const sub = idleSubs[si];
      const pen = subPens[si % subPens.length];
      sub.stationAnchor = { x: pen.x, z: pen.z, isSubPen: true };
    }
  }
  assignDomain("sea", seaHubs);
  assignDomain("air", airHubs);
}
let nextPlayerDefenseScan = 0;
const _playerDefCandidates = [];
function computeConvexHull2D(pts) {
  if (!pts || pts.length <= 3) return pts ? pts.slice() : [];
  const sorted = pts.slice().sort((a, b) => (a.x !== b.x ? a.x - b.x : a.z - b.z));
  const cross = (o, a, b) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
  const lower = [];
  for (let i = 0; i < sorted.length; i++) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], sorted[i]) <= 0) lower.pop();
    lower.push(sorted[i]);
  }
  const upper = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], sorted[i]) <= 0) upper.pop();
    upper.push(sorted[i]);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}
function cityNearestNeighborDist(city) {
  if (!city) return 100;
  if (Number.isFinite(city._nearestCityDist)) return city._nearestCityDist;
  let best = Infinity;
  for (let i = 0; i < cities.length; i++) {
    const other = cities[i];
    if (other === city) continue;
    const d = Math.hypot(other.x - city.x, other.z - city.z);
    if (d < best) best = d;
  }
  city._nearestCityDist = Number.isFinite(best) ? best : 100;
  return city._nearestCityDist;
}
function cityDefenseHull(city) {
  if (!city) return { hull: [], radius: 18, maxSafeR: 28 };
  const hasLocalRadar = buildings.some((b) => b.type === "radar" && b.hp > 0 && Math.hypot(b.x - city.x, b.z - city.z) < 42);
  const upgraded = !!(city.outpost || (city.fortressTier ?? 1) >= 2 || hasLocalRadar);
  const lots = city.buildingLots ?? [];
  const key = `${lots.length}|${upgraded ? 1 : 0}`;
  if (city._defHullCache && city._defHullCache.key === key) return city._defHullCache;
  const maxSafeR = Math.max(14, cityNearestNeighborDist(city) * 0.44);
  const margin = upgraded ? 3.0 : 2.5;
  const corners = [];
  for (let i = 0; i < lots.length; i++) {
    const lot = lots[i];
    const hw = lot.halfWidth ?? 1.5;
    const hd = lot.halfDepth ?? 1.5;
    corners.push(
      { x: lot.x - hw, z: lot.z - hd },
      { x: lot.x + hw, z: lot.z - hd },
      { x: lot.x + hw, z: lot.z + hd },
      { x: lot.x - hw, z: lot.z + hd },
    );
  }
  if (corners.length < 3) {
    const r = Math.min(maxSafeR, (city.name?.includes("首") ? 14 : 11) + margin);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      corners.push({ x: Math.cos(a) * r, z: Math.sin(a) * r });
    }
  }
  const rawHull = computeConvexHull2D(corners);
  let maxR = 14;
  const hull = rawHull.map((pt) => {
    const len = Math.hypot(pt.x, pt.z) || 1;
    const targetLen = Math.min(maxSafeR, len + margin);
    const scale = targetLen / len;
    if (targetLen > maxR) maxR = targetLen;
    return { x: pt.x * scale, z: pt.z * scale };
  });
  city._maxSafeDefR = maxSafeR;
  city._defHullCache = { key, hull, radius: maxR, maxSafeR };
  return city._defHullCache;
}
function pointInCityDefenseZone(city, wx, wz) {
  const { hull, radius } = cityDefenseHull(city);
  const lx = wx - city.x, lz = wz - city.z;
  if (lx * lx + lz * lz > radius * radius) return false;
  if (hull.length < 3) return true;
  let pos = 0, neg = 0;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    const cp = (b.x - a.x) * (lz - a.z) - (b.z - a.z) * (lx - a.x);
    if (cp > 0) pos++;
    else if (cp < 0) neg++;
    if (pos && neg) return false;
  }
  return true;
}
function cityDefenseRadius(city) {
  return cityDefenseHull(city).radius;
}
function cityPatrolScanRadius(city) {
  const defInfo = cityDefenseHull(city);
  return Math.min(defInfo.maxSafeR, defInfo.radius + (city.advancedDefense && city.fort > 0 ? 8 : 4));
}
function findLandGuardPost(unit, home, angle, radius, centerZ = home.z, radiusZ = radius) {
  const nominal = { x: home.x + Math.cos(angle) * radius, z: centerZ + Math.sin(angle) * radiusZ };
  if (specs[unit.type].domain !== "land") return nominal;
  for (const offset of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, Math.PI]) {
    const x = home.x + Math.cos(angle + offset) * radius;
    const z = centerZ + Math.sin(angle + offset) * radiusZ;
    if (land(x, z) && cityIsland({ x, z }) === cityIsland(home) && !cityBuildingAt(x, z, 1.0))
      return { x, z };
  }
  return { x: home.x, z: home.z };
}
function guardPost(unit, home, harborZ = home.z, moveToPost = false) {
  const spec = specs[unit.type];
  const navalPost = spec.domain === "sea" ? home.navalPosition ?? home.landingPosition : null;
  const centerZ = navalPost?.z ?? (spec.domain === "sea" ? harborZ : home.z);
  const radius = unit.resourceTarget === home ? Math.max(home.rx ?? 30, home.rz ?? 30) + 12 : moveToPost ? 9 : 20;
  // 舊存檔可能把船錨定於舊南岸座標；只保留仍在原城專屬港口附近的海上錨點。
  const anchor = unit.guardAnchor;
  if (anchor?.home === home && spec.domain === "land" && !home.resourceIsland &&
      Math.hypot(anchor.x-home.x,anchor.z-home.z) >= OPEN_CAMP_MIN_DISTANCE-6 &&
      !home.facilities?.some(f => isOpenLandCamp(home,f) && f.hp>0 && Math.hypot(anchor.x-f.x,anchor.z-f.z)<=7))
    unit.guardAnchor = null;
  if (anchor?.home === home && unit.guardAnchor) {
    if (!navalPost || !home.harborOutpost || anchor.navalPost === navalPost) return anchor;
    if (Math.hypot(anchor.x - navalPost.x, anchor.z - navalPost.z) <= 20 &&
        seaHullClear(anchor.x, anchor.z)) {
      anchor.navalPost = navalPost;
      return anchor;
    }
  }
  let point = unit;
  if ((unit.x - (navalPost?.x ?? home.x)) ** 2 + (unit.z - centerZ) ** 2 > radius ** 2) {
    if (spec.domain === "land") point = findLandGuardPost(unit, home, Math.atan2(unit.z - home.z, unit.x - home.x), 8);
    else if (spec.domain === "sea") point = navalPost ?? home.landingPosition ?? { x: home.x, z: centerZ };
    else point = home;
  }
  return (unit.guardAnchor = { home, x: point.x, z: point.z, navalPost });
}
// 已經命中玩家城內的敵軍，即使在城市邊界外，也要讓同城駐軍知道來襲方向。
function reactToOwnedCityHit(city, attacker) {
  if (!city?.owned || city.abandoned || city.uprising || !attacker?.enemy ||
      attacker.dead || attacker.disabled || attacker.allyTroop ||
      playerAllied(unitBorderHome(attacker)) || isProtectedBySafePassage(attacker)) return;
  city.defenseTarget = attacker;
  city.defenseAlertUntil = Math.max(city.defenseAlertUntil ?? 0, time + 10);
  city.retaliationUntil = Math.max(city.retaliationUntil ?? 0, time + 10);
}
function updatePlayerGarrisonDefense() {
  if (time < nextPlayerDefenseScan) return;
  nextPlayerDefenseScan = time + 0.35;
  hqDefenseContact = scanHQDefenseContact();
  for (let i = 0; i < cities.length; i++) {
    const city = cities[i];
    if (!city.owned || city.uprising) {
      city.defenseTarget = null;
      continue;
    }
    const defRad = cityDefenseRadius(city);
    queryCombatGrid(enemyGrid, city.x, city.z, defRad, _playerDefCandidates);
    const previous = city.defenseTarget;
    const reacting = (city.retaliationUntil ?? 0) > time && previous && previous.enemy &&
      !previous.dead && !previous.disabled && !previous.allyTroop &&
      !playerAllied(unitBorderHome(previous)) && !isProtectedBySafePassage(previous) &&
      !previous.mode?.endsWith("Retreat") &&
      Math.hypot(previous.x - city.x, previous.z - city.z) <= defRad + 26;
    let best = reacting ? previous : null, bestScore = reacting ? -Infinity : Infinity;
    for (let k = 0; k < _playerDefCandidates.length; k++) {
      const e = _playerDefCandidates[k];
      if (!e || e.dead || e.disabled || e.allyTroop) continue;
      if (Number.isInteger(e.guardCity) && playerAllied(cities[e.guardCity])) continue;
      if (isProtectedNeighborContact(city, e) || !pointInCityDefenseZone(city, e.x, e.z)) continue;
      const d2 = (e.x - city.x) ** 2 + (e.z - city.z) ** 2;
      const priorityBias = e.target === i ? 0.55 : 1.0;
      const score = d2 * priorityBias;
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    if (best) {
      city.defenseTarget = best;
      city.defenseAlertUntil = time + 8;
    } else if (city.defenseTarget) {
      const retActive = (city.retaliationUntil ?? 0) > time;
      const keepDist = retActive ? defRad + 26 : defRad + 6;
      if (city.defenseTarget.dead || city.defenseTarget.disabled || isProtectedNeighborContact(city, city.defenseTarget) ||
          Math.hypot(city.defenseTarget.x - city.x, city.defenseTarget.z - city.z) > keepDist) {
        city.defenseTarget = null;
      }
    }
  }
}
function updateEnemyPatrols() {
  if (time < nextPatrolScan) return;
  nextPatrolScan = time + 0.5;
  const patrols = [];
  const rivalContacts = [];
  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    if (unit.dead || unit.disabled || !unit.enemy) continue;
    if (unit.mode === "guard" && Number.isInteger(unit.guardCity) && !aiIslandGuard(unit)) patrols.push(unit);
    else if (unit.mode === "rivalScout" || unit.mode === "rivalAttack") rivalContacts.push(unit);
  }
  const _patrolCandidates = [];
  for (let index = 0; index < cities.length; index++) {
    const city = cities[index];
    if (city.owned) continue;
    const hasRadar = (city.advancedDefense && city.fort > 0) ||
      (!city.uprising && !city.abandoned && city.facilities?.some(f => f.type === "radar" && f.hp > 0) &&
        aiLocalInfrastructurePower(city) >= 0);
    const scanRad = cityPatrolScanRadius(city);
    const radiusSq = scanRad * scanRad;
    queryCombatGrid(friendlyGrid, city.x, city.z, scanRad, _patrolCandidates);
    for (let ri = 0; ri < rivalContacts.length; ri++) {
      if (rivalContacts[ri].target === index) _patrolCandidates.push(rivalContacts[ri]);
    }
    let contact = null;
    let closestSq = Infinity;
    let nearThreatCount = 0;
    for (let i = 0; i < _patrolCandidates.length; i++) {
      const unit = _patrolCandidates[i];
      const dx = unit.x - city.x, dz = unit.z - city.z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= radiusSq || (unit.mode !== "rivalScout" && isProtectedNeighborContact(city, unit))) continue;
      if (!unit.enemy && d2 < 28 * 28 && specs[unit.type].damage > 0) nearThreatCount++;
      let spotted = hasRadar;
      if (!spotted) {
        for (let j = 0; j < patrols.length; j++) {
          const guard = patrols[j];
          if (guard.guardCity !== index) continue;
          const gdx = unit.x - guard.x, gdz = unit.z - guard.z;
          if (gdx * gdx + gdz * gdz < 900) { spotted = true; break; }
        }
      }
      if (spotted && d2 < closestSq) {
        closestSq = d2;
        contact = unit;
      }
    }
    if (contact) {
      const isRival = contact.enemy;
      const targetingThisCity = contact.target === index && ["attack", "suppress", "raid"].includes(contact.mode);
      const tooClose = closestSq < 32 * 32;
      const feelsThreatened = isRival || targetingThisCity || tooClose || nearThreatCount >= 2 || cityHostileActive(city);
      if (feelsThreatened) {
        if (!isRival && (tooClose || nearThreatCount >= 3)) provokeCity(city, 35);
        city.patrolContact = contact;
        city.alertUntil = time + 14;
        const myIsl = cityIsland(city);
        for (let sIdx = 0; sIdx < cities.length; sIdx++) {
          if (sIdx === index) continue;
          const sister = cities[sIdx];
          if (sister.owned || !citiesAllied(city, sister) || cityIsland(sister) !== myIsl) continue;
          const sdx = sister.x - city.x, sdz = sister.z - city.z;
          if (sdx * sdx + sdz * sdz < 120 * 120) {
            sister.alertUntil = Math.max(sister.alertUntil ?? 0, time + 12);
            // 盟城可收到警訊，但不得因此向緩衝帶中的鄰城守軍開火。
            if (!sister.patrolContact && !isProtectedNeighborContact(sister, contact)) sister.patrolContact = contact;
          }
        }
      } else {
        city.patrolContact = null;
        city.alertUntil = Math.max(city.alertUntil ?? 0, time + 6);
      }
    } else if (!(city.retaliationUntil > time && city.patrolContact &&
        !city.patrolContact.dead && !city.patrolContact.disabled)) {
      city.patrolContact = null;
    }
  }
}
const enemyGrid = new Map();
const friendlyGrid = new Map();
const gridBucketPool = [];
const raidedCitySet = new Set();
const formationSquadMap = new Map();
const COMBAT_GRID_CELL = 90;
const _gridQueryBuf = [];
function resetCombatGrids() {
  for (const bucket of enemyGrid.values()) { bucket.length = 0; gridBucketPool.push(bucket); }
  enemyGrid.clear();
  for (const bucket of friendlyGrid.values()) { bucket.length = 0; gridBucketPool.push(bucket); }
  friendlyGrid.clear();
}
function populateCombatGrids() {
  resetCombatGrids();
  let infighting = rivalMissions.size > 0;
  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    if (unit.dead || unit.disabled || unit.mode === "aboard") continue;
    if (unit.enemy && unit.mode === "alliedSupport") infighting = true;
    const grid = unit.enemy ? enemyGrid : friendlyGrid;
    const key = (Math.floor(unit.x / COMBAT_GRID_CELL) + 512) * 1024 + (Math.floor(unit.z / COMBAT_GRID_CELL) + 512);
    let bucket = grid.get(key);
    if (!bucket) {
      bucket = gridBucketPool.length ? gridBucketPool.pop() : [];
      grid.set(key, bucket);
    }
    bucket.push(unit);
  }
  return infighting;
}
function queryCombatGrid(grid, x, z, radius, out = _gridQueryBuf) {
  out.length = 0;
  const gx0 = Math.floor((x-radius) / COMBAT_GRID_CELL), gx1 = Math.floor((x+radius) / COMBAT_GRID_CELL);
  const gz0 = Math.floor((z-radius) / COMBAT_GRID_CELL), gz1 = Math.floor((z+radius) / COMBAT_GRID_CELL);
  const r2 = radius * radius;
  for (let gx = gx0; gx <= gx1; gx++) {
    const rowBase = (gx + 512) * 1024;
    for (let gz = gz0; gz <= gz1; gz++) {
      const bucket = grid.get(rowBase + (gz + 512));
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const u = bucket[i];
        const dx = u.x - x, dz = u.z - z;
        if (dx * dx + dz * dz < r2) out.push(u);
      }
    }
  }
  return out;
}
function rebuildTickIndexes() {
  raidedCitySet.clear();
  for (const bucket of formationSquadMap.values()) { bucket.length = 0; gridBucketPool.push(bucket); }
  formationSquadMap.clear();
  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    if (unit.dead) continue;
    if (unit.enemy && unit.mode === "raid" && unit.target != null) raidedCitySet.add(unit.target);
    if (unit.formation != null) {
      let group = formationSquadMap.get(unit.formation);
      if (!group) {
        group = gridBucketPool.length ? gridBucketPool.pop() : [];
        formationSquadMap.set(unit.formation, group);
      }
      group.push(unit);
    }
  }
}
// 這裡的距離、單位類型與效果只適用於遊戲地圖。
const RADAR_GAME_RANGE = 32;
function defensiveFacilityCity(facility) {
  return Number.isInteger(facility.cityIndex) ? cities[facility.cityIndex] : null;
}
function facilityGameSide(city) {
  return city && !city.owned && !playerAllied(city) ? city.allianceId ?? city : "player";
}
function facilityContactEligible(city, unit) {
  if (unit.dead || unit.disabled || unit.mode === "aboard" || isProtectedBySafePassage(unit) ||
      (city && isProtectedNeighborContact(city, unit))) return false;
  const home = unitBorderHome(unit);
  if (facilityGameSide(city) === "player") return unit.enemy && !playerAllied(home);
  if (!unit.enemy) return !unit.allyTroop || (home !== city && !citiesAllied(city, home));
  return !!home && city !== home && !citiesAllied(city, home) && orderedAgainstCity(unit, city);
}
// 只在功能設施真正扣耐久時建立標記，不掃描街景或全地圖建築。
const facilityCombatMarks = new Map();
const FACILITY_MARK_LIMIT = 10;
const FACILITY_MARK_SECONDS = 7;
function showCityFacilities(city) {
  const revealed = city.owned || city.scouted;
  for (const facility of city.facilities ?? []) {
    facility.mesh.visible = revealed && facility.hp > 0;
    syncFacilityFoundation(facility, revealed);
  }
}
function removeFacilityFoundation(facility) {
  if (!facility.foundation) return;
  facility.foundation.removeFromParent();
  facility.foundation = undefined;
}
function syncFacilityFoundation(facility, revealed = true) {
  if (facility.hp !== 0 || !isRebuildableFacility(facility.type)) {
    removeFacilityFoundation(facility);
    return;
  }
  facility.mesh.visible = false;
  if (!facility.foundation && revealed && facility.mesh.parent) {
    const ruin = facility.foundation = new THREE.Group();
    const width = facility.type === "airfield" ? 12 : 7;
    ruin.position.copy(facility.mesh.position);
    box(ruin,0,.12,0,width,.24,6,"#4e4a44");
    box(ruin,-width*.26,.6,-1,width*.34,.7,1.6,"#807263");
    box(ruin,width*.22,.33,1,width*.31,.47,1.4,"#6a5e52");
    facility.mesh.parent.add(ruin);
  }
  if (facility.foundation) facility.foundation.visible = revealed;
}
function completeFacilityRebuild(facility) {
  removeFacilityFoundation(facility);
  facility.mesh.visible = true;
  facility.cooldown = 0;
  const mark = facilityCombatMarks.get(facility);
  if (mark) mark.restored = true;
  operationalFacilityKey = "";
  cityLabelsDirty = true;
}
const facilityMarkProjection = new THREE.Vector3();
let nextFacilityMarkFrame = 0;
function facilityCombatName(facility) {
  return facility.type === "hq" ? "指揮總部" : buildSpecs[facility.type]?.name || "功能設施";
}
function refreshFacilityCombatMark(mark, facility) {
  const destroyed = facility.hp <= 0;
  setText(mark.status,`${destroyed ? "已摧毀" : mark.restored ? "已重建" : "受擊"} · ${Math.ceil(facility.hp)} / ${Math.ceil(facility.max)}`);
  const width = `${clamp(facility.hp / facility.max,0,1) * 100}%`;
  if (mark.fill.style.width !== width) mark.fill.style.width = width;
  mark.el.classList.toggle("destroyed",destroyed);
}
function applyFacilityCombatDamage(facility, amount) {
  if (facility.hp <= 0 || !(amount > 0)) return false;
  facility.hp = Math.max(0, facility.hp - amount);
  const city = facilityCity(facility);
  if (facility.hp === 0) {
    syncFacilityFoundation(facility, !city || city.owned || city.scouted);
    operationalFacilityKey = "";
  }
  if (city && !city.owned && !city.scouted) return true;
  const name = facilityCombatName(facility);
  const label = city ? `${city.name} · ${name}` : name;
  const destroyed = facility.hp === 0, hp = Math.ceil(facility.hp), max = Math.ceil(facility.max);
  if (destroyed || time >= (facility.nextDamageBattleLog ?? -Infinity)) {
    facility.nextDamageBattleLog = time + 14;
    logBattle(destroyed ? `設施已摧毀：${label}（0 / ${max}）` :
      `設施遭到命中：${label}（${hp} / ${max}）`, "warn", facility);
  }
  let mark = facilityCombatMarks.get(facility);
  if (!mark) {
    if (facilityCombatMarks.size >= FACILITY_MARK_LIMIT) {
      const oldest = facilityCombatMarks.keys().next().value;
      facilityCombatMarks.get(oldest).el.remove();
      facilityCombatMarks.delete(oldest);
    }
    const el = document.createElement("div");
    el.className = "facility-hit-label";
    el.hidden = true;
    const caption = document.createElement("b"), status = document.createElement("small");
    const gauge = document.createElement("i"), fill = document.createElement("span");
    gauge.append(fill);
    el.append(caption, status, gauge);
    $("#citylabels").append(el);
    mark = {el,caption,status,fill};
  } else {
    facilityCombatMarks.delete(facility);
  }
  setText(mark.caption,name);
  mark.restored = false;
  refreshFacilityCombatMark(mark,facility);
  mark.until = time + FACILITY_MARK_SECONDS;
  facilityCombatMarks.set(facility,mark);
  return true;
}
function positionFacilityCombatMarks(frameAt, galleryActive) {
  if (!facilityCombatMarks.size || frameAt < nextFacilityMarkFrame) return;
  nextFacilityMarkFrame = frameAt + 90;
  const bottom = dock.offsetTop > 120 ? dock.offsetTop - 10 : innerHeight - 28;
  for (const [facility,mark] of facilityCombatMarks) {
    if (time >= mark.until) {
      mark.el.remove();
      facilityCombatMarks.delete(facility);
      continue;
    }
    refreshFacilityCombatMark(mark,facility);
    const city = facilityCity(facility);
    if (galleryActive || overviewActive || zoom >= 480 || (city && !city.owned && !city.scouted)) {
      mark.el.hidden = true;
      continue;
    }
    const p = facilityMarkProjection.set(facility.x,9,facility.z).project(camera);
    const x = (p.x * .5 + .5) * innerWidth, y = (.5 - p.y * .5) * innerHeight;
    mark.el.hidden = p.z < -1 || p.z > 1 || x < 65 || x > innerWidth - 65 || y < 125 || y > bottom;
    if (mark.el.hidden) continue;
    mark.el.style.left = `${Math.round(x)}px`;
    mark.el.style.top = `${Math.round(y)}px`;
  }
}
function updateDefensiveFacilities(facilities, dt) {
  const radars = [];
  let playerPoweredFacilities;
  const playerFacilityOnline = (facility) =>
    (playerPoweredFacilities ??= computePowerAllocation().poweredSet).has(facility);
  for (const facility of facilities) {
    if (facility.type !== "radar" || facility.hp <= 0) continue;
    const city = defensiveFacilityCity(facility);
    if (city?.uprising || city?.abandoned) continue;
    if (city && !city.owned ? aiLocalInfrastructurePower(city) < 0 : !playerFacilityOnline(facility)) continue;
    radars.push({ facility, city });
    if (!city || city.owned) for (const target of cities) {
      if (!target.scouted && !target.requiresRescout &&
          (target.x - facility.x) ** 2 + (target.z - facility.z) ** 2 < RADAR_GAME_RANGE ** 2) {
        target.scouted = true;
        target.defMesh.visible = target.fort > 0;
        showCityFacilities(target);
      }
    }
  }
  const contacts = [];
  for (const b of facilities) {
    if (b.hp <= 0) {
      b.mesh.visible = false;
      continue;
    }
    if (b.type !== "mine" && b.type !== "missile") continue;
    const city = defensiveFacilityCity(b);
    if (city?.uprising || city?.abandoned) continue;
    const mine = b.type === "mine";
    if (!mine && (city && !city.owned || !playerFacilityOnline(b))) continue;
    b.cooldown -= dt;
    if (b.cooldown > 0) continue;
    const supported = !mine && radars.some(({ facility, city: radarCity }) =>
      facilityGameSide(city) === facilityGameSide(radarCity) &&
      (b.x - facility.x) ** 2 + (b.z - facility.z) ** 2 < RADAR_GAME_RANGE ** 2);
    const range = mine ? 3 : supported ? 30 : 20;
    const playerSide = facilityGameSide(city) === "player";
    queryCombatGrid(playerSide ? enemyGrid : friendlyGrid, b.x, b.z, range, contacts);
    // 電腦城的同色單位並非同一陣營，只在敵對城邦確實下達攻城命令時納入。
    if (!playerSide && rivalMissions.size > 0) {
      contacts.push(...queryCombatGrid(enemyGrid, b.x, b.z, range));
    }
    if (mine) {
      const victims = contacts.filter((unit) => specs[unit.type].domain === "land" && facilityContactEligible(city, unit));
      if (victims.length) {
        for (const unit of victims) damageUnit(unit, 240);
        explode(b.x, 1, b.z);
        b.hp = 0;
        b.mesh.visible = false;
      }
      continue;
    }
    const target = contacts.find((unit) => {
      // 固定防禦陣地只攔截作戰目標，不因射程重疊就波及救援車或外城待命守軍。
      if (unit.type === "recovery" || !facilityContactEligible(city, unit)) return false;
      const home = unitBorderHome(unit);
      return !(home && home !== city && unit.mode === "guard" &&
        pointInCityDefenseZone(home, unit.x, unit.z));
    });
    if (!target) continue;
    if (b.ammo < 1) {
      const stock = city ? city.stock : supplyStock;
      if (stock >= 1) {
        const amount = Math.min(1, dt * 2, stock);
        b.ammo += amount;
        if (city) city.stock -= amount;
        else supplyStock -= amount;
      }
      continue;
    }
    b.ammo--;
    projectile(_projA.set(b.x, 2, b.z), target.mesh.position, "#f1d78e", () => damageUnit(target, 65));
    b.cooldown = 1.4;
  }
}
function simulation(dt) {
  const hasPower = powered();
  time += dt;
  updateEnemyPatrols();
  updatePlayerGarrisonDefense();
  distributeIdleForcesToOutposts();
  updateFerries(dt);
  resolveNavalSeparation(dt);
  scheduleReserveVisits();
  updateAutomaticGarrisons();
  updateOccupation(dt, hasPower);
  updateRivalMission(dt);
  updatePlayerAlliedReinforcements();
  updateAllianceGovernanceVotes();
  updatePlayerWarAttrition(dt);
  updateResourceIslandsAndAlliedOffensives();
  updateSubPensAndEmergentPolitics(dt);
  updateRivalDynastiesAndIslandFortresses();
  updateAutonomousSupport();
  updateCityAlliances();
  updateAllianceDefense();
  updateRivalCityEconomy();
  updateCityGroundTraining(dt);
  updateSupplyStationLanes(dt);
  updateReserveGarrisons();
  const campPowered = hasPoweredFacility("camp");
  updateFuelEconomy(dt);
  if (recruitTimer > 0 && campPowered && hasRecruitmentCamp()) {
    recruitTimer = Math.max(0, recruitTimer - dt);
    if (!recruitTimer) {
      const joined = Math.min(reserveLimit - recruits, 6);
      recruits += joined;
      if (joined) notify(`${joined} 人加入預備役。`);
    }
  }
  if (time >= nextAttackCheck && !campaignDefeated()) {
    nextAttackCheck = time + 0.5;
    dispatchCarrierRecovery(true);
    dispatchArmyEvacuations();
    const dispatchedRecovery = dispatchCarrierRecovery(false);
    if (autoMuster && !dispatchedRecovery) updateMuster();
    updateAttackOrders(true);
  }
  if (training.length) {
    const index = training.findIndex(trainingReady);
    if (index !== -1) {
      const entry = training[index];
      entry.remaining = Math.max(0, entry.remaining - dt * trainingRate(entry));
      if (!entry.remaining) {
        const rescueSite = entry.type === "recovery" ? recoveryStagingArea() ?? base : null;
        const depot = rescueSite && findOperationalFacility("repair", rescueSite);
        const productionFacility = trainingFacility(entry);
        const unit = depot ? addUnit(entry.type, false, depot.x, depot.z)
          : productionFacility ? addUnit(entry.type, false, productionFacility.x, productionFacility.z) : addUnit(entry.type);
        if (unit) {
          unit.originCity = depot?.cityIndex ?? productionFacility?.cityIndex;
          if (specs[unit.type].domain === "air") {
            const airport = cities[unit.originCity]?.airBase ??
              (productionFacility?.type === "airfield" ? constructionAirBase(productionFacility) : nearestAirBase(unit));
            startAirportDeparture(unit, airport);
          }
          training.splice(index, 1);
          if (entry.type === "infantry") {
            latestDeployedInfantry = unit;
            locateInfantry.hidden = false;
            notify("步兵已部署。按「定位新兵」查看。");
          }
        }
      }
    }
  }
  for (const unit of units) {
    if (unit.enemy && unit.mode === "raid" && (!allowRaids || playerAllied(cities[unit.guardCity]) || time - lastEnemy >= 150)) {
      unit.mode = "raidRetreat";
    }
  }
  const raiders = units.some((unit) => unit.enemy && !unit.dead &&
    (unit.mode === "raid" || unit.mode === "raidRetreat" || unit.ferryStage && unit.raidGroup != null));
  const raidEnded = raidActive && !raiders;
  if (raidEnded) {
    recoveryUntil = time + recoveryDuration;
    notify(`敵軍攻勢結束。基地與城鎮獲得 ${recoveryDuration} 秒整補期。`);
  }
  raidActive = raiders;
  const repairTime = raidEnded ? 0 : clamp(recoveryUntil - (time - dt), 0, dt);
  if (repairTime > 0) {
    for (const city of cities) {
      if (city.owned && city.hp < city.max) {
        city.hp = Math.min(city.max, city.hp + city.max * repairTime / recoveryDuration);
      }
      if (city.owned) for (const facility of city.facilities ?? [])
        if (facility.hp > 0 && facility.hp < facility.max)
          facility.hp = Math.min(facility.max, facility.hp + facility.max * repairTime / recoveryDuration);
    }
    const hq = operationalBuildings().find((building) => building.type === "hq");
    if (hq?.hp > 0 && hq.hp < hq.max) {
      hq.hp = Math.min(hq.max, hq.hp + hq.max * repairTime / recoveryDuration);
    }
  }
  populateCombatGrids();
  if (repairTime < dt) repairDuringBattle(dt - repairTime, hasPower);

  const ownedArms = buildings.filter((building) => building.type === "arms" && building.hp > 0).length;
  const manufactured = (1 + (hasPower ? ownedArms * 4 : 0)) * dt;
  if (money >= manufactured * 0.2 && supplyStock < 3000) {
    supplyStock = Math.min(3000, supplyStock + manufactured);
    money -= manufactured * 0.2;
  }
  for (const city of cities) if (city.owned) {
    const cityArms = hasPower && !city.uprising &&
      city.facilities.some((building) => building.type === "arms" && building.hp > 0);
    const localManufactured = (cityArms ? 4 : 1) * (1 + 0.10 * urbanGrowth(city)) * dt;
    const stockCap = cityStockCap(city);
    if (money >= localManufactured * 0.2 && city.stock < stockCap) {
      const amount = Math.min(localManufactured, stockCap - city.stock);
      city.stock += amount;
      money -= amount * 0.2;
    }
  }
  rebuildTickIndexes();
  animateSmallIslandInhabitants(time);
  updateSmallIslandInhabitantActions(dt);
  for (let i = formations.length - 1; i >= 0; i--)
    if (
      formations[i].launched &&
      !formationSquadMap.has(formations[i].id)
    )
      formations.splice(i, 1);
  for (const f of formations) {
    if (f.launched) continue;
    f.t -= dt;
    if (f.t <= 0) {
      f.launched = true;
      units
        .filter((u) => u.formation === f.id)
        .forEach((u) => (u.rally = false));
    }
  }
  for (const unit of units) {
    const victim = unit.tow;
    if (victim && (unit.dead || unit.disabled || victim.dead || !victim.disabled))
      releaseTow(unit);
  }
  const fieldCasualties = units.filter(candidate => candidate.disabled && !candidate.dead && specs[candidate.type]?.domain === "land")
    .sort((a,b) => (b.recoveryInterruptedAt ?? -1) - (a.recoveryInterruptedAt ?? -1));
  const recoveryAssignments = new Map();
  if (fieldCasualties.length) {
    const responders = units.filter(unit => unit.type === "recovery" && !unit.dead && !unit.disabled &&
      !unit.tow && !unit.ferry && !unit.ferryStage && !unit.recoveryTransport && !recoveryCrewOnHold(unit) &&
      (!unit.enemy || enemyRepairFacility(unit)));
    for (const casualty of fieldCasualties) {
      if (casualty.beingTowed || casualty.recoveryTransport || casualty.ferry) continue;
      const island = cityIsland(casualty);
      if (!island) continue;
      let nearest = null, best = Infinity;
      const incident = recoveryPickupSite(casualty) ?? casualty;
      for (const unit of responders) {
        if (unit === casualty || recoveryAssignments.has(unit) || !canRecoverUnit(unit,casualty) ||
            cityIsland(unit) !== island) continue;
        const distance = (unit.x-casualty.x)**2 + (unit.z-casualty.z)**2;
        if (distance < best && recoveryRouteAvailable(unit, casualty, incident)) { nearest = unit; best = distance; }
      }
      if (nearest) recoveryAssignments.set(nearest,casualty);
    }
  }
  for (const u of units) {
    if (u.dead || u.ferry || u.ferryStage || u.rescueBerthExit || u.mode === "campWork") continue;
    const s = specs[u.type];
    if (aiIslandGuard(u) && cityIsland(u) === u.resourceTarget) {
      const island = u.resourceTarget;
      if (island.aiControllerIndex === u.guardCity && island.garrisonSupply > 0 && !u.disabled) {
        const ammo = Math.max(0, Math.min(island.garrisonSupply, s.ammo - u.ammo, 5 * dt));
        u.ammo += ammo;
        island.garrisonSupply -= ammo;
      }
      u.mesh.position.set(u.x,0.25,u.z);
      continue; // 留在登陸點，不被母城的值勤／補給邏輯叫回。
    }
    if (u.enemy && u.type !== "recovery") {
      if (u.disabled) continue;
      if (u.type === "truck" && u.supplyStationId) {
        const station = activeSupplyStations.get(u.supplyStationId);
        if (station && station.city?.index === u.guardCity) {
          if (Math.hypot(u.x-station.facility.x,u.z-station.facility.z) < 9)
            u.reserve += consumeFacilityStock(station.facility, Math.max(0,Math.min(s.supplyMax-u.reserve,15*dt)));
          for (const v of units) {
            if (u.reserve <= 0) break;
            if (v === u || v.dead || v.disabled || v.ferry || v.mode === "aboard" ||
                !(specs[v.type].damage > 0) || !areUnitsAllied(u,v) ||
                Math.hypot(v.x-u.x,v.z-u.z) >= s.supplyRadius) continue;
            const ammo = Math.max(0, Math.min(specs[v.type].ammo-v.ammo,s.supplyRate*dt,u.reserve));
            v.ammo += ammo;
            u.reserve -= ammo;
            const heal = Math.max(0, Math.min(v.max-v.hp,s.supplyRepair*dt,u.reserve*4));
            v.hp += heal;
            u.reserve = Math.max(0,u.reserve-heal*.25);
          }
          continue;
        }
      }
      const repair = u.hp < u.max * 0.5 && specs[u.type].domain === "land" ? enemyRepairFacility(u) : null;
      if (repair) {
        const dx = repair.x - u.x, dz = repair.z - u.z, distance = Math.hypot(dx, dz);
        if (distance > 5) marchLandToward(u, repair, dt);
        else u.hp = Math.min(u.max, u.hp + consumeFacilityStock(repair, 4 * dt) * 3);
        u.lastCombatAt = time;
        continue;
      }
      if (s.domain !== "air" && u.ammo < 1) {
        const localDepot = u.mode === "uprising" ? cities[u.target] :
          s.domain === "sea" && !cities[u.guardCity]?.owned ? cities[u.guardCity] : null;
        const dep = (s.domain === "sea" || localDepot?.stock > 0 ? localDepot : null) ?? cities
          .filter((c) => !c.owned && c.stock > 0 && (c === cities[u.guardCity] || citiesAllied(c, cities[u.guardCity])) &&
            (s.domain !== "land" || cityIsland(c) === cityIsland(u)))
          .sort(
            (a, b) =>
              Math.hypot(a.x - u.x, a.z - u.z) -
              Math.hypot(b.x - u.x, b.z - u.z),
          )[0];
        if (dep) {
          const depotBerth = s.domain === "sea" ? dep.navalPosition : null;
          const supplyZ = depotBerth?.z ?? (s.domain === "sea" ? landingShore(dep) + 9 : dep.z);
          const dx = (depotBerth?.x ?? dep.x) - u.x,
            dz = supplyZ - u.z,
            d = Math.hypot(dx, dz);
          if (d > 5) {
            if (s.domain === "land") marchLandToward(u, dep, dt);
            else if (depotBerth) {
              const waypoint = navalWaypoint(u, depotBerth);
              if (waypoint) moveFerryUnit(u, waypoint.x, waypoint.z, dt);
            }
          } else {
            const n = Math.min(s.ammo - u.ammo, 2 * dt, dep.stock);
            u.ammo += n;
            dep.stock -= n;
          }
        }
      }
      continue;
    }
    if (u.type === "recovery" && !u.disabled) {
      if (recoveryCrewOnHold(u)) { cancelGroundRecovery(u); continue; }
      // 即使最後一座維修站已失效，已接單的車也必須改派或安全解掛。
      if (u.enemy && !u.recoveryTransport && !u.tow && !enemyRepairFacility(u)) continue;
      if (u.tow && !canRecoverUnit(u, u.tow)) releaseTow(u);
      let victim = u.tow;
      if (!victim) {
        const reserved = u.recoveryTransport
          ? units.find((ship) => ship.recoveryMission && ship.rescueTruck === u)?.rescueVictim
          : null;
        let nearest = Infinity;
        for (const candidate of fieldCasualties) {
          if (candidate === u || !canRecoverUnit(u, candidate) || candidate.dead ||
              (reserved ? candidate !== reserved : candidate.recoveryTransport || recoveryAssignments.get(u) !== candidate) ||
              !candidate.disabled || candidate.beingTowed ||
              specs[candidate.type].domain !== "land" || cityIsland(candidate) !== cityIsland(u)) continue;
          const dx = candidate.x - u.x;
          const dz = candidate.z - u.z;
          const distance = dx * dx + dz * dz;
          if (distance < nearest) {
            nearest = distance;
            victim = candidate;
          }
        }
      }
      if (victim && !victim.dead) {
        u.tow = victim;
        victim.beingTowed = true;
        if (!victim.towing && !u.towPickupSite)
          u.towPickupSite = recoveryPickupSite(victim) ?? victim;
        // A city can install a workshop over a stationary casualty when it changes hands.
        // Its crew can hand the vehicle over in place after reaching that same workshop.
        let onSiteWorkshop = null;
        if (!u.recoveryTransport && !victim.towing && Math.hypot(u.x - victim.x, u.z - victim.z) <= 5.5 + Math.sqrt(facilityBlockRadiusSquared) &&
            isLandPointBlocked(null, victim.x, victim.z, 0, 0)) {
          onSiteWorkshop = towRepairDestination(u, victim, true);
        }
        const recoverySite = victim.towing
          ? u.recoveryTransport ? u.rescuePickup : towRepairDestination(u, victim)
          : onSiteWorkshop ?? victim;
        if (recoverySite) {
          const dx = recoverySite.x - u.x,
            dz = recoverySite.z - u.z,
            d = Math.hypot(dx, dz);
          const workshopHandoff = !u.recoveryTransport && (victim.towing || onSiteWorkshop !== null);
          const handoffRadius = workshopHandoff ? 5.5 : 2;
          if (d > handoffRadius) {
            // 只放行傷車所在的區域；其他城市、港站及據點仍照常避開。
            if (u.towLocalDetour?.site !== recoverySite) u.towLocalDetour = null;
            const localDetour = !!u.towLocalDetour;
            if (localDetour && followGroundRecoveryDetour(u,victim,recoverySite,dt)) continue;
            if (!localDetour) marchLandToward(u, recoverySite, dt, victim.towing || onSiteWorkshop ? recoverySite : u.towPickupSite);
            if (localDetour || recoveryTowStalled(u, recoverySite)) {
              u.towLocalDetour = null;
              if (!localDetour && startGroundRecoveryDetour(u,victim,recoverySite)) continue;
              if (victim.towing && !u.recoveryTransport) {
                (u.failedTowRepairSites ??= new Set()).add(recoverySite);
                u.towRepairRoute = null;
                u.recoveryTowWatch = null;
                u.recoveryTowMotion = null;
                u.landAvoidance = null;
                if (towRepairDestination(u,victim)) continue;
              }
              cancelGroundRecovery(u, "拖救路線受阻");
              continue;
            }
          } else if (!victim.towing && !onSiteWorkshop) {
            victim.towing = true;
            u.recoveryTowWatch = null;
            u.recoveryTowMotion = null;
          } else if (u.recoveryTransport) {
            // Wait at the rendezvous until the recovery ferry arrives.
          } else {
            // 在維修範圍內才卸車；保留實際位置，不傳送到設施中心。
            victim.disabled = false;
            victim.recoveryInterruptedAt = null;
            releaseTow(u);
            victim.hp = Math.max(victim.hp, 10, victim.max * 0.12);
            victim.mode = victim.enemy ? "guard" : "repair";
            const allySite = u.enemy && !victim.enemy ? facilityCity(recoverySite) : null;
            if (activePlayerAlly(allySite)) {
              victim.alliedRepairCity = allySite.index;
              victim.target = null;
              if (playerAllied(cities[victim.resumeTarget])) victim.resumeTarget = null;
              logBattle(`${allySite.name} 已將我方${specs[victim.type].name}拖回維修中心。`, "ally", allySite);
            }
            victim.recoveryRepairSite = recoverySite;
            victim.mesh.rotation.z = 0;
            if (!u.enemy) notify("受損載具已拖回維修中心。");
          }
          if (victim.towing) {
            victim.x = u.x - 2;
            victim.z = u.z + 1;
          }
        } else cancelGroundRecovery(u, "沒有可抵達的維修站");
        // 拖救優先；不能同一幀又按舊的維修／補給命令往反方向行駛。
        continue;
      }
      const station = recoveryStationFacility(u.recoveryStationKey);
      if (station && u.mode !== "retreat" && cityIsland(u) === cityIsland(station) &&
          Math.hypot(station.x-u.x,station.z-u.z)>5.5) marchLandToward(u,station,dt);
    }
    if (u.disabled) continue;
    if (["recon", "drone", "radartruck"].includes(u.type)) {
      for (const c of cities)
        if (
          !c.scouted && !c.requiresRescout &&
          Math.hypot(c.x - u.x, c.z - u.z) < (u.type === "drone" ? 45 : 32)
        ) {
          c.scouted = true;
          c.defMesh.visible = c.fort > 0;
        }
    }
    // 在補給、維修或警戒改變狀態前先記住駐點。
    if (u.mode === "guard") {
      const home = cities[u.guardCity] ?? u.resourceTarget;
      if (home && u.guardAnchor?.home !== home) {
        guardPost(u, home, s.domain === "sea" ? landingShore(home) + 9 : home.z);
      }
    }
    const garrisonThreatened = u.guardCity != null && raidedCitySet.has(u.guardCity);
    const routineService = !scoutTypes.has(u.type) && !u.tow && u.target == null &&
      ((u.mode === "idle" && !u.hqDefenseOrigin) || (u.mode === "guard" && !garrisonThreatened &&
        time - (u.lastCombatAt ?? -Infinity) >= 6)) &&
      (u.hp < u.max - 0.01 || u.ammo < s.ammo - 0.01 ||
        (u.type === "truck" && u.reserve < 119.99 && facilityStock(nearestServiceFacility(u, "supply", s.domain)) >= 120 - u.reserve));
    const needsTruckRepair = u.type === "truck" && u.hp < u.max * 0.28 &&
      u.mode !== "repair" && u.mode !== "retreat";
    if (
      s.domain !== "air" && !u.recoveryTransport && u.mode !== "embarking" && u.mode !== "aboard" && (
        routineService || needsTruckRepair ||
        (s.damage > 0 && (u.ammo < 1 || u.hp < u.max * 0.28) &&
          !["resupply", "repair", "retreat"].includes(u.mode))
      )
    ) {
      u.resumeTarget = u.target ?? u.resumeTarget;
      u.mode = u.hp < (routineService ? u.max - 0.01 : u.max * 0.28) ? "repair" : "resupply";
      u.target = null;
      u.rally = false;
    }
    if (s.domain !== "air" && ["resupply", "repair"].includes(u.mode)) {
      const facility = u.mode === "repair" ? "repair" : "supply";
      const autonomousCity = cities[u.autonomousHome];
      const subPenDepot = !u.enemy && isSubmarineUnit(u) ? nearestPlayerSubPen(u) : null;
      const alliedRepairHome = facility === "repair" && !u.enemy && s.domain === "land" ? cities[u.alliedRepairCity] : null;
      const authorizedAllyRepair = activePlayerAlly(alliedRepairHome) && !alliedRepairHome.uprising &&
        !alliedRepairHome.abandoned && cityIsland(u) === cityIsland(alliedRepairHome);
      const linkedWorkshop = u.recoveryRepairSite;
      const working = (f) => f?.type === "repair" && f.hp > 0;
      const alliedWorkshop = authorizedAllyRepair ? (working(linkedWorkshop) &&
        alliedRepairHome.facilities.includes(linkedWorkshop) ? linkedWorkshop :
        alliedRepairHome.facilities.reduce((best,f) => working(f) && (!best ||
          Math.hypot(f.x-u.x,f.z-u.z) < Math.hypot(best.x-u.x,best.z-u.z)) ? f : best, null)) : null;
      if (!alliedWorkshop) u.alliedRepairCity = undefined;
      const depot = subPenDepot ?? alliedWorkshop
        ?? (facility === "repair" && linkedWorkshop?.hp > 0 && operationalBuildings().includes(linkedWorkshop) &&
          !uprisingFacilityRestricted(u,linkedWorkshop) ? linkedWorkshop : null)
        ?? (autonomousCity?.owned
          ? autonomousCity.facilities.find((building) => building.type === facility && building.hp > 0) ?? autonomousCity
          : nearestServiceFacility(u, facility, s.domain));
      if (!depot && facility === "repair" && awaitFieldRecovery(u)) continue;
      if (depot) {
        // 陸軍可在維修／補給站外接單。抵達判定須涵蓋設施自身的碰撞邊界。
        const arrivalRadius = s.domain === "land" ? 5.5 : 4;
        const position = depot;
        const detour = s.domain === "land" && cityAvoidanceWaypoint(u, position.x, position.z, null, position);
        const point = s.domain === "sea" ? navalWaypoint(u, position) : detour || position;
        const remaining = Math.hypot(position.x - u.x, position.z - u.z);
        if (facility === "repair" && remaining > arrivalRadius && detour === u &&
            observeProgress(u, depot, remaining, 12) && awaitFieldRecovery(u)) continue;
        if (remaining > arrivalRadius && !detour && observeProgress(u, point ?? position, point
          ? Math.hypot(point.x - u.x, point.z - u.z) : remaining, 12)) {
          if (s.domain === "sea") {
            u.navalRoute = null;
            continue;
          } else {
            // 補給及送修也只能從原地重新規劃，不能瞬移到設施。
            u.landAvoidance = null;
            u.groundRoute = null;
            u.cityAvoidance = null;
            u.routeRetryNotice = {target:u.target, mode:u.mode, x:u.x, z:u.z, until:time + 8};
          }
        }
        if (!point && remaining > arrivalRadius) continue;
        const destination = point ?? position;
        const dx = destination.x - u.x, dz = destination.z - u.z, d = Math.hypot(dx, dz);
        if (Math.hypot(position.x - u.x, position.z - u.z) > arrivalRadius) {
          if (d < 0.01) continue;
          let mvx = dx / d, mvz = dz / d;
          const step = Math.min(d, s.speed * dt);
          if (s.domain === "land" && !(u.bypass > 0)) {
            const steered = steerLandUnit(u, mvx, mvz, step);
            mvx = steered.vx;
            mvz = steered.vz;
          }
          const desiredYaw = Math.atan2(mvx, mvz) + Math.PI;
          const turned = turnToward(u.mesh.rotation.y, desiredYaw, (s.domain === "sea" ? 2.2 : 4.8) * dt);
          u.mesh.rotation.y = turned.angle;
          const throttle = s.domain === "land" && Math.abs(turned.diff) > 0.45 ? Math.max(0.15, Math.cos(turned.diff)) : 1;
          advanceUnit(u, mvx * step * throttle, mvz * step * throttle);
        } else if (autonomousCity || alliedWorkshop || isBuildingPowered(depot)) {
          const alliedFunding = depot === alliedWorkshop;
          if (u.hp < u.max && (autonomousCity || alliedFunding ? facilityStock(depot) > 0 : money > 0)) {
            const localRepair = depot.type === "repair" && Number.isInteger(depot.cityIndex);
            const n = Math.min(
              u.max - u.hp,
              (depot.type === "repair" || s.domain === "sea" && buildings.some((building) =>
                building.type === "repair" && building.hp > 0 &&
                Math.hypot(building.x - depot.x, building.z - depot.z) < 55) ? 22 : 6) * dt,
              autonomousCity || alliedFunding ? Infinity : money / 0.6,
              localRepair || autonomousCity ? facilityStock(depot) * 4 : Infinity,
            );
            u.hp += n;
            if (!autonomousCity && !alliedFunding) money = Math.max(0, money - n * 0.6);
            if (localRepair || autonomousCity) consumeFacilityStock(depot, n / 4);
          }
          const stock = facilityStock(depot);
          if (stock > 0 && u.ammo < s.ammo) {
            const n = Math.min(s.ammo - u.ammo, 8 * dt, stock);
            consumeFacilityStock(depot, n);
            u.ammo += n;
          }
          if (u.type === "truck" && u.reserve < 120 && facilityStock(depot) > 0) {
            const amount = Math.min(120 - u.reserve, 15 * dt, facilityStock(depot));
            consumeFacilityStock(depot, amount);
            u.reserve += amount;
          }
          const activeAssignment = u.resumeTarget != null || garrisonThreatened;
          const remainingStock = facilityStock(depot);
          const enoughAmmo = u.ammo >= s.ammo - 0.01 ||
            (activeAssignment && remainingStock <= 0 && u.ammo >= Math.max(1, Math.ceil(s.ammo / 3)));
          if (
            u.hp >= (activeAssignment ? u.max * 0.95 : u.max - 0.01) &&
            enoughAmmo &&
            (u.type !== "truck" || u.reserve >= 119.99 || (activeAssignment &&
              (u.mode === "repair" || u.reserve > 100)) || (u.reserve >= 24 && remainingStock <= 0))
          ) {
            u.serviceBerth = null;
            u.recoveryRepairSite = null;
            u.alliedRepairCity = undefined;
            if (u.type === "truck") {
              u.target = cities[u.resumeTarget] && !cities[u.resumeTarget].owned ? u.resumeTarget : null;
              u.resumeTarget = null;
              u.mode = "idle";
            } else if (u.autonomousHome != null) {
              Object.assign(u, { target: null, resumeTarget: null, mode: "guard", guardCity: u.autonomousHome });
            } else if (s.domain === "sea" && u.resumeTarget != null && cities[u.resumeTarget] &&
                !cities[u.resumeTarget].owned) {
              u.mode = "attack";
              u.target = u.resumeTarget;
              u.resumeTarget = null;
              u.unloaded = false;
            } else {
              u.mode = u.resumeTarget != null && !cities[u.resumeTarget]?.owned
                ? "reinforce"
                : cities[u.guardCity]?.owned ? "guard" : "idle";
              u.target = null;
            }
          }
        }
      }
    }
    if (["drone", "radartruck"].includes(u.type) && !u.disabled) {
      const lead = units.find(
        (v) => !v.enemy && !v.disabled && v.mode === "attack",
      );
      if (lead) {
        const dx = lead.x + 10 - u.x,
          dz = lead.z - u.z,
          d = Math.hypot(dx, dz);
        if (d > 8) {
          if (s.domain === "land") marchLandToward(u, {x:lead.x + 10, z:lead.z}, dt, cities[lead.target] ?? null);
          else {
            const step = Math.min(d, s.speed * dt);
            const turned = turnToward(u.mesh.rotation.y, Math.atan2(dx, dz) + Math.PI, 3.2 * dt);
            u.mesh.rotation.y = turned.angle;
            advanceUnit(u, dx / d * step, dz / d * step);
          }
        }
      }
    }
    if (u.type === "truck" && !["resupply", "repair", "retreat", "redeploy"].includes(u.mode)) {
      if (
        Math.hypot(u.x - base.x, u.z - base.z) < 12 &&
        u.reserve < 120 &&
        supplyStock > 0
      ) {
        const n = Math.min(120 - u.reserve, 15 * dt, supplyStock);
        u.reserve += n;
        supplyStock -= n;
      }
      let lead = null;
      let closest = Infinity;
      const assigned = u.target != null && !cities[u.target]?.owned && units.some((unit) =>
        !unit.enemy && !unit.dead && !unit.disabled && specs[unit.type].damage > 0 &&
        !["retreat", "repair", "disabled"].includes(unit.mode) && unitFront(unit) === u.target);
      let hasFriendlyEscort = false;
      for (const unit of units) {
        if (unit.enemy || unit.dead || unit.disabled || specs[unit.type].damage <= 0) continue;
        if (!hasFriendlyEscort && Math.hypot(unit.x - u.x, unit.z - u.z) < 26) hasFriendlyEscort = true;
        if ((specs[unit.type].domain === "land" && cityIsland(unit) !== cityIsland(u)) ||
            (assigned && unit.target !== u.target) ||
            !["attack", "suppress"].includes(unit.mode)) continue;
        const distance = Math.hypot(unit.x - u.x, unit.z + 5 - u.z);
        if (distance < closest) {
          closest = distance;
          lead = unit;
        }
      }
      // v0.7.9 Supply truck battlefield survival: withdraw if unescorted near enemies or front collapsed (tanks disabled/gone)
      let enemyDanger = false;
      for (let ei = 0; ei < units.length; ei++) {
        const e = units[ei];
        if (!e.enemy || e.dead || e.disabled || e.allyTroop || specs[e.type].damage <= 0) continue;
        if (Number.isInteger(e.guardCity) && playerAllied(cities[e.guardCity])) continue;
        const ed = Math.hypot(e.x - u.x, e.z - u.z);
        if (ed < 28 && !hasFriendlyEscort) { enemyDanger = true; break; }
        if (ed < 34 && u.hp < u.max * 0.65 && !hasFriendlyEscort) { enemyDanger = true; break; }
      }
      const safeHub = nearestServiceFacility(u, "supply", "land") ?? base;
      const farFromSafe = Math.hypot(u.x - safeHub.x, u.z - safeHub.z) > 18;
      if (enemyDanger || (!lead && !assigned && farFromSafe)) {
        u.target = null;
        u.resumeTarget = null;
        u.mode = u.hp < u.max * 0.78 ? "repair" : "retreat";
        continue;
      }
      if (!assigned) u.target = lead?.target ?? null;
      if (lead && closest > 7 && u.reserve > 0) {
        marchLandToward(u, {x:lead.x, z:lead.z + 5}, dt, cities[lead.target] ?? null);
      }
      if (u.reserve <= 0) {
        u.resumeTarget = u.target;
        u.mode = "resupply";
        u.target = null;
      }
      for (const sameFront of u.target == null ? [false] : [true, false]) {
        for (const v of units) {
          if (u.reserve <= 0) break;
          const recipientOnFront = u.target != null && unitFront(v) === u.target;
          if (v === u || !areUnitsAllied(u, v) || v.dead || v.disabled || recipientOnFront !== sameFront ||
              Math.hypot(v.x - u.x, v.z - u.z) >= (s.supplyRadius ?? 16)) continue;
          const n = Math.min(specs[v.type].ammo - v.ammo, (s.supplyRate ?? 9) * dt, u.reserve);
          if (n > 0) {
            v.ammo += n;
            u.reserve -= n;
          }
          if ((n > 0 || (s.supplyRepair && v.hp < v.max)) && (u._pulseAt ?? 0) <= time) {
            u._pulseAt = time + 0.85;
            emitSupplyPulse((u.x + v.x) * 0.5, (u.z + v.z) * 0.5, s.supplyRepair && v.hp < v.max ? "#34d399" : "#38bdf8");
          }
          if (s.supplyRepair && v.hp < v.max && u.reserve > 0.2) {
            const heal = Math.min(v.max - v.hp, s.supplyRepair * dt, u.reserve * 4);
            if (heal > 0) {
              v.hp += heal;
              u.reserve = Math.max(0, u.reserve - heal * 0.25);
            }
          }
        }
      }
    } else if (s.supplyRadius && u.type !== "truck") {
      // Multi-domain mutual allied logistics: carrier, supplyship, tanker, transportheli, transport (player <-> allies & AI <-> AI allies)
      const cap = s.supplyMax ?? 120;
      const nearFuelSource = !u.enemy && (
        Math.hypot(u.x - base.x, u.z - base.z) < 28 ||
        (s.domain === "sea" && Math.hypot(u.x - fleetHarbor.x, u.z - fleetHarbor.z) < 22) ||
        buildings.some((b) => b.hp > 0 && isBuildingPowered(b) &&
          (b.type === "refinery" || b.type === "airfield" || (s.domain === "sea" && b.type === "port")) &&
          Math.hypot(u.x - b.x, u.z - b.z) < 26)
      );
      if (!u.enemy && u.reserve < cap && nearFuelSource) {
        if (u.type === "tanker") {
          // Aerial Tanker draws directly from strategic fuelStock (produced by Refineries & undersea pipelines)
          if (fuelStock > 0) {
            const loaded = Math.min(cap - u.reserve, 22 * dt, fuelStock);
            u.reserve += loaded;
            fuelStock = Math.max(0, fuelStock - loaded);
          }
        } else if (u.type === "carrier") {
          // Carrier draws half aviation fuel from fuelStock and half ordnance from supplyStock
          const fuelPart = Math.min((cap - u.reserve) * 0.5, 10 * dt, fuelStock);
          if (fuelPart > 0) { u.reserve += fuelPart; fuelStock = Math.max(0, fuelStock - fuelPart); }
          const supPart = Math.min(cap - u.reserve, 10 * dt, supplyStock);
          if (supPart > 0) { u.reserve += supPart; supplyStock = Math.max(0, supplyStock - supPart); }
        } else if (supplyStock > 0) {
          const loaded = Math.min(cap - u.reserve, 18 * dt, supplyStock);
          u.reserve += loaded;
          supplyStock -= loaded;
        }
      } else if (u.enemy && u.reserve < cap) {
        const homeC = cities[u.guardCity];
        if (homeC && !homeC.owned && homeC.stock > 10 && Math.hypot(u.x - homeC.x, u.z - homeC.z) < 42) {
          const loaded = Math.min(cap - u.reserve, 14 * dt, homeC.stock);
          u.reserve += loaded;
          homeC.stock -= loaded * 0.5;
        }
      }
      if (u.reserve > 0) {
        const nearAllied = [
          ...queryCombatGrid(friendlyGrid, u.x, u.z, s.supplyRadius),
          ...queryCombatGrid(enemyGrid, u.x, u.z, s.supplyRadius),
        ];
        for (let vi = 0; vi < nearAllied.length && u.reserve > 0; vi++) {
          const v = nearAllied[vi];
          if (v === u || v.dead || v.disabled || !areUnitsAllied(u, v)) continue;
          if (u.type === "transport" && v.type !== "infantry" && v.type !== "aainfantry") continue;
          if (u.type === "tanker" && specs[v.type].domain !== "air") continue;
          const vSpec = specs[v.type];
          const needAmmo = (vSpec.ammo ?? 0) - v.ammo;
          if (needAmmo > 0) {
            const given = Math.min(needAmmo, s.supplyRate * dt, u.reserve);
            v.ammo += given;
            u.reserve -= given;
          }
          if (vSpec.domain === "air" && (u.type === "tanker" || u.type === "carrier")) {
            const vFuelMax = vSpec.fuelMax ?? 100;
            if ((v.fuel ?? vFuelMax) < vFuelMax && u.reserve > 0.2) {
              const fueled = Math.min(vFuelMax - (v.fuel ?? vFuelMax), 28 * dt, u.reserve * 5);
              v.fuel = (v.fuel ?? vFuelMax) + fueled;
              u.reserve = Math.max(0, u.reserve - fueled * 0.15);
              if (v.fuel > vFuelMax * 0.5) v.rtb = false;
            }
            const fCap = vSpec.flares ?? 4;
            if ((v.flares ?? fCap) < fCap && u.reserve > 0.3) {
              v.flares = Math.min(fCap, (v.flares ?? 0) + dt * 1.5);
              u.reserve = Math.max(0, u.reserve - dt * 0.3);
            }
          }
          if (u.type === "supplyship" && v.type === "carrier") {
            const cCap = vSpec.supplyMax ?? 240;
            if ((v.reserve ?? 0) < cCap && u.reserve > 0.5) {
              const xfer = Math.min(cCap - (v.reserve ?? 0), 22 * dt, u.reserve);
              v.reserve = (v.reserve ?? 0) + xfer;
              u.reserve -= xfer;
            }
          }
          if (s.supplyRepair && v.hp < v.max && u.reserve > 0.2) {
            const heal = Math.min(v.max - v.hp, s.supplyRepair * dt, u.reserve * 4);
            if (heal > 0) {
              v.hp += heal;
              u.reserve = Math.max(0, u.reserve - heal * 0.25);
            }
          }
        }
      }
    }
  }
  const reinforcements = new Map();
  for (const unit of units) {
    if (unit.enemy || unit.dead || unit.disabled || unit.mode !== "reinforce") continue;
    const target = unit.resumeTarget;
    if (!cities[target] || cities[target].owned || playerAllied(cities[target])) {
      unit.mode = "idle";
      unit.resumeTarget = null;
      continue;
    }
    if (!reinforcements.has(target)) reinforcements.set(target, []);
    reinforcements.get(target).push(unit);
  }
  for (const [target, group] of reinforcements) {
    const city = cities[target];
    if (group.length < 3) {
      for (const unit of group) {
        if (!observeProgress(unit, city, 0, 25)) continue;
        const leader = units.find((other) => !other.enemy && !other.dead && !other.disabled &&
          other.mode === "attack" && other.target === target);
        if (leader && (specs[unit.type].domain === "air" || cityIsland(unit) === cityIsland(city))) {
          Object.assign(unit, { target, mode: "attack", resumeTarget: null, formation: leader.formation, rally: false });
        } else {
          if (!attackOrders.has(target)) attackOrders.set(target, { limit: 4 });
          finishRetreat(unit);
        }
      }
      continue;
    }
    const id = ++formationId;
    const anchor = group.find((unit) => specs[unit.type].domain === "land") ?? group[0];
    formations.push({ id, t: 3, launched: false });
    for (const unit of group.slice(0, 6)) {
      unit.target = target;
      unit.mode = "attack";
      unit.formation = id;
      unit.rally = true;
      unit.rallyX = anchor.x;
      unit.rallyZ = anchor.z;
    }
  }
  money += income() * dt;
  for (let i = scoutTimers.length - 1; i >= 0; i--) {
    const s = scoutTimers[i];
    const c = cities[s.index];
    if (c.owned || c.scouted) {
      scoutTimers.splice(i, 1);
      continue;
    }
    s.t -= dt;
    if (s.t <= 0) {
      c.scouted = true;
      c.requiresRescout = false;
      c.defMesh.visible = c.fort > 0;
      notify(
        `${c.name}偵查完成：工事耐久 ${Math.ceil(c.fort)}，城鎮耐久 ${Math.ceil(c.hp)}／${c.max}。駐軍支數請看城市戰術欄。`,
      );
      scoutTimers.splice(i, 1);
      updateTarget();
    }
  }
  if (allowRaids && time - lastEnemy >= 90 && !won && !raidActive && time >= recoveryUntil) {
    lastEnemy = time;
    const garrisons = Array.from({ length: cities.length }, () => []);
    for (let i = 0; i < units.length; i++) {
      const unit = units[i];
      if (unit.enemy && !unit.dead && !unit.disabled && unit.mode === "guard" && !unit.resourceTarget &&
          specs[unit.type].domain !== "sea" && unit.guardCity != null &&
          unit.guardCity >= 0 && unit.guardCity < cities.length &&
          unit.ammo >= Math.ceil(specs[unit.type].ammo / 2)) {
        garrisons[unit.guardCity].push(unit);
      }
    }
    const sources = cities.filter((city, index) => !city.owned && !playerAllied(city) && garrisons[index].length >= 2 &&
      queryCombatGrid(friendlyGrid, city.x, city.z, 25).length === 0);
    if (sources.length) {
      const transports = new Map(units.filter((unit) => unit.enemy && !unit.dead && !unit.disabled &&
        unit.mode === "guard" && isFerry(unit)).map((unit) => [cities[unit.guardCity], unit]));
      const targets = cities.filter((city) => city.owned &&
        sources.some((origin) => cityIsland(origin) === cityIsland(city) || transports.has(origin)));
      const used = new Set();
      if (!targets.length) targets.push(base);
      for (let front = 0; front < 2 && targets.length; front++) {
        const reclaim = targets.findIndex((city) => city.formerAllianceId != null &&
          sources.some((origin) => !used.has(origin) && origin.allianceId === city.formerAllianceId &&
            (cityIsland(origin) === cityIsland(city) || transports.has(origin))));
        const destination = targets.splice(reclaim < 0 ? Math.floor(rand() * targets.length) : reclaim, 1)[0];
        const target = destination === base ? null : destination;
        const reachable = sources.filter((city) => !used.has(city) &&
          (cityIsland(city) === cityIsland(destination) || (target && transports.has(city))));
        const originals = reachable.filter((city) => destination.formerAllianceId != null &&
          city.allianceId === destination.formerAllianceId);
        const c = (originals.length ? originals : reachable).reduce((nearest, city) => !nearest ||
          Math.hypot(city.x - destination.x, city.z - destination.z) <
          Math.hypot(nearest.x - destination.x, nearest.z - destination.z) ? city : nearest, null);
        if (!c) continue;
        used.add(c);
        const squad = garrisons[c.index].filter((unit) =>
          specs[unit.type].domain === "land" && !specs[unit.type].antiAir).slice(0, 2);
        if (squad.length < 2) continue;
        const group = Math.floor(time) * 2 + front;
        if (cityIsland(c) !== cityIsland(destination)) {
          const ship = transports.get(c);
          Object.assign(ship, { mode: "ferry", ferryStage: "boarding",
            ferryDestination: target.index, raidGroup: group });
          for (const unit of squad) Object.assign(unit, { mode: "embarking", ferry: ship });
          raidActive = true;
          notify(`${c.name}的登陸艇正前往${target.name}！`);
          continue;
        }
        const ally = reachable.find((city) => !used.has(city) && citiesAllied(c, city) &&
          garrisons[city.index].length >= 3);
        const support = ally && garrisons[ally.index].find((unit) => !specs[unit.type].antiAir);
        if (support) { squad.push(support); used.add(ally); }
        for (const unit of squad) {
          unit.mode = "raid";
          unit.raidGroup = group;
          unit.target = target ? target.index : null;
        }
        raidActive = true;
        notify(target ? `${c.name}的駐軍正前往${target.name}！` : `${c.name}的駐軍正前往基地！`);
      }
    }
  }
  worldFacilities = allWorldFacilities();
  rebuildFacilitySpatialGrid(worldFacilities);
  const cellSize = COMBAT_GRID_CELL;
  let enemyInfighting = populateCombatGrids();
  for (const u of units) {
    if (u.dead || u.mode === "aboard" || u.enemy && u.type === "recovery" && u.tow ||
        u.enemy && u.hp < u.max * 0.5 && specs[u.type].domain === "land" && enemyRepairFacility(u)) continue;
    const s = specs[u.type];
    if (u.enemy && u.type === "truck" && activeSupplyStations.has(u.supplyStationId) && !u.disabled) continue;
    if (u.type === "recovery" && u.recoveryStationKey && !u.disabled &&
        !u.ferry && !u.recoveryTransport && u.mode !== "retreat") continue;
    if (u.disabled) {
      u.mesh.position.set(u.x, 0.25, u.z);
      continue;
    }
    if (s.domain === "air" && updateAirportOperations(u, s, dt)) continue;
    u.bypass = Math.max(0, (u.bypass ?? 0) - dt);
    u.cooldown -= dt;
    let nearest = null, bestTargetScore = Infinity;
    const maxRangeSq = s.range ** 2;
    const recentAttacker = (u.lastAttacker && !u.lastAttacker.dead && !u.lastAttacker.disabled &&
      time - (u.lastAttackedAt ?? -999) <= 7) ? u.lastAttacker : null;
    const assignedCityAttack = u.target != null && !!cities[u.target] &&
      (u.enemy ? u.mode === "rivalAttack" || u.mode === "raid" : u.mode === "attack" || u.mode === "suppress");
    const borderHome = unitBorderHome(u);
    const cannotHitAir = u.type === "tank" || u.type === "heavy" ||
      u.type === "artillery" || u.type === "longmissile";
    const islandGuard = aiIslandGuard(u);
    const shoreFort = pirateShoreActive(u.resourceTarget) && s.domain === "land" &&
      s.damage > 0 && !s.antiAir && cityIsland(u) === u.resourceTarget && !isProtectedBySafePassage(u)
      ? pirateShorePosition(u.resourceTarget) : null;
    if (s.damage > 0 && u.mode !== "rivalScout" && !isProtectedBySafePassage(u)) {
      const gx0 = Math.floor((u.x-s.range) / cellSize), gx1 = Math.floor((u.x+s.range) / cellSize);
      const gz0 = Math.floor((u.z-s.range) / cellSize), gz1 = Math.floor((u.z+s.range) / cellSize);
      const checkGrid = (grid) => {
        for (let gx = gx0; gx <= gx1; gx++) {
          const rowBase = (gx + 512) * 1024;
          for (let gz = gz0; gz <= gz1; gz++) {
            const bucket = grid.get(rowBase + (gz + 512));
            if (!bucket) continue;
            for (let k = 0; k < bucket.length; k++) {
              const v = bucket[k];
              if (v === u || v.dead || v.disabled || v.mode === "aboard") continue;
              const distance = (v.x - u.x) ** 2 + (v.z - u.z) ** 2;
              if (distance >= maxRangeSq || isProtectedBySafePassage(v)) continue;
              const domain = specs[v.type].domain;
              if (s.antiAir && domain !== "air" || cannotHitAir && domain === "air") continue;
              if (u.enemy !== v.enemy &&
                  (playerAllied(cities[(u.enemy ? u : v).guardCity]) ||
                    (borderHome && isProtectedNeighborPair(u, v, borderHome)))) continue;
              if ((u.allyTroop && v.enemy && v.guardCity === u.allyHome) ||
                  (v.allyTroop && u.enemy && u.guardCity === v.allyHome)) continue;
              const islandBattle = islandGuard && v.enemy && islandRivalsInCombat(u, v);
              if (v.enemy === u.enemy && !islandBattle && !rivalsInCombat(u, v) &&
                  !alliedAgainstRaid(u, v) && !alliedAgainstRaid(v, u)) continue;
              if (u.enemy && u.mode === "guard" && u.guardCity === watchtideIndex && s.domain === "sea" &&
                  !v.enemy && domain === "land" &&
                  (v.target !== watchtideIndex || !["attack", "suppress"].includes(v.mode))) continue;
              // 指定城戰線不因距離近就轉向別城守軍；仍可還擊，也要接戰目標城的增援。
              if (assignedCityAttack && v !== recentAttacker && unrelatedCityContact(v, u.target)) continue;
              if (offMissionReturnContact(u, v) || offMissionReturnContact(v, u)) continue;
              if (!allowRaids && islandGuard && !islandBattle && v !== recentAttacker) continue;
              let score = distance;
              if (v.type === "recovery" && v.recoveryStationKey && !v.tow && !v.recoveryTransport) score += maxRangeSq;
              if (v === recentAttacker) score *= 0.18;
              else if (s.domain === "sea" && domain === "sea" && specs[v.type].damage > 0) score *= 0.35;
              else if (domain === s.domain && specs[v.type].damage > 0) score *= 0.55;
              if (score < bestTargetScore) {
                bestTargetScore = score;
                nearest = v;
              }
            }
          }
        }
      };
      if (u.enemy) {
        if (!islandGuard || allowRaids || recentAttacker) checkGrid(friendlyGrid);
        if (enemyInfighting || islandGuard) checkGrid(enemyGrid);
      } else {
        checkGrid(enemyGrid);
      }
    }
    u.localEngagement = !u.enemy && nearest ? nearest : null;
    const homeDefense = !u.enemy && (hqDefenseContact || u.hqDefenseOrigin)
      ? homeDefenseOrder(u,s,cannotHitAir) : null;
    let tx = u.x,
      tz = u.z;
    let city = u.target != null ? alliedDefenseDestination(u.target) : null;
    let navalTravel = false;
    let retreatRefuge = null;
    if (!u.enemy && ["attack", "suppress"].includes(u.mode) &&
        (!city || city.owned || playerAllied(city))) {
      finishRetreat(u);
      city = null;
    }
    if (!u.enemy && !u.allyTroop && s.domain === "land" && city && !city.owned &&
        ["attack", "suppress"].includes(u.mode)) {
      const island = cityIsland(u);
      if (island && island !== cityIsland(city)) {
        if (!attackOrders.has(u.target)) attackOrders.set(u.target, { limit: 4 });
        sendToOwnedCity(u);
        city = null;
      }
    }
    if (!u.enemy && s.domain === "sea" && ["attack", "suppress"].includes(u.mode)) {
      u.rally = false;
      if (!city || city.owned) recallUnit(u);
    }
    if (u.enemy && u.mode === "raid" && (u.ammo < 1 || !units.some((unit) =>
      unit !== u && unit.enemy && !unit.dead && unit.mode === "raid" && unit.raidGroup === u.raidGroup))) {
      u.mode = "raidRetreat";
    }
    const reserveVisit = reserveVisitMovement(u, nearest);
    if (reserveVisit) {
      tx = reserveVisit.x; tz = reserveVisit.z;
    } else if (u.enemy && u.mode === "raidRetreat") {
      const home = cities[u.guardCity];
      const refuge = home && !home.owned ? home : cities.find((city) => !city.owned);
      retreatRefuge = refuge ?? null;
      const destination = s.domain === "sea" ? refuge?.navalPosition : refuge ?? { x:230, z:0 };
      const point = destination && s.domain === "sea" ? navalWaypoint(u, destination) : destination;
      tx = point?.x ?? u.x;
      tz = point?.z ?? u.z;
      navalTravel = s.domain === "sea" && !!point;
      if (destination && Math.hypot(u.x - destination.x, u.z - destination.z) < 8) {
        if (!refuge || u.guardCity == null) {
          u.dead = true;
        } else {
          u.guardCity = refuge.index;
          u.mode = "guard";
          u.raidGroup = undefined;
          u.target = null;
        }
        continue;
      }
    } else if (u.enemy && (u.mode === "rivalScout" || u.mode === "rivalAttack")) {
      if (city) {
        if (s.domain === "sea" && activeJointUnitOrder(u)) {
          const waypoint = navalWaypoint(u, city.navalPosition);
          tx = waypoint?.x ?? u.x;
          tz = waypoint?.z ?? u.z;
          navalTravel = !!waypoint;
        } else {
          tx = city.x;
          tz = city.z;
        }
        if (u.type === "infantry" && u.mode === "rivalAttack") {
          const armorLead = units.find((v) => v.enemy && !v.dead && !v.disabled && v.target === u.target &&
            v.mode === "rivalAttack" && ["tank", "heavy", "flametank", "railguntank", "apc", "ifv"].includes(v.type));
          if (armorLead) {
            const adx = armorLead.x - city.x, adz = armorLead.z - city.z;
            const ad = Math.hypot(adx, adz) || 1;
            tx = armorLead.x + (adx / ad) * 10 + u.offsetX * 0.35;
            tz = armorLead.z + (adz / ad) * 10 + u.offsetZ * 0.35;
          }
        }
      }
    } else if (u.enemy && u.mode === "alliedSupport") {
      if (!canSupportCity(city, cities[u.guardCity]) || !needsAlliedSupport(u.target)) {
        if (s.domain === "land" && city && cityIsland(city) !== cityIsland(cities[u.guardCity] ?? city) &&
            units.some((ship) => !ship.dead && ship.enemy && ship.guardCity === u.guardCity &&
              ship.ferryDestination === u.target && ship.ferryStage === "aidStandby")) continue;
        u.target = null;
        u.mode = "alliedDefenseReturn";
        continue;
      }
      if (s.domain === "sea") {
        const waypoint = navalWaypoint(u, city.navalPosition);
        tx = waypoint?.x ?? u.x;
        tz = waypoint?.z ?? u.z;
        navalTravel = !!waypoint;
      } else {
        tx = city.x + u.offsetX;
        tz = city.z + u.offsetZ;
      }
    } else if (u.enemy && u.mode === "alliedDefenseReturn") {
      const home = cities[u.guardCity];
      if (!home || home.owned || (s.domain === "land" && cityIsland(u) !== cityIsland(home))) {
        u.mode = "alliedDefenseHold";
        continue;
      }
      const berth = s.domain === "sea" ? home.navalPosition : null;
      const anchor = berth ?? guardPost(u, home);
      if (Math.hypot(anchor.x - u.x, anchor.z - u.z) < 2.2) {
        u.mode = "guard";
        continue;
      }
      const point = s.domain === "sea" ? navalWaypoint(u, anchor) : anchor;
      tx = point?.x ?? u.x;
      tz = point?.z ?? u.z;
      navalTravel = s.domain === "sea" && !!point;
    } else if (u.enemy && u.mode === "alliedDefenseHold") {
      // 等候接運時不假裝已返城；維持原地，仍可按正常規則還擊。
      tx = u.x;
      tz = u.z;
    } else if (u.enemy && u.mode === "inciteUprising") {
      if (!city?.owned || city.uprising) {
        u.mode = "guard";
        u.target = null;
        continue;
      }
      if (s.domain === "sea" && city.navalPosition) {
        const wp = navalWaypoint(u, city.navalPosition);
        tx = wp?.x ?? city.navalPosition.x;
        tz = wp?.z ?? city.navalPosition.z;
        navalTravel = !!wp;
      } else {
        tx = city.x;
        tz = city.z;
      }
    } else if (u.enemy && u.mode === "uprising") {
      if (!city?.owned) {
        u.mode = "guard";
        u.guardCity = u.target;
        u.target = null;
        continue;
      }
      tx = city.x;
      tz = city.z;
    } else if (u.enemy && u.mode === "raid" && city) {
      if (!city.owned) {
        u.mode = "raidRetreat";
        continue;
      }
      tx = city.x + u.offsetX;
      tz = city.z + u.offsetZ;
    } else if (!u.enemy && u.mode === "autonomousSupport") {
      const home = cities[u.guardCity];
      const active = city?.owned ? needsAlliedSupport(u.target) : attackOrders.has(u.target) || units.some((unit) =>
        !unit.enemy && !unit.dead && !unit.disabled && unit.target === u.target &&
        ["attack", "suppress"].includes(unit.mode));
      if (!home?.autonomous || !city || !active || needsAlliedSupport(u.guardCity)) {
        u.mode = home?.owned ? "guard" : "idle";
        u.target = null;
        continue;
      }
      tx = city.x + u.offsetX;
      tz = city.z + u.offsetZ;
    } else if (!u.enemy && u.mode === "redeploy") {
      const home = cities[u.guardCity];
      if (!home?.owned) {
        sendToOwnedCity(u);
      } else {
        tx = home.x;
        tz = home.z;
        const distance = Math.hypot(tx - u.x, tz - u.z);
        if (distance < 6 || observeProgress(u, home, distance, 12)) {
          if (distance >= 6 && (s.domain !== "land" || cityIsland(u) === cityIsland(home))) {
            u.x = home.x;
            u.z = home.z;
          }
          if (autoGarrison && s.damage > 0 && !units.some((other) => other !== u &&
              !other.enemy && !other.dead && !other.disabled && other.mode === "guard" &&
              other.guardCity === u.guardCity)) {
            postGarrison(u, u.guardCity);
          } else {
            u.mode = "idle";
            u.guardCity = undefined;
          }
        }
      }
    } else if (!u.enemy && u.mode === "guard") {
      const home = cities[u.guardCity];
      if (home?.owned) {
        const harborZ = s.domain === "sea" ? landingShore(home) + 9 : home.z;
        const anchor = guardPost(u, home, harborZ);
        const threat = home.defenseTarget;
        const defRad = threat && !threat.dead && !threat.disabled ? cityDefenseRadius(home) : 0;
        const retaliating = (home.retaliationUntil ?? 0) > time && !!threat;
        const leash = retaliating ? defRad + Math.max(20, (s.range || 16) + 6) : defRad + 6;
        const canIntercept = threat && !threat.dead && !threat.disabled && s.damage > 0 && u.ammo >= 1 &&
          (!s.antiAir || specs[threat.type].domain === "air") &&
          Math.hypot(threat.x - home.x, threat.z - home.z) <= leash &&
          (s.domain === "air"
            || (s.domain === "sea" && (specs[threat.type].domain === "sea" || Math.hypot(threat.x - home.x, threat.z - home.z) < defRad))
            || (s.domain === "land" && (specs[threat.type].domain === "air" || cityIsland(threat) === cityIsland(home))));
        if (canIntercept) {
          const distToThreat = Math.hypot(threat.x - u.x, threat.z - u.z);
          const standOff = Math.max(6, (s.range || 14) * 0.82);
          if (distToThreat > standOff) {
            tx = threat.x;
            tz = threat.z;
          } else {
            // Hold firing line inside optimal range instead of circling away
            tx = u.x;
            tz = u.z;
          }
        } else {
          ({ x: tx, z: tz } = anchor);
          if (s.domain === "sea" && (tx - u.x) ** 2 + (tz - u.z) ** 2 > 4) {
            const waypoint = navalWaypoint(u, anchor);
            if (waypoint) { tx = waypoint.x; tz = waypoint.z; navalTravel = true; }
          }
        }
        u.guardReturning = !canIntercept && (anchor.x - u.x) ** 2 + (anchor.z - u.z) ** 2 > 1;
      } else if (u.resourceTarget) {
        const isl = u.resourceTarget;
        const anchor = shoreFort ?? guardPost(u, isl);
        const islRad = Math.max(isl.rx ?? 30, isl.rz ?? 30) + 6;
        queryCombatGrid(enemyGrid, isl.x, isl.z, islRad, _playerDefCandidates);
        let threat = null, bestD2 = Infinity;
        for (let k = 0; k < _playerDefCandidates.length; k++) {
          const e = _playerDefCandidates[k];
          if (!e || e.dead || e.disabled || e.allyTroop) continue;
          const d2 = (e.x - isl.x) ** 2 + (e.z - isl.z) ** 2;
          if (d2 < islRad * islRad && d2 < bestD2) { bestD2 = d2; threat = e; }
        }
        if (threat && s.damage > 0 && u.ammo >= 1) {
          const distToThreat = Math.hypot(threat.x - u.x, threat.z - u.z);
          const standOff = Math.max(6, (s.range || 14) * 0.82);
          tx = distToThreat > standOff ? threat.x : u.x;
          tz = distToThreat > standOff ? threat.z : u.z;
        } else {
          ({ x: tx, z: tz } = anchor);
        }
        u.guardReturning = !threat && (anchor.x - u.x) ** 2 + (anchor.z - u.z) ** 2 > 1;
      } else {
        u.guardCity = undefined;
        u.mode = "idle";
      }
    } else if (u.mode === "campWork") {
      tx = u.x; tz = u.z;
    } else if (aiIslandGuard(u) && cityIsland(u) === u.resourceTarget) {
      // 攻打海盜岸防時上岸接近工事，其餘時間守住登陸點。
      const island = u.resourceTarget;
      ({ x: tx, z: tz } = shoreFort ?? island.landingPosition.inland);
      if (shoreFort && Math.hypot(u.x - tx, u.z - tz) < s.range * 0.8) {
        tx = u.x;
        tz = u.z;
      }
    } else if (u.enemy && (u.mode === "routed" ||
      (u.mode === "guard" && u.guardCity == null && u.originNation))) {
      u.mode = "routed";
      tx = u.x;
      tz = u.z;
    } else if (u.enemy && u.mode === "guard") {
      if (u.guardCity === undefined || cities[u.guardCity]?.owned) {
        let nearestCity = -1;
        let distance = Infinity;
        cities.forEach((city, index) => {
          const dist = Math.hypot(city.x - u.x, city.z - u.z);
          if (!city.owned && dist < distance) {
            nearestCity = index;
            distance = dist;
          }
        });
        u.guardCity = nearestCity;
      }
      const home = cities[u.guardCity];
      if (home && !home.owned) {
        const harbor = s.domain === "sea" ? home.navalPosition : null;
        const harborZ = harbor?.z ?? (s.domain === "sea" ? landingShore(home) + 9 : home.z);
        const campGuard = s.domain === "land" && home.facilities.some(f => isOpenLandCamp(home,f) && f.hp>0 &&
          Math.hypot(u.x-f.x,u.z-f.z)<=8);
        if ((campGuard || Math.hypot(u.x - (harbor?.x ?? home.x), u.z - harborZ) <= 13) && u.ammo < s.ammo) {
          const rounds = Math.min(s.ammo - u.ammo, Math.floor(home.stock));
          u.ammo += rounds;
          home.stock -= rounds;
        }
        const anchor = guardPost(u, home, harborZ);
        ({ x: tx, z: tz } = anchor);
        const intruder = home.patrolContact;
        if (intruder && !intruder.dead && !intruder.disabled && s.damage > 0 &&
            (!s.antiAir || specs[intruder.type].domain === "air") &&
            (s.domain === "sea"
              ? (specs[intruder.type].domain === "sea" && Math.hypot(intruder.x - home.x, intruder.z - home.z) < 58)
              : (s.domain === "air" || cityIsland(intruder) === cityIsland(home)))) {
          const dIntr = Math.hypot(intruder.x - u.x, intruder.z - u.z);
          const standOff = Math.max(6, (s.range || 14) * 0.82);
          if (dIntr > standOff) {
            tx = intruder.x;
            tz = intruder.z;
          } else {
            tx = u.x;
            tz = u.z;
          }
        }
        if (s.domain === "sea" && !intruder && (tx - u.x) ** 2 + (tz - u.z) ** 2 > 4) {
          const waypoint = navalWaypoint(u, anchor);
          if (waypoint) { tx = waypoint.x; tz = waypoint.z; navalTravel = true; }
        }
        u.guardReturning = !intruder && (anchor.x - u.x) ** 2 + (anchor.z - u.z) ** 2 > 1;
      }
    } else if (u.enemy && u.resourceTarget && u.ammo >= 1) {
      tx = u.resourceTarget.x;
      tz = u.resourceTarget.z;
    } else if (u.enemy && u.mode !== "guard" && !u.ferry && !u.ferryStage && u.ammo >= 1) {
      let b = null, distance = 22 ** 2;
      for (const facility of worldFacilities) {
        const squared = (facility.x - u.x) ** 2 + (facility.z - u.z) ** 2;
        if (squared >= distance) continue;
        b = facility;
        distance = squared;
      }
      tx = b ? b.x : base.x + 12;
      tz = s.domain === "sea" ? 175 : b ? b.z : base.z + u.offsetZ;
    } else if (u.mode === "allyReturn") {
      const home = cities[u.allyHome];
      if (!home || Math.hypot(u.x - home.x, u.z - home.z) < 7) {
        if (home) restoreAlliedTroop(u, home);
        else Object.assign(u, { mode: "idle", target: null, allyTroop: false });
      } else {
        tx = home.x;
        tz = home.z;
      }
    } else if (u.mode === "retreat") {
      if (!u.returnHub) u.returnHub = chooseReturnOutpost(u);
      const refuge = retreatDestination(u);
      const distance = refuge ? Math.hypot(refuge.x - u.x, refuge.z - u.z) : 0;
      const harbor = refuge && s.domain === "sea" ? navalWaypoint(u, refuge) : null;
      const harborStep = harbor && Math.hypot(harbor.x - u.x, harbor.z - u.z);
      retreatRefuge = refuge ? cities[refuge.cityIndex] ?? refuge : null;
      if (!refuge && !u.enemy && s.domain === "land" && cityIsland(u)) {
        tx = u.x;
        tz = u.z;
      } else if (!refuge || distance < 5) {
        finishRetreat(u);
      } else if (s.domain === "sea" && observeProgress(u, harborStep > 0.05 ? harbor : refuge,
        harborStep > 0.05 ? harborStep : distance, 12)) {
        // 受阻只重算航線，不直接移到返航港。
        u.navalRoute = null;
      } else if (s.domain !== "sea" || harbor) {
        tx = (harbor ?? refuge).x;
        tz = (harbor ?? refuge).z;
        navalTravel = !!harbor;
      }
    } else if (homeDefense) {
      tx = homeDefense.x;
      tz = homeDefense.z;
    } else if (!u.enemy && u.mode === "idle" && u.stationAnchor && !u.ferryStage) {
      const anchor = u.stationAnchor;
      const distAnchor = Math.hypot(anchor.x - u.x, anchor.z - u.z);
      const stopDist = anchor.isSubPen ? 10 : 18;
      if (distAnchor > stopDist) {
        if (s.domain === "sea") {
          const wp = navalWaypoint(u, anchor);
          if (wp) { tx = wp.x; tz = wp.z; navalTravel = true; }
        } else {
          tx = anchor.x + u.offsetX;
          tz = anchor.z + u.offsetZ;
        }
      }
    } else if (
      !u.enemy && city &&
      !city.owned &&
      !u.rally &&
      !["resupply", "repair"].includes(u.mode)
    ) {
      tx = city.x + u.offsetX;
      tz = city.z + u.offsetZ;
      if (u.type === "infantry" && !u.bypass && ["attack", "suppress"].includes(u.mode)) {
        const armorLead = units.find((v) => !v.enemy && !v.dead && !v.disabled && v.target === u.target &&
          ["tank", "heavy", "flametank", "railguntank", "apc", "ifv"].includes(v.type));
        if (armorLead) {
          const adx = armorLead.x - city.x, adz = armorLead.z - city.z;
          const ad = Math.hypot(adx, adz) || 1;
          tx = armorLead.x + (adx / ad) * 10 + u.offsetX * 0.35;
          tz = armorLead.z + (adz / ad) * 10 + u.offsetZ * 0.35;
        }
      }
      if (s.domain === "sea") {
        const position = u.type === "landing" ? city.landingPosition : city.navalPosition;
        const waypoint = navalWaypoint(u, position);
        if (waypoint && observeProgress(u, waypoint,
          Math.hypot(waypoint.x - u.x, waypoint.z - u.z), 12)) {
          u.navalRoute = null;
          recallUnit(u);
          city = null;
          tx = u.x;
          tz = u.z;
        } else if (waypoint) {
          tx = waypoint.x;
          tz = waypoint.z;
          navalTravel = true;
        } else {
          // Hold offshore combat station to fight enemy fleets & bombard coastal targets instead of auto-recalling!
          const angle = time * 0.18 + u.offsetX;
          const holdR = u.type === "landing" ? 2 : 8;
          tx = position.x + Math.cos(angle) * holdR;
          tz = position.z + Math.sin(angle) * holdR;
          if (Math.hypot(position.x - u.x, position.z - u.z) > 28) {
            const retryWp = navalWaypoint(u, position);
            if (retryWp) { tx = retryWp.x; tz = retryWp.z; navalTravel = true; }
          }
        }
      }
    }
    if (u.enemy && u.mode === "raid" && s.domain !== "sea" && !u.bypass) {
      const partner = units.find((unit) => unit !== u && unit.enemy && !unit.dead &&
        unit.mode === "raid" && unit.raidGroup === u.raidGroup && specs[unit.type].domain !== "sea");
      if (partner && Math.hypot(u.x - partner.x, u.z - partner.z) > 14 &&
          Math.hypot(tx - u.x, tz - u.z) < Math.hypot(tx - partner.x, tz - partner.z)) {
        tx = u.x;
        tz = u.z;
      }
    }
    if (u.rally) {
      tx = (u.rallyX ?? base.x + 10) + u.offsetX;
      tz = (u.rallyZ ?? base.z) + u.offsetZ;
    }
    const contested = !u.enemy && city && !city.owned && city.hp <= 1 && city.fort <= 0 &&
      ["attack", "suppress"].includes(u.mode) && !u.rally && !s.antiAir && s.domain !== "sea" &&
      units.find((unit) => !unit.disabled && hostileCityDefender(unit, city));
    if (contested && !nearest) {
      tx = contested.x;
      tz = contested.z;
    }
    const home = cities[u.guardCity];
    const marching = !!reserveVisit || u.mode !== "guard" || !home || Math.hypot(home.x - u.x, home.z - u.z) > 18;
    let detour = homeDefense && homeDefense !== u
      ? landAvoidanceWaypoint(u,tx,tz)
      : marching && (!u.rally || s.domain === "land") && !navalTravel && !u.ferryStage &&
      Math.hypot(tx - u.x, tz - u.z) > 1 && cityAvoidanceWaypoint(u, tx, tz, retreatRefuge, reserveVisit?.dest);
    if (detour) {
      tx = detour.x;
      tz = detour.z;
      u.progressWatch = null;
    }
    const marchX = tx;
    const marchZ = tz;
    const engagingCity = city && (u.enemy
      ? u.mode === "rivalAttack" && city.owned && city.hp > 0 && !s.antiAir && s.damage > 0 &&
        Math.hypot(city.x - u.x, city.z - u.z) < s.range
      : !contested && !city.owned && !u.rally && !s.antiAir && s.damage > 0 &&
        Math.hypot(city.x - u.x, city.z - u.z) < s.range + (s.domain === "sea" ? 0 : 4));
    const closingForSuppression = s.domain === "land" && u.mode === "suppress" &&
      !u.rally && !s.antiAir && s.damage > 0 && city?.fort > 0 && !engagingCity;
    const passingRetaliation = assignedCityAttack && !!city && !!nearest && !engagingCity &&
      unrelatedCityContact(nearest, city.index);
    const advancing = s.domain === "land" && city && (u.enemy
      ? u.mode === "rivalAttack"
      : !u.enemy && !city.owned && ["attack", "suppress"].includes(u.mode)) &&
      (u.rally || closingForSuppression || passingRetaliation || (!nearest && !engagingCity));
    if (advancing && !u.enemy && !contested && !detour &&
        !cityAvoidanceWaypoint(u, city.x, city.z) &&
        observeProgress(u, city, Math.hypot(city.x - u.x, city.z - u.z), 20)) {
      // 無進展時只清除快取並維持命令，讓下一幀從真實位置重算；不可跳到射程內或直接撤掉目標。
      u.groundRoute = null;
      u.landAvoidance = null;
      u.cityAvoidance = null;
      u.advanceWatch = null;
      u.bypass = 0;
      u.routeRetryNotice = { target: u.target, mode: u.mode, x: u.x, z: u.z, until: time + 8 };
    }
    if (advancing && !u.bypass) {
      const distance = u.rally ? Math.hypot(marchX - u.x, marchZ - u.z) :
        Math.hypot(city.x - u.x, city.z - u.z);
      const watch = u.advanceWatch;
      if (!watch || watch.target !== u.target || watch.rally !== u.rally) {
        u.advanceWatch = { target: u.target, rally: u.rally, time, distance };
      } else if (time - watch.time >= 4) {
        if (distance > 2 && watch.distance - distance < 1.5) {
          for (const member of units) {
            if (member !== u && (!u.formation || member.formation !== u.formation ||
              member.enemy || member.dead || member.disabled ||
              member.target !== u.target || member.mode !== u.mode ||
              specs[member.type].domain !== "land")) continue;
            member.bypass = 12;
            member.stallClock = 0;
            member.advanceWatch = null;
          }
        } else {
          Object.assign(watch, { time, distance });
        }
      }
    } else {
      u.advanceWatch = null;
    }
    if (
      city &&
      !u.rally &&
      s.domain !== "sea" &&
      u.formation
    ) {
      const fMembers = formationSquadMap.get(u.formation) ?? [];
      const squad = [];
      let hasOtherCombatant = false;
      for (let fi = 0; fi < fMembers.length; fi++) {
        const v = fMembers[fi];
        if (v.dead || v.disabled || specs[v.type].damage <= 0) continue;
        if (v !== u) hasOtherCombatant = true;
        if (v.target === u.target && (v.mode === "attack" || v.mode === "suppress") &&
            specs[v.type].domain !== "sea") squad.push(v);
      }
      if (squad.length < 2 && !hasOtherCombatant) {
        u.mode = "retreat";
        u.target = null;
        city = null;
        tx = base.x;
        tz = base.z;
      } else if (s.domain === "land" && !u.bypass && !detour && squad.length) {
        // 空軍按自己的任務航點前進；返航補給的僚機不把其他飛機拉離航線。
        const peers = squad.filter((v) => specs[v.type].domain === s.domain);
        const cx = peers.reduce((a, v) => a + v.x, 0) / Math.max(1, peers.length),
          cz = peers.reduce((a, v) => a + v.z, 0) / Math.max(1, peers.length);
        if (peers.length > 1 && Math.hypot(u.x - cx, u.z - cz) > 9) {
          tx = cx;
          tz = cz;
        }
      }
    }
    if (!detour && !u.rally && !navalTravel && !u.ferryStage && (tx !== marchX || tz !== marchZ)) {
      detour = cityAvoidanceWaypoint(u, tx, tz, retreatRefuge);
      if (detour) {
        tx = detour.x;
        tz = detour.z;
      }
    }
    let d = Math.hypot(tx - u.x, tz - u.z);
    let fighting = !u.rally && (!!nearest || engagingCity);
    // 只有實際可射擊的敵方設施才會讓突擊隊停下；城際軍隊不對原駐地設施停火。
    if (!fighting && !assignedCityAttack && u.enemy && u.mode === "raid" && allowRaids && s.damage > 0 && !s.antiAir &&
        worldFacilities.some((b) => b.hp > 0 && (b.cityIndex == null || cities[b.cityIndex]?.owned) &&
          (b.x - u.x) ** 2 + (b.z - u.z) ** 2 < s.range ** 2)) fighting = true;
    if (
      !u.rescueBerthExit &&
      (!fighting || passingRetaliation || (closingForSuppression && u.mode === "suppress") ||
        (detour && !engagingCity) || navalTravel || u.mode === "raidRetreat" || u.mode === "alliedDefenseReturn" ||
        (!u.enemy && u.mode === "retreat")) &&
      d > 1 &&
      !["resupply", "repair"].includes(u.mode) &&
      u.type !== "recovery" &&
      (u.type !== "truck" || u.mode === "retreat" || u.mode === "redeploy")
    ) {
      const step = Math.min(d, s.speed * dt);
      let vx = (tx - u.x) / d,
        vz = (tz - u.z) / d;
      if (s.domain === "land" && (homeDefense || !(u.bypass > 0))) {
        const steered = steerLandUnit(u, vx, vz, step);
        vx = steered.vx;
        vz = steered.vz;
      }
      if (s.domain === "land" && !homeDefense && !u.bypass) {
        const progress = d - Math.hypot(tx - u.x - vx * step, tz - u.z - vz * step);
        u.stallClock = progress < step * 0.1 || step === 0
          ? (u.stallClock ?? 0) + dt
          : 0;
        if (u.stallClock >= 1.8) {
          u.bypass = advancing ? 10 : 4;
          u.stallClock = 0;
          vx = (tx - u.x) / d;
          vz = (tz - u.z) / d;
        }
      }
      const isInfantry = u.type === "infantry" || u.type === "aainfantry";
      const isHeavyArmor = ["tank", "heavy", "flametank", "railguntank", "artillery", "mlrs", "longmissile", "sam"].includes(u.type);
      const turnRate = s.domain === "air"
        ? (["heli", "attackheli", "transportheli", "gunship"].includes(u.type) ? 4.0 : 2.6)
        : s.domain === "sea"
          ? (["carrier", "cruiser", "ssbn"].includes(u.type) ? 1.25 : 2.0)
          : isInfantry ? 8.5 : isHeavyArmor ? 3.2 : 4.6;
      let moveThrottle = 1;
      u._turnDelta = 0;
      if (vx !== 0 || vz !== 0) {
        const desiredYaw = Math.atan2(vx, vz) + Math.PI;
        const turned = turnToward(u.mesh.rotation.y, desiredYaw, turnRate * dt);
        u.mesh.rotation.y = turned.angle;
        u._turnDelta = turned.delta;
        if (s.domain === "land" && !isInfantry && Math.abs(turned.diff) > 0.45) {
          moveThrottle = Math.max(0.12, Math.cos(turned.diff));
        }
      }
      const effStep = step * moveThrottle;
      if (s.domain === "land" && !marching) u.landAvoidance = null;
      advanceUnit(u, vx * effStep, vz * effStep);
    } else {
      u.stallClock = 0;
      u._turnDelta = 0;
    }
    u.mesh.position.set(
      u.x,
      s.domain === "air"
        ? (u.altitude ?? 10) + (u.flightState === "refuel" ? 0 : Math.sin(time * 2 + u.offsetX) * 0.22)
        : s.domain === "sea"
          ? -0.4 + Math.sin(time + u.offsetX) * 0.08
          : 0.25,
      u.z,
    );
    const moving =
      Math.hypot(u.x - (u.animX ?? u.x), u.z - (u.animZ ?? u.z)) > 0.001;
    u.animX = u.x;
    u.animZ = u.z;
    const turnTilt = clamp((u._turnDelta ?? 0) / Math.max(0.008, dt) * 0.22, -0.42, 0.42);
    if (s.domain === "air") {
      u.mesh.rotation.z += (turnTilt - u.mesh.rotation.z) * Math.min(1, dt * 6);
      if (["heli", "attackheli", "transportheli", "gunship"].includes(u.type) && u.flightState === "cruise") {
        const heliPitch = moving ? -0.14 : 0;
        u.mesh.rotation.x += (heliPitch - u.mesh.rotation.x) * Math.min(1, dt * 5);
      }
    } else if (s.domain === "sea") {
      const wavePitch = Math.sin(time * 1.4 + u.offsetX) * 0.035;
      const waveRoll = Math.cos(time * 1.1 + u.offsetZ) * 0.04 + turnTilt * 0.25;
      u.mesh.rotation.x += (wavePitch - u.mesh.rotation.x) * Math.min(1, dt * 4);
      u.mesh.rotation.z += (waveRoll - u.mesh.rotation.z) * Math.min(1, dt * 4);
    } else {
      const isInf = u.type === "infantry" || u.type === "aainfantry";
      const targetPitch = moving && !isInf ? Math.sin(time * 10 + u.offsetX) * 0.025 : 0;
      const targetRoll = moving && !isInf ? Math.cos(time * 8 + u.offsetZ) * 0.02 : 0;
      u.mesh.rotation.x += (targetPitch - u.mesh.rotation.x) * Math.min(1, dt * 8);
      u.mesh.rotation.z += (targetRoll - u.mesh.rotation.z) * Math.min(1, dt * 8);
      if (moving && isInf) u.mesh.position.y = 0.25 + Math.abs(Math.sin(time * 11 + (u.offsetX ?? 0))) * 0.12;
    }
    if (u._animCached !== u.mesh) {
      u._animCached = u.mesh;
      const ch = u.mesh.children;
      let rotors = null, limbs = null;
      for (let ci = 0; ci < ch.length; ci++) {
        const o = ch[ci];
        if (o.userData.rotor) (rotors ??= []).push(o);
        if (o.userData.limb) (limbs ??= []).push(o);
      }
      u._rotors = rotors;
      u._limbs = limbs;
    }
    if (u._rotors) {
      const rotY = time * 24;
      for (let ri = 0; ri < u._rotors.length; ri++) u._rotors[ri].rotation.y = rotY;
    }
    if (u._limbs) {
      for (let li = 0; li < u._limbs.length; li++) {
        const o = u._limbs[li];
        o.rotation.x = moving ? Math.sin(time * 11 + o.userData.phase) * 0.5 : 0;
      }
    }
    if (
      u.cooldown <= 0 &&
      u.ammo >= 1 &&
      !u.rally &&
      !(u.enemy && u.ferryStage && u.raidGroup != null &&
        (!allowRaids || u.ferryStage === "pickup" || u.ferryStage.startsWith("return"))) &&
      !["resupply", "repair", "raidRetreat"].includes(u.mode)
    ) {
      const suppressingFort = u.mode === "suppress" && engagingCity && city.fort > 0;
      const siegeFacility = !nearest && assignedCityAttack ? localSiegeFacility(u,city) : null;
      if (nearest && !suppressingFort) {
        const victim = nearest;
        u.lastCombatAt = time;
        const launchedDuringRaid = u.enemy && (u.mode === "raid" || !!u.ferryStage && u.raidGroup != null);
        const rivalry = rivalsInCombat(u, victim);
        const islandRivalry = islandGuard && islandRivalsInCombat(u, victim);
        u.ammo--;
        projectile(
          scratchFrom.copy(u.mesh.position).add(muzzleOffset),
          victim.mesh.position.clone(),
          u.enemy ? "#ef9372" : "#eff6ae",
          () => {
            if (!victim.dead && (u.enemy === victim.enemy || !playerAllied(cities[(u.enemy ? u : victim).guardCity])) &&
                (!rivalry || rivalEngagementActive(rivalry, u, victim)) &&
                (!islandRivalry || islandRivalsInCombat(u, victim) === islandRivalry) &&
                (!launchedDuringRaid || (allowRaids && (u.mode === "raid" ||
                  u.raidGroup != null && u.ferryStage && u.ferryStage !== "pickup" && !u.ferryStage.startsWith("return"))))) {
              const vetDmg = u.vet === 2 ? 1.3 : u.vet === 1 ? 1.15 : 1;
              const cmdGrid = u.enemy ? enemyGrid : friendlyGrid;
              const cmdBuff = u.type !== "infantry" && queryCombatGrid(cmdGrid, u.x, u.z, 20)
                .some((a) => !a.dead && !a.disabled && a.type === "infantry" && areUnitsAllied(u, a)) ? 1.15 : 1;
              damageUnit(
                victim,
                s.damage * vetDmg * cmdBuff * combatMultiplier(u.type, victim.type) * (u.enemy ? Math.pow(1.14, -upgradeLevel) : 1),
                u,
              );
              if (rivalEngagementActive(rivalry, u, victim)) rivalry.lastExchange = time;
            }
          },
        );
        const vetReload = u.vet === 2 ? 0.82 : u.vet === 1 ? 0.9 : 1;
        let cmdReload = 1;
        if (u.type !== "infantry") {
          const cmdGrid = u.enemy ? enemyGrid : friendlyGrid;
          const hasCmd = queryCombatGrid(cmdGrid, u.x, u.z, 24)
            .some((a) => !a.dead && !a.disabled && a.type === "infantry" && areUnitsAllied(u, a));
          if (hasCmd) {
            cmdReload = 0.88;
          } else if (!u.enemy && ["attack", "suppress"].includes(u.mode) && activePlayerFrontCount() >= 3) {
            cmdReload = 1.12;
          } else if (u.enemy && ["rivalAttack", "raid"].includes(u.mode) && rivalMissions.size >= 3) {
            cmdReload = 1.12;
          }
        }
        u.cooldown = (s.reload ?? (u.type === "apc" ? 0.65 : 1.3)) * vetReload * cmdReload;
      } else if (shoreFort && Math.hypot(u.x - shoreFort.x, u.z - shoreFort.z) < s.range) {
        const island = u.resourceTarget;
        u.ammo--;
        u.lastCombatAt = time;
        u.cooldown = s.reload ?? 1.3;
        projectile(u.mesh.position, _projB.set(shoreFort.x, 2, shoreFort.z), "#eff6ae", () => {
          if (!pirateShoreActive(island)) return;
          island.pirateShoreHp = Math.max(0, (island.pirateShoreHp ?? PIRATE_SHORE_HP) - s.damage);
          if (!island.pirateShoreHp) logBattle(`${island.name}的海盜岸防已被登陸部隊擊破。`, "resource", island);
          if (selectedResourceIsland === island) updateTarget();
        });
      } else if (siegeFacility) {
        fireAtSiegeFacility(u,city,siegeFacility,s);
      } else if (
        !u.enemy &&
        city &&
        !city.owned &&
        fighting &&
        !s.antiAir &&
        s.damage > 0
      ) {
        const target = city;
        u.lastCombatAt = time;
        u.ammo--;
        projectile(
          scratchFrom.copy(u.mesh.position).add(muzzleOffset),
          _projB.set(city.x, 2, city.z),
          "#edf2b0",
          () => {
            if (target.owned || playerAllied(target)) return;
            target.lastFortAssaultAt = time;
            if (target.fort > 0) {
              const fortFactor = u.type === "bomber" ? 1.45 : (u.type === "artillery" || u.type === "longmissile" || s.domain === "sea") ? 1.3 : u.type === "infantry" ? 0.55 : 1;
              target.fort = Math.max(
                0,
                target.fort - s.damage * fortFactor * (suppressingFort ? 1.8 : 0.65),
              );
              if (target.fort === 0) {
                target.defMesh.visible = false;
                explode(target.x, 1, target.z);
                notify(`${target.name}防禦設施已摧毀，守軍工事加成解除。`);
              }
            } else {
              target.hp -= s.damage * 0.75;
              if (target.hp <= 0) capture(target);
            }
          },
        );
        u.cooldown = s.reload ?? 1.3;
      } else if (u.enemy && ["raid", "rivalAttack"].includes(u.mode) && city &&
          (city.owned || (u.mode === "rivalAttack" && activeJointUnitOrder(u))) && !s.antiAir &&
          s.damage > 0 && Math.hypot(city.x - u.x, city.z - u.z) < s.range) {
        const target = city;
        u.lastCombatAt = time;
        const jointOp = activeJointUnitOrder(u);
        const rivalMission = u.mode === "rivalAttack" ? activeJointRivalMission(u) : null;
        const rivalStrike = rivalMission?.phase === "attack" && rivalMission.target === u.target &&
          target.index === u.target;
        if (u.mode === "rivalAttack" && !rivalStrike) continue;
        u.ammo--;
        projectile(
          scratchFrom.copy(u.mesh.position).add(muzzleOffset),
          _projB.set(target.x, 2, target.z),
          "#ef9372",
          () => {
            if (u.mode === "raid" ? !allowRaids || u.mode !== "raid" || !target.owned
              : !rivalStrike || activeJointRivalMission(u) !== rivalMission ||
                (jointOp ? !allianceAttackTargetEligible(u.allianceOrderId, target.index) : !target.owned)) return;
            if (rivalStrike) rivalMission.lastExchange = time;
            reactToOwnedCityHit(target, u);
            if (rivalStrike && target.fort > 0) {
              target.alliedDefenseDamageUntil = time + 15;
              target.fort = Math.max(0, target.fort - s.damage * 0.65);
              if (!target.fort) target.defMesh.visible = false;
              return;
            }
            target.alliedDefenseDamageUntil = time + 15;
            target.hp -= s.damage * 0.75;
            if (target.hp > 0) return;
            if (units.some((unit) => !unit.enemy && !unit.dead && !unit.disabled &&
                specs[unit.type].damage > 0 && Math.hypot(unit.x - target.x, unit.z - target.z) < 13)) {
              target.hp = 1;
              return;
            }
            if (rivalStrike && units.some((unit) => unit.enemy === !target.owned && !unit.dead && !unit.disabled &&
                specs[unit.type].damage > 0 && unit.guardCity === target.index)) {
              target.hp = 1;
              return;
            }
            if (s.domain !== "land" || Math.hypot(u.x - target.x, u.z - target.z) >= s.range + 4) {
              target.hp = 1;
              return;
            }
            occupyForCity(target.index, u);
            if (rivalStrike && !jointOp) rivalMissions.delete(rivalMission.source);
          },
        );
        u.cooldown = 1.3;
      } else if (u.enemy && !playerAllied(cities[u.guardCity]) && s.damage > 0 && !s.antiAir && !aiIslandGuard(u) &&
          ((!assignedCityAttack && u.mode === "raid" && allowRaids && fighting) || u.mode === "guard")) {
        const raid = u.mode === "raid";
        const defendedCity = cities[u.guardCity];
        const b = nearestEnemyFacilityTarget(u, s.range, raid, defendedCity);
        if (b) {
          u.lastCombatAt = time;
          u.ammo--;
          projectile(
            u.mesh.position.clone(),
            // 城市內設施的模型座標屬於父城市；命中點要用戰場座標。
            _projB.set(b.x, (b.mesh.position.y ?? 0) + 1, b.z),
            "#ef9372",
            () => {
              if (b.hp <= 0 || (raid ? !allowRaids || u.mode !== "raid" : defendedCity.owned || protectsFacility(b))) return;
              if (cities[b.cityIndex]?.owned) {
                cities[b.cityIndex].alliedDefenseDamageUntil = time + 15;
                reactToOwnedCityHit(cities[b.cityIndex], u);
              }
              if (b.type === "hq") {
                hqDefenseDamageUntil = time + HQ_DEFENSE_DAMAGE_SECONDS;
                hqDefenseAttacker = u;
              }
              applyFacilityCombatDamage(b, s.damage * Math.pow(1.14, -upgradeLevel) * (raid && protectsFacility(b) ? 0.45 : 1));
              if (b.type === "hq" && campaignDefeated()) showDefeat();
            },
          );
          u.cooldown = 1.5;
        }
      }
    }
  }
  for (const carrier of [...units])
    if (
      !carrier.enemy &&
      carrier.type === "carrier" &&
      !carrier.dead && !carrier.disabled && !carrier.rally &&
      ["attack", "suppress"].includes(carrier.mode) &&
      cities[carrier.target] && !cities[carrier.target].owned &&
      Math.hypot(carrier.x - cities[carrier.target].x, carrier.z - cities[carrier.target].z) <= specs.carrier.aircraftRange &&
      !carrier.unloaded &&
      friendlyCount() + combatTrainingCount() + 2 <= armyLimit() && recruits >= 2
    ) {
      recruits -= 2;
      carrier.unloaded = true;
      for (let j = 0; j < 2; j++) {
        const jet = addUnit("jet", false, carrier.x + j * 2, carrier.z);
        if (jet) {
          jet.mode = carrier.mode;
          jet.target = carrier.target;
          jet.formation = carrier.formation;
          jet.launchCarrier = carrier;
          startAirportDeparture(jet, carrierAirBase(carrier));
        }
      }
      notify("航母艦載機已升空，支援聯合作戰。");
    }
  for (const u of [...units]) {
    if (
      u.enemy ||
      u.dead ||
      u.disabled ||
      u.rally ||
      u.unloaded ||
      !["attack", "suppress"].includes(u.mode) ||
      !transportTypes.has(u.type) ||
      u.target === null
    )
      continue;
    const c = cities[u.target];
    const berth = c && u.type === "landing" ? c.landingPosition : null;
    const inRange = c && (u.type === "landing"
      ? berth && Math.hypot(berth.x - u.x, berth.z - u.z) < 8
      : Math.hypot(c.x - u.x, c.z - u.z) < 20);
    if (
      c &&
      !c.owned &&
      inRange &&
      !transportCapacityMessage()
    ) {
      recruits -= 3;
      u.unloaded = true;
      const dropZ = berth ? berth.inland.z : c.z + 12;
      for (let i = 0; i < 3; i++) {
        const v = addUnit(
          "infantry",
          false,
          berth ? berth.inland.x + (i - 1) * 2 : u.x + (i - 1) * 2,
          dropZ + i,
        );
        if (v) {
          v.target = u.target;
          v.mode = u.mode;
          v.formation = u.formation;
        }
      }
      notify("運輸單位已部署 3 個實體步兵班。");
    }
  }
  let fortPower;
  const getFortPower = () => (fortPower ??= computePowerAllocation().poweredSet);
  for (const c of cities) {
    c.stock = Math.min(cityStockCap(c), c.stock + 0.25 * dt);
    advanceFortRepair(c, dt, getFortPower);
    if (c.owned) continue;
    if (c.fort <= 0 || playerAllied(c)) continue;
    c.cooldown = (c.cooldown ?? 0) - dt;
    if (c.cooldown <= 0) {
      let victim = null,
        distSq = Infinity;
      const maxRange = c.advancedDefense ? 30 : 16;
      const nearTargets = queryCombatGrid(friendlyGrid, c.x, c.z, maxRange);
      for (let ti = 0; ti < nearTargets.length; ti++) {
        const u = nearTargets[ti];
        if (isProtectedBySafePassage(u) || isProtectedNeighborContact(c, u)) continue;
        const dx = c.x - u.x, dz = c.z - u.z;
        const d2 = dx * dx + dz * dz;
        const range = c.advancedDefense ? (specs[u.type].domain === "air" ? 30 : 20) : 16;
        if (d2 < range * range && d2 < distSq) {
          distSq = d2;
          victim = u;
        }
      }
      const dist = victim ? Math.sqrt(distSq) : Infinity;
      if (victim && c.stock >= 1) {
        const hostile = cityHostileActive(c);
        const tooClose = dist < 18;
        if (!hostile && tooClose) provokeCity(c, 35);
        const fullEngage = hostile || tooClose;
        c.stock--;
        const v = victim;
        const baseDmg = c.advancedDefense
          ? (specs[v.type].domain === "air" ? 30 : 22)
          : (specs[v.type].domain === "air" ? 14.4 : 18);
        projectile(
          _projA.set(c.x, 3, c.z),
          v.mesh.position,
          fullEngage ? "#ed9d7c" : "#fde047",
          () => damageUnit(v, fullEngage ? baseDmg : baseDmg * 0.28),
        );
        if (!fullEngage) {
          if ((c.lastWarnLog ?? -99) + 25 < time) {
            c.lastWarnLog = time;
            logBattle(`${c.name} 對過境部隊發出警戒射擊（未全面開戰）`, "warn", c);
          }
          c.cooldown = 12;
        } else {
          c.cooldown = c.fort > 0 ? 1.1 : 1.8;
        }
      }
    }
  }
  updateDefensiveFacilities(worldFacilities, dt);
  for (let i = buildings.length - 1; i >= 0; i--) {
    const facility = buildings[i];
    if (facility.hp > 0 || facility.type === "hq") continue;
    if (!isRebuildableFacility(facility.type)) {
      scene.remove(facility.mesh);
      buildings.splice(i, 1);
      continue;
    }
    if (facility.rebuildRemaining == null) continue;
    if ((facility.rebuildCheckAt ?? 0) <= time) {
      facility.rebuildPaused = !!baseRebuildBlock(facility);
      facility.rebuildCheckAt = time + 0.5;
    }
    if (facility.rebuildPaused) continue;
    facility.rebuildRemaining = Math.max(0,facility.rebuildRemaining - dt);
    if (facility.rebuildRemaining > 0) continue;
    facility.rebuildRemaining = undefined;
    facility.hp = facility.max;
    completeFacilityRebuild(facility);
    logBattle(`${facilityCombatName(facility)}已原址重建。`, "resource", facility);
    save();
  }
  for (const facility of allCityFacilities()) if (facility.hp <= 0) facility.mesh.visible = false;
  for (let i = units.length - 1; i >= 0; i--)
    if (units[i].dead) {
      if (units[i].ferryStage) releaseFerry(units[i], units.filter((unit) => unit.ferry === units[i]));
      releaseTow(units[i]);
      scene.remove(units[i].mesh);
      units.splice(i, 1);
    }
  for (let i = shots.length - 1; i >= 0; i--) {
    const p = shots[i];
    p.t += dt;
    const r = Math.min(1, p.t / p.duration);
    p.mesh.position.lerpVectors(p.start, p.end, r);
    if (p.seaSkim) {
      p.mesh.position.y = -0.15;
    } else {
      p.mesh.position.y += Math.sin(r * Math.PI) * (p.arcHeight ?? 1.4);
    }
    if (p.trailColor && effects.length < 96 && !p._trailSpawned && r > 0.35 && r < 0.75) {
      p._trailSpawned = true;
      const puff = acquirePooledMesh(effectMeshPool, p.trailColor);
      puff.scale.setScalar(p.seaSkim ? 0.34 : 0.42);
      puff.position.copy(p.mesh.position);
      effects.push({ mesh: puff, vx: 0, vy: p.seaSkim ? 0.15 : 1.1, vz: 0, t: p.seaSkim ? 0.35 : 0.28 });
    }
    if (r >= 1) {
      p.hit();
      releasePooledMesh(shotMeshPool, p.mesh);
      shots.splice(i, 1);
    }
  }
  // Rising dark smoke & embers above cities under heavy siege (<65% HP or uprising) within camera view
  if (time >= (updateSiegeSmokeNext ?? 0)) {
    updateSiegeSmokeNext = time + 1.15;
    for (let ci = 0; ci < cities.length && effects.length < 92; ci++) {
      const c = cities[ci];
      if (!c.uprising && c.hp >= c.max * 0.65) continue;
      if ((c.x - focus.x) ** 2 + (c.z - focus.z) ** 2 > 280 * 280) continue;
      const smoke = acquirePooledMesh(effectMeshPool, c.hp < c.max * 0.35 ? "#ea580c" : "#374151");
      smoke.scale.setScalar(1.15);
      smoke.position.set(c.x + (rand() - 0.5) * 6, 3.2, c.z + (rand() - 0.5) * 6);
      effects.push({ mesh: smoke, vx: (rand() - 0.5) * 1.4, vy: 3.4, vz: (rand() - 0.5) * 1.4, t: 1.35 });
    }
  }
  for (let i = effects.length - 1; i >= 0; i--) {
    const p = effects[i];
    p.t -= dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    p.vy -= 10 * dt;
    p.mesh.scale.multiplyScalar(Math.max(0.1, 1 - dt * 1.5));
    if (p.t <= 0) {
      releasePooledMesh(effectMeshPool, p.mesh);
      effects.splice(i, 1);
    }
  }
  if (time - lastSave > 5) {
    lastSave = time;
    save();
  }
  if (time - lastUI > 0.3) {
    lastUI = time;
    updateUI();
  }
}
let navigation = null;
let last = performance.now(),
  acc = 0,
  frames = 0,
  perf = 0,
  lastBattleRender = -Infinity;
const dock = $(".dock");
const labelProjection = new THREE.Vector3();
const cityFrustum = new THREE.Frustum();
const cityViewProjection = new THREE.Matrix4();
const missionPanel = $(".mission");
const tacticsPanel = $(".target");
function updateDockClearance() {
  const dockTop = dock.getBoundingClientRect().top;
  const missionTop = missionPanel.offsetTop;
  const panelRoom = Math.max(0, dockTop - missionTop - 8);
  $("#app").style.setProperty("--mission-right", (missionPanel.offsetLeft + missionPanel.offsetWidth + 10) + "px");
  missionPanel.style.setProperty("--mission-top", missionTop + "px");
  $("#app").style.setProperty("--dock-clearance", Math.max(0, innerHeight - dockTop) + "px");
  missionPanel.style.setProperty("--mission-room", panelRoom + "px");
  const tacticsRoom = Math.max(48, dockTop - tacticsPanel.offsetTop - 56);
  tacticsPanel.style.setProperty("--tactics-room", tacticsRoom + "px");
}
new ResizeObserver(() => {
  cityLabelsDirty = true;
  updateDockClearance();
}).observe(dock);
// 鏡頭外的城鎮和遠景街景暫離繪圖樹；仍保留同一物件、城市資料與地圖按鈕。
function setCityRenderAttachment(parent, group, visible) {
  group.visible = visible;
  if (visible) {
    if (group.parent !== parent) parent.add(group);
  } else if (group.parent === parent) {
    parent.remove(group);
  }
}
function updateStrategicCityPins() {
  if (!strategicCityPins?.visible) return;
  const color = new THREE.Color();
  let dirty = false;
  for (let i = 0; i < cities.length; i++) {
    const c = cities[i];
    const next = i === selected && !selectedResourceIsland ? 0x93d2f5
      : c.owned ? 0xd9ee91 : playerAllied(c) ? 0x7ed9b3 : 0xf2cbb1;
    if (strategicCityPinColors[i] === next) continue;
    strategicCityPinColors[i] = next;
    strategicCityPins.setColorAt(i, color.setHex(next));
    dirty = true;
  }
  if (dirty) strategicCityPins.instanceColor.needsUpdate = true;
}
function showStrategicCityPins(active) {
  if (active && !strategicCityPins) {
    strategicCityPins = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), cities.length);
    strategicCityPins.name = "strategic-city-pins";
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < cities.length; i++) {
      const c = cities[i], size = c.name.includes("首") ? 12 : 9;
      matrix.makeScale(size, 2, size);
      matrix.setPosition(c.x, 3, c.z);
      strategicCityPins.setMatrixAt(i, matrix);
    }
    strategicCityPins.instanceMatrix.needsUpdate = true;
    strategicCityPins.computeBoundingSphere();
    scene.add(strategicCityPins);
  }
  if (strategicCityPins) strategicCityPins.visible = active;
  if (active) updateStrategicCityPins();
}
function positionCityLabels() {
  cityLabelsDirty = false;
  camera.updateMatrixWorld();
  cityViewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  cityFrustum.setFromProjectionMatrix(cityViewProjection);
  const fullOverview = overviewActive && $("#app").classList.contains("battlefield-only");
  const bottom = fullOverview ? innerHeight - 48 : dock.offsetTop - 15;
  const width = innerWidth, height = innerHeight;
  const lowDetail = qualityMode === 1 || (qualityMode === 0 && autoLow);
  // 全圖只略過遠距離看不清的樹群。地形、城鎮、部隊標記與戰局照常；
  // 拉回近景後同一幀恢復原畫質設定，不改渲染解析度或任何模擬步進。
  const strategicOverview = worldCampaign && overviewActive && zoom > 2200;
  showStrategicCityPins(strategicOverview);
  for (const batch of vegetationBatches) batch.visible = !strategicOverview && (!lowDetail || zoom <= 260);
  for (const { mesh, detailed, economical } of terrainSurfaceMaterials) {
    mesh.material = lowDetail ? economical : detailed;
  }
  const wideOverview = !overviewActive && zoom > 1800;
  const selectedPort = focusedHarborCity === selected && !selectedResourceIsland
    ? cities[focusedHarborCity]?.harborOutpost?.post : null;
  if (selectedPort && !overviewActive && zoom < 480) {
    const p = labelProjection.set(selectedPort.x, 7, selectedPort.z).project(camera);
    const x = (p.x * .5 + .5) * width, y = (-p.y * .5 + .5) * height;
    focusedHarborLabel.hidden = p.z < -1 || p.z > 1 || x < 0 || x > width || y < 92 || y > height - 18;
    if (!focusedHarborLabel.hidden) {
      focusedHarborLabel.style.left = `${clamp(x, 79, width - 79)}px`;
      focusedHarborLabel.style.top = `${clamp(y, 112, Math.max(120, bottom - 18))}px`;
    }
  } else focusedHarborLabel.hidden = true;
  for (let i = 0; i < islandEntries.length; i++) {
    const entry = islandEntries[i];
    entry.group.visible = cityFrustum.intersectsSphere(entry.bounds);
  }
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (!b.bounds) continue;
    const inView = cityFrustum.intersectsSphere(b.bounds);
    b.mesh.visible = b.hp > 0 && inView;
    if (b.foundation) b.foundation.visible = inView;
  }
  for (let i = 0; i < cities.length; i++) {
    const c = cities[i];
    const inView = cityFrustum.intersectsSphere(c.bounds);
    // 全圖用合批城標代替縮成幾個像素的立體街廓；原城名與點選仍用原資料。
    setCityRenderAttachment(scene, c.mesh, inView && !strategicOverview);
    setCityRenderAttachment(c.mesh, c.streetDetails, inView && !strategicOverview && zoom <= (lowDetail ? 140 : 260) &&
      (c.x - focus.x) ** 2 + (c.z - focus.z) ** 2 <= zoom ** 2);
    const p = labelProjection.set(c.x, 7, c.z).project(camera);
    const x = (p.x * 0.5 + 0.5) * width;
    const y = (-p.y * 0.5 + 0.5) * height;
    const priority = i === selected || c.owned || c.activeFront || c.raidTarget ||
      allianceOffer === i || playerAllied(c) || c.name.includes("首") || c.name.includes("新都");
    c.label.style.left = x + "px";
    c.label.style.top = y + "px";
    c.label.style.display =
      p.z > 1 || y < 100 || y > bottom || (wideOverview && !priority) ? "none" : "";
  }
  for (let i = 0; i < resourceIslands.length; i++) {
    const isl = resourceIslands[i];
    if (!isl.label) continue;
    const p = labelProjection.set(isl.x, 5, isl.z).project(camera);
    const x = (p.x * 0.5 + 0.5) * width;
    const y = (-p.y * 0.5 + 0.5) * height;
    isl.label.style.left = x + "px";
    isl.label.style.top = y + "px";
    isl.label.style.display = p.z > 1 || y < 100 || y > bottom ? "none" : "";
  }
}
// v0.7.7 Atmosphere Lighting Presets (Day / Sunset / Night)
const ATMOSPHERE_PRESETS = [
  { id: "day", icon: "☀", label: "晴朗日間", clear: "#4a7486", fog: "#5e8797", hemiSky: "#d8eef8", hemiGnd: "#3a4d40", hemiInt: 1.65, sunCol: "#fff4dc", sunInt: 2.38, rimCol: "#8ab8ce", rimInt: 0.58, seaCol: "#2b6075", exposure: 1.06 },
  { id: "sunset", icon: "🌅", label: "黃金黃昏", clear: "#5a4957", fog: "#7b5c5b", hemiSky: "#ffcda3", hemiGnd: "#3b2c2a", hemiInt: 1.45, sunCol: "#ffad66", sunInt: 2.55, rimCol: "#9978a8", rimInt: 0.65, seaCol: "#2d4c61", exposure: 1.02 },
  { id: "night", icon: "🌙", label: "星夜作戰", clear: "#101c28", fog: "#152536", hemiSky: "#5f82b5", hemiGnd: "#162028", hemiInt: 0.92, sunCol: "#9ec2f0", sunInt: 1.25, rimCol: "#43638a", rimInt: 0.48, seaCol: "#142a3a", exposure: 0.94 },
];
let atmosphereIdx = 0;
function applyAtmosphere(idx = atmosphereIdx, announce = false) {
  atmosphereIdx = ((idx % ATMOSPHERE_PRESETS.length) + ATMOSPHERE_PRESETS.length) % ATMOSPHERE_PRESETS.length;
  const p = ATMOSPHERE_PRESETS[atmosphereIdx];
  renderer.setClearColor(p.clear);
  renderer.toneMappingExposure = p.exposure;
  if (scene.fog) scene.fog.color.set(p.fog);
  hemiLight.color.set(p.hemiSky);
  hemiLight.groundColor.set(p.hemiGnd);
  hemiLight.intensity = p.hemiInt;
  sun.color.set(p.sunCol);
  sun.intensity = p.sunInt;
  rimLight.color.set(p.rimCol);
  rimLight.intensity = p.rimInt;
  seaDetailedMat.color.set(p.seaCol);
  const btn = $("#lightingtoggle");
  if (btn) {
    btn.textContent = p.icon;
    btn.title = `目前氛圍：${p.label}（點擊或按 M 切換日間 / 黃昏 / 星夜）`;
  }
  if (announce) notify(`已切換戰場氛圍：${p.label}`);
}
$("#lightingtoggle")?.addEventListener("click", () => applyAtmosphere(atmosphereIdx + 1, true));

// v0.7.7 3D Tactical Selection Ring for clicked buildings
const selectedBuildingRing = new THREE.Mesh(
  new THREE.RingGeometry(3.4, 4.15, 32),
  new THREE.MeshBasicMaterial({ color: "#38bdf8", transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
);
selectedBuildingRing.rotation.x = -Math.PI / 2;
selectedBuildingRing.position.y = 0.24;
selectedBuildingRing.visible = false;
scene.add(selectedBuildingRing);
// v0.8.1 3D City Outermost-Building Convex Hull Defense Perimeter (LineLoop)
const defenseRadiusRingGeo = new THREE.BufferGeometry();
const defenseRadiusRing = new THREE.LineLoop(
  defenseRadiusRingGeo,
  new THREE.LineBasicMaterial({ color: "#4ade80", transparent: true, opacity: 0.65, depthWrite: false })
);
defenseRadiusRing.position.y = 0.32;
defenseRadiusRing.visible = false;
let lastDefenseRingKey = "";
scene.add(defenseRadiusRing);


// v0.7.7 Zero-Alloc Pooled Naval Wakes & Aircraft Contrails
const TRAIL_POOL_SIZE = 140;
const trailGeo = new THREE.CircleGeometry(0.65, 8);
trailGeo.rotateX(-Math.PI / 2);
const trailPool = Array.from({ length: TRAIL_POOL_SIZE }, () => {
  const matT = new THREE.MeshBasicMaterial({ color: "#e6f6ff", transparent: true, opacity: 0, depthWrite: false });
  const mesh = new THREE.Mesh(trailGeo, matT);
  mesh.visible = false;
  scene.add(mesh);
  return { mesh, mat: matT, age: 0, maxAge: 1, baseScale: 1, grow: 1 };
});
let trailCursor = 0;
let trailSpawnAccum = 0;
function emitTrail(x, y, z, baseScale, maxAge, grow, colorHex) {
  const item = trailPool[trailCursor];
  trailCursor = (trailCursor + 1) % TRAIL_POOL_SIZE;
  item.age = 0;
  item.maxAge = maxAge;
  item.baseScale = baseScale;
  item.grow = grow;
  item.mat.color.set(colorHex);
  item.mat.opacity = 0.42;
  item.mesh.position.set(x, y, z);
  item.mesh.scale.setScalar(baseScale);
  item.mesh.visible = true;
}
function animateBuildings(dt) {
  if (zoom > 920) return;
  const alloc = computePowerAllocation();
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (b.hp <= 0 || !b.mesh?.visible) continue;
    if (!b._animParts) {
      b._animParts = [];
      b.mesh.traverse((o) => { if (o.userData?.bAnim) b._animParts.push(o); });
    }
    if (!b._animParts.length) continue;
    const active = (powerCosts[b.type] ?? 0) <= 0 || alloc.poweredSet.has(b);
    for (let k = 0; k < b._animParts.length; k++) {
      const part = b._animParts[k];
      const kind = part.userData.bAnim;
      if (kind === "radar") {
        if (active) part.rotation.y += dt * 1.45;
      } else if (kind === "sat") {
        if (active) part.rotation.y += dt * 0.55;
      } else if (kind === "flare") {
        part.visible = active;
        if (active) {
          const fl = 0.85 + 0.35 * Math.sin(time * 14 + i * 2.1);
          part.scale.set(0.42 * fl, 0.65 * (0.8 + 0.45 * Math.cos(time * 11 + i)), 0.42 * fl);
        }
      } else if (kind === "core") {
        const pulse = active ? 0.92 + 0.14 * Math.sin(time * 3.8 + i) : 0.72;
        part.scale.set(0.75 * pulse, 1.15, 0.75 * pulse);
      }
    }
  }
}
function updateBattleTrails(dt) {
  for (let i = 0; i < TRAIL_POOL_SIZE; i++) {
    const item = trailPool[i];
    if (!item.mesh.visible) continue;
    item.age += dt;
    if (item.age >= item.maxAge) {
      item.mesh.visible = false;
      continue;
    }
    const f = item.age / item.maxAge;
    item.mesh.scale.setScalar(item.baseScale * (1 + f * item.grow));
    item.mat.opacity = (1 - f) * 0.38;
  }
  if (zoom > 950) return;
  trailSpawnAccum += dt;
  if (trailSpawnAccum < 0.09) return;
  trailSpawnAccum = 0;
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.dead || u.disabled || !u.mesh.visible || u.mode === "idle" || u.mode === "aboard") continue;
    if (u.mode === "guard" && !u.guardReturning && time - (u.lastCombatAt ?? -Infinity) >= 6) continue;
    const s = specs[u.type];
    if (!s) continue;
    if (s.domain === "sea") {
      const sz = u.type === "carrier" ? 1.8 : u.type === "cruiser" || u.type === "troopship" ? 1.25 : 0.85;
      emitTrail(u.x, -0.82, u.z, sz, 1.35, 1.9, "#d8f3ff");
    } else if (s.domain === "air" && u.type !== "heli" && u.type !== "attackheli" && u.type !== "transportheli") {
      emitTrail(u.x, u.mesh.position.y - 0.1, u.z, 0.55, 0.95, 1.3, "#f1f5f9");
    }
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = Math.max(0, (now - last) / 1000);
  const dt = Math.min(elapsed, 0.1);
  last = now;
  battleAudio?.setPaused(paused || document.hidden);
  if (document.hidden) return;
  const densityChanged = devicePixelRatio !== renderDensity;
  if (densityChanged) updateRenderResolution();
  const battlePaused = paused || campaignDefeated();
  if (!battlePaused) {
    const tick = 1 / 30;
    const maxSteps = simSpeed === 3 ? 11 : simSpeed === 2 ? 8 : 6;
    // Preserve the partial tick, while limiting catch-up after slow frames.
    acc += Math.min(elapsed * simSpeed, maxSteps * tick);
    let steps = 0;
    while (acc >= tick && steps < maxSteps) {
      simulation(tick);
      acc -= tick;
      steps++;
    }
    advanceWideReturnPatrols();
    toastTime -= dt;
    if (toastTime <= 0) $("#toast").style.opacity = 0;
  }
  if (keys.size && !navigation?.isActive()) {
    const dx =
        (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) -
        (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0),
      dz =
        (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) -
        (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0);
    const length = Math.hypot(dx, dz);
    const rot = (keys.has("KeyE") ? 1 : 0) - (keys.has("KeyQ") ? 1 : 0);
    if (rot) {
      yaw += rot * 1.45 * dt;
      cameraUpdate();
    }
    if (length) {
      const speed = 90 * (keys.has("ShiftLeft") || keys.has("ShiftRight") ? 2.5 : 1);
      const distance = speed * dt * Math.max(0.6, zoom / 155) / length;
      focus.x = clamp(focus.x + (dx * Math.cos(yaw) + dz * Math.sin(yaw)) * distance, mapBounds.minX, mapBounds.maxX);
      focus.z = clamp(focus.z + (dz * Math.cos(yaw) - dx * Math.sin(yaw)) * distance, mapBounds.minZ, mapBounds.maxZ);
      cameraUpdate();
    }
  }
  const galleryActive = navigation?.isActive();
  const viewChanged = cityLabelsDirty || densityChanged;
  if (!galleryActive && cityLabelsDirty) positionCityLabels();
  if (facilityCombatMarks.size) positionFacilityCombatMarks(now,galleryActive);
  if (battlePaused || galleryActive) {
    frames = 0;
    perf = 0;
  } else if (qualityMode === 0 && autoLow < 2) {
    frames++;
    perf += elapsed;
    if (perf >= 4) {
      if (frames / perf < (autoLow === 0 ? 28 : 18)) {
        autoLow++;
        applyQuality();
        notify(autoLow === 1
          ? "已自動降低解析度並停用陰影。"
          : "幀率仍偏低，已進一步降低渲染解析度。");
      }
      frames = 0;
      perf = 0;
    }
  }
  if (navigation?.render(now)) {
    lastBattleRender = -Infinity;
    return;
  }
  if (battlePaused && !viewChanged && now - lastBattleRender < 80) return;
  updateBars();
  updateStrategicCityPins();
  if (!battlePaused) {
    seaTex.offset.x = (seaTex.offset.x + dt * 0.014) % 1;
    seaTex.offset.y = (seaTex.offset.y + dt * 0.005) % 1;
    islandFoamMat.opacity = 0.22 + 0.14 * Math.sin(time * 1.35);
    ringOuter.rotation.z += dt * 0.55;
    updateBattleTrails(dt);
    animateBuildings(dt);
    if (selectedBuilding && selectedBuilding.hp > 0 && buildings.includes(selectedBuilding)) {
      selectedBuildingRing.visible = true;
      selectedBuildingRing.position.set(selectedBuilding.x, 0.24, selectedBuilding.z);
      const pulse = 1 + 0.08 * Math.sin(time * 4.5);
      const bScale = selectedBuilding.type === "airfield" ? 2.1 : 1.0;
      selectedBuildingRing.scale.setScalar(pulse * bScale);
    } else {
      selectedBuildingRing.visible = false;
    }
    const selCity = !selectedResourceIsland ? cities[selected] : null;
    if (selCity?.owned && !overviewActive && zoom < 950) {
      const { hull, key } = cityDefenseHull(selCity);
      const ringKey = `city:${selCity.index}:${key}`;
      if (ringKey !== lastDefenseRingKey && hull.length >= 3) {
        const verts = new Float32Array(hull.length * 3);
        for (let hi = 0; hi < hull.length; hi++) {
          verts[hi * 3] = hull[hi].x;
          verts[hi * 3 + 1] = 0;
          verts[hi * 3 + 2] = hull[hi].z;
        }
        defenseRadiusRingGeo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
        defenseRadiusRingGeo.computeBoundingSphere();
        lastDefenseRingKey = ringKey;
      }
      defenseRadiusRing.visible = hull.length >= 3;
      defenseRadiusRing.position.set(selCity.x, 0.32, selCity.z);
      const underAlert = !!selCity.defenseTarget;
      defenseRadiusRing.material.color.set(underAlert ? "#f97316" : "#4ade80");
      defenseRadiusRing.material.opacity = underAlert ? (0.55 + 0.28 * Math.sin(time * 6)) : 0.52;
    } else {
      defenseRadiusRing.visible = false;
    }
    for (let i = 0; i < cities.length; i++) {
      const c = cities[i];
      if (c.mesh.visible && c.flag) c.flag.rotation.y = Math.sin(time * 2.6 + i) * 0.18;
    }
  }
  renderer.render(scene, camera);
  lastBattleRender = now;
}
addEventListener("resize", () => {
  cityLabelsDirty = true;
  updateDockClearance();
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  if (overviewActive) {
    zoom = overviewZoom();
    cameraUpdate(true);
  }
  updateRenderResolution();
  renderer.setSize(innerWidth, innerHeight);
});
addEventListener("beforeunload", save);
addEventListener("pagehide", save);
function resetFrameTiming() {
  last = performance.now();
  acc = 0;
  frames = 0;
  perf = 0;
}
addEventListener("pageshow", (event) => {
  if (event.persisted) resetFrameTiming();
});
document.addEventListener("visibilitychange", () => {
  resetFrameTiming();
  battleAudio?.setPaused(paused || document.hidden);
  if (document.hidden) {
    resetCameraInput();
    save();
  }
}); // Batch the static terrain and vegetation by geometry and material: hundreds of tiles become a handful of draw calls.
const groundCanvas = document.createElement("canvas");
groundCanvas.width = groundCanvas.height = 512;
const gc = groundCanvas.getContext("2d");
gc.fillStyle = "#949a82";
gc.fillRect(0, 0, 512, 512);
for (let i = 0; i < 90; i++) {
  const gx = rand() * 512, gy = rand() * 512, gr = 18 + rand() * 54;
  const grad = gc.createRadialGradient(gx, gy, 2, gx, gy, gr);
  const bright = i % 2 === 0;
  grad.addColorStop(0, bright ? "rgba(182,190,152,0.16)" : "rgba(72,80,58,0.15)");
  grad.addColorStop(1, "rgba(128,136,110,0)");
  gc.fillStyle = grad;
  gc.beginPath();
  gc.arc(gx, gy, gr, 0, Math.PI * 2);
  gc.fill();
}
gc.strokeStyle = "rgba(255,255,240,0.045)";
gc.lineWidth = 1.5;
for (let r = 36; r < 250; r += 34) {
  gc.beginPath();
  gc.arc(256, 256, r, 0, Math.PI * 2);
  gc.stroke();
}
for (let i = 0; i < 16000; i++) {
  const v = 96 + Math.floor(rand() * 88);
  gc.fillStyle =
    "rgba(" + v + "," + (v + 4) + "," + Math.floor(v * 0.84) + ",0.22)";
  gc.fillRect(rand() * 512, rand() * 512, 1 + rand() * 3, 1 + rand() * 3);
}
const groundTex = new THREE.CanvasTexture(groundCanvas);
groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
groundTex.repeat.set(10, 10);
const biomeLandMats = {};
for (const [key, pal] of Object.entries(BIOME_PALETTES)) {
  const detailed = mat(pal.land);
  detailed.map = groundTex;
  detailed.roughness = 0.92;
  detailed.needsUpdate = true;
  const economical = new THREE.MeshBasicMaterial({ color: detailed.color, map: groundTex });
  biomeLandMats[key] = { detailed, economical };
}
const seaEcoMat = new THREE.MeshBasicMaterial({ color: seaDetailedMat.color, map: seaDetailedMat.map });
terrain.updateMatrixWorld(true);
const batches = new Map();
const vegetationBatches = [];
const terrainSurfaceMaterials = [
  { mesh: seaMesh, detailed: seaDetailedMat, economical: seaEcoMat },
  ...islandMeshes.map((mesh) => {
    const pair = biomeLandMats[mesh.userData.biome] || biomeLandMats.archipelago;
    return { mesh, detailed: pair.detailed, economical: pair.economical };
  }),
];
terrain.traverse((o) => {
  if (!o.isMesh) return;
  const key = o.geometry.uuid + o.material.uuid;
  let b = batches.get(key);
  if (!b) {
    b = {
      geometry: o.geometry,
      material: o.material,
      matrices: [],
      vegetation: o.parent.userData.vegetation === true,
    };
    batches.set(key, b);
  }
  b.matrices.push(o.matrixWorld.clone());
});
terrain.clear();
for (const b of batches.values()) {
  const inst = new THREE.InstancedMesh(
    b.geometry,
    b.material,
    b.matrices.length,
  );
  b.matrices.forEach((m, i) => inst.setMatrixAt(i, m));
  inst.castShadow = !b.vegetation;
  inst.receiveShadow = true;
  inst.computeBoundingSphere();
  terrain.add(inst);
  if (b.vegetation) vegetationBatches.push(inst);
}
// 先完成遊戲狀態初始化，再讀檔；補配守軍必須等讀檔結果。
try {
  if (invalidCampaignJSON) throw new Error("本機存檔格式不正確");
  loadCampaignState(initialCampaign);
} catch {
  notify("存檔無法讀取，已建立新戰役。");
}
if (!upgradedGarrisons || loadedCityCount < cities.length) {
  for (const [index, city] of cities.entries()) {
    const newCity = index >= loadedCityCount;
    if (city.owned || (!newCity && upgradedGarrisons) || (!newCity && loadedCampaign && !units.some((unit) =>
      unit.enemy && unit.guardCity === index))) continue;
    const frontUnit = index === 18 ? "heavy" : index === 19 || index % 3 === 0 ? "apc" : "tank";
    const roster = newCity ? [frontUnit, "infantry"] : [];
    if (index >= 4 && index < legacyCityCount) roster.push(index % 2 === 0 ? "aa" : "heavy");
    if (city.name.includes("首")) roster.push("interceptor");
    if ([7, 15, 16].includes(index)) roster.push("attackheli");
    if ((worldCampaign ? city.port && index < 20 : [12, 14, 16, 17, 18, 19].includes(index))) roster.push(
      index >= 16 && index !== 19 ? "destroyer" : "ship");
    if ((index >= 20 && index < 36) || index >= 60) {
      roster.push(index % 2 ? "heavy" : "aa", "attackheli");
      if (worldCampaign ? city.port : city.name.includes("港")) roster.push("destroyer");
    }
    roster.forEach((type, slot) => {
      const seaUnit = specs[type].domain === "sea";
      const x = seaUnit ? (worldCampaign ? city.navalPosition.x : city.x) : city.x - 6 + slot * 4;
      const z = seaUnit ? (worldCampaign ? city.navalPosition.z : landingShore(city) + 9) : city.z + 4;
      const unit = addUnit(type, true, x, z);
      if (unit) {
        unit.mode = "guard";
        unit.guardCity = index;
        startAirportDeparture(unit, city.airBase);
      }
    });
  }
}
for (const [index, city] of cities.entries()) {
  if (index < 4 || city.owned || (reinforcedGarrisons && index < loadedCityCount) ||
      (loadedCampaign && index < loadedCityCount &&
        !units.some((unit) => unit.enemy && unit.guardCity === index))) continue;
  const type = city.name.includes("首") ? "heavy" : index % 4 === 0 ? "apc"
    : index % 4 === 1 ? "artillery" : index % 4 === 2 ? "tank" : "attackheli";
  const unit = addUnit(type, true, city.x + 5, city.z - 6);
  if (unit) {
    Object.assign(unit, { mode: "guard", guardCity: index });
    startAirportDeparture(unit, city.airBase);
  }
}
for (const [index, city] of cities.entries()) {
  if (city.owned || !(worldCampaign ? city.port : city.name.includes("港")) || (coastalFerriesProvisioned && index < loadedCityCount) ||
      units.some((unit) => unit.enemy && unit.guardCity === index && isFerry(unit))) continue;
  const ship = addUnit("landing", true, city.landingPosition.x, city.landingPosition.z);
  if (ship) Object.assign(ship, { mode: "guard", guardCity: index });
}
for (const [index, city] of cities.entries()) if (!city.reserveRoster) seedCityReserve(index);
const unitPanel = document.createElement("div");
unitPanel.id = "unitpanel";
unitPanel.hidden = true;
document.querySelector("#app").append(unitPanel);
let inspected = null;
unitPanel.innerHTML = '<button aria-label="關閉">×</button><b></b><br><span id="unit-origin"></span><br><span></span><br><span></span>';
const [unitName, unitOrigin, unitStatus, unitStats] = unitPanel.querySelectorAll("b, span");
const isFriendlyAlly = (unit) => unit.allyTroop || !unit.enemy && unit.autonomousHome != null ||
  unit.enemy && playerAllied(cities[unit.guardCity]);
function unitAffiliation(unit) {
  const home = cities[unit.allyHome ?? unit.guardCity ?? unit.originCity ?? unit.reserveCity];
  const faction = unit.autonomousHome != null && !unit.enemy ? "自治軍"
    : isFriendlyAlly(unit) ? "我方盟軍" : unit.enemy ? "敵軍" : "玩家部隊";
  const alliance = home?.allianceId != null ? `聯盟：${allianceLabel(home)}` : "";
  const supporting = ["alliedSupport", "autonomousSupport"].includes(unit.mode) ||
    unit.allyTroop && unit.mode === "attack";
  const target = supporting ? cities[unit.target] : null;
  const source = home ? `${home.index === unit.allyHome ? "派出城市" :
    home.index === unit.guardCity ? "駐地" : "所屬城市"}：${home.name}`
    : unit.enemy ? "來源：未明" : "歸屬：我方指揮中心（無指定城市）";
  const visit = unit.reserveVisit;
  const stop = visit ? alliedDefenseDestination(visit.cityIndex) : null;
  const joint = activeJointUnitOrder(unit);
  const jointTarget = joint ? cities[joint.targetIndex] : null;
  const reserveStatus = jointTarget ? `聯軍命令：攻打 ${jointTarget.name}` :
    stop ? (visit.dwellUntil != null ? `和平巡訪：停留 ${stop.name}` : `和平巡訪：前往 ${stop.name}`) : "";
  return [faction, alliance, source, target && `支援${target.name}`, reserveStatus].filter(Boolean).join(" · ");
}
function inspectUnit(unit) {
  if (!unit) return;
  inspected = unit;
  unitPanel.hidden = false;
}
unitPanel.querySelector("button").onclick = () => {
  inspected = null;
  unitPanel.hidden = true;
};
const ups = document.createElement("style");
ups.textContent =
  "#unitpanel{position:absolute;bottom:280px;left:32px;background:#142326f2;padding:12px 16px;border:1px solid #ffffff30;font-size:12px;line-height:1.9;max-width:290px}#unitpanel[hidden]{display:none}#unitpanel b{color:#d9ee91}#unitpanel button{float:right;border:0;margin-left:18px}@media(max-width:560px){#unitpanel{bottom:247px;left:12px;font-size:11px;max-width:250px}}";
document.head.append(ups);
renderer.domElement.addEventListener("click", (e) => {
  if (dragged) return;
  if (dragged || placement) return;
  pointer.set(
    (e.clientX / innerWidth) * 2 - 1,
    (-e.clientY / innerHeight) * 2 + 1,
  );
  ray.setFromCamera(pointer, camera);
  const hits = ray.intersectObjects(
    units.filter((u) => u.mesh.visible).map((u) => u.mesh),
    true,
  );
  if (hits.length) {
    let o = hits[0].object;
    while (o.parent && o.parent !== scene) o = o.parent;
    inspectUnit(units.find((u) => u.mesh === o));
  }
});
const statusNames = {
  redeploy: "返回己方城市",
  idle: "待命",
  attack: "協同進攻",
  suppress: "壓制工事",
  resupply: "撤退補給",
  repair: "撤退維修",
  disabled: "失去動力 · 等待救援",
  retreat: "撤退",
  raid: "敵軍突擊",
  uprising: "城市叛軍",
  alliedSupport: "盟友援軍",
  alliedDefenseReturn: "協防結束，返抵駐地途中",
  alliedDefenseHold: "留在原島，等待接運",
  allyReturn: "盟軍返航",
  autonomousSupport: "自治城市援軍",
  ferry: "海運陸軍",
  embarking: "前往登船",
  aboard: "已登船",
  rivalScout: "城際偵查",
  rivalAttack: "城際出擊",
  guard: "城市駐防",
  reinforce: "整補完成 · 等待援軍集結",
};
const healthBG = new THREE.MeshBasicMaterial({ color: "#25342d" }),
  healthGreen = new THREE.MeshBasicMaterial({ color: "#bfda89" }),
  healthRed = new THREE.MeshBasicMaterial({ color: "#d98e72" }),
  barGeo = new THREE.PlaneGeometry(1, 1);
const alliedHealthMaterial = new THREE.MeshBasicMaterial({ color: "#38d770" });
let [healthBackgrounds, friendlyHealth, enemyHealth, alliedHealth] =
  [healthBG, healthGreen, healthRed, alliedHealthMaterial].map((material) => {
    const batch = new THREE.InstancedMesh(barGeo, material, 128);
    batch.count = 0;
    batch.frustumCulled = false;
    batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(batch);
    return batch;
  });
const healthBatches = [healthBackgrounds, friendlyHealth, enemyHealth, alliedHealth];
const barTransform = new THREE.Object3D();
const barOffset = new THREE.Vector3();
const transportTypes = new Set(["landing", "transport", "transportheli"]);
function transportCapacityMessage() {
  if (recruits < 3) return "需要 3 名預備役";
  if (friendlyCount() + combatTrainingCount() + 3 > armyLimit()) return "等待 3 支部隊名額";
  return "";
}
function transportStatus(unit) {
  if (unit.mode === "campWork") return "執行城邦營地工程";
  if (unit.ferryStage) return unit.ferryStage.startsWith("return") ? "沿航線返回基地"
    : `${unit.ferryStage === "pickup" ? "接回陸軍" : "運輸目的地"}：${(resourceIslands[unit.ferryIsland] ?? cities[unit.ferryDestination])?.name ?? "未知"}`;
  if (!transportTypes.has(unit.type) || unit.enemy) return "";
  if (unit.unloaded) return "已卸載 · 返回基地整備";
  return transportCapacityMessage() || "可部署 3 支步兵";
}
function serviceStatus(unit) {
  if (unit.mode !== "repair" && unit.mode !== "resupply") return "";
  const spec = specs[unit.type];
  const repair = unit.mode === "repair";
  const depot = nearestServiceFacility(unit, repair ? "repair" : "supply", spec.domain);
  if (!depot) return "無可用整補設施";
  const position = depot;
  const distance = Math.hypot(position.x - unit.x, position.z - unit.z);
  if (distance > 4) return "前往整補設施";
  if (!isBuildingPowered(depot)) return "此設施缺電停機";
  if (unit.hp < unit.max * 0.95 && money <= 0) return "等待維修資金";
  if (supplyStock <= 0 && (unit.ammo < Math.max(1, Math.ceil(spec.ammo / 3)) && spec.ammo > 0 ||
      unit.type === "truck" && !repair && unit.reserve < 24)) return "等待彈藥庫存";
  return repair ? "正在維修" : "正在補給";
}
const unitModelBatches = new Map();
// 全圖以陣營色標示同一批部隊，聚焦戰區時恢復原模型與血條。
const overviewMarkGeometry = new THREE.PlaneGeometry(1, 1);
const overviewMarkMaterial = new THREE.MeshBasicMaterial({
  color: 0xffffff, depthWrite: false, side: THREE.DoubleSide,
});
const overviewMarkPose = new THREE.Object3D(), overviewMarkColor = new THREE.Color();
const overviewHiddenMeshes = new WeakMap();
let overviewUnitMarks;

function restoreOverviewUnitMesh(mesh) {
  const parts = overviewHiddenMeshes.get(mesh);
  if (!parts) return;
  for (const [part, visible] of parts) part.visible = visible;
  overviewHiddenMeshes.delete(mesh);
}

function drawOverviewUnitMark(unit) {
  const mesh = unit.mesh;
  if (!overviewHiddenMeshes.has(mesh)) {
    const parts = mesh.children.map((part) => [part, part.visible]);
    overviewHiddenMeshes.set(mesh, parts);
    for (const [part] of parts) part.visible = false;
  }
  if (!overviewUnitMarks) {
    overviewUnitMarks = new THREE.InstancedMesh(overviewMarkGeometry, overviewMarkMaterial, 256);
    overviewUnitMarks.count = 0;
    overviewUnitMarks.frustumCulled = false;
    overviewUnitMarks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(overviewUnitMarks);
  } else if (overviewUnitMarks.count === overviewUnitMarks.instanceMatrix.count) {
    const colors = overviewUnitMarks.instanceColor;
    overviewUnitMarks = growUnitBatch(overviewUnitMarks, overviewUnitMarks.count + 1);
    overviewUnitMarks.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(overviewUnitMarks.instanceMatrix.count * 3), 3);
    overviewUnitMarks.instanceColor.array.set(colors.array);
    overviewUnitMarks.instanceColor.setUsage(THREE.DynamicDrawUsage);
  }
  const domain = specs[unit.type].domain;
  overviewMarkPose.position.copy(mesh.position);
  overviewMarkPose.position.y += 3;
  overviewMarkPose.quaternion.copy(camera.quaternion);
  overviewMarkPose.scale.set(domain === "sea" ? 11 : 8, domain === "air" ? 8 : 5, 1);
  overviewMarkPose.updateMatrix();
  overviewMarkColor.set(unit.disabled ? "#8b8279" :
    isFriendlyAlly(unit) ? "#38d770" : unit.enemy ? "#d98e72" : "#bfda89");
  const index = overviewUnitMarks.count++;
  overviewUnitMarks.setMatrixAt(index, overviewMarkPose.matrix);
  overviewUnitMarks.setColorAt(index, overviewMarkColor);
  if (!index) overviewUnitMarks.instanceColor.setUsage(THREE.DynamicDrawUsage);
}

const lowUnitMaterials = new Map();
const unitFrustum = new THREE.Frustum();
const unitViewProjection = new THREE.Matrix4();
const modelBounds = new THREE.Sphere();
function batchUnitModel(unit, useBatch) {
  let parts = unit.meshParts;
  if (unit.meshPartsRoot !== unit.mesh) {
    unit.meshPartsRoot = unit.mesh;
    unit._matX = undefined;
    parts = unit.mesh.children.filter((child) => child.isMesh);
    for (let i = 0; i < parts.length; i++) {
      if (!parts[i].geometry.boundingSphere) parts[i].geometry.computeBoundingSphere();
    }
    unit.meshParts = parts;
  }
  if (useBatch) {
    const pos = unit.mesh.position;
    const rot = unit.mesh.rotation;
    const animated = (unit._rotors?.length || unit._limbs?.length) && unit._matAnimationTime !== time;
    if (unit._matX !== pos.x || unit._matY !== pos.y || unit._matZ !== pos.z ||
        unit._matRX !== rot.x || unit._matRY !== rot.y || unit._matRZ !== rot.z || animated) {
      unit.mesh.updateMatrixWorld(true);
      unit._matX = pos.x; unit._matY = pos.y; unit._matZ = pos.z;
      unit._matRX = rot.x; unit._matRY = rot.y; unit._matRZ = rot.z;
      unit._matAnimationTime = time;
    }
  }
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    part.visible = !useBatch;
    if (!useBatch) continue;
    modelBounds.copy(part.geometry.boundingSphere).applyMatrix4(part.matrixWorld);
    if (!unitFrustum.intersectsSphere(modelBounds)) continue;
    let batch = unitModelBatches.get(part.geometry);
    if (!batch) {
      const source = part.material;
      let material = lowUnitMaterials.get(source);
      if (!material) {
        material = new THREE.MeshBasicMaterial({
          color: source.color,
          map: source.map,
          vertexColors: source.vertexColors,
          transparent: source.transparent,
          opacity: source.opacity,
          side: source.side,
        });
        lowUnitMaterials.set(source, material);
      }
      batch = new THREE.InstancedMesh(part.geometry, material, 32);
      batch.count = 0;
      batch.frustumCulled = false;
      batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(batch);
      unitModelBatches.set(part.geometry, batch);
    }
    if (batch.count === batch.instanceMatrix.count) {
      batch = growUnitBatch(batch, batch.count + 1);
      unitModelBatches.set(part.geometry, batch);
    }
    batch.setMatrixAt(batch.count++, part.matrixWorld);
  }
}
function growUnitBatch(batch, minimum) {
  const grown = new THREE.InstancedMesh(batch.geometry, batch.material,
    Math.max(minimum, batch.instanceMatrix.count * 2));
  grown.count = batch.count;
  grown.frustumCulled = false;
  grown.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  grown.instanceMatrix.array.set(batch.instanceMatrix.array.subarray(0, batch.count * 16));
  scene.remove(batch);
  batch.dispose();
  scene.add(grown);
  return grown;
}
function uploadActiveInstanceMatrices(batch) {
  if (!batch.count) return;
  const matrices = batch.instanceMatrix;
  matrices.clearUpdateRanges();
  matrices.addUpdateRange(0, batch.count * matrices.itemSize);
  matrices.needsUpdate = true;
}
const battlefieldCullSphere = new THREE.Sphere(new THREE.Vector3(), 12);
function drawBattleObject(mesh, enabled) {
  mesh.visible = enabled;
  if (enabled && mesh.parent !== scene) { scene.add(mesh); return true; }
  if (!enabled && mesh.parent === scene) scene.remove(mesh);
  return false;
}
function updateBattleEffectsVisibility() {
  for (const batch of [shots, effects]) for (const item of batch) {
    const mesh = item.mesh;
    if (!hideOffscreenBattle) {
      drawBattleObject(mesh, true);
      continue;
    }
    battlefieldCullSphere.center.copy(mesh.position);
    battlefieldCullSphere.radius = 12;
    // 只省略畫面，不刪彈、也不用鏡頭位置決定命中或傷害。
    drawBattleObject(mesh, unitFrustum.intersectsSphere(battlefieldCullSphere));
  }
}
function updateBars() {
  if (inspected) {
    if (inspected.dead) {
      unitPanel.hidden = true;
      inspected = null;
    } else {
      const name = specs[inspected.type].name;
      const origin = unitAffiliation(inspected);
      const service = serviceStatus(inspected);
      const transport = transportStatus(inspected);
      const voyage = inspected.navalRoute;
      let navalStatus = null;
      if (specs[inspected.type].domain === "sea" && ["attack", "suppress"].includes(inspected.mode)) {
        navalStatus = "海上火力支援";
        if (voyage && voyage.step < voyage.route.length) {
          let last = inspected, distance = 0;
          for (let i = voyage.step; i < voyage.route.length; i++) {
            const point = voyage.route[i];
            distance += Math.hypot(last.x - point.x, last.z - point.z);
            last = point;
          }
          navalStatus = `航行前往戰區 · 約 ${Math.ceil(distance / specs[inspected.type].speed)} 秒`;
        }
      }
      const retry = inspected.routeRetryNotice;
      const routeBlocked = inspected.landAvoidance?.blocked &&
        inspected.landAvoidance.target === inspected.target && inspected.landAvoidance.mode === inspected.mode;
      const replanning = retry && retry.until > time && retry.target === inspected.target &&
        retry.mode === inspected.mode && Math.hypot(inspected.x - retry.x, inspected.z - retry.z) < 2;
      const orderTarget = cities[inspected.target] ?? (inspected.mode === "alliedDefenseReturn" ?
        cities[inspected.guardCity] : cities[inspected.ferryDestination]) ??
        resourceIslands[inspected.ferryIsland] ?? inspected.resourceTarget;
      const contact = inspected.localEngagement;
      const isolated = inspected.type === "recovery" && recoveryCrewOnHold(inspected) && !inspected.ferry;
      const cargo = inspected.type === "recovery" ? inspected.tow : null;
      const cargoName = cargo?.towing && cargo.disabled && !cargo.dead &&
        (!cargo.enemy || activePlayerAlly(cities[cargo.guardCity])) ? specs[cargo.type]?.name : null;
      const rescueStatus = isolated ? "所屬救援站暫停派車，待城市恢復" :
        inspected.type === "recovery" && inspected.tow
        ? (inspected.tow.towing ? "正在拖回受損載具" : "已出勤，前往失能載具")
        : inspected.type === "recovery" && inspected.recoveryStoppedNotice?.until > time
          ? inspected.recoveryStoppedNotice.text
        : inspected.disabled ? (inspected.towing ? "失能，拖救車運送中" :
        inspected.beingTowed ? "失能，拖救車已出勤" : inspected.recoveryTransport ? "失能，跨海拖救已派出" :
        `失能，${inspected.recoveryWaitReason ?? "等待拖救"}`) :
        inspected.alliedRepairCity != null && activePlayerAlly(cities[inspected.alliedRepairCity])
          ? `在盟城${cities[inspected.alliedRepairCity].name}維修` : null;
      const status = "狀態：" + (isolated || (inspected.towLocalDetour && rescueStatus) ? rescueStatus :
        routeBlocked ? "無安全陸路，等待重新規劃" : replanning ? "行進受阻，重新規劃路線" :
        rescueStatus ?? (inspected.hqDefenseOrigin ? (inspected.hqDefenseTarget ? "總部警戒：截擊來襲部隊" : "總部警戒解除：返回駐地") :
          inspected.rally ? "集結等待隊友" : (navalStatus ?? statusNames[inspected.mode] ?? inspected.mode))) +
        (orderTarget ? ` · 目標：${orderTarget.name}` : "") +
        (!isolated && cargoName ? ` · 拖運：${cargoName}` : "") +
        (!isolated && inspected.towLocalDetour ? " · 正在繞行街廓" : "") +
        (contact && !contact.dead && !contact.disabled && orderTarget ? ` · 接觸敵軍：${specs[contact.type].name}` : "") +
        (inspected.flightHoldReason ? " · " + inspected.flightHoldReason : "") +
        (service ? " · " + service : "") + (transport ? " · " + transport : "") +
        (!inspected.disabled && inspected.bypass > 0 ? " · 正在嘗試脫離障礙" : "");
      const vetTag = inspected.vet === 2 ? ` · ★★王牌(${inspected.kills}殺)` : inspected.vet === 1 ? ` · ★精銳(${inspected.kills}殺)` : "";
      const spTag = isProtectedBySafePassage(inspected) ? " · 停火護送中" : "";
      const airTag = specs[inspected.type].domain === "air"
        ? ` · 油量 ${Math.round(inspected.fuel ?? (specs[inspected.type].fuelMax ?? 100))} · 干擾彈 ${Math.floor(inspected.flares ?? 4)}`
        : "";
      const reserve = specs[inspected.type].supplyRadius
        ? ` · 補給庫存 ${Math.floor(inspected.reserve)} / ${specs[inspected.type].supplyMax ?? 120}`
        : "";
      const stats = `耐久 ${Math.ceil(inspected.hp)} / ${inspected.max} · 彈藥 ${Math.floor(inspected.ammo)} / ${specs[inspected.type].ammo}${reserve}${airTag}${spTag}${vetTag}`;
      if (unitName.textContent !== name) unitName.textContent = name;
      if (unitOrigin.textContent !== origin) unitOrigin.textContent = origin;
      if (unitStatus.textContent !== status) unitStatus.textContent = status;
      if (unitStats.textContent !== stats) unitStats.textContent = stats;
    }
  }
  const busyBattlefield = healthBackgrounds.count >= 32;
  for (let i = 0; i < healthBatches.length; i++) {
    const batch = healthBatches[i];
    batch.count = 0;
    if (units.length > batch.instanceMatrix.count) healthBatches[i] = growUnitBatch(batch, units.length);
  }
  [healthBackgrounds, friendlyHealth, enemyHealth, alliedHealth] = healthBatches;
  const useOverviewMarks = overviewActive && zoom > 2200;
  if (overviewUnitMarks) overviewUnitMarks.count = 0;
  for (const batch of unitModelBatches.values()) batch.count = 0;
  const batchModels = qualityMode === 1 || (qualityMode === 0 && (autoLow > 0 || busyBattlefield));
  if (batchModels || hideOffscreenBattle) {
    camera.updateMatrixWorld();
    unitViewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    unitFrustum.setFromProjectionMatrix(unitViewProjection);
  }
  updateBattleEffectsVisibility();
  barTransform.quaternion.copy(camera.quaternion);
  for (const u of units) {
    const inCombat = time - (u.lastCombatAt ?? -Infinity) < 6;
    const post = u.mode === "guard" ? cities[u.guardCity] : null;
    const threat = post?.defenseTarget;
    // 只調整繪圖。待命與和平巡邏仍參與模擬、情報、下令與存檔。
    const quiet = (u.mode === "idle" || u.mode === "guard") && !inCombat &&
      !(threat && !threat.dead && !threat.disabled) &&
      !u.disabled && !u.rally && !(u.mode === "guard" && u.guardReturning) && !u.airOperation &&
      !u.hqDefenseOrigin &&
      u.target == null && u.resumeTarget == null &&
      !u.tow && !u.ferry && !u.ferryStage && !u.recoveryTransport &&
      !u.recoveryMission && u !== inspected;
    const travelingToStation = !!u.reserveVisit || u.stationAnchor && Math.hypot(u.x - u.stationAnchor.x,
      u.z - u.stationAnchor.z) > (u.stationAnchor.isSubPen ? 10 : 18);
    const selectedIslandGuard = !!selectedResourceIsland && u.resourceTarget === selectedResourceIsland &&
      aiIslandGuard(u);
    const islandConvoy = (u.ferry ?? u).aiIslandExpedition === true;
    const resting = quiet && !travelingToStation && !showIdleUnits && !selectedIslandGuard;
    const visible = !u.dead && u.mode !== "aboard" && (
      selectedIslandGuard || islandConvoy ||
      u.mode === "campWork" && (cities[u.guardCity]?.scouted || cities[u.guardCity]?.owned) ||
      !u.enemy ||
      inCombat ||
      (u.airOperation && (u.allyTroop || playerAllied(post))) ||
      (u.reserveVisit && playerAllied(post)) ||
      u.mode === "uprising" ||
      ["alliedSupport", "alliedDefenseReturn", "alliedDefenseHold"].includes(u.mode) ||
      (u.mode === "embarking" && u.ferry?.ferryStage === "pickup" && u.ferry.raidGroup == null) ||
      u.ferryStage === "aidStandby" ||
      (u.type === "recovery" && !!u.tow) ||
      // AI 盟軍使用 enemy 欄位；已掛接的傷車不因離開交戰六秒而消失。
      (u.disabled && u.towing && activePlayerAlly(cities[u.guardCity])) ||
      u.recoveryMission ||
       (u.ferryStage && u.raidGroup == null && u.ferryDestination != null &&
         ["boarding", "outbound", "crossing", "arrival", "pickup", "returnDock", "returnSea", "returnCoast"].includes(u.ferryStage)));
    const mesh = u.mesh;
    // 戰術可見性不取決於鏡頭；小地圖繼續根據這欄顯示。
    u.tacticalVisible = visible && !resting;
    let draw = u.tacticalVisible;
    if (draw && hideOffscreenBattle) {
      battlefieldCullSphere.center.set(u.x, mesh.position.y + 2, u.z);
      battlefieldCullSphere.radius = specs[u.type].domain === "sea" ? 33 :
        specs[u.type].domain === "air" ? 23 : 13;
      draw = unitFrustum.intersectsSphere(battlefieldCullSphere);
    }
    if (drawBattleObject(mesh, draw)) u._matX = undefined;
    if (!draw) continue;
    if (useOverviewMarks) {
      drawOverviewUnitMark(u);
      continue;
    }
    restoreOverviewUnitMesh(mesh);
    batchUnitModel(u, batchModels);

    barTransform.position.copy(u.mesh.position);
    barTransform.position.y += 3;
    barTransform.scale.set(2, 0.16, 1);
    barTransform.updateMatrix();
    healthBackgrounds.setMatrixAt(healthBackgrounds.count++, barTransform.matrix);

    const ratio = clamp(u.hp / u.max, 0, 1);
    const fill = isFriendlyAlly(u) ? alliedHealth : u.enemy ? enemyHealth : friendlyHealth;
    barOffset.set(ratio - 1, 0, 0.01).applyQuaternion(camera.quaternion);
    barTransform.position.add(barOffset);
    barTransform.scale.x = 2 * ratio;
    barTransform.updateMatrix();
    fill.setMatrixAt(fill.count++, barTransform.matrix);
  }
  if (overviewUnitMarks?.count) {
    uploadActiveInstanceMatrices(overviewUnitMarks);
    const colors = overviewUnitMarks.instanceColor;
    colors.clearUpdateRanges();
    colors.addUpdateRange(0, overviewUnitMarks.count * 3);
    colors.needsUpdate = true;
  }
  for (const batch of healthBatches) uploadActiveInstanceMatrices(batch);
  for (const batch of unitModelBatches.values()) uploadActiveInstanceMatrices(batch);
}
navigation = installNavigation({
  THREE,
  scene,
  renderer,
  camera,
  units,
  cities,
  islands,
  base,
  salvageDrops,
  activePipelines,
  activePontoons,
  specs,
  createMilitaryModel,
  getView: () => ({ x: focus.x, z: focus.z, zoom }),
  getSelectedCity: () => selected,
  focusCity: (index) => {
    selectCity(index);
    focusSelectedCity();
  },
  getGroundFootprint,
  overviewZoom,
  mapBounds,
  maxCameraZoom,
  setView: (v) => {
    if (v.x !== undefined) focus.x = v.x;
    if (v.z !== undefined) focus.z = v.z;
    if (v.zoom !== undefined) zoom = v.zoom;
    cameraUpdate(v.overview === true);
  },
  pause: (v) => {
    const old = paused;
    paused = v;
    return old;
  },
  notify,
});
renderCards();
updateUI();
if (campaignDefeated()) showDefeat();
else if (!gameStorage.getItem("warclash-seen")) showHelp();
requestAnimationFrame(frame);
function addPanelToggle(id, label, panel, container, controls, before = null) {
  const button = document.createElement("button");
  button.id = id;
  button.textContent = label;
  button.setAttribute("aria-controls", controls);
  button.setAttribute("aria-expanded", "false");
  button.onclick = () => {
    button.setAttribute("aria-expanded", String(panel.classList.toggle("expanded")));
  };
  container.insertBefore(button, before);
}
addPanelToggle("tacticaltoggle", "情報 / 撤退", $(".target"), $(".tactics"),
  "targetdesc defense defensebar reward attackhint suppress retreat");
addPanelToggle("logisticstoggle", "基地 / 存檔", $(".mission"), $(".mission"), logistics.id, logistics);
const dockControls = document.createElement("div");
dockControls.className = "battlefield-controls";
dockControls.innerHTML = '<button id="docktoggle" aria-expanded="true" aria-controls="command-dock">收起建設列</button><button id="viewporttoggle" aria-pressed="false">全螢幕戰場</button>';
dock.id = "command-dock";
dock.append(dockControls);
const dockButton = $("#docktoggle");
function setDockCollapsed(collapsed) {
  dock.classList.toggle("collapsed", collapsed);
  dockButton.setAttribute("aria-expanded", String(!collapsed));
  dockButton.textContent = collapsed ? "展開建設列" : "收起建設列";
}
const compactLandscape = matchMedia("(orientation: landscape) and (max-width: 1100px) and (max-height: 800px)");
let dockManuallyAdjusted = false;
setDockCollapsed(compactLandscape.matches);
compactLandscape.addEventListener("change", (event) => {
  if (!dockManuallyAdjusted) setDockCollapsed(event.matches);
});
dockButton.onclick = () => {
  dockManuallyAdjusted = true;
  setDockCollapsed(!dock.classList.contains("collapsed"));
};
const viewportButton = $("#viewporttoggle");
function setBattlefieldOnly(active) {
  $("#app").classList.toggle("battlefield-only", active);
  viewportButton.setAttribute("aria-pressed", String(active));
  viewportButton.textContent = active ? "返回指揮介面" : "全螢幕戰場";
}
viewportButton.onclick = () => setBattlefieldOnly(viewportButton.getAttribute("aria-pressed") !== "true");
addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !$("#app").classList.contains("battlefield-only")) return;
  setBattlefieldOnly(false);
  viewportButton.focus();
});
battleAudio = createBattleAudio();
installCloud({
  save,
  notify,
  confirmInGame,
  pause: (v) => {
    const old = paused;
    paused = v;
    return old;
  },
  replaceState: (state, onSuccess) => {
    if (!resetting) save();
    const result = persistCampaignRestore({ allowRaids: false, ...state });
    if (result === "backup-failed") {
      return notify("無法保留目前戰役的副本。請先釋出瀏覽器儲存空間，再重試還原。");
    }
    if (result === "restore-failed") {
      return notify(
        "瀏覽器未允許本機儲存，請啟用網站儲存後再載入；目前戰役仍保留。",
      );
    }
    // 舊頁的 beforeunload / pagehide 不得覆蓋剛寫入的還原戰役。
    resetting = true;
    onSuccess?.();
    location.reload();
  },
});
window.warClash = {
  scene,
  units,
  buildings,
  cities,
  islands,
  campaignLayout,
  renderer,
  getState: () => ({
    money,
    time,
    paused,
    shots: shots.length,
    effects: effects.length,
  }),
  setPaused: (v) => {
    paused = v;
  },
  order,
  addUnit,
  selectCity,
};

if (
  ["localhost", "127.0.0.1"].includes(location.hostname) &&
  new URLSearchParams(location.search).has("selftest")
) {
  resetting = true;
  paused = true;
  document.querySelector("#overlay").hidden = true;
  // 保留初始戰役資料，使瀏覽器測試不會繼承上一案例的遷都、升級或改旗。
  const testStartBase = { ...base };
  const testStartSpecs = Object.values(specs).map((spec) => ({ spec, damage: spec.damage, hp: spec.hp }));
  const testCityStarts = cities.map((city) => ({
    nation: city.nation, name: city.name, max: city.max, baseMax: city.baseMax,
    fortressTier: city.fortressTier, facilities: [...city.facilities], civicBuildings: [...(city.civicBuildings ?? [])],
  }));
  window.warClash.test = {
    specs,
    buildSpecs,
    simulate: simulation,
    addUnit, startAirportDeparture, carrierAirBase, nearestAirBase,
    cityTrainingFacility, cityTrainingAirstrip, cityNavalDeploymentPoint, cityProductionWorkPlan,
    joinPlayerAlliance,
    stageAllianceOfferForTest(index) { allianceOffer = index; cities[index].scouted = true; updateUI(); },
    stageLeaderElectionForTest(allianceId, initiatorId) {
      return startAllianceVote(allianceId, "leader", initiatorId, {bypassCooldown:true});
    },
    advanceAllianceVoteClockForTest(seconds) { time += seconds; updateActiveAllianceVotes(); updateUI(); },
    advanceDiplomacyClockForTest(seconds) { time += seconds; updateDiplomaticCommitments(); },
    diplomacyForTest() { return {...playerDiplomacy}; },
    updateAllianceDefense,
    stageHQAttackForTest(source) {
      allowRaids = true;
      lastEnemy = time;
      const hostile = addUnit("tank", true, base.x + 22, base.z, true);
      Object.assign(hostile, { mode:"raid", target:null, guardCity:source });
      updateDefenseRequestControls();
      if (tab === "alliance") renderAllianceTab();
      return hostile;
    },
    stageDefenseAttackForTest(source, target) {
      rivalMissions.set(source, { source, target, phase: "attack", startedAt: time, deadline: time + 80 });
    },
    offerAllySupportForTest(source, target) {
      rivalMissions.set(source, { source, target, phase: "attack", startedAt: time,
        deadline: time + 80, alliedJoint: true });
      showAllyInvite(source, target);
    },
    startPlayerVote: (type, options) => startAllianceVote(playerAlliance, type, "player", options),
    openAllianceVoteDialog,
    advanceVoteClock(seconds) {
      time += seconds;
      updateActiveAllianceVotes();
    },
    serviceStatus,
    transportStatus,
    vegetationVisible: () => vegetationBatches.some((batch) => batch.visible),
    groundAt: (x, y) => {
      camera.updateMatrixWorld();
      const point = worldPoint({ clientX: x, clientY: y });
      return point && { x: point.x, z: point.z };
    },
    placementIssue,
    screenAt: (x, z) => {
      camera.updateMatrixWorld();
      const point = new THREE.Vector3(x, 0, z).project(camera);
      return { x: (point.x + 1) * innerWidth / 2, y: (1 - point.y) * innerHeight / 2 };
    },
    citiesFitViewport: () => {
      camera.updateMatrixWorld();
      return cities.every((city) => {
        const point = new THREE.Vector3(city.x, 0, city.z).project(camera);
        return Math.abs(point.x) < 1 && Math.abs(point.y) < 1 && Math.abs(point.z) < 1;
      });
    },
    cameraView: () => ({ x: focus.x, z: focus.z, zoom, yaw }),
    syncCityView: positionCityLabels,
    focusCityForTest(index) { selectCity(index); focusSelectedCity(); positionCityLabels(); },
    mapBounds,
    landAt: land,
    cityIsland,
    pointInCityDefenseZone,
    cityPatrolScanRadius,
    avoidanceWaypointForTest(unit, ...destination) {
      const point = cityAvoidanceWaypoint(unit, ...destination);
      if (unit.landAvoidance) unit.cityAvoidance = unit.landAvoidance;
      return point;
    },
    navalWaypointForTest: navalWaypoint,
    catalogView: () => navigation.catalogView(),
    updateHealthBars() {
      updateBars();
      return healthBatches;
    },
    damageUnit,
    inspectUnit,
    updateUI,
    addBuilding, addCityFacility,
    order,
    selectCity,
    capture,
    occupyForCity,
    updateReserveGarrisons,
    consumeFacilityStock,
    save,
    serializedCampaign: (write = true) => {
      if (write) save();
      return gameStorage.getItem("warclash-save");
    },
    loadCampaignState,
    income,
    saveState: () => ({ money, supplyStock, fuelStock, time, recruits, recruitTimer, recoveryUntil, training: training.length,
      playerAlliance, rivalMissions: [...rivalMissions.values()], won }),
    setRaidsAllowed: (value) => { allowRaids = value; },
    setAutoMuster: (value) => { autoMuster = value; },
    seedCityReserve,
    triggerCityUprising,
    setAllianceCheckDelay: (seconds) => { nextAllianceCheck = time + seconds; },
    setRivalCheckDelay: (seconds) => { nextRivalCheck = time + seconds; },
    enableRivalCityEconomy: () => { nextCityEconomy = time; },
    setAutoGarrison: (value) => { autoGarrison = value; },
    setLastRaidTime: (value) => {
      lastEnemy = value;
    },
    resources: (v) => {
      if (v.money !== undefined) money = v.money;
      if (v.stock !== undefined) supplyStock = v.stock;
      if (v.fuel !== undefined) fuelStock = v.fuel;
      if (v.recruits !== undefined) recruits = v.recruits;
    },
    snapshot: () => ({
      version: 3,
      upgradeLevel,
      money,
      time,
      supplyStock,
      fuelStock,
      buildings: buildings.map(({ type, x, z, hp, ammo }) => ({
        type,
        x,
        z,
        hp,
        ammo,
      })),
      cities: cities.map(({ hp, fort, owned, scouted, stock, sharedBy, abandoned, autonomous, stability, outpost }) => ({
        hp,
        fort,
        owned,
        scouted,
        stock,
        sharedBy,
        abandoned,
        autonomous,
        stability,
        outpost,
      })),
      units: units.map(
        ({
          type,
          enemy,
          allyTroop,
          allyHome,
          jointOccupation,
          x,
          z,
          hp,
          target,
          mode,
          ammo,
          disabled,
          reserve,
          unloaded,
          formation,
        }) => ({
          type,
          enemy,
          allyTroop,
          allyHome,
          jointOccupation,
          x,
          z,
          hp,
          target,
          mode,
          ammo,
          disabled,
          reserve,
          unloaded: !!unloaded,
          formation: formation ?? null,
        }),
      ),
    }),
    clear: () => {
      document.querySelector(":is(.allied-war-dialog,.allied-reserve-dialog)[open]")?.close();
      Object.assign(base, testStartBase);
      upgradeLevel = 0;
      for (const { spec, damage, hp } of testStartSpecs) Object.assign(spec, { damage, hp });
      $("#upgrade").textContent = "總部升級 $250";
      nextPlayerAllyReinforce = time;
      nextPlayerDefenseScan = time;
      nextForwardDistribute = time;
      prestigeRosterTick = null;
      nextPrestigePanelRefresh = 0;
      prestigeMissedWindows.clear();
      nextReserveVisitCheck = time;
      reserveVisitCursor = 0;
      nextResourceContest = time + 65;
      nextAllyOffensive = time + 45;
      nextAllianceVoteCheck = time + 135;
      nextInciteCheck = time + 150;
      nextPatrolScan = time;
      nextReserveCheck = time;
      updateSiegeSmokeNext = time;
      nextAutonomousCheck = time;
      nextCityEconomy = Infinity;
      autoGarrison = false;
      nextGarrisonCheck = time;
      squadSize.value = "4";
      rivalMissions.clear();
      playerWarDuration = 0;
      nextWarAttritionNotice = 0;
      nextRivalCheck = time + 150;
      nextEmergentCheck = time + 120;
      nextSpecialIslandTick = time + 6;
      nextResourceCheck = time + 2.5;
      allyOffensiveInvite = null;
      operationalFacilityKey = "";
      extinctNations.clear();
      emergentCount = 0;
      dynastyCount = 0;
      nextDynastyCheck = time + 180;
      playerNukeSubUnlocked = false;
      playerDieselSubAutoDeployed = false;
      pirateBribedByPlayer = false;
      pirateBribeUntil = 0;
      for (const d of salvageDrops) if (d?.mesh) scene.remove(d.mesh);
      salvageDrops.length = 0;
      activePipelines.length = 0;
      activePontoons.length = 0;
      if (seaInfraGroup) { scene.remove(seaInfraGroup); seaInfraGroup = null; }
      lastSeaInfraSig = "";
      playerCityName = "我軍總部";
      playerAlliance = null;
      allianceOffer = null;
      allianceGovernance.clear();
      activeAllianceVotes.clear();
      allianceJointTargets.clear();
      playerAlliedWarFronts.clear();
      hqDefenseDamageUntil = 0;
      hqDefenseAttacker = hqDefenseContact = null;
      alliedDefenseCalls.clear();
      manualDefenseCalls.clear();
      defensePlayerReplies.clear();
      defenseAiReplies.clear();
      visibleDefenseCity = null;
      refreshPlayerDefenseInvite();
      nextAllianceDefenseCheck = time;
      selectedResourceIsland = null;
      nextPlayerOffer = time + 90;
      nextDiplomacyReview = nextDiplomacyTick = time;
      playerDiplomacy = {};
      aiDiplomacy.clear();
      nextAllianceCheck = time + 45;
      nextWorldAllianceFoundingAt = time + 45;
      autoMuster = false;
      attackOrders.clear();
      nextAttackCheck = time;
      musterProgress = "";
      musterSetting.checked = false;
      latestDeployedInfantry = null;
      locateInfantry.hidden = true;
      document.querySelector("#overlay").hidden = true;
      for (const u of units) {
        // 舊案例的市警戒或空間索引不能繼續引用還活著的模型。
        u.dead = true;
        scene.remove(u.mesh);
      }
      units.length = 0;
      resetCombatGrids();
      for (const b of buildings) {
        removeFacilityFoundation(b);
        scene.remove(b.mesh);
      }
      buildings.length = 0;
      for (const p of shots) releasePooledMesh(shotMeshPool, p.mesh);
      shots.length = 0;
      for (const p of effects) releasePooledMesh(effectMeshPool, p.mesh);
      effects.length = 0;
      formations.length = 0;
      scoutTimers.length = 0;
      addBuilding("hq", base.x, base.z);
      money = 10000;
      training.length = 0;
      recruits = 12;
      recruitTimer = 0;
      raidActive = false;
      allowRaids = false;
      raidSetting.checked = false;
      recoveryUntil = 0;
      supplyStock = 900;
      fuelStock = 600;
      lastLowFuelAlert = -999;
      lastEnemy = time + 100000;
      resetting = false;
      won = false;
      for (const [index, c] of cities.entries()) {
        const initial = testCityStarts[index];
        for (const facility of c.facilities) {
          removeFacilityFoundation(facility);
          if (!initial.facilities.includes(facility)) facility.mesh.removeFromParent();
        }
        c.facilities = [...initial.facilities];
        for (const facility of c.facilities) {
          facility.rescueBuild = undefined;
          facility.lastRescueBuildCheck = undefined;
        }
        cityFacilityRevision++;
        c.civicBuildings = [...initial.civicBuildings];
        c.nation = initial.nation;
        c.name = initial.name;
        c.originalName = initial.name;
        c.max = initial.max;
        c.baseMax = initial.baseMax;
        c.fortressTier = initial.fortressTier;
        c.dynastyName = undefined;
        c.maritimePower = false;
        c.isRelocatedCapital = false;
        c.nukeSubUnlocked = false;
        c.playerConquered = false;
        c.sharedBy = undefined;
        c.requiresRescout = false;
        c.owned = true;
        c.abandoned = false;
        c.stability = undefined;
        c.autonomous = false;
        c.uprising = false;
        c.uprisingCapture = 0;
        c.allianceId = undefined;
        c.reserveRoster = [];
        delete c.cityTraining;
        c.outpost = false;
        c.outpostRecruitAt = undefined;
        c.aiOutpost = false;
        c.aiSubordinate = false;
        c.aiElevatedAlly = false;
        c.elevatedAlly = false;
        c.demoteDefiance = false;
        c.lastDemoteVoteAt = -9999;
        c.sovereignCity = undefined;
        syncCityUpgradeVisuals(c);
        if (c.originalName) { c.name = c.originalName; updateCityLabelName(c); }
        c.customName = undefined;
        c.stock = 500;
        c.formerAllianceId = undefined;
        c.sharedBy = undefined;
        c.allianceChangedAt = undefined;
        c.rebuildDelay = 0;
        c.aiFacilityWork = undefined;
        c.lastFortAssaultAt = c.lastFortRepairAt = c.fortRepairElapsed = undefined;
        c.fortRepairPause = "";
        c.alertUntil = 0;
        c.patrolContact = null;
        c.defenseTarget = null;
        c.defenseAlertUntil = 0;
        c.retaliationUntil = 0;
        c.alliedDefenseDamageUntil = 0;
        c.autonomousAlertUntil = 0;
        c.inciteMission = null;
        c.provokedUntil = 0;
        c.lastWarnLog = -99;
        c.hp = c.max;
        c.fort = 0;
        c.scouted = true;
        c.requiresRescout = false;
        for (const facility of c.facilities) {
          facility.hp = 0;
          facility.ammo = 0;
          facility.mesh.visible = false;
        }
      }
      dismissAllyInvite();
      battleLogEntries.length = 0;
      for (const mark of facilityCombatMarks.values()) mark.el.remove();
      facilityCombatMarks.clear();
      nextFacilityMarkFrame = 0;
      unreadEventCount = 0;
      updateEventBadge();
      updateCityAlliances._seed = undefined;
      playerNukeSubUnlocked = false;
      playerDieselSubAutoDeployed = false;
      extinctNations.clear();
      emergentCount = 0;
      pirateBribedByPlayer = false;
      pirateBribeUntil = 0;
      for (const d of salvageDrops) if (d.mesh) scene.remove(d.mesh);
      salvageDrops.length = 0;
      rollSmallIslandInhabitants();
      selected = 0;
      cities[0].owned = false;
      cities[0].hp = 180;
      if (tab === "alliance") document.querySelector('[data-tab="build"]')?.click();
    },
    base,
    ferryDock,
    createMilitaryModel,
  };
  if (!worldCampaign) import("./simulation-tests.js");
}
