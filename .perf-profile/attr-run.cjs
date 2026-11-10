
globalThis.__simAttr={};
const {scaleCity}=require('./fixture.cjs');
const city=scaleCity(".perf-profile/attr2",1000,0,true);
for(let i=0;i<600;i++)city.step(.05);
const before={...globalThis.__simAttr};
const started=process.hrtime.bigint();
for(let i=0;i<900;i++)city.step(.05);
const wallMs=Number(process.hrtime.bigint()-started)/1e6;
const out={};for(const [k,v] of Object.entries(globalThis.__simAttr))out[k]=+(v-(before[k]||0)).toFixed(0);
console.log(JSON.stringify({wallMs:+wallMs.toFixed(0),steps:900,attr:out,
  hash:require('crypto').createHash('sha256').update(city.serialize()).digest('hex').slice(0,12)}));
