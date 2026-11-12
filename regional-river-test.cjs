'use strict';
const assert = require('node:assert/strict');
require('./dist/war');
require('./dist/war-industry');
require('./dist/logistics');
require('./dist/game-mode');

const M = BayfrontMunicipal;
const D = BayfrontDefense;
const T = BayfrontTerrain;

function riverCity() {
  const city = M.createNew(11, {regionalRiver: true});
  city.setDefensePolicy('attacks', false);
  return city;
}

function tick(city, seconds) {
  for (let i = 0; i < seconds * 20; i++) city.step(.05);
}

function build(city, type, y) {
  const result = city.buildLot(city.planLot(type, 4, y, 3));
  assert(result.ok, result.reason);
  delete result.lot.construction;
  return result.lot;
}

function staff(city, lot, count) {
  const at = BayfrontFine.local(lot, lot.w - 1, lot.h - 2);
  for (let i = 0; i < count; i++) {
    city.sim.s.people.push({
      ...at, id: city.sim.s.nextPerson++, ageYears: 32, health: 100, education: 3,
      worker: true, settled: true, jobId: lot.id, state: 'WORKING', timer: 1e6,
      securityCertificates: {military: true}, route: [], index: 0, d: 0, wallet: {cash: 0}
    });
  }
  city.sim.peopleGroupClock = -1;
}

{
  const city = riverCity();
  const left = {x: -64, y: 105}, right = {x: 5, y: 105};
  assert.equal(T.RIVER.east - T.RIVER.west, 56);
  assert(city.water(-28, 105));
  assert(!city.planRoad('fourlane', left, right).ok);
  assert(!city.sim.connectionClear(left, right, []));
  const bridge = city.buildRoad(city.planRoad('bridge', left, right));
  assert(bridge.ok, bridge.reason);
  assert(city.sim.connectionClear(left, right, []));
  for (const mode of ['car', 'walk']) {
    const gate = BayfrontNeighbor.gates(city.sim)[0];
    const route = city.sim.plan(gate.entry, {x: 50, y: 82}, mode);
    assert(route?.some(e => e.points.some(p => T.inRiver(city.s, p.x, p.y))));
  }
  const restored = new BayfrontFine.FineCity(JSON.parse(city.serializeCompact()));
  assert.equal(restored.s.roads.filter(r => r.profile === 'bridge').length, 2);
  console.log('PASS ordinary roads cannot cross the river, bridges carry both traffic modes and survive reload');
}

{
  const city = riverCity();
  BayfrontMode.set(city, 'city');
  const port = build(city, 'riverport', 112);
  staff(city, port, 2);
  BayfrontOperations.op(port).stock.goods = 20;
  tick(city, 61);
  const ship = city.sim.s.vehicles.find(v => v.riverTrade);
  assert(ship);
  assert.equal(ship.tradeCargo.dir, 'export');
  assert.equal(city.sim.s.defense.neighbor.tradeSold || 0, 0);
  assert(ship.route.every(e => e.points.every(p => T.inRiver(city.s, p.x, p.y))));
  tick(city, 100);
  assert.equal(city.sim.s.defense.neighbor.tradeSold, 20);
  port.riverTradeDirection = 'import';
  city.sim.s.defense.neighbor.goods = 60;
  tick(city, 70);
  assert(city.sim.s.defense.neighbor.tradeBought >= 20);
  assert(BayfrontOperations.op(port).stock.goods >= 20);
  console.log('PASS staffed river port exports after return and imports after arrival');
}

{
  const city = riverCity();
  BayfrontMode.set(city, 'war');
  assert(city.buildRoad(city.planRoad('twoway', {x: 25, y: 80}, {x: 25, y: 245})).ok);
  const dock = build(city, 'navalbase', 170);
  staff(city, dock, 2);
  assert(city.setMilitaryFundingRate(25));
  M.entry(city, 24000, 'income', '營運測試收入');
  tick(city, 61);
  const period = city.financeStatus().last;
  assert(period.militaryAllocation > 4200);
  assert.equal(period.militaryAllocation, Math.floor(period.operatingNet * 25) / 100);
  tick(city, 30);
  const ship = D.ensure(city.sim).units.find(u => u.side === 'player' && u.kind === 'patrolBoat');
  assert(ship, 'fiscal funding should commission a staffed patrol boat automatically');
  assert.equal(D.ensure(city.sim).budget.balance, period.militaryAllocation - D.TYPES.patrolBoat.cost);
  assert.equal(ship.state, 'READY');
  assert(ship.crewIds.every(id => city.sim.person(id).defenseUnitId === ship.id));
  assert(!city.orderDefenseUnit(ship.id, {x: 15, y: 80}).ok);
  assert(city.orderDefenseUnit(ship.id, {x: -28, y: 40}).ok);
  tick(city, 45);
  assert.equal(D.actor(city.sim, ship).y, 40);
  const balance = D.ensure(city.sim).budget.balance;
  assert.equal(BayfrontCityPolicy.allocatePeriodFunds(city, -50), 0);
  BayfrontMode.set(city, 'city');
  assert.equal(BayfrontCityPolicy.allocatePeriodFunds(city, 24000), 0);
  assert.equal(D.ensure(city.sim).budget.balance, balance);
  console.log('PASS fiscal surplus automatically funds a staffed patrol boat that navigates the river and rejects land targets');
}

