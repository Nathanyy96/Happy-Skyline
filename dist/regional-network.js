/* Free regional road: northern trunk, western AI branch and eastern player branch. */
(function(root){'use strict';
function installRiver(sim,n){
 if(n.regionalRiverReady)return;
 const city=sim.city,d=city.s.development,river=root.BayfrontTerrain.RIVER;
 const entrance=city.s.roads.find(r=>r.id===d?.port?.roadId);
 if(!entrance||entrance.a.y!==entrance.b.y)return;
 const y=entrance.a.y, east=Math.min(entrance.a.x,entrance.b.x), west=river.westRoad;
 const top=Math.max(-150,y-200);
 n.regionalRiverReady=true;
 n.approachVersion=2;
 n.roadVersion=3;
 n.bounds.w=river.west-n.bounds.x;
 n.roads=n.roads.filter(r=>Math.min(r.a.x,r.b.x)<west).map(r=>({
  ...r,a:{...r.a,x:Math.min(r.a.x,west)},b:{...r.b,x:Math.min(r.b.x,west)}
 }));
 n.roads.push({a:{x:west,y:10},b:{x:west,y:270},width:6});
 n.regionalJunction={x:east,y};
 n.regionalTop=top;
 n.riverDock={x:river.west+8,y:135};
 n.portal={entry:{x:west,y:y-1},exit:{x:west,y:y+1}};
 n.revision++;
 const trunk={id:city.s.nextId++,profile:'fourlane',a:{x:east,y:top},b:{x:east,y},external:true,regional:true,regionalName:'東岸聯外幹道'};
 const bridge={id:city.s.nextId++,profile:'bridge',a:{x:west,y},b:{x:east,y},external:true,regional:true,regionalName:'灣岸跨河大橋'};
 city.s.roads.push(trunk,bridge);
 city.rebuild();
 if(city.sim!==sim)sim.updateWorld();
 n.northEntry={x:east-3,y:top};
 d.port={entry:{x:east-1,y:top},exit:{x:east+1,y:top},roadId:trunk.id,regional:true};
 d.connectionStatus='東岸聯外幹道已接通；往西經跨河大橋抵達西嶺市';
}
function riverGates(city){
 const west=root.BayfrontTerrain.RIVER.westRoad;
 return city.s.roads.filter(r=>r.profile==='bridge').map(r=>({
  id:String(r.id),entry:{x:west,y:r.a.y+1},exit:{x:west,y:r.a.y-1}
 }));
}
function install(sim,n){if(n.approachVersion>=2)return;if(n.approachVersion===1){if(!n.portals){const y0=n.regionalJunction?.y;if(y0!=null){const city0=sim.city,add0=(profile,a,b,name)=>{const road={id:city0.s.nextId++,profile,a,b,external:true,regional:true,regionalName:name};city0.s.roads.push(road);return road;};n.portals=[{id:'north',entry:{x:-35,y:y0-71},exit:{x:-35,y:y0-69}},{id:'main',entry:{x:-35,y:y0-1},exit:{x:-35,y:y0+1}},{id:'south',entry:{x:-35,y:y0+99},exit:{x:-35,y:y0+101}}];add0('twoway',{x:-35,y:y0-70},{x:-10,y:y0-70},'北線戰備連接道');add0('fourlane',{x:-10,y:y0},{x:-10,y:y0+100},'南延主幹道');add0('twoway',{x:-35,y:y0+100},{x:-10,y:y0+100},'南線戰備連接道');city0.rebuild();if(city0.sim!==sim)sim.updateWorld();n.approachVersion=2;}}return;}const city=sim.city,d=city.s.development;if(!d?.port)return;const original=city.s.roads.find(r=>r.id===d.port.roadId&&r.a.y===r.b.y)||city.s.roads.find(r=>r.external&&r.a.y===r.b.y);if(!original)return;
 const y=original.a.y,x=-10,top=Math.min(-120,y-160),join=Math.min(original.a.x,original.b.x),add=(profile,a,b,name)=>{const road={id:city.s.nextId++,profile,a,b,external:true,regional:true,regionalName:name};city.s.roads.push(road);return road;};
 n.approachVersion=2;n.regionalJunction={x,y};n.regionalTop=top;n.portal={entry:{x:-35,y:y-1},exit:{x:-35,y:y+1}};n.portals=[{id:'north',entry:{x:-35,y:y-71},exit:{x:-35,y:y-69}},{id:'main',entry:{x:-35,y:y-1},exit:{x:-35,y:y+1}},{id:'south',entry:{x:-35,y:y+99},exit:{x:-35,y:y+101}}];add('twoway',{x:-35,y:y-70},{x:-10,y:y-70},'北線戰備連接道');add('fourlane',{x:-10,y},{x:-10,y:y+100},'南延主幹道');add('twoway',{x:-35,y:y+100},{x:-10,y:y+100},'南線戰備連接道');n.roads[0].b.x=-35;n.revision++;
 const north=add('fourlane',{x,y:top},{x,y},'北側聯外幹道');add(original.profile,{x,y},{x:join,y},'玩家城市支線');add('twoway',{x:-35,y},{x,y},'西嶺市支線');
 city.rebuild();if(city.sim!==sim)sim.updateWorld();const lanes=sim.network.lanes.filter(l=>l.road.id===north.id&&l.mode==='car'),point=(dir,outer=false)=>{const lane=lanes.filter(l=>l.dir===dir).sort((a,b)=>(outer?-1:1)*(Math.abs(a.offset)-Math.abs(b.offset)))[0];return lane&&[...lane.nodes.values()].map(id=>sim.network.nodes.get(id)).sort((a,b)=>a.y-b.y)[0];},entry=point(1),exit=point(-1),aiEntry=point(1,true);if(aiEntry)n.northEntry={x:aiEntry.x,y:aiEntry.y};if(entry&&exit){d.port={entry:{x:entry.x,y:entry.y},exit:{x:exit.x,y:exit.y},roadId:north.id,regional:true};d.connectionStatus='北側聯外幹道已連接：分岔向東至玩家城市、向西至西嶺市';}
}
root.BayfrontRegional={install(sim,n){if(sim.city.s.terrain?.regionalRiver)return installRiver(sim,n);return install(sim,n);},riverGates};if(typeof module!=='undefined')module.exports=root.BayfrontRegional;
})(typeof globalThis!=='undefined'?globalThis:this);
