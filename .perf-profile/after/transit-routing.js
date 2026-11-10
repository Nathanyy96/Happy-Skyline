/* Automatic, directed and deterministic public-transport loops. */
(function(root){'use strict';
function arrange(sim,t,force=false){
 const n=sim.network,blocked=sim.blockedEdges(),stamp=t.stops.map(s=>[s.id,s.nodeId,s.edgeId,s.road.x,s.road.y,s.walk.x,s.walk.y].join(',')).join('|'),closed=[...blocked].sort().join('|'),old=sim.busRoutingCache;
 if(!force&&old?.network===n&&old.stamp===stamp&&old.closed===closed&&old.nodes===n.nodes.size&&old.edges===n.edges.size)return false;
 sim.busRoutingCache={network:n,stamp,closed,nodes:n.nodes.size,edges:n.edges.size};
 const valid=t.stops.filter(s=>n.nodes.get(s.nodeId)?.mode==='car'&&n.edges.get(s.edgeId)?.mode==='car'&&n.edges.get(s.edgeId).to===s.nodeId&&Math.hypot(n.nodes.get(s.nodeId).x-s.road.x,n.nodes.get(s.nodeId).y-s.road.y)<.01),remaining=new Set(valid.map(s=>s.id)),reverse=new Map();
 if(valid.length<2){for(const stop of t.stops){stop.lineId=null;stop.serviceStatus=valid.includes(stop)?'等待可往返的第二站':'站牌道路已中斷，等待道路恢復';}t.lines=[];t.valid=false;t.unservedStopIds=t.stops.map(s=>s.id);t.status=t.stops.length<2?'設置第二站後，系統自動安排循環線':'尚無可往返循環道路；其他站牌保留待接通';return true;}
 for(const e of n.edges.values())if(e.mode==='car'&&!e.originalId&&!blocked.has(e.id)){if(!reverse.has(e.to))reverse.set(e.to,[]);reverse.get(e.to).push(e.from);}
 const reach=(start,back)=>{const seen=new Set([start]),stack=[start];while(stack.length){const id=stack.pop();if(back){for(const from of reverse.get(id)||[])if(!seen.has(from)){seen.add(from);stack.push(from);}}else for(const eid of n.nodes.get(id)?.out||[]){const e=n.edges.get(eid);if(e?.mode==='car'&&!blocked.has(eid)&&!seen.has(e.to)){seen.add(e.to);stack.push(e.to);}}}return seen;};
 const groups=[];for(const seed of valid.slice().sort((a,b)=>a.id-b.id)){if(!remaining.has(seed.id))continue;const forward=reach(seed.nodeId,false),back=reach(seed.nodeId,true),group=valid.filter(s=>remaining.has(s.id)&&forward.has(s.nodeId)&&back.has(s.nodeId));for(const stop of group)remaining.delete(stop.id);if(group.length>=2)groups.push(group.sort((a,b)=>a.id-b.id));}
 for(const s of t.stops){s.lineId=null;s.serviceStatus=valid.includes(s)?'等待可往返的第二站；請確認單行方向與回程道路':'站牌道路已中斷，等待道路恢復';}
 const costs=new Map(),cost=(a,b)=>{if(a.nodeId===b.nodeId)return 0;const key=a.nodeId+'>'+b.nodeId;if(costs.has(key))return costs.get(key);const ids=n.route(a.nodeId,b.nodeId,'car',blocked),value=ids===null?Infinity:ids.reduce((sum,id)=>{const e=n.edges.get(id);return sum+e.length+(e.junction?1:0);},0);costs.set(key,value);return value;};
 t.lines=groups.map((group,index)=>{const order=group.slice(0,2);for(const stop of group.slice(2)){let best=Infinity,at=order.length;for(let i=0;i<order.length;i++){const a=order[i],b=order[(i+1)%order.length],extra=cost(a,stop)+cost(stop,b)-cost(a,b);if(extra<best){best=extra;at=i+1;}}order.splice(at,0,stop);}const line={id:'auto:'+group[0].id,name:'自動循環 '+(index+1),stopIds:order.map(s=>s.id),length:order.reduce((sum,s,i)=>sum+cost(s,order[(i+1)%order.length]),0)};for(const s of group){s.lineId=line.id;s.serviceStatus=line.name+' · 系統自動安排站序';}return line;});
 t.valid=t.lines.length>0;t.unservedStopIds=t.stops.filter(s=>!s.lineId).map(s=>s.id);t.status=t.valid?'系統自動安排 '+t.lines.length+' 條循環線'+(t.unservedStopIds.length?'；'+t.unservedStopIds.length+' 站等待可往返道路':'；所有站點已納入'):t.stops.length<2?'設置第二站後，系統自動安排循環線':'尚無可往返循環道路；其他站牌保留待接通';return true;
}
const lineForStop=(t,id)=>t.lines?.find(l=>l.stopIds.includes(id)),stopsForLine=(t,id)=>{const l=t.lines?.find(l=>l.id===id);return l?l.stopIds.map(id=>t.stops.find(s=>s.id===id)).filter(Boolean):[];};
root.BayfrontBusRouting={arrange,lineForStop,stopsForLine};if(typeof module!=='undefined')module.exports=root.BayfrontBusRouting;
})(typeof globalThis!=='undefined'?globalThis:this);
