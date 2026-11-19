import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';

const commit='d3eb8d9fb4522c0d63f8d213bf2c5e3063699ab9';
const primary='https://supercell.com/en/games/clashofclans/blog/release-notes/the-clash-of-titans-update-is-rolling-out/';
const snapshot='https://raw.githubusercontent.com/ClashKingInc/clashy.py/'+commit+'/coc/static/static_data.json';
const hash='46c99983b795f99a53039dd5b6469aee445e0438fb893e5af12004247644b5a1';
async function fetchSnapshot(){
 const response=await fetch(snapshot);
 if(!response.ok)throw Error('Source HTTP '+response.status);
 return Buffer.from(await response.arrayBuffer());
}
const bytes=process.argv[2]?readFileSync(process.argv[2]):await fetchSnapshot();
if(createHash('sha256').update(bytes).digest('hex')!==hash)throw Error('Source snapshot hash mismatch');
const raw=JSON.parse(bytes);
const tiers=Array.from({length:19},(_,i)=>i+1);
const home=items=>items.filter(item=>item.village==='home');
const buildings=home(raw.buildings),traps=home(raw.traps);
const byName=new Map(buildings.map(item=>[item.name,item]));
const townhall=byName.get('Town Hall');
if(townhall.levels.length!==19)throw Error('Expected the TH19 release');

const buildingMap={
 hearth:'Town Hall',goldmine:'Gold Mine',well:'Elixir Collector',
 goldvault:'Gold Storage',aethervault:'Elixir Storage',
 barracks:'Barracks',camp:'Army Camp',archive:'Laboratory',
 cannon:'Cannon',sentry:'Archer Tower',mortar:'Mortar',ember:'Wizard Tower',
 skyward:'Air Defense',shadowwell:'Dark Elixir Drill',shadowvault:'Dark Elixir Storage',
 spellworks:'Spell Factory',sanctuary:'Hero Hall',menagerie:'Pet House',
 squadforge:'Squad Barracks',siegeworkshop:'Workshop',wall:'Wall',traps:'Bomb'
};
const troopMap={
 warden:'Barbarian',archer:'Archer',titan:'Giant',breaker:'Wall Breaker',
 mystic:'Wizard',healer:'Healer',gryphon:'Dragon',comet:'Dragon Rider'
};
const additions=townhall.levels.map(level=>level.unlocks||[]);
const unlockAt=(name,level)=>{
 const row=byName.get(name)?.levels.find(row=>row.level===level);
 return row?.required_townhall??19;
};

function readStructure(item){
 const structure=item.name==='Town Hall';
 const quantities=tiers.map(th=>structure?1:additions.slice(0,th).flat().filter(x=>x._id===item._id)
  .reduce((count,x)=>count+x.quantity,0));
 const firstCount=quantities.findIndex(n=>n>0)+1;
 if(!firstCount)throw Error('Missing quantity for '+item.name);
 const levels=item.levels.map(l=>({
  level:l.level,
  requiredTH:structure?l.level:Math.max(firstCount,l.required_townhall??firstCount),
  cost:l.build_cost,seconds:l.build_time,
  ...(l.merge_requirement?{merge:l.merge_requirement.map(({name,level,geared_up})=>({name,level,gearedUp:geared_up}))}:{})
 }));
 return {name:item.name,category:item.type||'Trap',buildResource:item.upgrade_resource,
  unlockTH:levels[0].requiredTH,quantities,levels,caps:tiers.map(th=>
   levels.filter(l=>l.requiredTH<=th).at(-1)?.level||0)};
}

const structures=buildings.map(readStructure),trapped=traps.map(readStructure);
const seasonalSpells=new Set(["Santa's Surprise","Bag of Frostmites"]);
const units=home(raw.troops);
const ordinary=units.filter(x=>['Barracks','Dark Barracks'].includes(x.production_building)&&
 x.production_building_level>0&&!x.super_troop);

function readUnit(item,category){
 const first=item.levels[0];
 let unlockTH=Math.max(unlockAt(item.production_building,item.production_building_level),first.required_townhall??1);
 if(category==='Hero'&&item.name==='Barbarian King')unlockTH=4;
 if(category==='Squad')unlockTH=7+item.production_building_level;
 // Some TH19 client fields describe starter research rather than the shop unlock.
 const levels=item.levels.map(l=>({
  level:l.level,requiredTH:Math.max(unlockTH,l.required_townhall??unlockTH,
   l.required_lab_level?unlockAt('Laboratory',l.required_lab_level):1,
   l.required_hero_tavern_level?unlockAt('Hero Hall',l.required_hero_tavern_level):1,
   l.required_pet_house_level?unlockAt('Pet House',l.required_pet_house_level):1,
   category==='Squad'&&l.level>1?19:1),
  ...(l.required_lab_level?{laboratory:l.required_lab_level}:{}),
  ...(l.required_hero_tavern_level?{heroHall:l.required_hero_tavern_level}:{}),
  ...(l.required_pet_house_level?{petHouse:l.required_pet_house_level}:{}),
  ...(l.upgrade_cost!==undefined?{rawResearchCost:l.upgrade_cost}:{}),
  ...(l.upgrade_time!==undefined?{rawResearchSeconds:l.upgrade_time}:{})
 }));
 return {name:item.name,category,unlockTH,production:item.production_building,
  productionLevel:item.production_building_level,upgradeResource:item.upgrade_resource,
  housing:item.housing_space,levels,caps:tiers.map(th=>levels.filter(l=>l.requiredTH<=th).at(-1)?.level||0)};
}

