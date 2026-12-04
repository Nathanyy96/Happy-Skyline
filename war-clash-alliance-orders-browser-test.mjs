import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";
const server = createStaticServer();
let browser;
try {
  await new Promise((resolve,reject)=>{server.once("error",reject); server.listen(0,"127.0.0.1",resolve);});
  browser = await chromium.launch({executablePath:process.env.CHROME || undefined,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  const url=`http://127.0.0.1:${server.address().port}/?selftest&world`;
  await page.goto(url,{waitUntil:"domcontentloaded",timeout:90000});
  await page.waitForFunction(()=>!!window.warClash?.test);
  const [firstChoice, desired] = await page.evaluate(()=>{
    const g=window.warClash,t=g.test;
    t.clear();
    const ally=g.cities[0];
    t.joinPlayerAlliance(ally);
    const nearby=g.cities.filter(c=>c!==ally&&c._island===ally._island).slice(0,2);
    for (const target of nearby) Object.assign(target,{owned:false,allianceId:undefined,sharedBy:null});
    for(let i=0;i<9;i++) {
      Object.assign(g.addUnit("tank",true,ally.x+i,ally.z+5,true),{guardCity:ally.index,mode:"guard"});
      Object.assign(g.addUnit("tank",false,t.base.x+i,t.base.z+5,true),{mode:"idle"});
    }
    g.selectCity(nearby[0].index);
    return nearby.map(c=>c.index);
  });
  await page.locator('[data-tab="alliance"]').click();
  await page.locator('[data-ally-action="ally-assist"]').click();
  const dialog=page.locator("dialog.allied-war-dialog[open]");
  assert.equal(await dialog.locator("select").inputValue(),"");
  assert.equal(await dialog.locator("[data-join]").isDisabled(),true);
  assert.equal(await page.evaluate(()=>window.warClash.units.filter(u=>u.allyTroop).length),0);
  await dialog.getByRole("button",{name:"取消"}).click();
  await page.locator('[data-ally-action="ally-joint"]').click();
  assert.equal(await dialog.locator("select").inputValue(),"");
  await dialog.locator("select").selectOption(String(desired));
  await dialog.locator("[data-joint]").click();
  const forward=await page.evaluate(()=>window.warClash.units.filter(u=>u.allyTroop).map(u=>u.target));
  assert.ok(forward.includes(desired));
  assert.ok(!forward.includes(firstChoice));
  console.log("PASS 選單助攻先選目標；共同佔領派往手選城市，而非地圖當前選取城。");
  // 共管軍數量與支援彈窗在兩套隔離的遊戲狀態測試。
  await page.evaluate(()=>{
    const g=window.warClash,t=g.test;
    t.clear();t.joinPlayerAlliance(g.cities[0]);
    for(let i=0;i<10;i++) Object.assign(g.addUnit("tank",false,t.base.x+i,t.base.z+5,true),{mode:"idle"});
  });
  await page.locator('[data-tab="alliance"]').click();
  await page.locator('[data-ally-action="ally-reserve-commit"]').click();
  await page.locator("#allied-reserve-count").selectOption("2");
  await page.locator("#allied-reserve-confirm").click();
  assert.equal(await page.evaluate(()=>window.warClash.units.filter(u=>!u.enemy&&u.alliedReserve).length),2);
  console.log("PASS 可只編入兩支共管軍，不會填滿上限。");
  const incoming=async ()=>{
    return page.evaluate(()=>{
      const g=window.warClash,t=g.test;
      t.clear();
      const ally=g.cities[0], hostile=g.cities[2];
      t.joinPlayerAlliance(ally);
      t.setRaidsAllowed(true);
      Object.assign(hostile,{owned:false,allianceId:undefined});
      t.stageDefenseAttackForTest(hostile.index,ally.index);
      t.updateAllianceDefense(true);
      Object.assign(g.addUnit("attackheli",false,t.base.x,t.base.z,true),{mode:"idle"});
      return { id: ally.index, state: JSON.parse(t.serializedCampaign()), hidden: document.querySelector("#allydefenseinvite").hidden };
    });
  };
  const incomingFirst=await incoming();
  const panel=page.locator("#allydefenseinvite");
  assert.equal(incomingFirst.hidden,false,JSON.stringify({calls:incomingFirst.state.alliedDefenseCalls, front:incomingFirst.state.rivalMissions,
    playerAlliance:incomingFirst.state.playerAlliance, city:incomingFirst.state.cities[0].allianceId, owned:incomingFirst.state.cities[0].owned}));
  await panel.waitFor({state:"visible"});
  assert.match(await panel.textContent(),/盟城求援/);
  await page.locator("#allydefense-decline").click();
  await panel.waitFor({state:"hidden"});
  assert.equal(await page.evaluate(()=>window.warClash.units.some(u=>!u.enemy&&u.guardCity===0)),false);
  const {id:aid}=await incoming();
  await page.locator("#allydefense-locate").click();
  assert.equal(await page.locator("#targetcity").inputValue(),String(aid));
  await page.locator("#allydefense-accept").click();
  assert.equal(await page.evaluate((id)=>window.warClash.units.some(u=>!u.enemy&&u.type==="attackheli"&&u.guardCity===id),aid),true);
  await panel.waitFor({state:"hidden"});
  assert.deepEqual(errors,[]);
  console.log("PASS AI 盟城受攻彈出通知；可定位、婉拒或派兵，支援精確指向求援城。");
} finally {
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
