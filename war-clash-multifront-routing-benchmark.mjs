import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { createStaticServer } from "./dist/war-clash/server.js";

// 只量獨立測試戰役的真實尋路，不碰正式站或既有存檔。
const baseline = process.argv[2] ?? "HEAD";
const diagnosticShadowless = process.argv.includes("--diagnose-shadowless");
const original = execFileSync("git", ["show", `${baseline}:dist/war-clash/game.js`], {
  encoding:"utf8", maxBuffer:4*1024*1024,
});
const server = createStaticServer();
await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", resolve);
});
const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
  const errors = [];
  page.on("pageerror", e => { errors.push(e.message); console.error(e.message); });
  await page.addInitScript(() => {
    let rng=55733;
    Math.random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
    localStorage.setItem("warclash-seen","1");
    localStorage.setItem("warclash-quality","2");
    localStorage.setItem("warclash-auto-garrison","0");
    localStorage.setItem("warclash-auto-muster","0");
  });
  const terrainArg=process.argv.find(arg=>arg.startsWith("--terrain="));
  if (terrainArg) {
    const terrain=readFileSync(terrainArg.slice(10),"utf8");
    await page.route("**/campaign-world.js", route=>route.fulfill({contentType:"text/javascript",body:terrain}));
  }
  const hooked = original.replace(/worldLandClear, worldGroundRoute \} from "\.\/campaign-world\.js";/,
    'worldLandClear as rawLandClear, worldGroundRoute as rawGroundRoute } from "./campaign-world.js";');
  assert.notEqual(hooked, original);
  await page.route("**/game.js", route => route.fulfill({contentType:"text/javascript",body:hooked+`
paused=true;
resetting=true;
// 只有本機診斷，不修改遊戲設定或候選。
if (${diagnosticShadowless}) renderer.shadowMap.enabled=false;
const routeProbeUnits = new WeakSet();
let trackedNavigation = false;
var totalMeasure;
function worldLandClear(...args) {
  const clock=performance.now();
  try { return rawLandClear(...args); }
  finally { if (totalMeasure) totalMeasure.coast.push(performance.now()-clock); }
}
function worldGroundRoute(...args) {
  const clock=performance.now();
  try { return rawGroundRoute(...args); }
  finally { if (totalMeasure) {
    const cost=performance.now()-clock;
    totalMeasure.grid.push(cost);
    if (trackedNavigation || routeProbeUnits.has(args[1])) totalMeasure.fleetGrid.push(cost);
  } }
}
const rawAvoidance = landAvoidanceWaypoint;
landAvoidanceWaypoint = function (...args) {
  const [u] = args, plan=u.landAvoidance, clock=performance.now();
  const previous=trackedNavigation;
  trackedNavigation=routeProbeUnits.has(u);
  try { return rawAvoidance(...args); }
  finally { if (totalMeasure) {
    const cost=performance.now()-clock;
    totalMeasure.avoid.push(cost);
    if (trackedNavigation) totalMeasure.fleetAvoid.push(cost);
    if (plan !== u.landAvoidance) {
      totalMeasure.rebuilt++;
      if (trackedNavigation) totalMeasure.fleetRebuilt++;
    }
  }
    trackedNavigation=previous;
  }
};
const originalSimulate = simulation;
simulation = function (dt) {
  const clock=performance.now();
  try { return originalSimulate(dt); }
  finally { if (totalMeasure) totalMeasure.ticks.push(performance.now()-clock); }
};
window.configureRouting = (phase, allMap) => {
  const find = name => cities.find(c=>c.name===name);
  const definitions=[
    ["赤岩首府",-1452.0938731145168,-195.4770156200549],
    ["紅河鎮",-1271.0393146071026,116.58966367694252],
    ["霧灣城",574.606016870987,629.0107098507392],
  ].map(([name,x,z])=>({city:find(name),x,z}));
  const known=new Set(definitions.map(def=>cityIsland(def.city)));
  const extra=cities.find(city=>!city.owned && !known.has(cityIsland(city)) &&
    cities.filter(other=>other!==city && cityIsland(other)===cityIsland(city)).length>=3 &&
    [70,85,100,115].some(dx=>worldContains(cityIsland(city),city.x+dx,city.z)));
  if (extra) definitions.push({city:extra,x:extra.x+[70,85,100,115].find(dx=>worldContains(cityIsland(extra),extra.x+dx,extra.z)),z:extra.z});
  if (definitions.length!==4) throw Error("四條獨立戰線未選齊");
  const fleets=[];
  for (const f of definitions) {
    if (!f.city || cityIsland({x:f.x,z:f.z})!==cityIsland(f.city)) throw Error("陸軍起點不能在海上");
    f.city.owned=false;
    f.city.hp=f.city.max=9000;
    f.city.fort=0;
    const mine=[], theirs=[];
    for (let i=0;i<24;i++) {
      const start={x:f.x+(i%6-2.5)*1.1,z:f.z+(Math.floor(i/6)-1.5)*1.1};
      const atFront={x:f.city.x-9+(i%6-2.5)*1.1,z:f.city.z+(Math.floor(i/6)-1.5)*1.1};
      const staging=phase==="hold" || i<8; // 每場保留已在交火的一組，另外 16 支同步出發。
      const spot=staging?atFront:start;
      const point=cityIsland(spot)===cityIsland(f.city)?spot:staging?f.city:f;
      const u=addUnit(i%6===0?"heavy":"tank",false,point.x,point.z,true);
      Object.assign(u,{mode:"attack",target:f.city.index,cooldown:0,rally:false,offsetX:0,offsetZ:0,hp:1800,max:1800});
      mine.push(u);
      routeProbeUnits.add(u);
    }
    for (let i=0;i<12;i++) {
      const u=addUnit("tank",true,f.city.x+4+(i%4)*1.3,f.city.z+(Math.floor(i/4)-1)*1.4,true);
      Object.assign(u,{mode:"guard",guardCity:f.city.index,cooldown:0,hp:1800,max:1800});
      theirs.push(u);
    }
    fleets.push({f,mine,theirs});
  }
  selectCity(definitions[0].city.index);
  focusSelectedCity();
  if (allMap) document.querySelector("#overview").click();
  if (phase==="retry") {
    // 模擬同一時刻共享路線到期；保留真正的警戒區與搜路規則。
    for (const {mine,f} of fleets)
      for (const u of mine) {
        rawAvoidance(u,f.city.x,f.city.z,null,f.city);
        if (u.landAvoidance) u.landAvoidance.until=time;
      }
  }
  return {fronts:fleets.map(({f,mine,theirs})=>({city:f.city.name,index:f.city.index,mine:mine.length,theirs:theirs.length})),
    snapshot:()=>fleets.map(({f,mine,theirs})=>({name:f.city.name,
      active:mine.filter(u=>!u.dead && !u.disabled && u.target===f.city.index).length,
      casualties:[...mine,...theirs].filter(u=>u.dead||u.disabled).length,
      shotsSpent:[...mine,...theirs].reduce((n,u)=>n+Math.max(0,specs[u.type].ammo-u.ammo),0),
      positions:mine.map(u=>[u.x,u.z]),
      waiting:mine.filter(u=>u.landAvoidance?.blocked).length})),
  };
};
window.measureRouting = async (phase, allMap, interval) => {
  const cfg=window.configureRouting(phase,allMap), before=cfg.snapshot();
  totalMeasure={grid:[],avoid:[],ticks:[],rebuilt:0,fleetGrid:[],fleetAvoid:[],fleetRebuilt:0,coast:[]};
  let previous, began;
  const intervals=[];
  let maxShots=0;
  paused=false;
  resetting=false;
  const start=time;
  await new Promise(resolve => {
    const frame=now=>{
      began ??= now;
      const draw=renderer.info.render.frame;
      if (previous && draw!==previous.draw) intervals.push(now-previous.now);
      if (!previous || draw!==previous.draw) previous={draw,now};
      maxShots=Math.max(maxShots,shots.length);
      if(now-began>=interval) resolve();
      else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  paused=true;
  resetting=true;
  const after=cfg.snapshot();
  const chart=list=>{
    const sorted=[...list].sort((a,b)=>a-b);
    const sum=list.reduce((a,b)=>a+b,0);
    return {n:list.length,totalMs:+sum.toFixed(2),
      p95Ms:sorted[Math.ceil(sorted.length*.95)-1]??0,maxMs:sorted.at(-1)??0};
  };
  const elapsed=chart(intervals);
  const result={phase,allMap,fronts:cfg.fronts,quality:document.querySelector("#quality").textContent,
    camera:[focus.x,focus.z,zoom,yaw],shadowsEnabled:renderer.shadowMap.enabled,maxShots,simSeconds:time-start,
    fps:elapsed.n*1000/elapsed.totalMs,frame:elapsed,steps:chart(totalMeasure.ticks),
    avoid:chart(totalMeasure.avoid),grid:chart(totalMeasure.grid),rebuilt:totalMeasure.rebuilt,
    fleetAvoid:chart(totalMeasure.fleetAvoid),fleetGrid:chart(totalMeasure.fleetGrid),fleetRebuilt:totalMeasure.fleetRebuilt,
    directCoast:chart(totalMeasure.coast),
    frontsAfter:after.map((f,i)=>({name:f.name,active:f.active,casualties:f.casualties,shotsSpent:f.shotsSpent,waiting:f.waiting,
      moving:f.positions.filter(([x,z],k)=>Math.hypot(x-before[i].positions[k][0],z-before[i].positions[k][1])>2).length})),
  };
  totalMeasure=null;
  return result;
};`}));
  const url=`http://127.0.0.1:${server.address().port}/?world`;
  const args=process.argv.slice(3);
  const cases=args.includes("--quick") ? [["dispatch",true]] :
    [["hold",false],["dispatch",false],["retry",false],["dispatch",true],["retry",true]];
  for (const [phase,map] of cases) {
    await page.goto(url,{waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>typeof window.measureRouting==="function");
    // 每案清除上案的合成測試存檔，使用獨立頁面內的新戰役。
    await page.evaluate(()=>localStorage.removeItem("warclash-save"));
    await page.reload({waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>typeof window.measureRouting==="function" && !!window.warClash);
    const out=await page.evaluate(([p,m])=>window.measureRouting(p,m,12000),[phase,map]);
    console.log(JSON.stringify({...out,terrain:terrainArg?"experimental":"baseline"}));
    assert.equal(out.fronts.length,4);
    assert.equal(out.shadowsEnabled,!diagnosticShadowless);
    assert.ok(out.frame.n>=10 && out.simSeconds>2,JSON.stringify(out));
    assert.ok(out.steps.n>30 && (phase==="hold" || out.fleetAvoid.n>0),JSON.stringify(out));
    assert.ok(out.frontsAfter.every(f=>f.shotsSpent>0), "四個戰場都必須實際開火："+JSON.stringify(out));
    assert.deepEqual(errors,[]);
  }
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
