const fs = require('fs');
const list = fs.readdirSync('.').filter(x => /^CPU\./.test(x));
const f = list.map(x => ({ x, t: fs.statSync(x).mtimeMs })).sort((a, b) => b.t - a.t)[0].x;
console.log('using', f);
const p = JSON.parse(fs.readFileSync(f));
const nodes = new Map(p.nodes.map(n => [n.id, n]));
const self = new Map(), total = new Map();
for (const s of p.samples) {
  self.set(s, (self.get(s) || 0) + 1);
  let cur = s; const seen = new Set();
  while (cur != null && !seen.has(cur)) { seen.add(cur); total.set(cur, (total.get(cur) || 0) + 1); cur = nodes.get(cur)?.parent; }
}
const name = n => { const fr = n.callFrame; return (fr.functionName || '(anon)') + ' @' + (fr.url || '').split('/').pop() + ':' + fr.lineNumber; };
const arr = [...self.entries()].map(([id, c]) => ({ tot: total.get(id) || 0, self: c, n: name(nodes.get(id)) })).sort((a, b) => b.tot - a.tot).slice(0, 16);
for (const r of arr) console.log(String(r.tot).padStart(6), String(r.self).padStart(6), r.n);
console.log('samples:', p.samples.length);
