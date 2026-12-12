import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createStaticServer } from './dist/war-clash/server.js';
const server=createStaticServer();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROME || undefined,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--renderer-process-limit=1']});
 for(const viewport of [{width:1250,height:860},{width:390,height:844}]){
 const page=await browser.newPage({viewport,hasTouch:viewport.width<500});const errs=[];
 page.on('pageerror',e=>errs.push(e.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`,{waitUntil:'domcontentloaded',timeout:90000});
 await page.waitForFunction(()=>!!window.warClash?.test,undefined,{timeout:90000});
 const idx=await page.evaluate(()=>{
  const g=window.warClash;g.test.setAutoMuster(false);g.test.setRaidsAllowed(false);
  const city=g.cities.find(c=>c.facilities.some(f=>f.type==='camp'&&f.hp>0&&g.test.cityIsland(c)===g.test.cityIsland(f)));
  Object.assign(city,{owned:true,scouted:true,autonomous:false,stock:480});
  g.test.selectCity(city.index);
  return city.index;
 });
 const btn=page.locator('#citytraininfantry');
 await btn.click({timeout:30000});
 assert.match(await page.locator('#citytrainingstatus').textContent(),/剩 12 秒/);
 const out=await page.evaluate(i=>{
  const g=window.warClash,c=g.cities[i];
  const started={stock:c.stock,units:g.units.filter(u=>!u.dead&&u.originCity===i).length};
  for(let n=0;n<52;n++) g.test.simulate(.25);
  const u=g.units.find(u=>!u.dead&&!u.enemy&&u.type==='infantry'&&u.originCity===i);
  return {started,submitted:!!u,sameLand:g.test.cityIsland(u)===g.test.cityIsland(c),city:c.name,queued:!!c.cityTraining};
 },idx);
 assert.deepEqual(out.started,{stock:420,units:0});assert.ok(out.submitted&&out.sameLand);assert.equal(out.queued,false);assert.deepEqual(errs,[]);
 console.log('PASS',viewport.width,out);
 await page.close();
 }
}finally{
 await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));
}
