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
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/simulation-tests.js", route => route.fulfill({ body: "", contentType: "text/javascript" }));
  await page.route("**/game.js", async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()) +
      "\nwindow.governanceAction = callback => { resetting = false; try { return callback(); } finally { resetting = true; } };" });
  });
  await page.goto("http://127.0.0.1:" + server.address().port + "/?selftest&world", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !!window.warClash?.test);
  const capture = await page.evaluate(() => {
    const w = window.warClash, t = w.test;
    t.clear();
    for (const city of w.cities) Object.assign(city, {owned:false, scouted:true, allianceId:undefined});
    const city = w.cities.find(candidate => candidate.name === "赤岩城") ?? w.cities[0];
    const origin = w.cities.find(candidate => candidate.nation !== city.nation && t.cityIsland(candidate) === t.cityIsland(city))
      ?? w.cities.find(candidate => candidate.nation !== city.nation);
    const oldGuard = t.addUnit("tank", true, city.x + 28, city.z, true);
    Object.assign(oldGuard, {mode:"guard", guardCity:city.index, reserveCity:city.index});
    Object.assign(city, {
      stock:237, reserveRoster:["tank", "infantry"], reward:25, fortressTier:1, developmentPads:[], civicBuildings:[],
      aiOutpost:true, outpostRecruitAt:100, fortRepairPause:"交戰中", lastFortAssaultAt:0,
      defenseTarget:oldGuard, patrolContact:oldGuard, defenseAlertUntil:70, retaliationUntil:70,
      autonomousAlertUntil:70, alliedDefenseDamageUntil:70, aiFacilityWork:{type:"radar",remaining:20},
      cityTraining:{type:"infantry",remaining:14,owner:"城邦:" + city.nation},
    });
    const facilityTypes = ["camp", "factory", "repair", "arms", "refinery"];
    for (const type of facilityTypes)
      if (!city.facilities.some(facility => facility.type === type)) t.addCityFacility(city, type);
    const facilities = city.facilities.filter(facility => facilityTypes.includes(facility.type));
    for (const facility of facilities) Object.assign(facility, {hp:facility.type === "arms" ? 0 : 423, ammo:17, lastCombatAt:0});
    const beforeIncome = t.income();
    const beforeMoney = w.getState().money;
    const attacker = t.addUnit("tank", false, city.x + 4, city.z, true);
    Object.assign(attacker, {mode:"attack", target:city.index});
    t.setAutoGarrison(true);
    window.governanceAction(() => t.capture(city));
    w.selectCity(city.index);
    window.governanceFixture = { city, origin, attacker, oldGuard, facilities };
    return {
      deltaMoney:w.getState().money-beforeMoney, deltaIncome:t.income()-beforeIncome,
      stock:city.stock, reserve:city.reserveRoster, oldGuardTransferred:oldGuard.guardCity===city.index,
      newGuard:attacker.guardCity===city.index && attacker.mode==="guard",
      lingeringWork:!!(city.cityTraining || city.aiFacilityWork),
      lingeringThreat:!!(city.defenseTarget || city.patrolContact || city.defenseAlertUntil || city.retaliationUntil ||
        city.autonomousAlertUntil || city.alliedDefenseDamageUntil || city.outpostRecruitAt || city.aiOutpost),
      facilities:facilities.map(f => [f.type,f.hp,f.ammo,f.cityIndex===city.index,f.mesh.visible]),
    };
  });
  assert.deepEqual(capture, {
    deltaMoney:250, deltaIncome:39, stock:237, reserve:["tank", "infantry"],
    oldGuardTransferred:false, newGuard:true, lingeringWork:false, lingeringThreat:false,
    facilities:capture.facilities.map(([type]) => [type,type === "arms" ? 0 : 423,17,true,type !== "arms"]),
  });
  assert.deepEqual(capture.facilities.map(([type]) => type).sort(), ["arms","camp","factory","refinery","repair"]);
  assert.equal((await page.locator("#reward").textContent()).trim(), "+$39 / 秒");
  assert.match(await page.locator("#defense").textContent(), /可用駐軍 1 支/);
  assert.doesNotMatch(await page.locator("#fortdetail").textContent(), /交戰中/);
  const operations = await page.evaluate(() => {
    const w = window.warClash, t = w.test;
    const { city, facilities } = window.governanceFixture;
    const paid = t.consumeFacilityStock(facilities.find(f => f.type === "repair"), 9);
    const stock = city.stock;
    t.resources({stock:3000});
    const before = w.getState(), rate = t.income();
    t.simulate(0.1);
    const after = w.getState();
    return { paid, stock, accrual:after.money-before.money,
      tax:rate*(after.time-before.time), manufactured:city.stock-stock };
  });
  assert.equal(operations.paid,9);
  assert.equal(operations.stock,228);
  assert.ok(operations.manufactured > 0 && Math.abs(operations.accrual-operations.tax)<0.5, JSON.stringify(operations));

  const confirm = page.locator("#action-confirm-yes");
  const cancel = page.locator("#action-confirm-no");
  const recruit = page.locator("#localrecruits");
  await page.locator("#autonomous").click();
  if (await confirm.isVisible()) await confirm.click();
  assert.equal((await page.locator("#reward").textContent()).trim(), "+$34 / 秒");
  assert.match(await recruit.textContent(), /自治城市不徵調/);
  assert.match(await page.locator("#defense").textContent(), /可用自治部隊 2 支/);
  const balance = await page.evaluate(() => {
    const { city } = window.governanceFixture;
    const w = window.warClash, t = w.test;
    const port = city.navalPosition ?? city.landingPosition;
    const ship = t.addUnit("destroyer", false, port.x, port.z, true);
    Object.assign(ship, {mode:"guard",guardCity:city.index,autonomousHome:city.index,originCity:city.index});
    const distant = w.units.find(unit => unit.autonomousHome === city.index && unit !== ship && !unit.dead);
    distant.mode = "autonomousSupport";
    distant.x += 35;
    city.cityTraining = {type:"infantry",remaining:15,owner:"自治"};
    city.aiFacilityWork = {type:"factory",remaining:12,owner:"自治",slot:city.facilities.findIndex(f=>f.type==="factory")};
    Object.assign(window.governanceFixture,{ship,distant,shipX:ship.x,distantX:distant.x});
    t.resources({recruits:20});
    return w.getState().money;
  });
  await page.locator("#outpost").click();
  assert.match(await page.locator("#action-confirm-description").textContent(), /80% 改為 100%/);
  await cancel.click();
  assert.equal(await page.evaluate(() => window.warClash.getState().money),balance);
  assert.equal((await page.locator("#reward").textContent()).trim(), "+$34 / 秒");
  await page.locator("#outpost").click();
  await confirm.click();
  assert.equal(await page.evaluate(() => window.warClash.getState().money),balance-300);
  assert.equal((await page.locator("#reward").textContent()).trim(), "+$39 / 秒");
  assert.equal(await recruit.isEnabled(),true);
  await recruit.click();
  assert.match(await recruit.textContent(),/冷卻剩 90 秒/);
  const outpost = await page.evaluate(() => {
    const {city,ship,distant,shipX,distantX} = window.governanceFixture;
    return [city.outpost,city.autonomous,city.reserveRoster.length, city.cityTraining?.owner,city.aiFacilityWork?.owner,
      !ship.dead && ship.x===shipX && ship.autonomousHome==null && ship.guardCity===city.index,
      !distant.dead && distant.x===distantX && distant.autonomousHome==null];
  });
  assert.deepEqual(outpost,[true,false,1,"直轄","直轄",true,true]);

  await page.locator("#autonomous").click();
  assert.match(await page.locator("#action-confirm-description").textContent(), /100% 降為 80%/);
  await confirm.click();
  assert.equal((await page.locator("#reward").textContent()).trim(), "+$34 / 秒");
  const transfer = await page.evaluate(async () => {
    const w = window.warClash, t = w.test;
    const {city,origin,ship,attacker} = window.governanceFixture;
    const local = w.units.find(unit => unit.autonomousHome===city.index && !unit.dead);
    const invader = t.addUnit("tank",true,city.x,city.z,true);
    Object.assign(invader,{mode:"rivalAttack",guardCity:origin.index,reserveCity:origin.index,target:city.index});
    const oldParty = t.addUnit("tank",true,origin.x,origin.z,true);
    const income = t.income(), stock = city.stock;
    window.governanceAction(() => t.occupyForCity(city.index, invader, true));
    const saved = JSON.parse(t.serializedCampaign(false));
    const results = {
      taxRemoved:income-t.income(), sameStock:city.stock===stock, noLandlord:!city.owned && !city.autonomous && !city.outpost,
      newGovernment:city.nation===origin.nation && city.sovereignCity===origin.index && city.aiOutpost,
      newGarrison:invader.mode==="guard" && invader.guardCity===city.index && invader.reserveCity==null,
      oldGarrisonLeft:[local,ship,attacker].every(unit => !unit.dead && !unit.enemy && unit.guardCity!==city.index && unit.autonomousHome==null),
      noFreeReplacements:w.units.filter(unit=>!unit.dead && unit.enemy && unit.guardCity===city.index).length===1,
      noOldOrders:!city.cityTraining && !city.aiFacilityWork && !city.outpostRecruitAt && !city.reserveRoster.length,
      otherUnitUnaffected:!oldParty.dead,
    };
    const {readCampaignFile} = await import("./campaign-file.js");
    t.loadCampaignState(readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:saved})));
    const resumed = w.cities[city.index];
    return { saved, results, restored:[resumed.owned,resumed.aiOutpost,resumed.stock,resumed.sovereignCity,
      resumed.facilities.find(facility=>facility.type==="arms")?.hp], index:city.index, origin:origin.index };
  });
  assert.deepEqual(transfer.results, {
    taxRemoved:34,sameStock:true,noLandlord:true,newGovernment:true,newGarrison:true,oldGarrisonLeft:true,
    noFreeReplacements:true,noOldOrders:true,otherUnitUnaffected:true,
  });
  validate(transfer.saved);
  assert.ok(transfer.saved.units.filter(unit=>unit.releasedAutonomous===true).length >= 3);
  const maxFieldUnits = Math.ceil((56 + 4*3 + 24 + 36) / 0.7);
  const normalTroops = transfer.saved.units.filter(unit=>!unit.enemy && !unit.allyTroop &&
    unit.autonomousHome == null && !unit.releasedAutonomous && unit.type !== "recovery");
  const fullArmy = structuredClone(transfer.saved);
  for (let i = normalTroops.length; i < maxFieldUnits; i++) fullArmy.units.push({...normalTroops[0]});
  validate(fullArmy);
  await page.evaluate(async campaign => {
    const {readCampaignFile} = await import("./campaign-file.js");
    readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign}));
  }, fullArmy);
  fullArmy.units.push({...normalTroops[0]});
  assert.throws(() => validate(fullArmy), /我方部隊超過存檔上限/);

  const aiTransfer = await page.evaluate(() => {
    const w = window.warClash, t = w.test;
    const {city,origin} = window.governanceFixture;
    const challenger = w.cities.find(c => c!==city && c!==origin && c.nation!==origin.nation && !c.owned);
    const veteran = t.addUnit("recovery",true,city.x,city.z,true);
    Object.assign(veteran,{mode:"guard",guardCity:city.index,originCity:city.index,recoveryStationKey:"c:"+city.index});
    const winner = t.addUnit("tank",true,city.x,city.z,true);
    Object.assign(winner,{mode:"rivalAttack",guardCity:challenger.index,target:city.index});
    const stock = city.stock;
    window.governanceAction(() => t.occupyForCity(city.index,winner,true));
    return {
      defenderDisplaced:!veteran.dead && veteran.guardCity!==city.index && veteran.originCity!==city.index &&
        veteran.originNation===origin.nation && !veteran.recoveryStationKey,
      currentOwner:city.nation===challenger.nation && city.sovereignCity===challenger.index,
      garrison:winner.mode==="guard" && winner.guardCity===city.index,
      localAssets:city.stock===stock && city.facilities.some(f=>f.type==="repair" && f.hp>0),
    };
  });
  assert.deepEqual(aiTransfer,{defenderDisplaced:true,currentOwner:true,garrison:true,localAssets:true});
  assert.deepEqual(transfer.restored,[false,true,transfer.saved.cities[transfer.index].stock,transfer.origin,0]);
  assert.deepEqual(errors,[]);
  console.log("PASS Chromium desktop: takeover and counter-capture, treasury and local stock, inherited facilities, retained garrisons, autonomy and outpost, portable and server save validation");
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
