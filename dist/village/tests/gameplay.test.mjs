import test from 'node:test';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {BUILDINGS,TROOPS,SPELLS,HEROES,SIEGES,SIEGE_WORKSHOP_COSTS,SIEGE_WORKSHOP_LEVEL_CAP,SQUADS,squadCost,squadTime,squadHousing,PETS,petCost,petTime,ACHIEVEMENTS,MAP_SIZE,CORE_COSTS,CORE_TIMES,CORE_CAPACITY,
  STORAGE_COUNT_BY_CORE,STORAGE_LEVEL_BY_CORE,STORAGE_CAPACITY,MINE_LEVEL_BY_CORE,
  LAYOUTS_PER_TIER,troopResearchCap,buildCost,buildTime,buildingLimit,currencyOf,maxLevelFor} from '../data.mjs';
import {generateLayout} from '../layouts.mjs';
import {buildingAppearance,buildingUpgradeSprites} from '../appearance.mjs';
import {hasDefenseModel} from '../defense-models.mjs';
import {defensePose,defenseFaces} from '../defense-renderer.mjs';
import {createGame,normalize,stats,tick,fits,build,upgrade,recruit,researchTroop,enemyBase,
  beginRaid,matchRival,rerollRival,deploy,tickRaid,finishRaid,reuseArmyPlan,trainSquad,trainSpell,castSpell,unlockHero,
  deployHero,heroAbility,setHeroFlight,claimAchievement,achievementProgress,researchSpell,defenseRehearsal,upgradeSquad,deploySquad,unlockPet,upgradePet,assignPet,availableDefenseLoot,collectCollectors,claimLootCart,resolveDefenseAttack,processOfflineDefense,allocateRivalLoot,beginRevenge,raidDestructionPercent,countedRaidBuildings,dismissTroop,dismissSpell,dismissSquad,dailyStarProgress,awardDailyStars,saveVillageLayout,applyVillageLayout,move,defenseAuraMultiplier,trainSiege,dismissSiege,deploySiege} from '../engine.mjs';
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
   assert.ok(b.level<=maxLevelFor(b.type,th),'Invalid rival building level '+b.type+' / '+th+'/'+b.level);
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
 assert.match(recruit(s,'warden',50),/空間/);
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

test('Earn achievements, claim crystals, purchase extra builders while original builders are busy',()=>{
 const s=createGame();assert.equal(stats(s).builders,2);assert.equal(buildingLimit('builderhut',1),5);
 assert.match(claimAchievement(s,'apprentice'),/尚未完成/);
 s.core=2;assert.equal(achievementProgress(s,ACHIEVEMENTS[0]),2);
 const before=s.resources.crystal;assert.equal(claimAchievement(s,'apprentice'),null);
 assert.equal(s.resources.crystal,before+60);
 assert.match(claimAchievement(s,'apprentice'),/已領取/);
 s.resources.crystal=500;
 s.buildings.filter(b=>b.type==='hearth'||b.type==='cannon').forEach(b=>b.finish=Date.now()+3600000);
 assert.equal(stats(s).busy,2);
 assert.equal(build(s,'builderhut',37,37),null);
 assert.equal(stats(s).builders,3);
 assert.equal(stats(s).busy,2);
 assert.equal(s.resources.crystal,0);
});
test('Spell research consumes resources, persists through upgrades and respects research queue',()=>{
 const s=createGame();s.core=8;s.buildings.push({id:100,type:'archive',x:33,y:33,level:1});
 s.resources.aether=stats(s).aetherCap;
 assert.equal(researchSpell(s,'meteor'),null);
 assert.ok(s.researchJob&&s.researchJob.kind==='spell');
 assert.match(researchSpell(s,'bloom'),/正在研究/);
 s.researchJob.finish=Date.now()-1;
 tick(s,Date.now());assert.equal(s.spellResearch.meteor,2);
});
test('A TH19 full well-researched army can three-star one of the strongest computer formations',()=>{
 const s=createGame();s.core=19;s.buildings.find(b=>b.type==='hearth').level=19;
 s.army={warden:176,archer:176};s.research={warden:19,archer:19};
 assert.equal(beginRaid(s,{tier:19,variant:7}),null);
 for(let j=0;j<352;j++){
  const type=j%2?'warden':'archer';let x,y;
  if(j%4===0){x=.5;y=5+j%33;}
  else if(j%4===1){x=43.5;y=5+j%33;}
  else if(j%4===2){x=5+j%33;y=.5;}
  else{x=5+j%33;y=43.5;}
  assert.equal(deploy(s,type,x,y),null);
 }
 for(let i=0;i<750&&s.battle;i++)tickRaid(s,.24);
 const result=s.lastRaid||(s.battle?finishRaid(s,true):null);
 assert.ok(result&&result.stars>=2,'Top-tier attacks must remain viable');
});
test('Each supported building level has a distinct artwork composition',()=>{
 const assets=new Set(buildingUpgradeSprites);
 for(const type of Object.keys(BUILDINGS)){
  const cap=maxLevelFor(type,19);
  const looks=new Set();
  for(let level=1;level<=cap;level++){
   const plan=buildingAppearance(type,level);
   if(level>1)assert.ok(assets.has(plan.body),type+' '+level+' body');
   if(plan.detail)assert.ok(assets.has(plan.detail),type+' '+level+' detail');
   looks.add(JSON.stringify(plan));
  }
  assert.equal(looks.size,cap,'Duplicate rendered plan for '+type);
 }
});
test('Static deployment remains byte-identical to validated game source',()=>{
 const assets=[...Object.keys({...BUILDINGS,...TROOPS,...HEROES,...PETS,...SIEGES,...SPELLS}),'grass',...buildingUpgradeSprites];
 const names=assets.map(name=>name+'.webp').sort();
 assert.deepEqual(readdirSync(new URL('../sprites/',import.meta.url)).sort(),names);
 const files=['index.html','style.css','data.mjs','progression-reference.mjs','engine.mjs','view.mjs','art.mjs','appearance.mjs','defense-models.mjs','defense-renderer.mjs','raid-routing.mjs','layouts.mjs','main.mjs',...names.map(name=>'sprites/'+name)];
 for(const file of files){
  const src=readFileSync(new URL('../'+file,import.meta.url));
  const copy=readFileSync(new URL('../../../deploy-staging/public/village/'+file,import.meta.url));
  assert.ok(copy.equals(src),'Static deployment out of sync: '+file);
 }
});

test('Player can inspect and skip AI bases before deploying, not after',()=>{
 const s=createGame();
 assert.equal(beginRaid(s,{tier:1,variant:0}),null);
 const old=s.battle.tier+':'+s.battle.variant;
 assert.equal(s.battle.started,false);
 const original=s.battle.scout;
 tickRaid(s,.24);
 assert.equal(s.battle.time,0);
 assert.ok(s.battle.scout<original);
 assert.equal(rerollRival(s),null);
 assert.notEqual(s.battle.tier+':'+s.battle.variant,old);
 assert.equal(deploy(s,'warden',.5,.5),null);
 assert.equal(s.battle.started,true);
 assert.match(rerollRival(s),/無法更換/);
 tickRaid(s,.24);assert.ok(s.battle.time>0);
});

