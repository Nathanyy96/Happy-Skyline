import { PerfGovernor } from '/perf-governor.js';
import { species, habitats, createWorld, loadWorld, environmentLoad, step, acclimationDays, introduce, acclimating, wetSeason, adaptationAt } from './ecosystem.mjs';

import { createScene } from './scene.mjs';

const get = id => document.getElementById(id);
const saveKey = 'whole-different-animal.grassland.v1';
const historyLimit = 365;
const governor = new PerfGovernor();
const map = get('map');
const chart = get('trend');
const productivity = get('productivity');
const hunting = get('hunting');
const history = [];
let world = createWorld();
let region = 0;
const huntQueue = [];
let lastOutcome;
let focused = 0;
const observations = habitats.map(()=>[]);
const descriptions=[
  '河曲、草甸、沖積湖','雪峰、冰川瀑布、針葉林','峽谷、乾坡、季節溪流','紅樹林與潮汐河口',
  '外海洋流與浮游群落','天坑、石筍與地下暗河','離岸島群、山地林冠與沙岸','珊瑚礁、礁魚與近海淺灘',
  '海底落差、鯨落與深水掠食者','冰川上緣、裸岩與高寒動物',
  '季節草地、金合歡與河漫灘','連續樹冠、溪谷與瀑布','雲杉林、冷水湖與河狸濕地',
  '冰川、苔原與峽灣岸線','沙丘、乾谷與綠洲','河口支流、潮間帶與紅樹林',
];
const oceanKinds=new Set(['sea','reef','deep']);
const layerButtons=[...document.querySelectorAll('[data-layer]')];
get('catalog-total').textContent=species.length+' 種動物';
const current = () => world.zones[region];
const feedback = get('hunt-status');
const scene = createScene(map, (event, description) => {
  if(event.r!==region) return;
  feedback.textContent = species[event.hunter].name + ' → ' + species[event.prey].name + ' · ' + description;
  feedback.dataset.stage = description;
}, r => selectRegion(r, false));
let speed = 1;
let pending = 0;
let dirty = false;
let lastSave = performance.now();
let lastFrame;
let lastHud = 0;
let frameNumber = 0;
let drawMs = 0;

function validCount(value) {
  return Number.isFinite(value) && value >= 0;
}

try {
  const saved = JSON.parse(localStorage.getItem(saveKey));
  const state = loadWorld(saved?.world);
  if (state) {
    world = state;
    if ([0,1,4,16].includes(saved.speed)) speed = saved.speed;
    if (Array.isArray(saved.observations)) {
      for (const [r, log] of observations.entries()) {
        if (!Array.isArray(saved.observations[r])) continue;
        log.push(...saved.observations[r].slice(0,6).filter(e=>e && e.r===r &&
          Number.isInteger(e.hunter) && species[e.hunter] && Number.isInteger(e.prey) &&
          species[e.prey] && Number.isInteger(e.day) && e.day>=0 && e.day<=world.day &&
          typeof e.dead==='boolean'));
      }
    }
    for (const input of [productivity, hunting]) {
      if (validCount(saved[input.id])) input.value = saved[input.id];
    }
    if (Array.isArray(saved.history)) {
      for (const point of saved.history.slice(-historyLimit)) {
        if (!Array.isArray(point) || !validCount(point[0]) || point[0]>world.day) continue;
        const groups=Array.isArray(point[1]) ? point[1] : [point.slice(1)];
        if (groups.length>habitats.length || groups.some(g=>!Array.isArray(g) ||
            ![11,14,113,170,species.length].includes(g.length) || !g.every(validCount))) continue;
        history.push([point[0],groups]);
      }
    }
    world.zones.forEach((zone,r)=>zone.counts.forEach((n,i)=>{
      if(n>=.5 && !species[i].homes.includes(r)) scene.release(r,i,false);
    }));
    get('save-status').textContent = '已讀取本機進度';
  }
} catch {
  get('save-status').textContent = '本機進度無法讀取';
}

