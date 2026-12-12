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
  await verifyRecovery(page, false);
  await verifyRecovery(page, true);
  assert.deepEqual(errors,[]);
  console.log("PASS Chromium：盟軍佔城保留同盟，暢通地點實體拖救、維修站內原地接修，歸屬與救援介面正確。");
} finally {
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}

async function verifyRecovery(page, overlap) {
  const initial = await page.evaluate((overlap) => {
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
      const u=g.addUnit("tank",false,target.x+7+i*2,target.z+(overlap ? 4 : 12));
      return Object.assign(u, {target:target.index, mode:"disabled", disabled:true, hp:1});
    });
    const attacker = g.addUnit("tank",true,target.x,target.z);
    attacker.guardCity = ally.index;
    t.occupyForCity(target.index,attacker);
    t.inspectUnit(disabled[0]);
    t.updateHealthBars();
    window.recoveryFixture={disabled,target};
    return {city:target.name,group,held:target.allianceId,begin:disabled.filter(u=>u.disabled).length};
  }, overlap);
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
    const repair = target.facilities.find(f => f.type === "repair");
    const trapped = new Map(disabled.filter(u => Math.hypot(u.x - repair.x, u.z - repair.z) < 3.6)
      .map(u => [u, {x:u.x, z:u.z}]));
    window.recoveryFixture.trapped = trapped;
    const trucks = units.filter(u=>!u.dead && !u.disabled && u.type==="recovery" && u.guardCity===target.index);
    const beforeDispatch = disabled.filter(u => u.disabled).length;
    t.simulate(1/30);
    const assigned=disabled.find(u=>u.beingTowed);
    if(assigned) t.inspectUnit(assigned);
    t.updateHealthBars();
    return {beforeDispatch,trapped:trapped.size,trucks:trucks.length,stock:target.stock,unrepaired:disabled.filter(u=>u.disabled).length,
      offsite:trucks.some(u=>Math.hypot(u.x-disabled[0].x,u.z-disabled[0].z)>2),
      assigned:disabled.findIndex(u=>u.beingTowed),
      panel:document.querySelector("#unitpanel").textContent};
  });
  if (overlap) assert.ok(dispatched.trapped >= 2);
  else assert.equal(dispatched.trapped, 0);
  assert.equal(dispatched.trucks,1);
  assert.equal(dispatched.beforeDispatch,3,"救援站形成時不直接復活戰車");
  if (!overlap) assert.equal(dispatched.unrepaired,3,"還沒靠近傷車時不得直接復原");
  assert.ok(dispatched.stock < 600);
  assert.ok(dispatched.offsite,"有實體拖車出勤，不生成在傷車身上");
  if (!overlap) {
    assert.ok(dispatched.assigned>=0,JSON.stringify(dispatched));
    assert.match(dispatched.panel,/拖救車(?:已出勤|運送中)/);
  }
  const result=await page.evaluate(()=>{
    const t=window.warClash.test, {disabled,target,trapped}=window.recoveryFixture;
    let departedWhileCritical = false;
    let observedRepairs = 0;
    const observedTows = new Set();
    const observedOnSite = new Set();
    for(let i=0;i<2400;i++){
      t.simulate(1/30);
      for(const u of disabled){
        if(u.towing) observedTows.add(u);
        if(!u.disabled && u.hp < u.max*.9){
          observedRepairs++;
          const original = trapped.get(u);
          if (original && u.x === original.x && u.z === original.z) observedOnSite.add(u);
          if(u.mode!=="repair" || u.alliedRepairCity!==target.index) departedWhileCritical = true;
        }
      }
      if(disabled.every(u=>!u.disabled && u.hp>=u.max*.9)) break;
    }
    t.updateHealthBars();
    return {restored:disabled.filter(u=>!u.disabled && !u.enemy && !u.dead).length,
      healed:disabled.filter(u=>u.hp>=u.max*.9).length,
      towed:observedTows.size, onSite:observedOnSite.size,
      assisted:new Set([...observedTows, ...observedOnSite]).size,
      departedWhileCritical, observedRepairs};
  });
  assert.equal(result.assisted,3,"每輛車都須實際拖救或在原座標接修");
  if (overlap) assert.ok(result.onSite >= 2, JSON.stringify(result));
  else assert.equal(result.towed,3,"維修站外的失能車都須實際掛接拖救");
  assert.equal(result.restored,3,"三部失能車都由救援車拖回");
  assert.equal(result.healed,3,"不是只恢復 12% 動力，三部都繼續修到至少九成耐久");
  assert.ok(result.observedRepairs>0);
  assert.equal(result.departedWhileCritical,false,"重傷時不被送回玩家基地");
}
