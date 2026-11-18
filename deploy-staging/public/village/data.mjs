// Mistvale Keep — original game rules, art and names. No third-party game assets.
export const GAME_VERSION = 3;
export const ECONOMY_FACTOR = 0.5;
export const LAYOUTS_PER_TIER = 8;
export const MAP_SIZE = 44;
export const BUILDINGS = {
  builderhut: {name:'工匠小屋',emoji:'⚒',size:2,unlock:1,limit:5,hp:340,price:500,category:'核心',color:'#bba483',desc:'雇用更多工匠。第三、四、五間小屋消耗星晶。'},
  hearth: {name:'星火主堡',emoji:'✦',size:3,unlock:1,limit:1,hp:1400,price:0,produces:null,category:'核心',color:'#dbad63',desc:'村莊的心臟。升級後解鎖更多建築與兵種。'},
  goldmine: {name:'輝金礦坑',emoji:'◆',size:2,unlock:1,limit:7,hp:420,price:150,produces:'gold',rate:0.9,category:'資源',color:'#deb357',desc:'持續挖掘輝金，離線也會生產。'},
  well: {name:'以太汲取塔',emoji:'◈',size:2,unlock:1,limit:7,hp:420,price:150,produces:'aether',rate:0.9,category:'資源',color:'#8cbaf1',desc:'凝聚魔力，為軍隊與研究提供資源。'},
  goldvault: {name:'金輝庫',emoji:'▣',size:2,unlock:1,limit:4,hp:670,price:190,storage:'gold',capacity:1700,category:'資源',color:'#cba04c',desc:'提升輝金儲存上限。'},
  aethervault: {name:'以太晶庫',emoji:'⬡',size:2,unlock:1,limit:4,hp:670,price:190,storage:'aether',capacity:1700,category:'資源',color:'#80b1d7',desc:'提升以太儲存上限。'},
  barracks: {name:'遠征營舍',emoji:'⚔',size:3,unlock:1,limit:2,hp:820,price:280,category:'軍事',color:'#bd8067',desc:'招募不同職責的遠征者。'},
  camp: {name:'集結廣場',emoji:'⚑',size:3,unlock:2,limit:4,hp:650,price:380,category:'軍事',color:'#9bca8a',desc:'擴大軍隊容納人數。'},
  archive: {name:'符文研習院',emoji:'✧',size:3,unlock:3,limit:1,hp:680,price:900,category:'軍事',color:'#a799e1',desc:'研究兵種屬性，讓戰士更強。'},
  sentry: {name:'松木哨塔',emoji:'♜',size:2,unlock:1,limit:7,hp:660,price:230,defense:{damage:13,range:5.4,speed:0.95},category:'防禦',color:'#91ba82',desc:'遠距離射擊接近的敵人。'},
  cannon: {name:'銅脊砲塔',emoji:'●',size:2,unlock:1,limit:7,hp:560,price:250,defense:{damage:18,range:5.2,speed:1.1,groundOnly:true},category:'防禦',color:'#a68157',desc:'平射砲，逐發打擊地面單體。'},
  mortar: {name:'山雷迫擊砲',emoji:'◉',size:3,unlock:3,limit:4,hp:720,price:1000,defense:{damage:35,range:9,minRange:3,speed:4,splash:1.75,groundOnly:true},category:'防禦',color:'#728888',desc:'高角度發射砲彈，落地打擊一群地面敵人。近距離有射擊死角。'},
  ballista: {name:'破甲弩台',emoji:'➶',size:2,unlock:2,limit:6,hp:730,price:480,defense:{damage:26,range:5.7,speed:1.75},category:'防禦',color:'#c68b61',desc:'對單體目標造成強力傷害。'},
  ember: {name:'熾焰法塔',emoji:'♨',size:2,unlock:4,limit:5,hp:650,price:1300,defense:{damage:17,range:4.3,speed:1.15,splash:1},category:'防禦',color:'#df8175',desc:'以火焰攻擊小範圍目標。'},
  prism: {name:'星稜光塔',emoji:'✶',size:2,unlock:7,limit:4,hp:920,price:4500,defense:{damage:45,range:6.3,speed:2.1},category:'防禦',color:'#9b92df',desc:'高階能量防禦。'},
  shadowwell: {name:'夜霧蒸餾井',emoji:'☾',size:2,unlock:7,limit:4,hp:640,price:1600,produces:'shadow',rate:0.18,category:'資源',color:'#a391c9',desc:'收集珍稀的夜霧精華。'},
  shadowvault: {name:'夜霧寶庫',emoji:'◐',size:2,unlock:7,limit:3,hp:840,price:2200,storage:'shadow',capacity:1300,category:'資源',color:'#b5a6d8',desc:'保存夜霧精華。'},
  skyward: {name:'天穹弓台',emoji:'↟',size:2,unlock:5,limit:5,hp:660,price:1100,defense:{damage:32,range:6.0,speed:1.6,airOnly:true},category:'防禦',color:'#9fc5ca',desc:'專門攔截空中單位。'},
  watchfire: {name:'流星哨炮',emoji:'☼',size:2,unlock:8,limit:4,hp:970,price:2600,defense:{damage:38,range:6.5,speed:1.7},category:'防禦',color:'#d1b17f',desc:'遠程高強度火力。'},
  wardstone: {name:'巨岩法陣',emoji:'◎',size:3,unlock:11,limit:3,hp:1450,price:6800,defense:{damage:56,range:5.4,speed:2.2,splash:1.4},category:'防禦',color:'#d5a7da',desc:'範圍魔法防禦。'},
  stormspire: {name:'雷雲尖塔',emoji:'ϟ',size:3,unlock:15,limit:2,hp:1720,price:13500,defense:{damage:86,range:7.1,speed:2.8},category:'防禦',color:'#8fcbea',desc:'釋放高壓雷鳴。'},
  traps: {name:'隱石陷阱',emoji:'✳',size:1,unlock:3,limit:30,hp:200,price:190,defense:{damage:35,range:1.4,speed:1.8},category:'防禦',color:'#a8ac92',desc:'靠近時啟動的隱藏陷阱。'},
  spellworks: {name:'秘術祭壇',emoji:'☽',size:3,unlock:4,limit:1,hp:730,price:900,category:'軍事',color:'#c8a7d9',desc:'釋放火雨、療癒與霜凝等原創法術。'},
  sanctuary: {name:'遠征英雄殿',emoji:'♛',size:3,unlock:7,limit:1,hp:1100,price:1800,category:'軍事',color:'#d8b995',desc:'召集強大的英雄參與遠征。'},
  guardian: {name:'巡星聖壇',emoji:'☯',size:3,unlock:12,limit:1,hp:1260,price:8500,category:'軍事',color:'#afbcde',desc:'啟動守護結界，強化附近防禦塔的攻擊威力。'},
  menagerie: {name:'靈獸庭院',emoji:'❀',size:3,unlock:14,limit:1,hp:1050,price:1800000,category:'軍事',color:'#afcfa6',desc:'十四級解鎖的英雄寵物家園。升級庭院解鎖十二種原創靈獸。'},
  squadforge: {name:'星誓戰團營',emoji:'⚜',size:3,unlock:8,limit:1,hp:1380,price:2500000,category:'軍事',color:'#d0ad79',desc:'主堡八級解鎖，升級戰團營將逐步開放十二種協同戰團。'},
  siegeworkshop: {name:'玄鐵機關坊',emoji:'⚙',size:4,unlock:12,limit:1,hp:1050,price:2400000,category:'軍事',color:'#b8a68f',desc:'打造九款原創攻城機關，單場遠征最多部署一台。'},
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
  lancer: {name:'銀槍騎士',emoji:'♞',unlock:7,cost:390,space:5,hp:420,damage:62,speed:2.75,range:.9,delay:1.1,color:'#b1d2e0',desc:'快速衝入敵陣的騎士。'},
  bombard: {name:'星炮旅人',emoji:'✷',unlock:9,cost:530,space:6,hp:270,damage:135,speed:1.25,range:5.0,delay:2.0,color:'#e7c2a7',desc:'在遠處轟擊集中的防線。'},
  druid: {name:'樹靈德魯伊',emoji:'❀',unlock:12,cost:740,space:8,hp:580,damage:66,speed:1.4,range:2.6,delay:1.25,color:'#addc9c',desc:'能攻能守的森林守護者。'},
  comet: {name:'彗焰騎龍',emoji:'☄',unlock:15,cost:1100,space:12,hp:1100,damage:170,speed:2.2,range:2.8,delay:1.9,flying:true,color:'#e6a5a5',desc:'強力高階空戰單位。'},
  celestial: {name:'黎明巨靈',emoji:'✺',unlock:19,cost:1800,space:16,hp:1950,damage:245,speed:1.4,range:1.6,delay:1.7,color:'#f1df9a',desc:'主堡十九級解鎖的神秘巨靈。'},
  shade: {name:'影刃斥候',emoji:'✧',unlock:10,cost:480,space:6,hp:280,damage:105,speed:3.0,range:0.85,delay:0.9,color:'#b5a5d6',desc:'高速突襲敵方核心。'}
};
// Nine ORIGINAL siege vehicles. Workshop levels follow the 2026-11-16 game
// data; every attack permits at most one siege vehicle.
export const SIEGES={
 ram:{name:'玄甲衝城車',emoji:'▣',workshop:1,unlock:12,hp:2600,damage:160,speed:1.1,range:1.1,delay:1.2,prefer:'wall',armor:1.25,desc:'沿直線突進，優先擊穿城牆。',color:'#cbb397'},
 airship:{name:'蒼穹投送艦',emoji:'◇',workshop:2,unlock:12,hp:1800,damage:110,speed:2.5,range:2.7,delay:1.2,flying:true,prefer:'core',desc:'高空直取核心，摧毀後散出弓手。',color:'#b2c8ea',spawn:'archer'},
 crusher:{name:'巨石震天錘',emoji:'⬟',workshop:3,unlock:12,hp:2850,damage:210,speed:1.2,range:1.5,delay:1.8,prefer:'defense',splash:1.4,desc:'震擊地面防線並造成濺射傷害。',color:'#baaba2'},
 campwagon:{name:'行軍戰棚',emoji:'⚑',workshop:4,unlock:13,hp:2100,damage:95,speed:1.55,range:1.7,delay:1.6,spawn:'warden',desc:'破損後釋出三名盾刃衛士。',color:'#cfb584'},
 logcaster:{name:'裂地滾木砲',emoji:'☷',workshop:5,unlock:13,hp:2700,damage:245,speed:1.15,range:4.5,delay:2.3,prefer:'wall',splash:1.8,desc:'遠距投射破牆滾木。',color:'#d6ab8d'},
 firecrawler:{name:'赤焰履帶砲',emoji:'♨',workshop:6,unlock:14,hp:1750,damage:230,speed:1.1,range:6.2,delay:3.1,prefer:'defense',splash:1.6,desc:'在遠處持續燃燒防禦建築。',color:'#f2a581'},
 drill:{name:'地脈鑽堡',emoji:'⟡',workshop:7,unlock:15,hp:2200,damage:175,speed:2.1,range:1.0,delay:1.0,prefer:'defense',armor:1.15,desc:'鑽入敵方防線，穿越城牆。',color:'#b9bcaa'},
 troopcaster:{name:'星門投兵台',emoji:'✧',workshop:8,unlock:16,hp:2300,damage:100,speed:1.7,range:3.0,delay:1.5,spawn:'mystic',desc:'破損後釋出三名術士。',color:'#b7a7e3'},
 skybarge:{name:'天翔風帆舟',emoji:'❖',workshop:9,unlock:17,hp:2900,damage:285,speed:2.0,range:2.9,delay:2.0,flying:true,prefer:'core',splash:1.4,spawn:'gryphon',desc:'高階飛空機關，毀壞後釋出獅鷲。',color:'#c3cbe9'}
};
export const SIEGE_WORKSHOP_COSTS=[0,2400000,3100000,3600000,6500000,8000000,8500000,9500000,13000000,18500000];
export const SIEGE_WORKSHOP_TIMES=[0,172800,216000,237600,259200,388800,410400,432000,604800,907200];
export const SIEGE_WORKSHOP_LEVEL_CAP=[0,0,0,0,0,0,0,0,0,0,0,0,3,5,6,7,8,9,9,9];
export const SPELLS = {
  meteor:{name:'火雨符咒',emoji:'☄',unlock:4,cost:160,damage:260,radius:2.6,desc:'對指定範圍的敵方建築造成爆發傷害。'},
  bloom:{name:'春息祝禱',emoji:'✚',unlock:5,cost:210,heal:360,radius:3.1,desc:'治療指定範圍內的友方部隊。'},
  haste:{name:'疾風誓約',emoji:'➶',unlock:6,cost:250,boost:1.6,radius:3.4,duration:12,desc:'短時間強化附近部隊。'},
  frost:{name:'霜寂封印',emoji:'❄',unlock:8,cost:320,freeze:9,radius:2.8,desc:'使指定範圍防禦失效九秒。'},
  quake:{name:'地脈震盪',emoji:'⌁',unlock:12,cost:510,damage:600,radius:3.1,desc:'強力震碎地面建築與城牆。'}
};
export const HEROES = {
  aurora:{name:'曙光劍姬',emoji:'♛',unlock:7,hall:1,hp:1250,damage:95,speed:1.8,range:1.0,delay:1.0,color:'#f2cf91',ability:'黎明斬',desc:'高生命近戰英雄，技能造成範圍傷害。'},
  tempest:{name:'雲階獵手',emoji:'♜',unlock:8,hall:2,hp:820,damage:130,speed:2.0,range:4.6,delay:1.25,color:'#a6c9e2',ability:'迅羽連射',desc:'遠程英雄，技能快速掃射周圍防禦。'},
  emberlord:{name:'赤砂統帥',emoji:'♞',unlock:13,hall:7,prefer:'defense',crossWalls:true,hp:1550,damage:120,speed:1.3,range:3.0,delay:1.3,color:'#e9a785',ability:'赤砂投槍',desc:'能越牆，以投槍優先攻擊防禦。'},
  moonshade:{name:'月影游俠',emoji:'☾',unlock:9,hall:3,flying:true,hp:880,damage:145,speed:2.4,range:4.3,delay:1.1,color:'#b3b4ea',ability:'影月分身',desc:'敏捷遠距英雄，技能快速攻擊目標。'},
  zenith:{name:'天穹守護者',emoji:'☀',unlock:15,hall:9,flying:true,hp:1920,damage:185,speed:1.5,range:3.0,delay:1.35,color:'#e6ca9e',ability:'天穹震擊',desc:'可在出戰前切換地面或飛行姿態，技能釋放範圍衝擊。'},
  oracle:{name:'星痕先知',emoji:'✧',unlock:11,hall:5,hp:1050,damage:84,speed:1.8,range:3.9,delay:1.3,color:'#d9b3eb',ability:'眾星庇護',desc:'增強附近隊友的攻擊，技能提供護盾和治療。'}
};
// Twelve original combined-arms squads. Mechanics reference TH19 squad play,
// while names, member combinations and all visuals are our own designs.
// Twelve original pet companions. Home Village inspires the unlock/assignment loop,
// not the characters, visuals, names or individual skill designs.
export const PETS = {
 emberfox:{name:'焰尾小狐',emoji:'🦊',unlock:14,house:1,hp:240,damage:40,speed:2.5,range:.9,delay:.85,color:'#f3ad76',desc:'輕巧追擊，持續造成傷害。'},
 cloudowl:{name:'雲絮夜鴞',emoji:'🦉',unlock:14,house:2,hp:190,damage:36,speed:2.5,range:2.5,delay:1.1,flying:true,color:'#b3d4e8',desc:'飛空護衛，從遠處攻擊。'},
 mossyak:{name:'苔岩小犀',emoji:'♉',unlock:14,house:3,hp:570,damage:54,speed:1.3,range:.7,delay:1.3,prefer:'wall',color:'#a1b68f',desc:'擅長破牆的岩甲寵物。'},
 moonfawn:{name:'月角幼鹿',emoji:'✿',unlock:14,house:4,hp:210,damage:0,heal:35,speed:1.85,range:3.4,delay:1.1,color:'#cfdebd',desc:'守護英雄並治療負傷同伴。'},
 froststoat:{name:'霜鈴雪貂',emoji:'❄',unlock:15,house:5,hp:260,damage:29,stun:1.5,speed:2.3,range:2.2,delay:1.5,color:'#b3e0f1',desc:'冰霜攻擊能短暫停止防禦。'},
 earthmole:{name:'岩脈地鼴',emoji:'⬟',unlock:15,house:6,hp:390,damage:66,speed:1.75,range:.8,delay:1.15,prefer:'defense',color:'#c8b493',desc:'優先攻擊防禦塔。'},
 poisonscale:{name:'毒紋蜥',emoji:'✧',unlock:15,house:7,hp:230,damage:54,speed:1.8,range:2.5,delay:1.4,color:'#b3c68d',desc:'魔力毒素增幅傷害。'},
 dawnphoenix:{name:'曙焰靈雀',emoji:'❋',unlock:15,house:8,hp:310,damage:39,speed:2.4,range:2.3,delay:1.1,flying:true,revive:true,color:'#efa993',desc:'在英雄倒下時復甦英雄一次。'},
 veilotter:{name:'霧溪水獺',emoji:'☾',unlock:16,house:9,hp:250,damage:25,speed:2.4,range:1.0,delay:.8,stealth:true,color:'#a4cfd2',desc:'進場時短暫隱匿英雄。'},
 seaurchin:{name:'潮光水母',emoji:'◌',unlock:16,house:10,hp:330,damage:52,speed:2.0,range:2.4,delay:1.25,prefer:'defense',color:'#d5b7ec',desc:'集中火力攻擊防禦。'},
 cloudjay:{name:'虹羽霧鳥',emoji:'✶',unlock:17,house:11,hp:320,damage:52,speed:2.4,range:3.1,delay:1.1,flying:true,color:'#b2c6f3',desc:'飛空支援周圍英雄。'},
 goldraven:{name:'金眸渡鴉',emoji:'◆',unlock:18,house:12,hp:340,damage:70,speed:2.8,range:2.0,delay:1.15,flying:true,prefer:'resource',color:'#e8d395',desc:'優先尋找資源設施發動突襲。'}
};
export function petCost(level=1){return Math.round(60*Math.pow(1.65,Math.max(0,level-1))*ECONOMY_FACTOR);}
export function petTime(level=1){return Math.ceil(Math.min(432000,7200*Math.pow(1.25,Math.max(0,level-1)))*ECONOMY_FACTOR);}
export const SQUADS = {
  granite:{name:'磐石先鋒',emoji:'♜',unlock:8,troops:['titan','warden','warden'],bonus:'ward',desc:'岩甲守衛掩護兩名盾刃衛士，提升小隊耐久。'},
  gale:{name:'羽風游擊',emoji:'➶',unlock:9,troops:['archer','archer','sprite'],bonus:'haste',desc:'快速遠距突襲小隊。'},
  thunder:{name:'雷脈衝鋒',emoji:'ϟ',unlock:10,troops:['lancer','sprite','sprite'],bonus:'strike',desc:'騎士與電光精靈發動高傷打擊。'},
  cometwing:{name:'彗翼突擊',emoji:'☄',unlock:17,troops:['comet','gryphon','gryphon'],bonus:'haste',desc:'高空機動隊，可以越過城牆。'},
  moon:{name:'月隱奇襲',emoji:'☾',unlock:11,troops:['shade','shade','archer'],bonus:'stealth',desc:'短暫隱身的滲透部隊。'},
  bastion:{name:'重壁破陣',emoji:'⬡',unlock:12,troops:['titan','breaker','breaker'],bonus:'strike',desc:'專門破壞堅固城牆。'},
  starlight:{name:'晨星法陣',emoji:'✧',unlock:13,troops:['mystic','mystic','sprite'],bonus:'strike',desc:'聚集魔力遠程集火。'},
  blossom:{name:'林息護衛',emoji:'❀',unlock:14,troops:['druid','healer','warden'],bonus:'ward',desc:'堅韌且有治療能力的護衛隊。'},
  cannon:{name:'遠霄砲隊',emoji:'✹',unlock:15,troops:['bombard','bombard','warden'],bonus:'strike',desc:'由前鋒護送的遠距火炮。'},
  celestial:{name:'天啟重軍',emoji:'✺',unlock:19,troops:['celestial','titan','healer'],bonus:'ward',desc:'以巨靈為核心的攻堅部隊。'},
  chaser:{name:'逐電獵群',emoji:'✥',unlock:16,troops:['lancer','lancer','shade'],bonus:'haste',desc:'高速追擊並突破前線。'},
  twilight:{name:'暮影雙翼',emoji:'❖',unlock:18,troops:['gryphon','comet','mystic'],bonus:'stealth',desc:'飛空與法術支援的協同編制。'}
};
export const SQUAD_FORGE_COSTS=[0,1700000,3000000,3800000,6000000,7500000,10000000,12500000,15000000,16000000,20000000,26000000,32000000];
export const SQUAD_FORGE_TIMES=[0,172800,259200,432000,518400,604800,648000,691200,820800,864000,950400,1166400,1382400];
export function squadCost(level=1){return Math.round(2_000_000*Math.pow(1.7,level-1)*ECONOMY_FACTOR);}
export function squadTime(level=1){return Math.ceil(86_400*Math.pow(1.5,level-1)*ECONOMY_FACTOR);}
export function squadHousing(type){
 const group=SQUADS[type];if(!group)return 0;
 return Math.max(1,Math.ceil(group.troops.reduce((n,t)=>n+(TROOPS[t]?.space||0),0)*0.75));
}
// Reference model: 2026-11-16 CoC Home Village game-data values, not copyrighted assets.
// Only build costs and build durations are halved; storage capacities are NOT halved.
// Pet House reference levels: 2026-11-16 in-game data, upgrade prices/times cut in half.
export const PET_HOUSE_COSTS=[0,3000000,4000000,5000000,6000000,7000000,8000000,9000000,10000000,11000000,12000000,15000000,23000000];
export const PET_HOUSE_TIMES=[0,86400,172800,259200,302400,345600,388800,432000,475200,518400,604800,691200,1080000];
export const PET_HOUSE_CAP_BY_TH={14:4,15:8,16:10,17:11,18:12,19:12};
export const CORE_COSTS = [0,0,1000,4000,25000,150000,500000,1000000,2000000,2500000,3500000,4000000,6000000,9000000,11500000,13000000,15000000,16000000,20000000,27000000];
export const CORE_TIMES = [0,0,10,1800,10800,21600,43200,64800,86400,172800,259200,432000,518400,561600,604800,648000,734400,820800,864000,1123200];
export const CORE_CAPACITY=[0,1000,2500,10000,50000,100000,300000,500000,750000,1000000,1500000,2000000,2000000,2000000,3000000,3000000,4000000,4000000,5000000,5000000];
export const STORAGE_CAPACITY=[0,1500,3000,6000,12000,25000,45000,100000,225000,450000,850000,1750000,2000000,3000000,4000000,4500000,5000000,5500000,6000000,6500000,7000000];
export const STORAGE_COSTS=[0,300,750,1500,3000,6000,12000,25000,50000,100000,250000,500000,1000000,1800000,2800000,3000000,4000000,5500000,8500000,12500000,18000000];
export const STORAGE_TIMES=[0,10,120,300,900,1800,3600,7200,10800,14400,18000,21600,43200,64800,86400,172800,259200,345600,367200,648000,950400];
export const MINE_COSTS=[0,150,300,700,1400,3000,7000,14000,28000,56000,75000,85000,170000,400000,800000,1200000,2000000,4200000,8500000];
export const MINE_TIMES=[0,5,15,60,120,300,900,1800,3600,5400,7200,10800,14400,18000,21600,36000,86400,172800,259200];
export const STORAGE_LEVEL_BY_CORE=[0,1,3,6,8,9,10,11,11,11,11,12,13,14,15,16,17,18,19,20];
export const MINE_LEVEL_BY_CORE=[0,1,4,6,8,10,10,11,12,12,13,14,15,15,16,16,17,17,18,18];
export const MINE_COUNT_BY_CORE=[0,1,2,3,4,5,6,6,6,7,7,7,7,7,7,7,7,7,7,7];
export const STORAGE_COUNT_BY_CORE=[0,1,1,2,2,2,2,2,3,4,4,4,4,4,4,4,4,4,4,4];
// Approximate post-2025 Home Village loot-eligible storage limits.
// TH1-18 percentages/caps follow publicly documented client 18.600.3;
// TH19 uses conservative TH18 cap pending updated published game data.
export const STORAGE_LOOT_PCT=[0,.20,.20,.20,.20,.20,.20,.18,.16,.14,.14,.14,.14,.14,.14,.14,.14,.14,.14,.14];
export const GOLD_LOOT_CAP=[0,200000,200000,200000,200000,200000,200000,360000,480000,560000,595000,700000,980000,1260000,1400000,1540000,1610000,1680000,1750000,1750000];
export const SHADOW_LOOT_PCT=[0,0,0,0,0,0,0,.06,.06,.05,.05,.05,.05,.05,.05,.05,.05,.05,.05,.05];
export const SHADOW_LOOT_CAP=[0,0,0,0,0,0,0,2000,2400,4700,5000,5500,6000,7500,8700,9200,9500,9800,10100,10100];
export const MAGIC_SHIELD_MS=8*60*60*1000;
export const RAID_COOLDOWN_MS=4*60*60*1000;
export const NEW_VILLAGE_GRACE_MS=6*60*60*1000;
export const LOOT_CART_FRACTION=.20;
export const RESOURCE_GLYPH={gold:'◆',aether:'◈',shadow:'☾',crystal:'✦'};
export function storageCapacity(level){return STORAGE_CAPACITY[Math.min(20,Math.max(1,level))];}
export function currencyOf(type){
 if(type==='builderhut')return 'crystal';
 if(['goldmine','goldvault','shadowwell','shadowvault','barracks','camp','archive','spellworks','sanctuary','guardian','menagerie','squadforge','siegeworkshop'].includes(type))return 'aether';
 return 'gold';
}
// A purchasable upgrade always fits within four fully upgraded storages and the
// stronghold's own native storage. This mirrors the Home Village storage gate.
export function maxLevelFor(type,tier){
 tier=Math.max(1,Math.min(19,Math.floor(tier)));
 if(type==='hearth')return 19;
 if(type==='builderhut')return 1;
 if(type==='sanctuary')return Math.max(0,tier-6);
 if(type==='menagerie')return PET_HOUSE_CAP_BY_TH[tier]||0;
 if(type==='squadforge')return tier>=8?Math.min(12,tier-7):0;
 if(type==='siegeworkshop')return SIEGE_WORKSHOP_LEVEL_CAP[tier]||0;
 if(type==='goldmine'||type==='well')return MINE_LEVEL_BY_CORE[tier];
 if(type==='goldvault'||type==='aethervault')return STORAGE_LEVEL_BY_CORE[tier];
 if(type==='wall')return Math.min(20,tier+1);
 const d=BUILDINGS[type];if(!d||tier<d.unlock)return 0;
 const archetypeCaps={sentry:23,ballista:22,ember:19,skyward:16,watchfire:15,prism:12,wardstone:10,stormspire:5,
 traps:12,barracks:19,camp:14,archive:17,spellworks:10,guardian:9,shadowwell:12,shadowvault:14};
 const top=archetypeCaps[type]||18;
 const budget=CORE_CAPACITY[tier]+STORAGE_COUNT_BY_CORE[tier]*storageCapacity(STORAGE_LEVEL_BY_CORE[tier]);
 let limit=Math.max(1,Math.floor(1+(top-1)*(tier-d.unlock+1)/Math.max(1,20-d.unlock)));
 while(limit>1&&buildCost(type,limit)>budget)limit--;
 return limit;
}
export const FMT = n => Math.round(n).toLocaleString('zh-TW');
export function buildingLimit(type,tier) {
  const d=BUILDINGS[type]; if(!d||tier<d.unlock)return 0;
  if(type==='hearth'||type==='archive')return 1;
  if(type==='builderhut')return 5;
  if(type==='wall')return Math.min(350,10+tier*18);
  if(type==='shadowwell')return Math.min(4,1+Math.floor((tier-7)/4));
  if(type==='shadowvault')return Math.min(3,1+Math.floor((tier-7)/5));
  if(type==='traps')return Math.min(30,3+(tier-3)*2);
  if(type==='goldmine'||type==='well')return MINE_COUNT_BY_CORE[tier];
  if(type==='goldvault'||type==='aethervault')return STORAGE_COUNT_BY_CORE[tier];
  if(type==='barracks')return tier>=8?2:1;
  if(type==='camp')return Math.min(4,1+Math.floor(tier/3));
  if(type==='prism')return Math.min(4,1+Math.floor((tier-7)/3));
  return Math.min(d.limit,1+Math.floor((tier-d.unlock)/2));
}
export function buildCost(type,level=1) {
  const d=BUILDINGS[type];if(!d)throw Error('未知建築 '+type);
  if(type==='builderhut')return [500,1000,2000][Math.min(2,Math.max(0,level-1))];
  let base;
  if(type==='hearth')base=CORE_COSTS[Math.min(19,Math.max(1,level))];
  else if(type==='menagerie')base=PET_HOUSE_COSTS[Math.min(12,Math.max(1,level))];
  else if(type==='squadforge')base=SQUAD_FORGE_COSTS[Math.min(12,Math.max(1,level))];
  else if(type==='siegeworkshop')base=SIEGE_WORKSHOP_COSTS[Math.min(9,Math.max(1,level))];
  else if(type==='goldmine'||type==='well')base=MINE_COSTS[Math.min(18,Math.max(1,level))];
  else if(type==='goldvault'||type==='aethervault')base=STORAGE_COSTS[Math.min(20,Math.max(1,level))];
  else base=d.price*Math.pow(1.5,Math.max(0,level-1));
  return Math.max(base===0?0:1,Math.round(base*ECONOMY_FACTOR));
}
export function buildTime(type,level=1) {
  if(type==='wall'||type==='builderhut')return 0;
  let base;
  if(type==='hearth')base=CORE_TIMES[Math.min(19,Math.max(1,level))];
  else if(type==='menagerie')base=PET_HOUSE_TIMES[Math.min(12,Math.max(1,level))];
  else if(type==='squadforge')base=SQUAD_FORGE_TIMES[Math.min(12,Math.max(1,level))];
  else if(type==='siegeworkshop')base=SIEGE_WORKSHOP_TIMES[Math.min(9,Math.max(1,level))];
  else if(type==='goldmine'||type==='well')base=MINE_TIMES[Math.min(18,Math.max(1,level))];
  else if(type==='goldvault'||type==='aethervault')base=STORAGE_TIMES[Math.min(20,Math.max(1,level))];
  else base=Math.min(950400,60*Math.pow(1.65,level-1));
  return Math.max(base===0?0:1,Math.ceil(base*ECONOMY_FACTOR));
}
export function unitStats(type,level=1) {
  const d=TROOPS[type],mult=1+0.19*(level-1);
  return {...d,hp:Math.round(d.hp*mult),damage:Math.round(d.damage*mult),heal:Math.round((d.heal||0)*mult)};
}

