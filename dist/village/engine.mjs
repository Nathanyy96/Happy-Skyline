import {GAME_VERSION,MAP_SIZE,MAX_LEVEL_20_WALLS,BUILDINGS,TROOPS,SPELLS,HEROES,PETS,petCost,petTime,SQUADS,squadCost,squadTime,squadHousing,SIEGES,CORE_CAPACITY,STORAGE_CAPACITY,ACHIEVEMENTS,STORAGE_LOOT_PCT,GOLD_LOOT_CAP,SHADOW_LOOT_PCT,SHADOW_LOOT_CAP,MAGIC_SHIELD_MS,RAID_COOLDOWN_MS,NEW_VILLAGE_GRACE_MS,LOOT_CART_FRACTION,buildingLimit,buildCost,buildTime,unitStats,troopBarracksLevel,troopResearchCap,troopLaboratoryLevel,troopResearchCurrency,currencyOf,maxLevelFor,storageCapacity,researchCost,researchTime} from './data.mjs';
import {generateLayout,LAYOUTS} from './layouts.mjs';
import {blockedWall,approachDefense} from './raid-routing.mjs';
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const copy=o=>JSON.parse(JSON.stringify(o));
export function createGame(){
 const now=Date.now();
 return {version:GAME_VERSION,created:now,lastTick:now,seq:9,core:1,resources:{gold:1100,aether:850,shadow:0,crystal:65},buildings:[
  {id:1,type:'hearth',x:20,y:20,level:1},
  {id:2,type:'goldmine',x:15,y:20,level:1},
  {id:3,type:'well',x:27,y:20,level:1},
  {id:4,type:'barracks',x:20,y:27,level:1},
  {id:5,type:'cannon',x:16,y:16,level:1},
  {id:6,type:'goldvault',x:15,y:26,level:1},
  {id:7,type:'aethervault',x:27,y:26,level:1},
  {id:8,type:'builderhut',x:9,y:26,level:1},
  {id:9,type:'builderhut',x:34,y:26,level:1}
 ],army:{warden:8},squadArmy:{},sieges:{},research:{},researchJob:null,spellResearch:{},squadLevels:{},squadJob:null,petLevels:{},petJob:null,petAssignments:{},heroes:{},spells:{},achievements:[],battle:null,battleHistory:[],savedLayouts:[],wins:0,mission:0,dailyStarBonus:null,shieldUntil:now+NEW_VILLAGE_GRACE_MS,nextDefenseAt:now+NEW_VILLAGE_GRACE_MS,lootCart:{gold:0,aether:0,shadow:0},collectorFloat:{gold:0,aether:0,shadow:0},realDefenseHistory:[],log:['歡迎來到霧嶺。建設要塞，率領遠征隊探索群山。']};
}
export function normalize(raw){
 if(!raw||!Array.isArray(raw.buildings)||!raw.resources) return createGame();
 const s=copy(raw);
 s.version=GAME_VERSION;s.core=clamp(Number(s.core)||1,1,19);
  s.lastTick=Number(s.lastTick)||Date.now();s.seq=Math.max(Number(s.seq)||0,...s.buildings.map(b=>Number(b.id)||0));
 if(!s.buildings.some(b=>b.type==='builderhut')){
  for(const [x,y] of [[4,4],[36,4],[4,36],[36,36],[10,36],[36,10]]){
   if(s.buildings.filter(b=>b.type==='builderhut').length>=2)break;
   if(fits(s,'builderhut',x,y))s.buildings.push({id:++s.seq,type:'builderhut',x,y,level:1});
  }
 }
 s.army=s.army||{};s.squadArmy=s.squadArmy||{};s.sieges=s.sieges||{};s.research=s.research||{};s.spellResearch=s.spellResearch||{};s.squadLevels=s.squadLevels||{};s.squadJob=s.squadJob||null;s.petLevels=s.petLevels||{};s.petJob=s.petJob||null;s.petAssignments=s.petAssignments||{};s.researchJob=s.researchJob||null;
 s.lastArmyPlan=Array.isArray(s.lastArmyPlan)?s.lastArmyPlan.slice(0,600).filter(validDeployment):[];
 s.battle=s.battle&&Array.isArray(s.battle.enemy)&&Array.isArray(s.battle.units)?s.battle:null;
 s.battleHistory=s.battleHistory||[];s.savedLayouts=Array.isArray(s.savedLayouts)?s.savedLayouts.slice(0,3):[];s.log=s.log||[];s.heroes=s.heroes||{};s.spells=s.spells||{};s.achievements=Array.isArray(s.achievements)?s.achievements:[];s.lootStreak=s.lootStreak||0;
 s.resources.gold=Math.max(0,Number(s.resources.gold)||0);s.resources.aether=Math.max(0,Number(s.resources.aether)||0);
  s.resources.crystal=Math.max(0,Number(s.resources.crystal)||0);s.resources.shadow=Math.max(0,Number(s.resources.shadow)||0);
 s.shieldUntil=Number.isFinite(s.shieldUntil)?s.shieldUntil:(s.created||Date.now())+NEW_VILLAGE_GRACE_MS;
 s.nextDefenseAt=Number.isFinite(s.nextDefenseAt)?s.nextDefenseAt:Date.now()+NEW_VILLAGE_GRACE_MS;
 s.lootCart=s.lootCart&&typeof s.lootCart==='object'?s.lootCart:{gold:0,aether:0,shadow:0};
 s.collectorFloat=s.collectorFloat&&typeof s.collectorFloat==='object'?s.collectorFloat:{gold:0,aether:0,shadow:0};
 s.realDefenseHistory=Array.isArray(s.realDefenseHistory)?s.realDefenseHistory:[];
 s.dailyStarBonus=s.dailyStarBonus&&typeof s.dailyStarBonus==='object'?s.dailyStarBonus:null;
 for(const type of ['gold','aether','shadow']){
  s.lootCart[type]=Math.max(0,Math.floor(Number(s.lootCart[type])||0));
  s.collectorFloat[type]=clamp(Math.max(0,Number(s.collectorFloat[type])||0),0,s.resources[type]);
 }
 return s;
}
export function stats(s,now=Date.now()){
 const b=s.buildings, tier=s.core;
 const cap=(type,base)=>base+b.filter(x=>x.type===type).reduce((sum,x)=>sum+storageCapacity(x.level),0);
 const goldCap=cap('goldvault',CORE_CAPACITY[tier]),aetherCap=cap('aethervault',CORE_CAPACITY[tier]);
 const shadowCap=tier<7?0:2500+b.filter(x=>x.type==='shadowvault').reduce((sum,x)=>sum+Math.round(2500*Math.pow(1.8,x.level-1)),0);
 const builders=Math.max(2,Math.min(5,b.filter(x=>x.type==='builderhut').length)),busy=b.filter(x=>x.finish&&x.finish>now&&x.type!=='wall').length+Object.values(s.heroes||{}).filter(h=>h.finish&&h.finish>now).length;
 const armyCap=Math.min(352,20+b.filter(x=>x.type==='camp').reduce((n,x)=>n+20+16*(x.level-1),0));
 const armyUsed=Object.entries(s.army).reduce((n,[k,v])=>n+(TROOPS[k]?.space||0)*v,0)+Object.entries(s.squadArmy||{}).reduce((n,[k,v])=>n+squadHousing(k)*v,0);
 const production=[0,800,1000,1300,1600,1900,2200,2500,2900,3500,4200,4700,5100,5400,5600,6300,7000,7857,8154];
 const income=type=>b.filter(x=>x.type===type&&!x.finish).reduce((n,x)=>n+production[Math.min(18,x.level)]/3600,0);
 return {goldCap,aetherCap,shadowCap,builders,busy,armyCap,armyUsed,rateGold:income('goldmine'),rateAether:income('well'),rateShadow:tier<7?0:b.filter(x=>x.type==='shadowwell'&&!x.finish).reduce((n,x)=>n+(35+9*x.level)/3600,0)};
}
export function log(s,text){s.log.unshift(text);s.log=s.log.slice(0,28);}
export function tick(s,now=Date.now()){
 const span=clamp((now-s.lastTick)/1000,0,86400);s.lastTick=now;
 for(const b of s.buildings)if(b.finish&&b.finish<=now){
 if(b.newBuild){delete b.newBuild;delete b.finish;log(s,BUILDINGS[b.type].name+'已建成');}
 else {b.level++;delete b.finish;log(s,BUILDINGS[b.type].name+'升至 '+b.level+' 級');if(b.type==='hearth')s.core=b.level;}
 }
 for(const [type,h] of Object.entries(s.heroes||{}))if(h.finish&&h.finish<=now){h.level++;delete h.finish;log(s,HEROES[type].name+'升至 '+h.level+' 級');}
 if(s.researchJob&&s.researchJob.finish<=now){
  const job=s.researchJob,spell=job.kind==='spell',map=spell?s.spellResearch:s.research;
  map[job.type]=(map[job.type]||1)+1;
  log(s,(spell?SPELLS[job.type].name:TROOPS[job.type].name)+'研究完成');s.researchJob=null;
 }
 if(s.squadJob&&s.squadJob.finish<=now){const job=s.squadJob;s.squadLevels[job.type]=(s.squadLevels[job.type]||1)+1;s.squadJob=null;log(s,SQUADS[job.type].name+'戰團研究完成');}
 if(s.petJob&&s.petJob.finish<=now){const job=s.petJob;s.petLevels[job.type]=(s.petLevels[job.type]||1)+1;s.petJob=null;log(s,PETS[job.type].name+'靈獸培育完成');}
 const st=stats(s,now);
 s.collectorFloat=s.collectorFloat||{gold:0,aether:0,shadow:0};
 for(const [type,rate,cap] of [['gold',st.rateGold,st.goldCap],['aether',st.rateAether,st.aetherCap],['shadow',st.rateShadow,st.shadowCap]]){
  const old=s.resources[type]||0;
  s.resources[type]=clamp(old+span*rate,0,cap);
  const gained=s.resources[type]-old;
  // Auto-credit income for compatibility, but mark the uncollected portion as
  // exposed in collectors until the player transfers it into protected storage.
  s.collectorFloat[type]=clamp((s.collectorFloat[type]||0)+Math.max(0,gained),0,s.resources[type]);
 }
 return s;
}
export function fits(s,type,x,y,ignoreId){
 const d=BUILDINGS[type];if(!d||!Number.isInteger(x)||!Number.isInteger(y))return false;
 if(x<0||y<0||x+d.size>MAP_SIZE||y+d.size>MAP_SIZE)return false;
 return !s.buildings.some(b=>b.id!==ignoreId&&x<b.x+BUILDINGS[b.type].size&&x+d.size>b.x&&y<b.y+BUILDINGS[b.type].size&&y+d.size>b.y);
}
export function build(s,type,x,y){
 tick(s);const d=BUILDINGS[type];if(!d)return '未知建築';
 if(s.core<d.unlock)return '主堡等級不足';
 if(s.buildings.filter(b=>b.type===type).length>=buildingLimit(type,s.core))return '已達此類建築數量上限';
 if(!fits(s,type,x,y))return '位置不合法，或與其他建築重疊';
 if(stats(s).busy>=stats(s).builders&&!['wall','builderhut'].includes(type))return '所有工匠都在施工中';
 const owned=s.buildings.filter(b=>b.type===type).length,cost=buildCost(type,type==='builderhut'?Math.max(1,owned-1):1),currency=currencyOf(type),st=stats(s);
 if(currency!=='crystal'&&cost>st[currency+'Cap'])return '儲存容量不足，請先升級'+(currency==='gold'?'金輝庫':'以太晶庫');
 if(s.resources[currency]<cost)return currency==='gold'?'輝金不足':currency==='crystal'?'星晶不足':'以太不足';
 s.resources[currency]-=cost;const obj={id:++s.seq,type,x,y,level:1};
 if(type!=='wall'&&type!=='builderhut'){obj.finish=Date.now()+buildTime(type,1)*1000;obj.newBuild=true;}
 s.buildings.push(obj);log(s,'興建：'+d.name);
 return null;
}
// Preserve 3 separate village formation slots while sharing one building inventory.
export function saveVillageLayout(s,slot){
 if(s.battle)return '戰鬥中不能儲存陣形';
 if(!Number.isInteger(slot)||slot<1||slot>3)return '陣形槽位不正確';
 if(!Array.isArray(s.savedLayouts))s.savedLayouts=[];
 const snapshot={slot,at:Date.now(),positions:s.buildings.map(b=>({id:b.id,type:b.type,x:b.x,y:b.y}))};
 s.savedLayouts=s.savedLayouts.filter(x=>x.slot!==slot);
 s.savedLayouts.push(snapshot);s.savedLayouts.sort((a,b)=>a.slot-b.slot);
 log(s,'已儲存村莊陣形 '+slot);
 return null;
}
export function applyVillageLayout(s,slot){
 if(s.battle)return '戰鬥中不能更換陣形';
 const snapshot=(s.savedLayouts||[]).find(x=>x.slot===slot);
 if(!snapshot||!Array.isArray(snapshot.positions))return '此槽位尚未儲存陣形';
 if(snapshot.positions.length!==s.buildings.length)return '建築數量已改變，請重新儲存此陣形';
 const byId=new Map(s.buildings.map(b=>[b.id,b])),stage={buildings:[]};
 for(const entry of snapshot.positions){
  const original=byId.get(entry.id);
  if(!original||original.type!==entry.type)return '建築已經變更，無法載入舊陣形';
  if(!fits(stage,original.type,entry.x,entry.y))return '儲存陣形有無效或重疊的位置';
  stage.buildings.push({...original,x:entry.x,y:entry.y});
 }
 for(const b of stage.buildings){const real=byId.get(b.id);real.x=b.x;real.y=b.y;}
 log(s,'已載入村莊陣形 '+slot);
 return null;
}
export function move(s,id,x,y){
 const b=s.buildings.find(b=>b.id===id);if(!b)return '找不到建築';
 if(!fits(s,b.type,x,y,id))return '此處無法放置';b.x=x;b.y=y;return null;
}
export function upgrade(s,id){
 tick(s);const b=s.buildings.find(b=>b.id===id);if(!b)return '找不到建築';
 if(b.finish)return '建築施工中';
 if(b.type==='builderhut')return '工匠小屋不可升級';
 if(b.type==='hearth'&&b.level>=19)return '主堡已達上限';
 if(b.type!=='hearth'&&b.level>=maxLevelFor(b.type,s.core))return '此建築已達當前主堡的等級上限';
 if(b.type==='wall'&&b.level===19&&s.buildings.filter(x=>x.type==='wall'&&x.level>=20).length>=MAX_LEVEL_20_WALLS)return '20 級城牆已達 '+MAX_LEVEL_20_WALLS+' 段上限';
 if(stats(s).busy>=stats(s).builders&&b.type!=='wall')return '所有工匠都在施工中';
 const next=b.level+1,cost=buildCost(b.type,next),currency=currencyOf(b.type),st=stats(s);
 if(cost>st[currency+'Cap'])return '容量不足：先升級'+(currency==='gold'?'金輝庫':'以太晶庫')+'，再進行升級';
 if(s.resources[currency]<cost)return currency==='gold'?'輝金不足':'以太不足';
 s.resources[currency]-=cost;
 if(b.type==='wall'){b.level=next;}else b.finish=Date.now()+buildTime(b.type,next)*1000;
 log(s,BUILDINGS[b.type].name+'開始升級 '+next+' 級');return null;
}
export function finishNow(s,id){
 const b=s.buildings.find(b=>b.id===id);if(!b||!b.finish)return '建築沒有正在施工';
 const gems=Math.max(1,Math.ceil((b.finish-Date.now())/1000/3600));
 if(s.resources.crystal<gems)return '星晶不足';
 s.resources.crystal-=gems;b.finish=Date.now();tick(s);return null;
}
export function troopTrainingRequirement(s,type){
 const d=TROOPS[type];if(!d)return '未知兵種';
 if(s.core<d.unlock)return '需要主堡 '+d.unlock+' 級';
 const level=troopBarracksLevel(type);
 if(!s.buildings.some(b=>b.type==='barracks'&&!b.newBuild&&b.level>=level))return '需要遠征營舍 '+level+' 級';
 return null;
}
export function recruit(s,type,count=1){
 tick(s);
 const requirement=troopTrainingRequirement(s,type);if(requirement)return requirement;
 const d=TROOPS[type];
 const st=stats(s),n=Math.floor(count);if(n<1||n>50)return '招募數量必須介於 1 與 50';
 if(st.armyUsed+n*d.space>st.armyCap)return '軍隊空間不足';
 // Free instant troop training follows the current Home Village rules.
 s.army[type]=(s.army[type]||0)+n;return null;
}
// Instant training needs editable queues: players must be able to change a
// full army without sacrificing troops in a battle.
export function trainSiege(s,type,count=1){
 tick(s);const machine=SIEGES[type];if(!machine)return '未知攻城機器';
 if(s.core<machine.unlock)return '主堡等級不足';
 const workshop=s.buildings.find(b=>b.type==='siegeworkshop'&&!b.finish);
 if(!workshop||workshop.level<machine.workshop)return '需要完成或升級玄鐵機關坊';
 const n=Number(count);if(!Number.isInteger(n)||n<1||n>3)return '一次最多準備三台';
 const total=Object.values(s.sieges||{}).reduce((a,b)=>a+b,0);
 if(total+n>3)return '攻城機器倉庫最多容納三台';
 s.sieges[type]=(s.sieges[type]||0)+n;
 return null;
}
export function dismissSiege(s,type,count=1){
 if(s.battle)return '戰鬥中無法調整攻城機器';
 if(!SIEGES[type])return '未知攻城機器';
 const n=Number(count);if(!Number.isInteger(n)||n<1)return '數量不正確';
 if((s.sieges?.[type]||0)<n)return '攻城機器庫存不足';
 s.sieges[type]-=n;if(!s.sieges[type])delete s.sieges[type];return null;
}
export function deploySiege(s,type,x,y){
 const b=s.battle,d=SIEGES[type];
 if(!b)return '尚未開始遠征';
 if(!d||(b.availableSieges?.[type]||0)<1)return '沒有可部署的攻城機器';
 if(b.siegeUsed)return '單場遠征只能使用一台攻城機器';
 if(x<0||y<0||x>=MAP_SIZE||y>=MAP_SIZE||Math.min(x,y,MAP_SIZE-x,MAP_SIZE-y)>5.5)return '請從地圖外圍部署攻城機器';
 b.units.push({id:b.units.length+1,type,x,y,hp:d.hp,maxHp:d.hp,cd:0,mode:'walk',flying:!!d.flying,siege:true});
 b.availableSieges[type]--;rememberDeployment(b,'siege',type,x,y);
 b.siegeUsed=type;b.started=true;return null;
}
export function dismissTroop(s,type,count=1){
 if(s.battle)return '戰鬥中無法調整預備軍隊';
 if(!TROOPS[type])return '未知兵種';
 const n=Number(count);if(!Number.isInteger(n)||n<1)return '請輸入有效的數量';
 if((s.army[type]||0)<n)return '可移除的兵種不足';
 s.army[type]-=n;
 if(!s.army[type])delete s.army[type];
 return null;
}
export function dismissSpell(s,type,count=1){
 if(s.battle)return '戰鬥中無法調整法術';
 if(!SPELLS[type])return '未知法術';
 const n=Number(count);if(!Number.isInteger(n)||n<1)return '請輸入有效的數量';
 if((s.spells[type]||0)<n)return '可移除的法術不足';
 s.spells[type]-=n;
 if(!s.spells[type])delete s.spells[type];
 return null;
}
export function dismissSquad(s,type,count=1){
 if(s.battle)return '戰鬥中無法調整戰團';
 if(!SQUADS[type])return '未知戰團';
 const n=Number(count);if(!Number.isInteger(n)||n<1)return '請輸入有效的數量';
 if((s.squadArmy[type]||0)<n)return '可移除的戰團不足';
 s.squadArmy[type]-=n;
 if(!s.squadArmy[type])delete s.squadArmy[type];
 return null;
}
export function researchTroop(s,type){
 tick(s);const d=TROOPS[type];if(!d)return '未知兵種';
 if(s.core<d.unlock)return '主堡等級不足';
 if(!s.buildings.some(b=>b.type==='archive'&&!b.finish))return '需要完成符文研習院';
 if(s.researchJob)return '研究院正在研究其他兵種';
 const level=s.research[type]||1;
 if(level>=troopResearchCap(type,s.core))return '此兵種研究等級已達目前上限';
 const requirement=troopTrainingRequirement(s,type);if(requirement)return requirement;
 const laboratory=troopLaboratoryLevel(type,level+1);
 if(!s.buildings.some(b=>b.type==='archive'&&!b.finish&&b.level>=laboratory))return '需要符文研習院 '+laboratory+' 級';
 const currency=troopResearchCurrency(type),cost=currency==='shadow'?Math.round(60*level*level):researchCost(level);
 if(cost>stats(s)[currency+'Cap'])return '研究資源的儲存容量不足，請先升級儲存設施';
 if(s.resources[currency]<cost)return currency==='shadow'?'夜霧不足':'以太不足';
 s.resources[currency]-=cost;s.researchJob={kind:'troop',type,finish:Date.now()+researchTime(level)*1000};return null;
}
const center=b=>({x:b.x+BUILDINGS[b.type].size/2,y:b.y+BUILDINGS[b.type].size/2});
// Every matchmaking request uses one of 8 unique blueprints from TH-1, TH, or TH+1.
export function enemyBase(tier,variant=0){return generateLayout(tier,variant).buildings;}
export function matchRival(s){
 if(s.battle)return {error:'戰鬥正在進行中'};
 const allowed=[];for(let t=Math.max(1,s.core-1);t<=Math.min(19,s.core+1);t++)for(let variant=0;variant<8;variant++)allowed.push({tier:t,variant});
 const pick=allowed[Math.floor(Math.random()*allowed.length)];
 return {...pick,...{name:LAYOUTS[pick.variant].name}};
}
// CPU villagers are snapshots, not actual player accounts. Their loot pools
// follow the same capped storage/collector categories as player villages.
export function allocateRivalLoot(buildings,tier,variant=0){
 const result={gold:0,aether:0,shadow:0};
 const income=[0,800,1000,1300,1600,1900,2200,2500,2900,3500,4200,4700,5100,5400,5600,6300,7000,7857,8154];
 const categories={
  gold:{vault:'goldvault',collector:'goldmine',cap:GOLD_LOOT_CAP[tier],ratio:STORAGE_LOOT_PCT[tier]},
  aether:{vault:'aethervault',collector:'well',cap:GOLD_LOOT_CAP[tier],ratio:STORAGE_LOOT_PCT[tier]},
  shadow:{vault:'shadowvault',collector:'shadowwell',cap:SHADOW_LOOT_CAP[tier],ratio:SHADOW_LOOT_PCT[tier]}
 };
 for(const b of buildings)b.lootDrops={gold:0,aether:0,shadow:0};
 const core=buildings.find(x=>x.type==='hearth');
 for(const [kind,rule] of Object.entries(categories)){
  if(kind==='shadow'&&tier<7)continue;
  const vaults=buildings.filter(x=>x.type===rule.vault),collectors=buildings.filter(x=>x.type===rule.collector);
  const vaultValue=kind==='shadow'?Math.round(2500+vaults.reduce((n,x)=>n+1500*Math.pow(1.6,x.level-1),0)):
    CORE_CAPACITY[tier]+vaults.reduce((n,x)=>n+storageCapacity(Math.min(x.level,20)),0);
  const fill=[.65,.8,.7,.93,.76,.85,.74,.9][variant%8];
  const stored=Math.floor(Math.min(rule.cap,vaultValue*rule.ratio*fill));
  const ground=collectors.reduce((sum,x)=>{
   const hourly=kind==='shadow'?(35+9*x.level):income[Math.min(x.level,18)];
   return sum+Math.min(hourly*4,Math.max(400,2500*x.level));
  },0);
  const exposed=Math.floor(ground*.5);
  result[kind]=stored+exposed;
  // Dynamic target-linked loot: a raider must destroy the actual stash
  // containers to receive their shares.
  const storageTargets=[...vaults];if(core)storageTargets.push(core);
  const storageWeights=storageTargets.map(x=>x.type==='hearth'?.1:vaults.length?.9/vaults.length:0);
  const weightSum=storageWeights.reduce((sum,x)=>sum+x,0)||1;
  let assigned=0;
  storageTargets.forEach((b,i)=>{
   const amount=i===storageTargets.length-1?stored-assigned:Math.floor(stored*storageWeights[i]/weightSum);
   b.lootDrops[kind]+=amount;assigned+=amount;
  });
  if(!storageTargets.length&&collectors.length)collectors[0].lootDrops[kind]+=stored;
  let allocated=0;
  collectors.forEach((b,i)=>{const amount=i===collectors.length-1?exposed-allocated:Math.floor(exposed/collectors.length);b.lootDrops[kind]+=amount;allocated+=amount;});
  if(!collectors.length&&core)core.lootDrops[kind]+=exposed;
 }
 return result;
}
export function beginRaid(s,rival=null){
 if(s.battle)return '戰鬥已經開始';
 tick(s);
 if(!Object.values(s.army).some(x=>x>0)&&!Object.values(s.squadArmy||{}).some(x=>x>0)&&!Object.values(s.sieges||{}).some(x=>x>0))return '先招募軍隊、戰團或攻城機器';
 const match=rival||matchRival(s);
 if(!Number.isInteger(match.tier)||Math.abs(match.tier-s.core)>1||match.tier<1||match.tier>19)return '對手主堡不在配對範圍';
 if(!Number.isInteger(match.variant)||match.variant<0||match.variant>=8)return '對手陣形不存在';
 const layout=generateLayout(match.tier,match.variant),tier=match.tier,enemy=layout.buildings;
 const loot=allocateRivalLoot(enemy,tier,match.variant);
 s.battle={tier,variant:match.variant,layoutName:layout.name,enemy,original:enemy.length,
  units:[],available:copy(s.army),availableSquads:copy(s.squadArmy||{}),availableSieges:copy(s.sieges||{}),siegeUsed:null,availableSpells:copy(s.spells||{}),availableHeroes:Object.keys(s.heroes||{}).filter(k=>!s.heroes[k].finish),spellsUsed:{},heroesUsed:[],squadsUsed:[],activeEffects:[],
  time:0,scout:30,started:false,maxTime:180,loot,shots:[]};
 return null;
}
export function rerollRival(s){
 const previous=s.battle;
 if(!previous)return '尚未配對對手';
 if(previous.started||previous.units.length||previous.heroesUsed?.length||Object.values(previous.spellsUsed||{}).some(Boolean))
  return '已開始進攻，無法更換對手';
 const option=[];
 for(let tier=Math.max(1,s.core-1);tier<=Math.min(19,s.core+1);tier++)
  for(let variant=0;variant<8;variant++)
   if(tier!==previous.tier||variant!==previous.variant)option.push({tier,variant});
 const pick=option[Math.floor(Math.random()*option.length)];
 s.battle=null;
 return beginRaid(s,pick);
}
export function deploy(s,type,x,y){
 const b=s.battle;if(!b)return '尚未開始戰鬥';
 if(!b.available[type]||!TROOPS[type])return '沒有可部署的單位';
 if(x<0||y<0||x>MAP_SIZE||y>MAP_SIZE)return '請選擇地圖範圍';
 const margin=Math.min(x,y,MAP_SIZE-x,MAP_SIZE-y);
 if(margin>5.5)return '只能從地圖外圍部署';
 const level=s.research[type]||1,d=unitStats(type,level);
 b.units.push({id:b.units.length+1,type,x,y,hp:d.hp,maxHp:d.hp,cd:0,mode:'walk',flying:!!d.flying});
 b.started=true;b.available[type]--;rememberDeployment(b,'troop',type,x,y);return null;
}
const deploymentKinds={troop:[TROOPS,deploy],siege:[SIEGES,deploySiege],
 squad:[SQUADS,deploySquad],hero:[HEROES,deployHero]};