const troops=ordinary.map(x=>readUnit(x,'Troop'));
const spells=raw.spells.filter(x=>!seasonalSpells.has(x.name)).map(x=>readUnit(x,'Spell'));
const sieges=units.filter(x=>x.production_building==='Workshop').map(x=>readUnit(x,'Siege'));
const heroes=home(raw.heroes).map(x=>readUnit(x,'Hero'));
const pets=raw.pets.map(x=>readUnit(x,'Pet'));
const squads=units.filter(x=>x.production_building==='Squad Barracks').map(x=>readUnit(x,'Squad'));
const supers=units.filter(x=>x.super_troop).map(x=>{
 const {original_id,original_min_level}=x.super_troop;
 const base=ordinary.find(unit=>unit._id===original_id);
 if(!base)throw Error('Missing base troop for '+x.name);
 const baseData=troops.find(unit=>unit.name===base.name);
 const unlockTH=Math.max(11,baseData.levels.find(row=>row.level===original_min_level).requiredTH);
 const levels=x.levels.map(l=>({level:l.level,
  requiredTH:Math.max(unlockTH,l.required_townhall??unlockTH),laboratory:l.required_lab_level}));
 return {name:x.name,unlockTH,baseTroop:base.name,baseMinimum:original_min_level,levels,
  caps:tiers.map(th=>levels.filter(l=>l.requiredTH<=th).at(-1)?.level||0)};
});

const get=(group,name)=>{
 const found=group.find(x=>x.name===name);
 if(!found)throw Error('Missing source data for '+name);
 return found;
};
const checks=[
 [structures,'Town Hall',19,19],[structures,'Clan Castle',19,15],
 [structures,'Laboratory',19,17],[structures,'Hero Hall',19,13],
 [structures,'Air Defense',19,17],[structures,'X-Bow',19,14],
 [structures,'Firecracker Tower',19,2],[structures,'Spiky Tower',19,2],
 [structures,'Gold Mine',18,18],[structures,'Dark Elixir Drill',18,12],
 [trapped,'Spring Trap',19,14],[troops,'Archer',19,15],[troops,'Wizard',19,15],
 [spells,'Heroic Spell',17,2],[spells,'Heroic Spell',19,4],
 [pets,'Angry Jelly',18,15],[heroes,'Dragon Duke',19,30],
 [squads,'Barch Squad',8,1],[squads,'Baby Dragon Squad',19,3]
];
for(const [group,name,th,cap] of checks){
 const actual=get(group,name).caps[th-1];
 if(actual!==cap)throw Error(name+' TH'+th+' source cap '+actual+' did not match '+cap);
}
const exactStructures=Object.fromEntries(Object.entries(buildingMap).map(([key,name])=>{
 const row=get([...structures,...trapped],name);
 // TH7 unlock for the original Hero Hall is an explicit Mistvale decision.
 const unlock=key==='sanctuary'?7:row.unlockTH;
 const liveTier=(value,th)=>th<unlock?0:value;
 return [key,{unlock,resource:row.buildResource,caps:[0,...row.caps.map((v,i)=>liveTier(v,i+1))],
  counts:[0,...row.quantities.map((v,i)=>liveTier(v,i+1))],
  costs:[0,...row.levels.map(l=>l.cost)],times:[0,...row.levels.map(l=>l.seconds)]}];
}));
const exactTroops=Object.fromEntries(Object.entries(troopMap).map(([key,name])=>{
 const row=get(troops,name);
 return [key,{unlock:row.unlockTH,barracks:row.productionLevel,
  caps:[0,...row.caps],laboratory:[0,...row.levels.map(l=>l.laboratory||0)]}];
}));

const reference={
 source:{version:'26.11.1',commit,snapshot,sha256:hash,primary},
 tiers,structures,traps:trapped,troops,spells,sieges,heroes,pets,squads,supers,
 notes:{
  count:'Cumulative acquisition entitlement before optional merges. Clan Castle is present at TH1 as ruins and repair unlocks at TH3.',
  eagle:'Original Eagle Artillery is consumed in the TH17 Town Hall merge.',
  wall20:'Supercell confirms a maximum of 150 level-20 walls at TH19.',
  research:'Cost and time fields reproduce raw source row values. Row attachment is not used as a verified destination-level pricing rule.',
  builderBase:'Builder Base and Clan Capital excluded. B.O.B’s Hut remains listed as a Home Village slot with an external Builder Base acquisition prerequisite.',
  heroes:'Supercell confirms first hero can be used at TH4; Mistvale currently uses the requested TH7 unlock.',
  missingFields:'Per-level storage capacity, wall promotion quotas below TH19, temporary content and post-snapshot equipment need independent sources.'
 },
 runtime:{structures:buildingMap,troops:troopMap}
};

