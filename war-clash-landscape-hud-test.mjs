import assert from 'node:assert/strict';
import { createStaticServer } from './dist/war-clash/server.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const server = createStaticServer();
await new Promise(resolve => server.listen(Number(process.env.TEST_PORT) || 0, '127.0.0.1', resolve));
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ['--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  for (const [width,height,touch] of [[844,390,true],[780,360,true],[1215,390,true],[1360,390,true],[390,844,true],[1365,900,false]]) {
    const c = await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch});
    const p = await c.newPage(), errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('requestfailed',r=>errors.push(r.url()));
    const press = id=>p.locator(id)[touch?'tap':'click']({timeout:20000});
    const url = 'http://127.0.0.1:'+server.address().port+'/';
    const state = () => p.evaluate(() => {const s=warClash.getState(); return [s.paused,s.time];});
    const measure = () => p.evaluate(() => Object.fromEntries(['pause','soundtoggle','speedtoggle','lightingtoggle'].map(id=>{
      const e=document.getElementById(id),r=e.getBoundingClientRect();
      return [id,[r.left,r.right,document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.id]];
    })));
    if(process.env.BASELINE_CSS) await p.route('**/style.css',route=>route.fulfill({path:process.env.BASELINE_CSS,contentType:'text/css'}));
    await p.goto(url); await press('#begin'); await p.evaluate(()=>document.fonts.ready);
    const bounds = await measure();
    for (const [id,[left,right,hit]] of Object.entries(bounds)) {
      assert.ok(left>=0 && right<=width && hit===id, JSON.stringify({width,height,id,bounds}));
    }
    assert.equal((await state())[0],false);
    if (touch) await press('#pause');
    else {await p.locator('#pause').focus();await p.keyboard.press('Enter'); assert.equal(await p.locator('#pause').evaluate(e=>e===document.activeElement),true);}
    const paused=await state(), clock=()=>p.locator('#clock').innerText();
    const beforeClock=await clock();
    const signature=async()=>Promise.all(['#targetname','#objective','#army'].map(id=>p.locator(id).innerText()));
    const beforeSwipe=await signature();
    const strip=p.locator('header > .resources');
    let swipe=null;
    if (touch && [780,844].includes(width)) {
      const b=await strip.boundingBox();
      const cdp=await c.newCDPSession(p);
      const send=(type,x)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x===undefined?[]:[{x,y:Math.round(b.y+b.height/2),id:1}]});
      const start=Math.round(b.x+b.width-14), end=Math.round(b.x+14);
      await send('touchStart',start);
      for(let i=1;i<=12;i++) {await send('touchMove',Math.round(start+(end-start)*i/12));await p.waitForTimeout(20);}
      await send('touchEnd');
      swipe=await strip.evaluate(e=>[e.scrollLeft,e.scrollWidth-e.clientWidth,e.lastElementChild.getBoundingClientRect().right,e.getBoundingClientRect().right]);
      await p.waitForFunction(()=>{const e=document.querySelector('header > .resources');return e.scrollLeft>0 && e.lastElementChild.getBoundingClientRect().right<=e.getBoundingClientRect().right+1;});
      assert.deepEqual(await signature(),beforeSwipe);
      assert.deepEqual(await measure(),bounds);
    }
    assert.equal(paused[0],true);
    await p.waitForTimeout(800);
    assert.deepEqual(await state(),paused); assert.equal(await clock(),beforeClock);
    const sound=()=>p.locator('#soundtoggle').innerText();
    const from=await sound();await press('#soundtoggle');const to=await sound();assert.notEqual(from,to);
    await press('#pause');await p.waitForFunction(t=>warClash.getState().time>t,paused[1]);
    await p.waitForFunction(t=>document.querySelector("#clock").textContent!==t,beforeClock);
    await p.reload();await p.waitForFunction(()=>document.querySelector('#soundtoggle'));
    assert.equal(await sound(),to);
    let largeTreasury=null;
    if (width===1360) {
      // 只修改本次測試訪客的本機戰役存檔。
      await p.waitForFunction(()=>localStorage.getItem('warclash-save'));
      await p.addInitScript(()=>{
        const raw=localStorage.getItem('warclash-save');
        if (!raw) return;
        const save=JSON.parse(raw);
        Object.assign(save,{money:450000,supplyStock:1900,fuelStock:1800});
        localStorage.setItem('warclash-save',JSON.stringify(save));
      });
      await p.reload();
      await p.waitForFunction(()=>{const funds=Number(document.querySelector('#money')?.textContent.replace(/\D/g,'')); return funds>=450000&&funds<=450100&&document.querySelector('#soundtoggle');});
      largeTreasury={bounds:await measure(),labels:await p.locator('#money,#hudsupply,#hudfuel').allTextContents()};
      for (const [id,[left,right,hit]] of Object.entries(largeTreasury.bounds)) {
        assert.ok(left>=0 && right<=width && hit===id, JSON.stringify({width,height,id,largeTreasury}));
      }
    }
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({width,height,bounds,paused,beforeClock,swipe,sound:[from,to],persisted:true,largeTreasury,errors}));
    await c.close();
  }
} finally {await browser.close();server.close();}
