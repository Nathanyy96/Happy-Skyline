import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createStaticServer} from './dist/war-clash/server.js';
const server=createStaticServer();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROME || undefined,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/game.js*',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text())+
      '\nwindow.fixtureOpen={findOpenLandCampSite,updateRivalCityEconomy,updateCityGroundTraining,cityTrainingFacility,cityTrainingHasPower,queueCityGroundTraining,setClock:t=>time=t};'});
  });
  await page.goto('http://127.0.0.1:'+server.address().port+'/?selftest&world',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.warClash?.test&&window.fixtureOpen);
  const result=await page.evaluate(()=>{
    const w=warClash, f=fixtureOpen, t=w.test;
    const city=w.cities.find(c=>!c.owned&&!c.facilities.some(x=>x.type==='camp'||x.hp<=0)&&
      (!f.cityTrainingFacility(c,'tank')||!f.cityTrainingHasPower(c,f.cityTrainingFacility(c,'tank')))&&
      f.findOpenLandCampSite(c));
    for(const u of w.units)u.dead=true;
    t.setAutoMuster(false);
    Object.assign(city,{stock:485,reserveRoster:[],scouted:true});
    w.selectCity(city.index);
    const start=120+city.index%7*12;
    f.setClock(start);f.updateRivalCityEconomy();t.updateUI();
    const paidStock=city.stock;
    const pending=document.getElementById('targetdesc').textContent;
    const production=document.getElementById("citytrainingstatus").textContent;
    const chosen=city.aiFacilityWork.openSite;
    f.setClock(start+12);f.updateRivalCityEconomy();
    const early=!!f.cityTrainingFacility(city,'infantry');
    f.setClock(start+24);f.updateRivalCityEconomy();
    const camp=f.cityTrainingFacility(city,'infantry');
    if(!city.cityTraining)f.queueCityGroundTraining(city,'infantry');
    f.updateCityGroundTraining(12);
    const guard=w.units.find(u=>!u.dead&&u.type==='infantry'&&u.originCity===city.index);
    return {city:city.name, pending,production,early, paidStock,actual:Math.hypot(camp.x-chosen.x,camp.z-chosen.z),
      distance:Math.hypot(camp.x-city.x,camp.z-city.z), visible:camp.mesh.visible,
      stationed:guard?.guardCity===city.index, actualGround:t.cityIsland(guard)===t.cityIsland(city)};
  });
  console.log(width,result,errors);
  assert.ok(await page.locator("#citytrainingstatus").isVisible());
  assert.match(result.production,/外圍訓練營：施工剩 24 秒/);
  assert.ok(result.paidStock<385&&!result.early);
  assert.match(result.pending,/外圍訓練營（施工中）/);
  assert.ok(result.distance>60&&result.actual<1e-6&&result.visible&&result.stationed&&result.actualGround);
  assert.equal(errors.length,0);
  await page.close();
}
}finally{await browser.close();await new Promise(r=>server.close(r));}
