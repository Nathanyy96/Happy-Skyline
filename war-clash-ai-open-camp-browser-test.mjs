import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

const require = createRequire(import.meta.url);
const { validate } = require("./war-clash-service.cjs");
const server = createStaticServer();
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/game.js", async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()) +
      "\nwindow.campTest={isRemoteCampSite,campExclusions,campPointClear,capture,updateOpenCampWork,saveCampaign(){ " +
      "const previous=resetting; resetting=false; " +
      "try { return JSON.parse(window.warClash.test.serializedCampaign()); } finally { resetting=previous; } }};" });
  });
  await page.goto("http://127.0.0.1:" + server.address().port + "/?selftest&world", { waitUntil: "domcontentloaded" });
  const result = await page.evaluate(async () => {
    const g = window.warClash, t = g.test, f = window.campTest;
    const { readCampaignFile } = await import("./campaign-file.js");
    const check = (valid, message) => { if (!valid) throw Error(message); };
    const distance = (a, b) => Math.hypot(a.x-b.x,a.z-b.z);
    const trace = new Map();
    const finished = [];
    const save = () => f.saveCampaign();
    const load = (campaign) => t.loadCampaignState(readCampaignFile(JSON.stringify({
      format: "war-clash-campaign", version: 1, campaign,
    })));
    let travelSave, paymentSave;
    // No forces or camp sites are added to the new campaign.
    for (let step = 0; step < 1260 && !(finished.some(r=>r.range==="remote") && finished.some(r=>r.range==="near")); step++) {
      const before = new Map(g.cities.filter(c=>c.aiFacilityWork?.openSite).map(c=>[c.index,c.stock]));
      t.simulate(0.3);
      for (const city of g.cities) {
        const job = city.aiFacilityWork;
        const record = trace.get(city.index);
        if (!job?.openSite || !job.builder) {
          if (!record || record.done || !record.paidAt) continue;
          const camp = city.facilities.find(c=>c.type==="camp" && distance(c,record.site)<0.1);
          if (!camp || record.builder.mode!=="guard" || distance(record.builder,camp)>6) continue;
          record.done = true;
          check(t.cityIsland(camp)===t.cityIsland(city),"營地和城邦須在相連陸地");
          check(record.moved>15 && record.paidOnSite && g.getState().time-record.paidAt>=23.7,
            "須徒步抵達、現地扣本城庫存，再等待實際工時");
          if (record.range==="remote") check(record.surveyAt && record.paidAt-record.surveyAt>=11.7,
            "遠地須現地勘查滿 12 秒");
          finished.push(record);
          continue;
        }
        const builder = job.builder;
        const remote = f.isRemoteCampSite(city,job.openSite);
        const current = record?.job===job ? record : {
          job, city, builder, range:remote?"remote":"near", site:{...job.openSite},
          last:{x:builder.x,z:builder.z}, moved:0, phase:job.campPhase,
        };
        trace.set(city.index,current);
        if (current.builder!==builder) {
          current.builder = builder;
          current.last = {x:builder.x,z:builder.z};
        }
        const stepLength = distance(current.last,builder);
        check(stepLength<=t.specs[builder.type].speed*.3+.1,"施工人員步行移動不得瞬移");
        current.moved += stepLength;
        current.last = {x:builder.x,z:builder.z};
        check(t.cityIsland(builder)===t.cityIsland(city),"施工人員不得跨水或借浮橋");
        if (remote && !travelSave && job.campPhase==="travel" && current.moved>8) {
          travelSave = { city:city.index, snapshot:save(), x:builder.x,z:builder.z };
          check(!job.campPaid && !city.facilities.some(c=>distance(c,job.openSite)<1),"途中不得扣款或宣告完成");
        }
        if (job.campPhase==="survey" && !current.surveyAt) current.surveyAt=g.getState().time;
        if (job.campPaid && !current.paidAt) {
          current.paidAt=g.getState().time;
          current.paidOnSite=distance(builder,job.openSite)<=5.5;
          current.debit=(before.get(city.index)??city.stock)-city.stock;
          if (remote && !paymentSave && Math.abs(current.debit-t.buildSpecs.camp.cost)<0.15)
            paymentSave={city:city.index,snapshot:save(),debit:current.debit};
        }
      }
    }
    const near=finished.find(r=>r.range==="near"), remote=finished.find(r=>r.range==="remote");
    check(near && remote && travelSave && paymentSave,"自然新戰役須完成兩種營地並取得短途與遠地驗收紀錄");
    // A staffed remote camp can spend the owning city's stock on actual resupply.
    const city=remote.city, camp=city.facilities.find(c=>c.type==="camp" && distance(c,remote.site)<0.1);
    const builder=remote.builder, rounds=t.specs[builder.type].ammo;
    const stock=city.stock;
    builder.ammo=rounds-4;
    t.simulate(0.02);
    check(builder.ammo>rounds-4 && city.stock<stock,"遠地駐軍使用歸屬城邦庫存補彈");
    const completed=save();
    check(camp && t.cityTrainingFacility(city,"infantry")===camp,"遠地營地也是本城可用訓練工位");

    load(travelSave.snapshot);
    const march=g.cities[travelSave.city].aiFacilityWork;
    check(march.builder?.mode==="campWork" && !march.campPaid &&
      distance(march.builder,travelSave)<.01,"途中讀檔保留同一支施工隊的位置");
    load(paymentSave.snapshot);
    const payingCity=g.cities[paymentSave.city], work=payingCity.aiFacilityWork;
    check(work.campPhase==="build" && work.campPaid && work.builder?.mode==="campWork" &&
      payingCity.stock===paymentSave.snapshot.cities[paymentSave.city].stock,"已付費工程讀檔不得重扣");
    const resumedStock=payingCity.stock;
    const resumedSite={...work.openSite};
    const blocker=g.addUnit("infantry",false,resumedSite.x,resumedSite.z,true);
    const remaining=work.remaining;
    f.updateOpenCampWork(payingCity,remaining+0.05);
    check(work.remaining===remaining && payingCity.stock===resumedStock,
      "敵對陸軍占住現場時停止工程，不重扣施工款");
    blocker.dead=true;
    load(paymentSave.snapshot);
    f.updateOpenCampWork(payingCity,remaining+0.05);
    check(!payingCity.aiFacilityWork && payingCity.stock===resumedStock &&
      payingCity.facilities.some(f=>f.type==="camp" && distance(f,resumedSite)<0.1),"讀檔後在原址完工並只付一次");
    load(completed);

    const cityOwner=g.cities[city.index];
    const patch=cityOwner.facilities.find(c=>c.type==="camp" && distance(c,remote.site)<.1);
    const land = t.cityIsland(cityOwner);
    const nearbyCity = (origin) => g.cities.find(c=>c!==origin && distance(c,origin)<280 &&
      t.cityIsland(c)===t.cityIsland(origin));
    // A remote camp can be on a landmass with only one city. Check warning
    // boundaries at an actual neighboring pair on the map in either case.
    const siteOwner = nearbyCity(cityOwner) ? cityOwner : g.cities.find(nearbyCity);
    const neighbor = nearbyCity(siteOwner);
    const warning = f.campExclusions(siteOwner);
    const defense = warning.circles.some(c=>c.center===neighbor && c.radius>8) &&
      !f.campPointClear(warning,neighbor.x,neighbor.z);
    const waterPoint = g.cities.filter(c=>t.cityIsland(c)===land).map(c=>c.landingPosition)
      .find(p=>p && !t.cityIsland({x:p.x,z:p.z}));
    const water = !!waterPoint && !f.campPointClear(f.campExclusions(cityOwner),waterPoint.x,waterPoint.z);
    check(defense && water,"路線須排除鄰城警戒區與水面");
    const challenger = g.cities.filter(c=>c!==cityOwner)
      .sort((a,b)=>distance(a,patch)-distance(b,patch))[0];
    const existing = f.campExclusions(challenger);
    check(existing.circles.some(c=>c.center===patch && c.radius===12) &&
      !f.campPointClear(existing,patch.x,patch.z),"已取得的地塊不可由另一座城重複登記");

    // Simulate the documented takeover rule through the normal capture function.
    for (const unit of g.units) if (unit.enemy && distance(unit,cityOwner)<13) unit.dead=true;
    f.capture(cityOwner);
    g.selectCity(cityOwner.index);
    const label=document.querySelector("#citytrainingstatus").textContent;
    check(cityOwner.owned && cityOwner.facilities.includes(patch) && label.includes("我方遠地領土") &&
      t.cityTrainingFacility(cityOwner,"infantry")===patch,"城邦易手後營地與地塊同址移交，可繼續使用");
    return {
      near:{city:near.city.name,distance:Math.round(distance(near.site,near.city)),walked:Math.round(near.moved)},
      remote:{city:city.name,distance:Math.round(distance(remote.site,city)),walked:Math.round(remote.moved),
        survey:Math.round(remote.paidAt-remote.surveyAt),build:24,paid:Math.round(paymentSave.debit)},
      defense, water, label, completed, paid:paymentSave.snapshot, travel:travelSave.snapshot,
    };
  });
  for (const key of ["completed", "paid", "travel"]) {
    validate(result[key]);
    delete result[key];
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify(result));
} finally {
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
