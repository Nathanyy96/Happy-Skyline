import * as THREE from 'three';
// Original city midibus: continuous beveled shell, glazing, doors, mirrors and axles.
export function cityBus(tint){
 const g=new THREE.Group(),doors=[],mat=c=>new THREE.MeshStandardMaterial({color:c,roughness:.52});
 const white=mat('#dce5dc'),green=mat(tint||'#3d8d79'),glass=mat('#203c48'),rubber=mat('#263033'),metal=mat('#a9b9b4');
 const add=(w,h,d,m,x,y,z)=>{const q=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);q.position.set(x,y,z);g.add(q);return q;};
 const shell=new THREE.Shape();shell.moveTo(-.66,0);shell.lineTo(.66,0);shell.quadraticCurveTo(.79,0,.79,.14);shell.lineTo(.79,1.58);shell.quadraticCurveTo(.79,1.76,.60,1.76);shell.lineTo(-.60,1.76);shell.quadraticCurveTo(-.79,1.76,-.79,1.58);shell.lineTo(-.79,.14);shell.quadraticCurveTo(-.79,0,-.66,0);
 const body=new THREE.Mesh(new THREE.ExtrudeGeometry(shell,{depth:6.1,steps:1,bevelEnabled:true,bevelSegments:3,bevelSize:.06,bevelThickness:.09}),white);body.position.set(0,.38,-3.05);g.add(body);
 add(1.74,.38,6.1,green,0,.74,0);add(1.52,.10,6.15,metal,0,.39,0);
 for(const side of [-1,1]){for(let i=0;i<6;i++){const z=-2.45+i*.91;if(side===-1&&(i===2||i===5))continue;add(.025,.72,.76,glass,side*.872,1.62,z);}for(const z of [-.62,2.2])if(side===-1){add(.03,1.45,.78,glass,-.888,1.23,z);for(const sign of [-1,1]){const panel=new THREE.Group();panel.position.set(-.925,0,z+sign*.18);const lower=new THREE.Mesh(new THREE.BoxGeometry(.04,.63,.35),green);lower.position.set(0,.84,0);panel.add(lower);const window=new THREE.Mesh(new THREE.BoxGeometry(.045,.76,.32),glass);window.position.set(0,1.55,0);panel.add(window);const frame=new THREE.Mesh(new THREE.BoxGeometry(.055,1.42,.025),metal);frame.position.set(0,1.23,sign*.16);panel.add(frame);g.add(panel);doors.push({mesh:panel,closedZ:panel.position.z,sign});}}add(.025,.035,5.95,metal,side*.884,1.16,0);}
 add(1.39,.80,.035,glass,0,1.60,3.15);add(.045,.8,.045,metal,0,1.60,3.19);add(1.35,.67,.035,glass,0,1.62,-3.15);
 const wheels=[];for(const side of [-1,1])for(const z of [-1.95,1.88]){const wheel=new THREE.Mesh(new THREE.CylinderGeometry(.36,.36,.18,16),rubber);wheel.rotation.z=Math.PI/2;wheel.position.set(side*.86,.38,z);g.add(wheel);const hub=new THREE.Mesh(new THREE.CylinderGeometry(.17,.17,.185,12),metal);hub.rotation.z=Math.PI/2;hub.position.copy(wheel.position);g.add(hub);wheels.push(wheel);}
 const lamp=mat('#f6e8a3'),red=mat('#c86652');for(const x of [-.58,.58]){add(.22,.14,.06,lamp,x,.82,3.18);add(.16,.21,.06,red,x,.82,-3.18);add(.12,.12,.23,metal,x*1.48,1.90,3);}
 add(1.05,.19,.045,glass,0,2.03,3.18);for(let i=0;i<3;i++)add(.9,.10,.65,metal,0,2.19,-1.4+i*1.3);
 g.userData.wheels=wheels;g.userData.doors=doors;g.userData.originalModel='City sky midibus';return g;
}
