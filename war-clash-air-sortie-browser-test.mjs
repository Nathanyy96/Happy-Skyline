import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

const server=createStaticServer();
await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROME||undefined,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  for(const width of [1440,390]){
    const page=await browser.newPage({viewport:{width,height:900},hasTouch:width===390});
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`,{waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>!!window.warClash?.test);
    const out=await page.evaluate(()=>{
      const g=window.warClash,t=g.test;t.clear();
      for(const u of g.units)u.dead=true;
      const home=g.cities[0], a=home.airBase;
      home.owned=true;
      const [far]=g.cities.filter(c=>c!==home).sort((a,b)=>
        Math.hypot(b.x-home.x,b.z-home.z)-Math.hypot(a.x-home.x,a.z-home.z));
      const heli=g.addUnit("heli",false,a.x,a.z,true);
      Object.assign(heli,{mode:"attack",target:far.index,guardCity:home.index,altitude:10,rtb:true,fuel:6,offsetX:0,offsetZ:0});
      const stages=new Set();
      for(let i=0;i<150;i++){ t.simulate(.1);stages.add(heli.flightState); }
      t.inspectUnit(heli);t.updateHealthBars();
      const held=document.querySelector("#unitpanel").innerText;
      const initial={...home};
      const near=g.cities[1]; near.owned=false;near.fort=50000;
      Object.assign(near,{x:a.x+60,z:a.z,harborOutpost:null,buildingLots:[]});
      for(const c of g.cities) if(c!==home&&c!==near){
        c.x+=10000;c.z+=10000;c.harborOutpost=null;
      }
      heli.target=near.index;
      const nearStages=new Set();
      const fort=near.fort;
      for(let i=0;i<200&&near.fort===fort;i++){t.simulate(.12);nearStages.add(heli.flightState);}
      return {held,stages:[...stages],nearStages:[...nearStages],target:near.name,fortFrom:fort,fortTo:near.fort,home:initial.name,dist:Math.hypot(near.x-heli.x,near.z-heli.z)};
    });
    assert.match(out.held,/滿油也無法抵達目標，停機等待改派/);
    assert.ok(!out.stages.includes("takeoff"));
    assert.ok(out.nearStages.includes("takeoff")&&out.nearStages.includes("cruise"));
    assert.ok(out.fortTo<out.fortFrom,JSON.stringify(out));
    assert.deepEqual(errors,[]);
    console.log(width,JSON.stringify(out));await page.close();
  }
} finally {
  await browser?.close();await new Promise(r=>server.close(r));
}
