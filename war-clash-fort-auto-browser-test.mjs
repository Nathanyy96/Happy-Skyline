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
    const w=warClash,t=w.test,c=w.cities.find(c=>c.maxfort>0&&c.facilities.some(f=>f.type==='repair'&&f.localRescuePost));
    for(const u of w.units)u.dead=true;
    t.setAutoMuster(false);
    Object.assign(c,{owned:true,scouted:true,autonomous:false,abandoned:false,uprising:false,fort:0,stock:200,rebuildDelay:0});
    window.fortFixture=c;
    w.selectCity(c.index);
    return c.name;
  });
  const toggle=page.locator('#targettoggle');
  if(await toggle.isVisible() && !await page.locator('#fortdetail').isVisible()) await toggle.click();
  const result=await page.evaluate(()=>{
    const t=warClash.test,c=fortFixture,station=c.facilities.find(f=>f.type==='repair'&&f.localRescuePost);
    const read=()=>document.querySelector('#fortdetail').textContent;
    for(let i=0;i<20;i++)t.simulate(.5);
    t.updateUI();
    const before=read(), stock=c.stock, zero=c.fort;
    for(let i=0;i<12;i++)t.simulate(.5);
    t.updateUI();
    const progress=read(), fort=c.fort, whileWorking=c.stock;
    t.simulate(.1);const paid=whileWorking-c.stock;
    station.hp=0;
    t.simulate(.5);t.updateUI();
    return {before,zero,progress,fort,paid,afterStation:read(),hasButton:!!document.querySelector('#repairfort')};
  });
  console.log(width,loc,result,errors);
  if(process.env.BASELINE){
    assert.equal(result.fort,0); assert.match(result.progress,/尚未排程/); assert.ok(result.hasButton);
  }else{
    assert.equal(result.zero,0);assert.ok(result.fort>0&&result.paid>0);
    assert.match(result.before,/停火等待/);assert.match(result.progress,/自動施工/);
    assert.match(result.afterStation,/暫停：維修站停用/);assert.equal(result.hasButton,false);
  }
  assert.equal(errors.length,0);
  await page.close();
}
}finally{await browser.close();await new Promise(r=>server.close(r));}
