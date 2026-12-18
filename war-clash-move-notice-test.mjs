import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
import {createStaticServer} from './dist/war-clash/server.js';
const server=createStaticServer();await new Promise(r=>server.listen(Number(process.env.TEST_PORT)||0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{for(const [w,h,t] of [[390,844,true],[1365,900,false]]){
 const c=await browser.newContext({viewport:{width:w,height:h},hasTouch:t,isMobile:t}),p=await c.newPage(),err=[];
 p.on('pageerror',e=>err.push(e.message));p.on('requestfailed',e=>err.push(e.url()));
 const tap=loc=>loc[t?'tap':'click']({timeout:18000});
 const press=id=>tap(p.locator(id));
 const plant=p.locator('#cards .card').filter({hasText:'燃氣發電站'});
 const state=()=>p.evaluate(()=>{const s=warClash.getState(),sel=id=>document.querySelector(id);return {money:s.money,hud:sel('#money').textContent,power:sel('#powerlevel').textContent,paused:s.paused,time:s.time,toast:sel('#toast').textContent,hint:sel('#dockhint').textContent,confirm:[sel('#confirmbuild').hidden,sel('#confirmbuild').disabled],n:sel('#cards').textContent.match(/燃氣發電站.{0,100}?已建\s*(\d+)\s*座/)?.[1]};});
 await p.goto('http://127.0.0.1:'+server.address().port+'/');await press('#begin');await press('#pause');
 if(t){await press('#targettoggle');await press('#homeview');}
 await press('[data-tab=build]');
 const before=await state();
 await tap(plant);
 const points=t?[[215,454],[205,460],[140,418],[210,425],[230,393],[240,397],[250,496],[280,420],[260,442],[190,438],[195,480],[225,425]]:[[710,464],[726,475],[747,438],[760,478]];
 let site=null; const trials=[];
 for(const [x,y] of points){
  const hit=await p.evaluate(([x,y])=>document.elementFromPoint(x,y)?.tagName,[x,y]);
  if(hit!=='CANVAS'){trials.push({x,y,hit});continue;}
  if(t)await p.touchscreen.tap(x,y);else await p.mouse.move(x,y);
  const s=await state();trials.push({x,y,hit,confirm:s.confirm,toast:s.toast,hint:s.hint});
  if(t?!s.confirm[0]&&!s.confirm[1]:s.hint.includes('可建造')){site=[x,y];break;}
 }
 console.log(JSON.stringify({w,t,before,trials,site}));
 if(site){
  const preview=await state();assert.equal(preview.money,before.money);
  await p.screenshot({path:'preview-'+w+'.png'});
  if(t) await press('#confirmbuild');else {await p.mouse.move(...site);await p.mouse.click(...site);}
  const built=await state();assert.ok(Math.abs(before.money-built.money-260)<1e-7);assert.equal(built.time,before.time);assert.match(await plant.innerText(),/已建\s*1\s*座/);
  await press("#pause"); await p.waitForFunction(()=>JSON.parse(localStorage.getItem("warclash-save") || "{}").buildings?.some(b=>b.type==="power")); await press("#pause"); const beforeMove=await state();
  const stored=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('warclash-save')).buildings.filter(b=>b.type==='power').map(({type,x,z,hp})=>({type,x,z,hp})));
  const original=await stored();assert.equal(original.length,1);
  const hit=async (x,y)=>p.evaluate(([x,y])=>document.elementFromPoint(x,y)?.tagName,[x,y]);
  const point=async (x,y)=>{if(t)await p.touchscreen.tap(x,y);else await p.mouse.click(x,y);};
  assert.equal(await hit(...site),'CANVAS');await point(...site);
  const title=()=>p.locator('#bp-name').textContent();
  assert.match(await title(),/燃氣發電站/);
  await press('#bp-move');assert.match((await state()).hint,/移動燃氣發電站/);
  const notice=()=>p.locator('#toast').evaluate(e=>({text:e.textContent,opacity:Number(getComputedStyle(e).opacity)}));
  const ready=await notice();
  const preCancel=await state();
  if(t)await press('#cancel');else await p.keyboard.press('Escape');
  const assigned=await p.locator('#toast').evaluate(e=>e.style.opacity);
  if(!process.env.OBSERVE){
   assert.equal(assigned,'0');
   await p.waitForFunction(()=>Number(getComputedStyle(document.querySelector('#toast')).opacity)===0);
  }else await p.waitForTimeout(900);
  const settled=await notice(), canceled=await state();
  assert.deepEqual(await stored(),original);assert.equal(canceled.money,beforeMove.money);
  assert.equal(canceled.time,beforeMove.time);
  console.log(JSON.stringify({w,t,ready,preCancel,assigned,settled,canceled,original,err}));
  if(!process.env.OBSERVE){assert.ok(ready.text.includes('已進入移動模式'));assert.equal(settled.opacity,0);}
  await point(...site);await press('#bp-move');await press('#lightingtoggle');
  const unrelated=await notice();assert.match(unrelated.text,/已切換戰場氛圍/);
  await press('#cancel');await p.waitForTimeout(900);
  const untouched=await notice();assert.equal(untouched.opacity,1);assert.equal(untouched.text,unrelated.text);
  assert.deepEqual(await stored(),original);assert.equal((await state()).money,beforeMove.money);
  console.log(JSON.stringify({w,t,unrelated,untouched}));

 }
 assert.deepEqual(err,[]);await c.close();
}}finally{await browser.close();server.close();}
