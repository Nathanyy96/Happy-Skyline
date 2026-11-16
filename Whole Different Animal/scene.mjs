import { habitats, species } from './ecosystem.mjs';
import { createTerrain } from './terrain.mjs';

const worldWidth=14400, worldHeight=4800;
const anchors=[
  [1280,3450],[1720,1700],[4110,3630],[2860,2250],[6340,870],
  [3030,2440],[4100,780],[4950,1870],[6280,3350],[1240,680],
  [9320,1955],[12300,2200],[10560,1000],[12900,710],[9600,3470],[12720,3980],
];
const ponds=[
  [578,3015],[2240,2040],[5150,3900],[3480,1940],[6300,1050],
  [4210,2240],[4550,1020],[3220,2660],[6300,3430],[1690,1070],
  [9340,1500],[12730,2410],[10830,934],[14150,1085],[9260,3500],[13150,4070],
];
const waterRadius=[[165,95],[185,100],[100,85],[390,195],[750,520],
  [305,156],[360,160],[730,450],[980,620],[155,85],
  [400,330],[260,170],[480,350],[530,340],[120,95],[470,390]];
const scopes=[[1020,915],[820,850],[1100,900],[710,500],[1050,790],
  [1600,520],[640,430],[810,650],[950,790],[830,530],
  [1780,1330],[1700,1220],[1740,1060],[1680,900],[1780,1230],[1560,1040]];
