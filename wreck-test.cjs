'use strict';const assert=require('node:assert/strict'),fs=require('fs');require('./dist/war.js');const D=BayfrontDefense,W=BayfrontWar;
let passed=0;function test(n,f){f();passed++;console.log('PASS '+n)}
function fixture(){return new BayfrontFine.FineCity(JSON.parse(fs.readFileSync('dist/examples/defense-city.json')))}
function tick(c,t){for(let i=0;i<t*20;i++)c.step(.05)}
test('destroyed vehicle with dead crew is hauled away instead of staying on the map',()=>{const c=fixture(),u=c.sim.s.defense.units[0],a=D.actor(c.sim,u);const funds=c.s.funds;D.applyCombatDamage(c.sim,u,9999);assert.equal(u.state,'DISABLED');assert(u.crewIds.length);tick(c,420);assert(!c.sim.s.defense.units.includes(u));assert(!c.sim.s.vehicles.some(v=>v.id===a.id));const cleared=c.sim.s.war.history.filter(h=>h.type==='WreckRecovered').at(-1);assert(cleared&&cleared.loot>0);console.log('   cleared:',JSON.stringify(cleared));});
test('a disabled unit with a living crew is not hauled before the crew leaves',()=>{const c=fixture(),u=c.sim.s.defense.units[0];const ids=u.crewIds.slice();const dead=ids[0];c.sim.person(dead).deceased=true;u.crewIds=[dead];D.applyCombatDamage(c.sim,u,9999);tick(c,20);assert(c.sim.s.defense.units.includes(u));assert.deepEqual(u.crewIds,[]);});
console.log(passed+' wreck recovery checks passed');
