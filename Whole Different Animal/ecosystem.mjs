import { names, expanded, animalProfile } from './catalog.mjs';

// Daily population model. Counts represent cohorts and can contain fractions.
const original = [
  { name: '草原兔', color: '#f4c994', start: 220, capacity: 410, growth: .034, diet: ['grass'] },
  { name: '田鼠', color: '#d5abc6', start: 155, capacity: 350, growth: .039, diet: ['grass'] },
  { name: '白尾鹿', color: '#cbb090', start: 62, capacity: 110, growth: .015, diet: ['grass'] },
  { name: '蚱蜢', color: '#b3de76', start: 280, capacity: 540, growth: .039, diet: ['grass'] },
  { name: '蜜蜂', color: '#ffdc79', start: 190, capacity: 420, growth: .027, diet: ['grass'] },
  { name: '赤狐', color: '#fda16d', start: 29, capacity: 52, growth: .012, diet: [0, 1] },
  { name: '草原狼', color: '#b6bef7', start: 14, capacity: 27, growth: .008, diet: [2, 0] },
  { name: '紅隼', color: '#f4aa90', start: 17, capacity: 30, growth: .011, diet: [1, 3] },
  { name: '倉鴞', color: '#ead5f4', start: 18, capacity: 34, growth: .012, diet: [1, 0] },
  { name: '禿鷲', color: '#cab9b2', start: 8, capacity: 18, growth: .009, diet: ['carrion'] },
  { name: '烏鴉', color: '#94c2da', start: 31, capacity: 55, growth: .015, diet: [3, 'grass', 'carrion'] },
  { name: '瓢蟲', color: '#e2785f', start: 185, capacity: 400, growth: .034, diet: [12] },
  { name: '蚜蟲', color: '#c5df78', start: 500, capacity: 1000, growth: .057, diet: ['grass'] },
  { name: '蚯蚓', color: '#b7908b', start: 260, capacity: 650, growth: .033, diet: ['litter'] },
];

const originalIds='L01 L02 L05 L17 L19 L30 L31 A03 A04 A05 L26 X01 X02 X03'.split(' ');
const ids=[...originalIds,...Object.keys(names).filter(id=>id[0]!=='P' && !originalIds.includes(id)),...Object.keys(expanded)];
export const speciesIndex=new Map(ids.map((id,i)=>[id,i]));
const originalDemand=[.065,.045,.47,.011,.002,.14,.20,.065,.065,.085,.065,.002,.0012,.002];
const originalEnergy=[5,3,26,1.5,.25,7,16,3,3,5,4,.2,.12,.35];
export const species=ids.map((id,i)=>{
  if (i>=original.length) return animalProfile(id,speciesIndex);
  const profile=names[id] ? animalProfile(id,speciesIndex) : {
    id,type:['肉食','草食','食腐／分解'][i-11],homes:[0,1,2,3],body:'insect',pool:'grass',
  };
  return {...profile,...original[i],demand:originalDemand[i],energy:originalEnergy[i]};
});
const bat=speciesIndex.get('C01');
const plankton=speciesIndex.get('W24');

