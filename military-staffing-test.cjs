'use strict';
const assert=require('node:assert/strict');
require('./dist/war');
const M=BayfrontMunicipal,S=BayfrontSimulation,O=BayfrontOperations;
let count=0;
const test=(name,fn)=>{fn();count++;console.log('PASS '+name);};
const tick=(c,seconds)=>{for(let i=0;i<seconds*20;i++)c.step(.05);};
function build(c,type,x,y,rotation=0){const plan=c.planLot(type,x,y,rotation);assert(plan.ok,type+': '+plan.reason);const result=c.buildLot(plan);assert(result.ok,result.reason);return result.lot;}
function person(c,home,job,state='HOME'){
  const at=S.door(home),p={id:c.sim.s.nextPerson++,homeId:home.id,jobId:job.id,state,settled:true,worker:true,ageYears:30,birthTime:-30*1440,education:2,health:100,x:at.x,y:at.y,route:[],index:0,d:0,wallet:{cash:100},nextDeparture:1e9,nextServiceAt:1e9,nextLeisure:1e9,securityCertificates:{},securityCredits:{},workCompleted:0};
  c.sim.s.people.push(p);return p;
}
function city(course='military',withPolice=false,workersLeave=false){
  const c=M.createNew(11);c.setDefensePolicy('attacks',false);c.s.development.nextArrival=1e9;
  const home=build(c,'highres',34,64),factory=build(c,'ind',54,56),academy=build(c,'academy',74,56),barracks=build(c,'barracks',20,86,2);
  const police=withPolice?build(c,'police',50,86,2):null;
  c.setAcademyCourse(academy.id,course);
  for(let i=0;i<100;i++)person(c,home,factory).nextDeparture=workersLeave?0:1e9;
  const instructor=person(c,home,academy,'WORKING');instructor.nextDeparture=0;
  academy.operations??={};academy.operations.utility={power:1,water:1,sewage:1};
  return {c,home,factory,academy,barracks,police};
}
test('100 employed residents can train after work and actually transfer into the barracks',()=>{
  const {c,barracks}=city('military',false,true);
  tick(c,900);
  assert(c.sim.s.events.some(e=>e.type==='WorkAttendanceStarted'),'the employed residents never actually worked');
  const graduates=c.sim.s.people.filter(p=>p.securityCertificates?.military);
  assert(graduates.length>=8,'academy never enrolled employed residents');
  assert(graduates.every(p=>p.securityCredits.military===4));
  const staff=c.sim.s.people.filter(p=>p.jobId===barracks.id);
  assert(staff.length>=8,'graduates were not assigned to the barracks');
  assert(staff.every(p=>p.securityCertificates?.military));
  let onSite=O.staff(c.sim,barracks).length;for(let i=0;i<600*20&&onSite<2;i++){c.step(.05);onSite=O.staff(c.sim,barracks).length;}assert(onSite>=2,'graduates held barracks jobs but never actually reported there');
  const deployed=c.deployDefenseUnit(barracks.id,'armored');
  assert(deployed.ok,deployed.reason);
  tick(c,30);
  assert.equal(deployed.unit.state,'READY');
  assert(deployed.unit.crewIds.every(id=>c.sim.person(id).securityCertificates.military));
});
test('automatic course selection gives an empty barracks the first cohort even when police jobs exist',()=>{
  const {c,barracks,police}=city('auto',true);
  tick(c,20);
  const trainees=c.sim.s.people.filter(p=>p.defenseTraining);
  assert(trainees.length>=1,'no employed residents enrolled');
  assert(trainees.every(p=>p.defenseTraining.course==='military'),'police demand kept the first cohort out of the barracks');
  tick(c,400);
  assert(c.sim.s.people.some(p=>p.securityCertificates?.military));
  assert(c.sim.s.people.some(p=>p.jobId===barracks.id));
  assert(police);
});
console.log(count+' military staffing checks passed');
