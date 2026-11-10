/* Symmetric starting city configuration for an eventual multiplayer match. */
(function(root){'use strict';if(typeof require==='function'&&!root.BayfrontMunicipal)require('./war');
function create(seed=11){const state=root.BayfrontTerrain.blankState(seed);state.n=1152;state.land={tileSize:192,owned:[0,1,6,7]};state.multiplayerMap={version:1,grid:6};const city=new root.BayfrontMunicipal.UnifiedCity(state),neighbor=city.sim.s.defense.neighbor;neighbor.buildings=[];neighbor.populationIds=[];neighbor.nextArrival=neighbor.nextDecision=neighbor.nextDeployment=1e12;city.sim.s.defense.policy.attacks=false;return city;}
root.BayfrontMultiplayerMap={create};if(typeof module!=='undefined')module.exports=root.BayfrontMultiplayerMap;
})(typeof globalThis!=='undefined'?globalThis:this);
