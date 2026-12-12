import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import { createStaticServer } from './dist/war-clash/server.js';
const server=createStaticServer(); await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1440,height:1000}});
try{
 await page.route("**/simulation-tests.js", route=>route.fulfill({body:'',contentType:'text/javascript'}));
 await page.goto('http://127.0.0.1:'+server.address().port+'/?selftest&world',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.warClash?.test);
 const test=await page.evaluate(()=>{
  const g=window.warClash,w=g.test;w.clear();w.setRaidsAllowed(false);w.setAutoGarrison(false);
  const town=g.cities.find(c=>c.name==="霧灣城");
  town.owned=true;
  const rejected = w.placementIssue('airfield',631,598.75);
  const mk=c=>g.units.find(v=>v.type===c&&!v.enemy);
  const city=g.cities[0]; city.owned=true; city.abandoned=false;city.uprising=false;
  const air=city.airBase;
  let u=w.addUnit('jet',false,air.x+28,air.z,true);
  Object.assign(u,{fuel:45,ammo:12,rtb:true});
  for(let i=0;i<350&&u.flightState!=='landing';i++)w.simulate(1/30);
  for(let i=0;i<20;i++)w.simulate(1/30);
  const inspect=v=>({phase:v.flightState??null,altitude:v.altitude??null,y:v.mesh.position.y,
    fuel:v.fuel,rtb:!!v.rtb,x:v.x,z:v.z,site:v.airOperation?.airport?.cityIndex??null});
  const before=inspect(u), b=JSON.parse(w.serializedCampaign());
  w.loadCampaignState(b);
  u=mk('jet'); const cityLoaded=inspect(u);
  w.simulate(1/30); const cityNext=inspect(u);
  for(let i=0;i<380&&u.flightState!=='refuel';i++)w.simulate(1/30);
  const reachedRefuel=inspect(u);
  const malformed=structuredClone(b);
  malformed.units.find(v=>v.type==='jet'&&!v.enemy).aircraftOperation.elapsed=999;
  w.loadCampaignState(malformed);
  const badLoaded=inspect(mk('jet'));
  const legacy=structuredClone(b);
  delete legacy.units.find(v=>v.type==='jet'&&!v.enemy).aircraftOperation;
  w.loadCampaignState(legacy);
  const legacyLoaded=inspect(mk('jet'));
  const construction=w.addBuilding('airfield',w.base.x-20,w.base.z);
  const heli=w.addUnit('heli',false,construction.x,construction.z,true);
  w.startAirportDeparture(heli,w.nearestAirBase(heli));
  for (let i=0;i<18;i++) w.simulate(1/30);
  const constructionBefore=inspect(heli);
  const fromConstruction=JSON.parse(w.serializedCampaign());
  w.loadCampaignState(fromConstruction);
  const constructionAfter=inspect(mk('heli'));
  // 航母與艦載機使用跨單位引用；不依賴陣列中先出現哪一個。
  const ship=w.addUnit('carrier',false,town.harborOutpost.berth.x,town.harborOutpost.berth.z,true);
  ship.mesh.rotation.y=0.85;
  const deckJet=w.addUnit('interceptor',false,ship.x+25,ship.z,true);
  deckJet.launchCarrier=ship;
  Object.assign(deckJet,{fuel:45,ammo:12,rtb:true});
  for(let i=0;i<240&&deckJet.flightState!=='landing';i++)w.simulate(1/30);
  for(let i=0;i<20;i++)w.simulate(1/30);
  const carrierBefore=inspect(deckJet);
  const yaw=ship.mesh.rotation.y;
  const carrierBackup=JSON.parse(w.serializedCampaign());
  w.loadCampaignState(carrierBackup);
  const restored=mk('interceptor'), carrierAfter=inspect(restored);
  const carrierMatch=restored.airOperation?.airport?.ref===mk('carrier') && restored.launchCarrier===mk('carrier');
  const restoreYaw=mk('carrier').mesh.rotation.y;
  w.simulate(1/30);
  return {rejected,before,cityLoaded,cityNext,reachedRefuel,badLoaded,legacyLoaded,
    constructionBefore,constructionAfter,constructionRef:mk('heli').airOperation?.airport?.ref?.type,
    carrierBefore,carrierAfter,carrierMatch,yaw,restoreYaw,carrierNext:inspect(restored)};
 });
 console.log(JSON.stringify(test));
 assert.match(test.rejected,/整條跑道/);
 assert.equal(test.before.phase,'landing');
 assert.deepEqual(test.cityLoaded,test.before);
 assert.equal(test.cityNext.phase,'landing');
 assert.ok(test.cityNext.altitude<test.cityLoaded.altitude);
 assert.equal(test.reachedRefuel.phase,'refuel');
 assert.equal(test.badLoaded.phase,null);
 assert.equal(test.badLoaded.y,10);
 assert.equal(test.legacyLoaded.phase,null);
 assert.equal(test.legacyLoaded.y,10);
 assert.equal(test.constructionBefore.phase,'takeoff');
 assert.deepEqual(test.constructionAfter,test.constructionBefore);
 assert.equal(test.constructionRef,'airfield');
 assert.equal(test.carrierBefore.phase,'landing');
 assert.deepEqual(test.carrierAfter,test.carrierBefore);
 assert.equal(test.carrierMatch,true);
 assert.equal(test.restoreYaw,test.yaw);
 assert.ok(test.carrierNext.altitude<test.carrierAfter.altitude);
 // 實際一般建造介面：對同一跑道曾越海的乾地點移動滑鼠、閱讀提示、點擊。
 const target=await page.evaluate(()=>{
  const g=window.warClash,w=g.test;const c=g.cities.find(c=>c.name==="霧灣城");c.owned=true;
  w.focusCityForTest(c.index);return w.screenAt(631,598.75);
 });
 await page.locator('.tab[data-tab="build"]').click();
 await page.locator('#cards [data-item="airfield"]').click();
 await page.mouse.move(target.x,target.y);
 await expectStatus(/整條跑道/);
 const count=()=>page.evaluate(()=>window.warClash.buildings.filter(b=>b.type==='airfield').length);
 const initial=await count();
 await page.mouse.click(target.x,target.y);
 assert.equal(await count(),initial);
 // 找目前畫面中確實可建的內陸空地，以正常按鈕和滑鼠完成建造。
 const available=await page.evaluate(()=>{
  const g=window.warClash,w=g.test,c=g.cities.find(v=>v.name==="霧灣城");
  for(let dx=-58;dx<=58;dx++)for(let dz=-58;dz<=58;dz++){
    const x=c.x+dx,z=c.z+dz;if(w.placementIssue('airfield',x,z)) continue;
    const p=w.screenAt(x,z);
    if(p.x>350 && p.x<1010 && p.y>150 && p.y<600 &&
       document.elementFromPoint(p.x,p.y)===g.renderer.domElement)return p;
  }
  return null;
 });
 assert.ok(available);
 await page.mouse.move(available.x,available.y);
 await expectStatus(/可建造/);
 await page.mouse.click(available.x,available.y);
 assert.equal(await count(),initial+1);
 console.log("PASS Chromium：內陸建造、靠岸假綠拒絕；城市、付費基地及航母飛行進度跨存檔；壞資料與舊存檔安全回退。");
 async function expectStatus(pattern) {
  await page.waitForFunction(({source})=>new RegExp(source).test(document.querySelector("#dockhint").textContent),{source:pattern.source},{timeout:5000});
 }
}finally{await browser.close();await new Promise(r=>server.close(r));}