export const habitats = [
  { name: '河谷草甸', ground: '#779353', dark: '#45613d', capacity: 4200, water: 470, scale: 1, kind:'land' },
  { name: '北境高山', ground: '#577d52', dark: '#304b36', capacity: 3450, water: 380, scale: .82, kind:'land' },
  { name: '南方旱坡', ground: '#b59b62', dark: '#79613d', capacity: 2150, water: 280, scale: .71, kind:'land' },
  { name: '東岸濕地', ground: '#76988b', dark: '#436e62', capacity: 3050, water: 1800, scale: .88, kind:'wetland' },
  { name:'開放大洋', ground:'#346a91', dark:'#162f55', capacity:1200, water:5500, scale:1.02, kind:'sea' },
  { name:'地下洞穴', ground:'#635979', dark:'#28243e', capacity:830, water:450, scale:.61, kind:'cave' },
  { name:'東部群島', ground:'#3d8e80', dark:'#184650', capacity:3300, water:3350, scale:.97, kind:'island' },
  { name:'珊瑚礁海', ground:'#34a6ad', dark:'#135e75', capacity:720, water:4800, scale:1.10, kind:'reef' },
  { name:'深海海溝', ground:'#24476d', dark:'#091d39', capacity:430, water:5700, scale:.94, kind:'deep' },
  { name:'高山雪線', ground:'#a3b6ae', dark:'#536b74', capacity:3200, water:1400, scale:.86, kind:'alpine' },
  { name:'遠岸稀樹草原', ground:'#a1a356', dark:'#606842', capacity:5250, water:1100, scale:1.22, kind:'land' },
  { name:'赤道雨林', ground:'#426d43', dark:'#223f36', capacity:5150, water:1280, scale:1.14, kind:'land' },
  { name:'北方針葉湖區', ground:'#4b7966', dark:'#294849', capacity:4580, water:1580, scale:1.06, kind:'land' },
  { name:'冰原峽灣', ground:'#a2bbbf', dark:'#557483', capacity:3380, water:3700, scale:.92, kind:'alpine' },
  { name:'赤金沙漠', ground:'#be8c53', dark:'#876043', capacity:2450, water:580, scale:.82, kind:'land' },
  { name:'南境紅樹灣', ground:'#459381', dark:'#285962', capacity:3760, water:4100, scale:1.10, kind:'wetland' },
];
export const links = [[0,1],[0,2],[0,3],[1,3],[2,3],[3,4],[1,4],[0,5],[1,5],[2,5],[3,6],[4,6],[4,7],[4,8],[6,7],[7,8],[1,9],[4,9],[4,13],[4,15],[10,11],[10,12],[10,14],[10,15],[11,12],[11,15],[12,13],[14,15]];
const makeZone = (habitat,r) => ({
  grass: habitat.capacity*.73, aquatic:habitat.water*.67, carrion: 26, litter: r===5 ? 72 : 44, rain: 0,
  counts: species.map(animal => animal.homes.includes(r) ? animal.start*habitat.scale : 0),
  kills: {}, introductions: [], traits: {},
});
export const createWorld = () => ({day: 0, zones: habitats.map(makeZone), migrationLog: []});
const finite = value => Number.isFinite(value) && value >= 0;
export function loadWorld(state) {
  if (!state || !Number.isSafeInteger(state.day) || state.day<0) return null;
  const world = createWorld();
  world.day = state.day;
  if(Array.isArray(state.migrationLog)) world.migrationLog=state.migrationLog.slice(0,100).filter(e=>
    e && Number.isInteger(e.from) && Number.isInteger(e.to) && habitats[e.from] && habitats[e.to] &&
    Number.isInteger(e.index) && species[e.index] && finite(e.amount) && finite(e.day) && e.day<=world.day);
  const zones = Array.isArray(state.zones) ? state.zones : [state];
  if (![1,4,6,10,habitats.length].includes(zones.length)) return null;
  for (const [r,zone] of zones.entries()) {
    if (!zone || !finite(zone.grass) || zone.grass>habitats[r].capacity || !finite(zone.carrion) ||
        !finite(zone.rain) || zone.rain>1 || !Array.isArray(zone.counts) ||
        ![species.length,11,14,113,170].includes(zone.counts.length) || !zone.counts.every(finite)) return null;
    Object.assign(world.zones[r],{
      grass:zone.grass, carrion:zone.carrion, rain:zone.rain,
      aquatic:finite(zone.aquatic) && zone.aquatic<=habitats[r].water ? zone.aquatic : world.zones[r].aquatic,
      litter:finite(zone.litter) ? zone.litter : world.zones[r].litter,
      counts:[...zone.counts,...world.zones[r].counts.slice(zone.counts.length)],
      traits:Object.fromEntries(Object.entries(zone.traits || {}).filter(([key,t])=>
        /^\d+$/.test(key) && species[Number(key)] && Array.isArray(t) && t.length===3 &&
        Number.isFinite(t[0]) && Math.abs(t[0])<=12 && Number.isFinite(t[1]) && Math.abs(t[1])<=.32 &&
        Number.isSafeInteger(t[2]) && t[2]>=0)),
      introductions:Array.isArray(zone.introductions) ? zone.introductions.slice(-180).filter(cohort=>
        cohort && Number.isInteger(cohort.index) && species[cohort.index] && finite(cohort.reserve) &&
        Number.isSafeInteger(cohort.day) && cohort.day>=0 && cohort.day<=world.day &&
        cohort.day>world.day-acclimationDays) : [],
      kills:Object.fromEntries(Object.entries(zone.kills || {}).filter(([key,n])=>/^\d+:\d+$/.test(key) && finite(n) && n<1)),
    });
  }
  return world;
}
export const acclimationDays=60;

export function introduce(world,r,index,count) {
  const zone=world.zones[r];
  if(!zone || !species[index] || !Number.isInteger(count) || count<1 || count>500) return false;
  zone.counts[index]+=count;
  const cohort=zone.introductions.find(c=>c.index===index && c.day===world.day);
  if(cohort) cohort.reserve+=count;
  else zone.introductions.push({index,reserve:count,day:world.day});
  return true;
}

