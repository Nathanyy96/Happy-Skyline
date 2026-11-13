/* Construction access, displacement and recovery are authoritative, not render fixes. */
(function(root){'use strict';if(typeof require==='function'&&!root.BayfrontDefense)require('./defense.js');
const {GameCity,Simulation,door,front,carHome,edge}=root.BayfrontSimulation,F=root.BayfrontFine,D=root.BayfrontDevelopment,P=root.BayfrontPopulation;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),open=l=>l&&!l.construction&&!l.municipalClosed;
function ensure(sim){return sim.s.mobility??={version:1,nextTick:0,nextPolice:0,reoriented:0,relocated:0,departed:0,rerouted:0,recoveries:0,checks:0};}
function placementAccess(sim,l){if(l.privateDevelopment&&!D.frontageRoad(sim,l))return {ok:false,reason:'住宅入口未貼齊路緣或步道；內部街廓需先建立通路'};const direction=[{x:0,y:1},{x:-1,y:0},{x:0,y:-1},{x:1,y:0}][l.rotation||0],f=front(l),near=sim.network.nearby(f,'walk',7,24).filter(n=>{const dx=n.x-f.x,dy=n.y-f.y,ahead=dx*direction.x+dy*direction.y,lateral=Math.abs(dx*direction.y-dy*direction.x);return ahead>=-.1&&ahead+.15>=lateral;});if(!near.length)return {ok:false,reason:'入口前方未接上道路或步道'};
 const lots=sim.city.s.lots,index=lots.findIndex(q=>q.id===l.id),original=index>=0?lots[index]:null;if(index>=0)lots[index]=l;else lots.push(l);
 try{const access=[l.id];const entry=near.find(n=>sim.connectionClear(f,n,access));if(!sim.connectionClear(door(l),f,access)||!entry)return {ok:false,reason:'入口或前院被建築阻擋'};const port=sim.city.s.development?.port;if(!port)return {ok:false,reason:'尚無聯外通路'};
  const walk=sim.plan(port.entry,door(l),'walk',access,'development-entry');if(!walk)return {ok:false,reason:'入口步道未接通聯外路網'};
  if(['res','highres'].includes(l.type)){const car=sim.plan(port.entry,carHome(l),'car',access,'development-drive'),back=car&&sim.plan(carHome(l),port.exit,'car',access,'development-return');if(car&&back&&sim.connectionClear(carHome(l),door(l),access))return {ok:true,mode:'car',corridor:{a:f,b:{x:entry.x,y:entry.y},width:1}};
   const stations=lots.filter(l=>l.type==='gateway'&&!l.construction),stops=stations.length?stations.filter(open).map(depot=>({target:F.local(depot,14,14),depot})):D.curbStops(sim,l).slice(0,6);for(const stop of stops){const ignore=[l.id,stop.depot?.id].filter(Boolean);if(sim.plan(port.entry,stop.target,'car',ignore)&&sim.plan(stop.target,port.exit,'car',ignore)&&sim.plan(stop.walkPoint||stop.target,door(l),'walk',ignore))return {ok:true,mode:'coach',corridor:{a:f,b:{x:entry.x,y:entry.y},width:1}};}return {ok:false,reason:'無法安排完整的進城、下車、步行與離站路線'};
  }
  const dock=F.local(l,l.w-1,l.h-2.2);return sim.plan(port.entry,dock,'car',access)&&sim.plan(dock,port.exit,'car',access)?{ok:true}:{ok:false,reason:'工商基地沒有可往返的配送車道'};
 }finally{if(index>=0)lots[index]=original;else lots.pop();}
}
function stop(sim,m){sim.free(m);m.route=[];m.index=0;m.d=0;m.onArrival=null;m.velocity=0;m.accessClaim=false;delete m.timer;delete m.timerAction;}
function busy(p){return !!(p.defenseUnitId||p.freightOrderId||p.civicTaskId||p.serviceIncidentId||p.medicalTaskId||p.safetyTask||p.patrolTask);}
function clearReservations(sim,c){for(const l of sim.city.s.lots)if(l.reservations)delete l.reservations[c.id];c.slotReleasePending=false;c.lotId=null;c.slot=null;c.parkingEpisode=null;}
function assignDestination(sim,members,forcedHome=null){const count=members.length,home=forcedHome||sim.city.s.lots.filter(l=>['res','highres'].includes(l.type)&&open(l)&&P.homeAvailable(sim,l)).find(l=>{const occupied=sim.s.people.filter(p=>!p.deceased&&p.homeId===l.id&&p.state!=='HOME_REMOVED').length;return P.capacity(l)-occupied>=count&&members.every(p=>sim.plan(p,door(l),'walk',[l.id]));});for(const p of members){p.homeId=home?.id??null;p.displaced=true;p.settled=false;p.relocationGoal=home?door(home):sim.city.s.development?.port?.exit;p.relocationHome=home?.id??null;}sim.peopleGroupClock=-1;if(home)for(const family of sim.city.s.population.families.filter(f=>members.some(p=>p.familyId===f.id)))family.homeId=home.id;return home;}
function startRelocation(sim,members,forcedHome=null){if(members.some(busy))return false;const home=assignDestination(sim,members,forcedHome),port=sim.city.s.development?.port;if(!home&&!port)return false;
 for(const p of members){stop(sim,p);delete p.activity;delete p.serviceVisit;delete p.parkTrip;delete p.defenseTraining;p.state='DISPLACED';}
 const owner=members.find(p=>sim.car(p.vehicleId)),car=owner&&sim.car(owner.vehicleId);if(car&&!['TOWED','IN_REPAIR','BROKEN'].includes(car.state)){
  const parking=sim.lot(car.lotId),yard=parking&&car.slot!=null?sim.parkingPath(car,true):null;stop(sim,car);if(yard){car.slotReleasePending=true;car.distanceSinceDeparture=0;}else clearReservations(sim,car);car.homeId=home?.id??null;car.displaced=true;car.relocationMembers=members.map(p=>p.id);car.relocationHome=home?.id??null;car.replanGoal=home?carHome(home):port.exit;car.accessLots=[home?.id,parking?.id].filter(Boolean);const drive=sim.plan(yard?sim.city.gates(parking).exit:car,car.replanGoal,'car',car.accessLots,'relocation');car.relocationRoute=drive?(yard?[...yard,...drive]:drive):null;
  if(car.relocationRoute){car.boardedRelocation=[];car.state='RELOCATION_BOARDING';for(const p of members){const route=sim.plan(p,car,'walk',car.accessLots,'relocation-board');if(!route){p.state='RELOCATION_WAIT_ROUTE';continue;}p.relocationCar=car.id;sim.start(p,route,'WALK_RELOCATION_BOARD','mobility_board');}return true;}
  car.state='RELOCATION_WAIT_ROUTE';car.stoppedFor='拆屋後等待可用的移居或撤離車道';
 }
 for(const p of members){const route=sim.plan(p,p.relocationGoal,'walk',home?[home.id]:[],'relocation-walk');if(route)sim.start(p,route,'WALK_RELOCATION','mobility_home');else{p.state='RELOCATION_WAIT_ROUTE';p.stoppedFor='無法步行抵達替代住宅或聯外接駁點';}}return true;
}
const remove=GameCity.prototype.remove;GameCity.prototype.remove=function(kind,id){const affected=kind==='lot'?this.sim.s.people.filter(p=>!p.external&&!p.deceased&&p.homeId===id):[];if(affected.some(busy)){this.lastMunicipalNotice='住宅內居民仍有救護、軍警或貨運任務，請先完成或撤回任務';return false;}const commuters=kind==='lot'?this.sim.s.people.filter(p=>!p.external&&!p.deceased&&p.jobId===id&&p.vehicleId&&!busy(p)):[];const removed=remove.call(this,kind,id);if(!removed)return false;for(const p of commuters){const home=this.sim.lot(p.homeId);if(home)startRelocation(this.sim,[p],home);}if(affected.length){const groups=new Map();for(const p of affected){const key=p.familyId??p.id;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p);}for(const members of groups.values())startRelocation(this.sim,members);}
 for(const c of this.sim.s.vehicles.filter(c=>c.role==='car'&&c.homeId===id)){c.homeId=null;if(!this.sim.person(c.personId)){stop(this.sim,c);clearReservations(this.sim,c);c.state='STORED';c.removedWithLot=id;this.sim.log('AbandonedVehicleCleared',c,{lotId:id});}}return true;};
