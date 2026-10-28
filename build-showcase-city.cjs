'use strict';
// Builds the playable showcase save: a planned road grid, one of every basic service,
// farms and factories that actually trade, and a small trained army with hall guards.
const fs=require('fs');
require('./dist/harbor');
require('./dist/operations');
require('./dist/logistics');
require('./dist/rural');
require('./dist/defense');
require('./dist/war');
require('./dist/city-policy');
const M=BayfrontMunicipal,D=BayfrontDefense,F=BayfrontFine;
const seconds=Number(process.argv[2]||4800);
const city=M.createNew(11);
city.s.funds=760000;
city.setDefensePolicy('attacks',false);
const report={roads:[],lots:[],failed:[]};
function road(profile,a,b){const r=city.buildRoad(city.planRoad(profile,a,b));if(r.ok)report.roads.push(profile+' '+a.x+','+a.y+'→'+b.x+','+b.y);else report.failed.push('road '+profile+' '+a.x+','+a.y+'→'+b.x+','+b.y+': '+r.reason);return r.ok;}
road('twoway',{x:20,y:30},{x:110,y:30});
road('fourlane',{x:14,y:64},{x:320,y:64});
road('twoway',{x:20,y:98},{x:320,y:98});
road('twoway',{x:20,y:126},{x:290,y:126});
road('twoway',{x:16,y:166},{x:96,y:166});
for(const y of [200,272,308])road('twoway',{x:16,y},{x:96,y});
road('twoway',{x:16,y:236},{x:300,y:236});
road('twoway',{x:96,y:292},{x:300,y:292});
road('twoway',{x:16,y:344},{x:300,y:344});
road('twoway',{x:96,y:126},{x:96,y:344});
road('twoway',{x:160,y:236},{x:160,y:344});
road('twoway',{x:232,y:236},{x:232,y:344});
for(const [x,y2] of [[24,126],[56,126],[88,126],[120,120],[152,120],[184,120],[216,120],[248,120],[280,120]])road('twoway',{x,y:20},{x,y:y2});
M.connectOutside(city);
city.setTax('property',.5);city.setTax('income',12);city.setTax('business',8);
city.sim.updateWorld();
const doorOf=l=>F.local(l,l.w/2,l.h*.755);
function accessible(l){return city.sim.network.nearby(doorOf(l),'walk',18,2).length>0;}
function place(type,zone,rotation=0,count=1){
 const found=[],reasons={};
 for(let x=zone.x0;x<=zone.x1;x+=2)for(let y=zone.y0;y<=zone.y1;y+=2){
  if(found.length>=count)return found;
  const p=city.planLot(type,x,y,rotation);
  if(!p.ok){reasons[p.reason]=(reasons[p.reason]||0)+1;continue;}
  if(!accessible(p.lot)){reasons['通路超過 18 公尺']=(reasons['通路超過 18 公尺']||0)+1;continue;}
  const r=city.buildLot(p);
  if(!r.ok)continue;
  found.push(r.lot);report.lots.push(type+' ('+r.lot.x+','+r.lot.y+') '+r.lot.w+'x'+r.lot.h);
 }
 if(!found.length)report.failed.push(type+' x'+count+': 找不到符合通路與水源條件的空地 '+JSON.stringify(reasons));
 return found;
}
const north={x0:26,x1:108,y0:8,y1:20},civic={x0:10,x1:130,y0:34,y1:58},military={x0:138,x1:288,y0:34,y1:58},mid={x0:26,x1:288,y0:66,y1:90},industry={x0:26,x1:288,y0:104,y1:122},farmNorth={x0:16,x1:44,y0:135,y1:135},est1={x0:16,x1:90,y0:169,y1:169},est2={x0:16,x1:90,y0:207,y1:207},est3={x0:16,x1:90,y0:245,y1:245},est4={x0:16,x1:90,y0:283,y1:283};
function placeAt(type,x,y,rotation=0){const p=city.planLot(type,x,y,rotation);if(!p.ok){report.failed.push(type+' @'+x+','+y+': '+p.reason);return null;}if(!accessible(p.lot)){report.failed.push(type+' @'+x+','+y+': 通路超過 18 公尺');return null;}const r=city.buildLot(p);if(!r.ok){report.failed.push(type+' @'+x+','+y+': '+r.reason);return null;}report.lots.push(type+' ('+r.lot.x+','+r.lot.y+') '+r.lot.w+'x'+r.lot.h);return r.lot;}
const hall=place('hall',civic)[0];
const school=place('school',civic)[0];
const highschool=place('highschool',civic)[0];
const university=place('university',civic)[0];
const police=place('police',civic)[0];
const bank=place('bank',civic)[0];
const barracks=place('barracks',military)[0];
const academy=place('academy',military)[0];
const policeAcademy=placeAt('academy',252,34);
const arsenal=place('arsenal',military)[0];
place('res',north,0,6);
place('park',north,0,1);
place('highres',mid,0,4);
place('clinic',mid);
place('hospital',mid);
place('com',mid,0,4);
place('food',mid,0,2);
place('office',mid);
place('entertainment',mid);
place('market',mid);
place('fire',mid);
place('ind',industry,0,2);
place('foodfactory',industry);
place('maintenance',industry);
place('power',est1);
place('water',{x0:60,x1:60,y0:137,y1:137});
place('sewage',est2);
place('heavy',est2);
place('tech',est4);
place('garbage',est3);
place('recycle',est3);
place('farm',farmNorth,2);
// Planned infill: varied homes, production, harbour, civic support and a south service district.
for(const x of [92,100,108])placeAt('res',x,8);
for(const x of [172,188,200,220])placeAt('highres',x,70);
placeAt('wind',160,104);placeAt('wind',168,104);placeAt('solar',192,104);
placeAt('orchard',16,311);placeAt('livestock',48,277);
placeAt('harbor',110,208);
placeAt('autofactory',104,296);placeAt('cardealer',130,296);
placeAt('bigpark',100,240);placeAt('memorial',122,240);placeAt('rescue',138,240);
placeAt('securitypost',166,240);placeAt('detention',180,240);placeAt('gateway',200,240);
placeAt('busdepot',236,240);placeAt('farm',196,296,2);
for(const p of [{x:40,y:64},{x:100,y:64},{x:160,y:64},{x:230,y:64},{x:136,y:98},{x:208,y:98},{x:120,y:236},{x:190,y:236}]){const r=city.buildBusStop(p);if(!r.ok)report.failed.push('busstop '+p.x+','+p.y+': '+r.reason);else report.roads.push('busstop '+p.x+','+p.y);}
city.sim.updateWorld();
city.s.lots.forEach(l=>city.setFacilityOpen(l.id,true));
if(academy)city.setAcademyCourse(academy.id,'military');
if(policeAcademy)city.setAcademyCourse(policeAcademy.id,'police');
city.allocateMilitaryFunds(20000);
console.log('built',report.roads.length,'roads and',report.lots.length,'lots');
if(report.failed.length)console.log('FAILED\n  '+report.failed.join('\n  '));
console.log('funds',Math.round(city.s.funds),'hall',hall&&(hall.x+','+hall.y+' '+hall.w+'x'+hall.h));
let nextReport=0;
for(let i=0;i<seconds*20;i++){
 city.step(.05);
 if(seconds>=4200&&!city._showcaseVeteran&&city.s.time>=4200){const u=city.sim.s.defense.units.find(u=>u.side==='player'&&u.state==='READY'&&u.mission==='guard'&&!u.hallDefense&&!['transport','recon'].includes(u.kind));if(u&&city.retireDefenseUnit(u.id).ok)city._showcaseVeteran=true;}
 if(city.s.time>=nextReport){nextReport+=300;const f=city.financeStatus(),s=city.sim.summary(),d=city.defenseStatus();console.log('t',Math.round(city.s.time),'pop',city.sim.s.people.filter(p=>!p.external&&!p.deceased).length,'attending',s.attending,'funds',Math.round(city.s.funds),'net',f.last?.net,'units',d.units.filter(u=>u.side==='player').length,'guards',hall?BayfrontDefense.hallGuardCount(city.sim,hall):0,'veterans',BayfrontDefense.veteranCount(city.sim));}
 }
