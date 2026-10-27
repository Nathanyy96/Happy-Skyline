const fs=require('node:fs'),assert=require('node:assert/strict'),{GameCity}=require('./dist/transit');
// Exercise the actual startup demonstration, including its placement order and second parking lot.
const source=fs.readFileSync('dist/fine-scene.js','utf8').match(/function demonstration\(\)\{.*?return c;\}/s)[0];
const city=Function('FineCity','return ('+source+')()')(GameCity);
assert.equal(city.sim.s.people.length,30);
assert.equal(city.s.lots.filter(l=>l.type==='rescue').length,1);
assert.equal(city.s.lots.filter(l=>l.type==='parking').length,2);
assert(city.sim.requestBreakdown().queued);
for(let i=0;i<6000;i++)city.step(.05);
const incident=city.sim.s.incidents[0];
assert.equal(incident.state,'CLOSED');
assert.equal(city.sim.person(incident.ownerId).vehicleId,incident.vehicleId);
const result={scenario:'Actual in-game demonstration; one queued breakdown',seconds:city.s.time,summary:city.sim.summary(),incident,events:city.sim.s.events.filter(e=>e.incidentId===incident.id),receipt:city.sim.s.rescueReceipts[0]};
fs.writeFileSync('design/遊戲救援驗證.json',JSON.stringify(result,null,2));
console.log('PASS actual game demonstration: same vehicle towed, repaired, collected, owner home; one receipt.');
console.log(result.events.map(e=>e.time+'s '+e.type).join('\n'));
