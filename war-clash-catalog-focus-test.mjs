import assert from 'node:assert/strict';
import {createStaticServer} from './dist/war-clash/server.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const server=createStaticServer();await new Promise(r=>server.listen(Number(process.env.TEST_PORT)||0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{for(const [width,height,touch] of [[1365,900,false],[390,844,true]]){
 const c=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch}),p=await c.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('requestfailed',r=>errors.push(r.url()));
 const press=id=>p.locator(id)[touch?'tap':'click']();
 const state=()=>p.evaluate(()=>{const {time,paused,money}=warClash.getState();return {time,paused,money,target:document.querySelector('#targetname').textContent,speed:document.querySelector('#speedtoggle').textContent};});
 const focus=()=>p.evaluate(()=>({id:document.activeElement.id,within:!!document.activeElement.closest('.catalogpanel')}));
 const url='http://127.0.0.1:'+server.address().port+'/';
 await p.goto(url);await press('#begin');await press('#pause');const before=await state();
 if(touch){await press('#gallery');}else{await p.locator('#gallery').focus();await p.keyboard.press('Enter');}
 assert.deepEqual(await focus(),{id:'modelselect',within:true});
 await p.keyboard.press('ArrowDown');assert.notEqual(await p.locator('#modelselect').inputValue(),'0');
 await press('#modelzoomin'); assert.deepEqual(await focus(),{id:'modelzoomin',within:true});
 await p.locator('#modelselect').focus(); await p.waitForTimeout(250); assert.deepEqual(await focus(),{id:'modelselect',within:true});
 const trace=[];
 for(const k of [...Array(11).fill('Tab'),...Array(11).fill('Shift+Tab')]){
  await p.keyboard.press(k);trace.push({k,...await focus()});
 }
 await p.keyboard.press('Escape');
 const escaped=await p.locator('.catalogpanel').evaluate(e=>e.hidden),returned=await focus();
 console.log(JSON.stringify({width,height,touch,trace,escaped,returned,before,after:await state(),errors}));
 if(!process.env.OBSERVE){
  assert.ok(trace.every(x=>x.within));
  assert.ok(escaped);assert.deepEqual(returned,{id:'gallery',within:false});assert.deepEqual(await state(),before);
  assert.equal(await p.locator('.catalogpanel').getAttribute('role'),'dialog');
 }
 if(!escaped){await press('#closecatalog');}
 await press('#gallery');await press('#closecatalog');assert.deepEqual(await focus(),{id:'gallery',within:false});
 await p.keyboard.press('Tab'); assert.equal((await focus()).within,false); assert.notEqual((await focus()).id,'gallery');
 assert.deepEqual(errors,[]);
 await c.close();
}}finally{await browser.close();server.close();}
