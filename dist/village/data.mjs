// Mistvale Keep — original game rules, art and names. No third-party game assets.
export const GAME_VERSION = 1;
export const MAP_SIZE = 24;
export const BUILDINGS = {
  hearth: {name:'星火主堡',emoji:'✦',size:3,unlock:1,limit:1,hp:1400,price:0,produces:null,category:'核心',color:'#dbad63',desc:'村莊的心臟。升級後解鎖更多建築與兵種。'},
  goldmine: {name:'輝金礦坑',emoji:'◆',size:2,unlock:1,limit:6,hp:420,price:110,produces:'gold',rate:0.9,category:'資源',color:'#deb357',desc:'持續挖掘輝金，離線也會生產。'},
  well: {name:'以太汲取塔',emoji:'◈',size:2,unlock:1,limit:6,hp:420,price:110,produces:'aether',rate:0.9,category:'資源',color:'#8cbaf1',desc:'凝聚魔力，為軍隊與研究提供資源。'},
  goldvault: {name:'金輝庫',emoji:'▣',size:2,unlock:1,limit:4,hp:670,price:190,storage:'gold',capacity:1700,category:'資源',color:'#cba04c',desc:'提升輝金儲存上限。'},
  aethervault: {name:'以太晶庫',emoji:'⬡',size:2,unlock:1,limit:4,hp:670,price:190,storage:'aether',capacity:1700,category:'資源',color:'#80b1d7',desc:'提升以太儲存上限。'},
  barracks: {name:'遠征營舍',emoji:'⚔',size:3,unlock:1,limit:2,hp:820,price:280,category:'軍事',color:'#bd8067',desc:'招募不同職責的遠征者。'},
  camp: {name:'集結廣場',emoji:'⚑',size:3,unlock:2,limit:4,hp:650,price:380,category:'軍事',color:'#9bca8a',desc:'擴大軍隊容納人數。'},
  archive: {name:'符文研習院',emoji:'✧',size:3,unlock:3,limit:1,hp:680,price:900,category:'軍事',color:'#a799e1',desc:'研究兵種屬性，讓戰士更強。'},
  sentry: {name:'松木哨塔',emoji:'♜',size:2,unlock:1,limit:7,hp:660,price:230,defense:{damage:13,range:5.4,speed:0.95},category:'防禦',color:'#91ba82',desc:'遠距離射擊接近的敵人。'},
  ballista: {name:'破甲弩台',emoji:'➶',size:2,unlock:2,limit:6,hp:730,price:480,defense:{damage:26,range:5.7,speed:1.75},category:'防禦',color:'#c68b61',desc:'對單體目標造成強力傷害。'},
  ember: {name:'熾焰法塔',emoji:'♨',size:2,unlock:4,limit:5,hp:650,price:1300,defense:{damage:17,range:4.3,speed:1.15,splash:1},category:'防禦',color:'#df8175',desc:'以火焰攻擊小範圍目標。'},
  prism: {name:'星稜光塔',emoji:'✶',size:2,unlock:7,limit:4,hp:920,price:4500,defense:{damage:45,range:6.3,speed:2.1},category:'防禦',color:'#9b92df',desc:'高階能量防禦。'},
  wall: {name:'石脊城牆',emoji:'▥',size:1,unlock:2,limit:350,hp:300,price:95,category:'防禦',color:'#a3a8ad',desc:'阻擋地面部隊，形成防禦陣線。'}
};
export const TROOPS = {
  warden: {name:'盾刃衛士',emoji:'⚔',unlock:1,cost:22,space:1,hp:150,damage:19,speed:2.1,range:0.65,delay:0.8,color:'#f4cf9c',desc:'均衡的近戰前鋒。'},
  archer: {name:'風羽弓手',emoji:'➶',unlock:1,cost:33,space:1,hp:85,damage:16,speed:2.25,range:3.5,delay:1.05,color:'#a5e5b5',desc:'從遠處狙擊敵人。'},
  titan: {name:'岩甲守衛',emoji:'⬡',unlock:2,cost:95,space:5,hp:780,damage:29,speed:1.1,range:0.8,delay:1.5,color:'#b8ae9a',prefer:'defense',desc:'高生命值，優先摧毀防禦。'},
  sprite: {name:'電光精靈',emoji:'✦',unlock:3,cost:72,space:2,hp:105,damage:35,speed:2.85,range:2.5,delay:1.4,color:'#84d7ed',desc:'行動迅速的魔力單位。'},
  breaker: {name:'裂岩工匠',emoji:'✹',unlock:4,cost:120,space:2,hp:135,damage:98,speed:1.65,range:0.75,delay:1.55,color:'#f1ad73',prefer:'wall',desc:'優先摧毀城牆。'},
  mystic: {name:'蒼燄術士',emoji:'☄',unlock:5,cost:180,space:4,hp:155,damage:65,speed:1.7,range:3.2,delay:1.7,color:'#dba8ff',desc:'遠距高傷害。'},
  healer: {name:'白露治癒師',emoji:'✚',unlock:6,cost:230,space:5,hp:230,damage:0,heal:32,speed:1.85,range:3.7,delay:1.0,color:'#dcf3b7',desc:'在戰場治療友方單位。'},
  gryphon: {name:'長空獅鷲',emoji:'❖',unlock:8,cost:340,space:8,hp:620,damage:85,speed:2.5,range:2.4,delay:1.7,flying:true,color:'#d3b1ff',desc:'飛行部隊，可以越過城牆。'},
  shade: {name:'影刃斥候',emoji:'✧',unlock:10,cost:480,space:6,hp:280,damage:105,speed:3.0,range:0.85,delay:0.9,color:'#b5a5d6',desc:'高速突襲敵方核心。'}
};
export const FMT = n => Math.round(n).toLocaleString('zh-TW');
export function buildingLimit(type,tier) {
  const d=BUILDINGS[type]; if(!d||tier<d.unlock)return 0;
  if(type==='hearth'||type==='archive')return 1;
  if(type==='wall')return Math.min(350,10+tier*18);
  if(type==='goldmine'||type==='well')return Math.min(6,1+Math.floor((tier+1)/2));
  if(type==='goldvault'||type==='aethervault')return Math.min(4,1+Math.floor((tier+1)/3));
  if(type==='barracks')return tier>=8?2:1;
  if(type==='camp')return Math.min(4,1+Math.floor(tier/3));
  if(type==='prism')return Math.min(4,1+Math.floor((tier-7)/3));
  return Math.min(d.limit,1+Math.floor((tier-d.unlock)/2));
}
export function buildCost(type,level=1) {
  const d=BUILDINGS[type]; return type==='hearth'?Math.round(500*Math.pow(1.55,Math.max(0,level-2))):Math.round(d.price*Math.pow(1.72,Math.max(0,level-1)));
}
export function buildTime(type,level=1) {
  if(type==='wall')return 0;
  return Math.round(Math.min(900,8*Math.pow(1.55,level-1)+(type==='hearth'?18:0)));
}
export function unitStats(type,level=1) {
  const d=TROOPS[type],mult=1+0.19*(level-1);
  return {...d,hp:Math.round(d.hp*mult),damage:Math.round(d.damage*mult),heal:Math.round((d.heal||0)*mult)};
}
