import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

const server = createStaticServer();
await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
const browser = await chromium.launch({executablePath:process.env.CHROME,args:["--disable-dev-shm-usage","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try {
  const outcome = await Promise.all([[1365,900],[390,844]].map(async ([width,height]) => {
    const mobile = width === 390;
    const page = await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile});
    const errors = [], dialogs = [];
    page.on("pageerror", e=>errors.push(e.message));
    page.on("dialog", e=>{dialogs.push(e.type());e.dismiss();});
    const act = async selector => {
      const l=page.locator(selector);
      await l.waitFor({state:"visible",timeout:45000});
      const r=await l.boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2;
      assert.ok(await page.evaluate(({selector,x,y})=>!!document.elementFromPoint(x,y)?.closest(selector),{selector,x,y}),selector);
      if(mobile) await page.touchscreen.tap(x,y); else await page.mouse.click(x,y);
    };
    const snapshot = () => page.evaluate(() => {
      const el = s=>document.querySelector(s);
      const r = el("#state").getBoundingClientRect(), a = el("#overlay article").getBoundingClientRect();
      const overlaps = !(r.right<a.left || r.left>a.right || r.bottom<a.top || r.top>a.bottom);
      return {status:el("#state").textContent,pauseLabel:el("#pause").getAttribute("aria-label"),
        clock:el("footer").textContent.match(/\d{2}:\d{2}/)?.[0], money:el("#money").textContent,
        overlay:!el("#overlay").hidden, focus:document.activeElement.id, overlaps,
        footerRect:[r.x,r.y,r.width,r.height], articleRect:[a.x,a.y,a.width,a.height]};
    });
    try {
      await page.goto(`http://127.0.0.1:${server.address().port}/`,{waitUntil:"domcontentloaded"});
      await act("#begin");
      if(mobile && !await page.locator("#help").isVisible()) await act("#logisticstoggle");
      const waitClockChange = async start => page.waitForFunction(clock =>
        document.querySelector("footer").textContent.match(/\d{2}:\d{2}/)?.[0] !== clock, start, {timeout:45000});
      await waitClockChange((await snapshot()).clock);
      const running = await snapshot();
      assert.equal(running.status,"作戰進行中");
      await act("#help");
      const open = await snapshot();
      await page.waitForTimeout(4000);
      const still = await snapshot();
      if(process.env.QA_SHOTS){
        fs.mkdirSync(process.env.QA_SHOTS,{recursive:true});
        await page.screenshot({path:process.env.QA_SHOTS+"/guide-"+width+".png",timeout:50000});
      }
      assert.equal(open.overlay,true);
      assert.equal(still.clock,open.clock);
      assert.equal(still.money,open.money);
      await act("#begin");
      const closed = await snapshot();
      assert.equal(closed.overlay,false);
      assert.equal(closed.status,"作戰進行中");
      assert.equal(closed.focus,"help");
      await waitClockChange(closed.clock);
      await act("#pause");
      await act("#help");
      const manualOpen = await snapshot();
      if(mobile) await act("#closehelp");
      else await page.keyboard.press("Escape");
      const manualClosed = await snapshot();
      assert.equal(manualClosed.overlay,false);
      assert.equal(manualClosed.status,"作戰已暫停");
      assert.equal(manualClosed.pauseLabel,"繼續遊戲");
      assert.equal(manualClosed.focus,"help");
      await act("#pause");
      const resumed = await snapshot();
      assert.equal(resumed.status,"作戰進行中");
      assert.equal(resumed.pauseLabel,"暫停遊戲");
      await waitClockChange(resumed.clock);
      assert.deepEqual(errors,[]);
      assert.deepEqual(dialogs,[]);
      console.log(JSON.stringify({width,running,open,still,closed,manualOpen,manualClosed,resumed,errors,dialogs}));
      assert.equal(open.status,"作戰已暫停","開啟指南可見狀態應和實際暫停一致");
      assert.equal(open.pauseLabel,"繼續遊戲");
      assert.equal(manualOpen.status,"作戰已暫停");
      return null;
    } catch(error) { return error; }
    finally { await page.close(); }
  }));
  for(const error of outcome) if(error) console.error(error);
  if(outcome.some(Boolean)) process.exitCode=1;
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
