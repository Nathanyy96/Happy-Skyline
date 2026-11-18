import {MAP_SIZE} from './data.mjs';

const cellCount=MAP_SIZE*MAP_SIZE;
const caches=new WeakMap();
const index=(x,y)=>y*MAP_SIZE+x;
const cellOf=value=>Math.max(0,Math.min(MAP_SIZE-1,Math.floor(value)));

export function blockedWall(walls,from,to){
 const steps=Math.ceil(Math.hypot(from.x-to.x,from.y-to.y)*5);
 for(let i=1;i<steps;i++){
  const t=i/steps,x=from.x+(to.x-from.x)*t,y=from.y+(to.y-from.y)*t;
  const wall=walls.get(Math.floor(x)+','+Math.floor(y));
  if(wall?.hp>0)return wall;
 }
 return null;
}

function fieldFor(walls,blocked,target,range,shootsOverWalls){
 const next=new Int16Array(cellCount).fill(-1),queue=new Int16Array(cellCount);
 let length=0;
 for(let y=cellOf(target.y-range);y<=cellOf(target.y+range);y++){
  for(let x=cellOf(target.x-range);x<=cellOf(target.x+range);x++){
   const i=index(x,y),spot={x:x+.5,y:y+.5};
   if(blocked[i]||Math.hypot(spot.x-target.x,spot.y-target.y)>Math.max(.75,range-.12))continue;
   if(!shootsOverWalls&&blockedWall(walls,spot,target))continue;
   next[i]=i;queue[length++]=i;
  }
 }
 function add(i,previous){
  if(!blocked[i]&&next[i]===-1){next[i]=previous;queue[length++]=i;}
 }
 for(let head=0;head<length;head++){
  const i=queue[head],x=i%MAP_SIZE,y=Math.floor(i/MAP_SIZE);
  if(x>0)add(i-1,i);
  if(x<MAP_SIZE-1)add(i+1,i);
  if(y>0)add(i-MAP_SIZE,i);
  if(y<MAP_SIZE-1)add(i+MAP_SIZE,i);
 }
 return next;
}

export function approachDefense(battle,walls,unit,target,range,shootsOverWalls){
 let cache=caches.get(battle);
 if(!cache||cache.wallCount!==walls.size){
  const blocked=new Uint8Array(cellCount);
  for(const wall of walls.values())blocked[index(wall.x,wall.y)]=1;
  cache={wallCount:walls.size,blocked,fields:new Map(),waypoints:new WeakMap()};
  caches.set(battle,cache);
 }
 const key=target.x+','+target.y+':'+range+':'+shootsOverWalls;
 const previous=cache.waypoints.get(unit);
 if(previous?.key===key&&Math.hypot(previous.spot.x-unit.x,previous.spot.y-unit.y)>.05)return previous.spot;
 if(!cache.fields.has(key))cache.fields.set(key,fieldFor(walls,cache.blocked,target,range,shootsOverWalls));
 const i=cache.fields.get(key)[index(cellOf(unit.x),cellOf(unit.y))];
 if(i<0)return null;
 const spot={x:i%MAP_SIZE+.5,y:Math.floor(i/MAP_SIZE)+.5};
 cache.waypoints.set(unit,{key,spot});
 return spot;
}
