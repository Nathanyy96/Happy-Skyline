import {BUILDINGS,TROOPS,SPELLS,HEROES,SIEGES,PETS,petCost,SQUADS,squadCost,squadHousing,ACHIEVEMENTS,FMT,RESOURCE_GLYPH,currencyOf,maxLevelFor,buildingLimit,buildCost,buildTime,unitStats,researchCost,troopResearchCap,troopLaboratoryLevel,troopResearchCurrency} from './data.mjs';
import {createGame,normalize,tick,stats,fits,build,move,upgrade,finishNow,recruit,troopTrainingRequirement,researchTroop,researchSpell,beginRaid,deploy,tickRaid,finishRaid,canReuseArmyPlan,reuseArmyPlan,trainSpell,castSpell,unlockHero,heroUnlockRequirement,upgradeHero,setHeroFlight,deployHero,heroAbility,heroStats,matchRival,rerollRival,claimAchievement,achievementProgress,defenseRehearsal,deploySquad,trainSquad,upgradeSquad,unlockPet,upgradePet,assignPet,availableDefenseLoot,collectCollectors,claimLootCart,processOfflineDefense,beginRevenge,raidDestructionPercent,raidStars,dismissTroop,dismissSpell,dismissSquad,trainSiege,dismissSiege,deploySiege,dailyStarProgress,saveVillageLayout,applyVillageLayout} from './engine.mjs';
import {createRenderer} from './view.mjs';
import {paintVillageBuilding,paintUnit,paintPotion,artReady} from './art.mjs';
import {hasDefenseModel} from './defense-models.mjs';
import {defensePose,paintDefenseModel} from './defense-renderer.mjs';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','"':'&quot;',"'":'&#39;'}[c]));
const KEY='mistvale.keep.v1';let state,tab='build',selected=null,placing=null,moving=null,selectedTroop='warden',toastTimer=0,lastClock=performance.now(),lastUI=0,lastSave=0;
try{state=normalize(JSON.parse(localStorage.getItem(KEY)));}catch{state=createGame();}
const offlineDefense=processOfflineDefense(state,Date.now());
tick(state);
function save(){try{localStorage.setItem(KEY,JSON.stringify(state));$('#status').textContent='已儲存於這台裝置 · '+new Date().toLocaleTimeString('zh-TW');}catch(e){$('#status').textContent='儲存失敗：瀏覽器空間可能不足';}}
const renderer=createRenderer($('#world'),tap,dragBuilding);
let artworkLoaded=false;
artReady.then(()=>{artworkLoaded=true;update(true);});
const portraits=new Map();
function portrait(kind,type,level=1){
 if(!artworkLoaded)return '<div class="ico"></div>';
 const key=kind+':'+type+':'+level;
 if(!portraits.has(key)){
  const canvas=document.createElement('canvas');canvas.width=84;canvas.height=84;
  const ctx=canvas.getContext('2d');
  if(kind==='building'&&hasDefenseModel(type))paintDefenseModel(ctx,type,level,42,66,.62,defensePose(type,-.45,0,null,0));
  else if(kind==='building')paintVillageBuilding(ctx,type,42,67,.72,level);
  else if(kind==='spell')paintPotion(ctx,type,42,69,1.48);
  else paintUnit(ctx,kind==='pet'?'pet:'+type:type,42,64,1.05,0);
  portraits.set(key,canvas.toDataURL());
 }
 return '<div class="ico"><img width="40" height="40" alt="" src="'+portraits.get(key)+'"></div>';
}
function inform(text){const el=$('#toast');el.textContent=text;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,3000);}
const when=n=>n<=0?'即將完成':n<60?Math.ceil(n)+' 秒':Math.floor(n/60)+' 分 '+Math.ceil(n%60)+' 秒';
function doAction(fn){const error=fn();if(error)inform(error);else{save();update(true);}return !error;}
function toggleRaid(){
 if(state.battle){inform('正在遠征，可以在上方選擇撤退');return;}
 if(!doAction(()=>beginRaid(state)))return;
 selected=null;placing=null;moving=null;tab='army';selectedTroop=Object.keys(state.battle.available).find(k=>state.battle.available[k]>0)||'warden';update(true);inform('遠征開始！請選擇兵種，點擊地圖外圍部署。');
}
function dragBuilding(id,pos){
 if(state.battle||selected!==id)return;
 if(doAction(()=>move(state,id,pos.x,pos.y)))inform('已移動建築');
}
function tap(pos){
 if(state.battle){const x=pos.x+.5,y=pos.y+.5;
 const err=selectedTroop.startsWith('siege:')?deploySiege(state,selectedTroop.slice(6),x,y):selectedTroop.startsWith('squad:')?deploySquad(state,selectedTroop.slice(6),x,y):selectedTroop.startsWith('spell:')?castSpell(state,selectedTroop.slice(6),x,y):selectedTroop.startsWith('hero:')?deployHero(state,selectedTroop.slice(5),x,y):deploy(state,selectedTroop,x,y);
 if(err)inform(err);else save();update(true);return;}
 if(moving){if(doAction(()=>move(state,moving,pos.x,pos.y))){selected=moving;moving=null;placing=null;inform('已移動建築');}return;}
 if(placing){if(doAction(()=>build(state,placing,pos.x,pos.y))){const remain=buildingLimit(placing,state.core)-state.buildings.filter(b=>b.type===placing).length;
  if(!remain){placing=null;inform('此類建築已達數量上限');}else inform('已安排施工，仍可繼續放置');update(true);}return;}
 const hit=state.buildings.slice().reverse().find(b=>{const size=BUILDINGS[b.type].size;return pos.x>=b.x&&pos.y>=b.y&&pos.x<b.x+size&&pos.y<b.y+size;});
 selected=hit?.id||null;closeManagement();update(true);
}
function selectTab(name){
 if(state.battle)return;
 tab=name;$('#management').hidden=false;$('#panel').scrollTop=0;update(true);
}
function closeManagement(){
 $('#management').hidden=true;
 $('#raid-toggle').setAttribute('aria-expanded','false');
 $('#build-toggle').setAttribute('aria-expanded','false');
}
function setPlacement(type){if(state.battle)return;placing=placing===type?null:type;moving=null;selected=null;closeManagement();inform(placing?'在地圖上點擊空地放置：'+BUILDINGS[type].name:'已退出放置模式');update(true);}
function deploymentPanel(raid){
 const cards=[];
 const card=(kind,key,name,count,action=kind,disabled=!count)=>{
  const active=selectedTroop===(kind==='troop'?key:kind+':'+key);
  cards.push('<button class="deployment-card'+(active?' active':'')+'" data-'+action+'="'+key+'" aria-pressed="'+active+'" '+(disabled?'disabled':'')+'>'+
   portrait(kind==='spell'?'spell':'unit',key)+'<span>'+name+'</span><b>'+ (action==='hero-ability'?'技能':'×'+count)+'</b></button>');
 };
 for(const [key,d] of Object.entries(TROOPS))if(state.army[key])card('troop',key,d.name,raid.available[key]||0);
 for(const [key,d] of Object.entries(HEROES)){
  const h=state.heroes?.[key],used=raid.heroesUsed?.includes(key);
  if(h&&!h.finish)card('hero',key,d.name,1,used?'hero-ability':'hero',!used&&raid.heroesUsed?.length>=4);
 }
 for(const [key,d] of Object.entries(SPELLS))if(state.spells?.[key])card('spell',key,d.name,raid.availableSpells?.[key]||0);
 for(const [key,d] of Object.entries(SIEGES))if(state.sieges?.[key])card('siege',key,d.name,raid.availableSieges?.[key]||0,'siege',raid.siegeUsed||!raid.availableSieges?.[key]);
 for(const [key,d] of Object.entries(SQUADS))if(state.squadArmy?.[key])card('squad',key,d.name,raid.availableSquads?.[key]||0);
 return (canReuseArmyPlan(state)?'<button class="button primary" data-repeat-army>沿用上次出兵</button>':'')+
  '<div class="deployment-cards">'+(cards.join('')||'<p>目前沒有可部署的部隊</p>')+'</div>';
}
function progress(b){if(!b.finish)return '';const total=buildTime(b.type,b.level+(b.level===1?0:1))*1000;const remaining=b.finish-Date.now();return '<small>⚒ '+when(remaining/1000)+'完成</small><div class="progress"><span style="width:'+Math.max(3,Math.min(100,(1-remaining/Math.max(total,1000))*100))+'%"></span></div>';}
function buildPanel(){
 const st=stats(state);
 const types=Object.entries(BUILDINGS);
 let html='<div class="notice">選擇建築後點擊地圖上的空地。可隨時檢視、搬移、升級，城牆可立即建造。</div>';
 html+='<div class="subheading" style="margin-top:14px"><b>我的村莊陣形</b><small>3 組可儲存／切換</small></div>';
 for(let slot=1;slot<=3;slot++){
  const saved=state.savedLayouts?.find(x=>x.slot===slot);
  html+='<div class="detail-row"><span>陣形 '+slot+(saved?' · '+new Date(saved.at).toLocaleDateString('zh-TW'):' · 空白')+'</span><span class="quantity"><button class="minorbutton" data-save-layout="'+slot+'">儲存</button> <button class="minorbutton" data-load-layout="'+slot+'" '+(!saved?'disabled':'')+'>套用</button></span></div>';
 }
 html+='<hr>';
 for(const group of ['核心','資源','軍事','防禦']){
  const list=types.filter(([k,d])=>d.category===group);html+='<div class="subheading"><b>'+group+'</b><small>'+list.length+' 種設施</small></div>';
  for(const [key,d] of list){
   const owned=state.buildings.filter(b=>b.type===key).length,limit=buildingLimit(key,state.core),unlocked=state.core>=d.unlock,full=owned>=limit,priceCurrency=RESOURCE_GLYPH[currencyOf(key)];
   html+='<article class="item">'+portrait('building',key)+'<main><strong>'+d.name+'</strong><small>'+d.desc+'</small><div class="meta">'+(unlocked?FMT(buildCost(key,key==='builderhut'?Math.max(1,owned-1):1))+' '+priceCurrency+' · '+owned+'/'+limit:'主堡 '+d.unlock+' 級解鎖')+'</div></main><button data-build="'+key+'" class="'+(placing===key?'active':'')+'" '+(!unlocked||full?'disabled':'')+'>'+(placing===key?'取消':full?'已滿':unlocked?'放置':'未解鎖')+'</button></article>';
  }
 }
 return html;
}
function armyPanel(){
 const st=stats(state);
 let html='<button class="button primary army-launch" data-start-raid>搜尋對手</button><div class="notice">招募即時且免費。每場遠征結束後會保留目前的軍隊編成。</div>';
 html+='<div class="detail-row"><b>軍隊容量</b><b>'+st.armyUsed+' / '+st.armyCap+'</b></div>';
 for(const [key,d] of Object.entries(TROOPS)){
  const lock=troopTrainingRequirement(state,key),unlocked=!lock,n=(state.army[key]||0),lvl=state.research[key]||1;
  html+='<article class="item">'+portrait('unit',key)+'<main><strong>'+d.name+' <small style="display:inline">Lv.'+lvl+'</small></strong><small>'+d.desc+'</small><div class="meta">'+(unlocked?('免費招募 · 容量 '+d.space+' · 現有 '+n):lock)+'</div></main>';
  html+='<div class="quantity"><button aria-label="移除 '+d.name+'" data-dismiss-troop="'+key+'" '+(!n?'disabled':'')+'>－</button><b>'+n+'</b><button data-recruit="'+key+'" '+(!unlocked?'disabled':'')+'>＋</button></div>';
  html+='</article>';
 }

 html+='<hr><div class="subheading"><b>遠征法術</b><small>法術空間 '+Object.values(state.spells||{}).reduce((n,v)=>n+v*2,0)+' / '+Math.min(11,2+Math.floor(state.core/2))+'</small></div>';
 for(const [key,d] of Object.entries(SPELLS)){
  const unlocked=state.core>=d.unlock,n=(state.spells?.[key]||0);
  html+='<article class="item">'+portrait('spell',key)+'<main><strong>'+d.name+'</strong><small>'+d.desc+'</small><div class="meta">'+(unlocked?'已準備 '+n+' 個':'主堡 '+d.unlock+' 級解鎖')+'</div></main>';
  html+='<div class="quantity"><button aria-label="移除 '+d.name+'" data-dismiss-spell="'+key+'" '+(!n?'disabled':'')+'>－</button><b>'+n+'</b><button data-train-spell="'+key+'" '+(!unlocked?'disabled':'')+'>＋</button></div>';
  html+='</article>';
 }
 html+='<hr><div class="subheading"><b>遠征英雄</b><small>六名原創角色</small></div>';
 for(const [key,d] of Object.entries(HEROES)){
  const h=state.heroes?.[key],unlocked=!heroUnlockRequirement(state,key);
  html+='<article class="item">'+portrait('unit',key)+'<main><strong>'+d.name+'</strong><small>'+d.desc+'</small><div class="meta">'+(h?'Lv.'+h.level+(h.finish?' · 升級 '+when((h.finish-Date.now())/1000):'')+(state.petAssignments?.[key]?' · 靈獸 '+PETS[state.petAssignments[key]].name:''):'主堡 '+d.unlock+' 級 / 英雄殿 '+d.hall+' 級解鎖')+'</div></main>';
  html+=h?'<button data-upgrade-hero="'+key+'" '+(h.finish?'disabled':'')+'>升級</button>':'<button data-unlock-hero="'+key+'" '+(!unlocked?'disabled':'')+'>解鎖</button>';
  if(h&&key==='zenith')html+='<button class="ghost" data-hero-flight="'+(h.flightMode===false?'air':'ground')+'">'+(h.flightMode===false?'切換為飛行':'切換為地面')+'</button>';
  html+='</article>';
 }


 if(state.core>=14){
  const house=state.buildings.find(b=>b.type==='menagerie'&&!b.finish),petJob=state.petJob;
  const owners=Object.entries(HEROES).filter(([key])=>state.heroes?.[key]);
  html+='<hr><div class="subheading"><b>靈獸庭院 · TH14+</b><small>十二種原創英雄夥伴</small></div>';
  if(!house)html+='<div class="notice">請先建成靈獸庭院。升級庭院後可解鎖更多寵物。</div>';
  if(petJob)html+='<div class="notice">靈獸培育中：'+PETS[petJob.type].name+' · '+when((petJob.finish-Date.now())/1000)+'</div>';
  for(const [key,p] of Object.entries(PETS)){
   const level=state.petLevels?.[key]||0,available=!!house&&house.level>=p.house&&state.core>=p.unlock;
   const selectedOwner=Object.keys(state.petAssignments||{}).find(h=>state.petAssignments[h]===key)||'';
   html+='<article class="item">'+portrait('pet',key)+'<main><strong>'+p.name+(level?' Lv.'+level:'')+'</strong><small>'+p.desc+'</small><div class="meta">'+(available?level?'已擁有 · 指派給英雄':'召喚 ☾ '+FMT(petCost(p.house)):'主堡 '+p.unlock+' 級 · 庭院 '+p.house+' 級解鎖')+'</div>';
   if(level){
    html+='<div class="pet-actions"><select aria-label="指派 '+p.name+' 給英雄" data-pet-owner="'+key+'"><option value="">不指派</option>'+
     owners.map(([k,h])=>'<option value="'+k+'" '+(selectedOwner===k?'selected':'')+'>'+h.name+'</option>').join('')+
     '</select><button data-pet-assign="'+key+'" '+(owners.length?'':'disabled')+'>指派</button>'+
     '<button data-pet-upgrade="'+key+'" '+(petJob||level>=15?'disabled':'')+'>升級</button></div>';
   }
   html+='</main>';
   if(!level)html+='<button data-pet-unlock="'+key+'" '+(!available?'disabled':'')+'>召喚</button>';
   html+='</article>';
  }
 }
 if(state.core>=8){
  const forge=state.buildings.find(b=>b.type==='squadforge'&&!b.finish),hall=!!forge;
  html+='<hr><div class="subheading"><b>星誓戰團 · TH8+</b><small>12 種原創協同部隊</small></div>';
  if(!hall)html+='<div class="notice">請先建成星誓戰團營，才能使用戰團協同部署。</div>';
  for(const [key,unit] of Object.entries(SQUADS)){
   const ready=hall&&forge.level>=unit.unlock-7&&state.core>=unit.unlock; 
   const available=(state.squadArmy?.[key]||0);
   const level=state.squadLevels?.[key]||1;
   html+='<article class="item" data-squad-card="'+key+'"><div class="ico" style="color:#d5c18c">'+unit.emoji+'</div><main><strong>'+unit.name+' Lv.'+level+'</strong><small>'+unit.troops.map(k=>TROOPS[k].name).join(' + ')+'</small><div class="meta">'+unit.desc+' · 容量 '+squadHousing(key)+' · '+'已招募 '+available+' 隊'+'</div></main>';
   html+='<div class="quantity"><button aria-label="移除 '+unit.name+'" data-dismiss-squad="'+key+'" '+(!available?'disabled':'')+'>－</button><b>'+available+'</b><button data-recruit-squad="'+key+'" '+(ready?'':'disabled')+'>'+(ready?'＋':'未解鎖')+'</button></div>';
   html+='</article>';
  }
 }
 if(state.core>=12){
  const workshop=state.buildings.find(b=>b.type==='siegeworkshop'&&!b.finish);
  const prepared=Object.values(state.sieges||{}).reduce((n,v)=>n+v,0);
  html+='<hr><div class="subheading"><b>玄鐵攻城機器 · TH12+</b><small>庫存 '+prepared+' / 3 · 每戰最多使用 1 台</small></div>';
  if(!workshop)html+='<div class="notice">請先建成玄鐵機關坊，才能準備攻城機器。</div>';
  for(const [key,d] of Object.entries(SIEGES)){
   const ready=!!workshop&&workshop.level>=d.workshop&&state.core>=d.unlock;
   const n=(state.sieges?.[key]||0);
   html+='<article class="item" data-siege-card="'+key+'">'+portrait('unit',key)+'<main><strong>'+d.name+'</strong><small>'+d.desc+'</small><div class="meta">'+(ready?'已準備 '+n+' 台 · 機關坊 Lv.'+d.workshop:'主堡 '+d.unlock+' · 機關坊 Lv.'+d.workshop+' 解鎖')+'</div></main>';
   html+='<div class="quantity"><button data-dismiss-siege="'+key+'" '+(!n?'disabled':'')+'>－</button><b>'+n+'</b><button data-train-siege="'+key+'" '+(!ready?'disabled':'')+'>＋</button></div>';
   html+='</article>';
  }
 }
 return html;
}
function researchPanel(){
 const lab=state.buildings.find(b=>b.type==='archive'&&!b.finish),job=state.researchJob,squadJob=state.squadJob;
 let html='<div class="notice">符文研習院可以研究兵種與法術；研究消耗以太或夜霧，不佔用工匠名額。</div>';
 if(!lab)html+='<div class="empty">尚未建成符文研習院（主堡 3 級解鎖）。</div>';
 if(job)html+='<div class="detail-row"><span>研究中：'+(job.kind==='spell'?SPELLS[job.type]?.name:TROOPS[job.type]?.name)+'</span><strong>'+when((job.finish-Date.now())/1000)+'</strong></div>';
 html+='<div class="subheading"><b>兵種研究</b></div>';
 for(const [key,d] of Object.entries(TROOPS)){
  const lvl=state.research[key]||1,shadow=troopResearchCurrency(key)==='shadow',cost=shadow?Math.round(60*lvl*lvl):researchCost(lvl),glyph=shadow?'☾':'◈';
  html+='<article class="item">'+portrait('unit',key)+'<main><strong>'+d.name+' Lv.'+lvl+'</strong><small>生命 '+unitStats(key,lvl).hp+' · 傷害 '+unitStats(key,lvl).damage+'</small><div class="meta">下一級：'+glyph+' '+FMT(cost)+'</div></main><button data-research="'+key+'" '+(!lab||job||troopTrainingRequirement(state,key)||lab.level<troopLaboratoryLevel(key,lvl+1)||lvl>=troopResearchCap(key,state.core)?'disabled':'')+'>研究</button></article>';
 }
 html+='<div class="subheading"><b>法術研究</b></div>';
 for(const [key,d] of Object.entries(SPELLS)){
  const lvl=state.spellResearch?.[key]||1,shadow=d.unlock>=8,cost=shadow?Math.round(60*lvl*lvl):researchCost(lvl),glyph=shadow?'☾':'◈';
  html+='<article class="item">'+portrait('spell',key)+'<main><strong>'+d.name+' Lv.'+lvl+'</strong><small>'+d.desc+'</small><div class="meta">下一級：'+glyph+' '+FMT(cost)+'</div></main><button data-research-spell="'+key+'" '+(!lab||job||state.core<d.unlock||lvl>=state.core?'disabled':'')+'>研究</button></article>';
 }
 if(state.core>=19){
  html+='<hr><div class="subheading"><b>星誓戰團研究</b><small>最高三級 · 升級資源與時間減半</small></div>';
  const hall=state.buildings.some(b=>b.type==='squadforge'&&!b.finish);
  if(squadJob)html+='<div class="notice">戰團研究中：'+SQUADS[squadJob.type].name+' · '+when((squadJob.finish-Date.now())/1000)+'</div>';
  for(const [key,d] of Object.entries(SQUADS)){
   const level=state.squadLevels?.[key]||1;
   html+='<article class="item"><div class="ico" style="color:#d5c18c">'+d.emoji+'</div><main><strong>'+d.name+' Lv.'+level+'</strong><small>'+d.desc+'</small><div class="meta">下一級 '+(level>=3?'已達上限':'◈ '+FMT(squadCost(level)))+'</div></main><button data-research-squad="'+key+'" '+(!hall||squadJob||level>=3?'disabled':'')+'>研究</button></article>';
  }
 }
 return html;
}
function questsPanel(){
 const top=state.battleHistory[0],list=state.log.slice(0,18);
 const daily=dailyStarProgress(state);
 let html='<div class="subheading"><b>每日遠征星章</b><small>'+daily.stars+' / 5 星</small></div>';
 html+='<div class="notice">每日從普通遠征或報復戰累積星星，達到 2 星、5 星可自動領取原創補給獎賞。每天重置一次，不限制普通遠征次數。</div>';
 html+='<div class="detail-row"><span>2 星補給</span><b>'+(daily.claimed2?'✓ 已領取':'尚未領取')+'</b></div>';
 html+='<div class="detail-row"><span>5 星補給</span><b>'+(daily.claimed5?'✓ 已領取':'尚未領取')+'</b></div>';
 html+='<div class="progress"><span style="width:'+(daily.stars*20)+'%"></span></div>';
 html+='<div class="subheading" style="margin-top:20px"><b>冒險紀錄</b><small>永久保存於本機</small></div>';
 html+='<div class="detail-row"><span>成功遠征</span><b>'+state.wins+' 次</b></div>';
 html+='<div class="detail-row"><span>建築總數</span><b>'+state.buildings.length+'</b></div>';
 html+='<div class="detail-row"><span>已招募軍隊</span><b>'+stats(state).armyUsed+' / '+stats(state).armyCap+'</b></div>';
 html+='<div class="detail-row"><span>主堡等級</span><b>'+state.core+' / 19</b></div>';
 if(top)html+='<div class="notice" style="margin-top:12px">最近一戰：'+top.stars+' 星 · 摧毀 '+top.percent+'% · '+FMT(top.earned.gold)+' ◆</div>';
 html+='<div class="subheading" style="margin-top:20px"><b>可獲取星晶的成就</b><small>領取獎勵解鎖更多工匠</small></div>';
 for(const quest of ACHIEVEMENTS){
  const n=achievementProgress(state,quest),done=state.achievements?.includes(quest.id),ready=n>=quest.goal;
  html+='<article class="item"><div class="ico" style="color:#edcbf7">✦</div><main><strong>'+quest.name+'</strong><small>'+quest.desc+'</small><div class="meta">進度 '+Math.min(n,quest.goal)+'/'+quest.goal+' · 獎勵 ✦ '+quest.crystal+'</div></main><button data-achievement="'+quest.id+'" '+(!ready||done?'disabled':'')+'>'+(done?'已領取':ready?'領取':'未完成')+'</button></article>';
 }
 const shieldMs=Math.max(0,(state.shieldUntil||0)-Date.now()),loot=availableDefenseLoot(state);
 const display=(n)=>n<=0?'現在':n>=3600000?Math.floor(n/3600000)+' 小時 '+Math.ceil(n%3600000/60000)+' 分鐘':Math.ceil(n/60000)+' 分鐘';
 html+='<div class="subheading" style="margin-top:20px"><b>村莊防守與資源掠奪</b><small>'+((shieldMs>0)?'護盾保護中':'可遭電腦襲擊')+'</small></div>';
 html+='<div class="notice">敵方會以實際摧毀的採集器、庫房、主堡計算掠奪比例。正常攻擊會扣除部分輝金、以太或夜霧，符合條件可獲得 8 小時護盾；演習模式不造成損失。</div>';
 html+='<div class="detail-row"><span>魔法護盾</span><b>'+(shieldMs>0?display(shieldMs)+'後結束':'沒有護盾')+'</b></div>';
 html+='<div class="detail-row"><span>下次可能受襲</span><b>'+display(Math.max(0,(state.nextDefenseAt||0)-Date.now()))+'</b></div>';
 html+='<div class="detail-row"><span>可被掠奪上限 ◆</span><b>'+FMT(loot.total.gold)+'</b></div>';
 html+='<div class="detail-row"><span>可被掠奪上限 ◈</span><b>'+FMT(loot.total.aether)+'</b></div>';
 if(state.core>=7)html+='<div class="detail-row"><span>可被掠奪上限 ☾</span><b>'+FMT(loot.total.shadow)+'</b></div>';
 const exposed=Object.values(state.collectorFloat||{}).reduce((v,n)=>v+n,0);
 html+='<div class="detail-row"><span>採集器露天資源</span><b>'+FMT(exposed)+'</b></div>';
 html+='<button class="minorbutton" data-collect style="margin:8px 0 12px;width:100%" '+(exposed<=0?'disabled':'')+'>◆ 收集採集器資源至庫房</button>';
 const cart=state.lootCart||{},cartSum=Object.values(cart).reduce((v,n)=>v+n,0);
 html+='<div class="subheading"><b>戰利補償車</b><small>保留約 20% 遭掠資源</small></div>';
 html+='<div class="detail-row"><span>◆ '+FMT(cart.gold||0)+'　◈ '+FMT(cart.aether||0)+'　☾ '+FMT(cart.shadow||0)+'</span><button class="minorbutton" data-loot-cart '+(!cartSum?'disabled':'')+'>領取</button></div>';
 html+='<div class="subheading" style="margin-top:20px"><b>真實防守紀錄</b><small>遭攻擊會扣除資源</small></div>';
 if(!(state.realDefenseHistory||[]).length)html+='<div class="muted">目前沒有防守損失紀錄。離線一段時間且不在護盾內，才可能被電腦入侵。</div>';
 for(const r of (state.realDefenseHistory||[]).slice(0,10)){
  html+='<div class="detail-row"><span>'+new Date(r.at).toLocaleString('zh-TW')+' · 被摧毀 '+r.percent+'%<small style="display:block;color:#b8c9be">損失 ◆'+FMT(r.lost.gold)+' ◈'+FMT(r.lost.aether)+' ☾'+FMT(r.lost.shadow)+'</small></span><span style="text-align:right"><b>'+r.stars+' 星'+(r.shieldActivated?' · 🛡':'')+'</b>'+(r.shieldActivated&&r.attacker?'<button class="minorbutton" data-revenge="'+r.at+'" style="display:block;margin:5px 0 0 auto" '+(r.revengeUsed?'disabled':'')+'>'+(r.revengeUsed?'已報復':'⚔ 報復')+'</button>':'')+'</span></div>';
 }
 html+='<div class="subheading" style="margin-top:22px"><b>防禦演習</b><small>真實電腦進攻模擬</small></div>';
 html+='<div class="notice">電腦將使用目前主堡解鎖的兵種，實際攻擊你現在的村莊。模擬使用與遠征相同的射擊、生命和索敵規則，不會消耗你的資源或軍隊。</div>';
 html+='<button class="button primary" data-defense style="width:100%;margin-top:10px">⚔ 測試我的村莊防禦</button>';
 for(const report of (state.defenseHistory||[]).slice(0,6)){
  html+='<div class="detail-row"><span>'+new Date(report.at).toLocaleString('zh-TW')+' · 電腦 '+report.tier+' 級</span><b>'+report.stars+' 星 / '+report.percent+'% 被摧毀</b></div>';
 }
 html+='<div class="subheading" style="margin-top:22px"><b>事件日誌</b></div>';
 html+=list.map(x=>'<div class="detail-row"><span>'+esc(x)+'</span></div>').join('');
 return html;
}
function selectedPanel(){
 const panel=$('#selected'),b=state.buildings.find(x=>x.id===selected);
 if(state.battle||!b){panel.hidden=true;return;}
 panel.hidden=false;const d=BUILDINGS[b.type],upCost=buildCost(b.type,b.level+1),glyph=RESOURCE_GLYPH[currencyOf(b.type)],atMax=b.level>=maxLevelFor(b.type,state.core);
 panel.innerHTML='<header><h3>'+d.emoji+' '+d.name+'</h3><b>Lv. '+b.level+'</b></header><p>'+d.desc+'</p>'+
 '<div class="building-looks"><div data-current-look>'+portrait('building',b.type,b.level)+'<span>目前 Lv. '+b.level+'</span></div>'+
 (b.level<maxLevelFor(b.type,19)?'<div data-next-look>'+portrait('building',b.type,b.level+1)+'<span>升級後 Lv. '+(b.level+1)+'</span></div>':'')+'</div>'+
 (b.finish?'<div class="notice">⚒ 正在施工 · '+when((b.finish-Date.now())/1000)+'完成</div>':'<div class="row"><span>下一級升級費</span><b>'+glyph+' '+FMT(upCost)+'</b></div>')+
 '<div class="actions">'+(b.finish?'<button data-finish="'+b.id+'">✦ 星晶加速</button>':atMax?'<button disabled>等級已達上限</button>':'<button data-upgrade="'+b.id+'">升級 '+(b.level+1)+' 級</button>')+'<button data-move="'+b.id+'">移動位置</button></div>';
}
function raidProgress(){return state.battle?raidDestructionPercent(state.battle):0;}
function update(force=false){
 const st=stats(state),raid=state.battle,mode=raid?'raid':'home';
 $('#gold').textContent=FMT(Math.floor(state.resources.gold))+' / '+FMT(st.goldCap);
 $('#aether').textContent=FMT(Math.floor(state.resources.aether))+' / '+FMT(st.aetherCap);
 $('#crystal').textContent=FMT(state.resources.crystal);
 $('#shadow').textContent=FMT(Math.floor(state.resources.shadow||0))+' / '+FMT(st.shadowCap);
 $('#builders').textContent=(st.builders-st.busy)+' / '+st.builders;
 $('#income').textContent='◆ +'+Math.round(st.rateGold*3600)+'/時 · ◈ +'+Math.round(st.rateAether*3600)+'/時 · ☾ +'+Math.round(st.rateShadow*3600)+'/時';
 $('#level').textContent='主堡 LV. '+state.core;
 $('#world-title').textContent=raid?'遠征 · 迷霧邊境':'你的霧嶺要塞';
 $('#village-dock').hidden=!!raid;
 $('#deployment').hidden=!raid;
 if(raid)closeManagement();
 $('#raid-toggle').setAttribute('aria-expanded',String(!$('#management').hidden&&['army','quests'].includes(tab)));
 $('#build-toggle').setAttribute('aria-expanded',String(!$('#management').hidden&&['build','research'].includes(tab)));
 $('#battle-banner').hidden=!raid;
 if(raid){const remain=Math.max(0,raid.started?raid.maxTime-raid.time:(raid.scout??30));$('#battle-timer').textContent=String(Math.floor(remain/60)).padStart(2,'0')+':'+String(Math.floor(remain%60)).padStart(2,'0');
  const pct=raidProgress(),stars=raidStars(raid,pct);
  $('#battle-progress').textContent=raid.started?'摧毀 '+pct+'%':'偵查中 · 尚未出兵';
  $('#next-rival').hidden=!!raid.started;$('#battle-stars').textContent='★'.repeat(stars)+'☆'.repeat(3-stars);}
 $('#clock').textContent=raid?'Lv.'+raid.tier+' · '+raid.layoutName:
 ((state.shieldUntil||0)>Date.now()?'🛡 護盾 '+Math.ceil((state.shieldUntil-Date.now())/3600000)+' 小時':'遠征戰績 '+state.wins+' 勝');
 $('#hint').textContent=raid?'點選兵種後在地圖外圍部署':moving?'選擇新位置搬移建築':placing?'點擊空地興建 '+BUILDINGS[placing].name:'點擊建築查看資訊 · 拖曳移動 · 滾輪縮放';
 renderer.setScene({state,mode,selected,placing,moving,selectedTroop});
 const now=performance.now();
 if(!force&&now-lastUI<950)return;lastUI=now;
 const titles={build:'建造與發展',army:'遠征軍隊',research:'符文研究',quests:'遠征日誌'};
 if(raid)tab='army';
 $('#panel-title').textContent=titles[tab];
 $('#tabs').querySelectorAll('button').forEach(b=>{b.classList.toggle('active',b.dataset.tab===tab);b.disabled=!!raid&&b.dataset.tab!=='army';});
 const panel=$('#panel'),scroll=panel.scrollTop;
 if(raid){
  const tray=$('#deployment'),horizontal=tray.querySelector('.deployment-cards')?.scrollLeft||0;
  const html=deploymentPanel(raid);
  if(tray.innerHTML!==html){tray.innerHTML=html;tray.querySelector('.deployment-cards').scrollLeft=horizontal;}
 }else if(!$('#management').hidden)panel.innerHTML=tab==='build'?buildPanel():tab==='army'?armyPanel():tab==='research'?researchPanel():questsPanel();
 panel.scrollTop=scroll;selectedPanel();
}
$('#tabs').addEventListener('click',e=>{const btn=e.target.closest('[data-tab]');if(btn)selectTab(btn.dataset.tab);});
function handlePanelClick(e){
 const btn=e.target.closest('button');if(!btn)return;
 if(btn.dataset.build)setPlacement(btn.dataset.build);
 if(btn.dataset.saveLayout)doAction(()=>saveVillageLayout(state,Number(btn.dataset.saveLayout)));
 if(btn.dataset.loadLayout){if(doAction(()=>applyVillageLayout(state,Number(btn.dataset.loadLayout)))){selected=null;placing=null;moving=null;}}
 if(btn.dataset.recruit)doAction(()=>recruit(state,btn.dataset.recruit,1));
 if(btn.dataset.dismissTroop)doAction(()=>dismissTroop(state,btn.dataset.dismissTroop));
 if(btn.dataset.dismissSpell)doAction(()=>dismissSpell(state,btn.dataset.dismissSpell));
 if(btn.dataset.dismissSquad)doAction(()=>dismissSquad(state,btn.dataset.dismissSquad));
 if(btn.dataset.trainSiege)doAction(()=>trainSiege(state,btn.dataset.trainSiege));
 if(btn.dataset.dismissSiege)doAction(()=>dismissSiege(state,btn.dataset.dismissSiege));
 if(btn.dataset.siege){selectedTroop='siege:'+btn.dataset.siege;update(true);}
 if(btn.dataset.research)doAction(()=>researchTroop(state,btn.dataset.research));
 if(btn.dataset.researchSpell)doAction(()=>researchSpell(state,btn.dataset.researchSpell));
 if(btn.dataset.researchSquad)doAction(()=>upgradeSquad(state,btn.dataset.researchSquad));
 if(btn.dataset.petUnlock)doAction(()=>unlockPet(state,btn.dataset.petUnlock));
 if(btn.dataset.petUpgrade)doAction(()=>upgradePet(state,btn.dataset.petUpgrade));
 if(btn.dataset.petAssign){
  const input=btn.closest('.item')?.querySelector('[data-pet-owner]');
  if(input){
   const current=Object.keys(state.petAssignments||{}).find(h=>state.petAssignments[h]===btn.dataset.petAssign);
   if(input.value)doAction(()=>assignPet(state,input.value,btn.dataset.petAssign));
   else if(current)doAction(()=>assignPet(state,current,null));
   else inform('請先選擇要指派的英雄');
  }
 }
 if(btn.dataset.troop){selectedTroop=btn.dataset.troop;update(true);}
 if(btn.dataset.squad){selectedTroop='squad:'+btn.dataset.squad;update(true);}
 if(btn.dataset.recruitSquad)doAction(()=>trainSquad(state,btn.dataset.recruitSquad));
 if(btn.dataset.spell){selectedTroop='spell:'+btn.dataset.spell;update(true);}
 if(btn.dataset.hero){selectedTroop='hero:'+btn.dataset.hero;update(true);}
 if(btn.dataset.trainSpell)doAction(()=>trainSpell(state,btn.dataset.trainSpell));
 if(btn.dataset.heroFlight)doAction(()=>setHeroFlight(state,'zenith',btn.dataset.heroFlight==='air'));
 if(btn.dataset.unlockHero)doAction(()=>unlockHero(state,btn.dataset.unlockHero));
 if(btn.dataset.upgradeHero)doAction(()=>upgradeHero(state,btn.dataset.upgradeHero));
 if(btn.dataset.heroAbility)doAction(()=>heroAbility(state,btn.dataset.heroAbility));
 if(btn.dataset.achievement)doAction(()=>claimAchievement(state,btn.dataset.achievement));
 if(btn.dataset.revenge){
  const err=beginRevenge(state,Number(btn.dataset.revenge));
  if(err)inform(err);
  else{tab='army';selectedTroop=Object.keys(state.battle.available).find(k=>state.battle.available[k]>0)||'warden';save();update(true);inform('報復遠征已開始：請從地圖邊緣部署軍隊');}
 }
 if(btn.hasAttribute('data-collect')){
  const claimed=collectCollectors(state);save();update(true);
  inform('已將露天資源移入庫房保護（◆'+FMT(claimed.gold)+' ◈'+FMT(claimed.aether)+' ☾'+FMT(claimed.shadow)+'）');
 }
 if(btn.hasAttribute('data-loot-cart')){
  const recovered=claimLootCart(state);save();update(true);
  inform('已收回戰利補償：◆'+FMT(recovered.gold)+' ◈'+FMT(recovered.aether)+' ☾'+FMT(recovered.shadow));
 }
 if(btn.hasAttribute('data-defense')){
  inform('正在執行電腦防禦演習…');
  setTimeout(()=>{
   const result=defenseRehearsal(state,Math.floor(Date.now()/10000));
   if(result.error)inform(result.error);
   else{save();inform('防禦演習完成：電腦摧毀 '+result.percent+'%，獲得 '+result.stars+' 星');}
   update(true);
  },50);
 }
 if(btn.hasAttribute('data-repeat-army')){
  const result=reuseArmyPlan(state);
  if(result.error)inform(result.error);
  else{
   save();update(true);
   inform(result.placed?'已沿用 '+result.placed+' 個出兵指令'+(result.skipped?'，略過 '+result.skipped+' 個不可用指令':''):'目前軍隊無法套用上次的出兵紀錄');
  }
 }
 if(btn.hasAttribute('data-start-raid'))toggleRaid();
}
$('#panel').addEventListener('click',handlePanelClick);
$('#deployment').addEventListener('click',handlePanelClick);
$('#selected').addEventListener('click',e=>{
 const btn=e.target.closest('button');if(!btn)return;
 if(btn.dataset.upgrade)doAction(()=>upgrade(state,Number(btn.dataset.upgrade)));
 if(btn.dataset.finish)doAction(()=>finishNow(state,Number(btn.dataset.finish)));
 if(btn.dataset.move){moving=Number(btn.dataset.move);placing=null;selected=null;inform('在地圖上選擇建築的新位置');update(true);}
});
function retreat(){if(!state.battle)return;const result=finishRaid(state,true);save();update(true);inform('遠征結算：'+result.stars+' 星，摧毀 '+result.percent+'%。');}
$('#raid-toggle').onclick=()=>selectTab('army');
$('#build-toggle').onclick=()=>selectTab('build');
$('#close-management').onclick=closeManagement;
$('#settings-toggle').onclick=()=>$('#settings').showModal();
$('#retreat').addEventListener('click',retreat);
$('#next-rival').addEventListener('click',()=>doAction(()=>rerollRival(state)));
$('#zoom-in').onclick=()=>renderer.setZoom(1.18);$('#zoom-out').onclick=()=>renderer.setZoom(.85);$('#recenter').onclick=()=>renderer.reset();
$('#save').onclick=()=>{save();inform('村莊已儲存');};
$('#export-save').onclick=()=>{
 const payload=JSON.stringify({...state,exportedAt:Date.now()});
 const blob=new Blob([payload],{type:'application/json'}),url=URL.createObjectURL(blob);
 const a=document.createElement('a');a.href=url;a.download='mistvale-keep-'+new Date().toISOString().slice(0,10)+'.mistvale.json';
 a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);inform('村莊備份已下載');
};
$('#import-save').onclick=()=>$('#import-input').click();
$('#import-input').addEventListener('change',async e=>{
 const file=e.target.files?.[0];e.target.value='';if(!file)return;
 if(file.size>6*1024*1024){inform('備份檔超過 6 MiB，請確認檔案內容');return;}
 try {
  const raw=JSON.parse(await file.text());
  if(!raw||!Array.isArray(raw.buildings)||!raw.buildings.some(b=>b.type==='hearth')||!raw.resources)throw Error('不是有效的霧嶺遠征村莊備份');
  const next=normalize(raw);
  if(!next.buildings.every(b=>BUILDINGS[b.type]&&Number.isInteger(b.x)&&Number.isInteger(b.y)))throw Error('備份內含無效建築資料');
  state=next;selected=null;placing=null;moving=null;tab='build';closeManagement();$('#settings').close();renderer.reset();
  tick(state);save();update(true);inform('村莊備份已匯入');
 }catch(err){inform('匯入失敗：'+err.message);}
});
$('#reset').onclick=()=>$('#confirm').showModal();$('#cancel-reset').onclick=()=>$('#confirm').close();
$('#confirm-reset').onclick=()=>{state=createGame();tab='build';selected=null;placing=null;moving=null;renderer.reset();save();$('#confirm').close();update(true);inform('已開啟全新的霧嶺村莊');};
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')){closeManagement();placing=null;moving=null;selected=null;update(true);}if(e.key==='+'||e.key==='=')renderer.setZoom(1.12);if(e.key==='-')renderer.setZoom(.9);});
window.addEventListener('beforeunload',save);
function loop(time){
 const dt=Math.min(.1,(time-lastClock)/1000);lastClock=time;
 if(state.battle){const result=tickRaid(state,dt);if(result?.stars!==undefined){save();inform('戰鬥結束：'+result.stars+' 星，摧毀 '+result.percent+'%！');update(true);}}
 else tick(state);
 if(time-lastSave>4500){save();lastSave=time;}
 update(false);requestAnimationFrame(loop);
}
update(true);requestAnimationFrame(loop);
if(offlineDefense&&!offlineDefense.error){
 save();inform('村莊離線期間遭到攻擊！損失 ◆'+FMT(offlineDefense.lost.gold)+'、◈'+FMT(offlineDefense.lost.aether)+'。請到「紀錄」查看。');
}
