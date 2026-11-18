import {BUILDINGS,TROOPS,HEROES,PETS,SIEGES,SPELLS} from './data.mjs';
import {buildingAppearance,buildingUpgradeSprites} from './appearance.mjs';
import {hasDefenseModel} from './defense-models.mjs';

const sprites=new Map();
const types=[...Object.keys({...BUILDINGS,...TROOPS,...HEROES,...PETS,...SIEGES,...SPELLS}),'grass',...buildingUpgradeSprites]
 .filter(type=>!hasDefenseModel(type.replace(/-(reinforced|elite)$/, '')));
export const artReady=Promise.all(types.map(async type=>{
 const image=new Image();
 image.src=new URL('sprites/'+type+'.webp',import.meta.url);
 try{await image.decode();sprites.set(type,image);}
 catch(error){console.error('Mistvale sprite failed to load',type,error);}
}));

function sprite(ctx,type,x,y,maxWidth,maxHeight){
 const image=sprites.get(type);if(!image)return;
 const factor=Math.min(maxWidth/image.width,maxHeight/image.height);
 const w=image.width*factor,h=image.height*factor;
 ctx.drawImage(image,x-w/2,y-h,w,h);
}
export function paintVillageBuilding(ctx,type,x,y,zoom,level=1){
 const size=BUILDINGS[type].size;
 const height=type==='wall'?23:type==='traps'?20:type==='hearth'?99:84;
 const {body,stage,detail,position,low}=buildingAppearance(type,level);
 const width=size*33*zoom;
 const ground=y+size*6*zoom;
 const boost=stage===1?1:stage===2?1.08:1.17;
 const artHeight=height*boost*zoom;
 sprite(ctx,sprites.has(body)?body:type,x,ground,width,artHeight);
 if(!detail||!sprites.has(body))return;
 const side=position===1?-1:1;
 const dx=(position===2?.15:.33)*side*width;
 const dy=ground-(low?.25:position===2?.46:.16)*artHeight;
 const detailWidth=Math.min(width*.29,28*zoom);
 sprite(ctx,detail,x+dx,dy,detailWidth,artHeight*(low?.42:.31));
}
export function paintDefense(ctx,type,x,y,zoom,frame,level=1){
 paintVillageBuilding(ctx,type,x,y,zoom,level);
}
export function paintUnit(ctx,type,x,y,zoom,phase,attacking=false,flying){
 const key=type.startsWith('pet:')?type.slice(4):type;
 const d=TROOPS[key]||HEROES[key]||PETS[key]||SIEGES[key];
 if(!d)return;
 const airborne=flying??d.flying,large=Boolean(SIEGES[key]||HEROES[key]||key==='gryphon'||key==='comet');
 const size=(SIEGES[key]?52:large?46:PETS[key]?30:37)*zoom;
 const bob=airborne?Math.sin(phase)*3+6:Math.abs(Math.sin(phase))*1.8;
 const lunge=attacking?Math.max(0,Math.sin(phase*1.6))*3*zoom:0;
 sprite(ctx,key,x+lunge,y+6*zoom-bob*zoom,size,size*1.15);
}
export function paintPotion(ctx,type,x,y,zoom){
 sprite(ctx,type,x,y,28*zoom,40*zoom);
}
export function paintGrass(ctx,origin,zoom,mapSize){
 const image=sprites.get('grass');if(!image)return;
 const pattern=ctx.createPattern(image,'repeat');
 const step=12/image.width;
 pattern.setTransform(new DOMMatrix().scale(step));
 ctx.save();
 ctx.transform(18.5*zoom,10*zoom,-18.5*zoom,10*zoom,origin.x,origin.y);
 ctx.fillStyle=pattern;ctx.fillRect(0,0,mapSize,mapSize);
 ctx.restore();
}
const spellColors={meteor:'#ff9c6e',bloom:'#a9e2a0',haste:'#edbf7f',frost:'#a0dffa',quake:'#cdacdc'};
function path(ctx,pts,fill,stroke){ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.stroke();}}
function line(ctx,x,y,x2,y2,color,w=1){ctx.strokeStyle=color;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.stroke();}
export function paintSpellEffect(ctx,spell,project,zoom,time){
 const {type,x,y,radius,start,end}=spell,color=spellColors[type];
 const age=time-start,t=Math.min(1,age/(end-start)),p=project(x,y);
 ctx.save();ctx.translate(p.x,p.y);ctx.globalAlpha=(1-t)*.72;
 ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=Math.max(1.2,2.8*zoom);
 const rx=radius*26*zoom,ry=radius*14*zoom;
 ctx.beginPath();ctx.ellipse(0,0,rx,ry,0,0,Math.PI*2);ctx.stroke();
 for(let i=0;i<7;i++){
  const a=(i/7)*Math.PI*2+age*.9,dx=Math.cos(a)*rx*.8,dy=Math.sin(a)*ry*.8;
  if(type==='meteor')line(ctx,dx+7*zoom,dy-(18+age*12)*zoom,dx,dy,color,2.5*zoom);
  else if(type==='bloom'){
   line(ctx,dx-3*zoom,dy,dx+3*zoom,dy,color,2*zoom);line(ctx,dx,dy-3*zoom,dx,dy+3*zoom,color,2*zoom);
  }else if(type==='haste')line(ctx,dx-8*zoom,dy+2*zoom,dx+4*zoom,dy-2*zoom,color,2*zoom);
  else if(type==='frost')path(ctx,[[dx-3*zoom,dy],[dx,dy-10*zoom],[dx+3*zoom,dy]],color);
  else line(ctx,dx*.6,dy*.6,dx,dy,color,2.5*zoom);
 }
 ctx.restore();
}
