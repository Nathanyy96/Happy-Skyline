/* War-mode industry: chemical, firearms and military-vehicle plants.
 * Only placeable in war mode (see BayfrontMode); recipes run through the
 * generic factory system in operations.js. Motorpool presence discounts
 * defense deployment (see deployDefenseUnit). */
(function(root){
'use strict';
var CAT=root.Bayfront.CAT,F=root.BayfrontFine;
var LOTS={chemicalplant:[30,24],gunfactory:[24,20],motorpool:[26,22],airbase:[40,34]};
for(var k in LOTS)F.LOTS[k]=LOTS[k];
CAT.chemicalplant={name:'化工廠',icon:'☗',group:'defense',cost:14000,staff:[10,0,0],use:[26,20,20],upkeep:120,minEducation:1,desc:'原料提煉軍需工業品，直供彈藥廠與軍需彈藥庫；戰爭模式限定。'};
CAT.gunfactory={name:'槍械廠',icon:'⛉',group:'defense',cost:16000,staff:[8,0,0],use:[22,18,18],upkeep:140,minEducation:1,desc:'把工業品製成彈藥，與軍需彈藥庫並行供彈；戰爭模式限定。'};
CAT.motorpool={name:'軍用車輛廠',icon:'⛟',group:'defense',cost:18000,staff:[8,0,0],use:[24,18,18],upkeep:150,minEducation:1,desc:'整備並停放軍用車輛：每座提供 12 個集結停放位＋ 6 個飛機機庫位，軍營編滿基本編制後仍可繼續生產；新出廠的飛機自動飛往車庫機庫停放並慢慢修好；受損車輛回廠修復；營運中時全軍部署費七折；戰爭模式限定。'};
CAT.airbase={name:'軍用機場',icon:'✈',group:'defense',cost:26000,staff:[10,0,0],use:[30,24,24],upkeep:220,minEducation:2,desc:'跑道、機庫、油料與飛行訓練：所有飛機（偵察機、直升機、F-16／F-35／A-10、攔截機、轟炸機）都必須有營運中的機場才能編組與起降；有人機飛行員須先在機場完成至少一次練習起降才能開火；偵察機從這裡出動，把敵方設施位置寫進情報；戰爭模式限定。'};
if(root.BayfrontResearch){
  root.BayfrontResearch.JOB_SECTORS.chemicalplant=[['industry',1.1],['military',.5]];
  root.BayfrontResearch.JOB_SECTORS.gunfactory=[['industry',.9],['military',.8]];
  root.BayfrontResearch.JOB_SECTORS.motorpool=[['industry',.5],['military',.7]];
  root.BayfrontResearch.JOB_NAMES.chemicalplant='化工廠';
  root.BayfrontResearch.JOB_NAMES.gunfactory='槍械廠';
  root.BayfrontResearch.JOB_NAMES.motorpool='軍用車輛廠';
  root.BayfrontResearch.JOB_SECTORS.airbase=[['military',1],['industry',.3]];
  root.BayfrontResearch.JOB_NAMES.airbase='軍用機場';
}
})(typeof globalThis!=='undefined'?globalThis:this);
