import {chromium} from 'playwright'; import assert from 'node:assert/strict'; import {createStaticServer} from './dist/war-clash/server.js';
const s=createStaticServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const b=await chromium.launch({executablePath:process.env.CHROME,args:['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{for(const width of [1365,390]){
  const m=width<500,p=await b.newPage({viewport:{width,height:900},hasTouch:m,isMobile:m}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  const use=l=>m?l.tap():l.click(), speed=p.locator('#speedtoggle'),read=async()=>{await speed.waitFor();return [await speed.innerText(),await speed.getAttribute('aria-pressed')];};
  const reload=async()=>{await p.reload({waitUntil:'domcontentloaded'});return read();};
  assert.equal((await p.goto('http://127.0.0.1:'+s.address().port+'/',{waitUntil:'domcontentloaded'})).status(),200);await speed.waitFor({state:'attached'});if(await p.locator('#begin').isVisible())await use(p.locator('#begin'));assert.deepEqual(await read(),['1x','false']);
  const rows=[];
  for(const n of m?[2,3,1]:[3,1,2]){
    if(m)await use(speed);else{await p.locator('canvas').first().click({position:{x:500,y:300}});await p.keyboard.press(String(n));}
    const expected=[n+'x',String(n!==1)];assert.deepEqual(await read(),expected);const after=await reload();rows.push({n,after});
    assert.deepEqual(after,expected);
  }
  let typed=null;
  if(!m){
    await use(p.locator('.tab[data-tab="alliance"]'));await use(p.getByText(/命名主城（/).first());
    const field=p.locator('#av-name-input');await field.fill('');await field.pressSequentially('123');typed=await field.inputValue();assert.equal(typed,'123');assert.deepEqual(await read(),['2x','true']);
    await use(p.locator('#av-cancel'));assert.deepEqual(await reload(),['2x','true']);
  }
  assert.deepEqual(errors,[]);console.log(JSON.stringify({width,rows,typed,errors}));
  await p.close();
}}finally{await b.close();await new Promise(r=>s.close(r));}
