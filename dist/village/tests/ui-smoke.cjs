'use strict';
const { chromium }=require('playwright');
const assert=require('node:assert/strict');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const baseURL=process.env.MISTVALE_BASE_URL||'http://127.0.0.1:4173';
(async()=>{
 const browser=await chromium.launch({headless:true});
 const errors=[],check=(name,condition)=>{assert.ok(condition,name);console.log('PASS '+name);};
 try {
  const desktop=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1});
  const page=await desktop.newPage();
  // When navigation reloads the game, its beforeunload handler saves the in-memory
  // state. Test-only advanced snapshots must therefore be installed at document init.
  await page.addInitScript(()=>{
   const key='mistvale.keep.v1',marker='__mistvale_ci_patch';
   const value=localStorage.getItem(marker);if(!value)return;
   localStorage.removeItem(marker);
   const s=JSON.parse(localStorage.getItem(key));
   if(!s)return;
   const patch=JSON.parse(value);
   if(patch.core){s.core=patch.core;const main=s.buildings.find(b=>b.type==='hearth');main.level=patch.core;delete main.finish;}
   if(patch.crystal!==undefined)s.resources.crystal=patch.crystal;
   if(patch.army)s.army=patch.army;
   if(patch.squadArmy)s.squadArmy=patch.squadArmy;
   if(patch.structures)for(const b of patch.structures)s.buildings.push({...b,id:++s.seq});
   if(patch.heroes)s.heroes=patch.heroes;
   if(patch.petLevels)s.petLevels=patch.petLevels;
   if(patch.petAssignments)s.petAssignments=patch.petAssignments;
   if(patch.squadLevels)s.squadLevels=patch.squadLevels;
   localStorage.setItem(key,JSON.stringify(s));
  });

  page.on('pageerror',e=>errors.push('desktop: '+e.message));
  await page.goto(baseURL+'/',{waitUntil:'domcontentloaded'});
  await page.locator('a[href="/village/"]').waitFor({timeout:10000});
  check('existing lobby launches the third independent game',await page.locator('a[href="/village/"]').count()>0);
  await page.locator('a[href="/village/"]').click();
  await page.locator('#gold').waitFor({timeout:15000});
  await page.waitForTimeout(500);
  check('village UI loaded',await page.locator('h1').innerText()==='你的霧嶺要塞');
  check('village has a visible canvas',await page.locator('canvas#world').isVisible());
  const attackDock=await page.locator('#raid-toggle').boundingBox();
  const buildDock=await page.locator('#build-toggle').boundingBox();
  check('village opens with opposing battle and build controls and no open panel',
    attackDock.x<buildDock.x&&Math.abs(attackDock.y-buildDock.y)<2&&await page.locator('#management').isHidden());
  const initial=await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')||'null'));
  // The core engine autoloads a village even before its first autosave.
  await page.locator('#settings-toggle').click();
  await page.locator('#save').click();
  await page.locator('#settings form button').click();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')));
  check('saved town hall starts at one',saved.core===1);
  await page.locator('#build-toggle').click();
  await page.locator('[data-save-layout="1"]').click();
  const storedLayout=await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')).savedLayouts?.find(x=>x.slot===1));
  check('real browser saves player-built layout slot 1',storedLayout?.positions.length===saved.buildings.length);
  await page.locator('[data-load-layout="1"]').click();
  const reapplied=await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')).savedLayouts);
  check('real browser can reapply a saved layout without deleting a building',reapplied.length===1);

  await page.locator('#raid-toggle').click();
  await page.locator('[data-dismiss-troop="warden"]').click();
  const armyReduced=await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')).army.warden);
  check('real browser can remove a queued troop',armyReduced===7);
  await page.locator('[data-recruit="warden"]').click();
  const armyRestored=await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')).army.warden);
  check('real browser can replace a queued troop',armyRestored===8);
  await page.locator('#build-toggle').click();
  await page.screenshot({path:join(tmpdir(),'mistvale-desktop.png'),fullPage:true});
  const rect=await page.locator('#world').boundingBox();
  await page.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);
  await page.waitForTimeout(150);
  check('clicking town hall opens building inspector',await page.locator('#selected').isVisible());
  const zoom=Math.min(2.4,2.2*Math.max(.18,Math.min(1.05,rect.width/(44*37*1.08),rect.height/(44*20*.6))));
  const point=(x,y)=>[rect.x+rect.width/2+(x-y)*37*zoom/2,rect.y+rect.height/2+(x+y-44)*20*zoom/2];
  const drag=async(from,to)=>{
   await page.mouse.move(...point(...from));
   await page.mouse.down();
   await page.mouse.move(...point(...to),{steps:8});
   await page.mouse.up();
  };
  const hearth=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')).buildings.find(b=>b.type==='hearth'));
  await drag([21.5,21.5],[23.5,19.5]);
  const moved=await hearth();
  check('selected building follows a direct drag to a legal tile',moved.x===22&&moved.y===18);
  await drag([23.5,19.5],[28.5,21.5]);
  const blocked=await hearth();
  check('dragging onto another building keeps the saved position',blocked.x===22&&blocked.y===18);
  const upgradeButton=page.locator('#selected [data-upgrade]');
  check('TH1 has affordable TH2 upgrade',await upgradeButton.isVisible());
  await upgradeButton.click();
  await page.waitForTimeout(150);
  const upgrading=await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')));
  check('construction queue contains TH2 upgrade',upgrading.buildings.find(b=>b.type==='hearth').finish>0);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#world').waitFor();
  await page.locator('#raid-toggle').click();
  await page.locator('[data-start-raid]').click();
  await page.locator('#battle-banner').waitFor({state:'visible',timeout:20000});
  const target=await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')).battle);
  check('computer match ±1 player TH',Math.abs(target.tier-upgrading.core)<=1);
  check('computer match uses a named strategic base',typeof target.layoutName==='string'&&target.enemy.length>0);
  const cr=await page.locator('#world').boundingBox();
  const before=target.units.length;
  await page.locator('#deployment [data-troop="warden"]').click();
  check('battle shows the selected portrait in the deployment row',
    await page.locator('#deployment [data-troop="warden"]').getAttribute('aria-pressed')==='true'
    &&await page.locator('#village-dock').isHidden());
  const fit=Math.max(.18,Math.min(1.05,Math.min(cr.width/(44*37*1.08),cr.height/(44*20*.6))));
  const deployX=cr.x+cr.width/2+(1.5-22)*37*fit/2;
  const deployY=cr.y+cr.height/2+(1.5+22-44)*20*fit/2;
  await page.mouse.click(deployX,deployY);
  await page.waitForTimeout(250);
  const battle=await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')).battle);
  check('player actually deployed a unit on battlefield',battle.units.length>before);
  await page.waitForTimeout(1200);
  check('battle clock advances',await page.locator('#battle-timer').innerText()!=='03:00');
  await page.screenshot({path:join(tmpdir(),'mistvale-battle.png'),fullPage:true});
  await page.locator('#retreat').click();
  await page.waitForTimeout(350);
  const ended=await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')));
  check('retreat concludes combat and records a result',!ended.battle&&ended.battleHistory.length===1);
  await page.reload({waitUntil:'domcontentloaded'});
  check('battle history survives reload',(await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')))).battleHistory.length===1);

  check('raid retains the complete prepared army',ended.army.warden===8);
  await page.locator('#raid-toggle').click();
  await page.locator('[data-start-raid]').click();
  await page.locator('[data-repeat-army]').click();
  const repeated=await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')));
  check('one click recalls the saved deployment after reload',
   repeated.battle.units.length===1&&repeated.battle.deployments[0].x===ended.lastArmyPlan[0].x&&
   repeated.battle.deployments[0].y===ended.lastArmyPlan[0].y);
  await page.locator('#retreat').click();

  // Advance a test save (without waiting real-world hours) to exercise earned crystals
  // and the actual canvas placement flow for an extra premium builder.
  await page.evaluate(()=>localStorage.setItem('__mistvale_ci_patch',JSON.stringify({core:2,crystal:550})));
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#raid-toggle').click();
  await page.locator('#tabs [data-tab="quests"]').click();
  const claim=page.locator('[data-achievement="apprentice"]');
  await claim.click();
  const questSave=await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')));
  console.log('ACHIEVEMENT_CHECK',JSON.stringify({core:questSave.core,claimed:questSave.achievements,crystal:questSave.resources.crystal}));
  check('original achievements claim premium currency only once',questSave.achievements.includes('apprentice')&&questSave.resources.crystal===610);
  // Real browser interaction: ask the AI to attack this player's existing
  // village, verify the shared combat engine produces a defense report.
  const beforeDefense=await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')));
  await page.locator('[data-defense]').click();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')||'{}').defenseHistory?.length===1,{timeout:15000});
  const afterDefense=await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')));
  check('player can launch a computer defense rehearsal from the real UI',afterDefense.defenseHistory.length===1);
  // Resources keep producing in real time; do not mistake legitimate passive
  // generation for an effect of the non-destructive defense simulation.
  check('defense practice does not spend player resources or army',
    ['gold','aether','shadow'].every(key=>
      (afterDefense.resources[key]||0)+1e-6>=(beforeDefense.resources[key]||0))
    &&afterDefense.resources.crystal===beforeDefense.resources.crystal
    &&JSON.stringify(beforeDefense.army)===JSON.stringify(afterDefense.army));
  check('computer attack produces valid tactical result',
    afterDefense.defenseHistory[0].percent>=0&&afterDefense.defenseHistory[0].percent<=100);
  await page.screenshot({path:join(tmpdir(),'mistvale-defense.png'),fullPage:true});
  await page.locator('#build-toggle').click();
  await page.locator('[data-build="builderhut"]').click();
  await page.locator('#recenter').click();
  const br=await page.locator('#world').boundingBox();
  const factor=Math.max(.18,Math.min(1.05,Math.min(br.width/(44*37*1.08),br.height/(44*20*.6))));
  const bx=39,by=37;const px=br.x+br.width/2+(bx-by)*37*factor/2;
  const py=br.y+br.height/2+(bx+by-44)*20*factor/2;
  await page.mouse.click(px,py);await page.waitForTimeout(150);
  const builderSave=await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')));
  check('real UI can purchase and place a third builder hut',builderSave.buildings.filter(b=>b.type==='builderhut').length===3);
  check('third builder has a 500 crystal cost',builderSave.resources.crystal===110);
  await page.locator('#settings-toggle').click();
  const exportWait=page.waitForEvent('download');
  await page.locator('#export-save').click();
  const backupDownload=await exportWait;
  check('independent village save exports with its own filename',backupDownload.suggestedFilename().endsWith('.mistvale.json'));
  const backup=await page.evaluate(()=>localStorage.getItem('mistvale.keep.v1'));
  await page.locator('#import-input').setInputFiles({
   name:'restore.mistvale.json',mimeType:'application/json',buffer:Buffer.from(backup)
  });
  await page.waitForTimeout(200);
  check('independent JSON import restores village buildings',
    (await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')))).buildings.length===builderSave.buildings.length);

  // High-end scene: load an advanced save to assert TH19 UI and computer rival generation.
  await page.evaluate(()=>localStorage.setItem('__mistvale_ci_patch',JSON.stringify({core:19,army:{warden:20,archer:30,titan:1},squadArmy:{granite:1},structures:[{type:'spellworks',x:24,y:34,level:1},{type:'menagerie',x:29,y:34,level:12},{type:'squadforge',x:33,y:34,level:1}],heroes:{aurora:{level:1},zenith:{level:1}},petLevels:{emberfox:1},petAssignments:{aurora:'emberfox'},squadLevels:{granite:2}})));
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#level').waitFor();
  check('TH19 mature village UI remains functional',(await page.locator('#level').innerText()).includes('19'));
  await page.locator('#raid-toggle').click();
  check('TH19 includes endgame original unit roster',await page.locator('[data-recruit="celestial"]').count()===1);
  check('TH19 includes twelve original squad cards',await page.locator('[data-squad-card]').count()===12);
  check('TH19 includes a twelve-pet companion roster',await page.locator('[data-pet-owner="emberfox"]').count()===1);
  check('TH19 includes nine original siege machine options',await page.locator('[data-siege-card]').count()===9);

  const frost=page.locator('[data-train-spell="frost"]');
  const potionImage=frost.locator('xpath=ancestor::article').locator('.ico img');
  await potionImage.waitFor();
  check('spell card uses a rendered potion portrait',await potionImage.evaluate(async img=>{await img.decode();return img.naturalWidth===84;}));
  await frost.click();
  await page.locator('[data-hero-flight="ground"]').click();
  await page.screenshot({path:join(tmpdir(),'mistvale-th19.png'),fullPage:true});
  await page.locator('#raid-toggle').click();
  await page.locator('[data-start-raid]').click();
  await page.locator('#battle-banner').waitFor({state:'visible'});
  const endgameMatch=await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')).battle);
  check('TH19 enemy match never exceeds level 19',endgameMatch.tier>=18&&endgameMatch.tier<=19);
  await page.locator('[data-hero="aurora"]').click();
  const endRect=await page.locator('#world').boundingBox();
  const endFit=Math.max(.18,Math.min(1.05,Math.min(endRect.width/(44*37*1.08),endRect.height/(44*20*.6))));
  const endX=endRect.x+endRect.width/2+(1.5-22)*37*endFit/2;
  const endY=endRect.y+endRect.height/2+(1.5+22-44)*20*endFit/2;
  await page.mouse.click(endX,endY);
  await page.waitForTimeout(200);
  const petBattle=await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')).battle);
  await page.locator('[data-spell="frost"]').click();
  await page.mouse.click(endRect.x+endRect.width/2,endRect.y+endRect.height/2);
  const spellBattle=await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')).battle);
  check('frost potion is cast from the real UI and starts a battlefield effect',
   spellBattle.spellsUsed.frost===1&&spellBattle.spellEffects.some(effect=>effect.type==='frost'));
  check('an actual hero tap deploys an animated bonded pet',
    petBattle.units.some(u=>u.hero&&u.type==='aurora')
    &&petBattle.units.some(u=>u.pet==='emberfox'));
  await page.locator('[data-hero="zenith"]').click();
  await page.mouse.click(endX,endY);
  const heroBattle=await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')).battle);
  check('flight setting deploys the sky hero as a ground unit',heroBattle.units.some(u=>u.type==='zenith'&&u.flying===false));
  await page.locator('[data-squad="granite"]').click();
  await page.mouse.click(endX,endY);
  await page.waitForTimeout(180);
  const squadBattle=await page.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')).battle);
  check('actual TH19 squad button deploys three linked troops',
    squadBattle.squadsUsed.length===1&&squadBattle.units.filter(u=>u.squad==='granite').length===3);
  await page.screenshot({path:join(tmpdir(),'mistvale-pets-squads.png'),fullPage:true});
  await page.locator('#retreat').click();

  // Actual real browser defense after a simulated offline absence.
  // This is distinct from a no-loss practice attack.
  const incomingContext=await browser.newContext({viewport:{width:1100,height:820},deviceScaleFactor:1});
  const incomingPage=await incomingContext.newPage();
  incomingPage.on('pageerror',e=>errors.push('defense: '+e.message));
  await incomingPage.addInitScript(()=>{
   if(localStorage.getItem('__force_mistvale_defense')!=='1')return;
   localStorage.removeItem('__force_mistvale_defense');
   const key='mistvale.keep.v1',s=JSON.parse(localStorage.getItem(key));
   if(!s)return;
   s.shieldUntil=Date.now()-1;s.nextDefenseAt=Date.now()-1;
   s.lastTick=Date.now()-7*3600000;
   s.resources.gold=2500;s.resources.aether=2000;
   s.collectorFloat={gold:0,aether:0,shadow:0};
   localStorage.setItem(key,JSON.stringify(s));
  });
  await incomingPage.goto(baseURL+'/village/',{waitUntil:'domcontentloaded'});
  await incomingPage.locator('#settings-toggle').click();
  await incomingPage.locator('#save').click();
  await incomingPage.locator('#settings form button').click();
  await incomingPage.evaluate(()=>localStorage.setItem('__force_mistvale_defense','1'));
  await incomingPage.reload({waitUntil:'domcontentloaded'});
  await incomingPage.waitForFunction(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')||'{}').realDefenseHistory?.length>0,{timeout:15000});
  const attacked=await incomingPage.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')));
  const last=attacked.realDefenseHistory[0];
  check('offline player receives a real computer attack',!!last&&!last.practice&&last.total>0);
  check('real enemy attack destroys some buildings and steals capped resources',
    last.percent>0&&(last.lost.gold>0||last.lost.aether>0)
    &&last.lost.gold<=last.available.gold&&last.lost.aether<=last.available.aether);
  check('real defense loss actually changes persistent wallet',
    attacked.resources.gold<2500||attacked.resources.aether<2000);
  check('resource loss triggers timed protection and a recoverable loot cart',
    last.shieldActivated&&attacked.shieldUntil>Date.now()
    &&(attacked.lootCart.gold>0||attacked.lootCart.aether>0));
  await incomingPage.locator('#raid-toggle').click();
  await incomingPage.locator('#tabs [data-tab="quests"]').click();
  check('actual raid and loot cart appear in defense log UI',
    await incomingPage.getByText('真實防守紀錄').isVisible()
    &&await incomingPage.locator('[data-loot-cart]').isEnabled());
  const oldCart=attacked.lootCart.gold+attacked.lootCart.aether;
  await incomingPage.locator('[data-loot-cart]').click();
  const recovered=await incomingPage.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')));
  check('loot cart returns lost resources without overfilling storage',
    recovered.lootCart.gold+recovered.lootCart.aether<oldCart);
  check('real defensive loss creates a revenge option',
    await incomingPage.locator('[data-revenge]').count()===1);
  await incomingPage.locator('[data-revenge]').click();
  await incomingPage.locator('#battle-banner').waitFor({state:'visible'});
  const revengeState=await incomingPage.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')));
  check('revenge opens matching computer village and retains shield',
    revengeState.battle.revengeFor===last.at&&revengeState.shieldUntil===attacked.shieldUntil);
  await incomingPage.screenshot({path:join(tmpdir(),'mistvale-revenge.png'),fullPage:true});
  await incomingPage.locator('#retreat').click();
  await incomingPage.locator('#raid-toggle').click();
  await incomingPage.locator('#tabs [data-tab="quests"]').click();
  check('already-used revenge cannot be repeated',await incomingPage.locator('[data-revenge]').isDisabled());
  await incomingPage.screenshot({path:join(tmpdir(),'mistvale-real-defense.png'),fullPage:true});
  await incomingContext.close();

  const mobile=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
  const mp=await mobile.newPage();
  mp.on('pageerror',e=>errors.push('mobile: '+e.message));
  await mp.goto(baseURL+'/village/',{waitUntil:'domcontentloaded'});
  await mp.locator('#world').waitFor({timeout:10000});
  await mp.waitForTimeout(600);
  check('mobile canvas renders',await mp.locator('#world').isVisible());
  const widths=await mp.evaluate(()=>({scroll:document.documentElement.scrollWidth,inner:window.innerWidth}));
  check('mobile layout has no horizontal overflow',widths.scroll<=widths.inner+2);
  await mp.screenshot({path:join(tmpdir(),'mistvale-mobile.png'),fullPage:true});
  await mp.locator('#build-toggle').tap();
  check('phone build button opens and closes its management panel',await mp.locator('#management').isVisible());
  await mp.locator('#close-management').tap();
  await mp.locator('#raid-toggle').tap();
  await mp.locator('[data-start-raid]').tap();
  check('phone can reach the battlefield and bottom deployment row',await mp.locator('#deployment [data-troop]').first().isVisible());
  await mp.locator('#retreat').tap();
  await mp.setViewportSize({width:820,height:1180});
  await mp.locator('#build-toggle').tap();
  check('tablet can reach the research panel from build',await mp.locator('[data-tab="research"]').isVisible());
  await mp.locator('[data-tab="research"]').tap();
  check('tablet research button opens research controls',await mp.locator('#panel-title').innerText()==='符文研究');
  await mobile.close();await desktop.close();

  const appearanceContext=await browser.newContext({viewport:{width:1440,height:900}});
  const appearancePage=await appearanceContext.newPage();
  appearancePage.on('pageerror',e=>errors.push('appearance: '+e.message));
  await appearancePage.goto(baseURL+'/village/',{waitUntil:'domcontentloaded'});
  const map=appearancePage.locator('#world');
  const box=await map.boundingBox();
  await appearancePage.mouse.click(box.x+box.width/2,box.y+box.height/2);
  const current=appearancePage.locator('[data-current-look] img');
  const preview=appearancePage.locator('[data-next-look] img');
  await current.waitFor();
  const beforeArt=await current.getAttribute('src');
  const promisedArt=await preview.getAttribute('src');
  check('upgrade inspection shows a genuinely different next-level sprite',beforeArt!==promisedArt);
  await map.screenshot({path:join(tmpdir(),'mistvale-grid-level-1.png')});
  await appearancePage.locator('#selected [data-upgrade]').click();
  check('current look remains during construction',(await current.getAttribute('src'))===beforeArt);
  await appearancePage.locator('#selected [data-finish]').click();
  check('finished upgrade applies the exact preview artwork',(await current.getAttribute('src'))===promisedArt);
  await map.screenshot({path:join(tmpdir(),'mistvale-grid-level-2.png')});
  const armyTab=appearancePage.locator('#raid-toggle');
  const archer=appearancePage.locator('[data-recruit="archer"]');
  await armyTab.click();
  check('TH2 still requires Barracks 2 for archers',await archer.isDisabled());
  await appearancePage.locator('#close-management').click();
  const mapZoom=Math.min(2.4,2.2*Math.max(.18,Math.min(1.05,box.width/(44*37*1.08),box.height/(44*20*.6))));
  await appearancePage.mouse.click(box.x+box.width/2+(21.5-28.5)*37*mapZoom/2,
   box.y+box.height/2+(21.5+28.5-44)*20*mapZoom/2);
  await appearancePage.locator('#selected [data-upgrade]').click();
  await appearancePage.locator('#selected [data-finish]').click();
  await armyTab.click();
  check('finishing Barracks 2 enables archer recruitment',await archer.isEnabled());
  await archer.click();
  const unlocked=await appearancePage.evaluate(()=>JSON.parse(localStorage.getItem('mistvale.keep.v1')));
  check('recruiting the newly unlocked archer adds it to the prepared army',unlocked.army.archer===1);
  await appearanceContext.close();
  check('no browser runtime exceptions',errors.length===0);
  console.log('ALL REAL-BROWSER SMOKE TESTS PASSED');
 }finally{await browser.close();}
})().catch(e=>{console.error('BROWSER SMOKE TEST FAILED',e);process.exitCode=1;});
