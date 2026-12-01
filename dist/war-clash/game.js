import { gameStorage, persistCampaignRestore } from "./storage.js";
import { restoreCityRecords } from "./campaign-file.js";
import * as THREE from "./vendor/three.module.js";
import { createMilitaryModel, optimizeStatic } from "./models.js";
import { installNavigation } from "./navigation.js";
import { installCloud } from "./cloud.js";
import { createBattleAudio } from "./audio.js";
const $ = (s) => document.querySelector(s),
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));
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
renderer.shadowMap.type = THREE.PCFShadowMap;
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
  focus = new THREE.Vector3(-150, 0, 50);
let cityLabelsDirty = true;
const mapBounds = { minX: -1960, maxX: 2320, minZ: -1520, maxZ: 1600 };
const overviewZoom = () => Math.max(5100, 5600 / Math.min(1, camera.aspect));
const maxCameraZoom = () => Math.max(650, overviewZoom() * 1.15);
let overviewActive = false;
function cameraUpdate(keepOverview = false) {
  overviewActive = keepOverview;
  $("#app").classList.toggle("overview-active", keepOverview);
  cityLabelsDirty = true;
  camera.position.set(
    focus.x + Math.sin(yaw) * zoom * 0.72,
    zoom * 0.9,
    focus.z + Math.cos(yaw) * zoom * 0.72,
  );
  camera.lookAt(focus);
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
scene.add(new THREE.HemisphereLight("#d3e8f2", "#3a4a3f", 1.65));
const rimLight = new THREE.DirectionalLight("#8ab8ce", 0.55);
rimLight.position.set(220, 180, -240);
scene.add(rimLight);
const sun = new THREE.DirectionalLight("#fff3db", 2.35);
sun.position.set(-160, 300, 160);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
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
  conegeo = new THREE.ConeGeometry(1, 1, 5),
  spheregeo = new THREE.IcosahedronGeometry(1, 0);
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
seaCanvas.width = seaCanvas.height = 256;
const sctx = seaCanvas.getContext("2d");
const seaGrad = sctx.createLinearGradient(0, 0, 256, 256);
seaGrad.addColorStop(0, "#244756");
seaGrad.addColorStop(0.5, "#2b5465");
seaGrad.addColorStop(1, "#224352");
sctx.fillStyle = seaGrad;
sctx.fillRect(0, 0, 256, 256);
for (let i = 0; i < 420; i++) {
  const sx = (i * 73) % 256;
  const sy = (i * 139) % 256;
  const sw = 12 + (i % 26);
  sctx.fillStyle = i % 3 === 0 ? "rgba(182, 224, 236, 0.08)" : "rgba(18, 44, 56, 0.14)";
  sctx.fillRect(sx, sy, sw, 2);
}
const seaTex = new THREE.CanvasTexture(seaCanvas);
seaTex.wrapS = seaTex.wrapT = THREE.RepeatWrapping;
seaTex.repeat.set(36, 28);
const seaDetailedMat = new THREE.MeshStandardMaterial({
  color: "#2e5c6d",
  map: seaTex,
  roughness: 0.42,
  metalness: 0.16,
});
const seaMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(mapBounds.maxX - mapBounds.minX + 1400, mapBounds.maxZ - mapBounds.minZ + 1400),
  seaDetailedMat,
);
seaMesh.rotation.x = -Math.PI / 2;
seaMesh.position.set((mapBounds.minX + mapBounds.maxX) / 2, -0.95, (mapBounds.minZ + mapBounds.maxZ) / 2);
seaMesh.receiveShadow = true;
seaMesh.castShadow = false;
scene.add(seaMesh);
const sea = seaMesh;
const islands = [
  { x: 0, z: 0, radiusX: 245, radiusZ: 155 },
  { x: 290, z: 30, radiusX: 48, radiusZ: 75 },
  { x: -200, z: 145, radiusX: 40, radiusZ: 32 },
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
];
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
  island.waterBoundary = contour.map(([x, z]) => ({
    x: island.x + x * (island.radiusX + 3),
    z: island.z + z * (island.radiusZ + 3),
  }));
  island.minX = island.x - island.radiusX * maxF;
  island.maxX = island.x + island.radiusX * maxF;
  island.minZ = island.z - island.radiusZ * maxF;
  island.maxZ = island.z + island.radiusZ * maxF;
  island.padRX = (island.radiusX + 3) * maxF;
  island.padRZ = (island.radiusZ + 3) * maxF;
  island.invRX = 1 / island.radiusX;
  island.invRZ = 1 / island.radiusZ;
}
function land(x, z) {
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
function landingShore(city) {
  const island = city._island ?? islands.find((entry) => {
    if (city.x <= entry.minX || city.x >= entry.maxX || city.z <= entry.minZ || city.z >= entry.maxZ) return false;
    const nx = (city.x - entry.x) * entry.invRX, nz = (city.z - entry.z) * entry.invRZ;
    const rf = islandRadiusFactor(entry, Math.atan2(nz, nx));
    return nx * nx + nz * nz < rf * rf;
  });
  if (!island) return null;
  if (city.shoreZ != null) return city.shoreZ;
  let inland = city.z;
  let offshore = island.maxZ + 1;
  for (let i = 0; i < 16; i++) {
    const z = (inland + offshore) / 2;
    if (land(city.x, z)) inland = z;
    else offshore = z;
  }
  return inland;
}
const fleetHarbor = { x: -155, z: landingShore({ x: -155, z: 0 }) + 14 };
const ferryShore = landingShore({ x: -160, z: 0 });
const ferryDock = { x: -160, z: ferryShore + 10 };
function waterRouteClear(from, to) {
  const segMinX = from.x < to.x ? from.x : to.x;
  const segMaxX = from.x > to.x ? from.x : to.x;
  const segMinZ = from.z < to.z ? from.z : to.z;
  const segMaxZ = from.z > to.z ? from.z : to.z;
  for (let i = 0; i < islands.length; i++) {
    const island = islands[i];
    const rx = island.padRX, rz = island.padRZ;
    if (segMaxX < island.x - rx || segMinX > island.x + rx ||
        segMaxZ < island.z - rz || segMinZ > island.z + rz) continue;
    const x = (from.x - island.x) / rx, z = (from.z - island.z) / rz;
    const dx = (to.x - from.x) / rx, dz = (to.z - from.z) / rz;
    const t = clamp(-(x * dx + z * dz) / (dx * dx + dz * dz || 1), 0, 1);
    if ((x + dx * t) ** 2 + (z + dz * t) ** 2 >= 1) continue;
    const boundary = island.waterBoundary;
    const routeX = to.x - from.x, routeZ = to.z - from.z;
    let fromInside = false, toInside = false;
    for (let edge = 0, previous = boundary.length - 1; edge < boundary.length; previous = edge++) {
      const a = boundary[previous], b = boundary[edge];
      const edgeX = b.x - a.x, edgeZ = b.z - a.z;
      if ((a.z > from.z) !== (b.z > from.z) &&
          from.x < a.x + (from.z - a.z) * edgeX / edgeZ) fromInside = !fromInside;
      if ((a.z > to.z) !== (b.z > to.z) &&
          to.x < a.x + (to.z - a.z) * edgeX / edgeZ) toInside = !toInside;
      const determinant = routeX * edgeZ - routeZ * edgeX;
      if (determinant === 0) continue;
      const offsetX = a.x - from.x, offsetZ = a.z - from.z;
      const routeFraction = (offsetX * edgeZ - offsetZ * edgeX) / determinant;
      const edgeFraction = (offsetX * routeZ - offsetZ * routeX) / determinant;
      if (routeFraction >= 0 && routeFraction <= 1 && edgeFraction >= 0 && edgeFraction <= 1) return false;
    }
    if (fromInside || toInside) return false;
  }
  return true;
}
const seaWaypoints = islands.flatMap((island) => {
  const count = Math.max(island.radiusX, island.radiusZ) < 130 ? 16 : 20;
  return Array.from({ length: count }, (_, i) => {
    const angle = (i * Math.PI * 2) / count;
    const rf = islandRadiusFactor(island, angle);
    return { x: island.x + Math.cos(angle) * (island.radiusX * Math.max(rf, island.maxFactor) + 12),
      z: island.z + Math.sin(angle) * (island.radiusZ * Math.max(rf, island.maxFactor) + 12) };
  });
}).filter((point) => waterRouteClear(point, point));
let seaConnections;
function navalRoute(from, destination) {
  // Legacy saves can contain ships stopped on the wrong side of the shoreline.
  if (!waterRouteClear(from, from)) {
    const exit = seaWaypoints.reduce((closest, point) =>
      Math.hypot(point.x - from.x, point.z - from.z) <
      Math.hypot(closest.x - from.x, closest.z - from.z) ? point : closest);
    return [exit, ...navalRoute(exit, destination)];
  }
  if (waterRouteClear(from, destination)) return [destination];
  seaConnections ??= seaWaypoints.map((point, index) => seaWaypoints.flatMap((next, nextIndex) =>
    index !== nextIndex && waterRouteClear(point, next)
      ? [{ index: nextIndex, distance: Math.hypot(point.x - next.x, point.z - next.z) }] : []));
  const distances = seaWaypoints.map((point) => waterRouteClear(from, point)
    ? Math.hypot(from.x - point.x, from.z - point.z) : Infinity);
  const via = distances.map(() => -1);
  const visited = new Set();
  let finish = -1, best = Infinity;
  while (visited.size < seaWaypoints.length) {
    let current = -1, distance = best;
    for (const [index, cost] of distances.entries()) {
      if (!visited.has(index) && cost < distance) { current = index; distance = cost; }
    }
    if (current < 0) break;
    visited.add(current);
    const point = seaWaypoints[current];
    const total = distance + Math.hypot(point.x - destination.x, point.z - destination.z);
    if (total < best && waterRouteClear(point, destination)) { best = total; finish = current; }
    for (const edge of seaConnections[current]) {
      const cost = distance + edge.distance;
      if (cost >= distances[edge.index]) continue;
      distances[edge.index] = cost;
      via[edge.index] = current;
    }
  }
  if (finish < 0) return [];
  const route = [destination];
  for (let current = finish; current >= 0; current = via[current]) route.unshift(seaWaypoints[current]);
  return route;
}
function navalWaypoint(unit, target) {
  if (unit.navalRoute?.target !== target)
    unit.navalRoute = { target, route: navalRoute(unit, target), step: 0 };
  const voyage = unit.navalRoute;
  let point = voyage.route[voyage.step];
  while (point && Math.hypot(unit.x - point.x, unit.z - point.z) < 1.25)
    point = voyage.route[++voyage.step];
  return point ?? null;
}
function makeIrregularIslandGeo(island, segments, ridge = false) {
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
  tundra: { land: "#6d7f6e", ridge: "#b9c6c9", beach: "#a3afa7", shallow: "#2f6476" },
  redrock: { land: "#807358", ridge: "#8c684d", beach: "#c8b38a", shallow: "#356878" },
  golden: { land: "#788956", ridge: "#607546", beach: "#d3c496", shallow: "#36707c" },
  archipelago: { land: "#667e57", ridge: "#536b49", beach: "#c6ba92", shallow: "#326e7e" },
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
  shallow.scale.set(radiusX * 1.07, 0.3, radiusZ * 1.07);
  shallow.receiveShadow = true;
  group.add(shallow);

  const foam = new THREE.Mesh(coastGeo, islandFoamMat);
  foam.position.set(0, -0.66, 0);
  foam.scale.set(radiusX * 1.032, 0.08, radiusZ * 1.032);
  group.add(foam);

  const beach = new THREE.Mesh(coastGeo, biomeBeachMats[biome]);
  beach.position.set(0, -0.52, 0);
  beach.scale.set(radiusX * 1.014, 0.85, radiusZ * 1.014);
  beach.receiveShadow = true;
  group.add(beach);

  const landmass = new THREE.Mesh(coastGeo, mat(BIOME_PALETTES[biome].land));
  landmass.position.set(0, -0.35, 0);
  landmass.scale.set(radiusX * 0.985, 0.9, radiusZ * 0.985);
  landmass.receiveShadow = true;
  landmass.userData.biome = biome;
  group.add(landmass);
  islandMeshes.push(landmass);

  if (radiusX >= 90 && radiusZ >= 80) {
    const ridgeGeo = makeIrregularIslandGeo(island, 40, true);
    const ridge = new THREE.Mesh(ridgeGeo, biomeRidgeMats[biome]);
    ridge.position.set(radiusX * 0.04, -0.17, -radiusZ * 0.03);
    ridge.scale.set(radiusX * 0.58, 0.68, radiusZ * 0.58);
    ridge.receiveShadow = true;
    group.add(ridge);
  }
  scene.add(group);
  islandEntries.push({
    group,
    bounds: new THREE.Sphere(new THREE.Vector3(cx, 0, cz), Math.max(radiusX, radiusZ) * (island.maxFactor + 0.14)),
  });
}
let seed = 29;
function rand() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const rockGeo = new THREE.DodecahedronGeometry(1, 0);
for (let i = 0; i < 3400; i++) {
  const x = rand() * (mapBounds.maxX - mapBounds.minX) + mapBounds.minX,
    z = rand() * (mapBounds.maxZ - mapBounds.minZ) + mapBounds.minZ;
  if (!land(x, z) || Math.abs(z) < 8 || (x < -155 && z > 35)) continue;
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
const cities = [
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
const legacyCityCount = 18;
const watchtideIndex = 18;
for (const [index, city] of cities.entries()) {
  city.index = index;
  city._island = islands.find((island) => {
    if (city.x <= island.minX || city.x >= island.maxX || city.z <= island.minZ || city.z >= island.maxZ) return false;
    const nx = (city.x - island.x) * island.invRX, nz = (city.z - island.z) * island.invRZ;
    const rf = islandRadiusFactor(island, Math.atan2(nz, nx));
    return nx * nx + nz * nz < rf * rf;
  }) ?? null;
  city.shoreZ = landingShore(city);
  const shore = seaWaypoints.reduce((closest, point) =>
    Math.hypot(point.x - city.x, point.z - city.z) <
    Math.hypot(closest.x - city.x, closest.z - city.z) ? point : closest);
  city.navalPosition = shore;
  const southDock = { x: city.x, z: landingShore(city) + 14 };
  city.landingPosition = waterRouteClear(southDock, southDock) ? southDock : shore;
}
const base = { x: -195, z: 65 };
let nextAllianceCheck = 45;
let nextRivalCheck = 55;
const cityEconomyInterval = 12;
let nextCityEconomy = cityEconomyInterval;
const rivalMissions = new Map();
const maxRivalFronts = 3;
let nextGarrisonCheck = 0;
let autoGarrison = gameStorage.getItem("warclash-auto-garrison") !== "0";
function cityIsland(point) {
  if (!point) return undefined;
  if (point._island !== undefined) return point._island ?? undefined;
  for (let i = 0; i < islands.length; i++) {
    const island = islands[i];
    if (point.x <= island.minX || point.x >= island.maxX ||
        point.z <= island.minZ || point.z >= island.maxZ) continue;
    const nx = (point.x - island.x) * island.invRX;
    const nz = (point.z - island.z) * island.invRZ;
    const radius = islandRadiusFactor(island, Math.atan2(nz, nx));
    if (nx * nx + nz * nz < radius * radius) return island;
  }
  return undefined;
}
function groundCanMove(unit, x, z) {
  const shoreGap = (island, px, pz) => {
    const nx = (px - island.x) * island.invRX, nz = (pz - island.z) * island.invRZ;
    return Math.hypot(nx, nz) - islandRadiusFactor(island, Math.atan2(nz, nx));
  };
  const island = cityIsland(unit);
  if (island) return shoreGap(island, x, z) < 0;
  // A legacy save or a landing can leave a unit just outside the coast.
  return islands.some((coast) => {
    const start = shoreGap(coast, unit.x, unit.z);
    return start * Math.max(coast.radiusX, coast.radiusZ) < 12 &&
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
  if (previous?.mode === unit.mode &&
      (previous.point === fleetHarbor || (buildings.includes(previous.point) && available(previous.point))))
    return previous.point;
  const point = buildings.filter(available).reduce((nearest, port) =>
    Math.hypot(unit.x - port.x, unit.z - port.z) < Math.hypot(unit.x - nearest.x, unit.z - nearest.z)
      ? port : nearest, fleetHarbor);
  unit.serviceBerth = { mode: unit.mode, point };
  return point;
}
function finishRetreat(unit) {
  Object.assign(unit, { mode: "idle", target: null, resumeTarget: null, formation: null,
    rally: false, unloaded: false, progressWatch: null, serviceBerth: null });
}
function advanceUnit(unit, dx, dz) {
  const x = unit.x + dx, z = unit.z + dz;
  if (specs[unit.type].domain === "land" && !groundCanMove(unit, x, z)) return;
  unit.x = x;
  unit.z = z;
}
function citiesAllied(first, second) {
  return first !== second && first && second && !first.owned && !second.owned &&
    first.allianceId != null && first.allianceId === second.allianceId;
}
function canRecoverUnit(truck, victim) {
  const home = cities[truck.guardCity], origin = cities[victim.guardCity];
  if (truck.enemy !== victim.enemy) return playerAllied(truck.enemy ? home : origin);
  if (!truck.enemy) return true;
  return !!home && !!origin && !home.owned && !origin.owned &&
    (home === origin || citiesAllied(home, origin));
}
const hostileCityClearance = 36;
function cityAvoidanceWaypoint(unit, x, z) {
  const previous = unit.cityAvoidance;
  if (previous && previous.mode === unit.mode && previous.target === unit.target &&
      time < previous.until && Math.hypot(x - previous.x, z - previous.z) < 6 &&
      (!previous.point || Math.hypot(unit.x - previous.point.x, unit.z - previous.point.z) > 2))
    return previous.point;

  const island = cityIsland(unit);
  const home = cities[unit.guardCity] ?? cities[unit.allyHome];
  const target = cities[unit.target];
  const goal = { x, z };
  const avoids = (city) => {
    if (city === target || city === home || cityIsland(city) !== island) return false;
    return unit.enemy ? (city.owned ? !playerAllied(home) : !citiesAllied(home, city))
      : !city.owned && !playerAllied(city);
  };
  const clearance = (city) => target
    ? Math.min(hostileCityClearance, Math.max(12, Math.hypot(target.x - city.x, target.z - city.z) - 8))
    : hostileCityClearance;
  const hazards = island ? cities.filter(avoids).map((city) => ({
    x: city.x, z: city.z, radius: clearance(city),
  })) : [];
  const intersects = (from, to, city) => {
    const dx = to.x - from.x, dz = to.z - from.z;
    const ox = from.x - city.x, oz = from.z - city.z;
    const limit = city.radius ** 2;
    const projected = ox * dx + oz * dz;
    if (ox * ox + oz * oz < limit && projected >= 0) return false;
    const fraction = clamp(-projected / (dx * dx + dz * dz || 1), 0, 1);
    return (ox + dx * fraction) ** 2 + (oz + dz * fraction) ** 2 < limit;
  };
  const blocker = hazards.find((city) => intersects(unit, goal, city));
  let point = null;
  if (blocker) {
    let best = Infinity;
    const radius = blocker.radius + 5;
    const ring = Array.from({ length: 12 }, (_, index) => {
      const angle = (index * Math.PI) / 6;
      return { x: blocker.x + radius * Math.cos(angle), z: blocker.z + radius * Math.sin(angle) };
    });
    const accessible = ring.map((candidate) => Math.hypot(unit.x - candidate.x, unit.z - candidate.z) > 2 &&
      cityIsland(candidate) === island &&
      !hazards.some((hazard) => intersects(unit, candidate, hazard)));
    const exits = ring.map((candidate) => !intersects(candidate, goal, blocker));
    for (let i = 0; i < ring.length; i++) {
      if (!accessible[i]) continue;
      for (const direction of [-1, 1]) {
        for (let step = 0; step < ring.length; step++) {
          const index = (i + direction * step + ring.length) % ring.length;
          const candidate = ring[index];
          if (cityIsland(candidate) !== island || hazards.some((hazard) => hazard !== blocker &&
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
    point ??= { x: unit.x, z: unit.z };
  }
  unit.cityAvoidance = { mode: unit.mode, target: unit.target, x, z, point, hazards, until: time + 0.75 };
  return point;
}
function allianceMembers(city) {
  return cities.filter((candidate) => citiesAllied(city, candidate));
}
function allianceLabel(city, members = allianceMembers(city)) {
  return members.length ? `${cities[city.allianceId].name}聯盟（${members.length + 1}城）` : "";
}
let playerAlliance = null;
let allianceOffer = null;
let nextPlayerOffer = 90;
const playerAllied = (city) => !!city && !city.owned &&
  playerAlliance != null && city.allianceId === playerAlliance;
function joinPlayerAlliance(city) {
  if (!city || city.owned || (playerAlliance != null && city.allianceId != null &&
      city.allianceId !== playerAlliance)) return false;
  const free = cities.findIndex((_, index) => !cities.some((member) => member.allianceId === index));
  const alliance = playerAlliance ?? city.allianceId ?? (free >= 0 ? free : null);
  if (alliance == null) return false;
  playerAlliance = city.allianceId = alliance;
  city.allianceChangedAt = time;
  allianceOffer = null;
  for (const unit of units) {
    const target = cities[unit.target ?? unit.resumeTarget];
    if (!unit.enemy && playerAllied(target)) recallUnit(unit);
    if (!unit.enemy && playerAllied(cities[unit.ferryDestination])) recallFerry(unit);
  }
  updateUI();
  save();
  return true;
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
const outpostBonus = () => Math.min(24, 2 * cities.filter((city) => city.owned && city.outpost).length);
const armyLimit = () => 56 + 4 * upgradeLevel + outpostBonus();
function friendlyCount() {
  let count = 0;
  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    if (!unit.enemy && !unit.dead && !unit.allyTroop && unit.autonomousHome == null) count++;
  }
  return count;
}
const reserveLimit = 60;
const musterMix = { infantry: 8, tank: 5, apc: 3, attackheli: 3,
  interceptor: 2, landing: 1, carrier: 1, destroyer: 1, truck: 2, recovery: 1 };
function queueTraining(types, cost, facility = null) {
  const anchor = cities[selected]?.owned ? cities[selected] : base;
  const productionFacility = facility ? findOperationalFacility(facility, anchor, true) : null;
  if (facility && !productionFacility) return notify(`沒有可用的${buildSpecs[facility].name}。`);
  if (money < cost) return notify("資金不足。");
  if (recruits < types.length) return notify("預備役不足。建造步兵訓練營後可招募。");
  if (friendlyCount() + training.length + types.length > armyLimit())
    return notify("玩家兵力編制不足。");
  money -= cost;
  recruits -= types.length;
  for (const type of types) training.push({ type, remaining: 12, facility,
    facilityCity: Number.isInteger(productionFacility?.cityIndex) ? productionFacility.cityIndex : undefined });
  notify("已加入訓練佇列，完成後部署。");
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
function trainingRate(entry) {
  return 1 + upgradeLevel * 0.25 + (Number.isInteger(entry.facilityCity) ? 0.5 : 0);
}
function trainingFacility(entry) {
  if (Number.isInteger(entry.facilityCity)) {
    const city = cities[entry.facilityCity];
    return city?.owned && !city.uprising ? city.facilities.find((building) =>
      building.type === entry.facility && building.hp > 0) ?? null : null;
  }
  return entry.facility ? findOperationalFacility(entry.facility, base, true) : null;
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
    name: "步兵火力班",
    cost: 90,
    hp: 95,
    damage: 14,
    reload: 0.55,
    armorClass: "soft",
    speed: 2.8,
    range: 9,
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
});
function combatMultiplier(attackerType, victimType) {
  const atk = specs[attackerType], def = specs[victimType];
  if (!atk || !def) return 1;
  const cls = def.armorClass ?? "light";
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
  refinery: { name: "資源精煉廠", cost: 280, desc: "每秒額外取得 14 資金" },
  radar: { name: "防空雷達", cost: 300, desc: "基地偵查與防空射程 +50%" },
  missile: { name: "飛彈陣地", cost: 320, desc: "自動攻擊接近的敵方部隊" },
  mine: { name: "地雷防線", cost: 120, desc: "敵軍接近時引爆・範圍傷害" },
};
Object.assign(buildSpecs, {
  power: { name: "燃氣發電站", cost: 260, desc: "供電 +80 · 支援軍事生產" },
  camp: { name: "步兵訓練營", cost: 220, desc: "訓練實體步兵火力班" },
  arms: { name: "軍備製造廠", cost: 480, desc: "生產彈藥 · 解鎖自走砲" },
  supply: { name: "前線補給站", cost: 240, desc: "補充有限彈藥 · 生產補給車" },
  repair: {
    name: "裝甲維修中心",
    cost: 380,
    desc: "維修受損載具 · 生產救援拖車",
  },
});
let battleAudio = null;
let supplyStock = 900,
  formationId = 0,
  upgradeLevel = 0,
  unitFilter = "all",
  autoBuild = true;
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
    used += powerCosts[building.type] ?? 0;
  }
  return { available, used };
}
function releaseTow(unit) {
  if (!unit.tow) return;
  unit.tow.beingTowed = false;
  unit.tow.towing = false;
  unit.tow = null;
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
  if (type === "hq") {
    box(g, 0, 0.9, 0, 4.4, 1.3, 3.6, c);
    box(g, 0, 1.85, 0.15, 3.1, 0.9, 2.5, "#6f8a6b");
    box(g, 0, 1.9, -1.12, 2.4, 0.38, 0.08, glass);
    box(g, 0, 1.05, -1.86, 2.3, 0.14, 0.55, trim); // armored entrance canopy
    box(g, -1.1, 2.55, 0.2, 0.9, 0.65, 0.9, "#d2dcc0", spheregeo);
    const sat = box(g, 0.35, 2.65, 0.65, 0.85, 0.16, 0.85, "#dce6cb", cylgeo);
    sat.rotation.x = 0.45;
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
    box(g, -2.3, 6.85, 2.1, 0.9, 0.35, 0.22, "#d8e3c5");
  } else if (type === "port") {
    box(g, 0, 0.22, 0, 5.6, 0.44, 7.6, "#7b8577");
    box(g, -1.2, 1.15, -1.3, 2.4, 1.65, 2.4, c);
    box(g, -1.2, 2.05, -1.3, 2.6, 0.22, 2.6, trim);
    for (const z of [-0.2, 2.0]) {
      box(g, 1.25, 2.8, z, 0.26, 5.2, 0.26, "#d4c37b");
      box(g, -0.1, 5.3, z, 3.8, 0.26, 0.26, "#d4c37b");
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
  } else if (type === "radar") {
    box(g, 0, 0.85, 0, 2.1, 1.3, 2.1, c);
    box(g, 0, 2.1, 0, 0.65, 1.5, 0.65, steel, cylgeo);
    const dish = box(g, 0, 3.25, 0, 2.5, 1.15, 0.24, "#d3dfc0");
    dish.rotation.x = -0.35;
    box(g, 0, 4.05, 0.2, 0.55, 0.45, 0.55, "#e6ecd6", spheregeo);
  } else if (type === "missile") {
    box(g, 0, 0.65, 0, 3.2, 0.85, 3.2, steel, cylgeo);
    box(g, 0, 1.2, 0, 2.2, 0.55, 2.2, c);
    for (let i = 0; i < 4; i++) {
      const m = box(g, -0.82 + i * 0.55, 1.85, -0.1, 0.38, 0.38, 2.5, "#d8dec0");
      m.rotation.x = -0.52;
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
    hp: type === "hq" ? 2200 : 500,
    max: type === "hq" ? 2200 : 500,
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
const urbanDistricts = cities.map((city, index) => {
  const capital = city.name.includes("首");
  const rows = index >= 32 ? (capital ? 16 : 12) : index >= 20 ? (capital ? 14 : 10) : capital ? 8 : 6;
  const columns = index >= 32 ? (capital ? 18 : 14) : index >= 20 ? (capital ? 16 : 12) : 8;
  return {
    x: city.x, z: city.z, rows, columns,
    halfWidth: (columns * cityLotSpacing.x + 3.6) / 2,
    halfDepth: (rows * cityLotSpacing.z + 3.6) / 2,
  };
});
const cityFacilityTypes = ["camp", "factory", "arms", "supply", "repair", "power", "refinery", "airfield", "radar", "missile", "mine"];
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
function addOuterDistricts(city, houses, skyline, capital) {
  const offsets = [
    [38, 0], [-38, 0], [0, 39], [0, -39],
    [39, 36], [-39, 36], [39, -36], [-39, -36],
    [62, 0], [-62, 0], [0, 63], [0, -63],
  ];
  let count = 0;
  for (const [x, z] of offsets) {
    const worldX = city.x + x, worldZ = city.z + z;
    if (Math.hypot(worldX - base.x, worldZ - base.z) < 26 ||
        ![-12, 12].every((dx) => [-12, 12].every((dz) => land(worldX + dx, worldZ + dz))) ||
        urbanDistricts.some((area) =>
          Math.abs(area.x - worldX) < area.halfWidth + 14 &&
          Math.abs(area.z - worldZ) < area.halfDepth + 14)) continue;
    urbanDistricts.push({ x: worldX, z: worldZ, halfWidth: 12, halfDepth: 12 });
    city.districtHalfWidth = Math.max(city.districtHalfWidth, Math.abs(x) + 12);
    city.districtHalfDepth = Math.max(city.districtHalfDepth, Math.abs(z) + 12);
    box(houses, x, 0.11, z, 24, 0.12, 24, "#777c70");
    box(houses, x, 0.178, z, 24, 0.022, cityAvenueWidth, "#474d49");
    box(houses, x, 0.181, z, cityAvenueWidth, 0.022, 24, "#474d49");
    const industrial = city.nation === "金原公國" ? count % 2 === 1
      : city.nation === "蒼海共和國" ? count % 2 === 0 : count % 3 === 2;
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < (industrial ? 2 : 4); col++) {
        const px = x + (industrial ? (col ? 6.7 : -6.7) : [-10.7, -4.65, 4.65, 10.7][col]);
        const pz = z + [-10.2, -4.4, 4.4, 10.2][row];
        const width = industrial ? 5.3 : 2.55;
        const depth = industrial ? 2.2 : 2;
        const h = industrial ? (city.nation === "蒼海共和國" ? 2.3 : 1.6)
          : (1.7 + (row + col + count) % 3 * 0.62) * skyline.height;
        if (!placeCityLot(city, px, pz, width, depth)) continue;
        box(houses, px, h / 2, pz, width, h, depth, skyline.walls[(row + col) % 3]);
        box(houses, px, h, pz, width + 0.16, industrial ? 0.24 : 0.65, depth + 0.15,
          skyline.roof, industrial ? boxgeo : gabledRoof);
      }
    }
    count++;
    if (count >= (capital ? 6 : 4)) break;
  }
}
for (const [i, c] of cities.entries()) {
  c.max = c.hp;
  c.stock = 500;
  c.owned = false;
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
  c.districtHalfWidth = districtWidth / 2;
  c.districtHalfDepth = districtDepth / 2;
  box(houses, 0, 0.11, 0, districtWidth, 0.12, districtDepth, "#676c62");
  box(houses, 0, 0.172, 0, cityAvenueWidth, 0.02, districtDepth, "#4a504d");
  box(houses, 0, 0.173, 0, districtWidth, 0.023, cityAvenueWidth, "#4a504d");
  for (const side of [-1, 1]) {
    const curbDepth = districtDepth / 2 - avenueEdge;
    for (const segment of [-1, 1]) {
      box(details, side * avenueEdge, 0.205, segment * (avenueEdge + curbDepth / 2),
        0.14, 0.085, curbDepth, "#a3a99b");
      const crossStreetHalf = districtWidth / 2 - avenueEdge;
      box(details, segment * (avenueEdge + crossStreetHalf / 2), 0.205, side * avenueEdge,
        crossStreetHalf, 0.085, 0.14, "#a3a99b");
    }
  }
  for (let x = -districtWidth / 2 + 1; x < districtWidth / 2; x += 2.2) {
    if (Math.abs(x) > avenueEdge) box(details, x, 0.19, 0, 0.92, 0.012, 0.045, "#c2b593");
  }
  for (let z = -districtDepth / 2 + 1; z < districtDepth / 2; z += 2.2) {
    if (Math.abs(z) > avenueEdge) box(details, 0, 0.19, z, 0.045, 0.012, 0.92, "#c2b593");
  }
  let facilityOffset;
  for (let j = 0; j < rows * columns; j++) {
    const column = j % columns;
    const x = (column - (columns - 1) / 2) * cityLotSpacing.x + (column < columns / 2 ? -1.6 : 1.6),
      row = Math.floor(j / columns);
    const z = (row - (rows - 1) / 2) * cityLotSpacing.z + (row < rows / 2 ? -1.6 : 1.6);
    const h = (2 + rand() * (capital ? 9 : 4)) * skyline.height;
    const broad = j % 4 === 0;
    const width = broad ? 2.65 : 2.1;
    const depth = j % 5 === 0 ? 2.8 : 2.4;
    if (!placeCityLot(c, x, z, width, depth)) continue;
    box(details, x, 0.17, z, 3.2, 0.15, 3.5, "#8d9182");
    if (!facilityOffset) {
      facilityOffset = { x, z };
      continue;
    }
    box(houses, x, h / 2, z, width, h, depth, skyline.walls[j % 3]);
    if (h < 5 && (j + row) % 3 !== 0) {
      const pitch = c.nation === "北境同盟" ? 1.15 : 0.75;
      box(houses, x, h, z, width + 0.24, pitch, depth + 0.24, skyline.roof, gabledRoof);
    } else {
      box(houses, x, h + 0.12, z, width + 0.18, 0.25, depth + 0.18, skyline.roof);
      if (h >= 6 && (j + row) % 3 !== 1) {
        const upper = broad ? 1.7 : 1.15;
        const upperWidth = width * 0.68;
        const upperDepth = depth * 0.7;
        box(houses, x, h + 0.25 + upper / 2, z,
          upperWidth, upper, upperDepth, skyline.walls[(j + 1) % 3]);
        box(houses, x, h + 0.31 + upper, z,
          upperWidth + 0.12, 0.14, upperDepth + 0.12, skyline.roof);
        box(details, x, h + 0.75, z - upperDepth / 2 - 0.02,
          upperWidth * 0.72, 0.3, 1, "#62797b", streetFacingWindow);
      } else if (j % 3 === 0) {
        const loft = broad ? 0.85 : 0.45;
        box(houses, x + width * 0.12, h + 0.25 + loft / 2, z,
          width * 0.55, loft, depth * 0.54, skyline.rooftop);
      }
    }
    for (let floor = 1; floor < h; floor += 1.2) {
      box(details, x, floor, z - depth / 2 - 0.02,
        width * 0.76, 0.32, 1, "#62797b", streetFacingWindow);
      box(details, x + width / 2 + 0.02, floor, z,
        1, 0.32, depth * 0.78, "#62797b", sideFacingWindow);
    }
  }
  addOuterDistricts(c, houses, skyline, capital);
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
  const primaryType = cityFacilityTypes[i % cityFacilityTypes.length];
  facilityOffset ??= { x: 0, z: 0 };
  const isPortCity = c.name.includes("港") || c.name.includes("灣");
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
  const facOffsets = [
    facilityOffset,
    { x: c.districtHalfWidth + 4.4, z: -3.6 },
    { x: -(c.districtHalfWidth + 4.4), z: 3.6 },
    { x: 0, z: c.districtHalfDepth + 4.6 },
  ];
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
      mesh: fMesh,
    });
  }
  box(c.mesh, 0, 0.22, 0, 5.2, 0.14, 5.2, "#9ca494");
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
  btn.className = "city-label";
  btn.innerHTML = `<b class="city-alliance" aria-hidden="true" hidden></b><span></span>${c.name}<small>未偵查</small>`;
  btn.title = c.name;
  btn.onclick = (event) => {
    if (event.detail && dragged) return;
    selectCity(i);
    if (overviewActive) focusSelectedCity();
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
const staticCityFacilities = cities.flatMap((city) => city.facilities ?? []);
let worldFacilityCache = [];
let worldFacilityBuildingsCount = -1;
function allCityFacilities() {
  return staticCityFacilities;
}
function allWorldFacilities() {
  if (worldFacilityBuildingsCount !== buildings.length || operationalFacilityKey === "") {
    worldFacilityBuildingsCount = buildings.length;
    worldFacilityCache = buildings.concat(staticCityFacilities);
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
targetCity.onchange = () => {
  const index = Number(targetCity.value);
  selectCity(index);
  focusSelectedCity();
};
$("#focuscity").onclick = focusSelectedCity;
function selectNextEnemyCity() {
  let nearest = -1, bestDist = Infinity;
  const origin = cities[selected] ?? base;
  for (let i = 0; i < cities.length; i++) {
    const idx = (selected + 1 + i) % cities.length;
    const city = cities[idx];
    if (city.owned || playerAllied(city)) continue;
    const d = Math.hypot(city.x - origin.x, city.z - origin.z);
    if (d < bestDist) { bestDist = d; nearest = idx; }
  }
  if (nearest >= 0) {
    selectCity(nearest);
    focusSelectedCity();
  } else {
    notify("所有敵方城鎮皆已控制或結盟。");
  }
}
if ($("#nextcity")) $("#nextcity").onclick = selectNextEnemyCity;
function focusSelectedCity() {
  const city = cities[selected];
  focus.set(city.x, 0, city.z);
  zoom = Math.min(zoom, camera.aspect < 0.85 ? 100 : 72);
  cameraUpdate();
}
const battleLogEntries = [];
const battleStats = { defeated: 0, captured: 0 };
function renderBattleLog() {
  const statsEl = $("#battlestats");
  if (statsEl) statsEl.textContent = `擊毀 ${battleStats.defeated} · 佔領 ${battleStats.captured}`;
  const list = $("#battleloglist");
  if (!list || $("#battlelog")?.hidden) return;
  list.innerHTML = "";
  for (let i = battleLogEntries.length - 1; i >= 0; i--) {
    const entry = battleLogEntries[i];
    const li = document.createElement("li");
    const tm = document.createElement("time");
    tm.textContent = entry.clock;
    const span = document.createElement("span");
    span.textContent = entry.text;
    li.append(tm, span);
    list.append(li);
  }
}
const logToggle = $("#logtoggle");
const battleLogPanel = $("#battlelog");
if (logToggle && battleLogPanel) {
  const setLogOpen = (open) => {
    battleLogPanel.hidden = !open;
    logToggle.setAttribute("aria-expanded", String(open));
    if (open) renderBattleLog();
  };
  logToggle.onclick = () => setLogOpen(battleLogPanel.hidden);
  const closeLog = $("#closelog");
  if (closeLog) closeLog.onclick = () => setLogOpen(false);
}
function notify(t) {
  $("#toast").textContent = t;
  $("#toast").style.opacity = 1;
  toastTime = 6;
  const clockStr = `${Math.floor(time / 60).toString().padStart(2, "0")}:${Math.floor(time % 60).toString().padStart(2, "0")}`;
  if (battleLogEntries.at(-1)?.text !== t) {
    battleLogEntries.push({ clock: clockStr, text: t });
    if (battleLogEntries.length > 24) battleLogEntries.shift();
    if (!battleLogPanel?.hidden) renderBattleLog();
  }
}
function selectCity(i) {
  selected = i;
  updateTarget();
}
function updateTarget() {
  const c = cities[selected];
  const scout = scoutTimers.find((mission) => mission.index === selected);
  const scoutButton = $("#scout");
  scoutButton.disabled = !!scout || c.scouted || c.owned;
  scoutButton.textContent = scout ? `偵查剩 ${Math.ceil(scout.t)} 秒`
    : c.owned || c.scouted ? "情報已掌握" : "偵查 $100";
  ring.position.set(c.x, 0.25, c.z);
  $("#targetname").textContent = c.name;
  targetCity.value = String(selected);
  $("#targetdesc").textContent =
    c.nation +
    " · " +
    (c.owned ? `城鎮耐久 ${Math.ceil(c.hp)} / ${c.max} · 陸軍駐防減傷 25%`
      : c.scouted ? "城市地形 · 守軍減傷 25%" : "情報不足 · 需要偵查");
  if (c.owned && Number.isFinite(c.stability)) {
    $("#targetdesc").textContent += ` · 穩定 ${Math.ceil(c.stability)}%`;
  }
  if (c.owned && c.autonomous) $("#targetdesc").textContent += " · 自治城市（民兵支援、不徵調居民）";
  if (c.owned && c.abandoned) $("#targetdesc").textContent += " · 已撤出駐軍，仍屬我方（穩定度持續變化）";
  if (c.owned) {
    const facilities = (c.facilities ?? []).filter((facility) => facility.hp > 0)
      .map((facility) => buildSpecs[facility.type]?.name).filter(Boolean);
    if (facilities.length) $("#targetdesc").textContent += ` · 接管設施：${facilities.join("、")}`;
  }
  for (const facility of c.facilities ?? []) facility.mesh.visible = facility.hp > 0 && (c.owned || c.scouted);
  const allies = allianceMembers(c);
  if (c.sharedBy != null) $("#targetdesc").textContent += ` · 與${cities[c.sharedBy]?.name ?? "盟友"}共同駐守（收入五成支援盟軍）`;
  if (playerAllied(c)) $("#targetdesc").textContent += " · 玩家盟友";
  if (allianceOffer === selected) $("#targetdesc").textContent += " · 對方邀請你加入聯盟";
  if (allies.length) $("#targetdesc").textContent +=
    ` · ${allianceLabel(c, allies)} · 盟友 ${allies.map((city) => city.name).join("、")}`;
  if (c.scouted && !c.owned) {
    $("#targetdesc").textContent += (c.alertUntil ?? 0) > time
      ? " · 敵軍警戒中"
      : " · 日常巡邏";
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
  $("#outpost").hidden = !c.owned;
  $("#autonomous").hidden = !c.owned;
  $("#autonomous").disabled = c.uprising || c.abandoned;
  $("#autonomous").textContent = c.autonomous ? "降格為一般佔領城市" : "升格為自治城市";
  $("#outpost").disabled = c.uprising;
  $("#outpost").textContent = c.outpost ? "撤除據點" : "設立據點 $300";
  $("#localrecruits").hidden = !c.owned || !c.outpost || c.autonomous;
  $("#localrecruits").disabled = (c.outpostRecruitAt ?? 0) > time || recruits >= reserveLimit || c.uprising;
  $("#inviteally").hidden = c.owned || playerAllied(c);
  $("#invitewar").hidden = !playerAllied(c) || !rivalGuards(selected).length;
  $("#leavealliance").hidden = playerAlliance == null;
  $("#allianceoffer").hidden = allianceOffer !== selected;
  $("#rejectalliance").hidden = allianceOffer !== selected;
  $("#ferryarmy").hidden = cityIsland(c) === cityIsland(base);
  $("#ferryarmy").disabled = playerAllied(c);
  $("#attack").disabled = playerAllied(c);
  $("#suppress").disabled = playerAllied(c);
  $("#extractarmy").hidden = cityIsland(c) === cityIsland(base);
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
    ? (raidTarget ? "反攻目標" : recovering(c) ? "城鎮整補中" : "我方領土")
    : c.scouted
      ? "已偵查"
      : "未知防禦";
  const stationed = units.filter((unit) => unit.enemy !== c.owned &&
    !unit.dead && unit.mode === "guard" && unit.guardCity === selected).length;
  $("#defense").textContent = c.owned
    ? c.autonomous
      ? `自治軍 ${units.filter((unit) => unit.autonomousHome === selected && !unit.dead).length} 支 · 預備 ${c.reserveRoster?.length ?? 0} 支`
      : `駐軍 ${stationed} 支`
    : c.scouted
      ? `駐軍 ${stationed} 支 · 預備 ${c.reserveRoster?.length ?? 0} 支 · 工事 ${Math.ceil(c.fort)}`
      : "未知";
  $("#defensebar").style.width = (clamp(c.hp / c.max, 0, 1) * 100) + "%";
  $("#reward").textContent = `+${c.reward} / 秒`;
  $("#recallguard").hidden = !c.owned || !units.some((unit) => !unit.enemy && !unit.dead &&
    unit.guardCity === selected && unit.autonomousHome == null);
  const front = c.owned ? [] : units.filter((unit) => assignedToFront(unit, selected));
  const order = attackOrders.get(selected);
  $("#retreatfront").hidden = front.length === 0 && !order;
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
  if (order && order.status !== "") status.push(order.status ?? "已接受命令 · 準備出擊");
  $("#attackhint").textContent = status.length ? status.join(" · ")
    : c.owned ? "指派待命陸軍駐守此城" : "點選地圖城鎮以切換目標";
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
    c.raidTarget = c.owned && raidTargets.has(i);
    c.activeFront = !c.owned && activeFronts.has(i);
    c.label.classList.toggle("raid-target", c.raidTarget);
    const repairing = !c.raidTarget && recovering(c);
    c.label.classList.toggle("recovering", repairing);
    const status = c.uprising ? "叛變中" : c.raidTarget ? "反攻目標" : allianceOffer === i ? "結盟邀請"
      : c.autonomous ? "自治城市" : playerAllied(c) ? "玩家盟友"
      : c.owned && c.stability <= 20 ? "叛變風險" : c.activeFront ? "我方戰線" : repairing ? "整補中"
      : c.owned ? "已佔領" : c.scouted ? "已偵查" : "未偵查";
    c.label.querySelector("small").textContent = status;
    c.label.setAttribute("aria-label", `${c.name}，${status}${alliance ? `，${alliance}` : ""}`);
    const optionLabel = c.name + " · " + status;
    if (targetOptions[i].textContent !== optionLabel) {
      targetOptions[i].textContent = optionLabel;
    }
  });
}
function addUnit(type, enemy = false, x = null, z = null, restoring = false) {
  if (!restoring && !enemy && friendlyCount() >= armyLimit()) return null;
  const s = specs[type],
    mesh = createMilitaryModel(type, enemy ? (x > 130 ? 2 : x > 0 ? 3 : 1) : 0);
  const isSea = s.domain === "sea";
  const dock = isSea && !enemy && x == null
    ? buildings.filter((building) => building.type === "port" && building.hp > 0)
      .reduce((nearest, port) => !nearest || Math.hypot(port.x - base.x, port.z - base.z) <
        Math.hypot(nearest.x - base.x, nearest.z - base.z) ? port : nearest, null) ?? fleetHarbor
    : fleetHarbor;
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
  if (s.domain === "air" && !enemy && x === null) {
    const airport = buildings.find((b) => b.type === "airfield");
    if (airport) {
      unit.x = airport.x + 4;
      unit.z = airport.z - 10;
      unit.takeoff = 3;
    }
  }
  mesh.position.set(
    unit.x,
    s.domain === "air" ? 8 : isSea ? -0.6 : 0.25,
    unit.z,
  );
  scene.add(mesh);
  units.push(unit);
  return unit;
}
addUnit("tank");
addUnit("apc");
addUnit("infantry");
const icons = {
  factory:
    '<path d="M8 30V15l13 6v-6l13 6V10h10v20Z M14 30v-6h6v6m5-6h5m5 0h5M36 10V5h6v5"/>',
  airfield:
    '<path d="M7 29h46M12 27V15l10-8 10 8v12m-15 0v-9h10v9M41 4v22m-8-13 8-3 8 3m-13 8h10"/>',
  port: '<path d="M8 29h44M15 28V7h5v21M20 8h24v5H20m18 0v9m-4 0h8M7 32l5-2 5 2 5-2 5 2 5-2 5 2 5-2 5 2"/>',
  refinery:
    '<path d="M10 29V10q6-7 12 0v19Zm20 0V10q6-7 12 0v19ZM10 14h12m8 0h12M22 25h8"/>',
  radar:
    '<path d="M25 30V17M16 30h18M13 8q12 22 25 0ZM25 15l10-12m5 0q10 8 0 15"/>',
  missile:
    '<path d="M12 30h36M17 29v-8h25v8M20 21 28 5l4 2-8 16m6-2L38 5l4 2-8 16"/>',
  mine: '<path d="M8 27h13v-5H8Zm21 0h13v-5H29ZM14 22v-7m21 7v-7M9 13l-3-3m13 3 3-3m8 3-3-3m13 3 3-3"/>',
  tank: '<path d="M8 27h42l-4 5H12Zm5 0V17h25l7 10M22 17v-7h16v7m-8-5H7"/>',
  apc: '<path d="M9 26V14h30l10 12Zm5 0v5m10-5v5m12-5v5m9-5v5M20 14V8h15v6"/>',
  jet: '<path d="m30 3-4 14-19 8v3l19-3v7l4-2 4 2v-7l19 3v-3l-19-8Z"/>',
  heli: '<path d="M8 6h42M29 6v7m-12 9q0-10 15-10l8 9h13v4H36q-16 10-19-3ZM15 31h25m-18-5v5m11-5v5"/>',
  ship: '<path d="m7 23 7 8h33l7-8ZM18 23v-8h20v8m-15-8V9h12v6m-6-6V3m0 3h13m-2 17v-5h6v5"/>',
};
function renderCards() {
  const entries =
    tab === "build"
      ? buildSpecs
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
        `<button class="card ${placement === key ? "active" : ""}" data-item="${key}" aria-label="${s.name}，${s.cost} 資金"><div class="icon"><svg viewBox="0 0 60 36">${icons[key] ?? icons[{ heavy: "tank", recon: "apc", artillery: "tank", infantry: "apc", attackheli: "heli", transportheli: "heli", interceptor: "jet", bomber: "jet", truck: "apc", recovery: "apc", destroyer: "ship", power: "refinery", camp: "factory", arms: "factory", supply: "refinery", repair: "factory" }[key]] ?? icons.ship}</svg></div><span class="price">${s.cost}</span><h3>${s.name}</h3><p>${s.desc ?? `${s.domain === "land" ? "陸軍" : s.domain === "air" ? "空軍" : "海軍"} · 火力 ${s.damage} / 裝甲 ${s.hp}${s.domain === "sea" ? ` · 射程 ${s.range}${s.aircraftRange ? ` · 艦載機 ${s.aircraftRange}` : ""}` : ""}`}</p><small>${tab === "build" ? `<strong data-building-count="${key}"></strong>` : hasOperationalFacility(s.need) ? "設施生產 · 城市設施加速" : `需要${buildSpecs[s.need].name}`}</small></button>`,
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
          if (money < s.cost)
            return notify("資金不足，請等待收入或佔領更多城鎮。");
          if (tab !== "build" && !powered())
            return notify("電力不足，請先建造燃氣發電站。");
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
              key === "port"
                ? "港口會建在目前選取的己方島嶼海岸。點選地圖確認。"
                : "點選主基地 55 格範圍內的陸地放置建築。",
            );
          } else {
            if (!hasOperationalFacility(s.need))
              return notify(`請先建造或佔領${buildSpecs[s.need].name}。`);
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
function cancel() {
  demolishing = false;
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
function hasBuildingSpace(key, x, z) {
  if (cityBuildingAt(x, z, key === "airfield" ? 9 : 3)) return false;
  return buildings.every((building) => {
    const clearance = key === "airfield" || building.type === "airfield" ? 17 : 7;
    return Math.hypot(building.x - x, building.z - z) >= clearance;
  });
}
function placementIssue(key, x, z) {
  if (buildings.length >= 120) return "已達建築上限 120。";
  if (key !== "port" && (!land(x, z) ||
      ![base, ...cities.filter((city) => city.owned)].some(
        (anchor) => Math.hypot(x - anchor.x, z - anchor.z) < 55))) {
    return "請選擇基地或已佔領城市周圍 55 格內的陸地。";
  }
  if (!hasBuildingSpace(key, x, z)) return "此處已有建築，請選擇其他空地。";
  return money < buildSpecs[key].cost ? "資金不足。" : "";
}
function previewBuild(point) {
  if (placement === "port") {
    const berth = freeSpot("port");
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
    const berth = freeSpot("port");
    if (!berth) return notify("這座島已有港口，或沒有空的泊位。");
    point.set(berth.x, 0, berth.z);
  }
  const { x, z } = point;
  const issue = placementIssue(placement, x, z);
  if (issue) return notify(issue);
  const spec = buildSpecs[placement];
  money -= spec.cost;
  addBuilding(placement, x, z);
  notify(`${spec.name}建造完成。`);
  cancel();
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
  const distance = (island) => Math.abs(Math.hypot((port.x - island.x) / island.radiusX,
    (port.z - island.z) / island.radiusZ) - 1) * Math.min(island.radiusX, island.radiusZ);
  return islands.reduce((nearest, island) => distance(island) < distance(nearest) ? island : nearest);
}
function freeSpot(key, anchor = cities[selected].owned ? cities[selected] : base) {
  if (key === "port") {
    const island = cityIsland(anchor);
    if (!island || buildings.some((building) => building.hp > 0 && building.type === "port" &&
        portIsland(building) === island)) return null;
    if (island === cityIsland(base) && hasBuildingSpace(key, fleetHarbor.x, fleetHarbor.z)) return fleetHarbor;
    return seaWaypoints.filter((point) => portIsland(point) === island &&
      hasBuildingSpace(key, point.x, point.z)).reduce((nearest, point) =>
      !nearest || Math.hypot(point.x - anchor.x, point.z - anchor.z) <
      Math.hypot(nearest.x - anchor.x, nearest.z - anchor.z) ? point : nearest, null);
  }
  for (let radius = 10; radius < 52; radius += 8)
    for (let a = 0; a < Math.PI * 2; a += 0.65) {
      const x = anchor.x + Math.cos(a) * radius,
        z = anchor.z + Math.sin(a) * radius;
      if (land(x, z) && hasBuildingSpace(key, x, z))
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
  '<button id="quickarmy">組建先遣隊 $650</button><button id="upgrade">總部升級 $250</button><button id="autobuild">自動配置：開</button><select id="unitfilter" aria-label="兵種分類"><option value="all">全部兵種</option><option value="land">陸軍</option><option value="air">空軍</option><option value="sea">海軍</option><option value="support">後勤與偵查</option></select>';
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
  if (!powered()) return notify("供電不足，請先建造或佔領燃氣發電站。");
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
    if (!powered()) return notify("招募進度已保留，恢復供電後會自動繼續。");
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
const ferryButton = document.createElement("button");
ferryButton.id = "ferryarmy";
ferryButton.textContent = "海運陸軍";
extra.append(ferryButton);
ferryButton.onclick = () => sendFerry(selected);
const extractButton = document.createElement("button");
extractButton.id = "extractarmy";
extractButton.textContent = "接回陸軍";
extra.append(extractButton);
extractButton.onclick = () => extractArmy(selected);
function openAlliedWarInvite(allyIndex) {
  const ally = cities[allyIndex];
  if (!playerAllied(ally)) return notify("必須先與這座城市結盟，才能邀請參戰。");
  const targets = cities.map((city, index) => ({ city, index })).filter(({ city }) =>
    !city.owned && !playerAllied(city) && city.sharedBy == null);
  if (!targets.length) return notify("目前沒有可邀請盟軍進攻的目標。");
  const dialog = document.createElement("dialog");
  dialog.className = "allied-war-dialog";
  dialog.innerHTML = '<h2>邀請聯盟參戰</h2><p>邀請會送達所有盟城，各城自行決定是否出兵。</p><label>目標城鎮 <select aria-label="盟軍進攻目標"></select></label><div class="ally-actions"><button data-join>邀請助攻</button><button class="primary" data-joint>提議共同佔領</button></div><form method="dialog"><button>取消</button></form>';
  const select = dialog.querySelector("select");
  for (const { city, index } of targets) {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = `${city.name} · ${city.nation}`;
    select.append(option);
  }
  const wasPaused = paused;
  paused = true;
  document.body.append(dialog);
  dialog.addEventListener("close", () => {
    paused = wasPaused;
    dialog.remove();
  }, { once: true });
  for (const [selector, joint] of [["[data-join]", false], ["[data-joint]", true]]) {
    dialog.querySelector(selector).onclick = () => {
      const target = Number(select.value);
      dialog.close();
      const destination = cities[target];
      const allies = cities.map((city, index) => ({ city, index }))
        .filter(({ city }) => playerAllied(city))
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
  dialog.showModal();
}
function alliedAttackSlots(targetIndex) {
  const committed = units.filter((unit) => unit.allyTroop && !unit.dead && unit.mode !== "allyReturn" &&
    (unit.target === targetIndex || unit.resumeTarget === targetIndex)).length;
  return Math.max(0, 8 - committed);
}
function dispatchAlliedWar(allyIndex, targetIndex, jointOccupation) {
  const ally = cities[allyIndex], target = cities[targetIndex];
  if (!playerAllied(ally) || !target || target.owned || playerAllied(target) || target.sharedBy != null)
    return 0;
  const guards = rivalGuards(allyIndex);
  const ready = guards.filter((unit) => unit.ammo >= 1 && unit.hp > unit.max * 0.35 &&
    specs[unit.type].damage > 0 && (specs[unit.type].domain === "air" || cityIsland(unit) === cityIsland(target)));
  const attackers = ready.filter((unit) => !specs[unit.type].antiAir);
  const support = ready.filter((unit) => specs[unit.type].antiAir);
  const homeThreatened = needsAlliedSupport(allyIndex) || [...rivalMissions.values()].some((mission) =>
    mission.target === allyIndex && mission.phase === "attack");
  const alreadyEngaged = units.some((unit) => unit.allyTroop && !unit.dead &&
    unit.allyHome === allyIndex && unit.target === targetIndex);
  if (homeThreatened || alreadyEngaged || ally.stock < 40 || !attackers.length) return 0;
  const keepAtHome = Math.max(1, Math.ceil(guards.length * 0.4));
  const targetDefenders = rivalGuards(targetIndex).length;
  const playerForce = units.filter((unit) => !unit.enemy && !unit.allyTroop && !unit.dead &&
    unit.target === targetIndex && ["attack", "suppress"].includes(unit.mode)).length;
  const requested = Math.min(6, 4 + Math.floor(Math.max(targetDefenders, playerForce) / 3));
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
  unit.mesh.position.set(unit.x, specs[unit.type].domain === "air" ? 10 : 0.25, unit.z);
  scene.add(unit.mesh);
  Object.assign(unit, { mode: "guard", target: null, guardCity: home.index, formation: null });
}
const cityActions = {
  autonomous: ["升格自治城市", () => {
    const city = cities[selected];
    if (!city.owned || city.abandoned || city.uprising) return;
    city.autonomous = !city.autonomous;
    city.stability = city.autonomous ? Math.max(70, city.stability ?? 70) : city.stability;
    if (city.autonomous) {
      city.abandoned = false;
      replenishAutonomousGarrison(selected);
      for (const unit of units) if (!unit.enemy && unit.target === selected &&
          ["attack", "suppress"].includes(unit.mode)) recallUnit(unit);
    } else {
      demobilizeAutonomousGarrison(selected);
    }
    updateUI();
    save();
    notify(`${city.name}已${city.autonomous ? "升格為自治城市" : "降格為一般佔領城市"}。`);
  }],
  outpost: ["設立據點 $300", () => {
    const city = cities[selected];
    if (!city.owned || city.uprising) return;
    if (city.outpost) {
      city.outpost = false;
      notify(`${city.name}據點已撤除。`);
      return;
    }
    if (money < 300) return notify("設立據點需要 $300。");
    money -= 300;
    city.outpost = true;
    city.stability = Math.min(100, (city.stability ?? 70) + 20);
    notify(`${city.name}據點已建立。`);
  }],
  localrecruits: ["調用本地兵員", () => {
    const city = cities[selected];
    if (!city.owned || !city.outpost || city.autonomous || city.uprising || (city.outpostRecruitAt ?? 0) > time ||
        recruits >= reserveLimit) return;
    const count = Math.min(6, reserveLimit - recruits);
    recruits += count;
    city.outpostRecruitAt = time + 90;
    notify(`${city.name}提供 ${count} 名預備役，可用於部隊訓練。`);
  }],
  inviteally: ["邀請結盟", () => {
    const city = cities[selected];
    if (city.owned || playerAllied(city)) return;
    if (units.some((unit) => !unit.enemy && !unit.dead &&
        (unit.target === selected && ["attack", "suppress"].includes(unit.mode) ||
          unit.ferryDestination === selected && approachingLanding(unit))))
      return notify("對方拒絕戰時邀請。先撤離該戰線再邀請。");
    if (!joinPlayerAlliance(city)) return notify("對方已有其他聯盟。可先退出目前的聯盟，再申請加入。");
    notify(`已和${city.name}結盟。`);
  }],
  invitewar: ["邀請聯盟參戰", () => openAlliedWarInvite(selected)],
  leavealliance: ["退出聯盟", () => {
    for (const unit of units) if (unit.allyTroop) returnAlliedTroop(unit);
    for (const city of cities) if (city.sharedBy != null) city.sharedBy = undefined;
    playerAlliance = null;
    allianceOffer = null;
    nextPlayerOffer = time + 90;
    notify("已退出聯盟；盟軍部隊正撤回，已共同駐守城市停止分配收入。");
  }],
  allianceoffer: ["接受結盟邀請", () => {
    if (allianceOffer === selected && joinPlayerAlliance(cities[selected])) notify("已接受結盟邀請。");
  }],
  rejectalliance: ["拒絕結盟邀請", () => {
    if (allianceOffer === selected) allianceOffer = null;
    nextPlayerOffer = time + 120;
  }],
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
}
const abandonButton = document.createElement("button");
abandonButton.id = "abandoncity";
abandonButton.textContent = "撤出駐軍";
extra.append(abandonButton);
abandonButton.onclick = () => {
  const index = selected;
  const city = cities[index];
  if (!city.owned || !window.confirm(`從${city.name}撤出駐軍？城市仍屬我方，但無駐軍時穩定度會持續下降。`)) return;
  if (city.autonomous) {
    demobilizeAutonomousGarrison(index);
    city.autonomous = false;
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
};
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
  ".tactics{display:flex;gap:5px;flex-wrap:wrap;margin-top:13px}.tactics button{flex:1;padding:6px 3px;font-size:11px;white-space:nowrap}.target{max-height:calc(100vh - 440px);overflow:auto;scrollbar-width:thin;scrollbar-color:#758b73 #142326}@media(max-height:850px){.target{top:145px;max-height:calc(100vh - 420px)}.target p{margin-bottom:10px}.target h2{margin-top:10px}.target .primary{margin-top:12px}.target small{margin-top:8px}}@media(max-width:560px){.target{top:119px;max-height:calc(100vh - 365px)}.tactics{margin-top:9px}.tactics button{font-size:11px}.target-stat{font-size:11px}.mission{pointer-events:none}.mission button{pointer-events:auto}}.allied-war-dialog{max-width:min(92vw,520px);background:#193035;color:#e5ecd3;border:1px solid #bfd69380;border-radius:14px;padding:24px;font:14px sans-serif}.allied-war-dialog::backdrop{background:#07110ed9}.allied-war-dialog p{line-height:1.7;color:#c7d6cd}.allied-war-dialog label{display:grid;gap:8px}.allied-war-dialog select{padding:10px;background:#24352f;color:#e5ecd3;border:1px solid #ffffff36}.allied-war-dialog .ally-actions{display:grid;gap:8px;margin:18px 0}.allied-war-dialog button{padding:10px;background:#24352f;color:#e5ecd3;border:1px solid #ffffff24;border-radius:8px}.allied-war-dialog form{text-align:right}.allied-war-dialog .primary{background:#d9ee91;color:#1a2c26}";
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
  return !u.enemy && !u.allyTroop && u.autonomousHome == null && !u.dead && !u.disabled && u.ammo >= 1 &&
    u.hp > u.max * 0.35 && specs[u.type].damage > 0;
}
function enemyRepairFacility(unit, anchor = unit) {
  const home = cities[unit.guardCity];
  if (!home || home.owned) return null;
  const island = cityIsland(anchor);
  return cities.reduce((nearest, city) => {
    if (city.owned || (city !== home && !citiesAllied(home, city)) || cityIsland(city) !== island) return nearest;
    const repair = city.facilities.find((facility) => facility.type === "repair" && facility.hp > 0);
    if (!repair) return nearest;
    return !nearest || Math.hypot(anchor.x - repair.x, anchor.z - repair.z) <
      Math.hypot(anchor.x - nearest.x, anchor.z - nearest.z) ? repair : nearest;
  }, null);
}
function navalSupportRange(type) {
  return specs[type].aircraftRange ?? specs[type].range;
}
function order(mode, target = selected, limit = Number(squadSize.value), automatic = false) {
  if (playerAllied(cities[target])) return false;
  if (campaignDefeated()) return false;
  const c = cities[target];
  if (c.owned || playerAllied(c)) return;
  const canReach = (u) => !(automatic && u.type === "landing") &&
    (specs[u.type].domain === "air" ||
      (specs[u.type].domain === "land" && cityIsland(u) === cityIsland(c)) ||
      (specs[u.type].domain === "sea" && (u.type === "landing" ||
        Math.hypot(c.navalPosition.x - c.x, c.navalPosition.z - c.z) <= navalSupportRange(u.type))));
  const available = units.filter(
    (u) => readyToFight(u) && canReach(u) && u.guardCity == null &&
      (u.mode === "idle" ||
        (u.mode === "reinforce" && u.resumeTarget === target) ||
        (["attack", "suppress"].includes(u.mode) && u.mode !== mode && u.target === target)),
  );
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
      spare.push(...guards.filter((unit) => unit !== defender && canReach(unit)));
    }
    spare.sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z));
    for (const unit of spare) {
      if (available.length >= limit &&
          (specs[unit.type].antiAir || available.some((candidate) => !specs[candidate.type].antiAir))) continue;
      reinforcements.add(unit);
      available.push(unit);
    }
  }
  if (automatic && (available.length < 3 ||
      available.every((unit) => specs[unit.type].antiAir))) return false;
  if (!available.length) return notify("此戰線沒有可派遣的部隊。請訓練新部隊，或等候其他部隊返回。");
  if (!available.some((u) => !specs[u.type].antiAir))
    return notify("防空單位需要搭配坦克、步兵或其他對地部隊攻城。");
  if (available.length < 3)
    return notify("協同進攻至少需要 3 支有彈藥且狀態良好的作戰單位。");
  if (mode === "suppress" && !c.scouted)
    return notify("必須先偵查才能精準攻擊防禦設施。");
  available.sort((a, b) => Number(specs[a.type].antiAir === true) - Number(specs[b.type].antiAir === true));
  const squad = available.slice(0, limit);
  const calledUp = squad.filter((unit) => reinforcements.has(unit)).length;
  const id = ++formationId;
  const rallyUnits = squad.filter((unit) => specs[unit.type].domain === "land");
  if (!rallyUnits.length) rallyUnits.push(...squad);
  const rallyX = rallyUnits.reduce((a, u) => a + u.x, 0) / rallyUnits.length,
    rallyZ = rallyUnits.reduce((a, u) => a + u.z, 0) / rallyUnits.length;
  formations.push({ id, t: 5, launched: false });
  for (const u of squad) {
    if (reinforcements.has(u)) {
      u.originCity ??= u.guardCity;
      u.guardCity = undefined;
    }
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
    if (unit.enemy || unit.dead || unit.disabled || unit.mode !== "idle" ||
      unit.ammo < 1 || unit.hp <= unit.max * 0.35 || spec.damage <= 0 ||
      (spec.domain !== "air" && (spec.domain !== "land" || cityIsland(unit) !== cityIsland(city)))) continue;
    const candidateDistance = Math.hypot(unit.x - city.x, unit.z - city.z);
    if (candidateDistance < distance) {
      nearest = unit;
      distance = candidateDistance;
    }
  }
  if (!nearest) return notify("需要一支有彈藥且狀態良好的待命部隊。");
  postGarrison(nearest, selected);
  notify(`${specs[nearest.type].name}已奉命前往${city.name}駐防。`);
  updateTarget();
}
function postGarrison(unit, index) {
  cities[index].abandoned = false;
  Object.assign(unit, { mode: "guard", guardCity: index, target: null, resumeTarget: null,
    formation: null, rally: false, lastCombatAt: time });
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
$("#attack").onclick = () => {
  if (campaignDefeated()) return showDefeat();
  if (cities[selected].owned) return assignGarrison();
  attackOrders.set(selected, { limit: Number(squadSize.value), expedite: true });
  updateAttackOrders();
  updateTarget();
  save();
};
$("#suppress").onclick = () => order("suppress");
function unitFront(unit) {
  if (unit.enemy || unit.dead) return null;
  return unit.target ?? (["reinforce", "repair", "resupply", "disabled"].includes(unit.mode)
    ? unit.resumeTarget ?? null : null);
}
function assignedToFront(unit, target) {
  return unitFront(unit) === target;
}
$("#retreatfront").onclick = () => {
  if (campaignDefeated()) return showDefeat();
  attackOrders.delete(selected);
  for (const ship of units) {
    if (!ship.enemy && ship.ferryDestination === selected) recallFerry(ship);
  }
  const front = units.filter((unit) => assignedToFront(unit, selected));
  front.forEach(recallUnit);
  notify(`${cities[selected].name}戰線的 ${front.length} 支部隊已奉命撤回。`);
  updateTarget();
  save();
};
function recallUnit(unit) {
  if (unit.ferry || unit.ferryStage) return;
  if (unit.autonomousHome != null) {
    if (!unit.disabled) unit.mode = "guard";
    unit.target = null;
    unit.resumeTarget = null;
    return;
  }
  unit.mode = "retreat";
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
  units.filter((ship) => !ship.enemy && ship.ferryStage).forEach(recallFerry);
  units.filter((unit) => !unit.enemy).forEach(recallUnit);
  notify("全軍撤退至基地。");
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
function projectile(from, to, color, hit) {
  if (Math.hypot(from.x - focus.x, from.z - focus.z) < 120) battleAudio?.shot();
  if (shots.length >= 100) {
    hit();
    return;
  }
  const m = acquirePooledMesh(shotMeshPool, color);
  m.scale.set(0.14, 0.14, 0.68);
  m.position.copy(from);
  m.lookAt(to);
  if (effects.length < 96 && Math.hypot(from.x - focus.x, from.z - focus.z) < 150) {
    const flash = acquirePooledMesh(effectMeshPool, "#fff2b2");
    flash.scale.setScalar(0.38);
    flash.position.copy(from);
    effects.push({ mesh: flash, vx: 0, vy: 0.5, vz: 0, t: 0.08 });
  }
  shots.push({
    mesh: m,
    start: from.clone(),
    end: to.clone(),
    t: 0,
    duration: Math.max(0.12, from.distanceTo(to) / 42),
    hit,
  });
}
function damageUnit(u, n) {
  if (u.dead || u.disabled) return;
  u.lastCombatAt = time;
  const post = cities[u.guardCity];
  const inDefensiveTerrain = u.mode === "guard" && specs[u.type].domain === "land" &&
    post && post.owned !== u.enemy && Math.hypot(u.x - post.x, u.z - post.z) <= 13;
  const recoveryArmor = !u.enemy && u.type === "recovery" ? (u.tow ? 0.10 : 0.25) : 1;
  u.hp -= n * recoveryArmor * (inDefensiveTerrain ? 0.75 : 1);
  if (u.hp <= 0) {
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
      u.mesh.rotation.z = 0.13;
      if (!u.enemy) notify(
        u.type === "recovery"
          ? "救援車失去動力。"
          : "我方載具失去動力，派出裝甲救援拖車可回收維修。",
      );
    } else {
      u.dead = true;
      if (u.enemy) battleStats.defeated++;
      explode(u.x, u.mesh.position.y + 1, u.z);
    }
  }
}
function hostileCityDefender(unit, city) {
  const spec = specs[unit.type];
  return unit.enemy && !unit.dead && !unit.ferry && unit.mode !== "aboard" &&
    spec.domain === "land" && spec.damage > 0 && !playerAllied(cities[unit.guardCity]) &&
    Math.hypot(unit.x - city.x, unit.z - city.z) < 13;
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
  c.formerAllianceId = c.allianceId;
  c.owned = true;
  battleStats.captured++;
  c.abandoned = false;
  c.autonomous = false;
  c.allianceId = undefined;
  c.reserveRoster ??= [];
  c.stability = 70;
  c.uprising = false;
  operationalFacilityKey = "";
  c.hp = c.max;
  c.fort = 0;
  c.defMesh.visible = false;
  c.flag.material = mat("#d9ee91");
  c.scouted = true;
  c.requiresRescout = false;
  for (const facility of c.facilities ?? []) {
    facility.mesh.visible = facility.hp > 0;
    facility.lastCombatAt = -Infinity;
  }
  operationalFacilityKey = "";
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
  notify(
    nationDone
      ? `${c.nation}全境已控制！收入增加，獎勵 250。`
      : `成功佔領${c.name}！每秒收入 +${c.reward}。`,
  );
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
  if (placement && e.pointerType !== "touch") {
    const point = worldPoint(e);
    ghost.visible = !!point;
    if (point) previewBuild(point);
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
  if (demolishing) {
    let building = null;
    let nearest = Infinity;
    for (const item of buildings) {
      const distance = Math.hypot(item.x - p.x, item.z - p.z);
      if (distance < nearest && distance < (item.type === "airfield" ? 10 : 4)) {
        building = item;
        nearest = distance;
      }
    }
    if (!building) return notify("請點選要拆除的設施。");
    if (building.type === "hq") return notify("指揮總部無法拆除。");
    demolitionTarget = building;
    $("#demolish-title").textContent = `拆除${buildSpecs[building.type].name}？`;
    const before = powerBalance();
    const after = powerBalance(building);
    const effects = [];
    if (before.used !== after.used || before.available !== after.available) {
      effects.push(`電力 ${before.used} / ${before.available} → ${after.used} / ${after.available}`);
      if (after.used > after.available) effects.push("拆除後將缺電。");
    }
    if (building.type === "camp" && !buildings.some((item) =>
      item !== building && item.type === "camp" && item.hp > 0)) {
      effects.push("招募與需要訓練營的訓練將暫停。");
    }
    $("#demolish-effects").textContent = effects.join(" ");
    $("#demolish-dialog").showModal();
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
    let nearest = -1,
      dist = 9;
    cities.forEach((c, i) => {
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < dist) {
        dist = d;
        nearest = i;
      }
    });
    if (nearest >= 0) selectCity(nearest);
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
renderer.domElement.addEventListener("contextmenu", (event) => event.preventDefault());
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
  if (e.key === "Escape") cancel();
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
let simSpeed = gameStorage.getItem("warclash-speed") === "2" ? 2 : 1;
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
    simSpeed = simSpeed === 1 ? 2 : 1;
    gameStorage.setItem("warclash-speed", String(simSpeed));
    applySimSpeed();
    notify(simSpeed === 2 ? "已切換為 2x 戰場加速。" : "已恢復 1x 標準速度。");
  };
}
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
  scene.remove(building.mesh);
  buildings.splice(index, 1);
  cancel();
  updateUI();
  save();
  notify(`已拆除${buildSpecs[building.type].name}。`);
};
demolishButton.id = "demolish";
demolishButton.textContent = "拆除設施";
demolishButton.setAttribute("aria-pressed", "false");
logistics.append(demolishButton);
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
const idleLabel = document.createElement("label");
idleLabel.innerHTML = '<input type="checkbox" id="showidleunits"> 顯示待命部隊（效能吃緊時減量）';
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
function campaignDefeated() {
  return !won && buildings.some((building) => building.type === "hq" && building.hp <= 0);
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
  showHelp();
  $("#overlaytitle").textContent = "基地已失守。";
  $("#overlaytext").textContent = "敵軍摧毀了指揮中心。你可以重新部署，或關閉此視窗以備份戰役。";
  $("#begin").textContent = "重新部署";
  $("#begin").onclick = restartCampaign;
}
function showHelp(victory = false) {
  const overlay = $("#overlay");
  if (overlay.hidden) {
    helpWasPaused = paused;
    helpReturnFocus = document.activeElement;
  }
  paused = true;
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
$("#overlay").addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.stopPropagation();
    closeHelp();
  } else if (event.key === "Tab") {
    event.preventDefault();
    (document.activeElement === $("#closehelp") ? $("#begin") : $("#closehelp")).focus();
  }
});
$("#help").onclick = () => {
  document.querySelector("#overlaytitle").textContent = "歡迎，指揮官。";
  document.querySelector("#overlaytext").textContent =
    "集結部隊、保持補給，再向敵軍防線推進。";
  document.querySelector("#begin").textContent = "返回戰場 →";
  document.querySelector("#begin").onclick = closeHelp;
  showHelp();
};
$("#closehelp").onclick = closeHelp;
$("#begin").onclick = closeHelp;
$("#reset").onclick = () => {
  showHelp();
  $("#overlaytitle").textContent = "重新開始戰役？";
  $("#overlaytext").textContent = "這會清除本機存檔，重新建立基地與軍隊。";
  $("#begin").textContent = "確認重新開始";
  $("#begin").onclick = restartCampaign;
};
function income() {
  return (
    24 +
    operationalBuildings().filter((b) => b.type === "refinery" && b.hp > 0).length * 14 +
    cities.filter((city) => city.owned && city.facilities.some((facility) =>
      facility.type === "refinery" && facility.hp > 0)).length * 14 +
    cities.filter((c) => c.owned).reduce((s, c) => {
      const shared = c.sharedBy != null && units.some((unit) => !unit.enemy && !unit.dead && !unit.disabled &&
        unit.allyTroop && unit.jointOccupation && unit.allyHome === c.sharedBy &&
        unit.mode === "guard" && unit.guardCity === c.index);
      return s + c.reward * (shared ? 0.5 : 1);
    }, 0)
  );
}
function setText(el, val) {
  if (el && el.textContent !== val) el.textContent = val;
}
function updateUI() {
  updateBuildingCounts();
  locateInfantry.hidden = !latestDeployedInfantry || latestDeployedInfantry.dead;
  const p = powerBalance();
  const hasPower = p.available >= p.used;
  const hasCamp = hasRecruitmentCamp();
  musterStatus.textContent = !autoMuster ? "自動補兵已關閉"
    : paused ? "自動補兵暫停 · 請繼續遊戲"
    : `${musterProgress || "準備補充陸海空兵力"} · 預備役 ${recruits}/${reserveLimit}`;
  $("#powerlevel").textContent = `${p.used} / ${p.available}${hasPower ? "" : " · 缺電"}`;
  $("#hud-power").classList.toggle("power-shortage", !hasPower);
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
  const friendly = units.filter((u) => !u.enemy);
  $("#unitinfo").textContent =
    "待命 " +
    friendly.filter((u) => !u.allyTroop && u.mode === "idle").length +
    " · 補給/維修 " +
    friendly.filter((u) => !u.allyTroop && ["resupply", "repair", "disabled"].includes(u.mode))
      .length +
    (friendly.some((u) => u.allyTroop) ? ` · 盟軍 ${friendly.filter((u) => u.allyTroop).length}` : "");
  const trainingInfo = $("#traininginfo");
  trainingInfo.hidden = training.length === 0;
  if (training.length) {
    const available = training.find(canTrain);
    const next = available ?? training[0];
    const seconds = Math.ceil(next.remaining / trainingRate(next));
    const status = !available ? `暫停：需${buildSpecs[next.facility].name}`
      : !hasPower ? "缺電暫停" : seconds > 0 ? `剩 ${seconds} 秒${Number.isInteger(next.facilityCity) ? " · 城市設施加速" : ""}` : "等待部署空間";
    trainingInfo.textContent = `訓練 ${training.length} · ${specs[next.type].name} ${status}`;
  }
  setText($("#money"), Math.floor(money).toLocaleString());
  setText($("#income"), "+" + income());
  setText($("#army"), friendlyCount() + " / " + armyLimit());
  let n = 0;
  for (let i = 0; i < cities.length; i++) if (cities[i].owned) n++;
  setText($("#progress"), n + " / " + cities.length);
  const pct = ((n / cities.length) * 100).toFixed(2) + "%";
  const pb = $("#progressbar");
  if (pb && pb.style.width !== pct) pb.style.width = pct;
  const nationEl = $("#nationprogress");
  if (nationEl) {
    const shortNames = [["赤岩聯邦", "赤岩"], ["北境同盟", "北境"], ["金原公國", "金原"], ["蒼海共和國", "蒼海"]];
    const html = shortNames.map(([full, label]) => {
      let owned = 0, total = 0;
      for (let i = 0; i < cities.length; i++) {
        if (cities[i].nation !== full) continue;
        total++;
        if (cities[i].owned) owned++;
      }
      const done = total > 0 && owned === total;
      return `<span class="nation-chip${done ? " done" : ""}"><b>${label}</b><span>${owned}/${total}</span></span>`;
    }).join("");
    if (nationEl.dataset.snap !== html) {
      nationEl.dataset.snap = html;
      nationEl.innerHTML = html;
    }
  }
  setText($("#clock"), `${Math.floor(time / 60).toString().padStart(2, "0")}:${Math.floor(time % 60).toString().padStart(2, "0")}`);
  setText($("#objective"), n === cities.length
    ? "戰役完成：四國全境已控制"
    : `目標：偵查並佔領${cities.find((c) => !c.owned).name}`);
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
    gameStorage.setItem(
      "warclash-save",
      JSON.stringify({
        version: 3,
        garrisonRoster: 3,
        rivalMissions: [...rivalMissions.values()].map(({ source, target, phase, deadline, lastExchange, playerTarget }) =>
          ({ source, target, phase, deadline, lastExchange, playerTarget })), nextRivalCheck,
        playerAlliance, allianceOffer, nextPlayerOffer,
        view: { x: focus.x, z: focus.z, yaw, zoom, selected, overview: overviewActive },
        scoutTimers,
        attackOrders: [...attackOrders].map(([target, { limit, expedite }]) => ({ target, limit, expedite: !!expedite })),
        lastEnemy,
        recruits, recruitTimer, recoveryUntil, raidActive, allowRaids,
        training: training.map(({ type, remaining, facility, facilityCity }) =>
          ({ type, remaining, facility, facilityCity })),
        formations: formations.filter((formation) => !formation.launched)
          .map(({ id, t }) => ({ id, t })),
        upgradeLevel,
        supplyStock,
        money,
        time,
        buildings: buildings.map(({ type, x, z, hp, ammo }) => ({
          type,
          x,
          z,
          hp,
          ammo,
        })),
        cities: cities.map(({ hp, fort, owned, scouted, stock, stability, uprising, allianceId, rebuildDelay, reserveRoster, requiresRescout, outpost, outpostRecruitAt, formerAllianceId, sharedBy, abandoned, autonomous, facilities }) => ({
          hp,
          fort,
          owned,
          scouted,
          stock,
          stability,
          uprising,
          allianceId,
          rebuildDelay,
          reserveRoster,
          requiresRescout,
          outpost, outpostRecruitAt, autonomous,
          facilities: facilities.map(({ type, hp, ammo }) => ({ type, hp, ammo })),
          formerAllianceId,
          sharedBy,
          abandoned,
        })),
        units: savedUnits
          .map(
            ({
              type,
              enemy,
              allyTroop,
              allyHome,
              autonomousHome,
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
              resumeTarget,
              raidGroup,
              reserveCity,
              originCity,
              recoveryTransport,
              recoveryMission,
              rescueTruck,
              rescueVictim,
              rescuePickup,
              guardCity,
              rally,
              rallyX,
              rallyZ,
              tow,
              ferry,
              ferryStage,
              ferryDestination,
            }) => ({
              type,
              enemy,
              allyTroop,
              allyHome,
              autonomousHome,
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
              resumeTarget: resumeTarget ?? null,
              raidGroup: raidGroup ?? null,
              reserveCity,
              originCity,
              recoveryTransport: recoveryTransport || undefined,
              recoveryMission: recoveryMission || undefined,
              rescueTruckIndex: savedUnitIndex.get(rescueTruck),
              rescueVictimIndex: savedUnitIndex.get(rescueVictim),
              rescuePickup,
              guardCity: guardCity >= 0 ? guardCity : undefined,
              rally: !!rally,
              rallyX,
              rallyZ,
              towIndex: savedUnitIndex.get(tow),
              towAttached: tow?.towing || undefined,
              ferryIndex: savedUnitIndex.get(ferry),
              ferryStage,
              ferryDestination,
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
    Array.isArray(s.buildings) &&
    Array.isArray(s.cities) && [legacyCityCount, 20, 28, 32, 36, 60, cities.length].includes(s.cities.length)
  ) {
    money = s.money;
    supplyStock = s.supplyStock ?? 900;
    for (let j = 0; j < (s.upgradeLevel ?? 0); j++) applyUpgrade(false);
    time = s.time;
    nextCityEconomy = (Math.floor(time / cityEconomyInterval) + 1) * cityEconomyInterval;
    lastEnemy = s.lastEnemy ?? 0;
    recruits = Number.isInteger(s.recruits) ? clamp(s.recruits, 0, 60) : 12;
    recruitTimer = Number.isFinite(s.recruitTimer) ? clamp(s.recruitTimer, 0, 18) : 0;
    recoveryUntil = Number.isFinite(s.recoveryUntil) ? s.recoveryUntil : 0;
    raidActive = s.raidActive === true;
    allowRaids = typeof s.allowRaids === "boolean"
      ? s.allowRaids : gameStorage.getItem("warclash-allow-raids") === "1";
    raidSetting.checked = allowRaids;
    if (Array.isArray(s.attackOrders)) {
      for (const { target, limit, expedite } of s.attackOrders.filter(Boolean)) {
        if (Number.isInteger(target) && target >= 0 && target < s.cities.length &&
            [3, 4, 6].includes(limit)) attackOrders.set(target, { limit, expedite: expedite === true });
      }
    }
    if (Array.isArray(s.training))
      for (const entry of s.training.slice(0, 96))
        if (Object.hasOwn(specs, entry?.type) && Number.isFinite(entry.remaining))
          training.push({
            type: entry.type,
            remaining: clamp(entry.remaining, 0, 12),
            facility: entry.facility === specs[entry.type].need ||
              (entry.type === "infantry" && entry.facility === "hq") ? entry.facility : null,
            facilityCity: Number.isInteger(entry.facilityCity) && entry.facilityCity >= 0 &&
              entry.facilityCity < cities.length ? entry.facilityCity : undefined,
          });
    for (const b of buildings) scene.remove(b.mesh);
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
      Object.assign(addBuilding(b.type, x, z), {
        hp: b.hp,
        ammo: b.ammo ?? (b.type === "missile" ? 30 : 0),
      });
    });
    restoreCityRecords(cities, s.cities);
    playerAlliance = Number.isInteger(s.playerAlliance) && cities[s.playerAlliance] ? s.playerAlliance : null;
    cities.forEach((c, i) => {
      c.stock = Number.isFinite(c.stock) ? c.stock : 500;
      const savedFacilities = s.cities[i]?.facilities;
      for (const [slot, facility] of c.facilities.entries()) {
        facility.hp = facility.max;
        facility.ammo = 0;
        const savedFacility = savedFacilities?.[slot];
        if (savedFacility && savedFacility.type === facility.type) {
          facility.hp = clamp(Number.isFinite(savedFacility.hp) ? savedFacility.hp : facility.hp, 0, facility.max);
          facility.ammo = clamp(Number.isFinite(savedFacility.ammo) ? savedFacility.ammo : facility.ammo, 0, 200);
        }
      }
      c.rebuildDelay = Number.isFinite(c.rebuildDelay) ? clamp(c.rebuildDelay, 0, 12) : 0;
      c.stability = c.owned ? (Number.isFinite(c.stability) ? clamp(c.stability, 0, 100) : 70) : undefined;
      c.autonomous = c.owned && c.autonomous === true;
      c.uprising = c.owned && c.uprising === true;
      c.sharedBy = c.owned && Number.isInteger(c.sharedBy) && cities[c.sharedBy] ? c.sharedBy : undefined;
      c.abandoned = c.owned && c.abandoned === true;
      const formerAlly = c.allyIndex;
      c.allianceId = c.owned ? undefined
        : Number.isInteger(c.allianceId) && cities[c.allianceId] ? c.allianceId
        : formerAlly !== i && !s.cities[formerAlly]?.owned && s.cities[formerAlly]?.allyIndex === i
          ? Math.min(i, formerAlly) : undefined;
      delete c.allyIndex;
      c.reserveRoster = Array.isArray(c.reserveRoster) ? c.reserveRoster.filter(validReserveEntry).slice(0, 50) : undefined;
      c.defMesh.visible = c.scouted && c.fort > 0;
      for (const facility of c.facilities) facility.mesh.visible = (c.owned || c.scouted) && facility.hp > 0;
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
      return Object.assign(unit, {
        allyTroop: u.allyTroop === true,
        allyHome: Number.isInteger(u.allyHome) && cities[u.allyHome] ? u.allyHome : undefined,
        autonomousHome: Number.isInteger(u.autonomousHome) && cities[u.autonomousHome]?.autonomous
          ? u.autonomousHome : undefined,
        jointOccupation: u.jointOccupation === true,
        hp: u.hp,
        target: u.target,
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
        originCity: Number.isInteger(u.originCity) && cities[u.originCity] ? u.originCity : undefined,
        guardCity: Number.isInteger(u.guardCity) && cities[u.guardCity]
          ? u.guardCity : undefined,
        rally: u.rally === true,
        rallyX: rally?.x,
        rallyZ: rally?.z,
      });
    });
    unitRecords.forEach((record, index) => {
      const truck = restoredUnits[index];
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
        if (isFerry(unit) && truck?.type === "recovery" && victim?.disabled && truck !== victim &&
            truck.enemy === unit.enemy && canRecoverUnit(truck, victim) &&
            truck.recoveryTransport && victim.recoveryTransport) {
          unit.recoveryMission = true;
          unit.rescueTruck = truck;
          unit.rescueVictim = victim;
          const destination = cities[record.ferryDestination];
          truck.rescuePickup = unitRecords[record.rescueTruckIndex]?.rescuePickup ??
            (destination && { x: destination.x, z: landingShore(destination) - 5 });
        } else {
          if (truck) truck.recoveryTransport = false;
          if (victim) victim.recoveryTransport = false;
        }
      }
      if (isFerry(unit) && ["boarding", "outbound", "crossing", "arrival", "pickup", "rescueDeparture", "rescueToIsland", "rescueWaiting", "rescueBoarding", "rescueReturn",
        "returnCoast", "returnSea", "returnDock", "aidStandby"].includes(record.ferryStage) &&
          Number.isInteger(record.ferryDestination) && cities[record.ferryDestination]) {
        unit.ferryStage = s.cities.length <= 20 && record.ferryDestination === watchtideIndex &&
          record.ferryStage === "arrival" ? "crossing" : record.ferryStage;
        unit.ferryDestination = record.ferryDestination;
      }
    });
    unitRecords.forEach((record, index) => {
      const unit = restoredUnits[index];
      if (!unit || !["embarking", "aboard"].includes(unit.mode)) return;
      const ferry = Number.isInteger(record.ferryIndex) ? restoredUnits[record.ferryIndex] : null;
      if (specs[unit.type].domain === "land" && ferry?.ferryStage && unit.enemy === ferry.enemy) unit.ferry = ferry;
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
          ["scout", "attack"].includes(mission.phase) && Number.isFinite(mission.deadline) &&
          (mission.playerTarget == null || typeof mission.playerTarget === "boolean")) {
        if (!rivalMissions.has(mission.source) && ![...rivalMissions.values()].some((front) =>
          [front.source, front.target].some((index) => index === mission.source || index === mission.target)))
          rivalMissions.set(mission.source, mission);
      }
    }
    if (Number.isFinite(s.nextRivalCheck)) nextRivalCheck = Math.min(s.nextRivalCheck, time + 55);
    allianceOffer = Number.isInteger(s.allianceOffer) && cities[s.allianceOffer] ? s.allianceOffer : null;
    if (Number.isFinite(s.nextPlayerOffer)) nextPlayerOffer = s.nextPlayerOffer;
    loadedCampaign = true;
  }
}
try {
  loadCampaignState(JSON.parse(gameStorage.getItem("warclash-save")));
} catch {
  notify("存檔無法讀取，已建立新戰役。");
}
function approachingLanding(ship) {
  if (ship.enemy || ship.dead || !["outbound", "crossing", "arrival"].includes(ship.ferryStage)) return false;
  const city = cities[ship.ferryDestination];
  return !!city && Math.hypot(ship.x - city.x, ship.z - city.z) < 150;
}
function needsAlliedSupport(index) {
  if ([...rivalMissions.values()].some((mission) => mission.phase === "attack" && mission.target === index))
    return true;
  if (cities[index]?.owned) return allowRaids && units.some((unit) => unit.enemy && !unit.dead &&
    (unit.mode === "raid" && unit.target === index || unit.raidGroup != null &&
      unit.ferryDestination === index && ["boarding", "outbound", "crossing", "arrival"].includes(unit.ferryStage)));
  return units.some((unit) => !unit.enemy && !unit.dead && !unit.disabled &&
      (unit.target === index && ["attack", "suppress"].includes(unit.mode) ||
        unit.ferryDestination === index && approachingLanding(unit)));
}
function replenishAutonomousGarrison(index) {
  const city = cities[index];
  city.reserveRoster ??= [];
  const garrison = units.filter((unit) => !unit.dead && unit.autonomousHome === index);
  for (let slot = garrison.length; slot < 4; slot++) {
    const needsAircraft = slot === 3 && !garrison.some((unit) => specs[unit.type].domain === "air");
    const air = needsAircraft
      ? city.reserveRoster.findIndex((entry) => specs[typeof entry === "string" ? entry : entry[0]].domain === "air")
      : -1;
    const trainAircraft = needsAircraft && air < 0 && city.stock >= 120;
    const entry = trainAircraft ? "attackheli" : city.reserveRoster.splice(air >= 0 ? air : 0, 1)[0];
    if (trainAircraft) city.stock -= 120;
    if (!entry && city.stock < 60) break;
    if (!entry) city.stock -= 60;
    const localType = city.facilities.some((facility) => facility.type === "factory" && facility.hp > 0) ? "tank" : "infantry";
    const [type, hp, ammo] = Array.isArray(entry) ? entry : [entry ?? localType];
    const unit = addUnit(type, false, city.x + (slot - 1.5) * 3, city.z + 5, true);
    Object.assign(unit, { autonomousHome: index, originCity: index, guardCity: index, mode: "guard" });
    if (hp != null) unit.hp = Math.min(unit.max, hp);
    if (ammo != null) unit.ammo = Math.min(specs[type].ammo, ammo);
  }
}
function demobilizeAutonomousGarrison(index) {
  const city = cities[index];
  city.reserveRoster ??= [];
  for (const unit of units) {
    if (unit.dead || unit.autonomousHome !== index) continue;
    if (city.reserveRoster.length < 50) {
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
  const defenses = cities.flatMap((city, index) => city.owned && needsAlliedSupport(index) ? [index] : []);
  const destinations = [...new Set([...defenses, ...fronts])].filter((index) =>
    cities[index] && (defenses.includes(index) || (!cities[index].owned && !playerAllied(cities[index]))));
  const assigned = new Map();
  for (const unit of units) {
    if (unit.dead || unit.mode !== "autonomousSupport") continue;
    if (defenses.includes(unit.autonomousHome) || (defenses.length && !defenses.includes(unit.target)))
      Object.assign(unit, { mode: "guard", target: null });
    else assigned.set(unit.target, (assigned.get(unit.target) ?? 0) + 1);
  }
  for (const index of autonomy) {
    replenishAutonomousGarrison(index);
    if (defenses.includes(index)) continue;
    const guards = units.filter((unit) => unit.autonomousHome === index && unit.mode === "guard" &&
      !unit.enemy && !unit.dead && !unit.disabled && unit.ammo >= 1 && specs[unit.type].damage > 0);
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
const supportingAllies = (city) => city.owned ? cities.filter(playerAllied) : allianceMembers(city);
const canSupportCity = (city, home) => !!city && (city.owned ? playerAllied(home) : citiesAllied(city, home));
const alliedAgainstRaid = (unit, raider) => unit.mode === "alliedSupport" &&
  ["raid", "rivalAttack"].includes(raider.mode) &&
  unit.target === raider.target && cities[unit.target]?.owned && playerAllied(cities[unit.guardCity]);
function updateCityAlliances() {
  if (resetting || time < nextAllianceCheck) return;
  nextAllianceCheck = time + 10;
  if (playerAlliance != null && !cities.some(playerAllied)) playerAlliance = null;
  if (allianceOffer != null && cities[allianceOffer].owned) allianceOffer = null;
  if (playerAlliance == null && allianceOffer == null && time >= nextPlayerOffer) {
    nextPlayerOffer = time + 90;
    const index = cities.findIndex((city) => !city.owned && city.scouted && city.allianceId != null);
    if (index >= 0) {
      allianceOffer = index;
      notify(`${cities[index].name}邀請你加入聯盟。選取該城市可接受或拒絕。`);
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
  const cycle = Math.floor(time / 45);
  let diplomacyChanged = false;
  const score = (city, other, index) => {
    const sameIsland = cityIsland(city) === cityIsland(other);
    const distance = Math.hypot(city.x - other.x, city.z - other.z);
    if (distance > (sameIsland ? 185 : 505)) return Infinity;
    return distance + (sameIsland ? 0 : 55) - (city.nation === other.nation ? 30 : 0) +
      (threatened.has(index) ? 55 : 0) + Math.sin(index * 3.9 + city.x + cycle * 1.8) * 40;
  };
  for (const [index, city] of cities.entries()) {
    if (city.owned || playerAllied(city)) continue;
    const attackingPlayer = units.some((unit) => unit.enemy && !unit.dead && unit.guardCity === index &&
      (unit.mode === "raid" || unit.ferryStage && unit.raidGroup != null));
    const existing = allianceMembers(city);
    if (existing.length && time < (city.allianceChangedAt ?? 0) + 55) continue;
    let best = existing.length
      ? Math.min(...existing.map((other) => score(city, other, other.index))) - 18 : Infinity;
    let partner = -1;
    for (const [j, candidate] of cities.entries()) {
      if (index === j || candidate.owned || citiesAllied(city, candidate) ||
          (attackingPlayer && playerAllied(candidate)) ||
          allianceMembers(candidate).length >= 4) continue;
      const rating = score(city, candidate, j);
      if (rating >= best) continue;
      best = rating;
      partner = j;
    }
    if (partner < 0) continue;
    const candidate = cities[partner];
    if (!playerAllied(candidate) && !allianceMembers(candidate).length) {
      const occupied = new Set(cities.filter((member) => !member.owned).map((member) => member.allianceId));
      occupied.add(playerAlliance);
      candidate.allianceId = [Math.min(index, partner), Math.max(index, partner), ...cities.keys()]
        .find((id) => !occupied.has(id));
      candidate.allianceChangedAt = time;
    }
    city.allianceId = candidate.allianceId;
    city.allianceChangedAt = time;
    diplomacyChanged = true;
  }
  for (const index of threatened) {
    const city = cities[index];
    if (!city ||
        units.some((unit) => !unit.dead && unit.enemy &&
          (unit.mode === "alliedSupport" && unit.target === index || unit.ferryDestination === index))) continue;
    let squad = [];
    const attackers = units.filter((unit) => !unit.enemy && !unit.dead && !unit.disabled &&
      unit.target === index && (unit.mode === "attack" || unit.mode === "suppress")).length;
    for (const ally of supportingAllies(city)) {
      const source = ally.index;
      if (threatened.has(source)) continue;
      const reserves = rivalGuards(source).filter((guard) => guard.ammo > 0);
      const committed = units.filter((unit) => unit.enemy && !unit.dead && unit.guardCity === source &&
        (unit.mode === "alliedSupport" || unit.mode === "embarking" ||
          (unit.ferryStage && unit.ferryStage !== "aidStandby"))).length;
      const available = Math.max(0, reserves.length - committed - 2);
      if (!available) continue;
      const desired = attackers >= 6 ? 4 : attackers >= 3 ? 2 : 1;
      squad = reserves.filter((guard) => !specs[guard.type].antiAir &&
        (specs[guard.type].domain === "air" || cityIsland(city) === cityIsland(ally)))
        .slice(0, Math.min(available, desired));
      if (squad.length) {
        const escort = attackers >= 3 && units.find((unit) => unit.enemy && !unit.dead && !unit.disabled &&
          unit.guardCity === source && unit.mode === "guard" && ["ship", "destroyer"].includes(unit.type));
        if (escort) squad.push(escort);
        break;
      }
      const ship = units.find((unit) => unit.enemy && !unit.dead && !unit.disabled &&
        unit.guardCity === source && unit.mode === "guard" && isFerry(unit));
      if (!ship || cityIsland(city) === cityIsland(ally)) continue;
      const cargo = reserves.filter((unit) => specs[unit.type].domain === "land" && !specs[unit.type].antiAir)
        .slice(0, Math.min(4, available));
      if (!cargo.length) continue;
      Object.assign(ship, { mode: "ferry", ferryStage: "boarding", ferryDestination: index });
      for (const unit of cargo) Object.assign(unit, { mode: "embarking", ferry: ship });
      if (city.scouted) notify(`${ally.name}派登陸艇運送援軍到${city.name}。`);
      break;
    }
    for (const unit of squad) {
      unit.mode = "alliedSupport";
      unit.target = index;
    }
    if (squad.length && city.scouted)
      notify(`${cities[squad[0].guardCity].name}派出 ${squad.length} 支援軍支援${city.name}。`);
  }
  if (diplomacyChanged) updateTarget();
}
function rivalGuards(index) {
  return units.filter((unit) => unit.enemy && !unit.dead && !unit.disabled &&
    unit.guardCity === index && unit.mode === "guard" && specs[unit.type].domain !== "sea");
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
  const rosterSize = 25 + index * 17 % 26;
  const mix = ["infantry", "tank", "apc", "heavy", "infantry", "aa",
    index % 2 ? "attackheli" : "artillery", "infantry"];
  city.reserveRoster = city.owned ? [] : Array.from({ length: Math.max(0, rosterSize - standing) },
    (_, slot) => mix[(slot + index) % mix.length]);
}
let nextReserveCheck = 0;
function updateRivalCityEconomy() {
  if (time < nextCityEconomy) return;
  nextCityEconomy = (Math.floor(time / cityEconomyInterval) + 1) * cityEconomyInterval;
  for (const [index, city] of cities.entries()) {
    if (city.owned && (!city.autonomous || city.uprising)) continue;
    const operational = (type) => city.facilities.some((facility) => facility.type === type && facility.hp > 0);
    const production = operational("arms") ? 80 : operational("supply") || operational("refinery") ? 40 : 20;
    city.stock = Math.min(500, city.stock + production);
    const roster = city.reserveRoster;
    const standing = units.filter((unit) => !unit.dead &&
      (unit.enemy && unit.guardCity === index || unit.autonomousHome === index)).length;
    if (!roster || standing + roster.length >= 50) continue;
    const type = operational("factory") ? "tank" : "infantry";
    const cost = type === "tank" ? 120 : operational("camp") ? 40 : 60;
    if (city.stock < 250 + cost) continue;
    city.stock -= cost;
    roster.push(type);
  }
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
      frontline.add(unit.guardCity);
      if (unit.mode === "alliedSupport") frontline.add(unit.target);
    }
    if (approachingLanding(unit)) frontline.add(unit.ferryDestination);
  }
  const standing = new Map();
  const deployed = new Map();
  for (const unit of units) {
    if (!unit.enemy || unit.dead || unit.guardCity == null) continue;
    deployed.set(unit.guardCity, (deployed.get(unit.guardCity) ?? 0) + 1);
    if (!unit.disabled && unit.mode === "guard")
      standing.set(unit.guardCity, (standing.get(unit.guardCity) ?? 0) + 1);
  }
  const minimumGarrison = 4;
  for (const unit of units) {
    const index = unit.reserveCity;
    const home = cities[index];
    if (!home || home.owned || unit.dead || unit.disabled || unit.mode !== "guard" ||
        unit.guardCity !== index || frontline.has(index) || spotting.has(index) ||
        (standing.get(index) ?? 0) <= minimumGarrison ||
        Math.hypot(unit.x - home.x, unit.z - home.z) > 27) continue;
    const spec = specs[unit.type];
    home.reserveRoster.push(unit.hp >= unit.max && unit.ammo >= spec.ammo
      ? unit.type : [unit.type, Math.max(0.01, Number(unit.hp.toFixed(2))), Number(unit.ammo.toFixed(2))]);
    unit.dead = true;
    standing.set(index, standing.get(index) - 1);
    deployed.set(index, deployed.get(index) - 1);
  }
  const activated = new Set([...frontline, ...spotting]);
  for (const [index, city] of cities.entries()) {
    if (!city.owned && city.reserveRoster?.length && (standing.get(index) ?? 0) < minimumGarrison) activated.add(index);
  }
  const candidates = [...activated].map((index) => ({
    index,
    count: deployed.get(index) ?? 0,
  })).sort((a, b) => a.count - b.count);
  for (const { index, count } of candidates) {
    const city = cities[index];
    if (!city || city.owned) continue;
    const repair = city.facilities.find((facility) => facility.type === "repair" && facility.hp > 0);
    if (frontline.has(index) && repair && city.stock >= 45 && !units.some((unit) =>
        unit.enemy && !unit.dead && unit.type === "recovery" && unit.guardCity === index)) {
      const truck = addUnit("recovery", true, repair.x, repair.z);
      if (truck) {
        Object.assign(truck, { mode: "guard", guardCity: index, reserveCity: index });
        city.stock -= 45;
      }
    }
    if (frontline.has(index) && repair && city.stock >= 300 &&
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
    const limit = frontline.has(index) || spotting.has(index) ? 8 : minimumGarrison;
    const present = frontline.has(index) || spotting.has(index) ? count : standing.get(index) ?? 0;
    const batch = Math.min(2, limit - present, city.reserveRoster.length);
    for (let slot = 0; slot < batch; slot++) {
      const entry = city.reserveRoster[0];
      const [type, hp, ammo] = typeof entry === "string" ? [entry] : entry;
      const unit = addUnit(type, true, city.x + (slot - 1) * 4, city.z + 5);
      if (!unit) break;
      Object.assign(unit, { mode: "guard", guardCity: index, reserveCity: index });
      if (hp != null) unit.hp = Math.min(unit.max, hp);
      if (ammo != null) unit.ammo = Math.min(specs[type].ammo, ammo);
      city.reserveRoster.shift();
    }
  }
}
function occupyForCity(target, attacker) {
  const city = cities[target];
  const wasPlayerOwned = city.owned;
  if (city.autonomous) demobilizeAutonomousGarrison(target);
  if (!city.owned) city.formerAllianceId = city.allianceId;
  const origin = cities[attacker.guardCity];
  if (origin && !origin.owned) {
    if (!allianceMembers(origin).length) {
      const occupied = new Set(cities.filter((member) => !member.owned && member !== origin)
        .map((member) => member.allianceId));
      origin.allianceId = [attacker.guardCity, ...cities.keys()].find((index) => !occupied.has(index));
    }
    city.allianceId = origin.allianceId;
    city.allianceChangedAt = origin.allianceChangedAt = time;
  } else {
    city.allianceId = undefined;
  }
  city.owned = false;
  city.abandoned = false;
  city.autonomous = false;
  city.outpost = false;
  city.sharedBy = undefined;
  city.uprising = false;
  city.stability = undefined;
  city.hp = city.max;
  city.fort = 0;
  city.defMesh.visible = false;
  city.flag.material = mat("#b96855");
  Object.assign(attacker, { mode: "guard", guardCity: target, target: null, raidGroup: undefined });
  if (wasPlayerOwned) {
    seedCityReserve(target);
    for (let slot = 0; slot < 2 && city.stock >= 40 && city.reserveRoster?.length; slot++) {
      const entry = city.reserveRoster[0];
      const [type, hp, ammo] = typeof entry === "string" ? [entry] : entry;
      const guard = addUnit(type, true, city.x + (slot ? 4 : -4), city.z + 6);
      if (!guard) break;
      Object.assign(guard, { mode: "guard", guardCity: target, reserveCity: target });
      if (hp != null) guard.hp = Math.min(guard.max, hp);
      if (ammo != null) guard.ammo = Math.min(specs[type].ammo, ammo);
      city.stock -= 40;
      city.reserveRoster.shift();
    }
  }
  if (city.scouted) notify(`${city.name}遭佔領${city.allianceId == null ? "" : `，加入${allianceLabel(city)}`}。`);
  updateTarget();
}
function updateRivalMission() {
  if (resetting) return;
  // Older saves or a captured city can leave a rival order pointing at a
  // mission that no longer exists. Recover the unit to its standing garrison
  // rather than letting a stale assault reference strand it on the map.
  for (const unit of units) {
    if (!unit.enemy || !["rivalScout", "rivalAttack"].includes(unit.mode)) continue;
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
    const destination = cities[target];
    const away = units.filter((unit) => !unit.dead && unit.guardCity === source &&
      unit.target === target && (unit.mode === "rivalScout" || unit.mode === "rivalAttack"));
    const returnHome = () => away.forEach((unit) => {
      unit.mode = "guard";
      unit.target = null;
    });
    if (cities[source].owned || (destination.owned && (!mission.playerTarget || !allowRaids)) ||
        (!destination.owned && citiesAllied(cities[source], destination)) ||
        time >= deadline || !away.length) {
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
      occupyForCity(target, occupier);
      rivalMissions.delete(source);
    } else if (phase === "scout" && away.some((unit) =>
      Math.hypot(unit.x - destination.x, unit.z - destination.z) < 16)) {
      returnHome();
      const reserves = rivalGuards(source).filter((unit) =>
        specs[unit.type].damage > 0 && !specs[unit.type].antiAir && unit.ammo > 0);
      reserves.sort((a, b) => Number(specs[b.type].domain === "land") - Number(specs[a.type].domain === "land"));
      if (rivalGuards(source).length < 3 || reserves.length < 2 ||
          reserves.length - 2 < (destination.owned ? 3 : 2)) {
        rivalMissions.delete(source);
        continue;
      }
      const commitment = destination.owned ? Math.min(4, reserves.length - 2) : 2;
      for (const unit of reserves.slice(0, commitment)) {
        unit.mode = "rivalAttack";
        unit.target = target;
      }
      mission.phase = "attack";
      mission.deadline = time + 90;
      mission.playerTarget = destination.owned;
    }
  }
  if (time < nextRivalCheck || rivalMissions.size >= maxRivalFronts) return;
  nextRivalCheck = time + 25;
  const busy = new Set([...rivalMissions.values()].flatMap(({ source, target }) => [source, target]));
  const candidates = [];
  for (const [source, city] of cities.entries()) {
    if (city.owned || busy.has(source)) continue;
    const guards = rivalGuards(source);
    if (guards.length < 3) continue;
    for (const [target, other] of cities.entries()) {
      const reclaim = city.allianceId != null && other.formerAllianceId === city.allianceId;
      const playerTarget = allowRaids && other.owned && !playerAllied(city);
      if (source === target || (other.owned && !playerTarget) || busy.has(target) ||
          (!playerTarget && !reclaim && city.nation === other.nation) ||
          (!playerTarget && citiesAllied(city, other)) || cityIsland(city) !== cityIsland(other) ||
          (!playerTarget && !rivalGuards(target).length) ||
          Math.hypot(city.x - other.x, city.z - other.z) > (source >= 20 ? 185 : 105)) continue;
      candidates.push({ source, target, guards, reclaim, playerTarget });
    }
  }
  while (candidates.length && rivalMissions.size < maxRivalFronts) {
    const priority = candidates.findIndex((candidate) => candidate.playerTarget &&
      !busy.has(candidate.source) && !busy.has(candidate.target));
    const reclaim = candidates.findIndex((candidate) => candidate.reclaim &&
      !busy.has(candidate.source) && !busy.has(candidate.target));
    const { source, target, guards, playerTarget } = candidates.splice(priority >= 0 ? priority : reclaim < 0
      ? Math.floor(rand() * candidates.length) : reclaim, 1)[0];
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
function attacksRival(unit, defender) {
  if (unit.mode !== "rivalAttack") return null;
  const mission = rivalMissions.get(unit.guardCity);
  if (mission?.phase !== "attack" || mission.target !== unit.target ||
      (mission.playerTarget && !cities[mission.target]?.owned)) return null;
  return (defender.guardCity === unit.target && defender.mode === "guard" ||
    defender.mode === "alliedSupport" && defender.target === unit.target ||
    defender.mode === "guard" && !defender.enemy && defender.guardCity === unit.target) ? mission : null;
}
function rivalsInCombat(attacker, target) {
  return attacker.enemy && target.enemy && (attacksRival(attacker, target) ?? attacksRival(target, attacker));
}
function updateOccupation(dt, hasPower) {
  for (const [index, city] of cities.entries()) {
    if (city.sharedBy != null && !units.some((unit) => !unit.enemy && !unit.dead && !unit.disabled &&
        unit.allyTroop && unit.jointOccupation && unit.allyHome === city.sharedBy &&
        unit.mode === "guard" && unit.guardCity === index)) {
      city.sharedBy = undefined;
      notify(`${city.name}的盟軍駐防已撤離，城市收入恢復全額。`);
    }
    if (!city.owned || !Number.isFinite(city.stability)) continue;
    if (city.uprising) {
      const rebels = units.filter((unit) => unit.enemy && !unit.dead &&
        unit.mode === "uprising" && unit.target === index);
      if (!rebels.length) {
        city.uprising = false;
        operationalFacilityKey = "";
        city.stability = 45;
        notify(`${city.name}的叛變已平息。`);
      } else if (rebels.some((unit) => !unit.disabled && specs[unit.type].domain === "land" &&
          Math.hypot(unit.x - city.x, unit.z - city.z) < 4) &&
          !units.some((unit) => !unit.enemy && !unit.dead && !unit.disabled &&
            specs[unit.type].damage > 0 && Math.hypot(unit.x - city.x, unit.z - city.z) < 18)) {
        city.owned = false;
        operationalFacilityKey = "";
        city.abandoned = false;
        city.outpost = false;
        const wasAutonomous = city.autonomous;
        city.autonomous = false;
        city.uprising = false;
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
        if (!wasAutonomous) seedCityReserve(index);
        notify(`${city.name}的叛軍奪下市中心，城市重新獨立。`);
      }
      continue;
    }
    const served = hasPower && buildings.some((building) => building.hp > 0 &&
      (building.type === "supply" || building.type === "camp") &&
      Math.hypot(building.x - city.x, building.z - city.z) < 30);
    city.stability = clamp(city.stability + ((served ? 0.5 : -0.23) + (city.outpost ? 0.18 : 0) +
      (city.autonomous ? 0.225 : 0)) * dt, 0, 100);
    if (city.stability > 0) continue;
    if (city.autonomous) {
      replenishAutonomousGarrison(index);
      for (const unit of units) {
        if (unit.dead || unit.autonomousHome !== index) continue;
        scene.remove(unit.mesh);
        unit.mesh = createMilitaryModel(unit.type, city.x > 130 ? 2 : city.x > 0 ? 3 : 1);
        unit.mesh.position.set(unit.x, specs[unit.type].domain === "air" ? 8 : 0.25, unit.z);
        scene.add(unit.mesh);
        Object.assign(unit, { enemy: true, mode: "uprising", target: index, lastCombatAt: time });
      }
    } else {
      for (const [slot, type] of ["infantry", "apc"].entries()) {
        const unit = addUnit(type, true, city.x + 9, city.z + (slot ? 2 : -2));
        if (unit) Object.assign(unit, { mode: "uprising", target: index });
      }
    }
    city.uprising = true;
    operationalFacilityKey = "";
    notify(`${city.name}爆發叛變。保衛市中心可阻止城市獨立。`);
  }
}
function isFerry(unit) {
  return unit.type === "landing" || unit.type === "carrier";
}
function ferryCargo() {
  return units.filter((unit) => readyToFight(unit) && unit.mode === "idle" &&
    specs[unit.type].domain === "land" && !specs[unit.type].antiAir &&
    cityIsland(unit) === cityIsland(base));
}
function sendFerry(index, automatic = false, limit = 6) {
  if (playerAllied(cities[index])) return false;
  if (campaignDefeated()) return showDefeat();
  const destination = cities[index];
  if (cityIsland(destination) === cityIsland(base)) return;
  const ships = units.filter((unit) => !unit.enemy && !unit.dead && !unit.disabled &&
    isFerry(unit) && unit.mode === "idle");
  const ship = ships.find((unit) => unit.type === (limit >= 6 ? "carrier" : "landing")) ?? ships[0];
  if (!ship) return automatic ? false : notify("需要一艘待命的登陸艇或航空母艦。");
  const cargo = ferryCargo().slice(0, Math.min(limit, ship.type === "carrier" ? 6 : 3));
  if (cargo.length < 3) return automatic ? false : notify("需要主島上至少 3 支待命陸軍。");
  ship.ferryStage = "boarding";
  ship.ferryDestination = index;
  ship.mode = "ferry";
  for (const unit of cargo) {
    unit.mode = "embarking";
    unit.ferry = ship;
  }
  notify(`${cargo.length} 支現有陸軍前往登船，目的地 ${destination.name}。`);
  save();
  return true;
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
  if (friendlyCount() + training.length >= armyLimit())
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
    const overseas = cityIsland(city) !== cityIsland(base);
    const ferryEnRoute = units.some((unit) => !unit.dead && unit.ferryDestination === target &&
      ["boarding", "outbound", "crossing", "arrival"].includes(unit.ferryStage));
    const readyAtFront = units.filter((unit) => readyToFight(unit) && unit.target === target &&
      ["attack", "suppress"].includes(unit.mode)).length;
    if (ferryEnRoute || (!request.expedite && readyAtFront >= 3)) {
      request.needsSupport = false;
      request.status = ferryEnRoute ? "海運部隊前往目的地" : "";
      continue;
    }
    if ((overseas && sendFerry(target, true, request.limit)) ||
        order("attack", target, request.limit, true)) {
      request.expedite = false;
      request.needsSupport = false;
      request.status = "";
      continue;
    }
    if (!preparationAllowed) {
      request.status = "已接受命令 · 恢復遊戲後繼續整備";
      continue;
    }
    const transportNeeded = overseas && !units.some((unit) =>
      !unit.enemy && !unit.dead && !unit.disabled && isFerry(unit) && unit.mode === "idle");
    const infantryReady = ferryCargo().filter((unit) => unit.type === "infantry").length;
    const type = transportNeeded ? (request.limit >= 6 ? "carrier" : "landing")
      : city.advancedDefense && infantryReady >= 2 ? "tank" : "infantry";
    request.needsSupport = true;
    const productionCity = overseas ? base : cities.find((candidate) => candidate.owned &&
      cityIsland(candidate) === cityIsland(city)) ?? base;
    request.status = trainAutomatically(type, productionCity);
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
      !vehicle.dead && !vehicle.disabled && !vehicle.recoveryTransport && cityIsland(vehicle) === island);
    if (rescueVehicle) continue;
    const staging = island === cityIsland(base) ? base :
      cities.find((city) => city.owned && cityIsland(city) === island);
    if (staging) return staging;
    if (units.some((vehicle) => isFerry(vehicle) && !vehicle.enemy && !vehicle.dead &&
        !vehicle.disabled && vehicle.ferryStage && vehicle.ferryDestination != null &&
        cityIsland(cities[vehicle.ferryDestination]) === island))
      return { ...unit, x: unit.x, z: unit.z, remoteRescueSite: true };
  }
  return null;
}
function dispatchCarrierRecovery(enemy) {
  const trucks = units.filter((unit) => unit.type === "recovery" && unit.enemy === enemy &&
    !unit.dead && !unit.disabled && !unit.tow && !unit.recoveryTransport);
  for (const victim of units) {
    if (victim.dead || !victim.disabled || victim.beingTowed ||
        victim.recoveryTransport || victim.type === "recovery") continue;
    const island = cityIsland(victim);
    if (!island ||
        trucks.some((truck) => cityIsland(truck) === island && canRecoverUnit(truck, victim) &&
          (!enemy || enemyRepairFacility(truck)))) continue;
    let ship;
    const truck = trucks.find((unit) => {
      const departure = enemy ? cities[unit.guardCity] : base;
      if (!canRecoverUnit(unit, victim) || !departure || cityIsland(unit) !== cityIsland(departure) ||
          cityIsland(departure) === island || (enemy && !enemyRepairFacility(unit))) return false;
      ship = units.find((carrier) => carrier.type === "carrier" && carrier.enemy === enemy &&
        !carrier.dead && !carrier.disabled && !carrier.ferryStage && (enemy
          ? carrier.mode === "guard" && carrier.guardCity === unit.guardCity : carrier.mode === "idle"));
      return !!ship;
    });
    if (!truck) continue;
    const islandCity = cities.findIndex((city) => cityIsland(city) === island);
    if (islandCity < 0) continue;
    const city = cities[islandCity];
    Object.assign(ship, { mode: "ferry", ferryStage: "rescueDeparture", ferryDestination: islandCity,
      recoveryMission: true, rescueTruck: truck, rescueVictim: victim });
    Object.assign(truck, { recoveryTransport: true,
      rescuePickup: { x: city.x, z: landingShore(city) - 5 }, ferry: ship, mode: "embarking" });
    victim.recoveryTransport = true;
    return true;
  }
  return false;
}
function updateMuster() {
  if (dispatchCarrierRecovery(false)) return;
  if (recruits < reserveLimit) recruitAutomatically();
  const rescueSite = recoveryStagingArea();
  if (rescueSite && friendlyCount() + training.length < armyLimit()) {
    const trainingSite = cityIsland(rescueSite) === cityIsland(base) || rescueSite.remoteRescueSite
      ? base : rescueSite;
    musterProgress = trainAutomatically("recovery", trainingSite);
    return;
  }
  if ([...attackOrders.values()].some((order) => order.needsSupport)) return;
  const counts = {};
  for (const unit of units) if (!unit.enemy && !unit.dead) counts[unit.type] = (counts[unit.type] ?? 0) + 1;
  const selectedType = Object.keys(musterMix).reduce((best, type) =>
    (counts[type] ?? 0) / musterMix[type] < (counts[best] ?? 0) / musterMix[best] ? type : best);
  musterProgress = friendlyCount() >= armyLimit() ? "陸海空兵力已滿編" : trainAutomatically(selectedType);
}
function extractArmy(index) {
  const city = cities[index];
  const island = cityIsland(city);
  if (island === cityIsland(base)) return;
  const ship = units.find((unit) => !unit.enemy && !unit.dead && !unit.disabled &&
    isFerry(unit) && unit.mode === "idle");
  if (!ship) return notify("需要一艘待命的登陸艇或航空母艦。");
  const cargo = units.filter((unit) => !unit.enemy && !unit.dead && !unit.disabled &&
    specs[unit.type].domain === "land" && unit.mode === "idle" && cityIsland(unit) === island)
    .slice(0, ship.type === "carrier" ? 6 : 3);
  if (!cargo.length) return notify("這座島沒有可接回的待命陸軍。");
  Object.assign(ship, { mode: "ferry", ferryStage: "pickup", ferryDestination: index });
  for (const unit of cargo) Object.assign(unit, { mode: "embarking", ferry: ship });
  notify(`運輸艦已前往${city.name}接回 ${cargo.length} 支陸軍。`);
  save();
}
function moveFerryUnit(unit, x, z, dt) {
  const dx = x - unit.x;
  const dz = z - unit.z;
  const distance = Math.hypot(dx, dz);
  if (distance <= 0.1) return true;
  const step = Math.min(distance, specs[unit.type].speed * dt);
  unit.x += dx * step / distance;
  unit.z += dz * step / distance;
  unit.mesh.rotation.y = Math.atan2(dx, dz) + Math.PI;
  return distance <= step + 0.1;
}
function releaseFerry(ship, cargo) {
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
    if (unit.mode === "aboard" && ship.ferryStage !== "boarding") unit.dead = true;
    unit.ferry = null;
    unit.mode = unit.disabled ? "disabled" : unit.enemy ? "guard" : "idle";
  }
  ship.ferryStage = undefined;
  ship.ferryDestination = undefined;
  if (ship.enemy) ship.raidGroup = undefined;
  ship.mode = ship.enemy ? "guard" : "idle";
}
function recallFerry(ship) {
  if (ship.recoveryMission && ship.ferryStage === "rescueToIsland")
    ship.ferryStage = "rescueReturn";
  else if (ship.recoveryMission && ship.ferryStage !== "rescueReturn")
    releaseFerry(ship, units.filter((unit) => unit.ferry === ship));
  else if (ship.ferryStage === "boarding") releaseFerry(ship, units.filter((unit) => unit.ferry === ship));
  else if (ship.ferryStage === "outbound") ship.ferryStage = "returnDock";
  else if (ship.ferryStage === "crossing") ship.ferryStage = "returnSea";
  else if (ship.ferryStage === "arrival") ship.ferryStage = "returnCoast";
  else if (ship.ferryStage === "pickup") {
    for (const unit of units) {
      if (unit.ferry !== ship || unit.mode === "aboard") continue;
      unit.ferry = null;
      unit.mode = "idle";
    }
    ship.ferryStage = "returnDock";
  }
}
function updateFerries(dt) {
  for (const ship of units) {
    if (!ship.ferryStage) continue;
    if (ship.recoveryMission) {
      const truck = ship.rescueTruck;
      const victim = ship.rescueVictim;
      const cargo = units.filter((unit) => !unit.dead && unit.ferry === ship);
      const city = cities[ship.ferryDestination];
      if (ship.dead || ship.disabled || !city || !truck || !victim || truck.dead || truck.disabled ||
          victim.dead || !canRecoverUnit(truck, victim)) {
        releaseFerry(ship, cargo);
        continue;
      }
      const home = ship.enemy ? cities[ship.guardCity] : null;
      if (ship.enemy && (!home || home.owned)) {
        releaseFerry(ship, cargo);
        continue;
      }
      const dock = home?.landingPosition ?? ferryDock;
      const homeInland = { x: home?.x ?? dock.x, z: home ? landingShore(home) - 5 : ferryShore - 3 };
      if (ship.ferryStage === "rescueDeparture") {
        const waypoint = navalWaypoint(ship, dock);
        if (waypoint) moveFerryUnit(ship, waypoint.x, waypoint.z, dt);
        moveFerryUnit(truck, homeInland.x, homeInland.z, dt);
        if (Math.hypot(ship.x - dock.x, ship.z - dock.z) < 1.5 &&
            Math.hypot(truck.x - homeInland.x, truck.z - homeInland.z) < 2) {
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
        const shoreX = city.x, shoreZ = landingShore(city) - 5;
        for (const unit of [truck, victim]) {
          if (unit.mode !== "embarking") continue;
          if (moveFerryUnit(unit, shoreX, shoreZ, dt) ||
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
      const waypoint = navalWaypoint(ship, destination);
      if (waypoint) moveFerryUnit(ship, waypoint.x, waypoint.z, dt);
      if (Math.hypot(ship.x - destination.x, ship.z - destination.z) >= 1.5 &&
          observeProgress(ship, destination, Math.hypot(ship.x - (waypoint ?? destination).x,
            ship.z - (waypoint ?? destination).z), 15)) {
        ship.navalRoute = null;
        if (ship.ferryStage === "rescueToIsland") {
          ship.ferryStage = "rescueReturn";
          if (!ship.enemy) notify("救援航線受阻，航母正沿海路返航。");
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
          if (!land(truck.x, truck.z)) {
            truck.x = city.x;
            truck.z = landingShore(city) - 5;
          }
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
        if (cargo.includes(victim)) {
          // The same tow continues from the berth to a working repair site.
          truck.tow = victim;
          victim.mode = "disabled";
          victim.towing = true;
        }
        const landedVictim = cargo.includes(victim);
        ship.recoveryMission = false;
        ship.rescueTruck = ship.rescueVictim = null;
        truck.rescuePickup = null;
        truck.recoveryTransport = false;
        victim.recoveryTransport = false;
        releaseFerry(ship, []);
        save();
        if (landedVictim && !ship.enemy) notify("外島失能載具已由運輸艦接回，正拖往維修設施。");
      } else {
        truck.x = ship.x;
        truck.z = ship.z;
        if (victim.ferry === ship) {
          victim.x = ship.x;
          victim.z = ship.z;
        }
      }
      continue;
    }
    for (const unit of units) {
      if (unit.ferry === ship && unit.disabled && unit.mode !== "aboard") unit.ferry = null;
    }
    const cargo = units.filter((unit) => !unit.dead && unit.ferry === ship);
    if (ship.dead || (!cargo.length && ship.ferryStage !== "aidStandby" && !ship.ferryStage.startsWith("return"))) {
      releaseFerry(ship, cargo);
      continue;
    }
    const city = cities[ship.ferryDestination];
    const home = ship.enemy ? cities[ship.guardCity] : null;
    const invading = ship.enemy && ship.raidGroup != null;
    const raidAllowed = invading && allowRaids && city.owned && !home?.owned &&
      !playerAllied(home) && time - lastEnemy < 150;
    if (home && ["boarding", "outbound", "crossing", "arrival"].includes(ship.ferryStage) &&
        !(invading ? raidAllowed : canSupportCity(city, home))) {
      recallFerry(ship);
      continue;
    }
    if (ship.ferryStage === "aidStandby") {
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
    const shore = landingShore(city);
    const stage = ship.ferryStage;
    const returning = stage.startsWith("return");
    const dock = home?.landingPosition ?? ferryDock;
    const homeInland = home ? landingShore(home) - 5 : ferryShore - 3;
    const inlandX = home?.x ?? dock.x;
    const destination = returning || stage === "boarding" ? dock : city.landingPosition;
    const waypoint = navalWaypoint(ship, destination);
    if (waypoint) moveFerryUnit(ship, waypoint.x, waypoint.z, dt);
    const docked = Math.hypot(ship.x - destination.x, ship.z - destination.z) < 1.5;
    const leg = waypoint ?? destination;
    if (!docked && observeProgress(ship, leg, Math.hypot(ship.x - leg.x, ship.z - leg.z), 12)) {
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
          unit.x = inlandX;
          unit.z = homeInland;
          unit.ferry = null;
          if (invading) unit.raidGroup = undefined;
          unit.mode = unit.disabled ? "disabled" : unit.enemy ? "guard" : "idle";
        }
        releaseFerry(ship, []);
      }
    } else if (stage === "boarding" || stage === "pickup") {
      const inlandZ = stage === "boarding" ? homeInland : shore - 5;
      for (const unit of cargo) {
        if (unit.mode !== "embarking") continue;
        const shoreX = stage === "boarding" ? inlandX : city.x;
        const arrived = moveFerryUnit(unit, shoreX, inlandZ, dt);
        if (docked && (arrived || (cityIsland(unit) === cityIsland({ x: shoreX, z: inlandZ }) &&
            observeProgress(unit, destination, Math.hypot(unit.x - shoreX, unit.z - inlandZ), 12)))) {
          unit.mode = "aboard";
          unit.progressWatch = null;
        }
      }
      if (cargo.every((unit) => unit.mode === "aboard"))
        ship.ferryStage = stage === "pickup" ? "returnDock" : "outbound";
    } else if (docked) {
      const formation = ++formationId;
      cargo.forEach((unit, index) => {
        unit.ferry = null;
        unit.x = city.x + (index - (cargo.length - 1) / 2) * 1.5;
        unit.z = shore - 6;
        unit.target = city.owned ? null : ship.ferryDestination;
        unit.mode = invading ? "raid" : ship.enemy ? "alliedSupport" : city.owned ? "idle" : "attack";
        if (invading) unit.raidGroup = ship.raidGroup;
        if (ship.enemy) unit.target = ship.ferryDestination;
        unit.formation = ship.enemy || city.owned ? null : formation;
      });
      ship.ferryStage = ship.enemy ? "aidStandby" : "returnCoast";
      notify(`${cargo.length} 支陸軍已在${city.name}卸載。`);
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
function updateAutomaticGarrisons() {
  if (!autoGarrison || time < nextGarrisonCheck) return;
  nextGarrisonCheck = time + 6;
  const reserves = units.filter((unit) => !unit.enemy && !unit.dead && !unit.disabled &&
    unit.mode === "idle" && unit.ammo > 0 && unit.hp > unit.max * 0.35 &&
    specs[unit.type].damage > 0 && specs[unit.type].domain !== "sea");
  if (reserves.length <= 3) return;
  let assignment = null;
  for (const [index, city] of cities.entries()) {
    if (!city.owned || city.abandoned) continue;
    const threatened = city.uprising || units.some((unit) =>
      unit.enemy && !unit.dead && unit.mode === "raid" && unit.target === index);
    const guards = units.filter((unit) => !unit.enemy && !unit.dead && !unit.disabled &&
      unit.guardCity === index).length;
    if (guards >= (threatened ? 2 : 1)) continue;
    for (const unit of reserves) {
      if (specs[unit.type].domain === "land" && cityIsland(unit) !== cityIsland(city)) continue;
      const distance = Math.hypot(unit.x - city.x, unit.z - city.z);
      if (!assignment || (threatened && !assignment.threatened) ||
          (threatened === assignment.threatened && distance < assignment.distance)) {
        assignment = { unit, index, distance, threatened };
      }
    }
  }
  if (assignment) postGarrison(assignment.unit, assignment.index);
}
function protectsFacility(building) {
  return units.some((unit) => !unit.enemy && !unit.dead && !unit.disabled && unit.mode === "guard" &&
    cities[unit.guardCity]?.owned && Math.hypot(unit.x - building.x, unit.z - building.z) < 20 &&
    Math.hypot(cities[unit.guardCity].x - building.x, cities[unit.guardCity].z - building.z) < 28);
}
function repairDuringBattle(dt, hasPower) {
  if (!hasPower || money <= 0) return;
  const crews = units.filter((unit) => !unit.enemy && !unit.dead && !unit.disabled &&
    !unit.ferry && specs[unit.type].domain === "land");
  if (!crews.length) return;
  for (const site of [...buildings, ...cities.filter((city) => city.owned),
    ...cities.filter((city) => city.owned).flatMap((city) => city.facilities ?? [])]) {
    if (site.hp <= 0 || site.hp >= site.max || !crews.some((unit) =>
      Math.hypot(unit.x - site.x, unit.z - site.z) < 22)) continue;
    const restored = Math.min(site.max - site.hp, site.max * 0.003 * dt,
      money / 0.45, facilityStock(site) / 0.2);
    site.hp += restored;
    money = Math.max(0, money - restored * 0.45);
    consumeFacilityStock(site, restored * 0.2);
  }
}
let nextPatrolScan = 0;
function updateEnemyPatrols() {
  if (time < nextPatrolScan) return;
  nextPatrolScan = time + 0.5;
  const patrols = units.filter((unit) => unit.enemy && !unit.dead && !unit.disabled &&
    unit.mode === "guard" && Number.isInteger(unit.guardCity));
  const contacts = units.filter((unit) => !unit.dead && !unit.disabled &&
    (unit.enemy
      ? unit.mode === "rivalScout" || unit.mode === "rivalAttack"
      : unit.mode !== "aboard"));
  for (let index = 0; index < cities.length; index++) {
    const city = cities[index];
    if (city.owned) continue;
    const hasRadar = city.advancedDefense && city.fort > 0;
    const radiusSq = hasRadar ? 46 * 46 : 30 * 30;
    let contact = null;
    for (let i = 0; i < contacts.length; i++) {
      const unit = contacts[i];
      if (unit.enemy && unit.target !== index) continue;
      const dx = unit.x - city.x, dz = unit.z - city.z;
      if (dx * dx + dz * dz >= radiusSq) continue;
      if (hasRadar) { contact = unit; break; }
      for (let j = 0; j < patrols.length; j++) {
        const guard = patrols[j];
        if (guard.guardCity !== index) continue;
        const gdx = unit.x - guard.x, gdz = unit.z - guard.z;
        if (gdx * gdx + gdz * gdz < 441) { contact = unit; break; }
      }
      if (contact) break;
    }
    if (contact) {
      city.patrolContact = contact;
      city.alertUntil = time + 8;
    } else {
      city.patrolContact = null;
    }
  }
}
const enemyGrid = new Map();
const friendlyGrid = new Map();
const gridBucketPool = [];
const raidedCitySet = new Set();
const formationSquadMap = new Map();
function resetCombatGrids() {
  for (const bucket of enemyGrid.values()) { bucket.length = 0; gridBucketPool.push(bucket); }
  enemyGrid.clear();
  for (const bucket of friendlyGrid.values()) { bucket.length = 0; gridBucketPool.push(bucket); }
  friendlyGrid.clear();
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
function simulation(dt) {
  const hasPower = powered();
  time += dt;
  updateEnemyPatrols();
  updateFerries(dt);
  updateAutomaticGarrisons();
  updateOccupation(dt, hasPower);
  updateRivalMission();
  updateAutonomousSupport();
  updateCityAlliances();
  updateRivalCityEconomy();
  updateReserveGarrisons();
  if (recruitTimer > 0 && hasPower && hasRecruitmentCamp()) {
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
    if (autoMuster) updateMuster();
    updateAttackOrders(true);
  }
  if (training.length && hasPower) {
    const index = training.findIndex(canTrain);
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
    const localManufactured = (cityArms ? 4 : 1) * dt;
    if (money >= localManufactured * 0.2 && city.stock < 500) {
      const amount = Math.min(localManufactured, 500 - city.stock);
      city.stock += amount;
      money -= amount * 0.2;
    }
  }
  rebuildTickIndexes();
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
  for (const u of units) {
    if (u.dead || u.ferry || u.ferryStage) continue;
    const s = specs[u.type];
    if (u.enemy && u.type !== "recovery") {
      if (u.disabled) continue;
      const repair = u.hp < u.max * 0.5 && specs[u.type].domain === "land" ? enemyRepairFacility(u) : null;
      if (repair) {
        const dx = repair.x - u.x, dz = repair.z - u.z, distance = Math.hypot(dx, dz);
        if (distance > 5) advanceUnit(u, dx / distance * s.speed * dt, dz / distance * s.speed * dt);
        else u.hp = Math.min(u.max, u.hp + consumeFacilityStock(repair, 4 * dt) * 3);
        u.lastCombatAt = time;
        continue;
      }
      if (u.ammo < 1) {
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
          const supplyZ = s.domain === "sea" ? landingShore(dep) + 9 : dep.z;
          const dx = dep.x - u.x,
            dz = supplyZ - u.z,
            d = Math.hypot(dx, dz);
          if (d > 5) {
            advanceUnit(u, (dx / d) * s.speed * dt, (dz / d) * s.speed * dt);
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
      if (u.enemy && !u.recoveryTransport && !enemyRepairFacility(u)) continue;
      if (u.tow && !canRecoverUnit(u, u.tow)) releaseTow(u);
      let victim = u.tow;
      if (!victim) {
        const reserved = u.recoveryTransport
          ? units.find((ship) => ship.recoveryMission && ship.rescueTruck === u)?.rescueVictim
          : null;
        let nearest = Infinity;
        for (const candidate of units) {
          if (candidate === u || !canRecoverUnit(u, candidate) || candidate.dead ||
              (reserved ? candidate !== reserved : candidate.recoveryTransport) ||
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
        const dest = victim.towing
          ? u.recoveryTransport ? u.rescuePickup : u.enemy ? enemyRepairFacility(u)
            : nearestServiceFacility(u, "repair", "land")
          : victim;
        if (dest) {
          const dx = dest.x - u.x,
            dz = dest.z - u.z,
            d = Math.hypot(dx, dz);
          if (d > 2) {
            advanceUnit(u, (dx / d) * s.speed * dt, (dz / d) * s.speed * dt);
            u.mesh.rotation.y = Math.atan2(dx, dz) + Math.PI;
          } else if (!victim.towing) {
            victim.towing = true;
          } else if (u.recoveryTransport) {
            // Wait at the rendezvous until the recovery ferry arrives.
          } else {
            victim.disabled = false;
            releaseTow(u);
            victim.hp = Math.max(10, victim.max * 0.12);
            victim.mode = victim.enemy ? "guard" : "repair";
            victim.mesh.rotation.z = 0;
            if (!u.enemy) notify("受損載具已拖回維修中心。");
          }
          if (victim.towing) {
            victim.x = u.x - 2;
            victim.z = u.z + 1;
          }
        }
      }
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
    const garrisonThreatened = u.guardCity != null && raidedCitySet.has(u.guardCity);
    const routineService = !scoutTypes.has(u.type) && !u.tow && u.target == null &&
      (u.mode === "idle" || (u.mode === "guard" && !garrisonThreatened &&
        time - (u.lastCombatAt ?? -Infinity) >= 6)) &&
      (u.hp < u.max - 0.01 || u.ammo < s.ammo - 0.01 ||
        (u.type === "truck" && u.reserve < 119.99 && facilityStock(nearestServiceFacility(u, "supply", s.domain)) >= 120 - u.reserve));
    const needsTruckRepair = u.type === "truck" && u.hp < u.max * 0.28 &&
      u.mode !== "repair" && u.mode !== "retreat";
    if (
      routineService || needsTruckRepair ||
      (s.damage > 0 && (u.ammo < 1 || u.hp < u.max * 0.28) &&
        !["resupply", "repair", "retreat"].includes(u.mode))
    ) {
      u.resumeTarget = u.target ?? u.resumeTarget;
      u.mode = u.hp < (routineService ? u.max - 0.01 : u.max * 0.28) ? "repair" : "resupply";
      u.target = null;
      u.rally = false;
    }
    if (["resupply", "repair"].includes(u.mode)) {
      const facility = u.mode === "repair" ? "repair" : "supply";
      const autonomousCity = cities[u.autonomousHome];
      const depot = autonomousCity?.owned
        ? autonomousCity.facilities.find((building) => building.type === facility && building.hp > 0) ?? autonomousCity
        : nearestServiceFacility(u, facility, s.domain);
      if (depot) {
        const position = depot;
        const detour = s.domain === "land" && cityAvoidanceWaypoint(u, position.x, position.z);
        const point = s.domain === "sea" ? navalWaypoint(u, position) : detour || position;
        const remaining = Math.hypot(position.x - u.x, position.z - u.z);
        if (remaining > 4 && !detour && observeProgress(u, point ?? position, point
          ? Math.hypot(point.x - u.x, point.z - u.z) : remaining, 12)) {
          if (s.domain !== "land" || cityIsland(u) === cityIsland(position)) {
            u.x = position.x;
            u.z = position.z;
            u.navalRoute = null;
          }
        }
        if (!point && remaining > 4) continue;
        const destination = point ?? position;
        const dx = destination.x - u.x, dz = destination.z - u.z, d = Math.hypot(dx, dz);
        if (Math.hypot(position.x - u.x, position.z - u.z) > 4) {
          if (d < 0.01) continue;
          advanceUnit(u, (dx / d) * s.speed * dt, (dz / d) * s.speed * dt);
          u.mesh.rotation.y = Math.atan2(dx, dz) + Math.PI;
        } else if (hasPower || autonomousCity) {
          if (u.hp < u.max && (autonomousCity ? autonomousCity.stock > 0 : money > 0)) {
            const localRepair = depot.type === "repair" && Number.isInteger(depot.cityIndex);
            const n = Math.min(
              u.max - u.hp,
              (depot.type === "repair" || s.domain === "sea" && buildings.some((building) =>
                building.type === "repair" && building.hp > 0 &&
                Math.hypot(building.x - depot.x, building.z - depot.z) < 55) ? 22 : 6) * dt,
              autonomousCity ? Infinity : money / 0.6,
              localRepair || autonomousCity ? facilityStock(depot) * 4 : Infinity,
            );
            u.hp += n;
            if (!autonomousCity) money = Math.max(0, money - n * 0.6);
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
          advanceUnit(u, (dx / d) * s.speed * dt, (dz / d) * s.speed * dt);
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
        specs[unit.type].damage > 0 && unitFront(unit) === u.target);
      for (const unit of units) {
        if (unit.enemy || unit.dead || unit.disabled || specs[unit.type].damage <= 0 ||
            (specs[unit.type].domain === "land" && cityIsland(unit) !== cityIsland(u)) ||
            (assigned && unit.target !== u.target) ||
            !["attack", "suppress"].includes(unit.mode)) continue;
        const distance = Math.hypot(unit.x - u.x, unit.z + 5 - u.z);
        if (distance < closest) {
          closest = distance;
          lead = unit;
        }
      }
      if (!assigned) u.target = lead?.target ?? null;
      if (lead && closest > 7 && u.reserve > 0) {
        advanceUnit(u, (lead.x - u.x) / closest * s.speed * dt, (lead.z + 5 - u.z) / closest * s.speed * dt);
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
          if (v === u || v.enemy || v.dead || v.disabled || recipientOnFront !== sameFront ||
              Math.hypot(v.x - u.x, v.z - u.z) >= (s.supplyRadius ?? 16)) continue;
          const n = Math.min(specs[v.type].ammo - v.ammo, (s.supplyRate ?? 9) * dt, u.reserve);
          if (n > 0) {
            v.ammo += n;
            u.reserve -= n;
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
    } else if (!u.enemy && s.supplyRadius && u.type !== "truck") {
      // Multi-domain organic logistics: carrier (fleet/coastal), transportheli (airdrop), transport (infantry ammo)
      const cap = s.supplyMax ?? 120;
      if (u.reserve < cap && supplyStock > 0 &&
          (Math.hypot(u.x - base.x, u.z - base.z) < 28 ||
            (s.domain === "sea" && Math.hypot(u.x - fleetHarbor.x, u.z - fleetHarbor.z) < 22))) {
        const loaded = Math.min(cap - u.reserve, 18 * dt, supplyStock);
        u.reserve += loaded;
        supplyStock -= loaded;
      }
      if (u.reserve > 0) {
        const radSq = s.supplyRadius * s.supplyRadius;
        for (let vi = 0; vi < units.length && u.reserve > 0; vi++) {
          const v = units[vi];
          if (v === u || v.enemy || v.dead || v.disabled) continue;
          if (u.type === "transport" && v.type !== "infantry" && v.type !== "aainfantry") continue;
          const dx = v.x - u.x, dz = v.z - u.z;
          if (dx * dx + dz * dz >= radSq) continue;
          const needAmmo = specs[v.type].ammo - v.ammo;
          if (needAmmo > 0) {
            const given = Math.min(needAmmo, s.supplyRate * dt, u.reserve);
            v.ammo += given;
            u.reserve -= given;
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
        `${c.name}偵查完成：工事 ${Math.ceil(c.fort)}，守軍 ${Math.ceil(c.hp)}。`,
      );
      scoutTimers.splice(i, 1);
      updateTarget();
    }
  }
  if (allowRaids && time - lastEnemy >= 90 && !won && !raidActive && time >= recoveryUntil) {
    lastEnemy = time;
    const garrisons = cities.map((_, index) => units.filter((unit) =>
      unit.enemy && !unit.dead && !unit.disabled && unit.mode === "guard" && specs[unit.type].domain !== "sea" &&
      unit.guardCity === index && unit.ammo >= Math.ceil(specs[unit.type].ammo / 2)));
    const sources = cities.filter((city, index) => !city.owned && !playerAllied(city) && garrisons[index].length >= 2 &&
      !units.some((unit) => !unit.enemy && !unit.dead &&
        Math.hypot(unit.x - city.x, unit.z - city.z) < 25));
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
  const worldFacilities = allWorldFacilities();
  const cellSize = 90;
  resetCombatGrids();
  let enemyInfighting = rivalMissions.size > 0;
  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    if (unit.dead || unit.disabled || unit.mode === "aboard") continue;
    if (unit.enemy && unit.mode === "alliedSupport") enemyInfighting = true;
    const grid = unit.enemy ? enemyGrid : friendlyGrid;
    const key = (Math.floor(unit.x / cellSize) + 512) * 1024 + (Math.floor(unit.z / cellSize) + 512);
    let bucket = grid.get(key);
    if (!bucket) {
      bucket = gridBucketPool.length ? gridBucketPool.pop() : [];
      grid.set(key, bucket);
    }
    bucket.push(unit);
  }
  for (const u of units) {
    if (u.dead || u.mode === "aboard" || u.enemy && u.type === "recovery" && u.tow ||
        u.enemy && u.hp < u.max * 0.5 && specs[u.type].domain === "land" && enemyRepairFacility(u)) continue;
    const s = specs[u.type];
    if (u.disabled) {
      u.mesh.position.set(u.x, 0.25, u.z);
      continue;
    }
    u.bypass = Math.max(0, (u.bypass ?? 0) - dt);
    u.cooldown -= dt;
    let nearest = null, nearestDistance = s.range ** 2;
    const cannotHitAir = u.type === "tank" || u.type === "heavy" ||
      u.type === "artillery" || u.type === "longmissile";
    if (s.damage > 0 && u.mode !== "rivalScout") {
      const span = Math.ceil(s.range / cellSize);
      const cx = Math.floor(u.x / cellSize);
      const cz = Math.floor(u.z / cellSize);
      const checkGrid = (grid) => {
        for (let gx = cx - span; gx <= cx + span; gx++) {
          const rowBase = (gx + 512) * 1024;
          for (let gz = cz - span; gz <= cz + span; gz++) {
            const bucket = grid.get(rowBase + (gz + 512));
            if (!bucket) continue;
            for (let k = 0; k < bucket.length; k++) {
              const v = bucket[k];
              if (v === u || v.dead || v.disabled || v.mode === "aboard") continue;
              const distance = (v.x - u.x) ** 2 + (v.z - u.z) ** 2;
              if (distance >= nearestDistance) continue;
              const domain = specs[v.type].domain;
              if (s.antiAir && domain !== "air" || cannotHitAir && domain === "air") continue;
              if (u.enemy !== v.enemy && playerAllied(cities[(u.enemy ? u : v).guardCity])) continue;
              if ((u.allyTroop && v.enemy && v.guardCity === u.allyHome) ||
                  (v.allyTroop && u.enemy && u.guardCity === v.allyHome)) continue;
              if (v.enemy === u.enemy && !rivalsInCombat(u, v) &&
                  !alliedAgainstRaid(u, v) && !alliedAgainstRaid(v, u)) continue;
              if (u.enemy && u.mode === "guard" && u.guardCity === watchtideIndex && s.domain === "sea" &&
                  !v.enemy && domain === "land" &&
                  (v.target !== watchtideIndex || !["attack", "suppress"].includes(v.mode))) continue;
              nearest = v;
              nearestDistance = distance;
            }
          }
        }
      };
      if (u.enemy) {
        checkGrid(friendlyGrid);
        if (enemyInfighting) checkGrid(enemyGrid);
      } else {
        checkGrid(enemyGrid);
      }
    }
    let tx = u.x,
      tz = u.z;
    let city = u.target !== null ? cities[u.target] : null;
    let navalTravel = false;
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
    if (u.enemy && u.mode === "raidRetreat") {
      const home = cities[u.guardCity];
      const refuge = home && !home.owned ? home : cities.find((city) => !city.owned);
      tx = specs[u.type].domain === "sea" ? 230 : refuge?.x ?? 230;
      tz = specs[u.type].domain === "sea" ? 175 : refuge?.z ?? 0;
      if (Math.hypot(u.x - tx, u.z - tz) < 8) {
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
        tx = city.x;
        tz = city.z;
      }
    } else if (u.enemy && u.mode === "alliedSupport") {
      if (!canSupportCity(city, cities[u.guardCity]) || !needsAlliedSupport(u.target)) {
        if (s.domain === "land" && city && cityIsland(city) !== cityIsland(cities[u.guardCity] ?? city) &&
            units.some((ship) => !ship.dead && ship.enemy && ship.guardCity === u.guardCity &&
              ship.ferryDestination === u.target && ship.ferryStage === "aidStandby")) continue;
        u.target = null;
        u.mode = "guard";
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
        const angle = time * 0.21 + u.offsetX;
        tx = home.x + Math.cos(angle) * 8;
        tz = home.z + Math.sin(angle) * 8;
      } else {
        u.guardCity = undefined;
        u.mode = "idle";
      }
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
        const harborZ = s.domain === "sea" ? landingShore(home) + 9 : home.z;
        if (Math.hypot(u.x - home.x, u.z - harborZ) <= 13 && u.ammo < s.ammo) {
          const rounds = Math.min(s.ammo - u.ammo, Math.floor(home.stock));
          u.ammo += rounds;
          home.stock -= rounds;
        }
        const angle = time * 0.23 + u.offsetX;
        const patrolRadius = home.advancedDefense ? 18 : 12;
        tx = home.x + Math.cos(angle) * (s.domain === "sea" ? 6 : patrolRadius);
        tz = harborZ + Math.sin(angle) * (s.domain === "sea" ? 3 : patrolRadius);
        const intruder = home.patrolContact;
        if (intruder && !intruder.dead && !intruder.disabled && s.damage > 0 &&
            s.domain !== "sea" && (!s.antiAir || specs[intruder.type].domain === "air") &&
            (s.domain === "air" || cityIsland(intruder) === cityIsland(home))) {
          tx = intruder.x;
          tz = intruder.z;
        }
        if (s.domain === "sea" && Math.hypot(u.x - home.x, u.z - harborZ) > 22) {
          const waypoint = navalWaypoint(u, home.landingPosition);
          tx = waypoint?.x ?? u.x;
          tz = waypoint?.z ?? u.z;
          navalTravel = !!waypoint;
        }
      }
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
      const refuge = retreatDestination(u);
      const distance = refuge ? Math.hypot(refuge.x - u.x, refuge.z - u.z) : 0;
      const harbor = refuge && s.domain === "sea" ? navalWaypoint(u, refuge) : null;
      if (!refuge || distance < 5) {
        finishRetreat(u);
      } else if (observeProgress(u, harbor ?? refuge, harbor ?
        Math.hypot(harbor.x - u.x, harbor.z - u.z) : distance, 12)) {
        u.x = refuge.x;
        u.z = refuge.z;
        u.navalRoute = null;
        finishRetreat(u);
      } else if (s.domain !== "sea" || harbor) {
        tx = (harbor ?? refuge).x;
        tz = (harbor ?? refuge).z;
        navalTravel = !!harbor;
      }
    } else if (
      !u.enemy && city &&
      !city.owned &&
      !u.rally &&
      !["resupply", "repair"].includes(u.mode)
    ) {
      tx = city.x + u.offsetX;
      tz = city.z + u.offsetZ;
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
          tx = u.x;
          tz = u.z;
          if (Math.hypot(position.x - u.x, position.z - u.z) > 4 ||
              (u.type !== "landing" && Math.hypot(city.x - u.x, city.z - u.z) > navalSupportRange(u.type))) {
            recallUnit(u);
            city = null;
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
    const marching = u.mode !== "guard" || !home || Math.hypot(home.x - u.x, home.z - u.z) > 18;
    let detour = s.domain === "land" && marching && Math.hypot(tx - u.x, tz - u.z) > 1 &&
      cityAvoidanceWaypoint(u, tx, tz);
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
    const advancing = s.domain === "land" && city && (u.enemy
      ? u.mode === "rivalAttack"
      : !u.enemy && !city.owned && ["attack", "suppress"].includes(u.mode)) &&
      (u.rally || (!nearest && !engagingCity));
    if (advancing && !u.enemy && !contested && !detour &&
        !cityAvoidanceWaypoint(u, city.x, city.z) &&
        observeProgress(u, city, Math.hypot(city.x - u.x, city.z - u.z), 20)) {
      const island = cityIsland(u);
      if (island && cityIsland(city) === island) {
        const distance = Math.hypot(city.x - u.x, city.z - u.z);
        const offset = Math.min(0.8, Math.max(0, (s.range - 2) / (distance || 1)));
        u.x = city.x + (u.x - city.x) * offset;
        u.z = city.z + (u.z - city.z) * offset;
        u.rally = false;
        u.bypass = 0;
        u.advanceWatch = null;
        continue;
      }
      finishRetreat(u);
      continue;
    }
    if (advancing && !u.bypass) {
      const distance = Math.hypot(marchX - u.x, marchZ - u.z);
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
      } else if (!u.bypass && !detour && squad.length) {
        const peers = squad.filter((v) => specs[v.type].domain === s.domain);
        const cx = peers.reduce((a, v) => a + v.x, 0) / Math.max(1, peers.length),
          cz = peers.reduce((a, v) => a + v.z, 0) / Math.max(1, peers.length);
        if (peers.length > 1 && Math.hypot(u.x - cx, u.z - cz) > (s.domain === "air" ? 15 : 9)) {
          tx = cx;
          tz = cz;
        }
      }
    }
    if (s.domain === "land" && !detour && (tx !== marchX || tz !== marchZ)) {
      detour = cityAvoidanceWaypoint(u, tx, tz);
      if (detour) {
        tx = detour.x;
        tz = detour.z;
      }
    }
    let d = Math.hypot(tx - u.x, tz - u.z);
    let fighting = !u.rally && (!!nearest || engagingCity);
    if (
      u.enemy &&
      (u.mode === "raid" || u.mode === "rivalAttack") &&
      worldFacilities.some((b) => (b.x - u.x) ** 2 + (b.z - u.z) ** 2 < s.range ** 2)
    )
      fighting = true;
    if (
      (!fighting || (detour && !engagingCity) || navalTravel || u.mode === "raidRetreat") &&
      d > 1 &&
      !["resupply", "repair"].includes(u.mode) &&
      u.type !== "recovery" &&
      (u.type !== "truck" || u.mode === "retreat" || u.mode === "redeploy")
    ) {
      const step = Math.min(d, s.speed * dt);
      let vx = (tx - u.x) / d,
        vz = (tz - u.z) / d;
      if (
        s.domain === "land" &&
        !land(u.x + vx * step, u.z + vz * step) &&
        !u.bypass
      ) {
        vx = 0;
        vz = 0;
      }
      if (s.domain === "land" && !(u.bypass > 0)) {
        const obstacle = worldFacilities.find(
          (b) => {
            const x = u.x - b.x;
            const z = u.z - b.z;
            // Units can spawn inside a facility and need to be able to exit it.
            if (x * x + z * z < 16 && x * vx + z * vz >= 0) return false;
            return Math.hypot(x + vx * 3, z + vz * 3) < 4;
          },
        );
        const cityObstacle = !cityBuildingAt(u.x, u.z, 0.28) &&
          cityBuildingAt(u.x + vx * Math.max(step, 0.8), u.z + vz * Math.max(step, 0.8), 0.28);
        if (obstacle || cityObstacle) {
          const turn = vx;
          vx = -vz;
          vz = turn;
          if (cityObstacle && cityBuildingAt(u.x + vx * step, u.z + vz * step, 0.28)) {
            vx = -vx;
            vz = -vz;
            if (cityBuildingAt(u.x + vx * step, u.z + vz * step, 0.28)) {
              vx = 0;
              vz = 0;
            }
          }
        }
      }
      if (s.domain === "land" && !u.bypass) {
        const progress = d - Math.hypot(tx - u.x - vx * step, tz - u.z - vz * step);
        u.stallClock = progress < step * 0.1 || step === 0
          ? (u.stallClock ?? 0) + dt
          : 0;
        if (u.stallClock >= 4) {
          u.bypass = advancing ? 12 : 5;
          u.stallClock = 0;
          vx = (tx - u.x) / d;
          vz = (tz - u.z) / d;
        }
      }
      const advanceX = u.x + vx * step, advanceZ = u.z + vz * step;
      const risksCity = s.domain === "land" && marching && u.cityAvoidance?.hazards.some((hazard) => {
        const approach = (advanceX - hazard.x) ** 2 + (advanceZ - hazard.z) ** 2;
        return approach < hazard.radius ** 2 && approach < (u.x - hazard.x) ** 2 + (u.z - hazard.z) ** 2;
      });
      if (risksCity) u.cityAvoidance = null;
      else advanceUnit(u, vx * step, vz * step);
      u.mesh.rotation.y = Math.atan2(tx - u.x, tz - u.z) + Math.PI;
    } else {
      u.stallClock = 0;
    }
    if (u.takeoff > 0) {
      u.takeoff = Math.max(0, u.takeoff - dt);
      if (["jet", "interceptor", "bomber", "drone"].includes(u.type))
        u.z -= dt * 6;
    }
    u.mesh.position.set(
      u.x,
      s.domain === "air"
        ? (u.takeoff > 0 ? (3 - u.takeoff) * 3 : 10) +
            Math.sin(time * 2 + u.offsetX) * 0.25
        : s.domain === "sea"
          ? -0.4 + Math.sin(time + u.offsetX) * 0.08
          : 0.25,
      u.z,
    );
    const moving =
      Math.hypot(u.x - (u.animX ?? u.x), u.z - (u.animZ ?? u.z)) > 0.001;
    u.animX = u.x;
    u.animZ = u.z;
    u.mesh.children.forEach((o) => {
      if (o.userData.rotor) o.rotation.y = time * 24;
      if (o.userData.limb)
        o.rotation.x = moving
          ? Math.sin(time * 11 + o.userData.phase) * 0.5
          : 0;
    });
    if (
      u.cooldown <= 0 &&
      u.ammo >= 1 &&
      !u.rally &&
      !(u.enemy && u.ferryStage && u.raidGroup != null &&
        (!allowRaids || u.ferryStage === "pickup" || u.ferryStage.startsWith("return"))) &&
      !["resupply", "repair", "raidRetreat"].includes(u.mode)
    ) {
      if (nearest) {
        const victim = nearest;
        u.lastCombatAt = time;
        const launchedDuringRaid = u.enemy && (u.mode === "raid" || !!u.ferryStage && u.raidGroup != null);
        const rivalry = rivalsInCombat(u, victim);
        u.ammo--;
        projectile(
          scratchFrom.copy(u.mesh.position).add(muzzleOffset),
          victim.mesh.position.clone(),
          u.enemy ? "#ef9372" : "#eff6ae",
          () => {
            if (!victim.dead && (u.enemy === victim.enemy || !playerAllied(cities[(u.enemy ? u : victim).guardCity])) &&
                (!rivalry || rivalMissions.get(rivalry.source) === rivalry) &&
                (!launchedDuringRaid || (allowRaids && (u.mode === "raid" ||
                  u.raidGroup != null && u.ferryStage && u.ferryStage !== "pickup" && !u.ferryStage.startsWith("return"))))) {
              damageUnit(
                victim,
                s.damage * combatMultiplier(u.type, victim.type) * (u.enemy ? Math.pow(1.14, -upgradeLevel) : 1),
              );
              if (rivalry && rivalMissions.get(rivalry.source) === rivalry) rivalry.lastExchange = time;
            }
          },
        );
        u.cooldown = s.reload ?? (u.type === "apc" ? 0.65 : 1.3);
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
          new THREE.Vector3(city.x, 2, city.z),
          "#edf2b0",
          () => {
            if (target.owned || playerAllied(target)) return;
            if (target.fort > 0) {
              const fortFactor = u.type === "bomber" ? 1.45 : (u.type === "artillery" || u.type === "longmissile" || s.domain === "sea") ? 1.3 : u.type === "infantry" ? 0.55 : 1;
              target.fort = Math.max(
                0,
                target.fort - s.damage * fortFactor * (u.mode === "suppress" ? 1.8 : 0.65),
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
      } else if (u.enemy && ["raid", "rivalAttack"].includes(u.mode) && city?.owned && !s.antiAir &&
          s.damage > 0 && Math.hypot(city.x - u.x, city.z - u.z) < s.range) {
        const target = city;
        u.lastCombatAt = time;
        const rivalMission = u.mode === "rivalAttack" ? rivalMissions.get(u.guardCity) : null;
        const rivalStrike = rivalMission?.phase === "attack" && rivalMission.target === u.target &&
          target.index === u.target;
        if (u.mode === "rivalAttack" && !rivalStrike) continue;
        u.ammo--;
        projectile(
          scratchFrom.copy(u.mesh.position).add(muzzleOffset),
          new THREE.Vector3(target.x, 2, target.z),
          "#ef9372",
          () => {
            if (u.mode === "raid" ? !allowRaids || u.mode !== "raid" || !target.owned
              : !rivalStrike || rivalMissions.get(u.guardCity) !== rivalMission || !target.owned) return;
            if (rivalStrike) rivalMission.lastExchange = time;
            if (rivalStrike && target.fort > 0) {
              target.fort = Math.max(0, target.fort - s.damage * 0.65);
              if (!target.fort) target.defMesh.visible = false;
              return;
            }
            target.hp -= s.damage * 0.75;
            if (target.hp > 0) return;
            if (units.some((unit) => !unit.enemy && !unit.dead && !unit.disabled &&
                specs[unit.type].damage > 0 && Math.hypot(unit.x - target.x, unit.z - target.z) < 13)) {
              target.hp = 1;
              return;
            }
            if (rivalStrike && units.some((unit) => !unit.enemy && !unit.dead && !unit.disabled &&
                specs[unit.type].damage > 0 && unit.guardCity === target.index)) {
              target.hp = 1;
              return;
            }
            if (s.domain !== "land" || Math.hypot(u.x - target.x, u.z - target.z) >= s.range + 4) {
              target.hp = 1;
              return;
            }
            occupyForCity(target.index, u);
            if (rivalStrike) rivalMissions.delete(rivalMission.source);
          },
        );
        u.cooldown = 1.3;
      } else if (u.enemy && !playerAllied(cities[u.guardCity]) && s.damage > 0 && !s.antiAir &&
          ((u.mode === "raid" && allowRaids && fighting) || u.mode === "guard")) {
        const raid = u.mode === "raid";
        const defendedCity = cities[u.guardCity];
        const b = worldFacilities
          .filter((b) => b.hp > 0 && (b.cityIndex == null || cities[b.cityIndex]?.owned) &&
            Math.hypot(b.x - u.x, b.z - u.z) < s.range &&
            (raid || (defendedCity && !defendedCity.owned &&
              Math.hypot(b.x - defendedCity.x, b.z - defendedCity.z) < 34 &&
              Math.hypot(b.x - base.x, b.z - base.z) > 26 && !protectsFacility(b))))
          .sort(
            (a, b) =>
              Math.hypot(a.x - u.x, a.z - u.z) -
              Math.hypot(b.x - u.x, b.z - u.z),
          )[0];
        if (b) {
          u.lastCombatAt = time;
          u.ammo--;
          projectile(
            u.mesh.position.clone(),
            b.mesh.position.clone().add(new THREE.Vector3(0, 1, 0)),
            "#ef9372",
            () => {
              if (raid ? !allowRaids || u.mode !== "raid" : defendedCity.owned || protectsFacility(b)) return;
              b.hp -= s.damage * Math.pow(1.14, -upgradeLevel) * (raid && protectsFacility(b) ? 0.45 : 1);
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
      friendlyCount() + training.length + 2 <= armyLimit() && recruits >= 2
    ) {
      recruits -= 2;
      carrier.unloaded = true;
      for (let j = 0; j < 2; j++) {
        const jet = addUnit("jet", false, carrier.x + j * 2, carrier.z);
        if (jet) {
          jet.mode = carrier.mode;
          jet.target = carrier.target;
          jet.formation = carrier.formation;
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
    const shore = c && u.type === "landing" ? landingShore(c) : null;
    const inRange = c && (u.type === "landing"
      ? shore !== null && Math.hypot(c.landingPosition.x - u.x, c.landingPosition.z - u.z) < 8
      : Math.hypot(c.x - u.x, c.z - u.z) < 20);
    if (
      c &&
      !c.owned &&
      inRange &&
      !transportCapacityMessage()
    ) {
      recruits -= 3;
      u.unloaded = true;
      const dropZ = shore !== null ? shore - 6 : c.z + 12;
      for (let i = 0; i < 3; i++) {
        const v = addUnit(
          "infantry",
          false,
          u.type === "landing" ? c.x : u.x + (i - 1) * 2,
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
  for (const c of cities) {
    c.stock = Math.min(500, c.stock + 0.25 * dt);
    if (c.owned) continue;
    const underPressure = c.advancedDefense && c.fort < c.maxfort && units.some((unit) =>
      !unit.enemy && !unit.dead && !unit.disabled && unit.mode !== "aboard" &&
      Math.hypot(unit.x - c.x, unit.z - c.z) < 35);
    if (underPressure && c.fort > 0 && units.some((unit) =>
      unit.enemy && !unit.dead && unit.mode === "guard" && cities[unit.guardCity] === c &&
      specs[unit.type].domain === "land" && Math.hypot(unit.x - c.x, unit.z - c.z) < 18)) {
      const repaired = Math.min(c.maxfort - c.fort, c.maxfort * 0.002 * dt, c.stock / 0.5);
      c.fort += repaired;
      c.stock -= repaired * 0.5;
    }
    if (c.advancedDefense && c.fort < c.maxfort && !underPressure) {
      c.rebuildDelay = (c.rebuildDelay ?? 0) + dt;
      if (c.rebuildDelay >= 12 && c.stock >= 25) {
        c.stock -= 25;
        c.fort = Math.min(c.maxfort, c.fort + c.maxfort * 0.3);
        c.defMesh.visible = c.scouted;
        c.rebuildDelay = 0;
      }
    } else {
      c.rebuildDelay = 0;
    }
    if (c.fort <= 0 || playerAllied(c)) continue;
    c.cooldown = (c.cooldown ?? 0) - dt;
    if (c.cooldown <= 0) {
      let victim = null,
        dist = Infinity;
      for (const u of units) {
        if (u.enemy || u.dead || u.disabled || u.mode === "aboard") continue;
        const d = Math.hypot(c.x - u.x, c.z - u.z);
        const range = c.advancedDefense ? (specs[u.type].domain === "air" ? 30 : 20) : 16;
        if (d < range && d < dist) {
          dist = d;
          victim = u;
        }
      }
      if (victim && c.stock >= 1) {
        c.stock--;
        const v = victim;
        projectile(
          new THREE.Vector3(c.x, 3, c.z),
          v.mesh.position.clone(),
          "#ed9d7c",
          () =>
            damageUnit(
              v,
              c.advancedDefense ? (specs[v.type].domain === "air" ? 30 : 22)
                : (specs[v.type].domain === "air" ? 14.4 : 18),
            ),
        );
        c.cooldown = c.fort > 0 ? 1.1 : 1.8;
      }
    }
  }
  const hasAnyRadar = worldFacilities.some((x) => x.type === "radar" && x.hp > 0);
  for (const b of worldFacilities) {
    const cityOwner = cities[b.cityIndex];
    if (cityOwner && !cityOwner.owned && !cityOwner.scouted && !cityOwner.uprising) continue;
    if (cityOwner?.uprising && cityOwner.owned) continue;
    if (b.hp <= 0) {
      b.mesh.visible = false;
      continue;
    }
    b.cooldown -= dt;
    if (b.type === "radar" && (!cityOwner || cityOwner.owned || cityOwner.uprising)) {
      for (const c of cities)
        if (!c.scouted && !c.requiresRescout && Math.hypot(c.x - b.x, c.z - b.z) < 32) {
          c.scouted = true;
          c.defMesh.visible = c.fort > 0;
        }
    }
    if (b.type !== "missile" && b.type !== "mine") continue;
    const facilityOwner = cityOwner?.uprising ? !cityOwner.owned : !!cityOwner?.owned;
    if (!(cityOwner ? facilityOwner : hasPower) && b.type === "missile") continue;
    const range =
      b.type === "mine"
        ? 3
        : hasAnyRadar
          ? 30
          : 20;
    const ownerIsEnemy = !!cityOwner && (!cityOwner.owned || cityOwner.uprising);
    const targets = units.filter((u) => !u.dead && u.enemy !== ownerIsEnemy &&
      !playerAllied(cities[u.guardCity]) && Math.hypot(u.x - b.x, u.z - b.z) < range);
    if (targets.length && b.cooldown <= 0) {
      if (b.type === "mine") {
        for (const u of targets) damageUnit(u, 240);
        explode(b.x, 1, b.z);
        b.hp = 0;
      } else {
        if (b.ammo < 1) {
          const stock = cityOwner ? cityOwner.stock : supplyStock;
          if (stock >= 1) {
            const amount = Math.min(1, dt * 2, stock);
            b.ammo += amount;
            if (cityOwner) cityOwner.stock -= amount;
            else supplyStock -= amount;
          }
          continue;
        }
        b.ammo--;
        const v = targets[0];
        projectile(
          new THREE.Vector3(b.x, 2, b.z),
          v.mesh.position.clone(),
          "#f1d78e",
          () => damageUnit(v, 65),
        );
        b.cooldown = 1.4;
      }
    }
  }
  for (let i = buildings.length - 1; i >= 0; i--)
    if (buildings[i].hp <= 0 && buildings[i].type !== "hq") {
      scene.remove(buildings[i].mesh);
      buildings.splice(i, 1);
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
    p.mesh.position.y += Math.sin(r * Math.PI) * 1.4;
    if (r >= 1) {
      p.hit();
      releasePooledMesh(shotMeshPool, p.mesh);
      shots.splice(i, 1);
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
  const panelRoom = Math.max(0, dockTop - missionPanel.offsetTop - 8);
  $("#app").style.setProperty("--dock-clearance", Math.max(0, innerHeight - dockTop) + "px");
  missionPanel.style.setProperty("--mission-room", panelRoom + "px");
  const tacticsRoom = Math.max(48, dockTop - tacticsPanel.offsetTop - 56);
  tacticsPanel.style.setProperty("--tactics-room", tacticsRoom + "px");
}
new ResizeObserver(() => {
  cityLabelsDirty = true;
  updateDockClearance();
}).observe(dock);
function positionCityLabels() {
  cityLabelsDirty = false;
  camera.updateMatrixWorld();
  cityViewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  cityFrustum.setFromProjectionMatrix(cityViewProjection);
  const fullOverview = overviewActive && $("#app").classList.contains("battlefield-only");
  const bottom = fullOverview ? innerHeight - 48 : dock.offsetTop - 15;
  const width = innerWidth, height = innerHeight;
  const lowDetail = qualityMode === 1 || (qualityMode === 0 && autoLow);
  for (const batch of vegetationBatches) batch.visible = !lowDetail || zoom <= 260;
  for (const { mesh, detailed, economical } of terrainSurfaceMaterials) {
    mesh.material = lowDetail ? economical : detailed;
  }
  const wideOverview = !overviewActive && zoom > 1800;
  for (let i = 0; i < islandEntries.length; i++) {
    const entry = islandEntries[i];
    entry.group.visible = cityFrustum.intersectsSphere(entry.bounds);
  }
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (b.bounds) b.mesh.visible = b.hp > 0 && cityFrustum.intersectsSphere(b.bounds);
  }
  for (let i = 0; i < cities.length; i++) {
    const c = cities[i];
    const inView = cityFrustum.intersectsSphere(c.bounds);
    c.mesh.visible = inView;
    c.streetDetails.visible = inView && zoom <= (lowDetail ? 140 : 260) &&
      Math.hypot(c.x - focus.x, c.z - focus.z) <= zoom;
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
    const maxSteps = simSpeed === 2 ? 8 : 6;
    // Preserve the partial tick, while limiting catch-up after slow frames.
    acc += Math.min(elapsed * simSpeed, maxSteps * tick);
    let steps = 0;
    while (acc >= tick && steps < maxSteps) {
      simulation(tick);
      acc -= tick;
      steps++;
    }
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
  if (!battlePaused) {
    seaTex.offset.x = (seaTex.offset.x + dt * 0.008) % 1;
    seaTex.offset.y = (seaTex.offset.y + dt * 0.005) % 1;
    islandFoamMat.opacity = 0.22 + 0.13 * Math.sin(time * 1.35);
    ringOuter.rotation.z += dt * 0.55;
    for (let i = 0; i < cities.length; i++) {
      const c = cities[i];
      if (c.mesh.visible && c.flag) c.flag.rotation.y = Math.sin(time * 2.6 + i) * 0.18;
    }
  }
  updateBars();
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
    if ([12, 14, 16, 17, 18, 19].includes(index)) roster.push(
      index >= 16 && index !== 19 ? "destroyer" : "ship");
    if ((index >= 20 && index < 36) || index >= 60) {
      roster.push(index % 2 ? "heavy" : "aa", "attackheli");
      if (city.name.includes("港")) roster.push("destroyer");
    }
    roster.forEach((type, slot) => {
      const seaUnit = specs[type].domain === "sea";
      const x = seaUnit ? city.x : city.x - 6 + slot * 4;
      const z = seaUnit ? landingShore(city) + 9 : city.z + 4;
      const unit = addUnit(type, true, x, z);
      if (unit) {
        unit.mode = "guard";
        unit.guardCity = index;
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
  if (unit) Object.assign(unit, { mode: "guard", guardCity: index });
}
for (const [index, city] of cities.entries()) {
  if (city.owned || !city.name.includes("港") || (coastalFerriesProvisioned && index < loadedCityCount) ||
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
  const alliance = home?.allianceId != null ? allianceLabel(home) : "";
  const supporting = ["alliedSupport", "autonomousSupport"].includes(unit.mode) ||
    unit.allyTroop && unit.mode === "attack";
  const target = supporting ? cities[unit.target] : null;
  const source = home?.name ?? (unit.enemy ? "來源未明" : "指揮中心");
  return [faction, alliance, source, target && `支援${target.name}`].filter(Boolean).join(" · ");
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
  allyReturn: "盟軍返航",
  autonomousSupport: "自治城市援軍",
  ferry: "海運陸軍",
  embarking: "前往登船",
  aboard: "已登船",
  rivalScout: "城際偵查",
  rivalAttack: "城際出擊",
  guard: "城市駐防巡邏",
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
  if (friendlyCount() + training.length + 3 > armyLimit()) return "等待 3 支部隊名額";
  return "";
}
function transportStatus(unit) {
  if (unit.ferryStage) return unit.ferryStage.startsWith("return") ? "沿航線返回基地"
    : `${unit.ferryStage === "pickup" ? "接回陸軍" : "運輸目的地"}：${cities[unit.ferryDestination].name}`;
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
  if (!powered()) return "基地缺電";
  if (unit.hp < unit.max * 0.95 && money <= 0) return "等待維修資金";
  if (supplyStock <= 0 && (unit.ammo < Math.max(1, Math.ceil(spec.ammo / 3)) && spec.ammo > 0 ||
      unit.type === "truck" && !repair && unit.reserve < 24)) return "等待彈藥庫存";
  return repair ? "正在維修" : "正在補給";
}
const unitModelBatches = new Map();
let activeModelCount = 0;
const lowUnitMaterials = new Map();
const unitFrustum = new THREE.Frustum();
const unitViewProjection = new THREE.Matrix4();
const modelBounds = new THREE.Sphere();
function batchUnitModel(unit, useBatch) {
  let parts = unit.meshParts;
  if (!parts) {
    parts = unit.mesh.children.filter((child) => child.isMesh);
    for (let i = 0; i < parts.length; i++) {
      if (!parts[i].geometry.boundingSphere) parts[i].geometry.computeBoundingSphere();
    }
    unit.meshParts = parts;
  }
  if (useBatch) {
    const pos = unit.mesh.position;
    const rot = unit.mesh.rotation;
    if (unit._matX !== pos.x || unit._matY !== pos.y || unit._matZ !== pos.z ||
        unit._matRY !== rot.y || unit._matRZ !== rot.z) {
      unit.mesh.updateMatrixWorld(true);
      unit._matX = pos.x; unit._matY = pos.y; unit._matZ = pos.z;
      unit._matRY = rot.y; unit._matRZ = rot.z;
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
      const status = "狀態：" + (inspected.rally
        ? "集結等待隊友"
        : (navalStatus ?? statusNames[inspected.mode] ?? inspected.mode)) +
        (service ? " · " + service : "") + (transport ? " · " + transport : "") +
        (!inspected.disabled && inspected.bypass > 0 ? " · 正在穿越障礙" : "");
      const reserve = specs[inspected.type].supplyRadius
        ? ` · 補給庫存 ${Math.floor(inspected.reserve)} / ${specs[inspected.type].supplyMax ?? 120}`
        : "";
      const stats = `耐久 ${Math.ceil(inspected.hp)} / ${inspected.max} · 彈藥 ${Math.floor(inspected.ammo)} / ${specs[inspected.type].ammo}${reserve}`;
      if (unitName.textContent !== name) unitName.textContent = name;
      if (unitOrigin.textContent !== origin) unitOrigin.textContent = origin;
      if (unitStatus.textContent !== status) unitStatus.textContent = status;
      if (unitStats.textContent !== stats) unitStats.textContent = stats;
    }
  }
  const busyBattlefield = healthBackgrounds.count >= 32;
  const idleBudget = qualityMode === 1 || (qualityMode === 0 && autoLow === 2) ? 0
    : qualityMode === 0 && (autoLow === 1 || activeModelCount >= 32) ? 8 : Infinity;
  let idleModels = 0;
  activeModelCount = 0;
  for (let i = 0; i < healthBatches.length; i++) {
    const batch = healthBatches[i];
    batch.count = 0;
    if (units.length > batch.instanceMatrix.count) healthBatches[i] = growUnitBatch(batch, units.length);
  }
  [healthBackgrounds, friendlyHealth, enemyHealth, alliedHealth] = healthBatches;
  for (const batch of unitModelBatches.values()) batch.count = 0;
  const batchModels = qualityMode === 1 || (qualityMode === 0 && (autoLow > 0 || busyBattlefield));
  if (batchModels) {
    camera.updateMatrixWorld();
    unitViewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    unitFrustum.setFromProjectionMatrix(unitViewProjection);
  }
  barTransform.quaternion.copy(camera.quaternion);
  for (const u of units) {
    const inCombat = time - (u.lastCombatAt ?? -Infinity) < 6;
    const post = u.mode === "guard" ? cities[u.guardCity] : null;
    const quiet = !u.enemy && (u.mode === "idle" || u.mode === "guard") &&
      !inCombat && !u.disabled && u.target == null && u.resumeTarget == null &&
      (!post || (u.x - post.x) ** 2 + (u.z - post.z) ** 2 <= 18 ** 2) &&
      !scoutTypes.has(u.type) && !u.tow && !u.ferry && !u.ferryStage && !u.recoveryTransport &&
      !u.recoveryMission && u !== inspected;
    const resting = quiet && ((!showIdleUnits && u.mode === "idle") || idleModels >= idleBudget);
    const visible = !u.dead && u.mode !== "aboard" && (
      !u.enemy ||
      inCombat ||
      u.mode === "uprising" ||
      u.mode === "alliedSupport" || u.ferryStage === "aidStandby" ||
      (u.type === "recovery" && !!u.tow) ||
      u.recoveryMission ||
       (u.ferryStage && u.raidGroup == null && u.ferryDestination != null &&
         ["boarding", "outbound", "crossing", "arrival"].includes(u.ferryStage)));
    u.mesh.visible = visible && !resting;
    if (!u.mesh.visible) continue;
    if (quiet) idleModels++;
    else activeModelCount++;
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
  for (const batch of healthBatches) {
    if (batch.count) batch.instanceMatrix.needsUpdate = true;
  }
  for (const batch of unitModelBatches.values()) {
    if (batch.count) batch.instanceMatrix.needsUpdate = true;
  }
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
    resetting = false;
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
  window.warClash.test = {
    specs,
    buildSpecs,
    simulate: simulation,
    serviceStatus,
    transportStatus,
    vegetationVisible: () => vegetationBatches.some((batch) => batch.visible),
    groundAt: (x, y) => {
      camera.updateMatrixWorld();
      const point = worldPoint({ clientX: x, clientY: y });
      return point && { x: point.x, z: point.z };
    },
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
    mapBounds,
    landAt: land,
    catalogView: () => navigation.catalogView(),
    updateHealthBars() {
      updateBars();
      return healthBatches;
    },
    damageUnit,
    inspectUnit,
    addBuilding,
    order,
    selectCity,
    capture,
    consumeFacilityStock,
    save,
    serializedCampaign: (write = true) => {
      if (write) save();
      return gameStorage.getItem("warclash-save");
    },
    loadCampaignState,
    income,
    saveState: () => ({ money, supplyStock, time, recruits, recruitTimer, recoveryUntil, training: training.length,
      playerAlliance, rivalMissions: [...rivalMissions.values()], won }),
    setRaidsAllowed: (value) => { allowRaids = value; },
    setAutoMuster: (value) => { autoMuster = value; },
    seedCityReserve,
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
      if (v.recruits !== undefined) recruits = v.recruits;
    },
    snapshot: () => ({
      version: 3,
      upgradeLevel,
      money,
      time,
      supplyStock,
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
      document.querySelector(".allied-war-dialog[open]")?.close();
      nextPatrolScan = time;
      nextReserveCheck = time;
      nextAutonomousCheck = time;
      nextCityEconomy = Infinity;
      autoGarrison = false;
      nextGarrisonCheck = time;
      squadSize.value = "4";
      rivalMissions.clear();
      nextRivalCheck = time + 150;
      playerAlliance = null;
      allianceOffer = null;
      nextPlayerOffer = time + 90;
      nextAllianceCheck = time + 45;
      autoMuster = false;
      attackOrders.clear();
      nextAttackCheck = time;
      musterProgress = "";
      musterSetting.checked = false;
      latestDeployedInfantry = null;
      locateInfantry.hidden = true;
      document.querySelector("#overlay").hidden = true;
      for (const u of units) scene.remove(u.mesh);
      units.length = 0;
      for (const b of buildings) scene.remove(b.mesh);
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
      lastEnemy = time + 100000;
      resetting = false;
      won = false;
      for (const c of cities) {
        c.owned = true;
        c.abandoned = false;
        c.stability = undefined;
        c.autonomous = false;
        c.uprising = false;
        c.allianceId = undefined;
        c.reserveRoster = [];
        c.outpost = false;
        c.outpostRecruitAt = undefined;
        c.stock = 500;
        c.formerAllianceId = undefined;
        c.sharedBy = undefined;
        c.allianceChangedAt = undefined;
        c.rebuildDelay = 0;
        c.alertUntil = 0;
        c.patrolContact = null;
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
      selected = 0;
      cities[0].owned = false;
      cities[0].hp = 180;
    },
    base,
    ferryDock,
    createMilitaryModel,
  };
  import("./simulation-tests.js");
}
