import a from 'node:assert/strict';
import {chromium} from 'playwright';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createStore}=require('./save-service.cjs'),{createServer}=require('./server.cjs');
const s=createServer({store:createStore(':memory:')});
await new Promise(r=>s.listen(0,'127.0.0.1',r));
const b=await chromium.launch({executablePath:process.env.CHROME || undefined,headless:true,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
const p=await b.newPage({viewport:{width:1365,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>{errors.push('unexpected dialog '+d.type());d.dismiss();});
await p.goto('http://127.0.0.1:'+s.address().port+'/war-clash/',{waitUntil:'domcontentloaded'});
await p.locator('#begin').click();
await p.locator('#pause').click(); a.equal(await p.evaluate(()=>window.warClash.getState().paused),true);
const f=await p.evaluate(()=>{
 const g=window.warClash;
 const picked=g.cities.filter(c=>!c.owned&&c.maxfort>0&&!c.abandoned&&
   c.facilities.some(f=>f.type==='repair'&&f.hp>0)).slice(0,2);
 if(picked.length!==2)throw Error('no two operating municipal workshops');
 for(const u of g.units)u.dead=true;
 for(const [i,c] of picked.entries()){
   c.fort=0;c.defMesh.visible=false;c.scouted=true;c.stock=25;
   c.rebuildDelay=0;c.fortRepairElapsed=undefined;c.lastFortAssaultAt=undefined;
   c.alliedDefenseDamageUntil=0;c.uprising=false;
   if(i===1)for(const f of c.facilities.filter(f=>f.type==='repair')) {f.hp=0;f.mesh.visible=false;}
 }
 return {idx:picked.map(c=>c.index),names:picked.map(c=>c.name),at:g.getState().time,layout:g.campaignLayout};
});
a.notEqual(f.layout,'legacy');
await p.locator('#targetcity').selectOption(String(f.idx[0]));
a.equal(await p.locator('#targetname').textContent(),f.names[0]);
a.match(await p.locator('#fortdetail').innerText(),/工事耐久 0／/);
await p.locator('#speedtoggle').click();await p.locator('#speedtoggle').click();
a.match(await p.locator('#speedtoggle').innerText(),/3x/);
await p.locator('#pause').click();
await p.waitForFunction(({at,i})=>{
 const g=window.warClash,c=g.cities[i];
 return g.getState().time>=at+6 && c.rebuildDelay>=6;
},{at:f.at,i:f.idx[0]},{timeout:50000});
const pre=await p.evaluate(([i,j])=>{const g=window.warClash,c=g.cities[i],d=g.cities[j];return {t:g.getState().time,fort:c.fort,dfort:d.fort,cstock:c.stock,progress:c.fortRepairElapsed??null,quiet:c.rebuildDelay,pause:c.fortRepairPause,display:document.querySelector('#fortdetail').innerText};},f.idx);
a.equal(pre.fort,0);a.equal(pre.dfort,0);a.match(pre.pause,/停火等待/);
await p.waitForFunction(i=>{const c=window.warClash.cities[i];return c.fortRepairElapsed>=1&&c.fort>0;},f.idx[0],{timeout:65000});
const live=await p.evaluate(([i,j])=>{const g=window.warClash,c=g.cities[i],d=g.cities[j];return {t:g.getState().time,fort:c.fort,max:c.maxfort,repair:c.fortRepairElapsed,dfort:d.fort,stationDown:d.facilities.every(f=>f.type!=='repair'||f.hp===0),vis:c.defMesh.visible,quiet:c.rebuildDelay,display:document.querySelector('#fortdetail').innerText};},f.idx);
a.ok(live.fort>0&&live.fort<live.max*.3);a.equal(live.dfort,0);a.equal(live.stationDown,true);a.equal(live.vis,true);a.match(live.display,/施工 \d+%/);
await p.locator('#targetcity').selectOption(String(f.idx[1]));
a.equal(await p.locator('#targetname').textContent(),f.names[1]);
a.match(await p.locator('#fortdetail').innerText(),/維修站停用/);
a.deepEqual(errors,[]);
console.log(JSON.stringify({fixture:f,pre,live,brokenDisplay:await p.locator('#fortdetail').innerText(),errors,usedRealClock:true},null,2));
}finally{await b.close();s.closeAllConnections();await new Promise(r=>s.close(r));}
