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
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const [name, query, layout] of [["新世界", "?selftest&world", "continents-v1"], ["舊地圖", "?selftest", "legacy"]]) {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/simulation-tests.js", (route) =>
      route.fulfill({ contentType: "text/javascript", body: "" }));
    await page.goto(base + "/" + query, { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.waitForFunction(() => !!window.warClash?.test);
    const read = () => page.evaluate(() => {
      const g = window.warClash;
      const all = g.cities.map((city) => {
        const { id, berth, post } = city.harborOutpost;
        const navigable = Array.from({ length: 10 }, (_, i) => i * Math.PI / 5).every((a) =>
          !g.test.landAt(berth.x + 4 * Math.cos(a), berth.z + 4 * Math.sin(a)));
        return { id, x: berth.x, z: berth.z, lx: post.x, lz: post.z,
          navigable: !g.test.landAt(berth.x, berth.z) && navigable,
          landed: g.test.landAt(post.x, post.z) && post.x > city._island.minX &&
            post.x < city._island.maxX && post.z > city._island.minZ && post.z < city._island.maxZ,
          integrated: berth === city.landingPosition && berth === city.navalPosition };
      });
      const markers = [];
      g.scene.traverse((obj) => {
        if (obj.name.startsWith("城市港口據點：")) markers.push([obj.isInstancedMesh, obj.count, obj.visible]);
      });
      return { layout: g.campaignLayout, all, markers };
    });
    const first = await read();
    assert.equal(first.layout, layout);
    assert.equal(first.all.length, 84);
    assert.deepEqual(first.all.map(v => v.id), Array.from({ length: 84 }, (_, i) => i));
    assert.ok(first.all.every(v => v.navigable && v.landed && v.integrated));
    assert.equal(new Set(first.all.map(v => `${v.x},${v.z}`)).size, 84);
    assert.equal(new Set(first.all.map(v => `${v.lx},${v.lz}`)).size, 84);
    assert.deepEqual(first.markers, Array.from({ length: 3 }, () => [true, 84, true]));
    if (layout === "continents-v1") {
      await page.setViewportSize({width:390,height:844});
      for (const index of [0, 25, 74]) {
        const city = await page.evaluate((i)=>{
          const g=window.warClash;
          g.selectCity(i);
          const p=g.cities[i].harborOutpost.post;
          return {name:g.cities[i].name,x:p.x,z:p.z};
        }, index);
        const control=page.locator("#focusharbor");
        assert.match(await control.getAttribute("aria-label"),new RegExp(city.name));
        await control.click();
        const label=page.locator("#focused-harbor-label");
        await label.waitFor();
        assert.match(await label.textContent(),new RegExp(city.name+"港口據點"));
        const v=await page.evaluate(()=>window.warClash.test.cameraView());
        assert.equal(v.x,city.x);assert.equal(v.z,city.z);
      }
      assert.match(await page.locator("#strategic-map").getAttribute("aria-label"),/青色小點是港口/);
    }
    await page.reload({ waitUntil: "domcontentloaded", timeout: 90000 });
    await page.waitForFunction(() => !!window.warClash?.test);
    assert.deepEqual(await read(), first);
    assert.deepEqual(errors, []);
    console.log(`PASS ${name}：84 座城市各有專屬可航行泊位、岸上據點及 3D 標示，讀檔前後座標一致。`);
    await page.close();
  }
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
