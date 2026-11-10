import * as THREE from 'three';
// Low-density homes and high-density blocks share one deterministic style pick so a
// saved city always renders the same house on the same lot.
const HOMES=[
 {key:'suburban/building-type-a',w:4.6,d:5.2,side:'right',garage:true,fence:true,trees:1},
 {key:'suburban/building-type-b',w:5.2,d:4.8,side:'left',garage:true,fence:false,trees:2},
 {key:'suburban/building-type-c',w:4.2,d:5.4,side:'right',garage:false,fence:true,trees:1},
 {key:'suburban/building-type-d',w:5,d:5,side:'left',garage:false,fence:true,trees:2},
 {key:'suburban/building-type-e',w:5.4,d:5.2,side:'right',garage:true,fence:false,trees:1},
 {key:'suburban/building-type-f',w:4.4,d:4.6,side:'left',garage:false,fence:false,trees:2},
 {key:'suburban/building-type-g',w:5,d:5.4,side:'right',garage:false,fence:true,trees:1},
 {key:'suburban/building-type-h',w:4.8,d:4.8,side:'left',garage:true,fence:true,trees:2},
];
const TOWERS=[
 {key:'commercial/building-f',w:.66,d:.6,podium:'#b3b7a8',awnings:2},
 {key:'commercial/building-skyscraper-b',w:.58,d:.5,podium:'#aeb6ab',awnings:1},
 {key:'commercial/building-skyscraper-a',w:.7,d:.46,podium:'#b8b9aa',awnings:3},
];
const TRIM=['#c9d6bf','#d8cfae','#c8b6a0','#b9c9d2','#d6c7b8'];
const pickup=(list,l,salt=0)=>list[(Math.abs(Math.round(l.id)*7+Math.round(l.x)*3+Math.round(l.y)*5)+salt)%list.length];
export function residenceStyle(l){return l.type==='highres'?pickup(TOWERS,l):pickup(HOMES,l);}
function path(g,H,width,depth,x,z,color='#d7d0bb'){const p=H.plane(width,depth,color,.09);p.position.set(x,.09,z);g.add(p);}
function lamp(g,H,x,z){const {box}=H;g.add(box(.07,1.3,.07,'#6d7f74',x,.1,z));g.add(box(.24,.1,.24,'#eadfb4',x,1.4,z));}
export function residentialSite(l,H){
 const {asset,box,plane,line,tree}=H,g=new THREE.Group();
 if(l.type==='highres'){
  const style=residenceStyle(l),w=l.w,h=l.h;
  const podium=plane(w-.1,h-.1,style.podium,.08);podium.position.set(w/2,.08,h/2);g.add(podium);
  // Podium, lobby canopy and a small plaza replace the single repeated tower footprint.
  const lobby=box(w*.5,2.5,h*.24,'#c7c9ba',w*.5,.08,h*.2);g.add(lobby);
  g.add(box(w*.54,.16,h*.28,'#79897f',w*.5,2.66,h*.2));
  for(const x of [w*.3,w*.7])g.add(box(.09,2.5,.09,'#849488',x,.08,h*.32));
  path(g,H,w*.5,.55,w/2,h*.48,'#e0dac4');
  const tower=asset(style.key,w*style.w,h*style.d);tower.position.set(w*.5,.08,h*.3);g.add(tower);
  for(let i=0;i<style.awnings;i++){const x=w*.22+i*w*.26;g.add(box(2.4,.14,1.4,TRIM[i%TRIM.length],x,2.4,h*.06));for(const dx of [-1.05,1.05])g.add(box(.06,2.4,.06,'#7a8b80',x+dx,.08,h*.06));}
  for(const x of [1.4,w-1.4]){g.add(tree(x,h-1.6,1.5));lamp(g,H,x,h*.62);}
  for(const z of [h*.58,h*.74])g.add(line([{x:1.1,y:z},{x:w-1.1,y:z}],'#d8d3b6',.08));
  g.add(box(w-.4,.12,.3,'#8e9c90',w/2,.5,h*.49));
  return g;
 }
 if(l.type!=='res')return null;
 const style=residenceStyle(l),w=l.w,h=l.h,trim=pickup(TRIM,l,3);
 const lawn=plane(w-.3,h-.3,'#9db67d',.075);lawn.position.set(w/2,.075,h/2);g.add(lawn);
 const front=h*.62;
 path(g,H,1.2,.7,w/2,front,'#efe7cd');
 path(g,H,.95,h*.155,w/2,h*.9);
 const house=asset(style.key,style.w,style.d);house.position.set(w/2,.08,h*.41);g.add(house);
 // Porch: stoop, canopy on two posts and a warm lamp keep the door readable.
 g.add(box(1.7,.22,.7,trim,w/2,.72,h*.41+style.d/2+.3));
 for(const dx of [-.72,.72])g.add(box(.08,1.5,.08,'#8a978a',w/2+dx,.9,h*.41+style.d/2+.6));
 g.add(box(1.85,.14,.5,'#6f8377',w/2,1.48,h*.41+style.d/2+.42));
 g.add(box(.16,.12,.16,'#f0e3ad',w/2-.84,1.05,h*.41+style.d/2+.22));
 const side=style.side==='left'?1:w-1,drive=side===1?1.5:w-1.5;
 if(style.garage){
  path(g,H,2.1,h*.34,drive,.08,h*.8,'#b5b9ab');
  const garage=box(2.3,2.1,2.1,'#c3c7b6',drive,.08,h*.78);
  g.add(garage);g.add(box(2.34,.12,2.14,'#7c8b7f',drive,2.16,h*.78));
  g.add(box(1.9,1.5,.08,'#9aa79a',drive,.2,h*.78+1.06));
 }else path(g,H,1.5,h*.28,drive,.08,h*.83,'#b9bcae');
 if(style.fence){
  const fence='#d8cdb0';
  for(const x of [.12,w-.12])for(let z=.9;z<h-.4;z+=1.35)g.add(box(.09,.75,.09,fence,x,.08,z));
  for(let x=.5;x<w-.2;x+=1.35)if(Math.abs(x-w/2)>.9)g.add(box(.09,.75,.09,fence,x,.08,.12));
  for(const x of [.12,w-.12])g.add(box(.07,.1,h-.9,fence,x,.72,(h+.9)/2));
 }else{
  for(let x=.5;x<w-.2;x+=1.15)if(Math.abs(x-w/2)>.9)g.add(box(.7,.55,.55,'#6f9872',x,.08,.32));
 }
 g.add(box(.16,.55,.16,'#7d6a55',w-1.1,.08,h-1.1));
 g.add(box(.1,.5,.3,'#6f7d72',w-1.1,1.0,h-1.12));
 for(let i=0;i<style.trees;i++)g.add(tree(1.1+i*1.1,h-1.4-i*.9,1.35+i*.16));
 if(style.trees>1)g.add(box(1.4,.35,1.4,'#8b8f7d',1.5,.3,2.2));
 lamp(g,H,w-.55,.55);
 return g;
}