const f=city.financeStatus(),summary=city.sim.summary(),d=city.defenseStatus();
// Keep a small future deployment reserve, not an accounting balance that hides city cash.
const militaryReserve=city.reclaimMilitaryFunds();
const state=JSON.parse(city.serialize());
state.municipal.reserveNote='範例城市不預留軍備專款；小軍隊已編成，後續擴軍由玩家在防衛面板撥款';
fs.writeFileSync('dist/examples/showcase-city.json',JSON.stringify(state));
const allPlayerUnits=d.units.filter(u=>u.side==='player'),playerUnits=allPlayerUnits.filter(u=>!['DISABLED','RETIRED','EXITED'].includes(u.state));const out={time:Math.round(city.s.time),population:city.sim.s.people.filter(p=>!p.external&&!p.deceased).length,attending:summary.attending,settled:city.sim.s.people.filter(p=>p.settled&&!p.deceased).length,funds:Math.round(city.s.funds),lastNet:f.last?.net,operatingNet:f.last?.operatingNet,last:f.last?.items,units:playerUnits.map(u=>u.kind),unitsTotal:allPlayerUnits.length,guards:hall?BayfrontDefense.hallGuardCount(city.sim,hall):0,guardIds:hall?.guardDetail?.ids||[],veterans:BayfrontDefense.veteranCount(city.sim),tax:f.tax,lots:state.lots.length,roads:state.roads.length,residentialStyles:[...new Set(state.lots.filter(l=>l.type==='res'||l.type==='highres').map(l=>l.id))].length,militaryReserve:city.sim.s.defense.budget?.balance||0,failed:report.failed};
fs.writeFileSync('design/showcase-city-report.json',JSON.stringify(out,null,2));
console.log(JSON.stringify({time:out.time,population:out.population,settled:out.settled,attending:out.attending,funds:out.funds,lastNet:out.lastNet,units:out.units,guards:out.guards,veterans:out.veterans,lots:out.lots}));
