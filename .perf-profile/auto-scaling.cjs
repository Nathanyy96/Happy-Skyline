'use strict';
// One auto() pass with a real truck fleet: 40 carriers, 10 stocked sources, 225 lots.
const fs = require('fs');
const { execFileSync } = require('child_process');

function prepare(dir) {
  const { scaleCity } = require('./fixture.cjs');
  const city = scaleCity(dir, 1000, 0, true);
  const O = globalThis.BayfrontOperations;
  const offices = city.s.lots.filter(l => l.type === 'office');
  let nextVehicle = city.sim.s.nextVehicle;
  offices.slice(0, 40).forEach((l, i) => {
    const truck = {
      id: nextVehicle++, role: 'freight', vehicleType: 'truck', modelKey: 'delivery',
      ownerCompanyId: l.id, state: 'COMPANY_PARKED', personId: null, driver: null,
      x: l.x + 2, y: l.y + 2, heading: 0, velocity: 0, route: [], index: 0, d: 0
    };
    city.sim.s.vehicles.push(truck);
    l.company = { cash: 1e6, truckId: truck.id };
    const driver = city.sim.s.people[i * 3] || city.sim.s.people[0];
    driver.jobId = l.id;
    driver.state = 'WORKING';
    driver.timer = 60;
  });
  offices.slice(40, 50).forEach(l => { O.op(l).stock = { goods: 50 }; });
  city.sim.s.nextVehicle = nextVehicle;
  return city;
}

if (process.argv[2]) {
  const dir = process.argv[2];
  const city = prepare(dir);
  for (let i = 0; i < 200; i++) city.step(.05);
  const s = city.s.logistics, sample = [];
  for (let i = 0; i < 6; i++) {
    s.nextAuto = city.s.time - 1;
    const started = process.hrtime.bigint();
    city.step(.05);
    sample.push(Number(process.hrtime.bigint() - started) / 1e6);
    for (let k = 0; k < 100; k++) city.step(.05);
  }
  sample.sort((a, b) => a - b);
  console.log(JSON.stringify({ medianMs: +sample[3].toFixed(2), orders: city.s.logistics.orders.length }));
} else {
  const out = {};
  for (const [label, dir] of [['before', '.perf-profile/before'], ['after', '.perf-profile/after']]) {
    out[label] = JSON.parse(execFileSync(process.execPath, [__filename, dir], { encoding: 'utf8' }).trim().split('\n').at(-1));
  }
  out.ratio = +(out.before.medianMs / out.after.medianMs).toFixed(1);
  console.log(JSON.stringify(out, null, 2));
  fs.writeFileSync('design/auto-scaling.json', JSON.stringify(out, null, 2));
}
