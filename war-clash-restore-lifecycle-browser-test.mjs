import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {createHash} from "node:crypto";
import {chromium} from "playwright";
const require=createRequire(import.meta.url);
const {createStore}=require("./save-service.cjs");
const {createServer}=require("./server.cjs");
const server=createServer({store:createStore(":memory:")});
await new Promise((ok,no)=>{server.once("error",no);server.listen(0,"127.0.0.1",ok)});
const url=`http://127.0.0.1:${server.address().port}/war-clash/`;
const browser=await chromium.launch({executablePath:process.env.CHROME || undefined,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"]});
const width=Number(process.argv[2] || 1440),touch=width<500;
const errors=[],dialogs=[],scenarios=[],writes=[];
const amount=x=>Number(x.replaceAll(",",""));
const activeSave=page=>page.evaluate(()=>JSON.parse(localStorage.getItem("warclash-save")));
const evidence=s=>({time:s.time,money:s.money,research:s.tech,cityCount:Array.isArray(s.cities)?s.cities.length:null,unitCount:Array.isArray(s.units)?s.units.length:null,buildings:Array.isArray(s.buildings)?s.buildings.length:null});
const fileDigest=b=>createHash("sha256").update(b).digest("hex");
const use=async(loc)=>touch?loc.tap({timeout:15000}):loc.click({timeout:15000});
async function createPage(label){
 const context=await browser.newContext({viewport:{width,height:900},hasTouch:touch,isMobile:touch,acceptDownloads:true});
 const page=await context.newPage();
 page.on("console",m=>{const t=m.text();if(t.startsWith("WARQA_WRITE "))writes.push({label,...JSON.parse(t.slice(12))})});
 await page.addInitScript(()=>{const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==="warclash-save"||k==="warclash-local-before-cloud"){const x=JSON.parse(v);console.debug("WARQA_WRITE "+JSON.stringify({k,money:x.money,time:x.time,elapsed:performance.now(),event:window.event?.type??null}));}return set.call(this,k,v);};});
 page.on("pageerror",e=>errors.push(label+": "+e.message));
 page.on("dialog",async d=>{dialogs.push(label+": "+d.message());await d.dismiss()});
 const r=await page.goto(url,{waitUntil:"domcontentloaded",timeout:90000});assert.equal(r.status(),200);
 await page.locator("#begin").waitFor({state:"visible",timeout:60000});await use(page.locator("#begin"));
 await page.locator("#overlay").waitFor({state:"hidden"});
 if(await page.locator("#pause").getAttribute("aria-label")==="暫停遊戲") await use(page.locator("#pause"));
 return {page,context};
}
async function panel(page){
 if(!await page.locator("#exportcampaign").isVisible()){
   await page.locator("#logisticstoggle").waitFor({state:"visible",timeout:15000});
   await use(page.locator("#logisticstoggle"));
 }
 await page.locator("#exportcampaign").waitFor({state:"visible",timeout:15000});
}
async function exportState(page,previous=false){
 await panel(page); await use(page.locator("#exportcampaign"));
 const d=page.getByRole("dialog",{name:"戰役備份已準備好"});
 await d.waitFor({state:"visible",timeout:15000});
 const download=page.waitForEvent("download",{timeout:20000});
 await use(d.getByRole("link",{name:previous?"下載上次還原前的戰役":"下載目前戰役"}));
 const file=await download, bytes=await readFile(await file.path());
 const json=JSON.parse(bytes);
 assert.equal(json.format,"war-clash-campaign"); assert.equal(json.version,1);
 assert.equal(json.campaign.cities.length,84);
 await use(d.getByRole("button",{name:"關閉",exact:true}));await d.waitFor({state:"hidden"});
 return {bytes,filename:file.suggestedFilename(),s:json.campaign,sha256:fileDigest(bytes)};
}
async function choose(page,bytes,label){
 await panel(page);
 const restore=page.locator("#importcampaign");
 await restore.scrollIntoViewIfNeeded();
 const probe=()=>restore.evaluate(el=>{const r=el.getBoundingClientRect(),m=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {x:r.x,y:r.y,w:r.width,h:r.height,hit:m?.id||m?.className||m?.tagName,intercepts:!el.contains(m)}})
 scenarios.push({stage:"mobile-hit-before",hit:await probe()});
 if(await page.locator("#targettoggle").getAttribute("aria-expanded")==="true"){await use(page.locator("#targettoggle"));}
 await restore.scrollIntoViewIfNeeded();
 scenarios.push({stage:"mobile-hit-after",hit:await probe()});
 const [chooser]=await Promise.all([page.waitForEvent("filechooser",{timeout:16000}),use(page.locator("#importcampaign"))]);
 await chooser.setFiles({name:label,mimeType:"application/json",buffer:bytes});
}
try{
 const src=await createPage("來源");
 const firstMoney=amount(await src.page.locator("#money").textContent());
 await use(src.page.locator("#quickarmy"));
 const spentMoney=amount(await src.page.locator("#money").textContent());
 assert.equal(firstMoney-spentMoney,650,"用正常遊戲操作產生可辨識的不同狀態");
 const payload=await exportState(src.page);
 assert.equal(Math.floor(payload.s.money),spentMoney);
 scenarios.push({stage:"export",filename:payload.filename,bytes:payload.bytes.length,sha:payload.sha256,source:evidence(payload.s)});
 await src.context.close();
 const dst=await createPage("目的");
 const p=dst.page, base=await exportState(p);
 assert.notEqual(base.s.money,payload.s.money);
 scenarios.push({stage:"destination-before",snapshot:evidence(base.s)});
 await choose(p,Buffer.from('{"format":"not-a-campaign","version":1}'),"invalid.json");
 await p.waitForFunction(()=>document.querySelector("#toast")?.textContent.includes("無法還原備份"));
 assert.equal(await p.locator("#action-confirm-dialog").isVisible(),false);
 assert.deepEqual(evidence(await activeSave(p)),evidence(base.s));
 scenarios.push({stage:"invalid",toast:await p.locator("#toast").textContent()});
 await choose(p,payload.bytes,payload.filename);
 const modal=p.getByRole("dialog",{name:"還原戰役備份"});
 await modal.waitFor();
 const box=await modal.boundingBox(); assert.ok(box && box.x>=0 && box.x+box.width<=width+1);
 await use(modal.getByRole("button",{name:"取消",exact:true})); await modal.waitFor({state:"hidden"});
 assert.deepEqual(evidence(await activeSave(p)),evidence(base.s));
 scenarios.push({stage:"cancel",snapshot:evidence(await activeSave(p))});
 await choose(p,payload.bytes,payload.filename);
 await modal.waitFor();
 await Promise.all([p.waitForEvent("framenavigated",{timeout:60000}),use(modal.getByRole("button",{name:"確認還原",exact:true}))]);
 await p.waitForFunction(()=>!!window.warClash?.getState,{},{timeout:60000});
 const restored=await activeSave(p);
 const mismatch=restored.money!==payload.s.money||restored.time!==payload.s.time;
 scenarios.push({stage:"restored",expected:evidence(payload.s),snapshot:evidence(restored),visibleMoney:await p.locator("#money").textContent(),mismatch});
 // Reloaded campaign may still show its normal welcome overlay; leave if needed via game UI.
 if(await p.locator("#begin").isVisible()) await use(p.locator("#begin"));
 if(await p.locator("#pause").getAttribute("aria-label")==="暫停遊戲") await use(p.locator("#pause"));
 const previous=await exportState(p,true);
 assert.deepEqual(evidence(previous.s),evidence(base.s));
 scenarios.push({stage:"previous-download",filename:previous.filename,sha:previous.sha256,snapshot:evidence(previous.s)});
 const lifecycle = new Set(["beforeunload","pagehide","visibilitychange"]);
 const replacementIndex = writes.findLastIndex(x=>x.label==="目的" && x.k==="warclash-local-before-cloud");
 assert.ok(replacementIndex>=0);
 const restoredWrites = writes.slice(replacementIndex+1).filter(x=>x.k==="warclash-save");
 assert.equal(restoredWrites[0]?.money,payload.s.money);
 assert.ok(!restoredWrites.some(x=>lifecycle.has(x.event)&&x.money===base.s.money),
   "舊頁面的關閉事件不得覆寫還原狀態");
 assert.equal(mismatch,false,"重新載入後必須保留匯入的存檔");
 const ordinaryWriteIndex=writes.length;
 await p.goto("about:blank");
 assert.ok(writes.slice(ordinaryWriteIndex).some(x=>x.k==="warclash-save"&&lifecycle.has(x.event)),
   "正常離開新頁面仍應儲存");
 assert.deepEqual(errors,[]);
 assert.deepEqual(dialogs,[]);
 console.log(JSON.stringify({width,ok:!mismatch,scenarios,errors,dialogs,lastWrites:writes.slice(-18)}));
 await dst.context.close();
}catch(e){console.error(JSON.stringify({width,ok:false,scenarios,errors,dialogs,lastWrites:writes.slice(-18),error:e.message,stack:e.stack}));throw e;}
finally{await browser.close();await new Promise(r=>server.close(r));}