function validDeployment(order){
 return Boolean(order&&Object.hasOwn(deploymentKinds,order.kind)&&
  Object.hasOwn(deploymentKinds[order.kind][0],order.type)&&
  Number.isFinite(order.x)&&Number.isFinite(order.y)&&order.x>=0&&order.y>=0&&
  order.x<=MAP_SIZE&&order.y<=MAP_SIZE);
}
function rememberDeployment(battle,kind,type,x,y){
 if(!battle.deployments)battle.deployments=[];
 if(battle.deployments.length<600)battle.deployments.push({kind,type,x,y});
}
export function canReuseArmyPlan(s){
 const b=s.battle;
 return Boolean(b&&s.lastArmyPlan?.length&&!b.deployments?.length&&!b.units.length&&
  !Object.values(b.spellsUsed||{}).some(Boolean));
}
export function reuseArmyPlan(s){
 if(!canReuseArmyPlan(s))return {error:'只有尚未部署的遠征可以沿用上次出兵'};
 let placed=0,skipped=0;
 for(const order of s.lastArmyPlan){
  if(!validDeployment(order)){skipped++;continue;}
  const launch=deploymentKinds[order.kind][1];
  if(launch(s,order.type,order.x,order.y))skipped++;
  else placed++;
 }
 return {placed,skipped};
}
function nearest(items,from,predicate){
 let found=null,best=Infinity;
 for(const b of items)if(!predicate||predicate(b)){
  const dist=distance(b.type?center(b):b,from);
  if(dist<best){best=dist;found=b;}
 }
 return found;
}
function incomingDamage(unit,damage,time){
 return damage/(SIEGES[unit.type]?.armor||1)*(unit.wardUntil>time?.4:1);
}
function targetFor(b,u,d,living){
 if(!living.length)return null;
 if(d.heal){
  // The healer follows the forward army even while it is healthy, instead of
  // remaining abandoned at the deployment edge until somebody is wounded.
  const friends=b.units.filter(v=>v.hp>0&&v.id!==u.id&&!v.pet&&!v.hero&&
   !(TROOPS[v.type]?.heal));
  const possible=friends.length?friends:b.units.filter(v=>v.hp>0&&v.id!==u.id&&!(TROOPS[v.type]?.heal));
  const wounded=possible.filter(v=>v.hp<v.maxHp);
  return wounded.length?wounded.reduce((best,v)=>!best||v.hp/v.maxHp<best.hp/best.maxHp?v:best,null):
   possible.reduce((best,v)=>!best||distance(u,v)<distance(u,best)?v:best,null);
 }
 let target;
 if(d.prefer==='wall')target=nearest(living,u,q=>q.type==='wall');
 if(!target&&d.prefer==='core')target=nearest(living,u,q=>q.type==='hearth');
 if(d.prefer==='resource')target=nearest(living,u,q=>!!BUILDINGS[q.type].storage||!!BUILDINGS[q.type].produces);
 if(!target&&d.prefer==='defense')target=nearest(living,u,q=>!!BUILDINGS[q.type].defense);
 if(!target)target=nearest(living,u,q=>q.type!=='wall')||nearest(living,u);
 return target;
}
// Walls and traps never contribute to battle destruction stars.
export function countedRaidBuildings(battle){
 return battle?.enemy?.filter(x=>x.type!=='wall'&&x.type!=='traps')||[];
}
export function raidDestructionPercent(battle){
 const targets=countedRaidBuildings(battle);
 if(!targets.length)return 0;
 return Math.floor(100*targets.filter(x=>x.hp<=0).length/targets.length);
}
// Guardian altars are a deliberately original, destructible defense buff.
// Destroying a Guardian immediately removes its bonus from nearby towers.
export function defenseAuraMultiplier(battle,defender){
 if(!battle?.enemy||!BUILDINGS[defender?.type]?.defense)return 1;
 const p=center(defender);
 const strength=battle.enemy.filter(x=>x.type==='guardian'&&x.hp>0&&distance(center(x),p)<=7)
  .reduce((n,x)=>n+.10+.012*Math.max(0,x.level-1),0);
 return 1+Math.min(.40,strength);
}
export function tickRaid(s,dt=0.05){
 const b=s.battle;if(!b||b.finished)return null;
 dt=clamp(dt,0,0.25);b.shots=[];
 if(!b.started){b.scout=Math.max(0,(b.scout??30)-dt);if(b.scout<=0)b.started=true;return {scouting:!b.started,time:b.time};}
 b.time+=dt;
 if(b.spellEffects)b.spellEffects=b.spellEffects.filter(effect=>effect.end>b.time);
 const oracle=b.units.find(u=>u.hero&&u.type==='oracle'&&u.hp>0);
 const living=b.enemy.filter(q=>q.hp>0),targetable=living.filter(q=>q.type!=='traps'),walls=new Map();
 for(const w of living)if(w.type==='wall')walls.set(w.x+','+w.y,w);
 for(const u of b.units){if(u.hp<=0)continue;
  const d=u.pet?petStats(u.pet,s.petLevels?.[u.pet]||1):SIEGES[u.type]?SIEGES[u.type]:HEROES[u.type]?heroStats(u.type,(s.heroes[u.type]||{}).level||1):unitStats(u.type,s.research[u.type]||1);
  let target=targetFor(b,u,d,targetable);
  if(!target)continue;
  let pos=BUILDINGS[target.type]?center(target):target;
  let attackRange=d.range+(BUILDINGS[target.type]?.size||0)*.3;
  let dst=distance(u,pos),waypoint=null;
  const shootsOverWalls=d.range>=2;
  if(!d.heal&&!(u.flying??d.flying)&&!d.crossWalls&&!u.siege&&target.type!=='wall'&&(!shootsOverWalls||dst>attackRange+.0001)){
   const wall=blockedWall(walls,u,pos);
   if(wall){
    waypoint=approachDefense(b,walls,u,pos,attackRange,shootsOverWalls);
    if(!waypoint){
     if(BUILDINGS[target.type]?.defense){
      const exposed=nearest(targetable,u,candidate=>{
       if(candidate===target||!BUILDINGS[candidate.type]?.defense)return false;
       const location=center(candidate),range=d.range+BUILDINGS[candidate.type].size*.3;
       return (shootsOverWalls&&distance(u,location)<=range)||!blockedWall(walls,u,location);
      });
      if(exposed)target=exposed;
      else target=wall;
     }else target=wall;
     pos=center(target);dst=distance(u,pos);
     attackRange=d.range+BUILDINGS[target.type].size*.3;
    }
   }
  }
  u.cd=Math.max(0,u.cd-dt);
  if(waypoint||dst>attackRange+.0001){
   const goal=waypoint||pos,remaining=waypoint?distance(u,goal):dst;
   if(remaining>.0001){
    const pace=Math.min(remaining-(waypoint?0:attackRange),d.speed*dt*(u.hasteEnd>b.time?1.6:1));
    u.x+=(goal.x-u.x)/remaining*pace;u.y+=(goal.y-u.y)/remaining*pace;
   }
   u.mode='walk';
  }
  else{u.mode='attack';if(u.cd<=0){
   if(d.heal){target.hp=Math.min(target.maxHp,target.hp+d.heal);}
   else{
    const aura=oracle&&oracle!==u&&distance(u,oracle)<=5.3?1.1:1;
    const hit=d.damage*(u.hasteEnd>b.time?1.6:1)*(u.squadDamage||1)*aura;
    target.hp=Math.max(0,target.hp-hit);
    if(d.splash&&target.type){
     for(const other of living)if(other!==target&&other.hp>0&&distance(center(other),pos)<=d.splash)other.hp=Math.max(0,other.hp-hit*.35);
    }
    if(d.stun&&target.type)target.frozenUntil=b.time+d.stun;
    b.shots.push({a:{x:u.x,y:u.y},b:pos,color:d.color});
   }
   u.cd=d.delay;
  }}
 }
 b.mortarShells=(b.mortarShells||[]).filter(shell=>{
  if(b.time<shell.impact)return true;
  for(const unit of b.units){
   if(unit.hp>0&&!unit.flying&&distance(unit,shell.target)<=shell.radius){
    unit.hp=Math.max(0,unit.hp-incomingDamage(unit,shell.damage,b.time));
   }
  }
  b.mortarFlash={...shell.target,radius:shell.radius,until:b.time+.35};
  return false;
 });
 for(const obj of b.enemy){const def=BUILDINGS[obj.type].defense;if(!def||obj.hp<=0||obj.frozenUntil>b.time)continue;obj.cd=Math.max(0,(obj.cd||0)-dt);
  const p=center(obj),u=b.units.filter(x=>x.hp>0&&distance(x,p)<=def.range&&distance(x,p)>=(def.minRange||0)&&(!def.airOnly||x.flying)&&(!def.groundOnly||!x.flying)&&!(x.stealthEnd>b.time)).sort((a,c)=>distance(a,p)-distance(c,p))[0];
  if(u){obj.aimX=u.x;obj.aimY=u.y;}
  if(u&&obj.cd<=0){
   obj.firedAt=b.time;
   const damage=Math.round(def.damage*Math.pow(1.08,Math.max(0,obj.level-1))*defenseAuraMultiplier(b,obj));
   if(obj.type==='mortar'){
    b.mortarShells.push({origin:p,target:{x:u.x,y:u.y},damage,radius:def.splash,launched:b.time,impact:b.time+.9});
    obj.cd=def.speed;
    continue;
   }
   u.hp=Math.max(0,u.hp-incomingDamage(u,damage,b.time));
   if(def.splash)for(const other of b.units)if(other!==u&&other.hp>0&&distance(other,u)<=def.splash&&Boolean(other.flying)===Boolean(u.flying))other.hp=Math.max(0,other.hp-incomingDamage(other,Math.round(damage*0.5),b.time));
   if(obj.type==='traps'){
    obj.triggered=true;obj.hp=0; // Hidden proximity traps are one-use.
   }else obj.cd=def.speed;
   b.shots.push({a:p,b:{x:u.x,y:u.y},color:'#ffab81'});}
 }
 // Unique siege payloads are released once on vehicle destruction.
 for(const vehicle of [...b.units]){
  if(!vehicle.siege||vehicle.hp>0||vehicle.released)continue;
  vehicle.released=true;
  const d=SIEGES[vehicle.type];if(!d?.spawn)continue;
  const n=vehicle.type==='skybarge'?2:3;
  for(let j=0;j<n;j++){
   const member=unitStats(d.spawn,s.research[d.spawn]||1);
   b.units.push({id:b.units.length+1,type:d.spawn,
    x:clamp(vehicle.x+(j-1)*.22,.1,MAP_SIZE-.1),y:clamp(vehicle.y+(j-1)*.22,.1,MAP_SIZE-.1),
    hp:member.hp,maxHp:member.hp,cd:0,mode:'walk',flying:!!member.flying,payload:true});
  }
 }
 // Dawn spirit's once-per-raid rescue restores its paired Hero on defeat.
 for(const hero of b.units)if(hero.hero&&hero.hp<=0&&!hero.revived){
  const phoenix=b.units.find(u=>u.pet==='dawnphoenix'&&u.petOwnerId===hero.id&&u.hp>0);
  if(phoenix){hero.hp=Math.round(hero.maxHp*.35);hero.revived=true;phoenix.hp=0;b.shots.push({a:{x:hero.x,y:hero.y},b:{x:hero.x,y:hero.y-1},color:'#ffd4a1'});}
 }
 const remaining=countedRaidBuildings(b).filter(x=>x.hp>0).length;
 const percent=raidDestructionPercent(b);
 const available=Object.values(b.available).reduce((n,v)=>n+v,0)
  +Object.values(b.availableSquads||{}).reduce((n,v)=>n+v,0)
  +(b.siegeUsed?0:Object.values(b.availableSieges||{}).reduce((n,x)=>n+x,0))
  +(b.availableHeroes||[]).filter(type=>!b.heroesUsed.includes(type)).length
  +Object.values(b.availableSpells||{}).reduce((n,v)=>n+v,0);
 const alive=b.units.some(u=>u.hp>0);
 if(remaining===0||b.time>=b.maxTime||(!alive&&!available&&b.time>1)){return finishRaid(s);}
 return {percent,time:b.time};
}
// The 2026 home-village reference uses both 2-star and 5-star daily goals.
// Rewards below are ORIGINAL Mistvale currencies and scale with available TH storage.
function localDayKey(now){
 const d=new Date(now),two=n=>String(n).padStart(2,'0');
 return d.getFullYear()+'-'+two(d.getMonth()+1)+'-'+two(d.getDate());
}
export function dailyStarProgress(s,now=Date.now()){
 const key=localDayKey(now);
 if(!s.dailyStarBonus||s.dailyStarBonus.day!==key)
  s.dailyStarBonus={day:key,stars:0,claimed2:false,claimed5:false,lastRewards:[]};
 const bonus=s.dailyStarBonus;
 bonus.stars=Math.max(0,Math.min(5,Number(bonus.stars)||0));
 bonus.claimed2=!!bonus.claimed2;bonus.claimed5=!!bonus.claimed5;
 if(!Array.isArray(bonus.lastRewards))bonus.lastRewards=[];
 return bonus;
}
export function awardDailyStars(s,stars,now=Date.now()){
 const progress=dailyStarProgress(s,now);
 const count=Number(stars);
 if(!Number.isFinite(count)||count<=0)return [];
 progress.stars=Math.min(5,progress.stars+Math.floor(count));
 const rewards=[];
 for(const goal of [2,5]){
  const field=goal===2?'claimed2':'claimed5';
  if(progress.stars<goal||progress[field])continue;
  progress[field]=true;
  const st=stats(s),mult=goal===2?1:1.8;
  const loot={
   gold:Math.min(st.goldCap-s.resources.gold,Math.round(st.goldCap*.075*mult)),
   aether:Math.min(st.aetherCap-s.resources.aether,Math.round(st.aetherCap*.075*mult)),
   shadow:Math.max(0,Math.min(st.shadowCap-s.resources.shadow,Math.round(st.shadowCap*.04*mult))),
   crystal:goal===2?4:9
  };
  for(const kind of ['gold','aether','shadow'])s.resources[kind]+=Math.max(0,loot[kind]);
  s.resources.crystal+=loot.crystal;
  const earned={goal,day:progress.day,loot,at:now};
  progress.lastRewards.push(earned);rewards.push(earned);
  log(s,'每日 '+goal+' 星獎賞：◆'+loot.gold+' ◈'+loot.aether+' ☾'+loot.shadow+' ✦'+loot.crystal);
 }
 return rewards;
}
export function raidStars(battle,percent=raidDestructionPercent(battle)){
 const coreDestroyed=battle.enemy.some(x=>x.type==='hearth'&&x.hp<=0);
 return (coreDestroyed?1:0)+(percent>=50?1:0)+(percent===100?1:0);
}
export function finishRaid(s,retreat=false){
 const b=s.battle;if(!b)return null;
 const percent=raidDestructionPercent(b);
 const stars=raidStars(b,percent);
 const hasLootDrops=b.enemy.some(x=>x.lootDrops);
 const earned={gold:0,aether:0,shadow:0};
 if(hasLootDrops){
  for(const obj of b.enemy)if(obj.hp<=0&&obj.lootDrops)
   for(const type of Object.keys(earned))earned[type]+=Math.floor(obj.lootDrops[type]||0);
 }else for(const kind of Object.keys(earned))earned[kind]=Math.floor((b.loot[kind]||0)*percent/100);
 const st=stats(s);s.resources.gold=Math.min(st.goldCap,s.resources.gold+earned.gold);s.resources.aether=Math.min(st.aetherCap,s.resources.aether+earned.aether);s.resources.shadow=Math.min(st.shadowCap,s.resources.shadow+earned.shadow);
 if(stars>0){s.wins++;s.resources.crystal+=stars*2;}
 const starRewards=awardDailyStars(s,stars);
 const summary={percent,stars,earned,retreat,at:Date.now(),tier:b.tier,variant:b.variant,layoutName:b.layoutName,revengeFor:b.revengeFor||null,starRewards};
 if(b.deployments?.length)s.lastArmyPlan=b.deployments.slice(0,600).filter(validDeployment);
 s.battleHistory.unshift(summary);s.battleHistory=s.battleHistory.slice(0,20);
 log(s,'遠征結束：'+stars+' 星，摧毀 '+percent+'%，獲得輝金 '+earned.gold);
 s.battle=null;s.lastRaid=summary;return summary;
}

