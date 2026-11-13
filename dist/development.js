/* Private development, real arrivals and traceable vehicle ownership. */
(function(root){'use strict';
const MAX_ACTIVE_CAR_IMMIGRATIONS=8,MAX_ACTIVE_COACH_IMMIGRATIONS=6;const MAX_TRIPS_PER_ARRIVAL=3,MAX_HOMES_PER_ARRIVAL_STEP=3;
const API=root.BayfrontSimulation||(typeof require==='function'?require('./transit.js'):null);if(typeof require==='function'&&!root.BayfrontTransit)require('./transit.js');
const {Simulation,GameCity,door,front,carHome,edge}=API,{local,bounds,LOTS}=root.BayfrontFine,{CAT}=root.Bayfront;
const TYPES={res:'住宅區',com:'商業區',ind:'工業區',autofactory:'汽車製造用地',cardealer:'汽車銷售用地',erase:'取消劃設'};
for(const [type,name,size,cost,staff]of [['autofactory','汽車製造廠',[20,22],12000,8],['cardealer','汽車商場',[18,16],6500,4],['gateway','城際客運站',[18,18],4200,0]]){LOTS[type]=size;CAT[type]={name,group:type==='gateway'?'transport':'zone',cost,staff:[staff,0,0],desc:type==='gateway'?'無車移居者由城際客運抵達，再步行前往新家。':'私人業者開發；實際到班、製造、交車與購車。'};}
CAT.highres.desc+=' 移居者可自駕或搭乘外地司機駕駛的城際客運入住，不需本地客運員工。';
const FLEET_BUYERS=new Set(['ind','foodfactory','heavy','tech','autofactory','com','food','entertainment','office','farm','orchard','livestock','harbor','riverport']);
const EMERGENCY_TRUCK_PRICE=7800;
const CATALOG={sedan:{name:'家庭轎車',price:1800,material:350,labor:22,model:'sedan'},coach:{name:'城際客運車',price:16000,material:4000,labor:70,model:'bus'},delivery:{name:'配送貨車',price:4200,material:950,labor:34,model:'delivery'},flatbed:{name:'平板貨車',price:7000,material:1600,labor:42,model:'truck-flat'},suv:{name:'休旅車',price:2400,material:500,labor:26,model:'suv'},van:{name:'廂型車',price:3200,material:700,labor:30,model:'van'},truck:{name:'貨車',price:6500,material:1500,labor:40,model:'truck'},bus:{name:'公車',price:14000,material:3500,labor:65,model:'bus'},police:{name:'警車',price:3500,material:900,labor:30,model:'police'},fire:{name:'消防車',price:18000,material:4500,labor:75,model:'firetruck'},ambulance:{name:'救護車',price:9500,material:2200,labor:48,model:'ambulance'},garbage:{name:'垃圾車',price:11000,material:2500,labor:55,model:'garbage-truck'},recycle:{name:'回收車',price:11000,material:2500,labor:55,model:'garbage-truck'},tow:{name:'拖吊車',price:8500,material:1800,labor:45,model:'truck-flat'}};
const copy=o=>JSON.parse(JSON.stringify(o)),distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function ensure(city){return city.s.development??={enabled:true,zones:[],nextZone:1,nextGrowth:0,nextArrival:0,arrivals:0,nextVIN:1,externalCash:10000000,developerCash:150000,ledger:[],produced:0,sold:0,delivered:0,exported:0};}
function transfer(city,from,to,amount,reason,detail={}){amount=Math.round(amount*100)/100;if(!(amount>0)||from.cash+1e-6<amount)return false;from.cash=Math.round((from.cash-amount)*100)/100;to.cash=Math.round((to.cash+amount)*100)/100;const d=ensure(city);if(reason!=='工作薪資')d.ledger.push({time:city.s.time,amount,reason,...detail});root.BayfrontMunicipal?.recordTransfer(city,from,to,amount,reason,detail);if(d.ledger.length>1200)d.ledger.shift();return true;}
function outside(d){return {get cash(){return d.externalCash},set cash(v){d.externalCash=v}};}
function treasury(city){return {get cash(){return city.s.funds},set cash(v){city.s.funds=v}};}
function company(l,d){if(l.company)return l.company;l.company={cash:0,stock:[],line:'sedan',progress:0,materials:0};transfer(nullCity(d),outside(d),l.company,30000,'外部股東投資',{lotId:l.id});return l.company;}
// transfer uses only state, so the same ledger records opening equity and cash trades.
function nullCity(d){return {s:{time:d.clock||0,development:d}};}
function bay(l,index=0){return local(l,l.type==='cardealer'?3+index*4:3+index*4,l.type==='cardealer'?12:l.h-4);}
function stock(sim,l){return sim.s.vehicles.filter(c=>c.stockLotId===l.id&&c.state==='FOR_SALE');}
function body(l){if(l.type==='autofactory')l.bodyRects=[{x:2,y:2,w:12,h:10},{x:15,y:3,w:3,h:7}];if(l.type==='cardealer')l.bodyRects=[{x:3,y:2,w:12,h:6}];if(l.type==='gateway')l.bodyRects=[{x:2,y:2,w:8,h:6}];}
GameCity.prototype.planZone=function(type,a,b){if(!TYPES[type])return {ok:false,reason:'未知分區'};const rect={x:Math.floor(Math.min(a.x,b.x)),y:Math.floor(Math.min(a.y,b.y)),w:Math.abs(Math.floor(a.x)-Math.floor(b.x))+1,h:Math.abs(Math.floor(a.y)-Math.floor(b.y))+1};const ok=type==='erase'?rect.x>=0&&rect.y>=0&&rect.x+rect.w<=this.s.n&&rect.y+rect.h<=this.s.n:this.validRect(rect);const size=LOTS[type],fits=!size||rect.w>=size[0]&&rect.h>=size[1]||size&&rect.w>=size[1]&&rect.h>=size[0],warning=type!=='erase'&&!fits?'分區已保留，但太窄，無法容納完整基地；'+CAT[type].name+'至少需 '+size[0]*1.5+' × '+size[1]*1.5+' m（可旋轉）':'';return {ok,reason:ok?'':'分區必須在已開放的可建土地',rect,type,cost:0,warning};};
GameCity.prototype.paintZone=function(plan){if(!this.s.development?.port){if(root.BayfrontMunicipal)root.BayfrontMunicipal.adopt(this);else return {ok:false,reason:'尚未連接對外道路'};}const p=this.planZone(plan.type,{x:plan.rect.x,y:plan.rect.y},{x:plan.rect.x+plan.rect.w-1,y:plan.rect.y+plan.rect.h-1});if(!p.ok)return p;const d=ensure(this);d.enabled=true;d.zoneUndo??=[];d.zoneUndo.push(copy(d.zones));if(d.zoneUndo.length>20)d.zoneUndo.shift();d.zones.push({id:d.nextZone++,...p.rect,type:p.type});this.revision++;return {ok:true,warning:p.warning};}; GameCity.prototype.setProduction=function(id,type){const l=this.sim.lot(id);if(l?.type!=='autofactory'||!CATALOG[type])return false;const d=ensure(this);company(l,d);if(l.company.progress>0)return false;l.company.line=type;l.company.requestedLine=type;l.company.autoTruck=false;return true;};
function plantStatus(city,l){const d=ensure(city),co=company(l,d),assigned=city.sim.s.people.filter(p=>p.jobId===l.id&&!p.deceased).length,stock=city.sim.s.vehicles.filter(c=>c.stockLotId===l.id&&c.state==='FOR_SALE').length;let status;if(l.construction||l.municipalClosed)status='停工中';else if(!assigned)status='缺到班員工：等待人力分派，先確認住宅步行可達';else if(l.type==='autofactory'){const parts=city.s.operations&&root.BayfrontOperations?root.BayfrontOperations.op(l).inputs['parts:'+co.line]||0:null,util=city.s.operations&&root.BayfrontOperations?root.BayfrontOperations.op(l).utility||{power:1,water:1,sewage:1}:{power:1,water:1,sewage:1};if(Math.min(util.power??1,util.water??1,util.sewage??1)<.1)status='水電／污水供應不足';else if(co.progress>0)status='生產中（'+co.line+'）';else if(parts!==null&&!(parts>=1)&&co.cash<CATALOG[co.line].material)status='缺零件與資金：等待原料配送';else if(stock>=4)status='庫存待售：等車商提貨或外銷';else status='備料中';}else{if(co.cash<CATALOG.sedan.price*.6)status='資金不足：等售車回款再收車';else if(stock>=4)status='庫存充足待售';else status='收車中';}return {id:l.id,line:co.line,assigned,stock,cash:Math.round(co.cash),status};}
GameCity.prototype.developmentStatus=function(){const d=ensure(this);return {zones:d.zones.filter(z=>z.type!=='erase').length,arrivals:d.arrivals,produced:d.produced,sold:d.sold,delivered:d.delivered,exported:d.exported||0,plants:this.s.lots.filter(l=>l.type==='autofactory').map(l=>plantStatus(this,l)),dealers:this.s.lots.filter(l=>l.type==='cardealer').map(l=>plantStatus(this,l)),ledger:d.ledger.filter(e=>e.reason!=='工作薪資').slice(-12)};};
const oldWorld=Simulation.prototype.updateWorld,oldStep=Simulation.prototype.step,oldArrive=Simulation.prototype.arrive,oldTimed=Simulation.prototype.timed,oldView=Simulation.prototype.view,oldSummary=Simulation.prototype.summary;
Simulation.prototype.updateWorld=function(){for(const l of this.city.s.lots)body(l);if(this.city.s.development&&this.city.s.lots.some(l=>l.type==='gateway'&&!l.construction)){delete this.city.s.development.entryStop;this.city.s.development.coachStatus=this.city.s.lots.some(l=>l.type==='gateway'&&!l.construction&&!l.municipalClosed)?'已有完工客運站，後續城際客運只在車站下客':'城際客運站已暫停營運；自駕移民仍可進城';}oldWorld.call(this);const d=this.city.s.development;if(!d?.enabled)return;for(const l of this.city.s.lots.filter(l=>!l.construction&&['com','ind','autofactory','cardealer','riverport'].includes(l.type)))company(l,d);};
function zoneAt(d,x,y){for(let i=d.zones.length-1;i>=0;i--){const z=d.zones[i];if(x>=z.x&&y>=z.y&&x<z.x+z.w&&y<z.y+z.h)return z.type;}return null;}
function frontageCandidates(sim,z,type){const [w,h]=LOTS[type]||[];if(!w||!h)return [];const stamp=sim.networkStamp+':'+[z.x,z.y,z.w,z.h,type,w,h].join(','),cache=sim.frontageCandidateCache||(sim.frontageCandidateCache=new Map());if(cache.has(stamp))return cache.get(stamp);const out=[],seen=new Set(),add=(x,y,rotation,roadId)=>{const candidate={x,y,w,h,rotation},r=bounds(candidate);let sx=x,sy=y;if(r.x<z.x)sx+=z.x-r.x;else if(r.x+r.w>z.x+z.w)sx-=r.x+r.w-(z.x+z.w);if(r.y<z.y)sy+=z.y-r.y;else if(r.y+r.h>z.y+z.h)sy-=r.y+r.h-(z.y+z.h);const shifted={x:sx,y:sy,w,h,rotation},sr=bounds(shifted),key=sx+','+sy+','+rotation;if(sr.x<z.x||sr.y<z.y||sr.x+sr.w>z.x+z.w||sr.y+sr.h>z.y+z.h||seen.has(key))return;seen.add(key);out.push({x:sx,y:sy,rotation,roadId});};for(const road of sim.city.s.roads){const p=root.BayfrontFine.PROFILES[road.profile];if(!p)continue;const horizontal=road.a.y===road.b.y,min=Math.min(horizontal?road.a.x:road.a.y,horizontal?road.b.x:road.b.y),max=Math.max(horizontal?road.a.x:road.a.y,horizontal?road.b.x:road.b.y),start=Math.ceil(Math.max(horizontal?z.x:z.y,min)),end=Math.floor(Math.min((horizontal?z.x+z.w:z.y+z.h)-w,max-w));for(let along=start;along<=end;along++){if(horizontal){for(const setback of [0,1]){add(along,Math.floor(road.a.y-p.width/2)-h-setback,0,road.id);add(along,Math.ceil(road.a.y+p.width/2)+setback,2,road.id);}}else{for(const setback of [0,1]){add(Math.floor(road.a.x-p.width/2)-h-setback,along,3,road.id);add(Math.ceil(road.a.x+p.width/2)+setback,along,1,road.id);}}}}const valid=out.filter(c=>frontageRoad(sim,{...c,w,h}));if(cache.size>128)cache.clear();cache.set(stamp,valid);return valid;}
function frontageRoad(sim,l){const b=bounds(l),r=l.rotation||0,horizontal=r===0||r===2;return sim.city.s.roads.find(road=>{if((road.a.y===road.b.y)!==horizontal)return false;const p=root.BayfrontFine.PROFILES[road.profile],lo=Math.min(horizontal?road.a.x:road.a.y,horizontal?road.b.x:road.b.y),hi=Math.max(horizontal?road.a.x:road.a.y,horizontal?road.b.x:road.b.y),along=horizontal?b.x:b.y,size=horizontal?b.w:b.h;const covered=Math.min(along+size,hi)-Math.max(along,lo);if(covered<size*.55)return false;const edge=horizontal?road.a.y:road.a.x,gap=r===0?edge-p.width/2-b.y-b.h:r===2?b.y-edge-p.width/2:r===3?edge-p.width/2-b.x-b.w:b.x-edge-p.width/2;return gap>=-.5&&gap<=4.001;});}
function housingStatus(sim,l){if(!l||!['res','highres'].includes(l.type)||l.construction)return null;const members=sim.peopleAtHome(l.id).filter(p=>!p.external&&!p.deceased&&p.state!=='HOME_REMOVED');if(members.some(p=>p.settled||!p.arrivalMode))return null;if(l.privateDevelopment&&!frontageRoad(sim,l))return {kind:'problem',reason:'住宅入口未對齊道路或步道路緣，內部街廓需要先建立通路'};if(l.automaticAccessIssue)return {kind:'problem',reason:l.automaticAccessIssue};const d=ensure(sim.city),check=d.arrivalCheckNetwork===sim.networkStamp&&d.arrivalChecks?.find(c=>c.lotId===l.id);if(check&&!check.ok&&!check.waiting)return {kind:'problem',reason:check.reason||'住宅沒有完整的聯外車道或客運步行接駁'};if(l.municipalClosed&&!l.accessSuspended)return null;if(members.length)return {kind:'waiting',reason:'移居住戶已在途中，等待實際抵達'};if(check?.waiting)return {kind:'waiting',reason:'住宅通路可用，等待前一班客運完成返程'};return null;}
// A painted zone grows whatever the city is actually short of, instead of one fixed
// building per zone type: commerce mixes shops, restaurants, entertainment and offices,
// industry mixes food processing, heavy chemicals, high technology and general works.
const GROWTH_PER={com:30,food:70,entertainment:180,office:150,ind:26,foodfactory:110,heavy:260,tech:200};
function growthCap(type,pop){return Math.max(1,Math.ceil(pop/(GROWTH_PER[type]||36)));}
function growthMix(z,pop,counts){
 if(z.type==='com'){const list=[];if((counts.food||0)<growthCap('food',pop))list.push('food');if((counts.com||0)<growthCap('com',pop))list.push('com');if((counts.entertainment||0)<growthCap('entertainment',pop))list.push('entertainment');if((counts.office||0)<growthCap('office',pop)&&(counts.university||0)+(counts.highschool||0)>0)list.push('office');return list.length?list:['com'];}
 if(z.type==='ind'){const farms=(counts.farm||0)+(counts.orchard||0)+(counts.livestock||0),list=[];if((counts.foodfactory||0)<growthCap('foodfactory',pop)&&farms>0)list.push('foodfactory');if((counts.heavy||0)<growthCap('heavy',pop)&&(counts.power||0)>0)list.push('heavy');if((counts.tech||0)<growthCap('tech',pop)&&(counts.university||0)>0)list.push('tech');if((counts.ind||0)<growthCap('ind',pop))list.push('ind');return list.length?list:['ind'];}
 return [z.type];
}
Simulation.prototype.growPrivate=function(){const d=ensure(this.city),pop=this.s.people.filter(p=>!p.external&&!p.deceased&&p.state!=='HOME_REMOVED').length;
for(const z of d.zones){if(z.type==='erase')continue;const counts={};for(const built of this.city.s.lots)counts[built.type]=(counts[built.type]||0)+1;const types=growthMix(z,pop,counts);
for(const type of types){const count=counts[type]||0;if(type==='res'&&count>Math.max(5,pop+1))continue;if(type!=='res'&&count>=growthCap(type,pop))continue;const positions=frontageCandidates(this,z,type);if(!positions.length){z.blockedReason='分區未延伸到路緣，或尚無足夠的臨路基地；內部街廓需先蓋道路或步道';continue;}
for(let scan=0;scan<Math.min(this.city.s.lots.length>80?24:96,positions.length);scan++){const i=(z.searchCursor||0)%positions.length;z.searchCursor=i+1;const {x,y,rotation}=positions[i],p=this.city.planLot(type,x,y,rotation,{privateConstruction:true});if(!p.ok)continue;const r=p.rect;let covered=true;for(let yy=r.y;yy<r.y+r.h;yy++)for(let xx=r.x;xx<r.x+r.w;xx++)if(zoneAt(d,xx+.5,yy+.5)!==type)covered=false;if(!covered)continue;const l={...p.lot,id:this.city.s.nextId,bodyRects:undefined,privateDevelopment:true};body(l);if(!frontageRoad(this,l))continue;const f=front(l),near=this.network.nearby(f,'walk',7,12).find(n=>this.connectionClear(door(l),n,[]));if(!near)continue;if(root.BayfrontMobility){const access=root.BayfrontMobility.placementAccess(this,l);if(!access.ok){z.blockedReason=access.reason;continue;}l.accessVerified=true;l.accessCorridor=access.corridor;}delete z.blockedReason;l.zoneId=z.id;const cost=Math.max(type==='res'?900:2000,p.cost),developer={get cash(){return d.developerCash},set cash(v){d.developerCash=v}};if(developer.cash<cost+100)return;if(!transfer(this.city,developer,outside(d),cost,'私人施工成本',{lotId:l.id}))return;transfer(this.city,developer,treasury(this.city),100,'建築許可費',{lotId:l.id});this.city.s.nextId++;l.construction={remaining:12,total:12};l.residents=0;this.city.s.lots.push(l);this.city.rebuild();this.log('PrivateConstructionStarted',null,{lotId:l.id,zoneId:z.id,buildingType:type});return;}}}
};

function person(sim,home,mode){const d=ensure(sim.city),p={id:sim.s.nextPerson++,homeId:home.id,jobId:null,state:'IMMIGRATING',health:100,x:6,y:81,heading:0,worker:true,nextDeparture:Infinity,route:[],index:0,d:0,vehicleId:null,tripId:null,workCompleted:0,arrivalMode:mode,settled:false,education:[2,0,1,3][d.arrivals%4],educationOrigin:'移居前取得',wallet:{cash:0}};transfer(sim.city,outside(d),p.wallet,6000,'移居者帶入存款',{personId:p.id});sim.s.people.push(p);return p;}
function driver(sim,where){const p={id:sim.s.nextPerson++,external:true,homeId:null,jobId:null,state:'IN_EXTERNAL_VEHICLE',worker:false,health:100,x:where.x,y:where.y,route:[],index:0,d:0};sim.s.people.push(p);return p;}
function newVehicle(sim,type,where,state){const d=ensure(sim.city),c={id:sim.s.nextVehicle++,vin:'BF-'+String(d.nextVIN++).padStart(6,'0'),role:type==='bus'?'coach':'car',vehicleType:type,modelKey:CATALOG[type].model,homeId:null,personId:null,driver:null,state,x:where.x,y:where.y,heading:Math.PI/2,route:[],index:0,d:0,velocity:0,condition:100,capacity:['bus','coach'].includes(type)?16:4,length:['bus','coach'].includes(type)?6.4:['truck','flatbed','fire','garbage','recycle','tow'].includes(type)?3.8:2.8};sim.s.vehicles.push(c);return c;}
function curbStops(sim,h){const home=door(h),choices=[];for(const road of sim.city.s.roads){const profile=root.BayfrontFine.PROFILES[road.profile];if(!profile?.lanes)continue;const horizontal=road.a.y===road.b.y,min=Math.min(horizontal?road.a.x:road.a.y,horizontal?road.b.x:road.b.y)+4,max=Math.max(horizontal?road.a.x:road.a.y,horizontal?road.b.x:road.b.y)-4;if(min>max)continue;const projection=Math.max(min,Math.min(max,horizontal?home.x:home.y));for(const shift of [0,-12,12,-24,24]){const along=Math.max(min,Math.min(max,projection+shift));for(const side of [-1,1]){const walkPoint=horizontal?{x:along,y:road.a.y+side*(profile.width/2-.5)}:{x:road.a.x+side*(profile.width/2-.5),y:along},distance=Math.hypot(walkPoint.x-home.x,walkPoint.y-home.y);if(!road.external&&distance>36)continue;if(sim.network.junctions.some(j=>j.members.includes(road.id)&&Math.abs(along-(horizontal?j.x:j.y))<j.baseD+4))continue;const lane=sim.network.lanes.filter(l=>l.road.id===road.id&&l.mode==='car').sort((a,b)=>Math.abs(a.offset-side*(profile.width/2-.5))-Math.abs(b.offset-side*(profile.width/2-.5)))[0];if(!lane)continue;const target=horizontal?{x:along,y:road.a.y+lane.offset}:{x:road.a.x+lane.offset,y:along};choices.push({target,walkPoint,roadId:road.id,depot:null,distance});}}}const unique=new Map();for(const c of choices.sort((a,b)=>a.distance-b.distance)){const key=c.roadId+':'+c.target.x+','+c.target.y;if(!unique.has(key))unique.set(key,c);}return [...unique.values()].slice(0,16);}
Simulation.prototype.arrivals=function(){const d=ensure(this.city);if(!d.port)return;let activeImmigration=this.s.vehicles.filter(v=>v.origin==='移居自備車'&&!['OUTSIDE','STORED','RETIRED','PARKED_HOME'].includes(v.state)&&(v.immigrantIds||[v.immigrantId]).some(id=>{const p=this.person(id);return p&&!p.settled&&!p.deceased;})).length;const stations=this.city.s.lots.filter(l=>l.type==='gateway'&&!l.construction),terminals=stations.filter(l=>!l.municipalClosed);if(stations.length)delete d.entryStop;d.coachStatus=stations.length?(terminals.length?'已有完工客運站，後續城際客運只在車站下客':'城際客運站已暫停營運；自駕移民仍可進城'):'尚無完工客運站，使用可往返的住宅鄰近臨停點';const homes=this.city.s.lots.filter(l=>['res','highres'].includes(l.type)&&!l.construction&&!l.municipalClosed&&(root.BayfrontPopulation?root.BayfrontPopulation.homeAvailable(this,l):this.s.people.filter(p=>p.homeId===l.id&&!p.deceased).length<(l.type==='highres'?80:1)));if(root.BayfrontPopulation&&d.lastArrivalHomeId)homes.sort((a,b)=>Number(a.id<=d.lastArrivalHomeId)-Number(b.id<=d.lastArrivalHomeId)||a.id-b.id);d.arrivalCheckNetwork=this.networkStamp;const occupied=new Map();for(const p of this.s.people)if(!p.external&&!p.deceased&&p.state!=='HOME_REMOVED'&&p.homeId!=null)occupied.set(p.homeId,(occupied.get(p.homeId)||0)+1);let vacant=0;for(const l of homes)vacant+=Math.max(0,(root.BayfrontPopulation?root.BayfrontPopulation.capacity(l):(l.type==='highres'?80:4))-(occupied.get(l.id)||0));const carCap=Math.min(20,MAX_ACTIVE_CAR_IMMIGRATIONS+Math.floor(vacant/20)),coachCap=Math.min(MAX_ACTIVE_COACH_IMMIGRATIONS,1+Math.floor(vacant/40));if(!homes.length){delete d.arrivalScan;d.arrivalChecks=[];const incoming=this.s.people.filter(p=>p.arrivalMode&&!p.settled&&!p.deceased&&p.state!=='HOME_REMOVED').length,allHomes=this.city.s.lots.filter(l=>['res','highres'].includes(l.type));d.arrivalStatus=incoming?'已有 '+incoming+' 位移居者在途中，等待抵達住宅':allHomes.some(l=>l.construction)?'住宅施工中，完工後才能安排入住':allHomes.length?'現有住宅已滿或暫停使用，請新增可入住住宅':'尚無住宅：先手動建屋，或劃設足夠大小且接近道路的住宅基地';return;}
let coachInTransit=this.s.vehicles.reduce((n,v)=>n+(v.role==='coach'&&!v.neighborCoach&&(v.immigrantIds?.length||v.immigrantId!=null)&&!['OUTSIDE','STORED','RETIRED'].includes(v.state)?1:0),0);if(activeImmigration>=carCap&&coachInTransit>=coachCap){delete d.arrivalScan;d.arrivalStatus='自駕移居名額已滿（'+activeImmigration+'／'+carCap+' 戶在途），城際客運亦在接駁中（'+coachInTransit+'／'+coachCap+' 班），等待下一批移居車';d.coachStatus='前班客運仍在下客或返程，完成後才派下一班';d.arrivalChecks=homes.map(h=>({lotId:h.id,ok:false,waiting:true,reason:'移居名額已滿，等待在途車輛抵達後再派'}));return;}const dispatchArrival=(trip,h)=>{const {mode,target,depot,access,route,walk}=trip;if(mode==='coach'&&!depot)d.entryStop={...(trip.walkPoint||target),name:'城際客運臨停點',roadId:trip.roadId};d.arrivalStatus=mode==='coach'?'外地司機正駕駛城際客運載居民進城（不需本地員工）':'移居者正駕駛自備車進城定居';const p=person(this,h,mode),c=newVehicle(this,mode==='car'?'sedan':'bus',d.port.entry,'RESPONDING');const family=root.BayfrontPopulation?.immigratingFamily(this,h,p,mode)||[p];c.passengers=family.map(p=>p.id);c.immigrantIds=c.passengers.slice();c.replanGoal=target;c.accessLots=access;c.immigrantId=p.id;c.depotId=depot?.id;if(mode==='car'){p.vehicleId=c.id;c.personId=p.id;c.homeId=h.id;c.driver=p.id;p.origin='移居自備車';c.origin='移居自備車';activeImmigration++;}else{const q=driver(this,c);c.driver=q.id;c.externalDriver=q.id;c.origin='城際客運';for(const member of family)member.arrivalWalk=walk;}for(const member of family)member.state=mode==='car'?'IN_CAR':'IN_COACH';this.start(c,route,'RESPONDING',mode==='car'?'development_car_arrived':'development_coach_arrived');d.lastArrivalHomeId=h.id;d.arrivals++;for(const member of family)this.log('ImmigrationDeparted',member,{vehicleId:c.id,arrivalMode:mode,homeId:h.id,familyId:member.familyId});};// Spread route searches across simulation steps while keeping the same dispatch limit.
const routeKey=this.networkStamp+'/'+stations.length+'/'+terminals.length;
let scan=d.arrivalScan;
if(!scan||scan.routeKey!==routeKey){
 scan=d.arrivalScan={routeKey,homes:homes.map(h=>h.id),index:0,trips:0,waitingCoach:false,blockedByCap:false};
 d.arrivalChecks=[];
}
const eligibleHomes=new Map(homes.map(h=>[h.id,h]));
let checked=0;
for(;scan.index<scan.homes.length&&scan.trips<MAX_TRIPS_PER_ARRIVAL&&checked<MAX_HOMES_PER_ARRIVAL_STEP;scan.index++){
 const h=eligibleHomes.get(scan.homes[scan.index]);
 if(!h||h.arrivalNoRouteKey===routeKey&&this.clock-h.arrivalNoRouteAt<300)continue;
 checked++;
 let candidateCoachAvailable=false,carCapSkipped=false,trip=null;
// Intercity coaches and their drivers belong to the outside operator, never the local bus depot.
const home=door(h),curbs=!stations.length?curbStops(this,h):[];
const preferred=(this.city.s.municipal?d.arrivals%2===0:d.arrivals%2===1)?'coach':'car',modes=[preferred,preferred==='coach'?'car':'coach'];
for(const mode of modes){if(mode==='car'&&activeImmigration>=carCap){scan.blockedByCap=true;carCapSkipped=true;d.arrivalStatus='自駕移居車流較多（'+activeImmigration+'／'+carCap+' 戶在途），改查客運接駁';continue;}const coachBusy=mode==='coach'&&coachInTransit>=coachCap;const stops=mode==='car'?[{target:carHome(h),depot:null}]:[...terminals.map(depot=>({target:local(depot,14,14),depot})),...curbs];for(const stop of stops){const access=[h.id,stop.depot?.id].filter(Boolean),route=this.plan(d.port.entry,stop.target,'car',access,'immigration'),walk=mode==='coach'&&route&&this.plan(stop.target,home,'walk',access),back=mode==='coach'&&route&&walk&&this.plan(stop.target,d.port.exit,'car',access,'immigration-return');if(mode==='coach'&&stations.length)d.coachStatus=route&&walk&&back?'城際客運經客運站（'+stop.depot.x+'，'+stop.depot.y+'）下客':'客運站（'+stop.depot.x+'，'+stop.depot.y+'）缺少進站、離站車道或住宅步道，請檢查車站出入口';if(route&&(mode==='car'||walk&&back)){if(coachBusy){scan.waitingCoach=true;candidateCoachAvailable=true;break;}trip={mode,...stop,access,route,walk};break;}}if(trip)break;}
if(!trip&&!candidateCoachAvailable&&!carCapSkipped){h.arrivalNoRouteKey=routeKey;h.arrivalNoRouteAt=this.clock;}d.arrivalChecks.push({lotId:h.id,ok:!!trip||candidateCoachAvailable,waiting:candidateCoachAvailable,reason:trip?'已有可行入住路線':candidateCoachAvailable?'住宅可抵達，等待前班客運完成返程':'住宅入口無可行聯外車道或客運步行接駁'});if(trip){dispatchArrival(trip,h);scan.trips++;if(trip.mode==='coach')coachInTransit++;}}
if(scan.index<scan.homes.length&&scan.trips<MAX_TRIPS_PER_ARRIVAL){
 if(!scan.trips)d.arrivalStatus='正在分批檢查住宅的聯外通路';
 return true;
}
delete d.arrivalScan;
if(!scan.trips){if(scan.waitingCoach){d.arrivalStatus='住宅通路可用，等待下一班城際客運入住';d.coachStatus='前班客運仍在下客或返程，完成後才派下一班';return;}if(scan.blockedByCap){d.arrivalStatus='自駕移居名額已滿（'+activeImmigration+'／'+carCap+' 戶在途），等待下一批移居車';return;}d.arrivalStatus=homes.length+' 棟空屋尚無可行通路（'+homes.map(l=>(l.type==='highres'?'高密度住宅':'低密度住宅')+'（'+l.x+'，'+l.y+'）').join('、')+'）；請將住宅入口接上道路／人行道';return;}};
Simulation.prototype.developmentDuty=function(p,c,route,done){if(p.timer!=null)p.savedDevelopmentTimer=p.timer;delete p.timer;delete p.timerAction;p.developmentVehicleId=c.id;p.state='IN_DEVELOPMENT_VEHICLE';c.driver=p.id;c.personId=p.id;this.start(c,route,'RESPONDING',done);};
Simulation.prototype.arrive=function(m){const action=m.onArrival;if(!action?.startsWith('development_'))return oldArrive.call(this,m);m.onArrival=null;this.free(m);const d=ensure(this.city);
if(action==='development_home'){m.state='HOME';m.settled=true;m.nextDeparture=this.clock+4;if(this.batchingSettlements)this.settlementWorldDirty=true;else this.updateWorld();if(!m.settlementLogged){this.log('ImmigrantSettled',m,{arrivalMode:m.arrivalMode});m.settlementLogged=true;}return;}
if(action==='development_car_arrived'){m.state='PARKED_HOME';m.driver=null;m.passengers=[];for(const id of m.immigrantIds||[m.immigrantId]){const p=this.person(id),h=this.lot(p.homeId);p.x=m.x;p.y=m.y;this.start(p,[edge([p,door(h)],'walk','immigration-home')],'WALK_TO_NEW_HOME','development_home');}return;}
if(action==='development_coach_arrived'){m.state='COACH_UNLOADING';m.doorOpen=true;m.timer=2;m.timerAction='development_unload';return;}
if(action==='development_vehicle_export'){
 const order=m.exportOrder,plant=order&&this.lot(order.plantId),city=this.city;
 if(!order||!m.escrow)return;
 const price=m.escrow.cash,tax=Math.round(price*(city.s.municipal?.tax.business??5))/100;
 transfer(city,m.escrow,plant?.company||treasury(city),price-tax,'車輛外銷收入',{vin:m.vin,lotId:order.plantId});
 transfer(city,m.escrow,treasury(city),tax,'車輛銷售稅',{vin:m.vin,lotId:order.plantId});
 if(order.neighborLotId){
  const neighbor=root.BayfrontNeighbor.ensure(this);
  neighbor.vehicleImports=(neighbor.vehicleImports||0)+1;
  m.neighborFleetLotId=order.neighborLotId;
 }
 m.state='OUTSIDE';
 m.exported=true;
 delete m.exportOrder;delete m.escrow;delete m.replanGoal;delete m.accessLots;
 d.exported=(d.exported||0)+1;
 this.log('VehicleExported',m,{vin:m.vin,lotId:order.plantId,price,neighbor:!!order.neighborLotId});
 return;
}
if(action==='development_import_truck'){
 const destination=this.lot(m.importFleetLotId),order=destination?.company?.truckOrder;
 if(order?.vehicleId===m.id&&!destination.company.truckId){
  destination.company.truckId=m.id;
  delete destination.company.truckOrder;
  m.ownerCompanyId=destination.id;
  m.state='COMPANY_PARKED';
  m.heading=-(destination.rotation||0)*Math.PI/2;
  this.log('EmergencyTruckDelivered',m,{lotId:destination.id,vin:m.vin});
 }else m.state='OUTSIDE';
 if(order?.vehicleId===m.id&&destination.company.truckOrder===order)delete destination.company.truckOrder;
 delete m.importFleetLotId;
 delete m.replanGoal;
 delete m.accessLots;
 return;
}
if(action==='development_coach_exit'){m.state='OUTSIDE';m.driver=null;const p=this.person(m.externalDriver);if(p)p.state='OUTSIDE';return;}
if(action==='development_delivery_board'){const c=this.car(m.developmentVehicleId);if(!c)return;m.state='DEVELOPMENT_BOARDING';m.timer=1.2;m.timerAction='development_delivery_depart';return;}
if(action==='development_delivery_done'){const dealer=this.lot(m.deliveryTo),p=this.person(m.driver),plant=this.lot(m.deliveryFrom);if(!dealer?.company||!plant?.company){m.state='DELIVERY_BLOCKED';m.stoppedFor='交車基地已移除，保留車輛、司機與託管款';return;}const co=dealer.company;m.driver=null;m.personId=null;m.stockLotId=dealer.id;m.state='FOR_SALE';m.deliveryTo=null;transfer(this.city,m.escrow,plant.company,m.wholesale,'車商收貨付款',{vin:m.vin,lotId:dealer.id});d.delivered++;p.x=m.x;p.y=m.y;this.developmentResume(p);this.log('DealerVehicleReceived',m,{lotId:dealer.id,vin:m.vin});return;}
if(action==='development_resume'){m.state='WORKING';m.timer=Math.max(.05,m.savedDevelopmentTimer||10);m.timerAction='finish_work';delete m.developmentVehicleId;delete m.savedDevelopmentTimer;return;}
if(action==='development_purchase_arrival'){const c=this.car(m.purchaseVehicleId),dealer=c&&this.lot(c.stockLotId),h=this.lot(m.homeId),buyer=m.companyBuyer?this.lot(m.companyBuyer)?.company:m.wallet;if(!c||!dealer||c.reservedBy!==m.id||!buyer){if(m.companyBuyer){const b=this.lot(m.companyBuyer);if(b?.company)delete b.company.truckOrder;delete m.companyBuyer;}if(c?.reservedBy===m.id)c.reservedBy=null;delete m.purchaseVehicleId;this.developmentResume(m);return;}const target=m.companyBuyer?local(this.lot(m.companyBuyer),this.lot(m.companyBuyer).w-1.5,this.lot(m.companyBuyer).h-2):carHome(h),route=this.plan(c,target,'car',[dealer.id,m.companyBuyer||h.id]);const price=CATALOG[c.vehicleType].price;if(!route||buyer.cash<price){c.reservedBy=null;delete m.purchaseVehicleId;if(m.companyBuyer){const b=this.lot(m.companyBuyer);if(b?.company)delete b.company.truckOrder;delete m.companyBuyer;}this.developmentResume(m);return;}transfer(this.city,buyer,dealer.company,price*(1-(this.city.s.municipal?.tax.business??5)/100),'車輛銷售收入',{vin:c.vin,personId:m.id});transfer(this.city,buyer,treasury(this.city),price*(this.city.s.municipal?.tax.business??5)/100,'車輛銷售稅',{vin:c.vin});c.stockLotId=null;c.reservedBy=null;c.ownerCompanyId=m.companyBuyer||null;c.homeId=h.id;c.personId=m.id;c.driver=m.id;if(!m.companyBuyer)m.vehicleId=c.id;else this.lot(m.companyBuyer).company.truckId=c.id;c.replanGoal=target;c.accessLots=[dealer.id,m.companyBuyer||h.id];d.sold++;m.pendingDevelopmentRoute=route;m.developmentVehicleId=c.id;this.start(m,[edge([m,c],'walk','collect-purchased-car')],'WALK_TO_PURCHASED_CAR','development_purchase_board');this.log('VehiclePurchased',m,{vin:c.vin,vehicleId:c.id,price,companyId:m.companyBuyer||null});return;}
if(action==='development_purchase_board'){m.state='DEVELOPMENT_BOARDING';m.timer=1.2;m.timerAction='development_purchase_depart';return;}
if(action==='development_purchase_home'){const p=this.person(m.driver);delete p.purchaseVehicleId;m.driver=null;m.state=p.companyBuyer?'COMPANY_PARKED':'PARKED_HOME';p.x=m.x;p.y=m.y;if(p.companyBuyer){m.personId=null;delete this.lot(p.companyBuyer).company.truckOrder;delete p.companyBuyer;this.developmentResume(p);}else this.start(p,[edge([p,door(this.lot(p.homeId))],'walk','purchased-car-home')],'WALK_HOME_AFTER_PURCHASE','development_home');return;}
};
Simulation.prototype.developmentResume=function(p){const job=this.lot(p.jobId),h=this.lot(p.homeId),dest=job||h,route=dest&&this.plan(p,door(dest),'walk',[job?.id,h?.id,...(p.developmentAccess||[])].filter(Boolean));if(route)this.start(p,route,'WALK_BACK_FROM_DELIVERY',job?'development_resume':'development_home');else{p.state='DEVELOPMENT_WAIT_ROUTE';p.stoppedFor='交車後步行通路未接通';}};
Simulation.prototype.timed=function(m,action){if(!action?.startsWith('development_'))return oldTimed.call(this,m,action);
if(action==='development_unload'){for(const id of m.immigrantIds||[m.immigrantId]){const p=this.person(id);p.x=m.x;p.y=m.y;this.start(p,p.arrivalWalk,'WALK_FROM_COACH','development_home');delete p.arrivalWalk;}m.passengers=[];m.doorOpen=false;const route=this.plan(m,ensure(this.city).port.exit,'car',[m.depotId],'coach-exit',null,24);if(route){m.replanGoal=ensure(this.city).port.exit;this.start(m,route,'DRIVING_RETURN','development_coach_exit');}else m.state='COACH_WAIT_EXIT';}
if(action==='development_delivery_depart'){const c=this.car(m.developmentVehicleId);this.developmentDuty(m,c,c.pendingDeliveryRoute,'development_delivery_done');delete c.pendingDeliveryRoute;}
if(action==='development_purchase_depart'){const c=this.car(m.developmentVehicleId);m.state='IN_DEVELOPMENT_VEHICLE';c.driver=m.id;this.start(c,m.pendingDevelopmentRoute,'RESPONDING','development_purchase_home');delete m.pendingDevelopmentRoute;}
};
function needsFleetTruck(lot){
 return !!(lot&&FLEET_BUYERS.has(lot.type)&&!lot.construction&&!lot.municipalClosed&&lot.company&&!lot.company.truckId&&!lot.company.truckOrder);
}
GameCity.prototype.companyTruckPurchaseStatus=function(id){
 const sim=this.sim,lot=sim.lot(id);
 if(!lot?.company||!FLEET_BUYERS.has(lot.type))return null;
 if(lot.company.truckId)return {message:'已有公司貨車',canImport:false};
 if(lot.company.truckOrder)return {message:lot.company.truckOrder.vehicleId?'外地貨車已下單，正沿道路交付':'公司貨車交付中',canImport:false};
 if(!needsFleetTruck(lot))return {message:'等候設施開放',canImport:false};
 if(lot.company.cash<CATALOG.truck.price)return {message:'公司資金不足，本地貨車需 $6,500',canImport:false};
 if(!sim.peopleAtJob(id).some(p=>p.state==='WORKING'&&!p.deceased))return {message:'等候員工實際到班後下單',canImport:false};
 const inStock=sim.s.vehicles.some(v=>v.vehicleType==='truck'&&v.state==='FOR_SALE'&&!v.reservedBy&&v.stockLotId!==id&&sim.lot(v.stockLotId)?.company);
 return {message:inStock?'本地有待售貨車，等候自動採購':'本地沒有待售貨車，等候車廠供應',canImport:lot.company.cash>=EMERGENCY_TRUCK_PRICE};
};
GameCity.prototype.importEmergencyTruck=function(id){
 const sim=this.sim,lot=sim.lot(id),status=this.companyTruckPurchaseStatus(id),d=ensure(this);
 if(!status?.canImport)return {ok:false,reason:status?.message||'此公司無法採購貨車'};
 const port=d.port,goal=root.BayfrontLogistics?.dock(lot)||local(lot,lot.w-1.5,lot.h-2);
 const route=port&&sim.plan(port.entry,goal,'car',[id],'emergency-truck:'+id);
 if(!route||!sim.plan(goal,port.exit,'car',[id],'emergency-truck-exit:'+id))return {ok:false,reason:'聯外道路到公司裝卸點沒有完整的往返車道'};
 if(!transfer(this,lot.company,outside(d),EMERGENCY_TRUCK_PRICE,'公司緊急進口貨車',{lotId:id}))return {ok:false,reason:'公司需要 $7,800 才能緊急進口'};
 const vehicle=newVehicle(sim,'truck',port.entry,'RESPONDING');
 vehicle.origin='外地緊急進口';
 vehicle.importFleetLotId=id;
 vehicle.replanGoal=goal;
 vehicle.accessLots=[id];
 lot.company.truckOrder={vehicleId:vehicle.id};
 sim.start(vehicle,route,'RESPONDING','development_import_truck');
 sim.log('EmergencyTruckOrdered',vehicle,{lotId:id,vin:vehicle.vin,price:EMERGENCY_TRUCK_PRICE});
 return {ok:true,vehicleId:vehicle.id};
};
Simulation.prototype.dispatchVehicleExport=function(plant,vehicle){
 const city=this.city,d=ensure(city),neighborAPI=root.BayfrontNeighbor;
 const neighbor=neighborAPI?.ensure(this);
 const peaceful=neighbor&&neighborAPI.tradeAllowed(this);
 const price=Math.round(CATALOG[vehicle.vehicleType].price*.8*100)/100;
 const pending=this.s.vehicles.filter(v=>v.exportOrder);
 if(pending.some(v=>v.exportOrder.plantId===plant.id))return false;
 let destination=d.port.exit,buyer=outside(d),neighborLot=null,route;
 const fleetLimit=Math.max(2,Math.floor((neighbor?.settledPopulation||0)/20));
 if(peaceful&&neighbor.cash>=price+800&&(neighbor.vehicleImports||0)+pending.filter(v=>v.exportOrder.neighborLotId).length<fleetLimit){
  const depots=neighbor.buildings.filter(l=>['ind','office','hall'].includes(l.type)&&
   l.integrity>0&&!l.construction&&!l.municipalClosed&&!l.warDamage?.disabled);
  for(const depot of depots){
   const point=root.BayfrontSimulation.front(depot);
   route=root.BayfrontWar?.worldRoute(this,vehicle,point,'car',[plant.id,depot.id]);
   if(route){
    destination=point;buyer=neighbor;neighborLot=depot;
    break;
   }
  }
 }
 route??=this.plan(vehicle,destination,'car',[plant.id],'vehicle-export');
 if(!route?.length)return false;
 const escrow={cash:0};
 if(!transfer(city,buyer,escrow,price,'外銷車輛訂單託管',{vin:vehicle.vin,lotId:plant.id}))return false;
 vehicle.escrow=escrow;
 vehicle.exportOrder={plantId:plant.id,neighborLotId:neighborLot?.id||null};
 vehicle.stockLotId=null;
 vehicle.replanGoal=destination;
 vehicle.accessLots=[plant.id,neighborLot?.id].filter(Boolean);
 this.start(vehicle,route,'RESPONDING','development_vehicle_export');
 this.log('VehicleExportDispatched',vehicle,{vin:vehicle.vin,lotId:plant.id,neighbor:!!neighborLot});
 return true;
};
Simulation.prototype.vehicleEconomy=function(dt){const d=ensure(this.city),workersByJob=new Map(),homeVehicleCount=new Map(),sellable=[],trucks=[];for(const p of this.s.people){if(p.state==='WORKING'&&p.jobId!=null){const list=workersByJob.get(p.jobId);if(list)list.push(p);else workersByJob.set(p.jobId,[p]);}if(p.vehicleId)homeVehicleCount.set(p.homeId,(homeVehicleCount.get(p.homeId)||0)+1);}const workersAt=id=>workersByJob.get(id)||[],factories=this.city.s.lots.filter(l=>l.type==='autofactory'&&!l.construction&&!l.municipalClosed),dealers=this.city.s.lots.filter(l=>l.type==='cardealer'&&!l.construction&&!l.municipalClosed&&(!root.BayfrontOperations||workersAt(l.id).length)),dealerIds=new Set(dealers.map(l=>l.id));for(const c of this.s.vehicles)if(c.state==='FOR_SALE'){if(c.vehicleType==='truck'&&(dealerIds.has(c.stockLotId)||factories.some(l=>l.id===c.stockLotId)))trucks.push(c);else if(dealerIds.has(c.stockLotId)&&(c.vehicleType==='sedan'||c.vehicleType==='suv'||c.vehicleType==='van'))sellable.push(c);};
 const fleetDemand=this.city.s.lots.filter(l=>needsFleetTruck(l)&&l.company.cash>=CATALOG.truck.price&&workersAt(l.id).length).length;
 const unservedHouseholds=new Set();
 for(const person of this.s.people){
  if(person.external||person.deceased||person.vehicleId||person.purchaseVehicleId||person.homeId==null||
   (homeVehicleCount.get(person.homeId)||0)>=2||!(person.wallet?.cash>=CATALOG.sedan.price+1200))continue;
  unservedHouseholds.add(person.homeId);
 }
 const passengerTypes=new Set(['sedan','suv','van']);
 let stockedPassenger=0,stockedTrucks=0;
 for(const vehicle of this.s.vehicles){
  if(vehicle.reservedBy||!['FOR_SALE','AWAITING_DELIVERY_DRIVER'].includes(vehicle.state)&&!vehicle.deliveryTo)continue;
  if(passengerTypes.has(vehicle.vehicleType))stockedPassenger++;
  else if(vehicle.vehicleType==='truck')stockedTrucks++;
 }
 for(const plant of factories){
  const account=company(plant,d);
  if(!(account.progress>0))continue;
  if(account.activeLine==='truck')stockedTrucks++;
  else if(passengerTypes.has(account.activeLine))stockedPassenger++;
 }
 for(const plant of factories){
  const account=company(plant,d);
  if(account.progress>0||!workersAt(plant.id).length||stock(this,plant).length>=4)continue;
  const inputs=root.BayfrontOperations?.op(plant).inputs;
  const ready=kind=>inputs?.['parts:'+kind]>=1;
  const affordable=kind=>ready(kind)||account.cash>=CATALOG[kind].material;
  const truckGap=fleetDemand-stockedTrucks,passengerGap=unservedHouseholds.size-stockedPassenger;
  let kind=account.requestedLine;
  let reason=kind?'已排定的生產訂單':'';
  if(!kind&&truckGap>0&&ready('truck')){kind='truck';reason='公司缺貨車';}
  if(!kind&&passengerGap>0){kind=['sedan','suv','van'].find(ready)||['sedan','suv','van'].find(affordable)||'sedan';reason='居民購車需求';}
  if(!kind&&truckGap>0&&!['sedan','suv','van'].some(ready)){kind='truck';reason='公司缺貨車，等待零件';}
  if(!kind&&d.port){
   kind=['sedan','truck','suv','van'].filter(affordable).sort((a,b)=>Number(ready(b))-Number(ready(a))).find(type=>!this.s.vehicles.some(v=>v.stockLotId===plant.id&&v.vehicleType===type&&v.state==='FOR_SALE'));
   if(kind)reason='外銷備貨';
  }
  if(!kind){account.productionReason='等候訂單或原料';continue;}
  account.line=kind;
  account.productionReason=reason;
  if(kind==='truck')stockedTrucks++;
  if(passengerTypes.has(kind))stockedPassenger++;
 }

 for(const l of factories){const co=company(l,d),workers=workersAt(l.id),spec=CATALOG[co.line];if(!co.progress&&(!co.productionReason||co.productionReason==='等候訂單或原料'))continue;if(!workers.length||stock(this,l).length>=4||l.operations&&Math.min(...Object.values(l.operations.utility||{power:1,water:1,sewage:1}))<.1)continue;if(!co.progress){if(root.BayfrontOperations&&this.city.s.operations){const inputs=root.BayfrontOperations.op(l).inputs,key='parts:'+co.line;if(!(inputs[key]>=1))continue;inputs[key]--;}else if(!transfer(this.city,co,outside(d),spec.material,'購買外部原料批次',{lotId:l.id,type:co.line}))continue;co.materials++;co.activeLine=co.line;delete co.requestedLine;delete co.autoTruck;}co.progress+=workers.length*dt;if(co.progress>=CATALOG[co.activeLine].labor){const occupied=this.s.vehicles.filter(c=>c.stockLotId===l.id||c.ownerCompanyId===l.id),i=[0,1,2,3].find(i=>!occupied.some(c=>distance(c,bay(l,i))<2));if(i==null)continue;const c=newVehicle(this,co.activeLine,bay(l,i),'FOR_SALE');c.origin='本市製造';c.stockLotId=l.id;c.manufacturerId=l.id;c.heading=-(l.rotation||0)*Math.PI/2;co.materials--;co.progress=0;d.produced++;this.log('VehicleManufactured',c,{vin:c.vin,lotId:l.id,vehicleType:c.vehicleType});}}
// Drivers are real on-site factory workers. They walk to the VIN before driving it.
for(const dealer of dealers){if(this.s.vehicles.filter(c=>c.stockLotId===dealer.id||c.deliveryTo===dealer.id).length>=4)continue;const available=this.s.vehicles.find(c=>c.state==='FOR_SALE'&&factories.some(l=>l.id===c.stockLotId)&&!c.reservedBy);if(!available)continue;const plant=this.lot(available.stockLotId),p=this.s.people.find(p=>p.jobId===plant.id&&p.state==='WORKING'),price=CATALOG[available.vehicleType].price*.6;if(!p||dealer.company.cash<price)continue;const occupied=this.s.vehicles.filter(c=>c.stockLotId===dealer.id||c.deliveryTo===dealer.id),i=[0,1,2,3].find(i=>!occupied.some(c=>c.deliverySlot===i||distance(c,bay(dealer,i))<2));if(i==null)continue;const target=bay(dealer,i),route=this.plan(available,target,'car',[plant.id,dealer.id]);if(!route)continue;available.deliveryFrom=plant.id;available.deliveryTo=dealer.id;available.deliverySlot=i;available.wholesale=price;available.escrow={cash:0};if(!transfer(this.city,dealer.company,available.escrow,price,'車商交車託管',{vin:available.vin}))continue;available.pendingDeliveryRoute=route;available.replanGoal=target;available.accessLots=[plant.id,dealer.id];available.state='AWAITING_DELIVERY_DRIVER';available.stockLotId=null;p.savedDevelopmentTimer=p.timer;delete p.timer;delete p.timerAction;p.developmentVehicleId=available.id;p.developmentAccess=[plant.id,dealer.id];this.start(p,[edge([p,available],'walk','factory-pickup')],'WALK_TO_DELIVERY_VEHICLE','development_delivery_board');}
// A home has one driveway; additional adults continue walking or taking the bus.
for(const p of this.s.people){if(p.external||p.purchaseVehicleId||p.vehicleId||p.state!=='HOME'||!p.wallet)continue;if((homeVehicleCount.get(p.homeId)||0)>=2)continue;const c=sellable.find(c=>!c.reservedBy&&c.state==='FOR_SALE'&&p.wallet.cash>=CATALOG[c.vehicleType].price+1200);if(!c)continue;const dealer=this.lot(c.stockLotId),route=this.plan(p,door(dealer),'walk',[p.homeId,dealer.id]);if(!route)continue;p.purchaseVehicleId=c.id;p.developmentAccess=[dealer.id,p.homeId];c.reservedBy=p.id;homeVehicleCount.set(p.homeId,(homeVehicleCount.get(p.homeId)||0)+1);this.start(p,route,'WALK_TO_CAR_DEALER','development_purchase_arrival');}
for(const l of this.city.s.lots.filter(needsFleetTruck)){const c=trucks.find(c=>!c.reservedBy&&c.state==='FOR_SALE'&&c.stockLotId!==l.id);if(!c||!workersAt(l.id).length||l.company.cash<CATALOG.truck.price)continue;const seller=this.lot(c.stockLotId);if(!seller?.company)continue;const price=CATALOG.truck.price,tax=(this.city.s.municipal?.tax.business??5)/100;if(!transfer(this.city,l.company,seller.company,price*(1-tax),'公司貨車採購',{vin:c.vin,lotId:l.id}))continue;transfer(this.city,l.company,treasury(this.city),price*tax,'車輛銷售稅',{vin:c.vin,lotId:l.id});const at=root.BayfrontLogistics?.dock(l)||local(l,1.5,l.h-2);c.stockLotId=null;c.ownerCompanyId=l.id;c.personId=null;c.driver=null;c.reservedBy=null;c.homeId=null;c.state='COMPANY_PARKED';c.x=at.x;c.y=at.y;c.velocity=0;c.route=[];c.index=0;c.d=0;this.updateWorld();l.company.truckId=c.id;this.log('VehiclePurchased',null,{vin:c.vin,vehicleId:c.id,price,companyId:l.id,personId:null,delivery:'direct-fleet'});}
// Domestic buyers reserve inventory before surplus units are offered to external buyers.
 if(d.port&&this.clock>=(d.nextVehicleExport||0)){
  d.nextVehicleExport=this.clock+5;
  for(const vehicle of this.s.vehicles){
   if(vehicle.state!=='NEEDS_REPLAN'||!vehicle.exportOrder?.neighborLotId||!vehicle.replanGoal)continue;
   const route=root.BayfrontWar?.worldRoute(this,vehicle,vehicle.replanGoal,'car',vehicle.accessLots||[]);
   if(route)this.start(vehicle,route,'RESPONDING','development_vehicle_export');
  }
  for(const plant of factories){
   const surplus=stock(this,plant).filter(v=>!v.reservedBy);
   if(!surplus.length||surplus.length<2&&dealers.length)continue;
   const vehicle=surplus.find(v=>v.vehicleType==='truck'?fleetDemand===0:unservedHouseholds.size===0||!dealers.length||surplus.length>=3);
   if(!vehicle)continue;
   if(this.dispatchVehicleExport(plant,vehicle))break;
  }
 }
};
Simulation.prototype.step=function(dt){
 // A coach or family car can deliver several residents in one movement step.
 this.batchingSettlements=true;
 try{oldStep.call(this,dt);}finally{this.batchingSettlements=false;}
 if(this.settlementWorldDirty){
  this.settlementWorldDirty=false;
  this.updateWorld();
 }
 const d=this.city.s.development;if(!d?.enabled)return;d.clock=this.clock;for(const l of this.city.s.lots)if(l.construction){l.construction.remaining-=dt;if(l.construction.remaining<=0){delete l.construction;this.city.rebuild();this.log('PrivateConstructionCompleted',null,{lotId:l.id});}}
if(this.clock>=d.nextGrowth){d.nextGrowth=this.clock+8;this.growPrivate();}let settled=0;for(const p of this.s.people)if(!p.external&&!p.deceased&&p.settled&&p.state!=='HOME_REMOVED')settled++;const interval=this.city.s.municipal&&root.BayfrontPopulation&&settled<50?6:18;const previousInterval=d.arrivalInterval;d.arrivalInterval=interval;d.bootstrapImmigration=interval===6;if(previousInterval!==interval&&d.nextArrival>this.clock+interval&&d.nextArrival<this.clock+60)d.nextArrival=this.clock+interval;if(this.clock>=d.nextArrival)d.nextArrival=this.clock+(this.arrivals() ? .5 : interval);
for(const c of this.s.vehicles){for(const id of c.passengers||[]){const p=this.person(id);if(p&&['IN_COACH','IN_CAR'].includes(p.state)){p.x=c.x;p.y=c.y;}}if(c.externalDriver){const p=this.person(c.externalDriver);if(p&&p.state!=='OUTSIDE'){p.x=c.x;p.y=c.y;}}}
for(const p of this.s.people){if(p.state==='IN_DEVELOPMENT_VEHICLE'){const c=this.car(p.developmentVehicleId);if(c){p.x=c.x;p.y=c.y;}}if(p.state==='WORKING'&&p.wallet){const wl=this.lot(p.jobId);if(wl&&wl.type!=='maintenance'){const m=root.BayfrontMunicipal;if(m?.earnWage)m.earnWage(this.city,p,wl,dt*m.wageRate(this.city,wl));else p.wageAccrued=(p.wageAccrued||0)+dt*.8;}}}
if(this.clock>=(d.nextEconomy||0)){d.nextEconomy=this.clock+1;for(const p of this.s.people){if(!(p.wageAccrued>=.01)&&!p.priorWages?.length)continue;const m=root.BayfrontMunicipal;if(m?.payWages){m.payWages(this.city,this,p,false);continue;}const employer=this.lot(p.jobId)?.company;if(employer&&transfer(this.city,employer,p.wallet,p.wageAccrued,'工作薪資',{personId:p.id,lotId:p.jobId}))p.wageAccrued=0;}this.vehicleEconomy(1);}if(this.clock>=(d.nextRetry||0)){d.nextRetry=this.clock+10;for(const p of this.s.people.filter(p=>p.state==='DEVELOPMENT_WAIT_ROUTE'))this.developmentResume(p);}
};
Simulation.prototype.view=function(options={}){const result=oldView.call(this,options);if(!options.skipCars)result.cars=root.BayfrontSimulation.selectVisible(this.s.vehicles,options.cars??100,options.focus,c=>c.state!=='OUTSIDE');result.people=result.people.filter(p=>p.state!=='OUTSIDE');return result;};
Simulation.prototype.summary=function(){const s=oldSummary.call(this);if(this.city.s.development?.enabled)s.population=this.s.people.filter(p=>!p.external&&!p.deceased&&p.settled&&p.state!=='HOME_REMOVED').length;return s;};
function createStarter(seed=true){const c=new GameCity();const d=ensure(c);d.port={entry:{x:6,y:81},exit:{x:6,y:79}};c.buildRoad(c.planRoad('fourlane',{x:5,y:80},{x:34,y:80}));c.buildRoad(c.planRoad('twoway',{x:34,y:80},{x:126,y:80}));c.buildRoad(c.planRoad('twoway',{x:116,y:52},{x:116,y:116}));c.buildRoad(c.planRoad('twoway',{x:34,y:64},{x:34,y:80}));c.buildRoad(c.planRoad('twoway',{x:34,y:64},{x:72,y:64}));const p=c.planLot('gateway',12,86,2);if(p.ok)c.buildLot(p);if(seed)for(const [type,x,y,w,h]of [['res',36,60,36,20],['res',36,42,36,22],['com',75,68,12,8],['ind',90,65,20,11],['autofactory',48,84,20,22],['cardealer',91,84,18,16]])c.paintZone({type,rect:{x,y,w,h}});c.rebuild();return root.BayfrontMunicipal?root.BayfrontMunicipal.adopt(c):c;}
GameCity.prototype.undoZone=function(){const d=ensure(this);if(!d.zoneUndo?.length)return false;d.zones=d.zoneUndo.pop();this.revision++;return true;};
function zoneCells(city){const map=new Map();for(const z of city.s.development?.zones||[])for(let y=z.y;y<z.y+z.h;y++)for(let x=z.x;x<z.x+z.w;x++){const k=y*city.s.n+x;if(z.type==='erase')map.delete(k);else if(!city.surface.has(k)&&!city.water(x+.5,y+.5))map.set(k,{x,y,type:z.type});}return [...map.values()];}
root.BayfrontDevelopment={zoneCells,TYPES,CATALOG,createStarter,ensure,zoneAt,growthMix,growthCap,frontageCandidates,frontageRoad,housingStatus,bay,person,curbStops};if(typeof module!=='undefined')module.exports=root.BayfrontDevelopment;
})(typeof globalThis!=='undefined'?globalThis:this);