function save(showStatus = false) {
  if (!dirty && !showStatus) return;
  lastSave = performance.now();
  try {
    localStorage.setItem(saveKey, JSON.stringify({
      world, history:history.filter(([day])=>day===world.day || day%2===0),
      observations, speed, productivity: +productivity.value, hunting: +hunting.value,
    }));
    dirty = false;
    get('save-status').textContent = '已儲存於此瀏覽器';
  } catch {
    get('save-status').textContent = '本機儲存失敗';
  }
}

function record() {
  const point = [world.day, world.zones.map(zone=>zone.counts.map(n=>Math.round(n*10)/10))];
  if (history.at(-1)?.[0] === world.day) history[history.length - 1] = point;
  else history.push(point);
  while (history.length && history[0][0]<=world.day-historyLimit) history.shift();
}

const rows = species.map((animal, index) => {
  for (const select of [get('species'), get('trend-species')]) {
    select.add(new Option(animal.name, index));
  }
  const item = document.createElement('li');
  const label = document.createElement('button');
  label.type='button';
  label.className='catalog-link';
  label.onclick=()=>focusAnimal(index);
  const count = document.createElement('strong');
  label.textContent = animal.name;
  item.style.setProperty('--species-color', animal.color);
  item.append(label, count);
  get('populations').append(item);
  return {item,count};
});

function focusAnimal(index) {
  focused=index;
  get('trend-species').value=String(index);
  get('species').value=String(index);
  updateHud();
}
const poolNames={grass:'植被',aquatic:'藻類與浮游生物',litter:'落葉與菌床',carrion:'有機碎屑及腐肉'};
function updateCatalog() {
  const query=get('species-search').value.trim().toLowerCase();
  const local=get('local-species').checked;
  let displayed=0;
  rows.forEach(({item,count},i)=>{
    const animal=species[i], resident=current().counts[i];
    const show=(!local || resident>=.5 || animal.homes.includes(region)) &&
      (!query || (animal.name+' '+animal.type+' '+animal.id).toLowerCase().includes(query));
    item.hidden=!show;
    if(show) {
      displayed++;
      const days=acclimating(world,region,i);
      count.textContent=Math.round(resident).toLocaleString()+(days ? ' · 適應 '+days+' 日' : '');
    }
  });
  get('catalog-empty').hidden=displayed>0;
  const a=species[focused];
  const diet=a.diet.map(ref=>typeof ref==='number' ? species[ref].name : poolNames[ref]);
  get('species-details').textContent=a.name+' · '+a.type+'｜食物 '+diet.join('、')+
    '｜適合棲地 '+a.homes.map(r=>habitats[r].name).join('、');
  get('locate-species').disabled=current().counts[focused]<.5;
  updateAdaptation();
}
get('species-search').oninput=updateCatalog;
get('local-species').onchange=updateCatalog;
get('locate-species').onclick=()=>{
  get('follow-hunt').checked=false;
  scene.follow(false);
  scene.locate(region,focused);
};

function updateHuntLog() {
  const rows=observations[region].map(event=>{
    const item=document.createElement('li');
    item.textContent='第 '+event.day+' 日 · '+species[event.hunter].name+' → '+species[event.prey].name+
      (event.dead ? ' · 捕獲' : ' · 逃脫');
    return item;
  });
  get('hunt-log').replaceChildren(...rows);
  get('hunt-empty').hidden=rows.length>0;
}

function updateAdaptation() {
  const a=adaptationAt(world,region,focused);
  const signed=(value,digits)=>(value>0 ? '+' : '')+value.toFixed(digits);
  const details=document.createElement('div');
  details.textContent=species[focused].name+' · 適應度 '+Math.round(a.suitability*100)+'%';
  const weather=document.createElement('small');
  weather.textContent='棲地溫度 '+a.climate.temp.toFixed(1)+' °C · 水分指數 '+Math.round(a.climate.moisture*100)+'%';
  const traits=document.createElement('small');
  traits.textContent=a.generations || a.thermal || a.moisture ?
    '族群遺傳性狀 · 適溫 '+signed(a.thermal,1)+' °C、適濕 '+signed(a.moisture*100,0)+' 個百分點 · 本地 '+a.generations+' 代' :
    '族群尚無可觀察的地方性狀變化';
  get('adaptation').replaceChildren(details,weather,traits);
}

