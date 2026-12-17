"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { createStore } = require("./save-service.cjs");
const { createWarClashApi, validate } = require("./war-clash-service.cjs");

test("既有雲端戰役與此版不相容時，舊客戶端也不能以同一修訂號覆寫", async () => {
  const db = createStore(":memory:");
  const api = createWarClashApi(db);
  const city = {hp:100,fort:50,owned:false,scouted:false,stock:500};
  const save = {version:3,money:4200,time:10,supplyStock:900,upgradeLevel:0,
    buildings:[{type:"hq",x:-195,z:65,hp:1000}],cities:Array.from({length:84},()=>({...city})),units:[]};
  const active = {...save,units:[{type:"landing",enemy:true,guardCity:0,ferryIsland:3,
    ferryStage:"outbound",x:0,z:0,hp:90,ammo:10,target:null}]};
  assert.doesNotThrow(()=>validate(save));
  assert.throws(()=>validate(active),/部隊資料無效/);
  const a = db.login("isolated-incompatible"), b = db.login("isolated-compatible");
  db.db.prepare("INSERT INTO war_clash_saves(uid,revision,state,updated) VALUES(?,?,?,?)")
    .run(a.user.id,2,JSON.stringify(active),1);
  db.db.prepare("INSERT INTO war_clash_saves(uid,revision,state,updated) VALUES(?,?,?,?)")
    .run(b.user.id,1,JSON.stringify(save),1);
  const server = http.createServer((req,res)=>api(req,res,"/api/war-clash/save"));
  await new Promise(r=>server.listen(0,"127.0.0.1",r));
  try {
    const endpoint = "http://127.0.0.1:"+server.address().port+"/api/war-clash/save";
    const send = (token,method,revision)=>fetch(endpoint,{method,headers:{
      "cookie":"bayfront_session="+token,"x-city-client":"bayfront","content-type":"application/json",
    },body:method==="PUT"?JSON.stringify({state:save,revision}):undefined});
    const denied = await send(a.token,"PUT",2);
    assert.equal(denied.status,409);
    assert.equal((await denied.json()).code,"INCOMPATIBLE_CLOUD_CAMPAIGN");
    const read = await send(a.token,"GET");
    assert.equal(read.status,200);
    const data = await read.json();
    assert.equal(data.save.revision,2);
    assert.deepEqual(data.save.state,active);
    assert.equal(data.save.updated,1);
    const accepted = await send(b.token,"PUT",1);
    assert.equal(accepted.status,200);
    assert.equal((await accepted.json()).revision,2);
  } finally {
    await new Promise(r=>server.close(r));db.db.close();
  }
});
