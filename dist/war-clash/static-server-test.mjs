import test from 'node:test';import assert from 'node:assert/strict';import {createStaticServer} from './server.js';
test("Standalone preview serves the five WAV effects", async () => {
  const server = createStaticServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}/assets/audio/`;
  try {
    const files = ["battle-shot-1.wav", "battle-shot-2.wav", "battle-shot-3.wav", "battle-shot-4.wav", "battle-explosion.wav"];
    for (const file of files) {
      const response = await fetch(base + file);
      assert.equal(response.status, 200, file);
      assert.equal(response.headers.get("content-type"), "audio/wav", file);
      const data = Buffer.from(await response.arrayBuffer());
      assert.equal(data.toString("ascii", 0, 4), "RIFF", file);
      assert.equal(data.toString("ascii", 8, 12), "WAVE", file);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
test('Standalone preview serves the game, rejects malformed URLs and keeps workspace files private',async()=>{const server=createStaticServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;try{assert.equal((await fetch(base+'/')).status,200);assert.match((await fetch(base+'/game.js')).headers.get('content-type'),/javascript/);assert.equal((await fetch(base+'/campaign-file.js')).status,200);assert.equal((await fetch(base+'/assets/BarlowCondensed-Bold.ttf')).headers.get('content-type'),'font/ttf');assert.equal((await fetch(base+'/%')).status,400);assert.equal((await fetch(base+'/lobby-integration/.git/config')).status,404);assert.equal((await fetch(base+'/PRODUCT.md')).status,404);assert.equal((await fetch(base+'/',{method:'POST'})).status,405);assert.equal((await fetch(base+'/game.js',{method:'HEAD'})).status,200);}finally{await new Promise(r=>server.close(r));}});
