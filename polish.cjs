const fs=require('node:fs');let s=fs.readFileSync('dist/engine.js','utf8');
s=s.replace('const next=cost+3.6/d.speed/healthy*delay;',"const construction=r.repairUntil>this.state.day&&!this.state.policies.night?1.4:1;const next=cost+3.6/d.speed/healthy*delay*construction;");
s=s.replace('this.recalculate();this.traffic();this.dailyServices();this.production();for(const t of s.tiles)', 'this.recalculate();this.dailyServices();this.production();for(const t of s.tiles)');
s=s.replace("this.report.peakRoad=Math.max(0,...roads.map(t=>t.road.flow));}","this.report.peakRoad=Math.max(0,...roads.map(t=>t.road.flow));const merged=new Map();for(const r of this.routes){const key=r.kind+':'+r.path.join(',');if(merged.has(key))merged.get(key).amount+=r.amount;else merged.set(key,{...r});}this.routes=[...merged.values()];}");
fs.writeFileSync('dist/engine.js',s);
let g=fs.readFileSync('dist/game.js','utf8');g=g.replace("zoom=.88;setSpeed(0)","zoom=.52;pan.y=-38;setSpeed(0)");
g=g.replace("selected=+b.dataset.inspect;inspector();","selected=+b.dataset.inspect;focusBuilding(selected);inspector();");
const p=g.indexOf('function inspector()');g=g.slice(0,p)+`function focusBuilding(id){const b=city.state.buildings.find(q=>q.id===id);if(!b)return;zoom=1.3;pan={x:0,y:0};const o=origin();pan.x=innerWidth*.57-o.x-(b.x+b.w/2)*S*zoom;pan.y=(110+(innerHeight-210))/2-o.y-(b.y+b.h/2)*S*zoom;}
`+g.slice(p);
g=g.replace(".roadAccess({x:t.x,y:t.y,w:1,h:1}).length", ".roadAccess({x:t.x,y:t.y,w:1,h:1}).length");
fs.writeFileSync('dist/game.js',g);