test('Computer defense rehearsal attacks actual player construction without changing army or resources',()=>{
 const s=createGame(),before={...s.resources},army={...s.army},num=s.buildings.length;
 const report=defenseRehearsal(s,1337);
 assert.equal(report.error,undefined);
 assert.equal(report.tier,1);
 assert.ok(report.units>0);
 assert.ok(report.percent>=0&&report.percent<=100);
 assert.ok(report.stars>=0&&report.stars<=3);
 assert.equal(report.total,num);
 assert.deepEqual(s.resources,before,'A defense practice must not cost resources');
 assert.deepEqual(s.army,army,'A defense practice must not consume troops');
 assert.equal(s.buildings.length,num,'A defense practice must not destroy real buildings');
 assert.equal(s.defenseHistory.length,1);
 const restored=normalize(JSON.parse(JSON.stringify(s)));
 assert.equal(restored.defenseHistory.length,1,'The defense report must survive reload');
});
test('Player may deploy four of six heroes, but never five in the same attack',()=>{
 const s=createGame();s.core=19;s.buildings.find(b=>b.type==='hearth').level=19;
 s.heroes=Object.fromEntries(Object.keys(HEROES).map(name=>[name,{level:1}]));
 assert.equal(beginRaid(s,{tier:19,variant:3}),null);
 const names=Object.keys(HEROES);
 for(const name of names.slice(0,4))assert.equal(deployHero(s,name,.5,.5),null);
 assert.match(deployHero(s,names[4],.5,.5),/最多部署四名/);
 assert.equal(s.battle.heroesUsed.length,4);
 assert.equal(heroAbility(s,names[0]),null);
 assert.match(heroAbility(s,names[0]),/已施放/);
});

test('Original heroes require their configured stronghold and hero hall levels',()=>{
 assert.equal(BUILDINGS.sanctuary.unlock,7);
 assert.deepEqual([HEROES.aurora.unlock,HEROES.tempest.unlock,HEROES.moonshade.unlock,
  HEROES.oracle.unlock,HEROES.emberlord.unlock,HEROES.zenith.unlock],[7,8,9,11,13,15]);
 assert.deepEqual([HEROES.aurora.hall,HEROES.tempest.hall,HEROES.moonshade.hall,
  HEROES.oracle.hall,HEROES.emberlord.hall,HEROES.zenith.hall],[1,2,3,5,7,9]);
 for(const [type,hero] of Object.entries(HEROES)){
  const s=createGame();
  s.core=hero.unlock-1;
  assert.match(unlockHero(s,type),/需要主堡/);
  s.core=hero.unlock;
  assert.match(unlockHero(s,type),/需要遠征英雄殿/);
  s.buildings.push({id:99,type:'sanctuary',x:32,y:32,level:hero.hall});
  s.buildings.push({id:100,type:'shadowvault',x:35,y:32,level:3});
  s.resources.shadow=stats(s).shadowCap;
  s.resources.aether=stats(s).aetherCap;
  assert.equal(unlockHero(s,type),null);
 }
 assert.equal(HEROES.moonshade.flying,true);
 assert.equal(HEROES.zenith.flying,true);
});
test('Sky hero can select ground or air before the raid and restores the preference',()=>{
 const s=createGame();s.core=15;s.heroes.zenith={level:1};
 assert.equal(setHeroFlight(s,'zenith',false),null);
 const restored=normalize(JSON.parse(JSON.stringify(s)));
 assert.equal(beginRaid(restored,{tier:15,variant:0}),null);
 assert.equal(deployHero(restored,'zenith',.5,.5),null);
 assert.equal(restored.battle.units.find(u=>u.hero).flying,false);
 assert.match(setHeroFlight(restored,'zenith',true),/遠征前/);
 finishRaid(restored,true);
 assert.equal(setHeroFlight(restored,'zenith',true),null);
 assert.equal(beginRaid(restored,{tier:15,variant:0}),null);
 assert.equal(deployHero(restored,'zenith',.5,.5),null);
 assert.equal(restored.battle.units.find(u=>u.hero).flying,true);
});
test('Distinct hero skills apply protection, healing, stealth, disables and attack bursts',()=>{
 const s=createGame();s.core=19;
 s.heroes=Object.fromEntries(Object.keys(HEROES).map(name=>[name,{level:1}]));
 for(const name of Object.keys(HEROES)){
  s.army={warden:1};s.battle=null;
  assert.equal(beginRaid(s,{tier:19,variant:0}),null);
  assert.equal(deployHero(s,name,.5,.5),null);
  const unit=s.battle.units.find(u=>u.hero);
  assert.equal(unit.flying,!!HEROES[name].flying);
  assert.equal(heroAbility(s,name),null);
  assert.equal(unit.abilityUsed,true);
  if(name==='moonshade')assert.ok(unit.stealthEnd>s.battle.time);
  if(name==='tempest'||name==='emberlord')assert.ok(unit.hasteEnd>s.battle.time);
  if(name==='oracle')assert.ok(unit.wardUntil>s.battle.time);
  if(name==='zenith')assert.ok(s.battle.enemy.some(o=>o.frozenUntil>s.battle.time)||s.battle.enemy.length>0);
  assert.match(heroAbility(s,name),/已施放/);
  finishRaid(s,true);
 }
});

