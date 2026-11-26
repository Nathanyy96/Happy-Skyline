'use strict';const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{createStore,createApi}=require('./save-service.cjs'),{createMultiplayerApi}=require('./multiplayer-service.cjs');
const {createWarClashApi}=require('./war-clash-service.cjs');
const animalRoot = path.join(__dirname, 'Whole Different Animal');
const animalFiles = new Map([
  ['/animals/', 'index.html'],
  ['/animals/game.css', 'game.css'],
  ['/animals/game.js', 'game.js'],
  ['/animals/ecosystem.mjs', 'ecosystem.mjs'],
  ['/animals/scene.mjs', 'scene.mjs'],
  ['/animals/terrain.mjs', 'terrain.mjs'],
  ['/animals/catalog.mjs', 'catalog.mjs'],
  ['/animals/assets/overworld.webp', 'assets/overworld.webp'],
  ['/animals/assets/limestone-cave.webp', 'assets/limestone-cave.webp'],
  ['/animals/assets/wildlife-atlas.webp', 'assets/wildlife-atlas.webp'],
  ['/animals/assets/reef-descent.webp', 'assets/reef-descent.webp'],
  ['/animals/assets/fox-motion.webp','assets/fox-motion.webp'],
  ['/animals/assets/hare-motion.webp','assets/hare-motion.webp'],
  ['/animals/assets/highland-animals.webp','assets/highland-animals.webp'],
  ['/animals/assets/reef-animals.webp','assets/reef-animals.webp'],
  ['/animals/assets/savanna-animals.webp', 'assets/savanna-animals.webp'],
  ['/animals/assets/tropical-animals.webp', 'assets/tropical-animals.webp'],
  ['/animals/assets/northern-animals.webp', 'assets/northern-animals.webp'],
  ['/animals/assets/wetland-wildlife.webp', 'assets/wetland-wildlife.webp'],
  ['/animals/assets/pelagic-wildlife.webp', 'assets/pelagic-wildlife.webp'],
  ['/animals/assets/desert-wildlife.webp', 'assets/desert-wildlife.webp'],
]);
function terrainFile(pathname) {
  const match = /^\/animals\/assets\/maps\/(surface|water|cave)\/(overview|[12]-(?:[0-9]|1[0-4])-[0-4])\.webp$/.exec(pathname);
  return match ? 'assets/maps/' + match[1] + '/' + match[2] + '.webp' : undefined;
}
function createServer(options={}){const root=path.resolve(__dirname,'dist'),store=options.store||createStore(options.database||process.env.CITY_DATABASE),api=createApi(store),multiplayer=createMultiplayerApi(store,options.multiplayer),warClash=createWarClashApi(store);const server=http.createServer(async(req,res)=>{let pathname;try{pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);}catch{res.writeHead(400).end();return;}if(await warClash(req,res,pathname)||await multiplayer(req,res,pathname)||await api(req,res,pathname))return;if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}if(pathname==='/animals'){res.writeHead(308,{Location:'/animals/'}).end();return;}
if(pathname==='/war-clash'){res.writeHead(308,{Location:'/war-clash/'}).end();return;}if(pathname==='/village'){res.writeHead(308,{Location:'/village/'}).end();return;}const animalFile=animalFiles.get(pathname)||terrainFile(pathname);const file=animalFile?path.join(animalRoot,animalFile):path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname==='/village/'?'/village/index.html':pathname==='/war-clash/'?'/war-clash/index.html':pathname));if(!animalFile&&!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}fs.readFile(file,(err,data)=>{if(err){res.writeHead(404).end();return;}res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.ttf':'font/ttf','.txt':'text/plain; charset=utf-8'})[path.extname(file)]||'application/octet-stream');res.setHeader('X-Content-Type-Options','nosniff');if(/\.(html|m?js|css)$/.test(file))res.setHeader('Cache-Control','no-cache');res.end(req.method==='HEAD'?undefined:data);});});server.requestTimeout=30000;server.store=store;server.multiplayer=multiplayer.lobby;return server;}
if(require.main===module){const port=Number(process.env.PORT||process.env.CITY_PORT)||4173,host=process.env.CITY_HOST||(process.env.RENDER?'0.0.0.0':'127.0.0.1');createServer().listen(port,host,()=>console.log('Listening on '+host+':'+port));}
module.exports={createServer};
