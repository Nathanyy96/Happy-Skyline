// 底部卡片維持同一個捲動容器，保留既有點擊、觸控及滾輪操作。
function installCardRail(strip, tabs) {
  if (!strip || !tabs || typeof MutationObserver === "undefined") return;
  const frame = document.createElement("div");
  frame.className = "card-rail";
  const shift = (direction) => {
    const first = strip.firstElementChild;
    const step = first ? first.getBoundingClientRect().width + 8 : 132;
    const page = Math.max(step, Math.floor((strip.clientWidth - 32) / step) * step);
    strip.scrollBy({ left: direction * page, behavior: "instant" });
    sync();
  };
  const button = (direction, label, glyph) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "card-rail-arrow";
    b.setAttribute("aria-controls", strip.id);
    b.setAttribute("aria-label", label);
    b.title = label;
    b.textContent = glyph;
    b.onclick = () => { if (b.getAttribute("aria-disabled") !== "true") shift(direction); };
    return b;
  };
  const prior = button(-1, "向左捲動指揮選單", "‹");
  const next = button(1, "向右捲動指揮選單", "›");
  strip.before(frame);
  frame.append(prior, strip, next);
  strip.tabIndex = 0;
  strip.setAttribute("role", "region");
  strip.setAttribute("aria-label", "指揮選單卡片：使用左右方向鍵捲動");

  const positions = new Map();
  let activeTab = tabs.querySelector(".active")?.dataset.tab || "";
  let drag = null;
  let suppressClickUntil = 0;
  function sync() {
    const visible = frame.clientWidth > 0 && strip.scrollWidth > frame.clientWidth + 2;
    frame.classList.toggle("has-overflow", visible);
    const maximum = strip.scrollWidth - strip.clientWidth;
    const atStart = !visible || strip.scrollLeft < 2;
    const atEnd = !visible || strip.scrollLeft >= maximum - 2;
    // 不禁用原生按鈕，以免滾到最前／最後一頁時丟失鍵盤焦點。
    prior.setAttribute("aria-disabled", String(atStart));
    next.setAttribute("aria-disabled", String(atEnd));
  }
  function refresh() {
    const tab = tabs.querySelector(".active")?.dataset.tab || "";
    if (tab !== activeTab) {
      activeTab = tab;
      strip.scrollLeft = positions.get(tab) ?? 0;
    }
    sync();
  }
  const updates = new MutationObserver(refresh);
  updates.observe(strip, { childList: true });
  updates.observe(tabs, { attributes: true, attributeFilter: ["class"], subtree: true });
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(sync).observe(frame);
  strip.addEventListener("scroll", () => {
    if ((tabs.querySelector(".active")?.dataset.tab || "") === activeTab) {
      positions.set(activeTab, strip.scrollLeft);
    }
    sync();
  }, { passive: true });
  strip.addEventListener("keydown", (event) => {
    if (event.key === "Tab") { event.stopPropagation(); return; }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const direction = event.key === "ArrowLeft" ? -1 : 1;
      const cards = Array.from(strip.querySelectorAll("button:not(:disabled)"));
      const at = cards.indexOf(event.target);
      if (at >= 0 && cards[at + direction]) cards[at + direction].focus();
      else shift(direction);
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      strip.scrollLeft = event.key === "Home" ? 0 : strip.scrollWidth;
      sync();
    }
  });
  strip.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse" || event.button !== 0 || strip.scrollWidth <= strip.clientWidth) return;
    if (event.target === strip && event.clientY >= strip.getBoundingClientRect().top + strip.clientHeight) return;
    suppressClickUntil = 0;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: strip.scrollLeft, moved: false };
  });
  strip.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    if (!(event.buttons & 1)) { finishDrag(event); return; }
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved) {
      if (Math.abs(dx) < 8 || Math.abs(dx) <= Math.abs(dy)) return;
      drag.moved = true;
      strip.setPointerCapture(event.pointerId);
      strip.classList.add("is-card-dragging");
    }
    strip.scrollLeft = drag.left - dx;
    event.preventDefault();
  });
  function finishDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    if (drag.moved) suppressClickUntil = performance.now() + 250;
    drag = null;
    strip.classList.remove("is-card-dragging");
  }
  window.addEventListener("pointerup", finishDrag);
  window.addEventListener("pointercancel", finishDrag);
  strip.addEventListener("lostpointercapture", finishDrag);
  strip.addEventListener("click", (event) => {
    if (event.detail && suppressClickUntil > performance.now()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      suppressClickUntil = 0;
    }
  }, true);
  sync();
}