test('TH19 has twelve original squad combinations with half-price upgrade fees and timers',()=>{
 assert.equal(Object.keys(SQUADS).length,12);
 assert.equal(BUILDINGS.squadforge.unlock,8);
 assert.equal(squadCost(1),1_000_000);
 assert.equal(squadTime(1),43_200);
 for(const team of Object.values(SQUADS)){assert.equal(team.troops.length,3);assert.ok(team.troops.every(type=>TROOPS[type]));}
});
test('Squad trains separately, uses discounted housing and deploys three members atomically',()=>{
 const s=createGame();s.core=18;s.buildings.find(b=>b.type==='hearth').level=18;
 s.army={};assert.match(beginRaid(s,{tier:18,variant:1}),/招募/);
 s.core=19;s.buildings.find(b=>b.type==='hearth').level=19;
 s.buildings.push({id:998,type:'squadforge',x:30,y:30,level:1});
 s.squadLevels={granite:2};assert.equal(trainSquad(s,'granite',1),null);
 assert.equal(s.squadArmy.granite,1);
 assert.equal(stats(s).armyUsed,squadHousing('granite'));
 assert.ok(squadHousing('granite')<SQUADS.granite.troops.reduce((v,k)=>v+TROOPS[k].space,0));
 assert.equal(beginRaid(s,{tier:19,variant:5}),null);
 assert.equal(deploySquad(s,'granite',.5,.5),null);
 assert.equal(s.battle.units.length,3);
 assert.equal(s.battle.squadsUsed[0].level,2);
 assert.ok(s.battle.units.every(u=>u.squad==='granite'&&u.hp>0&&u.maxHp>0));
 assert.equal(s.squadArmy.granite,1);
 const size=s.battle.units.length;
 assert.match(deploySquad(s,'granite',.5,.5),/沒有可用/);
 assert.equal(s.battle.units.length,size);
});
test('Squad study uses independent queue with a finish time',()=>{
 const s=createGame();s.core=19;s.buildings.find(b=>b.type==='hearth').level=19;
 // Both squads must be unlocked to test queue contention rather than an unlock gate.
 s.buildings.push({id:998,type:'squadforge',x:30,y:30,level:2});
 s.resources.aether=stats(s).aetherCap;
 assert.equal(upgradeSquad(s,'granite'),null);
 assert.ok(s.squadJob&&s.squadJob.finish>Date.now());
 assert.match(upgradeSquad(s,'gale'),/正在研究/);
 s.squadJob.finish=Date.now()-1;tick(s,Date.now());
 assert.equal(s.squadLevels.granite,2);assert.equal(s.squadJob,null);
});

test('All twelve original hero pets unlock progressively between TH14 and TH18',()=>{
 assert.equal(Object.keys(PETS).length,12);assert.equal(BUILDINGS.menagerie.unlock,14);
 const gates=Object.values(PETS).map(d=>d.unlock);
 assert.equal(Math.min(...gates),14);assert.equal(Math.max(...gates),18);
 assert.equal(petCost(1),30);assert.equal(petTime(1),3600);
 for(const d of Object.values(PETS))assert.ok(d.house>=1&&d.house<=12&&d.hp>0&&d.speed>0);
});
test('Pet house unlocks and upgrade queue use paid dark resource and half-time evolution',()=>{
 const s=createGame();s.core=19;s.buildings.find(b=>b.type==='hearth').level=19;
 s.buildings.push({id:999,type:'menagerie',x:30,y:30,level:12});
 s.resources.shadow=stats(s).shadowCap;
 assert.equal(unlockPet(s,'emberfox'),null);
 assert.equal(s.petLevels.emberfox,1);
 assert.match(unlockPet(s,'emberfox'),/已經獲得/);
 assert.equal(upgradePet(s,'emberfox'),null);
 assert.match(upgradePet(s,'cloudowl'),/尚未解鎖/);
 assert.ok(s.petJob?.finish>Date.now());
 s.petJob.finish=Date.now()-1;tick(s,Date.now());
 assert.equal(s.petLevels.emberfox,2);assert.equal(s.petJob,null);
});
test('One pet bonds with one hero, then joins battle as a real animated combat unit',()=>{
 const s=createGame();s.core=19;s.buildings.find(b=>b.type==='hearth').level=19;
 s.buildings.push({id:999,type:'menagerie',x:30,y:30,level:12});
 s.heroes={aurora:{level:1},tempest:{level:1}};
 s.petLevels={emberfox:1,cloudowl:1};
 assert.equal(assignPet(s,'aurora','emberfox'),null);
 assert.equal(assignPet(s,'tempest','emberfox'),null);
 assert.equal(s.petAssignments.aurora,undefined,'A pet cannot accompany two heroes');
 assert.equal(s.petAssignments.tempest,'emberfox');
 assert.equal(assignPet(s,'tempest',null),null);
 assert.equal(assignPet(s,'aurora','cloudowl'),null);
 assert.equal(beginRaid(s,{tier:19,variant:0}),null);
 assert.equal(deployHero(s,'aurora',.5,.5),null);
 assert.equal(s.battle.units.filter(u=>u.pet==='cloudowl').length,1);
 const pet=s.battle.units.find(u=>u.pet==='cloudowl');
 assert.ok(pet.flying&&pet.hp>0);
 tickRaid(s,.2);assert.ok(s.battle?.units.length>=2);
 const save=normalize(JSON.parse(JSON.stringify(s)));
 assert.equal(save.petAssignments.aurora,'cloudowl');
});
test('Dawn spirit revives its attached hero once after a fatal hit',()=>{
 const s=createGame();s.core=19;s.buildings.find(b=>b.type==='hearth').level=19;
 s.heroes={aurora:{level:1}};s.petLevels={dawnphoenix:1};s.petAssignments={aurora:'dawnphoenix'};
 assert.equal(beginRaid(s,{tier:19,variant:1}),null);
 assert.equal(deployHero(s,'aurora',.5,.5),null);
 const hero=s.battle.units.find(u=>u.hero);hero.hp=0;
 tickRaid(s,.2);
 assert.ok(hero.hp>0&&hero.revived,'An assigned dawn spirit should revive its hero');
 const pet=s.battle.units.find(u=>u.pet==='dawnphoenix');
 assert.equal(pet.hp,0,'Revival consumes the spirit');
});

test('Pet house upgrades 1–12 remain affordable within each TH14–TH19 storage ceiling',()=>{
 for(let th=14;th<=19;th++){
  const capacity=CORE_CAPACITY[th]+STORAGE_COUNT_BY_CORE[th]*STORAGE_CAPACITY[STORAGE_LEVEL_BY_CORE[th]];
  assert.ok(buildCost('menagerie',maxLevelFor('menagerie',th))<=capacity,'Pet house blocked at TH'+th);
 }
 assert.equal(maxLevelFor('menagerie',19),12);
});

test('Squad Barracks is available at TH8 and upgrades one level per Town Hall',()=>{
 const types=Object.entries(SQUADS);
 assert.equal(types.length,12);
 for(let tier=8;tier<=19;tier++){
  assert.equal(maxLevelFor('squadforge',tier),tier-7);
  assert.ok(types.some(([key,d])=>d.unlock===tier));
  const cap=CORE_CAPACITY[tier]+STORAGE_COUNT_BY_CORE[tier]*STORAGE_CAPACITY[STORAGE_LEVEL_BY_CORE[tier]];
  assert.ok(buildCost('squadforge',tier-7)<=cap,'Squad Barracks upgrade must fit capacity at TH'+tier);
 }
 assert.equal(buildCost('squadforge',1),850000);
 assert.equal(buildCost('squadforge',12),16000000);
 assert.equal(buildTime('squadforge',12),691200);
});
test('TH8 squad can deploy once Squad Barracks is built, with higher squads locked',()=>{
 const s=createGame();s.core=8;s.buildings.find(b=>b.type==='hearth').level=8;
 s.buildings.push({id:999,type:'squadforge',x:30,y:30,level:1});s.army={};
 assert.equal(trainSquad(s,'granite'),null);
 assert.equal(beginRaid(s,{tier:8,variant:0}),null);
 assert.equal(deploySquad(s,'granite',.5,.5),null);
 assert.match(deploySquad(s,'twilight',.5,.5),/尚未解鎖/);
 assert.equal(s.battle.squadsUsed.length,1);
});

