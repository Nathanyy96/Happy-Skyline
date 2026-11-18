import {BUILDINGS,MAP_SIZE,TROOPS,HEROES,SIEGES,PETS} from './data.mjs';
import {fits} from './engine.mjs';
import {paintUnit,paintDefense,paintVillageBuilding,paintSpellEffect,paintGrass} from './art.mjs';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export function createRenderer(canvas,onTap,onBuildingDrop){
 const ctx=canvas.getContext('2d',{alpha:false});let width=800,height=550,dpr=1,frame=0,scene={state:null,mode:'home',selected:null,placing:null,selectedTroop:null};let camera={zoom:1,x:0,y:0};
 let pointers=new Map(),dragged=false,buildingDrag=null,animation;
 const tile=()=>({w:37*camera.zoom,h:20*camera.zoom});
 const minZoom=()=>.12;
 const fitZoom=()=>clamp(Math.min(width/(MAP_SIZE*37*1.08),height/(MAP_SIZE*20*.6)),.18,1.05);
 const proj=(x,y)=>{const {w,h}=tile();return {x:width/2+(x-y)*w/2+camera.x,y:height/2+(x+y-MAP_SIZE)*h/2+camera.y};};
 const inv=(x,y)=>{const {w,h}=tile(),a=(x-width/2-camera.x)/(w/2),b=(y-height/2-camera.y)/(h/2)+MAP_SIZE;return {x:(a+b)/2,y:(b-a)/2};};
 function resize(){const r=canvas.getBoundingClientRect();if(!r.width||!r.height)return;const oldW=width;width=r.width;height=r.height;dpr=clamp(window.devicePixelRatio||1,1,2);canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);if(oldW===800){camera.zoom=fitZoom();}}
 const polygon=(points,fill,stroke=null,lineWidth=1)=>{ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.lineWidth=lineWidth;ctx.strokeStyle=stroke;ctx.stroke();}};
 function diamond(x,y,z=0,color='#4d7b63',stroke=null){const c=proj(x+.5,y+.5),{w,h}=tile();polygon([{x:c.x,y:c.y-h/2-z},{x:c.x+w/2,y:c.y-z},{x:c.x,y:c.y+h/2-z},{x:c.x-w/2,y:c.y-z}],color,stroke);}
 function building(b){
  const d=BUILDINGS[b.type];if(!d)return;
  const height=(b.type==='wall'?13:b.type==='hearth'?47:b.type==='traps'?2:30)*camera.zoom;
  const hpRatio=b.hp===undefined?1:Math.max(0,b.hp)/(d.hp*(1+.33*(b.level-1)));
  const p=proj(b.x+d.size/2,b.y+d.size/2);
  ctx.save();
  if(scene.selected===b.id){ctx.shadowColor='#f8e6ad';ctx.shadowBlur=16;}
  if(d.defense&&b.type!=='traps')paintDefense(ctx,b.type,p.x,p.y,camera.zoom,frame,b.level);
  else paintVillageBuilding(ctx,b.type,p.x,p.y,camera.zoom,b.level,frame);
  ctx.restore();
  if(b.hp!==undefined&&b.hp>0&&hpRatio<1){const p=proj(b.x+d.size/2,b.y+d.size/2);ctx.fillStyle='#4f2726';ctx.fillRect(p.x-18,p.y-height-20,36,4);ctx.fillStyle='#93e2ac';ctx.fillRect(p.x-18,p.y-height-20,36*hpRatio,4);}
  if(b.finish&&scene.mode==='home'){const p=proj(b.x+d.size/2,b.y+d.size/2);ctx.fillStyle='#f9d49b';ctx.font='bold 16px system-ui';ctx.textAlign='center';ctx.fillText('⚒',p.x,p.y-height-18*camera.zoom);}
 }
 function joinWalls(buildings){
  const walls=new Set(buildings.filter(b=>b.type==='wall').map(b=>b.y*MAP_SIZE+b.x));
  ctx.lineCap='butt';
  for(const key of walls){
   const x=key%MAP_SIZE,y=Math.floor(key/MAP_SIZE);
   const a=proj(x+.5,y+.5);
   for(const [dx,dy] of [[1,0],[0,1]]){
    if(x+dx>=MAP_SIZE||!walls.has((y+dy)*MAP_SIZE+x+dx))continue;
    const b=proj(x+dx+.5,y+dy+.5);
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
    ctx.lineWidth=11*camera.zoom;ctx.strokeStyle='#425660';ctx.stroke();
    ctx.beginPath();ctx.moveTo(a.x,a.y-6*camera.zoom);ctx.lineTo(b.x,b.y-6*camera.zoom);
    ctx.lineWidth=7*camera.zoom;ctx.strokeStyle='#899895';ctx.stroke();
   }
  }
 }
 function ground(){
  const g=ctx.createLinearGradient(0,0,0,height);g.addColorStop(0,'#324f59');g.addColorStop(.47,'#315a56');g.addColorStop(1,'#1b343f');ctx.fillStyle=g;ctx.fillRect(0,0,width,height);
  const corners=[proj(0,0),proj(MAP_SIZE,0),proj(MAP_SIZE,MAP_SIZE),proj(0,MAP_SIZE)];
  ctx.save();ctx.shadowColor='#0b2225';ctx.shadowBlur=35;ctx.shadowOffsetY=20;polygon(corners,'#31594c','#9fc092',1.8);ctx.restore();
  paintGrass(ctx,corners[0],camera.zoom,MAP_SIZE);
  if(scene.placing||scene.moving||buildingDrag?.started){
   for(let y=0;y<MAP_SIZE;y++)for(let x=0;x<MAP_SIZE;x++){
    const mid=proj(x+.5,y+.5);if(mid.x<-35||mid.x>width+35||mid.y<-35||mid.y>height+35)continue;
    diamond(x,y,0,'#17332a18','#a6b69155');
   }
  }
 }
 function selection(){
  const moving=scene.state?.buildings.find(b=>b.id===scene.moving);
  const preview=buildingDrag?.started?buildingDrag:null;
  const type=preview?.building.type||moving?.type||scene.placing;
  const p=preview?.position||scene.hover;
  if(type&&p){
   const x=Math.floor(p.x),y=Math.floor(p.y),size=BUILDINGS[type].size;
   const valid=fits(scene.state,type,x,y,preview?.building.id??moving?.id);
   polygon([proj(x,y),proj(x+size,y),proj(x+size,y+size),proj(x,y+size)],
    valid?'#bbf0ba66':'#ee938a55',valid?'#d6ffbc':'#ffc2b2',2);
  }
  const hover=scene.hover;if(hover){const x=Math.floor(hover.x),y=Math.floor(hover.y);if(x>=0&&y>=0&&x<MAP_SIZE&&y<MAP_SIZE&&!type){
   const p=[proj(x,y),proj(x+1,y),proj(x+1,y+1),proj(x,y+1)];polygon(p,'#c4e8bc17','#d8f1c34b',1);}}
 }
 function drawUnits(){
  const b=scene.state?.battle;if(!b)return;
  for(const u of b.units){if(u.hp<=0)continue;
   const d=TROOPS[u.type]||HEROES[u.type]||SIEGES[u.type]||(u.pet&&PETS[u.pet])||{color:'#f7ce9d',emoji:'✦',flying:false},p=proj(u.x,u.y),rad=(d.flying?8:6)*camera.zoom;
   if(p.x<-40||p.x>width+40||p.y<-50||p.y>height+50)continue;
   paintUnit(ctx,u.type,p.x,p.y,Math.max(.4,camera.zoom),frame*.085+u.id,u.mode==='attack',u.flying);
   const r=u.hp/u.maxHp;
   ctx.fillStyle='#293d42';ctx.fillRect(p.x-12*camera.zoom,p.y-29*camera.zoom,24*camera.zoom,3);
   ctx.fillStyle=r>.35?'#a8e9ab':'#f5a07f';ctx.fillRect(p.x-12*camera.zoom,p.y-29*camera.zoom,24*camera.zoom*r,3);
  }
  for(const shell of b.mortarShells||[]){
   const t=clamp((b.time-shell.launched)/(shell.impact-shell.launched),0,1);
   const p=proj(shell.origin.x+(shell.target.x-shell.origin.x)*t,shell.origin.y+(shell.target.y-shell.origin.y)*t);
   ctx.beginPath();ctx.fillStyle='#ffdc9d';ctx.arc(p.x,p.y-(32+240*t*(1-t))*camera.zoom,Math.max(2,5*camera.zoom),0,Math.PI*2);ctx.fill();
  }
  const flash=b.mortarFlash;
  if(flash&&flash.until>b.time){
   const p=proj(flash.x,flash.y),fade=(flash.until-b.time)/.35;
   ctx.save();ctx.globalAlpha=fade;ctx.fillStyle='#ffb678';
   ctx.beginPath();ctx.ellipse(p.x,p.y,flash.radius*21*camera.zoom,flash.radius*11*camera.zoom,0,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  for(const shot of b.shots||[]){const a=proj(shot.a.x,shot.a.y),end=proj(shot.b.x,shot.b.y);ctx.strokeStyle=shot.color;ctx.lineWidth=2.5*camera.zoom;ctx.shadowColor=shot.color;ctx.shadowBlur=10;ctx.beginPath();ctx.moveTo(a.x,a.y-20*camera.zoom);ctx.lineTo(end.x,end.y-12*camera.zoom);ctx.stroke();ctx.shadowBlur=0;}
 }
 function paint(){
  if(!width||!height)return;frame++;ground();
  const s=scene.state;if(s){
   const buildings=scene.mode==='raid'?(s.battle?.enemy||[]):s.buildings;
   const visible=buildings.filter(b=>(b.hp===undefined||b.hp>0)&&(scene.mode!=='raid'||b.type!=='traps'));
   joinWalls(visible);
   visible.sort((a,b)=>a.x+a.y+BUILDINGS[a.type].size-(b.x+b.y+BUILDINGS[b.type].size)).forEach(building);
   if(scene.mode==='raid'){
    const battle=s.battle;
    if(battle)for(const effect of battle.spellEffects||[])paintSpellEffect(ctx,effect,proj,camera.zoom,battle.time);
    drawUnits();
   }
  }
  selection();animation=requestAnimationFrame(paint);
 }
 function local(e){const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
 function hover(e){const p=local(e);scene.hover=inv(p.x,p.y);}
 function dragPosition(point,drag){
  const tile=inv(point.x,point.y);
  return {x:Math.round(tile.x-drag.offsetX),y:Math.round(tile.y-drag.offsetY)};
 }
 canvas.addEventListener('pointerdown',e=>{
  const p=local(e);
  canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,p);
  if(pointers.size!==1){dragged=true;buildingDrag=null;return;}
  dragged=false;
  if(scene.mode!=='home'||scene.placing||scene.moving)return;
  const b=scene.state?.buildings.find(item=>item.id===scene.selected);
  if(!b)return;
  const {x,y}=inv(p.x,p.y),size=BUILDINGS[b.type].size;
  if(x>=b.x&&y>=b.y&&x<b.x+size&&y<b.y+size){
   buildingDrag={building:b,start:p,offsetX:x-b.x,offsetY:y-b.y,started:false};
  }
 });
 canvas.addEventListener('pointermove',e=>{
  const old=pointers.get(e.pointerId),p=local(e);
  if(old){
   if(buildingDrag){
    buildingDrag.started ||= Math.hypot(p.x-buildingDrag.start.x,p.y-buildingDrag.start.y)>5;
    if(buildingDrag.started)buildingDrag.position=dragPosition(p,buildingDrag);
   }else if(pointers.size===1){
    const dx=p.x-old.x,dy=p.y-old.y;
    camera.x+=dx;camera.y+=dy;if(Math.hypot(dx,dy)>1.5)dragged=true;
   }else{
    const [a,b]=pointers.values(),oldD=Math.hypot(a.x-b.x,a.y-b.y);
    pointers.set(e.pointerId,p);
    const [c,d]=pointers.values(),newD=Math.hypot(c.x-d.x,c.y-d.y);
    if(oldD>10)camera.zoom=clamp(camera.zoom*(newD/oldD),minZoom(),2.4);
    return;
   }
   pointers.set(e.pointerId,p);
  }
  hover(e);
 });
 canvas.addEventListener('pointerup',e=>{
  const p=local(e),drag=buildingDrag;
  buildingDrag=null;
  if(drag?.started){
   const pos=dragPosition(p,drag);
   if(pos.x!==drag.building.x||pos.y!==drag.building.y)onBuildingDrop(drag.building.id,pos);
  }else if(!dragged&&pointers.size===1){
   const t=inv(p.x,p.y);
   if(t.x>=0&&t.y>=0&&t.x<MAP_SIZE&&t.y<MAP_SIZE)onTap({x:Math.floor(t.x),y:Math.floor(t.y)},e);
  }
  pointers.delete(e.pointerId);
 });
 canvas.addEventListener('pointercancel',e=>{pointers.delete(e.pointerId);buildingDrag=null;});
 canvas.addEventListener('wheel',e=>{e.preventDefault();camera.zoom=clamp(camera.zoom*(e.deltaY>0?.9:1.1),minZoom(),2.4);},{passive:false});
 const observer=new ResizeObserver(resize);observer.observe(canvas);resize();paint();
 let cameraInitialized=false;
 const homeZoom=tier=>{
  const factor=tier>=15?1:tier>=10?1.3:tier>=6?1.7:2.2;
  return clamp(fitZoom()*factor,minZoom(),2.4);
 };
 return {setScene(next){
   const previousMode=scene.mode;
   scene={...scene,...next};
   if(scene.state&&(!cameraInitialized||previousMode!==scene.mode)){
    camera.zoom=scene.mode==='raid'?fitZoom():homeZoom(scene.state.core);
    camera.x=0;camera.y=0;cameraInitialized=true;
   }
  },setZoom(factor){camera.zoom=clamp(camera.zoom*factor,minZoom(),2.4);},
  reset(){camera.x=0;camera.y=0;camera.zoom=fitZoom();},
  worldToScreen:proj,dispose(){cancelAnimationFrame(animation);observer.disconnect();}};

}
