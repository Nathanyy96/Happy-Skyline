'use strict';
// One site, several independent game entries. Run before rebuilding the existing static deployment.
const fs=require('node:fs'),path=require('node:path');
const root=__dirname,from=path.join(root,'dist','village'),
 to=path.join(root,'deploy-staging','public','village');
const files=['index.html','style.css','data.mjs','progression-reference.mjs','engine.mjs','view.mjs','art.mjs','appearance.mjs','defense-models.mjs','defense-renderer.mjs','raid-routing.mjs','layouts.mjs','main.mjs'];
const sprites=fs.readdirSync(path.join(from,'sprites')).filter(name=>name.endsWith('.webp'));
files.push(...sprites.map(name=>path.join('sprites',name)));
fs.mkdirSync(path.join(to,'sprites'),{recursive:true});
for(const name of files){
 const source=path.join(from,name),dest=path.join(to,name);
 const bytes=fs.readFileSync(source);
 if(!fs.existsSync(dest)||!bytes.equals(fs.readFileSync(dest))){
  fs.writeFileSync(dest,bytes);
  console.log('Synced /village/'+name);
 }
}
console.log('Mistvale Keep static assets synchronized with the existing Happy-Skyline lobby.');