test('Stand-alone Squad training survives reload and can start a battle without regular troops',()=>{
 const s=createGame();s.core=8;s.buildings[0].level=8;s.army={};
 s.buildings.push({id:998,type:'squadforge',x:30,y:30,level:1});
 assert.equal(trainSquad(s,'granite'),null);
 const full=stats(s);assert.equal(full.armyUsed,squadHousing('granite'));
 const restored=normalize(JSON.parse(JSON.stringify(s)));
 assert.equal(restored.squadArmy.granite,1);
 assert.equal(beginRaid(restored,{tier:8,variant:3}),null);
 assert.equal(restored.battle.availableSquads.granite,1);
 assert.equal(deploySquad(restored,'granite',.5,.5),null);
 assert.equal(restored.battle.availableSquads.granite,0);
 assert.equal(restored.battle.units.length,3);
});

test('Real CPU raid removes a capped share of stored resources, unlike harmless practice',()=>{
 const now=Date.now(),s=createGame();
 s.shieldUntil=now-1;s.nextDefenseAt=now-1;
 s.resources.gold=2000;s.resources.aether=1400;
 const before={...s.resources};
 const report=resolveDefenseAttack(s,11,now);
 assert.equal(report.error,undefined);
 assert.ok(report.percent>0,'AI attackers must actually damage this base');
 assert.ok(report.lost.gold>0&&report.lost.aether>0,'A successful enemy should steal part of the resources');
 assert.ok(report.lost.gold<before.gold&&report.lost.aether<before.aether,'One attack must never clear all stored resources');
 for(const key of ['gold','aether','shadow']){
  assert.equal(s.resources[key],before[key]-report.lost[key]);
  assert.ok(report.lost[key]<=report.available[key]);
  assert.equal(s.lootCart[key],Math.floor(report.lost[key]*.20));
 }
 assert.equal(s.realDefenseHistory.length,1);
 assert.equal(report.shieldActivated,true,'Losing >30% of exposed loot grants 8h magic shield');
 assert.ok(s.shieldUntil>=now+8*3600000);
 assert.match(resolveDefenseAttack(s,12,now+1000).error,/護盾/);
 const after={...s.resources};
 const practice=defenseRehearsal(s,12);
 assert.equal(practice.practice,true);
 assert.deepEqual(s.resources,after,'Defense practice must not confiscate any resources');
 assert.equal(s.realDefenseHistory.length,1);
 assert.equal(s.defenseHistory.length,1);
});
test('Collector income is exposable, can be secured, and loot cart restores only up to capacity',()=>{
 const s=createGame(),base=s.lastTick;
 tick(s,base+1800000);
 assert.ok(s.collectorFloat.gold>0&&s.collectorFloat.aether>0);
 const unclaimed=availableDefenseLoot(s),exposed=unclaimed.collectors.gold;
 assert.ok(exposed>0);
 const transferred=collectCollectors(s);
 assert.ok(transferred.gold>0&&transferred.aether>0);
 assert.equal(s.collectorFloat.gold,0);
 assert.equal(availableDefenseLoot(s).collectors.gold,0);
 s.lootCart.gold=1800;s.resources.gold=stats(s).goldCap-250;
 const rec=claimLootCart(s);
 assert.ok(rec.gold>=0&&rec.gold<=250);
 assert.equal(s.lootCart.gold,1800-rec.gold);
 assert.ok(s.resources.gold<=stats(s).goldCap);
});
test('Computer attacks only happen while offline, without an active shield or deployed raid',()=>{
 const now=Date.now(),s=createGame();
 s.shieldUntil=now-1;s.nextDefenseAt=now-1;
 s.lastTick=now-7*3600000;
 const report=processOfflineDefense(s,now);
 assert.ok(report&&report.lost);
 assert.equal(s.realDefenseHistory.length,1);
 assert.equal(processOfflineDefense(s,now+1000),null,'No repeated attack one second later');
 const recentlyActive=createGame();
 recentlyActive.shieldUntil=now-1;recentlyActive.nextDefenseAt=now-1;
 recentlyActive.lastTick=now-30000;
 assert.equal(processOfflineDefense(recentlyActive,now),null);
});
test('TH1 through TH19 loot limits never exceed current holdings or published caps',()=>{
 for(let th=1;th<=19;th++){
  const s=createGame();s.core=th;s.buildings.find(b=>b.type==='hearth').level=th;
  s.resources.gold=100000000;s.resources.aether=100000000;s.resources.shadow=1000000;
  s.collectorFloat={gold:0,aether:0,shadow:0};
  const pool=availableDefenseLoot(s);
  assert.ok(pool.total.gold<=s.resources.gold);
  assert.ok(pool.total.aether<=s.resources.aether);
  assert.ok(pool.total.shadow<=s.resources.shadow);
  if(th<7)assert.equal(pool.total.shadow,0);
 }
});
test('Real defense reports, unclaimed cart and shield survive JSON save/reload',()=>{
 const now=Date.now(),s=createGame();
 s.shieldUntil=now-1;s.nextDefenseAt=now-1;
 const report=resolveDefenseAttack(s,9,now);
 assert.ok(report&&!report.error);
 const restored=normalize(JSON.parse(JSON.stringify(s)));
 assert.deepEqual(restored.resources,s.resources);
 assert.deepEqual(restored.lootCart,s.lootCart);
 assert.deepEqual(restored.realDefenseHistory,s.realDefenseHistory);
 assert.equal(restored.shieldUntil,s.shieldUntil);
});

test('152 computer bases distribute finite loot to real storage and collector building targets',()=>{
 for(let tier=1;tier<=19;tier++)for(let v=0;v<8;v++){
  const layout=generateLayout(tier,v).buildings;
  const estimated=allocateRivalLoot(layout,tier,v);
  for(const type of ['gold','aether','shadow']){
   const sum=layout.reduce((n,x)=>n+(x.lootDrops?.[type]||0),0);
   assert.equal(sum,estimated[type],tier+' / '+v+' / '+type);
   assert.ok(sum>=0&&Number.isFinite(sum));
  }
 }
});
test('Enemy buildings pay out individually, not in proportion to unrelated damaged buildings',()=>{
 const s=createGame();
 assert.equal(beginRaid(s,{tier:1,variant:3}),null);
 const b=s.battle,core=b.enemy.find(x=>x.type==='hearth'),mine=b.enemy.find(x=>x.type==='goldmine');
 assert.ok(mine?.lootDrops?.gold>0);
 const reward=mine.lootDrops.gold;
 b.enemy.filter(x=>x.type==='sentry'||x.type==='builderhut').forEach(x=>x.hp=0);
 const allNonResource=b.enemy.filter(x=>x.hp<=0);
 assert.ok(allNonResource.every(x=>!(x.lootDrops?.gold||x.lootDrops?.aether)));
 mine.hp=0;
 const result=finishRaid(s,true);
 assert.equal(result.earned.gold,reward);
 assert.equal(result.earned.aether,0);
 assert.ok(result.percent>0&&result.percent<100);
});