export function acclimating(world,r,index) {
  const cohorts=world.zones[r].introductions.filter(c=>c.index===index);
  if(!cohorts.length) return 0;
  return Math.max(0,Math.max(...cohorts.map(c=>c.day+acclimationDays-world.day)));
}
const season = day => Math.sin(day*Math.PI*2/365);
// Annual mean temperature, seasonal temperature swing, and baseline moisture.
const climates=[
  [15,13,.64],[6,15,.66],[24,9,.32],[24,5,.84],[18,5,.96],[12,1,.89],
  [26,4,.77],[26,3,.98],[5,1,1],[-3,13,.48],[24,7,.55],[27,4,.90],
  [8,17,.69],[0,12,.71],[29,12,.17],[25,5,.91],
];
const clamp=(value,lo,hi)=>Math.min(hi,Math.max(lo,value));
const seasonalRange={
  insect:[28,8,.20],shell:[68,7,.24],swimmer:[95,8,.22],
  reptile:[125,7,.22],bird:[160,11,.27],mammal:[275,10,.25],
};
const speciesClimate=species.map(a=>{
  const sources=a.homes.map(r=>climates[r]);
  const [cycle,tolerance,dryTolerance]=seasonalRange[a.body] || seasonalRange.mammal;
  const temp=sources.reduce((sum,c)=>sum+c[0],0)/sources.length;
  const moisture=sources.reduce((sum,c)=>sum+c[2],0)/sources.length;
  return {
    temp,moisture,cycle,
    tolerance:tolerance+Math.max(...sources.map(c=>Math.abs(c[0]-temp)))*.50,
    dryTolerance:dryTolerance+Math.max(...sources.map(c=>Math.abs(c[2]-moisture)))*.35,
  };
});
const zeroTraits=[0,0,0];
const hasHome=habitats.map((_,r)=>species.map(a=>a.homes.includes(r)));
export function climateAt(world,r) {
  const [temp,swing,moisture]=climates[r];
  const modeledSeason=season(world.day-45);
  return {
    temp:temp+swing*modeledSeason,
    moisture:clamp(moisture + (wetSeason(world,r)===null ? .04 : .15)*modeledSeason + world.zones[r].rain*.13,0,1),
  };
}
function fit(climate,r,index,traits) {
  const animal=speciesClimate[index];
  const thermal=Math.abs(climate.temp-animal.temp-traits[0])/(animal.tolerance+7);
  const water=Math.abs(climate.moisture-animal.moisture-traits[1])/(animal.dryTolerance+.22);
  const base=clamp(1-(thermal*.65+water*.35)*.64,.08,1);
  return hasHome[r][index] ? .90+base*.10 : base;
}
export function adaptationAt(world,r,index) {
  const traits=world.zones[r].traits[index] || zeroTraits;
  const climate=climateAt(world,r);
  return {climate, thermal:traits[0], moisture:traits[1], generations:traits[2],
    suitability:fit(climate,r,index,traits), native:hasHome[r][index]};
}
function evolve(zone,r,index,day,count,births,food) {
  const a=speciesClimate[index];
  if(day%a.cycle!==index%a.cycle || count<5 || births<count*.0008 || food<.40) return;
  const traits=zone.traits[index] || zeroTraits;
  const [temperature,,moisture]=climates[r];
  // Selection shifts each generation's mean toward the long-term habitat, not today's weather.
  const tempTarget=clamp(temperature-a.temp,-12,12);
  const moistureTarget=clamp(moisture-a.moisture,-.32,.32);
  const rate=.10+food*.10;
  zone.traits[index]=[
    clamp(traits[0]+(tempTarget-traits[0])*rate,-12,12),
    clamp(traits[1]+(moistureTarget-traits[1])*rate,-.32,.32),
    traits[2]+1,
  ];
}
const seasonalHabitat=new Set([10,11,14,15]);
export function wetSeason(world,r) {
  return seasonalHabitat.has(r) ? season(world.day-(r===14 ? 44 : 16))>=0 : null;
}
const grassSupply = (world,r) => {
  const zone=world.zones[r], capacity=habitats[r].capacity;
  const seasonalRain=seasonalHabitat.has(r) ? season(world.day-(r===14 ? 44 : 16))*.059 : season(world.day)*.045;
  return (.25+seasonalRain+zone.rain*.06) *
    Math.max(12,zone.grass)*(1-zone.grass/capacity);
};
export function environmentLoad(world,r,productivity,extraIndex=-1,extraCount=0) {
  const zone=world.zones[r];
  const used=zone.counts.reduce((sum,count,index)=>
    sum+(count+(extraIndex===index ? extraCount : 0))*species[index].demand,0);
  const habitat=habitats[r];
  const green=['sea','deep','reef','cave'].includes(habitat.kind) ? 0 : habitat.capacity*.038*(.4+.6*zone.grass/habitat.capacity);
  const replenishment={sea:.0075,reef:.0105,deep:.0058,wetland:.013};
  const water=habitat.water*(replenishment[habitat.kind] ?? .024)*(.36+.64*zone.aquatic/habitat.water);
  const detritus=habitat.kind==='cave' ? 7+zone.litter*.026 : 0;
  const support=(green+water+detritus)*(1+season(world.day)*.15+zone.rain*.16)*productivity;
  return Math.round(100*used/Math.max(1,support));
}

