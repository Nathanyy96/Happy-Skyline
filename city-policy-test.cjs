'use strict';const assert=require('node:assert/strict');require('./dist/city-policy');const M=BayfrontMunicipal,P=BayfrontCityPolicy,D=BayfrontDefense,S=BayfrontSimulation,F=BayfrontFine;let count=0;function test(n,f){f();count++;console.log('PASS '+n)}const tick=(c,t)=>{for(let i=0;i<t*20;i++)c.step(.05)};function build(c,type,x,y,rotation=0){const r=c.buildLot(c.planLot(type,x,y,rotation));assert(r.ok,r.reason);return r.lot;}function person(c,h,job,state='HOME',years=30){const p={id:c.sim.s.nextPerson++,homeId:h.id,jobId:job?.id??null,state,...S.door(state==='WORKING'?job:h),heading:0,worker:years>=18,ageYears:years,birthTime:c.s.time-years*1440,settled:true,education:2,schoolCredits:{},route:[],index:0,d:0,nextDeparture:c.s.time+2,workCompleted:0,wallet:{cash:100},securityCertificates:{military:true,police:true}};c.sim.s.people.push(p);return p;}
test('population excludes neighbor citizens, outside drivers, deceased and inbound families',()=>{const c=M.createNew(11),h=build(c,'res',34,64),a=person(c,h);c.sim.s.people.push({...a,id:900,external:true,neighborResident:true},{...a,id:901,external:true},{...a,id:902,deceased:true},{...a,id:903,settled:false,arrivalMode:'coach'});const s=c.sim.summary();assert.equal(s.population,1);assert.equal(s.workforce,1);assert.equal(s.unemployed,1);});
test('on-duty police count as working while children remain in the population denominator',()=>{const c=M.createNew(11),h=build(c,'res',34,64),a=person(c,h);a.state='POLICE_TRAFFIC_CONTROL';a.safetyTask={};person(c,h,null,'HOME',8);assert.equal(c.sim.summary().working,1);assert.equal(c.sim.summary().workforce,1);assert.equal(c.sim.summary().population,2);});
test('neighbor coaches cannot block local immigration to an available home',()=>{const c=M.createNew(11),h=build(c,'res',34,64);c.s.development.nextArrival=1e9;c.sim.s.vehicles.push({id:c.sim.s.nextVehicle++,role:'coach',neighborCoach:true,state:'RESPONDING',x:-100,y:80,route:[],index:0,d:0});c.sim.arrivals();assert(c.sim.s.people.some(p=>p.homeId===h.id&&p.arrivalMode==='coach'));assert(c.sim.s.vehicles.some(v=>!v.neighborCoach&&v.immigrantIds?.length));});
test('a funded empty barracks cannot manufacture soldiers or vehicles',()=>{const c=M.createNew(11);build(c,'barracks',74,52);assert(c.allocateMilitaryFunds(3000).ok);P.automaticForces(c.sim);assert.equal(c.sim.s.defense.units.filter(u=>u.side==='player').length,0);assert.equal(c.sim.s.defense.budget.balance,3000);});
test('military appropriation conserves money and rejects an unaffordable transfer',()=>{const c=M.createNew(11),funds=c.s.funds;assert(c.allocateMilitaryFunds(3000).ok);assert.equal(c.s.funds+P.ensure(c.sim).budget.balance,funds);assert(!c.allocateMilitaryFunds(c.s.funds+1).ok);assert(!c.allocateMilitaryFunds(NaN).ok);assert.equal(c.reclaimMilitaryFunds(),3000);assert.equal(c.s.funds,funds);});
test('two understaffed war-mode barracks can combine qualified crew through a real walk before buying a tank',()=>{
 require('./dist/game-mode');
 const c=M.createNew(11),h=build(c,'res',34,64),a=build(c,'barracks',74,86,2),b=build(c,'barracks',42,86,2);
 BayfrontMode.set(c,'war');
 for(const l of [h,a,b])delete l.construction;
 const first=person(c,h,a,'WORKING'),second=person(c,h,b,'WORKING');
 c.sim.s.war??={};
 c.sim.s.war.campaign={state:'ACTIVE'};
 D.ensure(c.sim).war=c.sim.s.war;
 assert(c.allocateMilitaryFunds(12000).ok);
 P.automaticForces(c.sim);
 const transfer=[first,second].find(p=>p.state==='WALK_TO_WORK');
 assert(transfer?.route.length);
 assert.equal(first.jobId,second.jobId);
 assert.equal(D.ensure(c.sim).budget.balance,12000);
 assert.equal(D.ensure(c.sim).units.filter(u=>u.side==='player').length,0);
 for(let i=0;i<2000&&transfer.state==='WALK_TO_WORK';i++){
  c.sim.clock+=.05;
  c.sim.move(transfer,.05);
 }
 assert.equal(transfer.state,'WORKING');
 P.automaticForces(c.sim);
 const tank=D.ensure(c.sim).units.find(u=>u.kind==='tank'&&u.side==='player');
 assert(tank);
 assert.deepEqual(new Set(tank.crewIds),new Set([first.id,second.id]));
});
test('budget automatically deploys the same qualified on-site person and charges once',()=>{const c=M.createNew(11),h=build(c,'res',34,64),b=build(c,'barracks',74,52),p=person(c,h,b,'WORKING');c.s.development.nextArrival=1e9;const money=c.s.funds+c.s.development.externalCash;assert(c.allocateMilitaryFunds(350).ok);P.automaticForces(c.sim);const units=c.sim.s.defense.units.filter(u=>u.side==='player');assert.equal(units.length,1);assert.deepEqual(units[0].crewIds,[p.id]);assert.equal(units[0].state,'BOARDING');assert.equal(p.state,'WALK_DEFENSE_BOARD');assert.equal(c.sim.s.defense.budget.balance,0);assert.equal(c.sim.s.defense.budget.spent,350);assert.equal(c.s.funds+c.s.development.externalCash,money);P.automaticForces(c.sim);assert.equal(units.length,1);tick(c,20);assert.equal(units[0].state,'READY');});
test('school starts at 08:00 and closes at 16:00 on a 720-second day',()=>{const c=M.createNew(11);for(const [t,expected]of [[0,false],[239,false],[240,true],[479,true],[480,false],[959,false],[960,true]]){c.sim.clock=t;assert.equal(P.schoolOpen(c.sim),expected);}assert.equal(P.clockLabel(240),'08:00');assert.equal(P.clockLabel(480),'16:00');});
test('school closing sends a student home without granting unfinished credits',()=>{const c=M.createNew(11),h=build(c,'res',34,64),l=build(c,'school',74,64),p=person(c,h,null,'USING_SERVICE',8);p.education=0;p.x=S.door(l).x;p.y=S.door(l).y;p.serviceVisit={lotId:l.id,kind:'education',remaining:20,nextDeparture:0};c.s.time=480;c.s.development.nextArrival=1e9;tick(c,.05);assert.equal(p.state,'WALK_SERVICE_HOME');assert.equal(p.schoolCredits['0']||0,0);});
test('no facilities means no neighbor raids even with a large treasury',()=>{const c=M.createNew(11),n=c.sim.s.defense.neighbor;n.buildings=[];n.cash=1e9;n.reserve=1000;n.ceasefireUntil=0;c.sim.clock=10000;const before=c.sim.s.defense.units.length;assert(!c.testDefenseRaid().ok);assert.equal(c.sim.s.defense.units.length,before);});
test('appropriations and schedules survive identical save continuation',()=>{const c=M.createNew(11);c.s.development.nextArrival=1e9;c.allocateMilitaryFunds(5000);tick(c,5);const copy=new F.FineCity(JSON.parse(c.serialize()));tick(c,5);tick(copy,5);assert.equal(copy.serialize(),c.serialize());});