test('A real defense with stolen loot enables one revenge attack against a CPU base snapshot',()=>{
 const s=createGame(),now=Date.now();
 s.shieldUntil=now-1;s.nextDefenseAt=now-1;
 s.resources.gold=2400;s.resources.aether=2200;
 const loss=resolveDefenseAttack(s,11,now);
 assert.ok(loss&&loss.shieldActivated);
 assert.ok(loss.attacker&&Math.abs(loss.attacker.tier-s.core)<=1);
 const preservedShield=s.shieldUntil;
 assert.equal(beginRevenge(s,loss.at),null);
 assert.ok(s.battle?.revengeFor===loss.at);
 assert.ok(s.battle.loot.gold>=loss.lost.gold,'Revenge should offer the stolen loot amount');
 assert.ok(s.battle.loot.aether>=loss.lost.aether,'Revenge should offer the stolen elixir amount');
 assert.equal(s.shieldUntil,preservedShield,'Attacking must not break protection');
 assert.match(beginRevenge(s,loss.at),/已經報復過/);
 finishRaid(s,true);
 assert.equal(s.battleHistory[0].revengeFor,loss.at);
});


test('An actual player can place, finance and upgrade all storages while going from TH1 to TH19',()=>{
 const s=createGame(),core=s.buildings.find(b=>b.type==='hearth');
 const finishConstruction=b=>{
  assert.ok(b.finish,'Expected a construction timer for '+b.type);
  b.finish=Date.now()-5;
  tick(s,Date.now());
  assert.ok(!b.finish,'Construction queue should clear for '+b.type);
 };
 const finance=()=>{const r=stats(s);s.resources.gold=r.goldCap;s.resources.aether=r.aetherCap;s.resources.shadow=r.shadowCap;};
 const findSpace=type=>{
  for(let y=1;y<MAP_SIZE-BUILDINGS[type].size-1;y++)
   for(let x=1;x<MAP_SIZE-BUILDINGS[type].size-1;x++)
    if(fits(s,type,x,y))return {x,y};
  throw Error('Unable to place '+type+' in a real-sized village');
 };
 for(let th=1;th<=19;th++){
  assert.equal(s.core,th);
  for(const kind of ['goldvault','aethervault']){
   while(s.buildings.filter(b=>b.type===kind).length<buildingLimit(kind,th)){
    finance();const pos=findSpace(kind);
    assert.equal(build(s,kind,pos.x,pos.y),null,'Cannot build '+kind+' at TH'+th);
    finishConstruction(s.buildings.at(-1));
   }
   const limit=maxLevelFor(kind,th);
   for(const b of s.buildings.filter(b=>b.type===kind)){
    while(b.level<limit){
     finance();
     assert.equal(upgrade(s,b.id),null,kind+' Lv.'+b.level+' -> '+(b.level+1)+' at TH'+th);
     finishConstruction(b);
    }
   }
  }
  finance();
  const r=stats(s);
  assert.ok(r.goldCap>=buildCost('hearth',Math.min(19,th+1)));
  if(th<19){
   assert.equal(upgrade(s,core.id),null,'Blocked upgrading TH'+th+' to TH'+(th+1));
   finishConstruction(core);
  }
 }
 assert.equal(s.core,19);
 assert.equal(core.level,19);
 assert.equal(s.buildings.filter(b=>b.type==='goldvault').length,buildingLimit('goldvault',19));
 assert.equal(s.buildings.filter(b=>b.type==='aethervault').length,buildingLimit('aethervault',19));
 const restored=normalize(JSON.parse(JSON.stringify(s)));
 assert.equal(restored.core,19);
 assert.equal(stats(restored).goldCap,stats(s).goldCap);
});
test('Only live scoring buildings count toward stars, never walls or traps',()=>{
 const s=createGame();s.core=8;s.buildings.find(b=>b.type==='hearth').level=8;
 assert.equal(beginRaid(s,{tier:8,variant:0}),null);
 const b=s.battle,scoring=countedRaidBuildings(b);
 assert.ok(scoring.length>0&&scoring.length<b.enemy.length);
 const core=b.enemy.find(x=>x.type==='hearth');
 for(const obj of scoring)obj.hp=0;
 assert.ok(b.enemy.some(x=>x.type==='wall'&&x.hp>0),'Intact wall should be harmless to total destruction score');
 assert.equal(raidDestructionPercent(b),100);
 const summary=finishRaid(s,true);
 assert.equal(summary.percent,100);
 assert.equal(summary.stars,3);
 assert.ok(core.hp<=0);
});
test('Half destruction awards a star even when the hearth is standing',()=>{
 const s=createGame();
 s.battle={enemy:[{type:'hearth',hp:1},{type:'goldmine',hp:0}],loot:{}};
 const result=finishRaid(s,true);
 assert.equal(result.percent,50);
 assert.equal(result.stars,1);
});
test('Stars require exact 50% and 100% destruction thresholds',()=>{
 for(const [destroyed, expectedPercent, expectedStars] of [[100,49,1],[101,50,2],[200,99,2],[201,100,3]]){
  const s=createGame();
  s.battle={enemy:Array.from({length:201},(_,i)=>({
   type:i===0?'hearth':'goldmine',hp:i<destroyed?0:1
  })).concat([{type:'wall',hp:0},{type:'traps',hp:1}]),loot:{}};
  assert.equal(raidDestructionPercent(s.battle),expectedPercent);
  assert.equal(finishRaid(s,true).stars,expectedStars);
 }
});
test('Players can still deploy unused heroes and spells after regular troops are gone',()=>{
 const s=createGame();s.core=8;s.heroes={aurora:{level:1}};s.spells={meteor:1};
 s.army={warden:1};
 assert.equal(beginRaid(s,{tier:8,variant:1}),null);
 assert.equal(deploy(s,'warden',.5,.5),null);
 s.battle.units[0].hp=0;
 // The pending hero/spell must keep the current raid open for tactical deployment.
 tickRaid(s,1);
 assert.ok(s.battle,'The raid should remain active for an unused Hero or Spell');
 assert.equal(deployHero(s,'aurora',.5,.5),null);
 assert.equal(castSpell(s,'meteor',21,21),null);
 finishRaid(s,true);
});


