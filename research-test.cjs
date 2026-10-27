'use strict';const assert=require('assert/strict');require('./dist/war');require('./dist/research');
const R=BayfrontResearch,M=BayfrontMunicipal,S=BayfrontSimulation,O=BayfrontOperations,F=BayfrontFine,P=BayfrontPopulation;
let count=0;const test=(name,fn)=>{fn();count++;console.log('PASS '+name);};
const tick=(c,seconds)=>{for(let i=0;i<Math.round(seconds*20);i++)c.step(.05);};
function build(c,type,x,y,rotation=0){const plan=c.planLot(type,x,y,rotation);assert(plan.ok,type+': '+plan.reason);const result=c.buildLot(plan);assert(result.ok,result.reason);return result.lot;}
function city(){const c=M.createNew(11);c.setDefensePolicy('attacks',false);c.s.development.nextArrival=1e9;return c;}
function person(c,home,job,education=2,state='WORKING'){const at=S.door(job||home),p={id:c.sim.s.nextPerson++,homeId:home.id,jobId:job?job.id:null,state,settled:true,worker:true,ageYears:30,birthTime:-30*1440,education,health:100,x:at.x,y:at.y,route:[],index:0,d:0,wallet:{cash:1000},nextDeparture:1e9,nextServiceAt:1e9,nextLeisure:1e9,securityCertificates:{},securityCredits:{},workCompleted:0};c.sim.s.people.push(p);return p;}
const SPOT={heavy:[80,50],tech:[80,50],ind:[74,56],orchard:[54,86,2],com:[54,56],food:[54,56],school:[74,56],academy:[50,86,2]};
function staffed(type,education,seconds=60,granted=null){const c=city(),home=build(c,'res',34,64),lot=build(c,type,...SPOT[type]);for(let i=0;i<2;i++)person(c,home,lot,education);if(granted)R.grant(c,granted.sector,granted.points);tick(c,seconds);return {c,home,lot};}

test('research only accumulates from actually staffed workplaces, and higher education accumulates faster',()=>{
  const unstaffed=city(),idle=build(unstaffed,'heavy',...SPOT.heavy);
  tick(unstaffed,180);
  assert.equal(R.ensure(unstaffed).points.industry,0,'an empty factory produced research');
  const low=staffed('heavy',0,180),high=staffed('heavy',3,180);
  const lowPoints=R.ensure(low.c).points.industry,highPoints=R.ensure(high.c).points.industry;
  assert(lowPoints>0,'staffed heavy industry produced no industry research');
  assert(highPoints>lowPoints*1.3,'education did not accelerate research: '+lowPoints+' vs '+highPoints);
  assert(R.level(lowPoints)>=2,'two staffed workers should reach the second industry level in three minutes');
  assert.equal(R.ensure(high.c).points.agri,0);
  assert(R.ensure(high.c).points.education>0,'the educated population itself should raise education research');
});

test('heavy industry and high tech feed industry and military technology, and tech keeps needing higher education',()=>{
  const heavy=staffed('heavy',2,120,{sector:'military',points:200});
  const points=R.ensure(heavy.c).points;
  assert(R.sectorLevel(heavy.c,'industry')>=1);
  assert(R.sectorLevel(heavy.c,'military')>=2,'granted military level was lost');
  assert(points.military>=200,'heavy industry stopped adding military technology');
  const city0=city(),home=build(city0,'res',34,64),tech=build(city0,'tech',...SPOT.tech);
  for(let i=0;i<2;i++)person(city0,home,tech,0);
  tick(city0,120);
  assert.equal(R.ensure(city0).points.industry,0,'uneducated staff ran a high-tech plant');
  const city2=city(),home2=build(city2,'res',34,64),tech2=build(city2,'tech',...SPOT.tech);
  for(let i=0;i<2;i++)person(city2,home2,tech2,2);
  tick(city2,120);
  assert(R.ensure(city2).points.industry>0&&R.ensure(city2).points.military>0,'high tech did not raise industry and military technology');
});