function updateMigrationLog() {
  const recent=world.migrationLog.filter(e=>(e.from===region || e.to===region) && e.day>=world.day-365).slice(0,6);
  const rows=recent.map(event=>{
    const item=document.createElement('li');
    item.textContent=species[event.index].name+' · '+habitats[event.from].name+' → '+habitats[event.to].name+
      ' · 約 '+Math.round(event.amount)+' 隻';
    return item;
  });
  get('migration-log').replaceChildren(...rows);
  get('migration-empty').hidden=rows.length>0;
}

function fitCanvas(canvas, ratio) {
  const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
  const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  return canvas.getContext('2d');
}

const continentGroups=['西部棲地','遠岸大陸'].map(name=>{
  const group=document.createElement('div');
  group.className='habitat-group';
  const heading=document.createElement('span');
  heading.textContent=name;
  group.append(heading);
  get('habitats').append(group);
  return group;
});
const regionButtons=habitats.map((habitat,r)=>{
  const button=document.createElement('button');
  button.type='button';
  button.textContent=habitat.name;
  button.onclick=()=>selectRegion(r);
  continentGroups[r<10 ? 0 : 1].append(button);
  return button;
});

function selectRegion(r,center=true) {
  if(region!==r) {
    feedback.textContent='等待此棲地的捕食事件';
    delete feedback.dataset.stage;
  }
  region=r;
  if(center) scene.select(r);
  regionButtons.forEach((button,index)=>button.setAttribute('aria-pressed',String(index===r)));
  get('region-title').textContent=habitats[r].name;
  get('habitat-description').textContent=descriptions[r];
  get('rain').disabled=oceanKinds.has(habitats[r].kind)||habitats[r].kind==='cave';
  layerButtons.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.layer===scene.layer())));
  updateHuntLog();
  updateHud();
}

layerButtons.forEach(button=>button.onclick=()=>scene.setLayer(button.dataset.layer));
get('zoom-in').onclick=()=>scene.zoom(1.28);
get('zoom-out').onclick=()=>scene.zoom(1/1.28);
get('overview').onclick=()=>{
  get('follow-hunt').checked=false;
  scene.follow(false);
  scene.overview();
};
get('follow-hunt').onchange=event=>scene.follow(event.target.checked);
get('migration-routes').onchange=event=>{
  scene.routes(event.target.checked);
  if(event.target.checked) {
    get('follow-hunt').checked=false;
    scene.follow(false);
    scene.overview();
  }
};

function queueHunt(event) {
  if (event.r!==region) return;
  // Keep the newest few events instead of replaying minutes of activity after 16×.
  if (huntQueue.length>=20) huntQueue.shift();
  huntQueue.push(event);
}

function nextHunt() {
  if (scene.busy()) return;
  const events=huntQueue.filter(event=>event.r===region && scene.canShow(event));
  huntQueue.length=0;
  const large=events.filter(e=>e.hunter<11 || !['insect','shell'].includes(species[e.hunter].body));
  const detailed=large.filter(e=>e.hunter===5 && e.prey===0);
  const event=detailed.find(e=>e.dead!==lastOutcome) || large.find(e=>e.dead!==lastOutcome) ||
    detailed[0] || large[0] || events[0];
  if (event && scene.begin(event)) {
    lastOutcome=event.dead;
    observations[region].unshift(event);
    if(observations[region].length>6) observations[region].pop();
    updateHuntLog();
  }
}

