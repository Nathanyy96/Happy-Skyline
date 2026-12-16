import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const {chromium}=await import(process.env.WAR_PLAYWRIGHT_MODULE??"playwright");
import { createStaticServer } from "../../../dist/war-clash/server.js";

const baseline = process.argv[2];
const uncapped = process.argv.includes("--uncapped");
const software = process.argv.includes("--software");
const long = process.argv.includes("--long");
const plannerOnly = process.argv.includes("--planner");
const shadowProbe = process.argv.includes("--shadow-probe");
const executablePath = process.env.WAR_CLASH_CHROMIUM;
if (!baseline) throw new Error("Usage: WAR_BENCH_BASE_JS=<baseline game.js> node war-clash-four-front-framerate.mjs <baseline commit> [--software] [--uncapped] [--long|--planner|--shadow-probe]");
const originalGame = readFileSync(process.env.WAR_BENCH_BASE_JS, "utf8");

// 只有測量頁使用固定亂數；正式戰役與存檔不受這個程式影響。
function seedBenchmarkPage() {
  let seed = 478603;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}
const server = createStaticServer();
let browser;
try {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  browser = await chromium.launch({
    ...(executablePath ? { executablePath } : { channel: "chromium" }),
    headless: true,
    args: [...(software ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : ["--enable-gpu"]),
      ...(uncapped ? ["--disable-frame-rate-limit", "--disable-gpu-vsync"] : [])],
  });

  const fixturePage = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await fixturePage.addInitScript(seedBenchmarkPage);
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
    const deployed = [], fronts=[];
    const offset = (c, away, k) => ({
      x:c.x + (away ? 10 : -31) + k%4*3.2,
      z:c.z - 8 + Math.floor(k/4)*3.2,
    });
    function place(c){
      const island=test.cityIsland(c);
      if(!island||c.owned||!c.landingPosition)return false;
      return [false,true].every(away => Array.from({length:12},(_,k)=>offset(c,away,k))
        .every(p=>test.landAt(p.x,p.z)&&test.cityIsland(p)===island));
    }
    const viable=game.cities.filter(place);
    const first=viable.find(c=>test.cityIsland(c)===mainland&&Math.hypot(c.x-test.base.x,c.z-test.base.z)>120);
    if(!first)throw Error("No benchmark front in main island");
    fronts.push(first);
    for(const city of viable){
      if(fronts.every(c=>test.cityIsland(c)!==test.cityIsland(city)&&Math.hypot(c.x-city.x,c.z-city.z)>210))fronts.push(city);
      if(fronts.length>=4)break;
    }
    if(fronts.length!==4)throw Error("Need four land fronts on separate landmasses: "+fronts.map(c=>c.name).join(", "));
    for(const c of fronts){
      for(const enemy of [false,true])for(let i=0;i<12;i++){
        const p=offset(c,enemy,i),u=game.addUnit(i%5===0?"heavy":"tank",enemy,p.x,p.z);
        Object.assign(u,enemy?{guardCity:c.index,mode:"guard"}:{target:c.index,mode:"attack",rally:false});
        deployed.push(u);
      }
      const dock=c.landingPosition,ship=game.addUnit("destroyer",true,dock.x,dock.z);
      Object.assign(ship,{guardCity:c.index,mode:"guard"});
      deployed.push(ship);
    }
    return {index:first.index,fronts:fronts.map(c=>[c.index,c.name,c.x,c.z]),deployed:deployed.length,campaign:window.exportBenchmarkCampaign()};
  });
  await fixturePage.close();
  assert.ok(fixture.campaign, "The fixture must export a loadable campaign");
  const candidateGame = readFileSync("dist/war-clash/game.js", "utf8");
  const fixtureSha256 = createHash("sha256").update(fixture.campaign).digest("hex");

  console.log(JSON.stringify({phase:"fixture",fixtureSha256,fronts:fixture.fronts,deployed:fixture.deployed,baseline,baseGameSha:createHash("sha256").update(originalGame).digest("hex"),candidateGameSha:createHash("sha256").update(candidateGame).digest("hex")}));
  if (process.argv.includes("--fixture-only")) {
    await browser.close();
    browser = null;
    await new Promise(resolve => server.close(resolve));
    process.exit(0);
  }
  let reference, expectedPlan;
  const variants = shadowProbe ? ["shadow-on", "shadow-off", "shadow-off", "shadow-on"] :
    long ? ["baseline", "candidate"] : ["baseline", "candidate", "candidate", "baseline"];
  for (const variant of variants) {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    });
    try {
      const errors = [];
      await page.addInitScript(seedBenchmarkPage);
      page.on("pageerror", error => errors.push(error.message));
      const gameSource = variant === "candidate" ? candidateGame : originalGame;
      await page.route("**/game.js", route => route.fulfill({
        contentType: "text/javascript",
        body: gameSource + `
window.warClash.setPaused(true);
// 診斷組只在本地量陰影成本；正式設定與候選程式均不改。
if (${shadowProbe && variant === "shadow-off"}) renderer.shadowMap.enabled = false;
window.benchView = () => [focus.x,focus.z,zoom,yaw,camera.position.x,camera.position.y,camera.position.z];
window.benchCosts = {};
window.benchPlanner = () => {
  const inputs = units.map(({mode, target, raidGroup}) => ({mode, target, raidGroup}));
  for (const c of cities) if (!c.owned) c.stock = 520;
  let reference;
  const samples = [];
  for (let round=0; round<40; round++) {
    rivalMissions.clear();
    nextRivalCheck = time;
    for (let i=0; i<inputs.length; i++) Object.assign(units[i],inputs[i]);
    const begin=performance.now();
    updateRivalMission(0);
    const duration=performance.now()-begin;
    const result = JSON.stringify([...rivalMissions.values()]);
    reference ??= result;
    if (reference !== result) throw Error("相同城邦與守軍產生了不同戰線");
    if (round>=10) samples.push(duration);
  }
  samples.sort((a,b)=>a-b);
  return { missions:JSON.parse(reference), samples, medianMs:samples[14], p95Ms:samples[28] };
};
function benchMeasure(fn, key) {
  return (...args) => {
    const start = performance.now();
    const result = fn(...args);
    const elapsed = performance.now() - start;
    const cost = window.benchCosts[key] ??= { calls: 0, totalMs: 0, maxMs: 0 };
    cost.calls++;
    cost.totalMs += elapsed;
    cost.maxMs = Math.max(elapsed, cost.maxMs);
    return result;
  };
}
simulation = benchMeasure(simulation,"sim");
updateBars = benchMeasure(updateBars,"bars");
updateRivalMission = benchMeasure(updateRivalMission,"aiFront");
landAvoidanceWaypoint = benchMeasure(landAvoidanceWaypoint,"landAvoidance");
navalWaypoint = benchMeasure(navalWaypoint,"navalPlanning");
navalPatrolBypass = benchMeasure(navalPatrolBypass,"guardBypass");
if (typeof advanceWideReturnPatrols === "function") advanceWideReturnPatrols = benchMeasure(advanceWideReturnPatrols,"wideFerrySlice");
resolveNavalSeparation = benchMeasure(resolveNavalSeparation,"fleetSeparation");
renderer.shadowMap.render = benchMeasure(renderer.shadowMap.render.bind(renderer.shadowMap),"shadowSubmit");
const realRender = benchMeasure(renderer.render.bind(renderer),"renderSubmit");
renderer.render = (world, view) => {
  const mark = window.benchReturn;
  const battleReturn = mark && mark.firstMs == null && world === scene && view === camera;
  const result = realRender(world, view);
  if (battleReturn) mark.firstMs = performance.now() - mark.requestedAt;
  return result;
};
`,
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
          view: window.benchView(),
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
      if (plannerOnly) {
        const planner = await page.evaluate(() => window.benchPlanner());
        assert.ok(planner.missions.length > 0);
        expectedPlan ??= planner.missions;
        assert.deepEqual(planner.missions, expectedPlan);
        assert.deepEqual(errors, []);
        console.log(JSON.stringify({ variant, phase: "planner", fixtureSha256, ...planner }));
        continue;
      }

      await page.evaluate(() => {
        const game = window.warClash;
        window.collectBattle = (duration) => new Promise(resolve => {
          const intervals = [];
          let started, previous, previousFrame, maxShots = 0;
          const before = game.getState().time;
          window.benchCosts = {};
          const sample = now => {
            started ??= now;
            const frame = game.renderer.info.render.frame;
            if (frame !== previousFrame) {
              if (previous !== undefined) intervals.push(now - previous);
              previous = now;
              previousFrame = frame;
              maxShots = Math.max(maxShots, game.getState().shots);
            }
            if (now - started < duration) return requestAnimationFrame(sample);
            const ordered = [...intervals].sort((a,b) => a-b);
            const total = intervals.reduce((sum,value) => sum+value,0);
            const percentile = p => ordered[Math.ceil(ordered.length * p) - 1];
            resolve({
              renderedFrames: intervals.length, wallMs: now-started, fps: intervals.length*1000/total,
              medianMs: percentile(.5), p95Ms: percentile(.95), p99Ms: percentile(.99), maxMs: ordered.at(-1),
              firstGapMs: intervals[0], longFrames: intervals.filter(ms => ms>50).length, maxShots,
              simulationSeconds: game.getState().time-before, unitsAtEnd: game.units.filter(u=>!u.dead).length,
              costs: window.benchCosts,
              shadowsEnabled: game.renderer.shadowMap.enabled,
              drawCalls: game.renderer.info.render.calls,
              triangles: game.renderer.info.render.triangles,
            });
          };
          requestAnimationFrame(sample);
        });
        game.setPaused(false);
      });
      await page.evaluate(() => window.collectBattle(6500));
      const frames = await page.evaluate(() => window.collectBattle(12000));
      console.log(JSON.stringify({ variant, phase: "battle", uncapped, software, browser: browser.version(), fixtureSha256, ...setup, ...frames }));
      assert.ok(frames.renderedFrames >= 15, "The game must actually render throughout the sample");
      assert.ok(frames.maxShots > 0, "The measured window must contain combat");
      assert.ok(frames.simulationSeconds > 2, "The battle simulation must advance during measurement");
      assert.equal(frames.shadowsEnabled, variant !== "shadow-off", "Keep the specified render settings");
      if (long) {
        const endurance = await page.evaluate(() => window.collectBattle(120000));
        console.log(JSON.stringify({ variant, phase: "endurance", ...endurance }));
        assert.ok(endurance.simulationSeconds > 30 && endurance.renderedFrames > 120);
        await page.evaluate(() => document.querySelector("#overview").click());
        const away = await page.evaluate(() => window.collectBattle(6000));
        const returnView = await page.evaluate(({index}) => {
          const game=window.warClash;
          game.selectCity(index);
          window.benchReturn = { requestedAt: performance.now(), firstMs: null };
          document.querySelector("#focuscity").click();
          return window.benchView();
        },fixture);
        assert.deepEqual(returnView, setup.view);
        const returned = await page.evaluate(() => window.collectBattle(12000));
        assert.ok(returned.simulationSeconds > 2 && returned.renderedFrames >= 15);
        console.log(JSON.stringify({ variant, phase: "overview", ...away }));
        const firstBattleRenderSubmitMs = await page.evaluate(() => window.benchReturn.firstMs);
        assert.ok(Number.isFinite(firstBattleRenderSubmitMs));
        console.log(JSON.stringify({ variant, phase: "return", view: returnView, firstBattleRenderSubmitMs, ...returned }));
      }
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
