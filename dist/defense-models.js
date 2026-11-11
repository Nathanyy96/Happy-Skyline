import * as THREE from 'three';
// Original game assets: beveled armor hulls, track links, gun mounts and rotors.
// GPU resources are shared: identical part shapes reuse one geometry/material across
// every unit, so a 200-vehicle battle uploads each part shape only once.
const matCache=new Map(),geoCache=new Map();
const mat=c=>{let m=matCache.get(c);if(!m){m=new THREE.MeshStandardMaterial({color:c,roughness:.7,metalness:.22});m.userData.shared=true;matCache.set(c,m);}return m;};
const geo=(key,make)=>{let g=geoCache.get(key);if(!g){g=make();g.userData.shared=true;geoCache.set(key,g);}return g;};
const boxGeo=(w,h,d)=>geo('b'+w+','+h+','+d,()=>new THREE.BoxGeometry(w,h,d));
const cylGeo=(r,h,seg=14)=>geo('c'+r+','+h+','+seg,()=>new THREE.CylinderGeometry(r,r,h,seg));
const cylGeo2=(rt,rb,h,seg=12)=>geo('c2'+rt+','+rb+','+h+','+seg,()=>new THREE.CylinderGeometry(rt,rb,h,seg));
const sphGeo=(r,ws=12,hs=8,phi=0,phiL=Math.PI*2,theta=0,thetaL=Math.PI)=>geo('s'+r+','+ws+','+hs+','+phi+','+phiL+','+theta+','+thetaL,()=>new THREE.SphereGeometry(r,ws,hs,phi,phiL,theta,thetaL));
const coneGeo=(r,h,seg=12)=>geo('k'+r+','+h+','+seg,()=>new THREE.ConeGeometry(r,h,seg));
const canvasGeo=()=>geo('canvas93',()=>new THREE.CylinderGeometry(.93,.93,2.8,12,1,false,0,Math.PI));
const hullGeo=(w,h,d)=>geo('h'+w+','+h+','+d,()=>{const shape=new THREE.Shape();shape.moveTo(-w/2+.2,-h/2);shape.lineTo(w/2-.2,-h/2);shape.lineTo(w/2,h/2-.2);shape.lineTo(w/2-.25,h/2);shape.lineTo(-w/2+.25,h/2);shape.lineTo(-w/2,h/2-.2);shape.closePath();return new THREE.ExtrudeGeometry(shape,{depth:d,bevelEnabled:true,bevelThickness:.08,bevelSize:.07,bevelSegments:2,steps:1});});
const _wm4=new THREE.Matrix4();
export function buildWheelRig(g,specs,makeGeo,material){if(!specs.length)return[];const byR=new Map();for(const s of specs){if(!byR.has(s.r))byR.set(s.r,[]);byR.get(s.r).push(s);}const rig=[],proxies=[];for(const [r,list]of byR){const mesh=new THREE.InstancedMesh(makeGeo(r),material||mat('#26352f'),list.length);mesh.name='wheel-tires';const ps=list.map(s=>{const p=new THREE.Object3D();p.position.set(s.x,.38,s.z);p.rotation.z=Math.PI/2;g.add(p);return p;});ps.forEach((p,i)=>{p.updateMatrix();mesh.setMatrixAt(i,p.matrix);});mesh.instanceMatrix.needsUpdate=true;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.computeBoundingSphere();g.add(mesh);rig.push({mesh,proxies:ps});proxies.push(...ps);}g.userData.wheelRig=rig;return proxies;}
export function syncWheelRig(model){const rig=model.userData.wheelRig;if(!rig)return;for(const t of rig){for(let i=0;i<t.proxies.length;i++){t.proxies[i].updateMatrix();t.mesh.setMatrixAt(i,t.proxies[i].matrix);}t.mesh.instanceMatrix.needsUpdate=true;}}
const WARSHIP_DIMENSIONS={
 arleighBurke:[31,5.6],zumwalt:[33,6.2],ticonderoga:[35,6],independence:[24,6.8]
};
export function defenseVehicle(kind,hostile=false){
 const g=new THREE.Group(),armor=mat(hostile?'#92564e':'#667c54'),dark=mat('#26352f'),glass=mat('#24424c'),steel=mat('#a7b4aa'),wheels=[];
 const part=(w,h,d,m,x,y,z)=>{const o=new THREE.Mesh(boxGeo(w,h,d),m);o.position.set(x,y,z);g.add(o);return o;};
 const hull=(w,h,d,x,y,z)=>{const mesh=new THREE.Mesh(hullGeo(w,h,d),armor);mesh.position.set(x,y,z-d/2);g.add(mesh);return mesh;};
 const cylinder=(r,h,m,x,y,z,axis='y')=>{const o=new THREE.Mesh(cylGeo(r,h),m);if(axis==='x')o.rotation.z=Math.PI/2;if(axis==='z')o.rotation.x=Math.PI/2;o.position.set(x,y,z);g.add(o);return o;};
 const wheel=(side,z,r=.34)=>{wheels.push({x:side*.99,z,r});cylinder(r*.5,.205,steel,side*1.0,.38,z,'x');};
 const warship=WARSHIP_DIMENSIONS[kind];
 if(warship){
  const [length,width]=warship;
  const trimaran=kind==='independence',stealth=kind==='zumwalt',cruiser=kind==='ticonderoga';
  const gray=mat(hostile?'#815857':'#7d8c96'),deck=mat('#465661');
  const shipHull=(w,h,d,x,z)=>{
   const profile=geo('warship'+[w,h,d,stealth].join(','),()=>{
    const shape=new THREE.Shape();
    shape.moveTo(-w*.44,d*.5);shape.lineTo(-w*.5,d*.24);
    shape.lineTo(-w*.5,-d*.20);shape.lineTo(0,-d*(stealth?.46:.52));
    shape.lineTo(w*.5,-d*.20);shape.lineTo(w*.5,d*.24);shape.lineTo(w*.44,d*.5);shape.closePath();
    return new THREE.ExtrudeGeometry(shape,{depth:h,bevelEnabled:false,steps:1});
   });
   const mesh=new THREE.Mesh(profile,gray);
   mesh.rotation.x=-Math.PI/2;mesh.position.set(x,.12,z);g.add(mesh);
  };
  shipHull(trimaran?width*.48:width,1.48,length,0,0);
  if(trimaran){
   for(const side of [-1,1])shipHull(width*.22,1.16,length*.58,side*width*.37,-length*.13);
   part(width,.35,length*.54,gray,0,1.5,-length*.12);
  }
  part(width*(trimaran?.9:.77),.13,length*.23,deck,0,1.69,-length*.34);
  const deckhouseLength=length*(stealth?.39:trimaran?.28:.33);
  const sides=new THREE.Mesh(cylGeo2(width*(stealth?.24:.34),width*.58,2.1,4),gray);
  sides.scale.z=deckhouseLength/width;sides.rotation.y=Math.PI/4;sides.position.set(0,2.63,length*.045);g.add(sides);
  part(width*.45,.3,.15,glass,0,3.23,length*.045+deckhouseLength*.44);
  const gun=new THREE.Group();gun.position.set(0,1.68,length*.31);g.add(gun);
  const turret=new THREE.Mesh(boxGeo(trimaran?.92:1.25,.64,1.15),gray);
  turret.position.y=.38;gun.add(turret);
  const barrel=new THREE.Mesh(cylGeo(.11,trimaran?1.15:1.85),deck);
  barrel.rotation.x=Math.PI/2;barrel.position.set(0,.52,1);gun.add(barrel);g.userData.turret=gun;
  if(stealth){
   part(width*.24,1.16,1.3,gray,0,4.18,length*.08);
   for(const side of [-1,1])part(.7,.17,length*.34,deck,side*width*.36,1.69,-length*.045);
  }else{
   const mastX=trimaran?-.42:0;
   part(.29,1.95,.29,gray,mastX,4.28,.32);
   part(cruiser?2.8:2.05,.15,.72,deck,mastX,5.2,.32);
   if(cruiser||!trimaran){
    for(const z of [length*.22,-length*.22]){
     part(width*.43,.16,2.35,deck,0,1.7,z);
     for(const dz of [-.67,0,.67])part(width*.38,.06,.08,gray,0,1.8,z+dz);
    }
   }
   if(cruiser){
    part(1.12,1.4,1.52,gray,0,3.4,-length*.11);
    part(.25,1.65,.25,deck,0,4.2,-length*.17);
   }
  }
  for(const side of [-1,1])part(.09,.065,length*.12,steel,side*.81,1.79,-length*.34);
  part(1.7,.065,.09,steel,0,1.79,-length*.34);
  return g;
 }
 if(['patrolBoat','missileBoat','riverFrigate','landingShip'].includes(kind)){
  const length=kind==='landingShip'?26:kind==='riverFrigate'?21:kind==='missileBoat'?15:11;
  const width=kind==='landingShip'?6.8:kind==='riverFrigate'?4.8:3;
  hull(width,1.25,length*.83,0,.65,-length*.06);
  const bow=new THREE.Mesh(coneGeo(width*.57,length*.3,4),armor);
  bow.rotation.x=Math.PI/2;bow.position.set(0,.8,length*.44);g.add(bow);
  part(width*.9,.2,length*.8,dark,0,1.25,0);
  part(width*.62,1.25,length*.23,steel,0,1.9,.5);
  part(width*.6,.43,.12,glass,0,2.25,length*.12+.5);
  part(.13,2,.13,steel,0,3.4,-.4);
  part(width*.53,.1,.1,steel,0,3.9,-.4);
  if(kind==='landingShip'){const ramp=part(width*.88,.18,4,steel,0,.68,length*.41);ramp.rotation.x=-.2;for(const side of [-1,1])part(.26,.75,length*.55,dark,side*width*.44,1.56,-2);}
  if(kind==='missileBoat'){
   for(const side of [-1,1])for(const z of [-3,-4.1])part(.76,.75,.8,dark,side*.8,1.65,z);
  }else{
   cylinder(.55,.44,armor,0,1.51,length*.28);
   cylinder(.1,kind==='riverFrigate'?2.4:1.4,dark,0,1.75,length*.34,'z');
  }
  return g;
 }
 if(kind==='drone'){
  hull(.6,.4,3,0,.8,0);part(5,.08,.8,armor,0,.8,-.2);part(1.7,.08,.45,armor,0,1,-1.3);part(.08,.65,.5,armor,0,1.25,-1.3);cylinder(.2,.3,glass,0,.45,.8);const rotor=new THREE.Group();rotor.position.set(0,.8,-1.65);rotor.rotation.x=Math.PI/2;const blade=new THREE.Mesh(boxGeo(1.4,.04,.1),dark);rotor.add(blade);g.add(rotor);g.userData.rotor=rotor;return g;
 }
 if(kind==='fighter'||kind==='bomber'||kind==='paraplane'||kind==='interceptor'||kind==='ucav'||kind==='f16'||kind==='f35'||kind==='a10'||kind==='f15'||kind==='rafale'||kind==='su35'){const scale=kind==='bomber'?1.5:kind==='paraplane'?1.3:kind==='interceptor'?1.1:kind==='f35'?1.05:kind==='a10'||kind==='f15'||kind==='su35'?1.2:kind==='ucav'?.8:1;const body=new THREE.Mesh(cylGeo2(.7*scale,.45*scale,5.4*scale,12),armor);body.rotation.x=Math.PI/2;body.position.y=1.3;g.add(body);const nose=new THREE.Mesh(coneGeo(.7*scale,1.6*scale,12),armor);nose.rotation.x=Math.PI/2;nose.position.set(0,1.3,3.5*scale);g.add(nose);part(1.1*scale,.5,.4,glass,0,1.75,1.6*scale);for(const side of [-1,1]){const wing=new THREE.Mesh(boxGeo(4.6*scale,.12,1.5*scale),armor);wing.position.set(side*2.6*scale,1.25,-.4*scale);wing.rotation.y=-side*.38;g.add(wing);part(.12,.9,1.1*scale,dark,side*1.1,1.4,-2.6*scale);}part(2.2*scale,.12,.9,armor,0,1.9,-2.9*scale);part(.12,1.1,.7,armor,0,2.3,-2.9*scale);if(kind==='bomber'){for(const side of [-1,1])for(let i=0;i<2;i++)part(.5,.5,1.1,dark,side*(.9+i*.9),.7,-.6+i*1.2);}if(kind==='a10'){part(.45,.4,3.4,dark,0,.55,1.2);for(const side of [-1,1])part(.9,.5,.4,armor,side*1.5,.9,-2.4);}if(kind==='f15'||kind==='su35'){
 for(const side of [-1,1]){cylinder(.35,.75,dark,side*.75,1.12,-3.05*scale,'z');part(.16,1.32,.84,armor,side*.88,2.2,-2.6*scale);}
 }if(kind==='rafale'){for(const side of [-1,1]){const canard=part(1.4,.09,.55,armor,side*1.08,1.42,1.6);canard.rotation.y=-side*.46;}}
 if(kind==='f35'){part(2.2,.14,.5,armor,0,1.7,-1.2);}if(kind==='paraplane'){part(2.6,.5,2.6,armor,0,1.35,-.5);for(const side of [-1,1])part(.06,.5,1,glass,side*1.32,1.4,.4);}for(const side of [-1,1]){part(.2,.13,.1,mat('#f3dfad'),side*.5,.9,3.2*scale);cylinder(.28,.3,dark,side*1.2,.3,-.3,'x');}g.userData.wheels=wheels;return g;
 }
 if(kind==='helicopter'||kind==='gunship'||kind==='scoutheli'||kind==='transportheli'||kind==='heavyheli'||kind==='heavygunship'||kind==='atgmheli'||kind==='armedscout'||kind==='medevacheli'||kind==='supplyheli'||kind==='apache'||kind==='blackhawk'||kind==='chinook'){const hs=kind==='scoutheli'?.72:kind==='transportheli'?1.22:kind==='heavyheli'?1.4:kind==='heavygunship'?1.12:kind==='armedscout'?.82:kind==='medevacheli'?1.18:kind==='supplyheli'?1.22:1;
  const body=new THREE.Mesh(sphGeo(1,20,12),kind==='medevacheli'?mat('#e8ece4'):armor);body.scale.set(.9,.85,2.2);body.position.y=1.1;g.add(body);hull(1.2,.75,.7,0,1.3,1.55);part(1,.55,.08,glass,0,1.38,2);part(.2,.22,3,armor,0,1.2,-3);part(2.4,.12,.7,armor,0,1.1,-3.8);part(.18,1,.6,armor,0,1.6,-4.2);for(const side of [-1,1]){part(.09,.09,3,dark,side*.85,.1,0);part(.07,.7,.07,steel,side*.75,.48,.8);part(.07,.7,.07,steel,side*.75,.48,-.9);part(1.1,.1,.8,armor,side*1.2,.9,-.1);for(let i=0;i<3;i++)cylinder(.12,1.1,dark,side*(1+i*.23),.74,-.1,'z');}cylinder(.12,.65,steel,0,2.05*hs,0);if(kind==='gunship'){for(const side of [-1,1]){part(.5,.18,2.2,armor,side*1.5*hs,.8,0);}}
 if(kind==='heavygunship'){for(const side of [-1,1]){part(.6,.2,2.6,armor,side*1.55*hs,.85,0);for(let i=0;i<2;i++)part(.28,.22,1.1,dark,side*1.6*hs,.62,-.5+i*.9);}part(.4,.24,1.3,dark,0,1.9,1.15);}
 if(kind==='atgmheli'){for(const side of [-1,1])for(const z of [-.7,.5]){const tube=new THREE.Mesh(cylGeo(.13,1.5,8),armor);tube.rotation.x=Math.PI/2;tube.position.set(side*1.15*hs,.85,z);g.add(tube);}}
 if(kind==='armedscout'){part(.45,.2,1.4,armor,1.05,.82,-.2);part(.45,.2,1.4,armor,-1.05,.82,-.2);cylinder(.28,.22,dark,0,1.35,2.05);}
 if(kind==='medevacheli'){for(const x of [-.85,.85]){part(.7,.5,1.8,mat('#e8ece4'),x,1.1,-.9);part(.5,.14,.1,mat('#c14b3e'),x,1.35,-.9);}part(.14,.5,.5,mat('#c14b3e'),0,1.5,1.45);}
 if(kind==='supplyheli'){const load=new THREE.Mesh(boxGeo(1.9,.9,1.6),mat('#7c8968'));load.position.set(0,.35,-.4);g.add(load);for(const x of [-.85,.85])part(.07,1.1,.07,steel,x,.9,-.4);}if(kind==='transportheli'||kind==='heavyheli'){hull(1.5,.9,2.6,0,1.1,-.6);if(kind==='heavyheli'){body.scale.set(1.15,1.05,2.9);part(.5,1.5,.9,armor,0,2,-3.6);}}if(kind==='scoutheli'){part(.1,1.1,.1,steel,0,1.9,-.3);cylinder(.3,.25,dark,0,2.5,-.3);}if(kind==='apache'){cylinder(.3,.18,dark,0,.7,2.1);part(.7,.14,1.8,dark,1.5,.95,.2);part(.7,.14,1.8,dark,-1.5,.95,.2);}
 if(kind==='blackhawk'||kind==='chinook'){hull(kind==='chinook'?2.4:1.8,1.12,kind==='chinook'?6.8:3.3,0,1.25,-.8);for(const side of [-1,1])part(.09,.45,1.45,glass,side*(kind==='chinook'?1.19:.89),1.43,.1);}
 const rotor=new THREE.Group();rotor.position.set(0,2.4*hs,kind==='chinook'?2.15:0);for(const angle of [0,Math.PI/2]){const blade=new THREE.Mesh(boxGeo(kind==='heavyheli'?8.5:7,.045,.14),dark);blade.rotation.y=angle;rotor.add(blade);}g.add(rotor);g.userData.rotor=rotor;
 if(kind==='chinook'){const rear=rotor.clone();rear.position.set(0,2.65,-3.1);g.add(rear);g.userData.rearRotor=rear;}
 return g;
 }
 const tracked=['tank','assault','aa','lighttank','heavytank','howitzer','spaag','mortarcarrier','tankdestroyer','trackedapc','abrams','leopard','t90'].includes(kind);hull(kind==='patrol'?1.65:2.0,.75,kind==='patrol'?3:4.2,0,.85,0);
 if(tracked){for(const side of [-1,1]){part(.3,.58,4.4,dark,side*1.07,.38,0);for(let i=0;i<6;i++)wheel(side,-1.7+i*.67,.27);for(let i=0;i<16;i++){part(.36,.1,.18,steel,side*1.07,.08,-2+i*.27);part(.36,.09,.18,steel,side*1.07,.69,-2+i*.27);}}}else for(const side of [-1,1])for(const z of(kind==='patrol'?[-1.0,1.0]:[-1.45,0,1.4]))wheel(side,z);
 const turret=new THREE.Group();turret.position.set(0,1.15,-.15);g.add(turret);g.userData.turret=turret;
 if(kind==='tank'||kind==='assault'||kind==='aa'||kind==='lighttank'||kind==='heavytank'||kind==='howitzer'||kind==='spaag'||kind==='abrams'||kind==='leopard'||kind==='t90'){
  const dome=new THREE.Mesh(cylGeo2(.65,.9,.55,8),armor);dome.position.y=.28;turret.add(dome);const bigGun=(['tank','heavytank','howitzer','abrams','leopard','t90'].includes(kind)),gunLen=kind==='howitzer'?3.2:bigGun?2.7:2.0;const n=(kind==='aa'||kind==='spaag')?2:1;for(let i=0;i<n;i++){const gun=new THREE.Mesh(cylGeo2(bigGun?.12:.065,bigGun?.14:.08,gunLen,12),dark);gun.rotation.x=Math.PI/2-(kind==='aa'?.45:0);gun.position.set(n===1?0:(i-.5)*.5,.55,1.35);turret.add(gun);}if(kind==='abrams'||kind==='leopard'||kind==='t90'){
 const turretShape=new THREE.Mesh(hullGeo(kind==='t90'?1.35:1.82,.6,kind==='abrams'?2.4:1.8),armor);
 turretShape.position.set(0,.35,kind==='abrams'?-1.45:-1);turret.add(turretShape);
 for(const side of [-1,1])part(.13,.45,3.9,armor,side*1.18,.73,0);
 if(kind==='t90')for(const side of [-1,1])part(.28,.35,.9,dark,side*.65,1.52,.67);
 }if(kind==='howitzer')part(1.1,.5,1.1,dark,-.7,1.5,-.6);part(.5,.09,.6,dark,.4,1.76,-.3);
 }else if(kind==='tankdestroyer'){const case_=new THREE.Mesh(boxGeo(1.5,.55,2.2),armor);case_.position.set(0,.3,-.2);turret.add(case_);const gun=new THREE.Mesh(cylGeo2(.11,.13,3.1,12),dark);gun.rotation.x=Math.PI/2;gun.position.set(0,.42,1.4);turret.add(gun);part(.9,.35,.9,armor,0,1.55,-1.1);
 }else if(kind==='trackedapc'){part(1.9,.9,3.6,armor,0,1.35,-.3);part(1.5,.3,.06,glass,0,1.6,1.4);part(.9,.4,.9,armor,0,2,0);part(.12,.12,1.2,dark,0,2.15,.7);
 }else if(kind==='mrap'){hull(1.7,.9,3.2,0,1.1,-.1);part(1.4,.35,.05,glass,0,1.5,1.5);part(.7,.35,.7,armor,0,1.95,-.3);part(.09,.1,.9,dark,0,2.05,.5);
 }else if(['patriot','coastalMissile','precisionMissile'].includes(kind)){
  part(1.65,.53,.08,glass,0,1.38,1.8);
  const tubeCount=kind==='precisionMissile'?2:4;
  for(let i=0;i<tubeCount;i++){
   const rack=new THREE.Mesh(boxGeo(.38,kind==='coastalMissile'?2.5:3.1,.42),armor);
   rack.position.set((i-(tubeCount-1)/2)*.44,1.08,-.62);
   rack.rotation.x=kind==='patriot'?.58:.9;turret.add(rack);
  }
 }else if(kind==='missiletruck'){hull(1.8,.7,4.2,0,.95,.4);part(1.6,.5,.05,glass,0,1.5,2.45);const tube=new THREE.Mesh(cylGeo(.42,4.4,14),armor);tube.rotation.x=Math.PI/2;tube.position.set(0,1.9,-.7);turret.add(tube);part(.5,.3,1.2,steel,0,2.25,1.2);
 }else if(kind==='ammotruck'){hull(1.7,.8,1.5,0,1.2,1.3);part(1.5,.55,.06,glass,0,1.5,2.1);const bed=new THREE.Mesh(boxGeo(1.9,1,2.8),mat('#6f7d63'));bed.position.set(0,1.35,-1);g.add(bed);for(let i=0;i<3;i++)part(.55,.5,.55,mat('#c9a44a'),-.5+i*.5,2,-1.6);part(.5,.4,.5,mat('#7d94a3'),.55,1.95,-.4);
 }else if(kind==='recoverytruck'){hull(1.9,.9,3.8,0,1.05,0);part(1.6,.5,.05,glass,0,1.6,1.7);const boom=new THREE.Mesh(boxGeo(.3,.35,3),mat('#c9a44a'));boom.position.set(0,2.4,-1);boom.rotation.x=-.42;g.add(boom);part(.12,1.6,.12,steel,0,1.5,-2.3);part(.9,.3,.6,steel,0,.9,-2.4);
 }else if(kind==='medevactruck'){hull(1.7,.85,1.6,0,1.25,1.3);part(1.5,.55,.06,glass,0,1.55,2.1);const box=new THREE.Mesh(boxGeo(1.9,1.5,3),mat('#e8ece4'));box.position.set(0,1.6,-.9);g.add(box);for(const z of [-1.6,-.4]){part(.7,.2,.06,mat('#c14b3e'),0,1.9,z);part(.2,.7,.06,mat('#c14b3e'),0,1.9,z);}
 }else if(kind==='recon'){
  hull(1.25,.5,2,0,1.25,0);part(.1,1.5,.1,steel,0,2,-.4);cylinder(.4,.35,dark,0,2.9,-.4);part(.45,.25,.08,glass,0,2.95,-.16);
 }else if(kind==='missile'||kind==='cruise'){
  hull(1.6,.65,1.3,0,1.38,1.35);for(const side of [-1,1])part(.05,.35,.7,glass,side*.84,1.51,1.4);const mount=new THREE.Group();mount.rotation.x=-.35;mount.position.set(0,1.5,-.7);for(const x of [-.45,.45])for(const y of [0,.48]){const tube=new THREE.Mesh(cylGeo(.23,2.7,12),armor);tube.rotation.x=Math.PI/2;tube.position.set(x,y,0);mount.add(tube);const cap=new THREE.Mesh(coneGeo(.21,.6,12),steel);cap.rotation.x=Math.PI/2;cap.position.set(x,y,1.6);mount.add(cap);}if(kind==='cruise')part(1.9,.2,.2,mat('#c9a44a'),0,2.2,-.7);turret.add(mount);
 }else if(kind==='sam'){hull(1.9,.8,4.6,0,.9,0);part(1.7,.5,.06,glass,0,1.5,2.35);const ramp=new THREE.Group();ramp.rotation.x=-.5;ramp.position.set(0,1.6,-.6);for(const x of [-.55,.55])for(const y of [0,.55]){const tube=new THREE.Mesh(cylGeo(.3,3.4,10),armor);tube.rotation.x=Math.PI/2;tube.position.set(x,y,0);ramp.add(tube);}turret.add(ramp);part(.5,.3,.5,dark,-.6,2.2,1.8);
 }else if(kind==='mlrs'){hull(1.9,.8,4.2,0,.9,.3);part(1.7,.5,.06,glass,0,1.5,2.45);const rack=new THREE.Group();rack.rotation.x=-.42;rack.position.set(0,1.7,-.9);for(let r=0;r<2;r++)for(let c=0;c<6;c++){const tube=new THREE.Mesh(cylGeo(.13,2.4,8),dark);tube.rotation.x=Math.PI/2;tube.position.set(-.7+c*.28,-.2+r*.3,0);rack.add(tube);}turret.add(rack);
 }else if(kind==='atgm'){hull(1.5,.7,3.2,0,1,-.1);part(1.3,.45,.06,glass,0,1.45,1.55);part(.08,1.3,.08,steel,0,1.8,-.3);const pod=new THREE.Group();pod.position.set(0,2.5,-.3);for(const x of [-.35,.35]){const tube=new THREE.Mesh(cylGeo(.16,1.9,8),armor);tube.rotation.x=Math.PI/2;tube.position.set(x,0,0);pod.add(tube);}turret.add(pod);
 }else if(kind==='radar'){hull(1.7,.8,3.6,0,1,-.1);part(1.5,.5,.06,glass,0,1.5,1.75);cylinder(.14,1.6,steel,0,1.6,-.8);const dish=new THREE.Mesh(boxGeo(2.4,.9,.12),mat('#c1cbb6'));dish.position.set(0,3.4,-.8);dish.rotation.x=-.3;g.add(dish);const bar=new THREE.Mesh(boxGeo(1.8,.12,.3),steel);bar.position.set(0,2.5,1);g.add(bar);g.userData.rotor=bar;
 }else if(kind==='engineer'){hull(1.8,.85,3.8,0,.95,0);part(.16,2.6,.5,steel,1,1.6,1.2);const arm=new THREE.Mesh(boxGeo(.3,.3,2.6),mat('#c9a44a'));arm.position.set(1,2.9,.2);arm.rotation.x=.5;g.add(arm);part(2.2,.5,.18,dark,0,.5,2.05);
 }else if(kind==='supplywagon'){hull(1.6,.8,1.6,0,1.2,1.2);part(1.4,.55,.06,glass,0,1.5,2.05);const bed=new THREE.Mesh(boxGeo(1.8,.9,2.6),mat('#7c8968'));bed.position.set(0,1.3,-.9);g.add(bed);for(const z of [-1.6,-.6])part(.6,.6,.6,mat('#c9a44a'),-.4,2,-.5+z);part(.6,.6,.6,mat('#7d94a3'),.4,2,-1.1);
 }else if(kind==='medicwagon'){hull(1.6,.8,1.6,0,1.2,1.2);part(1.4,.55,.06,glass,0,1.5,2.05);const cab=new THREE.Mesh(boxGeo(1.8,1.3,2.6),mat('#e8ece4'));cab.position.set(0,1.5,-.9);g.add(cab);part(.7,.2,.06,mat('#c14b3e'),0,1.8,.45);part(.2,.7,.06,mat('#c14b3e'),0,1.8,.45);
 }else if(kind==='scoutcar'){hull(1.4,.6,2.6,0,1,-.1);part(1.2,.4,.05,glass,0,1.4,1.25);part(.08,1.4,.08,steel,0,1.9,-.5);cylinder(.28,.2,dark,0,2.7,-.5);part(.5,.3,.5,dark,0,2.1,.9);
 }else if(kind==='jammer'){hull(1.7,.8,3.4,0,1,-.1);part(1.5,.5,.05,glass,0,1.5,1.65);for(const x of [-.6,0,.6]){part(.08,2,.08,steel,x,2.4,-.6);}const jpanel=new THREE.Mesh(boxGeo(2,.9,.1),mat('#c1cbb6'));jpanel.position.set(0,2.6,.6);jpanel.rotation.x=-.25;g.add(jpanel);
 }else if(kind==='mortarcarrier'){hull(1.8,.7,3.4,0,.95,0);part(.9,.3,.9,steel,0,1.3,-.4);const mtube=new THREE.Mesh(cylGeo2(.16,.2,1.8,12),dark);mtube.position.set(0,1.9,-.4);mtube.rotation.x=.6;g.add(mtube);
 }else if(kind==='command'){hull(1.8,.85,3.6,0,1,-.1);part(1.6,.5,.05,glass,0,1.5,1.75);cylinder(.14,1.9,steel,0,1.75,-.8);const dish=new THREE.Mesh(boxGeo(2.2,.8,.12),mat('#c1cbb6'));dish.position.set(0,3.5,-.8);dish.rotation.x=-.3;g.add(dish);part(1.5,.3,.9,armor,0,2.2,.9);part(.09,.09,1.1,dark,0,2.35,1.2);part(.5,.3,.5,dark,0,1.6,2.45);

 }else if(kind==='troopcarrier'){
  hull(1.7,1.1,3.3,0,1.45,-.2);part(1.4,.3,.08,glass,0,1.65,1.5);part(1.2,.9,.1,dark,0,1.25,-1.9);for(const side of [-1,1])for(const z of [-1,-.2,.6])part(.06,.2,.35,glass,side*.88,1.7,z);part(.6,.2,.6,armor,0,2.15,0);
 }else if(kind==='transport'){
  hull(1.6,.8,1.3,0,1.4,1.4);part(1.4,.5,.05,glass,0,1.56,2.1);const canvas=new THREE.Mesh(canvasGeo(),mat('#7c8968'));canvas.rotation.x=Math.PI/2;canvas.position.set(0,1.25,-.6);g.add(canvas);for(const z of [-1.9,-.6,.7])part(1.95,.07,.07,steel,0,1.3,z);
 }else{
  hull(1.4,.75,kind==='patrol'?1.65:2.4,0,1.4,-.1);part(1.28,.38,.05,glass,0,1.55,kind==='patrol'?.77:1.14);for(const side of [-1,1]){for(const z of [-.6,.1,.7])part(.04,.3,.48,glass,side*.78,1.52,z);part(.06,.65,.6,armor,side*1.04,1.1,-1.1);}if(kind==='patrol'){part(.8,.12,.25,mat('#4778a7'),0,1.91,0);part(.35,.13,.27,mat('#c16a58'),.3,1.92,0);}else{part(.75,.25,.75,armor,0,1.92,-.5);part(.09,.09,1,dark,0,2.1,.05);}
 }
 for(const side of [-1,1]){part(.2,.13,.1,mat('#f3dfad'),side*.63,.9,kind==='patrol'?1.6:2.2);part(.2,.15,.12,mat('#a6463c'),side*.7,.8,kind==='patrol'?-1.6:-2.2);}part(.06,.9,.06,dark,-.7,2,-1);g.userData.wheels=buildWheelRig(g,wheels,r=>cylGeo(r,.19),dark);return g;
}
export function defenseFacility(l,H){if(!['academy','barracks','securitypost','detention','arsenal','motorpool','airbase'].includes(l.type))return null;const {asset,box,plane,line,label}=H,g=new THREE.Group(),add=o=>(g.add(o),o),slab=(w,h,x,z,c)=>{const p=plane(w,h,c,.09);p.position.set(x,.09,z);add(p);};
 slab(l.w-.2,l.h-.2,l.w/2,l.h/2,'#919b88');for(let x=1;x<l.w;x+=2)for(const z of [.5,l.h-.5])if(!(z>1&&x>l.w*.65&&x<l.w*.88)){add(box(.09,1.3,.09,'#697967',x,.1,z));add(box(1.9,.035,.035,'#a8b49e',x+.9,1.2,z));}for(const x of [.5,l.w-.5])add(box(.1,1.2,l.h-1,'#687c69',x,.1,l.h/2));
 const main=asset(l.type==='academy'?'commercial/building-n':'industrial/building-d',l.w*.52,l.h*.48);main.position.set(l.w*.34,.1,l.h*.32);add(main);slab(3,l.h*.58,l.w*.77,l.h*.68,'#626f69');
 if(l.type==='barracks'){const hangar=asset('industrial/building-b',l.w*.35,l.h*.3);hangar.position.set(l.w*.65,.1,l.h*.66);add(hangar);for(let i=0;i<3;i++){slab(3,4,3+i*4,l.h*.78,'#7a8676');add(line([{x:1.6+i*4,y:l.h*.65},{x:1.6+i*4,y:l.h*.91},{x:4.4+i*4,y:l.h*.91}],'#d8d7b7'));}add(box(.15,7,.15,'#a8b7a2',l.w*.78,.1,3));add(box(2,.9,.06,'#4f796c',l.w*.78+1,5.9,3));const tx=l.w*.12,tz=l.h*.13;add(box(2.2,6.5,2.2,'#7d8b7c',tx,.1,tz));add(box(3,.5,3,'#5c665c',tx,6.6,tz));add(box(3.4,.3,3.4,'#4a5548',tx,7.1,tz));add(box(.9,1.1,.06,'#cfe0d8',tx,5.6,tz+1.12));add(box(.12,9,.12,'#8a978a',tx+2.2,.1,tz+2.2));add(box(1.5,.9,.05,'#b8452f',tx+3,7.6,tz+2.2));}
 if(l.type==='academy'){slab(l.w*.4,l.h*.27,l.w*.32,l.h*.77,'#6b8063');for(let i=0;i<5;i++)add(box(.18,1,.18,'#baab7c',3+i*1.3,.1,l.h*.8));add(box(l.w*.36,.08,.12,'#ccc5a8',l.w*.33,.12,l.h*.67));add(box(.12,8,.12,'#8a978a',l.w*.82,.1,l.h*.5));add(box(1.4,.8,.05,'#3d5d8c',l.w*.82+.75,6.8,l.h*.5));add(box(.5,.7,.5,'#8f9a8a',l.w*.82,.1,l.h*.5));}
 if(l.type==='securitypost'){add(box(3.2,2.6,2.4,'#9aa394',l.w*.28,.1,l.h-2.6));add(box(3.4,.18,2.6,'#5c665c',l.w*.28,2.7,l.h-2.6));add(box(2.6,.7,.06,'#cfe0d8',l.w*.28,1.5,l.h-1.35));add(box(.12,1.1,.12,'#8a978a',l.w*.5,.1,l.h*.5));add(box(3,.12,.12,'#c2604f',l.w*.5+1.5,1.0,l.h*.5));add(box(2.2,5,2.2,'#617b72',l.w*.7,.1,3));add(box(3,.2,3,'#a8b7a8',l.w*.7,5.1,3));const radar=new THREE.Mesh(sphGeo(1.1,16,8,0,Math.PI*2,0,Math.PI/2),mat('#c1cbb6'));radar.rotation.z=Math.PI/3;radar.position.set(l.w*.7,6,3);add(radar);add(box(2.4,.12,.2,'#8e9c90',l.w*.77,1.1,l.h-1));}
 if(l.type==='detention'){for(let i=0;i<3;i++){add(box(2.1,2.2,3,'#a7afa0',3+i*3,.1,l.h*.7));for(const x of [-.5,0,.5])add(box(.045,.8,.07,'#4b5c55',3+i*3+x,1.1,l.h*.7+1.55));}add(box(1.4,3.5,1.4,'#677e71',l.w-1.4,.1,1.4));}
 if(l.type==='arsenal'){for(const fx of [2,l.w-2]){add(box(.14,5.5,.14,'#6d7c72',fx,.1,l.h-1.5));add(box(.8,.3,.4,'#e8e4cf',fx,5.5,l.h-1.5));}for(const [bx,bz]of [[3,3],[7,3],[11,3]]){add(box(2.6,1.8,2.2,'#8f9484',bx,.1,bz));add(box(2.8,.3,2.4,'#5c665c',bx,1.95,bz));add(box(.5,.5,.5,'#c9a44a',bx-.7,.35,bz+1.4));add(box(.5,.5,.5,'#7d94a3',bx+.7,.35,bz+1.4));}add(box(.16,5,.16,'#6d7c72',l.w-3,.1,l.h-3));add(box(1.2,.8,.9,'#3d4a44',l.w-3,5,l.h-3));add(box(2.4,.14,1.8,'#4a5d43',l.w*.5,2.4,l.h*.72));for(const dx of [-1,1])add(box(.09,2.4,.09,'#5d6b5a',l.w*.5+dx,.12,l.h*.72));}
 if(l.type==='motorpool'){const shed=asset('industrial/building-e',l.w*.42,l.h*.42);shed.position.set(l.w*.29,.1,l.h*.52);add(shed);slab(l.w*.44,3.4,l.w*.29,l.h*.9,'#7a8676');for(let i=0;i<6;i++){const x=l.w*.1+i*(l.w*.38/5);add(line([{x:x-1,y:l.h*.8},{x:x-1,y:l.h*.99},{x:x+1,y:l.h*.99},{x:x+1,y:l.h*.8}],'#d8d7b7'));}add(box(2.2,5.5,2.2,'#7d8b7c',l.w*.82,.1,l.h*.2));add(box(2.8,.3,2.8,'#5c665c',l.w*.82,5.6,l.h*.2));add(box(1.6,2.4,1.6,'#8f9484',l.w*.82,.1,l.h*.58));add(box(1.7,.3,1.7,'#c9a44a',l.w*.82,2.5,l.h*.58));add(box(.35,.35,6,'#c9a44a',l.w*.58,4.2,l.h*.3));add(box(.35,4.2,.35,'#8a978a',l.w*.58,.1,l.h*.3));add(box(2.5,.8,1.2,'#4f796c',l.w*.62,.1,l.h*.12));}
 if(l.type==='airbase'){slab(l.w*.86,7,l.w/2,l.h*.6,'#5f666b');for(let x=l.w*.1;x<l.w*.88;x+=4)slab(2,.45,x,l.h*.6,'#d8d7b7');slab(3,7,l.w*.06,l.h*.6,'#7a7f75');slab(3,7,l.w*.94,l.h*.6,'#7a7f75');for(const hx of [.2,.42]){const hgr=asset('industrial/building-b',l.w*.16,6);hgr.position.set(l.w*hx,.1,l.h*.85);add(hgr);slab(l.w*.18,2.6,l.w*hx+l.w*.08,l.h*.85,'#7a8676');}add(box(2.4,9,2.4,'#7d8b7c',l.w*.88,.1,l.h*.18));add(box(3,1,3,'#cfe0d8',l.w*.88,9.1,l.h*.18));add(box(3.2,.3,3.2,'#5c665c',l.w*.88,9.7,l.h*.18));add(box(.14,9,.14,'#8a978a',l.w*.7,.1,l.h*.18));add(box(1.2,.9,.06,'#c2604f',l.w*.7+1,9,l.h*.18));for(const [fx,fz]of [[.6,.12],[.66,.12]]){add(box(1.8,2.2,1.8,'#8f9484',l.w*fx,.1,l.h*fz));add(box(1.9,.3,1.9,'#c9a44a',l.w*fx,2.3,l.h*fz));}}
 const sign=label(globalThis.Bayfront.CAT[l.type].name,'#e1e5c4',Math.min(12,l.w*.7));sign.position.set(l.w/2,5.2,l.h*.3);add(sign);return g;
}
