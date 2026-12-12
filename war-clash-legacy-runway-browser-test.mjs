import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";
const server=createStaticServer();
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const browser=await chromium.launch({executablePath:process.env.CHROME||undefined,
  args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try {
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/simulation-tests.js",r=>r.fulfill({contentType:"text/javascript",body:""}));
  await page.goto(`http://127.0.0.1:${server.address().port}/?selftest`,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>window.warClash?.test);
  await page.evaluate(()=>window.warClash.test.clear());
  await page.locator("#homeview").click();
  await page.mouse.move(700,420);
  await page.mouse.down({button:"right"});
  await page.mouse.move(700,130,{steps:5});
  await page.mouse.up({button:"right"});
  const probe=await page.evaluate(()=>{
    const g=window.warClash,w=g.test;
    const p=w.screenAt(-182,93);
    return {layout:g.campaignLayout, centerDry:w.landAt(-182,93), wetPointDry:w.landAt(-180.7,104),
      blocked:w.placementIssue("airfield",-182,93), screen:p,
      visible:document.elementFromPoint(p.x,p.y)===g.renderer.domElement, cover:document.elementFromPoint(p.x,p.y)?.outerHTML.slice(0,200)};
  });
  assert.equal(probe.layout,"legacy");
  assert.ok(probe.centerDry && !probe.wetPointDry);
  assert.match(probe.blocked,/整條跑道/);
  assert.equal(probe.visible,true,JSON.stringify(probe));
  await page.locator('#cards [data-item="airfield"]').click();
  await page.mouse.move(probe.screen.x,probe.screen.y);
  await page.waitForFunction(()=>document.querySelector("#dockhint").textContent.includes("整條跑道"));
  await page.mouse.click(probe.screen.x,probe.screen.y);
  const count=()=>page.evaluate(()=>window.warClash.buildings.filter(b=>b.type==="airfield").length);
  assert.equal(await count(),0);
  const p=await page.evaluate(()=>{
    const g=window.warClash,w=g.test;
    for(let dx=-44;dx<=44;dx++)for(let dz=-44;dz<=44;dz++){
      const x=w.base.x+dx,z=w.base.z+dz;
      if(w.placementIssue("airfield",x,z))continue;
      const p=w.screenAt(x,z);
      if(p.x>360&&p.x<1010&&p.y>130&&p.y<640&&document.elementFromPoint(p.x,p.y)===g.renderer.domElement)return p;
    }
    return null;
  });
  assert.ok(p);
  await page.mouse.move(p.x,p.y);
  await page.waitForFunction(()=>document.querySelector("#dockhint").textContent.includes("可建造"));
  await page.mouse.click(p.x,p.y);
  assert.equal(await count(),1);
  assert.deepEqual(errors,[]);
  console.log("PASS：舊群島跑道孔洞反例先顯示禁止再拒絕施工，合法內陸地點仍可用一般工具建造。");
}finally{await browser.close();await new Promise(r=>server.close(r));}