export function installNavigation({
  THREE,
  scene,
  renderer,
  camera,
  units,
  cities,
  islands,
  base,
  salvageDrops = [],
  activePipelines = [],
  activePontoons = [],
  specs,
  createMilitaryModel,
  getView,
  getSelectedCity,
  focusCity,
  getGroundFootprint,
  overviewZoom,
  mapBounds,
  maxCameraZoom,
  setView,
  pause,
  notify,
}) {
  const $ = (s) => document.querySelector(s);
  installCardRail($("#cards"), $(".dock nav"));
  const nav = document.createElement("div");
  nav.className = "worldnav";
  nav.innerHTML =
    '<button id="homeview">返回基地</button><button id="overview">全圖</button><button id="zoomin" aria-label="放大戰場">+</button><button id="zoomout" aria-label="縮小戰場">−</button><button id="maptoggle" aria-controls="strategic-map" aria-expanded="true">小地圖</button><button id="gallery">裝備圖鑑</button><a href="/">返回大廳</a>';
  $(".map-label").after(nav);
  const map = document.createElement("canvas");
  map.width = 300;
  map.height = 200;
  map.className = "minimap";
  map.id = "strategic-map";
  map.tabIndex = 0;
  map.setAttribute("aria-label", "戰略小地圖：青色小點是港口，淺色圓圈是目前視角。點選城市定位，或使用方向鍵移動鏡頭");
  map.title = "青色小點是港口；點選小地圖可移動鏡頭";
  const app = $("#app");
  app.append(map);
  const ctx = map.getContext("2d");
  const mapToggle = $("#maptoggle");
  const isBattlefieldOnly = () => app.classList.contains("battlefield-only");
  const isMapOpen = () => isBattlefieldOnly()
    ? map.classList.contains("map-open") : !map.classList.contains("map-closed");
  const syncMapToggle = () => mapToggle.setAttribute("aria-expanded", String(isMapOpen()));
  function setMapOpen(opened) {
    map.classList.toggle(isBattlefieldOnly() ? "map-open" : "map-closed", isBattlefieldOnly() ? opened : !opened);
    syncMapToggle();
    if (opened) {
      redraw();
      map.focus();
    } else {
      mapToggle.focus();
    }
  }
  mapToggle.onclick = () => setMapOpen(!isMapOpen());
  if (typeof MutationObserver !== "undefined") {
    const observer = new MutationObserver(syncMapToggle);
    observer.observe(app, { attributes: true, attributeFilter: ["class"] });
  }
  const { minX, maxX, minZ, maxZ } = mapBounds;
  const mapWidth = maxX - minX, mapDepth = maxZ - minZ;
  const point = (x, z) => [((x - minX) / mapWidth) * map.width, ((z - minZ) / mapDepth) * map.height];
  const terrainCache = document.createElement("canvas");
  terrainCache.width = map.width;
  terrainCache.height = map.height;
  const terrainCtx = terrainCache.getContext("2d");
  const grad = terrainCtx.createLinearGradient(0, 0, map.width, map.height);
  grad.addColorStop(0, "#16313c");
  grad.addColorStop(0.5, "#1d3f4d");
  grad.addColorStop(1, "#142c36");
  terrainCtx.fillStyle = grad;
  terrainCtx.fillRect(0, 0, map.width, map.height);
  terrainCtx.strokeStyle = "rgba(180, 220, 230, 0.08)";
  terrainCtx.lineWidth = 1;
  for (let gx = 30; gx < map.width; gx += 30) {
    terrainCtx.beginPath(); terrainCtx.moveTo(gx, 0); terrainCtx.lineTo(gx, map.height); terrainCtx.stroke();
  }
  for (let gy = 25; gy < map.height; gy += 25) {
    terrainCtx.beginPath(); terrainCtx.moveTo(0, gy); terrainCtx.lineTo(map.width, gy); terrainCtx.stroke();
  }
  function traceIsland(targetCtx, island, cx, cy, rx, rz, pad) {
    const contour = island.contour;
    targetCtx.beginPath();
    if (contour && contour.length > 2) {
      for (let i = 0; i < contour.length; i++) {
        const px = cx + contour[i][0] * (rx + pad);
        const py = cy + contour[i][1] * (rz + pad);
        if (i === 0) targetCtx.moveTo(px, py);
        else targetCtx.lineTo(px, py);
      }
      targetCtx.closePath();
    } else {
      targetCtx.ellipse(cx, cy, rx + pad, rz + pad, 0, 0, Math.PI * 2);
    }
  }
  for (const island of islands) {
    const [x, y] = point(island.x, island.z);
    const rx = island.radiusX * map.width / mapWidth;
    const rz = island.radiusZ * map.height / mapDepth;
    terrainCtx.fillStyle = "rgba(74, 134, 146, 0.38)";
    traceIsland(terrainCtx, island, x, y, rx, rz, 2.2);
    terrainCtx.fill();
    terrainCtx.fillStyle = island.z < -340 ? "#6f8574"
      : island.x < -420 ? "#827459"
      : island.x > 420 ? "#778855"
      : "#627c55";
    traceIsland(terrainCtx, island, x, y, rx, rz, 0);
    terrainCtx.fill();
    if (island.resourceIsland) {
      terrainCtx.fillStyle = "#fbbf24";
      terrainCtx.beginPath();
      terrainCtx.moveTo(x, y - 3.5);
      terrainCtx.lineTo(x + 3.5, y);
      terrainCtx.lineTo(x, y + 3.5);
      terrainCtx.lineTo(x - 3.5, y);
      terrainCtx.closePath();
      terrainCtx.fill();
    }
  }
  function redraw() {
    ctx.drawImage(terrainCache, 0, 0);
    // Draw cross-island undersea pipelines
    if (activePipelines.length) {
      ctx.save();
      ctx.setLineDash([3, 2]);
      ctx.lineWidth = 1.25;
      for (const p of activePipelines) {
        const [x1, y1] = point(p.x1, p.z1);
        const [x2, y2] = point(p.x2, p.z2);
        ctx.strokeStyle = p.sabotaged ? "#ef4444" : "#38bdf8";
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      ctx.restore();
    }
    // Draw cross-island tactical pontoon bridges
    if (activePontoons.length) {
      ctx.save();
      ctx.lineWidth = 2.0;
      for (const b of activePontoons) {
        const [x1, y1] = point(b.x1, b.z1);
        const [x2, y2] = point(b.x2, b.z2);
        ctx.strokeStyle = b.sabotaged ? "#ef4444" : "#facc15";
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      ctx.restore();
    }
    // Dynamic small-island controller / inhabitant badges
    for (const island of islands) {
      if (!island.resourceIsland) continue;
      const [ix, iy] = point(island.x, island.z);
      ctx.fillStyle = island.controller === "player" ? "#a3e635"
        : island.controller === "ally" ? "#60a5fa"
        : island.controller === "pirate" ? "#ef4444"
        : island.inhabitant === "indigenous" ? "#2dd4bf" : "#fbbf24";
      ctx.beginPath();
      ctx.moveTo(ix, iy - 4);
      ctx.lineTo(ix + 4, iy);
      ctx.lineTo(ix, iy + 4);
      ctx.lineTo(ix - 4, iy);
      ctx.closePath();
      ctx.fill();
    }
    // Battlefield salvage drop gold markers
    for (const drop of salvageDrops) {
      const [dx, dy] = point(drop.x, drop.z);
      ctx.fillStyle = "#fde047";
      ctx.fillRect(dx - 1.5, dy - 1.5, 3, 3);
    }
    for (const c of cities) {
      const [x, y] = point(c.x, c.z);
      ctx.fillStyle = c.raidTarget ? "#ff8971" : c.autonomous ? "#8ef0d1" : c.owned ? "#d9ee91" : c.scouted ? "#dba280" : "#99a99d";
      ctx.fillRect(x - 2, y - 2, 4, 4);
      if (c.owned && (c.fortressTier ?? 1) >= 2) {
        ctx.strokeStyle = c.fortressTier === 3 ? "#38bdf8" : "#fde047";
        ctx.strokeRect(x - 4, y - 4, 8, 8);
      } else if (c.owned && c.outpost) {
        ctx.strokeStyle = "#fde047";
        ctx.strokeRect(x - 3.5, y - 3.5, 7, 7);
      } else if (!c.owned && c.dynastyName) {
        ctx.strokeStyle = "#c084fc";
        ctx.strokeRect(x - 4, y - 4, 8, 8);
      } else if (!c.owned && c.isRelocatedCapital) {
        ctx.strokeStyle = "#f97316";
        ctx.strokeRect(x - 3.5, y - 3.5, 7, 7);
      }
      if (c.activeFront) {
        ctx.strokeStyle = "#90d9ff";
        ctx.beginPath();
        ctx.moveTo(x, y - 5);
        ctx.lineTo(x + 5, y);
        ctx.lineTo(x, y + 5);
        ctx.lineTo(x - 5, y);
        ctx.closePath();
        ctx.stroke();
      }
    }
    // 地圖圖例：城市同色方塊以外，小青點表示實際海上泊位。
    ctx.fillStyle = "#66cde7";
    for (const city of cities) {
      if (!city.harborOutpost?.berth) continue;
      const [px, py] = point(city.harborOutpost.berth.x, city.harborOutpost.berth.z);
      ctx.fillRect(px - 1, py - 1, 2, 2);
    }
    const selectedPort = cities[getSelectedCity()]?.harborOutpost?.berth;
    if (selectedPort) {
      const [px, py] = point(selectedPort.x, selectedPort.z);
      ctx.strokeStyle = "#b2f3ff";
      ctx.strokeRect(px - 3, py - 3, 6, 6);
    }
    for (const u of units) {
      if (!(u.tacticalVisible ?? u.mesh.visible)) continue;
      const [x, y] = point(u.x, u.z);
      ctx.fillStyle = u.enemy ? "#df997b" : "#d9ee91";
      ctx.fillRect(x, y, 2, 2);
    }
    const [bx, by] = point(base.x, base.z);
    ctx.strokeStyle = "#f1efcf";
    ctx.strokeRect(bx - 4, by - 4, 8, 8);
    const footprint = getGroundFootprint();
    if (footprint) {
      ctx.strokeStyle = "#ffffffaa";
      ctx.beginPath();
      ctx.moveTo(...point(footprint[0].x, footprint[0].z));
      for (const vertex of footprint.slice(1)) ctx.lineTo(...point(vertex.x, vertex.z));
      ctx.closePath();
      ctx.stroke();
    }
    const selected = cities[getSelectedCity()];
    const [sx, sy] = point(selected.x, selected.z);
    ctx.strokeStyle = "#fff4be";
    ctx.strokeRect(Math.round(sx) - 5.5, Math.round(sy) - 5.5, 11, 11);
    // 白框表示視野，青點持續標示鏡頭焦點；即使全圖拉遠也不會失去位置。
    const view = getView();
    const [vx, vy] = point(view.x, view.z).map((p, i) =>
      Math.min((i === 0 ? map.width : map.height) - 6, Math.max(6, p)));
    ctx.fillStyle = "#62eeff";
    ctx.strokeStyle = "#102027";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(vx, vy, 4.5, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.font = "bold 16px sans-serif";
    ctx.strokeStyle = "#102027";
    ctx.lineWidth = 3;
    ctx.strokeText?.("北 ↑", 8, 19);
    ctx.fillStyle = "#e0e7d3";
    ctx.fillText("北 ↑", 8, 19);
    ctx.lineWidth = 1;
    ctx.font = "bold 15px sans-serif";
    ctx.fillStyle = "#102027e8";
    ctx.fillRect(map.width - 105, map.height - 24, 105, 24);
    ctx.fillStyle = "#62eeff";
    ctx.fillText("● 目前視角", map.width - 95, map.height - 7);
  }
  let last = 0;
  map.onclick = (e) => {
    const r = map.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    let nearest = -1;
    let distance = 11;
    for (const [index, city] of cities.entries()) {
      const [cx, cy] = point(city.x, city.z);
      const gap = Math.hypot(cx * r.width / map.width - x, cy * r.height / map.height - y);
      if (gap < distance) {
        nearest = index;
        distance = gap;
      }
    }
    if (nearest >= 0) focusCity(nearest);
    else setView({ x: x / r.width * mapWidth + minX, z: y / r.height * mapDepth + minZ,
      zoom: Math.min(getView().zoom, innerWidth < 560 ? 210 : 145) });
    redraw();
  };
  const directions = {
    ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
  };
  map.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && isMapOpen()) {
      event.stopPropagation();
      setMapOpen(false);
      return;
    }
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    event.stopPropagation();
    const view = getView();
    setView({
      x: Math.max(minX, Math.min(maxX, view.x + direction[0] * 24)),
      z: Math.max(minZ, Math.min(maxZ, view.z + direction[1] * 24)),
    });
    redraw();
  });
  $("#homeview").onclick = () =>
    setView({ x: base.x + 12, z: base.z, zoom: innerWidth < 560 ? 170 : 100 });
  $("#zoomin").onclick = () =>
    setView({ zoom: Math.max(28, getView().zoom * 0.78) });
  $("#zoomout").onclick = () =>
    setView({ zoom: Math.min(maxCameraZoom(), getView().zoom * 1.25) });
  $("#overview").onclick = () => setView({
    x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, zoom: overviewZoom(), overview: true,
  });
  const gs = new THREE.Scene();
  gs.background = new THREE.Color("#18272c");
  gs.add(new THREE.HemisphereLight("#dceaf0", "#62665a", 2.3));
  const key = new THREE.DirectionalLight("#fff0d7", 3.5);
  key.position.set(-12, 20, 15);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, {
    left: -22,
    right: 22,
    top: 22,
    bottom: -22,
    near: 1,
    far: 65,
  });
  key.shadow.bias = -0.001;
  gs.add(key);
  const fill = new THREE.DirectionalLight("#adcfda", 1.5);
  fill.position.set(15, 7, -12);
  gs.add(fill);
  const platform = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, 0.13, 80),
    new THREE.MeshStandardMaterial({ color: "#465048", roughness: 0.8 }),
  );
  platform.position.y = -0.15;
  platform.receiveShadow = true;
  gs.add(platform);
  const gc = new THREE.PerspectiveCamera(
    36,
    innerWidth / innerHeight,
    0.1,
    500,
  );
  let active = false,
    index = 0,
    faction = 0,
    mesh = null,
    restore = null;
  let angle = 0, magnification = 1, manualRotation = false;
  let modelRadius = 1, modelCenterY = 0;
  const pointers = new Map();
  const types = Object.keys(specs);
  const panel = document.createElement("section");
  panel.className = "catalogpanel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-labelledby", "modelname");
  panel.hidden = true;
  panel.innerHTML =
    '<div><h2 id="modelname"></h2><p id="modelstats"></p><p>拖曳轉動模型，捏合或滾動縮放</p></div><div class="catalogactions"><button id="prevmodel">← 上一型</button><select id="modelselect" aria-label="選擇裝備"></select><button id="nextmodel">下一型 →</button><button id="paint">切換陣營塗裝</button><button id="modelzoomout" aria-label="縮小模型">−</button><button id="modelzoomin" aria-label="放大模型">+</button><button id="closecatalog">返回戰場</button></div>';
  $("#app").append(panel);
  $("#modelselect").innerHTML = types
    .map((t, i) => '<option value="' + i + '">' + specs[t].name + "</option>")
    .join("");
  function setMagnification(value) {
    magnification = THREE.MathUtils.clamp(value, 0.65, 2);
    gc.zoom = magnification;
    gc.updateProjectionMatrix();
  }
  $("#modelzoomin").onclick = () => setMagnification(magnification * 1.2);
  $("#modelzoomout").onclick = () => setMagnification(magnification / 1.2);
  const surface = renderer.domElement;
  surface.addEventListener("pointerdown", (event) => {
    if (!active) return;
    event.stopImmediatePropagation();
    if (event.button !== 0) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    surface.setPointerCapture(event.pointerId);
  }, true);
  surface.addEventListener("pointermove", (event) => {
    if (!active) return;
    event.stopImmediatePropagation();
    const before = pointers.get(event.pointerId);
    if (!before) return;
    const after = { x: event.clientX, y: event.clientY };
    if (pointers.size === 1) {
      manualRotation = true;
      angle += (after.x - before.x) * 0.012;
    } else if (pointers.size === 2) {
      const partner = [...pointers.entries()].find(([id]) => id !== event.pointerId)[1];
      const previousDistance = Math.hypot(before.x - partner.x, before.y - partner.y);
      const currentDistance = Math.hypot(after.x - partner.x, after.y - partner.y);
      if (previousDistance > 0) setMagnification(magnification * currentDistance / previousDistance);
    }
    pointers.set(event.pointerId, after);
  }, true);
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    surface.addEventListener(type, (event) => {
      if (!active) return;
      event.stopImmediatePropagation();
      pointers.delete(event.pointerId);
    }, true);
  }
  surface.addEventListener("wheel", (event) => {
    if (!active) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    setMagnification(magnification * Math.exp(-event.deltaY * 0.002));
  }, { capture: true, passive: false });
  function frameModel() {
    gc.aspect = innerWidth / innerHeight;
    const verticalFov = THREE.MathUtils.degToRad(gc.fov / 2);
    const horizontalFov = Math.atan(Math.tan(verticalFov) * gc.aspect);
    const distance = modelRadius * 1.22 / Math.sin(Math.min(verticalFov, horizontalFov));
    gc.position.set(0.8, 0.5, 0.9).setLength(distance);
    gc.position.y += modelCenterY;
    gc.lookAt(0, modelCenterY, 0);
    gc.updateProjectionMatrix();
  }
  function load() {
    if (mesh) gs.remove(mesh);
    const t = types[index];
    mesh = createMilitaryModel(t, faction);
    gs.add(mesh);
    const b = new THREE.Box3().setFromObject(mesh),
      size = b.getSize(new THREE.Vector3()),
      max = Math.max(size.x, size.y, size.z);
    mesh.position.y -= b.min.y;
    modelCenterY = size.y / 2;
    // Bound every orientation around the platform's vertical axis.
    modelRadius = Math.hypot(
      Math.max(Math.abs(b.min.x), Math.abs(b.max.x)),
      modelCenterY,
      Math.max(Math.abs(b.min.z), Math.abs(b.max.z)),
    );
    setMagnification(1);
    frameModel();
    platform.scale.set(max * 0.85, 1, max * 0.85);
    $("#modelname").textContent = specs[t].name;
    $("#modelstats").textContent =
      index +
      1 +
      " / " +
      types.length +
      " · " +
      ["陸地聯軍", "赤岩聯邦", "蒼海共和國", "金原公國"][faction] +
      " · 耐久 " +
      specs[t].hp +
      " · 彈藥 " +
      specs[t].ammo;
    $("#modelselect").value = index;
  }
  $("#gallery").onclick = () => {
    restore = pause(true);
    active = true;
    manualRotation = false;
    $("#pause").disabled = true;
    document.body.classList.add("gallerymode");
    panel.hidden = false;
    load();
    $("#modelselect").focus();
  };
  function closeCatalog() {
    active = false;
    pointers.clear();
    $("#pause").disabled = false;
    panel.hidden = true;
    document.body.classList.remove("gallerymode");
    pause(restore);
    $("#gallery").focus();
  }
  $("#closecatalog").onclick = closeCatalog;
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeCatalog();
      return;
    }
    if (event.key !== "Tab") return;
    const controls = [...panel.querySelectorAll("button:not([disabled]), select:not([disabled])")];
    const start = controls[0], end = controls.at(-1);
    if (event.shiftKey ? document.activeElement === start : document.activeElement === end) {
      event.preventDefault();
      (event.shiftKey ? end : start)?.focus();
    }
  });
  $("#prevmodel").onclick = () => {
    index = (index + types.length - 1) % types.length;
    load();
  };
  $("#nextmodel").onclick = () => {
    index = (index + 1) % types.length;
    load();
  };
  $("#modelselect").onchange = (e) => {
    index = +e.target.value;
    load();
  };
  $("#paint").onclick = () => {
    faction = (faction + 1) % 4;
    load();
  };
  const style = document.createElement("style");
  style.textContent =
    ".worldnav{position:absolute;left:50%;top:104px;transform:translateX(-50%);display:flex;gap:6px;white-space:nowrap}.worldnav button,.worldnav a{padding:7px 10px;font-size:11px;background:#15292be8;border:1px solid #ffffff28;color:#d8e5cc;text-decoration:none}.minimap{position:absolute;left:32px;bottom:325px;width:225px;height:150px;border:1px solid #c7d4b54d;cursor:crosshair}.catalogpanel{position:absolute;bottom:40px;left:32px;right:32px;padding:22px 26px;background:#112126f5;border-top:1px solid #adc79566;display:flex;align-items:center;justify-content:space-between;gap:20px}.catalogpanel[hidden]{display:none}.catalogpanel h2{margin:0 0 9px;font-size:27px}.catalogpanel p{font-size:12px;color:#bdcfc5;margin:5px 0}.catalogactions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:7px;max-width:500px}.catalogactions button,.catalogactions select{font:inherit;font-size:12px;padding:10px;background:#233a36;border:1px solid #ffffff35;color:#e1ead2}.gallerymode .mission,.gallerymode .target,.gallerymode .dock,.gallerymode #citylabels,.gallerymode .minimap,.gallerymode .worldnav,.gallerymode #toast,.gallerymode #unitpanel{display:none!important}@media(max-width:900px){.worldnav{top:80px}.worldnav button,.worldnav a{padding:6px;font-size:11px}.minimap{width:165px;height:110px;left:18px;bottom:324px}.catalogpanel{left:15px;right:15px;padding:18px;flex-direction:column;align-items:flex-start}.catalogactions{justify-content:flex-start}}@media(max-width:560px){.worldnav{top:76px;left:10px;right:10px;transform:none;justify-content:space-between;gap:3px}.worldnav button,.worldnav a{padding:5px 4px;font-size:11px}.map-label{display:none}.mission{top:122px!important}.target{top:122px!important}.minimap{display:none}.catalogpanel{bottom:40px;gap:10px}.catalogpanel h2{font-size:22px}.catalogpanel p{font-size:11px}.catalogactions button,.catalogactions select{padding:8px;font-size:11px}}";
  document.head.append(style);
  return {
    render(now) {
      if (now - last > 350) {
        if (!active && map.getClientRects().length) redraw();
        last = now;
      }
      if (!active) return false;
      if (gc.aspect !== innerWidth / innerHeight) frameModel();
      if (!manualRotation) angle = now * 0.00016;
      mesh.rotation.y = angle;
      mesh.children.forEach((o) => {
        if (o.userData.rotor) o.rotation.y = now * 0.025;
      });
      renderer.render(gs, gc);
      return true;
    },
    isActive: () => active,
    catalogView: () => ({ angle, magnification, manualRotation, aspect: gc.aspect }),
  };
}
