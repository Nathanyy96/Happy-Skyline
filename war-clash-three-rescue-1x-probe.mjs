import assert from "node:assert/strict";
import fs from "node:fs";
import {chromium} from "playwright";
import {createStaticServer} from "./dist/war-clash/server.js";
const server=createStaticServer();
await new Promise((ok,no)=>{server.once("error",no);server.listen(0,"127.0.0.1",ok);});
const browser=await chromium.launch({executablePath:process.env.CHROME||undefined,
  args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const hook=String.raw`
paused=true;
const vesselTypes=["troopship","landing","supplyship"];
const injuryTypes=["tank","apc","recon"];
let boats=[],port=null,active=false;
let proof={nearGap:null,anyGap:null,closeAt:null,holdGap:null,changes:[],arrivals:[],returns:[],previous:[],doubleHoldAt:null,maxWaiting:0};
const view=()=>({t:time,speed:simSpeed,
  ships:boats.map(s=>({kind:s.type,x:s.x,z:s.z,stage:s.ferryStage??null,dead:!!s.dead,island:s.ferryIsland??null,
    waiting:!!s.rescueBerthHold,hold:s.rescueBerthHold?.point??null,loading:s.rescueTruck?.mode??null,
    casualty:s.rescueVictim?[s.rescueVictim.type,s.rescueVictim.x,s.rescueVictim.z,s.rescueVictim.mode]:null})),proof});
const engine=simulation;
simulation=dt=>{
  engine(dt);
  if(!active)return;
  for(const [index,s] of boats.entries()){
    const old=proof.previous[index],stage=s.ferryStage??null;
    if(old&&old.stage!==stage){
      proof.changes.push({index,stage,t:time});
      if(old.stage==="rescueToIsland"&&stage==="rescueWaiting")proof.arrivals.push({index,t:time});
      if(stage==="rescueReturn")proof.returns.push({index,t:time,casualty:s.rescueVictim?.type,
        attached:[s.rescueTruck,s.rescueVictim].every(u=>u?.ferry===s&&u.mode==="aboard"&&!u.dead)});
    }
    proof.previous[index]={stage};
  }
  const queued=boats.filter(b=>b.rescueBerthHold);
  proof.maxWaiting=Math.max(proof.maxWaiting,queued.length);
  for(let i=0;i<boats.length;i++)for(let j=i+1;j<boats.length;j++){
    const a=boats[i],b=boats[j],pa=a.rescueBerthHold?.point,pb=b.rescueBerthHold?.point;
    if(a.dead||b.dead||!a.ferryStage||!b.ferryStage)continue;
    if(pa&&pb){
      const hg=Math.hypot(pa.x-pb.x,pa.z-pb.z);
      proof.holdGap=Math.min(proof.holdGap??Infinity,hg);
      if(hg<4&&proof.doubleHoldAt===null)proof.doubleHoldAt={t:time,i,j,pa,pb};
    }
    const gap=Math.hypot(a.x-b.x,a.z-b.z);
    proof.anyGap=Math.min(proof.anyGap??Infinity,gap);
    const da=Math.hypot(a.x-port.x,a.z-port.z),db=Math.hypot(b.x-port.x,b.z-port.z);
    if(Math.max(da,db)<12)proof.nearGap=Math.min(proof.nearGap??Infinity,gap);
    if(Math.max(da,db)<32&&gap<2&&proof.closeAt===null)
      proof.closeAt={t:time,i,j,gap,stages:[a.ferryStage,b.ferryStage],holds:[pa??null,pb??null]};
  }
};
window.threeProbe={
 stage(){
  if(simSpeed!==1)throw Error("expected normal 1x");
  for(const u of units)u.dead=true;
  autoMuster=autoGarrison=false;
  const island=resourceIslands.filter(i=>i.resourceIsland&&i!==cityIsland(base)&&i.landingPosition?.inland&&!cities.some(c=>cityIsland(c)===i))
    .sort((a,b)=>Math.hypot(a.x-base.x,a.z-base.z)-Math.hypot(b.x-base.x,b.z-base.z))
    .find(i=>connectedRecoveryBerths(ferryDock,i.landingPosition));
  if(!island)throw Error("no legal island");
  port=island.landingPosition;const p=port.inland;
  const dx=island.x-p.x,dz=island.z-p.z,L=Math.hypot(dx,dz)||1;
  const away=(n,s=0)=>({x:p.x+dx/L*n-dz/L*s,z:p.z+dz/L*n+dx/L*s});
  const far=[52,45,38,33,27].map(n=>away(n)).find(v=>worldLandClear(island,p,v));
  if(!far)throw Error("no long but legal pickup leg");
  let orders;
  for(let k=0;k<24&&!orders;k++){
    const ang=k*Math.PI/12,ux=Math.cos(ang),uz=Math.sin(ang);
    const at=n=>({x:port.x+ux*n,z:port.z+uz*n});
    const p1=at(.6),p2=at(8),p3=at(15);
    const clearance=[p1,p2,p3].every((s,i)=>seaHullClear(s.x,s.z,shipHullRadius(vesselTypes[i]))&&waterRouteClear(s,port));
    const canHold=[-1,1].some(side=>{const h={x:port.x+ux*17-uz*12*side,z:port.z+uz*17+ux*12*side};
      return seaHullClear(h.x,h.z,shipHullRadius("supplyship"))&&waterRouteClear(p2,h)&&waterRouteClear(p3,h)&&waterRouteClear(h,port);});
    if(clearance&&canHold)orders=[p1,p2,p3];
  }
  if(!orders)throw Error("no legal same-approach queue fixture");
  boats=orders.map(({x,z},i)=>{
    const ship=addUnit(vesselTypes[i],false,x,z,true);
    const at=i===0?far:away(8+5*i,(i===1?-1:1)*4);
    if(!worldLandClear(island,p,at))throw Error("invalid casualty position");
    const truck=addUnit("recovery",false,x,z,true);
    const casualty=Object.assign(addUnit(injuryTypes[i],false,at.x,at.z,true),{disabled:true,hp:1,mode:"disabled",recoveryTransport:true});
    Object.assign(truck,{mode:"aboard",ferry:ship,recoveryTransport:true,rescuePickup:p});
    Object.assign(ship,{mode:"ferry",ferryStage:"rescueToIsland",ferryIsland:resourceIslands.indexOf(island),recoveryMission:true,rescueTruck:truck,rescueVictim:casualty});
    return ship;
  });
  proof.fixture={land:island.name,port:p,position:orders};
  proof.previous=boats.map(s=>({stage:s.ferryStage}));
  active=true;resetting=false;paused=false;return view();
 },
 view,
 checkpoint(){paused=true;const s=view();save();return {s,raw:localStorage.getItem("warclash-save")};},
 restore(earlier){
  boats=vesselTypes.map(type=>units.find(u=>!u.dead&&!u.enemy&&u.type===type&&u.recoveryMission));
  if(!boats.every(Boolean))throw Error("three rescue tasks must reload");
  port=ferryMissionDestination(boats[0]).landingPosition;proof=earlier;
  active=true;resetting=false;paused=false;return view();
 }
};`;
try{
 const viewport=process.env.TOUCH?{width:390,height:844}:{width:920,height:580};
 const page=await browser.newPage({viewport,deviceScaleFactor:1,hasTouch:!!process.env.TOUCH,isMobile:!!process.env.TOUCH});
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.addInitScript(()=>{
  localStorage.setItem("warclash-seen","1");localStorage.setItem("warclash-quality","1");
  localStorage.setItem("warclash-auto-garrison","0");localStorage.setItem("warclash-auto-muster","0");
 });
 const source=fs.readFileSync(new URL("./dist/war-clash/game.js",import.meta.url),"utf8");
 await page.route("**/game.js",r=>r.fulfill({contentType:"text/javascript",body:source+"\n"+hook}));
 await page.goto("http://127.0.0.1:"+server.address().port+"/?world",{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.threeProbe);
 const first=await page.evaluate(()=>threeProbe.stage());
 console.log(JSON.stringify({initial:first}));
 await page.waitForFunction(()=>{const v=threeProbe.view();return v.ships.filter(s=>s.waiting).length===2&&v.t>=.8||v.t>10;},undefined,{timeout:100000});
 const {s: queued,raw}=await page.evaluate(()=>threeProbe.checkpoint());
 const saved=JSON.parse(raw);
 assert.equal(saved.units.filter(u=>u.recoveryMission&&["troopship","landing","supplyship"].includes(u.type)).length,3);
 assert.equal(queued.ships.filter(s=>s.waiting).length,2);
 await page.reload({waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.threeProbe);
 const restored=await page.evaluate(proof=>threeProbe.restore(proof),queued.proof);
 const stable=x=>x.ships.map(s=>[s.kind,s.x,s.z,s.stage,s.island,s.dead,s.loading,s.casualty]);
 assert.deepEqual(stable(restored),stable(queued));
 assert.equal(restored.t,queued.t);
 console.log(JSON.stringify({queued,restored}));
 await page.waitForFunction(()=>{
   const v=threeProbe.view();return v.proof.arrivals.length===3&&v.ships.every(s=>s.stage==="rescueReturn"||s.stage===null)||v.t>=55;
 },undefined,{timeout:175000});
 const end=await page.evaluate(()=>threeProbe.view());
 console.log(JSON.stringify({end,errors}));
 assert.equal(end.speed,1);
 assert.equal(end.proof.arrivals.length,3,"三船都要真正進泊");
 const arrivals=end.proof.arrivals;
 for(let i=1;i<arrivals.length;i++){
  const departed=end.proof.changes.find(x=>x.index===arrivals[i-1].index&&x.stage==="rescueReturn");
  assert.ok(departed&&arrivals[i].t>departed.t,"前船離泊才可讓下一艘進港");
 }
 assert.equal(end.proof.returns.length,3,"三艘船各自進入返航");
 assert.ok(end.proof.returns.every(r=>r.attached&&r.casualty===["tank","apc","recon"][r.index]),
   "三艘船各自帶著正確的拖車與傷車返航");
 assert.ok(end.ships.every(s=>!s.dead));
 assert.equal(end.proof.doubleHoldAt,null,"兩艘等候船不可被指到重疊的水面");
 assert.equal(end.proof.closeAt,null,"靠港與等候過程不可讓兩艘船幾乎重疊");
 assert.deepEqual(errors,[]);
}finally{
 await browser.close();await new Promise(r=>server.close(r));
}
