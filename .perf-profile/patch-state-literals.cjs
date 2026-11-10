'use strict';
// node .perf-profile/patch-state-literals.cjs <distDir> [files...]
const fs = require('fs');
const dir = process.argv[2] || 'dist';
const files = process.argv.slice(3).length ? process.argv.slice(3) : ['simulation.js', 'mobility.js', 'operations.js', 'logistics.js', 'rural.js', 'civic.js', 'safety.js', 'transit.js', 'rescue.js', 'defense.js', 'municipal.js', 'development.js', 'traffic-control.js'];
const pattern = /\[((?:'[A-Z_]+')(?:,'[A-Z_]+')*)\]\.includes\(([A-Za-z_$][\w$]*)\.state\)/g;
for (const name of files) {
  const path = dir + '/' + name;
  const before = fs.readFileSync(path, 'utf8');
  let count = 0;
  const after = before.replace(pattern, (match, list, variable) => {
    count++;
    const states = list.split(',').map(value => value.trim());
    return '(' + states.map(state => variable + '.state===' + state).join('||') + ')';
  });
  if (after !== before) fs.writeFileSync(path, after);
  console.log(name + ': ' + count + ' state lists rewritten');
}
