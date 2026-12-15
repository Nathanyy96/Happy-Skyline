import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

const server = createStaticServer();
await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", resolve);
});
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const url = `http://127.0.0.1:${server.address().port}/`;
  const active = (page) => page.evaluate(() => {
    const el = document.activeElement;
    return {tag: el.tagName, id: el.id, visible: el.matches(":focus-visible"),
      inGuide: !!el.closest("#overlay")};
  });
  async function clickCanvas(page) {
    const point = await page.evaluate(() => {
      const rect = document.querySelector("#world canvas").getBoundingClientRect();
      for (const fy of [.45, .38, .53, .3]) {
        for (const fx of [.5, .57, .44, .64, .40]) {
          const x = Math.round(rect.left + rect.width * fx), y = Math.round(rect.top + rect.height * fy);
          if (document.elementFromPoint(x, y)?.matches("#world canvas")) return {x, y};
        }
      }
      return null;
    });
    if (!point) throw Error("找不到可點畫布："+ JSON.stringify(await page.evaluate(() => ({
      rect: document.querySelector("#world canvas")?.getBoundingClientRect().toJSON(),
      hit: document.elementFromPoint(innerWidth/2, innerHeight*.45)?.outerHTML.slice(0,180),
      overlay: document.querySelector("#overlay")?.hidden,
      w:innerWidth,h:innerHeight,
    }))));

    await page.mouse.click(point.x, point.y);
    return point;
  }
  let page = await browser.newPage({ viewport: {width:1365,height:900} });
  const errors = [], dialogs = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("dialog", d => {dialogs.push(d.type()); return d.dismiss();});
  // 一般入口，實際點畫布後只靠鍵盤；不能透過測試函式設定焦點。
  await page.goto(url, {waitUntil: "domcontentloaded"});
  await page.locator("#begin").click();
  await clickCanvas(page);
  const initialTarget = await page.locator("#targetname").textContent();
  await page.keyboard.press("Tab");
  const forward = await active(page);
  assert.ok(forward.visible && ["A", "BUTTON", "SELECT", "INPUT"].includes(forward.tag),
    "點戰場後 Tab 必須能將焦點移到可操作介面");
  await page.keyboard.press("Tab");
  assert.ok((await active(page)).visible, "連續 Tab 仍應保留可見焦點");
  await clickCanvas(page);
  const reverse = [];
  // 從畫布反向離開時，Chromium 可先走進自己的網址列，再走回本頁末端。
  for (let i=0; i<3; i++) {
    await page.keyboard.press("Shift+Tab");
    reverse.push(await active(page));
    if (reverse.at(-1).visible && reverse.at(-1).tag !== "BODY") break;
  }
  assert.ok(reverse.some(el => el.visible && el.tag !== "BODY"),
    "反向 Tab 必須能返回有可見焦點的遊戲控制");
  assert.equal(await page.locator("#targetname").textContent(), initialTarget,
    "移動鍵盤焦點不能換城");
  await page.locator("#help").click();
  assert.match(await page.locator("#help-play").textContent(), /J 巡檢我方重鎮.*Tab.*Shift\+Tab/);
  for (let i=0; i<7; i++) {
    await page.keyboard.press(i===0?"Shift+Tab":"Tab");
    assert.ok((await active(page)).inGuide, "指南開著仍須保留原有焦點限制");
  }
  await page.keyboard.press("Escape");
  assert.equal((await active(page)).id, "help");
  console.log(JSON.stringify({fresh:true,forward,reverse,guideRestoresFocus:true}));

  // 獨立測試局只用引擎測試入口建立兩座既有佔領城；驗收指令皆用真實按鍵。
  await page.close();
  page = await browser.newPage({viewport:{width:1365,height:900}});
  page.on("pageerror", e => errors.push(e.message));
  page.on("dialog", d => {dialogs.push(d.type()); return d.dismiss();});
  await page.goto(url+"?selftest&world", {waitUntil:"domcontentloaded"});
  await page.waitForFunction(() => !!window.warClash?.test);
  const [first,second] = await page.evaluate(() => {
    const {cities,test}=window.warClash;
    test.clear();
    for (const city of cities) city.owned=false;
    for (const [i,tier] of [[0,3],[1,2]]) {
      test.capture(cities[i]);
      if (!cities[i].owned) throw Error("隔離測試局未完成接管");
      cities[i].fortressTier=tier;
    }
    test.selectCity(2);
    return [cities[0].name,cities[1].name];
  });
  await clickCanvas(page);
  const target = () => page.locator("#targetname").textContent();
  await page.keyboard.down("j");
  assert.equal(await target(),first);
  await page.keyboard.down("j");
  assert.equal(await target(),first,"按住 J 的重複鍵事件不能跳到下一座");
  await page.keyboard.up("j");
  await page.keyboard.press("Shift+j");
  assert.equal(await target(),first,"Shift+J 不應觸發巡檢");
  await page.keyboard.press("j");
  assert.equal(await target(),second);
  await page.locator("#renamecity").click();
  const input=page.locator("#av-name-input");
  await input.fill("");
  await input.press("j");
  assert.equal(await input.inputValue(),"j","命名時 j 必須輸入文字");
  assert.equal(await target(),second,"輸入名稱時不能巡檢");
  await page.locator("#av-cancel").click();
  assert.deepEqual(errors,[]);
  assert.deepEqual(dialogs,[]);
  console.log(JSON.stringify({isolatedFixture:true,cycled:[first,second],repeatIgnored:true,
    modifierIgnored:true,renamingAcceptsJ:true,pageErrors:errors,nativeDialogs:dialogs}));
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