function drawChart(ratio) {
  const ctx = fitCanvas(chart, ratio);
  const { width, height } = chart;
  const index = +get('trend-species').value;
  const points=history.map(([day,groups])=>[day,groups[region]?.[index]]).filter(point=>Number.isFinite(point[1]));
  if (!points.length) points.push([world.day,current().counts[index]]);
  const values=points.map(point=>point[1]);
  const duration=points.at(-1)[0]-points[0][0];
  const max = Math.max(1, ...values);
  const min = Math.min(...values);
  const pad = Math.max(2, (max - min) * .14);
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = '#3c5340';
  for (const fraction of [.1, .5, .9]) {
    ctx.beginPath();
    ctx.moveTo(0, height * fraction);
    ctx.lineTo(width, height * fraction);
    ctx.stroke();
  }
  ctx.strokeStyle = species[index].color;
  ctx.lineWidth = 2 * ratio;
  ctx.beginPath();
  values.forEach((count, position) => {
    const x = 4 + (points[position][0]-points[0][0]) * (width - 8) / Math.max(duration, 1);
    const y = height * (1 - (count - min + pad) / (max - min + 2 * pad));
    if (position === 0) ctx.moveTo(x, y);
    ctx.lineTo(values.length === 1 ? x + 3 : x, y);
  });
  ctx.stroke();
  get('trend-range').textContent = `最近 ${duration+1} 日 · ${Math.round(min)}–${Math.round(max)} 隻`;
  get('trend-count').textContent = `目前 ${Math.round(current().counts[index])} 隻`;
}

function updatePreview() {
  const quantity = get('quantity');
  const now = environmentLoad(world, region, +productivity.value);
  const after = environmentLoad(world, region, +productivity.value, +get('species').value, +quantity.value);
  const suitability=adaptationAt(world,region,+get('species').value);
  get('preview').textContent = quantity.validity.valid
    ? `環境負載 ${now}% → ${after}% · ${suitability.native ? '原生' : '外來'} · 適應度 ${Math.round(suitability.suitability*100)}%` : '請輸入 1–500 隻';
  get('preview').dataset.warning = quantity.validity.valid && (after > 100 || suitability.suitability<.65);
}

function updateHud() {
  get('date').textContent = `第 ${1 + Math.floor(world.day / 365)} 年 · 第 ${1 + world.day % 365} 日`;
  const wet=wetSeason(world,region);
  get('season').textContent = wet===null ? ['春季', '夏季', '秋季', '冬季'][Math.floor((world.day % 365) * 4 / 365)] :
    wet ? '雨季' : '乾季';
  const habitat=habitats[region];
  const water=oceanKinds.has(habitat.kind)||habitat.kind==='cave';
  get('resource-label').textContent=water ? '水域基礎食物' : '植被覆蓋';
  get('grass').textContent=Math.round((water ? current().aquatic/habitat.water : current().grass/habitat.capacity)*100)+'%';
  get('total').textContent = Math.round(current().counts.reduce((sum, count) => sum + count, 0)).toLocaleString();
  get('richness').textContent = `${current().counts.filter(count => count >= .5).length} / ${species.length}`;
  const load = environmentLoad(world, region, +productivity.value);
  get('load').textContent = load + '%';
  get('load').dataset.warning = load > 90;
  updateCatalog();
  updateMigrationLog();
  get('performance').textContent = [
    `${Math.round(1000 / governor.frameEma)} FPS`,
    `模擬 ${governor.simEma.toFixed(2)} ms`,
    `繪圖 ${drawMs.toFixed(2)} ms`,
    `可見個體 ${scene.visible()}`,
    `L${governor.level} ${governor.plan.name}`,
  ].join(' · ');
  updatePreview();
  drawChart(governor.plan.pixelRatio ?? Math.min(devicePixelRatio, 2));
}

function changed(message) {
  get('notice').textContent = message;
  dirty = true;
  record();
  updateHud();
}

