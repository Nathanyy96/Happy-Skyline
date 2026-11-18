import {defenseModel} from './defense-models.mjs';

const staticFaces=new WeakMap();
const neutralFaces=new WeakMap();
const colors=new Map();
const magic=new Set(['ember','prism','wardstone','stormspire','guardian']);
const recoiling=new Set(['cannon','mortar','watchfire','ballista','skyward','sentry']);
const light=[.31,-.47,.83];

function shade(color,amount){
 const level=Math.round(amount*24);
 const key=color+':'+level;
 if(!colors.has(key)){
  const rgb=parseInt(color.slice(1),16);
  const channels=[rgb>>16,(rgb>>8)&255,rgb&255];
  colors.set(key,'rgb('+channels.map(n=>Math.min(255,Math.round(n*level/24))).join(',')+')');
 }
 return colors.get(key);
}
function project(x,y,z){
 return [(x-y)*18.5,(x+y)*10-z*25,x+y+z*.8];
}
function lightFace(vertices,indices){
 const a=vertices[indices[0]],b=vertices[indices[1]],c=vertices[indices[2]];
 const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2];
 const vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
 const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
 const length=Math.hypot(nx,ny,nz);
 return length?.68+.46*Math.max(0,(nx*light[0]+ny*light[1]+nz*light[2])/length):.75;
}
function projectParts(parts,yaw=0,kick=0,lift=0){
 const faces=[],cy=Math.cos(yaw),sy=Math.sin(yaw);
 for(const p of parts){
  const c=Math.cos(p.pitch),s=Math.sin(p.pitch),u=Math.cos(p.yaw),v=Math.sin(p.yaw);
  const vertices=p.mesh.vertices.map(([x,y,z])=>{
   const ax=x*c-z*s,az=x*s+z*c;
   const px=ax*u-y*v+p.x-kick,py=ax*v+y*u+p.y;
   return [px*cy-py*sy,px*sy+py*cy,az+p.z+lift];
  });
  const screen=vertices.map(p=>project(...p));
  for(const face of p.mesh.faces){
   const points=face.points.map(index=>screen[index]);
   const a=points[0],b=points[1],c=points[2];
   if((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])<=.001)continue;
   faces.push({points,color:shade(face.color,lightFace(vertices,face.points)),
    depth:points.reduce((n,p)=>n+p[2],0)/points.length});
  }
 }
 return faces;
}

export function defensePose(type,yaw,time,firedAt,idle){
 const elapsed=time-(firedAt??-Infinity);
 const kick=recoiling.has(type)&&elapsed>=0&&elapsed<.34?.25*Math.pow(1-elapsed/.34,2):0;
 if(magic.has(type))return {yaw:yaw+idle*.7,kick:0,lift:Math.sin(idle*3)*.09};
 return {yaw,kick,lift:0};
}

export function defenseFaces(type,level,pose){
 const model=defenseModel(type,level,pose.connection);
 if(!staticFaces.has(model))staticFaces.set(model,projectParts(model.base).sort((a,b)=>a.depth-b.depth));
 if(!model.rig.length)return staticFaces.get(model);
 const {yaw,kick,lift}=pose,neutral=yaw===-.45&&!kick&&!lift;
 if(neutral&&neutralFaces.has(model))return neutralFaces.get(model);
 const result=[...staticFaces.get(model),...projectParts(model.rig,yaw,kick,lift)].sort((a,b)=>a.depth-b.depth);
 if(neutral)neutralFaces.set(model,result);
 return result;
}

export function paintDefenseModel(ctx,type,level,x,y,zoom,pose){
 const faces=defenseFaces(type,level,pose);
 const radius=type==='wall'?14:type==='traps'?13:type==='mortar'||type==='wardstone'||type==='stormspire'?34:27;
 ctx.beginPath();ctx.ellipse(x+3*zoom,y+4*zoom,radius*zoom,radius*.47*zoom,0,0,Math.PI*2);
 ctx.fillStyle='#18292b60';ctx.fill();
 for(const {points,color} of faces){
  ctx.beginPath();ctx.moveTo(x+points[0][0]*zoom,y+points[0][1]*zoom);
  for(let i=1;i<points.length;i++)ctx.lineTo(x+points[i][0]*zoom,y+points[i][1]*zoom);
  ctx.closePath();ctx.fillStyle=color;ctx.fill();
 }
 return faces;
}

export function defenseContains(faces,x,y){
 return faces.some(({points})=>{
  for(let i=0;i<points.length;i++){
   const a=points[i],b=points[(i+1)%points.length];
   if((b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0])<0)return false;
  }
  return true;
 });
}
