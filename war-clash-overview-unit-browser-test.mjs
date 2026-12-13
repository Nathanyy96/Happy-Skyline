import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {chromium} from "playwright";
import {createStaticServer} from "./dist/war-clash/server.js";
const source=await readFile(new URL("./dist/war-clash/game.js",import.meta.url),"utf8");
const browser=await chromium.launch({executablePath:process.env.CHROME||undefined,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const server=createStaticServer();
await new Promise(r=>server.listen(0,"127.0.0.1",r));
try {
  for(const width of [1440,390]){
    const page=await browser.newPage({viewport:{width,height:width===390?844:900},hasTouch:width===390,isMobile:width===390});
    const errors=[];
    page.on("pageerror",e=>{errors.push(e.message);console.error(e.stack);});
    await page.addInitScript(()=>{localStorage.setItem("warclash-show-idle","1");localStorage.setItem("warclash-quality","2");});
    // 只建立獨立測試局與唯讀觀察；互動使用實際按鈕和畫布。
    await page.route("**/game.js",r=>r.fulfill({contentType:"text/javascript",body:source+`
let overviewAcceptanceUnit;
window.stageOverviewAcceptance = () => {
  overviewAcceptanceUnit=units.find(u=>!u.enemy&&!u.dead&&u.type==="tank");
};
window.overviewAcceptanceState = () => {
  const u=overviewAcceptanceUnit;
  if(!u)return null;
  const {x,y}=u.mesh.position.clone().add(new THREE.Vector3(0,1.5,0)).project(camera);
  return {overview:overviewActive,zoom,mode:u.mode,id:units.indexOf(u),x:u.x,z:u.z,
    unitVisible:u.tacticalVisible,markCount:overviewUnitMarks?.count??0,
    parts:u.mesh.children.filter(x=>x.isMesh&&x.visible).length,
    bars:healthBackgrounds.count,unitPanelOpen:!unitPanel.hidden&&inspected===u,
    hit:[innerWidth*(x+1)/2,innerHeight*(1-y)/2]};
};`}));
    await page.goto("http://127.0.0.1:"+server.address().port+"/?world",{waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>Boolean(window.overviewAcceptanceState));
    const press=async (id)=>{
      const node=page.locator(id);
      if(width===390)await node.tap();else await node.click();
    };
    if(await page.locator("#begin").isVisible())await press("#begin");
    await page.evaluate(()=>window.stageOverviewAcceptance());
    await press("#overview");
    await page.waitForFunction(()=>{const q=window.overviewAcceptanceState();return !!q&&q.overview&&q.markCount>0&&q.parts===0&&q.bars===0;});
    const far=await page.evaluate(()=>window.overviewAcceptanceState());
    assert.ok(far.unitVisible&&far.zoom>2200);
    await press("#homeview");
    try {
      await page.waitForFunction(()=>{const q=window.overviewAcceptanceState();return !q.overview&&q.zoom<300&&q.markCount===0&&q.parts>0&&q.bars>0;});
    } catch(error) {
      throw new Error(`近景沒有恢復模型：${JSON.stringify(await page.evaluate(()=>window.overviewAcceptanceState()))}`,{cause:error});
    }
    const near=await page.evaluate(()=>window.overviewAcceptanceState());
    assert.equal(near.id,far.id);assert.equal(near.mode,far.mode);
    if(width!==390){
      const [x,y]=near.hit;
      await page.mouse.click(x,y);
      await page.waitForFunction(()=>window.overviewAcceptanceState().unitPanelOpen);
      await page.locator("#unitpanel button").click();
    }
    await press("#overview");
    await page.waitForFunction(()=>{const q=window.overviewAcceptanceState();return q.overview&&q.markCount>0&&q.parts===0;});
    const farAgain=await page.evaluate(()=>window.overviewAcceptanceState());
    assert.equal(farAgain.id,far.id);assert.ok(farAgain.unitVisible);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({width,far,near,farAgain,issues:errors.length}));
    await page.close();
  }
}finally{await browser.close();await new Promise(r=>server.close(r));}
