'use strict';
/* Coastal container terminal: placement, honest failure reasons, staffing status and real container trade. */
const assert=require('node:assert/strict');require('./dist/war');
const D=BayfrontDevelopment,M=BayfrontMunicipal,F=BayfrontFine,H=BayfrontHarbor;
let passed=0;const test=(name,fn)=>{fn();passed++;console.log('PASS '+name);};
const tick=(c,t)=>{for(let i=0;i<Math.round(t*20);i++)c.step(.05);};

test('a click a few metres off the usable shoreline still finds a legal quay and can be built',()=>{
 const c=M.createNew(7);
 const direct=c.planLot('harbor',124,90,0);assert(direct.ok,direct.reason);
 const nearMiss=c.planLot('harbor',124,84,0);
 assert(nearMiss.ok,'near-miss click was rejected: '+nearMiss.reason);
 assert(nearMiss.snapped&&(nearMiss.snapped.dx||nearMiss.snapped.dy),'placement was not reported as snapped');
 assert(nearMiss.lot.berthOffset>=8&&nearMiss.lot.berthOffset<=20,'quay stand-off not chosen: '+nearMiss.lot.berthOffset);
 const depth=H.depth(c,H.berth(nearMiss.lot).x,H.berth(nearMiss.lot).y);
 assert(depth>=2,'snapped quay is shallower than 2 m: '+depth.toFixed(2));
 const again=c.planLot('harbor',124,84,0);
 assert.equal(again.ok,true,'repeat plan must stay stable (cached)');
 assert.equal(again.lot.x,nearMiss.lot.x);assert.equal(again.lot.y,nearMiss.lot.y);
 const built=c.buildLot(nearMiss);
 assert(built.ok,built.reason);
 assert.equal(built.lot.berthOffset,nearMiss.lot.berthOffset);
 assert.equal(c.planLot('harbor',124,84,0).ok,false,'the now-occupied spot must stop reporting a free quay');
});

test('an inland click fails for the real reason instead of a generic land message',()=>{
 const c=M.createNew(7);
 const inland=c.planLot('harbor',300,300,0);
 assert.equal(inland.ok,false);
 assert(inland.reason.includes('航道'),'unexpected inland reason: '+inland.reason);
 const unowned=c.planLot('harbor',420,260,0);
 if(!unowned.ok)assert(/尚未購買|航道|需位於可建土地|重疊/.test(unowned.reason),'unexpected unowned reason: '+unowned.reason);
});

test('an unstaffed terminal says so instead of staying silent',()=>{
 const c=D.createStarter(false);
 const plan=c.planLot('harbor',124,90,0);const l=c.buildLot(plan).lot;
 tick(c,200);
 const status=c.portStatus(l.id);
 assert.equal(status.staff,0);
 assert(status.reason&&status.reason.includes('港務員'),'no staffing status: '+status.reason);
 assert.equal(status.imported,0);
});

test('with staff and a walkway the terminal actually moves containers and collects port fees',()=>{
 const c=D.createStarter(true);
 for(let i=0;i<10;i++){const p=c.planLot('res',40+i*16,64,0);if(p.ok)c.buildLot(p);}
 const plan=c.planLot('harbor',124,90,0),l=c.buildLot(plan).lot;
 const front=F.local(l,l.w/2,l.h+.1);
 const walk=c.planRoad('walk',{x:front.x,y:80},{x:front.x,y:front.y});
 assert(walk.ok,'walkway to the quay failed: '+walk.reason);c.buildRoad(walk);
 tick(c,1200);
 const status=c.portStatus(l.id);
 assert(status.staff>0,'no worker was ever assigned to the terminal');
 assert(status.imported>0,'no container was ever unloaded: '+JSON.stringify(status.stock));
 assert(status.fees>0,'no port fee was collected');
 assert.equal(status.quay,l.berthOffset||20);
 const moved=c.sim.s.events.some(e=>e.type==='PortContainerUnloaded');
 assert(moved,'no container handling event');
 assert.equal(c.portStatus(l.id).depth>=2,true);
});
console.log(passed+' container terminal checks passed');
