import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

const server = createStaticServer();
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
  for (const world of [true, false]) {
    for (const mobile of [false, true]) {
      const page = await browser.newPage({
        viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
        hasTouch: mobile, isMobile: mobile,
      });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.route("**/simulation-tests.js", (route) => route.fulfill({ body: "", contentType: "text/javascript" }));
      await page.goto(`http://127.0.0.1:${server.address().port}/?selftest${world ? "&world" : ""}`, {
        waitUntil: "domcontentloaded", timeout: 90000,
      });
      await page.waitForFunction(() => !!window.warClash?.test);
      const map = page.locator("#strategic-map");
      const toggle = page.getByRole("button", { name: "小地圖", exact: true });
      await map.waitFor({ state: "visible" });
      await toggle.waitFor({ state: "visible" });
      assert.equal(await toggle.getAttribute("aria-expanded"), "true");
      const act = (loc, position) => mobile ? loc.tap({ position }) : loc.click({ position });
      const getView = () => page.evaluate(() => window.warClash.test.cameraView());
      const markerTest = async () => page.waitForFunction(() => {
        const { test } = window.warClash;
        const { x, z } = test.cameraView();
        const { minX, maxX, minZ, maxZ } = test.mapBounds;
        const canvas = document.querySelector("#strategic-map");
        const px = Math.floor(Math.max(6, Math.min(canvas.width - 6, (x - minX) * canvas.width / (maxX - minX))));
        const py = Math.floor(Math.max(6, Math.min(canvas.height - 6, (z - minZ) * canvas.height / (maxZ - minZ))));
        const [r, g, b, a] = canvas.getContext("2d").getImageData(px, py, 1, 1).data;
        return r === 98 && g === 238 && b === 255 && a === 255;
      });
      await markerTest();
      const box = await map.boundingBox();
      assert.ok(box.x >= 0 && box.y >= 0);
      const viewport = page.viewportSize();
      assert.ok(box.x + box.width <= viewport.width && box.y + box.height <= viewport.height);
      const before = await getView();
      await act(map, { x: Math.round(box.width * 0.85), y: Math.round(box.height * 0.28) });
      const after = await getView();
      assert.ok(Math.hypot(after.x - before.x, after.z - before.z) > 50, "點選小地圖要能移動視角");
      await markerTest();
      const isolatedCity = await page.evaluate(() => {
        const { cities, test } = window.warClash;
        const canvas = document.querySelector("#strategic-map");
        const bounds = canvas.getBoundingClientRect();
        const { minX, maxX, minZ, maxZ } = test.mapBounds;
        const screen = cities.map(({ x,z },index)=>({
          x:(x-minX)*bounds.width/(maxX-minX), y:(z-minZ)*bounds.height/(maxZ-minZ), index,
        }));
        return screen.find((p) => p.x>9 && p.x<bounds.width-9 && p.y>9 && p.y<bounds.height-19 &&
          screen.every((q) => q===p || Math.hypot(q.x-p.x,q.y-p.y)>7));
      });
      assert.ok(isolatedCity);
      await act(map, { x: Math.round(isolatedCity.x), y: Math.round(isolatedCity.y) });
      assert.equal(await page.locator("#targetcity").inputValue(), String(isolatedCity.index));
      if (!mobile) {
        await map.focus();
        const viewed = await getView();
        await page.keyboard.press("ArrowRight");
        assert.equal((await getView()).x, viewed.x + 24);
        await page.keyboard.press("Escape");
      } else {
        await act(toggle);
      }
      await map.waitFor({ state: "hidden" });
      assert.equal(await toggle.getAttribute("aria-expanded"), "false");
      await act(toggle);
      await map.waitFor({ state: "visible" });
      await markerTest();
      assert.deepEqual(errors, []);
      console.log(`PASS ${world ? "新世界" : "經典群島"} / ${mobile ? "手機觸控" : "桌面滑鼠鍵盤"}：小地圖預設可見、位置標記隨視角更新、可定位城市與收合`);
      await page.close();
    }
  }
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
