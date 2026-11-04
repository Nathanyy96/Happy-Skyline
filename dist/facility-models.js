import * as THREE from 'three';
// One model builder per building family: factories, utilities and civic halls no longer
// share the same box-with-windows silhouette.
const material=(color,metalness=0)=>new THREE.MeshStandardMaterial({color,metalness,roughness:.7});
const CIVIC=['police','fire','clinic','hospital','rescue','busdepot','hall','school','highschool','university','bank','memorial'];
const WALLS={ind:'#a8b7ae',foodfactory:'#c9cdbd',heavy:'#9ba49a',tech:'#b9c8cd',power:'#a3ada8',water:'#aabcb7',sewage:'#a4b3aa',garbage:'#a49c86',recycle:'#9fae95',maintenance:'#a9b2a4'};
const ACCENT={police:'#507e95',fire:'#b45843',clinic:'#669f91',hospital:'#669f91',rescue:'#c29451',busdepot:'#7f9d61',water:'#719eaa',sewage:'#78968a',recycle:'#6a956f',garbage:'#a18a63',tech:'#769bb0',power:'#71838f',heavy:'#8c7466',foodfactory:'#b7a06a',ind:'#8b9c91'};
export function facilityModel(l,H){
 if(l.modelVersion!==3)return null;
 const type=l.type;
 if(type==='hall')return hallModel(l,H);
 const layout=globalThis.BayfrontFacilities.layout(l),{box,plane,line,label,tree}=H,g=new THREE.Group(),add=m=>(g.add(m),m),w=l.w,h=l.h;
 if(!layout)return null;
 const civic=CIVIC.includes(type),accent=ACCENT[type]||'#8b9c91',wall=WALLS[type]||(civic?'#cbd0bf':'#a8b7ae');
 const slab=(bw,bh,x,z,color,y=.1)=>{const p=plane(bw,bh,color,y);p.position.set(x,y,z);return add(p);};
 function tank(x,z,r,height,color='#afbcb4',water=false){const a=new THREE.Mesh(new THREE.CylinderGeometry(r,r,height,24),material(color,.2));a.position.set(x,height/2+.13,z);add(a);const rim=new THREE.Mesh(new THREE.TorusGeometry(r,.055,6,28),material('#d3d7c8',.3));rim.rotation.x=Math.PI/2;rim.position.set(x,height+.15,z);add(rim);if(water){const p=new THREE.Mesh(new THREE.CircleGeometry(r*.9,24),material('#6d9d9f'));p.rotation.x=-Math.PI/2;p.position.set(x,height+.14,z);add(p);}return a;}
 function tube(points,r=.1,color='#a2bab2'){return add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),20,r,8,false),material(color,.4)));}
 function mark(text,x,z,width=3,y=1.4){const p=label(text,'#e4ebd7',width);p.position.set(x,y,z);return add(p);}
 function chimney(x,z,height,r=.55){add(box(r*2.2,height*.28,r*2.2,'#9e9c8b',x,.12,z));const stack=new THREE.Mesh(new THREE.CylinderGeometry(r*.78,r,height,14),material('#b7b2a2'));stack.position.set(x,height/2+.12,z);add(stack);for(let y=1.4;y<height;y+=1.6){const ring=new THREE.Mesh(new THREE.TorusGeometry(r*.9,.05,5,16),material('#8d8a7c'));ring.rotation.x=Math.PI/2;ring.position.set(x,y,z);add(ring);}const cap=new THREE.Mesh(new THREE.CylinderGeometry(r*.72,r*.82,.3,12),material('#6a6f66'));cap.position.set(x,height+.2,z);add(cap);const plume=new THREE.Mesh(new THREE.SphereGeometry(r*1.3,8,6),material('#d9ded4'));plume.scale.y=.6;plume.position.set(x,height+.6,z);add(plume);return stack;}
 function sawtooth(r){const count=Math.max(2,Math.floor(r.w/2.2));for(let i=0;i<count;i++){const x=r.x+(i+.5)*r.w/count,slant=box(r.w/count*.98,.16,r.h*.44,i%2?'#98a9ab':'#a9b7b4',x,3.45,r.y+r.h*.22);slant.rotation.x=-.55;add(slant);add(box(.08,.7,.08,'#71847d',x,.12,r.y+r.h*.62));}}
 slab(w-.1,h-.1,w/2,h/2,type==='tech'?'#a9b6b0':type==='power'?'#8d9995':civic?'#b4bca9':'#99a69c');
 slab(1.35,h*.28,w/2,h*.86,'#d7d2bc');
 slab(Math.min(2.6,w*.22),h*.47,w-1.4,h*.755,'#75857d');
 for(const r of layout.buildings){
  const height=Math.min(10,1.6+r.levels*1.25),cx=r.x+r.w/2,cz=r.y+r.h/2;
  add(box(r.w,height,r.h,wall,cx,.12,cz));
  add(box(r.w+.12,.18,r.h+.12,'#63796e',cx,height+.12,cz));
  add(box(r.w+.06,.24,r.h+.06,accent,cx,height-.3,cz));
  if(type==='tech'){
   for(let y=1.1;y<height-.4;y+=1.05)add(box(r.w+.09,.8,r.h+.09,'#3d5f6b',cx,y,cz));
   add(box(r.w*.4,1.6,r.h*.36,'#d6d8c8',cx,height+.2,cz));
   add(box(r.w*.28,.5,r.h*.26,'#8fa2a1',cx,height+1.8,cz));
  }else if(type==='ind'||type==='foodfactory'||type==='heavy'){
   for(let y=1.2;y<height-.2;y+=2.1)add(box(r.w+.08,.16,r.h+.08,type==='foodfactory'?'#d3d5c4':'#7c8d84',cx,y,cz));
   if(r.kind==='main'){if(type==='ind'){sawtooth(r);slab(r.w*.6,.9,cx,r.y+r.h+.9,'#8f9a8c');for(const dx of [-r.w*.25,r.w*.25])add(box(.12,1,.12,'#6d7c72',cx+dx,.12,r.y+r.h+.9));}else if(type==='heavy'){for(let x=r.x+.7;x<r.x+r.w-.4;x+=1.9)add(box(.6,.5,.6,'#8b988e',x,height+.3,cz));chimney(r.x+r.w*.22,r.y+r.h*.42,4.6,.45);add(box(r.w*.55,.32,.22,'#413c35',cx,height+.12,cz));}else if(type==='foodfactory'){for(let x=r.x+.7;x<r.x+r.w-.4;x+=1.9)add(box(.6,.5,.6,'#8b988e',x,height+.3,cz));add(box(r.w*.42,1.15,r.h*.42,'#e8e4d4',cx,height+.58,cz));add(box(r.w*.46,.14,r.h*.46,'#7fa08e',cx,height+1.2,cz));}}
  }else{
   for(let level=0;level<r.levels;level++){const y=1.1+level*1.25;for(let x=r.x+.5;x<r.x+r.w-.25;x+=.95){if(level===0&&Math.abs(x-cx)<.65)continue;add(box(Math.min(.6,r.w*.12),.65,.045,'#375d65',x,y,r.y+r.h+.035));add(box(Math.min(.6,r.w*.12),.045,.16,'#e1e0cc',x,y-.05,r.y+r.h+.06));}for(let z=r.y+.5;z<r.y+r.h-.2;z+=1.05)add(box(.045,.65,.6,'#41646a',r.x+r.w+.035,y,z));}
   if(civic||type==='maintenance'){for(let x=r.x+.5;x<r.x+r.w-.25;x+=1.6){add(box(.65,.4,.8,'#a2aaa3',x,height+.3,cz));add(box(.5,.04,.6,'#687c73',x,height+.7,cz));}for(const side of [-1,1])add(box(.06,.3,r.h,'#9eaba1',cx+side*(r.w/2-.06),height+.27,cz));}
  }
  const doorway=Math.min(1.2,r.w*.45);add(box(doorway,1.7,.07,'#355b61',cx,.12,r.y+r.h+.09));
  for(const dx of [-doorway/2,0,doorway/2])add(box(.045,1.75,.09,'#bec9bc',cx+dx,.1,r.y+r.h+.14));
  add(box(doorway+.1,.06,.1,'#bec9bc',cx,1.85,r.y+r.h+.14));
  add(box(doorway+.55,.12,.85,accent,cx,2.05,r.y+r.h+.38));
 }
 const entrance=layout.entrance;
 slab(2.1,.8,entrance.x,entrance.y,'#d2cdb8');
 add(box(2.2,.12,1.4,accent,entrance.x,2.25,entrance.y-.45));
 for(const dx of [-.95,.95])add(box(.08,2.2,.08,'#72877a',entrance.x+dx,.1,entrance.y+.05));
 mark('入口',entrance.x,entrance.y,2.1,2.8);
 for(const e of layout.equipment){
  const cx=e.x+e.w/2,cz=e.y+e.h/2;
  if(e.kind==='clarifier'){const radius=Math.min(e.w,e.h)*.47;tank(cx,cz,radius,1.15,'#b4beb5',true);add(box(radius*1.8,.12,.17,'#cbd0bd',cx,1.55,cz));for(let a=0;a<Math.PI*2;a+=Math.PI/8){const x=cx+Math.cos(a)*radius,z=cz+Math.sin(a)*radius;add(box(.05,.5,.05,'#6a8477',x,1.25,z));}tube([[cx,1,cz],[e.x,1,cz],[e.x,1,e.y]],.12);}
  else if(['filters','screen'].includes(e.kind)){for(let i=0;i<3;i++){const x=e.x+(i+.5)*e.w/3;tank(x,cz,Math.min(e.w/8,e.h*.42),1.8);tube([[x,1.5,cz],[x,1.5,e.y-.5],[w*.4,1.5,e.y-.5]],.09);}}
  else if(e.kind==='containers'){for(let i=0;i<3;i++){const x=e.x+(i+.5)*e.w/3;add(box(e.w/3-.25,1.25,e.h*.8,type==='recycle'?'#638c72':'#8c8471',x,.12,cz));add(box(e.w/3-.18,.1,e.h*.82,'#bac1a9',x,1.38,cz));for(const d of [-.3,.3])add(box(.08,.25,.08,'#63796a',x+d,.02,cz));}}
  else if(e.kind==='baler'){add(box(e.w*.65,1.4,e.h*.7,'#68877b',cx,.12,cz));tube([[e.x,2.3,e.y],[cx,2.3,cz],[cx,1.1,cz]],.24);for(let i=0;i<3;i++)add(box(.4,.4,.5,'#bcac7e',e.x+e.w-.35,.1+i*.43,cz));}
  else if(e.kind==='transformers'){for(let i=0;i<3;i++){const x=e.x+(i+.5)*e.w/3;add(box(e.w/4,1.3,e.h*.7,'#81948c',x,.12,cz));for(let k=0;k<3;k++)tank(x+(k-1)*.3,cz,.09,1.9,'#bac4ba');}for(const z of [e.y,e.y+e.h])add(box(e.w,.8,.05,'#849b89',cx,.15,z));}
  else if(['silos','food-tanks'].includes(e.kind)){for(let i=0;i<3;i++){const x=e.x+(i+.5)*e.w/3,r=Math.min(e.w/8,e.h*.38);tank(x,cz,r,e.kind==='silos'?3.6:2.5);const cap=new THREE.Mesh(new THREE.ConeGeometry(r,.6,20),material('#b8c4ba',.25));cap.position.set(x,e.kind==='silos'?4.03:2.93,cz);add(cap);tube([[x,1.2,cz],[x,1.2,e.y],[e.x,1.2,e.y]],.1);}}
  else if(e.kind==='workshop'){slab(e.w,e.h,cx,cz,'#788a7f');for(const dx of [-e.w*.3,e.w*.3]){add(box(.1,1.8,.1,'#b9b69b',cx+dx,.1,cz));add(box(.7,.12,.3,'#b9b69b',cx+dx,1.8,cz));}}
  else if(e.kind==='loading'){slab(e.w,e.h,cx,cz,'#7c8a7e');for(let x=e.x+.4;x<e.x+e.w;x+=.8)add(line([{x,y:e.y},{x:x+.45,y:e.y+e.h}],'#cec69c',.13));}
  else if(e.kind==='wash'){slab(e.w,e.h,cx,cz,'#8aa79e');for(const x of [e.x,e.x+e.w])add(box(.12,2,.12,'#87a8a2',x,.1,cz));add(box(e.w,.15,.3,'#a3b5a7',cx,2,cz));}
  else{slab(e.w,e.h,cx,cz,'#8ea17d');for(let x=e.x+.7;x<e.x+e.w;x+=1.8)add(tree(x,cz,.8));}
 }
 if(['police','fire','clinic','hospital','rescue','busdepot'].includes(type)){
  const b=layout.vehicleBay,bw=type==='busdepot'?2.8:1.8,bh=type==='busdepot'?6.6:3.2,bz=Math.min(h-bh/2-.15,b.y);
  slab(bw,bh,b.x,bz,'#697e75');
  for(const x of [b.x-bw/2,b.x+bw/2])add(line([{x,y:bz-bh/2},{x,y:bz+bh/2}],'#d7d2ae',.15));
  add(box(bw+.15,.15,bh,accent,b.x,3.1,bz));
  for(const x of [b.x-bw*.45,b.x+bw*.45])add(box(.06,3,.06,'#7a8d7d',x,.1,bz-bh*.45));
  const gate=new THREE.Group();gate.position.set(b.x,2.85,bz+bh/2);gate.add(box(bw,2.4,.08,'#a8b4a5',0,-2.4,0));for(let y=-2.2;y<0;y+=.3)gate.add(box(bw,.025,.025,'#687f71',0,y,.06));add(gate);g.userData.serviceGate={mesh:gate,depotId:l.id};
  mark(type==='busdepot'?'調度車道':type==='rescue'?'拖吊出勤':'出勤車道',b.x,bz,Math.max(1.8,bw),3.6);
 }
 if(['clinic','hospital'].includes(type)){const r=layout.buildings[0],x=r.x+r.w/2,y=3,z=r.y+r.h+.15;add(box(.3,1.1,.08,'#b76453',x,y,z));add(box(.95,.3,.09,'#b76453',x,y+.4,z));if(type==='hospital'){const hx=w*.6,hz=h*.86;add(box(5,.12,5,'#8b9a95',hx,.12,hz));for(let a=0;a<Math.PI*2;a+=Math.PI/2)add(box(.06,.5,2.4,'#e5e2c9',hx+Math.cos(a)*2.4,.2,hz+Math.sin(a)*2.4));mark('H',hx,hz,2,1.9);}}
 if(type==='police'){const r=layout.buildings[0];add(box(.07,3.2,.07,'#7b8d82',r.x+.5,4,r.y+.5));for(const dy of [4.6,5.2,5.8])add(box(.8,.035,.035,'#7b8d82',r.x+.5,dy,r.y+.5));add(box(1.2,.28,.28,'#4a7f9e',w*.5,3.3,h*.06));}
 if(type==='fire'){const r=layout.buildings[1];add(box(.8,5.3,.8,'#ae9d86',r.x+r.w/2,.1,r.y+r.h/2));for(let y=1;y<5;y+=.5)add(box(.65,.035,.07,'#ddd5b9',r.x+r.w/2,y,r.y+r.h/2+.44));add(box(2.4,.3,1,'#b45843',w*.5,2.9,h*.05));}
 if(['school','highschool','university'].includes(type)){
  const yardW=w*.34,yardH=h*.3,yx=w*.24,yz=h*.78;
  slab(yardW,yardH,yx,yz,'#b8a27e');
  add(box(yardW,.08,.1,'#d9cbae',yx,.16,yz-yardH/2));
  add(box(.07,3.4,.07,'#9aa2a0',w*.5,2.1,h*.1));
  add(box(1.1,.55,.05,'#4c7a8e',w*.5+.58,3.9,h*.1));
  if(type==='university'){const tx=w*.5,tz=h*.14;add(box(2.1,8.5,2.1,'#d5d0b9',tx,.12,tz));add(box(2.5,.2,2.5,'#8e9689',tx,8.6,tz));add(box(1.2,.9,.06,'#3f5962',tx,7.3,tz+1.06));add(box(.16,1.2,.16,'#8b968c',tx,9.6,tz));}
  for(const x of [w*.3,w*.5,w*.7])add(box(.4,.09,.4,'#7f8f7c',x,.62,h*.72));
 }
 if(type==='bank'){const cx=w*.5,cz=h*.42;for(const x of [cx-w*.1,cx,cx+w*.1])add(new THREE.Mesh(new THREE.CylinderGeometry(.16,.18,3,12),material('#d6d2bb')),x,1.6,cz-1.2);add(box(w*.28,.3,1.1,'#d6d2bb',cx,3.2,cz-1.2));add(box(1.6,2.4,1.1,'#8b9c92',cx,.12,cz-1.2));}
 if(type==='memorial'){const cx=w*.5,cz=h*.52;add(box(2.2,.5,2.2,'#b9b4a0',cx,.4,cz));add(box(1.3,5.2,1.3,'#d2cdb9',cx,.6,cz));add(box(1.6,.3,1.6,'#8f9789',cx,5.8,cz));mark('紀念',cx,cz,3,6.4);for(const x of [w*.25,w*.75])add(tree(x,h*.3,1.4));}
 if(type==='maintenance'){for(const x of [w*.28,w*.52,w*.76])add(box(2.6,2.2,.12,'#7f908a',x,1.15,h*.1));}
 if(['power','heavy'].includes(type)){
  chimney(w*.14,h*.2,type==='power'?7.4:8.6,.62);chimney(w*.82,h*.16,type==='power'?6.6:7.8,.5);
  if(type==='power'){for(let i=0;i<3;i++){const x=w*.34+i*w*.13;tank(x,h*.72,Math.min(w*.055,1.1),2.3,'#a5b3ae');}add(box(w*.3,.5,.16,'#8c9a92',w*.5,2.2,h*.35));}
  else{const gx=w*.62,gz=h*.6;add(box(4.4,.35,.35,'#b3a384',gx,5.2,gz));for(const dx of [-2.2,2.2])add(box(.2,5,1.5,'#9a9585',gx+dx,.12,gz));add(box(1.6,1.1,1.6,'#8e8c7c',gx,3.4,gz));for(let i=0;i<3;i++)add(box(2.6,.5,2.2,['#8a7d6b','#94836c','#7f746d'][i],w*.18+i*3,.3,h*.86));}
 }
 if(['water','sewage'].includes(type)){add(box(1.2,4.2,1.2,'#93a49c',w*.3,.12,h*.2));tank(w*.3,h*.2,1.25,3.1,'#aab8b1');tube([[w*.3,3.9,h*.2],[w*.3,3.9,h*.55],[w*.55,3.9,h*.55]],.12);}
 if(['garbage','recycle'].includes(type)){add(box(w*.34,.16,h*.5,'#7f8f84',w*.5,2.4,h*.5));for(let i=0;i<4;i++)add(box(.5,.25,.5,'#6f7d72',w*.34+i*w*.1,2.2,h*.5));tank(w*.5,h*.32,1.1,1.4,'#8b9a8c');}
 if(type==='police'){add(box(w*.5,.5,.14,'#3d6a94',w*.5,2.8,h*.99));add(box(1.4,.5,.5,'#d7dee6',w*.2,3.6,h*.5));add(box(.5,.18,.2,'#c14b3e',w*.2,3.95,h*.5));add(box(.5,.18,.2,'#3d6a94',w*.2+.62,3.95,h*.5));add(box(2.2,1.1,.1,'#2f4d6b',w*.5,1,h*.99));for(const x of [w*.3,w*.7])add(box(.9,.06,.5,'#e8e4cf',x,2.6,h*.99));}
 if(type==='fire'){for(const x of [w*.3,w*.5,w*.7]){add(box(1.7,2.1,.12,'#b0422f',x,1.1,h*.99));add(box(1.7,.3,.13,'#e8e4cf',x,2.35,h*.99));}add(box(.9,3.2,.9,'#c9c2ae',w*.85,.12,h*.2));add(box(1.1,.2,1.1,'#8a4a3f',w*.85,3.4,h*.2));mark('119',w*.5,h*.5,2.6,3.4);}
 if(type==='hospital'||type==='clinic'){const s=type==='hospital'?1.4:1;add(box(1.6*s,.5,.1,'#c14b3e',w*.5,4.2,h*.5));add(box(.5*s,1.6,.1,'#c14b3e',w*.5,4.2,h*.5));add(box(3,0.12,3,'#c9c2ae',w*.78,.14,h*.3));mark('H',w*.78,h*.3,2.4,.8);add(box(1.2,1,.06,'#e8f0f2',w*.5,1.4,h*.99));}
 if(type==='school'||type==='highschool'||type==='university'){add(box(w*.3,.3,h*.2,'#b0563f',w*.5,.3,h*.8));for(let i=0;i<4;i++)add(box(.5,.5,.5,['#c25e4a','#4a7fa5','#c9a44a','#5fa06b'][i%4],w*.2+i*1.4,.4,h*.62));add(box(.12,2.6,.12,'#8d9384',w*.5,.12,h*.85));add(box(.9,.55,.04,'#b8564a',w*.5+.5,2.9,h*.85));}
 if(type==='busdepot'){for(const x of [w*.25,w*.5,w*.75]){add(box(2.4,.18,4,'#7fa0b5',x,2.9,h*.45));for(const dx of [-1,1])add(box(.12,2.8,.12,'#6d7c72',x+dx,.12,h*.45));}}
 if(type==='rescue'){add(box(2,.5,.5,'#e0a44a',w*.5,height+.5,h*.5));add(box(.8,.8,.8,'#c9c2ae',w*.2,.5,h*.75));}
 if(type==='bank'){add(box(w*.3,.4,.06,'#8a7a4a',w*.5,3.6,h*.99));mark('$',w*.5,h*.4,2.2,2.6);}
 if(type==='market'){for(let i=0;i<3;i++){const ax=w*.25+i*w*.25;add(box(2.6,.14,1.6,i%2?'#c2604f':'#4a7fa5',ax,2.2,h*.62));for(const dx of [-1.15,1.15])add(box(.07,2.1,.07,'#8d8677',ax+dx,.12,h*.62));}}
 for(const x of [.35,w-.35])add(box(.1,2.4,.1,'#697f70',x,.1,h*.8));
 const title=label(globalThis.Bayfront.CAT[type]?.name||type,'#e3ebd3',Math.min(10,w*.7));title.position.set(w/2,4.4,h*.93);add(title);
 g.userData.layoutVersion=3;return g;
}
// City hall: stepped plaza, six-column portico, dome and a guard booth by the steps.
function hallModel(l,H){
 const {box,plane,line,label,tree}=H,g=new THREE.Group(),add=m=>(g.add(m),m),w=l.w,h=l.h,cx=w/2;
 const slab=(bw,bh,x,z,color,y=.1)=>{const p=plane(bw,bh,color,y);p.position.set(x,y,z);return add(p);};
 const cyl=(r1,r2,height,color,x,y,z,seg=16)=>{const m=new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,height,seg),material(color));m.position.set(x,y+height/2,z);return add(m);};
 slab(w-.1,h-.1,cx,h/2,'#c9c6b1');
 slab(w*.86,h*.68,cx,h*.44,'#b9b6a1',.12);
 for(const x of [w*.08,w*.92])add(box(.35,.5,h*.72,'#a8a691',x,.12,h*.46));
 const mainW=w*.44,mainH=Math.max(4.2,Math.min(5.2,w*.26));
 add(box(mainW,mainH,h*.34,'#dcd9c4',cx,.14,h*.34));
 add(box(mainW+.4,.28,h*.36,'#8f9384',cx,mainH+.14,h*.34));
 add(box(mainW*.34,.9,h*.36,'#cfccb6',cx,mainH+.4,h*.34));
 for(const side of [-1,1]){
  const wx=cx+side*w*.315,ww=w*.2;
  add(box(ww,Math.max(3.1,mainH*.72),h*.26,'#d3d0bb',wx,.14,h*.36));
  add(box(ww+.26,.24,h*.28,'#939785',wx,Math.max(3.1,mainH*.72)+.14,h*.36));
  for(let x=wx-ww*.34;x<wx+ww*.34;x+=1.1)add(box(.5,.8,.06,'#3f5d63',x,2.1,h*.36+h*.13+.03));
  for(let x=wx-ww*.34;x<wx+ww*.34;x+=1.1)add(box(.5,.8,.06,'#3f5d63',x,3.5,h*.36+h*.13+.03));
 }
 const domeY=mainH+.5;
 cyl(w*.055,w*.07,1.1,'#cfccb7',cx,domeY,h*.34,18);
 const dome=new THREE.Mesh(new THREE.SphereGeometry(w*.062,18,12,0,Math.PI*2,0,Math.PI/2),material('#96aa9d',.25));
 dome.position.set(cx,domeY+1.05,h*.34);add(dome);
 cyl(w*.014,w*.014,1.5,'#8a958a',cx,domeY+1.6,h*.34,10);
 const flag=add(box(.95,.55,.04,'#b8564a',cx+.5,domeY+2.6,h*.34));
 flag.rotation.y=.2;
 const pz=h*.55;
 for(let i=0;i<3;i++){const d=h*.05;slab(w*.46-i*.03,d,cx,pz+d/2+i*d,'#d5d1bc',.14+i*.22);}
 for(let i=0;i<6;i++){const x=cx-w*.17+i*w*.068;cyl(.16,.18,3.4,'#e2dfc9',x,1.0,pz-.55,12);add(box(.44,.22,.44,'#cfccb6',x,4.4,pz-.55));add(box(.44,.22,.44,'#cfccb6',x,1.0,pz-.55));}
 add(box(w*.4,.6,1.3,'#e2dfc9',cx,4.6,pz-.5));
 add(box(w*.42,.18,1.42,'#8f9384',cx,5.24,pz-.5));
 const sign=label('市政府','#f2ecd6',Math.min(8,w*.42));sign.position.set(cx,5.6,pz-.48);add(sign);
 add(box(1.9,2.4,.1,'#41626a',cx,.14,pz-.4));
 for(const dx of [-.55,0,.55])add(box(.06,2.45,.12,'#cfccb6',cx+dx,.12,pz-.32));
 const gx=w*.86,gz=pz+.2;
 add(box(1.5,1.7,1.3,'#e5e2cc',gx,.14,gz));
 add(box(1.66,.16,1.46,'#5c7181',gx,1.84,gz));
 add(box(.62,.42,.06,'#3d5866',gx-.38,1.15,gz+.66));
 add(box(.16,.16,.16,'#7fa6bd',gx,2.1,gz));
 add(box(1.5,.1,.1,'#d9d4b8',gx-1.1,.55,gz+.8));
 cyl(.06,.06,1.15,'#8d9384',gx-1.8,.5,gz+.8,8);
 add(box(.55,.18,.12,'#f2ecd6',gx-1.8,1.6,gz+.8));
 for(const x of [w*.1,w*.9])add(tree(x,h*.86,1.5));
 for(const x of [w*.19,w*.81]){cyl(.05,.06,1.5,'#6f8176',x,.7,h*.66,8);add(box(.24,.12,.24,'#ecdfae',x,2.2,h*.66));}
 for(let x=w*.14;x<w*.9;x+=w*.12)if(Math.abs(x-cx)>w*.1)add(box(.7,.4,.5,'#6f9872',x,.4,h*.9));
 add(box(w*.8,.06,.06,'#b2ab90',cx,.2,h*.9));
 g.userData.layoutVersion=3;g.userData.hallGuardBooth={x:gx,y:gz};return g;
}
