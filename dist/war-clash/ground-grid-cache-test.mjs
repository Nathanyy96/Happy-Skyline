import test from "node:test";
import assert from "node:assert/strict";
import {createWorldLandmasses,worldGroundRoute,worldLandClear} from "./campaign-world.js";

const bays = [
  ["west", {x:-1920,z:-360}, {x:-1752,z:-48}],
  ["main", {x:-600,z:-360}, {x:-336,z:-72}],
  ["south", {x:936,z:576}, {x:1104,z:744}],
];

test("共用地形格不會讓海灣路線穿海、共用城市權限或污染另一個陸塊", () => {
  const maps = createWorldLandmasses(), newCampaign = createWorldLandmasses();
  for (const [id,start,goal] of bays) for (const step of [12,32]) {
    const island=maps.find(i=>i.id===id);
    assert.equal(worldLandClear(island,start,goal),false);
    const safe=worldGroundRoute(island,start,goal,null,step);
    assert.ok(safe.length>=2, JSON.stringify({id,step,safe}));
    assert.deepEqual(safe.at(-1),goal);
    let last=start;
    for (const point of safe) {
      assert.ok(worldLandClear(island,last,point));
      last=point;
    }
    assert.deepEqual(worldGroundRoute(island,start,goal,()=>false,step),[]);
    const blockade=(a,b)=>Math.hypot(b.x-goal.x,b.z-goal.z)>32;
    assert.deepEqual(worldGroundRoute(island,start,goal,blockade,step),[]);
    assert.deepEqual(worldGroundRoute(island,start,goal,null,step),safe);
    assert.deepEqual(worldGroundRoute(newCampaign.find(i=>i.id===id),start,goal,null,step),safe);
  }
});