const arrive=Simulation.prototype.arrive;Simulation.prototype.arrive=function(m){const done=m.onArrival;if(!done?.startsWith('mobility_'))return arrive.call(this,m);m.onArrival=null;this.free(m);
 if(done==='mobility_board'){const c=this.car(m.relocationCar);if(!c)return;m.state='IN_RELOCATION';m.x=c.x;m.y=c.y;c.boardedRelocation.push(m.id);if(c.boardedRelocation.length===c.relocationMembers.length){c.driver=c.personId;c.passengers=c.relocationMembers.slice();this.start(c,c.relocationRoute,'DRIVING_RETURN','mobility_car_home');delete c.relocationRoute;}return;}
 if(done==='mobility_car_home'){clearReservations(this,m);m.route=[];m.driver=null;m.passengers=[];m.displaced=false;if(m.relocationHome){m.state='PARKED_HOME';for(const id of m.relocationMembers){const p=this.person(id),h=this.lot(m.relocationHome);p.x=m.x;p.y=m.y;this.start(p,[edge([p,door(h)],'walk','relocation-home')],'WALK_RELOCATION','mobility_home');}}else{m.state='OUTSIDE';for(const id of m.relocationMembers){const p=this.person(id);p.x=m.x;p.y=m.y;p.state='HOME_REMOVED';p.displaced=false;p.settled=false;ensure(this).departed++;}this.log('HouseholdDepartedAfterDemolition',m);}return;}
 if(done==='mobility_home'){m.route=[];m.displaced=false;if(m.relocationHome){m.state='HOME';m.settled=true;m.nextDeparture=this.clock+15;ensure(this).relocated++;}else{m.state='HOME_REMOVED';m.settled=false;ensure(this).departed++;}return;}
 if(done==='mobility_yield'){m.state='MOBILITY_YIELD';m.timer=1;m.timerAction='mobility_resume';return;}
};
const timed=Simulation.prototype.timed;Simulation.prototype.timed=function(m,done){if(done!=='mobility_resume')return timed.call(this,m,done);const saved=m.mobilityResume;delete m.mobilityResume;if(!saved)return;const route=this.plan(m,saved.goal,'car',saved.ignore,'coordinated-recovery');if(route){m.replanGoal=saved.goal;this.start(m,route,saved.state,saved.done);}else{m.state='MOBILITY_WAIT_ROUTE';m.mobilityResume=saved;m.stoppedFor='退讓完成，但原目的地尚無合法通路';}};
function vacantRepair(sim){const s=ensure(sim),stamp=sim.networkStamp;if(s.repairStamp!==stamp){s.repairStamp=stamp;s.repairIndex=0;}const lots=sim.city.s.lots.filter(l=>l.privateDevelopment&&['res','highres'].includes(l.type)&&!l.construction&&!sim.s.people.some(p=>p.homeId===l.id&&!p.deceased&&p.state!=='HOME_REMOVED'));if(!lots.length)return;const flagged=lots.filter(l=>l.accessSuspended||l.automaticAccessIssue),queue=flagged.length?flagged:lots,budget=Math.min(flagged.length?3:2,queue.length);for(let pass=0;pass<budget;pass++){const l=queue[(s.repairIndex||0)%queue.length];s.repairIndex=(s.repairIndex||0)+1;if(l.nextAccessCheck&&sim.clock<l.nextAccessCheck)continue;l.nextAccessCheck=sim.clock+6;const current=placementAccess(sim,l),restore=()=>{if(l.accessSuspended)l.municipalClosed=!!l.accessOriginallyClosed;delete l.accessSuspended;delete l.accessOriginallyClosed;delete l.automaticAccessIssue;};if(current.ok){restore();continue;}
const busyVehicle=sim.s.vehicles.some(v=>!['OUTSIDE','STORED','RETIRED'].includes(v.state)&&(v.homeId===l.id||v.lotId===l.id||v.destinationId===l.id));if(busyVehicle){l.automaticAccessIssue=current.reason+'；待現有人車行程完成後修正';return;}
const zones=sim.city.s.development.zones.filter(z=>z.type===l.type),positions=[...[0,2,1,3].map(rotation=>({x:l.x,y:l.y,rotation})),...zones.flatMap(z=>D.frontageCandidates(sim,z,l.type)).filter(p=>Math.hypot(p.x-l.x,p.y-l.y)<=12)].sort((a,b)=>Math.hypot(a.x-l.x,a.y-l.y)-Math.hypot(b.x-l.x,b.y-l.y));
for(const p of positions){const candidate={...l,...p,accessCorridor:undefined},b=F.bounds(candidate);if(!D.frontageRoad(sim,candidate)||!sim.city.validRect(b)||sim.city.s.lots.some(q=>q.id!==l.id&&(F.overlap(b,F.bounds(q))||q.accessCorridor&&corridorCross(b,q.accessCorridor)))||sim.city.s.roads.some(r=>F.overlap(b,sim.city.roadRect(r))))continue;let zoned=true;for(let y=b.y;y<b.y+b.h&&zoned;y++)for(let x=b.x;x<b.x+b.w;x++)if(D.zoneAt(sim.city.s.development,x+.5,y+.5)!==l.type){zoned=false;break;}if(!zoned||[...sim.s.people,...sim.s.vehicles].some(m=>!['OUTSIDE','STORED','RETIRED','HOME_REMOVED'].includes(m.state)&&m.x>b.x&&m.x<b.x+b.w&&m.y>b.y&&m.y<b.y+b.h))continue;const access=placementAccess(sim,candidate);if(!access.ok)continue;const before={x:l.x,y:l.y,rotation:l.rotation};l.entranceRepairOrigin??=before;l.x=candidate.x;l.y=candidate.y;l.rotation=candidate.rotation;l.accessCorridor=access.corridor;l.accessVerified=true;restore();if(before.rotation!==l.rotation)s.reoriented++;if(before.x!==l.x||before.y!==l.y)s.realigned=(s.realigned||0)+1;sim.city.rebuild();sim.log('PrivateEntranceReoriented',null,{lotId:l.id,rotation:l.rotation,from:before,to:{x:l.x,y:l.y}});return;}
l.automaticAccessIssue=current.reason;if(!l.accessSuspended){l.accessOriginallyClosed=!!l.municipalClosed;l.accessSuspended=true;l.municipalClosed=true;}}}
function corridorCross(rect,c){const margin=(c.width||1)/2;for(let i=0;i<=16;i++){const t=i/16,x=c.a.x+(c.b.x-c.a.x)*t,y=c.a.y+(c.b.y-c.a.y)*t;if(x>rect.x-margin&&x<rect.x+rect.w+margin&&y>rect.y-margin&&y<rect.y+rect.h+margin)return true;}return false;}

