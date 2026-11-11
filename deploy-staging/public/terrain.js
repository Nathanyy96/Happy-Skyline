/* Deterministic large terrain and purchasable land, independent of rendering. */
(function(root){'use strict';const F=root.BayfrontFine||(typeof require==='function'?require('./fine-engine.js'):null),Base=F.BaseFineCity||F.FineCity;
function coast(s,y){const seed=(s.terrain?.seed||1)%997;return s.n*(.73+.045*Math.sin(y/s.n*8+seed*.01)+.025*Math.sin(y/s.n*19));}
function bayDistance(s,x,y){const b=s.terrain?.startBay;if(!b)return Infinity;if(x<b.x)return (Math.hypot((x-b.x)/b.rx,(y-b.y)/b.ry)-1)*Math.min(b.rx,b.ry);const dx=x-b.x,center=b.y+dx*.12+Math.sin(dx/180)*12,width=b.ry+Math.min(30,dx*.025);return Math.abs(y-center)-width;}
const RIVER={west:-56,east:0,westRoad:-64};
function inRiver(s,x,y){return !!s.terrain?.regionalRiver&&x>RIVER.west&&x<RIVER.east&&y>=-160&&y<=s.n;}
function riverBerth(lot){return F.local(lot,lot.w/2,-12);}
function riverRoute(s,a,b){
 if(!a||!b||!inRiver(s,a.x,a.y)||!inRiver(s,b.x,b.y))return null;
 const center=(RIVER.west+RIVER.east)/2;
 return [a,{x:center,y:a.y},{x:center,y:b.y},b].map(p=>({x:p.x,y:p.y}));
}
function waterDistance(s,x,y){
 const river=inRiver(s,x,y)?-Math.min(x-RIVER.west,RIVER.east-x):Infinity;
 return Math.min(coast(s,y)-x,bayDistance(s,x,y),river);
}
function isWater(s,x,y){return waterDistance(s,x,y)<0;}
// Rolling ground, never a wall: the total relief stays below one metre so any legal
// footprint keeps a buildable grade. The old 34 m ridges made the whole eastern
// plateau unplaceable even after the land had been bought.
function height(s,x,y){if(!s.terrain)return 0;const shore=waterDistance(s,x,y);if(shore<0)return -.45;const q=(s.terrain.seed%1009)*.01,ramp=Math.max(0,Math.min(1,(Math.max(x,y)-285)/260)),bank=Math.max(0,Math.min(1,shore/70));const ridges=Math.pow(Math.sin(x*.011+q)*Math.cos(y*.0086-q),2)*.62+Math.pow(Math.sin((x+y)*.017+q),2)*.38;return .88*ramp*ramp*ridges*bank*bank*(3-2*bank);}
function owned(s,x,y){if(!s.land)return true;const size=s.land.tileSize,cols=Math.ceil(s.n/size);return s.land.owned.includes(Math.floor(y/size)*cols+Math.floor(x/size));}
const water=Base.prototype.water,valid=Base.prototype.validRect;Base.prototype.water=function(x,y){return this.s.terrain?isWater(this.s,x,y):water.call(this,x,y);};Base.prototype.validRect=function(r){if(!valid.call(this,r))return false;if(this.s.land)for(let y=r.y;y<r.y+r.h;y+=1)for(let x=r.x;x<r.x+r.w;x+=1)if(!owned(this.s,x,y))return false;return true;};Base.prototype.terrainHeight=function(x,y){return height(this.s,x,y);};
const planLot=Base.prototype.planLot;Base.prototype.planLot=function(...args){const p=planLot.apply(this,args);
 if(p.ok&&['riverport','navalbase'].includes(args[0])){
  const dock=riverBerth(p.lot);
  if(p.lot.rotation!==3||!inRiver(this.s,dock.x,dock.y)){
   return {...p,ok:false,reason:'河港需在西側河岸，旋轉至入口朝東，讓船席伸入河道'};
  }
 }if(p.ok&&this.s.terrain&&args[0]==='water'&&!nearWater(this.s,p.rect)){p.ok=false;p.reason='海水淡化廠需在距離海水 15 公尺內的岸邊基地';}// Coastal bases legitimately span water; the grade rule only judges the dry corners.
if(p.ok&&this.s.terrain){const r=p.rect,heights=[[r.x,r.y],[r.x+r.w,r.y],[r.x,r.y+r.h],[r.x+r.w,r.y+r.h],[r.x+r.w/2,r.y+r.h/2]].filter(([x,y])=>!isWater(this.s,x,y)).map(([x,y])=>height(this.s,x,y));if(heights.length>1&&Math.max(...heights)-Math.min(...heights)>1){p.ok=false;p.reason='基地坡度過大，請選較平坦的土地；整地工具尚未開放';}}return p;};
function installStarterWater(city){const t=city.s.terrain;if(!t||t.version>=2)return false;const candidates=[{x:145,y:165,rx:45,ry:35},{x:245,y:245,rx:45,ry:35},{x:300,y:150,rx:45,ry:35}];for(const bay of candidates){const proposed={...city.s,terrain:{...t,version:2,startBay:bay}},rects=[...city.s.lots.map(l=>F.bounds(l)),...city.s.roads.map(r=>city.roadRect(r)),...(city.s.development?.zones||[]).filter(z=>z.type!=='erase')];let conflict=false;for(const r of rects){for(let y=r.y;y<=r.y+r.h&&!conflict;y+=1)for(let x=r.x;x<=r.x+r.w;x+=1)if(bayDistance(proposed,x,y)<4){conflict=true;break;}if(conflict)break;}if(conflict)continue;for(const actor of [...(city.sim?.s.people||[]),...(city.sim?.s.vehicles||[])]){if(actor.state==='OUTSIDE')continue;if(bayDistance(proposed,actor.x,actor.y)<4||actor.route?.some(e=>e.points?.some(p=>bayDistance(proposed,p.x,p.y)<4))){conflict=true;break;}}if(conflict)continue;t.version=2;t.startBay=bay;city.revision++;return true;}t.waterUpgradeStatus='現有建設佔用起步海灣候選位置，保留原有地形';return false;}
function resources(city){const s=city.s,b=s.terrain?.startBay;if(!s.terrain)return [];const y=s.n*.5,x=Math.min(s.n-1,coast(s,y)+24),out=[{id:'ocean',name:'東側外海',kind:'sea',waterType:'海水',x,y,accessible:owned(s,x,y)}];if(b)out.unshift({id:'starter-bay',name:'起始海灣',kind:'sea',waterType:'海水',x:b.x,y:b.y,accessible:owned(s,b.x,b.y)});if(s.terrain.regionalRiver)out.unshift({id:'regional-river',name:'灣岸河道',kind:'river',waterType:'可通航河道',x:(RIVER.west+RIVER.east)/2,y:115,accessible:true});return out;}
function nearWater(s,r,max=10){for(let y=r.y-max;y<=r.y+r.h+max;y+=2)for(let x=r.x-max;x<=r.x+r.w+max;x+=2){const dx=Math.max(r.x-x,0,x-r.x-r.w),dy=Math.max(r.y-y,0,y-r.y-r.h);if(dx*dx+dy*dy<=max*max&&isWater(s,x,y))return true;}return false;}
function expand(city){if(city.s.n<1536&&!city.s.multiplayerMap){city.s.n=1536;city.s.terrain={seed:117,version:1};city.s.land={tileSize:192,owned:[0,1,8,9]};for(const l of city.s.lots){const b=F.bounds(l);for(const p of [[b.x,b.y],[b.x+b.w-.01,b.y+b.h-.01]]){const id=Math.floor(p[1]/192)*8+Math.floor(p[0]/192);if(!city.s.land.owned.includes(id))city.s.land.owned.push(id);}}city.rebuild();}if(installStarterWater(city))city.rebuild();return city;}
function blankState(seed,{regionalRiver=false}={}){return {version:3,n:1536,funds:100000,time:0,nextId:1,roads:[],lots:[],parkingRevenue:0,parkingVisits:0,terrain:{seed:seed??Math.floor(Math.random()*1000000),version:2,regionalRiver,startBay:{x:145,y:165,rx:45,ry:35}},land:{tileSize:192,owned:[0,1,8,9]}};}
F.LOTS.riverport=[22,14];
root.Bayfront.CAT.riverport={name:'河運貿易港',group:'transport',cost:3600,staff:[3,0,0],use:[2,1,1],upkeep:35,desc:'港務員到班後與西嶺市用貨船交換商品和餐點。可用貨運卡車把市內商品送到碼頭。'};
const City=root.BayfrontSimulation?.GameCity||F.FineCity;
City.prototype.landParcels=function(){const s=this.s;if(!s.land)return [];const cols=Math.ceil(s.n/s.land.tileSize),out=[];for(let y=0;y<cols;y++)for(let x=0;x<cols;x++){const id=y*cols+x,has=s.land.owned.includes(id),adjacent=[[x-1,y],[x+1,y],[x,y-1],[x,y+1]].some(([xx,yy])=>xx>=0&&yy>=0&&xx<cols&&yy<cols&&s.land.owned.includes(yy*cols+xx));out.push({id,x:x*s.land.tileSize,y:y*s.land.tileSize,size:s.land.tileSize,owned:has,available:!has&&adjacent,cost:2500+(x+y)*500});}return out;};
City.prototype.buyLand=function(id){const p=this.landParcels().find(p=>p.id===id);if(!p?.available)return {ok:false,reason:'只能取得相鄰土地'};if(this.s.funds<p.cost)return {ok:false,reason:'市庫不足'};this.s.funds-=p.cost;this.s.land.owned.push(p.id);if(this.s.development)this.s.development.externalCash+=p.cost;this.revision++;return {ok:true,cost:p.cost};};
root.BayfrontTerrain={RIVER,inRiver,riverBerth,riverRoute,coast,height,owned,expand,blankState,isWater,waterDistance,resources,nearWater,installStarterWater};if(typeof module!=='undefined')module.exports=root.BayfrontTerrain;
})(typeof globalThis!=='undefined'?globalThis:this);
