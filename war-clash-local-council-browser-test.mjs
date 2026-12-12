import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

const server = createStaticServer();
await new Promise((resolve, reject) => {server.once("error", reject); server.listen(0,"127.0.0.1",resolve);});
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.CHROME || undefined,
    args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  const errors = [];
  page.on("pageerror",(error)=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`,{waitUntil:"domcontentloaded",timeout:90000});
  await page.waitForFunction(()=>!!window.warClash?.test);
  const occupied = await page.evaluate(()=>{
    const g=window.warClash;
    g.test.clear();
    const home=g.test.cityIsland(g.test.base);
    const chosen=g.cities.filter((city)=>g.test.cityIsland(city)===home).slice(0,10);
    // 保留一座中立城，避免測試中的十城勝利觸發建議重新開局的遮罩。
    const neutral=g.cities.findLast((city)=>!chosen.includes(city));
    Object.assign(neutral,{owned:false,allianceId:undefined,stock:0,reserveRoster:[]});
    for(const city of chosen) {
      Object.assign(city,{owned:false,allianceId:undefined,hp:1,fort:0,stock:0,reserveRoster:[]});
      for(let i=0;i<3;i++) Object.assign(g.addUnit("tank",false,city.x-4+i*2,city.z+3),
        {mode:"attack",target:city.index,ammo:30});
    }
    for(let i=0;i<40 && chosen.some((city)=>!city.owned);i++)g.test.simulate(0.25);
    if(chosen.some((city)=>!city.owned)) throw Error("未完成佔領：" +
      chosen.filter((city)=>!city.owned).map((city)=>`${city.name}（${city.hp}）`).join("、"));
    for(const city of chosen) city.stock=500;
    return chosen.map((city)=>({index:city.index,name:city.name}));
  });
  assert.equal(occupied.length,10);
  page.on("dialog", (dialog)=>dialog.accept());
  const [first, outpost, ...promoted] = occupied;
  await page.evaluate((index)=>window.warClash.selectCity(index),first.index);
  await page.locator("#autonomous").click();
  await page.evaluate((index)=>window.warClash.selectCity(index),outpost.index);
  await page.locator("#outpost").click();
  await page.locator('[data-tab="alliance"]').click();
  assert.match(await page.locator("#dockfilters").textContent(),/自治城市 1 座（各 0.5 票）/);
  assert.match(await page.locator("#dockfilters").textContent(),/佔領／據點 \d+（無票）/);
  await page.locator('[data-ally-action="ally-local-council"]').click();
  const local=page.locator("#alliance-vote-dialog");
  assert.equal(await local.locator("#alliance-vote-title").textContent(),"本地議會");
  assert.match(await local.locator("#alliance-vote-body").textContent(), /名冊票數：1.5 票/);
  await local.locator("#av-cancel").click();
  for(const city of promoted) {
    await page.evaluate((index)=>window.warClash.selectCity(index),city.index);
    await page.locator("#autonomous").click();
    await page.locator("#elevateally").click();
    await page.locator("#action-confirm-yes").click();
    assert.equal(await page.evaluate((index)=>{
      const c=window.warClash.cities[index];
      return !c.owned && !c.autonomous && c.elevatedAlly && c.allianceId!=null;
    },city.index),true);
  }
  assert.equal(await page.locator('[data-ally-action="ally-local-council"]').count(),0);
  assert.match(await page.locator("#dockfilters").textContent(), /含附屬獨立 8/);
  await page.evaluate((index)=>window.warClash.selectCity(index),first.index);
  for (const key of ["ally-vote-attack","ally-vote-gov","ally-vote-leader","ally-request-defense","ally-assist","ally-joint"]) {
    assert.equal(await page.locator(`[data-ally-action="${key}"]`).isDisabled(),false,key);
  }
  await page.evaluate((index)=>window.warClash.selectCity(index),promoted.at(-1).index);
  await page.locator("#elevateally").click();
  assert.match(await local.locator("#alliance-vote-title").textContent(),/強制降格/);
  await local.locator('[data-vote-opt="keep"]').click();
  assert.match(await local.locator('[data-vote-opt="keep"]').textContent(),/1 票/);
  await local.locator("#av-cancel").click();
  await page.setViewportSize({width:390,height:844});
  await page.locator('[data-ally-action="ally-active-vote"]').click();
  assert.match(await local.locator('[data-vote-opt="keep"]').textContent(),/1 票/);
  assert.deepEqual(errors,[]);
  console.log("PASS Chromium：佔領／據點零票、自治半票、八座附屬獨立城市直接結盟，並從手機尺寸重開降格投票。");
} finally {
  await browser?.close();
  await new Promise((resolve)=>server.close(resolve));
}
