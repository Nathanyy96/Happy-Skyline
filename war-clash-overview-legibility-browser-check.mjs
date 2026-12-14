import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {createStaticServer} from './dist/war-clash/server.js';
const server=createStaticServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const css=readFileSync('flat-overview-candidate.css','utf8');
const rgb=s=>s.match(/[\d.]+/g)?.map(Number)??[];
const brightness=p=>p.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
  .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
try{
for(const width of [1365,390]){
  for(const flat of [false,true]){
  const touch=width<500;
  const context=await browser.newContext({viewport:{width,height:touch?844:900},hasTouch:touch,isMobile:touch,deviceScaleFactor:1});
  const p=await context.newPage();p.setDefaultTimeout(25000);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>localStorage.setItem('warclash-quality','2'));
  if(flat)await p.route('**/style.css',r=>r.fulfill({contentType:'text/css',body:css}));
  const act=s=>p.locator(s)[touch?'tap':'click']();
  const selectors=['header','.mission','.target','.dock','#overview','#homeview','#quality','#targettoggle','#focuscity','#campaign-map-name','.resource-label'];
  const sample=()=>p.evaluate((sel)=>Object.fromEntries(sel.map(s=>{
    const el=document.querySelector(s),st=getComputedStyle(el);
    return [s,{display:st.display,visibility:st.visibility,blur:st.backdropFilter,bg:st.backgroundColor,fg:st.color,hidden:el.hidden,box:!!el.getClientRects().length}];
  })),selectors);
  const overview=()=>p.locator('#app').evaluate(e=>e.classList.contains('overview-active'));
  await p.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'domcontentloaded'});
  await act('#begin');
  await act('#pause');
  const near=await sample();
  await act('#overview');
  assert.ok(await overview());
  const farDay=await sample();
  if(flat)assert.ok(['header','.mission','.target','.dock'].every(s=>farDay[s].blur==='none'));
  const compound=(p,a,field)=>p.map((v,i)=>v*a+(1-a)*field[i]);
  const contrasts={};
  for(const key of ['.mission','.target','.dock']){
    if(!farDay[key].box)continue;
    const b=rgb(farDay[key].bg), f=rgb(farDay[key].fg);
    if(b.length<3||f.length<3)continue;
    const backgrounds=[[255,255,255],[0,0,0]].map(ground=>compound(b.slice(0,3),b[3]??1,ground));
    contrasts[key]=backgrounds.map(back=>(brightness(f.slice(0,3))+.05)/(brightness(back)+.05));
  }
  if(flat) await p.screenshot({path:'flat-'+width+'-day.png',timeout:25000});
  for(let i=0;i<2;i++)await act('#lightingtoggle');
  const farNight=await sample();
  if(flat) await p.screenshot({path:'flat-'+width+'-night.png',timeout:25000});
  await act('#homeview');
  assert.equal(await overview(),false);
  const back=await sample();
  for(const key of ['header','.mission','.target','.dock'])assert.equal(back[key].blur,near[key].blur,key+' near restore');
  await act('#overview'); assert.ok(await overview());
  if(!touch) {
    await p.mouse.move(720,400);await p.mouse.wheel(0,-500);
    await p.waitForFunction(()=>!document.querySelector('#app').classList.contains('overview-active'));
    await act('#overview');assert.ok(await overview());
    await p.locator('#targetname').click();
    await p.keyboard.down('ArrowRight');
    try {await p.waitForFunction(()=>!document.querySelector('#app').classList.contains('overview-active'));}
    finally{await p.keyboard.up('ArrowRight');}
  } else {
    const cdp=await context.newCDPSession(p);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:175,y:390,id:1}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:232,y:435,id:1}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    if(await overview())await act('#homeview'); // movement outside any camera control remains a safe no-op
  }
  await act('#overview');assert.ok(await overview());
  await act('#homeview');assert.equal(await overview(),false);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({width,flat,once:{near,farDay,farNight,back},contrasts,errors}));
  await context.close();
  }
}
}finally{await browser.close();await new Promise(r=>server.close(r))}
