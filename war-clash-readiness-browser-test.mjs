import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import { createStaticServer } from './dist/war-clash/server.js';
const server=createStaticServer();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROME||undefined,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
for(const width of [1440,390,320]){
  const page=await browser.newPage({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/?selftest&world',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.warClash?.test);
  const result=await page.evaluate(()=>{
    const w=warClash, t=w.test, city=w.cities[0];
    for(const u of w.units)u.dead=true;
    Object.assign(city,{owned:true,autonomous:false,uprising:false,abandoned:false});
    const add=(type,meta={})=>Object.assign(w.addUnit(type,false,city.x,city.z,true),meta);
    add('tank'); add('tank',{mode:'guard',guardCity:city.index}); add('tank',{mode:'disabled',disabled:true,guardCity:city.index,hp:1});
    add('tank',{mode:'guard',guardCity:city.index,ammo:0}); add('recovery',{mode:'guard',guardCity:city.index});
    add('truck',{mode:'guard',guardCity:city.index,supplyStationId:42});
    w.selectCity(city.index);t.updateUI();
    const el=id=>document.getElementById(id);
    const hud=el('hud-army') || el('army').parentElement;
    const a=hud.getBoundingClientRect(), b=document.querySelector('header .resources').getBoundingClientRect();
    return {ready:el('armyready')?.textContent,disabled:el('armydisabled')?.textContent, roster:el('army').textContent,
      inViewport:a.left>=b.left && a.right<=b.right && a.width>50, hud:hud.innerText,
      defense:el('defense').textContent, unitinfoDisplayed:getComputedStyle(el('unitinfo')).display};
  });
  console.log(width,result,errors);
  if(!process.env.BASELINE){
    assert.equal(errors.length,0);
    assert.ok(result.inViewport);
    assert.match(result.hud,/待命\s*1\s*失能\s*1\s*編制\s*5 \/ 56/s);
    assert.match(result.defense,/可用駐軍 1 支 · 失能 1 支 · 整補 1 支 · 後勤 2 組/);
  }
  await page.close();
}
}finally{await browser.close();await new Promise(r=>server.close(r));}