export function researchCost(level){return Math.round((600*level*level)*ECONOMY_FACTOR);}
export function researchTime(level){return Math.ceil((60+45*level)*ECONOMY_FACTOR);}
export function heroCost(level){return Math.round((1200*Math.pow(1.48,Math.max(0,level-1)))*ECONOMY_FACTOR);}
export function heroTime(level){return Math.ceil(Math.min(43200,90*Math.pow(1.6,Math.max(0,level-1)))*ECONOMY_FACTOR);}

// Original in-game achievements provide enough premium currency to earn additional builders.
export const ACHIEVEMENTS=[
 {id:'apprentice',name:'初代城主',desc:'主堡達到 2 級',metric:'core',goal:2,crystal:60},
 {id:'pioneer',name:'高地開拓',desc:'建造 12 座建築',metric:'buildings',goal:12,crystal:85},
 {id:'battle1',name:'初次凱旋',desc:'獲得第一次遠征勝利',metric:'wins',goal:1,crystal:120},
 {id:'stronghold5',name:'山嶺要塞',desc:'主堡達到 5 級',metric:'core',goal:5,crystal:145},
 {id:'builder',name:'工匠之友',desc:'建造 20 座建築',metric:'buildings',goal:20,crystal:180},
 {id:'battle10',name:'百戰先鋒',desc:'完成 10 場勝利',metric:'wins',goal:10,crystal:270},
 {id:'stronghold9',name:'雷火之門',desc:'主堡達到 9 級',metric:'core',goal:9,crystal:425},
 {id:'warrior',name:'遠征不息',desc:'贏得 30 場遠征',metric:'wins',goal:30,crystal:560},
 {id:'stronghold13',name:'岩峰霸主',desc:'主堡達到 13 級',metric:'core',goal:13,crystal:740},
 {id:'stronghold19',name:'霧嶺傳奇',desc:'主堡達到 19 級',metric:'core',goal:19,crystal:1250}
];
