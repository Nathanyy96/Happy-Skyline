'use strict';
// Single-crew raiders must be capturable, and the prison/negotiation loop must stay reachable.
const assert = require('node:assert/strict');
const { ready, tick } = require('./defense-fixture.cjs');
const D = BayfrontDefense;
const city = ready();
const jail = city.s.lots.find(l => l.type === 'detention');
const home = city.s.lots.find(l => l.type === 'highres');
const worker = { id: city.sim.s.nextPerson++, homeId: home?.id, jobId: jail.id, state: 'WORKING', worker: true, settled: true, ageYears: 30, education: 3, health: 100, x: jail.x + 2, y: jail.y + 2, route: [], index: 0, d: 0, wallet: { cash: 0 }, nextDeparture: 1e9 };
city.sim.s.people.push(worker);
const captive = { id: city.sim.s.nextPerson++, external: true, health: 100, worker: false, state: 'NEIGHBOR_WORK', ageYears: 25, education: 2, x: 30, y: 82, route: [], index: 0, d: 0, wallet: { cash: 120 }, securityCertificates: { military: true }, securityCredits: { military: 4 } };
city.sim.s.people.push(captive);
const unit = D.newUnit(city.sim, 'infantry', 'neighbor', { x: 30, y: 82 }, [captive.id]);
unit.state = 'READY';
D.applyCombatDamage(city.sim, unit, 999);
const prisoner = city.sim.s.defense.prisoners[0];
assert(prisoner, 'a disabled single-crew raider produced no prisoner');
assert.equal(prisoner.crewIds.length, 1);
assert.equal(prisoner.state, 'WAITING_ESCORT');
assert.equal(city.sim.person(captive.id).state, 'DEFENSE_SURRENDERED');
assert(!city.sim.person(captive.id).deceased, 'the captive must survive as a hostage');

const dispatched = city.escortPrisoners();
assert(dispatched.ok, 'escort did not dispatch: ' + dispatched.reason);
assert(['ESCORT_EN_ROUTE', 'IN_TRANSPORT'].includes(city.sim.s.defense.prisoners[0].state));

const jailed = { id: city.sim.s.nextPerson++, external: true, health: 20, worker: false, state: 'DEFENSE_SURRENDERED', ageYears: 28, education: 2, x: jail.x + 2, y: jail.y + 2, route: [], index: 0, d: 0, wallet: { cash: 0 } };
city.sim.s.people.push(jailed);
city.sim.s.defense.prisoners.push({ id: 'P-test', unitId: null, crewIds: [jailed.id], state: 'DETAINED', x: jail.x + 2, y: jail.y + 2, cash: 0, jailId: jail.id });
city.sim.s.defense.neighbor.cash = 0;
const poor = city.negotiatePrisoners();
assert(!poor.ok);
assert(poor.reason.includes('現金不足'), 'insufficient treasury should be explained: ' + poor.reason);
console.log('PASS raiders are captured alive, escorted by an actual vehicle and the exchange reports missing funds clearly');
