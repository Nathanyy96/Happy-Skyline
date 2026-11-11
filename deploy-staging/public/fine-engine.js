/* Fine-grid construction core. One legacy unit = three fine cells. */
(function(root){
'use strict';
const base=root.Bayfront||(typeof require==='function'?require('./engine.js'):{});
const PROFILES={bridge:{name:'跨河大橋',width:10,lanes:4,sidewalk:1,cost:95,bridge:true},legacy:{name:'既有道路',width:3,lanes:1,sidewalk:.5,cost:17,legacy:true},oneway:{name:'單行道',width:4,lanes:1,sidewalk:1,cost:24,oneway:true},twoway:{name:'雙向兩車道',width:6,lanes:2,sidewalk:1,cost:38},fourlane:{name:'雙向四車道',width:10,lanes:4,sidewalk:1,cost:66},walk:{name:'獨立人行道',width:1,lanes:0,sidewalk:0,cost:6}};
const LOTS={res:[8,10],highres:[8,9],com:[5,6],food:[5,5],entertainment:[8,6],ind:[9,9],foodfactory:[9,8],heavy:[14,10],tech:[10,9],office:[8,9],hall:[18,14],school:[12,10],highschool:[14,12],university:[18,15],clinic:[7,8],hospital:[14,14],fire:[9,10],police:[9,9],bank:[8,8],power:[16,14],wind:[6,6],solar:[14,10],water:[14,10],sewage:[13,10],garbage:[14,12],recycle:[13,12],memorial:[12,10],maintenance:[10,9],park:[8,9],bigpark:[18,15]};
const key=(x,y,n=192)=>Math.floor(y)*n+Math.floor(x),point=(x,y)=>({x,y}),distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function local(b,x,y){switch(b.rotation||0){case 1:return point(b.x+b.h-y,b.y+x);case 2:return point(b.x+b.w-x,b.y+b.h-y);case 3:return point(b.x+y,b.y+b.w-x);default:return point(b.x+x,b.y+y);}}
function bounds(b){return {x:b.x,y:b.y,w:b.rotation%2?b.h:b.w,h:b.rotation%2?b.w:b.h};}
function overlap(a,b){return a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;}
function corridorOverlap(r,c){if(!c)return false;const margin=(c.width||1)/2,low={x:r.x-margin,y:r.y-margin},high={x:r.x+r.w+margin,y:r.y+r.h+margin};for(let i=0;i<=16;i++){const t=i/16,x=c.a.x+(c.b.x-c.a.x)*t,y=c.a.y+(c.b.y-c.a.y)*t;if(x>low.x&&x<high.x&&y>low.y&&y<high.y)return true;}return false;}
function parkingLayout(w,h,lot={}){if(lot.layoutVersion===2&&root.BayfrontSites)return root.BayfrontSites.parkingLayout(w,h,lot);const slots=[];for(let y=3;y+6<h-1;y+=8)for(let x=3;x+1<=w-2;x+=2)slots.push({x,y,aisle:y+4});return {slots,entry:point(1,h),exit:point(w-1,h)};}
function lineCovered(road,t,roads){const h=road.a.y===road.b.y,fixed=h?road.a.y:road.a.x;let lo=Math.min(h?road.a.x:road.a.y,h?road.b.x:road.b.y),hi=Math.max(h?road.a.x:road.a.y,h?road.b.x:road.b.y),changed=true;while(changed){changed=false;for(const r of roads){if((r.a.y===r.b.y)!==h||Math.abs((h?r.a.y:r.a.x)-fixed)>.001)continue;const a=Math.min(h?r.a.x:r.a.y,h?r.b.x:r.b.y),b=Math.max(h?r.a.x:r.a.y,h?r.b.x:r.b.y);if(a>hi+.001||b<lo-.001)continue;if(a<lo||b>hi){lo=Math.min(lo,a);hi=Math.max(hi,b);changed=true;}}}return t>=lo-.001&&t<=hi+.001;}
function roadPairIssue(a,b,rectA,rectB,roads=[a,b]){if(!overlap(rectA,rectB))return null;const ah=a.a.y===a.b.y,bh=b.a.y===b.b.y;if(ah===bh){const same=Math.abs((ah?a.a.y:a.a.x)-(bh?b.a.y:b.a.x))<.001,lo=Math.max(Math.min(ah?a.a.x:a.a.y,ah?a.b.x:a.b.y),Math.min(bh?b.a.x:b.a.y,bh?b.b.x:b.b.y)),hi=Math.min(Math.max(ah?a.a.x:a.a.y,ah?a.b.x:a.b.y),Math.max(bh?b.a.x:b.a.y,bh?b.b.x:b.b.y));return !same||hi-lo>.001?'道路重疊，可能產生重複車道':null;}const h=ah?a:b,v=ah?b:a;return lineCovered(h,v.a.x,roads)&&lineCovered(v,h.a.y,roads)?null:'路緣相碰但車道中心線未接通';}
// Routes dominate save payloads: every resident owns a full copy of the same sampled street geometry.
// Saves store one shared table of points and segments, then each route as segment indexes.
const ROUTE_TABLE='__routes';
function segmentStamp(segment,pointIndex){return (segment.id??'')+'\u0001'+pointIndex+'\u0001'+(segment.length??'')+'\u0001'+(segment.mode??'')+'\u0001'+(segment.kind??'')+'\u0001'+(segment.junction??'')+'\u0001'+(segment.private?'1':'0')+'\u0001'+(segment.from??'')+'\u0001'+(segment.to??'');}
function packRoutes(state){
 if(!state||!state.sim)return state;
 const people=state.sim.people,vehicles=state.sim.vehicles;
 if(!Array.isArray(people)&&!Array.isArray(vehicles))return state;
 const pointIndex=new Map(),pointKeys=new Map(),points=[],segmentIndex=new Map(),segments=[];
 const pointSlot=array=>{let index=pointIndex.get(array);if(index!==undefined)return index;const key=JSON.stringify(array);index=pointKeys.get(key);if(index===undefined){index=points.length;pointKeys.set(key,index);points.push(array);}pointIndex.set(array,index);return index;};
 const packRoute=route=>{
  if(!Array.isArray(route)||!route.length)return route;
  const out=new Array(route.length);
  for(let n=0;n<route.length;n++){const segment=route[n];if(!segment||typeof segment!=='object'||!Array.isArray(segment.points))return route;const point=pointSlot(segment.points),stamp=segmentStamp(segment,point);let index=segmentIndex.get(stamp);if(index===undefined){index=segments.length;segmentIndex.set(stamp,index);segments.push(JSON.stringify({...segment,points:point}));}out[n]=index;}
  return out;
 };
 const packList=list=>{if(!Array.isArray(list))return list;let packed=null;for(let i=0;i<list.length;i++){const item=list[i],route=item&&item.route;if(!Array.isArray(route)||!route.length)continue;const next=packRoute(route);if(next===route)continue;packed??=list.slice();packed[i]={...item,route:next};}return packed||list;};
 const nextPeople=packList(people),nextVehicles=packList(vehicles);
 if(nextPeople===people&&nextVehicles===vehicles)return state;
 return {...state,sim:{...state.sim,people:nextPeople,vehicles:nextVehicles},[ROUTE_TABLE]:{version:1,points,segments}};
}
function expandRoutes(state){
 if(!state||!state[ROUTE_TABLE])return state;
 const table=state[ROUTE_TABLE];delete state[ROUTE_TABLE];
 if(!Array.isArray(table.points)||!Array.isArray(table.segments))return state;
 const prototypes=new Array(table.segments.length);
 for(let i=0;i<table.segments.length;i++){try{const segment=JSON.parse(table.segments[i]);if(segment&&typeof segment==='object'){segment.points=table.points[segment.points]||[];prototypes[i]=segment;}}catch(e){}}
 const decode=route=>{const out=new Array(route.length);for(let n=0;n<route.length;n++){const prototype=prototypes[route[n]];out[n]=prototype?{...prototype}:route[n];}return out;};
 const visit=list=>{if(!Array.isArray(list))return;for(const item of list){const route=item&&item.route;if(Array.isArray(route)&&route.length&&typeof route[0]==='number')item.route=decode(route);}};
 if(state.sim){visit(state.sim.people);visit(state.sim.vehicles);}
 return state;
}
class FineCity{
 constructor(saved){this.s=saved?JSON.parse(JSON.stringify(saved)):{version:3,n:192,funds:100000,time:0,nextId:1,roads:[],lots:[],parkingRevenue:0,parkingVisits:0};if(this.s.version!==3||(!Number.isInteger(this.s.n)||this.s.n<192||this.s.n>1536)||!Array.isArray(this.s.roads)||!Array.isArray(this.s.lots))throw Error('細格存檔格式錯誤');expandRoutes(this.s);// `example` is a session flag for the built-in sample cities; a stored copy would silently disable autosave forever.
delete this.s.example;this.cars=[];this.nextCar=1;this.spawnClock=0;this.revision=0;this.rebuild();}
 static migrate(old){const c=new FineCity();c.s.funds=old.funds;c.s.source='bayfront-v2';c.s.legacyDay=old.day;const road=(x,y)=>old.tiles[y*64+x]?.road;for(let y=0;y<64;y++){let x=0;while(x<64){if(!road(x,y)){x++;continue;}let start=x;const type=road(x,y).type;while(x+1<64&&road(x+1,y)?.type===type)x++;c.s.roads.push({id:c.s.nextId++,profile:type==='path'?'walk':'legacy',a:point(start*3+1.5,y*3+1.5),b:point(x*3+1.5,y*3+1.5),legacyType:type});x++;}}
 // Join vertical legacy neighbors without changing their occupied footprint.
 for(let y=0;y<63;y++)for(let x=0;x<64;x++)if(road(x,y)&&road(x,y+1)&&road(x,y).type!=='path'&&road(x,y+1).type!=='path')c.s.roads.push({id:c.s.nextId++,profile:'legacy',a:point(x*3+1.5,y*3+1.5),b:point(x*3+1.5,(y+1)*3+1.5),legacyType:road(x,y).type});
 for(const b of old.buildings||[])c.s.lots.push({id:c.s.nextId++,type:b.type,x:b.x*3,y:b.y*3,w:b.w*3,h:b.h*3,rotation:0,legacy:true,residents:b.residents||0});c.rebuild();return c;}
 water(x,y){const xx=x/3,yy=y/3;return xx>47+Math.sin(yy*.12)*2+Math.sin(yy*.32);}
 validRect(r){if(r.x<0||r.y<0||r.x+r.w>this.s.n||r.y+r.h>this.s.n)return false;for(let y=Math.floor(r.y);y<r.y+r.h;y++)for(let x=Math.floor(r.x);x<r.x+r.w;x++)if(this.water(x+.5,y+.5))return false;return true;}
 roadRect(r){const p=PROFILES[r.profile],horizontal=r.a.y===r.b.y;return horizontal?{x:Math.min(r.a.x,r.b.x)-p.width/2,y:r.a.y-p.width/2,w:Math.abs(r.b.x-r.a.x)+p.width,h:p.width}:{x:r.a.x-p.width/2,y:Math.min(r.a.y,r.b.y)-p.width/2,w:p.width,h:Math.abs(r.b.y-r.a.y)+p.width};}
 planRoad(profile,a,b){const p=PROFILES[profile];if(!p)return {ok:false,reason:'未知道路'};if(!a||!b||![a.x,a.y,b.x,b.y].every(Number.isFinite))return {ok:false,reason:'道路端點座標無效'};const align=v=>p.width%2?Math.floor(v)+.5:Math.round(v);a=point(align(a.x),align(a.y));b=point(align(b.x),align(b.y));const horizontal=Math.abs(b.x-a.x)>=Math.abs(b.y-a.y);if(horizontal)b.y=a.y;else b.x=a.x;
 // Snap an endpoint touching an existing street to its true centerline, including half-unit footpaths.
 for(const endpoint of [a,b]){const matches=[];for(const road of this.s.roads){const rh=road.a.y===road.b.y;if(rh===horizontal)continue;const width=PROFILES[road.profile].width,min=Math.min(rh?road.a.x:road.a.y,rh?road.b.x:road.b.y),max=Math.max(rh?road.a.x:road.a.y,rh?road.b.x:road.b.y),fixed=horizontal?a.y:a.x,clamped=Math.max(min,Math.min(max,fixed)),along=horizontal?road.a.x:road.a.y,delta=Math.abs((horizontal?endpoint.x:endpoint.y)-along);if(Math.abs(fixed-clamped)<=.75&&delta<=(width+p.width)/2+.25)matches.push({along,fixed:clamped,delta});}matches.sort((x,y)=>x.delta-y.delta);if(matches[0]){const hit=matches[0];if(horizontal){endpoint.x=hit.along;a.y=b.y=hit.fixed;}else{endpoint.y=hit.along;a.x=b.x=hit.fixed;}}}
 for(const endpoint of [a,b]){const candidates=this.s.roads.filter(r=>(r.a.y===r.b.y)===horizontal&&Math.abs((horizontal?r.a.y:r.a.x)-(horizontal?a.y:a.x))<.001).flatMap(r=>[r.a,r.b].map(q=>({q,d:distance(q,endpoint),r}))).filter(c=>c.d<=Math.min(6,(p.width+PROFILES[c.r.profile].width)/2+.25)).sort((a,b)=>a.d-b.d);if(candidates[0]){endpoint.x=candidates[0].q.x;endpoint.y=candidates[0].q.y;}}
 if(p.bridge&&horizontal){const west=a.x<b.x?a:b;if(Math.abs(west.x+64)<=5)west.x=-64;}
 const r={profile,a,b},rect=this.roadRect(r),cost=Math.round((distance(a,b)+p.width)*p.cost);let reason='';if(distance(a,b)<1)reason='拖曳至少一小格以決定方向';else if(this.s.roads.some(q=>{if((q.a.y===q.b.y)!==horizontal)return false;const qr=this.roadRect(q);if(!overlap(rect,qr))return false;const sameAxis=Math.abs((horizontal?a.y:a.x)-(horizontal?q.a.y:q.a.x))<.001,lo=Math.max(Math.min(horizontal?a.x:a.y,horizontal?b.x:b.y),Math.min(horizontal?q.a.x:q.a.y,horizontal?q.b.x:q.b.y)),hi=Math.min(Math.max(horizontal?a.x:a.y,horizontal?b.x:b.y),Math.max(horizontal?q.a.x:q.a.y,horizontal?q.b.x:q.b.y));return !sameAxis||hi-lo>.001;}))reason='此處已有道路或重疊路段，請從既有道路端點延伸';else if(this.s.roads.some(q=>{const qr=this.roadRect(q);return rect.x>=qr.x&&rect.y>=qr.y&&rect.x+rect.w<=qr.x+qr.w&&rect.y+rect.h<=qr.y+qr.h;}))reason='此段完全位於既有道路或路口內，無需重複鋪設';else if(this.s.roads.some(q=>roadPairIssue(r,q,rect,this.roadRect(q),[...this.s.roads,r])==='路緣相碰但車道中心線未接通'))reason='只有路緣或末端重疊，車道尚未接通；請將道路端點對準既有道路中心線';else if(p.bridge){
  const river=root.BayfrontTerrain?.RIVER;
  const west=Math.min(a.x,b.x),east=Math.max(a.x,b.x);
  if(!this.s.terrain?.regionalRiver||!horizontal||west!==river.westRoad||east<5||east>40||a.y<10||a.y>270)
   reason='大橋須由西嶺市河岸道路跨到玩家側河岸（東西向）';
  else if(!this.validRect({x:0,y:rect.y,w:east+p.width/2,h:rect.h}))
   reason='東岸橋頭須落在已取得的乾燥土地';
 }else if(!this.validRect(rect))reason='整段道路需位於可建土地；跨越河道請使用跨河大橋';
 if(!reason&&this.s.lots.some(l=>overlap(rect,bounds(l))))reason='完整路寬與既有建築重疊';
 if(!reason&&cost>this.s.funds)reason='市庫不足';return {...r,rect,cost,ok:!reason,reason};}
 roadIssues(){const stamp=this.s.roads.map(r=>[r.id,r.profile,r.a.x,r.a.y,r.b.x,r.b.y].join(',')).join('|');if(this.roadIssueStamp===stamp)return this.roadIssueCache;const issues=[];for(let i=0;i<this.s.roads.length;i++)for(let j=i+1;j<this.s.roads.length;j++){const a=this.s.roads[i],b=this.s.roads[j],reason=roadPairIssue(a,b,this.roadRect(a),this.roadRect(b),this.s.roads);if(reason)issues.push({roadIds:[a.id,b.id],reason});}this.roadIssueStamp=stamp;this.roadIssueCache=issues;return issues;}
 buildRoad(plan){const p=this.planRoad(plan.profile,plan.a,plan.b);if(!p.ok)return p;const r={id:this.s.nextId++,profile:p.profile,a:p.a,b:p.b};this.s.roads.push(r);this.s.funds-=p.cost;this.rebuild();return {ok:true,road:r,cost:p.cost};}
 planLot(type,x,y,rotation=0,options={}){const plan=size=>{const lot={type,x:Math.floor(x),y:Math.floor(y),w:size[0],h:size[1],rotation};const rect=bounds(lot),cost=type==='parking'?Math.round(size[0]*size[1]*12):base.CAT[type].cost;let reason='';if(!this.validRect(rect))reason='佔地需位於可建土地';else if(this.s.lots.some(l=>overlap(rect,bounds(l))))reason='與既有建築重疊';else if(this.s.lots.some(l=>corridorOverlap(rect,l.accessCorridor)))reason='需保留鄰地出入口與人行通道';else if([...this.surface.values()].some(t=>t.x>=rect.x&&t.x<rect.x+rect.w&&t.y>=rect.y&&t.y<rect.y+rect.h))reason='佔地與道路或人行道重疊';else if(cost>this.s.funds&&!options.privateConstruction)reason='市庫不足';else if(base.CAT[type]?.unique&&this.s.lots.some(l=>l.type===type))reason='市政府僅能一棟';return {ok:!reason,reason,lot,rect,cost};};let size=type==='parking'?[Math.max(10,Math.min(30,Math.round(options.w||12))),Math.max(12,Math.min(28,Math.round(options.h||12)))]:LOTS[type];if(!size)return {ok:false,reason:'未知建築'};const p=plan(size);if(!p.ok&&type==='hall'&&size[0]>12&&(p.reason.includes('重疊')||p.reason.includes('通道')))return plan([12,10]);return p;}
 buildLot(plan){const p=this.planLot(plan.lot.type,plan.lot.x,plan.lot.y,plan.lot.rotation,{...plan.lot});if(!p.ok)return p;const l={...p.lot,id:this.s.nextId++,fee:5,revenue:0,visits:0,residents:0};this.s.lots.push(l);this.s.funds-=p.cost;this.rebuild();return {ok:true,lot:l};}
 remove(kind,id){const list=kind==='road'?this.s.roads:this.s.lots,index=list.findIndex(o=>o.id===id);if(index<0)return false;list.splice(index,1);this.rebuild();return true;}
 rebuild(){const stamp=this.s.n+':'+this.s.roads.map(r=>[r.id,r.profile,r.a.x,r.a.y,r.b.x,r.b.y].join(',')).join('|');if(this.surface&&this.surfaceStamp===stamp){this.revision++;return;}this.surfaceStamp=stamp;this.surface=new Map();this.nav=new Map();for(const r of this.s.roads){const p=PROFILES[r.profile],rect=this.roadRect(r),h=r.a.y===r.b.y,sign=Math.sign(h?r.b.x-r.a.x:r.b.y-r.a.y)||1;for(let y=Math.floor(rect.y);y<rect.y+rect.h;y++)for(let x=Math.floor(rect.x);x<rect.x+rect.w;x++){const offset=h?y+.5-r.a.y:x+.5-r.a.x,drive=p.lanes>0&&Math.abs(offset)<p.width/2-p.sidewalk,k=key(x,y,this.s.n);let t=this.surface.get(k);if(!t){t={x,y,drive:false,dirs:new Set(),roadIds:[],axes:new Set()};this.surface.set(k,t);}t.roadIds.push(r.id);if(drive){t.drive=true;t.axes.add(h?'h':'v');const direction=p.oneway?sign:(h?(offset>=0?1:-1):(offset<0?1:-1));t.dirs.add(h?(direction>0?'E':'W'):(direction>0?'S':'N'));}}}
 for(const [k,t]of this.surface)if(t.drive)this.nav.set(k,t);this.revision++;this.cars=this.cars.filter(c=>this.s.lots.some(l=>l.id===c.lotId)&&(c.roadKeys||[]).every(k=>this.nav.has(k)));for(const c of this.cars)c.revision=this.revision;}
 nearest(p,max=3){let result=null,best=max;for(const [k,t]of this.nav){const d=distance(p,point(t.x+.5,t.y+.5));if(d<best){best=d;result=k;}}return result;}
 navPoint(t){const ordinary=()=>point(t.x+.5,t.y+.5);if(t.axes.size!==1)return ordinary();const r=this.s.roads.find(r=>r.id===t.roadIds.find(id=>{const road=this.s.roads.find(q=>q.id===id);return PROFILES[road.profile].lanes>0;}));if(!r)return ordinary();const p=PROFILES[r.profile];if(p.legacy)return ordinary();const h=r.a.y===r.b.y,start=(h?r.a.y:r.a.x)-p.width/2+p.sidewalk,coord=h?t.y+.5:t.x+.5,center=start+Math.floor((coord-start)/2)*2+1;return h?point(t.x+.5,center):point(center,t.y+.5);}
 route(start,end){if(start===null||end===null||start===undefined||end===undefined||!this.nav.has(start)||!this.nav.has(end))return null;const q=[start],prev=new Map([[start,null]]);for(let i=0;i<q.length;i++){const k=q[i];if(k===end){const out=[];for(let p=k;p!==null;p=prev.get(p)){const t=this.nav.get(p);out.push(this.navPoint(t));}return out.reverse();}const t=this.nav.get(k);for(const [dx,dy,dir]of [[1,0,'E'],[-1,0,'W'],[0,1,'S'],[0,-1,'N']]){const nk=key(t.x+dx,t.y+dy,this.s.n),n=this.nav.get(nk);if(!n||prev.has(nk))continue;const junction=t.axes.size>1||n.axes.size>1;const sideStep=t.axes.has('h')&&dx===0&&n.axes.has('h')&&[...t.dirs].some(d=>n.dirs.has(d))||t.axes.has('v')&&dy===0&&n.axes.has('v')&&[...t.dirs].some(d=>n.dirs.has(d));if(!junction&&!t.dirs.has(dir)&&!sideStep)continue;prev.set(nk,k);q.push(nk);}}return null;}
 gates(l){return {entry:local(l,1,l.h+.1),exit:local(l,l.w-1,l.h+.1)};}
 parkingStatus(l){const gates=this.gates(l),entry=this.nearest(gates.entry,3),exit=this.nearest(gates.exit,3),occupied=this.cars.filter(c=>c.lotId===l.id&&!c.paid).length,capacity=parkingLayout(l.w,l.h,l).slots.length;const destinations=this.s.lots.filter(b=>b.id!==l.id&&b.type!=='parking'&&distance(local(l,l.w/2,l.h/2),local(b,b.w/2,b.h/2))<30);const connected=entry!==null&&exit!==null;return {entry,exit,capacity,occupied,demand:destinations.reduce((n,b)=>n+(b.type==='res'?1:3),0),status:!connected?'出入口未接路':!destinations.length?'等待附近建築需求':occupied>=capacity?'車位已滿':'營運中'};}
 spawn(){const lots=this.s.lots.filter(l=>l.type==='parking');for(const l of lots){const status=this.parkingStatus(l);if(status.status!=='營運中'||this.cars.length>=60)continue;const sources=this.s.lots.filter(b=>b.type!=='parking'&&distance(local(l,l.w/2,l.h/2),local(b,b.w/2,b.h/2))<50).map(b=>this.nearest(local(b,b.w/2,b.h+.5),16)).filter(n=>n!==null);let route=null,back=null;for(const source of sources){route=this.route(source,status.entry);back=this.route(status.exit,source);if(route&&back)break;route=null;}if(!route||!back)continue;if(this.cars.some(v=>v.phase!=='parked'&&distance(v,route[0])<3.1))continue;const slots=parkingLayout(l.w,l.h,l).slots,used=new Set(this.cars.filter(c=>c.lotId===l.id&&!c.paid).map(c=>c.slot));const slot=slots.findIndex((s,i)=>!used.has(i));if(slot<0)continue;
 // Price-sensitive demand: expensive parking receives fewer requests, zero fee remains valid.
 const interval=Math.max(2,8/Math.max(1,status.demand)+l.fee*.12);if(this.s.time-(l.lastSpawn||-100)<interval)continue;l.lastSpawn=this.s.time;const stall=slots[slot],g=this.gates(l);const inside=[g.entry,local(l,1,l.h-1),local(l,1,stall.aisle),local(l,stall.x,stall.aisle),local(l,stall.x,stall.y)];const out=[local(l,stall.x,stall.aisle),local(l,l.w-1,stall.aisle),local(l,l.w-1,l.h-1),g.exit,...back];this.cars.push({id:this.nextCar++,lotId:l.id,slot,phase:'arrive',path:route,index:0,x:route[0].x,y:route[0].y,inside,out,dwell:10+(this.nextCar%5)*3,fee:l.fee,entryOpen:0,exitOpen:0,parkedAt:0,paid:false,revision:this.revision,roadKeys:[...new Set([...route,...back].map(p=>key(p.x,p.y,this.s.n)))]});}}
 step(dt){dt=Math.min(1,Math.max(0,dt));this.s.time+=dt;this.spawnClock+=dt;if(this.spawnClock>=1){this.spawnClock=0;this.spawn();}for(const c of [...this.cars]){const l=this.s.lots.find(l=>l.id===c.lotId);if(!l||c.revision!==this.revision){this.cars.splice(this.cars.indexOf(c),1);continue;}if(c.phase==='entryGate'||c.phase==='exitGate'){c.wait-=dt;if(c.wait>0)continue;if(c.phase==='entryGate'){c.phase='enter';c.path=c.inside;c.index=0;}else{if(!c.paid){const fee=Math.ceil(Math.max(1,(this.s.time-c.parkedAt)/10))*c.fee;l.revenue+=fee;l.visits++;this.s.parkingRevenue+=fee;this.s.parkingVisits++;this.s.funds+=fee;c.paid=true;}c.phase='depart';c.path=c.out.slice(c.exitIndex);c.index=0;}}else if(c.phase==='parked'){c.wait-=dt;if(c.wait<=0){c.phase='leave';c.path=c.out.slice(0,c.out.length);c.index=0;c.exitIndex=c.out.findIndex(p=>distance(p,this.gates(l).exit)<.01)+1;}continue;}
 let move=dt*2.4;const leader=this.cars.find(v=>v.id!==c.id&&v.phase!=='parked'&&distance(v,c)<2.9&&c.path[c.index]&&Math.abs((v.x-c.x)*(c.path[c.index].y-c.y)-(v.y-c.y)*(c.path[c.index].x-c.x))/Math.max(.01,distance(c,c.path[c.index]))<.8&&((v.x-c.x)*(c.path[c.index].x-c.x)+(v.y-c.y)*(c.path[c.index].y-c.y))>.1);if(leader)move=0;while(move>0&&c.index<c.path.length){const p=c.path[c.index],d=distance(point(c.x,c.y),p);if(d<.01){c.index++;continue;}const amount=Math.min(d,move);c.heading=Math.atan2(p.x-c.x,p.y-c.y);c.x+=(p.x-c.x)*amount/d;c.y+=(p.y-c.y)*amount/d;move-=amount;if(amount===d)c.index++;
 if(c.phase==='leave'&&c.index===c.exitIndex){c.phase='exitGate';c.wait=1.3;break;}}
 if(c.index>=c.path.length){if(c.phase==='arrive'){c.phase='entryGate';c.wait=1.3;}else if(c.phase==='enter'){c.phase='parked';c.wait=c.dwell;c.parkedAt=this.s.time;}else if(c.phase==='depart')this.cars.splice(this.cars.indexOf(c),1);}}
 }
 serialize(){return JSON.stringify(this.s);}
 // Storage format: same state, but shared route geometry written once (typically 8x smaller).
 serializeCompact(){return JSON.stringify(packRoutes(this.s));}
}
// Browser storage fills up long before a city is finished: the canonical key competes with the old
// full-size mirrors, so a save that no longer fits silently stops autosaving. When the canonical
// key already holds a city, those mirrors are redundant and can be reclaimed before one retry.
const SUPERSEDED_SAVE_KEYS=['bayfront-fine-v3','bayfront-v2'],RECOVERY_SAVE_KEY='bayfront-city-recovery';
function storeCanonical(storage,text){
 const write=()=>{storage.setItem('bayfront-city',text);};
 const bytes=text.length;
 try{write();return {ok:true,freed:0,bytes};}catch(first){
  if(!storage.getItem('bayfront-city'))return {ok:false,error:first,freed:0,bytes};
  let freed=0;
  const drop=keys=>{for(const key of keys){let value=null;try{value=storage.getItem(key);}catch(e){continue;}if(value){storage.removeItem(key);freed+=value.length;}}return freed;};
  drop(SUPERSEDED_SAVE_KEYS);
  try{write();return {ok:true,freed,bytes};}catch(second){
   drop([RECOVERY_SAVE_KEY]);
   try{write();return {ok:true,freed,bytes};}catch(third){
    // Some browsers charge the replacement for the old value too, so a shrunken save can still be
    // refused. Drop the previous city, write, and put it back if that write fails as well.
    const previous=storage.getItem('bayfront-city');
    if(!previous)return {ok:false,error:third,freed,bytes};
    storage.removeItem('bayfront-city');
    try{write();return {ok:true,freed,bytes,replaced:previous.length};}
    catch(last){try{storage.setItem('bayfront-city',previous);}catch(e){}return {ok:false,error:last,freed,bytes};}
   }
  }
 }
}
function compactSave(text){try{return JSON.stringify(packRoutes(JSON.parse(text)));}catch(e){return text;}}
root.BayfrontFine={FineCity,PROFILES,LOTS,local,bounds,parkingLayout,overlap,packRoutes,expandRoutes,storeCanonical,compactSave};if(typeof module!=='undefined')module.exports=root.BayfrontFine;
})(typeof globalThis!=='undefined'?globalThis:this);

