/* Shared footprints keep rendered facilities and pedestrian collision in agreement. */
(function(root){'use strict';if(typeof require==='function'&&!root.BayfrontHarbor)require('./harbor.js');const {Simulation,GameCity}=root.BayfrontSimulation,F=root.BayfrontFine;
const dimensions={water:[32,26],sewage:[30,26],garbage:[28,24],recycle:[28,24],power:[34,28],ind:[20,18],foodfactory:[20,18],heavy:[30,24],tech:[24,20],maintenance:[18,16]};for(const [k,v]of Object.entries(dimensions))F.LOTS[k]=v;
const civic=['police','fire','clinic','hospital','rescue','busdepot','hall','school','highschool','university','bank','memorial'];
const supported=new Set([...Object.keys(dimensions),...civic]);
function layout(l){const {w,h,type}=l,buildings=[],equipment=[],building=(x,y,bw,bh,levels=2,kind='main')=>buildings.push({x:x*w,y:y*h,w:bw*w,h:bh*h,levels,kind}),unit=(kind,x,y,bw,bh)=>equipment.push({kind,x:x*w,y:y*h,w:bw*w,h:bh*h});
if(['police','fire','clinic','hospital','rescue','busdepot'].includes(type)){building(.07,.08,.38,.43,type==='hospital'?4:type==='clinic'?2:2);building(.57,.1,.25,.28,1,'service');if(type==='busdepot')unit('wash',.1,.58,.22,.12);}
else if(civic.includes(type)){building(.08,.1,.34,.43,type==='university'?4:3);building(.57,.1,.28,.43,2,'wing');unit(type==='memorial'?'garden':'courtyard',.08,.6,.28,.1);}
else if(['water','sewage'].includes(type)){building(.07,.08,.31,.36,2);building(.58,.08,.26,.27,1,'pump');unit(type==='water'?'filters':'screen',.08,.53,.27,.13);unit('clarifier',.57,.48,.16,.19);unit('clarifier',.76,.48,.12,.15);}
else if(['garbage','recycle'].includes(type)){building(.06,.08,.36,.4,2);building(.57,.08,.28,.35,2,'sorting');unit('containers',.08,.56,.3,.12);unit('baler',.59,.52,.22,.14);}
else {building(.07,.08,.35,.4,type==='tech'?3:2);building(.58,.09,.27,.32,1,'production');unit(type==='power'?'transformers':type==='foodfactory'?'food-tanks':'silos',.59,.5,.24,.16);unit(type==='maintenance'?'workshop':'loading',.08,.57,.28,.12);}
return {version:3,buildings,equipment,bodyRects:[...buildings,...equipment.filter(e=>!['courtyard','garden','loading','wash'].includes(e.kind))].map(({x,y,w,h})=>({x,y,w,h})),entrance:{x:w/2,y:h*.755},vehicleBay:type==='busdepot'?{x:w-3,y:h-4}:type==='rescue'?{x:w-3,y:h-2}:{x:w-1,y:h-2.2}};}
const plan=GameCity.prototype.planLot;GameCity.prototype.planLot=function(...args){const p=plan.apply(this,args);if(p.lot&&supported.has(p.lot.type))p.lot.modelVersion=args[4]?.modelVersion||3;return p;};
const world=Simulation.prototype.updateWorld;Simulation.prototype.updateWorld=function(){for(const l of this.city.s.lots){if(l.modelVersion===3&&supported.has(l.type))l.bodyRects=layout(l).bodyRects;else if(l.modelVersion===2)l.bodyRects=[{x:l.w*.08,y:l.h*.08,w:l.w*.36,h:l.h*.46},{x:l.w*.56,y:l.h*.08,w:l.w*.32,h:l.h*.35}];}world.call(this);};
root.BayfrontFacilities={dimensions,layout,supported:[...supported]};if(typeof module!=='undefined')module.exports=root.BayfrontFacilities;
})(typeof globalThis!=='undefined'?globalThis:this);