{
  const city = riverCity();
  BayfrontMode.set(city, 'war');
  const result = city.buildLot(city.planLot('airbase', 76, 30, 0));
  assert(result.ok, result.reason);
  delete result.lot.construction;
  const barracks = city.buildLot(city.planLot('barracks', 20, 86, 2));
  assert(barracks.ok, barracks.reason);
  delete barracks.lot.construction;
  staff(city, barracks.lot, 1);
  city.allocateMilitaryFunds(9000);
  tick(city, 80);
  const jet = D.ensure(city.sim).units.find(u => u.side === 'player' && u.kind === 'fighter');
  assert(jet && jet.flightQualified && jet.flightPracticeAt > 0);
  assert.equal(city.sim.person(jet.crewIds[0]).defenseUnitId, jet.id);
  assert(city.sim.s.events.some(e => e.type === 'FlightSchoolQualified' && e.unitId === jet.id));
  assert(city.sim.s.events.some(e => e.type === 'AirPatrolLaunched' && e.unitId === jet.id));
  console.log('PASS the first funded fighter boards a real pilot, qualifies at an airbase and starts patrol');
}

{
  const city = riverCity();
  BayfrontMode.set(city, 'war');
  assert(city.buildRoad(city.planRoad('twoway', {x: 25, y: 80}, {x: 25, y: 245})).ok);
  const dock = build(city, 'navalbase', 170);
  staff(city, dock, 10);
  city.allocateMilitaryFunds(20000);
  const launch = city.commissionDefenseUnit(dock.id, 'landingShip');
  assert(launch.ok, launch.reason);
  tick(city, 30);
  const at = {x: 23.5, y: 185};
  const free = city.sim.s.people.filter(p => p.jobId === dock.id && !p.defenseUnitId);
  const tank = D.newUnit(city.sim, 'abrams', 'player', at, free.slice(0, 3).map(p => p.id), dock.id);
  const infantry = D.newUnit(city.sim, 'infantry', 'player', {x: 22.5, y: 182}, [free[3].id], dock.id);
  assert.equal(city.loadTroops(launch.unit.id).ordered, 2);
  tick(city, 25);
  assert.equal(tank.state, 'TRANSPORTED');
  assert.equal(infantry.state, 'TRANSPORTED');
  city.sim.s.defense.neighbor.ceasefireUntil = 0;
  assert(city.landDefenseUnits(launch.unit.id, {x: -62, y: 150}).ok);
  tick(city, 50);
  for (const troop of [tank, infantry]) {
    assert.equal(troop.state, 'READY');
    assert.equal(D.actor(city.sim, troop).x, T.RIVER.west - 1);
    assert(city.orderDefenseUnit(troop.id, {x: -64, y: 160}).ok);
  }
  console.log('PASS landing ship embarks infantry and a tank, then unloads both on the connected west bank');
}

