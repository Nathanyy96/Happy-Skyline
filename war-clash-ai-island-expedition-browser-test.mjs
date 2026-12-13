import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";
const server = createStaticServer();
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
let browser;
try {
  browser = await chromium.launch({executablePath:process.env.CHROME || undefined,
    args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];
  page.on("pageerror", e=>errors.push(e.message));
  await page.route("**/simulation-tests.js",route=>route.fulfill({contentType:"text/javascript",body:""}));
  const url=`http://127.0.0.1:${server.address().port}/`;
  await page.goto(url+"?world",{waitUntil:"domcontentloaded"});
  await page.locator("#begin").click();
  await page.locator("#exportcampaign").click();
  const [download]=await Promise.all([page.waitForEvent("download"),
    page.locator('a[download="war-clash-campaign.json"]').click()]);
  const initial=JSON.parse(await readFile(await download.path(),"utf8")).campaign;
  await page.goto(url+"?selftest&world",{waitUntil:"domcontentloaded"});
  const result=await page.evaluate(async (original)=>{
    const g=window.warClash,t=g.test;
    const {readCampaignFile}=await import("./campaign-file.js");
    const load = (state) => t.loadCampaignState(readCampaignFile(JSON.stringify({format:"war-clash-campaign",version:1,campaign:state})));
    const save=()=>JSON.parse(t.serializedCampaign());
    const verify=(ok,message)=>{if(!ok)throw Error(message);};
    // 核對舊版前三個特殊島索引，以及可修改的舊存檔狀態皆保持同一座島。
    t.clear();
    load(original);
    const firstThree=original.resourceIslandsState.slice(0,3);
    verify(firstThree.map(x=>x.name).join(",")==="資源島,海盜島,遺跡島","特殊島索引改變");
    const legacy=structuredClone(original);
    legacy.resourceIslandsState=firstThree.map(x=>({...x}));
    legacy.resourceIslandsState[0].loyalty=47;
    load(legacy);
    verify(save().resourceIslandsState[0].loyalty===47,"舊存檔的聚落民心須保留");
    load(original);
    const existing=new Set(g.units);
    const allow=document.querySelector("#allowraids");
    verify(!allow.checked,"關閉敵方進攻時才執行中立島驗收");
    let voyage, expedition, startCargo, sailed=0, checkpoint=false;
    const stages=new Set();
    for(let frame=0;frame<1600;frame++){
      const last=voyage&&{x:voyage.x,z:voyage.z,stage:voyage.ferryStage};
      t.simulate(.1);
      const active=g.units.filter(u=>u.aiIslandExpedition&&u.ferryStage&&!u.dead);
      verify(active.length<=1,"同時只能有一個探勘船隊");
      if(!active.length)continue;
      voyage=active[0];
      stages.add(voyage.ferryStage);
      if(!expedition){
        verify(existing.has(voyage),"不得臨時生成運輸艦");
        expedition={origin:voyage.guardCity,index:voyage.ferryIsland};
        startCargo=g.units.filter(u=>u.ferry===voyage);
        verify(startCargo.length>=1&&startCargo.length<=2&&startCargo.every(u=>existing.has(u)),
          "必須派遣先前已存在的部隊");
      }
      if(last?.stage==="outbound"&&voyage.ferryStage==="outbound"){
        const step=Math.hypot(voyage.x-last.x,voyage.z-last.z);
        verify(step<3,"正常航行不得瞬移");
        sailed+=step;
      }
      if(!checkpoint && voyage.ferryStage==="outbound" && sailed>12){
        const state=save();
        const savedShip=state.units.find(u=>u.aiIslandExpedition);
        verify(savedShip?.guardCity===expedition.origin&&savedShip.ferryIsland===expedition.index,
          "海上存檔須保存探勘來源與目的");
        if (savedShip.ferryIsland >= 3) {
          // Restore an islands.1 voyage that identified the city and destination without an explicit mission flag.
          delete savedShip.aiIslandExpedition;
          delete savedShip.ferryOriginCity;
        }
        load(state);
        voyage=g.units.find(u=>u.aiIslandExpedition);
        verify(voyage?.ferryStage==="outbound"&&g.units.some(u=>u.ferry===voyage&&u.mode==="aboard"),
          "可攜備份須還原航行及登船中的實體部隊");
        checkpoint=true;
      }
      const island=g.islands.find(i=>i.aiControllerIndex===expedition.origin);
      if(island){
        verify(g.units.some(u=>u.enemy&&u.guardCity===expedition.origin&&u.resourceTarget===island&&
          u.mode==="guard"&&t.cityIsland(u)===island),"只能由已登陸的本城部隊取得控制");
        const checkpointState=save();
        load(checkpointState);
        verify(island.aiControllerIndex===expedition.origin && island.controller==="enemy","讀檔須保留實際守軍與島主");
        const origin=g.cities[expedition.origin], bonus=island.bonusIncome;
        // 同一快照、同一經濟節點，控制組只取消島上軍隊／島主。
        const incomeTick=()=>{
          origin.stock=100;
          t.enableRivalCityEconomy();
          t.simulate(.01);
          return origin.stock;
        };
        const withIsland=incomeTick();
        load(checkpointState);
        for(const u of g.units) if(u.resourceTarget===island)u.dead=true;
        island.controller="neutral"; island.aiControllerIndex=undefined;
        const withoutIsland=incomeTick();
        verify(Math.abs(withIsland-withoutIsland-bonus)<.001,`返還城市的庫存不符：${withIsland-withoutIsland}`);
        load(checkpointState);
        return {island:island.name,city:origin.name,bonus,landed:startCargo.length,sailed,checkpoint,
          stages:[...stages],landlist:save().resourceIslandsState.map(x=>[x.name,x.inhabitant])};
      }
    }
    return null;
  }, initial);
  assert.ok(result?.checkpoint && result.stages.includes("boarding") && result.stages.includes("returnCoast"),JSON.stringify(result));
  assert.equal(result.landlist.length,10);
  assert.deepEqual(result.landlist.slice(0,3).map(r=>r[1]),["indigenous","pirate","empty"]);
  const islandLabel=page.locator(".resource-label").filter({hasText:result.island});
  assert.match(await islandLabel.textContent(),new RegExp(result.city));
  // 真實 UI 控制元件；避免 WebGL 自動鏡頭剛好不在該島時的視角限制。
  await islandLabel.evaluate(button=>button.click());
  assert.match(await page.locator("#targetdesc").textContent(),new RegExp(result.city));
  assert.match(await page.locator("#rewarddetail").textContent(),/城市庫存上限/);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify(result));
} finally {
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
