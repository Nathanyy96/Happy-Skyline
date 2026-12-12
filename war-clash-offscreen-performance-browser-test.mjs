import assert from "node:assert/strict";
import {chromium} from "playwright";
import {createStaticServer} from "./dist/war-clash/server.js";

const server=createStaticServer();
await new Promise((resolve,reject)=>{
  server.once("error",reject);
  server.listen(0,"127.0.0.1",resolve);
});
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROME||undefined,
    args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>!!window.warClash?.test);
  const out=await page.evaluate(()=>{
    const g=window.warClash,t=g.test;
    t.clear();
    for(const u of g.units)u.dead=true;
    const target=g.cities.find(c=>Math.hypot(t.base.x-c.x,t.base.z-c.z)>600);
    if(!target)throw Error("沒有遠離起始鏡頭的測試城市");
    Object.assign(target,{owned:false,allianceId:null});
    const starting=t.cameraView();
    const checkbox=document.querySelector("#hideoffscreenbattle");
    const toggle=value=>{checkbox.checked=value;checkbox.dispatchEvent(new Event("change"));};
    const war=Array.from({length:24},(_,i)=>Object.assign(
      g.addUnit("tank",false,target.x-17-i%6,target.z-5+(i%4)*3),
      {mode:"attack",target:target.index,cooldown:0,rally:false}));
    const guard=Object.assign(g.addUnit("heavy",true,target.x-8,target.z+1),
      {mode:"guard",guardCity:target.index,hp:50000,max:50000,cooldown:100});
    const strip=()=>({attached:war.filter(u=>u.mesh.parent===g.scene).length,
      logical:war.filter(u=>u.tacticalVisible).length,bars:t.updateHealthBars()[0].count});
    toggle(false);
    t.updateHealthBars();
    const normal=strip();
    toggle(true);
    t.updateHealthBars();
    const cut=strip();
    for(let k=0;k<80;k++)t.simulate(1/30);
    t.updateHealthBars();
    const worked=guard.hp<50000;
    const unchanged=war.every(u=>u.target===target.index);
    t.focusCityForTest(target.index);
    t.updateHealthBars();
    const seen=strip();
    return{starting,normal,cut,seen,unchanged,worked,guardHp:guard.hp};
  });
  assert.equal(out.normal.attached,24);
  assert.equal(out.cut.attached,0);
  assert.equal(out.cut.logical,24,"即使不畫，仍保留戰術顯示資格給小地圖");
  assert.ok(out.cut.bars<out.normal.bars);
  assert.equal(out.worked,true,JSON.stringify(out));
  assert.equal(out.unchanged,true);
  assert.equal(out.seen.attached,24,"鏡頭移回時可看見原本的同一批單位");
  assert.deepEqual(errors,[]);
  console.log(`PASS Chromium：鏡頭外 24 部戰車模型由 ${out.normal.attached} 減至 ${out.cut.attached}，移回後 ${out.seen.attached} 部重現；傷害及原命令不變。`);
}finally{
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
