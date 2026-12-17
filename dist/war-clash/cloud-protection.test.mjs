import test from "node:test";
import assert from "node:assert/strict";
import {readCampaignFile} from "./campaign-file.js";
import {installCloud} from "./cloud.js";

test("雲端有不相容航程時，保留原檔並攔截手動與自動覆寫；相容戰役仍可載入", async () => {
  const city = {hp:100,fort:50,owned:false,scouted:false,stock:500};
  const state = {version:3,money:4200,time:10,supplyStock:900,upgradeLevel:0,buildings:[{type:"hq",x:-195,z:65,hp:1000}],cities:Array.from({length:36},()=>({...city})),units:[]};
  const wrap = campaign=>JSON.stringify({format:"war-clash-campaign",version:1,campaign});
  const newer = {...state,units:[{type:"landing",enemy:true,ferryStage:"outbound",ferryIsland:3,guardCity:0,x:0,z:0,hp:90,ammo:10,target:null}]};
  assert.doesNotThrow(()=>readCampaignFile(wrap(state)));
  assert.throws(()=>readCampaignFile(wrap(newer)),/部隊資料無效/);
  const makeNode=()=>({children:new Map(),textContent:"",append(){},querySelector(sel){
    if(!this.children.has(sel))this.children.set(sel,makeNode());
    return this.children.get(sel);
  }});
  const head=makeNode(),logistics=makeNode();let controls,tick;let notices=[],put=0,saved=0,restore;
  const local=new Map([["warclash-cloud-sync",JSON.stringify({owner:"fixture",revision:2})],["warclash-save",JSON.stringify(state)]]);
  const methods=[];
  const use={
    location:new URL("http://127.0.0.1/war-clash/"),
    document:{head,createElement:makeNode,querySelector:()=>logistics},
    window:{localStorage:{getItem:k=>local.get(k)??null,setItem:(k,v)=>local.set(k,v),removeItem:k=>local.delete(k)}},
    setInterval:fn=>{tick=fn;},
    fetch:async (url,init)=>{methods.push(init.method);if(init.method==="PUT")put++;return {ok:true,json:async()=>init.method==="PUT"?{revision:3}:{owner:"fixture",save:{revision:2,state:remote}}};},
  };
  let remote=newer;
  logistics.append=v=>{controls=v;};
  const original={};
  for(const [k,v] of Object.entries(use)){original[k]=Object.getOwnPropertyDescriptor(globalThis,k);Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});}
  const start=async()=>{installCloud({save:()=>saved++,notify:v=>notices.push(v),replaceState:(v,success)=>{restore=v;success();},pause:()=>false,confirmInGame:()=>{throw Error("不應進入取代確認");}});await new Promise(resolve=>setImmediate(resolve));};
  try{
    await start();
    assert.match(controls.querySelector("span").textContent,/不相容/);
    await tick(); await controls.querySelector("#cloudsave").onclick(); await controls.querySelector("#cloudload").onclick();
    assert.equal(put,0);assert.equal(saved,0);assert.equal(restore,undefined);
    assert.equal(local.get("warclash-save"),JSON.stringify(state));
    assert.equal(notices.length,2);assert(notices.every(s=>s.includes("原檔")));
    remote=state;
    await start();
    await tick();assert.equal(put,1);assert.equal(saved,1);
    await controls.querySelector("#cloudload").onclick();
    assert.equal(restore,state);
    assert.equal(JSON.parse(local.get("warclash-cloud-sync")).revision,2);
  }finally{for(const [k,d] of Object.entries(original)){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}}
});
