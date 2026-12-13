import assert from "node:assert/strict";
import fs from "node:fs";
import {chromium} from "playwright";
import {createStaticServer} from "./dist/war-clash/server.js";

const portServer=createStaticServer();
await new Promise((ok,no)=>{portServer.once("error",no);portServer.listen(0,"127.0.0.1",ok);});
const browser=await chromium.launch({executablePath:process.env.CHROME||undefined,
  args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const hook=String.raw`
paused=true;
let probeShip,probeTruck,probeVictim;
let flightObserved=false, probeLast, maxStep=0;
const homeIndex=13, refugeIndex=31, accidentIndex=69;
const point = u=>u?[u.x,u.z]:null;
const view=()=>({t:time,speed:simSpeed,paused,
  homeOwned:cities[homeIndex].owned,formerAlliance:cities[homeIndex].formerAllianceId,
  refugeClosed:cities[refugeIndex].allianceId!==homeIndex,refugeGroup:cities[refugeIndex].allianceId,
  ship:probeShip&&{at:point(probeShip),stage:probeShip.ferryStage??null,home:probeShip.guardCity??null,live:!probeShip.dead},
  truck:probeTruck&&{at:point(probeTruck),linked:probeTruck.ferry===probeShip,mode:probeTruck.mode,towing:probeTruck.tow===probeVictim,live:!probeTruck.dead,
    inland:cityIsland(probeTruck)===cityIsland(cities[refugeIndex])},
  casualty:probeVictim&&{at:point(probeVictim),linked:probeVictim.ferry===probeShip,mode:probeVictim.mode,live:!probeVictim.dead,
    inland:cityIsland(probeVictim)===cityIsland(cities[refugeIndex])},
  refuge:point(cities[refugeIndex].landingPosition),lost:point(cities[homeIndex].landingPosition),maxStep});
const realSimulation=simulation;
simulation=dt=>{
  realSimulation(dt);
  if (!flightObserved||!probeShip||probeShip.dead) return;
  const p=point(probeShip);
  if (probeLast) maxStep=Math.max(maxStep,Math.hypot(p[0]-probeLast[0],p[1]-probeLast[1]));
  probeLast=p;
};
window.reopenedPortTest={
  stage(){
    for(const u of units)u.dead=true;
    autoGarrison=false;autoMuster=false;
    const home=cities[homeIndex], target=cities[accidentIndex], refuge=cities[refugeIndex];
    if(!home.facilities[0]||!navalRoute(home.landingPosition,target.landingPosition).length||
       !navalRoute(target.landingPosition,refuge.landingPosition).length)throw Error("fixture port route missing");
    const group=homeIndex;
    for(const c of cities)if(c.allianceId===group)c.allianceId=undefined;
    home.owned=refuge.owned=false;
    home.allianceId=refuge.allianceId=group;
    // The only known allied refuge has a temporarily unsafe shore until reopened.

    home.facilities[0].hp=home.facilities[0].max;
    const h=home.facilities[0],w=home.landingPosition;
    probeShip=Object.assign(addUnit("carrier",true,w.x,w.z,true),{mode:"guard",guardCity:homeIndex});
    probeTruck=Object.assign(addUnit("recovery",true,h.x,h.z,true),{mode:"guard",guardCity:homeIndex});
    probeVictim=Object.assign(addUnit("tank",true,target.x,target.z,true),{mode:"disabled",guardCity:homeIndex,disabled:true,hp:1});
    // 以已登船的合法測試檢查點開始；這次不把先前接運程序混入返航驗收。
    const sea=target.landingPosition;
    Object.assign(probeShip,{x:sea.x,z:sea.z,mode:"ferry",recoveryMission:true,ferryStage:"rescueReturn",
      rescueRefuge:{alliance:homeIndex,waiting:false,victimFollows:false,ports:[[refugeIndex,refuge.nation]]},
      ferryDestination:accidentIndex,rescueTruck:probeTruck,rescueVictim:probeVictim});
    Object.assign(probeTruck,{x:sea.x,z:sea.z,mode:"aboard",ferry:probeShip,recoveryTransport:true});
    Object.assign(probeVictim,{x:sea.x,z:sea.z,mode:"aboard",ferry:probeShip,recoveryTransport:true});
    resetting=false;paused=false;
  },
  view,
  losePort(){
    const home=cities[homeIndex];
    for(const u of units)if(u!==probeShip&&u!==probeTruck&&u!==probeVictim&&u.enemy&&!u.dead&&
      specs[u.type].domain==="land"&&Math.hypot(u.x-home.x,u.z-home.z)<13) u.dead=true;
    cities[refugeIndex].allianceId=undefined;
    capture(home);
    if(!home.owned)throw Error("original berth was not captured by real occupation");
    return view();
  },
  checkpoint(){
    paused=true;save();
    return {s:view(),raw:localStorage.getItem("warclash-save")};
  },
  restore(){
    probeShip=units.find(u=>!u.dead&&u.recoveryMission&&u.type==="carrier");
    if(!probeShip)throw Error("save lost carrier mission");
    probeTruck=probeShip.rescueTruck;probeVictim=probeShip.rescueVictim;
    const s=view();paused=false;resetting=false;return s;
  },
  openRefuge(){
    const c=cities[refugeIndex]; c.allianceId=homeIndex;
    if(!c.landingPosition?.inland||!navalRoute(probeShip,c.landingPosition).length)throw Error("no legal path to reopened berth");
    flightObserved=true;probeLast=point(probeShip);maxStep=0;
    return view();
  }
};`;
try{
  const viewport=process.env.TOUCH ? {width:390,height:844}:{width:920,height:580};
  const page=await browser.newPage({viewport,hasTouch:!!process.env.TOUCH,isMobile:!!process.env.TOUCH,deviceScaleFactor:1});
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(()=>{
    localStorage.setItem("warclash-seen","1");localStorage.setItem("warclash-quality","1");
    localStorage.setItem("warclash-auto-garrison","0");localStorage.setItem("warclash-auto-muster","0");
  });
  const src=fs.readFileSync(new URL("./dist/war-clash/game.js",import.meta.url),"utf8");
  await page.route("**/game.js",r=>r.fulfill({contentType:"text/javascript",body:src+"\n"+hook}));
  await page.goto("http://127.0.0.1:"+portServer.address().port+"/?world");
  await page.waitForFunction(()=>window.reopenedPortTest);
  const v=()=>page.evaluate(()=>reopenedPortTest.view());
  await page.evaluate(()=>reopenedPortTest.stage());
  await page.waitForFunction(()=>{const s=reopenedPortTest.view();return s.ship?.stage==="rescueReturn"&&s.truck?.mode==="aboard"&&s.casualty?.mode==="aboard";},undefined,{timeout:150000});
  const lost=await page.evaluate(()=>reopenedPortTest.losePort());
  assert.ok(lost.homeOwned&&lost.refugeClosed&&lost.ship.live&&lost.truck.linked&&lost.casualty.linked);
  await page.waitForFunction(t=>reopenedPortTest.view().t>=t+1.25,lost.t,{timeout:50000});
  const h=await v();
  assert.deepEqual(h.ship.at,lost.ship.at,"原港易主、盟港仍不安全時，船須原地等候");
  console.log(JSON.stringify({phase:"waiting",lost,h}));
  const {s: saved,raw}=await page.evaluate(()=>reopenedPortTest.checkpoint());
  const record=JSON.parse(raw).units.find(u=>u.recoveryMission&&u.type==="carrier");
  assert.ok(record?.rescueTruckIndex!=null&&record?.rescueVictimIndex!=null);
  await page.reload({waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.reopenedPortTest);
  const restored=await page.evaluate(()=>reopenedPortTest.restore());
  for(const k of ["ship","truck","casualty","homeOwned","refugeGroup","refugeClosed","formerAlliance","t"])assert.deepEqual(restored[k],saved[k],k);
  const opened=await page.evaluate(()=>reopenedPortTest.openRefuge());
  assert.equal(opened.speed,1);
  // A finite amount of game time, not a blind wall-clock wait, diagnoses a boat that never restarts.
  await page.waitForFunction(t=>{
    const s=reopenedPortTest.view();return s.ship.stage===null||s.t>=t+4;
  },opened.t,{timeout:90000});
  const started=await v();
  const traveled=Math.hypot(started.ship.at[0]-opened.ship.at[0],started.ship.at[1]-opened.ship.at[1]);
  console.log(JSON.stringify({viewport,lost,saved,restored,opened,started,traveled,errors}));
  assert.ok(traveled>2&&started.ship.home===31,"安全盟港恢復後，返航艦必須重新起航，不能一直停在海上");
  await page.waitForFunction(()=>reopenedPortTest.view().ship?.stage===null,undefined,{timeout:160000});
  const landed=await v();
  console.log(JSON.stringify({landed,errors}));
  assert.ok(landed.ship.live&&landed.truck.live&&landed.casualty.live);
  assert.ok(landed.truck.inland&&landed.casualty.inland&&!landed.truck.linked&&!landed.casualty.linked);
  assert.ok(Math.hypot(landed.ship.at[0]-landed.refuge[0],landed.ship.at[1]-landed.refuge[1])<5);
  assert.ok(Math.hypot(landed.ship.at[0]-landed.lost[0],landed.ship.at[1]-landed.lost[1])>5);
  assert.ok(landed.maxStep<5,"近港按步靠岸，不應瞬移");
  assert.deepEqual(errors,[]);
}finally{
  await browser.close();await new Promise(r=>portServer.close(r));
}
