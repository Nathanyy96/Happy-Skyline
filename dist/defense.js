/* City defense: authoritative crews, routed units, a separate AI treasury and custody. */
(function(root){'use strict';
if(typeof require==='function'&&!root.BayfrontPopulation)require('./population.js');
const {GameCity,Simulation,door,front,edge}=root.BayfrontSimulation,F=root.BayfrontFine,M=root.BayfrontMunicipal,O=root.BayfrontOperations,CAT=root.Bayfront.CAT;
const TYPES={recon:{name:'無人偵查車',cost:1800,hp:55,range:0,damage:0,crew:1,speed:3.5,ammo:0,unmanned:true,recon:100},drone:{name:'無人偵察機',cost:2600,hp:35,range:0,damage:0,crew:1,speed:6,ammo:0,unmanned:true,air:true,recon:150},troopcarrier:{name:'裝甲運兵車',cost:2800,hp:170,range:10,damage:6,crew:1,speed:3,ammo:50,transport:true,troopCapacity:8,projectile:'mg_burst',splash:1.5,travelTime:.3,salvo:3},infantry:{name:'步兵巡邏隊',cost:350,hp:45,range:7,damage:5,crew:1,speed:1.1,ammo:40,projectile:'rifle',travelTime:.22,salvo:2,spread:1.1},patrol:{name:'警用攔截車',cost:900,hp:65,range:10,damage:6,crew:1,speed:3.2,ammo:50,police:true,projectile:'mg_burst',travelTime:.25,salvo:2},armored:{name:'輪式裝甲運兵車',cost:2400,hp:160,range:14,damage:10,crew:2,speed:2.5,ammo:60,transport:true,projectile:'autocannon',travelTime:.4,splash:2,spread:.8},tank:{name:'主力坦克',cost:4200,hp:240,range:20,damage:24,crew:2,speed:1.8,ammo:24,projectile:'tank_shell',travelTime:.65,splash:4.5,spread:.5,impact:'heavy'},assault:{name:'步兵戰車',cost:3000,hp:180,range:16,damage:16,crew:2,speed:2.2,ammo:40,projectile:'autocannon',travelTime:.45,splash:2.5,spread:.7},aa:{airPriority:true,projectile:'aa_shell',name:'自行防空炮車',cost:3300,hp:130,range:35,damage:28,crew:2,speed:2,ammo:32,antiAir:true,travelTime:.5,splash:3.5,flak:true},missile:{airPriority:true,antiAir:true,projectile:'guided_missile',fireInterval:7,ammoType:'missiles',name:'防空飛彈裝甲車',cost:5500,hp:100,range:55,damage:40,crew:2,speed:1.7,ammo:10,travelTime:1.2,splash:4,homing:true,impact:'heavy'},helicopter:{antiAir:true,projectile:'helicopter_rocket',name:'裝甲直升機',cost:6500,hp:110,range:24,damage:18,crew:2,speed:5,ammo:35,air:true,travelTime:.8,splash:3,salvo:4,spread:2.2},transport:{name:'軍用運輸卡車',cost:1400,hp:80,range:5,damage:2,crew:1,speed:2.7,ammo:20,transport:true,projectile:'mg_burst',travelTime:.25},stinger:{name:'單兵刺針小組',cost:800,hp:40,range:18,damage:70,crew:1,speed:1.2,ammo:8,foot:true,antiAir:true,airPriority:true,armorPierce:true,projectile:'stinger_missile',travelTime:.9,splash:2,homing:true},mortar:{name:'迫擊炮班',cost:1200,hp:50,range:14,damage:14,crew:1,speed:1.1,ammo:24,foot:true,projectile:'mortar_shell',travelTime:.8,splash:3,spread:1,incendiary:true},sam:{name:'機動防空飛彈陣地',cost:6800,hp:120,range:70,damage:55,crew:3,speed:1.5,ammo:8,ammoType:'missiles',airPriority:true,antiAir:true,projectile:'guided_missile',fireInterval:8,travelTime:1.6,splash:5,homing:true,impact:'heavy'},mlrs:{name:'多管火箭炮車',cost:5200,hp:130,range:42,damage:13,crew:2,speed:2,ammo:36,projectile:'mlrs_rocket',travelTime:.9,splash:5,salvo:6,spread:3,impact:'heavy',incendiary:true},howitzer:{name:'自走榴彈炮',cost:4800,hp:150,range:46,damage:34,crew:3,speed:1.6,ammo:20,projectile:'tank_shell',travelTime:1.1,splash:6,spread:1.2,impact:'heavy',incendiary:true},lighttank:{name:'輕型坦克',cost:2600,hp:150,range:16,damage:15,crew:2,speed:2.4,ammo:32,projectile:'autocannon',travelTime:.5,splash:3,spread:.7},heavytank:{name:'重型坦克',cost:6500,hp:340,range:22,damage:34,crew:3,speed:1.4,ammo:28,projectile:'tank_shell',travelTime:.7,splash:5.5,spread:.5,impact:'heavy',armorPierce:true},atgm:{name:'反坦克飛彈車',cost:3600,hp:110,range:30,damage:38,crew:2,speed:2,ammo:12,projectile:'guided_missile',travelTime:1.1,splash:3,homing:true,armorPierce:true},engineer:{name:'裝甲工兵車',cost:2200,hp:140,range:8,damage:4,crew:2,speed:2.2,ammo:20,support:'repair',projectile:'mg_burst',travelTime:.3},supplywagon:{name:'野戰補給車',cost:1600,hp:90,range:4,damage:0,crew:1,speed:2.6,ammo:0,transport:true,support:'supply',cargo:60,cargoMissiles:6},medicwagon:{name:'野戰救護車',cost:2000,hp:90,range:0,damage:0,crew:1,speed:2.8,ammo:0,support:'medic'},radar:{name:'防空雷達車',cost:2800,hp:100,range:0,damage:0,crew:2,speed:2,ammo:0,support:'radar',recon:200},fighter:{name:'空優戰鬥機',cost:7800,hp:90,range:40,damage:30,crew:1,speed:9,ammo:20,air:true,antiAir:true,airPriority:true,projectile:'aam_missile',travelTime:.8,splash:3,homing:true},bomber:{name:'轟炸機',cost:8500,hp:160,range:30,damage:60,crew:2,speed:6,ammo:8,air:true,projectile:'heavy_bomb',travelTime:1.4,splash:8,salvo:2,spread:2,impact:'heavy',incendiary:true},gunship:{name:'攻擊直升機·霹靂',cost:7200,hp:130,range:26,damage:22,crew:2,speed:5.5,ammo:40,air:true,antiAir:true,projectile:'helicopter_rocket',travelTime:.8,splash:3.5,salvo:4,spread:2},scoutheli:{name:'偵察直升機',cost:3200,hp:60,range:0,damage:0,crew:1,speed:7,ammo:0,air:true,recon:170},transportheli:{name:'運輸直升機',cost:4500,hp:120,range:8,damage:4,crew:1,speed:6,ammo:20,air:true,transport:true,troopCapacity:6,projectile:'mg_burst',travelTime:.3},heavyheli:{name:'重型運輸直升機',cost:6800,hp:180,range:8,damage:4,crew:2,speed:4.5,ammo:30,air:true,transport:true,troopCapacity:12,projectile:'mg_burst',travelTime:.3},paraplane:{name:'傘兵運輸機',cost:6000,hp:140,range:10,damage:6,crew:2,speed:8,ammo:20,air:true,transport:true,troopCapacity:10,recon:60,projectile:'mg_burst',travelTime:.4},sniper:{name:'狙擊小組',cost:1000,hp:35,range:12,damage:30,crew:1,speed:1.2,ammo:10,foot:true,projectile:'sniper_shot',travelTime:.3,spread:.15,armorPierce:true},spaag:{name:'雙管高射炮車',cost:2600,hp:110,range:24,damage:14,crew:2,speed:2.2,ammo:48,airPriority:true,antiAir:true,projectile:'aa_shell',travelTime:.4,splash:2.5,flak:true},cruise:{name:'巡航飛彈發射車',cost:7500,hp:100,range:60,damage:70,crew:3,speed:1.4,ammo:6,ammoType:'missiles',projectile:'guided_missile',fireInterval:9,travelTime:1.8,splash:7,homing:true,impact:'heavy',emp:true},scoutcar:{name:'偵察裝甲車',cost:1500,hp:70,range:8,damage:5,crew:1,speed:3.6,ammo:30,recon:120,projectile:'mg_burst',travelTime:.25},jammer:{name:'電子干擾車',cost:3000,hp:100,range:0,damage:0,crew:2,speed:2,ammo:0,support:'jammer',recon:60},mortarcarrier:{name:'迫擊炮車',cost:2000,hp:110,range:18,damage:18,crew:2,speed:2.2,ammo:30,projectile:'mortar_shell',travelTime:.9,splash:4,spread:1.2,incendiary:true},
// Extra airframes: a heavy gunship, a dedicated anti-tank helicopter, an armed scout,
// a medevac helicopter and a slung-load supply helicopter all fly and fight differently.
heavygunship:{name:'重型攻擊直升機',cost:9400,hp:180,range:28,damage:30,crew:3,speed:5,ammo:36,air:true,antiAir:true,projectile:'helicopter_rocket',travelTime:.8,splash:4,salvo:6,spread:2,impact:'heavy'},
atgmheli:{name:'反裝甲直升機',cost:7800,hp:120,range:30,damage:44,crew:2,speed:5.4,ammo:10,ammoType:'missiles',air:true,projectile:'guided_missile',travelTime:1.1,splash:3,homing:true,armorPierce:true},
armedscout:{name:'武裝偵察直升機',cost:4200,hp:85,range:18,damage:12,crew:1,speed:6.5,ammo:24,air:true,recon:150,projectile:'helicopter_rocket',travelTime:.7,splash:2,salvo:2,spread:1.6},
medevacheli:{name:'醫療後送直升機',cost:5400,hp:120,range:0,damage:0,crew:2,speed:7,ammo:0,air:true,transport:true,support:'medic',evac:6},
supplyheli:{name:'吊掛補給直升機',cost:5000,hp:130,range:0,damage:0,crew:2,speed:6.5,ammo:0,air:true,transport:true,support:'supply',cargo:64,cargoMissiles:10},
// More armour: a turretless tank destroyer, a tracked carrier and a light protected patrol vehicle.
tankdestroyer:{name:'驅逐戰車',cost:4800,hp:210,range:24,damage:40,crew:2,speed:2,ammo:18,projectile:'tank_shell',travelTime:.7,splash:4,spread:.4,armorPierce:true,impact:'heavy'},
trackedapc:{name:'履帶裝甲運兵車',cost:3200,hp:220,range:12,damage:8,crew:2,speed:2.4,ammo:60,transport:true,troopCapacity:6,projectile:'mg_burst',travelTime:.3,salvo:3},
mrap:{name:'防雷裝甲車',cost:1900,hp:120,range:9,damage:6,crew:1,speed:3.4,ammo:40,transport:true,troopCapacity:4,projectile:'mg_burst',travelTime:.25,salvo:2},
missiletruck:{name:'戰術飛彈車',cost:8200,hp:110,range:72,damage:62,crew:3,speed:1.6,ammo:4,ammoType:'missiles',projectile:'guided_missile',fireInterval:11,travelTime:1.7,splash:7,homing:true,impact:'heavy',emp:true},
// Logistics and rescue columns: they carry real ammunition and evacuate real battlefield casualties.
ammotruck:{name:'彈藥補給車',cost:2000,hp:130,range:0,damage:0,crew:1,speed:3,ammo:0,transport:true,support:'supply',cargo:80,cargoMissiles:12},
recoverytruck:{name:'裝甲救濟車',cost:2600,hp:190,range:0,damage:0,crew:2,speed:2.4,ammo:0,support:'repair'},
medevactruck:{name:'裝甲救護車',cost:2800,hp:150,range:0,damage:0,crew:2,speed:3.2,ammo:0,transport:true,support:'medic',evac:4},
rescueteam:{name:'戰場救援小組',cost:800,hp:45,range:0,damage:0,crew:1,speed:1.3,ammo:0,foot:true,support:'medic',evac:2},
command:{name:'指揮通訊車',cost:5800,hp:150,range:10,damage:6,crew:3,speed:2.8,ammo:40,transport:true,troopCapacity:2,support:'command',recon:170,projectile:'mg_burst',travelTime:.25,salvo:2},
interceptor:{name:'高空攔截戰鬥機',cost:9200,hp:100,range:45,damage:60,crew:1,speed:11,ammo:16,air:true,antiAir:true,airPriority:true,airOnly:true,projectile:'aam_missile',travelTime:.7,splash:3,homing:true},
ucav:{name:'武裝無人攻擊機',cost:4800,hp:60,range:32,damage:38,crew:1,speed:8,ammo:8,air:true,unmanned:true,antiAir:true,projectile:'ag_missile',travelTime:1,splash:3,homing:true,armorPierce:true},
f16:{name:'F-16 戰隼',cost:12000,hp:110,range:42,damage:45,crew:1,speed:10,ammo:16,air:true,antiAir:true,airPriority:true,projectile:'aam_missile',travelTime:.8,splash:4,homing:true,armorPierce:true},
f35:{name:'F-35 閃電',cost:16000,hp:100,range:50,damage:70,crew:1,speed:10.5,ammo:10,air:true,antiAir:true,airPriority:true,projectile:'aam_missile',travelTime:.8,splash:5,homing:true,armorPierce:true,recon:80},
a10:{name:'A-10 雷霆',cost:11000,hp:200,range:30,damage:55,crew:1,speed:6.5,ammo:24,air:true,antiAir:true,projectile:'a10_burst',travelTime:.9,splash:5,salvo:4,spread:1.2,armorPierce:true,impact:'heavy'}};
const newUnits={
 abrams:{name:'M1A2 艾布蘭主戰坦克',cost:8500,hp:390,range:29,damage:56,crew:3,speed:2,ammo:24,projectile:'tank_shell',armorPierce:true,travelTime:.7,impact:'heavy'},
 leopard:{name:'豹 2A7 主戰坦克',cost:8100,hp:335,range:32,damage:51,crew:3,speed:2.5,ammo:26,projectile:'tank_shell',armorPierce:true,travelTime:.6,spread:.2},
 t90:{name:'T-90M 主戰坦克',cost:7000,hp:300,range:36,damage:48,crew:3,speed:2.3,ammo:12,ammoType:'missiles',projectile:'guided_missile',armorPierce:true,homing:true,travelTime:1.1},
 patriot:{name:'愛國者長程防空飛彈車',cost:10300,hp:135,range:78,damage:82,crew:3,speed:1.8,ammo:8,ammoType:'missiles',antiAir:true,airPriority:true,airOnly:true,projectile:'aam_missile',homing:true,travelTime:1.25,fireInterval:6},
 coastalMissile:{name:'岸防反艦飛彈車',cost:8800,hp:145,range:100,damage:92,crew:3,speed:2,ammo:6,ammoType:'missiles',navalOnly:true,armorPierce:true,projectile:'guided_missile',homing:true,travelTime:1.7,fireInterval:8},
 precisionMissile:{name:'遠程精準對地飛彈車',cost:9700,hp:120,range:100,damage:96,crew:3,speed:1.6,ammo:4,ammoType:'missiles',armorPierce:true,projectile:'ag_missile',homing:true,travelTime:2,fireInterval:12,splash:8,impact:'heavy'},
 apache:{name:'AH-64 阿帕契攻擊直升機',cost:10500,hp:155,range:42,damage:54,crew:2,speed:6,ammo:12,ammoType:'missiles',air:true,projectile:'ag_missile',homing:true,armorPierce:true,travelTime:1.1},
 blackhawk:{name:'UH-60 黑鷹運輸直升機',cost:6800,hp:150,range:14,damage:8,crew:2,speed:7,ammo:30,air:true,transport:true,troopCapacity:8,projectile:'mg_burst',travelTime:.3},
 chinook:{name:'CH-47 契努克重型運輸直升機',cost:8200,hp:210,range:12,damage:6,crew:3,speed:5.8,ammo:32,air:true,transport:true,troopCapacity:16,projectile:'mg_burst',travelTime:.3},
 f15:{name:'F-15E 打擊鷹',cost:14400,hp:160,range:55,damage:68,crew:2,speed:10.8,ammo:14,air:true,antiAir:true,armorPierce:true,projectile:'ag_missile',homing:true,travelTime:1.1,splash:5},
 rafale:{name:'飆風多用途戰鬥機',cost:13600,hp:125,range:58,damage:57,crew:1,speed:11,ammo:16,air:true,antiAir:true,airPriority:true,projectile:'aam_missile',homing:true,travelTime:.8},
 su35:{name:'Su-35 制空戰鬥機',cost:15400,hp:145,range:70,damage:66,crew:1,speed:11.5,ammo:14,air:true,antiAir:true,airPriority:true,airOnly:true,projectile:'aam_missile',homing:true,travelTime:1},
 patrolBoat:{name:'河川巡邏艇',cost:4200,hp:130,range:38,damage:13,crew:2,speed:6,ammo:55,naval:true,recon:85,projectile:'mg_burst',travelTime:.4,salvo:2},
 missileBoat:{name:'飛彈快艇',cost:8700,hp:205,range:82,damage:72,crew:3,speed:5.5,ammo:8,ammoType:'missiles',naval:true,armorPierce:true,projectile:'guided_missile',homing:true,travelTime:1.5,fireInterval:7},
 arleighBurke:{name:'阿利・伯克級飛彈驅逐艦',navalRole:'艦隊護航，優先攔截戰機',cost:24800,hp:445,range:90,damage:63,crew:5,speed:4.6,ammo:16,ammoType:'missiles',naval:true,escort:true,antiAir:true,airPriority:true,projectile:'guided_missile',homing:true,travelTime:1.25,fireInterval:5},
 zumwalt:{name:'朱瓦特級驅逐艦',navalRole:'對艦與岸上部隊火力支援',cost:27200,hp:480,range:84,damage:82,crew:5,speed:4.2,ammo:12,ammoType:'missiles',naval:true,projectile:'guided_missile',homing:true,armorPierce:true,splash:4,travelTime:1.6,fireInterval:7},
 ticonderoga:{name:'提康德羅加級飛彈巡洋艦',navalRole:'遠程防空與水面護航',cost:31000,hp:540,range:105,damage:72,crew:6,speed:3.9,ammo:18,ammoType:'missiles',naval:true,escort:true,antiAir:true,airPriority:true,projectile:'guided_missile',homing:true,travelTime:1.55,fireInterval:6},
 independence:{name:'獨立級濱海戰鬥艦',navalRole:'高速巡防與近程對艦',cost:13200,hp:285,range:52,damage:30,crew:4,speed:7,ammo:42,naval:true,navalOnly:true,projectile:'autocannon',travelTime:.55,fireInterval:2.2},
 landingShip:{name:'戰車登陸艦',cost:15200,hp:390,range:28,damage:15,crew:4,speed:3.6,ammo:35,naval:true,landingCapacity:6,projectile:'mg_burst',travelTime:.4},
 riverFrigate:{name:'河防巡防艦',cost:12800,hp:340,range:68,damage:43,crew:4,speed:4,ammo:28,naval:true,antiAir:true,projectile:'tank_shell',travelTime:.9,splash:4,impact:'heavy'}
};
Object.assign(TYPES,newUnits);
F.LOTS.navalbase=[27,16];
CAT.navalbase={name:'河防海軍基地',group:'defense',cost:7600,staff:[12,0,0],use:[4,2,2],upkeep:70,desc:'讓受訓船員從西側河岸部署巡邏艇、飛彈快艇、巡防艦與戰車登陸艦。點選艦艇可指定河道內的防守位置。'};
M.PUBLIC?.add('navalbase');
for(const [type,name,size,cost,staff,use,upkeep,education]of [
 ['academy','軍警專業學校',[20,18],5000,2,[6,4,4],80,2],['barracks','軍營與裝甲車庫',[26,22],6500,24,[8,5,5],100,1],['securitypost','邊境警戒站',[12,12],1800,2,[2,1,1],35,0],['detention','戰俘拘留與談判中心',[18,16],3200,3,[4,3,3],65,1],['arsenal','軍需彈藥庫',[16,14],6000,3,[12,8,6],80,1]]){
 F.LOTS[type]=size;CAT[type]={name,group:'defense',cost,staff:[staff,0,0],use,upkeep,minEducation:education,desc:type==='academy'?'成年人實際到校，由到班教官授課；完成四堂警察或軍事專業課程取得職業資格。':type==='barracks'?'合格軍人到班後編組，支付部署費才取得實體單位；地面部隊沿合法道路行進。':type==='securitypost'?'到班警戒員發現接近邊境的敵軍，提早發布警報並自動派遣防衛單位。':type==='arsenal'?'到班軍需員消耗實際送達的工業品生產砲彈，並改裝飛彈；軍營彈藥庫與前線只接受實體補給車運送的彈藥，彈藥歸零即停止射擊。':'合格人員接收實際押送抵達的俘虜，提供拘留與交換談判。'};
 M.PUBLIC?.add(type);
}
const round=n=>Math.round(n*100)/100,dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),open=l=>l&&!l.construction&&!l.municipalClosed;
function fundNeighbor(sim,s){const link=sim.city.s.roads.find(r=>r.id===sim.city.s.development?.port?.roadId);if(link&&link.a.y===link.b.y){const dy=link.a.y-(s.neighbor.linkY??80);if(dy){for(const r of s.neighbor.roads){r.a.y+=dy;r.b.y+=dy;}for(const l of s.neighbor.buildings)l.y+=dy;s.neighbor.base.y+=dy;s.neighbor.bounds.y+=dy;}s.neighbor.linkY=link.a.y;}if(!s.neighbor.funded&&sim.city.s.development){const amount=Math.min(60000,sim.city.s.development.externalCash);sim.city.s.development.externalCash=round(sim.city.s.development.externalCash-amount);s.neighbor.cash=amount;s.neighbor.funded=true;}return s;}
function ensure(sim){if(sim.s.defense){const d0=sim.s.defense;d0.fields??=[];d0.nextField??=1;d0.drops??=[];d0.policy??={attacks:true,autoDefense:true,autoFields:true};d0.policy.autoFields??=true;return fundNeighbor(sim,d0);}
 const s=sim.s.defense={version:1,nextUnit:1,nextRaid:1,nextPrisoner:1,nextTick:0,nextAttack:sim.clock+420,warning:null,units:[],raids:[],prisoners:[],shots:[],fields:[],nextField:1,drops:[],trainingCompleted:0,policy:{attacks:true,autoDefense:true,autoFields:true},neighbor:{name:'西嶺市',cash:0,reserve:30,bounds:{x:-280,y:0,w:280,h:280},base:{x:-220,y:80},roads:[{a:{x:-250,y:80},b:{x:5,y:80},width:10},{a:{x:-180,y:30},b:{x:-180,y:220},width:6},{a:{x:-250,y:150},b:{x:-40,y:150},width:6}],buildings:[{type:'hall',x:-246,y:36,w:28,h:30},{type:'barracks',x:-246,y:87,w:34,h:28},{type:'highres',x:-160,y:38,w:22,h:30},{type:'highres',x:-126,y:38,w:22,h:30},{type:'office',x:-87,y:44,w:24,h:24},{type:'ind',x:-152,y:160,w:30,h:25},{type:'highres',x:-90,y:166,w:20,h:25}],lastEconomy:sim.clock,recruitProgress:0},events:[]};
 fundNeighbor(sim,s);
 // Existing officers keep their career; new applicants need professional training.
 for(const p of sim.s.people)if(sim.lot(p.jobId)?.type==='police'){p.securityCertificates??={};p.securityCertificates.police=true;p.securityCredentialOrigin??='既有警員資歷';}
 return s;
}
function log(sim,type,detail={}){const s=ensure(sim);s.events.push({time:sim.clock,type,...detail});if(s.events.length>120)s.events.shift();sim.log(type,null,detail);}
function eligibleForJob(p,l,sim){if(!l||p.deceased||p.combatWound||p.ageYears!=null&&(p.ageYears<18||p.ageYears>=65))return false;if(l.type==='police'){if(p.securityCertificates?.police)return true;try{if(sim&&root.BayfrontMode&&root.BayfrontMode.get(sim.city)==='city')return (p.education||0)>=1;}catch(e){}return false;}if(l.type==='barracks'||l.type==='navalbase')return !!p.securityCertificates?.military&&!p.veteran;return true;}
function actor(sim,u){return u.vehicleId?sim.car(u.vehicleId):sim.person(u.personId);}
function spend(sim,amount,label,detail={}){amount=round(amount);const s=ensure(sim),u=detail.unitId&&s.units.find(u=>u.id===detail.unitId),military=s.budgetPaying||u&&u.side==='player'&&!TYPES[u.kind].police&&s.budget;if(military){if(!s.budget||s.budget.balance+1e-6<amount)return false;s.budget.balance=round(s.budget.balance-amount);s.budget.spent=round(s.budget.spent+amount);sim.city.s.development.externalCash=round(sim.city.s.development.externalCash+amount);log(sim,'MilitaryBudgetSpent',{amount,label,...detail});return true;}if(sim.city.s.funds+1e-6<amount)return false;sim.city.s.funds=round(sim.city.s.funds-amount);sim.city.s.development.externalCash=round(sim.city.s.development.externalCash+amount);if(label==='防衛單位部署'){const m=M.ensure(sim.city);m.capitalSpent=round((m.capitalSpent||0)+amount);m.ledger.push({time:sim.clock,kind:'capital',amount,label,...detail});}else M.entry(sim.city,amount,'expense',label,detail);return true;}
function newUnit(sim,kind,side,point,crewIds,depotId=null){const s=ensure(sim),spec=TYPES[kind],u={id:'D'+s.nextUnit++,kind,side,depotId,crewIds,hp:spec.hp,ammo:spec.ammo,state:'READY',mission:'guard',nextShot:0,cash:0,altitude:0,airborne:false};if(spec.air&&!spec.unmanned)u.flightQualified=false;
 if(spec.support==='supply'){u.cargo=spec.cargo||60;u.cargoMissiles=spec.cargoMissiles||6;}if(spec.support==='medic')u.evacuated=0;
 if(kind==='infantry'||spec.foot){u.personId=crewIds[0];const p=sim.person(u.personId);p.defenseUnitId=u.id;p.state='DEFENSE_DUTY';p.x=point.x;p.y=point.y;}
 else{const c={id:sim.s.nextVehicle++,role:'defense',defenseUnitId:u.id,modelKey:kind,state:'DEFENSE_IDLE',x:point.x,y:point.y,heading:0,route:[],index:0,d:0,driver:crewIds[0],personId:crewIds[0],length:kind==='patrol'?2.8:4.5,maxSpeed:spec.speed,passengers:crewIds.slice(1)};u.vehicleId=c.id;sim.s.vehicles.push(c);}
 for(const id of crewIds){const p=sim.person(id);p.defenseUnitId=u.id;delete p.reorganizingFromUnit;delete p.timer;delete p.timerAction;p.state=spec.unmanned?'DEFENSE_REMOTE':(kind==='infantry'||spec.foot)?'DEFENSE_DUTY':'IN_DEFENSE_VEHICLE';}
 s.units.push(u);return u;
}
GameCity.prototype.deployDefenseUnit=function(depotId,kind,reserve=false){const sim=this.sim,l=sim.lot(depotId),spec=TYPES[kind],s=ensure(sim);if(!spec||!open(l)||(spec.police?l.type!=='police':spec.naval?l.type!=='navalbase':l.type!=='barracks'))return {ok:false,reason:'請選擇對應的軍營、海軍基地或警察局'};if(s.units.filter(u=>u.side==='player'&&!GONER.includes(u.state)).length>=Math.max(24,sim.city.s.lots.filter(l=>l.type==='barracks'&&open(l)).length*Object.keys(TYPES).filter(k=>!TYPES[k].police).length+sim.city.s.lots.filter(l=>l.type==='police').length))return {ok:false,reason:'目前軍警設施的編隊容量已滿'};
 if(!spec.police&&root.BayfrontMode?.get(this)==='city')return {ok:false,reason:'請先切換為戰爭模式'};
 if(spec.air&&newUnits[kind]&&!sim.city.s.lots.some(q=>q.type==='airbase'&&open(q)))return {ok:false,reason:'需先有營運中的軍用機場'};
 const dock=spec.naval?root.BayfrontTerrain.riverBerth(l):null;
 if(spec.naval&&!root.BayfrontTerrain.inRiver(this.s,dock.x,dock.y))return {ok:false,reason:'海軍基地沒有可用河道船席'};
 if(spec.naval&&s.units.filter(u=>u.depotId===l.id&&TYPES[u.kind].naval&&!GONER.includes(u.state)).length>=3)return {ok:false,reason:'這座基地的三個艦艇席位已滿'};
 const people=sim.s.people.filter(p=>(reserve?p.reserveBaseId===l.id&&p.state==='MILITARY_RESERVE_READY':p.jobId===l.id&&p.state==='WORKING'&&!p.reserveBaseId)&&!p.defenseUnitId&&!p.civicTaskId&&!p.patrolTask&&!p.safetyTask&&!p.opsTask&&!p.serviceIncidentId&&!p.veteran&&p.securityCertificates?.[spec.police?'police':'military']&&root.BayfrontPopulation.canWork(p));if(people.length<spec.crew)return {ok:false,reason:'需 '+spec.crew+' 位已受訓且實際到班的可用人員'};const at=F.local(l,l.w-2,l.h-2),routes=people.slice(0,spec.crew).map(p=>sim.plan(p,at,'walk',[l.id],'defense-board'));if(routes.some(r=>!r))return {ok:false,reason:'人員無法步行到車庫'};const costMult=(root.BayfrontResearch?root.BayfrontResearch.militaryModifiers(sim.city).cost:1)*(sim.city.s.lots.some(q=>q.type==='motorpool'&&open(q))?.7:1);if(!spend(sim,round(spec.cost*costMult),'防衛單位部署',{lotId:l.id,unitKind:kind}))return {ok:false,reason:'市庫不足'};
 const u=newUnit(sim,kind,'player',dock||at,people.slice(0,spec.crew).map(p=>p.id),l.id);u.state='BOARDING';if(reserve)u.reserveMuster=true;u.boarded=[];for(let i=0;i<spec.crew;i++){const p=people[i];if(routes[i][0]){p.x=routes[i][0].points[0].x;p.y=routes[i][0].points[0].y;}sim.start(p,routes[i],'WALK_DEFENSE_BOARD','defense_board');}log(sim,'DefenseUnitDeployed',{unitId:u.id,kind,depotId});return {ok:true,unit:u};};
function reloadDockedWarships(sim,s){
 for(const u of s.units){
  const spec=TYPES[u.kind];
  if(!spec.navalRole||u.side!=='player'||u.state!=='READY'||u.ammo>=spec.ammo)continue;
  const dock=sim.lot(u.depotId),a=actor(sim,u);
  if(!open(dock)||!a||dist(a,root.BayfrontTerrain.riverBerth(dock))>2)continue;
  const need=spec.ammo-u.ammo,price=need*(spec.ammoType==='missiles'?35:4);
  if(spend(sim,price,'艦艇返港補彈',{unitId:u.id}))u.ammo=spec.ammo;
 }
}
GameCity.prototype.returnWarshipToDock=function(id){
 const sim=this.sim,u=ensure(sim).units.find(unit=>unit.id===id&&unit.side==='player');
 const dock=u&&sim.lot(u.depotId);
 if(!u||!TYPES[u.kind].navalRole||!open(dock))return {ok:false,reason:'艦艇沒有可用的原屬海軍基地'};
 const result=this.orderDefenseUnit(id,root.BayfrontTerrain.riverBerth(dock));
 if(result.ok)u.mission='naval-return';
 return result;
};
function routeUnit(sim,u,goal,done,ignore=[]){const a=actor(sim,u);if(!a)return false;const spec=TYPES[u.kind];const foot=u.kind==='infantry'||spec.foot;let route;if(spec.air){u.airborne=true;route=[edge([a,goal],'car','defense-flight:'+u.id)];}else if(spec.naval){const path=root.BayfrontTerrain.riverRoute(sim.city.s,a,goal);if(path)route=[edge(path,'car','river-navy:'+u.id)];}else{
 const parked=sim.lot(u.parkLotId);
 if(parked){
  const bounds=F.bounds(parked);
  if(a.x>=bounds.x-1&&a.x<=bounds.x+bounds.w+1&&a.y>=bounds.y-1&&a.y<=bounds.y+bounds.h+1)ignore=[parked.id,...ignore];
 }
 route=sim.plan(a,goal,foot?'walk':'car',[u.depotId,...ignore].filter(Boolean),'defense:'+u.id);
}if(!route&&u.side==='player'&&!spec.police&&!spec.air&&!spec.naval)route=sim.emergencyRoute(a,goal,foot?'walk':'car');
 if(!route)return false;u.state='MOVING';a.replanGoal=goal;a.accessLots=[u.depotId,...ignore].filter(Boolean);sim.start(a,route,u.vehicleId?'RESPONDING':'WALK_DEFENSE',done);return true;}
GameCity.prototype.orderDefenseUnit=function(id,goal){const u=ensure(this.sim).units.find(u=>u.id===id&&u.side==='player');if(!u||!ACTIVEW.includes(u.state)||u.prisonerId)return {ok:false,reason:'單位目前無法接受移動命令'};if(!Number.isFinite(goal.x)||!Number.isFinite(goal.y))return {ok:false,reason:'目的地座標無效'};
 if(TYPES[u.kind].naval){
  if(!root.BayfrontTerrain.inRiver(this.s,goal.x,goal.y))return {ok:false,reason:'艦艇只能航行在河道內'};
 }else if(u.landedAcrossRiver&&goal.x<=root.BayfrontTerrain.RIVER.west&&goal.x>=-280&&goal.y>=0&&goal.y<=280){
  const a=actor(this.sim,u),route=root.BayfrontWar.worldRoute(this.sim,a,goal,u.vehicleId?'car':'walk');
  if(!route)return {ok:false,reason:'登陸點與指定位置未接通'};
  u.state='MOVING';u.mission='guard';u.guardPoint={...goal};
  this.sim.start(a,route,u.vehicleId?'RESPONDING':'WALK_DEFENSE','defense_guard');
  return {ok:true};
 }else if(goal.x<0||goal.y<0||goal.x>=this.s.n||goal.y>=this.s.n)return {ok:false,reason:'目的地需位於玩家城市'};if(!routeUnit(this.sim,u,goal,'defense_guard'))return {ok:false,reason:'找不到合法通路'};u.mission='guard';u.guardPoint={...goal};return {ok:true};};
GameCity.prototype.retireDefenseUnit=function(id){const u=ensure(this.sim).units.find(u=>u.id===id&&u.side==='player');if(!u||!ACTIVEW.includes(u.state)||u.prisonerId)return {ok:false,reason:'此單位正在執行不可中斷的任務'};const l=this.sim.lot(u.depotId);if(!l||!routeUnit(this.sim,u,TYPES[u.kind].naval?root.BayfrontTerrain.riverBerth(l):F.local(l,l.w-2,l.h-2),'defense_retire',[l.id]))return {ok:false,reason:'找不到返回基地的通路'};u.mission='retire';return {ok:true};};
GameCity.prototype.setDefensePolicy=function(key,value){if(!['attacks','autoDefense','autoFields','airPatrol'].includes(key))return false;ensure(this.sim).policy[key]=!!value;return true;};
GameCity.prototype.setAcademyCourse=function(id,course){const l=this.sim.lot(id);if(l?.type!=='academy'||!['auto','police','military'].includes(course))return false;l.academyCourse=course;return true;};
function lessonReturn(sim,p){const route=sim.plan(p,door(sim.lot(p.homeId)),'walk',[p.homeId,p.defenseTraining?.lotId].filter(Boolean));if(route)sim.start(p,route,'WALK_DEFENSE_TRAINING_HOME','defense_training_home');else p.state='DEFENSE_TRAINING_WAIT_ROUTE';}
const courseDuration=course=>course==='military'?25:40;
function training(sim,dt){const s=ensure(sim);for(const p of sim.s.people){if(p.state!=='DEFENSE_CLASS')continue;const t=p.defenseTraining,l=sim.lot(t?.lotId);if(!open(l)){lessonReturn(sim,p);continue;}if(!O.staff(sim,l).length||Math.min(...Object.values(O.op(l).utility))<.1)continue;t.remaining-=dt*(root.BayfrontResearch?root.BayfrontResearch.militaryModifiers(sim.city).training:1);if(t.remaining>0)continue;p.securityCredits??={};p.securityCredits[t.course]=(p.securityCredits[t.course]||0)+1;O.op(l).served++;if(p.securityCredits[t.course]>=4){p.securityCertificates??={};p.securityCertificates[t.course]=true;p.securityCredentialOrigin='本市軍警學校完成四堂課程';s.trainingCompleted++;if(root.BayfrontResearch)root.BayfrontResearch.grant(sim.city,'military',12);log(sim,'SecurityGraduate',{personId:p.id,course:t.course,lotId:l.id});lessonReturn(sim,p);}else{t.remaining=courseDuration(t.course);log(sim,'SecurityLessonCompleted',{personId:p.id,course:t.course,credits:p.securityCredits[t.course],lotId:l.id});}}
 if(sim.clock<(s.nextTraining||0))return;s.nextTraining=sim.clock+5;
 // A displaced civilian trip must not hold a training seat indefinitely.
 for(const p of sim.s.people){
  if(!p.defenseTraining)continue;
  const arrival=p.pendingWalk?.done||p.onArrival;
  if(!['DEFENSE_CLASS','DEFENSE_TRAINING_WAIT_ROUTE'].includes(p.state)&&arrival!=='defense_class'&&arrival!=='defense_training_home')delete p.defenseTraining;
 }
 for(const l of sim.city.s.lots.filter(l=>l.type==='academy'&&open(l)&&sim.s.people.some(p=>p.jobId===l.id&&!p.deceased&&(p.education||0)>=2&&root.BayfrontPopulation.canWork(p)))){const requested=l.academyCourse||'auto',policeJobs=sim.city.s.lots.filter(q=>q.type==='police'&&open(q)).reduce((n,q)=>n+(CAT.police.staff||[]).reduce((a,b)=>a+b,0),0),policeTrained=sim.s.people.filter(p=>!p.external&&!p.deceased&&(p.securityCertificates?.police||p.defenseTraining?.course==='police')).length,militaryJobs=sim.city.s.lots.filter(q=>['barracks','navalbase'].includes(q.type)&&open(q)).reduce((n,q)=>n+(CAT[q.type].staff||[]).reduce((a,b)=>a+b,0)+(q.type==='barracks'&&root.BayfrontMode?.get(sim.city)==='war'?4:0),0),militaryTrained=sim.s.people.filter(p=>!p.external&&!p.deceased&&(p.securityCertificates?.military||p.defenseTraining?.course==='military')).length,policeGap=Math.max(0,policeJobs-policeTrained),militaryGap=Math.max(0,militaryJobs-militaryTrained);if(requested==='auto'&&!policeGap&&!militaryGap)continue;const course=requested==='auto'?(militaryGap&&(!policeGap||militaryGap/militaryJobs>=policeGap/policeJobs)?'military':'police'):requested,count=sim.s.people.filter(p=>p.defenseTraining?.lotId===l.id).length;if(count>=8)continue;const candidates=sim.s.people.filter(p=>!p.external&&!p.deceased&&p.settled&&p.ageYears>=18&&p.ageYears<65&&(p.education||0)>=1&&p.jobId!==l.id&&p.state==='HOME'&&!p.activity&&!p.serviceVisit&&!p.parkTrip&&!p.defenseTraining&&!p.reserveBaseId&&!p.defenseUnitId&&!p.securityCertificates?.[course]&&sim.clock>=(p.nextSecurityClass||0));candidates.sort((a,b)=>(!!a.jobId)-(!!b.jobId)||a.id-b.id);for(const p of candidates.slice(0,8-count)){const route=sim.plan(p,door(l),'walk',[p.homeId,l.id]);if(!route)continue;p.defenseTraining={lotId:l.id,course,remaining:courseDuration(course)};sim.start(p,route,'WALK_DEFENSE_SCHOOL','defense_class');log(sim,'SecurityTrainingDeparted',{personId:p.id,lotId:l.id,course});}}
}
function createRaid(sim,test=false){if(root.BayfrontNeighbor)return root.BayfrontNeighbor.prepareRaid(sim,test);return {ok:false,reason:'鄰城尚未建立實際設施、受訓人員與現役部隊，無法出兵'};}
GameCity.prototype.testDefenseRaid=function(){return createRaid(this.sim,true);};
function launchRaid(sim,r){if(root.BayfrontNeighbor&&r.existingForce)return root.BayfrontNeighbor.launchRaid(sim,r);r.state='CANCELED';r.reason='舊襲擊缺少實際現役部隊，已取消';}
function enemyReturn(sim,u){if(root.BayfrontNeighbor)return root.BayfrontNeighbor.armyReturn(sim,u);const s=ensure(sim),a=actor(sim,u),port=sim.city.s.development.port;if(!a||!port)return;const target=sim.lot(s.raids.find(r=>r.id===u.raidId)?.targetId),route=TYPES[u.kind].air?[]:sim.plan(a,port.exit,(u.kind==='infantry'||TYPES[u.kind].foot)?'walk':'car',[target?.id].filter(Boolean),'enemy-return');if(route===null){u.state='WAIT_ROUTE';u.mission='return';return;}u.state='MOVING';u.mission='return';const start=TYPES[u.kind].air?a:port.exit;sim.start(a,[...route,edge([start,{x:s.neighbor.base.x,y:port.exit.y}],(u.kind==='infantry'||TYPES[u.kind].foot)?'walk':'car','neighbor-retreat')],u.vehicleId?'DRIVING_RETURN':'WALK_DEFENSE','defense_enemy_home');}
function unloadTroops(sim,u,damaged=false,landing=null){const a=landing||actor(sim,u);for(const id of u.troopUnitIds||[]){const t=ensure(sim).units.find(v=>v.id===id),p=t&&actor(sim,t);if(!t||!p||t.transportUnitId!==u.id)continue;delete t.transportUnitId;if(t.hp<=0||p.deceased)continue;if(t.campaignId)delete t.neighborTarget;p.x=a.x;p.y=a.y;p.state=t.vehicleId?'DEFENSE_IDLE':'DEFENSE_DUTY';t.state='READY';if(damaged)applyCombatDamage(sim,t,TYPES[t.kind].hp*.5);}u.troopUnitIds=[];}
const ARMOR_HUNTERS=new Set(['mortar','mortarcarrier','mlrs','howitzer','bomber','cruise','gunship','helicopter','atgm','sniper','stinger','sam','missile','missiletruck','atgmheli','ucav','f16','f35','a10']);
function isFootUnit(u){return u.kind==='infantry'||!!(TYPES[u.kind]&&TYPES[u.kind].foot);}
function isArmorUnit(u){const t=TYPES[u.kind];return !!t&&!t.foot&&u.kind!=='infantry'&&!t.air&&!t.naval&&!t.police&&!t.support&&(t.damage||0)>=8;}
function escortCount(sim,u,a,range,pool){let n=0;const r2=range*range;for(const v of pool||ensure(sim).units){if(v===u||v.side!==u.side||v.hp<=0||GONE3.includes(v.state))continue;const t=TYPES[v.kind];if(!t||t.police)continue;if((t.damage||0)<=0&&!t.troopCapacity)continue;const va=actor(sim,v);if(!va)continue;const dx=va.x-a.x,dy=va.y-a.y;if(dx*dx+dy*dy<=r2)n++;}return n;}
function mountUp(sim,u,a){let best=null,bd=64;for(const c of ensure(sim).units){if(c.side!==u.side||c===u||!TYPES[c.kind].troopCapacity||c.hp<=0)continue;if(!BOARD2.includes(c.state))continue;if((u.raidId||null)!==(c.raidId||null))continue;if((u.campaignId||null)!==(c.campaignId||null))continue;if(u.prisonerId||c.prisonerId)continue;const seated=(c.troopUnitIds||[]).length+(c.boardingTroopIds||[]).length;if(seated>=TYPES[c.kind].troopCapacity)continue;const ca=actor(sim,c);if(!ca)continue;const d=Math.hypot(ca.x-a.x,ca.y-a.y);if(d<bd){bd=d;best=c;}}return best&&boardTroop(sim,best,u);}
function fallbackFoot(sim,u,a){if(sim.clock<(u.nextFallback||0))return false;const f=(()=>{let best=null,bd=Infinity;for(const v of ensure(sim).units){if(v===u||v.side!==u.side||v.hp<=0||GONE3.includes(v.state))continue;const t=TYPES[v.kind];if(!t||t.police)continue;const at=actor(sim,v);if(!at)continue;const dx=at.x-a.x,dy=at.y-a.y,d2=dx*dx+dy*dy;if(d2>3600)continue;if(d2<bd){bd=d2;best={v,at};}}return best;})();let goal=null;if(f)goal={x:f.at.x,y:f.at.y};else if(u.side==='player'){const base=sim.lot(u.depotId);if(base)goal=front(base);}if(!goal&&u.side==='neighbor'&&root.BayfrontNeighbor){const n=root.BayfrontNeighbor.ensure(sim),base=n.buildings.find(l=>l.id===u.neighborBaseId&&l.integrity>0)||n.buildings.find(l=>l.type==='barracks'&&l.integrity>0);if(base)goal=root.BayfrontFine.local(base,base.w-2,base.h-2);}if(!goal)return false;u.nextFallback=sim.clock+8;u.avoidArmorUntil=sim.clock+20;u.targetUnitId=null;u.fallbackResume={raid:u.raidId||null,campaign:u.campaignId||null,mission:u.mission||'guard',target:u.neighborTarget||null};if(u.side==='neighbor'&&root.BayfrontNeighbor&&root.BayfrontNeighbor.path){const route=root.BayfrontNeighbor.path(sim,a,goal,(u.kind==='infantry'||TYPES[u.kind].foot)?'walk':'car',[u.neighborBaseId].filter(Boolean));if(!route)return false;u.state='MOVING';sim.start(a,route,u.vehicleId?'RESPONDING':'WALK_DEFENSE','defense_fallback');return true;}return routeUnit(sim,u,goal,'defense_fallback');}
function boardTroop(sim,carrier,t){if(!TYPES[carrier.kind].troopCapacity||t.kind!=='infantry'||t.transportUnitId||carrier.side!==t.side||!IDLE2.includes(t.state)||!BOARD2.includes(carrier.state))return false;const seated=(carrier.troopUnitIds||[]).length+(carrier.boardingTroopIds||[]).length;if(seated>=TYPES[carrier.kind].troopCapacity||carrier.boardingTroopIds?.includes(t.id))return false;const a=actor(sim,carrier),p=actor(sim,t);if(!a||!p||dist(a,p)>8)return false;const ignore=[carrier.depotId,t.depotId].filter(Boolean),path=root.BayfrontWar?root.BayfrontWar.worldRoute(sim,p,a,'walk',ignore):sim.plan(p,a,'walk',ignore);if(!path)return false;carrier.boardingTroopIds??=[];carrier.boardingTroopIds.push(t.id);carrier.state='BOARDING_TROOPS';t.boardingCarrierId=carrier.id;t.state='BOARDING_TRANSPORT';sim.start(p,path,'WALK_TROOP_BOARD','defense_troop_board');return true;}
function stop(sim,u,state){const a=actor(sim,u);sim.free(a);a.route=[];a.index=0;a.velocity=0;a.onArrival=null;delete a.timer;delete a.timerAction;a.state=u.vehicleId?'DEFENSE_IDLE':'DEFENSE_DUTY';u.state=state;}
function casualtyTotals(sim,side){const s=ensure(sim);s.casualties??={player:{killed:0,wounded:0,unitsLost:0},neighbor:{killed:0,wounded:0,unitsLost:0}};return s.casualties[side];}
function raidTouch(sim,u){const s=ensure(sim);let r=u.raidId?s.raids.find(x=>x.id===u.raidId):null;if(!r)r=s.raids.find(x=>x.state==='WARNING'||x.state==='ACTIVE');if(!r)return null;if(u.side==='neighbor')r.lost=(r.lost||0)+1;else r.playerLost=(r.playerLost||0)+1;return r;}
function raidReport(sim,r){const lot=sim.lot(r.targetId),deployed=r.deployed||0,lost=r.lost||0,looted=Math.round(r.looted||0),bombed=r.bombed||0,elapsed=Math.max(0,Math.round(sim.clock-(r.createdAt??sim.clock))),outcome=!deployed?'CANCELED':(lost*2>=deployed||(!looted&&!bombed))?'REPELLED':'BREACHED';return {id:r.id,closedAt:Math.round(sim.clock),elapsed,targetId:r.targetId||null,targetType:lot?lot.type:null,deployed,lost,mines:r.mines||0,bombed,looted,playerLost:r.playerLost||0,outcome};}
function combatDeath(sim,p,u,at){if(!p||p.combatDeath)return;sim.free(p);p.route=[];p.index=0;p.d=0;p.onArrival=null;p.velocity=0;delete p.timer;delete p.timerAction;delete p.recoveryAt;if(p.jobId!=null)p.previousJobId=p.jobId;p.jobId=null;p.neighborJob=null;p.worker=false;p.deceased=true;p.health=0;p.defenseUnitId=null;p.state='DECEASED';p.x=at.x;p.y=at.y;p.combatDeath={time:sim.clock,unitId:u.id,side:u.side,kind:u.kind};casualtyTotals(sim,u.side).killed++;log(sim,'CombatPersonnelKilled',{personId:p.id,unitId:u.id,side:u.side,unitKind:u.kind});}
function resolveCombatLosses(sim,u,at){if(u.casualtiesResolved)return;u.casualtiesResolved=true;u.losses={killed:[],wounded:[]};const crew=u.crewIds.map(id=>sim.person(id)).filter(p=>p&&!p.deceased),fatal=u.destroyedInAir?crew.length:Math.floor(crew.length/2);casualtyTotals(sim,u.side).unitsLost++;for(let i=0;i<crew.length;i++){const p=crew[i];if(i<fatal){combatDeath(sim,p,u,at);u.losses.killed.push(p.id);}else{p.health=Math.min(p.health??100,20);p.combatWound={time:sim.clock,unitId:u.id,side:u.side};u.losses.wounded.push(p.id);casualtyTotals(sim,u.side).wounded++;log(sim,'CombatPersonnelWounded',{personId:p.id,unitId:u.id,side:u.side});}}}
function requestCombatMedical(sim,p,u,at){p.medicalPause={state:'HOME'};p.state='MEDICAL_WAITING';delete p.timer;delete p.timerAction;delete p.recoveryAt;const home=sim.lot(p.homeId)||sim.lot(u.depotId);if(!home){p.stoppedFor='戰傷待救援，尚無可用安置地點';return;}const t=sim.newCivicTask('ambulance',home.id,p.id);t.scenePoint=sim.network.nearby(at,'car',18,1)[0]||{x:at.x,y:at.y};t.accessLots=[home.id,u.depotId].filter(Boolean);t.combatUnitId=u.id;p.medicalTaskId=t.id;}
function crewNeeded(u){const spec=TYPES[u.kind];return Math.max(1,spec&&!spec.unmanned?spec.crew||1:1);}
function crewShortfall(sim,u){const ids=u.crewIds||[];if(ids.length<crewNeeded(u))return true;let ok=true;for(const id of ids){const p=sim.person(id);if(!p||p.deceased){ok=false;continue;}if(!p.defenseUnitId)p.defenseUnitId=u.id;else if(p.defenseUnitId!==u.id)ok=false;}return !ok;}
function abandonUnit(sim,u){if(u.state==='DISABLED')return;const at=actor(sim,u);if(!at)return;stop(sim,u,'DISABLED');if(TYPES[u.kind].air){u.airborne=false;u.altitude=0;}if(u.vehicleId!=null){const car=sim.s.vehicles.find(v=>v.id===u.vehicleId);if(car)car.state='DEFENSE_DISABLED';}for(const id of u.crewIds||[]){const p=sim.person(id);if(!p||p.deceased)continue;if(p.defenseUnitId===u.id)p.defenseUnitId=null;p.state=u.side==='neighbor'?'NEIGHBOR_HOME':'DEFENSE_RECOVERY';p.recoveryAt=sim.clock+10;}u.crewIds=[];u.abandonedNoCrew=true;log(sim,'UnitAbandonedNoCrew',{unitId:u.id,kind:u.kind,side:u.side});}
function disable(sim,u){if(u.state==='DISABLED')return;raidTouch(sim,u);const a=actor(sim,u);if(!a)return;if(TYPES[u.kind].air&&u.altitude>.01){if(u.hp<=0)u.destroyedInAir=true;stop(sim,u,'EMERGENCY_LANDING');u.airborne=false;return;}const at={x:a.x,y:a.y};if(TYPES[u.kind].naval){const river=root.BayfrontTerrain.RIVER;at.x=u.side==='neighbor'?river.west-3:river.east+3;}unloadTroops(sim,u,u.hp<=0,TYPES[u.kind].naval?at:null);stop(sim,u,'DISABLED');if(TYPES[u.kind].unmanned){a.state='DEFENSE_DISABLED';if(!u.casualtiesResolved){u.casualtiesResolved=true;casualtyTotals(sim,u.side).unitsLost++;u.losses={killed:[],wounded:[]};}for(const id of u.crewIds){const p=sim.person(id);if(!p||p.deceased)continue;p.defenseUnitId=null;p.state=u.side==='neighbor'?'NEIGHBOR_HOME':'DEFENSE_RECOVERY';p.recoveryAt=sim.clock+10;}log(sim,'UnmannedUnitLost',{unitId:u.id});return;}if(u.vehicleId)a.state='DEFENSE_DISABLED';if(u.hp<=0)resolveCombatLosses(sim,u,at);const survivors=u.crewIds.map(id=>sim.person(id)).filter(p=>p&&!p.deceased);
if(u.side==='neighbor'){if(survivors.length){const s=ensure(sim),prisoner={id:'P'+s.nextPrisoner++,unitId:u.id,crewIds:survivors.map(p=>p.id),state:'WAITING_ESCORT',x:at.x,y:at.y,cash:u.cash};u.cash=0;s.prisoners.push(prisoner);for(const person of survivors){person.defenseUnitId=null;person.neighborJob=null;person.state='DEFENSE_SURRENDERED';person.x=at.x;person.y=at.y;}log(sim,'EnemyUnitSurrendered',{unitId:u.id,prisonerId:prisoner.id});}return;}
if(u.prisonerId){const prisoner=ensure(sim).prisoners.find(p=>p.id===u.prisonerId);if(prisoner){prisoner.x=at.x;prisoner.y=at.y;prisoner.state='WAITING_ESCORT';if(prisoner.exchangeEscrow){ensure(sim).neighbor.cash=round(ensure(sim).neighbor.cash+prisoner.exchangeEscrow);prisoner.exchangeEscrow=0;}delete prisoner.escortId;delete prisoner.jailId;}u.prisonerId=null;}
const medics=ensure(sim).units.filter(v=>v.side==='player'&&v!==u&&v.hp>0&&TYPES[v.kind].support==='medic'&&(TYPES[v.kind].evac||0)>0&&ACTIVE3.includes(v.state)).map(v=>({v,a:actor(sim,v)})).filter(x=>x.a&&dist(x.a,at)<=MEDIC_REACH);
for(const p of survivors){p.defenseUnitId=null;p.x=at.x;p.y=at.y;if(p.combatWound){const medic=medics.find(m=>(m.v.evacUsed||0)<(TYPES[m.v.kind].evac||0));if(medic){medic.v.evacUsed=(medic.v.evacUsed||0)+1;medic.v.evacuated=(medic.v.evacuated||0)+1;p.health=Math.max(p.health||0,45);p.combatWound={...p.combatWound,evacuatedAt:sim.clock+60,medicId:medic.v.id,unitId:u.id};delete p.medicalPause;delete p.medicalTaskId;p.state='DEFENSE_RECOVERY';p.recoveryAt=sim.clock+60;spend(sim,60,'戰傷後送醫療',{unitId:medic.v.id});log(sim,'FieldCasualtiesEvacuated',{personId:p.id,unitId:u.id,medicId:medic.v.id});}else requestCombatMedical(sim,p,u,at);}else{p.state='DEFENSE_RECOVERY';p.recoveryAt=sim.clock+90;}}log(sim,'DefenseUnitDisabled',{unitId:u.id});}
function applyCombatDamage(sim,u,amount,opts={}){if(!u||u.hp<=0||!Number.isFinite(amount)||amount<=0)return 0;const at=actor(sim,u),cover=opts.armorPierce?0:(at?coverFor(sim,u,at):0),raw=amount*(1-cover),damage=Math.min(u.hp,raw);if(cover>0)u.coverUsed=(u.coverUsed||0)+1;u.hp-=damage;if(u.hp<=0)disable(sim,u);return damage;}

function custody(sim){const s=ensure(sim);for(const p of s.prisoners.filter(p=>p.state==='WAITING_ESCORT')){const jail=sim.city.s.lots.find(l=>l.type==='detention'&&open(l)&&O.staff(sim,l).length&&s.prisoners.filter(p=>p.jailId===l.id&&!['RELEASED'].includes(p.state)).length<8);if(!jail)continue;const escort=s.units.filter(u=>u.side==='player'&&(TYPES[u.kind].transport||TYPES[u.kind].police)&&FIGHT2.includes(u.state)&&!u.prisonerId).sort((a,b)=>dist(actor(sim,a),p)-dist(actor(sim,b),p))[0];if(!escort)continue;if(!routeUnit(sim,escort,p,'defense_pickup'))continue;escort.prisonerId=p.id;escort.jailId=jail.id;escort.mission='capture';p.state='ESCORT_EN_ROUTE';p.escortId=escort.id;p.jailId=jail.id;}}
GameCity.prototype.negotiatePrisoners=function(){const sim=this.sim,s=ensure(sim),prisoners=s.prisoners.filter(p=>p.state==='DETAINED');if(!prisoners.length)return {ok:false,reason:'必須先把俘虜實際押送至有人員的拘留中心'};let count=0;for(const p of prisoners){const u=s.units.find(u=>u.id===p.escortId),a=u&&actor(sim,u),jail=sim.lot(p.jailId),port=root.BayfrontNeighbor?root.BayfrontNeighbor.cityGate(sim):this.s.development.port;if(!u||u.state!=='READY'||!open(jail)||!O.staff(sim,jail).length||!port)continue;const route=sim.plan(a,port.exit,'car',[jail.id,u.depotId],'prisoner-exchange');if(!route)continue;const agreed=Math.min(s.neighbor.cash,100*p.crewIds.length);if(agreed<50)continue;s.neighbor.cash=round(s.neighbor.cash-agreed);p.exchangeEscrow=agreed;p.state='RELEASING';u.prisonerId=p.id;u.mission='exchange';u.state='MOVING';sim.start(a,[...route,edge([port.exit,(root.BayfrontNeighbor?port.exit:{x:-25,y:port.exit.y})],'car','prisoner-border')],'DRIVING_RETURN','defense_exchange');count++;log(sim,'PrisonerExchangeAgreed',{prisonerId:p.id,agreed});}const poor=s.neighbor.cash<50;return {ok:count>0,reason:count?'交換已談妥，需實際運送至邊境才入帳':poor?'鄰城現金不足（'+Math.floor(s.neighbor.cash)+'），請等其稅收或出口入帳後再談判':'押送車或人員尚未就緒',count};};
GameCity.prototype.escortPrisoners=function(){const sim=this.sim,s=ensure(sim),waiting=()=>s.prisoners.filter(p=>p.state==='WAITING_ESCORT').length,before=waiting(),escorts=s.units.filter(u=>u.side==='player'&&(TYPES[u.kind].transport||TYPES[u.kind].police)&&FIGHT2.includes(u.state)&&!u.prisonerId).length,jails=this.s.lots.filter(l=>l.type==='detention'&&open(l)&&O.staff(sim,l).length).length;if(!jails)return {ok:false,reason:'需先建造拘留中心並有實際到班員工'};if(!before)return {ok:false,reason:'目前沒有等待押送的俘虜'};if(!escorts)return {ok:false,reason:'需有可出動的裝甲運兵車、運輸卡車或警用攔截車'};custody(sim);const after=waiting();return {ok:after<before,waiting:after,escorts,reason:after<before?'已派出押送車前往俘虜位置':'押送車輛正在執勤或俘虜已在押送途中'};};
const world=Simulation.prototype.updateWorld,step=Simulation.prototype.step,arrive=Simulation.prototype.arrive,view=Simulation.prototype.view;
// City-hall gendarmerie: military-school graduates keep a permanent guard detail at the
// hall, patrol the block and spare the barracks from detaching combat crews for the hall.
const HALL_GUARD_POSTS=4,HALL_GUARD_PRIVATE_JOBS=new Set(['com','food','entertainment','ind','foodfactory','heavy','tech','office','farm','orchard','livestock','autofactory','cardealer']);
function guardDetail(l){return l.guardDetail??={posts:HALL_GUARD_POSTS,ids:[],hiredAt:null,patrols:0,shots:0,crimeSuppressed:0};}
function hallGuards(sim,hall){const l=hall||sim.city.s.lots.find(l=>l.type==='hall'&&open(l));const d=l?.guardDetail;if(!d)return [];return d.ids.map(id=>sim.person(id)).filter(p=>p&&!p.deceased&&!p.combatWound&&p.jobId===l.id&&p.hallGuard===l.id);}
function hallGuardCount(sim,hall){return hallGuards(sim,hall).length;}
function veteranCount(sim){return sim.s.people.filter(p=>p.veteran&&!p.deceased&&!p.external).length;}
function gendarmerie(sim){const s=ensure(sim);if(sim.clock<(s.nextGuardCheck||0))return;s.nextGuardCheck=sim.clock+5;
 for(const p of sim.s.people)if(p.hallGuard){const h=sim.lot(p.hallGuard);if(!h||h.type!=='hall'||p.deceased){if(!p.deceased){p.jobId=null;p.nextDeparture=sim.clock;}delete p.hallGuard;}else if(p.jobId!==p.hallGuard)delete p.hallGuard;}
 for(const l of sim.city.s.lots.filter(l=>l.type==='hall'&&open(l))){const d=guardDetail(l);d.posts=HALL_GUARD_POSTS;d.ids=d.ids.filter(id=>{const p=sim.person(id);if(!p||p.deceased)return false;if(p.jobId===l.id&&p.hallGuard===l.id)return true;delete p.hallGuard;return false;});if(d.ids.length>=d.posts)continue;
  const pool=sim.s.people.filter(p=>!p.external&&!p.deceased&&!p.combatWound&&!p.defenseUnitId&&!p.hallGuard&&!p.veteran&&p.securityCertificates?.military&&(!root.BayfrontPopulation||root.BayfrontPopulation.canWork(p))&&(p.ageYears==null||p.ageYears>=18));
  const ranked=pool.map(p=>{const job=sim.lot(p.jobId),privateJob=job&&HALL_GUARD_PRIVATE_JOBS.has(job.type);return {p,rank:p.jobId==null?(p.veteran?0:1):privateJob?2:9};}).filter(x=>x.rank<9).sort((a,b)=>a.rank-b.rank||dist(door(l),a.p)-dist(door(l),b.p)).map(x=>x.p);
  for(const p of ranked){if(d.ids.length>=d.posts)break;const previousJobId=p.jobId;p.jobId=l.id;p.hallGuard=l.id;p.guardPatrolAt=sim.clock+8+(p.id%9);if(p.state==='HOME')p.nextDeparture=Math.min(p.nextDeparture??sim.clock,sim.clock+2);d.ids.push(p.id);d.hiredAt??=sim.clock;log(sim,'GendarmerieHired',{hallId:l.id,personId:p.id,previousJobId});}
 }
}
function guardTick(sim){const s=ensure(sim);if(sim.clock<(s.nextGuardTick||0))return;s.nextGuardTick=sim.clock+2;
 for(const l of sim.city.s.lots.filter(l=>l.type==='hall'&&open(l))){const guards=hallGuards(sim,l);if(!guards.length)continue;const d=guardDetail(l),center=front(l);let suppressed=0;
  for(const other of sim.city.s.lots){if(other===l||!other.civic||!(other.civic.crime>0))continue;if(dist(front(other),center)>26)continue;const before=other.civic.crime;other.civic.crime=Math.max(0,before-.18*guards.length);suppressed+=before-other.civic.crime;}
  d.crimeSuppressed=Math.round((d.crimeSuppressed+(suppressed||0))*100)/100;
  const enemies=sim.s.defense.units.filter(u=>u.side==='neighbor'&&u.hp>0&&!GONE2.includes(u.state)&&dist(actor(sim,u),center)<20);
  if(enemies.length){const guard=guards[d.shots%guards.length],target=enemies[0],at=actor(sim,target);if(at){d.shots++;d.patrols++;s.shots.push({projectile:'rifle',targetId:target.id,damage:4,applied:false,id:'gendarmerie:'+l.id+':'+d.shots,from:{x:center.x,y:center.y,height:2},to:{x:at.x,y:at.y,height:1.4},air:false,targetAir:false,kind:'gendarmerie',firedAt:sim.clock,hitAt:sim.clock+.2});if(!d.lastLogAt||sim.clock-d.lastLogAt>20){d.lastLogAt=sim.clock;log(sim,'GendarmerieEngaged',{hallId:l.id,guardId:guard.id,targetId:target.id});}}}
 }
}
function magazineFor(l){if(l?.type!=='barracks')return null;return l.magazine??={ammo:0,missiles:0,rations:0,capacity:{ammo:240,missiles:24,rations:60}};}
function arsenalStock(l){if(!l||!['arsenal','gunfactory'].includes(l.type))return null;const o=O.op(l);o.stock.ammo??=0;o.stock.missiles??=0;o.stock.rations??=0;return o.stock;}
function arsenalLots(sim){return sim.city.s.lots.filter(l=>l.type==='arsenal'&&open(l));}
function munitionsLots(sim){return sim.city.s.lots.filter(l=>open(l)&&['arsenal','gunfactory'].includes(l.type));}
const FACTORY_AMMO_PRICE=10;
function availableMunitions(sim,lot,type){
 const stock=arsenalStock(lot)?.[type]||0;
 if(lot.type!=='gunfactory'||!lot.company)return stock;
 const balance=ensure(sim).budget?.balance||0;
 return Math.min(stock,Math.floor(balance/FACTORY_AMMO_PRICE));
}
function drawMunitions(sim,lot,type,requested){
 if(!open(lot))return 0;
 const amount=round(Math.min(requested,availableMunitions(sim,lot,type)));
 if(amount<=0)return 0;
 if(lot.type==='gunfactory'&&lot.company){
  const budget=ensure(sim).budget,cost=round(amount*FACTORY_AMMO_PRICE);
  budget.balance=round(budget.balance-cost);
  budget.spent=round(budget.spent+cost);
  lot.company.cash=round(lot.company.cash+cost);
  log(sim,'FactoryMunitionsPurchased',{lotId:lot.id,amount,cost});
 }
 const stock=arsenalStock(lot);
 stock[type]=round(stock[type]-amount);
 if(lot.type==='gunfactory')O.op(lot).munitionsIssued=round((O.op(lot).munitionsIssued||0)+amount);
 return amount;
}
function nearestArsenal(sim,from,type='ammo',requireStock=true){let best=null,bestDistance=Infinity;for(const l of munitionsLots(sim)){if(requireStock&&availableMunitions(sim,l,type)<1)continue;const at=F.local(l,l.w-2,l.h-2),d=from?dist(from,at):0;if(d<bestDistance){best=l;bestDistance=d;}}return best;}
function arsenalTick(sim){const s=ensure(sim);if(sim.clock<(s.nextMunitions||0))return;s.nextMunitions=sim.clock+10;for(const l of arsenalLots(sim)){const o=O.op(l),stock=arsenalStock(l),crew=O.staff(sim,l);l.arsenal??={assembled:0,issued:0};if(!crew.length||Math.min(...Object.values(o.utility))<.1){l.arsenal.status=!crew.length?'等待軍需員到班':'水電未接通';continue;}if((o.inputs.goods||0)<2){const source=sim.city.s.lots.find(t=>t.id!==l.id&&open(t)&&(t.type==='ind'||t.type==='heavy')&&(O.op(t).stock.goods||0)>=2);if(!source){l.arsenal.status='等待工業品';continue;}const qty=Math.min(10,O.op(source).stock.goods);O.op(source).stock.goods=round(O.op(source).stock.goods-qty);o.inputs.goods=round((o.inputs.goods||0)+qty);l.arsenal.status='已接收本市工業品 '+qty;log(sim,'ArsenalGoodsDelivered',{lotId:l.id,sourceId:source.id,amount:qty});}const room=Math.min(12-stock.missiles,Math.floor(Math.max(0,stock.ammo-24)/4),crew.length);if(room<1)continue;stock.ammo=round(stock.ammo-room*4);stock.missiles=round(stock.missiles+room);l.arsenal.assembled+=room;log(sim,'MissilesAssembled',{lotId:l.id,amount:room,ammoLeft:stock.ammo});}}
Simulation.prototype.updateWorld=function(){world.call(this);ensure(this);};
Simulation.prototype.arrive=function(a){const done=a.onArrival;if(!done?.startsWith('defense_'))return arrive.call(this,a);a.onArrival=null;this.free(a);const s=ensure(this),u=s.units.find(u=>u.id===a.defenseUnitId),prisoner=u&&s.prisoners.find(p=>p.id===u.prisonerId);
 if(done==='defense_class'){a.state='DEFENSE_CLASS';return;}if(done==='defense_training_home'){a.state='HOME';a.nextDeparture=this.clock+15;a.nextSecurityClass=this.clock+30;delete a.defenseTraining;return;}
 if(!u)return;
 if(done==='defense_landing_board'){
  const ship=s.units.find(v=>v.id===u.boardingCarrierId);
  delete u.boardingCarrierId;stop(this,u,'READY');
  if(!ship)return;
  ship.boardingTroopIds=(ship.boardingTroopIds||[]).filter(id=>id!==u.id);
  if(ship.hp>0&&ship.state==='BOARDING_TROOPS'){
   (ship.troopUnitIds??=[]).push(u.id);
   u.transportUnitId=ship.id;u.state='TRANSPORTED';a.state=u.vehicleId?'STORED':'IN_TROOP_TRANSPORT';
   if(!ship.boardingTroopIds.length)ship.state='READY';
  }
  return;
 }
 if(done==='defense_landing'){
  const shore=u.landingShore,units=[...(u.troopUnitIds||[])];
  delete u.landingShore;stop(this,u,'READY');u.mission='guard';
  if(!shore)return;
  unloadTroops(this,u,false,shore);
  for(const id of units){const troop=s.units.find(v=>v.id===id);if(troop)troop.landedAcrossRiver=true;}
  log(this,'AmphibiousLanding',null,{unitId:u.id,troops:units,shore});
  return;
 }
 if(done==='defense_troop_board'){const c=ensure(this).units.find(v=>v.id===u.boardingCarrierId),at=c&&actor(this,c);delete u.boardingCarrierId;u.state='READY';a.state='DEFENSE_DUTY';if(c){c.boardingTroopIds=(c.boardingTroopIds||[]).filter(id=>id!==u.id);if(c.hp>0&&at&&dist(a,at)<=1&&(c.troopUnitIds||[]).length<TYPES[c.kind].troopCapacity){c.troopUnitIds??=[];c.troopUnitIds.push(u.id);u.transportUnitId=c.id;u.state='TRANSPORTED';a.state='IN_TROOP_TRANSPORT';}if(c.state==='BOARDING_TROOPS'&&!c.boardingTroopIds.length)c.state='READY';}return;}if(done==='defense_board'){u.boarded.push(a.id);a.state=TYPES[u.kind].unmanned?'DEFENSE_REMOTE':u.vehicleId?'IN_DEFENSE_VEHICLE':'DEFENSE_DUTY';if(u.boarded.length===u.crewIds.length){u.state='READY';log(this,'DefenseCrewReady',{unitId:u.id});if(u.side==='player'&&!TYPES[u.kind].naval&&(TYPES[u.kind]?.air||u.vehicleId)){const isAir=!!TYPES[u.kind]?.air,hang=isAir?(u.flightQualified===false?null:hangarFree(this)):parkFree(this);if(hang){if(isAir)u.hangarLotId=hang.id;else u.parkLotId=hang.id;u.mission='guard';u.guardPoint=null;if(routeUnit(this,u,F.local(hang,hang.w-2,hang.h-2),'defense_guard',[hang.id]))log(this,isAir?'AircraftHangared':'VehicleParked',{unitId:u.id,lotId:hang.id});}}}return;}
 stop(this,u,'READY');if(done==='defense_retire'){if(TYPES[u.kind].air&&u.altitude>.01){u.airborne=false;u.state='LANDING';a.onArrival='defense_retire';return;}u.state='RETIRED';if(u.vehicleId)a.state='STORED';for(const id of u.crewIds){const p=this.person(id);p.defenseUnitId=null;if(u.reorganizing)p.reorganizingFromUnit=u.id;if(!u.reorganizing){p.previousJobId=p.jobId;p.jobId=null;p.veteran=true;p.veteranSince=this.clock;p.veteranUnit=u.kind;p.nextDeparture=this.clock;delete p.guardPatrolAt;delete p.hallGuard;log(this,'VeteranReturnedToCivilianWork',{personId:p.id,unitId:u.id,previousJobId:p.previousJobId});}lessonReturn(this,p);}return;}if(done==='defense_guard'){if(u.mission==='naval-return')u.mission='guard';u.guardPoint={x:a.x,y:a.y};if(u&&TYPES[u.kind]?.air&&!TYPES[u.kind]?.unmanned&&u.flightQualified===false){const ab=this.city.s.lots.find(l=>l.type==='airbase'&&open(l)&&dist(a,F.local(l,l.w/2,l.h/2))<20);if(ab){u.flightQualified=true;u.flightPracticeAt=this.clock;log(this,'FlightSchoolQualified',{unitId:u.id,lotId:ab.id});}}}
if(done==='defense_air_rearm'){u.airborne=false;u.mission='air-rearm';u.nextPatrol=this.clock+18;return;}
if(done==='defense_air_patrol')return;
if(done==='defense_motorpool'){u.airborne=false;u.mission='motorpool-service';return;}
if(done==='defense_flight_school'&&u){u.airborne=false;u.flightQualified=true;u.flightPracticeAt=this.clock;u.nextPatrol=this.clock+6;u.guardPoint=null;u.mission='guard';log(this,'FlightSchoolQualified',{unitId:u.id});}if(done==='defense_fallback'){const r=u.fallbackResume;delete u.fallbackResume;if(r&&r.raid&&u.side==='neighbor'){const t=this.lot(s.raids.find(x=>x.id===r.raid)?.targetId);if(t&&routeUnit(this,u,front(t),'defense_raid_target',[t.id]))return;}if(r&&r.target&&u.side==='player'){try{if(this.city.attackNeighbor(u.id,r.target).ok)return;}catch(e){}}}
 if(done==='defense_raid_target'){u.state='LOOTING';u.lootUntil=this.clock+15;if(u.troopUnitIds?.length){const l=this.lot(s.raids.find(r=>r.id===u.raidId)?.targetId),troops=[...(u.troopUnitIds||[])];unloadTroops(this,u);if(l)for(const id of troops){const t=s.units.find(v=>v.id===id);if(t&&t.hp>0&&t.state==='READY')routeUnit(this,t,front(l),'defense_raid_target',[l.id]);}}}
 if(done==='defense_enemy_home'&&root.BayfrontNeighbor){root.BayfrontNeighbor.returned(this,u);return;}if(done==='defense_enemy_home'){s.neighbor.cash=round(s.neighbor.cash+u.cash);u.cash=0;u.state='EXITED';s.neighbor.reserve+=u.crewIds.length;a.state='OUTSIDE';for(const id of u.crewIds)this.person(id).state='OUTSIDE';log(this,'EnemyRaidReturned',{unitId:u.id});}
 if(done==='defense_pickup'&&prisoner){prisoner.state='IN_TRANSPORT';const jail=this.lot(u.jailId);if(!jail||!routeUnit(this,u,front(jail),'defense_detained',[jail.id])){u.state='WAIT_ROUTE';if(jail)u.pendingMission={goal:front(jail),done:'defense_detained',ignore:[jail.id]};return;}}
 if(done==='defense_detained'&&prisoner){prisoner.state='DETAINED';prisoner.x=a.x;prisoner.y=a.y;this.city.s.funds=round(this.city.s.funds+prisoner.cash);M.entry(this.city,prisoner.cash,'income','追回遭掠奪資金');prisoner.cash=0;u.prisonerId=null;u.mission='guard';for(const id of prisoner.crewIds){this.person(id).state='DEFENSE_DETAINED';this.person(id).x=a.x;this.person(id).y=a.y;}log(this,'PrisonersDetained',{prisonerId:prisoner.id,jailId:prisoner.jailId});}
 if(done==='defense_exchange'&&prisoner){this.city.s.funds=round(this.city.s.funds+prisoner.exchangeEscrow);M.entry(this.city,prisoner.exchangeEscrow,'income','戰俘交換協議');prisoner.exchangeEscrow=0;prisoner.state='RELEASED';s.neighbor.reserve+=prisoner.crewIds.length;for(const id of prisoner.crewIds){this.person(id).state='OUTSIDE';this.person(id).defenseUnitId=null;this.person(id).x=a.x;this.person(id).y=a.y;}u.prisonerId=null;u.mission='guard';log(this,'PrisonerExchangeCompleted',{prisonerId:prisoner.id});const depot=this.lot(u.depotId);if(depot)routeUnit(this,u,F.local(depot,depot.w-2,depot.h-2),'defense_guard',[depot.id]);}
};
const ACTIVE4=['READY','MOVING','ENGAGING','LOOTING'],ACTIVE3=['READY','MOVING','ENGAGING'],IDLE2=['READY','MOVING'],TARGET5=['READY','MOVING','ENGAGING','LOOTING','WAIT_ROUTE'],ACTIVEW=['READY','MOVING','ENGAGING','WAIT_ROUTE'],GONE3=['DISABLED','EXITED','RETIRED'],GONE2=['DISABLED','EXITED'],GONER=['DISABLED','RETIRED'],BOARD2=['READY','BOARDING_TROOPS'],FIGHT2=['READY','ENGAGING'];function targetEligible(u,v){const weapon=TYPES[u.kind],target=TYPES[v.kind];return weapon.damage>0&&(!weapon.escort||target.naval||target.air&&v.airborne)&&(root.BayfrontWar?root.BayfrontWar.opponents(u,v):v.side!==u.side)&&TARGET5.includes(v.state)&&v.hp>0&&(!weapon.airOnly||target.air)&&(!weapon.navalOnly||target.naval)&&(!target.air||weapon.antiAir||weapon.air||u.kind==='missile');}
function legacyTarget(sim,u,a,units){return units.filter(v=>targetEligible(u,v)&&(!TYPES[u.kind].airPriority||dist(a,actor(sim,v))<=TYPES[u.kind].range)).sort((b,c)=>(TYPES[u.kind].airPriority?Number(!TYPES[b.kind].air)-Number(!TYPES[c.kind].air):0)||dist(a,actor(sim,b))-dist(a,actor(sim,c)))[0];}
function nearestTarget(sim,u,a,units,cache,rankOf){let best,bestDistance=Infinity,bestPriority=Infinity,bestRank=Infinity;const range=TYPES[u.kind].range,r2=range*range,ax=a.x,ay=a.y;for(const v of units){if(!targetEligible(u,v))continue;let vx,vy;const c=cache&&cache.get(v.id);if(c){vx=c.x;vy=c.y;}else{const at=actor(sim,v);if(!at)continue;vx=at.x;vy=at.y;}const dx=vx-ax,dy=vy-ay;if(dx>range||dx<-range||dy>range||dy<-range)continue;const d2=dx*dx+dy*dy;if(d2>r2)continue;const priority=TYPES[u.kind].airPriority&&!TYPES[v.kind].air?1:0,d=Math.sqrt(d2);if(priority<bestPriority||priority===bestPriority&&(d<bestDistance||d===bestDistance&&(rankOf?rankOf.get(v):-1)<bestRank)){best=v;bestDistance=d;bestPriority=priority;bestRank=rankOf?rankOf.get(v):-1;}}return best;}
class CombatIndex{
 constructor(sim,units){
  this.columns=new Map();
  this.order=new Map();
  for(let index=0;index<units.length;index++){
   const unit=units[index],position=actor(sim,unit);
   this.order.set(unit,index);
   if(!position)continue;
   const x=Math.floor(position.x/32),y=Math.floor(position.y/32);
   let column=this.columns.get(x);
   if(!column){column=new Map();this.columns.set(x,column);}
   let cell=column.get(y);
   if(!cell){cell=[];column.set(y,cell);}
   cell.push(unit);
  }
 }
 query(position,range){
  const units=[],minY=Math.floor((position.y-range)/32),maxY=Math.floor((position.y+range)/32);
  const maxX=Math.floor((position.x+range)/32);
  for(let x=Math.floor((position.x-range)/32);x<=maxX;x++){
   const column=this.columns.get(x);
   if(!column)continue;
   for(let y=minY;y<=maxY;y++){
    const cell=column.get(y);
    if(cell)for(const unit of cell)units.push(unit);
   }
  }
  return units;
 }
}
function think(sim,dt){const s=ensure(sim);if(!s.units.length&&!s.shots.length&&!s.prisoners.length)return;const combatCandidates=sim.defenseSearchLegacy?null:s.units.filter(u=>u.hp>0);const warFlightRules=root.BayfrontMode?.get(sim.city)==='war';const unitById=new Map(),posCache=new Map();for(const u of s.units)unitById.set(u.id,u);const posOf=x=>{let p=posCache.get(x.id);if(!p){const ax=actor(sim,x);if(!ax)return null;p={x:ax.x,y:ax.y};posCache.set(x.id,p);}return p;};const jammers=[];s.commandPosts=[];for(const unit of s.units){
 const role=TYPES[unit.kind].support;
 if((role!=='command'&&role!=='jammer')||!(unit.hp>0)||unit.state==='DISABLED'||unit.state==='EXITED')continue;
 const point=posOf(unit);
 if(point)(role==='command'?s.commandPosts:jammers).push({side:unit.side,x:point.x,y:point.y});
}
if(sim.clock>=(sim._detectAt||0)){sim._detectAt=sim.clock+2;const scouts=s.units.filter(u=>u.side==='player'&&u.hp>0&&TYPES[u.kind].recon&&ACTIVE3.includes(u.state)),posts=sim.city.s.lots.filter(l=>l.type==='securitypost'&&open(l)),postFronts=posts.map(l=>({at:front(l),r:O.staff(sim,l).length?300:180})),detectedSet=new Set(s.detectedUnitIds=s.units.filter(u=>{if(u.side!=='neighbor'||u.hp<=0||u.state==='EXITED')return false;const up=posOf(u);if(!up)return false;if(up.x>=0)return true;for(const f of postFronts){const dx=f.at.x-up.x,dy=f.at.y-up.y;if(dx*dx+dy*dy<f.r*f.r)return true;}for(const v of scouts){const sp=posOf(v);if(!sp)continue;const r=TYPES[v.kind].recon,dx=sp.x-up.x,dy=sp.y-up.y;if(dx*dx+dy*dy<=r*r)return true;}return false;}).map(u=>u.id));sim._autoTargets=s.units.filter(v=>v.side==='neighbor'&&v.hp>0&&!GONE2.includes(v.state)&&detectedSet.has(v.id));
// 威脅整合：把「已偵測到的敵軍」與最近的受威脅設施綁在一起，讓防禦部隊知道要往哪裡展開，
// 而不是各自守在自己的行程上。每 2 秒重算一次（與偵測同節奏）。
const threats=[];
const vulnerableLots=sim._autoTargets.length?sim.city.s.lots.filter(l=>!l.construction).map(l=>({id:l.id,...front(l)})):[];
for(const v of sim._autoTargets){const vp=posOf(v);if(!vp)continue;root.BayfrontNeighbor?.markIntelNear?.(sim,vp.x,vp.y,TYPES[v.kind].recon?80:45);let best=null,bd=Infinity;for(const lot of vulnerableLots){const dx=lot.x-vp.x,dy=lot.y-vp.y,d2=dx*dx+dy*dy;if(d2<bd){bd=d2;best=lot;}}threats.push({unitId:v.id,x:vp.x,y:vp.y,lotId:best?.id??null,lotDist:Math.sqrt(bd)});}
threats.sort((a,b)=>a.lotDist-b.lotDist);
s.postCount=postFronts.length;s.threats=threats;s.threat=threats.length?{count:threats.length,x:threats[0].x,y:threats[0].y,lotId:threats[0].lotId,inside:threats[0].x>=0}:null;}
// 邊境警戒站：只要有敵軍進入警戒圈就通報，建築本身受擊或被鎖定時也升級為威脅（不需人員到班才看得見）。
if(s.threat&&sim.clock>=(s.nextThreatLog||0)){s.nextThreatLog=sim.clock+30;log(sim,'ThreatDetected',null,{count:s.threat.count,x:Math.round(s.threat.x),y:Math.round(s.threat.y),lotId:s.threat.lotId,posts:s.postCount||0});}for(const shot of s.shots){if(shot.applied||sim.clock<shot.hitAt)continue;shot.applied=true;if(shot.buildingBombard){const lot=shot.targetBuildingSide==='player'?sim.lot(shot.targetBuildingId):(root.BayfrontNeighbor?root.BayfrontNeighbor.ensure(sim).buildings.find(l=>l.id===shot.targetBuildingId):null),apply=root.BayfrontWar?.applyBuildingShot;if(lot&&apply)apply(sim,lot,shot);continue;}const target=unitById.get(shot.targetId);if(shot.training){if(target)root.BayfrontWar?.trainingHit(sim,target,shot.damage);continue;}if(shot.missed){if(target&&target.hp>0){target.nearMisses=(target.nearMisses||0)+1;target.suppressedUntil=Math.max(target.suppressedUntil||0,sim.clock+4);target.lastNearMissAt=sim.clock;const ax=actor(sim,target);if(ax){shot.impactX=ax.x+(shot.missDx||2);shot.impactY=ax.y+(shot.missDz||-2);}shot.hitKind='miss';}continue;}if(target&&target.hp>0&&!GONE2.includes(target.state)){const dealt=applyCombatDamage(sim,target,shot.damage,{armorPierce:shot.armorPierce});shot.hitKind=shot.splash>0?'splash_direct':'direct';shot.dealt=dealt;target.lastHitAt=sim.clock;target.hitFlash=sim.clock;if(shot.armorPierce)target.armorPiercedAt=sim.clock;if(shot.incendiary&&target.hp>0)target.burningUntil=Math.max(target.burningUntil||0,sim.clock+6);if(shot.emp&&target.hp>0){target.stunnedUntil=Math.max(target.stunnedUntil||0,sim.clock+3);target.nextShot=Math.max(target.nextShot||0,sim.clock+3);target.empFlashAt=sim.clock;}target.shotsTaken=(target.shotsTaken||0)+1;if(root.BayfrontWar?.recordHit)root.BayfrontWar.recordHit(sim,target,shot);if(shot.splash>0){const at=actor(sim,target);for(const other of s.units){if(other===target||other.hp<=0||GONE2.includes(other.state))continue;const oa=actor(sim,other);if(!oa||Math.hypot(oa.x-at.x,oa.y-at.y)>shot.splash)continue;if(root.BayfrontWar&&!root.BayfrontWar.opponents({side:shot.side},{side:other.side}))continue;const fall=.4,frag=Math.max(1,Math.round(shot.damage*.35*fall));applyCombatDamage(sim,other,frag);other.suppressedUntil=Math.max(other.suppressedUntil||0,sim.clock+5);other.hitFlash=sim.clock;if(shot.incendiary&&other.hp>0)other.burningUntil=Math.max(other.burningUntil||0,sim.clock+4);if(shot.emp&&other.hp>0)other.stunnedUntil=Math.max(other.stunnedUntil||0,sim.clock+2);}}target.suppressedUntil=Math.max(target.suppressedUntil||0,sim.clock+(shot.impact==='heavy'?6:3));}else if(shot.targetBuildingId){const lot=sim.lot(shot.targetBuildingId);if(lot&&root.BayfrontWar?.applyBuildingShot)root.BayfrontWar.applyBuildingShot(sim,lot,shot);}} const combatIndex=!sim.defenseSearchLegacy&&sim.combatIndexEnabled!==false&&combatCandidates.length>=24?((sim._combatIndexClock==null||sim.clock-sim._combatIndexClock>=.5)?(sim._combatIndexClock=sim.clock,sim._combatIndex=new CombatIndex(sim,combatCandidates)):sim._combatIndex):null;for(const u of s.units){const a=actor(sim,u);if(!a)continue;if(u.boardingTroopIds?.length){u.boardingTroopIds=u.boardingTroopIds.filter(id=>{const bt=unitById.get(id);return bt&&bt.hp>0&&bt.boardingCarrierId===u.id;});if(!u.boardingTroopIds.length&&u.state==='BOARDING_TROOPS')u.state='READY';}if(u.transportUnitId){const carrier=unitById.get(u.transportUnitId),at=carrier&&actor(sim,carrier);if(at){a.x=at.x;a.y=at.y;}}if(TYPES[u.kind].air){const wanted=u.airborne&&u.hp>0?18:0;u.altitude=Math.max(0,Math.min(18,(u.altitude||0)+Math.sign(wanted-(u.altitude||0))*Math.min(Math.abs(wanted-(u.altitude||0)),4*dt)));if(u.altitude<=.01&&u.state==='EMERGENCY_LANDING')disable(sim,u);if(u.altitude<=.01&&u.state==='LANDING')sim.arrive(a);}for(const id of u.crewIds){const p=sim.person(id);if(!p||p.deceased||p.defenseUnitId!==u.id||(u.state==='RETIRED'||u.state==='EXITED'||u.state==='DISABLED'))continue;if(u.vehicleId&&!TYPES[u.kind].unmanned&&!p.repairUnitId&&u.state!=='BOARDING'&&u.state!=='DISABLED'){p.x=a.x;p.y=a.y;}if(u.side==='player'&&!GONER.includes(u.state))M.earnWage(sim.city,p,sim.lot(p.reserveBaseId||p.jobId),dt*M.wageRate(sim.city,sim.lot(p.reserveBaseId||p.jobId)));}
 if(!ACTIVE4.includes(u.state)||!u.hp){if(u.hp&&u.state==='WAIT_ROUTE'&&crewShortfall(sim,u)){log(sim,'UnitCrewMissing',{unitId:u.id,kind:u.kind,side:u.side,crew:(u.crewIds||[]).length,need:crewNeeded(u)});abandonUnit(sim,u);}continue;}if((u.burningUntil||0)>sim.clock){if(sim.clock>=(u.nextBurnTick||0)){u.nextBurnTick=sim.clock+1;applyCombatDamage(sim,u,2.5);if(!u.hp)continue;}}if(u.kind==='infantry'&&!u.transportUnitId&&!u.boardingCarrierId&&!u.prisonerId&&sim.clock>=(u.nextMountCheck||0)&&((u.side==='neighbor'&&IDLE2.includes(u.state))||(u.side==='player'&&u.state==='READY'&&!u.guardPoint))){u.nextMountCheck=sim.clock+5;mountUp(sim,u,a);}
 if(crewShortfall(sim,u)){log(sim,'UnitCrewMissing',{unitId:u.id,kind:u.kind,side:u.side,crew:(u.crewIds||[]).length,need:crewNeeded(u)});abandonUnit(sim,u);continue;}if(u.side==='player'&&!u.campaignId&&!u.exerciseId&&!u.repairLotId&&!['offensive-return','repair-return'].includes(u.mission)&&!open(sim.lot(u.depotId))){if(a.onArrival)u.pendingMission={goal:a.replanGoal,done:a.onArrival,ignore:a.accessLots||[]};stop(sim,u,'WAIT_ROUTE');continue;}
 if(u.side==='neighbor'&&u.state==='LOOTING'&&sim.clock>=u.lootUntil){if(root.BayfrontWar?.enemyAssault(sim,u))continue;const l=sim.lot(s.raids.find(r=>r.id===u.raidId)?.targetId);if(l&&dist(a,front(l))<8){const amount=round(Math.min(sim.city.s.funds,350));sim.city.s.funds=round(sim.city.s.funds-amount);u.cash+=amount;{const rr=s.raids.find(x=>x.id===u.raidId);if(rr)rr.looted=(rr.looted||0)+amount;}M.entry(sim.city,amount,'expense','敵軍掠奪損失');l.civic.damage=Math.min(100,(l.civic.damage||0)+10);log(sim,'EnemyLootedTreasury',{unitId:u.id,amount,lotId:l.id});}enemyReturn(sim,u);continue;}
 const spec=TYPES[u.kind],specRange2=spec.range*spec.range;
 const canFire=spec.damage>0&&u.ammo>0&&(u.stunnedUntil||0)<=sim.clock&&u.flightQualified!==false&&(!warFlightRules||!spec.air||u.airborne||u.exerciseId)&&u.mission!=='air-return'&&u.mission!=='air-rearm'&&u.mission!=='naval-return'&&u.mission!=='offensive-return'&&u.mission!=='reserve-return'&&u.mission!=='rotation-service';
 let enemy=null;const lockedTarget=u.targetUnitId?unitById.get(u.targetUnitId):null;if(lockedTarget&&targetEligible(u,lockedTarget)){const lp=posOf(lockedTarget);if(lp){const ldx=lp.x-a.x,ldy=lp.y-a.y;if(ldx*ldx+ldy*ldy<=specRange2)enemy=lockedTarget;}}if((!enemy||spec.escort&&!TYPES[enemy.kind].air)&&sim.clock>=(u.nextScan||0)){u.nextScan=sim.clock+.4+(((u.id%10)||0)*.04);if(canFire)enemy=sim.defenseSearchLegacy?legacyTarget(sim,u,a,s.units):nearestTarget(sim,u,a,combatIndex?combatIndex.query(a,spec.range):combatCandidates,posCache,combatIndex&&combatIndex.order);}if(!enemy&&lockedTarget&&targetEligible(u,lockedTarget))enemy=lockedTarget;if(canFire&&enemy&&ARMOR_HUNTERS.has(u.kind)&&!isArmorUnit(enemy)){const alt=(()=>{let best=null,bd=Infinity,br=Infinity;const pool=combatIndex?combatIndex.query(a,spec.range+2):combatCandidates,ord=combatIndex?combatIndex.order:null,r2=spec.range*spec.range;for(const v of pool){if(v.side===u.side||!isArmorUnit(v)||!targetEligible(u,v))continue;const at=posOf(v);if(!at)continue;const dx=at.x-a.x,dy=at.y-a.y;if(Math.abs(dx)>spec.range||Math.abs(dy)>spec.range)continue;const d2=dx*dx+dy*dy;if(d2>r2)continue;const rk=ord?ord.get(v):-1;if(d2<bd||d2===bd&&rk<br){bd=d2;br=rk;best=v;}}return best;})();if(alt)enemy=alt;}
 if(canFire&&enemy&&(!spec.airOnly||enemy.airborne)&&dist(a,actor(sim,enemy))<=spec.range){if(isFootUnit(u)&&isArmorUnit(enemy)&&(u.avoidArmorUntil||0)<=sim.clock&&coverFor(sim,u,a)<=.15&&escortCount(sim,u,a,22,combatIndex?combatIndex.query(a,24):null)<2){fallbackFoot(sim,u,a);continue;}u.targetUnitId=enemy.id;if(u.state!=='ENGAGING'){u.resumeMission=u.mission;stop(sim,u,'ENGAGING');}if(sim.clock>=u.nextShot){const target=actor(sim,enemy);if(target){if(!u.exerciseId)u.ammo--;const distTo=Math.hypot(target.x-a.x,target.y-a.y),rangeFrac=Math.min(1,distTo/Math.max(1,spec.range));let miss=.06+rangeFrac*.22;const cmdBoost=(s.commandPosts||[]).some(p=>p.side===u.side&&(p.x-a.x)*(p.x-a.x)+(p.y-a.y)*(p.y-a.y)<=2025);if(TYPES[enemy.kind].air&&!spec.antiAir)miss+=.25;if(enemy.kind==='infantry'&&!spec.flak)miss+=.1;if(enemy.state==='MOVING')miss+=.08;if((u.suppressedUntil||0)>sim.clock)miss+=.12;if((u.hp||0)<(spec.hp||100)*.3)miss+=.1;if(cmdBoost)miss=Math.max(.02,miss-.08);if(spec.homing)miss*=.25;if(spec.flak)miss*=.5;for(const jp of jammers){if(jp.side===u.side)continue;const jx=jp.x-a.x,jy=jp.y-a.y;if(jx*jx+jy*jy<2025){miss+=.2;break;}}const suppressed=(enemy.suppressedUntil||0)>sim.clock;let dmg=spec.damage*(root.BayfrontResearch?root.BayfrontResearch.militaryModifiers(sim.city).damage:1)*(spec.antiAir&&!spec.homing&&!TYPES[enemy.kind].air?.25:1)*(suppressed?1.15:1);if(distTo<spec.range*.35)dmg*=1.1;if(cmdBoost)dmg*=1.15;if(PATROL_AIRCRAFT.has(u.kind)&&u.kind!=='f15'&&!TYPES[enemy.kind].air)dmg*=.65;const travel=spec.travelTime||.25+(spec.homing?.9:distTo*.012);const salvo=(!u.exerciseId&&spec.salvo)||1;for(let k=0;k<salvo;k++){const isMiss=!u.exerciseId&&Math.random()<miss;const spread=spec.spread||0,jx=spread?(Math.random()-.5)*2*spread:0,jz=spread?(Math.random()-.5)*2*spread:0;const iv=spec.fireInterval||3;u.nextShot=sim.clock+iv*(k===0?1:.28);s.shots.push({unitId:u.id,training:!!u.exerciseId,projectile:spec.projectile||'bullet',targetId:enemy.id,side:u.side,damage:Math.round(dmg*(0.9+Math.random()*.2)),splash:spec.splash||0,incendiary:!!spec.incendiary,emp:!!spec.emp,armorPierce:!!spec.armorPierce,missed:isMiss,missDx:jx+2.2,missDz:jz-1.8,impact:spec.impact||(spec.splash>3?'heavy':spec.flak?'flak':'light'),flak:!!spec.flak,homing:!!spec.homing,applied:false,id:u.id+':'+sim.clock+':'+k,from:{x:a.x,y:a.y,height:1.6+(u.altitude||0)},to:{x:target.x+jx,y:target.y+jz,height:1.4+(enemy.altitude||0)},air:!!spec.air,targetAir:!!TYPES[enemy.kind].air,kind:u.kind,firedAt:sim.clock+k*.09,hitAt:sim.clock+travel+k*.09});}u.shotsFired=(u.shotsFired||0)+salvo;if(!u.exerciseId&&u.ammo<0)u.ammo=0;log(sim,'CombatVolley',{unitId:u.id,targetId:enemy.id,salvo,dist:Math.round(distTo)});}}continue;}
 if(u.state==='ENGAGING'){u.state='READY';if(u.side==='neighbor'){if(u.mission==='return')enemyReturn(sim,u);else{const l=sim.lot(s.raids.find(r=>r.id===u.raidId)?.targetId);if(l)routeUnit(sim,u,front(l),'defense_raid_target',[l.id]);}}}
 if(u.side==='player'&&u.flightQualified!==false&&sim.clock>=(u.nextOrder||0)&&!spec.naval&&!['air-patrol','air-return','air-rearm'].includes(u.mission)&&s.policy.autoDefense&&IDLE2.includes(u.state)&&!u.campaignId&&!a.held&&!u.prisonerId&&!['retire','offensive','offensive-return','reserve-return','rotation-service','exercise','repair','repair-return','hall-defense','flight-school','motorpool-return','motorpool-service'].includes(u.mission)){// 優先攔截最接近設施（市政府、軍營…）的敵軍，而不是排第一支就好。
 let target;
 for(const threat of s.threats||[]){const candidate=unitById.get(threat.unitId);if(candidate&&candidate.hp>0&&!GONE2.includes(candidate.state)&&(!TYPES[candidate.kind]?.air||spec.air||spec.antiAir||spec.airOnly)){target=candidate;break;}}
 target??=(sim._autoTargets||[]).find(v=>v.hp>0&&!GONE2.includes(v.state)&&(!TYPES[v.kind]?.air||spec.air||spec.antiAir||spec.airOnly));
 // 設施被打到（alarm）但還沒看到敵軍時，也要有人往被瞄準的設施展開防禦，不要呆呆原地等。
 const alarm=s.alarm&&sim.clock-s.alarm.at<40?s.alarm:null;
 const raid=s.raids.find(r=>r.state==='ACTIVE'||r.state==='WARNING');
 const objective=sim.lot(raid?.targetId??alarm?.lotId);
 if(raid&&(target?.raidId!==raid.id||(actor(sim,target)?.x??-1)<0))target=null;
 if(!target&&objective&&spec.damage>0){
  const goal=front(objective);
  u.nextOrder=sim.clock+8;
  if(dist(a,goal)>7&&!(a.onArrival==='defense_guard'&&a.replanGoal&&dist(a.replanGoal,goal)<5)){
   if(routeUnit(sim,u,goal,'defense_guard',[objective.id]))log(sim,'DefenseResponseStarted',{unitId:u.id,lotId:objective.id,raidId:raid?.id});
  }
  continue;
 }
 if(target){u.nextOrder=sim.clock+(s.threat?.inside?5:8);if(isFootUnit(u)&&isArmorUnit(target)&&escortCount(sim,u,a,22,combatIndex?combatIndex.query(a,24):null)<2)continue;const at=actor(sim,target),gate=sim.city.s.development.port?.entry,goal=at.x<0?{x:Math.max(2,(gate?.x??-35)+10),y:Math.min(sim.s.n-2,Math.max(2,at.y))}:at,node=sim.network.nearby(goal,isFootUnit(u)?'walk':'car',18,1)[0]||goal;if(!(a.onArrival==='defense_guard'&&a.replanGoal&&dist(a.replanGoal,node)<6)&&dist(a,node)>4&&routeUnit(sim,u,node,'defense_guard'))log(sim,'DefenseResponseStarted',{unitId:u.id,targetUnitId:target.id,raidId:target.raidId});}}
 if(u.side==='player'&&!spec.navalRole&&!['rotation-service','motorpool-service'].includes(u.mission)&&u.state==='READY'&&sim.clock>=(u.nextSupply||0)){const depot=sim.lot(u.depotId);if(depot&&dist(a,front(depot))<30){const ammoType=spec.ammoType||'ammo',mag=magazineFor(depot),needed=round(spec.ammo-u.ammo),withArsenal=munitionsLots(sim).length>0;if(needed>0){if(withArsenal&&mag){const take=Math.min(needed,mag[ammoType]||0);if(take>0){mag[ammoType]=round(mag[ammoType]-take);u.ammo=round(u.ammo+take);delete u.ammoShortage;log(sim,'BarracksAmmoIssued',{unitId:u.id,ammoType,amount:take,lotId:depot.id,left:mag[ammoType]});}else u.ammoShortage='軍營彈藥庫存為空：等待補給車從軍需彈藥庫載彈';}else if(spend(sim,needed*.5,'軍警彈藥補給',{unitId:u.id}))u.ammo=spec.ammo;}else delete u.ammoShortage;
 const repair=Math.min(15,spec.hp-u.hp);if(repair>0&&spend(sim,repair,'防衛車輛維修',{unitId:u.id}))u.hp+=repair;u.nextSupply=sim.clock+30;}}
 }
 for(const p of sim.s.people){if(p.state!=='DEFENSE_RECOVERY'||p.deceased||p.combatWound||!(sim.clock>=p.recoveryAt))continue;const home=sim.lot(p.homeId),route=home&&sim.plan(p,door(home),'walk',[p.homeId]);if(route)sim.start(p,route,'WALK_DEFENSE_RECOVERY','defense_training_home');}
 for(const prisoner of s.prisoners.filter(p=>(p.state==='IN_TRANSPORT'||p.state==='RELEASING'))){const escort=unitById.get(prisoner.escortId),a=escort&&actor(sim,escort);if(a)for(const id of prisoner.crewIds){const p=sim.person(id);if(!p||p.deceased)continue;p.state='IN_DEFENSE_CUSTODY';p.x=a.x;p.y=a.y;}}
 custody(sim);s.shots=s.shots.filter(p=>sim.clock-p.firedAt<2.5);
}
Simulation.prototype.step=function(dt){step.call(this,dt);const s=ensure(this);for(const p of this.s.people){if(p.state!=='DEFENSE_TRAINING_WAIT_ROUTE'||this.clock<(p.defenseRetryAt||0))continue;p.defenseRetryAt=this.clock+5;lessonReturn(this,p);}training(this,dt);think(this,dt);flightSchool(this);airOperations(this,s);fieldWork(this);airdrops(this);salvage(this,dt);logistics(this,dt);autoFieldworks(this);
arsenalTick(this);
gendarmerie(this);
guardTick(this);
if(this.clock<s.nextTick)return;s.nextTick=this.clock+1;reloadDockedWarships(this,s);if(this.clock>=(s.nextMineSweep||0)){s.nextMineSweep=this.clock+30;if(!s.units.some(u=>u.side==='neighbor'&&u.hp>0&&!GONE3.includes(u.state)))sweepMinefields(this,'no-live-enemy-units');}
 for(const r of s.raids){if(r.state==='WARNING'&&this.clock>=r.departAt)launchRaid(this,r);if(r.state==='ACTIVE'&&r.unitIds.every(id=>(GONE2.includes(s.units.find(u=>u.id===id)?.state)||!s.units.find(u=>u.id===id)?.raidId))){r.state='CLOSED';s.warning=null;s.lastRaidReport=raidReport(this,r);sweepMinefields(this,'raid:'+r.id);log(this,'NeighborRaidEnded',{raidId:r.id,report:s.lastRaidReport});}}

 if(s.policy.attacks&&this.clock>=s.nextAttack){const attempt=createRaid(this);s.nextAttack=this.clock+(attempt?.ok?(root.BayfrontNeighbor?s.neighbor.attackCooldown:1200):45);}
 for(const u of s.units.filter(u=>u.state==='WAIT_ROUTE'&&u.raidLaunchAt==null&&this.clock>=(u.nextRouteTry||0))){u.nextRouteTry=this.clock+5;if(u.side==='neighbor'){if(u.mission==='return')enemyReturn(this,u);else{const l=this.lot(s.raids.find(r=>r.id===u.raidId)?.targetId);if(l)routeUnit(this,u,front(l),'defense_raid_target',[l.id]);}}else if(open(this.lot(u.depotId))){if(u.pendingMission){const p=u.pendingMission;if(routeUnit(this,u,p.goal,p.done,p.ignore))delete u.pendingMission;}else u.state='READY';}}
 for(const u of s.units.filter(u=>u.state==='MOVING')){const a=actor(this,u);if(a.state==='NEEDS_REPLAN'&&this.clock>=(u.nextRouteTry||0)){u.nextRouteTry=this.clock+5;const callback=a.onArrival,goal=a.replanGoal;if(goal&&callback)routeUnit(this,u,goal,callback,a.accessLots||[]);}}
};
Simulation.prototype.view=function(options={}){const out=view.call(this,options);if(!options.skipCars)out.cars=out.cars.filter(c=>c.state!=='OUTSIDE'||c.role!=='defense');this.appendVisiblePeople(out,options.people??100,p=>(p.state==='DEFENSE_DUTY'||p.state==='DEFENSE_CLASS'||p.state==='DEFENSE_SURRENDERED'||p.state==='DEFENSE_DETAINED'||p.state==='DEFENSE_RECOVERY'));return out;};
GameCity.prototype.defenseStatus=function(){return ensure(this.sim);};
const remove=GameCity.prototype.remove;GameCity.prototype.remove=function(kind,id){if(kind==='lot'&&(ensure(this.sim).units.some(u=>u.depotId===id&&!GONER.includes(u.state))||ensure(this.sim).prisoners.some(p=>p.jailId===id&&p.state!=='RELEASED')||this.sim.s.people.some(p=>p.defenseTraining?.lotId===id))){this.lastMunicipalNotice='此基地仍有防衛單位、課程或拘留中的人員';return false;}return remove.call(this,kind,id);};
const FIELD_SPECS={mine:{name:'地雷區',cost:140,radius:2.8,damage:95,splash:3.4,lifetime:0,armorPierce:true},wire:{name:'鐵絲網',cost:90,radius:3.2,damage:5,splash:0,lifetime:0},sandbag:{name:'沙袋掩體',cost:160,radius:5,cover:.35,lifetime:0},trench:{name:'散兵坑',cost:200,radius:4.5,cover:.25,lifetime:0},tanktrap:{name:'反坦克拒馬',cost:120,radius:2.6,damage:30,splash:0,lifetime:0}};
function inField(f,p,r){const dx=p.x-f.x,dy=p.y-f.y;return dx*dx+dy*dy<=r*r;}
GameCity.prototype.layField=function(unitId,kind,point){const sim=this.sim,s=ensure(sim),spec=FIELD_SPECS[kind],u=s.units.find(x=>x.id===unitId&&x.side==='player');if(!spec)return {ok:false,reason:'未知的工事類型'};if(!u||!ACTIVE3.includes(u.state))return {ok:false,reason:'請选择可執行工事作業的單位'};const a=actor(sim,u);if(!a)return {ok:false,reason:'單位没有現場位置'};const canBuild=TYPES[u.kind].foot||TYPES[u.kind].support==='repair';if(!canBuild)return {ok:false,reason:'只有步兵、狙擊、迫擊炮、刺針或裝甲工兵可布置工事'};if(dist(a,point)>14)return {ok:false,reason:'工事需佈置在單位 14 公尺內'};if((s.fields||[]).length>=60)return {ok:false,reason:'市區工事數量已達上限'};if((s.fields||[]).some(f=>inField(f,point,2)))return {ok:false,reason:'同一位置已有工事'};if(!spend(sim,spec.cost,'戰場工事設置',{unitId:u.id,kind}))return {ok:false,reason:'軍備專款不足'};const f={id:'F'+s.nextField++,kind,side:'player',x:point.x,y:point.y,hp:kind==='sandbag'?160:kind==='trench'?120:40,builders:[u.id],laidAt:sim.clock};s.fields.push(f);log(sim,'FieldWorkPlaced',{fieldId:f.id,kind,unitId:u.id,cost:spec.cost});return {ok:true,field:f};};
GameCity.prototype.removeField=function(id){const s=ensure(this.sim),i=(s.fields||[]).findIndex(f=>f.id===id);if(i<0)return {ok:false,reason:'找不到這處工事'};const f=s.fields.splice(i,1)[0];log(this.sim,'FieldWorkRemoved',{fieldId:f.id,kind:f.kind});return {ok:true};};
const AUTO_FIELD_CAPS={mine:20,wire:12,tanktrap:16,sandbag:10,trench:8};
const AUTO_FIELD_PREFS={securitypost:['mine','wire','tanktrap'],barracks:['tanktrap','wire','sandbag','trench'],default:['sandbag','trench','wire']};
const AUTO_FIELD_DIRS=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
function autoFieldworks(sim){const s=ensure(sim);if(!s.policy.autoFields||sim.clock<(s.nextAutoField||0))return;const alert=(s.raids||[]).some(r=>r.state==='WARNING'||r.state==='ACTIVE')||s.units.some(u=>u.side==='neighbor'&&u.hp>0&&!GONE3.includes(u.state)&&(actor(sim,u)?.x??-1)>=0),perPass=alert?6:3;s.nextAutoField=sim.clock+(alert?6:20);const counts={};for(const f of s.fields)counts[f.kind]=(counts[f.kind]||0)+1;const anchors=sim.city.s.lots.filter(l=>open(l)&&['barracks','securitypost','hall','arsenal','detention','police'].includes(l.type)).sort((a,b)=>a.id-b.id);if(alert){const raid=(s.raids||[]).find(r=>r.state==='WARNING'||r.state==='ACTIVE'),guarded=raid&&sim.lot(raid.targetId);if(guarded&&!anchors.some(l=>l.id===guarded.id))anchors.unshift(guarded);}if(s.fields.length>=60||!anchors.length||!s.budget||!(s.budget.balance>0)){s.autoFieldStatus=!anchors.length?'尚無可設防的軍事設施':s.fields.length>=60?'工事已達上限':'軍備專款不足，等待撥款';return;}const builders=s.units.filter(u=>u.side==='player'&&ACTIVE3.includes(u.state)&&(TYPES[u.kind].foot||TYPES[u.kind].support==='repair')).sort((a,b)=>parseInt(a.id.slice(1))-parseInt(b.id.slice(1))).map(u=>({u,a:actor(sim,u)})).filter(x=>x.a);let placed=0;s.autoFieldFar=0;for(const l of anchors){if(placed>=perPass)break;const prefs=alert?['mine','tanktrap','wire']:AUTO_FIELD_PREFS[l.type]||AUTO_FIELD_PREFS.default,kind=prefs.find(k=>(counts[k]||0)<AUTO_FIELD_CAPS[k]&&s.budget.balance>=FIELD_SPECS[k].cost);if(!kind)continue;const c=front(l);for(const r of [6,10]){if(placed>=perPass)break;for(const dd of AUTO_FIELD_DIRS){const p={x:Math.round((c.x+dd[0]*r)*10)/10,y:Math.round((c.y+dd[1]*r)*10)/10};if(p.x<2||p.y<2||p.x>=sim.s.n-2||p.y>=sim.s.n-2)continue;if(s.fields.some(f=>inField(f,p,2)))continue;const b=builders.find(x=>dist(x.a,p)<=14);if(!b){s.autoFieldFar=(s.autoFieldFar||0)+1;continue;}if(!spend(sim,FIELD_SPECS[kind].cost,'戰場工事自動佈設',{unitId:b.u.id,kind,auto:true}))continue;const f={id:'F'+s.nextField++,kind,side:'player',x:p.x,y:p.y,hp:kind==='sandbag'?160:kind==='trench'?120:40,builders:[b.u.id],laidAt:sim.clock,auto:true};s.fields.push(f);counts[kind]=(counts[kind]||0)+1;placed++;log(sim,'FieldWorkAutoPlaced',{fieldId:f.id,kind,unitId:b.u.id,cost:FIELD_SPECS[kind].cost});break;}}}s.autoFieldStatus=placed?(alert?'警戒中已加快佈設'+placed+'處工事':'已自動佈設'+placed+'處工事'):(!builders.length?'施工單位尚未到陣（需步兵、狙擊、迫擊炮、刺針或裝甲工兵在設防點 14 公尺內）':((s.autoFieldFar||0)?'施工單位離設防點太遠（14 公尺內無人到陣），可手動調步兵靠近':'暫無合適的設防空位'));}
function nearestAirbase(sim,a){let best=null,bd=Infinity;for(const l of sim.city.s.lots){if(l.type!=='airbase'||!open(l))continue;const f=F.local(l,l.w/2,l.h/2),d=dist(a,f);if(d<bd){bd=d;best=l;}}return best;}
function hangarFree(sim,staffedYards){for(const l of sim.city.s.lots){if(l.type!=='motorpool'||!open(l)||staffedYards&&!staffedYards.get(l.id))continue;const parked=ensure(sim).units.filter(u=>u.side==='player'&&u.hangarLotId===l.id&&u.hp>0&&!GONE3.includes(u.state)).length;if(parked<6)return l;}return null;}
function parkFree(sim,staffedYards){for(const l of sim.city.s.lots){if(l.type!=='motorpool'||!open(l)||staffedYards&&!staffedYards.get(l.id))continue;const parked=ensure(sim).units.filter(u=>u.side==='player'&&u.parkLotId===l.id&&u.hp>0&&!GONE3.includes(u.state)).length;if(parked<12)return l;}return null;}
const PATROL_AIRCRAFT=new Set(['fighter','interceptor','f16','f35','f15','rafale','su35']);
const AIR_DEFENSE=new Set(['sam','missile','patriot','aa','spaag','stinger']);
function airOperations(sim,s){
 if(root.BayfrontMode?.get(sim.city)!=='war'||sim.city.s.multiplayerMap||sim.clock<(s.nextAirOperations||0))return;
 s.nextAirOperations=sim.clock+2;
 const aircraft=s.units.filter(u=>TYPES[u.kind].air&&u.hp>0&&ACTIVE3.includes(u.state));
 const airborne=aircraft.filter(u=>u.airborne);
 const bases=sim.city.s.lots.filter(l=>l.type==='airbase'&&open(l));
 const neighbor=s.neighbor;
 const friendlyLine=sim.city.s.terrain?.regionalRiver?root.BayfrontTerrain.RIVER.west:0;
 const intrusions={
  player:airborne.filter(u=>u.side==='neighbor'&&(actor(sim,u)?.x??-Infinity)>=friendlyLine-16),
  neighbor:airborne.filter(u=>u.side==='player'&&(actor(sim,u)?.x??Infinity)<=12)
 };
 for(const side of ['player','neighbor']){
  const hostile=intrusions[side];
  let patrolling=airborne.filter(u=>u.side===side&&u.mission==='air-patrol').length;
  for(const u of aircraft){
   if(u.side!==side||u.exerciseId||u.flightQualified===false||u.prisonerId||['motorpool-return','motorpool-service'].includes(u.mission))continue;
   const a=actor(sim,u),spec=TYPES[u.kind];
   if(!a)continue;
   const base=side==='player'?bases.reduce((best,l)=>!best||dist(a,front(l))<dist(a,front(best))?l:best,null):
    neighbor.buildings.find(l=>l.id===u.neighborBaseId&&open(l));
   if(u.airborne&&!u.campaignId&&u.mission!=='flight-school')u.fuel=Math.max(0,(u.fuel??100)-3);
   if(u.airborne&&u.fuel===0&&!u.campaignId){applyCombatDamage(sim,u,20);continue;}
   if(u.mission==='air-return'&&a.onArrival==='defense_air_rearm')continue;
   if(u.mission==='air-rearm'){
    if(!base||u.altitude>.4||sim.clock<(u.nextPatrol||0))continue;
    u.fuel=100;
    const need=spec.ammo-u.ammo,key=spec.ammoType||'ammo';
    if(need>0&&side==='player'&&spend(sim,need*.5,'機場戰機整補',{unitId:u.id}))u.ammo=spec.ammo;
    if(need>0&&side==='neighbor'){const load=Math.min(need,neighbor[key]||0);u.ammo+=load;neighbor[key]=round((neighbor[key]||0)-load);}
    u.mission='guard';
    continue;
   }
   if(base&&!u.campaignId&&!u.raidId&&(u.mission==='air-return'||u.airborne&&((u.fuel??100)<=35||u.ammo<=0||(side==='player'&&u.mission==='air-patrol'&&s.policy.airPatrol===false)))){
    const previous=u.mission;
    u.mission='air-return';
    if(!routeUnit(sim,u,front(base),'defense_air_rearm'))u.mission=previous;
    continue;
   }
   if(!PATROL_AIRCRAFT.has(u.kind)||!base||u.campaignId||u.raidId||u.warReturnPending||
    u.state!=='READY'||!['guard','air-patrol'].includes(u.mission)||u.guardPoint||
    u.ammo<=0||sim.clock<(u.nextPatrol||0)||s.policy.airPatrol===false&&side==='player')continue;
   if(!u.airborne&&patrolling>=2)continue;
   const track=hostile.map(v=>actor(sim,v)).filter(Boolean).sort((a1,b1)=>dist(a,a1)-dist(a,b1))[0];
   const home=front(base),pass=((u.patrolPass||0)+1)%2;
   const x=side==='player'?Math.max(12,Math.min(home.x,72)):Math.min(-72,home.x);
   const patrol={x,y:Math.max(12,Math.min(sim.city.s.n-12,home.y+(pass?50:-48)))};
   const goal=track&&dist(a,track)<170?{x:side==='player'?Math.max(4,track.x):Math.min(-60,track.x),y:track.y}:patrol;
   const launched=!u.airborne;
   if(routeUnit(sim,u,goal,'defense_air_patrol')){
    u.patrolPass=pass;u.mission='air-patrol';u.nextPatrol=sim.clock+9;
    if(launched){patrolling++;log(sim,'AirPatrolLaunched',{unitId:u.id,side});}
   }
  }
 }
 if(!s.policy.autoDefense||!intrusions.player.length)return;
 for(const u of s.units){
  if(u.side!=='player'||!AIR_DEFENSE.has(u.kind)||u.hp<=0||u.ammo<=0||u.state!=='READY'||u.guardPoint||u.campaignId||u.exerciseId||sim.clock<(u.nextAirDefense||0))continue;
  const a=actor(sim,u);
  if(!a)continue;
  const target=intrusions.player.map(v=>actor(sim,v)).filter(Boolean).sort((p,q)=>dist(a,p)-dist(a,q))[0],range=TYPES[u.kind].range;
  if(!target||dist(a,target)<=range||dist(a,target)>range+60)continue;
  u.nextAirDefense=sim.clock+14;
  const approach={x:Math.max(5,target.x),y:Math.max(0,Math.min(sim.city.s.n-1,target.y))};
  const node=sim.network.nearby(approach,u.vehicleId?'car':'walk',24,1)[0];
  if(node&&routeUnit(sim,u,node,'defense_guard'))log(sim,'AirDefenseRepositioned',null,{unitId:u.id});
 }
}
function serviceMotorpools(sim,s){
 const shops=new Map(sim.city.s.lots.filter(l=>l.type==='motorpool'&&open(l)).map(l=>[l.id,O.staff(sim,l).filter(p=>p.state==='WORKING').length]));
 const repairedAt=new Map();
 for(const u of s.units){
  if(u.side!=='player'||u.hp<=0||u.state!=='READY'||u.campaignId||u.exerciseId||u.prisonerId)continue;
  if(!['guard','motorpool-service'].includes(u.mission))continue;
  const spec=TYPES[u.kind];
  if(!u.vehicleId||spec.police||spec.naval||u.flightQualified===false)continue;
  const key=spec.air?'hangarLotId':'parkLotId',lot=sim.lot(u[key]);
  const actorAt=actor(sim,u);
  if(!actorAt)continue;
  const point=l=>F.local(l,l.w-2,l.h-2);
  if(lot&&shops.has(lot.id)&&dist(actorAt,point(lot))<=2&&!u.airborne){
   const technicians=shops.get(lot.id);
   if(u.hp<spec.hp&&technicians>(repairedAt.get(lot.id)||0)){
    repairedAt.set(lot.id,(repairedAt.get(lot.id)||0)+1);
    u.hp=round(Math.min(spec.hp,u.hp+6));
    if(u.hp===spec.hp){
     O.op(lot).completed++;
     log(sim,'MotorpoolRepairCompleted',{lotId:lot.id,unitId:u.id});
    }
   }
   if(u.hp<spec.hp)continue;
  }
  if(u.mission==='motorpool-service'){u.mission='guard';u.guardPoint=null;continue;}
  if(u.hp>=spec.hp*.6||u.guardPoint||s.threat?.inside)continue;
  const shop=lot&&shops.get(lot.id)?lot:spec.air?hangarFree(sim,shops):parkFree(sim,shops);
  if(!shop||!shops.get(shop.id))continue;
  u.mission='motorpool-return';
  if(routeUnit(sim,u,point(shop),'defense_motorpool',[shop.id]))u[key]=shop.id;
  else u.mission='guard';
 }
}
function flightSchool(sim){const s=ensure(sim);if(sim.clock<(s.nextFlightSchool||0))return;s.nextFlightSchool=sim.clock+6;
 serviceMotorpools(sim,s);
 for(const u of s.units){if(u.side!=='player'||u.hp<=0||u.flightQualified!==false||u.state!=='READY'||u.campaignId||u.exerciseId||u.prisonerId)continue;if(u.mission!=='guard')continue;if(TYPES[u.kind]?.unmanned){u.flightQualified=true;continue;}const a=actor(sim,u);if(!a)continue;const base=nearestAirbase(sim,a);if(!base){s.flightStatus='等待軍用機場：有人機開火前需先完成練習起降';continue;}u.mission='flight-school';if(routeUnit(sim,u,front(base),'defense_flight_school',[base.id])){s.flightStatus='飛行學員練習起降中';log(sim,'FlightSchoolSortie',{unitId:u.id,lotId:base.id});}else u.mission='guard';}}
function sweepMinefields(sim,reason){const s=ensure(sim),mines=(s.fields||[]).filter(f=>f.kind==='mine');if(!mines.length)return 0;for(const f of mines){const i=s.fields.indexOf(f);if(i>=0)s.fields.splice(i,1);}s.lastMineSweep={at:sim.clock,count:mines.length,reason};log(sim,'MinefieldsCleared',{count:mines.length,reason});return mines.length;}
function fieldWork(sim){const s=ensure(sim),units=s.units,shots=s.shots;const fields=s.fields;if(!fields.length&&!(s.drops?.length))return;let actors=null;for(let fi=0;fi<fields.length;fi++){const f=fields[fi],spec=FIELD_SPECS[f.kind];if(!spec?.damage||f.hp<=0)continue;actors??=units.filter(u=>u.hp>0&&!GONE3.includes(u.state)).map(u=>({u,a:actor(sim,u)})).filter(x=>x.a);let triggered=null;for(const w of actors){if(w.u.side===f.side||w.u.hp<=0||(TYPES[w.u.kind].air||TYPES[w.u.kind].naval)||f.kind==='tanktrap'&&isFootUnit(w.u))continue;if(inField(f,w.a,spec.radius)){triggered={e:w.u,at:w.a};break;}}if(!triggered)continue;const {e,at}=triggered;
 if(f.kind==='mine'){applyCombatDamage(sim,e,spec.damage,{armorPierce:!!spec.armorPierce});e.nextShot=Math.max(e.nextShot||0,sim.clock+10);e.suppressedUntil=Math.max(e.suppressedUntil||0,sim.clock+7);e.hitFlash=sim.clock;for(const w of actors){const o=w.u;if(o===e||o.side===f.side||TYPES[o.kind].air||TYPES[o.kind].naval)continue;if(inField(f,w.a,spec.splash)){applyCombatDamage(sim,o,Math.round(spec.damage*.35));o.suppressedUntil=Math.max(o.suppressedUntil||0,sim.clock+4);}}shots.push({id:'mine:'+f.id+':'+sim.clock,projectile:'mine_blast',applied:true,damage:0,from:{x:at.x,y:at.y,height:.4},to:{x:at.x,y:at.y,height:.8},targetId:null,air:false,targetAir:false,kind:'mine',firedAt:sim.clock,hitAt:sim.clock,splash:spec.splash,impact:'heavy'});if(!s.drops)s.drops=[];s.drops.push({x:at.x,y:at.y,at:sim.clock,kind:'mine'});f.hp=0;f.triggeredAt=sim.clock;if(e.side==='neighbor'&&e.raidId){const mr=s.raids.find(x=>x.id===e.raidId);if(mr)mr.mines=(mr.mines||0)+1;}log(sim,'MineTriggered',{fieldId:f.id,unitId:e.id,damage:spec.damage});continue;}
 if((f.lastHitAt||-99)+3>sim.clock)continue;f.lastHitAt=sim.clock;applyCombatDamage(sim,e,spec.damage);e.suppressedUntil=Math.max(e.suppressedUntil||0,sim.clock+5);e.fieldBlockedBy=f.id;if(TYPES[e.kind].foot&&f.kind==='wire'){e.nextShot=Math.max(e.nextShot||0,sim.clock+2);}if(f.kind==='tanktrap'){e.nextShot=Math.max(e.nextShot||0,sim.clock+8);e.suppressedUntil=Math.max(e.suppressedUntil||0,sim.clock+3);}log(sim,'FieldWorkEngaged',{fieldId:f.id,kind:f.kind,unitId:e.id});}
 if(s.fields.length>60)s.fields.length=60;for(let i=fields.length-1;i>=0;i--)if(fields[i].hp<=0)fields.splice(i,1);if(s.drops?.length>24)s.drops=s.drops.filter(x=>sim.clock-x.at<6).slice(-24);
}
function coverFor(sim,u,at){let best=0;for(const f of ensure(sim).fields){const spec=FIELD_SPECS[f.kind];if(!spec||!spec.cover||f.side!==u.side)continue;if(inField(f,at,spec.radius)){best=Math.max(best,spec.cover);}}return best;}
function landingLoad(sim,ship){
 const s=ensure(sim),dock=sim.lot(ship.depotId),v=actor(sim,ship),terrain=root.BayfrontTerrain;
 if(!open(dock)||!v||dist(v,terrain.riverBerth(dock))>2||!BOARD2.includes(ship.state))
  return {ok:false,reason:'登陸艦須停在海軍基地船席才能裝載'};
 const staging=front(dock),capacity=TYPES[ship.kind].landingCapacity;
 const weight=u=>u.vehicleId?2:1;
 const byId=new Map(s.units.map(u=>[u.id,u]));
 const occupied=[...(ship.troopUnitIds||[]),...(ship.boardingTroopIds||[])];
 let used=occupied.reduce((sum,id)=>sum+(byId.has(id)?weight(byId.get(id)):0),0),ordered=0;
 for(const u of s.units){
  if(u.side!==ship.side||u.hp<=0||u.state!=='READY'||u.campaignId||u.exerciseId||u.prisonerId||u.transportUnitId)continue;
  if(!isFootUnit(u)&&!isArmorUnit(u))continue;
  const size=weight(u),a=actor(sim,u);
  if(!a||a.x<0||used+size>capacity||dist(a,staging)>80)continue;
  const mode=u.vehicleId?'car':'walk',route=sim.plan(a,staging,mode,[u.depotId,dock.id].filter(Boolean),'landing-load');
  if(!route)continue;
  used+=size;ordered++;
  (ship.boardingTroopIds??=[]).push(u.id);
  ship.state='BOARDING_TROOPS';
  u.state='BOARDING_TRANSPORT';u.boardingCarrierId=ship.id;
  sim.start(a,route,u.vehicleId?'RESPONDING':'WALK_TROOP_BOARD','defense_landing_board');
 }
 return ordered?{ok:true,ordered}:{ok:false,reason:'沒有可到碼頭登艦的步兵或戰車，或艙位已滿'};
}
GameCity.prototype.landDefenseUnits=function(id,goal){
 const sim=this.sim,terrain=root.BayfrontTerrain,ship=ensure(sim).units.find(u=>u.id===id&&u.side==='player');
 if(!ship||!TYPES[ship.kind].landingCapacity||!ship.troopUnitIds?.length||ship.state!=='READY')
  return {ok:false,reason:'請先讓登陸艦裝載部隊並等待艦艇就緒'};
 if(root.BayfrontMode?.get(this)==='city')return {ok:false,reason:'請切換為戰爭模式'};
 const neighbor=root.BayfrontNeighbor.ensure(sim);
 if(sim.clock<neighbor.ceasefireUntil)return {ok:false,reason:'停戰緩衝尚未結束'};
 if(!Number.isFinite(goal?.x)||!Number.isFinite(goal.y)||goal.x>terrain.RIVER.west||goal.y<10||goal.y>270)
  return {ok:false,reason:'請點選西嶺市河岸的道路旁作為登陸點'};
 const shore={x:terrain.RIVER.west-1,y:goal.y},link={x:terrain.RIVER.westRoad,y:goal.y};
 if(!root.BayfrontNeighbor.path(sim,shore,link,'car')||!root.BayfrontNeighbor.path(sim,shore,link,'walk'))
  return {ok:false,reason:'該河岸沒有可接通的車道與步道'};
 ship.landingShore=shore;
 if(!routeUnit(sim,ship,{x:terrain.RIVER.west+3,y:goal.y},'defense_landing')){
  delete ship.landingShore;
  return {ok:false,reason:'登陸艦無法航行到該河岸'};
 }
 ship.mission='amphibious';
 return {ok:true};
};
GameCity.prototype.loadTroops=function(carrierId){const sim=this.sim,s=ensure(sim),c=s.units.find(u=>u.id===carrierId&&u.side==='player');if(c&&TYPES[c.kind].landingCapacity)return landingLoad(sim,c);if(!c||!TYPES[c.kind].troopCapacity)return {ok:false,reason:'此單位沒有搭載步兵的艙位'};const cap=TYPES[c.kind].troopCapacity,seated=(c.troopUnitIds||[]).length+(c.boardingTroopIds||[]).length;if(seated>=cap)return {ok:false,reason:'艙位已滿（'+seated+'／'+cap+'）'};const a=actor(sim,c);if(!a)return {ok:false,reason:'載具沒有現場位置'};if(!BOARD2.includes(c.state))return {ok:false,reason:'載具需先停穩（就緒）才能裝載步兵'};const pool=s.units.filter(u=>u.side==='player'&&u.kind==='infantry'&&!u.transportUnitId&&!u.boardingCarrierId&&IDLE2.includes(u.state)&&dist(actor(sim,u),a)<=8).sort((p,q)=>dist(actor(sim,p),a)-dist(actor(sim,q),a));let n=0;for(const t of pool){if(n>=cap-seated)break;if(boardTroop(sim,c,t))n++;}if(!n)return {ok:false,reason:'8 公尺內沒有可登機的步兵班；先把步兵調到載具旁'};return {ok:true,count:n};};
GameCity.prototype.airdropUnit=function(unitId,goal){const sim=this.sim,s=ensure(sim),u=s.units.find(x=>x.id===unitId&&x.side==='player');if(!u||!TYPES[u.kind].air||!TYPES[u.kind].troopCapacity)return {ok:false,reason:'請选择可空投的運輸直升機或傘兵運輸機'};if(!(u.troopUnitIds||[]).length)return {ok:false,reason:'機上沒有搭載步兵，請先讓步兵登機'};if(!ACTIVE3.includes(u.state))return {ok:false,reason:'單位目前無法接受空投命令'};if(!Number.isFinite(goal?.x)||!Number.isFinite(goal?.y)||goal.x<0||goal.y<0||goal.x>=this.s.n||goal.y>=this.s.n)return {ok:false,reason:'空投點需位於本市範圍內'};if(!routeUnit(sim,u,goal,'defense_guard'))return {ok:false,reason:'找不到可飛行的空投航線'};u.mission='airdrop';u.dropPoint={x:goal.x,y:goal.y};return {ok:true};};
// Supply and rescue columns work from real state: trucks draw ammunition out of magazines and
// hand it to units that are running dry, while medics stabilise battlefield casualties so those
// people recover without waiting for a civilian ambulance.
const MEDIC_REACH=26,SUPPLY_REACH=12,SUPPLY_SEEK=80,SUPPLY_AMMO_RATE=12,SUPPLY_MISSILE_RATE=2;
function supplySource(sim,u,a){let best=null,bd=Infinity;for(const l of sim.city.s.lots){if(!open(l)||!['barracks','arsenal','gunfactory'].includes(l.type))continue;const mag=l.type==='barracks'?magazineFor(l):null,ammo=mag?mag.ammo:availableMunitions(sim,l,'ammo'),missiles=mag?mag.missiles:availableMunitions(sim,l,'missiles');if(ammo<1&&missiles<1)continue;const at=F.local(l,l.w-2,l.h-2),d=dist(a,at);if(d<bd){bd=d;best={lot:l,at,d,mag};}}return best;}
function resupplyTarget(sim,u,a){const s=ensure(sim);let best=null,bd=Infinity;for(const v of s.units){if(v.side!==u.side||v===u||v.hp<=0)continue;if(!ACTIVE3.includes(v.state))continue;const spec=TYPES[v.kind];if(!spec||(spec.support&&spec.support!=='command')||!(spec.ammo>0))continue;const at=actor(sim,v);if(!at)continue;const type=spec.ammoType||'ammo',cargo=type==='missiles'?(u.cargoMissiles||0):(u.cargo||0),deficit=spec.ammo-(v.ammo||0);if(cargo<=0||deficit<spec.ammo*.25)continue;const d=dist(a,at);if(d>SUPPLY_SEEK)continue;if(d<bd){bd=d;best={unit:v,at,d,type,deficit};}}return best;}
function logistics(sim,dt){const s=ensure(sim);if(sim.clock<(s.nextLogistics||0))return;s.nextLogistics=sim.clock+1;
 for(const p of sim.s.people){const w=p.combatWound;if(!w?.evacuatedAt||sim.clock<w.evacuatedAt)continue;p.health=100;delete p.combatWound;log(sim,'CombatWoundFieldTreated',{personId:p.id,medicId:w.medicId});}
 for(const u of s.units){if(u.side!=='player'||u.hp<=0)continue;const spec=TYPES[u.kind];if(!spec?.support)continue;if(u.campaignId||u.campaignSupport)continue;const a=actor(sim,u);if(!a)continue;
  if(spec.support==='supply'){u.cargo??=spec.cargo||60;u.cargoMissiles??=spec.cargoMissiles||6;const full=spec.cargo||60,fullMissiles=spec.cargoMissiles||6;if(u.state!=='READY')continue;
   const target=resupplyTarget(sim,u,a);
   if(target&&target.d<=SUPPLY_REACH){const key=target.type==='missiles'?'cargoMissiles':'cargo',rate=target.type==='missiles'?SUPPLY_MISSILE_RATE:SUPPLY_AMMO_RATE,take=Math.min(u[key],target.deficit,rate);if(take>0){u[key]=round(u[key]-take);target.unit.ammo=round((target.unit.ammo||0)+take);delete target.unit.ammoShortage;u.mission='guard';u.guardPoint=null;log(sim,'FieldResupply',{unitId:target.unit.id,by:u.id,amount:take,ammoType:target.type});}u.logisticsStatus='正在補給'+(TYPES[target.unit.kind].name||'單位');continue;}
   if(target){if(u.mission!=='resupply'||!u.guardPoint||dist(u.guardPoint,target.at)>6){if(routeUnit(sim,u,{x:target.at.x,y:target.at.y},'defense_guard',[u.loadedAtLotId])){u.mission='resupply';u.guardPoint={x:target.at.x,y:target.at.y};u.logisticsStatus='前往補給'+(TYPES[target.unit.kind].name||'單位');}else u.logisticsStatus='找不到前往待補給單位的車道';}continue;}    const baseLot=sim.lot(u.depotId),baseMag=baseLot&&baseLot.type==='barracks'?magazineFor(baseLot):null,arsenalForBase=baseMag?(nearestArsenal(sim,a,'ammo',true)||nearestArsenal(sim,a,'missiles',true)):null;
    if(baseMag&&arsenalForBase){const room=baseMag.capacity.ammo-baseMag.ammo,loaded=(u.cargo||0)+(u.cargoMissiles||0);
     if(loaded<1&&room>=1){const at=F.local(arsenalForBase,arsenalForBase.w-2,arsenalForBase.h-2),d=dist(a,at);if(d>SUPPLY_REACH){
      if(sim.clock<(u.nextMunitionsRoute||0))continue;
      const sources=munitionsLots(sim).filter(l=>availableMunitions(sim,l,'ammo')>=1||availableMunitions(sim,l,'missiles')>=1)
       .map(l=>({lot:l,point:F.local(l,l.w-2,l.h-2)}));
      sources.sort((first,second)=>dist(a,first.point)-dist(a,second.point));
      const reachable=sources.find(source=>routeUnit(sim,u,source.point,'defense_guard',[source.lot.id,u.loadedAtLotId]));
      if(reachable){
       u.mission='resupply';
       u.guardPoint=reachable.point;
       u.logisticsStatus='前往'+CAT[reachable.lot.type].name+'載彈';
      }else{
       u.nextMunitionsRoute=sim.clock+10;
       u.logisticsStatus='找不到往返有庫存供應點的車道';
      }
      continue;
     }
      const takeAmmo=drawMunitions(sim,arsenalForBase,'ammo',Math.min(full,40)),takeMissiles=drawMunitions(sim,arsenalForBase,'missiles',Math.min(fullMissiles,6));if(takeAmmo<=0&&takeMissiles<=0){u.logisticsStatus='軍需彈藥庫尚無庫存：等軍需員到班與工業品送達';continue;}
      u.cargo=round((u.cargo||0)+takeAmmo);u.cargoMissiles=round((u.cargoMissiles||0)+takeMissiles);u.mission='guard';u.guardPoint=null;u.loadedAtLotId=arsenalForBase.id;u.logisticsStatus='已從'+CAT[arsenalForBase.type].name+'載彈';log(sim,'GarrisonSuppliesLoaded',{unitId:u.id,lotId:arsenalForBase.id,ammo:takeAmmo,missiles:takeMissiles});continue;}
     if(loaded>0&&room>=1){const at=F.local(baseLot,baseLot.w-2,baseLot.h-2),d=dist(a,at);if(d>SUPPLY_REACH){if(u.mission!=='resupply'||!u.guardPoint||dist(u.guardPoint,at)>6){if(routeUnit(sim,u,{x:at.x,y:at.y},'defense_guard',[baseLot.id,u.loadedAtLotId])){u.mission='resupply';u.guardPoint={x:at.x,y:at.y};u.logisticsStatus='返回軍營彈藥庫卸彈';}else u.logisticsStatus='找不到返回軍營彈藥庫的車道';}continue;}
      const giveAmmo=Math.min(room,u.cargo||0),giveMissiles=Math.min(baseMag.capacity.missiles-baseMag.missiles,u.cargoMissiles||0);if(giveAmmo>0){baseMag.ammo=round(baseMag.ammo+giveAmmo);u.cargo=round((u.cargo||0)-giveAmmo);}if(giveMissiles>0){baseMag.missiles=round(baseMag.missiles+giveMissiles);u.cargoMissiles=round((u.cargoMissiles||0)-giveMissiles);}if(giveAmmo>0||giveMissiles>0)log(sim,'BarracksMagazineReplenished',{unitId:u.id,lotId:baseLot.id,ammo:giveAmmo,missiles:giveMissiles});u.mission='guard';u.guardPoint=null;u.logisticsStatus='已補滿軍營彈藥庫';continue;}}
    if(u.cargo>=full&&u.cargoMissiles>=fullMissiles){u.logisticsStatus='彈藥滿載，待命';continue;}
   const source=supplySource(sim,u,a);
   if(!source){u.logisticsStatus='附近沒有可補給的彈藥庫存';continue;}
   if(source.d>SUPPLY_REACH){if(u.mission!=='resupply'||!u.guardPoint||dist(u.guardPoint,source.at)>6){if(routeUnit(sim,u,{x:source.at.x,y:source.at.y},'defense_guard',[source.lot.id,u.loadedAtLotId])){u.mission='resupply';u.guardPoint={x:source.at.x,y:source.at.y};u.logisticsStatus='返回'+CAT[source.lot.type].name+'裝載彈藥';}else u.logisticsStatus='找不到往返'+CAT[source.lot.type].name+'的車道';}continue;}
   const wantAmmo=Math.max(0,full-u.cargo),wantMissiles=Math.max(0,fullMissiles-u.cargoMissiles);if(wantAmmo<=0&&wantMissiles<=0){u.logisticsStatus='彈藥滿載，待命';continue;}
   const mag=source.mag;
   const takeAmmo=mag?Math.min(wantAmmo,Math.floor(mag.ammo),40):drawMunitions(sim,source.lot,'ammo',Math.min(wantAmmo,40));
   const takeMissiles=mag?Math.min(wantMissiles,Math.floor(mag.missiles),6):drawMunitions(sim,source.lot,'missiles',Math.min(wantMissiles,6));
   if(takeAmmo<=0&&takeMissiles<=0){u.logisticsStatus=CAT[source.lot.type].name+'庫存已空';continue;}
   if(mag){mag.ammo=round(mag.ammo-takeAmmo);mag.missiles=round(mag.missiles-takeMissiles);}
   u.cargo=round(u.cargo+takeAmmo);u.cargoMissiles=round(u.cargoMissiles+takeMissiles);u.mission='guard';u.guardPoint=null;u.loadedAtLotId=source.lot.id;u.logisticsStatus='已裝載彈藥';log(sim,'FieldSupplyLoaded',{unitId:u.id,lotId:source.lot.id,ammo:takeAmmo,missiles:takeMissiles});
  }else if(spec.support==='medic'){if(u.nextEvacReset==null)u.nextEvacReset=sim.clock+300;if(sim.clock>=u.nextEvacReset){u.nextEvacReset=sim.clock+300;u.evacUsed=0;}u.logisticsStatus=u.evacuated?'已後送 '+u.evacuated+' 名傷患':'待命後送傷患';}
 }
}
function salvage(sim,dt){const s=ensure(sim);let feet=null;const feetOf=()=>{if(!feet){feet=[];for(const u of s.units){if(u.side!=='player'||u.hp<=0||!isFootUnit(u))continue;if(!ACTIVE3.includes(u.state))continue;const a=actor(sim,u);if(a)feet.push({u,a});}}return feet;};const arr=s.units;for(let ti=0;ti<arr.length;ti++){const t=arr[ti];if(t.hp>0||t.state!=='DISABLED'||t.side!=='neighbor')continue;const spec=TYPES[t.kind],ta=actor(sim,t);if(!ta)continue;let bu=null,ba=null,bd=Infinity;for(const f of feetOf()){const d=Math.hypot(f.a.x-ta.x,f.a.y-ta.y);if(d<bd){bd=d;bu=f.u;ba=f.a;}}if(!bu)continue;if(sim.clock>=(t.nextSalvage||0)){t.nextSalvage=sim.clock+5;const need=Math.max(0,(TYPES[bu.kind].ammo||0)-(bu.ammo||0)),take=Math.min(need,t.ammo||0);if(take>0){bu.ammo=(bu.ammo||0)+take;t.ammo-=take;}if((t.cash||0)>0){sim.city.s.funds=round(sim.city.s.funds+t.cash);log(sim,'SeizedEnemySupplies',{unitId:bu.id,targetId:t.id,ammo:take,cash:t.cash});t.cash=0;}else if(take>0)log(sim,'SeizedEnemySupplies',{unitId:bu.id,targetId:t.id,ammo:take,cash:0});}if(!spec||t.vehicleId==null||spec.air||bd>4.5||bu.kind!=='infantry')continue;if(t.hijackBy!==bu.id){t.hijackBy=bu.id;t.hijackAt=0;}t.hijackAt=(t.hijackAt||0)+dt;if(t.hijackAt<6)continue;const p=sim.person(bu.personId);let depot=sim.lot(bu.depotId);if(!depot||!open(depot))depot=sim.city.s.lots.find(l=>l.type==='barracks'&&open(l));t.side='player';t.depotId=depot?depot.id:null;t.mission='guard';t.guardPoint=null;t.state='READY';delete t.neighborBaseId;delete t.raidId;delete t.campaignId;delete t.exerciseId;t.hp=Math.max(t.hp,Math.round(spec.hp*.45));t.targetUnitId=null;t.nextShot=sim.clock+2;t.hijackBy=null;t.hijackAt=0;if(p&&!p.deceased){p.defenseUnitId=t.id;p.state='IN_DEFENSE_VEHICLE';p.x=ta.x;p.y=ta.y;t.crewIds=[p.id];const car=t.vehicleId!=null?sim.car(t.vehicleId):null;if(car){car.driver=p.id;car.personId=p.id;}}else t.crewIds=[];const bi=s.units.indexOf(bu);if(bi>=0)s.units.splice(bi,1);feet=null;log(sim,'EnemyVehicleHijacked',{unitId:t.id,kind:t.kind,by:bu.id});}}
function airdrops(sim){const s=ensure(sim);for(const u of s.units){if(u.side!=='player'||!u.airborne||!TYPES[u.kind].air)continue;const goal=u.dropPoint||(u.campaignId?null:null);if(!goal||!(u.troopUnitIds||[]).length)continue;const a=actor(sim,u);if(!a||dist(a,goal)>10)continue;const carried=[...(u.troopUnitIds||[])];unloadTroops(sim,u);for(const id of carried){const t=s.units.find(x=>x.id===id);if(!t)continue;t.airDroppedAt=sim.clock;if(t.ammo>0)t.ammo=Math.max(1,t.ammo-1);}s.drops.push({x:a.x,y:a.y,at:sim.clock,kind:'parachute',count:carried.length});log(sim,'AirborneAssaultLanded',{unitId:u.id,troops:carried.length,x:Math.round(a.x),y:Math.round(a.y)});u.dropPoint=null;u.mission='guard';const depot=sim.lot(u.depotId);if(depot&&routeUnit(sim,u,F.local(depot,depot.w-2,depot.h-2),'defense_guard',[depot.id]))log(sim,'AirborneGroupReturning',{unitId:u.id});else u.state='READY';}}
root.BayfrontDefense={CombatIndex,routeUnit,newUnits,boardTroop,unloadTroops,nearestTarget,legacyTarget,TYPES,crewNeeded,crewShortfall,abandonUnit,raidTouch,raidReport,FIELD_SPECS,fieldWork,coverFor,airdrops,salvage,ensure,eligibleForJob,actor,newUnit,routeUnit,enemyReturn,combatDeath,requestCombatMedical,applyCombatDamage,magazineFor,arsenalStock,arsenalLots,munitionsLots,drawMunitions,nearestArsenal,hallGuards,hallGuardCount,guardDetail,veteranCount,gendarmerie,careerPriority:(p,l)=>{const t=l?.type;if(t==='hall')return p.hallGuard===l.id?9:p.veteran?0:2;if(['power','water','sewage','police','fire','hospital','market','harbor'].includes(t))return 7;if(['busdepot','rescue','garbage','recycle','farm','orchard','livestock','foodfactory'].includes(t))return 6;if(t==='arsenal')return 8;if(t==='academy'&&(p.education||0)>=2)return 4;if((t==='barracks'||t==='navalbase')&&p.securityCertificates?.military&&!p.veteran)return 3;if(['securitypost','detention'].includes(t))return 5;return 0},sweepMinefields,isFootUnit,isArmorUnit,escortCount,hangarFree,parkFree,nearestAirbase};if(typeof module!=='undefined')module.exports=root.BayfrontDefense;
})(typeof globalThis!=='undefined'?globalThis:this);