const write=(name,content)=>writeFileSync(new URL(name,import.meta.url),content);
write('home-village.json',JSON.stringify(reference,null,2)+'\n');
const heads=tiers.map(t=>'TH'+t);
const line=cells=>'| '+cells.join(' | ')+' |';
const table=(rows,counts=false)=>[
 line([counts?'建築或陷阱（首次可使用）':'項目（首次可使用）',...heads]),
 line(Array(20).fill('---')),
 ...rows.map(row=>line([row.name+'（TH'+row.unlockTH+'）',...row.caps.map((cap,i)=>{
  if(!counts)return cap||'—';
  const qty=row.quantities[i];
  return qty?(cap?qty+' / '+cap:'遺跡'):'—';
 })]))
].join('\n');
write('TH1-TH19.md',[
 '# Home Village TH1–TH19 對照表',
 '',
 '版本基準為 2026 年 11 月 TH19 更新。資料來自固定版本的 [ClashKing 26.11.1 快照]('+snapshot+')，新版關鍵門檻與新增項目對照 [Supercell 11 月公告]('+primary+')。逐級原始資料與來源雜湊見 [home-village.json](./home-village.json)。各表是原作參考，不代表霧嶺已實作全部內容。',
 '',
 '建築格中的兩數是「累計可取得數量 / 最高等級」。這是合併前的取得額度。合併會消耗來源建築，雙方不可同時取各自最大值。TH17 主堡合併天鷹火砲；TH19 最高 150 段牆可以升到 20 級。部落城堡 TH1 為遺跡，TH3 才能修復。B.O.B 小屋需另外達成建築大師基地條件。',
 '',
 '## 建築與防禦','',table(structures,true),'',
 '## 陷阱','',table(trapped,true),'',
 ...Object.entries({'常規兵種':troops,'超級兵種':supers,'法術':spells,'攻城機器':sieges,'英雄':heroes,'戰寵':pets,'戰團':squads}).flatMap(([title,rows])=>['## '+title,'',table(rows),'']),
 '超級兵種欄記錄可自行啟用的最低主堡條件，另須達到 JSON 中的原始兵種等級。TH9 起接收部落捐贈另有規則。',[
  '[Supercell 超級兵種說明](https://support.supercell.com/clash-of-clans/en/articles/what-are-super-troops-3.html)'
 ].join(''),'',
 '## 霧嶺已接入的對應',
 '',
 ...Object.entries(buildingMap).map(([key,name])=>'- `'+key+'` 對應 '+name+' 的數量、等級與建築成本時間。'),
 ...Object.entries(troopMap).map(([key,name])=>'- `'+key+'` 對應 '+name+' 的解鎖、營舍條件及研究等級。'),
 '',
 '英雄殿在霧嶺採指定 TH7 解鎖。Supercell 目前原作 TH4 即可使用首位英雄，TH7 才能升級或配裝。霧嶺已限制 TH19 最多 150 段 20 級城牆。合併防禦、守護者與其他尚未映射的內容另行驗收。',
 ''
].join('\n'));
const phases=['# 每級主堡新增項目與上限變動','',
 '進階合併、特殊取得條件和來源版本詳見 [完整對照表](./TH1-TH19.md)。',''];
for(const th of tiers){
 const idx=th-1;
 const items=[...structures,...trapped];
 const unitsByGroup=[troops,supers,spells,sieges,heroes,pets,squads].flat();
 const unlocked=items.filter(x=>x.unlockTH===th).map(x=>x.name);
 const quantities=items.filter(x=>x.quantities[idx]>(x.quantities[idx-1]||0))
  .map(x=>x.name+' +'+(x.quantities[idx]-(x.quantities[idx-1]||0)));
 const names=arr=>arr.length?arr.join('、'):'無';
 const increased=arr=>arr.filter(x=>x.unlockTH<th&&x.caps[idx]>(x.caps[idx-1]||0))
  .map(x=>x.name+' '+x.caps[idx]);
 phases.push('## TH'+th,'',
  '- 可使用建築與陷阱：'+names(unlocked),
  '- 新取得額度：'+names(quantities),
  '- 兵種、法術、英雄、戰寵等解鎖：'+names(unitsByGroup.filter(x=>x.unlockTH===th).map(x=>x.name)),
  '- 建築與陷阱上限提升：'+names(increased(items)),
  '- 兵種等作戰單位上限提升：'+names(increased(unitsByGroup)),'');
}
write('BY-TOWN-HALL.md',phases.join('\n'));
write('../../dist/village/progression-reference.mjs',
 '// Generated by design/mistvale-progression/generate-reference.mjs from ClashKing 26.11.1.\n'+
 'export const BUILDING_PROGRESSION='+JSON.stringify(exactStructures)+';\n'+
 'export const TROOP_PROGRESSION='+JSON.stringify(exactTroops)+';\n');
console.log(JSON.stringify({structures:structures.length,traps:trapped.length,troops:troops.length,
 spells:spells.length,sieges:sieges.length,heroes:heroes.length,pets:pets.length,squads:squads.length,
 superTroops:supers.length,checks:checks.length}));