const waterOnly=new Set([4,7,8]);
const defaultLayer=r=>r===5 ? 'cave' : r===7 || r===8 ? 'water' : 'surface';
const renderImage=name=>{
  const asset=new Image();
  asset.src='./assets/'+name+'.webp';
  return asset;
};
const terrain=createTerrain(worldWidth,worldHeight);
const atlas=renderImage('wildlife-atlas');
const animatedSprites={
  L01:{
    name:'hare-motion',width:62,fps:12,
    frames:[[40,89,374,286],[431,73,458,262],[940,106,396,268],[1404,111,348,260],
      [46,493,331,333],[465,609,344,217],[921,470,313,356],[1291,663,455,168]],
  },
  L30:{
    name:'fox-motion',width:83,fps:13,
    frames:[[22,135,403,179],[470,180,402,179],[918,185,373,171],[1354,129,391,240],
      [34,558,357,254],[464,643,386,167],[907,564,391,218],[1374,618,350,194]],
  },
};
const nearZoom=.55;
const spriteRects=[
  [50,22,277,298],[388,75,363,241],[792,13,339,319],[1161,71,362,240],
  [14,354,366,310],[386,417,376,182],[774,385,366,264],[1159,396,370,208],
  [19,708,353,278],[398,745,345,192],[772,713,354,280],[1160,780,364,155],
];
const photos=new Map();
function registerPhotos(image,rects,ids) {
  for(const [cell,key] of ids.entries()) {
    if(key) photos.set(key,{image,rect:rects[cell]});
  }
}
registerPhotos(atlas,spriteRects,['L01','L30','L05','L31','N05','W32','W23','C01','L13','W21','W35','C02']);
registerPhotos(renderImage('highland-animals'),[
  [11,108,407,183],[441,132,309,162],[786,8,384,308],[1213,85,288,221],
  [20,373,299,268],[411,349,295,266],[816,342,312,324],[1188,366,338,246],
  [8,720,410,263],[418,644,338,343],[763,727,386,248],[1171,781,353,186],
],['N02','N01','L15','L24','N06','A04','L26','A07',null,'L06','L32',null]);
registerPhotos(renderImage('reef-animals'),[
  [31,102,301,203],[367,127,341,152],[725,120,355,167],[1092,132,341,132],
  [15,432,327,235],[373,462,342,171],[815,381,187,301],[1086,383,342,281],
  [10,819,344,152],[374,806,350,167],[724,804,351,176],[1099,769,341,255],
],['W22','N38',null,'N39','N33',null,'N30','N32','N29',null,null,'W26']);
registerPhotos(renderImage('savanna-animals'),[
  [12,96,367,245],[393,113,305,220],[711,118,367,216],[1124,11,302,339],
  [9,447,333,219],[342,466,364,193],[721,452,365,206],[1094,433,341,226],
  [11,751,296,280],[307,822,334,173],[672,760,350,247],[1022,827,418,161],
],['L11','L09','L33','L10','L36','L35','W10','E01','E04','E02','E03','E10']);
registerPhotos(renderImage('tropical-animals'),[
  [3,122,384,209],[387,98,314,251],[734,145,332,192],[1081,130,364,203],
  [9,459,366,182],[386,469,331,171],[745,458,325,204],[1070,458,378,197],
  [8,722,380,346],[407,810,318,235],[742,748,353,312],[1144,848,264,190],
],['E25','E26','E27','E28','L42','E29','E30','E31','E32','E33','E34','E36']);
registerPhotos(renderImage('northern-animals'),[
  [8,102,351,196],[375,9,345,322],[769,58,273,264],[1080,49,358,255],
  [7,450,350,274],[371,421,342,213],[728,403,361,241],[1089,370,340,285],
  [87,707,205,363],[347,727,347,329],[705,796,403,196],[1128,723,293,331],
],['L04','E41','N13','L07','E42','N08','L37','E43','E53','E55','E54','E56']);
registerPhotos(renderImage('wetland-wildlife'),[
  [39,15,318,300],[372,26,347,303],[727,19,356,303],[1101,23,335,324],
  [16,372,368,306],[384,366,319,319],[729,433,339,224],[1075,464,370,175],
  [2,825,352,150],[365,795,358,235],[731,793,341,207],[1076,796,371,211],
],['A06','A08','E61','E63','E12','E11','W07','W16','E57','E60','E64','E62']);
registerPhotos(renderImage('pelagic-wildlife'),[
  [6,116,364,198],[370,127,355,180],[725,130,363,176],[1088,125,356,206],
  [9,481,356,106],[369,467,357,131],[726,441,364,179],[1090,471,343,143],
  [5,787,357,184],[375,730,344,244],[719,776,362,195],[1088,798,353,135],
],['W30','W31','W33','W34','W17','W18','W19','W24','W27','W37','N42','N43']);
registerPhotos(renderImage('desert-wildlife'),[
  [27,26,359,291],[405,22,351,284],[779,94,369,212],[1153,56,341,251],
  [15,480,357,150],[393,390,363,258],[794,340,310,322],[1134,421,378,218],
  [25,674,329,332],[376,743,383,255],[780,696,375,308],[1178,707,334,298],
],['E16','E17','E18','E19','E22','E21','E23','E24','E08','E07','E06','E09']);
const standingBirds=new Set(['W36','N06','E04','E09','E23','E24','E33','E53','E56']);
const photoSizes={L11:1.6,L10:1.25,W10:1.4,E28:1.30,E10:1.15,E36:.60,E02:.71,E29:.76,E53:.73,E56:.62,W34:1.65,W31:1.28,W17:.54,W24:.35,W16:.7,E64:.58,E16:1.3,E19:.65,E21:.55,E23:.95};
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
function drawMigration(ctx,world,scale,time) {
  const seen=new Set();
  ctx.save();
  for(const event of world.migrationLog) {
    const key=event.from+':'+event.to;
    if(seen.has(key) || world.day-event.day>48) continue;
    seen.add(key);
    const [x,y]=anchors[event.from], [endX,endY]=anchors[event.to];
    const dx=endX-x, dy=endY-y;
    const cx=(x+endX)/2-dy*.17, cy=(y+endY)/2+dx*.17;
    const color=species[event.index].body==='bird' ? '#f4d987' : '#8af3de';
    ctx.lineWidth=1.6/scale;
    ctx.strokeStyle=color;
    ctx.globalAlpha=.82;
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.quadraticCurveTo(cx,cy,endX,endY);
    ctx.stroke();
    const t=.72+(time*.11+event.index*.03)% .18, inv=1-t;
    const px=inv*inv*x+2*inv*t*cx+t*t*endX;
    const py=inv*inv*y+2*inv*t*cy+t*t*endY;
    const angle=Math.atan2(inv*(cy-y)+t*(endY-cy),inv*(cx-x)+t*(endX-cx));
    ctx.save();
    ctx.translate(px,py);
    ctx.rotate(angle);
    shape(ctx,[[6/scale,0],[-4/scale,-3.5/scale],[-4/scale,3.5/scale]],color);
    ctx.restore();
  }
  ctx.restore();
}
let seed=583177;
function random() {
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return seed/4294967296;
}
function ellipse(ctx,x,y,rx,ry,color,rotation=0) {
  ctx.fillStyle=color;
  ctx.beginPath();
  ctx.ellipse(x,y,rx,ry,rotation,0,Math.PI*2);
  ctx.fill();
}
function shape(ctx,points,color) {
  ctx.fillStyle=color;
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for(const point of points.slice(1)) ctx.lineTo(...point);
  ctx.closePath();
  ctx.fill();
}
function wet(r,x,y) {
  const [px,py]=ponds[r], [rx,ry]=waterRadius[r];
  return waterOnly.has(r) || ((x-px)/rx)**2+((y-py)/ry)**2<1;
}
for(const sprite of Object.values(animatedSprites)) {
  sprite.image=renderImage(sprite.name);
}
const contactShadow=document.createElement('canvas');
contactShadow.width=64;
contactShadow.height=24;
const shadowCtx=contactShadow.getContext('2d');
shadowCtx.translate(32,12);
shadowCtx.scale(1,.375);
const shadowGradient=shadowCtx.createRadialGradient(0,0,3,0,0,30);
shadowGradient.addColorStop(0,'#111b14b5');
shadowGradient.addColorStop(.42,'#111b1466');
shadowGradient.addColorStop(1,'#111b1400');
shadowCtx.fillStyle=shadowGradient;
shadowCtx.fillRect(-32,-32,64,64);

