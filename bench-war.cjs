'use strict';require('./dist/war');
const fs=require('fs'),F=globalThis.BayfrontFine,D=globalThis.BayfrontDefense,S=globalThis.BayfrontSimulation;
const s=JSON.parse(fs.readFileSync('dist/examples/neighbor-city.json','utf8'));
const c=new F.FineCity(s);
const pop=globalThis.BayfrontPopulation.ensure(c);
function crewPerson(home,job){
  const p={id:c.sim.s.nextPerson++,homeId:home.id,jobId:job?.id,state:'WORKING',settled:true,worker:true,ageYears:30,birthTime:-30*1440,education:2,health:100,x:home.x,y:home.y,route:[],index:0,d:0,wallet:{cash:1000},nextDeparture:1e9,timer:10000,timerAction:'finish_work',securityCertificates:{military:true,police:true},securityCredits:{military:4,police:4},workCompleted:0};
  p.familyId=pop.nextFamily++;pop.families.push({id:p.familyId,homeId:home.id,members:[p.id],guardianIds:[p.id],nextBirthAt:1e9});
  c.sim.s.people.push(p);return p;
}
const homes=c.s.lots.filter(l=>l.type==='highres'||l.type==='res');
const bars=c.s.lots.filter(l=>l.type==='barracks');
const H=homes[0],B=bars[0];
const kinds=Object.keys(D.TYPES).filter(k=>!['infantry'].includes(k));
// 12 player armor + 12 neighbor armor, 45m apart (in range)
const specs=[['tank',4],['armored',3],['aa',2],['howitzer',2],['missile',1]];
let n=0;
for(const side of ['player','neighbor']){
  for(const [kind,count] of specs)for(let i=0;i<count;i++){
    const base=side==='player'?B:B;
    const crew=Array.from({length:D.TYPES[kind].crew},()=>crewPerson(H,B).id);
    const x=side==='player'?40+i*4:55+i*4, y=120+(n%5)*5;
    D.newUnit(c.sim,kind,side,{x,y},crew,base.id);n++;
  }
}
console.log('units='+c.sim.s.defense.units.length);
const tick=(t)=>{for(let i=0;i<t*20;i++)c.step(.05);};
const hash0=require('crypto').createHash('sha1').update(c.serialize()).digest('hex').slice(0,12);
for(let w=0;w<10;w++){const t0=process.hrtime.bigint();tick(1);const t1=process.hrtime.bigint();console.log('window'+w+': '+(Number(t1-t0)/1e6/20).toFixed(3)+'ms/step shots='+c.sim.s.defense.shots.length+' alive='+c.sim.s.defense.units.filter(u=>u.hp>0).length);}
const hash1=require('crypto').createHash('sha1').update(c.serialize()).digest('hex').slice(0,12);
console.log('hash='+hash0+'->'+hash1);
