import {buildingAppearance} from './appearance.mjs';
import {BUILDINGS} from './data.mjs';

export const hasDefenseModel=type=>Boolean(BUILDINGS[type]?.defense||type==='wall'||type==='guardian');

const stone='#757e80', darkStone='#43545e', wood='#705342', steel='#687f89';
const bronze='#b27d4a', brass='#d6aa67', blue='#426d91', black='#242e36';
const cache=new Map();

function rings(profile,sides,color,axis='z',angle=0){
 const vertices=[];
 for(const [length,radius] of profile){
  for(let i=0;i<sides;i++){
   const a=i*2*Math.PI/sides+angle,x=Math.cos(a)*radius,y=Math.sin(a)*radius;
   vertices.push(axis==='x'?[length,x,y]:[x,y,length]);
  }
 }
 const faces=[];
 for(let k=0;k<profile.length-1;k++){
  for(let i=0;i<sides;i++){
   const next=(i+1)%sides,base=k*sides,top=base+sides;
   faces.push({points:[base+i,base+next,top+next,top+i],color:profile[k][2]||color});
  }
 }
 const last=(profile.length-1)*sides;
 faces.push({points:Array.from({length:sides},(_,i)=>last+i),color:profile.at(-1)[2]||color});
 faces.push({points:Array.from({length:sides},(_,i)=>sides-1-i),color});
 return {vertices,faces};
}
function block(w,d,h,color){
 return {vertices:[
  [-w/2,-d/2,0],[w/2,-d/2,0],[w/2,d/2,0],[-w/2,d/2,0],
  [-w/2,-d/2,h],[w/2,-d/2,h],[w/2,d/2,h],[-w/2,d/2,h]
 ],faces:[[3,2,1,0],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]].map(points=>({points,color}))};
}
function part(group,mesh,x=0,y=0,z=0,yaw=0,pitch=0){
 group.push({mesh,x,y,z,yaw,pitch});
}
function beam(group,a,b,width,color){
 const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],run=Math.hypot(dx,dy);
 const mesh=rings([[0,width],[Math.hypot(run,dz),width]],4,color,'x',Math.PI/4);
 part(group,mesh,...a,Math.atan2(dy,dx),Math.atan2(dz,run));
}
const collar=(r,h,color)=>rings([[0,r-.04],[.04,r],[h-.04,r],[h,r-.04]],10,color);
function barrel(group,length,radius,y,z,material,pitch){
 const r=radius;
 const profile=[[-.42,r*.8,steel],[-.32,r*1.09,material],[-.14,r,material],
  [.12,r*.85,material],[length-.18,r*.74,brass],[length-.14,r*.86,material],
  [length,r*.86,black],[length,r*.56,black],[length-.22,r*.56,black]];
 part(group,rings(profile,12,material,'x'),0,y,z,0,pitch);
}
function cannonRig(type,base,rig,stage){
 const mortar=type==='mortar',battery=type==='watchfire',heavy=stage===3;
 const scale=mortar?1.17:1;
 part(base,collar(.76*scale,.26,darkStone),0,0,.12);
 part(base,collar(.61*scale,.14,steel),0,0,.36);
 for(const y of [-.34,.34]){
  part(rig,block(.84,.19,.32,wood),-.1,y,.48);
  part(rig,collar(.13,.13,brass),-.22,y,.66);
 }
 const pitch=mortar?1.02:battery?.25:.11;
 const offsets=battery?[-.27,.27]:[0];
 for(const y of offsets)barrel(rig,(mortar?.80:battery?1.02:1.08)+(heavy?.18:0),
  mortar?.29:battery?.16:.21,y,mortar?.66:.73,heavy?steel:bronze,pitch);
 if(stage>1){
  for(const y of [-.42,.42]){
   beam(rig,[-.59,y,.56],[.52,y,.64],.08,steel);
   part(rig,rings([[0,.11],[.09,.12],[.19,.075]],8,brass),-.47,y,.54);
  }
 }
}
function bowRig(base,rig,sky,stage){
 const z=sky?1.66:.63;
 if(sky){
  const feet=[[-.56,-.51],[.56,-.51],[.56,.51],[-.56,.51]];
  for(const [x,y] of feet){
   beam(base,[x,y,.18],[x*.6,y*.6,z-.18],.12,wood);
   beam(base,[x,y,.32],[-x*.6,y*.6,z-.2],.065,steel);
  }
 }
 part(base,collar(sky?.65:.72,.22,stone),0,0,z-.32);
 part(rig,collar(.42,.16,steel),0,0,z-.11);
 part(rig,block(1.19,.18,.14,wood),.18,0,z,0,sky?.18:.06);
 for(const side of [-1,1]){
  const bow=[[.55,0,z+.18],[.34,.48*side,z+.20],[.01,.79*side,z+.24]];
  beam(rig,bow[0],bow[1],.12,bronze);beam(rig,bow[1],bow[2],.075,brass);
  beam(rig,bow[2],[-.46,0,z+.13],.024,'#ead7aa');
  if(stage===3)beam(rig,[.28,0,z+.08],bow[2],.045,steel);
 }
 beam(rig,[-.39,0,z+.19],[.83,0,z+.27],.042,'#d8e3e4');
}
function sentryRig(base,rig,stage){
 const z=1.85+stage*.13;
 for(const [x,y] of [[-.59,-.59],[-.59,.59],[.59,-.59],[.59,.59]]){
  part(base,block(.29,.29,.19,stone),x,y,.14);
  beam(base,[x,y,.28],[x*.70,y*.70,z],.115,wood);
  beam(base,[x,y,.33],[-x*.73,y*.73,z-.08],.057,wood);
  beam(base,[x,y,.33],[x*.73,-y*.73,z-.08],.056,steel);
 }
 part(base,block(1.49,1.48,.18,wood),0,0,z);
 for(const side of [-1,1]){
  part(base,block(.11,1.48,.30,wood),side*.68,0,z+.17);
  for(let i=-1;i<=1;i++)part(base,block(.16,.18,.38,steel),side*.68,i*.47,z+.15);
 }
 part(rig,collar(.24,.18,steel),0,0,z+.16);
 beam(rig,[-.30,0,z+.38],[.58,0,z+.54],.055,brass);
 for(const side of [-1,1])beam(rig,[.32,0,z+.50],[.14,side*.42,z+.55],.07,wood);
 if(stage===3){
  for(const side of [-1,1])beam(base,[side*.54,-.57,z+.17],[side*.54,-.57,z+1.03],.085,wood);
  part(base,rings([[0,.79],[.28,.30],[.37,.03]],4,blue,'z',Math.PI/4),0,-.31,z+.84);
 }
}
function magicRig(type,base,rig,stage){
 const fire=type==='ember',storm=type==='stormspire',ward=type==='wardstone'||type==='guardian';
 const glaze=fire?'#ffad6b':storm||type==='guardian'?'#a9ecff':'#b38be1';
 const z=ward?.66:storm?2.02:1.43;
 part(base,rings([[0,.70],[.18,.74],[z*.58,.48],[z*.85,.55],[z,.42]],8,stone),0,0,.13);
 const count=stage===3?6:stage===2?4:3;
 for(let i=0;i<count;i++){
  const a=i*2*Math.PI/count,x=Math.cos(a),y=Math.sin(a);
  beam(base,[x*.67,y*.67,.13],[x*.46,y*.46,z+.33],.12,storm?steel:darkStone);
 }
 if(type==='guardian'){
  part(rig,block(.13,.64,.56,blue),0,0,z+.35);
  part(rig,rings([[0,.09],[.12,.23],[.33,.05]],5,glaze,'x'),.06,0,z+.55);
 }else if(fire){
  part(rig,rings([[0,.24],[.13,.51],[.24,.56],[.25,.49],[.10,.24]],10,bronze),0,0,z+.03);
  part(rig,rings([[0,.29],[.17,.36],[.46,.15],[.76,.02]],7,glaze),0,0,z+.19);
 }else{
  part(rig,rings([[0,.04],[.22,.34],[.60,.32],[.96,.01]],6,glaze),0,0,z+.10);
  for(const y of [-.46,.46]){
   part(rig,rings([[0,.02],[.16,.11],[.42,.09],[.57,.01]],5,glaze),.14,y,z+.24);
  }
 }
}
function trapRig(base,rig,stage){
 part(base,collar(.38,.09,stone),0,0,.07);
 part(rig,rings([[0,.24],[.07,.31],[.11,.27]],10,stage===3?steel:bronze),0,0,.15);
 for(let i=0;i<stage+2;i++){
  const a=i*2*Math.PI/(stage+2);
  part(base,block(.10,.10,.07,black),Math.cos(a)*.34,Math.sin(a)*.34,.13,a);
 }
}

