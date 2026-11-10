'use strict';
function pack(state){
  const people=state.sim?.people, vehicles=state.sim?.vehicles;
  if(!people&&!vehicles)return state;
  const pointIndex=new Map(),points=[],segIndex=new Map(),segments=[];
  const packRoute=route=>{
    if(!Array.isArray(route))return route;
    const out=new Array(route.length);
    for(let n=0;n<route.length;n++){
      const seg=route[n];if(!seg||typeof seg!=='object'||!Array.isArray(seg.points))return route;
      let pi=pointIndex.get(seg.points);
      if(pi===undefined){pi=points.length;pointIndex.set(seg.points,pi);points.push(seg.points);}
      const stamp=pi+'|'+JSON.stringify({...seg,points:undefined});
      let si=segIndex.get(stamp);
      if(si===undefined){si=segments.length;segIndex.set(stamp,si);segments.push(JSON.stringify({...seg,points:pi}));}
      out[n]=si;
    }
    return out;
  };
  const next={...state};
  if(people)next.sim={...(next.sim),people:people.map(p=>Array.isArray(p.route)?{...p,route:packRoute(p.route)}:p)};
  if(vehicles)next.sim={...(next.sim||state.sim),vehicles:vehicles.map(v=>Array.isArray(v.route)?{...v,route:packRoute(v.route)}:v)};
  if(!segments.length)return state;
  next.__routes={points,segments};
  return next;
}
function unpack(state){
  const table=state.__routes;
  if(!table||!Array.isArray(table.segments))return state;
  delete state.__routes;
  const points=table.points||[],protos=table.segments.map(text=>{
    const seg=JSON.parse(text),pi=seg.points;seg.points=points[pi];return seg;
  });
  const decode=route=>{
    if(!Array.isArray(route))return route;
    const out=new Array(route.length);
    for(let n=0;n<route.length;n++){const proto=protos[route[n]];out[n]=proto?{...proto}:route[n];}
    return out;
  };
  for(const p of state.sim?.people||[])if(Array.isArray(p.route)&&p.route.length&&typeof p.route[0]==='number')p.route=decode(p.route);
  for(const v of state.sim?.vehicles||[])if(Array.isArray(v.route)&&v.route.length&&typeof v.route[0]==='number')v.route=decode(v.route);
  return state;
}
module.exports={pack,unpack};
