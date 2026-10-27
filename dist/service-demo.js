/* Shared playable services district, used by UI and integration checks. */
(function(root){'use strict';
const legacySizes={garbage:[14,12],recycle:[13,12]};
function create(FineCity){const sizes=root.BayfrontFine.LOTS,previous={};for(const [k,v]of Object.entries(legacySizes)){previous[k]=sizes[k];sizes[k]=v;}try{return createDistrict(FineCity);}finally{Object.assign(sizes,previous);}}
function createDistrict(FineCity){const c=new FineCity();const road=(a,b)=>{const p=c.planRoad('twoway',{x:a[0],y:a[1]},{x:b[0],y:b[1]});if(!p.ok)throw Error('示範道路：'+p.reason);c.buildRoad(p);};
for(const [a,b]of [[[24,50],[124,50]],[[24,90],[124,90]],[[24,130],[124,130]],[[24,50],[24,130]],[[74,50],[74,130]],[[124,50],[124,130]]])road(a,b);
const place=(type,x,y,rotation=0,w,h)=>{const p=c.planLot(type,x,y,rotation,{w,h});if(!p.ok)throw Error(type+': '+p.reason);return c.buildLot(p).lot;};
for(const [type,x,y]of [['police',82,36],['fire',95,35],['clinic',108,36],['garbage',30,73],['recycle',48,73],['busdepot',82,67],['hospital',106,71],['com',82,115],['food',92,116]])place(type,x,y);
for(const y of [55,95,113])for(const x of [30,40,50,60])place('res',x,y,y===55?2:0);
for(const x of [102,112])place('res',x,113);
place('parking',79,94,2,22,16);
for(const p of [{x:42,y:52},{x:102,y:52},{x:102,y:88},{x:42,y:88},{x:54,y:128}]){const result=c.buildBusStop(p);if(!result.ok)throw Error('示範站點：'+result.reason);}
// The town starts with residents choosing public transport; no passengers are fabricated.
for(const p of c.sim.s.people)if(p.worker&&!p.vehicleId&&p.jobId&&c.sim.lot(p.jobId)?.type!=='busdepot')p.preferBus=true;
c.sim.recruitCivic();c.s.source='service-demonstration-v1';return c;}
root.BayfrontServiceDemo={create};if(typeof module!=='undefined')module.exports={create};
})(typeof globalThis!=='undefined'?globalThis:this);
