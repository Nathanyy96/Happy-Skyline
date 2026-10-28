'use strict';
/* Military logistics: a real ammunition depot, barracks magazines and trucks that carry shells and rations. */
const assert=require('node:assert/strict');require('./dist/war');
const D=BayfrontDefense,O=BayfrontOperations,M=BayfrontMunicipal,F=BayfrontFine,W=BayfrontWar;
let passed=0;const test=(name,fn)=>{fn();passed++;console.log('PASS '+name);};
const tick=(c,t)=>{for(let i=0;i<Math.round(t*20);i++)c.step(.05);};
const until=(c,fn,limit=20000)=>{for(let i=0;i<limit;i++){if(fn())return true;c.step(.05);}return fn();};
function build(c,type,x,y,rotation=0){const p=c.planLot(type,x,y,rotation);assert(p.ok,type+': '+p.reason);const r=c.buildLot(p);assert(r.ok,r.reason);return r.lot;}
function staff(c,l,n=3){for(let i=0;i<n;i++){const p={id:c.sim.s.nextPerson++,homeId:null,jobId:l.id,state:'WORKING',health:100,worker:true,ageYears:30,settled:true,education:2,x:l.x+l.w/2,y:l.y+l.h-2,route:[],index:0,d:0,wallet:{cash:0}};c.sim.s.people.push(p);}}
function unit(c,l,kind){const ids=[],at={x:l.x+l.w/2,y:l.y+l.h-2};for(let i=0;i<D.TYPES[kind].crew;i++){const p={id:c.sim.s.nextPerson++,external:true,health:100,jobId:null,worker:false,x:at.x,y:at.y,state:'WORKING',route:[],index:0,d:0};c.sim.s.people.push(p);ids.push(p.id);}return D.newUnit(c.sim,kind,'player',at,ids,l.id);}
function fixture(roads=false){const c=M.createNew(11);c.setDefensePolicy('attacks',false);c.s.development.nextArrival=1e9;if(roads)for(const [a,b]of [[{x:116,y:80},{x:116,y:120}],[{x:20,y:120},{x:116,y:120}],[{x:128,y:80},{x:180,y:80}],[{x:20,y:112},{x:180,y:112}]]){const p=c.planRoad('twoway',a,b);if(p.ok)c.buildRoad(p);}return c;}

test('the ammunition depot is a real defense building with a shell production line',()=>{
 const c=fixture();
 assert.equal(Bayfront.CAT.arsenal.group,'defense');
 assert.deepEqual(F.LOTS.arsenal,[16,14]);
 assert(M.PUBLIC.has('arsenal'),'the depot cannot be opened or paused like other public facilities');
 assert.equal(O.factories.arsenal.input,'goods');
 assert.equal(O.factories.arsenal.output,'ammo');
 const b=build(c,'barracks',20,86,2),mag=D.magazineFor(b);
 assert.equal(mag.ammo,0);assert.equal(mag.missiles,0);assert.equal(mag.capacity.ammo,240);assert.equal(mag.capacity.missiles,24);
 const stock=D.arsenalStock(build(c,'arsenal',46,86,2));
 assert.equal(stock.ammo,0);assert.equal(stock.missiles,0);assert.equal(stock.rations,0);
});

test('delivered industrial goods become shells, then part of them are assembled into missiles',()=>{
 const c=fixture(),arsenal=build(c,'arsenal',20,86,2);
 staff(c,arsenal,3);
 assert(until(c,()=>!arsenal.construction,600),'the depot never finished construction');
 O.op(arsenal).inputs.goods=40;
 assert(until(c,()=>(O.op(arsenal).stock.ammo||0)>=20,2000),'no shells were produced from delivered goods: '+JSON.stringify(O.op(arsenal).stock));
 assert(O.op(arsenal).inputs.goods<40,'goods were not consumed');
 assert(c.sim.s.events.some(e=>e.type==='GoodsProduced'&&e.lotId===arsenal.id));
 assert(until(c,()=>(O.op(arsenal).stock.missiles||0)>=1,2000),'no missiles were assembled at the depot');
 assert((O.op(arsenal).stock.ammo||0)>=24,'the missile line ate the whole shell reserve');
 assert(c.sim.s.events.some(e=>e.type==='MissilesAssembled'&&e.lotId===arsenal.id));
});

test('a deployed unit draws shells from its barracks magazine and spends no money',()=>{
 const c=fixture();build(c,'arsenal',46,86,2);
 const b=build(c,'barracks',20,86,2);
 assert(until(c,()=>!b.construction,600));
 const u=unit(c,b,'tank');u.state='READY';u.ammo=5;
 const mag=D.magazineFor(b),paid=()=>M.ensure(c).ledger.some(e=>e.label==='軍警彈藥補給')||(c.sim.s.defense.budget?.spent||0)>0;
 u.nextSupply=0;tick(c,2);
 assert.equal(u.ammo,5,'the unit refilled while its magazine was empty');
 assert(u.ammoShortage,'an empty magazine was not reported');
 mag.ammo=30;u.nextSupply=0;tick(c,2);
 assert.equal(u.ammo,D.TYPES.tank.ammo,'the magazine did not issue shells');
 assert.equal(mag.ammo,30-(D.TYPES.tank.ammo-5));
 assert(!paid(),'the depot existed yet the paid emergency purchase still ran');
 assert(c.sim.s.events.some(e=>e.type==='BarracksAmmoIssued'&&e.unitId===u.id));
});

