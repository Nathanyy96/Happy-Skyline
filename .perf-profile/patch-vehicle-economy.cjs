'use strict';
// node .perf-profile/patch-vehicle-economy.cjs <distDir>
const fs = require('fs');
const dir = process.argv[2] || 'dist';
const file = dir + '/development.js';
let text = fs.readFileSync(file, 'utf8');
const swap = (from, to) => {
  if (!text.includes(from)) throw new Error('marker not found: ' + from.slice(0, 90));
  text = text.replace(from, to);
};

swap(
  "Simulation.prototype.vehicleEconomy=function(dt){const d=ensure(this.city),factories=this.city.s.lots.filter(l=>l.type==='autofactory'&&!l.construction&&!l.municipalClosed),dealers=this.city.s.lots.filter(l=>l.type==='cardealer'&&!l.construction&&!l.municipalClosed&&(!root.BayfrontOperations||this.s.people.some(p=>p.jobId===l.id&&p.state==='WORKING')));",
  "Simulation.prototype.vehicleEconomy=function(dt){const d=ensure(this.city),workersByJob=new Map(),homesWithVehicle=new Set(),sellable=[],trucks=[];for(const p of this.s.people){if(p.state==='WORKING'&&p.jobId!=null){const list=workersByJob.get(p.jobId);if(list)list.push(p);else workersByJob.set(p.jobId,[p]);}if(p.vehicleId)homesWithVehicle.add(p.homeId);}const workersAt=id=>workersByJob.get(id)||[],factories=this.city.s.lots.filter(l=>l.type==='autofactory'&&!l.construction&&!l.municipalClosed),dealers=this.city.s.lots.filter(l=>l.type==='cardealer'&&!l.construction&&!l.municipalClosed&&(!root.BayfrontOperations||workersAt(l.id).length)),dealerIds=new Set(dealers.map(l=>l.id));for(const c of this.s.vehicles)if(c.state==='FOR_SALE'&&dealerIds.has(c.stockLotId)){if(c.vehicleType==='truck')trucks.push(c);else if(c.vehicleType==='sedan'||c.vehicleType==='suv'||c.vehicleType==='van')sellable.push(c);}"
);

swap(
  "const co=company(l,d),workers=this.s.people.filter(p=>p.jobId===l.id&&p.state==='WORKING'),spec=CATALOG[co.line];",
  "const co=company(l,d),workers=workersAt(l.id),spec=CATALOG[co.line];"
);

swap(
  "if(this.s.people.some(q=>q.homeId===p.homeId&&q.vehicleId))continue;const c=this.s.vehicles.find(c=>c.state==='FOR_SALE'&&dealers.some(l=>l.id===c.stockLotId)&&['sedan','suv','van'].includes(c.vehicleType)&&!c.reservedBy&&p.wallet.cash>=CATALOG[c.vehicleType].price);",
  "if(homesWithVehicle.has(p.homeId))continue;const c=sellable.find(c=>!c.reservedBy&&c.state==='FOR_SALE'&&p.wallet.cash>=CATALOG[c.vehicleType].price);"
);

swap(
  "const p=this.s.people.find(p=>p.jobId===l.id&&p.state==='WORKING'&&!p.purchaseVehicleId),c=this.s.vehicles.find(c=>c.state==='FOR_SALE'&&c.vehicleType==='truck'&&dealers.some(l=>l.id===c.stockLotId)&&!c.reservedBy);",
  "const p=workersAt(l.id).find(p=>p.state==='WORKING'&&!p.purchaseVehicleId),c=trucks.find(c=>!c.reservedBy&&c.state==='FOR_SALE');"
);

fs.writeFileSync(file, text);
console.log('vehicleEconomy indexed in ' + file);