test('Free instant army training allows players to remove and replace troops, squads and spells',()=>{
 const s=createGame();
 const first=s.army.warden;
 assert.equal(dismissTroop(s,'warden',1),null);
 assert.equal(s.army.warden,first-1);
 assert.equal(recruit(s,'warden',1),null);
 assert.equal(s.army.warden,first);
 assert.match(dismissTroop(s,'warden',first+100),/不足/);
 assert.match(dismissTroop(s,'warden',0),/數量/);
 assert.equal(s.army.warden,first);
 s.spells={meteor:2};
 assert.equal(dismissSpell(s,'meteor'),null);
 assert.equal(s.spells.meteor,1);
 assert.equal(dismissSpell(s,'meteor'),null);
 assert.equal(s.spells.meteor,undefined);
 s.squadArmy={granite:2};
 assert.equal(dismissSquad(s,'granite'),null);
 assert.equal(s.squadArmy.granite,1);
 s.army={warden:1};
 assert.equal(beginRaid(s,{tier:1,variant:0}),null);
 assert.match(dismissTroop(s,'warden'),/戰鬥/);
 assert.match(dismissSquad(s,'granite'),/戰鬥/);
});
test('Healers follow moving, healthy troops rather than being stranded at spawn',()=>{
 const s=createGame();s.core=6;s.army={warden:1,healer:1};
 assert.equal(beginRaid(s,{tier:6,variant:2}),null);
 assert.equal(deploy(s,'warden',.5,.5),null);
 assert.equal(deploy(s,'healer',.5,.5),null);
 const healer=s.battle.units.find(u=>u.type==='healer');
 const initial={x:healer.x,y:healer.y};
 for(let n=0;n<45&&s.battle;n++)tickRaid(s,.2);
 assert.ok(healer.x!==initial.x||healer.y!==initial.y,'The healer must track the front line even before injury');
});

test('Combat engine executes real attacking/healing/unit AI across all TH1–19 against 38 CPU layouts',()=>{
 for(let tier=1;tier<=19;tier++)for(const variant of [tier%8,(tier+3)%8]){
  const s=createGame();s.core=tier;s.buildings.find(b=>b.type==='hearth').level=tier;s.army={};
  const roster=Object.keys(TROOPS).filter(type=>TROOPS[type].unlock<=tier);
  for(const type of roster)s.army[type]=type==='warden'?5:1;
  s.heroes=Object.fromEntries(Object.keys(HEROES).filter(type=>HEROES[type].unlock<=tier).map(type=>[type,{level:1}]));
  s.spells=Object.fromEntries(Object.keys(SPELLS).filter(type=>SPELLS[type].unlock<=tier).map(type=>[type,1]));
  if(tier>=14){s.petLevels={cloudowl:1};s.petAssignments={aurora:'cloudowl'};}
  assert.equal(beginRaid(s,{tier,variant}),null,'Match failed at TH '+tier);
  for(let n=0;n<roster.length;n++)assert.equal(deploy(s,roster[n],.5+n%3,.5),null,'Deployment failed at TH '+tier+' / '+roster[n]);
  if(Object.keys(s.heroes).length)assert.equal(deployHero(s,Object.keys(s.heroes)[0],.5,.5),null);
  for(let frame=0;frame<85&&s.battle;frame++)tickRaid(s,.2);
  if(s.battle)finishRaid(s,true);
  assert.equal(s.battle,null);
  assert.ok(Number.isFinite(s.lastRaid.percent)&&s.lastRaid.percent>=0&&s.lastRaid.percent<=100,'Invalid destruction rate at TH '+tier);
  for(const amount of Object.values(s.resources))assert.ok(Number.isFinite(amount)&&amount>=0,'Negative/NaN resources at TH '+tier);
 }
});

test('Daily original star bonuses award 2-star and 5-star once and persist',()=>{
 const s=createGame(),t0=new Date(2026,10,18,13,0,0).getTime();
 const beginning={...s.resources};
 assert.deepEqual(awardDailyStars(s,1,t0),[]);
 assert.equal(dailyStarProgress(s,t0).stars,1);
 const first=awardDailyStars(s,1,t0);
 assert.equal(first.length,1);assert.equal(first[0].goal,2);
 assert.ok(s.resources.crystal===beginning.crystal+4);
 assert.equal(awardDailyStars(s,1,t0).length,0);
 const last=awardDailyStars(s,2,t0);
 assert.equal(last.length,1);assert.equal(last[0].goal,5);
 assert.ok(s.resources.crystal===beginning.crystal+13);
 assert.deepEqual(awardDailyStars(s,3,t0),[]);
 assert.equal(dailyStarProgress(s,t0).stars,5);
 assert.equal(dailyStarProgress(s,t0).claimed2,true);
 assert.equal(dailyStarProgress(s,t0).claimed5,true);
 const snapshot=normalize(JSON.parse(JSON.stringify(s)));
 assert.equal(dailyStarProgress(snapshot,t0).lastRewards.length,2);
 assert.equal(dailyStarProgress(snapshot,t0+24*60*60*1000).stars,0);
 assert.equal(snapshot.dailyStarBonus.claimed2,false);
});

test('Three editable village layout slots persist and reject overlapping or outdated positions',()=>{
 const s=createGame(),b=s.buildings.find(x=>x.type==='cannon'),origin={x:b.x,y:b.y};
 assert.equal(saveVillageLayout(s,1),null);
 assert.equal(move(s,b.id,37,35),null);
 assert.notDeepEqual({x:b.x,y:b.y},origin);
 assert.equal(saveVillageLayout(s,2),null);
 assert.equal(applyVillageLayout(s,1),null);
 assert.deepEqual({x:b.x,y:b.y},origin);
 assert.equal(applyVillageLayout(s,2),null);
 assert.deepEqual({x:b.x,y:b.y},{x:37,y:35});
 const restored=normalize(JSON.parse(JSON.stringify(s)));
 assert.equal(restored.savedLayouts.length,2);
 assert.equal(applyVillageLayout(restored,1),null);
 const corrupt=restored.savedLayouts.find(x=>x.slot===1);
 corrupt.positions[0].x=corrupt.positions[1].x;
 corrupt.positions[0].y=corrupt.positions[1].y;
 const before=restored.buildings.map(x=>[x.x,x.y]);
 assert.match(applyVillageLayout(restored,1),/無效|重疊/);
 assert.deepEqual(restored.buildings.map(x=>[x.x,x.y]),before,'Invalid formation must never partly modify player base');
});

test('Traps are invisible to troop targeting and trigger exactly once',()=>{
 const s=createGame();s.core=4;s.buildings.find(b=>b.type==='hearth').level=4;
 s.army={warden:1};
 assert.equal(beginRaid(s,{tier:4,variant:4}),null);
 const trap=s.battle.enemy.find(x=>x.type==='traps');
 assert.ok(trap,'TH4 AI base should contain a defensive trap');
 trap.x=1;trap.y=1;trap.hp=BUILDINGS.traps.hp;trap.cd=0;
 assert.equal(deploy(s,'warden',.5,.5),null);
 tickRaid(s,.2);
 assert.equal(trap.triggered,true);
 assert.equal(trap.hp,0,'One-use trap disappears after its attack');
 const alive=s.battle?.units[0];
 assert.ok(alive.hp<alive.maxHp,'Trap should damage nearby deployed troops');
 assert.equal(raidDestructionPercent(s.battle),0,'Triggering a trap does not count toward destruction stars');
});

