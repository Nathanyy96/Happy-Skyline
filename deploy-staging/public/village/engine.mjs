import {GAME_VERSION,MAP_SIZE,BUILDINGS,TROOPS,buildingLimit,buildCost,buildTime,unitStats} from './data.mjs';
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const copy=o=>JSON.parse(JSON.stringify(o));
export function createGame(){
 const now=Date.now();
 return {version:GAME_VERSION,created:now,lastTick:now,seq:8,core:1,resources:{gold:1100,aether:850,crystal:65},buildings:[
  {id:1,type:'hearth',x:10,y:10,level:1},
  {id:2,type:'goldmine',x:5,y:10,level:1},
  {id:3,type:'well',x:16,y:10,level:1},
  {id:4,type:'barracks',x:10,y:16,level:1},
  {id:5,type:'sentry',x:6,y:6,level:1},
  {id:6,type:'goldvault',x:5,y:15,level:1},
  {id:7,type:'aethervault',x:16,y:15,level:1}
 ],army:{warden:8,archer:6},research:{},researchJob:null,battle:null,battleHistory:[],wins:0,mission:0,log:['歡迎來到霧嶺。建設要塞，率領遠征隊探索群山。']};
}
export function normalize(raw){
 if(!raw||!Array.isArray(raw.buildings)||!raw.resources) return createGame();
 const s=copy(raw);
 s.version=GAME_VERSION;s.core=clamp(Number(s.core)||1,1,19);
 s.lastTick=Number(s.lastTick)||Date.now();s.seq=Math.max(Number(s.seq)||0,...s.buildings.map(b=>Number(b.id)||0));
 s.army=s.army||{};s.research=s.research||{};s.researchJob=s.researchJob||null;
 s.battle=null;s.battleHistory=s.battleHistory||[];s.log=s.log||[];
 s.resources.gold=Math.max(0,Number(s.resources.gold)||0);s.resources.aether=Math.max(0,Number(s.resources.aether)||0);
 s.resources.crystal=Math.max(0,Number(s.resources.crystal)||0);
 return s;
}
export function stats(s){
 const b=s.buildings;
 const calc=(type,base)=>base+b.filter(x=>x.type===type).reduce((v,x)=>v+(BUILDINGS[type].capacity||0)*(1+0.8*(x.level-1)),0);
 const goldCap=Math.round(calc('goldvault',1600)),aetherCap=Math.round(calc('aethervault',1600));
 const builders=2+Math.floor((s.core-1)/6),busy=b.filter(x=>x.finish&&x.finish>Date.now()).length;
 const armyCap=25+b.filter(x=>x.type==='camp').reduce((v,x)=>v+15+8*(x.level-1),0);
 const armyUsed=Object.entries(s.army).reduce((v,[k,n])=>v+(TROOPS[k]?.space||0)*n,0);
 return {goldCap,aetherCap,builders,busy,armyCap,armyUsed,rateGold:b.reduce((n,x)=>n+(x.type==='goldmine'&&!x.finish?(BUILDINGS.goldmine.rate*Math.pow(1.42,x.level-1)):0),0),rateAether:b.reduce((n,x)=>n+(x.type==='well'&&!x.finish?(BUILDINGS.well.rate*Math.pow(1.42,x.level-1)):0),0)};
}
export function log(s,text){s.log.unshift(text);s.log=s.log.slice(0,28);}
export function tick(s,now=Date.now()){
 const span=clamp((now-s.lastTick)/1000,0,86400);s.lastTick=now;
 for(const b of s.buildings)if(b.finish&&b.finish<=now){b.level++;delete b.finish;log(s,BUILDINGS[b.type].name+'升至 '+b.level+' 級');if(b.type==='hearth')s.core=b.level;}
 if(s.researchJob&&s.researchJob.finish<=now){const job=s.researchJob;s.research[job.type]=(s.research[job.type]||1)+1;log(s,TROOPS[job.type].name+'研究完成');s.researchJob=null;}
 const st=stats(s);
 s.resources.gold=clamp(s.resources.gold+span*st.rateGold,0,st.goldCap);
 s.resources.aether=clamp(s.resources.aether+span*st.rateAether,0,st.aetherCap);
 return s;
}
export function fits(s,type,x,y,ignoreId){
 const d=BUILDINGS[type];if(!d||!Number.isInteger(x)||!Number.isInteger(y))return false;
 if(x<0||y<0||x+d.size>MAP_SIZE||y+d.size>MAP_SIZE)return false;
 return !s.buildings.some(b=>b.id!==ignoreId&&x<b.x+BUILDINGS[b.type].size&&x+d.size>b.x&&y<b.y+BUILDINGS[b.type].size&&y+d.size>b.y);
}
export function build(s,type,x,y){
 tick(s);const d=BUILDINGS[type];if(!d)return '未知建築';
 if(s.core<d.unlock)return '主堡等級不足';
 if(s.buildings.filter(b=>b.type===type).length>=buildingLimit(type,s.core))return '已達此類建築數量上限';
 if(!fits(s,type,x,y))return '位置不合法，或與其他建築重疊';
 if(stats(s).busy>=stats(s).builders&&type!=='wall')return '所有工匠都在施工中';
 const cost=buildCost(type);if(s.resources.gold<cost)return '輝金不足';
 s.resources.gold-=cost;const obj={id:++s.seq,type,x,y,level:1};
 if(type!=='wall')obj.finish=Date.now()+buildTime(type,1)*1000;
 s.buildings.push(obj);log(s,'興建：'+d.name);
 return null;
}
export function move(s,id,x,y){
 const b=s.buildings.find(b=>b.id===id);if(!b)return '找不到建築';
 if(!fits(s,b.type,x,y,id))return '此處無法放置';b.x=x;b.y=y;return null;
}
export function upgrade(s,id){
 tick(s);const b=s.buildings.find(b=>b.id===id);if(!b)return '找不到建築';
 if(b.finish)return '建築施工中';
 if(b.type==='hearth'&&b.level>=19)return '主堡已達上限';
 if(b.type!=='hearth'&&b.level>=Math.min(19,s.core*2))return '請先升級主堡';
 if(stats(s).busy>=stats(s).builders&&b.type!=='wall')return '所有工匠都在施工中';
 const next=b.level+1,cost=buildCost(b.type,next);
 if(s.resources.gold<cost)return '輝金不足';
 s.resources.gold-=cost;
 if(b.type==='wall'){b.level=next;}else b.finish=Date.now()+buildTime(b.type,next)*1000;
 log(s,BUILDINGS[b.type].name+'開始升級 '+next+' 級');return null;
}
export function finishNow(s,id){
 const b=s.buildings.find(b=>b.id===id);if(!b||!b.finish)return '建築沒有正在施工';
 const gems=Math.max(1,Math.ceil((b.finish-Date.now())/1000/12));
 if(s.resources.crystal<gems)return '星晶不足';
 s.resources.crystal-=gems;b.finish=Date.now();tick(s);return null;
}
export function recruit(s,type,count=1){
 tick(s);const d=TROOPS[type];if(!d)return '未知兵種';
 if(s.core<d.unlock)return '主堡尚未解鎖此兵種';
 if(!s.buildings.some(b=>b.type==='barracks'&&!b.finish))return '需要已完成的遠征營舍';
 const st=stats(s),n=Math.floor(count);if(n<1||n>50)return '招募數量必須介於 1 與 50';
 if(st.armyUsed+n*d.space>st.armyCap)return '軍隊空間不足';
 if(s.resources.aether<n*d.cost)return '以太不足';
 s.resources.aether-=n*d.cost;s.army[type]=(s.army[type]||0)+n;return null;
}
export function researchTroop(s,type){
 tick(s);const d=TROOPS[type];if(!d)return '未知兵種';
 if(s.core<d.unlock)return '主堡等級不足';
 if(!s.buildings.some(b=>b.type==='archive'&&!b.finish))return '需要完成符文研習院';
 if(s.researchJob)return '研究院正在研究其他兵種';
 const level=s.research[type]||1;if(level>=s.core)return '此兵種研究等級已達目前上限';
 const cost=300*level*level;if(s.resources.aether<cost)return '以太不足';
 s.resources.aether-=cost;s.researchJob={type,finish:Date.now()+(30+level*20)*1000};return null;
}
const center=b=>({x:b.x+BUILDINGS[b.type].size/2,y:b.y+BUILDINGS[b.type].size/2});
function rng(seed){return ()=>{seed|=0;seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296;};}
export function enemyBase(tier,seed=1){
 const random=rng(seed),b=[],taken=[];
 const place=(type,x,y,level=1)=>{const obj={id:b.length+1,type,x,y,level,hp:Math.round(BUILDINGS[type].hp*(1+0.33*(level-1)))};if(!fits({buildings:b},type,x,y))return false;b.push(obj);return true;};
 place('hearth',10,10,Math.min(19,tier));
 const wallRing=tier>=2?5:0;
 if(wallRing)for(let i=6;i<=17;i++){for(const [x,y] of [[i,6],[i,17],[6,i],[17,i]])if(random()<0.87)place('wall',x,y,Math.max(1,tier-1));}
 const types=['goldmine','well','sentry','goldvault','aethervault','ballista','barracks','camp','ember','prism'];
 const n=clamp(8+tier*3,8,49);
 for(let k=0;k<n;k++){let type=types[Math.floor(random()*Math.min(types.length,3+Math.ceil(tier*0.9)))];if(BUILDINGS[type].unlock>tier){k--;continue;}
  for(let tries=0;tries<45;tries++){const x=3+Math.floor(random()*17),y=3+Math.floor(random()*17);if(place(type,x,y,Math.max(1,Math.min(tier,1+Math.floor(random()*tier)))))break;}
 }
 return b;
}
export function beginRaid(s){
 if(s.battle)return '戰鬥已經開始';
 tick(s);const troops=Object.values(s.army).reduce((a,b)=>a+b,0);if(!troops)return '先招募軍隊';
 const tier=Math.max(1,Math.min(19,s.core-1+Math.floor(s.wins/3)));
 const enemy=enemyBase(tier,Math.floor(s.wins*117+Date.now()/3600000));
 s.battle={tier,enemy,original:enemy.length,units:[],available:copy(s.army),time:0,maxTime:120,loot:{gold:Math.round(250+tier*240),aether:Math.round(240+tier*200)},shots:[],victory:false};return null;
}
export function deploy(s,type,x,y){
 const b=s.battle;if(!b)return '尚未開始戰鬥';
 if(!b.available[type]||!TROOPS[type])return '沒有可部署的單位';
 if(x<0||y<0||x>MAP_SIZE||y>MAP_SIZE)return '請選擇地圖範圍';
 const margin=Math.min(x,y,MAP_SIZE-x,MAP_SIZE-y);
 if(margin>3.5)return '只能從地圖外圍部署';
 const level=s.research[type]||1,d=unitStats(type,level);
 b.units.push({id:b.units.length+1,type,x,y,hp:d.hp,maxHp:d.hp,cd:0,mode:'walk'});
 b.available[type]--;s.army[type]--;if(!s.army[type])delete s.army[type];return null;
}
function blockedWall(enemy,from,to){
 const steps=Math.ceil(distance(from,to)*4);if(!steps)return null;
 for(let i=1;i<steps;i++){const t=i/steps,x=from.x+(to.x-from.x)*t,y=from.y+(to.y-from.y)*t;
 const found=enemy.find(b=>b.type==='wall'&&b.hp>0&&x>=b.x-0.2&&x<b.x+1.2&&y>=b.y-0.2&&y<b.y+1.2);
 if(found)return found;}
 return null;
}
function targetFor(b,u,d){
 const living=b.enemy.filter(q=>q.hp>0);if(!living.length)return null;
 if(d.heal){const friends=b.units.filter(v=>v.hp>0&&v.id!==u.id&&v.hp<v.maxHp);return friends.sort((a,c)=>(a.hp/a.maxHp-c.hp/c.maxHp))[0]||null;}
 let target;
 if(d.prefer==='wall')target=living.filter(q=>q.type==='wall').sort((a,c)=>distance(center(a),u)-distance(center(c),u))[0];
 if(!target&&d.prefer==='defense')target=living.filter(q=>BUILDINGS[q.type].defense).sort((a,c)=>distance(center(a),u)-distance(center(c),u))[0];
 if(!target)target=living.filter(q=>q.type!=='wall').sort((a,c)=>distance(center(a),u)-distance(center(c),u))[0];
 if(!target)target=living.sort((a,c)=>distance(center(a),u)-distance(center(c),u))[0];
 if(target&&!d.flying&&target.type!=='wall'){const wall=blockedWall(living,u,center(target));if(wall)target=wall;}
 return target;
}
export function tickRaid(s,dt=0.05){
 const b=s.battle;if(!b||b.finished)return null;
 dt=clamp(dt,0,0.25);b.time+=dt;b.shots=[];
 for(const u of b.units){if(u.hp<=0)continue;
  const d=unitStats(u.type,s.research[u.type]||1),target=targetFor(b,u,d);
  if(!target)continue;
  const pos=target.type?center(target):target;
  const dst=distance(u,pos);
  u.cd=Math.max(0,u.cd-dt);
  const attackRange=d.range+(target.type?BUILDINGS[target.type].size*0.3:0);
  if(dst>attackRange){const pace=Math.min(dst-attackRange,d.speed*dt);u.x+=(pos.x-u.x)/dst*pace;u.y+=(pos.y-u.y)/dst*pace;u.mode='walk';}
  else{u.mode='attack';if(u.cd<=0){
   if(d.heal){target.hp=Math.min(target.maxHp,target.hp+d.heal);}
   else{target.hp=Math.max(0,target.hp-d.damage);b.shots.push({a:{x:u.x,y:u.y},b:pos,color:d.color});}
   u.cd=d.delay;
  }}
 }
 for(const obj of b.enemy){const def=BUILDINGS[obj.type].defense;if(!def||obj.hp<=0)continue;obj.cd=Math.max(0,(obj.cd||0)-dt);
  const p=center(obj),u=b.units.filter(x=>x.hp>0&&distance(x,p)<=def.range).sort((a,c)=>distance(a,p)-distance(c,p))[0];
  if(u&&obj.cd<=0){const damage=Math.round(def.damage*Math.pow(1.25,obj.level-1));u.hp=Math.max(0,u.hp-damage);
   if(def.splash)for(const other of b.units)if(other!==u&&other.hp>0&&distance(other,u)<1.25)other.hp=Math.max(0,other.hp-Math.round(damage*0.5));
   obj.cd=def.speed;b.shots.push({a:p,b:{x:u.x,y:u.y},color:'#ffab81'});}
 }
 const left=b.enemy.filter(x=>x.hp>0).length,destruction=1-left/b.original;
 const available=Object.values(b.available).reduce((n,v)=>n+v,0);
 const alive=b.units.some(u=>u.hp>0);
 if(left===0||b.time>=b.maxTime||(!alive&&!available&&b.time>1)){return finishRaid(s);}
 return {percent:Math.round(destruction*100),time:b.time};
}
export function finishRaid(s,retreat=false){
 const b=s.battle;if(!b)return null;
 const destroyed=b.original-b.enemy.filter(x=>x.hp>0).length,percent=Math.round(destroyed/b.original*100);
 const coreDestroyed=!b.enemy.some(x=>x.type==='hearth'&&x.hp>0),stars=(percent>=50?1:0)+(coreDestroyed?1:0)+(percent===100?1:0);
 const earned={gold:Math.floor(b.loot.gold*percent/100),aether:Math.floor(b.loot.aether*percent/100)};
 const st=stats(s);s.resources.gold=Math.min(st.goldCap,s.resources.gold+earned.gold);s.resources.aether=Math.min(st.aetherCap,s.resources.aether+earned.aether);
 if(stars>0){s.wins++;s.resources.crystal+=stars*2;}
 const summary={percent,stars,earned,retreat,at:Date.now()};
 s.battleHistory.unshift(summary);s.battleHistory=s.battleHistory.slice(0,20);
 log(s,'遠征結束：'+stars+' 星，摧毀 '+percent+'%，獲得輝金 '+earned.gold);
 s.battle=null;s.lastRaid=summary;return summary;
}
export function activeArmy(s){return Object.entries(s.army).filter(([k,v])=>TROOPS[k]&&v>0).map(([k,v])=>({type:k,count:v}));}
