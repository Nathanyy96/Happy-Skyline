/* One city, one treasury: municipal administration and save upgrades. */
(function(root){'use strict';
const D=root.BayfrontDevelopment||(typeof require==='function'?require('./development.js'):null),F=root.BayfrontFine,{GameCity,Simulation,door}=root.BayfrontSimulation,{CAT}=root.Bayfront;
const T=root.BayfrontTerrain||(typeof require==='function'?require('./terrain.js'):null);
const PRIVATE=new Set(['com','food','entertainment','ind','foodfactory','heavy','tech','office','autofactory','cardealer','farm','orchard','livestock','chemicalplant','gunfactory','motorpool','riverport']);
const PUBLIC=new Set(Object.keys(CAT).filter(t=>['civic','utility','transport','park'].includes(CAT[t].group)));
const cents=n=>Math.round(n*100)/100,copy=o=>JSON.parse(JSON.stringify(o));
function ensure(city){const m=city.s.municipal??={version:1,period:60,nextSettlement:Math.floor(city.s.time/60+1)*60,tax:{property:.3,income:8,business:5},ledger:[],history:[],totals:{income:0,expense:0},current:{income:0,expense:0,items:{}},arrears:0,arrearsBySource:{},arrearsHistory:[],policy:{services:true},migration:null};if(m.fiscalVersion!==2){m.fiscalVersion=2;m.utilityMeters={};m.utilityTariff={power:.012,water:.018,sewage:.01};m.publicWageRate=.35;}return m;}
function entry(city,amount,kind,label,detail={}){const m=ensure(city);amount=cents(amount);if(!amount)return;m.ledger.push({time:city.s.time,amount,kind,label,...detail});if(m.ledger.length>600)m.ledger.shift();m.totals[kind]+=amount;m.current[kind]+=amount;const key=kind+':'+label;m.current.items[key]=cents((m.current.items[key]||0)+amount);}
function debtSources(city){const m=ensure(city);m.arrearsBySource??={};m.arrearsHistory??=[];const known=cents(Object.values(m.arrearsBySource).reduce((n,x)=>n+x,0)),missing=cents(m.arrears-known);if(missing>0)m.arrearsBySource['既有存檔欠款（無歷史來源）']=cents((m.arrearsBySource['既有存檔欠款（無歷史來源）']||0)+missing);return m;}
function debtEvent(city,event){const m=ensure(city);m.arrearsHistory.push({time:city.s.time,...event});if(m.arrearsHistory.length>300)m.arrearsHistory.shift();}
function accrueArrears(city,amount,label,detail={}){amount=cents(amount);if(!(amount>0))return;const m=debtSources(city),source=label+(detail.lotId?' #'+detail.lotId:'');m.arrears=cents(m.arrears+amount);m.arrearsBySource[source]=cents((m.arrearsBySource[source]||0)+amount);m.current.arrearsAdded=cents((m.current.arrearsAdded||0)+amount);debtEvent(city,{kind:'新增',source,amount,...detail});}
function repayArrears(city,amount){const m=debtSources(city);let left=cents(Math.min(amount,m.arrears));const total=left;for(const source of Object.keys(m.arrearsBySource)){const paid=Math.min(left,m.arrearsBySource[source]);if(paid>0){m.arrearsBySource[source]=cents(m.arrearsBySource[source]-paid);left=cents(left-paid);debtEvent(city,{kind:'清償',source,amount:paid});if(!m.arrearsBySource[source])delete m.arrearsBySource[source];}if(!left)break;}m.arrears=cents(Math.max(0,m.arrears-total));m.current.arrearsRepaid=cents((m.current.arrearsRepaid||0)+total);}
function collect(city,payer,amount,label,detail={}){const R=root.BayfrontResearch;if(R&&label&&label.includes('稅'))amount=amount*R.taxMultiplier(city);const paid=Math.min(Math.max(0,payer.cash),Math.max(0,cents(amount)));if(paid){payer.cash=cents(payer.cash-paid);city.s.funds=cents(city.s.funds+paid);entry(city,paid,'income',label,detail);}return paid;}
function outside(city){const d=D.ensure(city);return {get cash(){return d.externalCash},set cash(v){d.externalCash=v}};}
function capital(city,account,amount,label){const bank=outside(city),paid=Math.min(bank.cash,amount);bank.cash=cents(bank.cash-paid);account.cash=cents((account.cash||0)+paid);D.ensure(city).ledger.push({time:city.s.time,amount:paid,reason:label});}
function ensureCompany(city,lot){
 if(!PRIVATE.has(lot.type)||lot.company)return;
 lot.company={cash:0,stock:[],line:'sedan',progress:0,materials:0};
 capital(city,lot.company,30000,'企業股東資金');
}
function privateAccounts(city){const d=D.ensure(city);for(const l of city.s.lots){ensureCompany(city,l);for(const p of city.sim.s.people.filter(p=>!p.external&&p.homeId===l.id)){if(!p.wallet){p.wallet={cash:0};capital(city,p.wallet,6000,'既有居民開帳存款');}if(p.settled==null)p.settled=true;}}
}
function addOpeningRoad(city,profile,a,b){const p=city.planRoad(profile,a,b);if(!p.ok&&p.reason!=='市庫不足')return null;const r={id:city.s.nextId++,profile,a:p.a,b:p.b,external:true};city.s.roads.push(r);city.rebuild();return r;}
function connectOutside(city){const d=D.ensure(city);let roads=city.s.roads.filter(r=>F.PROFILES[r.profile]?.lanes&&r.a.y===r.b.y),road=roads.find(r=>Math.min(r.a.x,r.b.x)<=5&&Math.max(r.a.x,r.b.x)>10);
if(!road){for(const target of roads.slice().sort((a,b)=>Math.min(a.a.x,a.b.x)-Math.min(b.a.x,b.b.x))){const x=Math.min(target.a.x,target.b.x);if(x<=5)continue;road=addOpeningRoad(city,'twoway',{x:3,y:target.a.y},{x,y:target.a.y});if(road)break;}}
if(!road&&!city.s.roads.length){road=addOpeningRoad(city,'fourlane',{x:5,y:80},{x:128,y:80});}
if(!road){d.connectionStatus='沒有可保留既有建築的聯外走廊；請把道路延伸到西側邊界';return false;}road.external=true;const lanes=city.sim.network.lanes.filter(l=>l.road.id===road.id&&l.mode==='car'),find=dir=>{const lane=lanes.filter(l=>l.dir===dir).sort((a,b)=>Math.abs(a.offset)-Math.abs(b.offset))[0];return lane&&[...lane.nodes.values()].map(id=>city.sim.network.nodes.get(id)).sort((a,b)=>a.x-b.x)[0];},a=find(1),b=find(-1);if(!a||!b){d.connectionStatus='聯外道路缺少雙向車道';return false;}d.port={entry:{x:a.x,y:a.y},exit:{x:b.x,y:b.y},roadId:road.id};d.connectionStatus='對外雙向道路已連接';return true;}
// Older halls were planned on a 12x10 m parcel. Give them the current civic footprint
// once, centred on the same block, but only when no lot or road occupies the extra land.
function expandHall(city){const want=F.LOTS.hall;for(const l of city.s.lots.filter(l=>l.type==='hall')){if((l.rotation||0)%2)continue;if(l.w>=want[0]&&l.h>=want[1])continue;const rect={x:Math.round(l.x+(l.w-want[0])/2),y:Math.round(l.y+(l.h-want[1])/2),w:want[0],h:want[1]};const fits=city.validRect(rect)&&!city.s.lots.some(q=>q!==l&&F.overlap(rect,F.bounds(q)))&&!city.s.roads.some(r=>F.overlap(rect,city.roadRect(r)));if(!fits)continue;l.x=rect.x;l.y=rect.y;l.w=want[0];l.h=want[1];l.layoutVersion=3;l.modelVersion=3;city.rebuild();}}
function adopt(city){T.expand(city);expandHall(city);const fresh=!city.s.municipal,m=ensure(city),d=D.ensure(city);d.enabled=true;privateAccounts(city);for(const person of city.sim.s.people)rememberWageEmployer(city,person);if(fresh||!d.port||!city.s.roads.some(r=>r.external))connectOutside(city);city.sim.updateWorld();m.enabled=true;correctExternalRoadCharges(city);debtSources(city);return city;}
const Base=F.FineCity;
class UnifiedCity extends Base{constructor(saved){super(saved);adopt(this);}}
F.FineCity=UnifiedCity;
const remove=GameCity.prototype.remove;GameCity.prototype.remove=function(kind,id){if(kind==='road'&&this.s.roads.find(r=>r.id===id)?.external){this.lastMunicipalNotice='聯外道路為城市出入口，不能直接拆除';return false;}return remove.call(this,kind,id);};
const originalPlanLot=GameCity.prototype.planLot;const constructionCosts={res:900,highres:12000,com:2000,food:1800,entertainment:3500,ind:5000,foodfactory:4500,heavy:11000,tech:10000,office:6500};GameCity.prototype.planLot=function(type,x,y,rotation=0,options={}){const p=originalPlanLot.call(this,type,x,y,rotation,options);if(this.s.municipal?.enabled&&constructionCosts[type]){p.cost=constructionCosts[type];if(p.ok&&!options.privateConstruction&&p.cost>this.s.funds){p.ok=false;p.reason='市庫不足';}}return p;};
GameCity.prototype.setTax=function(kind,value){if(!Object.hasOwn(ensure(this).tax,kind)||!Number.isFinite(Number(value)))return false;const max=kind==='property'?2:25;ensure(this).tax[kind]=Math.max(0,Math.min(max,Number(value)));return true;};
GameCity.prototype.setFacilityOpen=function(id,open){const l=this.sim.lot(id);if(!l||!(PUBLIC.has(l.type)||PRIVATE.has(l.type)||l.type==='harbor'))return false;if(open&&l.warDamage?.disabled){this.lastMunicipalNotice='戰損設施需要軍方實際修復後才能恢復營運';return false;}l.municipalClosed=!open;return true;};
for(const method of ['buildRoad','buildLot','buildBusStop']){const original=GameCity.prototype[method];GameCity.prototype[method]=function(...args){const before=this.s.funds,result=original.apply(this,args),spent=cents(before-this.s.funds);if(result.ok&&spent>0&&this.s.municipal?.enabled){const d=D.ensure(this);d.externalCash=cents(d.externalCash+spent);const m=ensure(this);m.capitalSpent=cents((m.capitalSpent||0)+spent);m.ledger.push({time:this.s.time,kind:'capital',amount:spent,label:method==='buildRoad'?'道路建造':method==='buildBusStop'?'站點建造':'手動建築'});}return result;};}
function correctExternalRoadCharges(city){const m=ensure(city);if(m.roadFundingVersion===1)return;const perPeriod=cents(city.s.roads.filter(r=>r.external).reduce((n,r)=>n+Math.hypot(r.a.x-r.b.x,r.a.y-r.b.y)*F.PROFILES[r.profile].width*.003,0)),records=new Map();for(const h of m.history){const paid=h.items?.['expense:道路維護']||0;if(paid>0)records.set(h.time,Math.min(paid,perPeriod));}for(const e of m.ledger)if(e.kind==='expense'&&e.label==='道路維護'&&e.amount>0)records.set(e.time,Math.min(e.amount,perPeriod));let refund=0;const bank=outside(city);for(const [time,estimated]of records){const amount=cents(Math.min(estimated,bank.cash));if(!amount)continue;bank.cash=cents(bank.cash-amount);city.s.funds=cents(city.s.funds+amount);refund=cents(refund+amount);const h=m.history.find(h=>h.time===time);if(h){h.items['expense:道路維護']=cents(h.items['expense:道路維護']-amount);h.expense=cents(h.expense-amount);h.net=cents(h.net+amount);h.externalRoadRefund=amount;}const e=m.ledger.find(e=>e.kind==='expense'&&e.label==='道路維護'&&e.time===time);if(e){e.originalAmount=e.amount;e.amount=cents(e.amount-amount);e.externalRoadRefund=amount;}if(time>(m.history.at(-1)?.time??-1)){m.current.expense=cents(m.current.expense-amount);m.current.items['expense:道路維護']=cents((m.current.items['expense:道路維護']||0)-amount);}}m.totals.expense=cents(Math.max(0,m.totals.expense-refund));m.roadFundingVersion=1;m.externalRoadRefund=refund;if(refund)m.ledger.push({time:city.s.time,kind:'correction',amount:refund,label:'退還可追溯的聯外道路維護費'});}
GameCity.prototype.financeStatus=function(){const m=ensure(this),last=m.history.at(-1);return {funds:this.s.funds,tax:copy(m.tax),utilityTariff:copy(m.utilityTariff),publicWageRate:m.publicWageRate,unpaidPublicWages:unpaidWages(this),current:copy(m.current),last:last?copy(last):null,history:copy(m.history),totals:copy(m.totals),capitalSpent:m.capitalSpent||0,externalRoadRefund:m.externalRoadRefund||0,externalRoads:this.s.roads.filter(r=>r.external).length,arrears:m.arrears,arrearsBySource:copy(m.arrearsBySource||{}),arrearsHistory:copy(m.arrearsHistory||[]),nextSettlement:m.nextSettlement,period:m.period,administration:this.s.lots.some(l=>l.type==='hall')?'市政府':'臨時行政處',connection:D.ensure(this).connectionStatus,port:D.ensure(this).port,migration:m.migration};};
function recordTransfer(city,from,to,amount,reason,detail){if(!city.s.municipal?.enabled)return;if(['建築許可費','車輛銷售稅'].includes(reason))entry(city,amount,'income',reason,detail);if(reason==='工作薪資')withholdIncomeTax(city,to,amount,detail);}
function withholdIncomeTax(city,wallet,gross,detail={}){const m=ensure(city);m.incomeTaxCarry??={};const key=detail.personId??'unknown',raw=gross*m.tax.income/100+(m.incomeTaxCarry[key]||0),due=Math.floor((raw+1e-9)*100)/100;m.incomeTaxCarry[key]=raw-due;return collect(city,wallet,due,'薪資所得稅',detail);}
function assessed(l){if(['res','highres'].includes(l.type))return l.type==='res'?900:9000;if(!PRIVATE.has(l.type))return 0;return Math.max(l.type==='ind'?9000:6000,(CAT[l.type]?.cost||0)*2);}
// Bills follow settled households and delivered utility volumes, never rendered agents.
function residents(city,l){return city.sim.s.people.filter(p=>p.homeId===l.id&&!p.external&&!p.deceased&&p.settled&&p.state!=='HOME_REMOVED');}
function adults(people){return people.filter(p=>p.wallet&&(p.ageYears==null||p.ageYears>=18));}
function pooled(city,people,due,label,detail){const payers=adults(people);let left=cents(due);for(let i=0;i<payers.length;i++){const p=payers[i],available=Math.max(0,p.wallet.cash-100),target=left/(payers.length-i),paid=collect(city,{get cash(){return available},set cash(v){p.wallet.cash=cents(p.wallet.cash-(available-v));}},target,label,{...detail,personId:p.id});left=cents(left-paid);}for(const p of payers){if(left<=0)break;const available=Math.max(0,p.wallet.cash-100),paid=collect(city,{get cash(){return available},set cash(v){p.wallet.cash=cents(p.wallet.cash-(available-v));}},left,label,{...detail,personId:p.id});left=cents(left-paid);}return cents(due-left);}
function householdBill(city,l,amount,label){const people=residents(city,l),groups=new Map();for(const p of people){const key=p.familyId??'legacy';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p);}let paid=0,left=cents(amount),remaining=people.length;for(const members of groups.values()){const due=cents(left*members.length/remaining);paid+=pooled(city,members,due,label,{lotId:l.id,familyId:members[0].familyId});left=cents(left-due);remaining-=members.length;}return cents(paid);}
function residentialValue(city,l){const count=residents(city,l).length;return !count?0:l.type==='res'?6000:120000*Math.min(1,count/80);}
function meterUtilities(city,l,usage){if(!city.s.municipal?.enabled||(!l.company&&!['res','highres'].includes(l.type)))return;const m=ensure(city),meter=m.utilityMeters[l.id]??={power:0,water:0,sewage:0};for(const key of ['power','water','sewage'])meter[key]+=Math.max(0,usage[key]||0);}
function utilityBills(city){const m=ensure(city);for(const [id,usage]of Object.entries(m.utilityMeters)){const l=city.sim.lot(Number(id));if(!l)continue;const due=cents(Object.entries(usage).reduce((n,[key,units])=>n+units*m.utilityTariff[key],0));const paid=l.company?collect(city,l.company,due,'工商水電污水費',{lotId:l.id}):householdBill(city,l,due,'住宅水電污水費');m.current.utilityBilled=cents((m.current.utilityBilled||0)+due);m.current.utilityUncollected=cents((m.current.utilityUncollected||0)+due-paid);}m.utilityMeters={};}
function wageRate(city,l){return (!l||l.company?.cash!=null)?.8:ensure(city).publicWageRate;}
function publicWages(city,person){
 const accrued=person.wageAccrued||0;
 const employer=person.wageEmployerId??person.jobId??person.previousJobId;
 return employer!=null&&(person.wageEmployerPublic??!city.sim.lot(employer)?.company)?accrued:0;
}
function unpaidWages(city){
 return cents(city.sim.s.people.reduce((sum,p)=>sum+(!p.external?publicWages(city,p)+(p.priorWages||[]).reduce((amount,debt)=>amount+(debt.public?debt.amount:0),0):0),0));
}
function rememberWageEmployer(city,person){
 if(person.wageEmployerId!==undefined||!(person.wageAccrued>0))return;
 const id=person.jobId??person.previousJobId??null;
 if(id==null)return;
 const employer=city.sim.lot(id);
 person.wageEmployerId=id;
 person.wageEmployerPublic=!!employer&&!employer.company;
}
function earnWage(city,person,employer,amount){
 rememberWageEmployer(city,person);
 const employerId=employer?.id??null,isPublic=!employer?.company;
 if(person.wageEmployerId!==undefined&&(person.wageEmployerId!==employerId||person.wageEmployerPublic!==isPublic)&&person.wageAccrued>0){
  const debts=person.priorWages??=[];
  let debt=debts.find(record=>record.employerId===person.wageEmployerId&&record.public===person.wageEmployerPublic);
  if(!debt){debt={employerId:person.wageEmployerId,public:person.wageEmployerPublic,amount:0};debts.push(debt);}
  debt.amount+=person.wageAccrued;
  person.wageAccrued=0;
 }
 person.wageEmployerId=employerId;
 person.wageEmployerPublic=isPublic;
 person.wageAccrued=(person.wageAccrued||0)+amount;
}
function payWages(city,sim,person,publicOnly){
 if(person.external||!person.wallet)return;
 const employerId=person.wageEmployerId??person.jobId??person.previousJobId;
 const accrued={employerId,public:person.wageEmployerPublic??!sim.lot(employerId)?.company,amount:person.wageAccrued||0};
 for(const debt of [...(person.priorWages||[]),accrued]){
  if(debt.public!==publicOnly||debt.employerId==null||debt.amount<.01)continue;
  const lot=sim.lot(debt.employerId);
  const balance=publicOnly?city.s.funds:lot?.company?.cash||0;
  const amount=Math.floor((Math.min(debt.amount,balance)+1e-9)*100)/100;
  if(amount<=0)continue;
  if(publicOnly){
   city.s.funds=cents(city.s.funds-amount);
   entry(city,amount,'expense',lot?.type==='maintenance'?'道路養護出勤薪資':'公共人員薪資',{lotId:debt.employerId,personId:person.id});
   if(lot?.type==='maintenance')lot.operations.paidWages=cents((lot.operations.paidWages||0)+amount);
  }else lot.company.cash=cents(lot.company.cash-amount);
  person.wallet.cash=cents(person.wallet.cash+amount);
  debt.amount=Math.max(0,debt.amount-amount);
  withholdIncomeTax(city,person.wallet,amount,{lotId:debt.employerId,personId:person.id});
 }
 if(person.priorWages)person.priorWages=person.priorWages.filter(debt=>debt.amount>=.01);
 person.wageAccrued=accrued.amount;
}
function settle(city){const m=ensure(city);utilityBills(city);for(const l of city.s.lots){if(l.construction)continue;const residential=['res','highres'].includes(l.type),tax=cents((residential?residentialValue(city,l):assessed(l))*m.tax.property/100);if(!tax)continue;const paid=l.company?collect(city,l.company,tax,'工商房產稅',{lotId:l.id}):householdBill(city,l,tax,'住宅房產稅');m.current.propertyAssessed=cents((m.current.propertyAssessed||0)+tax);m.current.propertyUncollected=cents((m.current.propertyUncollected||0)+tax-paid);}

if(m.arrears>0&&city.s.funds>0){const repaid=Math.min(city.s.funds,m.arrears);city.s.funds=cents(city.s.funds-repaid);repayArrears(city,repaid);entry(city,repaid,'expense','清償營運欠款');const supplier=outside(city);supplier.cash=cents(supplier.cash+repaid);}const costs=[];for(const l of city.s.lots.filter(l=>(PUBLIC.has(l.type)||l.type==='harbor')&&l.type!=='maintenance'&&!l.construction&&!l.municipalClosed)){const cost=l.type==='gateway'?12:(CAT[l.type]?.upkeep||0)*.12;costs.push([CAT[l.type].name+'營運',cost,l.id]);}if(!city.s.lots.some(l=>l.type==='hall'&&!l.municipalClosed))costs.push(['臨時行政費',8]);for(const [label,cost,lotId]of costs){const due=cents(cost),paid=Math.min(Math.max(0,city.s.funds),due);city.s.funds=cents(city.s.funds-paid);entry(city,paid,'expense',label);const supplier=outside(city);supplier.cash=cents(supplier.cash+paid);accrueArrears(city,due-paid,label,{lotId,due,paid});}
const result={time:city.s.time,income:cents(m.current.income),expense:cents(m.current.expense),net:cents(m.current.income-m.current.expense),items:copy(m.current.items),funds:city.s.funds,arrears:m.arrears,arrearsAdded:cents(m.current.arrearsAdded||0),arrearsRepaid:cents(m.current.arrearsRepaid||0),utilityBilled:cents(m.current.utilityBilled||0),utilityUncollected:cents(m.current.utilityUncollected||0),propertyAssessed:cents(m.current.propertyAssessed||0),propertyUncollected:cents(m.current.propertyUncollected||0)};result.unpaidPublicWages=unpaidWages(city);result.wageLiabilityChange=cents(result.unpaidPublicWages-(m.lastUnpaidPublicWages||0));m.lastUnpaidPublicWages=result.unpaidPublicWages;result.recurringIncome=cents(Object.entries(result.items).filter(([key])=>key.startsWith('income:')&&!['income:建築許可費','income:車輛銷售稅'].includes(key)).reduce((n,[,v])=>n+v,0));result.recurringExpense=cents(result.expense-(result.items['expense:清償營運欠款']||0)-(result.items['expense:市政服務增購車輛']||0)+result.arrearsAdded+result.wageLiabilityChange);result.operatingNet=cents(result.recurringIncome-result.recurringExpense);result.militaryAllocation=root.BayfrontCityPolicy?.allocatePeriodFunds(city,result.operatingNet)||0;result.funds=city.s.funds;m.history.push(result);if(m.history.length>24)m.history.shift();m.current={income:0,expense:0,items:{}};city.sim.log('MunicipalSettlement',null,result);
}
const routePlan=Simulation.prototype.plan;Simulation.prototype.plan=function(a,b,mode='walk',ignore=[],tag='access',blocked=null,limit){return routePlan.call(this,a,b,mode,ignore,tag,blocked,limit??(this.city.s.municipal&&mode==='car'?24:8));};
const checkout=Simulation.prototype.checkout;
Simulation.prototype.checkout=function(c){if(!this.city.s.municipal?.enabled)return checkout.call(this,c);const before=this.s.receipts.length,p=this.person(c.personId);checkout.call(this,c);if(this.s.receipts.length>before){const receipt=this.s.receipts.at(-1),paid=Math.min(p?.wallet?.cash||0,receipt.amount),unpaid=cents(receipt.amount-paid);if(p?.wallet)p.wallet.cash=cents(p.wallet.cash-paid);this.city.s.funds=cents(this.city.s.funds-unpaid);this.city.s.parkingRevenue=cents(this.city.s.parkingRevenue-unpaid);const lot=this.lot(receipt.parkingId);if(lot)lot.revenue=cents(lot.revenue-unpaid);receipt.unpaid=unpaid;receipt.amount=paid;}};
const oldStep=Simulation.prototype.step;
Simulation.prototype.step=function(dt){const parking=this.city.s.parkingRevenue||0,rescues=this.s.rescueReceipts?.length||0;oldStep.call(this,dt);const m=this.city.s.municipal;if(!m?.enabled)return;const city=this.city;if(city.s.parkingRevenue>parking)entry(city,city.s.parkingRevenue-parking,'income','停車收入');for(const r of (this.s.rescueReceipts||[]).slice(rescues)){const p=this.person(this.car(r.vehicleId)?.personId),paid=Math.min(p?.wallet?.cash||0,r.amount);if(p?.wallet)p.wallet.cash=cents(p.wallet.cash-paid);city.s.funds=cents(city.s.funds-(r.amount-paid));r.unpaid=cents(r.amount-paid);r.amount=paid;entry(city,r.amount,'income','道路救援費');}for(const p of this.s.people){if(p.external||p.state!=='WORKING')continue;const l=this.lot(p.jobId);if(root.BayfrontOperations&&l?.type==='office'&&(p.education||0)<2)continue;if(!l?.company||l.municipalClosed||l.company.tradeMode==='physical'||!PRIVATE.has(l.type)||['autofactory','cardealer'].includes(l.type))continue;l.company.contractWork=(l.company.contractWork||0)+dt;while(l.company.contractWork>=20){l.company.contractWork-=20;const gross=Math.min(outside(city).cash,l.type==='ind'?220:160);if(gross<=0)break;const bank=outside(city);bank.cash=cents(bank.cash-gross);l.company.cash=cents(l.company.cash+gross);l.company.completedOrders=(l.company.completedOrders||0)+1;collect(city,l.company,gross*m.tax.business/100,'企業營業稅',{lotId:l.id});this.log('ExternalContractCompleted',null,{lotId:l.id,amount:gross,orders:l.company.completedOrders});}}
if(this.clock>=m.nextSettlement-1e-8){m.nextSettlement+=m.period;settle(city);}
};
// Old map and current map share world coordinates; only conflicting legacy parcels move.
function mergeSaved(fine,old){if(!old)return fine?new UnifiedCity(fine):createNew();const converted=F.BaseFineCity.migrate(old).s;if(!fine){const c=new UnifiedCity(converted);ensure(c).migration={source:'bayfront-v2',roads:converted.roads.length,lots:converted.lots.length};return c;}const c=new UnifiedCity(fine),report={source:'bayfront-v2 + bayfront-fine-v3',roads:0,lots:0,relocated:0,pending:[],openingLegacyFunds:old.funds};const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
for(const r of converted.roads){if(c.s.roads.some(q=>q.a.x===r.a.x&&q.a.y===r.a.y&&q.b.x===r.b.x&&q.b.y===r.b.y))continue;const rect=c.roadRect(r);if(!c.validRect(rect)||c.s.lots.some(l=>overlap(rect,F.bounds(l))))continue;c.s.roads.push({...r,id:c.s.nextId++});report.roads++;}c.rebuild();
for(const lot of converted.lots){if(c.s.lots.some(l=>l.type===lot.type&&l.x===lot.x&&l.y===lot.y))continue;const fits=l=>{const b=F.bounds(l);return c.validRect(b)&&!c.s.lots.some(q=>overlap(b,F.bounds(q)))&&!c.s.roads.some(r=>overlap(b,c.roadRect(r)));};let next={...lot,id:c.s.nextId};if(!fits(next)){let found=null;for(let radius=3;radius<=36&&!found;radius+=3)for(let dy=-radius;dy<=radius&&!found;dy+=3)for(let dx=-radius;dx<=radius;dx+=3){const p={...next,x:lot.x+dx,y:lot.y+dy};if(fits(p)){found=p;break;}}if(!found){report.pending.push({type:lot.type,x:lot.x,y:lot.y});continue;}next=found;report.relocated++;}c.s.nextId++;c.s.lots.push(next);report.lots++;}c.rebuild();privateAccounts(c);ensure(c).migration=report;connectOutside(c);return c;}
function load(storage,options){const canonical=storage.getItem('bayfront-city');if(canonical){try{return new UnifiedCity(JSON.parse(canonical));}catch(e){storage.setItem('bayfront-city-recovery',canonical);throw e;}}const fine=storage.getItem('bayfront-fine-v3'),old=storage.getItem('bayfront-v2');const c=fine||old?mergeSaved(fine?JSON.parse(fine):null,old?JSON.parse(old):null):createNew(undefined,options);if(fine||old)storage.setItem('bayfront-city',F?.compactSave?F.compactSave(c.serialize()):c.serialize());return c;}
function createNew(seed,options){return new UnifiedCity(T.blankState(seed,options));}
root.BayfrontMunicipal={ensureCompany,PUBLIC,createNew,UnifiedCity,adopt,ensure,connectOutside,recordTransfer,load,mergeSaved,settle,assessed,entry,accrueArrears,meterUtilities,wageRate,rememberWageEmployer,earnWage,payWages,residentialValue,withholdIncomeTax};if(typeof module!=='undefined')module.exports=root.BayfrontMunicipal;
})(typeof globalThis!=='undefined'?globalThis:this);
