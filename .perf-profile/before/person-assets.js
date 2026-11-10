import * as THREE from 'three';
// Each resident keeps its own mesh and animation, while immutable assets are shared.
export class PersonAssetCache {
 constructor(){this.headGeometry=null;this.helmetGeometry=null;this.skinMaterial=null;this.helmetMaterials=new Map();}
 head(){if(!this.headGeometry){this.headGeometry=new THREE.SphereGeometry(.13,8,6);this.headGeometry.userData.shared=true;this.skinMaterial=new THREE.MeshStandardMaterial({color:'#d9b58d'});this.skinMaterial.userData.shared=true;}return new THREE.Mesh(this.headGeometry,this.skinMaterial);}
 helmet(color){if(!this.helmetGeometry){this.helmetGeometry=new THREE.SphereGeometry(.16,12,8,0,Math.PI*2,0,Math.PI*.6);this.helmetGeometry.userData.shared=true;}let material=this.helmetMaterials.get(color);if(!material){material=new THREE.MeshStandardMaterial({color});material.userData.shared=true;this.helmetMaterials.set(color,material);}return new THREE.Mesh(this.helmetGeometry,material);}
}
