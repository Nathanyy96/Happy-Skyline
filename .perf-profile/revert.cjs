'use strict';
// Rebuilds .perf-profile/before from .perf-profile/after by undoing this round's edits.
const fs = require('fs');
const dir = '.perf-profile/before/';
const read = name => fs.readFileSync(dir + name, 'utf8');
const write = (name, text) => fs.writeFileSync(dir + name, text);
const matches = (text, pattern) => typeof pattern === 'string' ? text.includes(pattern) : pattern.test(text);
const edit = (name, pairs) => {
  let text = read(name);
  for (const [from, to] of pairs) {
    if (!matches(text, from)) throw new Error(name + ': pattern not found -> ' + String(from).slice(0, 100));
    text = text.replace(from, to);
  }
  write(name, text);
  console.log('reverted ' + name);
};

// routesFrom: swap the rewritten body back for the saved baseline text, then drop the edge caches.
let net = read('network.js');
const start = net.indexOf('routesFrom(from,targets,'), end = net.indexOf('routeUncached(from,to,');
if (start < 0 || end <= start) throw new Error('network.js: routesFrom markers');
const baseline = fs.readFileSync('design/routesfrom-baseline.txt', 'utf8').replace(/^\(\{/, '').replace(/\}\)$/, '');
net = net.slice(0, start) + baseline + net.slice(end);
net = net.replace(
  /const source=this\.nodes\.get\(from\),sink=this\.nodes\.get\(to\);source\.out\.push\(id\);\(source\.outEdges\|\|\(source\.outEdges=\[\]\)\)\.push\(e\);\(source\.outTargets\|\|\(source\.outTargets=\[\]\)\)\.push\(sink\.order\);return e;}/,
  'this.nodes.get(from).out.push(id);return e;}'
);
if (net.includes('outEdges') || net.includes('outTargets')) throw new Error('network.js: arrow caches still present');
write('network.js', net);
console.log('reverted network.js');

edit('traffic-control.js', [
  [/\r?\n\/\/ Cell coordinates are small integers, so a single number key replaces string concatenation\.\r?\nconst cellKey=\(x,y\)=>\(Math\.floor\(x\/16\)\+16384\)\*32768\+\(Math\.floor\(y\/16\)\+16384\);/, ''],
  ['const key=cellKey(c.x,c.y),old=this.members.get(c);', "const key=Math.floor(c.x/16)+','+Math.floor(c.y/16),old=this.members.get(c);"],
  ['const out=[];for(let x=loX;x<=hiX;x++)for(let y=loY;y<=hiY;y++){const members=this.cells.get((x+16384)*32768+(y+16384));if(!members)continue;for(const c of members)if(Math.abs(c.x-m.x)<=radius&&Math.abs(c.y-m.y)<=radius)out.push(c);}',
   "const out=[];for(let x=loX;x<=hiX;x++)for(let y=loY;y<=hiY;y++)for(const c of this.cells.get(x+','+y)||[])if(Math.abs(c.x-m.x)<=radius&&Math.abs(c.y-m.y)<=radius)out.push(c);"]
]);
if (read('traffic-control.js').includes('cellKey')) throw new Error('traffic-control.js: cellKey still present');

const operations = read('operations.js');
if (/Lane ids (?:encode|start with)/.test(operations)) {
  edit('operations.js', [
    [/\r?\n\/\/ Lane ids (?:encode|start with)[\s\S]*?return move\.call\(this,m,dt\*\(condition==null\?1:Math\.max\(\.45,condition\)\)\);\};/,
     "\nSimulation.prototype.move=function(m,dt){const e=m.route?.[m.index],id=m.role&&e?.id?.match(/^L(\\d+)-/)?.[1],condition=id?this.city.s.roads.find(r=>r.id===Number(id))?.condition:1;return move.call(this,m,dt*(condition==null?1:Math.max(.45,condition)));};"]
  ]);
  if (/laneRoad|edgeRoadIds|roadIdIndex/.test(read('operations.js'))) throw new Error('operations.js: road cache still present');
} else console.log('operations.js already at baseline');

edit('mobility.js', [
  ['if(m.role&&this.s.incidents.length){const control=this.s.incidents.find(', 'if(m.role){const control=this.s.incidents.find(']
]);

edit('simulation.js', [
  ['if(e.junction&&!Object.hasOwn(m.junctionClaims,e.junction)){const key=this.key(m),denied=forceTraffic?null:Traffic.admission(this,m,e);',
   'const key=this.key(m);if(e.junction&&!Object.hasOwn(m.junctionClaims,e.junction)){const denied=forceTraffic?null:Traffic.admission(this,m,e);'],
  ['const privateCross=m.role&&!e.private?Traffic.firstCandidate(this,m,4,', 'const privateCross=m.role?Traffic.firstCandidate(this,m,4,']
]);
console.log('before/ is rebuilt');