{
  const city = riverCity();
  BayfrontMode.set(city, 'war');
  const airportPlan = city.planLot('airbase', 76, 30, 0);
  assert(airportPlan.ok, airportPlan.reason);
  const airport = city.buildLot(airportPlan);
  assert(airport.ok, airport.reason);
  delete airport.lot.construction;
  const dock = build(city, 'navalbase', 170);
  staff(city, dock, 6);
  const crew = city.sim.s.people.filter(p => p.jobId === dock.id);
  const jet = D.newUnit(city.sim, 'rafale', 'player', {x: 95, y: 44}, [crew[0].id], dock.id);
  const sam = D.newUnit(city.sim, 'patriot', 'player', {x: 28, y: 80}, crew.slice(1, 4).map(p => p.id), dock.id);
  D.ensure(city.sim).nextFlightSchool = Infinity;
  tick(city, 2);
  assert.notEqual(jet.mission, 'air-patrol');
  jet.flightQualified = true;
  jet.mission = 'guard';
  jet.state = 'READY';
  tick(city, 6);
  assert.equal(jet.mission, 'air-patrol');
  assert(jet.airborne && jet.fuel < 100);
  const hostile = D.newUnit(city.sim, 'su35', 'neighbor', {x: 12, y: 80}, [crew[4].id]);
  hostile.flightQualified = true;
  hostile.airborne = true;
  tick(city, 1);
  assert(city.sim.s.defense.shots.some(shot => shot.kind === sam.kind && shot.targetId === hostile.id && shot.targetAir));
  city.setDefensePolicy('airPatrol', false);
  tick(city, 18);
  assert.equal(jet.airborne, false);
  const neighbor = BayfrontNeighbor.ensure(city.sim);
  const enemyBase = neighbor.buildings.find(l => l.type === 'barracks');
  assert(enemyBase);
  const defender = D.newUnit(city.sim, 'interceptor', 'neighbor', BayfrontSimulation.front(enemyBase), [crew[5].id]);
  defender.neighborBaseId = enemyBase.id;
  defender.flightQualified = true;
  tick(city, 3);
  assert(defender.airborne && defender.mission === 'air-patrol');
  console.log('PASS qualified fighters on both sides patrol, player fighters return when ordered, and a ground SAM engages an intruder');
}
{
  const cases = [
    ['arleighBurke', 'su35'],
    ['zumwalt', 'abrams'],
    ['ticonderoga', 'su35'],
    ['independence', 'patrolBoat']
  ];
  for (const [kind, targetKind] of cases) {
    const city = riverCity();
    BayfrontMode.set(city, 'war');
    assert(city.buildRoad(city.planRoad('twoway', {x: 25, y: 80}, {x: 25, y: 245})).ok);
    const dock = build(city, 'navalbase', 170);
    const spec = D.TYPES[kind];
    staff(city, dock, spec.crew + 4);
    assert(city.allocateMilitaryFunds(50000).ok);
    BayfrontCityPolicy.ensure(city.sim).automatic.nextCheck = Infinity;
    const commissioned = city.commissionDefenseUnit(dock.id, kind);
    assert(commissioned.ok, commissioned.reason);
    const ship = commissioned.unit;
    tick(city, 30);
    assert.equal(ship.state, 'READY');
    assert(city.sim.view({cars: 0, people: 0}).cars.some(car => car.id === ship.vehicleId));
    assert(city.orderDefenseUnit(ship.id, {x: -28, y: 45}).ok);
    tick(city, 50);
    const at = D.actor(city.sim, ship);
    assert.equal(at.y, 45);
    assert(T.inRiver(city.s, at.x, at.y));

    const reserve = city.sim.s.people.filter(p => p.jobId === dock.id && !p.defenseUnitId);
    const makeTarget = (targetType, point, offset = 0) => {
      const crew = reserve.slice(offset, offset + D.TYPES[targetType].crew);
      const target = D.newUnit(city.sim, targetType, 'neighbor', point, crew.map(p => p.id));
      target.ammo = 0;
      target.airborne = !!D.TYPES[targetType].air;
      return target;
    };
    if (spec.escort) makeTarget('patrolBoat', {x: -28, y: 52}, 1);
    const point = {x: targetKind === 'abrams' ? 12 : -28, y: 65};
    const target = makeTarget(targetKind, point);
    tick(city, 1);
    const shot = D.ensure(city.sim).shots.find(s => s.kind === kind);
    assert.equal(shot?.targetId, target.id, kind);
    assert.equal(ship.ammo, spec.ammo - 1);

    for (const hostile of D.ensure(city.sim).units.filter(u => u.side === 'neighbor')) {
      hostile.state = 'EXITED';
    }
    const balance = D.ensure(city.sim).budget.balance;
    assert(city.returnWarshipToDock(ship.id).ok);
    tick(city, 55);
    assert.equal(ship.ammo, spec.ammo);
    assert(D.ensure(city.sim).budget.balance < balance);
  }
  console.log('PASS all four US Navy inspired warships deploy, navigate under the bridge, engage their intended targets and reload at the dock');
}

{
  const city = riverCity();
  assert(city.buildRoad(city.planRoad('twoway', {x: 25, y: 80}, {x: 25, y: 245})).ok);
  const port = build(city, 'riverport', 112);
  const plant = city.buildLot(city.planLot('autofactory', 74, 86, 2)).lot;
  assert(plant);
  delete plant.construction;
  city.rebuild();
  port.company.cash = 15000;
  plant.company.cash = 10000;
  const operations = BayfrontOperations.op(plant);
  operations.inputs['parts:truck'] = 1;
  operations.utility = {power: 1, water: 1, sewage: 1};
  staff(city, plant, 1);
  staff(city, port, 1);
  city.sim.vehicleEconomy(40);
  city.sim.vehicleEconomy(1);
  const truck = city.sim.car(port.company.truckId);
  assert(truck);
  assert.equal(truck.origin, '本市製造');
  assert.equal(truck.ownerCompanyId, port.id);
  assert.equal(plant.company.activeLine, 'truck');
  console.log('PASS a staffed factory makes and sells a truck to a river port before any passenger cars are stocked');
}

