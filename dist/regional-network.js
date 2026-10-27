/* Free regional road: northern trunk, western AI branch and eastern player branch. */
(function(root){'use strict';
function install(sim,n){if(n.approachVersion===1)return;const city=sim.city,d=city.s.development;if(!d?.port)return;const original=city.s.roads.find(r=>r.id===d.port.roadId&&r.a.y===r.b.y)||city.s.roads.find(r=>r.external&&r.a.y===r.b.y);if(!original)return;
 const y=original.a.y,x=-10,top=Math.min(-120,y-160),join=Math.min(original.a.x,original.b.x),add=(profile,a,b,name)=>{const road={id:city.s.nextId++,profile,a,b,external:true,regional:true,regionalName:name};city.s.roads.push(road);return road;};
 n.approachVersion=1;n.regionalJunction={x,y};n.regionalTop=top;n.portal={entry:{x:-35,y:y-1},exit:{x:-35,y:y+1}};n.roads[0].b.x=-35;n.revision++;
 const north=add('fourlane',{x,y:top},{x,y},'北側聯外幹道');add(original.profile,{x,y},{x:join,y},'玩家城市支線');add('twoway',{x:-35,y},{x,y},'西嶺市支線');
 city.rebuild();if(city.sim!==sim)sim.updateWorld();const lanes=sim.network.lanes.filter(l=>l.road.id===north.id&&l.mode==='car'),point=(dir,outer=false)=>{const lane=lanes.filter(l=>l.dir===dir).sort((a,b)=>(outer?-1:1)*(Math.abs(a.offset)-Math.abs(b.offset)))[0];return lane&&[...lane.nodes.values()].map(id=>sim.network.nodes.get(id)).sort((a,b)=>a.y-b.y)[0];},entry=point(1),exit=point(-1),aiEntry=point(1,true);if(aiEntry)n.northEntry={x:aiEntry.x,y:aiEntry.y};if(entry&&exit){d.port={entry:{x:entry.x,y:entry.y},exit:{x:exit.x,y:exit.y},roadId:north.id,regional:true};d.connectionStatus='北側聯外幹道已連接：分岔向東至玩家城市、向西至西嶺市';}
}
root.BayfrontRegional={install};if(typeof module!=='undefined')module.exports=root.BayfrontRegional;
})(typeof globalThis!=='undefined'?globalThis:this);
