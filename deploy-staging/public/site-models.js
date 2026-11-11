import {facilityModel} from './facility-models.js';
import * as THREE from 'three';
const mat=(c,metalness=0,roughness=.75)=>new THREE.MeshStandardMaterial({color:c,metalness,roughness});
function cylinder(r,h,c,x,y,z){const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,20),mat(c));m.position.set(x,y+h/2,z);return m;}
function pipe(points,r=.12,c='#a2b8ae'){return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),24,r,8,false),mat(c,.4,.45));}
// 純顯示層合批：把靜態群組內同材質網格合併為單一 draw call。
// 只重組既有幾何／材質／變換資料（單材質網格會忽略 geometry.groups，合併前後渲染範圍一致），像素與模擬狀態皆不變。
function mergeMatKey(mt){
  if(mt&&mt.isMeshStandardMaterial&&!mt.map&&!mt.normalMap&&!mt.roughnessMap&&!mt.metalnessMap&&!mt.alphaMap&&!mt.emissiveMap&&!mt.lightMap&&!mt.aoMap&&!mt.bumpMap)
    return 's|'+mt.color.getHex()+'|'+mt.metalness+'|'+mt.roughness+'|'+mt.emissive.getHex()+'|'+mt.emissiveIntensity+'|'+mt.transparent+'|'+mt.opacity+'|'+mt.alphaTest+'|'+mt.side+'|'+mt.depthWrite+'|'+mt.flatShading+'|'+mt.vertexColors;
  return 'u|'+(mt?mt.uuid:'x');
}
export function mergeStatic(group,skipNode){
  const skips=skipNode?(Array.isArray(skipNode)?skipNode:[skipNode]):null;
  const found=[];group.traverse(o=>{if(o.isMesh&&!o.isInstancedMesh&&o.visible!==false){let hidden=false;for(let p=o;p&&p!==group;p=p.parent)if(p.visible===false){hidden=true;break;}if(hidden)return;if(skips)for(let p=o;p&&p!==group;p=p.parent)if(skips.includes(p))return;found.push(o);}});
  if(found.length<2)return 0;
  group.updateMatrixWorld(true);
  const rel=new THREE.Matrix4().copy(group.matrixWorld).invert(),tmp=new THREE.Matrix4(),nrm=new THREE.Matrix3(),v=new THREE.Vector3();
  const buckets=new Map();
  for(const m of found){
    const g0=m.geometry,mt=m.material;
    if(!g0||!mt||Array.isArray(mt)||m.isSkinnedMesh)continue;
    if(g0.morphAttributes&&Object.keys(g0.morphAttributes).length)continue;
    const names=Object.keys(g0.attributes).sort();let ok=names.includes('position');
    for(const n of names){const a=g0.attributes[n];if(a.isInterleavedBufferAttribute||!ArrayBuffer.isView(a.array)||a.array.BYTES_PER_ELEMENT!==4){ok=false;break;}}
    if(!ok)continue;
    tmp.copy(rel).multiply(m.matrixWorld);
    const k=mergeMatKey(mt)+'|'+m.castShadow+'|'+m.receiveShadow+'|'+(m.renderOrder||0)+'|'+names.map(n=>n+':'+g0.attributes[n].itemSize).join(',')+'|'+(g0.index?'i':'n');
    let b=buckets.get(k);if(!b){b={mat:mt,list:[]};buckets.set(k,b);}
    b.list.push({m,g:g0,mtx:tmp.clone()});
  }
  const concat=list=>{
    const names=Object.keys(list[0].g.attributes).sort(),useIdx=!!list[0].g.index;
    const total=list.reduce((a,e)=>a+e.g.attributes.position.count,0);
    const merged=new THREE.BufferGeometry(),dst={};
    for(const n of names)dst[n]=new Float32Array(total*list[0].g.attributes[n].itemSize);
    let col=null;if(list[0].bake)col=new Float32Array(total*3);
    let idx=null,ioff=0,voff=0;
    if(useIdx)idx=new Uint32Array(list.reduce((a,e)=>a+(e.g.index?e.g.index.count:0),0));
    for(const e of list){
      const g=e.g;nrm.getNormalMatrix(e.mtx);
      for(const n of names){
        const attr=g.attributes[n],sz=attr.itemSize,out=dst[n];
        if(n==='position'||n==='normal'||n==='tangent'){
          for(let i=0;i<attr.count;i++){
            v.fromBufferAttribute(attr,i);
            if(n==='position')v.applyMatrix4(e.mtx);else v.applyMatrix3(nrm).normalize();
            out[(voff+i)*sz]=v.x;out[(voff+i)*sz+1]=v.y;if(sz>2)out[(voff+i)*sz+2]=v.z;if(n==='tangent'&&sz>3)out[(voff+i)*sz+3]=attr.getW(i);
          }
        }else out.set(attr.array,voff*sz);
      }
      if(col){const c=e.m.material.color;for(let i=0;i<g.attributes.position.count;i++){col[(voff+i)*3]=c.r;col[(voff+i)*3+1]=c.g;col[(voff+i)*3+2]=c.b;}}
      if(useIdx&&g.index){const si=g.index.array;for(let i=0;i<si.length;i++)idx[ioff+i]=si[i]+voff;ioff+=si.length;}
      voff+=g.attributes.position.count;
    }
    for(const n of names)merged.setAttribute(n,new THREE.BufferAttribute(dst[n],list[0].g.attributes[n].itemSize));
    if(col)merged.setAttribute('color',new THREE.BufferAttribute(col,3));
    if(useIdx)merged.setIndex(new THREE.BufferAttribute(idx,1));
    merged.computeBoundingSphere();
    return merged;
  };
  const emit=(list,material)=>{
    const mesh=new THREE.Mesh(concat(list),material);
    mesh.castShadow=!!list[0].m.castShadow;mesh.receiveShadow=!!list[0].m.receiveShadow;mesh.renderOrder=list[0].m.renderOrder||0;
    for(const e of list){if(e.m.parent)e.m.parent.remove(e.m);}
    group.add(mesh);
  };
  let done=0;const used=new Set();
  for(const b of buckets.values()){
    if(b.list.length<2)continue;
    emit(b.list,b.mat);for(const e of b.list)used.add(e.m);done+=b.list.length-1;
  }
  const bakedCache=mergeStatic._baked||(mergeStatic._baked=new Map());
  const bakeBuckets=new Map();
  for(const m of found){
    if(used.has(m))continue;
    const g0=m.geometry,mt=m.material;
    if(!g0||!mt||!mt.isMeshStandardMaterial||Array.isArray(mt)||mt.transparent||mt.opacity!==1||mt.alphaTest!==0||mt.vertexColors)continue;
    if(mt.emissive&&(mt.emissive.getHex()!==0))continue;
    if(mt.normalMap||mt.roughnessMap||mt.metalnessMap||mt.alphaMap||mt.emissiveMap||mt.lightMap||mt.aoMap||mt.bumpMap)continue;
    const names=Object.keys(g0.attributes).sort();
    if(names.includes('color')||!names.includes('position')||!names.includes('normal'))continue;
    let ok=true;
    for(const n of names){if(n!=='position'&&n!=='normal'&&n!=='uv'&&n!=='tangent'){ok=false;break;}}
    for(const n of names){const a=g0.attributes[n];if(a.isInterleavedBufferAttribute||!ArrayBuffer.isView(a.array)||a.array.BYTES_PER_ELEMENT!==4){ok=false;break;}}
    if(!ok)continue;
    const k='bake|'+(mt.map?mt.map.uuid:'nomap')+'|'+mt.metalness+'|'+mt.roughness+'|'+mt.side+'|'+mt.flatShading+'|'+m.castShadow+'|'+m.receiveShadow+'|'+(m.renderOrder||0)+'|'+names.map(n=>n+':'+g0.attributes[n].itemSize).join(',')+'|'+(g0.index?'i':'n');
    let b=bakeBuckets.get(k);if(!b){b={mat:mt,list:[]};bakeBuckets.set(k,b);}
    b.list.push({m,g:g0,mtx:tmp.copy(rel).multiply(m.matrixWorld).clone(),bake:true});
  }
  for(const b of bakeBuckets.values()){
    if(b.list.length<2)continue;
    let material;
    if(b.mat.map){material=b.mat.clone();material.vertexColors=true;}
    else{const ck=b.mat.roughness+'|'+b.mat.metalness+'|'+b.mat.side+'|'+b.mat.flatShading;material=bakedCache.get(ck);if(!material){material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:b.mat.roughness,metalness:b.mat.metalness,side:b.mat.side,flatShading:b.mat.flatShading});material.userData.shared=true;bakedCache.set(ck,material);}}
    emit(b.list,material);done+=b.list.length-1;
  }
  return done;
}
export function buildSite(l,H){if(l.type==='riverport'||l.type==='navalbase'){
 const {box,plane,label}=H,g=new THREE.Group(),naval=l.type==='navalbase';
 const deck=plane(l.w,13,'#9d9c91',.12);deck.position.set(l.w/2,.12,-6);g.add(deck);
 for(const x of [1,l.w-1])g.add(box(.35,1.4,.35,'#495351',x,.45,-11));
 g.add(box(l.w*.62,3.2,4.8,naval?'#67786c':'#b59d78',l.w/2,1.6,5));
 g.add(box(l.w*.66,.25,5.1,'#405955',l.w/2,3.34,5));
 for(const x of [l.w*.22,l.w*.78]){
  g.add(box(.4,5.4,.4,'#727e77',x,2.6,-3));
  g.add(box(4,.27,.27,'#727e77',x,5.1,-3));
  g.add(box(.18,2,.18,'#434e4a',x+1.8,4.2,-3));
 }
 const name=label(naval?'海軍基地':'河運貿易港','#d5e8e1',5);
 name.position.set(l.w/2,4.2,5);g.add(name);
 return g;
 }const facility=facilityModel(l,H);if(facility){mergeStatic(facility,facility.userData.serviceGate&&facility.userData.serviceGate.mesh);return facility;}const {asset,box,plane,line,tree,label}=H,g=new THREE.Group(),add=(x)=>{g.add(x);return x},slab=(w,d,x,z,c='#929e93')=>{const p=plane(w,d,c,.075);p.position.set(x,.075,z);add(p);return p;},sign=t=>{const s=label(t,'#deebcb',Math.min(11,l.w*.7));s.position.set(l.w/2,4,l.h-1);add(s);};
if(l.type==='parking'&&l.layoutVersion===2){const p=globalThis.BayfrontSites.parkingLayout(l.w,l.h,l);slab(l.w-.2,l.h-.2,l.w/2,l.h/2,'#596662');for(const lane of p.lanes){add(line([{x:p.left,y:lane.y},{x:p.right,y:lane.y}],'#9cae96',.09));for(const x of [l.w*.35,l.w*.65]){const arrow=line([{x:x-.7,y:lane.y-.35},{x:x+.7,y:lane.y},{x:x-.7,y:lane.y+.35}],'#e7e2bd',.1);add(arrow);}}for(const s of p.slots){const group=new THREE.Group();group.position.set(s.x,.09,s.y);group.rotation.y=s.heading;const w=s.width/2,d=s.depth/2;const geo=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-w,0,d),new THREE.Vector3(-w,0,-d),new THREE.Vector3(w,0,-d),new THREE.Vector3(w,0,d)]);group.add(new THREE.Line(geo,new THREE.LineBasicMaterial({color:s.accessible?'#9dc8da':'#e4e4cf'})));if(s.accessible){const mark=plane(s.width*.7,s.depth*.7,'#4f8394',.005);group.add(mark);}g.add(group);}for(const x of [.7,l.w-.7]){slab(1.2,l.h-1,x,l.h/2,'#c8c9ae');for(let z=3;z<l.h-2;z+=9){add(tree(x,z,1.4));add(box(.08,3,.08,'#5d7669',x,.1,z+2));add(box(.7,.1,.35,'#d9deb9',x,3,z+2));}}if(l.style==='green')for(let i=0;i<p.lanes.length-1;i++){const z=(p.lanes[i].y+p.lanes[i+1].y)/2;for(let x=10;x<l.w-8;x+=7)add(tree(x,z,1.2));}sign('P · '+p.slots.length+' 位 · '+{dense:'多排雙向',green:'綠化街區',angled:'斜列單行'}[l.style]);mergeStatic(g);return g;}
if(['park','bigpark'].includes(l.type)&&l.layoutVersion===2){slab(l.w-.1,l.h-.1,l.w/2,l.h/2,'#8fae78');slab(1.5,l.h,l.w/2,l.h/2,'#cdc9ad');slab(l.w,1.5,l.w/2,l.h/2,'#cdc9ad');if(l.style==='promenade'){slab(2,l.h,l.w*.25,l.h/2,'#c7c6ae');slab(2,l.h,l.w*.75,l.h/2,'#c7c6ae');}for(let x=2;x<l.w-1;x+=4)for(let z=2;z<l.h-1;z+=4)if(Math.abs(x-l.w/2)>2&&Math.abs(z-l.h/2)>2)add(tree(x,z,1.4+(l.id+x+z)%3*.25));for(const x of [l.w/2-2,l.w/2+2])for(const z of [l.h*.25,l.h*.75]){add(box(1.5,.18,.5,'#b29667',x,.45,z));for(const side of [-.55,.55])add(box(.08,.5,.35,'#526b5b',x+side,.07,z));}const play=slab(4,4,l.w*.25,l.h*.25,'#b4a67e');add(box(.14,1.7,.14,'#9e8d61',l.w*.25-1,.1,l.h*.25));add(box(.14,1.7,.14,'#9e8d61',l.w*.25+1,.1,l.h*.25));add(box(2.2,.12,.2,'#d1b07b',l.w*.25,1.8,l.h*.25));sign('公園 · '+(l.w*1.5)+' × '+(l.h*1.5)+' m');mergeStatic(g);return g;}
if(['farm','orchard','livestock'].includes(l.type)){slab(l.w-.1,l.h-.1,l.w/2,l.h/2,'#9baa73');for(const r of l.bodyRects||[]){const b=asset('industrial/building-b',r.w,r.h);b.position.set(r.x+r.w/2,.1,r.y+r.h/2);add(b);}add(cylinder(1.4,5,'#c0bba5',l.w-4,.1,5));for(const x of [.2,l.w-.2]){add(box(.12,.8,l.h-2,'#ab9d7b',x,.1,l.h/2));for(let z=2;z<l.h-1;z+=3)add(box(.2,1,.2,'#8f8468',x,.05,z));}add(box(l.w,.5,.12,'#ab9d7b',l.w/2,.1,.2));const crops=new THREE.Group();g.add(crops);g.userData.crops=crops;const manifest=[];for(const plot of l.farm?.plots||[]){const bed=slab(6,5,plot.x,plot.y,'#8b7457');const growth=new THREE.Group();growth.position.set(plot.x,.12,plot.y);for(let x=-2.3;x<=2.3;x+=1.15)for(let z=-1.6;z<=1.6;z+=1.1){if(l.type==='orchard'){const t=tree(x,z,1.25);growth.add(t);const fruit=new THREE.Mesh(new THREE.SphereGeometry(.12,6,4),mat('#d7954f'));fruit.position.set(x,.8,z+.2);growth.add(fruit);}else{const stalk=new THREE.Mesh(new THREE.ConeGeometry(.22,1,5),mat('#a2b85e'));stalk.position.set(x,.5,z);growth.add(stalk);}}crops.add(growth);manifest.push({id:plot.id,mesh:growth});}for(const e of manifest)mergeStatic(e.mesh);g.userData.cropMeshes=manifest;if(l.type==='livestock'){for(const z of [12,21]){add(box(l.w-5,.12,.12,'#d2c29a',l.w/2,.8,z));add(box(.12,.9,9,'#d2c29a',2,.1,z+3));}add(box(3,.5,1,'#a4afb1',l.w-7,.12,18));add(box(3,.5,1,'#a4afb1',5,.12,18));}sign({farm:'作物農場',orchard:'果園',livestock:'動物農場'}[l.type]);if(l.type==='livestock')mergeStatic(g);return g;}
if(l.type==='market'){slab(l.w-.1,l.h-.1,l.w/2,l.h/2,'#b3a894');for(const r of l.bodyRects||[]){const m=asset('industrial/building-b',r.w,r.h);m.position.set(r.x+r.w/2,.1,r.y+r.h/2);add(m);}for(let i=0;i<3;i++){const x=l.w*.3+i*l.w*.2,z=l.h*.66;add(box(3.2,.85,1.7,'#c9bfa2',x,.42,z));add(box(3.7,.16,2.1,'#c2604f',x,1.4,z));for(const dx of [-1.4,1.4])add(cylinder(.07,1.35,'#8d8677',x+dx,.68,z));}for(let i=0;i<5;i++)add(box(1.05,1.05,1.05,['#a8b58c','#c3a877','#9fb0a8'][i%3],l.w*.22+i*1.5,.6,l.h*.85));add(box(2.4,1.2,2,'#8f9b7c',l.w-3,.7,2.4));sign('市場 · 生鮮與餐點');mergeStatic(g);return g;}
if(l.type==='harbor'){slab(l.w-.1,l.h-.1,l.w/2,l.h/2,'#8a9995');for(const r of l.bodyRects||[]){const m=asset('industrial/building-d',r.w,r.h);m.position.set(r.x+r.w/2,.1,r.y+r.h/2);add(m);}slab(l.w,6,l.w/2,-3,'#b6b7a8');for(let x=1;x<l.w;x+=4){add(cylinder(.16,.45,'#526c68',x,.1,-5));add(box(.4,2,.6,'#4c5d58',x,-1.8,-5.8));}for(const x of [l.w/2-3,l.w/2+3])for(const z of [-1,5])add(box(.4,10,.4,'#cab171',x,.05,z));for(const x of [l.w/2-3,l.w/2+3]){add(box(.35,.4,39,'#d2b879',x,10,-4));for(let z=-22;z<14;z+=3)add(pipe([[x,10,z],[x,12,z+1.5],[x,10,z+3]],.1,'#d4ba78'));}add(box(6.5,.4,1,'#d2b879',l.w/2,10,-2));const hook=new THREE.Group();const crate=box(2.8,1.6,4,'#8d9d91',0,0,0);hook.add(crate);hook.add(box(3.2,.15,4.3,'#d4b66b',0,1.65,0));g.add(hook);g.userData.craneHook=hook;hook.visible=false;for(let row=0;row<3;row++)for(let i=0;i<5;i++){const cx=4+i*4.2,cz=8+row*3.4;add(box(3.6,1.3,2.6,['#8d9d91','#b0894f','#7d94a3'][(row+i)%3],cx,.75,cz));add(box(3.7,.14,2.7,'#c9c2a4',cx,1.45,cz));}add(box(l.w*.9,.5,1.2,'#6f7f78',l.w/2,.3,l.h-1.2));for(let x=3;x<l.w-2;x+=7)add(cylinder(.22,.6,'#5c6e68',x,.1,-6.5));const stockGroup=new THREE.Group();g.add(stockGroup);g.userData.portStock=stockGroup;sign('沿岸貨運港 · 倉儲／岸吊');return g;}
if(l.type==='com'){slab(l.w-.1,l.h-.1,l.w/2,l.h/2,'#b7b3a4');const mw=Math.min(8,l.w*.5);add(box(mw,3.2,l.h*.4,'#d8d4c2',l.w/2,.12,l.h*.55));add(box(l.w*.42,3.2,l.h*.34,'#cfd6d2',l.w/2,.12,l.h*.28));add(box(l.w*.44,.3,l.h*.36,'#5d7d8c',l.w/2,3.4,l.h*.28));for(let i=0;i<4;i++)add(box(1.1,1.5,.08,'#e8f0f2',l.w*.32+i*1.2,1.6,l.h*.28+l.h*.17));add(box(l.w*.5,.16,1.4,'#c2604f',l.w/2,2.6,l.h*.62));for(const dx of [-l.w*.22,l.w*.22])add(box(.08,2.5,.08,'#6d7c72',l.w/2+dx,.12,l.h*.62));add(box(1.8,1,.06,'#2f4d6b',l.w/2,1.2,l.h*.62+.72));sign('零售商店 · 臨街騎樓');mergeStatic(g);return g;}
if(l.type==='food'){slab(l.w-.1,l.h-.1,l.w/2,l.h/2,'#c2b49b');add(box(l.w*.5,2.8,l.h*.4,'#e3d9c2',l.w/2,.12,l.h*.3));add(box(l.w*.54,.5,l.h*.44,'#a8432f',l.w/2,3,l.h*.3));for(let i=0;i<3;i++)add(box(1.2,1,.07,'#f2e8c8',l.w*.32+i*1.6,1.5,l.h*.3+l.h*.2));for(const tx of [l.w*.25,l.w*.75]){add(box(1.1,1.1,1.1,'#8a9a7c',tx,.6,l.h*.78));add(box(1.3,.1,1.3,'#e8e4cf',tx,1.2,l.h*.78));}add(box(.9,1.6,.9,'#6d7c72',l.w-1.5,.12,1.5));sign('餐飲商店 · 外擺座位');mergeStatic(g);return g;}
if(l.type==='entertainment'){slab(l.w-.1,l.h-.1,l.w/2,l.h/2,'#a89aa0');add(box(l.w*.6,4.2,l.h*.5,'#3d3a4e',l.w/2,.12,l.h*.32));add(box(l.w*.64,.6,l.h*.54,'#c9a44a',l.w/2,4.4,l.h*.32));for(let i=0;i<6;i++)add(box(.4,.4,.08,i%2?'#e8e4cf':'#c25e4a',l.w*.28+i*.9,3.2,l.h*.32+l.h*.25));add(box(2.4,1.8,.3,'#2f2c3e',l.w/2,.8,l.h*.62));add(box(l.w*.3,.14,.5,'#e8c86b',l.w/2,2.9,l.h*.6));sign('娛樂商業 · 霓虹招牌');mergeStatic(g);return g;}
if(l.type==='office'){slab(l.w-.1,l.h-.1,l.w/2,l.h/2,'#b0b6b2');const tw=Math.min(7,l.w*.34);add(box(tw,Math.min(9,l.h*.55),l.h*.4,'#c8d2d6',l.w/2,.12,l.h*.3));for(let lv=0;lv<4;lv++)add(box(tw+.1,.5,l.h*.42,'#3d5d6b',l.w/2,1.6+lv*1.5,l.h*.3));add(box(tw*.5,1.2,.4,'#e8e4cf',l.w/2,Math.min(9,l.h*.55)+.6,l.h*.3));add(box(1.4,2,.1,'#41626a',l.w/2,.14,l.h*.52));sign('辦公大樓 · 玻璃帷幕');mergeStatic(g);return g;}
if(l.type==='autofactory'||l.type==='cardealer'){slab(l.w-.1,l.h-.1,l.w/2,l.h/2,'#9aa0a4');add(box(l.w*.6,3, l.h*.5,'#c9cfd4',l.w/2,.12,l.h*.35));add(box(l.w*.62,.4,l.h*.52,'#4a6b8a',l.w/2,3.2,l.h*.35));for(let i=0;i<3;i++)add(box(2.2,1.6,.12,'#7fa0b5',l.w*.25+i*2.6,1,l.h*.62));add(box(3,.2,2,'#e8c86b',l.w*.5,3.6,l.h*.35));sign(l.type==='autofactory'?'汽車製造廠 · 組裝線':'汽車商場 · 展示間');mergeStatic(g);return g;}
if(l.type==='gateway'){slab(l.w-.1,l.h-.1,l.w/2,l.h/2,'#b9b6a1');add(box(l.w*.7,.5,l.h*.2,'#8f9384',l.w/2,.12,l.h*.4));for(const px of [l.w*.2,l.w*.8]){add(box(.5,4,.5,'#6d7c72',px,.12,l.h*.4));add(box(1.4,.3,1,'#c9a44a',px,4.2,l.h*.4));}add(box(l.w*.6,.24,.3,'#3d5d6b',l.w/2,4.4,l.h*.4));sign('城際客運站 · 候車亭');mergeStatic(g);return g;}
if(l.modelVersion===2){slab(l.w-.1,l.h-.1,l.w/2,l.h/2,'#a4ad9f');for(const [index,r]of (l.bodyRects||[]).entries()){const m=asset(index?'industrial/building-b':'industrial/building-d',r.w,r.h);m.position.set(r.x+r.w/2,.08,r.y+r.h/2);add(m);}if(['water','sewage'].includes(l.type)){for(const [x,z,r]of [[l.w*.6,l.h*.65,l.w*.12],[l.w*.81,l.h*.66,l.w*.09]]){add(cylinder(r,1.2,'#a3ada4',x,.08,z));add(cylinder(r*.87,.12,'#789c9c',x,1.3,z));const arm=box(r*1.6,.1,.13,'#c8d0bb',x,1.6,z);add(arm);for(let a=0;a<Math.PI*2;a+=Math.PI/6)add(box(.05,.6,.05,'#657d70',x+Math.cos(a)*r,1.4,z+Math.sin(a)*r));}add(pipe([[l.w*.4,1,l.h*.35],[l.w*.5,1,l.h*.35],[l.w*.5,1,l.h*.65],[l.w*.62,1,l.h*.65]],.18,'#a3bcb5'));for(let x=l.w*.12;x<l.w*.4;x+=1.4)add(box(.8,.8,1.2,'#6f8e86',x,.1,l.h*.7));}else if(['garbage','recycle'].includes(l.type)){for(let x=l.w*.12;x<l.w*.65;x+=3.3){add(box(2.8,1.4,3,'#778d7b',x,.1,l.h*.7));add(box(2.5,.2,2.5,'#b7ab86',x,1.5,l.h*.7));}add(pipe([[l.w*.4,3,l.h*.4],[l.w*.5,3,l.h*.6],[l.w*.65,3,l.h*.6]],.45,'#9bafa3'));}else{for(let x=l.w*.65;x<l.w*.9;x+=2.5){add(cylinder(1.1,3.5,'#a8b5ae',x,.1,l.h*.6));add(pipe([[x,3.5,l.h*.6],[x,3.5,l.h*.45],[l.w*.45,3.5,l.h*.45]],.1));}for(let x=l.w*.12;x<l.w*.5;x+=2.5)add(box(2,1.3,2,'#aa9e7b',x,.1,l.h*.72));}slab(1.3,l.h*.4,l.w/2,l.h*.8,'#d0cbb7');for(const x of [l.w-.8])slab(1.8,l.h*.7,x,l.h*.63,'#8f9c98');sign(globalThis.Bayfront.CAT[l.type]?.name||l.type);mergeStatic(g);return g;}return null;
}
export function animalModel(type){const g=new THREE.Group(),body=new THREE.Mesh(new THREE.SphereGeometry(type==='cow'?.55:.22,12,8),mat(type==='cow'?'#d8d5bc':'#bcaa7c'));body.scale.set(type==='cow'?1:1.2,type==='cow'?.65:1,type==='cow'?1.65:1);body.position.y=type==='cow'?.65:.3;g.add(body);const head=new THREE.Mesh(new THREE.SphereGeometry(type==='cow'?.28:.14,10,8),mat('#b6b497'));head.position.set(0,type==='cow'?.75:.47,type==='cow'?.9:.22);g.add(head);for(const x of [-1,1])for(const z of [-1,1]){const leg=new THREE.Mesh(new THREE.CylinderGeometry(.035,.045,type==='cow'?.45:.18,6),mat('#7c8170'));leg.position.set(x*(type==='cow'?.32:.1),type==='cow'?.23:.1,z*(type==='cow'?.5:.12));g.add(leg);}return g;}
// Bulk carrier: long hatch covers, three deck cranes and an aft bridge instead of container stacks.
export function bulkShipModel(){const g=new THREE.Group(),shape=new THREE.Shape();shape.moveTo(-2.3,-8.4);shape.quadraticCurveTo(-2.2,-10.4,0,-10.9);shape.quadraticCurveTo(2.2,-10.4,2.3,-8.4);shape.lineTo(2.3,7.6);shape.quadraticCurveTo(2.2,9.2,0,9.6);shape.quadraticCurveTo(-2.2,9.2,-2.3,7.6);shape.closePath();const hull=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:1.3,bevelEnabled:true,bevelSize:.1,bevelThickness:.1,bevelSegments:3,steps:1}),mat('#7a5f4c',.15,.72));hull.rotation.x=-Math.PI/2;hull.position.y=-.75;g.add(hull);
 const deck=new THREE.Mesh(new THREE.BoxGeometry(4.3,.2,19.6),mat('#a8ad9c'));deck.position.y=.6;g.add(deck);
 for(let i=0;i<4;i++){const z=-6.4+i*4.2,cover=new THREE.Mesh(new THREE.BoxGeometry(3.5,.5,3.4),mat('#5f6b62',.2,.7));cover.position.set(0,.92,z);g.add(cover);const rail=new THREE.Mesh(new THREE.BoxGeometry(4.1,.1,.12),mat('#c8cbbd'));rail.position.set(0,1.22,z-1.72);g.add(rail);}
 for(const z of [-4.4,.2,4.6]){const mast=new THREE.Mesh(new THREE.CylinderGeometry(.16,.2,3.4,10),mat('#c9cfc1',.3,.5));mast.position.set(-1.75,2.1,z);g.add(mast);const boom=new THREE.Mesh(new THREE.BoxGeometry(.28,.28,4.4),mat('#c9cfc1',.3,.5));boom.position.set(-.5,3.5,z+1.6);boom.rotation.z=.16;boom.rotation.x=-.28;g.add(boom);}
 const bridge=new THREE.Mesh(new THREE.BoxGeometry(3.4,2,2.6),mat('#dfe4d6'));bridge.position.set(0,1.8,6.2);g.add(bridge);const glass=new THREE.Mesh(new THREE.BoxGeometry(3.5,.6,.08),mat('#2b4a53',.2,.3));glass.position.set(0,2.2,7.52);g.add(glass);const funnel=new THREE.Mesh(new THREE.CylinderGeometry(.5,.6,1.8,12),mat('#3d4a44',.3,.6));funnel.position.set(0,3.6,5.1);g.add(funnel);
 g.userData.shipCargo=new THREE.Group();g.userData.shipCargo.position.y=.6;g.add(g.userData.shipCargo);return g;}
