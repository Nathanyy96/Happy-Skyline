import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const { createStore } = require("./save-service.cjs");
const { createServer } = require("./server.cjs");
const store = createStore(":memory:");
const server = createServer({ store });
let browser;
try {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const response = await page.goto(
    `http://127.0.0.1:${server.address().port}/war-clash/?selftest`,
    { waitUntil: "domcontentloaded", timeout: 90_000 },
  );
  assert.equal(response?.status(), 200);
  const report = page.locator("#testresults[data-result]");
  try {
    await report.waitFor({ timeout: 270_000 });
  } catch (error) {
    throw new Error(`Browser suite produced no result. Page errors: ${errors.join("; ")}`, { cause: error });
  }
  const output = await report.innerText();
  console.log(output);
  assert.match(output, /PASS 港口只能占用預定泊位一次/);
  assert.equal(await report.getAttribute("data-result"), "passed");
  assert.deepEqual(errors, []);
  const display = await page.context().newCDPSession(page);
  await display.send("Emulation.setDeviceMetricsOverride", {
    width: 640,
    height: 720,
    deviceScaleFactor: 2,
    mobile: false,
  });
  const qualityModes = await page.evaluate(async () => {
    let nextFrame;
    const originalRequestFrame = window.requestAnimationFrame;
    window.requestAnimationFrame = (callback) => {
      nextFrame = callback;
      return 1;
    };
    try {
      await new Promise((resolve) => originalRequestFrame(resolve));
      const start = performance.now();
      for (let i = 1; i <= 5; i++) nextFrame(start + i * 1050);
      const control = document.querySelector("#quality");
      const modes = [control.textContent];
      const pauseButton = document.querySelector("#pause");
      pauseButton.click();
      const before = window.warClash.test.saveState().time;
      for (let i = 6; i <= 10; i++) nextFrame(start + i * 1050);
      const simulated = window.warClash.test.saveState().time - before;
      if (simulated < 0.95 || simulated > 1.01) throw Error("Slow frame catch-up escaped its expected bounds");
      modes.push(control.textContent);
      const canvas = document.querySelector("#world canvas");
      if (canvas.width !== innerWidth) throw Error("Low quality must render at CSS pixel width");
      pauseButton.click();
      for (let i = 0; i < 3; i++) {
        control.click();
        modes.push(control.textContent);
        if (i === 1 && canvas.width !== innerWidth * 2)
          throw Error("High quality must restore the 2x backing resolution");
      }
      pauseButton.click();
      for (let i = 11; i <= 15; i++) nextFrame(start + i * 1050);
      if (canvas.width !== Math.floor(innerWidth * 0.75))
        throw Error("Sustained low FPS must trigger reduced rendering resolution");
      pauseButton.click();
      const { renderer } = window.warClash;
      const render = renderer.render;
      let pausedRenders = 0;
      renderer.render = function (...args) {
        pausedRenders++;
        return render.apply(this, args);
      };
      try {
        const idleStart = start + 15 * 1050;
        for (let i = 1; i <= 20; i++) nextFrame(idleStart + i * 16);
        if (pausedRenders < 3 || pausedRenders > 6) throw Error("Paused rendering is not throttled");
        const beforePan = pausedRenders;
        document.querySelector("#homeview").click();
        nextFrame(idleStart + 20 * 16 + 1);
        if (pausedRenders !== beforePan + 1) throw Error("Paused camera movement must redraw immediately");
        pauseButton.click();
        const beforeBackground = window.warClash.getState().time;
        const beforeHiddenRender = pausedRenders;
        Object.defineProperty(document, "hidden", { configurable: true, value: true });
        try {
          document.dispatchEvent(new Event("visibilitychange"));
          nextFrame(performance.now() + 30000);
          if (window.warClash.getState().time !== beforeBackground ||
              pausedRenders !== beforeHiddenRender) throw Error("A hidden battle must stop ticking and rendering");
        } finally {
          delete document.hidden;
          document.dispatchEvent(new Event("visibilitychange"));
          pauseButton.click();
        }
      } finally {
        renderer.render = render;
      }
      return modes;
    } finally {
      window.requestAnimationFrame = originalRequestFrame;
      if (nextFrame) originalRequestFrame(nextFrame);
    }
  });
  assert.deepEqual(qualityModes, [
    "畫質：自動", "畫質：自動（省效能）", "畫質：省效能", "畫質：精細", "畫質：自動（省效能）",
  ]);
  await page.locator("#quality").evaluate((button) => { button.click(); button.click(); });
  await display.send("Emulation.setDeviceMetricsOverride", {
    width: 660,
    height: 720,
    deviceScaleFactor: 1.25,
    mobile: false,
  });
  await page.waitForFunction(() => {
    const canvas = document.querySelector("#world canvas");
    return innerWidth === 660 && canvas.width === 825;
  });
  await display.send("Emulation.setDeviceMetricsOverride", {
    width: 660,
    height: 720,
    deviceScaleFactor: 1.5,
    mobile: false,
  });
  await page.waitForFunction(() => innerWidth === 660 &&
    document.querySelector("#world canvas").width === 990);
  await page.locator("#quality").evaluate((button) => button.click());
  await display.send("Emulation.clearDeviceMetricsOverride");
  await display.detach();
  await page.setViewportSize({ width: 1440, height: 900 });
  await report.evaluate((panel) => { panel.hidden = true; });
  const gallery = page.getByRole("button", { name: "裝備圖鑑" });
  await gallery.click();
  assert.equal(await page.locator(".minimap").isVisible(), false);
  assert.equal(await page.evaluate(() => document.activeElement.id), "modelselect");
  const catalogView = () => page.evaluate(() => window.warClash.test.catalogView());
  const battleViewBefore = await page.evaluate(() => window.warClash.test.cameraView());
  await page.mouse.move(600, 400);
  await page.mouse.down();
  await page.mouse.move(670, 400, { steps: 4 });
  await page.mouse.up();
  assert.equal((await catalogView()).manualRotation, true);
  const angle = (await catalogView()).angle;
  await page.mouse.move(670, 400);
  await page.mouse.down();
  await page.mouse.move(710, 400);
  await page.mouse.up();
  assert.ok((await catalogView()).angle > angle);
  await page.getByRole("button", { name: "放大模型" }).click();
  assert.ok((await catalogView()).magnification > 1);
  await page.mouse.move(710, 400);
  await page.mouse.wheel(0, 120);
  await page.waitForFunction(() => window.warClash.test.catalogView().magnification < 1);
  assert.deepEqual(await page.evaluate(() => window.warClash.test.cameraView()), battleViewBefore);
  await page.getByRole("button", { name: "放大模型" }).click();
  await page.locator("#modelselect").selectOption({ label: "遠征航空母艦" });
  assert.equal((await catalogView()).magnification, 1);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => window.warClash.test.catalogView().aspect === 390 / 844);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForFunction(() => window.warClash.test.catalogView().aspect === 1440 / 900);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".minimap").isVisible(), true);
  assert.equal(await page.evaluate(() => document.activeElement.id), "gallery");
  const buildTouch = await page.context().newCDPSession(page);
  await buildTouch.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    window.warClash.test.clear();
    document.querySelector("#testresults").remove();
  });
  await page.locator("#homeview").click();
  const autoBuild = page.locator("#autobuild");
  if (await autoBuild.innerText() === "自動配置：開") await autoBuild.click();
  await page.locator('#cards [data-item="camp"]').click();
  const readySites = await page.waitForFunction(() => {
    const { base, groundAt, placementIssue, screenAt } = window.warClash.test;
    const canvas = window.warClash.renderer.domElement;
    // 使用遊戲實際建地規則與遊戲畫布；手機版面變動時不拿被操作列遮住的座標當可建地。
    const sites = [];
    for (const radius of [12, 18, 26, 34, 46, 56]) {
      for (let i = 0; i < 16; i++) {
        const angle = i * Math.PI / 8;
        const { x, y } = screenAt(base.x + Math.cos(angle) * radius, base.z + Math.sin(angle) * radius);
        if (![[0,0], [8,0], [-8,0], [0,8], [0,-8]].every(([dx,dy]) =>
          document.elementFromPoint(x + dx, y + dy) === canvas)) continue;
        const land = groundAt(x, y);
        if (land && !placementIssue("camp", land.x, land.z)) sites.push({ x, y });
      }
    }
    return sites.length ? sites : null;
  }, undefined, { timeout: 10000 });
  const buildSites = await readySites.jsonValue();
  await readySites.dispose();
  const confirmBuild = page.getByRole("button", { name: "確認建造" });
  let placementReady = false;
  for (const point of buildSites.slice(0, 8)) {
    await buildTouch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    await buildTouch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    if (await confirmBuild.isVisible() && await confirmBuild.isEnabled()) {
      placementReady = true;
      break;
    }
  }
  assert.ok(placementReady, `觸控可建地塊應顯示可操作的確認建造按鈕：${await page.locator("#dockhint").textContent()}`);
  assert.equal(await page.evaluate(() => window.warClash.buildings.length), 1);
  await confirmBuild.click();
  assert.equal(await page.evaluate(() =>
    window.warClash.buildings.some((building) => building.type === "camp")), true);
  await buildTouch.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await buildTouch.detach();
  await page.getByRole("button", { name: /組建先遣隊/ }).click();
  const baseToggle = page.getByRole("button", { name: "基地 / 存檔" });
  assert.equal(await baseToggle.getAttribute("aria-expanded"), "false");
  await baseToggle.focus();
  await page.keyboard.press("Enter");
  assert.equal(await baseToggle.getAttribute("aria-expanded"), "true");
  const mobileTraining = page.locator("#traininginfo");
  assert.match(await mobileTraining.innerText(), /訓練 4/);
  assert.equal(await mobileTraining.isVisible(), true);
  assert.equal(await page.locator("#unitinfo").isVisible(), false);
  await page.keyboard.press("Space");
  assert.equal(await baseToggle.getAttribute("aria-expanded"), "false");
  assert.equal(await mobileTraining.isVisible(), false);
  await baseToggle.click();
  const helpButton = page.getByRole("button", { name: /玩法指南/ });
  await helpButton.focus();
  await page.keyboard.press("Enter");
  const guide = page.getByRole("dialog", { name: "戰役玩法指南" });
  assert.equal(await guide.isVisible(), true);
  assert.equal(await page.evaluate(() => document.activeElement.id), "closehelp");
  await page.keyboard.press("Shift+Tab");
  assert.equal(await page.evaluate(() => document.activeElement.id), "begin");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.id), "closehelp");
  await page.keyboard.press("Escape");
  assert.equal(await guide.isVisible(), false);
  assert.equal(await page.evaluate(() => document.activeElement.id), "help");
  await baseToggle.click();
  const cityPicker = page.getByRole("combobox", { name: "選擇目標城鎮" });
  await cityPicker.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("#targetname").textContent(), "橡木驛");
  assert.equal(await cityPicker.inputValue(), "1");
  assert.equal(await cityPicker.locator("optgroup").count(), 4);
  assert.equal(await cityPicker.locator("option").count(), 84);
  assert.equal(await cityPicker.locator('option[value="1"]').textContent(), "橡木驛 · 我方佔領");
  assert.match(await page.locator("#targetdesc").textContent(), /無投票權/);
  await page.getByRole("button", { name: "全圖", exact: true }).click();
  await page.getByRole("button", { name: "定位選定城鎮" }).click();
  const focusedCity = await page.evaluate(() => {
    const { cities, test } = window.warClash;
    const { x, z } = cities[1];
    return { view: test.cameraView(), x, z };
  });
  assert.equal(focusedCity.view.x, focusedCity.x);
  assert.equal(focusedCity.view.z, focusedCity.z);
  assert.ok(focusedCity.view.zoom <= 100, "mobile focus zooms in from the overview");
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.locator("#cards").waitFor({ state: "hidden" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#cards").waitFor({ state: "visible" });
  await page.locator("#docktoggle").click();
  assert.equal(await page.locator("#cards").isVisible(), false);
  await page.locator("#viewporttoggle").click();
  assert.equal(await page.locator(".target").isVisible(), false);
  assert.equal(await page.locator(".mission").isVisible(), false);

  const cameraView = () => page.evaluate(() => window.warClash.test.cameraView());
  const beforeDrag = await cameraView();
  await page.mouse.move(195, 422);
  await page.mouse.down();
  await page.mouse.move(210, 430, { steps: 3 });
  await page.mouse.up();
  assert.deepEqual(await cameraView(), beforeDrag);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(240, 450, { steps: 8 });
  await page.mouse.up({ button: "right" });
  const afterDrag = await cameraView();
  assert.notEqual(afterDrag.x, beforeDrag.x);
  assert.equal(afterDrag.yaw, beforeDrag.yaw);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(195, 422, { steps: 8 });
  await page.mouse.up({ button: "middle" });
  assert.notEqual((await cameraView()).yaw, afterDrag.yaw);
  const beforeBlur = await cameraView();
  await page.mouse.down({ button: "right" });
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.mouse.move(250, 425, { steps: 3 });
  await page.mouse.up({ button: "right" });
  assert.deepEqual(await cameraView(), beforeBlur);

  await page.mouse.move(230, 480);
  const groundAtCursor = () => page.evaluate(() => window.warClash.test.groundAt(230, 480));
  const beforeWheel = await groundAtCursor();
  const zoomBeforeWheel = (await cameraView()).zoom;
  await page.mouse.wheel(0, -120);
  await page.waitForFunction((previous) => window.warClash.test.cameraView().zoom < previous, zoomBeforeWheel);
  const afterWheel = await groundAtCursor();
  assert.ok(Math.hypot(beforeWheel.x - afterWheel.x, beforeWheel.z - afterWheel.z) < 0.01);

  const touch = await page.context().newCDPSession(page);
  await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
  const touchEvent = (type, points) => touch.send("Input.dispatchTouchEvent", {
    type,
    touchPoints: points.map(([x, y], id) => ({ x, y, id })),
  });
  for (const viewport of [{ width: 390, height: 844 }, { width: 1024, height: 768 }]) {
    await page.setViewportSize(viewport);
    const x = viewport.width / 2;
    const y = viewport.height / 2;
    const start = await cameraView();
    await touchEvent("touchStart", [[x, y]]);
    await touchEvent("touchMove", [[x + 55, y + 35]]);
    await touchEvent("touchEnd", []);
    const rotated = await cameraView();
    assert.equal(rotated.x, start.x);
    assert.equal(rotated.z, start.z);
    assert.notEqual(rotated.yaw, start.yaw);
    await touchEvent("touchStart", [[x - 25, y], [x + 25, y]]);
    await touchEvent("touchMove", [[x + 15, y + 30], [x + 65, y + 30]]);
    await touchEvent("touchEnd", []);
    const panned = await cameraView();
    assert.notEqual(panned.x, start.x);
    assert.notEqual(panned.z, start.z);
    const midpointGround = () => page.evaluate(
      ([x, y]) => window.warClash.test.groundAt(x, y), [x, y],
    );
    const beforePinch = await midpointGround();
    await touchEvent("touchStart", [[x - 25, y], [x + 25, y]]);
    await touchEvent("touchMove", [[x - 55, y - 15], [x + 55, y + 15]]);
    await touchEvent("touchEnd", []);
    const adjusted = await cameraView();
    assert.ok(adjusted.zoom < panned.zoom);
    assert.equal(adjusted.yaw, panned.yaw);
    const afterPinch = await midpointGround();
    assert.ok(Math.hypot(beforePinch.x - afterPinch.x, beforePinch.z - afterPinch.z) < 0.05);
  }
  await page.getByRole("button", { name: "全圖", exact: true }).click();
  assert.ok((await cameraView()).zoom >= 1550);
  await page.waitForFunction(() => !window.warClash.test.vegetationVisible());
  await page.waitForFunction(() => window.warClash.cities.every((city) => !city.streetDetails.visible));
  const streetDetailTriangles = (visibleOnly) => page.evaluate((active) => {
    let triangles = 0;
    for (const city of window.warClash.cities) {
      if (active && !city.streetDetails.visible) continue;
      city.streetDetails.traverse((object) => {
        if (object.isMesh) {
          triangles += (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3;
        }
      });
    }
    return triangles;
  }, visibleOnly);
  const detailTriangles = await streetDetailTriangles(false);
  assert.ok(detailTriangles > 0, "the expanded cities have street detail meshes");
  assert.equal(await streetDetailTriangles(true), 0, "overview culls street detail on all 84 cities");
  console.log(`PASS 全圖省略 ${detailTriangles.toLocaleString("en-US")} 個城市街道與窗戶三角形`);
  await page.getByRole("button", { name: "返回基地", exact: true }).click();
  await page.waitForFunction(() => window.warClash.cities[0].streetDetails.visible &&
    window.warClash.test.vegetationVisible());
  const nearbyDetailTriangles = await streetDetailTriangles(true);
  assert.ok(nearbyDetailTriangles > 0 && nearbyDetailTriangles < 140_000,
    "details near the camera remain inside the rendering triangle budget");
  await page.getByRole("button", { name: "放大戰場" }).click();
  assert.ok((await cameraView()).zoom < 600);
  await page.getByRole("button", { name: "全圖", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => window.warClash.test.cameraView().zoom >= 3800);
  assert.equal(await page.evaluate(() => window.warClash.test.citiesFitViewport()), true);
  const outerCapital = page.locator("#citylabels").getByRole("button", { name: /^蒼海首都，/ });
  const marker = await page.waitForFunction(() => {
    for (const marker of document.querySelectorAll("#citylabels .city-label")) {
      const box = marker.getBoundingClientRect();
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      if (x > 55 && x < innerWidth - 8 && marker.contains(document.elementFromPoint(x, y))) return { x, y };
    }
    return null;
  });
  const markerPoint = await marker.jsonValue();
  await marker.dispose();
  const mapTouch = await page.context().newCDPSession(page);
  await mapTouch.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
  const initialCity = await page.locator("#targetcity").inputValue();
  const initialYaw = (await cameraView()).yaw;
  await mapTouch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [markerPoint] });
  await mapTouch.send("Input.dispatchTouchEvent", {
    type: "touchMove", touchPoints: [{ x: markerPoint.x - 45, y: markerPoint.y }],
  });
  await mapTouch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  assert.notEqual((await cameraView()).yaw, initialYaw, "dragging from a city marker rotates the view");
  assert.equal(await page.locator("#targetcity").inputValue(), initialCity);
  await mapTouch.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await mapTouch.detach();
  await page.getByRole("button", { name: "全圖", exact: true }).click();
  await outerCapital.click();
  assert.equal((await cameraView()).x, 295);
  assert.equal((await cameraView()).z, 65);
  assert.ok((await cameraView()).zoom <= 100);
  await page.getByRole("button", { name: "全圖", exact: true }).click();
  const mapToggle = page.getByRole("button", { name: "小地圖", exact: true });
  const strategicMap = page.locator("#strategic-map");
  await mapToggle.click();
  assert.equal(await strategicMap.isVisible(), true);
  const watchtideHasLand = await strategicMap.evaluate((canvas) => {
    const { cities, islands, test } = window.warClash;
    const watchtide = cities[18];
    const island = islands.find(({ x, z }) => x === watchtide.x && z === watchtide.z);
    const { minX, maxX, minZ, maxZ } = test.mapBounds;
    const sx = canvas.width / (maxX - minX), sz = canvas.height / (maxZ - minZ);
    const cx = (island.x - minX) * sx, cy = (island.z - minZ) * sz;
    const rx = island.radiusX * sx, ry = island.radiusZ * sz;
    const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    for (let y = Math.ceil(cy - ry); y < cy + ry; y++) {
      for (let x = Math.ceil(cx - rx); x < cx + rx; x++) {
        if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 >= 1) continue;
        const i = (y * canvas.width + x) * 4;
        if (pixels[i] === 130 && pixels[i + 1] === 116 && pixels[i + 2] === 89) return true;
      }
    }
    return false;
  });
  assert.equal(watchtideHasLand, true, "the minimap renders Watchtide terrain around its city marker");
  const beforeMapJump = await cameraView();
  await strategicMap.click({ position: { x: 35, y: 75 } });
  assert.notEqual((await cameraView()).x, beforeMapJump.x);
  await strategicMap.focus();
  const beforeMapKey = await cameraView();
  await page.keyboard.press("ArrowRight");
  assert.equal((await cameraView()).x, beforeMapKey.x + 24);
  const mapCity = await page.evaluate(() => {
    const city = window.warClash.cities[19];
    const { minX, maxX, minZ, maxZ } = window.warClash.test.mapBounds;
    return { x: city.x, z: city.z, mapX: (city.x - minX) / (maxX - minX),
      mapY: (city.z - minZ) / (maxZ - minZ) };
  });
  const mapBounds = await strategicMap.boundingBox();
  await strategicMap.click({ position: {
    x: mapCity.mapX * mapBounds.width,
    y: mapCity.mapY * mapBounds.height,
  } });
  assert.equal((await cameraView()).x, mapCity.x);
  assert.equal((await cameraView()).z, mapCity.z);
  assert.equal(await page.locator("#targetcity").inputValue(), "19");
  await page.waitForFunction((city) => {
    const canvas = document.querySelector("#strategic-map");
    const ctx = canvas.getContext("2d");
    const x = Math.round(city.mapX * canvas.width);
    const y = Math.round(city.mapY * canvas.height);
    // 中心的青色鏡頭標記可能蓋住選取框，沿四邊找仍可辨識的框線。
    const edges = [ctx.getImageData(x - 6, y - 6, 12, 1), ctx.getImageData(x - 6, y + 5, 12, 1),
      ctx.getImageData(x - 6, y - 6, 1, 12), ctx.getImageData(x + 5, y - 6, 1, 12)];
    return edges.filter(({ data }) => data.some((red, i) =>
      i % 4 === 0 && red === 255 && data[i + 1] === 244 && data[i + 2] === 190 && data[i + 3] === 255)).length >= 2;
  }, mapCity);
  await page.keyboard.press("Escape");
  assert.equal(await strategicMap.isVisible(), false);
  assert.equal(await page.evaluate(() => document.activeElement.id), "maptoggle");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".target").isVisible(), true);
  assert.equal(await page.evaluate(() => document.activeElement.id), "viewporttoggle");
  await page.locator("#docktoggle").click();
  assert.equal(await page.locator("#cards").isVisible(), true);
  await page.setViewportSize({ width: 844, height: 390 });
  assert.equal(await page.locator("#cards").isVisible(), true);
  assert.equal(await page.locator("#cards .card .icon").first().isVisible(), false);
  const compactDock = await page.locator("#command-dock").boundingBox();
  assert.ok(compactDock.height < 195, "landscape dock should leave more than half the height free");
  await page.waitForFunction(() => {
    const toast = document.querySelector("#toast").getBoundingClientRect();
    const controls = document.querySelector(".battlefield-controls").getBoundingClientRect();
    return toast.bottom <= controls.top;
  });
  const normalUrl = new URL("/war-clash/", page.url()).href;
  await page.close();
  // 這段既有瀏覽器驗收使用舊戰役固定座標；從舊世界引擎擷取乾淨起始快照，
  // 再依一般網址還原未帶布局欄位的備份。全新世界另由 world-browser-test 驗收。
  const legacyFixture = await browser.newPage();
  await legacyFixture.route("**/simulation-tests.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: "" }));
  await legacyFixture.goto(new URL("?selftest", normalUrl).href, { waitUntil: "domcontentloaded" });
  await legacyFixture.waitForFunction(() => !!window.warClash?.test);
  const legacyState = await legacyFixture.evaluate(() => {
    const game = window.warClash;
    const state = game.test.snapshot();
    state.garrisonRoster = 3;
    state.units = state.units.map((unit, i) => ({ ...unit, guardCity: game.units[i].guardCity }));
    return state;
  });
  await legacyFixture.close();
  const campaignPage = await browser.newPage({ viewport: { width: 1024, height: 768 } });
  await campaignPage.addInitScript((state) => {
    localStorage.setItem("warclash-auto-muster", "0");
    if (!localStorage.getItem("warclash-save")) localStorage.setItem("warclash-save", JSON.stringify(state));
  }, legacyState);
  campaignPage.on("pageerror", (error) => errors.push(error.message));
  await campaignPage.goto(normalUrl, { waitUntil: "domcontentloaded" });
  await campaignPage.locator("#begin").click();
  assert.equal(await campaignPage.evaluate(() => window.warClash.campaignLayout), "legacy");
  const capitalRoster = await campaignPage.evaluate(() =>
    window.warClash.units.filter((unit) => unit.enemy && unit.guardCity === 17).map((unit) => unit.type));
  assert.ok(capitalRoster.includes("interceptor") && capitalRoster.includes("destroyer"));
  assert.ok(capitalRoster.length >= 5);
  const quality = campaignPage.locator("#quality");
  await quality.click();
  assert.equal(await quality.innerText(), "畫質：省效能");
  assert.equal(await campaignPage.locator("#cards").isVisible(), false);
  await campaignPage.getByRole("button", { name: "展開建設列" }).click();
  const exportCampaign = campaignPage.locator("#exportcampaign");
  if (!await exportCampaign.isVisible()) await campaignPage.locator("#logisticstoggle").click();
  await exportCampaign.click();
  const backupDialog = campaignPage.getByRole("dialog", { name: "戰役備份已準備好" });
  await backupDialog.getByRole("link", { name: "下載目前戰役" }).waitFor();
  await backupDialog.getByRole("button", { name: "關閉", exact: true }).click();
  const recruitButton = campaignPage.locator("#recruit");
  assert.match(await recruitButton.innerText(), /預備役 12.*建營並招募/);
  await recruitButton.click();
  assert.match(await recruitButton.innerText(), /預備役 12.*招募剩/);
  await campaignPage.reload({ waitUntil: "domcontentloaded" });
  await campaignPage.getByRole("button", { name: "展開建設列" }).click();
  assert.match(await recruitButton.innerText(), /預備役 12.*招募剩/);
  await campaignPage.getByRole("button", { name: /預備役 18.*招募 6 人/ })
    .waitFor({ timeout: 90_000 });
  console.log("PASS 重新載入後續完實際招募倒數，預備役從 12 增至 18");
  const raidConsent = campaignPage.getByRole("checkbox", { name: /允許敵方攻擊/ });
  assert.equal(await raidConsent.isChecked(), false);
  await campaignPage.locator("#targetcity").selectOption("1");
  await raidConsent.check();
  const savedView = () => campaignPage.evaluate(() =>
    JSON.parse(localStorage.getItem("warclash-save")).view);
  const beforeReload = await savedView();
  assert.equal(beforeReload.selected, 1);
  assert.equal(beforeReload.x, -115);
  assert.equal(beforeReload.z, 28);
  await campaignPage.locator("#targetcity").selectOption("2");
  await campaignPage.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));
  assert.equal((await savedView()).selected, 2);
  await campaignPage.locator("#targetcity").selectOption("1");
  await campaignPage.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));
  await campaignPage.reload({ waitUntil: "domcontentloaded" });
  assert.equal(await raidConsent.isChecked(), true);
  assert.equal(await campaignPage.locator("#targetcity").inputValue(), "1");
  await campaignPage.getByRole("button", { name: "展開建設列" }).click();
  assert.match(await recruitButton.innerText(), /預備役 18/);
  assert.equal(await quality.innerText(), "畫質：省效能");
  await raidConsent.uncheck();
  assert.deepEqual(await savedView(), beforeReload);
  await campaignPage.reload({ waitUntil: "domcontentloaded" });
  assert.equal(await raidConsent.isChecked(), false);
  await campaignPage.setViewportSize({ width: 640, height: 700 });
  await campaignPage.locator("#cards").waitFor({ state: "visible" });
  await campaignPage.locator("#scout").click();
  const pendingScout = await campaignPage.evaluate(() =>
    JSON.parse(localStorage.getItem("warclash-save")).scoutTimers[0]);
  assert.equal(pendingScout.index, 1);
  await campaignPage.addInitScript(() => {
    if (sessionStorage.getItem("inspect-restored-units") !== "1") return;
    sessionStorage.removeItem("inspect-restored-units");
    const request = window.requestAnimationFrame.bind(window);
    const frames = [];
    window.requestAnimationFrame = (callback) => frames.push(callback);
    window.resumeCampaignFrames = () => {
      window.requestAnimationFrame = request;
      frames.forEach(request);
    };
  });
  await campaignPage.evaluate(() => {
    const g = window.warClash;
    const hq = g.buildings.find((building) => building.type === "hq");
    for (const unit of g.units) {
      if (unit.enemy && unit.guardCity <= 1) unit.dead = true;
    }
    g.cities[0].fort = 0;
    g.cities[0].reserveRoster.length = 0;
    g.cities[0].hp = 10000;
    g.cities[1].fort = 0;
    g.cities[1].reserveRoster.length = 0;
    const truck = g.addUnit("recovery", false, hq.x + 24, hq.z);
    const victim = g.addUnit("heavy", false, truck.x - 2, truck.z + 1);
    Object.assign(victim, { hp: 1, disabled: true, mode: "disabled", beingTowed: true, towing: true });
    truck.tow = victim;
    const supply = g.addUnit("truck", false, hq.x, hq.z);
    Object.assign(supply, { mode: "resupply", reserve: 65, resumeTarget: 0 });
    for (const [target, distance] of [[0, 32], [1, 8]]) {
      const tank = g.addUnit("tank", false, hq.x + distance, hq.z);
      Object.assign(tank, { mode: "attack", target });
    }
    window.dispatchEvent(new Event("beforeunload"));
    sessionStorage.setItem("inspect-restored-units", "1");
  });
  await campaignPage.reload({ waitUntil: "domcontentloaded" });
  assert.equal(await campaignPage.evaluate(() =>
    window.warClash.units.some((unit) => unit.type === "recovery" &&
      unit.tow?.type === "heavy" && unit.tow.towing)), true);
  assert.equal(await campaignPage.evaluate(() =>
    window.warClash.units.some((unit) => unit.type === "truck" &&
      unit.mode === "resupply" && unit.resumeTarget === 0 && unit.reserve >= 65)), true);
  await campaignPage.evaluate(() => window.resumeCampaignFrames());
  await campaignPage.getByRole("button", { name: "情報已掌握", exact: true })
    .waitFor({ timeout: 30000 });
  await campaignPage.waitForFunction(() => {
    const { buildings, units } = window.warClash;
    const hq = buildings.find((building) => building.type === "hq");
    return units.some((unit) => unit.type === "truck" && unit.mode === "idle" &&
      unit.target === 0 && unit.reserve > 65 && unit.x > hq.x + 1);
  }, undefined, { timeout: 90000 });
  await campaignPage.waitForFunction(() =>
    window.warClash.units.some((unit) => unit.type === "heavy" && !unit.disabled));
  assert.equal(await campaignPage.evaluate(() => window.warClash.cities[1].scouted), true);
  await campaignPage.setViewportSize({ width: 390, height: 844 });
  const infantryCount = () => campaignPage.evaluate(() =>
    window.warClash.units.filter((unit) => !unit.enemy && unit.type === "infantry").length);
  const beforeTraining = await infantryCount();
  await campaignPage.getByRole("button", { name: "訓練步兵 $90", exact: true }).click();
  assert.match(await recruitButton.innerText(), /預備役 17/);
  await campaignPage.waitForFunction((before) =>
    window.warClash.units.filter((unit) => !unit.enemy && unit.type === "infantry").length > before,
    beforeTraining, { timeout: 90000 });
  await campaignPage.getByRole("button", { name: "定位新兵", exact: true }).click();
  await campaignPage.locator("#unitpanel").getByText("步兵指揮班", { exact: true }).waitFor();
  await campaignPage.locator("#targetcity").selectOption("0");
  await campaignPage.evaluate(() => {
    const g = window.warClash;
    g.setPaused(true);
    const hq = g.buildings.find((building) => building.type === "hq");
    for (let index = 0; index < 3; index++) g.addUnit("tank", false, hq.x + index, hq.z);
  });
  await campaignPage.getByRole("button", { name: /開戰 · 派遣部隊/ }).click();
  assert.ok(await campaignPage.evaluate(() =>
    window.warClash.units.filter((unit) => !unit.enemy && unit.target === 0 && unit.rally).length >= 3));
  console.log("PASS 手機尺寸可訓練實體步兵，並從開戰按鈕下達集結命令");
  const migrationPage = await browser.newPage();
  await migrationPage.addInitScript(() => {
    window.requestAnimationFrame = () => 0;
    localStorage.setItem("warclash-save", JSON.stringify({
      version: 3, garrisonRoster: 1, money: 4200, time: 0, upgradeLevel: 0, supplyStock: 900,
      cities: Array.from({ length: 20 }, (_, index) => ({
        hp: 180, fort: 80, owned: index === 18, scouted: index === 18, stock: 500,
      })),
      buildings: [{ type: "hq", x: -195, z: 65, hp: 2200 },
        { type: "supply", x: -278, z: -110, hp: 250 }],
      units: [{ type: "tank", enemy: false, x: -282, z: -106, hp: 170, ammo: 20,
        mode: "guard", guardCity: 18, target: null }],
      view: { x: -282, z: -110, yaw: 0, zoom: 100, selected: 18 },
    }));
  });
  await migrationPage.goto(normalUrl, { waitUntil: "domcontentloaded" });
  assert.equal(await migrationPage.evaluate(() => {
    const { buildings, cities, units } = window.warClash;
    const city = cities[18];
    return cities.length === 84 && city.owned &&
      buildings.some((building) => building.type === "supply" && building.x === city.x + 4 && building.z === city.z) &&
      units.some((unit) => !unit.enemy && unit.guardCity === 18 && unit.x === city.x && unit.z === city.z + 4);
  }), true);
  console.log("PASS 舊存檔保留望潮堡佔領狀態，原有駐軍與設施隨島移動");
  await migrationPage.close();
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  if (server.listening) await new Promise((resolve) => server.close(resolve));
  store.db.close();
}
