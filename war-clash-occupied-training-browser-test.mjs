import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import { createStaticServer } from './dist/war-clash/server.js';
const server=createStaticServer();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROME || undefined,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/?selftest&world',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.warClash?.test);
  const loc=await page.evaluate(()=>{
    const w=warClash,t=w.test,c=w.cities.find(c=>c.facilities.some(f=>f.type==='camp'&&f.hp>0));
    for(const u of w.units)u.dead=true;
    t.setAutoMuster(false);
    Object.assign(c,{owned:true,scouted:true,autonomous:false,abandoned:false,outpost:false,uprising:false,stock:500,reserveRoster:[]});
    window.trainFixture=c;
    w.selectCity(c.index);
    return c.name;
  });
  if(!await page.locator('#citytrainingstatus').isVisible() && await page.locator('#targettoggle').isVisible())
    await page.locator('#targettoggle').click();
  assert.ok(await page.locator('#citytrainingstatus').isVisible());
  const result=await page.evaluate(()=>{
    const w=warClash,t=w.test,c=trainFixture,camp=c.facilities.find(f=>f.type==='camp');
    const own=()=>w.units.filter(u=>!u.dead&&!u.enemy&&u.type==='infantry'&&u.originCity===c.index);
    const read=()=>document.querySelector('#citytrainingstatus').textContent;
    const before=read();
    for(let i=0;i<26;i++)t.simulate(.5);
    t.updateUI();
    const queued=read(), queuedStock=c.stock, beforeDeploy=own().length;
    for(let i=0;i<22;i++)t.simulate(.5);
    t.updateUI();
    const force=own()[0];
    return {before,queued,queuedStock,beforeDeploy,after:read(),force:force?.type,
      siteDistance:force?Math.hypot(force.x-camp.x,force.z-camp.z):null,
      sameLand:force && t.cityIsland(force)===t.cityIsland(c),
      manual:["citytraininfantry","citytraintank"].some(id=>!!document.getElementById(id)) };
  });
  console.log(width,loc,result,errors);
  if(process.env.BASELINE){
    assert.doesNotMatch(result.queued,/剩 \d+ 秒/); assert.equal(result.force,undefined); assert.ok(result.manual);
  }else{
    assert.match(result.before,/陸軍自動補充/);assert.match(result.queued,/剩 \d+ 秒/);
    assert.equal(result.beforeDeploy,0);assert.ok(result.queuedStock<500);
    assert.equal(result.force,'infantry');assert.ok(result.siteDistance<8&&result.sameLand);assert.equal(result.manual,false);
  }
  assert.equal(errors.length,0);
  await page.close();
}
}finally{await browser.close();await new Promise(r=>server.close(r));}
