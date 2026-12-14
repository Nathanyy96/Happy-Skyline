import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createStaticServer} from './dist/war-clash/server.js';
const {chromium}=await import(process.env.WAR_PLAYWRIGHT_MODULE??'playwright');
const s=createStaticServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));
const b=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const baseline=process.env.WAR_BASELINE==='1';
try{
for(const mobile of [false,true]){
 const p=await b.newPage({viewport:mobile?{width:390,height:844}:{width:1365,height:900},isMobile:mobile,hasTouch:mobile});
 const errors=[],dialogs=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',async d=>{dialogs.push(d.message());await d.dismiss()});
 if(baseline)await p.route('**/game.js',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync('./base.js','utf8')}));
 const start=Date.now();await p.goto('http://127.0.0.1:'+s.address().port+'/?world',{waitUntil:'domcontentloaded'});
 const activate=id=>mobile?p.locator(id).tap():p.locator(id).click();
 await activate('#begin');await p.locator('#overview').waitFor();
 const state=()=>p.evaluate(()=>({light:document.querySelector('#lightingtoggle').textContent,overview:document.querySelector('#app').classList.contains('overview-active'),focus:document.activeElement.tagName,speed:document.querySelector('#speedtoggle').textContent}));
 await p.evaluate(()=>document.activeElement.blur());
 const initial=await state();await p.keyboard.down('m');const m=await state();await p.keyboard.down('m');const held=await state();await p.keyboard.up('m');
 await p.evaluate(()=>{for(const k of ['input','textarea']){const n=document.createElement(k);n.id='qa-'+k;n.style.cssText='position:fixed;left:40px;top:100px;z-index:9999';document.body.append(n);}});
 const editing=[];
 for(const sel of ['#qa-input','#qa-textarea']){
  await p.locator(sel).focus();const pre=await state();await p.keyboard.press('m');editing.push({pre,post:await state(),value:await p.locator(sel).inputValue()}); 
 }
 await p.evaluate(()=>document.querySelectorAll('#qa-input,#qa-textarea').forEach(n=>n.remove()));
 await activate('#homeview');const home=await state();await activate('#overview');const all=await state();await activate('#lightingtoggle');const button=await state();
 await p.close();console.log(JSON.stringify({mobile,ms:Date.now()-start,initial,m,held,editing,home,all,button,errors,dialogs}));
 assert.deepEqual(errors,[]);assert.deepEqual(dialogs,[]);assert.equal(initial.speed,'1x');
 assert.notEqual(m.light,initial.light);assert.equal(m.overview,baseline);
 assert.notEqual(home.overview,all.overview);assert.equal(all.overview,button.overview);assert.notEqual(all.light,button.light);
 if(!baseline){assert.equal(held.light,m.light);assert.equal(held.overview,m.overview);for(const x of editing){assert.deepEqual(x.post,x.pre);assert.equal(x.value,'m');}}
}
}finally{await b.close();await new Promise(r=>s.close(r));}
