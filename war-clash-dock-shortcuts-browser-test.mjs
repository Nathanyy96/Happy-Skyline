import assert from "node:assert/strict";
import {chromium} from "playwright";
import {createStaticServer} from "./dist/war-clash/server.js";
const server=createStaticServer();
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const browser=await chromium.launch({executablePath:process.env.CHROME,args:["--disable-dev-shm-usage","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try {
const failures=[];
for(const [width,height] of [[1365,900],[390,844]]) {
  const touch=width===390,page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch});
  const errors=[],dialogs=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("dialog",e=>{dialogs.push(e.type());e.dismiss();});
  const use=async(l)=>touch?l.tap({timeout:30000}):l.click({timeout:30000});
  const tab=name=>page.locator(`.tab[data-tab="${name}"]`);
  const read=async()=>page.evaluate(()=>({tab:document.querySelector(".tab.active").dataset.tab,focus:document.activeElement.id||document.activeElement.dataset.tab||document.activeElement.tagName}));
  try {
    await page.goto(`http://127.0.0.1:${server.address().port}/`,{waitUntil:"domcontentloaded"});
    await use(page.locator("#begin"));
    const focus=await read();
    const shortcuts=[];
    if(!touch){
      await page.keyboard.press("u");shortcuts.push(await read());
      await use(tab("units"));
      await page.keyboard.press("b");shortcuts.push(await read());
      await page.mouse.click(590,415);await page.keyboard.press("u");shortcuts.push(await read());
    }
    await use(tab("units"));assert.equal((await read()).tab,"units");
    await use(tab("alliance"));
    const rename=page.locator('[data-ally-action="ally-rename-home"]');
    if(!await rename.isVisible()) await use(page.getByText(/命名主城（/).first());
    else await use(rename);
    const field=page.locator("#av-name-input");
    await field.fill("");
    await field.pressSequentially("bu123");
    const typed=await field.inputValue();
    assert.equal(typed,"bu123");
    assert.equal((await read()).tab,"alliance");
    await page.keyboard.press("Tab");
    assert.equal((await read()).focus,"av-cancel");
    await page.keyboard.press("b");
    await page.keyboard.press("u");
    assert.equal((await read()).tab,"alliance","模式對話框裡的按鈕焦點不能切換背景分頁");
    await use(page.locator("#av-cancel"));
    await use(tab("build"));
    assert.equal((await read()).tab,"build");
    console.log(JSON.stringify({width,focus,shortcuts,typed,errors,dialogs}));
    assert.deepEqual(errors,[]);assert.deepEqual(dialogs,[]);
    if(!touch) assert.deepEqual(shortcuts.map(x=>x.tab),["units","build","units"]);
  } catch(e) { failures.push(e); } finally { await page.close(); }
}
for(const e of failures) console.error(e);
if(failures.length)process.exitCode=1;
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
