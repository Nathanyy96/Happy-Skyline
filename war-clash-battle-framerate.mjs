import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

const baseline = process.argv[2];
const uncapped = process.argv.includes("--uncapped");
if (!baseline) throw new Error("Usage: node war-clash-battle-framerate.mjs <baseline commit> [--uncapped]");
const originalGame = execFileSync("git", ["show", `${baseline}:dist/war-clash/game.js`], {
  encoding: "utf8",
  maxBuffer: 5 * 1024 * 1024,
});

const server = createStaticServer();
let browser;
try {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  browser = await chromium.launch({
    channel: "chromium",
    headless: true,
    args: ["--enable-gpu", ...(uncapped ? ["--disable-frame-rate-limit", "--disable-gpu-vsync"] : [])],
  });

  const fixturePage = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await fixturePage.route("**/game.js", route => route.fulfill({
    contentType: "text/javascript",
    body: originalGame + `
window.exportBenchmarkCampaign = () => {
  resetting = false;
  try { return window.warClash.test.serializedCampaign(); }
  finally { resetting = true; }
};`,
  }));
  await fixturePage.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`);
  await fixturePage.waitForFunction(() => !!window.warClash?.test);
  const fixture = await fixturePage.evaluate(() => {
    const game = window.warClash;
    const test = game.test;
    test.setAutoMuster(false);
    test.setAutoGarrison(false);
    for (let i = 0; i < 120; i++) test.simulate(1 / 30);
    const mainland = test.cityIsland(test.base);
    const target = game.cities.find(city => !city.owned && test.cityIsland(city) === mainland &&
      Math.hypot(city.x - test.base.x, city.z - test.base.z) > 120);
    if (!target) throw new Error("No benchmark city on the player mainland");

    const deployed = [];
    for (const opponent of [false, true]) {
      for (let i = 0; i < 44; i++) {
        const x = target.x + (opponent ? 12 : -38) + i % 6 * 3;
        const z = target.z - 12 + Math.floor(i / 6) * 3.2;
        if (!test.landAt(x, z) || test.cityIsland({ x, z }) !== mainland) {
          throw new Error("The benchmark formation must start on land");
        }
        const tank = game.addUnit(i % 5 === 0 ? "heavy" : "tank", opponent, x, z);
        Object.assign(tank, opponent ? { guardCity: target.index, mode: "guard" } :
          { target: target.index, mode: "attack", rally: false });
        deployed.push(tank);
      }
    }
    const port = target.landingPosition;
    for (let i = 0; i < 12; i++) {
      const ship = game.addUnit("destroyer", true, port.x + (i % 4 - 1.5) * 6,
        port.z + (Math.floor(i / 4) - 1) * 6);
      Object.assign(ship, { guardCity: target.index, mode: "guard" });
      deployed.push(ship);
    }

    return { index: target.index, deployed: deployed.length, campaign: window.exportBenchmarkCampaign() };
  });
  await fixturePage.close();
  assert.ok(fixture.campaign, "The fixture must export a loadable campaign");
  const candidateGame = readFileSync("dist/war-clash/game.js", "utf8");

  let reference;
  for (const variant of ["baseline", "candidate", "candidate", "baseline"]) {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    });
    try {
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      const gameSource = variant === "baseline" ? originalGame : candidateGame;
      await page.route("**/game.js", route => route.fulfill({
        contentType: "text/javascript",
        body: gameSource + "\nwindow.warClash.setPaused(true);",
      }));
      await page.addInitScript(({ campaign }) => {
        localStorage.setItem("warclash-save", campaign);
        localStorage.setItem("warclash-seen", "1");
        localStorage.setItem("warclash-quality", "2");
        localStorage.setItem("warclash-auto-muster", "0");
        localStorage.setItem("warclash-auto-garrison", "0");
      }, fixture);
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      await page.waitForFunction(() => !!window.warClash);
      const setup = await page.evaluate(({ index, deployed }) => {
        const game = window.warClash;
        game.selectCity(index);
        document.querySelector("#focuscity").click();
        const gl = game.renderer.getContext();
        const extension = gl.getExtension("WEBGL_debug_renderer_info");
        return {
          city: game.cities[index].name,
          cities: game.cities.length,
          units: game.units.filter(unit => !unit.dead).length,
          deployed,
          quality: document.querySelector("#quality").textContent,
          renderer: extension && gl.getParameter(extension.UNMASKED_RENDERER_WEBGL),
        };
      }, fixture);
      assert.equal(setup.cities, 84);
      assert.equal(setup.deployed, 100);
      assert.ok(setup.units >= 900, JSON.stringify(setup));
      assert.match(setup.quality, /精細/);
      assert.ok(setup.renderer, "WebGL renderer identification is required");
      reference ??= setup;
      assert.deepEqual(setup, reference, "Use the same start state, camera and renderer");

      const frames = await page.evaluate(async () => {
        const game = window.warClash;
        game.setPaused(false);
        const collect = (duration) => new Promise(resolve => {
          const intervals = [];
          let started, previous, previousFrame;
          let maxShots = 0;
          const sample = now => {
            if (started === undefined) started = now;
            const frame = game.renderer.info.render.frame;
            if (frame !== previousFrame) {
              if (previous !== undefined) intervals.push(now - previous);
              previous = now;
              previousFrame = frame;
              maxShots = Math.max(maxShots, game.getState().shots);
            }
            if (now - started < duration) requestAnimationFrame(sample);
            else resolve({ intervals, maxShots });
          };
          requestAnimationFrame(sample);
        });
        await collect(6500);
        const before = game.getState().time;
        const { intervals, maxShots } = await collect(12000);
        const milliseconds = intervals.reduce((sum, interval) => sum + interval, 0);
        const longFrames = intervals.filter(interval => interval > 50).length;
        intervals.sort((a, b) => a - b);
        const percentile = p => intervals[Math.ceil(intervals.length * p) - 1];
        return {
          renderedFrames: intervals.length,
          fps: intervals.length * 1000 / milliseconds,
          medianMs: percentile(0.5),
          p95Ms: percentile(0.95),
          p99Ms: percentile(0.99),
          longFrames,
          maxShots,
          simulationSeconds: game.getState().time - before,
          unitsAtEnd: game.units.filter(unit => !unit.dead).length,
        };
      });
      assert.ok(frames.renderedFrames > 100, "The game must actually render throughout the sample");
      assert.ok(frames.maxShots > 0, "The measured window must contain combat");
      assert.ok(frames.simulationSeconds > 6, "The battle simulation must advance during measurement");
      assert.deepEqual(errors, []);
      console.log(JSON.stringify({ variant, uncapped, browser: browser.version(), ...setup, ...frames }));
    } finally {
      await page.close();
    }
  }
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