// Coastal fishing boat: small hull, wheelhouse, net drum and a boom over the stern.
export function fishingBoatModel(){const g=new THREE.Group(),shape=new THREE.Shape();shape.moveTo(-1.15,-3.1);shape.quadraticCurveTo(-1.1,-3.9,0,-4.2);shape.quadraticCurveTo(1.1,-3.9,1.15,-3.1);shape.lineTo(1.15,2.6);shape.quadraticCurveTo(1.05,3.2,0,3.35);shape.quadraticCurveTo(-1.05,3.2,-1.15,2.6);shape.closePath();const hull=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:.75,bevelEnabled:true,bevelSize:.06,bevelThickness:.06,bevelSegments:2,steps:1}),mat('#dfe3dc',.1,.6));hull.rotation.x=-Math.PI/2;hull.position.y=-.15;g.add(hull);
 const trim=new THREE.Mesh(new THREE.BoxGeometry(2.34,.18,7.5),mat('#3f6f8c',.15,.55));trim.position.y=.6;g.add(trim);const deck=new THREE.Mesh(new THREE.BoxGeometry(2.1,.12,7.2),mat('#b79b74'));deck.position.y=.74;g.add(deck);
 const cabin=new THREE.Mesh(new THREE.BoxGeometry(1.7,.95,1.5),mat('#eef1e8'));cabin.position.set(0,1.26,1.7);g.add(cabin);const glass=new THREE.Mesh(new THREE.BoxGeometry(1.75,.34,.06),mat('#243e46',.2,.3));glass.position.set(0,1.5,2.42);g.add(glass);
 const mast=new THREE.Mesh(new THREE.CylinderGeometry(.06,.07,1.5,8),mat('#c9cfc1'));mast.position.set(0,2.35,.5);g.add(mast);const lamp=new THREE.Mesh(new THREE.SphereGeometry(.16,8,6),mat('#f6e8a3'));lamp.position.set(0,3.1,.5);g.add(lamp);
 const boom=new THREE.Mesh(new THREE.BoxGeometry(.14,.14,3.2),mat('#c9cfc1'));boom.position.set(0,2.1,-1.3);boom.rotation.x=.34;g.add(boom);const net=new THREE.Mesh(new THREE.BoxGeometry(1.5,.5,.8),mat('#3f6a52',.05,.85));net.position.set(0,1.1,-2.5);g.add(net);const drum=new THREE.Mesh(new THREE.CylinderGeometry(.24,.24,1.4,12),mat('#8b8f86',.3,.5));drum.rotation.z=Math.PI/2;drum.position.set(0,.92,-1);g.add(drum);
 for(const side of [-1,1]){const fender=new THREE.Mesh(new THREE.CylinderGeometry(.14,.14,2.6,10),mat('#2f3a3c'));fender.rotation.x=Math.PI/2;fender.position.set(side*1.14,.48,-.4);g.add(fender);}
 g.userData.originalModel='Bayfront coastal fishing boat';return g;}
