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
    const result = await page.evaluate((layout) => {
      const g = window.warClash, w = g.test;
      const airports = g.cities.map(c => {
        const a = c.airBase;
        return {
          position: [a.x,a.z].join(","),
          correctCity: a.cityIndex === c.index,
          dry: [-a.half, 0, a.half].every(h => [-2,0,2].every(k =>
            w.landAt(a.x+a.dx*h+a.dz*k,a.z+a.dz*h-a.dx*k))),
          strip: a.half > 0,
        };
      });
      if (layout !== "continents-v1") return { airports };
      g.units.splice(0);
      g.buildings.splice(0);
      w.setRaidsAllowed(false);
      w.setAutoGarrison(false);
      w.setAutoMuster(false);
      for (const c of g.cities) { c.advancedDefense=false; c.fort=0; c.abandoned=true; }
      const home = g.cities.find(c => c.airBase.half > 0);
      home.abandoned = false; home.owned = true;
      const ld = home.airBase;
      const ship = w.addUnit("carrier",false,home.harborOutpost.berth.x,home.harborOutpost.berth.z);
      const jet = w.addUnit("jet",false,ship.x,ship.z,true);
      jet.launchCarrier = ship;
      w.startAirportDeparture(jet,w.carrierAirBase(ship));
      const start = [jet.flightState,jet.altitude];
      for (let i=0;i<85;i++) w.simulate(1/30);
      const firstCruise = [jet.flightState,jet.altitude];
      Object.assign(jet,{x:ship.x+40,z:ship.z+10, fuel:4, ammo:0});
      const air = w.addUnit("jet",false,ld.x-40,ld.z,true);
      Object.assign(air,{guardCity:home.index,fuel:4,ammo:0});
      const lookup = w.nearestAirBase(air) === ld;
      const phases = { city:[], carrier:[] };
      let grounded = false, docked = false;
      for (let i=0;i<650;i++){
        const prev = jet.flightState;
        if (prev === "refuel") ship.x+=0.025;
        w.simulate(1/30);
        for (const [key, unit] of [["city",air],["carrier",jet]]) {
          if (!phases[key].includes(unit.flightState)) phases[key].push(unit.flightState);
        }
        if (air.flightState === "refuel")
          grounded ||= Math.hypot(air.x-ld.x,air.z-ld.z)<1e-6 && air.altitude===ld.deckY;
        if (jet.flightState === "refuel")
          docked ||= Math.hypot(jet.x-ship.x,jet.z-ship.z)<0.35 && jet.altitude===1.45;
      }
      const markerCount=[];
      g.scene.traverse(o => {
        if (o.name.startsWith("城市空軍基地：")) markerCount.push(o.isInstancedMesh ? o.count : -1);
      });
      return { airports, markerCount, start, firstCruise, lookup, phases, grounded, docked, airHP:air.hp, jetHP:jet.hp,
        airportDistance: Math.hypot(air.x-ld.x,air.z-ld.z), carrierDistance:Math.hypot(jet.x-ship.x,jet.z-ship.z), actual: g.campaignLayout };
    }, layout);
    assert.equal(result.airports.length,84);
    assert.equal(new Set(result.airports.map(a=>a.position)).size,84);
    assert.ok(result.airports.every(a=>a.correctCity && a.dry));
    if (layout === "continents-v1") {
      const expected = ["approach","landing","refuel","takeoff","cruise"];
      assert.deepEqual(result.markerCount, [84,84]);
      assert.deepEqual(result.start, ["takeoff",1.45]);
      assert.deepEqual(result.firstCruise, ["cruise",10]);
      assert.deepEqual(result.phases.city, expected, JSON.stringify(result));
      assert.deepEqual(result.phases.carrier, expected, JSON.stringify(result));
      assert.ok(result.lookup && result.grounded && result.docked);
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${name}：84 座城市的獨立起降設施均落在陸地，其中 ${result.airports.filter(a=>a.strip).length} 座有跑道。`);
    if (result.grounded && result.docked) console.log("PASS Chrome 航空：城市落地與航母著艦，補給離場，逐階段與座標確認。");
    await page.close();
  }
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
