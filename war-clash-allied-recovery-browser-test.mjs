import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

const server = createStaticServer();
await new Promise((resolve,reject) => {
  server.once("error",reject);
  server.listen(0,"127.0.0.1",resolve);
});
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.CHROME || undefined,
    args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(() => !!window.warClash?.test);
  const initial = await page.evaluate(() => {
    const g = window.warClash, t = g.test;
    t.clear();
    for (const u of g.units) u.dead = true;
    const land = t.cityIsland(t.base);
    const [ally, target] = g.cities.filter(c => c.index > 0 && t.cityIsland(c) === land);
    for (const c of [ally,target]) {c.owned=false;c.allianceId=null;c.autonomous=false;c.uprising=false;c.abandoned=false;}
    t.joinPlayerAlliance(ally);
    const group = t.saveState().playerAlliance;
    for(const c of [ally,target]) { c.facilities = []; c.stock = 600; }
    // The closer row is occupied by the repair center installed on capture.
    const disabled = Array.from({length:3},(_,i) => {
      const u=g.addUnit("tank",false,target.x+7+i*2,target.z+12);
      return Object.assign(u, {target:target.index, mode:"disabled", disabled:true, hp:1});
    });
    const attacker = g.addUnit("tank",true,target.x,target.z);
    attacker.guardCity = ally.index;
    t.occupyForCity(target.index,attacker);
    t.inspectUnit(disabled[0]);
    t.updateHealthBars();
    window.recoveryFixture={disabled,target};
    return {city:target.name,group,held:target.allianceId,begin:disabled.filter(u=>u.disabled).length};
  });
  assert.equal(initial.group,initial.held,"盟軍佔領後不能被錯誤退出原同盟");
  assert.equal(initial.begin,3);
  assert.match(await page.locator("#unit-origin").innerText(),/玩家部隊.*歸屬：我方指揮中心/);
  assert.match(await page.locator("#unitpanel").innerText(),/失能，等待拖救/);
  assert.match(await page.locator("#unitpanel").innerText(),new RegExp(`目標：${initial.city}`));
  const dispatched=await page.evaluate(() => {
    const {test:t,units} = window.warClash;
    const {target,disabled} = window.recoveryFixture;
    t.advanceDiplomacyClockForTest(5);
    t.updateReserveGarrisons();
    const trucks = units.filter(u=>!u.dead && !u.disabled && u.type==="recovery" && u.guardCity===target.index);
    t.simulate(1/30);
    const assigned=disabled.find(u=>u.beingTowed);
    if(assigned) t.inspectUnit(assigned);
    t.updateHealthBars();
    return {trucks:trucks.length,stock:target.stock,unrepaired:disabled.filter(u=>u.disabled).length,
      offsite:trucks.some(u=>Math.hypot(u.x-disabled[0].x,u.z-disabled[0].z)>2),
      assigned:disabled.findIndex(u=>u.beingTowed),
      panel:document.querySelector("#unitpanel").textContent};
  });
  assert.equal(dispatched.trucks,1);
  assert.equal(dispatched.unrepaired,3,"剛派車不能直接讓戰車復活");
  assert.ok(dispatched.stock < 600);
  assert.ok(dispatched.offsite,"有實體拖車出勤，不生成在傷車身上");
  assert.ok(dispatched.assigned>=0,JSON.stringify(dispatched));
  assert.match(dispatched.panel,/拖救車(?:已出勤|運送中)/);
  const result=await page.evaluate(()=>{
    const t=window.warClash.test, {disabled,target}=window.recoveryFixture;
    let departedWhileCritical = false;
    let observedRepairs = 0;
    const observedTows = new Set();
    for(let i=0;i<2400;i++){
      t.simulate(1/30);
      for(const u of disabled){
        if(u.towing) observedTows.add(u);
        if(!u.disabled && u.hp < u.max*.9){
          observedRepairs++;
          if(u.mode!=="repair" || u.alliedRepairCity!==target.index) departedWhileCritical = true;
        }
      }
      if(disabled.every(u=>!u.disabled && u.hp>=u.max*.9)) break;
    }
    t.updateHealthBars();
    return {restored:disabled.filter(u=>!u.disabled && !u.enemy && !u.dead).length,
      healed:disabled.filter(u=>u.hp>=u.max*.9).length,
      towed:observedTows.size,
      departedWhileCritical, observedRepairs};
  });
  assert.equal(result.towed,3,"三部失能車都須實際掛接拖救");
  assert.equal(result.restored,3,"三部失能車都由救援車拖回");
  assert.equal(result.healed,3,"不是只恢復 12% 動力，三部都繼續修到至少九成耐久");
  assert.ok(result.observedRepairs>0);
  assert.equal(result.departedWhileCritical,false,"重傷時不被送回玩家基地");
  assert.deepEqual(errors,[]);
  console.log("PASS Chromium：盟軍佔城保留同盟，三輛戰車依序實體拖救，歸屬/任務/救援介面正確。");
} finally {
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