export function cargoShipModel(){const g=new THREE.Group(),shape=new THREE.Shape();shape.moveTo(-2.3,-7);shape.quadraticCurveTo(-2.2,-9,0,-9.5);shape.quadraticCurveTo(2.2,-9,2.3,-7);shape.lineTo(2.3,7);shape.quadraticCurveTo(2.2,9,0,9.5);shape.quadraticCurveTo(-2.2,9,-2.3,7);shape.closePath();const hull=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:1.2,bevelEnabled:true,bevelSize:.12,bevelThickness:.12,bevelSegments:3,steps:1}),mat('#4c6c66',.2,.6));hull.rotation.x=-Math.PI/2;hull.position.y=-.7;g.add(hull);const deck=new THREE.Mesh(new THREE.BoxGeometry(4.3,.2,15),mat('#b1b6a6'));deck.position.y=.55;g.add(deck);const bridge=new THREE.Mesh(new THREE.BoxGeometry(2.7,1.8,2.2),mat('#d2d9c8'));bridge.position.set(0,1.5,-5.6);g.add(bridge);const glass=new THREE.Mesh(new THREE.BoxGeometry(2.8,.5,.08),mat('#294a53',.2,.3));glass.position.set(0,1.9,-4.45);g.add(glass);const funnel=new THREE.Mesh(new THREE.CylinderGeometry(.45,.55,1.6,10),mat('#8a4a3f',.3,.6));funnel.position.set(0,1.6,-7.2);g.add(funnel);const mast=new THREE.Mesh(new THREE.CylinderGeometry(.09,.12,2.6,8),mat('#c9cfc1',.3,.5));mast.position.set(0,1.95,7.6);g.add(mast);const wings=new THREE.Mesh(new THREE.BoxGeometry(5.2,.18,1.2),mat('#d2d9c8'));wings.position.set(0,1.9,-5.6);g.add(wings);g.userData.shipCargo=new THREE.Group();g.add(g.userData.shipCargo);return g;}
