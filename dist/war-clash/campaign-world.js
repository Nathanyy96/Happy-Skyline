import { WORLD_PLAN } from "./campaign-world-data.js";

export const WORLD_LAYOUT = "continents-v1";
export const LEGACY_LAYOUT = "legacy";
const TAU = Math.PI * 2;
const PLAN_SCALE = 3.35;
const CELL = 24;
const toWorld = (x, z) => ({ x: (x - 665) * PLAN_SCALE, z: (z - 422) * PLAN_SCALE });
export const WORLD_BASE = Object.freeze(toWorld(240, 384));

export function knownCampaignLayout(value) {
  return value === LEGACY_LAYOUT || value === WORLD_LAYOUT;
}

export function savedCampaignLayout(state) {
  return state?.campaignLayout ?? LEGACY_LAYOUT;
}

export function chooseCampaignLayout(state, preferLegacy = false) {
  if (state?.version === 3 && Array.isArray(state.cities) && Array.isArray(state.buildings) &&
      knownCampaignLayout(savedCampaignLayout(state))) return savedCampaignLayout(state);
  return preferLegacy ? LEGACY_LAYOUT : WORLD_LAYOUT;
}

function coastline(knots) {
  const points = [];
  knots.forEach(([x, z], i) => {
    const [ax, az] = knots[(i + knots.length - 1) % knots.length];
    const [bx, bz] = knots[(i + 1) % knots.length];
    for (let j = 0; j < 4; j++) {
      const t = j / 4, u = 1 - t;
      points.push(toWorld(
        u * u * (ax + x) / 2 + 2 * u * t * x + t * t * (x + bx) / 2,
        u * u * (az + z) / 2 + 2 * u * t * z + t * t * (z + bz) / 2,
      ));
    }
  });
  return points;
}

const special = {
  resource: { landmark: "basaltMesa", fixedInhabitant: "indigenous", bonusIncome: 26 },
  pirate: { landmark: "seaArch", fixedInhabitant: "pirate", bonusIncome: 30 },
  ruins: { landmark: "twinSpire", fixedInhabitant: "empty", bonusIncome: 22 },
};

export function createWorldLandmasses() {
  return WORLD_PLAN.map(([id, name, kind, knots, locations]) => {
    const outline = coastline(knots);
    const minX = Math.min(...outline.map((p) => p.x)), maxX = Math.max(...outline.map((p) => p.x));
    const minZ = Math.min(...outline.map((p) => p.z)), maxZ = Math.max(...outline.map((p) => p.z));
    const x = (minX + maxX) / 2, z = (minZ + maxZ) / 2;
    const edges = [], edgeRows = new Map();
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i], b = outline[(i + 1) % outline.length];
      const edge = { a, b, minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x),
        minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z) };
      edges.push(edge);
      for (let row = Math.floor(edge.minZ / CELL); row <= Math.floor(edge.maxZ / CELL); row++) {
        if (!edgeRows.has(row)) edgeRows.set(row, []);
        edgeRows.get(row).push(edge);
      }
    }
    return { id, name, kind, outline, edges, edgeRows, x, z, minX, maxX, minZ, maxZ,
      radiusX: (maxX - minX) / 2, radiusZ: (maxZ - minZ) / 2,
      contour: outline.map((p) => [(p.x - x) * 2 / (maxX - minX), (p.z - z) * 2 / (maxZ - minZ)]),
      resourceIsland: kind === "special", ...special[id],
      locations: locations.map(([px, pz, port]) => ({ ...toWorld(px, pz), port: port === 1 })),
    };
  });
}

export function worldContains(island, x, z) {
  if (x <= island.minX || x >= island.maxX || z <= island.minZ || z >= island.maxZ) return false;
  const list = island.edgeRows.get(Math.floor(z / CELL));
  if (!list) return false;
  let inside = false;
  for (const { a, b, maxX } of list) {
    if (x < maxX && (a.z > z) !== (b.z > z) &&
        x < a.x + (b.x - a.x) * (z - a.z) / (b.z - a.z)) inside = !inside;
  }
  return inside;
}

function edgeDistanceSq(p, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return (p.x - a.x - dx * t) ** 2 + (p.z - a.z - dz * t) ** 2;
}
export function coastDistance(island, p) {
  let sq = Infinity;
  for (const { a, b } of island.edges) sq = Math.min(sq, edgeDistanceSq(p, a, b));
  return Math.sqrt(sq);
}

function side(a, b, c) {
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
}

