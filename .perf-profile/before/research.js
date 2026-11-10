/* Research: actual staffed, educated workplaces and schools raise agriculture, commerce, industry, military technology and the economy. */
(function(root){'use strict';
if(typeof require==='function'&&!root.BayfrontSimulation)require('./simulation.js');
const {Simulation,GameCity}=root.BayfrontSimulation;
const SECTORS=['agri','commerce','industry','military','education'];
const SECTOR_NAMES={agri:'農業技術',commerce:'商業效率',industry:'工業技術',military:'軍事科技',education:'教育研究'};
const THRESHOLDS=[60,200,500,1000,1800,3000];
// Every staffed workplace feeds at least one sector. Weights are per on-site worker per simulated second.
const JOB_SECTORS={
 farm:[['agri',1.1],['commerce',.1]],orchard:[['agri',1.1],['commerce',.1]],livestock:[['agri',1.1],['commerce',.1]],
 harbor:[['commerce',.7],['industry',.3]],
 com:[['commerce',1],['agri',.05]],food:[['commerce',.9],['agri',.2]],entertainment:[['commerce',.8]],
 bank:[['commerce',.7],['industry',.1]],office:[['commerce',.5],['industry',.25],['education',.15]],
 ind:[['industry',1]],foodfactory:[['industry',.8],['agri',.25]],
 heavy:[['industry',1.2],['military',.4]],
 tech:[['industry',.8],['commerce',.25],['military',.5],['agri',.15]],
 school:[['education',1]],highschool:[['education',1.1]],university:[['education',1.3],['industry',.2],['military',.15]],
 academy:[['education',.4],['military',.9]],barracks:[['military',1]],police:[['military',.25]],securitypost:[['military',.25]],detention:[['military',.15]],
 power:[['industry',.3]],water:[['industry',.2]],sewage:[['industry',.15]],garbage:[['industry',.15]],recycle:[['industry',.35]],
 maintenance:[['industry',.2]],clinic:[['education',.2]],hospital:[['education',.3]],rescue:[['industry',.15]],busdepot:[['commerce',.2]],
 autofactory:[['industry',1.1],['military',.3]],cardealer:[['commerce',.5]],
 park:[['agri',.1]],bigpark:[['agri',.15]],memorial:[['commerce',.1]]
};
const JOB_NAMES={farm:'作物農場',orchard:'果園',livestock:'動物農場',harbor:'貨櫃貿易港',com:'零售商店',food:'餐飲商店',entertainment:'娛樂商業',bank:'城市銀行',office:'辦公大樓',ind:'一般製造廠',foodfactory:'食品加工廠',heavy:'重化工業',tech:'高科技工廠',school:'小學',highschool:'高中',university:'大學',academy:'軍警專業學校',barracks:'軍營與裝甲車庫',police:'警察局',securitypost:'邊境警戒站',detention:'戰俘拘留與談判中心',power:'火力電廠',water:'海水淡化廠',sewage:'污水處理廠',garbage:'垃圾處理場',recycle:'回收加工廠',maintenance:'道路養護中心',clinic:'診所',hospital:'綜合醫院',rescue:'道路救援與修車中心',busdepot:'公車站場',autofactory:'汽車製造廠',cardealer:'汽車經銷商',park:'社區公園',bigpark:'大型公園',memorial:'生命紀念園區'};
const zeros=()=>({agri:0,commerce:0,industry:0,military:0,education:0});
function ensure(city){const r=city.s.research??={version:1,nextTick:0,lastTime:city.s.time||0,points:zeros(),levels:zeros(),rates:zeros(),lessons:0,graduates:0};for(const s of SECTORS){r.points[s]??=0;r.levels[s]??=0;r.rates[s]??=0;}return r;}
function level(points){let l=0;for(const t of THRESHOLDS)if(points>=t)l++;return l;}
function sectorLevel(city,sector){const r=ensure(city);r.levels[sector]=level(r.points[sector]||0);return r.levels[sector];}
function industryYield(city){return 1+sectorLevel(city,'industry')*.05;}
function agriYield(city){return 1+sectorLevel(city,'agri')*.05;}
function commerceUnits(city){return Math.floor(sectorLevel(city,'commerce')/2);}
function taxMultiplier(city){return 1+Math.min(.3,(sectorLevel(city,'commerce')+sectorLevel(city,'industry'))*.01);}
function militaryModifiers(city){const l=sectorLevel(city,'military');return {level:l,damage:1+l*.04,cost:Math.max(.7,1-l*.03),training:1+l*.03};}
function educationSpeed(city){return 1+sectorLevel(city,'education')*.04;}
function grant(city,sector,amount){if(!SECTORS.includes(sector)||!Number.isFinite(amount)||amount<=0)return false;const r=ensure(city);r.points[sector]+=amount;r.levels[sector]=level(r.points[sector]);return true;}
function staffEducation(sim,l){const O=root.BayfrontOperations;if(!O?.staff)return {count:0,average:0,list:[]};const list=O.staff(sim,l);return {count:list.length,average:list.length?list.reduce((n,p)=>n+(p.education||0),0)/list.length:0,list};}
function lotSectors(sim,l){const weights=JOB_SECTORS[l.type];if(!weights)return null;const {count,average}=staffEducation(sim,l);if(!count)return {sectors:zeros(),count:0,average,weights};const multiplier=1+(l.type==='tech'||l.type==='university'?Math.min(3,average):Math.min(3,average)*.6)*.3;const sectors=zeros();for(const [sector,weight]of weights)sectors[sector]+=count*weight*multiplier;return {sectors,count,average,weights};}
function populationEducation(sim){let total=0;for(const p of sim.s.people){if(p.external||p.deceased||!p.settled)continue;total+=(p.education||0);}return total*.004;}
function tick(sim){const city=sim?.city;if(!city?.s||typeof city.s.time!=='number')return;const r=ensure(city);if(sim.clock<r.nextTick)return;const elapsed=Math.max(.05,Math.min(5,(sim.clock-(r.lastTime??sim.clock))||1));r.lastTime=sim.clock;r.nextTick=sim.clock+1;const gain=zeros();for(const l of city.s.lots){if(l.construction)continue;const entry=lotSectors(sim,l);if(!entry)continue;for(const s of SECTORS)gain[s]+=entry.sectors[s]*elapsed;}gain.education+=populationEducation(sim)*elapsed;for(const s of SECTORS){r.rates[s]=gain[s];r.points[s]+=gain[s];r.levels[s]=level(r.points[s]);}}
function lotResearch(sim,l){const entry=lotSectors(sim,l);if(!entry||!entry.count||!JOB_SECTORS[l.type])return null;const sectors=entry.sectors,parts=[];for(const [sector,weight]of entry.weights){const v=Math.round(sectors[sector]*10)/10;if(v>0)parts.push(SECTOR_NAMES[sector]+' +'+v);}const effects=[];const city=sim.city;if(entry.weights.some(([s])=>s==='industry'))effects.push('工廠產出 +'+Math.round((industryYield(city)-1)*100)+'%');if(entry.weights.some(([s])=>s==='agri'))effects.push('農業收成 +'+Math.round((agriYield(city)-1)*100)+'%');if(entry.weights.some(([s])=>s==='commerce'))effects.push('單次採買 +'+commerceUnits(city)+' 件、稅收 +'+Math.round((taxMultiplier(city)-1)*100)+'%');if(entry.weights.some(([s])=>s==='military')){const m=militaryModifiers(city);effects.push('部隊火力 +'+Math.round((m.damage-1)*100)+'%、部署費 -'+Math.round((1-m.cost)*100)+'%');}if(entry.weights.some(([s])=>s==='education'))effects.push('教育研究加速 '+Math.round((educationSpeed(city)-1)*100)+'%');return {type:l.type,name:JOB_NAMES[l.type]||l.type,onSite:entry.count,averageEducation:Math.round(entry.average*100)/100,sectors:Object.fromEntries(entry.weights.map(([s])=>[s,Math.round(sectors[s]*10)/10])),label:(JOB_NAMES[l.type]||l.type)+'到班 '+entry.count+' 人｜研究：'+(parts.join('、')||'尚無到班'),effects};}
function status(city){const r=ensure(city);const sim=city.sim;const sectors={};for(const s of SECTORS){const lvl=r.levels[s];sectors[s]={level:lvl,points:Math.round((r.points[s]||0)*10)/10,rate:Math.round((r.rates[s]||0)*10)/10,next:lvl>=THRESHOLDS.length?null:Math.round((THRESHOLDS[lvl]-(r.points[s]||0))*10)/10};}const m=militaryModifiers(city);return {sectors,thresholds:[...THRESHOLDS],effects:{industryOutput:'工廠產出 +'+Math.round((industryYield(city)-1)*100)+'%',agriOutput:'農業收成 +'+Math.round((agriYield(city)-1)*100)+'%',commerceUnits:'單次採買 +'+commerceUnits(city)+' 件',tax:'稅收 +'+Math.round((taxMultiplier(city)-1)*100)+'%',militaryDamage:'部隊火力 +'+Math.round((m.damage-1)*100)+'%',militaryCost:'部署費 -'+Math.round((1-m.cost)*100)+'%',militaryTraining:'軍事訓練速度 +'+Math.round((m.training-1)*100)+'%',educationSpeed:'教育研究速度 +'+Math.round((educationSpeed(city)-1)*100)+'%'},jobImpacts:Object.keys(JOB_SECTORS).map(type=>({type,name:JOB_NAMES[type]||type,sectors:JOB_SECTORS[type].map(([sector,weight])=>({sector,weight}))})),graduates:r.graduates||0,lessons:r.lessons||0};}
GameCity.prototype.researchStatus=function(){return status(this);};
const step=Simulation.prototype.step;
Simulation.prototype.step=function(dt){step.call(this,dt);tick(this);};
root.BayfrontResearch={ensure,SECTORS,SECTOR_NAMES,THRESHOLDS,JOB_SECTORS,JOB_NAMES,level,sectorLevel,industryYield,agriYield,commerceUnits,taxMultiplier,militaryModifiers,educationSpeed,grant,lotSectors,lotResearch,status,tick};
if(typeof module!=='undefined')module.exports=root.BayfrontResearch;
})(typeof globalThis!=='undefined'?globalThis:this);