// Ninety local people: sixty adults and thirty children, with sixty-five real jobs.
test('ninety local residents do not stall at ten workers when qualified reachable jobs exist',()=>{const c=M.createNew(11),a=build(c,'highres',34,64),b=build(c,'highres',114,64);for(const args of [['ind',54,56],['heavy',80,50],['office',74,86,2],['entertainment',54,86,2]])build(c,...args);c.s.development.nextArrival=1e9;const adults=[];for(let i=0;i<60;i++){const p=person(c,i%2?a:b);p.securityCertificates={};adults.push(p);}for(let i=0;i<30;i++){const p=person(c,i%2?a:b,null,'HOME',8);p.education=0;p.securityCertificates={};}let peak=0;const attended=new Set();for(let i=0;i<12000;i++){c.step(.05);if(i%20===0){peak=Math.max(peak,c.sim.summary().working);for(const e of c.sim.s.events)if(e.type==='WorkAttendanceStarted')attended.add(e.personId);}}assert.equal(c.sim.summary().population,90);assert.equal(c.sim.summary().workforce,60);assert(adults.every(p=>attended.has(p.id)),attended.size+' adults actually attended');assert(peak>=30,'peak actual duty '+peak);console.log('  actual peak '+peak+' / 60 adults; '+attended.size+' distinct attendance records');});
test('ordinary police automatically commission an interception patrol and retain an officer for incidents',()=>{const c=M.createNew(11),h=build(c,'res',34,64),l=build(c,'police',74,64),a=person(c,h,l,'WORKING'),b=person(c,h,l,'WORKING');const funds=c.s.funds;P.automaticForces(c.sim);const units=c.sim.s.defense.units.filter(u=>u.kind==='patrol');assert.equal(units.length,1);assert.equal(c.s.funds,funds-900);assert.equal([a,b].filter(p=>!p.defenseUnitId&&p.state==='WORKING').length,1);assert.equal(P.ensure(c.sim).budget.spent,0);});
test('detected enemies automatically draw a guarding unit without a player order',()=>{const c=M.createNew(11),h=build(c,'res',34,64),l=build(c,'barracks',74,52),p=person(c,h,l,'WORKING');c.s.development.nextArrival=1e9;c.allocateMilitaryFunds(350);P.automaticForces(c.sim);tick(c,20);const u=c.sim.s.defense.units.find(u=>u.side==='player');const enemy=person(c,h);enemy.external=true;const e=D.newUnit(c.sim,'transport','neighbor',{x:110,y:81},[enemy.id]);e.mission='guard';const a=D.actor(c.sim,u);assert.equal(u.state,'READY');tick(c,.05);assert(['MOVING','ENGAGING'].includes(u.state));assert(a.route?.length||u.state==='ENGAGING');assert(c.sim.s.defense.detectedUnitIds.includes(e.id));});
test('students really depart during school hours and earn no midnight lesson',()=>{const c=M.createNew(11),h=build(c,'res',34,64),l=build(c,'school',74,64),teacher=person(c,h,l,'WORKING'),p=person(c,h,null,'HOME',8);p.education=0;p.securityCertificates={};teacher.timer=240;teacher.timerAction='finish_work';p.nextServiceAt=0;c.s.development.nextArrival=1e9;tick(c,10);assert(!p.serviceVisit);c.s.time=240;c.s.operations.nextDispatch=0;tick(c,90);assert(c.sim.s.events.some(e=>e.type==='ServiceVisitDeparted'&&e.personId===p.id&&e.kind==='education'));assert((p.schoolCredits['0']||0)>0);});

