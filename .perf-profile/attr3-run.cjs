
globalThis.__autoMs=0;globalThis.__orderScans=0;
const {scaleCity}=require('./fixture.cjs');
const city=scaleCity(".perf-profile/attr3",1000,0,true);
for(let i=0;i<600;i++)city.step(.05);
globalThis.__autoMs=0;globalThis.__orderScans=0;
const started=process.hrtime.bigint();
for(let i=0;i<900;i++)city.step(.05);
const wallMs=Number(process.hrtime.bigint()-started)/1e6;
console.log(JSON.stringify({wallMs:+wallMs.toFixed(0),autoMs:+globalThis.__autoMs.toFixed(0),orderScans:globalThis.__orderScans,lots:city.s.lots.length,orders:city.s.logistics.orders.length}));
