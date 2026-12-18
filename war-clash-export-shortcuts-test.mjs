import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createStaticServer} from './dist/war-clash/server.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const server=createStaticServer();await new Promise(r=>server.listen(Number(process.env.TEST_PORT)||0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {for(const [w,h,t] of [[1365,900,false],[390,844,true]]){
 const c=await browser.newContext({viewport:{width:w,height:h},hasTouch:t,isMobile:t,acceptDownloads:true});const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('requestfailed',r=>errors.push(r.url()));
 const press=(id)=>p.locator(id)[t?'tap':'click']({timeout:20000});
 const dialog=p.locator('dialog[aria-labelledby="campaign-download-title"]');
 const state=()=>p.evaluate(()=>{const {paused,time,money}=warClash.getState();return {paused,time,money,title:document.querySelector('#lightingtoggle').title,cancel:!document.querySelector('#cancel').hidden,confirm:!document.querySelector('#confirmbuild').hidden,focus:document.activeElement.id};});
 await p.goto('http://127.0.0.1:'+server.address().port+'/');await press('#begin');await press('#pause');
 if(t)await press('#targettoggle');
 if(!await p.locator('#exportcampaign').isVisible())await press('#logisticstoggle');
 await press('[data-tab=build]');
 await p.locator('#cards .card').filter({hasText:'燃氣發電站'})[t?'tap':'click']();
 const before=await state();assert.equal(before.cancel,true);
 await press('#exportcampaign');assert.equal(await dialog.isVisible(),true);
 const beforeKey=await state();
 await p.keyboard.press('m');const afterM=await state();
 const focusSpot=()=>p.evaluate(()=>[document.activeElement.tagName,!!document.activeElement.closest('dialog[open]')]);
 const tabbing=[await focusSpot()];
 for(let i=0;i<4;i++){await p.keyboard.press('Tab');tabbing.push(await focusSpot());}
 assert.ok(tabbing.some(x=>x[0]==='A'&&x[1]));assert.ok(tabbing.some(x=>x[0]==='BUTTON'&&x[1]));
 assert.ok(tabbing.every(x=>x[1]||x[0]==='BODY'));
 const [download]=await Promise.all([p.waitForEvent('download'),press('a[download="war-clash-campaign.json"]')]);
 const saved=JSON.parse(readFileSync(await download.path(),'utf8'));
 assert.equal(saved.version,1);assert.equal(saved.format,'war-clash-campaign');
 const escapeFrom=await focusSpot(); assert.deepEqual(escapeFrom,["A",true]);
 await p.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});const afterEscape=await state();
 console.log(JSON.stringify({w,h,t,before,beforeKey,afterM,afterEscape,escapeFrom,tabbing,download:download.suggestedFilename(),size:JSON.stringify(saved).length,errors}));
 if(!process.env.OBSERVE){
  assert.equal(afterM.title,beforeKey.title);
  assert.equal(afterEscape.cancel,before.cancel);
  assert.equal(afterEscape.focus,'exportcampaign');
 }
 assert.equal(afterEscape.paused,true);assert.equal(afterEscape.time,before.time);assert.equal(afterEscape.money,before.money);
 await press('#exportcampaign');assert.equal(await dialog.isVisible(),true);
 const preClose=await state();
 await press('dialog[aria-labelledby="campaign-download-title"] form button');await dialog.waitFor({state:'hidden'});
 assert.equal((await state()).cancel,preClose.cancel);
 assert.equal((await state()).focus,'exportcampaign');
 const outer=await state();await p.keyboard.press('m');assert.notEqual((await state()).title,outer.title);
 assert.deepEqual(errors,[]);
 await c.close();
}}finally{await browser.close();server.close();}
