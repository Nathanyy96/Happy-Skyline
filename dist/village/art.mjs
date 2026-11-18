// Procedural original 2D vector character and building models. No external sprites or borrowed designs.
// Animated by phase, allowing every unit to run, attack and fly at any resolution.
import {TROOPS,HEROES,SIEGES,PETS,BUILDINGS} from './data.mjs';
const colors={steel:'#435865',light:'#f5dfb6',shadow:'#202d36',leaf:'#89ac8b',magic:'#acb1f2'};
function path(ctx,pts,fill,stroke){ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.stroke();}}
function oval(ctx,x,y,rx,ry,color){ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fill();}
function line(ctx,x,y,x2,y2,color,w=1){ctx.strokeStyle=color;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.stroke();}
const arms={warden:'blade',archer:'bow',titan:'shield',sprite:'staff',breaker:'hammer',
 mystic:'staff',healer:'staff',gryphon:'wings',shade:'daggers',lancer:'lance',bombard:'cannon',
 druid:'staff',comet:'wings',celestial:'shield',aurora:'blade',tempest:'bow',oracle:'staff',emberlord:'shield',
 moonshade:'bow',zenith:'staff'};
export function paintUnit(ctx,type,x,y,zoom,phase,attacking=false){
 if(type.startsWith('pet:'))return paintPet(ctx,type.slice(4),x,y,zoom,phase,attacking);
 const d=TROOPS[type]||HEROES[type]||SIEGES[type];if(!d)return;
 if(SIEGES[type]){
  const scale=Math.max(.46,zoom*1.2),jump=Math.sin(phase*1.3)*1.4;
  ctx.save();ctx.translate(x,y-jump*scale);ctx.scale(scale,scale);
  // Vehicle chassis, two articulating wheels, and one rotating turret.
  oval(ctx,0,7,20,5,'#11293477');
  for(const side of [-1,1]){
   oval(ctx,side*12,3,5.8,6.4,'#273b41');
   oval(ctx,side*12,3,2.9,3.4,'#c0b9aa');
  }
  path(ctx,[[-20,-3],[-14,-14],[11,-14],[20,-3],[15,5],[-15,5]],'#354a53','#263840');
  path(ctx,[[-15,-13],[-8,-21],[9,-21],[16,-13]],d.color,'#455763');
  line(ctx,-10,-12,10,-12,'#f3dfb6',2);
  const swing=Math.sin(phase*1.8)*3;
  line(ctx,0,-19,9+swing,-31,'#e7d39e',5);
  path(ctx,[[5+swing,-31],[19+swing,-34],[17+swing,-27],[7+swing,-25]],'#bfcddd','#49606d');
  if(d.flying){path(ctx,[[-18,-15],[-34,-29+jump],[-18,-24]],'#c7daeb','#425762');path(ctx,[[18,-15],[34,-29-jump],[18,-24]],'#c7daeb','#425762');}
  oval(ctx,0,-21,3+Math.sin(phase)*.9,4,'#fff0cb');
  ctx.restore();return;
 }
 const hero=!!HEROES[type],heavy=['titan','celestial','zenith','emberlord','breaker'].includes(type),flight=!!d.flying;
 const scale=Math.max(.48,zoom*(hero?1.35:heavy?1.4:1.05));const walk=attacking?0:Math.sin(phase)*2.6,hop=flight?Math.sin(phase)*4:Math.abs(Math.sin(phase))*1.6;
 ctx.save();ctx.translate(x,y-hop*scale);ctx.scale(scale,scale);ctx.lineJoin='round';ctx.lineCap='round';
 oval(ctx,0,7,heavy?13:9,3,'#0c282a77');
 if(flight){
  const spread=13+Math.sin(phase*1.6)*5;
  path(ctx,[[-2,-8],[-spread,-22],[-12,-3],[-2,4]],'#b2c5db','#455a72');
  path(ctx,[[2,-8],[spread,-22],[12,-3],[2,4]],'#d2d7e7','#455a72');
 }
 if(hero){path(ctx,[[-7,-7],[-12,6],[0,10],[12,6],[7,-7]],'#e8b58a','#503d49');}
 line(ctx,-4,-1+walk,-5,8+walk,'#293b47',4);line(ctx,4,-1-walk,5,8-walk,'#293b47',4);
 path(ctx,[[-7,-14],[7,-14],[8,0],[-8,0]],d.color,'#253542');
 path(ctx,[[-7,-10],[-11,-2],[-9,1],[-5,-4]],'#c7d3bd','#38505a');
 path(ctx,[[7,-10],[11,-2],[9,1],[5,-4]],'#c7d3bd','#38505a');
 oval(ctx,0,-19,6,7,heavy?'#d1b8a4':'#f0d6ad');
 path(ctx,[[-7,-21],[-5,-28],[5,-28],[7,-21],[4,-24],[-4,-24]],hero?'#f5d18d':'#415a67','#2a3542');
 if(type==='warden'){
  path(ctx,[[-11,-15],[-17,-12],[-16,-3],[-11,2],[-7,-4],[-7,-12]],'#527078','#2a3542');
  path(ctx,[[-12,-12],[-9,-8],[-12,-4],[-15,-8]],'#f3d797');
  line(ctx,-4,-27,4,-27,'#b6d3ca',1.5);
 }else if(type==='archer'){
  path(ctx,[[-8,-20],[-7,-26],[0,-30],[6,-27],[8,-20],[4,-23],[-4,-23]],'#526e66','#263e3c');
  line(ctx,-8,-5,-12,-21,'#936a50',3);
  line(ctx,-12,-20,-13,-26,'#e2c794',1);
 }
 line(ctx,-3,-19,-1,-19,'#21333f',1);line(ctx,2,-19,4,-19,'#21333f',1);
 const weapon=arms[type]||'blade',swing=attacking?Math.sin(phase*2)*10:0;
 if(weapon==='blade'||weapon==='daggers'){
  line(ctx,11,-11,15+swing,-24,'#758f9e',3);
  path(ctx,[[14+swing,-24],[16+swing,-35],[19+swing,-24]],'#e1eaf2','#708ba1');
  if(weapon==='daggers')line(ctx,-11,-10,-14-swing,-19,'#e1eaf2',2);
 }else if(weapon==='bow'){
  ctx.strokeStyle='#d8b186';ctx.lineWidth=2;ctx.beginPath();ctx.arc(13,-14,11,-Math.PI*.52,Math.PI*.52);ctx.stroke();
  line(ctx,13,-25,13,-3,'#f4e7cc',.9);line(ctx,7,-14,21+swing,-14,'#e0d8bc',1.5);
 }else if(weapon==='shield'){
  path(ctx,[[-10,-16],[-17,-18],[-16,-3],[-10,2],[-6,-4]],'#bad1ce','#526675');
  line(ctx,9,-10,11+swing,-25,'#b4a78b',3);
 }else if(weapon==='staff'){
  line(ctx,11,-4,14+swing,-29,'#806657',3);
  oval(ctx,14+swing,-31,4,6,d.color);
  ctx.strokeStyle=d.color;ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(14+swing,-31,7+Math.sin(phase)*2,0,Math.PI*2);ctx.stroke();
 }else if(weapon==='hammer'||weapon==='cannon'){
  line(ctx,12,-8,17+swing,-26,'#786a5d',4);
  path(ctx,[[12+swing,-30],[23+swing,-30],[23+swing,-23],[12+swing,-23]],'#9ba6a7','#566a75');
 }else if(weapon==='lance'){
  line(ctx,11,-5,23+swing,-35,'#d4ad8a',2.8);
  path(ctx,[[23+swing,-35],[20+swing,-42],[27+swing,-37]],'#e9edf0');
 }
 if(heavy)path(ctx,[[-7,-13],[7,-13],[6,-6],[-6,-6]],'#37495b','#25313b');
 if(hero){ctx.strokeStyle='#f6e0ad';ctx.lineWidth=1;ctx.beginPath();ctx.arc(0,-19,10,Math.PI*1.1,Math.PI*1.9);ctx.stroke();}
 ctx.restore();
}
export function paintRoof(ctx,type,x,y,scale,phase,level=1){
 const d=BUILDINGS[type];if(!d)return;
 ctx.save();ctx.translate(x,y);ctx.scale(Math.max(.3,scale),Math.max(.3,scale));ctx.lineJoin='round';ctx.lineCap='round';
 const star=Math.sin(phase*.04+level)*1.5;ctx.globalAlpha=.95;
 if(type==='goldmine'){
  path(ctx,[[-17,5],[-14,-3],[-9,-4],[-4,-12],[7,-14],[15,-7],[18,5]],'#53636b','#35434c');
  path(ctx,[[-9,5],[-9,-5],[-4,-10],[5,-10],[10,-5],[10,5]],'#293a41','#b49360');
  line(ctx,-6,5,-9,10,'#b49b7c',1.5);line(ctx,5,5,8,10,'#b49b7c',1.5);
  const travel=1+Math.sin(phase*.05)*2;
  path(ctx,[[-7,travel],[-5,travel+5],[4,travel+5],[7,travel]],'#70848a','#243b42');
  path(ctx,[[-5,travel],[-2,travel-5],[1,travel-3],[4,travel-6],[6,travel]],'#f4cf76','#886342');
  oval(ctx,-4,travel+6,1.6,1.6,'#33444d');oval(ctx,4,travel+6,1.6,1.6,'#33444d');
 }else if(type==='shadowwell'){
  for(let i=-1;i<=1;i++){const h=12+(i+1)*3;
   path(ctx,[[i*10-4,5],[i*10,h*-1],[i*10+6,5]],'#c4a9ed','#334750');}
 }else if(['well','aethervault','shadowvault'].includes(type)){
  ctx.strokeStyle=type==='well'?'#b5e9ff':'#c9c0f2';ctx.lineWidth=2.2;
  ctx.beginPath();ctx.ellipse(0,0,11,5,0,0,7);ctx.stroke();oval(ctx,0,-4-star,5,5,type==='well'?'#91d5f4':'#c6a9db');
 }else if(['sentry','ballista','skyward','watchfire','prism','stormspire','wardstone','ember'].includes(type)){
  ctx.strokeStyle='#edf2df';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-8,0);ctx.lineTo(8,0);ctx.stroke();
  line(ctx,0,-2,0,-15,'#c9b7a4',4);
  oval(ctx,0,-16-star,4,4,['ember','watchfire'].includes(type)?'#ffac71':'#cce7ed');
 }else if(['camp','barracks','sanctuary','archive','spellworks','menagerie','squadforge','siegeworkshop'].includes(type)){
  path(ctx,[[-13,5],[0,-16],[13,5]],type==='camp'?'#a1c595':'#c8b58c','#536263');
  line(ctx,0,-16,0,-27,'#e1ce99',2);path(ctx,[[0,-27],[11,-22],[0,-18]],'#dcbf83');
 }else if(type==='guardian'){
  // Rotating original shield ring, responsive to the altar level.
  ctx.globalAlpha=.45+.30*Math.abs(Math.sin(phase*.08));
  ctx.strokeStyle='#b6d7fd';ctx.lineWidth=2.1;
  ctx.beginPath();ctx.ellipse(0,-8,13+Math.sin(phase*.06)*1.5,6,0,0,Math.PI*2);ctx.stroke();
  ctx.beginPath();ctx.moveTo(-7,-8);ctx.lineTo(0,-24-star);ctx.lineTo(7,-8);ctx.closePath();
  ctx.fillStyle='#d7cafa';ctx.fill();
  ctx.globalAlpha=1;
 }else if(type==='hearth'){
  line(ctx,0,-4,0,-23,'#dcbf83',3);oval(ctx,0,-27-star,5+star,5+star,'#ffe5a5');
 }else if(type==='wall'){
  path(ctx,[[-6,2],[-6,-5],[6,-5],[6,2]],'#aeb7b0','#6d8284');
 }
 ctx.restore();
}