export function researchSpell(s,type){
 tick(s);const d=SPELLS[type];if(!d)return '未知法術';
 if(s.core<d.unlock)return '主堡等級不足';
 if(!s.buildings.some(b=>b.type==='archive'&&!b.finish))return '需要符文研習院';
 if(s.researchJob)return '研究院正在研究其他項目';
 const level=s.spellResearch?.[type]||1;if(level>=s.core)return '法術已達當前研究上限';
 const currency=d.unlock>=8?'shadow':'aether';
 const cost=currency==='shadow'?Math.round(60*level*level):researchCost(level);
 if(cost>stats(s)[currency+'Cap'])return '資源儲存容量不足';
 if(s.resources[currency]<cost)return currency==='shadow'?'夜霧不足':'以太不足';
 s.resources[currency]-=cost;s.researchJob={kind:'spell',type,finish:Date.now()+researchTime(level)*1000};
 return null;
}
export function upgradeSquad(s,type){
 tick(s);if(!SQUADS[type])return '未知戰團';
 if(s.core<19)return '戰團技能研究需要主堡十九級';
 const forge=s.buildings.find(b=>b.type==='squadforge'&&!b.finish);
 if(!forge||forge.level<SQUADS[type].unlock-7)return '請先升級戰團營以解鎖該戰團';
 if(s.squadJob)return '戰團營正在研究其他戰團';
 const level=s.squadLevels[type]||1;if(level>=3)return '戰團已達三級';
 const cost=squadCost(level);if(cost>stats(s).aetherCap)return '以太容量不足';
 if(s.resources.aether<cost)return '以太不足';
 s.resources.aether-=cost;s.squadJob={type,finish:Date.now()+squadTime(level)*1000};
 log(s,SQUADS[type].name+'開始研究 '+(level+1)+' 級');return null;
}
export function trainSquad(s,type,count=1){
 tick(s);const squad=SQUADS[type];if(!squad)return '未知戰團';
 if(s.core<squad.unlock)return '此戰團尚未開放';
 if(!s.buildings.some(b=>b.type==='squadforge'&&!b.finish&&b.level>=squad.unlock-7))return '需要完成並升級星誓戰團營';
 const n=Math.floor(count);if(n<1||n>10)return '每次最多招募十隊';
 const stat=stats(s);if(stat.armyUsed+squadHousing(type)*n>stat.armyCap)return '軍隊空間不足';
 s.squadArmy=s.squadArmy||{};s.squadArmy[type]=(s.squadArmy[type]||0)+n;
 return null;
}
export function deploySquad(s,type,x,y){
 const b=s.battle,squad=SQUADS[type];
 if(!b)return '遠征尚未開始';
 if(!squad||s.core<squad.unlock)return '尚未解鎖這種戰團';
 if(!s.buildings.some(q=>q.type==='squadforge'&&!q.finish&&q.level>=squad.unlock-7))return '需要完成並升級星誓戰團營';
 if(!(b.availableSquads?.[type]>0))return '沒有可用的戰團';
 if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>MAP_SIZE||y>MAP_SIZE)return '請選擇地圖範圍';
 if(Math.min(x,y,MAP_SIZE-x,MAP_SIZE-y)>5.5)return '請在地圖外圍部署';
 const first=b.units.length;
 for(let i=0;i<squad.troops.length;i++){
  const unit=squad.troops[i],lvl=s.research[unit]||1,d=unitStats(unit,lvl);
  const xx=clamp(x+(i-1)*.27,.15,MAP_SIZE-.15),yy=clamp(y+(i-1)*.27,.15,MAP_SIZE-.15);
  b.units.push({id:b.units.length+1,type:unit,x:xx,y:yy,hp:d.hp,maxHp:d.hp,cd:0,mode:'walk',flying:!!d.flying});
 }
 b.started=true;b.availableSquads[type]--;rememberDeployment(b,'squad',type,x,y);
 const group=b.units.slice(first),level=s.squadLevels?.[type]||1;
 for(const u of group){
  u.squad=type;u.squadLevel=level;
  if(level>=2){
   if(squad.bonus==='ward'){u.maxHp=Math.round(u.maxHp*(1+.13*level));u.hp=u.maxHp;}
   if(squad.bonus==='strike')u.squadDamage=1+.12*level;
   if(squad.bonus==='haste')u.hasteEnd=b.time+8+level*2;
   if(squad.bonus==='stealth')u.stealthEnd=b.time+5+level;
  }
 }
 b.squadsUsed.push({type,at:b.time,level});
 return null;
}
export function petStats(type,level=1){
 const d=PETS[type];if(!d)return null;
 return {...d,hp:Math.round(d.hp*(1+.15*(level-1))),damage:Math.round(d.damage*(1+.15*(level-1))),
  heal:Math.round((d.heal||0)*(1+.13*(level-1)))};
}
export function unlockPet(s,type){
 tick(s);const d=PETS[type];if(!d)return '未知靈獸';
 const house=s.buildings.find(b=>b.type==='menagerie'&&!b.finish);
 if(s.core<d.unlock||!house||house.level<d.house)return '需升級主堡或靈獸庭院';
 if(s.petLevels?.[type])return '已經獲得這隻靈獸';
 const cost=petCost(d.house);
 if(cost>stats(s).shadowCap)return '夜霧容量不足';
 if(s.resources.shadow<cost)return '夜霧不足';
 s.resources.shadow-=cost;s.petLevels[type]=1;log(s,'召喚靈獸：'+d.name);return null;
}
export function upgradePet(s,type){
 tick(s);const d=PETS[type],lvl=s.petLevels?.[type];if(!d||!lvl)return '尚未解鎖靈獸';
 if(s.petJob)return '已有一隻靈獸正在培育';
 if(lvl>=15)return '靈獸已達最高等級';
 const cost=petCost(lvl+1);
 if(cost>stats(s).shadowCap)return '夜霧容量不足';
 if(s.resources.shadow<cost)return '夜霧不足';
 s.resources.shadow-=cost;s.petJob={type,finish:Date.now()+petTime(lvl+1)*1000};
 log(s,d.name+'培育開始：'+(lvl+1)+' 級');return null;
}
export function assignPet(s,heroType,petType){
 if(!HEROES[heroType]||!s.heroes?.[heroType])return '先解鎖這名英雄';
 if(!s.petAssignments)s.petAssignments={};
 if(!petType){delete s.petAssignments[heroType];return null;}
 if(!PETS[petType]||!s.petLevels?.[petType])return '尚未解鎖該靈獸';
 for(const [hero,pet] of Object.entries(s.petAssignments))if(hero!==heroType&&pet===petType)delete s.petAssignments[hero];
 s.petAssignments[heroType]=petType;return null;
}
export function heroStats(type,level=1){
 const d=HEROES[type];if(!d)return null;
 return {...d,hp:Math.round(d.hp*(1+.12*(level-1))),damage:Math.round(d.damage*(1+.13*(level-1)))};
}
export function heroUnlockRequirement(s,type){
 const d=HEROES[type];if(!d)return '未知英雄';
 if(s.core<d.unlock)return '需要主堡 '+d.unlock+' 級';
 if(!s.buildings.some(b=>b.type==='sanctuary'&&b.level>=d.hall&&!b.newBuild))return '需要遠征英雄殿 '+d.hall+' 級';
 return null;
}
export function unlockHero(s,type){
 tick(s);
 const requirement=heroUnlockRequirement(s,type);if(requirement)return requirement;
 const d=HEROES[type];
 if(s.heroes[type])return '已經解鎖英雄';
 const currency=type==='aurora'?'aether':'shadow',cost=Math.round(500*Math.pow(1.4,d.unlock-5)*.5);
 if(cost>stats(s)[currency+'Cap'])return '英雄解鎖費用超過儲存容量，請先升級倉庫';
 if(s.resources[currency]<cost)return currency==='shadow'?'夜霧不足':'以太不足';
 s.resources[currency]-=cost;s.heroes[type]={level:1};
 log(s,'解鎖英雄：'+d.name);return null;
}
export function upgradeHero(s,type){
 tick(s);const hero=s.heroes[type],d=HEROES[type];if(!d||!hero)return '尚未解鎖英雄';
 if(hero.finish)return '英雄正在升級';
 if(hero.level>=s.core*3)return '需要先升級主堡';
 if(stats(s).busy>=stats(s).builders)return '工匠都在施工中';
 const currency=type==='aurora'?'aether':'shadow',base=(currency==='shadow'?90:650),cost=Math.round(base*Math.pow(1.28,Math.max(1,hero.level))*.5);
 if(cost>stats(s)[currency+'Cap'])return '英雄升級費用超過儲存容量，請先升級倉庫';
 if(s.resources[currency]<cost)return currency==='shadow'?'夜霧不足':'以太不足';
 s.resources[currency]-=cost;hero.finish=Date.now()+Math.max(10,Math.ceil(Math.min(691200,60*Math.pow(1.38,hero.level))*.5))*1000;
 return null;
}
export function trainSpell(s,type,count=1){
 tick(s);const d=SPELLS[type];if(!d)return '未知法術';
 if(s.core<d.unlock)return '主堡等級不足';
 if(!s.buildings.some(x=>x.type==='spellworks'&&!x.finish))return '需要秘術祭壇';
 const n=Math.floor(count);if(n<1||n>10)return '數量不正確';
 const limit=Math.min(11,2+Math.floor(s.core/2)),used=Object.values(s.spells||{}).reduce((a,b)=>a+b*2,0);
 if(used+n*2>limit)return '法術容量不足';
 // Spell preparation is instantaneous in the modern battle system.
 s.spells[type]=(s.spells[type]||0)+n;return null;
}
export function setHeroFlight(s,type,flying){
 if(type!=='zenith'||!s.heroes[type])return '尚未解鎖此英雄';
 if(s.battle)return '請在遠征前切換英雄姿態';
 s.heroes[type].flightMode=Boolean(flying);
 return null;
}
export function deployHero(s,type,x,y){
 const b=s.battle,d=HEROES[type],h=s.heroes[type];
 if(!b)return '未開始戰鬥';if(!d||!h||h.finish||!b.availableHeroes.includes(type)||b.heroesUsed.includes(type))return '無法部署此英雄';
 if(b.heroesUsed.length>=4)return '每場遠征最多部署四名英雄';
 const margin=Math.min(x,y,MAP_SIZE-x,MAP_SIZE-y);if(margin>5.5)return '請在外圍部署英雄';
 const st=heroStats(type,h.level);
 const hero={id:b.units.length+1,type,x,y,hp:st.hp,maxHp:st.hp,cd:0,mode:'walk',hero:true,flying:!!st.flying&&h.flightMode!==false,abilityUsed:false};
 b.units.push(hero);
 const pet=s.petAssignments?.[type],level=s.petLevels?.[pet];
 if(pet&&PETS[pet]&&level){
  const p=petStats(pet,level);
  b.units.push({id:b.units.length+1,type:'pet:'+pet,pet,petOwnerId:hero.id,x:x+.22,y:y+.15,
   hp:p.hp,maxHp:p.hp,cd:0,mode:'walk',flying:!!p.flying});
  if(p.stealth)hero.stealthEnd=b.time+8;
 }
 b.heroesUsed.push(type);b.started=true;rememberDeployment(b,'hero',type,x,y);return null;
}
// Six distinct, once-per-battle original hero skills.
export function heroAbility(s,type){
 const b=s.battle,d=HEROES[type];if(!b||!d)return '戰鬥尚未開始';
 const u=b.units.find(x=>x.type===type&&x.hp>0&&x.hero);
 if(!u)return '英雄尚未部署或已倒下';
 if(u.abilityUsed)return '技能已施放';
 u.abilityUsed=true;
 const level=s.heroes[type]?.level||1;
 const closeEnemies=(r)=>b.enemy.filter(x=>x.hp>0&&distance(u,center(x))<=r);
 const friends=(r)=>b.units.filter(x=>x.hp>0&&distance(u,x)<=r);
 const fire=(obj,damage)=>{obj.hp=Math.max(0,obj.hp-damage);b.shots.push({a:{x:u.x,y:u.y},b:center(obj),color:d.color});};
 switch(type){
  case 'aurora':{
   for(const obj of closeEnemies(3.8))fire(obj,135+level*26);
   u.hp=Math.min(u.maxHp,u.hp+320+level*18);
   break;
  }
  case 'tempest':{
   const targets=closeEnemies(8).filter(x=>BUILDINGS[x.type].defense)
    .sort((x,y)=>distance(u,center(x))-distance(u,center(y))).slice(0,3);
   for(const obj of targets)fire(obj,180+level*35);
   u.hasteEnd=b.time+7;break;
  }
  case 'moonshade':{
   u.stealthEnd=b.time+9;u.hasteEnd=b.time+12;
   for(const obj of closeEnemies(2.5))fire(obj,100+level*20);
   break;
  }
  case 'oracle':{
   for(const v of friends(5.3)){v.hp=Math.min(v.maxHp,v.hp+300+level*24);v.wardUntil=b.time+7;}
   break;
  }
  case 'emberlord':{
   const target=nearest(closeEnemies(7),u,obj=>Boolean(BUILDINGS[obj.type].defense));
   if(target)fire(target,210+level*28);
   for(const v of friends(5.0)){v.hasteEnd=b.time+12;v.hp=Math.min(v.maxHp,v.hp+90+level*12);}
   break;
  }
  case 'zenith':{
   for(const obj of closeEnemies(6.3)){fire(obj,230+level*36);obj.frozenUntil=b.time+4;}
   u.hp=Math.min(u.maxHp,u.hp+220+level*35);
   break;
  }
 }
 return null;
}
export function castSpell(s,type,x,y){
 const b=s.battle,d=SPELLS[type];if(!b)return '戰鬥尚未開始';if(!d||!(b.availableSpells||{})[type])return '法術數量不足';
 if(x<0||y<0||x>=MAP_SIZE||y>=MAP_SIZE)return '請在戰場內施法';
 b.started=true;b.availableSpells[type]--;b.spellsUsed[type]=(b.spellsUsed[type]||0)+1;
 for(const obj of b.enemy)if(obj.hp>0&&distance({x,y},center(obj))<=d.radius){
  if(d.damage)obj.hp=Math.max(0,obj.hp-d.damage*(1+.12*((s.spellResearch?.[type]||1)-1)));
  
  if(d.freeze)obj.frozenUntil=b.time+d.freeze;
 }
 for(const u of b.units)if(u.hp>0&&distance(u,{x,y})<=d.radius){
  if(d.heal)u.hp=Math.min(u.maxHp,u.hp+d.heal*(1+.12*((s.spellResearch?.[type]||1)-1)));
  if(d.boost)u.hasteEnd=b.time+d.duration;
 }
 b.spellEffects=(b.spellEffects||[]).filter(effect=>effect.end>b.time);
 b.spellEffects.push({type,x,y,radius:d.radius,start:b.time,end:b.time+(d.freeze||d.duration||1.2)});
 return null;
}