function coordination(sim,c){const e=c.route?.[c.index];if(!e||e.private||e.mode!=='car'||c.mobilityResume||c.role==='cargo_ship'||c.role==='defense')return;let i=sim.s.incidents.find(i=>i.kind==='gridlock'&&i.vehicleId===c.id&&i.state!=='CLOSED');if(!i){i={id:sim.s.nextIncident++,kind:'gridlock',state:'WAITING_ASSIGNMENT',vehicleId:c.id,ownerId:c.personId,x:c.x,y:c.y,reportedAt:sim.clock,edgeId:null};sim.s.incidents.push(i);sim.log('TrafficCoordinationRequested',c,{incidentId:i.id});}sim.dispatchTrafficPolice?.(i);if(!i.policeOnScene||i.reversing)return;
 const forward={x:Math.sin(c.heading||0),y:Math.cos(c.heading||0)};let distance=4;for(const other of sim.s.vehicles){if(other===c||['OUTSIDE','STORED','IN_REPAIR','TOWED'].includes(other.state))continue;const dx=other.x-c.x,dy=other.y-c.y,along=dx*forward.x+dy*forward.y,lateral=Math.abs(dx*forward.y-dy*forward.x);if(along<0&&lateral<1.2)distance=Math.min(distance,-along-3.4);}if(distance<1)return;const goal={x:c.x-forward.x*distance,y:c.y-forward.y*distance},tile=sim.city.surface.get(Math.floor(goal.y)*sim.city.s.n+Math.floor(goal.x));if(!tile?.drive)return;const destination=c.replanGoal||(c.state==='DRIVING_HOME'&&sim.lot(c.homeId)?carHome(sim.lot(c.homeId)):c.state==='DRIVING_WORK'&&sim.lot(c.lotId)?sim.city.gates(sim.lot(c.lotId)).entry:c.route?.at(-1)?.points?.at(-1));if(!destination)return;
 c.mobilityResume={goal:destination,state:c.state,done:c.onArrival,ignore:c.accessLots||[c.homeId,c.lotId].filter(Boolean)};c.reverseHeading=c.heading;i.reversing=true;i.controlVehicleId=c.id;i.controlUntil=sim.clock+8;sim.start(c,[edge([c,goal],'car','police-reverse:'+i.id)],'RESPONDING','mobility_yield');ensure(sim).recoveries++;sim.log('PoliceControlledYield',c,{incidentId:i.id,distance});}