function animatedFrame(actor,time) {
  const sprite=animatedSprites[species[actor.index].id];
  if(!sprite?.image.complete || !sprite.image.naturalWidth || !sprite.frames) return null;
  const state=actor.state;
  let frame=4;
  if(state==='run') frame=Math.floor(time*sprite.fps+actor.phase)%4;
  if(state==='walk') {
    const cadence=Math.floor(time*(actor.index===0 ? 7 : 3)+actor.phase)%4;
    frame=actor.index===0 ? [3,1,2,3][cadence] : [4,5,5,4][cadence];
  }
  if(state==='stalk') frame=actor.index===5 ? 5 : 6;
  if(state==='graze'||state==='feed') frame=actor.index===5 ? 7 : 5;
  if(state==='pounce') frame=actor.index===5 ? 6 : 1;
  if(actor.index===0 && (state==='dead'||(state==='fall' && actor.progress>.55))) frame=7;
  if(actor.index===0 && state==='wait') frame=6;
  return {sprite,frame};
}
const originalModels=[
  {size:.85,body:'#b18155',belly:'#dfbb8f',legs:9,tail:8,ear:13},
  {size:.55,body:'#8f8172',belly:'#d7c9b3',legs:5,tail:20,ear:5},
  {size:1.58,body:'#a56c44',belly:'#dab187',legs:31,tail:10,ear:7,antler:true},
  {size:.62,body:'#819b4b',belly:'#b3c477',insect:'hopper'},
  {size:.55,body:'#d7a03d',belly:'#634a30',insect:'bee'},
  {size:1.22,body:'#c36a38',belly:'#e9c4a2',legs:17,tail:25,ear:9},
  {size:1.45,body:'#858577',belly:'#c7bb9c',legs:23,tail:20,ear:8},
  {size:.9,body:'#9c705b',belly:'#ddd0a9',bird:true},
  {size:.94,body:'#d4bfa5',belly:'#f1e4c9',bird:true},
  {size:1.18,body:'#695a53',belly:'#c1a28d',bird:true},
  {size:.86,body:'#393c45',belly:'#697281',bird:true},
  {size:.47,body:'#ca5938',belly:'#362d27',insect:'beetle'},
  {size:.35,body:'#b8c663',belly:'#637d43',insect:'aphid'},
  {size:.43,body:'#aa7466',belly:'#d1a08b',insect:'worm'},
];
const models=species.map((animal,index)=>{
  if(originalModels[index]) return originalModels[index];
  const base={size:animal.size,body:animal.color,belly:'#e0cfac',legs:15,tail:16,ear:6};
  const shape=animal.body;
  if(shape==='bird') return {...base,bird:true,wing:animal.id==='C01' ? 'bat' : 'feather'};
  if(shape==='insect') return {...base,insect:['L19','L18'].includes(animal.id) ? 'bee' : animal.id==='C05' ? 'spider' : 'beetle'};
  if(shape==='swimmer') return {...base,swimmer:true,large:animal.size>1.1,fin:animal.id};
  if(shape==='shell') return {...base,shell:true};
  if(shape==='reptile') return {...base,legs:7,tail:24,ear:0,reptile:true};
  return {...base,legs:animal.size>1.1 ? 24 : 12,
    antler:['L06','L13','L15'].includes(animal.id),ear:animal.id==='L14' ? 14 : 7};
});
const flies=index=>models[index].bird && !standingBirds.has(species[index].id);
function stroke(ctx,points,color,width) {
  ctx.strokeStyle=color;
  ctx.lineWidth=width;
  ctx.lineCap='round';
  ctx.lineJoin='round';
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for(const point of points.slice(1)) ctx.lineTo(...point);
  ctx.stroke();
}
function renderAnimal(ctx,actor,time,zoom) {
  const m=models[actor.index];
  const motion=actor.state;
  const phase=time*(motion==='run' ? 19 : 9)+actor.phase;
  const stride=motion==='run' ? 11 : motion==='walk' ? 5 : 0;
  const t=actor.progress || 0;
  const leap=motion==='pounce' ? Math.sin(Math.PI*t)*21 : 0;
  const lift=m.bird ? actor.altitude || 0 : m.insect==='bee' && stride ? 13 : 0;
  const hop=actor.index===0 && stride ? Math.abs(Math.sin(phase))*stride*.55 : 0;
  // Enlarge the artwork slightly in the overview so silhouettes remain legible.
  const scale=m.size*Math.max(1,.48/zoom);
  ctx.save();
  ctx.translate(actor.x,actor.y);
  const shadow=Math.max(6,18*scale-lift*.045);
  ctx.globalAlpha=lift>65 ? .4 : 1;
  ctx.drawImage(contactShadow,lift*.15-shadow*1.32,-shadow*.42,shadow*2.64,shadow*.84);
  ctx.globalAlpha=1;
  ctx.scale(actor.side*scale,scale);
  ctx.translate(0,-leap-lift-hop);
  const fall=motion==='fall' ? t : motion==='dead' ? 1 : 0;
  const actorArt=animatedFrame(actor,time);
  const restingHare=actor.index===0 && actorArt?.frame===7;
  if (fall && !restingHare) {
    ctx.translate(0,7*fall);
    ctx.rotate(fall*.44);
    ctx.scale(1,1-fall*.45);
  }
  if(actorArt) {
    const {sprite,frame}=actorArt;
    const [x,y,w,h]=sprite.frames[frame];
    const scale=sprite.width/sprite.frames[0][2];
    const airFrame=actor.index===0 ? frame===1 : frame===0;
    const foot=actor.state==='run' && airFrame ? -5 : 0;
    ctx.drawImage(sprite.image,x,y,w,h,-w*scale/2,-h*scale+foot,w*scale,h*scale);
    ctx.restore();
    return;
  }
  const animal=species[actor.index];
  const sprite=photos.get(animal.id);
  if(sprite?.image.complete && sprite.image.naturalWidth) {
    const [x,y,w,h]=sprite.rect;
    const winged=flies(actor.index), swimming=!!m.swimmer;
    const wide=(winged || swimming ? 75 : 59)*(photoSizes[animal.id] ?? 1);
    const high=wide*h/w;
    const graze=motion==='graze'||motion==='feed';
    const bend=motion==='pounce' ? Math.sin(Math.PI*t)*.18 : stride ? Math.sin(phase)*.045 : 0;
    const flap=winged && lift>20 ? Math.sin(phase*1.5)*.12 : 0;
    ctx.rotate(graze ? .12+Math.sin(phase)*.025 : bend);
    ctx.scale(1+(swimming ? Math.sin(phase)*.035 : 0),1+flap);
    const top=swimming || winged ? -high*.62 : -high;
    ctx.drawImage(sprite.image,x,y,w,h,-wide/2,top,wide,high);
    ctx.restore();
    return;
  }
  const detail=m.belly;
  if (m.swimmer) {
    const sweep=fall ? 0 : Math.sin(phase)*4.8;
    const shark=['W30','W31'].includes(m.fin);
    const cetacean=['W32','W33','W34'].includes(m.fin);
    const belly=m.fin==='W32' ? '#e3e6dc' : '#b7d4cf';
    const body=m.fin==='W32' ? '#344353' : m.body;
    if (['W26','W27'].includes(m.fin)) {
      for (let i=0;i<6;i++) {
        stroke(ctx,[[1,-5+i*1.5],[-9,-9+i*2+sweep],[-20,-11+i*3-sweep]],body,2.8);
      }
      ellipse(ctx,7,-6,13,m.fin==='W26' ? 9 : 5,body);
      ellipse(ctx,6,-8,2,1.4,'#24384b');
    } else if (m.fin==='W23') {
      const paddle=sweep*.58;
      for(const side of [-1,1]) {
        ellipse(ctx,3,-6+side*9,10,3,body,paddle*.16+side*.62);
        ellipse(ctx,-11,-5+side*7,5,2.7,body,side*.45);
      }
      ellipse(ctx,0,-6,14,9,'#597b68');
      ellipse(ctx,1,-7,10,5,'#8ba280');
      ellipse(ctx,15,-6,5,3,body);
    } else {
      ellipse(ctx,0,-5,m.large ? 23 : 16,m.large ? 9 : 6,body);
      ellipse(ctx,3,-2,m.large ? 16 : 12,3,belly);
      if (cetacean) {
        stroke(ctx,[[-13,-4],[-23,-3],[-29,-7+sweep]],body,5);
        shape(ctx,[[-24,-6+sweep],[-37,-12+sweep],[-31,-4+sweep],[-39,1+sweep],[-25,-2+sweep]],body);
      } else {
        shape(ctx,[[-15,-5],[-26,-12+sweep],[-22,-5],[-27,2+sweep]],body);
      }
      shape(ctx,[[-5,-10],[shark || m.fin==='W32' ? 0 : -4,shark || m.fin==='W32' ? -20 : -13],[8,-8]],body);
      if (m.fin==='W32') ellipse(ctx,10,-7,4,2,belly,-.27);
      ellipse(ctx,m.large ? 16 : 10,-7,1.8,1.45,'#163436');
    }
  } else if (m.shell) {
    for(let i=0;i<4;i++) {
      stroke(ctx,[[-11+i*7,2],[-17+i*9,6+Math.sin(phase+i)*stride*.24]],m.belly,2);
    }
    ellipse(ctx,0,-3,13,8,m.body);
    ellipse(ctx,2,-5,9,4,m.belly);
    ellipse(ctx,12,-2,4,3,m.body);
  } else if (m.bird) {
    const flap=fall ? 2 : stride ? Math.sin(phase)*21 : 5;
    shape(ctx,[[-26,6],[-13,-3],[-29,1]],detail);
    ellipse(ctx,-3,-1,18,7,m.body);
    shape(ctx,[[-8,1],[-14,-flap-8],[-30,-flap*.55-2],[-8,m.wing==='bat' ? -4 : 3],[0,3]],detail);
    shape(ctx,[[-7,3],[-14,flap+8],[-29,flap*.55+1],[1,5]],m.body);
    ellipse(ctx,14,-3,7,6,m.body);
    shape(ctx,[[19,-4],[27,-1],[19,1]],'#e1b264');
    ellipse(ctx,17,-5,1.8,1.5,'#1d2620');
  } else if (m.insect) {
    if (m.insect==='worm') {
      const wave=fall ? 0 : Math.sin(phase);
      stroke(ctx,[[-18,3],[-10,-3*wave],[0,3*wave],[10,2],[17,-2]],m.body,7);
      ellipse(ctx,5,2,4,3,detail);
    } else {
      if (m.insect==='bee' && stride) {
        ellipse(ctx,-4,-7,11,3+Math.abs(Math.sin(phase*4))*5,'#e1ebe0a6',-.4);
        ellipse(ctx,3,-6,9,3,'#d1e4e0a6',-.9);
      }
      for (let i=0;i<3;i++) {
        stroke(ctx,[[i*7-7,1],[i*9-12,7+Math.sin(phase+i)*stride*.25]],detail,1.6);
      }
      ellipse(ctx,-4,0,13,m.insect==='hopper' ? 4 : 7,m.body);
      ellipse(ctx,10,-1,5,4,detail);
      for(const offset of [-9,-2,4]) ellipse(ctx,offset,-2,1.5,2.4,detail);
      stroke(ctx,[[11,-4],[18,-8],[23,-9]],detail,1);
    }
  } else {
    const leg=m.legs*(1-fall*.72);
    const headDip=motion==='graze' || motion==='feed' ? 7+Math.sin(phase)*2 : 0;
    const shoulders=motion==='pounce' ? -9 : -12;
    const hip=-10;
    for(let i=0;i<4;i++) {
      const x=i<2 ? -12 : 12;
      const swing=Math.sin(phase+i*2.25)*(fall ? 2 : stride);
      const tuck=motion==='pounce' ? (i<2 ? -11 : 8) : 0;
      stroke(ctx,[[x,hip],[x+swing*.45+tuck*.6,leg*.43-8],[x+swing+tuck,leg-8-Math.max(0,swing*.48)]],
        i%2 ? m.belly : m.body,i<2 ? 4.5 : 3.6);
    }
    if(actor.index===0) ellipse(ctx,-21,-10,5,5,detail);
    else stroke(ctx,[[-17,-10],[-23,-8],[-19-m.tail,Math.sin(phase*.6)*3-5]],m.body,actor.index===5 ? 7 : 3.5);
    ellipse(ctx,-2,-12,20,actor.index===0 ? 10 : 8.5,m.body,-.09);
    ellipse(ctx,1,-8,14,3.8,detail);
    const neck=actor.index===2 ? -21 : shoulders-3;
    stroke(ctx,[[11,-12],[18,neck+headDip]],m.body,actor.index===2 ? 12 : 9);
    ellipse(ctx,20,neck+headDip,9,6,m.body,-.17);
    ellipse(ctx,26,neck+headDip+1,4.5,2.6,detail);
    shape(ctx,[[13,neck+headDip],[14,neck+headDip-m.ear],[19,neck+headDip-2]],m.body);
    shape(ctx,[[18,neck+headDip-2],[22,neck+headDip-m.ear],[23,neck+headDip-1]],detail);
    if (m.antler) {
      stroke(ctx,[[15,neck+headDip],[10,neck+headDip-10],[12,neck+headDip-17]],'#d9c5a1',1.6);
      stroke(ctx,[[10,neck+headDip-10],[5,neck+headDip-15]],'#d9c5a1',1.5);
    }
    if (fall<.8) ellipse(ctx,22,neck+headDip-2,1.45,1.35,'#1d261f');
    else stroke(ctx,[[20,neck+headDip-2],[24,neck+headDip-2]],'#392f28',1);
  }
  ctx.restore();
}