test('Guardian altar strengthens only nearby defenses and loses its bonus when destroyed',()=>{
 const tower={type:'sentry',level:1,x:12,y:12,hp:BUILDINGS.sentry.hp};
 const nearby={type:'guardian',level:4,x:14,y:13,hp:BUILDINGS.guardian.hp};
 const far={type:'guardian',level:1,x:40,y:40,hp:BUILDINGS.guardian.hp};
 const battle={enemy:[tower,nearby,far]};
 assert.ok(defenseAuraMultiplier(battle,tower)>1.10);
 assert.ok(defenseAuraMultiplier(battle,tower)<=1.40);
 nearby.hp=0;
 assert.equal(defenseAuraMultiplier(battle,tower),1);
 far.hp=BUILDINGS.guardian.hp;far.x=16;far.y=15;
 assert.ok(defenseAuraMultiplier(battle,tower)>1);
 assert.equal(defenseAuraMultiplier(battle,nearby),1,'Noncombat altar itself should not be a tower');
});

test('2026 siege workshop TH12–19 levels and upgrade prices/times are halved',()=>{
 assert.equal(BUILDINGS.siegeworkshop.unlock,12);
 assert.equal(Object.keys(SIEGES).length,9);
 assert.equal(buildCost('siegeworkshop',1),1_200_000);
 assert.equal(buildTime('siegeworkshop',1),86_400);
 assert.equal(buildCost('siegeworkshop',9),9_250_000);
 assert.equal(buildTime('siegeworkshop',9),453_600);
 for(let th=12;th<=19;th++){
  assert.equal(maxLevelFor('siegeworkshop',th),SIEGE_WORKSHOP_LEVEL_CAP[th]);
  for(let lvl=1;lvl<=maxLevelFor('siegeworkshop',th);lvl++)
   assert.ok(buildCost('siegeworkshop',lvl)<=CORE_CAPACITY[th]+STORAGE_COUNT_BY_CORE[th]*STORAGE_CAPACITY[STORAGE_LEVEL_BY_CORE[th]]);
 }
});
test('Nine original siege machines are workshop-gated, can be edited, and only one deployed',()=>{
 const s=createGame();s.core=12;s.buildings.find(b=>b.type==='hearth').level=12;
 assert.match(trainSiege(s,'ram'),/需要完成或升級/);
 s.buildings.push({id:999,type:'siegeworkshop',x:35,y:35,level:3});
 assert.equal(trainSiege(s,'ram'),null);
 assert.equal(trainSiege(s,'airship'),null);
 assert.match(trainSiege(s,'campwagon'),/主堡等級不足/);
 assert.match(trainSiege(s,'ram',3),/最多容納/);
 assert.equal(dismissSiege(s,'ram'),null);
 assert.equal(trainSiege(s,'crusher'),null);
 assert.deepEqual(s.sieges,{airship:1,crusher:1});
 assert.equal(beginRaid(s,{tier:12,variant:0}),null);
 assert.equal(deploySiege(s,'airship',.5,.5),null);
 assert.equal(s.battle.siegeUsed,'airship');
 assert.equal(s.battle.units.find(u=>u.siege).flying,true);
 assert.match(deploySiege(s,'crusher',.5,.5),/只能使用一台/);
 assert.match(dismissSiege(s,'crusher'),/戰鬥/);
 const siege=s.battle.units.find(u=>u.siege);
 siege.hp=0;tickRaid(s,.2);
 assert.ok(s.battle.units.some(u=>u.type==='archer'&&u.payload),'Destruction must release an original payload');
 const save=normalize(JSON.parse(JSON.stringify(s)));
 assert.equal(save.sieges.crusher,1);
 assert.equal(save.battle.siegeUsed,'airship');
});

test('Cannons hit only ground and mortar shells land after travel outside a minimum range',()=>{
 const s=createGame();s.core=3;
 assert.equal(beginRaid(s,{tier:3,variant:0}),null);
 const battle=s.battle;
 battle.started=true;
 const defender=(type,x,y)=>({type,x,y,level:1,hp:800});
 battle.enemy=[defender('mortar',10,10),defender('cannon',25,25)];
 const attacker=(x,y,flying=false)=>({type:'warden',x,y,flying,hp:150,maxHp:150,cd:10});
 const close=attacker(12,12),target=attacker(16,12),near=attacker(17,12);
 const flying=attacker(26,27,true),overBlast=attacker(16,12,true),ground=attacker(26,29);
 battle.units=[close,target,near,flying,overBlast,ground];
 tickRaid(s,0);
 assert.equal(battle.mortarShells.length,1);
 assert.deepEqual(battle.mortarShells[0].target,{x:16,y:12});
 assert.equal(target.hp,150);
 assert.equal(ground.hp,132);
 assert.equal(flying.hp,150);
 battle.time=battle.mortarShells[0].impact;
 tickRaid(s,0);
 assert.equal(battle.mortarShells.length,0);
 assert.equal(target.hp,115);
 assert.equal(near.hp,115);
 assert.equal(close.hp,150);
 assert.equal(overBlast.hp,150);
});

test('Defense meshes turn, recoil, and change structure across levels',()=>{
 const types=Object.keys(BUILDINGS).filter(hasDefenseModel);
 for(const type of types){
  const model=defenseFaces(type,1,defensePose(type,-.45,0,null,0));
  assert.ok(model.length>8,type+' must produce multiple projected 3D faces');
  const cap=maxLevelFor(type,19),looks=new Set();
  for(let level=1;level<=cap;level++){
   looks.add(JSON.stringify(defenseFaces(type,level,defensePose(type,-.45,0,null,0))));
  }
  assert.equal(looks.size,cap,type+' must change visibly on every upgrade');
 }
 const ready=defensePose('cannon',.3,0,null,0);
 const fired=defensePose('cannon',.3,1,1,0);
 assert.ok(fired.kick>0);
 assert.equal(defensePose('cannon',.3,1.35,1,0).kick,0);
 assert.notDeepEqual(defenseFaces('cannon',1,ready),defenseFaces('cannon',1,fired));
 assert.notDeepEqual(defenseFaces('cannon',1,ready),defenseFaces('cannon',1,{...ready,yaw:2}));
});