function wallRig(base,stage,level,connection){
 const h=.33+stage*.11;
 const stoneTone=stage===1?stone:stage===2?'#68767e':darkStone;
 const orientations=connection===3?[0,Math.PI/2]:[connection===2?Math.PI/2:0];
 for(const angle of orientations){
  part(base,block(1,.33,h,stoneTone),0,0,0,angle);
  part(base,block(1,.39,.11,stage===3?steel:stone),0,0,h,angle);
  for(const x of [-.32,.32]){
   part(base,block(.15,.35,.13,level%2?stoneTone:bronze),
    Math.cos(angle)*x,Math.sin(angle)*x,h+.09,angle);
  }
 }
 const phase=(level-1)%5,pins=1+Math.floor(Math.max(0,level-1)/5);
 for(let i=0;i<pins;i++){
  const t=(i-(pins-1)/2)*.15+(phase-2)*.017,angle=orientations[0];
  part(base,block(.078,.11,.035,level%2?brass:steel),
   Math.cos(angle)*t,Math.sin(angle)*t,h+.115+phase*.009,angle);
 }
}

export function defenseModel(type,level,connection=0){
 const {stage}=buildingAppearance(type,level),key=type+':'+level+':'+connection;
 if(cache.has(key))return cache.get(key);
 const base=[],rig=[];
 if(type==='wall'){
  wallRig(base,stage,level,connection);
  const model={base,rig};
  cache.set(key,model);return model;
 }
 const foundation=type==='traps'?.5:type==='mortar'||type==='stormspire'||type==='wardstone'?1.18:.87;
 part(base,rings([[0,foundation*.89],[.12,foundation],[.21,foundation*.92]],8,stage===3?darkStone:stage===2?'#64747a':stone));
 if(type==='cannon'||type==='mortar'||type==='watchfire')cannonRig(type,base,rig,stage);
 else if(type==='ballista'||type==='skyward')bowRig(base,rig,type==='skyward',stage);
 else if(type==='sentry')sentryRig(base,rig,stage);
 else if(type==='traps')trapRig(base,rig,stage);
 else magicRig(type,base,rig,stage);
 if(level>2){
  const tier=level-3,spacing=type==='traps'?.10:.15;
  const side=tier%2?1:-1;
  const material=[bronze,steel,wood,brass,blue][tier%5];
  const column=type==='traps'?.06:.13;
  for(let i=0;i<1+Math.floor(tier/5);i++){
   part(base,block(column,.18,.15+spacing*(i/2+tier%4),darkStone),side*foundation*.72,(i-1)*spacing,.17);
   part(base,collar(column*.72,.08,material),side*foundation*.72,(i-1)*spacing,.30+spacing*(i/2+tier%4));
  }
 }
 const model={base,rig};
 cache.set(key,model);
 return model;
}
