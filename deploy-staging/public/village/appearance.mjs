import {BUILDINGS,maxLevelFor} from './data.mjs';

const caps=Object.fromEntries(Object.keys(BUILDINGS).map(type=>[type,maxLevelFor(type,19)]));
const upgradeable=Object.keys(caps).filter(type=>caps[type]>1);
const details=[
 'blue-pennant','vent-stack','wood-railing','stone-buttress',
 'brass-tank','copper-railing','blue-lantern','chimney-pots',
 'slate-dormer','white-pennant','arched-window','metal-stair',
 'bronze-parapet','slate-finial','rune-molding','lookout-cupola'
];
export const buildingUpgradeSprites=[
 ...upgradeable.flatMap(type=>[type+'-reinforced',type+'-elite']),
 ...details.map(detail=>'detail-'+detail)
];

const lowDetails=[2,3,5,12,14,10,6,13];
const machineDetails=[1,4,5,7,6,11,3,12];
const towerDetails=[2,6,12,0,13,15,9,14];
const civicDetails=[0,8,3,9,10,7,13,15];

function design(type,level){
 const cap=caps[type];
 if(level<=1||cap<=1)return {body:type,stage:1};
 const stage=level>=Math.max(3,Math.ceil(cap*.65))?3:2;
 const body=type+(stage===3?'-elite':'-reinforced');
 if(level===2)return {body,stage};

 const building=BUILDINGS[type];
 const low=type==='wall'||type==='traps';
 const machine=building.produces||building.storage||['cannon','mortar','watchfire','siegeworkshop'].includes(type);
 const parts=low?lowDetails:machine?machineDetails:building.defense?towerDetails:civicDetails;
 const index=level-3;
 const detail='detail-'+details[parts[index%parts.length]];
 const position=Math.floor(index/parts.length);
 return {body,stage,detail,position,low};
}

const plans=Object.fromEntries(Object.entries(caps).map(([type,cap])=>[
 type,Array.from({length:cap},(_,index)=>design(type,index+1))
]));

export function buildingAppearance(type,level){
 const index=Math.max(1,Math.min(caps[type],Math.floor(level)||1))-1;
 return plans[type][index];
}