const move=Simulation.prototype.move;Simulation.prototype.move=function(m,dt){if(m.role){let rc=this._reversingControls;if(!rc||rc.clock!==this.clock||rc.count!==this.s.incidents.length){const list=[];for(const i of this.s.incidents)if(i.kind==='gridlock'&&i.reversing&&this.clock<i.controlUntil)list.push(i);rc=this._reversingControls={clock:this.clock,count:this.s.incidents.length,list};}if(rc.list.length){const control=rc.list.find(i=>i.controlVehicleId!==m.id&&dist(i,m)<12);if(control){m.velocity=0;m.stoppedFor='警員正在協調路口退讓';return;}}}const reversed=m.route?.[m.index]?.id.startsWith('private:police-reverse:');const result=move.call(this,m,dt);if(reversed)m.heading=m.reverseHeading;return result;};
const world=Simulation.prototype.updateWorld;Simulation.prototype.updateWorld=function(){world.call(this);ensure(this);for(const m of [...this.s.vehicles,...this.s.people]){for(const e of m.route||[]){const current=this.network.edges.get(e.id);if(current)e.junction=current.junction;}if(m.held?.startsWith('JC:')){this.free(m);const e=m.route?.[m.index];if(e?.junction&&m.d>0){m.held=e.junction;m.junctionClaims={[e.junction]:Infinity};}}}this.restoreLocks();};
const step=Simulation.prototype.step;Simulation.prototype.step=function(dt){this.clock=this.city.s.time;const s=ensure(this);if(this.clock>=(s.nextVacantCheck||0)){s.nextVacantCheck=this.clock+2;vacantRepair(this);}step.call(this,dt);for(const p of this.s.people){if(p.state!=='IN_RELOCATION')continue;const c=this.car(p.relocationCar);if(c){p.x=c.x;p.y=c.y;}}if(this.clock<s.nextTick)return;s.nextTick=this.clock+1;s.checks++;for(const c of this.s.vehicles.filter(c=>c.role==='car'&&c.homeId!=null&&!this.lot(c.homeId)&&!c.displaced&&!['OUTSIDE','STORED','IN_REPAIR','TOWED','BROKEN'].includes(c.state))){const owner=this.person(c.personId);if(owner&&!owner.deceased&&!busy(owner)){const members=this.s.people.filter(p=>!p.external&&!p.deceased&&(p.id===owner.id||owner.familyId&&p.familyId===owner.familyId)&&!p.displaced);if(members.length)startRelocation(this,members);}else if(!owner||owner.deceased){stop(this,c);clearReservations(this,c);c.homeId=null;c.state='STORED';this.log('AbandonedVehicleCleared',c);}}
 for(const p of this.s.people){if(p.state!=='NEEDS_REPLAN'||p.pendingWalk||p.displaced||busy(p)||this.clock<(p.mobilityRetry||0))continue;p.mobilityRetry=this.clock+3;const h=this.lot(p.homeId),job=this.lot(p.jobId),target=!job&&h&&!p.opsTask&&!p.defenseTraining?door(h):p.route?.at(-1)?.points?.at(-1),done=!job&&h&&!p.opsTask&&!p.defenseTraining?'home':p.onArrival;if(target&&done){const ignore=[p.homeId,p.jobId,p.activity?.lotId,p.activity?.targetId,p.serviceVisit?.lotId,p.opsTask?.targetId,p.opsTask?.lotId,p.defenseTraining?.lotId].filter(Boolean),route=this.plan(p,target,'walk',ignore,'pedestrian-recovery');if(route){this.start(p,route,p.stateBeforeReplan?.startsWith('WALK_')?p.stateBeforeReplan:'WALK_RECOVERY',done);s.rerouted++;}}}
 for(const c of this.s.vehicles){if(['OUTSIDE','STORED','IN_REPAIR','TOWED','PARKED_HOME','PARKED_WORK'].includes(c.state))continue;if(c.state==='MOBILITY_WAIT_ROUTE'&&c.mobilityResume&&this.clock>=(c.mobilityRetry||0)){c.mobilityRetry=this.clock+5;const saved=c.mobilityResume,route=this.plan(c,saved.goal,'car',saved.ignore,'coordinated-recovery');if(route){delete c.mobilityResume;c.replanGoal=saved.goal;this.start(c,route,saved.state,saved.done);}continue;}if(c.state==='NEEDS_REPLAN'&&!c.replanGoal){const h=this.lot(c.homeId),parking=this.lot(c.lotId);c.replanGoal=c.stateBeforeReplan==='DRIVING_HOME'&&h?carHome(h):parking?this.city.gates(parking).entry:null;}if(c.state==='NEEDS_REPLAN'&&c.replanGoal&&this.clock>=(c.mobilityRetry||0)){c.mobilityRetry=this.clock+3;const route=this.plan(c,c.replanGoal,'car',c.accessLots||[c.homeId,c.lotId].filter(Boolean),'invalidated-route');if(route){this.start(c,route,c.stateBeforeReplan||'RESPONDING',c.onArrival);s.rerouted++;}continue;}if(!['RESPONDING','DRIVING_RETURN','DRIVING_WORK','DRIVING_HOME','BUS_DRIVING'].includes(c.state))continue;
  if(!c.mobilityPosition||dist(c,c.mobilityPosition)>.2){c.mobilityPosition={x:c.x,y:c.y};c.mobilityProgressAt=this.clock;for(const i of this.s.incidents.filter(i=>i.kind==='gridlock'&&i.vehicleId===c.id&&i.state!=='CLOSED'&&!i.reversing)){i.state='CLOSED';i.roadClearedAt=this.clock;i.closedAt=this.clock;}continue;}const delay=this.clock-(c.mobilityProgressAt??this.clock);if(delay>=6&&this.clock>=(c.mobilityRerouteAt||0)){c.mobilityRerouteAt=this.clock+6;c.routeChangeRequested=true;c.routeChangeReason='車流停止，重新選擇可通行路線';this.reroute(c);}if(delay>=20)coordination(this,c);
 }
 for(const m of [...this.s.vehicles,...this.s.people])if(m.route?.length&&m.index>=m.route.length&&!m.onArrival){m.lastJourney={distance:m.route.reduce((n,e)=>n+e.length,0),finishedAt:this.clock};m.route=[];m.index=0;m.d=0;}
 for(const i of this.s.incidents.filter(i=>i.kind==='gridlock'&&i.reversing&&this.clock>=i.controlUntil)){i.state='CLOSED';i.roadClearedAt=this.clock;i.closedAt=this.clock;}
};
const view=Simulation.prototype.view;
Simulation.prototype.view=function(options={}){
 const out=view.call(this,{...options,cars:0,skipCars:true});
 const defense=this.s.defense;
 const units=(defense?.units||[]).filter(u=>u.state!=='EXITED'&&u.state!=='RETIRED'&&u.state!=='DISABLED');
 const warActive=defense?.campaign?.state==='ACTIVE'||defense?.exercise?.state==='ACTIVE'||
  (defense?.raids||[]).some(r=>r.state!=='CLOSED'&&r.state!=='CANCELED')||units.some(u=>u.state!=='READY');
 const garrison=new Set(),militaryVehicles=new Map();
 for(const u of units){
  if(u.vehicleId)militaryVehicles.set(u.vehicleId,u);
  if(!warActive&&u.side==='player'&&u.state==='READY'&&!root.BayfrontDefense?.TYPES[u.kind]?.naval&&
   (u.mission==null||u.mission==='guard')&&!u.raidId&&!u.campaignId&&!u.exerciseId&&!u.repairLotId)garrison.add(u.id);
 }
 const budget=options.cars??80,cap=options.troopCap!=null?Math.max(budget,options.troopCap):Infinity;
 const military=[],civilian=[];
 let focusedMilitary,focusedCivilian;
 for(const car of this.s.vehicles){
  if(car.state==='OUTSIDE'||car.state==='STORED'||car.state==='IN_REPAIR'||car.state==='RETIRED')continue;
  const focused=car.id===options.focus;
  if(!focused&&garrison.has(car.defenseUnitId))continue;
  if(car.fieldMission||militaryVehicles.has(car.id)){
   if(focused)focusedMilitary=car;
   else military.push(car);
  }else if(focused)focusedCivilian=car;
  else if(civilian.length<budget)civilian.push(car);
 }
 if(Number.isFinite(cap)&&military.length>cap){
  const priority=car=>{
   const unit=militaryVehicles.get(car.id);
   if(!unit)return 1;
   if(car.x<0&&unit.side==='neighbor'&&!unit.raidId)return 0;
   return (unit.side==='player'?2:1)+(['MOVING','ENGAGING','LOOTING'].includes(unit.state)?4:0);
  };
  military.sort((a,b)=>priority(b)-priority(a));
 }
 if(focusedMilitary)military.unshift(focusedMilitary);
 if(military.length>cap)military.length=Math.trunc(Math.max(0,cap));
 if(focusedCivilian)civilian.unshift(focusedCivilian);
 out.cars=military.concat(civilian.slice(0,Math.max(0,Math.min(budget,cap-military.length))));
 const soldierMax=options.troopCap!=null?Math.min(150,Math.max(0,options.troopCap)):150;
 let soldierShown=0,seenPeople;
 for(const u of units){
  if(soldierShown>=soldierMax)break;
  if(u.vehicleId||garrison.has(u.id))continue;
  seenPeople??=new Set(out.people.map(p=>p.id));
  for(const id of u.crewIds||[]){
   if(soldierShown>=soldierMax)break;
   const person=this.person(id);
   if(!person||seenPeople.has(person.id))continue;
   seenPeople.add(person.id);
   out.people.push(person);
   soldierShown++;
  }
 }
 return out;
};
root.BayfrontMobility={placementAccess,ensure};if(typeof module!=='undefined')module.exports=root.BayfrontMobility;
})(typeof globalThis!=='undefined'?globalThis:this);
