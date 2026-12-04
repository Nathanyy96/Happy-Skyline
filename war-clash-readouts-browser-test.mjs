import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";
const server = createStaticServer();
let browser;
try {
  await new Promise((resolve,reject) => { server.once("error",reject); server.listen(0,"127.0.0.1",resolve); });
  browser=await chromium.launch({executablePath:process.env.CHROME||undefined,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];
  page.on("pageerror",(error)=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`);
  await page.waitForFunction(()=>!!window.warClash?.test);
  await page.evaluate(()=>{
    const g=window.warClash,t=g.test;
    t.clear();
    for(const city of g.cities){ city.owned=false; city.allianceId=undefined; }
    for(const city of g.cities.slice(0,2)) if(!t.joinPlayerAlliance(city)) throw new Error("測試結盟未完成");
  });
  await page.locator('[data-tab="alliance"]').click();
  const dev=page.locator('[data-ally-action="ally-nukesub"]');
  await dev.getByText("付款 $900 即時解鎖並交付 3 艘").waitFor();
  const before=Number((await page.locator("#money").textContent()).replaceAll(/[^0-9]/g,""));
  await dev.click();
  const after=Number((await page.locator("#money").textContent()).replaceAll(/[^0-9]/g,""));
  assert.equal(before-after,900);
  await dev.getByText("科技已解鎖 · 攻擊型 1／戰略型 1／盟軍共用 1").waitFor();
  await page.locator('[data-tab="units"]').click();
  const ssbn=page.locator('[data-item="ssbn"]');
  await ssbn.getByText("科技已解鎖 · 生產需可用軍事港口").waitFor();
  assert.doesNotMatch(await ssbn.textContent(),/解鎖條件/);
  await page.evaluate(()=>{
    const g=window.warClash,t=g.test;
    const ship=g.units.find((u)=>!u.enemy&&u.type==="ssbn");
    t.addBuilding("port",ship.x+10,ship.z);
    t.addBuilding("power",ship.x-2,ship.z-40);
  });
  await page.locator('[data-tab="alliance"]').click();
  await page.locator('[data-tab="units"]').click();
  await ssbn.getByText("科技已解鎖 · 可於港口生產").waitFor();
  await ssbn.click();
  assert.match(await page.locator("#traininginfo").textContent(), /戰略彈道飛彈核潛艦/);
  assert.deepEqual(errors,[]);
  console.log("PASS Chromium：開發卡付款即時入帳；三艘列入編制；缺港與科技解鎖分開；有港後可排入戰略型生產。");
} finally {
  await browser?.close();
  await new Promise((resolve)=>server.close(resolve));
}
