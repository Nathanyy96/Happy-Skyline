/* Read-only planning indicators derived from the authoritative city. */
(function(root){'use strict';if(typeof require==='function'&&!root.BayfrontLogistics)require('./logistics.js');
const CAT=root.Bayfront.CAT,clamp=n=>Math.max(0,Math.min(100,Math.round(n))),sum=o=>Object.values(o||{}).reduce((a,n)=>a+(Number(n)||0),0),open=l=>!l.construction&&!l.municipalClosed;
function qualification(l){return root.BayfrontOperations.qualification(l);}
function calculate(city){
 const lots=city.s.lots,people=city.sim.s.people.filter(p=>!p.external&&!p.deceased&&p.state!=='HOME_REMOVED'),byId=new Map(lots.map(l=>[l.id,l])),residents=people.length;
 const homes=lots.filter(l=>['res','highres'].includes(l.type)),capacity=l=>root.BayfrontPopulation?root.BayfrontPopulation.capacity(l):l.type==='highres'?80:city.s.development?.enabled?Math.max(1,people.filter(p=>p.homeId===l.id&&!p.arrivalMode).length):CAT.res.residents;
 const capacityOpen=homes.filter(open).reduce((n,l)=>n+capacity(l),0),pipeline=homes.filter(l=>l.construction).reduce((n,l)=>n+capacity(l),0),reserved=people.filter(p=>open(byId.get(p.homeId)||{construction:true})).length,vacant=root.BayfrontPopulation?homes.filter(open).filter(l=>l.type==='highres'||!people.some(p=>p.homeId===l.id)).reduce((n,l)=>n+Math.max(0,capacity(l)-people.filter(p=>p.homeId===l.id).length),0):Math.max(0,capacityOpen-reserved),inbound=people.filter(p=>p.arrivalMode&&!p.settled).length;
 const workers=people.filter(p=>p.worker),activeJobs=lots.filter(l=>open(l)&&sum(CAT[l.type]?.staff)>0),assigned=l=>workers.filter(p=>p.jobId===l.id&&(p.education||0)>=qualification(l)).length;
 const unemployed=workers.filter(p=>!activeJobs.some(l=>p.jobId===l.id&&(p.education||0)>=qualification(l))),slots=activeJobs.map(l=>({lot:l,left:Math.max(0,sum(CAT[l.type]?.staff)-assigned(l))}));
 // Match each existing job seeker only once before recommending further immigration.
 const available=unemployed.slice().sort((a,b)=>(a.education||0)-(b.education||0));let basicUnmatched=0;for(const j of slots.slice().sort((a,b)=>qualification(b.lot)-qualification(a.lot))){let left=j.left;for(let i=available.length-1;i>=0&&left;i--)if((available[i].education||0)>=qualification(j.lot)){available.splice(i,1);left--;}if(qualification(j.lot)===0)basicUnmatched+=left;}
 const vacancies=slots.reduce((n,j)=>n+j.left,0),skillGap=slots.filter(j=>qualification(j.lot)>0).reduce((n,j)=>n+j.left,0);
 const housingNeed=residents===0?2:basicUnmatched+(unemployed.length===0?1:0),housing=clamp(100*(housingNeed-vacant-pipeline)/Math.max(2,housingNeed));
 const warMode=root.BayfrontMode&&root.BayfrontMode.get(city)==='war';
 const retailTypes=warMode?[]:['com','food','entertainment'];
 const shops=lots.filter(l=>retailTypes.includes(l.type)&&open(l)),shopPipeline=lots.filter(l=>retailTypes.includes(l.type)&&l.construction).length,unservedGoods=people.filter(p=>(p.householdGoods||0)<1).length,hungryHomes=homes.filter(l=>people.some(p=>p.homeId===l.id)&&(l.pantry||0)<1).length;
 const emptyShops=shops.filter(l=>['com','food'].includes(l.type)&&sum(l.operations?.stock)+sum(l.shop?.stock)<1).length,unfilledShops=shops.filter(l=>sum(CAT[l.type]?.staff)>0&&assigned(l)===0).length,closedShops=lots.filter(l=>retailTypes.includes(l.type)&&!l.construction&&l.municipalClosed).length;
 // One shopping or leisure site serves about 22 residents: the same ratio zoning growth and the
 // growth report already use, so demand can actually reach zero when the city is built out.
 const RETAIL_PER_SITE=60,commercialTarget=Math.ceil(residents/RETAIL_PER_SITE),commercial=warMode?0:clamp(100*(commercialTarget-shops.length-shopPipeline)/Math.max(1,commercialTarget));
 const factories=lots.filter(l=>['ind','heavy','tech','foodfactory','autofactory','chemicalplant','gunfactory','motorpool'].includes(l.type)&&open(l)),factoryPipeline=lots.filter(l=>['ind','heavy','tech','foodfactory','autofactory','chemicalplant','gunfactory','motorpool'].includes(l.type)&&l.construction).length;
 const factoryVacancies=slots.filter(j=>factories.includes(j.lot)).reduce((n,j)=>n+j.left,0),fullWarehouses=factories.filter(l=>sum(l.operations?.stock)>=98).length;
 const industrial=fullWarehouses||factoryPipeline?0:clamp(100*Math.max(0,unemployed.length-factoryVacancies)/Math.max(1,sum(CAT.ind.staff)));
 const blockers=[];for(const l of lots){if(l.construction||l.municipalClosed)continue;const staff=sum(CAT[l.type]?.staff),o=l.operations;let reason=null;
 if(staff&&assigned(l)===0)reason=qualification(l)?'缺符合學歷的員工':'缺應徵員工';
 else if(o?.utility&&Object.values(o.utility).some(n=>n<.1))reason='水電／污水供應不足';
 else if(root.BayfrontOperations.factories[l.type]){const recipe=root.BayfrontOperations.factories[l.type];if(sum(o?.stock)+recipe.yield>100)reason='成品倉儲已滿，需銷售或出口';else if((o?.inputs?.[recipe.input]||0)<recipe.amount)reason='等待原料送達';}
 else if(l.shop&&sum(l.shop.stock)+sum(o?.stock)<1)reason='等待商品／食品配送';
 if(reason)blockers.push({id:l.id,type:l.type,name:CAT[l.type]?.name||l.type,reason});}
 for(const l of lots)if(retailTypes.includes(l.type)&&!l.construction&&l.municipalClosed)blockers.push({id:l.id,type:l.type,name:CAT[l.type]?.name||l.type,reason:'聯外通路中斷而停業：先恢復道路或步道'});
 const indicators=[{type:'res',name:'住宅',value:housing,reason:vacant+pipeline>0&&vacant+pipeline>=housingNeed?'先利用現有空屋及在建住宅':unemployed.length&&housing===0?'先為現有居民提供工作':residents===0?'先提供少量住宅，接納第一批移居者':'一般職缺需要更多可入住住宅'},
 {type:'com',name:'商業',value:commercial,reason:!residents?'尚無居民購物需求':(commercial?(unfilledShops?'購物與休閒據點 '+shops.length+' 處仍有 '+unfilledShops+' 處缺員工：補人比增設有效':emptyShops?'購物與休閒據點 '+shops.length+' 處仍有 '+emptyShops+' 處缺商品配送：補貨比增設有效':'居民增加，建議補充購物與休閒據點：現有 '+shops.length+' 處／目標 '+commercialTarget+' 處（每 '+RETAIL_PER_SITE+' 位居民一處）'):(unfilledShops?'據點 '+shops.length+' 處已達目標 '+commercialTarget+' 處，但其中 '+unfilledShops+' 處缺員工':emptyShops?'據點 '+shops.length+' 處已達目標 '+commercialTarget+' 處，但其中 '+emptyShops+' 處缺商品配送':'現有購物與休閒據點 '+shops.length+' 處已達目標 '+commercialTarget+' 處'))+(closedShops?'；另有 '+closedShops+' 處因聯外通路中斷停業，不計入營運據點':'')},
 {type:'ind',name:'工業',value:industrial,reason:fullWarehouses?'先銷售或出口積壓成品':factoryPipeline?'等待在建工廠完工':factoryVacancies?'現有工廠仍有職缺':industrial?'待業居民需要生產工作機會':'目前沒有額外工業就業需求'}];
 return {indicators,metrics:{residents,inbound,capacity:capacityOpen,vacant,pipeline,workers:workers.length,unemployed:unemployed.length,vacancies,skillGap,shops:shops.length,shopPipeline,commercialTarget,emptyShops,unfilledShops,closedShops,unservedGoods,hungryHomes,factories:factories.length,factoryVacancies,factoryPipeline,fullWarehouses},blockers,policy:'建議需求指數 0–100，非人口成長保證。住宅參考空屋、在建量及一般職缺；商業以每 60 位居民一處購物或休閒據點作規劃基準（零售、餐飲、娛樂都算，辦公室不算）；工業參考待業人口與現有工廠職缺。手動建築與原有分區開發均保留。'};
}
root.BayfrontSimulation.GameCity.prototype.demandStatus=function(){return calculate(this);};root.BayfrontDemand={calculate};if(typeof module!=='undefined')module.exports=root.BayfrontDemand;
})(typeof globalThis!=='undefined'?globalThis:this);