for (const button of document.querySelectorAll('[data-speed]')) {
  button.setAttribute('aria-pressed',String(+button.dataset.speed===speed));
  button.onclick = () => {
    speed = +button.dataset.speed;
    pending = 0;
    dirty = true;
    document.querySelector('[data-speed][aria-pressed="true"]').setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-pressed', 'true');
  };
}
get('species').onchange = () => { focused=+get('species').value; updateCatalog(); updatePreview(); };
get('quantity').oninput = updatePreview;
get('trend-species').onchange = () => { focused=+get('trend-species').value; updateHud(); };
for (const input of [productivity, hunting]) {
  const refresh = () => get(input.id + '-value').value = input.value + '×';
  refresh();
  input.oninput = () => {
    refresh();
    dirty = true;
    updateHud();
  };
}
get('release').onsubmit = event => {
  event.preventDefault();
  const index = +get('species').value;
  const count = +get('quantity').value;
  if (environmentLoad(world, region, +productivity.value, index, count) > 100 &&
      !window.confirm('投放後預估環境負載超過 100%。仍要投放嗎？')) return;
  if(!introduce(world,region,index,count)) return;
  if(scene.layer()==='sky' && species[index].body!=='bird') scene.setLayer('surface');
  scene.release(region,index);
  changed(`已投放 ${count} 隻${species[index].name}，新族群將逐步適應 ${acclimationDays} 個遊戲日`);
};
get('rain').onclick = () => {
  current().rain = 1;
  changed('降雨提高近期植被生長');
};
get('restore').onclick = () => {
  const habitat=habitats[region];
  const water=oceanKinds.has(habitat.kind)||habitat.kind==='cave';
  const resource=water ? 'aquatic' : 'grass';
  const capacity=water ? habitat.water : habitat.capacity;
  const restored=Math.max(0, Math.min(capacity*.9-current()[resource],capacity*.12));
  if(!restored) {
    get('notice').textContent='基礎食物已達 90%，無需復育';
    return;
  }
  current()[resource]+=restored;
  if(habitat.kind==='cave') current().litter=Math.min(155,current().litter+21);
  changed(water ? '已補充水域基礎食物' : '已復育植被');
};
get('save').onclick = () => save(true);
get('reset').onclick = () => {
  if (!window.confirm('重開世界會覆蓋此瀏覽器的生態進度。確定重開？')) return;
  history.length = 0;
  pending = 0;
  world = createWorld();
  scene.reset();
  observations.forEach(log=>log.length=0);
  updateHuntLog();
  huntQueue.length=0;
  feedback.textContent='等待下一次捕食';
  changed('已重開世界');
  save();
};
window.addEventListener('pagehide', () => save());
document.addEventListener('visibilitychange', () => {
  lastFrame = undefined;
  if (document.hidden) save();
});

function frame(now) {
  const delta = lastFrame === undefined ? 16.7 : now - lastFrame;
  lastFrame = now;
  const plan = governor.beginFrame(now, delta);
  const start = performance.now();
  pending = Math.min(32, pending + Math.min(delta, 100) * speed / 500);
  let steps = 0;
  while (pending >= 1 && steps < plan.steps && performance.now() - start < plan.simBudgetMs) {
    step(world, +productivity.value, +hunting.value, queueHunt);
    record();
    pending--;
    steps++;
    dirty = true;
  }
  governor.noteSim(steps, performance.now() - start);
  if (speed>0) nextHunt();
  scene.tick(speed>0 ? Math.min(delta,50)/1000 : 0,world);
  if (frameNumber++ % plan.stride === 0) {
    const drawStart = performance.now();
    scene.draw(world,plan.pixelRatio ?? Math.min(devicePixelRatio, 2),plan.budget);
    const elapsed = performance.now() - drawStart;
    drawMs += (elapsed - drawMs) * .12;
    governor.noteRender(elapsed);
  }
  if (now - lastHud >= Math.min(plan.hudEvery, 2) * 1000) {
    updateHud();
    lastHud = now;
  }
  if (!plan.deferSave && now - lastSave > 12000) save();
  requestAnimationFrame(frame);
}
record();
selectRegion(0);
requestAnimationFrame(frame);