test('a missile launcher consumes real missiles instead of shells',()=>{
 const c=fixture();build(c,'arsenal',46,86,2);
 const b=build(c,'barracks',20,86,2);
 assert(until(c,()=>!b.construction,600));
 const u=unit(c,b,'missile');u.state='READY';u.ammo=1;
 const mag=D.magazineFor(b);
 mag.ammo=40;u.nextSupply=0;tick(c,2);
 assert.equal(u.ammo,1,'shells were issued to a missile launcher');
 mag.missiles=12;u.nextSupply=0;tick(c,2);
 assert.equal(u.ammo,D.TYPES.missile.ammo);
 assert.equal(mag.ammo,40,'missile issue consumed shells');
 assert.equal(mag.missiles,12-(D.TYPES.missile.ammo-1));
});

test('cities without any ammunition depot keep paid emergency procurement',()=>{
 const c=fixture();
 const b=build(c,'barracks',20,86,2);
 assert(until(c,()=>!b.construction,600));
 c.s.funds=100000;assert(c.allocateMilitaryFunds(2000).ok);
 const u=unit(c,b,'armored');u.state='READY';u.ammo=1;u.nextSupply=0;
 const spent=c.sim.s.defense.budget.spent;
 tick(c,3);
 assert.equal(u.ammo,D.TYPES.armored.ammo);
 assert(c.sim.s.defense.budget.spent>spent,'the emergency purchase was free');
 assert(!u.ammoShortage);
});

test('the supply truck loads shells at the depot, buys rations at the food factory and delivers both',()=>{
 const c=fixture(true);
 const arsenal=build(c,'arsenal',46,86,2),factory=build(c,'foodfactory',74,88,0);
 const b=build(c,'barracks',20,86,2);
 assert(until(c,()=>!arsenal.construction&&!factory.construction&&!b.construction,900));
 O.op(arsenal).stock.ammo=80;
 O.op(factory).stock.meals=20;
 const factoryCash=factory.company?factory.company.cash:0;
 c.s.funds=20000;c.allocateMilitaryFunds(5000);
 const lead=unit(c,b,'tank'),truck=unit(c,b,'transport');
 lead.state='READY';lead.ammo=1;lead.rations=1;lead.needsRations=true;lead.campaignId='T1';
 Object.assign(D.actor(c.sim,lead),{x:34,y:112});
 truck.state='READY';truck.campaignSupport=true;truck.campaignId='T1';truck.mission='offensive';
 const delivered=()=>c.sim.s.events.some(e=>e.type==='FieldSuppliesDelivered');
 for(let i=0;i<8000&&!delivered();i++){W.supply(c.sim,truck,lead);c.step(.05);}
 const events=c.sim.s.events.map(e=>e.type);
 assert(delivered(),'the truck never reached the front: '+truck.state+' / '+(c.sim.s.war.campaign.status||''));
 assert(events.includes('FieldSuppliesLoaded'),'no shells were loaded at the depot: '+events.slice(-8).join(','));
 assert(events.includes('BarracksMagazineReplenished'),'the barracks magazine was never replenished');
 assert(events.includes('FieldRationsProcured'),'no rations were bought at the food factory');
 assert(events.includes('FieldSuppliesDelivered'),'nothing was delivered to the front');
 assert(O.op(arsenal).stock.ammo<80,'the depot stock was not consumed');
 assert(O.op(factory).stock.meals<20,'the food factory meals were not picked up');
 assert(c.sim.s.defense.budget.spent>=50,'the military budget did not pay for the rations');
 if(factory.company)assert(factory.company.cash>factoryCash,'the food factory was not paid for the rations');
 assert(lead.ammo>1,'the front-line unit received no shells');
 assert(lead.rations>1&&!lead.needsRations,'the front-line unit received no rations');
 assert(c.sim.s.defense.budget.balance<5000,'the ration purchase did not come out of the military budget');
});

test('with no depot the truck only buys emergency shells out of a funded military budget',()=>{
 const c=fixture(true);
 const b=build(c,'barracks',20,86,2);
 assert(until(c,()=>!b.construction,600));
 const lead=unit(c,b,'tank'),truck=unit(c,b,'transport');
 lead.state='READY';lead.ammo=1;lead.campaignId='T2';Object.assign(D.actor(c.sim,lead),{x:34,y:112});
 truck.state='READY';truck.campaignSupport=true;truck.campaignId='T2';truck.mission='offensive';
 const ammo=lead.ammo;
 for(let i=0;i<3000;i++){W.supply(c.sim,truck,lead);c.step(.05);}
 assert.equal(lead.ammo,ammo,'shells appeared without any depot or military funds');
 const status=W.ensure(c.sim).campaign.status;
 assert(status==='補給車等待軍備專款','unexpected campaigning status: '+status+' at '+JSON.stringify({x:D.actor(c.sim,truck).x,y:D.actor(c.sim,truck).y,state:truck.state}));
 assert(c.allocateMilitaryFunds(2000).ok);
 for(let i=0;i<4000&&lead.ammo<=1;i++){W.supply(c.sim,truck,lead);c.step(.05);}
 assert(lead.ammo>1,'a funded emergency procurement never delivered shells');
 assert(c.sim.s.events.some(e=>e.type==='FieldSuppliesLoaded'||e.type==='FieldSuppliesProcured'));
});

console.log(passed+' military supply checks passed');
