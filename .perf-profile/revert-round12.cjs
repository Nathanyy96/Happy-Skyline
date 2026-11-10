'use strict';
// Rebuilds .perf-profile/before (pre-round-12) from a copy of the current dist.
const fs = require('fs');
const dir = '.perf-profile/before/';
const edit = (name, pairs) => {
  let text = fs.readFileSync(dir + name, 'utf8');
  for (const [from, to] of pairs) {
    if (!text.includes(from)) throw new Error(name + ': marker not found');
    text = text.replace(from, to);
  }
  fs.writeFileSync(dir + name, text);
  console.log('reverted ' + name);
};
edit('population.js', [[
  "Simulation.prototype.step=function(dt){const now=this.city.s.time;for(const p of this.s.people){if(p.external)continue;if(p.birthTime==null)p.birthTime=now-(p.worker===false?12:26+p.id%16)*YEAR;const years=p.ageYears=Math.max(0,(now-p.birthTime)/YEAR);if(p.education==null)p.education=0;if(p.schoolCredits==null)p.schoolCredits={};if(p.wallet==null)p.wallet={cash:0};p.worker=!p.deceased&&!p.combatWound&&years>=18&&years<65;if(years<18&&p.state==='HOME')p.jobId=null;}const s=ensure(this.city);",
  "Simulation.prototype.step=function(dt){for(const p of this.s.people)initialize(this,p);const s=ensure(this.city);"
]]);
edit('simulation.js', [[
  "if(p.state==='IN_CAR'){const c=this.car(p.vehicleId);if(c){p.x=c.x;p.y=c.y;}}",
  "const c=this.car(p.vehicleId);if(p.state==='IN_CAR'&&c){p.x=c.x;p.y=c.y;}"
]]);
console.log('before/ is the pre-round-12 build');
