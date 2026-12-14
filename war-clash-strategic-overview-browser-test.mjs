import assert from "node:assert/strict";
import fs from "node:fs";
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const {createStaticServer}=await import("./dist/war-clash/server.js");
const source=fs.readFileSync("dist/war-clash/game.js","utf8");
const server=createStaticServer();await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
const browser=await chromium.launch({executablePath:process.env.CHROME,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]}); 
try {
 for(const touch of [false,true]){
 const context=await browser.newContext({viewport:touch?{width:390,height:844}:{width:1365,height:900},hasTouch:touch,isMobile:touch});
 const page=await context.newPage(),errs=[];page.on("pageerror",e=>errs.push(String(e)));
 await page.route("**/game.js",route=>route.fulfill({contentType:"application/javascript",body:source+`
 window.mapPinsProbe=()=>({now:time,overviewActive,zoom,selection:cities[selected]?.name,pins:strategicCityPins?.visible?strategicCityPins.count:0,
 labels:document.querySelectorAll(".city-label").length, cityMeshes:cities.filter(c=>c.mesh.parent===scene&&c.mesh.visible).length, 
 sun:sun.castShadow,vegetation:vegetationBatches.some(b=>b.visible), quality:$("#quality").textContent,
 markerCount:overviewUnitMarks?.count??0});
 `}));
 const click=async l=>touch?await l.tap({timeout:20000}):await l.click({timeout:20000});
 const get=()=>page.evaluate(()=>window.mapPinsProbe());
 const take=page.locator("#begin"), world=page.locator("#overview"), city=page.locator("#targetcity"), focus=page.locator("#focuscity");
 await page.goto("http://127.0.0.1:"+server.address().port+"/?world",{waitUntil:"domcontentloaded"});
 await take.waitFor({timeout:45000});await page.waitForFunction(()=>!!window.mapPinsProbe);
 await click(take);await page.waitForFunction(()=>mapPinsProbe().cityMeshes>0);
 const before=await get();
 await click(world);await page.waitForFunction(()=>mapPinsProbe().pins===84);
 assert.equal(await city.locator("option").count(),84);
 const wide=await get();
 assert.equal(wide.cityMeshes,0);assert.equal(wide.sun,true);assert.equal(wide.vegetation,false);assert.match(wide.quality,/^畫質：自動/);
 assert.ok(wide.labels>=84);
 // 以真正的選城控制選定目標，再用定位按鈕返回近景，不程式化改視角。
 if(touch){
   await click(page.locator("#homeview"));
 } else {
   const target=(await city.locator("option").filter({hasText:"赤岩首府"}).first().getAttribute("value"));
   await city.selectOption(target);
   await click(focus);
 }
 await page.waitForFunction(()=>{const s=mapPinsProbe();return !s.overviewActive&&s.cityMeshes>0&&s.pins===0&&s.sun&&s.vegetation;});
 const landed=await get();
 if(!touch) assert.equal(landed.selection, "赤岩首府");
 assert.ok(landed.now>=wide.now&&wide.now>=before.now);
 assert.deepEqual(errs,[]);
 console.log(JSON.stringify({touch,before,wide,landed,errors:errs}));
 await context.close();
 }
} finally{await browser.close();await new Promise(ok=>server.close(ok));}
