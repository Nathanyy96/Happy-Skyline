import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";
const server=createStaticServer();
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const browser=await chromium.launch({executablePath:process.env.CHROME||undefined,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try {
  for(const width of [1440,390]){
    const page=await browser.newPage({viewport:{width,height:844},hasTouch:width===390});
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`,{waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>!!window.warClash?.test);
    await page.evaluate(()=>{window.warClash.test.clear();window.warClash.test.setAutoMuster(false);});
    if(width===390) await page.locator("#logisticstoggle").tap();
    if(await page.locator("#autobuild").innerText()==="自動配置：關") await page.locator("#autobuild").click();
    const setup=async(type)=>{
      await page.locator(`#cards [data-item="${type}"]`).click();
      await page.waitForFunction(t=>window.warClash.buildings.some(b=>b.type===t),type);
    };
    const runTicks=async(n)=>page.evaluate(n=>{
      const t=window.warClash.test; for(let i=0;i<n;i++)t.simulate(0.5);
      return window.warClash.units.filter(u=>!u.dead&&!u.enemy).length;
    },n);
    const info=page.locator("#traininginfo");
    await setup("camp");
    await page.locator("#quickarmy").click();
    await page.waitForFunction(()=>document.querySelector("#traininginfo").textContent.includes("暫停：需要兵工廠"));
    const initial=await runTicks(40);
    await setup("power");
    await setup("factory");
    assert.equal(await runTicks(86),initial+3);
    await page.waitForFunction(()=>document.querySelector("#traininginfo").textContent.includes("暫停：需要前線補給站"));
    await setup("supply");
    assert.equal(await runTicks(30),initial+4);
    await page.waitForFunction(()=>document.querySelector("#traininginfo").hidden);
    assert.equal(await info.count(),1);
    assert.deepEqual(errors,[]);
    console.log(`PASS Chromium ${width}px：顯示缺少設施、自動恢復，先遣隊 4 支順利部署。`);
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
