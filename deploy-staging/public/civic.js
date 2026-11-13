/* Persistent civic service crews and demand. Renderers only observe this state. */
(function(root){'use strict';
const API=root.BayfrontSimulation||(typeof require==='function'?require('./rescue.js'):null);
if(typeof require==='function'&&!root.BayfrontRescue)require('./rescue.js');
const Fine=root.BayfrontFine,Core=root.Bayfront,Net=root.BayfrontNetwork;
const {Simulation,GameCity,door,front,edge}=API,{local}=Fine,{dist}=Net;
const FLEET={police:'police',fire:'fire',garbage:'garbage',recycle:'recycle',clinic:'ambulance',hospital:'ambulance',busdepot:'bus'};
const serviceDescriptions={police:'真實警員到班後駕警車出勤，抵達工作點才降低該建築治安需求。',fire:'到班消防人員駕車抵達並執行現場滅火，再返回消防局。',garbage:'收集一般垃圾，保留車內貨量，返場卸載並處理後才計入完成量。',recycle:'回收物獨立分流，由回收車收運、返場卸載並加工。',clinic:'到班醫護人員駕救護車接送真實居民，抵達診所後實際治療。',hospital:'派救護車接送真實病患，完成院內治療後由居民沿步道返家。'};for(const [type,description] of Object.entries(serviceDescriptions))Core.CAT[type].desc=description;
Core.CAT.busdepot={name:'公車調度站',icon:'B',group:'transport',cost:3600,staff:[2,0,0],use:[4,2,1],upkeep:120,desc:'實際司機到班後開行站點循環線；乘客步行候車、上車並在目的站下車。'};
Core.CAT.busstop={name:'公車站牌',icon:'B',group:'transport',cost:120,staff:[0,0,0],desc:'吸附到路邊；至少兩站組成有向車道可通行的循環線。'};
Fine.LOTS.busdepot=[16,18];Fine.LOTS.busstop=[1,2];
const bay=l=>l.type==='busdepot'?local(l,l.w-3,l.h-4):local(l,l.w-1,l.h-2.2),copy=x=>JSON.parse(JSON.stringify(x));
const world=Simulation.prototype.updateWorld,arrive=Simulation.prototype.arrive,timed=Simulation.prototype.timed,step=Simulation.prototype.step,view=Simulation.prototype.view;
function ensure(sim){return sim.s.civic??={version:1,nextTask:1,tasks:[],nextDemand:0,generatedGarbage:0,generatedRecyclable:0,importedGarbage:0,importedRecyclable:0,processedGarbage:0,processedRecyclable:0,completed:{police:0,fire:0,garbage:0,recycle:0,ambulance:0}};}
Simulation.prototype.recruitCivic=function(){for(const l of this.city.s.lots.filter(l=>FLEET[l.type])){if(this.s.people.some(p=>p.worker&&p.jobId===l.id))continue;const counts=new Map();for(const p of this.s.people)counts.set(p.jobId,(counts.get(p.jobId)||0)+1);const candidates=this.s.people.filter(p=>p.worker&&!p.hallGuard&&p.state==='HOME'&&!['academy','barracks'].includes(this.lot(p.jobId)?.type)&&(!root.BayfrontDefense||root.BayfrontDefense.eligibleForJob(p,l,this))&&(!p.jobId||!FLEET[this.lot(p.jobId)?.type]&&this.lot(p.jobId)?.type!=='rescue'||counts.get(p.jobId)>1));candidates.sort((a,b)=>(!!a.jobId)-(!!b.jobId)||dist(a,door(l))-dist(b,door(l)));const p=candidates[0];if(p){const previous=p.jobId;p.jobId=l.id;p.nextDeparture=Math.max(this.clock,p.nextDeparture||0);this.log('CivicJobAccepted',p,{jobId:l.id,previousJobId:previous});}}};
Simulation.prototype.updateWorld=function(){world.call(this);ensure(this);for(const l of this.city.s.lots){l.civic??={garbage:0,recyclable:0,crime:0,fire:0,damage:0,garbageStock:0,recycleStock:0,processed:0};if(!FLEET[l.type]||l.construction)continue;const role=FLEET[l.type];if(!this.s.vehicles.some(c=>c.depotId===l.id&&c.role===role)){const p=bay(l);this.s.vehicles.push({id:this.s.nextVehicle++,role,depotId:l.id,homeId:l.id,personId:null,driver:null,state:role==='bus'?'BUS_IDLE':'CIVIC_IDLE',phase:'parked',x:p.x,y:p.y,heading:l.rotation?-l.rotation*Math.PI/2:0,route:[],index:0,d:0,velocity:0,cargo:0,capacity:role==='bus'?16:40,length:role==='bus'?6.4:['fire','garbage','recycle'].includes(role)?3.8:2.8,passengers:[],taskId:null});}}for(const p of this.s.people)p.health??=100;this.recruitCivic();};
Simulation.prototype.civicTask=function(id){if(id==null)return undefined;const s=ensure(this);let m=s.taskIndex;if(!m||m.tasks!==s.tasks){m=s.taskIndex={tasks:s.tasks,map:new Map()};for(const t of s.tasks)m.map.set(t.id,t);}return m.map.get(id);};
Simulation.prototype.newCivicTask=function(role,lotId,personId=null){const s=ensure(this),existing=s.tasks.find(t=>t.role===role&&t.targetLotId===lotId&&t.patientId===personId&&!['CLOSED','CANCELED'].includes(t.state));if(existing)return existing;const t={id:'S'+s.nextTask++,role,targetLotId:lotId,patientId:personId,state:'WAITING',createdAt:this.clock,nextDispatchAt:0};s.tasks.push(t);if(s.taskIndex&&s.taskIndex.tasks===s.tasks)s.taskIndex.map.set(t.id,t);this.log('CivicRequestCreated',null,{civicTaskId:t.id,service:role,targetLotId:lotId,patientId:personId});return t;};
Simulation.prototype.reportFire=function(lotId){const l=this.lot(lotId);if(!l||['parking','busstop','park','bigpark'].includes(l.type))return {ok:false,reason:'請選擇一棟建築作為火災測試對象。'};l.civic.fire=Math.max(l.civic.fire,100);return {ok:true,task:this.newCivicTask('fire',l.id)};};
Simulation.prototype.reportCrime=function(lotId){const l=this.lot(lotId);if(!l)return {ok:false,reason:'找不到建築。'};l.civic.crime+=4;return {ok:true,task:this.newCivicTask('police',l.id)};};
Simulation.prototype.reportMedical=function(personId,natural=false){const p=this.person(personId);if(!p||!['HOME','WORKING'].includes(p.state))return {ok:false,reason:'急症測試請選擇在家或已到班的居民。'};const lot=this.lot(p.state==='HOME'?p.homeId:p.jobId);if(!lot)return {ok:false,reason:'居民所在建築已移除。'};p.medicalPause={state:p.state,timer:p.timer};delete p.timer;delete p.timerAction;p.state='MEDICAL_WAITING';if(!natural)p.health=20;p.velocity=0;const t=this.newCivicTask('ambulance',lot.id,p.id);p.medicalTaskId=t.id;return {ok:true,task:t};};
Simulation.prototype.addWaste=function(lotId,garbage=8,recyclable=6){const l=this.lot(lotId);if(!l)return {ok:false,reason:'找不到收運建築。'};garbage=Math.max(0,garbage);recyclable=Math.max(0,recyclable);l.civic.garbage+=garbage;l.civic.recyclable+=recyclable;const s=ensure(this);s.importedGarbage+=garbage;s.importedRecyclable+=recyclable;this.log('WasteTestAdded',null,{targetLotId:lotId,garbage,recyclable});return {ok:true};};
Simulation.prototype.dispatchCivic=function(t,vehicles=this.s.vehicles){if(this.clock<t.nextDispatchAt)return;t.nextDispatchAt=this.clock+5;const l=this.lot(t.targetLotId);if(!l){t.reason='目標建築已移除';return;}const scene=t.scenePoint||front(l);
 const nearby=vehicles.filter(c=>c.role===t.role&&c.state==='CIVIC_IDLE'&&!this.lot(c.depotId)?.municipalClosed).sort((a,b)=>dist(a,scene)-dist(b,scene));
 for(const c of nearby){const depot=this.lot(c.depotId),p=this.s.people.find(p=>p.jobId===c.depotId&&p.state==='WORKING'&&!p.civicTaskId&&!p.serviceIncidentId&&!p.wreckUnitId);if(!depot||!p)continue;const workPoint=t.role==='ambulance'?this.person(t.patientId):['garbage','recycle'].includes(t.role)?front(l):door(l);if(!workPoint)continue;const access=[depot.id,l.id,...(t.accessLots||[])],goal=scene;
 const route=this.plan(c,goal,'car',access,'civic:'+t.id)||this.emergencyRoute(c,goal,'car');
 const walk=this.plan(goal,workPoint,'walk',access)||this.emergencyRoute(goal,workPoint,'walk');const back=this.plan(goal,bay(depot),'car',access,'civic-back:'+t.id)||this.emergencyRoute(goal,bay(depot),'car');if(!route||!walk||!back){t.reason='沒有完整往返車道或工作步道';continue;}Object.assign(t,{state:'DISPATCHED',vehicleId:c.id,workerId:p.id,depotId:depot.id,workPoint:{x:workPoint.x,y:workPoint.y},workWalk:walk,dispatchedAt:this.clock,reason:null});c.taskId=t.id;c.state='CIVIC_PREPARING';c.personId=p.id;c.pendingCivicRoute=route;c.replanGoal=goal;c.accessLots=[l.id,depot.id];p.civicTaskId=t.id;p.civicVehicleId=c.id;p.savedCivicTimer=p.timer;delete p.timer;delete p.timerAction;this.start(p,[edge([p,c],'walk','civic-board')],'WALK_CIVIC_BOARD','civic_board_out');this.log('CivicDispatched',c,{civicTaskId:t.id,service:t.role,workerId:p.id,targetLotId:l.id});return;}t.reason??='等待車輛與實際到班員工';};
Simulation.prototype.returnCivic=function(t){const c=this.car(t.vehicleId),p=this.person(t.workerId);if(!c||!p)return;this.start(p,[edge([p,c],'walk','civic-return')],'WALK_CIVIC_RETURN','civic_board_back');t.state='RETURNING';};
Simulation.prototype.resumeCivicWorker=function(t){const c=this.car(t.vehicleId),p=this.person(t.workerId);if(c){c.state='CIVIC_IDLE';c.taskId=null;c.driver=null;c.personId=null;delete c.replanGoal;c.accessLots=[];}if(p){p.state='WORKING';p.timer=Math.max(.05,p.savedCivicTimer||1);p.timerAction='finish_work';delete p.savedCivicTimer;delete p.civicTaskId;delete p.civicVehicleId;}if(t.role!=='ambulance'){t.state='CLOSED';t.closedAt=this.clock;ensure(this).completed[t.role]++;}this.log('CivicCrewReturned',c,{civicTaskId:t.id,service:t.role});};
Simulation.prototype.arrive=function(m){const done=m.onArrival;
 if(done==='work'&&FLEET[this.lot(m.jobId)?.type]){arrive.call(this,m);m.timer=600;return;}
 if(!done?.startsWith('civic_'))return arrive.call(this,m);
 const t=this.civicTask(m.role?m.taskId:m.civicTaskId??m.medicalTaskId);if(!t)return;m.onArrival=null;this.free(m);m.velocity=0;
 const c=this.car(t.vehicleId),p=this.person(t.workerId),l=this.lot(t.targetLotId),depot=this.lot(t.depotId),patient=this.person(t.patientId);
 switch(done){case'civic_board_out':m.state='CIVIC_BOARDING';m.timer=1.2;m.timerAction='civic_depart';break;
 case'civic_scene':m.state='CIVIC_SCENE';m.driver=null;t.state='ON_SCENE';p.x=m.x;p.y=m.y;p.state='CIVIC_ALIGHTING';p.timer=1.2;p.timerAction='civic_walk_work';this.log('CivicSceneReached',m,{civicTaskId:t.id,service:t.role});break;
 case'civic_work':m.state='CIVIC_WORK';m.timer=t.role==='fire'?20:t.role==='ambulance'?6:8;m.timerAction='civic_work_done';t.state='WORKING';this.log('CivicWorkStarted',c,{civicTaskId:t.id,service:t.role});break;
 case'civic_board_back':if(patient?.state==='PATIENT_ASSISTED'&&dist(patient,c)>1){m.state='CIVIC_WAIT_PATIENT';break;}m.state='CIVIC_BOARDING';m.timer=1.2;m.timerAction='civic_return_drive';break;
 case'civic_depot':m.state='CIVIC_UNLOADING';m.timer=1.2;m.timerAction='civic_unload';t.state='AT_DEPOT';this.log('CivicDepotReached',m,{civicTaskId:t.id,service:t.role});break;
 case'civic_resume':if(t.role==='ambulance'){if(dist(patient,door(depot))>.2){m.state='CIVIC_WAIT_ADMIT';break;}patient.state='TREATMENT';patient.clinicId=depot.id;m.state='CIVIC_TREATMENT';m.timer=30;m.timerAction='civic_treated';t.state='TREATING';this.log('PatientAdmitted',c,{civicTaskId:t.id,patientId:patient.id,clinicId:depot.id});}else if(['garbage','recycle'].includes(t.role)){m.state='CIVIC_PROCESSING';m.timer=12;m.timerAction='civic_processed';t.state='PROCESSING';}else this.resumeCivicWorker(t);break;
 case'civic_patient_home':m.state='HOME';m.nextDeparture=this.clock+60;m.health=100;delete m.followPerson;delete m.medicalPause;delete m.medicalTaskId;t.state='CLOSED';t.closedAt=this.clock;ensure(this).completed.ambulance++;this.log('PatientReturnedHome',m,{civicTaskId:t.id,patientId:m.id});break;
 }
};
Simulation.prototype.timed=function(m,action){if(!action?.startsWith('civic_'))return timed.call(this,m,action);const t=this.civicTask(m.role?m.taskId:m.civicTaskId??m.medicalTaskId);if(!t)return;const c=this.car(t.vehicleId),p=this.person(t.workerId),l=this.lot(t.targetLotId),depot=this.lot(t.depotId),patient=this.person(t.patientId);
 switch(action){case'civic_depart':m.state='IN_CIVIC';c.driver=m.id;this.start(c,c.pendingCivicRoute,'RESPONDING','civic_scene');c.phase='arrive';delete c.pendingCivicRoute;break;
 case'civic_walk_work':this.start(m,t.workWalk,'WALK_CIVIC_WORK','civic_work');break;
 case'civic_work_done':if(t.role==='fire'&&l.civic.fire>0){m.timer=5;m.timerAction=action;break;}if(['garbage','recycle'].includes(t.role)){const key=t.role==='garbage'?'garbage':'recyclable',amount=Math.min(l.civic[key],c.capacity-c.cargo);l.civic[key]-=amount;c.cargo+=amount;t.collected=amount;this.log('WasteLoaded',c,{civicTaskId:t.id,service:t.role,amount,targetLotId:l.id});}else if(t.role==='ambulance'){patient.state='PATIENT_ASSISTED';patient.followPerson=m.id;}else this.log(t.role==='fire'?'FireExtinguished':'PoliceVisitCompleted',c,{civicTaskId:t.id,targetLotId:l.id});this.returnCivic(t);break;
 case'civic_return_drive':{const route=this.plan(c,bay(depot),'car',[l.id,depot.id,...(t.accessLots||[])],'civic-home:'+t.id)||this.emergencyRoute(c,bay(depot),'car');if(!route){m.state='CIVIC_WAIT_ROUTE';t.reason='返場道路已改變';break;}m.state='IN_CIVIC';c.driver=m.id;c.replanGoal=bay(depot);if(patient){patient.state='IN_AMBULANCE';patient.ambulanceId=c.id;c.patientId=patient.id;delete patient.followPerson;this.log('PatientBoardedAmbulance',c,{civicTaskId:t.id,patientId:patient.id});}this.start(c,route,'DRIVING_RETURN','civic_depot');c.phase='depart';break;}
 case'civic_unload':c.driver=null;p.x=c.x;p.y=c.y;if(['garbage','recycle'].includes(t.role)){const key=t.role==='garbage'?'garbageStock':'recycleStock';depot.civic[key]+=c.cargo;c.cargo=0;this.log('WasteUnloaded',c,{civicTaskId:t.id,service:t.role,amount:t.collected});}if(patient){patient.state='PATIENT_ASSISTED';patient.followPerson=p.id;patient.x=c.x;patient.y=c.y;c.patientId=null;}this.start(p,[edge([p,door(depot)],'walk','civic-resume')],'WALK_CIVIC_RESUME','civic_resume');break;
 case'civic_processed':{const key=t.role==='garbage'?'garbageStock':'recycleStock',amount=Math.min(depot.civic[key],t.collected||0);depot.civic[key]-=amount;depot.civic.processed+=amount;ensure(this)[t.role==='garbage'?'processedGarbage':'processedRecyclable']+=amount;this.log('WasteProcessed',c,{civicTaskId:t.id,service:t.role,amount,depotId:depot.id});this.resumeCivicWorker(t);break;}
 case'civic_treated':{patient.health=100;if(patient.combatWound){patient.combatRecoveredAt=this.clock;delete patient.combatWound;this.log('CombatWoundTreated',patient,{clinicId:depot.id});}t.state='DISCHARGED';delete patient.followPerson;const h=this.lot(patient.homeId),route=h&&(this.plan(patient,door(h),'walk',[depot.id,h.id])||this.emergencyRoute(patient,door(h),'walk'));this.log('PatientTreated',c,{civicTaskId:t.id,patientId:patient.id});if(route)this.start(patient,route,'WALK_MEDICAL_HOME','civic_patient_home');else{patient.state='RECOVERED_WAIT_ROUTE';t.reason='康復後返家步道未接通';}this.resumeCivicWorker(t);break;}
 }
};
function expandCivicFleet(sim){
 const city=sim.city,state=ensure(sim);
 if(!city.s.municipal?.enabled||!root.BayfrontDevelopment)return;
 if(sim.clock<(state.nextFleetReview||0))return;
 state.nextFleetReview=sim.clock+30;
 const waiting=new Map();
 for(const task of state.tasks)if(task.state==='WAITING')waiting.set(task.role,(waiting.get(task.role)||0)+1);
 const prices={ambulance:1800,police:1200,garbage:2400,recycle:2400};
 const capacity={hospital:6,clinic:3,police:4,garbage:4,recycle:4};
 for(const lot of city.s.lots){
  const role=FLEET[lot.type],price=prices[role];
  if(!price||(waiting.get(role)||0)<3||city.s.funds<price||lot.construction||lot.municipalClosed)continue;
  const fleet=sim.s.vehicles.filter(c=>c.depotId===lot.id&&c.role===role);
  if(role==='garbage'||role==='recycle')for(const car of fleet)car.capacity=Math.max(120,car.capacity||0);
  const staff=sim.peopleAtJob(lot.id).filter(p=>p.state==='WORKING'&&!p.civicTaskId&&!p.serviceIncidentId).length;
  if(!fleet.length||fleet.length>=capacity[lot.type]||fleet.some(c=>c.state==='CIVIC_IDLE')||!staff||city.s.funds<price+2000)continue;
  const pos=bay(lot),template=fleet[0];
  sim.s.vehicles.push({
   ...pos,id:sim.s.nextVehicle++,role,depotId:lot.id,homeId:lot.id,state:'CIVIC_IDLE',
   phase:'parked',heading:template.heading,route:[],index:0,d:0,velocity:0,
   cargo:0,capacity:['garbage','recycle'].includes(role)?120:template.capacity,length:template.length,passengers:[],taskId:null
  });
  city.s.funds-=price;
  root.BayfrontDevelopment.ensure(city).externalCash+=price;
  root.BayfrontMunicipal?.entry(city,price,'expense','市政服務增購車輛',{lotId:lot.id,role});
  sim.log('CivicFleetExpanded',null,{lotId:lot.id,role,price});
 }
}
Simulation.prototype.step=function(dt){step.call(this,dt);const s=ensure(this),occupants=new Map(),exposureMemo=new Map();for(const p of this.s.people){if(p.state==='HOME'||p.state==='WORKING'){const id=p.state==='HOME'?p.homeId:p.jobId;occupants.set(id,(occupants.get(id)||0)+1);let exposure=exposureMemo.get(id);if(exposure===undefined){const place=this.lot(id);exposure=place?Math.max(0,place.civic.garbage-25)*.0004+place.civic.fire*.0015:null;exposureMemo.set(id,exposure);}if(exposure!==null){p.health=Math.max(0,(p.health??100)-exposure*dt);if(!p.external&&!p.deceased&&p.health<=35)this.reportMedical(p.id,true);}}if(p.state==='IN_CIVIC'){const c=this.car(p.civicVehicleId);if(c){p.x=c.x;p.y=c.y;}}if(p.state==='IN_AMBULANCE'){const c=this.car(p.ambulanceId);if(c){p.x=c.x;p.y=c.y;}}if(p.state==='PATIENT_ASSISTED'){const worker=this.person(p.followPerson);if(worker){const d=dist(p,worker),f=Math.min(1,1.1*dt/Math.max(.00001,d));p.x+=(worker.x-p.x)*f;p.y+=(worker.y-p.y)*f;p.heading=worker.heading;}}}
 for(const l of this.city.s.lots){const count=occupants.get(l.id)||0,g=count*(this.city.s.municipal?.enabled?.0015:.007)*dt,r=count*(this.city.s.municipal?.enabled?.0005:.003)*dt;l.civic.garbage+=g;l.civic.recyclable+=r;l.civic.crime+=count*.0003*dt;l.civic.damage+=l.civic.fire*.0001*dt;s.generatedGarbage+=g;s.generatedRecyclable+=r;}
 for(const p of this.s.people){if(p.civicTaskId==null)continue;const t=this.civicTask(p.civicTaskId);if(!t)continue;if(p.state==='CIVIC_WORK'){const l=this.lot(t.targetLotId);if(l&&dist(p,t.workPoint)<1.3){if(t.role==='fire')l.civic.fire=Math.max(0,l.civic.fire-8*dt);if(t.role==='police')l.civic.crime=Math.max(0,l.civic.crime-.6*dt);}}if(p.state==='CIVIC_WAIT_PATIENT'&&dist(this.person(t.patientId),this.car(t.vehicleId))<=1){p.state='CIVIC_BOARDING';p.timer=1.2;p.timerAction='civic_return_drive';}if(p.state==='CIVIC_WAIT_ADMIT'&&dist(this.person(t.patientId),door(this.lot(t.depotId)))<=.2){p.onArrival='civic_resume';this.arrive(p);}}
 if(this.clock>=s.nextDemand){s.nextDemand=this.clock+5;
  expandCivicFleet(this);
  for(const worker of this.s.people){
   if(worker.state==='CIVIC_WAIT_ROUTE'&&worker.civicTaskId)this.timed(worker,'civic_return_drive');
   if(worker.state==='RECOVERED_WAIT_ROUTE'&&worker.medicalTaskId){
    const task=this.civicTask(worker.medicalTaskId),home=this.lot(worker.homeId);
    const path=home&&(this.plan(worker,door(home),'walk',[task?.depotId,home.id].filter(Boolean))||this.emergencyRoute(worker,door(home),'walk'));
    if(path)this.start(worker,path,'WALK_MEDICAL_HOME','civic_patient_home');
   }
  }for(const l of this.city.s.lots){if(l.civic.fire>0)this.newCivicTask('fire',l.id);if(l.civic.crime>=1.5)this.newCivicTask('police',l.id);if(l.civic.garbage>=(this.city.s.municipal?.enabled?8:2))this.newCivicTask('garbage',l.id);if(l.civic.recyclable>=(this.city.s.municipal?.enabled?5:1.5))this.newCivicTask('recycle',l.id);}const waiting=s.tasks.filter(t=>t.state==='WAITING');
  const priority=t=>t.role==='ambulance'?100000-(this.person(t.patientId)?.health??100):t.role==='fire'?50000:
   t.role==='garbage'?(this.lot(t.targetLotId)?.civic.garbage||0):0;
  waiting.sort((a,b)=>priority(b)-priority(a)||a.id-b.id);
  const idle=new Map();
  for(const car of this.s.vehicles){
   if(car.state!=='CIVIC_IDLE')continue;
   if(!this.peopleAtJob(car.depotId).some(p=>p.state==='WORKING'&&!p.civicTaskId&&!p.serviceIncidentId))continue;
   if(!idle.has(car.role))idle.set(car.role,[]);
   idle.get(car.role).push(car);
  }
  for(const task of waiting){
   const candidates=idle.get(task.role);
   if(!candidates?.length)continue;
   this.dispatchCivic(task,candidates);
   if(task.vehicleId!=null){
    const index=candidates.findIndex(car=>car.id===task.vehicleId);
    if(index>=0)candidates.splice(index,1);
   }
  }}
};
Simulation.prototype.view=function(options={}){const result=view.call(this,options),limit=Math.max(0,options.people??100);const ids=new Set(result.people.map(p=>p.id));result.people=root.BayfrontSimulation.selectVisible(this.s.people,limit,options.focus,p=>ids.has(p.id)||p.state==='CIVIC_BOARDING'||p.state==='CIVIC_ALIGHTING'||p.state==='CIVIC_WORK'||p.state==='CIVIC_PROCESSING'||p.state==='CIVIC_TREATMENT'||p.state==='CIVIC_WAIT_PATIENT'||p.state==='MEDICAL_WAITING'||p.state==='PATIENT_ASSISTED'||p.state==='RECOVERED_WAIT_ROUTE');return result;};
root.BayfrontCivic={FLEET,bay};if(typeof module!=='undefined')module.exports={...API,FLEET,bay};
})(typeof globalThis!=='undefined'?globalThis:this);
