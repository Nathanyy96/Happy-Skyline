'use strict';
require('./dist/defense');
function tick(c,t){for(let i=0;i<t*20;i++)c.step(.05);}
function create(){const c=BayfrontMunicipal.createNew(11);c.setDefensePolicy('attacks',false);
 for(const [a,b]of [[{x:116,y:80},{x:116,y:120}],[{x:20,y:120},{x:116,y:120}],[{x:128,y:80},{x:180,y:80}]]){const p=c.planRoad('twoway',a,b);if(!p.ok)throw Error(p.reason);c.buildRoad(p);}
 for(const a of [['highres',34,64],['academy',48,56],['barracks',20,86,2],['detention',60,86,2],['securitypost',100,86,2],['clinic',50,86,2],['garbage',130,86,2],['food',90,70]]){const p=c.planLot(...a);if(!p.ok)throw Error(a[0]+p.reason);c.buildLot(p);}
 const base=c.s.lots.find(l=>l.type==='barracks');for(let i=0;i<1800*20;i++){c.step(.05);if(c.sim.s.defense.trainingCompleted>=6&&BayfrontOperations.staff(c.sim,base).length>=4)return c;}throw Error('No actual trained crew reached the barracks');
}
function ready(c=create()){const base=c.s.lots.find(l=>l.type==='barracks');let index=0;for(let i=0;i<240*20&&index<3;i++){const result=c.deployDefenseUnit(base.id,['tank','armored','aa'][index]);if(result.ok)index++;c.step(.05);}if(index!==3)throw Error('Crew did not actually deploy');tick(c,30);for(const [i,u]of c.sim.s.defense.units.entries()){const result=c.orderDefenseUnit(u.id,{x:25+i*9,y:82});if(!result.ok)throw Error(result.reason);}tick(c,80);c.s.example=true;return c;}
module.exports={create,ready,tick};
if(require.main===module){const c=ready();require('fs').writeFileSync('dist/examples/defense-city.json',c.serialize());console.log('Actual training and deployment fixture:',c.s.time,c.sim.s.defense.trainingCompleted);}