function crossesCoast(island, a, b, pad) {
  const minX = Math.min(a.x, b.x) - pad, maxX = Math.max(a.x, b.x) + pad;
  const minZ = Math.min(a.z, b.z) - pad, maxZ = Math.max(a.z, b.z) + pad;
  if (minX > island.maxX || maxX < island.minX || minZ > island.maxZ || maxZ < island.minZ) return false;
  for (const edge of island.edges) {
    if (edge.maxX < minX || edge.minX > maxX || edge.maxZ < minZ || edge.minZ > maxZ) continue;
    const { a: c, b: d } = edge;
    const abC = side(a, b, c), abD = side(a, b, d);
    if (abC * abD <= 0 && side(c, d, a) * side(c, d, b) <= 0) {
      if (Math.max(a.x, b.x) >= edge.minX && Math.min(a.x, b.x) <= edge.maxX &&
          Math.max(a.z, b.z) >= edge.minZ && Math.min(a.z, b.z) <= edge.maxZ) return true;
    }
    const gap = pad * pad;
    if (pad > 0 && (edgeDistanceSq(a, c, d) < gap || edgeDistanceSq(b, c, d) < gap ||
        edgeDistanceSq(c, a, b) < gap || edgeDistanceSq(d, a, b) < gap)) return true;
  }
  return false;
}

export function worldWaterClear(islands, a, b, pad = 4) {
  return !islands.some((island) =>
    worldContains(island, a.x, a.z) || worldContains(island, b.x, b.z) ||
    crossesCoast(island, a, b, pad));
}

export function worldLandClear(island, a, b) {
  return worldContains(island, a.x, a.z) && worldContains(island, b.x, b.z) &&
    !crossesCoast(island, a, b, 0);
}

function normal(edge) {
  const dx = edge.b.x - edge.a.x, dz = edge.b.z - edge.a.z;
  const length = Math.hypot(dx, dz) || 1;
  return { x: dz / length, z: -dx / length };
}
function moved(p, n, d) { return { x: p.x + n.x * d, z: p.z + n.z * d }; }

export function worldWaterWaypoints(islands) {
  return islands.flatMap((island) => island.edges.flatMap((e, i) => {
    if (i % 4) return [];
    const p = moved(e.a, normal(e), 15);
    return worldWaterClear(islands, p, p, 8) ? [p] : [];
  }));
}

// 船端在岸外且可航行，陸端在同一地塊並能容納卸載編隊。
export function worldBerth(islands, island, anchor, available = null) {
  if (!island) return null;
  const edges = island.edges.map((edge) => [edgeDistanceSq(anchor, edge.a, edge.b), edge])
    .sort((a, b) => a[0] - b[0]);
  // 城市碼頭可以在同一段海岸上錯開；其他用途維持既有的中點泊位。
  for (const offset of available ? [0.5, 0.25, 0.75, 0.12, 0.88] : [0.5]) {
    for (const [, edge] of edges) {
      const at = { x: edge.a.x + (edge.b.x - edge.a.x) * offset,
        z: edge.a.z + (edge.b.z - edge.a.z) * offset };
      const n = normal(edge);
      for (const depth of [14, 20, 28]) {
        const inland = moved(at, n, -depth);
        if (![-6, 0, 6].every((dx) => [-6, 0, 6].every((dz) =>
          worldContains(island, inland.x + dx, inland.z + dz)))) continue;
        const afloat = moved(at, n, 15);
        const berth = { ...afloat, inland, shoreZ: at.z };
        if ((!available || available(berth)) && worldWaterClear(islands, afloat, afloat, 8)) return berth;
      }
    }
  }
  return null;
}

const RED = "赤岩聯邦", BLUE = "蒼海共和國", NORTH = "北境同盟", GOLD = "金原公國";
const islandNations = { west: RED, south: BLUE, near: GOLD, nearSmall: RED, north: NORTH,
  northSmall: BLUE, bay: BLUE, baySmall: BLUE, east: GOLD, eastSmall: BLUE };

export function placeWorldCities(roster, islands) {
  const sites = new Map();
  for (const island of islands) {
    const ranked = [...island.locations].sort((a, b) => a.x - b.x);
    ranked.forEach((site, index) => {
      const nation = island.id === "main" ? (index < 18 ? NORTH : GOLD) : islandNations[island.id];
      if (!sites.has(nation)) sites.set(nation, []);
      sites.get(nation).push({ ...site, _island: island });
    });
  }
  // 保留原城市 ID，並讓玩家基地附近的既有四座教學城仍按難度排序。
  const starter = sites.get(RED);
  starter.sort((a, b) => (a._island.id !== "west") - (b._island.id !== "west") ||
    Math.hypot(a.x - WORLD_BASE.x, a.z - WORLD_BASE.z) - Math.hypot(b.x - WORLD_BASE.x, b.z - WORLD_BASE.z));
  const take = (city, index) => {
    const options = sites.get(city.nation);
    const choice = index < 4 ? 0 : options.findIndex((p) => p.port === /[港灣]/.test(city.name));
    return options.splice(choice < 0 ? 0 : choice, 1)[0];
  };
  return roster.map((city, index) => ({ ...city, ...take(city, index) }));
}

