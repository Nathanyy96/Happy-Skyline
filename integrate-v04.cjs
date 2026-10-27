const fs=require('node:fs');const path='dist/scene3d.js';let s=fs.readFileSync(path,'utf8');
const insertion=s.indexOf(' const raycaster=');s=s.slice(0,insertion)+`
 const keyboard=BayfrontControls.attachKeys(window,document);
 let roadGesture=null,roadHistory=[],selectedJourney=null,followJourney=false,lastJourneyUpdate=0;
 const previewGroup=new THREE.Group();scene.add(previewGroup);
 const buildPreview=document.createElement('div');buildPreview.id='buildPreview';buildPreview.hidden=true;document.body.append(buildPreview);
 const stopPreview=()=>{while(previewGroup.children.length){const m=previewGroup.children[0];previewGroup.remove(m);m.geometry.dispose();m.material.dispose();}buildPreview.hidden=true;};
 function previewRoad(e){if(!roadGesture)return;const end=tileFrom(e)||roadGesture.end;roadGesture.end=end;roadGesture.plan=BayfrontBuild.roadPlan(city,roadGesture.type,roadGesture.start,end,{straight:e.shiftKey,flip:e.altKey});stopPreview();const p=roadGesture.plan;for(const cell of p.cells){const m=meshPlane(p.type==='path'?.4:.94,p.type==='path'?.4:.94,p.ok?'#91cfaa':'#dc977c',.66);m.position.set(cell.x+.5,.19,cell.y+.5);previewGroup.add(m);}buildPreview.hidden=false;buildPreview.classList.toggle('invalid',!p.ok);buildPreview.innerHTML='<b>'+CAT[p.type].name+' · '+p.changed+' 格 · '+money(p.cost)+'</b><span>'+(p.ok?'放開滑鼠施工 · Shift 直線 · Alt 換折角 · Esc 取消':p.reason+' · 整段不會扣款')+'</span>';}
 function cancelConstruction(){roadGesture=null;painting=false;painted.clear();stopPreview();}
 function undoConstruction(){cancelConstruction();const record=roadHistory[0];const result=BayfrontBuild.undoRoad(city,record);if(result.ok){roadHistory.shift();city.recalculate();city.traffic();dashboard();notify('已撤銷 '+result.changed+' 格道路施工，退還 '+money(record.cost));}else notify(result.reason);const button=$('#undoRoad');if(button)button.disabled=!roadHistory.length;}
 function openJourney(v){selected=null;selectedJourney=v.id;followJourney=false;$('#inspector').hidden=false;$('#inspector').innerHTML='<div class="eyebrow">車輛行程 #'+v.id+'</div><h2>'+v.purpose+'</h2>'+row('出發地',tripLabel(v.origin))+row('目的地',tripLabel(v.destination))+row('進度','<span id="journeyProgress"></span>')+'<div class="meter"><i id="journeyMeter"></i></div>'+row('行進狀態','<span id="journeyState"></span>')+'<p>每輛車持續沿自己的路線行進，抵達目的地後完成行程。</p><div class="rowbuttons"><button id="followJourney">跟隨車輛 F</button><button id="closeJourney">關閉</button></div>';$('#followJourney').onclick=()=>{followJourney=!followJourney;if(followJourney){camera.zoom=Math.max(2.2,camera.zoom);camera.updateProjectionMatrix();}$('#followJourney').classList.toggle('active',followJourney);};$('#closeJourney').onclick=()=>{selectedJourney=null;followJourney=false;$('#inspector').hidden=true;};updateJourney(true);}
 function updateJourney(force=false){if(selectedJourney===null)return;if(selected!==null||$('#inspector').hidden||!$('#journeyProgress')){selectedJourney=null;followJourney=false;return;}const v=fleet.vehicles.find(v=>v.id===selectedJourney),arrived=fleet.arrivals.some(a=>a.id===selectedJourney);if(v&&followJourney){const dx=v.x-controls.target.x,dz=v.z-controls.target.z;camera.position.x+=dx;camera.position.z+=dz;controls.target.x=v.x;controls.target.z=v.z;}if(!force&&clock-lastJourneyUpdate<.1)return;lastJourneyUpdate=clock;const progress=v?Math.min(100,Math.floor(v.d/v.route.lane.length*100)):arrived?100:0;$('#journeyProgress').textContent=progress+'%';$('#journeyMeter').style.width=progress+'%';$('#journeyState').textContent=v?(speed===0?'已暫停':v.stopped?'等待前車／路口':'行進中'):arrived?'已抵達目的地':'行程已取消或結束';$('#followJourney').disabled=!v;if(!v)followJourney=false;}
`+s.slice(insertion);
const start=s.indexOf(' renderer.domElement.oncontextmenu='),end=s.indexOf(' const journeyStatus=',start);
s=s.slice(0,start)+`
 renderer.domElement.oncontextmenu=e=>e.preventDefault();
 renderer.domElement.addEventListener('pointerdown',e=>{
  if(e.button===2){cancelConstruction();return;}if(e.button!==0)return;
  renderer.domElement.setPointerCapture(e.pointerId);painting=true;painted.clear();lastTile=tileFrom(e);down={x:e.clientX,y:e.clientY};
  if(tool==='inspect'){
   pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);raycaster.setFromCamera(pointer,camera);
   const hits=raycaster.intersectObjects(vehiclesGroup.children,true);
   if(hits.length){let object=hits[0].object;while(object&&!object.userData.vehicleId)object=object.parent;const v=fleet.vehicles.find(v=>v.id===object?.userData.vehicleId);if(v){openJourney(v);painting=false;return;}}
   const buildings=raycaster.intersectObjects(buildingGroup.children,true);
   if(buildings.length){let root=buildings[0].object;while(root&&!root.userData.buildingId)root=root.parent;if(root){selectedJourney=null;followJourney=false;selected=root.userData.buildingId;inspector();painting=false;return;}}
  }
  if(['road','avenue','path'].includes(tool)&&lastTile){roadGesture={type:tool,start:lastTile,end:lastTile};previewRoad(e);return;}
  paint(lastTile);
 });
 renderer.domElement.addEventListener('pointermove',e=>{hover=tileFrom(e);if(roadGesture){previewRoad(e);return;}if(painting&&(CAT[tool]?.group==='zone'||tool==='erase')){stroke(lastTile,hover);lastTile=hover;}});
 renderer.domElement.addEventListener('pointerup',e=>{if(e.button!==0)return;if(roadGesture){previewRoad(e);const result=BayfrontBuild.commitRoad(city,roadGesture.plan);if(result.ok&&result.changed){roadHistory.unshift(result.undo);roadHistory=roadHistory.slice(0,10);city.recalculate();city.traffic();dashboard();$('#undoRoad').disabled=false;notify('完成 '+result.changed+' 格'+CAT[roadGesture.type].name+' · '+money(result.cost));}else if(!result.ok)notify(result.reason);roadGesture=null;stopPreview();}painting=false;painted.clear();});
 renderer.domElement.addEventListener('pointercancel',cancelConstruction);
 addEventListener('keydown',e=>{if(BayfrontControls.editable(e.target))return;if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){e.preventDefault();if(!e.repeat)undoConstruction();return;}if(e.code==='Escape')cancelConstruction();if(e.repeat||e.ctrlKey||e.metaKey||e.altKey)return;if(e.code==='Home'){e.preventDefault();followJourney=false;fit();}if(e.code==='KeyF'){e.preventDefault();if(selectedJourney!==null&&$('#followJourney')&&!$('#followJourney').disabled)$('#followJourney').click();else if(selected!==null)window.bayfront3d.focus(selected);}});
 addEventListener('blur',cancelConstruction);controls.addEventListener('start',()=>{followJourney=false;});
`+s.slice(end);
s=s.replace('<button id="camNames">地標</button><span>右鍵平移 · 中鍵旋轉 · 滾輪縮放</span>', '<button id="camNames">地標</button><button id="undoRoad" disabled title="撤銷上一次道路施工 Ctrl+Z">撤銷道路</button><span>WASD 移動 · Shift 加速 · Q/E 旋轉</span>');
s=s.replace("$('#camFit').onclick=fit;", "$('#camFit').onclick=()=>{followJourney=false;fit();};$('#undoRoad').onclick=undoConstruction;");
s=s.replace("$('#camClose').onclick=()=>{controls.target", "$('#camClose').onclick=()=>{followJourney=false;controls.target");
s=s.replace("window.bayfront3d={focus(id){", "window.bayfront3d={focus(id){followJourney=false;");
s=s.replace("previousState=city.state;modelSignature='';fleet.vehicles=[];", "previousState=city.state;roadHistory=[];selectedJourney=null;followJourney=false;cancelConstruction();$('#undoRoad').disabled=true;modelSignature='';fleet.vehicles=[];");
s=s.replace("frameTime=now;clock+=dt;if(previousState", "frameTime=now;clock+=dt;const forward=new THREE.Vector3();camera.getWorldDirection(forward);const motion=BayfrontControls.cameraMotion(keyboard.keys,forward,dt,camera.zoom);if(motion.x||motion.z){followJourney=false;const step=BayfrontControls.cameraStep(camera.position,controls.target,motion);camera.position.x+=step.dx;camera.position.z+=step.dz;controls.target.x+=step.dx;controls.target.z+=step.dz;}const rotation=(keyboard.keys.has('KeyQ')?1:0)-(keyboard.keys.has('KeyE')?1:0);if(rotation){followJourney=false;orbit(rotation*dt*.95);}if(previousState");
s=s.replace("if(speed>0)updateVehicles(dt*speed);journeyStatus", "if(speed>0)updateVehicles(dt*speed);updateJourney();journeyStatus");
fs.writeFileSync(path,s);
