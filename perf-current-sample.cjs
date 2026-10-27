const {scaleCity}=require('./scale-performance-fixture.cjs');const c=scaleCity(500,0,true);for(let i=0;i<1200;i++)c.step(.05);console.log('500 residents',c.sim.summary().population);
