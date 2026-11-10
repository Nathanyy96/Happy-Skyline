'use strict';
// Account saves must survive a logout/login cycle and be listable from the
// lobby: login -> POST city -> list shows it -> GET by id returns it intact.
// Also guards the server validator against game lot types (arsenal/market
// previously made every real city unsavable over the web).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { createServer } = require('./server.cjs');
const { validateCity } = require('./save-service.cjs');

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('PASS ' + name); };
const asyncTest = async (name, fn) => { await fn(); passed++; console.log('PASS ' + name); };

test('every shipped example city passes server validation', () => {
  for (const f of fs.readdirSync(path.join(__dirname, 'dist', 'examples'))) {
    if (!f.endsWith('.json')) continue;
    const city = JSON.parse(fs.readFileSync(path.join(__dirname, 'dist', 'examples', f), 'utf8'));
    validateCity(city);
  }
});

test('game lot types arsenal and market are accepted', () => {
  const city = JSON.parse(fs.readFileSync(path.join(__dirname, 'dist', 'examples', 'showcase-city.json'), 'utf8'));
  const types = new Set(city.lots.map(l => l.type));
  assert(types.has('arsenal') && types.has('market'));
  validateCity(city);
});

(async () => {
  const db = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'citydb-')), 't.sqlite');
  const srv = createServer({ database: db });
  await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;
  let cookie = '';
  const call = (p, method = 'GET', body) => new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({
      host: '127.0.0.1', port, path: p, method,
      headers: {
        'Content-Type': 'application/json',
        'X-City-Client': 'bayfront',
        Cookie: cookie,
        ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
      },
    }, res => {
      let b = '';
      res.on('data', c => { b += c; });
      res.on('end', () => {
        if (res.headers['set-cookie']) cookie = res.headers['set-cookie'][0].split(';')[0];
        resolve({ status: res.statusCode, body: JSON.parse(b) });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });

  const city = JSON.parse(fs.readFileSync(path.join(__dirname, 'dist', 'examples', 'showcase-city.json'), 'utf8'));
  await asyncTest('login creates a session cookie', async () => {
    const r = await call('/api/session/login', 'POST', { name: '大廳甲', password: 'password123' });
    assert.equal(r.status, 200);
    assert.match(cookie, /^bayfront_session=/);
  });
  let saved;
  await asyncTest('showcase city with arsenal+market saves over the web', async () => {
    const r = await call('/api/me/saves', 'POST', { title: '展示城', city });
    assert.equal(r.status, 200);
    assert.equal(r.body.title, '展示城');
    saved = r.body;
  });
  await asyncTest('lobby list shows the save after login', async () => {
    const r = await call('/api/me/saves');
    assert.equal(r.status, 200);
    assert.equal(r.body.length, 1);
    assert.equal(r.body[0].id, saved.id);
    assert.equal(r.body[0].title, '展示城');
  });
  await asyncTest('continue-by-id returns the intact city', async () => {
    const r = await call('/api/me/saves/' + saved.id);
    assert.equal(r.status, 200);
    assert.equal(r.body.city.lots.length, city.lots.length);
    assert.deepEqual(
      [...new Set(r.body.city.lots.map(l => l.type))].sort(),
      [...new Set(city.lots.map(l => l.type))].sort(),
    );
  });
  await asyncTest('a second login still sees the same saves', async () => {
    cookie = '';
    const r = await call('/api/session/login', 'POST', { name: '大廳甲', password: 'password123' });
    assert.equal(r.status, 200);
    const list = await call('/api/me/saves');
    assert.equal(list.body.length, 1);
    assert.equal(list.body[0].id, saved.id);
  });
  srv.close();
  console.log(passed + ' lobby save checks passed');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
