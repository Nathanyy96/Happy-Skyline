import assert from "node:assert/strict";
import {chromium} from "playwright";
import {createStaticServer} from "./dist/war-clash/server.js";
const server=createStaticServer();
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const browser=await chromium.launch({executablePath:process.env.CHROME,args:["--disable-dev-shm-usage","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try {
const results=await Promise.all([[1365,900],[390,844]].map(async ([width,height])=>{
  const touch=width===390,page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch});
  const errors=[],dialogs=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("dialog",e=>{dialogs.push(e.type());e.dismiss();});
  const use=async s=>touch?page.locator(s).tap({timeout:45000}):page.locator(s).click({timeout:45000});
  const money=async()=>Number((await page.locator("#money").innerText()).replaceAll(",",""));
  const scout=page.locator("#scout"),target=page.locator("#targetcity");
  const choose=async name=>{
    const value=await target.evaluate((el,name)=>[...el.options].find(o=>o.textContent.includes(name))?.value,name);
    assert.notEqual(value,undefined,name);
    await target.selectOption(value);
    assert.equal(await page.locator("#targetname").innerText(),name);
  };
  const clock=async()=> (await page.locator("footer").textContent()).match(/\d{2}:\d{2}/)?.[0];
  try{
    await page.goto(`http://127.0.0.1:${server.address().port}/`,{waitUntil:"domcontentloaded"});
    await use("#begin"); await use("#pause");
    assert.equal(await page.locator("#state").innerText(),"作戰已暫停");
    await choose("南河港");
    const before=await money(), time=await clock();
    assert.equal(await scout.innerText(),"偵查 $100");
    await use("#scout");
    const immediate=await money();
    assert.equal(await scout.innerText(),"偵查剩 4 秒");
    assert.equal(await scout.isDisabled(),true);
    await choose("長夜港");
    assert.equal(await scout.innerText(),"偵查 $100");
    await choose("南河港");
    assert.equal(await scout.innerText(),"偵查剩 4 秒");
    const whilePaused=await money();
    assert.equal(await clock(),time);
    await use("#pause");
    await page.waitForFunction(()=>document.querySelector("#scout").textContent==="情報已掌握",null,{timeout:45000});
    const complete=await scout.innerText();
    await choose("長夜港");
    assert.equal(await scout.innerText(),"偵查 $100");
    assert.deepEqual(errors,[]);assert.deepEqual(dialogs,[]);
    console.log(JSON.stringify({width,before,immediate,whilePaused,complete,time,errors,dialogs}));
    assert.equal(immediate,before-100,"暫停時接受偵查須即時顯示一次扣款");
    assert.equal(whilePaused,immediate,"切換目標不再次扣款");
    return null;
  } catch(e){return e;} finally {await page.close();}
}));
for(const e of results) if(e) console.error(e);
if(results.some(Boolean)) process.exitCode=1;
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