export function achievementProgress(s,a){
 if(a.metric==='core')return s.core;
 if(a.metric==='buildings')return s.buildings.length;
 if(a.metric==='wins')return s.wins;
 return 0;
}
export function claimAchievement(s,id){
 const a=ACHIEVEMENTS.find(x=>x.id===id);
 if(!a)return '成就不存在';
 if(s.achievements.includes(id))return '成就獎勵已領取';
 if(achievementProgress(s,a)<a.goal)return '尚未完成成就';
 s.achievements.push(id);s.resources.crystal+=a.crystal;
 log(s,'成就「'+a.name+'」：獲得 ✦ '+a.crystal);
 return null;
}

// Optional original PvE defense rehearsal. Simulates computer attackers against
// the player's current real village, without spending their resources or troops.
// The same combat engine used for live offensive raids resolves every shot.
function simulateDefense(s,seed=1,real=false,now=Date.now()){

 if(s.battle)return {error:'正在遠征中，請先結束攻擊'};
 if(!s.buildings.some(b=>b.type==='hearth'))return {error:'缺少主堡，無法演習'};
 const tier=clamp(s.core,1,19),random=(n)=>(((Math.imul(n+seed*601,1103515245)>>>0)%100003)/100003);
 const types=Object.keys(TROOPS).filter(type=>TROOPS[type].unlock<=tier&&!TROOPS[type].heal);
 const sim=createGame();
 sim.core=tier;sim.army={};sim.research={};
 const space=Math.min(320,24+tier*17);let used=0,idx=0;
 while(used<space&&idx<150){
  let type=types[Math.floor(random(idx+7)*types.length)]||'warden';
  if(TROOPS[type].space+used>space)type='warden';
  if(used+TROOPS[type].space>space)break;
  sim.army[type]=(sim.army[type]||0)+1;
  used+=TROOPS[type].space;idx++;
 }
 const enemy=s.buildings.filter(b=>!b.finish&&BUILDINGS[b.type]).map(b=>({
  id:b.id,type:b.type,x:b.x,y:b.y,level:b.level,
  hp:Math.round(BUILDINGS[b.type].hp*(1+.33*(b.level-1)))
 }));
 if(!enemy.length)return {error:'沒有建成的防守建築'};
 sim.battle={tier,variant:0,layoutName:'玩家防禦演習',enemy,original:enemy.length,
  units:[],available:{...sim.army},availableSpells:{},availableHeroes:[],
  heroesUsed:[],spellsUsed:{},activeEffects:[],time:0,scout:0,started:true,
  maxTime:150,loot:{gold:0,aether:0,shadow:0},shots:[]};
 const count=Object.values(sim.army).reduce((a,b)=>a+b,0),army=Object.entries(sim.army).flatMap(([type,n])=>Array.from({length:n},()=>type));
 for(let i=0;i<army.length;i++){
  const angle=(2*Math.PI*i/Math.max(1,army.length))+random(i+23)*.2;
  const edge=i%4;
  const coordinate=3+random(i+97)*(MAP_SIZE-6);
  const x=edge===0?.5:edge===1?MAP_SIZE-.5:coordinate;
  const y=edge===2?.5:edge===3?MAP_SIZE-.5:coordinate;
  const error=deploy(sim,army[i],x,y);
  if(error)return {error:'模擬部署失敗：'+error};
 }
 for(let step=0;step<800&&sim.battle;step++)tickRaid(sim,.2);
 const outcome=sim.lastRaid||(sim.battle?finishRaid(sim,true):null);
 if(!outcome)return {error:'電腦攻擊無法結算'};
 const report={at:Date.now(),tier,units:count,percent:outcome.percent,stars:outcome.stars,standing:enemy.filter(x=>x.hp>0).length,
  total:enemy.length};
 if(!real){
  report.practice=true;
  if(!Array.isArray(s.defenseHistory))s.defenseHistory=[];
  s.defenseHistory.unshift(report);s.defenseHistory=s.defenseHistory.slice(0,12);
  log(s,'防禦演習：擋下 '+(100-report.percent)+'% 攻勢 · 電腦獲得 '+report.stars+' 星（不扣資源）');
  return report;
 }
 const available=availableDefenseLoot(s);
 const destroyed=new Set(enemy.filter(x=>x.hp<=0).map(x=>x.id));
 const coreDestroyed=enemy.some(x=>x.type==='hearth'&&destroyed.has(x.id));
 const lost={gold:0,aether:0,shadow:0};
 const resourceTypes={
  gold:{vault:'goldvault',collector:'goldmine'},
  aether:{vault:'aethervault',collector:'well'},
  shadow:{vault:'shadowvault',collector:'shadowwell'}
 };
 for(const [kind,config] of Object.entries(resourceTypes)){
  const vaults=enemy.filter(x=>x.type===config.vault),collectors=enemy.filter(x=>x.type===config.collector);
  const vaultF=vaults.length?vaults.filter(x=>destroyed.has(x.id)).length/vaults.length:0;
  const collectorF=collectors.length?collectors.filter(x=>destroyed.has(x.id)).length/collectors.length:0;
  const storageF=vaults.length?.90*vaultF+(coreDestroyed?.10:0):coreDestroyed?1:0;
  const raw=Math.round((available.storage[kind]||0)*storageF+
    (available.collectors[kind]||0)*collectorF);
  lost[kind]=Math.min(Math.floor(s.resources[kind]||0),Math.max(0,raw));
  s.resources[kind]=Math.max(0,s.resources[kind]-lost[kind]);
  // Collector inventories are stolen before the protected vault portion.
  s.collectorFloat[kind]=Math.max(0,(s.collectorFloat[kind]||0)-
    Math.min(lost[kind],(available.collectors[kind]||0)*collectorF));
  s.collectorFloat[kind]=Math.min(s.collectorFloat[kind],s.resources[kind]);
  s.lootCart[kind]=(s.lootCart[kind]||0)+Math.floor(lost[kind]*LOOT_CART_FRACTION);
 }
 const totalAvailable=Object.values(available.total).reduce((n,x)=>n+x,0);
 const sumLost=Object.values(lost).reduce((n,x)=>n+x,0);
 const lootFraction=totalAvailable?sumLost/totalAvailable:0;
 const shieldActivated=lootFraction>=.30;
 if(shieldActivated)s.shieldUntil=Math.max(s.shieldUntil||0,now+MAGIC_SHIELD_MS);
 s.nextDefenseAt=Math.max(now+RAID_COOLDOWN_MS,s.shieldUntil||0);
 const attackerTier=clamp(tier+((Math.abs(seed)%3)-1),1,19);
 const attackerVariant=Math.abs(Math.floor(seed/3))%8;
 const attacker={tier:attackerTier,variant:attackerVariant,name:LAYOUTS[attackerVariant].name+'遠征隊'};
 Object.assign(report,{practice:false,at:now,lost,available:available.total,shieldActivated,shieldUntil:s.shieldUntil,lootFraction,attacker,revengeUsed:false});
 if(!Array.isArray(s.realDefenseHistory))s.realDefenseHistory=[];
 s.realDefenseHistory.unshift(report);s.realDefenseHistory=s.realDefenseHistory.slice(0,30);
 log(s,'村莊受襲：損失 ◆'+lost.gold+' ◈'+lost.aether+' ☾'+lost.shadow+(shieldActivated?' · 已啟動護盾':''));
 return report;
}
export function availableDefenseLoot(s){
 const tier=clamp(s.core,1,19),available={storage:{},collectors:{},total:{}};
 for(const type of ['gold','aether','shadow']){
  const current=Math.max(0,s.resources[type]||0),float=clamp(s.collectorFloat?.[type]||0,0,current);
  const percent=type==='shadow'?SHADOW_LOOT_PCT[tier]:STORAGE_LOOT_PCT[tier];
  const cap=type==='shadow'?SHADOW_LOOT_CAP[tier]:GOLD_LOOT_CAP[tier];
  available.storage[type]=Math.floor(Math.min(cap,(current-float)*percent));
  available.collectors[type]=Math.floor(float*.5);
  available.total[type]=available.storage[type]+available.collectors[type];
 }
 return available;
}
export function collectCollectors(s){
 tick(s);
 const transferred={gold:0,aether:0,shadow:0};
 for(const kind of Object.keys(transferred)){
  transferred[kind]=Math.floor(Math.min(s.resources[kind]||0,s.collectorFloat?.[kind]||0));
  s.collectorFloat[kind]=0;
 }
 if(Object.values(transferred).some(Boolean))log(s,'採集器資源已移入庫房保護');
 return transferred;
}
export function claimLootCart(s){
 tick(s);
 const st=stats(s),claimed={gold:0,aether:0,shadow:0};
 for(const type of Object.keys(claimed)){
  const room=Math.max(0,st[type+'Cap']-(s.resources[type]||0));
  claimed[type]=Math.min(Math.floor(room),Math.floor(s.lootCart?.[type]||0));
  s.resources[type]+=claimed[type];
  s.lootCart[type]-=claimed[type];
 }
 if(Object.values(claimed).some(Boolean))log(s,'收取戰利補償車資源');
 return claimed;
}
export function defenseRehearsal(s,seed=1){return simulateDefense(s,seed,false);}
export function resolveDefenseAttack(s,seed=1,now=Date.now()){
 if(now<(s.shieldUntil||0))return {error:'魔法護盾尚在保護村莊'};
 if(now<(s.nextDefenseAt||0))return {error:'目前尚未有新的敵軍來襲'};
 if(s.battle)return {error:'玩家正在遠征，暫不接受防守戰'};
 tick(s,now);
 return simulateDefense(s,seed,true,now);
}
// Only resolve a single encounter per login, after at least one hour offline.
// The game is client-only for now: offline raids are simulated when loaded,
// not claimed to be an authoritative server PvP notification.
// Retaliate against the same CPU village family after a real loot-bearing
// defense, using a separate snapshot. The fake CPU is not harmed on its end.
export function beginRevenge(s,reportAt){
 const report=(s.realDefenseHistory||[]).find(x=>x.at===reportAt);
 if(!report)return '找不到防守紀錄';
 if(!report.shieldActivated)return '本次損失不足以解鎖報復';
 if(report.revengeUsed)return '這場襲擊已經報復過';
 if(!report.attacker)return '這場舊版紀錄沒有可報復的對手';
 if(s.battle)return '請先結束目前的進攻';
 const match=report.attacker;
 if(Math.abs(match.tier-s.core)>1)return '對手已超出目前主堡的配對範圍';
 const err=beginRaid(s,{tier:match.tier,variant:match.variant});
 if(err)return err;
 const b=s.battle; b.revengeFor=report.at;
 for(const kind of ['gold','aether','shadow']){
  const missing=Math.max(0,(report.lost[kind]||0)-b.loot[kind]);
  if(missing>0){
   const core=b.enemy.find(x=>x.type==='hearth');
   if(core){core.lootDrops[kind]=(core.lootDrops[kind]||0)+missing;b.loot[kind]+=missing;}
  }
 }
 report.revengeUsed=true;
 log(s,'報復遠征：'+match.name);
 return null;
}
export function processOfflineDefense(s,now=Date.now()){
 if(s.battle)return null;
 if(now-(s.lastTick||now)<3600000)return null;
 if(now<(s.shieldUntil||0)||now<(s.nextDefenseAt||0))return null;
 return resolveDefenseAttack(s,Math.floor(now/7200000)+s.core*7919,now);
}

export function siegeInventory(s){return Object.entries(s.sieges||{}).filter(([type,n])=>SIEGES[type]&&n>0).map(([type,count])=>({type,count}));}
export function activeArmy(s){return Object.entries(s.army).filter(([k,v])=>TROOPS[k]&&v>0).map(([k,v])=>({type:k,count:v}));}
