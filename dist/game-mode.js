/* BayfrontMode: war-mode / city-mode split shared by the 3D client and the sim.
 * war: barracks, academy, arsenals and war-industry plants plus utilities and
 * leisure; no commercial or office lots. city: no military lots at all; the
 * neighbor is redesigned as a trading partner instead of an attacker.
 * Saves without a mode keep legacy behaviour ('classic': everything allowed). */
(function(root){
'use strict';
var WAR_HIDDEN={com:1,food:1,entertainment:1,office:1};
var CITY_HIDDEN={academy:1,barracks:1,securitypost:1,detention:1,arsenal:1,chemicalplant:1,gunfactory:1,motorpool:1,airbase:1,navalbase:1};
var CITY_HIDDEN_CATS={defense:1};
var WAR_HIDDEN_ZONES={com:1};
var NAMES={war:'戰爭模式',city:'城市模式',classic:'自由模式'};
function valid(m){return m==='war'||m==='city';}
function fromURL(){try{var m=new URLSearchParams(location.search).get('mode');return valid(m)?m:null;}catch(e){return null;}}
function raw(city){if(!city)return null;var s=city.s||city.state;return (s&&s.mode)||null;}
function get(city){var m=raw(city);if(valid(m))return m;var lots=(city&&(city.s||city.state||{}).lots)||(city&&(city.s||city.state||{}).buildings);if(lots&&lots.length)return 'classic';return null;}
function set(city,m){if(!valid(m))return false;var s=city.s||city.state;if(!s)return false;s.mode=m;return true;}
/* New games without an explicit choice default to peaceful city mode;
 * legacy saves that already have buildings keep everything ('classic'). */
function boot(city,urlMode){
  if(!city||!city.s)return 'city';
  if(valid(urlMode)){city.s.mode=urlMode;return urlMode;}
  if(valid(city.s.mode))return city.s.mode;
  city.s.mode=(city.s.lots&&city.s.lots.length)?'classic':'city';
  return city.s.mode;
}
function baseType(tool){if(!tool)return null;return tool.indexOf('zone_')===0?tool.slice(5):tool;}
function blockedReason(tool,mode){
  if(!valid(mode))return null;
  var t=baseType(tool);
  if(mode==='war'&&(WAR_HIDDEN[t]||(tool.indexOf('zone_')===0&&WAR_HIDDEN_ZONES[t])))
    return '戰爭模式不提供商業與辦公：專注生產軍需、補給與作戰';
  if(mode==='city'&&CITY_HIDDEN[t])
    return '城市模式不設軍事設施：鄰城是貿易夥伴，不會來襲';
  return null;
}
function hiddenCat(cat,mode){return mode==='city'&&!!CITY_HIDDEN_CATS[cat];}
function name(mode){return NAMES[mode]||NAMES.classic;}
root.BayfrontMode={valid:valid,fromURL:fromURL,get:get,set:set,boot:boot,blockedReason:blockedReason,hiddenCat:hiddenCat,name:name,WAR_HIDDEN:WAR_HIDDEN,CITY_HIDDEN:CITY_HIDDEN};
})(typeof globalThis!=='undefined'?globalThis:this);