test('industry research pays off as extra factory output in heavy and high-tech plants',()=>{
  const sample=granted=>{const c=city(),home=build(c,'res',34,64),fixture=build(c,'heavy',...SPOT.heavy);for(let i=0;i<2;i++)person(c,home,fixture,2);O.op(fixture).inputs.raw=100;if(granted)R.grant(c,'industry',3000);tick(c,150);return {output:O.op(fixture).output,yieldFactor:R.industryYield(c)};};
  const plain=sample(false),boosted=sample(true);
  assert(plain.output>0,'the heavy plant never produced anything');
  assert.equal(boosted.yieldFactor,1.3);
  assert(boosted.output>plain.output*1.15,'industry research did not raise heavy factory output: '+plain.output+' -> '+boosted.output);
  assert.equal(R.industryYield(M.createNew(11)),1);
});

test('agriculture research speeds real crop growth and raises the harvest yield of every field',()=>{
  const grow=granted=>{const c=city(),home=build(c,'res',34,64),farm=build(c,'orchard',...SPOT.orchard);for(const plot of farm.farm.plots){plot.state='GROWING';plot.growth=0;}farm.farm.inputs.water=100000;if(granted)R.grant(c,'agri',3000);tick(c,120);return farm.farm.plots.reduce((total,plot)=>total+plot.growth,0);};
  const plainGrowth=grow(false),boostedGrowth=grow(true);
  assert(plainGrowth>0,'orchard crops never grew');
  assert(Math.abs(boostedGrowth/plainGrowth-1.3)<.02,'agriculture research did not speed up growth: '+plainGrowth+' -> '+boostedGrowth);
  const harvest=granted=>{const c=city(),home=build(c,'res',34,64),farm=build(c,'orchard',...SPOT.orchard);farm.farm.inputs.water=100000;farm.farm.plots[0].state='READY';if(granted)R.grant(c,'agri',3000);const picker=person(c,home,farm,2);picker.activity={kind:'harvest',lotId:farm.id,plot:0};picker.state='WALK_FARM_TASK';picker.onArrival='activity_work';c.sim.arrive(picker);tick(c,12);return {stock:farm.farm.stock.fruit,produced:c.s.rural.produced.fruit||0};};
  const plain=harvest(false),boosted=harvest(true);
  assert.equal(plain.stock,35);
  assert.equal(boosted.stock,45.5,'agriculture level 6 should raise the harvest by thirty percent');
  assert(plain.produced>0&&boosted.produced>plain.produced);
});

test('commerce research sells bigger grocery baskets per trip and raises real collected tax',()=>{
  const basket=granted=>{const c=city(),home=build(c,'res',34,64),shop=build(c,'food',...SPOT.food);person(c,home,shop,2);tick(c,1);shop.shop.stock.grain=40;const shopper=person(c,home,null,2,'WALK_ACTIVITY_RETURN');shopper.wallet.cash=1000;shopper.activity={kind:'shop',targetId:shop.id,lotId:home.id};shopper.onArrival='activity_shop';if(granted)R.grant(c,'commerce',3000);c.sim.arrive(shopper);return {bag:shopper.foodBag||0,basket:R.commerceUnits(c),left:shop.shop.stock.grain,paid:1000-shopper.wallet.cash,sold:c.s.rural.retailSold||0};};
  const plain=basket(false),boosted=basket(true);
  assert.equal(plain.bag,5,'a plain household trip bought '+plain.bag+' units instead of five');
  assert.equal(plain.basket,0);
  assert.equal(boosted.basket,3);
  assert.equal(boosted.bag,8,'commerce level 6 should add three units to the basket');
  assert.equal(plain.left,35);
  assert.equal(boosted.left,32);
  assert.equal(boosted.paid,32);
  assert.equal(boosted.sold,8);
  const taxed=granted=>{const c=city(),home=build(c,'res',34,64);person(c,home,home,2,'HOME');if(granted){R.grant(c,'commerce',500);R.grant(c,'industry',500);}M.settle(c);const last=M.ensure(c).history.at(-1);return {assessed:last.propertyAssessed,collected:last.items['income:住宅房產稅']||0};};
  const base=taxed(false),raised=taxed(true);
  assert(base.assessed>0&&base.collected>0,'no property tax was assessed or collected');
  assert(raised.collected>base.collected,'research did not raise collected tax: '+base.collected+' -> '+raised.collected);
  assert(Math.abs(R.taxMultiplier(M.createNew(11))-1)<1e-9);
});