{
  const city = riverCity();
  assert(city.buildRoad(city.planRoad('twoway', {x: 25, y: 80}, {x: 25, y: 245})).ok);
  const port = build(city, 'riverport', 112);
  city.rebuild();
  port.company.cash = 16000;
  assert(!city.importEmergencyTruck(port.id).ok);
  staff(city, port, 1);
  const ordered = city.importEmergencyTruck(port.id);
  assert(ordered.ok, ordered.reason);
  assert.equal(port.company.cash, 8200);
  assert(!city.importEmergencyTruck(port.id).ok);
  assert(!port.company.truckId);
  const restored = new BayfrontFine.FineCity(JSON.parse(city.serializeCompact()));
  const truck = restored.sim.car(ordered.vehicleId);
  for (let i = 0; i < 12000 && truck.state !== 'COMPANY_PARKED'; i++) {
    restored.step(.05);
  }
  assert.equal(truck.state, 'COMPANY_PARKED');
  assert.equal(restored.sim.lot(port.id).company.truckId, truck.id);
  assert.equal(truck.ownerCompanyId, port.id);
  assert.deepEqual({x: truck.x, y: truck.y}, BayfrontLogistics.dock(port));
  console.log('PASS an emergency truck is paid for once, resumes delivery on load, and becomes company stock only at the dock');
}

for (const destination of ['neighbor', 'international']) {
  const city = riverCity();
  BayfrontMode.set(city, 'war');
  const plant = city.buildLot(city.planLot('autofactory', 74, 86, 2)).lot;
  assert(plant);
  delete plant.construction;
  city.rebuild();
  const sim = city.sim, neighbor = BayfrontNeighbor.ensure(sim);
  neighbor.cash = destination === 'neighbor' ? 20000 : 0;
  const operations = BayfrontOperations.op(plant);
  operations.inputs['parts:sedan'] = 1;
  operations.utility = {power: 1, water: 1, sewage: 1};
  staff(city, plant, 1);
  plant.company.cash = 1000;
  const initialCash = plant.company.cash;
  sim.vehicleEconomy(22);
  const car = sim.s.vehicles.find(v => v.manufacturerId === plant.id);
  assert(car?.exportOrder);
  assert.equal(!!car.exportOrder.neighborLotId, destination === 'neighbor');
  assert.equal(plant.company.cash, initialCash);
  assert.equal(city.s.development.exported || 0, 0);
  const restored = new BayfrontFine.FineCity(JSON.parse(city.serializeCompact()));
  const shipment = restored.sim.car(car.id);
  for (let i = 0; i < 12000 && !shipment.exported; i++) restored.step(.05);
  assert(shipment.exported);
  assert.equal(restored.s.development.exported, 1);
  assert(restored.sim.lot(plant.id).company.cash > initialCash);
  assert.equal(BayfrontNeighbor.ensure(restored.sim).vehicleImports || 0, destination === 'neighbor' ? 1 : 0);
  console.log('PASS manufactured VIN physically reaches ' + destination + ' buyer before export funds clear, including after reload');
}

{
  const city = riverCity();
  BayfrontMode.set(city, 'war');
  const factory = city.buildLot(city.planLot('ind', 74, 86, 2)).lot;
  assert(factory);
  delete factory.construction;
  city.rebuild();
  const sim = city.sim, neighbor = BayfrontNeighbor.ensure(sim);
  neighbor.cash = 30000;
  neighbor.nextEconomy = 0;
  BayfrontOperations.op(factory).stock.goods = 20;
  BayfrontOperations.op(factory).inputs.raw = 100;
  const initialCash = factory.company.cash;
  tick(city, 1);
  const convoy = sim.s.vehicles.find(v => v.tradeConvoy && v.tradeLotId === factory.id);
  assert(convoy?.tradeDepotId && convoy.x < 0);
  assert.equal(factory.company.cash, initialCash);
  let cashBeforeTrade;
  for (let i = 0; i < 16000 && !neighbor.tradeSold; i++) { cashBeforeTrade = factory.company.cash; city.step(.05); }
  assert.equal(neighbor.tradeSold, 20);
  assert.equal(factory.company.cash, cashBeforeTrade + 220);
  for (let i = 0; i < 16000 && !neighbor.tradeBought; i++) { cashBeforeTrade = factory.company.cash; city.step(.05); }
  assert.equal(neighbor.tradeBought, 20);
  assert.equal(factory.company.cash, cashBeforeTrade - 220);
  assert.equal(BayfrontOperations.op(factory).stock.goods, 20);
  console.log('PASS wartime-mode neighbors drive across the border and settle both goods exports and imports in company cash');
}
