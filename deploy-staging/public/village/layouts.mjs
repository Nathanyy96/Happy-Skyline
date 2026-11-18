// 152 ORIGINAL procedural rival villages: eight tactical families for each of 19 town levels.
import {BUILDINGS,MAP_SIZE,buildingLimit,maxLevelFor,LAYOUTS_PER_TIER} from './data.mjs';
export const LAYOUTS=[
 {name:'環形護心陣',kind:'ring'},
 {name:'蒼翼雙堡陣',kind:'wings'},
 {name:'盤龍迷徑陣',kind:'spiral'},
 {name:'四隅星守陣',kind:'corners'},
 {name:'裂峰斜陣',kind:'diagonal'},
 {name:'月牙環陣',kind:'crescent'},
 {name:'十字岩陣',kind:'cross'},
 {name:'散星群堡陣',kind:'islands'}
];
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const rand=(x,y,seed)=>{let n=Math.imul(x*211+y*2791+seed*997,1664525);n^=n>>>15;n=Math.imul(n,2246822507);return ((n^(n>>>13))>>>0)/4294967296;};
function clear(base,type,x,y){
 const d=BUILDINGS[type];if(x<1||y<1||x+d.size>MAP_SIZE-1||y+d.size>MAP_SIZE-1)return false;
 return !base.some(b=>x<b.x+BUILDINGS[b.type].size&&x+d.size>b.x&&y<b.y+BUILDINGS[b.type].size&&y+d.size>b.y);
}
function attract(variant,n,kind,tier){
 const theta=n*2.3999632297+variant*.8+tier*.1;
 const r=kind==='defense'?5+(n%4)*1.55:kind==='storage'?7.5+(n%3)*1.5:11+(n%3);
 const c=Math.cos(theta),s=Math.sin(theta);
 switch(variant){
  case 0:return [22+c*r,22+s*r];
  case 1:return [22+(n%2?-1:1)*(6+n%4)+s*2,22+s*r*.75];
  case 2:{const v=n*.76+tier*.1,rr=3+(n%18)*.65;return [22+Math.cos(v)*rr,22+Math.sin(v)*rr];}
  case 3:return [22+(n%2?-1:1)*(7+n%3),22+(n%4>1?-1:1)*(7+n%3)];
  case 4:return [22+c*r*.8+(n%3-1)*3,22+c*r*.8-(n%3-1)*3];
  case 5:return [22+c*r,20+Math.abs(s)*r-5];
  case 6:return n%2?[22+c*1.5,22+s*r]:[22+c*r,22+s*1.5];
  default:return [22+Math.cos(n*2.13)*r,22+Math.sin(n*1.47)*r];
 }
}
function bestSlot(base,type,variant,n,tier){
 const d=BUILDINGS[type],a=attract(variant,n,d.defense?'defense':d.storage?'storage':'other',tier);let best=null,score=Infinity;
 for(let y=1;y<MAP_SIZE-d.size;y++)for(let x=1;x<MAP_SIZE-d.size;x++){
  if(!clear(base,type,x,y))continue;
  const d2=(x+d.size/2-a[0])**2+(y+d.size/2-a[1])**2+rand(x,y,n+tier*211+variant*2001)*2;
  if(d2<score){score=d2;best=[x,y];}
 }return best;
}
export function generateLayout(tier,variant){
 if(!Number.isInteger(tier)||tier<1||tier>19||!Number.isInteger(variant)||variant<0||variant>=LAYOUTS_PER_TIER)throw Error('invalid opponent tier/layout');
 const base=[],d=BUILDINGS,root=variant%2?19:20;let seed=1;
 function add(type,x,y){if(tier<d[type].unlock||!clear(base,type,x,y))return false;
  const level=type==='hearth'?tier:Math.min(maxLevelFor(type,tier),tier*2,Math.max(1,Math.round(tier*.75+rand(x,y,variant+tier)*tier*.45)));
  base.push({id:base.length+1,type,x,y,level,hp:Math.round(d[type].hp*(1+.33*(level-1)))});return true;
 }
 add('hearth',root,root);
 const arr=['sentry','cannon','mortar','ballista','goldvault','aethervault','goldmine','well','skyward','barracks','camp','ember','archive','watchfire','spellworks','shadowwell','shadowvault','prism','sanctuary','wardstone','stormspire','guardian','menagerie','squadforge','traps'];
 for(const type of arr){
  if(d[type].unlock>tier)continue;
  const limit=buildingLimit(type,tier);
  const count=(type==='traps'?Math.min(limit,Math.ceil(tier*.65)):type==='sentry'?Math.min(limit,1+Math.floor(tier/3)):type==='goldmine'||type==='well'?Math.min(limit,1+Math.floor(tier/4)):type==='wall'?0:type==='camp'?Math.min(limit,1+Math.floor(tier/5)):Math.min(limit,1+Math.floor((tier-d[type].unlock)/6)));
  for(let i=0;i<count;i++){const at=bestSlot(base,type,variant,seed++,tier);if(at)add(type,...at);}
 }
 if(tier>=2){
  const goal=Math.min(buildingLimit('wall',tier),Math.floor(12+tier*8));
  for(let k=0;k<goal*6&&base.filter(x=>x.type==='wall').length<goal;k++){
   const theta=k*2.399963+variant*.3,ring=variant===2?1+Math.floor(k/34):1+(k%4===0?1:0);
   const r=(6+ring*4)*(variant===4?1+Math.sin(theta)*.12:1);
   let x=Math.round(22+Math.cos(theta)*r),y=Math.round(22+Math.sin(theta)*r);
   if(variant===1)x=Math.round(x+(k%3-1)*2);
   if(variant===6){if(k%2)x=Math.round(22+Math.cos(theta)*2);else y=Math.round(22+Math.sin(theta)*2);}
   if(variant===5)y=Math.round(y-3);
   if(rand(k,tier,variant)<.12)continue;
   add('wall',x,y);
  }
 }
 return {tier,variant,name:LAYOUTS[variant].name,buildings:base};
}
export function allLayouts(){
 const result=[];for(let tier=1;tier<=19;tier++)for(let variant=0;variant<LAYOUTS_PER_TIER;variant++)result.push(generateLayout(tier,variant));
 return result;
}
