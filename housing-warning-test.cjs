'use strict';
const assert=require('node:assert/strict');
require('./dist/city-policy');
const D=BayfrontDevelopment,M=BayfrontMunicipal;
let checks=0;
function test(name,fn){fn();checks++;console.log('PASS '+name);}
function home(){const c=M.createNew(11);c.s.development.nextArrival=1e9;const l=c.buildLot(c.planLot('res',34,64)).lot;assert(l);return {c,l};}
test('misaligned private vacant home has a warning',()=>{const {c,l}=home();l.privateDevelopment=true;l.y-=12;assert.equal(D.housingStatus(c.sim,l).kind,'problem');});
test('failed actual route check has a warning',()=>{const {c,l}=home();c.s.development.arrivalCheckNetwork=c.sim.networkStamp;c.s.development.arrivalChecks=[{lotId:l.id,ok:false,reason:'道路未連通'}];assert.deepEqual(D.housingStatus(c.sim,l),{kind:'problem',reason:'道路未連通'});});
test('waiting for a usable coach is a clock, not a broken-road warning',()=>{const {c,l}=home();c.s.development.arrivalCheckNetwork=c.sim.networkStamp;c.s.development.arrivalChecks=[{lotId:l.id,ok:true,waiting:true}];assert.equal(D.housingStatus(c.sim,l).kind,'waiting');});
test('repaired routes clear old network warnings',()=>{const {c,l}=home();c.s.development.arrivalCheckNetwork='old-network';c.s.development.arrivalChecks=[{lotId:l.id,ok:false,reason:'old'}];assert.equal(D.housingStatus(c.sim,l),null);});
test('occupied homes and construction do not show empty-house warnings',()=>{const {c,l}=home();l.automaticAccessIssue='道路未連通';c.sim.s.people.push({id:999,homeId:l.id,settled:true,state:'HOME'});assert.equal(D.housingStatus(c.sim,l),null);c.sim.s.people=[];l.construction={};assert.equal(D.housingStatus(c.sim,l),null);});
test('a resolved access issue removes its warning',()=>{const {c,l}=home();l.automaticAccessIssue='入口未連通';assert.equal(D.housingStatus(c.sim,l).kind,'problem');delete l.automaticAccessIssue;assert.equal(D.housingStatus(c.sim,l),null);});
console.log(checks+' housing warning checks passed');