test('schooling itself feeds education research, and that research makes every real lesson cover more ground',()=>{
  const lesson=granted=>{const c=city(),home=build(c,'res',34,64),school=build(c,'school',...SPOT.school),pupil=person(c,home,school,0,'HOME');pupil.ageYears=9;pupil.schoolCredits={};pupil.serviceVisit={kind:'education',lotId:school.id};if(granted)R.grant(c,'education',3000);const before=R.ensure(c).points.education;return {ok:P.completeLesson(c.sim,pupil,school),credits:pupil.schoolCredits['0'],gained:R.ensure(c).points.education-before,speed:R.educationSpeed(c)};};
  const plain=lesson(false),boosted=lesson(true);
  assert(plain.ok&&boosted.ok,'the school refused an eligible pupil');
  assert(plain.credits===1&&plain.speed===1);
  assert.equal(plain.gained,8,'a completed school lesson did not add education research');
  assert(Math.abs(boosted.credits-1.24)<1e-9,'education level 6 should teach twenty-four percent faster, got '+boosted.credits);
  assert.equal(boosted.gained,8);
});

test('military research cuts deployment cost and speeds up real academy training',()=>{
  const c=city();
  R.grant(c,'military',500);
  const m=R.militaryModifiers(c);
  assert.equal(m.level,3);
  assert(m.damage>1&&m.cost<1&&m.training>1);
  const train=granted=>{const city1=city(),home=build(city1,'res',34,64),academy=build(city1,'academy',...SPOT.academy);person(city1,home,academy,2);const trainee=person(city1,home,academy,2,'DEFENSE_CLASS');trainee.defenseTraining={lotId:academy.id,course:'military',remaining:40};if(granted)R.grant(city1,'military',500);tick(city1,37);return trainee.securityCredits.military||0;};
  assert.equal(train(false),0,'an untrained cohort finished four lessons without the full school time');
  assert.equal(train(true),1,'military research did not shorten the real training course');
});

test('every building reports its own research output and unstaffed buildings claim none',()=>{
  const c=city(),home=build(c,'res',34,64),heavy=build(c,'heavy',...SPOT.heavy),idle=build(c,'ind',114,86,2);
  for(let i=0;i<2;i++)person(c,home,heavy,2);
  tick(c,60);
  const info=c.operationStatus(heavy.id);
  assert(info.research&&info.research.onSite===2,'building status did not report on-site research staff');
  assert(info.research.label.includes('重化工業到班 2 人'),info.research.label);
  assert(info.purpose.includes('研究'),info.purpose);
  assert(!c.operationStatus(idle.id).research,'an empty plant claimed research output');
});

test('research survives saving and the loaded city keeps accumulating without cluttering the save',()=>{
  const {c}=staffed('heavy',2,90);
  const before=R.ensure(c).points.industry;
  const copy=new F.FineCity(JSON.parse(c.serialize()));
  assert.deepEqual(R.ensure(copy).points,R.ensure(c).points);
  assert(R.ensure(copy).levels.industry>=1);
  tick(copy,60);
  assert(R.ensure(copy).points.industry>before,'the loaded city stopped doing research');
  assert(!JSON.stringify(c.serialize()).includes('workAccessCache'));
});

console.log(count+' research and industry-technology checks passed');