// 海灣和半島以地面網格繞行；不得因為目標在同一大陸就跨過海水。
const LAND_STEP = 32;
const LAND_DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
function landDistance(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
const groundGridTerrain = new WeakMap();
function fixedGroundGrid(island, gridStep) {
  if (gridStep !== 12 && gridStep !== LAND_STEP) return null;
  let grids = groundGridTerrain.get(island);
  if (!grids || grids.edges !== island.edges || grids.rows !== island.edgeRows) {
    grids = {edges:island.edges, rows:island.edgeRows, byStep:new Map()};
    groundGridTerrain.set(island, grids);
  }
  let points = grids.byStep.get(gridStep);
  if (!points) grids.byStep.set(gridStep, points = new Map());
  return points;
}


export function worldGroundRoute(island, from, to, mayTraverse = null, gridStep = LAND_STEP) {
  const clear = (a, b) => (!mayTraverse || mayTraverse(a, b)) && worldLandClear(island, a, b);
  if (clear(from, to)) return [to];
  if (!worldContains(island, from.x, from.z) || !worldContains(island, to.x, to.z)) return [];
  const nodes = new Map();
  const terrain = fixedGroundGrid(island, gridStep);
  const get = (ix, iz) => {
    const key = ix + ":" + iz;
    if (!nodes.has(key)) {
      const x = ix * gridStep, z = iz * gridStep;
      let cell = terrain?.get(key);
      if (!cell) {
        cell = {land:worldContains(island, x, z), known:0, clear:0};
        if (terrain) {
          if (terrain.size >= 8192) terrain.clear();
          terrain.set(key, cell);
        }
      }
      nodes.set(key, cell.land ? { x, z, ix, iz, g: Infinity, done: false, cell } : null);
    }
    return nodes.get(key);
  };
  const nearest = (p, departure) => {
    const ix = Math.round(p.x / gridStep), iz = Math.round(p.z / gridStep);
    const list = [];
    for (let x = ix - 2; x <= ix + 2; x++) for (let z = iz - 2; z <= iz + 2; z++) {
      const candidate = get(x, z);
      if (candidate && (departure ? clear(p, candidate) : clear(candidate, p))) list.push(candidate);
    }
    return list.sort((a, b) => landDistance(p, a) - landDistance(p, b)).slice(0, 5);
  };
  const start = nearest(from, true), goals = new Set(nearest(to, false));
  if (!start.length || !goals.size) return [];
  let open = [];
  for (const startNode of start) {
    startNode.g = landDistance(from, startNode);
    startNode.f = startNode.g + landDistance(startNode, to);
    open.push(startNode);
  }
  for (let count = 0; count < 2400 && open.length; count++) {
    let best = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[best].f) best = i;
    const [current] = open.splice(best, 1);
    current.done = true;
    if (goals.has(current)) {
      const reverse = [to];
      for (let a = current; a; a = a.via) reverse.push(a);
      const path = reverse.reverse(), clean = [];
      let anchor = from;
      for (let i = 0; i < path.length;) {
        let j = path.length - 1;
        while (j > i && !clear(anchor, path[j])) j--;
        anchor = path[j];
        clean.push({ x: anchor.x, z: anchor.z });
        i = j + 1;
      }
      return clean;
    }
    for (let edge = 0; edge < LAND_DIRECTIONS.length; edge++) {
      const [dx, dz] = LAND_DIRECTIONS[edge];
      const next = get(current.ix + dx, current.iz + dz);
      const g = next ? current.g + landDistance(current, next) : Infinity;
      if (!next || next.done || g >= next.g || (mayTraverse && !mayTraverse(current, next))) continue;
      // 只重用固定海岸。城市、據點、目的地與部隊通行條件每次重新驗證。
      const bit = 1 << edge;
      const cell = current.cell;
      if (!(cell.known & bit)) {
        cell.known |= bit;
        if (!crossesCoast(island, current, next, 0)) cell.clear |= bit;
      }
      if (!(cell.clear & bit)) continue;
      if (!Number.isFinite(next.g)) open.push(next);
      next.via = current;
      next.g = g;
      next.f = g + landDistance(next, to);
    }
  }
  return [];
}
