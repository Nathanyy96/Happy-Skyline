import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

const server = createStaticServer();
let browser;
const matrix = [[320,700],[360,780],[360,800],[360,844],[390,844],[430,932],[844,390],[1024,768]];
const chosen = process.env.WC_CASE ? matrix.filter(([w,h])=>process.env.WC_CASE===w+"x"+h) : matrix;
assert.ok(chosen.length, "必須有尺寸要驗證");
try {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  for (const [width,height] of chosen) {
    const mobile = width < 1000;
    const page = await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile});
    const errors=[],dialogs=[];
    page.on("pageerror", e=>errors.push(e.message));
    page.on("dialog", d=>{dialogs.push(d.type());d.dismiss();});
    try {
      await page.goto("http://127.0.0.1:"+server.address().port+"/", {waitUntil:"domcontentloaded"});
      if (mobile) await page.locator("#begin").click();
      else { await page.locator("#begin").focus(); await page.keyboard.press("Enter"); }
      await page.locator("#overlay").waitFor({state:"hidden"});
      await page.waitForFunction(()=>window.warClash?.renderer.capabilities.isWebGL2 === true);
      const opener=page.locator("#eventtab"), panel=page.locator("#battlelog"), close=page.locator("#closelog");
      const oldTarget=await page.locator("#targetcity").inputValue();
      const tapBox=async (box) => {
        const pt=[box.x+box.width/2,box.y+box.height/2];
        if(mobile) await page.touchscreen.tap(...pt); else await page.mouse.click(...pt);
      };
      const targetAt=async (box)=>page.evaluate(({x,y,width,height})=>document.elementFromPoint(x+width/2,y+height/2)?.closest("button,canvas")?.id,box);
      if (!mobile) await opener.scrollIntoViewIfNeeded();
      const before=await opener.boundingBox();
      assert.equal(await targetAt(before),"eventtab","開關點位不能被小地圖／戰術欄攔下");
      if(mobile){
        const startDockState=await page.locator("#docktoggle").getAttribute("aria-expanded");
        await page.locator("#docktoggle").tap();
        await page.waitForFunction(initial=>document.querySelector("#docktoggle").getAttribute("aria-expanded") !== initial, startDockState);
      }
      assert.equal(await targetAt(before),"eventtab","建設列收合不能改變已瞄準的事件入口");
      await tapBox(before);
      await panel.waitFor({state:"visible"});
      assert.equal(await opener.getAttribute("aria-expanded"),"true");
      assert.equal(await targetAt(before),"eventtab","開啟後，事件入口不能被面板內的篩選遮住");
      const closeBox=await close.boundingBox();
      if(mobile) assert.ok(closeBox.width>=44&&closeBox.height>=44,"手機關閉目標至少 44×44");
      assert.equal(await targetAt(closeBox),"closelog");
      const choose=page.locator('[data-logfilter="ally"]');
      await (mobile?choose.tap():choose.click());
      assert.equal(await choose.evaluate(e=>e.classList.contains("active")),true);
      await tapBox(before);
      await panel.waitFor({state:"hidden"});
      await tapBox(before);
      await panel.waitFor({state:"visible"});
      assert.equal(await choose.evaluate(e=>e.classList.contains("active")),true,"關閉後保留篩選");
      await (mobile?close.tap():close.click());
      await panel.waitFor({state:"hidden"});
      assert.equal(await page.evaluate(()=>document.activeElement?.id),"eventtab");
      if (width===360&&height===780 || width===844&&height===390 || !mobile) {
        await opener.focus();
        await page.keyboard.press("Enter");
        await panel.waitFor({state:"visible"});
        assert.equal(await page.evaluate(()=>document.activeElement?.id),"closelog");
        await page.keyboard.press("Tab");
        assert.equal(await page.evaluate(()=>document.activeElement?.dataset.logfilter),"all");
        await page.keyboard.press("Escape");
        await panel.waitFor({state:"hidden"});
        assert.equal(await page.evaluate(()=>document.activeElement?.id),"eventtab");
      }
      if (width===360&&height===780 || width===844&&height===390) {
        // 用瀏覽器樣式模擬 200% 文字，不改地圖、存檔或引擎。
        await panel.evaluate(el=>{
          for(const e of [document.getElementById("eventtab"),...el.querySelectorAll("b,span,button,ul")]){
            const size=parseFloat(getComputedStyle(e).fontSize);
            e.style.fontSize=size*2+"px";
          }
        });
        const enlarged=await opener.boundingBox();
        assert.equal(await targetAt(enlarged),"eventtab");
        await tapBox(enlarged);
        await panel.waitFor({state:"visible"});
        const largeClose=await close.boundingBox(), logBox=await panel.boundingBox();
        assert.equal(await targetAt(largeClose),"closelog");
        assert(largeClose.height>=44&&largeClose.width>=44&&logBox.y+logBox.height<=height);
        if (width===360&&height===780) {
          // 手機直式另驗證觸控；先暫停，避免戰報更新覆寫純版面測試列。
          const pause = page.locator("#pause");
          if (await pause.getAttribute("aria-label") === "暫停遊戲") await pause.tap();
          assert.equal(await pause.getAttribute("aria-label"),"繼續遊戲");
        }
        // 只填測試列驗證大量清單的捲動，不計入戰役事件驗收。
        const list=page.locator("#battleloglist");
        await list.evaluate(el=>{
          for(let i=0;i<30;i++){
            const li=document.createElement("li");
            li.textContent="版面測試列 "+i;
            el.append(li);
          }
        });
        const listBox=await list.boundingBox();
        assert(listBox.height>=20,"放大字體時，清單仍須保留可閱讀區域");
        await page.mouse.move(listBox.x+listBox.width/2,listBox.y+listBox.height/2);
        await page.mouse.wheel(0, 80);
        await page.waitForFunction(()=>document.querySelector("#battleloglist").scrollTop>0);
        const afterScroll=await close.boundingBox();
        assert.deepEqual(afterScroll,largeClose,"捲動清單不移動關閉按鈕");
        if (width===360&&height===780) {
          // 驗證手機真實滑動可捲動清單，保留原本的滾輪驗證。
          await list.evaluate(el=>{el.scrollTop=0;}); // 從清單頂端另驗證觸控。
          const touch = await page.context().newCDPSession(page);
          const x = Math.round(listBox.x + listBox.width/2);
          const bottom = Math.round(listBox.y + listBox.height*.8), top = Math.round(listBox.y + 4);
          await touch.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y:bottom}]});
          for(let step=1;step<=8;step++) {
            await touch.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x,y:bottom+(top-bottom)*step/8}]});
            await page.waitForTimeout(25);
          }
          await touch.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
          await page.waitForFunction(()=>document.querySelector("#battleloglist").scrollTop>0);
          await touch.detach();
          assert.deepEqual(await close.boundingBox(),largeClose,"手機捲動也不移動關閉按鈕");
        }
        await close.tap();
        await panel.waitFor({state:"hidden"});
      }
      assert.equal(await page.locator("#targetcity").inputValue(),oldTarget,"事件操作不能改變目標城");
      assert.deepEqual(errors,[]);
      assert.deepEqual(dialogs,[]);
      console.log(`PASS ${width}×${height}：點按開關、篩選保留、可回復焦點，未誤觸目標城`);
    } finally { await page.close(); }
  }
} finally {
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
