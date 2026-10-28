'use strict';
/* Opposing flows, junction contention and a creeping vehicle must all make progress. */
const assert=require('node:assert/strict');require('./dist/war');
const M=BayfrontMunicipal,N=BayfrontNetwork;
let passed=0;const test=(name,fn)=>{const value=fn();passed++;console.log('PASS '+name);return value;};

function ring(){const c=M.createNew(11);c.s.development.enabled=false;c.s.development.nextArrival=1e9;
 const n=c.sim.s.defense.neighbor;n.nextArrival=n.nextDecision=n.nextDeployment=1e9;c.setDefensePolicy('attacks',false);
 const build=(a,b)=>{const p=c.planRoad('twoway',a,b);if(p.ok)c.buildRoad(p);};
 build({x:44,y:80},{x:44,y:180});build({x:44,y:180},{x:144,y:180});build({x:144,y:180},{x:144,y:80});build({x:144,y:80},{x:44,y:80});
 build({x:94,y:80},{x:94,y:180});build({x:44,y:130},{x:144,y:130});
 return c;}

test('opposing flows on the real network never stay mutually blocked and every car keeps looping',()=>{
 const c=ring(),sim=c.sim,net=sim.network,starts=[...net.nodes.values()].filter(n=>n.mode==='car'&&n.x>40&&n.x<148&&n.y>=78&&n.y<=182&&n.out.length).slice(0,12);
 const cars=[];let id=9000;
 for(const [i,start] of starts.entries()){for(const [k,target] of starts.entries()){if(i===k)continue;const ids=net.routesFrom(start.id,[target.id],'car',new Set(),{}).get(target.id);if(!ids?.length)continue;
  cars.push({id:id++,role:'car',state:'DRIVING_WORK',route:ids.map(e=>net.edges.get(e)),index:0,d:0,x:start.x,y:start.y,heading:0,velocity:0,length:2.3,onArrival:'loop',junctionClaims:{},maxSpeed:3.2});
  if(cars.length>=36)break;}if(cars.length>=36)break;}
 assert(cars.length>=24,'not enough injected cars');
 const arrive=sim.arrive,loops=new Map();
 sim.arrive=function(m){if(m.onArrival!=='loop')return arrive.call(this,m);loops.set(m.id,(loops.get(m.id)||0)+1);m.index=0;m.d=0;m.junctionClaims={};m.held=null;m.waitSince=null;delete m.junctionWait;const e=m.route[0];m.x=e.points[0].x;m.y=e.points[0].y;};
 sim.s.vehicles.push(...cars);
 const seen=new Map(),mutual=new Map();
 for(let i=0;i<20*300;i++){c.step(.05);if(i%5)continue;
  for(const v of cars){const last=seen.get(v.id);if(!last||Math.hypot(v.x-last.x,v.y-last.y)>.08)seen.set(v.id,{x:v.x,y:v.y,since:sim.clock});else last.dur=sim.clock-last.since;}
  for(let a=0;a<cars.length;a++)for(let b=a+1;b<cars.length;b++){const A=cars[a],B=cars[b];if(Math.hypot(A.x-B.x,A.y-B.y)>3.4)continue;
   const sa=seen.get(A.id),sb=seen.get(B.id);if(!sa||!sb||(sa.dur||0)<5||(sb.dur||0)<5)continue;if(Math.cos((A.heading||0)-(B.heading||0))>-.7)continue;
   const key=A.id+'-'+B.id;mutual.set(key,Math.max(mutual.get(key)||0,Math.min(sa.dur,sb.dur)));}}
 const stalls=[...seen.values()].map(v=>v.dur||0),worstMutual=Math.max(0,...mutual.values());
 assert(Math.max(...stalls)<=20,'a vehicle stayed stuck for '+Math.max(...stalls).toFixed(1)+'s');
 assert(worstMutual<=20,'two opposing vehicles stayed blocked for '+worstMutual.toFixed(1)+'s');
 assert(loops.size>=20,'too few vehicles completed a loop');
 assert([...loops.values()].every(n=>n>=1));
 const unstuck=sim.s.events.filter(e=>e.type==='TrafficUnstuck').length;
 assert(unstuck<=3,'watchdog fired too often: '+unstuck);
 assert(sim.locks.size<=cars.length*2,'junction locks leaked: '+sim.locks.size);
 return {cars:cars.length,worst:Math.max(...stalls),worstMutual,loops:loops.size,unstuck,locks:sim.locks.size};
});

test('a vehicle denied a junction for twelve seconds forces through instead of waiting forever',()=>{
 const c=M.createNew(11),sim=c.sim,{shape}=BayfrontNetwork;
 const make=id=>{const turn={id:id+'-turn',...shape([{x:0,y:0},{x:4,y:0}]),mode:'car',kind:'junction',junction:'J1'},exit={id:id+'-exit',...shape([{x:4,y:0},{x:20,y:0}]),mode:'car',kind:'road'};
  return {id,role:'car',state:'DRIVING_WORK',route:[turn,exit],index:0,d:0,x:0,y:0,heading:0,velocity:0,length:2.3,junctionClaims:{}};};
 const holder=make(1),waiter=make(2);
 holder.held='J1';holder.junctionClaims={J1:Infinity};
 sim.s.vehicles=[holder,waiter];sim.locks.set('J1','C1');sim.clock=0;
 sim.move(waiter,.05);
 assert.equal(waiter.d,0,'a polite vehicle must not cut through');
 assert.equal(waiter.stoppedFor,'等待路口／場內作業空間');
 waiter.waitSince=sim.clock-12;
 sim.move(waiter,.05);
 assert(waiter.d>0,'a vehicle stuck for 12 s must be able to force through');
 assert(waiter.forcedTrafficDistance>0,'forced progress must be recorded for recovery');
});
console.log(passed+' vehicle deadlock checks passed');