// Fully scalable, animated original quadruped/winged-spirit sprite rigs.
// Movement/attack and companion glow are procedural: no borrowed game artwork.
export function paintPet(ctx,type,x,y,zoom,phase,attacking=false){
 const d=PETS[type];if(!d)return;
 const flying=!!d.flying,scale=Math.max(.53,zoom*.86);
 const bounce=Math.sin(phase*1.2)*1.4,flap=Math.sin(phase*2.3)*6,wiggle=Math.sin(phase*.9)*5;
 ctx.save();ctx.translate(x,y-4*scale-(flying?5+flap*.5:Math.abs(bounce)*.7)*scale);ctx.scale(scale,scale);
 ctx.lineJoin='round';ctx.lineCap='round';
 oval(ctx,0,17,13,4,'#0c252a76');
 if(flying){
  path(ctx,[[-3,-6],[-17,-20-flap],[-24,-8],[-11,4]],'#cadce5','#4b6170');
  path(ctx,[[3,-6],[17,-20-flap],[24,-8],[11,4]],'#ebdacc','#4b6170');
 }
 if(type==='emberfox'||type==='veilotter'||type==='goldraven'){
  ctx.strokeStyle=d.color;ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(8,5);ctx.quadraticCurveTo(22,4+wiggle,20,-14+wiggle);ctx.stroke();
  oval(ctx,20,-14+wiggle,4,4,'#fff0cd');
 }
 // Four articulated legs and a rounded body with darker underbelly.
 if(!flying)for(const side of [-1,1]){
  line(ctx,side*7,4,side*(7+wiggle*.13),11+Math.abs(bounce)*2,'#324f52',3.5);
  line(ctx,side*5+4,5,side*6+4,11-Math.abs(bounce)*2,'#39575a',3.5);
 }
 oval(ctx,0,0,type==='mossyak'?13:11,8,'#314c54');
 oval(ctx,0,-2,type==='mossyak'?12:10,7,d.color);
 oval(ctx,-4,-9,7,6,d.color);
 if(type==='mossyak'||type==='moonfawn'){
  path(ctx,[[-8,-13],[-11,-24],[-6,-19],[-3,-14]],'#efdfb4','#696f6a');
  path(ctx,[[1,-13],[5,-24],[7,-18],[5,-13]],'#efdfb4','#696f6a');
 }else if(type==='cloudowl'||type==='cloudjay'||type==='dawnphoenix'){
  path(ctx,[[-11,-11],[-13,-22],[-4,-17]],d.color,'#425b64');
  path(ctx,[[0,-16],[10,-22],[7,-11]],d.color,'#425b64');
 }else{
  path(ctx,[[-10,-12],[-12,-22],[-4,-16]],d.color,'#41575b');
  path(ctx,[[1,-16],[9,-22],[8,-11]],d.color,'#41575b');
 }
 oval(ctx,-6,-11,2.2,2.4,'#fff4d7');oval(ctx,-6,-11,1,1.2,'#23363c');
 oval(ctx,2,-11,2.2,2.4,'#fff4d7');oval(ctx,2,-11,1,1.2,'#23363c');
 oval(ctx,-2,-5,2,1.4,'#334e55');
 if(d.heal||d.stun||d.revive||d.stealth){
  ctx.strokeStyle=d.heal?'#c8f0b2':d.revive?'#f7d59f':'#d9d8ff';
  ctx.lineWidth=1.6;ctx.globalAlpha=.4+.25*Math.abs(Math.sin(phase));
  ctx.beginPath();ctx.ellipse(0,-6,16+Math.sin(phase)*2,11+Math.cos(phase)*1.5,0,0,Math.PI*2);ctx.stroke();
  ctx.globalAlpha=1;
 }
 if(attacking){
  ctx.strokeStyle='#fff4ce';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(9,-8);ctx.lineTo(16+Math.sin(phase)*4,-15);ctx.stroke();
 }
 ctx.restore();
}
