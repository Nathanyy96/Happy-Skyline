import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";
const server=createStaticServer();
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const browser=await chromium.launch({executablePath:process.env.CHROME||undefined,
  args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try {
  const page=await browser.newPage({viewport:{width:1440,height:1000},acceptDownloads:true});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/simulation-tests.js",r=>r.fulfill({contentType:"text/javascript",body:""}));
  await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>window.warClash?.test);
  const aircraft=(calibrate=false)=>page.evaluate(calibrate=>{
    const g=window.warClash,w=g.test;
    if(calibrate) {
      w.clear(); w.setRaidsAllowed(false); w.setAutoGarrison(false); w.setAutoMuster(false);
      const c=g.cities[0];c.owned=true;c.abandoned=false;c.uprising=false;
      const a=c.airBase, b=c.harborOutpost.berth;
      const ship=w.addUnit("carrier",false,b.x,b.z,true);
      ship.mesh.rotation.y=0.85;
      const j=w.addUnit("jet",false,a.x+38,a.z,true);
      const k=w.addUnit("interceptor",false,b.x+30,b.z,true);
      Object.assign(j,{rtb:true,fuel:45,ammo:12});
      Object.assign(k,{rtb:true,fuel:41,ammo:12,launchCarrier:ship});
      for(let i=0;i<300;i++){
        w.simulate(1/30);
        if(j.flightState==="landing" && k.flightState==="landing" &&
            j.altitude<9 && k.altitude<9) break;
      }
      const construction=w.addBuilding("airfield",w.base.x-20,w.base.z);
      const heli=w.addUnit("heli",false,construction.x,construction.z,true);
      w.startAirportDeparture(heli,w.nearestAirBase(heli));
      w.simulate(1/30);
    }
    return ["jet","interceptor","heli"].map(kind=>{
      const u=g.units.find(v=>v.type===kind&&!v.enemy),op=u.airOperation;
      return {type:u.type,phase:u.flightState,altitude:u.altitude,x:u.x,z:u.z,
        rtb:!!u.rtb,fuel:u.fuel,elapsed:op?.elapsed,site:op?.airport?.cityIndex,
        deck:op?.airport?.ref?.type,carrierYaw:op?.airport?.ref?.mesh?.rotation.y,
        link:op?.airport?.isCarrier?u.launchCarrier===op.airport.ref:undefined};
    });
  },calibrate);
  const before=await aircraft(true);
  console.log("已建立待匯出的進場與起飛狀態。");
  assert.ok(before.slice(0,2).every(a=>a.phase==="landing"&&a.altitude<9));
  assert.equal(before[2].phase,"takeoff");
  assert.equal(before[2].deck,"airfield");
  assert.equal(before[1].link,true);
  const exp=page.locator("#exportcampaign");
  if(!await exp.isVisible()) await page.locator("#logisticstoggle").click();
  await exp.click();
  const dialog=page.getByRole("dialog",{name:"戰役備份已準備好"});
  const href=await dialog.getByRole("link",{name:"下載目前戰役"}).getAttribute("href");
  const contents=await page.evaluate(href=>fetch(href).then(r=>r.text()),href);
  console.log("已取得實際匯出檔。");
  await dialog.getByRole("button",{name:"關閉",exact:true}).click();
  const contract=await page.evaluate(async text=>{
    const {readCampaignFile}=await import("./campaign-file.js");
    const actual=JSON.parse(text);
    const plane=(s,k="jet")=>s.units.find(u=>u.type===k&&!u.enemy);
    const clean=readCampaignFile(text);
    const badCases=[v=>v.elapsed=999,v=>v.index=999,v=>v.phase="prototype",
      v=>v.altitude=11,v=>v.rtb="yes",v=>{v.kind="airfield";v.index=0;},v=>v.initialAltitude=0,
      v=>v.fromCenter=true];
    const stripped=badCases.map(change=>{
      const b=structuredClone(actual);
      change(plane(b.campaign).aircraftOperation);
      return !plane(readCampaignFile(JSON.stringify(b))).aircraftOperation;
    });
    const extra=structuredClone(actual);
    plane(extra.campaign).aircraftOperation.untrusted="ignore";
    const legacy=structuredClone(actual);
    for(const u of legacy.campaign.units){delete u.aircraftOperation;delete u.carrierYaw;}
    const invalidYaw=structuredClone(actual);
    invalidYaw.campaign.units.find(u=>u.type==="carrier").carrierYaw=99;
    return {
      stripped,
      validSite:plane(clean)?.aircraftOperation?.kind,
      validCarrier:plane(clean,"interceptor")?.aircraftOperation?.kind,
      validConstruction:plane(clean,"heli")?.aircraftOperation?.kind,
      validYaw:clean.units.find(u=>u.type==="carrier").carrierYaw,
      cleanExtra:plane(readCampaignFile(JSON.stringify(extra))).aircraftOperation.untrusted==null,
      cleanLegacy:!plane(readCampaignFile(JSON.stringify(legacy))).aircraftOperation,
      cleanYaw:readCampaignFile(JSON.stringify(invalidYaw)).units.find(u=>u.type==="carrier").carrierYaw==null,
    };
  },contents);
  assert.deepEqual(contract,{stripped:Array(8).fill(true),validSite:"city",validCarrier:"carrier",validConstruction:"airfield",
    validYaw:before[1].carrierYaw,cleanExtra:true,cleanLegacy:true,cleanYaw:true});
  const input=page.locator('input[type=file][accept*=json]');
  await input.setInputFiles({name:"air-resume-portable.json",mimeType:"application/json",buffer:Buffer.from(contents)});
  console.log("已交付備份檔給瀏覽器還原。");
  await Promise.all([page.waitForNavigation({waitUntil:"domcontentloaded",timeout:90000}),
    page.getByRole("button",{name:"確認還原",exact:true}).click()]);
  // selftest 的模擬本機儲存不會跨頁保留；用一般網址從剛才還原的真實 localStorage 開啟。
  await page.goto(new URL("/",page.url()).href,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>!!window.warClash,undefined,{timeout:90000});
  const after=await aircraft();
  console.log("已讀取重新載入的戰役。");
  assert.deepEqual(after,before,"已下載的備份檔經正常匯入後，飛行狀態、航母參照及高度須完全保留");
  await page.locator("#begin").click();
  await page.waitForFunction(prev=>{
    const g=window.warClash;
    return prev.every((a,i)=>{
      const unit=g.units.find(u=>!u.enemy&&u.type===a.type);
      return i===2 ? unit.flightState==="takeoff" && unit.altitude>a.altitude :
        unit.flightState==="landing" && unit.altitude<a.altitude;
    });
  },after,{timeout:30000});
  assert.deepEqual(errors,[]);
  console.log("PASS：真實匯出檔與還原確認保留城市及航母進場高度、原擇機場、返航狀態；舊檔與八種不合法階段安全相容。");
}finally{await browser.close();await new Promise(r=>server.close(r));}