test('one broken inbound car cannot prevent a different empty home receiving a coach',()=>{const c=M.createNew(11),a=build(c,'res',34,64),b=build(c,'res',94,64),p=person(c,a);p.arrivalMode='car';p.settled=false;p.state='IN_CAR';const car={id:c.sim.s.nextVehicle++,role:'car',origin:'移居自備車',state:'BROKEN',immigrantIds:[p.id],homeId:a.id,personId:p.id,x:10,y:81,route:[],index:0,d:0};p.vehicleId=car.id;c.sim.s.vehicles.push(car);c.sim.arrivals();assert(c.sim.s.people.some(q=>q.homeId===b.id&&q.arrivalMode==='coach'));assert.equal(car.state,'BROKEN');assert.equal(car.x,10);});
test('teachers schedule the real commute before 08:00 and finish duty at 16:00',()=>{const c=M.createNew(11),h=build(c,'res',34,64),l=build(c,'school',74,64),p=person(c,h,l);p.securityCertificates={};c.s.development.nextArrival=1e9;tick(c,1);assert.equal(p.state,'HOME');tick(c,250);assert.equal(p.state,'WORKING');assert(Math.abs(p.timer-(480-c.s.time))<.1);tick(c,240);assert.notEqual(p.state,'WORKING');assert(p.nextDeparture>800);});
test('raid warning sends a parked tank to defend even when road planning fails',()=>{
 const c=M.createNew(11),h=build(c,'res',34,64),base=build(c,'barracks',74,52);
 c.s.development.nextArrival=1e9;
 const start={x:86,y:70};
 const crew=Array.from({length:D.TYPES.tank.crew},()=>person(c,h,base,'WORKING'));
 const tank=D.newUnit(c.sim,'tank','player',start,crew.map(p=>p.id),base.id);
 tank.parkLotId=base.id;
 const realPlan=c.sim.plan;
 c.sim.plan=function(a,b,mode,...args){return a===D.actor(this,tank)?null:realPlan.call(this,a,b,mode,...args);};
 c.sim.s.defense.raids.push({id:'test-warning',state:'WARNING',targetId:h.id,departAt:1000,unitIds:[]});
 tick(c,1);
 assert.equal(tank.state,'MOVING');
 assert.equal(D.actor(c.sim,tank).route[0].id,'private:emergency-passage');
 assert(c.sim.s.events.some(e=>e.type==='DefenseResponseStarted'&&e.unitId===tank.id));
});
console.log(count+' city policy and automatic defense checks passed');
