import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

const require = createRequire(import.meta.url);
const { validate } = require("./war-clash-service.cjs");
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
  const url = "http://127.0.0.1:" + server.address().port;
  const openDesktop = () => browser.newPage({ viewport: { width: 1440, height: 960 } });

  // Normal entrance and ordinary player controls, without the self-test flag or fixture resources.
  const normal = await openDesktop();
  const normalErrors = [];
  normal.on("pageerror", error => normalErrors.push(error.message));
  await normal.goto(url + "/?world", { waitUntil:"domcontentloaded" });
  await normal.waitForFunction(() => !!window.warClash);
  if (await normal.locator("#begin").isVisible()) await normal.locator("#begin").click();
  await normal.locator("#autobuild").click();
  for (const type of ["power","radar","mine","port","airfield"]) {
    await normal.locator(`#cards [data-item="${type}"]`).click();
    assert.ok(await normal.evaluate(type => warClash.buildings.some(b => b.type === type && b.hp > 0),type), type);
  }
  await normal.evaluate(() => { window.startingUnits = new Set(warClash.units); });
  await normal.locator("#unitfilter").selectOption("sea");
  await normal.locator('#cards [data-item="ship"]').click();
  await normal.locator("#unitfilter").selectOption("air");
  await normal.locator('#cards [data-item="jet"]').click();
  await normal.locator("#speedtoggle").click();
  await normal.locator("#speedtoggle").click();
  await normal.waitForFunction(() => ["ship","jet"].every(type =>
    warClash.units.some(unit=>unit.type===type && !unit.enemy && !window.startingUnits.has(unit))),
    undefined,{timeout:90000});
  assert.deepEqual(normalErrors,[]);
  await normal.close();
  console.log("PASS 正常開局：以基地建設列建成五類設施，並透過部隊列完成巡防艦與戰機。");

  // The scenarios below use staging helpers for the front line and elapsed simulation time.
  const page = await openDesktop();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/simulation-tests.js", route => route.fulfill({body:"",contentType:"text/javascript"}));
  await page.route("**/game.js", async route => {
    const response = await route.fetch();
    await route.fulfill({response,body:(await response.text()) + `
window.fixtureFacilities = { applyFacilityCombatDamage, isBuildingPowered, populateCombatGrids,
  updateDefensiveFacilities, navalServiceBerth, openBuildingPanel, cameraAt(point) {
    focus.set(point.x,0,point.z); zoom = 94; cameraUpdate(); positionCityLabels();
  }
};
`});
  });
  await page.goto(url + "/?selftest&world", {waitUntil:"domcontentloaded"});
  await page.waitForFunction(() => !!warClash.test);

  const defense = await page.evaluate(() => {
    const g = warClash, t = g.test, f = fixtureFacilities;
    t.clear();
    for (const city of g.cities) city.owned = false;
    const target = g.cities[0];
    Object.assign(target,{ scouted:false, requiresRescout:false });
    const radar = t.addBuilding("radar",target.x, target.z);
    const battery = t.addBuilding("missile", target.x + 3, target.z);
    const aircraft = t.addUnit("jet",true,battery.x,battery.z + 25,true);
    const load = Array.from({length:20}, (_,i)=>t.addBuilding("repair",t.base.x+i,t.base.z));
    const fire = () => { f.populateCombatGrids(); f.updateDefensiveFacilities([radar,battery],.1); };
    const ammo = battery.ammo;
    fire();
    const brownout = [target.scouted, f.isBuildingPowered(radar),battery.ammo === ammo];
    for (const item of load) item.hp = 0;
    fire();
    const powered = [target.scouted,f.isBuildingPowered(radar),battery.ammo === ammo - 1];
    f.applyFacilityCombatDamage(radar,radar.max);
    battery.cooldown = 0;
    fire();
    const wreck = [radar.hp,!!radar.foundation,battery.ammo === ammo - 1];

    const mine = t.addBuilding("mine",t.base.x+8,t.base.z);
    const ally = t.addUnit("tank",false,mine.x,mine.z,true);
    aircraft.x = mine.x; aircraft.z = mine.z;
    const sweep = () => { f.populateCombatGrids(); f.updateDefensiveFacilities([mine],.1); };
    sweep();
    const spared = [mine.hp > 0, aircraft.hp === aircraft.max, ally.hp === ally.max];
    const intruder = t.addUnit("tank",true,mine.x+1,mine.z,true);
    sweep();
    const triggered = [mine.hp, !mine.mesh.visible, intruder.hp < intruder.max, ally.hp === ally.max];
    const second = t.addUnit("tank",true,mine.x-1,mine.z,true);
    sweep();
    return {brownout,powered,wreck,spared,triggered,second:second.hp === second.max};
  });
  assert.deepEqual(defense,{
    brownout:[false,false,true], powered:[true,true,true], wreck:[0,true,true],
    spared:[true,true,true],triggered:[0,true,true,true],second:true,
  });

  const baseTarget = await page.evaluate(() => {
    const g = warClash, t = g.test;
    t.clear();
    for (const city of g.cities) Object.assign(city,{owned:false,stock:0,reserveRoster:[],aiFacilityWork:undefined});
    t.updateUI();
    return {x:t.base.x,z:t.base.z};
  });
  await page.locator("#autobuild").click();
  await page.locator('#cards [data-item="factory"]').click();
  const damage = await page.evaluate(() => {
    const g = warClash, t = g.test, f = fixtureFacilities;
    const factory = g.buildings.find(b=>b.type==="factory");
    const host = g.cities.find(c=>!c.owned);
    const raiders = [0,1].map(i=>Object.assign(t.addUnit("tank",true,factory.x+i+2,factory.z,true),
      {mode:"raid",raidGroup:104,guardCity:host.index,target:null}));
    t.setRaidsAllowed(true);
    for (let i=0;i<100 && factory.hp===factory.max;i++) t.simulate(.05);
    const after = factory.hp;
    factory.hp = Math.min(factory.hp,8);
    for (let i=0;i<100 && factory.hp>0;i++) t.simulate(.05);
    for (const raider of raiders) raider.dead = true;
    t.setRaidsAllowed(false);
    for (let i=0;i<40;i++) t.simulate(.25);
    f.cameraAt(factory);
    return {after, destroyed:factory.hp===0, foundation:!!factory.foundation?.parent,
      screen:t.screenAt(factory.x,factory.z), site:[factory.x,factory.z], cost:Math.ceil(t.buildSpecs.factory.cost*.8)};
  });
  assert.ok(damage.after>0 && damage.after<500 && damage.destroyed && damage.foundation, JSON.stringify({damage,baseTarget}));
  await page.mouse.click(damage.screen.x, damage.screen.y);
  assert.match(await page.locator("#bp-meta").textContent(),/0 \/ 500.*已摧毀/);
  assert.equal(await page.locator("#bp-rebuild").isEnabled(),true);
  const money = () => page.evaluate(()=>warClash.getState().money);
  const before = await money();
  await page.locator("#bp-rebuild").click();
  assert.equal(await money(),before-damage.cost);
  assert.match(await page.locator("#bp-meta").textContent(),/原址重建剩 24 秒/);
  const restored = await page.evaluate(async () => {
    const g = warClash, t = g.test;
    for (let i=0;i<44;i++) t.simulate(.25);
    const campaign = JSON.parse(t.serializedCampaign());
    const {readCampaignFile} = await import("./campaign-file.js");
    t.loadCampaignState(readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign})));
    const factory = g.buildings.find(b=>b.type==="factory");
    const mid = [factory.hp, factory.rebuildRemaining,!!factory.foundation?.parent];
    for(let i=0;i<52;i++) t.simulate(.25);
    return {campaign,mid,done:[factory.hp,factory.x,factory.z,!!factory.foundation,fixtureFacilities.isBuildingPowered(factory)]};
  });
  validate(restored.campaign);
  assert.deepEqual(restored.mid,[0,13,true]);
  assert.deepEqual(restored.done,[500,...damage.site,false,true]);

  const runCity = (slices = 0) => page.evaluate(slices => {
    const g = warClash, t = g.test, f = fixtureFacilities;
    for (let i=0;i<slices;i++) t.simulate(.25);
    const city = g.cities[0];
    g.selectCity(city.index);
    const record = type => city.facilities.find(b=>b.type===type);
    const port = record("port"), air = record("airfield");
    const ship = g.units.find(u=>u.type==="ship" && u.originCity === city.index && !u.dead);
    const jet = g.units.find(u=>u.type==="jet" && u.originCity === city.index && !u.dead);
    const exact = item=>item ? [item.x,item.z,item.hp] : null;
    return {port:exact(port),air:exact(air),stock:city.stock,work:city.aiFacilityWork?.remaining,
      training:city.cityTraining?.remaining, ship:ship && [ship.x,ship.z,!t.landAt(ship.x,ship.z),ship.mode],
      home:ship && f.navalServiceBerth(ship), jet:jet && [jet.flightState,jet.altitude,jet.airOperation?.airport?.cityIndex]};
  },slices);
  await page.evaluate(() => {
    const g = warClash, t = g.test;
    t.clear();
    for (const city of g.cities) Object.assign(city,{owned:false,stock:0,reserveRoster:[]});
    const city = g.cities[0];
    Object.assign(city,{owned:true,stock:500,autonomous:false,abandoned:false,uprising:false});
    t.addCityFacility(city,"power");
    g.selectCity(city.index);
  });
  await page.locator("#cityairsea summary").click();
  const fund = () => page.evaluate(()=>{ warClash.cities[0].stock=500; warClash.test.updateUI(); });
  const build = id => page.locator("#citybuild" + id).click();
  const destroy = type => page.evaluate(type => {
    const facility = warClash.cities[0].facilities.find(item=>item.type===type);
    fixtureFacilities.applyFacilityCombatDamage(facility,facility.max);
    warClash.test.updateUI();
  },type);

  await build("port");
  const originalPort = (await runCity(96)).port;
  await fund();
  await page.locator("#citytrainship").click();
  await runCity(40);
  await destroy("port");
  assert.equal(await page.locator("#citytrainlanding").isDisabled(),true);
  const stopped = await runCity(12);
  assert.equal(stopped.training,22);
  assert.equal(stopped.ship,undefined);
  await fund();
  await build("port");
  assert.equal((await runCity()).stock,260);
  const ready = await runCity(96);
  assert.deepEqual(ready.port,originalPort);
  assert.ok(ready.training > 21 && ready.training <= 22);
  const naval = await runCity(88);
  assert.equal(naval.ship[2],true);
  assert.equal(naval.home.cityIndex,0);
  await page.evaluate(() => {
    const g = warClash, t = g.test;
    const ship = g.units.find(u=>!u.enemy && u.type==="ship" && u.originCity===0);
    const home = fixtureFacilities.navalServiceBerth(ship);
    const away = Array.from({length:16},(_,i)=>({x:home.x+18*Math.cos(i*Math.PI/8),z:home.z+18*Math.sin(i*Math.PI/8)}))
      .find(p=>!t.landAt(p.x,p.z) && t.navalWaypointForTest({...p,type:"ship"},home));
    if (!away) throw Error("無離岸航道");
    Object.assign(ship,away,{mode:"guard",guardCity:0,guardAnchor:null});
    g.selectCity(0);
  });
  await page.locator("#recallguard").click();
  const docked = await runCity(100);
  assert.equal(docked.ship[3],"idle");
  assert.ok(Math.hypot(docked.ship[0]-docked.home.x,docked.ship[1]-docked.home.z)<6);

  await fund();
  await build("airfield");
  const originalAir = (await runCity(96)).air;
  await destroy("airfield");
  assert.equal(await page.locator("#citytrainjet").isDisabled(),true);
  await fund();
  await build("airfield");
  assert.equal((await runCity()).stock,212);
  assert.deepEqual((await runCity(96)).air,originalAir);
  await fund();
  await page.locator("#citytrainjet").click();
  const takeoff = await runCity(120);
  assert.deepEqual(takeoff.jet,["takeoff",.65,0]);
  const airPhases = await page.evaluate(() => {
    const g = warClash, t = g.test;
    const jet = g.units.find(u=>!u.dead && u.type==="jet" && u.originCity===0);
    for(let i=0;i<40;i++) t.simulate(.1);
    Object.assign(jet,{fuel:20,ammo:0,rtb:true});
    const phases = new Set([jet.flightState]);
    for(let i=0;i<460 && !phases.has("takeoff");i++){
      t.simulate(.1);
      phases.add(jet.flightState);
      if (jet.flightState === "refuel" && jet.airOperation?.airport?.cityIndex !== 0) throw Error("降落到其他機場");
    }
    return [...phases];
  });
  for (const phase of ["cruise","approach","landing","refuel","takeoff"]) assert.ok(airPhases.includes(phase),airPhases.join(","));
  await fund();
  const cityRadar = await page.evaluate(() => {
    const g = warClash, t = g.test, f = fixtureFacilities;
    const city = g.cities[0];
    let radar = city.facilities.find(item=>item.type==="radar");
    if (!radar) {
      t.addCityFacility(city,"radar");
      radar = city.facilities.find(item=>item.type==="radar");
    }
    radar.hp = radar.max;
    f.applyFacilityCombatDamage(radar,radar.max);
    f.cameraAt(radar);
    return {screen:t.screenAt(radar.x,radar.z),site:[radar.x,radar.z],slot:city.facilities.indexOf(radar)};
  });
  await page.mouse.click(cityRadar.screen.x,cityRadar.screen.y);
  assert.match(await page.locator("#bp-name").textContent(),/灰石鎮.*雷達/);
  await page.locator("#bp-rebuild").click();
  assert.equal((await runCity()).stock,260);
  const radarSave = await page.evaluate(async () => {
    const g = warClash, t = g.test, f = fixtureFacilities;
    const city = g.cities[0];
    for(let i=0;i<48;i++) t.simulate(.25);
    const campaign = JSON.parse(t.serializedCampaign());
    const {readCampaignFile} = await import("./campaign-file.js");
    t.loadCampaignState(readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign})));
    const facility = city.facilities[city.aiFacilityWork.slot];
    const pending = [facility.hp,city.aiFacilityWork.remaining];
    for(let i=0;i<48;i++) t.simulate(.25);
    return {campaign,pending, rebuilt:[facility.x,facility.z,facility.hp,f.isBuildingPowered(facility)]};
  });
  validate(radarSave.campaign);
  assert.equal(radarSave.campaign.cities[0].aiFacilityWork.slot,cityRadar.slot);
  assert.deepEqual(radarSave.pending,[0,12]);
  assert.deepEqual(radarSave.rebuilt,[...cityRadar.site,500,true]);

  const aiRebuild = await page.evaluate(() => {
    const g = warClash, t = g.test, f = fixtureFacilities;
    t.clear();
    for (const city of g.cities) Object.assign(city,{owned:false,stock:0,reserveRoster:[]});
    const city = g.cities.find(c=>c.facilities.some(item=>item.type === "radar"));
    for (const item of city.facilities) item.hp = item.max;
    if (!city.facilities.some(item=>item.type === "power")) t.addCityFacility(city,"power");
    const radar = city.facilities.find(item=>item.type === "radar");
    const site = [radar.x,radar.z];
    city.stock = 450;
    f.applyFacilityCombatDamage(radar,radar.max);
    t.enableRivalCityEconomy();
    t.simulate(.25);
    const scheduled = [city.aiFacilityWork?.type,city.aiFacilityWork?.remaining,city.stock < 450,radar.hp];
    for(let i=0;i<160 && !radar.hp;i++) t.simulate(.25);
    return {scheduled,sameSite:radar.x===site[0] && radar.z===site[1],
      rebuilt:radar.hp===radar.max && !radar.foundation, city:city.name};
  });
  assert.deepEqual(aiRebuild.scheduled,["radar",24,true,0],JSON.stringify(aiRebuild));
  assert.ok(aiRebuild.sameSite && aiRebuild.rebuilt,JSON.stringify(aiRebuild));
  assert.deepEqual(errors,[]);
  console.log("PASS 桌面戰局：實彈摧毀與地基、同址重建和讀檔；雷達通電對照、地雷只引爆一次；港口出航返泊、機場起降補給。");
} finally {
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