function settleZone(world,r,productivity,hunting,onHunt) {
  const zone = world.zones[r], habitat = habitats[r];
  const climate=climateAt(world,r);
  const available = [...zone.counts];
  const protectedCounts=new Float64Array(species.length);
  zone.introductions=zone.introductions.filter(c=>world.day-c.day<acclimationDays);
  for(const cohort of zone.introductions) {
    const elapsed=world.day-cohort.day;
    // Early shelter is strongest on arrival and fades into normal competition.
    protectedCounts[cohort.index]+=cohort.reserve*(1-elapsed/acclimationDays)**.6;
  }
  zone.grass = Math.min(habitat.capacity,zone.grass+grassSupply(world,r)*productivity);
  zone.aquatic=Math.min(habitat.water,zone.aquatic+
    Math.max(6,zone.aquatic)*.21*(1-zone.aquatic/habitat.water)*productivity);
  zone.rain *= .94;
  const caveNutrients = r===5 ? world.zones[0].counts[bat]*.014+world.zones[1].counts[bat]*.014 : 0;
  zone.litter=Math.min(155,zone.litter+2.5+zone.grass/habitat.capacity+caveNutrients);
  if (r===4 || r===8) {
    const surfaceDetritus=(world.zones[4].counts[plankton]+world.zones[7].counts[plankton])*.008;
    zone.carrion+=1.8+surfaceDetritus;
  }
  const intake = species.map((animal,index)=>{
    const need=zone.counts[index]*animal.demand;
    if (!need) return 0;
    let eaten=0;
    for (const food of animal.diet) {
      const remaining=Math.max(0,need-eaten);
      if (typeof food==='string') {
        const portion=Math.min(remaining,zone[food]*(food==='grass' ? .08 : .55));
        zone[food]-=portion;
        eaten+=portion;
        if (food==='litter') zone.grass=Math.min(habitat.capacity,zone.grass+portion*.37);
        continue;
      }
      const prey=Math.max(0,available[food]-protectedCounts[food]);
      const encounter=prey/(prey+species[food].capacity*.19);
      const concealment=species[food].body==='insect' ? encounter**1.30 : encounter;
      const probability=Math.min(1,hunting*concealment/.83);
      const caught=Math.min(remaining/species[food].energy*probability,prey*.045);
      available[food]-=caught;
      eaten+=caught*species[food].energy;
      // A whole death is recorded only when accumulated predation crosses one individual.
      const key=index+':'+food;
      const previous=zone.kills[key] || 0;
      const total=previous+caught;
      if(caught>0) zone.kills[key]=total%1;
      if (total>=1) {
        zone.carrion+=Math.floor(total)*species[food].energy*.13;
        onHunt?.({r,hunter:index,prey:food,dead:true,day:world.day});
      } else if (caught>.025 && probability<.94 && (world.day+index*3+food*5+r*7)%19===0) {
        onHunt?.({r,hunter:index,prey:food,dead:false,day:world.day});
      }
    }
    return eaten/need;
  });
  zone.counts=available.map((count,index)=>{
    const animal=species[index];
    if(count<=0) return 0;
    const native=hasHome[r][index];
    const suitability=fit(climate,r,index,zone.traits[index] || zeroTraits);
    const capacity=animal.capacity*habitat.scale*(native ? 1 : .16+suitability*.60);
    const food=intake[index];
    const births=count*animal.growth*(1+season(world.day)*.46)*food*suitability*Math.max(0,1-count/capacity);
    const sheltered=Math.min(count,protectedCounts[index]);
    const exposed=count-sheltered;
    const deaths=sheltered*animal.growth*.055+exposed*(animal.growth*.055+
      (1-food)*.037+(native ? 0 : .023*(1-suitability)**1.5)+Math.max(0,count/capacity-1)*.04);
    zone.carrion+=deaths*animal.energy*.21;
    const next=Math.max(0,count+births-deaths);
    evolve(zone,r,index,world.day,next,births,food);
    if(next<.5) delete zone.traits[index];
    return next<.5 ? 0 : next;
  });
  zone.carrion *= .92;
}

