/* City schedules and automatic forces use real residents, routes and appropriated money. */
(function(root){'use strict';if(typeof require==='function'&&!root.BayfrontNeighbor)require('./neighbor-city');
const {Simulation,GameCity,door,front}=root.BayfrontSimulation,D=root.BayfrontDefense,O=root.BayfrontOperations,F=root.BayfrontFine;
const round=n=>Math.round(n*100)/100,open=l=>l&&!l.construction&&!l.municipalClosed&&!l.warDamage?.disabled;
function ensure(sim){const s=D.ensure(sim);s.budget??={balance:0,allocated:0,spent:0};s.automatic??={nextCheck:0,nextPolice:0,status:'等待軍警設施與到班人員'};s.policy.autoDefense=true;return s;}
function schoolOpen(sim){const phase=((sim.clock%720)+720)%720;return phase>=240&&phase<480;}
function clockLabel(time){const minutes=Math.floor(((time%720+720)%720)*2);return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');}
GameCity.prototype.allocateMilitaryFunds=function(value){const amount=round(Number(value));if(!Number.isFinite(amount)||amount<=0)return {ok:false,reason:'請輸入大於零的撥款金額'};if(amount>this.s.funds)return {ok:false,reason:'市庫不足，尚未撥款'};const s=ensure(this.sim);this.s.funds=round(this.s.funds-amount);s.budget.balance=round(s.budget.balance+amount);s.budget.allocated=round(s.budget.allocated+amount);this.sim.log('MilitaryFundsAllocated',null,{amount});return {ok:true,amount};};
GameCity.prototype.setMilitaryFundingRate=function(rate){
 const value=Number(rate);
 if(!Number.isFinite(value)||value<0||value>100)return false;
 ensure(this.sim).budget.periodRate=value;
 return true;
};
function militaryFundingRate(city){
 return ensure(city.sim).budget.periodRate??(city.s.mode==='war'?25:0);
}
function allocatePeriodFunds(city,operatingNet){
 if(city.s.mode==='city')return 0;
 const budget=ensure(city.sim).budget;
 const amount=Math.floor(Math.max(0,Math.min(city.s.funds,operatingNet*militaryFundingRate(city)/100))*100)/100;
 budget.lastPeriod=amount;
 if(amount>0)city.allocateMilitaryFunds(amount);
 return amount;
}
GameCity.prototype.commissionDefenseUnit=function(depotId,kind){
 const defense=ensure(this.sim);
 defense.budgetPaying=true;
 try{return this.deployDefenseUnit(depotId,kind);}
 finally{delete defense.budgetPaying;}
};
GameCity.prototype.reclaimMilitaryFunds=function(){const b=ensure(this.sim).budget,amount=b.balance;this.s.funds=round(this.s.funds+amount);b.balance=0;this.sim.log('MilitaryFundsReclaimed',null,{amount});return amount;};
// 缺什麼補什麼：每座軍營看全城缺口編組，不再每座都造一樣的固定序列。後勤支援類
// 設上限（隨軍營數成長），作戰單位按敵情與缺口優先，戰役期間仍優先補裝甲。
const ARMY_COMPOSITION=['infantry','armored','tank','supplywagon','medicwagon','recon','helicopter','gunship','scoutheli','aa','lighttank','assault','troopcarrier','ammotruck','medevactruck','atgm','tankdestroyer','mrap','trackedapc','mlrs','howitzer','heavytank','missile','sam','armedscout','heavygunship','atgmheli','spaag','sniper','mortar','stinger','mortarcarrier','engineer','command','rescueteam','recoverytruck','medevacheli','supplyheli','transport','transportheli','heavyheli','drone','radar','jammer','fighter','f16','f35','a10','interceptor','bomber','ucav','paraplane','scoutcar','cruise','missiletruck',...Object.keys(D.newUnits).filter(k=>!D.TYPES[k].naval)];
const SUPPORT_KINDS=['supplywagon','medicwagon','ammotruck','medevactruck','supplyheli','medevacheli','recoverytruck','rescueteam'];
const COMBAT_WANT={infantry:n=>n+2,tank:n=>n,assault:n=>Math.ceil(n/2),lighttank:n=>Math.ceil(n/2),heavytank:n=>Math.floor(n/3),tankdestroyer:n=>Math.floor(n/2),atgm:(n,a,ar)=>Math.floor(n/2)+(ar?1:0),atgmheli:(n,a,ar)=>Math.floor(n/3)+(ar?1:0),troopcarrier:n=>Math.ceil(n/2),armored:n=>Math.ceil(n/3),trackedapc:n=>Math.floor(n/3),mrap:()=>2,scoutcar:()=>2,recon:()=>2,drone:()=>2,scoutheli:()=>1,armedscout:()=>1,stinger:(n,a)=>Math.ceil(n/2)+a*2,aa:(n,a)=>1+Math.floor(n/3)+a,sam:(n,a)=>Math.floor(n/3)+a,missile:(n,a)=>Math.floor(n/4)+a,missiletruck:(n,a,ar)=>Math.floor(n/5)+((a||ar)?1:0),spaag:n=>Math.floor(n/3),mortar:n=>Math.max(1,Math.floor(n/3)),mortarcarrier:n=>Math.floor(n/3),mlrs:n=>Math.max(1,Math.floor(n/3)),howitzer:n=>Math.floor(n/3),sniper:n=>Math.max(1,Math.floor(n/3)),engineer:()=>2,radar:()=>1,jammer:()=>1,command:n=>Math.min(2,Math.ceil(n/2)),fighter:n=>1+Math.floor(n/4),f16:n=>1+Math.floor(n/4),f35:n=>Math.floor(n/5),a10:n=>Math.floor(n/4),interceptor:(n,a)=>Math.floor(n/5)+a,bomber:n=>Math.floor(n/4),ucav:n=>Math.floor(n/3),helicopter:n=>Math.ceil(n/3),gunship:n=>Math.floor(n/3),heavygunship:n=>Math.floor(n/4),transportheli:()=>1,heavyheli:n=>Math.floor(n/4),supplyheli:n=>Math.floor(n/4),medevacheli:()=>1,paraplane:n=>Math.floor(n/5),transport:n=>Math.max(1,Math.floor(n/3)),cruise:(n,a,ar)=>((a||ar)?1:0)};
const MUSTER_PRIORITY=['tank','assault','lighttank','stinger','infantry','fighter','f16','f35','a10','interceptor','aa','heavytank','tankdestroyer','atgm','atgmheli','sam','ucav','missile','troopcarrier','armored','mortar','mlrs','howitzer','sniper','helicopter','gunship','heavygunship','bomber','trackedapc','mortarcarrier','spaag','missiletruck','scoutheli','armedscout','recon','scoutcar','mrap','drone','engineer','command','radar','jammer','transportheli','supplyheli','medevacheli','heavyheli','cruise','paraplane','transport','supplywagon','ammotruck','medicwagon','medevactruck','recoverytruck','rescueteam'];
if(root.BayfrontDefense)root.BayfrontDefense.ARMY_COMPOSITION=ARMY_COMPOSITION;
function availableMilitary(sim,l){return sim.s.people.filter(p=>p.jobId===l.id&&p.state==='WORKING'&&!p.reserveBaseId&&!p.defenseUnitId&&!p.civicTaskId&&!p.patrolTask&&!p.safetyTask&&!p.opsTask&&!p.serviceIncidentId&&!p.veteran&&p.securityCertificates?.military&&!p.combatWound&&root.BayfrontPopulation.canWork(p));}
// 軍用車輛廠 = 集結停放場：每座 12 個停放位，讓軍營編滿基本編制後仍能繼續生產，
// 多出來的部隊與車輛停在廠裡待命（不再「編滿就停線」）。
const MARSHALL_SLOTS=12;
function marshallingSlots(sim){let slots=0;for(const l of sim.city.s.lots)if(l.type==='motorpool'&&open(l))slots+=MARSHALL_SLOTS;return slots;}
function airfieldOpen(sim){return sim.city.s.lots.some(l=>l.type==='airbase'&&open(l));}
const NAVAL_ORDER=['patrolBoat','missileBoat','landingShip','arleighBurke','independence','ticonderoga','zumwalt'];
const inService=u=>u.side==='player'&&u.hp>0&&!['DISABLED','RETIRED','EXITED'].includes(u.state)&&u.mission!=='retire';
function usableBerth(sim,base){
 const terrain=root.BayfrontTerrain;
 if(!terrain||!open(base))return false;
 const dock=terrain.riverBerth(base);
 return terrain.inRiver(sim.city.s,dock.x,dock.y);
}
function needsFirstNavalCrew(sim,base){
 const s=ensure(sim);
 return usableBerth(sim,base)&&s.budget.balance>=D.TYPES.patrolBoat.cost&&
  !s.units.some(u=>inService(u)&&u.depotId===base.id&&D.TYPES[u.kind]?.naval);
}
function branchMuster(sim,base,kind,s){
 const spec=D.TYPES[kind],available=availableMilitary(sim,base).length;
 const plan={depotId:base.id,kind,required:spec.crew,cost:spec.cost,available};
 if(s.budget.balance<plan.cost)plan.status='準備'+spec.name+'：軍備專款尚差 $'+round(plan.cost-s.budget.balance);
 else if(available<plan.required){
  const assigned=sim.peopleAtJob(base.id).filter(p=>!p.deceased&&p.securityCertificates?.military&&!p.defenseUnitId).length;
  plan.status='準備'+spec.name+'：合格可編組 '+available+'／需 '+plan.required+' 人（未編入部隊的已派職 '+assigned+' 人）';
 }else{
  const result=sim.city.commissionDefenseUnit(base.id,kind);
  plan.status=result.ok?'已編組'+spec.name+'，等待實際乘員就位':result.reason;
  plan.unit=result.unit;
 }
 return plan;
}
function navalPlan(sim,base,s){
 if(!usableBerth(sim,base))return '缺少可用的河道船席';
 const ships=s.units.filter(u=>inService(u)&&u.depotId===base.id&&D.TYPES[u.kind]?.naval);
 if(ships.length>=3)return '三個艦艇席位已滿';
 const pending=ships.find(u=>u.state==='BOARDING');
 if(pending)return D.TYPES[pending.kind].name+'等待乘員就位';
 const available=availableMilitary(sim,base).length;
 const next=NAVAL_ORDER.find(k=>D.TYPES[k]&&!ships.some(u=>u.kind===k)&&D.TYPES[k].crew<=available&&D.TYPES[k].cost<=s.budget.balance);
 if(ships.length&&!next)return '已編組 '+ships.length+' 艘，等候下一艘的合格乘員及專款';
 return branchMuster(sim,base,ships.length?next:'patrolBoat',s).status;
}
function assembleFirstNavalCrew(sim,bases,s){
 if(!bases.length||s.units.some(u=>inService(u)&&D.TYPES[u.kind]?.naval))return;
 const required=D.TYPES.patrolBoat.crew;
 const incoming=p=>p.state==='WALK_TO_WORK'&&p.onArrival==='work'&&
  (p.waitSince==null||sim.clock-p.waitSince<45);
 const crew=p=>p.securityCertificates?.military&&!p.defenseUnitId&&!p.reserveBaseId&&
  !p.veteran&&!p.combatWound&&root.BayfrontPopulation.canWork(p);
 const targets=bases.filter(base=>needsFirstNavalCrew(sim,base)).map(base=>({
  base, committed:sim.peopleAtJob(base.id).filter(p=>crew(p)&&(p.state==='WORKING'||incoming(p))).length
 }));
 if(!targets.length||targets.some(t=>t.committed>=required))return;
 // Only divert a complete first crew, and leave driving commutes and serving units alone.
 const candidates=sim.s.people.filter(p=>crew(p)&&incoming(p)&&sim.lot(p.jobId)?.type==='barracks'&&
  sim.car(p.vehicleId)?.state!=='PARKED_WORK');
 targets.sort((a,b)=>b.committed-a.committed);
 for(const {base,committed} of targets){
  const missing=required-committed;
  if(candidates.length<missing)return;
  const routes=[];
  const goal=door(base);
  const nearby=candidates.slice().sort((a,b)=>Math.hypot(a.x-goal.x,a.y-goal.y)-Math.hypot(b.x-goal.x,b.y-goal.y));
  for(const person of nearby){
   const route=sim.plan(person,goal,'walk',[person.jobId,base.id],'naval-staff-transfer');
   if(route)routes.push({person,route});
   if(routes.length===missing)break;
  }
  if(routes.length!==missing)continue;
  for(const {person,route} of routes){
   const fromLotId=person.jobId;
   person.jobId=base.id;
   person.replanGoal=goal;
   person.accessLots=[fromLotId,base.id];
   sim.start(person,route,'WALK_TO_WORK','work');
   sim.log('MilitaryCrewTransferred',person,{fromLotId,toLotId:base.id});
  }
  sim.peopleGroupClock=-1;
  return;
 }
}
function militaryPlan(sim,l,s){const active=s.units.filter(u=>u.side==='player'&&u.depotId===l.id&&!['DISABLED','RETIRED'].includes(u.state)),serving=active.filter(u=>u.mission!=='retire'),counts=new Map();for(const u of serving)counts.set(u.kind,(counts.get(u.kind)||0)+1);const slots=marshallingSlots(sim),cap=ARMY_COMPOSITION.length+slots;
 const cityCounts=new Map();for(const u of s.units){if(u.side!=='player'||['DISABLED','RETIRED','EXITED'].includes(u.state))continue;cityCounts.set(u.kind,(cityCounts.get(u.kind)||0)+1);}
 const openBarracksN=sim.city.s.lots.filter(l=>l.type==='barracks'&&open(l)).length;
 const foeArmor=s.units.filter(u=>u.side==='neighbor'&&u.hp>0&&!['DISABLED','EXITED','RETIRED'].includes(u.state)&&D.TYPES[u.kind]&&!D.TYPES[u.kind].foot&&!D.TYPES[u.kind].air&&!D.TYPES[u.kind].police).length;
 const foeAir=s.units.filter(u=>u.side==='neighbor'&&u.hp>0&&!['DISABLED','EXITED','RETIRED'].includes(u.state)&&D.TYPES[u.kind]?.air).length;
 const airBonus=foeAir>0?1:0,armorBonus=foeArmor>0?1:0;
 const want=k=>{const have=cityCounts.get(k)||0;if(SUPPORT_KINDS.includes(k))return Math.max(0,Math.max(1,Math.ceil(openBarracksN/3))-have);const t=COMBAT_WANT[k];return Math.max(0,(typeof t==='function'?t(openBarracksN,airBonus,armorBonus):0)-have);};
 let kind=null,bestWant=0;
 for(const k of MUSTER_PRIORITY){if((counts.get(k)||0)>=2)continue;if(D.TYPES[k].air&&!airfieldOpen(sim))continue;const w=want(k);if(w>bestWant){bestWant=w;kind=k;}}
 // 進攻編隊缺裝甲時，軍營優先補裝甲（目標 8 輛），而不是照缺口慢慢排。
 const campaignActive=(D.ensure(sim).war||{}).campaign?.state==='ACTIVE';
 if(campaignActive){const armor=['tank','lighttank','heavytank','assault','tankdestroyer','abrams','leopard','t90'],have=armor.reduce((a,k)=>a+(cityCounts.get(k)||0),0);if(have<8){const pick=armor.filter(k=>(counts.get(k)||0)<2&&!(D.TYPES[k].air&&!airfieldOpen(sim)));if(pick.length)kind=pick.sort((a,b)=>(cityCounts.get(a)||0)-(cityCounts.get(b)||0))[0];}}
 if(!kind&&slots>0){const pool=ARMY_COMPOSITION.filter(k=>!D.TYPES[k].air||airfieldOpen(sim));kind=pool.slice().sort((a,b)=>(cityCounts.get(a)||0)-(cityCounts.get(b)||0))[0]||null;}
 const available=availableMilitary(sim,l).length,plan={depotId:l.id,kind:kind||null,available,required:kind?D.TYPES[kind].crew:0,cost:kind?D.TYPES[kind].cost:0,status:'',capacity:cap,marshalling:slots};
if(!kind){plan.status='混合編組已齊備'+(slots?'（車輛廠停放位 '+slots+' 個已滿）':'');return plan;}
if(D.TYPES[kind].air&&!airfieldOpen(sim)){plan.status='需要軍用機場才能編組'+D.TYPES[kind].name;return plan;}const spec=D.TYPES[kind],name=spec.name;
if(s.budget.balance<spec.cost){plan.status='準備'+name+'：軍備專款尚差 $'+round(spec.cost-s.budget.balance);return plan;}
const retiring=active.filter(u=>u.reorganizing&&u.mission==='retire').reduce((n,u)=>n+u.crewIds.filter(id=>!sim.person(id)?.deceased).length,0)+sim.s.people.filter(p=>p.jobId===l.id&&p.reorganizingFromUnit&&!p.defenseUnitId&&!p.deceased&&!p.combatWound&&p.state!=='WORKING').length;
const threat=s.units.some(u=>u.side==='neighbor'&&u.hp>0&&!['DISABLED','EXITED','RETIRED'].includes(u.state)&&(D.actor(sim,u)?.x>=0||(s.detectedUnitIds||[]).includes(u.id)));
if((available<spec.crew||active.length>=cap)&&!threat&&retiring<Math.max(1,spec.crew-available)){const extra=serving.filter(u=>u.kind==='infantry').slice(1).find(u=>['READY','MOVING','WAIT_ROUTE'].includes(u.state)&&u.mission==='guard'&&!u.prisonerId&&!D.actor(sim,u)?.held);if(extra){const result=sim.city.retireDefenseUnit(extra.id);if(result.ok){extra.reorganizing=true;sim.log('InfantryReorganizationStarted',null,{unitId:extra.id,depotId:l.id,nextKind:kind});plan.status='多餘步兵正實際返營，準備改編'+name;return plan;}}}
if(active.length>=cap){plan.status=retiring?'等待返營與編組名額釋出':'軍營混合編隊已滿（'+(slots?'含車輛廠停放位 '+slots+' 個':'未建車輛廠，無法加產')+'），保留現有單位';return plan;}
if(available<spec.crew){
 const assigned=sim.peopleAtJob(l.id).filter(p=>!p.deceased);
 const enRoute=assigned.filter(p=>!p.defenseUnitId&&p.onArrival==='work'&&p.state!=='NEEDS_REPLAN').length;
 const deployed=assigned.filter(p=>p.defenseUnitId).length;
 const blocked=assigned.filter(p=>p.state==='NEEDS_REPLAN').length;
 plan.status='準備'+name+'：可編組 '+available+'／需 '+spec.crew+' 人（已派職 '+assigned.length+'、赴營途中 '+enRoute+'、已編入部隊 '+deployed+(blocked?'、等通路 '+blocked:'')+'）'+(retiring?'，另有人員正在返營':'');
 return plan;
}
s.budgetPaying=true;let result;try{result=sim.city.deployDefenseUnit(l.id,kind);}finally{delete s.budgetPaying;}plan.status=result.ok?'已編組'+name+'，等待實際登車':result.reason;return plan;}
function consolidateMilitaryCrew(sim,bases,plans,budget){
 if(root.BayfrontMode?.get(sim.city)!=='war')return;
 const staffing=new Map();
 for(const base of bases){
  const available=availableMilitary(sim,base);
  const inbound=sim.peopleAtJob(base.id).filter(p=>!p.deceased&&!p.combatWound&&!p.defenseUnitId&&
   p.securityCertificates?.military&&p.onArrival==='work'&&p.state!=='NEEDS_REPLAN'&&
   (p.waitSince==null||sim.clock-p.waitSince<45)).length;
  staffing.set(base.id,{available,inbound});
 }
 for(const plan of plans){
  const target=sim.lot(plan.depotId),staff=staffing.get(plan.depotId);
  if(!plan.kind||!staff.available.length||staff.available.length+staff.inbound>=plan.required||budget<plan.cost)continue;
  const missing=plan.required-staff.available.length-staff.inbound;
  const availableDonors=plans.filter(source=>{
   if(source.depotId===target.id)return false;
   const donor=staffing.get(source.depotId);
   return donor.available.length&&donor.available.length+donor.inbound<source.required;
  });
  const transfers=[];
  for(const source of availableDonors){
   for(const person of staffing.get(source.depotId).available){
    if(sim.clock<(person.nextMilitaryTransfer||0))continue;
    const path=sim.plan(person,door(target),'walk',[source.depotId,target.id],'military-staff-transfer');
    if(!path)continue;
    const distance=path.reduce((sum,edge)=>sum+edge.length,0);
    if(distance<=90)transfers.push({person,path,distance,from:source.depotId});
   }
  }
  if(transfers.length<missing)continue;
  transfers.sort((a,b)=>a.distance-b.distance||a.person.id-b.person.id);
  for(const {person,path,from} of transfers.slice(0,missing)){
   person.jobId=target.id;
   person.nextMilitaryTransfer=sim.clock+240;
   delete person.timer;
   delete person.timerAction;
   sim.start(person,path,'WALK_TO_WORK','work');
   sim.log('MilitaryCrewTransferred',person,{fromLotId:from,toLotId:target.id});
  }
  sim.peopleGroupClock=-1;
  plan.status='跨軍營調派 '+missing+' 人前往報到，抵達後編組'+D.TYPES[plan.kind].name;
  return;
 }
}
function automaticForces(sim){const s=ensure(sim);if(sim.clock<s.automatic.nextCheck)return;s.automatic.nextCheck=sim.clock+5;s.policy.autoDefense=true;
const army=sim.city.s.lots.filter(l=>l.type==='barracks'&&open(l)),counts=new Map();for(const u of s.units)if(inService(u))counts.set(u.depotId,(counts.get(u.depotId)||0)+1);army.sort((a,b)=>(counts.get(a.id)||0)-(counts.get(b.id)||0)||a.id-b.id);
const status=[];
let airMuster;
let supplyMuster;
if(root.BayfrontMode?.get(sim.city)==='war'){
 const interceptors=s.units.filter(u=>inService(u)&&D.TYPES[u.kind]?.air&&D.TYPES[u.kind].antiAir);
 if(interceptors.length){
  status.push('空軍：'+interceptors.filter(u=>u.flightQualified!==false&&u.state!=='BOARDING').length+' 架防空戰機已完訓／'+interceptors.length+' 架已編組');
 }else if(!airfieldOpen(sim))status.push('空軍：等待軍用機場完工開放');
 else{
  const candidates=army.map(base=>({base,count:availableMilitary(sim,base).length}));
  candidates.sort((a,b)=>b.count-a.count);
  const base=candidates[0]?.base;
  if(base)airMuster=branchMuster(sim,base,'fighter',s);
  status.push('空軍：'+(airMuster?.status||'等待軍營與合格乘員'));
 }
 const navy=sim.city.s.lots.filter(l=>l.type==='navalbase'&&open(l));
 assembleFirstNavalCrew(sim,navy,s);
 for(const base of navy)status.push('海軍基地（'+base.x+'，'+base.y+'）：'+navalPlan(sim,base,s));
 if(!navy.length&&sim.city.s.terrain?.regionalRiver)status.push('海軍：等待河防海軍基地完工開放');
 const munitions=D.munitionsLots(sim);
 if(munitions.length&&!s.units.some(u=>inService(u)&&D.TYPES[u.kind]?.support==='supply')){
  const stocked=munitions.find(l=>(D.arsenalStock(l).ammo||0)>=1||(D.arsenalStock(l).missiles||0)>=1);
  const base=army.find(l=>availableMilitary(sim,l).length);
  if(stocked&&base){
   supplyMuster=branchMuster(sim,base,'ammotruck',s);
   if(supplyMuster.unit){
    supplyMuster.unit.cargo=0;
    supplyMuster.unit.cargoMissiles=0;
   }
  }
  status.push('軍需補給：'+(supplyMuster?.status||(stocked?'等待軍營合格乘員':'等待彈藥供應點備貨')));
 }
}
const commissioned=new Set([airMuster?.unit?.depotId,supplyMuster?.unit?.depotId]);
const remaining=army.filter(l=>!commissioned.has(l.id));
s.automatic.plans=remaining.map(l=>militaryPlan(sim,l,s));
consolidateMilitaryCrew(sim,remaining,s.automatic.plans,s.budget.balance);
for(const p of s.automatic.plans){const l=sim.lot(p.depotId);status.push('軍營（'+l.x+'，'+l.y+'）：'+p.status);}
s.automatic.status=status.join('；')||'需先興建軍營';
for(const l of sim.city.s.lots.filter(l=>l.type==='police'&&open(l))){for(let cars=s.units.filter(u=>u.side==='player'&&u.depotId===l.id&&u.kind==='patrol'&&!['DISABLED','RETIRED'].includes(u.state)).length;cars<3;cars++){const free=O.staff(sim,l).filter(p=>!p.defenseUnitId&&!p.civicTaskId&&!p.safetyTask&&!p.patrolTask&&!p.opsTask);if(free.length<cars+2)break;if(!sim.city.deployDefenseUnit(l.id,'patrol').ok)break;}}
const enemies=s.units.some(u=>u.side==='neighbor'&&u.hp>0&&!['DISABLED','RETIRED','EXITED'].includes(u.state)&&D.actor(sim,u)?.x>=0);
if(!enemies)for(const u of s.units.filter(u=>u.side==='player'&&u.kind==='patrol'&&u.state==='READY'&&!u.exerciseId&&!u.prisonerId&&sim.clock>=(u.nextRoutinePatrol||0))){const targets=sim.city.s.lots.filter(l=>open(l)&&l.id!==u.depotId);if(!targets.length)continue;const l=targets[(u.routineIndex||0)%targets.length];u.routineIndex=(u.routineIndex||0)+1;u.nextRoutinePatrol=sim.clock+120;if(D.routeUnit(sim,u,front(l),'policy_patrol',[l.id])){u.routineLotId=l.id;u.mission='guard';}}
}

const beginTrip=Simulation.prototype.beginTrip;Simulation.prototype.beginTrip=function(p){const job=this.lot(p.jobId),home=this.lot(p.homeId);if(home&&['school','highschool','university'].includes(job?.type)){const route=this.plan(door(home),door(job),'walk',[home.id,job.id]);if(route){p.schoolCommuteDuration=route.reduce((n,e)=>n+e.length,0)/1.1+5;const phase=((this.clock%720)+720)%720,start=Math.floor(this.clock/720)*720+(phase>=480?960:240),departure=start-p.schoolCommuteDuration;if(this.clock<departure){p.nextDeparture=departure;return;}}}return beginTrip.call(this,p);};
const arrive=Simulation.prototype.arrive;Simulation.prototype.arrive=function(m){const done=m.onArrival;if(done==='policy_patrol'){m.onArrival=null;this.free(m);const s=ensure(this),u=s.units.find(u=>u.id===m.defenseUnitId),l=u&&this.lot(u.routineLotId);if(u){u.state='READY';m.state='DEFENSE_IDLE';if(l?.civic)l.civic.crime=Math.max(0,l.civic.crime-.5);this.log('AutomaticPolicePatrolArrived',m,{lotId:l?.id});}return;}const result=arrive.call(this,m);if(done==='work'&&m.state==='WORKING'){if(['school','highschool','university'].includes(this.lot(m.jobId)?.type)){const day=Math.floor(this.clock/720)*720;m.timer=Math.max(.05,day+480-this.clock);m.nextDeparture=Math.max(this.clock+60,day+960-(m.schoolCommuteDuration||30));}else{m.timer=240;m.nextDeparture=Math.max(m.nextDeparture||0,this.clock+300);}}return result;};
const step=Simulation.prototype.step;Simulation.prototype.step=function(dt){this.clock=this.city.s.time;ensure(this);if(!schoolOpen(this))for(const p of this.s.people.filter(p=>p.state==='USING_SERVICE'&&p.serviceVisit?.kind==='education')){const h=this.lot(p.homeId),ignore=[p.homeId,p.serviceVisit.lotId],route=h&&this.plan(p,door(h),'walk',ignore);p.nextServiceAt=this.clock+60;if(route)this.start(p,route,'WALK_SERVICE_HOME','ops_visit_home');else this.waitForWalk(p,h&&door(h),'WALK_SERVICE_HOME','ops_visit_home',ignore);this.log('SchoolDayEnded',p);}
step.call(this,dt);automaticForces(this);};
function attendanceStatus(sim,p,units){if(p.state==='HOME')return 'home';if(p.parkTrip||['shop','park'].includes(p.activity?.kind)||p.serviceVisit&&p.serviceVisit.kind!=='education')return 'leisure';if(p.combatWound||['MEDICAL_WAITING','DECEASED','DEFENSE_RECOVERY','DEFENSE_DETAINED','DEFENSE_SURRENDERED','IN_DEFENSE_CUSTODY'].includes(p.state))return 'unavailable';if(p.state==='NEEDS_REPLAN'||p.state==='DEFENSE_TRAINING_WAIT_ROUTE')return 'blocked';if(p.serviceVisit?.kind==='education'||p.defenseTraining&&p.state!=='DEFENSE_TRAINING_WAIT_ROUTE'||p.state==='DEFENSE_CLASS')return 'study';const u=p.defenseUnitId&&(units||new Map((sim.s.defense?.units||[]).map(u=>[u.id,u]))).get(p.defenseUnitId);if(u&&u.side==='player'&&!['DISABLED','RETIRED','EXITED'].includes(u.state))return 'military';if(['WORKING','FARM_WORK','HARBOR_OPERATOR','OPS_WORK','BUS_DRIVER'].includes(p.state)||p.opsTask||p.civicTaskId||p.safetyTask||p.patrolTask||p.serviceIncidentId||p.freightOrderId||['deliver','port-pickup'].includes(p.activity?.kind))return 'work';if(p.jobId&&(p.state.startsWith('WALK_')||['IN_CAR','BOARDING','ALIGHTING','WAIT_BUS','BUS_BOARDING','BUS_ALIGHTING','IN_BUS'].includes(p.state)))return 'commuting';return 'other';}
const summary=Simulation.prototype.summary;Simulation.prototype.summary=function(){const out=summary.call(this),counts={work:0,military:0,study:0,commuting:0,home:0,leisure:0,unavailable:0,blocked:0,other:0},units=new Map((this.s.defense?.units||[]).map(u=>[u.id,u]));for(const p of this.s.people)if(!p.external&&!p.deceased&&p.state!=='HOME_REMOVED'&&(!p.arrivalMode||p.settled))counts[attendanceStatus(this,p,units)]++;out.attendanceBreakdown=counts;out.attending=counts.work+counts.military+counts.study+counts.commuting;out.notAttending=out.population-out.attending;return out;};
root.BayfrontCityPolicy={ensure,militaryFundingRate,allocatePeriodFunds,attendanceStatus,schoolOpen,clockLabel,automaticForces,musterPlan:militaryPlan,needsFirstNavalCrew,ARMY_COMPOSITION,SUPPORT_KINDS};if(typeof module!=='undefined')module.exports=root.BayfrontCityPolicy;
})(typeof globalThis!=='undefined'?globalThis:this);