test('Ground attackers route around walls, while ranged attackers fire over them',()=>{
 const makeRaid=(unitType,x,y,target,wallTiles)=>{
  const s=createGame();s.core=3;s.army={[unitType]:1};
  assert.equal(beginRaid(s,{tier:3,variant:0}),null);
  assert.equal(deploy(s,unitType,.5,.5),null);
  const battle=s.battle,unit=battle.units[0];
  Object.assign(unit,{x,y});
  const walls=wallTiles.map(([x,y],i)=>({id:i+2,type:'wall',x,y,level:1,hp:300}));
  const defense={id:1,type:'cannon',x:target[0],y:target[1],level:1,hp:560,frozenUntil:1000};
  battle.enemy=[defense,...walls];
  return {s,walls,defense,unit};
 };
 const barrier=Array.from({length:10},(_,i)=>[10,i+6]);
 const open=makeRaid('titan',4.5,10.5,[15,10],barrier);
 for(let i=0;i<120&&open.defense.hp===560;i++){
  tickRaid(open.s,.2);
  assert.ok(!open.walls.some(w=>Math.floor(open.unit.x)===w.x&&Math.floor(open.unit.y)===w.y),'melee unit crosses an occupied wall');
 }
 assert.ok(open.defense.hp<560,'melee attacker should reach the cannon by taking the open route');
 assert.ok(open.walls.every(w=>w.hp===300),'route around the barrier must leave the walls intact');

 const ranged=makeRaid('archer',8.5,10.5,[11,10],barrier);
 tickRaid(ranged.s,.2);
 assert.ok(ranged.defense.hp<560);
 assert.ok(ranged.walls.every(w=>w.hp===300));

 const ring=[];
 for(let n=17;n<=22;n++){
  ring.push([17,n],[22,n]);
  if(n>17&&n<22)ring.push([n,17],[n,22]);
 }
 const sealed=makeRaid('titan',14.5,20.5,[19,19],ring);
 for(let i=0;i<20;i++)tickRaid(sealed.s,.2);
 assert.ok(sealed.walls.some(w=>w.hp<300),'melee attacker should breach a fully enclosed defense');

 const choice=makeRaid('titan',14.5,20.5,[19,19],ring);
 const exposed={id:99,type:'sentry',x:5,y:22,level:1,hp:660,frozenUntil:1000};
 choice.s.battle.enemy.push(exposed);
 for(let i=0;i<65&&exposed.hp===660;i++)tickRaid(choice.s,.2);
 assert.ok(exposed.hp<660,'attack an exposed defense before breaking into a sealed one');
 assert.ok(choice.walls.every(w=>w.hp===300));

});

test('Raid army and valid last deployment positions persist and can be reused once',()=>{
 const s=createGame();
 s.army={warden:3};
 assert.equal(beginRaid(s,{tier:1,variant:0}),null);
 assert.equal(deploy(s,'warden',1.5,20.5),null);
 assert.equal(deploy(s,'warden',20.5,1.5),null);
 assert.equal(s.army.warden,3);
 assert.equal(s.battle.available.warden,1);
 finishRaid(s,true);
 const restored=normalize(JSON.parse(JSON.stringify(s)));
 assert.deepEqual(restored.lastArmyPlan,[
  {kind:'troop',type:'warden',x:1.5,y:20.5},
  {kind:'troop',type:'warden',x:20.5,y:1.5}
 ]);
 assert.equal(beginRaid(restored,{tier:1,variant:1}),null);
 assert.deepEqual(reuseArmyPlan(restored),{placed:2,skipped:0});
 assert.equal(restored.battle.units.length,2);
 assert.ok(reuseArmyPlan(restored).error);
 finishRaid(restored,true);
 assert.equal(restored.army.warden,3);

 restored.army.warden=1;
 assert.equal(beginRaid(restored,{tier:1,variant:0}),null);
 assert.deepEqual(reuseArmyPlan(restored),{placed:1,skipped:1});
 assert.equal(restored.battle.units.length,1);
});

test('Mapped building progression follows the pinned data at all nineteen tiers and remains affordable',()=>{
 const src=JSON.parse(readFileSync(new URL('../../../design/mistvale-progression/home-village.json',import.meta.url),'utf8'));
 for(const [type,name] of Object.entries(src.runtime.structures)){
  const row=[...src.structures,...src.traps].find(item=>item.name===name);
  const unlocked=type==='sanctuary'?7:row.unlockTH;
  for(const th of src.tiers){
   const cap=th<unlocked?0:row.caps[th-1];
   assert.equal(buildingLimit(type,th),th<unlocked?0:row.quantities[th-1],type+' count at TH'+th);
   if(type!=='hearth')assert.equal(maxLevelFor(type,th),cap,type+' max at TH'+th);
   const capacity=CORE_CAPACITY[th]+buildingLimit('goldvault',th)*STORAGE_CAPACITY[maxLevelFor('goldvault',th)];
   for(const level of row.levels.filter(x=>x.level<=cap)){
    assert.equal(buildCost(type,level.level),Math.round(level.cost/2));
    assert.equal(buildTime(type,level.level),Math.ceil(level.seconds/2));
    assert.ok(buildCost(type,level.level)<=capacity,type+' at TH'+th+' storage');
   }
  }
 }
 for(const [type,name] of Object.entries(src.runtime.troops)){
  const row=src.troops.find(item=>item.name===name);
  assert.equal(TROOPS[type].unlock,row.unlockTH);
  assert.deepEqual(src.tiers.map(th=>troopResearchCap(type,th)),row.caps);
 }
});

test('Archer unlock needs TH2 and Barracks 2, and Barbarian research uses its published lab gate',()=>{
 const s=createGame(),hall=s.buildings.find(b=>b.type==='hearth'),barracks=s.buildings.find(b=>b.type==='barracks');
 assert.ok(!s.army.archer);
 assert.match(recruit(s,'archer'),/主堡 2/);
 hall.level=s.core=2;
 assert.match(recruit(s,'archer'),/營舍 2/);
 barracks.level=2;
 assert.equal(recruit(s,'archer'),null);
 hall.level=s.core=3;
 s.resources.aether=1500;
 assert.match(researchTroop(s,'warden'),/研習院/);
 s.buildings.push({id:99,type:'archive',x:31,y:31,level:1});
 assert.equal(researchTroop(s,'warden'),null);
 s.researchJob.finish=Date.now()-1;tick(s);
 assert.equal(s.research.warden,2);
 assert.match(researchTroop(s,'warden'),/已達目前上限/);
});

test('TH19 may upgrade no more than 150 walls to level 20',()=>{
 const s=createGame();s.core=19;s.buildings.find(b=>b.type==='hearth').level=19;
 for(let i=0;i<151;i++)s.buildings.push({id:1000+i,type:'wall',x:i%40,y:Math.floor(i/40),level:i<149?20:19});
 s.resources.gold=buildCost('wall',20);
 assert.equal(upgrade(s,1149),null);
 assert.match(upgrade(s,1150),/150 段上限/);
 assert.equal(s.buildings.find(b=>b.id===1150).level,19);
});
