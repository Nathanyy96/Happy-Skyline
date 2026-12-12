import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createStaticServer } from './dist/war-clash/server.js';
const server=createStaticServer(); await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROME||undefined,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
 const page=await browser.newPage({viewport:{width:1360,height:1000}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/simulation-tests.js',r=>r.fulfill({body:'',contentType:'text/javascript'}));
 await page.goto(`http://127.0.0.1:${server.address().port}/?selftest&world`,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>!!window.warClash?.test);
 const city=(act,value)=>page.evaluate(async ([act,value])=>{
  const g=window.warClash,w=g.test;
  const c=g.cities[0];
  if(act==='setup'){
   w.clear();w.setRaidsAllowed(false);w.setAutoGarrison(false);w.setAutoMuster(false);
   Object.assign(c,{owned:true,autonomous:false,scouted:true,stock:480,abandoned:false,uprising:false});
  }
  if(act==='tick')for(let n=0;n<value*4;n++)w.simulate(.25);
  if(act==='fund')c.stock=value;
  if(act==='save'){
   const wrapper={format:'war-clash-campaign',version:1,campaign:JSON.parse(w.serializedCampaign())};
   const {readCampaignFile}=await import('./campaign-file.js');
   const state=readCampaignFile(JSON.stringify(wrapper));
   w.loadCampaignState(state);
  }
  w.selectCity(c.index);
  const count=type=>g.units.filter(u=>!u.dead&&!u.enemy&&u.type===type&&u.originCity===c.index);
  const air=count('jet')[0], ship=count('ship')[0], heli=count('heli')[0], landing=count('landing')[0];
  return {city:c.name,stock:c.stock,paid:c.aiFacilityWork??null,job:c.cityTraining??null,
    structures:c.facilities.map(f=>f.type),port:c.facilities.find(f=>f.type==='port')?.aiSite,
    post:c.harborOutpost.post,jet:air?[air.flightState,air.altitude,air.airOperation?.airport?.cityIndex]:null,
    ship:ship?[!w.landAt(ship.x,ship.z),Math.hypot(ship.x-c.navalPosition.x,ship.z-c.navalPosition.z)]:null,
    heli:heli?[heli.flightState,heli.altitude,heli.airOperation?.airport?.cityIndex]:null,
    landing:landing?[!w.landAt(landing.x,landing.z),Math.hypot(landing.x-c.navalPosition.x,landing.z-c.navalPosition.z)]:null};
 },[act,value]);
 const choose=async id=>{await page.locator(id).click();return city('read');};
 let s=await city('setup');
 await page.locator('#cityairsea summary').click();
 assert.equal(s.city,'灰石鎮');
 assert.equal(s.structures.includes('port'),false);
 assert.equal(s.structures.includes('airfield'),false);
 assert.equal(await page.locator('#citytrainjet').isDisabled(),true);
 assert.equal(await page.locator('#citytrainship').isDisabled(),true);
 assert.equal(await page.locator('#citybuildairfield').isDisabled(),true);
 s=await choose('#citybuildpower');assert.equal(s.stock,200);assert.equal(s.paid.remaining,24);
 s=await city('tick',11);assert.equal(s.structures.includes('power'),false);
 s=await city('save');assert.equal(s.paid.remaining,13);
 s=await city('tick',13);assert.equal(s.structures.includes('power'),true);
 await city('fund',480);
 s=await choose('#citybuildairfield');assert.equal(s.stock,120);assert.equal(s.paid.type,'airfield');
 s=await city('tick',24);assert.ok(s.structures.includes('airfield'));
 await city('fund',480);
 s=await choose('#citytrainjet');assert.equal(s.stock,240);assert.equal(s.job.remaining,30);assert.equal(s.jet,null);
 const jetSite=s.job.site;assert.ok(jetSite);
 s=await city('tick',12);assert.equal(s.jet,null);
 s=await city('save');assert.equal(s.job.remaining,18);assert.deepEqual(s.job.site,jetSite);
 s=await city('tick',18);assert.equal(s.job,null);assert.deepEqual(s.jet,['takeoff',.65,0]);
 await city('fund',480);
 s=await choose('#citybuildport');assert.equal(s.stock,180);assert.equal(s.paid.type,'port');
 s=await city('tick',24);assert.ok(s.structures.includes('port'));
 assert.deepEqual(s.port,{x:s.post.x,z:s.post.z});
 s=await city('save');assert.deepEqual(s.port,{x:s.post.x,z:s.post.z});
 await city('fund',480);
 s=await choose('#citytrainship');assert.equal(s.stock,220);assert.equal(s.job.remaining,32);assert.equal(s.ship,null);
 s=await city('tick',15);assert.equal(s.ship,null);
 s=await city('save');assert.equal(s.job.remaining,17);
 s=await city('tick',17);assert.equal(s.job,null);assert.ok(s.ship[0] && s.ship[1]<=32);
 await city('fund',480);
 s=await choose('#citytrainheli');assert.equal(s.stock,300);assert.equal(s.heli,null);
 s=await city('tick',24);assert.equal(s.heli[0],'takeoff');assert.equal(s.heli[2],0);assert.ok(s.heli[1]>=.65&&s.heli[1]<3);
 await city('fund',480);
 s=await choose('#citytrainlanding');assert.equal(s.stock,320);assert.equal(s.landing,null);
 s=await city('tick',24);assert.ok(s.landing[0]&&s.landing[1]<=32);
 assert.deepEqual(errors,[]);
 console.log('PASS 灰石鎮的泊位與跑道起初不能生產；實際按鈕付費排程、電站、航空工位與造船廠竣工，戰機與直升機原城起飛，巡防艦與登陸艇從本城水域下水，備份保留已付進度。');
}finally{await browser.close();await new Promise(r=>server.close(r));}
