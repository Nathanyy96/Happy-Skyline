import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {chromium} from "playwright";
import {createStaticServer} from "./dist/war-clash/server.js";
const source=await readFile(new URL("./dist/war-clash/game.js",import.meta.url),"utf8");
const server=createStaticServer();
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const browser=await chromium.launch({executablePath:process.env.CHROME||undefined,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const url="http://127.0.0.1:"+server.address().port+"/?world";
const getter='\nwindow.bridgeSaved=()=>{save(); return JSON.parse(gameStorage.getItem("warclash-save"));};';
async function entry(width){
 const ctx=await browser.newContext({viewport:{width,height:844},hasTouch:width===390,isMobile:width===390});
 const p=await ctx.newPage(),errs=[];
 await p.addInitScript(()=>{
   const put=Storage.prototype.setItem;
   Storage.prototype.setItem=function(key,value){
     if(this===localStorage&&key==="warclash-save"){
       try {
        const r=JSON.parse(sessionStorage.getItem("readOnlyQATrace")??"[]");
        const s=JSON.parse(value); r.push([s.time,s.campaignLayout,s.units?.length]);
        put.call(sessionStorage,"readOnlyQATrace",JSON.stringify(r.slice(-15)));
       } catch {}
     }
     return put.call(this,key,value);
   };
 });
 p.on("pageerror",e=>errs.push(e.message));
 await p.route("**/game.js",r=>r.fulfill({contentType:"text/javascript",body:source+getter}));
 await p.goto(url,{waitUntil:"domcontentloaded"});
 await p.waitForFunction(()=>typeof window.bridgeSaved==="function",undefined,{timeout:60000});
 return {p,ctx,errs,width};
}
async function button(c,sel){const x=typeof sel==="string"?c.p.locator(sel):sel;return c.width===390?x.tap():x.click();}
async function exportViaUI(c){
 const e=c.p.locator("#exportcampaign");
 if(!await e.isVisible())await button(c,"#logisticstoggle");
 await button(c,e);
 const d=c.p.getByRole("dialog",{name:"戰役備份已準備好"});
 const link=await d.getByRole("link",{name:"下載目前戰役"}).getAttribute("href");
 const raw=await c.p.evaluate(link=>fetch(link).then(r=>r.text()),link);
 await button(c,d.getByRole("button",{name:"關閉",exact:true}));
 return raw;
}
async function importViaUI(c,raw){
 await c.p.locator('input[type=file][accept*=json]').setInputFiles({name:"test-campaign.json",mimeType:"application/json",buffer:Buffer.from(raw)});
 const go=c.p.getByRole("button",{name:"確認還原",exact:true});
 await Promise.all([c.p.waitForNavigation({timeout:90000,waitUntil:"domcontentloaded"}),button(c,go)]);
 await c.p.waitForFunction(()=>typeof window.bridgeSaved==="function",undefined,{timeout:60000});
 const r=await c.p.evaluate(()=>window.bridgeSaved());
 assert.ok(r&&r.version===3,"campaign must load");
 assert.deepEqual(c.errs,[]);
 return r;
}
function key(s){return {version:s.version,world:s.campaignLayout,time:s.time,money:s.money,stock:s.supplyStock,base:s.basePos,buildings:s.buildings.map(x=>x.type),cities:s.cities.map(x=>[!!x.owned,!!x.autonomous,x.hp,x.fort]),units:s.units.map(x=>[x.type,x.enemy,x.mode,x.target,x.x,x.z,x.hp,x.ammo])};}
function assertKeys(got,exp,label){
 const G=key(got),E=key(exp);
 for(const k of Object.keys(G)){
  if(JSON.stringify(G[k])!==JSON.stringify(E[k])){
   console.log(JSON.stringify({label,k,got:Array.isArray(G[k])?G[k].slice(0,4):G[k],expected:Array.isArray(E[k])?E[k].slice(0,4):E[k],length:[G[k]?.length,E[k]?.length]}));
   throw new Error(label+" unequal "+k);
  }
 }
}
const normalized=(raw,c)=>c.p.evaluate(async raw=>(await import("./campaign-file.js")).readCampaignFile(raw),raw);
try {
 const existing=await entry(1365);
 await button(existing,"#begin");await existing.p.waitForFunction(()=>window.warClash.getState().time>1);
 await existing.p.evaluate(()=>window.warClash.setPaused(true));
 const oldExport=await exportViaUI(existing);
 const stored=await normalized(oldExport,existing);
 console.log(JSON.stringify({stage:"原戰役匯出",time:stored.time,cities:stored.cities.length,units:stored.units.length}));
 await existing.ctx.close();
 const candidate=await entry(390);
 const fixedRestore=await importViaUI(candidate,oldExport);
 const fixedWrites=await candidate.p.evaluate(()=>JSON.parse(sessionStorage.getItem("readOnlyQATrace")));
 assertKeys(fixedRestore,stored,"guard preserves actual exported campaign");
 console.log(JSON.stringify({stage:"觸控還原確認",time:fixedRestore.time,cities:fixedRestore.cities.length,units:fixedRestore.units.length,writes:fixedWrites}));
 assert.equal(fixedRestore.time,stored.time);
 assert.ok(fixedWrites.filter(x=>x[0]===stored.time).length>=1);
 assert.ok(fixedWrites.slice(fixedWrites.findIndex(x=>x[0]===stored.time)).every(x=>x[0]===stored.time),"reload lifecycle wrote stale campaign");
 await button(candidate,"#begin");
 await candidate.p.waitForFunction(t=>window.warClash.getState().time>t+1,fixedRestore.time);
 await candidate.p.evaluate(()=>window.warClash.setPaused(true));
 const newExport=await exportViaUI(candidate);
 const storedNew=await normalized(newExport,candidate);
 assert.ok(storedNew.time>stored.time);await candidate.ctx.close();
 const back=await entry(1365);
 const r=await importViaUI(back,newExport);
 assertKeys(r,storedNew,"next ordinary portable campaign stays exact after fixed desktop reload");
 console.log(JSON.stringify({stage:"桌面二次還原確認",time:r.time,cities:r.cities.length,units:r.units.length,fieldsEqual:Object.keys(r).length,errors:back.errs.length}));
 await back.ctx.close();
}finally{await browser.close();await new Promise(r=>server.close(r));}
