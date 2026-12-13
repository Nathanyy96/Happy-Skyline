import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";
const game = await readFile(process.env.WAR_BASELINE_GAME ?? new URL("./dist/war-clash/game.js", import.meta.url),"utf8");
const server = createStaticServer();
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const browser = await chromium.launch({executablePath:process.env.CHROME||undefined,
  args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try {
  for(const width of (process.env.WAR_BASELINE_GAME?[1440]:process.env.WIDTH?[Number(process.env.WIDTH)]:[1440,390])){
    const mobile=width===390;
    const page=await browser.newPage({viewport:{width,height:mobile?844:900},isMobile:mobile,hasTouch:mobile});
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    // 讀取總部螢幕位置；實際操作使用畫布點擊／觸控。
    await page.route("**/game.js",route=>route.fulfill({contentType:"text/javascript",body:game+`
window.hqPanelRepro = () => {
  const hq=buildings.find(b=>b.type==="hq");
  const p=new THREE.Vector3(hq.x,0,hq.z).project(camera);
  return {x:(p.x+1)*innerWidth/2,y:(1-p.y)*innerHeight/2,time};
};`}));
    await page.goto(`http://127.0.0.1:${server.address().port}/?world`,{waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>Boolean(window.hqPanelRepro));
    const press=async id=>mobile?page.locator(id).tap():page.locator(id).click();
    if(await page.locator("#begin").isVisible()) await press("#begin");
    await press("#homeview");
    const target=()=>page.evaluate(()=>{
      const p=window.hqPanelRepro(), el=document.elementFromPoint(p.x,p.y);
      return {...p,element:el?.tagName,id:el?.id};
    });
    let hq=await target();
    if(hq.id==="strategic-map"){
      await press("#maptoggle");
      hq=await target();
    }
    if(mobile && hq.element!=="CANVAS"){
      await press("#viewporttoggle");
      hq=await target();
    }
    assert.ok(hq.element==="CANVAS"&&hq.id!=="strategic-map",JSON.stringify(hq));
    if(mobile) await page.touchscreen.tap(hq.x,hq.y);
    else await page.mouse.click(hq.x,hq.y);
    const observed=await page.evaluate(()=>({
      panel:!document.querySelector("#buildingpanel").hidden,
      name:document.querySelector("#bp-name").textContent,
      rebuild:document.querySelector("#bp-rebuild").hidden,
      rebuildDisabled:document.querySelector("#bp-rebuild").disabled,
      move:document.querySelector("#bp-move").disabled,
      demolish:document.querySelector("#bp-demolish").disabled,
    }));
    console.log(JSON.stringify({width,hq,observed,errors}));
    assert.deepEqual(errors,[]);
    assert.ok(observed.panel&&observed.rebuild&&observed.rebuildDisabled&&observed.move&&observed.demolish);
    assert.match(observed.name,/總部|指揮中心/);
    await page.waitForFunction(start=>window.hqPanelRepro().time>start+0.5,hq.time);
    assert.deepEqual(errors,[]);
    await page.close();
  }
}finally{await browser.close();await new Promise(r=>server.close(r));}
