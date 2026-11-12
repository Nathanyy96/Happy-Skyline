'use strict';const assert=require('assert/strict');require('./dist/war');const {Simulation,edge}=BayfrontSimulation,{shape}=BayfrontNetwork,T=BayfrontTraffic;let total=0;const test=(name,fn)=>{fn();total++;console.log('PASS '+name);};const tick=(c,t)=>{for(let i=0;i<t*20;i++)c.step(.05);};function city(){const c=BayfrontMunicipal.createNew(11);c.s.development.nextArrival=1e9;const n=c.sim.s.defense.neighbor;n.nextArrival=n.nextDecision=n.nextDeployment=1e9;c.setDefensePolicy('attacks',false);const arrive=c.sim.arrive;c.sim.arrive=function(m){if(m.onArrival==='traffic_test_done'){m.onArrival=null;m.state='TEST_DONE';this.free(m);return;}return arrive.call(this,m);};return c;}function car(id,route,d=0){const p=BayfrontNetwork.position(route[0],d);return {id,role:'car',state:'RESPONDING',route,index:0,d,x:p.x,y:p.y,heading:p.heading,velocity:0,onArrival:'traffic_test_done',length:2.3,junctionClaims:{}};}function turn(id='J'){return {id:id+'-turn',...shape([{x:0,y:0},{x:4,y:0}]),mode:'car',kind:'junction',junction:id};}function road(id='exit'){return {id,...shape([{x:4,y:0},{x:25,y:0}]),mode:'car',kind:'road'};}
function mergeFixture(legacy=false){const c=city(),sim=c.sim,net=sim.network,change=[...net.edges.values()].find(e=>e.kind==='lanechange'&&e.points[0].x>=35&&e.points[0].x<60&&e.points.at(-1).x>e.points[0].x),source=net.lanes.find(l=>l.id===change.sourceLane),targetEdge=[...net.edges.values()].find(e=>e.from===change.to&&e.kind==='road'&&e.id.startsWith(change.targetLane+':')),goal=[...net.nodes.values()].filter(n=>n.mode==='car'&&n.id.startsWith(source.id+':')&&n.x>change.points.at(-1).x+18).sort((a,b)=>a.x-b.x)[0];assert(change&&targetEdge&&goal);const route=[change,...net.route(change.to,goal.id,'car').map(id=>net.edges.get(id))],a=car(100,route),b=car(101,[targetEdge]);a.replanGoal={x:goal.x,y:goal.y};a.held='previous-junction';a.junctionClaims={'previous-junction':3};a.releaseAfter=3;sim.locks.set(a.held,'C100');b.state='NEEDS_REPLAN';sim.s.vehicles.push(a,b);if(legacy){const {carHome,edge}=BayfrontSimulation,{dist,shape}=BayfrontNetwork,copy=x=>JSON.parse(JSON.stringify(x));sim.reroute=eval('({'+require('fs').readFileSync('design/traffic-reroute-baseline.txt','utf8')+'})').reroute;}return {c,sim,a,b,change,goal};}
test('a blocked merge reroutes within seconds while preserving physical spacing, destination and finite junction claims',()=>{const old=mergeFixture(true);tick(old.c,12);assert.equal(old.a.x,old.change.points[0].x);const {c,sim,a,b,change,goal}=mergeFixture();let previous={x:a.x,y:a.y},replanned=null;for(let i=0;i<400;i++){c.step(.05);assert(Math.hypot(a.x-previous.x,a.y-previous.y)<=.161,'vehicle teleported');previous={x:a.x,y:a.y};if(a.routeSearchStatus?.outcome==='changed'&&replanned===null)replanned=c.s.time;if(a.state==='TEST_DONE')break;}assert(replanned!==null&&replanned<4,'merge did not replan promptly');assert(a.x>b.x+6);assert.equal(a.replanGoal.x,goal.x);assert(!sim.locks.has('previous-junction'));assert.equal(a.state,'TEST_DONE');});
test('an older eligible vehicle gets a free junction before a later vehicle earlier in the update array',()=>{const c=city(),s=c.sim,e=turn(),out=road(),older=car(20,[e,out]),newer=car(1,[{...e,id:'other-turn',...shape([{x:0,y:6},{x:4,y:0}])},out]),owner=car(30,[e,out],1);owner.held='J';owner.junctionClaims={J:Infinity};s.s.vehicles=[newer,older,owner];s.restoreLocks();s.move(older,.05);assert.equal(older.d,0);s.free(owner);owner.state='OUTSIDE';s.move(newer,.05);assert.equal(newer.d,0);assert.equal(newer.stoppedFor,'依序等待路口通行');s.move(older,.05);assert(older.d>0);assert.equal(s.locks.get('J'),'C20');});
test('a queue head with a blocked chosen exit does not prevent a different clear movement',()=>{const c=city(),s=c.sim,e=turn(),out=road(),other=road('other-exit'),head=car(20,[e,out]),follower=car(21,[{...e,id:'other-turn',...shape([{x:0,y:6},{x:4,y:0}])},other]),blocker=car(22,[out]);s.s.vehicles=[head,follower,blocker];s.move(head,.05);assert.equal(head.d,0);s.move(follower,.05);assert(follower.d>0);assert.equal(s.locks.get('J'),'C21');});
test('a missing junction owner cannot leave a permanent red wait',()=>{const c=city(),s=c.sim,a=car(1,[turn(),road()]);s.s.vehicles=[a];s.locks.set('J','C99999');s.move(a,.05);assert(a.d>0);assert.equal(s.locks.get('J'),'C1');});
test('same-crosswalk pedestrians share a bounded cohort, and vehicles wait until every walker clears',()=>{const c=city(),s=c.sim,e={id:'crossing',...shape([{x:0,y:0},{x:8,y:0}]),mode:'walk',kind:'crosswalk',junction:'J'},p1={...car(11,[e]),role:undefined,state:'WALK_TEST',maxSpeed:.8},p2={...car(12,[e]),role:undefined,state:'WALK_TEST',maxSpeed:2},p3={...car(13,[e]),role:undefined,state:'WALK_TEST'},a=car(1,[turn(),road()]);s.s.people=[p1,p2,p3];s.s.vehicles=[a];s.move(p1,.05);s.move(p2,.05);assert.equal(T.claimants(s,'J').length,2);s.move(a,.05);assert.equal(a.d,0);s.move(p2,5);assert.equal(p2.state,'TEST_DONE');assert.equal(T.claimants(s,'J').length,1);s.move(a,.05);assert.equal(a.d,0);s.clock=2.1;s.move(p3,.05);assert.equal(p3.d,0);s.move(p1,11);s.move(a,.05);assert(a.d>0);assert.equal(p3.d,0);});
test('a stopped queued lane changer does not mutually reserve an otherwise empty merge forever',()=>{const c=city(),s=c.sim,start={x:0,y:0},end={x:8,y:1.5},e={id:'merge-a',...shape([start,end]),mode:'car',kind:'lanechange',targetLane:'target',sourceLane:'source'},a=car(1,[e]),b=car(2,[{...e,id:'merge-b'}]);s.s.vehicles=[a,b];s.move(a,.05);assert(a.d>0);s.move(b,.05);assert.equal(b.d,0);assert(b.waitSince!=null);});
test('unrelated private access paths with the same tag cannot create phantom front cars',()=>{const c=city(),s=c.sim,a=car(1,[edge([{x:0,y:0},{x:10,y:0}],'car','access')]),b=car(2,[edge([{x:100,y:100},{x:110,y:100}],'car','access')],.1);s.s.vehicles=[a,b];s.move(a,.05);assert(a.d>0);});
test('the spatial index updates positions immediately for later vehicles in the same fixed step',()=>{const c=city(),s=c.sim,a=car(1,[edge([{x:0,y:0},{x:50,y:0}],'car','moving')],15.95);s.s.vehicles=[a,...Array.from({length:25},(_,i)=>car(i+2,[edge([{x:100+i*20,y:100},{x:110+i*20,y:100}],'car','dummy'+i)]))];s.trafficFrameActive=true;T.candidates(s,a,10);s.move(a,.1);assert(a.x>16);assert(T.candidates(s,{x:20,y:0},4).includes(a));s.trafficFrameActive=false;});
test('multi-destination congestion routing matches separate weighted searches exactly',()=>{const c=city(),n=c.sim.network,nodes=[...n.nodes.values()].filter(n=>n.mode==='car'),edges=[...n.edges.keys()];for(let i=0;i<20;i++){const from=nodes[i*7%nodes.length].id,targets=Array.from({length:6},(_,k)=>nodes[(i*11+k*17)%nodes.length].id),blocked=new Set(i%2?[edges[i%edges.length]]:[]),penalties={[edges[(i*13)%edges.length]]:48};const many=n.routesFrom(from,targets,'car',blocked,penalties);for(const to of targets)assert.deepEqual(many.get(to),n.routeUncached(from,to,'car',blocked,penalties));}});
test('walkers waiting on invalid routes release old crossings and leave the queue on load',()=>{
 const c=city(),sim=c.sim,e={...turn('stale'),mode:'walk',kind:'crosswalk'};
 const waiting={...car(31,[e],1),role:undefined,state:'NEEDS_REPLAN',held:e.junction,junctionClaims:{[e.junction]:Infinity},
  junctionWait:{id:e.junction,ticket:1,since:0}};
 const walking={...car(32,[e]),role:undefined,state:'WALK_TEST',junctionWait:{id:e.junction,ticket:2,since:0}};
 sim.s.people=[waiting,walking];
 sim.restoreLocks();
 assert.equal(sim.locks.has(e.junction),false);
 sim.move(walking,.05);
 assert(walking.d>0);
 assert.equal(sim.locks.get(e.junction),'P32');
});
test('a pedestrian crosses after 12 seconds and waits normally at the next occupied crossing',()=>{
 const c=city(),sim=c.sim;
 const crossing=(id,x)=>({id,mode:'walk',kind:'crosswalk',junction:id,...shape([{x,y:0},{x:x+14,y:0}])});
 const first=crossing('first-crossing',0),next=crossing('second-crossing',14);
 const pedestrian={...car(81,[first,next]),role:undefined,state:'WALK_TEST'};
 const owners=[car(82,[first],2),car(83,[next],2)];
 for(const [i,owner] of owners.entries()){
  const key=[first,next][i].junction;
  owner.held=key;owner.junctionClaims={[key]:Infinity};
 }
 sim.s.people=[pedestrian];
 sim.s.vehicles=owners;
 sim.restoreLocks();
 sim.move(pedestrian,.05);
 sim.clock=11.95;
 sim.move(pedestrian,.05);
 assert.equal(pedestrian.d,0);
 sim.clock=12;
 sim.move(pedestrian,8);
 assert(pedestrian.d>8&&pedestrian.index===0);
 assert.equal(sim.locks.get(first.junction),'C82');
 sim.clock=20;
 sim.move(pedestrian,8);
 assert.equal(pedestrian.index,1);
 assert.equal(pedestrian.d,0);
 assert.equal(pedestrian.waitSince,20);
 assert(!Object.hasOwn(pedestrian.junctionClaims,first.junction));
});
console.log(total+' congestion recovery, junction fairness and spatial query checks passed');
