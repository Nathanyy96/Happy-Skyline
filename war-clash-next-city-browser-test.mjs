import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createStaticServer} from './dist/war-clash/server.js';
const server=createStaticServer(); await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROME || undefined,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 const w=Number(process.env.WIDTH)||1440;
 const context=await browser.newContext({viewport:{width:w,height:w===390?844:900},isMobile:w===390,hasTouch:w===390});
 const p=await context.newPage();
 await p.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'domcontentloaded'});
 await p.locator('#targetcity option').first().waitFor({state:'attached',timeout:30000});
 if(await p.locator('#begin').isVisible()) await p.locator('#begin').click();
 await p.locator('#overlay').waitFor({state:'hidden'});
 const view=async()=>await p.evaluate(()=>({
  id:document.querySelector('#targetcity').value,
  name:document.querySelector('#targetname').textContent,
  allegiance:document.querySelector('#allegiance').textContent,
  time:document.querySelector('#clock').textContent,
  label:document.querySelector('#nextcity').getAttribute('aria-label'),
  ui:document.querySelector('#nextcity').textContent,
  shortcut:document.querySelector('#nextcity').title,
 }));
 const a0=await view();
 if(w===390) await p.locator('#nextcity').tap(); else await p.locator('#nextcity').click();
 const a1=await view();
 const alt=await p.locator('#targetcity option').nth(2).getAttribute('value');
 await p.locator('#targetcity').selectOption(alt);
 const b0=await view();
 if(w===390) await p.locator('#nextcity').tap(); else await p.locator('#nextcity').click();
 const b1=await view();
 assert.notEqual(a0.name,b0.name);
 assert.notEqual(a0.name,a1.name);
 assert.equal(Number(a1.id),Number(a0.id)+1);
 assert.notEqual(b0.name,b1.name);
 assert.equal(Number(b1.id),Number(b0.id)+1);
 if(w!==390){
   for(const [x,y] of [[760,440],[675,410],[526,420],[595,500]]) {
     await p.mouse.click(x,y); if(await p.evaluate(()=>document.activeElement.tagName==='BODY')) break;
   }
   const before=await view();await p.keyboard.press('n');const after=await view();
   assert.equal(Number(after.id),Number(before.id)+1);
 }
 assert.match(a0.allegiance,/未知防禦|已偵查|敵/); assert.match(b0.allegiance,/未知防禦|已偵查|敵/);
 console.log(JSON.stringify({w,version:await p.locator('.mission .live').textContent(),a0,a1,b0,b1},null,2));
} finally {await browser.close();await new Promise(r=>server.close(r));}
