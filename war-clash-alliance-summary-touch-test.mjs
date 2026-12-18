import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
import {createStaticServer} from './dist/war-clash/server.js';
const server=createStaticServer();await new Promise(r=>server.listen(Number(process.env.TEST_PORT)||0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{for(const [w,h,t] of [[1365,900,false],[390,844,true]]){
 const c=await browser.newContext({viewport:{width:w,height:h},hasTouch:t,isMobile:t}),p=await c.newPage(),err=[];
 p.on('pageerror',e=>err.push(e.message));p.on('requestfailed',e=>err.push(e.url()));
 const press=id=>p.locator(id)[t?'tap':'click']({timeout:15000});
 const snap=()=>p.evaluate(()=>{const s=warClash.getState();
 const button=id=>{const e=document.getElementById(id),r=e.getBoundingClientRect();return {hidden:e.hidden,disabled:e.disabled,title:e.title,text:e.textContent,rect:[r.x,r.y,r.width,r.height],aria:e.getAttribute('aria-describedby')};};
 return {time:s.time,money:Math.floor(s.money),paused:s.paused,speed:document.querySelector('#speedtoggle').textContent,target:document.querySelector('#targetname').textContent,
  hq:button('requesthqdefense'),city:button('requestdefense'),apply:button('inviteally'),reason:document.querySelector('#alliance-application-reason')?.textContent,
  summary:document.querySelector('#dockfilters')?.textContent,toast:document.querySelector('#toast').textContent};
 });
 const game=readFileSync(new URL('./dist/war-clash/game.js',import.meta.url),'utf8');
 await p.route('**/game.js',r=>r.fulfill({contentType:'text/javascript',body:game+`
window.syntheticHudAlert=()=>{hqDefenseDamageUntil=time+15;updateTarget();renderAllianceTab();};`}));
 if(process.env.CANDIDATE_CSS) await p.route('**/style.css',r=>r.fulfill({path:process.env.CANDIDATE_CSS,contentType:'text/css'}));
 await p.goto('http://127.0.0.1:'+server.address().port+'/');await press('#begin');await press('#pause');
 const initial=await snap();
 await press('[data-tab=alliance]');const alliance=await snap();
 const south=await p.locator('#targetcity option').evaluateAll(o=>o.find(x=>x.textContent.startsWith('南河港 ·'))?.value);
 await p.locator('#targetcity').selectOption(south);const switched=await snap();
 console.log(JSON.stringify({w,h,t,initial,alliance,switched,err}));
 if(!switched.apply.hidden&&!switched.apply.disabled){
  await press('#inviteally');const asked=await snap();
  await press('#speedtoggle');await press('#speedtoggle');await press('#pause');
  await p.waitForFunction(start=>warClash.getState().time>=start+14,asked.time,{timeout:90000});
  await press('#pause');const finished=await snap();
  console.log(JSON.stringify({w,asked,finished,err}));
  assert.equal(finished.hq.disabled,true); assert.equal(finished.hq.hidden,false);
  await p.evaluate(()=>syntheticHudAlert()); const eligible=await snap();
  assert.equal(eligible.hq.disabled,false);
  const metrics=()=>p.evaluate(()=>Object.fromEntries(['requesthqdefense','dockfilters','cards'].map(id=>{
   const e=document.getElementById(id),r=e.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
   return [id,{rect:[r.x,r.y,r.width,r.height],hit:h?.id,scroll:[e.clientWidth,e.scrollWidth,e.scrollLeft]}];
  })));
  const alt=p.locator('[data-ally-action=ally-request-hq-defense]');
  assert.equal(await alt.isEnabled(),true);
  if(t&&!process.env.OBSERVE){
   const d=await c.newCDPSession(p),r=await p.locator('#dockfilters').boundingBox();
   const y=Math.round(r.y+r.height/2),sx=Math.floor(r.x+r.width-25);
   const send=(type,x)=>d.send('Input.dispatchTouchEvent',{type,touchPoints:x===null?[]:[{x,y,id:1}]});
   await send('touchStart',sx);for(let i=1;i<=12;i++) {await send('touchMove',sx-i*12);await p.waitForTimeout(20);}await send('touchEnd',null);
   await p.waitForFunction(()=>document.querySelector('#dockfilters').scrollLeft>0);
  }
  const hit=await metrics(); const [x,y,a,b]=hit.requesthqdefense.rect;
  if(t)await p.touchscreen.tap(x+a/2,y+b/2);else await p.mouse.click(x+a/2,y+b/2);
  const sent=await snap(); const after=await metrics();
  await p.screenshot({path:(process.env.CANDIDATE_CSS?'fixed':'base')+'-'+w+'.png'});
  console.log(JSON.stringify({w,t,eligible,sent,hit,after,err}));
  if(!process.env.OBSERVE||!t){
   assert.equal(hit.requesthqdefense.hit,'requesthqdefense');
   assert.equal(sent.hq.disabled,true);assert.match(sent.hq.text,/協防中/);
   assert.equal(await alt.isDisabled(),true);
   assert.equal(sent.money,eligible.money);
   if(t)await p.touchscreen.tap(x+a/2,y+b/2);else await p.mouse.click(x+a/2,y+b/2);
   assert.deepEqual(await snap(),sent);
  }
  else if(!sent.hq.disabled){

   await alt.tap(); const alternative=await snap();
   console.log(JSON.stringify({w,alternative}));assert.match(alternative.hq.text,/協防中/);
  }
 }else throw Error('南河港結盟選項不可用');
 assert.deepEqual(err,[]);await c.close();
}}finally{await browser.close();server.close();}