export function createScene(canvas,onStage,onSelect) {
  const camera={x:anchors[0][0],y:anchors[0][1],zoom:.56};
  const actors=[];
  const remains=[];
  let zone=0, layer='surface', hunt=null, time=0, follow=true, routes=false, drag, lastCount=0;
  const ctx=canvas.getContext('2d');
  const background=document.createElement('canvas');
  const ground=background.getContext('2d');
  let backgroundKey='', resolution='overview';
  function opticalLimit() {
    const fit=Math.min(canvas.clientWidth/960,canvas.clientHeight/540);
    return Math.max(.75,Math.min(2.35,1.30/Math.max(.25,fit)));
  }
  function select(r) {
    zone=r;
    layer=defaultLayer(r);
    [camera.x,camera.y]=r===5 ? [3600,2460] : layer==='water' && r===7 ? [2960,2550] : anchors[r];
    camera.zoom=r===5 ? .58 : .62;
  }
  function setLayer(next) {
    if(next===layer) return;
    layer=next;
    if(layer==='cave') {
      zone=5;
      [camera.x,camera.y]=[3600,2460];
      camera.zoom=.58;
    } else if(layer==='water') {
      zone=waterOnly.has(zone) || zone>=10 ? zone : 7;
      [camera.x,camera.y]=zone>=10 ? ponds[zone] : zone===7 ? [2960,2550] : anchors[zone];
      camera.zoom=.62;
    } else if(zone===5) {
      zone=0;
      [camera.x,camera.y]=anchors[zone];
      camera.zoom=.62;
    }
    onSelect(zone,layer);
  }
  function move(actor,x,y,speed,dt) {
    const dx=x-actor.x,dy=y-actor.y;
    const distance=Math.hypot(dx,dy);
    const amount=Math.min(1,speed*dt/Math.max(.01,distance));
    if(Math.abs(dx)>1) actor.side=dx>0 ? 1 : -1;
    actor.x+=dx*amount;
    actor.y+=dy*amount;
    return distance;
  }
  const createActor=(index,x,y)=>({index,x,y,phase:random()*6,side:1,state:'walk',turn:0});
  function aquatic(animal,r) {
    return models[animal.index]?.swimmer ||
      animal.pool==='aquatic' && (waterOnly.has(r) || [3,5,6].includes(r) || models[animal.index]?.shell);
  }
  function position(r,index,near=false) {
    const [cx,cy]=anchors[r], [width,height]=scopes[r];
    const animal={...species[index],index};
    if(aquatic(animal,r)) {
      const [px,py]=ponds[r], [rx,ry]=waterRadius[r], theta=random()*Math.PI*2;
      const radius=Math.sqrt(random())*(near ? .2 : .76);
      return [px+Math.cos(theta)*rx*radius, py+Math.sin(theta)*ry*radius];
    }
    const x=near ? clamp(camera.x,cx-width*.45,cx+width*.45) : cx;
    const y=near ? clamp(camera.y,cy-height*.45,cy+height*.45) : cy;
    const widthFactor=near ? .18 : 1;
    let px=x+(random()-.5)*width*widthFactor, py=y+(random()-.5)*height*widthFactor;
    for(let i=0;i<6 && wet(r,px,py) && !waterOnly.has(r);i++) {
      px=x+(random()-.5)*width*widthFactor;
      py=y+(random()-.5)*height*widthFactor;
    }
    return [px,py];
  }
  function populate() {
    actors.length=0;
    anchors.forEach((_,r)=>{
      const native=species.map((a,i)=>a.homes.includes(r) ? i : -1).filter(i=>i>=0);
      for(let i=0;i<Math.min(67,Math.max(34,native.length));i++) {
        const index=native[i%native.length];
        const [px,py]=position(r,index);
        const actor=createActor(index,px,py);
        Object.assign(actor,{r,homeX:px,homeY:py,targetX:px,targetY:py});
        actors.push(actor);
      }
    });
  }
  let lastRelease;
  function release(r,index,focus=true) {
    const [px,py]=position(r,index,focus);
    let actor=actors.find(a=>a.r===r && a.index===index);
    if(!actor) {
      actor=createActor(index,px,py);
      actor.r=r;
      if(actors.length>=990) actors.splice(0,1);
      actors.push(actor);
    }
    if(focus||actor.homeX===undefined) Object.assign(actor,{x:px,y:py,homeX:px,homeY:py,targetX:px,targetY:py});
    if(focus) {
      lastRelease={actor,until:time+12};
      camera.x=px;
      camera.y=py;
      camera.zoom=Math.min(opticalLimit(),Math.max(camera.zoom,.76));
    }
  }
  function locate(r,index) {
    const existing=actors.find(a=>a.r===r && a.index===index);
    if(!existing) release(r,index,false);
    const actor=existing || actors.find(a=>a.r===r && a.index===index);
    const model=models[index];
    const view=r===5 ? 'cave' : (waterOnly.has(r) || r>=10) && aquatic({...species[index],index},r) ? 'water' :
      model.bird && !standingBirds.has(species[index].id) ? 'sky' : 'surface';
    if(layer!==view) setLayer(view);
    if(actor) {
      camera.x=actor.x;
      camera.y=actor.y-(actor.altitude||0)*.45;
      camera.zoom=Math.min(opticalLimit(),Math.max(camera.zoom,.92));
    }
  }
  populate();
  const mapLayer=()=>layer==='sky'||(layer==='water' && zone>=10) ? 'surface' : layer;
  function zoom(factor) { camera.zoom=clamp(camera.zoom*factor,.05,opticalLimit()); }
  canvas.addEventListener('wheel',event=>{
    event.preventDefault();
    const rect=canvas.getBoundingClientRect();
    const fit=Math.min(rect.width/960,rect.height/540);
    if(fit<=0) return;
    const before=camera.zoom;
    zoom(event.deltaY<0 ? 1.15 : 1/1.15);
    const shift=(1/before-1/camera.zoom)/fit;
    camera.x=clamp(camera.x+(event.clientX-rect.left-rect.width/2)*shift,0,terrain.widthFor(mapLayer()));
    camera.y=clamp(camera.y+(event.clientY-rect.top-rect.height/2)*shift,0,worldHeight);
  },{passive:false});
  canvas.addEventListener('pointerdown',event=>{
    drag={x:event.clientX,y:event.clientY,shift:0};
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove',event=>{
    if(!drag) return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    drag.shift+=Math.abs(dx)+Math.abs(dy);
    const scale=Math.min(canvas.clientWidth/960,canvas.clientHeight/540)*camera.zoom;
    camera.x=clamp(camera.x-dx/Math.max(scale,.06),0,terrain.widthFor(mapLayer()));
    camera.y=clamp(camera.y-dy/Math.max(scale,.1),0,worldHeight);
    drag.x=event.clientX;drag.y=event.clientY;
  });
  function endDrag() {
    if(drag?.shift>6) {
      if(layer==='surface' || layer==='sky') {
        let r=zone, best=Infinity;
        for(const [i,[x,y]] of anchors.entries()) {
          if(i===5) continue;
          const score=Math.hypot((camera.x-x)/1.25,camera.y-y);
          if(score<best) { r=i; best=score; }
        }
        if(r!==zone) { zone=r;onSelect(r,layer); }
      }
    }
    drag=null;
  }
  canvas.addEventListener('pointerup',endDrag);
  canvas.addEventListener('pointercancel',endDrag);
  canvas.addEventListener('keydown',event=>{
    const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    if(!direction) return;
    event.preventDefault();
    camera.x=clamp(camera.x+direction[0]*115/camera.zoom,0,terrain.widthFor(mapLayer()));
    camera.y=clamp(camera.y+direction[1]*115/camera.zoom,0,worldHeight);
    drag={shift:10};endDrag();
  });

  function canShow(event) {
    const prey=species[event.prey];
    const swims=aquatic({...prey,index:event.prey},event.r);
    if(layer==='sky') return flies(event.hunter) || flies(event.prey);
    if(layer==='water') return swims;
    if(layer==='surface') return !swims;
    return true;
  }
  function begin(event) {
    if(hunt || event.r!==zone || !models[event.hunter] || !models[event.prey]) return false;
    if(!canShow(event)) return false;
    const [x,y]=anchors[zone];
    let px=clamp(camera.x-60,x-480,x+430);
    let py=clamp(camera.y+24,y-300,y+300);
    const swims=aquatic({...species[event.prey],index:event.prey},zone);
    if(swims) {
      [px,py]=ponds[zone];
      px-=waterRadius[zone][0]*.28;
    }
    const dir=swims ? 1 : px>x ? -1 : 1;
    const travel=swims ? Math.min(1,waterRadius[zone][0]/470) : 1;
    const hunter=createActor(event.hunter,px-dir*132*travel,py+16*travel);
    hunter.r=zone;
    const prey=createActor(event.prey,px,py);
    prey.r=zone;
    prey.side=dir;
    hunter.altitude=models[event.hunter].bird ? 125 : 0;
    prey.altitude=models[event.prey].bird ? 95 : 0;
    hunter.side=dir;
    hunt={event,hunter,prey,dir,stage:'stalk',age:0,px,py,travel};
    announce('靠近獵物');
    return true;
  }
  function announce(text) { onStage(hunt.event,text); }
  function transition(stage,label) {
    hunt.stage=stage;
    hunt.age=0;
    announce(label);
  }
  function tickHunt(dt) {
    if(!hunt) return;
    const {hunter,prey,dir,stage,event,px,py,travel}=hunt;
    hunt.age+=dt;
    const age=hunt.age;
    const diving=stage==='attack'||stage==='fall'||stage==='feed';
    const settle=(actor,height)=>{
      const next=models[actor.index].bird && !diving ? height : 0;
      actor.altitude+=(next-actor.altitude)*Math.min(1,dt*(diving ? 10 : 3));
    };
    settle(hunter,145);
    settle(prey,95);
    if(stage==='stalk') {
      hunter.state='stalk';
      prey.state=age<.65 ? 'graze' : 'wait';
      move(hunter,prey.x-dir*85*travel,prey.y+10*travel,57*travel,dt);
      if(age>=1.2) transition('chase','獵物逃跑 · 追捕中');
    } else if(stage==='chase'){
      prey.state=hunter.state='run';
      move(prey,px+dir*430*travel,py+Math.sin(age*2.8)*39*travel,104*travel,dt);
      const distance=move(hunter,prey.x-dir*15*travel,prey.y+8*travel,(event.dead ? 137 : 102)*travel,dt);
      if((event.dead && age>1.35 && distance<32*travel) || age>=3) {
        hunt.fromX=hunter.x;
        hunt.fromY=hunter.y;
        hunt.toX=prey.x+dir*(event.dead ? 2 : -42)*travel;
        hunt.toY=prey.y+8;
        transition('attack','撲擊');
      }
    } else if(stage==='attack') {
      const t=clamp(age/.43,0,1);
      hunter.state='pounce';
      hunter.progress=t;
      hunter.x=hunt.fromX+(hunt.toX-hunt.fromX)*t;
      hunter.y=hunt.fromY+(hunt.toY-hunt.fromY)*t;
      if(!event.dead) move(prey,px+dir*550*travel,py-115*travel,115*travel,dt);
      if(t>=1) transition(event.dead ? 'fall' : 'escape',event.dead ? '獵物倒地' : '獵物逃脫');
    } else if(stage==='fall') {
      prey.state='fall';
      prey.progress=clamp(age/.45,0,1);
      hunter.state='wait';
      if(age>=.45) {
        prey.state='dead';
        hunter.state='feed';
        hunter.x=prey.x-dir*32;
        hunter.y=prey.y+10;
        transition('feed','獵物死亡 · 進食');
      }
    } else if(stage==='feed') {
      prey.state='dead';
      hunter.state='feed';
      if(age>=3.4) {
        remains.push({actor:prey,expires:time+14});
        if(remains.length>16) remains.shift();
        hunt=null;
      }
    } else {
      prey.state='run';
      hunter.state='wait';
      move(prey,px+dir*560*travel,py-120*travel,100*travel,dt);
      if(age>=1.6) hunt=null;
    }
    if(hunt && follow && !drag && hunt.event.r===zone && (!lastRelease||lastRelease.until<=time)) {
      const t=Math.min(1,dt*3.2);
      camera.x+=((hunter.x+prey.x)/2-camera.x)*t;
      camera.y+=((hunter.y+prey.y)/2-camera.y)*t;
      if(hunter.index===5 && prey.index===0 && camera.zoom>=nearZoom) {
        camera.zoom+=Math.max(0,Math.min(.82,opticalLimit())-camera.zoom)*t;
      }
    }
  }
  function tick(dt,world) {
    if(dt<=0) return;
    time+=dt;
    while(remains.length && remains[0].expires<=time) remains.shift();
    tickHunt(dt);
    if(camera.zoom<=.26 && layer==='surface') return;
    for(const a of actors) {
      if(Math.abs(a.x-camera.x)>1050/camera.zoom || Math.abs(a.y-camera.y)>720/camera.zoom) continue;
      if(world.zones[a.r].counts[a.index]<.5) continue;
      const model=models[a.index];
      const flight=flies(a.index);
      const targetHeight=flight ? 100+Math.sin(time*.7+a.phase)*30 : 0;
      a.altitude=(a.altitude||0)+(targetHeight-(a.altitude||0))*Math.min(1,dt*3);
      if(time>=a.turn) {
        a.turn=time+1.8+random()*2;
        a.state=!flight && random()<.45 ? 'graze' : 'walk';
        a.targetX=a.homeX+(random()-.5)*(flight ? 500 : 180);
        a.targetY=a.homeY+(random()-.5)*(flight ? 340 : 130);
        const swims=aquatic({...species[a.index],index:a.index},a.r);
        if(!flight && !waterOnly.has(a.r) && swims!==wet(a.r,a.targetX,a.targetY)) {
          a.targetX=a.homeX;
          a.targetY=a.homeY;
        }
      }
      if(a.state==='walk' && move(a,a.targetX,a.targetY,flight ? 108 : model.swimmer ? 68 : model.insect ? 16 : 33,dt)<2) a.state='graze';
    }
  }
  function draw(world,ratio,budget) {
    if(camera.zoom>=nearZoom) ratio=Math.max(1,ratio);
    const w=Math.max(1,Math.round(canvas.clientWidth*ratio));
    const h=Math.max(1,Math.round(canvas.clientHeight*ratio));
    if(canvas.width!==w || canvas.height!==h){canvas.width=w;canvas.height=h;}
    const scale=Math.min(w/960,h/540)*camera.zoom;
    const vw=w/scale,vh=h/scale;
    ctx.setTransform(1,0,0,1,0,0);
    const width=terrain.widthFor(mapLayer());
    const sx=clamp(camera.x-vw/2,0,width), sy=clamp(camera.y-vh/2,0,worldHeight);
    const sw=clamp(camera.x+vw/2,0,width)-sx, sh=clamp(camera.y+vh/2,0,worldHeight)-sy;
    const terrainLayer=mapLayer();
    const key=[w,h,camera.x,camera.y,camera.zoom,terrainLayer,terrain.revision()].join(':');
    if(key!==backgroundKey) {
      if(background.width!==w || background.height!==h) { background.width=w; background.height=h; }
      ground.setTransform(1,0,0,1,0,0);
      ground.fillStyle='#142b26';
      ground.fillRect(0,0,w,h);
      ground.imageSmoothingQuality='medium';
      ground.setTransform(scale,0,0,scale,w/2-camera.x*scale,h/2-camera.y*scale);
      resolution=terrain.draw(ground,terrainLayer,scale,[sx,sy,sx+sw,sy+sh]);
      backgroundKey=key;
    }
    ctx.drawImage(background,0,0);
    ctx.setTransform(scale,0,0,scale,w/2-camera.x*scale,h/2-camera.y*scale);
    canvas.dataset.detail=resolution;
    canvas.dataset.zoom=camera.zoom.toFixed(2);
    if(routes && layer==='surface') drawMigration(ctx,world,scale,time);
    if(layer==='sky') {
      ctx.fillStyle='#aacee52b';
      ctx.fillRect(sx,sy,sw,sh);
    }
    if(camera.zoom<=.26 && layer==='surface') {
      ctx.font='600 110px system-ui';
      ctx.textAlign='center';
      ctx.lineWidth=14;
      ctx.strokeStyle='#12242fc0';
      ctx.fillStyle='#f0f2e1';
      for(const [r,[x,y]] of anchors.entries()) {
        if(r===5) continue;
        ctx.strokeText(habitats[r].name,x,y);
        ctx.fillText(habitats[r].name,x,y);
      }
    }
    const inView=a=>Math.abs(a.x-camera.x)<vw/2+90 &&
      Math.abs(a.y-(a.altitude||0)-camera.y)<vh/2+110;
    const belongs=a=>layer==='sky' ? flies(a.index) :
      layer==='cave' ? a.r===5 :
      layer==='water' ? zone>=10 ? a.r===zone && aquatic({...species[a.index],index:a.index},a.r) :
      waterOnly.has(a.r) && aquatic({...species[a.index],index:a.index},a.r) :
      a.r!==5 && !aquatic({...species[a.index],index:a.index},a.r);
    const visible=camera.zoom<=.26 && layer==='surface' ? [] :
      actors.filter(a=>world.zones[a.r].counts[a.index]>=.5 && belongs(a) && inView(a) &&
        (!hunt || a.r!==zone || ![hunt.hunter,hunt.prey].some(participant=>
          participant.index===a.index && Math.hypot(participant.x-a.x,participant.y-a.y)<145)));
    const representatives=camera.zoom>=nearZoom ? visible.filter(a=>photos.has(species[a.index].id)) : [];
    const inDetail=new Set(representatives);
    const additional=visible.filter(a=>!inDetail.has(a));
    const render=[...representatives,...additional].slice(0,Math.min(layer==='sky' ? 38 : 48,budget));
    const previewRelease=lastRelease && lastRelease.until>time && lastRelease.actor.r===zone;
    if(previewRelease && !render.includes(lastRelease.actor)) render.push(lastRelease.actor);
    for (const {actor} of remains) {
      if(inView(actor) && actor.r===zone && belongs(actor)) render.push(actor);
    }
    if(hunt && hunt.event.r===zone && canShow(hunt.event)) render.push(hunt.hunter,hunt.prey);
    render.sort((a,b)=>(a.altitude>50)-(b.altitude>50)||a.y-b.y);
    render.forEach(a=>renderAnimal(ctx,a,time,camera.zoom));
    if(previewRelease && camera.zoom>.25) {
      const a=lastRelease.actor;
      const y=a.y-(a.altitude||0);
      ctx.strokeStyle='#e3f1ab';
      ctx.lineWidth=3/scale;
      ctx.beginPath();
      ctx.arc(a.x,y,42+Math.sin(time*3)*4,0,Math.PI*2);
      ctx.stroke();
      ctx.font='600 '+Math.round(13/scale)+'px system-ui';
      ctx.textAlign='center';
      ctx.fillStyle='#eef4d5';
      ctx.fillText('新投放 · '+species[a.index].name,a.x,y-53);
    }
    canvas.dataset.layer=layer;
    canvas.dataset.airborne=String(render.filter(a=>a.altitude>35).length);
    lastCount=render.length;
  }
  return {select,setLayer,layer:()=>layer,zoom,begin,canShow,tick,draw,release,locate,follow:on=>follow=on,
    routes:on=>routes=on,visible:()=>lastCount,
    busy:()=>hunt!==null,reset:()=>{hunt=null;remains.length=0;lastRelease=null;time=0;populate();},overview:()=>{
      layer='surface';
      if(zone===5) zone=0;
      camera.x=worldWidth/2;camera.y=worldHeight/2;
      camera.zoom=Math.max(.05,Math.min(canvas.clientWidth/worldWidth,canvas.clientHeight/worldHeight)/Math.min(canvas.clientWidth/960,canvas.clientHeight/540));
      onSelect(zone,layer);
    }};
}