const openSea=new Set([4,7,8]);
const terrestrialBirds=new Set(['W36','E04','E09','E23','E53','N06']);
function corridorAllowed(animal,a,b,index) {
  if(a===5 || b===5) return hasHome[a][index] && hasHome[b][index];
  if(openSea.has(a) || openSea.has(b)) {
    return animal.marine || animal.id[0]==='W' && hasHome[a][index] && hasHome[b][index] ||
      animal.body==='bird' && !terrestrialBirds.has(animal.id) || animal.id==='L37';
  }
  if(animal.body==='swimmer' && !hasHome[a][index] && !hasHome[b][index]) return false;
  return true;
}
export function migrate(world) {
  const deltas=habitats.map(()=>new Float64Array(species.length));
  const incoming=habitats.map(()=>new Map());
  const climate=habitats.map((_,r)=>climateAt(world,r));
  const events=[];
  for(const [a,b] of links) {
    species.forEach((animal,i)=>{
      const left=world.zones[a].counts[i], right=world.zones[b].counts[i];
      if(left<.55 && right<.55 || !corridorAllowed(animal,a,b,i)) return;
      const leftTraits=world.zones[a].traits[i] || zeroTraits;
      const rightTraits=world.zones[b].traits[i] || zeroTraits;
      const leftSuit=fit(climate[a],a,i,leftTraits);
      const rightSuit=fit(climate[b],b,i,rightTraits);
      const difference=left/habitats[a].scale*rightSuit-right/habitats[b].scale*leftSuit;
      const from=difference>0 ? a : b;
      const to=from===a ? b : a;
      const source=world.zones[from];
      const gene=source.traits[i] || zeroTraits;
      const targetFit=fit(climate[to],to,i,gene);
      const native=hasHome[to][i];
      if(!native && (targetFit<.79 || source.counts[i]<18 || openSea.has(to) && !animal.marine)) return;
      if(source.introductions.some(c=>c.index===i && world.day-c.day<30)) return;
      const bird=animal.body==='bird' && !terrestrialBirds.has(animal.id);
      const seasonalFlow=bird ? (world.day%365<110 || world.day%365>265 ? 1.38 : .62) : 1;
      const shortage=1+Math.max(0,.86-(from===a ? leftSuit : rightSuit));
      const amount=Math.min(
        Math.abs(difference)*(native ? .036 : .012)*targetFit*shortage*seasonalFlow,
        source.counts[i]*(native ? .045 : .015),
      );
      if(amount<.65) return;
      deltas[from][i]-=amount;
      deltas[to][i]+=amount;
      const sum=incoming[to].get(i) || [0,0,0];
      sum[0]+=amount;
      sum[1]+=gene[0]*amount;
      sum[2]+=gene[1]*amount;
      incoming[to].set(i,sum);
      events.push({from,to,index:i,amount,day:world.day});
    });
  }
  world.zones.forEach((zone,r)=>zone.counts.forEach((count,i)=>{
    const next=count+deltas[r][i];
    const arrivals=incoming[r].get(i);
    if(arrivals && next>0) {
      const resident=zone.traits[i] || zeroTraits;
      const stay=Math.max(0,next-arrivals[0]);
      const thermal=clamp((resident[0]*stay+arrivals[1])/next,-12,12);
      const humidity=clamp((resident[1]*stay+arrivals[2])/next,-.32,.32);
      if(thermal || humidity || resident[2]) zone.traits[i]=[thermal,humidity,resident[2]];
    }
    zone.counts[i]=next;
  }));
  if(events.length) {
    const byRoute=new Map();
    for(const e of events.sort((a,b)=>b.amount-a.amount)) {
      const key=e.from+':'+e.to;
      if(!byRoute.has(key)) byRoute.set(key,e);
    }
    world.migrationLog=[...byRoute.values(),...world.migrationLog].slice(0,100);
  }
  return events;
}
export function step(world,productivity=1,hunting=1,onHunt) {
  world.day++;
  habitats.forEach((_,r)=>settleZone(world,r,productivity,hunting,onHunt));
  if (world.day%15===0) migrate(world);
}
