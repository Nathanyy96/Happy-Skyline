'use strict';
/* Sea traffic: fishing boats that really sail and land a catch, and bulk carriers that call for bulk cargo. */
const assert=require('node:assert/strict');require('./dist/war');
const D=BayfrontDevelopment,M=BayfrontMunicipal,F=BayfrontFine,L=BayfrontLogistics;
let passed=0;const test=(name,fn)=>{fn();passed++;console.log('PASS '+name);};
const until=(c,fn,limit=30000)=>{for(let i=0;i<limit;i++){if(fn())return true;c.step(.05);}return fn();};
function terminal(){const c=D.createStarter(true);for(let i=0;i<10;i++){const p=c.planLot('res',40+i*16,64,0);if(p.ok)c.buildLot(p);}const l=c.buildLot(c.planLot('harbor',124,90,0)).lot;const front=F.local(l,l.w/2,l.h+.1);const walk=c.planRoad('walk',{x:front.x,y:80},{x:front.x,y:front.y});if(walk.ok)c.buildRoad(walk);return {c,l};}

test('a fishing boat leaves the quay, catches fish and lands the catch in the port stock',()=>{
 const {c,l}=terminal();l.port.nextFisher=0;l.port.nextShip=1e9;
 assert(until(c,()=>c.sim.s.events.some(e=>e.type==='FishingBoatProcured'),6000),'no fishing boat was procured');
 const boat=()=>c.sim.s.vehicles.find(v=>v.role==='fishing_boat');
 assert(boat(),'the fishing boat does not exist');
 assert(until(c,()=>['SAILING_OUT_FISH','FISHING','SAILING_IN_FISH'].includes(boat()?.state),14000),'the boat never sailed: '+boat()?.state+' / '+(boat()?.stoppedFor||''));
 assert(until(c,()=>c.sim.s.events.some(e=>e.type==='FishingGroundsReached'),16000),'the boat never reached the fishing grounds');
 assert(until(c,()=>c.sim.s.events.some(e=>e.type==='FishingHaul'),20000),'the boat never caught anything');
 assert(until(c,()=>c.sim.s.events.some(e=>e.type==='FishingCatchLanded'),20000),'the catch was never landed');
 assert(l.port.stock.fish>0,'no fish in the port stock: '+JSON.stringify(l.port.stock));
 assert(c.portStatus(l.id).caught>0,'the port did not record the catch');
 assert.equal(c.portStatus(l.id).ships.some(v=>v.vessel==='fishing'),true);
 assert.equal(boat().state,'MOORED');
 assert(boat().trips>=1,'the trip was not counted');
});

test('bulk cargo on the quay makes the terminal order a bulk carrier instead of the container line',()=>{
 const {c,l}=terminal();l.port.nextFisher=1e9;l.port.nextShip=0;l.port.stock.grain=80;
 assert(until(c,()=>c.sim.s.events.some(e=>e.type==='BulkCarrierOrdered'),8000),'no bulk carrier was ordered for bulk cargo');
 const ship=c.sim.s.vehicles.find(v=>v.role==='cargo_ship'&&v.vessel==='bulk');
 assert(ship,'no bulk vessel exists');
 assert(Object.keys(ship.manifest).includes('grain'),'bulk manifest: '+JSON.stringify(ship.manifest));
 assert.equal(c.portStatus(l.id).ships.some(v=>v.vessel==='bulk'),true);
 assert(until(c,()=>c.sim.s.events.some(e=>e.type==='BulkCargoDischarged'),24000),'bulk cargo was never discharged');
 assert(l.port.imported>0,'the discharged bulk cargo was not booked as an import');
});

test('an empty quay still orders the container line and keeps the old discharge event',()=>{
 const {c,l}=terminal();l.port.nextFisher=1e9;l.port.nextShip=0;
 assert(until(c,()=>c.sim.s.events.some(e=>e.type==='CargoShipOrdered'),8000),'no container ship was ordered');
 const ship=c.sim.s.vehicles.find(v=>v.role==='cargo_ship');
 assert(ship);assert.equal(ship.vessel,'container');
 assert(until(c,()=>c.sim.s.events.some(e=>e.type==='PortContainerUnloaded'),24000),'containers were never unloaded');
});

test('markets demand landed fish and company freight accepts it as a cargo',()=>{
 const {c,l}=terminal();
 let market=null;for(const [x,y]of [[40,90],[40,108],[100,120],[60,120]]){if(market)break;const p=c.planLot('market',x,y,0);if(p.ok)market=c.buildLot(p).lot;}
 assert(market,'no free spot could be found for a market');
 for(let i=0;i<40;i++)c.step(.05);
 assert(L.demand(c,market,'fish')>0,'markets do not demand fish');
 const order=c.requestFreight(l.id,market.id,'fish',l.id,10);
 assert(!String(order.reason||'').includes('種類'),'fish is not an accepted freight resource: '+order.reason);
});

console.log(passed+' sea traffic checks passed');
