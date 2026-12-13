import assert from "node:assert/strict";
import fs from "node:fs";
import {chromium} from "playwright";
import {createStaticServer} from "./dist/war-clash/server.js";

// 只用獨立 localhost 戰役，由遊戲本身的 1× 動畫迴圈推進。
const server=createStaticServer();
await new Promise((resolve,reject)=>{
  server.once("error",reject);
  server.listen(0,"127.0.0.1",resolve);
});
const browser=await chromium.launch({executablePath:process.env.CHROME || undefined,
  args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const hook=String.raw`
paused=true;
const berthProbeTypes=["troopship","landing"];
let berthProbeBoats=[], berthProbePort=null, berthProbeRunning=false;
let berthProof={stages:[],arrivals:[],previous:[],sameBerth:null,minGap:null};
const berthView=()=>({ t:time,speed:simSpeed,
  ships:berthProbeBoats.map(s=>({kind:s.type,x:s.x,z:s.z,stage:s.ferryStage??null,
    loading:s.rescueTruck?.mode??null, island:s.ferryIsland??null, waiting:!!s.rescueBerthHold,
    dead:!!s.dead, victim:s.rescueVictim?[s.rescueVictim.x,s.rescueVictim.z,s.rescueVictim.mode]:null})),
  proof:berthProof
});
const berthRealTick=simulation;
simulation=dt=>{
  berthRealTick(dt);
  if (!berthProbeRunning) return;
  const port=berthProbePort;
  for(const [index,ship] of berthProbeBoats.entries()){
    const old=berthProof.previous[index],stage=ship.ferryStage??null;
    if(old && old.stage!==stage){
      const hit={index,stage,t:time};
      berthProof.stages.push(hit);
      if(old.stage==="rescueToIsland"&&stage==="rescueWaiting")berthProof.arrivals.push(hit);
    }
    berthProof.previous[index]={stage,x:ship.x,z:ship.z};
  }
  const [a,b]=berthProbeBoats;
  if(port && a && b && !a.dead && !b.dead &&
     [a,b].every(o=>Math.hypot(o.x-port.x,o.z-port.z)<9)){
    const gap=Math.hypot(a.x-b.x,a.z-b.z);
    berthProof.minGap=berthProof.minGap===null?gap:Math.min(berthProof.minGap,gap);
    if(gap<1 && berthProof.sameBerth===null)berthProof.sameBerth=time;
  }
};
window.berthProbe={
  stage(){
    if(simSpeed!==1)throw Error("expected 1x");
    const target=resourceIslands.filter(i=>i.resourceIsland&&i!==cityIsland(base)&&i.landingPosition?.inland&&
      !cities.some(c=>cityIsland(c)===i))
      .sort((a,b)=>Math.hypot(a.x-base.x,a.z-base.z)-Math.hypot(b.x-base.x,b.z-base.z))
      .find(i=>connectedRecoveryBerths(ferryDock,i.landingPosition));
    if(!target)throw Error("no legal rescue island");
    for(const u of units)u.dead=true;
    autoMuster=false;
    autoGarrison=false;
    const home=ferryDock.inland,p=target.landingPosition.inland;
    const vector={x:target.x-p.x,z:target.z-p.z};
    const stride=Math.hypot(vector.x,vector.z)||1;
    const far=[45,38,30,22].map(k=>({x:p.x+vector.x/stride*k,z:p.z+vector.z/stride*k}))
      .find(point=>worldLandClear(target,p,point));
    if(!far)throw Error("missing long but legal towing leg");
    const first=addUnit("troopship",false,ferryDock.x,ferryDock.z,true);
    const open=findOpenSeaSpot(ferryDock.x+6,ferryDock.z+6,3,first);
    const second=addUnit("landing",false,open.x,open.z,true);
    for(const shift of [-1,1]){
      addUnit("recovery",false,home.x+shift,home.z,true);
      const stop=shift===1?far:{x:p.x+shift,z:p.z};
      Object.assign(addUnit(shift<0?"tank":"apc",false,stop.x,stop.z,true),
        {disabled:true,hp:1,mode:"disabled"});
    }
    berthProbeBoats=[first,second];
    berthProbePort=target.landingPosition;
    berthProbeRunning=true;
    resetting=false;
    paused=false;
  },
  view:berthView,
  checkpoint(){
    paused=true;
    const v=berthView();
    save();
    const raw=localStorage.getItem("warclash-save");
    if(!raw)throw Error("native campaign did not save");
    return {v,raw};
  },
  resume(proof){
    berthProbeBoats=berthProbeTypes.map(type=>units.find(u=>!u.dead&&!u.enemy&&u.type===type));
    if(!berthProbeBoats.every(Boolean))throw Error("both ships must load");
    berthProbePort=ferryMissionDestination(berthProbeBoats[0])?.landingPosition;
    berthProof=proof;
    berthProbeRunning=true;
    resetting=false;
    paused=false;
    return berthView();
  },
};
`;
try{
  const page=await browser.newPage({viewport:{width:920,height:580}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(()=>{
    localStorage.setItem("warclash-seen","1");
    localStorage.setItem("warclash-quality","1");
    localStorage.setItem("warclash-auto-garrison","0");
    localStorage.setItem("warclash-auto-muster","0");
  });
  const source=fs.readFileSync(new URL("./dist/war-clash/game.js",import.meta.url),"utf8");
  await page.route("**/game.js",r=>r.fulfill({contentType:"text/javascript",body:source+"\n"+hook}));
  await page.goto("http://127.0.0.1:"+server.address().port+"/?world");
  await page.waitForFunction(()=>window.berthProbe);
  await page.evaluate(()=>berthProbe.stage());
  const desc=v=>v.ships.map(s=>[s.kind,s.x,s.z,s.stage,s.loading,s.island,s.victim,s.dead]);
  const reload=async()=>{
    const {v,raw}=await page.evaluate(()=>berthProbe.checkpoint());
    const state=JSON.parse(raw);
    assert.equal(state.units.filter(u=>u.recoveryMission&&["troopship","landing"].includes(u.type)).length,2);
    await page.reload({waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>window.berthProbe);
    const out=await page.evaluate(proof=>berthProbe.resume(proof),v.proof);
    assert.equal(out.t,v.t);
    assert.deepEqual(desc(out),desc(v));
    return out.t;
  };
  const view=()=>page.evaluate(()=>berthProbe.view());
  await page.waitForFunction(()=>berthProbe.view().ships.every(s=>s.stage==="rescueToIsland"&&s.loading==="aboard"),
    undefined,{timeout:120000});
  const outboundReload=await reload();
  await page.waitForFunction(()=>{ const o=berthProbe.view();
    return o.ships.some(s=>s.waiting)&&o.ships.some(s=>s.stage==="rescueWaiting"); }, undefined,{timeout:180000});
  const queuedReload=await reload();
  await page.waitForFunction(()=>{const o=berthProbe.view();return o.proof.sameBerth!==null ||
    (o.proof.arrivals.length===2 && o.ships.every(s=>s.stage==="rescueReturn"));},undefined,{timeout:180000});
  const end=await view();
  assert.equal(end.speed,1);
  assert.equal(end.proof.sameBerth,null);
  assert.ok((end.proof.minGap??9)>4.1);
  assert.equal(end.proof.arrivals.length,2);
  const [a,b]=end.proof.arrivals;
  const depart=end.proof.stages.find(x=>x.index===a.index&&x.stage==="rescueReturn");
  assert.ok(depart&&b.t>depart.t,"後船應等前船離站才靠泊");
  assert.ok(end.ships.every(s=>!s.dead&&s.loading==="aboard"&&s.victim?.at(-1)==="aboard"));
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({outboundReload,queuedReload,arrivals:end.proof.arrivals,firstDeparture:depart.t,minObservedGap:end.proof.minGap}));
}finally{
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
