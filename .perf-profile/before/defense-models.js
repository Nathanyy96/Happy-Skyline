import * as THREE from 'three';
// Original game assets: beveled armor hulls, track links, gun mounts and rotors.
const mat=c=>new THREE.MeshStandardMaterial({color:c,roughness:.7,metalness:.22});
export function defenseVehicle(kind,hostile=false){
 const g=new THREE.Group(),armor=mat(hostile?'#92564e':'#667c54'),dark=mat('#26352f'),glass=mat('#24424c'),steel=mat('#a7b4aa'),wheels=[];
 const part=(w,h,d,m,x,y,z)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);g.add(o);return o;};
 const hull=(w,h,d,x,y,z)=>{const shape=new THREE.Shape();shape.moveTo(-w/2+.2,-h/2);shape.lineTo(w/2-.2,-h/2);shape.lineTo(w/2,h/2-.2);shape.lineTo(w/2-.25,h/2);shape.lineTo(-w/2+.25,h/2);shape.lineTo(-w/2,h/2-.2);shape.closePath();const mesh=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:d,bevelEnabled:true,bevelThickness:.08,bevelSize:.07,bevelSegments:2,steps:1}),armor);mesh.position.set(x,y,z-d/2);g.add(mesh);return mesh;};
 const cylinder=(r,h,m,x,y,z,axis='y')=>{const o=new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,14),m);if(axis==='x')o.rotation.z=Math.PI/2;if(axis==='z')o.rotation.x=Math.PI/2;o.position.set(x,y,z);g.add(o);return o;};
 const wheel=(side,z,r=.34)=>{const o=cylinder(r,.19,dark,side*.99,.38,z,'x');wheels.push(o);cylinder(r*.5,.205,steel,side*1.0,.38,z,'x');};
 if(kind==='drone'){
  hull(.6,.4,3,0,.8,0);part(5,.08,.8,armor,0,.8,-.2);part(1.7,.08,.45,armor,0,1,-1.3);part(.08,.65,.5,armor,0,1.25,-1.3);cylinder(.2,.3,glass,0,.45,.8);const rotor=new THREE.Group();rotor.position.set(0,.8,-1.65);rotor.rotation.x=Math.PI/2;const blade=new THREE.Mesh(new THREE.BoxGeometry(1.4,.04,.1),dark);rotor.add(blade);g.add(rotor);g.userData.rotor=rotor;return g;
 }
 if(kind==='helicopter'){

  const body=new THREE.Mesh(new THREE.SphereGeometry(1,20,12),armor);body.scale.set(.9,.85,2.2);body.position.y=1.1;g.add(body);hull(1.2,.75,.7,0,1.3,1.55);part(1,.55,.08,glass,0,1.38,2);part(.2,.22,3,armor,0,1.2,-3);part(2.4,.12,.7,armor,0,1.1,-3.8);part(.18,1,.6,armor,0,1.6,-4.2);for(const side of [-1,1]){part(.09,.09,3,dark,side*.85,.1,0);part(.07,.7,.07,steel,side*.75,.48,.8);part(.07,.7,.07,steel,side*.75,.48,-.9);part(1.1,.1,.8,armor,side*1.2,.9,-.1);for(let i=0;i<3;i++)cylinder(.12,1.1,dark,side*(1+i*.23),.74,-.1,'z');}cylinder(.12,.65,steel,0,2.05,0);const rotor=new THREE.Group();rotor.position.set(0,2.4,0);for(const angle of [0,Math.PI/2]){const blade=new THREE.Mesh(new THREE.BoxGeometry(7,.045,.14),dark);blade.rotation.y=angle;rotor.add(blade);}g.add(rotor);g.userData.rotor=rotor;return g;
 }
 const tracked=['tank','assault','aa'].includes(kind);hull(kind==='patrol'?1.65:2.0,.75,kind==='patrol'?3:4.2,0,.85,0);
 if(tracked){for(const side of [-1,1]){part(.3,.58,4.4,dark,side*1.07,.38,0);for(let i=0;i<6;i++)wheel(side,-1.7+i*.67,.27);for(let i=0;i<16;i++){part(.36,.1,.18,steel,side*1.07,.08,-2+i*.27);part(.36,.09,.18,steel,side*1.07,.69,-2+i*.27);}}}else for(const side of [-1,1])for(const z of(kind==='patrol'?[-1.0,1.0]:[-1.45,0,1.4]))wheel(side,z);
 const turret=new THREE.Group();turret.position.set(0,1.15,-.15);g.add(turret);g.userData.turret=turret;
 if(kind==='tank'||kind==='assault'||kind==='aa'){
  const dome=new THREE.Mesh(new THREE.CylinderGeometry(.65,.9,.55,8),armor);dome.position.y=.28;turret.add(dome);const n=kind==='aa'?2:1;for(let i=0;i<n;i++){const gun=new THREE.Mesh(new THREE.CylinderGeometry(kind==='tank'?.11:.065,kind==='tank'?.13:.08,kind==='tank'?2.7:2.0,12),dark);gun.rotation.x=Math.PI/2-(kind==='aa'?.45:0);gun.position.set(n===1?0:(i-.5)*.5,.55,1.35);turret.add(gun);}part(.5,.09,.6,dark,.4,1.76,-.3);
 }else if(kind==='recon'){
  hull(1.25,.5,2,0,1.25,0);part(.1,1.5,.1,steel,0,2,-.4);cylinder(.4,.35,dark,0,2.9,-.4);part(.45,.25,.08,glass,0,2.95,-.16);
 }else if(kind==='missile'){
  hull(1.6,.65,1.3,0,1.38,1.35);for(const side of [-1,1])part(.05,.35,.7,glass,side*.84,1.51,1.4);const mount=new THREE.Group();mount.rotation.x=-.35;mount.position.set(0,1.5,-.7);for(const x of [-.45,.45])for(const y of [0,.48]){const tube=new THREE.Mesh(new THREE.CylinderGeometry(.23,.23,2.7,12),armor);tube.rotation.x=Math.PI/2;tube.position.set(x,y,0);mount.add(tube);const cap=new THREE.Mesh(new THREE.ConeGeometry(.21,.6,12),steel);cap.rotation.x=Math.PI/2;cap.position.set(x,y,1.6);mount.add(cap);}turret.add(mount);
 }else if(kind==='troopcarrier'){
  hull(1.7,1.1,3.3,0,1.45,-.2);part(1.4,.3,.08,glass,0,1.65,1.5);part(1.2,.9,.1,dark,0,1.25,-1.9);for(const side of [-1,1])for(const z of [-1,-.2,.6])part(.06,.2,.35,glass,side*.88,1.7,z);part(.6,.2,.6,armor,0,2.15,0);
 }else if(kind==='transport'){
  hull(1.6,.8,1.3,0,1.4,1.4);part(1.4,.5,.05,glass,0,1.56,2.1);const canvas=new THREE.Mesh(new THREE.CylinderGeometry(.93,.93,2.8,12,1,false,0,Math.PI),mat('#7c8968'));canvas.rotation.x=Math.PI/2;canvas.position.set(0,1.25,-.6);g.add(canvas);for(const z of [-1.9,-.6,.7])part(1.95,.07,.07,steel,0,1.3,z);
 }else{
  hull(1.4,.75,kind==='patrol'?1.65:2.4,0,1.4,-.1);part(1.28,.38,.05,glass,0,1.55,kind==='patrol'?.77:1.14);for(const side of [-1,1]){for(const z of [-.6,.1,.7])part(.04,.3,.48,glass,side*.78,1.52,z);part(.06,.65,.6,armor,side*1.04,1.1,-1.1);}if(kind==='patrol'){part(.8,.12,.25,mat('#4778a7'),0,1.91,0);part(.35,.13,.27,mat('#c16a58'),.3,1.92,0);}else{part(.75,.25,.75,armor,0,1.92,-.5);part(.09,.09,1,dark,0,2.1,.05);}
 }
 for(const side of [-1,1]){part(.2,.13,.1,mat('#f3dfad'),side*.63,.9,kind==='patrol'?1.6:2.2);part(.2,.15,.12,mat('#a6463c'),side*.7,.8,kind==='patrol'?-1.6:-2.2);}part(.06,.9,.06,dark,-.7,2,-1);g.userData.wheels=wheels;return g;
}
export function defenseFacility(l,H){if(!['academy','barracks','securitypost','detention'].includes(l.type))return null;const {asset,box,plane,line,label}=H,g=new THREE.Group(),add=o=>(g.add(o),o),slab=(w,h,x,z,c)=>{const p=plane(w,h,c,.09);p.position.set(x,.09,z);add(p);};
 slab(l.w-.2,l.h-.2,l.w/2,l.h/2,'#919b88');for(let x=1;x<l.w;x+=2)for(const z of [.5,l.h-.5])if(!(z>1&&x>l.w*.65&&x<l.w*.88)){add(box(.09,1.3,.09,'#697967',x,.1,z));add(box(1.9,.035,.035,'#a8b49e',x+.9,1.2,z));}for(const x of [.5,l.w-.5])add(box(.1,1.2,l.h-1,'#687c69',x,.1,l.h/2));
 const main=asset(l.type==='academy'?'commercial/building-n':'industrial/building-d',l.w*.52,l.h*.48);main.position.set(l.w*.34,.1,l.h*.32);add(main);slab(3,l.h*.58,l.w*.77,l.h*.68,'#626f69');
 if(l.type==='barracks'){const hangar=asset('industrial/building-b',l.w*.35,l.h*.3);hangar.position.set(l.w*.65,.1,l.h*.66);add(hangar);for(let i=0;i<3;i++){slab(3,4,3+i*4,l.h*.78,'#7a8676');add(line([{x:1.6+i*4,y:l.h*.65},{x:1.6+i*4,y:l.h*.91},{x:4.4+i*4,y:l.h*.91}],'#d8d7b7'));}add(box(.15,7,.15,'#a8b7a2',l.w*.78,.1,3));add(box(2,.9,.06,'#4f796c',l.w*.78+1,5.9,3));}
 if(l.type==='academy'){slab(l.w*.4,l.h*.27,l.w*.32,l.h*.77,'#6b8063');for(let i=0;i<5;i++)add(box(.18,1,.18,'#baab7c',3+i*1.3,.1,l.h*.8));add(box(l.w*.36,.08,.12,'#ccc5a8',l.w*.33,.12,l.h*.67));}
 if(l.type==='securitypost'){add(box(2.2,5,2.2,'#617b72',l.w*.7,.1,3));add(box(3,.2,3,'#a8b7a8',l.w*.7,5.1,3));const radar=new THREE.Mesh(new THREE.SphereGeometry(1.1,16,8,0,Math.PI*2,0,Math.PI/2),mat('#c1cbb6'));radar.rotation.z=Math.PI/3;radar.position.set(l.w*.7,6,3);add(radar);add(box(3,.12,.2,'#dfcfad',l.w*.77,1.1,l.h-1));}
 if(l.type==='detention'){for(let i=0;i<3;i++){add(box(2.1,2.2,3,'#a7afa0',3+i*3,.1,l.h*.7));for(const x of [-.5,0,.5])add(box(.045,.8,.07,'#4b5c55',3+i*3+x,1.1,l.h*.7+1.55));}add(box(1.4,3.5,1.4,'#677e71',l.w-1.4,.1,1.4));}
 const sign=label(globalThis.Bayfront.CAT[l.type].name,'#e1e5c4',Math.min(12,l.w*.7));sign.position.set(l.w/2,5.2,l.h*.3);add(sign);return g;
}
