import test from 'node:test';
import assert from 'node:assert/strict';
import {BUILDINGS,TROOPS,SPELLS,HEROES,MAP_SIZE,CORE_COSTS,CORE_TIMES,CORE_CAPACITY,
  STORAGE_COUNT_BY_CORE,STORAGE_LEVEL_BY_CORE,STORAGE_CAPACITY,MINE_LEVEL_BY_CORE,
  LAYOUTS_PER_TIER,buildCost,buildTime,buildingLimit,currencyOf,maxLevelFor} from '../data.mjs';
import {generateLayout} from '../layouts.mjs';
import {createGame,normalize,stats,tick,fits,build,upgrade,recruit,researchTroop,enemyBase,
  beginRaid,matchRival,deploy,tickRaid,finishRaid,trainSpell,castSpell,unlockHero,
  deployHero,heroAbility} from '../engine.mjs';
test('Original data reference costs/times halve once, capacity never halves',()=>{
  assert.equal(buildCost('hearth',2),500);
  assert.equal(buildTime('hearth',2),5);
  assert.equal(buildCost('hearth',19),13_500_000);
  assert.equal(buildTime('hearth',19),561_600);
  assert.equal(STORAGE_CAPACITY[20],7_000_000);
  assert.equal(MAP_SIZE,44);assert.equal(LAYOUTS_PER_TIER,8);
});
test('Every TH can afford next TH at allowed storage levels',()=>{
 for(let th=1;th<=18;th++){
  const cap=CORE_CAPACITY[th]+STORAGE_COUNT_BY_CORE[th]*STORAGE_CAPACITY[STORAGE_LEVEL_BY_CORE[th]];
  assert.ok(buildCost('hearth',th+1)<=cap,'TH'+th+' cannot save for TH'+(th+1));
  assert.ok(STORAGE_CAPACITY[STORAGE_LEVEL_BY_CORE[th]]>0);
 }
});
test('All accessible upgrades fit in allowable fully upgraded storages',()=>{
 for(let th=1;th<=19;th++){
  const cap=CORE_CAPACITY[th]+STORAGE_COUNT_BY_CORE[th]*STORAGE_CAPACITY[STORAGE_LEVEL_BY_CORE[th]];
  for(const [kind,d] of Object.entries(BUILDINGS)){
   if(th<d.unlock)continue;
   const level=maxLevelFor(kind,th);
   assert.ok(level>=1,'No level at '+kind+' / '+th);
   if(kind==='hearth')continue;
   assert.ok(buildCost(kind,level)<=cap,'upgrade cannot fit '+kind+' / '+th+'/'+level);
  }
 }
});
test('All 152 rival layouts are spatially valid and distinct',()=>{
 const signatures=new Set();
 for(let th=1;th<=19;th++)for(let variant=0;variant<8;variant++){
  const g=generateLayout(th,variant);
  assert.equal(g.tier,th);assert.equal(g.variant,variant);
  const used=new Set(),counts={};let core=0;
  for(const b of g.buildings){
   assert.ok(BUILDINGS[b.type]&&b.hp>0);
   assert.ok(BUILDINGS[b.type].unlock<=th);
   if(b.type==='hearth'){core++;assert.equal(b.level,th);}
   counts[b.type]=(counts[b.type]||0)+1;
   const sz=BUILDINGS[b.type].size;
   for(let y=b.y;y<b.y+sz;y++)for(let x=b.x;x<b.x+sz;x++){
    assert.ok(x>=0&&x<MAP_SIZE&&y>=0&&y<MAP_SIZE);
    const k=x+','+y;assert.ok(!used.has(k),'Overlapping '+k+' at '+th+'/'+variant);used.add(k);
   }
  }
  assert.equal(core,1);
  for(const [kind,count] of Object.entries(counts))assert.ok(count<=buildingLimit(kind,th),'Excess '+kind+' at '+th+'/'+variant);
  const sig=g.buildings.map(b=>[b.type,b.x,b.y].join(':')).sort().join(';');
  assert.ok(!signatures.has(sig),'Duplicate layout '+th+'/'+variant);signatures.add(sig);
 }
 assert.equal(signatures.size,152);
});
test('New building completes at level 1 instead of falsely leveling to 2',()=>{
 const s=createGame();const core=s.buildings.find(b=>b.type==='hearth');
 s.core=2;core.level=2;
 assert.equal(build(s,'goldmine',31,31),null);
 const mine=s.buildings.at(-1);
 assert.equal(mine.level,1);assert.equal(mine.newBuild,true);
 mine.finish=Date.now()-1;tick(s,Date.now());
 assert.equal(mine.level,1);assert.equal(mine.finish,undefined);
});
test('All TH1-to-TH19 level transitions preserve enough storage and complete',()=>{
 const s=createGame(),core=s.buildings.find(b=>b.type==='hearth');
 for(let th=1;th<=18;th++){
  s.core=th;core.level=th;
  const storages=s.buildings.filter(b=>b.type==='goldvault');
  for(let k=storages.length;k<STORAGE_COUNT_BY_CORE[th];k++)
    s.buildings.push({id:++s.seq,type:'goldvault',x:k*4,y:36,level:1});
  for(const b of s.buildings.filter(b=>b.type==='goldvault'))b.level=STORAGE_LEVEL_BY_CORE[th];
  const cap=stats(s).goldCap,cost=buildCost('hearth',th+1);
  assert.ok(cap>=cost,'TH '+th+' storage cap '+cap+' cannot pay '+cost);
  s.resources.gold=cap;
  assert.equal(upgrade(s,core.id),null,'Upgrade rejected at TH '+th);
  assert.ok(core.finish);
  core.finish=Date.now()-1;tick(s,Date.now());
  assert.equal(s.core,th+1);
 }
 assert.equal(s.core,19);
});
test('Recruiting is free and troops obey capacity/level gates',()=>{
 const s=createGame(),before=s.resources.aether;
 assert.equal(recruit(s,'warden',1),null);assert.ok(s.resources.aether>=before&&s.resources.aether-before<1,'Recruitment must not deduct Elixir');
 assert.match(recruit(s,'celestial',1),/主堡/);
 assert.match(recruit(s,'warden',50),/容量/);
});
test('Match is only same or +-1 TH and from eight blueprints',()=>{
 const s=createGame();
 for(let th=1;th<=19;th++){
  s.core=th;
  for(let j=0;j<30;j++){
   const r=matchRival(s);
   assert.ok(Math.abs(r.tier-th)<=1);
   assert.ok(r.tier>=1&&r.tier<=19&&r.variant>=0&&r.variant<8);
  }
 }
});
test('Combat deploy, record, retreat and persistence are reproducible',()=>{
 const s=createGame();assert.equal(beginRaid(s,{tier:1,variant:3}),null);
 assert.equal(deploy(s,'warden',.5,.5),null);
 assert.match(deploy(s,'warden',22,22),/外圍/);
 const restored=normalize(JSON.parse(JSON.stringify(s)));
 assert.ok(restored.battle?.units.length===1,'Battle lost on save/load');
 for(let i=0;i<350&&s.battle;i++)tickRaid(s,.05);
 if(s.battle)finishRaid(s,true);
 assert.equal(s.battle,null);assert.ok(s.battleHistory.length);
 assert.ok(s.resources.gold>=0&&s.resources.aether>=0);
});
test('Six unlockable heroes and five spell definitions remain original',()=>{
 assert.equal(Object.keys(HEROES).length,6);assert.equal(Object.keys(SPELLS).length,5);
 const s=createGame();s.core=19;s.buildings.push({id:99,type:'sanctuary',x:32,y:32,level:1},{id:100,type:'spellworks',x:35,y:32,level:1});
 s.resources.aether=stats(s).aetherCap;
 assert.equal(unlockHero(s,'aurora'),null);
 assert.equal(trainSpell(s,'meteor',1),null);
 assert.equal(beginRaid(s,{tier:19,variant:1}),null);
 assert.equal(deployHero(s,'aurora',.5,.5),null);
 assert.equal(castSpell(s,'meteor',22,22),null);
 assert.equal(heroAbility(s,'aurora'),null);
 assert.match(heroAbility(s,'aurora'),/已施放/);
});
test('Offline production clamps at legal capacity',()=>{
 const s=createGame();const last=s.lastTick;
 tick(s,last+90_000_000);
 const r=stats(s);
 assert.ok(s.resources.gold<=r.goldCap&&s.resources.aether<=r.aetherCap);
});
